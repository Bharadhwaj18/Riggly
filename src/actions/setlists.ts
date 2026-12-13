'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspaceId } from '@/lib/workspace'
import { sendNotificationToAll } from '@/actions/notifications'
import { formatDateDMY } from '@/lib/dates'
import type { SetlistFormData } from '@/lib/validators'
import type { ParsedSong } from '@/lib/setlist-parser'
import { cleanTitle, normalizeTitle } from '@/lib/song-match'

export async function createSetlist(data: SetlistFormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  // A show has at most one setlist: if it already has one, open that instead of making a second.
  if (data.show_id) {
    const { data: existing } = await supabase.from('setlists').select('id').eq('show_id', data.show_id).limit(1).maybeSingle()
    if (existing) redirect(`/setlists/${existing.id}`)
  }

  const { data: setlist, error } = await supabase
    .from('setlists')
    .insert({ ...data, created_by: user.id, workspace_id: await requireWorkspaceId(), })
    .select()
    .single()

  if (error) throw new Error(error.message)

  if (data.show_id) {
    const { data: actor } = await supabase.from('profiles').select('display_name').eq('id', user.id).maybeSingle()
    await sendNotificationToAll({
      title: `${actor?.display_name ?? 'Someone'} added a setlist`,
      body: `"${data.title}"${data.show_date ? ` for ${formatDateDMY(data.show_date)}` : ''}`,
      link: `/setlists/${setlist.id}`,
      type: 'setlist_created',
    })
  }

  revalidatePath('/setlists')
  redirect(`/setlists/${setlist.id}`)
}

/**
 * The "New Setlist" picker's quick-pick path: a show's title/date/venue is
 * already sitting on its own record, so picking it creates the setlist
 * immediately — no intermediate form to re-confirm details that were just
 * shown on the picker card itself. Only the blank ("start from scratch")
 * option still goes through SetlistForm.
 */
export async function createSetlistFromShow(showId: string) {
  const supabase = await createClient()
  const { data: show } = await supabase.from('shows').select('title, show_date, venue').eq('id', showId).single()
  if (!show) throw new Error('Show not found')

  await createSetlist({
    title: show.title,
    show_date: show.show_date ?? undefined,
    venue: show.venue ?? undefined,
    show_id: showId,
  })
}

export async function updateSetlist(id: string, data: SetlistFormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  if (data.show_id) {
    const { data: other } = await supabase.from('setlists').select('id').eq('show_id', data.show_id).neq('id', id).limit(1).maybeSingle()
    if (other) throw new Error('That show already has a setlist')
  }

  const { error } = await supabase.from('setlists').update({ ...data, updated_by: user.id }).eq('id', id)
  if (error) throw new Error(error.message)

  revalidatePath('/setlists')
  revalidatePath(`/setlists/${id}`)
  redirect(`/setlists/${id}`)
}

export async function deleteSetlist(id: string): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Not authenticated' }

  const { error } = await supabase.from('setlists').delete().eq('id', id)
  if (error) return { error: error.message }

  revalidatePath('/setlists')
  return {}
}

export async function addSongToSetlist(setlistId: string, songId: string, section?: string | null) {
  const supabase = await createClient()

  // Get max position
  const { data: existing } = await supabase
    .from('setlist_songs')
    .select('position')
    .eq('setlist_id', setlistId)
    .order('position', { ascending: false })
    .limit(1)

  const nextPosition = existing?.[0] ? existing[0].position + 1 : 0

  const { error } = await supabase
    .from('setlist_songs')
    .insert({ setlist_id: setlistId, song_id: songId, position: nextPosition, section: section ?? null })

  if (error && error.code !== '23505') throw new Error(error.message) // ignore duplicate

  revalidatePath(`/setlists/${setlistId}`)
}

export async function removeSongFromSetlist(setlistId: string, songId: string) {
  const supabase = await createClient()

  const { error } = await supabase
    .from('setlist_songs')
    .delete()
    .eq('setlist_id', setlistId)
    .eq('song_id', songId)

  if (error) throw new Error(error.message)
  revalidatePath(`/setlists/${setlistId}`)
}

export async function bulkImportSongs(
  setlistId: string,
  parsedSongs: ParsedSong[],
  preResolvedIds: Record<string, string> = {}
): Promise<{ imported: number; created: number }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  // Fetch all existing songs to match by title, ignoring case, spacing, punctuation and invisible characters.
  // If a title is in the library twice, the copy that has a chord chart wins.
  const { data: existingSongs } = await supabase.from('songs').select('id, title, chord_chart').eq('workspace_id', await requireWorkspaceId())
  const songMap = new Map<string, string>()
  const mapHasChart = new Set<string>()
  for (const s of existingSongs ?? []) {
    const key = normalizeTitle(s.title)
    const hasChart = !!s.chord_chart?.trim()
    if (!songMap.has(key) || (hasChart && !mapHasChart.has(key))) {
      songMap.set(key, s.id)
      if (hasChart) mapHasChart.add(key)
    }
  }

  // Fetch existing setlist entries to know current max position and skip duplicates
  const { data: currentEntries } = await supabase
    .from('setlist_songs')
    .select('song_id, position')
    .eq('setlist_id', setlistId)
    .order('position', { ascending: false })

  const alreadyInSetlist = new Set((currentEntries ?? []).map(e => e.song_id))
  let nextPosition = currentEntries?.[0] ? currentEntries[0].position + 1 : 0
  let created = 0
  let imported = 0

  for (const parsed of parsedSongs) {
    const key = normalizeTitle(parsed.title)
    let songId = songMap.get(key) ?? preResolvedIds[key]

    // Create the song if it doesn't exist
    if (!songId) {
      const { data: newSong, error } = await supabase
        .from('songs')
        .insert({
          title: cleanTitle(parsed.title),
          song_key: parsed.song_key ?? null,
          created_by: user.id,
          workspace_id: await requireWorkspaceId(),
        })
        .select('id')
        .single()

      if (error || !newSong) continue
      songId = newSong.id
      songMap.set(key, songId)
      created++
    }

    // Skip if already in this setlist
    if (alreadyInSetlist.has(songId)) continue

    const { error } = await supabase.from('setlist_songs').insert({
      setlist_id: setlistId,
      song_id: songId,
      position: nextPosition,
      section: parsed.section,
    })

    if (!error) {
      alreadyInSetlist.add(songId)
      nextPosition++
      imported++
    }
  }

  revalidatePath(`/setlists/${setlistId}`)
  revalidatePath('/songs')
  return { imported, created }
}

export async function quickCreateSongAndAdd(
  setlistId: string,
  title: string,
  section?: string | null
): Promise<{ song: { id: string; title: string; artist: string | null; song_key: string | null } } | { error: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Not authenticated' }

  const trimmed = cleanTitle(title)
  if (!trimmed) return { error: 'Title is required' }
  const workspaceId = await requireWorkspaceId()

  // The same title is already in the library (ignoring case and spacing): use that song instead of making a twin.
  const { data: sameTitle } = await supabase.from('songs').select('id, title, artist, song_key, chord_chart').eq('workspace_id', workspaceId)
  const copies = (sameTitle ?? []).filter(s => normalizeTitle(s.title) === normalizeTitle(trimmed))
  const found = copies.find(s => s.chord_chart?.trim()) ?? copies[0]

  const { data: created, error: createError } = found
    ? { data: { id: found.id, title: found.title, artist: found.artist, song_key: found.song_key }, error: null }
    : await supabase
        .from('songs')
        .insert({ title: trimmed, created_by: user.id, workspace_id: workspaceId })
        .select('id, title, artist, song_key')
        .single()
  const newSong = created

  if (createError || !newSong) return { error: createError?.message ?? 'Failed to create song' }

  const { data: existing } = await supabase
    .from('setlist_songs')
    .select('position')
    .eq('setlist_id', setlistId)
    .order('position', { ascending: false })
    .limit(1)

  const nextPosition = existing?.[0] ? existing[0].position + 1 : 0

  const { error: addError } = await supabase
    .from('setlist_songs')
    .insert({ setlist_id: setlistId, song_id: newSong.id, position: nextPosition, section: section ?? null })

  if (addError && addError.code !== '23505') return { error: addError.message }

  revalidatePath(`/setlists/${setlistId}`)
  revalidatePath('/songs')
  return { song: newSong }
}

/** Flag or clear "needs work" on a song in one setlist, for the whole band. */
export async function setSetlistSongNeedsWork(setlistId: string, songId: string, needsWork: boolean) {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('setlist_songs')
    .update({ needs_work: needsWork })
    .eq('setlist_id', setlistId)
    .eq('song_id', songId)
    .select('id')
  if (error) throw new Error(error.message)
  // No row back: not allowed to edit this setlist (or the song was removed meanwhile).
  if (!data?.length) throw new Error('Not saved')
  revalidatePath(`/setlists/${setlistId}`)
}

export async function reorderSetlistSongs(
  setlistId: string,
  orderedItems: { songId: string; section: string | null }[]
) {
  const supabase = await createClient()

  const updates = orderedItems.map(({ songId, section }, index) => ({
    setlist_id: setlistId,
    song_id: songId,
    position: index,
    section,
  }))

  const { error } = await supabase
    .from('setlist_songs')
    .upsert(updates, { onConflict: 'setlist_id,song_id' })

  if (error) throw new Error(error.message)
  revalidatePath(`/setlists/${setlistId}`)
}

// Replaces the ENTIRE setlist's songs/order/sections to match the given
// parsed text exactly — the "edit the setlist as bulk-import text" flow.
// A song no longer mentioned is removed from the setlist (not just its
// section); a title matching an existing song updates that song's stored
// key if the line's key differs (by explicit choice — this is NOT the same
// as bulkImportSongs, which leaves existing songs' keys untouched).
export async function syncSetlistFromText(
  setlistId: string,
  parsedSongs: ParsedSong[],
  preResolvedIds: Record<string, string> = {} // lowercase title -> existing song id chosen by the user
): Promise<{ songCount: number; created: number; removed: number }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  const { data: existingSongsRaw } = await supabase.from('songs').select('id, title, song_key').eq('workspace_id', await requireWorkspaceId())
  const existingSongs = existingSongsRaw ?? []
  const byTitle = new Map(existingSongs.map(s => [s.title.toLowerCase().trim(), s]))
  const byId = new Map(existingSongs.map(s => [s.id, s]))

  const { data: currentEntries } = await supabase
    .from('setlist_songs')
    .select('song_id')
    .eq('setlist_id', setlistId)
  const previousSongIds = new Set((currentEntries ?? []).map(e => e.song_id))

  // A song can only appear once per setlist — keep the first occurrence of
  // a repeated title, same convention as bulkImportSongs.
  const seenTitles = new Set<string>()
  const finalRows: { setlist_id: string; song_id: string; position: number; section: string }[] = []
  let created = 0

  for (const parsed of parsedSongs) {
    const key = parsed.title.toLowerCase().trim()
    if (seenTitles.has(key)) continue
    seenTitles.add(key)

    let songId = preResolvedIds[key] ?? byTitle.get(key)?.id

    if (!songId) {
      const { data: newSong, error } = await supabase
        .from('songs')
        .insert({ title: parsed.title, song_key: parsed.song_key ?? null, created_by: user.id, workspace_id: await requireWorkspaceId(), })
        .select('id')
        .single()
      if (error || !newSong) continue
      songId = newSong.id
      created++
    } else if (parsed.song_key) {
      const existing = byId.get(songId)
      if (existing && existing.song_key !== parsed.song_key) {
        await supabase.from('songs').update({ song_key: parsed.song_key }).eq('id', songId)
      }
    }

    finalRows.push({
      setlist_id: setlistId,
      song_id: songId,
      position: finalRows.length,
      section: parsed.section,
    })
  }

  const finalSongIds = new Set(finalRows.map(r => r.song_id))
  const removedIds = [...previousSongIds].filter(sid => !finalSongIds.has(sid))

  if (removedIds.length > 0) {
    const { error } = await supabase
      .from('setlist_songs')
      .delete()
      .eq('setlist_id', setlistId)
      .in('song_id', removedIds)
    if (error) throw new Error(error.message)
  }

  if (finalRows.length > 0) {
    const { error } = await supabase
      .from('setlist_songs')
      .upsert(finalRows, { onConflict: 'setlist_id,song_id' })
    if (error) throw new Error(error.message)
  }

  revalidatePath(`/setlists/${setlistId}`)
  revalidatePath(`/setlists/${setlistId}/edit`)
  revalidatePath('/songs')
  return { songCount: finalRows.length, created, removed: removedIds.length }
}

/**
 * Copies songs from another setlist onto the end of this one, in that setlist's order and sections.
 * Songs already in this set are skipped. Returns how many were added.
 */
export async function copySongsFromSetlist(setlistId: string, fromSetlistId: string, songIds: string[]): Promise<{ error?: string; added?: number }> {
  if (setlistId === fromSetlistId) return { error: 'Pick a different setlist.' }
  const supabase = await createClient()
  const [{ data: source, error: e1 }, { data: mine, error: e2 }] = await Promise.all([
    supabase.from('setlist_songs').select('song_id, position, section').eq('setlist_id', fromSetlistId).order('position'),
    supabase.from('setlist_songs').select('song_id, position').eq('setlist_id', setlistId),
  ])
  if (e1 || e2) return { error: (e1 ?? e2)!.message }
  const have = new Set((mine ?? []).map(r => r.song_id))
  const wanted = new Set(songIds)
  const rows = (source ?? []).filter(r => wanted.has(r.song_id) && !have.has(r.song_id))
  if (!rows.length) return { added: 0 }
  let next = Math.max(-1, ...(mine ?? []).map(r => r.position)) + 1
  const { error } = await supabase.from('setlist_songs').insert(rows.map(r => ({ setlist_id: setlistId, song_id: r.song_id, position: next++, section: r.section })))
  if (error) return { error: error.message }
  revalidatePath(`/setlists/${setlistId}`)
  return { added: rows.length }
}

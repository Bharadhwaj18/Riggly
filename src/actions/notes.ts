'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspaceId } from '@/lib/workspace'
import type { NoteUpdate } from '@/types/notes'
import type { Drawing } from '@/lib/drawing'
import type { Json } from '@/types/database'

export interface ChecklistItemInput {
  /** Present = an existing item being edited; absent = a new item to insert. */
  id?: string
  text: string
  done: boolean
}

export interface NoteFormData {
  title: string
  content: string
  pinned: boolean
  color: string | null
  labels: string[]
  checklistItems: ChecklistItemInput[]
  visibility: 'private' | 'shared'
  showId: string | null
  songId: string | null
  /** Handwriting and sketches, sent by the app. Left out (the website's form) = the note's drawings stay as they are. */
  drawings?: Drawing[]
}

const drawingsPatch = (data: NoteFormData) => (data.drawings ? { drawings: data.drawings.length ? (data.drawings as unknown as Json) : null } : {})

/**
 * Syncs a note's checklist against the submitted set — a real diff (update
 * existing rows by id, insert new ones, delete removed ones), not a
 * delete-and-reinsert, so ids stay stable.
 */
async function syncChecklistItems(supabase: Awaited<ReturnType<typeof createClient>>, noteId: string, items: ChecklistItemInput[]) {
  const { data: existingRows } = await supabase.from('note_checklist_items').select('id').eq('note_id', noteId)
  const submittedIds = new Set(items.filter(i => i.id).map(i => i.id!))

  const toDelete = (existingRows ?? []).filter(r => !submittedIds.has(r.id)).map(r => r.id)
  if (toDelete.length) await supabase.from('note_checklist_items').delete().in('id', toDelete)

  const trimmed = items.map(i => ({ ...i, text: i.text.trim() })).filter(i => i.text)
  for (const [position, item] of trimmed.entries()) {
    if (item.id) {
      await supabase.from('note_checklist_items').update({ text: item.text, done: item.done, position }).eq('id', item.id)
    } else {
      await supabase.from('note_checklist_items').insert({ note_id: noteId, text: item.text, done: item.done, position })
    }
  }
}

function hasContent(data: NoteFormData) {
  return !!data.title.trim() || !!data.content.trim() || data.checklistItems.some(i => i.text.trim()) || !!data.drawings?.some(d => d.strokes.length)
}

export async function createNote(data: NoteFormData): Promise<{ error?: string; id?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Not authenticated' }
  if (!hasContent(data)) return { error: 'Add a title, some text or a checklist item' }

  const { data: note, error } = await supabase.from('notes').insert({
    title: data.title.trim(),
    content: data.content.trim() || null,
    created_by: user.id,
    workspace_id: await requireWorkspaceId(),
    pinned: data.pinned,
    color: data.color,
    labels: data.labels.length ? data.labels : null,
    visibility: data.visibility,
    show_id: data.showId,
    song_id: data.songId,
    ...drawingsPatch(data),
  }).select('id').single()
  if (error) return { error: error.message }

  await syncChecklistItems(supabase, note.id, data.checklistItems)

  revalidatePath('/notes')
  return { id: note.id }
}

export async function updateNote(id: string, data: NoteFormData): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Not authenticated' }
  if (!hasContent(data)) return { error: 'Add a title, some text or a checklist item' }

  const { error } = await supabase.from('notes').update({
    title: data.title.trim(),
    content: data.content.trim() || null,
    updated_by: user.id,
    pinned: data.pinned,
    color: data.color,
    labels: data.labels.length ? data.labels : null,
    visibility: data.visibility,
    show_id: data.showId,
    song_id: data.songId,
    ...drawingsPatch(data),
  }).eq('id', id)
  if (error) return { error: error.message }

  await syncChecklistItems(supabase, id, data.checklistItems)

  revalidatePath('/notes')
  return {}
}

type Res = { error?: string }

/**
 * Edits just the words and who sees a note, for the in-place notes on a song or show. Unlike updateNote it leaves
 * the note's pin, colour, labels and checklist alone, so a note made in the Notes app isn't stripped by a quick edit.
 */
export async function updateNoteText(id: string, data: { title: string; content: string; visibility: 'private' | 'shared' }): Promise<Res> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Not authenticated' }
  if (!data.title.trim() && !data.content.trim()) return { error: 'Add a title or some text' }
  const { data: rows, error } = await supabase.from('notes').update({
    title: data.title.trim(),
    content: data.content.trim() || null,
    visibility: data.visibility,
    updated_by: user.id,
  }).eq('id', id).select('id')
  if (error) return { error: error.message }
  if (!rows?.length) return { error: 'You can’t edit this note.' }
  revalidatePath('/notes')
  return {}
}

async function patch(id: string, fields: NoteUpdate): Promise<Res> {
  const supabase = await createClient()
  const { error } = await supabase.from('notes').update(fields).eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/notes')
  return {}
}

/** Moves a note to the Trash (kept 30 days, then removed). */
export async function deleteNote(id: string): Promise<Res> {
  return patch(id, { deleted_at: new Date().toISOString(), pinned: false })
}

export async function restoreNote(id: string): Promise<Res> {
  return patch(id, { deleted_at: null })
}

export async function setNoteVisibility(id: string, visibility: 'private' | 'shared'): Promise<Res> {
  return patch(id, { visibility })
}

export async function setNoteColor(id: string, color: string | null): Promise<Res> {
  return patch(id, { color })
}

export async function deleteNoteForever(id: string): Promise<Res> {
  const supabase = await createClient()
  const { error } = await supabase.from('notes').delete().eq('id', id).not('deleted_at', 'is', null)
  if (error) return { error: error.message }
  revalidatePath('/notes')
  return {}
}

export async function emptyTrash(): Promise<Res> {
  const supabase = await createClient()
  const { error } = await supabase.from('notes').delete().not('deleted_at', 'is', null)
  if (error) return { error: error.message }
  revalidatePath('/notes')
  return {}
}

export async function toggleChecklistItem(itemId: string, done: boolean): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { error } = await supabase.from('note_checklist_items').update({ done }).eq('id', itemId)
  if (error) return { error: error.message }
  revalidatePath('/notes')
  return {}
}

export async function togglePin(id: string, pinned: boolean): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { error } = await supabase.from('notes').update({ pinned }).eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/notes')
  return {}
}

export async function toggleArchive(id: string, archived: boolean): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { error } = await supabase.from('notes').update({ archived_at: archived ? new Date().toISOString() : null }).eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/notes')
  return {}
}

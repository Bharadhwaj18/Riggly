'use client'

import { useMemo, useState, useTransition } from 'react'
import { matchesTags, tagCounts } from '@/lib/song-tags'
import { canAutoFocus } from '@/lib/pointer'
import { Search, Plus, Check, PlusCircle } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { addSongToSetlist, quickCreateSongAndAdd } from '@/actions/setlists'
import { similarity, FUZZY_THRESHOLD } from '@/lib/fuzzy'
import { useToast } from '@/components/ui/Toaster'
import { cn } from '@/lib/utils'
import type { Song } from '@/types'

interface AddSongToSetlistModalProps {
  setlistId: string
  allSongs: Song[]
  currentSongIds: string[]
  availableSections?: string[]
  /** In how many setlists each song has been, for ordering a tag search most played first. */
  plays?: Record<string, number>
}

export function AddSongToSetlistModal({ setlistId, allSongs, currentSongIds, availableSections = [], plays = {} }: AddSongToSetlistModalProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [addedIds, setAddedIds] = useState<string[]>(currentSongIds)
  const [localSongs, setLocalSongs] = useState<Song[]>(allSongs)
  // Songs go to the end of the list, so the last section is the natural default.
  const [selectedSection, setSelectedSection] = useState<string | null>(availableSections.at(-1) ?? null)
  const [sections, setSections] = useState(availableSections)
  const [naming, setNaming] = useState<string | null>(null)
  const applyNewSection = () => { const n = naming?.trim(); if (n) { setSections(p => (p.includes(n) ? p : [...p, n])); setSelectedSection(n) } setNaming(null) }
  const [, startTransition] = useTransition()
  const toast = useToast()

  // Render-time state reset — this modal's own component stays mounted
  // across the whole page visit, so its local copies of currentSongIds/
  // allSongs would otherwise stay frozen at whatever they were when the
  // page first loaded, even after a song gets added elsewhere (Bulk
  // Import) and the server sends fresh props down.
  const [prevCurrentSongIds, setPrevCurrentSongIds] = useState(currentSongIds)
  if (currentSongIds !== prevCurrentSongIds) {
    setPrevCurrentSongIds(currentSongIds)
    setAddedIds(currentSongIds)
  }
  const [prevAllSongs, setPrevAllSongs] = useState(allSongs)
  if (allSongs !== prevAllSongs) {
    setPrevAllSongs(allSongs)
    setLocalSongs(allSongs)
  }

  const q = query.trim()

  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  // Songs whose tags match what was typed ("hindi commercial"), most played first, ahead of the title matches.
  const tagHits = useMemo(
    () => (q ? localSongs.filter(s => matchesTags(s, words)).sort((a, b) => (plays[b.id] ?? 0) - (plays[a.id] ?? 0) || a.title.localeCompare(b.title)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [q, localSongs, plays],
  )
  const tagHitIds = new Set(tagHits.map(s => s.id))
  const topTags = useMemo(() => tagCounts(localSongs).slice(0, 10), [localSongs])

  const titleScored = q
    ? localSongs
        .filter(s => !tagHitIds.has(s.id))
        .map(s => {
          const titleScore = similarity(q, s.title)
          const artistScore = s.artist ? similarity(q, s.artist) * 0.7 : 0
          return { song: s, score: Math.max(titleScore, artistScore) }
        })
        .filter(x => x.score >= FUZZY_THRESHOLD)
        .sort((a, b) => b.score - a.score)
    : localSongs.map(s => ({ song: s, score: 1 }))
  const scored = [...tagHits.map(s => ({ song: s, score: 1 })), ...titleScored]

  const exactMatch = q
    ? localSongs.some(s => s.title.toLowerCase() === q.toLowerCase())
    : false

  const handleAdd = (songId: string) => {
    setAdding(songId)
    startTransition(async () => {
      try {
        await addSongToSetlist(setlistId, songId, selectedSection)
        setAddedIds(prev => [...prev, songId])
      } catch {
        toast('Failed to add song', 'error')
      } finally {
        setAdding(null)
      }
    })
  }

  const handleCreate = () => {
    if (!q) return
    setCreating(true)
    startTransition(async () => {
      try {
        const result = await quickCreateSongAndAdd(setlistId, q, selectedSection)
        if ('error' in result) {
          toast(result.error, 'error')
        } else {
          setLocalSongs(prev => [...prev, result.song as Song])
          setAddedIds(prev => [...prev, result.song.id])
          toast(`"${result.song.title}" created and added`, 'success')
          setQuery('')
        }
      } catch {
        toast('Failed to create song', 'error')
      } finally {
        setCreating(false)
      }
    })
  }

  return (
    <>
      <Button data-tour="setlist-add-songs" onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" /> Add<span className="hidden sm:inline"> Songs</span>
      </Button>

      <Modal open={open} onOpenChange={setOpen} title="Add Songs to Setlist" className="max-w-xl">
        {/* Search */}
        <div className="relative mb-4">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-300" />
          <input
            type="text"
            placeholder="Search by title, or a tag like Hindi…"
            value={query}
            onChange={e => setQuery(e.target.value)}
            className="w-full rounded-md border border-brand-200 py-2 pl-9 pr-3 text-sm focus:border-brand-400 focus:outline-none focus:ring-1 focus:ring-brand-400"
            autoFocus={canAutoFocus()}
          />
        </div>

        {topTags.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {topTags.map(t => (
              <button
                key={t.tag}
                type="button"
                onClick={() => setQuery(v => (v.trim().toLowerCase() === t.tag.toLowerCase() ? '' : t.tag))}
                className={cn('rounded-full px-2.5 py-1 text-xs font-bold transition-colors', q.toLowerCase() === t.tag.toLowerCase() ? 'bg-brand-400 text-white' : 'bg-brand-100 text-brand-700 hover:bg-brand-200')}
              >
                {t.tag}
              </button>
            ))}
          </div>
        )}
        {tagHits.length > 0 && <p className="mb-1 px-1 text-xs text-gray-500">{tagHits.length} tagged {q} · most played first</p>}

        {/* Song list */}
        <div className="max-h-80 overflow-y-auto space-y-1">
          {scored.length === 0 && !q && (
            <p className="py-8 text-center text-sm text-gray-400">No songs in library</p>
          )}

          {scored.map(({ song }) => {
            const added = addedIds.includes(song.id)
            const isAdding = adding === song.id
            return (
              <div
                key={song.id}
                className="flex items-center justify-between rounded-lg px-3 py-2.5 hover:bg-brand-50"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-gray-900">{song.title}</p>
                  {song.artist && <p className="truncate text-xs text-gray-400">{song.artist}</p>}
                  <p className="flex flex-wrap items-center gap-1 text-[11px] text-gray-400">
                    {song.tags?.slice(0, 3).map(t => <span key={t} className="rounded bg-gray-100 px-1.5 py-px font-bold text-gray-500">{t}</span>)}
                    {plays[song.id] ? <span>In {plays[song.id]} setlist{plays[song.id] === 1 ? '' : 's'}</span> : null}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {song.song_key && (
                    <span className="text-xs font-bold text-brand-500">{song.song_key}</span>
                  )}
                  {added ? (
                    <span className="flex items-center gap-1 text-xs text-brand-700">
                      <Check className="h-3.5 w-3.5" /> Added
                    </span>
                  ) : (
                    <Button size="sm" variant="ghost" loading={isAdding} onClick={() => handleAdd(song.id)}>
                      <Plus className="h-3.5 w-3.5" /> Add
                    </Button>
                  )}
                </div>
              </div>
            )
          })}

          {/* Create option */}
          {q && !exactMatch && (
            <div className="mt-2 border-t border-brand-100 pt-2">
              <button
                onClick={handleCreate}
                disabled={creating}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm text-brand-700 hover:bg-brand-50 disabled:opacity-50"
              >
                <PlusCircle className="h-4 w-4 shrink-0" />
                <span>
                  {creating ? 'Creating…' : <>Create <span className="font-semibold">&quot;{q}&quot;</span> and add to setlist</>}
                </span>
              </button>
            </div>
          )}

          {scored.length === 0 && q && !exactMatch && (
            <p className="py-4 text-center text-xs text-gray-400">No similar songs found</p>
          )}
        </div>

        {/* Which section the songs go into: one click for any section in this setlist, or name a new one. */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-brand-100 pt-3">
          <span className="text-xs font-medium text-gray-500">Add to section:</span>
          {[...sections, null].map(sec => (
            <button key={sec ?? '-'} type="button" onClick={() => { setSelectedSection(sec); setNaming(null) }}
              className={cn('rounded-full px-3 py-1 text-xs font-medium transition-colors', naming === null && selectedSection === sec ? 'bg-brand-400 text-white' : 'bg-brand-100 text-brand-700 hover:bg-brand-200')}>
              {sec ?? 'No section'}
            </button>
          ))}
          {naming === null ? (
            <button type="button" onClick={() => setNaming('')} className="flex items-center gap-1 rounded-full border border-dashed border-brand-300 px-3 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50">
              <Plus className="h-3 w-3" /> New section
            </button>
          ) : (
            <input autoFocus value={naming} onChange={e => setNaming(e.target.value)} onBlur={applyNewSection} onKeyDown={e => { if (e.key === 'Enter') applyNewSection(); if (e.key === 'Escape') setNaming(null) }}
              placeholder="Section name, e.g. Encore" className="w-44 rounded-full border border-brand-400 px-3 py-1 text-xs focus:outline-none" />
          )}
        </div>

        <div className="mt-4 flex justify-end">
          <Button variant="secondary" onClick={() => setOpen(false)}>Done</Button>
        </div>
      </Modal>
    </>
  )
}

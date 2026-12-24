'use client'

import { useState } from 'react'
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  arrayMove,
} from '@dnd-kit/sortable'
import { Flag, Search, Tag } from 'lucide-react'
import { SortableSongRow } from './SortableSongRow'
import { reorderSetlistSongs, removeSongFromSetlist, setSetlistSongNeedsWork } from '@/actions/setlists'
import { useToast } from '@/components/ui/Toaster'
import type { SetlistSongWithSong } from '@/types'

interface SetlistSongListProps {
  setlistId: string
  initialItems: SetlistSongWithSong[]
  /** View only (no reordering or removing), for members who can only look. */
  readOnly?: boolean
}

export function SetlistSongList({ setlistId, initialItems, readOnly = false }: SetlistSongListProps) {
  const [items, setItems] = useState(initialItems)
  // Render-time state reset (no useEffect, same pattern used elsewhere in
  // this app) — a song added via the "Add Songs"/"Bulk Import" modals
  // lives outside this component, so the only way this list finds out is
  // through the fresh `initialItems` the server sends after its
  // revalidatePath. Without this, local `items` stays exactly as it was
  // at mount forever, and the new song only shows up after a hard reload.
  const [prevInitialItems, setPrevInitialItems] = useState(initialItems)
  if (initialItems !== prevInitialItems) {
    setPrevInitialItems(initialItems)
    setItems(initialItems)
  }
  const toast = useToast()

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return

    const oldIndex = items.findIndex(i => i.id === active.id)
    const newIndex = items.findIndex(i => i.id === over.id)
    const reordered = arrayMove(items, oldIndex, newIndex)

    // Moved item inherits the section of the song now directly above it,
    // or the song below if dropped at position 0
    const newSection = newIndex > 0
      ? (reordered[newIndex - 1].section ?? null)
      : (reordered[newIndex + 1]?.section ?? null)

    const withSection = reordered.map((item, idx) =>
      idx === newIndex ? { ...item, section: newSection } : item
    )

    setItems(withSection)

    reorderSetlistSongs(
      setlistId,
      withSection.map(i => ({ songId: i.song_id, section: i.section ?? null }))
    ).catch(() => {
      setItems(items)
      toast('Failed to save order', 'error')
    })
  }

  const handleRemove = async (songId: string) => {
    const title = items.find(i => i.song_id === songId)?.song.title ?? 'this song'
    if (!window.confirm(`Remove “${title}” from this setlist? It stays in your songs.`)) return
    setItems(prev => prev.filter(i => i.song_id !== songId))
    try {
      await removeSongFromSetlist(setlistId, songId)
    } catch {
      setItems(items)
      toast('Failed to remove song', 'error')
    }
  }

  const handleToggleNeedsWork = async (songId: string) => {
    const next = !items.find(i => i.song_id === songId)?.needs_work
    setItems(prev => prev.map(i => (i.song_id === songId ? { ...i, needs_work: next } : i)))
    try {
      await setSetlistSongNeedsWork(setlistId, songId, next)
    } catch {
      setItems(prev => prev.map(i => (i.song_id === songId ? { ...i, needs_work: !next } : i)))
      toast("Couldn't save the flag. Try again.", 'error')
    }
  }

  const needsWorkCount = items.filter(i => i.needs_work).length
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const matches = (item: SetlistSongWithSong) =>
    !q || [item.song.title, item.song.artist, item.song.song_key, item.section].some(v => v?.toLowerCase().includes(q))

  if (!items.length) {
    return (
      <div className="rounded-2xl border-2 border-dashed border-brand-200 py-12 text-center text-sm text-gray-500">
        {readOnly ? 'No songs in this setlist yet.' : <>No songs added yet. Tap &ldquo;Add Songs&rdquo;, or &ldquo;⋯&rdquo; to bulk import or copy from another setlist.</>}
      </div>
    )
  }

  // Build a flat render list that inserts section headers between section changes
  const renderItems: Array<{ type: 'header'; label: string } | { type: 'song'; item: SetlistSongWithSong; index: number }> = []
  let lastSection: string | null = null
  let songIndex = 0

  // While searching, only matching songs show (numbered as in the full set), with their section headers.
  for (const item of items) {
    const index = songIndex++
    if (!matches(item)) continue
    const section = item.section ?? null
    if (section !== lastSection) {
      if (section) {
        renderItems.push({ type: 'header', label: section })
      }
      lastSection = section
    }
    renderItems.push({ type: 'song', item, index })
  }
  const shown = renderItems.filter(e => e.type === 'song').length

  return (
    <DndContext id="setlist-song-list" sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={renderItems.flatMap(e => (e.type === 'song' ? [e.item.id] : []))} strategy={verticalListSortingStrategy}>
        {needsWorkCount > 0 && (
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-gray-500">
            <Flag className="h-3.5 w-3.5 fill-rose-500 text-rose-500" />
            {needsWorkCount} {needsWorkCount === 1 ? 'song needs' : 'songs need'} work in this set
          </p>
        )}
        <label className="relative mb-3 block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input type="search" value={query} onChange={e => setQuery(e.target.value)}
            placeholder={`Search ${items.length} ${items.length === 1 ? 'song' : 'songs'} in this set`} aria-label="Search songs in this setlist"
            className="min-h-10 w-full rounded-xl border border-brand-200 bg-white pl-9 pr-3 text-sm text-gray-900" />
        </label>
        {q && shown === 0 && (
          <p className="rounded-2xl border-2 border-dashed border-brand-200 py-8 text-center text-sm text-gray-500">No songs in this set match &ldquo;{query.trim()}&rdquo;.</p>
        )}
        {shown > 0 && <div className="overflow-hidden rounded-2xl border border-brand-200 bg-white shadow-sm">
          {renderItems.map((entry, i) => {
            if (entry.type === 'header') {
              return (
                <div
                  key={`header-${entry.label}-${i}`}
                  className="flex items-center gap-2 border-b border-brand-100 bg-gray-50 px-4 py-2"
                >
                  <Tag className="h-3.5 w-3.5 shrink-0 text-brand-600" />
                  <span className="text-xs font-extrabold uppercase tracking-[0.12em] text-brand-600">
                    {entry.label}
                  </span>
                </div>
              )
            }
            return (
              <SortableSongRow
                key={entry.item.id}
                id={entry.item.id}
                song={entry.item.song}
                index={entry.index}
                setlistId={setlistId}
                onRemove={() => handleRemove(entry.item.song_id)}
                needsWork={!!entry.item.needs_work}
                onToggleNeedsWork={() => handleToggleNeedsWork(entry.item.song_id)}
                readOnly={readOnly}
              />
            )
          })}
        </div>}
      </SortableContext>
    </DndContext>
  )
}

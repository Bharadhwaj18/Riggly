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
import { Star, Tag } from 'lucide-react'
import { SortableSongRow } from './SortableSongRow'
import { reorderSetlistSongs, removeSongFromSetlist, setSetlistSongFavourite } from '@/actions/setlists'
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
    setItems(prev => prev.filter(i => i.song_id !== songId))
    try {
      await removeSongFromSetlist(setlistId, songId)
    } catch {
      setItems(items)
      toast('Failed to remove song', 'error')
    }
  }

  const handleToggleFavourite = async (songId: string) => {
    const next = !items.find(i => i.song_id === songId)?.is_favourite
    setItems(prev => prev.map(i => (i.song_id === songId ? { ...i, is_favourite: next } : i)))
    try {
      await setSetlistSongFavourite(setlistId, songId, next)
    } catch {
      setItems(prev => prev.map(i => (i.song_id === songId ? { ...i, is_favourite: !next } : i)))
      toast("Couldn't save the favourite. Try again.", 'error')
    }
  }

  const favouriteCount = items.filter(i => i.is_favourite).length

  if (!items.length) {
    return (
      <div className="rounded-2xl border-2 border-dashed border-brand-200 py-12 text-center text-sm text-gray-500">
        {readOnly ? 'No songs in this setlist yet.' : <>No songs added yet. Use &ldquo;Bulk Import&rdquo; or &ldquo;Add Songs&rdquo; to build your setlist.</>}
      </div>
    )
  }

  // Build a flat render list that inserts section headers between section changes
  const renderItems: Array<{ type: 'header'; label: string } | { type: 'song'; item: SetlistSongWithSong; index: number }> = []
  let lastSection: string | null = null
  let songIndex = 0

  for (const item of items) {
    const section = (item as SetlistSongWithSong & { section?: string | null }).section ?? null
    if (section !== lastSection) {
      if (section) {
        renderItems.push({ type: 'header', label: section })
      }
      lastSection = section
    }
    renderItems.push({ type: 'song', item, index: songIndex++ })
  }

  return (
    <DndContext id="setlist-song-list" sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={items.map(i => i.id)} strategy={verticalListSortingStrategy}>
        {favouriteCount > 0 && (
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-gray-500">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
            {favouriteCount} band {favouriteCount === 1 ? 'favourite' : 'favourites'} in this set
          </p>
        )}
        <div className="overflow-hidden rounded-2xl border border-brand-200 bg-white shadow-sm">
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
                favourite={!!entry.item.is_favourite}
                onToggleFavourite={() => handleToggleFavourite(entry.item.song_id)}
                readOnly={readOnly}
              />
            )
          })}
        </div>
      </SortableContext>
    </DndContext>
  )
}

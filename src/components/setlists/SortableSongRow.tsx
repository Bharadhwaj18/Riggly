'use client'

import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Flag, GripVertical, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { StatusPill } from '@/components/ui/StatusPill'
import { cn } from '@/lib/utils'
import type { Song } from '@/types'

interface SortableSongRowProps {
  id: string
  song: Song
  index: number
  setlistId: string
  onRemove: () => void
  /** Flagged as needing work in this setlist (not the song everywhere). */
  needsWork?: boolean
  onToggleNeedsWork?: () => void
  /** View only: no dragging, removing or flagging. */
  readOnly?: boolean
}

export function SortableSongRow({ id, song, index, setlistId, onRemove, needsWork = false, onToggleNeedsWork, readOnly = false }: SortableSongRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled: readOnly })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  const hasChart = !!song.chord_chart?.trim()

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'animate-row-in relative flex items-center gap-3 border-b border-brand-100 bg-white px-4 py-3 last:border-b-0',
        isDragging && 'drag-lifted z-10 rounded-lg opacity-80 ring-2 ring-brand-400'
      )}
    >
      {/* Drag handle */}
      {!readOnly && <button
        {...attributes}
        {...listeners}
        className="cursor-grab touch-none text-gray-300 hover:text-gray-600 active:cursor-grabbing"
        aria-label="Drag to reorder"
      >
        <GripVertical className="h-5 w-5" />
      </button>}

      {/* Position number */}
      <span className="w-5 shrink-0 text-center text-sm font-bold text-gray-400">{index + 1}</span>

      {/* Song info — tappable link to song page */}
      <Link href={`/songs/${song.id}?from=/setlists/${setlistId}`} className="flex min-w-0 flex-1 items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold text-gray-900">{song.title}</p>
          {song.artist && <p className="truncate text-xs text-gray-500">{song.artist}</p>}
        </div>
        {!hasChart && <StatusPill tone="amber" className="shrink-0">No chart</StatusPill>}
        {song.song_key && <StatusPill tone="green" className="shrink-0 rounded-md px-2 text-xs">{song.song_key}</StatusPill>}
        {song.bpm && <span className="hidden w-16 shrink-0 text-right text-sm text-gray-500 sm:block">{song.bpm} BPM</span>}
      </Link>

      {/* Needs work in this setlist: a toggle for editors, just the flag for everyone else */}
      {readOnly ? (
        needsWork && <Flag className="h-4 w-4 shrink-0 fill-rose-500 text-rose-500" aria-label="Needs work" />
      ) : (
        <button
          onClick={onToggleNeedsWork}
          className={cn('shrink-0', needsWork ? 'text-rose-500 hover:text-rose-600' : 'text-gray-300 hover:text-rose-500')}
          aria-label={needsWork ? 'Clear needs work' : 'Mark as needs work'}
          aria-pressed={needsWork}
          title={needsWork ? 'Needs work (tap to clear)' : 'Mark as needs work'}
        >
          <Flag className={cn('h-4 w-4', needsWork && 'fill-rose-500')} />
        </button>
      )}

      {/* Actions */}
      {!readOnly && (
        <button
          onClick={onRemove}
          className="text-gray-300 hover:text-red-500"
          aria-label="Remove from setlist"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      )}
    </div>
  )
}

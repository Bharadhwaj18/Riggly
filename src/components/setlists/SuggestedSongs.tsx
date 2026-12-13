'use client'

import { useMemo, useState, useSyncExternalStore } from 'react'
import { useTransition } from 'react'
import { Plus, Sparkles, AlertTriangle, Search, Clock } from 'lucide-react'
import { cn } from '@/lib/utils'
import { istToday } from '@/lib/access'
import { suggestForSetlist, type HistoryRow, type Mood } from '@/lib/suggest'
import { Button } from '@/components/ui/Button'
import { addSongToSetlist } from '@/actions/setlists'
import { useToast } from '@/components/ui/Toaster'
import type { Song } from '@/types'

interface Props {
  setlistId: string
  /** Every other setlist's songs, in order: what the suggestions learn from. */
  history: HistoryRow[]
  setlistDates: Record<string, string | null>
  /** How long this set runs now, roughly. */
  estimatedMinutes: number
  songs: Song[]
  currentSongIds: string[]
  /** Each past setlist's show format, and this set's own (from its linked show). */
  setlistFormats: Record<string, string | null>
  format: string | null
  /** New songs go into the section the setlist is currently in. */
  section: string | null
  canEdit: boolean
}

const SHOWN = 8
const AVG_SONG_MINUTES = 4.5
const LENGTHS = [30, 45, 60, 90, 120]
const LENGTH_EVENT = 'set-length-change'
const subscribeLength = (cb: () => void) => {
  window.addEventListener(LENGTH_EVENT, cb)
  window.addEventListener('storage', cb)
  return () => { window.removeEventListener(LENGTH_EVENT, cb); window.removeEventListener('storage', cb) }
}

const MOODS: { key: Mood; label: string }[] = [
  { key: 'none', label: 'Best fit' },
  { key: 'up', label: 'Energy up' },
  { key: 'down', label: 'Slow it down' },
  { key: 'fresh', label: 'Not played lately' },
]

/**
 * Songs to add next, learned from the band's own setlists: what's often played together, what usually
 * comes after the last song, the same kind of show, key and tempo flow, with a reason under each.
 * Mood chips change the weighting; search looks through every song.
 */
export function SuggestedSongs({ setlistId, history, setlistDates, estimatedMinutes, songs, currentSongIds, setlistFormats, format, section, canEdit }: Props) {
  const toast = useToast()
  const [, start] = useTransition()
  const [adding, setAdding] = useState<string | null>(null)
  // Songs added from here, hidden at once; the page's own list catches up a moment later.
  const [justAdded, setJustAdded] = useState<string[]>([])
  const [seenIds, setSeenIds] = useState(currentSongIds)
  if (currentSongIds !== seenIds) { setSeenIds(currentSongIds); setJustAdded([]) }
  const [mood, setMood] = useState<Mood>('none')
  const [query, setQuery] = useState('')
  const [more, setMore] = useState(false)
  // How long the set should run, remembered per setlist on this device.
  const lengthKey = `set-length:${setlistId}`
  const stored = useSyncExternalStore(subscribeLength, () => window.localStorage.getItem(lengthKey), () => null)
  const target = LENGTHS.includes(Number(stored)) ? Number(stored) : null
  const pickTarget = (m: number | null) => {
    if (m) window.localStorage.setItem(lengthKey, String(m))
    else window.localStorage.removeItem(lengthKey)
    window.dispatchEvent(new Event(LENGTH_EVENT))
  }

  const current = useMemo(() => [...currentSongIds, ...justAdded], [currentSongIds, justAdded])
  const ranked = useMemo(
    () => suggestForSetlist({ songs, current, history, setlistDates, setlistFormats, format, mood, today: istToday() }),
    [songs, current, history, setlistDates, setlistFormats, format, mood],
  )
  const q = query.trim().toLowerCase()
  const list = q
    ? ranked.filter(r => `${r.song.title} ${(r.song as { artist?: string | null }).artist ?? ''} ${(r.song.tags ?? []).join(' ')}`.toLowerCase().includes(q)).slice(0, 30)
    : ranked.slice(0, more ? SHOWN * 2 : SHOWN)

  const minutesNow = Math.round(estimatedMinutes + justAdded.length * AVG_SONG_MINUTES)
  const left = target ? target - minutesNow : null

  const add = (songId: string) => {
    setAdding(songId)
    start(async () => {
      try {
        await addSongToSetlist(setlistId, songId, section)
        setJustAdded(prev => [...prev, songId])
      } catch {
        toast('Couldn’t add that song', 'error')
      } finally {
        setAdding(null)
      }
    })
  }

  const chip = (on: boolean) => cn('min-h-8 shrink-0 rounded-full border px-3 text-xs font-extrabold transition-colors',
    on ? 'border-brand-400 bg-brand-400 text-white' : 'border-brand-200 bg-white text-gray-700 hover:bg-brand-50')

  return (
    <section className="mt-6 rounded-2xl border border-brand-200 bg-white p-4" aria-label="Suggested songs">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-sm font-bold text-gray-900"><Sparkles className="h-4 w-4 text-brand-500" /> Suggested songs</h2>
        {format && <span className="rounded-full bg-brand-100 px-2.5 py-0.5 text-xs font-bold text-brand-700">Show: {format}</span>}
      </div>

      <label className="relative mb-3 block">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search all your songs to add"
          aria-label="Search all songs to add" className="min-h-10 w-full rounded-xl border border-brand-200 bg-white pl-9 pr-3 text-sm text-gray-900" />
      </label>

      {!q && (
        <div role="radiogroup" aria-label="Mood" className="-mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {MOODS.map(m => (
            <button key={m.key} type="button" role="radio" aria-checked={mood === m.key} onClick={() => setMood(m.key)} className={chip(mood === m.key)}>{m.label}</button>
          ))}
        </div>
      )}

      {!q && (
        <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl bg-brand-50 px-3 py-2 text-xs text-gray-600">
          <Clock className="h-3.5 w-3.5 shrink-0 text-brand-600" />
          {left === null ? <span>About {minutesNow} min so far. Set length:</span>
            : left > 0 ? <span className="font-bold text-gray-900">About {left} min to fill · roughly {Math.max(1, Math.round(left / AVG_SONG_MINUTES))} more {Math.round(left / AVG_SONG_MINUTES) === 1 ? 'song' : 'songs'}</span>
            : <span className="font-bold text-emerald-700">Set is full ({minutesNow} of {target} min){left < -5 ? ` · about ${-left} min over` : ''}</span>}
          <span className="flex flex-wrap gap-1">
            {LENGTHS.map(m => (
              <button key={m} type="button" aria-pressed={target === m} onClick={() => pickTarget(target === m ? null : m)}
                className={cn('rounded-full px-2 py-0.5 font-bold', target === m ? 'bg-brand-400 text-white' : 'bg-white text-gray-600 ring-1 ring-brand-200')}>{m}m</button>
            ))}
          </span>
        </div>
      )}

      {list.length === 0 ? (
        <p className="text-sm text-gray-500">{q ? `No songs match “${query.trim()}”, or they’re already in this set.` : 'Every song is already in this set.'}</p>
      ) : (
        <ul className="divide-y divide-brand-100">
          {list.map(({ song, reason, warning }) => (
            <li key={song.id} className="flex items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-gray-900">{song.title}</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-gray-500">
                  <span className="truncate">{reason}</span>
                  {warning && <span className="inline-flex items-center gap-0.5 font-semibold text-amber-700"><AlertTriangle className="h-3 w-3" /> {warning}</span>}
                </p>
              </div>
              {song.bpm ? <span className="hidden text-xs text-gray-400 sm:inline">{song.bpm} BPM</span> : null}
              {song.song_key && <span className="text-xs font-bold text-brand-500">{song.song_key}</span>}
              {canEdit && (
                <Button size="sm" variant="ghost" loading={adding === song.id} onClick={() => add(song.id)}>
                  <Plus className="h-3.5 w-3.5" /> Add
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!q && ranked.length > SHOWN && (
        <button type="button" onClick={() => setMore(m => !m)} className="mt-2 text-xs font-bold text-brand-700 hover:underline">{more ? 'Show fewer' : 'Show more'}</button>
      )}
    </section>
  )
}

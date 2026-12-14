'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronLeft, Copy, Search } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { ReasonButton } from '@/components/ui/ReasonButton'
import { useToast } from '@/components/ui/Toaster'
import { copySongsFromSetlist } from '@/actions/setlists'
import { formatDay } from '@/lib/access'
import { cn } from '@/lib/utils'

interface Props {
  setlistId: string
  /** Every other setlist, newest first. */
  setlists: { id: string; title: string; date: string | null }[]
  /** Every setlist's songs, in order. */
  rows: { setlist_id: string; song_id: string; position: number }[]
  songTitles: Record<string, string>
  currentSongIds: string[]
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

/** Pick another setlist, untick anything you don't want, and its songs go onto the end of this one. */
export function CopyFromSetlistModal({ setlistId, setlists, rows, songTitles, currentSongIds, open: openProp, onOpenChange }: Props) {
  const router = useRouter()
  const toast = useToast()
  const [ownOpen, setOwnOpen] = useState(false)
  // Opened from the page's Set tools menu (controlled), or from its own button.
  const controlled = openProp !== undefined
  const open = controlled ? openProp : ownOpen
  const setOpen = (o: boolean) => { if (controlled) onOpenChange?.(o); else setOwnOpen(o) }
  const [query, setQuery] = useState('')
  const [from, setFrom] = useState<string | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [pending, start] = useTransition()
  const inSet = useMemo(() => new Set(currentSongIds), [currentSongIds])

  const songsOf = (id: string) => rows.filter(r => r.setlist_id === id).sort((a, b) => a.position - b.position).map(r => r.song_id)
  const others = setlists.filter(s => s.id !== setlistId && songsOf(s.id).length > 0)
  const q = query.trim().toLowerCase()
  const shown = q ? others.filter(s => s.title.toLowerCase().includes(q)) : others
  const source = from ? setlists.find(s => s.id === from) : null
  const sourceSongs = from ? songsOf(from) : []

  const choose = (id: string) => {
    setFrom(id)
    setPicked(new Set(songsOf(id).filter(sid => !inSet.has(sid))))
  }
  const toggle = (sid: string) => setPicked(p => { const n = new Set(p); if (n.has(sid)) n.delete(sid); else n.add(sid); return n })
  const close = (o: boolean) => { setOpen(o); if (!o) { setFrom(null); setQuery('') } }

  const copy = () => start(async () => {
    if (!from) return
    const res = await copySongsFromSetlist(setlistId, from, [...picked])
    if (res.error) { toast(res.error, 'error'); return }
    toast(`Added ${res.added} ${res.added === 1 ? 'song' : 'songs'} from ${source?.title ?? 'that setlist'}`, 'success')
    close(false)
    router.refresh()
  })

  return (
    <>
      {!controlled && <Button variant="secondary" onClick={() => setOpen(true)}><Copy className="h-4 w-4" /> Copy from setlist</Button>}
      <Modal open={open} onOpenChange={close} title={source ? source.title : 'Copy songs from a setlist'}
        description={source ? 'Untick anything you don’t want. They go on the end of this set.' : 'Pick the setlist to copy from.'}>
        {!source ? (
          <div className="space-y-2">
            <label className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Find a setlist" aria-label="Find a setlist"
                className="min-h-10 w-full rounded-xl border border-brand-200 bg-white pl-9 pr-3 text-sm text-gray-900" />
            </label>
            <ul className="max-h-[55dvh] divide-y divide-brand-100 overflow-y-auto rounded-xl border border-brand-200">
              {shown.map(s => {
                const n = songsOf(s.id).length
                return (
                  <li key={s.id}>
                    <button type="button" onClick={() => choose(s.id)} className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left hover:bg-brand-50">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-gray-900">{s.title}</span>
                        <span className="block text-xs text-gray-500">{[s.date && formatDay(s.date), `${n} ${n === 1 ? 'song' : 'songs'}`].filter(Boolean).join(' · ')}</span>
                      </span>
                    </button>
                  </li>
                )
              })}
              {shown.length === 0 && <li className="px-3 py-6 text-center text-sm text-gray-500">{others.length ? 'No setlist matches.' : 'No other setlists with songs yet.'}</li>}
            </ul>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <button type="button" onClick={() => setFrom(null)} className="inline-flex items-center gap-1 text-xs font-bold text-gray-500 hover:text-gray-700">
                <ChevronLeft className="h-3.5 w-3.5" /> Other setlists
              </button>
              <button type="button" onClick={() => setPicked(picked.size ? new Set() : new Set(sourceSongs.filter(sid => !inSet.has(sid))))}
                className="text-xs font-bold text-brand-700 hover:underline">{picked.size ? 'Untick all' : 'Tick all'}</button>
            </div>
            <ul className="max-h-[50dvh] divide-y divide-brand-100 overflow-y-auto rounded-xl border border-brand-200">
              {sourceSongs.map((sid, i) => {
                const already = inSet.has(sid)
                return (
                  <li key={sid}>
                    <label className={cn('flex min-h-11 items-center gap-3 px-3 py-2', already ? 'opacity-50' : 'cursor-pointer hover:bg-brand-50')}>
                      <input type="checkbox" disabled={already} checked={picked.has(sid)} onChange={() => toggle(sid)} className="h-4 w-4 accent-brand-400" />
                      <span className="w-5 text-right text-xs text-gray-400">{i + 1}</span>
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-gray-900">{songTitles[sid] ?? 'Song'}</span>
                      {already && <span className="text-xs text-gray-500">Already in this set</span>}
                    </label>
                  </li>
                )
              })}
            </ul>
            <div className="flex justify-end">
              <ReasonButton onClick={copy} loading={pending} blocked={picked.size ? null : 'Tick at least one song.'}>
                Add {picked.size} {picked.size === 1 ? 'song' : 'songs'}
              </ReasonButton>
            </div>
          </div>
        )}
      </Modal>
    </>
  )
}

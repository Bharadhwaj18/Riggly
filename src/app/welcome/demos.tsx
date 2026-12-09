'use client'

// The small working demos inside each pedal on the front page. Everything here is made-up sample data:
// fictional bands, people and venues, and traditional / public-domain songs.

import { useId, useMemo, useState } from 'react'
import {
  DndContext, closestCenter, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors, type DragEndEvent,
} from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, Minus, Plus, RotateCcw } from 'lucide-react'
import { cn } from '@/lib/utils'

const screen = 'rounded-2xl border border-white/10 bg-[#0d0d0d] p-4 text-[#f2f2f2] shadow-inner'
const small = 'text-[11px] font-bold uppercase tracking-[0.18em] text-[#8a8a8a]'

// ── A phone showing Riggly's Today screen (hero and workspaces) ──────────────────────────────────

export interface Workspace {
  id: string
  name: string
  kind: string
  accent: string
  gig: { day: string; venue: string; call: string }
  set: { songs: number; mins: number }
  owed: string
  merch: string
}

export const WORKSPACES: Workspace[] = [
  {
    id: 'a', name: 'The Night Owls', kind: 'Band · 5 members', accent: '#7dd3a0',
    gig: { day: 'Sat', venue: 'The Blue Room', call: 'Soundcheck 6:00 pm' }, set: { songs: 14, mins: 62 }, owed: '₹4,200', merch: '14 tees left',
  },
  {
    id: 'b', name: 'Mira & Dev', kind: 'Duo · 2 members', accent: '#fbbf24',
    gig: { day: 'Fri', venue: 'Rooftop Café', call: 'Load-in 7:30 pm' }, set: { songs: 9, mins: 41 }, owed: '₹2,500', merch: '30 stickers left',
  },
  {
    id: 'c', name: 'Solo sets', kind: 'Just you', accent: '#60a5fa',
    gig: { day: 'Sun', venue: 'Open mic, Studio 9', call: 'Sign-up 5:00 pm' }, set: { songs: 5, mins: 22 }, owed: '₹0', merch: 'No merch yet',
  },
]

export function PhoneToday({ ws, className }: { ws: Workspace; className?: string }) {
  return (
    <div className={cn('w-[240px] rounded-[2.2rem] border border-white/10 bg-[#0f0f0f] p-2.5 shadow-2xl', className)}>
      <div className="mx-auto mb-2 h-1.5 w-14 rounded-full bg-white/10" aria-hidden />
      <div className="space-y-2 rounded-[1.6rem] bg-[#141414] p-3.5 text-left">
        <div className="flex items-center justify-between">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#8a8a8a]">Today</p>
          <span className="rounded-full px-2 py-0.5 text-[9px] font-bold text-[#0b0b0b] transition-colors duration-300" style={{ background: ws.accent }}>{ws.name}</span>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#1a1a1a] p-3">
          <p className={small}>Next gig · {ws.gig.day}</p>
          <p className="mt-1 font-display text-base font-bold">{ws.gig.venue}</p>
          <p className="text-[11px] text-[#a3a3a3]">{ws.gig.call}</p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-[#1a1a1a] p-2.5">
            <p className="text-[9px] font-bold uppercase tracking-wider text-[#8a8a8a]">Setlist</p>
            <p className="mt-0.5 text-sm font-bold">{ws.set.songs} songs</p>
            <p className="text-[10px] text-[#a3a3a3]">{ws.set.mins} min</p>
          </div>
          <div className="rounded-xl bg-[#1a1a1a] p-2.5">
            <p className="text-[9px] font-bold uppercase tracking-wider text-[#8a8a8a]">You’re owed</p>
            <p className="mt-0.5 text-sm font-bold transition-colors duration-300" style={{ color: ws.accent }}>{ws.owed}</p>
            <p className="text-[10px] text-[#a3a3a3]">from 2 gigs</p>
          </div>
        </div>
        <div className="flex items-center justify-between rounded-xl bg-[#1a1a1a] px-3 py-2">
          <span className="text-[11px] font-semibold text-[#d4d4d4]">Merch</span>
          <span className="text-[11px] text-[#a3a3a3]">{ws.merch}</span>
        </div>
        <div className="h-9 rounded-xl transition-colors duration-300" style={{ background: ws.accent }}>
          <p className="pt-2.5 text-center text-[11px] font-extrabold text-[#0b0b0b]">Open Stage mode</p>
        </div>
      </div>
    </div>
  )
}

// ── Setlists: drag to reorder; start times, runtime, key changes and tempo update live ──────────

interface Song { id: string; title: string; key: string; bpm: number; secs: number }
const SONGS: Song[] = [
  { id: '1', title: 'House of the Rising Sun', key: 'Am', bpm: 76, secs: 272 },
  { id: '2', title: 'Wild Mountain Thyme', key: 'D', bpm: 104, secs: 214 },
  { id: '3', title: 'Scarborough Fair', key: 'Em', bpm: 92, secs: 236 },
  { id: '4', title: 'Danny Boy', key: 'C', bpm: 66, secs: 251 },
  { id: '5', title: 'Greensleeves', key: 'Am', bpm: 84, secs: 198 },
]
const START = 21 * 60 // 9:00 pm, in minutes

const clock = (mins: number) => {
  const h = Math.floor(mins / 60) % 24
  const m = Math.floor(mins % 60)
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h >= 12 ? 'pm' : 'am'}`
}
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

function SongRow({ song, at }: { song: Song; at: string }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: song.id })
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn('flex items-center gap-2 rounded-xl border border-white/10 bg-[#171717] px-2 py-2', isDragging && 'relative z-10 ring-2 ring-[var(--accent)]')}
    >
      <button type="button" {...attributes} {...listeners} aria-label={`Move ${song.title}`} className="flex h-8 w-6 cursor-grab touch-none items-center justify-center text-[#6b6b6b] hover:text-white active:cursor-grabbing">
        <GripVertical className="h-4 w-4" />
      </button>
      <span className="w-14 shrink-0 font-mono text-[11px] text-[#8a8a8a]">{at}</span>
      <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{song.title}</span>
      <span className="font-mono text-[11px] font-bold text-[var(--accent)]">{song.key}</span>
      <span className="w-9 text-right font-mono text-[10px] text-[#8a8a8a]">{song.bpm}</span>
    </li>
  )
}

export function SetlistDemo() {
  const [songs, setSongs] = useState(SONGS)
  const dndId = useId() // the same on the server and in the browser, so the page hydrates cleanly
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    setSongs(s => arrayMove(s, s.findIndex(x => x.id === active.id), s.findIndex(x => x.id === over.id)))
  }

  const stats = useMemo(() => {
    // Each song starts after the ones before it, with half a minute between songs.
    const starts = songs.map((_, i) => clock(START + songs.slice(0, i).reduce((n, s) => n + s.secs + 30, 0) / 60))
    const total = songs.reduce((n, s) => n + s.secs, 0) + 30 * (songs.length - 1)
    const keyChanges = songs.slice(1).filter((s, i) => s.key !== songs[i].key).length
    const jump = songs.slice(1).reduce(
      (best, s, i) => {
        const by = Math.abs(s.bpm - songs[i].bpm)
        return by > best.by ? { by, from: songs[i].title, to: s.title } : best
      },
      { by: 0, from: '', to: '' },
    )
    return { starts, total, keyChanges, jump, end: clock(START + total / 60) }
  }, [songs])

  const max = 110
  const min = 60
  const points = songs.map((s, i) => `${(i / (songs.length - 1)) * 100},${30 - ((s.bpm - min) / (max - min)) * 28}`).join(' ')

  return (
    <div className={screen}>
      <div className="mb-3 flex items-baseline justify-between">
        <p className={small}>Saturday set · drag to reorder</p>
        <p className="font-mono text-[10px] text-[#8a8a8a]">BPM</p>
      </div>
      <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={songs.map(s => s.id)} strategy={verticalListSortingStrategy}>
          <ol className="space-y-1.5">
            {songs.map((s, i) => <SongRow key={s.id} song={s} at={stats.starts[i]} />)}
          </ol>
        </SortableContext>
      </DndContext>
      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <Stat label="Runtime" value={mmss(stats.total)} />
        <Stat label="Ends" value={stats.end} />
        <Stat label="Key changes" value={String(stats.keyChanges)} />
      </div>
      <div className="mt-3 rounded-xl bg-[#171717] p-3">
        <div className="flex items-center justify-between">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[#8a8a8a]">Energy through the set</p>
          <p className="text-[10px] text-[#8a8a8a]">biggest jump {stats.jump.by} bpm</p>
        </div>
        <svg viewBox="-2 0 104 32" className="mt-2 h-10 w-full" preserveAspectRatio="none" aria-hidden>
          <polyline points={points} fill="none" stroke="var(--accent)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        </svg>
      </div>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-[#171717] px-2 py-2.5">
      <p className="text-[9px] font-bold uppercase tracking-wider text-[#8a8a8a]">{label}</p>
      <p className="mt-0.5 font-mono text-sm font-bold" aria-live="polite">{value}</p>
    </div>
  )
}

// ── Songs: a pitch knob transposes the chart; Stage mode makes it big ───────────────────────────

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const transposeChord = (chord: string, by: number) => {
  const m = chord.match(/^([A-G]#?)(.*)$/)
  if (!m) return chord
  return NOTES[(NOTES.indexOf(m[1]) + by + 120) % 12] + m[2]
}
const transposeLine = (line: string, by: number) => line.replace(/[A-G]#?[^\s]*/g, c => transposeChord(c, by))

const CHART: [string, string][] = [
  ['G           G7       C      G', 'Amazing grace, how sweet the sound'],
  ['G                    D', 'That saved a wretch like me'],
  ['G           G7       C      G', 'I once was lost, but now am found'],
  ['G         D        G', 'Was blind, but now I see'],
]

export function SongsDemo() {
  const [by, setBy] = useState(0)
  const [stage, setStage] = useState(false)
  const key = transposeChord('G', by)
  return (
    <div className={screen}>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setBy(b => Math.max(-6, b - 1))} aria-label="Key down" className="pb-press flex h-9 w-9 items-center justify-center rounded-full bg-[#1f1f1f] hover:bg-[#2a2a2a]"><Minus className="h-4 w-4" /></button>
          {/* The knob turns with the key */}
          <div className="relative h-14 w-14 rounded-full border-4 border-[#2a2a2a] bg-[radial-gradient(circle_at_35%_30%,#3a3a3a,#141414)] shadow-lg" aria-hidden>
            <span className="absolute left-1/2 top-1 h-4 w-1 -translate-x-1/2 rounded-full bg-[var(--accent)] transition-transform duration-200 ease-out" style={{ transformOrigin: '50% 23px', transform: `translateX(-50%) rotate(${by * 25}deg)` }} />
          </div>
          <button type="button" onClick={() => setBy(b => Math.min(6, b + 1))} aria-label="Key up" className="pb-press flex h-9 w-9 items-center justify-center rounded-full bg-[#1f1f1f] hover:bg-[#2a2a2a]"><Plus className="h-4 w-4" /></button>
        </div>
        <div>
          <p className={small}>Key</p>
          <p className="font-mono text-lg font-bold" aria-live="polite">{key} <span className="text-xs text-[#8a8a8a]">{by === 0 ? 'original' : `${by > 0 ? '+' : ''}${by}`}</span></p>
        </div>
        <button type="button" onClick={() => setStage(s => !s)} aria-pressed={stage} className={cn('pb-press ml-auto rounded-full px-3 py-1.5 text-xs font-bold', stage ? 'bg-[var(--accent)] text-[#0b0b0b]' : 'bg-[#1f1f1f] text-[#d4d4d4]')}>
          Stage mode
        </button>
      </div>
      <div className={cn('mt-4 overflow-x-auto rounded-xl border-l-4 border-[#3b82f6] transition-colors', stage ? 'bg-black px-4 py-4' : 'bg-[#171717] px-3 py-3')}>
        <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-[0.15em] text-[#3b82f6]">Verse 1</p>
        <pre className={cn('font-mono leading-[1.45]', stage ? 'text-[15px]' : 'text-[11px]')}>
          {(stage ? CHART.slice(0, 2) : CHART).map(([chords, words], i) => (
            <span key={i} className="block [&:not(:last-child)]:mb-1.5">
              <span className="block font-bold text-[var(--accent)]">{transposeLine(chords, by)}</span>
              <span className="block text-[#e5e5e5]">{words}</span>
            </span>
          ))}
        </pre>
      </div>
      <p className="mt-3 text-[11px] text-[#8a8a8a]">{stage ? 'Stage mode: one screen at a time, tap or pedal to turn.' : 'Amazing Grace (traditional). Turn the knob to change key.'}</p>
    </div>
  )
}

// ── Calendar: tap a day; add a rehearsal on a free one ─────────────────────────────────────────

type EventKind = 'gig' | 'rehearsal' | 'deadline'
const KIND_COLOR: Record<EventKind, string> = { gig: '#7dd3a0', rehearsal: '#60a5fa', deadline: '#f472b6' }
const START_EVENTS: Record<number, { kind: EventKind; title: string }> = {
  5: { kind: 'rehearsal', title: 'Rehearsal · Studio 9, 7 pm' },
  12: { kind: 'gig', title: 'The Blue Room · on at 9 pm' },
  13: { kind: 'gig', title: 'Rooftop Café · on at 8 pm' },
  19: { kind: 'rehearsal', title: 'Rehearsal · new songs' },
  24: { kind: 'deadline', title: 'Send the poster to the venue' },
  31: { kind: 'gig', title: 'New Year’s Eve · Harbour Hall' },
}

export function CalendarDemo() {
  const [events, setEvents] = useState(START_EVENTS)
  const [day, setDay] = useState(12)
  const offset = 2 // the month starts on a Tuesday
  const counts = Object.values(events).reduce((c, e) => ({ ...c, [e.kind]: (c[e.kind] ?? 0) + 1 }), {} as Record<string, number>)
  const picked = events[day]
  return (
    <div className={screen}>
      <div className="flex items-baseline justify-between">
        <p className={small}>This month</p>
        <p className="text-[11px] text-[#a3a3a3]" aria-live="polite">{counts.gig ?? 0} gigs · {counts.rehearsal ?? 0} rehearsals</p>
      </div>
      <div className="mt-3 grid grid-cols-7 gap-1 text-center">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className="pb-1 text-[10px] font-bold text-[#6b6b6b]">{d}</span>)}
        {Array.from({ length: offset - 1 }, (_, i) => <span key={`x${i}`} />)}
        {Array.from({ length: 31 }, (_, i) => i + 1).map(d => {
          const e = events[d]
          return (
            <button
              key={d}
              type="button"
              onClick={() => setDay(d)}
              aria-label={`${d}${e ? `: ${e.title}` : ''}`}
              aria-pressed={day === d}
              className={cn('pb-press relative flex aspect-square items-center justify-center rounded-lg text-[12px] font-semibold transition-colors', day === d ? 'bg-white text-[#0b0b0b]' : 'bg-[#171717] text-[#d4d4d4] hover:bg-[#222]')}
            >
              {d}
              {e && <span className="absolute bottom-1 h-1.5 w-1.5 rounded-full" style={{ background: KIND_COLOR[e.kind] }} />}
            </button>
          )
        })}
      </div>
      <div className="mt-3 flex min-h-12 items-center justify-between gap-3 rounded-xl bg-[#171717] px-3 py-2.5">
        {picked ? (
          <>
            <span className="flex items-center gap-2 text-[13px] font-semibold">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: KIND_COLOR[picked.kind] }} />
              {picked.title}
            </span>
            <span className="text-[10px] font-bold uppercase text-[#8a8a8a]">{picked.kind}</span>
          </>
        ) : (
          <>
            <span className="text-[13px] text-[#a3a3a3]">Nothing on the {d(day)}.</span>
            <button type="button" onClick={() => setEvents(ev => ({ ...ev, [day]: { kind: 'rehearsal', title: 'Rehearsal · added just now' } }))} className="pb-press rounded-full bg-[var(--accent)] px-3 py-1.5 text-[11px] font-bold text-[#0b0b0b]">
              + Rehearsal
            </button>
          </>
        )}
      </div>
    </div>
  )
}
const d = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`

// ── Finances: the door decides; everyone's cut is worked out as you slide ───────────────────────

const MEMBERS = ['Aria', 'Dev', 'Kabir', 'Mira']
const PRICE = 400
const COSTS = 11000 // sound ₹8,000 + van ₹3,000
const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`

export function FinanceDemo() {
  const [tickets, setTickets] = useState(120)
  const [fund, setFund] = useState(10)
  const door = tickets * PRICE
  const net = door - COSTS
  const toFund = net > 0 ? (net * fund) / 100 : 0
  const each = net > 0 ? (net - toFund) / MEMBERS.length : 0
  const breakEven = Math.ceil(COSTS / PRICE)
  return (
    <div className={screen}>
      <p className={small}>Gig split · Saturday</p>
      <label className="mt-3 block">
        <span className="flex items-baseline justify-between text-[13px] font-semibold">
          Tickets sold <span className="font-mono text-[var(--accent)]">{tickets}</span>
        </span>
        <input type="range" min={0} max={300} value={tickets} onChange={e => setTickets(Number(e.target.value))} className="mt-2 w-full accent-[var(--accent)]" />
      </label>
      <label className="mt-2 block">
        <span className="flex items-baseline justify-between text-[13px] font-semibold">
          To the band fund <span className="font-mono text-[var(--accent)]">{fund}%</span>
        </span>
        <input type="range" min={0} max={50} step={5} value={fund} onChange={e => setFund(Number(e.target.value))} className="mt-2 w-full accent-[var(--accent)]" />
      </label>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <Stat label="Door" value={inr(door)} />
        <Stat label="Costs" value={inr(COSTS)} />
        <Stat label="Band fund" value={inr(toFund)} />
      </div>
      <ul className="mt-3 space-y-1.5" aria-live="polite">
        {MEMBERS.map(m => (
          <li key={m} className="flex items-center gap-3 rounded-xl bg-[#171717] px-3 py-2">
            <span className="w-12 text-[13px] font-semibold">{m}</span>
            <span className="h-2 flex-1 overflow-hidden rounded-full bg-[#262626]">
              <span className="block h-full origin-left rounded-full bg-[var(--accent)] transition-transform duration-200 ease-out" style={{ transform: `scaleX(${Math.min(1, each / 25000)})` }} />
            </span>
            <span className="w-16 text-right font-mono text-[13px] font-bold">{inr(each)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11px] text-[#8a8a8a]">
        {net > 0 ? `₹${PRICE} a ticket, costs paid first. Everyone sees the same numbers.` : `Below break-even: ${breakEven - tickets} more tickets to cover costs.`}
      </p>
    </div>
  )
}

// ── Merch: sell from the table, stock ticks down ────────────────────────────────────────────────

const ITEMS = [
  { id: 'tee', name: 'Tour tee', price: 800, stock: 12 },
  { id: 'tote', name: 'Tote bag', price: 450, stock: 8 },
  { id: 'stk', name: 'Sticker pack', price: 100, stock: 25 },
]

export function MerchDemo() {
  const [sold, setSold] = useState<Record<string, number>>({})
  const revenue = ITEMS.reduce((n, it) => n + (sold[it.id] ?? 0) * it.price, 0)
  const count = Object.values(sold).reduce((a, b) => a + b, 0)
  return (
    <div className={screen}>
      <div className="flex items-baseline justify-between">
        <p className={small}>Merch table · tonight</p>
        <button type="button" onClick={() => setSold({})} className="pb-press flex items-center gap-1 text-[11px] font-semibold text-[#8a8a8a] hover:text-white"><RotateCcw className="h-3 w-3" /> Restock</button>
      </div>
      <ul className="mt-3 space-y-2">
        {ITEMS.map(it => {
          const left = it.stock - (sold[it.id] ?? 0)
          return (
            <li key={it.id} className="rounded-xl bg-[#171717] p-3">
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold">{it.name} <span className="font-normal text-[#8a8a8a]">· {inr(it.price)}</span></p>
                  <p className={cn('font-mono text-[11px]', left === 0 ? 'text-[#f87171]' : left <= 3 ? 'text-[#fbbf24]' : 'text-[#a3a3a3]')} aria-live="polite">
                    {left === 0 ? 'Sold out' : `${left} left${left <= 3 ? ' · running low' : ''}`}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={left === 0}
                  onClick={() => setSold(s => ({ ...s, [it.id]: (s[it.id] ?? 0) + 1 }))}
                  className="rounded-full bg-[var(--accent)] px-4 py-2 text-xs font-extrabold text-[#0b0b0b] pb-press disabled:bg-[#2a2a2a] disabled:text-[#6b6b6b]"
                >
                  Sell
                </button>
              </div>
              <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-[#262626]">
                <span className="block h-full origin-left rounded-full bg-[var(--accent)] transition-transform duration-200 ease-out" style={{ transform: `scaleX(${left / it.stock})` }} />
              </span>
            </li>
          )
        })}
      </ul>
      <div className="mt-3 grid grid-cols-2 gap-2 text-center">
        <Stat label="Sold" value={String(count)} />
        <Stat label="Takings" value={inr(revenue)} />
      </div>
    </div>
  )
}

// ── Workspaces: channel buttons, like an amp ───────────────────────────────────────────────────

export function WorkspacesDemo({ current, onSwitch }: { current: Workspace; onSwitch: (ws: Workspace) => void }) {
  return (
    <div className={cn(screen, 'flex flex-col items-center gap-5 sm:flex-row sm:items-start')}>
      <div className="w-full sm:w-44">
        <p className={small}>Channel</p>
        <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-1" role="radiogroup" aria-label="Workspace">
          {WORKSPACES.map((ws, i) => {
            const on = ws.id === current.id
            return (
              <button
                key={ws.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onSwitch(ws)}
                className={cn('flex flex-col items-center gap-1.5 rounded-xl border px-2 py-2.5 pb-press text-center transition-colors sm:flex-row sm:text-left', on ? 'border-white/30 bg-[#1f1f1f]' : 'border-white/10 bg-[#141414] hover:bg-[#1a1a1a]')}
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-full transition-[background-color,box-shadow] duration-200" style={{ background: on ? ws.accent : '#2a2a2a', boxShadow: on ? `0 0 10px ${ws.accent}` : 'none' }} />
                <span className="min-w-0">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-[#8a8a8a]">Ch {i + 1}</span>
                  <span className="block truncate text-[12px] font-semibold">{ws.name}</span>
                </span>
              </button>
            )
          })}
        </div>
        <p className="mt-3 hidden text-[11px] text-[#8a8a8a] sm:block">{current.kind}. Each space keeps its own songs, shows, money and people.</p>
      </div>
      <PhoneToday ws={current} />
    </div>
  )
}

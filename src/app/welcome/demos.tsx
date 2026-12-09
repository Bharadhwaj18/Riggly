'use client'

// What each pedal does: a small working screen plus the knobs that drive it. Everything here is made-up
// sample data: fictional bands, people and venues, and traditional / public-domain songs.

import { useId, useMemo, useState, type ReactNode } from 'react'
import {
  DndContext, closestCenter, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors, type DragEndEvent,
} from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, RotateCcw } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Knob } from './Knob'

const label = 'text-[10px] font-bold uppercase tracking-[0.16em] text-[#fff]/45'
const tile = 'rounded-xl bg-[#fff]/[.04] shadow-[0_0_0_1px_rgba(255,255,255,.05)]'

/** The pedal's display: a dark inset screen. */
function Screen({ children, className }: { children: ReactNode; className?: string }) {
  return (
    // A black bezel round the display, and a faint reflection across the glass.
    <div className="rounded-[22px] bg-[#050505] p-[5px] shadow-[0_1px_0_rgba(255,255,255,.4),0_-1px_0_rgba(0,0,0,.25),inset_0_1px_2px_rgba(0,0,0,.8)]">
      <div className={cn('lp-screen relative overflow-hidden rounded-[17px] bg-[#0c0c0c] p-3 sm:p-4 text-[#f2f2f2] tabular-nums shadow-[inset_0_2px_10px_rgba(0,0,0,.8)]', className)}>
        {children}
        <span className="pointer-events-none absolute inset-0 bg-[linear-gradient(115deg,rgba(255,255,255,.06)_0%,rgba(255,255,255,.015)_35%,transparent_36%)]" aria-hidden />
      </div>
    </div>
  )
}

/** The row of knobs under the screen, printed on the enclosure. */
function Controls({ children, hint }: { children: ReactNode; hint: string }) {
  return (
    <div className="mt-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="flex gap-5">{children}</div>
      <p className="max-w-[12rem] text-[11px] font-semibold leading-snug text-[#000]/60">{hint}</p>
    </div>
  )
}

function Stat({ name, value }: { name: string; value: string }) {
  return (
    <div className={cn(tile, 'px-2 py-2.5 text-center')}>
      <p className="text-[9px] font-bold uppercase tracking-wider text-[#fff]/45">{name}</p>
      <p className="mt-0.5 font-mono text-sm font-bold">{value}</p>
    </div>
  )
}

const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
const clock = (mins: number) => {
  const h = Math.floor(mins / 60) % 24
  const m = Math.floor(mins % 60)
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h >= 12 ? 'pm' : 'am'}`
}

// ── Workspaces, and the phone used in the hero ─────────────────────────────────────────────────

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
    <div className={cn('w-[236px] shrink-0 rounded-[2.2rem] bg-[#0f0f0f] p-2.5 shadow-[0_0_0_1px_rgba(255,255,255,.08),0_30px_60px_-20px_rgba(0,0,0,.9)]', className)}>
      <div className="mx-auto mb-2 h-1.5 w-14 rounded-full bg-[#fff]/10" aria-hidden />
      <div className="space-y-2 rounded-[1.6rem] bg-[#141414] p-3.5 text-left tabular-nums">
        <div className="flex items-center justify-between">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#fff]/45">Today</p>
          <span className="lp-color rounded-full px-2 py-0.5 text-[9px] font-bold text-[#0b0b0b]" style={{ backgroundColor: ws.accent }}>{ws.name}</span>
        </div>
        <div className={cn(tile, 'p-3')}>
          <p className={label}>Next gig · {ws.gig.day}</p>
          <p className="mt-1 font-display text-base font-bold tracking-[-0.01em]">{ws.gig.venue}</p>
          <p className="text-[11px] text-[#fff]/60">{ws.gig.call}</p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className={cn(tile, 'p-2.5')}>
            <p className="text-[9px] font-bold uppercase tracking-wider text-[#fff]/45">Setlist</p>
            <p className="mt-0.5 text-sm font-bold">{ws.set.songs} songs</p>
            <p className="text-[10px] text-[#fff]/60">{ws.set.mins} min</p>
          </div>
          <div className={cn(tile, 'p-2.5')}>
            <p className="text-[9px] font-bold uppercase tracking-wider text-[#fff]/45">You’re owed</p>
            <p className="lp-color mt-0.5 text-sm font-bold" style={{ color: ws.accent }}>{ws.owed}</p>
            <p className="text-[10px] text-[#fff]/60">from 2 gigs</p>
          </div>
        </div>
        <div className={cn(tile, 'flex items-center justify-between px-3 py-2')}>
          <span className="text-[11px] font-semibold text-[#fff]/80">Merch</span>
          <span className="text-[11px] text-[#fff]/60">{ws.merch}</span>
        </div>
        <div className="lp-color flex h-9 items-center justify-center rounded-xl text-[11px] font-extrabold text-[#0b0b0b]" style={{ backgroundColor: ws.accent }}>
          Open Stage mode
        </div>
      </div>
    </div>
  )
}

export function WorkspacesPedal({ current, onSwitch }: { current: Workspace; onSwitch: (ws: Workspace) => void }) {
  const index = WORKSPACES.findIndex(w => w.id === current.id)
  return (
    <>
      <Screen className="flex flex-col items-center gap-4 sm:flex-row sm:justify-between">
        <div className="w-full sm:w-44">
          <p className={label}>Channel {index + 1}</p>
          <ul className="mt-3 space-y-1.5">
            {WORKSPACES.map((ws, i) => (
              <li key={ws.id}>
                <button type="button" onClick={() => onSwitch(ws)} aria-pressed={i === index}
                  className={cn('lp-press flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left', i === index ? 'bg-[#fff]/10' : 'lp-hover-soft')}>
                  <span className="lp-color h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: i === index ? ws.accent : '#2a2a2a', boxShadow: i === index ? `0 0 10px ${ws.accent}` : 'none' }} />
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-semibold">{ws.name}</span>
                    <span className="block text-[10px] text-[#fff]/45">{ws.kind}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <PhoneToday ws={current} />
      </Screen>
      <Controls hint="Turn the channel knob. The whole page follows the band you switch to.">
        <Knob label="Channel" value={index} min={0} max={2} detents={['1', '2', '3']} onChange={i => onSwitch(WORKSPACES[i])} format={i => WORKSPACES[i].name} size={56} />
      </Controls>
    </>
  )
}

// ── Setlists: drag to reorder; the knobs set the start time and the gap between songs ──────────

interface Song { id: string; title: string; key: string; bpm: number; secs: number }
const SONGS: Song[] = [
  { id: '1', title: 'House of the Rising Sun', key: 'Am', bpm: 76, secs: 272 },
  { id: '2', title: 'Wild Mountain Thyme', key: 'D', bpm: 104, secs: 214 },
  { id: '3', title: 'Scarborough Fair', key: 'Em', bpm: 92, secs: 236 },
  { id: '4', title: 'Danny Boy', key: 'C', bpm: 66, secs: 251 },
  { id: '5', title: 'Greensleeves', key: 'Am', bpm: 84, secs: 198 },
]
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

function SongRow({ song, at }: { song: Song; at: string }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: song.id })
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(tile, 'flex items-center gap-2 px-2 py-1.5', isDragging && 'relative z-10 bg-[#1d1d1d] shadow-[0_0_0_2px_var(--accent),0_12px_24px_-8px_rgba(0,0,0,.8)]')}
    >
      <button type="button" {...attributes} {...listeners} aria-label={`Move ${song.title}`} className="flex h-9 w-7 cursor-grab touch-none items-center justify-center text-[#fff]/35 hover:text-[#fff] active:cursor-grabbing">
        <GripVertical className="h-4 w-4" />
      </button>
      <span className="w-[3.75rem] shrink-0 font-mono text-[11px] text-[#fff]/50">{at}</span>
      <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{song.title}</span>
      <span className="lp-color font-mono text-[11px] font-bold text-[var(--accent)]">{song.key}</span>
      <span className="w-8 text-right font-mono text-[10px] text-[#fff]/45">{song.bpm}</span>
    </li>
  )
}

export function SetlistPedal() {
  const [songs, setSongs] = useState(SONGS)
  const [start, setStart] = useState(21 * 60)
  const [gap, setGap] = useState(30)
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
    const starts = songs.map((_, i) => clock(start + songs.slice(0, i).reduce((n, s) => n + s.secs + gap, 0) / 60))
    const total = songs.reduce((n, s) => n + s.secs, 0) + gap * (songs.length - 1)
    const keyChanges = songs.slice(1).filter((s, i) => s.key !== songs[i].key).length
    const jump = songs.slice(1).reduce((best, s, i) => Math.max(best, Math.abs(s.bpm - songs[i].bpm)), 0)
    return { starts, total, keyChanges, jump, end: clock(start + total / 60) }
  }, [songs, start, gap])

  const points = songs.map((s, i) => `${(i / (songs.length - 1)) * 100},${30 - ((s.bpm - 60) / 50) * 28}`).join(' ')

  return (
    <>
      <Screen>
        <div className="mb-3 flex items-baseline justify-between">
          <p className={label}>Saturday set · drag to reorder</p>
          <p className="font-mono text-[10px] text-[#fff]/45">BPM</p>
        </div>
        <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={songs.map(s => s.id)} strategy={verticalListSortingStrategy}>
            <ol className="space-y-1.5">
              {songs.map((s, i) => <SongRow key={s.id} song={s} at={stats.starts[i]} />)}
            </ol>
          </SortableContext>
        </DndContext>
        <div className="mt-3 grid grid-cols-3 gap-2" aria-live="polite">
          <Stat name="Runtime" value={mmss(stats.total)} />
          <Stat name="Ends" value={stats.end} />
          <Stat name="Key changes" value={String(stats.keyChanges)} />
        </div>
        <div className={cn(tile, 'mt-2 p-3')}>
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#fff]/45">Energy through the set</p>
            <p className="text-[10px] text-[#fff]/45">biggest jump {stats.jump} bpm</p>
          </div>
          <svg viewBox="-2 0 104 32" className="mt-2 h-9 w-full" preserveAspectRatio="none" aria-hidden>
            <polyline points={points} fill="none" stroke="var(--accent)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          </svg>
        </div>
      </Screen>
      <Controls hint="Turn Start and Gap. Every start time and the finish move with them.">
        <Knob label="Start" value={start} min={19 * 60} max={23 * 60} step={15} onChange={setStart} format={clock} />
        <Knob label="Gap" value={gap} min={0} max={180} step={15} onChange={setGap} format={v => `${v} seconds between songs`} />
      </Controls>
    </>
  )
}

// ── Songs: the Key knob transposes the chart; Size and Stage mode make it readable on stage ─────

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const transposeChord = (chord: string, by: number) => {
  const m = chord.match(/^([A-G]#?)(.*)$/)
  return m ? NOTES[(NOTES.indexOf(m[1]) + by + 120) % 12] + m[2] : chord
}
const transposeLine = (line: string, by: number) => line.replace(/[A-G]#?[^\s]*/g, c => transposeChord(c, by))
const CHART: [string, string][] = [
  ['G           G7       C      G', 'Amazing grace, how sweet the sound'],
  ['G                    D', 'That saved a wretch like me'],
  ['G           G7       C      G', 'I once was lost, but now am found'],
  ['G         D        G', 'Was blind, but now I see'],
]

export function SongsPedal() {
  const [by, setBy] = useState(0)
  const [size, setSize] = useState(12)
  const [stage, setStage] = useState(false)
  return (
    <>
      <Screen className={cn('lp-color', stage && 'bg-[#000]')}>
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className={label}>Amazing Grace · traditional</p>
            <p className="mt-1 font-mono text-lg font-bold" aria-live="polite">
              Key of {transposeChord('G', by)} <span className="text-xs font-semibold text-[#fff]/45">{by === 0 ? 'original' : `${by > 0 ? '+' : ''}${by}`}</span>
            </p>
          </div>
          <button type="button" onClick={() => setStage(s => !s)} aria-pressed={stage}
            className={cn('lp-press lp-color rounded-full px-3.5 py-2 text-xs font-bold', stage ? 'bg-[var(--accent)] text-[#0b0b0b]' : 'bg-[#fff]/10 text-[#fff]/80')}>
            Stage mode
          </button>
        </div>
        <div className="mt-3 overflow-x-auto rounded-xl bg-[#fff]/[.03] px-3 py-3 shadow-[inset_3px_0_0_#3b82f6]">
          <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-[0.15em] text-[#60a5fa]">Verse 1</p>
          <pre className="font-mono leading-[1.45]" style={{ fontSize: stage ? size + 3 : size }}>
            {(stage ? CHART.slice(0, 2) : CHART).map(([chords, words], i) => (
              <span key={i} className="block [&:not(:last-child)]:mb-1.5">
                <span className="lp-color block font-bold text-[var(--accent)]">{transposeLine(chords, by)}</span>
                <span className="block text-[#fff]/90">{words}</span>
              </span>
            ))}
          </pre>
        </div>
        <p className="mt-2 text-[11px] text-[#fff]/45">{stage ? 'One screen at a time. Tap, or a page-turner pedal, to turn.' : 'Chords sit over the words, in sections.'}</p>
      </Screen>
      <Controls hint="Turn Key to transpose every chord. Size for reading from the floor.">
        <Knob label="Key" value={by} min={-6} max={6} onChange={setBy} format={v => `Key of ${transposeChord('G', v)}`} />
        <Knob label="Size" value={size} min={10} max={16} onChange={setSize} format={v => `${v} point text`} />
      </Controls>
    </>
  )
}

// ── Calendar: the View knob filters; tap a day, add a rehearsal on a free one ──────────────────

type EventKind = 'gig' | 'rehearsal' | 'deadline'
const KINDS: (EventKind | 'all')[] = ['all', 'gig', 'rehearsal', 'deadline']
const KIND_COLOR: Record<EventKind, string> = { gig: '#7dd3a0', rehearsal: '#60a5fa', deadline: '#f472b6' }
const START_EVENTS: Record<number, { kind: EventKind; title: string }> = {
  5: { kind: 'rehearsal', title: 'Rehearsal · Studio 9, 7 pm' },
  12: { kind: 'gig', title: 'The Blue Room · on at 9 pm' },
  13: { kind: 'gig', title: 'Rooftop Café · on at 8 pm' },
  19: { kind: 'rehearsal', title: 'Rehearsal · new songs' },
  24: { kind: 'deadline', title: 'Send the poster to the venue' },
  31: { kind: 'gig', title: 'New Year’s Eve · Harbour Hall' },
}
const nth = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`

export function CalendarPedal() {
  const [events, setEvents] = useState(START_EVENTS)
  const [day, setDay] = useState(12)
  const [view, setView] = useState(0)
  const kind = KINDS[view]
  const count = (k: EventKind) => Object.values(events).filter(e => e.kind === k).length
  const picked = events[day]
  return (
    <>
      <Screen>
        <div className="flex items-baseline justify-between">
          <p className={label}>This month</p>
          <p className="text-[11px] text-[#fff]/60" aria-live="polite">{plural(count('gig'), 'gig')} · {plural(count('rehearsal'), 'rehearsal')}</p>
        </div>
        <div className="mt-3 grid grid-cols-7 gap-1 text-center">
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className="pb-1 text-[10px] font-bold text-[#fff]/35">{d}</span>)}
          <span />
          {Array.from({ length: 31 }, (_, i) => i + 1).map(d => {
            const e = events[d]
            const shown = e && (kind === 'all' || e.kind === kind)
            return (
              <button key={d} type="button" onClick={() => setDay(d)} aria-label={`${nth(d)}${e ? `: ${e.title}` : ''}`} aria-pressed={day === d}
                className={cn('lp-press relative flex aspect-square items-center justify-center rounded-lg text-[12px] font-semibold', day === d ? 'bg-[#fff] text-[#0b0b0b]' : 'lp-hover-soft bg-[#fff]/[.04] text-[#fff]/80')}>
                {d}
                {e && <span className="absolute bottom-1 h-1.5 w-1.5 rounded-full transition-opacity duration-150 ease-out" style={{ backgroundColor: KIND_COLOR[e.kind], opacity: shown ? 1 : 0.12 }} />}
              </button>
            )
          })}
        </div>
        <div className={cn(tile, 'mt-3 flex min-h-12 items-center justify-between gap-3 px-3 py-2')}>
          {picked ? (
            <>
              <span className="flex items-center gap-2 text-[13px] font-semibold">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: KIND_COLOR[picked.kind] }} />
                {picked.title}
              </span>
              <span className="text-[10px] font-bold uppercase text-[#fff]/45">{picked.kind}</span>
            </>
          ) : (
            <>
              <span className="text-[13px] text-[#fff]/60">Nothing on the {nth(day)}.</span>
              <button type="button" onClick={() => setEvents(ev => ({ ...ev, [day]: { kind: 'rehearsal', title: 'Rehearsal · added just now' } }))}
                className="lp-press lp-color rounded-full bg-[var(--accent)] px-3 py-1.5 text-[11px] font-bold text-[#0b0b0b]">
                + Rehearsal
              </button>
            </>
          )}
        </div>
      </Screen>
      <Controls hint="Turn View to pick out gigs, rehearsals or deadlines. Tap a free day to book a rehearsal.">
        <Knob label="View" value={view} min={0} max={3} detents={['All', 'Gig', 'Reh', 'Due']} onChange={setView} format={v => (v === 0 ? 'Everything' : `${KINDS[v]}s only`)} size={56} />
      </Controls>
    </>
  )
}

// ── Finances: three knobs decide the night; everyone's cut is worked out as you turn ───────────

const MEMBERS = ['Aria', 'Dev', 'Kabir', 'Mira']
const COSTS = 11000 // sound ₹8,000 + van ₹3,000

export function FinancePedal() {
  const [tickets, setTickets] = useState(120)
  const [price, setPrice] = useState(400)
  const [fund, setFund] = useState(10)
  const door = tickets * price
  const net = door - COSTS
  const toFund = net > 0 ? (net * fund) / 100 : 0
  const each = net > 0 ? (net - toFund) / MEMBERS.length : 0
  const short = Math.ceil(COSTS / price) - tickets
  return (
    <>
      <Screen>
        <p className={label}>Gig split · {plural(tickets, 'ticket')} at {inr(price)}</p>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <Stat name="Door" value={inr(door)} />
          <Stat name="Costs" value={inr(COSTS)} />
          <Stat name="Band fund" value={inr(toFund)} />
        </div>
        <ul className="mt-2 space-y-1.5" aria-live="polite">
          {MEMBERS.map(m => (
            <li key={m} className={cn(tile, 'flex items-center gap-3 px-3 py-2')}>
              <span className="w-12 text-[13px] font-semibold">{m}</span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-[#fff]/10">
                <span className="lp-bar lp-color block h-full origin-left rounded-full bg-[var(--accent)]" style={{ transform: `scaleX(${Math.min(1, each / 40000)})` }} />
              </span>
              <span className="w-[4.5rem] text-right font-mono text-[13px] font-bold">{inr(each)}</span>
            </li>
          ))}
        </ul>
        <p className={cn('mt-2 text-[11px]', net > 0 ? 'text-[#fff]/45' : 'text-[#fbbf24]')}>
          {net > 0 ? 'Costs are paid first. Everyone sees the same numbers.' : `Below break-even: ${plural(short, 'more ticket')} to cover costs.`}
        </p>
      </Screen>
      <Controls hint="Turn the knobs and watch everyone’s cut change.">
        <Knob label="Tickets" value={tickets} min={0} max={300} step={5} onChange={setTickets} format={v => plural(v, 'ticket')} />
        <Knob label="Price" value={price} min={200} max={800} step={50} onChange={setPrice} format={v => `${inr(v)} a ticket`} />
        <Knob label="Fund" value={fund} min={0} max={50} step={5} onChange={setFund} format={v => `${v}% to the band fund`} />
      </Controls>
    </>
  )
}

// ── Merch: sell from the table, stock ticks down; the knob prices the tee ──────────────────────

const ITEMS = [
  { id: 'tee', name: 'Tour tee', price: 800, stock: 12 },
  { id: 'tote', name: 'Tote bag', price: 450, stock: 8 },
  { id: 'stk', name: 'Sticker pack', price: 100, stock: 25 },
]

export function MerchPedal() {
  const [sold, setSold] = useState<Record<string, number>>({})
  const [tee, setTee] = useState(800)
  const priceOf = (id: string, base: number) => (id === 'tee' ? tee : base)
  const revenue = ITEMS.reduce((n, it) => n + (sold[it.id] ?? 0) * priceOf(it.id, it.price), 0)
  const count = Object.values(sold).reduce((a, b) => a + b, 0)
  return (
    <>
      <Screen>
        <div className="flex items-baseline justify-between">
          <p className={label}>Merch table · tonight</p>
          <button type="button" onClick={() => setSold({})} className="lp-press flex items-center gap-1 text-[11px] font-semibold text-[#fff]/50 hover:text-[#fff]">
            <RotateCcw className="h-3 w-3" /> Restock
          </button>
        </div>
        <ul className="mt-3 space-y-2">
          {ITEMS.map(it => {
            const left = it.stock - (sold[it.id] ?? 0)
            return (
              <li key={it.id} className={cn(tile, 'p-3')}>
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-semibold">{it.name} <span className="font-normal text-[#fff]/45">· {inr(priceOf(it.id, it.price))}</span></p>
                    <p className={cn('font-mono text-[11px]', left === 0 ? 'text-[#f87171]' : left <= 3 ? 'text-[#fbbf24]' : 'text-[#fff]/55')} aria-live="polite">
                      {left === 0 ? 'Sold out' : `${left} left${left <= 3 ? ' · running low' : ''}`}
                    </p>
                  </div>
                  <button type="button" disabled={left === 0} onClick={() => setSold(s => ({ ...s, [it.id]: (s[it.id] ?? 0) + 1 }))}
                    className="lp-press lp-color rounded-full bg-[var(--accent)] px-4 py-2 text-xs font-extrabold text-[#0b0b0b] disabled:bg-[#fff]/10 disabled:text-[#fff]/35">
                    Sell
                  </button>
                </div>
                <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-[#fff]/10">
                  <span className="lp-bar lp-color block h-full origin-left rounded-full bg-[var(--accent)]" style={{ transform: `scaleX(${left / it.stock})` }} />
                </span>
              </li>
            )
          })}
        </ul>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Stat name="Sold" value={String(count)} />
          <Stat name="Takings" value={inr(revenue)} />
        </div>
      </Screen>
      <Controls hint="Sell a few, then turn the tee price. Takings follow.">
        <Knob label="Tee ₹" value={tee} min={500} max={1200} step={50} onChange={setTee} format={v => `Tee at ${inr(v)}`} />
      </Controls>
    </>
  )
}

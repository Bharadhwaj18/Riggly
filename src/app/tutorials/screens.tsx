// Drawn screens of Riggly for the tutorials page: the real layout, labels and buttons, filled with made-up
// sample data (fictional bands, people and venues; traditional songs). Server-safe. Colours follow the app's
// dark theme and are literal, because the app theme redefines "white".

import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

const G = '#7dd3a0' // the app's green accent

// ── Building blocks ────────────────────────────────────────────────────────────────────────────

type Tab = 'Today' | 'Calendar' | 'Setlists' | 'Finance' | 'More'

export function Phone({ children, tab, bare }: { children: ReactNode; tab?: Tab; bare?: boolean }) {
  return (
    <div className="w-[256px] shrink-0 rounded-[2.4rem] bg-[#0f0f0f] p-2 shadow-[0_0_0_1px_rgba(255,255,255,.1),0_0_0_7px_#1a1a1a,0_40px_70px_-25px_rgba(0,0,0,.95)]">
      <div className={cn('relative flex h-[500px] flex-col overflow-hidden rounded-[2rem] text-left text-[#f2f2f2]', bare ? 'bg-[#000]' : 'bg-[#0b0b0c]')}>
        <div className="flex h-7 shrink-0 items-center justify-between px-5 text-[10px] font-semibold text-[#fff]/70" aria-hidden>
          <span>9:41</span>
          <span className="h-4 w-16 rounded-full bg-[#000]" />
          <span>●●● 5G</span>
        </div>
        <div className="min-h-0 flex-1 overflow-hidden px-3.5 pb-2">{children}</div>
        {tab && (
          <div className="grid shrink-0 grid-cols-5 border-t border-[#fff]/[.06] bg-[#0b0b0c] px-1 pb-3 pt-2 text-center text-[8.5px] font-semibold">
            {(['Today', 'Calendar', 'Setlists', 'Finance', 'More'] as Tab[]).map(t => (
              <span key={t} className={t === tab ? 'text-[#fff]' : 'text-[#fff]/40'}>
                <span className={cn('mx-auto mb-1 block h-4 w-4 rounded-md', t === tab ? 'bg-[#fff]' : 'bg-[#fff]/20')} />
                {t}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function Title({ children, eyebrow, action }: { children: ReactNode; eyebrow?: string; action?: ReactNode }) {
  return (
    <div className="mb-3 mt-1 flex items-end justify-between gap-2">
      <div>
        {eyebrow && <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-[#fff]/40">{eyebrow}</p>}
        <p className="font-display text-[22px] font-bold leading-tight tracking-[-0.02em]">{children}</p>
      </div>
      {action}
    </div>
  )
}

const Card = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cn('rounded-2xl border border-[#262626] bg-[#141414] p-3', className)}>{children}</div>
)
const Btn = ({ children, ghost, className }: { children: ReactNode; ghost?: boolean; className?: string }) => (
  <span className={cn('inline-flex items-center justify-center whitespace-nowrap rounded-xl px-3 py-2 text-[11px] font-bold', ghost ? 'border border-[#3a3a3a] text-[#fff]/85' : 'bg-[#f2f2f2] text-[#0b0b0c]', className)}>{children}</span>
)
const Chip = ({ children, on, color }: { children: ReactNode; on?: boolean; color?: string }) => (
  <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-semibold', on ? 'bg-[#fff]/12 text-[#fff]' : 'border border-[#262626] text-[#fff]/50')}>
    {color && <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />}{children}
  </span>
)
const Field = ({ label, value, placeholder }: { label: string; value?: string; placeholder?: string }) => (
  <div className="mb-2">
    <p className="mb-1 text-[10px] font-semibold text-[#fff]/55">{label}</p>
    <p className={cn('rounded-xl border border-[#262626] bg-[#141414] px-3 py-2 text-[12px]', !value && 'text-[#fff]/30')}>{value ?? placeholder}</p>
  </div>
)
const Search = ({ placeholder }: { placeholder: string }) => (
  <p className="mb-2.5 rounded-xl border border-[#262626] bg-[#141414] px-3 py-2 text-[11px] text-[#fff]/35">⌕ {placeholder}</p>
)
const Row = ({ left, right, sub, handle }: { left: ReactNode; right?: ReactNode; sub?: ReactNode; handle?: boolean }) => (
  <div className="flex items-center gap-2 border-b border-[#fff]/[.05] py-2 last:border-0">
    {handle && <span className="text-[11px] text-[#fff]/25">⋮⋮</span>}
    <div className="min-w-0 flex-1">
      <p className="truncate text-[12px] font-semibold">{left}</p>
      {sub && <p className="truncate text-[10px] text-[#fff]/45">{sub}</p>}
    </div>
    {right && <span className="shrink-0 font-mono text-[10px] text-[#fff]/60">{right}</span>}
  </div>
)
const Label = ({ children }: { children: ReactNode }) => <p className="mb-1.5 mt-3 text-[9px] font-bold uppercase tracking-[0.18em] text-[#fff]/40">{children}</p>

// ── Getting started ────────────────────────────────────────────────────────────────────────────

export function TodayScreen() {
  return (
    <Phone tab="Today">
      <Title eyebrow="Saturday 14 December">Today</Title>
      <div className="rounded-2xl bg-[#1c1c1c] p-3.5">
        <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-[#a3a3a3]">Next show · in 2 days</p>
        <p className="mt-1 font-display text-lg font-bold">The Blue Room</p>
        <p className="text-[11px] text-[#a3a3a3]">Mon 16 Dec · Soundcheck 6:00 pm</p>
        <div className="mt-3 flex items-center justify-between rounded-xl bg-[#fff]/[.06] px-3 py-2 text-[11px]"><span>Setlist · 14 songs</span><span style={{ color: G }}>62 min</span></div>
      </div>
      <Label>Your tasks</Label>
      <Card className="py-1">
        <Row left="Send the poster to the venue" sub="Due tomorrow" right="○" />
        <Row left="Restring the acoustic" sub="Due Sun" right="○" />
      </Card>
      <Label>Add</Label>
      <div className="grid grid-cols-3 gap-1.5"><Btn ghost>Show</Btn><Btn ghost>Setlist</Btn><Btn ghost>Song</Btn></div>
    </Phone>
  )
}

export function NewWorkspaceScreen() {
  return (
    <Phone>
      <Title eyebrow="New">Create workspace</Title>
      <Field label="Workspace name" value="The Night Owls" />
      <p className="mb-1 text-[10px] font-semibold text-[#fff]/55">What is it for?</p>
      <div className="mb-3 flex flex-wrap gap-1.5"><Chip on>Band</Chip><Chip>Collective</Chip><Chip>Solo artist</Chip></div>
      <p className="mb-1 text-[10px] font-semibold text-[#fff]/55">Colour</p>
      <div className="mb-3 flex gap-2">{['#7dd3a0', '#fbbf24', '#60a5fa', '#f472b6', '#a78bfa'].map((c, i) => <span key={c} className={cn('h-6 w-6 rounded-full', i === 0 && 'ring-2 ring-[#fff] ring-offset-2 ring-offset-[#0b0b0c]')} style={{ backgroundColor: c }} />)}</div>
      <Card className="mb-3 flex items-center justify-between"><span className="text-[11px]">Create an invite link now</span><span className="h-4 w-7 rounded-full p-0.5" style={{ backgroundColor: G }}><span className="ml-auto block h-3 w-3 rounded-full bg-[#0b0b0c]" /></span></Card>
      <Btn className="w-full">Create workspace</Btn>
    </Phone>
  )
}

export function InviteScreen() {
  return (
    <Phone>
      <Title eyebrow="Settings">Invites</Title>
      <Card>
        <p className="text-[11px] font-semibold">Invite link (works for 7 days)</p>
        <p className="mt-2 truncate rounded-lg bg-[#0b0b0c] px-2.5 py-2 font-mono text-[10px] text-[#fff]/60">riggly.in/invite/k3Xq…9Pz</p>
        <div className="mt-2.5 grid grid-cols-2 gap-1.5"><Btn ghost>Copy</Btn><Btn>Send a link on WhatsApp</Btn></div>
      </Card>
      <p className="mt-2 px-1 text-[10px] leading-relaxed text-[#fff]/45">A 7-day link for people to join as members. You can make more later.</p>
      <Label>Members</Label>
      <Card className="py-1">
        <Row left="Aria" right="Owner" />
        <Row left="Dev" right="Admin" />
        <Row left="Kabir" right="Member" />
        <Row left="Mira" right="Member" />
      </Card>
    </Phone>
  )
}

// ── Setlists ───────────────────────────────────────────────────────────────────────────────────

export function SetlistsScreen() {
  return (
    <Phone tab="Setlists">
      <Title action={<Btn>New setlist</Btn>}>Setlists</Title>
      <Search placeholder="Search setlists…" />
      <Card className="py-1">
        <Row left="The Blue Room" sub="Mon 16 Dec · Show night" right="14 · 62m" />
        <Row left="Rooftop Café" sub="Fri 20 Dec · Show night" right="9 · 41m" />
        <Row left="New Year’s Eve" sub="Tue 31 Dec · Harbour Hall" right="22 · 1h48" />
        <Row left="Acoustic set" sub="No date" right="6 · 24m" />
      </Card>
    </Phone>
  )
}

export function SetlistScreen() {
  return (
    <Phone tab="Setlists">
      <Title eyebrow="Mon 16 Dec · The Blue Room">Saturday set</Title>
      <div className="mb-2 flex gap-1.5"><Btn className="flex-1 px-2">Stage mode</Btn><Btn ghost className="px-2">Save offline</Btn><Btn ghost className="px-2">Print</Btn></div>
      <p className="mb-2 text-[10px] text-[#fff]/50">Estimated time <span className="font-mono text-[#fff]/80">1:02:30</span></p>
      <Label>Entry</Label>
      <Card className="py-0.5">
        <Row handle left="House of the Rising Sun" right="Am" />
        <Row handle left="Wild Mountain Thyme" right="D" />
      </Card>
      <Label>Main Set</Label>
      <Card className="py-0.5">
        <Row handle left="Scarborough Fair" right="Em" />
        <Row handle left="Danny Boy" right="C" />
        <Row handle left="Greensleeves" right="Am" />
      </Card>
    </Phone>
  )
}

export function StageScreen() {
  return (
    <Phone bare>
      <div className="flex items-center justify-between py-1 text-[10px] text-[#fff]/45"><span>3 of 14</span><span>Leave stage mode ✕</span></div>
      <p className="font-display text-xl font-bold">Scarborough Fair</p>
      <p className="mb-3 text-[10px] text-[#fff]/45">Key of Em · 92 bpm</p>
      <p className="mb-1 text-[10px] font-extrabold uppercase tracking-[0.15em] text-[#60a5fa]">Verse 1</p>
      <pre className="font-mono text-[14px] leading-[1.5]">
        <span className="block font-bold" style={{ color: G }}>Em        D     Em</span>
        <span className="block">Are you going to</span>
        <span className="block font-bold" style={{ color: G }}>G    Em   A    Em</span>
        <span className="block">Scarborough Fair?</span>
        <span className="block font-bold" style={{ color: G }}>Em   G       D</span>
        <span className="block">Parsley, sage,</span>
        <span className="block font-bold" style={{ color: G }}>Em    D      Em</span>
        <span className="block">rosemary and thyme</span>
      </pre>
      <div className="absolute inset-x-3.5 bottom-4 flex gap-2"><Btn ghost className="flex-1">Previous song</Btn><Btn className="flex-1">Next song</Btn></div>
    </Phone>
  )
}

// ── Songs ──────────────────────────────────────────────────────────────────────────────────────

export function SongsScreen() {
  return (
    <Phone tab="More">
      <Title action={<Btn>Add a song</Btn>}>Songs</Title>
      <Search placeholder="Search by title, artist, key or tag…" />
      <div className="mb-2.5 flex flex-wrap gap-1.5"><Chip on>Folk</Chip><Chip>Ballad</Chip><Chip>Upbeat</Chip><Chip>Encore</Chip></div>
      <Card className="py-1">
        <Row left="Amazing Grace" sub="Traditional · Folk" right="G" />
        <Row left="Danny Boy" sub="Traditional · Ballad" right="C" />
        <Row left="Greensleeves" sub="Traditional" right="Am" />
        <Row left="Scarborough Fair" sub="Traditional · Folk" right="Em" />
        <Row left="Wild Mountain Thyme" sub="Traditional · Upbeat" right="D" />
      </Card>
    </Phone>
  )
}

export function SongScreen() {
  return (
    <Phone tab="More">
      <Title eyebrow="Traditional · 72 bpm · 3/4">Amazing Grace</Title>
      <div className="mb-2.5 flex items-center justify-between rounded-xl border border-[#262626] bg-[#141414] px-2 py-1.5">
        <span className="text-[10px] text-[#fff]/55">Transpose</span>
        <span className="flex items-center gap-2"><Btn ghost className="px-2 py-1">−</Btn><span className="font-mono text-[12px] font-bold">A <span className="text-[#fff]/40">+2</span></span><Btn ghost className="px-2 py-1">+</Btn></span>
      </div>
      <Card className="mb-2 border-l-[3px] border-l-[#3b82f6]">
        <p className="mb-1 text-[9px] font-extrabold uppercase tracking-[0.15em] text-[#60a5fa]">Verse 1</p>
        <pre className="font-mono text-[10.5px] leading-[1.45]">
          <span className="block font-bold" style={{ color: G }}>A           A7       D      A</span>
          <span className="block">Amazing grace, how sweet</span>
          <span className="block font-bold" style={{ color: G }}>A                    E</span>
          <span className="block">That saved a wretch like me</span>
        </pre>
      </Card>
      <Card>
        <p className="text-[9px] font-bold uppercase tracking-[0.15em] text-[#fff]/40">Band notes</p>
        <p className="mt-1 text-[11px] text-[#fff]/75">Capo 2 for the acoustic. Last verse a cappella.</p>
      </Card>
    </Phone>
  )
}

export function SongEditScreen() {
  return (
    <Phone>
      <Title eyebrow="Edit">Amazing Grace</Title>
      <div className="grid grid-cols-2 gap-x-2"><Field label="Song name" value="Amazing Grace" /><Field label="Artist" value="Traditional" /><Field label="Key" value="G" /><Field label="Tempo" value="72" /></div>
      <div className="mb-1 flex items-center justify-between"><p className="text-[10px] font-semibold text-[#fff]/55">Chord chart</p><Btn ghost className="px-2 py-1 text-[9.5px]">Import from PDF</Btn></div>
      <Card className="space-y-2 p-2.5">
        {['Verse 1', 'Chorus'].map((s, i) => (
          <div key={s} className="rounded-xl bg-[#0b0b0c] p-2">
            <p className="mb-1 flex justify-between text-[9px] font-extrabold uppercase tracking-[0.12em] text-[#60a5fa]"><span>{s}</span><span className="text-[#fff]/30">⋮⋮</span></p>
            <p className="font-mono text-[10px] leading-snug">
              <span className={cn('block font-bold', i === 1 && 'rounded bg-[#60a5fa]/25')} style={{ color: G }}>{i ? 'C          G' : 'G           G7'}</span>
              <span className="block text-[#fff]/80">{i ? 'Was blind, but now I see' : 'Amazing grace, how sweet'}</span>
            </p>
          </div>
        ))}
        <p className="text-center text-[9.5px] text-[#fff]/40">Select a line · ⌘⇧K marks it as chords</p>
      </Card>
    </Phone>
  )
}

// ── Calendar ───────────────────────────────────────────────────────────────────────────────────

const KIND: Record<string, string> = { show: '#7dd3a0', event: '#60a5fa', task: '#fbbf24', away: '#f87171' }
const MONTH: Record<number, string[]> = { 3: ['event'], 8: ['task'], 12: ['show'], 13: ['show', 'away'], 17: ['event'], 19: ['event'], 22: ['task'], 24: ['away'], 31: ['show'] }

export function CalendarScreen() {
  return (
    <Phone tab="Calendar">
      <Title action={<span className="text-[13px] text-[#fff]/50">‹ ›</span>}>December</Title>
      <div className="mb-2.5 flex flex-wrap gap-1" aria-label="What to show">
        <Chip on color={KIND.show}>Shows</Chip><Chip on color={KIND.event}>Events</Chip><Chip on color={KIND.task}>Tasks due</Chip><Chip on color={KIND.away}>Unavailable</Chip>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className="text-[9px] font-bold text-[#fff]/35">{d}</span>)}
        {Array.from({ length: 31 }, (_, i) => i + 1).map(d => (
          <span key={d} className={cn('flex aspect-square flex-col items-center justify-center rounded-lg text-[10px]', d === 13 ? 'bg-[#f2f2f2] font-bold text-[#0b0b0c]' : 'bg-[#141414]')}>
            {d}
            <span className="mt-0.5 flex h-1 gap-0.5">{(MONTH[d] ?? []).map(k => <span key={k} className="h-1 w-1 rounded-full" style={{ backgroundColor: KIND[k] }} />)}</span>
          </span>
        ))}
      </div>
      <Label>Fri 13 December</Label>
      <Card className="py-1">
        <Row left={<><span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ backgroundColor: KIND.show }} />Rooftop Café</>} sub="Show · on at 8 pm" />
        <Row left={<><span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ backgroundColor: KIND.away }} />Kabir away</>} sub="Unavailable · family wedding" />
      </Card>
    </Phone>
  )
}

export function DayScreen() {
  return (
    <Phone tab="Calendar">
      <Title eyebrow="Selected day">Thu 19 December</Title>
      <Card className="mb-3 py-1"><Row left="Rehearsal · Studio 9" sub="Event · 7:00 – 10:00 pm" /></Card>
      <p className="mb-2 text-[11px] font-semibold">Add to calendar</p>
      <div className="grid grid-cols-2 gap-1.5">
        {[['Event', KIND.event], ['Show', KIND.show], ['Task', KIND.task], ['Unavailable', KIND.away]].map(([t, c]) => (
          <Card key={t} className="flex items-center gap-2 py-2.5"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: c }} /><span className="text-[11px] font-semibold">{t}</span></Card>
        ))}
      </div>
      <Label>Unavailable</Label>
      <Field label="From" value="Tue 24 Dec" />
      <Field label="Until" value="Thu 26 Dec" />
      <Field label="Reason" placeholder="Optional" />
    </Phone>
  )
}

// ── Money ──────────────────────────────────────────────────────────────────────────────────────

export function FinanceScreen() {
  return (
    <Phone tab="Finance">
      <Title action={<Btn>+ Add entry</Btn>}>Finance</Title>
      <div className="mb-2.5 flex gap-1.5 overflow-hidden" aria-label="Money tools"><Chip on>Split</Chip><Chip>History</Chip><Chip>Reports</Chip><Chip>Recurring</Chip></div>
      <Label>Balances</Label>
      <Card className="py-1">
        <Row left="Band fund" right="₹18,400" />
        <Row left="Aria" sub="Holding the door money" right="₹12,000" />
        <Row left="Dev" sub="Paid for the van" right="−₹3,000" />
        <Row left="Kabir" right="₹0" />
      </Card>
      <Label>Recent</Label>
      <Card className="py-1">
        <Row left="Door · The Blue Room" sub="Money in · Aria" right="+₹48,000" />
        <Row left="Sound hire" sub="Money out · Band fund" right="−₹8,000" />
      </Card>
    </Phone>
  )
}

export function SplitScreen() {
  return (
    <Phone tab="Finance">
      <Title eyebrow="The Blue Room · Mon 16 Dec">Split</Title>
      <Card className="mb-2 grid grid-cols-3 gap-1 text-center">
        {[['Money in', '₹48,000'], ['Costs', '₹11,000'], ['To share', '₹37,000']].map(([a, b]) => <div key={a}><p className="text-[8.5px] font-bold uppercase text-[#fff]/40">{a}</p><p className="font-mono text-[11px] font-bold">{b}</p></div>)}
      </Card>
      <p className="mb-1 text-[10px] font-semibold text-[#fff]/55">How show money is shared</p>
      <div className="mb-2 flex gap-1.5"><Chip on>Equal share</Chip></div>
      <Card className="mb-2 flex items-center justify-between py-2"><span className="text-[11px]">To the band fund</span><span className="font-mono text-[11px]">10% · ₹3,700</span></Card>
      <Card className="py-1">
        {['Aria', 'Dev', 'Kabir', 'Mira'].map((m, i) => <Row key={m} left={m} sub={i === 1 ? 'Paid back ₹3,000 for the van' : undefined} right={i < 2 ? '✓ Paid' : '₹8,325'} />)}
      </Card>
      <Btn className="mt-2 w-full">Mark paid</Btn>
    </Phone>
  )
}

// ── Merch ──────────────────────────────────────────────────────────────────────────────────────

export function KitScreen() {
  return (
    <Phone tab="More">
      <Title eyebrow="For The Blue Room">Pack a kit</Title>
      <Card className="py-1">
        <Row left="Tour tee · S" right="4" /><Row left="Tour tee · M" right="6" /><Row left="Tour tee · L" right="4" />
        <Row left="Tote bag" right="8" /><Row left="Sticker pack" right="25" />
      </Card>
      <Field label="Notes for the crew" value="Card reader is in the side pocket" />
      <Btn className="mt-1 w-full">Open the stall</Btn>
    </Phone>
  )
}

export function StallScreen() {
  return (
    <Phone>
      <Title eyebrow="The Blue Room">Running the stall</Title>
      <div className="grid grid-cols-2 gap-1.5">
        {[['Tour tee', '₹800', '11 left'], ['Tote bag', '₹450', '6 left'], ['Sticker pack', '₹100', '19 left'], ['Signed poster', '₹300', '2 left']].map(([n, p, l]) => (
          <Card key={n} className="p-2.5"><p className="text-[11px] font-semibold">{n}</p><p className="font-mono text-[10px] text-[#fff]/50">{p} · {l}</p><Btn className="mt-2 w-full py-1.5">Sell</Btn></Card>
        ))}
      </div>
      <Card className="mt-2 grid grid-cols-2 text-center">
        <div><p className="text-[8.5px] font-bold uppercase text-[#fff]/40">Sold</p><p className="font-mono text-sm font-bold">11</p></div>
        <div><p className="text-[8.5px] font-bold uppercase text-[#fff]/40">Takings</p><p className="font-mono text-sm font-bold" style={{ color: G }}>₹5,000</p></div>
      </Card>
      <Btn ghost className="mt-2 w-full">Close kit</Btn>
    </Phone>
  )
}

export function HandInScreen() {
  return (
    <Phone>
      <Title eyebrow="The Blue Room">Handing in</Title>
      <p className="mb-2 text-[11px] text-[#fff]/60">Here’s what the stall recorded</p>
      <Card className="mb-2 py-1">
        <Row left="Tour tee" right="3 · ₹2,400" /><Row left="Tote bag" right="2 · ₹900" /><Row left="Sticker pack" right="6 · ₹600" />
      </Card>
      <Card className="mb-2 py-1">
        <Row left="Money handed in" right="₹3,900" />
        <Row left="Money with" right="Mira" />
      </Card>
      <p className="mb-2 rounded-xl border border-[#262626] px-3 py-2 text-[10px] text-[#fff]/45">Photos of the UPI payments · 4 added</p>
      <Btn className="w-full">Approve into Finance</Btn>
    </Phone>
  )
}

// ── Workspaces ─────────────────────────────────────────────────────────────────────────────────

export function SwitcherScreen() {
  return (
    <Phone>
      <Title eyebrow="⌘K on a laptop">Workspaces</Title>
      <Card className="py-1">
        {[['Personal', 'Just you', '#9ca3af', false], ['The Night Owls', 'Band · Owner', '#7dd3a0', true], ['Mira & Dev', 'Duo · Member', '#fbbf24', false], ['Harbour Hall house band', 'Band · Admin', '#60a5fa', false]].map(([n, s, c, on]) => (
          <div key={n as string} className={cn('-mx-1 flex items-center gap-2.5 rounded-xl px-2 py-2', on && 'bg-[#fff]/[.07]')}>
            <span className="h-7 w-7 shrink-0 rounded-lg" style={{ backgroundColor: c as string }} />
            <div className="min-w-0 flex-1"><p className="truncate text-[12px] font-semibold">{n}</p><p className="text-[10px] text-[#fff]/45">{s}</p></div>
            {on && <span className="text-[11px]" style={{ color: G }}>✓</span>}
          </div>
        ))}
      </Card>
      <Btn ghost className="mt-2.5 w-full">+ Create a workspace</Btn>
      <p className="mt-3 px-1 text-[10px] leading-relaxed text-[#fff]/45">Each workspace has its own songs, shows, money and people. Your Personal space is only yours.</p>
    </Phone>
  )
}

// ── Two more forms, so every part has three screens ────────────────────────────────────────────

export function AddEventScreen() {
  return (
    <Phone tab="Calendar">
      <Title eyebrow="Thu 19 December">Add event</Title>
      <div className="mb-3 grid grid-cols-2 gap-1.5"><Btn>Event</Btn><Btn ghost>Unavailable</Btn></div>
      <Field label="What is it?" value="Rehearsal" />
      <div className="grid grid-cols-2 gap-x-2"><Field label="From" value="19 Dec" /><Field label="To" value="19 Dec" /></div>
      <Field label="Notes (optional)" value="Studio 9, 7 pm. Run the new set twice." />
      <Btn className="mt-3 w-full">Add event</Btn>
    </Phone>
  )
}

export function AddMoneyScreen() {
  return (
    <Phone tab="Finance">
      <Title eyebrow="Finance">Add money in or out</Title>
      <p className="mb-1 text-[10px] font-semibold text-[#fff]/55">What kind?</p>
      <div className="mb-3 grid grid-cols-2 gap-1.5"><Btn>Money in</Btn><Btn ghost>Money out</Btn></div>
      <Field label="How much?" value="₹48,000" />
      <Field label="Who got the money?" value="Aria" />
      <Field label="What was it for?" value="Door money" />
      <Field label="Is it for a show? (optional)" value="The Blue Room · Mon 16 Dec" />
      <Btn className="mt-2 w-full">Save entry</Btn>
    </Phone>
  )
}

// ── Which screens go with which part of the app (the pedals and the tutorial chapters) ─────────

export const SCREENS: Record<string, { node: ReactNode; caption: string }[]> = {
  start: [
    { node: <TodayScreen />, caption: 'Today: your next show, its setlist and your tasks.' },
    { node: <NewWorkspaceScreen />, caption: 'A new workspace needs a name, what it’s for and a colour.' },
    { node: <InviteScreen />, caption: 'An invite link lasts 7 days and can go straight to WhatsApp.' },
  ],
  setlists: [
    { node: <SetlistsScreen />, caption: 'Every setlist, with its show, song count and length.' },
    { node: <SetlistScreen />, caption: 'Sections you reorder by dragging; the estimated time follows.' },
    { node: <StageScreen />, caption: 'Stage mode: one song at a time, chords in large type.' },
  ],
  songs: [
    { node: <SongsScreen />, caption: 'Search by title, artist, key or tag.' },
    { node: <SongScreen />, caption: 'A chart moved up two semitones, with the band’s notes underneath.' },
    { node: <SongEditScreen />, caption: 'Editing a chart: drag sections, or import a PDF.' },
  ],
  calendar: [
    { node: <CalendarScreen />, caption: 'The month, filtered by kind, with the chosen day below.' },
    { node: <DayScreen />, caption: 'Tap a day to add to it, or mark yourself unavailable.' },
    { node: <AddEventScreen />, caption: 'A rehearsal goes in as an event, with dates and notes.' },
  ],
  finances: [
    { node: <FinanceScreen />, caption: 'What each person holds, and the band fund.' },
    { node: <AddMoneyScreen />, caption: 'Each entry has an amount, a person, a reason and a show.' },
    { node: <SplitScreen />, caption: 'Splitting a show: costs come off first, then equal shares.' },
  ],
  merch: [
    { node: <KitScreen />, caption: 'Packing a kit for a show, by item and size.' },
    { node: <StallScreen />, caption: 'At the stall, Sell updates the stock and the takings.' },
    { node: <HandInScreen />, caption: 'Handing in: the sales, the cash, then approval into Finance.' },
  ],
  workspaces: [
    { node: <SwitcherScreen />, caption: 'Your Personal space and every band you’re in.' },
    { node: <NewWorkspaceScreen />, caption: 'Starting another band takes a name and a colour.' },
    { node: <InviteScreen />, caption: 'Members join with a link and get a role.' },
  ],
}

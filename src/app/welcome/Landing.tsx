'use client'

// The public front page, built as a pedalboard. The hero is the input: band admin chaos you can flick off
// the stage by hand, or blow away by stomping the footswitch. A patch cable then runs down the page, filling
// with signal as you scroll, through one pedal per feature. Each pedal's knobs really work: they drive the
// little screen above them. The footer is the output jack, and the jack is the sign-up button.
//
// Motion rules (from the design skills): transform and opacity only; strong ease-out curves; things you can
// touch follow the finger 1:1 and are interruptible; the cable is tied to scroll so it runs off the main
// thread; hovers only on devices that hover; reduced motion keeps fades and drops movement.

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { ChevronDown } from 'lucide-react'
import { Wordmark } from '@/components/ui/Wordmark'
import { APP_NAME, CONTACT_EMAIL } from '@/lib/brand'
import { cn } from '@/lib/utils'
import { Chaos } from './Chaos'
import { CalendarPedal, FinancePedal, MerchPedal, PhoneToday, SetlistPedal, SongsPedal, WORKSPACES, WorkspacesPedal, type Workspace } from './demos'

const PAGE_CSS = `
.lp {
  --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
  --ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);
  -webkit-tap-highlight-color: transparent;
}
.lp a, .lp button, .lp [role="slider"] { touch-action: manipulation; }

/* Pressables answer on press. */
.lp-press { transition: transform 160ms var(--ease-out), background-color 150ms ease; user-select: none; }
.lp-press:active { transform: scale(0.97); }
@media (hover: hover) and (pointer: fine) {
  .lp-hover-soft:hover { background-color: rgba(255,255,255,.08); }
  .lp-cta:hover { filter: brightness(1.08); }
  .lp-jack:hover .lp-plug { transform: translateX(5px); }
}
.lp-plug { transition: transform 200ms var(--ease-out); }

/* The accent follows the workspace channel: a colour change, so plain ease. */
.lp-color { transition: background-color 300ms ease, color 300ms ease, box-shadow 300ms ease, fill 300ms ease; }
.lp-bar { transition: transform 200ms var(--ease-out), background-color 300ms ease; }

/* Knobs: no transition, they follow the finger. Clear focus ring for keyboards. */
.lp-knob { touch-action: none; outline: none; }
.lp-knob:focus-visible { box-shadow: 0 0 0 3px #0b0b0b, 0 0 0 5px var(--accent); }

/* The mess: grabbable, and sideways flicks on touch don't fight the page scroll. */
.lp-mess { touch-action: pan-y; box-shadow: 0 18px 40px -12px rgba(0,0,0,.7); will-change: transform; }
.lp-mess[data-dragging] { box-shadow: 0 30px 60px -12px rgba(0,0,0,.8); z-index: 5; }

/* Hero entrance, once per visit: the headline leads, the rest follows close behind. */
@keyframes lp-rise { from { opacity: 0; transform: translateY(var(--rise)); } }
.lp-enter { animation: lp-rise 640ms var(--ease-out) both; animation-delay: var(--delay); }

/* The app shows through as the mess is cleared, then settles in when Riggly is on. */
.lp-app { transition: opacity 240ms ease, transform 420ms var(--ease-out); transform: scale(.94); }
.lp-app[data-on="true"] { transform: none; }

/* Two lines in one place, crossfaded: no jump in the page when the wording changes. */
.lp-swap { display: grid; }
.lp-swap > * { grid-area: 1 / 1; transition: opacity 240ms ease, filter 240ms ease; }
.lp-swap > [data-shown="false"] { opacity: 0; filter: blur(2px); }

/* The footswitch travels down on press and comes back quicker. */
.lp-stomp { transition: transform 140ms var(--ease-out), box-shadow 140ms var(--ease-out); }
.lp-stomp:active { transform: translateY(6px); box-shadow: 0 2px 0 #0a0a0a, 0 4px 10px rgba(0,0,0,.6); transition-duration: 80ms; }

/* Cable: the signal fills it as you scroll past, tied to the scroll itself. */
.lp-signal { stroke-dasharray: 1; stroke-dashoffset: 1; }
@keyframes lp-draw { to { stroke-dashoffset: 0; } }
@supports (animation-timeline: view()) {
  .lp-signal { animation: lp-draw linear both; animation-timeline: view(); animation-range: entry 10% cover 60%; }
}
@supports not (animation-timeline: view()) { .lp-signal { stroke-dashoffset: 0; } }

/* A pedal engaging: LED pops, the bypass dimmer lifts. */
.lp-led { transition: background-color 120ms ease, box-shadow 220ms var(--ease-out), transform 220ms var(--ease-out); transform: scale(.88); }
[data-on="true"] .lp-led { transform: none; }
.lp-screen::after { content: ''; position: absolute; inset: 0; border-radius: inherit; background: rgba(0,0,0,.55); pointer-events: none; transition: opacity 300ms var(--ease-out); }
[data-on="true"] .lp-screen::after { opacity: 0; }

/* Translucent header: content scrolls under it; a soft fade instead of a hard line. */
.lp-head { background: rgba(11,11,11,.72); -webkit-backdrop-filter: blur(16px) saturate(160%); backdrop-filter: blur(16px) saturate(160%); }
.lp-head::after { content: ''; position: absolute; inset: 100% 0 auto; height: 18px; background: linear-gradient(rgba(11,11,11,.5), transparent); pointer-events: none; }
.lp-chain-led { transition: background-color 200ms ease, box-shadow 200ms ease; }

.lp-faq-chev { transition: transform 200ms var(--ease-out); }
details[open] .lp-faq-chev { transform: rotate(180deg); }

@media (prefers-reduced-motion: reduce) {
  .lp-enter { animation-name: lp-fade; }
  @keyframes lp-fade { from { opacity: 0; } }
  .lp-app, .lp-app[data-on="true"] { transform: none; }
  .lp-press:active, .lp-stomp:active { transform: none; }
  .lp-signal { animation: none; transition: none; stroke-dashoffset: 0; }
  .lp-led { transform: none; }
}
@media (prefers-reduced-transparency: reduce) {
  .lp-head { background: #0b0b0b; backdrop-filter: none; -webkit-backdrop-filter: none; }
}
`

const enter = (delay: number, rise: number) => ({ ['--delay' as string]: `${delay}ms`, ['--rise' as string]: `${rise}px` })

// ── Pedals: what they are, in order down the cable ─────────────────────────────────────────────

interface PedalInfo {
  id: string
  model: string
  name: string
  color: string
  title: string
  blurb: string
  points: string[]
}

const PEDALS: PedalInfo[] = [
  {
    id: 'setlists', model: 'SL-1 · Set Builder', name: 'Setlists', color: '#fb923c',
    title: 'Build the set. Know exactly how long it runs.',
    blurb: 'Drag songs into order and Riggly works out start times, the finish, key changes and the energy through the night.',
    points: ['Sections for sets, encores and breaks', 'Print it or share a link with the band', 'Save it offline before you leave'],
  },
  {
    id: 'songs', model: 'CH-2 · Chord Driver', name: 'Songs', color: '#2dd4bf',
    title: 'Every chart, in every key, on a screen you can read.',
    blurb: 'Chords sit over the words, sorted into sections. Change key in a turn, then go to Stage mode: big text, a page at a time, turned by tap or pedal.',
    points: ['Paste a chord sheet and the sections are picked up', 'Stage mode works with a page-turner pedal', 'Works offline at the venue'],
  },
  {
    id: 'calendar', model: 'CL-3 · Date Delay', name: 'Calendar', color: '#60a5fa',
    title: 'Gigs, rehearsals and deadlines in one band calendar.',
    blurb: 'Everyone sees what’s coming, from soundcheck times to the day the poster’s due, so nobody has to ask in the group chat.',
    points: ['Shows with venue, times and the setlist', 'Rehearsals and deadlines alongside', 'Tasks for who’s doing what'],
  },
  {
    id: 'finances', model: 'FN-4 · Fair Split', name: 'Finances', color: '#facc15',
    title: 'The money, worked out. Fairly, in front of everyone.',
    blurb: 'Fees, costs and budgets per gig, a band fund, and splits that show each person what they’re owed and who’s paid.',
    points: ['Splits, payouts and pay-backs', 'Reports for any period, ready for your accountant', 'Each person sees what their role allows'],
  },
  {
    id: 'merch', model: 'MR-5 · Merch Table', name: 'Merch', color: '#f472b6',
    title: 'Sell at the gig. Never guess what’s left.',
    blurb: 'Keep stock, sell from the table on show night and keep online orders in step, so the numbers match by the end of the night.',
    points: ['Stock by item and size', 'Show-night sales from your phone', 'Online orders from your website'],
  },
  {
    id: 'workspaces', model: 'WS-6 · Channel Switcher', name: 'Workspaces', color: '#a78bfa',
    title: 'One app for every band you play in.',
    blurb: 'Each band or project gets its own space with its own songs, shows, money and people. Switch channels like an amp: the whole page follows.',
    points: ['A personal space for your own gigs', 'Invite people with a link, give each a role', 'Switch in a tap, no logging out'],
  },
]

/** Calls back once, when the element's top passes a little above the middle of the screen. */
function useArrival<T extends Element>(onArrive: () => void) {
  const ref = useRef<T>(null)
  const cb = useRef(onArrive)
  useEffect(() => { cb.current = onArrive })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { cb.current(); io.disconnect() }
    }, { rootMargin: '0px 0px -40% 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return ref
}

// ── Pieces ─────────────────────────────────────────────────────────────────────────────────────

function Cable({ flip = false, height = 120 }: { flip?: boolean; height?: number }) {
  const h = height
  const path = flip
    ? `M60 0 C60 ${h * 0.35}, 104 ${h * 0.3}, 94 ${h * 0.55} S60 ${h * 0.78}, 60 ${h}`
    : `M60 0 C60 ${h * 0.35}, 16 ${h * 0.3}, 26 ${h * 0.55} S60 ${h * 0.78}, 60 ${h}`
  return (
    <svg viewBox={`0 0 120 ${h}`} className="lp-cable mx-auto block w-[120px] overflow-visible" style={{ height: h }} aria-hidden>
      <path d={path} fill="none" stroke="#1f1f1f" strokeWidth="8" strokeLinecap="round" />
      <path d={path} fill="none" stroke="#333" strokeWidth="2" strokeLinecap="round" />
      <path d={path} fill="none" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" pathLength={1} className="lp-signal lp-color" style={{ filter: 'drop-shadow(0 0 6px var(--accent))' }} />
    </svg>
  )
}

function Header({ engaged }: { engaged: Record<string, boolean> }) {
  return (
    <header className="lp-head sticky top-0 z-30">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-4 sm:px-5">
        <Link href="/welcome" aria-label={`${APP_NAME} home`}><Wordmark className="text-lg" /></Link>
        {/* The signal chain: one LED per pedal, lit once you've reached it. Also a way to jump. */}
        <nav aria-label="Features" className="hidden items-center gap-1 md:flex">
          {PEDALS.map(p => (
            <a key={p.id} href={`#${p.id}`} className="lp-press lp-hover-soft flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12px] font-semibold text-[#fff]/70">
              <span className="lp-chain-led h-1.5 w-1.5 rounded-full" style={{ backgroundColor: engaged[p.id] ? p.color : '#333', boxShadow: engaged[p.id] ? `0 0 8px ${p.color}` : 'none' }} />
              {p.name}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-1">
          <Link href="/login" className="lp-press lp-hover-soft rounded-full px-3 py-1.5 text-sm font-semibold text-[#fff]/80">Sign in</Link>
          <Link href="/login?mode=signup" className="lp-press lp-cta lp-color rounded-full bg-[var(--accent)] px-3.5 py-1.5 text-sm font-extrabold text-[#0b0b0b]">Get {APP_NAME}</Link>
        </div>
      </div>
    </header>
  )
}

function Hero({ ws, on, setOn }: { ws: Workspace; on: boolean; setOn: (on: boolean) => void }) {
  const [progress, setProgress] = useState({ cleared: 0, total: 5 })
  const [touched, setTouched] = useState(false)
  const onProgress = useCallback((cleared: number, total: number) => {
    setProgress({ cleared, total })
    if (cleared > 0) setTouched(true)
    if (total > 0 && cleared === total) setOn(true)
  }, [setOn])
  const stomp = () => { setTouched(true); setOn(!on) }
  // The app shows through as the mess goes: one value, so it's always exactly as clear as the stage.
  const show = on ? 1 : 0.1 + 0.55 * (progress.cleared / Math.max(1, progress.total))

  return (
    <section className="relative flex flex-col items-center pt-8 text-center sm:pt-10">
      <div className="lp-enter flex flex-col items-center" style={enter(0, 0)} aria-hidden>
        <span className="text-[10px] font-bold uppercase tracking-[0.35em] text-[#fff]/35">Input</span>
        <span className="mt-1.5 h-4 w-8 rounded-md bg-[#111] shadow-[0_0_0_2px_#333]" />
        <span className="lp-color h-6 w-[5px] rounded-full" style={{ backgroundColor: on ? 'var(--accent)' : '#222', boxShadow: on ? '0 0 10px var(--accent)' : 'none' }} />
      </div>

      <h1 className="lp-enter mt-3 font-display text-[3.25rem] font-bold leading-[0.98] tracking-[-0.03em] sm:text-7xl" style={enter(40, 16)}>
        Plug in <span className="lp-color" style={{ color: on ? 'var(--accent)' : 'rgba(255,255,255,.35)' }}>your band.</span>
      </h1>
      <p className="lp-enter lp-swap mt-4 max-w-[34rem] text-[17px] leading-relaxed text-[#fff]/60" style={enter(140, 10)} aria-live="polite">
        <span data-shown={!on} aria-hidden={on}>Group chats, broken spreadsheets, a crumpled setlist. Sound familiar?</span>
        <span data-shown={on} aria-hidden={!on}>Setlists, chords, calendar, money and merch for every band you play in. One app, the whole rig.</span>
      </p>

      {/* The stage */}
      <div className="lp-enter relative mt-4 h-[310px] w-full max-w-3xl sm:h-[390px]" style={enter(220, 8)}>
        <div className="lp-app absolute inset-0 flex items-center justify-center" data-on={on} style={{ opacity: show }} aria-hidden={!on}>
          <div className="lp-color absolute h-64 w-64 rounded-full opacity-20 blur-3xl" style={{ backgroundColor: 'var(--accent)' }} />
          <PhoneToday ws={ws} className="relative scale-[.86] sm:scale-95" />
        </div>
        <Chaos on={on} onProgress={onProgress} />
      </div>

      {/* The footswitch: no entrance, so it works from the first frame. Responds on press, not release. */}
      <div className="flex flex-col items-center">
        <span className="lp-color h-3 w-3 rounded-full" style={{ backgroundColor: on ? 'var(--accent)' : '#4a1010', boxShadow: on ? '0 0 14px var(--accent)' : 'none' }} aria-hidden />
        <button
          type="button"
          onPointerDown={e => { if (e.button === 0) stomp() }}
          onClick={e => { if (e.detail === 0) stomp() }}
          aria-pressed={on}
          className="lp-stomp mt-3 flex h-[88px] w-[88px] items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#d4d4d4,#6b6b6b_55%,#2a2a2a)] shadow-[0_0_0_6px_#262626,0_9px_0_#0a0a0a,0_14px_30px_rgba(0,0,0,.6)] outline-none focus-visible:shadow-[0_0_0_6px_#262626,0_0_0_9px_var(--accent),0_9px_0_#0a0a0a]"
        >
          <span className="sr-only">{on ? 'Bring the chaos back' : `Stomp to switch ${APP_NAME} on`}</span>
          <span className="h-9 w-9 rounded-full bg-[radial-gradient(circle_at_40%_35%,#f5f5f5,#9a9a9a)] shadow-inner" aria-hidden />
        </button>
        <p className="lp-swap mt-4 text-[11px] font-bold uppercase tracking-[0.24em] text-[#fff]/45" aria-hidden>
          <span data-shown={!on}>{touched ? `${progress.cleared} of ${progress.total} gone · or stomp` : 'Flick the mess away, or stomp'}</span>
          <span data-shown={on}>{APP_NAME}: on · stomp to undo</span>
        </p>
      </div>

      <div className="lp-enter mt-7 flex flex-wrap justify-center gap-3" style={enter(300, 6)}>
        <Link href="/login?mode=signup" className="lp-press lp-cta lp-color rounded-full bg-[var(--accent)] px-6 py-3 text-sm font-extrabold text-[#0b0b0b]">Get {APP_NAME}, free</Link>
        <a href="#setlists" className="lp-press lp-hover-soft flex items-center gap-1 rounded-full px-5 py-3 text-sm font-bold text-[#fff]/80 shadow-[inset_0_0_0_1px_rgba(255,255,255,.15)]">
          Follow the cable <ChevronDown className="h-4 w-4" />
        </a>
      </div>
    </section>
  )
}

function Pedal({ info, flip, engaged, setEngaged, children }: { info: PedalInfo; flip: boolean; engaged: boolean; setEngaged: (on: boolean) => void; children: ReactNode }) {
  const ref = useArrival<HTMLDivElement>(() => setEngaged(true))
  const { color } = info
  return (
    <section id={info.id} className="scroll-mt-20" aria-labelledby={`${info.id}-name`}>
      <Cable flip={flip} />
      <div ref={ref} data-on={engaged} className="grid items-center gap-8 lg:grid-cols-[0.85fr_1.15fr] lg:gap-12">
        {/* The words, on the board */}
        <div className={cn('lg:py-6', flip && 'lg:order-2')}>
          <p className="text-[11px] font-extrabold uppercase tracking-[0.28em]" style={{ color }}>{info.model}</p>
          <h2 id={`${info.id}-name`} className="mt-2 font-display text-4xl font-bold leading-[1.02] tracking-[-0.025em] sm:text-5xl">{info.name}</h2>
          <p className="mt-4 text-xl font-semibold leading-snug tracking-[-0.01em] text-[#fff]/90">{info.title}</p>
          <p className="mt-3 max-w-[60ch] text-[15px] leading-relaxed text-[#fff]/55">{info.blurb}</p>
          <ul className="mt-5 space-y-2 text-[14px] text-[#fff]/75">
            {info.points.map(p => (
              <li key={p} className="flex items-baseline gap-2.5"><span className="h-1.5 w-1.5 shrink-0 translate-y-[-2px] rounded-full" style={{ backgroundColor: color }} aria-hidden />{p}</li>
            ))}
          </ul>
        </div>

        {/* The pedal itself */}
        <div className={cn('relative', flip && 'lg:order-1')}>
          <span className="absolute -top-3 left-1/2 hidden h-4 w-11 lg:block -translate-x-1/2 rounded-t-md bg-[#141414] shadow-[0_0_0_2px_#333]" aria-hidden />
          <div
            className="relative select-none rounded-[30px] p-5 text-[#111] shadow-[0_1px_0_rgba(255,255,255,.45)_inset,0_-2px_0_rgba(0,0,0,.2)_inset,0_40px_70px_-30px_rgba(0,0,0,.9),0_0_0_1px_rgba(0,0,0,.4)] sm:p-6"
            style={{ background: `linear-gradient(165deg, color-mix(in srgb, ${color} 88%, #fff) 0%, ${color} 45%, color-mix(in srgb, ${color} 78%, #000) 100%)` }}
          >
            {/* Screws */}
            {['left-3 top-3', 'right-3 top-3', 'left-3 bottom-3', 'right-3 bottom-3'].map(s => (
              <span key={s} className={cn('absolute h-2.5 w-2.5 rounded-full bg-[radial-gradient(circle_at_40%_35%,#ddd,#777)] shadow-[0_1px_1px_rgba(0,0,0,.4)]', s)} aria-hidden />
            ))}
            <div className="mb-4 flex items-center justify-between px-2">
              <p className="text-[11px] font-black uppercase tracking-[0.3em] text-[#000]/70">{info.name}</p>
              <span className="flex items-center gap-2">
                <span className="text-[9px] font-extrabold uppercase tracking-wider text-[#000]/55">{engaged ? 'On' : 'Bypass'}</span>
                <span className="lp-led h-3.5 w-3.5 rounded-full shadow-[0_0_0_2px_rgba(0,0,0,.35)]" style={{ backgroundColor: engaged ? '#ff3b3b' : '#4a1010', boxShadow: engaged ? '0 0 0 2px rgba(0,0,0,.35), 0 0 14px 3px #ff3b3b' : undefined }} />
              </span>
            </div>
            {/* Bypassed, the screen dims (see .lp-screen): opacity only, and it never blocks a tap. */}
            {children}
            {/* The pedal's own footswitch: engage or bypass it yourself */}
            <div className="mt-5 flex items-center justify-center">
              <button
                type="button"
                onClick={() => setEngaged(!engaged)}
                aria-pressed={engaged}
                aria-label={`${info.name}: ${engaged ? 'on' : 'bypassed'}`}
                className="lp-stomp h-14 w-14 rounded-full bg-[radial-gradient(circle_at_35%_30%,#eee,#8a8a8a_60%,#3a3a3a)] shadow-[0_0_0_4px_rgba(0,0,0,.25),0_6px_0_rgba(0,0,0,.35)] outline-none focus-visible:shadow-[0_0_0_4px_rgba(0,0,0,.25),0_0_0_7px_#0b0b0b]"
              />
            </div>
          </div>
          <span className="absolute -bottom-3 left-1/2 hidden h-4 w-11 lg:block -translate-x-1/2 rounded-b-md bg-[#141414] shadow-[0_0_0_2px_#333]" aria-hidden />
        </div>
      </div>
    </section>
  )
}

// ── Tech rider (FAQ) ───────────────────────────────────────────────────────────────────────────

const RIDER: { q: string; a: ReactNode }[] = [
  { q: `Is ${APP_NAME} free?`, a: `Yes, ${APP_NAME} is free while it’s in early access.` },
  { q: 'Is there an app to download?', a: `${APP_NAME} runs in the browser on any phone, tablet or laptop, so there’s nothing to install from a store. Add it to your home screen and it opens like an app.` },
  { q: 'Does it work without internet?', a: 'Yes, for the gig. Tap “Save offline” on a setlist and its songs, chords and Stage mode open with no signal. Changes wait until you’re back online.' },
  { q: 'Can the whole band use it?', a: 'Yes. Invite your bandmates with a link. Everyone sees the same setlists and songs, and each person’s role decides what else they can see, like the money.' },
  { q: 'Can I bring the chord charts I already have?', a: 'Yes. Paste them from a chords site or a document and the sections are picked up, or import a PDF.' },
  {
    q: 'Who can see our band’s data?',
    a: <>Only the people in your band’s workspace. <Link href="/privacy" className="lp-color font-semibold text-[var(--accent)] underline underline-offset-2">Read exactly what’s stored and who can reach it</Link>.</>,
  },
]

// ── The page ───────────────────────────────────────────────────────────────────────────────────

export function Landing() {
  const [on, setOn] = useState(false)
  const [ws, setWs] = useState(WORKSPACES[0])
  const [engaged, setEngagedMap] = useState<Record<string, boolean>>({})
  const setEngaged = (id: string) => (v: boolean) => setEngagedMap(m => ({ ...m, [id]: v }))

  const demo: Record<string, ReactNode> = {
    setlists: <SetlistPedal />,
    songs: <SongsPedal />,
    calendar: <CalendarPedal />,
    finances: <FinancePedal />,
    merch: <MerchPedal />,
    workspaces: <WorkspacesPedal current={ws} onSwitch={setWs} />,
  }

  return (
    <div className="lp dark min-h-screen overflow-x-clip bg-[#0b0b0b] text-[#f2f2f2]" style={{ ['--accent' as string]: ws.accent }}>
      <style>{PAGE_CSS}</style>
      <div className="pointer-events-none fixed inset-0 opacity-40" style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, #1d1d1d 1px, transparent 0)', backgroundSize: '18px 18px' }} aria-hidden />
      <Header engaged={engaged} />

      <main className="relative mx-auto max-w-5xl px-4 pb-10 sm:px-5">
        <Hero ws={ws} on={on} setOn={setOn} />

        <div className="mt-8">
          {PEDALS.map((p, i) => (
            <Pedal key={p.id} info={p} flip={i % 2 === 1} engaged={!!engaged[p.id]} setEngaged={setEngaged(p.id)}>
              {demo[p.id]}
            </Pedal>
          ))}
        </div>

        <section id="rider" className="scroll-mt-20" aria-labelledby="rider-title">
          <Cable height={100} />
          <div className="rounded-[28px] bg-[#fff]/[.03] p-5 shadow-[0_0_0_1px_rgba(255,255,255,.07)] sm:p-8">
            <p className="lp-color text-[11px] font-extrabold uppercase tracking-[0.28em] text-[var(--accent)]">Tech rider</p>
            <h2 id="rider-title" className="mt-2 font-display text-3xl font-bold tracking-[-0.02em]">Questions, answered</h2>
            <div className="mt-6 space-y-2">
              {RIDER.map(({ q, a }) => (
                <details key={q} className="rounded-2xl bg-[#fff]/[.03] px-5 py-4 shadow-[0_0_0_1px_rgba(255,255,255,.06)] open:bg-[#fff]/[.05]">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold [&::-webkit-details-marker]:hidden">
                    {q}
                    <ChevronDown className="lp-faq-chev h-4 w-4 shrink-0 text-[#fff]/40" />
                  </summary>
                  <p className="mt-3 max-w-[65ch] text-sm leading-relaxed text-[#fff]/60">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Output: the cable ends in the jack, and the jack is the button */}
        <section className="flex flex-col items-center text-center" aria-labelledby="out-title">
          <Cable flip height={110} />
          <span className="mt-3 text-[10px] font-bold uppercase tracking-[0.35em] text-[#fff]/35">Output</span>
          <h2 id="out-title" className="mt-4 font-display text-4xl font-bold tracking-[-0.03em] sm:text-6xl">Your whole rig, one app.</h2>
          <p className="mt-4 max-w-md text-[#fff]/55">Set up your band in a couple of minutes and invite everyone with a link. Free while in early access.</p>
          <Link href="/login?mode=signup" className="lp-press lp-jack mt-9 flex items-center rounded-full bg-[#161616] py-2 pl-2 pr-7 shadow-[0_0_0_1px_rgba(255,255,255,.1),0_24px_60px_-18px_var(--accent)]">
            <svg viewBox="0 0 64 24" className="lp-plug h-10 w-24 shrink-0" aria-hidden>
              <rect x="0" y="6" width="26" height="12" rx="3" fill="#3a3a3a" />
              <rect x="26" y="8" width="6" height="8" fill="#9a9a9a" />
              <rect x="32" y="9.5" width="22" height="5" fill="#d4d4d4" />
              <rect x="40" y="9" width="1.5" height="6" fill="#111" />
              <path d="M54 9.5 L60 12 L54 14.5 Z" fill="#d4d4d4" />
            </svg>
            <span className="lp-color ml-3 text-lg font-extrabold text-[var(--accent)]">Get {APP_NAME}</span>
          </Link>
          <p className="mt-4 text-xs text-[#fff]/45">Works on any phone in the browser. Add it to your home screen and it opens like an app.</p>
          <Link href="/login" className="mt-2 text-sm font-semibold text-[#fff]/75 underline-offset-4 hover:underline">Already in? Sign in</Link>
        </section>
      </main>

      <footer className="relative pb-10 pt-6 text-center text-xs text-[#fff]/35">
        {APP_NAME} · A rig for every gig · <Link href="/privacy" className="underline hover:text-[#fff]/70">Privacy and security</Link>
        {CONTACT_EMAIL && <> · <a href={`mailto:${CONTACT_EMAIL}`} className="underline hover:text-[#fff]/70">Contact</a></>}
      </footer>
    </div>
  )
}

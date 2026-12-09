'use client'

// The public front page as a pedalboard: a patch cable runs down the page through each feature, drawn
// as a pedal that switches on as it comes into view. The hero is the input (stomp the footswitch to turn
// band chaos into Riggly) and the footer is the output jack, which is the sign-up button.
//
// Motion lives in PAGE_CSS below, driven by data-on attributes, so every curve and timing is in one place.
// The rules it follows: transform and opacity only, strong ease-out curves, exits faster than entrances,
// one cause-then-effect sequence per pedal (signal down the cable → LED → knobs), and under reduced motion
// fades only.

import { useEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { ChevronDown } from 'lucide-react'
import { Wordmark } from '@/components/ui/Wordmark'
import { APP_NAME, CONTACT_EMAIL } from '@/lib/brand'
import { cn } from '@/lib/utils'
import {
  CalendarDemo, FinanceDemo, MerchDemo, PhoneToday, SetlistDemo, SongsDemo, WORKSPACES, WorkspacesDemo, type Workspace,
} from './demos'

const PAGE_CSS = `
.pedalboard {
  --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
  --ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);
  -webkit-tap-highlight-color: transparent;
}

/* Anything pressable: answers on press, no double-tap delay, no text selection on long-press. */
.pb-press { transition: transform 160ms var(--ease-out); touch-action: manipulation; user-select: none; }
.pb-press:active { transform: scale(0.97); }

/* ── Hero: first visit only, a short wave. The footswitch is usable from the first frame. ── */
@keyframes pb-rise { from { opacity: 0; transform: translateY(var(--rise, 10px)); } }
.pb-enter { animation: pb-rise 600ms var(--ease-out) both; animation-delay: var(--delay, 0ms); }

/* The mess. Each piece leaves outward, away from the footswitch, all at once and quickly. */
.pb-chaos { transform: rotate(var(--r0)); transition: transform 420ms var(--ease-out) 60ms, opacity 300ms var(--ease-out) 60ms; }
[data-on="true"] .pb-chaos {
  opacity: 0; pointer-events: none;
  transform: translate(var(--x), var(--y)) rotate(var(--r1)) scale(0.92);
  transition: transform 360ms var(--ease-out), opacity 220ms var(--ease-out);
}

/* The app arrives just behind the mess leaving (overlap), and goes quickly when switched off. */
.pb-app { opacity: 0; transform: translateY(10px) scale(0.96); pointer-events: none; transition: transform 200ms var(--ease-out), opacity 160ms var(--ease-out); }
[data-on="true"] .pb-app { opacity: 1; transform: none; pointer-events: auto; transition: transform 520ms var(--ease-out) 90ms, opacity 360ms var(--ease-out) 90ms; }

/* Two lines in one spot, crossfaded, so the page doesn't jump when the line changes length. */
.pb-swap { display: grid; }
.pb-swap > * { grid-area: 1 / 1; transition: opacity 260ms ease, filter 260ms ease; }
.pb-swap > [data-shown="false"] { opacity: 0; filter: blur(2px); }

.pb-glow { transition: background-color 240ms ease, box-shadow 240ms ease, color 300ms ease; }

/* The footswitch: travels down on press, springs back faster. */
.pb-stomp { transition: transform 160ms var(--ease-out), box-shadow 160ms var(--ease-out); touch-action: manipulation; }
.pb-stomp:active { transform: translateY(6px); box-shadow: 0 3px 0 #141414, 0 6px 12px rgba(0,0,0,.6); transition-duration: 90ms; }
/* "Press me", rarely: after 2.5s, a ring every 7s, until it has been stomped. */
@keyframes pb-hint { 0% { opacity: .55; transform: scale(1); } 14%, 100% { opacity: 0; transform: scale(1.6); } }
.pb-hint { animation: pb-hint 7s var(--ease-out) 2.5s infinite both; }

/* ── A pedal switching on: the signal travels down the cable, the LED lights as it arrives, the knobs
      turn with it and the dimmer lifts. Once only. ── */
.pb-cable { stroke-dasharray: 1; stroke-dashoffset: 1; transition: stroke-dashoffset 650ms var(--ease-in-out); }
[data-on="true"] .pb-cable { stroke-dashoffset: 0; }
.pb-dim { opacity: 1; transition: opacity 420ms var(--ease-out) 380ms; }
[data-on="true"] .pb-dim { opacity: 0; }
.pb-led { transition: background-color 120ms ease 520ms, box-shadow 200ms var(--ease-out) 520ms, transform 200ms var(--ease-out) 520ms; transform: scale(.9); }
[data-on="true"] .pb-led { background-color: #ff3b3b; box-shadow: 0 0 16px 3px #ff3b3b; transform: none; }
.pb-knob { transform: translateX(-50%) rotate(-130deg); transition: transform 560ms var(--ease-out) 520ms; }
[data-on="true"] .pb-knob { transform: translateX(-50%) rotate(var(--turn)); }

@media (prefers-reduced-motion: reduce) {
  .pb-enter { animation-name: pb-fade; }
  @keyframes pb-fade { from { opacity: 0; } }
  .pb-hint { animation: none; opacity: 0; }
  .pb-chaos, [data-on="true"] .pb-chaos { transform: rotate(var(--r0)); }
  .pb-app, [data-on="true"] .pb-app { transform: none; }
  .pb-cable { transition: none; }
  .pb-knob, .pb-led { transition-delay: 0ms; transition-duration: 0ms; }
  .pb-dim { transition-delay: 0ms; }
  .pb-press:active, .pb-stomp:active { transform: none; }
}
`

/** True once the element has been on screen, and stays true: a pedal, once on, stays on. */
function useSwitchedOn<T extends Element>() {
  const ref = useRef<T>(null)
  const [on, setOn] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || on) return
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { setOn(true); io.disconnect() }
    }, { rootMargin: '0px 0px -30% 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [on])
  return [ref, on] as const
}

const enter = (delay: number, rise = 10) => ({ className: 'pb-enter', style: { ['--delay' as string]: `${delay}ms`, ['--rise' as string]: `${rise}px` } })

// ── The patch cable between two pedals ─────────────────────────────────────────────────────────

function Cable({ flip = false, height = 110 }: { flip?: boolean; height?: number }) {
  const path = flip
    ? `M60 0 C60 ${height * 0.35}, 100 ${height * 0.3}, 92 ${height * 0.55} S60 ${height * 0.75}, 60 ${height}`
    : `M60 0 C60 ${height * 0.35}, 20 ${height * 0.3}, 28 ${height * 0.55} S60 ${height * 0.75}, 60 ${height}`
  return (
    <svg viewBox={`0 0 120 ${height}`} className="mx-auto block w-[120px] overflow-visible" style={{ height }} aria-hidden>
      <path d={path} fill="none" stroke="#262626" strokeWidth="7" strokeLinecap="round" />
      <path d={path} fill="none" stroke="#3a3a3a" strokeWidth="2" strokeLinecap="round" />
      <path d={path} fill="none" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" pathLength={1} className="pb-cable" style={{ filter: 'drop-shadow(0 0 6px var(--accent))' }} />
    </svg>
  )
}

// ── Hero: chaos, then the footswitch ───────────────────────────────────────────────────────────

/** Where each piece of the mess starts (r0) and where it's thrown when the footswitch goes down. */
const throwTo = (r0: string, x: string, y: string, r1: string) =>
  ({ ['--r0' as string]: r0, ['--x' as string]: x, ['--y' as string]: y, ['--r1' as string]: r1 })

function Chaos() {
  return (
    // Dim and washed out, as it should feel. It doesn't fade in or out as a whole: each piece leaves on its own.
    <div className="absolute inset-0 brightness-[.75] saturate-[.45]" aria-hidden>
      <div className="pb-chaos absolute left-[2%] top-[4%] w-[210px] rounded-2xl bg-[#1b1f1d] p-3 shadow-2xl sm:left-[6%]" style={throwTo('-6deg', '-55%', '-25%', '-18deg')}>
        <p className="mb-2 text-[10px] font-bold text-[#8a8a8a]">Band group · 47 unread</p>
        {['who has the setlist??', 'is soundcheck 5 or 6', 'did anyone pay for the van', 'which key are we doing it in'].map((t, i) => (
          <p key={t} className={cn('mb-1.5 w-fit max-w-[180px] rounded-xl px-2.5 py-1.5 text-[12px] text-[#e5e5e5]', i % 2 ? 'ml-auto bg-[#24463a]' : 'bg-[#2a2a2a]')}>{t}</p>
        ))}
      </div>
      <div className="pb-chaos absolute right-[2%] top-[8%] w-[200px] overflow-hidden rounded-lg bg-[#f4f4f4] text-[#111] shadow-2xl sm:right-[6%]" style={throwTo('3deg', '55%', '-30%', '16deg')}>
        <p className="bg-[#1e6b3a] px-2 py-1 text-[10px] font-bold text-white">gig_money_FINAL_v3 (2).xlsx</p>
        <div className="grid grid-cols-3 text-[10px]">
          {['Gig', 'Fee', 'Split', 'Blue Rm', '12000', '#REF!', 'Café', '=SUM(', '#DIV/0!', 'Van', '???', '#VALUE!'].map((c, i) => (
            <span key={i} className={cn('border border-[#d4d4d4] px-1.5 py-1 font-mono', c.startsWith('#') && 'text-[#c0392b]', i < 3 && 'bg-[#e5e5e5] font-bold')}>{c}</span>
          ))}
        </div>
      </div>
      <div
        className="pb-chaos absolute bottom-[6%] left-[4%] w-[180px] rounded-sm bg-[#e9e2cf] p-3 text-[#2b2b2b] shadow-2xl sm:left-[12%]"
        style={{ ...throwTo('7deg', '-50%', '35%', '22deg'), backgroundImage: 'linear-gradient(115deg, transparent 40%, rgba(0,0,0,.08) 41%, transparent 43%), linear-gradient(25deg, transparent 60%, rgba(0,0,0,.07) 61%, transparent 63%)' }}
      >
        <p className="font-display text-sm font-bold italic">SET (sat??)</p>
        <ol className="mt-1 space-y-0.5 font-display text-[13px] italic">
          <li>1. Rising Sun</li>
          <li className="line-through opacity-60">2. Danny Boy</li>
          <li>3. Scarborough — capo 2?</li>
          <li>4. ??? the new one</li>
        </ol>
      </div>
      <p className="pb-chaos absolute bottom-[10%] right-[6%] w-[120px] bg-[#fde047] p-3 font-display text-[13px] italic text-[#3a3a00] shadow-xl sm:right-[14%]" style={throwTo('-6deg', '60%', '45%', '8deg')}>
        invoice the venue!!
      </p>
      <p className="pb-chaos absolute right-[30%] top-[52%] hidden w-[110px] bg-[#f9a8d4] p-3 font-display text-[13px] italic text-[#4a0d2a] shadow-xl sm:block" style={throwTo('9deg', '20%', '70%', '24deg')}>
        buy strings + 9V
      </p>
    </div>
  )
}

function Hero({ on, stomped, onStomp, ws }: { on: boolean; stomped: boolean; onStomp: () => void; ws: Workspace }) {
  return (
    <section className="relative flex flex-col items-center pt-4 text-center" data-on={on}>
      {/* Input jack */}
      <div className="pb-enter flex flex-col items-center" style={enter(0, 6).style} aria-hidden>
        <span className="text-[10px] font-bold uppercase tracking-[0.35em] text-[#6b6b6b]">Input</span>
        <span className="mt-1.5 h-4 w-8 rounded-md border-2 border-[#3a3a3a] bg-[#111]" />
        <span className="pb-glow h-6 w-[5px] rounded-full" style={{ backgroundColor: on ? 'var(--accent)' : '#262626', boxShadow: on ? '0 0 10px var(--accent)' : 'none' }} />
      </div>

      <h1 className={cn('mt-3 font-display text-5xl font-bold leading-[1.02] tracking-tight sm:text-7xl', enter(60, 14).className)} style={enter(60, 14).style}>
        Plug in <span className="pb-glow" style={{ color: on ? 'var(--accent)' : '#6b6b6b' }}>your band.</span>
      </h1>
      <p className={cn('pb-swap mt-3 max-w-xl text-base text-[#a3a3a3] sm:text-lg', enter(150, 8).className)} style={enter(150, 8).style} aria-live="polite">
        <span data-shown={!on} aria-hidden={on}>Group chats, broken spreadsheets, a crumpled setlist. Sound familiar?</span>
        <span data-shown={on} aria-hidden={!on}>Setlists, chords, calendar, money and merch for every band you play in. One app, the whole rig.</span>
      </p>

      {/* The stage: chaos until stomped, then the app */}
      <div className={cn('relative mt-4 h-[300px] w-full max-w-3xl sm:h-[400px]', enter(230, 6).className)} style={enter(230, 6).style}>
        <Chaos />
        <div className="pb-app absolute inset-0 flex items-center justify-center" aria-hidden={!on}>
          <div className="absolute h-72 w-72 rounded-full opacity-[.18] blur-3xl" style={{ background: 'var(--accent)' }} />
          <PhoneToday ws={ws} className="relative origin-center scale-[.9]" />
        </div>
      </div>

      {/* The footswitch: no entrance, so it can be pressed from the first frame */}
      <div className="-mt-2 flex flex-col items-center">
        <span className="pb-glow h-3 w-3 rounded-full" style={{ backgroundColor: on ? 'var(--accent)' : '#5a1414', boxShadow: on ? '0 0 14px var(--accent)' : 'none' }} aria-hidden />
        <div className="relative mt-3">
          {!stomped && <span className="pb-hint pointer-events-none absolute inset-0 rounded-full border-2 border-[var(--accent)]" aria-hidden />}
          <button
            type="button"
            onClick={onStomp}
            aria-pressed={on}
            className="pb-stomp relative flex h-24 w-24 items-center justify-center rounded-full border-[6px] border-[#2f2f2f] bg-[radial-gradient(circle_at_35%_30%,#d4d4d4,#6b6b6b_55%,#2a2a2a)] shadow-[0_10px_0_#141414,0_14px_30px_rgba(0,0,0,.6)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--accent)]"
          >
            <span className="sr-only">{on ? 'Switch back to the chaos' : 'Stomp to switch Riggly on'}</span>
            <span className="h-10 w-10 rounded-full bg-[radial-gradient(circle_at_40%_35%,#f5f5f5,#9a9a9a)] shadow-inner" aria-hidden />
          </button>
        </div>
        <p className="pb-swap mt-4 text-xs font-bold uppercase tracking-[0.3em] text-[#8a8a8a]" aria-hidden>
          <span data-shown={!on}>Stomp to switch on</span>
          <span data-shown={on}>Riggly: on</span>
        </p>
      </div>

      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link href="/login?mode=signup" className="pb-press pb-glow rounded-xl bg-[var(--accent)] px-6 py-3 text-sm font-extrabold text-[#0b0b0b]">Get {APP_NAME}, free</Link>
        <a href="#setlists" className="pb-press flex items-center gap-1 rounded-xl border border-white/15 px-5 py-3 text-sm font-bold text-[#d4d4d4] hover:bg-white/5">
          Follow the cable <ChevronDown className="h-4 w-4" />
        </a>
      </div>
    </section>
  )
}

// ── A pedal ────────────────────────────────────────────────────────────────────────────────────

interface PedalProps {
  id: string
  model: string
  name: string
  color: string
  title: string
  blurb: string
  points: string[]
  knobs: string[]
  flip?: boolean
  children: ReactNode
}

function Pedal({ id, model, name, color, title, blurb, points, knobs, flip, children }: PedalProps) {
  const [ref, on] = useSwitchedOn<HTMLElement>()
  return (
    <section id={id} ref={ref} data-on={on} className="scroll-mt-4">
      <Cable flip={flip} />
      {/* The pedal body doesn't move: the signal arrives, then it lights up. */}
      <div className="relative">
        <span className="absolute -top-3 left-1/2 h-4 w-10 -translate-x-1/2 rounded-t-md border-2 border-b-0 border-[#3a3a3a] bg-[#111]" aria-hidden />
        <span className="absolute -bottom-3 left-1/2 h-4 w-10 -translate-x-1/2 rounded-b-md border-2 border-t-0 border-[#3a3a3a] bg-[#111]" aria-hidden />
        <div className="relative rounded-[28px] p-[3px] shadow-[0_30px_60px_-25px_rgba(0,0,0,.8)]" style={{ background: `linear-gradient(160deg, ${color}, color-mix(in srgb, ${color} 55%, #000))` }}>
          <div className="rounded-[25px] p-5 text-[#111] sm:p-7" style={{ background: `linear-gradient(170deg, color-mix(in srgb, ${color} 92%, #fff), ${color})` }}>
            <div className="grid gap-6 lg:grid-cols-[1fr_1.15fr] lg:gap-8">
              <div className="flex flex-col">
                <div className="flex items-start justify-between">
                  <div className="flex gap-3" aria-hidden>
                    {knobs.map((k, i) => (
                      <div key={k} className="flex flex-col items-center gap-1">
                        <span className="relative h-9 w-9 rounded-full bg-[radial-gradient(circle_at_35%_30%,#4a4a4a,#111)] shadow-md">
                          <span className="pb-knob absolute left-1/2 top-1 h-3 w-[3px] rounded-full bg-white" style={{ transformOrigin: '50% 14px', ['--turn' as string]: `${-40 + i * 55}deg` }} />
                        </span>
                        <span className="text-[9px] font-extrabold uppercase tracking-wider opacity-70">{k}</span>
                      </div>
                    ))}
                  </div>
                  <span className="flex flex-col items-center gap-1">
                    <span className="pb-led h-4 w-4 rounded-full border-2 border-black/40 bg-[#4a1010]" role="img" aria-label={on ? `${name} on` : `${name} off`} />
                    <span className="text-[9px] font-extrabold uppercase tracking-wider opacity-70">{on ? 'On' : 'Off'}</span>
                  </span>
                </div>
                <p className="mt-5 text-[11px] font-extrabold uppercase tracking-[0.3em] opacity-70">{model}</p>
                <h2 className="mt-1 font-display text-4xl font-bold leading-none sm:text-5xl">{name}</h2>
                <p className="mt-3 text-lg font-bold leading-snug">{title}</p>
                <p className="mt-2 text-[15px] leading-relaxed opacity-80">{blurb}</p>
                <ul className="mt-4 space-y-1.5 text-[14px] font-semibold">
                  {points.map(p => <li key={p} className="flex gap-2"><span aria-hidden>▸</span>{p}</li>)}
                </ul>
                <div className="mt-6 hidden items-center gap-3 lg:mt-auto lg:flex lg:pt-6" aria-hidden>
                  <span className="h-12 w-12 rounded-full border-4 border-black/30 bg-[radial-gradient(circle_at_35%_30%,#e5e5e5,#6b6b6b)]" />
                  <span className="text-[10px] font-extrabold uppercase tracking-[0.25em] opacity-60">{on ? 'Engaged' : 'Bypass'}</span>
                </div>
              </div>
              <div className="self-center">{children}</div>
            </div>
          </div>
          {/* Bypassed: dimmed until the signal arrives. Opacity only, and it never blocks a click. */}
          <span className="pb-dim pointer-events-none absolute inset-0 rounded-[28px] bg-[#0b0b0b]/55" aria-hidden />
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
    a: <>Only the people in your band’s workspace. <Link href="/privacy" className="font-semibold text-[var(--accent)] underline underline-offset-2">Read exactly what’s stored and who can reach it</Link>.</>,
  },
]

// ── The page ───────────────────────────────────────────────────────────────────────────────────

export function Pedalboard() {
  const [on, setOn] = useState(false)
  const [stomped, setStomped] = useState(false)
  const [ws, setWs] = useState(WORKSPACES[0])
  const [riderRef, riderOn] = useSwitchedOn<HTMLElement>()
  const [outRef, outOn] = useSwitchedOn<HTMLElement>()

  return (
    <div className="pedalboard dark min-h-screen overflow-x-hidden bg-[#0b0b0b] text-[#f2f2f2]" style={{ ['--accent' as string]: ws.accent }}>
      <style>{PAGE_CSS}</style>
      <div className="pointer-events-none fixed inset-0 opacity-[0.35]" style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, #1c1c1c 1px, transparent 0)', backgroundSize: '18px 18px' }} aria-hidden />
      <div className="relative mx-auto max-w-5xl px-4 pb-10 sm:px-5">
        <header className="flex items-center justify-between py-5">
          <Wordmark className="text-xl" />
          <nav className="flex items-center gap-1">
            <a href="#rider" className="pb-press hidden rounded-lg px-3 py-2 text-sm font-semibold text-[#a3a3a3] hover:text-white sm:block">FAQ</a>
            <Link href="/login" className="pb-press rounded-lg px-3 py-2 text-sm font-semibold text-[#d4d4d4] hover:text-white">Sign in</Link>
          </nav>
        </header>

        <Hero on={on} stomped={stomped} onStomp={() => { setOn(v => !v); setStomped(true) }} ws={ws} />

        <div className="mt-10">
          <Pedal id="setlists" model="SL-1 · Set Builder" name="Setlists" color="#fb923c" knobs={['Order', 'Time', 'Key']}
            title="Build the set. Know exactly how long it runs."
            blurb="Drag songs into order and Riggly works out start times, the finish, key changes and the energy through the night."
            points={['Sections for sets, encores and breaks', 'Print it or share a link with the band', 'Save it offline before you leave']}>
            <SetlistDemo />
          </Pedal>
          <Pedal id="songs" flip model="CH-2 · Chord Driver" name="Songs" color="#2dd4bf" knobs={['Key', 'Size', 'Page']}
            title="Every chart, in every key, on a screen you can read."
            blurb="Chords sit over the words, sorted into sections. Change key in a tap, then go to Stage mode: big text, a page at a time, turned by tap or pedal."
            points={['Paste a chord sheet and the sections are picked up', 'Stage mode works with a page-turner pedal', 'Works offline at the venue']}>
            <SongsDemo />
          </Pedal>
          <Pedal id="calendar" model="CL-3 · Date Delay" name="Calendar" color="#60a5fa" knobs={['Gigs', 'Reh', 'Due']}
            title="Gigs, rehearsals and deadlines in one band calendar."
            blurb="Everyone sees what’s coming, from soundcheck times to the day the poster’s due, so nobody has to ask in the group chat."
            points={['Shows with venue, times and the setlist', 'Rehearsals and deadlines alongside', 'Tasks for who’s doing what']}>
            <CalendarDemo />
          </Pedal>
          <Pedal id="finances" flip model="FN-4 · Fair Split" name="Finances" color="#facc15" knobs={['Fee', 'Cost', 'Fund']}
            title="The money, worked out. Fairly, in front of everyone."
            blurb="Fees, costs and budgets per gig, a band fund, and splits that show each person what they’re owed and who’s paid."
            points={['Splits, payouts and pay-backs', 'Reports for any period, ready for your accountant', 'Each person sees what their role allows']}>
            <FinanceDemo />
          </Pedal>
          <Pedal id="merch" model="MR-5 · Merch Table" name="Merch" color="#f472b6" knobs={['Stock', 'Sell', 'Ship']}
            title="Sell at the gig. Never guess what’s left."
            blurb="Keep stock, sell from the table on show night and keep online orders in step, so the numbers match by the end of the night."
            points={['Stock by item and size', 'Show-night sales from your phone', 'Online orders from your website']}>
            <MerchDemo />
          </Pedal>
          <Pedal id="workspaces" flip model="WS-6 · Channel Switcher" name="Workspaces" color="#a78bfa" knobs={['Band', 'Duo', 'Solo']}
            title="One app for every band you play in."
            blurb="Each band or project gets its own space with its own songs, shows, money and people. Switch channels like an amp: the whole page follows."
            points={['A personal space for your own gigs', 'Invite people with a link, give each a role', 'Switch in a tap, no logging out']}>
            <WorkspacesDemo current={ws} onSwitch={setWs} />
          </Pedal>
        </div>

        {/* Tech rider */}
        <section id="rider" ref={riderRef} data-on={riderOn} className="scroll-mt-4">
          <Cable height={90} />
          <div className="rounded-3xl border border-white/10 bg-[#111] p-5 sm:p-8">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.3em] text-[var(--accent)]">Tech rider</p>
            <h2 className="mt-2 font-display text-3xl font-bold">Questions, answered</h2>
            <div className="mt-6 space-y-2.5">
              {RIDER.map(({ q, a }) => (
                <details key={q} className="group rounded-2xl border border-white/10 bg-[#161616] px-5 py-4 open:border-white/25">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-bold [&::-webkit-details-marker]:hidden">
                    {q}
                    {/* Opened a few times per visit: a quick turn, no more */}
                    <ChevronDown className="h-4 w-4 shrink-0 text-[#8a8a8a] transition-transform duration-200 ease-out group-open:rotate-180" />
                  </summary>
                  <p className="mt-3 text-sm leading-relaxed text-[#a3a3a3]">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Output: the cable ends in the jack, and the jack is the button */}
        <section ref={outRef} data-on={outOn} className="flex flex-col items-center text-center">
          <Cable flip height={100} />
          <span className="mt-3 text-[10px] font-bold uppercase tracking-[0.35em] text-[#6b6b6b]">Output</span>
          <h2 className="mt-4 font-display text-4xl font-bold sm:text-5xl">Your whole rig, one app.</h2>
          <p className="mt-3 max-w-md text-[#a3a3a3]">Set up your band in a couple of minutes and invite everyone with a link. Free while in early access.</p>
          <Link
            href="/login?mode=signup"
            className="pb-press group mt-8 flex items-center rounded-full bg-[#1a1a1a] py-2 pl-2 pr-7 shadow-[0_0_0_3px_#2a2a2a,0_20px_50px_-15px_var(--accent)]"
          >
            {/* A 1/4" jack plug that pushes in on hover, like it's going into the socket */}
            <svg viewBox="0 0 64 24" className="h-10 w-24 shrink-0 transition-transform duration-200 ease-out group-hover:translate-x-1" aria-hidden>
              <rect x="0" y="6" width="26" height="12" rx="3" fill="#3a3a3a" />
              <rect x="26" y="8" width="6" height="8" fill="#9a9a9a" />
              <rect x="32" y="9.5" width="22" height="5" fill="#d4d4d4" />
              <rect x="40" y="9" width="1.5" height="6" fill="#111" />
              <path d="M54 9.5 L60 12 L54 14.5 Z" fill="#d4d4d4" />
            </svg>
            <span className="pb-glow ml-3 text-lg font-extrabold text-[var(--accent)]">Get {APP_NAME}</span>
          </Link>
          <p className="mt-4 text-xs text-[#8a8a8a]">Works on any phone in the browser. Add it to your home screen and it opens like an app.</p>
          <Link href="/login" className="mt-2 text-sm font-semibold text-[#d4d4d4] underline-offset-4 hover:underline">Already in? Sign in</Link>
        </section>

        <footer className="mt-16 text-center text-xs text-[#6b6b6b]">
          {APP_NAME} · A rig for every gig · <Link href="/privacy" className="underline hover:text-[#d4d4d4]">Privacy and security</Link>
          {CONTACT_EMAIL && <> · <a href={`mailto:${CONTACT_EMAIL}`} className="underline hover:text-[#d4d4d4]">Contact</a></>}
        </footer>
      </div>
    </div>
  )
}

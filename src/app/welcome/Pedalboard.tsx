'use client'

// The public front page as a pedalboard: a patch cable runs down the page through each feature, drawn
// as a pedal whose LED lights as it comes into view. The hero is the input (stomp the footswitch to turn
// band chaos into Riggly) and the footer is the output jack, which is the sign-up button.

import { useEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { ChevronDown } from 'lucide-react'
import { Wordmark } from '@/components/ui/Wordmark'
import { APP_NAME, CONTACT_EMAIL } from '@/lib/brand'
import { cn } from '@/lib/utils'
import {
  CalendarDemo, FinanceDemo, MerchDemo, PhoneToday, SetlistDemo, SongsDemo, WORKSPACES, WorkspacesDemo, type Workspace,
} from './demos'

/** True once the element has been on screen (and stays true: a pedal, once on, stays on). */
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

// ── The patch cable between two pedals ─────────────────────────────────────────────────────────

function Cable({ lit, flip = false, height = 110 }: { lit: boolean; flip?: boolean; height?: number }) {
  const path = flip
    ? `M60 0 C60 ${height * 0.35}, 100 ${height * 0.3}, 92 ${height * 0.55} S60 ${height * 0.75}, 60 ${height}`
    : `M60 0 C60 ${height * 0.35}, 20 ${height * 0.3}, 28 ${height * 0.55} S60 ${height * 0.75}, 60 ${height}`
  return (
    <svg viewBox={`0 0 120 ${height}`} className="mx-auto block w-[120px] overflow-visible" style={{ height }} aria-hidden>
      <path d={path} fill="none" stroke="#262626" strokeWidth="7" strokeLinecap="round" />
      <path d={path} fill="none" stroke="#3a3a3a" strokeWidth="2" strokeLinecap="round" />
      <path
        d={path} fill="none" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" pathLength={1}
        className="cable-signal" style={{ strokeDasharray: 1, strokeDashoffset: lit ? 0 : 1, filter: 'drop-shadow(0 0 6px var(--accent))' }}
      />
      {lit && <path d={path} fill="none" stroke="#fff" strokeOpacity="0.7" strokeWidth="2" strokeLinecap="round" pathLength={1} className="cable-flow" />}
    </svg>
  )
}

// ── Hero: chaos, then the footswitch ───────────────────────────────────────────────────────────

const chaosOff = 'opacity-0 pointer-events-none blur-sm'

function Chaos({ on }: { on: boolean }) {
  return (
    <div className={cn('absolute inset-0 transition-[filter] duration-700', !on && 'brightness-[.75] saturate-[.45]')} aria-hidden={on}>
      {/* The group chat */}
      <div className={cn('absolute left-[2%] top-[4%] w-[210px] -rotate-6 rounded-2xl bg-[#1b1f1d] p-3 shadow-2xl transition-all duration-700 sm:left-[6%]', on && cn(chaosOff, '-translate-x-40 -rotate-[30deg]'))}>
        <p className="mb-2 text-[10px] font-bold text-[#8a8a8a]">Band group · 47 unread</p>
        {['who has the setlist??', 'is soundcheck 5 or 6', 'did anyone pay for the van', 'which key are we doing it in'].map((t, i) => (
          <p key={t} className={cn('mb-1.5 w-fit max-w-[180px] rounded-xl px-2.5 py-1.5 text-[12px] text-[#e5e5e5]', i % 2 ? 'ml-auto bg-[#24463a]' : 'bg-[#2a2a2a]')}>{t}</p>
        ))}
      </div>
      {/* The broken spreadsheet */}
      <div className={cn('absolute right-[2%] top-[8%] w-[200px] rotate-3 overflow-hidden rounded-lg bg-[#f4f4f4] text-[#111] shadow-2xl transition-all duration-700 sm:right-[6%]', on && cn(chaosOff, 'translate-x-40 rotate-[25deg]'))}>
        <p className="bg-[#1e6b3a] px-2 py-1 text-[10px] font-bold text-white">gig_money_FINAL_v3 (2).xlsx</p>
        <div className="grid grid-cols-3 text-[10px]">
          {['Gig', 'Fee', 'Split', 'Blue Rm', '12000', '#REF!', 'Café', '=SUM(', '#DIV/0!', 'Van', '???', '#VALUE!'].map((c, i) => (
            <span key={i} className={cn('border border-[#d4d4d4] px-1.5 py-1 font-mono', c.startsWith('#') && 'text-[#c0392b]', i < 3 && 'bg-[#e5e5e5] font-bold')}>{c}</span>
          ))}
        </div>
      </div>
      {/* The crumpled setlist */}
      <div className={cn('absolute bottom-[6%] left-[4%] w-[180px] rotate-[7deg] rounded-sm bg-[#e9e2cf] p-3 text-[#2b2b2b] shadow-2xl transition-all duration-700 sm:left-[12%]', on && cn(chaosOff, '-translate-x-32 translate-y-24 rotate-[40deg]'))}
        style={{ backgroundImage: 'linear-gradient(115deg, transparent 40%, rgba(0,0,0,.08) 41%, transparent 43%), linear-gradient(25deg, transparent 60%, rgba(0,0,0,.07) 61%, transparent 63%)' }}>
        <p className="font-display text-sm font-bold italic">SET (sat??)</p>
        <ol className="mt-1 space-y-0.5 font-display text-[13px] italic">
          <li>1. Rising Sun</li>
          <li className="line-through opacity-60">2. Danny Boy</li>
          <li>3. Scarborough — capo 2?</li>
          <li>4. ??? the new one</li>
        </ol>
      </div>
      {/* Sticky notes */}
      <p className={cn('absolute bottom-[10%] right-[6%] w-[120px] -rotate-6 bg-[#fde047] p-3 font-display text-[13px] italic text-[#3a3a00] shadow-xl transition-all duration-700 sm:right-[14%]', on && cn(chaosOff, 'translate-x-32 translate-y-24'))}>
        invoice the venue!!
      </p>
      <p className={cn('absolute right-[30%] top-[52%] hidden w-[110px] rotate-[9deg] bg-[#f9a8d4] p-3 font-display text-[13px] italic text-[#4a0d2a] shadow-xl transition-all duration-700 sm:block', on && cn(chaosOff, 'translate-y-32 rotate-[30deg]'))}>
        buy strings + 9V
      </p>
    </div>
  )
}

function Hero({ on, onStomp, ws }: { on: boolean; onStomp: () => void; ws: Workspace }) {
  return (
    <section className="relative flex flex-col items-center pt-4 text-center">
      {/* Input jack */}
      <div className="flex flex-col items-center" aria-hidden>
        <span className="text-[10px] font-bold uppercase tracking-[0.35em] text-[#6b6b6b]">Input</span>
        <span className="mt-1.5 h-4 w-8 rounded-md border-2 border-[#3a3a3a] bg-[#111]" />
        <span className="h-6 w-[5px] rounded-full transition-colors duration-700" style={{ background: on ? 'var(--accent)' : '#262626', boxShadow: on ? '0 0 10px var(--accent)' : 'none' }} />
      </div>

      <h1 className="mt-3 font-display text-5xl font-bold leading-[1.02] tracking-tight sm:text-7xl">
        Plug in <span className={cn('transition-colors duration-700', on ? 'text-[var(--accent)]' : 'text-[#6b6b6b]')}>your band.</span>
      </h1>
      <p className="mt-3 max-w-xl text-base text-[#a3a3a3] sm:text-lg" aria-live="polite">
        {on
          ? `Setlists, chords, calendar, money and merch for every band you play in. One app, the whole rig.`
          : 'Group chats, broken spreadsheets, a crumpled setlist. Sound familiar?'}
      </p>

      {/* The stage: chaos until stomped, then the app */}
      <div className="relative mt-4 h-[350px] w-full max-w-3xl sm:h-[400px]">
        <Chaos on={on} />
        <div className={cn('absolute inset-0 flex items-center justify-center transition-all duration-700', on ? 'scale-100 opacity-100' : 'pointer-events-none scale-90 opacity-0')} aria-hidden={!on}>
          <div className="absolute h-72 w-72 rounded-full blur-3xl transition-colors duration-700" style={{ background: 'var(--accent)', opacity: 0.18 }} />
          <PhoneToday ws={ws} className="relative origin-center scale-[.9]" />
        </div>
      </div>

      {/* The footswitch */}
      <div className="-mt-2 flex flex-col items-center">
        <span
          className="h-3 w-3 rounded-full transition-all duration-300"
          style={{ background: on ? 'var(--accent)' : '#5a1414', boxShadow: on ? '0 0 14px var(--accent)' : 'none' }}
          aria-hidden
        />
        <button
          type="button"
          onClick={onStomp}
          aria-pressed={on}
          className="mt-3 flex h-24 w-24 items-center justify-center rounded-full border-[6px] border-[#2f2f2f] bg-[radial-gradient(circle_at_35%_30%,#d4d4d4,#6b6b6b_55%,#2a2a2a)] shadow-[0_10px_0_#141414,0_14px_30px_rgba(0,0,0,.6)] transition-all active:translate-y-2 active:shadow-[0_2px_0_#141414,0_4px_10px_rgba(0,0,0,.6)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--accent)]"
        >
          <span className="sr-only">{on ? 'Switch back to the chaos' : 'Stomp to switch Riggly on'}</span>
          <span className="h-10 w-10 rounded-full bg-[radial-gradient(circle_at_40%_35%,#f5f5f5,#9a9a9a)] shadow-inner" aria-hidden />
        </button>
        <p className="mt-4 text-xs font-bold uppercase tracking-[0.3em] text-[#8a8a8a]">{on ? 'Riggly: on' : 'Stomp to switch on'}</p>
      </div>

      <div className={cn('mt-6 flex flex-wrap justify-center gap-3 transition-all duration-700', on ? 'opacity-100' : 'opacity-60')}>
        <Link href="/login?mode=signup" className="rounded-xl bg-[var(--accent)] px-6 py-3 text-sm font-extrabold text-[#0b0b0b] transition-colors duration-500 hover:brightness-110">Get {APP_NAME}, free</Link>
        <a href="#setlists" className="flex items-center gap-1 rounded-xl border border-white/15 px-5 py-3 text-sm font-bold text-[#d4d4d4] hover:bg-white/5">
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
  const [ref, on] = useSwitchedOn<HTMLDivElement>()
  return (
    <section id={id} className="scroll-mt-4">
      <Cable lit={on} flip={flip} />
      <div ref={ref} className={cn('relative transition-all duration-700', on ? 'opacity-100' : 'opacity-50 grayscale-[.85]')}>
        {/* Input and output jacks */}
        <span className="absolute -top-3 left-1/2 h-4 w-10 -translate-x-1/2 rounded-t-md border-2 border-b-0 border-[#3a3a3a] bg-[#111]" aria-hidden />
        <span className="absolute -bottom-3 left-1/2 h-4 w-10 -translate-x-1/2 rounded-b-md border-2 border-t-0 border-[#3a3a3a] bg-[#111]" aria-hidden />
        <div
          className="rounded-[28px] p-[3px] shadow-[0_30px_60px_-25px_rgba(0,0,0,.8)]"
          style={{ background: `linear-gradient(160deg, ${color}, color-mix(in srgb, ${color} 55%, #000))` }}
        >
          <div className="rounded-[25px] p-5 text-[#111] sm:p-7" style={{ background: `linear-gradient(170deg, color-mix(in srgb, ${color} 92%, #fff), ${color})` }}>
            <div className="grid gap-6 lg:grid-cols-[1fr_1.15fr] lg:gap-8">
              <div className="flex flex-col">
                {/* Knobs and the LED */}
                <div className="flex items-start justify-between">
                  <div className="flex gap-3" aria-hidden>
                    {knobs.map((k, i) => (
                      <div key={k} className="flex flex-col items-center gap-1">
                        <span className="relative h-9 w-9 rounded-full bg-[radial-gradient(circle_at_35%_30%,#4a4a4a,#111)] shadow-md">
                          <span className="absolute left-1/2 top-1 h-3 w-[3px] -translate-x-1/2 rounded-full bg-white transition-transform duration-700" style={{ transformOrigin: '50% 14px', transform: `translateX(-50%) rotate(${on ? -40 + i * 55 : -130}deg)` }} />
                        </span>
                        <span className="text-[9px] font-extrabold uppercase tracking-wider opacity-70">{k}</span>
                      </div>
                    ))}
                  </div>
                  <span className="flex flex-col items-center gap-1">
                    <span
                      className="h-4 w-4 rounded-full border-2 border-black/40 transition-all duration-500"
                      style={{ background: on ? '#ff3b3b' : '#4a1010', boxShadow: on ? '0 0 16px 3px #ff3b3b' : 'none' }}
                      role="img"
                      aria-label={on ? `${name} on` : `${name} off`}
                    />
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
                {/* The pedal's own footswitch */}
                <div className="mt-6 hidden items-center gap-3 lg:mt-auto lg:flex lg:pt-6" aria-hidden>
                  <span className="h-12 w-12 rounded-full border-4 border-black/30 bg-[radial-gradient(circle_at_35%_30%,#e5e5e5,#6b6b6b)]" />
                  <span className="text-[10px] font-extrabold uppercase tracking-[0.25em] opacity-60">{on ? 'Engaged' : 'Bypass'}</span>
                </div>
              </div>
              <div className="self-center">{children}</div>
            </div>
          </div>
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

const PAGE_CSS = `
.cable-signal { transition: stroke-dashoffset 1.1s ease-out, stroke .5s; }
.cable-flow { stroke-dasharray: .03 .09; animation: cable-flow 1.6s linear infinite; }
@keyframes cable-flow { to { stroke-dashoffset: -.12; } }
@media (prefers-reduced-motion: reduce) {
  .cable-flow { animation: none; display: none; }
  .pedalboard *, .pedalboard *::before, .pedalboard *::after { transition-duration: 1ms !important; }
}
`

export function Pedalboard() {
  const [on, setOn] = useState(false)
  const [ws, setWs] = useState(WORKSPACES[0])
  const [outRef, outOn] = useSwitchedOn<HTMLDivElement>()

  return (
    <div className="pedalboard dark min-h-screen overflow-x-hidden bg-[#0b0b0b] text-[#f2f2f2]" style={{ ['--accent' as string]: ws.accent }}>
      <style>{PAGE_CSS}</style>
      {/* Board texture */}
      <div className="pointer-events-none fixed inset-0 opacity-[0.35]" style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, #1c1c1c 1px, transparent 0)', backgroundSize: '18px 18px' }} aria-hidden />
      <div className="relative mx-auto max-w-5xl px-4 pb-10 sm:px-5">
        <header className="flex items-center justify-between py-5">
          <Wordmark className="text-xl" />
          <nav className="flex items-center gap-1">
            <a href="#rider" className="hidden rounded-lg px-3 py-2 text-sm font-semibold text-[#a3a3a3] hover:text-white sm:block">FAQ</a>
            <Link href="/login" className="rounded-lg px-3 py-2 text-sm font-semibold text-[#d4d4d4] hover:text-white">Sign in</Link>
          </nav>
        </header>

        <Hero on={on} onStomp={() => setOn(v => !v)} ws={ws} />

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
        <section id="rider" className="scroll-mt-4">
          <Cable lit={outOn} height={90} />
          <div className="rounded-3xl border border-white/10 bg-[#111] p-5 sm:p-8">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.3em] text-[var(--accent)]">Tech rider</p>
            <h2 className="mt-2 font-display text-3xl font-bold">Questions, answered</h2>
            <div className="mt-6 space-y-2.5">
              {RIDER.map(({ q, a }) => (
                <details key={q} className="group rounded-2xl border border-white/10 bg-[#161616] px-5 py-4 open:border-white/25">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-bold [&::-webkit-details-marker]:hidden">
                    {q}
                    <ChevronDown className="h-4 w-4 shrink-0 text-[#8a8a8a] transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="mt-3 text-sm leading-relaxed text-[#a3a3a3]">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Output: the cable ends in the jack, and the jack is the button */}
        <section ref={outRef} className="flex flex-col items-center text-center">
          <Cable lit={outOn} flip height={100} />
          <span className="mt-3 text-[10px] font-bold uppercase tracking-[0.35em] text-[#6b6b6b]">Output</span>
          <h2 className="mt-4 font-display text-4xl font-bold sm:text-5xl">Your whole rig, one app.</h2>
          <p className="mt-3 max-w-md text-[#a3a3a3]">Set up your band in a couple of minutes and invite everyone with a link. Free while in early access.</p>
          <Link
            href="/login?mode=signup"
            className="group mt-8 flex items-center rounded-full bg-[#1a1a1a] py-2 pl-2 pr-7 shadow-[0_0_0_3px_#2a2a2a,0_20px_50px_-15px_var(--accent)] transition hover:shadow-[0_0_0_3px_var(--accent),0_20px_60px_-10px_var(--accent)]"
          >
            {/* A 1/4" jack plug */}
            <svg viewBox="0 0 64 24" className="h-10 w-24 shrink-0 transition-transform group-hover:translate-x-1" aria-hidden>
              <rect x="0" y="6" width="26" height="12" rx="3" fill="#3a3a3a" />
              <rect x="26" y="8" width="6" height="8" fill="#9a9a9a" />
              <rect x="32" y="9.5" width="22" height="5" fill="#d4d4d4" />
              <rect x="40" y="9" width="1.5" height="6" fill="#111" />
              <path d="M54 9.5 L60 12 L54 14.5 Z" fill="#d4d4d4" />
            </svg>
            <span className="ml-3 text-lg font-extrabold text-[var(--accent)] transition-colors duration-500">Get {APP_NAME}</span>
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

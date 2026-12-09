'use client'

// The public front page, built as a pedalboard. The hero is the input: band admin chaos you can flick off
// the stage by hand, or blow away by stomping the footswitch. One patch cable then runs from the hero's
// output into each pedal in turn (see Signal.tsx), filling with signal as you scroll; a pedal's LED lights
// when the signal reaches it. Each pedal's knobs really work. The footer is the output jack: the sign-up button.

import { useCallback, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { ArrowRight, ChevronDown } from 'lucide-react'
import { APP_NAME } from '@/lib/brand'
import { cn } from '@/lib/utils'
import { Chaos } from './Chaos'
import { CalendarPedal, FinancePedal, MerchPedal, PhoneToday, SetlistPedal, SongsPedal, WORKSPACES, WorkspacesPedal, type Workspace } from './demos'
import { Battery, Capo, Coil, Footswitch, GRAIN, Led, Nut, Pick, Screw, Sticker, Tape, Tuner } from './rig'
import { Signal } from './Signal'
import { Floor, PEDALS, SITE_CSS, SiteFooter, SiteHeader, type PedalInfo } from './site'

const enter = (delay: number, rise: number) => ({ ['--delay' as string]: `${delay}ms`, ['--rise' as string]: `${rise}px` })

/** A socket on an edge, with the point the cable plugs into. */
function Socket({ kind, pedal, lane, label, className }: { kind: 'in' | 'out'; pedal?: string; lane?: boolean; label?: string; className?: string }) {
  return (
    <span className={cn('absolute left-1/2 z-10 -translate-x-1/2', kind === 'in' ? 'top-0 -translate-y-1/2' : 'bottom-0 translate-y-1/2', className)} aria-hidden>
      <Nut size={22} />
      <span data-jack={kind} data-pedal={pedal} data-lane={lane ? 'true' : undefined} data-label={label} className={cn('absolute left-1/2 h-0 w-0', kind === 'in' ? 'top-0' : 'bottom-0')} />
    </span>
  )
}

// ── Hero ───────────────────────────────────────────────────────────────────────────────────────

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
    <section className="relative z-10 flex flex-col items-center pt-8 text-center sm:pt-10">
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

      {/* The hero's output: the cable starts here */}
      <div className="relative mt-10 flex flex-col items-center" aria-hidden>
        <span className="mb-2 text-[10px] font-bold uppercase tracking-[0.35em] text-[#fff]/35">Output</span>
        <span className="relative block h-5 w-10 rounded-md bg-[#141414] shadow-[0_0_0_2px_#333]">
          <Socket kind="out" />
        </span>
      </div>
    </section>
  )
}

// ── Between pedals: the board, with the things that collect on it ──────────────────────────────

const CLUTTER: ReactNode[][] = [
  [<Pick key="a" color="#f97316" label="RGL" rotate={-24} />, <Pick key="b" color="#7dd3a0" rotate={18} size={40} />],
  [<Battery key="a" rotate={-14} />],
  [<Tuner key="a" rotate={8} />],
  [<Capo key="a" rotate={-10} />],
  [<Coil key="a" rotate={6} />],
  [<Sticker key="a" text="LESS ADMIN MORE AMP" color="#fde047" rotate={-12} />, <Pick key="b" color="#a78bfa" rotate={-40} size={38} />],
  [<Pick key="a" color="#f472b6" label="RGL" rotate={30} />],
]

/** The gap the cable crosses before a pedal. Odds and ends sit at the edges, clear of the cable. */
function Gap({ index, height = 'h-[150px] lg:h-[190px]' }: { index: number; height?: string }) {
  const left = index % 2 === 0
  return (
    <div className={cn('relative', height)} aria-hidden>
      <div className={cn('absolute top-1/2 hidden -translate-y-1/2 items-center gap-2 lg:flex', left ? 'left-[1%]' : 'right-[1%]')}>{CLUTTER[index % CLUTTER.length]}</div>
      <div className={cn('absolute top-[30%] hidden -translate-y-1/2 xl:block', left ? 'right-[2%]' : 'left-[2%]')}>{CLUTTER[(index + 3) % CLUTTER.length][0]}</div>
    </div>
  )
}

// ── A pedal ────────────────────────────────────────────────────────────────────────────────────

function Pedal({ info, flip, engaged, onToggle, children }: { info: PedalInfo; flip: boolean; engaged: boolean; onToggle: () => void; children: ReactNode }) {
  const { color } = info
  return (
    <section id={info.id} className="relative z-10 scroll-mt-20" aria-labelledby={`${info.id}-name`}>
      <div data-on={engaged} className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[0.85fr_1.15fr] lg:gap-14">
        {/* The words, on the board. Room on the right of small screens for the cable's lane. */}
        <div className={cn('pr-7 lg:py-6 lg:pr-0', flip && 'lg:order-2')}>
          <p className="text-[11px] font-extrabold uppercase tracking-[0.28em]" style={{ color }}>{info.model}</p>
          <h2 id={`${info.id}-name`} className="mt-2 font-display text-4xl font-bold leading-[1.02] tracking-[-0.025em] sm:text-5xl">{info.name}</h2>
          <p className="mt-4 text-xl font-semibold leading-snug tracking-[-0.01em] text-[#fff]/90">{info.title}</p>
          <p className="mt-3 max-w-[60ch] text-[15px] leading-relaxed text-[#fff]/55">{info.blurb}</p>
          <ul className="mt-5 space-y-2 text-[14px] text-[#fff]/75">
            {info.points.map(p => (
              <li key={p} className="flex items-baseline gap-2.5"><span className="h-1.5 w-1.5 shrink-0 translate-y-[-2px] rounded-full" style={{ backgroundColor: color }} aria-hidden />{p}</li>
            ))}
          </ul>
          <Link href={`/tutorials#${info.id}`} className="lp-press lp-more lp-hover-soft mt-6 inline-flex items-center gap-2 rounded-full py-2.5 pl-4 pr-3.5 text-sm font-bold shadow-[inset_0_0_0_1.5px_currentColor]" style={{ color }}>
            Learn more <span className="sr-only">about {info.name}</span>
            <ArrowRight className="lp-arrow h-4 w-4" aria-hidden />
          </Link>
          {/* A tip, taped to the board */}
          <div className="relative mt-8 max-w-sm rounded-2xl bg-[#fff]/[.035] px-4 pb-4 pt-6 shadow-[0_0_0_1px_rgba(255,255,255,.06)]">
            <Tape rotate={-4} className="absolute -top-3 left-4 text-[13px]">Tip</Tape>
            <p className="text-[13px] leading-relaxed text-[#fff]/65">{info.tip}</p>
          </div>
        </div>

        {/* The pedal */}
        <div className={cn('relative mx-auto w-full max-w-[560px]', flip && 'lg:order-1')}>
          <Socket kind="in" pedal={info.id} lane label={info.tape} />
          {/* Rubber feet and the shadow on the board */}
          <span className="absolute -bottom-2 left-[12%] h-3 w-10 rounded-full bg-[#000]/70 blur-[2px]" aria-hidden />
          <span className="absolute -bottom-2 right-[12%] h-3 w-10 rounded-full bg-[#000]/70 blur-[2px]" aria-hidden />
          {/* Die-cast edge */}
          <div
            className="relative select-none rounded-[34px] p-[5px] shadow-[0_50px_80px_-35px_rgba(0,0,0,.95),0_18px_30px_-18px_rgba(0,0,0,.8)]"
            style={{ background: `linear-gradient(160deg, color-mix(in srgb, ${color} 70%, #fff) 0%, color-mix(in srgb, ${color} 60%, #000) 55%, color-mix(in srgb, ${color} 35%, #000) 100%)` }}
          >
            {/* The painted face */}
            <div
              className="relative overflow-hidden rounded-[29px] px-3 pb-5 pt-5 text-[#111] shadow-[inset_0_2px_0_rgba(255,255,255,.5),inset_0_-3px_0_rgba(0,0,0,.18),inset_2px_0_0_rgba(255,255,255,.18)] sm:px-6"
              style={{ background: `radial-gradient(120% 70% at 20% 0%, color-mix(in srgb, ${color} 80%, #fff) 0%, transparent 60%), linear-gradient(175deg, ${color} 0%, color-mix(in srgb, ${color} 82%, #000) 100%)` }}
            >
              <span className="pointer-events-none absolute inset-0 opacity-30 mix-blend-multiply" style={{ backgroundImage: GRAIN }} aria-hidden />
              {/* Printed frame, like the graphics on a real pedal */}
              <span className="pointer-events-none absolute inset-[10px] rounded-[22px] shadow-[inset_0_0_0_1.5px_rgba(0,0,0,.16)]" aria-hidden />
              <Screw className="left-3.5 top-3.5" /><Screw className="right-3.5 top-3.5" /><Screw className="bottom-3.5 left-3.5" /><Screw className="bottom-3.5 right-3.5" />

              <div className="relative mb-4 flex items-start justify-between px-3 pt-1">
                <div>
                  <p className="text-[9px] font-black uppercase tracking-[0.4em] text-[#000]/50">{APP_NAME}</p>
                  <p className="font-display text-2xl font-black uppercase italic leading-none tracking-[-0.02em] text-[#000]/80">{info.name}</p>
                </div>
                <span className="flex flex-col items-center gap-1">
                  <Led label={engaged ? `${info.name} on` : `${info.name} bypassed`} />
                  <span className="text-[8px] font-extrabold uppercase tracking-wider text-[#000]/55">Check</span>
                </span>
              </div>

              <div className="relative">{children}</div>

              <div className="relative mt-5 flex items-end justify-between px-2">
                <span className="text-[8px] font-extrabold uppercase leading-tight tracking-[0.2em] text-[#000]/50">{info.model.split(' · ')[0]}<br />True bypass</span>
                <div className="flex flex-col items-center gap-1.5">
                  <Footswitch size={66} pressed={engaged} onPress={onToggle} pressedLabel={`${info.name}: ${engaged ? 'on, press to bypass' : 'bypassed, press to switch on'}`} />
                  <span className="text-[8px] font-extrabold uppercase tracking-[0.2em] text-[#000]/55">{engaged ? 'On' : 'Bypass'}</span>
                </div>
                <span className="text-right text-[8px] font-extrabold uppercase leading-tight tracking-[0.2em] text-[#000]/50">9V DC<br />Made for bands</span>
              </div>
            </div>
          </div>
          <Socket kind="out" pedal={info.id} />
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
  const [engaged, setEngaged] = useState<Record<string, boolean>>({})
  const main = useRef<HTMLElement>(null)
  const onArrive = useCallback((id: string) => setEngaged(m => (m[id] ? m : { ...m, [id]: true })), [])
  const toggle = (id: string) => () => setEngaged(m => ({ ...m, [id]: !m[id] }))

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
      <style>{SITE_CSS}</style>
      <Floor />
      <SiteHeader engaged={engaged} />

      <main ref={main} className="relative isolate mx-auto max-w-6xl px-4 pb-10 sm:px-5">
        <Hero ws={ws} on={on} setOn={setOn} />

        {/* The pedalboard: aluminium rails down the sides, slats behind the pedals */}
        <div className="relative">
          <div className="pointer-events-none absolute -inset-x-2 -bottom-6 top-14 z-0 rounded-[40px] sm:-inset-x-3" aria-hidden
            style={{
              background: 'repeating-linear-gradient(180deg, #111 0 64px, #0c0c0c 64px 66px, #090909 66px 80px, #141414 80px 81px)',
              boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.04), inset 0 30px 60px -30px rgba(0,0,0,.9), inset 0 -30px 60px -30px rgba(0,0,0,.9)',
            }}>
            <span className="absolute inset-y-6 left-0 w-2.5 rounded-full bg-[linear-gradient(90deg,#3a3a3a,#9a9a9a_40%,#4a4a4a)] opacity-70 sm:w-3" />
            <span className="absolute inset-y-6 right-0 w-2.5 rounded-full bg-[linear-gradient(90deg,#4a4a4a,#9a9a9a_60%,#3a3a3a)] opacity-70 sm:w-3" />
          </div>

          {PEDALS.map((p, i) => (
            <div key={p.id}>
              <Gap index={i} />
              <Pedal info={p} flip={i % 2 === 1} engaged={!!engaged[p.id]} onToggle={toggle(p.id)}>{demo[p.id]}</Pedal>
            </div>
          ))}

          <Gap index={6} height="h-[130px] lg:h-[160px]" />
          <section id="rider" className="relative z-10 scroll-mt-20" aria-labelledby="rider-title">
            <div className="relative rounded-[28px] bg-[#111]/95 p-5 shadow-[0_0_0_1px_rgba(255,255,255,.07),0_30px_60px_-30px_rgba(0,0,0,.9)] sm:p-8">
              <Socket kind="in" />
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
              <p className="mt-6 text-sm text-[#fff]/55">Want the full walkthrough? <Link href="/tutorials" className="lp-color font-semibold text-[var(--accent)] underline underline-offset-2">Read the tutorials</Link>.</p>
              <Socket kind="out" />
            </div>
          </section>

          {/* Output: the cable ends in the jack, and the jack is the button */}
          <Gap index={7} height="h-[120px] lg:h-[140px]" />
          <section className="relative z-10 flex flex-col items-center pb-14 text-center" aria-labelledby="out-title">
            <span className="relative block h-5 w-10 rounded-md bg-[#141414] shadow-[0_0_0_2px_#333]"><Socket kind="in" /></span>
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
            <div className="mt-3 flex gap-4 text-sm font-semibold text-[#fff]/75">
              <Link href="/login" className="underline-offset-4 hover:underline">Already in? Sign in</Link>
              <Link href="/tutorials" className="underline-offset-4 hover:underline">Tutorials</Link>
            </div>
          </section>
        </div>

        <Signal root={main} onArrive={onArrive} />
      </main>

      <SiteFooter />
    </div>
  )
}

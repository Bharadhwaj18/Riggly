'use client'

// The public front page. The hero is band admin chaos you can flick away by hand or clear by stomping the
// footswitch. One patch cable (Signal.tsx) then runs from the hero's output jack through every pedal to the
// sign-up button; each pedal's LED lights as you scroll down to it. Each pedal's screen is a carousel of the
// app's screens for that part of Riggly, and its footswitch moves the carousel on.

import { useCallback, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { ArrowRight, ChevronDown } from 'lucide-react'
import { APP_NAME } from '@/lib/brand'
import { cn } from '@/lib/utils'
import { Chaos } from './Chaos'
import { SCREENS } from '../tutorials/screens'
import { Carousel } from './Carousel'
import { PhoneToday } from './PhoneToday'
import { Footswitch, GRAIN, Led, Nut, Screw } from './rig'
import { Signal } from './Signal'
import { PEDALS, SITE_CSS, SiteFooter, SiteHeader, type PedalInfo } from './site'

const enter = (delay: number, rise: number) => ({ ['--delay' as string]: `${delay}ms`, ['--rise' as string]: `${rise}px` })

/** A socket on an edge, with the point the cable plugs into. */
function Socket({ kind, pedal, lane, className }: { kind: 'in' | 'out'; pedal?: string; lane?: boolean; className?: string }) {
  return (
    <span className={cn('absolute left-1/2 z-10 -translate-x-1/2', kind === 'in' ? 'top-0 -translate-y-1/2' : 'bottom-0 translate-y-1/2', className)} aria-hidden>
      <Nut size={22} />
      <span data-jack={kind} data-pedal={pedal} data-lane={lane ? 'true' : undefined} className={cn('absolute left-1/2 h-0 w-0', kind === 'in' ? 'top-0' : 'bottom-0')} />
    </span>
  )
}

// ── Hero ───────────────────────────────────────────────────────────────────────────────────────

function Hero({ on, setOn }: { on: boolean; setOn: (on: boolean) => void }) {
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
      <h1 className="lp-enter mt-6 font-display text-[3.25rem] font-bold leading-[0.98] tracking-[-0.03em] sm:text-7xl" style={enter(40, 16)}>
        Plug in <span className="lp-color" style={{ color: on ? 'var(--accent)' : 'rgba(255,255,255,.35)' }}>your band.</span>
      </h1>
      <p className="lp-enter lp-swap mt-4 max-w-[34rem] text-[17px] leading-relaxed text-[#fff]/60" style={enter(140, 10)} aria-live="polite">
        <span data-shown={!on} aria-hidden={on}>The setlist is in the group chat, the money is in a spreadsheet, and nobody knows who’s free on Saturday.</span>
        <span data-shown={on} aria-hidden={!on}>{APP_NAME} keeps the setlists, chord charts, calendar, money and merch for every band you play in.</span>
      </p>

      <div className="lp-enter relative mt-4 h-[310px] w-full max-w-3xl sm:h-[390px]" style={enter(220, 8)}>
        <div className="lp-app absolute inset-0 flex items-center justify-center" data-on={on} style={{ opacity: show }} aria-hidden={!on}>
          <div className="lp-color absolute h-64 w-64 rounded-full opacity-20 blur-3xl" style={{ backgroundColor: 'var(--accent)' }} />
          <PhoneToday className="relative scale-[.86] sm:scale-95" />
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
          See what’s in it <ChevronDown className="h-4 w-4" />
        </a>
      </div>

      {/* The hero's output jack: the cable starts here */}
      <span className="relative mt-12 block h-4 w-9 rounded-md bg-[#141414] shadow-[0_0_0_1.5px_#2e2e2e]" aria-hidden>
        <Socket kind="out" />
      </span>
    </section>
  )
}

/** The space the cable crosses between one pedal and the next. */
const Gap = ({ className = 'h-[150px] lg:h-[180px]' }: { className?: string }) => <div className={className} aria-hidden />

// ── A pedal ────────────────────────────────────────────────────────────────────────────────────

function Pedal({ info, index, flip, engaged }: { info: PedalInfo; index: number; flip: boolean; engaged: boolean }) {
  const { color } = info
  const [advance, setAdvance] = useState(0)
  return (
    <section id={info.id} className="relative z-10 scroll-mt-20" aria-labelledby={`${info.id}-name`}>
      <div data-on={engaged} className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[0.85fr_1.15fr] lg:gap-16">
        {/* The words. Room on the right of small screens for the cable's lane. */}
        <div className={cn('pr-7 lg:pr-0', flip && 'lg:order-2')}>
          <p className="font-mono text-[12px] font-bold" style={{ color }}>{String(index + 1).padStart(2, '0')}</p>
          <h2 id={`${info.id}-name`} className="mt-2 font-display text-4xl font-bold leading-[1.02] tracking-[-0.025em] sm:text-5xl">{info.name}</h2>
          <p className="mt-4 text-xl font-semibold leading-snug tracking-[-0.01em] text-[#fff]/90">{info.title}</p>
          <p className="mt-3 max-w-[60ch] text-[15px] leading-relaxed text-[#fff]/55">{info.blurb}</p>
          <ul className="mt-5 space-y-2 text-[14px] text-[#fff]/75">
            {info.points.map(p => (
              <li key={p} className="flex items-baseline gap-2.5"><span className="h-1.5 w-1.5 shrink-0 translate-y-[-2px] rounded-full" style={{ backgroundColor: color }} aria-hidden />{p}</li>
            ))}
          </ul>
          <Link href={`/tutorials#${info.id}`} className="lp-press lp-more lp-hover-soft mt-7 inline-flex items-center gap-2 rounded-full py-2.5 pl-4 pr-3.5 text-sm font-bold shadow-[inset_0_0_0_1.5px_currentColor]" style={{ color }}>
            Learn more <span className="sr-only">about {info.name}</span>
            <ArrowRight className="lp-arrow h-4 w-4" aria-hidden />
          </Link>
        </div>

        {/* The pedal */}
        <div className={cn('relative mx-auto w-full max-w-[540px]', flip && 'lg:order-1')}>
          <Socket kind="in" pedal={info.id} lane />
          {/* Die-cast edge */}
          <div
            className="relative rounded-[34px] p-[5px] shadow-[0_50px_80px_-35px_rgba(0,0,0,.95),0_18px_30px_-18px_rgba(0,0,0,.8)]"
            style={{ background: `linear-gradient(160deg, color-mix(in srgb, ${color} 70%, #fff) 0%, color-mix(in srgb, ${color} 60%, #000) 55%, color-mix(in srgb, ${color} 35%, #000) 100%)` }}
          >
            {/* The painted face */}
            <div
              className="relative overflow-hidden rounded-[29px] px-3 pb-5 pt-5 text-[#111] shadow-[inset_0_2px_0_rgba(255,255,255,.5),inset_0_-3px_0_rgba(0,0,0,.18),inset_2px_0_0_rgba(255,255,255,.18)] sm:px-6"
              style={{ background: `radial-gradient(120% 70% at 20% 0%, color-mix(in srgb, ${color} 80%, #fff) 0%, transparent 60%), linear-gradient(175deg, ${color} 0%, color-mix(in srgb, ${color} 82%, #000) 100%)` }}
            >
              <span className="pointer-events-none absolute inset-0 opacity-30 mix-blend-multiply" style={{ backgroundImage: GRAIN }} aria-hidden />
              <Screw className="left-3.5 top-3.5" /><Screw className="right-3.5 top-3.5" /><Screw className="bottom-3.5 left-3.5" /><Screw className="bottom-3.5 right-3.5" />

              <div className="relative mb-4 flex items-center justify-between px-3 pt-1">
                <div>
                  <p className="text-[9px] font-black uppercase tracking-[0.4em] text-[#000]/50">{APP_NAME}</p>
                  <p className="font-display text-2xl font-black uppercase italic leading-none tracking-[-0.02em] text-[#000]/80">{info.name}</p>
                </div>
                <Led label={engaged ? `${info.name} on` : `${info.name} off`} />
              </div>

              {/* The display: a black bezel, the screens moving across it, a faint reflection on the glass */}
              <div className="relative rounded-[22px] bg-[#050505] p-[5px] shadow-[0_1px_0_rgba(255,255,255,.4),0_-1px_0_rgba(0,0,0,.25),inset_0_1px_2px_rgba(0,0,0,.8)]">
                <div className="relative overflow-hidden rounded-[17px] bg-[#0c0c0c] px-2 pb-3 pt-3 shadow-[inset_0_2px_10px_rgba(0,0,0,.8)]">
                  <Carousel slides={SCREENS[info.id]} scale={0.6} advance={advance} tone="screen" />
                  <span className="pointer-events-none absolute inset-0 bg-[linear-gradient(115deg,rgba(255,255,255,.05)_0%,rgba(255,255,255,.012)_35%,transparent_36%)]" aria-hidden />
                </div>
              </div>

              <div className="relative mt-5 flex justify-center">
                <Footswitch size={62} onPress={() => setAdvance(a => a + 1)} pressedLabel={`Next ${info.name} screen`} />
              </div>
            </div>
          </div>
          <Socket kind="out" pedal={info.id} />
        </div>
      </div>
    </section>
  )
}

// ── Questions ───────────────────────────────────────────────────────────────────────────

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
  const [engaged, setEngaged] = useState<Record<string, boolean>>({})
  const main = useRef<HTMLElement>(null)
  const onArrive = useCallback((id: string) => setEngaged(m => (m[id] ? m : { ...m, [id]: true })), [])

  return (
    <div className="lp dark min-h-screen overflow-x-clip bg-[#0b0b0b] text-[#f2f2f2]" style={{ ['--accent' as string]: '#7dd3a0' }}>
      <style>{SITE_CSS}</style>
      <SiteHeader engaged={engaged} />

      <main ref={main} className="relative isolate mx-auto max-w-6xl px-4 pb-10 sm:px-5">
        <Hero on={on} setOn={setOn} />

        <div className="relative">
          {PEDALS.map((p, i) => (
            <div key={p.id}>
              <Gap />
              <Pedal info={p} index={i} flip={i % 2 === 1} engaged={!!engaged[p.id]} />
            </div>
          ))}

          <Gap className="h-[130px] lg:h-[160px]" />
          <section id="rider" className="relative z-10 scroll-mt-20" aria-labelledby="rider-title">
            <div className="relative rounded-[28px] bg-[#111]/95 p-5 shadow-[0_0_0_1px_rgba(255,255,255,.07),0_30px_60px_-30px_rgba(0,0,0,.9)] sm:p-8">
              <Socket kind="in" />
              <h2 id="rider-title" className="font-display text-3xl font-bold tracking-[-0.02em]">Questions</h2>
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
              <p className="mt-6 text-sm text-[#fff]/55">Step-by-step guides for each part of {APP_NAME} are on the <Link href="/tutorials" className="font-semibold text-[var(--accent)] underline underline-offset-2">tutorials page</Link>.</p>
              <Socket kind="out" />
            </div>
          </section>

          {/* The cable ends in a jack above the sign-up button */}
          <Gap className="h-[110px] lg:h-[130px]" />
          <section className="relative z-10 flex flex-col items-center pb-16 text-center" aria-labelledby="out-title">
            <span className="relative block h-4 w-9 rounded-md bg-[#141414] shadow-[0_0_0_1.5px_#2e2e2e]" aria-hidden><Socket kind="in" /></span>
            <h2 id="out-title" className="mt-10 font-display text-4xl font-bold tracking-[-0.03em] sm:text-6xl">Get your band on {APP_NAME}.</h2>
            <p className="mt-4 max-w-md text-[#fff]/55">Try things in the demo band first, then make your own workspace and send everyone the invite link. It’s free while in early access.</p>
            <Link href="/login?mode=signup" className="lp-press lp-cta mt-8 rounded-full bg-[var(--accent)] px-7 py-3.5 text-base font-extrabold text-[#0b0b0b]">Get {APP_NAME}</Link>
            <p className="mt-4 text-xs text-[#fff]/45">It runs in the browser on any phone. Add it to your home screen and it opens like an app.</p>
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

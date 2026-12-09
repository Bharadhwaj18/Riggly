'use client'

// The band admin mess in the hero. Each piece can be grabbed and flicked off the stage: it follows the
// pointer 1:1, and on release it either flies off in the direction it was thrown (far enough, or fast
// enough) or springs back. Stomping the footswitch throws everything outward at once; stomping again brings
// it back from where it went. Everything animates transform and opacity only, with the Web Animations API,
// so a piece can be caught mid-flight and keeps going from where it is.

import { useEffect, useRef, type PointerEvent, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)'
const SETTLE = 'cubic-bezier(0.34, 1.3, 0.64, 1)' // slight overshoot: only ever used after a drag

interface Piece { x: number; y: number; r: number; gone: boolean }
interface Drag { id: number; px: number; py: number; x: number; y: number; hist: { t: number; x: number; y: number }[] }

const tf = (p: { x: number; y: number; r: number }) => `translate(${p.x}px, ${p.y}px) rotate(${p.r}deg)`
const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Where an element actually is right now, even mid-animation. */
function settleHere(el: HTMLElement, fallback: Piece) {
  const running = el.getAnimations()
  if (!running.length) return fallback
  running.forEach(a => { a.commitStyles(); a.cancel() })
  const m = new DOMMatrixReadOnly(getComputedStyle(el).transform)
  return { ...fallback, x: m.e, y: m.f, r: Math.atan2(m.b, m.a) * (180 / Math.PI) }
}

const CARDS: { rest: number; className: string; node: ReactNode; style?: React.CSSProperties }[] = [
  {
    rest: -6,
    className: 'left-[1%] top-[2%] w-[200px] rounded-2xl bg-[#1b1f1d] p-3 sm:left-[6%] sm:w-[210px]',
    node: (
      <>
        <p className="mb-2 text-[10px] font-bold text-[#8a8a8a]">Band group · 47 unread</p>
        {['who has the setlist??', 'is soundcheck 5 or 6', 'did anyone pay for the van', 'which key are we doing it in'].map((t, i) => (
          <p key={t} className={cn('mb-1.5 w-fit max-w-[180px] rounded-xl px-2.5 py-1.5 text-[12px] text-[#e5e5e5]', i % 2 ? 'ml-auto bg-[#24463a]' : 'bg-[#2a2a2a]')}>{t}</p>
        ))}
      </>
    ),
  },
  {
    rest: 3,
    className: 'right-[1%] top-[8%] w-[190px] overflow-hidden rounded-lg bg-[#f4f4f4] text-[#111] sm:right-[6%] sm:w-[200px]',
    node: (
      <>
        <p className="bg-[#1e6b3a] px-2 py-1 text-[10px] font-bold text-[#fff]">gig_money_FINAL_v3 (2).xlsx</p>
        <div className="grid grid-cols-3 text-[10px]">
          {['Gig', 'Fee', 'Split', 'Blue Rm', '12000', '#REF!', 'Café', '=SUM(', '#DIV/0!', 'Van', '???', '#VALUE!'].map((c, i) => (
            <span key={i} className={cn('px-1.5 py-1 font-mono shadow-[0_0_0_.5px_#d4d4d4]', c.startsWith('#') && 'text-[#c0392b]', i < 3 && 'bg-[#e5e5e5] font-bold')}>{c}</span>
          ))}
        </div>
      </>
    ),
  },
  {
    rest: 7,
    className: 'bottom-[4%] left-[3%] w-[176px] rounded-sm bg-[#e9e2cf] p-3 text-[#2b2b2b] sm:left-[12%]',
    style: { backgroundImage: 'linear-gradient(115deg, transparent 40%, rgba(0,0,0,.08) 41%, transparent 43%), linear-gradient(25deg, transparent 60%, rgba(0,0,0,.07) 61%, transparent 63%)' },
    node: (
      <>
        <p className="font-display text-sm font-bold italic">SET (sat??)</p>
        <ol className="mt-1 space-y-0.5 font-display text-[13px] italic">
          <li>1. Rising Sun</li>
          <li className="line-through opacity-60">2. Danny Boy</li>
          <li>3. Scarborough — capo 2?</li>
          <li>4. ??? the new one</li>
        </ol>
      </>
    ),
  },
  {
    rest: -6,
    className: 'bottom-[9%] right-[5%] w-[120px] bg-[#fde047] p-3 font-display text-[13px] italic text-[#3a3a00] sm:right-[14%]',
    node: 'invoice the venue!!',
  },
  {
    rest: 9,
    className: 'right-[32%] top-[50%] hidden w-[110px] bg-[#f9a8d4] p-3 font-display text-[13px] italic text-[#4a0d2a] sm:block',
    node: 'buy strings + 9V',
  },
  {
    rest: -3,
    className: 'left-[30%] top-[-3%] hidden w-[190px] rounded-2xl bg-[#202020] px-3 py-2.5 sm:block',
    node: (
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#dc2626] text-[13px] text-[#fff]">✆</span>
        <div><p className="text-[12px] font-semibold text-[#f2f2f2]">Venue manager</p><p className="text-[11px] text-[#f87171]">3 missed calls</p></div>
      </div>
    ),
  },
  {
    rest: 4,
    className: 'bottom-[-2%] right-[30%] hidden w-[210px] rounded-md bg-[#fafafa] p-2.5 text-[#111] sm:block',
    node: (
      <>
        <p className="text-[11px] font-bold">Re: Re: Fwd: tech rider (FINAL)</p>
        <p className="mt-0.5 text-[10.5px] text-[#555]">which of these attachments is the latest one??</p>
        <p className="mt-1.5 text-[9.5px] font-semibold text-[#2563eb]">tech_rider_v4.pdf · tech_rider_v4_new.pdf</p>
      </>
    ),
  },
  {
    rest: -11,
    className: 'left-[36%] top-[34%] w-[118px] bg-[#f7f5ee] px-2.5 pb-4 pt-2.5 font-mono text-[10px] text-[#333] sm:left-[27%] sm:top-[40%]',
    style: { clipPath: 'polygon(0 0, 100% 0, 100% 92%, 90% 100%, 80% 92%, 70% 100%, 60% 92%, 50% 100%, 40% 92%, 30% 100%, 20% 92%, 10% 100%, 0 92%)' },
    node: (
      <>
        <p className="text-center font-bold">VAN HIRE</p>
        <p className="mt-1 flex justify-between"><span>1 day</span><span>₹3,000</span></p>
        <p className="mt-1.5 font-display text-[12px] italic text-[#b91c1c]">who paid this?</p>
      </>
    ),
  },
]

interface ChaosProps {
  /** Riggly switched on: everything still on stage is thrown off. Switched off: it all comes back. */
  on: boolean
  /** How many of the visible pieces are off the stage, out of how many. */
  onProgress: (cleared: number, total: number) => void
}

export function Chaos({ on, onProgress }: ChaosProps) {
  const stage = useRef<HTMLDivElement>(null)
  const els = useRef<(HTMLDivElement | null)[]>([])
  const pieces = useRef<Piece[]>(CARDS.map(c => ({ x: 0, y: 0, r: c.rest, gone: false })))
  const drag = useRef<Drag | null>(null)
  const report = useRef(onProgress)
  useEffect(() => { report.current = onProgress })

  const visible = () => els.current.map((el, i) => (el && el.offsetParent !== null ? i : -1)).filter(i => i >= 0)
  const tally = () => {
    const v = visible()
    report.current(v.filter(i => pieces.current[i].gone).length, v.length)
  }

  /** Throw piece i off along (dx, dy), from wherever it is now. */
  const throwOff = (i: number, dx: number, dy: number, ms = 420) => {
    const el = els.current[i]
    if (!el) return
    const p = settleHere(el, pieces.current[i])
    const len = Math.hypot(dx, dy) || 1
    const to = { x: p.x + (dx / len) * 640, y: p.y + (dy / len) * 640, r: p.r + (dx / len) * 28 }
    pieces.current[i] = { ...to, gone: true }
    const frames = reduced()
      ? [{ transform: tf(p), opacity: 1 }, { transform: tf(p), opacity: 0 }]
      : [{ transform: tf(p), opacity: 1 }, { transform: tf(to), opacity: 0 }]
    el.animate(frames, { duration: reduced() ? 200 : ms, easing: EASE_OUT, fill: 'forwards' })
  }

  // The footswitch. Exits all go at once (the user has decided); the return is a short, uneven wave.
  const wasOn = useRef(on)
  useEffect(() => {
    if (wasOn.current === on) return
    wasOn.current = on
    const box = stage.current?.getBoundingClientRect()
    if (!box) return
    const cx = box.left + box.width / 2
    const cy = box.top + box.height * 0.72 // just above the footswitch: the mess is blown away from it
    if (on) {
      visible().forEach(i => {
        if (pieces.current[i].gone) return
        const r = els.current[i]!.getBoundingClientRect()
        throwOff(i, r.left + r.width / 2 - cx, r.top + r.height / 2 - cy, 380)
      })
    } else {
      const delays = [0, 40, 70, 95, 115, 130, 145, 160]
      CARDS.forEach((c, i) => {
        const el = els.current[i]
        if (!el) return
        const from = settleHere(el, pieces.current[i])
        const rest = { x: 0, y: 0, r: c.rest }
        pieces.current[i] = { ...rest, gone: false }
        el.animate(
          reduced() ? [{ transform: tf(rest), opacity: 0 }, { transform: tf(rest), opacity: 1 }] : [{ transform: tf(from), opacity: 0 }, { transform: tf(rest), opacity: 1 }],
          { duration: reduced() ? 200 : 480, delay: reduced() ? 0 : (delays[i] ?? 160), easing: EASE_OUT, fill: 'forwards' },
        )
      })
    }
    tally()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the switch itself should trigger this
  }, [on])

  const down = (i: number) => (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current || pieces.current[i].gone) return // one finger at a time
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    const p = settleHere(el, pieces.current[i])
    pieces.current[i] = { ...p, gone: false }
    drag.current = { id: i, px: e.clientX, py: e.clientY, x: p.x, y: p.y, hist: [{ t: e.timeStamp, x: p.x, y: p.y }] }
    el.dataset.dragging = 'true'
  }
  const move = (i: number) => (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== i) return
    const x = d.x + e.clientX - d.px
    const y = d.y + e.clientY - d.py
    const p = { x, y, r: CARDS[i].rest + x * 0.04, gone: false }
    pieces.current[i] = p
    e.currentTarget.style.transform = tf(p) // straight onto the element: no React render per move
    d.hist.push({ t: e.timeStamp, x, y })
    if (d.hist.length > 6) d.hist.shift()
  }
  const up = (i: number) => (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== i) return
    drag.current = null
    const el = e.currentTarget
    delete el.dataset.dragging
    const p = pieces.current[i]
    const first = d.hist[0], last = d.hist[d.hist.length - 1]
    const dt = Math.max(1, last.t - first.t)
    const vx = (last.x - first.x) / dt, vy = (last.y - first.y) / dt // px per ms
    const speed = Math.hypot(vx, vy)
    const far = Math.hypot(p.x, p.y) > 110
    if (e.type !== 'pointercancel' && (far || speed > 0.45)) {
      // Distance or velocity: a quick flick counts even if it was short. It leaves the way it was going.
      if (speed > 0.15) throwOff(i, vx, vy)
      else throwOff(i, p.x, p.y)
      tally()
    } else {
      // Not far or fast enough: back to rest, quickly, with the small bounce a released drag earns.
      const rest = { x: 0, y: 0, r: CARDS[i].rest }
      pieces.current[i] = { ...rest, gone: false }
      el.animate([{ transform: tf(p) }, { transform: tf(rest) }], { duration: reduced() ? 150 : 320, easing: reduced() ? EASE_OUT : SETTLE, fill: 'forwards' })
    }
  }

  return (
    <div ref={stage} className="absolute inset-0" aria-hidden>
      {CARDS.map((c, i) => (
        <div
          key={i}
          ref={el => { els.current[i] = el }}
          onPointerDown={down(i)}
          onPointerMove={move(i)}
          onPointerUp={up(i)}
          onPointerCancel={up(i)}
          className={cn('lp-mess absolute cursor-grab select-none active:cursor-grabbing', c.className)}
          style={{ ...c.style, transform: tf({ x: 0, y: 0, r: c.rest }) }}
        >
          {c.node}
        </div>
      ))}
    </div>
  )
}

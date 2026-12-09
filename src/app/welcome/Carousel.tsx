'use client'

// A row of app screens that moves on by itself: the middle one in focus, its neighbours peeking in at the
// sides. It advances every few seconds and loops forever. It holds still while it's off screen, while the tab
// is hidden, while a pointer or keyboard focus is on it, and when paused with the button (moving content needs
// a pause control). With reduced motion it crossfades in place instead of sliding.
//
// Each slide sits at an offset from the current one, wrapped into a range, so the row never runs out: the
// slide that leaves one end comes back at the other while it's invisible. Under five slides the list is
// doubled so there's always a hidden slot to make that trip in.

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Pause, Play } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface Slide { node: ReactNode; caption: string }

const PHONE_W = 256 // the drawn phones' size
const PHONE_H = 516

export function Carousel({ slides, scale = 1, every = 3200, advance = 0, className, tone = 'dark' }: {
  slides: Slide[]
  /** Size of each phone, 1 = full size. */
  scale?: number
  every?: number
  /** Bump this number to move on one slide (the pedal's footswitch). */
  advance?: number
  className?: string
  tone?: 'dark' | 'screen'
}) {
  const n = slides.length
  const ring = n < 5 ? [...slides, ...slides] : slides
  const m = ring.length
  const [at, setAt] = useState(0)
  const [paused, setPaused] = useState(false)
  const [held, setHeld] = useState(false)
  const [visible, setVisible] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  // Only run while on screen and while the tab is in front.
  useEffect(() => {
    const el = box.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting && !document.hidden), { threshold: 0.35 })
    io.observe(el)
    const onVis = () => { if (document.hidden) setVisible(false); else { io.unobserve(el); io.observe(el) } }
    document.addEventListener('visibilitychange', onVis)
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', onVis) }
  }, [])

  useEffect(() => {
    if (paused || held || !visible) return
    const t = window.setInterval(() => setAt(a => (a + 1) % m), every)
    return () => window.clearInterval(t)
  }, [paused, held, visible, every, m])

  // The footswitch: one step on, and the timer starts over from there.
  const last = useRef(advance)
  useEffect(() => {
    if (advance === last.current) return
    last.current = advance
    setAt(a => (a + 1) % m)
  }, [advance, m])

  const w = PHONE_W * scale
  const h = PHONE_H * scale
  const step = w + 22 * scale
  const lo = -Math.floor((m - 1) / 2) // offsets run lo … lo + m - 1
  const current = at % n

  return (
    <div
      ref={box}
      className={cn('lp-carousel relative', className)}
      onPointerEnter={e => { if (e.pointerType === 'mouse') setHeld(true) }}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setHeld(false) }}
      role="region"
      aria-roledescription="carousel"
      aria-label="App screens"
    >
      <div className="relative overflow-hidden" style={{ height: h + 8 }}>
        {ring.map((s, i) => {
          let off = (i - at) % m
          if (off < lo) off += m
          if (off > lo + m - 1) off -= m
          const shown = Math.abs(off) <= 1
          return (
            <div
              key={i}
              className="lp-slide absolute left-1/2 top-1"
              data-off={off === 0 ? 'center' : shown ? 'side' : 'away'}
              style={{ width: w, height: h, ['--x' as string]: `${off * step - w / 2}px` }}
              aria-hidden={off !== 0}
              inert={off !== 0}
            >
              <div style={{ width: PHONE_W, height: PHONE_H, transform: `scale(${scale})`, transformOrigin: '0 0' }}>{s.node}</div>
            </div>
          )
        })}
      </div>

      <div className="mt-3 flex items-start gap-3 px-1">
        <p className={cn('lp-swap min-h-[2.6em] flex-1 text-[12.5px] leading-snug', tone === 'screen' ? 'text-[#fff]/70' : 'text-[#fff]/55')} aria-live={paused ? 'polite' : 'off'}>
          {slides.map((s, i) => <span key={s.caption} data-shown={i === current} aria-hidden={i !== current}>{s.caption}</span>)}
        </p>
        <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
          {slides.map((s, i) => (
            <button key={s.caption} type="button" onClick={() => setAt(i)} aria-label={`Screen ${i + 1} of ${n}`} aria-current={i === current}
              className="lp-dot h-1.5 rounded-full" data-on={i === current} />
          ))}
          <button type="button" onClick={() => setPaused(p => !p)} aria-label={paused ? 'Play' : 'Pause'}
            className="lp-press ml-1 flex h-6 w-6 items-center justify-center rounded-full text-[#fff]/60 shadow-[inset_0_0_0_1px_rgba(255,255,255,.15)]">
            {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
          </button>
        </div>
      </div>
    </div>
  )
}

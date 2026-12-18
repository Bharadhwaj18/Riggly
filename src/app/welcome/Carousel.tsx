'use client'

// App screens that change on their own. Two layouts share one timer:
//  - Carousel (tutorials): a row of phones, the middle one in focus and its neighbours peeking in.
//  - PedalScreens (front page): one screen at a time, filling the pedal's display, with the list of screens
//    beside it. A bar under the current one shows when it will change.
// Both move on every few seconds and loop. Clicking a particular screen holds it there until you press play
// (or the footswitch, on a pedal). They also stop while off screen or while the tab is hidden. With reduced
// motion screens crossfade in place instead of sliding.

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Pause, Play } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface Slide { node: ReactNode; caption: string }

const PHONE_W = 256 // the drawn phones' size
const PHONE_H = 516

/** Runs only while the element is on screen and the tab is in front. */
function useOnScreen() {
  const ref = useRef<HTMLDivElement>(null)
  const [on, setOn] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting && !document.hidden), { threshold: 0.3 })
    io.observe(el)
    const onVis = () => { if (document.hidden) setOn(false); else { io.unobserve(el); io.observe(el) } }
    document.addEventListener('visibilitychange', onVis)
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', onVis) }
  }, [])
  return [ref, on] as const
}

/** The shared timer: `at` moves on every `every` ms over `m` positions unless held. */
function useRotation(m: number, every: number, running: boolean) {
  const [at, setAt] = useState(0)
  const [held, setHeld] = useState(false)
  const [tick, setTick] = useState(0) // restarts the timer (and the progress bar) after a manual change
  useEffect(() => {
    if (held || !running) return
    const t = window.setTimeout(() => { setAt(a => (a + 1) % m); setTick(n => n + 1) }, every)
    return () => window.clearTimeout(t)
  }, [held, running, every, m, at, tick])
  return {
    at, held, tick,
    pick: (i: number) => { setAt(i); setHeld(true) },
    next: () => { setAt(a => (a + 1) % m); setHeld(false); setTick(n => n + 1) },
    toggle: () => { setHeld(h => !h); setTick(n => n + 1) },
  }
}

// ── Tutorials: a row of phones ─────────────────────────────────────────────────────────────────

export function Carousel({ slides, scale = 1, every = 3600, className }: { slides: Slide[]; scale?: number; every?: number; className?: string }) {
  const n = slides.length
  // Under five slides the list is doubled, so a slide leaving one end always has a hidden slot to wrap round in.
  const ring = n < 5 ? [...slides, ...slides] : slides
  const m = ring.length
  const [box, onScreen] = useOnScreen()
  const r = useRotation(m, every, onScreen)
  const w = PHONE_W * scale
  const h = PHONE_H * scale
  const step = w + 22 * scale
  const lo = -Math.floor((m - 1) / 2)
  const current = r.at % n

  return (
    <div ref={box} className={cn('relative', className)} role="region" aria-roledescription="carousel" aria-label="App screens">
      <div className="relative overflow-hidden" style={{ height: h + 8 }}>
        {ring.map((s, i) => {
          let off = (i - r.at) % m
          if (off < lo) off += m
          if (off > lo + m - 1) off -= m
          return (
            <button
              key={i}
              type="button"
              tabIndex={Math.abs(off) === 1 ? 0 : -1}
              onClick={() => { if (off !== 0) r.pick(i) }}
              className="lp-slide absolute left-1/2 top-1 cursor-pointer text-left"
              data-off={off === 0 ? 'center' : Math.abs(off) <= 1 ? 'side' : 'away'}
              style={{ width: w, height: h, ['--x' as string]: `${off * step - w / 2}px` }}
              aria-hidden={off !== 0}
              aria-label={off !== 0 ? `Show: ${s.caption}` : undefined}
            >
              <div style={{ width: PHONE_W, height: PHONE_H, transform: `scale(${scale})`, transformOrigin: '0 0' }}>{s.node}</div>
            </button>
          )
        })}
      </div>
      <div className="mt-3 flex items-start gap-3 px-1">
        <p className="lp-swap min-h-[2.6em] flex-1 text-[12.5px] leading-snug text-[#fff]/55" aria-live={r.held ? 'polite' : 'off'}>
          {slides.map((s, i) => <span key={s.caption} data-shown={i === current} aria-hidden={i !== current}>{s.caption}</span>)}
        </p>
        <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
          {slides.map((s, i) => (
            <button key={s.caption} type="button" onClick={() => r.pick(i)} aria-label={`Screen ${i + 1} of ${n}`} aria-current={i === current} className="lp-dot h-1.5 rounded-full" data-on={i === current} />
          ))}
          <PlayPause held={r.held} onClick={r.toggle} />
        </div>
      </div>
    </div>
  )
}

function PlayPause({ held, onClick, className }: { held: boolean; onClick: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={held ? 'Play' : 'Pause'}
      className={cn('lp-press ml-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[#fff]/60 shadow-[inset_0_0_0_1px_rgba(255,255,255,.15)]', className)}>
      {held ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
    </button>
  )
}

// ── Pedals: one screen at a time, sized to the display ─────────────────────────────────────────

export function PedalScreens({ slides, color, advance = 0, every = 3400, compact = false }: { slides: Slide[]; color: string; advance?: number; every?: number; compact?: boolean }) {
  const n = slides.length
  const [box, onScreen] = useOnScreen()
  const r = useRotation(n, every, onScreen)

  // The footswitch: next screen, and back to changing on its own.
  const last = useRef(advance)
  const next = r.next
  useEffect(() => {
    if (advance === last.current) return
    last.current = advance
    next()
  }, [advance, next])

  // On a 3D pedal's display: the screen, the caption under it, and a dot for each screen.
  if (compact) return (
    <div ref={box} className="flex w-[187px] flex-col items-center gap-2.5 p-0" role="region" aria-roledescription="carousel" aria-label="App screens">
      <div className="lp-fit relative shrink-0 overflow-hidden rounded-[14px]" style={{ ['--s' as string]: 0.78 }}>
        {slides.map((s, i) => (
          <div key={s.caption} className="lp-shot absolute inset-0" data-on={i === r.at} aria-hidden={i !== r.at}>
            <div className="lp-fit-inner">{s.node}</div>
          </div>
        ))}
      </div>
      <p className="relative min-h-[2.6em] w-full overflow-hidden text-center text-[11px] leading-snug text-[#fff]/80" aria-live="polite">
        {slides[r.at]?.caption}
        <span key={`${r.at}-${r.tick}-${r.held}`} className={cn('absolute inset-x-6 bottom-0 h-[2px] origin-left', !r.held && 'lp-progress')}
          style={{ backgroundColor: color, animationDuration: `${every}ms`, animationPlayState: onScreen ? 'running' : 'paused' }} />
      </p>
      <div className="flex items-center gap-2">
        {slides.map((s, i) => (
          <button key={s.caption} type="button" onClick={() => r.pick(i)} aria-current={i === r.at} aria-label={s.caption}
            className="lp-dot h-1.5 rounded-full" data-on={i === r.at} />
        ))}
        <PlayPause held={r.held} onClick={r.toggle} className="ml-1" />
      </div>
    </div>
  )

  return (
    <div ref={box} className="flex flex-col items-center gap-4 sm:flex-row sm:items-stretch sm:gap-5" role="region" aria-roledescription="carousel" aria-label="App screens">
      {/* The screen itself: the phone's display without the phone, at a size that fits */}
      <div className="lp-fit relative shrink-0 overflow-hidden rounded-[18px]">
        {slides.map((s, i) => (
          <div key={s.caption} className="lp-shot absolute inset-0" data-on={i === r.at} aria-hidden={i !== r.at}>
            <div className="lp-fit-inner">{s.node}</div>
          </div>
        ))}
      </div>

      {/* The screens on this pedal: click one to hold it */}
      <div className="flex w-full flex-col justify-center gap-1.5">
        {slides.map((s, i) => (
          <button key={s.caption} type="button" onClick={() => r.pick(i)} aria-current={i === r.at}
            className="lp-press relative overflow-hidden rounded-xl px-3 py-2.5 text-left text-[12.5px] leading-snug transition-colors duration-200"
            style={{ backgroundColor: i === r.at ? 'rgba(255,255,255,.08)' : 'transparent', color: i === r.at ? '#fff' : 'rgba(255,255,255,.5)' }}>
            {s.caption}
            {i === r.at && (
              <span key={`${r.at}-${r.tick}-${r.held}`} className={cn('absolute inset-x-0 bottom-0 h-[2px] origin-left', !r.held && 'lp-progress')}
                style={{ backgroundColor: color, animationDuration: `${every}ms`, animationPlayState: onScreen ? 'running' : 'paused' }} />
            )}
          </button>
        ))}
        <div className="mt-1 flex items-center gap-2 px-3 text-[11px] text-[#fff]/40">
          <PlayPause held={r.held} onClick={r.toggle} className="ml-0" />
          <span>{r.held ? 'Held on this screen' : 'Changes every few seconds'}</span>
        </div>
      </div>
    </div>
  )
}

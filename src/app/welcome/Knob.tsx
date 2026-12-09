'use client'

// A working rotary knob. Drag up/right to turn it up, down/left to turn it down; the pointer stays 1:1 with
// the knob (no easing while the finger is down). Arrow keys, Page Up/Down, Home and End work too.

import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { cn } from '@/lib/utils'

const SWEEP = 270 // degrees from min to max
/** Rounded, so the server and the browser print exactly the same numbers. */
const r2 = (n: number) => Math.round(n * 100) / 100

interface KnobProps {
  label: string
  value: number
  min: number
  max: number
  step?: number
  onChange: (v: number) => void
  /** What a screen reader hears, e.g. "₹400 a ticket". */
  format?: (v: number) => string
  size?: number
  /** Labels round the dial for a stepped switch, e.g. channels. */
  detents?: string[]
  className?: string
}

export function Knob({ label, value, min, max, step = 1, onChange, format, size = 52, detents, className }: KnobProps) {
  const drag = useRef<{ x: number; y: number; v: number } | null>(null)
  const range = max - min
  const ticks = detents ? detents.length : 11
  const turn = -SWEEP / 2 + ((value - min) / range) * SWEEP
  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v / step) * step))
  const set = (v: number) => { const c = clamp(v); if (c !== value) onChange(c) }

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    e.currentTarget.focus()
    drag.current = { x: e.clientX, y: e.clientY, v: value }
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    // 160px of travel covers the whole range, whichever way the finger goes.
    const moved = (e.clientX - d.x) - (e.clientY - d.y)
    set(d.v + (moved / 160) * range)
  }
  const onPointerUp = () => { drag.current = null }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const big = Math.max(step, range / 10)
    const next: Record<string, number> = {
      ArrowUp: value + step, ArrowRight: value + step, ArrowDown: value - step, ArrowLeft: value - step,
      PageUp: value + big, PageDown: value - big, Home: min, End: max,
    }
    if (e.key in next) { e.preventDefault(); set(next[e.key]) }
  }

  return (
    <div className={cn('flex flex-col items-center gap-1.5', className)}>
      <div className="relative" style={{ width: size, height: size }}>
        {/* The scale printed on the enclosure round the knob */}
        <svg className="pointer-events-none absolute" style={{ left: -9, top: -9, width: size + 18, height: size + 18 }} viewBox="-50 -50 100 100" aria-hidden>
          {Array.from({ length: ticks }, (_, i) => {
            const a = (-SWEEP / 2 + (i / (ticks - 1)) * SWEEP) * (Math.PI / 180)
            const big = detents || i % 5 === 0
            return <line key={i} x1={r2(Math.sin(a) * 41)} y1={r2(-Math.cos(a) * 41)} x2={r2(Math.sin(a) * (big ? 49 : 46))} y2={r2(-Math.cos(a) * (big ? 49 : 46))} stroke="rgba(0,0,0,.55)" strokeWidth={big ? 3 : 2} strokeLinecap="round" />
          })}
        </svg>
        {detents && detents.map((d, i) => {
          const a = (-SWEEP / 2 + (i / (detents.length - 1)) * SWEEP) * (Math.PI / 180)
          const r = size / 2 + 17
          return (
            <span key={d} aria-hidden className="absolute text-[8px] font-extrabold uppercase tracking-wider text-[#000]/60"
              style={{ left: r2(size / 2 + Math.sin(a) * r), top: r2(size / 2 - Math.cos(a) * r), transform: 'translate(-50%, -50%)' }}>{d}</span>
          )
        })}
        <div
          role="slider"
          tabIndex={0}
          aria-label={label}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={value}
          aria-valuetext={format ? format(value) : String(value)}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={onKeyDown}
          className="lp-knob absolute inset-0 cursor-grab rounded-full active:cursor-grabbing"
        >
          {/* Shadow on the enclosure, knurled skirt, machined cap, pointer. The cap turns; the light on it doesn't. */}
          <span className="absolute inset-0 translate-x-[2px] translate-y-[4px] rounded-full bg-[#000]/45 blur-[3px]" />
          <span className="absolute inset-0 rounded-full" style={{ transform: `rotate(${turn}deg)` }}>
            <span className="absolute inset-0 rounded-full bg-[repeating-conic-gradient(#303030_0_5deg,#141414_5deg_10deg)] shadow-[inset_0_0_0_1px_rgba(0,0,0,.6)]" />
            <span className="absolute inset-[18%] rounded-full bg-[radial-gradient(circle_at_50%_40%,#2b2b2b,#101010)] shadow-[0_1px_2px_rgba(0,0,0,.6),inset_0_1px_0_rgba(255,255,255,.12)]" />
            <span className="absolute left-1/2 top-[6%] h-[40%] w-[3px] -translate-x-1/2 rounded-full bg-[#f5f5f5] shadow-[0_0_2px_rgba(255,255,255,.4)]" />
          </span>
          <span className="pointer-events-none absolute inset-0 rounded-full bg-[radial-gradient(circle_at_32%_25%,rgba(255,255,255,.28),transparent_45%)]" />
        </div>
      </div>
      <span className={cn('text-[9px] font-extrabold uppercase tracking-[0.14em] text-[#000]/70', detents ? 'mt-4' : 'mt-1.5')}>{label}</span>
    </div>
  )
}

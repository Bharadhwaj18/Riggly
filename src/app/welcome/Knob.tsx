'use client'

// A working rotary knob. Drag up/right to turn it up, down/left to turn it down; the pointer stays 1:1 with
// the knob (no easing while the finger is down). Arrow keys, Page Up/Down, Home and End work too.

import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { cn } from '@/lib/utils'

const SWEEP = 270 // degrees from min to max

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
        {detents && detents.map((d, i) => {
          const a = (-SWEEP / 2 + (i / (detents.length - 1)) * SWEEP) * (Math.PI / 180)
          const r = size / 2 + 12
          return (
            <span key={d} aria-hidden className="absolute text-[8px] font-extrabold uppercase tracking-wider text-[#000]/55"
              style={{ left: size / 2 + Math.sin(a) * r, top: size / 2 - Math.cos(a) * r, transform: 'translate(-50%, -50%)' }}>{d}</span>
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
          {/* Skirt, cap and pointer. The cap rotates; the light on it doesn't. */}
          <span className="absolute inset-0 rounded-full bg-[#121212] shadow-[0_6px_10px_-2px_rgba(0,0,0,.55),0_1px_0_rgba(255,255,255,.25)_inset]" />
          <span className="absolute inset-[5px] rounded-full" style={{ transform: `rotate(${turn}deg)` }}>
            <span className="absolute inset-0 rounded-full bg-[repeating-conic-gradient(#2a2a2a_0_4deg,#1c1c1c_4deg_8deg)]" />
            <span className="absolute left-1/2 top-[3px] h-[38%] w-[3px] -translate-x-1/2 rounded-full bg-[#f5f5f5]" />
          </span>
          <span className="pointer-events-none absolute inset-[5px] rounded-full bg-[radial-gradient(circle_at_35%_28%,rgba(255,255,255,.22),transparent_55%)]" />
        </div>
      </div>
      <span className={cn('text-[9px] font-extrabold uppercase tracking-[0.14em] text-[#000]/70', detents && 'mt-2.5')}>{label}</span>
    </div>
  )
}

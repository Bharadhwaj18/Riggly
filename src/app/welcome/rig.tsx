// Pedal hardware for the front page: screws, the jack nut, the status LED and the footswitch.
// Server-safe: no hooks. Colours are literal (the app theme redefines "white").

import type { CSSProperties } from 'react'
import { cn } from '@/lib/utils'

/** Fine powder-coat grain, laid over the enclosure paint. */
export const GRAIN = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .55 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`

export function Screw({ className }: { className?: string }) {
  return (
    <span className={cn('absolute h-3 w-3 rounded-full bg-[radial-gradient(circle_at_35%_30%,#f2f2f2,#9a9a9a_55%,#5a5a5a)] shadow-[0_1px_1px_rgba(0,0,0,.45),inset_0_-1px_1px_rgba(0,0,0,.3)]', className)} aria-hidden>
      <span className="absolute left-1/2 top-1/2 h-[1.5px] w-[7px] -translate-x-1/2 -translate-y-1/2 rotate-45 bg-[#3a3a3a]" />
      <span className="absolute left-1/2 top-1/2 h-[1.5px] w-[7px] -translate-x-1/2 -translate-y-1/2 -rotate-45 bg-[#3a3a3a]" />
    </span>
  )
}

/** A hex nut, for jacks and the footswitch. */
export function Nut({ size, className, style }: { size: number; className?: string; style?: CSSProperties }) {
  return (
    <span
      className={cn('block bg-[linear-gradient(135deg,#f5f5f5,#9c9c9c_45%,#6b6b6b_60%,#d6d6d6)]', className)}
      style={{ width: size, height: size * 0.87, clipPath: 'polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%)', ...style }}
      aria-hidden
    />
  )
}

/** Red status LED in a chrome bezel. `on` is a class hook: [data-on="true"] on an ancestor lights it. */
export function Led({ label }: { label: string }) {
  return (
    <span className="relative flex h-6 w-6 items-center justify-center rounded-full bg-[conic-gradient(from_200deg,#fafafa,#8a8a8a,#e5e5e5,#6b6b6b,#fafafa)] shadow-[0_1px_2px_rgba(0,0,0,.5)]" role="img" aria-label={label}>
      <span className="rig-led relative h-[15px] w-[15px] rounded-full">
        <span className="absolute left-[3px] top-[2px] h-[5px] w-[6px] rounded-full bg-[#fff]/60 blur-[0.5px]" />
      </span>
    </span>
  )
}

/** A 3PDT stomp switch: chrome dome in a hex nut. Only the dome moves when pressed. */
export function Footswitch({ size = 64, pressedLabel, onPress, pressed }: { size?: number; pressedLabel: string; onPress?: () => void; pressed?: boolean }) {
  return (
    <span className="relative flex items-center justify-center" style={{ width: size, height: size }}>
      <span className="absolute inset-0 rounded-full bg-[#000]/25 blur-[3px] translate-y-[3px]" aria-hidden />
      <Nut size={size} className="absolute" />
      <button
        type="button"
        onClick={onPress}
        aria-pressed={pressed}
        aria-label={pressedLabel}
        className="rig-dome relative rounded-full bg-[radial-gradient(circle_at_38%_30%,#ffffff,#c9c9c9_35%,#7a7a7a_75%,#4a4a4a)] shadow-[0_3px_0_#3a3a3a,0_5px_8px_rgba(0,0,0,.45)] outline-none"
        style={{ width: size * 0.56, height: size * 0.56 }}
      />
    </span>
  )
}

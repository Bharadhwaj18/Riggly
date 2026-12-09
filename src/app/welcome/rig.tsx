// Hardware for the front page and the manual: a realistic pedal enclosure, its LED and footswitch, masking
// tape labels, and the bits that end up on every pedalboard (picks, a 9V, a tuner, a capo, spare cable).
// Server-safe: no hooks. Colours are literal (the app theme redefines "white").

import type { CSSProperties, ReactNode } from 'react'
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

/** Masking tape with marker writing: the labels on a working board. */
export function Tape({ children, rotate = -3, className, style }: { children: ReactNode; rotate?: number; className?: string; style?: CSSProperties }) {
  return (
    <span
      className={cn('inline-block px-4 py-1.5 font-display text-[15px] font-bold italic leading-none text-[#1d1b16] shadow-[0_2px_4px_rgba(0,0,0,.35)]', className)}
      style={{
        transform: `rotate(${rotate}deg)`,
        background: 'linear-gradient(180deg, rgba(255,255,255,.25), transparent 40%), #e6dfca',
        clipPath: 'polygon(0 6%, 3% 0, 6% 8%, 10% 1%, 90% 0, 94% 7%, 97% 1%, 100% 9%, 99% 92%, 96% 100%, 93% 93%, 89% 99%, 8% 100%, 5% 92%, 2% 99%, 0 90%)',
        ...style,
      }}
    >
      {children}
    </span>
  )
}

// ── Things that live on a pedalboard ───────────────────────────────────────────────────────────

export function Pick({ color = '#f97316', label = '', rotate = 0, size = 46 }: { color?: string; label?: string; rotate?: number; size?: number }) {
  return (
    <svg viewBox="0 0 40 46" width={size} height={size * 1.15} style={{ transform: `rotate(${rotate}deg)` }} aria-hidden>
      <path d="M20 45 C10 34 1 22 1 12 C1 4 9 1 20 1 C31 1 39 4 39 12 C39 22 30 34 20 45 Z" fill={color} />
      <path d="M20 45 C10 34 1 22 1 12 C1 4 9 1 20 1 C31 1 39 4 39 12 C39 22 30 34 20 45 Z" fill="url(#pick-shine)" />
      <defs>
        <linearGradient id="pick-shine" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".45" /><stop offset=".5" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".2" />
        </linearGradient>
      </defs>
      {label && <text x="20" y="20" textAnchor="middle" fontSize="7" fontWeight="800" fill="rgba(0,0,0,.55)" fontFamily="sans-serif">{label}</text>}
    </svg>
  )
}

export function Battery({ rotate = 0 }: { rotate?: number }) {
  return (
    <svg viewBox="0 0 54 86" width="54" height="86" style={{ transform: `rotate(${rotate}deg)` }} aria-hidden>
      <rect x="15" y="1" width="9" height="8" rx="2" fill="#b5b5b5" />
      <rect x="30" y="2" width="10" height="7" rx="1" fill="#b5b5b5" />
      <rect x="2" y="8" width="50" height="76" rx="5" fill="#1d1d1d" />
      <rect x="2" y="8" width="50" height="30" rx="5" fill="#d4a017" />
      <rect x="2" y="30" width="50" height="8" fill="#d4a017" />
      <text x="27" y="62" textAnchor="middle" fontSize="15" fontWeight="900" fill="#e5e5e5" fontFamily="sans-serif">9V</text>
      <text x="27" y="74" textAnchor="middle" fontSize="6" fontWeight="700" fill="#8a8a8a" fontFamily="sans-serif" letterSpacing="1">SPARE</text>
      <rect x="2" y="8" width="8" height="76" rx="4" fill="#fff" fillOpacity=".08" />
    </svg>
  )
}

export function Tuner({ rotate = 0 }: { rotate?: number }) {
  return (
    <svg viewBox="0 0 92 70" width="92" height="70" style={{ transform: `rotate(${rotate}deg)` }} aria-hidden>
      <rect x="34" y="44" width="24" height="24" rx="4" fill="#151515" />
      <rect x="2" y="2" width="88" height="46" rx="12" fill="#1f1f1f" />
      <rect x="9" y="8" width="74" height="34" rx="7" fill="#0b1712" />
      <path d="M18 34 A28 28 0 0 1 74 34" fill="none" stroke="#1f3b2f" strokeWidth="2" />
      {[-3, -2, -1, 0, 1, 2, 3].map(i => <line key={i} x1={46 + i * 8} y1="18" x2={46 + i * 8} y2={i === 0 ? 13 : 16} stroke={i === 0 ? '#7dd3a0' : '#2f5a48'} strokeWidth="2" />)}
      <line x1="46" y1="36" x2="48" y2="16" stroke="#7dd3a0" strokeWidth="2" strokeLinecap="round" />
      <text x="46" y="40" textAnchor="middle" fontSize="8" fontWeight="900" fill="#7dd3a0" fontFamily="sans-serif">E</text>
    </svg>
  )
}

export function Capo({ rotate = 0 }: { rotate?: number }) {
  return (
    <svg viewBox="0 0 110 44" width="110" height="44" style={{ transform: `rotate(${rotate}deg)` }} aria-hidden>
      <rect x="4" y="16" width="78" height="12" rx="6" fill="#2a2a2a" />
      <rect x="4" y="16" width="78" height="5" rx="2.5" fill="#fff" fillOpacity=".1" />
      <path d="M78 10 C96 6 106 14 106 22 C106 30 96 38 78 34 Z" fill="#3a3a3a" />
      <rect x="10" y="26" width="66" height="5" rx="2.5" fill="#4a1d1d" />
      <circle cx="88" cy="22" r="4" fill="#9a9a9a" />
    </svg>
  )
}

/** A loose coil of spare patch cable with a plug on the end. */
export function Coil({ rotate = 0, color = '#1a1a1a' }: { rotate?: number; color?: string }) {
  return (
    <svg viewBox="0 0 120 90" width="120" height="90" style={{ transform: `rotate(${rotate}deg)` }} aria-hidden>
      {[0, 1, 2].map(i => <ellipse key={i} cx={56 + i * 4} cy={44 + i * 2} rx={40 - i * 3} ry={28 - i * 2} fill="none" stroke={color} strokeWidth="6" />)}
      {[0, 1, 2].map(i => <ellipse key={`h${i}`} cx={56 + i * 4} cy={44 + i * 2} rx={40 - i * 3} ry={28 - i * 2} fill="none" stroke="#fff" strokeOpacity=".07" strokeWidth="1.5" />)}
      <path d="M96 52 C104 60 108 70 112 80" fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" />
      <rect x="104" y="74" width="12" height="16" rx="3" transform="rotate(-20 110 82)" fill="#2b2b2b" />
    </svg>
  )
}

/** A sticker, slightly peeling. */
export function Sticker({ text, color, rotate = 0 }: { text: string; color: string; rotate?: number }) {
  return (
    <span
      className="inline-flex h-[70px] w-[70px] items-center justify-center rounded-full text-center font-display text-[13px] font-black italic leading-[1.05] text-[#0b0b0b] shadow-[0_3px_6px_rgba(0,0,0,.4)]"
      style={{ transform: `rotate(${rotate}deg)`, background: `radial-gradient(circle at 70% 80%, rgba(0,0,0,.12), transparent 40%), ${color}` }}
      aria-hidden
    >
      {text}
    </span>
  )
}

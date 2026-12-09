// The end of the signal chain: a combo amp. The cable plugs into its input on top, the pilot light and the
// glow behind the grille come on when the signal reaches it, and the sign-up is written on the grille.
// The button carries a drawing of a patch cable whose plug pushes in on hover. Server-safe.

import type { ReactNode } from 'react'
import Link from 'next/link'
import { APP_NAME } from '@/lib/brand'
import { GRAIN } from './rig'

function AmpKnob({ label, turn, className }: { label: string; turn: number; className?: string }) {
  return (
    <span className={`flex flex-col items-center gap-1 ${className ?? ''}`}>
      <span className="relative h-8 w-8 rounded-full bg-[radial-gradient(circle_at_40%_35%,#3a3a3a,#0d0d0d_70%)] shadow-[0_2px_3px_rgba(0,0,0,.5),inset_0_1px_0_rgba(255,255,255,.15)] sm:h-9 sm:w-9" style={{ transform: `rotate(${turn}deg)` }}>
        <span className="absolute left-1/2 top-[3px] h-[40%] w-[2px] -translate-x-1/2 rounded-full bg-[#f2f2f2]" />
      </span>
      <span className="text-[7.5px] font-extrabold uppercase tracking-[0.18em] text-[#000]/60 sm:text-[8px]">{label}</span>
    </span>
  )
}

/** A short patch cable ending in a 1/4" plug, for the sign-up button. */
export function CableGraphic() {
  return (
    <svg viewBox="0 0 112 32" className="h-8 w-[104px] shrink-0" aria-hidden>
      <defs>
        <linearGradient id="btn-chrome" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5a5a5a" /><stop offset=".3" stopColor="#ffffff" /><stop offset=".55" stopColor="#cfcfcf" /><stop offset="1" stopColor="#4a4a4a" />
        </linearGradient>
        <linearGradient id="btn-rubber" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0a0a0a" /><stop offset=".35" stopColor="#3a3a3a" /><stop offset="1" stopColor="#050505" />
        </linearGradient>
      </defs>
      {/* A curl of slack cable */}
      <path d="M0 20 C8 20 10 6 18 8 C26 10 20 26 29 25 C37 24 35 15 44 16" fill="none" stroke="#050505" strokeWidth="5.5" strokeLinecap="round" />
      <path d="M0 20 C8 20 10 6 18 8 C26 10 20 26 29 25 C37 24 35 15 44 16" fill="none" stroke="#3a3a3a" strokeWidth="2" strokeLinecap="round" transform="translate(0 -0.8)" />
      <g className="lp-plug">
        {/* Boot, shell with grip, then the sleeve, ring and tip that go into the jack */}
        <path d="M43 12.5 L60 10 L60 22 L43 19.5 Z" fill="url(#btn-rubber)" />
        {[48, 52, 56].map(x => <rect key={x} x={x} y={11} width="1" height="10" fill="#000" fillOpacity=".6" />)}
        <rect x="60" y="9" width="20" height="14" rx="2" fill="url(#btn-chrome)" />
        {[64, 66.5, 69, 71.5, 74].map(x => <rect key={x} x={x} y={9} width="1" height="14" fill="#000" fillOpacity=".22" />)}
        <rect x="80" y="12.5" width="18" height="7" fill="url(#btn-chrome)" />
        <rect x="93" y="12.5" width="1.6" height="7" fill="#111" />
        <path d="M98 12.5 L105 16 L98 19.5 Z" fill="url(#btn-chrome)" />
      </g>
    </svg>
  )
}

export function Amp({ on, jack }: { on: boolean; jack: ReactNode }) {
  return (
    <section className="relative z-10 mx-auto w-full max-w-3xl" data-on={on} aria-labelledby="out-title">
      {/* Leather carry handle */}
      <div className="mx-auto h-4 w-36 rounded-t-[14px] bg-[linear-gradient(180deg,#3a2a1c,#1d140d)] shadow-[inset_0_1px_0_rgba(255,255,255,.12)]" aria-hidden />

      {/* The cabinet: black tolex with a pale piping line round the front */}
      <div className="relative rounded-[26px] bg-[#161616] p-3 shadow-[0_60px_90px_-40px_rgba(0,0,0,.95),0_0_0_1px_rgba(255,255,255,.06)] sm:p-4">
        <span className="pointer-events-none absolute inset-0 rounded-[26px] opacity-60 mix-blend-overlay" style={{ backgroundImage: GRAIN }} aria-hidden />
        <span className="pointer-events-none absolute inset-[6px] rounded-[21px] shadow-[inset_0_0_0_1.5px_rgba(232,226,208,.22)]" aria-hidden />
        {/* The cable's jack sits on the cabinet's top edge, lined up with the INPUT socket on the panel */}
        <div className="pointer-events-none absolute inset-x-3 top-0 px-3 sm:inset-x-4 sm:px-5"><div className="relative w-[22%]">{jack}</div></div>

        {/* Top control panel: brushed metal */}
        <div className="relative flex items-center justify-between gap-2 rounded-[14px] bg-[linear-gradient(180deg,#ececec,#b3b3b3_55%,#d4d4d4)] px-3 py-2.5 shadow-[inset_0_1px_0_#fff,inset_0_-1px_0_rgba(0,0,0,.25)] sm:px-5" aria-hidden>
          <span className="flex w-[22%] flex-col items-center">
            <span className="h-3.5 w-3.5 rounded-full bg-[#0a0a0a] shadow-[0_0_0_3px_#8a8a8a,0_0_0_4px_#5a5a5a]" />
            <span className="mt-1.5 text-[7.5px] font-extrabold uppercase tracking-[0.18em] text-[#000]/60 sm:text-[8px]">Input</span>
          </span>
          <AmpKnob label="Volume" turn={on ? 40 : -110} />
          <AmpKnob label="Treble" turn={20} className="hidden sm:flex" />
          <AmpKnob label="Middle" turn={-10} className="hidden sm:flex" />
          <AmpKnob label="Bass" turn={30} />
          <span className="flex flex-col items-center gap-1">
            <span className="amp-jewel h-4 w-4 rounded-full shadow-[0_0_0_2px_#9a9a9a]" />
            <span className="text-[7.5px] font-extrabold uppercase tracking-[0.18em] text-[#000]/60 sm:text-[8px]">Power</span>
          </span>
        </div>

        {/* The grille, with the sign-up on it */}
        <div className="relative mt-3 overflow-hidden rounded-[14px] px-5 py-12 text-center sm:px-12 sm:py-16"
          style={{ backgroundColor: '#1b1814', backgroundImage: 'repeating-linear-gradient(45deg, rgba(255,255,255,.035) 0 1.5px, transparent 1.5px 4px), repeating-linear-gradient(-45deg, rgba(0,0,0,.35) 0 1.5px, transparent 1.5px 4px)', boxShadow: 'inset 0 4px 16px rgba(0,0,0,.7)' }}>
          {/* Valve glow through the cloth */}
          <span className="amp-glow pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(60% 55% at 50% 45%, rgba(255,170,90,.16), transparent 70%)' }} aria-hidden />
          <p className="relative mx-auto w-fit rounded-md bg-[linear-gradient(180deg,#f4f4f4,#a9a9a9)] px-3 py-0.5 font-display text-[15px] font-black italic text-[#1a1a1a] shadow-[0_2px_4px_rgba(0,0,0,.5)]">{APP_NAME}</p>
          <h2 id="out-title" className="relative mt-6 font-display text-4xl font-bold tracking-[-0.03em] text-[#f5efe0] sm:text-6xl">Get your band on {APP_NAME}.</h2>
          <p className="relative mx-auto mt-4 max-w-md text-[#f5efe0]/60">Try things in the demo band first, then make your own workspace and send everyone the invite link. It’s free while in early access.</p>
          <Link href="/login?mode=signup" className="lp-press lp-cable-btn relative mt-8 inline-flex items-center gap-1 rounded-full bg-[var(--accent)] py-2 pl-3 pr-6 text-base font-extrabold text-[#0b0b0b] shadow-[0_18px_40px_-14px_var(--accent)]">
            <CableGraphic />
            Get {APP_NAME}
          </Link>
          <p className="relative mt-5 text-xs text-[#f5efe0]/45">It runs in the browser on any phone. Add it to your home screen and it opens like an app.</p>
          <div className="relative mt-3 flex justify-center gap-4 text-sm font-semibold text-[#f5efe0]/75">
            <Link href="/login" className="underline-offset-4 hover:underline">Already in? Sign in</Link>
            <Link href="/tutorials" className="underline-offset-4 hover:underline">Tutorials</Link>
          </div>
        </div>
      </div>

      {/* Feet */}
      <div className="flex justify-between px-10" aria-hidden>
        <span className="h-2.5 w-12 rounded-b-md bg-[#0a0a0a]" /><span className="h-2.5 w-12 rounded-b-md bg-[#0a0a0a]" />
      </div>
    </section>
  )
}

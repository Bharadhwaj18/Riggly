'use client'

// The end of the signal chain: a combo amp. The cable plugs into its input on top, the pilot light and the
// glow behind the grille come on when the signal reaches it, and the sign-up is written on the grille. The amp
// itself is a 3D model (Amp3D.tsx). The button carries a drawing of a patch cable whose plug pushes in on hover.

import type { ReactNode } from 'react'
import Link from 'next/link'
import { APP_NAME } from '@/lib/brand'
import dynamic from 'next/dynamic'

const Amp3D = dynamic(() => import('./Amp3D'), { ssr: false })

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
    <section className="relative z-10 mx-auto w-full max-w-3xl text-center" data-on={on} aria-labelledby="out-title">
      {/* The amp as a 3D model; the cable plugs into the INPUT jack on its panel */}
      <div className="relative mx-auto aspect-[4/3] w-full max-w-[680px]">
        <Amp3D
          on={on}
          grille={
            <div className="w-[520px] text-center">
              <p className="mx-auto w-fit rounded-md bg-[linear-gradient(180deg,#f4f4f4,#a9a9a9)] px-3 py-0.5 font-display text-[18px] font-black italic text-[#1a1a1a] shadow-[0_2px_4px_rgba(0,0,0,.5)]">{APP_NAME}</p>
              <h2 id="out-title" className="mt-5 font-display text-[54px] font-bold leading-[1.02] tracking-[-0.03em] text-[#f5efe0]">Get your band on {APP_NAME}.</h2>
            </div>
          }
        />
        <div className="pointer-events-none absolute left-[22%] top-[16%]">{jack}</div>
      </div>

      <p className="mx-auto mt-6 max-w-md text-[#f5efe0]/60">Try things in the demo band first, then make your own workspace and send everyone the invite link. It’s free while in early access.</p>
      <Link href="/login?mode=signup" className="lp-press lp-cable-btn relative mt-7 inline-flex items-center gap-1 rounded-full bg-[var(--accent)] py-2 pl-3 pr-6 text-base font-extrabold text-[#0b0b0b] shadow-[0_18px_40px_-14px_var(--accent)]">
        <CableGraphic />
        Get {APP_NAME}
      </Link>
      <p className="mt-5 text-xs text-[#f5efe0]/45">It runs in the browser on any phone. Add it to your home screen and it opens like an app.</p>
      <div className="mt-3 flex justify-center gap-4 text-sm font-semibold text-[#f5efe0]/75">
        <Link href="/login" className="underline-offset-4 hover:underline">Already in? Sign in</Link>
        <Link href="/tutorials" className="underline-offset-4 hover:underline">Tutorials</Link>
      </div>
    </section>
  )
}

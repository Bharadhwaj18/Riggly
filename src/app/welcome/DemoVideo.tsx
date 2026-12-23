'use client'

// The product demo. Nothing downloads until play is pressed; then the wide cut, or the tall one on phones.

import { useState } from 'react'
import { Play } from 'lucide-react'
import { APP_NAME } from '@/lib/brand'
import { cn } from '@/lib/utils'

const SET = [['Danny Boy', 'C'], ['Scarborough Fair', 'F♯m'], ['Greensleeves', 'Am']]

export function DemoVideo() {
  const [cut, setCut] = useState<'wide' | 'tall' | null>(null)
  const [failed, setFailed] = useState(false)

  if (cut) {
    return (
      <div>
        <video
          key={cut}
          src={`/demo/riggly-demo-${cut}.mp4`}
          poster={`/demo/riggly-demo-${cut}.jpg`}
          controls autoPlay playsInline muted
          onError={() => setFailed(true)}
          aria-label={`${APP_NAME} demo: one gig in 45 seconds. No sound; captions are on screen.`}
          className={cn('mx-auto block w-full rounded-3xl bg-[#000] shadow-[0_0_0_1px_#24483a] lg:rounded-[32px]', cut === 'wide' ? 'aspect-video' : 'aspect-[9/16] max-h-[85svh] w-auto max-w-full')}
        />
        {failed && <p role="alert" className="mt-3 text-center text-[15px] text-[#a9c9b7]">The video didn’t load. Check your connection and refresh the page.</p>}
      </div>
    )
  }

  return (
    <div className="overflow-hidden rounded-3xl bg-[#12291e] shadow-[0_0_0_1px_#24483a] lg:rounded-[32px]">
      <div aria-hidden className="flex flex-col items-center justify-center gap-3.5 px-5 py-7 lg:flex-row lg:gap-7 lg:px-8 lg:py-[72px]">
        {['Aria changes the key', 'Dev sees it', 'Mira sees it'].map((name, i) => (
          <div key={name} className={cn('w-full max-w-[350px] rounded-[18px] bg-[#151515] p-3.5 text-[17px] shadow-[0_0_0_1px_#3a3a3a] lg:text-[19px]', i === 2 && 'hidden lg:block')}>
            <p className="pb-2 font-bold">{name}</p>
            {SET.map(([title, songKey], n) => (
              <p key={title} className={cn('-mx-2 flex justify-between gap-2 rounded-lg px-2 py-[7px]', n === 1 && 'bg-[var(--accent)] text-[#0b0b0b]')}><span>{title}</span><b>{songKey}</b></p>
            ))}
          </div>
        ))}
      </div>
      <button type="button" onClick={() => setCut(window.matchMedia('(min-width: 768px)').matches ? 'wide' : 'tall')}
        className="group flex w-full cursor-pointer items-center gap-4 bg-[#0b1a12] px-5 py-[18px] text-left lg:gap-[22px] lg:px-8 lg:py-6">
        <span className="lp-press flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[#0b0b0b] lg:h-[76px] lg:w-[76px]"><Play className="ml-1 h-7 w-7 fill-current" aria-hidden /></span>
        <span>
          <span className="block font-display text-2xl font-bold leading-[1.15] tracking-[-0.02em] lg:text-[32px]">One gig in 45 seconds</span>
          <span className="mt-1 block text-[15px] text-[#a9c9b7] lg:text-[17px]">Watch one change reach the whole band</span>
        </span>
      </button>
    </div>
  )
}

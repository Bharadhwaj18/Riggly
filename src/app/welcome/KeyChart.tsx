'use client'

// A chord chart whose key you can change, like the one on a song's page.

import { useState } from 'react'
import { shiftNote } from './notes'

// Each chord: its root in G, what follows the root, and the words under it.
const LINES: [string, string, string][][] = [
  [['G', '', 'Amazing'], ['G', '7', 'grace, how'], ['C', '', 'sweet the'], ['G', '', 'sound']],
  [['G', '', 'That saved'], ['E', 'm', 'a wretch'], ['D', '', 'like me']],
  [['G', '', 'I once was'], ['G', '7', 'lost, but'], ['C', '', 'now am'], ['G', '', 'found']],
]

export function KeyChart() {
  const [steps, setSteps] = useState(0)
  const round = 'lp-press h-12 w-12 cursor-pointer rounded-full bg-[#1f1f1f] text-2xl leading-none'
  return (
    <div className="min-w-0 rounded-3xl bg-[#151515] p-[18px] shadow-[0_0_0_1px_#2a2a2a] sm:p-[26px]">
      <p className="font-display text-[26px] font-bold tracking-[-0.02em]">Amazing Grace</p>
      <p className="mt-1 text-sm text-[#a3a3a3]">Traditional, 72 bpm</p>
      <div className="my-[18px] flex items-center justify-between rounded-full bg-[#0d0d0d] p-1.5">
        <button type="button" className={round} aria-label="Key down" onClick={() => setSteps(s => s - 1)}>−</button>
        <span className="text-[17px] font-bold" aria-live="polite">Key of {shiftNote('G', steps)}</span>
        <button type="button" className={round} aria-label="Key up" onClick={() => setSteps(s => s + 1)}>+</button>
      </div>
      <div className="space-y-2.5">
        {LINES.map((line, i) => (
          <p key={i} className="flex flex-wrap">
            {line.map(([root, rest, words]) => (
              <span key={words} className="mr-[7px] inline-flex flex-col">
                <b className="text-[15px] leading-[22px] text-[var(--accent)]">{shiftNote(root, steps)}{rest}</b>
                <span className="text-[17px] leading-[1.4] lg:text-xl">{words}</span>
              </span>
            ))}
          </p>
        ))}
      </div>
      <p className="mt-5 rounded-[14px] bg-[#1f1f1f] px-4 py-3.5 text-[15px] leading-normal text-[#d6d6d6]"><b className="text-[#f2f2f2]">Band note:</b> capo 2 for the acoustic. Last verse a cappella.</p>
    </div>
  )
}

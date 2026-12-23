'use client'

// "Change it once": three screens of the same setlist. Edits on yours reach the other two a moment later.

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { shiftNote } from './notes'

interface SetState { swapped: boolean; steps: number }
const START: SetState = { swapped: false, steps: 0 }

const songsOf = ({ swapped, steps }: SetState) => {
  const fair = { title: 'Scarborough Fair', songKey: `${shiftNote('E', steps)}m` }
  const danny = { title: 'Danny Boy', songKey: 'C' }
  return [...(swapped ? [danny, fair] : [fair, danny]), { title: 'Greensleeves', songKey: 'Am' }]
}

function Screen({ who, device, set, yours, children }: { who: string; device: string; set: SetState; yours?: boolean; children: ReactNode }) {
  return (
    <div className={cn('min-w-0 rounded-[22px] bg-[#151515] p-3.5 shadow-[0_0_0_1px_#2a2a2a] sm:p-5', yours && 'col-span-2 p-[18px] shadow-[0_0_0_1px_var(--accent)] sm:p-6 lg:col-span-1')}>
      <p className="text-[17px] font-bold lg:text-xl">{who}</p>
      <p className="pb-3.5 text-sm text-[#a3a3a3]">{device}</p>
      <ul>
        {songsOf(set).map(s => (
          <li key={s.title} className={cn('flex items-center justify-between gap-2 border-t border-[#2a2a2a] py-3 text-sm font-semibold sm:text-base', yours && 'text-[17px] sm:text-[17px]')}>
            <span className="min-w-0">{s.title}</span>
            <b className="shrink-0 text-[var(--accent)]">{s.songKey}</b>
          </li>
        ))}
      </ul>
      <div className="border-t border-[#2a2a2a] pt-3">{children}</div>
    </div>
  )
}

export function LiveBand() {
  const [mine, setMine] = useState(START)
  const [theirs, setTheirs] = useState(START)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const change = (next: SetState) => {
    setMine(next)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setTheirs(next), 450)
  }
  const status = mine !== theirs ? 'Updating…' : theirs === START ? 'In sync' : 'Updated just now'
  const button = 'lp-press lp-cta min-h-12 flex-[1_1_130px] cursor-pointer rounded-full bg-[var(--accent)] px-4 text-base font-bold text-[#0b0b0b]'

  return (
    <div className="grid grid-cols-2 items-center gap-3 lg:grid-cols-[1.35fr_1fr_1fr] lg:gap-[22px]">
      <Screen who="You" device="Change something" set={mine} yours>
        <div className="flex flex-wrap gap-2.5 pt-1">
          <button type="button" className={button} onClick={() => change({ ...mine, swapped: !mine.swapped })}>Swap the order</button>
          <button type="button" className={button} onClick={() => change({ ...mine, steps: mine.steps + 1 })}>Raise the key</button>
        </div>
      </Screen>
      <Screen who="Dev" device="On his tablet" set={theirs}><p className="text-sm font-bold text-[var(--accent)]" aria-live="polite">{status}</p></Screen>
      <Screen who="Mira" device="On her phone" set={theirs}><p className="text-sm font-bold text-[var(--accent)]">{status}</p></Screen>
    </div>
  )
}

// What the hero looks like once Riggly is on: each piece of mess comes back as the tidy thing Riggly keeps
// instead, in roughly the place the mess was. The group chat becomes the calendar entry, the broken
// spreadsheet becomes the split, the crumpled setlist becomes the real one, the van receipt becomes a
// settled balance, and the sticky notes become a task and a packed merch kit. Server-safe; shown with CSS
// when an ancestor has data-on="true". Sample data only.

import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

const CARDS: { color: string; label: string; className: string; body: ReactNode }[] = [
  {
    color: '#60a5fa', label: 'Calendar', className: 'left-[0%] top-[4%] sm:left-[2%]',
    body: <><p className="font-semibold">Sat 14 · The Blue Room</p><p className="text-[#fff]/55">Everyone’s free · soundcheck 6 pm</p></>,
  },
  {
    color: '#facc15', label: 'Split', className: 'right-[0%] top-[8%] sm:right-[2%]',
    body: <><p className="font-semibold">₹37,000 shared four ways</p><p className="text-[#fff]/55">4 of 4 paid ✓</p></>,
  },
  {
    color: '#fb923c', label: 'Setlist · 62 min', className: 'bottom-[2%] left-[0%] sm:left-[4%]',
    body: (
      <ol className="space-y-0.5 font-mono text-[10.5px]">
        {[['House of the Rising Sun', 'Am'], ['Wild Mountain Thyme', 'D'], ['Scarborough Fair', 'Em']].map(([t, k], i) => (
          <li key={t} className="flex justify-between gap-3"><span className="truncate">{i + 1}. {t}</span><span className="text-[#fff]/50">{k}</span></li>
        ))}
      </ol>
    ),
  },
  {
    color: '#a3e635', label: 'Balances', className: 'left-[2%] top-[42%] hidden sm:block',
    body: <><p className="font-semibold">Van hire ₹3,000</p><p className="text-[#fff]/55">Paid back to Dev ✓</p></>,
  },
  {
    color: '#7dd3a0', label: 'Task', className: 'bottom-[6%] right-[0%] sm:right-[3%]',
    body: <><p className="font-semibold">Invoice the venue</p><p className="text-[#fff]/55">Aria · due Monday</p></>,
  },
  {
    color: '#f472b6', label: 'Merch', className: 'right-[2%] top-[44%] hidden sm:block',
    body: <><p className="font-semibold">Kit packed for Saturday</p><p className="text-[#fff]/55">Strings and a 9V on the list</p></>,
  },
]

export function Sorted({ on }: { on: boolean }) {
  return (
    <div className="pointer-events-none absolute inset-0" data-on={on} aria-hidden={!on}>
      {CARDS.map((c, i) => (
        <div
          key={c.label}
          className={cn('lp-sorted absolute w-[150px] rounded-2xl text-left bg-[#161616]/95 p-2.5 text-[11px] leading-snug text-[#f2f2f2] shadow-[0_0_0_1px_rgba(255,255,255,.08),0_20px_40px_-16px_rgba(0,0,0,.9)] sm:w-[196px] sm:p-3 sm:text-[12px]', c.className)}
          style={{ ['--i' as string]: i }}
        >
          <p className="mb-1 flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.16em] text-[#fff]/50">
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: c.color }} />{c.label}
          </p>
          {c.body}
        </div>
      ))}
    </div>
  )
}

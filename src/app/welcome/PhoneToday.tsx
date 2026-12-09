// The phone in the hero: Riggly's Today screen for a made-up band. Server-safe.

import { cn } from '@/lib/utils'

const label = 'text-[10px] font-bold uppercase tracking-[0.16em] text-[#fff]/45'
const tile = 'rounded-xl bg-[#fff]/[.04] shadow-[0_0_0_1px_rgba(255,255,255,.05)]'

export function PhoneToday({ className }: { className?: string }) {
  return (
    <div className={cn('w-[236px] shrink-0 rounded-[2.2rem] bg-[#0f0f0f] p-2.5 shadow-[0_0_0_1px_rgba(255,255,255,.08),0_30px_60px_-20px_rgba(0,0,0,.9)]', className)}>
      <div className="mx-auto mb-2 h-1.5 w-14 rounded-full bg-[#fff]/10" aria-hidden />
      <div className="space-y-2 rounded-[1.6rem] bg-[#141414] p-3.5 text-left tabular-nums">
        <div className="flex items-center justify-between">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#fff]/45">Today</p>
          <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-[9px] font-bold text-[#0b0b0b]">The Night Owls</span>
        </div>
        <div className={cn(tile, 'p-3')}>
          <p className={label}>Next show · Sat</p>
          <p className="mt-1 font-display text-base font-bold tracking-[-0.01em]">The Blue Room</p>
          <p className="text-[11px] text-[#fff]/60">Soundcheck 6:00 pm</p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className={cn(tile, 'p-2.5')}>
            <p className="text-[9px] font-bold uppercase tracking-wider text-[#fff]/45">Setlist</p>
            <p className="mt-0.5 text-sm font-bold">14 songs</p>
            <p className="text-[10px] text-[#fff]/60">62 min</p>
          </div>
          <div className={cn(tile, 'p-2.5')}>
            <p className="text-[9px] font-bold uppercase tracking-wider text-[#fff]/45">You’re owed</p>
            <p className="mt-0.5 text-sm font-bold text-[var(--accent)]">₹4,200</p>
            <p className="text-[10px] text-[#fff]/60">from 2 shows</p>
          </div>
        </div>
        <div className={cn(tile, 'flex items-center justify-between px-3 py-2')}>
          <span className="text-[11px] font-semibold text-[#fff]/80">Merch</span>
          <span className="text-[11px] text-[#fff]/60">14 tees left</span>
        </div>
        <div className="flex h-9 items-center justify-center rounded-xl bg-[var(--accent)] text-[11px] font-extrabold text-[#0b0b0b]">Open Stage mode</div>
      </div>
    </div>
  )
}

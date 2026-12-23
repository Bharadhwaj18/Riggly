'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useTransition } from 'react'
import { Button } from '@/components/ui/Button'
import { HISTORY_PAGE } from '@/lib/finance/ledger'

/** Under a long list of entries: how many of them are on screen, and the button that brings the next ones. */
export function ShowMore({ shown, count }: { shown: number; count: number }) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [loading, start] = useTransition()
  if (shown >= count) return null

  const more = () => {
    const next = new URLSearchParams(params)
    next.set('show', String(shown + HISTORY_PAGE))
    start(() => router.replace(`${pathname}?${next}`, { scroll: false }))
  }
  return (
    <div className="flex flex-col items-center gap-2 py-4">
      <p className="text-xs text-gray-500">Showing {shown.toLocaleString('en-IN')} of {count.toLocaleString('en-IN')}</p>
      <Button variant="secondary" onClick={more} loading={loading}>Show {Math.min(HISTORY_PAGE, count - shown)} more</Button>
    </div>
  )
}

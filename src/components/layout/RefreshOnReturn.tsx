'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

const AWAY_MS = 60_000

/**
 * Brings a page up to date when you come back to it after a minute or more in another tab or app, so it doesn't
 * keep offering things a bandmate has already done. Skipped while a dialog is open, so nothing typed is lost.
 */
export function RefreshOnReturn() {
  const router = useRouter()
  useEffect(() => {
    let leftAt: number | null = null
    const onChange = () => {
      if (document.visibilityState === 'hidden') { leftAt = Date.now(); return }
      const away = leftAt === null ? 0 : Date.now() - leftAt
      leftAt = null
      if (away < AWAY_MS || !navigator.onLine || document.querySelector('[role="dialog"]')) return
      router.refresh()
    }
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [router])
  return null
}

'use client'

import { useState, type ReactNode } from 'react'
import { openDemo } from '@/actions/demo'
import { guestStartProblem, SIGN_UP_PATH } from '@/lib/guest'

/**
 * Opens the demo band without an account: signs the visitor in as a guest, makes their own copy, and goes to it.
 * Only on a tap, never by itself, so search engines and link previews don't create demos. Someone already signed in
 * just gets their own demo band.
 */
export function TryDemoButton({ className, wrapClassName, children }: { className?: string; wrapClassName?: string; children: ReactNode }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const go = async () => {
    setBusy(true)
    setError(null)
    try {
      // Loaded on the tap: the front page itself doesn't need it.
      const { createClient } = await import('@/lib/supabase/client')
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        const { error: failed } = await supabase.auth.signInAnonymously()
        if (failed) {
          const problem = guestStartProblem(failed)
          if ('signUp' in problem) { window.location.assign(SIGN_UP_PATH); return }
          setError(problem.message)
          setBusy(false)
          return
        }
      }
      const res = await openDemo()
      if (res.error) { setError(res.error); setBusy(false); return }
      window.location.assign('/')
    } catch {
      setError('Couldn’t open the demo. Check your internet and try again.')
      setBusy(false)
    }
  }

  return (
    <span className={wrapClassName}>
      <button type="button" onClick={() => void go()} disabled={busy} className={className}>{busy ? 'Setting up your demo…' : children}</button>
      {error && <span role="alert" className="mt-2 block max-w-[34ch] text-[15px] font-semibold leading-snug">{error}</span>}
    </span>
  )
}

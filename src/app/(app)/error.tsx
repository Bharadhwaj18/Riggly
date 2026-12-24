'use client'

import { useRouter } from 'next/navigation'
import { CloudOff, RefreshCw, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { isNetworkError } from '@/lib/offline'
import { isUpdatedError } from '@/lib/app-updated'

/**
 * When something on a page fails. Most often that's a change made with no internet: then it says so and offers
 * to go back to the page, which still works from the saved copy. A page left open while Riggly was updated gets a
 * Reload button, since trying again on the old page would only fail again.
 */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter()
  const updated = isUpdatedError(error)
  const offline = !updated && (isNetworkError(error) || (typeof navigator !== 'undefined' && !navigator.onLine))
  const Icon = updated ? RefreshCw : offline ? CloudOff : TriangleAlert
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center">
      <Icon className="h-8 w-8 text-gray-400" />
      <h1 className="text-xl font-bold text-gray-900">{updated ? 'Riggly was updated' : offline ? 'You’re offline' : 'Something went wrong'}</h1>
      <p className="text-sm text-gray-500">
        {updated
          ? 'This page was open from before the update, so that last tap wasn’t saved. Reload to see the latest, then try again if it’s still needed.'
          : offline
          ? 'That needed the internet, so nothing was changed. Pages you’ve opened before still work; try the change again once you’re back online.'
          : 'This page hit a problem. Try again, and if it keeps happening, let the band admin know.'}
      </p>
      <div className="mt-2 flex gap-2">
        {updated ? <Button onClick={() => location.reload()}>Reload</Button> : <>
          <Button variant="secondary" onClick={() => router.back()}>Go back</Button>
          <Button onClick={() => reset()}>Try again</Button>
        </>}
      </div>
    </div>
  )
}

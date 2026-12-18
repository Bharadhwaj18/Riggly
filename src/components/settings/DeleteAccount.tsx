'use client'

import { useEffect, useState, useTransition } from 'react'
import { Trash2 } from 'lucide-react'
import { accountDeletionCheck, deleteAccount } from '@/actions/account'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'

type Check = Awaited<ReturnType<typeof accountDeletionCheck>>

/** Delete your own account. Explains what goes and what stays, and blocks while you still own a shared band. */
export function DeleteAccount() {
  const [check, setCheck] = useState<Check | null>(null)
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  useEffect(() => { void accountDeletionCheck().then(setCheck) }, [])

  const blocked = !!check?.blockers?.length
  const go = (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    startTransition(async () => {
      const res = await deleteAccount(confirm)
      if (res.error) { setError(res.error); return }
      await createClient().auth.signOut()
      window.location.href = '/welcome?deleted=1'
    })
  }

  return (
    <section id="delete" className="max-w-xl space-y-4 rounded-2xl border border-red-200 bg-white p-5 shadow-sm">
      <div className="flex items-center gap-2">
        <Trash2 className="h-5 w-5 text-red-600" />
        <h2 className="text-lg font-bold text-gray-900">Delete your account</h2>
      </div>
      <div className="space-y-2 text-sm leading-relaxed text-gray-700">
        <p>This can’t be undone. Your name, photo, email and sign-in are erased, and you’re signed out everywhere.</p>
        {check?.removes?.length ? <p><strong>Deleted with everything in them:</strong> {check.removes.join(', ')} (only you are in {check.removes.length === 1 ? 'it' : 'them'}).</p> : null}
        {check?.leaves?.length ? <p><strong>You leave:</strong> {check.leaves.join(', ')}. What you added there, like money entries, shows and notes, stays for the band and shows as “Deleted member”.</p> : null}
      </div>
      {blocked ? (
        <p className="rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-900">
          You founded {check!.blockers!.map(b => b.name).join(', ')}. Hand {check!.blockers!.length === 1 ? 'it' : 'them'} over to someone else in Settings → Members first, or delete {check!.blockers!.length === 1 ? 'the band' : 'those bands'}. Then you can delete your account.
        </p>
      ) : (
        <form onSubmit={go} className="space-y-3">
          <label htmlFor="confirm-delete" className="block text-sm font-bold text-gray-800">Type DELETE to confirm</label>
          <Input id="confirm-delete" value={confirm} onChange={e => setConfirm(e.target.value)} autoComplete="off" className="min-h-12 text-base" />
          {error ? <p className="text-sm font-semibold text-red-600">{error}</p> : null}
          <Button type="submit" variant="danger" disabled={pending || confirm.trim().toUpperCase() !== 'DELETE' || !check}>
            {pending ? 'Deleting…' : 'Delete my account'}
          </Button>
        </form>
      )}
    </section>
  )
}

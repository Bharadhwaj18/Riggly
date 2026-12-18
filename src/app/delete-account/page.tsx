import type { Metadata } from 'next'
import Link from 'next/link'
import { Wordmark } from '@/components/ui/Wordmark'
import { APP_NAME } from '@/lib/brand'

export const metadata: Metadata = { title: `Delete your account · ${APP_NAME}` }

const STEPS = [
  'Sign in to the app or the website.',
  'Open Settings, then Sign-in, and scroll to “Delete your account”.',
  'Type DELETE and confirm. It happens straight away.',
]

/** Public: how to delete your account and what happens to your data. The app stores link here. */
export default function DeleteAccountPage() {
  return (
    <div className="dark min-h-screen bg-[#0b0b0b] text-[#f2f2f2]">
      <div className="mx-auto max-w-2xl px-5 pb-16">
        <header className="flex items-center justify-between py-5">
          <Link href="/welcome" aria-label={`${APP_NAME} home`}><Wordmark className="text-xl" /></Link>
          <Link href="/settings/sign-in#delete" className="rounded-lg px-3 py-2 text-sm font-semibold text-[#d4d4d4] hover:text-white">Sign in</Link>
        </header>
        <h1 className="mt-6 text-3xl font-extrabold">Delete your {APP_NAME} account</h1>
        <p className="mt-3 text-[#a3a3a3]">You can delete your account yourself, from the phone app or this website.</p>
        <section className="mt-8">
          <h2 className="text-lg font-bold text-[#7dd3a0]">How</h2>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-[15px] leading-relaxed text-[#d4d4d4]">{STEPS.map(s => <li key={s}>{s}</li>)}</ol>
          <Link href="/settings/sign-in#delete" className="mt-4 inline-block rounded-xl bg-[#7dd3a0] px-4 py-2.5 text-sm font-bold text-black">Sign in and delete</Link>
        </section>
        <section className="mt-8">
          <h2 className="text-lg font-bold text-[#7dd3a0]">What is deleted</h2>
          <p className="mt-2 text-[15px] leading-relaxed text-[#d4d4d4]">Your name, photo, email address and sign-in, your devices and notifications, your availability, and every workspace that only you are in, with everything in it.</p>
        </section>
        <section className="mt-8">
          <h2 className="text-lg font-bold text-[#7dd3a0]">What stays</h2>
          <p className="mt-2 text-[15px] leading-relaxed text-[#d4d4d4]">In bands you share with other people, what you added, such as money entries, shows, notes and recordings, stays so the band’s records still add up. It no longer shows your name: it shows “Deleted member”.</p>
          <p className="mt-2 text-[15px] leading-relaxed text-[#d4d4d4]">If you founded a band that still has other members, hand it over to someone else first, or delete the band.</p>
        </section>
      </div>
    </div>
  )
}

import type { Metadata } from 'next'
import Link from 'next/link'
import {
  ArrowDownUp, CalendarDays, CheckSquare, ChevronDown, ClipboardPaste, Guitar, IndianRupee, ListMusic, Mic2,
  Music2, Presentation, Shirt, Smartphone, Users, WifiOff,
} from 'lucide-react'
import { Wordmark } from '@/components/ui/Wordmark'
import { APP_NAME, APP_TAGLINE, CONTACT_EMAIL } from '@/lib/brand'
import { AppPreviews } from './AppPreviews'

export const metadata: Metadata = { title: `${APP_NAME}: ${APP_TAGLINE}` }

const STAGE = [
  { icon: WifiOff, title: 'Works with no signal', text: 'Save the setlist before you leave. At the venue every song, chord chart and Stage mode opens offline.' },
  { icon: Presentation, title: 'Stage mode turns pages', text: 'Big text, sections as cards, a whole screen at a time. Tap, swipe or step on a page-turner pedal.' },
  { icon: ClipboardPaste, title: 'Paste any chord sheet', text: 'Copy a chart from a chords site or your notes. The spacing stays and the sections are picked up.' },
  { icon: ArrowDownUp, title: 'Change key in a tap', text: 'Transpose for the singer on the night, and make the text as big as you need.' },
]

const FEATURES = [
  { icon: ListMusic, title: 'Setlists', text: 'Build the set for every show, reorder in seconds and print or share it.' },
  { icon: IndianRupee, title: 'Finance', text: 'Gig fees, costs, budgets and fair splits, so everyone knows who is owed what.' },
  { icon: Music2, title: 'Songs & chords', text: 'Lyrics and chord charts for the whole catalogue, transposed when you need it.' },
  { icon: CalendarDays, title: 'Shows & calendar', text: 'Every gig, rehearsal and deadline in one band calendar.' },
  { icon: CheckSquare, title: 'Tasks', text: 'Who is bringing the cables, booking the van and posting the reel.' },
  { icon: Shirt, title: 'Merch', text: 'Stock, show-night sales and online orders, kept in step.' },
]

const FOR = [
  { icon: Users, title: 'Bands', text: 'Everyone works from the same set, the same charts and the same numbers.' },
  { icon: Mic2, title: 'Solo artists', text: 'Your songs, sets and gigs in your pocket, ready at the venue.' },
  { icon: Guitar, title: 'Session players', text: 'Keep the charts for every act you play with, each in its own space.' },
]

const FAQ: { q: string; a: React.ReactNode }[] = [
  { q: `Is ${APP_NAME} free?`, a: `Yes, ${APP_NAME} is free while it’s in early access.` },
  {
    q: 'Does it work without internet?',
    a: 'Yes, for the gig. Tap “Save offline” on a setlist and its songs, chords and Stage mode open with no signal. Changes wait until you’re back online.',
  },
  {
    q: 'Can the whole band use it?',
    a: 'Yes. Invite your bandmates with a link. Everyone sees the same setlists and songs, and each person’s role decides what else they can see, like the money.',
  },
  {
    q: 'Do I need to download an app?',
    a: `No. ${APP_NAME} runs in the browser on a phone, tablet or laptop. Add it to your home screen and it opens like an app.`,
  },
  {
    q: 'Can I bring the chord charts I already have?',
    a: 'Yes. Paste them in from a chords site or a document and the sections are picked up, or import a PDF.',
  },
  {
    q: 'Who can see our band’s data?',
    a: (
      <>
        Only the people in your band’s workspace.{' '}
        <Link href="/privacy" className="font-semibold text-[#7dd3a0] underline underline-offset-2">Read exactly what’s stored and who can reach it</Link>.
      </>
    ),
  },
]

const cta = 'rounded-xl bg-[#7dd3a0] px-6 py-3 text-sm font-bold text-[#0b0b0b] hover:bg-[#93ddb1]'
const ghost = 'rounded-xl border border-[#264232] px-6 py-3 text-sm font-bold hover:bg-[#121a15]'
const card = 'rounded-2xl border border-[#1f1f1f] bg-[#121212] p-5'

function SectionTitle({ kicker, title, text }: { kicker: string; title: string; text?: string }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <p className="text-xs font-bold uppercase tracking-[0.3em] text-[#7dd3a0]">{kicker}</p>
      <h2 className="mt-3 font-display text-3xl font-bold sm:text-4xl">{title}</h2>
      {text && <p className="mt-3 text-[#a3a3a3]">{text}</p>}
    </div>
  )
}

/** The public front page: what signed-out visitors (a shared link, LinkedIn) see before signing in. Always dark. */
export default function WelcomePage() {
  return (
    <div className="dark min-h-screen overflow-x-hidden bg-[#0b0b0b] text-[#f2f2f2]">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_30%_20%,#0f1813_0%,transparent_60%)]" />
      <div className="relative mx-auto flex max-w-5xl flex-col px-5 pb-16">
        <header className="flex items-center justify-between py-5">
          <Wordmark className="text-xl" />
          <nav className="flex items-center gap-1">
            <a href="#faq" className="hidden rounded-lg px-3 py-2 text-sm font-semibold text-[#a3a3a3] hover:text-white sm:block">FAQ</a>
            <Link href="/login" className="rounded-lg px-3 py-2 text-sm font-semibold text-[#d4d4d4] hover:text-white">Sign in</Link>
          </nav>
        </header>

        {/* Hero */}
        <section className="flex flex-col items-center pt-10 text-center sm:pt-16">
          <h1><Wordmark spotlight className="text-6xl sm:text-7xl" /></h1>
          <p className="mt-6 text-sm font-bold uppercase tracking-[0.35em] sm:text-base">{APP_TAGLINE}</p>
          <span className="mt-4 h-1 w-16 rounded-full bg-[#7dd3a0]" />
          <p className="mt-6 max-w-xl text-base text-[#a3a3a3] sm:text-lg">
            The band app for everything around the music: the set, the songs, the shows, the money and the merch, shared with the whole band.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/login?mode=signup" className={cta}>Create an account</Link>
            <Link href="/login" className={ghost}>Sign in</Link>
          </div>
          <p className="mt-4 text-xs font-semibold text-[#737373]">Free while in early access</p>
        </section>

        {/* What it looks like */}
        <section className="mt-20" aria-label={`What ${APP_NAME} looks like`}>
          <AppPreviews />
        </section>

        {/* On stage */}
        <section className="mt-20">
          <SectionTitle kicker="On stage" title="Made for the gig, not just the rehearsal room" text="The moment it matters is on stage, with bad signal and no time. That’s what it’s built around." />
          <div className="mt-10 grid gap-4 sm:grid-cols-2">
            {STAGE.map(({ icon: Icon, title, text }) => (
              <div key={title} className="flex gap-4 rounded-2xl border border-[#264232] bg-[#0f1813] p-5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#7dd3a0]/10">
                  <Icon className="h-5 w-5 text-[#7dd3a0]" />
                </span>
                <div>
                  <h3 className="font-bold">{title}</h3>
                  <p className="mt-1 text-sm text-[#a3a3a3]">{text}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Everything else */}
        <section className="mt-20">
          <SectionTitle kicker="Off stage" title="And everything around the music" />
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <div key={title} className={card}>
                <Icon className="h-5 w-5 text-[#7dd3a0]" />
                <h3 className="mt-3 font-bold">{title}</h3>
                <p className="mt-1 text-sm text-[#a3a3a3]">{text}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 flex items-center gap-3 rounded-2xl border border-[#264232] bg-[#0f1813] p-5">
            <Smartphone className="h-5 w-5 shrink-0 text-[#7dd3a0]" />
            <p className="text-sm text-[#d4d4d4]">Add {APP_NAME} to your home screen and it opens like an app, with your setlists and chords ready at the venue.</p>
          </div>
        </section>

        {/* Story and who it's for */}
        <section className="mt-20">
          <SectionTitle
            kicker="Why it exists"
            title="Built by musicians who gig"
            text={`${APP_NAME} started as the tool a gigging band built to run its own shows: the set, the charts, the money and the merch in one place. Now it’s open to every band.`}
          />
          <div className="mt-10 grid gap-4 sm:grid-cols-3">
            {FOR.map(({ icon: Icon, title, text }) => (
              <div key={title} className={card}>
                <Icon className="h-5 w-5 text-[#7dd3a0]" />
                <h3 className="mt-3 font-bold">{title}</h3>
                <p className="mt-1 text-sm text-[#a3a3a3]">{text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="mt-20 scroll-mt-6">
          <SectionTitle kicker="Questions" title="Good to know" />
          <div className="mx-auto mt-10 max-w-2xl space-y-3">
            {FAQ.map(({ q, a }) => (
              <details key={q} className="group rounded-2xl border border-[#1f1f1f] bg-[#121212] px-5 py-4 open:border-[#264232]">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-bold [&::-webkit-details-marker]:hidden">
                  {q}
                  <ChevronDown className="h-4 w-4 shrink-0 text-[#737373] transition-transform group-open:rotate-180" />
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-[#a3a3a3]">{a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Last call */}
        <section className="mt-20 flex flex-col items-center rounded-3xl border border-[#264232] bg-[#0f1813] px-6 py-12 text-center">
          <h2 className="font-display text-3xl font-bold">Get the band on one page</h2>
          <p className="mt-3 max-w-md text-[#a3a3a3]">Set up your band in a couple of minutes and invite everyone with a link.</p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link href="/login?mode=signup" className={cta}>Create an account</Link>
            <Link href="/login" className={ghost}>Sign in</Link>
          </div>
        </section>

        <footer className="mt-16 text-center text-xs text-[#737373]">
          {APP_NAME} · {APP_TAGLINE} · <Link href="/privacy" className="underline hover:text-[#d4d4d4]">Privacy and security</Link>
          {CONTACT_EMAIL && <> · <a href={`mailto:${CONTACT_EMAIL}`} className="underline hover:text-[#d4d4d4]">Contact</a></>}
        </footer>
      </div>
    </div>
  )
}

import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { APP_NAME } from '@/lib/brand'
import { TryDemoButton } from '@/components/demo/TryDemoButton'
import { Carousel } from '../welcome/Carousel'
import { PEDALS, SITE_CSS, SiteFooter, SiteHeader } from '../welcome/site'
import { SCREENS } from './screens'

export const metadata: Metadata = {
  title: `Tutorials · ${APP_NAME}`,
  description: `Step-by-step guides to ${APP_NAME}: setlists, songs and chord charts, the band calendar, money and splits, merch, and workspaces.`,
}

// One chapter per part of the app, with the same ids as the front page so "Learn more" lands on the right
// chapter, plus Getting started. Each chapter: what it's for, a carousel of drawn app screens, guides that use
// the app's own button names, and tips.

interface Guide { title: string; steps: ReactNode[] }
interface Chapter { id: string; name: string; color: string; lead: string; body: string[]; guides: Guide[]; tips: string[] }

const pedal = (id: string) => PEDALS.find(p => p.id === id)!
const b = (s: string) => <strong className="font-semibold text-[#fff]">{s}</strong>

const CHAPTERS: Chapter[] = [
  {
    id: 'start', name: 'Getting started', color: '#e5e5e5',
    lead: 'New accounts start in a demo band full of sample songs, shows and money.',
    body: [
      `Changes in the demo band don’t affect anyone, so it’s the place to try things before your own band is set up. ${APP_NAME} runs in the browser on a phone, tablet or laptop; there’s no app store download.`,
      'When you’re ready, make a workspace for your band and send the invite link to everyone in it.',
    ],
    guides: [
      {
        title: 'Set up your band',
        steps: [
          <>Tap {b(`Get ${APP_NAME}`)} and create your account.</>,
          <>Look around the demo band. {b('Settings → Help & tours')} has a guided tour for each part of the app.</>,
          <>Tap {b('Create your own workspace')} on the demo band’s banner, or open the workspace switcher and choose {b('Create a workspace')}.</>,
          <>Fill in {b('Workspace name')}, pick {b('What is it for?')} and a {b('Colour')}, leave {b('Create an invite link now')} on, and tap {b('Create workspace')}.</>,
        ],
      },
      {
        title: 'Invite the band',
        steps: [
          <>Tap {b('Invite people')} in the sidebar, or the invite button at the top on a phone.</>,
          <>Choose {b('Member')} for bandmates or {b('Guest')} for someone who only needs one show or setlist, then send the link.</>,
          <>Anyone who opens the link within 7 days joins with that role. You can make a new link at any time.</>,
          <>To change what someone can see, open {b('Settings → Members')} and pick {b('Admin')}, {b('Member')} or {b('Guest')}.</>,
        ],
      },
      {
        title: 'Add it to your home screen',
        steps: [
          <>Open {APP_NAME} in your phone’s browser and sign in.</>,
          <>On iPhone, tap Share and then {b('Add to Home Screen')}. On Android, open the browser menu and choose {b('Add to Home screen')} or {b('Install app')}.</>,
        ],
      },
    ],
    tips: ['On a phone, the + button adds a show, setlist or song from any page.'],
  },
  {
    id: 'setlists', name: 'Setlists', color: pedal('setlists').color,
    lead: 'A setlist is a running order of songs from your library, split into sections.',
    body: [
      'Make one for a show and it takes the show’s date and venue, or start a blank one for a rehearsal. The estimated time updates whenever you add, remove or move a song.',
      'At the venue, Stage mode shows one song at a time with its chords in large type. If you saved the setlist offline beforehand, it opens with no signal.',
    ],
    guides: [
      {
        title: 'Build a setlist',
        steps: [
          <>Open {b('Setlists')} and tap {b('New setlist')}.</>,
          <>Pick an upcoming show, or start blank and give the setlist a name.</>,
          <>Tap {b('Add Songs to Setlist')} and search your library. {b('Suggested songs')} lists some you might want.</>,
          <>Group the songs into sections such as Entry and Main Set, and drag the handles to reorder them. {b('Estimated time')} changes as you go.</>,
        ],
      },
      {
        title: 'Get it ready for the gig',
        steps: [
          <>While you still have signal, open the setlist and tap {b('Save offline')}. The button changes to {b('Saved offline')}.</>,
          <>Tap {b('Print')} if you want a paper copy for the floor.</>,
          <>On stage, tap {b('Stage mode')} and move with {b('Next song')} and {b('Previous song')}, or with a page-turner pedal.</>,
        ],
      },
    ],
    tips: [pedal('setlists').tip, 'Everyone in the band sees the same setlist, so a change one person makes reaches the rest.'],
  },
  {
    id: 'songs', name: 'Songs', color: pedal('songs').color,
    lead: 'Each song stores its key, tempo, tags and a chord chart with the chords above the words.',
    body: [
      'Band notes sit under the chart for the things people forget: the capo, who starts, how it ends. Tags such as the language or the style make songs easier to find later.',
      'You can paste a chord sheet from a website or a document, and headings like Verse and Chorus become separate sections. A PDF can be imported too. Transposing moves every chord in the chart at once.',
    ],
    guides: [
      {
        title: 'Add a song with its chart',
        steps: [
          <>Open {b('Songs')} and tap {b('Add a song')}.</>,
          <>Fill in {b('Song name')}, {b('Artist')}, the key and the tempo, and add {b('Tags')}.</>,
          <>Paste a chord sheet under {b('Chord chart')}, or tap {b('Import from PDF')}.</>,
          <>Add {b('Band notes')} if there’s anything to remember, then save.</>,
        ],
      },
      {
        title: 'Tidy up a pasted chart',
        steps: [
          <>Edit the song. Select a line and press {b('⌘⇧K')} (Ctrl+Shift+K on Windows) to mark it as chords. Hold ⌘ to select several lines first.</>,
          <>Drag a section by its handle to move it, or duplicate it.</>,
          <>If you add a Chorus 2 when a Chorus already exists, {APP_NAME} offers to copy the first one in.</>,
        ],
      },
      {
        title: 'Change the key',
        steps: [<>Open the song and tap {b('+')} or {b('−')} next to Transpose. Each tap moves every chord one semitone.</>],
      },
    ],
    tips: [pedal('songs').tip, 'If a song was added twice, the duplicates review on the Songs page can merge the copies.'],
  },
  {
    id: 'calendar', name: 'Calendar', color: pedal('calendar').color,
    lead: 'Shows, events, task due dates and who’s away, on one calendar the band shares.',
    body: [
      'The chips along the top hide or show each kind of entry, and each device remembers your choice. Tap a day to see what’s on and to add to it.',
      'If you mark yourself unavailable, it appears on everyone’s calendar, which makes a clash obvious before a gig is confirmed for that date.',
    ],
    guides: [
      {
        title: 'Add a rehearsal',
        steps: [
          <>Open {b('Calendar')}, tap the day, and choose {b('Event')} under {b('Add to calendar')}.</>,
          <>Type “Rehearsal” in {b('What is it?')}, check the dates, add {b('Notes')} if you need them, and tap {b('Add event')}.</>,
        ],
      },
      {
        title: 'Tell the band you’re away',
        steps: [
          <>Tap a day you can’t make and choose {b('Unavailable')}.</>,
          <>Set {b('From')} and {b('Until')}, and add a {b('Reason')} if you want to.</>,
          <>You’ll appear under {b('Who’s unavailable')} on those days.</>,
        ],
      },
    ],
    tips: [pedal('calendar').tip, 'Swipe sideways, or use the arrows, to change month.'],
  },
  {
    id: 'finances', name: 'Finances', color: pedal('finances').color,
    lead: 'Fees, advances and expenses go in as money in or money out, each tied to a person and, if you like, a show.',
    body: [
      'Balances are added up from those entries, so they’re current as soon as something is saved. History lists every entry, Reports cover any period you choose, and Recurring handles regular payments.',
      'After a show, Split takes the costs off what came in and divides the rest in equal shares. You can keep part of it back for the band fund, and mark each person as paid when they’ve had their money.',
    ],
    guides: [
      {
        title: 'Log money in or out',
        steps: [
          <>Open {b('Finance')} and tap {b('Add entry')}.</>,
          <>Under {b('What kind?')} choose {b('Money in')} or {b('Money out')}, then fill in {b('How much?')}.</>,
          <>Pick who got the money or who paid, say what it was for, choose the show if there is one, and tap {b('Save entry')}.</>,
        ],
      },
      {
        title: 'Split a show’s money',
        steps: [
          <>Once the fee and the costs for a show are logged, open {b('Split')}.</>,
          <>Check the totals, then choose {b('How show money is shared')}, for example {b('Equal share')}.</>,
          <>Set the amount for the band fund. Each person’s share is worked out from what’s left.</>,
          <>Tap {b('Mark paid')} as you pay people.</>,
        ],
      },
    ],
    tips: [pedal('finances').tip, 'What each person can see here depends on their role.'],
  },
  {
    id: 'merch', name: 'Merch', color: pedal('merch').color,
    lead: 'Stock is kept by item and size, and sales at a show are made from a phone.',
    body: [
      'Before a show you pack a kit: the items going in the box. At the venue, whoever runs the stall opens the kit and taps Sell for each sale.',
      `After the show they close the kit and hand in the money. ${APP_NAME} compares the sales with the cash, and once an admin approves it the takings join the show’s money in Finance. Orders from your website arrive in Merch too.`,
    ],
    guides: [
      {
        title: 'Sell at a show',
        steps: [
          <>Open {b('Merch')}, tap {b('Pack a kit')}, choose the show and count what’s going in the box.</>,
          <>At the venue, tap {b('Open the stall')} and tap {b('Sell')} on each item as it goes.</>,
          <>When you pack up, tap {b('Close kit')}.</>,
        ],
      },
      {
        title: 'Hand in the takings',
        steps: [
          <>Under {b('Handing in')}, check what the stall recorded.</>,
          <>Enter the {b('Money handed in')} and who has it. Add photos of any UPI payments.</>,
          <>An admin taps {b('Approve into Finance')}.</>,
        ],
      },
      {
        title: 'Ship an online order',
        steps: [<>Open the order, add the tracking number and tap {b('Mark shipped')}.</>],
      },
    ],
    tips: [pedal('merch').tip, 'For sales away from a show, use Sell outside a show so the stock count stays right.'],
  },
  {
    id: 'workspaces', name: 'Workspaces', color: pedal('workspaces').color,
    lead: 'A workspace is one band or project, with its own songs, shows, money and members.',
    body: [
      'If you play in three bands you’ll have three workspaces, plus a Personal space nobody else can see. Switching between them changes everything in the app to that band’s data.',
      'People join a workspace through an invite link. Their role (Admin, Member or Guest) decides what they can see and change.',
    ],
    guides: [
      {
        title: 'Switch between bands',
        steps: [<>Tap the workspace name at the top to open the switcher, or press {b('⌘K')} (Ctrl+K) on a laptop, and pick the band.</>],
      },
      {
        title: 'Start another band',
        steps: [
          <>Open the workspace switcher and choose {b('Create a workspace')}.</>,
          <>Give it a name and a colour, then invite its members with a link.</>,
        ],
      },
    ],
    tips: [pedal('workspaces').tip],
  },
]

export default function TutorialsPage() {
  return (
    <div className="lp dark min-h-screen overflow-x-clip bg-[#0b0b0b] text-[#f2f2f2]" style={{ ['--accent' as string]: '#7dd3a0' }}>
      <style>{SITE_CSS}</style>
      <SiteHeader current="tutorials" />

      <main className="relative mx-auto max-w-6xl px-4 pb-16 sm:px-5">
        <section className="pb-12 pt-14 sm:pt-20">
          <h1 className="font-display text-[2.75rem] font-bold leading-[1] tracking-[-0.03em] sm:text-6xl">{APP_NAME} tutorials</h1>
          <p className="mt-5 max-w-[36rem] text-[17px] leading-relaxed text-[#fff]/60">
            Guides for each part of the app. Button names in bold are the ones you’ll see in {APP_NAME}; the screens show sample data.
          </p>
          <nav aria-label="Chapters" className="mt-9 flex flex-wrap gap-2">
            {CHAPTERS.map(c => (
              <a key={c.id} href={`#${c.id}`} className="lp-press lp-hover-soft flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold text-[#fff]/80 shadow-[inset_0_0_0_1px_rgba(255,255,255,.12)]">
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: c.color }} aria-hidden />{c.name}
              </a>
            ))}
          </nav>
        </section>

        {CHAPTERS.map(c => (
          <section key={c.id} id={c.id} className="scroll-mt-20 border-t border-[#fff]/[.07] py-14 sm:py-20" aria-labelledby={`${c.id}-title`}>
            <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16">
              <div>
                <h2 id={`${c.id}-title`} className="flex items-center gap-3 font-display text-4xl font-bold leading-[1.02] tracking-[-0.025em] sm:text-5xl">
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: c.color }} aria-hidden />{c.name}
                </h2>
                <p className="mt-5 text-xl font-semibold leading-snug tracking-[-0.01em] text-[#fff]/90">{c.lead}</p>
                {c.body.map(p => <p key={p.slice(0, 24)} className="mt-3 max-w-[62ch] text-[15px] leading-relaxed text-[#fff]/60">{p}</p>)}
                <ul className="mt-6 space-y-2">
                  {c.tips.map(t => (
                    <li key={t} className="max-w-[62ch] border-l-2 pl-3 text-[14px] leading-relaxed text-[#fff]/70" style={{ borderColor: c.color }}>{t}</li>
                  ))}
                </ul>
                {c.id !== 'start' && (
                  <Link href={`/pedalboard#${c.id}`} className="lp-press lp-more mt-7 inline-flex items-center gap-1.5 text-sm font-bold" style={{ color: c.color }}>
                    See {c.name} on the pedalboard <ArrowRight className="lp-arrow h-4 w-4" aria-hidden />
                  </Link>
                )}
              </div>

              <Carousel slides={SCREENS[c.id]} scale={0.92} every={3600} className="mx-auto w-full max-w-[520px]" />
            </div>

            <div className="mt-12 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {c.guides.map(g => (
                <div key={g.title} className="rounded-3xl bg-[#fff]/[.03] p-5 shadow-[0_0_0_1px_rgba(255,255,255,.07)] sm:p-6">
                  <h3 className="text-lg font-bold tracking-[-0.01em]">{g.title}</h3>
                  <ol className="mt-4 space-y-3">
                    {g.steps.map((s, n) => (
                      <li key={n} className="flex gap-3 text-[14px] leading-relaxed text-[#fff]/70">
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold text-[#0b0b0b]" style={{ backgroundColor: c.color }}>{n + 1}</span>
                        <span>{s}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          </section>
        ))}

        <section className="border-t border-[#fff]/[.07] pt-16 text-center">
          <h2 className="font-display text-4xl font-bold tracking-[-0.03em] sm:text-5xl">Try it in the demo band</h2>
          <p className="mx-auto mt-4 max-w-md text-[#fff]/55">Your own copy, full of sample data. No account needed. {APP_NAME} is free while in early access.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <TryDemoButton className="lp-press lp-cta rounded-full bg-[var(--accent)] px-6 py-3 text-sm font-extrabold text-[#0b0b0b]">Try the demo band</TryDemoButton>
            <Link href="/login?mode=signup" className="lp-press lp-hover-soft rounded-full px-5 py-3 text-sm font-bold text-[#fff]/80 shadow-[inset_0_0_0_1px_rgba(255,255,255,.15)]">Get {APP_NAME}</Link>
            <Link href="/welcome" className="lp-press lp-hover-soft rounded-full px-5 py-3 text-sm font-bold text-[#fff]/80 shadow-[inset_0_0_0_1px_rgba(255,255,255,.15)]">Front page</Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}

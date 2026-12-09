import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { APP_NAME } from '@/lib/brand'
import { Floor, PEDALS, SITE_CSS, SiteFooter, SiteHeader } from '../welcome/site'
import { Tape } from '../welcome/rig'
import {
  CalendarScreen, DayScreen, FinanceScreen, HandInScreen, InviteScreen, KitScreen, NewWorkspaceScreen, SetlistScreen, SetlistsScreen,
  SongEditScreen, SongScreen, SongsScreen, SplitScreen, StageScreen, StallScreen, SwitcherScreen, TodayScreen,
} from './screens'

export const metadata: Metadata = {
  title: `Tutorials · ${APP_NAME}`,
  description: `How to use ${APP_NAME}: setlists, songs and chord charts, the band calendar, money and splits, merch, and workspaces, step by step.`,
}

// The tutorials page: the owner's manual for the rig. One chapter per pedal on the front page (same ids, so
// "Learn more" lands in the right place), plus Getting started. Each chapter: what it's for, drawn screens of
// the real app, step-by-step guides that use the app's own button names, and tips.

interface Guide { title: string; steps: ReactNode[] }
interface Chapter {
  id: string
  name: string
  color: string
  model: string
  lead: string
  body: string[]
  screens: { node: ReactNode; caption: string }[]
  guides: Guide[]
  tips: string[]
}

const pedal = (id: string) => PEDALS.find(p => p.id === id)!
const b = (s: string) => <strong className="font-semibold text-[#fff]">{s}</strong>

const CHAPTERS: Chapter[] = [
  {
    id: 'start', name: 'Getting started', color: '#e5e5e5', model: '00 · Power up',
    lead: 'Sign up, look around a demo band, then set up your own and bring the band in.',
    body: [
      `${APP_NAME} runs in the browser on any phone, tablet or laptop, so there’s nothing to download from a store. When you first sign up you land in a demo band full of sample songs, shows and money. Nothing you change there matters, so it’s the best place to try things.`,
      'When you’re ready, make a workspace for your band and invite everyone with a link. Every workspace keeps its own songs, shows, money and people.',
    ],
    screens: [
      { node: <TodayScreen />, caption: 'Today: your next show, its setlist, your tasks, and quick ways to add things.' },
      { node: <NewWorkspaceScreen />, caption: 'Creating a workspace takes a name, what it’s for, and a colour.' },
      { node: <InviteScreen />, caption: 'An invite link works for 7 days. Send it straight to WhatsApp.' },
    ],
    guides: [
      {
        title: 'Set up your band',
        steps: [
          <>Tap {b(`Get ${APP_NAME}`)} and create your account.</>,
          <>Look around the demo band. {b('Settings → Help & tours')} has a short guided tour of each part, pointing at the real buttons.</>,
          <>Tap {b('Create your own workspace')} on the demo band’s banner, or open the workspace switcher and choose {b('Create a workspace')}. Fill in {b('Workspace name')}, pick {b('What is it for?')} and a {b('Colour')}.</>,
          <>Leave {b('Create an invite link now')} switched on, then tap {b('Create workspace')}.</>,
        ],
      },
      {
        title: 'Invite the band',
        steps: [
          <>Go to {b('Settings → Invites')}.</>,
          <>Tap {b('Send a link on WhatsApp')}, or copy the link and send it however your band talks.</>,
          <>Anyone who opens it joins as a member. The link works for 7 days, and you can make more later.</>,
          <>To change what someone can do, open {b('Settings → Members')} and pick their role: {b('Owner')}, {b('Admin')} or {b('Member')}.</>,
        ],
      },
      {
        title: 'Put it on your home screen',
        steps: [
          <>Open {APP_NAME} in your phone’s browser and sign in.</>,
          <>On iPhone, tap Share, then {b('Add to Home Screen')}. On Android, open the browser menu and choose {b('Add to Home screen')} or {b('Install app')}.</>,
          <>It now opens full screen, like an app.</>,
        ],
      },
    ],
    tips: ['On a phone, the + button adds a show, setlist or song from any page.', 'Tours are best tried in the demo band, where nothing you change matters.'],
  },
  {
    id: 'setlists', name: 'Setlists', color: pedal('setlists').color, model: pedal('setlists').model,
    lead: 'Build a set from your songs, see exactly how long it runs, and take it on stage.',
    body: [
      'A setlist is a running order of songs from your library, grouped into sections like Entry or Main Set. Make one for a show and it picks up the date and venue, or start a blank one for rehearsals and ideas.',
      'As you add and reorder songs, the estimated time updates. On the night, Stage mode shows one song at a time with its chords, big enough to read from the floor. Save it offline first and it works with no signal.',
    ],
    screens: [
      { node: <SetlistsScreen />, caption: 'All your setlists, with the show each belongs to, song count and length.' },
      { node: <SetlistScreen />, caption: 'A setlist in sections. Drag the handles to reorder; the estimated time follows.' },
      { node: <StageScreen />, caption: 'Stage mode: one song at a time, big chords, previous and next at the bottom.' },
    ],
    guides: [
      {
        title: 'Build a setlist',
        steps: [
          <>Open {b('Setlists')} and tap {b('New setlist')}.</>,
          <>Pick an upcoming show to take its date and venue, or start blank and give it a name.</>,
          <>Tap {b('Add Songs to Setlist')}, search your library, and add songs. {b('Suggested songs')} offers ones that fit.</>,
          <>Group songs into sections such as Entry or Main Set, and drag the handles to reorder. Watch {b('Estimated time')} as you go.</>,
        ],
      },
      {
        title: 'Get it ready for the gig',
        steps: [
          <>Open the setlist and tap {b('Save offline')} while you still have signal. It shows {b('Saved offline')} when it’s done.</>,
          <>Tap {b('Print')} if you want paper copies for the stage floor.</>,
          <>At the venue, tap {b('Stage mode')}. Use {b('Next song')} and {b('Previous song')}, or a page-turner pedal.</>,
        ],
      },
    ],
    tips: [pedal('setlists').tip, 'Everyone in the band sees the same setlist, so changes reach the whole band.'],
  },
  {
    id: 'songs', name: 'Songs', color: pedal('songs').color, model: pedal('songs').model,
    lead: 'Your band’s repertoire, with keys, tempos, tags and chord charts you can play from.',
    body: [
      'Every song keeps its name, artist, key, tempo, time signature and tags, plus a chord chart with chords sitting over the words, in sections. Band notes hold the things everyone needs to remember, like the capo or how the ending goes.',
      'Change key with a tap and every chord moves with it. Bring in charts you already have by pasting them (the sections are picked up for you) or importing a PDF.',
    ],
    screens: [
      { node: <SongsScreen />, caption: 'Search by title, artist, key or tag, and tap tags to narrow the list.' },
      { node: <SongScreen />, caption: 'A song with its chart, transposed up two, and the band’s notes.' },
      { node: <SongEditScreen />, caption: 'Editing a chart: sections you can drag, and Import from PDF.' },
    ],
    guides: [
      {
        title: 'Add a song with its chart',
        steps: [
          <>Open {b('Songs')} and tap {b('Add a song')}.</>,
          <>Fill in {b('Song name')}, {b('Artist')}, key and tempo. Add {b('Tags')} like the language or style so it’s easy to find.</>,
          <>Under {b('Chord chart')}, paste a chord sheet from a website or document. Section headings like Verse and Chorus become sections.</>,
          <>Or tap {b('Import from PDF')} to bring in a chart you already have.</>,
          <>Add {b('Band notes')} (capo, special instructions, dynamics) and save.</>,
        ],
      },
      {
        title: 'Tidy up a chart',
        steps: [
          <>Edit the song. To mark a line as chords, select it and press {b('⌘⇧K')} (Ctrl+Shift+K on Windows). Hold ⌘ to select several bits at once.</>,
          <>Drag a section by its handle to move it, or duplicate it.</>,
          <>Adding Chorus 2 when there’s already a Chorus? Riggly offers to copy the first one in.</>,
        ],
      },
      {
        title: 'Change the key',
        steps: [
          <>Open the song and tap {b('+')} or {b('−')} next to Transpose.</>,
          <>Every chord in the chart moves with it, so you can drop it for a singer in seconds.</>,
        ],
      },
    ],
    tips: [pedal('songs').tip, 'Songs → duplicates helps you find and merge songs that were added twice.'],
  },
  {
    id: 'calendar', name: 'Calendar', color: pedal('calendar').color, model: pedal('calendar').model,
    lead: 'Shows, events, task due dates and who’s away, on one calendar the whole band shares.',
    body: [
      'The calendar puts everything with a date in one place: shows, rehearsals and other events, the day tasks are due, and when people are away. Turn kinds on and off to see only what you need; Riggly remembers your choice on that device.',
      'Tap any day to see what’s on and add to it. Marking yourself unavailable means nobody books a gig on the day you’re at a wedding.',
    ],
    screens: [
      { node: <CalendarScreen />, caption: 'The month, with What to show along the top, and the picked day below.' },
      { node: <DayScreen />, caption: 'A day: what’s on, Add to calendar, and marking yourself unavailable.' },
    ],
    guides: [
      {
        title: 'Add a rehearsal',
        steps: [
          <>Open {b('Calendar')} and tap the day.</>,
          <>Under {b('Add to calendar')}, choose {b('Event')}.</>,
          <>Give it a name like “Rehearsal” and a time, and save. Everyone in the band sees it.</>,
        ],
      },
      {
        title: 'Tell the band you’re away',
        steps: [
          <>Tap a day you can’t make, then choose {b('Unavailable')}.</>,
          <>Set {b('From')} and {b('Until')}, and add a {b('Reason')} if you like.</>,
          <>It shows on everyone’s calendar under {b('Who’s unavailable')}.</>,
        ],
      },
      {
        title: 'See only what matters',
        steps: [
          <>Use the chips along the top ({b('Shows')}, {b('Events')}, {b('Tasks due')}, {b('Unavailable')}) to hide or show each kind.</>,
          <>Swipe or use the arrows to change month.</>,
        ],
      },
    ],
    tips: [pedal('calendar').tip],
  },
  {
    id: 'finances', name: 'Finances', color: pedal('finances').color, model: pedal('finances').model,
    lead: 'Who got paid, who paid for what, and splitting a show’s money fairly.',
    body: [
      'Every fee, advance and expense goes in as money in or money out: who got the money or who paid, what it was for, and which show it belongs to. Balances add up from every entry, so they’re always current.',
      'After a show, Split works out what’s left once costs are paid and shares it: equally, with an amount kept back for the band fund if you like. History has every entry, Reports show where the money went over any period, and Recurring handles the regular payments.',
    ],
    screens: [
      { node: <FinanceScreen />, caption: 'Balances for each person and the band fund, with the latest entries.' },
      { node: <SplitScreen />, caption: 'Splitting a show: money in, costs, the band fund, and who’s been paid.' },
    ],
    guides: [
      {
        title: 'Log money in or out',
        steps: [
          <>Open {b('Finance')} and tap {b('Add money in or out')}.</>,
          <>Choose {b('Money in')} or {b('Money out')}, enter the amount, and pick who got it or who paid.</>,
          <>Say what it was for and which show it belongs to, then save. Balances update straight away.</>,
        ],
      },
      {
        title: 'Split a show’s money',
        steps: [
          <>Once the fee and costs for a show are in, open {b('Split')}.</>,
          <>Check money in and costs, then choose {b('How show money is shared')}, for example {b('Equal share')}.</>,
          <>Set how much goes to the band fund. Each person’s share is worked out for you.</>,
          <>As people are paid, tap {b('Mark paid')}. Everyone can see where it stands.</>,
        ],
      },
    ],
    tips: [pedal('finances').tip, 'Each person sees the money their role allows, so not everyone has to see everything.'],
  },
  {
    id: 'merch', name: 'Merch', color: pedal('merch').color, model: pedal('merch').model,
    lead: 'Stock, show-night sales from a phone, and online orders, all adding up by the end of the night.',
    body: [
      'Keep stock by item and size. Before a show, pack a kit: what’s going in the box. At the venue, whoever’s on the stall opens it on their phone and taps Sell as things go.',
      'At the end of the night, close the kit and hand in the money. Riggly compares what was sold with what came back, and once it’s approved, the takings go straight into Finance. Orders from your website arrive too, and you mark them shipped with a tracking number.',
    ],
    screens: [
      { node: <KitScreen />, caption: 'Packing a kit for a show, by item and size, with notes for the crew.' },
      { node: <StallScreen />, caption: 'Running the stall: tap Sell, and stock and takings keep count.' },
      { node: <HandInScreen />, caption: 'Handing in: what the stall recorded, the money, and approving it.' },
    ],
    guides: [
      {
        title: 'Sell at a show',
        steps: [
          <>Open {b('Merch')} and tap {b('Pack a kit')}. Choose the show and count what’s going in the box.</>,
          <>At the venue, tap {b('Open the stall')}.</>,
          <>Tap {b('Sell')} on each item as it goes. Stock and takings update as you sell.</>,
          <>When you pack up, tap {b('Close kit')}.</>,
        ],
      },
      {
        title: 'Hand in the takings',
        steps: [
          <>Under {b('Handing in')}, check {b('Here’s what the stall recorded')}.</>,
          <>Enter the {b('Money handed in')} and who it’s with. Add photos of UPI payments if you took any.</>,
          <>An admin taps {b('Approve into Finance')}, and the takings join the show’s money.</>,
        ],
      },
      {
        title: 'Ship an online order',
        steps: [
          <>Orders from your website appear in Merch.</>,
          <>Pack it, add the tracking number, and tap {b('Mark shipped')}.</>,
        ],
      },
    ],
    tips: [pedal('merch').tip, 'Selling outside a show? Use Sell outside a show so the stock still adds up.'],
  },
  {
    id: 'workspaces', name: 'Workspaces', color: pedal('workspaces').color, model: pedal('workspaces').model,
    lead: 'One app for every band you play in, each with its own songs, shows, money and people.',
    body: [
      'A workspace is one band or project. Play in three bands and you have three workspaces, plus a Personal space that’s only yours. Each keeps its own songs, shows, money and members, and switching between them takes a tap.',
      'People join a workspace with an invite link, and their role (Owner, Admin or Member) decides what they can change. The calendar can show what’s on across all your workspaces, so two bands don’t book you on the same night.',
    ],
    screens: [
      { node: <SwitcherScreen />, caption: 'Switching workspace: your Personal space and every band you’re in.' },
      { node: <InviteScreen />, caption: 'Bringing people in with a link, and their roles.' },
    ],
    guides: [
      {
        title: 'Switch between bands',
        steps: [
          <>Tap the workspace name at the top to open the switcher, or press {b('⌘K')} (Ctrl+K) on a laptop.</>,
          <>Pick the band. The whole app switches to its songs, shows and money.</>,
        ],
      },
      {
        title: 'Start another band',
        steps: [
          <>Open the workspace switcher and choose {b('Create a workspace')}.</>,
          <>Name it, pick what it’s for and a colour, and invite its members with a link.</>,
        ],
      },
    ],
    tips: [pedal('workspaces').tip, 'Events can be visible to your other workspaces, so every band sees when you’re busy.'],
  },
]

const CSS = `
.tu-shots { scroll-snap-type: x mandatory; overscroll-behavior-x: contain; scrollbar-width: none; }
.tu-shots::-webkit-scrollbar { display: none; }
.tu-shots > * { scroll-snap-align: start; }
`

export default function TutorialsPage() {
  return (
    <div className="lp dark min-h-screen overflow-x-clip bg-[#0b0b0b] text-[#f2f2f2]" style={{ ['--accent' as string]: '#7dd3a0' }}>
      <style>{SITE_CSS + CSS}</style>
      <Floor />
      <SiteHeader current="tutorials" />

      <main className="relative mx-auto max-w-6xl px-4 pb-16 sm:px-5">
        {/* The cover of the manual */}
        <section className="relative pb-10 pt-12 text-center sm:pt-16">
          <Tape rotate={-3}>Owner’s manual</Tape>
          <h1 className="mt-6 font-display text-[2.75rem] font-bold leading-[1] tracking-[-0.03em] sm:text-7xl">How to play {APP_NAME}.</h1>
          <p className="mx-auto mt-5 max-w-[38rem] text-[17px] leading-relaxed text-[#fff]/60">
            Every part of the rig, explained: what it’s for, what it looks like, and step-by-step guides that use the app’s own buttons.
          </p>
          <nav aria-label="Chapters" className="mx-auto mt-10 grid max-w-4xl grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
            {CHAPTERS.map((c, i) => (
              <a key={c.id} href={`#${c.id}`} className="lp-press group relative overflow-hidden rounded-2xl px-3 pb-3 pt-4 text-left shadow-[0_0_0_1px_rgba(255,255,255,.07)]"
                style={{ background: `linear-gradient(170deg, color-mix(in srgb, ${c.color} 22%, #141414), #121212 70%)` }}>
                <span className="absolute right-3 top-3 h-2 w-2 rounded-full" style={{ backgroundColor: c.color, boxShadow: `0 0 8px ${c.color}` }} aria-hidden />
                <span className="block font-mono text-[10px] text-[#fff]/40">{String(i).padStart(2, '0')}</span>
                <span className="mt-1 block text-[13px] font-bold leading-tight">{c.name}</span>
              </a>
            ))}
          </nav>
          <p className="mx-auto mt-6 max-w-xl text-[12px] text-[#fff]/40">The screens on this page are drawings of the app filled with sample data. Your band’s will look the same, with your own songs, shows and people.</p>
        </section>

        {CHAPTERS.map((c, i) => (
          <section key={c.id} id={c.id} className="scroll-mt-20 border-t border-[#fff]/[.06] py-14 sm:py-20" aria-labelledby={`${c.id}-title`}>
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] lg:gap-14">
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-[0.28em]" style={{ color: c.color }}>Chapter {String(i).padStart(2, '0')} · {c.model}</p>
                <h2 id={`${c.id}-title`} className="mt-2 font-display text-4xl font-bold leading-[1.02] tracking-[-0.025em] sm:text-5xl">{c.name}</h2>
                <p className="mt-4 text-xl font-semibold leading-snug tracking-[-0.01em] text-[#fff]/90">{c.lead}</p>
                {c.body.map(p => <p key={p.slice(0, 20)} className="mt-3 max-w-[62ch] text-[15px] leading-relaxed text-[#fff]/60">{p}</p>)}
                <div className="mt-7 space-y-3">
                  {c.tips.map(t => (
                    <div key={t} className="relative max-w-md rounded-2xl bg-[#fff]/[.035] px-4 pb-4 pt-6 shadow-[0_0_0_1px_rgba(255,255,255,.06)]">
                      <Tape rotate={-4} className="absolute -top-3 left-4 text-[13px]">Tip</Tape>
                      <p className="text-[13px] leading-relaxed text-[#fff]/65">{t}</p>
                    </div>
                  ))}
                </div>
                {c.id !== 'start' && (
                  <Link href={`/welcome#${c.id}`} className="lp-press lp-more lp-hover-soft mt-7 inline-flex items-center gap-2 rounded-full py-2.5 pl-4 pr-3.5 text-sm font-bold shadow-[inset_0_0_0_1.5px_currentColor]" style={{ color: c.color }}>
                    Try the {c.name} pedal <ArrowRight className="lp-arrow h-4 w-4" aria-hidden />
                  </Link>
                )}
              </div>

              {/* Screens: a row you can swipe on a phone */}
              <div className="tu-shots -mx-4 flex scroll-px-4 gap-6 overflow-x-auto px-4 pb-4 pt-2 sm:-mx-5 sm:px-5 lg:mx-0 lg:flex-wrap lg:justify-start lg:overflow-visible lg:px-0">
                {c.screens.map(s => (
                  <figure key={s.caption} className="w-[256px] shrink-0">
                    {s.node}
                    <figcaption className="mt-4 text-[12.5px] leading-snug text-[#fff]/55">{s.caption}</figcaption>
                  </figure>
                ))}
              </div>
            </div>

            {/* Step-by-step guides */}
            <div className="mt-12 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {c.guides.map(g => (
                <div key={g.title} className="rounded-3xl bg-[#fff]/[.03] p-5 shadow-[0_0_0_1px_rgba(255,255,255,.07)] sm:p-6">
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.24em]" style={{ color: c.color }}>How to</p>
                  <h3 className="mt-1 text-lg font-bold tracking-[-0.01em]">{g.title}</h3>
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

        {/* Last call */}
        <section className="border-t border-[#fff]/[.06] pt-16 text-center">
          <h2 className="font-display text-4xl font-bold tracking-[-0.03em] sm:text-5xl">Ready to plug in?</h2>
          <p className="mx-auto mt-4 max-w-md text-[#fff]/55">Start in the demo band, then set up your own and invite everyone with a link. Free while in early access.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/login?mode=signup" className="lp-press lp-cta rounded-full bg-[var(--accent)] px-6 py-3 text-sm font-extrabold text-[#0b0b0b]">Get {APP_NAME}, free</Link>
            <Link href="/welcome" className="lp-press lp-hover-soft rounded-full px-5 py-3 text-sm font-bold text-[#fff]/80 shadow-[inset_0_0_0_1px_rgba(255,255,255,.15)]">Back to the pedalboard</Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}

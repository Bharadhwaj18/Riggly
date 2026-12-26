// The public front page. Phone first: one column, with side-by-side sections from lg up. The samples on it are a
// made-up band. Only setlists and songs refresh by themselves on the web, so only those are described as live.
// The pedalboard tour that used to be here is at /pedalboard.

import { type ReactNode } from 'react'
import Link from 'next/link'
import { Bell, Check, ChevronDown, GripVertical, LayoutGrid, Mic, MonitorSmartphone, Shirt, Users } from 'lucide-react'
import { TryDemoButton } from '@/components/demo/TryDemoButton'
import { Wordmark } from '@/components/ui/Wordmark'
import { APP_NAME, APP_TAGLINE, CONTACT_EMAIL } from '@/lib/brand'
import { cn } from '@/lib/utils'
import { DemoVideo } from './DemoVideo'
import { KeyChart } from './KeyChart'
import { LiveBand } from './LiveBand'
import { SITE_CSS } from './site'

const SIGN_UP = '/login?mode=signup'
const display = 'font-display font-bold tracking-[-0.02em]'
const card = 'rounded-3xl bg-[#151515] shadow-[0_0_0_1px_#2a2a2a]'

// ── Building blocks ────────────────────────────────────────────────────────────────────────────

function Section({ id, tone = 'plain', className, children }: { id?: string; tone?: 'plain' | 'raised' | 'green'; className?: string; children: ReactNode }) {
  return (
    <section id={id} className={cn('scroll-mt-16 px-5 py-16 lg:px-8 lg:py-28', tone === 'raised' && 'bg-[#101010]', tone === 'green' && 'bg-[#0e2419]', className)}>
      <div className="mx-auto max-w-[1180px]">{children}</div>
    </section>
  )
}

const H2 = ({ children }: { children: ReactNode }) => <h2 className={cn(display, 'text-balance text-4xl leading-[1.05] lg:text-[56px]')}>{children}</h2>
const Lead = ({ green, children }: { green?: boolean; children: ReactNode }) => <p className={cn('max-w-[54ch] text-[17px] leading-[1.55] lg:text-[19px]', green ? 'text-[#a9c9b7]' : 'text-[#a3a3a3]')}>{children}</p>

function Ticks({ items }: { items: string[] }) {
  return (
    <ul className="space-y-3 pt-1.5">
      {items.map(t => (
        <li key={t} className="flex gap-3 text-base leading-[1.45] text-[#dcdcdc] lg:text-[17px]"><Check className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" strokeWidth={2.6} aria-hidden />{t}</li>
      ))}
    </ul>
  )
}

/** Words on one side, a sample screen on the other. `flip` puts the sample on the left on laptops. */
function Split({ title, lead, points, green, flip, children }: { title: string; lead: string; points: string[]; green?: boolean; flip?: boolean; children: ReactNode }) {
  return (
    <div className="grid items-center gap-8 lg:grid-cols-2 lg:gap-[72px]">
      <div className={cn('min-w-0 space-y-[18px]', flip && 'lg:order-2')}><H2>{title}</H2><Lead green={green}>{lead}</Lead><Ticks items={points} /></div>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

type Look = 'accent' | 'quiet' | 'ink' | 'outline'
const ctaClass = (look: Look) => cn('lp-press inline-flex w-full items-center justify-center rounded-full px-[26px] py-4 text-[17px] font-bold sm:w-auto', {
  accent: 'lp-cta bg-[var(--accent)] text-[#0b0b0b]', quiet: 'bg-[#1f1f1f] text-[#f2f2f2]', ink: 'bg-[#0b0b0b] text-[#f2f2f2]', outline: 'text-[#0b0b0b] shadow-[inset_0_0_0_1.5px_#0b0b0b]',
}[look])

function Cta({ children, look = 'accent' }: { children: ReactNode; look?: Look }) {
  return <Link href={SIGN_UP} className={ctaClass(look)}>{children}</Link>
}

/** Straight into a demo band, no account needed. */
const DemoCta = ({ look }: { look: Look }) => <TryDemoButton className={ctaClass(look)} wrapClassName="block w-full sm:w-auto">Try the demo band</TryDemoButton>

const Dot = ({ done }: { done?: boolean }) => <span aria-hidden className={cn('h-5 w-5 shrink-0 rounded-full', done ? 'bg-[var(--accent)]' : 'border-2 border-[#8a8a8a]')} />

// ── The words ──────────────────────────────────────────────────────────────────────────────────

const NAV = [['together', 'Together'], ['setlists', 'Setlists'], ['finance', 'Finance'], ['songs', 'Songs'], ['shows', 'Shows'], ['more', 'More']]

const ANSWERS = [
  ['What key are we doing it in?', 'Scarborough Fair is in Em', 'On the song. Change it there and every setlist follows.'],
  ['Who’s free on the 20th?', 'Everyone except Dev', 'On the calendar, marked by Dev.'],
  ['Did anyone pay for the van?', 'Dev did, ₹3,000', 'Logged against the show, and paid back in the split.'],
  ['Is soundcheck 5 or 6?', '6:00 pm, The Blue Room', 'On the show, where everyone can find it.'],
  ['Who’s invoicing the venue?', 'Aria, by Monday', 'On her task list, with an alert on her phone.'],
]
const TEAM = [
  ['Everyone can pitch in', 'Add songs, log an expense, tick off a task or mark yourself away. It’s there for the whole band.'],
  ['Notes for each section', 'The horns, the singers or the rhythm section can keep their own notes on a song.'],
  ['Same page, right access', 'Admins, members and guests share one workspace. Money and settings follow each person’s role.'],
]
const SET: [string, string, [string, number, string][]][] = [
  ['Entry', '2 songs', [['House of the Rising Sun', 76, 'Am'], ['Wild Mountain Thyme', 84, 'D']]],
  ['Main set', '12 songs', [['Scarborough Fair', 92, 'Em'], ['Danny Boy', 68, 'C'], ['Greensleeves', 96, 'Am']]],
]
const STAGE = [
  ['Works with no signal', 'Save the set offline before you leave. Songs, chords and Stage mode open at the venue without internet.'],
  ['Lyrics or chords', 'Singers get the words, players get the chart. Everyone picks on their own phone.'],
  ['One page at a time', 'Swipe to turn the page. Make the text bigger, or switch to a light screen for daylight gigs.'],
]
const LYRICS: [string, string][][] = [[['Em', 'Are you'], ['D', 'going'], ['Em', 'to']], [['G', 'Scarborough'], ['A', 'Fair?']]]
const COSTS = [['Fee', '₹48,000'], ['Sound hire', '−₹8,000'], ['Van', '−₹3,000'], ['Band fund, 10%', '−₹3,700']]
const SHARES = [['Aria', 'Paid', '₹8,325'], ['Dev', 'Paid, plus ₹3,000 back for the van', '₹11,325'], ['Kabir', 'To pay', '₹8,325'], ['Mira', 'To pay', '₹8,325']]
const MONEY = [
  ['Reports your CA can use', 'Any period, as PDF or Excel, with a year-end pack.'],
  ['Budgets for tours and albums', 'Keep a project’s money on its own and see what’s left.'],
  ['Fees still to come in', 'Past shows nobody has paid you for, oldest first.'],
  ['Entries that repeat', 'Rehearsal room rent adds itself on each date.'],
  ['Check against the bank', 'Type what the bank shows and see the difference.'],
  ['Only what each role should see', 'Members can log an expense for an admin to approve.'],
]
const DAYS: Record<number, [string, string]> = {
  4: ['Practice', '#8fb4e8'], 10: ['Dev away', '#ff9b8f'], 13: ['Gig', '#7dd3a0'], 17: ['Practice', '#8fb4e8'], 20: ['Gig', '#7dd3a0'], 27: ['Gig', '#7dd3a0'],
}
const STAGES = ['Inquiry', 'Quotation shared', 'Confirmed', 'Advance received', 'Completed']
const TASKS: [string, string, boolean?][] = [['Invoice the venue', 'Aria, Mon'], ['Book the rehearsal room', 'Dev, Wed'], ['Restring the acoustic', 'You, Fri'], ['Post Saturday’s photos', 'Mira, done', true]]
const MORE = [
  [Shirt, 'Merch', 'Stock by size, a stall you can run from a phone, and orders from your website ready to ship with tracking.'],
  [Mic, 'Recordings', 'Record a rehearsal or upload a take, tag it to the song, and keep it playing while you move around.'],
  [LayoutGrid, 'A space for every band', 'Each band has its own songs, shows and money. Your Personal space is only yours.'],
  [Users, 'Invite with a link', 'Admins, members and guests. Hand the merch stall to a friend without showing them the rest.'],
  [Bell, 'Alerts', 'New shows, tasks and payments reach your phone, so nobody says they didn’t know.'],
  [MonitorSmartphone, 'Works on what you have', 'A phone at the gig, a tablet on stage, a laptop at home. Sign in and the band is there.'],
] as const
const GIG = [
  ['Tuesday', 'The enquiry comes in', 'Log it as a show and see who’s free.'],
  ['Thursday', 'Rehearsal', 'Build the set, change two keys, leave a note for the ending.'],
  ['Saturday', 'Show night', 'Open the saved set in Stage mode. Sell shirts from the merch table.'],
  ['Sunday', 'Money', 'Split the fee. Everyone sees their share before breakfast.'],
]
const QUESTIONS: [string, ReactNode][] = [
  [`Is ${APP_NAME} free?`, 'Yes, it’s free while it’s in early access.'],
  ['Is there an app to download?', `Not yet. Android and iPhone apps are on the way. Until then, add ${APP_NAME} to your home screen and it opens like an app.`],
  ['Does it work without internet?', 'For the gig, yes. Tap Save offline on a setlist and its songs, chords and Stage mode open with no signal. Changes wait until you’re back online.'],
  ['Can I bring the chord charts I already have?', 'Yes. Paste them from a chords site or a document, or import a PDF.'],
  ['Can we keep enquiries that don’t turn into gigs?', 'Yes. Mark one Didn’t happen: the details stay for the record, and it stays out of your calendar, reminders and money.'],
  ['Who can see our band’s data?', <>Only the people in your band’s workspace, and each person’s role decides what they see. <Link href="/privacy" className="font-semibold text-[var(--accent)] underline underline-offset-2">Read exactly what’s stored</Link>.</>],
  ['I play in three bands. Is that a problem?', 'No. Each band gets its own space, and you switch from the name at the top.'],
]

// ── The page ───────────────────────────────────────────────────────────────────────────────────

export function Front() {
  return (
    <div className="lp dark min-h-screen overflow-x-clip bg-[#0b0b0b] text-[#f2f2f2]" style={{ ['--accent' as string]: '#7dd3a0' }}>
      <style>{SITE_CSS}</style>

      <header className="lp-head sticky top-0 z-40 px-5 lg:px-8">
        <div className="mx-auto flex h-16 max-w-[1180px] items-center justify-between gap-2">
          <Link href="/welcome" aria-label={`${APP_NAME} home`}><Wordmark className="text-[22px]" /></Link>
          <div className="flex items-center">
            <nav aria-label="On this page" className="hidden lg:flex">
              {NAV.map(([id, name]) => <a key={id} href={`#${id}`} className="lp-press lp-hover-soft rounded-full px-3 py-2.5 text-[15px] font-semibold">{name}</a>)}
            </nav>
            <Link href="/login" className="lp-press lp-hover-soft rounded-full px-3 py-3 text-[15px] font-semibold">Sign in</Link>
            <Link href={SIGN_UP} className="lp-press lp-cta rounded-full bg-[var(--accent)] px-[18px] py-3 text-[15px] font-bold text-[#0b0b0b]">Get {APP_NAME}</Link>
          </div>
        </div>
      </header>

      <main>
        <Section className="pt-11 lg:pt-[88px]">
          <div className="grid items-center gap-11 lg:grid-cols-[1.25fr_1fr] lg:gap-16">
            <div className="min-w-0 space-y-[22px]">
              <h1 className="font-display text-[58px] font-bold leading-[0.96] tracking-[-0.035em] lg:text-[96px]">Plug in<br /><span className="text-[var(--accent)]">your band.</span></h1>
              <p className="max-w-[36ch] text-lg leading-normal text-[#c4c4c4] lg:text-[21px]">Setlists, gig money, shows, notes and tasks in one place, so everyone in the band is looking at the same thing.</p>
              <div className="flex flex-wrap gap-3"><Cta>Get {APP_NAME} free</Cta><DemoCta look="quiet" /></div>
              <p className="text-[15px] leading-normal text-[#a3a3a3]">Free while it’s in early access. The demo needs no account. Runs in the browser on any phone, tablet or laptop.</p>
            </div>

            <div className={cn(card, 'mx-auto w-full max-w-[440px] space-y-3 rounded-[28px] p-5')} role="img" aria-label="A sample show: The Blue Room on Saturday, 14 songs, 4,200 rupees owed to you, one task to do.">
              <div className="flex items-center justify-between gap-2.5"><span className="text-[15px] font-bold">The Night Owls</span><span className="rounded-full bg-[var(--accent)] px-3 py-[5px] text-[13px] font-bold text-[#0b0b0b]">Confirmed</span></div>
              <div className="py-1.5"><p className={cn(display, 'text-[32px] leading-[1.1] lg:text-4xl')}>The Blue Room</p><p className="mt-1.5 text-[15px] text-[#a3a3a3]">Saturday, soundcheck 6:00 pm</p></div>
              <div className="grid grid-cols-2 gap-2.5">
                {[['Setlist', '14 songs', '62 minutes'], ['You’re owed', '₹4,200', 'from 2 shows']].map(([label, value, extra]) => (
                  <div key={label} className="rounded-2xl bg-[#1f1f1f] px-4 py-3.5 text-[13px] text-[#a3a3a3]"><p>{label}</p><p className={cn(display, 'my-0.5 text-[25px] text-[#f2f2f2]')}>{value}</p><p>{extra}</p></div>
                ))}
              </div>
              <div className="flex items-center gap-3 rounded-2xl bg-[#1f1f1f] px-4 py-3.5"><Dot /><span className="flex-1 text-[15px]">Invoice the venue</span><span className="text-[13px] text-[#a3a3a3]">Aria, Mon</span></div>
              <p className="rounded-2xl bg-[var(--accent)] py-[15px] text-center text-base font-bold text-[#0b0b0b]">Open Stage mode</p>
            </div>
          </div>
        </Section>

        <Section id="demo" className="pt-0 lg:pt-0"><DemoVideo /></Section>

        <Section id="together" tone="raised">
          <div className="mb-7 space-y-[18px] lg:mb-12"><H2>Change it once. The whole band has it.</H2><Lead>Edit a setlist or a chart and it changes on everyone’s screen while you’re still talking about it. Nobody refreshes, and nobody asks for the new version.</Lead></div>
          <LiveBand />
        </Section>

        <Section id="answers">
          <div className="space-y-[18px]"><H2>One answer, in one place.</H2><Lead>There’s one copy of every set, show, fee and task, and everyone in the band opens the same one. No screenshots, and no “final_v3”.</Lead></div>
          <dl className="my-7 lg:my-12">
            {ANSWERS.map(([q, a, where]) => (
              <div key={q} className="grid gap-2 border-t border-[#2a2a2a] py-5 lg:grid-cols-[1fr_1.3fr] lg:items-baseline lg:gap-12 lg:py-6">
                <dt className="text-base text-[#a3a3a3] lg:text-xl">{q}</dt>
                <dd><p className={cn(display, 'text-[23px] leading-[1.2] lg:text-3xl')}>{a}</p><p className="mt-1.5 text-base leading-normal text-[#a3a3a3]">{where}</p></dd>
              </div>
            ))}
          </dl>
          <div className="grid gap-3 lg:grid-cols-3 lg:gap-[22px]">
            {TEAM.map(([t, d]) => <div key={t} className="rounded-[20px] bg-[#151515] p-5 lg:p-[26px]"><h3 className="mb-2 text-[19px] font-bold">{t}</h3><p className="text-base leading-normal text-[#a3a3a3]">{d}</p></div>)}
          </div>
        </Section>

        <Section id="setlists" tone="raised">
          <Split title="Build the set in minutes." lead="Drag songs into sections like Entry and Main set. The running time updates as you go."
            points={['Suggest order lines the set up the way you usually play it', 'Paste in a whole list, or copy songs from an old setlist', 'See the mix of keys, tempo and languages before you lock it', 'Print it, or share it with the band']}>
            <div className={cn(card, 'p-[18px] sm:p-[26px]')}>
              <div className={cn(display, 'flex items-baseline justify-between gap-3 text-[26px]')}><span>Saturday set</span><span className="text-[var(--accent)]">62 min</span></div>
              {SET.map(([name, count, songs]) => (
                <div key={name}>
                  <p className="flex justify-between pb-2.5 pt-[18px] text-sm font-bold text-[#a3a3a3]"><span>{name}</span><span className="font-medium">{count}</span></p>
                  {songs.map(([title, bpm, songKey]) => (
                    <p key={title} className="flex items-center gap-2 border-t border-[#2a2a2a] py-3"><GripVertical className="h-[18px] w-[18px] shrink-0 text-[#6b6b6b]" aria-hidden /><span className="min-w-0 flex-1 text-base font-semibold">{title}</span><span className="whitespace-nowrap text-[13px] text-[#a3a3a3]">{bpm} bpm</span><b className="w-[30px] text-right text-sm text-[var(--accent)]">{songKey}</b></p>
                  ))}
                </div>
              ))}
            </div>
          </Split>
        </Section>

        <Section id="stage">
          <H2>Stage mode reads from the mic stand.</H2>
          <div className="my-7 rounded-3xl bg-[#000] px-5 py-[22px] shadow-[0_0_0_1px_#2a2a2a] lg:my-12 lg:rounded-[32px] lg:px-14 lg:py-12">
            <p className="mb-5 flex justify-between text-sm text-[#a3a3a3] lg:mb-[30px] lg:text-[17px]"><b className="text-[#f2f2f2]">Scarborough Fair</b><span>3 of 14</span></p>
            <div className="space-y-3 text-[min(33px,8.4vw)] font-bold leading-[1.15] lg:space-y-[18px] lg:text-[72px]">
              {LYRICS.map((line, i) => (
                <p key={i} className="flex flex-wrap">{line.map(([chord, words]) => <span key={words} className="mr-[0.28em] inline-flex flex-col"><span className="text-[0.52em] leading-[1.3] text-[var(--accent)]">{chord}</span>{words}</span>)}</p>
              ))}
            </div>
            <p className="mt-6 flex justify-between border-t border-[#2a2a2a] pt-[18px] text-sm text-[#a3a3a3] lg:mt-[38px] lg:text-base"><span>Key of Em, 92 bpm</span><span className="text-[#f2f2f2]">Next: Danny Boy</span></p>
          </div>
          <div className="grid gap-[18px] lg:grid-cols-3 lg:gap-10">
            {STAGE.map(([t, d]) => <div key={t}><h3 className="mb-1.5 text-[19px] font-bold">{t}</h3><p className="text-base leading-normal text-[#a3a3a3]">{d}</p></div>)}
          </div>
        </Section>

        <Section id="finance" tone="green">
          <Split green flip title="Everyone knows who’s owed what." lead="Log every fee and expense against its show. After the gig, Split takes off the costs and shares out the rest."
            points={['A running balance for each person and the band fund', 'Whoever paid for the van gets it back first', 'Undo a split while none of it is paid']}>
            <div className="rounded-3xl bg-[#143324] p-5 tabular-nums lg:p-7">
              <p className={cn(display, 'mb-2.5 text-2xl')}>Split: The Blue Room</p>
              {COSTS.map(([l, v]) => <p key={l} className="flex justify-between py-1.5 text-base text-[#a9c9b7]"><span>{l}</span><b className="text-[#f2f2f2]">{v}</b></p>)}
              <p className="flex items-baseline justify-between py-3.5"><span className="text-base text-[#a9c9b7]">Each of four</span><span className={cn(display, 'text-[40px] text-[var(--accent)] lg:text-5xl')}>₹8,325</span></p>
              {SHARES.map(([who, note, v]) => <div key={who} className="flex items-center gap-3 border-t border-[#24483a] py-3"><div className="min-w-0 flex-1"><p className="font-bold">{who}</p><p className="text-[13px] text-[#a9c9b7]">{note}</p></div><b className="text-[17px]">{v}</b></div>)}
            </div>
          </Split>
          <div className="mt-10 grid lg:mt-[72px] lg:grid-cols-3 lg:gap-x-12 lg:gap-y-9">
            {MONEY.map(([t, d]) => <div key={t} className="border-t border-[#24483a] py-[18px] lg:pb-0"><h3 className="mb-1.5 text-lg font-bold">{t}</h3><p className="text-base leading-normal text-[#a9c9b7]">{d}</p></div>)}
          </div>
        </Section>

        <Section id="songs">
          <Split title="Every chart, in the singer’s key." lead="Tap + or − and every chord moves. Save the key and the whole band has the new chart."
            points={['Paste a chord sheet, or import a PDF', 'Verses and choruses become sections you can move', 'Reference videos and recordings on the song’s own page', 'Find any song by title, artist, key or tag']}>
            <KeyChart />
          </Split>
        </Section>

        <Section id="shows" tone="raised">
          <Split flip title="From first enquiry to last payment." lead="Shows, rehearsals, tasks and who’s away share one calendar, so you see a clash before you say yes."
            points={['Move a show along in one tap', 'Contracts and other files kept with the show', 'Agencies and organisers saved for next time', 'Reminders before every gig']}>
            <div className={cn(card, 'p-4 lg:p-6')}>
              <p className={cn(display, 'mb-3.5 text-2xl')}>February</p>
              <div className="grid grid-cols-7 gap-1 lg:gap-1.5" role="img" aria-label="A sample month with three gigs, two practices and a day Dev is away.">
                {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className="pb-1 text-center text-xs text-[#a3a3a3]">{d}</span>)}
                {Array.from({ length: 28 }, (_, i) => i + 1).map(day => (
                  <span key={day} className="min-h-[46px] min-w-0 rounded-[9px] bg-[#0f0f0f] p-1.5 text-[13px] text-[#cfcfcf] lg:min-h-16">
                    {day}
                    {DAYS[day] && <span className="mt-1.5 block h-[7px] overflow-hidden whitespace-nowrap rounded-full text-[11px] font-bold tracking-[-0.02em] text-[#0b0b0b] xl:h-auto xl:rounded-md xl:px-1 xl:py-[3px]" style={{ backgroundColor: DAYS[day][1] }}><span className="hidden xl:inline">{DAYS[day][0]}</span></span>}
                  </span>
                ))}
              </div>
              <p className="mt-3.5 flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-[#cfcfcf] xl:hidden" aria-hidden>
                {[['Gig', '#7dd3a0'], ['Practice', '#8fb4e8'], ['Someone away', '#ff9b8f']].map(([n, c]) => <span key={n} className="inline-flex items-center gap-[7px]"><span className="h-[7px] w-3.5 rounded-full" style={{ backgroundColor: c }} />{n}</span>)}
              </p>
              <ul className="mt-[18px] flex flex-wrap gap-2" aria-label="The steps a show goes through">
                {STAGES.map(s => <li key={s} className={cn('rounded-full px-[13px] py-2 text-sm font-bold', s === 'Confirmed' ? 'bg-[var(--accent)] text-[#0b0b0b]' : 'bg-[#1f1f1f] text-[#d0d0d0]')}>{s}</li>)}
              </ul>
            </div>
          </Split>
        </Section>

        <Section id="notes">
          <div className="grid gap-[18px] lg:grid-cols-2 lg:gap-6">
            <div className={cn(card, 'flex flex-col gap-5 rounded-[28px] p-[22px] lg:p-9')}>
              <div><h2 className={cn(display, 'mb-2.5 text-[32px] leading-[1.08] lg:text-[40px]')}>Notes</h2><p className="text-[17px] text-[#a3a3a3]">Lists, ideas and lyrics, out of the group chat.</p></div>
              <div className="grid grid-cols-2 items-start gap-2.5 lg:min-h-[212px]">
                <div className="rounded-2xl bg-[#2b2a1c] p-4"><p className="mb-1.5 text-[17px] font-bold">Van checklist</p>{[['Merch box', 1], ['DI boxes', 1], ['Spare strings', 0]].map(([t, done]) => <p key={t} className={cn('flex items-center gap-2.5 py-[7px] text-[#d6d6d6]', done && 'text-[#a3a3a3] line-through')}><span aria-hidden className={cn('h-[18px] w-[18px] shrink-0 rounded-[5px]', done ? 'bg-[var(--accent)]' : 'border-2 border-[#8a8a8a]')} />{t}</p>)}</div>
                <div className="rounded-2xl bg-[#1c2733] p-4"><p className="mb-2 text-[17px] font-bold">Encore ideas</p><p className="leading-normal text-[#d6d6d6]">Start on just vocals, then the full band from verse two.</p></div>
              </div>
              <Ticks items={['Share with the band or keep it private', 'Pin a note to a song or a show', 'Checklists, colours and labels']} />
            </div>
            <div className={cn(card, 'flex flex-col gap-5 rounded-[28px] p-[22px] lg:p-9')}>
              <div><h2 className={cn(display, 'mb-2.5 text-[32px] leading-[1.08] lg:text-[40px]')}>Tasks</h2><p className="text-[17px] text-[#a3a3a3]">Who’s doing what, and by when.</p></div>
              <div className="lg:min-h-[212px]">
                {TASKS.map(([t, who, done]) => <p key={t} className="flex items-center gap-3 border-t border-[#2a2a2a] py-[13px]"><Dot done={done} /><span className={cn('min-w-0 flex-1', done && 'text-[#a3a3a3] line-through')}>{t}</span><span className="whitespace-nowrap text-sm text-[#a3a3a3]">{who}</span></p>)}
              </div>
              <Ticks items={['See your own, or everyone’s', 'Lists for merch, media or anything else', 'Tasks that repeat on their own']} />
            </div>
          </div>
        </Section>

        <Section id="more" tone="raised">
          <H2>And the rest of the rig.</H2>
          <div className="mt-6 grid lg:mt-11 lg:grid-cols-2 lg:gap-x-14">
            {MORE.map(([Icon, t, d]) => <div key={t} className="flex gap-4 border-t border-[#2a2a2a] py-[22px]"><Icon className="h-7 w-7 shrink-0 text-[var(--accent)]" strokeWidth={1.8} aria-hidden /><div><h3 className="mb-1.5 text-xl font-bold">{t}</h3><p className="text-base leading-normal text-[#a3a3a3]">{d}</p></div></div>)}
          </div>
        </Section>

        <Section id="gig">
          <H2>One gig, start to finish.</H2>
          <ol className="mt-7 grid lg:mt-[52px] lg:grid-cols-4 lg:gap-7">
            {GIG.map(([day, t, d]) => <li key={day} className={cn('border-l-[3px] pb-7 pl-5 pt-1 lg:border-l-0 lg:border-t-[3px] lg:pb-0 lg:pl-0 lg:pt-[22px]', day === 'Saturday' ? 'border-[var(--accent)]' : 'border-[#333]')}><p className="text-[15px] font-bold text-[var(--accent)]">{day}</p><h3 className={cn(display, 'my-1.5 text-[25px] leading-[1.2]')}>{t}</h3><p className="text-base leading-normal text-[#a3a3a3]">{d}</p></li>)}
          </ol>
        </Section>

        <Section id="questions" tone="raised">
          <div className="grid gap-6 lg:grid-cols-[1fr_2fr] lg:gap-[72px]">
            <H2>Questions</H2>
            <div>
              {QUESTIONS.map(([q, a]) => (
                <details key={q} className="border-t border-[#2a2a2a] py-1.5">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-3.5 text-lg font-bold leading-[1.35] [&::-webkit-details-marker]:hidden">{q}<ChevronDown className="lp-faq-chev h-5 w-5 shrink-0 text-[#a3a3a3]" aria-hidden /></summary>
                  <p className="mb-4 max-w-[60ch] text-base leading-[1.55] text-[#a3a3a3]">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </Section>

        <section className="bg-[var(--accent)] px-5 py-16 text-[#0b0b0b] lg:px-8 lg:py-[120px]">
          <div className="mx-auto max-w-[1180px] space-y-6">
            <h2 className="font-display text-5xl font-bold leading-[0.98] tracking-[-0.03em] lg:text-[92px]">{APP_TAGLINE}.</h2>
            <p className="max-w-[40ch] text-lg leading-normal text-[#12301f] lg:text-[21px]">Make a space for your band, send the invite link, and add your next show.</p>
            <div className="flex flex-wrap gap-3"><Cta look="ink">Get {APP_NAME} free</Cta><DemoCta look="outline" /></div>
          </div>
        </section>
      </main>

      <footer className="px-5 pb-11 pt-8 lg:px-8">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-[18px]">
          <Wordmark className="text-[22px]" />
          <nav aria-label="Footer" className="flex flex-wrap gap-x-[22px] text-[15px] text-[#c4c4c4]">
            {[['/tutorials', 'Tutorials'], ['/pedalboard', 'See the pedalboard'], ['/privacy', 'Privacy and security']].map(([href, name]) => <Link key={href} href={href} className="py-3 hover:text-[#f2f2f2]">{name}</Link>)}
            {CONTACT_EMAIL && <a href={`mailto:${CONTACT_EMAIL}`} className="py-3 hover:text-[#f2f2f2]">Contact</a>}
          </nav>
        </div>
      </footer>
    </div>
  )
}

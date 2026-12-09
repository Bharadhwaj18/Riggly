// Shared by the front page and the tutorials page: the motion and hardware styles, the list of pedals (one per
// part of Riggly), and the header and footer. Server-safe: no hooks.
//
// Motion rules (from the design skills): transform and opacity only; strong ease-out curves; things you can
// touch follow the finger 1:1 and can be caught mid-flight; scroll-linked things follow the scroll; hovers only
// on devices that hover; reduced motion keeps fades and drops movement.

import Link from 'next/link'
import { Wordmark } from '@/components/ui/Wordmark'
import { APP_NAME, CONTACT_EMAIL } from '@/lib/brand'
import { cn } from '@/lib/utils'

export const SITE_CSS = `
.lp {
  --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
  --ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);
  -webkit-tap-highlight-color: transparent;
}
.lp a, .lp button, .lp [role="slider"] { touch-action: manipulation; }

/* Pressables answer on press. */
.lp-press { transition: transform 160ms var(--ease-out), background-color 150ms ease; user-select: none; }
.lp-press:active { transform: scale(0.97); }
@media (hover: hover) and (pointer: fine) {
  .lp-hover-soft:hover { background-color: rgba(255,255,255,.08); }
  .lp-cta:hover { filter: brightness(1.08); }
  .lp-jack:hover .lp-plug { transform: translateX(5px); }
  .lp-more:hover .lp-arrow { transform: translateX(3px); }
}
.lp-plug, .lp-arrow { transition: transform 200ms var(--ease-out); }

/* The accent follows the workspace channel: a colour change, so plain ease. */
.lp-color { transition: background-color 300ms ease, color 300ms ease, box-shadow 300ms ease, fill 300ms ease, stroke 300ms ease; }
.lp-bar { transition: transform 200ms var(--ease-out), background-color 300ms ease; }

/* Knobs follow the finger: no transition. A clear focus ring for keyboards. */
.lp-knob { touch-action: none; outline: none; }
.lp-knob:focus-visible { box-shadow: 0 0 0 3px #0b0b0b, 0 0 0 5px var(--accent); }

/* The hero mess: grabbable; sideways flicks on touch don't fight the page scroll. */
.lp-mess { touch-action: pan-y; box-shadow: 0 18px 40px -12px rgba(0,0,0,.7); will-change: transform; }
.lp-mess[data-dragging] { box-shadow: 0 30px 60px -12px rgba(0,0,0,.8); z-index: 5; }

/* First-visit entrance: the headline leads, the rest follows close behind. */
@keyframes lp-rise { from { opacity: 0; transform: translateY(var(--rise)); } }
.lp-enter { animation: lp-rise 640ms var(--ease-out) both; animation-delay: var(--delay); }

.lp-app { transition: opacity 240ms ease, transform 420ms var(--ease-out); transform: scale(.94); }
.lp-app[data-on="true"] { transform: none; }

/* Two lines in one place, crossfaded: no jump when the wording changes. */
.lp-swap { display: grid; }
.lp-swap > * { grid-area: 1 / 1; transition: opacity 240ms ease, filter 240ms ease; }
.lp-swap > [data-shown="false"] { opacity: 0; filter: blur(2px); }

/* The big hero footswitch travels down on press and comes back quicker. */
.lp-stomp { transition: transform 140ms var(--ease-out), box-shadow 140ms var(--ease-out); }
.lp-stomp:active { transform: translateY(6px); box-shadow: 0 2px 0 #0a0a0a, 0 4px 10px rgba(0,0,0,.6); transition-duration: 80ms; }

/* Pedal hardware. The dome of a stomp switch is the only part that moves. */
.rig-dome { transition: transform 120ms var(--ease-out), box-shadow 120ms var(--ease-out); }
.rig-dome:active { transform: translateY(2px); box-shadow: 0 1px 0 #3a3a3a, 0 2px 4px rgba(0,0,0,.45); transition-duration: 70ms; }
.rig-dome:focus-visible { box-shadow: 0 3px 0 #3a3a3a, 0 0 0 3px #0b0b0b, 0 0 0 5px var(--accent); }
.rig-led { background: radial-gradient(circle at 50% 60%, #5a1414, #2a0606); transition: background 120ms ease, box-shadow 220ms var(--ease-out); }
[data-on="true"] .rig-led { background: radial-gradient(circle at 50% 55%, #ff8a8a, #ff2d2d 55%, #b30000); box-shadow: 0 0 10px 3px rgba(255,45,45,.75), 0 0 26px 6px rgba(255,45,45,.35); }
.lp-screen::after { content: ''; position: absolute; inset: 0; border-radius: inherit; background: rgba(0,0,0,.55); pointer-events: none; transition: opacity 300ms var(--ease-out); }
[data-on="true"] .lp-screen::after { opacity: 0; }

/* Translucent header: content scrolls under it, with a soft fade instead of a hard line. */
.lp-head { background: rgba(11,11,11,.72); -webkit-backdrop-filter: blur(16px) saturate(160%); backdrop-filter: blur(16px) saturate(160%); }
.lp-head::after { content: ''; position: absolute; inset: 100% 0 auto; height: 18px; background: linear-gradient(rgba(11,11,11,.5), transparent); pointer-events: none; }
.lp-chain-led { transition: background-color 200ms ease, box-shadow 200ms ease; }

.lp-faq-chev { transition: transform 200ms var(--ease-out); }
details[open] .lp-faq-chev { transform: rotate(180deg); }

@media (prefers-reduced-motion: reduce) {
  .lp-enter { animation-name: lp-fade; }
  @keyframes lp-fade { from { opacity: 0; } }
  .lp-app, .lp-app[data-on="true"] { transform: none; }
  .lp-press:active, .lp-stomp:active, .rig-dome:active { transform: none; }
}
@media (prefers-reduced-transparency: reduce) {
  .lp-head { background: #0b0b0b; backdrop-filter: none; -webkit-backdrop-filter: none; }
}
`

export interface PedalInfo {
  id: string
  model: string
  name: string
  color: string
  /** Written on the masking tape that holds the cable down on the way into this pedal. */
  tape: string
  title: string
  blurb: string
  points: string[]
  tip: string
}

export const PEDALS: PedalInfo[] = [
  {
    id: 'setlists', model: 'SL-1 · Set Builder', name: 'Setlists', color: '#fb923c', tape: '01 plan the set',
    title: 'Build the set. Know exactly how long it runs.',
    blurb: 'Drag songs into order and Riggly works out start times, the finish, key changes and the energy through the night.',
    points: ['Sections for sets, encores and breaks', 'Print it or share it with the band', 'Save it offline before you leave'],
    tip: 'Tap “Save offline” on the way to the gig. Stage mode then opens with no signal.',
  },
  {
    id: 'songs', model: 'CH-2 · Chord Driver', name: 'Songs', color: '#2dd4bf', tape: '02 learn the songs',
    title: 'Every chart, in every key, on a screen you can read.',
    blurb: 'Chords sit over the words, sorted into sections. Change key in a turn, then go to Stage mode: big text, a page at a time, turned by tap or pedal.',
    points: ['Paste a chord sheet and the sections are picked up', 'Stage mode works with a page-turner pedal', 'Works offline at the venue'],
    tip: 'Select a chord line and press ⌘⇧K (Ctrl+Shift+K) to mark it as chords in one go.',
  },
  {
    id: 'calendar', model: 'CL-3 · Date Delay', name: 'Calendar', color: '#60a5fa', tape: '03 book the dates',
    title: 'Gigs, rehearsals and deadlines in one band calendar.',
    blurb: 'Everyone sees what’s coming, from soundcheck times to the day the poster’s due, so nobody has to ask in the group chat.',
    points: ['Shows with venue, times and the setlist', 'Rehearsals and deadlines alongside', 'Mark yourself away so the band knows'],
    tip: 'Tap any day to add an event, a show, a task, or to mark yourself unavailable.',
  },
  {
    id: 'finances', model: 'FN-4 · Fair Split', name: 'Finances', color: '#facc15', tape: '04 split the money',
    title: 'The money, worked out. Fairly, in front of everyone.',
    blurb: 'Fees, costs and budgets per gig, a band fund, and splits that show each person what they’re owed and who’s paid.',
    points: ['Splits, payouts and pay-backs', 'Reports for any period, ready for your accountant', 'Each person sees what their role allows'],
    tip: 'Log every fee and expense against its show. Split then knows exactly what’s left to share.',
  },
  {
    id: 'merch', model: 'MR-5 · Merch Table', name: 'Merch', color: '#f472b6', tape: '05 sell the merch',
    title: 'Sell at the gig. Never guess what’s left.',
    blurb: 'Keep stock, sell from the table on show night and keep online orders in step, so the numbers match by the end of the night.',
    points: ['Stock by item and size', 'Pack a kit, run the stall from a phone', 'Online orders from your website'],
    tip: 'Pack a kit before the show. At the end, hand it in and the takings go straight to Finance.',
  },
  {
    id: 'workspaces', model: 'WS-6 · Channel Switcher', name: 'Workspaces', color: '#a78bfa', tape: '06 switch bands',
    title: 'One app for every band you play in.',
    blurb: 'Each band or project gets its own space with its own songs, shows, money and people. Switch channels like an amp: the whole page follows.',
    points: ['A personal space for your own gigs', 'Invite people with a link, give each a role', 'Switch in a tap, no logging out'],
    tip: 'On a laptop, press ⌘K (Ctrl+K) to switch workspace without leaving the page.',
  },
]

export function SiteHeader({ engaged, current }: { engaged?: Record<string, boolean>; current?: 'home' | 'tutorials' }) {
  return (
    <header className="lp-head sticky top-0 z-40">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-5">
        <Link href="/welcome" aria-label={`${APP_NAME} home`}><Wordmark className="text-lg" /></Link>
        {/* The signal chain: one LED per pedal, lit once the signal has reached it. Also a way to jump. */}
        <nav aria-label="Features" className="hidden items-center gap-0.5 lg:flex">
          {PEDALS.map(p => (
            <Link key={p.id} href={current === 'tutorials' ? `#${p.id}` : `/welcome#${p.id}`} className="lp-press lp-hover-soft flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12px] font-semibold text-[#fff]/70">
              <span className="lp-chain-led h-1.5 w-1.5 rounded-full" style={{ backgroundColor: !engaged || engaged[p.id] ? p.color : '#333', boxShadow: !engaged || engaged[p.id] ? `0 0 8px ${p.color}` : 'none' }} />
              {p.name}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-1">
          <Link href="/tutorials" aria-current={current === 'tutorials' ? 'page' : undefined}
            className={cn('lp-press lp-hover-soft rounded-full px-3 py-1.5 text-sm font-semibold', current === 'tutorials' ? 'text-[#fff]' : 'text-[#fff]/75')}>
            Tutorials
          </Link>
          <Link href="/login" className="lp-press lp-hover-soft hidden rounded-full px-3 py-1.5 text-sm font-semibold text-[#fff]/75 sm:block">Sign in</Link>
          <Link href="/login?mode=signup" className="lp-press lp-cta lp-color rounded-full bg-[var(--accent)] px-3.5 py-1.5 text-sm font-extrabold text-[#0b0b0b]">Get {APP_NAME}</Link>
        </div>
      </div>
    </header>
  )
}

export function SiteFooter() {
  return (
    <footer className="relative pb-10 pt-6 text-center text-xs text-[#fff]/35">
      {APP_NAME} · A rig for every gig · <Link href="/tutorials" className="underline hover:text-[#fff]/70">Tutorials</Link> · <Link href="/privacy" className="underline hover:text-[#fff]/70">Privacy and security</Link>
      {CONTACT_EMAIL && <> · <a href={`mailto:${CONTACT_EMAIL}`} className="underline hover:text-[#fff]/70">Contact</a></>}
    </footer>
  )
}

/** Dot-grid floor behind everything. */
export function Floor() {
  return <div className="pointer-events-none fixed inset-0 opacity-40" style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, #1d1d1d 1px, transparent 0)', backgroundSize: '18px 18px' }} aria-hidden />
}

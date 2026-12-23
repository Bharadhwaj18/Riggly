// Shared by the pedalboard and tutorials pages (the front page uses only SITE_CSS): the motion and hardware styles, the list of pedals (one per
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
  .lp-more:hover .lp-arrow { transform: translateX(3px); }
}
.lp-arrow { transition: transform 200ms var(--ease-out); }

/* The hero colours itself in when the band switches on: a colour change, so plain ease. */
.lp-color { transition: background-color 300ms ease, color 300ms ease, box-shadow 300ms ease; }

/* Carousels: slides glide along the row (on-screen movement, so ease-in-out); the one in the middle is in focus. */
.lp-slide { transform: translateX(var(--x)) scale(.86); opacity: 0; transition: transform 800ms var(--ease-in-out), opacity 500ms ease; will-change: transform; }
.lp-slide[data-off="side"] { opacity: .32; }
.lp-slide[data-off="center"] { transform: translateX(var(--x)); opacity: 1; }
/* The hero once Riggly is on: the sorted cards arrive just after the mess has gone, one after another. */
.lp-sorted { opacity: 0; transform: translateY(10px) scale(.96); transition: opacity 200ms ease, transform 200ms var(--ease-out); }
[data-on="true"] > .lp-sorted { opacity: 1; transform: none; transition-duration: 380ms, 520ms; transition-delay: calc(200ms + var(--i) * 70ms); }

/* The amp: its pilot light and the glow through the grille come on when the signal arrives. */
.amp-glow { opacity: 0; transition: opacity 900ms ease; }
[data-on="true"] .amp-glow { opacity: 1; }
.amp-jewel { background: radial-gradient(circle at 45% 40%, #7a1c1c, #2a0606); transition: background 200ms ease, box-shadow 400ms ease; }
[data-on="true"] .amp-jewel { background: radial-gradient(circle at 45% 40%, #ffb4b4, #ff2d2d 50%, #9b0000); box-shadow: 0 0 14px 4px rgba(255,45,45,.6); }

/* The sign-up button's plug pushes into its jack on hover. */
.lp-plug { transition: transform 220ms var(--ease-out); }
@media (hover: hover) and (pointer: fine) { .lp-cable-btn:hover .lp-plug { transform: translateX(6px); } }

/* A pedal's display: one phone screen, without the phone, scaled to fit. Screens crossfade. */
.lp-fit { --s: .78; width: calc(240px * var(--s)); height: calc(500px * var(--s)); }
@media (min-width: 640px) { .lp-fit { --s: .74; } }
.lp-fit-inner { width: 240px; height: 500px; transform: scale(var(--s)); transform-origin: 0 0; }
.lp-fit-inner > div { width: 240px; padding: 0; background: transparent; box-shadow: none; border-radius: 0; }
.lp-fit-inner > div > div { border-radius: 0; }
.lp-shot { opacity: 0; transform: scale(.97); transition: opacity 450ms ease, transform 600ms var(--ease-out); }
.lp-shot[data-on="true"] { opacity: 1; transform: none; }
@keyframes lp-progress { from { transform: scaleX(0); } to { transform: scaleX(1); } }
.lp-progress { animation: lp-progress linear both; }
.lp-dot { width: 6px; background: rgba(255,255,255,.22); transition: background-color 200ms ease, transform 200ms var(--ease-out); }
.lp-dot[data-on="true"] { background: rgba(255,255,255,.85); transform: scale(1.35); }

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
/* Until it's pressed, rings pulse out from the footswitch so it reads as the thing to press. */
.lp-stomp-ring { position: absolute; inset: -6px; border-radius: 9999px; border: 2px solid var(--accent); opacity: 0; pointer-events: none; animation: lp-ring 2s var(--ease-out) infinite; }
.lp-stomp-ring + .lp-stomp-ring { animation-delay: 1s; }
@keyframes lp-ring { 0% { transform: scale(1); opacity: .7; } 100% { transform: scale(1.55); opacity: 0; } }
.lp-stomp-hint { animation: lp-nudge 1.6s ease-in-out infinite; }
@keyframes lp-nudge { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(5px); } }

/* Pedal hardware. The dome of a stomp switch is the only part that moves. */
.rig-dome { transition: transform 120ms var(--ease-out), box-shadow 120ms var(--ease-out); }
.rig-dome:active { transform: translateY(2px); box-shadow: 0 1px 0 #3a3a3a, 0 2px 4px rgba(0,0,0,.45); transition-duration: 70ms; }
.rig-dome:focus-visible { box-shadow: 0 3px 0 #3a3a3a, 0 0 0 3px #0b0b0b, 0 0 0 5px var(--accent); }
.rig-led { background: radial-gradient(circle at 50% 60%, #5a1414, #2a0606); transition: background 120ms ease, box-shadow 220ms var(--ease-out); }
[data-on="true"] .rig-led { background: radial-gradient(circle at 50% 55%, #ff8a8a, #ff2d2d 55%, #b30000); box-shadow: 0 0 10px 3px rgba(255,45,45,.75), 0 0 26px 6px rgba(255,45,45,.35); }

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
  .lp-stomp-ring { animation: none; opacity: .5; }
  .lp-stomp-hint { animation: none; }
  /* Crossfade in place instead of sliding. */
  .lp-slide, .lp-slide[data-off="center"] { transform: translateX(-50%); transition: opacity 500ms ease; }
  .lp-slide[data-off="side"] { opacity: 0; }
  .lp-shot { transform: none; }
  .lp-sorted, [data-on="true"] > .lp-sorted { transform: none; }
}
@media (prefers-reduced-transparency: reduce) {
  .lp-head { background: #0b0b0b; backdrop-filter: none; -webkit-backdrop-filter: none; }
}
`

export interface PedalInfo {
  id: string
  name: string
  color: string
  title: string
  blurb: string
  points: string[]
  /** Shown on the tutorials page. */
  tip: string
}

export const PEDALS: PedalInfo[] = [
  {
    id: 'setlists', name: 'Setlists', color: '#fb923c',
    title: 'Put the songs in order and see how long the set runs.',
    blurb: 'Drag songs into sections like Entry or Main Set, and the estimated time updates as you go. Bulk import a list, copy songs from an old setlist, or let Suggest order line the set up the way you usually play it.',
    points: ['Stats for every set: languages, categories, keys and tempo', 'Save it offline before you leave for the venue', 'Stage mode shows one song at a time, in large type', 'Print it, or share it with the band'],
    tip: 'Tap “Save offline” while you still have signal. Stage mode then opens at the venue with none.',
  },
  {
    id: 'finances', name: 'Finances', color: '#facc15',
    title: 'Every fee and expense, logged against its show.',
    blurb: 'Each entry records who got the money or who paid, and for which show. After the gig, Split takes the costs off the fee and divides what’s left, with a share for the band fund if you keep one.',
    points: ['Balances for each person and the band fund', 'Undo a split while none of it is paid yet', 'Reports for any period, with PDF and Excel downloads and a year-end pack for your CA', 'Each role sees only the money it’s allowed to'],
    tip: 'Log the fee and every expense against the show first. Split works from those numbers.',
  },
  {
    id: 'songs', name: 'Songs', color: '#2dd4bf',
    title: 'Chord charts with the words, in whatever key the singer needs.',
    blurb: 'Paste a chord sheet from a website or import a PDF, and the verses and choruses become sections you can move around. Tap a section, the key or the tempo to edit it right there on the song page. The + and − buttons shift every chord, and saving the key keeps the new chords.',
    points: ['Reference videos for each song, tucked away until you need them', 'Search by title, artist, key or tag', 'Band notes for the capo, the ending, the dynamics', 'Edits show up for the whole band without a refresh'],
    tip: 'Select a line and press ⌘⇧K (Ctrl+Shift+K) to mark it as chords.',
  },
  {
    id: 'calendar', name: 'Calendar', color: '#60a5fa',
    title: 'Every booking, from first enquiry to the gig, on one calendar.',
    blurb: 'Track each show from Inquiry to Quotation shared, Confirmed, Advance received and Completed. Enquiries that fall through are kept under Didn’t happen, out of the way and out of the money. Shows, rehearsals, tasks and who’s unavailable share the month view, so a clash is visible before anyone confirms.',
    points: ['Change a show’s status in one tap', 'Tap a day to add an event, a show or a task', 'Reminders before every show'],
    tip: 'Tap any day to add an event, a show or a task, or to mark yourself unavailable.',
  },
  {
    id: 'merch', name: 'Merch', color: '#f472b6',
    title: 'Stock, stall sales and online orders in one place.',
    blurb: 'Pack a kit before the show and sell from a phone at the stall. When you close the kit, Riggly lines up what sold against the money handed in, and an admin approves the takings into Finance.',
    points: ['Stock by item and size', 'Share a kit with a guest who’s running the stall', 'Orders from your website come straight in, ready to ship with a tracking number'],
    tip: 'Pack a kit before the show. When it’s handed in and approved, the takings go into Finance.',
  },
  {
    id: 'workspaces', name: 'Workspaces', color: '#a78bfa',
    title: 'A separate space for each band you play in.',
    blurb: 'Every workspace has its own songs, shows, money and members, and your Personal space is visible only to you. People join with an invite link that works for 7 days.',
    points: ['Admin, Member and Guest roles', 'Alerts on your phone for new shows, tasks and payments', 'Switch from the name at the top, or with ⌘K on a laptop'],
    tip: 'On a laptop, ⌘K (Ctrl+K) switches workspace without leaving the page.',
  },
]

export function SiteHeader({ engaged, current }: { engaged?: Record<string, boolean>; current?: 'home' | 'tutorials' }) {
  return (
    <header className="lp-head sticky top-0 z-40">
      <div className="mx-auto flex h-14 max-w-6xl lg:h-16 items-center justify-between gap-4 px-4 sm:px-5 xl:max-w-[1320px] xl:px-8">
        <Link href="/welcome" aria-label={`${APP_NAME} home`}><Wordmark className="text-lg" /></Link>
        {/* The signal chain: one LED per pedal, lit once the signal has reached it. Also a way to jump. */}
        <nav aria-label="Features" className="hidden items-center gap-0.5 lg:flex">
          {PEDALS.map(p => (
            <Link key={p.id} href={current === 'tutorials' ? `#${p.id}` : `/pedalboard#${p.id}`} className="lp-press lp-hover-soft flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12px] font-semibold xl:px-3 xl:text-[14px] text-[#fff]/70">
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
      {APP_NAME} · <Link href="/tutorials" className="underline hover:text-[#fff]/70">Tutorials</Link> · <Link href="/privacy" className="underline hover:text-[#fff]/70">Privacy and security</Link>
      {CONTACT_EMAIL && <> · <a href={`mailto:${CONTACT_EMAIL}`} className="underline hover:text-[#fff]/70">Contact</a></>}
    </footer>
  )
}

import { ChevronLeft, ChevronRight, Presentation, WifiOff } from 'lucide-react'
import { SECTION_COLORS } from '@/lib/chords/blocks'

// Pictures of the app for the front page, drawn in code rather than screenshots, so they stay sharp,
// follow the app's look and never show a real band's data. The song is Amazing Grace (public domain).

const GREEN = '#7dd3a0'

function Phone({ caption, children }: { caption: string; children: React.ReactNode }) {
  return (
    <figure className="w-[250px] shrink-0 snap-center sm:w-[260px]">
      <div className="rounded-[2rem] border border-[#262626] bg-[#0f0f0f] p-2.5 shadow-[0_20px_60px_-20px_rgba(125,211,160,0.25)]">
        <div className="mx-auto mb-2 h-1.5 w-14 rounded-full bg-[#262626]" aria-hidden />
        <div className="h-[430px] overflow-hidden rounded-[1.4rem] bg-[#121212]">{children}</div>
      </div>
      <figcaption className="mt-3 text-center text-sm font-semibold text-[#a3a3a3]">{caption}</figcaption>
    </figure>
  )
}

const SETLIST: [string, string][] = [
  ['House of the Rising Sun', 'Am'],
  ['Scarborough Fair', 'Em'],
  ['Amazing Grace', 'G'],
  ['Wild Mountain Thyme', 'D'],
  ['Greensleeves', 'Am'],
  ['Danny Boy', 'C'],
]

function SetlistScreen() {
  return (
    <div className="p-4 text-left">
      <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#737373]">Friday · 8 pm</p>
      <p className="mt-1 font-display text-lg font-bold text-[#f2f2f2]">The Blue Room</p>
      <div className="mt-2 flex gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-full bg-[#0f1813] px-2 py-0.5 text-[10px] font-bold text-[#7dd3a0]">
          <WifiOff className="h-3 w-3" /> Saved offline
        </span>
        <span className="inline-flex items-center gap-1 rounded-full bg-[#1f1f1f] px-2 py-0.5 text-[10px] font-bold text-[#d4d4d4]">
          <Presentation className="h-3 w-3" /> Stage mode
        </span>
      </div>
      <ol className="mt-4 space-y-1.5">
        {SETLIST.map(([title, key], i) => (
          <li key={title} className="flex items-center gap-2.5 rounded-xl border border-[#1f1f1f] bg-[#161616] px-3 py-2">
            <span className="w-4 text-right text-xs font-bold text-[#737373]">{i + 1}</span>
            <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-[#f2f2f2]">{title}</span>
            <span className="rounded-md bg-[#1f1f1f] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#7dd3a0]">{key}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}

/** A chords-over-words line pair, as the app shows it. */
function Lines({ rows, size = 'text-[11px]' }: { rows: [string, string][]; size?: string }) {
  return (
    <pre className={`whitespace-pre font-mono leading-[1.45] ${size}`}>
      {rows.map(([chords, words], i) => (
        <span key={i} className="block [&:not(:last-child)]:mb-1.5">
          <span className="block font-bold" style={{ color: GREEN }}>{chords}</span>
          <span className="block text-[#e5e5e5]">{words}</span>
        </span>
      ))}
    </pre>
  )
}

function Card({ name, color, rows }: { name: string; color: string; rows: [string, string][] }) {
  return (
    <div className="rounded-xl border border-[#1f1f1f] bg-[#161616] px-3 py-2" style={{ borderLeft: `4px solid ${color}` }}>
      <p className="mb-1 text-[9px] font-extrabold uppercase tracking-[0.15em]" style={{ color }}>{name}</p>
      <Lines rows={rows} />
    </div>
  )
}

function SongScreen() {
  return (
    <div className="p-4 text-left">
      <p className="font-display text-lg font-bold text-[#f2f2f2]">Amazing Grace</p>
      <div className="mt-2 flex items-center gap-2 text-[11px] font-bold">
        <span className="rounded-md bg-[#1f1f1f] px-2 py-1 text-[#d4d4d4]">Key G</span>
        <span className="flex items-center gap-1 rounded-md bg-[#1f1f1f] px-1 py-0.5 text-[#d4d4d4]">
          <span className="px-1">−</span><span className="text-[#7dd3a0]">Transpose</span><span className="px-1">+</span>
        </span>
        <span className="rounded-md bg-[#1f1f1f] px-2 py-1 text-[#d4d4d4]">3/4</span>
      </div>
      <div className="mt-3 space-y-2">
        <Card name="Verse 1" color={SECTION_COLORS.blue} rows={[
          ['G          C      G', 'Amazing grace, how sweet'],
          ['             D', 'That saved a wretch'],
        ]} />
        <Card name="Verse 2" color={SECTION_COLORS.blue} rows={[
          ['G          C        G', '’Twas grace that taught'],
          ['         Em    D    G', 'And grace my fears'],
        ]} />
        <Card name="Outro" color={SECTION_COLORS.amber} rows={[['G   C   D   G', '']]} />
      </div>
    </div>
  )
}

function StageScreen() {
  return (
    <div className="flex h-full flex-col bg-black p-3 text-left">
      <div className="flex items-center justify-between text-[10px] font-bold text-[#737373]">
        <span>3 of 6 · Amazing Grace</span>
        <span>Page 1/2</span>
      </div>
      <div className="mt-3 flex-1 space-y-2.5">
        <div className="rounded-xl border border-[#1f1f1f] bg-[#0d0d0d] px-3 py-2.5" style={{ borderLeft: `4px solid ${SECTION_COLORS.blue}` }}>
          <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-[0.15em]" style={{ color: SECTION_COLORS.blue }}>Verse 1</p>
          <Lines size="text-[14px]" rows={[
            ['G        C', 'Amazing grace,'],
            ['        G', 'how sweet the sound'],
            ['           D', 'That saved a wretch'],
          ]} />
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <span className="flex h-14 items-center justify-center gap-1 rounded-xl bg-[#1a1a1a] text-[12px] font-bold text-[#d4d4d4]">
          <ChevronLeft className="h-4 w-4" /> Previous
        </span>
        <span className="flex h-14 flex-col items-center justify-center rounded-xl text-[12px] font-bold text-[#0b0b0b]" style={{ background: GREEN }}>
          <span className="flex items-center gap-1">Next <ChevronRight className="h-4 w-4" /></span>
          <span className="text-[10px] font-semibold opacity-70">Verse 2</span>
        </span>
      </div>
    </div>
  )
}

/** Three phones side by side (a swipeable row on small screens): a setlist, a song, Stage mode. */
export function AppPreviews() {
  return (
    <div className="-mx-5 flex snap-x snap-mandatory gap-5 overflow-x-auto px-5 pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:mx-0 lg:justify-center lg:overflow-visible lg:px-0">
      <Phone caption="The set, saved for the gig"><SetlistScreen /></Phone>
      <Phone caption="Chords over the words, by section"><SongScreen /></Phone>
      <Phone caption="Stage mode: big text, one tap to turn"><StageScreen /></Phone>
    </div>
  )
}

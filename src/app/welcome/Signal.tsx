'use client'

// One patch cable for the whole page. It finds every jack marked with data-jack="in" / "out" inside the
// container, in page order, and draws a single cable from each output into the next input, plugged in at
// both ends. Between an input and an output the cable runs behind the pedal, so it looks like it goes through.
//
// The signal (the lit core of the cable) follows the scroll 1:1: wherever 60% down the screen is, that's how
// far the signal has reached. When it reaches a jack whose element has data-pedal="<id>", onArrive(id) fires
// once, so a pedal's LED lights at the moment the signal gets there.
//
// On narrow screens the words for each pedal sit between one pedal and the next, so the cable runs down a
// lane at the right-hand edge instead of crossing the text. Jacks with data-lane="true" take that route.

import { useEffect, useRef, useState, type RefObject } from 'react'

interface Jack { x: number; y: number; kind: 'in' | 'out'; pedal?: string; lane: boolean; label?: string }
interface Layout { w: number; h: number; d: string; jacks: Jack[]; tapes: { x: number; y: number; r: number; text: string }[] }

const TAPE_ANGLES = [-4, 3, -2, 5, -5, 2, -3]

function build(root: HTMLElement): Layout {
  const box = root.getBoundingClientRect()
  const narrow = !window.matchMedia('(min-width: 1024px)').matches
  const jacks: Jack[] = [...root.querySelectorAll<HTMLElement>('[data-jack]')].map(el => {
    const r = el.getBoundingClientRect()
    return {
      x: r.left + r.width / 2 - box.left,
      y: r.top + r.height / 2 - box.top,
      kind: el.dataset.jack === 'in' ? 'in' : 'out',
      pedal: el.dataset.pedal,
      lane: narrow && el.dataset.lane === 'true',
      label: el.dataset.label,
    }
  })
  const lane = box.width - 9
  let d = ''
  const tapes: Layout['tapes'] = []
  jacks.forEach((j, i) => {
    if (i === 0) { d = `M${j.x} ${j.y}`; return }
    const a = jacks[i - 1]
    if (j.kind === 'out') { d += ` L${j.x} ${j.y}`; return } // through the pedal, hidden behind it
    const dy = j.y - a.y
    if (j.lane && dy > 200) {
      // Down the right-hand edge, past the words, then back in to the jack.
      d += ` C${a.x} ${a.y + 70}, ${lane} ${a.y + 20}, ${lane} ${a.y + 100}`
      d += ` L${lane} ${j.y - 100}`
      d += ` C${lane} ${j.y - 20}, ${j.x} ${j.y - 70}, ${j.x} ${j.y}`
      if (j.label) tapes.push({ x: a.x + (lane - a.x) * 0.45, y: a.y + 48, r: TAPE_ANGLES[i % TAPE_ANGLES.length], text: j.label })
    } else {
      // A cable hangs: leave one jack straight, swing across, arrive straight into the next.
      const k = Math.max(50, dy * 0.55)
      d += ` C${a.x} ${a.y + k}, ${j.x} ${j.y - k}, ${j.x} ${j.y}`
      if (j.label) {
        // Midpoint of that curve is the average of its four control points, weighted 1:3:3:1.
        const mx = (a.x + 3 * a.x + 3 * j.x + j.x) / 8
        const my = (a.y + 3 * (a.y + k) + 3 * (j.y - k) + j.y) / 8
        tapes.push({ x: mx, y: my, r: TAPE_ANGLES[i % TAPE_ANGLES.length], text: j.label })
      }
    }
  })
  return { w: box.width, h: root.scrollHeight, d, jacks, tapes }
}

export function Signal({ root, onArrive }: { root: RefObject<HTMLElement | null>; onArrive: (pedal: string) => void }) {
  const [layout, setLayout] = useState<Layout | null>(null)
  const lit = useRef<SVGPathElement>(null)
  const glow = useRef<SVGPathElement>(null)
  const arrive = useRef(onArrive)
  useEffect(() => { arrive.current = onArrive })

  // Lay the cable out, and again whenever the page changes size (fonts loading, a demo growing, rotation).
  useEffect(() => {
    const el = root.current
    if (!el) return
    let frame = 0
    const relayout = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => setLayout(build(el))) }
    relayout()
    const ro = new ResizeObserver(relayout)
    ro.observe(el)
    el.querySelectorAll('[data-jack]').forEach(j => j.parentElement && ro.observe(j.parentElement))
    document.fonts?.ready.then(relayout)
    window.addEventListener('resize', relayout)
    return () => { cancelAnimationFrame(frame); ro.disconnect(); window.removeEventListener('resize', relayout) }
  }, [root])

  // Fill the cable as the page scrolls. Written straight onto the path, no React render per scroll.
  useEffect(() => {
    const path = lit.current
    const el = root.current
    if (!path || !layout || !el) return
    const total = path.getTotalLength()
    const samples: { len: number; y: number }[] = []
    for (let len = 0; len <= total; len += 6) samples.push({ len, y: path.getPointAtLength(len).y })
    samples.push({ len: total, y: path.getPointAtLength(total).y })
    // How far along the cable each pedal's input jack is.
    const stops = layout.jacks.filter(j => j.kind === 'in' && j.pedal).map(j => {
      const s = samples.find(p => p.y >= j.y - 2) ?? samples[samples.length - 1]
      return { pedal: j.pedal!, len: s.len }
    })
    const fired = new Set<string>()
    let frame = 0
    const paint = () => {
      frame = 0
      const top = el.getBoundingClientRect().top
      const reach = window.innerHeight * 0.6 - top
      let len = 0
      // Furthest point along the cable that's above the reach line (the cable only ever heads down the page).
      for (const s of samples) { if (s.y <= reach) len = s.len; else if (s.y > reach + 400) break }
      const off = String(total - len)
      path.style.strokeDashoffset = off
      if (glow.current) glow.current.style.strokeDashoffset = off
      for (const s of stops) if (len >= s.len && !fired.has(s.pedal)) { fired.add(s.pedal); arrive.current(s.pedal) }
    }
    path.style.strokeDasharray = String(total)
    if (glow.current) glow.current.style.strokeDasharray = String(total)
    paint()
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(paint) }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame) }
  }, [layout, root])

  if (!layout) return null
  const { w, h, d, jacks, tapes } = layout
  return (
    <svg className="pointer-events-none absolute left-0 top-0 z-0" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
      {/* The cable: jacket, body, a faint sheen */}
      <path d={d} fill="none" stroke="#050505" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
      <path d={d} fill="none" stroke="#222" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      <path d={d} fill="none" stroke="#fff" strokeOpacity=".07" strokeWidth="2" strokeLinecap="round" transform="translate(-1.5 -1)" />
      {/* The signal */}
      <path ref={glow} d={d} fill="none" stroke="var(--accent)" strokeOpacity=".22" strokeWidth="9" strokeLinecap="round" className="lp-color" />
      <path ref={lit} d={d} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" className="lp-color" />
      {/* Plugs at every jack: boot, then the metal sleeve going into the socket */}
      {jacks.map((j, i) => {
        const up = j.kind === 'in' ? -1 : 1 // an input is entered from above, an output leaves below
        const boot = j.kind === 'in' ? j.y - 30 : j.y + 8
        return (
          <g key={i}>
            <rect x={j.x - 8} y={boot} width="16" height="22" rx="4" fill="#1b1b1b" stroke="#000" strokeWidth="1" />
            <rect x={j.x - 8} y={boot} width="5" height="22" rx="2.5" fill="#fff" fillOpacity=".08" />
            <rect x={j.x - 5.5} y={j.kind === 'in' ? j.y - 9 : j.y + 1} width="11" height="8" fill="url(#sig-metal)" />
            <line x1={j.x - 8} x2={j.x + 8} y1={boot + (up < 0 ? 6 : 16)} y2={boot + (up < 0 ? 6 : 16)} stroke="#000" strokeOpacity=".6" />
          </g>
        )
      })}
      {/* Masking tape holding the cable down, labelled in marker */}
      {tapes.map((t, i) => (
        <g key={`t${i}`} transform={`translate(${t.x} ${t.y}) rotate(${t.r})`}>
          <rect x={-62} y={-14} width="124" height="28" fill="#000" fillOpacity=".3" transform="translate(1 3)" />
          <rect x={-62} y={-14} width="124" height="28" fill="#e6dfca" />
          <rect x={-62} y={-14} width="124" height="9" fill="#fff" fillOpacity=".2" />
          <text x="0" y="5" textAnchor="middle" fontSize="13" fontWeight="700" fontStyle="italic" fill="#1d1b16" className="font-display">{t.text}</text>
        </g>
      ))}
      <defs>
        <linearGradient id="sig-metal" x1="0" x2="1">
          <stop offset="0" stopColor="#6b6b6b" /><stop offset=".35" stopColor="#f2f2f2" /><stop offset="1" stopColor="#7a7a7a" />
        </linearGradient>
      </defs>
    </svg>
  )
}

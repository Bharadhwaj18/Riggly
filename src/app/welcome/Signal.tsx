'use client'

// One patch cable for the whole page. It finds every jack marked with data-jack="in" / "out" inside the
// container, in page order, and draws a single cable from each output into the next input, plugged in at
// both ends. Between an input and an output the cable runs behind the pedal, so it looks like it goes through.
//
// As the page scrolls, the point 60% down the screen is how far the signal has got, and the cable lights up
// that far. When it passes a jack whose
// element has data-pedal="<id>", onArrive(id) fires once, so that pedal's LED lights as you reach it.
//
// On narrow screens the words for each pedal sit between one pedal and the next, so the cable runs down a
// lane at the right-hand edge instead of crossing the text. Jacks with data-lane="true" take that route.

import { useEffect, useRef, useState, type RefObject } from 'react'

interface Jack { x: number; y: number; kind: 'in' | 'out'; pedal?: string; lane: boolean }
interface Layout { w: number; h: number; d: string; jacks: Jack[] }

/** How far the plug sticks out of the jack: the cable starts where the plug's boot ends. */
const PLUG = 46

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
    }
  })
  const W = box.width
  const lane = W - 9
  const clampX = (x: number) => Math.min(W - 24, Math.max(24, x))
  // The cable runs from the end of one plug to the end of the next; inside a pedal it's hidden behind it.
  const end = (j: Jack) => ({ x: j.x, y: j.kind === 'in' ? j.y - PLUG : j.y + PLUG })
  /** A full turn of slack: arriving at the bottom of a circle heading `dir`, round, and out the same way. */
  const loop = (r: number, dir: number) => ` a${r} ${r} 0 1 ${dir > 0 ? 0 : 1} 0 ${-2 * r} a${r} ${r} 0 1 ${dir > 0 ? 0 : 1} 0 ${2 * r}`
  let d = ''
  let run = 0
  jacks.forEach((j, i) => {
    const p = end(j)
    if (i === 0) { d = `M${p.x} ${p.y}`; return }
    const a = end(jacks[i - 1])
    if (j.kind === 'out') { d += ` L${p.x} ${p.y}`; return }
    const dy = p.y - a.y
    const coil = run++ % 2 === 0
    const dir = Math.abs(p.x - a.x) > 30 ? Math.sign(p.x - a.x) : (run % 2 ? 1 : -1)
    if (j.lane && dy > 200) {
      // Phones: a turn of slack just under the pedal, then down the right-hand edge past the words.
      const r = 16
      const bx = Math.min(lane - 46, a.x + 64), by = a.y + 58
      if (coil) d += ` C${a.x} ${a.y + 40}, ${bx - 40} ${by}, ${bx} ${by}` + loop(r, 1) + ` C${bx + 30} ${by}, ${lane} ${by - 6}, ${lane} ${by + 54}`
      else d += ` C${a.x} ${a.y + 70}, ${lane} ${a.y + 10}, ${lane} ${a.y + 100}`
      d += ` L${lane} ${p.y - 90}`
      d += ` C${lane} ${p.y - 10}, ${p.x} ${p.y - 60}, ${p.x} ${p.y}`
    } else if (coil) {
      // Leave the plug, swing out, make a loose loop half way, then sweep round into the next plug.
      const r = 26
      const bx = clampX((a.x + p.x) / 2 + dir * 30), by = a.y + dy * 0.55
      d += ` C${a.x} ${a.y + dy * 0.45}, ${bx - dir * 150} ${by}, ${bx} ${by}` + loop(r, dir)
      d += ` C${bx + dir * 150} ${by}, ${p.x} ${p.y - dy * 0.4}, ${p.x} ${p.y}`
    } else {
      // Overshoot past the next plug and come back to it, like slack lying on the board.
      const vx = clampX(p.x + dir * 110), vy = a.y + dy * 0.6
      d += ` C${a.x} ${a.y + dy * 0.5}, ${vx} ${vy - dy * 0.35}, ${vx} ${vy}`
      d += ` C${vx} ${vy + dy * 0.25}, ${p.x} ${p.y - dy * 0.3}, ${p.x} ${p.y}`
    }
  })
  return { w: box.width, h: root.scrollHeight, d, jacks }
}

export function Signal({ root, onArrive }: { root: RefObject<HTMLElement | null>; onArrive: (pedal: string) => void }) {
  const [layout, setLayout] = useState<Layout | null>(null)
  const cable = useRef<SVGPathElement>(null)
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

  // Follow the scroll and light each pedal as the signal reaches it. No React render per scroll.
  useEffect(() => {
    const path = cable.current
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
      if (lit.current) lit.current.style.strokeDashoffset = off
      if (glow.current) glow.current.style.strokeDashoffset = off
      for (const s of stops) if (len >= s.len && !fired.has(s.pedal)) { fired.add(s.pedal); arrive.current(s.pedal) }
    }
    for (const p of [lit.current, glow.current]) if (p) p.style.strokeDasharray = String(total)
    paint()
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(paint) }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame) }
  }, [layout, root])

  if (!layout) return null
  const { w, h, d, jacks } = layout
  return (
    <svg className="pointer-events-none absolute left-0 top-0 z-0" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
      <defs>
        <filter id="cab-glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3" /></filter>
        <filter id="cab-shadow" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="4" /></filter>
        {/* Nickel plug shell: bright down the middle, dark at the edges, like a polished cylinder */}
        <linearGradient id="cab-chrome" x1="0" x2="1">
          <stop offset="0" stopColor="#4d4d4d" /><stop offset=".18" stopColor="#bdbdbd" /><stop offset=".38" stopColor="#ffffff" />
          <stop offset=".55" stopColor="#d9d9d9" /><stop offset=".8" stopColor="#7a7a7a" /><stop offset="1" stopColor="#3a3a3a" />
        </linearGradient>
        <linearGradient id="cab-rubber" x1="0" x2="1">
          <stop offset="0" stopColor="#050505" /><stop offset=".3" stopColor="#2c2c2c" /><stop offset=".45" stopColor="#3a3a3a" />
          <stop offset=".7" stopColor="#151515" /><stop offset="1" stopColor="#030303" />
        </linearGradient>
        {/* Diamond knurling: two fine sets of grooves crossing */}
        <pattern id="cab-knurl-a" width="1.8" height="1.8" patternUnits="userSpaceOnUse" patternTransform="rotate(40)">
          <rect width=".7" height="1.8" fill="#000" fillOpacity=".3" />
        </pattern>
        <pattern id="cab-knurl-b" width="1.8" height="1.8" patternUnits="userSpaceOnUse" patternTransform="rotate(-40)">
          <rect width=".7" height="1.8" fill="#000" fillOpacity=".3" />
        </pattern>
      </defs>

      {/* The cable: a soft shadow on the floor, then a round rubber jacket (dark rim, body, a lit top edge) */}
      <path d={d} fill="none" stroke="#000" strokeOpacity=".55" strokeWidth="9" strokeLinecap="round" filter="url(#cab-shadow)" transform="translate(4 8)" />
      <path d={d} fill="none" stroke="#020202" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
      <path ref={cable} d={d} fill="none" stroke="#1d1d1d" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d={d} fill="none" stroke="#2e2e2e" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" transform="translate(-0.8 -0.8)" />
      <path d={d} fill="none" stroke="#fff" strokeOpacity=".16" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" transform="translate(-1.6 -1.4)" />
      {/* The signal: lights the cable up as far as you've scrolled */}
      <path ref={glow} d={d} fill="none" stroke="var(--accent)" strokeOpacity=".28" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" filter="url(#cab-glow)" style={{ strokeDasharray: 1e6, strokeDashoffset: 1e6 }} />
      <path ref={lit} d={d} fill="none" stroke="var(--accent)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" style={{ strokeDasharray: 1e6, strokeDashoffset: 1e6 }} />

      {/* A straight 1/4" plug in every jack, drawn pointing down from the jack, flipped for inputs */}
      {jacks.map((j, i) => (
        <g key={i} transform={`translate(${j.x} ${j.y})${j.kind === 'in' ? ' scale(1 -1)' : ''}`}>
          <rect x="-12" y="6" width="24" height="44" rx="6" fill="#000" fillOpacity=".5" filter="url(#cab-shadow)" transform="translate(3 6)" />
          {/* Metal shell coming out of the jack nut, with a seam and a knurled grip */}
          <rect x="-8" y="0" width="16" height="24" rx="2" fill="url(#cab-chrome)" />
          <rect x="-8" y="8" width="16" height="10" fill="url(#cab-knurl-a)" />
          <rect x="-8" y="8" width="16" height="10" fill="url(#cab-knurl-b)" />
          <rect x="-8" y="5.5" width="16" height="1.2" fill="#000" fillOpacity=".45" />
          <rect x="-8" y="19" width="16" height="1.2" fill="#000" fillOpacity=".45" />
          <rect x="-8.5" y="22" width="17" height="3" rx="1.5" fill="url(#cab-chrome)" />
          {/* Rubber strain relief, tapering into the cable, with ribs */}
          <path d="M-7.5 25 L7.5 25 L5 46 Q0 47.5 -5 46 Z" fill="url(#cab-rubber)" />
          {[30, 34, 38, 42].map(y => <rect key={y} x={-7 + (y - 25) * 0.11} y={y} width={14 - (y - 25) * 0.22} height="1" fill="#000" fillOpacity=".6" />)}
        </g>
      ))}
    </svg>
  )
}

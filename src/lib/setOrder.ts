// A running order for a setlist, built only from the band's own past setlists (no AI).
//
// Within each section (songs never move between sections):
//  - the first section starts with the song you most often open with
//  - the last section ends with the song you most often close with
//  - each next song is the one that best follows the song before it:
//      how often it came straight after it before, a close key, a similar tempo,
//      and an energy shape that builds towards the end
// Every song gets a one-line reason for where it landed.

import { energyOf, keyDistance, type HistoryRow, type SuggestSong } from './suggest'

export interface OrderItem<T extends SuggestSong> {
  song: T
  section: string | null
}

export interface OrderedItem<T extends SuggestSong> extends OrderItem<T> {
  reason: string
}

interface Stats {
  opens: Map<string, number>
  closes: Map<string, number>
  /** "a>b" → times b came straight after a. */
  follows: Map<string, number>
}

function historyStats(history: HistoryRow[]): Stats {
  const sets = new Map<string, HistoryRow[]>()
  for (const r of history) {
    const list = sets.get(r.setlist_id) ?? []
    list.push(r)
    sets.set(r.setlist_id, list)
  }
  const opens = new Map<string, number>()
  const closes = new Map<string, number>()
  const follows = new Map<string, number>()
  const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1)
  for (const list of sets.values()) {
    if (list.length < 2) continue
    list.sort((a, b) => a.position - b.position)
    bump(opens, list[0].song_id)
    bump(closes, list[list.length - 1].song_id)
    for (let i = 1; i < list.length; i++) bump(follows, `${list[i - 1].song_id}>${list[i].song_id}`)
  }
  return { opens, closes, follows }
}

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`)

/** How well `next` follows `prev`, and why. `progress` is 0 at the start of the whole set, 1 at the end. */
function fit<T extends SuggestSong>(prev: T, next: T, stats: Stats, progress: number): { score: number; reason: string } {
  const parts: { score: number; reason: string }[] = []
  const f = stats.follows.get(`${prev.id}>${next.id}`) ?? 0
  if (f) parts.push({ score: 4 + 2 * Math.min(f, 4), reason: `Came after ${prev.title} ${times(f)} before` })
  const kd = keyDistance(prev.song_key, next.song_key)
  if (kd !== null) parts.push(kd <= 1
    ? { score: 2 - kd, reason: kd === 0 ? `Same key as ${prev.title}` : `Close key to ${prev.title}` }
    : { score: -0.6 * (kd - 1), reason: '' })
  if (prev.bpm && next.bpm) {
    const d = Math.abs(prev.bpm - next.bpm)
    parts.push(d <= 12 ? { score: 1.5 - d / 12, reason: `Similar tempo to ${prev.title}` } : { score: -Math.min(d - 12, 60) / 30, reason: '' })
  }
  // Energy: settle in the middle, build towards the end.
  const e = energyOf(next)
  const target = progress < 0.25 ? 0.5 : progress < 0.65 ? 0 : 1
  parts.push({ score: -Math.abs(target - e), reason: e === 1 && progress >= 0.65 ? 'Keeps the energy up for the finish' : e === -1 && progress >= 0.25 && progress < 0.65 ? 'A slower one mid-set' : '' })
  const score = parts.reduce((s, p) => s + p.score, 0)
  const best = parts.filter(p => p.reason).sort((a, b) => b.score - a.score)[0]
  return { score, reason: best && best.score > 0 ? best.reason : 'Fits here' }
}

export function suggestOrder<T extends SuggestSong>(items: OrderItem<T>[], history: HistoryRow[]): OrderedItem<T>[] {
  if (items.length < 2) return items.map(i => ({ ...i, reason: 'Fits here' }))
  const stats = historyStats(history)
  // Sections in the order they first appear.
  const sections: (string | null)[] = []
  for (const i of items) if (!sections.includes(i.section)) sections.push(i.section)

  const total = items.length
  const out: OrderedItem<T>[] = []
  let prev: T | null = null

  sections.forEach((section, si) => {
    const pool = items.filter(i => i.section === section).map(i => i.song)
    const isFirst = si === 0
    const isLast = si === sections.length - 1

    // Hold back the usual closer for the very end.
    let closer: T | null = null
    if (isLast && pool.length > 1) {
      const c = [...pool].sort((a, b) => (stats.closes.get(b.id) ?? 0) - (stats.closes.get(a.id) ?? 0))[0]
      if ((stats.closes.get(c.id) ?? 0) > 0) { closer = c; pool.splice(pool.indexOf(c), 1) }
    }

    while (pool.length) {
      let pick: T
      let reason: string
      if (isFirst && !prev) {
        // Opener: most often first before, else the liveliest.
        pick = [...pool].sort((a, b) => ((stats.opens.get(b.id) ?? 0) - (stats.opens.get(a.id) ?? 0)) || (energyOf(b) - energyOf(a)))[0]
        const n = stats.opens.get(pick.id) ?? 0
        reason = n ? `You've opened with this ${times(n)}` : energyOf(pick) === 1 ? 'An upbeat opener' : 'Opens the set'
      } else {
        const p = prev ?? pool[0]
        const progress = out.length / Math.max(1, total - 1)
        let best: { song: T; score: number; reason: string } | null = null
        for (const s of pool) {
          if (s === p) continue
          const r = fit(p, s, stats, progress)
          if (!best || r.score > best.score) best = { song: s, ...r }
        }
        if (!best) { pick = pool[0]; reason = 'Fits here' } else { pick = best.song; reason = prev ? best.reason : 'Starts this section' }
      }
      pool.splice(pool.indexOf(pick), 1)
      out.push({ song: pick, section, reason })
      prev = pick
    }
    if (closer) {
      const n = stats.closes.get(closer.id) ?? 0
      out.push({ song: closer, section, reason: `You've closed with this ${times(n)}` })
      prev = closer
    }
  })
  return out
}

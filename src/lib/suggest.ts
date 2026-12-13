// Song suggestions for a setlist, built only from the band's own history (no outside data, no AI).
//
// Each song not yet in the set gets a score from a few signals, and the strongest one becomes its
// one-line reason:
//  - played together before: past setlists that had this song and songs already in this set
//  - comes next: how often it directly followed the set's last song (or opened a set, for an empty one)
//  - same kind of show: played at other shows of this format (College Gig, Wedding...)
//  - flows well: a key close to the last song's on the circle of fifths, a similar tempo
//  - staple: how many setlists it's been in
//  - mood chips change the weighting: energy up, slow it down, not played lately
// Songs without a chart or flagged as needing work are pushed down (and say so).

export type Mood = 'none' | 'up' | 'down' | 'fresh'

export interface SuggestSong {
  id: string
  title: string
  song_key: string | null
  bpm: number | null
  tags?: string[] | null
  chord_chart?: string | null
}

/** One song's place in a past setlist. */
export interface HistoryRow {
  setlist_id: string
  song_id: string
  position: number
  needs_work?: boolean | null
}

export interface Suggestion<T extends SuggestSong> {
  song: T
  score: number
  /** The main reason, one short line. */
  reason: string
  /** Something to know before adding it ("No chart", "Needs work"). */
  warning: string | null
}

const KEY_INDEX: Record<string, number> = {
  C: 0, 'B#': 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, Fb: 4, F: 5, 'E#': 5,
  'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11, Cb: 11,
}

/** A key's place on the circle of fifths (0-11), minor keys as their relative major. Null if unreadable. */
export function fifthsOf(key: string | null | undefined): number | null {
  const m = key?.trim().replace(/♯/g, '#').replace(/♭/g, 'b').match(/^([A-G][#b]?)\s*(m(?!aj)|min|minor)?/i)
  if (!m) return null
  const root = KEY_INDEX[m[1][0].toUpperCase() + m[1].slice(1)]
  if (root === undefined) return null
  const major = m[2] ? (root + 3) % 12 : root
  return (major * 7) % 12
}

/** Steps apart on the circle of fifths (0-6), or null when either key is unreadable. */
export function keyDistance(a: string | null | undefined, b: string | null | undefined): number | null {
  const x = fifthsOf(a)
  const y = fifthsOf(b)
  if (x === null || y === null) return null
  const d = Math.abs(x - y)
  return Math.min(d, 12 - d)
}

const HIGH = /\b(high[ -]?energy|energetic|party|dance|fast|upbeat|banger|peppy)\b/i
const LOW = /\b(slow|ballad|soft|acoustic|chill|mellow|calm|romantic)\b/i

/** -1 low, 0 unknown/medium, 1 high. Tags win over BPM. */
export function energyOf(song: Pick<SuggestSong, 'bpm' | 'tags'>): number {
  const tags = (song.tags ?? []).join(' ')
  if (HIGH.test(tags)) return 1
  if (LOW.test(tags)) return -1
  if (!song.bpm) return 0
  if (song.bpm >= 120) return 1
  if (song.bpm <= 85) return -1
  return 0
}

const MONTH = new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })

export function suggestForSetlist<T extends SuggestSong>(input: {
  songs: T[]
  /** Songs in this set, in order. */
  current: string[]
  /** Every other setlist's songs. */
  history: HistoryRow[]
  /** Each past setlist's date ('YYYY-MM-DD'), when it has one. */
  setlistDates?: Record<string, string | null>
  /** Each past setlist's show format, and this set's: songs played at the same kind of show get a boost. */
  setlistFormats?: Record<string, string | null>
  format?: string | null
  mood?: Mood
  /** 'YYYY-MM-DD'. */
  today: string
  limit?: number
}): Suggestion<T>[] {
  const { songs, current, history, setlistDates = {}, setlistFormats = {}, format = null, mood = 'none', today } = input
  const byId = new Map(songs.map(s => [s.id, s]))
  const inSet = new Set(current)
  const last = current.length ? byId.get(current[current.length - 1]) : undefined

  // Past setlists as ordered song lists.
  const sets = new Map<string, HistoryRow[]>()
  for (const r of history) {
    const list = sets.get(r.setlist_id) ?? []
    list.push(r)
    sets.set(r.setlist_id, list)
  }
  for (const list of sets.values()) list.sort((a, b) => a.position - b.position)

  const plays = new Map<string, number>()
  const together = new Map<string, Map<string, number>>() // candidate -> current song -> sets shared
  const after = new Map<string, number>() // candidate -> times right after the last song
  const opens = new Map<string, number>()
  const lastPlayed = new Map<string, string>()
  const latestNeedsWork = new Map<string, { date: string; flag: boolean }>()
  const sameFormat = new Map<string, number>() // candidate -> setlists of this show format it was in
  const fmt = format?.trim().toLowerCase() || null

  for (const [setId, list] of sets) {
    const ids = list.map(r => r.song_id)
    const date = setlistDates[setId] ?? ''
    const shared = ids.filter(id => inSet.has(id))
    const isSameFormat = !!fmt && setlistFormats[setId]?.trim().toLowerCase() === fmt
    list.forEach((r, i) => {
      plays.set(r.song_id, (plays.get(r.song_id) ?? 0) + 1)
      if (isSameFormat) sameFormat.set(r.song_id, (sameFormat.get(r.song_id) ?? 0) + 1)
      if (i === 0) opens.set(r.song_id, (opens.get(r.song_id) ?? 0) + 1)
      if (date && (lastPlayed.get(r.song_id) ?? '') < date) lastPlayed.set(r.song_id, date)
      const nw = latestNeedsWork.get(r.song_id)
      if (!nw || date >= nw.date) latestNeedsWork.set(r.song_id, { date, flag: !!r.needs_work })
      if (last && i > 0 && ids[i - 1] === last.id) after.set(r.song_id, (after.get(r.song_id) ?? 0) + 1)
      if (shared.length && !inSet.has(r.song_id)) {
        const m = together.get(r.song_id) ?? new Map<string, number>()
        for (const s of shared) m.set(s, (m.get(s) ?? 0) + 1)
        together.set(r.song_id, m)
      }
    })
  }

  const lastEnergy = last ? energyOf(last) : 0
  const daysSince = (date: string | undefined) =>
    date ? Math.max(0, Math.round((Date.parse(today) - Date.parse(date)) / 86_400_000)) : null

  const out: Suggestion<T>[] = []
  for (const song of songs) {
    if (inSet.has(song.id)) continue
    const parts: { score: number; reason: string }[] = []
    const p = plays.get(song.id) ?? 0

    const tog = together.get(song.id)
    if (tog) {
      let best = ''
      let bestN = 0
      let total = 0
      for (const [sid, n] of tog) { total += n; if (n > bestN) { bestN = n; best = sid } }
      const partner = byId.get(best)?.title ?? 'songs in this set'
      parts.push({ score: 3 * Math.min(1, total / Math.max(2, p)) + 0.4 * Math.min(bestN, 5), reason: `Often played with ${partner}` })
    }
    const nx = after.get(song.id) ?? 0
    if (nx && last) parts.push({ score: 2 + 1.2 * Math.min(nx, 4), reason: `Often comes after ${last.title}` })
    const op = opens.get(song.id) ?? 0
    if (!current.length && op) parts.push({ score: 1.5 + 0.8 * Math.min(op, 4), reason: `Often opens your sets` })

    const sf = sameFormat.get(song.id) ?? 0
    if (sf) parts.push({ score: 1.5 + 0.7 * Math.min(sf, 4), reason: `In ${sf} past ${sf === 1 ? 'set' : 'sets'} for ${format}` })

    if (last) {
      const d = keyDistance(last.song_key, song.song_key)
      if (d === 0) parts.push({ score: 1.2, reason: `Same key as ${last.title}` })
      else if (d === 1) parts.push({ score: 0.8, reason: `Key flows from ${last.title}` })
      if (last.bpm && song.bpm && Math.abs(last.bpm - song.bpm) <= 8 && mood === 'none') parts.push({ score: 0.6, reason: `Similar tempo to ${last.title}` })
    }

    if (p) parts.push({ score: 0.5 * Math.log2(1 + p), reason: `In ${p} of your setlists` })

    const energy = energyOf(song)
    if (mood === 'up' && energy > 0 && energy >= lastEnergy) parts.push({ score: 4, reason: song.bpm ? `Lifts the energy (${song.bpm} BPM)` : 'Lifts the energy' })
    if (mood === 'down' && energy < 0) parts.push({ score: 4, reason: song.bpm ? `Brings it down (${song.bpm} BPM)` : 'Brings it down' })
    if (mood === 'up' && energy < 0) parts.push({ score: -4, reason: '' })
    if (mood === 'down' && energy > 0) parts.push({ score: -4, reason: '' })
    if (mood === 'fresh') {
      const days = daysSince(lastPlayed.get(song.id))
      if (days === null) parts.push({ score: p ? 0 : 1.5, reason: 'Not in a setlist yet' })
      else if (days >= 60) parts.push({ score: 1.5 + Math.min(days / 120, 2), reason: `Not played since ${MONTH.format(new Date(lastPlayed.get(song.id)!))}` })
      else parts.push({ score: -1.5, reason: '' })
    }

    let warning: string | null = null
    if (latestNeedsWork.get(song.id)?.flag) { parts.push({ score: -1.5, reason: '' }); warning = 'Needs work' }
    if (!song.chord_chart?.trim()) { parts.push({ score: -1, reason: '' }); warning = warning ? `${warning} · No chart` : 'No chart' }

    const score = parts.reduce((s, x) => s + x.score, 0)
    const top = parts.filter(x => x.reason).sort((a, b) => b.score - a.score)[0]
    out.push({ song, score, reason: top?.reason ?? 'Not in a setlist yet', warning })
  }

  out.sort((a, b) => b.score - a.score || a.song.title.localeCompare(b.song.title))
  return input.limit ? out.slice(0, input.limit) : out
}

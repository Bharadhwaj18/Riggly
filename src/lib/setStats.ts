// A setlist's songs grouped by language and by category, with how many have a chord chart.
// Both come from the songs' tags: a tag that names a language is a language, everything else a category.

import { keyDistance } from './suggest'

const LANGUAGES = new Set([
  'kannada', 'hindi', 'telugu', 'tamil', 'malayalam', 'english', 'sanskrit', 'marathi', 'bengali', 'punjabi',
  'gujarati', 'urdu', 'konkani', 'tulu', 'odia', 'assamese', 'nepali', 'sindhi', 'kashmiri', 'rajasthani',
  'bhojpuri', 'spanish', 'french', 'arabic', 'korean', 'japanese', 'instrumental',
])

export const isLanguageTag = (tag: string) => LANGUAGES.has(tag.trim().toLowerCase())

export interface StatSong {
  id: string
  title: string
  tags: string[] | null
  charted: boolean
  needsWork: boolean
  songKey?: string | null
  bpm?: number | null
}

export interface StatGroup {
  name: string
  songs: StatSong[]
  charted: number
}

export interface SetStats {
  total: number
  charted: number
  needsWork: number
  languages: StatGroup[]
  categories: StatGroup[]
  /** Songs with no language tag / no category tag. */
  noLanguage: StatSong[]
  noCategory: StatSong[]
}

function group(songs: StatSong[], pick: (tag: string) => boolean): { groups: StatGroup[]; none: StatSong[] } {
  const map = new Map<string, StatGroup>()
  const none: StatSong[] = []
  for (const s of songs) {
    const tags = [...new Set((s.tags ?? []).map(t => t.trim()).filter(t => t && pick(t)))]
    if (!tags.length) { none.push(s); continue }
    for (const t of tags) {
      const key = t.toLowerCase()
      const g = map.get(key) ?? { name: t, songs: [], charted: 0 }
      g.songs.push(s)
      if (s.charted) g.charted++
      map.set(key, g)
    }
  }
  return { groups: [...map.values()].sort((a, b) => b.songs.length - a.songs.length || a.name.localeCompare(b.name)), none }
}

export function setStats(songs: StatSong[]): SetStats {
  const lang = group(songs, isLanguageTag)
  const cat = group(songs, t => !isLanguageTag(t))
  return {
    total: songs.length,
    charted: songs.filter(s => s.charted).length,
    needsWork: songs.filter(s => s.needsWork).length,
    languages: lang.groups,
    categories: cat.groups,
    noLanguage: lang.none,
    noCategory: cat.none,
  }
}

export interface TempoBand { name: string; songs: StatSong[] }

export interface KeyTempoStats {
  /** Songs per key, most common first; songs with no key are left out (see noKey). */
  keys: StatGroup[]
  noKey: StatSong[]
  /** Slow (85 BPM or less), mid, fast (120 or more), in that order. */
  bands: TempoBand[]
  noBpm: StatSong[]
  avgBpm: number | null
  minBpm: number | null
  maxBpm: number | null
  /** Songs back to back whose keys are far apart (4+ steps on the circle of fifths), in set order. */
  jumps: { from: StatSong; to: StatSong; steps: number }[]
}

export function keyTempoStats(songs: StatSong[]): KeyTempoStats {
  const keyMap = new Map<string, StatGroup>()
  const noKey: StatSong[] = []
  for (const s of songs) {
    const k = s.songKey?.trim()
    if (!k) { noKey.push(s); continue }
    const g = keyMap.get(k) ?? { name: k, songs: [], charted: 0 }
    g.songs.push(s)
    if (s.charted) g.charted++
    keyMap.set(k, g)
  }
  const withBpm = songs.filter(s => s.bpm)
  const bpms = withBpm.map(s => s.bpm as number)
  const jumps: KeyTempoStats['jumps'] = []
  for (let i = 1; i < songs.length; i++) {
    const d = keyDistance(songs[i - 1].songKey, songs[i].songKey)
    if (d !== null && d >= 4) jumps.push({ from: songs[i - 1], to: songs[i], steps: d })
  }
  return {
    keys: [...keyMap.values()].sort((a, b) => b.songs.length - a.songs.length || a.name.localeCompare(b.name)),
    noKey,
    bands: [
      { name: 'Slow · 85 BPM or less', songs: withBpm.filter(s => (s.bpm as number) <= 85) },
      { name: 'Mid · 86–119 BPM', songs: withBpm.filter(s => (s.bpm as number) > 85 && (s.bpm as number) < 120) },
      { name: 'Fast · 120 BPM or more', songs: withBpm.filter(s => (s.bpm as number) >= 120) },
    ],
    noBpm: songs.filter(s => !s.bpm),
    avgBpm: bpms.length ? Math.round(bpms.reduce((a, b) => a + b, 0) / bpms.length) : null,
    minBpm: bpms.length ? Math.min(...bpms) : null,
    maxBpm: bpms.length ? Math.max(...bpms) : null,
    jumps,
  }
}

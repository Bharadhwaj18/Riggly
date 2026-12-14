// A setlist's songs grouped by language and by category, with how many have a chord chart.
// Both come from the songs' tags: a tag that names a language is a language, everything else a category.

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

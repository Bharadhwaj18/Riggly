import { describe, expect, it } from 'vitest'
import { energyOf, keyDistance, suggestForSetlist, type HistoryRow } from './suggest'

const song = (id: string, extra: Partial<{ song_key: string; bpm: number; tags: string[]; chord_chart: string }> = {}) =>
  ({ id, title: id.toUpperCase(), song_key: extra.song_key ?? null, bpm: extra.bpm ?? null, tags: extra.tags ?? [], chord_chart: extra.chord_chart ?? '[C]x' })
const set = (id: string, ids: string[]): HistoryRow[] => ids.map((song_id, position) => ({ setlist_id: id, song_id, position }))

describe('keys and energy', () => {
  it('measures keys on the circle of fifths, minors as their relative major', () => {
    expect(keyDistance('C', 'G')).toBe(1)
    expect(keyDistance('Am', 'C')).toBe(0)
    expect(keyDistance('C', 'F#')).toBe(6)
    expect(keyDistance('?', 'C')).toBeNull()
  })
  it('lets tags beat BPM', () => {
    expect(energyOf({ bpm: 70, tags: ['Party'] })).toBe(1)
    expect(energyOf({ bpm: 130, tags: [] })).toBe(1)
    expect(energyOf({ bpm: 130, tags: ['ballad'] })).toBe(-1)
  })
})

describe('suggestForSetlist', () => {
  const songs = [song('a', { song_key: 'G', bpm: 100 }), song('b', { song_key: 'D', bpm: 128 }), song('c', { song_key: 'F#', bpm: 70 }), song('d', { chord_chart: '' })]
  const history = [...set('s1', ['a', 'b', 'c']), ...set('s2', ['a', 'b']), ...set('s3', ['c', 'a'])]

  it('puts what usually comes next first, and says why', () => {
    const [top] = suggestForSetlist({ songs, current: ['a'], history, today: '2026-12-13' })
    expect(top.song.id).toBe('b')
    expect(top.reason).toMatch(/after A|played with A/)
  })
  it('suggests openers for an empty set', () => {
    const [top] = suggestForSetlist({ songs, current: [], history, today: '2026-12-13' })
    expect(top.reason).toBe('Often opens your sets')
  })
  it('never suggests songs already in the set, and flags songs with no chart', () => {
    const res = suggestForSetlist({ songs, current: ['a'], history, today: '2026-12-13' })
    expect(res.map(r => r.song.id)).not.toContain('a')
    expect(res.find(r => r.song.id === 'd')?.warning).toBe('No chart')
  })
  it('slow it down favours low-energy songs', () => {
    const [top] = suggestForSetlist({ songs, current: ['a'], history, mood: 'down', today: '2026-12-13' })
    expect(top.song.id).toBe('c')
  })
  it('works with no history at all', () => {
    expect(suggestForSetlist({ songs, current: [], history: [], today: '2026-12-13' })).toHaveLength(4)
  })
  it('boosts songs played at the same kind of show', () => {
    const res = suggestForSetlist({ songs, current: ['a'], history: [...set('w1', ['d']), ...set('w2', ['d'])], setlistFormats: { w1: 'Wedding', w2: 'Wedding' }, format: 'wedding', today: '2026-12-13' })
    expect(res[0].song.id).toBe('d')
    expect(res[0].reason).toBe('In 2 past sets for wedding')
  })
})

import { describe, expect, it } from 'vitest'
import { suggestOrder } from './setOrder'
import type { HistoryRow, SuggestSong } from './suggest'

const song = (id: string, song_key: string | null = null, bpm: number | null = null): SuggestSong => ({ id, title: id.toUpperCase(), song_key, bpm })
const set = (sid: string, ids: string[]): HistoryRow[] => ids.map((song_id, position) => ({ setlist_id: sid, song_id, position }))

describe('suggestOrder', () => {
  it('opens and closes with the usual songs, and follows what came next before', () => {
    const history = [...set('h1', ['a', 'b', 'c', 'd']), ...set('h2', ['a', 'b', 'x', 'd'])]
    const items = ['d', 'c', 'b', 'a'].map(id => ({ song: song(id), section: null }))
    const out = suggestOrder(items, history)
    expect(out.map(o => o.song.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(out[0].reason).toBe("You've opened with this twice")
    expect(out[1].reason).toBe('Came after A twice before')
    expect(out[3].reason).toBe("You've closed with this twice")
  })

  it('keeps songs inside their own section', () => {
    const items = [
      { song: song('a'), section: 'Set 1' }, { song: song('b'), section: 'Set 2' },
      { song: song('c'), section: 'Set 1' }, { song: song('d'), section: 'Set 2' },
    ]
    const out = suggestOrder(items, [])
    expect(out.slice(0, 2).every(o => o.section === 'Set 1')).toBe(true)
    expect(out.slice(2).every(o => o.section === 'Set 2')).toBe(true)
    expect(out.map(o => o.song.id).sort()).toEqual(['a', 'b', 'c', 'd'])
  })

  it('prefers a close key and tempo with no history', () => {
    const items = [song('a', 'C', 100), song('far', 'F#', 160), song('near', 'G', 104)].map(s => ({ song: s, section: null }))
    const out = suggestOrder(items, set('h', ['a', 'q']))
    expect(out.map(o => o.song.id)).toEqual(['a', 'near', 'far'])
  })
})

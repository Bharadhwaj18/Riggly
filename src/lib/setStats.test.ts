import { describe, expect, it } from 'vitest'
import { keyTempoStats, setStats } from './setStats'

const s = (id: string, tags: string[] | null, charted = true) => ({ id, title: id, tags, charted, needsWork: false })

describe('setStats', () => {
  it('splits tags into languages and categories, counting charts', () => {
    const st = setStats([s('a', ['Kannada', 'Commercial']), s('b', ['kannada', 'Retro'], false), s('c', ['Hindi']), s('d', null, false)])
    expect(st.total).toBe(4)
    expect(st.charted).toBe(2)
    expect(st.languages.map(g => [g.name, g.songs.length, g.charted])).toEqual([['Kannada', 2, 1], ['Hindi', 1, 1]])
    expect(st.categories.map(g => g.name)).toEqual(['Commercial', 'Retro'])
    expect(st.noLanguage.map(x => x.id)).toEqual(['d'])
    expect(st.noCategory.map(x => x.id)).toEqual(['c', 'd'])
  })
  it('counts keys and tempo, and finds big key jumps between songs back to back', () => {
    const k = (id: string, songKey: string | null, bpm: number | null) => ({ ...s(id, null), songKey, bpm })
    const st = keyTempoStats([k('a', 'C', 80), k('b', 'G', 100), k('c', 'F#', 130), k('d', 'C', null), k('e', null, 90)])
    expect(st.keys.map(g => [g.name, g.songs.length])).toEqual([['C', 2], ['F#', 1], ['G', 1]])
    expect(st.noKey.map(x => x.id)).toEqual(['e'])
    expect(st.bands.map(b => b.songs.length)).toEqual([1, 2, 1])
    expect(st.avgBpm).toBe(100)
    expect(st.jumps.map(j => [j.from.id, j.to.id, j.steps])).toEqual([['b', 'c', 5], ['c', 'd', 6]])
  })
})

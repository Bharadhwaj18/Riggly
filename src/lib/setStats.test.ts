import { describe, expect, it } from 'vitest'
import { setStats } from './setStats'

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
})

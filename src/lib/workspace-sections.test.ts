import { describe, expect, it } from 'vitest'
import { featuresFrom, hiddenSectionsOf, sectionForHref, sectionLevelsFrom, withFeatures } from './workspace-sections'

describe('what someone can open', () => {
  it('is everything when nothing was set, or what was saved makes no sense', () => {
    for (const raw of [null, undefined, [], {}, { sections: 'x' }, { sections: { songs: 'sometimes' } }]) {
      expect(hiddenSectionsOf(sectionLevelsFrom(raw, 'member'))).toEqual([])
      expect(sectionLevelsFrom(raw, 'member').songs).toBe('edit')
    }
  })
  it('follows what an admin set for a member, and never limits an admin', () => {
    const raw = { sections: { finance: 'none', songs: 'view' } }
    expect(sectionLevelsFrom(raw, 'member')).toMatchObject({ finance: 'none', songs: 'view', shows: 'edit' })
    expect(sectionLevelsFrom(raw, 'admin')).toMatchObject({ finance: 'edit', songs: 'edit' })
  })
  it('leaves out a switched-off section for everyone', () => {
    expect(hiddenSectionsOf(withFeatures(sectionLevelsFrom({}, 'owner'), featuresFrom({ features: { merch: false } })))).toEqual(['merch'])
  })
})

it('knows which section a page belongs to', () => {
  expect(sectionForHref('/songs/abc')).toBe('songs')
  expect(sectionForHref('/event-management')).toBe('agencies')
  expect(sectionForHref('/songsters')).toBeNull()
  expect(sectionForHref('/')).toBeNull()
})

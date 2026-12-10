import { describe, expect, it } from 'vitest'
import { accessSentence, capLevels, inviteBlockedReason, presetLevels, roleOf, scopesFrom } from './access'

describe('roles', () => {
  it('shows the founder as Admin', () => {
    expect(roleOf('owner')).toBe('admin')
    expect(roleOf('guest')).toBe('guest')
  })
  it('lets admins invite anyone, members members or guests, guests nobody', () => {
    expect(inviteBlockedReason('owner', 'admin')).toBeNull()
    expect(inviteBlockedReason('member', 'admin')).toMatch(/Only admins/)
    expect(inviteBlockedReason('member', 'guest')).toBeNull()
    expect(inviteBlockedReason('guest', 'guest')).toMatch(/Guests/)
  })
  it('never gives more than the inviter has', () => {
    const mine = { ...presetLevels('member'), finance: 'none' as const, songs: 'view' as const }
    const capped = capLevels(presetLevels('member'), mine)
    expect(capped.finance).toBe('none')
    expect(capped.songs).toBe('view')
    expect(capped.shows).toBe('edit')
  })
  it('gives guests only their shared-item features', () => {
    const s = scopesFrom({ sections: { shows: 'edit', setlists: 'items' } }, 'guest')
    expect(s.shows).toBe('none')
    expect(s.setlists).toBe('items')
  })
  it('says what someone can open in one sentence', () => {
    expect(accessSentence('Kabir', 'member', { ...presetLevels('member'), finance: 'none' }, 0, null)).toBe('Kabir can see and edit everything except Finance.')
    expect(accessSentence('Kabir', 'member', presetLevels('member'), 0, null)).toBe('Kabir can see and edit everything.')
    expect(accessSentence('Riya', 'guest', presetLevels('nothing'), 1, null)).toBe('Riya can open 1 shared thing.')
  })
})

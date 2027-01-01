import { expect, it } from 'vitest'
import { bandPeople, isLimitedMember } from './access'

const nothing = { shows: 'none', setlists: 'items', songs: 'none', recordings: 'none', calendar: 'none', tasks: 'none', notes: 'none', agencies: 'none', finance: 'none', merch: 'none' }
const row = (name: string, role: string, permissions: unknown = {}) => ({ userId: name.toLowerCase(), name, limited: isLimitedMember({ role, permissions }) })

it('lists only the band in Money settings, not guests or Merch crew', () => {
  const people = bandPeople([
    row('Aria', 'owner'), row('Dev', 'admin'), row('Mira', 'member'),
    row('Session', 'guest', { sections: nothing }), row('Stall', 'member', { merch_crew: true }),
  ])
  expect(people).toEqual([{ id: 'aria', name: 'Aria' }, { id: 'dev', name: 'Dev' }, { id: 'mira', name: 'Mira' }])
})

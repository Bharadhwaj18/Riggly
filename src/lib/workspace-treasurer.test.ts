import { describe, expect, it } from 'vitest'
import { actsAsTreasurer } from './workspace'
import type { WorkspaceMembership } from '@/types/workspace'

const as = (role: string, demo: boolean, treasurer = false) =>
  actsAsTreasurer({ role, permissions: treasurer ? { treasurer: true } : {}, workspace: { settings: demo ? { demo: true } : {} } } as unknown as WorkspaceMembership)

describe('who can split shows and run budgets', () => {
  it('is the treasurer in a real band, even over the owner', () => {
    expect([as('member', false, true), as('owner', false), as('admin', false), as('member', false)]).toEqual([true, false, false, false])
  })
  it('is you in your demo band, so everything can be tried', () => {
    expect([as('owner', true), as('member', true)]).toEqual([true, false])
  })
})

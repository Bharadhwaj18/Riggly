import { describe, expect, it } from 'vitest'
import { guestStartProblem, guestUploadProblem, isGuest, signedInAs, signedInInitial } from './guest'

const signedIn = (user: object | null) => ({ auth: { getSession: async () => ({ data: { session: user && { user } } }) } }) as never

describe('trying the demo without an account', () => {
  it('knows a guest from someone with an account', () => {
    expect([isGuest({ is_anonymous: true }), isGuest({ is_anonymous: false }), isGuest({}), isGuest(null)]).toEqual([true, false, false, false])
  })
  it('has a name and initial to show for a guest, who has no email', () => {
    for (const none of ['', null, undefined]) expect([signedInAs(none), signedInInitial(none)]).toEqual(['Guest (no account)', 'G'])
    expect([signedInAs('aria@example.com'), signedInInitial('aria@example.com')]).toEqual(['aria@example.com', 'A'])
  })
  it('says why a guest can’t upload, and lets everyone else', async () => {
    expect(await guestUploadProblem(signedIn({ is_anonymous: true }))).toMatch(/without an account/)
    expect(await guestUploadProblem(signedIn({ is_anonymous: false }))).toBeNull()
    expect(await guestUploadProblem(signedIn(null))).toBeNull()
  })
  it('goes to sign-up when it’s switched off, and explains anything else', () => {
    expect(guestStartProblem({ code: 'anonymous_provider_disabled', message: 'x' })).toEqual({ signUp: true })
    expect(guestStartProblem({ status: 429, message: 'x' })).toEqual({ message: expect.stringMatching(/Try again in a while/) })
    expect(guestStartProblem({ message: 'Failed to fetch' })).toEqual({ message: expect.stringMatching(/Check your internet/) })
  })
})

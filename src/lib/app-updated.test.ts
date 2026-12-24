import { describe, expect, it } from 'vitest'
import { UnrecognizedActionError } from 'next/dist/client/components/unrecognized-action-error'
import { isUpdatedError } from './app-updated'
import { isNetworkError } from './offline'

describe('isUpdatedError', () => {
  it('spots a button from an older release, and never calls it a lost connection', () => {
    const err = new UnrecognizedActionError('Server Action "60ab" was not found on the server.')
    expect(isUpdatedError(err)).toBe(true)
    expect(isNetworkError(err)).toBe(false)
  })

  it('leaves every other failure alone', () => {
    for (const err of [new Error('Failed to fetch'), new Error('boom'), 'text', null, undefined]) expect(isUpdatedError(err)).toBe(false)
  })
})

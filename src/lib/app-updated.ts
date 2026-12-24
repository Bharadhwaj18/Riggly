import { unstable_isUnrecognizedActionError } from 'next/navigation'

export const UPDATED_MESSAGE = 'Riggly was updated, so that wasn’t saved. Reload and try again.'

/**
 * True when a button failed because the page was opened before the latest release. Each release can rename the
 * server's actions, so a page left open since then asks for one that no longer exists. The server refuses before
 * running anything, so nothing was saved, and reloading the page fixes it.
 */
export function isUpdatedError(err: unknown): boolean {
  return unstable_isUnrecognizedActionError(err)
}

import type { Metadata } from 'next'
import { APP_NAME, APP_TAGLINE } from '@/lib/brand'
import { Front } from './Front'

export const metadata: Metadata = {
  title: `${APP_NAME}: ${APP_TAGLINE}`,
  description: 'Setlists, gig money, shows, notes and tasks in one place, live for everyone in the band.',
}

/** The public front page: what signed-out visitors (a shared link, LinkedIn) see before signing in. Always dark. */
export default function WelcomePage() {
  return <Front />
}

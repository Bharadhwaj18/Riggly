import type { Metadata } from 'next'
import { APP_NAME, APP_TAGLINE } from '@/lib/brand'
import { Pedalboard } from './Pedalboard'

export const metadata: Metadata = {
  title: `${APP_NAME}: ${APP_TAGLINE}`,
  description: 'Setlists, chord charts, calendar, finances and merch for every band you play in. One app, the whole rig.',
}

/** The public front page: what signed-out visitors (a shared link, LinkedIn) see before signing in. Always dark. */
export default function WelcomePage() {
  return <Pedalboard />
}

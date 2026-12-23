import type { Metadata } from 'next'
import { APP_NAME } from '@/lib/brand'
import { Landing } from '../welcome/Landing'

export const metadata: Metadata = {
  title: `The pedalboard · ${APP_NAME}`,
  description: `${APP_NAME} as a pedalboard: stomp on it, then follow the cable through setlists, finances, songs, the calendar and merch.`,
}

/** The playful tour that used to be the front page: every part of Riggly as a pedal. Public, always dark. */
export default function PedalboardPage() {
  return <Landing />
}

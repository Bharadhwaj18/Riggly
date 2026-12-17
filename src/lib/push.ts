import webpush from 'web-push'
import { createServiceClient } from '@/lib/supabase/service'

// Server-only — imports web-push, which needs Node's crypto for VAPID
// signing. Never import this from a client component, and never move
// anything that imports it onto the Edge runtime.
// Reuses the same public key the client subscribes with (NEXT_PUBLIC_* is
// fine to read server-side too — it's public by definition) so there's
// only one public-key value to keep in sync, not two.
if (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT ?? 'mailto:admin@example.com',
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
  )
}

export interface PushPayload {
  title: string
  body?: string | null
  link?: string | null
}

/**
 * Which subscriptions to prune, given the settled results of pushing to
 * each — a 404/410 means the browser unsubscribed or the endpoint expired,
 * so it's dead and should stop being retried forever. Pulled out as a pure
 * function (no Supabase/web-push involved) so it's unit-testable without
 * mocking either.
 */
export function findDeadEndpoints<T extends { endpoint: string }>(
  subscriptions: T[],
  results: PromiseSettledResult<unknown>[]
): string[] {
  return subscriptions
    .filter((_, i) => {
      const result = results[i]
      return result.status === 'rejected' && [404, 410].includes((result.reason as { statusCode?: number })?.statusCode ?? 0)
    })
    .map(sub => sub.endpoint)
}

/**
 * Best-effort push to every device a profile has subscribed on. A push
 * failure here never fails the caller — the notifications row is already
 * the source of truth; push is just a bonus alert on top of it. Any
 * subscription that comes back 404/410 (the browser unsubscribed or the
 * endpoint expired) is pruned so it stops being retried forever.
 *
 * Reads the recipient's subscriptions with the service-role client: RLS only
 * lets a user see their own devices. Call this only after the notifications
 * row was written, so the RLS check on that insert is what decides who may
 * be pushed to.
 */
export async function sendPushToProfile(profileId: string, payload: PushPayload) {
  const supabase = createServiceClient()
  // Phones and browsers are sent to side by side; a failure on one never stops the other.
  await Promise.allSettled([sendWebPush(supabase, profileId, payload), sendExpoPush(supabase, profileId, payload)])
}

type ServiceClient = ReturnType<typeof createServiceClient>

async function sendWebPush(supabase: ServiceClient, profileId: string, payload: PushPayload) {
  const { data: subscriptions } = await supabase
    .from('push_subscriptions')
    .select('*')
    .eq('profile_id', profileId)

  if (!subscriptions?.length) return

  const results = await Promise.allSettled(
    subscriptions.map(sub =>
      webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(payload)
      )
    )
  )

  const deadEndpoints = findDeadEndpoints(subscriptions, results)

  if (deadEndpoints.length) {
    await supabase.from('push_subscriptions').delete().in('endpoint', deadEndpoints)
  }
}

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send'

interface ExpoTicket { status: 'ok' | 'error'; details?: { error?: string } }

/**
 * Which phone tokens to prune, given Expo's tickets (one per message, in order). DeviceNotRegistered means the
 * app was uninstalled or alerts were turned off in the phone's settings. Pure, so it's unit-testable.
 */
export function findDeadTokens(tokens: string[], tickets: ExpoTicket[]): string[] {
  return tokens.filter((_, i) => tickets[i]?.status === 'error' && tickets[i]?.details?.error === 'DeviceNotRegistered')
}

/** Best-effort push to the profile's phones through Expo's push service (100 messages per request). */
async function sendExpoPush(supabase: ServiceClient, profileId: string, payload: PushPayload) {
  const { data: rows } = await supabase.from('device_push_tokens').select('token').eq('profile_id', profileId)
  const tokens = (rows ?? []).map(r => r.token)
  if (!tokens.length) return

  const dead: string[] = []
  for (let i = 0; i < tokens.length; i += 100) {
    const batch = tokens.slice(i, i + 100)
    const messages = batch.map(to => ({
      to,
      title: payload.title,
      body: payload.body ?? undefined,
      data: { link: payload.link ?? null },
      sound: 'default',
      priority: 'high',
      channelId: 'default',
    }))
    try {
      const res = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        body: JSON.stringify(messages),
      })
      const json = (await res.json().catch(() => null)) as { data?: ExpoTicket[] } | null
      if (Array.isArray(json?.data)) dead.push(...findDeadTokens(batch, json.data))
    } catch {
      // Push is a bonus on top of the in-app notification.
    }
  }

  if (dead.length) await supabase.from('device_push_tokens').delete().in('token', dead)
}

'use server'

import { createClient } from '@/lib/supabase/server'

// The phone app's alerts: it saves its Expo push token here when alerts are turned on, and removes it
// when they're turned off or someone signs out. Called through /api/mobile as devicePush.saveToken / removeToken.

export async function saveToken(token: string, platform: string): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Not authenticated' }
  // Through a function: the token may last have belonged to someone else who signed in on this phone.
  const { error } = await supabase.rpc('save_device_push_token', { p_token: String(token ?? ''), p_platform: String(platform ?? '') })
  if (error) return { error: error.message }
  return {}
}

export async function removeToken(token: string): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Not authenticated' }
  const { error } = await supabase.from('device_push_tokens').delete().eq('token', String(token ?? ''))
  if (error) return { error: error.message }
  return {}
}

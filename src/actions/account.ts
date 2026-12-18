'use server'

import { randomBytes } from 'crypto'
import { cookies } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'

import { WORKSPACE_COOKIE } from '@/lib/workspace-shared'
const DELETED_NAME = 'Deleted member'

type Blocker = { workspaceId: string; name: string }

/**
 * What deleting your account would do, so the screen can explain it before you confirm:
 * bands you founded that still have other people in them block deletion until you hand them over.
 */
export async function accountDeletionCheck(): Promise<{ error?: string; blockers?: Blocker[]; removes?: string[]; leaves?: string[] }> {
  const plan = await planDeletion()
  if ('error' in plan) return { error: plan.error }
  return { blockers: plan.blockers, removes: plan.solo.map(w => w.name), leaves: plan.shared.map(w => w.name) }
}

/**
 * Deletes your account. Workspaces only you are in (your personal space included) are deleted with everything
 * in them. From bands you share, you are removed, and what you added there stays under "Deleted member" so
 * the band's books still add up. Your name, photo, email, devices and notifications are erased and the login
 * is locked for good. Blocked while you are the founder of a band that has other members.
 */
export async function deleteAccount(confirm: string): Promise<{ error?: string }> {
  if (confirm.trim().toUpperCase() !== 'DELETE') return { error: 'Type DELETE to confirm.' }
  const plan = await planDeletion()
  if ('error' in plan) return { error: plan.error }
  if (plan.blockers.length) {
    return { error: `You founded ${plan.blockers.map(b => b.name).join(', ')}. Hand ${plan.blockers.length === 1 ? 'it' : 'them'} over to someone else in Members first, or delete ${plan.blockers.length === 1 ? 'the band' : 'those bands'}.` }
  }

  const svc = createServiceClient()
  const uid = plan.userId

  // 1. Workspaces only you are in go entirely, files included (best effort for files).
  for (const w of plan.solo) {
    const { data: recs } = await svc.from('recordings').select('file_path').eq('workspace_id', w.id)
    const { error } = await svc.from('workspaces').delete().eq('id', w.id)
    if (error) return { error: `Couldn’t delete ${w.name}: ${error.message}` }
    try { if (recs?.length) await svc.storage.from('recordings').remove(recs.map(r => r.file_path)) } catch {}
  }

  // 2. Leave every shared band. Records you made there stay, shown as "Deleted member".
  if (plan.shared.length) {
    const ids = plan.shared.map(w => w.id)
    const { error } = await svc.from('workspace_members').delete().eq('user_id', uid).in('workspace_id', ids)
    if (error) return { error: error.message }
  }

  // 3. Erase what's personal.
  await Promise.all([
    svc.from('workspace_group_members').delete().eq('user_id', uid),
    svc.from('device_push_tokens').delete().eq('profile_id', uid),
    svc.from('push_subscriptions').delete().eq('profile_id', uid),
    svc.from('notifications').delete().eq('recipient_id', uid),
    svc.from('unavailability').delete().eq('member_id', uid),
  ])
  const { error: profileError } = await svc.from('profiles').update({ display_name: DELETED_NAME, avatar_url: null }).eq('id', uid)
  if (profileError) return { error: profileError.message }

  // 4. Lock the login: the email is replaced, the password is random, and the account is banned. The user row
  // itself has to stay because band records point at it.
  const { error: authError } = await svc.auth.admin.updateUserById(uid, {
    email: `deleted-${uid}@deleted.riggly.in`,
    password: randomBytes(32).toString('hex'),
    email_confirm: true,
    user_metadata: {},
    ban_duration: '876000h',
  })
  if (authError) return { error: authError.message }

  try { (await cookies()).delete(WORKSPACE_COOKIE) } catch {}
  return {}
}

async function planDeletion() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Not signed in' as const }

  const svc = createServiceClient()
  const { data: mine, error } = await svc.from('workspace_members').select('workspace_id, role, workspaces(name, type)').eq('user_id', user.id)
  if (error) return { error: error.message }
  const ids = (mine ?? []).map(m => m.workspace_id)
  const { data: all } = ids.length ? await svc.from('workspace_members').select('workspace_id, user_id').in('workspace_id', ids) : { data: [] }

  const blockers: Blocker[] = []
  const solo: { id: string; name: string }[] = []
  const shared: { id: string; name: string }[] = []
  for (const m of mine ?? []) {
    const ws = m.workspaces as unknown as { name: string; type: string } | null
    const name = ws?.type === 'personal' ? 'Your personal space' : ws?.name ?? 'A workspace'
    const others = (all ?? []).filter(a => a.workspace_id === m.workspace_id && a.user_id !== user.id).length
    if (others === 0) solo.push({ id: m.workspace_id, name })
    else if (m.role === 'owner') blockers.push({ workspaceId: m.workspace_id, name })
    else shared.push({ id: m.workspace_id, name })
  }
  return { userId: user.id, blockers, solo, shared }
}

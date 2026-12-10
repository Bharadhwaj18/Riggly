'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Trash2, Users } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { SectionLabel } from '@/components/ui/SectionLabel'
import { useToast } from '@/components/ui/Toaster'
import { removeMember, setMemberAccess, setMemberMerchManager, setMemberRole, setMemberTreasurer } from '@/actions/workspace'
import type { SectionKey, SectionLevels } from '@/lib/workspace-sections'
import { MEMBER_PRESETS, accessSentence, presetLevels, roleOf, type AccessGrant, type Role } from '@/lib/access'
import { addDaysISO } from '@/lib/dates'
import { RoleCards, SectionLevelPicker } from './RolePieces'
import { GuestShares, guestSections } from './GuestShares'
import type { WorkspaceGroup } from '@/lib/groups'
import { GroupTag, MemberGroupsSheet, type GroupPerson } from '@/components/groups/GroupsSettings'
import type { AccessValue } from './AccessEditor'
import type { MemberRow, ShareableItems } from './settings-types'

const card = 'rounded-2xl border border-brand-200 bg-white p-4 shadow-sm sm:p-5'

/** A switch-style row: label and a line of help on the left, a checkbox on the right. Saves straight away. */
function Toggle({ label, help, checked, disabled, onChange }: { label: string; help: string; checked: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 py-2.5">
      <span>
        <span className="block text-sm font-bold text-gray-900">{label}</span>
        <span className="block text-xs text-gray-500">{help}</span>
      </span>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-brand-400" />
    </label>
  )
}

/**
 * One person's page. Admins change anyone's role and access; a member looking after a guest they invited
 * sees only what's shared and removing them.
 */
export function MemberAccessForm({ member, initial, isAdmin, workspaceName, groups, people, items, today, offSections }: {
  member: MemberRow
  initial: AccessValue
  isAdmin: boolean
  workspaceName: string
  groups: WorkspaceGroup[]
  people: GroupPerson[]
  items: ShareableItems
  today: string
  offSections: SectionKey[]
}) {
  const router = useRouter()
  const toast = useToast()
  const role = roleOf(member.role)
  const [levels, setLevels] = useState<SectionLevels>(initial.sections)
  const [grants, setGrants] = useState<AccessGrant[]>(initial.grants)
  const [until, setUntil] = useState<string | null>(initial.accessUntil)
  const [groupsOpen, setGroupsOpen] = useState(false)
  const [pending, start] = useTransition()
  const myGroups = groups.filter(g => g.memberIds.includes(member.userId))
  const first = member.name.split(' ')[0]
  const sentence = accessSentence(first, member.role, role === 'guest' ? guestSections(grants) : levels, grants.length, until, offSections)

  const run = (fn: () => Promise<{ error?: string }>, done: string) => start(async () => {
    const res = await fn()
    if (res.error) { toast(res.error, 'error'); return }
    toast(done, 'success')
    router.refresh()
  })

  const saveAccess = () => start(async () => {
    const value: AccessValue = role === 'guest'
      ? { sections: guestSections(grants), accessUntil: until, grants }
      // Members: whole features, plus anything shared one by one where a feature is hidden.
      : { sections: Object.fromEntries(Object.entries(levels).map(([k, v]) => [k, v === 'none' && grants.some(g => g.section === k) ? 'items' : v])) as SectionLevels, accessUntil: until, grants }
    const res = await setMemberAccess(member.userId, value)
    if (res.error) { toast(res.error, 'error'); return }
    toast(`Saved what ${first} can open`, 'success')
    router.refresh()
  })

  const changeRole = (r: Role) => {
    if (r === role) return
    if (r === 'admin' && !window.confirm(`Make ${first} an admin? They’ll see and change everything, and can invite anyone.`)) return
    run(() => setMemberRole(member.userId, r), `${first} is now ${r === 'admin' ? 'an admin' : `a ${r}`}`)
  }

  return (
    <div className="space-y-4">
      <p className="rounded-2xl bg-brand-100 px-4 py-3 text-sm font-bold text-brand-900">{sentence}</p>

      {isAdmin && (
        <section className={card}>
          <SectionLabel>Role</SectionLabel>
          <div className="mt-2">
            <RoleCards value={role} onChange={changeRole} disabled={pending}
              blockedReason={r => (member.role === 'owner' && r !== 'admin' ? 'The band’s founder stays an admin.' : null)} />
          </div>
        </section>
      )}

      {role !== 'admin' && (
        <section className={card}>
          <SectionLabel>{role === 'guest' ? 'Shared with them' : 'What they can open'}</SectionLabel>
          <div className="mt-3 space-y-4">
            {role === 'guest' ? (
              <GuestShares grants={grants} onChange={setGrants} items={items} today={today} maxDay={addDaysISO(today, 366)} offSections={offSections} disabled={pending} />
            ) : (
              <>
                <div className="flex gap-1.5">
                  {MEMBER_PRESETS.map(p => (
                    <button key={p.key} type="button" disabled={pending} onClick={() => setLevels(presetLevels(p.key))}
                      className="min-h-8 rounded-full border border-brand-200 bg-white px-3 text-xs font-extrabold text-gray-700 hover:bg-brand-50">{p.title}</button>
                  ))}
                </div>
                <SectionLevelPicker value={levels} onChange={setLevels} offSections={offSections} disabled={pending} />
              </>
            )}

            <details className="rounded-xl border border-brand-200 px-3 py-2">
              <summary className="cursor-pointer text-sm font-bold text-gray-700">More options</summary>
              <div className="mt-2 divide-y divide-brand-100">
                <label className="flex items-center justify-between gap-4 py-2.5">
                  <span>
                    <span className="block text-sm font-bold text-gray-900">Last day</span>
                    <span className="block text-xs text-gray-500">After this they can’t open anything here.</span>
                  </span>
                  <input type="date" value={until ?? ''} min={today} max={addDaysISO(today, 366)} disabled={pending} aria-label="Last day"
                    onChange={e => setUntil(e.target.value || null)} className="min-h-9 rounded-lg border border-brand-200 bg-white px-2 text-sm" />
                </label>
                {isAdmin && role === 'member' && (
                  <>
                    <Toggle label="Treasurer" help="Can approve money entries and move money between accounts." checked={member.treasurer} disabled={pending}
                      onChange={on => run(() => setMemberTreasurer(member.userId, on), on ? 'Made treasurer' : 'No longer treasurer')} />
                    <Toggle label="Merch approvals" help="Can approve merch takings into Finance and pack kits." checked={member.merchManager} disabled={pending}
                      onChange={on => run(() => setMemberMerchManager(member.userId, on), on ? 'Can approve merch' : 'No longer approves merch')} />
                  </>
                )}
              </div>
            </details>

            <div className="flex flex-wrap items-center justify-between gap-2">
              {isAdmin && role === 'guest'
                ? <button type="button" disabled={pending} onClick={() => changeRole('member')} className="text-sm font-bold text-brand-700 hover:underline">Make {first} a member</button>
                : <span />}
              <Button onClick={saveAccess} loading={pending}>Save</Button>
            </div>
          </div>
        </section>
      )}

      {isAdmin && !member.limited && (
        <section className={card}>
          <div className="flex items-center justify-between gap-3">
            <SectionLabel>Groups</SectionLabel>
            <button type="button" onClick={() => setGroupsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-brand-200 px-2.5 py-1.5 text-xs font-bold text-gray-700 hover:bg-brand-50">
              <Users className="h-3.5 w-3.5" /> Change
            </button>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {myGroups.length ? myGroups.map(g => <GroupTag key={g.id} group={g} />) : <p className="text-sm text-gray-500">Not in a group yet.</p>}
          </div>
        </section>
      )}

      {member.canManage && member.role !== 'owner' && (
        <section className={card}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>
              <span className="block text-sm font-bold text-gray-900">Remove from {workspaceName}</span>
              <span className="block text-xs text-gray-500">They lose access straight away. You can invite them again later.</span>
            </span>
            <Button variant="secondary" disabled={pending}
              onClick={() => {
                if (!window.confirm(`Remove ${member.name} from ${workspaceName}?`)) return
                start(async () => {
                  const res = await removeMember(member.userId)
                  if (res.error) { toast(res.error, 'error'); return }
                  toast(`${member.name} removed`, 'success')
                  router.push('/settings/members')
                  router.refresh()
                })
              }}
              className="text-red-600 hover:bg-red-50">
              <Trash2 className="h-4 w-4" /> Remove
            </Button>
          </div>
        </section>
      )}

      {groupsOpen && (
        <MemberGroupsSheet person={{ userId: member.userId, name: member.name, avatarUrl: member.avatarUrl }}
          groups={groups} people={people} open onOpenChange={o => { if (!o) { setGroupsOpen(false); router.refresh() } }} />
      )}
    </div>
  )
}

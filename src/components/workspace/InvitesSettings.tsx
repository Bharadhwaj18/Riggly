'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, Check, Copy, Link2, Share2, Trash2 } from 'lucide-react'
import { createInvite, revokeInvite } from '@/actions/workspace'
import { Button } from '@/components/ui/Button'
import { SectionLabel } from '@/components/ui/SectionLabel'
import { StatusPill } from '@/components/ui/StatusPill'
import { APP_NAME } from '@/lib/brand'
import type { SectionKey, SectionLevels } from '@/lib/workspace-sections'
import { MEMBER_PRESETS, ROLE_LABEL, accessSummary, capLevels, formatDay, inviteBlockedReason, presetLevels, roleOf, type AccessGrant, type Role } from '@/lib/access'
import { addDaysISO } from '@/lib/dates'
import { RoleCards, SectionLevelPicker } from './RolePieces'
import { GuestShares, guestSections } from './GuestShares'
import type { InviteRow, ShareableItems } from './settings-types'
import type { AccessValue } from './AccessEditor'
import { ReasonButton } from '@/components/ui/ReasonButton'
import { Select } from '@/components/ui/Select'

const fieldCls = 'mt-1 block w-full rounded-lg border border-brand-200 bg-white px-3 py-2 text-sm text-gray-900'
const label = 'mb-1.5 block text-sm font-bold text-gray-800'

const formatDate = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(iso))

// Short form: /i/ and the token's first 12 characters, which the /i route expands back to the full invite.
const linkFor = (token: string) => `${window.location.origin}/i/${token.slice(0, 12)}`
const isLocal = () => typeof window !== 'undefined' && /^(localhost|127\.|192\.168\.|10\.)/.test(window.location.hostname)

/** The finished link, shown in full so it can always be copied by hand, with one-tap ways to send it. */
function LinkReady({ token, workspaceName, onClose }: { token: string; workspaceName: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  const url = linkFor(token)
  const message = `Join ${workspaceName} on ${APP_NAME}: ${url}`

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard blocked: select the link in the box so it can be copied by hand.
      ;(document.getElementById(`invite-${token}`) as HTMLInputElement | null)?.select()
    }
  }
  const share = async () => {
    try { await navigator.share({ title: `Join ${workspaceName}`, text: message, url }) } catch { /* cancelled */ }
  }
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  return (
    <section className="rounded-2xl border-2 border-brand-400 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-sm font-extrabold text-gray-900"><Link2 className="h-4 w-4 text-brand-600" /> Your invite link is ready</p>
          <p className="mt-1 text-sm text-gray-500">Send it to the people you want to add. They tap it, sign in, and they’re in.</p>
        </div>
        <button type="button" onClick={onClose} className="text-xs font-bold text-gray-500 hover:underline">Done</button>
      </div>
      <input id={`invite-${token}`} readOnly value={url} onFocus={e => e.target.select()} aria-label="Invite link"
        className="mt-3 w-full rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 font-mono text-xs text-gray-800" />
      <div className="mt-3 flex flex-wrap gap-2">
        <Button onClick={copy}>{copied ? <><Check className="animate-check-pop h-4 w-4" /> Copied</> : <><Copy className="h-4 w-4" /> Copy link</>}</Button>
        <Button asChild variant="secondary">
          <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">Send on WhatsApp</a>
        </Button>
        {canShare && <Button variant="secondary" onClick={share}><Share2 className="h-4 w-4" /> Share…</Button>}
      </div>
      {isLocal() && (
        <p className="mt-3 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          You’re on a test copy of the app ({window.location.host}), so this link only works on this computer. Create invites from the live app to send them to people.
        </p>
      )}
    </section>
  )
}

export function InvitesSettings({ invites, workspaceName, offSections = [], items, today, myRole, mySections, start }: {
  invites: InviteRow[]; workspaceName: string; offSections?: SectionKey[]
  /** What can be shared, per feature. */
  items: ShareableItems
  /** 'YYYY-MM-DD' in India. */
  today: string
  /** The inviter's role and what they can open: invites never give more. */
  myRole: Role
  mySections: SectionLevels
  /** Opened from "Share with a guest" on a show, setlist or kit: start as a guest with that item. */
  start?: { section: SectionKey; itemId: string; until: string | null } | null
}) {
  const router = useRouter()
  const isAdmin = myRole === 'admin'
  const [role, setRole] = useState<Role>(start ? 'guest' : 'member')
  // Members start from "same as you"; admins from everything.
  const [levels, setLevels] = useState<SectionLevels>(isAdmin ? presetLevels('member') : capLevels(presetLevels('member'), mySections))
  const [grants, setGrants] = useState<AccessGrant[]>(start ? [{ section: start.section, itemId: start.itemId, level: 'view', until: start.until }] : [])
  const [days, setDays] = useState(7)
  const [maxUses, setMaxUses] = useState('')
  const [readyToken, setReadyToken] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const maxDay = addDaysISO(today, 366)

  const copy = async (token: string) => {
    try {
      await navigator.clipboard.writeText(linkFor(token))
      setCopied(token)
      setTimeout(() => setCopied(c => (c === token ? null : c)), 2000)
    } catch {
      setReadyToken(token)
    }
  }

  const blocked = inviteBlockedReason(myRole, role) ?? (role === 'guest' && grants.length === 0 ? 'Share at least one thing with a guest.' : null)

  const create = () => {
    setError(null)
    // Guests: one person per link. Members: as many as you like unless limited.
    const parsedMax = role === 'guest' ? 1 : maxUses.trim() ? Number(maxUses) : null
    const access: AccessValue = role === 'guest'
      ? { sections: guestSections(grants), accessUntil: null, grants }
      : { sections: levels, accessUntil: null, grants: [] }
    startTransition(async () => {
      const res = await createInvite({ role, expiresInDays: days, maxUses: parsedMax, access: role === 'admin' ? undefined : access })
      if (res.error) { setError(res.error); return }
      if (res.token) setReadyToken(res.token)
      router.refresh()
    })
  }

  const revoke = (id: string) => {
    if (!window.confirm('Cancel this link? Anyone who hasn’t used it yet won’t be able to.')) return
    setError(null)
    startTransition(async () => {
      const res = await revokeInvite(id)
      if (res.error) setError(res.error)
      else router.refresh()
    })
  }

  return (
    <div className="space-y-5">
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {readyToken && <LinkReady token={readyToken} workspaceName={workspaceName} onClose={() => setReadyToken(null)} />}

      <section className="space-y-5 rounded-2xl border border-brand-200 bg-white p-5 shadow-sm">
        <div>
          <SectionLabel>Invite someone</SectionLabel>
          <p className="mt-1 text-sm text-gray-500">Pick who they’ll be, then send the link on WhatsApp.</p>
        </div>

        <div>
          <p className={label}>They join as</p>
          <RoleCards value={role} onChange={setRole} blockedReason={r => inviteBlockedReason(myRole, r)} disabled={pending} />
        </div>

        {role === 'member' && (
          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-bold text-gray-800">What they can open</p>
              <div className="flex gap-1.5">
                {MEMBER_PRESETS.map(p => (
                  <button key={p.key} type="button" disabled={pending} onClick={() => setLevels(isAdmin ? presetLevels(p.key) : capLevels(presetLevels(p.key), mySections))}
                    className="min-h-8 rounded-full border border-brand-200 bg-white px-3 text-xs font-extrabold text-gray-700 hover:bg-brand-50">{p.title}</button>
                ))}
              </div>
            </div>
            {!isAdmin && <p className="mb-2 text-xs text-gray-500">Starts the same as you. You can’t give more than you have.</p>}
            <SectionLevelPicker value={levels} onChange={setLevels} offSections={offSections} max={isAdmin ? undefined : mySections} disabled={pending} />
          </div>
        )}

        {role === 'guest' && (
          <div>
            <p className={label}>What to share</p>
            <GuestShares grants={grants} onChange={setGrants} items={items} today={today} maxDay={maxDay} offSections={offSections} disabled={pending} />
          </div>
        )}

        <details className="group">
          <summary className="cursor-pointer text-xs font-bold text-gray-500 hover:text-gray-700">Link options · works {days} {days === 1 ? 'day' : 'days'}{role === 'guest' ? ', one person' : maxUses ? `, ${maxUses} people` : ', anyone with it'}</summary>
          <div className="mt-2 grid max-w-md grid-cols-2 gap-3">
            <label className="text-xs font-semibold text-gray-600">
              Link works for
              <Select value={days} onChange={e => setDays(Number(e.target.value))} className={fieldCls}>
                {[1, 3, 7, 14, 30].map(d => <option key={d} value={d}>{d} {d === 1 ? 'day' : 'days'}</option>)}
              </Select>
            </label>
            {role !== 'guest' && (
              <label className="text-xs font-semibold text-gray-600">
                How many people
                <input type="number" min={1} inputMode="numeric" placeholder="No limit" value={maxUses} onChange={e => setMaxUses(e.target.value)} className={fieldCls} />
              </label>
            )}
          </div>
        </details>

        <ReasonButton onClick={create} loading={pending} blocked={blocked}><Link2 className="h-4 w-4" /> Create invite link</ReasonButton>
      </section>

      <section className="space-y-2">
        <SectionLabel>Active links ({invites.length})</SectionLabel>
        {invites.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-brand-200 px-4 py-8 text-center text-sm text-gray-500">No active links. Create one above.</p>
        ) : (
          <ul className="divide-y divide-brand-100 overflow-hidden rounded-2xl border border-brand-200 bg-white shadow-sm">
            {invites.map(i => (
              <li key={i.id} className="animate-row-in flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
                    <StatusPill tone={i.role === 'admin' ? 'amber' : 'gray'}>{ROLE_LABEL[roleOf(i.role)]}</StatusPill>
                    <span className="font-semibold text-gray-700">{i.role !== 'admin' && i.sections ? accessSummary(i.sections, i.grantCounts, offSections) : 'Everything'}</span>
                    {i.accessUntil && <span>· until {formatDay(i.accessUntil)}</span>}
                  </div>
                  <p className="mt-1 text-xs text-gray-500">{i.useCount}{i.maxUses ? ` of ${i.maxUses}` : ''} joined · link expires {formatDate(i.expiresAt)}</p>
                </div>
                <button type="button" onClick={() => setReadyToken(i.token)} aria-label="Send this link" title="Send" className="rounded-lg p-2 text-gray-500 hover:bg-brand-100">
                  <Share2 className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => copy(i.token)} aria-label="Copy invite link" title="Copy" className="rounded-lg p-2 text-gray-500 hover:bg-brand-100">
                  {copied === i.token ? <Check className="animate-check-pop h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                </button>
                <button type="button" disabled={pending} onClick={() => revoke(i.id)} aria-label="Cancel invite link" title="Cancel link" className="rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600">
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

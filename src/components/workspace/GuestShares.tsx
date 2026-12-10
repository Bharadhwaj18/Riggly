'use client'

import { useState } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatDay, type AccessGrant } from '@/lib/access'
import { SECTIONS, type SectionKey, type SectionLevels } from '@/lib/workspace-sections'
import { SharedItems } from './AccessEditor'
import type { ShareableItems } from './settings-types'

/** The sections a guest's grants open: 'items' where something is shared, 'none' everywhere else. */
export const guestSections = (grants: AccessGrant[]): SectionLevels =>
  Object.fromEntries(SECTIONS.map(s => [s.key, grants.some(g => g.section === s.key) ? 'items' : 'none'])) as SectionLevels

/**
 * What a guest can open: everything shared, as one list with remove buttons, and "Share something else"
 * (pick a kind, then find the item). Each item is View or Edit, with an optional last day.
 */
export function GuestShares({ grants, onChange, items, today, maxDay, offSections = [], disabled }: {
  grants: AccessGrant[]
  onChange: (next: AccessGrant[]) => void
  items: ShareableItems
  today: string
  maxDay: string
  offSections?: SectionKey[]
  disabled?: boolean
}) {
  const kinds = SECTIONS.filter(s => !offSections.includes(s.key) && (items[s.key]?.length ?? 0) > 0)
  const [kind, setKind] = useState<SectionKey | null>(null)
  const title = (g: AccessGrant) => items[g.section]?.find(o => o.id === g.itemId)?.title ?? 'No longer there'
  const label = (k: SectionKey) => SECTIONS.find(s => s.key === k)?.label ?? k

  return (
    <div className="space-y-3">
      {grants.length === 0
        ? <p className="rounded-xl border border-dashed border-brand-200 px-3 py-4 text-center text-sm text-gray-500">Nothing shared yet. Pick something below.</p>
        : (
          <ul className="divide-y divide-brand-100 overflow-hidden rounded-xl border border-brand-200 bg-white">
            {grants.map(g => (
              <li key={`${g.section}-${g.itemId}`} className="flex items-center gap-2 px-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-gray-900">{title(g)}</span>
                  <span className="block text-xs text-gray-500">{label(g.section)} · {g.level === 'edit' ? 'Can edit' : 'View only'}{g.until ? ` · until ${formatDay(g.until)}` : ''}</span>
                </span>
                <button type="button" disabled={disabled} onClick={() => onChange(grants.filter(x => !(x.section === g.section && x.itemId === g.itemId)))}
                  aria-label={`Stop sharing ${title(g)}`} className="rounded-lg p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600"><X className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        )}

      <div>
        <p className="mb-1.5 text-xs font-bold text-gray-600">{grants.length ? '+ Share something else' : 'Share a…'}</p>
        <div className="flex flex-wrap gap-1.5">
          {kinds.map(s => (
            <button key={s.key} type="button" disabled={disabled} aria-pressed={kind === s.key} onClick={() => setKind(kind === s.key ? null : s.key)}
              className={cn('min-h-9 rounded-full border px-3 text-xs font-extrabold', kind === s.key ? 'border-brand-400 bg-brand-100 text-brand-800' : 'border-brand-200 bg-white text-gray-700 hover:bg-brand-50')}>
              {s.label}
            </button>
          ))}
          {kinds.length === 0 && <p className="text-xs text-gray-500">Nothing you can share yet.</p>}
        </div>
        {kind && (
          <SharedItems section={kind} grants={grants.filter(g => g.section === kind)} options={items[kind] ?? []} today={today} maxDay={maxDay} disabled={disabled}
            onChange={next => onChange([...grants.filter(g => g.section !== kind), ...next])} />
        )}
      </div>
    </div>
  )
}

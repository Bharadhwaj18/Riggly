'use client'

import { Lock } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useToast } from '@/components/ui/Toaster'
import { ROLE_LABEL, ROLE_TEXT, levelAllowed, type Role } from '@/lib/access'
import { SECTIONS, type SectionKey, type SectionLevel, type SectionLevels } from '@/lib/workspace-sections'

/** Admin / Member / Guest as three cards. A card you can't pick looks greyed and says why when tapped. */
export function RoleCards({ value, onChange, blockedReason, disabled }: {
  value: Role
  onChange: (r: Role) => void
  /** Why a role can't be picked, or null when it can. */
  blockedReason: (r: Role) => string | null
  disabled?: boolean
}) {
  const toast = useToast()
  return (
    <div role="radiogroup" aria-label="Role" className="grid gap-2 sm:grid-cols-3">
      {(['admin', 'member', 'guest'] as const).map(r => {
        const why = blockedReason(r)
        return (
          <button key={r} type="button" role="radio" aria-checked={value === r} aria-disabled={!!why || disabled} title={why ?? undefined}
            onClick={() => { if (why) { toast(why, 'info'); return } if (!disabled) onChange(r) }}
            className={cn('rounded-xl border p-3 text-left transition-colors',
              why ? 'cursor-not-allowed border-dashed border-gray-200 opacity-60'
                : value === r ? 'border-brand-400 bg-brand-100 ring-1 ring-brand-400' : 'border-brand-200 hover:bg-brand-50')}>
            <span className="flex items-center gap-1.5 text-sm font-bold text-gray-900">{why && <Lock className="h-3.5 w-3.5 text-gray-400" />}{ROLE_LABEL[r]}</span>
            <span className="block text-xs text-gray-500">{ROLE_TEXT[r]}</span>
          </button>
        )
      })}
    </div>
  )
}

const LEVELS: { value: Exclude<SectionLevel, 'items'>; label: string }[] = [
  { value: 'none', label: 'Hidden' },
  { value: 'view', label: 'View' },
  { value: 'edit', label: 'Edit' },
]

/**
 * One row per feature with Hidden / View / Edit. Levels above `max` (what the person setting it has) are greyed
 * and explain themselves. Old "Only these" values show as Hidden.
 */
export function SectionLevelPicker({ value, onChange, offSections = [], max, disabled }: {
  value: SectionLevels
  onChange: (next: SectionLevels) => void
  offSections?: SectionKey[]
  /** Never more than this per feature (members inviting). Omit for admins. */
  max?: SectionLevels
  disabled?: boolean
}) {
  const toast = useToast()
  return (
    <ul className="divide-y divide-brand-100 overflow-hidden rounded-xl border border-brand-200 bg-white">
      {SECTIONS.filter(s => !offSections.includes(s.key)).map(s => {
        const cur = value[s.key] === 'items' ? 'none' : value[s.key]
        return (
          <li key={s.key} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
            <span className={cn('text-sm font-bold', cur === 'none' ? 'text-gray-400' : 'text-gray-900')}>{s.label}</span>
            <div role="radiogroup" aria-label={`${s.label} access`} className="inline-flex rounded-lg border border-brand-200 p-0.5">
              {LEVELS.map(o => {
                const over = !!max && !levelAllowed(o.value, max[s.key] === 'items' ? 'none' : max[s.key])
                return (
                  <button key={o.value} type="button" role="radio" aria-checked={cur === o.value} aria-disabled={over || disabled}
                    title={over ? `You can’t give more than you have in ${s.label}.` : undefined}
                    onClick={() => { if (over) { toast(`You can’t give more than you have in ${s.label}.`, 'info'); return } if (!disabled) onChange({ ...value, [s.key]: o.value }) }}
                    className={cn('min-h-8 rounded-md px-3 text-xs font-bold transition-colors',
                      over ? 'cursor-not-allowed text-gray-300'
                        : cur === o.value ? (o.value === 'none' ? 'bg-gray-100 text-gray-700' : 'bg-brand-400 text-white') : 'text-gray-500 hover:bg-brand-50')}>
                    {o.label}
                  </button>
                )
              })}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

'use client'
import { isVocalGroup } from '@/lib/vocal'

import { useState, useTransition, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { Eye, Pencil, Plus } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Select } from '@/components/ui/Select'
import { useToast } from '@/components/ui/Toaster'
import { cn } from '@/lib/utils'
import { saveGroupNotes } from '@/actions/groups'
import { MAX_GROUP_NOTES, type WorkspaceGroup } from '@/lib/groups'
import { GroupTag } from './GroupsSettings'

export interface NoteView {
  content: string
  updatedByName: string | null
  updatedAt: string
}

interface Props {
  songId: string
  groups: WorkspaceGroup[]
  /** Groups the viewer is in. They see only these groups' views (a tab each when more than one), opening on the first. */
  myGroupIds: string[]
  /** Owners and admins can preview any group's view. */
  isAdmin: boolean
  canEditSongs: boolean
  notes: Record<string, NoteView>
  /** The chord chart, rendered by the page. Kept mounted while hidden so its transpose survives a tab switch. */
  chart: ReactNode
}

const CHART = 'chart'

/** A song as each group sees it: the chord chart, or the group's own notes for this song. */
export function SongViews({ songId, groups, myGroupIds, isAdmin, canEditSongs, notes, chart }: Props) {
  const mine = groups.filter(g => myGroupIds.includes(g.id))
  const others = isAdmin ? groups.filter(g => !myGroupIds.includes(g.id)) : []
  const [view, setView] = useState<string>(mine[0]?.id ?? CHART)
  const found = groups.find(g => g.id === view) ?? null
  // A vocal group always gets its lyrics, whatever it's set to see.
  const active = found && isVocalGroup(found.name) ? { ...found, sees: 'notes' as const } : found
  const showChart = !active || active.sees === 'chart'

  // No groups for this person to see: the song looks as it always has.
  if (!mine.length && !others.length) return <>{chart}</>

  return (
    <div className="min-w-0 space-y-3">
      {mine.length > 1 && (
        <div role="tablist" aria-label="View" className="no-scrollbar flex gap-1 overflow-x-auto rounded-xl bg-brand-100/70 p-1">
          {mine.map(g => {
            const on = view === g.id
            return (
              <button key={g.id} type="button" role="tab" aria-selected={on} onClick={() => setView(g.id)}
                className={cn('flex min-h-10 flex-1 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-extrabold', on ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600')}>
                <span aria-hidden className="h-2.5 w-2.5 rounded-[3px]" style={{ background: g.color }} />
                {g.name}
              </button>
            )
          })}
        </div>
      )}

      {others.length > 0 && (
        <label className="flex items-center gap-2 rounded-xl border border-brand-200 bg-white px-3 py-2 text-sm">
          <Eye className="h-4 w-4 shrink-0 text-gray-500" />
          <span className="flex-1 font-semibold text-gray-600">Preview as</span>
          <Select value={others.some(g => g.id === view) ? view : ''} onChange={e => setView(e.target.value || (mine[0]?.id ?? CHART))}
            className="max-w-[55%] rounded-lg border border-brand-200 bg-white px-2 py-1 text-sm font-extrabold text-gray-900">
            <option value="">Your view</option>
            {others.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
          </Select>
        </label>
      )}

      {active?.sees === 'notes' && (
        <GroupNotes key={active.id} songId={songId} group={active} note={notes[active.id]}
          canEdit={canEditSongs || myGroupIds.includes(active.id)} />
      )}

      <div hidden={!showChart}>{chart}</div>
    </div>
  )
}

function GroupNotes({ songId, group, note, canEdit }: {
  songId: string
  group: WorkspaceGroup
  note: NoteView | undefined
  canEdit: boolean
}) {
  const router = useRouter()
  const toast = useToast()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [pending, startTransition] = useTransition()
  const hasNotes = !!note?.content.trim()
  // A vocal group's notes are the song's lyrics: written and read as words, and shown in the app's stage mode.
  const lyrics = isVocalGroup(group.name)

  const startEditing = () => { setDraft(note?.content ?? ''); setEditing(true) }
  const save = () => startTransition(async () => {
    const res = await saveGroupNotes(songId, group.id, draft)
    if (res.error) { toast(res.error, 'error'); return }
    toast(lyrics ? 'Lyrics saved' : `${group.name} notes saved`, 'success')
    setEditing(false)
    router.refresh()
  })

  if (editing) {
    return (
      <div className="animate-fade-in space-y-3 rounded-2xl border border-brand-200 bg-white p-3">
        <div className="flex items-center justify-between"><GroupTag group={group} /><span className="text-xs font-semibold text-gray-500">{lyrics ? 'Vocals see these in stage mode' : `Everyone in ${group.name} sees this`}</span></div>
        <textarea autoFocus value={draft} onChange={e => setDraft(e.target.value)} maxLength={MAX_GROUP_NOTES} aria-label={lyrics ? 'Lyrics' : `${group.name} notes`}
          placeholder={lyrics ? 'Paste or type the lyrics. Put each section name on its own line, e.g.\n[Verse 1]\n…\n[Chorus]\n…' : 'Write it section by section, e.g.\nIntro  : 4 bars, rim click\nVerse  : half-time feel\nChorus : open hat on 2 and 4'}
          className={`min-h-[240px] w-full resize-y rounded-xl border border-brand-200 bg-white p-3 ${lyrics ? 'text-base leading-7' : 'font-mono text-[13px] leading-relaxed'} text-gray-900 placeholder-gray-400 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-400/30`} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => setEditing(false)}>Cancel</Button>
          <Button type="button" onClick={save} loading={pending}>{lyrics ? 'Save lyrics' : 'Save notes'}</Button>
        </div>
      </div>
    )
  }

  if (!hasNotes) {
    return (
      <div className="space-y-2">
        <div className="flex flex-col items-center gap-2.5 rounded-2xl border-2 border-dashed border-brand-200 px-4 py-6 text-center">
          <GroupTag group={group} />
          <p className="font-extrabold text-gray-900">{lyrics ? 'No lyrics for this song yet' : `No ${group.name} notes for this song yet`}</p>
          <p className="max-w-xs text-sm text-gray-500">
            {lyrics ? (canEdit ? 'Add them here and vocals will see them in stage mode on the app.' : `Someone in ${group.name} can add them.`) : canEdit ? `Write what ${group.name} plays or sings, section by section. Everyone in ${group.name} will see it here.` : `Someone in ${group.name} can add them.`}
          </p>
          {canEdit && (
            <button type="button" onClick={startEditing} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-brand-600 px-4 text-sm font-extrabold text-white hover:bg-brand-700">
              <Plus className="h-4 w-4" />{lyrics ? 'Add the lyrics' : `Write the ${group.name} notes`}
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-2">
      <div className="animate-fade-in space-y-3 rounded-2xl border border-brand-200 bg-white p-4">
        <div className="flex items-center gap-2">
          <GroupTag group={group} />
          <span className="min-w-0 flex-1 truncate text-right text-xs font-semibold text-gray-500">
            {note?.updatedByName ? `Edited by ${note.updatedByName} · ` : ''}{new Date(note!.updatedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })}
          </span>
          {canEdit && (
            <button type="button" onClick={startEditing} aria-label={lyrics ? 'Edit the lyrics' : `Edit the ${group.name} notes`}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-brand-50 hover:text-gray-800">
              <Pencil className="h-4 w-4" />
            </button>
          )}
        </div>
        <p className={`whitespace-pre-wrap break-words text-gray-900 ${lyrics ? 'text-[17px] leading-8' : 'font-mono text-[14px] leading-7'}`}>{note!.content}</p>
      </div>
    </div>
  )
}

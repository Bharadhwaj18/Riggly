'use client'

import { useState, useTransition, type ReactNode } from 'react'
import { Check, Pencil, Plus } from 'lucide-react'
import { Select } from '@/components/ui/Select'
import { Button } from '@/components/ui/Button'
import { useToast } from '@/components/ui/Toaster'
import { saveTranspose } from '@/actions/songs'
import { transposeChart } from '@/lib/chords/render'
import { getSemitoneDelta } from '@/lib/chords/transposer'
import { cn } from '@/lib/utils'
import { SectionLabel } from '@/components/ui/SectionLabel'
import { StatusPill } from '@/components/ui/StatusPill'
import { MUSICAL_KEYS, TIME_SIGNATURES } from '@/lib/utils'
import { useSongEdit, SaveIndicator } from './SongEditContext'

const field =
  'w-full rounded-md border border-brand-200 bg-white px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:border-brand-400 focus:outline-none focus:ring-1 focus:ring-brand-400'
const labelClass = 'mb-1 block text-xs font-extrabold uppercase tracking-[0.1em] text-gray-500'

/** The song's name, artist, key, tempo and time signature: read normally, typed into when unlocked. */
export function SongDetails({ cover, coverLink, songId, chart }: { cover?: ReactNode; coverLink?: ReactNode; songId?: string; chart?: string | null }) {
  const edit = useSongEdit()
  if (!edit) return null
  const { details, setDetail, locked, detailsError } = edit
  if (edit.inline) return <InlineDetails cover={cover} coverLink={coverLink} songId={songId} chart={chart ?? ''} />

  if (locked) {
    return (
      <div className="flex min-w-0 items-center gap-4">
        {cover}
        <div className="min-w-0">
          <h1 className="text-3xl font-bold text-gray-900">{details.title}</h1>
          {details.artist && <p className="mt-0.5 text-gray-500">{details.artist}</p>}
          {coverLink}
          <div className="mt-3 flex flex-wrap gap-2">
            {details.song_key && (
              <span className="inline-flex items-center rounded-full bg-hero px-3 py-1 text-xs font-bold text-hero-fg">Key of {details.song_key}</span>
            )}
            {details.bpm && <StatusPill className="px-3 py-1 text-xs">{details.bpm} BPM</StatusPill>}
            {details.time_signature && <StatusPill className="px-3 py-1 text-xs">{details.time_signature}</StatusPill>}
          </div>
        </div>
      </div>
    )
  }

  const titleMissing = detailsError === 'The song needs a name'
  return (
    <div className="grid w-full min-w-0 grid-cols-2 gap-3 sm:grid-cols-6">
      <div className="col-span-2 sm:col-span-6">
        <label htmlFor="song-title" className="sr-only">Song name</label>
        <input
          id="song-title"
          value={details.title}
          onChange={e => setDetail('title', e.target.value)}
          placeholder="Song name"
          aria-invalid={titleMissing}
          className="w-full rounded-lg border border-brand-200 bg-white px-3 py-1.5 text-3xl font-bold text-gray-900 placeholder-gray-400 focus:border-brand-400 focus:outline-none focus:ring-1 focus:ring-brand-400 aria-[invalid=true]:border-red-500"
        />
      </div>
      <div className="col-span-2 sm:col-span-6">
        <label htmlFor="song-artist" className={labelClass}>Artist</label>
        <input id="song-artist" value={details.artist} onChange={e => setDetail('artist', e.target.value)} placeholder="Original artist" className={field} />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="song-key" className={labelClass}>Key</label>
        <Select id="song-key" value={details.song_key} onChange={e => setDetail('song_key', e.target.value)} className={field}>
          <option value="">—</option>
          {MUSICAL_KEYS.map(k => <option key={k} value={k}>{k}</option>)}
        </Select>
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="song-bpm" className={labelClass}>Tempo (BPM)</label>
        <input
          id="song-bpm"
          type="number"
          inputMode="numeric"
          min={20}
          max={280}
          value={details.bpm ?? ''}
          onChange={e => {
            const n = parseInt(e.target.value, 10)
            setDetail('bpm', Number.isNaN(n) ? null : n)
          }}
          placeholder="120"
          className={field}
        />
      </div>
      <div className="col-span-2 sm:col-span-2">
        <label htmlFor="song-time" className={labelClass}>Time signature</label>
        <Select id="song-time" value={details.time_signature} onChange={e => setDetail('time_signature', e.target.value)} className={field}>
          <option value="">—</option>
          {TIME_SIGNATURES.map(t => <option key={t} value={t}>{t}</option>)}
        </Select>
      </div>
    </div>
  )
}

/** The band notes: shown when there are some, and always editable when the song is unlocked. */
export function SongNotesCard() {
  const edit = useSongEdit()
  if (!edit) return null
  const { details, setDetail } = edit
  // Inline: the notes open on a tap; editors see a way to add some when there are none.
  const locked = edit.inline ? edit.active !== 'notes' : edit.locked
  if (edit.inline && locked && !details.notes) {
    return edit.canEdit ? (
      <button type="button" onClick={() => edit.open('notes')} className="flex w-full items-center gap-1.5 rounded-2xl border border-dashed border-amber-300 px-4 py-3 text-sm font-bold text-amber-700 hover:bg-amber-50">
        <Plus className="h-4 w-4" /> Add band notes
      </button>
    ) : null
  }
  if (locked && !details.notes) return null
  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <SectionLabel className="mb-1.5 text-amber-700">Band notes</SectionLabel>
      {locked ? (
        edit.inline && edit.canEdit
          ? <button type="button" onClick={() => edit.open('notes')} title="Tap to edit" className="block w-full whitespace-pre-wrap text-left hover:opacity-80">{details.notes}</button>
          : <p className="whitespace-pre-wrap">{details.notes}</p>
      ) : (
        <textarea
          value={details.notes}
          onChange={e => setDetail('notes', e.target.value)}
          rows={Math.max(3, details.notes.split('\n').length + 1)}
          placeholder="Capo, special instructions, dynamics…"
          aria-label="Band notes"
          autoFocus={edit.inline}
          className="w-full resize-y rounded-md border border-amber-200 bg-white/70 px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:border-amber-400 focus:outline-none focus:ring-1 focus:ring-amber-400"
        />
      )}
      {edit.inline && !locked && <div className="mt-2"><DoneRow /></div>}
    </div>
  )
}

const pill = 'inline-flex min-h-8 items-center gap-1 rounded-full px-3 py-1 text-xs font-bold'
const addPill = cn(pill, 'border border-dashed border-brand-300 text-gray-500 hover:border-brand-400 hover:text-gray-800')

/** Done for whatever detail is open, with how saving is going. */
function DoneRow() {
  const edit = useSongEdit()!
  return (
    <div className="flex items-center justify-between gap-3">
      <SaveIndicator />
      <Button size="sm" onClick={() => { void edit.finish() }}><Check className="h-4 w-4" /> Done</Button>
    </div>
  )
}

/** Tap the name, the key, the tempo or the time signature to change just that one. */
function InlineDetails({ cover, coverLink, songId, chart }: { cover?: ReactNode; coverLink?: ReactNode; songId?: string; chart: string }) {
  const edit = useSongEdit()!
  const { details, setDetail, detailsError, active, open, canEdit } = edit
  const toast = useToast()
  const [moveChords, setMoveChords] = useState(true)
  const [keyPending, startKey] = useTransition()
  const tap = (part: string) => (canEdit ? () => open(part) : undefined)
  const editable = canEdit ? 'cursor-pointer rounded-lg hover:bg-brand-50 -mx-1 px-1' : ''

  const changeKey = (next: string) => {
    const from = details.song_key
    // Moving the chords with the key: only when both keys are known and the song has chords.
    if (moveChords && from && next && chart.trim() && songId) {
      const delta = getSemitoneDelta(from, next)
      startKey(async () => {
        const res = await saveTranspose(songId, transposeChart(chart, delta), next)
        if (res.error) { toast(res.error, 'error'); return }
        toast(`Key changed to ${next}, chords moved too`, 'success')
        await edit.finish()
      })
      return
    }
    setDetail('song_key', next)
  }

  return (
    <div className="flex min-w-0 items-center gap-4">
      {cover}
      <div className="min-w-0 flex-1">
        {active === 'title' ? (
          <div className="space-y-2 rounded-xl border border-brand-300 bg-white p-3">
            <input autoFocus value={details.title} onChange={e => setDetail('title', e.target.value)} placeholder="Song name" aria-label="Song name"
              aria-invalid={detailsError === 'The song needs a name'}
              className="w-full rounded-lg border border-brand-200 bg-white px-3 py-1.5 text-2xl font-bold text-gray-900 focus:border-brand-400 focus:outline-none aria-[invalid=true]:border-red-500" />
            <input value={details.artist} onChange={e => setDetail('artist', e.target.value)} placeholder="Original artist" aria-label="Artist" className={field} />
            <DoneRow />
          </div>
        ) : (
          <div onClick={tap('title')} role={canEdit ? 'button' : undefined} tabIndex={canEdit ? 0 : undefined}
            onKeyDown={canEdit ? e => { if (e.key === 'Enter') open('title') } : undefined}
            title={canEdit ? 'Tap to change the name or artist' : undefined} className={cn('group', editable)}>
            <h1 className="text-3xl font-bold text-gray-900">
              {details.title}
              {canEdit && <Pencil className="ml-2 inline h-4 w-4 align-middle text-gray-400 opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-60" />}
            </h1>
            {details.artist ? <p className="mt-0.5 text-gray-500">{details.artist}</p> : canEdit && <p className="mt-0.5 text-sm text-gray-400">Add the artist</p>}
          </div>
        )}
        {coverLink}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {details.song_key
            ? <button type="button" disabled={!canEdit} onClick={tap('key')} className={cn(pill, 'bg-hero text-hero-fg', active === 'key' && 'ring-2 ring-brand-400')}>Key of {details.song_key}</button>
            : canEdit && <button type="button" onClick={() => open('key')} className={addPill}><Plus className="h-3 w-3" /> Key</button>}
          {details.bpm
            ? <button type="button" disabled={!canEdit} onClick={tap('bpm')} className={cn(pill, 'border border-brand-200 text-gray-700', active === 'bpm' && 'ring-2 ring-brand-400')}>{details.bpm} BPM</button>
            : canEdit && <button type="button" onClick={() => open('bpm')} className={addPill}><Plus className="h-3 w-3" /> BPM</button>}
          {details.time_signature
            ? <button type="button" disabled={!canEdit} onClick={tap('time')} className={cn(pill, 'border border-brand-200 text-gray-700', active === 'time' && 'ring-2 ring-brand-400')}>{details.time_signature}</button>
            : canEdit && <button type="button" onClick={() => open('time')} className={addPill}><Plus className="h-3 w-3" /> Time</button>}
        </div>

        {active === 'key' && (
          <div className="mt-2 max-w-sm space-y-2 rounded-xl border border-brand-300 bg-white p-3">
            <label htmlFor="song-key" className={labelClass}>Key</label>
            <Select id="song-key" value={details.song_key} disabled={keyPending} onChange={e => changeKey(e.target.value)} className={field}>
              <option value="">—</option>
              {MUSICAL_KEYS.map(k => <option key={k} value={k}>{k}</option>)}
            </Select>
            {details.song_key && chart.trim() && (
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" checked={moveChords} onChange={e => setMoveChords(e.target.checked)} className="h-4 w-4 accent-brand-400" />
                Move the chords to the new key too
              </label>
            )}
            <DoneRow />
          </div>
        )}
        {active === 'bpm' && (
          <div className="mt-2 max-w-sm space-y-2 rounded-xl border border-brand-300 bg-white p-3">
            <label htmlFor="song-bpm" className={labelClass}>Tempo (BPM)</label>
            <input id="song-bpm" autoFocus type="number" inputMode="numeric" min={20} max={280} value={details.bpm ?? ''} placeholder="120" className={field}
              onChange={e => { const n = parseInt(e.target.value, 10); setDetail('bpm', Number.isNaN(n) ? null : n) }}
              onKeyDown={e => { if (e.key === 'Enter') void edit.finish() }} />
            <DoneRow />
          </div>
        )}
        {active === 'time' && (
          <div className="mt-2 max-w-sm space-y-2 rounded-xl border border-brand-300 bg-white p-3">
            <label htmlFor="song-time" className={labelClass}>Time signature</label>
            <Select id="song-time" value={details.time_signature} onChange={e => setDetail('time_signature', e.target.value)} className={field}>
              <option value="">—</option>
              {TIME_SIGNATURES.map(t => <option key={t} value={t}>{t}</option>)}
            </Select>
            <DoneRow />
          </div>
        )}
      </div>
    </div>
  )
}

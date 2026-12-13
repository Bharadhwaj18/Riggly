'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { AlertCircle, Check, Loader2, MonitorPlay, Pencil, WifiOff } from 'lucide-react'
import { saveSongDetails } from '@/actions/songs'
import { Button } from '@/components/ui/Button'
import { ReasonButton } from '@/components/ui/ReasonButton'
import { useOnline } from '@/hooks/useOnline'
import { useToast } from '@/components/ui/Toaster'
import { cn } from '@/lib/utils'
import type { SongDetailsData } from '@/lib/validators'

export type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'error'

/** How long typing has to pause before a change is saved. */
export const AUTOSAVE_DELAY_MS = 1200

interface SongEdit {
  canEdit: boolean
  locked: boolean
  unlock: () => void
  lock: () => Promise<void>
  /** The song's details as currently typed (saved a moment after typing stops). */
  details: SongDetailsData
  setDetail: <K extends keyof SongDetailsData>(field: K, value: SongDetailsData[K]) => void
  detailsError: string | null
  /** The save state of everything on the page, for the indicator next to the lock. */
  saveState: SaveState
  retry: () => void
  /** Other parts of the page (the chord chart) report how their saving is going… */
  reportSave: (part: string, state: SaveState) => void
  /** …and hand over a function that saves anything waiting, called when the song is locked. */
  registerFlush: (part: string, flush: () => Promise<void>) => () => void
  /** Stage mode: opened from the page header, shown by the chord chart. */
  stageOpen: boolean
  setStageOpen: (open: boolean) => void
  /** Edit in place: no page-wide edit mode; one part at a time ("section:<id>", "title", "key"...) is open. */
  inline: boolean
  active: string | null
  /** Open one part for editing (saving whatever was open before). */
  open: (part: string) => void
  /** Close the open part: save what's waiting and refresh. */
  finish: () => Promise<void>
}

const SongEditContext = createContext<SongEdit | null>(null)

export function useSongEdit() {
  return useContext(SongEditContext)
}

const RANK: Record<SaveState, number> = { idle: 0, saved: 1, pending: 2, saving: 3, error: 4 }

interface Props {
  songId: string
  canEdit: boolean
  initial: SongDetailsData
  children: ReactNode
  /** Open straight into Stage mode (e.g. from a setlist's "Stage mode" button). */
  autoStage?: boolean
  /** Edit one part at a time in place, instead of a page-wide edit mode. */
  inline?: boolean
}

/**
 * The song page's edit mode. Normally everything reads as usual; after Edit, the details, band notes and
 * chord chart are all typed into in place and saved automatically, until Done. (`locked` = not editing.)
 */
export function SongEditProvider({ songId, canEdit, initial, children, autoStage = false, inline = false }: Props) {
  const [active, setActive] = useState<string | null>(null)
  const activeRef = useRef<string | null>(null)
  const [locked, setLocked] = useState(true)
  const [stageOpen, setStageOpen] = useState(autoStage)
  const [details, setDetails] = useState(initial)
  const [detailsState, setDetailsState] = useState<SaveState>('idle')
  const [detailsError, setDetailsError] = useState<string | null>(null)
  const [partStates, setPartStates] = useState<Record<string, SaveState>>({})
  const router = useRouter()
  const toast = useToast()

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pending = useRef<SongDetailsData | null>(null)
  const inFlight = useRef<Promise<void> | null>(null)
  const flushers = useRef(new Map<string, () => Promise<void>>())

  // Fresh details from the server (after locking, or someone else's save) while nothing is waiting.
  const [prevInitial, setPrevInitial] = useState(initial)
  if (initial !== prevInitial) {
    setPrevInitial(initial)
    if (locked && detailsState !== 'pending' && detailsState !== 'saving') setDetails(initial)
  }

  const flushDetails = useCallback(async (): Promise<void> => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null }
    if (inFlight.current) await inFlight.current
    const next = pending.current
    if (!next) return
    pending.current = null
    setDetailsState('saving')
    const run = saveSongDetails(songId, next).then(result => {
      if (result.error) {
        if (!pending.current) pending.current = next
        setDetailsState('error')
        setDetailsError(result.error)
      } else {
        setDetailsError(null)
        setDetailsState(pending.current ? 'pending' : 'saved')
      }
    }).catch(() => {
      if (!pending.current) pending.current = next
      setDetailsState('error')
      toast('Couldn’t save the song details — check your connection.', 'error')
    })
    inFlight.current = run
    await run
    inFlight.current = null
  }, [songId, toast])

  // The latest details, for building the next change without waiting for a re-render.
  const detailsRef = useRef(details)
  useEffect(() => { detailsRef.current = details }, [details])

  const setDetail = useCallback(<K extends keyof SongDetailsData>(field: K, value: SongDetailsData[K]) => {
    const next = { ...detailsRef.current, [field]: value }
    detailsRef.current = next
    setDetails(next)
    if (timer.current) { clearTimeout(timer.current); timer.current = null }
    if (!next.title.trim()) {
      // Don't save a song with no name; keep what was typed and say why.
      pending.current = null
      setDetailsError('The song needs a name')
      setDetailsState('error')
      return
    }
    setDetailsError(null)
    pending.current = next
    setDetailsState('pending')
    timer.current = setTimeout(() => { void flushDetails() }, AUTOSAVE_DELAY_MS)
  }, [flushDetails])

  const reportSave = useCallback((part: string, state: SaveState) => {
    setPartStates(prev => (prev[part] === state ? prev : { ...prev, [part]: state }))
  }, [])

  const registerFlush = useCallback((part: string, flush: () => Promise<void>) => {
    flushers.current.set(part, flush)
    return () => { flushers.current.delete(part) }
  }, [])

  const unlock = useCallback(() => {
    setDetailsState('idle')
    setPartStates({})
    setLocked(false)
  }, [])

  const lock = useCallback(async () => {
    setLocked(true)
    // A blank name can't be saved: put the saved one back.
    setDetails(prev => (prev.title.trim() ? prev : { ...prev, title: initial.title }))
    setDetailsError(null)
    await Promise.all([flushDetails(), ...[...flushers.current.values()].map(f => f())])
    router.refresh()
  }, [flushDetails, initial.title, router])

  const retry = useCallback(() => {
    void flushDetails()
    for (const f of flushers.current.values()) void f()
  }, [flushDetails])

  // Warn before closing the tab with details still waiting to save, and save them when leaving the page.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (pending.current) e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('beforeunload', warn)
      if (pending.current) void flushDetails()
    }
  }, [flushDetails])

  const finish = useCallback(async () => {
    activeRef.current = null
    setActive(null)
    setDetails(prev => (prev.title.trim() ? prev : { ...prev, title: initial.title }))
    setDetailsError(null)
    await Promise.all([flushDetails(), ...[...flushers.current.values()].map(f => f())])
    router.refresh()
  }, [flushDetails, initial.title, router])

  const open = useCallback((part: string) => {
    if (!canEdit) return
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      toast('You’re offline. Editing needs the internet, so you can change this once you’re back online.', 'error')
      return
    }
    const prev = activeRef.current
    if (prev && prev !== part) {
      void flushDetails()
      for (const f of flushers.current.values()) void f()
    }
    activeRef.current = part
    setActive(part)
  }, [canEdit, flushDetails, toast])

  const saveState = [detailsState, ...Object.values(partStates)].reduce<SaveState>((a, b) => (RANK[b] > RANK[a] ? b : a), 'idle')

  const value = useMemo<SongEdit>(() => ({
    canEdit, locked, unlock, lock, details, setDetail, detailsError, saveState, retry, reportSave, registerFlush, stageOpen, setStageOpen,
    inline, active, open, finish,
  }), [canEdit, locked, unlock, lock, details, setDetail, detailsError, saveState, retry, reportSave, registerFlush, stageOpen, inline, active, open, finish])

  return <SongEditContext.Provider value={value}>{children}</SongEditContext.Provider>
}

/** Edit (to type into the song in place) and, while editing, Done, with how saving is going. */
export function EditToggle({ showStatus = true, className }: { showStatus?: boolean; className?: string }) {
  const edit = useSongEdit()
  const online = useOnline()
  if (!edit?.canEdit) return null
  const { locked, unlock, lock } = edit
  // Changes can't be saved without a connection (a saved offline copy is read-only), so editing waits.
  if (!online && locked) {
    return (
      <div className={cn('flex items-center gap-3', className)}>
        <ReasonButton size="sm" variant="secondary" blocked="You’re offline. Editing needs the internet, so you can edit this song once you’re back online.">
          <WifiOff className="h-4 w-4" /> Offline
        </ReasonButton>
      </div>
    )
  }
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <Button
        size="sm"
        variant={locked ? 'secondary' : 'primary'}
        onClick={locked ? unlock : () => { void lock() }}
        aria-pressed={!locked}
        title={locked ? 'Edit this song right here' : 'Finish editing'}
      >
        {locked ? <Pencil className="h-4 w-4" /> : <Check className="h-4 w-4" />}
        {locked ? 'Edit' : 'Done'}
      </Button>
      {showStatus && !locked && <SaveIndicator />}
    </div>
  )
}

/** Kept for older call sites (Rehearse's player). */
export const LockToggle = EditToggle

/** While editing: a dark bar that stays at the top of the screen with how saving is going and Done. */
export function EditingBar() {
  const edit = useSongEdit()
  if (!edit || edit.locked) return null
  return (
    <div className="sticky top-2 z-30 mb-4 flex items-center justify-between gap-3 rounded-xl bg-hero px-4 py-2.5 text-hero-fg shadow-lg">
      <div className="flex min-w-0 items-center gap-2 text-sm font-bold">
        <Pencil className="h-4 w-4 shrink-0" />
        <span className="shrink-0">Editing</span>
        <span className="text-hero-muted">·</span>
        <span className="min-w-0 truncate [&_*]:!text-hero-muted"><SaveIndicator /></span>
      </div>
      <button
        type="button"
        onClick={() => { void edit.lock() }}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-sm font-bold text-brand-700 hover:bg-brand-50"
      >
        <Check className="h-4 w-4" /> Done
      </button>
    </div>
  )
}

/** Opens Stage mode for this song. Hidden while editing (Done first). */
export function StageButton({ className }: { className?: string }) {
  const edit = useSongEdit()
  if (!edit || !edit.locked || edit.active) return null
  return (
    <Button size="sm" variant="secondary" className={className} onClick={() => edit.setStageOpen(true)}>
      <MonitorPlay className="h-4 w-4" /> Stage mode
    </Button>
  )
}

export function SaveIndicator() {
  const edit = useSongEdit()
  if (!edit) return null
  const { saveState, detailsError, retry } = edit
  const base = 'inline-flex items-center gap-1.5 text-xs font-bold'
  if (saveState === 'error') {
    if (detailsError === 'The song needs a name') {
      return <span className={cn(base, 'text-red-600')}><AlertCircle className="h-3.5 w-3.5" /> The song needs a name</span>
    }
    return (
      <button type="button" onClick={retry} className={cn(base, 'text-red-600 hover:underline')}>
        <AlertCircle className="h-3.5 w-3.5" /> {detailsError ? `${detailsError} — tap to retry` : 'Not saved — tap to retry'}
      </button>
    )
  }
  if (saveState === 'pending' || saveState === 'saving') {
    return <span className={cn(base, 'text-gray-500')}><Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving…</span>
  }
  if (saveState === 'saved') {
    return <span className={cn(base, 'text-emerald-700')}><Check className="h-3.5 w-3.5" /> Saved</span>
  }
  return <span className={cn(base, 'text-gray-500')}>Changes save as you type</span>
}

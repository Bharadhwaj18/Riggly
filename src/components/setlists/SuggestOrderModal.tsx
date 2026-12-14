'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowDownUp } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { ReasonButton } from '@/components/ui/ReasonButton'
import { useToast } from '@/components/ui/Toaster'
import { reorderSetlistSongs } from '@/actions/setlists'
import { suggestOrder } from '@/lib/setOrder'
import type { HistoryRow, SuggestSong } from '@/lib/suggest'

interface Props {
  setlistId: string
  /** This set's songs, in their current order. */
  items: { song: SuggestSong; section: string | null }[]
  /** Other setlists' songs, to learn from. */
  history: HistoryRow[]
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

/** "Suggest order": a running order from your past sets, shown with reasons, applied only on Apply. */
export function SuggestOrderModal({ setlistId, items, history, open: openProp, onOpenChange }: Props) {
  const router = useRouter()
  const toast = useToast()
  const [ownOpen, setOwnOpen] = useState(false)
  const controlled = openProp !== undefined
  const open = controlled ? openProp : ownOpen
  const setOpen = (o: boolean) => { if (controlled) onOpenChange?.(o); else setOwnOpen(o) }
  const [pending, start] = useTransition()
  const ordered = useMemo(() => (open ? suggestOrder(items, history) : []), [open, items, history])
  const unchanged = ordered.every((o, i) => o.song.id === items[i]?.song.id)
  const blocked = items.length < 3 ? 'Add at least 3 songs first, so there’s an order to suggest.' : null

  const apply = () => start(async () => {
    try {
      await reorderSetlistSongs(setlistId, ordered.map(o => ({ songId: o.song.id, section: o.section })))
      toast('New order saved', 'success')
      setOpen(false)
      router.refresh()
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Couldn’t save the order', 'error')
    }
  })

  return (
    <>
      {!controlled && (
        <ReasonButton variant="secondary" blocked={blocked} onClick={() => setOpen(true)}>
          <ArrowDownUp className="h-4 w-4" /> Suggest order
        </ReasonButton>
      )}
      <Modal open={open} onOpenChange={setOpen} title="Suggested order"
        description="Based on your past sets: your usual openers and closers, what you play after what, and key, tempo and energy flow. Songs stay in their sections.">
        <div className="space-y-3">
          <ol className="max-h-[55dvh] divide-y divide-brand-100 overflow-y-auto rounded-xl border border-brand-200">
            {ordered.map((o, i) => {
              const header = o.section && o.section !== ordered[i - 1]?.section ? o.section : null
              const was = items.findIndex(it => it.song.id === o.song.id)
              return (
                <li key={o.song.id}>
                  {header && <div className="bg-brand-50 px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.1em] text-gray-500">{header}</div>}
                  <div className="flex min-h-12 items-center gap-3 px-3 py-2">
                    <span className="w-5 text-right text-xs font-bold text-gray-400">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-gray-900">{o.song.title}</span>
                      <span className="block truncate text-xs text-gray-500">{o.reason}</span>
                    </span>
                    {was !== i && <span className="shrink-0 text-[11px] text-gray-400">was {was + 1}</span>}
                  </div>
                </li>
              )
            })}
          </ol>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <ReasonButton onClick={apply} loading={pending} blocked={unchanged ? 'This is already the order it would suggest.' : null}>
              Apply this order
            </ReasonButton>
          </div>
        </div>
      </Modal>
    </>
  )
}

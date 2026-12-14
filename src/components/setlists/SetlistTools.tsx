'use client'

import { useEffect, useRef, useState, type ComponentProps } from 'react'
import { ArrowDownUp, Copy, MoreHorizontal, Upload } from 'lucide-react'
import { useToast } from '@/components/ui/Toaster'
import { SuggestOrderModal } from './SuggestOrderModal'
import { CopyFromSetlistModal } from './CopyFromSetlistModal'
import { BulkImportModal } from './BulkImportModal'

type Tool = 'order' | 'copy' | 'import'

interface Props {
  order: Omit<ComponentProps<typeof SuggestOrderModal>, 'open' | 'onOpenChange'>
  copy: Omit<ComponentProps<typeof CopyFromSetlistModal>, 'open' | 'onOpenChange'>
  bulk: Omit<ComponentProps<typeof BulkImportModal>, 'open' | 'onOpenChange'>
}

/** The setlist's less-used tools behind one "⋯" button, so the header stays one tidy row on a phone. */
export function SetlistTools({ order, copy, bulk }: Props) {
  const [menu, setMenu] = useState(false)
  const [tool, setTool] = useState<Tool | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const toast = useToast()

  useEffect(() => {
    if (!menu) return
    const onDown = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setMenu(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false) }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey) }
  }, [menu])

  const orderBlocked = order.items.length < 3 ? 'Add at least 3 songs first, so there’s an order to suggest.' : null
  const pick = (t: Tool) => {
    setMenu(false)
    if (t === 'order' && orderBlocked) { toast(orderBlocked, 'error'); return }
    setTool(t)
  }
  const item = 'flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm font-semibold text-gray-800 hover:bg-brand-50'

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setMenu(m => !m)} aria-label="Set tools" aria-expanded={menu} title="Set tools"
        className="flex h-10 w-10 items-center justify-center rounded-xl border border-brand-200 bg-white text-gray-600 hover:bg-brand-50 hover:text-gray-900">
        <MoreHorizontal className="h-5 w-5" />
      </button>
      {menu && (
        <div className="absolute right-0 top-full z-40 mt-1.5 w-56 rounded-xl border border-brand-200 bg-white p-1.5 shadow-lg">
          <button type="button" onClick={() => pick('import')} className={item}><Upload className="h-4 w-4 text-gray-500" /> Bulk import</button>
          <button type="button" onClick={() => pick('order')} className={item} aria-disabled={!!orderBlocked}>
            <ArrowDownUp className="h-4 w-4 text-gray-500" />
            <span className={orderBlocked ? 'text-gray-400' : undefined}>Suggest order</span>
          </button>
          <button type="button" onClick={() => pick('copy')} className={item}><Copy className="h-4 w-4 text-gray-500" /> Copy from a setlist</button>
        </div>
      )}
      <SuggestOrderModal {...order} open={tool === 'order'} onOpenChange={o => setTool(o ? 'order' : null)} />
      <CopyFromSetlistModal {...copy} open={tool === 'copy'} onOpenChange={o => setTool(o ? 'copy' : null)} />
      <BulkImportModal {...bulk} open={tool === 'import'} onOpenChange={o => setTool(o ? 'import' : null)} />
    </div>
  )
}

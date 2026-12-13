'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { MoreHorizontal } from 'lucide-react'

/** The song header's "⋯" menu, for the less-used actions (PDF and the like). */
export function SongMoreMenu({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-label="More actions"
        aria-expanded={open}
        className="flex h-8 w-9 items-center justify-center rounded-lg border border-brand-200 bg-white text-gray-600 hover:bg-brand-50 hover:text-gray-900"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {open && (
        <div className="absolute left-0 top-full z-40 sm:left-auto sm:right-0 mt-1.5 flex min-w-40 flex-col gap-1 rounded-xl border border-brand-200 bg-white p-1.5 shadow-lg [&_button]:w-full [&_button]:justify-start">
          {children}
        </div>
      )}
    </div>
  )
}

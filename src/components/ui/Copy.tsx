'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Copy } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useToast } from '@/components/ui/Toaster'
import { cn } from '@/lib/utils'

function useCopy() {
  const toast = useToast()
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      toast('Your browser didn’t allow copying. Select the text and copy it instead.', 'error')
      return
    }
    setCopied(true)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setCopied(false), 1500)
  }
  return { copied, copy }
}

/** A detail you can tap to copy: a phone number, an email, a reference. `value` is what gets copied. */
export function CopyText({ value, what, children, className }: { value: string; what: string; children?: ReactNode; className?: string }) {
  const { copied, copy } = useCopy()
  const Icon = copied ? Check : Copy
  return (
    <button type="button" onClick={() => void copy(value)} title={`Copy ${what.toLowerCase()}`}
      className={cn('inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-md py-1 text-left hover:bg-brand-100', className)}>
      <span className="min-w-0 whitespace-pre-line break-words">{children ?? value}</span>
      <Icon className={cn('h-3.5 w-3.5 shrink-0', copied ? 'text-green-600' : 'text-gray-400')} aria-hidden />
      {copied
        ? <span role="status" className="shrink-0 text-xs font-semibold text-green-600">Copied</span>
        : <span className="sr-only">Copy {what.toLowerCase()}</span>}
    </button>
  )
}

/** A button that copies a longer block, like a shipping label. */
export function CopyButton({ value, label }: { value: string; label: string }) {
  const { copied, copy } = useCopy()
  const Icon = copied ? Check : Copy
  return (
    <Button type="button" size="sm" variant="secondary" onClick={() => void copy(value)}>
      <Icon className="h-4 w-4" />{copied ? 'Copied' : label}
    </Button>
  )
}

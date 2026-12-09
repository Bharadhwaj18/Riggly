'use client'

import { useState } from 'react'
import { APP_NAME } from '@/lib/brand'
import { FileDown } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useToast } from '@/components/ui/Toaster'
import type { Setlist, Song } from '@/types'

function escapeHtml(str: string) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function buildSetlistPrintHtml(setlist: Setlist, songs: Song[]): string {
  const date = setlist.show_date
    ? new Date(setlist.show_date + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
    : null

  const rows = songs.map((song, i) => `
    <tr>
      <td>${i + 1}</td>
      <td><strong>${escapeHtml(song.title)}</strong></td>
      <td>${song.artist ? escapeHtml(song.artist) : '—'}</td>
      <td>${song.song_key ? escapeHtml(song.song_key) : '—'}</td>
      <td>${song.bpm ?? '—'}</td>
    </tr>
  `).join('')

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <title>${escapeHtml(setlist.title)} — Setlist</title>
  <style>
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    @page { margin: 0; }
    body { font-family: 'Manrope', 'Segoe UI', Helvetica, Arial, sans-serif; font-size: 14px; margin: 0; color: #16241d; }
    .head { background: #14392b; color: #fff; padding: 14mm 20mm 10mm; border-bottom: 1.2mm solid #1f5a43; }
    h1 { margin: 0 0 4px; font-family: 'Fraunces', Georgia, 'Times New Roman', serif; font-size: 26px; font-weight: 700; }
    .meta { color: #a9cdb8; font-size: 13px; margin: 0; }
    .notes { color: #5e6b63; font-size: 12px; font-style: italic; margin: 0 0 16px; }
    .body { padding: 10mm 20mm 14mm; }
    table { width: 100%; border-collapse: collapse; }
    th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #14392b; background: #e6ebe4; padding: 8px 8px; border-bottom: 2px solid #1f5a43; }
    td { padding: 10px 8px; border-bottom: 1px solid #dde1d8; vertical-align: middle; }
    tr:nth-child(even) td { background: #f6f7f4; }
    td:first-child { color: #8a968f; width: 32px; }
    .key { font-weight: 700; color: #1f5a43; }
    .footer { margin-top: 24px; font-size: 11px; color: #8a968f; text-align: right; }
  </style>
</head>
<body>
  <div class="head">
    <h1>${escapeHtml(setlist.title)}</h1>
    ${date || setlist.venue ? `<p class="meta">${[date, setlist.venue ? escapeHtml(setlist.venue) : ''].filter(Boolean).join(' · ')}</p>` : ''}
  </div>
  <div class="body">
    ${setlist.notes ? `<p class="notes">${escapeHtml(setlist.notes)}</p>` : ''}
    <table>
      <thead>
        <tr>
          <th>#</th><th>Title</th><th>Artist</th><th>Key</th><th>BPM</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    <p class="footer">${APP_NAME}</p>
  </div>
  <script>window.onload = () => { window.print(); }<\/script>
</body>
</html>`
}

export function SetlistPdfExport({ setlist, songs }: { setlist: Setlist; songs: Song[] }) {
  const [loading, setLoading] = useState(false)
  const toast = useToast()

  const handleExport = () => {
    setLoading(true)
    try {
      const html = buildSetlistPrintHtml(setlist, songs)
      const win = window.open('', '_blank')
      if (!win) {
        toast('Allow popups to export PDF', 'error')
        return
      }
      win.document.write(html)
      win.document.close()
    } catch {
      toast('PDF export failed', 'error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Button variant="secondary" size="sm" loading={loading} onClick={handleExport}>
      <FileDown className="h-4 w-4" /> PDF
    </Button>
  )
}

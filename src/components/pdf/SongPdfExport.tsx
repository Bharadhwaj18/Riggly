'use client'

import { useState } from 'react'
import { FileDown } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { getCss } from '@/lib/chords/formatter'
import { renderChartHtml } from '@/lib/chords/render'
import { getPrintChordSheetCss } from '@/lib/chords/theme'
import { useToast } from '@/components/ui/Toaster'
import type { Song } from '@/types'

function escapeHtml(str: string) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function buildSongPrintHtml(song: Song): string {
  let chordHtml = ''
  if (song.chord_chart) {
    try {
      chordHtml = renderChartHtml(song.chord_chart)
    } catch {
      chordHtml = `<pre style="white-space:pre-wrap">${escapeHtml(song.chord_chart)}</pre>`
    }
  }

  const meta: string[] = []
  if (song.song_key) meta.push(`Key: <strong>${escapeHtml(song.song_key)}</strong>`)
  if (song.bpm) meta.push(`${song.bpm} BPM`)
  if (song.time_signature) meta.push(escapeHtml(song.time_signature))

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <title>${escapeHtml(song.title)}</title>
  <style>
    ${getCss()}
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { font-family: monospace; font-size: 14px; margin: 20mm; color: #16241d; }
    h1 { margin: 0 0 4px; font-family: 'Fraunces', Georgia, 'Times New Roman', serif; font-size: 26px; color: #14392b; }
    .artist { color: #5e6b63; margin: 0 0 6px; font-family: 'Manrope', 'Segoe UI', Helvetica, Arial, sans-serif; }
    .meta { font-family: 'Manrope', 'Segoe UI', Helvetica, Arial, sans-serif; font-size: 12px; color: #5e6b63; margin-bottom: 4px; }
    .notes { font-family: 'Manrope', 'Segoe UI', Helvetica, Arial, sans-serif; font-size: 12px; color: #34443b; font-style: italic; margin-bottom: 16px; border-left: 3px solid #1f5a43; background: #f6f7f4; padding: 6px 10px; }
    hr { border: none; border-top: 2px solid #1f5a43; margin: 12px 0 16px; }
    ${getPrintChordSheetCss()}
  </style>
</head>
<body>
  <h1>${escapeHtml(song.title)}</h1>
  ${song.artist ? `<p class="artist">${escapeHtml(song.artist)}</p>` : ''}
  ${meta.length ? `<p class="meta">${meta.join(' &nbsp;·&nbsp; ')}</p>` : ''}
  ${song.notes ? `<p class="notes" style="white-space:pre-wrap">${escapeHtml(song.notes)}</p>` : ''}
  <hr/>
  ${chordHtml || '<p style="color:#aaa;font-family:sans-serif">No chord chart</p>'}
  <script>window.onload = () => { window.print(); }<\/script>
</body>
</html>`
}

export function SongPdfExport({ song }: { song: Song }) {
  const [loading, setLoading] = useState(false)
  const toast = useToast()

  const handleExport = () => {
    setLoading(true)
    try {
      const html = buildSongPrintHtml(song)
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

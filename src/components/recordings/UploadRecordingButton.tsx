'use client'

import { guestUploadProblem } from '@/lib/guest'
import { useRef, useState } from 'react'
import { Upload } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useToast } from '@/components/ui/Toaster'
import { createClient } from '@/lib/supabase/client'
import { createRecording } from '@/actions/recordings'

const BUCKET = 'recordings'
// Same limit as the bucket and the Record button: 50 MB per file.
const MAX_BYTES = 50 * 1024 * 1024

// Some browsers leave file.type empty for .m4a and friends, so fall back to the extension.
const BY_EXT: Record<string, string> = {
  mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav',
  ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', webm: 'audio/webm', flac: 'audio/flac', amr: 'audio/amr', '3gp': 'audio/3gpp',
}

function audioType(file: File): string | null {
  if (file.type.startsWith('audio/')) return file.type
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  return BY_EXT[ext] ?? null
}

/** Reads the length of an audio file in the browser. 0 if it can't tell. */
function durationOf(file: File): Promise<number> {
  return new Promise(resolve => {
    const url = URL.createObjectURL(file)
    const audio = new Audio()
    const done = (s: number) => { URL.revokeObjectURL(url); resolve(Number.isFinite(s) ? Math.round(s) : 0) }
    audio.preload = 'metadata'
    audio.onloadedmetadata = () => done(audio.duration)
    audio.onerror = () => done(0)
    setTimeout(() => done(0), 8000)
    audio.src = url
  })
}

/** Upload audio files you already have (a voice memo from your phone, a rehearsal take) as recordings. */
export function UploadRecordingButton({ userId, songId }: { userId: string; songId?: string | null }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const toast = useToast()

  const upload = async (files: File[]) => {
    const supabase = createClient()
    const guest = await guestUploadProblem(supabase)
    if (guest) { toast(guest, 'info'); return }
    let saved = 0
    for (const [i, file] of files.entries()) {
      const type = audioType(file)
      if (!type) { toast(`“${file.name}” isn’t an audio file, so it wasn’t uploaded.`, 'error'); continue }
      if (file.size > MAX_BYTES) { toast(`“${file.name}” is over 50 MB, too big to upload.`, 'error'); continue }
      setBusy(files.length > 1 ? `Uploading ${i + 1} of ${files.length}…` : 'Uploading…')
      const ext = file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : 'audio'
      const filePath = `${userId}/${crypto.randomUUID()}.${ext}`
      const [{ error: upErr }, durationSeconds] = await Promise.all([
        supabase.storage.from(BUCKET).upload(filePath, file, { contentType: type }),
        durationOf(file),
      ])
      if (upErr) { toast(`Couldn’t upload “${file.name}”: ${upErr.message}`, 'error'); continue }
      const res = await createRecording({ title: file.name.replace(/\.[^.]+$/, ''), filePath, durationSeconds, mimeType: type, songId })
      if (res.error) {
        await supabase.storage.from(BUCKET).remove([filePath])
        toast(`Couldn’t save “${file.name}”: ${res.error}`, 'error')
        continue
      }
      saved++
    }
    setBusy(null)
    if (saved) toast(saved === 1 ? 'Recording uploaded' : `${saved} recordings uploaded`, 'success')
  }

  return (
    <>
      <input
        ref={input} type="file" accept="audio/*,.m4a,.mp3,.wav,.aac,.ogg,.opus,.flac,.amr" multiple hidden
        onChange={e => { const files = [...(e.target.files ?? [])]; e.target.value = ''; if (files.length) void upload(files) }}
      />
      <Button variant="secondary" onClick={() => input.current?.click()} loading={!!busy}>
        <Upload className="h-4 w-4" /> {busy ?? 'Upload'}
      </Button>
    </>
  )
}

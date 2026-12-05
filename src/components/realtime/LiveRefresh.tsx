'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

type LiveTable = 'songs' | 'setlists' | 'setlist_songs' | 'song_references'

/**
 * Keeps a page current without a manual refresh: when anyone in the workspace changes one of these
 * tables (a song edited, a setlist reordered, a song added or flagged), the page's server data is
 * fetched again. Changes arrive in bursts (a reorder updates every row), so refreshes are bunched.
 * Renders nothing.
 */
export function LiveRefresh({ workspaceId, tables }: { workspaceId: string; tables: LiveTable[] }) {
  const router = useRouter()
  const key = tables.join(',')

  useEffect(() => {
    const supabase = createClient()
    let timer: ReturnType<typeof setTimeout> | undefined
    const refresh = () => {
      clearTimeout(timer)
      timer = setTimeout(() => router.refresh(), 400)
    }

    const channel = supabase.channel(`live:${workspaceId}:${key}`)
    for (const table of key.split(',')) {
      // Inserts and updates for this workspace; deletes can't be filtered by column, so listen to all of them.
      channel
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table, filter: `workspace_id=eq.${workspaceId}` }, refresh)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table, filter: `workspace_id=eq.${workspaceId}` }, refresh)
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table }, refresh)
    }
    channel.subscribe()

    // Coming back to the tab (phone unlocked, app reopened) may have missed changes: catch up once.
    const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      supabase.removeChannel(channel)
    }
  }, [router, workspaceId, key])

  return null
}

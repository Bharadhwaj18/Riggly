import Link from 'next/link'
import { sectionGuard } from '@/lib/section-guard'
import { Plus, ListMusic } from 'lucide-react'
import { getCachedSetlists, getCachedSetlistPreviewRows, getCachedPersonalSetlists } from '@/lib/data'
import { getWorkspaceContext } from '@/lib/workspace'
import { ScopeToggle } from '@/components/layout/ScopeToggle'
import { LiveRefresh } from '@/components/realtime/LiveRefresh'
import { PersonalShows } from '@/components/shows/PersonalShows'
import { todayISO } from '@/lib/shows'
import { formatDay } from '@/lib/access'
import { SetlistsBrowser, type PreviewSong } from '@/components/setlists/SetlistsBrowser'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'

const PREVIEW_SONGS = 5

export default async function SetlistsPage({ searchParams }: { searchParams: Promise<{ scope?: string }> }) {
  const denied = await sectionGuard('setlists')
  if (denied) return denied
  const { scope } = await searchParams
  // Your Personal space opens on setlists from every workspace, unless you pick "This one".
  const wsCtx = await getWorkspaceContext()
  if (wsCtx?.current.workspace.type === 'personal' && wsCtx.memberships.length > 1 && scope !== 'this') {
    return (
      <div className="max-w-3xl">
        <PageHeader title="Setlists" subtitle="From all your workspaces" action={<ScopeToggle all thisHref="/setlists?scope=this" allHref="/setlists" />} />
        <PersonalShows shows={await getCachedPersonalSetlists()} currentId={wsCtx.current.workspace.id} today={todayISO()} basePath="/setlists" noun="setlists" pastLabel="Earlier" />
      </div>
    )
  }
  const [setlists, songRows] = await Promise.all([getCachedSetlists(), getCachedSetlistPreviewRows()])

  const countMap: Record<string, number> = {}
  songRows.forEach(({ setlist_id }) => {
    countMap[setlist_id] = (countMap[setlist_id] ?? 0) + 1
  })

  const previews: Record<string, PreviewSong[]> = {}
  for (const row of songRows) {
    const song = row.song
    if (!song) continue
    const list = (previews[row.setlist_id] ??= [])
    if (list.length < PREVIEW_SONGS) list.push({ id: song.id, title: song.title, artist: song.artist, key: song.song_key })
  }

  const today = todayISO()
  const upcomingCount = setlists.filter(s => s.show_date && s.show_date >= today).length

  const canEdit = wsCtx?.current.sections.setlists === 'edit'
  // Only some setlists shared with them.
  const sharedOnly = wsCtx?.current.sections.setlists === 'items'
  const until = wsCtx?.current.accessUntil
  const newButton = canEdit ? (
    <Button asChild>
      <Link href="/setlists/new">
        <Plus className="h-4 w-4" /> New setlist
      </Link>
    </Button>
  ) : null

  return (
    <div>
      {wsCtx && <LiveRefresh workspaceId={wsCtx.current.workspace.id} tables={['setlists', 'setlist_songs', 'songs']} />}
      <PageHeader
        title="Setlists"
        subtitle={sharedOnly
          ? `${setlists.length} shared with you${until ? ` · until ${formatDay(until)}` : ''}`
          : `${setlists.length} ${setlists.length === 1 ? 'setlist' : 'setlists'}${upcomingCount ? ` · ${upcomingCount} for upcoming shows` : ''}`}
        action={newButton}
      />

      {!setlists.length ? (
        <EmptyState
          icon={<ListMusic className="h-12 w-12" />}
          title={sharedOnly ? 'No setlists shared with you yet' : 'No setlists yet'}
          description={canEdit ? 'Create a setlist for your next event' : sharedOnly ? 'Ask an admin to share one with you.' : 'Nothing to see here yet.'}
          action={newButton}
        />
      ) : (
        <SetlistsBrowser setlists={setlists} countMap={countMap} previews={previews} today={today} />
      )}
    </div>
  )
}

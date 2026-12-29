import { cache } from 'react'
import { didntHappen } from '@/types/shows'
import { isOutsiderRow } from '@/lib/merch-crew'
import { createClient } from '@/lib/supabase/server'
import { getWorkspaceContext } from '@/lib/workspace'
import { visibleFrom, withoutDemos } from '@/lib/demo'
import type { TaskData } from '@/types/tasks'
import { seesFrom, type GroupNote, type WorkspaceGroup } from '@/lib/groups'
import { toAccount, type FinanceAccount } from '@/lib/finance/accounts'
import { normaliseFinanceSettings } from '@/lib/finance/settings'
import { balancesByWorkspace } from '@/lib/finance/overview'
import { loadFinanceTotals, NO_TOTALS } from '@/lib/finance/ledger'
import { allRows } from '@/lib/supabase/all-rows'

export { getCachedUser } from '@/lib/auth-cache'

// Every list below is scoped to the user's currently selected workspace. With
// no resolvable workspace (signed out, or offline where the auth check can't
// run) a list is simply empty — same as an offline query returned before.
async function inWorkspace<T>(run: (supabase: Awaited<ReturnType<typeof createClient>>, workspaceId: string) => PromiseLike<{ data: T[] | null }>): Promise<T[]> {
  const ctx = await getWorkspaceContext()
  if (!ctx) return []
  const supabase = await createClient()
  const { data } = await run(supabase, ctx.current.workspace.id)
  return data ?? []
}

// The same, for lists that keep growing: every row, however many (see allRows).
async function allInWorkspace<T>(page: (supabase: Awaited<ReturnType<typeof createClient>>, workspaceId: string, from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null; count: number | null }>): Promise<T[]> {
  const ctx = await getWorkspaceContext()
  if (!ctx) return []
  const supabase = await createClient()
  return allRows((from, to) => page(supabase, ctx.current.workspace.id, from, to))
}

export const getCachedSongs = cache(() =>
  allInWorkspace((supabase, ws, from, to) => supabase.from('songs').select('*', { count: 'exact' }).eq('workspace_id', ws).order('title').order('id').range(from, to))
)

// The kinds of show this workspace plays, with the song tags that fit each.
export const getCachedShowTypes = cache(() =>
  inWorkspace((supabase, ws) => supabase.from('show_types').select('*').eq('workspace_id', ws).order('name'))
)

export const getCachedSetlists = cache(() =>
  inWorkspace((supabase, ws) =>
    supabase.from('setlists').select('*').eq('workspace_id', ws).order('show_date', { ascending: false, nullsFirst: false })
  )
)

// One row per song-in-a-setlist for the current workspace: counts per setlist, and how many
// setlists each song is in.
export const getCachedSetlistSongCounts = cache(() =>
  allInWorkspace((supabase, ws, from, to) => supabase.from('setlist_songs').select('setlist_id, song_id', { count: 'exact' }).eq('workspace_id', ws).order('id').range(from, to))
)

// Every setlist's songs in order, with each setlist's date: what song suggestions learn from.
export const getCachedSetlistHistory = cache(async () => {
  const [rows, sets, shows] = await Promise.all([
    allInWorkspace((supabase, ws, from, to) => supabase.from('setlist_songs').select('setlist_id, song_id, position, needs_work', { count: 'exact' }).eq('workspace_id', ws).order('id').range(from, to)),
    inWorkspace((supabase, ws) => supabase.from('setlists').select('id, title, show_date, show_id').eq('workspace_id', ws)),
    inWorkspace((supabase, ws) => supabase.from('shows').select('id, format').eq('workspace_id', ws)),
  ])
  const formatOf = new Map(shows.map(s => [s.id, s.format]))
  return {
    rows,
    dates: Object.fromEntries(sets.map(d => [d.id, d.show_date])) as Record<string, string | null>,
    /** Each setlist's show format ("College Gig"...), when it's linked to a show that has one. */
    formats: Object.fromEntries(sets.map(d => [d.id, (d.show_id && formatOf.get(d.show_id)) || null])) as Record<string, string | null>,
    /** Every setlist, newest first: to copy songs from. */
    setlists: sets.map(d => ({ id: d.id, title: d.title, date: d.show_date })).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')),
  }
})

// Every setlist's songs in order with the bits the Setlists list previews — counts come from the same rows.
export const getCachedSetlistPreviewRows = cache(() =>
  allInWorkspace((supabase, ws, from, to) =>
    supabase.from('setlist_songs').select('setlist_id, position, song:songs(id, title, artist, song_key)', { count: 'exact' }).eq('workspace_id', ws).order('position').order('id').range(from, to)
  )
)

export const getCachedSong = cache(async (id: string) => {
  const supabase = await createClient()
  const { data } = await supabase.from('songs').select('*').eq('id', id).single()
  return data
})

// One song's references (Spotify, YouTube, ...), in the order they were added.
export const getCachedSongReferences = cache(async (songId: string) => {
  const supabase = await createClient()
  const { data } = await supabase.from('song_references').select('*').eq('song_id', songId).order('position')
  return data ?? []
})

// Every reference in the workspace, light columns only: the song list's play buttons and setlist rehearsal.
export const getCachedReferenceRows = cache(() =>
  inWorkspace((supabase, ws) =>
    supabase.from('song_references').select('id, song_id, source, url, external_id, label, title, artist, thumbnail_url, moments').eq('workspace_id', ws).order('position')
  )
)

// The workspace's accounts (band account, cash box...), archived ones included; callers filter.
export const getCachedFinanceAccounts = cache(async (): Promise<FinanceAccount[]> => {
  const ctx = await getWorkspaceContext()
  if (!ctx) return []
  const supabase = await createClient()
  const { data } = await supabase.from('finance_accounts').select('*').eq('workspace_id', ctx.current.workspace.id).order('position').order('created_at')
  return (data ?? []).map(toAccount)
})

// The workspace's groups, each with who's in it. Members who have left are dropped by the database.
export const getCachedWorkspaceGroups = cache(async (): Promise<WorkspaceGroup[]> => {
  const ctx = await getWorkspaceContext()
  if (!ctx) return []
  const supabase = await createClient()
  const ws = ctx.current.workspace.id
  const [{ data: groups }, { data: members }] = await Promise.all([
    supabase.from('workspace_groups').select('id, name, color, sees').eq('workspace_id', ws).order('position').order('created_at'),
    supabase.from('workspace_group_members').select('group_id, user_id').eq('workspace_id', ws),
  ])
  return (groups ?? []).map(g => ({
    id: g.id, name: g.name, color: g.color, sees: seesFrom(g.sees),
    memberIds: (members ?? []).filter(m => m.group_id === g.id).map(m => m.user_id),
  }))
})

// Each group's notes on one song, keyed by group id.
export const getCachedSongGroupNotes = cache(async (songId: string): Promise<Record<string, GroupNote>> => {
  const supabase = await createClient()
  const { data } = await supabase.from('song_group_notes').select('group_id, content, updated_by, updated_at').eq('song_id', songId)
  return Object.fromEntries((data ?? []).map(n => [n.group_id, { content: n.content, updatedBy: n.updated_by, updatedAt: n.updated_at }]))
})

export const getCachedSetlist = cache(async (id: string) => {
  const supabase = await createClient()
  const { data } = await supabase.from('setlists').select('*').eq('id', id).single()
  return data
})

export const getCachedSetlistSongs = cache(async (setlistId: string) => {
  const supabase = await createClient()
  const { data } = await supabase
    .from('setlist_songs')
    .select('*, song:songs(*)')
    .eq('setlist_id', setlistId)
    .order('position')
  return data ?? []
})

// Members of the current workspace — the people a band's pickers, finance
// balances and 'recorded by' names should ever list.
const getCachedProfileRows = cache(async () => {
  const ctx = await getWorkspaceContext()
  if (!ctx) return { profiles: [] as { id: string; display_name: string | null }[], crew: new Set<string>() }
  const supabase = await createClient()
  const { data: members } = await supabase
    .from('workspace_members')
    .select('user_id, role, permissions')
    .eq('workspace_id', ctx.current.workspace.id)
  const ids = (members ?? []).map(m => m.user_id)
  if (!ids.length) return { profiles: [], crew: new Set<string>() }
  const { data } = await supabase.from('profiles').select('id, display_name').in('id', ids)
  return { profiles: data ?? [], crew: new Set((members ?? []).filter(isOutsiderRow).map(m => m.user_id)) }
})

/**
 * The band's members, for pickers and lists everywhere (Finance, Tasks, Notes, Calendar...). Merch crew are left
 * out: they only ever appear in Merch.
 */
export const getCachedAllProfiles = cache(async () => {
  const { profiles, crew } = await getCachedProfileRows()
  return profiles.filter(p => !crew.has(p.id))
})

/** Everyone, Merch crew included: for showing names (notifications, Merch) and for Settings > Members. */
export const getCachedAllProfilesWithCrew = cache(async () => (await getCachedProfileRows()).profiles)

export const getCachedShows = cache(() =>
  inWorkspace((supabase, ws) =>
    supabase.from('shows').select('*').eq('workspace_id', ws).order('show_date', { ascending: false, nullsFirst: false })
  )
)

export const getCachedShow = cache(async (id: string) => {
  const supabase = await createClient()
  const { data } = await supabase.from('shows').select('*').eq('id', id).single()
  return data
})

// Every balance and total in the workspace's finance, added up by the database so it's right however many entries there are.
export const getCachedFinanceTotals = cache(async () => {
  const ctx = await getWorkspaceContext()
  return ctx ? loadFinanceTotals(await createClient(), ctx.current.workspace.id) : NO_TOTALS
})

// The entries tagged to a budget: what each budget's spending list shows.
export const getCachedBudgetEntries = cache(() =>
  allInWorkspace((supabase, ws, from, to) => supabase.from('finance_transactions').select('*', { count: 'exact' }).eq('workspace_id', ws).not('budget_id', 'is', null).order('id').range(from, to))
)

export const getCachedSetlistsByShow = cache(() =>
  inWorkspace((supabase, ws) => supabase.from('setlists').select('id, title, show_id').eq('workspace_id', ws).not('show_id', 'is', null))
)

export const getCachedEventManagementCompanies = cache(() =>
  inWorkspace((supabase, ws) => supabase.from('event_management').select('*').eq('workspace_id', ws).order('name'))
)

export const getCachedEventManagementCompany = cache(async (id: string) => {
  const supabase = await createClient()
  const { data } = await supabase.from('event_management').select('*').eq('id', id).single()
  return data
})

export const getCachedNotes = cache(() =>
  inWorkspace((supabase, ws) => supabase.from('notes').select('*').eq('workspace_id', ws).order('updated_at', { ascending: false }))
)

// Every checklist item for every note in one query (grouped by note_id
// client-side) rather than one query per note — same "fetch all, group in
// JS" convention as getCachedSetlistSongCounts.
export const getCachedChecklistItems = cache(async () => {
  const ctx = await getWorkspaceContext()
  if (!ctx) return []
  const supabase = await createClient()
  const { data } = await supabase
    .from('note_checklist_items')
    .select('*, note:notes!inner(workspace_id)')
    .eq('note.workspace_id', ctx.current.workspace.id)
    .order('position')
  return data ?? []
})

// Everything the Tasks pages show for the current workspace, fetched in one parallel batch
// and handled client-side (a workspace's task count is small). Labels live on the board row;
// assignees, label ids and the checklist live on the task row.
export const getCachedTaskData = cache(async (): Promise<TaskData> => {
  const empty: TaskData = { boards: [], buckets: [], tasks: [], fields: [] }
  const ctx = await getWorkspaceContext()
  if (!ctx) return empty
  const ws = ctx.current.workspace.id
  const supabase = await createClient()
  // Every open task, but only the most recent finished ones: a workspace's completed history
  // grows forever and nobody needs all of it on every page load.
  const [boards, buckets, openTasks, doneTasks, fields] = await Promise.all([
    supabase.from('task_boards').select('*').eq('workspace_id', ws).is('archived_at', null).order('created_at'),
    supabase.from('task_buckets').select('*').eq('workspace_id', ws).order('position'),
    supabase.from('tasks').select('*').eq('workspace_id', ws).neq('progress', 'completed').order('position'),
    supabase.from('tasks').select('*').eq('workspace_id', ws).eq('progress', 'completed').order('completed_at', { ascending: false, nullsFirst: false }).limit(150),
    // Empty until the custom columns SQL has been run.
    supabase.from('task_fields').select('*').eq('workspace_id', ws).order('position'),
  ])
  return {
    boards: boards.data ?? [],
    buckets: buckets.data ?? [],
    tasks: [...(openTasks.data ?? []), ...(doneTasks.data ?? [])],
    fields: fields.data ?? [],
  }
})

// Every unpaid split payment still waiting on someone to actually hand the
// money over — the reminder banner (Finance page) and the Sidebar's badge
// both read this, plus Split History shows them alongside paid ones.
export const getCachedPendingPayments = cache(() =>
  inWorkspace((supabase, ws) =>
    supabase.from('pending_payments').select('*').eq('workspace_id', ws).is('paid_at', null).order('created_at', { ascending: false })
  )
)

// A profile's own notifications, newest first — reused for both the
// Sidebar bell's unread badge and the full inbox page. A demo band's only
// show inside it, and real ones don't show inside a demo band.
export const getCachedNotifications = cache(async (recipientId: string, limit?: number) => {
  const [supabase, ctx] = await Promise.all([createClient(), getWorkspaceContext()])
  const query = supabase
    .from('notifications')
    .select('*')
    .eq('recipient_id', recipientId)
    .order('created_at', { ascending: false })
  const { data } = await (limit ? query.limit(limit * 2) : query)
  const rows = ctx ? (data ?? []).filter(n => visibleFrom(ctx.memberships, ctx.current.workspace.id, n.workspace_id)) : data ?? []
  return limit ? rows.slice(0, limit) : rows
})

// Every member-unavailability range — small table, the Calendar just
// fetches all of it and filters client-side per visible month.
export const getCachedUnavailability = cache(() =>
  inWorkspace((supabase, ws) => supabase.from('unavailability').select('*').eq('workspace_id', ws).order('start_date'))
)

// Freeform calendar entries — same "fetch all, filter client-side" pattern
// as unavailability, small table.
export const getCachedCalendarEvents = cache(() =>
  inWorkspace((supabase, ws) => supabase.from('calendar_events').select('*').eq('workspace_id', ws).order('start_date'))
)

// Voice memos, newest first, with the tagged song's title joined in (if
// any) for the list's optional tag badge — same join pattern as
// getCachedSetlistSongs.
export const getCachedRecordings = cache(() =>
  inWorkspace((supabase, ws) =>
    supabase.from('recordings').select('*, song:songs(id, title)').eq('workspace_id', ws).order('created_at', { ascending: false })
  )
)

// Busy blocks / details from the user's OTHER workspaces, already redacted in
// the database by each item's visibility (see calendar_external).
export const getCachedExternalCalendar = cache(async () => {
  const ctx = await getWorkspaceContext()
  if (!ctx) return []
  const supabase = await createClient()
  const { data } = await supabase.rpc('calendar_external', { p_ws: ctx.current.workspace.id })
  return data ?? []
})

// Every calendar source across ALL of the user's workspaces, for the read-only
// consolidated view. RLS already limits each table to workspaces they belong to.
export const getCachedAllCalendars = cache(async () => {
  const ctx = await getWorkspaceContext()
  if (!ctx) return null
  // Only workspaces where the calendar isn't hidden from you; shows and tasks also need their own section.
  const open = withoutDemos(ctx.memberships, ctx.current.workspace.id).filter(m => m.sections.calendar !== 'none')
  const ids = open.map(m => m.workspace.id)
  const showIds = open.filter(m => m.sections.shows !== 'none').map(m => m.workspace.id)
  const taskIds = open.filter(m => m.sections.tasks !== 'none').map(m => m.workspace.id)
  const supabase = await createClient()
  const [shows, tasks, unavailability, events, profiles] = await Promise.all([
    supabase.from('shows').select('*').in('workspace_id', showIds),
    supabase.from('tasks').select('*').in('workspace_id', taskIds).not('due_date', 'is', null),
    supabase.from('unavailability').select('*').in('workspace_id', ids),
    supabase.from('calendar_events').select('*').in('workspace_id', ids),
    supabase.from('profiles').select('id, display_name'),
  ])
  return {
    shows: shows.data ?? [],
    tasks: tasks.data ?? [],
    unavailability: unavailability.data ?? [],
    events: events.data ?? [],
    profiles: profiles.data ?? [],
    workspaces: open.map(m => ({ id: m.workspace.id, name: m.workspace.type === 'personal' ? 'Personal' : m.workspace.name })),
  }
})

export interface PersonalTask { id: string; title: string; dueDate: string | null; priority: string; workspaceId: string; workspaceName: string; boardName: string }
export interface PersonalShow { id: string; title: string; date: string | null; venue: string | null; workspaceId: string; workspaceName: string }

const workspaceTitle = (m: { workspace: { type: string; name: string } }) => (m.workspace.type === 'personal' ? 'Personal' : m.workspace.name)

/** Open tasks assigned to you in every workspace where Tasks isn't hidden from you. */
export const getCachedPersonalTasks = cache(async (): Promise<PersonalTask[]> => {
  const ctx = await getWorkspaceContext()
  if (!ctx) return []
  const open = withoutDemos(ctx.memberships, ctx.current.workspace.id).filter(m => m.sections.tasks !== 'none')
  if (open.length === 0) return []
  const ids = open.map(m => m.workspace.id)
  const supabase = await createClient()
  const [tasks, boards] = await Promise.all([
    supabase.from('tasks').select('id, title, due_date, priority, workspace_id, board_id').in('workspace_id', ids).contains('assignee_ids', [ctx.userId]).neq('progress', 'completed'),
    supabase.from('task_boards').select('id, name').in('workspace_id', ids).is('archived_at', null),
  ])
  const boardName = new Map((boards.data ?? []).map(b => [b.id, b.name]))
  const wsName = new Map(open.map(m => [m.workspace.id, workspaceTitle(m)]))
  return (tasks.data ?? [])
    .filter(t => boardName.has(t.board_id))
    .map(t => ({ id: t.id, title: t.title, dueDate: t.due_date, priority: t.priority, workspaceId: t.workspace_id, workspaceName: wsName.get(t.workspace_id) ?? '', boardName: boardName.get(t.board_id) ?? '' }))
})

/** Shows from every workspace where Shows isn't hidden from you. */
export const getCachedPersonalShows = cache(async (): Promise<PersonalShow[]> => {
  const ctx = await getWorkspaceContext()
  if (!ctx) return []
  const open = withoutDemos(ctx.memberships, ctx.current.workspace.id).filter(m => m.sections.shows !== 'none')
  if (open.length === 0) return []
  const supabase = await createClient()
  const { data } = await supabase.from('shows').select('id, title, show_date, venue, workspace_id, booking_status').in('workspace_id', open.map(m => m.workspace.id))
  const wsName = new Map(open.map(m => [m.workspace.id, workspaceTitle(m)]))
  return (data ?? []).filter(s => !didntHappen(s)).flatMap(s => s.workspace_id ? [{ id: s.id, title: s.title, date: s.show_date, venue: s.venue, workspaceId: s.workspace_id, workspaceName: wsName.get(s.workspace_id) ?? '' }] : [])
})

export interface PersonalNote { id: string; title: string; dueDate: string | null; workspaceId: string; workspaceName: string }

/** Setlists from every workspace where Setlists isn't hidden from you (same shape as a show, so the list is shared). */
export const getCachedPersonalSetlists = cache(async (): Promise<PersonalShow[]> => {
  const ctx = await getWorkspaceContext()
  if (!ctx) return []
  const open = withoutDemos(ctx.memberships, ctx.current.workspace.id).filter(m => m.sections.setlists !== 'none')
  if (open.length === 0) return []
  const supabase = await createClient()
  const { data } = await supabase.from('setlists').select('id, title, show_date, venue, workspace_id').in('workspace_id', open.map(m => m.workspace.id))
  const wsName = new Map(open.map(m => [m.workspace.id, workspaceTitle(m)]))
  return (data ?? []).flatMap(s => s.workspace_id ? [{ id: s.id, title: s.title, date: s.show_date, venue: s.venue, workspaceId: s.workspace_id, workspaceName: wsName.get(s.workspace_id) ?? '' }] : [])
})

/** Notes assigned to you, not done, not archived or in the trash, in every workspace where Notes isn't hidden from you. */
export const getCachedPersonalNotes = cache(async (): Promise<PersonalNote[]> => {
  const ctx = await getWorkspaceContext()
  if (!ctx) return []
  const open = withoutDemos(ctx.memberships, ctx.current.workspace.id).filter(m => m.sections.notes !== 'none')
  if (open.length === 0) return []
  const supabase = await createClient()
  const { data } = await supabase.from('notes').select('id, title, due_date, workspace_id')
    .in('workspace_id', open.map(m => m.workspace.id)).eq('assigned_to', ctx.userId)
    .is('completed_at', null).is('archived_at', null).is('deleted_at', null)
  const wsName = new Map(open.map(m => [m.workspace.id, workspaceTitle(m)]))
  return (data ?? []).flatMap(n => n.workspace_id ? [{ id: n.id, title: n.title, dueDate: n.due_date, workspaceId: n.workspace_id, workspaceName: wsName.get(n.workspace_id) ?? '' }] : [])
})

export interface PersonalHolding { workspaceId: string; name: string; currency: string; balance: number }
export interface PersonalPayment {
  id: string
  workspaceName: string
  currency: string
  amount: number
  description: string
  /** Who it goes to (when you owe it) or who it comes from (when you're owed it). */
  otherName: string
}
export interface PersonalFinance { holdings: PersonalHolding[]; owe: PersonalPayment[]; owed: PersonalPayment[] }

/**
 * Your own money across every workspace you're in (Personal's finance overview): what you hold in each, and what you
 * owe or are owed. Only your own rows; other members' balances stay inside their workspace. Skips workspaces where
 * Finance is hidden from you.
 */
export const getCachedPersonalFinance = cache(async (): Promise<PersonalFinance | null> => {
  const ctx = await getWorkspaceContext()
  if (!ctx) return null
  const open = withoutDemos(ctx.memberships, ctx.current.workspace.id).filter(m => m.workspace.type !== 'personal' && m.sections.finance !== 'none')
  if (open.length === 0) return { holdings: [], owe: [], owed: [] }
  const ids = open.map(m => m.workspace.id)
  const me = ctx.userId
  const supabase = await createClient()
  const [txns, payments, profiles] = await Promise.all([
    allRows((from, to) => supabase.from('finance_transactions').select('workspace_id, amount, category', { count: 'exact' }).in('workspace_id', ids).eq('member_id', me).order('id').range(from, to)),
    supabase.from('pending_payments').select('*').in('workspace_id', ids).is('paid_at', null).or(`from_member.eq.${me},to_member.eq.${me}`),
    supabase.from('profiles').select('id, display_name'),
  ])
  const accountIds = [...new Set((payments.data ?? []).map(p => p.from_account).filter((a): a is string => !!a))]
  const accounts = accountIds.length ? (await supabase.from('finance_accounts').select('id, name').in('id', accountIds)).data ?? [] : []

  const meta = Object.fromEntries(open.map(m => {
    const raw = m.workspace.settings && typeof m.workspace.settings === 'object' && !Array.isArray(m.workspace.settings) ? (m.workspace.settings as Record<string, unknown>).finance : undefined
    return [m.workspace.id, { name: m.workspace.name, currency: normaliseFinanceSettings(raw).currency }]
  }))
  const balances = balancesByWorkspace(txns)
  const nameOf = (id: string | null) => (profiles.data ?? []).find(p => p.id === id)?.display_name ?? 'A member'
  const toItem = (p: NonNullable<typeof payments.data>[number], other: string): PersonalPayment => ({
    id: p.id, workspaceName: meta[p.workspace_id ?? '']?.name ?? '', currency: meta[p.workspace_id ?? '']?.currency ?? 'INR', amount: p.amount, description: p.category === 'balance_reimbursement' ? 'Pay back' : p.description, otherName: other,
  })
  return {
    holdings: open.map(m => ({ workspaceId: m.workspace.id, name: m.workspace.name, currency: meta[m.workspace.id].currency, balance: balances[m.workspace.id] ?? 0 })),
    owe: (payments.data ?? []).filter(p => p.from_member === me).map(p => toItem(p, nameOf(p.to_member))),
    owed: (payments.data ?? []).filter(p => p.to_member === me).map(p => toItem(p, p.from_account ? (accounts.find(a => a.id === p.from_account)?.name ?? 'An account') : nameOf(p.from_member))),
  }
})

export interface WorkspaceAttention {
  memberCount: number
  nextShowDate: string | null
  tasksDue: number
}

// One round trip for every workspace the user belongs to: member count, next show and tasks
// due soon. Feeds the switcher badges and the workspaces overview.
export const getWorkspaceAttention = cache(async (): Promise<Record<string, WorkspaceAttention>> => {
  const supabase = await createClient()
  const { data } = await supabase.rpc('workspace_attention')
  return Object.fromEntries(
    (data ?? []).map(r => [r.workspace_id, { memberCount: r.member_count, nextShowDate: r.next_show_date, tasksDue: r.tasks_due }])
  )
})

// The current workspace's money settings, with every missing field filled from the defaults.
export const getCachedFinanceSettings = cache(async () => {
  const ctx = await getWorkspaceContext()
  const raw = ctx?.current.workspace.settings
  const finance = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>).finance : undefined
  return normaliseFinanceSettings(finance)
})

export const getCachedFinanceProjects = cache(() =>
  inWorkspace((supabase, ws) => supabase.from('finance_projects').select('*').eq('workspace_id', ws).order('created_at', { ascending: false }))
)

export const getCachedRecurring = cache(() =>
  inWorkspace((supabase, ws) => supabase.from('finance_recurring').select('*').eq('workspace_id', ws).order('created_at'))
)

// Photos for the people in the current workspace, by id. Kept apart from getCachedAllProfiles so a
// database without the avatar_url column yet just shows initials instead of breaking every list.
export const getCachedProfileAvatars = cache(async (): Promise<Record<string, string>> => {
  const profiles = await getCachedAllProfiles()
  const ctx = await getWorkspaceContext()
  const ids = [...new Set([...profiles.map(p => p.id), ...(ctx ? [ctx.userId] : [])])]
  if (!ids.length) return {}
  const supabase = await createClient()
  const { data, error } = await supabase.from('profiles').select('id, avatar_url').in('id', ids)
  if (error || !data) return {}
  return Object.fromEntries(data.filter(p => p.avatar_url).map(p => [p.id, p.avatar_url as string]))
})

/** Payments still to be made or received, soonest due first. */
export const getCachedPendingEntries = cache(() =>
  inWorkspace((supabase, ws) => supabase.from('pending_entries').select('*').eq('workspace_id', ws).order('date').order('created_at'))
)

export const getCachedFinanceRequests = cache(() =>
  inWorkspace((supabase, ws) => supabase.from('finance_requests').select('*').eq('workspace_id', ws).order('created_at', { ascending: false }))
)

// Everything the Merch page needs: items, variants, the full stock log (with the show each move belongs to) and
// restock batches, and sales. Stock is summed from the log on the page, so this is the whole picture in four reads.
export const getCachedMerch = cache(async () => {
  const ctx = await getWorkspaceContext()
  if (!ctx) return { items: [], variants: [], moves: [], batches: [], sales: [], kits: [], kitLines: [], onlineOrders: [], proofsBySale: {} as Record<string, string[]> }
  const supabase = await createClient()
  const ws = ctx.current.workspace.id
  const [items, variants, moves, batches, sales, kits, kitLines, proofs, onlineOrders] = await Promise.all([
    supabase.from('merch_items').select('*').eq('workspace_id', ws).order('position').order('created_at'),
    supabase.from('merch_variants').select('*').eq('workspace_id', ws).order('position').order('created_at'),
    // Stock and takings are added up from these two, so they're always read in full.
    allRows((from, to) => supabase.from('merch_stock_moves').select('*, show:shows(id, title, show_date)', { count: 'exact' }).eq('workspace_id', ws).order('date', { ascending: false }).order('created_at', { ascending: false }).order('id').range(from, to)),
    supabase.from('merch_batches').select('*').eq('workspace_id', ws).order('date', { ascending: false }),
    allRows((from, to) => supabase.from('merch_sales').select('*, show:shows(id, title, show_date)', { count: 'exact' }).eq('workspace_id', ws).order('date', { ascending: false }).order('created_at', { ascending: false }).order('id').range(from, to)),
    supabase.from('merch_kits').select('*, show:shows(id, title, show_date, venue)').eq('workspace_id', ws).order('created_at', { ascending: false }),
    allRows((from, to) => supabase.from('merch_kit_lines').select('*', { count: 'exact' }).eq('workspace_id', ws).order('kit_id').order('variant_id').range(from, to)),
    allRows((from, to) => supabase.from('merch_payment_proofs').select('sale_id, file_path', { count: 'exact' }).eq('workspace_id', ws).order('created_at').order('id').range(from, to)),
    // Website orders: only owners, admins and the Merch role can read them (customer details), so others get none.
    // Every one of them, since All orders is the band's full record.
    allRows((from, to) => supabase.from('merch_online_orders').select('*', { count: 'exact' }).eq('workspace_id', ws).order('created_at', { ascending: false }).order('id').range(from, to)),
  ])
  const proofsBySale: Record<string, string[]> = {}
  for (const p of proofs) (proofsBySale[p.sale_id] ??= []).push(p.file_path)
  return { items: items.data ?? [], variants: variants.data ?? [], moves, batches: batches.data ?? [], sales, kits: kits.data ?? [], kitLines, onlineOrders, proofsBySale }
})

// The signed-in member's own show kits (what Merch crew see), with the show's name, date and venue.
export const getCachedMyKits = cache(async () => {
  const ctx = await getWorkspaceContext()
  if (!ctx) return []
  const supabase = await createClient()
  const { data } = await supabase.rpc('my_merch_kits', { p_ws: ctx.current.workspace.id })
  return data ?? []
})

// One kit with everything its page needs. Row-level security decides whether this person may see it at all
// (crew only see their own), so a kit they can't see comes back as null.
export const getCachedMerchKit = cache(async (id: string) => {
  const ctx = await getWorkspaceContext()
  if (!ctx) return null
  const supabase = await createClient()
  const { data: kit } = await supabase.from('merch_kits').select('*').eq('id', id).eq('workspace_id', ctx.current.workspace.id).maybeSingle()
  if (!kit) return null
  const [lines, sales, moves, mine] = await Promise.all([
    supabase.from('merch_kit_lines').select('*, variant:merch_variants(id, label, price, position, item:merch_items(id, name, price, position, image_url))').eq('kit_id', id),
    supabase.from('merch_sales').select('*').eq('kit_id', id).order('created_at', { ascending: false }),
    supabase.from('merch_stock_moves').select('*').eq('kit_id', id),
    supabase.rpc('my_merch_kits', { p_ws: ctx.current.workspace.id }),
  ])
  // Crew can't read shows, so the show details come from their kit list; everyone else reads the show.
  const fromMine = (mine.data ?? []).find(k => k.id === id)
  let show: { id: string | null; title: string; show_date: string | null; venue: string | null } | null = fromMine
    ? { id: fromMine.show_id, title: fromMine.show_title ?? 'Deleted show', show_date: fromMine.show_date, venue: fromMine.venue }
    : null
  if (!show && kit.show_id) {
    const { data } = await supabase.from('shows').select('id, title, show_date, venue').eq('id', kit.show_id).maybeSingle()
    if (data) show = data
  }
  return { kit, show, lines: lines.data ?? [], sales: sales.data ?? [], moves: moves.data ?? [] }
})

// Who in the current workspace has the Merch crew role, so kit pickers can list them first.
export const getCachedMerchCrewIds = cache(async (): Promise<string[]> => [...(await getCachedProfileRows()).crew])

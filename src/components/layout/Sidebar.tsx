'use client'

import { isGuest, signedInAs, signedInInitial } from '@/lib/guest'
import Link from 'next/link'
import { clearOfflineData } from '@/lib/offline'
import { BrandMark } from '@/components/ui/BrandMark'
import { Wordmark } from '@/components/ui/Wordmark'
import { usePathname, useRouter } from 'next/navigation'
import { Music2, ListMusic, Wallet, Shirt, LogOut, CalendarDays, CalendarRange, StickyNote, ListChecks, Building2, Settings, Mic, LayoutDashboard, UserPlus } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'
import { ACTIVE_SETLIST_COOKIE } from '@/lib/setlist-context'
import type { User } from '@supabase/supabase-js'
import { NotificationBell } from './NotificationBell'
import { WorkspaceSwitcher } from './WorkspaceSwitcher'
import { canInviteTo } from '@/lib/workspace-options'
import type { WorkspaceOption } from '@/lib/workspace-options'
import { ThemeIconButton } from '@/components/ui/ThemeToggle'
import { MobileTabBar } from './MobileTabBar'
import { MobileTopBar } from './MobileTopBar'
import { DemoPill } from '@/components/demo/DemoBanner'
import type { NotificationItem } from '@/types/notifications'
import { sectionForHref, type SectionKey } from '@/lib/workspace-sections'

interface SidebarProps {
  user: User
  /** How many split payments this person still owes a bandmate — badged on the Finance link until each one's marked paid. */
  pendingPaymentCount?: number
  /** This user's notifications, sender names already resolved server-side. */
  notifications?: NotificationItem[]
  /** Workspaces this user belongs to, and which one is selected. */
  workspaces?: WorkspaceOption[]
  currentWorkspaceId?: string
  /** Sections this member can't open; their links are hidden. */
  hiddenSections?: SectionKey[]
  /** In a demo band: a small Demo pill with the tours and reset. */
  inDemo?: boolean
}

const navGroups = [
  { label: null, items: [{ href: '/', label: 'Today', icon: LayoutDashboard }] },
  {
    label: 'Perform',
    items: [
      { href: '/shows', label: 'Shows', icon: CalendarDays },
      { href: '/setlists', label: 'Setlists', icon: ListMusic },
      { href: '/songs', label: 'Songs', icon: Music2 },
      { href: '/recordings', label: 'Recordings', icon: Mic },
    ],
  },
  { label: 'Money', items: [{ href: '/finance', label: 'Finance', icon: Wallet }, { href: '/merch', label: 'Merch', icon: Shirt }] },
  {
    label: 'Organise',
    items: [
      { href: '/tasks', label: 'Tasks', icon: ListChecks },
      { href: '/notes', label: 'Notes', icon: StickyNote },
      { href: '/calendar', label: 'Calendar', icon: CalendarRange },
      { href: '/event-management', label: 'Agencies', icon: Building2 },
    ],
  },
]

export function Sidebar({ user, pendingPaymentCount = 0, notifications = [], workspaces = [], currentWorkspaceId = '', hiddenSections = [], inDemo = false }: SidebarProps) {
  const visibleGroups = navGroups.map(g => ({ ...g, items: g.items.filter(i => { const sec = sectionForHref(i.href); return !sec || !hiddenSections.includes(sec) }) })).filter(g => g.items.length > 0)
  const pathname = usePathname()
  const router = useRouter()
  const supabase = createClient()

  const handleSignOut = async () => {
    await clearOfflineData()
    await supabase.auth.signOut({ scope: 'local' })
    router.push('/login')
  }

  // Explicitly leaving to browse the song library — clears which setlist is
  // "active" so a song opened from here doesn't keep inheriting stale
  // setlist context. Any other nav item leaves it alone; opening a
  // different setlist's song naturally overwrites it anyway.
  const handleNavClick = (href: string) => {
    if (href === '/songs') {
      // Plain DOM/browser API write from an event handler — not a render or
      // effect — which is exactly where React's docs say this belongs.
      // eslint-disable-next-line react-hooks/immutability
      document.cookie = `${ACTIVE_SETLIST_COOKIE}=; path=/; max-age=0`
    }
  }

  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href))

  const nav = (
    <nav data-tour="nav" className="flex flex-1 flex-col gap-2.5 py-2">
      {visibleGroups.map((group, i) => (
        <div key={group.label ?? i} className="flex flex-col gap-0.5">
          {group.label && (
            <span className="px-3 pb-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-sidebar-muted [@media(max-height:640px)]:hidden">{group.label}</span>
          )}
          {group.items.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              onClick={() => handleNavClick(href)}
              className={cn(
                'flex items-center gap-3 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                isActive(href)
                  ? 'bg-sidebar-active text-sidebar-active-fg'
                  : 'text-sidebar-fg hover:bg-sidebar-hover hover:text-sidebar-strong'
              )}
            >
              <Icon className="h-[18px] w-[18px] shrink-0" />
              <span className="flex-1">{label}</span>
              {href === '/finance' && pendingPaymentCount > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-bold text-white">
                  {pendingPaymentCount}
                </span>
              )}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  )

  const current = workspaces.find(w => w.id === currentWorkspaceId)
  const switcher = workspaces.length > 0 ? (
    <>
      <WorkspaceSwitcher workspaces={workspaces} currentId={currentWorkspaceId} />
      {canInviteTo(current) && (
        <Link href="/settings/invites"
          className="mx-3 mt-2 flex items-center justify-center gap-2 rounded-lg bg-brand-400 px-3 py-2 text-sm font-bold text-white hover:bg-brand-500">
          <UserPlus className="h-4 w-4" /> Invite people
        </Link>
      )}
    </>
  ) : null

  const footer = (
    <div className="flex items-center gap-1.5 border-t border-sidebar-border px-3 py-2.5">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sidebar-accent text-xs font-bold text-sidebar-active-fg" title={signedInAs(user.email)}>
        {signedInInitial(user.email)}
      </div>
      <p className="min-w-0 flex-1 truncate text-xs text-sidebar-muted">{signedInAs(user.email)}</p>
      <Link
        href="/settings"
        aria-label="Settings"
        className={cn(
          'rounded-md p-1.5 transition-colors',
          isActive('/settings') ? 'bg-sidebar-active text-sidebar-active-fg' : 'text-sidebar-muted hover:bg-sidebar-hover hover:text-sidebar-strong'
        )}
      >
        <Settings className="h-4 w-4" />
      </Link>
      <ThemeIconButton className="rounded-md p-1.5 text-sidebar-muted hover:bg-sidebar-hover hover:text-sidebar-strong" />
      <button
        onClick={handleSignOut}
        aria-label="Sign out"
        className="rounded-md p-1.5 text-sidebar-muted hover:bg-sidebar-hover hover:text-sidebar-strong"
      >
        <LogOut className="h-4 w-4" />
      </button>
    </div>
  )

  const logo = (
    <Link href="/" className="flex items-center gap-2.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-sidebar-accent">
      <BrandMark className="ring-1 ring-sidebar-border" />
      <Wordmark tone="sidebar" className="text-xl text-sidebar-strong" />
    </Link>
  )

  return (
    <>
      {/* Desktop: workspace rail + sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar lg:flex">
        <div className="flex items-center justify-between border-b border-sidebar-border px-4 py-2.5">
          {logo}
          <NotificationBell notifications={notifications} />
        </div>
        {switcher}
        {inDemo && <div className="px-3 pt-2"><DemoPill align="left" tone="sidebar" guest={isGuest(user)} /></div>}
        <div className="no-scrollbar flex flex-1 flex-col overflow-y-auto px-3">
          {nav}
        </div>
        {footer}
      </aside>

      {/* Phone: workspace + notifications on top, tabs at the bottom (everything else lives under "More") */}
      <MobileTopBar workspaces={workspaces} currentId={currentWorkspaceId} notifications={notifications} inDemo={inDemo} guest={isGuest(user)} />
      <MobileTabBar pendingPaymentCount={pendingPaymentCount} hiddenSections={hiddenSections} />
    </>
  )
}

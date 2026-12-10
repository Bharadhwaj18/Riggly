import { redirect } from 'next/navigation'
import { getSettingsContext, getSettingsInvites, getShareableItems } from '@/lib/settings-data'
import { istToday } from '@/lib/access'
import { addDaysISO } from '@/lib/dates'
import { SECTIONS, type SectionKey } from '@/lib/workspace-sections'
import { SettingsHeader } from '@/components/settings/SettingsHeader'
import { InvitesSettings } from '@/components/workspace/InvitesSettings'

export default async function InvitesPage({ searchParams }: { searchParams: Promise<{ share?: string; item?: string }> }) {
  const s = await getSettingsContext()
  if (!s.canInvite) redirect('/settings')
  const { share, item } = await searchParams
  const [invites, items] = await Promise.all([getSettingsInvites(), getShareableItems()])
  // "Share with a guest" from a show, setlist or kit: start with that item, until the day after its date.
  const section = SECTIONS.find(x => x.key === share)?.key as SectionKey | undefined
  const picked = section && item ? items[section]?.find(o => o.id === item) : undefined
  const start = section && picked ? { section, itemId: picked.id, until: picked.date && picked.date >= istToday() ? addDaysISO(picked.date, 1) : null } : null
  return (
    <>
      <SettingsHeader eyebrow={s.workspace.name} title={start ? 'Share with a guest' : 'Invite people'} />
      <div className="max-w-2xl">
        <InvitesSettings invites={invites} workspaceName={s.workspace.name} offSections={s.workspace.offSections} items={items} today={istToday()}
          myRole={s.myRole} mySections={s.mySections} start={start} />
      </div>
    </>
  )
}

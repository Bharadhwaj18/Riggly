import Link from 'next/link'
import { notFound } from 'next/navigation'
import { UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { NoAccess } from '@/components/layout/NoAccess'
import { getCachedAllProfilesWithCrew, getCachedFinanceAccounts, getCachedFinanceSettings, getCachedMerchCrewIds, getCachedMerchKit, getCachedUser } from '@/lib/data'
import { crewPickerPeople } from '@/lib/merch-people'
import { getWorkspaceContext, isMerchApprover, merchScopeOf } from '@/lib/workspace'
import { kitSoldByVariant, variantPrice } from '@/lib/merch'
import { KitView, type KitLineView } from '@/components/merch/KitView'
import { createClient } from '@/lib/supabase/server'

type Joined = { id: string; label: string; price: number | null; position: number; item: { id: string; name: string; price: number; position: number; image_url?: string | null } | { id: string; name: string; price: number; position: number; image_url?: string | null }[] | null } | null

export default async function MerchKitPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const ctx = await getWorkspaceContext()
  if (!ctx) notFound()
  const scope = merchScopeOf(ctx.current)
  if (scope === 'none') return <NoAccess section="Merch" workspaceName={ctx.current.workspace.name} />

  const [data, profiles, { data: { user } }, settings, accounts, crewIds] = await Promise.all([
    getCachedMerchKit(id), getCachedAllProfilesWithCrew(), getCachedUser(), getCachedFinanceSettings(), getCachedFinanceAccounts(), getCachedMerchCrewIds(),
  ])
  if (!data || !user) notFound()
  const { kit, show, sales, moves } = data

  // UPI payment photos for this kit's sales; row-level security only returns the ones this person may see.
  const { data: proofRows } = sales.length
    ? await (await createClient()).from('merch_payment_proofs').select('sale_id, file_path').in('sale_id', sales.map(s => s.id)).order('created_at')
    : { data: [] }
  const proofsBySale: Record<string, string[]> = {}
  for (const p of proofRows ?? []) (proofsBySale[p.sale_id] ??= []).push(p.file_path)

  const sold = kitSoldByVariant(kit.id, moves)
  const lines: KitLineView[] = data.lines
    .map(l => {
      const v = l.variant as Joined
      const item = Array.isArray(v?.item) ? v?.item[0] : v?.item
      return {
        variantId: l.variant_id,
        itemName: item?.name ?? 'Item',
        itemImage: item?.image_url ?? null,
        label: v?.label ?? '',
        order: [item?.position ?? 0, v?.position ?? 0] as [number, number],
        taken: l.taken,
        price: l.price != null ? Number(l.price) : variantPrice({ price: Number(item?.price ?? 0) }, { price: v?.price ?? null }),
        returned: l.returned,
        given: l.given,
        lost: l.lost,
        sold: sold.get(l.variant_id) ?? 0,
      }
    })
    .sort((a, b) => a.order[0] - b.order[0] || a.itemName.localeCompare(b.itemName) || a.order[1] - b.order[1])

  const onKit = kit.lead_id === user.id || kit.helper_ids.includes(user.id)
  const canEdit = scope === 'full' && ctx.current.sections.merch === 'edit'
  const approver = isMerchApprover(ctx.current)
  const nameOf = (uid: string | null) => (uid === user.id ? 'You' : profiles.find(p => p.id === uid)?.display_name?.trim() || 'Member')

  const canShare = ctx.current.workspace.type !== 'personal' && ctx.current.role !== 'guest' && !ctx.current.accessEnded && scope === 'full'
  return (
    <>
    {canShare && (
      <div className="mb-3 flex justify-end">
        <Button variant="secondary" size="sm" asChild>
          <Link href={`/settings/invites?share=merch&item=${id}`}><UserPlus className="h-4 w-4" /> Share with a guest</Link>
        </Button>
      </div>
    )}
    <KitView
      kit={kit}
      show={show}
      lines={lines}
      sales={sales}
      saleItems={Object.fromEntries(sales.map(s => [s.id, moves
        .filter(m => m.sale_id === s.id && m.reason === 'sale')
        .map(m => {
          const l = lines.find(x => x.variantId === m.variant_id)
          return { name: l ? `${l.itemName} · ${l.label}` : 'Item', qty: -m.qty, price: Number(m.unit_price ?? l?.price ?? 0) }
        })]))}
      people={{ lead: kit.lead_id ? nameOf(kit.lead_id) : null, helpers: kit.helper_ids.map(nameOf), nameOf: Object.fromEntries(profiles.map(p => [p.id, nameOf(p.id)])) }}
      userId={user.id}
      workspaceId={ctx.current.workspace.id}
      proofsBySale={proofsBySale}
      can={{ sell: onKit || canEdit, pack: approver, approve: approver, fullView: scope === 'full' }}
      members={profiles.filter(p => !crewIds.includes(p.id)).map(p => ({ id: p.id, name: nameOf(p.id) }))}
      crewPeople={approver ? crewPickerPeople(profiles.map(p => ({ id: p.id, name: nameOf(p.id) })), crewIds) : []}
      accounts={settings.features.accounts ? accounts.filter(a => !a.archived).map(a => ({ id: a.id, name: a.name })) : []}
    />
    </>
  )
}

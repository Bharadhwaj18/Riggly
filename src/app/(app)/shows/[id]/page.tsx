import { notFound } from 'next/navigation'
import { sectionGuard } from '@/lib/section-guard'
import { LinkedNotes } from '@/components/notes/LinkedNotes'
import Link from 'next/link'
import { ChevronLeft, Pencil, UserPlus, MapPin, ListMusic, Wallet, Plus, Building2, User, Phone, Mail, Film, Check, Shirt } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { getCachedShow, getCachedAllProfiles, getCachedUser, getCachedEventManagementCompany, getCachedFinanceSettings } from '@/lib/data'
import { formatMoney } from '@/lib/finance/settings'
import { Button } from '@/components/ui/Button'
import { CopyText } from '@/components/ui/Copy'
import { phoneForCopy } from '@/lib/copy'
import { SectionLabel } from '@/components/ui/SectionLabel'
import { StatusPill, type PillTone } from '@/components/ui/StatusPill'
import { ShowStatusMenu } from '@/components/shows/ShowStatusMenu'
import { DateTile } from '@/components/ui/DateTile'
import { DeleteShowButton } from '@/components/shows/DeleteShowButton'
import { ShowDocuments } from '@/components/shows/ShowDocuments'
import { AddTransactionModal } from '@/components/finance/AddTransactionModal'
import { lateTotal } from '@/lib/finance/late-entries'
import { netToSplit } from '@/lib/finance/pending-entries'
import { PendingEntries } from '@/components/finance/PendingEntries'
import { computeTds } from '@/lib/finance/tds'
import { todayISO } from '@/lib/shows'
import { countdownLabel } from '@/lib/dates'
import { cn } from '@/lib/utils'
import { canEditItem } from '@/lib/access'
import { getWorkspaceContext, isFinanceApprover, isMerchApprover } from '@/lib/workspace'
import { MarkSplitButton } from '@/components/shows/MarkSplitButton'
import { didntHappen } from '@/types/shows'
import { KIT_STATUS_LABELS, saleTakings, type KitStatus } from '@/lib/merch'


const BOOKED = ['Confirmed', 'Advance Received', 'Completed']
const card = 'rounded-2xl border border-brand-200 bg-white p-5 shadow-sm'

interface Props {
  params: Promise<{ id: string }>
}

interface Step { label: string; tone: PillTone; done?: boolean }

function Row({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 text-sm">
      <dt className="flex items-center gap-1.5 text-gray-500">{label}</dt>
      <dd className="text-right font-semibold text-gray-900">{children}</dd>
    </div>
  )
}

export default async function ShowDetailPage({ params }: Props) {
  const denied = await sectionGuard('shows')
  if (denied) return denied
  const moneySettings = await getCachedFinanceSettings()
  const fmt = (n: number) => formatMoney(n, moneySettings.currency)
  const { id } = await params
  const supabase = await createClient()

  const [show, { data: { user } }, profiles, { data: txns }, { data: setlist }, { data: documents }, ctx, { data: merchSales }, { data: merchMoves }, { data: merchKit }, { data: pendingRows }] = await Promise.all([
    getCachedShow(id),
    getCachedUser(),
    getCachedAllProfiles(),
    supabase.from('finance_transactions').select('*').eq('show_id', id).order('created_at', { ascending: false }),
    supabase.from('setlists').select('id, title').eq('show_id', id).maybeSingle(),
    supabase.from('show_documents').select('*').eq('show_id', id).order('created_at', { ascending: false }),
    getWorkspaceContext(),
    supabase.from('merch_sales').select('status, cash_amount, upi_amount, card_amount, online_amount').eq('show_id', id),
    supabase.from('merch_stock_moves').select('qty, reason').eq('show_id', id).in('reason', ['sale', 'giveaway']),
    supabase.from('merch_kits').select('id, status').eq('show_id', id).maybeSingle(),
    supabase.from('pending_entries').select('*').eq('show_id', id).order('date').order('created_at'),
  ])

  if (!show) notFound()

  const eventManagementCompany = show.event_management_id
    ? await getCachedEventManagementCompany(show.event_management_id)
    : null

  const members = profiles.map(p => ({ id: p.id, name: p.id === user?.id ? 'You' : (p.display_name ?? 'Member') }))
  const nameOf = (id: string | null) =>
    id === null ? 'Unattributed' : id === user?.id ? 'You' : (profiles.find(p => p.id === id)?.display_name ?? 'Member')

  const net = (txns ?? []).reduce((s, t) => s + t.amount, 0)
  const isSplit = !!show.split_at
  // Money added after the split went to the Band Fund, not into anyone's share.
  const late = lateTotal(txns ?? [], show.split_at)
  // An enquiry that fell through: kept for the record, never counted for money.
  const lost = didntHappen(show)
  const showHasQuote = show.booking_status ? show.booking_status !== 'Inquiry' : show.fee != null

  // TDS to claim is derived from what was actually credited for this show
  // (the real finance transactions), not the separately-typed "Amount
  // received" on the show's own edit form — a treasurer who logs income as
  // a transaction (the normal flow everywhere else in this app) never has
  // to duplicate that figure just to see the TDS math.
  const creditsTotal = (txns ?? []).filter(t => t.amount > 0).reduce((s, t) => s + t.amount, 0)
  const { tdsAmount: tdsToClaim, grossFee: tdsGrossFee } = computeTds(creditsTotal, show.tds_percentage ?? 0)

  // Merch at this show: what sold, what was given away, and how much of the money is approved into Finance.
  const merchLevel = ctx?.current.sections.merch ?? 'none'
  // Whole-section edit, or this show shared with them to edit. Deleting needs whole-section edit.
  const canEditShow = !!ctx && canEditItem(ctx.current.sections.shows, ctx.current.grants ?? [], 'shows', id)
  const canDeleteShow = ctx?.current.sections.shows === 'edit'
  const canPackKit = !!ctx && isMerchApprover(ctx.current)
  const merchSold = (merchMoves ?? []).filter(m => m.reason === 'sale').reduce((n, m) => n - m.qty, 0)
  const merchGiven = (merchMoves ?? []).filter(m => m.reason === 'giveaway').reduce((n, m) => n - m.qty, 0)
  const merchTakings = (merchSales ?? []).reduce((n, s) => n + saleTakings(s), 0)
  const merchWaiting = (merchSales ?? []).filter(s => s.status === 'pending').reduce((n, s) => n + saleTakings(s), 0)

  const today = todayISO()
  const countdown = show.show_date ? countdownLabel(show.show_date, today) : null

  // Where this gig is in its life, from the real fields.
  const booked = !show.booking_status || BOOKED.includes(show.booking_status)
  const tdsDone = show.tds_filed && show.tds_certificate_received
  const steps: Step[] = [
    booked ? { label: 'Booked', tone: 'green', done: true } : { label: show.booking_status!, tone: 'amber' },
    setlist ? { label: 'Setlist ready', tone: 'green', done: true } : { label: 'Setlist needed', tone: 'amber' },
    show.fee_received ? { label: 'Paid', tone: 'green', done: true } : { label: 'Payment', tone: 'gray' },
    ...(show.tds_applicable
      ? [tdsDone ? { label: 'TDS', tone: 'green' as PillTone, done: true } : { label: 'TDS', tone: (show.tds_filed ? 'amber' : 'gray') as PillTone }]
      : []),
    isSplit ? { label: 'Split', tone: 'green', done: true } : { label: 'Split', tone: 'gray' },
  ]

  return (
    <div>
      <Link href="/shows" className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-gray-500 hover:text-gray-700">
        <ChevronLeft className="h-4 w-4" /> Shows
      </Link>

      {/* Header */}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          {show.show_date && <DateTile date={show.show_date} tone="strong" size="lg" />}
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">{show.title}</h1>
            {(show.venue || countdown) && (
              <div className="mt-1 flex items-center gap-1.5 text-sm text-gray-500">
                {show.venue && <MapPin className="h-4 w-4 shrink-0" />}
                <span className="min-w-0">{show.venue && <CopyText value={show.venue} what="Venue" />}{show.venue && countdown ? ' · ' : ''}{countdown}</span>
              </div>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <ShowStatusMenu key={show.booking_status ?? 'none'} showId={id} status={show.booking_status} canEdit={canEditShow} showNext />
              {show.format && <StatusPill tone="gray">{show.format}</StatusPill>}
              {!lost && <StatusPill tone={isSplit ? "green" : "amber"}>{isSplit ? "Split" : "Unsplit"}</StatusPill>}
              {show.media_url && (
                <a href={show.media_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline">
                  <Film className="h-3.5 w-3.5" />Media
                </a>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {ctx && ctx.current.workspace.type !== 'personal' && ctx.current.role !== 'guest' && !ctx.current.accessEnded && (
            <Button variant="secondary" size="sm" asChild>
              <Link href={`/settings/invites?share=shows&item=${id}`}><UserPlus className="h-4 w-4" /> Share with a guest</Link>
            </Button>
          )}
          {canEditShow && (
            <Button variant="secondary" size="sm" asChild>
              <Link href={`/shows/${id}/edit`}><Pencil className="h-4 w-4" /> Edit</Link>
            </Button>
          )}
          {canDeleteShow && <DeleteShowButton id={id} />}
        </div>
      </div>

      {/* Show progress */}
      {lost ? (
        <p className={cn(card, 'mb-5 py-3 text-sm text-gray-500')}>
          This enquiry didn’t become a show. It’s kept for the record and left out of Finance: no split, no payment. Change the status to bring it back.
        </p>
      ) : <div data-tour="show-progress" className={cn(card, 'mb-5 flex items-center gap-2 overflow-x-auto py-3')}>
        <SectionLabel className="mr-2 shrink-0">Show progress</SectionLabel>
        {steps.map((step, i) => (
          <div key={`${step.label}-${i}`} className="flex shrink-0 items-center gap-2">
            {i > 0 && <span className="text-brand-300">—</span>}
            <StatusPill tone={step.tone} className="px-3 py-1 text-xs">
              {step.done && <Check className="mr-1 h-3 w-3" />}{step.label}
            </StatusPill>
          </div>
        ))}
      </div>}

      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr] lg:items-start">
        <div className="space-y-4">
          {/* Setlist */}
          <section className={cn(card, !setlist && 'border-dashed')}>
            <SectionLabel className="mb-3 flex items-center gap-2"><ListMusic className="h-4 w-4" /> Setlist</SectionLabel>
            {setlist ? (
              <Link href={`/setlists/${setlist.id}`} className="flex items-center justify-between rounded-xl bg-brand-50 px-4 py-3 text-sm font-semibold text-gray-900 hover:bg-brand-100">
                {setlist.title}
                <span className="text-xs font-normal text-gray-500">View →</span>
              </Link>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-semibold text-gray-700">No setlist linked yet</p>
                <Button size="sm" asChild>
                  <Link href={`/setlists/new?showId=${id}`}><Plus className="h-4 w-4" /> Create setlist</Link>
                </Button>
              </div>
            )}
          </section>

          {/* Quotation / invoice files — once a quote is out (or any file already exists) */}
          {user && (showHasQuote || (documents ?? []).length > 0) && (
            <ShowDocuments showId={show.id} userId={user.id} documents={documents ?? []} />
          )}

          <LinkedNotes showId={show.id} />

          {/* Finance */}
          <section className={card}>
            <div className="mb-3 flex items-center justify-between">
              <SectionLabel className="flex items-center gap-2"><Wallet className="h-4 w-4" /> Finance</SectionLabel>
              <span className="font-display text-lg font-bold text-gray-900">{net < 0 ? '−' : ''}{fmt(net)}</span>
            </div>

            {(txns ?? []).length > 0 ? (
              <div className="mb-3 space-y-1.5">
                {(txns ?? []).map(t => (
                  <div key={t.id} className="flex items-center justify-between gap-3 text-xs text-gray-500">
                    <span>{t.description} {t.member_id && <span className="text-gray-400">({nameOf(t.member_id)})</span>}</span>
                    <span className={cn('shrink-0 font-semibold', t.amount >= 0 ? 'text-green-600' : 'text-red-500')}>
                      {t.amount >= 0 ? '+' : '−'}{fmt(t.amount)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mb-3 text-sm text-gray-400">No transactions logged for this show yet.</p>
            )}

            <PendingEntries inShow entries={pendingRows ?? []} members={members} shows={[show]} currentUserId={user?.id ?? ''} canEdit={ctx?.current.sections.finance === 'edit'} />

            <AddTransactionModal members={members} shows={[show]} lockedShow={{ id: show.id, title: show.title }} />
          </section>

          {/* Merch */}
          {merchLevel !== 'none' && (
            <section className={cn(card, !(merchSales ?? []).length && 'border-dashed')}>
              <div className="mb-3 flex items-center justify-between">
                <SectionLabel className="flex items-center gap-2"><Shirt className="h-4 w-4" /> Merch</SectionLabel>
                {merchTakings > 0 && <span className="font-display text-lg font-bold text-gray-900">{fmt(merchTakings)}</span>}
              </div>
              {merchKit && (
                <Link href={`/merch/kits/${merchKit.id}`} className="mb-3 flex items-center justify-between rounded-xl bg-brand-50 px-4 py-3 text-sm font-semibold text-gray-900 hover:bg-brand-100">
                  Merch kit
                  <StatusPill tone={merchKit.status === 'approved' ? 'green' : merchKit.status === 'closed' ? 'amber' : 'gray'}>{KIT_STATUS_LABELS[merchKit.status as KitStatus] ?? merchKit.status}</StatusPill>
                </Link>
              )}
              {(merchSales ?? []).length > 0 || merchGiven > 0 ? (
                <div className="mb-3 space-y-1.5">
                  <Row label="Sold">{merchSold} unit{merchSold === 1 ? '' : 's'}</Row>
                  {merchGiven > 0 && <Row label="Given away">{merchGiven}</Row>}
                  {merchWaiting > 0 && <Row label="Waiting for approval"><span className="text-amber-600">{fmt(merchWaiting)}</span></Row>}
                  {merchTakings - merchWaiting > 0 && <Row label="In Finance">{fmt(merchTakings - merchWaiting)}</Row>}
                </div>
              ) : (
                <p className="mb-3 text-sm text-gray-400">No merch sold at this show yet.</p>
              )}
              <div className="flex flex-wrap gap-2">
                {!merchKit && canPackKit && (
                  <Button size="sm" asChild><Link href={`/merch/kits/new?show=${id}`}><Plus className="h-4 w-4" /> Pack a merch kit</Link></Button>
                )}
                {merchKit?.status === 'open' && (
                  <Button size="sm" asChild><Link href={`/merch/kits/${merchKit.id}`}><Plus className="h-4 w-4" /> Open the stall</Link></Button>
                )}
                {!merchKit && !canPackKit && merchLevel === 'edit' && (
                  <p className="text-xs text-gray-500">Merch at this show sells through a kit. Ask an admin or someone with the Merch role to pack one.</p>
                )}
                {(merchSales ?? []).length > 0 && (
                  <Button size="sm" variant="secondary" asChild><Link href="/merch">Open Merch</Link></Button>
                )}
              </div>
            </section>
          )}

          {/* Notes */}
          {show.notes && (
            <section className={card}>
              <SectionLabel className="mb-2">Notes</SectionLabel>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-gray-700">{show.notes}</p>
            </section>
          )}
        </div>

        <div className="space-y-4">
          {/* Booking */}
          {(show.booking_status || eventManagementCompany || show.poc_name || show.poc_phone || show.poc_email) && (
            <section className={card}>
              <SectionLabel className="mb-3">Booking</SectionLabel>
              <dl className="space-y-2.5">
                <Row label="Booked through">
                  {eventManagementCompany ? (
                    <Link href={`/event-management/${eventManagementCompany.id}`} className="inline-flex items-center gap-1.5 text-brand-600 hover:underline">
                      <Building2 className="h-3.5 w-3.5" />{eventManagementCompany.name}
                    </Link>
                  ) : 'Direct booking'}
                </Row>
                {show.poc_name && <Row label={<><User className="h-3.5 w-3.5" />Contact</>}><CopyText value={show.poc_name} what="Name" /></Row>}
                {show.poc_phone && <Row label={<><Phone className="h-3.5 w-3.5" />Phone</>}><CopyText value={phoneForCopy(show.poc_phone)} what="Phone number">{show.poc_phone}</CopyText></Row>}
                {show.poc_email && <Row label={<><Mail className="h-3.5 w-3.5" />Email</>}><CopyText value={show.poc_email} what="Email" /></Row>}
              </dl>
              {(show.poc_phone || show.poc_email) && (
                <div className="mt-4 flex gap-2">
                  {show.poc_phone && (
                    <a href={`tel:${show.poc_phone}`} className="rounded-lg bg-brand-100 px-3 py-1.5 text-xs font-bold text-gray-800 hover:bg-brand-200">Call</a>
                  )}
                  {show.poc_email && (
                    <a href={`mailto:${show.poc_email}`} className="rounded-lg bg-brand-100 px-3 py-1.5 text-xs font-bold text-gray-800 hover:bg-brand-200">Email</a>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Fee & payment */}
          <section className={card}>
            <div className="mb-2 flex items-center justify-between gap-2">
              <SectionLabel>Fee &amp; payment</SectionLabel>
              <StatusPill tone={show.fee_received ? 'green' : 'amber'}>{show.fee_received ? 'Received' : 'Not received'}</StatusPill>
            </div>
            <p className="font-display text-3xl font-bold text-gray-900">{show.fee != null ? fmt(show.fee) : '—'}</p>
            <p className="mt-0.5 text-xs text-gray-500">{show.tds_applicable ? 'Amount received' : 'Quoted fee'}</p>
            {show.payment_reference && (
              <dl className="mt-3"><Row label="Reference"><CopyText value={show.payment_reference} what="Payment reference" /></Row></dl>
            )}
          </section>

          {/* TDS — hidden when the workspace turns it off, unless this show already uses it */}
          {(moneySettings.features.tds || show.tds_applicable) && <section className={card}>
            <SectionLabel className="mb-3">TDS{show.tds_applicable && show.tds_percentage != null ? ` · ${show.tds_percentage}%` : ''}</SectionLabel>
            {show.tds_applicable ? (
              <dl className="space-y-2.5">
                {creditsTotal > 0 && <Row label="Gross fee">{fmt(tdsGrossFee)}</Row>}
                <Row label="To claim">{creditsTotal > 0 ? fmt(tdsToClaim) : '—'}</Row>
                <Row label="Filed"><span className={show.tds_filed ? 'text-green-600' : 'text-amber-600'}>{show.tds_filed ? 'Yes' : 'Not yet'}</span></Row>
                <Row label="Certificate"><span className={show.tds_certificate_received ? 'text-green-600' : 'text-amber-600'}>{show.tds_certificate_received ? 'Received' : 'Not yet'}</span></Row>
              </dl>
            ) : (
              <p className="text-sm text-gray-400">Not applicable for this show.</p>
            )}
          </section>}

          {/* Split */}
          {!lost && <section className="flex items-center justify-between gap-3 rounded-2xl bg-hero p-5 text-hero-fg shadow-sm">
            <div>
              <p className="font-bold">{isSplit ? 'This show is split' : 'Split this show'}</p>
              <p className="mt-0.5 text-xs text-hero-muted">
                {isSplit ? `Everyone has been credited their share.${late === 0 ? '' : ` ${fmt(Math.abs(late))} added since ${late > 0 ? 'went into' : 'came out of'} the ${moneySettings.fundName}.`}` : netToSplit(txns ?? [], pendingRows ?? []) > 0 ? 'Payment is logged, ready to split.' : 'Log the payment first, then split.'}
              </p>
            </div>
            {!isSplit && (
              <div className="flex shrink-0 flex-wrap justify-end gap-2">
                {ctx && isFinanceApprover(ctx.current) && <MarkSplitButton showId={show.id} />}
                <Link href="/finance/split" className="shrink-0 rounded-lg bg-sidebar-accent px-4 py-2 text-sm font-bold text-sidebar-active-fg hover:opacity-90">
                  Go split →
                </Link>
              </div>
            )}
          </section>}
        </div>
      </div>
    </div>
  )
}

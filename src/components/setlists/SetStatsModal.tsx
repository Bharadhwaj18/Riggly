'use client'

import { useMemo, useState, type ReactNode } from 'react'
import { BarChart3, ChevronDown, ChevronRight } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { keyTempoStats, setStats, type StatGroup, type StatSong } from '@/lib/setStats'
import { cn } from '@/lib/utils'

/** "Stats": the set by language and by category (from song tags), with charted vs not charted. */
export function SetStatsModal({ songs, children }: { songs: StatSong[]; children?: ReactNode }) {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<'language' | 'category' | 'keys'>('language')
  const st = useMemo(() => setStats(songs), [songs])
  const kt = useMemo(() => keyTempoStats(songs), [songs])
  const groups = tab === 'language' ? st.languages : st.categories
  const none = tab === 'language' ? st.noLanguage : st.noCategory
  const TABS = [
    ['language', `Languages · ${st.languages.length}`],
    ['category', `Categories · ${st.categories.length}`],
    ['keys', 'Keys & tempo'],
  ] as const

  return (
    <>
      {/* The set's song count is the way in: "25 songs · about 113 min · Stats ›". */}
      <button type="button" onClick={() => setOpen(true)} className="group inline-flex min-h-10 items-center gap-1.5 text-left text-sm font-bold text-gray-900">
        {children}
        <span className="inline-flex items-center gap-0.5 rounded-full border border-brand-200 px-2 py-0.5 text-xs font-bold text-brand-700 group-hover:bg-brand-50">
          <BarChart3 className="h-3.5 w-3.5" /> Stats <ChevronRight className="h-3 w-3" />
        </span>
      </button>
      <Modal open={open} onOpenChange={setOpen} title="Set stats" description="From each song’s tags, key and BPM.">
        <div className="space-y-3">
          <div className="grid grid-cols-3 divide-x divide-brand-100 rounded-xl border border-brand-200 bg-white">
            <Tile label="Songs" value={st.total} />
            <Tile label="Charted" value={st.charted} />
            <Tile label="No chart" value={st.total - st.charted} warn={st.total - st.charted > 0} />
          </div>

          <div role="tablist" className="grid grid-cols-3 gap-1 rounded-xl bg-gray-50 p-1">
            {TABS.map(([t, label]) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
                className={cn('min-h-9 rounded-lg px-1 text-xs font-bold sm:text-sm', tab === t ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500')}>
                {label}
              </button>
            ))}
          </div>

          {tab === 'keys' ? (
          <div className="max-h-[55dvh] space-y-3 overflow-y-auto">
            <div>
              <h3 className="mb-1.5 text-xs font-extrabold uppercase tracking-[0.1em] text-gray-500">Tempo</h3>
              {kt.avgBpm !== null && (
                <p className="mb-2 text-sm text-gray-700">
                  Average <b>{kt.avgBpm} BPM</b> · from {kt.minBpm} to {kt.maxBpm}
                </p>
              )}
              <div className="divide-y divide-brand-100 rounded-xl border border-brand-200 bg-white">
                {kt.bands.map(b => <GroupRow key={b.name} group={{ name: b.name, songs: b.songs, charted: b.songs.filter(x => x.charted).length }} total={st.total} />)}
                {kt.noBpm.length > 0 && <GroupRow group={{ name: 'No BPM set', songs: kt.noBpm, charted: kt.noBpm.filter(x => x.charted).length }} total={st.total} muted />}
              </div>
            </div>
            <div>
              <h3 className="mb-1.5 text-xs font-extrabold uppercase tracking-[0.1em] text-gray-500">Big key jumps · {kt.jumps.length}</h3>
              {kt.jumps.length ? (
                <ul className="divide-y divide-brand-100 rounded-xl border border-brand-200 bg-white">
                  {kt.jumps.map(j => (
                    <li key={`${j.from.id}-${j.to.id}`} className="px-3 py-2 text-sm text-gray-800">
                      {j.from.title} <span className="font-bold text-brand-700">({j.from.songKey})</span> → {j.to.title} <span className="font-bold text-brand-700">({j.to.songKey})</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-gray-500">No big key changes between songs back to back.</p>}
            </div>
            <div>
              <h3 className="mb-1.5 text-xs font-extrabold uppercase tracking-[0.1em] text-gray-500">Keys · {kt.keys.length}</h3>
              <div className="divide-y divide-brand-100 rounded-xl border border-brand-200 bg-white">
                {kt.keys.map(g => <GroupRow key={g.name} group={g} total={st.total} />)}
                {kt.noKey.length > 0 && <GroupRow group={{ name: 'No key set', songs: kt.noKey, charted: kt.noKey.filter(x => x.charted).length }} total={st.total} muted />}
              </div>
            </div>
          </div>
          ) : (
          <div className="max-h-[55dvh] divide-y divide-brand-100 overflow-y-auto rounded-xl border border-brand-200 bg-white">
            {groups.map(g => <GroupRow key={g.name} group={g} total={st.total} />)}
            {none.length > 0 && (
              <GroupRow group={{ name: tab === 'language' ? 'No language tag' : 'No category tag', songs: none, charted: none.filter(x => x.charted).length }} total={st.total} muted />
            )}
            {!groups.length && !none.length && <p className="py-6 text-center text-sm text-gray-500">No songs in this set yet.</p>}
          </div>
          )}
        </div>
      </Modal>
    </>
  )
}

function Tile({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <div className="px-3 py-1.5 text-center">
      <div className={cn('text-lg font-bold leading-tight', warn ? 'text-amber-600' : 'text-gray-900')}>{value}</div>
      <div className="text-[11px] font-semibold text-gray-500">{label}</div>
    </div>
  )
}

function GroupRow({ group, total, muted }: { group: StatGroup; total: number; muted?: boolean }) {
  const [open, setOpen] = useState(false)
  const n = group.songs.length
  const notCharted = n - group.charted
  return (
    <div>
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="flex min-h-11 w-full items-center gap-3 px-3 py-1.5 text-left hover:bg-brand-50">
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className={cn('truncate text-sm font-bold', muted ? 'text-gray-500' : 'text-gray-900')}>{group.name}</span>
            {notCharted > 0 && <span className="shrink-0 text-[11px] font-semibold text-amber-600">{notCharted} no chart</span>}
          </span>
          <span className="mt-1 block h-1 overflow-hidden rounded-full bg-gray-100">
            <span className="block h-full rounded-full bg-brand-400" style={{ width: `${total ? (n / total) * 100 : 0}%` }} />
          </span>
        </span>
        <span className="w-6 text-right text-sm font-bold text-gray-900">{n}</span>
        <ChevronDown className={cn('h-4 w-4 text-gray-400 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <ul className="bg-gray-50 pb-1">
          {group.songs.map(s => (
            <li key={s.id} className="flex items-center gap-2 px-4 py-1 text-sm">
              <span className="min-w-0 flex-1 truncate text-gray-800">{s.title}</span>
              {!s.charted && <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700">No chart</span>}
              {s.needsWork && <span className="shrink-0 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-700">Needs work</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'
import { sectionGuard } from '@/lib/section-guard'
import { getWorkspaceContext } from '@/lib/workspace'
import { getCachedFinanceProjects, getCachedFinanceSettings, getCachedFinanceTotals } from '@/lib/data'
import { summariseSums } from '@/lib/finance/ledger'
import { ProjectsManager, type ProjectRow } from '@/components/finance/ProjectsManager'
import { FeatureOff } from '@/components/finance/FeatureOff'
import { PageHeader } from '@/components/ui/PageHeader'

export default async function ProjectsPage() {
  const denied = await sectionGuard('finance')
  if (denied) return denied
  const [settings, ctx] = await Promise.all([getCachedFinanceSettings(), getWorkspaceContext()])
  const isAdmin = ctx?.current.role === 'owner' || ctx?.current.role === 'admin'

  const header = (
    <>
      <Link href="/finance" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-gray-500 hover:text-gray-700">
        <ChevronLeft className="h-4 w-4" /> Finance
      </Link>
      <PageHeader title="Projects" subtitle="Tours, albums and anything else you want the money for on its own." />
    </>
  )
  if (!settings.features.projects) return <div>{header}<FeatureOff title="Projects" isAdmin={isAdmin} /></div>

  const [projects, totals] = await Promise.all([getCachedFinanceProjects(), getCachedFinanceTotals()])

  const rows: ProjectRow[] = projects.map(p => ({ project: p, totals: summariseSums(totals.projects.filter(s => s.id === p.id)) }))

  return (
    <div>
      {header}
      <ProjectsManager rows={rows} canEdit={ctx?.current.sections.finance === 'edit'} />
    </div>
  )
}

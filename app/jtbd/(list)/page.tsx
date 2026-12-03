import { WorkspaceListTools } from '@/components/shared/workspace-list-tools'
import { isAdvancedWorkspace } from '@/lib/workspace-mode'
import Link from 'next/link'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/current-user'
import { getActiveProductId } from '@/lib/product-context.server'
import { activeProductFilter } from '@/lib/product-context'
import { buttonVariants } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { CsvExportButton } from '@/components/shared/csv-export-button'
import { PinButton } from '@/components/shared/pin-button'
import { JobTypeBadge } from '@/components/shared/job-type-badge'
import { TagBadges } from '@/components/shared/tag-badges'
import { SectionHeading } from '@/components/shared/section-heading'
import { toggleJtbdPinned } from '@/lib/actions/jtbd'
import { jtbdJobTypeLabels } from '@/lib/jtbd-job-types'
import { JtbdViewTabs } from '@/components/shared/jtbd-view-tabs'
import { moduleByHref } from '@/lib/module-meta'
import { coveragePercent } from '@/lib/dashboard-metrics'
import { EmptyState } from '@/components/shared/empty-state'
import { jtbdKeyPhrase } from '@/lib/key-phrase'
import { QuickAddButton } from '@/components/shared/quick-add-button'
import { newRecordHref } from '@/lib/create-landing'
import { Tooltip } from '@/components/ui/tooltip'

export const metadata = { title: 'JTBD' }

export const dynamic = 'force-dynamic'

export default async function JtbdPage() {
  // Активный продукт (фаза 5 редизайна 2.1) — список показывает только его.
  const activeProductId = await getActiveProductId(getCurrentUserId())

  const jtbds = await prisma.jTBD.findMany({
    where: { userId: getCurrentUserId(), ...activeProductFilter(activeProductId) },
    orderBy: { createdAt: 'desc' },
    include: { product: true },
  })

  const confirmedCount = jtbds.filter((j) => j.confirmed).length
  const coverage = coveragePercent(confirmedCount, jtbds.length)

  const byCategory = new Map<string, typeof jtbds>()
  for (const jtbd of jtbds) {
    const list = byCategory.get(jtbd.category) ?? []
    list.push(jtbd)
    byCategory.set(jtbd.category, list)
  }

  return (
    <main className="container py-12">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-2">
        <SectionHeading level={1} title={isAdvancedWorkspace() ? "JTBD" : "Джобы"} description={isAdvancedWorkspace() ? moduleByHref['/jtbd'].description : undefined} />
        <div className="flex flex-wrap items-center gap-2">
          <JtbdViewTabs active="list" />
          <QuickAddButton
            type="jtbd"
            href={newRecordHref('/jtbd')}
            label="Быстро добавить JTBD — одно поле, не уходя со страницы"
          />
          <Link href={newRecordHref('/jtbd')} className={buttonVariants()}>
            Новый JTBD
          </Link>
        </div>
      </div>

      {jtbds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 mb-8">
          <p className="text-sm text-muted-foreground">
            {byCategory.size} {byCategory.size === 1 ? 'категория' : 'категорий'} · {jtbds.length}{' '}
            записей · {coverage}% подтверждено исследованиями
          </p>
          <WorkspaceListTools>
          <div className="flex flex-wrap gap-2">
            <Tooltip content="Строки — сегменты, столбцы — категории задач, в ячейке — подтверждено / всего">
              <Link
                href="/reports/segments-jtbd"
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                Матрица Сегменты × JTBD
              </Link>
            </Tooltip>
            <CsvExportButton
              filename="jtbd.csv"
              rows={jtbds.map((j) => ({
                category: j.category,
                jobType: jtbdJobTypeLabels[j.jobType],
                title: j.title,
                product: j.product.name,
                confirmed: j.confirmed ? 'да' : 'нет',
                tags: j.tags.join('; '),
              }))}
            />
          </div>
          </WorkspaceListTools>
        </div>
      )}

      {jtbds.length === 0 ? (
        <EmptyState moduleKey="/jtbd" />
      ) : (
        <div className="space-y-8">
          {Array.from(byCategory.entries()).map(([category, items]) => (
            <section key={category}>
              <h2 className="text-lg font-semibold mb-3">
                {category}{' '}
                <span className="text-muted-foreground font-normal">({items.length})</span>
              </h2>
              <ul className="space-y-2">
                {items.map((jtbd) => (
                  <li
                    key={jtbd.id}
                    className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 rounded-md border p-3"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/jtbd/${jtbd.id}`}
                        title={jtbd.title}
                        className="hover:underline"
                      >
                        {jtbdKeyPhrase(jtbd.title)}
                      </Link>
                      <p className="text-xs text-muted-foreground">{jtbd.product.name}</p>
                      {jtbd.tags.length > 0 && (
                        <div className="mt-1">
                          <TagBadges tags={jtbd.tags} />
                        </div>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <JobTypeBadge jobType={jtbd.jobType} />
                      {jtbd.confirmed && <Badge variant="secondary">Подтверждён</Badge>}
                      <PinButton
                        pinned={jtbd.pinned}
                        action={toggleJtbdPinned.bind(null, jtbd.id, !jtbd.pinned)}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </main>
  )
}

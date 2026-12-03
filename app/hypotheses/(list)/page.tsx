import { WorkspaceListTools } from '@/components/shared/workspace-list-tools'
import { isAdvancedWorkspace } from '@/lib/workspace-mode'
import Link from 'next/link'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/current-user'
import { getActiveProductId } from '@/lib/product-context.server'
import { activeProductFilter } from '@/lib/product-context'
import { buttonVariants } from '@/components/ui/button'
import { CsvExportButton } from '@/components/shared/csv-export-button'
import { HypothesisKanbanBoard } from '@/components/hypotheses/kanban-board'
import { SectionHeading } from '@/components/shared/section-heading'
import { hypothesisStatusLabels } from '@/lib/labels'
import { moduleByHref } from '@/lib/module-meta'
import { EmptyState } from '@/components/shared/empty-state'
import { QuickAddButton } from '@/components/shared/quick-add-button'
import { newRecordHref } from '@/lib/create-landing'

export const metadata = { title: 'Гипотезы' }

export const dynamic = 'force-dynamic'

export default async function HypothesesPage() {
  // Активный продукт (фаза 5 редизайна 2.1) — список показывает только его.
  const activeProductId = await getActiveProductId(getCurrentUserId())

  const hypotheses = await prisma.hypothesis.findMany({
    where: { userId: getCurrentUserId(), ...activeProductFilter(activeProductId) },
    orderBy: [{ priority: 'asc' }, { createdAt: 'desc' }],
    include: { product: true },
  })

  return (
    <main className="container py-12">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-8">
        <SectionHeading
          level={1}
          title="Гипотезы"
          description={isAdvancedWorkspace() ? moduleByHref['/hypotheses'].description : undefined}
        />
        {/* «+» вплотную к «Новый …» (фаза 21): одна точка создания, а не
            две кнопки, разнесённые по заголовку. */}
        <div className="flex flex-wrap items-center gap-2">
          <QuickAddButton
            type="hypothesis"
            href={newRecordHref('/hypotheses')}
            label="Быстро добавить гипотезу — одно поле, не уходя со страницы"
          />
          <Link href={newRecordHref('/hypotheses')} className={buttonVariants()}>
            Новая гипотеза
          </Link>
        </div>
      </div>

      {hypotheses.length === 0 ? (
        <EmptyState moduleKey="/hypotheses" />
      ) : (
        <>
          <WorkspaceListTools>
          <div className="flex justify-end mb-4">
            <CsvExportButton
              filename="hypotheses.csv"
              rows={hypotheses.map((h) => ({
                statement: h.statement,
                status: hypothesisStatusLabels[h.status],
                product: h.product.name,
                priority: h.priority ?? '',
                tags: h.tags.join('; '),
              }))}
            />
          </div>
          </WorkspaceListTools>
          {isAdvancedWorkspace() && <p className="mb-4 text-xs text-muted-foreground">
            Перетащите карточку в другую колонку, чтобы изменить статус гипотезы.
          </p>}
          <HypothesisKanbanBoard hypotheses={hypotheses} />
        </>
      )}
    </main>
  )
}

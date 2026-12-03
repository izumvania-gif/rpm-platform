import Link from 'next/link'
import { FeatureAvailability, RoadmapStatus } from '@prisma/client'
import { CircleCheck, CircleDashed, CircleDot, CircleX, Package, Search } from 'lucide-react'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/current-user'
import { getActiveProductId } from '@/lib/product-context.server'
import { productResourceKindLabels, roadmapStatusLabels } from '@/lib/labels'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { DashboardWidgetCard } from '@/components/shared/dashboard-widget-card'
import { SalesProductSwitcher } from '@/components/shared/sales-product-switcher'

export const metadata = { title: 'Продажи' }

export const dynamic = 'force-dynamic'

// Sales-relevant order: the sales kit itself first, everything else after —
// same list as ProductResourceKind's declaration order in schema.prisma.
const RESOURCE_KIND_ORDER = [
  'SALES_KIT',
  'DEVELOPER_DOC',
  'CONFLUENCE_LINK',
  'JIRA_LINK',
  'OTHER',
] as const

// Only PLANNED/IN_PROGRESS are worth surfacing to sales as "coming soon" —
// SHIPPED should already have a matching Feature, and PAUSED isn't
// something to tell a client is on the way.
const SALES_RELEVANT_ROADMAP_STATUSES: RoadmapStatus[] = [
  RoadmapStatus.IN_PROGRESS,
  RoadmapStatus.PLANNED,
]

export default async function SalesHubPage({
  searchParams,
}: {
  searchParams: { productId?: string; q?: string }
}) {
  const userId = getCurrentUserId()
  const products = await prisma.product.findMany({ where: { userId }, orderBy: { name: 'asc' } })

  // Явный параметр главнее, иначе — активный продукт из шапки (фаза 13).
  // Сейл заходит сюда из чата «есть ли у нас фича X», и заставлять его
  // выбирать продукт заново, когда приложение уже знает ответ, — лишний шаг
  // ровно там, где обещана скорость.
  const selectedProductId =
    (searchParams.productId && products.some((p) => p.id === searchParams.productId)
      ? searchParams.productId
      : undefined) ??
    (await getActiveProductId(userId)) ??
    undefined

  const q = (searchParams.q ?? '').trim()

  const [resources, matchedFeatures, matchedRoadmapItems] = selectedProductId
    ? await Promise.all([
        prisma.productResource.findMany({
          where: { productId: selectedProductId, userId },
          orderBy: { title: 'asc' },
        }),
        q
          ? prisma.feature.findMany({
              where: {
                productId: selectedProductId,
                userId,
                name: { contains: q, mode: 'insensitive' },
              },
              orderBy: { name: 'asc' },
              include: {
                roadmapItems: {
                  where: { productId: selectedProductId, userId, status: { in: SALES_RELEVANT_ROADMAP_STATUSES } },
                  select: { id: true, title: true, status: true },
                  orderBy: { title: 'asc' },
                },
              },
            })
          : Promise.resolve([]),
        q
          ? prisma.roadmapItem.findMany({
              where: {
                productId: selectedProductId,
                userId,
                title: { contains: q, mode: 'insensitive' },
                status: { in: SALES_RELEVANT_ROADMAP_STATUSES },
              },
              orderBy: { title: 'asc' },
            })
          : Promise.resolve([]),
      ])
    : [[], [], []]

  const linkedRoadmapIds = new Set(matchedFeatures.flatMap((feature) => feature.roadmapItems.map((item) => item.id)))
  const standaloneRoadmapItems = matchedRoadmapItems.filter((item) => !linkedRoadmapIds.has(item.id))

  resources.sort(
    (a, b) => RESOURCE_KIND_ORDER.indexOf(a.kind) - RESOURCE_KIND_ORDER.indexOf(b.kind)
  )

  return (
    <main className="container py-12 space-y-8">
      <div>
        <h1 className="text-2xl font-bold mb-2">Продажи</h1>
        <p className="text-muted-foreground">
          Быстрый вход в материалы по продукту и ответ на «есть ли у нас фича X».
        </p>
      </div>

      {products.length === 0 ? (
        <Card variant="content" className="border-l-4 border-primary">
          <CardContent className="py-5">
            <p className="text-sm text-muted-foreground">
              Сначала создайте продукт —{' '}
              <Link href="/products/new" className="underline">
                новый продукт
              </Link>
              .
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <SalesProductSwitcher products={products} selectedProductId={selectedProductId} />

          {!selectedProductId ? (
            <p className="text-sm text-muted-foreground">
              Выберите продукт выше, чтобы увидеть материалы и найти фичу.
            </p>
          ) : (
            <>
              <DashboardWidgetCard
                icon={Search}
                title="Есть ли у нас фича X?"
                description="Только качественный статус — без квартала/даты, чтобы не превращалось в обещание клиенту"
              >
                <form method="get" className="flex flex-wrap gap-3">
                  <input type="hidden" name="productId" value={selectedProductId} />
                  <div className="relative min-w-[16rem] flex-1">
                    <Search
                      size={16}
                      strokeWidth={1.75}
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                    />
                    <input
                      type="search"
                      name="q"
                      defaultValue={q}
                      placeholder="Название фичи"
                      aria-label="Название фичи"
                      className="h-12 w-full rounded-md border border-input bg-background pl-10 pr-3 text-base placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                    />
                  </div>
                  <button
                    type="submit"
                    className="h-12 rounded-md bg-primary px-6 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                  >
                    Найти
                  </button>
                </form>

                {q && (
                  <div className="mt-4 space-y-2">
                    {matchedFeatures.map((feature) => (
                        <div
                          key={feature.id}
                          className="flex items-center gap-2 rounded-md border p-3 text-sm"
                        >
                          <CircleCheck
                            size={15}
                            className="shrink-0 text-[hsl(var(--signal-violet-border))]"
                          />
                          <Link href={`/features/${feature.id}`} className="hover:underline">
                            {feature.name}
                          </Link>
                          <span className="text-muted-foreground">
                            — {feature.availability === FeatureAvailability.AVAILABLE ? 'уже есть' : 'доступность не подтверждена'}
                          </span>
                          {feature.roadmapItems.map((item) => (
                            <span key={item.id} className="text-muted-foreground">
                              {item.title} — {roadmapStatusLabels[item.status]}
                            </span>
                          ))}
                        </div>
                      ))}
                    {standaloneRoadmapItems.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center gap-2 rounded-md border p-3 text-sm"
                        >
                          {item.status === 'IN_PROGRESS' ? (
                            <CircleDot
                              size={15}
                              className="shrink-0 text-[hsl(var(--signal-blue-border))]"
                            />
                          ) : (
                            <CircleDashed
                              size={15}
                              className="shrink-0 text-[hsl(var(--signal-slate-border))]"
                            />
                          )}
                          <span>{item.title}</span>
                          <span className="text-muted-foreground">
                            — {roadmapStatusLabels[item.status]}
                          </span>
                        </div>
                      ))}
                    {matchedFeatures.length === 0 && standaloneRoadmapItems.length === 0 && (
                      <div className="flex items-center gap-2 rounded-md border p-3 text-sm text-muted-foreground">
                        <CircleX size={15} className="shrink-0" />
                        Совпадений не найдено
                      </div>
                    )}
                  </div>
                )}
              </DashboardWidgetCard>

              <DashboardWidgetCard
                icon={Package}
                title="Материалы"
                description="Sales-kit в первую очередь, остальные ресурсы — ниже"
                tone="secondary"
              >
                {resources.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Пока нет ресурсов у этого продукта.
                  </p>
                ) : (
                  <ul className="divide-y">
                    {resources.map((resource) => (
                      <li
                        key={resource.id}
                        className="flex flex-wrap items-center gap-2 py-2.5 first:pt-0 last:pb-0"
                      >
                        <Badge variant="outline">{productResourceKindLabels[resource.kind]}</Badge>
                        {resource.url ? (
                          <a
                            href={resource.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-sm hover:underline"
                          >
                            {resource.title}
                          </a>
                        ) : (
                          <span className="text-sm">{resource.title}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </DashboardWidgetCard>
            </>
          )}
        </>
      )}
    </main>
  )
}

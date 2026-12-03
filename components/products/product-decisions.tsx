import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ActivateProductOnOpen } from '@/components/shared/activate-product-on-open'
import { buttonVariants } from '@/components/ui/button'
import { getCurrentUserId } from '@/lib/current-user'
import { prisma } from '@/lib/prisma'
import { getActiveProductId } from '@/lib/product-context.server'

type Decision = { id: string; label: string; href: string; action: string }

function DecisionList({ title, items, empty }: { title: string; items: Decision[]; empty: string }) {
  return (
    <section className="rounded-lg border bg-card p-4">
      <h2 className="font-semibold">{title}</h2>
      {items.length ? (
        <ul className="mt-2 divide-y">
          {items.map(({ id, label, href, action }) => (
            <li key={id}>
              <Link href={href} className="block rounded py-3 text-sm hover:underline">
                <span className="line-clamp-2">{label}</span>
                <span className="mt-1 block text-xs font-medium text-primary">{action}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="mt-2 text-sm text-muted-foreground">{empty}</p>}
    </section>
  )
}

export async function ProductDecisions({ productId, activate = false }: { productId: string | null; activate?: boolean }) {
  if (!productId) {
    return (
      <main className="container space-y-4 py-10">
        <h1 className="text-2xl font-bold">Обзор</h1>
        <p>Создайте первый продукт, чтобы начать работу.</p>
        <div className="flex flex-wrap gap-2">
          <Link href="/products/import" className={buttonVariants()}>Импортировать продукт</Link>
          <Link href="/products/new" className={buttonVariants({ variant: 'outline' })}>Создать вручную</Link>
        </div>
      </main>
    )
  }
  const userId = getCurrentUserId()
  const scope = { productId, userId }
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
  const [product, jobs, hypotheses, promises, activeProductId] = await Promise.all([
    prisma.product.findFirst({ where: { id: productId, userId }, select: { id: true, name: true, description: true } }),
    prisma.jTBD.findMany({
      where: { ...scope, hypotheses: { none: scope } },
      select: { id: true, title: true }, orderBy: [{ pinned: 'desc' }, { updatedAt: 'desc' }, { id: 'asc' }], take: 5,
    }),
    prisma.hypothesis.findMany({
      where: { ...scope, insights: { some: { ...scope, createdAt: { gte: since } } } },
      select: { id: true, statement: true }, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], take: 5,
    }),
    prisma.rTB.findMany({
      where: { ...scope, OR: [
        { features: { none: scope } },
        { features: { some: { ...scope, availability: 'UNVERIFIED' } } },
      ] },
      select: { id: true, statement: true }, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], take: 5,
    }),
    activate ? getActiveProductId(userId) : null,
  ])
  if (!product) notFound()

  return (
    <main className="container space-y-6 py-10">
      {activate && <ActivateProductOnOpen productId={product.id} activeProductId={activeProductId} />}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">Обзор</p>
          <h1 className="text-2xl font-bold">{product.name}</h1>
        </div>
        <Link href={`/products/${product.id}/edit`} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          Настройки продукта
        </Link>
      </div>
      {product.description && <details className="text-sm text-muted-foreground">
        <summary className="cursor-pointer">Описание продукта</summary>
        <p className="mt-2 whitespace-pre-wrap">{product.description}</p>
      </details>}
      <div className="grid gap-4 lg:grid-cols-3">
        <DecisionList title="Джобы без гипотез" empty="Нет джоб без гипотез."
          items={jobs.map(({ id, title }) => ({ id, label: title, href: '/jtbd/' + id, action: 'Сформулировать гипотезу' }))} />
        <DecisionList title="Новые свидетельства за 7 дней" empty="Новых свидетельств пока нет."
          items={hypotheses.map(({ id, statement }) => ({ id, label: statement, href: '/hypotheses/' + id, action: 'Проверить гипотезу' }))} />
        <DecisionList title="Обещания без полного обоснования" empty="Таких обещаний пока нет."
          items={promises.map(({ id, statement }) => ({ id, label: statement, href: '/marketing/' + id, action: 'Проверить связанные фичи' }))} />
      </div>
    </main>
  )
}

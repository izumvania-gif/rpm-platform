import Link from 'next/link'
import { isCompetitorSearchConfigured } from '@/lib/competitor-check/search'
import { isAiConfigured } from '@/lib/ai/client'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/current-user'
import { KitForm } from './kit-form'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Импорт продукта' }

export default async function ImportProductPage() {
  const drafts = await prisma.productImportDraft.findMany({
    where: { userId: getCurrentUserId() }, orderBy: { updatedAt: 'desc' },
    select: { key: true, filename: true, updatedAt: true },
  })
  return <main className="container max-w-4xl space-y-5 py-12">
    <h1 className="text-2xl font-bold">Импорт продукта</h1>
    <p>Выберите разделы сейл-кита и согласуйте предложения ИИ по шагам.</p>
    <Link href="/settings/ai" className="block underline">Настроить подключение ИИ</Link>
    <KitForm enabled={isAiConfigured()} webCheckEnabled={isAiConfigured() && isCompetitorSearchConfigured()} savedDrafts={drafts.map(row => ({ ...row, updatedAt: row.updatedAt.toISOString() }))} />
  </main>
}

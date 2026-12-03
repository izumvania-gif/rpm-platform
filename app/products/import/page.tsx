import Link from 'next/link'
import { isAiConfigured } from '@/lib/ai/client'
import { KitForm } from './kit-form'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Импорт продукта' }

export default function ImportProductPage() {
  return <main className="container max-w-4xl space-y-5 py-12">
    <h1 className="text-2xl font-bold">Импорт продукта</h1>
    <p>Загрузите сейл-кит из Confluence. После разбора вы сможете проверить предложения и сохранить выбранные записи.</p>
    <Link href="/settings/ai" className="block underline">Настроить подключение ИИ</Link>
    <KitForm enabled={isAiConfigured()} />
  </main>
}

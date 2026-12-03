import { getAiSettings } from '@/lib/ai/settings'
import { AiSettingsForm } from './settings-form'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Подключение ИИ' }

export default function AiSettingsPage() {
  const settings = getAiSettings()
  return <main className="container max-w-2xl space-y-5 py-12">
    <h1 className="text-2xl font-bold">Подключение ИИ</h1>
    <AiSettingsForm url={settings.url} model={settings.model} hasToken={Boolean(settings.token)} />
  </main>
}

'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { discoverAiModels, configureAi, configureAiManually } from '@/lib/actions/ai-settings'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'

export function AiSettingsForm(initial: { url: string; model: string; hasToken: boolean }) {
  const router = useRouter()
  const [url, setUrl] = useState(initial.url)
  const [token, setToken] = useState('')
  const [models, setModels] = useState<string[]>([])
  const [model, setModel] = useState(initial.model)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [saved, setSaved] = useState(false)
  const [manual, setManual] = useState(false)

  function invalidate() { setModels([]); setSaved(false); setMessage('') }
  async function loadModels() {
    setBusy(true)
    setMessage('Получаем модели…')
    try {
      const result = await discoverAiModels({ url, token })
      if (!result.ok) { setMessage(result.error); return }
      setModels(result.models)
      setModel(previous => result.models.includes(previous) ? previous : result.models[0])
      setMessage('Моделей доступно: ' + result.models.length)
    } catch { setMessage('Не удалось получить модели. Попробуйте ещё раз') }
    finally { setBusy(false) }
  }
  async function save() {
    setBusy(true)
    setSaved(false)
    try {
      const result = await (manual ? configureAiManually : configureAi)({ url, token, model })
      if (!result.ok) { setMessage(result.error); return }
      setToken('')
      setSaved(true)
      setMessage(manual ? 'Модель ответила. Подключение сохранено' : 'Подключение сохранено')
      router.refresh()
    } catch { setMessage('Не удалось сохранить настройки. Попробуйте ещё раз') }
    finally { setBusy(false) }
  }
  return <fieldset disabled={busy} className="space-y-4">
    <div className="space-y-2">
      <Label htmlFor="ai-url">URL API</Label>
      <Input id="ai-url" value={url} placeholder="https://example.com/v1" onChange={e => { setUrl(e.target.value); invalidate() }} />
    </div>
    <div className="space-y-2">
      <Label htmlFor="ai-token">Токен</Label>
      <Input id="ai-token" type="password" autoComplete="new-password" value={token}
        placeholder={initial.hasToken || saved ? 'Токен сохранён. Оставьте пустым, чтобы использовать его' : 'Введите токен'}
        onChange={e => { setToken(e.target.value); invalidate() }} />
    </div>
    <Button type="button" variant="outline" disabled={!url.trim()} onClick={loadModels}>Получить модели</Button>
    <label className="flex items-center gap-2">
      <input type="checkbox" checked={manual} onChange={e => { setManual(e.target.checked); setSaved(false); setMessage('') }} />
      Указать модель вручную
    </label>
    {(models.length > 0 || manual) && <div className="space-y-2">
      <Label htmlFor="ai-model">Модель</Label>
      {manual ? <Input id="ai-model" value={model} placeholder="Идентификатор модели из Goose" onChange={e => { setModel(e.target.value); setSaved(false) }} /> : <select id="ai-model" className="w-full rounded-md border bg-background p-2" value={model}
        onChange={e => { setModel(e.target.value); setSaved(false) }}>
        {models.map(id => <option key={id} value={id}>{id}</option>)}
      </select>}
      <Button type="button" disabled={!url.trim() || !model.trim()} onClick={save}>{manual ? 'Проверить и сохранить' : 'Сохранить подключение'}</Button>
    </div>}
    <p role="status">{message}</p>
    {saved && <Link href="/products/import" className="block underline">Перейти к импорту продукта</Link>}
  </fieldset>
}

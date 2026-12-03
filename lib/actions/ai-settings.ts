'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { completionEndpoint, modelEndpoints } from '@/lib/ai/endpoints'
import { getAiSettings, saveAiSettings } from '@/lib/ai/settings'
import { connectionError } from '@/lib/ai/errors'

const input = z.object({ url: z.string().trim().min(1).max(2000), token: z.string().trim().max(8000) })
const modelsSchema = z.object({ data: z.array(z.object({ id: z.string().min(1) })) })

export async function discoverAiModels(value: { url: string; token: string }) {
  const parsed = input.safeParse(value)
  if (!parsed.success) return { ok: false as const, error: 'Проверьте URL и токен' }
  try {
    const saved = getAiSettings()
    // Reuse a stored secret only for the same provider origin.
    const sameOrigin = saved.url && new URL(saved.url).origin === new URL(parsed.data.url).origin
    const token = parsed.data.token || (sameOrigin ? saved.token : '')
    if (!token) return { ok: false as const, error: 'Введите токен для этого сервиса' }
    for (const endpoint of modelEndpoints(parsed.data.url)) {
      const response = await fetch(endpoint, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000),
      })
      if (response.status === 401 || response.status === 403) {
        return { ok: false as const, error: `${new URL(endpoint).pathname}: HTTP ${response.status}. Сервис отклонил токен или доступ к списку моделей. Можно указать модель вручную.` }
      }
      if (response.status === 404 || response.status === 405) continue
      if (!response.ok) return { ok: false as const, error: `Сервис вернул HTTP ${response.status}` }
      const body = await response.text()
      let payload: unknown
      try { payload = JSON.parse(body) } catch { continue }
      const result = modelsSchema.safeParse(payload)
      if (!result.success) continue
      const models = Array.from(new Set(result.data.data.map(model => model.id))).sort()
      if (!models.length) return { ok: false as const, error: 'Сервис вернул пустой список моделей' }
      return { ok: true as const, models, url: completionEndpoint(endpoint) }
    }
    return { ok: false as const, error: 'Список моделей не найден. Проверьте URL API или укажите модель вручную.' }
  } catch (error) {
    return { ok: false as const, error: connectionError(error) }
  }
}

export async function configureAiManually(value: { url: string; token: string; model: string }) {
  const parsed = input.extend({ model: z.string().trim().min(1).max(300) }).safeParse(value)
  if (!parsed.success) return { ok: false as const, error: 'Укажите URL и название модели' }
  try {
    const saved = getAiSettings()
    const url = completionEndpoint(modelEndpoints(parsed.data.url)[0])
    const sameOrigin = saved.url && new URL(saved.url).origin === new URL(url).origin
    const token = parsed.data.token || (sameOrigin ? saved.token : '')
    if (!token) return { ok: false as const, error: 'Введите токен для этого сервиса' }
    const response = await fetch(url, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: parsed.data.model, messages: [{ role: 'user', content: 'Reply with OK.' }], stream: false }),
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(30000),
    })
    if (!response.ok) return { ok: false as const, error: `${new URL(url).pathname}: HTTP ${response.status}. Проверьте URL, токен и идентификатор модели.` }
    const result = z.object({ choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1) }).safeParse(await response.json())
    if (!result.success) return { ok: false as const, error: 'Сервис ответил, но формат отличается от OpenAI Chat Completions' }
    saveAiSettings({ url, token, model: parsed.data.model })
    revalidatePath('/', 'layout')
    return { ok: true as const }
  } catch (error) {
    return { ok: false as const, error: connectionError(error) }
  }
}

export async function configureAi(value: { url: string; token: string; model: string }) {
  const model = z.string().trim().min(1).max(300).safeParse(value.model)
  if (!model.success) return { ok: false as const, error: 'Выберите модель' }
  const discovered = await discoverAiModels(value)
  if (!discovered.ok) return discovered
  if (!discovered.models.includes(model.data)) return { ok: false as const, error: 'Модель отсутствует в списке сервиса' }
  try {
    const saved = getAiSettings()
    const token = value.token.trim() || saved.token
    saveAiSettings({ url: discovered.url, token, model: model.data })
    revalidatePath('/', 'layout')
    return { ok: true as const }
  } catch {
    return { ok: false as const, error: 'Не удалось сохранить настройки на сервере' }
  }
}

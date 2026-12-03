import { z } from 'zod'
import { getAiSettings } from './settings'
import { AiResponseError, parseAiJson } from './json'

const completion = z.object({
  choices: z.array(z.object({
    finish_reason: z.string().nullable().optional(),
    message: z.object({ content: z.string() }),
  })).min(1),
})

export function isAiConfigured() {
  const settings = getAiSettings()
  return Boolean(settings.url && settings.token && settings.model)
}

export async function completeJson(instruction: string, input: object, options?: { importRequest: boolean }): Promise<unknown> {
  const { url: AI_API_URL, token: AI_API_TOKEN, model: AI_MODEL } = getAiSettings()
  if (!AI_API_URL || !AI_API_TOKEN || !AI_MODEL) throw new AiResponseError('Настройте URL, токен и модель в разделе «Подключение ИИ».')

  const response = await fetch(AI_API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${AI_API_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: AI_MODEL,
      messages: [
        { role: 'system', content: instruction },
        { role: 'user', content: JSON.stringify(input) },
      ],
      ...(process.env.AI_JSON_MODE === 'true' ? { response_format: { type: 'json_object' } } : {}),
    }),
    ...(options?.importRequest ? {} : { signal: AbortSignal.timeout(120_000) }),
    cache: 'no-store',
    redirect: 'error',
  })
  if (!response.ok) {
    throw new AiResponseError(`ИИ вернул HTTP ${response.status}. Проверьте доступ модели к Chat Completions и размер контекста.`)
  }

  let payload: unknown
  try { payload = await response.json() } catch {
    throw new AiResponseError('Сервис вернул ответ без JSON. Проверьте адрес Chat Completions.')
  }
  const parsed = completion.safeParse(payload)
  if (!parsed.success) throw new AiResponseError('Ответ сервиса отличается от формата Chat Completions: отсутствует choices[0].message.content.')
  const choice = parsed.data.choices[0]
  if (choice.finish_reason && choice.finish_reason !== 'stop') {
    throw new AiResponseError(choice.finish_reason === 'length'
      ? 'Ответ модели обрезан по лимиту длины. Уменьшите фрагмент или увеличьте лимит ответа у провайдера.'
      : 'Модель не завершила ответ: ' + choice.finish_reason + '.')
  }
  return parseAiJson(choice.message.content)
}

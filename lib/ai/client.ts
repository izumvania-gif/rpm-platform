import { z } from 'zod'
import { getAiSettings } from './settings'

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

export async function completeJson(instruction: string, input: object): Promise<unknown> {
  const { url: AI_API_URL, token: AI_API_TOKEN, model: AI_MODEL } = getAiSettings()
  if (!AI_API_URL || !AI_API_TOKEN || !AI_MODEL) throw new Error('AI configuration is incomplete')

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
    signal: AbortSignal.timeout(20_000),
    cache: 'no-store',
    redirect: 'error',
  })
  if (!response.ok) throw new Error('AI provider returned an error')

  const choice = completion.parse(await response.json()).choices[0]
  if (choice.finish_reason && choice.finish_reason !== 'stop') {
    throw new Error('AI provider returned an incomplete answer')
  }
  return JSON.parse(choice.message.content) as unknown
}

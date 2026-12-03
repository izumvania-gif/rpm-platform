export class AiResponseError extends Error {}

export function parseAiJson(content: string): unknown {
  const cleaned = content.trim().replace(/^\uFEFF/, '')
  const fenced = cleaned.match(/^```(?:json)?\s*\n?([\s\S]*?)\n?```$/i)
  try {
    return JSON.parse(fenced ? fenced[1].trim() : cleaned) as unknown
  } catch {
    throw new AiResponseError('Модель вернула текст вместо корректного JSON. Повторите запрос или выберите другую модель.')
  }
}

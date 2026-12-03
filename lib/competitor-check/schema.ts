import { z } from 'zod'

export const officialDomain = z.string().trim().toLowerCase().max(253)
  .regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/)

export function sourceMatchesDomain(url: string, domain: string) {
  try {
    const source = new URL(url)
    return source.protocol === 'https:' && !source.username && !source.password && !source.port &&
      (source.hostname === domain || source.hostname.endsWith('.' + domain))
  } catch {
    return false
  }
}

export const checkRequest = z.object({
  name: z.string().trim().min(1).max(120),
  assertion: z.string().trim().min(5).max(220),
  domain: officialDomain.optional(),
})

const evidenceSource = z.object({
  stance: z.enum(['supported', 'contradicted']).optional(),
  quote: z.string().trim().min(20).max(450),
  title: z.string().trim().min(1).max(200),
  url: z.string().url().max(1500),
}).refine(value => {
  try {
    const url = new URL(value.url)
    return sourceMatchesDomain(value.url, url.hostname)
  } catch { return false }
}, { path: ['url'] })

export const webEvidence = checkRequest.extend({
  verdict: z.enum(['supported', 'contradicted', 'mixed']),
  finding: z.string().trim().min(1).max(450),
  quote: z.string().trim().min(20).max(450),
  title: z.string().trim().min(1).max(200),
  url: z.string().url().max(1500),
  sources: z.array(evidenceSource).min(1).max(4).optional(),
  checkedAt: z.string().datetime(),
}).refine(value => {
  const primary = evidenceSource.safeParse(value)
  if (!primary.success) return false
  if (!value.sources) return value.verdict !== 'mixed' && Boolean(value.domain && sourceMatchesDomain(value.url, value.domain))
  const [first] = value.sources
  if (first.url !== value.url || first.quote !== value.quote || value.sources.some(source => !source.stance)) return false
  const sides = new Set(value.sources.map(source => source.stance))
  return value.verdict === (sides.size > 1 ? 'mixed' : first.stance)
}, { path: ['url'] })

export type WebEvidence = z.infer<typeof webEvidence>

export const verdictLabels = {
  supported: 'Найдено подтверждение',
  contradicted: 'Найдено опровержение',
  mixed: 'Источники расходятся',
} as const

export function evidenceNote(value: WebEvidence) {
  return [
    value.assertion,
    verdictLabels[value.verdict] + ' · ' + value.checkedAt.slice(0, 10),
    value.finding,
    ...(value.sources ?? [{ ...value, stance: undefined }]).map(source => [
      source.stance ? verdictLabels[source.stance] + ' · ' + source.title : source.title,
      source.url,
      '«' + source.quote + '»',
    ].join('\n')),
  ].join('\n')
}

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
  domain: officialDomain,
})

export const webEvidence = checkRequest.extend({
  verdict: z.enum(['supported', 'contradicted']),
  finding: z.string().trim().min(1).max(450),
  quote: z.string().trim().min(20).max(450),
  title: z.string().trim().min(1).max(200),
  url: z.string().url().max(1500),
  checkedAt: z.string().datetime(),
}).refine(value => sourceMatchesDomain(value.url, value.domain), { path: ['url'] })

export type WebEvidence = z.infer<typeof webEvidence>

export const verdictLabels = {
  supported: 'Источник подтверждает',
  contradicted: 'Источник противоречит утверждению',
} as const

export function evidenceNote(value: WebEvidence) {
  return [
    value.assertion,
    verdictLabels[value.verdict] + ' · ' + value.checkedAt.slice(0, 10),
    value.finding,
    value.title,
    '«' + value.quote + '»',
  ].join('\n')
}

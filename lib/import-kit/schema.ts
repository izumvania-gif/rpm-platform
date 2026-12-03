import { z } from 'zod'
import { webEvidence } from '@/lib/competitor-check/schema'

export const kinds = ['segment', 'buyer', 'job', 'feature', 'roadmap', 'claim', 'competitor', 'alternative', 'material'] as const
export const labels = {
  segment: 'Сегмент', buyer: 'Покупатель', job: 'Задача клиента', feature: 'Фича',
  roadmap: 'Роадмап', claim: 'Обещание', competitor: 'Конкурент',
  alternative: 'Альтернатива', material: 'Материал для продаж',
}
export const section = z.object({ title: z.string().min(1).max(300), text: z.string().min(1).max(16000) })
export const item = z.object({
  kind: z.enum(kinds),
  webEvidence: webEvidence.optional(),
  origin: z.enum(['explicit', 'inferred']).optional(),
  claimBasis: z.enum(['document', 'test', 'pilot', 'unknown']).optional(),
  name: z.string().trim().min(1).max(300),
  description: z.string().max(1200),
  source: z.string().min(1).max(300),
  quote: z.string().trim().min(1).max(600),
  links: z.array(z.string().trim().min(1).max(300)).max(12),
})
export type ImportItem = z.infer<typeof item>
export const hypothesisProposal = z.object({
  job: z.string().trim().min(1).max(300),
  statement: z.string().trim().min(1).max(600),
  criterion: z.string().trim().min(1).max(600),
})
export type HypothesisProposal = z.infer<typeof hypothesisProposal>
export const draft = z.object({
  key: z.string().regex(/^[a-f0-9]{64}$/),
  name: z.string().trim().min(1).max(200),
  description: z.string().max(2000),
  filename: z.string().min(1).max(255),
  items: z.array(item).max(250),
  hypotheses: z.array(hypothesisProposal).max(100).optional(),
})
export type ImportDraft = z.infer<typeof draft>

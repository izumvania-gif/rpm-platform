import { z } from 'zod'
import { draft, type ImportItem } from './schema'

export const discoveryKinds: ImportItem['kind'][] = ['segment', 'buyer', 'job']
export const stages = [
  'product', 'segments', 'jobs', 'hypotheses', 'features', 'claims', 'roadmap', 'competitors', 'materials', 'links', 'review',
] as const
export const progressSchema = z.object({
  data: draft.extend({ name: z.string().max(200) }),
  stage: z.enum(stages),
  phase: z.enum(['discovery', 'positioning']),
  selected: z.array(z.number().int().nonnegative()).min(1).max(5000),
  todo: z.array(z.tuple([z.number().int().nonnegative(), z.number().int().positive()])),
  done: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
})
export type ImportProgress = z.infer<typeof progressSchema>
export const normalizeName = (name: string) => name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('ru')

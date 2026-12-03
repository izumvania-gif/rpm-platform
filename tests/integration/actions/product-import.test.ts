import { beforeEach, expect, it, vi } from 'vitest'
import { analyzeKit, finishKitImport, saveKit } from '@/lib/actions/product-import'
import { readImportCheckpoint, writeImportCheckpoint } from '@/lib/actions/import-checkpoints'
import type { ImportProgress } from '@/lib/import-kit/progress'
import { completeJson } from '@/lib/ai/client'
import { prisma } from '@/lib/prisma'
import { ensureTestUser } from '../helpers'
import type { ImportDraft, ImportItem } from '@/lib/import-kit/schema'

vi.mock('@/lib/ai/client', () => ({ completeJson: vi.fn(), isAiConfigured: () => true }))
beforeEach(ensureTestUser)

function record(kind: ImportItem['kind'], name: string, links: string[] = []): ImportItem {
  return { kind, name, description: name, source: 'Тестовый раздел', quote: name, links }
}

it('returns only records with excerpts from the supplied section', async () => {
  vi.mocked(completeJson).mockResolvedValue({
    productName: 'Демо', productDescription: '',
    items: [record('feature', 'Каталог'), record('feature', 'Несуществующая фича')],
  })
  const result = await analyzeKit([{ title: 'Тестовый раздел', text: 'Каталог' }], [])
  expect(result).toMatchObject({ ok: true, skipped: 1, items: [record('feature','Каталог')] })
})

it('persists reviewed links and source excerpts once without manufacturing research evidence', async () => {
  const draft: ImportDraft = {
    key: 'a'.repeat(64), filename: 'example.doc', name: 'Пилот', description: '',
    items: [record('segment','Команды'), record('job','Учёт',['Команды']),
      record('feature','Каталог',['Учёт']), record('roadmap','Экспорт',['Каталог']),
      record('claim','Единый список',['Каталог'])],
  }
  const first = await saveKit(draft)
  expect(first.ok).toBe(true)
  if (!first.ok) throw Error(first.error)
  expect(await saveKit(draft)).toEqual(first)
  const where = { productId: first.id }
  expect(await prisma.feature.findMany({ where, include: { jtbds: true, rtbs: true } })).toMatchObject([
    { availability: 'UNVERIFIED', jtbds: [{ title: 'Учёт', confirmed: false }], rtbs: [{ statement: 'Единый список' }] },
  ])
  expect(await prisma.roadmapItem.count({ where: { ...where, feature: { name: 'Каталог' } } })).toBe(1)
  expect(await prisma.insight.count({ where })).toBe(0)
  expect(await prisma.productResource.findFirst({ where })).toMatchObject({ title: 'example.doc' })
})

it('filters extraction candidates to the current pass', async () => {
  vi.mocked(completeJson).mockResolvedValue({
    productName: 'Демо', productDescription: '',
    items: [record('job', 'Учёт'), record('claim', 'Каталог')],
  })
  const sections = [{ title: 'Тестовый раздел', text: 'Учёт, Каталог' }]
  expect(await analyzeKit(sections, [], 'discovery')).toMatchObject({
    ok: true, skipped: 0, items: [record('job', 'Учёт')],
  })
  expect(await analyzeKit(sections, ['Учёт'], 'positioning')).toMatchObject({
    ok: true, skipped: 0, items: [record('claim', 'Каталог')],
  })
})

it('rejects stale drafts and saves hypotheses as drafts linked to reviewed jobs', async () => {
  const key = 'b'.repeat(64)
  const progress: ImportProgress = {
    stage: 'review', phase: 'positioning', selected: [0], todo: [], done: 1, skipped: 0,
    data: {
      key, filename: 'review.doc', name: 'Пилот проверки', description: '',
      items: [record('job', 'Учёт')],
      hypotheses: [{ job: 'Учёт', statement: 'Каталог сократит поиск', criterion: 'Замерить время на пилоте' }],
    },
  }
  expect(await writeImportCheckpoint(progress, 0)).toEqual({ ok: true, revision: 1 })
  expect(await readImportCheckpoint(key)).toMatchObject({ revision: 1, progress })
  expect(await writeImportCheckpoint(progress, 1)).toEqual({ ok: true, revision: 2 })
  expect(await writeImportCheckpoint(progress, 1)).toMatchObject({ ok: false })
  expect(await finishKitImport(key, 1)).toMatchObject({ ok: false })
  const saved = await finishKitImport(key, 2)
  if (!saved.ok) throw Error(saved.error)
  expect(await readImportCheckpoint(key)).toBeNull()
  expect(await prisma.hypothesis.findMany({ where: { productId: saved.id }, include: { jtbd: true } })).toMatchObject([{
    statement: 'Каталог сократит поиск', status: 'DRAFT', validationCriterion: 'Замерить время на пилоте',
    jtbd: { title: 'Учёт' },
  }])
})

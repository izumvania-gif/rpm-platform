import { expect, it } from 'vitest'
import { graphForJob, missingGraphLinks, suggestedJobEdges } from '@/lib/import-kit/graph'
import type { ImportItem } from '@/lib/import-kit/schema'

const row = (kind: ImportItem['kind'], name: string, links: string[] = []): ImportItem => ({
  kind, name, links, source: 'Заголовок', quote: name, description: '',
})

it('follows the same typed paths as the import transaction and detects missing anchors', () => {
  const items = [
    row('segment', 'Банки'), row('job', 'Обновление', [' БАНКИ ']), row('job', 'Другой сценарий'),
    row('feature', 'Агент', ['обновление']), row('claim', 'Автопродление', ['агент']),
    row('claim', 'Без фичи', ['Банки']),
  ]
  const graph = graphForJob(items, items[1])
  expect(graph.segments).toEqual([items[0]])
  expect(graph.features).toEqual([items[3]])
  expect(graph.claims).toEqual([items[4]])
  expect(missingGraphLinks(items).map(node => node.index)).toEqual([2, 5])
  expect(graphForJob(items, items[2]).claims).toEqual([])
})

it('accepts proposals only along the selected job paths, even when received out of order', () => {
  const items = [
    row('segment', 'Банки'), row('job', 'Обновление'), row('job', 'Другая джоба'),
    row('feature', 'Агент'), row('claim', 'Автопродление'), row('feature', 'Другая фича', ['Другая джоба']),
  ]
  expect(suggestedJobEdges(items, 1, [
    { from: 4, to: 5 }, { from: 2, to: 0 }, { from: 4, to: 3 }, { from: 3, to: 1 },
    { from: 3, to: 1 }, { from: 1, to: 4 }, { from: 1, to: 0 },
  ])).toEqual([{ from: 1, to: 0 }, { from: 3, to: 1 }, { from: 4, to: 3 }])
})

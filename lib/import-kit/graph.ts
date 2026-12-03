import { normalizeName } from './progress'
import type { ImportItem } from './schema'

export const graphTargets = { job: 'segment', feature: 'job', claim: 'feature' } as const
export type GraphKind = keyof typeof graphTargets
export type KitEdge = { from: number; to: number }

export function linkKey(kind: ImportItem['kind'], name: string) {
  return kind + ':' + normalizeName(name)
}

export function linkKeys(row: ImportItem, target: ImportItem['kind']) {
  return new Set(row.links.map(name => linkKey(target, name)))
}

export function matchesLink(row: ImportItem, target: ImportItem) {
  return linkKeys(row, target.kind).has(linkKey(target.kind, target.name))
}

export function graphNodes(items: ImportItem[]) {
  return items.map((item, index) => ({ item, index }))
}

export function graphForJob(items: ImportItem[], job: ImportItem) {
  const segments = items.filter(row => row.kind === 'segment' && matchesLink(job, row))
  const features = items.filter(row => row.kind === 'feature' && matchesLink(row, job))
  const claims = items.filter(row => row.kind === 'claim' && features.some(feature => matchesLink(row, feature)))
  return { segments, features, claims }
}

export function missingGraphLinks(items: ImportItem[]) {
  return graphNodes(items).filter(({ item }) => {
    const targetKind = graphTargets[item.kind as GraphKind]
    return targetKind && !items.some(candidate => candidate.kind === targetKind && matchesLink(item, candidate))
  })
}

export function suggestedJobEdges(items: ImportItem[], jobIndex: number, edges: KitEdge[]) {
  const job = items[jobIndex]
  if (!job || job.kind !== 'job') return []
  const counts = items.map(row => row.links.length)
  const seen = new Set<string>()
  const connectedFeatures = new Set(
    graphNodes(items).filter(({ item }) => item.kind === 'feature' && matchesLink(item, job)).map(node => node.index)
  )
  const accepted: KitEdge[] = []
  // Apply feature-to-job proposals before allowing any promise to use that path.
  for (const kind of ['job', 'feature', 'claim'] as const) {
    for (const edge of edges) {
      const row = items[edge.from]
      const target = items[edge.to]
      if (!row || !target || row.kind !== kind || target.kind !== graphTargets[kind]) continue
      if (kind === 'job' && edge.from !== jobIndex) continue
      if (kind === 'feature' && edge.to !== jobIndex) continue
      if (kind === 'claim' && !connectedFeatures.has(edge.to)) continue
      const key = edge.from + ':' + normalizeName(target.name)
      if (counts[edge.from] >= 12 || seen.has(key) || matchesLink(row, target)) continue
      seen.add(key)
      counts[edge.from]++
      accepted.push(edge)
      if (kind === 'feature') connectedFeatures.add(edge.from)
    }
  }
  return accepted
}

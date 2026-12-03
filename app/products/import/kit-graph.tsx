'use client'

import { useState } from 'react'
import { suggestImportLinks } from '@/lib/actions/product-import'
import { Button } from '@/components/ui/button'
import {
  graphForJob, graphNodes, graphTargets, matchesLink, missingGraphLinks, suggestedJobEdges, type GraphKind, type KitEdge,
} from '@/lib/import-kit/graph'
import { normalizeName } from '@/lib/import-kit/progress'
import { labels, type HypothesisProposal, type ImportItem } from '@/lib/import-kit/schema'

const targetLabels = { job: 'Сегменты', feature: 'Джобы', claim: 'Фичи' }
const selectClass = 'mt-1 block w-full rounded-md border bg-background px-2 py-2 text-sm'

function Quote({ item }: { item: ImportItem }) {
  return <details className="min-w-0">
    <summary className="cursor-pointer break-words">{item.name}</summary>
    <p className="mt-1 text-xs text-muted-foreground">{item.source}</p>
    <blockquote className="border-l pl-2 text-sm">«{item.quote}»</blockquote>
  </details>
}

export function KitGraph({
  items, hypotheses, enabled, onLinks, onHypotheses,
}: {
  items: ImportItem[]
  hypotheses: HypothesisProposal[]
  enabled: boolean
  onLinks: (items: ImportItem[]) => void
  onHypotheses: (hypotheses: HypothesisProposal[]) => void
}) {
  const nodes = graphNodes(items)
  const jobs = nodes.filter(({ item }) => item.kind === 'job')
  const [selected, setSelected] = useState(jobs[0]?.index ?? -1)
  const [editIndex, setEditIndex] = useState(-1)
  const [pending, setPending] = useState(false)
  const [suggestions, setSuggestions] = useState<KitEdge[]>([])
  const [message, setMessage] = useState('')
  const job = items[selected]
  const graph = job ? graphForJob(items, job) : null
  const jobHypotheses = job ? hypotheses.map((row, index) => ({ row, index }))
    .filter(({ row }) => normalizeName(row.job) === normalizeName(job.name)) : []
  const missing = missingGraphLinks(items)
  const edited = items[editIndex]
  const targetKind = edited && graphTargets[edited.kind as GraphKind]
  const options = targetKind ? nodes.filter(({ item }) => item.kind === targetKind) : []
  const tracked = nodes.filter(({ item }) => item.kind in graphTargets)

  function setLink(target: ImportItem, checked: boolean) {
    if (!edited) return
    const links = edited.links.filter(link => normalizeName(link) !== normalizeName(target.name))
    if (checked) links.push(target.name)
    onLinks(items.map((row, i) => i === editIndex ? { ...row, links } : row))
    setSuggestions([])
  }

  async function suggest() {
    setPending(true)
    setSuggestions([])
    setMessage('ИИ сопоставляет цитаты…')
    try {
      const result = await suggestImportLinks(items, selected)
      if (!result.ok) throw Error(result.error)
      setSuggestions(result.edges)
      setMessage(result.edges.length ? '' : 'Подходящих новых связей не найдено.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось предложить связи.')
    } finally { setPending(false) }
  }

  function apply() {
    const edges = suggestedJobEdges(items, selected, suggestions)
    onLinks(items.map((row, i) => ({
      ...row, links: [...row.links, ...edges.filter(edge => edge.from === i).map(edge => items[edge.to].name)],
    })))
    setSuggestions([])
    setMessage('Связи добавлены в черновик.')
  }

  return <div className="space-y-5">
    {jobs.length > 0 ? <>
      <label className="block text-sm font-medium">Джоба на графе
        <select className={selectClass} value={selected} disabled={pending} onChange={event => {
          setSelected(Number(event.target.value))
          setSuggestions([])
          setMessage('')
        }}>
          {jobs.map(({ index, item }) => <option key={index} value={index}>{item.name}</option>)}
        </select>
      </label>
      {graph && <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
        <p className="text-xs font-medium text-muted-foreground">Сегменты</p>
        {graph.segments.length ? <ul className="flex flex-wrap gap-2">
          {graph.segments.map(item => <li className="min-w-0 rounded border bg-background px-2 py-1 text-sm" key={item.name}><Quote item={item} /></li>)}
        </ul> : <p className="text-sm text-muted-foreground">Нет связи с сегментом</p>}
        {graph.segments.length > 0 && <div aria-hidden className="ml-4 h-3 border-l-2 border-border" />}
        <div className="rounded border-l-4 border-primary bg-background p-3">
          <p className="text-xs font-medium text-muted-foreground">Джоба</p>
          <Quote item={job} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <section className="space-y-2 border-l-2 border-border pl-3">
            <h3 className="text-sm font-semibold">Гипотезы</h3>
            {jobHypotheses.length ? <ul className="space-y-2">
              {jobHypotheses.map(({ row, index }) => <li key={index} className="rounded border bg-background p-2 text-sm">
                <details><summary className="cursor-pointer">{row.statement}</summary>
                  <p className="mt-1 text-xs text-muted-foreground">Критерий · {row.criterion}</p>
                  {jobs.length > 1 && <label className="mt-2 block text-xs">Связанная джоба
                    <select className={selectClass} value={row.job} disabled={pending} onChange={event => {
                      const name = event.target.value
                      onHypotheses(hypotheses.map((proposal, i) => i === index ? { ...proposal, job: name } : proposal))
                    }}>
                      {jobs.map(({ index, item }) => <option key={index} value={item.name}>{item.name}</option>)}
                    </select>
                  </label>}
                </details>
              </li>)}
            </ul> : <p className="text-sm text-muted-foreground">Пока нет</p>}
          </section>
          <section className="space-y-2 border-l-2 border-border pl-3">
            <h3 className="text-sm font-semibold">Обещания</h3>
            {graph.claims.length ? <ul className="space-y-2">
              {graph.claims.map(item => <li key={item.name} className="rounded border bg-background p-2 text-sm">
                <Quote item={item} />
                <details className="mt-1 text-xs text-muted-foreground">
                  <summary className="cursor-pointer">На каких фичах основано</summary>
                  <ul className="mt-1 space-y-1">
                    {graph.features.filter(feature => matchesLink(item, feature)).map(feature =>
                      <li key={feature.name}><Quote item={feature} /></li>)}
                  </ul>
                </details>
              </li>)}
            </ul> : <p className="text-sm text-muted-foreground">Пока нет связанных обещаний</p>}
          </section>
        </div>
      </div>}
      <Button type="button" variant="outline" disabled={!enabled || pending || !job}
        onClick={suggest}>Предложить связи для джобы</Button>
      <p role="status" className="text-sm text-muted-foreground">{message}</p>
      {suggestions.length > 0 && <div className="space-y-2 rounded-md border p-3">
        <h3 className="text-sm font-semibold">Предложения ИИ</h3>
        <ul className="list-inside list-disc space-y-1 text-sm">
          {suggestions.map(({ from, to }) => <li key={from + ':' + to}>{items[from].name} → {items[to].name}</li>)}
        </ul>
        <Button type="button" size="sm" onClick={apply}>Добавить связи</Button>
      </div>}
    </> : <p className="text-sm text-muted-foreground">В черновике нет джоб для графа.</p>}
    {missing.length > 0 && <details className="rounded-md border p-3">
      <summary className="cursor-pointer text-sm font-medium">Нужно связать · {missing.length}</summary>
      <ul className="mt-2 max-h-52 space-y-1 overflow-y-auto">
        {missing.map(({ item, index }) => <li key={index}>
          <button type="button" className="text-left text-sm underline" disabled={pending}
            onClick={() => setEditIndex(index)}>{labels[item.kind]} · {item.name}</button>
        </li>)}
      </ul>
    </details>}
    {tracked.length > 0 && <section className="space-y-2">
      <label className="block text-sm font-medium">Редактировать связи записи
        <select className={selectClass} value={editIndex} disabled={pending}
          onChange={event => setEditIndex(Number(event.target.value))}>
          <option value={-1}>Выбрать запись</option>
          {tracked.map(({ item, index }) => <option key={index} value={index}>{labels[item.kind]} · {item.name}</option>)}
        </select>
      </label>
      {edited && targetKind && <fieldset className="max-h-60 space-y-1 overflow-y-auto rounded-md border p-3" disabled={pending}>
        <legend className="px-1 text-sm">{targetLabels[edited.kind as GraphKind]}</legend>
        {options.length ? options.map(({ item, index }) => {
          const linked = matchesLink(edited, item)
          return <label key={index} className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={linked}
              disabled={!linked && edited.links.length >= 12} onChange={event => setLink(item, event.target.checked)} />
            <span>{item.name}</span>
          </label>
        }) : <p className="text-sm text-muted-foreground">Нет записей этого типа.</p>}
      </fieldset>}
    </section>}
  </div>
}

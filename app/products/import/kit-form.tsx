'use client'

import Link from 'next/link'
import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { analyzeKit, findImportedProduct, finishKitImport, suggestKitHypotheses } from '@/lib/actions/product-import'
import { readImportCheckpoint, writeImportCheckpoint } from '@/lib/actions/import-checkpoints'
import { labels, type ImportItem } from '@/lib/import-kit/schema'
import { normalizeName, stages, type ImportProgress } from '@/lib/import-kit/progress'
import { planKit, splitFirst, type Section } from '@/lib/import-kit/queue'
import { salesKitSections } from '@/lib/import-kit/text'
import { CompetitorWebCheck } from '@/components/shared/competitor-web-check'
import type { WebEvidence } from '@/lib/competitor-check/schema'
import { KitGraph } from './kit-graph'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

type Stage = ImportProgress['stage']
type Source = { filename: string; key: string; sections: Section[] }
type SavedDraft = { key: string; filename: string; updatedAt: string }
type Checkpoint = { progress: ImportProgress; revision: number }

const steps: Record<Stage, { title: string; kinds: ImportItem['kind'][] }> = {
  product: { title: 'Карточка продукта', kinds: [] },
  segments: { title: 'Сегменты и покупатели', kinds: ['segment', 'buyer'] },
  jobs: { title: 'Джобы', kinds: ['job'] },
  hypotheses: { title: 'Гипотезы', kinds: [] },
  features: { title: 'Функциональность', kinds: ['feature'] },
  claims: { title: 'Обещания', kinds: ['claim'] },
  roadmap: { title: 'Планы развития', kinds: ['roadmap'] },
  competitors: { title: 'Конкуренты и альтернативы', kinds: ['competitor', 'alternative'] },
  materials: { title: 'Материалы для продаж', kinds: ['material'] },
  links: { title: 'Проверить связи', kinds: [] },
  review: { title: 'Проверка и сохранение', kinds: [] },
}

const basis = {
  document: 'Проверить по документации',
  test: 'Сверить результат теста',
  pilot: 'Сверить результат пилота',
  unknown: 'Требует проверки',
}

function selectedPlan(source: Source, indexes: number[]) {
  return planKit(indexes.map(index => source.sections[index]).filter(Boolean))
}

export function KitForm({ enabled, savedDrafts, webCheckEnabled }: { enabled: boolean; savedDrafts: SavedDraft[]; webCheckEnabled: boolean }) {
  const router = useRouter()
  const [undo, setUndo] = useState<{ data: ImportProgress['data']; name: string } | null>(null)
  const [source, setSource] = useState<Source | null>(null)
  const [existing, setExisting] = useState<{ id: string; name: string } | null>(null)
  const [selected, setSelected] = useState<number[]>([])
  const [checkpoint, setCheckpoint] = useState<Checkpoint | null>(null)
  const [busy, setBusy] = useState(false)
  const [running, setRunning] = useState(false)
  const [message, setMessage] = useState('')
  const pause = useRef(false)
  const progress = checkpoint?.progress
  const draft = progress?.data

  async function persist(value: ImportProgress, revision: number): Promise<Checkpoint> {
    const result = await writeImportCheckpoint(value, revision)
    if (!result.ok) throw Error(result.error)
    const next = { progress: value, revision: result.revision }
    setCheckpoint(next)
    return next
  }

  async function resume(key: string) {
    await run(async () => {
      const row = await readImportCheckpoint(key)
      if (!row) throw Error('Черновик уже завершён или недоступен.')
      setCheckpoint(row)
      setExisting(null)
      setSource(null)
      setMessage('Черновик открыт.')
    })
  }

  async function open(file?: File) {
    if (!file) return
    await run(async () => {
      if (file.size > 5_000_000) throw Error('Максимальный размер файла — 5 МБ.')
      const bytes = await file.arrayBuffer()
      const sections = salesKitSections(new TextDecoder().decode(bytes))
      if (!sections.length) throw Error('В файле нет читаемых разделов.')
      const digest = await crypto.subtle.digest('SHA-256', bytes)
      const key = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
      if (draft && draft.key !== key) throw Error('Для этого черновика выберите исходный файл: ' + draft.filename)
      const [row, product] = await Promise.all([
        checkpoint ?? readImportCheckpoint(key),
        findImportedProduct(key),
      ])
      setExisting(product)
      setCheckpoint(row)
      setSelected(row?.progress.selected ?? sections.map((_, index) => index))
      setSource({ filename: file.name, key, sections })
      setMessage(row ? 'Черновик открыт.' : '')
    })
  }

  async function run(work: () => Promise<void>) {
    setBusy(true)
    try { await work() }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Действие прервано. Повторите попытку.') }
    finally { setBusy(false) }
  }

  async function parseQueue(start: Checkpoint) {
    if (!source) return
    pause.current = false
    setRunning(true)
    let current = start
    try {
      const { parts } = selectedPlan(source, start.progress.selected)
      while (current.progress.todo.length) {
        const value = current.progress
        const [from, to] = value.todo[0]
        if (to > parts.length || to <= from) throw Error('Исходные разделы для этого черновика изменились.')
        const part = parts.slice(from, to)
        const label = `Фрагмент ${value.done + 1} из ${value.done + value.todo.length} · ${part[0].title}`
        setMessage(label + '. Ожидаем ответ ИИ…')
        const discovery = value.phase === 'discovery'
        const names = value.data.items.filter(row => discovery || row.kind !== 'buyer').map(row => row.name)
        const result = await analyzeKit(part, names, value.phase)
        if (!result.ok) throw Error(label + ': ' + result.error)
        const keyOf = (row: ImportItem) => row.kind + ':' + normalizeName(row.name)
        const items = new Map(value.data.items.map(row => [keyOf(row), row] as const))
        for (const row of result.items) {
          const key = keyOf(row)
          const prior = items.get(key)
          items.set(key, prior ? {
            ...prior, links: Array.from(new Set([...prior.links, ...row.links])).slice(0, 12),
          } : row)
        }
        if (items.size > 250) throw Error('Найдено больше 250 записей. Сократите исходный документ.')
        current = await persist({
          ...value, todo: value.todo.slice(1), done: value.done + 1, skipped: value.skipped + result.skipped,
          data: { ...value.data, name: discovery ? value.data.name || result.name : value.data.name,
            description: discovery ? value.data.description || result.description : value.data.description,
            items: Array.from(items.values()) },
        }, current.revision)
        if (pause.current && current.progress.todo.length) {
          setMessage('Разбор на паузе. Прогресс сохранён.')
          return
        }
      }
      setMessage(current.progress.skipped ? 'Без дословной цитаты исключено предложений: ' + current.progress.skipped : '')
    } finally { setRunning(false) }
  }

  function begin() {
    if (!source || !selected.length) return
    const indexes = [...selected].sort((a, b) => a - b)
    void run(async () => {
      const start = await persist({
        phase: 'discovery', stage: 'product', todo: selectedPlan(source, indexes).spans,
        selected: indexes, done: 0, skipped: 0,
        data: { key: source.key, filename: source.filename, name: '', description: '', items: [], hypotheses: [] },
      }, 0)
      await parseQueue(start)
    })
  }

  function move(stage: Stage) {
    if (!checkpoint || !progress) return
    setUndo(null)
    void run(async () => {
      if (stage === 'features' && progress.phase === 'discovery') {
        if (!source) throw Error('Выберите исходный файл, чтобы продолжить разбор.')
        const next = await persist({ ...progress, stage, phase: 'positioning', done: 0,
          todo: selectedPlan(source, progress.selected).spans,
        }, checkpoint.revision)
        await parseQueue(next)
      } else {
        await persist({ ...progress, stage }, checkpoint.revision)
        setMessage('')
      }
    })
  }

  function revise(update: Partial<ImportProgress['data']>) {
    setUndo(null)
    if (checkpoint && progress) setCheckpoint({ ...checkpoint, progress: { ...progress, data: { ...progress.data, ...update } } })
  }

  function changeItem(index: number, patch: Partial<ImportItem> | null) {
    if (!draft) return
    const prior = draft.items[index]
    const name = patch?.name ?? prior.name
    const keepLinks = patch && (!patch.kind || patch.kind === prior.kind)
    const targets: Partial<Record<ImportItem['kind'], ImportItem['kind'][]>> = {
      segment: ['job'], job: ['feature', 'roadmap'], feature: ['claim', 'roadmap'],
    }
    const items = draft.items.flatMap((row, i) => {
      if (i === index) return patch ? [{
        ...row, ...patch, webEvidence: name !== row.name || !keepLinks ? undefined : row.webEvidence,
      }] : []
      if (!targets[prior.kind]?.includes(row.kind)) return [row]
      return [{ ...row, links: row.links.flatMap(link => normalizeName(link) === normalizeName(prior.name)
        ? keepLinks ? [name] : [] : [link]) }]
    })
    revise({ items, hypotheses: (draft.hypotheses ?? []).flatMap(row => {
      if (prior.kind !== 'job' || normalizeName(prior.name) !== normalizeName(row.job)) return [row]
      return keepLinks ? [{ ...row, job: name }] : []
    }) })
    if (!patch) setUndo({ data: draft, name: prior.name })
  }

  async function acceptWebEvidence(index: number, evidence: WebEvidence) {
    if (!checkpoint || !progress || draft?.items[index]?.name.trim() !== evidence.name) {
      throw Error('Запись изменилась. Повторите проверку.')
    }
    setBusy(true)
    try {
      await persist({
        ...progress,
        data: { ...progress.data, items: progress.data.items.map((row, i) => i === index ? { ...row, webEvidence: evidence } : row) },
      }, checkpoint.revision)
    } finally { setBusy(false) }
  }

  function suggest(job: ImportItem) {
    if (!checkpoint || !progress) return
    void run(async () => {
      const result = await suggestKitHypotheses(job)
      if (!result.ok) throw Error(result.error)
      const hypotheses = [...(progress.data.hypotheses ?? [])]
      for (const proposal of result.proposals) {
        if (!hypotheses.some(row => row.job === proposal.job && normalizeName(row.statement) === normalizeName(proposal.statement))) {
          hypotheses.push(proposal)
        }
      }
      await persist({ ...progress, data: { ...progress.data, hypotheses } }, checkpoint.revision)
      setMessage(result.proposals.length ? 'Предложения сохранены в черновике.' : 'Модель не предложила гипотез для этой джобы.')
    })
  }

  function save() {
    if (!checkpoint || !progress) return
    void run(async () => {
      const updated = await persist(progress, checkpoint.revision)
      const result = await finishKitImport(progress.data.key, updated.revision)
      if (!result.ok) throw Error(result.error)
      router.push('/products/' + result.id)
      router.refresh()
    })
  }

  const step = progress ? stages.indexOf(progress.stage) : 0
  const jobs = draft?.items.filter(row => row.kind === 'job') ?? []
  const pending = Boolean(progress?.todo.length)
  const attachFile = !source && (pending || progress?.phase === 'discovery')
  return <div className="space-y-5">
    {!checkpoint && savedDrafts.length > 0 && <section className="space-y-2">
      <h2 className="font-semibold">Черновики импорта</h2>
      {savedDrafts.map(row => <div key={row.key}>
        <Button type="button" variant="outline" disabled={busy} onClick={() => resume(row.key)}>
          Открыть {row.filename}
        </Button>
        <span className="ml-2 text-sm text-muted-foreground"><time dateTime={row.updatedAt}>{row.updatedAt.slice(0, 10)}</time></span>
      </div>)}
    </section>}
    {(!checkpoint || attachFile) && <label className="block">
      {checkpoint ? 'Исходный файл · ' + draft?.filename : 'Сейл-кит (.doc из Confluence или HTML)'}
      <Input type="file" accept=".doc,.html,.htm,.mht,.mhtml" disabled={busy} onChange={event => open(event.target.files?.[0])} />
    </label>}
    {existing && <p>Файл уже импортирован. <Link className="underline" href={'/products/' + existing.id}>Открыть {existing.name}</Link></p>}
    {source && !checkpoint && !existing && <details>
      <summary>Извлечённый текст · разделов: {source.sections.length}</summary>
      <div className="mt-2 space-y-2">
        {source.sections.map((section, index) => <div key={index} className="flex items-start gap-2">
          <input type="checkbox" className="mt-1" aria-label={'Включить ' + section.title} disabled={busy}
            checked={selected.includes(index)} onChange={event => setSelected(event.target.checked
              ? [...selected, index] : selected.filter(value => value !== index))} />
          <details><summary>{section.title}</summary><pre className="whitespace-pre-wrap">{section.text}</pre></details>
        </div>)}
      </div>
    </details>}
    {!enabled && <p>Для разбора настройте подключение ИИ.</p>}
    {source && !checkpoint && !existing && <Button disabled={busy || !enabled || !selected.length} onClick={begin}>Разобрать сегменты и джобы</Button>}
    {checkpoint && progress && pending && <div className="space-y-2">
      <p>Готово: {progress.done} · осталось: {progress.todo.length}</p>
      {!busy && source && <div className="flex flex-wrap gap-2">
        <Button disabled={!enabled} onClick={() => run(() => parseQueue(checkpoint))}>Продолжить разбор</Button>
        {progress.todo[0][1] - progress.todo[0][0] > 1 && <Button variant="outline" disabled={!enabled}
          onClick={() => run(async () => parseQueue(await persist({ ...progress, todo: splitFirst(progress.todo) }, checkpoint.revision)))}>
          Разделить текущий фрагмент
        </Button>}
      </div>}
      {running && <Button variant="outline" onClick={() => { pause.current = true; setMessage('Пауза после текущего фрагмента.') }}>Пауза после фрагмента</Button>}
    </div>}
    <p role="status">{message}</p>
    {checkpoint && progress && draft && !pending && <fieldset disabled={busy} className="min-w-0 space-y-4">
      <div>
        <p className="text-xs text-muted-foreground">Шаг {step + 1} из {stages.length}</p>
        <h2 className="text-xl font-semibold">{steps[progress.stage].title}</h2>
      </div>
      {progress.stage === 'product' && <>
        <label className="block">Название продукта<Input maxLength={200} value={draft.name} onChange={e => revise({ name: e.target.value })} /></label>
        <label className="block">Описание продукта<Textarea maxLength={2000} value={draft.description} onChange={e => revise({ description: e.target.value })} /></label>
      </>}
      {draft.items.some(row => steps[progress.stage].kinds.includes(row.kind)) && <ul className="divide-y rounded-md border">
        {draft.items.map((row, index) => steps[progress.stage].kinds.includes(row.kind) && (
          <li key={index + ':' + row.source + ':' + row.quote} className="flex items-start gap-2 p-3">
            <details className="min-w-0 flex-1">
              <summary className="cursor-pointer break-words text-sm font-medium">
                {row.name || 'Без названия'}
                <span className="ml-2 text-xs font-normal text-muted-foreground">
                  {row.origin === 'inferred' ? 'Вывод ИИ' : row.origin === 'explicit' ? 'Из документа' : labels[row.kind]}
                </span>
              </summary>
              <div className="mt-3 space-y-3">
                {steps[progress.stage].kinds.length > 1 && <label className="text-sm">Тип записи <select
                  className="rounded border bg-background px-2 py-1" value={row.kind}
                  onChange={event => changeItem(index, { kind: event.target.value as ImportItem['kind'] })}>
                  {steps[progress.stage].kinds.map(kind => <option key={kind} value={kind}>{labels[kind]}</option>)}
                </select></label>}
                <Input aria-label="Название записи" maxLength={300} value={row.name} onChange={event => changeItem(index, { name: event.target.value })} />
                <Textarea aria-label="Описание записи" maxLength={1200} value={row.description} onChange={event => changeItem(index, { description: event.target.value })} />
                <div className="border-l pl-3 text-sm text-muted-foreground">
                  <p>{row.source}</p><blockquote>«{row.quote}»</blockquote>
                </div>
                {row.kind === 'claim' && <p className="text-sm text-muted-foreground">{basis[row.claimBasis ?? 'unknown']}</p>}
                {row.kind === 'competitor' && <CompetitorWebCheck key={row.name} name={row.name}
                  enabled={webCheckEnabled} saved={row.webEvidence} onAccept={evidence => acceptWebEvidence(index, evidence)} />}
                {row.links.length > 0 && <p className="text-sm">Связи: {row.links.join(', ')}</p>}
              </div>
            </details>
            <Button type="button" variant="ghost" size="sm" onClick={() => changeItem(index, null)}
              aria-label={'Исключить ' + row.name}>Исключить</Button>
          </li>
        ))}
      </ul>}
      {undo && <div className="flex flex-wrap items-center gap-2 text-sm" role="status">
        <span>Исключено: {undo.name}</span>
        <Button type="button" size="sm" variant="ghost" onClick={() => revise(undo.data)}>Отменить</Button>
      </div>}
      {progress.stage === 'links' && <KitGraph items={draft.items} hypotheses={draft.hypotheses ?? []}
        enabled={enabled} onLinks={items => revise({ items })} onHypotheses={hypotheses => revise({ hypotheses })} />}
      {progress.stage === 'hypotheses' && <>
        <p className="text-sm text-muted-foreground">Гипотезы сохранятся как черновики.</p>
        {!jobs.length && <p>Нет согласованных джоб.</p>}
        {jobs.map(job => <section key={job.name} className="space-y-3 rounded-md border p-3">
          <h3 className="font-medium">{job.name}</h3>
          <Button type="button" variant="outline" disabled={!enabled} onClick={() => suggest(job)}>Предложить гипотезы</Button>
          {(draft.hypotheses ?? []).map((row, index, all) => row.job === job.name && <details className="space-y-2 border-t pt-2" key={index}>
            <summary className="cursor-pointer text-sm">{row.statement || 'Без формулировки'}</summary>
            <label className="block">Гипотеза<Textarea maxLength={600} value={row.statement} onChange={e =>
              revise({ hypotheses: all.map((item, i) => i === index ? { ...item, statement: e.target.value } : item) })} /></label>
            <label className="block">Критерий проверки<Textarea maxLength={600} value={row.criterion} onChange={e =>
              revise({ hypotheses: all.map((item, i) => i === index ? { ...item, criterion: e.target.value } : item) })} /></label>
            <Button type="button" variant="outline" onClick={() => revise({ hypotheses: all.filter((_, i) => i !== index) })}>Исключить гипотезу</Button>
          </details>)}
        </section>)}
      </>}
      {steps[progress.stage].kinds.length > 0 && !draft.items.some(row => steps[progress.stage].kinds.includes(row.kind)) &&
        <p>Предложений для этого шага нет.</p>}
      {progress.stage === 'review' && <>
        <p className="font-medium">{draft.name}</p>
        <ul className="flex flex-wrap gap-2 text-sm">{stages.filter(stage => steps[stage].kinds.length).map(stage => {
          const count = draft.items.filter(row => steps[stage].kinds.includes(row.kind)).length
          return count > 0 ? <li className="rounded bg-muted px-2 py-1" key={stage}>{steps[stage].title} · {count}</li> : null
        })}{Boolean(draft.hypotheses?.length) && <li className="rounded bg-muted px-2 py-1">Гипотезы · {draft.hypotheses?.length}</li>}</ul>
      </>}
      <div className="sticky bottom-0 flex flex-wrap gap-2 border-t bg-background py-3">
        {step > 0 && <Button type="button" variant="outline" onClick={() => move(stages[step - 1])}>Назад</Button>}
        <Button type="button" variant="ghost" onClick={() => run(async () => {
          await persist(progress, checkpoint.revision)
          setMessage('Черновик сохранён.')
        })}>Сохранить черновик</Button>
        {progress.stage === 'review' ? <Button type="button" onClick={save} disabled={!draft.name.trim() || !draft.items.length}>Создать продукт</Button> :
          <Button type="button" disabled={!draft.name.trim() ||
            (progress.stage === 'hypotheses' && progress.phase === 'discovery' && (!source || !enabled))}
            onClick={() => move(stages[step + 1])}>
            {progress.stage === 'hypotheses' && progress.phase === 'discovery' ? 'Разобрать обещания и фичи' : 'Дальше'}
          </Button>}
      </div>
    </fieldset>}
  </div>
}

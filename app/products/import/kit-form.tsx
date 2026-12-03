'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { analyzeKit, saveKit } from '@/lib/actions/product-import'
import { draft as draftSchema, kinds, labels, type ImportDraft, type ImportItem } from '@/lib/import-kit/schema'
import { salesKitSections } from '@/lib/import-kit/text'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

import { planKit, splitFirst, type Section, type Span } from '@/lib/import-kit/queue'
import { z } from 'zod'
type Source = { filename: string; key: string; sections: Section[] }

const steps: { title: string; kinds: ImportItem['kind'][] }[] = [
  { title: 'Карточка продукта', kinds: [] },
  { title: 'Сегменты и покупатели', kinds: ['segment', 'buyer'] },
  { title: 'Задачи клиентов', kinds: ['job'] },
  { title: 'Функциональность', kinds: ['feature'] },
  { title: 'Маркетинговые обещания', kinds: ['claim'] },
  { title: 'Планы развития', kinds: ['roadmap'] },
  { title: 'Конкуренты и альтернативы', kinds: ['competitor', 'alternative'] },
  { title: 'Материалы для продаж', kinds: ['material'] },
  { title: 'Проверка и сохранение', kinds: [] },
]

const checkpoint = z.object({
  todo: z.array(z.tuple([z.number().int().nonnegative(), z.number().int().positive()])),
  done: z.number().int().nonnegative(), skipped: z.number().int().nonnegative(),
  data: draftSchema.extend({ name: z.string().max(200) }), step: z.number().int().min(0).max(steps.length - 1),
})
type Progress = z.infer<typeof checkpoint>
const storageKey = (key: string) => 'rpm:kit:v1:' + key

export function KitForm({ enabled }: { enabled: boolean }) {
  const router = useRouter()
  const [source, setSource] = useState<Source | null>(null)
  const [draft, setDraft] = useState<ImportDraft | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [step, setStep] = useState(0)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [storageWarning, setStorageWarning] = useState(false)
  const pause = useRef(false)
  const saved = useRef(false)
  function persist(p: Progress) {
    try { sessionStorage.setItem(storageKey(p.data.key), JSON.stringify(p)); setStorageWarning(false) }
    catch { setStorageWarning(true) }
  }
  useEffect(() => {
    if (draft && progress && !saved.current) persist({ ...progress, data: draft, step })
  }, [draft, progress, step])
  async function open(file?: File) {
    saved.current = false
    setProgress(null)
    setStorageWarning(false)
    setSource(null)
    setDraft(null)
    setStep(0)
    setMessage('')
    if (!file) return
    setBusy(true)
    try {
      if (file.size > 5_000_000) throw Error('Максимальный размер файла — 5 МБ.')
      const bytes = await file.arrayBuffer()
      const sections = salesKitSections(new TextDecoder().decode(bytes))
      if (!sections.length) throw Error('В файле нет читаемых разделов.')
      const digest = await crypto.subtle.digest('SHA-256', bytes)
      const key = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
      const { parts, spans } = planKit(sections)
      let p: Progress = { todo: spans, done: 0, skipped: 0, step: 0,
        data: { key, filename: file.name, name: '', description: '', items: [] } }
      try {
        const raw = sessionStorage.getItem(storageKey(key))
        if (raw) {
          const prior = checkpoint.parse(JSON.parse(raw))
          if (prior.data.key !== key || prior.todo.some(([a,b], i, all) =>
            b <= a || b > parts.length || (i > 0 && a !== all[i-1][1])) ||
            (prior.todo.length && prior.todo[prior.todo.length-1][1] !== parts.length)) throw Error()
          p = prior
          setMessage('Восстановлен разбор. Готовых фрагментов: ' + p.done + '.')
        }
      } catch { setMessage('Не удалось восстановить сохранённый разбор. Можно начать заново.') }
      setProgress(p)
      if (!p.todo.length) { setDraft(p.data); setStep(p.step) }
      setSource({ filename: file.name, key, sections })
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Не удалось прочитать файл.') }
    finally { setBusy(false) }
  }
  async function generate(smaller = false) {
    if (!source || !progress || busy) return
    let p = { ...progress, todo: smaller ? splitFirst(progress.todo) : progress.todo }
    setProgress(p)
    persist(p)
    pause.current = false
    setBusy(true)
    try {
      const { parts } = planKit(source.sections)
      while (p.todo.length) {
        const [a,b]: Span = p.todo[0]
        const label = 'Фрагмент ' + (p.done + 1) + ' из ' + (p.done + p.todo.length) + ' · ' + parts[a].title
        setMessage(label + '. Ожидаем ответ ИИ…')
        const result = await analyzeKit(parts.slice(a,b), p.data.items.map(row => row.name))
        if (!result.ok) throw Error(label + ': ' + result.error)
        const keyOf = (row: ImportItem) => row.kind + ':' + row.name.toLocaleLowerCase('ru').trim()
        const items = new Map(p.data.items.map(row => [keyOf(row), row] as const))
        for (const row of result.items) {
          const k = keyOf(row), prior = items.get(k)
          items.set(k, prior ? { ...prior, links: Array.from(new Set([...prior.links, ...row.links])).slice(0,12) } : row)
        }
        if (items.size > 250) throw Error('Больше 250 записей. Для такого документа нужен отдельный импорт по частям.')
        p = { ...p, todo: p.todo.slice(1), done: p.done + 1, skipped: p.skipped + result.skipped,
          data: { ...p.data, name: p.data.name || result.name, description: p.data.description || result.description,
            items: Array.from(items.values()) } }
        persist(p)
        setProgress(p)
        if (pause.current && p.todo.length) { setMessage('Разбор на паузе. Готовых фрагментов: ' + p.done); return }
      }
      setDraft(p.data)
      setMessage('Предложений: ' + p.data.items.length + '. Пропущено без точной цитаты: ' + p.skipped)
    } catch (e) { setMessage((e instanceof Error ? e.message : 'Запрос прерван.') + ' Готовых фрагментов: ' + p.done + '. Можно продолжить с текущего.') }
    finally { setBusy(false) }
  }
  function change(index: number, patch: Partial<ImportItem>) {
    if (!draft) return
    const old = draft.items[index]
    setDraft({ ...draft, items: draft.items.map((row, i) => {
      if (i === index) return { ...row, ...patch }
      if (patch.name && row.links.includes(old.name)) return { ...row, links: row.links.map(link => link === old.name ? patch.name! : link) }
      return row
    }) })
  }
  async function save() {
    if (!draft || step !== steps.length - 1) return
    setBusy(true)
    try {
      const result = await saveKit(draft)
      if (!result.ok) throw Error(result.error)
      saved.current = true
      try { sessionStorage.removeItem(storageKey(draft.key)) } catch { /* storage unavailable */ }
      router.push('/products/' + result.id)
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Не удалось сохранить продукт.'); setBusy(false) }
  }
  return <div className="space-y-5">
    <label className="block">Сейл-кит (.doc из Confluence или HTML)
      <Input type="file" accept=".doc,.html,.htm,.mht,.mhtml" disabled={busy} onChange={event => open(event.target.files?.[0])} />
    </label>
    {source && <details><summary>Извлечённый текст · разделов: {source.sections.length}</summary>
      {source.sections.map((s,i) => <details key={i}><summary>{s.title}</summary><pre className="whitespace-pre-wrap">{s.text}</pre></details>)}
    </details>}
    {!enabled && <p>Для разбора настройте корпоративный ИИ-сервис на сервере.</p>}
    {source && progress && !draft && <div className="space-y-2">
      <p>Готово: {progress.done} · осталось: {progress.todo.length}. После обновления страницы выберите тот же файл в этой вкладке.</p>
      {!busy && <Button disabled={!enabled} onClick={() => generate()}>{progress.done ? 'Продолжить разбор' : 'Отправить текст в ИИ и подготовить черновик'}</Button>}
      {!busy && progress.todo[0] && progress.todo[0][1] - progress.todo[0][0] > 1 &&
        <Button variant="outline" disabled={!enabled} onClick={() => generate(true)}>Разделить текущий фрагмент и продолжить</Button>}
      {busy && <Button variant="outline" onClick={() => { pause.current = true; setMessage('Остановимся после ответа на текущий запрос.') }}>Пауза после фрагмента</Button>}
    </div>}
    {storageWarning && <p role="alert">Браузер не смог сохранить прогресс. Оставьте вкладку открытой до сохранения продукта.</p>}
    <p role="status">{message}</p>
    {draft && <fieldset disabled={busy} className="space-y-4">
      <p className="text-sm text-muted-foreground">Шаг {step + 1} из {steps.length}</p>
      <h2 className="text-xl font-semibold">{steps[step].title}</h2>
      {step === 0 && <>
      <label className="block">Название продукта<Input value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
      <label className="block">Описание продукта<Textarea value={draft.description} onChange={e => setDraft({ ...draft, description: e.target.value })} /></label>
      </>}
      {draft.items.map((row,i) => steps[step].kinds.includes(row.kind) ? <div key={i} className="space-y-2 rounded-md border p-3">
        <label>Тип записи <select value={row.kind} onChange={e => change(i,{ kind: e.target.value as ImportItem['kind'] })}>
          {kinds.map(k => <option key={k} value={k}>{labels[k]}</option>)}
        </select></label>
        <Input aria-label="Название записи" value={row.name} onChange={e => change(i,{ name: e.target.value })} />
        <Textarea aria-label="Описание записи" value={row.description} onChange={e => change(i,{ description: e.target.value })} />
        <details><summary>Источник · {row.source}</summary><blockquote>{row.quote}</blockquote></details>
        {row.links.length > 0 && <p>Связи: {row.links.join(', ')}</p>}
        <Button type="button" variant="outline" onClick={() => setDraft({ ...draft, items: draft.items.filter((_,n) => n !== i).map(other => ({ ...other, links: other.links.filter(link => link !== row.name) })) })}>Исключить</Button>
      </div> : null)}
      {step > 0 && step < steps.length - 1 && !draft.items.some(row => steps[step].kinds.includes(row.kind)) && <p>Предложений для этого шага нет. Можно продолжить.</p>}
      {step === steps.length - 1 && <div className="space-y-2">
        <p>{draft.name}</p><p>{draft.description}</p>
        <ul>{steps.slice(1,-1).map(group => <li key={group.title}>{group.title}: {draft.items.filter(row => group.kinds.includes(row.kind)).length}</li>)}</ul>
        <p>Все выбранные записи и связи будут сохранены вместе.</p>
      </div>}
      <div className="flex flex-wrap gap-3">
      {step > 0 && <Button type="button" variant="outline" onClick={() => setStep(step - 1)}>Назад</Button>}
      {step < steps.length - 1 && <Button type="button" disabled={!draft.name.trim()} onClick={() => setStep(step + 1)}>Согласовать и продолжить</Button>}
      {step === steps.length - 1 && <Button onClick={save} disabled={!draft.name.trim() || !draft.items.length}>Сохранить продукт и записи</Button>}
      </div>
    </fieldset>}
  </div>
}

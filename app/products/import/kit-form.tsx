'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { analyzeKit, saveKit } from '@/lib/actions/product-import'
import { kinds, labels, type ImportDraft, type ImportItem } from '@/lib/import-kit/schema'
import { salesKitSections } from '@/lib/import-kit/text'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

type Section = { title: string; text: string }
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

function batches(sections: Section[]) {
  const groups: Section[][] = []
  let current: Section[] = []
  let length = 0
  for (const section of sections) {
    for (let offset = 0; offset < section.text.length; offset += 4000) {
      const part = { ...section, text: section.text.slice(offset, offset + 4000) }
      const size = JSON.stringify(part).length
      if (current.length && (length + size > 7000 || current.length >= 90)) {
        groups.push(current)
        current = []
        length = 0
      }
      current.push(part)
      length += size + 1
    }
  }
  if (current.length) groups.push(current)
  return groups
}

export function KitForm({ enabled }: { enabled: boolean }) {
  const router = useRouter()
  const [source, setSource] = useState<Source | null>(null)
  const [draft, setDraft] = useState<ImportDraft | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [step, setStep] = useState(0)
  async function open(file?: File) {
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
      setSource({ filename: file.name, key, sections })
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Не удалось прочитать файл.') }
    finally { setBusy(false) }
  }
  async function generate() {
    if (!source) return
    setBusy(true)
    setDraft(null)
    try {
      const groups = batches(source.sections)
      const items = new Map<string, ImportItem>()
      let name = ''
      let description = ''
      let skipped = 0
      for (let i = 0; i < groups.length; i++) {
        setMessage('Разбор фрагмента ' + (i + 1) + ' из ' + groups.length)
        const result = await analyzeKit(groups[i], Array.from(items.values(), row => row.name))
        if (!result.ok) throw Error('Фрагмент ' + (i + 1) + ' из ' + groups.length + ': ' + result.error)
        name ||= result.name
        description ||= result.description
        skipped += result.skipped
        for (const row of result.items) {
          const key = row.kind + ':' + row.name.toLocaleLowerCase('ru').trim()
          const prior = items.get(key)
          if (prior) prior.links = Array.from(new Set([...prior.links, ...row.links])).slice(0,12)
          else items.set(key, row)
        }
        if (items.size > 250) throw Error('Получено больше 250 записей. Разделите документ.')
      }
      setDraft({ key: source.key, filename: source.filename, name, description, items: Array.from(items.values()) })
      setMessage('Предложений: ' + items.size + '. Пропущено без точной цитаты: ' + skipped)
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Не удалось разобрать документ.') }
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
    {source && !draft && <Button disabled={busy || !enabled} onClick={generate}>Отправить текст в ИИ и подготовить черновик</Button>}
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

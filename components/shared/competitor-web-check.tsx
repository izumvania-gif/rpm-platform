'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { checkCompetitor, saveCompetitorCheck } from '@/lib/actions/competitor-check'
import { checkRequest, verdictLabels, type WebEvidence } from '@/lib/competitor-check/schema'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export function CompetitorWebCheck({
  name, enabled, competitorId, officialSite, saved, onAccept,
}: {
  name: string
  enabled: boolean
  competitorId?: string
  officialSite?: string | null
  saved?: WebEvidence
  onAccept?: (value: WebEvidence) => Promise<void>
}) {
  const router = useRouter()
  const [domain, setDomain] = useState(() => {
    try { return officialSite ? new URL(officialSite).hostname : '' }
    catch { return '' }
  })
  const [assertion, setAssertion] = useState('')
  const [evidence, setEvidence] = useState<WebEvidence | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const request = checkRequest.safeParse({ name, assertion, domain: domain.trim() || undefined })

  async function check() {
    if (!request.success) return
    setBusy(true)
    setEvidence(null)
    setMessage('Ищем и сопоставляем источники…')
    try {
      const result = await checkCompetitor(request.data)
      if (!result.ok) throw Error(result.error)
      setEvidence(result.evidence)
      setMessage(result.evidence ? '' : 'Прямого подтверждения или опровержения в найденных источниках нет. Попробуйте уточнить утверждение.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Поиск прерван.')
    } finally { setBusy(false) }
  }

  async function accept(value: WebEvidence) {
    setBusy(true)
    try {
      if (onAccept) {
        await onAccept(value)
      } else if (competitorId) {
        const result = await saveCompetitorCheck(competitorId, value)
        if (!result.ok) throw Error(result.error)
        router.refresh()
      }
      setEvidence(null)
      setMessage(onAccept ? 'Источник сохранён в черновике.' : 'Источник добавлен в наблюдения.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось сохранить источник.')
    } finally { setBusy(false) }
  }

  function clearResult() {
    setEvidence(null)
    setMessage('')
  }

  return <details className="space-y-3 rounded-md border p-3">
    <summary className="cursor-pointer text-sm font-medium">Проверить в интернете</summary>
    {saved && <EvidenceCard evidence={saved} />}
    {enabled ? <>
      <label className="block text-sm">Официальный домен (необязательно)
        <Input placeholder="example.com" maxLength={253} value={domain} disabled={busy}
          onChange={event => { setDomain(event.target.value); clearResult() }} />
      </label>
      <label className="block text-sm">Публичное утверждение
        <Input placeholder="Обновление сертификатов через ACME поддерживается в версии 2.0"
          maxLength={220} value={assertion} disabled={busy}
          onChange={event => { setAssertion(event.target.value); clearResult() }} />
      </label>
      <p className="text-xs text-muted-foreground">В Tavily будут отправлены название конкурента и этот текст.</p>
      <Button type="button" variant="outline" disabled={busy || !request.success} onClick={check}>Найти источник</Button>
    </> : <p className="text-sm text-muted-foreground">Для поиска настройте TAVILY_API_KEY на сервере и подключение ИИ.</p>}
    {message && <p role="status" className="text-sm">{message}</p>}
    {evidence && evidence.name === name.trim() && <>
      <EvidenceCard evidence={evidence} />
      <Button type="button" disabled={busy} onClick={() => accept(evidence)}>
        {onAccept ? 'Сохранить источник в черновике' : 'Добавить в наблюдения'}
      </Button>
    </>}
  </details>
}

function EvidenceCard({ evidence }: { evidence: WebEvidence }) {
  return <div className="space-y-1 rounded-md bg-muted/40 p-3 text-sm">
    <p className="font-medium">{verdictLabels[evidence.verdict]}</p>
    <p>{evidence.assertion}</p>
    <p>{evidence.finding}</p>
    <p className="text-xs text-muted-foreground">Источников в выводе: {evidence.sources?.length ?? 1}</p>
    <ul className="space-y-2">
      {(evidence.sources ?? [{ ...evidence, stance: undefined }]).map(source => <li key={source.url}>
        <a className="block break-words underline" href={source.url} target="_blank" rel="noreferrer">{source.title} · {new URL(source.url).hostname}</a>
        {source.stance && <p className="text-xs text-muted-foreground">{verdictLabels[source.stance]}</p>}
        <blockquote className="border-l pl-2 text-muted-foreground">«{source.quote}»</blockquote>
      </li>)}
    </ul>
    <time className="text-xs text-muted-foreground" dateTime={evidence.checkedAt}>{evidence.checkedAt.slice(0, 10)}</time>
  </div>
}

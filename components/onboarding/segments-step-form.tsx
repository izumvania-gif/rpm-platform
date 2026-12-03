'use client'

import { useState, useTransition } from 'react'
import type { Segment } from '@prisma/client'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { suggestSegments } from '@/lib/actions/ai-segments'
import { createSegmentQuick } from '@/lib/actions/segments'
import { WizardEntryList } from './wizard-entry-list'

export function SegmentsStepForm({
  productId,
  initialSegments,
  aiEnabled,
}: {
  productId: string
  initialSegments: Segment[]
  aiEnabled: boolean
}) {
  const [segments, setSegments] = useState(initialSegments)
  const [name, setName] = useState('')
  const [description, setDescription] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<{ name: string; description: string }[]>([])
  const [suggesting, setSuggesting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  function submit() {
    if (!name.trim()) return
    startTransition(async () => {
      const result = await createSegmentQuick(productId, name, description ?? undefined)
      if (!result.ok) {
        setError(result.error)
        return
      }
      setSegments((prev) => [...prev, result.segment])
      setName('')
      setDescription(null)
      setError(null)
    })
  }

  async function generateSuggestions() {
    setSuggesting(true)
    setDrafts([])
    setError(null)
    try {
      const result = await suggestSegments(productId)
      if (result.ok) setDrafts(result.segments)
      else setError(result.error)
    } catch {
      setError('Не удалось получить подсказки ИИ. Попробуйте позже')
    } finally {
      setSuggesting(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              submit()
            }
          }}
          placeholder="Например: Банки топ-30"
        />
        <Button type="button" disabled={isPending || !name.trim()} onClick={submit}>
          Добавить
        </Button>
      </div>
      {description !== null && (
        <Input aria-label="Описание сегмента" value={description} onChange={(e) => setDescription(e.target.value)} />
      )}
      {aiEnabled && (
        <div className="space-y-2">
          <Button type="button" variant="outline" disabled={suggesting} onClick={generateSuggestions}>
            {suggesting ? 'Готовим подсказки…' : 'Предложить сегменты'}
          </Button>
          {drafts.length > 0 && (
            <ul className="space-y-2" aria-label="Черновики сегментов">
              {drafts.map((draft, index) => (
                <li key={index} className="rounded-md border p-3">
                  <p className="font-medium">{draft.name}</p>
                  <p className="text-sm">{draft.description}</p>
                  <Button type="button" variant="ghost" disabled={Boolean(name.trim())} onClick={() => {
                    setName(draft.name)
                    setDescription(draft.description)
                  }}>
                    Использовать черновик
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}

      <WizardEntryList
        items={segments.map((s) => ({ id: s.id, label: s.name }))}
        emptyLabel="Сегментов пока нет — добавьте первый выше."
      />
    </div>
  )
}

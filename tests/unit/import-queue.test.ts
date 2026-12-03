import { expect, it } from 'vitest'
import { planKit, splitFirst } from '@/lib/import-kit/queue'

it('keeps every character and resumes only the unfinished suffix after subdivision', () => {
  const text = 'Большой абзац. '.repeat(800)
  const { parts, spans } = planKit([{ title: 'Раздел', text }])
  expect(parts.map(p => p.text).join('')).toBe(text)
  const pending = spans.slice(1)
  const split = splitFirst(pending)
  expect(split.length).toBe(pending.length + 1)
  expect(split.flatMap(([a,b]) => parts.slice(a,b))).toEqual(parts.slice(spans[0][1]))
})

import { afterEach, expect, it, vi } from 'vitest'
import { completeJson } from '@/lib/ai/client'
import { parseAiJson } from '@/lib/ai/json'

vi.mock('@/lib/ai/settings', () => ({
  getAiSettings: () => ({ url: 'https://example.com/v1/chat/completions', token: 'test-secret', model: 'test-model' }),
}))
afterEach(() => vi.unstubAllGlobals())

it('accepts JSON returned inside a Markdown code fence', () => {
  expect(parseAiJson('```json\n{"items":[]}\n```')).toEqual({ items: [] })
  expect(() => parseAiJson('{"items":[')).toThrow('корректного JSON')
})

it('handles the complete model response and allows time for extraction', async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({
    choices: [{ finish_reason: 'stop', message: { content: '```json\n{"items":[]}\n```' } }],
  })))
  vi.stubGlobal('fetch', fetcher)
  expect(await completeJson('Extract JSON', {})).toEqual({ items: [] })
  expect(fetcher.mock.calls[0][1].cache).toBe('no-store')
})

it('reports HTTP status instead of blaming the document', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('provider diagnostic', { status: 503 })))
  await expect(completeJson('Extract JSON', {})).rejects.toThrow('HTTP 503')
})

it('reports a truncated response before attempting JSON parsing', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
    choices: [{ finish_reason: 'length', message: { content: '{"items":[' } }],
  }))))
  await expect(completeJson('Extract JSON', {})).rejects.toThrow('обрезан')
})

it('does not impose the interactive deadline on an import', async () => {
  const fetcher = vi.fn().mockImplementation(async () => new Response(JSON.stringify({
    choices: [{ message: { content: '{}' } }],
  })))
  vi.stubGlobal('fetch', fetcher)
  await completeJson('Import', {}, { importRequest: true })
  expect(fetcher.mock.calls[0][1].signal).toBeUndefined()
  await completeJson('Interactive', {})
  expect(fetcher.mock.calls[1][1].signal).toBeDefined()
})

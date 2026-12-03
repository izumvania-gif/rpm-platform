import { afterEach, expect, it, vi } from 'vitest'
import { completeJson } from '@/lib/ai/client'
import { researchCompetitor } from '@/lib/competitor-check/search'

vi.mock('@/lib/ai/client', () => ({ completeJson: vi.fn() }))
afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const request = { name: 'Example CLM', assertion: 'Поддерживает ACME в версии 2.0', domain: 'example.com' }
const quote = 'Automatic certificate renewal via ACME is supported in version 2.0.'

function setup() {
  vi.stubEnv('TAVILY_API_KEY', 'test-key')
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ results: [
    { title: 'Mirror', url: 'https://example.com.mirror.net/acme', raw_content: 'UNTRUSTED_COPY' },
    { title: 'Search summary', url: 'https://example.com/summary', content: 'NO_PAGE_TEXT' },
    { title: 'Official documentation', url: 'https://docs.example.com/acme', raw_content: 'Summary\n' + quote },
  ] })))
  vi.stubGlobal('fetch', fetcher)
  return fetcher
}

it('uses an official page and takes source URL and text from the search result', async () => {
  const fetcher = setup()
  vi.mocked(completeJson).mockResolvedValue({ verdict: 'supported', source: 0, quote, finding: 'Поддержка указана для 2.0.' })
  await expect(researchCompetitor(request)).resolves.toMatchObject({
    verdict: 'supported', url: 'https://docs.example.com/acme', quote,
  })
  const [, options] = fetcher.mock.calls[0]
  expect(JSON.parse(String(options.body))).toMatchObject({
    query: request.name + ' ' + request.assertion, include_domains: [request.domain],
    include_raw_content: 'markdown', include_answer: false,
  })
  expect(vi.mocked(completeJson).mock.calls[0][1]).toMatchObject({
    sources: [{ title: 'Official documentation', text: 'Summary\n' + quote }],
  })
  expect(JSON.stringify(vi.mocked(completeJson).mock.calls)).not.toContain('UNTRUSTED_COPY')
  expect(JSON.stringify(vi.mocked(completeJson).mock.calls)).not.toContain('NO_PAGE_TEXT')
})

it('rejects a verdict based on a quotation the model invented', async () => {
  setup()
  vi.mocked(completeJson).mockResolvedValue({
    verdict: 'contradicted', source: 0, quote: 'ACME support is planned for a future release.', finding: 'Поддержки нет.',
  })
  await expect(researchCompetitor(request)).resolves.toBeNull()
})

it('does not send a request without a configured search key', async () => {
  vi.stubEnv('TAVILY_API_KEY', '')
  const fetcher = vi.fn()
  vi.stubGlobal('fetch', fetcher)
  await expect(researchCompetitor(request)).rejects.toThrow('TAVILY_API_KEY')
  expect(fetcher).not.toHaveBeenCalled()
})

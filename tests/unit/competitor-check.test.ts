import { afterEach, expect, it, vi } from 'vitest'
import { completeJson } from '@/lib/ai/client'
import { browserSearch } from '@/lib/competitor-check/browser-search'
import { researchCompetitor } from '@/lib/competitor-check/search'

vi.mock('@/lib/ai/client', () => ({ completeJson: vi.fn() }))
vi.mock('@/lib/competitor-check/browser-search', () => ({ browserSearch: vi.fn() }))
afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const request = { name: 'Example CLM', assertion: 'Поддерживает ACME в версии 2.0' }
const positive = 'Automatic certificate renewal via ACME is supported in version 2.0.'
const negative = 'Version 2.0 does not support automatic renewal through ACME.'

function setup() {
  vi.stubEnv('COMPETITOR_SEARCH_PROVIDER', 'tavily')
  vi.stubEnv('TAVILY_API_KEY', 'test-key')
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ results: [
    { title: 'Search summary', url: 'https://example.com/summary', content: 'NO_PAGE_TEXT' },
    { title: 'Official documentation', url: 'https://docs.example.com/acme', raw_content: 'Summary\n' + positive },
    { title: 'Independent test', url: 'https://lab.invalid/report', raw_content: negative },
    { title: 'Same manual', url: 'https://docs.example.com/acme#section', raw_content: positive },
  ] })))
  vi.stubGlobal('fetch', fetcher)
  return fetcher
}

it('searches without a site restriction and reports conflicting quotations', async () => {
  const fetcher = setup()
  vi.mocked(completeJson).mockResolvedValue({
    finding: 'Документация и независимый тест расходятся.',
    evidence: [
      { stance: 'supported', source: 0, quote: positive },
      { stance: 'contradicted', source: 1, quote: negative },
    ],
  })
  await expect(researchCompetitor({ ...request, domain: 'example.com' })).resolves.toMatchObject({
    verdict: 'mixed',
    sources: [
      { url: 'https://docs.example.com/acme', quote: positive },
      { url: 'https://lab.invalid/report', quote: negative },
    ],
  })
  const [, options] = fetcher.mock.calls[0]
  const query = JSON.parse(String(options.body))
  expect(query).toMatchObject({
    query: request.name + ' ' + request.assertion, include_raw_content: 'markdown', include_answer: false,
  })
  expect(query).not.toHaveProperty('include_domains')
  expect(vi.mocked(completeJson).mock.calls[0][1]).toMatchObject({ sources: [
    { title: 'Official documentation', official: true },
    { title: 'Independent test', official: false },
  ] })
})

it('rejects a verdict based on a quotation the model invented', async () => {
  setup()
  vi.mocked(completeJson).mockResolvedValue({
    finding: 'Поддержки нет.',
    evidence: [{ stance: 'contradicted', source: 0, quote: 'ACME support is planned for a future release.' }],
  })
  await expect(researchCompetitor(request)).resolves.toBeNull()
})

it('does not send a request without a key when Tavily is explicitly selected', async () => {
  vi.stubEnv('COMPETITOR_SEARCH_PROVIDER', 'tavily')
  vi.stubEnv('TAVILY_API_KEY', '')
  const fetcher = vi.fn()
  vi.stubGlobal('fetch', fetcher)
  await expect(researchCompetitor(request)).rejects.toThrow('TAVILY_API_KEY')
  expect(fetcher).not.toHaveBeenCalled()
})

it('uses browser search by default without a Tavily key and checks the resulting quotation', async () => {
  vi.stubEnv('COMPETITOR_SEARCH_PROVIDER', 'auto')
  vi.stubEnv('TAVILY_API_KEY', '')
  vi.mocked(browserSearch).mockResolvedValue([{ title: 'Documentation', url: 'https://docs.example.com/acme', raw_content: positive }])
  vi.mocked(completeJson).mockResolvedValue({
    finding: 'Документация подтверждает заявленную версию.',
    evidence: [{ stance: 'supported', source: 0, quote: positive }],
  })
  await expect(researchCompetitor(request)).resolves.toMatchObject({ verdict: 'supported', quote: positive })
  expect(browserSearch).toHaveBeenCalledWith(request.name + ' ' + request.assertion)
})

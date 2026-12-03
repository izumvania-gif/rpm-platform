import { afterEach, expect, it, vi } from 'vitest'
import { configureAi, configureAiManually, discoverAiModels } from '@/lib/actions/ai-settings'
import { saveAiSettings } from '@/lib/ai/settings'

vi.mock('@/lib/ai/settings', () => ({
  getAiSettings: () => ({ url: 'https://example.com/api/chat/completions', token: 'stored-secret', model: 'old-model' }),
  saveAiSettings: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks() })

it('discovers a provider prefix and persists the chosen model without returning the secret', async () => {
  const fetcher = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ data: [{ id: 'new-model' }] })))
  vi.stubGlobal('fetch', fetcher)
  const result = await discoverAiModels({ url: 'https://example.com/api', token: '' })
  expect(result).toEqual({ ok: true, models: ['new-model'], url: 'https://example.com/api/chat/completions' })
  expect(JSON.stringify(result)).not.toContain('stored-secret')
  expect(fetcher.mock.calls[0][1].headers.Authorization).toBe('Bearer stored-secret')
  expect(await configureAi({ url: 'https://example.com/api', token: '', model: 'new-model' })).toEqual({ ok: true })
  expect(saveAiSettings).toHaveBeenCalledWith({ url: 'https://example.com/api/chat/completions', token: 'stored-secret', model: 'new-model' })
})

it('never sends a saved token to a different provider', async () => {
  const fetcher = vi.fn()
  vi.stubGlobal('fetch', fetcher)
  expect(await discoverAiModels({ url: 'https://other.example.com/v1', token: '' })).toMatchObject({ ok: false })
  expect(fetcher).not.toHaveBeenCalled()
})

it('stops after token rejection and does not save settings', async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response('', { status: 401 }))
  vi.stubGlobal('fetch', fetcher)
  expect(await configureAi({ url: 'https://example.com/api', token: 'wrong', model: 'new-model' })).toMatchObject({ ok: false })
  expect(fetcher).toHaveBeenCalledTimes(1)
  expect(saveAiSettings).not.toHaveBeenCalled()
})

it('can verify a model directly without permission to list models', async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: 'OK' } }] })))
  vi.stubGlobal('fetch', fetcher)
  expect(await configureAiManually({ url: 'https://example.com/api', token: '', model: 'known-model' })).toEqual({ ok: true })
  expect(fetcher.mock.calls[0][0]).toBe('https://example.com/api/chat/completions')
  expect(fetcher.mock.calls[0][1].method).toBe('POST')
  expect(saveAiSettings).toHaveBeenCalledWith({ url: 'https://example.com/api/chat/completions', token: 'stored-secret', model: 'known-model' })
})

it('reports a corporate certificate trust problem without exposing secrets', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(Object.assign(new Error('secret-sensitive-error'), { cause: { code: 'SELF_SIGNED_CERT_IN_CHAIN' } })))
  const result = await discoverAiModels({ url: 'https://example.com/api', token: 'sensitive-token' })
  expect(result).toMatchObject({ ok: false, error: expect.stringContaining('SELF_SIGNED_CERT_IN_CHAIN') })
  expect(JSON.stringify(result)).not.toContain('sensitive')
})

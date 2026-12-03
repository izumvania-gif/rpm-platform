import { describe, expect, it } from 'vitest'
import { completionEndpoint, modelEndpoints } from '@/lib/ai/endpoints'

describe('OpenAI-compatible endpoint discovery', () => {
  it('preserves provider prefixes and handles a full completions URL', () => {
    expect(modelEndpoints('https://example.com/api/')).toEqual([
      'https://example.com/api/models', 'https://example.com/api/v1/models', 'https://example.com/v1/models',
    ])
    expect(modelEndpoints('https://example.com/v1/chat/completions')[0]).toBe('https://example.com/v1/models')
    expect(completionEndpoint('https://example.com/api/models')).toBe('https://example.com/api/chat/completions')
  })
  it('rejects credentials in URLs and unsupported protocols', () => {
    expect(() => modelEndpoints('https://user:token@example.com/v1')).toThrow()
    expect(() => modelEndpoints('file:///etc/passwd')).toThrow()
    expect(() => modelEndpoints('https://example.com/api?token=secret')).toThrow()
  })
})

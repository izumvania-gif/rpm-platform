import { expect, it } from 'vitest'
import { searchResultUrl } from '@/lib/competitor-check/browser-search'
import { publicSourceUrl } from '@/lib/competitor-check/public-page'

it('accepts public HTTPS links returned directly or through a search redirect', () => {
  const target = 'https://docs.example.com/acme'
  expect(searchResultUrl(target + '#reference')).toBe(target)
  expect(searchResultUrl('/l/?uddg=' + encodeURIComponent(target))).toBe(target)
})

it('rejects local, alternate port, credential-bearing and non-HTTPS destinations', () => {
  for (const target of [
    'https://127.0.0.1/', 'https://[::1]/', 'https://localhost/', 'https://service.internal/',
    'https://docs.example.com:8443/', 'https://user@docs.example.com/', 'http://docs.example.com/',
  ]) {
    expect(publicSourceUrl(target)).toBeNull()
    expect(searchResultUrl('/l/?uddg=' + encodeURIComponent(target))).toBeNull()
  }
})

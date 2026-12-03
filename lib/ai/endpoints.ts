export function modelEndpoints(value: string): string[] {
  const url = new URL(value.trim())
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('Укажите HTTP(S) URL без токена и параметров')
  }
  const base = url.pathname.replace(/\/(?:chat\/completions|models)\/?$/, '').replace(/\/+$/, '')
  const paths = [base + '/models', base + '/v1/models', '/v1/models']
  return Array.from(new Set(paths.map(path => new URL(path, url.origin).toString())))
}

export function completionEndpoint(modelsUrl: string): string {
  const url = new URL(modelsUrl)
  url.pathname = url.pathname.replace(/\/models$/, '/chat/completions')
  return url.toString()
}

import { lookup } from 'node:dns/promises'
import { request } from 'node:https'
import { BlockList, isIP } from 'node:net'

const blocked = new BlockList()
for (const [prefix, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) blocked.addSubnet(prefix, bits)

export function publicSourceUrl(value: string) {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        isIP(url.hostname) || !url.hostname.includes('.') || url.hostname.startsWith('[') ||
        /\.(?:localhost|local|internal|onion|test|invalid|example|home\.arpa)\.?$/i.test(url.hostname)) return null
    url.hash = ''
    return url
  } catch { return null }
}

const limit = 512 * 1024
type Download = { kind: 'redirect'; location: string } | { kind: 'html'; html: string }

function readHtml(url: URL, ip: string, signal: AbortSignal): Promise<Download | null> {
  return new Promise((resolve, reject) => {
    const req = request(url, {
      family: 4,
      // Pin the checked address for this connection while retaining the original TLS hostname.
      lookup: (_name, _options, callback) => callback(null, ip, 4),
      signal,
      agent: false,
      headers: { Accept: 'text/html,application/xhtml+xml', 'Accept-Encoding': 'identity' },
    }, res => {
      const status = res.statusCode ?? 0
      if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
        resolve({ kind: 'redirect', location: res.headers.location })
        res.destroy()
        return
      }
      const type = res.headers['content-type'] ?? ''
      if (status !== 200 || !/^(?:text\/html|application\/xhtml\+xml)\b/i.test(type) ||
          (res.headers['content-encoding'] && res.headers['content-encoding'] !== 'identity')) {
        resolve(null)
        res.destroy()
        return
      }
      const chunks: Buffer[] = []
      let size = 0
      const finish = () => {
        const bytes = Buffer.concat(chunks)
        const charset = type.match(/charset\s*=\s*["']?([\w-]+)/i)?.[1] ??
          bytes.subarray(0, 2048).toString('ascii').match(/charset\s*=\s*["']?([\w-]+)/i)?.[1]
        let decoder: TextDecoder
        try { decoder = new TextDecoder(charset ?? 'utf-8') }
        catch { decoder = new TextDecoder() }
        resolve({ kind: 'html', html: decoder.decode(bytes) })
      }
      res.on('data', (chunk: Buffer) => {
        chunks.push(chunk.subarray(0, limit - size))
        size += chunk.length
        if (size >= limit) {
          finish()
          res.destroy()
        }
      })
      res.once('end', finish)
      res.once('error', reject)
      res.once('aborted', () => resolve(null))
    })
    req.once('error', reject)
    req.end()
  })
}

export async function downloadPublicPage(value: string) {
  let url = publicSourceUrl(value)
  const signal = AbortSignal.timeout(7000)
  for (let hop = 0; url && hop <= 3; hop++) {
    // Some DNS resolvers can resolve split-horizon or mixed public/private records.
    const addresses = await lookup(url.hostname, { family: 4, all: true })
    if (!addresses.length || addresses.some(entry => blocked.check(entry.address))) return null
    signal.throwIfAborted()
    const result = await readHtml(url, addresses[0].address, signal)
    if (!result) return null
    if (result.kind === 'html') return { url: url.href, html: result.html }
    url = publicSourceUrl(new URL(result.location, url).href)
  }
  return null
}

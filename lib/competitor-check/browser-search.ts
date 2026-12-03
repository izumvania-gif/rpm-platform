import { chromium, type Browser } from 'playwright'
import { WebSearchError } from './errors'
import { downloadPublicPage, publicSourceUrl } from './public-page'

const searchOrigin = 'https://html.duckduckgo.com'


export function searchResultUrl(href: string) {
  try {
    const address = new URL(href, searchOrigin)
    if (['duckduckgo.com', 'html.duckduckgo.com'].includes(address.hostname)) {
      if (address.pathname !== '/l/') return null
      return publicSourceUrl(address.searchParams.get('uddg') ?? '')?.href ?? null
    }
    return publicSourceUrl(address.href)?.href ?? null
  } catch { return null }
}

async function openBrowser(): Promise<Browser> {
  for (const channel of ['msedge', 'chrome', undefined]) {
    try { return await chromium.launch({ channel, headless: true, timeout: 5000 }) }
    catch { /* Try the next installed browser. */ }
  }
  throw new WebSearchError('Браузер не запустился. Установите Edge или Chrome либо выполните npx playwright install chromium.')
}

export async function browserSearch(query: string) {
  const browser = await openBrowser()
  try {
    const context = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
    const page = await context.newPage()
    await page.route('**/*', route => {
      const request = route.request()
      const url = new URL(request.url())
      return url.origin === searchOrigin && request.resourceType() === 'document'
        ? route.continue() : route.abort()
    })
    const target = new URL('/html/', searchOrigin)
    target.searchParams.set('q', query)
    const result = await page.goto(target.href, { waitUntil: 'domcontentloaded', timeout: 18000 })
    if (await page.locator('#challenge-form, form[action*="anomaly"], .anomaly-modal').count() ||
        [403, 429, 503].includes(result?.status() ?? 0)) {
      throw new WebSearchError('Поисковик ограничил автоматический поиск. Попробуйте позже или выберите Tavily.')
    }
    if (!result?.ok() || new URL(page.url()).origin !== searchOrigin) throw new WebSearchError('Поисковик не вернул страницу результатов.')
    const hrefs = await page.locator('.result__title a.result__a').evaluateAll(anchors =>
      anchors.map(anchor => anchor.getAttribute('href') ?? ''))
    if (!hrefs.length && !await page.locator('.no-results, .result--no-result').count()) {
      throw new WebSearchError('Не удалось прочитать страницу результатов поисковика.')
    }
    const urls = Array.from(new Set(hrefs.map(searchResultUrl).filter((url): url is string => Boolean(url)))).slice(0, 8)
    if (!urls.length) return []

    const downloads = await Promise.allSettled(urls.map(downloadPublicPage))
    const reader = await browser.newContext({ javaScriptEnabled: false, offline: true, serviceWorkers: 'block' })
    await reader.route('**/*', route => route.abort())
    const readerPage = await reader.newPage()
    const sources = []
    for (const result of downloads) {
      if (result.status !== 'fulfilled' || !result.value) continue
      const extracted = await readerPage.evaluate(html => {
        const doc = new DOMParser().parseFromString(html, 'text/html')
        const main = doc.querySelector('main, article, [role=main]') ?? doc.body
        main?.querySelectorAll('script, style, noscript, nav, footer, iframe, svg').forEach(node => node.remove())
        main?.querySelectorAll('p, div, li, br, h1, h2, h3, h4, td, th').forEach(node => {
          node.before(' ')
          node.after(' ')
        })
        return { title: doc.title, raw_content: main?.textContent?.replace(/\s+/gu, ' ').trim().slice(0, 16000) ?? '' }
      }, result.value.html)
      if (extracted.raw_content) sources.push({ ...extracted, url: result.value.url })
    }
    if (!sources.length) throw new WebSearchError('Ссылки найдены, но не удалось прочитать текст публичных страниц.')
    return sources
  } finally { await browser.close() }
}

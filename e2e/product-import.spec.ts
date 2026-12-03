import { expect, test } from '@playwright/test'

test('previews Confluence Word headings and preserves the competitor column of a table', async ({ page }) => {
  const html = '<html><body><h2>Сканирование</h2><p>Учёт устройств</p><table><tr><th>Функция</th><th>Демо</th><th>Конкурент</th></tr><tr><td>Экспорт</td><td>В планах</td><td>Доступно</td></tr></table></body></html>'
  const encoded = Array.from(Buffer.from(html), byte => '=' + byte.toString(16).padStart(2, '0')).join('')
  const mime = [
    'MIME-Version: 1.0', 'Content-Type: multipart/related;', ' boundary="kit"', '', '--kit',
    'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: quoted-printable', '',
    encoded, '--kit--', '',
  ].join('\r\n')
  await page.goto('/products/import')
  await page.locator('input[type=file]').setInputFiles({
    name: 'example.doc', mimeType: 'application/msword', buffer: Buffer.from(mime),
  })
  await page.getByText('Извлечённый текст', { exact: false }).click()
  await page.getByText('Сканирование', { exact: true }).click()
  await expect(page.locator('pre')).toContainText('Демо: В планах | Конкурент: Доступно')
})

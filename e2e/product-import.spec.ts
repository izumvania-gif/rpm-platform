import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { PrismaClient } from '@prisma/client'
import { DEFAULT_USER_ID } from '../lib/current-user'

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

test('restores a draft, edits its graph and saves the reviewed links', async ({ page }) => {
  const prisma = new PrismaClient()
  const key = randomBytes(32).toString('hex')
  const name = 'Graph Import ' + key.slice(0, 8)
  const filename = name + '.html'
  const item = (kind: string, label: string, links: string[] = []) => ({
    kind, name: label, description: 'Подробное описание', source: 'Тестовый сейл-кит', quote: label, links,
  })
  try {
    await prisma.productImportDraft.create({ data: {
      key, userId: DEFAULT_USER_ID, filename,
      progress: {
        phase: 'positioning', stage: 'claims', selected: [0], todo: [], done: 1, skipped: 0,
        data: { key, filename, name, description: '', items: [
          item('segment', 'Команды'), item('job', 'Учёт'), item('feature', 'Каталог', ['Учёт']),
          item('claim', 'Единый список', ['Каталог']),
        ] },
      },
    } })
    await page.goto('/products/import')
    await page.getByRole('button', { name: 'Открыть ' + filename }).click()
    await expect(page.getByRole('heading', { name: 'Обещания', exact: true })).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Описание записи' })).toBeHidden()
    await page.getByRole('button', { name: 'Исключить Единый список' }).click()
    await page.getByRole('button', { name: 'Отменить' }).click()
    await expect(page.getByRole('button', { name: 'Исключить Единый список' })).toBeVisible()
    for (const heading of ['Планы развития', 'Конкуренты и альтернативы', 'Материалы для продаж', 'Проверить связи']) {
      await page.getByRole('button', { name: 'Дальше', exact: true }).click()
      await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible()
    }
    await expect(page.getByText('Нет связи с сегментом')).toBeVisible()
    await expect(page.getByText('Единый список', { exact: true })).toBeVisible()
    await page.getByLabel('Редактировать связи записи').selectOption({ label: 'Задача клиента · Учёт' })
    await page.getByRole('checkbox', { name: 'Команды' }).check()
    await expect(page.getByText('Нет связи с сегментом')).toHaveCount(0)
    await page.getByRole('button', { name: 'Дальше', exact: true }).click()
    await page.getByRole('button', { name: 'Создать продукт' }).click()
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()

    const product = await prisma.product.findFirstOrThrow({
      where: { userId: DEFAULT_USER_ID, name },
      include: { jtbds: { include: { segments: true, features: { include: { rtbs: true } } } } },
    })
    expect(product.jtbds).toMatchObject([{
      title: 'Учёт', segments: [{ name: 'Команды' }], features: [{ name: 'Каталог', rtbs: [{ statement: 'Единый список' }] }],
    }])
  } finally {
    await prisma.productImportDraft.deleteMany({ where: { key, userId: DEFAULT_USER_ID } })
    await prisma.product.deleteMany({ where: { userId: DEFAULT_USER_ID, name } })
    await prisma.$disconnect()
  }
})

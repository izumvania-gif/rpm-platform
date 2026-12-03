import { expect, test } from '@playwright/test'

test.use({ storageState: { cookies: [], origins: [] } })

test('the standard workspace shows the decision overview and four work sections', async ({ page }) => {
  await page.goto('/')
  const nav = page.locator('header nav')
  for (const name of ['Обзор', 'Сегменты', 'Джобы', 'Гипотезы', 'Обещания']) {
    await expect(nav.getByRole('link', { name, exact: true })).toBeVisible()
  }
  await expect(nav.getByRole('link', { name: 'Фичи', exact: true })).toHaveCount(0)
  await expect(nav.getByRole('link', { name: 'База знаний' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Расширенный режим' })).toBeVisible()

  const response = await page.goto('/features')
  expect(response?.ok()).toBe(true)
  await expect(nav.getByRole('link', { name: 'Фичи', exact: true })).toHaveCount(0)
})

test('advanced mode persists across navigation and can be turned off', async ({ page }) => {
  await page.goto('/')
  const nav = page.locator('header nav')
  await page.getByRole('button', { name: 'Расширенный режим' }).click()
  await expect(nav.getByRole('link', { name: 'База знаний' })).toBeVisible()
  await page.reload()
  await expect(nav.getByRole('link', { name: 'Фичи', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Обычный режим' }).click()
  await expect(nav.getByRole('link', { name: 'Фичи', exact: true })).toHaveCount(0)
  await expect(nav.getByRole('link', { name: 'Обещания', exact: true })).toBeVisible()
})

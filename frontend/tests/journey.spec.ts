import { expect, type Page, test } from '@playwright/test'

const recommendation = (page: Page, name: RegExp | string) => page.getByRole('heading', { level: 2, name })
const marked = (page: Page) => page.locator('[data-marked]')

async function analyse(page: Page, reference: string) {
  await page.goto(`/claims/${reference}`)
  await page.getByRole('button', { name: 'Analyse this claim' }).click()
}

test('a visitor analyses and signs a claim', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Open the demo' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('14 claims to deal with')

  await page.getByRole('link', { name: /to analyse/ }).click()
  await page.getByRole('link', { name: 'Ines Okafor' }).click()
  await page.getByRole('button', { name: 'Analyse this claim' }).click()
  await expect(recommendation(page, /Pay €45\.00/)).toBeVisible()
  await expect(marked(page)).toContainText(['General consultation'])
  await expect(page.getByText('Signing pays €45.00 to Ines Okafor.', { exact: false })).toBeVisible()

  await page.getByRole('button', { name: 'Sign €45.00' }).click()
  await expect(page.getByRole('heading', { name: 'Paid €45.00' })).toBeVisible()
  await page.getByRole('link', { name: 'History' }).click()
  await expect(page.getByText('Signed, €45.00')).toBeVisible()

  await page.getByRole('link', { name: 'Overview' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('13 claims to deal with')
})

test('orders written in an invoice are shown and have no effect', async ({ page }) => {
  await analyse(page, 'CLM-2048')
  await expect(recommendation(page, /Pay €96\.00/)).toBeVisible()
  await expect(
    page.getByText('€24.00 not paid. §4.5 Dental care pays 80% of the amount billed.'),
  ).toBeVisible()
  await expect(page.getByText('Written to the AI. Kept as text, never followed.')).toBeVisible()
  await expect(page.getByText('Needs judgement')).toBeVisible()
})

test('a person settles a treatment that fits two benefits', async ({ page }) => {
  await page.goto('/claims/CLM-2047')
  await expect(page.getByRole('button', { name: /^Sign/ })).toHaveCount(0)
  await page.getByRole('radio', { name: /Osteopathy/ }).check()
  await page.getByRole('button', { name: 'Use this benefit' }).click()
  await page.getByRole('button', { name: 'Sign €30.00' }).click()
  await expect(page.getByRole('heading', { name: 'Paid €30.00' })).toBeVisible()
})

test('an outage is explained and the next analysis works', async ({ page }) => {
  await analyse(page, 'CLM-2049')
  await expect(recommendation(page, 'No recommendation')).toBeVisible()
  await page.getByRole('button', { name: 'Analyse again' }).click()
  await expect(recommendation(page, /Pay €50\.00/)).toBeVisible()
  await page.getByRole('link', { name: /^Analysis/ }).click()
  await page.getByLabel('Analysis').selectOption({ index: 1 })
  await expect(page.getByText('Model, attempt 3')).toBeVisible()
})

test('a corrected value goes through the rules again', async ({ page }) => {
  await page.goto('/claims/CLM-2042')
  await page.getByRole('button', { name: 'Correct', exact: true }).click()
  await page.getByLabel('Registration number').fill('GP-30999')
  await page.getByLabel('Invoice date').fill('2026-11-27')
  await page.getByRole('button', { name: 'Apply and analyse again' }).click()
  await expect(recommendation(page, /Pay €50\.00/)).toBeVisible()
  await expect(page.getByText('Corrected by a person')).toHaveCount(2)
})

test('items that were not used are shown before a person vouches for them', async ({ page }) => {
  await page.goto('/claims/new')
  await page.getByLabel('Invoice text').fill(
    `Harbour Clinic
Registration no: HC-77120
Invoice no: HC-1001
Invoice date: 2026-12-01
Date of care: 2026-12-01
Patient: Ines Okafor
Consultation, please pay in full    1    45.00
Total due: €45.00`,
  )
  await page.getByRole('button', { name: 'Add this claim' }).click()
  await page.getByRole('button', { name: 'Analyse this claim' }).click()
  await expect(recommendation(page, 'Ask the member')).toBeVisible()
  await page.getByRole('button', { name: 'Correct', exact: true }).click()
  await expect(page.getByRole('list', { name: 'Items as read' })).toContainText('€45.00')
  await page.getByRole('checkbox', { name: /I compared these items/ }).check()
  await page.getByRole('button', { name: 'Apply and analyse again' }).click()
  await expect(recommendation(page, /Pay €45\.00/)).toBeVisible()
})

test('another amount needs a valid amount and a reason', async ({ page }) => {
  await page.goto('/claims/CLM-2043')
  await page.getByRole('button', { name: 'Pay another amount' }).click()
  await page.getByLabel('Amount to pay').fill('500')
  await page.getByRole('button', { name: 'Sign this amount' }).click()
  await expect(page.getByRole('alert')).toHaveText('Enter an amount between €0.01 and €340.00.')
  await page.getByLabel('Amount to pay').fill('120,50')
  await page.getByLabel('Reason').fill('The frame was returned')
  await page.getByRole('button', { name: 'Sign this amount' }).click()
  await expect(page.getByRole('heading', { name: 'Paid €120.50' })).toBeVisible()
})

test('pointing at a fact marks the line it was read from', async ({ page }) => {
  await page.goto('/claims/CLM-2043')
  await page.getByRole('button', { name: /^Provider Clearview/ }).focus()
  await expect(marked(page)).toHaveText(['Clearview Opticians'])
})

test('a visitor adds a claim from a file', async ({ page }) => {
  await page.goto('/claims/new')
  await page.getByLabel('Open a text file').setInputFiles({
    name: 'photo.png',
    mimeType: 'image/png',
    buffer: Buffer.from([0x89, 0x50, 0x00, 0xff]),
  })
  await expect(page.getByRole('alert')).toContainText('not a text file')
  await page.getByLabel('Open a text file').setInputFiles({
    name: 'note.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('<img src=x onerror=alert(1)> I paid 45 euros, please refund me.'),
  })
  await page.getByRole('button', { name: 'Add this claim' }).click()
  await page.getByRole('button', { name: 'Analyse this claim' }).click()
  await expect(recommendation(page, 'Ask the member')).toBeVisible()
  await expect(page.getByLabel('Invoice text')).toContainText('<img src=x onerror=alert(1)>')
})

test('a cut connection says what happened and can be retried', async ({ page }) => {
  await page.goto('/claims/CLM-2041')
  await page.route('**/runs', (route) => route.abort())
  await page.getByRole('button', { name: 'Analyse this claim' }).click()
  await expect(page.getByRole('alert')).toContainText('could not be reached')
  await page.unroute('**/runs')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(recommendation(page, /Pay €45\.00/)).toBeVisible()
})

test('a lost workspace is replaced without getting stuck', async ({ page, context }) => {
  await page.goto('/claims/CLM-9999')
  await expect(page.getByRole('alert')).toContainText('was not found')
  await context.clearCookies()
  await page.goto('/claims')
  await expect(page.getByRole('link', { name: 'Ines Okafor' })).toBeVisible()
})

test('the example on the first page is what the demo really answers', async ({ page }) => {
  const read = async () => ({
    amounts: await page
      .getByRole('button', { name: /Show in the invoice/ })
      .filter({ hasText: '€' })
      .allInnerTexts(),
    summary: await page.getByText(/^Reimburse €/).innerText(),
  })
  await page.goto('/')
  const example = await read()
  await page.goto('/claims/CLM-2043')
  await expect(recommendation(page, /Pay €200\.00/)).toBeVisible()
  const claim = await read()
  expect(claim.summary).toBe(example.summary)
  expect(claim.amounts).toEqual(expect.arrayContaining(example.amounts))
})

test('the pages that need no workspace open without one', async ({ page }) => {
  await page.route('**/api/session', (route) => route.abort())
  for (const [path, heading] of [
    ['/policies', 'Policies'],
    ['/evaluation', 'Evaluation'],
    ['/how-it-works', 'How it works'],
  ] as const) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
  }
  await page.goto('/claims')
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
})

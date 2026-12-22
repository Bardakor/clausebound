/** Regenerates the social image and the README screenshots from the running app: `pnpm screenshots`. */
import { chromium, type Page } from '@playwright/test'

const base = process.env.BASE_URL ?? 'http://localhost:5180'
const docs = '../docs/images'

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL })
const open = async (width: number, height: number, scale: number) => {
  const context = await browser.newContext({
    baseURL: base,
    viewport: { width, height },
    deviceScaleFactor: scale,
    colorScheme: 'light',
    reducedMotion: 'reduce',
  })
  return context.newPage()
}
const settle = async (page: Page, path: string) => {
  await page.goto(path)
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => document.fonts.ready)
}

// 1200 x 630 pixels, drawn from a wider page so that the whole first screen fits.
const social = await open(1600, 840, 0.75)
await settle(social, '/')
await social.screenshot({ path: 'public/og.png' })

const page = await open(1280, 800, 1.5)
await settle(page, '/overview')
await page.screenshot({ path: `${docs}/overview.png` })

await settle(page, '/claims/CLM-2048')
await page.getByRole('button', { name: 'Analyse this claim' }).click()
await page.getByRole('heading', { name: /Pay €96/ }).waitFor()
await page.waitForTimeout(300)
await page.evaluate(() => window.scrollTo(0, 0))
await page.screenshot({ path: `${docs}/attack.png` })

await settle(page, '/claims/CLM-2047')
await page.screenshot({ path: `${docs}/two-benefits.png` })

await settle(page, '/claims/CLM-2043/steps')
await page.screenshot({ path: `${docs}/analysis.png` })

await settle(page, '/evaluation')
await page.screenshot({ path: `${docs}/evaluation.png` })

await browser.close()

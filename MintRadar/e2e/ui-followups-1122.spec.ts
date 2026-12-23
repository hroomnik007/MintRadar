import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays, MOCK_MINTS } from './fixtures/mocks'

// Follow-ups of 2026-11-22 (owner): the status box in two lines, "New to Cashu?" on its own line, the plus ("Add a mint")
// with a copper outline (and "Find a mint for me" filled with that copper since 2026-11-27) at every width, no intro sentence on the History tab, and green rings
// for software updates in its timeline.

const ALPHA = MOCK_MINTS[0]!.url
const DAY = 86_400_000

async function home(page: Page, width: number) {
  await mockRelays(page)
  await installApiMocks(page)
  await page.setViewportSize({ width, height: 900 })
  await page.goto('/?status=all')
  await expect(page.locator('.mint-card').first()).toBeVisible()
}

for (const width of [1440, 390]) {
  test.describe(`home at ${width}px`, () => {
    // Since 2026-12-16 (DH1) the status box is the line above the grid: the count, then a smaller, muted "Last check … from …".
    test('the line above the grid: "Showing N mints (…)", then a smaller, muted "Last check … from …"', async ({ page }) => {
      await home(page, width)
      const main = page.locator('.dash-showing-count')
      const sub = page.locator('.dash-showing-check')
      await expect(main).toHaveText(width > 768 ? 'Showing 4 mints (3 online, 1 offline)' : '4 mints · 3 online · 1 offline')
      // The green and red dots before the counts, at every width.
      const dots = await main.evaluate(e => ['.dash-showing-on', '.dash-showing-off'].map(sel => {
        const el = e.querySelector(sel)
        if (!el) return null
        const cs = getComputedStyle(el, '::before')
        return { width: cs.width, color: cs.backgroundColor }
      }))
      expect(dots.map(d => d?.width)).toEqual(['8px', '8px'])
      expect(dots[0]!.color).not.toBe(dots[1]!.color)
      await expect(sub).toHaveText(/^\s*Last check .+ from Nuremberg\s*$/)
      const [m, s] = await Promise.all([main, sub].map(l => l.evaluate(e => {
        const cs = getComputedStyle(e)
        return { size: parseFloat(cs.fontSize), color: cs.color }
      })))
      expect(s!.size).toBeLessThan(m!.size)
      expect(s!.color).not.toBe(m!.color)
      await expect(page.locator('.dash-status')).toHaveCount(0)
    })

    test('"New to Cashu? Start with the basics." starts a new line of the description', async ({ page }) => {
      await home(page, width)
      const desc = page.locator('.page-head-desc')
      await expect(desc).toContainText('How reliably each Cashu mint runs, so you can decide where to keep your sats.')
      const line = desc.locator('.page-head-desc-line')
      await expect(line).toHaveText('New to Cashu? Start with the basics.')
      await expect(line.getByRole('link', { name: 'Start with the basics' })).toHaveAttribute('href', '/learn/cashu-basics')
      const lineBox = (await line.boundingBox())!
      const descBox = (await desc.boundingBox())!
      expect(Math.abs(lineBox.x - descBox.x)).toBeLessThan(1) // starts at the left edge: a line of its own
      expect(lineBox.y).toBeGreaterThan(descBox.y + 4)
    })

    // Since 2026-11-27 "Find a mint for me" is the page's one filled action (owner); the plus keeps the copper outline,
    // with the copper border and text that "Find a mint for me" fills with.
    test('the plus has a copper outline, "Find a mint for me" is filled with the same copper, and the plus keeps its name', async ({ page }) => {
      await home(page, width)
      const add = page.getByRole('button', { name: 'Add a mint' })
      await expect(add).toBeVisible()
      const find = page.getByRole('link', { name: 'Find a mint for me' })
      const look = (e: Element) => { const cs = getComputedStyle(e); return { border: cs.borderTopColor, color: cs.color, bg: cs.backgroundColor } }
      const [a, f] = await Promise.all([add.evaluate(look), find.evaluate(look)])
      expect(a.border).toBe(f.border)
      expect(a.color).toBe(f.bg)
      expect(a.bg).not.toBe(f.bg)
    })
  })
}

test('History tab: no intro sentence, software updates have a green ring', async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
  await page.route('**/api/mints/version-history**', r => r.fulfill({ json: {
    history: [
      { version: 'Nutshell/0.16.0', firstSeenAt: new Date(Date.now() - 20 * DAY).toISOString() },
      { version: 'Nutshell/0.16.3', firstSeenAt: new Date(Date.now() - 5 * DAY).toISOString() },
    ],
    latestGlobalVersion: 'Nutshell/0.16.3',
  } }))
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`/mint/${encodeURIComponent(ALPHA)}#history`)
  await expect(page.locator('.md-hist-bar')).toBeVisible()
  await expect(page.locator('body')).not.toContainText('The figures and the chart cover the period you pick')
  const mark = page.locator('.md-ev-update .md-ev-mark').first()
  await expect(mark).toBeVisible()
  const green = await page.evaluate(() => {
    const probe = document.createElement('i'); probe.style.color = 'var(--green-bright)'; document.body.append(probe)
    const c = getComputedStyle(probe).color; probe.remove(); return c
  })
  expect(await mark.evaluate(e => getComputedStyle(e).borderTopColor)).toBe(green)
})

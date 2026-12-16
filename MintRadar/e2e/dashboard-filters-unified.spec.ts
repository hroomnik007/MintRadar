// Dashboard Filters panel v3 (headers report, owner-approved 2026-12-16): Status and Method share ONE segmented-control
// style, Unit / Software / Hide are drawn checkboxes in one style; desktop = two columns (Status, Method, Reliability |
// Unit, Software, Hide), phones = one column in the order Status, Unit, Method, Software, Reliability, Hide.
// The F2 row pins of this file went with the old layout (git history).
import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays, MOCK_KNOWN_MINTS } from './fixtures/mocks'

const base = MOCK_KNOWN_MINTS[0]
const m = (method: string, unit = 'sat') => ({ method, unit, min_amount: 1, max_amount: 1000 })
const mk = (name: string, version: string | null, over: Record<string, unknown> = {}) => ({
  ...base,
  url: `https://${name.toLowerCase()}.mint.example`, name: `${name} Mint`,
  online: true, degraded: false, archived: false, units: ['sat'], reliabilityScore: 80, version,
  nutsLimits: { '4': {}, '5': {} },
  mintMethods: ['bolt11', 'bolt12', 'onchain', 'paypal', 'venmo'].map(x => m(x)), meltMethods: [m('bolt11')],
  ...over,
})
// Four software options (Nutshell, CDK-Mintd, Nutshell-CF, LekMint) and three methods (paypal and venmo are never options): the longest texts the panel shows today.
const mints = [
  mk('Alpha', 'Nutshell/0.16.3'), mk('Bravo', 'Nutshell/0.17.0'), mk('Charlie', 'cdk-mintd/0.9.1'), mk('Delta', 'cdk-mintd/0.9.2'),
  mk('Echo', 'Nutshell-CF/0.1'), mk('Foxtrot', 'Nutshell-CF/0.2'), mk('Golf', 'LekMint/1.0'),
]

async function open(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 })
  await mockRelays(page)
  await installApiMocks(page)
  await page.route('**/api/mints/known', r => r.fulfill({ json: mints }))
  await page.goto('/')
  await page.locator('.filter-btn').click()
  await expect(page.locator('.filter-panel')).toBeVisible()
  await expect(page.locator('.filter-software-chip')).toHaveCount(4)
}

const tops = (page: Page, sels: string[]) => Promise.all(sels.map(async s => (await page.locator(s).first().boundingBox())!))

for (const width of [1440, 390]) {
  test.describe(`one style per kind of control at ${width}px`, () => {
    test('Status and Method segments share height, option font, radius and padding', async ({ page }) => {
      await open(page, width)
      const rows = await page.evaluate(() => [...document.querySelectorAll('.fp-seg')].map(el => {
        const o = getComputedStyle(el.querySelector('.filter-seg-opt')!)
        return { h: el.getBoundingClientRect().height, font: `${o.fontSize} ${o.fontWeight} ${o.fontFamily}`, r: getComputedStyle(el).borderRadius, pad: `${o.paddingLeft} ${o.paddingRight}` }
      }))
      expect(rows).toHaveLength(2)
      expect(rows[1]).toEqual(rows[0])
    })

    test('every checkbox row (Unit, Software, Hide) shares one font of at least 12px and one height', async ({ page }) => {
      await open(page, width)
      const rows = await page.evaluate(() => [...document.querySelectorAll('.fp-check')].map(el => {
        const c = getComputedStyle(el)
        return { font: `${c.fontSize} ${c.fontWeight}`, h: Math.round(el.getBoundingClientRect().height), px: parseFloat(c.fontSize) }
      }))
      expect(rows.length).toBe(3 + 4 + 2)
      for (const r of rows) {
        expect(r.px).toBeGreaterThanOrEqual(12)
        expect(r.font).toBe(rows[0]!.font)
        expect(r.h).toBe(rows[0]!.h)
      }
    })
  })
}

test('1440px: two columns; Status, Method, Reliability left and Unit, Software, Hide right, in reading order', async ({ page }) => {
  await open(page, 1440)
  const [status, method, rel, unit, sw, hide] = await tops(page, ['.fp-col:nth-child(1) .fp-group:nth-child(1)', '.fp-col:nth-child(1) .fp-group:nth-child(2)', '.fp-col:nth-child(1) .fp-group:nth-child(3)', '.filter-unit-chip', '.filter-software-chip', '.filter-outdated-check'])
  expect(status!.y).toBeLessThan(method!.y)
  expect(method!.y).toBeLessThan(rel!.y)
  expect(unit!.y).toBeLessThan(sw!.y)
  expect(sw!.y).toBeLessThan(hide!.y)
  expect(unit!.x).toBeGreaterThan(status!.x + status!.width / 2)
  await expect(page.locator('.fp-col:nth-child(1) .fp-label')).toHaveText(['Status', 'Method', 'Reliability'])
  await expect(page.locator('.fp-col:nth-child(2) .fp-label')).toHaveText(['Unit', 'Software', 'Hide'])
})

test('390px: one column in the order Status, Unit, Method, Software, Reliability, Hide; the foot is Reset + Show', async ({ page }) => {
  await open(page, 390)
  await expect(page.locator('.fp-label')).toHaveText(['Status', 'Unit', 'Method', 'Software', 'Reliability', 'Hide'])
  const labels = await page.locator('.fp-label').evaluateAll(els => els.map(e => e.getBoundingClientRect().top))
  for (let k = 1; k < labels.length; k++) expect(labels[k]!).toBeGreaterThan(labels[k - 1]!)
  await expect(page.locator('.fp-foot button')).toHaveText(['Reset', /^Show \d+ mints?$/])
})

for (const width of [390, 360, 320]) {
  test(`no horizontal overflow and no clipped option text at ${width}px`, async ({ page }) => {
    await open(page, width)
    const r = await page.evaluate(() => {
      const panel = document.querySelector('.filter-panel')!.getBoundingClientRect()
      return {
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        outside: [...document.querySelectorAll('.filter-panel *')].filter(e => e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().right > panel.right + 0.5).map(e => e.className),
        clipped: [...document.querySelectorAll('.filter-seg-opt')].filter(o => o.scrollWidth > o.clientWidth + 0.5).map(o => o.textContent),
      }
    })
    expect(r.page).toBeLessThanOrEqual(0)
    expect(r.outside).toEqual([])
    expect(r.clipped).toEqual([])
  })
}

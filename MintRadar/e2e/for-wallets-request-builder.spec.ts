import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays } from './fixtures/mocks'
import { DOC_WIDTHS, recordHosts, expectNoHorizontalOverflow, expectBoxesInsideViewport } from './fixtures/docPage'
import { WALLET_API_BASE, WALLET_EXAMPLES } from '../src/constants/forWalletsPage'

// /for-wallets "Build a request" (components/WalletRequestBuilder.tsx): state only, no storage, a request only on Run.

const BARE = `${WALLET_API_BASE}/wallets/mints`
const builder = (page: Page) => page.locator('.wg-builder')
const curlPre = (page: Page) => page.locator('pre[aria-label="Request builder: curl"]')
const fetchPre = (page: Page) => page.locator('pre[aria-label="Request builder: fetch"]')
const moreBtn = (page: Page) => builder(page).getByRole('button', { name: /More options/ })

test.beforeEach(async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
})

async function open(page: Page, width = 1440): Promise<void> {
  await page.setViewportSize({ width, height: 900 })
  await page.goto('/for-wallets#request-builder')
  await expect(page.getByRole('heading', { level: 2, name: 'Build a request' })).toBeVisible()
  await builder(page).getByRole('button', { name: 'Reset' }).click() // the form opens with the first starting point
}
const showTab = (page: Page, name: string) => builder(page).getByRole('tab', { name, exact: true }).click()

async function selectEverything(page: Page): Promise<void> {
  if ((await moreBtn(page).getAttribute('aria-expanded')) === 'false') await moreBtn(page).click()
  for (const c of await builder(page).locator('.wg-chip input[type=checkbox]').all()) {
    await c.evaluate(el => el.scrollIntoView({ block: 'center' })) // not under the bar that stays at the bottom on phones
    await c.check({ force: true })
  }
  for (const c of await builder(page).locator('.wg-check input[type=checkbox]').all()) await c.check()
  await builder(page).getByRole('radio', { name: 'SAT' }).check({ force: true })
}

test.describe('Request builder on /for-wallets', () => {
  test('sits right after Quick start, with one h2 and no new h1', async ({ page }) => {
    await open(page)
    const ids = await page.locator('h2[id]').evaluateAll(els => els.map(e => e.id))
    expect(ids.indexOf('request-builder')).toBe(ids.indexOf('quick-start') + 1)
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
    await expect(builder(page).getByRole('heading')).toHaveCount(0)
    await expect(curlPre(page)).toHaveText(`curl -s "${BARE}"`)
  })

  for (const width of DOC_WIDTHS) {
    test(`no horizontal overflow at ${width}px, collapsed, expanded and with everything selected`, async ({ page }) => {
      await open(page, width)
      await expectNoHorizontalOverflow(page, `builder collapsed ${width}px`)
      await moreBtn(page).click()
      await expectNoHorizontalOverflow(page, `builder expanded ${width}px`)
      await selectEverything(page)
      await builder(page).getByLabel(/Changed since/).fill('2026-10-20T10:00:00+02:00')
      await builder(page).getByLabel(/Max input fee/).fill('1000000')
      await builder(page).getByLabel(/^Max results/).fill('200')
      await expectNoHorizontalOverflow(page, `builder everything selected ${width}px`)
      await expectBoxesInsideViewport(page, '.wg-builder, .wg-builder .doc-code', width)
      const m = await page.locator('.wg-builder .doc-code-pre').evaluateAll(els => els.map(e => getComputedStyle(e).overflowX))
      expect(m).toEqual(['auto', 'auto'])
      await expect(builder(page).getByRole('button', { name: 'Run', exact: true })).toHaveCount(1) // beside the request, or in the bar on phones
    })
  }

  test('Max results has no spin buttons, the slider has no box around it, hints are visible; no Other unit', async ({ page }) => {
    await open(page)
    await moreBtn(page).click()
    await expect(builder(page).getByLabel(/Other unit/)).toHaveCount(0)
    await expect(builder(page).getByText('How many mints to return, 1 to 200 (default 100).')).toBeVisible()
    await expect(builder(page).getByText(/^true: online, scored, not a test mint/)).toBeVisible()
    await expect(builder(page).getByText(/^Only mints whose public data/)).toBeVisible()
    const limit = builder(page).getByLabel(/^Max results/)
    expect(await limit.evaluate(el => getComputedStyle(el).getPropertyValue('appearance') || getComputedStyle(el).webkitAppearance)).toBe('textfield')
    await limit.press('ArrowUp')
    await expect(limit).toHaveValue('1')
    const range = builder(page).getByLabel(/Minimum score/)
    await range.fill('40')
    expect(await range.evaluate(el => (el as HTMLElement).style.getPropertyValue('--wg-fill'))).toBe('40%')
    expect(await range.evaluate(el => getComputedStyle(el).borderTopWidth)).toBe('0px')
    expect((await range.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await page.keyboard.press('Tab')
    await page.keyboard.press('Shift+Tab')
    expect(await range.evaluate(el => el.matches(':focus-visible'))).toBe(true)
  })

  test('More options expands and collapses with the mouse and the keyboard', async ({ page }) => {
    await open(page)
    const btn = moreBtn(page)
    const panel = page.locator(`#${await btn.getAttribute('aria-controls')}`)
    await expect(btn).toHaveAttribute('aria-expanded', 'false')
    await expect(panel).toBeHidden()
    await btn.click()
    await expect(btn).toHaveAttribute('aria-expanded', 'true')
    await expect(panel).toBeVisible()
    await btn.click()
    await expect(panel).toBeHidden()
    await btn.focus()
    await page.keyboard.press('Enter')
    await expect(panel).toBeVisible()
    await page.keyboard.press('Space')
    await expect(panel).toBeHidden()
    await expect(btn).toBeFocused()
  })

  test('selecting options changes both code blocks, and the counter follows', async ({ page }) => {
    await open(page)
    await builder(page).getByRole('radio', { name: 'SAT' }).check({ force: true })
    await builder(page).getByLabel(/Minimum score/).fill('80')
    await expect(curlPre(page)).toHaveText(WALLET_EXAMPLES.find(e => e.id === 'list-curl')!.code)
    await expect(fetchPre(page)).toHaveText(WALLET_EXAMPLES.find(e => e.id === 'list-fetch')!.code)
    await builder(page).getByRole('checkbox', { name: /NUT-11/ }).check({ force: true })
    await builder(page).getByRole('radio', { name: 'bolt11' }).check({ force: true })
    await expect(curlPre(page)).toContainText('unit=sat&minScore=80&nuts=11&method=bolt11')
    await expect(fetchPre(page)).toContainText('unit=sat&minScore=80&nuts=11&method=bolt11')
    await moreBtn(page).click()
    await builder(page).getByRole('checkbox', { name: /Offline/ }).check()
    await expect(moreBtn(page)).toContainText('(1 set)')
    await expect(curlPre(page)).toContainText('includeOffline=true')
    await builder(page).getByLabel(/^Max results/).fill('500')
    await expect(builder(page).getByText('A field with an error is left out of the request.')).toBeVisible()
    await expect(builder(page).getByText(/limit must be an integer from 1 to 200/)).toBeVisible()
    await expect(curlPre(page)).not.toContainText('limit=')
    await builder(page).getByRole('button', { name: 'Reset' }).click()
    await expect(curlPre(page)).toHaveText(`curl -s "${BARE}"`)
    await expect(moreBtn(page)).toHaveAttribute('aria-expanded', 'false')
  })

  test('each Copy button copies exactly the visible snippet', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await open(page)
    await builder(page).getByRole('radio', { name: 'USD' }).check({ force: true })
    await builder(page).getByLabel(/Minimum score/).fill('55')
    for (const [tab, title, pre] of [['curl', 'Request builder: curl', curlPre(page)], ['JavaScript', 'Request builder: fetch', fetchPre(page)]] as const) {
      await showTab(page, tab)
      const shown = (await pre.textContent())!
      expect(shown).toContain('unit=usd&minScore=55')
      const button = page.getByRole('button', { name: `Copy: ${title}` })
      await button.click()
      await expect(button).toHaveText('Copied')
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(shown)
    }
  })

  test('Pretty-print with jq changes only the curl block and Copy copies the snippet with the suffix', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await open(page)
    const box = builder(page).getByRole('checkbox', { name: 'Pretty-print with jq' })
    await expect(box).not.toBeChecked()
    const fetchBefore = await fetchPre(page).textContent()
    await builder(page).getByRole('radio', { name: 'USD' }).check({ force: true })
    await box.check()
    await expect(curlPre(page)).toHaveText(`curl -s "${BARE}?unit=usd" | jq .`)
    await expect(fetchPre(page)).toHaveText(fetchBefore!.replace(BARE, `${BARE}?unit=usd`))
    const button = page.getByRole('button', { name: 'Copy: Request builder: curl' })
    await button.click()
    await expect(button).toHaveText('Copied')
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`curl -s "${BARE}?unit=usd" | jq .`)
    await box.uncheck()
    await expect(curlPre(page)).toHaveText(`curl -s "${BARE}?unit=usd"`)
  })

  for (const width of DOC_WIDTHS) {
    test(`no horizontal overflow at ${width}px with Pretty-print with jq on`, async ({ page }) => {
      await open(page, width)
      await builder(page).getByRole('checkbox', { name: 'Pretty-print with jq' }).check()
      await selectEverything(page)
      await builder(page).getByLabel(/Changed since/).fill('2026-10-20T10:00:00+02:00')
      await expect(curlPre(page)).toContainText('| jq .')
      await expectNoHorizontalOverflow(page, `builder with jq ${width}px`)
      await expectBoxesInsideViewport(page, '.wg-builder, .wg-builder .doc-code', width)
      expect(await curlPre(page).evaluate(el => getComputedStyle(el).overflowX)).toBe('auto')
    })
  }

  test('the Pretty-print checkbox is reachable by keyboard after the curl block', async ({ page }) => {
    await open(page)
    const copyCurl = page.getByRole('button', { name: 'Copy: Request builder: curl' })
    await copyCurl.focus()
    await page.keyboard.press('Tab') // the scrollable <pre>
    await page.keyboard.press('Tab')
    const box = builder(page).getByRole('checkbox', { name: 'Pretty-print with jq' })
    await expect(box).toBeFocused()
    expect(await box.evaluate(el => el.matches(':focus-visible'))).toBe(true)
    expect((await box.locator('xpath=ancestor::label').boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await page.keyboard.press('Space')
    await expect(box).toBeChecked()
    await expect(curlPre(page)).toHaveText(`curl -s "${BARE}" | jq .`)
    await page.keyboard.press('Tab')
    await expect(builder(page).getByRole('link', { name: 'How often to fetch' })).toBeFocused()
  })

  test('Tab order follows the visual order of the form', async ({ page }) => {
    await open(page)
    // Start on the first control (the Unit group) and record every stop until the link after the code.
    await builder(page).getByRole('radio', { name: 'Any' }).first().focus()
    const name = () => page.evaluate(() => {
      const el = document.activeElement as HTMLInputElement & HTMLElement
      const label = el.labels?.[0]?.textContent ?? el.getAttribute('aria-label') ?? el.textContent ?? ''
      return `${el.tagName.toLowerCase()}|${el.type ?? ''}|${label.trim().replace(/\s+/g, ' ')}`
    })
    const seen = [await name()]
    for (let i = 0; i < 60 && !/How often to fetch$/.test(seen[seen.length - 1]!); i++) {
      await page.keyboard.press('Tab')
      seen.push(await name())
    }
    const at = (re: RegExp) => seen.findIndex(s => re.test(s))
    const order = [/^input\|radio\|Any/, /^input\|range\|Minimum score/, /^input\|checkbox\|04 Mint/, /^input\|checkbox\|29 Batched/,
      /^input\|radio\|(Any|bolt11)/, /^input\|checkbox\|Offline/, /^button\|.*More options/, /^button\|.*Reset$/, /^button\|.*Run$/,
      /^button\|.*Copy URL: the request/, /^button\|.*curl$/, /^button\|.*Copy: Request builder: curl/, /^pre\|/, /^input\|checkbox\|Pretty-print/, /^a\|/]
    let last = -1
    for (const re of order) {
      const from = seen.findIndex((x, k) => k > last && re.test(x))
      expect(from, `${re} after position ${last} in ${JSON.stringify(seen)}`).toBeGreaterThan(last)
      last = from
    }
    expect(at(/More options/)).toBeLessThan(at(/Reset$/))
    // The focus ring is the keyboard one.
    expect(await page.evaluate(() => document.activeElement!.matches(':focus-visible'))).toBe(true)
    // A collapsed panel adds no tab stops: nothing between More options and Reset.
    expect(seen.slice(at(/More options/) + 1, at(/Reset$/))).toEqual([])
  })

  test('no request leaves the app and none goes to the API; nothing is stored', async ({ page }) => {
    const rec = recordHosts(page)
    const apiCalls: string[] = []
    page.on('request', r => { if (new URL(r.url()).pathname.startsWith('/api/')) apiCalls.push(new URL(r.url()).pathname) })
    await open(page)
    await page.waitForLoadState('networkidle')
    const before = apiCalls.length
    const hostsBefore = rec.hosts().length
    await selectEverything(page)
    await builder(page).getByLabel(/^Max results/).fill('500')
    await builder(page).getByRole('button', { name: 'Reset' }).click()
    await page.waitForLoadState('networkidle')
    expect(rec.hosts()).toEqual(['localhost:5173'])
    expect(rec.hosts().length).toBe(hostsBefore)
    expect(apiCalls.slice(before)).toEqual([])
    expect(apiCalls.filter(p => p.startsWith('/api/v1/wallets') || p.startsWith('/api/wallets'))).toEqual([])
    const stored = await page.evaluate(() => ({ l: Object.keys(localStorage).filter(k => /wg|builder|request/i.test(k)), s: Object.keys(sessionStorage).filter(k => /wg|builder|request/i.test(k)) }))
    expect(stored).toEqual({ l: [], s: [] })
    expect(new URL(page.url()).search).toBe('')
  })

  test('the section shows no undefined, NaN or null', async ({ page }) => {
    await open(page)
    await selectEverything(page)
    const text = (await builder(page).innerText())
    expect(text).not.toMatch(/\bundefined\b|\bNaN\b|\bnull\b/)
    const snippets = [await curlPre(page).textContent(), await fetchPre(page).textContent()].join('\n')
    expect(snippets).not.toMatch(/\bundefined\b|\bNaN\b/)
  })

  for (const width of [390, 1440]) {
    test(`Run sends the built request once and shows the answer at ${width}px`, async ({ page }) => {
      const asked: string[] = []
      await page.route('**/api/v1/wallets/mints**', r => {
        asked.push(new URL(r.request().url()).pathname + new URL(r.request().url()).search)
        return r.fulfill({ json: { methodology: 19, count: 8, total: 8, truncated: false, mints: Array.from({ length: 8 }, (_, i) => ({ url: `https://m${i}.example`, name: `Mint ${i}`, status: 'online', score: 95 - i, uptime30dPct: 100 })) } })
      })
      await open(page, width)
      await builder(page).getByRole('button', { name: 'For Nutzaps' }).click()
      const run = builder(page).getByRole('button', { name: 'Run', exact: true })
      await expect(run).toBeInViewport()
      expect(asked).toEqual([])
      await run.click()
      await expect(builder(page).getByRole('tab', { name: 'Result · 8' })).toHaveAttribute('aria-selected', 'true')
      expect(asked).toEqual(['/api/v1/wallets/mints?unit=sat&nuts=11,12'])
      await expect(builder(page).getByText('Mint 0', { exact: true })).toBeInViewport()
      await expect(builder(page).getByText('3 more in the answer')).toBeVisible()
      await expectNoHorizontalOverflow(page, `builder with a result ${width}px`)
      await showTab(page, 'JSON')
      await expect(builder(page).getByText('Shortened to the first of 8 mints.')).toBeVisible()
      await expectNoHorizontalOverflow(page, `builder with JSON ${width}px`)
    })
  }
})

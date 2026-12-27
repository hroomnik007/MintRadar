import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays } from './fixtures/mocks'
import { layoutReady, resize } from './fixtures/settle'

// The layout of /tools (owner, 2026-12-26): a list of the tools with one open beside it; on one column (<= 900 px) each
// tool opens under its own row. docs/claude/tools-page.md ("Page layout and shared controls").

const IDS = ['pick', 'token', 'stuck-payment', 'payment-request'] as const
const row = (page: Page, id: string) => page.getByTestId(`tool-pick-${id}`)

async function open(page: Page, width: number, path = '/tools') {
  await mockRelays(page)
  await installApiMocks(page)
  await resize(page, width, 844)
  await page.goto(path)
  await expect(row(page, 'pick')).toBeVisible()
  await layoutReady(page)
}
async function expectOpen(page: Page, id: string | null) {
  for (const other of IDS) {
    await expect(page.locator(`#${other}`)).toBeVisible({ visible: other === id })
    await expect(row(page, other)).toHaveAttribute('aria-expanded', String(other === id))
  }
}
const box = async (page: Page, sel: string) => (await page.locator(sel).boundingBox())!

for (const w of [1440, 901]) {
  test(`${w}px: the list on the left, the open tool on the right, both from the same line`, async ({ page }) => {
    await open(page, w)
    await expectOpen(page, 'pick')
    const heights: number[] = []
    for (const id of IDS) {
      await row(page, id).click()
      await expectOpen(page, id)
      const tool = await box(page, `#${id}`)
      const rows = await Promise.all(IDS.map(i => row(page, i).boundingBox()))
      expect(tool.x).toBeGreaterThan(rows[0]!.x + rows[0]!.width)
      expect(Math.abs(rows[0]!.y - tool.y - 10), 'the list starts with the tool (10 px inside its panel)').toBeLessThanOrEqual(1)
      for (let i = 1; i < rows.length; i++) expect(rows[i]!.y).toBeGreaterThanOrEqual(rows[i - 1]!.y + rows[i - 1]!.height)
      heights.push(rows[3]!.y + rows[3]!.height - rows[0]!.y)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    }
    expect(Math.max(...heights) - Math.min(...heights), 'a taller tool does not stretch the list').toBeLessThanOrEqual(1)
    // Beside the list one tool is always open.
    await row(page, 'payment-request').click()
    await expectOpen(page, 'payment-request')
  })
}

for (const w of [900, 390, 320]) {
  test(`${w}px: one column, all tools start closed; one opens under its place in the list and can be closed`, async ({ page }) => {
    await open(page, w)
    await expectOpen(page, null)
    await row(page, 'payment-request').click()
    await expectOpen(page, 'payment-request')
    await expect(page.locator('#payment-request .tool-title')).toBeInViewport()
    expect((await box(page, '#payment-request')).y).toBeGreaterThan((await row(page, 'stuck-payment').boundingBox())!.y)
    const chevron = (await row(page, 'payment-request').boundingBox())!
    expect(chevron.width).toBeGreaterThanOrEqual(44)
    expect(chevron.height).toBeGreaterThanOrEqual(44)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    await row(page, 'payment-request').click()
    await expectOpen(page, null)
    await row(page, 'token').click()
    await expectOpen(page, 'token')
  })
}

for (const w of [900, 390]) {
  test(`${w}px: a tap anywhere on a closed row opens the tool, anywhere on the open header closes it, the content and the ⓘ do not`, async ({ page }) => {
    await open(page, w)
    for (const id of IDS) {
      const closed = (await row(page, id).boundingBox())!
      for (const at of ['corner', 'title', 'edge'] as const) {
        await row(page, id).click({ position: { x: closed.width / 2, y: 4 } })
        await expectOpen(page, id)
        const card = await box(page, `#${id} .tool-card`)
        const title = await box(page, `#${id} .tool-title`)
        // Inside the 1 px border: the top left corner of the card, the title's text, the free space left of the chevron.
        if (at === 'corner') await page.mouse.click(card.x + 6, card.y + 6)
        else if (at === 'title') await page.mouse.click(title.x + 30, title.y + title.height / 2)
        else await page.mouse.click(card.x + card.width - 60, title.y + 4)
        await expectOpen(page, null)
      }
    }
    await row(page, 'token').click()
    await page.locator('#token .tool-title button').click()
    await expect(page.getByRole('tooltip')).toBeVisible()
    await expectOpen(page, 'token')
    await page.locator('#token .token-input').click()
    const card = await box(page, '#token .tool-card')
    await page.mouse.click(card.x + card.width / 2, card.y + card.height - 4)
    await expectOpen(page, 'token')
  })
}

test('1280px: a click on the header of the open tool does nothing', async ({ page }) => {
  await open(page, 1280)
  await page.locator('#pick .tool-title').click()
  await expectOpen(page, 'pick')
})

test('390px: a link to a tool opens it, also the first one', async ({ page }) => {
  for (const id of ['pick', 'stuck-payment'] as const) {
    await page.goto('about:blank')
    await open(page, 390, `/tools#${id}`)
    await expectOpen(page, id)
  }
})

test('the tool open on a desktop stays open when the window becomes narrow', async ({ page }) => {
  await open(page, 1280)
  await expectOpen(page, 'pick')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(row(page, 'token')).toBeVisible()
  await expectOpen(page, 'pick')
})

test('what was typed in a tool is still there after a look at another one', async ({ page }) => {
  await open(page, 1280, '/tools#stuck-payment')
  await page.getByRole('textbox', { name: 'Quote ID' }).fill('abc12345')
  await row(page, 'token').click()
  await row(page, 'stuck-payment').click()
  await expect(page.getByRole('textbox', { name: 'Quote ID' })).toHaveValue('abc12345')
})

test('the address follows the open tool: a reload keeps it, a changed anchor opens its tool, Back leaves the page', async ({ page }) => {
  await open(page, 1280)
  await page.goto('/')
  await page.goto('/tools')
  await row(page, 'token').click()
  await expect(page).toHaveURL(/\/tools#token$/)
  await page.reload()
  await expectOpen(page, 'token')
  await page.evaluate(() => { window.location.hash = 'stuck-payment' })
  await expectOpen(page, 'stuck-payment')
  await page.goBack()
  await page.goBack()
  await expect(page).toHaveURL('http://localhost:5173/')
})

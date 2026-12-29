import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays, MOCK_MINTS, MOCK_KNOWN_MINTS } from './fixtures/mocks'

// The audit row of the Reliability Score breakdown (25 points, from cashu.info's 7-day attributed failures):
// its text, its displayed points for every band and every neutral case, and that the score shown next to the
// breakdown is the sum of the displayed parts. The texts of some cases are also pinned in
// mint-detail-audit-freshness.spec.ts; this spec adds the points and the sum.
// Rules under test (shared/auditScore.ts): fewer than 10 swaps = neutral 12.5; detail older than 168 h = neutral;
// no detail = neutral; otherwise error rate blamed/total: 0 -> 25, <1% -> 20, <5% -> 15, <15% -> 10, <30% -> 5, else 0
// (methodology 12). More than half of at least 10 swaps blamed caps the whole score at 49 and shows a red note.

const ALPHA = MOCK_MINTS[0]!.url
const H = 3_600_000
const D = 24 * H
const ago = (ms: number) => new Date(Date.now() - ms).toISOString()

async function openBreakdown(page: Page, audit: { total: number | null; blamed: number | null; fetchedAt: string | null; more?: Record<string, unknown> }) {
  await mockRelays(page)
  await installApiMocks(page)
  // reliabilityScore: null makes the page compute the score from the same parts it displays (a server value
  // would be shown as-is and could not be compared with the parts).
  const rows = MOCK_KNOWN_MINTS.map((m, i) => (i === 0
    ? { ...m, reliabilityScore: null, auditCzTotal: audit.total, auditCzBlamed: audit.blamed, auditCzFetchedAt: audit.fetchedAt, ...audit.more }
    : m))
  await page.route('**/api/mints/known', route => route.fulfill({ json: rows }))
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`/mint/${encodeURIComponent(ALPHA)}`)
  const panel = page.locator('.md-reliability-panel')
  await expect(panel.getByText('Audit reliability (25%)')).toBeVisible()
  return panel
}

/** Reads the five displayed "points/max" values and the score next to them, in one tick (the live probe can still
 *  change a part while the page settles, so the parts and the total must come from the same render). */
async function readParts(panel: ReturnType<Page['locator']>) {
  const { scores, gauge } = await panel.evaluate(el => ({
    scores: Array.from(el.querySelectorAll('.rb-row-score')).map(e => e.textContent ?? ''),
    // the strip's score (the side panel's gauge went with the 2026-11-19 redesign)
    gauge: (document.querySelector('[data-testid="md-summary-score"] .md-sc-value') as HTMLElement | null)?.innerText ?? '',
  }))
  expect(scores).toHaveLength(5)
  const parts = scores.map(s => {
    const m = /^(\d+(?:\.\d+)?)\/(\d+)$/.exec(s.trim())
    expect(m, `"${s}" is points/max`).not.toBeNull()
    return { points: Number(m![1]), max: Number(m![2]) }
  })
  const total = Number(gauge.replace('%', ''))
  return { parts, total }
}

const auditRow = (panel: ReturnType<Page['locator']>) => panel.locator('.rb-row', { hasText: 'Audit reliability (25%)' })

interface Case {
  name: string
  audit: { total: number | null; blamed: number | null; fetchedAt: string | null }
  detail: string
  points: number
  display: string
  note?: string
}

// A scored row carries no detail line, only the "x / y" display.
const SCORED = ''
const TOO_FEW = 'Not enough audit data yet (fewer than 10 swaps in the last 7 days): neutral'

const CASES: Case[] = [
  { name: 'no failures attributed: full 25 points', audit: { total: 100, blamed: 0, fetchedAt: ago(H) }, detail: SCORED, points: 25, display: '100 / 100' },
  { name: 'under 1% attributed (1 of 200): 20 points', audit: { total: 200, blamed: 1, fetchedAt: ago(H) }, detail: SCORED, points: 20, display: '199 / 200' },
  { name: 'under 5% attributed (2 of 100): 15 points', audit: { total: 100, blamed: 2, fetchedAt: ago(H) }, detail: SCORED, points: 15, display: '98 / 100' },
  { name: 'under 15% attributed (10 of 100): 10 points', audit: { total: 100, blamed: 10, fetchedAt: ago(H) }, detail: SCORED, points: 10, display: '90 / 100' },
  { name: '30% or more attributed (30 of 100): 0 points (methodology 12)', audit: { total: 100, blamed: 30, fetchedAt: ago(H) }, detail: SCORED, points: 0, display: '70 / 100' },
  { name: '15% to below 30% attributed (20 of 100): 5 points', audit: { total: 100, blamed: 20, fetchedAt: ago(H) }, detail: SCORED, points: 5, display: '80 / 100' },
  { name: 'exactly 10 swaps is still scored', audit: { total: 10, blamed: 0, fetchedAt: ago(H) }, detail: SCORED, points: 25, display: '10 / 10' },
  { name: 'fewer than 10 swaps (9): neutral 12.5 and the "not enough" text', audit: { total: 9, blamed: 0, fetchedAt: ago(H) }, detail: TOO_FEW, points: 12.5, display: 'neutral' },
  { name: 'no detail stored: neutral 12.5', audit: { total: null, blamed: null, fetchedAt: null }, detail: 'No audit data: neutral', points: 12.5, display: 'neutral' },
  { name: 'detail 30 hours old: still scored, note "data 1 day old"', audit: { total: 100, blamed: 0, fetchedAt: ago(30 * H) }, detail: SCORED, points: 25, display: '100 / 100', note: 'data 1 day old' },
  { name: 'detail 5 days old: still scored, note "data 5 days old"', audit: { total: 100, blamed: 2, fetchedAt: ago(5 * D + H) }, detail: SCORED, points: 15, display: '98 / 100', note: 'data 5 days old' },
  { name: 'detail older than 168 hours: neutral 12.5, no note', audit: { total: 100, blamed: 0, fetchedAt: ago(8 * D) }, detail: 'Audit data older than 7 days: neutral', points: 12.5, display: 'neutral' },
]

test.describe('Reliability breakdown: audit row', () => {
  for (const c of CASES) {
    test(c.name, async ({ page }) => {
      const panel = await openBreakdown(page, c.audit)
      const row = auditRow(panel)
      if (c.detail) await expect(row.locator('.rb-row-detail')).toHaveText(c.detail)
      else await expect(row.locator('.rb-row-detail')).toHaveCount(0)
      await expect(row.locator('.rb-row-display')).toHaveText(c.display)
      await expect(row.locator('.rb-row-score')).toHaveText(`${c.points}/25`)
      if (c.note) await expect(row.locator('.rb-row-note')).toHaveText(c.note)
      else await expect(row.locator('.rb-row-note')).toHaveCount(0)
      await expect(panel.getByTestId('md-rb-capnote')).toHaveCount(0)

      // The score beside the breakdown is the (rounded, capped) sum of the five displayed parts, once the page has
      // settled (the live probe may still update a part right after the first render).
      const mismatch = async () => {
        const { parts, total } = await readParts(panel)
        return total - Math.min(100, Math.round(parts.reduce((a, p) => a + p.points, 0)))
      }
      await expect.poll(mismatch, { message: 'the score equals the rounded sum of the displayed parts' }).toBe(0)
      const { parts, total } = await readParts(panel)
      expect(parts.map(p => p.max)).toEqual([40, 25, 15, 15, 5])
      const sum = parts.reduce((a, p) => a + p.points, 0)
      expect(total).toBe(Math.min(100, Math.round(sum)))
    })
  }
})

test.describe('Reliability breakdown: failed-swaps cap (methodology 12, 15)', () => {
  test('7 of 12 swaps blamed: red note under the Audit row, score capped at 39, link opens the Audit tab', async ({ page }) => {
    const panel = await openBreakdown(page, { total: 12, blamed: 7, fetchedAt: ago(H) })
    await expect(auditRow(panel).locator('.rb-row-score')).toHaveText('0/25')
    const note = panel.getByTestId('md-rb-capnote')
    await expect(note).toContainText("7 of 12 test swaps failed on the mint's side in the last 7 days.")
    await expect(note).toContainText('the score is capped at 39')
    await expect(panel.getByTestId('rb-audit-cap-line')).toHaveCount(0) // said once (owner 2026-12-28)
    // The score beside the breakdown is the capped sum, once the page has settled.
    const capped = async () => {
      const { parts, total } = await readParts(panel)
      return total - Math.min(39, Math.round(parts.reduce((a, p) => a + p.points, 0)))
    }
    await expect.poll(capped, { message: 'the score equals the sum of the parts capped at 39' }).toBe(0)
    await note.getByRole('button', { name: 'See them on Audit' }).click()
    await expect(page).toHaveURL(/#audit$/)
  })

  test('methodology 16: no withdrawal of 24 through in 28 days: the note names them, score capped at 39', async ({ page }) => {
    const panel = await openBreakdown(page, { total: 14, blamed: 6, fetchedAt: ago(H), more: { auditCzLongBlamed: 24, auditCzLongTotal: 62, auditCzLongDays: 28, auditCzLongWithdrawals: 24, auditCzLongWithdrawalsOk: 0 } })
    await expect(panel.getByTestId('md-rb-capnote')).toContainText('0 of 24 test withdrawals succeeded in the last 28 days.')
    await expect.poll(async () => (await readParts(panel)).total).toBe(39)
  })

  test('the stored cap is said once: by the red note, or by its own line when the live data gives no note', async ({ page }) => {
    const scoreBreakdown = {
      uptime: { points: 40, max: 40 }, audit: { points: 0, max: 25 }, nuts: { points: 12, max: 15 }, version: { points: 15, max: 15 },
      contact: { points: 5, max: 5 }, auditCap: { points: -33, cap: 39 }, newMintCap: { points: 0, cap: 75 }, sum: 39,
    }
    const more = { reliabilityScore: 39, scoreBreakdown }
    let panel = await openBreakdown(page, { total: 12, blamed: 7, fetchedAt: ago(H), more })
    await expect(panel.getByTestId('md-rb-capnote')).toBeVisible()
    await expect(panel.getByTestId('rb-audit-cap-line')).toHaveCount(0)
    panel = await openBreakdown(page, { total: 12, blamed: 6, fetchedAt: ago(H), more })
    await expect(panel.getByTestId('rb-audit-cap-line')).toHaveText('Failed-swaps cap: -33 (score capped at 39)')
    await expect(panel.getByTestId('md-rb-capnote')).toHaveCount(0)
  })

  test('exactly half blamed (6 of 12): 0 points but no cap and no note', async ({ page }) => {
    const panel = await openBreakdown(page, { total: 12, blamed: 6, fetchedAt: ago(H) })
    await expect(auditRow(panel).locator('.rb-row-score')).toHaveText('0/25')
    await expect(panel.getByTestId('md-rb-capnote')).toHaveCount(0)
  })
})

test.describe('Reliability breakdown: own quote check (methodology 13)', () => {
  const breakdown = (quotes: { ok: number; total: number } | null, auditPoints: number) => ({
    uptime: { points: 40, max: 40 }, audit: { points: auditPoints, max: 25 }, nuts: { points: 12, max: 15 },
    version: { points: 15, max: 15 }, contact: { points: 5, max: 5 }, auditCap: { points: 0, cap: 49 },
    ...(quotes ? { auditQuotes: quotes } : {}), newMintCap: { points: 0, cap: 75 }, sum: Math.round(72 + auditPoints),
  })
  async function open(page: Page, audit: { total: number | null; blamed: number | null; fetchedAt: string | null }, quotes: { ok: number; total: number } | null, auditPoints: number) {
    await mockRelays(page)
    await installApiMocks(page)
    const rows = MOCK_KNOWN_MINTS.map((m, i) => (i === 0
      ? { ...m, reliabilityScore: Math.round(72 + auditPoints), scoreBreakdown: breakdown(quotes, auditPoints), auditCzTotal: audit.total, auditCzBlamed: audit.blamed, auditCzFetchedAt: audit.fetchedAt }
      : m))
    await page.route('**/api/mints/known', route => route.fulfill({ json: rows }))
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/mint/${encodeURIComponent(ALPHA)}`)
    const panel = page.locator('.md-reliability-panel')
    await expect(panel.getByText('Audit reliability (25%)')).toBeVisible()
    return panel
  }

  test('no cashu.info data: the row shows the own check and an amber note says why', async ({ page }) => {
    const panel = await open(page, { total: null, blamed: null, fetchedAt: null }, { ok: 14, total: 14 }, 18)
    const row = auditRow(panel)
    await expect(row.locator('.rb-row-score')).toHaveText('18/25')
    await expect(row).toContainText('own check · 14 / 14')
    await expect(row).not.toContainText('No audit data')
    const note = panel.getByTestId('md-rb-quotenote')
    await expect(note).toContainText('cashu.info has no data for this mint.')
    await expect(note).toContainText('the mint answered 14 of 14 deposit and withdrawal quotes in the last 7 days (nothing was paid). A quote check can earn at most 18 of 25.')
    await expect(page.locator('.md-limited-data')).toHaveCount(0)
  })

  test('stale cashu.info data: the note names its age', async ({ page }) => {
    const panel = await open(page, { total: 100, blamed: 0, fetchedAt: ago(9 * D + H) }, { ok: 13, total: 14 }, 12)
    await expect(auditRow(panel).locator('.rb-row-score')).toHaveText('12/25')
    await expect(panel.getByTestId('md-rb-quotenote')).toContainText('cashu.info data is 9 days old.')
  })

  test('a stored score without the quote record shows no quote note', async ({ page }) => {
    const panel = await open(page, { total: null, blamed: null, fetchedAt: null }, null, 12.5)
    await expect(panel.getByTestId('md-rb-quotenote')).toHaveCount(0)
    await expect(auditRow(panel)).toContainText('No audit data')
  })
})

import { test, expect } from '@playwright/test'
import { installApiMocks, mockRelays, MOCK_KNOWN_MINTS } from './fixtures/mocks'

// Software in Use → SoftwareModal drill-down (version list → mint list).
// Replaced the inline accordion that used to expand inside the panel; these
// tests pin the two levels, the back step, and that closing works from either
// level. Fixture data yields one software (Nutshell) with 3 online mints on
// versions 0.20.0 / 0.16.0 / 0.15.0 (see e2e/fixtures/mocks.ts).

test.beforeEach(async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
  await page.goto('/stats')
  await expect(page.getByText('Software in Use')).toBeVisible()
})

const swRow = (page: import('@playwright/test').Page) => page.locator('.sw-row', { hasText: 'Nutshell' })
const modal = (page: import('@playwright/test').Page) => page.locator('.nut-modal')

// Review 2026-12-01 (M2): versions under one heading per release line, each version a button with a chevron.
const groupsOf = (page: import('@playwright/test').Page) => modal(page).locator('.stats-vgroup').evaluateAll(els => els.map(g => ({
  head: g.querySelector('.stats-vgroup-line')!.textContent,
  versions: Array.from(g.querySelectorAll('.stats-vrow-ver')).map(v => v.textContent),
})))
const versionRow = (page: import('@playwright/test').Page, v: string) => modal(page).locator('.stats-vrow', { has: page.locator('.stats-vrow-ver', { hasText: new RegExp(`^${v.replace(/\./g, '\\.')}$`) }) })

test('clicking a software row opens the version list in a modal', async ({ page }) => {
  await expect(modal(page)).toHaveCount(0)

  await swRow(page).click()

  await expect(modal(page)).toBeVisible()
  await expect(modal(page).locator('.nut-modal-title')).toHaveText('Nutshell')
  await expect(modal(page).locator('.nut-modal-count')).toHaveText('3 online mints, 3 versions')

  // 0.20 is the fixture latest; 0.16 and 0.15 are two or more minor versions behind: outdated. No badge per version.
  expect(await groupsOf(page)).toEqual([
    { head: '0.20 · current line', versions: ['0.20.0'] },
    { head: '0.16 · outdated', versions: ['0.16.0'] },
    { head: '0.15 · outdated', versions: ['0.15.0'] },
  ])
  await expect(modal(page).locator('.sw-badge')).toHaveCount(0)
  // Each version is a button that says where it goes (chevron), reachable with the keyboard.
  await expect(modal(page).locator('button.stats-vrow')).toHaveCount(3)
  await expect(modal(page).locator('.stats-vrow-chev')).toHaveCount(3)
  await expect(modal(page).locator('.nut-modal-foot1')).toHaveText('Outdated means two or more minor versions behind 0.20. Open a version to see its mints.')
})

test('the bars of all versions share one column and one scale', async ({ page }) => {
  await swRow(page).click()
  const bars = await modal(page).locator('.stats-vrow .stats-meter').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width)] }))
  expect(new Set(bars.map(b => b.join(','))).size).toBe(1)
})

test('lines follow the version distance, not the rank; four segments and pre-releases sort correctly', async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
  const L = { major: 0, minor: 21 }
  const mk = (i: number, version: string) => ({
    ...MOCK_KNOWN_MINTS[0], url: `https://v${i}.mint.example`, name: `V${i}`, online: true, degraded: false, version, softwareLatest: L,
  })
  const versions = ['Nutshell/0.19.2', 'Nutshell/0.20.3', 'Nutshell/0.21.0', 'Nutshell/0.20.3.1', 'Nutshell/0.17.0']
  await page.route('**/api/mints/known', r => r.fulfill({ json: versions.map((v, i) => mk(i, v)) }))
  await page.goto('/stats')
  await swRow(page).click()
  await expect(modal(page).locator('.stats-vrow')).toHaveCount(5)
  // newest first; 0.20.3.1 above 0.20.3; one minor behind is still full points, two or more is outdated
  expect(await groupsOf(page)).toEqual([
    { head: '0.21 · current line', versions: ['0.21.0'] },
    { head: '0.20 · one behind, full points', versions: ['0.20.3.1', '0.20.3'] },
    { head: '0.19 · outdated', versions: ['0.19.2'] },
    { head: '0.17 · outdated', versions: ['0.17.0'] },
  ])
})

test('a pre-release of the current line sits in that line below its stable release', async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
  const L = { major: 0, minor: 18 }
  const mk = (i: number, version: string) => ({
    ...MOCK_KNOWN_MINTS[0], url: `https://c${i}.mint.example`, name: `C${i}`, online: true, degraded: false, version, softwareLatest: L,
  })
  const versions = ['cdk-mintd/0.18.0-rc.1', 'cdk-mintd/0.18.1', 'cdk-mintd/0.18.0-rc.0', 'cdk-mintd/0.17.0-rc.3', 'cdk-mintd/0.19.0-rc.1']
  await page.route('**/api/mints/known', r => r.fulfill({ json: versions.map((v, i) => mk(i, v)) }))
  await page.goto('/stats')
  await page.locator('.sw-row', { hasText: 'cdk-mintd' }).click()
  // A line newer than the newest stable one (a pre-release) gets no line word.
  expect(await groupsOf(page)).toEqual([
    { head: '0.19', versions: ['0.19.0-rc.1'] },
    { head: '0.18 · current line', versions: ['0.18.1', '0.18.0-rc.1', '0.18.0-rc.0'] },
    { head: '0.17 · one behind, full points', versions: ['0.17.0-rc.3'] },
  ])
})

test('clicking a version drills down to the mint list in the same modal', async ({ page }) => {
  await swRow(page).click()
  await versionRow(page, '0.20.0').click()

  // Still exactly one modal — drill-down, not a second modal stacked on top
  await expect(modal(page)).toHaveCount(1)
  await expect(modal(page).locator('.nut-modal-title')).toHaveText('Nutshell 0.20.0')
  await expect(modal(page).locator('.nut-modal-count')).toHaveText('1 online mint')
  // M1/B3: the mint is a link row with its picture, the name and the score.
  const row = modal(page).getByRole('link', { name: /Delta Mint/ })
  await expect(row).toHaveAttribute('href', /^\/mint\//)
  await expect(row.locator('.stats-mrow-value')).toBeVisible()
  await expect(modal(page).locator('.nut-modal-foot1')).toHaveText('Highest score first. Offline mints are not counted.')
})

test('back button returns to the version list without closing the modal', async ({ page }) => {
  await swRow(page).click()
  await versionRow(page, '0.16.0').click()
  await expect(modal(page).locator('.nut-modal-title')).toHaveText('Nutshell 0.16.0')

  await modal(page).locator('.nut-modal-back').click()

  await expect(modal(page)).toBeVisible()
  await expect(modal(page).locator('.nut-modal-title')).toHaveText('Nutshell')
  await expect(modal(page).locator('.nut-modal-count')).toHaveText('3 online mints, 3 versions')
  await expect(modal(page).locator('.nut-modal-back')).toHaveCount(0)
})

test('closes from the version-list level', async ({ page }) => {
  await swRow(page).click()
  await expect(modal(page)).toBeVisible()

  await modal(page).locator('.nut-modal-close').click()
  await expect(modal(page)).toHaveCount(0)
})

test('closes from the mint-list level, from both the close button and overlay click', async ({ page }) => {
  // ✕ while drilled down
  await swRow(page).click()
  await versionRow(page, '0.20.0').click()
  await expect(modal(page).locator('.nut-modal-title')).toHaveText('Nutshell 0.20.0')
  await modal(page).locator('.nut-modal-close').click()
  await expect(modal(page)).toHaveCount(0)

  // Overlay click while drilled down
  await swRow(page).click()
  await versionRow(page, '0.20.0').click()
  await expect(modal(page).locator('.nut-modal-title')).toHaveText('Nutshell 0.20.0')
  await page.locator('.nut-modal-overlay').click({ position: { x: 5, y: 5 } })
  await expect(modal(page)).toHaveCount(0)
})

test('reopening after a drill-down starts back at the version list', async ({ page }) => {
  await swRow(page).click()
  await versionRow(page, '0.20.0').click()
  await modal(page).locator('.nut-modal-close').click()

  await swRow(page).click()
  await expect(modal(page).locator('.nut-modal-title')).toHaveText('Nutshell')
})

test('the Software in Use panel height is unaffected by opening the modal', async ({ page }) => {
  const panel = page.locator('.stats-panel', { hasText: 'Software in Use' }).first()
  const before = (await panel.boundingBox())!.height

  await swRow(page).click()
  await expect(modal(page)).toBeVisible()
  const whileOpen = (await panel.boundingBox())!.height

  await modal(page).locator('.nut-modal-close').click()
  await expect(modal(page)).toHaveCount(0)
  const after = (await panel.boundingBox())!.height

  expect(whileOpen).toBe(before)
  expect(after).toBe(before)
})

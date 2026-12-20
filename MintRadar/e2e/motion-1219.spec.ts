import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays } from './fixtures/mocks'
import { pickSort } from './fixtures/sortMenu'

// Motion from review 2026-12-19 (M3, M5). The other specs run with reduced motion (playwright.config.ts); this one turns
// it back on to check that the motion exists, and that reduced motion removes it.

const running = (page: Page, match: string) => page.evaluate(m => document.getAnimations().some(a => {
  const t = a.effect as KeyframeEffect | null
  const name = `${t?.target instanceof Element ? t.target.className : ''} ${t?.pseudoElement ?? ''}`
  return a.playState === 'running' && name.includes(m)
}), match)

async function home(page: Page, motion: 'reduce' | 'no-preference') {
  await page.emulateMedia({ reducedMotion: motion })
  await mockRelays(page)
  await installApiMocks(page)
  await page.goto('/?status=all')
  await expect(page.locator('.mint-card').first()).toBeVisible()
}

test('a dialog arrives with a short transition; with reduced motion it simply appears', async ({ page }) => {
  await home(page, 'no-preference')
  await page.locator('.submit-btn').click()
  await expect(page.locator('.submit-modal')).toBeVisible()
  expect(await running(page, 'submit-modal'), 'the dialog animates in').toBe(true)
  await page.keyboard.press('Escape')

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.locator('.submit-btn').click()
  await expect(page.locator('.submit-modal')).toBeVisible()
  expect(await running(page, 'submit-modal'), 'no animation with reduced motion').toBe(false)
})

test('a sort change moves the cards to their new place (one transition group per card)', async ({ page }) => {
  await home(page, 'no-preference')
  const cards = await page.locator('.mint-card').count()
  // Outside a transition a card has no view-transition-name (a named element would be its own stacking context).
  expect(await page.locator('.mint-card').first().evaluate(e => getComputedStyle(e).viewTransitionName)).toBe('none')
  const groups = page.evaluate(() => new Promise<number>(done => {
    const seen = new Set<string>()
    const tick = () => {
      for (const a of document.getAnimations()) {
        const p = (a.effect as KeyframeEffect | null)?.pseudoElement ?? ''
        const m = /::view-transition-group\((mc-[^)]+)\)/.exec(p)
        if (m) seen.add(m[1]!)
      }
      if (seen.size > 0 || performance.now() - start > 3000) done(seen.size); else requestAnimationFrame(tick)
    }
    const start = performance.now()
    tick()
  }))
  await pickSort(page, 'name')
  expect(await groups).toBe(cards)
})

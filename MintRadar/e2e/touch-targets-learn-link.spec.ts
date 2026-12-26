import { test, expect, type Page, type Locator } from '@playwright/test'
import { installApiMocks, mockRelays } from './fixtures/mocks'

// Owner review of 2026-11-29:
// 1. Touch targets of 44 x 44 px (coarse pointer; the visible boxes and the layout stay as they are):
//    the Learn back link (only the chevron shows on a phone), the ⓘ buttons on Stats and Tools, the watch star of a card.
// 2. Learn module 3 sends people to the same place as "Find a mint for me" on the home page: /tools#pick, where the
//    wizard card lights up and takes focus.

/** The real hit rectangle of an element, by probing elementFromPoint from its centre in each direction (follows ::before). */
async function hitRect(page: Page, selector: string, index = 0) {
  return page.locator(selector).nth(index).evaluate(el => {
    el.scrollIntoView({ block: 'center', inline: 'center' })
    const r = el.getBoundingClientRect()
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2
    const hit = (x: number, y: number) => { const t = document.elementFromPoint(x, y); return !!t && (t === el || el.contains(t)) }
    const ext = (dx: number, dy: number) => { let d = 0; while (d < 80 && hit(cx + dx * (d + 1), cy + dy * (d + 1))) d++; return d }
    const l = ext(-1, 0), rr = ext(1, 0), t = ext(0, -1), b = ext(0, 1)
    const box = { left: cx - l, right: cx + rr, top: cy - t, bottom: cy + b }
    // other controls (links, buttons, fields) whose own box the hit rectangle covers: the band must not sit on a neighbour
    const covers = Array.from(document.querySelectorAll('a[href], button, input, select, textarea, summary, [role=button], [role=tab]'))
      .filter(o => o !== el && !o.contains(el) && !el.contains(o))
      .filter(o => {
        const q = o.getBoundingClientRect()
        if (!q.width || !q.height) return false
        return Math.min(box.right, q.right) - Math.max(box.left, q.left) > 0.5 && Math.min(box.bottom, q.bottom) - Math.max(box.top, q.top) > 0.5
      })
      .map(o => `${o.tagName.toLowerCase()} "${(o.getAttribute('aria-label') ?? o.textContent ?? '').trim().slice(0, 30)}"`)
    return { w: Math.round(l + rr + 1), h: Math.round(t + b + 1), boxW: Math.round(r.width), boxH: Math.round(r.height), covers }
  })
}

const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)

test.beforeEach(async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
})

for (const width of [360, 390]) {
  test.describe(`touch, ${width}px`, () => {
    test.use({ viewport: { width, height: 844 }, hasTouch: true, isMobile: true })

    // S11 (UI/UX review 2026-12-16): the label shows on phones too ("‹ All modules"), so the link is wider than the chevron.
    test('Learn: the back link is 44 x 44 and shows its label', async ({ page }) => {
      for (const slug of ['cashu-basics', 'how-to-choose-a-mint']) {
        await page.goto(`/learn/${slug}`)
        const link = page.locator('.learn-back-link')
        await expect(link).toBeVisible()
        const r = await hitRect(page, '.learn-back-link')
        await expect(link).toContainText('All modules')
        expect(r.w, `${slug} width`).toBeGreaterThanOrEqual(44)
        expect(r.h, `${slug} height`).toBeGreaterThanOrEqual(44)
        expect(r.covers).toEqual([])
        expect(await noHorizontalScroll(page)).toBe(true)
        // a tap on the band, away from the chevron, still goes back to the module list
        const box = (await link.boundingBox())!
        await page.touchscreen.tap(box.x + 30, box.y + box.height / 2 + 12)
        await expect(page).toHaveURL(/\/learn$/)
      }
    })

    test('Stats: every ⓘ button is 44 x 44 and covers no neighbour', async ({ page }) => {
      await page.goto('/stats')
      const sel = 'button.info-tooltip:not(.info-tooltip--chip)'
      await expect(page.locator(sel).first()).toBeVisible()
      // The Stats sections render as their requests answer: wait for the count instead of reading it once after the
      // first ⓘ (that raced: 1 of ~30 runs saw only the first section, 2026-12-10).
      await expect.poll(() => page.locator(sel).count()).toBeGreaterThan(3)
      const n = await page.locator(sel).count()
      for (let i = 0; i < n; i++) {
        if (!(await page.locator(sel).nth(i).isVisible())) continue
        const r = await hitRect(page, sel, i)
        const label = await page.locator(sel).nth(i).getAttribute('aria-label')
        expect(r.boxW, `${label} box`).toBeLessThanOrEqual(30)
        expect(r.w, `${label} width`).toBeGreaterThanOrEqual(44)
        expect(r.h, `${label} height`).toBeGreaterThanOrEqual(44)
        expect(r.covers, `${label} covers`).toEqual([])
      }
      expect(await noHorizontalScroll(page)).toBe(true)
    })

    test('Tools: the ⓘ buttons are 44 x 44 and a tap at the edge of the band opens the note', async ({ page }) => {
      await page.goto('/tools')
      const sel = 'button.info-tooltip:not(.info-tooltip--chip)'
      await expect(page.locator(sel).first()).toBeVisible()
      const n = await page.locator(sel).count()
      expect(n).toBeGreaterThanOrEqual(2)
      for (let i = 0; i < n; i++) {
        if (!(await page.locator(sel).nth(i).isVisible())) continue
        const r = await hitRect(page, sel, i)
        const label = await page.locator(sel).nth(i).getAttribute('aria-label')
        expect(r.w, `${label} width`).toBeGreaterThanOrEqual(44)
        expect(r.h, `${label} height`).toBeGreaterThanOrEqual(44)
        expect(r.covers, `${label} covers`).toEqual([])
      }
      const first = page.locator(sel).first()
      // The loop scrolled down to the last ⓘ (the Stuck payment check made the page longer): bring the first one back.
      await first.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
      const b = (await first.boundingBox())!
      await page.touchscreen.tap(b.x + b.width / 2 + 20, b.y + b.height / 2) // 20px right of the centre: outside the 27px button, inside the band
      await expect(page.getByRole('tooltip')).toBeVisible()
      expect(await noHorizontalScroll(page)).toBe(true)
    })

    test('Home: the card ☆ and ⇄ are at least 44 x 44, do not overlap each other and leave the card name alone', async ({ page }) => {
      await page.goto('/')
      await expect(page.locator('.mint-card').first()).toBeVisible()
      const star = await hitRect(page, '.mint-card .card-star')
      expect(star.w).toBeGreaterThanOrEqual(44)
      expect(star.h).toBeGreaterThanOrEqual(44)
      expect(star.covers, 'the star band stays off the name link and the compare button').toEqual([])
      const cmp = await hitRect(page, '.mint-card .card-compare-btn')
      expect(cmp.w).toBeGreaterThanOrEqual(44)
      expect(cmp.h).toBeGreaterThanOrEqual(44)
      expect(cmp.covers).toEqual([])
      // the star's visible box is unchanged
      expect(star.boxW).toBeLessThanOrEqual(30)
      expect(await noHorizontalScroll(page)).toBe(true)
    })
  })
}

test.describe('mouse, 1440px: nothing grows', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('the ⓘ, the back link and the star keep their own size', async ({ page }) => {
    await page.goto('/stats')
    const info = await hitRect(page, 'button.info-tooltip:not(.info-tooltip--chip)')
    expect(info.w).toBeLessThanOrEqual(30)
    expect(info.h).toBeLessThanOrEqual(30)
    await page.goto('/learn/cashu-basics')
    const back = await hitRect(page, '.learn-back-link')
    expect(back.h).toBeLessThanOrEqual(32) // the 32px row of the back link (S11, 2026-12-16)
    await page.goto('/')
    await expect(page.locator('.mint-card').first()).toBeVisible()
    const star = await hitRect(page, '.mint-card .card-star')
    expect(star.w).toBeLessThanOrEqual(30)
    expect(await noHorizontalScroll(page)).toBe(true)
  })
})

/** The border colour once the highlight's 180 ms transition has ended (read mid-transition it is a blend that differs
 *  from run to run). The highlight lasts 2.8 s, so this reads it well before it fades. */
const settledBorder = (card: Locator) => card.evaluate(async e => {
  await Promise.all(e.getAnimations().map(a => a.finished.catch(() => undefined)))
  return getComputedStyle(e).borderColor
})

test.describe('Learn module 3 → Tools wizard', () => {
  for (const [label, viewport] of [['phone', { width: 390, height: 844 }], ['desktop', { width: 1440, height: 900 }]] as const) {
    test(`${label}: "Find a mint for me" opens /tools#pick and the wizard lights up and takes focus, like on the home page`, async ({ page }) => {
      await page.setViewportSize(viewport)
      await page.goto('/learn/how-to-choose-a-mint')
      const cta = page.locator('.learn-cta-btn')
      await expect(cta).toHaveText('Find a mint for me')
      await expect(cta).toHaveAttribute('href', '/tools#pick')
      await expect(page.locator('.learn-content')).not.toContainText('Best Mint Wizard')
      await cta.click()
      await expect(page).toHaveURL(/\/tools#pick$/)
      const pick = page.locator('#pick')
      await expect(pick).toHaveClass(/tool-anchor-hl/)
      await expect(pick).toBeFocused()
      await expect(pick.getByText('Find a mint for me')).toBeInViewport()
      // the same ring colour as from the home page
      const learnRing = await settledBorder(pick.locator('.tool-card'))

      await page.goto('/')
      await expect(page.locator('.mint-card').first()).toBeVisible()
      await page.getByRole('link', { name: 'Find a mint for me' }).click()
      await expect(page).toHaveURL(/\/tools#pick$/)
      await expect(page.locator('#pick')).toHaveClass(/tool-anchor-hl/)
      await expect(page.locator('#pick')).toBeFocused()
      expect(await settledBorder(page.locator('#pick .tool-card'))).toBe(learnRing)
      expect(await noHorizontalScroll(page)).toBe(true)
    })
  }
})

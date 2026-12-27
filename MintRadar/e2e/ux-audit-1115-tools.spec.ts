import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays, makeDleqMint, makeCashuTokenV4, serveMintInPage, MOCK_MINTS, MOCK_KNOWN_MINTS } from './fixtures/mocks'

// UI/UX audit fixes, Tools (2026-11-15): wizard results scrolled into view, segmented labels never broken mid-word,
// an unknown keyset warned about and the unspent line kept neutral unless the signatures verified, a neutral
// disabled primary button, and one latency per wizard row.

const MINT = MOCK_MINTS[0]!.url

async function openTools(page: Page, size: [number, number] = [1280, 900]) {
  await mockRelays(page)
  await installApiMocks(page)
  await page.setViewportSize({ width: size[0], height: size[1] })
  await page.goto('/tools#token')
  await expect(page.locator('.tool-title', { hasText: 'Token inspector' })).toBeVisible()
}

test.describe('Token inspector: how sure the spent line sounds', () => {
  const inspectAndCheck = async (page: Page, fx: ReturnType<typeof makeDleqMint>, token: string) => {
    await serveMintInPage(page, { ...fx, token }, { checkstate: 'UNSPENT' })
    await page.reload()
    await expect(page.locator('.tool-title', { hasText: 'Token inspector' })).toBeVisible()
    await page.locator('.token-input').fill(token)
    await page.getByRole('button', { name: 'Inspect token' }).click()
    await expect(page.getByTestId('token-verify-source')).toBeVisible({ timeout: 15_000 })
    await page.getByRole('button', { name: /Check if spent/ }).click()
    // Review 2026-11-28 (T1): the spent answer is the result block at the top.
    return page.locator('[data-testid="token-verdict"][data-checked="true"]')
  }

  test('verified signatures from a listed keyset: the green "not redeemed yet" line, no keyset warning', async ({ page }) => {
    await openTools(page)
    const fx = makeDleqMint(MINT, [{ amount: 1, dleq: 'valid' }, { amount: 2, dleq: 'valid' }])
    const line = await inspectAndCheck(page, fx, fx.token)
    await expect(line).toBeVisible({ timeout: 15_000 })
    // Second pass 2026-11-28: the spent state is its own chip, green only with confirmed signatures.
    await expect(page.getByTestId('token-spent-chip')).toHaveText('Not spent')
    await expect(page.getByTestId('token-spent-chip')).toHaveClass(/tvd-chip-ok/)
    await expect(page.getByTestId('token-sig-chip')).toHaveText('Signed by Alpha Mint')
    await expect(page.getByTestId('token-unknown-keyset')).toHaveCount(0)
  })

  test('no signature proofs: the unspent line is neutral and only says what the mint answered', async ({ page }) => {
    await openTools(page)
    const fx = makeDleqMint(MINT, [{ amount: 1, dleq: 'none' }, { amount: 2, dleq: 'none' }])
    const line = await inspectAndCheck(page, fx, fx.token)
    await expect(line).toBeVisible({ timeout: 15_000 })
    await expect(page.getByTestId('token-spent-chip')).toHaveText('Not spent')
    await expect(line).toContainText('The mint has not marked these coins as spent.')
    await expect(page.getByTestId('token-spent-chip')).toHaveClass(/tvd-chip-neutral/)
    await expect(line).toHaveClass(/tvd-neutral/)
    await expect(page.getByTestId('token-unknown-keyset')).toHaveCount(0)
  })

  test('a keyset the mint does not list: a prominent warning, and the unspent line stays neutral', async ({ page }) => {
    await openTools(page)
    const fx = makeDleqMint(MINT, [{ amount: 1, dleq: 'valid' }])
    // Proofs from keyset 009a1f293253e41e, which the fixture mint does not list.
    await inspectAndCheck(page, fx, makeCashuTokenV4(MINT, [1, 2]))
    const warn = page.getByTestId('token-unknown-keyset')
    await expect(warn).toBeVisible()
    await expect(warn).toContainText('This mint does not list keyset 009a1f293253e41e. The token may not come from this mint, or may be invalid.')
    await expect(page.getByTestId('token-spent-chip')).toHaveText('Not spent', { timeout: 15_000 })
    await expect(page.getByTestId('token-spent-chip')).not.toHaveClass(/tvd-chip-ok/)
    // Above the details table with the fee row.
    const wBox = (await warn.boundingBox())!
    const feeBox = (await page.getByTestId('token-claim-fee').boundingBox())!
    expect(wBox.y).toBeLessThan(feeBox.y)
    await expect(page.getByTestId('token-details')).not.toContainText(/trust/i)
  })
})

test('Inspect token is a normal copper button with an empty box; a click only puts the cursor in the box (review 2026-12-15 U1)', async ({ page }) => {
  await openTools(page)
  const btn = page.getByRole('button', { name: 'Inspect token' })
  await expect(btn).toBeEnabled()
  const empty = await btn.evaluate(el => { const cs = getComputedStyle(el); return { op: cs.opacity, bg: cs.backgroundColor, h: el.getBoundingClientRect().height } })
  expect(empty.op).toBe('1')
  const color = (v: string) => page.evaluate(x => { const d = document.createElement('div'); d.style.color = x; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c }, v)
  expect(empty.bg).toBe(await color('var(--action)'))
  await expect(page.getByText('Paste a token first.')).toBeVisible()
  await btn.click()
  await expect(page.locator('.token-input')).toBeFocused()
  await expect(page.locator('.token-details')).toHaveCount(0)
  await page.locator('.token-input').fill('cashuBxyz')
  await expect(page.getByText('Paste a token first.')).toHaveCount(0)
  expect(await btn.evaluate(el => el.getBoundingClientRect().height)).toBe(empty.h)
})

// ── Wizard ──
const base = MOCK_KNOWN_MINTS[0]!
const OLD = new Date(Date.now() - 400 * 86_400_000).toISOString()
const mk = (id: string, version: string, score: number) => ({ ...base, url: `https://${id}.mint.example`, name: `${id[0]!.toUpperCase()}${id.slice(1)} Mint`, version, reliabilityScore: score, discoveredAt: OLD, online: true, lastCheckedAt: new Date().toISOString(), units: ['sat'] })
const KNOWN = [mk('alpha', 'Nutshell/0.16.0', 92), mk('delta', 'cdk-mintd/0.9.1', 90), mk('echo', 'LekMint/0.17.0', 80), mk('foxtrot', 'Moksha/0.9.0', 70)]

// delays: how long each mint's /v1/info takes (ms, by mint id), so the measured latencies are far enough apart to
// rank the same way on every run. Without it every mint answers after 30 ms.
async function openWizard(page: Page, size: [number, number], delays: Record<string, number> = {}) {
  await mockRelays(page)
  await installApiMocks(page)
  await page.route('**/api/mints/known', r => r.fulfill({ json: KNOWN }))
  // The dev CSP blocks real mint fetches, so /v1/info is answered in the page (as in tools-wizard-b2.spec.ts).
  await page.addInitScript(delays => {
    const real = window.fetch.bind(window)
    window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      const m = /^https:\/\/([a-z]+)\.mint\.example\/v1\/info$/.exec(url)
      if (!m) return real(input, init)
      return new Promise<Response>(resolve => setTimeout(() => resolve(new Response(JSON.stringify({ name: 'Mint', nuts: {} }), { status: 200 })), delays[m[1]!] ?? 30))
    }
  }, delays)
  await page.setViewportSize({ width: size[0], height: size[1] })
  await page.goto('/tools#pick')
  await expect(page.getByRole('radio', { name: 'SAT', exact: true })).toBeVisible()
  await page.getByRole('radio', { name: 'SAT', exact: true }).click()
  await page.locator('.wizard-opt', { hasText: 'Small' }).click()
  await page.locator('.wizard-opt', { hasText: 'Reliable' }).click()
}

for (const size of [[390, 844], [1280, 800]] as [number, number][]) {
  test(`${size[0]}px: after Find my mint the results are scrolled into view and their heading has focus`, async ({ page }) => {
    await openWizard(page, size)
    await page.getByRole('button', { name: /Find my mint/ }).click()
    await expect(page.locator('.wizard-rec-row').first()).toBeVisible()
    await expect(page.getByTestId('wizard-results-heading')).toBeFocused()
    // Scrolled until the results sit just below the sticky navbar, or as far as the page goes.
    await expect.poll(async () => page.getByTestId('wizard-results').evaluate(el => {
      const top = el.getBoundingClientRect().top
      const nav = document.querySelector('.navbar')!.getBoundingClientRect().bottom
      const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2
      return (top >= nav && top <= nav + 24) || (atEnd && top >= nav && top <= window.innerHeight / 2)
    }), { timeout: 5000 }).toBe(true)
    const firstRow = (await page.locator('.wizard-rec-row').first().boundingBox())!
    expect(firstRow.y + firstRow.height).toBeLessThanOrEqual(size[1])
  })
}

// Each row says its latency once: in the reason line when speed was asked for, else in the meta line. The "why #1"
// line names a lead on speed without numbers (until 2026-12-13 it read "faster from your browser (30 vs 31 ms)" above
// "30 ms from your browser", whenever #1 happened to measure 1 ms faster than #2). The mints answer 100 ms apart, so
// the order and the "why #1" line are the same on every run.
const msPerRow = (page: Page) => page.locator('.wizard-rec-row').evaluateAll(rows => rows.map(r => ((r as HTMLElement).innerText.match(/\bms\b/g) ?? []).length))

test('latency appears once per row: in the reason line when speed was asked for, else in the meta line', async ({ page }) => {
  await openWizard(page, [1280, 800], { delta: 20, alpha: 120, echo: 220, foxtrot: 320 })
  await page.locator('.wizard-opt', { hasText: 'Fast from here' }).click()
  await page.getByRole('button', { name: /Find my mint/ }).click()
  const rows = page.locator('.wizard-rec-row')
  await expect(rows.first()).toBeVisible()
  await expect(page.getByTestId('wizard-why-best')).toContainText('faster from your browser')
  for (const row of await rows.all()) await expect(row.locator('.wizard-rec-facts')).toContainText(/\d+ ms from your browser/)
  expect(new Set(await msPerRow(page))).toEqual(new Set([1]))

  await page.getByRole('button', { name: /Start over/ }).click()
  await page.getByRole('radio', { name: 'SAT', exact: true }).click()
  await page.locator('.wizard-opt', { hasText: 'Small' }).click()
  await page.locator('.wizard-opt', { hasText: 'Reliable' }).click()
  await page.getByRole('button', { name: /Find my mint/ }).click()
  const row2 = page.locator('.wizard-rec-row').first()
  await expect(row2.locator('.wizard-rec-meta')).toContainText(/\d+ ms from your browser/)
  await expect(page.getByTestId('wizard-why-best')).not.toContainText('ms')
  expect(new Set(await msPerRow(page))).toEqual(new Set([1]))
})

for (const width of [390, 700, 760, 901, 960, 1020, 1100, 1280, 1440]) {
  test(`${width}px: advanced segmented labels are never broken mid-word and stay inside their control`, async ({ page }) => {
    await openWizard(page, [width, 900])
    await page.locator('.wizard-adv-toggle').click()
    for (const group of ['Preferred software', 'Max latency (measured from your browser)']) {
      const seg = page.getByRole('radiogroup', { name: group })
      await expect(seg).toBeVisible()
      const bad = await seg.evaluate(el => {
        const out: string[] = []
        const segBox = el.getBoundingClientRect()
        const card = el.closest('.wizard-opt-group')!.getBoundingClientRect()
        if (segBox.right > card.right + 0.5) out.push(`control overflows its card by ${segBox.right - card.right}`)
        for (const b of Array.from(el.querySelectorAll('button'))) {
          if (b.scrollWidth > b.clientWidth + 1) out.push(`${b.textContent} overflows`)
          // Each word on one line: a word broken mid-way makes a text line narrower than the widest word.
          const range = document.createRange()
          const node = b.firstChild!
          for (const m of b.textContent!.matchAll(/\S+/g)) {
            range.setStart(node, m.index!); range.setEnd(node, m.index! + m[0].length)
            if (range.getClientRects().length > 1) out.push(`"${m[0]}" broken`)
          }
        }
        return out
      })
      expect(bad, group).toEqual([])
    }
  })
}

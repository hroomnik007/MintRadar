import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays, makeCashuToken, makeCashuTokenV4, makeDleqMint, serveMintInPage, MOCK_MINTS, MOCK_KNOWN_MINTS, type DleqKind } from './fixtures/mocks'
import { flush } from './fixtures/settle'

test.beforeEach(async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
  // Inspect moves the page to the result (2026-11-28); without motion that move is instant, so boxes measured after it are stable.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/tools#token')
  await expect(page.locator('.tool-title', { hasText: 'Token inspector' })).toBeVisible()
})

/** One tool is open at a time (2026-12-26); the address follows it, so a reload keeps the wizard. */
const openWizard = async (page: Page) => {
  await page.getByTestId('tool-pick-pick').click()
  await expect(page.locator('.tool-title', { hasText: 'Find a mint for me' })).toBeVisible()
}

test.describe('Tools', () => {
  test('Token Inspector decodes a valid cashu token', async ({ page }) => {
    const token = makeCashuToken(MOCK_MINTS[0]!.url, [21, 8]) // Alpha Mint, 29 sat total

    await page.locator('.token-input').fill(token)
    await page.getByRole('button', { name: 'Inspect token' }).click()

    const grid = page.locator('.token-details')
    await expect(grid).toBeVisible()
    await expect(grid).toContainText('Alpha Mint')   // resolved from known mints
    await expect(page.getByTestId('token-amount')).toHaveText('29 sat') // summed proof amounts
    await expect(grid).toContainText('Online')       // mint status from known mints
  })

  test('Token Inspector decodes a cashuB token', async ({ page }) => {
    const token = makeCashuTokenV4(MOCK_MINTS[0]!.url, [21, 8])

    await page.locator('.token-input').fill(token)
    await page.getByRole('button', { name: 'Inspect token' }).click()

    const grid = page.locator('.token-details')
    await expect(grid).toBeVisible()
    await expect(grid).toContainText('Alpha Mint')
    await expect(page.getByTestId('token-amount')).toHaveText('29 sat')
    await expect(page.getByTestId('token-row-format')).toContainText('cashuB')
  })

  test('Token Inspector offers verified wallet + redeem deep links', async ({ page }) => {
    const token = makeCashuToken(MOCK_MINTS[0]!.url, [21])

    await page.locator('.token-input').fill(token)
    await page.getByRole('button', { name: 'Inspect token' }).click()

    // The wallet gets the raw token in the #fragment (it reads it verbatim, no URL-decoding);
    // the redeem page is opened bare, the user pastes the token there.
    const wallet = page.getByRole('link', { name: /Open in cashu.me/ })
    await expect(wallet).toHaveAttribute('href', `https://wallet.cashu.me/#token=${token}`)
    expect(new URL((await wallet.getAttribute('href'))!).search).toBe('')
    const redeem = page.getByRole('link', { name: /Redeem to Lightning/ })
    await expect(redeem).toHaveAttribute('href', 'https://redeem.cashu.me/')
    // Review 2026-11-28: no tooltip (title) on the button and no "Paste your token on the redeem page." line.
    expect(await redeem.getAttribute('title')).toBeNull()
    await expect(page.getByText('Paste your token on the redeem page.')).toHaveCount(0)
  })

  test('the decoded token appears in the #fragment of exactly one link and in no query string', async ({ page }) => {
    const token = makeCashuTokenV4(MOCK_MINTS[0]!.url, [21, 8])

    await page.locator('.token-input').fill(token)
    await page.getByRole('button', { name: 'Inspect token' }).click()
    await expect(page.locator('.token-details')).toBeVisible()

    const hrefs = await page.locator('a[href]').evaluateAll(els => els.map(e => e.getAttribute('href') ?? ''))
    const parsed = hrefs.map(h => new URL(h, 'https://mintradar.test'))
    // No link carries the token in its query string or path ...
    for (const u of parsed) {
      expect(u.search).not.toContain(token)
      expect(decodeURIComponent(u.search)).not.toContain(token)
      expect(u.pathname).not.toContain(token)
    }
    // ... and exactly one link carries it in its hash: Open in cashu.me.
    const withToken = parsed.filter(u => u.hash.includes(token))
    expect(withToken).toHaveLength(1)
    expect(withToken[0]!.origin + withToken[0]!.pathname + withToken[0]!.hash).toBe(`https://wallet.cashu.me/#token=${token}`)
    // The only redeem link is the bare one.
    expect(hrefs.filter(h => h.includes('redeem.cashu.me'))).toEqual(['https://redeem.cashu.me/'])
  })

  test('Token Inspector renders a fiat amount in its minor unit, not as whole currency', async ({ page }) => {
    // NUT-01: a usd token carrying 20 is 20 cents, so this must read $0.20 and never $20.
    const token = makeCashuToken(MOCK_MINTS[0]!.url, [15, 5], 'usd')

    await page.locator('.token-input').fill(token)
    await page.getByRole('button', { name: 'Inspect token' }).click()

    const amount = page.getByTestId('token-amount')
    await expect(amount).toHaveText('$0.20')
    await expect(amount).not.toContainText('$20')
  })

  test('Token Inspector keeps sat amounts as whole numbers', async ({ page }) => {
    const token = makeCashuToken(MOCK_MINTS[0]!.url, [21, 8])

    await page.locator('.token-input').fill(token)
    await page.getByRole('button', { name: 'Inspect token' }).click()

    const amount = page.getByTestId('token-amount')
    await expect(amount).toContainText('29')
    await expect(amount).not.toContainText('$')
    await expect(amount).not.toContainText('0.29')
  })

  test('Inspect token runs the local parse then the DLEQ check automatically, no second click', async ({ page }) => {
    const token = makeCashuToken(MOCK_MINTS[0]!.url, [21])

    await page.locator('.token-input').fill(token)
    await expect(page.locator('.token-verify-result')).toHaveCount(0)

    await page.getByRole('button', { name: 'Inspect token' }).click()

    // Parse result (mint/amount/etc.) appears without waiting on the network call.
    await expect(page.locator('.token-details')).toBeVisible()
    await expect(page.locator('.token-details')).toContainText('Alpha Mint')

    // The DLEQ step then runs on its own — no second click anywhere in this test.
    // /v1/keysets and /v1/keys are not mocked, so loadMint() fails — a transport
    // failure, which must be reported distinctly from an invalid signature.
    const result = page.locator('.token-verify-result')
    await expect(result).toBeVisible({ timeout: 15_000 })
    await expect(result).toContainText(/Could not reach the mint/)
    await expect(result).not.toContainText(/Invalid signature/)
    await expect(result).toHaveClass(/tv-unknown/)

    // The parse result stays on screen throughout — a DLEQ failure never clears it.
    await expect(page.locator('.token-details')).toBeVisible()
  })

  test('Inspect token shows a distinct two-phase loading state', async ({ page }) => {
    // The dev server's CSP (connect-src 'self' wss: ws: — deliberately stricter than
    // production's, see vite.config.ts) blocks a real fetch to an external mint before
    // it ever reaches the network layer, so page.route() can't intercept or delay it.
    // Patching fetch in-page sidesteps that: it never calls the real fetch for the mint
    // host, so CSP is never triggered, and the "Verifying…" phase becomes observable on
    // a timer this test controls instead of racing an instant CSP rejection.
    await page.addInitScript(() => {
      const realFetch = window.fetch.bind(window)
      window.fetch = (input, init) => {
        const url = typeof input === 'string' ? input : (input as Request).url ?? String(input)
        if (url.includes('mint.example')) {
          return new Promise((_, reject) => setTimeout(() => reject(new TypeError('simulated slow network failure')), 1500))
        }
        return realFetch(input, init)
      }
    })
    // addInitScript only applies to future navigations — beforeEach already loaded the
    // page before this test body ran, so reload to pick it up (mocked routes persist
    // across the reload; the token box just needs refilling).
    await page.reload()
    await expect(page.locator('.tool-title', { hasText: 'Token inspector' })).toBeVisible()

    const token = makeCashuToken(MOCK_MINTS[0]!.url, [21])
    await page.locator('.token-input').fill(token)

    const button = page.locator('.inspect-token-btn')
    await button.click()

    // Phase 1: local parse — held on screen just long enough to be readable.
    await expect(button).toHaveText(/Inspecting/)

    // Phase 2: the live mint check — a different label, so the user can tell this
    // step is the one waiting on the network, not a frozen app.
    await expect(button).toHaveText(/Verifying with mint/, { timeout: 5_000 })

    // Button re-enables once the whole flow (both phases) settles.
    await expect(button).toBeEnabled({ timeout: 15_000 })
    await expect(button).toHaveText('Inspect token')
  })

  test('A malformed token never triggers the DLEQ network step', async ({ page }) => {
    let mintFetchSeen = false
    await page.route('**/v1/keysets', route => { mintFetchSeen = true; return route.abort() })
    await page.route('**/api/mint/relay**', route => { mintFetchSeen = true; return route.abort() })

    await page.locator('.token-input').fill('this-is-not-a-cashu-token')
    await page.getByRole('button', { name: 'Inspect token' }).click()

    await expect(page.locator('.token-error')).toBeVisible()
    // Anything the page had already started (an incorrect network call) has reached its route handler by now.
    await flush(page)
    expect(mintFetchSeen).toBe(false)
    await expect(page.locator('.token-verify-result')).toHaveCount(0)
  })

  test('Token Inspector action buttons keep their full label text on mobile (no clipping)', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    const token = makeCashuToken(MOCK_MINTS[0]!.url, [21, 8])

    await page.locator('.token-input').fill(token)
    await page.getByRole('button', { name: 'Inspect token' }).click()
    await expect(page.locator('.token-details')).toBeVisible()

    // A clipped label has scrollWidth > clientWidth (overflow hidden behind the button's
    // own edge) — that was the bug: flex:1 + min-width:0 let these shrink past their text.
    const overflowing = await page.locator('.token-action-btn, .token-link-btn').evaluateAll(
      els => els.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent)
    )
    expect(overflowing).toEqual([])
  })

  test('Token Inspector shows the memo when the token carries one', async ({ page }) => {
    const token = makeCashuToken(MOCK_MINTS[0]!.url, [21], 'sat', 'thanks for lunch')

    await page.locator('.token-input').fill(token)
    await page.getByRole('button', { name: 'Inspect token' }).click()

    await expect(page.locator('.token-details')).toBeVisible()
    await expect(page.getByTestId('token-memo')).toContainText('thanks for lunch')
  })

  test('Token Inspector hides the memo row for a token with no memo', async ({ page }) => {
    const token = makeCashuToken(MOCK_MINTS[0]!.url, [21])

    await page.locator('.token-input').fill(token)
    await page.getByRole('button', { name: 'Inspect token' }).click()

    await expect(page.locator('.token-details')).toBeVisible()
    await expect(page.getByTestId('token-memo')).toHaveCount(0)
  })

  test('No risk badge is rendered — only the Reliability Score and Online/Offline cells', async ({ page }) => {
    const token = makeCashuToken(MOCK_MINTS[0]!.url, [21]) // Alpha: online, reliabilityScore 92

    await page.locator('.token-input').fill(token)
    await page.getByRole('button', { name: 'Inspect token' }).click()

    await expect(page.locator('.token-details')).toBeVisible()
    await expect(page.locator('.token-risk-badge')).toHaveCount(0)
    await expect(page.locator('.token-details')).not.toContainText(/risk/i)
    const scoreCell = page.getByTestId('token-row-score')
    await expect(scoreCell.locator('dd')).toHaveText(/^92 · /)
    await expect(scoreCell).not.toContainText('%')
  })

  test('A mint MintRadar has never seen shows "Not in database" and no risk badge', async ({ page }) => {
    const token = makeCashuToken('https://never-seen.mint.example', [21])

    await page.locator('.token-input').fill(token)
    await page.getByRole('button', { name: 'Inspect token' }).click()

    await expect(page.getByTestId('token-row-status')).toContainText('Not in database')
    await expect(page.locator('.token-risk-badge')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /View Mint Detail/ })).toHaveCount(0)
  })

  test('Test mint chip shows for a token from a known test/dev mint', async ({ page }) => {
    const token = makeCashuToken('https://testnut.cashu.space', [21])

    await page.locator('.token-input').fill(token)
    await page.getByRole('button', { name: 'Inspect token' }).click()

    // The chip sits once, beside the amount (review 2026-11-28, T2).
    const verdict = page.getByTestId('token-verdict')
    await expect(verdict).toBeVisible()
    await expect(verdict.locator('.token-test-mint-badge')).toContainText('Test mint')
    await expect(page.locator('.token-test-mint-badge')).toHaveCount(1)
    await expect(page.getByTestId('token-test-line')).toHaveText('Ecash from a test mint has no value.')
  })

  test('A test mint in the database shows no Reliability Score or band, only the neutral test-mint line', async ({ page }) => {
    const testMint = { ...MOCK_KNOWN_MINTS[0]!, url: 'https://testnut.cashu.space', name: 'Testnut', reliabilityScore: 88 }
    await page.route('**/api/mints/known', route => route.fulfill({ json: [...MOCK_KNOWN_MINTS, testMint] }))
    await page.reload()
    await expect(page.locator('.tool-title', { hasText: 'Token inspector' })).toBeVisible()
    await page.locator('.token-input').fill(makeCashuToken(testMint.url, [21]))
    await page.getByRole('button', { name: 'Inspect token' }).click()

    const grid = page.locator('.token-details')
    await expect(grid).toContainText('Testnut')
    const scoreCell = page.getByTestId('token-row-score')
    await expect(scoreCell.locator('dd')).toHaveText('Not scored (test mint)')
    await expect(scoreCell).not.toContainText('88')
    await expect(scoreCell).not.toContainText(/(High|Moderate|Low) Reliability/)
    // The rest of the result stays.
    await expect(grid).toContainText('Mint status')
    await expect(page.getByTestId('token-amount')).toHaveText('21 sat')
  })

  test('A regular mint still shows its Reliability Score and not the test-mint line', async ({ page }) => {
    await page.locator('.token-input').fill(makeCashuToken(MOCK_MINTS[0]!.url, [21]))
    await page.getByRole('button', { name: 'Inspect token' }).click()
    const scoreCell = page.getByTestId('token-row-score')
    await expect(scoreCell.locator('dd')).toHaveText(/^92 · /)
    await expect(scoreCell).not.toContainText('Test mint')
  })

  test('Test mint chip is absent for a token from a regular production mint', async ({ page }) => {
    const token = makeCashuToken(MOCK_MINTS[0]!.url, [21]) // Alpha Mint — not a test mint

    await page.locator('.token-input').fill(token)
    await page.getByRole('button', { name: 'Inspect token' }).click()

    await expect(page.locator('.token-details')).toBeVisible()
    await expect(page.locator('.token-test-mint-badge')).toHaveCount(0)
  })

  test('Check if spent is a separate, user-initiated action — never runs automatically', async ({ page }) => {
    const token = makeCashuToken(MOCK_MINTS[0]!.url, [21])

    await page.locator('.token-input').fill(token)
    await page.getByRole('button', { name: 'Inspect token' }).click()
    await expect(page.locator('.token-details')).toBeVisible()

    // Give the automatic DLEQ step (which does fire on its own) a chance to
    // settle, then confirm the spent-check result box is still absent —
    // only a click on its own button may produce it.
    await expect(page.locator('.token-verify-result')).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('[data-testid="token-verdict"][data-checked="true"]')).toHaveCount(0)

    const spentBtn = page.getByRole('button', { name: /Check if spent/ })
    await expect(spentBtn).toBeVisible()
    await expect(spentBtn).toBeEnabled()
  })

  test('Check if spent surfaces a clear error without breaking the rest of the UI when the mint is unreachable', async ({ page }) => {
    // /v1/keysets and /v1/keys aren't mocked (same setup as the DLEQ
    // unreachable test above), so wallet.loadMint() fails — must be reported
    // as a checkstate-specific error, not a crash, and must not clear the
    // token summary already on screen.
    const token = makeCashuToken(MOCK_MINTS[0]!.url, [21])

    await page.locator('.token-input').fill(token)
    await page.getByRole('button', { name: 'Inspect token' }).click()
    await expect(page.locator('.token-details')).toBeVisible()

    // CSP blocks the mint fetch before it ever reaches the network layer (same as
    // the DLEQ "Could not reach mint" test above), so the failure can resolve too
    // fast to reliably observe the "Checking…" transient — assert the settled
    // state instead, same tradeoff the existing DLEQ unreachable test makes.
    const spentBtn = page.getByRole('button', { name: /Check if spent|Checking with mint/ })
    await spentBtn.click()

    // Review 2026-11-28 (T1): the result block at the top says it, amber.
    const spentResult = page.locator('[data-testid="token-verdict"][data-checked="true"]')
    await expect(spentResult).toBeVisible({ timeout: 15_000 })
    await expect(page.getByTestId('token-spent-chip')).toHaveText('Spent status unknown')
    await expect(spentResult).toHaveClass(/tvd-warn/)
    // the fetch / library error text is not shown, only the fixed sentence
    await expect(page.getByTestId('token-verdict-sub')).toHaveText('Could not reach the mint. We could not ask whether these coins are spent. This says nothing about the token itself.')

    // Rest of the inspector stays intact.
    await expect(page.locator('.token-details')).toBeVisible()
    // Any settled result (errors included) flips the label.
    const again = page.getByRole('button', { name: 'Check again' })
    await expect(again).toBeEnabled()
    await expect(again).toHaveText('Check again')
  })

  test('Token Inspector shows an error for an invalid token (no crash)', async ({ page }) => {
    await page.locator('.token-input').fill('this-is-not-a-cashu-token')
    await page.getByRole('button', { name: 'Inspect token' }).click()

    await expect(page.locator('.token-error')).toBeVisible()
    await expect(page.locator('.token-error')).toContainText(/Not a Cashu token/)
    // No result grid is rendered for an invalid token.
    await expect(page.locator('.token-details')).toHaveCount(0)
  })

  // The decoder's own messages ("Malformed UTF-8 sequence", "Unexpected end of data", "Invalid base64url string") are technical:
  // the page shows one calm sentence and keeps them out of the DOM.
  const TECHNICAL = /UTF-8|Unexpected|Malformed|position \d|base64|Unsupported length|Byte string|end of data|\bEOF\b|Unterminated|simple or float/i
  const BAD_TOKENS: Array<[string, string, string]> = [
    ['random text', 'this-is-not-a-cashu-token', 'Not a Cashu token — expected a string starting with cashuB or cashuA.'],
    ['a truncated cashuA token', makeCashuToken(MOCK_MINTS[0]!.url, [21, 8]).slice(0, 60), 'This does not look like a valid Cashu token.'],
    ['a cashuA token that is not JSON', 'cashuA' + Buffer.from('not json at all').toString('base64url'), 'This does not look like a valid Cashu token.'],
    ['a cashuB token with bad CBOR', 'cashuB' + Buffer.from([0xa1, 0x61, 0x74, 0x9f]).toString('base64url'), 'This does not look like a valid Cashu token.'],
    ['a cashuB token cut off after the prefix', 'cashuB', 'This does not look like a valid Cashu token.'],
  ]
  for (const [name, input, message] of BAD_TOKENS) {
    test(`Token Inspector shows no library error text for ${name}`, async ({ page }) => {
      await page.locator('.token-input').fill(input)
      await page.getByRole('button', { name: 'Inspect token' }).click()
      await expect(page.locator('.token-error')).toHaveText(message)
      await expect(page.locator('.token-details')).toHaveCount(0)
      // nothing technical anywhere in the page text, and the sentence has no parenthesised detail
      expect(await page.locator('body').innerText()).not.toMatch(TECHNICAL)
      if (message.startsWith('This does not')) expect(await page.locator('.token-error').innerText()).not.toContain('(')
    })
  }

  test('Token Inspector states what stays local and what contacts the mint, and the cashu.me link note shows with the result', async ({ page }) => {
    // Review 2026-11-28 (second pass): the sentence moved into the ⓘ next to the title, not a visible line.
    await expect(page.getByText('Decoded in your browser.')).toHaveCount(0)
    const trigger = page.getByRole('button', { name: 'Where the token goes' })
    await trigger.click()
    const note = page.getByRole('tooltip')
    await expect(note).toHaveText('Decoded in your browser. Our server never sees the token; checking it contacts only the mint named in it.')
    // The facts, pinned individually so a rewrite cannot quietly drop one.
    await expect(note).toContainText('Our server never sees the token')
    await expect(note).toContainText('contacts only the mint named in it')
    await expect(note).not.toContainText('send the full token to cashu.me')
    await page.keyboard.press('Escape')
    // The separate line under the action buttons is gone — its content lives in the line above.
    await expect(page.getByText('These open cashu.me with your full token in the link.')).toHaveCount(0)
    await expect(page.getByPlaceholder('cashuB… or cashuA… token')).toBeVisible()
    await expect(page.locator('.tool-subtitle', { hasText: 'See the mint, amount and reliability before you redeem it.' })).toBeVisible() // X11, review 2026-12-19

    // The two notes about the buttons are the ⓘ after them (owner, 2026-11-28), not visible lines.
    await page.locator('.token-input').fill(makeCashuToken(MOCK_MINTS[0]!.url, [21]))
    await page.getByRole('button', { name: 'Inspect token' }).click()
    await expect(page.getByText('Open in cashu.me puts the token in the link')).toHaveCount(0)
    await page.getByRole('button', { name: 'About these buttons' }).click()
    await expect(page.getByRole('tooltip')).toHaveText('“Check if spent” asks the mint whether these coins were redeemed; the mint will see that you checked. Open in cashu.me puts the token in the link; the wallet may keep it in its history.')
  })

  test('Empty input: Inspect stays enabled with a "Paste a token first" hint (review 2026-12-15 U1)', async ({ page }) => {
    const btn = page.getByRole('button', { name: 'Inspect token' })
    await expect(btn).toBeEnabled()
    await expect(page.locator('.token-hint')).toHaveText('Paste a token first.')

    await page.locator('.token-input').fill(makeCashuToken(MOCK_MINTS[0]!.url, [21]))
    await expect(btn).toBeEnabled()
    await expect(page.locator('.token-hint')).toHaveCount(0)
  })

  test('Whitespace and line breaks inside the token are stripped before parsing and in the wallet links', async ({ page }) => {
    const token = makeCashuToken(MOCK_MINTS[0]!.url, [21])
    const wrapped = `  ${token.slice(0, 30)}\n${token.slice(30, 60)} \t${token.slice(60)}\n`

    await page.locator('.token-input').fill(wrapped)
    await page.getByRole('button', { name: 'Inspect token' }).click()

    await expect(page.locator('.token-details')).toContainText('Alpha Mint')
    await expect(page.getByRole('link', { name: /Open in cashu.me/ }))
      .toHaveAttribute('href', `https://wallet.cashu.me/#token=${token}`)
    await expect(page.getByRole('link', { name: /Redeem to Lightning/ }))
      .toHaveAttribute('href', 'https://redeem.cashu.me/')
  })

  test('Check if spent is explained in the result block above it and is accented; the other actions are quiet', async ({ page }) => {
    await page.locator('.token-input').fill(makeCashuToken(MOCK_MINTS[0]!.url, [21]))
    await page.getByRole('button', { name: 'Inspect token' }).click()
    await expect(page.locator('.token-details')).toBeVisible()

    // Second pass 2026-11-28: the amount once, then the two states; the buttons sit inside the result card.
    const verdict = page.getByTestId('token-verdict')
    await expect(page.getByTestId('token-amount')).toHaveText('21 sat')
    await expect(page.getByTestId('token-spent-chip')).toHaveText('Spent: not checked yet')
    await expect(page.getByTestId('token-verdict-sub')).toHaveCount(0)
    const spentBox = (await page.getByRole('button', { name: /Check if spent/ }).boundingBox())!
    const chipBox = (await page.getByTestId('token-spent-chip').boundingBox())!
    const vBox = (await verdict.boundingBox())!
    expect(spentBox.y).toBeGreaterThanOrEqual(chipBox.y + chipBox.height)
    expect(spentBox.y + spentBox.height).toBeLessThanOrEqual(vBox.y + vBox.height)
    await expect(page.getByRole('button', { name: /Check if spent/ })).toHaveClass(/token-action-accent/)
    await expect(page.getByRole('link', { name: /Redeem to Lightning/ })).not.toHaveClass(/token-action-accent/)
    await expect(page.getByRole('link', { name: /Open in cashu.me/ })).toHaveClass(/token-action-btn/)
    await expect(page.getByRole('link', { name: /Open in cashu.me/ })).not.toHaveClass(/token-action-accent/)
    // T3: no "View Mint Detail" button; the mint's name in the details is the link.
    await expect(page.getByRole('button', { name: /View Mint Detail/ })).toHaveCount(0)
    await expect(page.getByTestId('token-row-mint').getByRole('link', { name: 'Alpha Mint' })).toHaveAttribute('href', `/mint/${encodeURIComponent(MOCK_MINTS[0]!.url)}`)
  })

  test.describe('Action flow follows the spent check', () => {
    const MINT = MOCK_MINTS[0]!.url
    const inspect = async (page: import('@playwright/test').Page, checkstate: 'UNSPENT' | 'SPENT') => {
      const fx = makeDleqMint(MINT, [{ amount: 1, dleq: 'valid' }, { amount: 2, dleq: 'valid' }])
      await serveMintInPage(page, fx, { checkstate })
      await page.reload()
      await expect(page.locator('.tool-title', { hasText: 'Token inspector' })).toBeVisible()
      await page.locator('.token-input').fill(fx.token)
      await page.getByRole('button', { name: 'Inspect token' }).click()
      await expect(page.locator('.token-details')).toBeVisible()
    }

    test('accent moves from Check to Redeem after an unspent result; the result block says so', async ({ page }) => {
      await inspect(page, 'UNSPENT')
      const check = page.getByRole('button', { name: /Check if spent/ })
      const redeem = page.getByRole('link', { name: /Redeem to Lightning/ })
      await expect(check).toHaveClass(/token-action-accent/)
      await expect(redeem).not.toHaveClass(/token-action-accent/)
      await expect(page.getByTestId('token-verdict')).toContainText('not checked yet')

      await check.click()
      await expect(page.locator('[data-testid="token-verdict"][data-checked="true"]')).toBeVisible({ timeout: 15_000 })
      await expect(page.getByTestId('token-spent-chip')).toHaveText('Not spent')
      const again = page.getByRole('button', { name: 'Check again' })
      await expect(again).not.toHaveClass(/token-action-accent/)
      await expect(redeem).toHaveClass(/token-action-accent/)
      await expect(page.getByTestId('token-verdict')).not.toContainText('not checked yet')
    })

    test('all-spent: no Redeem and no Open in cashu.me, no Mint fee, the result block says nothing left', async ({ page }) => {
      await inspect(page, 'SPENT')
      await page.getByRole('button', { name: /Check if spent/ }).click()
      await expect(page.locator('[data-testid="token-verdict"][data-checked="true"]')).toBeVisible({ timeout: 15_000 })
      await expect(page.getByTestId('token-spent-chip')).toHaveText('Already spent')
      await expect(page.getByTestId('token-amount')).toHaveText('3 sat')

      // Review 2026-11-28: Redeem is left out (it was a greyed non-link) and the Mint fee block is gone.
      await expect(page.locator('.token-actions', { hasText: 'Redeem to Lightning' })).toHaveCount(0)
      await expect(page.getByTestId('token-claim-fee')).toHaveCount(0)
      await expect(page.getByRole('link', { name: /Open in cashu.me/ })).toHaveCount(0)
      await expect(page.getByTestId('token-verdict-sub')).toHaveText('All 2 coins were redeemed elsewhere. Nothing left to redeem.')
      await expect(page.getByText('These open cashu.me with your full token in the link.')).toHaveCount(0)
      await expect(page.locator('.token-action-accent')).toHaveCount(0)
      // Only Check again is left; on a phone it takes the row beside its ⓘ.
      const checkW = (await page.getByRole('button', { name: 'Check again' }).boundingBox())!.width
      const cardW = (await page.locator('.token-actions').boundingBox())!.width
      expect(checkW).toBeLessThan(cardW)
      await page.setViewportSize({ width: 390, height: 844 })
      const rowW = (await page.locator('.token-actions').boundingBox())!.width
      const again = (await page.getByRole('button', { name: 'Check again' }).boundingBox())!
      const info = (await page.getByRole('button', { name: 'About these buttons' }).boundingBox())!
      expect(again.width).toBeGreaterThan(rowW - 50)
      expect(Math.abs((info.y + info.height / 2) - (again.y + again.height / 2)), 'the ⓘ on the same row').toBeLessThanOrEqual(4)
    })
  })

  test('the offline line shows only for an offline tracked mint', async ({ page }) => {
    const line = page.getByText("This mint didn't answer its last check, so checking or redeeming may not work.")
    const input = page.locator('.token-input')
    const go = page.getByRole('button', { name: 'Inspect token' })

    await input.fill(makeCashuToken(MOCK_MINTS[2]!.url, [21])) // Charlie Mint: tracked, offline
    await go.click()
    await expect(page.locator('.token-details')).toContainText('Offline')
    await expect(line).toBeVisible()

    await input.fill(makeCashuToken(MOCK_MINTS[0]!.url, [21])) // Alpha Mint: tracked, online
    await go.click()
    await expect(page.locator('.token-details')).toContainText('Online')
    await expect(line).toHaveCount(0)

    await input.fill(makeCashuToken('https://untracked.mint.example', [21])) // not in the database
    await go.click()
    await expect(page.locator('.token-details')).toContainText('Not in database')
    await expect(line).toHaveCount(0)
  })

  test('a currency-symbol amount does not repeat the unit; sat follows the number', async ({ page }) => {
    const amount = page.getByTestId('token-amount')
    await page.locator('.token-input').fill(makeCashuToken(MOCK_MINTS[0]!.url, [1], 'usd'))
    await page.getByRole('button', { name: 'Inspect token' }).click()
    await expect(amount).toHaveText('$0.01')

    await page.locator('.token-input').fill(makeCashuToken(MOCK_MINTS[0]!.url, [21]))
    await page.getByRole('button', { name: 'Inspect token' }).click()
    // Review 2026-11-28: "21 sat" in one value (the unit was a line under it).
    await expect(amount).toHaveText('21 sat')
  })

  test('Token Inspector action buttons are content-sized on desktop; Check if spent is full width at 390px', async ({ page }) => {
    await page.locator('.token-input').fill(makeCashuToken(MOCK_MINTS[0]!.url, [21]))
    await page.getByRole('button', { name: 'Inspect token' }).click()
    await expect(page.locator('.token-details')).toBeVisible()

    const card = page.locator('.tool-card').filter({ has: page.locator('.token-input') })
    const inspect = page.getByRole('button', { name: 'Inspect token' })
    const spent = page.getByRole('button', { name: /Check if spent/ })
    const redeem = page.getByRole('link', { name: /Redeem to Lightning/ })
    const width = async (l: typeof inspect) => (await l.boundingBox())!.width

    await page.setViewportSize({ width: 1440, height: 900 })
    const cardW = (await card.boundingBox())!.width
    for (const b of [inspect, spent, redeem]) expect(await width(b)).toBeLessThan(cardW * 0.6)
    // The primary button starts at the card's content edge, its hint beside it (2026-11-19 redesign; it was centred).
    const ib = (await inspect.boundingBox())!
    const tb = (await page.locator('.token-input').boundingBox())!
    expect(Math.abs(ib.x - tb.x)).toBeLessThan(2)

    await page.setViewportSize({ width: 390, height: 844 })
    const mobileCardW = (await card.boundingBox())!.width
    // Its own row, minus the room for the ⓘ after the last button.
    expect(await width(spent)).toBeGreaterThan(mobileCardW * 0.75)
  })

  test.describe('Signature check states (real DLEQ proofs against an in-page fake mint)', () => {
    const MINT = MOCK_MINTS[0]!.url
    const v: DleqKind = 'valid'
    const none: DleqKind = 'none'
    const bad: DleqKind = 'tampered'
    const cases: { name: string; proofs: DleqKind[]; hideKeys?: boolean; text: RegExp; cls: RegExp; notText?: RegExp }[] = [
      { name: 'every proof verifies → green "Verified"', proofs: [v, v], text: /All 2 coins signed by this mint/, cls: /tv-ok/ },
      { name: 'only some proofs carry DLEQ → neutral "Partly verified", never red', proofs: [v, none], text: /1 of 2 coins carry signature proofs and those check out\. The rest can't be checked\./, cls: /tv-neutral/, notText: /Invalid signature/ },
      { name: 'no proof carries DLEQ → neutral "can\'t be checked"', proofs: [none, none], text: /This token has no signature proofs attached\. That doesn't mean it's bad\./, cls: /tv-neutral/, notText: /issuing mint/ },
      { name: 'a present DLEQ that fails → factual warning about the keys, never red or "do not trust"', proofs: [v, bad], text: /The DLEQ proof does not match this mint's published keys\. The token may have been altered, or the mint may be using different keys\./, cls: /tv-unknown/, notText: /do not trust|Invalid signature/i },
      { name: 'keyset without keys → copper "Couldn\'t check", never red', proofs: [v], hideKeys: true, text: /Couldn't check signatures\. Says nothing about the token itself\./, cls: /tv-unknown/, notText: /Invalid signature/ },
    ]
    for (const c of cases) {
      test(c.name, async ({ page }) => {
        const fx = makeDleqMint(MINT, c.proofs.map((dleq, i) => ({ amount: 2 ** i, dleq })), c.hideKeys ? { hideKeys: true } : {})
        await serveMintInPage(page, fx)
        await page.reload()
        await expect(page.locator('.tool-title', { hasText: 'Token inspector' })).toBeVisible()

        await page.locator('.token-input').fill(fx.token)
        await page.getByRole('button', { name: 'Inspect token' }).click()

        // The Signatures row of the details (second pass 2026-11-28; it was a box under "Signature check").
        const result = page.getByTestId('token-signatures').locator('.token-verify-result')
        await expect(result).toContainText(c.text, { timeout: 15_000 })
        await expect(result).toHaveClass(c.cls)
        if (c.notText) await expect(result).not.toContainText(c.notText)
      })
    }

    test('spent check where every proof is pending says so, not "partially usable"', async ({ page }) => {
      const fx = makeDleqMint(MINT, [{ amount: 1, dleq: v }, { amount: 2, dleq: v }])
      await serveMintInPage(page, fx, { checkstate: 'PENDING' })
      await page.reload()
      await expect(page.locator('.tool-title', { hasText: 'Token inspector' })).toBeVisible()

      await page.locator('.token-input').fill(fx.token)
      await page.getByRole('button', { name: 'Inspect token' }).click()
      await expect(page.locator('.token-details')).toBeVisible()
      await page.getByRole('button', { name: /Check if spent/ }).click()

      const spent = page.locator('[data-testid="token-verdict"][data-checked="true"]')
      await expect(spent).toBeVisible({ timeout: 15_000 })
      await expect(page.getByTestId('token-spent-chip')).toHaveText('Spent: pending')
      await expect(page.getByTestId('token-verdict-sub')).toHaveText('The mint is still processing these coins. Check again shortly.')
      await expect(spent).not.toContainText(/partly spent/i)
      await expect(spent).toHaveClass(/tvd-neutral/)
    })
  })

  test('Best Mint Wizard is "Find a mint for me" on one screen with nothing preselected, no endorsement disclaimer', async ({ page }) => {
    await openWizard(page)
    await expect(page.locator('.wizard-disclaimer')).toHaveCount(0)
    const head = page.locator('.tool-card', { hasText: 'Find a mint for me' }).locator('.wizard-head')
    await expect(head.locator('.tool-title')).toHaveText('Find a mint for me')
    // T1 (2026-12-22): no steps. Nothing is chosen in advance (owner 2026-12-23); the hint names what is missing.
    await expect(page.locator('.wizard-step-text, .wizard-step-bar')).toHaveCount(0)
    await expect(page.locator('.wizard-q')).toHaveText(['Which currency do you want to hold?', 'How much do you plan to keep there?'])
    const answers = page.locator('.wizard-opt.active, .wizard-unit-opt.active')
    const findBtn = page.getByRole('button', { name: 'Find my mint' })
    await expect(page.getByRole('radio', { name: 'SAT', exact: true })).toBeVisible()
    await expect(answers).toHaveCount(0)
    // Always the full copper and clickable (owner 2026-12-23): a click with an answer missing goes to that question.
    await expect(findBtn).toBeEnabled()
    await expect(findBtn).toHaveCSS('opacity', '1')
    await findBtn.click()
    await expect(page.getByRole('radio', { name: 'SAT', exact: true })).toBeFocused()
    await expect(page.locator('.wizard-hint')).toHaveText('Pick a currency and an amount')
    await expect(page.locator('.wizard-adv-toggle')).toHaveCount(0)
    await page.getByRole('radio', { name: 'SAT', exact: true }).click()
    await page.getByRole('radio', { name: /^Small/ }).click()
    // The third question appears with the amount (owner 2026-12-23).
    await expect(page.locator('.wizard-q').nth(2)).toHaveText('What matters to you?')
    await expect(page.locator('.wizard-hint')).toHaveText('Pick at least one priority')
    await findBtn.click()
    await expect(page.locator('.wizard-opt', { hasText: 'Reliable' })).toBeFocused()
    await expect(page.locator('.wizard-rec-row')).toHaveCount(0)
    await page.locator('.wizard-opt', { hasText: 'Reliable' }).click()
    await expect(page.locator('.wizard-hint')).toHaveCount(0)
    await findBtn.click()
    await expect(page.locator('.wizard-rec-row').first()).toBeVisible({ timeout: 15_000 })
  })

  test('Best Mint Wizard result rows use the card Reliability formatting (shield + "Reliability N")', async ({ page }) => {
    await openWizard(page)
    await page.getByRole('radio', { name: 'SAT', exact: true }).click()
    await page.locator('.wizard-opt', { hasText: 'Small' }).click()
    await page.locator('.wizard-opt', { hasText: 'Reliable' }).click()
    await page.locator('.wizard-opt', { hasText: 'Fast from here' }).click()
    await page.getByRole('button', { name: /Find my mint/ }).click()

    const firstRow = page.locator('.wizard-rec-row').first()
    await expect(firstRow).toBeVisible({ timeout: 15_000 })
    // The score as a readout since the 2026-11-19 mockup alignment; "Reliability N" is its accessible name.
    await expect(firstRow.locator('.wizard-rec-reliability')).toHaveText(/^\d+$/)
    await expect(firstRow.locator('.wizard-rec-reliability')).toHaveAttribute('aria-label', /^Reliability \d+$/)
    await expect(firstRow.locator('.wizard-rec-score')).toHaveCount(0)    // no bare "NN%"
  })

  test('Best Mint Wizard result rows show the community rating and say it counts only slightly', async ({ page }) => {
    await openWizard(page)
    await page.getByRole('radio', { name: 'SAT', exact: true }).click()
    await page.locator('.wizard-opt', { hasText: 'Small' }).click()
    await page.locator('.wizard-opt', { hasText: 'Reliable' }).click()
    await page.getByRole('button', { name: /Find my mint/ }).click()

    const alpha = page.locator('.wizard-rec-row', { hasText: 'Alpha Mint' })
    await expect(alpha).toBeVisible({ timeout: 15_000 })
    await expect(alpha.locator('.wizard-rec-rating')).toHaveText(/4\.2\s*\(12\)/)
    await page.getByRole('button', { name: 'More information about the ranking' }).click()
    await expect(page.getByRole('tooltip')).toContainText('count only slightly')
  })

  // U5 (2026-11-22): the line under #1 names up to two concrete reasons it is ahead of #2 (whyBestReasons).
  test('Best Mint Wizard shows why #1 is the best match, on the #1 result only', async ({ page }) => {
    await openWizard(page)
    await page.getByRole('radio', { name: 'SAT', exact: true }).click()
    await page.locator('.wizard-opt', { hasText: 'Small' }).click()
    await page.locator('.wizard-opt', { hasText: 'Reliable' }).click()
    await page.getByRole('button', { name: /Find my mint/ }).click()

    await expect(page.locator('.wizard-rec-row')).toHaveCount(2, { timeout: 15_000 })
    await expect(page.locator('.wizard-rec-reason')).toHaveCount(1)
    await expect(page.locator('.wizard-rec-row').first().locator('.wizard-rec-reason')).toHaveText('Best match: higher Reliability Score (92 vs 78) · rated by more people (4.2★ from 12 vs 4.8★ from 3)')
    await expect(page.locator('.wizard-rec-row').nth(1).locator('.wizard-rec-reason')).toHaveCount(0)
  })

  // With no runner-up there is nothing to compare: the general sentence.
  test('Best Mint Wizard still shows the reason when only one mint is returned', async ({ page }) => {
    await openWizard(page)
    await page.route('**/api/mints/known', route => {
      const mints = MOCK_KNOWN_MINTS.map(m =>
        m.name === 'Bravo Mint' ? { ...m, discoveredAt: new Date(Date.now() - 30 * 86_400_000).toISOString() } : m
      )
      route.fulfill({ json: mints })
    })
    await page.reload()
    await expect(page.locator('.tool-title', { hasText: 'Find a mint for me' })).toBeVisible()
    await page.getByRole('radio', { name: 'USD', exact: true }).click()
    await page.locator('.wizard-opt', { hasText: 'Small' }).click()
    await page.locator('.wizard-opt', { hasText: 'Reliable' }).click()
    await page.locator('.wizard-opt', { hasText: 'Fast from here' }).click()
    await page.getByRole('button', { name: /Find my mint/ }).click()

    await expect(page.locator('.wizard-rec-row')).toHaveCount(1)
    await expect(page.locator('.wizard-rec-reason')).toHaveText('Best match for your filters')
  })

  test('Best Mint Wizard never recommends an "online" mint whose newest probe is older than 3 hours', async ({ page }) => {
    await openWizard(page)
    await page.route('**/api/mints/known', route => {
      const stale = new Date(Date.now() - 5 * 3_600_000).toISOString()
      route.fulfill({ json: MOCK_KNOWN_MINTS.map(m => (m.name === 'Alpha Mint' ? { ...m, lastCheckedAt: stale } : m)) })
    })
    await page.reload()
    await expect(page.locator('.tool-title', { hasText: 'Find a mint for me' })).toBeVisible()
    await page.getByRole('radio', { name: 'SAT', exact: true }).click()
    await page.locator('.wizard-opt', { hasText: 'Small' }).click()
    await page.locator('.wizard-opt', { hasText: 'Reliable' }).click()
    await page.getByRole('button', { name: /Find my mint/ }).click()

    await expect(page.locator('.wizard-rec-row').first()).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('.wizard-rec-row', { hasText: 'Alpha Mint' })).toHaveCount(0)
  })

  test('Best Mint Wizard walks through its questions and recommends mints', async ({ page }) => {
    await openWizard(page)
    await expect(page.getByRole('radiogroup', { name: 'Currency unit' })).toBeVisible()
    await page.getByRole('radio', { name: 'SAT', exact: true }).click()
    await page.locator('.wizard-opt', { hasText: 'Small' }).click()
    await page.locator('.wizard-opt', { hasText: 'Reliable' }).click()
    await page.locator('.wizard-opt', { hasText: 'Fast from here' }).click()

    await page.getByRole('button', { name: /Find my mint/ }).click()

    // Recommendations are computed from the mocked known mints.
    await expect(page.locator('.wizard-rec-row').first()).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('.wizard-rec-row')).not.toHaveCount(0)

    // Per-unit NUT-04/05 limits come from the selected unit's method entries.
    await expect(page.locator('.wizard-rec-limits').first()).toContainText('1–1M sat')
    await expect(page.locator('.wizard-rec-limits').first()).toContainText('1–500k sat')
    // ...and the whole-mint caveat is spelled out next to them.
    await page.getByRole('button', { name: 'More information about the ranking' }).click()
    await expect(page.getByRole('tooltip')).toContainText('reflects the whole mint')
  })

  test('Best Mint Wizard offers only the units online mints actually advertise', async ({ page }) => {
    await openWizard(page)
    // Alpha/Bravo/Delta are online and advertise sat + usd; offline Charlie has none.
    const options = page.getByRole('radiogroup', { name: 'Currency unit' }).getByRole('radio')
    await expect(options).toHaveText(['SAT', 'USD'])
  })

  test('Best Mint Wizard excludes mints that do not issue the chosen unit', async ({ page }) => {
    await openWizard(page)
    // Only Bravo advertises usd. The shared fixture keeps Bravo's discoveredAt at
    // 10 days ago (needed elsewhere for the "New" badge test), which would now trip
    // the wizard's 14-day recommendation age gate — override it here so this test
    // still isolates unit-filtering behavior, not the age gate.
    await page.route('**/api/mints/known', route => {
      const mints = MOCK_KNOWN_MINTS.map(m =>
        m.name === 'Bravo Mint' ? { ...m, discoveredAt: new Date(Date.now() - 30 * 86_400_000).toISOString() } : m
      )
      route.fulfill({ json: mints })
    })
    await page.reload()
    await expect(page.locator('.tool-title', { hasText: 'Find a mint for me' })).toBeVisible()

    await page.getByRole('radio', { name: 'USD', exact: true }).click()
    await page.locator('.wizard-opt', { hasText: 'Small' }).click()
    await page.locator('.wizard-opt', { hasText: 'Reliable' }).click()
    await page.locator('.wizard-opt', { hasText: 'Fast from here' }).click()
    await page.getByRole('button', { name: /Find my mint/ }).click()

    await expect(page.locator('.wizard-rec-row')).toHaveCount(1)
    await expect(page.locator('.wizard-rec-row')).toContainText('Bravo Mint')
  })

  test('Best Mint Wizard excludes mints younger than 14 days (recommendation age gate)', async ({ page }) => {
    await openWizard(page)
    // Bravo is 10 days old in the shared fixture — below MIN_RECOMMENDATION_AGE_DAYS — so
    // for sat (Alpha/Bravo/Delta all advertise it) it must never appear as a recommendation,
    // and since only 2 of the 3 sat mints are old enough, a "fewer than 3" note shows.
    await page.getByRole('radio', { name: 'SAT', exact: true }).click()
    await page.locator('.wizard-opt', { hasText: 'Small' }).click()
    await page.locator('.wizard-opt', { hasText: 'Reliable' }).click()
    await page.locator('.wizard-opt', { hasText: 'Fast from here' }).click()
    await page.getByRole('button', { name: /Find my mint/ }).click()

    await expect(page.locator('.wizard-rec-row').first()).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('.wizard-rec-row')).toHaveCount(2)
    await expect(page.locator('.wizard-rec-row', { hasText: 'Bravo Mint' })).toHaveCount(0)
    await expect(page.locator('.wizard-rec-count-note')).toContainText('Only 2 matching mints found')
  })

  test('Best Mint Wizard shows a clear empty state when zero candidates match', async ({ page }) => {
    await openWizard(page)
    // usd is only advertised by Bravo, which is too young (10d) for the age gate.
    await page.getByRole('radio', { name: 'USD', exact: true }).click()
    await page.locator('.wizard-opt', { hasText: 'Small' }).click()
    await page.locator('.wizard-opt', { hasText: 'Reliable' }).click()
    await page.locator('.wizard-opt', { hasText: 'Fast from here' }).click()
    await page.getByRole('button', { name: /Find my mint/ }).click()

    await expect(page.locator('.wizard-no-results')).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('.wizard-rec-row')).toHaveCount(0)
  })

  test('Best Mint Wizard "What matters" step is multi-select and Find asks for a priority until something is checked', async ({ page }) => {
    await openWizard(page)
    await page.getByRole('radio', { name: 'SAT', exact: true }).click()
    await page.locator('.wizard-opt', { hasText: 'Small' }).click()

    const fastOpt = page.locator('.wizard-opt', { hasText: 'Fast from here' })
    const reliableOpt = page.locator('.wizard-opt', { hasText: 'Reliable' })
    await expect(page.locator('.wizard-hint')).toHaveText('Pick at least one priority')

    await fastOpt.click()
    await expect(page.locator('.wizard-hint')).toHaveCount(0)
    await expect(fastOpt).toHaveClass(/active/)

    // Both stay checked at once — this is a multi-select, not the old single-select preference.
    await reliableOpt.click()
    await expect(fastOpt).toHaveClass(/active/)
    await expect(reliableOpt).toHaveClass(/active/)

    // Unchecking everything brings the hint back.
    await fastOpt.click()
    await reliableOpt.click()
    await expect(page.locator('.wizard-hint')).toHaveText('Pick at least one priority')
  })

  test('Best Mint Wizard "What matters" step hides advanced options behind a disclosure', async ({ page }) => {
    await openWizard(page)
    await page.getByRole('radio', { name: 'SAT', exact: true }).click()
    await page.locator('.wizard-opt', { hasText: 'Small' }).click()
    await page.locator('.wizard-opt', { hasText: 'Reliable' }).click()

    for (const name of ['Fast from here', 'Reliable', 'Lightning in and out'])
      await expect(page.locator('.wizard-opt', { hasText: name })).toBeVisible()
    const toggle = page.getByRole('button', { name: 'Advanced options' })
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(page.locator('.wizard-opt', { hasText: 'Restore from seed' })).toHaveCount(0)

    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    for (const name of ['Restore from seed', 'Locked payments', 'Live updates'])
      await expect(page.locator('.wizard-opt', { hasText: name })).toBeVisible()
  })

  test('Best Mint Wizard shows the count of active choices as a badge on the Advanced toggle and a "Pick at least one priority" hint', async ({ page }) => {
    await openWizard(page)
    await page.getByRole('radio', { name: 'SAT', exact: true }).click()
    await expect(page.locator('.wizard-hint')).toHaveText('Pick an amount')
    await page.locator('.wizard-opt', { hasText: 'Small' }).click()
    await expect(page.locator('.wizard-hint')).toHaveText('Pick at least one priority')
    const badge = page.getByTestId('wizard-adv-badge')
    await expect(badge).toHaveCount(0) // nothing selected inside: no badge

    await page.getByRole('button', { name: 'Advanced options' }).click()
    await page.locator('.wizard-opt', { hasText: 'Restore from seed' }).click()
    await expect(page.locator('.wizard-hint')).toHaveCount(0)
    await expect(badge).toHaveText('1')
    await expect(page.getByRole('button', { name: /^Advanced options\s+1 selected$/ })).toBeVisible()

    await page.locator('.wizard-opt', { hasText: 'Locked payments' }).click()
    await expect(badge).toHaveText('2')
    await expect(page.getByRole('button', { name: /^Advanced options\s+2 selected$/ })).toBeVisible()

    // Collapsing keeps the badge, so a selected choice is never silently hidden.
    await page.getByRole('button', { name: /Advanced options/ }).click()
    await expect(page.getByRole('button', { name: /^Advanced options\s+2 selected$/ })).toHaveAttribute('aria-expanded', 'false')
    await expect(badge).toHaveText('2')
    await expect(badge).toBeVisible()
  })

  test('Best Mint Wizard: "Preferred software" and "Max latency" live inside Advanced options, as option cards, after Live updates', async ({ page }) => {
    await openWizard(page)
    await page.getByRole('radio', { name: 'SAT', exact: true }).click()
    await page.locator('.wizard-opt', { hasText: 'Small' }).click()
    await page.locator('.wizard-opt', { hasText: 'Reliable' }).click()
    const soft = page.getByRole('radiogroup', { name: 'Preferred software' })
    const lat = page.getByRole('radiogroup', { name: 'Max latency (measured from your browser)' })
    // collapsed: not in the page at all
    await expect(soft).toHaveCount(0)
    await expect(lat).toHaveCount(0)
    await expect(page.getByText('Preferred software', { exact: true })).toHaveCount(0)

    await page.getByRole('button', { name: 'Advanced options' }).click()
    await expect(soft).toBeVisible()
    await expect(lat).toBeVisible()
    // order inside the panel, and the same card look as the other options (same label class and size, same weight and colour)
    const labels = await page.locator('#wizard-advanced .wizard-opt-label').allInnerTexts()
    expect(labels).toEqual(['Restore from seed', 'Locked payments', 'Live updates', 'Preferred software', 'Max latency'])
    const style = (loc: ReturnType<typeof page.locator>) => loc.evaluate(el => { const c = getComputedStyle(el); return [c.fontSize, c.fontWeight, c.color].join('|') })
    const card = await style(page.locator('#wizard-advanced .wizard-opt-label', { hasText: 'Restore from seed' }))
    expect(await style(page.locator('#wizard-advanced .wizard-opt-label', { hasText: 'Preferred software' }))).toBe(card)
    expect(await style(page.locator('#wizard-advanced .wizard-opt-label', { hasText: 'Max latency' }))).toBe(card)
    await expect(page.locator('#wizard-advanced .wizard-opt-group')).toHaveCount(2)
    // no leftovers outside the panel
    await expect(page.locator('.wizard-q')).toHaveCount(3)

    // the choices keep working and count on the badge ("Any" does not)
    const badge = page.getByTestId('wizard-adv-badge')
    await expect(badge).toHaveCount(0)
    await soft.getByRole('radio', { name: 'Nutshell', exact: true }).click()
    await expect(badge).toHaveText('1')
    await lat.getByRole('radio', { name: 'Under 600 ms' }).click()
    await expect(badge).toHaveText('2')
    await lat.getByRole('radio', { name: 'Any' }).click()
    await expect(badge).toHaveText('1')
    await soft.getByRole('radio', { name: 'Any' }).click()
    await expect(badge).toHaveCount(0)
  })

  test('Best Mint Wizard "Live updates" (WebSocket) filter excludes mints without NUT-17', async ({ page }) => {
    await openWizard(page)
    // Fixture: Alpha (nutCount 12) and Delta (14) advertise NUT-17; Bravo (8) does not.
    await page.getByRole('radio', { name: 'SAT', exact: true }).click()
    await page.locator('.wizard-opt', { hasText: 'Small' }).click()
    await page.locator('.wizard-opt', { hasText: 'Reliable' }).click()
    await page.getByRole('button', { name: /Advanced options/ }).click()
    await page.locator('.wizard-opt', { hasText: 'Live updates' }).click()
    await page.getByRole('button', { name: /Find my mint/ }).click()

    await expect(page.locator('.wizard-rec-row').first()).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('.wizard-rec-row', { hasText: 'Bravo Mint' })).toHaveCount(0)
  })

  test('Best Mint Wizard "Reliable" checkbox weights results toward Reliability Score', async ({ page }) => {
    await openWizard(page)
    await page.getByRole('radio', { name: 'SAT', exact: true }).click()
    await page.locator('.wizard-opt', { hasText: 'Small' }).click()
    await page.locator('.wizard-opt', { hasText: 'Reliable' }).click()
    await page.getByRole('button', { name: /Find my mint/ }).click()

    // Alpha has the highest Reliability Score (92) among sat mints old enough for the
    // age gate (Alpha 92, Delta 78) — weighting toward reliability alone should rank it first.
    await expect(page.locator('.wizard-rec-row').first()).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('.wizard-rec-row').first()).toContainText('Alpha Mint')
  })
})

test.describe('Tools wizard on touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  test('Best Mint Wizard: a tapped-then-deselected card does not keep a sticky hover border', async ({ page }) => {
    await openWizard(page)
    await page.getByRole('radio', { name: 'SAT', exact: true }).tap()
    await page.locator('.wizard-opt', { hasText: 'Small' }).tap()

    const card = page.locator('.wizard-opt', { hasText: 'Lightning in and out' })
    const untouched = page.locator('.wizard-opt', { hasText: 'Fast from here' })
    const border = (l: typeof card) => l.evaluate(el => getComputedStyle(el).borderTopColor)
    const unselected = await border(untouched)

    await card.tap()
    await expect(card).toHaveClass(/active/)
    expect(await border(card)).not.toBe(unselected)

    await card.tap()
    await expect(card).not.toHaveClass(/active/)
    expect(await border(card)).toBe(unselected)
  })

  test('Best Mint Wizard: size labels follow the selected currency', async ({ page }) => {
    await openWizard(page)
    const small = page.locator('.wizard-opt', { hasText: 'Small' })
    // In words since the 2026-11-19 redesign.
    await expect(small.locator('.wizard-opt-sub')).toHaveCount(0) // no currency yet, no amounts
    await page.getByRole('radio', { name: 'SAT', exact: true }).tap()
    await expect(small).toContainText('under 10,000 sat')
    await page.getByRole('radio', { name: 'USD', exact: true }).tap()
    await expect(small).toContainText('under about $10')
    await expect(page.locator('.wizard-opt', { hasText: 'Large' })).toContainText('over about $100')
    await expect(page.locator('.wizard-opt', { hasText: 'Large' })).not.toContainText('sats')
  })
})

test.describe('Token Inspector result grid, labels and mobile actions', () => {
  const MINT = MOCK_MINTS[0]!.url
  const run = async (page: import('@playwright/test').Page, checkstate: 'UNSPENT' | 'SPENT' = 'UNSPENT') => {
    const fx = makeDleqMint(MINT, [{ amount: 1, dleq: 'valid' }, { amount: 2, dleq: 'valid' }])
    await serveMintInPage(page, fx, { checkstate })
    await page.reload()
    await expect(page.locator('.tool-title', { hasText: 'Token inspector' })).toBeVisible()
    await page.locator('.token-input').fill(fx.token)
    await page.getByRole('button', { name: 'Inspect token' }).click()
    await expect(page.locator('.token-details')).toBeVisible()
    return fx
  }

  test('check button reads "Check again" after any spent check and resets when the token is edited', async ({ page }) => {
    const fx = await run(page)
    await expect(page.getByRole('button', { name: 'Check if spent' })).toBeVisible()
    await page.getByRole('button', { name: 'Check if spent' }).click()
    await expect(page.locator('[data-testid="token-verdict"][data-checked="true"]')).toContainText('Not spent', { timeout: 15_000 })
    await expect(page.getByRole('button', { name: 'Check again' })).toBeEnabled()
    await expect(page.getByRole('button', { name: 'Check if spent' })).toHaveCount(0)

    // Checking again keeps the label after it settles.
    await page.getByRole('button', { name: 'Check again' }).click()
    await expect(page.getByRole('button', { name: 'Check again' })).toBeEnabled({ timeout: 15_000 })

    await page.locator('.token-input').fill(fx.token + ' ')
    await page.locator('.token-input').fill(fx.token)
    await page.getByRole('button', { name: 'Inspect token' }).click()
    await expect(page.locator('.token-details')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Check if spent' })).toBeVisible()
  })

  test('amount uses the normal text colour, not the accent; the mint name is the UI font at weight 600 (a link to its page)', async ({ page }) => {
    await run(page)
    const colours = await page.evaluate(() => {
      const probe = (v: string) => {
        const el = document.createElement('span'); el.style.color = v; document.body.appendChild(el)
        const c = getComputedStyle(el).color; el.remove(); return c
      }
      const amount = document.querySelector('[data-testid="token-amount"]') as HTMLElement
      const name = document.querySelector('.trc-name') as HTMLElement
      const sub = document.querySelector('.trc-host') as HTMLElement
      const nameCS = getComputedStyle(name)
      return {
        amount: getComputedStyle(amount).color, accent: probe('var(--accent)'), text: probe('var(--text)'),
        nameFont: nameCS.fontFamily, nameWeight: nameCS.fontWeight, nameSize: nameCS.fontSize,
        subFont: getComputedStyle(sub).fontFamily, amountFont: getComputedStyle(amount).fontFamily,
        bodyFont: getComputedStyle(document.body).fontFamily,
      }
    })
    expect(colours.amount).not.toBe(colours.accent)
    expect(colours.amount).toBe(colours.text)
    expect(colours.nameWeight).toBe('600')
    expect(colours.nameSize).toBe('16px')
    expect(colours.nameFont).toBe(colours.bodyFont)
    expect(colours.subFont).toMatch(/MintRadar Sans Mono/)
    // 2026-11-18 type change: numbers are set in the body face with tabular figures, no longer in a monospace face.
    expect(colours.amountFont).toBe(colours.bodyFont)
  })

  test('the values of the details table are lighter than bold (weight < 600); only the amount above is bold', async ({ page }) => {
    await run(page)
    const weights = await page.locator('.token-details .tdt-value').evaluateAll(els =>
      els.map(e => Number(getComputedStyle(e).fontWeight)))
    expect(weights.length).toBeGreaterThanOrEqual(4)
    for (const w of weights) expect(w).toBeLessThan(600)
    expect(Number(await page.getByTestId('token-amount').evaluate(e => getComputedStyle(e).fontWeight))).toBeGreaterThanOrEqual(680)
  })

  test('390px: Check if spent and Redeem take their own rows; Open in cashu.me shares the last row with the ⓘ, 44px tall', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await run(page)
    const box = async (name: RegExp, role: 'link' | 'button') => (await page.getByRole(role, { name }).boundingBox())!
    const row = (await page.locator('.token-actions').boundingBox())!
    const redeem = await box(/Redeem to Lightning/, 'link')
    const wallet = await box(/Open in cashu.me/, 'link')
    const info = await box(/About these buttons/, 'button')

    expect(redeem.width).toBeGreaterThan(row.width - 50)
    expect(wallet.y).toBeGreaterThan(redeem.y + redeem.height - 1)
    expect(Math.abs((info.y + info.height / 2) - (wallet.y + wallet.height / 2))).toBeLessThanOrEqual(4)
    expect(redeem.height).toBeGreaterThanOrEqual(44)
    expect(wallet.height).toBeGreaterThanOrEqual(44)
  })
})

test.describe('Token Inspector mint icon (proxied for tracked mints, initials otherwise)', () => {
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
  const inspect = async (page: import('@playwright/test').Page, mintUrl: string) => {
    const fx = makeDleqMint(mintUrl, [{ amount: 1, dleq: 'valid' }])
    await serveMintInPage(page, fx)
    await page.reload()
    await page.locator('.token-input').fill(fx.token)
    await page.getByRole('button', { name: 'Inspect token' }).click()
    await expect(page.locator('.token-details')).toBeVisible()
  }

  test('untracked mint: its initials, built locally (owner 2026-11-28: always a picture), and no icon request of any kind', async ({ page }) => {
    const requests: string[] = []
    page.on('request', r => requests.push(r.url()))
    const host = 'https://untracked-mint.example'
    await inspect(page, host)
    await expect(page.locator('.token-details div.trc-mint-icon')).toBeVisible()
    await expect(page.locator('.token-details img.trc-mint-icon')).toHaveCount(0)
    await expect(page.locator('.trc-name')).toHaveText('untracked-mint.example')
    await flush(page)
    expect(requests.filter(u => u.includes('/api/mint/icon') || u.startsWith(host))).toEqual([])
    expect(requests.filter(u => /\.(png|jpe?g|gif|webp|svg|ico)(\?|$)/i.test(u) && !u.startsWith(new URL(page.url()).origin))).toEqual([])
  })

  test('tracked mint with an icon: tile loads through our own icon proxy', async ({ page }) => {
    const tracked = MOCK_KNOWN_MINTS[0]!
    await page.route('**/api/mints/known', route => route.fulfill({ json: MOCK_KNOWN_MINTS.map((m, i) => i === 0 ? { ...m, iconUrl: 'https://x.example/i.png' } : m) }))
    const iconReqs: string[] = []
    await page.route('**/api/mint/icon**', route => { iconReqs.push(route.request().url()); return route.fulfill({ body: PNG, contentType: 'image/png' }) })
    await page.reload()
    await inspect(page, tracked.url)
    const img = page.locator('.token-details img.trc-mint-icon')
    await expect(img).toBeVisible()
    await expect.poll(() => iconReqs.length).toBeGreaterThan(0)
    expect(iconReqs.every(u => u.includes('/api/mint/icon?url='))).toBe(true)
  })

  test('tracked mint without an icon: initials tile, 32px at every width, no overflow', async ({ page }) => {
    const tracked = MOCK_KNOWN_MINTS[0]!
    await inspect(page, tracked.url)
    const tile = page.locator('.token-details div.trc-mint-icon')
    await expect(tile).toBeVisible()
    await expect(tile).toHaveText(/^[A-Z0-9]{2}$/i)
    for (const w of [360, 390, 1440]) {
      await page.setViewportSize({ width: w, height: 900 })
      expect(Math.round((await tile.boundingBox())!.width)).toBe(32)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
    }
  })
})

test.describe('Best Mint wizard currency control', () => {
  test('lists units as SAT, MSAT, USD, EUR (owner 2026-12-15, review U3; the cards keep SAT, USD, EUR, then MSAT)', async ({ page }) => {
    await openWizard(page)
    // API order is deliberately scrambled; the wizard must not echo it.
    const mints = MOCK_KNOWN_MINTS.map((m, i) => ({ ...m, online: true, units: i === 0 ? ['msat', 'eur', 'usd', 'sat'] : ['eur', 'sat'] }))
    await page.route('**/api/mints/known', r => r.fulfill({ json: mints }))
    await page.reload()
    const opts = page.getByRole('radiogroup', { name: 'Currency unit' }).getByRole('radio')
    await expect(opts).toHaveText(['SAT', 'MSAT', 'USD', 'EUR'])
    await expect(page.getByRole('radiogroup', { name: 'Currency unit' }).getByRole('radio', { checked: true })).toHaveCount(0) // nothing preselected (owner 2026-12-23)
  })

  test('is one joined control: segments touch, share an outer border, selection still works', async ({ page }) => {
    await openWizard(page)
    await page.setViewportSize({ width: 390, height: 844 })
    const group = page.getByRole('radiogroup', { name: 'Currency unit' })
    const opts = group.getByRole('radio')
    await expect(opts).toHaveText(['SAT', 'USD'])

    const boxes = await opts.evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return { x: r.x, right: r.right, h: r.height } }))
    for (let i = 1; i < boxes.length; i++) expect(Math.abs(boxes[i]!.x - boxes[i - 1]!.right)).toBeLessThan(1.5)
    for (const b of boxes) expect(Math.abs(b.h - 36)).toBeLessThanOrEqual(1)
    // Full width on mobile: the segments fill the group.
    const g = (await group.boundingBox())!
    expect(boxes[boxes.length - 1]!.right).toBeGreaterThan(g.x + g.width - 3)

    const styles = await group.evaluate(el => {
      const cs = getComputedStyle(el); const seg = el.querySelectorAll('button')
      return { outer: cs.borderTopWidth, gap: cs.columnGap, first: getComputedStyle(seg[0]!).borderLeftWidth, second: getComputedStyle(seg[1]!).borderLeftWidth }
    })
    expect(styles.outer).toBe('1px')
    expect(['normal', '0px']).toContain(styles.gap)
    expect(styles.first).toBe('0px')
    expect(styles.second).toBe('1px') // the 1px divider

    await opts.nth(0).click()
    await expect(opts.nth(0)).toHaveAttribute('aria-checked', 'true')
    await opts.nth(1).click()
    await expect(opts.nth(1)).toHaveAttribute('aria-checked', 'true')
    await expect(opts.nth(0)).toHaveAttribute('aria-checked', 'false')
    // Selected = tint + text colour, no separate accent border around the segment.
    expect(await opts.nth(1).evaluate(el => getComputedStyle(el).borderTopWidth)).toBe('0px')
  })

  test('390px: a click 3px above / below the visible segment still selects it, and the extension overlaps nothing interactive', async ({ page }) => {
    await openWizard(page)
    await page.setViewportSize({ width: 390, height: 844 })
    const group = page.getByRole('radiogroup', { name: 'Currency unit' })
    const opts = group.getByRole('radio')
    // Re-measure before each click: selecting a unit can change the content below and shift the control.
    const clickOffset = async (dy: 'above' | 'below') => {
      // Centre the control first: the page now opens with a header, so the sticky navbar could otherwise cover the 3px band above it.
      await opts.nth(1).evaluate(el => el.scrollIntoView({ block: 'center' }))
      const b = (await opts.nth(1).boundingBox())!
      await page.mouse.click(b.x + b.width / 2, dy === 'above' ? b.y - 3 : b.y + b.height + 3)
    }
    for (const dy of ['above', 'below'] as const) {
      await opts.nth(0).click()
      await expect(opts.nth(0)).toHaveAttribute('aria-checked', 'true')
      await clickOffset(dy)
      await expect(opts.nth(1)).toHaveAttribute('aria-checked', 'true')
    }
    // Nothing else interactive within 4px above or below the control.
    const clash = await group.evaluate(el => {
      const r = el.getBoundingClientRect(); const hits: string[] = []
      for (const y of [r.top - 4, r.bottom + 4]) for (let x = r.left; x < r.right; x += 6) {
        const t = document.elementFromPoint(x, y)?.closest('button,a,input,[role=radio]')
        if (t) hits.push(t.className || t.tagName)
      }
      return hits
    })
    expect(clash).toEqual([])
  })

  test('desktop control is compact (about 36px tall)', async ({ page }) => {
    await openWizard(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    const h = (await page.getByRole('radiogroup', { name: 'Currency unit' }).getByRole('radio').first().boundingBox())!.height
    expect(h).toBeLessThan(44)
  })
})

// ── Token Inspector: cancelling in-flight mint requests, and timeouts ─────────────────
//
// Unlike the specs above, these need the mint requests to be REAL network requests, so the
// browser itself can report them as aborted. The dev server's CSP (connect-src 'self' wss: ws:)
// would block them before page.route() sees them, so the document's CSP header is stripped
// (test-only; production CSP is untouched) and the fixture mint is served through page.route().
test.describe('Token Inspector cancellation and timeouts', () => {
  const MINT = 'https://fixture-mint.example'
  type Mode = 'ok' | 'hold' | 'hang'

  async function serveRealMint(page: import('@playwright/test').Page, opts: { clock?: boolean } = {}) {
    const fx = makeDleqMint(MINT, [{ amount: 1, dleq: 'valid' }, { amount: 2, dleq: 'valid' }])
    const modes: Record<string, Mode> = {}                 // path → behaviour, changeable mid-test
    const hits: string[] = []
    const releases: (() => void)[] = []
    const failed: { url: string; error: string }[] = []
    page.on('requestfailed', r => failed.push({ url: r.url(), error: r.failure()?.errorText ?? '' }))

    await page.route(u => u.pathname === '/tools', async route => {
      const res = await route.fetch()
      const headers = { ...res.headers() }
      delete headers['content-security-policy']
      await route.fulfill({ response: res, headers })
    })
    await page.route(`${MINT}/**`, async route => {
      const path = new URL(route.request().url()).pathname
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
      hits.push(path)
      const mode = modes[path] ?? 'ok'
      if (mode === 'hang') return new Promise<void>(() => undefined)
      if (mode === 'hold') await new Promise<void>(resolve => releases.push(resolve))
      const body =
        path === '/v1/info' ? fx.routes.info
        : path === '/v1/keysets' ? fx.routes.keysets
        : path === '/v1/keys' ? fx.routes.keys
        : path === '/v1/checkstate'
          ? { states: (JSON.parse(route.request().postData() ?? '{}').Ys as string[]).map(Y => ({ Y, state: 'UNSPENT', witness: null })) }
          : null
      // The browser may already have aborted a held request; fulfilling it then throws.
      await route.fulfill({ status: body ? 200 : 404, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) }).catch(() => undefined)
    })
    if (opts.clock) await page.clock.install()
    await page.reload()
    await expect(page.locator('.tool-title', { hasText: 'Token inspector' })).toBeVisible()
    return {
      token: fx.token,
      modes,
      hits,
      failed,
      releaseAll: () => { releases.splice(0).forEach(r => r()) },
      releaseOldest: () => { releases.shift()?.() },
    }
  }

  const inspectBtn = (page: import('@playwright/test').Page) => page.getByRole('button', { name: /Inspect token|Inspecting|Verifying with mint/ })
  const startInspect = async (page: import('@playwright/test').Page, token: string) => {
    await page.locator('.token-input').fill(token)
    await inspectBtn(page).click()
  }

  test('editing the textarea while Check if spent is pending: no stale result under the new text', async ({ page }) => {
    const mint = await serveRealMint(page)
    mint.modes['/v1/checkstate'] = 'hold'
    await startInspect(page, mint.token)
    await expect(page.locator('.token-verify-result.tv-ok')).toBeVisible({ timeout: 15_000 })

    await page.getByRole('button', { name: /Check if spent/ }).click()
    await expect(page.getByRole('button', { name: /Checking with mint/ })).toBeVisible()
    await expect.poll(() => mint.hits.includes('/v1/checkstate')).toBe(true)

    // Edit while the request is pending (a trailing newline: a different textarea value, the same token).
    await page.locator('.token-input').fill(mint.token + '\n')
    await expect(page.getByTestId('token-verdict')).toHaveCount(0)      // initial state for the new text
    await expect(page.locator('.token-details')).toHaveCount(0)

    // Inspect the new text so the spent panel exists again, THEN let the old request finish:
    // a stale write would now appear under the new text.
    await inspectBtn(page).click()
    await expect(page.locator('.token-verify-result.tv-ok')).toBeVisible({ timeout: 15_000 })
    mint.releaseAll()
    await flush(page) // the stale response (if the app would still apply it) has been delivered and processed

    await expect(page.locator('[data-testid="token-verdict"][data-checked="true"]')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Check if spent' })).toBeEnabled()
    await expect(page.getByRole('button', { name: 'Check again' })).toHaveCount(0)
  })

  test('editing the textarea while Inspect is pending (/v1/keys): no stale result, button usable at once', async ({ page }) => {
    const mint = await serveRealMint(page)
    mint.modes['/v1/keys'] = 'hold'
    await startInspect(page, mint.token)
    await expect(inspectBtn(page)).toHaveText(/Verifying with mint/)
    await expect.poll(() => mint.hits.includes('/v1/keys')).toBe(true)

    await page.locator('.token-input').fill(mint.token + '\n')
    // No leftover "Verifying…" / disabled state from the discarded run, and the initial state is back.
    await expect(inspectBtn(page)).toHaveText('Inspect token')
    await expect(inspectBtn(page)).toBeEnabled()
    await expect(page.locator('.token-details')).toHaveCount(0)

    // Start a second run for the new text (its /v1/keys is held too), then release ONLY the old
    // request: a stale write would flip this run to idle with a result while it is still pending.
    await inspectBtn(page).click()
    await expect(inspectBtn(page)).toHaveText(/Verifying with mint/)
    await expect.poll(() => mint.hits.filter(h => h === '/v1/keys').length).toBe(2)
    mint.releaseOldest()
    await flush(page) // the old run's response has been delivered and processed
    await expect(inspectBtn(page)).toHaveText(/Verifying with mint/)
    await expect(page.locator('.token-verify-result.tv-ok')).toHaveCount(0)

    mint.releaseAll()                                              // the new run completes normally
    await expect(page.locator('.token-verify-result.tv-ok')).toBeVisible({ timeout: 15_000 })
    await expect(inspectBtn(page)).toHaveText('Inspect token')
  })

  test('editing the textarea really aborts the in-flight requests (browser reports ERR_ABORTED)', async ({ page }) => {
    const mint = await serveRealMint(page)
    mint.modes['/v1/checkstate'] = 'hold'
    mint.modes['/v1/keys'] = 'hold'
    await startInspect(page, mint.token)
    await expect.poll(() => mint.hits.includes('/v1/keys')).toBe(true)
    await page.locator('.token-input').fill('')
    await expect.poll(() => mint.failed.some(f => f.url.endsWith('/v1/keys') && f.error === 'net::ERR_ABORTED')).toBe(true)

    // Same for the Check request.
    mint.modes['/v1/keys'] = 'ok'
    await startInspect(page, mint.token)
    await expect(page.locator('.token-verify-result.tv-ok')).toBeVisible({ timeout: 15_000 })
    await page.getByRole('button', { name: /Check if spent/ }).click()
    await expect.poll(() => mint.hits.includes('/v1/checkstate')).toBe(true)
    await page.locator('.token-input').fill('')
    await expect.poll(() => mint.failed.some(f => f.url.endsWith('/v1/checkstate') && f.error === 'net::ERR_ABORTED')).toBe(true)
  })

  test('a mint that never answers: Inspect shows the timeout state, the button is idle, a retry succeeds', async ({ page }) => {
    const mint = await serveRealMint(page, { clock: true })
    mint.modes['/v1/keys'] = 'hang'
    await startInspect(page, mint.token)
    await expect.poll(() => mint.hits.includes('/v1/keys')).toBe(true)

    await page.clock.fastForward(11_000)                          // past the 10 s per-request limit
    const result = page.locator('.token-verify-result')
    await expect(result).toContainText(/Could not reach the mint \(try again later\)/)
    await expect(result).toHaveClass(/tv-unknown/)
    await expect(inspectBtn(page)).toHaveText('Inspect token')
    await expect(inspectBtn(page)).toBeEnabled()
    await expect.poll(() => mint.failed.some(f => f.url.endsWith('/v1/keys') && f.error === 'net::ERR_ABORTED')).toBe(true)

    mint.modes['/v1/keys'] = 'ok'                                 // retry against a working mint
    await inspectBtn(page).click()
    await expect(page.locator('.token-verify-result.tv-ok')).toBeVisible({ timeout: 15_000 })
  })

  test('a mint that never answers /v1/checkstate: Check shows "didn\'t answer in time", stays accented, retry succeeds', async ({ page }) => {
    const mint = await serveRealMint(page, { clock: true })
    mint.modes['/v1/checkstate'] = 'hang'
    await startInspect(page, mint.token)
    await expect(page.locator('.token-verify-result.tv-ok')).toBeVisible({ timeout: 15_000 })

    await page.getByRole('button', { name: /Check if spent/ }).click()
    await expect.poll(() => mint.hits.includes('/v1/checkstate')).toBe(true)
    await page.clock.fastForward(11_000)

    const spent = page.locator('[data-testid="token-verdict"][data-checked="true"]')
    await expect(spent).toContainText("The mint didn't answer in time.")
    await expect(spent).not.toContainText(/aborted|timed out after/i)
    const again = page.getByRole('button', { name: 'Check again' })
    await expect(again).toBeEnabled()
    // tokenActionState: after an error or timeout "Check if spent" stays the accented action.
    await expect(again).toHaveClass(/token-action-accent/)
    await expect(page.getByRole('link', { name: /Redeem to Lightning/ })).not.toHaveClass(/token-action-accent/)

    mint.modes['/v1/checkstate'] = 'ok'
    await again.click()
    await expect(page.locator('[data-testid="token-verdict"][data-checked="true"]')).toContainText('Not spent', { timeout: 15_000 })
  })
})

import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { installApiMocks, mockRelays } from './fixtures/mocks'
import { nsecWay, wayNames } from './fixtures/loginDialog'

const PK = '2'.repeat(64)

// Inject a window.nostr NIP-07 mock (NOT logged in — no persisted session).
// `mode` controls whether getPublicKey resolves or rejects.
async function injectExtension(page: Page, mode: 'ok' | 'reject') {
  await page.addInitScript(({ PK, mode }) => {
    ;(window as unknown as { nostr: unknown }).nostr = {
      getPublicKey: async () => {
        if (mode === 'reject') throw new Error('User rejected the request')
        return PK
      },
      signEvent: async (e: Record<string, unknown>) => ({ ...e, id: 'f'.repeat(64), pubkey: PK, sig: '0'.repeat(128) }),
      nip04: { encrypt: async (_p: string, t: string) => t, decrypt: async (_p: string, t: string) => t },
      nip44: { encrypt: async (_p: string, t: string) => t, decrypt: async (_p: string, t: string) => t },
    }
  }, { PK, mode })
}

async function openModal(page: Page) {
  await mockRelays(page)
  await installApiMocks(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Log in', exact: true }).click()
  await page.waitForSelector('.nostr-modal')
}

const extWay = (page: Page) => page.getByRole('button', { name: 'Continue with the extension' })

test('extension available: it is the first way and one click logs in', async ({ page }) => {
  await injectExtension(page, 'ok')
  await openModal(page)
  await expect(wayNames(page)).toHaveText(['Browser extension', 'Signer app', 'Paste a Nostr (nsec) key'])

  await extWay(page).click()
  // no focused view with a Connect button — it just connects
  await expect(page.locator('.nostr-modal')).toHaveCount(0, { timeout: 5000 })
  await expect(page.locator('.navbar-profile')).toBeVisible()
  await page.locator('.navbar-profile').click()
  await expect(page.locator('.navbar-method-badge')).toHaveText('Extension')
})

test('extension missing: the row says so and links to Alby', async ({ page }) => {
  await openModal(page) // no injectExtension → window.nostr undefined

  await expect(extWay(page)).toHaveCount(0)
  const row = page.locator('.nostr-way-row', { hasText: 'Browser extension' })
  await expect(row).toContainText('Not found in this browser')
  await expect(row.getByRole('link', { name: 'Get Alby' })).toHaveAttribute('href', 'https://getalby.com')
})

test('extension rejects the request: focused view surfaces the error with Try again', async ({ page }) => {
  await injectExtension(page, 'reject')
  await openModal(page)

  await extWay(page).click()
  await expect(page.locator('.nostr-auth-error')).toBeVisible({ timeout: 5000 })
  await expect(page.locator('.nostr-modal')).toBeVisible()
  const retry = page.getByRole('button', { name: 'Try again' })
  await expect(retry).toBeVisible()
  expect(await retry.textContent()).not.toContain('⚡')
})

test('nsec screen: where the key is kept, the warning with an icon and the way to a signer app', async ({ page }) => {
  await openModal(page)
  await nsecWay(page).click()
  await expect(page.locator('.nostr-modal-subtitle')).toHaveText(
    'Kept in this tab’s memory and wiped when you log out or reload.')
  const warn = page.locator('.nostr-advanced-warn')
  await expect(warn).toContainText(
    'Anyone who gets this key controls your Nostr account.')
  await expect(warn.locator('svg')).toHaveCount(1)
  expect(await warn.textContent()).not.toContain('⚠')
  const connect = page.getByRole('button', { name: 'Connect' })
  await expect(connect).toBeDisabled()
  await warn.getByRole('button', { name: 'Use a signer app instead' }).click()
  await expect(page.locator('.nostr-qr-wrap svg')).toBeVisible()
})

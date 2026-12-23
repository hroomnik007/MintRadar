import type { Page } from '@playwright/test'

// The login dialog since G1 (2026-12-22): one way first with a button (the signer app, or the extension on a desktop that has
// one), the others as rows under it.

/** Opens the signer app view from the dialog's first screen, wherever that way stands. */
export const signerWay = (page: Page) => page.getByRole('button', { name: /^(Show the code|Open my signer app|Signer app\b)/ })
export const nsecWay = (page: Page) => page.getByRole('button', { name: /^Paste a Nostr \(nsec\) key/ })
/** The names of the ways, top to bottom. */
export const wayNames = (page: Page) => page.locator('.nostr-way-title, .nostr-way-row b')

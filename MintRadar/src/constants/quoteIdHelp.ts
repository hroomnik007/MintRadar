// Where each wallet shows the quote ID of a Lightning withdrawal (Stuck payment check on Tools). Read in the wallets'
// public source code on 2026-12-26, not tried in the apps; names are the English ones on the wallet's own screen.
export const QUOTE_ID_STEPS: readonly { wallet: string; steps: string }[] = [
  { wallet: 'Bey Wallet', steps: 'Open the payment, then its menu and Technical details. Copy Quote ID.' },
  { wallet: 'Cashu.me app', steps: 'Open the payment, then Details. Copy Quote ID.' },
  { wallet: 'Linky', steps: 'Open the unfinished payment. Copy Mint quote ID under Technical details.' },
  { wallet: 'Macadamia', steps: 'Open the payment, then Show details. Copy Quote ID.' },
  { wallet: 'Minibits', steps: 'Open the payment. Under Audit trail tap Show, then Copy, and paste it all here.' },
  { wallet: 'Nutshell', steps: 'Run "cashu invoices". Copy the ID under Melt quote.' },
  { wallet: 'Nutstash in a browser', steps: 'Open the payment, copy the address of the page and paste it here.' },
  { wallet: 'Sovran', steps: 'Open the payment, then Details. Copy Quote ID.' },
]

/** No screen of these shows it (Agicash has a page with it, but nothing links there, and it lists the ecash itself). */
export const WALLETS_WITHOUT_QUOTE_ID = 'We did not find it in 0xChat, Agicash, Cashu.me in a browser, Numo or Zeus. With these, send your invoice to the operator of the mint.'

// Where each wallet shows the quote ID of a Lightning withdrawal (Stuck payment check on Tools). Read in the wallets'
// public source code on 2026-12-26, not tried in the apps; names are the English ones on the wallet's own screen.
export const QUOTE_ID_STEPS: readonly { wallet: string; steps: string }[] = [
  { wallet: 'Bey Wallet', steps: 'Open the payment, then its menu and Technical details. Tap Copy.' },
  { wallet: 'Cashu.me app', steps: 'Open the payment, then Details. Tap Copy all.' },
  { wallet: 'Linky', steps: 'Open the unfinished payment. Copy Mint quote ID under Technical details, then choose the mint here.' },
  { wallet: 'Macadamia', steps: 'Open the payment, then Show details. Copy Quote ID, then choose the mint here.' },
  { wallet: 'Minibits', steps: 'Open the payment. Under Audit trail tap Show, then Copy.' },
  { wallet: 'Nutshell', steps: 'Run "cashu invoices". Copy the block of the payment, from Melt quote to Payment request.' },
  { wallet: 'Nutstash in a browser', steps: 'Open the payment and copy the address of the page, then choose the mint here.' },
  { wallet: 'Sovran', steps: 'Open the payment, then Details. Tap Copy all.' },
]

/** No screen of these shows it (Agicash has a page with it, but nothing links there, and it lists the ecash itself). */
export const WALLETS_WITHOUT_QUOTE_ID = 'We did not find it in 0xChat, Agicash, Cashu.me in a browser, Numo or Zeus. With these, send your invoice to the operator of the mint.'

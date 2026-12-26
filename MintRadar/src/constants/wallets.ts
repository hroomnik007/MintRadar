// Static, hand-maintained list of Cashu-compatible wallets shown on the Wallets
// page. This is deliberately a hardcoded array rather than a DB table / API
// endpoint: the list changes rarely, carries no per-mint or user data, and needs
// no ranking, reviews or moderation. Purely informational.
//
// The Wallets page sorts the entries alphabetically (2026-11-19: an order that cannot be read as a ranking); each `blurb` is one plain sentence
// in English (the app is EN-first). Every `url` must be an absolute https:// link
// to the wallet's own site — it is rendered as an external link.

export type WalletPlatform = 'Android' | 'iOS' | 'Web' | 'CLI'

export interface WalletInfo {
  /** Display name. */
  name: string
  /** Platforms the wallet ships on. */
  platforms: WalletPlatform[]
  /** One sentence on what this wallet is good for. */
  blurb: string
  /** Absolute https:// link to the wallet's homepage or repo. */
  url: string
  /** The public source repository, checked 2026-12-22; left out when we found none. */
  source?: string
  /** Shown in the "Run your own mint" section below the wallet grid, not in it. */
  selfHost?: boolean
  /** Shown in the "For merchants" section below the wallet grid (a point-of-sale app, not a personal wallet). */
  merchant?: boolean
}

export const WALLETS: WalletInfo[] = [
  {
    name: 'Minibits',
    platforms: ['Android', 'iOS'],
    blurb: 'Mobile ecash wallet with a Lightning address and named contacts.',
    url: 'https://minibits.cash',
    source: 'https://github.com/minibits-cash/minibits_wallet',
  },
  {
    name: 'Nutstash',
    platforms: ['Web', 'Android'],
    blurb: 'Wallet for many mints at once, with balances and swaps between them.',
    url: 'https://nutstash.app',
  },
  {
    name: 'Macadamia',
    platforms: ['iOS'],
    blurb: 'Native iOS wallet for Cashu, built in Swift, with a cash-like payment flow.',
    url: 'https://macadamia.cash',
    source: 'https://github.com/zeugmaster/macadamia',
  },
  {
    name: 'Sovran',
    platforms: ['iOS'],
    blurb: 'Open-source iOS wallet for Cashu and Lightning: many mints, NFC payments, Nostr.',
    url: 'https://sovran.money',
    source: 'https://github.com/SovranBitcoin/Sovran',
  },
  {
    name: 'Cashu.me',
    // 2026-12-16: Cashu.me ships native Android and iOS apps too (App Store and Google Play links on cashu.me), so the
    // card links to cashu.me, which offers all three; Learn Module 4 still links the browser wallet itself.
    platforms: ['Web', 'Android', 'iOS'],
    blurb: 'The reference Cashu wallet, in the browser or as an app.',
    url: 'https://cashu.me',
    source: 'https://github.com/cashubtc/cashu.me',
  },
  {
    name: 'Agicash',
    platforms: ['Web'],
    blurb: 'Self-custodial web wallet for dollar ecash on Open Secret. Formerly Boardwalk Cash.',
    url: 'https://agi.cash',
    source: 'https://github.com/MakePrisms/agicash',
  },
  {
    name: 'Coinos',
    platforms: ['Web', 'Android', 'iOS'],
    blurb: 'Hosted wallet: Cashu, Lightning and on-chain in one account.',
    url: 'https://coinos.io',
  },
  {
    name: 'Zeus',
    platforms: ['Android', 'iOS'],
    blurb: 'Self-custodial Lightning wallet that also holds Cashu through the Cashu Development Kit.',
    url: 'https://zeusln.com',
    source: 'https://github.com/ZeusLN/zeus',
  },
  {
    name: 'Linky',
    platforms: ['Web'],
    blurb: 'Nostr and Lightning messaging app with a Cashu wallet; receive ecash to an npub.',
    url: 'https://linky.fit',
  },
  {
    // Added 2026-12-16 (owner-approved review): listed by awesome-cashu and cashumints.space.
    name: '0xChat',
    platforms: ['Android', 'iOS'],
    blurb: 'Nostr messenger with a Cashu wallet: send and receive ecash in a chat.',
    url: 'https://0xchat.com',
    source: 'https://github.com/0xchat-app/0xchat-app-main',
  },
  {
    // Added 2026-12-16 (owner-approved review): a point-of-sale app, listed by cashu.space and the Cashu Q1 2026 report.
    name: 'Numo',
    platforms: ['Android'],
    blurb: 'Point-of-sale app for shops: the customer pays in ecash with a tap of the phone (NFC).',
    url: 'https://numopay.org',
    merchant: true,
  },
  {
    // Added 2026-12-26 (owner's request): Android only (APK and Zapstore on bey.cash), listed by awesome-cashu.
    name: 'Bey Wallet',
    platforms: ['Android'],
    blurb: 'Cashu and Lightning wallet with NFC payments, offline ecash, Nostr contacts and a checkout for shops.',
    url: 'https://bey.cash',
    source: 'https://github.com/Bey-Wallet/BeyWallet',
  },
  {
    name: 'Nutshell',
    platforms: ['CLI'],
    blurb: 'Python, mint and CLI wallet.',
    url: 'https://github.com/cashubtc/nutshell',
    selfHost: true,
  },
  {
    name: 'cdk-mintd',
    platforms: ['CLI'],
    blurb: 'Rust, built on the Cashu Development Kit.',
    url: 'https://github.com/cashubtc/cdk',
    selfHost: true,
  },
]

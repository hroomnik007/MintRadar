// Backend copy of src/constants/learnModules.ts (the Learn module list: ids, titles, summaries, order), used by the
// server-side head of index.html (spaHtml.ts) and the sitemap. No imports, so the two copies are byte-identical (code,
// comments aside); src/__tests__/sharedModules.test.ts fails when they drift. SOURCE OF TRUTH is the frontend file
// (the module pages live there): change it there first and mirror the change here.

export interface LearnModuleMeta {
  id: string
  title: string
  summary: string
  /** One line for the list on phones (E1, 2026-12-22). */
  short: string
  order: number
  // Shown as "N min read" on the index card. Recomputed from the module text by src/__tests__/learnReadingTime.test.tsx.
  readingMinutes: number
}

export const LEARN_MODULES: LearnModuleMeta[] = [
  {
    id: 'cashu-basics',
    title: 'Cashu basics',
    summary: 'What Cashu actually is: the mint holds your bitcoin, you hold a bearer token, and blind signatures keep person-to-person transfers private.',
    short: 'What a mint is and what you hold.',
    order: 1,
    readingMinutes: 2,
  },
  {
    id: 'understanding-the-risks',
    title: 'Understanding the risks',
    summary: 'Why a mint can disappear or refuse to pay, why nobody can yet verify that a mint has real backing, and how to limit what you stand to lose.',
    short: 'How a mint can fail, and how to lose less.',
    order: 2,
    readingMinutes: 3,
  },
  {
    id: 'how-to-choose-a-mint',
    title: 'How to choose a Cashu mint',
    summary: 'What to check before you pick a mint (uptime, NUT support, operator transparency) and how the Reliability Score combines those signals.',
    short: 'What to check before you deposit.',
    order: 3,
    readingMinutes: 6,
  },
  {
    id: 'getting-started-with-a-wallet',
    title: 'Getting started with a wallet',
    summary: 'Choosing a wallet, adding your first mint, making a deposit, sending tokens, and why a seed backup is not optional.',
    short: 'Your first wallet, mint and backup.',
    order: 4,
    readingMinutes: 4,
  },
  {
    id: 'safe-habits',
    title: 'Safe habits',
    summary: 'Five day-to-day habits that lower your risk: spread your sats across mints, redeem regularly, check the Reliability Score first.',
    short: 'Five habits that lower your risk.',
    order: 5,
    readingMinutes: 3,
  },
]

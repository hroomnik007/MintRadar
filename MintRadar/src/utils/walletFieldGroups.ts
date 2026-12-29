import { WALLET_MINT_FIELDS, type WalletField } from '@/utils/walletFields'

// How /for-wallets arranges the fields of the mint object: groups, the ones to start with, and one short line for each of
// those. The names, types and full meanings stay in walletFields.ts. src/__tests__/walletFieldList.test.tsx checks that
// every field is in exactly one group.

/** The fields a wallet reads first, with the line shown while the row is closed. */
export const KEY_FIELD_TEXT: Readonly<Record<string, string>> = {
  url: 'Address of the mint. Use it as the identifier.',
  name: 'Display name. When it is null, show the hostname.',
  software: 'Software and version the mint reports.',
  outdated: 'True when the software is two or more minor versions behind.',
  isTest: 'True for the mints on our test-mint list.',
  status: 'Whether the mint answers now: online, offline, degraded or archived.',
  uptime30dPct: 'Successful probes in the last 30 days, in percent.',
  score: 'Reliability Score, points out of 100.',
  scoreStale: 'True when the mint is not online: the score is the last measured one.',
  units: 'Units the mint takes or pays out, such as sat or usd.',
  nuts: 'Numbers of the NUTs the mint advertises.',
  reviews: 'Community Rating. Never part of the score.',
}

export const FIELD_GROUPS: readonly { label: string; fields: readonly string[] }[] = [
  { label: 'The mint', fields: ['url', 'name', 'software', 'outdated', 'isTest', 'hasOnion', 'authRequired', 'pubkey', 'firstSeenAt', 'contactChecks', 'nip87'] },
  { label: 'Status and uptime', fields: ['status', 'uptime24hPct', 'uptime7dPct', 'uptime30dPct', 'lastCheckedAt', 'downSince', 'lastOnlineAt', 'latency24h'] },
  { label: 'Score', fields: ['score', 'scoreStale', 'scoreCappedNew', 'eligibleForRecommendation', 'scoreBreakdown', 'sample'] },
  { label: 'What it supports', fields: ['units', 'nuts', 'nut10Leaves', 'mintDisabled', 'meltDisabled', 'methods', 'limits', 'feeExamples', 'activeKeysetVersions', 'keysets', 'keysetsCheckedAt'] },
  { label: 'Test swaps', fields: ['audit', 'auditNeutralReason', 'auditLong', 'auditByDirection'] },
  { label: 'Reviews', fields: ['reviews'] },
  { label: 'Changes', fields: ['changes', 'changesPending'] },
]

export const TOP_FIELDS: readonly WalletField[] = WALLET_MINT_FIELDS.filter(f => !f.name.includes('.'))

/** The fields inside an object field, in the order of the table. */
export const childFields = (name: string): WalletField[] => WALLET_MINT_FIELDS.filter(f => f.name.startsWith(`${name}.`))

const ONLY_WITH_RE = /^Only with include=(\w+)(?: \(always on the single-mint endpoint\))?\. /

/** The include= value a list request needs for the field; null when every list answer has it. */
export const includeOf = (f: WalletField): string | null => ONLY_WITH_RE.exec(f.meaning)?.[1] ?? null

/** The meaning without its "Only with include=…" start, which the row shows as a label. */
export const meaningOf = (f: WalletField): string => f.meaning.replace(ONLY_WITH_RE, '')

/** One line for the closed row: the short text of a key field, else the first sentence of the meaning. */
export function shortMeaning(f: WalletField): string {
  const own = KEY_FIELD_TEXT[f.name]
  if (own) return own
  const text = meaningOf(f)
  const end = text.search(/[.)] (?=[A-Z(a-z])/)
  return end > 0 ? text.slice(0, end + 1) : text
}

/** Id of a field's row, the target of its link. */
export const fieldAnchor = (name: string): string => `field-${name.replace(/\./g, '-')}`

export type FieldView = 'key' | 'list' | 'extra'

/** The narrowest view that shows the field a link names; null when the hash names none. */
export function viewOfHash(hash: string): FieldView | null {
  const f = TOP_FIELDS.find(x => `#${fieldAnchor(x.name)}` === hash)
  if (!f) return null
  return f.name in KEY_FIELD_TEXT ? 'key' : includeOf(f) ? 'extra' : 'list'
}

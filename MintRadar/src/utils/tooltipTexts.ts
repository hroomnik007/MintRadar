// The text of the explanatory tooltips (and the few visible captions that replaced one). Every number, window,
// threshold or label a text states comes from the constant or function the code uses, never typed into the string a
// second time: change the rule and the text changes with it, and src/__tests__/tooltipTexts.test.ts fails when a
// value here stops matching its source.
//
// Where the source lives in the backend only (it cannot be imported by the frontend: separate npm package), the value
// is declared here ONCE and the test compares it with the backend's exported constant or source line.
// The Network Health Index texts live in networkHealthIndex.ts, the latency text in constants/probeLocation.ts.
//
// Style (docs/claude/mobile-and-tooltips.md): English, plain words, one or two short sentences, 160 characters where
// possible and 220 at most, no ALL CAPS, no verdict words (safe, secure, trusted, guaranteed, recommended), nothing that
// implies solvency, the terms "Reliability Score", "Community Rating", "audit data from cashu.info", "attributed to this
// mint", "probe", "mint".
import { AUDIT_LONG_WINDOW_DAYS, AUDIT_MAX_AGE_HOURS, AUDIT_MIN_SAMPLES, AUDIT_NEUTRAL, AUDIT_FAILING_CAP, QUOTE_FALLBACK_MAX, QUOTE_WINDOW_DAYS, auditComponent } from './auditScore'
import {
  NEW_MINT_MAX_DAYS, NEW_MINT_RELIABILITY_CAP, TRACKED_NUT_COUNT, contactComponent, nutComponent, uptimeComponent,
  UPTIME_24H_MAX, UPTIME_30D_MAX, LONGEST_OUTAGE_MAX, OUTAGE_COUNT_MAX,
} from './reliabilityScore'
import { UNKNOWN_SOFTWARE_POINTS, pointsForMinorsBehind } from './versionRule'
import { pluralize } from './plural'
import { FRESH_MINT_MONTHS, formatUptime30d, uptime30dShown } from './mintFormatting'
import type { StoredPart, StoredScoreBreakdown } from './mintDetailFacts'

// ── Facts that only the backend defines (compared with it by the unit test) ───────────────────────────────────
/** Window of the uptime figure (backend/src/prober.ts: the last 24 hours of probes). */
export const UPTIME_WINDOW_HOURS = 24
/** Review surge rule (backend/src/reviewSurge.ts): +10 reviews, or at least double from a base of 5, against the snapshot of about a week ago. */
export const SURGE_ABSOLUTE_GAIN = 10
export const SURGE_RATIO = 2
export const SURGE_RATIO_MIN_BASELINE = 5
/** A mint is "Outdated" this many minor versions behind the newest stable release (versionRule.ts: minorsBehind >= 2). */
export const OUTDATED_AFTER_MINORS = 2
/** "More alerts" (backend/src/alertTriggers.ts, notificationLimits.ts). */
export const MINT_MELT_BLAMED_RATIO = 0.5
export const MINT_MELT_MIN_SWAPS = 10
export const MINT_MELT_COOLDOWN_HOURS = 12
export const OTHER_ALERT_COOLDOWN_HOURS = 24
/** Goes down / Goes up: at most one DM per mint and direction per this many minutes (backend/src/notificationLimits.ts). */
export const UPDOWN_COOLDOWN_MINUTES = 60
/** At most this many notification DMs per subscriber per day (backend/src/notificationLimits.ts DM_DAILY_CAP). */
export const DM_DAILY_CAP = 40
/** A notification subscription that was not touched for this many days is dropped (backend/src/db.ts). */
export const NOTIFICATION_RETENTION_DAYS = 30
/** Most mints one subscriber can have notifications on for (backend/src/routes/notifications.ts MAX_SUBSCRIPTIONS_PER_PUBKEY). */
export const MAX_NOTIFICATION_SUBSCRIPTIONS = 50
/** Window of the Mint Detail outages list; the page requests it explicitly (`days=`), the backend default is the same. */
export const OUTAGES_WINDOW_DAYS = 30
/** Window of the 30-day uptime inputs of the score (backend/src/prober.ts UPTIME_WINDOW_DAYS). */
export const UPTIME_30D_WINDOW_DAYS = 30

// ── Facts derived from the code's own functions (maximum of each score component) ────────────────────────────
const FIXED_NOW = Date.UTC(2026, 0, 1)
export const UPTIME_POINTS = uptimeComponent(100)
export const NUT_POINTS = nutComponent(TRACKED_NUT_COUNT)
export const VERSION_POINTS = pointsForMinorsBehind(0)
export const CONTACT_POINTS = contactComponent(99)
export const AUDIT_POINTS = auditComponent(0, AUDIT_MIN_SAMPLES, new Date(FIXED_NOW).toISOString(), FIXED_NOW)
/** Contacts that already give the full CONTACT_POINTS. */
export const CONTACT_FULL_AT = [0, 1, 2, 3, 4, 5].find(n => contactComponent(n) === CONTACT_POINTS) ?? 3
/** The audit window in whole days (the stored detail counts swaps of the last AUDIT_MAX_AGE_HOURS hours). */
export const AUDIT_WINDOW_DAYS = AUDIT_MAX_AGE_HOURS / 24

const WORDS: Record<number, string> = { 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six' }
/** "two", "Three" for small numbers; the digits otherwise. */
export function numberWord(n: number, capital = false): string {
  const w = WORDS[n] ?? String(n)
  return capital ? w.charAt(0).toUpperCase() + w.slice(1) : w
}
const RATIO_WORDS: Record<number, string> = { 2: 'double', 3: 'triple' }

// ── Texts ───────────────────────────────────────────────────────────────────────────────────────────────────
/** ⚠ next to a Community Rating on a card or on Mint Detail. */
export function reviewSurgeText(): string {
  return `${SURGE_ABSOLUTE_GAIN} or more new reviews in about a week, or at least ${RATIO_WORDS[SURGE_RATIO] ?? `${SURGE_RATIO} times`} the count from a base of ${SURGE_RATIO_MIN_BASELINE} or more. Ratings can be gamed, so read this one with care.`
}

/** The "Test mint" chip on a card, on Mint Detail and in the Token Inspector. */
export const TEST_MINT_TEXT = 'Not for real funds — for testing and development only'

/** The "Hide test mints" filter (the tag shown while it is on). */
export const HIDE_TEST_MINTS_TEXT = "Hides the mints on MintRadar's test-mint list (fake sats)."

/** Stats: tracked mints running outdated software. */
export function outdatedSoftwareText(): string {
  return `Share of tracked Nutshell and cdk-mintd mints that are ${numberWord(OUTDATED_AFTER_MINORS)} or more minor versions behind the newest stable release. Pre-releases of a current line are not counted. Not a security score.`
}

/**
 * Stats: Tracking history row of the index. It measures how long MintRadar has known the mints (from `discoveredAt`),
 * not how stable the network is: the share of ALL known mints, offline ones too, that MintRadar first saw at least
 * FRESH_MINT_MONTHS (1 month, mintAgeBadge) ago. A mint without a first-seen date counts as known for a month or more.
 */
export const TRACKING_HISTORY_TEXT = `Share of all tracked mints that MintRadar has known for ${FRESH_MINT_MONTHS} ${FRESH_MINT_MONTHS === 1 ? 'month' : 'months'} or more, from the day it first saw each. It does not measure how stable the network is. A stand-in for churn, which MintRadar cannot measure yet.`

/** Mint Detail: the Reliability Score formula (tooltip next to the title, and the visible line of the breakdown dialog), its
 *  parts in the order of the breakdown rows above it: Uptime, Audit, NUT support, Version, Contact (T7, 2026-11-22). */
export function scoreFormulaText(): string {
  return `Score = Uptime×${UPTIME_POINTS}% + Audit×${AUDIT_POINTS}% + NUT support×${NUT_POINTS}% + Version×${VERSION_POINTS}% + Contact×${CONTACT_POINTS}%. New mints (first ${NEW_MINT_MAX_DAYS} days) are capped at ${NEW_MINT_RELIABILITY_CAP}.`
}

/** Breakdown rows. */
export function uptimeRowText(): string {
  return `Successful checks in the last ${UPTIME_WINDOW_HOURS}h (${UPTIME_24H_MAX} points) and ${UPTIME_30D_WINDOW_DAYS} days (${UPTIME_30D_MAX}), plus the longest outage (${LONGEST_OUTAGE_MAX}) and the number of outages (${OUTAGE_COUNT_MAX}) in those ${UPTIME_30D_WINDOW_DAYS} days.`
}
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
/** " (20 of 20 points)" from the stored part (its own points and maximum); empty when the part is missing or malformed. */
function partPointsText(part: StoredPart | null | undefined, unit = ''): string {
  return part && finite(part.points) && finite(part.max) ? ` (${part.points} of ${part.max}${unit})` : ''
}
/**
 * The Uptime row's tooltip for a mint whose stored record carries the four uptime parts (methodology 7): each part with
 * the figure it used and the points the score gave it, all from the stored record (`scoreBreakdown.uptimeParts` and
 * `uptimeInputs`; the maxima are the stored parts' own `max`). A figure that is missing reads "no data", never 0.
 * null without the stored parts (a record from before methodology 7, or the live fallback): the caller then shows
 * the general `uptimeRowText()`.
 */
export function uptimeRowTooltip(stored: StoredScoreBreakdown | null | undefined, fmt: (ms: number) => string): string | null {
  const p = stored?.uptimeParts
  if (!p || typeof p !== 'object') return null
  const i = stored?.uptimeInputs
  const pct = (v: unknown) => (finite(v) ? `${v}%` : null)
  const pct24 = pct(i?.uptime24hPct)
  // The unrounded share cut down to one decimal, as on the "Last 30 days" panel (N1, 2026-11-27).
  const shown30 = uptime30dShown(i?.uptime30dExactPct, i?.uptime30dPct)
  const pct30 = shown30 === null ? null : `${formatUptime30d(shown30)}%`
  const count = finite(i?.outageCount30d) ? i.outageCount30d : null
  const longest = finite(i?.longestOutage30dMs) ? i.longestOutage30dMs : null
  const days = UPTIME_30D_WINDOW_DAYS
  const longestText = count === 0
    ? `No outage in the last ${days} days`
    : `Longest outage in ${days} days: ${longest !== null && (count !== null || longest > 0) ? fmt(longest) : 'no data'}`
  const ongoing = count !== null && count > 0 && i?.ongoingOutage === true ? (count === 1 ? ', ongoing' : ', one ongoing') : ''
  return [
    `Last ${UPTIME_WINDOW_HOURS} h: ${pct24 ? `${pct24} of probes succeeded` : 'no data'}${partPointsText(p.last24h, ' points')}.`,
    `Last ${days} days: ${pct30 ?? 'no data'}${partPointsText(p.last30d)}.`,
    `${longestText}${partPointsText(p.longestOutage)}.`,
    `Outages in ${days} days: ${count ?? 'no data'}${ongoing}${partPointsText(p.outageCount)}.`,
  ].join(' ')
}
export function auditRowText(): string {
  return `Swaps without a failure blamed on this mint (cashu.info and IMF); the worse of the last ${AUDIT_WINDOW_DAYS} days and up to ${AUDIT_LONG_WINDOW_DAYS} days counts. Under ${AUDIT_MIN_SAMPLES} swaps: neutral ${AUDIT_NEUTRAL} of ${AUDIT_POINTS}. No recent data: our quote check, at most ${QUOTE_FALLBACK_MAX}.`
}
export const NUT_ROW_TEXT = 'Number of NUT specifications (cashu protocol features) this mint supports out of all tracked NUTs. A NUT the mint has switched off does not count.'
export function versionRowText(): string {
  const p = pointsForMinorsBehind
  const middle = [OUTDATED_AFTER_MINORS, OUTDATED_AFTER_MINORS + 1, OUTDATED_AFTER_MINORS + 2]
    .map(n => `${n} = ${p(n)}${n === OUTDATED_AFTER_MINORS ? ' (Outdated)' : ''}`).join(', ')
  return `Compared with the newest stable release of the same software. 0-1 minor versions behind = ${p(0)} points; ${middle}, ${OUTDATED_AFTER_MINORS + 3} or more = ${p(OUTDATED_AFTER_MINORS + 3)}. Other software = ${UNKNOWN_SOFTWARE_POINTS}.`
}
export function contactRowText(): string {
  return `Email, Twitter and Nostr contacts the mint lists in a recognised format. ${numberWord(CONTACT_FULL_AT, true)} or more give the full ${CONTACT_POINTS} points.`
}

/** Tools: where a pasted token or payment request goes (the ⓘ next to each inspector's title). */
export const TOKEN_PRIVACY_TEXT = 'Decoded in your browser. Our server never sees the token; checking it contacts only the mint named in it.'
/** Tools, the ⓘ after the token's action buttons (owner, 2026-11-28: these two notes left the visible text). */
export const CHECK_SPENT_NOTE = '“Check if spent” asks the mint whether these coins were redeemed; the mint will see that you checked.'
export const OPEN_IN_WALLET_NOTE = 'Open in cashu.me puts the token in the link; the wallet may keep it in its history.'
export const PAYMENT_REQUEST_PRIVACY_TEXT = 'Decoded in your browser. Nothing you paste here is sent anywhere.'

/** Tools, Stuck payment check: the ⓘ after the title (meltQuoteCheck.ts; relay rules in backend/src/mintRelay.ts). */
export const STUCK_PAYMENT_PRIVACY_TEXT = 'Only the quote ID goes to the mint: through our server for a mint in our list, from your browser for any other. Our server asks mempool.space about the Lightning nodes in the invoice. We store none of it.'

/** Compare modal, Backup row. */
export const COMPARE_BACKUP_TEXT = 'Whether this mint supports NUT-09, letting wallets restore coins after data loss.'

/** Reviews tab: the visible sentence of the summary (X1, 2026-12-22) and the ⓘ beside it. */
export const REVIEWS_HINT_TEXT = 'Anyone can post a review. Treat ratings as a hint, not proof.'
export const REVIEWS_NIP87_TEXT = 'Reviews are signed Nostr events (NIP-87): you can check who wrote one and that nobody changed it, not that it is true. Anyone can create a key, so ratings can be inflated.'

/** Tools: the signature check of the Token Inspector. */
export const SIGNATURE_CHECK_TEXT = "Checks each proof's signature proof (NUT-12 DLEQ), when it has one. A pass means this mint signed it. It does not show the token is unspent or the mint is reliable."

/** Token Inspector, Verify part, "Mint fee": the NUT-02 input fee of claiming the token (the inspector says "coins" where the spec says "proofs"). */
export const CLAIM_FEE_TEXT = "The mint's input fee for swapping all of this token's coins, as its keysets state it: the per-coin fees added up and rounded up to a whole unit."

/** Mint Detail, Fees and limits card: what the fee rate and the rounded examples mean (the card says "coins" where the wallet API says "proofs"). */
export const FEE_PER_COIN_TEXT = 'Your balance is made of many small coins. The mint charges a small fee per coin used and rounds the total up, so small payments cost relatively more. Fewer, larger coins keep fees low.'

/** Mint Detail, Keysets panel: the "150 ppk" chip of a keyset (the panel says "coins" where the wallet API says "proofs"). */
export const KEYSET_FEE_TEXT = 'Input fee in parts per thousand of the smallest unit, charged per coin spent from this keyset (150 ppk = 0.15 of a unit per coin).'

/** Mint Detail, Keysets panel: the "v3" mark of a keyset whose id starts with 02 (NUT-02 keysets v3). */
export const KEYSET_V3_TEXT = 'Keysets v3: a newer NUT-02 keyset format (id version 02, BLS12-381 keys). A wallet needs keysets v3 support to receive or spend coins from this keyset.'

/** Mint Detail, Keysets panel: the version chip of a keyset with a v1 id (00 + 14 hex, NUT-02). */
export const KEYSET_V1_TEXT = 'Keyset id version 00 (NUT-02), the original format.'

/** Mint Detail, Keysets panel: the version chip of a keyset with a v2 id (01 + 64 hex, NUT-02 v2). */
export const KEYSET_V2_TEXT = 'Keyset id version 01 (NUT-02 v2). The id also commits to the unit, the input fee and the expiry.'

/** Mint Detail, Keysets panel: the version chip of a keyset with an old base64-style id. */
export const KEYSET_LEGACY_TEXT = 'An older id format the mint still lists.'

/** Stats, NUT coverage panel: the keysets v3 line (from MintRadar's hourly keysets check). */

/** Compare modal. */
export const INPUT_FEE_TEXT = "Fee per 1000 coins spent, from the active keyset of the mint's main unit (NUT-02 input_fee_ppk). \"free\" = none, n/a = not reported."
export function compareAuditSuccessText(): string {
  return `Last ${AUDIT_WINDOW_DAYS} days from cashu.info and IMF; only failures attributed to the mint count. n/a below ${AUDIT_MIN_SAMPLES} swaps. Not a solvency or reserves signal.`
}

/** Compare modal, NUT Support row: what a green and a grey chip mean. A chip is green when the NUT's key is present in the
 *  mint's /v1/info `nuts` object (stored as nuts_limits), grey when the key is absent — "not advertised", not "tested broken". */
export const COMPARE_NUT_SUPPORT_TEXT = 'Green: the mint lists this NUT in its /v1/info as supported. Grey: it does not list it, marks it as not supported, or has switched it off (minting or melting disabled), so a wallet should not count on that feature.'

/** Community Rating tile: how many reviews it leaves out under the operator rule (contact AND announcement author; the Reviews tab still lists them). */
export function operatorExcludedText(n: number): string {
  return `Excludes ${n} review${n === 1 ? '' : 's'} from a key that is both listed as the mint's Nostr contact and the author of its NIP-87 announcement. The Reviews tab still lists ${n === 1 ? 'it' : 'them'}, marked Operator.`
}

/** Card chip "Shared key" (was "Same op"; UI/UX review 2026-12-16, S4: factual, like "Shared keys" on Mint Detail). */
export function sameOperatorText(hosts: readonly string[]): string {
  return `Same public key as ${hosts.join(', ')}. Kept as separate mints.`
}

/** Swap tiles (Mint Detail > Audit); both audits. */
export function depositsTileText(days: number = AUDIT_WINDOW_DAYS): string {
  return `Deposits into this mint (mint operations) in the last ${days} days: successful of all.`
}
export function withdrawalsTileText(days: number = AUDIT_WINDOW_DAYS): string {
  return `Withdrawals from this mint (melt operations) in the last ${days} days: successful of all.`
}

/** Audit tab: the ⓘ of the panel. */
export function auditViewText(): string {
  return `Real test swaps by two auditors, cashu.info and IMF (audit.imf.gg), added up. The Reliability Score counts both: the worse of the last ${AUDIT_WINDOW_DAYS} days and up to ${AUDIT_LONG_WINDOW_DAYS} days. The 30-day view is not part of it.`
}

/** Audit tab: the ⓘ of the "No audit data" panel. */
export function auditNoDataText(): string {
  return `Audit stats come from cashu.info and IMF, which run test swaps between mints. Neither has data for this mint; the Reliability Score then counts the audit part as neutral.`
}

/** Mint Detail > Keysets: the visible line under the title (it replaced the tooltip). */
export const KEYSETS_HINT = 'Signing keys per unit. Active keys sign new tokens; tokens from old keys can still be spent.'

/** Mint Detail: the "New" badge tooltip, and the visible line in the Reliability Score panel. */
export function newMintBadgeText(): string {
  return `Reliability Score capped at ${NEW_MINT_RELIABILITY_CAP} for the first ${NEW_MINT_MAX_DAYS} days.`
}
export function newMintCapNote(): string {
  return `Capped at ${NEW_MINT_RELIABILITY_CAP} for the first ${NEW_MINT_MAX_DAYS} days (new mint).`
}

/**
 * Mint Detail "How the N is made": the red line under the Audit row when most swaps of a window (`days`) failed on the mint's
 * side (methodology 12, owner-approved mockup 2026-12-14). `blamed` is already clamped to `total`.
 */
export function auditFailingCapText(blamed: number, total: number, days: number = AUDIT_WINDOW_DAYS): { strong: string; rest: string; link: string } {
  return {
    strong: `${blamed} of ${total} test swaps failed on the mint's side`,
    rest: ` in the last ${days} days. When most swaps fail, the score is capped at ${AUDIT_FAILING_CAP}, whatever the other parts give.`,
    link: 'See them on Audit',
  }
}

/** The same red line when no withdrawal of the long window went through (methodology 16). */
export function noWithdrawalText(tried: number, days: number): { strong: string; rest: string; link: string } {
  return {
    strong: `0 of ${tried} test withdrawals succeeded`,
    rest: ` in the last ${days} days. When no withdrawal goes through, the score is capped at ${AUDIT_FAILING_CAP}, whatever the other parts give.`,
    link: 'See them on Audit',
  }
}

/**
 * Mint Detail, under the Audit row (methodology 13): the audit part comes from our own quote check because cashu.info has
 * nothing usable. `ageDays`: how old the stored cashu.info detail is (null = cashu.info has no data for the mint).
 */
export function auditQuoteFallbackText(ok: number, total: number, ageDays: number | null): { strong: string; rest: string } {
  const quotes = `the mint answered ${ok} of ${total} deposit and withdrawal quotes in the last ${QUOTE_WINDOW_DAYS} days (nothing was paid). A quote check can earn at most ${QUOTE_FALLBACK_MAX} of 25.`
  return ageDays === null
    ? { strong: 'cashu.info has no data for this mint.', rest: ` This part comes from our own quote check: ${quotes}` }
    : { strong: `cashu.info data is ${ageDays} days old.`, rest: ` Until it is fresh again, this part comes from our own quote check: ${quotes}` }
}

/**
 * Mints card: the red pill after the units when swaps were blamed on the mint in the last 7 days (2026-12-14).
 * Two parts: the card drops `tail` from view when the foot has no room for it (the tooltip says it in full).
 */
export function failedPayoutsPillText(blamed: number, kind: 'deposit' | 'payout' | 'swap' = 'swap'): { lead: string; tail: string } {
  return { lead: `${blamed} failed`, tail: blamed === 1 ? kind : `${kind}s` }
}
export function failedPayoutsTooltip(blamed: number, total: number): string {
  return `${blamed} of ${total} test swaps in the last ${AUDIT_WINDOW_DAYS} days failed on the mint's side. Details on the mint's Audit tab.`
}

/** Mint card and list: the operator switched withdrawals (NUT-05) or deposits (NUT-04) off, see switchedOffSide(). */
export const SIDE_OFF = {
  withdrawals: {
    label: 'Withdrawals off',
    text: 'The operator has switched off withdrawals, so ecash held here cannot be paid out over Lightning. Open the mint to see if the operator left a message.',
  },
  deposits: {
    label: 'Deposits off',
    text: 'The operator has switched off deposits, so you cannot add funds here. Withdrawals are not switched off. Open the mint to see if the operator left a message.',
  },
} as const

/** Mint Detail > Reviews: the visible line that explains the "Operator" badge (it replaced the badge's tooltip). */
export const OPERATOR_REVIEW_NOTE = "Operator: a key that is both listed as the mint's Nostr contact and the author of its NIP-87 announcement. Reviews from such a key are not counted."

/** Watchlist: the line under the "More alerts" pills. */
export function moreAlertsNote(): string {
  const half = MINT_MELT_BLAMED_RATIO === 0.5 ? 'half' : `${Math.round(MINT_MELT_BLAMED_RATIO * 100)}%`
  return `Failed: ${half} or more of the last ${AUDIT_WINDOW_DAYS} days' swaps failed because of the mint. Outdated: ${OUTDATED_AFTER_MINORS}+ minor versions behind. Stop: NUT-04 or NUT-05 turned off. At most one message per ${MINT_MELT_COOLDOWN_HOURS} h (failed swaps) or ${OTHER_ALERT_COOLDOWN_HOURS} h (others).`
}

// ── Mint Detail: why the mint's info request failed (the ⓘ beside the red error badge) ───────────────────────────
export const HTTP_ERROR_EXPLANATIONS: Record<string, string> = {
  '400': "The mint's info endpoint rejected the request as malformed — likely a misconfiguration on the mint's side",
  '401': "The mint's info endpoint unexpectedly requires authentication — likely a misconfiguration. NUT-06 should be public",
  '403': "The mint's info endpoint is blocking this request — may be a firewall rule or IP block",
  '404': "The mint's info endpoint returned 404 — it may not support NUT-06, or the URL has changed",
  '429': 'The mint is rate-limiting requests',
  '500': "The mint's server hit an internal error while handling the request",
  '502': "The mint's server is unreachable — the application behind the proxy may have crashed or restarted",
  '503': "The mint's server is temporarily unavailable — likely under maintenance or overloaded",
  '504': "The mint's server took too long to respond — likely overloaded or misconfigured",
}

export const NON_HTTP_ERROR_EXPLANATIONS: Record<string, string> = {
  'Invalid JSON response': "The mint returned a response that isn't valid JSON — its info endpoint may be misconfigured",
  'Invalid Cashu response': "The mint's info endpoint responded, but without the required nuts field — it may not be a Cashu mint",
  'DNS resolution failed': "The mint's domain name could not be resolved — it may no longer exist or its DNS is misconfigured",
  'Connection timeout': "The mint didn't respond in time — its server may be overloaded or unreachable",
  'Connection refused': "The mint's server actively refused the connection — it may be down or blocking this request",
  'TLS/SSL error': "The mint's HTTPS certificate could not be verified — it may be expired, invalid, or misconfigured",
  'Unreachable': 'The mint could not be reached — the server may be down or the network path is blocked',
}

// ── Displayed numbers outside tooltips (each text takes its numbers as parameters, defaulting to the constants) ──
/** Label of a Reliability Score breakdown row: "Uptime (40%)". */
export function scoreRowLabel(name: string, points: number): string {
  return `${name} (${points}%)`
}
export const UPTIME_ROW_LABEL = scoreRowLabel('Uptime', UPTIME_POINTS)
export const AUDIT_ROW_LABEL = scoreRowLabel('Audit reliability', AUDIT_POINTS)
export const NUT_ROW_LABEL = scoreRowLabel('NUT Support', NUT_POINTS)
export const VERSION_ROW_LABEL = scoreRowLabel('Version', VERSION_POINTS)
export const CONTACT_ROW_LABEL = scoreRowLabel('Contact', CONTACT_POINTS)

/** Line under the Audit row of the breakdown while the audit part is neutral. */
export function auditTooFewDetail(minSamples: number = AUDIT_MIN_SAMPLES, days: number = AUDIT_WINDOW_DAYS): string {
  return `Not enough audit data yet (fewer than ${minSamples} swaps in the last ${days} days): neutral`
}
export function auditTooOldDetail(days: number = AUDIT_WINDOW_DAYS): string {
  return `Audit data older than ${days} days: neutral`
}

/** Mint Detail > History, the label under the outage count (2026-11-19 redesign: "Outages in 30 days", "Outage in 30 days"). */
export function outagesCountLabel(count: number | null, days: number = OUTAGES_WINDOW_DAYS): string {
  return `${count === 1 ? 'Outage' : 'Outages'} in ${days} days`
}

export function noOutagesText(days: number = OUTAGES_WINDOW_DAYS): string {
  return `No outages in the last ${days} days.`
}

/** "hour" for 60 minutes, "2 hours" for 120, "45 minutes" otherwise. */
export function cooldownUnit(minutes: number): string {
  if (minutes === 60) return 'hour'
  return minutes % 60 === 0 ? `${minutes / 60} hours` : `${minutes} minutes`
}
/** Explainer above the Watchlist cards, behind the ⓘ of the alerts line (AlertsSummary). */
export function watchlistNotifyExplainer(dailyCap: number = DM_DAILY_CAP): string {
  // Short (owner, 2026-11-20: the three-sentence version was too long). Matches the server (backend
  // notificationLimits.ts): DM_DAILY_CAP per 24-hour window; key and fee change DMs go to anyone with an alert on. The
  // once-an-hour limit per direction is an anti-spam rule of the server, not something to read before turning one on.
  return `Optional alerts come as Nostr private messages, at most ${dailyCap} a day. Any alert also tells you when the mint's key or fee changes, its certificate is about to expire or it announces maintenance.`
}
/** Notice when a star changed but the list on the relays exists and could not be read, so nothing was published. */
export const WATCHLIST_UNREADABLE_NOTICE = 'Your saved watchlist could not be read, so this change is only on this device.'
/** Notice after a failed unsubscribe on removing a watched mint. */
export function notifyStopNotice(name: string, days: number = NOTIFICATION_RETENTION_DAYS): string {
  return `Couldn't turn off notifications for ${name}. They stop within ${days} days.`
}
export function notifyLimitText(max: number = MAX_NOTIFICATION_SUBSCRIPTIONS): string {
  return `Notification limit reached (${max} mints).`
}
/** Dashboard: the note that counts the mints the default view hides; archived ones are "gone quiet" (owner, 2026-12-14). */
export function hiddenMintsText(count: number, hours: number): string {
  // S12 (UI/UX review 2026-12-16): one plain sentence, "24 h" with a space like every other duration.
  return `${pluralize(count, 'mint')} hidden: offline for ${hours} h or gone quiet.`
}

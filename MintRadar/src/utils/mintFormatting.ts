// Pure formatting helpers used across Dashboard and MintDetail.
// All functions are side-effect free and accept an optional `now` timestamp
// for deterministic testing.

import { MIN_RECOMMENDATION_UPTIME_30D_PCT } from '@/utils/reliabilityScore'
import { auditAgeHours, AUDIT_MAX_AGE_HOURS } from '@/utils/auditScore'
import { auditOf, type AuditMintFields } from '@/utils/auditWindows'
import { cleanMintName } from '@/utils/cleanMintName'
import { duplicateNamesOf, mintHostname, resolveStrippedMintName, stripCleanedNameQuotes } from '@/utils/mintSlug'
import type { MintStatus } from '@/utils/mintStatus'
import { isNutDisabled } from '@/utils/nutSupport'
import { SCORE_BAND_HIGH, SCORE_BAND_MODERATE } from '@/utils/methodology'

export { mintHostname, resolveMintDetailUrl, type MintDetailResolution } from '@/utils/mintSlug'

// Below this many NIP-87 reviews a Community Rating average is too thin to lean
// on — the displayed number is de-emphasised (the Rating *sort* already handles
// this separately via the m=8 Bayesian weighting in backend/src/weightedRating.ts).
// 3 mirrors the audit-reliability "too few samples to score" floor.
export const MIN_MEANINGFUL_REVIEWS = 3

// ── Mint hostname ──────────────────────────────────────────────
// Single shared implementation of the "URL → hostname (or the raw string if
// unparsable)" fallback that several components used to each inline (mintSlug.ts, re-exported above).

// ── Same-operator (shared NUT-06 pubkey) grouping ──────────────
// Groups known mints by their /v1/info pubkey so cards can flag "Same
// operator" siblings — cards are never merged, only labeled (see mintPubkey.ts
// on the backend for the equivalent submit-time aliasOf detection). Mints with
// no pubkey, or the sole mint for a given pubkey, are excluded from the result.
export function groupMintsByPubkey(
  mints: { url: string; pubkey?: string | null }[]
): Map<string, string[]> {
  const byPubkey = new Map<string, string[]>()
  for (const m of mints) {
    if (!m.pubkey) continue
    const urls = byPubkey.get(m.pubkey)
    if (urls) urls.push(m.url)
    else byPubkey.set(m.pubkey, [m.url])
  }
  for (const [pubkey, urls] of byPubkey) {
    if (urls.length < 2) byPubkey.delete(pubkey)
  }
  return byPubkey
}

// Other mints (excluding `mint` itself) sharing `mint`'s pubkey, or [] if none.
export function sameOperatorUrls(
  mint: { url: string; pubkey?: string | null },
  pubkeyGroups: Map<string, string[]>
): string[] {
  if (!mint.pubkey) return []
  const urls = pubkeyGroups.get(mint.pubkey)
  if (!urls) return []
  return urls.filter(u => u !== mint.url)
}

// ── Mint-detail route param → tracked mint ─────────────────────
// resolveMintDetailUrl and MintDetailResolution live in mintSlug.ts (shared with the server-side head, see there).

// ── Mint display name ──────────────────────────────────────────
// The name shown on cards, in the Name sort, and in the Compare picker.
// A mint's `name` comes from its own untrusted /v1/info — many mints ship a
// generic placeholder ("Cashu", "Cashu mint", "mint") or wrap the name in
// quotes. In those cases the hostname is the more useful title.
//
// "Cashu test mint" is deliberately NOT a denylist entry — it's a real known
// test mint that carries its own "Test mint" badge, so its name is kept.
// The denylist and the rules live in mintSlug.ts (shared with the server-side head of Mint Detail).

// Display cleaning first (controls, zero-width, bidi, emoji spam, length cap; see cleanMintName.ts), then one pair of
// wrapping quotes. No url: a name with nothing displayable left comes back '' so the host fallback still applies.
// Shared so displayName() and computeDuplicateMintNames() can't drift on what counts as "the same name".
function stripWrappingQuotes(rawName: string | null | undefined): string {
  return stripCleanedNameQuotes(cleanMintName(rawName, ''))
}

// Computes the set of normalized (lowercased) names that appear on 2+ mints in the given
// list — the names a "sibling collision" could actually happen for. Pass the
// full known-mints list in; feed the result into displayName()/
// shouldShowHostLine() so the parent-domain suffix guard below only fires
// when a real collision exists, e.g. two mints both named "aleafnd.org"
// (bitcoin.aleafnd.org / btc.aleafnd.org). A mint whose name is a domain
// suffix of its own hostname but has NO sibling sharing that name (e.g.
// name="cashu.chat", url="https://mint.cashu.chat" — the only cashu.chat
// mint tracked) is not a collision and should keep its real name as the
// title, with the hostname shown as a normal, non-duplicate subtitle.
export function computeDuplicateMintNames(mints: ReadonlyArray<{ name?: string | null | undefined }>): Set<string> {
  return duplicateNamesOf(mints.map(m => stripWrappingQuotes(m.name)))
}

// Shared by displayName() and shouldShowHostLine() so the two stay in sync —
// `isFallback` marks the cases where the title had to fall back to the raw
// hostname (empty/denylisted name, or a genuine parent-domain suffix
// collision — see computeDuplicateMintNames() above) as opposed to a mint
// whose real name simply happens to equal its hostname verbatim (e.g.
// name="cashu.cz", url="https://cashu.cz") — that one is NOT a fallback,
// it's the mint's genuine, deliberate name.
//
// `duplicateNames` is optional (from computeDuplicateMintNames() over the
// full known-mints list) — callers that don't have that list on hand (e.g. a
// live-probed mint not yet resolved against `known`) simply omit it, and the
// suffix guard then never fires: showing a mint's real name is the safe
// default over hiding it on a suspicion of a collision that can't be checked.
function resolveMintName(
  mint: { name?: string | null | undefined; url: string },
  duplicateNames?: ReadonlySet<string> | undefined,
): { text: string; isFallback: boolean } {
  return resolveStrippedMintName(stripWrappingQuotes(mint.name), mint.url, duplicateNames)
}

export function displayName(
  mint: { name?: string | null | undefined; url: string },
  duplicateNames?: ReadonlySet<string> | undefined,
): string {
  return resolveMintName(mint, duplicateNames).text
}

// Whether the mint card's separate hostname/URL line under the title adds
// information beyond the title itself. False when the title already fell
// back to the hostname (empty/denylisted name, or a genuine suffix
// collision) — showing the identical fallback string twice would be pure
// duplication. True otherwise, INCLUDING when the mint's real name happens to
// be textually identical to its hostname (e.g. "cashu.cz") — that's still the
// mint's own deliberate identity, not a collapsed fallback, so the URL line
// carries the same legitimate confirmatory info it does on every other card.
export function shouldShowHostLine(
  mint: { name?: string | null | undefined; url: string },
  duplicateNames?: ReadonlySet<string> | undefined,
): boolean {
  return !resolveMintName(mint, duplicateNames).isFallback
}

// ── Favicon fallback initials ──────────────────────────────────
// Two letters derived from the hostname, so a mint with no icon still gets a
// distinct placeholder instead of the same generic glyph as every other one.
// A leading "www." and/or "mint." is skipped first (case-insensitive, both
// stripped if stacked) since those prefixes carry no distinguishing info —
// e.g. "www.mint.example.com" and "mint.example.com" would otherwise both
// render "MI" instead of the more useful "EX".
/** Words that say nothing about which mint it is; skipped when initials come from the name. */
const GENERIC_NAME_WORDS = new Set(['mint', 'cashu', 'ecash', 'the'])

/**
 * Initials from the mint's own name (G-B, review 2026-11-27): "Kinda Reckless Mint" -> "KR", "WesternBTC Cashu mint" ->
 * "WB" (a capital inside one word counts as a new word), "Mint fredix" -> "FR". Null when the name gives none: no name, a
 * name MintRadar does not show (empty, generic, a duplicate), a host-like name ("cashu.cz") or only generic words.
 */
function nameInitials(url: string, name: string | null | undefined): string | null {
  if (!name) return null
  const resolved = resolveMintName({ name, url })
  if (resolved.isFallback) return null
  const text = resolved.text.trim()
  if (/^[^\s]+\.[a-z]{2,}$/i.test(text)) return null
  const words = text
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(w => w !== '' && !GENERIC_NAME_WORDS.has(w.toLowerCase()))
  if (words.length === 0) return null
  const first = [...words[0]!]
  if (words.length === 1) return (first.length >= 2 ? first.slice(0, 2).join('') : first[0]!).toUpperCase()
  return (first[0]! + [...words[1]!][0]!).toUpperCase()
}

export function mintFaviconInitials(url: string, name?: string | null): string {
  const fromName = nameInitials(url, name)
  if (fromName) return fromName
  const host = mintHostname(url)
    .toLowerCase()
    .replace(/^www\./, '')
    .replace(/^mint\./, '')
  if (host.length >= 2) return host.slice(0, 2).toUpperCase()
  if (host.length === 1) return host.toUpperCase()
  return '??'
}

// ── "New" mint flag + "First seen" label (discovered_at) ───────
// A mint is "New" for its first 30 days after MintRadar discovered it. This is
// the ONLY age-derived badge on cards now — Established/Veteran/OG were removed.
export const NEW_MINT_MAX_DAYS = 30

export function isNewMint(
  discoveredAt: string | null | undefined,
  now: number = Date.now(),
): boolean {
  if (!discoveredAt) return false
  const ts = new Date(discoveredAt).getTime()
  if (!Number.isFinite(ts)) return false
  return (now - ts) < NEW_MINT_MAX_DAYS * 24 * 60 * 60 * 1000
}

// "First seen by MintRadar in <Month YYYY>" for the Mint Detail header (full month since the 2026-11-19 mockup
// alignment; it was "Jun 2026") — derived
// from discovered_at (when MintRadar first indexed/probed the mint, not its
// true birth). The "by MintRadar" wording (added 2026-09-20) disambiguates
// this from the adjacent "Announced on Nostr" date, which is a different
// timestamp (the mint's own NIP-87 announcement, when one exists).
//
// MintRadar started tracking in June 2026 and indexed every mint it could find then (47 of 61 on 2026-12-15), so for
// those mints the month says when MintRadar started, not that the mint is new: they get "Tracked since MintRadar
// started (June 2026)" instead (review 2026-12-15, F3). A discovered_at before the start month (test fixtures) counts
// as the start month. Since review 2026-12-19 (X3, owner) those mints get no line at all: it said nothing about the
// mint, and the History tab still has the date.
export const TRACKING_START_YEAR = 2026
export const TRACKING_START_MONTH = 6 // 1-12, UTC
export function firstSeenLabel(discoveredAt: string | null | undefined): string | null {
  if (!discoveredAt) return null
  const d = new Date(discoveredAt)
  if (!Number.isFinite(d.getTime())) return null
  if (d.getUTCFullYear() * 12 + d.getUTCMonth() + 1 <= TRACKING_START_YEAR * 12 + TRACKING_START_MONTH) {
    return null
  }
  const month = d.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' })
  return `First seen by MintRadar in ${month} ${d.getUTCFullYear()}`
}

// ── Card reliability display ────────────────────────────────────────
// Always "Reliability <n>" (word + number), never a bare "68%". Missing → "Reliability n/a".
export function cardReliabilityLabel(score: number | null | undefined): string {
  return score === null || score === undefined ? 'Reliability n/a' : `Reliability ${score}`
}

// ── Card Lightning chip ───────────────────────────────────────
// Optional chip summarising whether the mint advertises Lightning support for
// minting and/or melting, derived from the NUT-04 / NUT-05 method entries
// already carried on KnownMint (mintMethods / meltMethods from
// /api/mints/known). A method counts as Lightning if its `method` is bolt11 or
// bolt12 (case-insensitive) — onchain / venmo / paypal / anything else is
// ignored here (those stay in Mint Detail). Returns null when we can't assert
// Lightning on either side (methods missing/empty, or no LN method present) so
// the card renders nothing rather than a guess.
//   'LN'     — Lightning on both mint and melt
//   'LN in'  — mint only
//   'LN out' — melt only
type CardMethodEntry = { method?: string | null; [key: string]: unknown }

// Single method-array walk reused by the LN chip and the Dashboard Bolt12/LN
// filters — `name` is matched case-insensitively against each entry's `method`.
// A missing / empty / non-array `methods` is "no" (same as the LN chip's null
// handling).
export function methodsHaveMethod(methods: CardMethodEntry[] | null | undefined, name: string): boolean {
  const target = name.toLowerCase()
  return Array.isArray(methods) && methods.some(e =>
    (typeof e.method === 'string' ? e.method.toLowerCase() : '') === target,
  )
}

function methodsHaveLightning(methods: CardMethodEntry[] | null | undefined): boolean {
  return methodsHaveMethod(methods, 'bolt11') || methodsHaveMethod(methods, 'bolt12')
}

/**
 * The card's failed-payouts pill (2026-12-14, owner-approved mockup): test swaps of the last 7 days (both audits) whose failure
 * is blamed on the mint, from fresh data (the score's own freshness rule), any number of swaps. null = no pill.
 */
export function cardFailedPayouts(
  mint: AuditMintFields,
  now: number = Date.now(),
): { blamed: number; total: number; kind: 'deposit' | 'payout' | 'swap' } | null {
  const { blamed: b, total: t, fetchedAt, failedDeposits: dep, failedWithdrawals: wd } = auditOf(mint)
  if (typeof b !== 'number' || typeof t !== 'number' || !Number.isFinite(b) || !Number.isFinite(t) || t <= 0 || b <= 0) return null
  const age = auditAgeHours(fetchedAt, now)
  if (age === null || age > AUDIT_MAX_AGE_HOURS) return null
  // One side only when the other had no failure at all: the audits do not say which side a blamed failure was on.
  const kind = typeof dep !== 'number' || typeof wd !== 'number' ? 'swap' : dep > 0 && wd === 0 ? 'deposit' : wd > 0 && dep === 0 ? 'payout' : 'swap'
  return { blamed: Math.min(b, t), total: t, kind }
}

/** The side the operator switched off (NUT-05 / NUT-04 `disabled: true`), named once: withdrawals first, they lock funds in. */
export function switchedOffSide(nuts: Record<string, unknown> | null | undefined): 'withdrawals' | 'deposits' | null {
  if (isNutDisabled(nuts?.['5'])) return 'withdrawals'
  return isNutDisabled(nuts?.['4']) ? 'deposits' : null
}

export function cardLightningLabel(mint: {
  mintMethods?: CardMethodEntry[] | null
  meltMethods?: CardMethodEntry[] | null
  nutsLimits?: Record<string, unknown> | null
}): 'LN' | 'LN in' | 'LN out' | null {
  // A side the mint switched off (NUT-04 / NUT-05 `disabled: true`) offers no Lightning, whatever methods it still lists.
  const off = (nut: '4' | '5') => (mint.nutsLimits?.[nut] as { disabled?: unknown } | null | undefined)?.disabled === true
  const mintLn = !off('4') && methodsHaveLightning(mint.mintMethods)
  const meltLn = !off('5') && methodsHaveLightning(mint.meltMethods)
  if (mintLn && meltLn) return 'LN'
  if (mintLn) return 'LN in'
  if (meltLn) return 'LN out'
  return null
}

// ── Card latency display ──────────────────────────────────────
// Always renders something — never a blank or a dash:
//   "123 ms"  — a latency sample exists
//   "timeout" — the probe timed out
//   "n/a"     — no sample yet / any other unreachable state
/**
 * The latency the site shows and sorts by for a tracked mint (2026-12-10, analysis P4): the 24-hour median of our
 * successful probes, else the latest probe (a mint with no successful probe with a latency in 24 h, or an API answer
 * without the field). One probe was a coin toss: 8 of 47 mints were off their own median by more than 1.5x.
 */
export function headlineLatencyMs(m: { latencyMs: number | null; latencyMedian24hMs?: number | null | undefined }): number | null {
  return m.latencyMedian24hMs ?? m.latencyMs
}

export function cardLatencyLabel(mint: {
  latencyMs?: number | null
  lastError?: string | null
}): string {
  if (typeof mint.latencyMs === 'number' && mint.latencyMs >= 0) return `${mint.latencyMs} ms`
  if (/time.?out/i.test(mint.lastError ?? '')) return 'timeout'
  return 'n/a'
}

// ── Mint age badge ─────────────────────────────────────────────
// Thresholds: < FRESH_MINT_MONTHS (1) month → Fresh, < 6 months → Established,
//             < 12 months → Veteran, ≥ 12 months → OG
/** A mint tracked for fewer months than this is "Fresh" (left out of the Network Health Index's stability share). */
export const FRESH_MINT_MONTHS = 1
export interface AgeBadge {
  label: 'Fresh' | 'Established' | 'Veteran' | 'OG'
  color: string
  bg: string
  border: string
}

export function mintAgeBadge(
  discoveredAt: string | null | undefined,
  now: number = Date.now()
): AgeBadge | null {
  if (!discoveredAt) return null
  const months = (now - new Date(discoveredAt).getTime()) / (1000 * 60 * 60 * 24 * 30.44)
  if (months < FRESH_MINT_MONTHS) return { label: 'Fresh',       color: 'var(--amber)', bg: 'var(--amber-soft)',  border: 'var(--amber-soft-strong)'  }
  if (months < 6)  return { label: 'Established', color: 'var(--accent)', bg: 'var(--green-soft)',  border: 'var(--green-soft-strong)'  }
  if (months < 12) return { label: 'Veteran',     color: 'var(--amber)', bg: 'var(--amber-soft)',   border: 'var(--amber-soft-strong)'   }
  return              { label: 'OG',          color: '#a78bfa', bg: 'rgba(167,139,250,0.1)', border: 'rgba(167,139,250,0.25)' }
}

// ── Mint URL normalization ──────────────────────────────────────
// Mirrors the backend's normalizeUrl() (backend/src/discovery.ts) so a mint
// URL parsed off of a Cashu token (arbitrary case/trailing-slash) matches the
// same key the backend used when it inserted the mint into /api/mints/known.
// The two copies can't share code (separate npm packages, no workspace), so
// keep them in sync if the normalization logic ever changes.
export function normalizeMintUrl(raw: string): string {
  try {
    const parsed = new URL(raw.trim())
    parsed.protocol = 'https:'
    parsed.hostname = parsed.hostname.toLowerCase()
    let result = parsed.toString()
    if (parsed.pathname === '/') {
      result = result.replace(/\/$/, '')
    }
    return result
  } catch {
    return raw.trim()
  }
}

// ── Reliability score (MintDetail gauge/badge) ───────────────────────
// reliabilityScoreColor: raw colour for the score number
export function reliabilityScoreColor(score: number): string {
  if (score >= 75) return 'var(--accent)'
  if (score >= 50) return 'var(--amber)'
  return 'var(--red)'
}

export interface ReliabilityScoreInfo {
  label: 'High Reliability' | 'Moderate Reliability' | 'Low Reliability'
  color: string
  bg: string
  border: string
}

// reliabilityScoreInfo: full badge object for the MintDetail panel
export const LOW_RELIABILITY_TEXT = 'color-mix(in srgb, var(--red) 75%, var(--text))'

export function reliabilityScoreInfo(score: number): ReliabilityScoreInfo {
  if (score >= SCORE_BAND_HIGH) return { label: 'High Reliability',     color: 'var(--accent)', bg: 'var(--green-soft)',  border: 'var(--green-soft-strong)'  }
  if (score >= SCORE_BAND_MODERATE) return { label: 'Moderate Reliability', color: 'var(--amber)', bg: 'var(--amber-soft)',   border: 'var(--amber-soft-strong)'   }
  // Low: --red mixed toward --text. Plain --red on --red-soft over a raised surface was 3.96:1 (axe on an
  // archived mint's detail page); the 75 % mix is ~5.3:1 there, the same text tone as the Stats "down" movers.
  return                  { label: 'Low Reliability',      color: LOW_RELIABILITY_TEXT, bg: 'var(--red-soft)',   border: 'var(--red-soft-strong)'   }
}

// What Mint Detail shows instead of a score while a mint WITHOUT a stored score is still missing the 24 h history its
// fallback score is computed from (or that request failed): a neutral placeholder, never a number computed with the
// missing uptime as 0 (that showed 31 for a moment before the real 71, Task F3). Same box as the score, so nothing moves.
export const SCORE_PENDING_TEXT = '—'
export const SCORE_PENDING_ARIA_LABEL = 'Score not available yet'
// The Uptime row of the breakdown while the 24 h history is missing (also for a mint WITH a stored score): "—", not a 0% in red.
export const UPTIME_PENDING_ARIA_LABEL = 'Uptime not available yet'
export const SCORE_PENDING_INFO = {
  label: 'Not available yet',
  color: 'var(--text3)',
  bg: 'transparent',
  border: 'var(--border)',
} as const

// reliabilityColor: used in Dashboard list view (same thresholds as reliabilityScoreInfo)
export function reliabilityColor(score: number): string {
  if (score >= SCORE_BAND_HIGH) return 'var(--accent)'
  if (score >= SCORE_BAND_MODERATE) return 'var(--amber)'
  return 'var(--red)'
}

// statusDotColor: the one colour of the status dot, shared by the Dashboard card, Mint detail, Compare and the
// Payment request inspector (every status word). A degraded mint is offline 24h+, so it is red like a plain offline
// one; archived and unknown mints are not a failure and use the muted text token.
export type StatusDotWord = 'Online' | 'Offline' | 'Archived' | 'Unknown'
export function statusDotColor(status: StatusDotWord): string {
  if (status === 'Online') return 'var(--green-bright)'
  if (status === 'Offline') return 'var(--red)'
  return 'var(--text3)'
}

// mintStatusLabel: the word for a status from the shared rule (utils/mintStatus.ts, the same function
// as the wallet API `status`). API `degraded` (offline for a day or more) reads "Offline" everywhere on the site since 2026-12-22 (U2; card, Dashboard list,
// Mint detail, Compare, Payment request inspector, link preview): the visitor's word; Mint Detail adds for how long. Same words as the Dashboard's
// "hidden (offline 24h+)" note.
export const MINT_STATUS_LABEL: Record<MintStatus, Exclude<StatusDotWord, 'Unknown'>> = {
  online: 'Online',
  offline: 'Offline',
  degraded: 'Offline',
  archived: 'Archived',
}
export function mintStatusLabel(status: MintStatus): Exclude<StatusDotWord, 'Unknown'> {
  return MINT_STATUS_LABEL[status]
}


// ── Latency colour (Dashboard card + list, Add-a-mint probe result) ─────────────
// Coloured only when slow: a typical mint answers our probe in about half a second (the network median), so that is
// plain text, not a warning. null / 0 / negative → muted; under LATENCY_SLOW_MS → plain; under LATENCY_VERY_SLOW_MS →
// the warning tone; at or above it → the error tone. One rule for the card and the list view.
export const LATENCY_SLOW_MS = 2000
export const LATENCY_VERY_SLOW_MS = 5000
export function latencyColor(ms: number | null | undefined): string {
  if (!ms || ms <= 0) return 'var(--t3)'
  if (ms < LATENCY_SLOW_MS) return 'var(--text)'
  if (ms < LATENCY_VERY_SLOW_MS) return 'var(--med)'
  return 'var(--slow)'
}

// ── Uptime colour (Dashboard/Watchlist card pill) ──────────────
export function uptimeColor(pct: number | null | undefined): string {
  if (pct === null || pct === undefined) return 'var(--t3)'
  if (pct >= 95) return 'var(--fast)'
  if (pct >= 80) return 'var(--med)'
  return 'var(--slow)'
}

// ── 30-day uptime (card chip, Mint Detail header line, Compare row) ──────────────
/** True when a known 30-day uptime is below the recommendation limit (MIN_RECOMMENDATION_UPTIME_30D_PCT). */
export function isUptime30dLow(pct: number | null | undefined): pct is number {
  return typeof pct === 'number' && pct < MIN_RECOMMENDATION_UPTIME_30D_PCT
}
/**
 * The 30-day uptime as shown on the card, the list view and the Mint Detail "Last 30 days" line: the unrounded share
 * (uptimePct30dExact) cut DOWN to one decimal, so 99.96 % reads 99.9 % and never 100 % while a day had downtime.
 * Falls back to the whole-percent uptimePct30d when the exact figure is missing. Null when neither is known.
 */
export function uptime30dShown(exact: number | null | undefined, rounded: number | null | undefined): number | null {
  const v = typeof exact === 'number' && Number.isFinite(exact) ? exact : typeof rounded === 'number' && Number.isFinite(rounded) ? rounded : null
  if (v === null) return null
  return Math.floor(v * 10 + 1e-9) / 10
}
/** uptime30dShown as text: one decimal ("99.6", "97.0"), a full 100 or a zero without it ("100", "0"; N5, 2026-11-27). */
export function formatUptime30d(shown: number): string {
  return shown >= 100 ? '100' : shown <= 0 ? '0' : shown.toFixed(1)
}
/**
 * Quiet at or above the limit, the warning tone below it (the same token as the 80–95 % band of the 24 h chip), red
 * below 50 % like the Uptime tile and the red day bars (N5, 2026-11-27: an archived mint's "0.0%" was ochre).
 */
export function uptime30dColor(pct: number | null | undefined): string {
  if (pct === null || pct === undefined) return 'var(--t3)'
  if (pct < 50) return 'var(--red)'
  return isUptime30dLow(pct) ? 'var(--med)' : 'var(--text)'
}

// ── Audit reliability colour (Audit summary strip + Reliability Score Breakdown
// "Audit reliability" row) ──────────────────────────────────────
// UI-only presentation of an error rate — deliberately NOT the same thresholds as
// auditComponent()'s scoring bands in auditScore.ts (that function feeds the actual
// Reliability Score number). The Audit tab passes the audit.8333.space window with its own
// 3-sample floor; the Reliability Score breakdown row passes the cashu.info window with
// AUDIT_MIN_SAMPLES. Those buckets are stricter than what reads as "OK" at a
// glance — e.g. a 5% error rate (95% success) already drops two tiers below
// the top and painted red. This colours directly off the error rate instead,
// so a mint succeeding ~95%+ of the time reads as green regardless of which
// scoring bucket it happens to fall into.
export function auditReliabilityColor(
  recentTotal: number | null | undefined,
  recentErrors: number | null | undefined,
  minSamples = 3,
): string {
  if (recentTotal === null || recentTotal === undefined || recentTotal < minSamples) return 'var(--t3)'
  const errorRate = (recentErrors ?? 0) / recentTotal
  if (errorRate <= 0.05) return 'var(--fast)'
  if (errorRate <= 0.25) return 'var(--med)'
  return 'var(--slow)'
}

// ── Relative time (e.g. "3 min ago", "2d ago") ─────────────────
// "<successes> / <total>" for the Audit summary strip's Recent success rate
// cell. Success-framed (successes = total - errors) so the number reads in
// the same direction as every other "X/Y" ratio in the app — higher is
// better, e.g. Online Mints "55/56" — instead of an error count where a
// bigger number would misleadingly look "more". `total === null` (mint
// audited but no rolling-window swap sample yet) renders as an em dash; a
// null error count is treated as zero.
export function formatAuditSuccessRatio(
  recentTotal: number | null | undefined,
  recentErrors: number | null | undefined,
): string {
  if (recentTotal === null || recentTotal === undefined) return '—'
  const successes = recentTotal - (recentErrors ?? 0)
  return `${successes} / ${recentTotal}`
}

export function formatTimeAgo(date: Date | null, now: number = Date.now()): string {
  if (!date) return '—'
  const seconds = Math.floor((now - date.getTime()) / 1000)
  if (seconds < 60) return `${seconds}s ago`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  return `${days}d ago`
}

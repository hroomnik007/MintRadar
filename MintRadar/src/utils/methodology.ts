// Version of the Reliability Score methodology, sent in the wallet API envelope (docs/API.md) and shown with
// its change log on the /methodology page.
//
// Bump METHODOLOGY_VERSION and append a METHODOLOGY_CHANGES entry in the SAME commit as any change to the
// formula (component weights, the audit rule, the version rule, the new-mint cap). This file has no imports,
// so this frontend copy is byte-identical to backend/src/shared/methodology.ts (code, comments aside);
// src/__tests__/sharedModules.test.ts fails when they drift. SOURCE OF TRUTH is the backend file: change it
// there first and mirror the change here.

export const METHODOLOGY_VERSION = 19

/** Band words of a mint's Reliability Score (display only: the score and the formula are unchanged): High from
 *  SCORE_BAND_HIGH, Moderate from SCORE_BAND_MODERATE, Low below. High moved 70 -> 80 on 2026-12-15 (review F2: a 70
 *  read "High" beside 86 % uptime in 30 days). Not the Network health words on Stats, which keep their own 70 / 40. */
export const SCORE_BAND_HIGH = 80
export const SCORE_BAND_MODERATE = 40

export interface MethodologyChange {
  version: number
  /** Date the formula went live, YYYY-MM-DD. */
  date: string
  summary: string
}

export const METHODOLOGY_CHANGES: readonly MethodologyChange[] = [
  { version: 1, date: '2026-09-12', summary: 'Initial formula: uptime 40, audit 25 (audit.8333.space), NUTs 15, software version 15, contact 5; new mints capped at 75 for 30 days.' },
  { version: 2, date: '2026-10-08', summary: 'Audit part now from cashu.info: failures attributed to the mint divided by swaps in 7 days; neutral under 10 swaps or without recent data.' },
  { version: 3, date: '2026-10-09', summary: 'Version part follows one rule: outdated means two or more minor versions behind the newest stable release; zero or one behind scores full points.' },
  { version: 4, date: '2026-10-21', summary: 'NUT part: a NUT entry with "supported": false in /v1/info no longer counts as support for the NUT component; a NUT counts when the mint lists it and does not mark it as not supported.' },
  { version: 5, date: '2026-10-27', summary: 'NUT part: a NUT the mint has switched off (NUT-04 minting or NUT-05 melting with "disabled": true in /v1/info) no longer counts for the NUT component.' },
  { version: 6, date: '2026-10-28', summary: 'Recommendation gate: a mint is eligible only if its newest probe is at most 3 hours old; the score formula is unchanged.' },
  { version: 7, date: '2026-11-10', summary: 'Uptime part (40) now has four parts: last 24 hours 20, last 30 days 10, longest outage in 30 days 6, number of outages in 30 days 4. Recommendation gate: at least 95% uptime in 30 days.' },
  { version: 8, date: '2026-11-13', summary: 'Audit part: the worse result of two windows, the last 7 days and up to 28 days (four 7-day totals that do not overlap, stored from 2026-11-13 on). A failure blamed on the mint now counts for up to 28 days instead of 7; a window with fewer than 10 swaps is not used.' },
  { version: 9, date: '2026-11-15', summary: 'Contact part: only contact entries whose value is in a recognised format count (an e-mail address; a Nostr npub, nprofile, 64-character hex key or NIP-05 identifier; a Twitter handle that is not empty). An empty or malformed value no longer earns points.' },
  { version: 10, date: '2026-12-07', summary: 'NUT part, keysets v3: on a mint whose active keysets all use keysets v3 (NUT-02 id version 02), a NUT-10 condition leaf the mint lists counts for the NUT it replaces: leaf 0001 (threshold) for NUT-11, leaf 0003 (hashlock) for NUT-14. No effect on a mint with any older keyset.' },
  { version: 11, date: '2026-12-11', summary: 'Announced maintenance: a mint may announce a window of at most 6 hours with a Nostr event (kind 38190) signed with its own NUT-06 key, seen by MintRadar at least 1 hour before it starts, at most 4 windows within 30 days. A failed check inside the window or up to 15 minutes after it is not recorded, so it does not lower uptime or the score and sends no offline alert. Every window is public.' },
  { version: 12, date: '2026-12-14', summary: 'Audit part can reach 0: 30 % or more of swaps failing on the mint\'s side scores 0 points (15 % to below 30 % still scores 5). When more than half of at least 10 swaps in the last 7 days failed on the mint\'s side, the whole score is capped at 49, below the 50 from which a score is shown in amber instead of red.' },
  { version: 13, date: '2026-12-14', summary: 'Own quote check as the audit fallback: when cashu.info has no usable data for a mint (none, or older than 7 days), the audit part comes from MintRadar\'s own daily check instead of the neutral 12.5. Once a day the mint is asked for a Lightning deposit quote and, if it offers withdrawals, a withdrawal quote for that invoice (nothing is paid). With at least 5 quotes in 7 days: all answered 18, under 10 % unanswered 12, under 30 % 6, else 0. At most 18 of 25: answering a quote is not the same as paying out.' },
  { version: 14, date: '2026-12-20', summary: 'Audit part for a mint that is down: while a mint has an ongoing outage, audit data that is missing, too old or too thin no longer earns the neutral 12.5 points, it scores 0 (the data went stale because the mint stopped answering). Data that is still scored, and the own quote check, count as before. Online mints are unaffected.' },
  { version: 15, date: '2026-12-22', summary: 'Mints where most swaps fail: the cap of the whole score goes from 49 to 39, the top of the Low band, and it also applies when more than half of at least 10 swaps of the long audit window (up to 28 days) failed on the mint\'s side, not only of the last 7 days.' },
  { version: 16, date: '2026-12-22', summary: 'Mints nobody can withdraw from: the cap of 39 also applies when none of at least 10 withdrawals in the long audit window (up to 28 days) went through and at least 10 failures there are blamed on the mint. Deposits that worked no longer hide it; one successful withdrawal ends it.' },
  { version: 17, date: '2026-12-25', summary: 'Audit part from two audits: the test swaps of audit.imf.gg (IMF, Cashu Mint Auditor) are added to those of cashu.info, in the 7-day and in the long window (up to 28 days); bands, minimum of swaps and caps are unchanged and apply to the sums. While a mint has an ongoing outage, the IMF swaps can only lower its audit part, never raise it. When IMF data is missing or older than 7 days, cashu.info counts alone.' },
  { version: 18, date: '2026-12-25', summary: 'Own quote check: a deposit quote counts as answered only when it holds a valid Lightning invoice for exactly the amount asked. Before, any text in place of the invoice counted. Points and limits are unchanged.' },
  { version: 19, date: '2026-12-26', summary: 'Recommendation gate: a mint that has switched off deposits (NUT-04) or withdrawals (NUT-05) with "disabled": true in /v1/info is not eligible for a recommendation; the score formula is unchanged.' },
]

/** Versions that did not change how the score is computed, only the recommendation gate (their summaries say "the score
 *  formula is unchanged"): no line on the score chart, not counted in the monthly report's note. */
export const SCORE_UNCHANGED_VERSIONS: ReadonlySet<number> = new Set([6, 19])

/** On how many days of a month ('YYYY-MM') a change of the score computation went live. Entry 0 is the initial formula. */
export function scoreChangeDays(month: string, changes: readonly MethodologyChange[] = METHODOLOGY_CHANGES): number {
  return new Set(changes.slice(1).filter(c => c.date.startsWith(`${month}-`) && !SCORE_UNCHANGED_VERSIONS.has(c.version)).map(c => c.date)).size
}

/** The monthly report's note beside a comparison of scores (page and article): the score rules changed in one of the two
 *  compared months, so a mint's score can move without the mint changing. null when they did not, or without a comparison. */
export function scoreRulesNote(
  month: string, prevMonth: string | null, nameOf: (month: string) => string, changes: readonly MethodologyChange[] = METHODOLOGY_CHANGES,
): string | null {
  if (prevMonth === null) return null
  const parts = [prevMonth, month].flatMap(m => {
    const n = scoreChangeDays(m, changes)
    return n === 0 ? [] : [`${n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`} in ${nameOf(m)}`]
  })
  if (parts.length === 0) return null
  return `The way the score is computed changed ${parts.join(' and ')}, so part of a change can come from the new rules, not from the mint.`
}

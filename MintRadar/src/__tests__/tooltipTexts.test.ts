// The tooltip texts state facts the code computes. Every number in a text built here must equal the constant or
// function it comes from (and, for the facts only the backend defines, the backend's own constant), and every
// tooltip text obeys the style rules: at most 220 characters, no ALL CAPS words, none of the verdict words.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it, expect } from 'vitest'
import * as T from '@/utils/tooltipTexts'
import { AUDIT_LONG_WINDOW_DAYS, AUDIT_MAX_AGE_HOURS, AUDIT_MIN_SAMPLES, AUDIT_NEUTRAL, AUDIT_FAILING_CAP, QUOTE_FALLBACK_MAX } from '@/utils/auditScore'
import { NEW_MINT_MAX_DAYS, NEW_MINT_RELIABILITY_CAP, TRACKED_NUT_COUNT, computeReliabilityScore, contactComponent, uptimeComponent, uptimeParts, UPTIME_24H_MAX, UPTIME_30D_MAX, LONGEST_OUTAGE_MAX, OUTAGE_COUNT_MAX, type UptimeInput } from '@/utils/reliabilityScore'
import { formatDuration, type StoredScoreBreakdown } from '@/utils/mintDetailFacts'
import { UNKNOWN_SOFTWARE_POINTS, classifyMintVersion, pointsForMinorsBehind } from '@/utils/versionRule'
import { NHI_WEIGHTS, DEGRADED_AFTER_HOURS, nhiOnlineSetText, nhiOnlineRowText, nhiReliabilityRowText, nhiAdvancedRowText, avgUptimeCaption } from '@/utils/networkHealthIndex'
import { TRACKED_NUTS } from '@/constants/nuts'
import * as nhi from '@/utils/networkHealthIndex'
import * as probeLocation from '@/constants/probeLocation'
import { mintAgeBadge } from '@/utils/mintFormatting'
import { SURGE_ABSOLUTE_GAIN as beGain, SURGE_RATIO as beRatio, SURGE_RATIO_MIN_BASELINE as beBase } from '../../backend/src/reviewSurge'
import { MINT_MELT_BLAMED_RATIO as beBlamed, MINT_MELT_MIN_SWAPS as beMinSwaps } from '../../backend/src/alertTriggers'
import { ALERT_COOLDOWN_HOURS } from '../../backend/src/notificationLimits'

const backend = (rel: string) => readFileSync(resolve(__dirname, '../../backend/src', rel), 'utf8')
// the host name audit.8333.space is a name, not a number
const numbers = (text: string) => (text.replace(/audit\.8333\.space/g, 'the auditor').match(/\d+(?:\.\d+)?/g) ?? []).map(Number)

describe('facts the frontend repeats from the backend', () => {
  it('review surge rule', () => {
    expect([T.SURGE_ABSOLUTE_GAIN, T.SURGE_RATIO, T.SURGE_RATIO_MIN_BASELINE]).toEqual([beGain, beRatio, beBase])
  })
  it('"More alerts" thresholds and cooldowns', () => {
    expect(T.MINT_MELT_BLAMED_RATIO).toBe(beBlamed)
    expect(T.MINT_MELT_MIN_SWAPS).toBe(beMinSwaps)
    expect(T.MINT_MELT_COOLDOWN_HOURS).toBe(ALERT_COOLDOWN_HOURS.mint_melt)
    expect(T.OTHER_ALERT_COOLDOWN_HOURS).toBe(ALERT_COOLDOWN_HOURS.version_outdated)
    expect(T.OTHER_ALERT_COOLDOWN_HOURS).toBe(ALERT_COOLDOWN_HOURS.nut_loss)
  })
  it('uptime window is the last 24 hours of probes', () => {
    expect(backend('prober.ts')).toContain(`INTERVAL '${T.UPTIME_WINDOW_HOURS} hours'`)
  })
  it('"Outdated" starts at OUTDATED_AFTER_MINORS minor versions behind', () => {
    const latest = { nutshell: { major: 0, minor: 20 } }
    const label = (minor: number) => classifyMintVersion(`Nutshell/0.${minor}.0`, latest).label
    expect(label(20 - (T.OUTDATED_AFTER_MINORS - 1))).not.toBe('outdated')
    expect(label(20 - T.OUTDATED_AFTER_MINORS)).toBe('outdated')
  })
  it('the Tracking history row counts a mint as "tracked for a month" once it is no longer Fresh', () => {
    const days = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString()
    expect(mintAgeBadge(days(29))?.label).toBe('Fresh')
    expect(mintAgeBadge(days(31))?.label).not.toBe('Fresh')
  })
})

describe('numbers in the built texts equal their sources', () => {
  it('score components add up to 100 and the formula states each', () => {
    expect(T.UPTIME_POINTS + T.NUT_POINTS + T.VERSION_POINTS + T.CONTACT_POINTS + T.AUDIT_POINTS).toBe(100)
    // the maxima really are what computeReliabilityScore can award
    const best = computeReliabilityScore(100, TRACKED_NUT_COUNT, 'Nutshell/0.20.0', 3, { blamed: 0, total: AUDIT_MIN_SAMPLES, fetchedAt: new Date().toISOString() }, { nutshell: { major: 0, minor: 20 } }, '2000-01-01T00:00:00Z')
    expect(best).toBe(100)
    expect(numbers(T.scoreFormulaText())).toEqual([T.UPTIME_POINTS, T.AUDIT_POINTS, T.NUT_POINTS, T.VERSION_POINTS, T.CONTACT_POINTS, NEW_MINT_MAX_DAYS, NEW_MINT_RELIABILITY_CAP])
  })
  it('uptime row: 24 h (20 points), 30 days (10), longest outage (6), number of outages (4)', () => {
    expect(numbers(T.uptimeRowText())).toEqual([T.UPTIME_WINDOW_HOURS, UPTIME_24H_MAX, T.UPTIME_30D_WINDOW_DAYS, UPTIME_30D_MAX, LONGEST_OUTAGE_MAX, OUTAGE_COUNT_MAX, T.UPTIME_30D_WINDOW_DAYS])
  })
  it('audit row: 7 and 28 days, 10 swaps, neutral 12.5 of 25', () => {
    expect(T.AUDIT_WINDOW_DAYS).toBe(AUDIT_MAX_AGE_HOURS / 24)
    expect(numbers(T.auditRowText())).toEqual([T.AUDIT_WINDOW_DAYS, AUDIT_LONG_WINDOW_DAYS, AUDIT_MIN_SAMPLES, AUDIT_NEUTRAL, T.AUDIT_POINTS, QUOTE_FALLBACK_MAX])
    expect(T.AUDIT_POINTS).toBe(25)
  })
  it('NUT row names no number, and the app tracks TRACKED_NUT_COUNT NUTs', () => {
    expect(numbers(T.NUT_ROW_TEXT)).toEqual([])
    expect(TRACKED_NUTS.length).toBe(TRACKED_NUT_COUNT)
  })
  it('version row: points per minors behind, unknown software', () => {
    const p = pointsForMinorsBehind
    expect(p(0)).toBe(p(1)) // "0-1 minor versions behind" share one value
    expect(p(4)).toBeGreaterThan(0)
    expect(p(5)).toBe(0) // "5 or more"
    expect(numbers(T.versionRowText())).toEqual([0, 1, p(0), 2, p(2), 3, p(3), 4, p(4), 5, p(5), UNKNOWN_SOFTWARE_POINTS])
    expect(T.versionRowText()).toContain('2 = ' + p(2) + ' (Outdated)')
  })
  it('contact row: the full points are reached at CONTACT_FULL_AT contacts, not before', () => {
    expect(contactComponent(T.CONTACT_FULL_AT)).toBe(T.CONTACT_POINTS)
    expect(contactComponent(T.CONTACT_FULL_AT - 1)).toBeLessThan(T.CONTACT_POINTS)
    expect(T.contactRowText()).toBe(`Email, Twitter and Nostr contacts the mint lists in a recognised format. Three or more give the full ${T.CONTACT_POINTS} points.`)
    expect(T.CONTACT_FULL_AT).toBe(3)
  })
  it('review surge text', () => {
    expect(numbers(T.reviewSurgeText())).toEqual([beGain, beBase])
    expect(T.reviewSurgeText()).toContain('at least double')
    expect(beRatio).toBe(2)
  })
  it('operator-excluded note counts the reviews and says where they still are', () => {
    expect(T.operatorExcludedText(1)).toBe("Excludes 1 review from a key that is both listed as the mint's Nostr contact and the author of its NIP-87 announcement. The Reviews tab still lists it, marked Operator.")
    expect(T.operatorExcludedText(3)).toBe("Excludes 3 reviews from a key that is both listed as the mint's Nostr contact and the author of its NIP-87 announcement. The Reviews tab still lists them, marked Operator.")
  })
  it('new-mint cap texts carry the cap and the days', () => {
    expect(numbers(T.newMintBadgeText())).toEqual([NEW_MINT_RELIABILITY_CAP, NEW_MINT_MAX_DAYS])
    expect(numbers(T.newMintCapNote())).toEqual([NEW_MINT_RELIABILITY_CAP, NEW_MINT_MAX_DAYS])
  })
  it('failed-swaps cap line (methodology 12, 15): the counts, the window and the cap', () => {
    const t = T.auditFailingCapText(7, 12)
    expect(t.strong).toBe("7 of 12 test swaps failed on the mint's side")
    expect(numbers(t.rest)).toEqual([T.AUDIT_WINDOW_DAYS, AUDIT_FAILING_CAP])
    expect(T.noWithdrawalText(24, 28).strong).toBe('0 of 24 test withdrawals succeeded')
    expect(numbers(T.noWithdrawalText(24, 28).rest)).toEqual([28, AUDIT_FAILING_CAP])
    expect(numbers(T.auditFailingCapText(30, 40, 28).rest)).toEqual([28, AUDIT_FAILING_CAP])
    expect(T.failedPayoutsPillText(6, 'deposit')).toEqual({ lead: '6 failed', tail: 'deposits' })
    expect(T.failedPayoutsPillText(1, 'payout')).toEqual({ lead: '1 failed', tail: 'payout' })
    expect(t.link).toBe('See them on Audit')
  })
  it('outdated-software text', () => expect(T.outdatedSoftwareText()).toContain('two or more minor versions'))
  it('Compare audit success text: 7 days, 10 swaps', () => {
    expect(numbers(T.compareAuditSuccessText())).toEqual([T.AUDIT_WINDOW_DAYS, AUDIT_MIN_SAMPLES])
  })
  it('cashu.info tiles: 7 days', () => {
    expect(numbers(T.depositsTileText())).toEqual([T.AUDIT_WINDOW_DAYS])
    expect(numbers(T.withdrawalsTileText())).toEqual([T.AUDIT_WINDOW_DAYS])
  })
  it('cashu.info view text: the score takes the worse of two windows; the 30-day tab view is not a score input', () => {
    expect(T.cashuInfoViewText()).toBe('The Reliability Score takes the worse result of two cashu.info windows: the last 7 days and up to 28 days. The 30-day view is not an input to the score. Swaps per day: UTC, as stored by MintRadar.')
    expect(numbers(T.cashuInfoViewText())).toEqual([T.AUDIT_WINDOW_DAYS, AUDIT_LONG_WINDOW_DAYS, 30])
  })
  it('Audit tab texts do not name audit.8333.space (no longer shown)', () => {
    expect(T.cashuInfoViewText()).not.toMatch(/8333/)
    expect(T.auditNoDataText()).not.toMatch(/8333/)
  })
  it('More alerts note: ratio, window, minors, cooldowns', () => {
    expect(numbers(T.moreAlertsNote())).toEqual([T.AUDIT_WINDOW_DAYS, T.OUTDATED_AFTER_MINORS, 4, 5, T.MINT_MELT_COOLDOWN_HOURS, T.OTHER_ALERT_COOLDOWN_HOURS])
    expect(T.moreAlertsNote()).toContain('half or more')
    expect(beBlamed).toBe(0.5)
  })
  it('Network Health Index texts carry the weights and the degraded hours', () => {
    expect(Object.keys(NHI_WEIGHTS)).toHaveLength(5)
    expect(numbers(nhiOnlineSetText())).toEqual([DEGRADED_AFTER_HOURS])
    expect(numbers(avgUptimeCaption())).toEqual([DEGRADED_AFTER_HOURS])
  })
})

// ── Style ───────────────────────────────────────────────────────────────────────────────────────────────────
const ALL_CAPS_OK = new Set(['DLEQ', 'JSON', 'HTTP', 'HTTPS', 'BOLT']) // technical names
const VERDICT = /\b(safe|safely|secure|securely|trusted|guaranteed?|recommended?)\b/i

export function styleProblems(text: string): string[] {
  const out: string[] = []
  if (text.length > 220) out.push(`${text.length} characters`)
  for (const w of text.match(/\b[A-Z]{4,}\b/g) ?? []) if (!ALL_CAPS_OK.has(w)) out.push(`ALL CAPS word ${w}`)
  for (const v of text.matchAll(new RegExp(VERDICT.source, 'gi'))) out.push(`verdict word "${v[0]}"`)
  if (/\bminter\b/i.test(text)) out.push('"minter"')
  return out
}

const BUILT: Record<string, string> = {
  scoreFormulaText: T.scoreFormulaText(), uptimeRowText: T.uptimeRowText(), auditRowText: T.auditRowText(), NUT_ROW_TEXT: T.NUT_ROW_TEXT,
  versionRowText: T.versionRowText(), contactRowText: T.contactRowText(), reviewSurgeText: T.reviewSurgeText(),
  HIDE_TEST_MINTS_TEXT: T.HIDE_TEST_MINTS_TEXT, outdatedSoftwareText: T.outdatedSoftwareText(),
  TRACKING_HISTORY_TEXT: T.TRACKING_HISTORY_TEXT,
  REVIEWS_HINT_TEXT: T.REVIEWS_HINT_TEXT, REVIEWS_NIP87_TEXT: T.REVIEWS_NIP87_TEXT, SIGNATURE_CHECK_TEXT: T.SIGNATURE_CHECK_TEXT, INPUT_FEE_TEXT: T.INPUT_FEE_TEXT, FEE_PER_COIN_TEXT: T.FEE_PER_COIN_TEXT, KEYSET_FEE_TEXT: T.KEYSET_FEE_TEXT,
  compareAuditSuccessText: T.compareAuditSuccessText(), sameOperatorText: T.sameOperatorText(['alpha.mint.example', 'twin.mint.example']),
  depositsTileText: T.depositsTileText(), withdrawalsTileText: T.withdrawalsTileText(),
  cashuInfoViewText: T.cashuInfoViewText(), auditNoDataText: T.auditNoDataText(),
  moreAlertsNote: T.moreAlertsNote(), KEYSETS_HINT: T.KEYSETS_HINT, newMintBadgeText: T.newMintBadgeText(), newMintCapNote: T.newMintCapNote(), OPERATOR_REVIEW_NOTE: T.OPERATOR_REVIEW_NOTE, operatorExcludedText: T.operatorExcludedText(2),
  nhiOnlineSetText: nhiOnlineSetText(), nhiOnlineRowText: nhiOnlineRowText(26), nhiReliabilityRowText: nhiReliabilityRowText(),
  nhiAdvancedRowText: nhiAdvancedRowText(),
  ...Object.fromEntries(Object.entries(T.HTTP_ERROR_EXPLANATIONS).map(([k, v]) => [`HTTP ${k}`, v])),
  ...Object.fromEntries(Object.entries(T.NON_HTTP_ERROR_EXPLANATIONS).map(([k, v]) => [k, v])),
}

describe('tooltip style rules', () => {
  for (const [name, text] of Object.entries(BUILT)) {
    it(`${name}: at most 220 characters, no ALL CAPS, no verdict word`, () => {
      expect(styleProblems(text), text).toEqual([])
    })
  }

  // Everything the browser showed in the extraction fixture (e2e/fixtures/tooltip-texts.json), whichever file it comes from.
  it('every text in the e2e extraction fixture obeys the rules', () => {
    const fixture = JSON.parse(readFileSync(resolve(__dirname, '../../e2e/fixtures/tooltip-texts.json'), 'utf8')) as Record<string, { texts: string[] }>
    const bad: string[] = []
    const seen = new Set<string>()
    for (const v of Object.values(fixture)) for (const t of v.texts) {
      if (seen.has(t)) continue
      seen.add(t)
      const p = styleProblems(t.replace(/<[A-Z]+>/g, 'x')) // <ISO> / <DATE> are the fixture's placeholders for a clock-dependent date
      if (p.length) bad.push(`${p.join(', ')}: ${t.slice(0, 80)}`)
    }
    expect(seen.size).toBeGreaterThan(40)
    expect(bad).toEqual([])
  })

  // The four explanations removed 2026-10-14 (Latency tile, Network health index header, average uptime tile, Reliability
  // Score card header) are gone from the extraction, and the builders that produced them are gone from the code.
  it('the removed tooltips are neither in the e2e extraction fixture nor exported any more', () => {
    const fixture = readFileSync(resolve(__dirname, '../../e2e/fixtures/tooltip-texts.json'), 'utf8')
    for (const gone of ['Measured from our server in', 'Five parts, in points', 'Average 24-hour uptime of all mints', 'Score = Uptime×']) {
      expect(fixture, gone).not.toContain(gone)
    }
    expect(nhi).not.toHaveProperty('nhiSummaryText')
    expect(nhi).not.toHaveProperty('avgUptimeText')
    expect(probeLocation).not.toHaveProperty('latencyTooltipText')
  })

  it('the checker itself catches what it should', () => {
    expect(styleProblems('x'.repeat(221))).toHaveLength(1)
    expect(styleProblems('This is SHOUTING')).toEqual(['ALL CAPS word SHOUTING'])
    expect(styleProblems('A DLEQ proof is fine')).toEqual([])
    expect(styleProblems('A secure, trusted mint')).toHaveLength(2)
    expect(styleProblems('Recommended by guaranteed minter')).toHaveLength(3)
  })
})

// The Uptime row's tooltip of the Reliability Score breakdown: the four parts with the figures and points of THIS mint
// (it replaced the visible line "24 h 100%: 20/20 · 30 days …" under the row).
describe('uptimeRowTooltip: the four uptime parts from the stored record', () => {
  const MIN = 60_000
  const HOUR = 60 * MIN
  // The maxima of the shared source (reliabilityScore.ts), as the backend stores them in scoreBreakdown.uptimeParts.
  const MAX = { last24h: UPTIME_24H_MAX, last30d: UPTIME_30D_MAX, longestOutage: LONGEST_OUTAGE_MAX, outageCount: OUTAGE_COUNT_MAX }
  /** A stored record built the way the backend builds it: points from uptimeParts(), maxima from the constants. */
  const storedFor = (u: UptimeInput): StoredScoreBreakdown => {
    const p = uptimeParts(u)
    return {
      uptime: { points: uptimeComponent(u), max: T.UPTIME_POINTS },
      uptimeParts: {
        last24h: { points: p.last24h, max: MAX.last24h }, last30d: { points: p.last30d, max: MAX.last30d },
        longestOutage: { points: p.longestOutage, max: MAX.longestOutage }, outageCount: { points: p.outageCount, max: MAX.outageCount },
      },
      uptimeInputs: { uptime24hPct: u.pct24h, uptime30dPct: u.pct30d, outageCount30d: u.outageCount30d, longestOutage30dMs: u.longestOutageMs30d, ongoingOutage: u.ongoingOutage },
      audit: { points: 25, max: 25 }, nuts: { points: 15, max: 15 }, version: { points: 15, max: 15 }, contact: { points: 5, max: 5 },
      newMintCap: { points: 0, cap: NEW_MINT_RELIABILITY_CAP }, sum: 100,
    }
  }
  const tip = (s: Parameters<typeof T.uptimeRowTooltip>[0]) => T.uptimeRowTooltip(s, formatDuration)
  const full: UptimeInput = { pct24h: 100, pct30d: 100, outageCount30d: 1, longestOutageMs30d: 10 * MIN, ongoingOutage: false }
  const bracketPoints = (text: string) => [...text.matchAll(/\((\d+(?:\.\d+)?) of (\d+(?:\.\d+)?)/g)].map(m => ({ points: Number(m[1]), max: Number(m[2]) }))

  it('full data: the sentence for 100% / 100% / one outage of 10 min', () => {
    expect(tip(storedFor(full))).toBe('Last 24 h: 100% of probes succeeded (20 of 20 points). Last 30 days: 100% (10 of 10). Longest outage in 30 days: 10 min (6 of 6). Outages in 30 days: 1 (4 of 4).')
  })

  it('the maxima and windows come from the shared constants, the points from the stored parts', () => {
    const s = storedFor({ pct24h: 100, pct30d: 77, outageCount30d: 8, longestOutageMs30d: 162 * HOUR, ongoingOutage: false })
    const p = s.uptimeParts!
    const text = tip(s)!
    expect(text).toBe(
      `Last ${T.UPTIME_WINDOW_HOURS} h: 100% of probes succeeded (${p.last24h.points} of ${UPTIME_24H_MAX} points). Last ${T.UPTIME_30D_WINDOW_DAYS} days: 77.0% (${p.last30d.points} of ${UPTIME_30D_MAX}). ` +
      `Longest outage in ${T.UPTIME_30D_WINDOW_DAYS} days: 6d 18h (${p.longestOutage.points} of ${LONGEST_OUTAGE_MAX}). Outages in ${T.UPTIME_30D_WINDOW_DAYS} days: 8 (${p.outageCount.points} of ${OUTAGE_COUNT_MAX}).`,
    )
    // exactly the points the score used: they add up to the row, and the maxima to the component's weight
    const pairs = bracketPoints(text)
    expect(pairs.reduce((a, x) => a + x.points, 0)).toBe(s.uptime.points)
    expect(pairs.map(x => x.max)).toEqual([UPTIME_24H_MAX, UPTIME_30D_MAX, LONGEST_OUTAGE_MAX, OUTAGE_COUNT_MAX])
    expect(pairs.reduce((a, x) => a + x.max, 0)).toBe(T.UPTIME_POINTS)
    // a maximum that changes in the stored record changes in the text (nothing is typed into the string)
    const other = { ...s, uptimeParts: { ...p, last24h: { points: 7, max: 21 }, outageCount: { points: 1, max: 3 } } }
    expect(tip(other)).toContain('(7 of 21 points)')
    expect(tip(other)).toContain(`Outages in ${T.UPTIME_30D_WINDOW_DAYS} days: 8 (1 of 3).`)
  })

  it('one outage and several: the count as a number; an ongoing one is named', () => {
    expect(tip(storedFor(full))).toContain('Outages in 30 days: 1 (')
    expect(tip(storedFor({ ...full, outageCount30d: 3 }))).toContain('Outages in 30 days: 3 (')
    expect(tip(storedFor({ ...full, ongoingOutage: true }))).toMatch(/Outages in 30 days: 1, ongoing \(\d of 4\)\.$/)
    expect(tip(storedFor({ ...full, outageCount30d: 3, ongoingOutage: true }))).toMatch(/Outages in 30 days: 3, one ongoing \(\d of 4\)\.$/)
  })

  it('durations use the app formatter: minutes, hours, days', () => {
    expect(tip(storedFor({ ...full, longestOutageMs30d: 45 * MIN }))).toContain('Longest outage in 30 days: 45 min (')
    expect(tip(storedFor({ ...full, longestOutageMs30d: 3 * HOUR + 20 * MIN }))).toContain('Longest outage in 30 days: 3h 20m (')
    expect(tip(storedFor({ ...full, longestOutageMs30d: 162 * HOUR }))).toContain('Longest outage in 30 days: 6d 18h (')
  })

  it('no outage: both statements say so, with the points the score gave', () => {
    const s = storedFor({ pct24h: 100, pct30d: 100, outageCount30d: 0, longestOutageMs30d: 0, ongoingOutage: false })
    expect(tip(s)).toBe('Last 24 h: 100% of probes succeeded (20 of 20 points). Last 30 days: 100% (10 of 10). No outage in the last 30 days (6 of 6). Outages in 30 days: 0 (4 of 4).')
    // never "ongoing" without an outage, whatever the flag says
    expect(tip({ ...s, uptimeInputs: { ...s.uptimeInputs!, ongoingOutage: true } })).not.toContain('ongoing')
  })

  it('a part without data says "no data" (never 0, undefined, NaN or null) and keeps the stored points', () => {
    const s = storedFor(full)
    const broken = (inputs: Record<string, unknown>) => ({ ...s, uptimeInputs: { ...s.uptimeInputs!, ...inputs } }) as unknown as StoredScoreBreakdown
    const no30d = tip(broken({ uptime30dPct: null, outageCount30d: null, longestOutage30dMs: null }))!
    expect(no30d).toBe('Last 24 h: 100% of probes succeeded (20 of 20 points). Last 30 days: no data (10 of 10). Longest outage in 30 days: no data (6 of 6). Outages in 30 days: no data (4 of 4).')
    const cases = [
      tip(broken({ uptime24hPct: undefined })), tip(broken({ uptime24hPct: NaN, uptime30dPct: Infinity })),
      tip(broken({ outageCount30d: undefined })), tip(broken({ longestOutage30dMs: NaN })), tip(broken({ outageCount30d: '3' })),
      tip({ ...s, uptimeInputs: undefined } as unknown as StoredScoreBreakdown),
      tip({ ...s, uptimeParts: { ...s.uptimeParts!, last30d: undefined, outageCount: { points: NaN, max: 4 } } } as unknown as StoredScoreBreakdown),
      no30d,
    ]
    for (const text of cases) {
      expect(text).not.toBeNull()
      expect(text).not.toMatch(/undefined|NaN|null|Infinity/)
      expect(text!.match(/\. |\.$/g)).toHaveLength(4) // still four sentences
    }
    expect(cases[0]).toContain('Last 24 h: no data (20 of 20 points).')
    // without the stored inputs every figure is "no data" and the stored points stay
    expect(cases[5]).toBe('Last 24 h: no data (20 of 20 points). Last 30 days: no data (10 of 10). Longest outage in 30 days: no data (6 of 6). Outages in 30 days: no data (4 of 4).')
    // a missing or malformed part has no points bracket instead of made-up points
    expect(cases[6]).toContain('Last 30 days: 100%. ')
    expect(cases[6]).toMatch(/Outages in 30 days: 1\.$/)
    // a known count with an unknown length, and the reverse
    expect(tip(broken({ longestOutage30dMs: null }))).toContain('Longest outage in 30 days: no data (6 of 6).')
    expect(tip(broken({ outageCount30d: null }))).toContain('Longest outage in 30 days: 10 min (6 of 6). Outages in 30 days: no data (4 of 4).')
  })

  it('null without the stored parts (a record from before methodology 7, no record): the row keeps the general text', () => {
    const old: StoredScoreBreakdown = { ...storedFor(full) }
    delete old.uptimeParts
    delete old.uptimeInputs
    expect(tip(old)).toBeNull()
    expect(tip(null)).toBeNull()
    expect(tip(undefined)).toBeNull()
  })

  it('style: at most 220 characters, no verdict words, for every case above', () => {
    const texts = [
      storedFor(full), storedFor({ pct24h: 0, pct30d: 0, outageCount30d: 999, longestOutageMs30d: 29 * 24 * HOUR + 23 * HOUR, ongoingOutage: true }),
      storedFor({ pct24h: 100, pct30d: 100, outageCount30d: 0, longestOutageMs30d: 0, ongoingOutage: false }),
      { ...storedFor(full), uptimeInputs: undefined } as unknown as StoredScoreBreakdown,
    ].map(s => tip(s)!)
    for (const text of texts) {
      expect(styleProblems(text)).toEqual([])
      expect(text).not.toMatch(/\b(good|bad|safe|trusted|recommended)\b/i)
    }
  })
})

import { describe, it, expect } from 'vitest'
import {
  breakdownRowScore, breakdownPointsColor, storedBreakdownTotal, contactKindsText, infoTextFor, formatDuration, uptimeTileText,
  readLastInfo, averageReliability, latencyPercentilesText, showTorFor, contactsNotSavedYet, storedKeysetsAsLive, CONTACTS_NOT_SAVED_TEXT, auditSuccessText,
  type StoredScoreBreakdown, type BreakdownPart,
} from '@/utils/mintDetailFacts'
import { pickInputFee } from '@/utils/mintProbeDisplay'
import { COMPARE_UPTIME_LABEL, COMPARE_LATENCY_LABEL, CARD_LATENCY_LABEL } from '@/utils/compareLabels'

const H = 3_600_000

describe('score breakdown from the stored record', () => {
  // mint.lnpay.cz on 2026-10-25: offline, score 60.
  const LNPAY: StoredScoreBreakdown = {
    uptime: { points: 0, max: 40 }, audit: { points: 25, max: 25 }, nuts: { points: 15, max: 15 }, version: { points: 15, max: 15 },
    contact: { points: 5, max: 5 }, newMintCap: { points: 0, cap: 75 }, sum: 60,
  }
  const parts: BreakdownPart[] = ['uptime', 'audit', 'nuts', 'version', 'contact']
  it('offline mint without live contacts, stored contact 5/5: shows 5/5, rows sum to the shown 60', () => {
    expect(breakdownRowScore(LNPAY, 'contact', 0)).toBe(5)
    const rows = parts.map(p => breakdownRowScore(LNPAY, p, 0)!)
    expect(rows.reduce((a, b) => a + b, 0)).toBe(60)
    expect(storedBreakdownTotal(LNPAY)).toBe(LNPAY.sum)
  })
  it('falls back to the live computation only without a stored breakdown', () => {
    expect(breakdownRowScore(null, 'contact', 0)).toBe(0)
    expect(breakdownRowScore(undefined, 'uptime', null)).toBeNull()
  })
  it('new-mint cap correction keeps the total equal to the stored sum', () => {
    const capped: StoredScoreBreakdown = { ...LNPAY, uptime: { points: 40, max: 40 }, newMintCap: { points: -25, cap: 75 }, sum: 75 }
    expect(storedBreakdownTotal(capped)).toBe(75)
  })
  it('methodology 12: the payout-failure cap correction is added too', () => {
    const capped: StoredScoreBreakdown = { ...LNPAY, uptime: { points: 40, max: 40 }, audit: { points: 0, max: 25 }, auditCap: { points: -26, cap: 49 }, newMintCap: { points: 0, cap: 75 }, sum: 49 }
    expect(storedBreakdownTotal(capped)).toBe(49)
  })
  it('colour bands by share of the maximum', () => {
    expect(breakdownPointsColor(5, 5)).toBe('var(--accent)')
    expect(breakdownPointsColor(6, 15)).toBe('var(--amber)')
    expect(breakdownPointsColor(0, 40)).toBe('var(--red)')
    expect(breakdownPointsColor(null, 40)).toBe('var(--text3)')
  })
  it('contact row text from the check kinds, never a value', () => {
    const at = '2026-10-23T04:50:02.785Z'
    expect(contactKindsText([{ kind: 'email', formatValid: true, domainResolves: true, checkedAt: at }, { kind: 'nostr', formatValid: true, domainResolves: null, checkedAt: at }])).toBe('Email + Nostr')
    expect(contactKindsText([])).toBeNull()
  })
  it('contact row text lists only kinds in a recognised format, the ones the score counts (methodology 9)', () => {
    const at = '2026-10-23T04:50:02.785Z'
    expect(contactKindsText([{ kind: 'email', formatValid: true, domainResolves: true, checkedAt: at }, { kind: 'nostr', formatValid: false, domainResolves: null, checkedAt: at }])).toBe('Email')
    expect(contactKindsText([{ kind: 'nostr', formatValid: false, domainResolves: null, checkedAt: at }])).toBeNull()
  })
})

describe('last known MOTD / description', () => {
  const last = { motd: 'Maintenance tonight', description: 'A test mint', seenAt: '2026-10-23T19:15:01.246Z' }
  it('live info wins and has no "last seen"', () => {
    expect(infoTextFor({ motd: 'live', description: 'd' }, last)).toEqual({ motd: 'live', description: 'd', lastSeenAt: null })
    expect(infoTextFor({}, last)).toEqual({ lastSeenAt: null })
  })
  it('without live info: the last confirmed values with their time', () => {
    expect(infoTextFor(null, last)).toEqual({ motd: 'Maintenance tonight', description: 'A test mint', lastSeenAt: last.seenAt })
    expect(infoTextFor(undefined, { motd: null, description: null, seenAt: last.seenAt })).toEqual({ lastSeenAt: null })
    expect(infoTextFor(null, undefined)).toEqual({ lastSeenAt: null })
  })
  it('reads the probe field defensively', () => {
    expect(readLastInfo(null)).toBeUndefined()
    expect(readLastInfo('x')).toBeUndefined()
    expect(readLastInfo({ motd: 5, description: '', seenAt: 'x' })).toEqual({ motd: null, description: null, seenAt: 'x' })
  })
})

describe('History summary', () => {
  it('average reliability of 7d segments [80, 90, null] is 85, not the current score', () => {
    expect(averageReliability([{ reliabilityScore: 80 }, { reliabilityScore: 90 }, { reliabilityScore: null }])).toBe(85)
  })
  it('rounds; none: null (shown as "—")', () => {
    expect(averageReliability([{ reliabilityScore: 80 }, { reliabilityScore: 81 }])).toBe(81)
    expect(averageReliability([{ reliabilityScore: null }])).toBeNull()
    expect(averageReliability(undefined)).toBeNull()
  })
  it('median / p95 tooltip text, with the selected period', () => {
    expect(latencyPercentilesText(206, 250, '7d')).toBe('Median 206 ms · p95 250 ms over the last 7 days')
    expect(latencyPercentilesText(206, 250, '24h')).toBe('Median 206 ms · p95 250 ms over the last 24 hours')
    expect(latencyPercentilesText(206, 250, '90d')).toBe('Median 206 ms · p95 250 ms over the last 90 days')
    expect(latencyPercentilesText(120, 480.4)).toBe('Median 120 ms · p95 480 ms')
    expect(latencyPercentilesText(120, null)).toBe('Median 120 ms · p95 —')
    expect(latencyPercentilesText(null, undefined)).toBeNull()
  })
})



describe('small offline fallbacks', () => {
  it('Tor: also from the stored hasOnion', () => {
    expect(showTorFor(false, false, true)).toBe(true)
    expect(showTorFor(false, false, null)).toBe(false)
    expect(showTorFor(false, true, false)).toBe(true)
    expect(showTorFor(true, false, undefined)).toBe(true)
  })
  it('"Contacts not saved yet" only with checks and no contact value', () => {
    const c = [{ kind: 'email', formatValid: true, domainResolves: true, checkedAt: '2026-10-23T04:50:02.785Z' }]
    expect(contactsNotSavedYet(c, 0)).toBe(true)
    expect(contactsNotSavedYet(c, 1)).toBe(false)
    expect(contactsNotSavedYet([], 0)).toBe(false)
    expect(contactsNotSavedYet(undefined, 0)).toBe(false)
    expect(CONTACTS_NOT_SAVED_TEXT).toBe('Contacts not saved yet; stored from the next successful check')
  })
  it('Compare input fee from the stored keysets (lnpay: active 200 ppk)', () => {
    const lnpay = [
      { id: '004558e8362903b1', unit: 'sat', active: false, inputFeePpk: 100 },
      { id: '00534ab3e6b75ca1', unit: 'sat', active: false, inputFeePpk: 0 },
      { id: '01cbb9af', unit: 'sat', active: true, inputFeePpk: 200 },
    ]
    expect(pickInputFee(storedKeysetsAsLive(lnpay))).toMatchObject({ label: '200 ppk', unit: 'sat' })
    expect(storedKeysetsAsLive([{ id: 'a', unit: 'sat', active: true, inputFeePpk: null }])).toEqual([{ id: 'a', unit: 'sat', active: true }])
    expect(storedKeysetsAsLive([])).toBeNull()
    expect(storedKeysetsAsLive(undefined)).toBeNull()
  })
})

describe('honest single-sample labels', () => {
  it('Compare uptime row is the 24h figure; latency is the 24 h median', () => {
    // Compare redesign 2026-11-28: the windows and the source are named in words.
    expect(COMPARE_UPTIME_LABEL).toBe('Uptime 24 h')
    expect(COMPARE_LATENCY_LABEL).toBe('From Nuremberg, median of 24 h')
    expect(CARD_LATENCY_LABEL).toBe('Latency (median 24 h)')
  })
})

describe('Audit row value: the same "x / y" as Compare\'s "No mint fault (7d)"', () => {
  // mint.lnpay.cz on 2026-10-25: offline, stored cashu.info 7-day figures auditCzTotal 13, auditCzBlamed 0, stored audit 25/25.
  const LNPAY_STORED: StoredScoreBreakdown = {
    uptime: { points: 0, max: 40 }, audit: { points: 25, max: 25 }, nuts: { points: 15, max: 15 },
    version: { points: 15, max: 15 }, contact: { points: 5, max: 5 }, newMintCap: { points: 0, cap: 75 }, sum: 60,
  }
  it('lnpay-like offline mint: 13 / 13 next to 25/25, not the attributed failures "0 / 13"', () => {
    expect(auditSuccessText(0, 13)).toBe('13 / 13')
    expect(auditSuccessText(0, 13)).not.toBe('0 / 13')
    // the live audit score (null while offline) does not change the stored points
    expect(breakdownRowScore(LNPAY_STORED, 'audit', null)).toBe(25)
  })
  it('subtracts only the failures attributed to the mint, clamped to the total', () => {
    expect(auditSuccessText(2, 100)).toBe('98 / 100')
    expect(auditSuccessText(null, 10)).toBe('10 / 10')
    expect(auditSuccessText(20, 13)).toBe('0 / 13')
  })
  it('no stored total: null (the row shows neutral, Compare n/a), never a made-up 0', () => {
    expect(auditSuccessText(0, null)).toBeNull()
    expect(auditSuccessText(undefined, undefined)).toBeNull()
  })
})

// formatDuration (the longest-outage note moved to outageFigureNote, historyTimeline.test.ts, 2026-11-19 redesign).
describe('durations', () => {
  it('formatDuration: seconds, minutes, hours and days', () => {
    expect([30_000, 45 * 60_000, 3 * H + 20 * 60_000, 6 * H, 162 * H, 48 * H].map(formatDuration)).toEqual(['30s', '45 min', '3h 20m', '6h', '6d 18h', '2d'])
  })
})

describe('uptimeTileText (Uptime 24h tile)', () => {
  const base = { pct: null, onlineChecks: 0, totalChecks: 0, listPct: 97 }
  it('pending: the list value and "loading checks…", never "0 / 0 checks"', () => {
    expect(uptimeTileText({ ...base, state: 'pending' })).toEqual({ pct: 97, value: '97%', sub: 'loading checks…' })
    expect(uptimeTileText({ ...base, state: 'pending', listPct: null })).toEqual({ pct: null, value: '—', sub: 'loading checks…' })
  })
  it('error: the list value and a note, not a check count', () => {
    expect(uptimeTileText({ ...base, state: 'error' })).toEqual({ pct: 97, value: '97%', sub: 'checks not loaded' })
  })
  it('ready: the counts of the answer', () => {
    expect(uptimeTileText({ ...base, state: 'ready', pct: 100, onlineChecks: 288, totalChecks: 288 })).toEqual({ pct: 100, value: '100%', sub: '288 / 288 checks' })
    expect(uptimeTileText({ ...base, state: 'ready', pct: 100, onlineChecks: 1, totalChecks: 1 }).sub).toBe('1 check')
    expect(uptimeTileText({ ...base, state: 'ready' })).toEqual({ pct: null, value: '—', sub: 'no checks yet' })
  })
})

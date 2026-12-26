import { describe, it, expect } from 'vitest'
import {
  mintAgeBadge,
  reliabilityScoreColor,
  reliabilityScoreInfo,
  reliabilityColor,
  latencyColor, LATENCY_SLOW_MS, LATENCY_VERY_SLOW_MS,
  formatTimeAgo,
  formatAuditSuccessRatio,
  auditReliabilityColor,
  normalizeMintUrl,
  displayName,
  shouldShowHostLine,
  computeDuplicateMintNames,
  mintFaviconInitials,
  isNewMint,
  firstSeenLabel,
  cardReliabilityLabel,
  cardLatencyLabel,
  cardLightningLabel,
  resolveMintDetailUrl,
  statusDotColor,
  cardFailedPayouts,
} from '../utils/mintFormatting'

const M = (method: string, unit = 'sat') => ({ method, unit, min_amount: 0, max_amount: 1000 })

// Inject a fixed `now` so tests are deterministic regardless of when they run.
const NOW = Date.parse('2026-06-30T12:00:00.000Z')
const daysAgo = (d: number) => new Date(NOW - d * 24 * 60 * 60 * 1000).toISOString()
// 30.44 days per month (as used in the implementation)
const monthsAgo = (m: number) => new Date(NOW - m * 30.44 * 24 * 60 * 60 * 1000).toISOString()

// ── mintAgeBadge ───────────────────────────────────────────────
// NOTE: thresholds are in months (< 1 / < 6 / < 12 / ≥ 12),
// not days as in some external docs.
describe('mintAgeBadge', () => {
  it('returns null for null discoveredAt', () => {
    expect(mintAgeBadge(null, NOW)).toBeNull()
  })

  it('returns null for undefined discoveredAt', () => {
    expect(mintAgeBadge(undefined, NOW)).toBeNull()
  })

  describe('Fresh — discovered < 1 month ago', () => {
    it('labels a mint discovered today as Fresh', () => {
      expect(mintAgeBadge(daysAgo(0), NOW)?.label).toBe('Fresh')
    })

    it('labels a mint discovered 29 days ago as Fresh', () => {
      expect(mintAgeBadge(daysAgo(29), NOW)?.label).toBe('Fresh')
    })

    it('Fresh has the correct amber colour', () => {
      expect(mintAgeBadge(daysAgo(1), NOW)?.color).toBe('var(--amber)')
    })
  })

  describe('Established — 1 month ≤ age < 6 months', () => {
    it('labels a mint discovered 1 month + 1 day ago as Established', () => {
      // Just past the 1-month boundary
      expect(mintAgeBadge(daysAgo(32), NOW)?.label).toBe('Established')
    })

    it('labels a mint 3 months old as Established', () => {
      expect(mintAgeBadge(monthsAgo(3), NOW)?.label).toBe('Established')
    })

    it('labels a mint just under 6 months old as Established', () => {
      // 5 months and ~28 days → still < 6 months
      expect(mintAgeBadge(monthsAgo(5.9), NOW)?.label).toBe('Established')
    })

    it('Established has the correct green colour', () => {
      expect(mintAgeBadge(monthsAgo(3), NOW)?.color).toBe('var(--accent)')
    })
  })

  describe('Veteran — 6 months ≤ age < 12 months', () => {
    it('labels a mint 6 months + 1 day old as Veteran', () => {
      expect(mintAgeBadge(daysAgo(6 * 31), NOW)?.label).toBe('Veteran')
    })

    it('labels a mint 9 months old as Veteran', () => {
      expect(mintAgeBadge(monthsAgo(9), NOW)?.label).toBe('Veteran')
    })

    it('labels a mint just under 12 months old as Veteran', () => {
      expect(mintAgeBadge(monthsAgo(11.9), NOW)?.label).toBe('Veteran')
    })

    it('Veteran has the correct orange colour', () => {
      expect(mintAgeBadge(monthsAgo(9), NOW)?.color).toBe('var(--amber)')
    })
  })

  describe('OG — age ≥ 12 months', () => {
    it('labels a mint exactly 12 months old as OG', () => {
      expect(mintAgeBadge(monthsAgo(12), NOW)?.label).toBe('OG')
    })

    it('labels a mint 2 years old as OG', () => {
      expect(mintAgeBadge(monthsAgo(24), NOW)?.label).toBe('OG')
    })

    it('OG has the correct purple colour', () => {
      expect(mintAgeBadge(monthsAgo(24), NOW)?.color).toBe('#a78bfa')
    })
  })

  it('uses Date.now() when `now` is omitted (smoke test — just must not throw)', () => {
    expect(() => mintAgeBadge(daysAgo(10))).not.toThrow()
  })
})

// ── displayName ────────────────────────────────────────────────
describe('displayName', () => {
  const host = 'https://mint.example.com'

  it('returns a real name unchanged', () => {
    expect(displayName({ name: 'Minibits', url: host })).toBe('Minibits')
  })

  it('trims surrounding whitespace', () => {
    expect(displayName({ name: '  Minibits  ', url: host })).toBe('Minibits')
  })

  it('falls back to the hostname for an empty / missing / whitespace name', () => {
    expect(displayName({ name: '', url: host })).toBe('mint.example.com')
    expect(displayName({ name: null, url: host })).toBe('mint.example.com')
    expect(displayName({ name: undefined, url: host })).toBe('mint.example.com')
    expect(displayName({ name: '   ', url: host })).toBe('mint.example.com')
  })

  it('falls back to the hostname for a generic denylisted name (case-insensitive)', () => {
    for (const n of ['cashu', 'Cashu', 'CASHU', 'cashu mint', 'Cashu Mint', 'mint', 'MINT']) {
      expect(displayName({ name: n, url: host })).toBe('mint.example.com')
    }
  })

  it('does NOT treat "Cashu test mint" as generic (real known test mint)', () => {
    expect(displayName({ name: 'Cashu test mint', url: host })).toBe('Cashu test mint')
  })

  it('strips a single pair of wrapping double or single quotes', () => {
    expect(displayName({ name: '"Minibits"', url: host })).toBe('Minibits')
    expect(displayName({ name: "'Minibits'", url: host })).toBe('Minibits')
  })

  it('applies the denylist after stripping quotes', () => {
    expect(displayName({ name: '"cashu"', url: host })).toBe('mint.example.com')
  })

  it('leaves an unparsable URL as the fallback string', () => {
    expect(displayName({ name: '', url: 'not-a-url' })).toBe('not-a-url')
  })

  it('falls back to the full hostname when the name is a parent-domain suffix of the host AND a real sibling collision exists', () => {
    // Two sibling mints whose /v1/info name is the shared parent domain must
    // not both title as "aleafnd.org". The guard only fires when told (via
    // duplicateNames) that a real sibling shares that name — see
    // computeDuplicateMintNames() below.
    const duplicateNames = new Set(['aleafnd.org'])
    expect(displayName({ name: 'aleafnd.org', url: 'https://bitcoin.aleafnd.org/cashu' }, duplicateNames))
      .toBe('bitcoin.aleafnd.org')
    expect(displayName({ name: 'aleafnd.org', url: 'https://btc.aleafnd.org/cashu' }, duplicateNames))
      .toBe('btc.aleafnd.org')
  })

  it('two hosts sharing a parent label get distinct titles (with duplicateNames provided)', () => {
    const duplicateNames = new Set(['aleafnd.org'])
    const a = displayName({ name: 'aleafnd.org', url: 'https://bitcoin.aleafnd.org/cashu' }, duplicateNames)
    const b = displayName({ name: 'aleafnd.org', url: 'https://btc.aleafnd.org/cashu' }, duplicateNames)
    expect(a).not.toBe(b)
  })

  it('keeps the real name (no fallback) when the name is a parent-domain suffix but NO sibling collision exists', () => {
    // Regression case: name="cashu.chat" for host="mint.cashu.chat" is the
    // ONLY cashu.chat mint tracked — there's no other mint to collide with,
    // so unlike the aleafnd.org case above, the real name should be kept.
    expect(displayName({ name: 'cashu.chat', url: 'https://mint.cashu.chat' })).toBe('cashu.chat')
    expect(displayName({ name: 'cashu.chat', url: 'https://mint.cashu.chat' }, new Set())).toBe('cashu.chat')
  })

  it('keeps a name that merely shares a substring (not a label boundary) with the host', () => {
    // "leafnd.org" is a substring but not a dot-delimited suffix → name kept.
    expect(displayName({ name: 'Leafy', url: 'https://bitcoin.aleafnd.org' })).toBe('Leafy')
  })

  it('returns the hostname (not a crash) when name equals the hostname exactly', () => {
    expect(displayName({ name: 'mint.example.com', url: host })).toBe('mint.example.com')
  })
})

// ── shouldShowHostLine ────────────────────────────────────────
describe('shouldShowHostLine', () => {
  const host = 'https://mint.example.com'

  it('shows the host line for a normal distinct name (e.g. Minibits)', () => {
    expect(shouldShowHostLine({ name: 'Minibits', url: host })).toBe(true)
  })

  it('shows the host line when name equals the hostname exactly (cashu.cz case)', () => {
    // This is the real bug report: name="cashu.cz", url="https://cashu.cz" — an
    // exact match is the mint's genuine name, not a suffix-collision fallback,
    // so the URL line must still render.
    expect(shouldShowHostLine({ name: 'cashu.cz', url: 'https://cashu.cz' })).toBe(true)
    expect(displayName({ name: 'cashu.cz', url: 'https://cashu.cz' })).toBe('cashu.cz')
  })

  it('hides the host line for a genuine parent-domain sibling collision (duplicateNames provided)', () => {
    const duplicateNames = new Set(['aleafnd.org'])
    expect(shouldShowHostLine({ name: 'aleafnd.org', url: 'https://bitcoin.aleafnd.org/cashu' }, duplicateNames)).toBe(false)
    expect(shouldShowHostLine({ name: 'aleafnd.org', url: 'https://btc.aleafnd.org/cashu' }, duplicateNames)).toBe(false)
  })

  it('shows the host line for a parent-domain suffix name with NO sibling collision (cashu.chat case)', () => {
    // The real follow-up bug report: mint.cashu.chat is the only cashu.chat
    // mint tracked, so the suffix guard must not hide its host line.
    expect(shouldShowHostLine({ name: 'cashu.chat', url: 'https://mint.cashu.chat' })).toBe(true)
  })

  it('hides the host line for an empty/denylisted name (falls back to hostname)', () => {
    expect(shouldShowHostLine({ name: '', url: host })).toBe(false)
    expect(shouldShowHostLine({ name: 'cashu', url: host })).toBe(false)
  })
})

// ── computeDuplicateMintNames ───────────────────────────────────
describe('computeDuplicateMintNames', () => {
  it('flags a name that appears on 2+ mints', () => {
    const dup = computeDuplicateMintNames([
      { name: 'aleafnd.org' },
      { name: 'aleafnd.org' },
      { name: 'Minibits' },
    ])
    expect(dup.has('aleafnd.org')).toBe(true)
    expect(dup.has('minibits')).toBe(false)
  })

  it('does not flag a name that appears only once (the cashu.chat case)', () => {
    const dup = computeDuplicateMintNames([
      { name: 'cashu.chat' },
      { name: 'Minibits' },
    ])
    expect(dup.has('cashu.chat')).toBe(false)
  })

  it('is case-insensitive and applies the same quote-strip/trim cleanup as displayName', () => {
    const dup = computeDuplicateMintNames([
      { name: '  "Aleafnd.org"  ' },
      { name: 'aleafnd.org' },
    ])
    expect(dup.has('aleafnd.org')).toBe(true)
  })

  it('ignores empty/missing names', () => {
    const dup = computeDuplicateMintNames([{ name: '' }, { name: null }, { name: undefined }])
    expect(dup.size).toBe(0)
  })

  it('feeds directly into displayName()/shouldShowHostLine() end to end', () => {
    const mints = [
      { name: 'aleafnd.org', url: 'https://bitcoin.aleafnd.org/cashu' },
      { name: 'aleafnd.org', url: 'https://btc.aleafnd.org/cashu' },
      { name: 'cashu.chat', url: 'https://mint.cashu.chat' },
    ]
    const dup = computeDuplicateMintNames(mints)
    expect(displayName(mints[0]!, dup)).toBe('bitcoin.aleafnd.org')
    expect(displayName(mints[1]!, dup)).toBe('btc.aleafnd.org')
    expect(shouldShowHostLine(mints[0]!, dup)).toBe(false)
    expect(displayName(mints[2]!, dup)).toBe('cashu.chat')
    expect(shouldShowHostLine(mints[2]!, dup)).toBe(true)
  })
})

// ── mintFaviconInitials ───────────────────────────────────────
describe('mintFaviconInitials', () => {
  it('takes the first two characters of the hostname, uppercased', () => {
    expect(mintFaviconInitials('https://minibits.cash')).toBe('MI')
    expect(mintFaviconInitials('https://mint.agorist.space')).toBe('AG')
  })

  it('strips a leading mint., digits allowed', () => {
    expect(mintFaviconInitials('https://mint.21linz.at')).toBe('21')
  })

  it('strips a leading www.', () => {
    expect(mintFaviconInitials('https://www.coinos.io')).toBe('CO')
  })

  it('strips both www. and mint. when stacked', () => {
    expect(mintFaviconInitials('https://www.mint.example.com')).toBe('EX')
  })

  it('takes the initials from a usable name (G-B, 2026-11-27)', () => {
    expect(mintFaviconInitials('https://cashu.boats', 'Kinda Reckless Mint')).toBe('KR')
    expect(mintFaviconInitials('https://mint.westernbtc.com', 'WesternBTC Cashu mint')).toBe('WB')
    expect(mintFaviconInitials('https://mint.fredix.xyz', 'Mint fredix')).toBe('FR')
    expect(mintFaviconInitials('https://mint.agorist.space', '"Agorist Cashu Mint"')).toBe('AG')
  })

  it('falls back to the host for no name, a host-like name or only generic words', () => {
    expect(mintFaviconInitials('https://mint.sortug.com', null)).toBe('SO')
    expect(mintFaviconInitials('https://cashu.cz', 'cashu.cz')).toBe('CA')
    expect(mintFaviconInitials('https://mint.gitvid.net', 'Cashu mint')).toBe('GI')
  })

  it('handles numeric hosts', () => {
    expect(mintFaviconInitials('https://8333.space:3338')).toBe('83')
    expect(mintFaviconInitials('https://8333.space')).toBe('83')
  })

  it('does not return the same value for two different mints', () => {
    expect(mintFaviconInitials('https://minibits.cash'))
      .not.toBe(mintFaviconInitials('https://coinos.io'))
  })
})

// ── isNewMint (30-day threshold) ──────────────────────────────
describe('isNewMint', () => {
  it('is false for a null / undefined discoveredAt', () => {
    expect(isNewMint(null, NOW)).toBe(false)
    expect(isNewMint(undefined, NOW)).toBe(false)
  })

  it('is true just under 30 days', () => {
    expect(isNewMint(daysAgo(29), NOW)).toBe(true)
    expect(isNewMint(daysAgo(0), NOW)).toBe(true)
  })

  it('is false at or past the 30-day boundary', () => {
    expect(isNewMint(daysAgo(30), NOW)).toBe(false)
    expect(isNewMint(daysAgo(31), NOW)).toBe(false)
    expect(isNewMint(daysAgo(400), NOW)).toBe(false)
  })
})

// ── firstSeenLabel ────────────────────────────────────────────
describe('firstSeenLabel', () => {
  it('formats as "First seen by MintRadar in <Month YYYY>" after the tracking start month', () => {
    expect(firstSeenLabel('2026-07-01T00:00:00.000Z')).toBe('First seen by MintRadar in July 2026')
    expect(firstSeenLabel('2027-01-02T00:00:00.000Z')).toBe('First seen by MintRadar in January 2027')
  })

  it('shows no line for the start month and earlier (review 2026-12-19, X3)', () => {
    expect(firstSeenLabel('2026-06-18T09:00:00.000Z')).toBeNull()
    expect(firstSeenLabel('2026-06-30T23:59:59.000Z')).toBeNull()
    expect(firstSeenLabel('2025-01-02T00:00:00.000Z')).toBeNull()
  })

  it('returns null for a missing / unparsable value', () => {
    expect(firstSeenLabel(null)).toBeNull()
    expect(firstSeenLabel(undefined)).toBeNull()
    expect(firstSeenLabel('nonsense')).toBeNull()
  })
})

// ── cardReliabilityLabel ───────────────────────────────────────────
describe('cardReliabilityLabel', () => {
  it('is "Reliability <n>" for a number, never a bare percentage', () => {
    expect(cardReliabilityLabel(68)).toBe('Reliability 68')
    expect(cardReliabilityLabel(0)).toBe('Reliability 0')
    expect(cardReliabilityLabel(100)).toBe('Reliability 100')
  })

  it('is "Reliability n/a" for null / undefined', () => {
    expect(cardReliabilityLabel(null)).toBe('Reliability n/a')
    expect(cardReliabilityLabel(undefined)).toBe('Reliability n/a')
  })
})

// ── cardLatencyLabel (sampled / timeout / n/a — never blank) ──
describe('cardLatencyLabel', () => {
  it('renders "<n> ms" when a sample exists', () => {
    expect(cardLatencyLabel({ latencyMs: 123 })).toBe('123 ms')
    expect(cardLatencyLabel({ latencyMs: 0 })).toBe('0 ms')
  })

  it('renders "timeout" when the probe timed out and there is no sample', () => {
    expect(cardLatencyLabel({ latencyMs: null, lastError: 'Connection timeout' })).toBe('timeout')
  })

  it('renders "n/a" when there is no sample yet', () => {
    expect(cardLatencyLabel({ latencyMs: null })).toBe('n/a')
    expect(cardLatencyLabel({ latencyMs: null, lastError: 'HTTP 500' })).toBe('n/a')
    expect(cardLatencyLabel({})).toBe('n/a')
  })

  it('prefers a real sample even if an error is also present', () => {
    expect(cardLatencyLabel({ latencyMs: 88, lastError: 'Connection timeout' })).toBe('88 ms')
  })
})

// ── cardLightningLabel (optional MintCard Lightning chip) ─────
describe('cardLightningLabel', () => {
  it('a side the mint switched off offers no Lightning (Voltz: deposits off, D4 2026-12-22)', () => {
    const both = { mintMethods: [M('bolt11')], meltMethods: [M('bolt11')] }
    expect(cardLightningLabel({ ...both, nutsLimits: { '4': { disabled: true }, '5': { disabled: false } } })).toBe('LN out')
    expect(cardLightningLabel({ ...both, nutsLimits: { '5': { disabled: true } } })).toBe('LN in')
    expect(cardLightningLabel({ ...both, nutsLimits: { '4': { disabled: true }, '5': { disabled: true } } })).toBeNull()
    expect(cardLightningLabel({ ...both, nutsLimits: null })).toBe('LN')
  })

  it('is "LN" when bolt11 is on both mint and melt', () => {
    expect(cardLightningLabel({ mintMethods: [M('bolt11')], meltMethods: [M('bolt11')] })).toBe('LN')
  })

  it('counts bolt12 as Lightning', () => {
    expect(cardLightningLabel({ mintMethods: [M('bolt12')], meltMethods: [M('bolt12')] })).toBe('LN')
  })

  it('is case-insensitive on the method name', () => {
    expect(cardLightningLabel({ mintMethods: [M('BOLT11')], meltMethods: [M('Bolt11')] })).toBe('LN')
  })

  it('is "LN in" when Lightning is on mint only', () => {
    expect(cardLightningLabel({ mintMethods: [M('bolt11')], meltMethods: [M('onchain')] })).toBe('LN in')
    expect(cardLightningLabel({ mintMethods: [M('bolt11')], meltMethods: null })).toBe('LN in')
  })

  it('is "LN out" when Lightning is on melt only', () => {
    expect(cardLightningLabel({ mintMethods: [M('onchain')], meltMethods: [M('bolt11')] })).toBe('LN out')
    expect(cardLightningLabel({ mintMethods: null, meltMethods: [M('bolt11')] })).toBe('LN out')
  })

  it('is null for empty method arrays', () => {
    expect(cardLightningLabel({ mintMethods: [], meltMethods: [] })).toBeNull()
  })

  it('is null when both sides are null / undefined', () => {
    expect(cardLightningLabel({ mintMethods: null, meltMethods: null })).toBeNull()
    expect(cardLightningLabel({})).toBeNull()
  })

  it('is null for onchain-only (not Lightning)', () => {
    expect(cardLightningLabel({ mintMethods: [M('onchain')], meltMethods: [M('onchain')] })).toBeNull()
  })

  it('is null for other non-Lightning methods (venmo / paypal)', () => {
    expect(cardLightningLabel({ mintMethods: [M('venmo')], meltMethods: [M('paypal')] })).toBeNull()
  })

  it('still returns "LN" for a mixed bolt11 + onchain method set', () => {
    expect(cardLightningLabel({
      mintMethods: [M('bolt11'), M('onchain')],
      meltMethods: [M('onchain'), M('bolt11')],
    })).toBe('LN')
  })
})

// ── reliabilityScoreColor (MintDetail raw colour) ────────────────────
// Thresholds: ≥ 75 → green, ≥ 50 → orange, < 50 → red
describe('reliabilityScoreColor', () => {
  it('returns green for score 75', () => {
    expect(reliabilityScoreColor(75)).toBe('var(--accent)')
  })

  it('returns green for score 100', () => {
    expect(reliabilityScoreColor(100)).toBe('var(--accent)')
  })

  it('returns orange for score 74 (just below green)', () => {
    expect(reliabilityScoreColor(74)).toBe('var(--amber)')
  })

  it('returns orange for score 50', () => {
    expect(reliabilityScoreColor(50)).toBe('var(--amber)')
  })

  it('returns red for score 49 (just below orange)', () => {
    expect(reliabilityScoreColor(49)).toBe('var(--red)')
  })

  it('returns red for score 0', () => {
    expect(reliabilityScoreColor(0)).toBe('var(--red)')
  })
})

// ── reliabilityScoreInfo (MintDetail badge) ─────────────────────────
// Thresholds: ≥ 80 (SCORE_BAND_HIGH, was 70 until 2026-12-15) → High Reliability, ≥ 40 → Moderate Reliability, < 40 → Low Reliability
describe('reliabilityScoreInfo', () => {
  it('returns High Reliability for score 80', () => {
    expect(reliabilityScoreInfo(80).label).toBe('High Reliability')
  })

  it('returns High Reliability for score 100', () => {
    expect(reliabilityScoreInfo(100).label).toBe('High Reliability')
  })

  it('returns Moderate Reliability for score 79 (just below High Reliability) and 70 (High until 2026-12-15, review F2)', () => {
    expect(reliabilityScoreInfo(79).label).toBe('Moderate Reliability')
    expect(reliabilityScoreInfo(70).label).toBe('Moderate Reliability')
  })

  it('returns Moderate Reliability for score 40', () => {
    expect(reliabilityScoreInfo(40).label).toBe('Moderate Reliability')
  })

  it('returns Low Reliability for score 39 (just below Moderate Reliability)', () => {
    expect(reliabilityScoreInfo(39).label).toBe('Low Reliability')
  })

  it('returns Low Reliability for score 0', () => {
    expect(reliabilityScoreInfo(0).label).toBe('Low Reliability')
  })

  it('High Reliability badge has a green color', () => {
    expect(reliabilityScoreInfo(90).color).toBe('var(--accent)')
  })

  it('badge bg/border use the matching soft tokens', () => {
    expect(reliabilityScoreInfo(90)).toMatchObject({ bg: 'var(--green-soft)', border: 'var(--green-soft-strong)' })
    expect(reliabilityScoreInfo(50)).toMatchObject({ color: 'var(--amber)', bg: 'var(--amber-soft)', border: 'var(--amber-soft-strong)' })
    expect(reliabilityScoreInfo(20)).toMatchObject({ bg: 'var(--red-soft)', border: 'var(--red-soft-strong)' })
  })

  it('Low Reliability badge has a red color', () => {
    expect(reliabilityScoreInfo(20).color).toBe('color-mix(in srgb, var(--red) 75%, var(--text))')
  })
})

// ── reliabilityColor (Dashboard list view) ──────────────────────────
// Same thresholds as reliabilityScoreInfo (≥ 80 / ≥ 40 / else)
describe('reliabilityColor', () => {
  it('returns green for score ≥ 80', () => {
    expect(reliabilityColor(80)).toBe('var(--accent)')
    expect(reliabilityColor(100)).toBe('var(--accent)')
  })

  it('returns orange for 40 ≤ score < 80', () => {
    expect(reliabilityColor(79)).toBe('var(--amber)')
    expect(reliabilityColor(70)).toBe('var(--amber)')
    expect(reliabilityColor(40)).toBe('var(--amber)')
  })

  it('returns red for score < 40', () => {
    expect(reliabilityColor(39)).toBe('var(--red)')
    expect(reliabilityColor(0)).toBe('var(--red)')
  })
})

// ── latencyColor ───────────────────────────────────────────────
// Coloured only when slow: plain under 2 s (the network median is about half a second), warning under 5 s, error above.
describe('latencyColor', () => {
  it('no sample (null, undefined, 0, negative) is muted', () => {
    for (const v of [null, undefined, 0, -1]) expect(latencyColor(v)).toBe('var(--t3)')
  })
  it('under LATENCY_SLOW_MS is plain text, not a tone', () => {
    for (const v of [1, 48, 499, 500, 1999]) expect(latencyColor(v)).toBe('var(--text)')
    expect(LATENCY_SLOW_MS).toBe(2000)
  })
  it('from LATENCY_SLOW_MS the warning tone, from LATENCY_VERY_SLOW_MS the error tone', () => {
    expect(latencyColor(2000)).toBe('var(--med)')
    expect(latencyColor(4999)).toBe('var(--med)')
    expect(latencyColor(5000)).toBe('var(--slow)')
    expect(latencyColor(30000)).toBe('var(--slow)')
    expect(LATENCY_VERY_SLOW_MS).toBe(5000)
  })
})

// ── formatTimeAgo (Audit strip "Last checked") ─────────────────
describe('formatTimeAgo', () => {
  const REF = Date.parse('2026-09-03T12:00:00.000Z')
  const ago = (ms: number) => new Date(REF - ms)

  it('renders an em dash for null', () => {
    expect(formatTimeAgo(null, REF)).toBe('—')
  })

  it('renders seconds under a minute', () => {
    expect(formatTimeAgo(ago(5_000), REF)).toBe('5s ago')
  })

  it('renders minutes under an hour', () => {
    expect(formatTimeAgo(ago(5 * 60_000), REF)).toBe('5 min ago')
  })

  it('renders hours under a day', () => {
    expect(formatTimeAgo(ago(6 * 3_600_000), REF)).toBe('6h ago')
  })

  it('renders days past 24h (typical 6h-cron staleness lands here)', () => {
    expect(formatTimeAgo(ago(2 * 86_400_000), REF)).toBe('2d ago')
  })

  it('floors partial units', () => {
    expect(formatTimeAgo(ago(119 * 60_000), REF)).toBe('1h ago')
  })
})

// ── formatAuditSuccessRatio (Audit strip "Recent success rate") ────────
describe('formatAuditSuccessRatio', () => {
  it('renders an em dash when there is no rolling-window sample', () => {
    expect(formatAuditSuccessRatio(null, null)).toBe('—')
    expect(formatAuditSuccessRatio(undefined, 3)).toBe('—')
  })

  it('renders "<successes> / <total>" (successes = total - errors)', () => {
    expect(formatAuditSuccessRatio(100, 3)).toBe('97 / 100')
  })

  it('treats a null/undefined error count as zero errors (all successes)', () => {
    expect(formatAuditSuccessRatio(100, null)).toBe('100 / 100')
    expect(formatAuditSuccessRatio(100, undefined)).toBe('100 / 100')
  })

  it('still renders a below-threshold sample (adequacy is a separate concern)', () => {
    expect(formatAuditSuccessRatio(2, 0)).toBe('2 / 2')
  })

  it('renders a zero-swap total literally', () => {
    expect(formatAuditSuccessRatio(0, 0)).toBe('0 / 0')
  })

  it('high error rate reads as a low success count, not a big scary number', () => {
    expect(formatAuditSuccessRatio(100, 97)).toBe('3 / 100')
  })
})

// ── normalizeMintUrl (Token Inspector mint matching) ────────────
// Mirrors backend/src/discovery.ts normalizeUrl() — kept in sync manually,
// same as reliabilityScore.ts/auditScore.ts (see backend/src/__tests__/normalizeUrl.test.ts
// for the backend's own equivalent test suite).
describe('normalizeMintUrl', () => {
  it('lowercases the hostname', () => {
    expect(normalizeMintUrl('https://Mint.Example.com')).toBe('https://mint.example.com')
  })

  it('forces https regardless of the input scheme', () => {
    expect(normalizeMintUrl('http://mint.example.com')).toBe('https://mint.example.com')
  })

  it('strips a trailing slash on the root path', () => {
    expect(normalizeMintUrl('https://mint.example.com/')).toBe('https://mint.example.com')
  })

  it('leaves a non-root path untouched', () => {
    expect(normalizeMintUrl('https://mint.example.com/cashu')).toBe('https://mint.example.com/cashu')
  })

  it('falls back to the trimmed raw string for an unparsable URL', () => {
    expect(normalizeMintUrl('  not a url  ')).toBe('not a url')
  })
})

// ── resolveMintDetailUrl (bare-host /mint/:url collision fix) ──
describe('resolveMintDetailUrl', () => {
  const known = [
    { url: 'https://21mint.me', online: true, reliabilityScore: 70 },
    { url: 'https://alpha.mint.example', online: true, reliabilityScore: 92 },
    { url: 'https://bitcoin.aleafnd.org/cashu', online: true, reliabilityScore: 60 },
    { url: 'https://btc.aleafnd.org/cashu', online: true, reliabilityScore: 55 },
  ]

  it('passes an already-canonical tracked URL through untouched', () => {
    expect(resolveMintDetailUrl('https://21mint.me', known)).toEqual({ kind: 'ok', url: 'https://21mint.me' })
  })

  it('redirects a bare host to the tracked https:// URL', () => {
    expect(resolveMintDetailUrl('21mint.me', known)).toEqual({ kind: 'redirect', url: 'https://21mint.me' })
  })

  it('does not invent a trailing slash when canonicalising', () => {
    const res = resolveMintDetailUrl('21mint.me', known)
    expect(res.kind).toBe('redirect')
    if (res.kind === 'redirect') expect(res.url).toBe('https://21mint.me')
  })

  it('redirects a bare host + trailing slash to the slash-less tracked URL', () => {
    expect(resolveMintDetailUrl('21mint.me/', known)).toEqual({ kind: 'redirect', url: 'https://21mint.me' })
  })

  it('keeps two distinct hosts as two distinct pages', () => {
    expect(resolveMintDetailUrl('bitcoin.aleafnd.org', known)).toEqual({ kind: 'redirect', url: 'https://bitcoin.aleafnd.org/cashu' })
    expect(resolveMintDetailUrl('btc.aleafnd.org', known)).toEqual({ kind: 'redirect', url: 'https://btc.aleafnd.org/cashu' })
  })

  it('prefers a probed row over a never-probed NIP-87 stub on the same host', () => {
    const withStub = [
      { url: 'https://ghost.example', online: null, reliabilityScore: null },   // NIP-87-only stub
      { url: 'https://ghost.example/Bitcoin', online: true, reliabilityScore: 68 }, // real tracked mint
    ]
    expect(resolveMintDetailUrl('ghost.example', withStub)).toEqual({ kind: 'redirect', url: 'https://ghost.example/Bitcoin' })
  })

  it('prefers the bare-root https://host row when it is probed', () => {
    const rows = [
      { url: 'https://h.example/Bitcoin', online: true, reliabilityScore: 80 },
      { url: 'https://h.example', online: true, reliabilityScore: 50 },
    ]
    expect(resolveMintDetailUrl('h.example', rows)).toEqual({ kind: 'redirect', url: 'https://h.example' })
  })

  it('returns not-tracked (never a 3% ghost) for an unknown host', () => {
    expect(resolveMintDetailUrl('totally-unknown.example', known)).toEqual({
      kind: 'not-tracked', slug: 'totally-unknown.example', suggestion: null,
    })
  })

  it('offers the closest known host as a suggestion on a near-miss', () => {
    const res = resolveMintDetailUrl('mint.21mint.me', known)
    expect(res).toEqual({ kind: 'not-tracked', slug: 'mint.21mint.me', suggestion: 'https://21mint.me' })
  })
})

describe('auditReliabilityColor minimum sample floor', () => {
  it('Audit tab default floor of 3 (audit.8333.space window) is unchanged', () => {
    expect(auditReliabilityColor(2, 0)).toBe('var(--t3)')
    expect(auditReliabilityColor(3, 0)).toBe('var(--fast)')
    expect(auditReliabilityColor(100, 30)).toBe('var(--slow)')
  })
  it('the Reliability Score row passes the cashu.info floor of 10', () => {
    expect(auditReliabilityColor(9, 0, 10)).toBe('var(--t3)')
    expect(auditReliabilityColor(10, 0, 10)).toBe('var(--fast)')
    expect(auditReliabilityColor(null, 0, 10)).toBe('var(--t3)')
  })
})

// ── statusDotColor ─────────────────────────────────────────────
describe('statusDotColor', () => {
  it('online is green, offline is red, archived and unknown are muted', () => {
    expect(statusDotColor('Online')).toBe('var(--green-bright)')
    expect(statusDotColor('Offline')).toBe('var(--red)')
    expect(statusDotColor('Archived')).toBe('var(--text3)')
    expect(statusDotColor('Unknown')).toBe('var(--text3)')
  })
})

describe('cardFailedPayouts (card pill, 2026-12-14)', () => {
  const NOW = Date.parse('2026-12-14T12:00:00Z')
  const at = (h: number) => new Date(NOW - h * 3_600_000).toISOString()
  it('blamed swaps from fresh data give the pill, clamped to the total', () => {
    expect(cardFailedPayouts({ auditCzBlamed: 2, auditCzTotal: 12, auditCzFetchedAt: at(1) }, NOW)).toEqual({ blamed: 2, total: 12, kind: 'swap' })
    expect(cardFailedPayouts({ auditCzBlamed: 9, auditCzTotal: 3, auditCzFetchedAt: at(1) }, NOW)).toEqual({ blamed: 3, total: 3, kind: 'swap' })
  })
  it('names the side only when every failure was on it; both sides or an unknown split are swaps (D4, 2026-12-22)', () => {
    const kind = (d: number | null, w: number | null) => cardFailedPayouts({ auditCzBlamed: 2, auditCzTotal: 12, auditCzFetchedAt: at(1), auditCzFailedDeposits: d, auditCzFailedWithdrawals: w }, NOW)?.kind
    expect([kind(6, 0), kind(0, 6), kind(1, 6), kind(0, 0), kind(6, null), kind(null, null)]).toEqual(['deposit', 'payout', 'swap', 'swap', 'swap', 'swap'])
  })
  it('no pill without a blamed swap, without data, or with data older than 168 h', () => {
    expect(cardFailedPayouts({ auditCzBlamed: 0, auditCzTotal: 12, auditCzFetchedAt: at(1) }, NOW)).toBeNull()
    expect(cardFailedPayouts({ auditCzBlamed: null, auditCzTotal: null, auditCzFetchedAt: null }, NOW)).toBeNull()
    expect(cardFailedPayouts({ auditCzBlamed: 2, auditCzTotal: 12, auditCzFetchedAt: at(169) }, NOW)).toBeNull()
    expect(cardFailedPayouts({ auditCzBlamed: 2, auditCzTotal: 12, auditCzFetchedAt: null }, NOW)).toBeNull()
  })
})


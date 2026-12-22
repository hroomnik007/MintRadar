// Every number the /methodology page quotes, in ONE structure. The page (pages/Methodology.tsx) renders its
// text from these values and nothing else, and src/__tests__/methodologyPage.test.ts compares each of them
// with the constant or the function it describes (weights, audit bands, neutral value, minimum swaps, freshness,
// cap and its days, the 14-day gate, the version threshold, the cadences). Changing a formula constant without
// updating this file fails that test. A formula change also needs a METHODOLOGY_CHANGES entry and a
// METHODOLOGY_VERSION bump (src/utils/methodology.ts, backend/src/shared/methodology.ts).

export const METHODOLOGY_PAGE = {
  /** Maximum points per component; they add up to 100. */
  weights: { uptime: 40, audit: 25, nuts: 15, version: 15, contact: 5 },

  uptime: {
    windowHours: 24,
    /** Window of the three 30-day parts; a mint tracked for less is measured on the history that exists. */
    windowDays: 30,
    /** Maximum of each of the four parts; they add up to weights.uptime. */
    parts: { last24h: 20, last30d: 10, longestOutage: 6, outageCount: 4 },
    /** 30-day part: uptime at or below this percentage scores 0, each whole percent above it one point. */
    floorPct30d: 90,
    /** An outage is at least this many failed probes in a row. */
    outageMinProbes: 2,
    /** Longest outage of the window: shorter than `belowHours` scores `points`; a day or more scores 0. */
    longestOutageBands: [
      { belowHours: 1, points: 6 },
      { belowHours: 6, points: 4 },
      { belowHours: 24, points: 2 },
    ],
    longestOutagePointsBeyond: 0,
    /** Number of outages in the window: at most `upTo` scores `points`; more than the last limit scores 0. */
    outageCountBands: [
      { upTo: 2, points: 4 },
      { upTo: 5, points: 3 },
      { upTo: 10, points: 2 },
      { upTo: 20, points: 1 },
    ],
    outageCountPointsBeyond: 0,
    /** Only the 24-hour percentage known (no 30-day figures): points = round(percent x this factor). */
    fallbackFactor: 0.4,
  },

  audit: {
    windowDays: 7,
    /** The long window: at most this many days, built from stored 7-day totals that do not overlap. */
    longWindowDays: 28,
    /** The day the long window started to be stored; it reaches its full length this many days later. */
    longWindowSince: '2026-11-13',
    minSwaps: 10,
    maxAgeHours: 168,
    neutral: 12.5,
    /**
     * Error rate = attributed failures / swaps in the window. `below` is the exclusive upper bound of the band
     * (null = no upper bound), `points` what the band scores. The rate exactly on a bound belongs to the next band.
     */
    bands: [
      { label: 'exactly 0 %', below: null as number | null, zero: true, points: 25 },
      { label: 'below 1 %', below: 0.01, zero: false, points: 20 },
      { label: '1 % to below 5 %', below: 0.05, zero: false, points: 15 },
      { label: '5 % to below 15 %', below: 0.15, zero: false, points: 10 },
      { label: '15 % to below 30 %', below: 0.3, zero: false, points: 5 },
      { label: '30 % and above', below: null as number | null, zero: false, points: 0 },
    ],
    /** Methodology 12: more than this share of at least `minSwaps` swaps in the 7-day window (since 15 also the long window) failing on the mint's side
     *  caps the whole score at `failingCapPoints`. */
    failingShare: 0.5,
    failingCapPoints: 39,
    /** Methodology 13: our own daily quote check stands in when cashu.info has no usable data (none, or too old).
     *  `minChecks` quotes in `windowDays` days; `below` = exclusive upper bound of the unanswered share. */
    quoteFallback: {
      maxPoints: 18,
      minChecks: 5,
      windowDays: 7,
      bands: [
        { label: 'all answered', below: null as number | null, zero: true, points: 18 },
        { label: 'below 10 % unanswered', below: 0.1, zero: false, points: 12 },
        { label: '10 % to below 30 %', below: 0.3, zero: false, points: 6 },
        { label: '30 % and above', below: null as number | null, zero: false, points: 0 },
      ],
    },
  },

  nuts: {
    /** The tracked mint-side NUTs: the denominator of the component. */
    tracked: ['4', '5', '7', '8', '9', '10', '11', '12', '14', '15', '17', '19', '20', '29'],
    /** Methodology 10: on a mint whose active keysets are all keysets v3, the NUT-10 leaf that counts for a tracked NUT
     *  (backend/src/shared/nutV3Leaves.ts V3_LEAF_FOR_NUT). */
    v3Leaves: [
      { nut: '11', leaf: '0001', name: 'threshold' },
      { nut: '14', leaf: '0003', name: 'hashlock' },
    ],
  },

  version: {
    /** Minor versions behind the newest stable release from which a mint is "outdated". */
    outdatedFromMinorsBehind: 2,
    /** Points by minor versions behind: index 0 and 1 are both full, 5 or more is 0. */
    pointsByMinorsBehind: [15, 15, 9, 6, 3],
    pointsFiveOrMoreBehind: 0,
    pointsUnknownSoftware: 4,
    pointsUnreadableVersion: 5,
    pointsNoVersion: 0,
    /** A new upstream release counts as "newest" only this many days after it was published. */
    releaseGraceDays: 14,
    /** Without a catalog value: the highest stable version that at least this many distinct mints report exactly. */
    fallbackMinMints: 2,
    families: ['Nutshell', 'cdk / cdk-mintd'],
  },

  contact: {
    /** Channels counted (email, Twitter, Nostr; since methodology 9 only entries in a recognised format); more than this earns nothing extra. */
    maxChannels: 3,
  },

  newMint: { capPoints: 75, capDays: 30 },
  recommendation: { minAgeDays: 14, maxProbeAgeHours: 3, minUptime30dPct: 95 },

  /** Announced maintenance (methodology 11): event kind, minimum notice, maximum length, windows per 30 days, grace period. */
  maintenance: { kind: 38190, minNoticeHours: 1, maxHours: 6, maxPer30Days: 4, graceMinutes: 15, maxAheadDays: 30, syncMinutes: 15 },

  cadence: {
    probeMinutes: 5,
    probeTimeoutSeconds: 10,
    detailMinutes: 30,
    catalogHours: 24,
    snapshotSeconds: 60,
  },
} as const

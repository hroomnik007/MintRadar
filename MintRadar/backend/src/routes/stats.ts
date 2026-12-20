// GET /api/stats, /api/stats/reliability-trend and /api/stats/reliability-movers, with their caches.
import { Router } from 'express'
import { type Request, type Response } from 'express'
import { pool } from '../db.js'
import { isNutOffered } from '../shared/nutSupport.js'
import { MINT_ADVERTISED_NUT_KEYS, isEligibleForRecommendation, hasFreshProbe, hasSteadyUptime } from '../shared/reliabilityScore.js'
import { computeReliabilityMovers, type MintScoreSnapshot } from '../reliabilityMovers.js'
import { isTestMint } from '../testMints.js'
import { publicMintName, publicMintNameOrHost } from '../mintNames.js'
import { cachedBodyOf, sendCachedBody } from '../walletApi.js'
import { createStatsCache, STATS_CACHE_TTL } from '../statsCache.js'
import { timedSnapshot } from '../snapshotTiming.js'
import { IS_DEV } from '../serverConfig.js'
import { peekLatestReport } from '../monthlyReportStore.js'
import { computeConcentration } from '../concentration.js'
import { computeLightningPublic } from '../lightningPublic.js'
import { scoreReasons, type ScoreReason } from '../networkDaily.js'
import { computeWeeklyChanges, WEEK_MS, WEEKLY_CHANGE_TYPES } from '../weeklyChanges.js'
import { createSwrCache } from '../knownMintsCache.js'
import { SCORE_BAND_HIGH, SCORE_BAND_MODERATE } from '../shared/methodology.js'

export const router = Router()

// /api/stats is in RATE_LIMIT_EXEMPT (see below) but, unlike the other exempt endpoints, ran two live pool.query() calls
// on every single request, which let ordinary traffic exhaust the shared `pool` (max: 5). It is now served from a
// stale-while-revalidate snapshot (statsCache.ts, same holder as knownMints above): fresh < 60 s, stale + ONE background
// refresh < 5 min, a 45 s timer and the start-up warm-up keep it from expiring under a running server.
export const stats = createStatsCache(timedSnapshot('stats', () => computeStats()))

// /api/stats/reliability-trend aggregates ~1.3M mint_history rows for 90d (sequential scan, ~1.3s; MIN(checked_at) another
// ~0.3s, EXPLAIN ANALYZE 2026-10-16) and the result only changes once a day, so each period is cached for 10 minutes,
// concurrent misses share one query, and the cache is warmed at startup and refreshed in the background (below).
export const reliabilityTrendCache = new Map<number, { data: object; expiresAt: number }>()
export const reliabilityTrendInFlight = new Map<number, Promise<object>>()
export const RELIABILITY_TREND_CACHE_TTL = 10 * 60_000 // 10 minutes
export const RELIABILITY_TREND_REFRESH_MS = 9 * 60_000 // refresh before the TTL ends, so a visitor never pays for the scan

export const reliabilityMoversCache = new Map<string, { data: object; expiresAt: number }>()
// Longer than KNOWN_MINTS_CACHE_TTL: the underlying snapshots only move once per
// probe cycle (5 min, refreshReliabilityMoversRollup on the probe cron), and a 7d/30d
// delta barely shifts between cycles — no reason to recompute per-minute.
export const RELIABILITY_MOVERS_CACHE_TTL = 10 * 60_000 // 10 minutes

export async function computeStats(): Promise<object> {
  const [mintsResult, latencyResult] = await Promise.all([
    pool.query(`
      SELECT m.url, m.name, m.last_reliability_score, m.nuts_limits, m.discovered_at,
        m.net_asn, m.net_org, m.net_country, m.ln_payee, m.ln_hint_nodes, m.ln_checked_at,
        -- The node's public-graph data (lnNodeInfo.ts) for the node the panel groups by: hint first hop, else payee.
        lnn.in_graph AS ln_in_graph, lnn.alias AS ln_alias, lnn.capacity_sat AS ln_capacity_sat, lnn.channels AS ln_channels,
        lnn.as_number AS ln_as_number, lnn.as_org AS ln_as_org, lnn.country AS ln_country, lnn.as_checked AS ln_as_checked,
        -- 30-day uptime UNROUNDED as stored with the score (scoreBreakdown.uptimeInputs.uptime30dExactPct, the figure
        -- the recommendation gate compares: the whole-percent uptime30dPct would let 94.5 % pass as 95 %). NULL until a
        -- probe has stored it (the first probe cycle after the deploy), so such a mint is not in the top 5 meanwhile.
        CASE WHEN jsonb_typeof(m.score_breakdown->'uptimeInputs'->'uptime30dExactPct') = 'number'
          THEN (m.score_breakdown->'uptimeInputs'->>'uptime30dExactPct')::numeric END AS uptime_30d_pct,
        latest.online AS online, latest.latency_ms, latest.checked_at,
        -- Keysets v3 (NUT-02 id version 02, 2026-12-07): active such keysets in the mint's latest successful keysets check
        -- (the same window the wallet API uses); NULL when its keysets were never checked.
        CASE WHEN m.keysets_checked_at IS NOT NULL THEN (
          SELECT COUNT(*)::int FROM mint_keysets k
           WHERE k.url = m.url AND k.active AND k.keyset_id ~ '^02[0-9a-f]{64}$'
             AND k.last_seen_at >= m.keysets_checked_at - INTERVAL '10 minutes'
        ) END AS keysets_v3_active
      FROM mints m
      LEFT JOIN LATERAL (
        SELECT online, latency_ms, checked_at FROM mint_history
        WHERE url = m.url ORDER BY checked_at DESC, id DESC LIMIT 1
      ) latest ON true
      LEFT JOIN ln_nodes lnn ON lnn.pubkey = COALESCE(m.ln_hint_nodes[1], m.ln_payee)
    `),
    pool.query(`
      SELECT PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY latency_ms)::int AS avg_latency
      FROM mint_history
      WHERE online = true
        AND checked_at > NOW() - INTERVAL '24 hours'
        AND latency_ms IS NOT NULL
        AND latency_ms > 0
        AND latency_ms < 10000
    `),
  ])
  type MintRow = { url: string; name: string | null; last_reliability_score: number | null; nuts_limits: Record<string, unknown> | null; discovered_at: string | Date | null; keysets_v3_active?: number | null; uptime_30d_pct: string | number | null; online: boolean | null; latency_ms: number | null; checked_at: string | Date | null; net_asn?: number | null; net_org?: string | null; net_country?: string | null; ln_payee?: string | null; ln_hint_nodes?: string[] | null; ln_checked_at?: string | Date | null; ln_in_graph?: boolean | null; ln_alias?: string | null; ln_capacity_sat?: string | number | null; ln_channels?: number | null; ln_as_number?: string | number | null; ln_as_org?: string | null; ln_country?: string | null; ln_as_checked?: boolean | null }
  const rows = mintsResult.rows as MintRow[]
  const online = rows.filter(r => r.online === true)
  const offline = rows.filter(r => r.online === false)
  const onlineReliabilityScores = online.map(r => r.last_reliability_score ?? 0)
  const avgReliabilityScore = onlineReliabilityScores.length > 0
    ? Math.round(onlineReliabilityScores.reduce((a, b) => a + b) / onlineReliabilityScores.length)
    : null
  const avgLatency24h = latencyResult.rows[0]?.avg_latency as number | null ?? null
  const low = onlineReliabilityScores.filter(s => s < SCORE_BAND_MODERATE).length
  const moderate = onlineReliabilityScores.filter(s => s >= SCORE_BAND_MODERATE && s < SCORE_BAND_HIGH).length
  const high = onlineReliabilityScores.filter(s => s >= SCORE_BAND_HIGH).length
  // MINT_ADVERTISED_NUT_KEYS, not TRACKED_NUT_KEYS — Stats.tsx's NUT
  // Coverage panel only ever iterates the frontend's TRACKED_NUTS (14) so
  // extra entries here are simply ignored there, but the Network Health
  // Index's "advanced adoption" component also reads this array directly
  // for a few auth/payment-method NUTs (21/22/25) outside the 14.
  // Offered, not only declared: a switched-off NUT-04/05 (`disabled: true`) is not counted as adoption.
  const onlineWithNuts = online.filter(r => r.nuts_limits != null)
  const totalForAdoption = onlineWithNuts.length
  const nutAdoption = MINT_ADVERTISED_NUT_KEYS.map(key => ({
    nut: `NUT-${key.padStart(2, '0')}`,
    count: onlineWithNuts.filter(r => r.nuts_limits && isNutOffered(r.nuts_limits[key])).length,
    percent: totalForAdoption > 0
      ? Math.round(onlineWithNuts.filter(r => r.nuts_limits && isNutOffered(r.nuts_limits[key])).length / totalForAdoption * 100)
      : 0,
  }))
  const top5 = [...rows]
    // Recommended only while online (the newest probe succeeded) AND that probe is recent (hasFreshProbe): the
    // stored score of an offline or long-unprobed mint would otherwise keep it in the "Most Reliable" list.
    .filter(r => r.online === true && hasFreshProbe(r.checked_at))
    .filter(r => r.last_reliability_score != null)
    // Known dev/test-only mints are excluded from this "best of" list —
    // still fully visible/probed elsewhere, just not proactively recommended.
    .filter(r => !isTestMint(r.url as string))
    // Minimum observation window before a mint can be recommended — see
    // isEligibleForRecommendation (2026-09-19 audit run-3 MEDIUM finding).
    // Additive to NEW_MINT_RELIABILITY_CAP (score-side discount); this is the
    // ranking-eligibility side.
    .filter(r => isEligibleForRecommendation(r.discovered_at))
    // A month without long downtime (methodology 7): at least MIN_RECOMMENDATION_UPTIME_30D_PCT of the probes of
    // the last 30 days succeeded. Unknown (no figure stored yet) is not recommended.
    .filter(r => hasSteadyUptime(r.uptime_30d_pct == null ? null : Number(r.uptime_30d_pct)))
    .sort((a, b) => (b.last_reliability_score as number) - (a.last_reliability_score as number))
    .slice(0, 5)
    .map(r => ({ url: r.url, name: publicMintName(r.name, r.url).name, reliabilityScore: r.last_reliability_score as number }))
  // The newest frozen monthly report for the Stats entry (card / row / link), in this payload so it arrives with the
  // panels and the page does not shift when it appears. null when there is none (or the cache is not filled yet).
  // No database read here: the last cache fill (monthlyReportStore.ts peekLatestReport).
  const r = peekLatestReport()
  const latestReport = r ? { month: r.month, frozenAt: r.frozenAt, joined: r.joined, wentQuiet: r.wentQuiet, topSoftware: r.topSoftware } : null
  // Keysets v3 over the online mints whose keysets were checked: how many have at least one active v3 keyset.
  const keysetsChecked = online.filter(r => typeof r.keysets_v3_active === 'number')
  const keysetsV3 = { mints: keysetsChecked.filter(r => (r.keysets_v3_active as number) > 0).length, checkedMints: keysetsChecked.length }
  // "Mints that can fail together" (concentration.ts): hosting network and shared Lightning node of the online mints.
  const concentration = computeConcentration(rows.map(r => ({
    url: r.url,
    name: publicMintNameOrHost(r.name, r.url),
    online: r.online === true,
    isTest: isTestMint(r.url),
    netAsn: r.net_asn ?? null,
    netOrg: r.net_org ?? null,
    netCountry: r.net_country ?? null,
    lnPayee: r.ln_payee ?? null,
    lnHintNodes: r.ln_hint_nodes ?? null,
    lnCheckedAt: r.ln_checked_at ?? null,
    lnAsChecked: r.ln_as_checked !== false,
    lnNode: r.ln_in_graph === undefined || r.ln_in_graph === null ? null : {
      inGraph: r.ln_in_graph,
      alias: r.ln_alias ?? null,
      capacitySat: r.ln_capacity_sat === null || r.ln_capacity_sat === undefined ? null : Number(r.ln_capacity_sat),
      channels: r.ln_channels ?? null,
      // BIGINT comes from pg as a string.
      asNumber: r.ln_as_number === null || r.ln_as_number === undefined ? null : Number(r.ln_as_number),
      asOrg: r.ln_as_org ?? null,
      country: r.ln_country ?? null,
    },
  })), Date.now())
  // S6 (report 2026-12-20): when the newest release of each tracked software came out (versionCatalog.ts cache; GitHub's own
  // published_at). A family without a stored date is left out. A DB hiccup leaves the map empty, never fails the stats.
  const softwareReleases: Record<string, { version: string; releasedAt: string }> = {}
  try {
    const rel = await pool.query<{ software: string; latest_version: string | null; released_at: string | Date | null }>(
      'SELECT software, latest_version, released_at FROM software_versions WHERE latest_version IS NOT NULL AND released_at IS NOT NULL')
    for (const r of rel.rows) softwareReleases[r.software] = { version: r.latest_version as string, releasedAt: new Date(r.released_at as string | Date).toISOString() }
  } catch (err) { console.error('[stats] software release dates unavailable:', err) }
  const data = { totalMints: rows.length, onlineMints: online.length, offlineMints: offline.length, avgReliabilityScore, avgLatency24h, reliabilityDistribution: { low, moderate, high }, nutAdoption, top5ByReliabilityScore: top5, latestReport, keysetsV3, concentration, softwareReleases }
  return data
}

// Per-mint Lightning node (lightningPublic.ts), for the Mint Detail panel, Compare and the Watchlist check. Same holder as
// /api/stats; the query is one indexed join over `mints`, so a cold first request is cheap anyway.
export const lightningPublic = createSwrCache<object>({
  compute: timedSnapshot('lightning', async () => {
    const result = await pool.query(`
      SELECT m.url, m.name, m.ln_payee, m.ln_hint_nodes, m.ln_checked_at,
        lnn.in_graph, lnn.alias, lnn.capacity_sat, lnn.channels, lnn.as_number, lnn.as_org, lnn.country
      FROM mints m
      LEFT JOIN ln_nodes lnn ON lnn.pubkey = COALESCE(m.ln_hint_nodes[1], m.ln_payee)
      WHERE m.ln_payee IS NOT NULL AND m.ln_checked_at IS NOT NULL
    `)
    return computeLightningPublic((result.rows as Array<Record<string, unknown>>).map(r => ({
      url: r['url'] as string,
      name: publicMintNameOrHost(r['name'] as string | null, r['url'] as string),
      isTest: isTestMint(r['url'] as string),
      lnPayee: (r['ln_payee'] as string | null) ?? null,
      lnHintNodes: (r['ln_hint_nodes'] as string[] | null) ?? null,
      lnCheckedAt: (r['ln_checked_at'] as string | Date | null) ?? null,
      lnNode: r['in_graph'] === null || r['in_graph'] === undefined ? null : {
        inGraph: r['in_graph'] as boolean,
        alias: (r['alias'] as string | null) ?? null,
        capacitySat: r['capacity_sat'] === null || r['capacity_sat'] === undefined ? null : Number(r['capacity_sat']),
        channels: (r['channels'] as number | null) ?? null,
        asNumber: r['as_number'] === null || r['as_number'] === undefined ? null : Number(r['as_number']),
        asOrg: (r['as_org'] as string | null) ?? null,
        country: (r['country'] as string | null) ?? null,
      },
    })), Date.now())
  }),
  ttlMs: STATS_CACHE_TTL,
})

// "What changed this week" (weeklyChanges.ts): confirmed structural changes of the last 7 days and the mints first seen.
export const weeklyChanges = createSwrCache<object>({
  compute: timedSnapshot('weekly-changes', async () => {
    const [changes, joined] = await Promise.all([
      pool.query(
        `SELECT c.url, m.name, c.change_type, c.observed_at FROM mint_changes c JOIN mints m ON m.url = c.url
         WHERE c.observed_at >= NOW() - ($1::bigint * INTERVAL '1 millisecond') AND c.change_type = ANY($2::text[])
         ORDER BY c.observed_at DESC LIMIT 500`, [WEEK_MS, [...WEEKLY_CHANGE_TYPES]]),
      pool.query(
        `SELECT url, name, discovered_at FROM mints WHERE discovered_at >= NOW() - ($1::bigint * INTERVAL '1 millisecond')
         ORDER BY discovered_at DESC LIMIT 50`, [WEEK_MS]),
    ])
    return computeWeeklyChanges(
      (changes.rows as Array<Record<string, unknown>>).map(r => ({ url: r['url'] as string, name: publicMintNameOrHost(r['name'] as string | null, r['url'] as string), type: r['change_type'] as string, observedAt: r['observed_at'] as Date })),
      (joined.rows as Array<Record<string, unknown>>).map(r => ({ url: r['url'] as string, name: publicMintNameOrHost(r['name'] as string | null, r['url'] as string), discoveredAt: r['discovered_at'] as Date })),
      Date.now())
  }),
})

// The row of the previous UTC day of network_daily (networkDaily.ts): what the Stats figures are compared with. {day: null}
// until a full day has been recorded.
router.get('/api/stats/yesterday', (_req: Request, res: Response): void => {
  pool.query(
    `SELECT day::text AS day, tracked, online, avg_uptime_24h::float8 AS avg_uptime_24h, failed_check, latency_ms
       FROM network_daily WHERE day = (NOW() AT TIME ZONE 'UTC')::date - 1`)
    .then(r => {
      const row = r.rows[0] as Record<string, unknown> | undefined
      const data = row
        ? { day: row['day'], tracked: row['tracked'], online: row['online'], avgUptime24h: row['avg_uptime_24h'], failedCheck: row['failed_check'], latencyMs: row['latency_ms'] }
        : { day: null }
      sendCachedBody(res, cachedBodyOf(data), 300)
    })
    .catch((err: unknown) => {
      if (IS_DEV) console.error('[/api/stats/yesterday]', err)
      res.status(500).json({ error: 'Internal server error' })
    })
})

router.get('/api/stats/week', (_req: Request, res: Response): void => {
  weeklyChanges.get()
    .then(data => sendCachedBody(res, cachedBodyOf(data), Math.floor(STATS_CACHE_TTL / 1000)))
    .catch((err: unknown) => {
      if (IS_DEV) console.error('[/api/stats/week]', err)
      res.status(500).json({ error: 'Internal server error' })
    })
})

router.get('/api/mints/lightning', (_req: Request, res: Response): void => {
  lightningPublic.get()
    .then(data => sendCachedBody(res, cachedBodyOf(data), Math.floor(STATS_CACHE_TTL / 1000)))
    .catch((err: unknown) => {
      if (IS_DEV) console.error('[/api/mints/lightning]', err)
      res.status(500).json({ error: 'Internal server error' })
    })
})

router.get('/api/stats', (_req: Request, res: Response): void => {
  stats.get()
    .then(data => sendCachedBody(res, cachedBodyOf(data), Math.floor(STATS_CACHE_TTL / 1000)))
    .catch((err: unknown) => {
      if (IS_DEV) console.error('[/api/stats]', err)
      res.status(500).json({ error: 'Internal server error' })
    })
})

export async function computeReliabilityTrend(days: number): Promise<object> {
  const [result, earliestResult] = await Promise.all([
    pool.query(
      `SELECT
         (DATE_TRUNC('day', checked_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')::date AS date,
         ROUND(AVG(reliability_score) FILTER (WHERE reliability_score IS NOT NULL AND online = true))::int AS avg_reliability,
         -- S5 (report 2026-12-20): the share of successful probes that day and the median latency of the successful ones
         -- (probes of 0 ms or 10 s and more are ignored, as in the Stats median latency).
         ROUND(100.0 * AVG(CASE WHEN online THEN 1 ELSE 0 END), 2)::float AS uptime_pct,
         (PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY latency_ms)
            FILTER (WHERE online = true AND latency_ms > 0 AND latency_ms < 10000))::int AS median_latency
       FROM mint_history
       WHERE checked_at > NOW() - INTERVAL '1 day' * $1
       GROUP BY DATE_TRUNC('day', checked_at AT TIME ZONE 'UTC')
       HAVING COUNT(*) FILTER (WHERE reliability_score IS NOT NULL AND online = true) > 0
       ORDER BY 1 ASC`,
      [days]
    ),
    // Network-wide oldest probe, unbounded — used to tell the frontend when
    // the selected window (e.g. 90d) exceeds what's actually been collected.
    pool.query('SELECT MIN(checked_at) AS earliest FROM mint_history'),
  ])
  const earliestRaw = earliestResult.rows[0]?.earliest as Date | null
  const earliestCheckedAt = earliestRaw ? earliestRaw.toISOString() : null
  const daysOfDataAvailable = earliestRaw
    ? Math.min(days, Math.max(0, Math.floor((Date.now() - earliestRaw.getTime()) / 86_400_000)))
    : 0
  return {
    trend: result.rows.map(r => ({
      date: (r.date as Date).toISOString().slice(0, 10),
      avgReliability: r.avg_reliability as number,
      uptimePct: typeof r.uptime_pct === 'number' ? r.uptime_pct : null,
      medianLatencyMs: typeof r.median_latency === 'number' ? r.median_latency : null,
    })),
    periodDays: days,
    earliestCheckedAt,
    daysOfDataAvailable,
  }
}

// One query pair per period at a time: concurrent callers (and the background refresh) share the same promise.
export function loadReliabilityTrend(days: number): Promise<object> {
  const running = reliabilityTrendInFlight.get(days)
  if (running) return running
  const started = computeReliabilityTrend(days)
    .then(data => {
      reliabilityTrendCache.set(days, { data, expiresAt: Date.now() + RELIABILITY_TREND_CACHE_TTL })
      return data
    })
    .finally(() => { reliabilityTrendInFlight.delete(days) })
  reliabilityTrendInFlight.set(days, started)
  return started
}

// Warms both periods; a failure is only logged (the route then computes on demand and answers 500 itself on an error).
export function refreshReliabilityTrendCache(): void {
  for (const days of [30, 90]) {
    loadReliabilityTrend(days).catch((err: unknown) => {
      if (IS_DEV) console.error('[reliability-trend warm-up]', err)
    })
  }
}

router.get('/api/stats/reliability-trend', (req: Request, res: Response): void => {
  const daysParam = parseInt(String(req.query['days'] ?? '30'), 10)
  const days = [30, 90].includes(daysParam) ? daysParam : 30

  const cached = reliabilityTrendCache.get(days)
  if (cached && Date.now() < cached.expiresAt) {
    sendCachedBody(res, cachedBodyOf(cached.data), Math.floor(RELIABILITY_TREND_CACHE_TTL / 1000))
    return
  }

  loadReliabilityTrend(days)
    .then(data => {
      sendCachedBody(res, cachedBodyOf(data), Math.floor(RELIABILITY_TREND_CACHE_TTL / 1000))
    })
    .catch((err: unknown) => {
      if (IS_DEV) console.error('[/api/stats/reliability-trend]', err)
      res.status(500).json({ error: 'Internal server error' })
    })
})

// Reliability Score risers/fallers over the last 7 or 30 days. Reads entirely from
// `mints`: last_reliability_score is the "latest" snapshot (written by every probe),
// and reliability_score_{7,30}d_ago are the point-in-time snapshots rolled up by
// refreshReliabilityMoversRollup() (reliabilityMoversRollup.ts) on the probe cron — this
// used to be two DISTINCT ON passes over all of mint_history (~2.5s measured) run
// on every cache miss. A mint with no old-enough scored history has a NULL
// snapshot and is filtered out here (same effect as the old INNER JOIN). The
// +/-3 threshold and top-3 ranking live in reliabilityMovers.ts (computeReliabilityMovers),
// unit-tested independently of this query.
router.get('/api/stats/reliability-movers', (req: Request, res: Response): void => {
  const period: '7d' | '30d' = req.query['period'] === '30d' ? '30d' : '7d'
  const days = period === '30d' ? 30 : 7

  const cached = reliabilityMoversCache.get(period)
  if (cached && Date.now() < cached.expiresAt) {
    sendCachedBody(res, cachedBodyOf(cached.data), Math.floor(RELIABILITY_MOVERS_CACHE_TTL / 1000))
    return
  }

  pool.query(
    `SELECT url, name,
       last_reliability_score AS latest_score,
       CASE WHEN $1 = 30 THEN reliability_score_30d_ago ELSE reliability_score_7d_ago END AS old_score
     FROM mints
     WHERE last_reliability_score IS NOT NULL
       AND CASE WHEN $1 = 30 THEN reliability_score_30d_ago ELSE reliability_score_7d_ago END IS NOT NULL`,
    [days]
  )
    .then(async result => {
      const snapshots: MintScoreSnapshot[] = result.rows.map(r => ({
        url: r.url as string,
        name: publicMintName(r.name as string | null, r.url as string).name,
        latestScore: Number(r.latest_score),
        oldScore: Number(r.old_score),
      }))
      const base = computeReliabilityMovers(snapshots)
      // S4 (report 2026-12-20): which score components moved, from the daily snapshots; absent until a row old enough exists.
      const urls = [...base.risers, ...base.fallers].map(m => m.url)
      const reasons = new Map<string, ScoreReason[]>()
      if (urls.length > 0) try {
        const parts = await pool.query(
          `SELECT DISTINCT ON (url) url, parts FROM mint_score_daily WHERE url = ANY($1::text[]) AND day <= (NOW() AT TIME ZONE 'UTC')::date - $2::int ORDER BY url, day DESC`, [urls, days])
        const cur = await pool.query(
          `SELECT DISTINCT ON (url) url, parts FROM mint_score_daily WHERE url = ANY($1::text[]) ORDER BY url, day DESC`, [urls])
        const curBy = new Map((cur.rows as Array<{ url: string; parts: Record<string, unknown> }>).map(r => [r.url, r.parts]))
        for (const r of parts.rows as Array<{ url: string; parts: Record<string, unknown> }>) {
          const rs = scoreReasons(r.parts, curBy.get(r.url) ?? null)
          if (rs.length > 0) reasons.set(r.url, rs)
        }
      } catch (err) {
        if (IS_DEV) console.error('[/api/stats/reliability-movers] reasons', err) // the reasons are an extra: the movers still answer
      }
      const withReasons = (list: typeof base.risers) => list.map(m => (reasons.has(m.url) ? { ...m, reasons: reasons.get(m.url) } : m))
      const data = { period, risers: withReasons(base.risers), fallers: withReasons(base.fallers) }
      reliabilityMoversCache.set(period, { data, expiresAt: Date.now() + RELIABILITY_MOVERS_CACHE_TTL })
      sendCachedBody(res, cachedBodyOf(data), Math.floor(RELIABILITY_MOVERS_CACHE_TTL / 1000))
    })
    .catch((err: unknown) => {
      if (IS_DEV) console.error('[/api/stats/reliability-movers]', err)
      res.status(500).json({ error: 'Internal server error' })
    })
})

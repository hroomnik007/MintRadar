import cron from 'node-cron'
import { getKnownMints, pruneOldHistory, pruneUnvalidatedMints, pruneAbandonedMints, clearStaleLastContacts, revalidateMints, backfillServerLocations, refreshServerLocations } from './prober.js'
import { runProbeCycle, getLastVantageOutageAt } from './probeCycle.js'
import { runKeysetsTick } from './keysetsSync.js'
import { runQuoteTick } from './quoteCheck.js'
import { runTorChecks } from './torCheck.js'
import { runLnNodeLookups } from './lnNodeInfo.js'
import { runDiscovery } from './discovery.js'
import { syncAuditImf } from './auditImf.js'
import { syncAuditCz } from './auditCz.js'
import { syncAuditCzDetails } from './auditCzDetail.js'
import { syncAuditCzNetwork } from './auditCzNetwork.js'
import { refreshMintAddresses } from './mintAddress.js'
import { refreshAllMintReviews, recomputeReviewCountRollups, isReviewSyncRunning } from './reviewsSync.js'
import { startReviewsSyncTimer } from './reviewsSchedule.js'
import { refreshReliabilityMoversRollup } from './reliabilityMoversRollup.js'
import { recordDailySnapshots } from './networkDaily.js'
import { refreshReviewSurgeBaseline } from './reviewSurgeRollup.js'
import { pool, pruneOldNotificationSubscriptions, pruneOldMintChanges, pruneOldKeysets } from './db.js'
import { logCronError } from './cronLog.js'
import { refreshTlsExpiry } from './tlsExpiry.js'
import { syncMaintenance } from './maintenance.js'
import { publishServiceProfile } from './nostrService.js'
import { fetchLatestUpstreamVersions } from './versionCatalog.js'
import { isAllowlistMode, getAllowlistUrls } from './allowlist.js'
import { ensureMonthlyReports, getReportsCached } from './monthlyReportStore.js'
import { autoPublishLastMonth } from './monthlyReportNostr.js'

// When the 5-min probe cycle last finished sweeping every mint — the "actual
// last completed probe cycle" /health.lastProbeAt reports, as opposed to mere
// process-alive status. Set after Promise.allSettled resolves (individual
// per-mint probe failures don't reject it, so a cycle with some flaky mints
// still counts as completed); null until the first cycle after boot finishes.
let lastProbeCompletedAt: string | null = null

export function getLastProbeCompletedAt(): string | null {
  return lastProbeCompletedAt
}

export const KNOWN_MINTS = [
  'https://mint.minibits.cash/Bitcoin',
  'https://stablenut.umint.cash',
  'https://mint.coinos.io',
  'https://legend.lnbits.com/cashu/api/v1/4gr9Xcmz3XEkUNwiBiQGoC',
  'https://mint.lnwallet.app/cashu',
  'https://cashu.mutinywallet.com',
  'https://mint.macadamia.cash',
  'https://mint.cubo.cash',
  'https://testnut.cashu.space',
  'https://mint.swiss-enigma.ch/Bitcoin',
  'https://mint.plebs.tech/Bitcoin',
  'https://8333.space:3338',
  'https://mint.bananapeel.xyz',
  'https://mint.proxymana.ge/Bitcoin',
  'https://mint.laisee.org/Bitcoin',
  'https://mint.nerd.bet/Bitcoin',
  'https://mint.walletofsatoshi.com/Bitcoin',
  'https://npub.cash/Bitcoin',
]

/** app_state key written once the public KNOWN_MINTS have been seeded. */
export const KNOWN_MINTS_SEEDED_KEY = 'known_mints_seeded'

// KNOWN_MINTS is a BOOTSTRAP list: it is inserted ONCE per database, not at every process start. Seeding at
// every start re-inserted mints the prune had just removed (dead, never-online ones) after each deploy. Once
// the app_state flag exists nothing is inserted any more — a pruned mint stays gone. (The seed's upsert only
// ever changed `is_known` to true on existing rows, which nothing reads, so there is nothing to refresh.)
// The flag is written only after the whole list was seeded; a failure halfway leaves no flag and the next
// start seeds again (idempotent). Allowlist mode (MINT_ALLOWLIST) is a fixed, operator-configured list and
// keeps seeding at every start.
export async function seedKnownMints(upsertMint: (url: string, name: undefined, isKnown: boolean) => Promise<void>): Promise<void> {
  const allowlist = getAllowlistUrls()
  if (allowlist) {
    for (const url of allowlist) await upsertMint(url, undefined, true)
    return
  }
  const flag = await pool.query('SELECT 1 FROM app_state WHERE key = $1', [KNOWN_MINTS_SEEDED_KEY])
  if ((flag.rowCount ?? 0) > 0) {
    console.log('[seed] known mints were seeded before — not inserting them again')
    return
  }
  for (const url of KNOWN_MINTS) {
    await upsertMint(url, undefined, true)
  }
  await pool.query(
    'INSERT INTO app_state (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING',
    [KNOWN_MINTS_SEEDED_KEY, new Date().toISOString()],
  )
  console.log(`[seed] seeded ${KNOWN_MINTS.length} known mints (once per database)`)
}

export function startCron(): void {
  // Probe all known mints every 5 minutes
  cron.schedule('*/5 * * * *', async () => {
    try {
      const mints = await getKnownMints()
      await runProbeCycle(mints)
      lastProbeCompletedAt = new Date().toISOString()
      // Refresh the Reliability Score Movers snapshots right after probes, so
      // mints.last_reliability_score and the newest history rows are already current.
      await refreshReliabilityMoversRollup()
      await recordDailySnapshots() // at most hourly (networkDaily.ts)
    } catch (err) {
      logCronError('probe', err)
    }
  })

  // Keysets and NUT-02 id check (keysetsSync.ts): every 5 minutes at minutes 2,7,...,57 (between probe cycles); each tick
  // serves one twelfth of the online mints (a fixed hash slot per URL), so every mint is visited once an hour.
  // Skipped right after a suspected vantage outage. A failed fetch writes nothing.
  cron.schedule('2-57/5 * * * *', async () => {
    try {
      await runKeysetsTick({ lastVantageOutageAt: getLastVantageOutageAt })
    } catch (err) {
      logCronError('keysets', err)
    }
  })

  // Daily quote check (quoteCheck.ts): every hour at minute 17; each tick serves the online mints whose fixed UTC hour it
  // is, so every mint gets one unpaid deposit quote (and, if offered, one withdrawal quote of that invoice) a day.
  // Skipped right after a suspected vantage outage and in allowlist mode (a private deployment asks nothing extra).
  cron.schedule('17 * * * *', async () => {
    if (isAllowlistMode()) return
    try {
      await runQuoteTick({ lastVantageOutageAt: getLastVantageOutageAt })
    } catch (err) {
      logCronError('quotes', err)
    }
  })

  // Tor check (torCheck.ts): every 6 hours at minute 25, the online mints that list a Tor address, one at a time.
  // Dormant without TOR_SOCKS_URL (docker-compose.yml sets it to the Tor client container). Allowlist mode skips it.
  cron.schedule('25 */6 * * *', async () => {
    if (isAllowlistMode()) return
    try {
      await runTorChecks({ lastVantageOutageAt: getLastVantageOutageAt })
    } catch (err) {
      logCronError('tor', err)
    }
  })

  // Lightning node names (lnNodeInfo.ts): every hour at minute 47, the node keys from the quote check that were not looked
  // up in the last 24 hours, asked one at a time from mempool.space's public graph (MEMPOOL_API_URL; "off" turns it off).
  cron.schedule('47 * * * *', async () => {
    if (isAllowlistMode()) return
    try {
      await runLnNodeLookups()
    } catch (err) {
      logCronError('ln-nodes', err)
    }
  })

  // cashu.info, formerly audit.cashu.cz (second audit source; this FEED, the mint list and the swaps, is
  // display only — the per-mint detail job below supplies the audit part of the Reliability Score):
  // two GETs every 10 minutes, offset from the 5-minute probe (minutes 3,13,...).
  // A failed fetch writes and deletes nothing (see auditCz.ts).
  cron.schedule('3,13,23,33,43,53 * * * *', async () => {
    if (isAllowlistMode()) return
    try {
      await syncAuditCz()
    } catch (err) {
      logCronError('cashu.info sync', err)
    }
  })

  // cashu.info per-mint detail (feeds the audit part of the Reliability Score via mints.audit_cz_*): every 30 minutes, started after a random 0-4 min
  // offset, one mint at a time with a 2 s pause (see auditCzDetail.ts). Visitors never trigger it.
  cron.schedule('8,38 * * * *', async () => {
    if (isAllowlistMode()) return
    try {
      await new Promise<void>(r => setTimeout(r, Math.floor(Math.random() * 4 * 60_000)))
      await syncAuditCzDetails()
    } catch (err) {
      logCronError('cashu.info detail', err)
    }
  })

  // audit.imf.gg swap list (auditImf.ts, the second audit of the score since methodology 17): once an hour, usually one
  // page of 100 swaps. They make about ten swaps a day. A failed fetch changes nothing.
  cron.schedule('23 * * * *', async () => {
    if (isAllowlistMode()) return
    try {
      await syncAuditImf()
    } catch (err) {
      logCronError('audit.imf.gg sync', err)
    }
  })

  // cashu.info 30-day swap graph (display only, the Audit tab's 30-day view): one GET every 30 minutes, offset
  // from the detail job. cashu.info caches the answer for 60 seconds; a failed fetch writes nothing.
  cron.schedule('18,48 * * * *', async () => {
    if (isAllowlistMode()) return
    try {
      await syncAuditCzNetwork()
    } catch (err) {
      logCronError('cashu.info network', err)
    }
  })

  // Prune old history every day at 3am
  cron.schedule('0 3 * * *', async () => {
    try {
      await pruneOldHistory()
      const deleted = await pruneOldMintChanges()
      console.log(`[cron] pruned ${deleted} mint change row(s) older than the retention`)
      console.log(`[cron] pruned ${await pruneOldKeysets()} keyset row(s) their mint no longer lists`)
    } catch (err) {
      logCronError('prune', err)
    }
  })

  // Prune mint candidates that never passed a validating probe, every day at 3:15am
  cron.schedule('15 3 * * *', async () => {
    try {
      const deleted = await pruneUnvalidatedMints()
      console.log(`[cron] pruned ${deleted} unvalidated mint candidate(s)`)
      const abandoned = await pruneAbandonedMints()
      console.log(`[cron] pruned ${abandoned} abandoned mint(s) (90d offline)`)
      const cleared = await clearStaleLastContacts()
      if (cleared > 0) console.log(`[cron] cleared last_contacts for ${cleared} mint(s) offline >90d`)
    } catch (err) {
      logCronError('unvalidated mint prune', err)
    }
  })

  // Revalidate every mint's Cashu content once a day (4:15am) and reap any that
  // has served non-Cashu content continuously for a week — catches a mint URL
  // repointed (DNS change / redirect) to a non-mint host AFTER it first passed
  // the one-time submit/discovery validation, so the 5-min probe stops issuing
  // recurring requests to an attacker-chosen host indefinitely (confused-deputy).
  // Once a day is enough: the 5-min probe already flips such a mint offline
  // within minutes (dropping it from recommendations / marking it degraded);
  // this job is what eventually removes it from the rotation entirely.
  cron.schedule('15 4 * * *', async () => {
    try {
      const { checked, invalid, reaped } = await revalidateMints()
      console.log(`[cron] revalidated ${checked} mint(s): ${invalid} not a valid Cashu mint, ${reaped} reaped`)
    } catch (err) {
      logCronError('revalidation', err)
    }
  })

  // Prune notification subscriptions not updated in 30 days, every day at 3:30am
  cron.schedule('30 3 * * *', async () => {
    try {
      const deleted = await pruneOldNotificationSubscriptions()
      console.log(`[cron] pruned ${deleted} stale notification subscription(s)`)
    } catch (err) {
      logCronError('notification subscription prune', err)
    }
    // Cheap, idempotent replaceable event — safe to repeat daily, keeps the
    // service profile fresh on relays with short retention.
    if (!isAllowlistMode()) await publishServiceProfile()
  })

  // Advance the rolling ~1-week-ago review_count snapshot every day at 4:45am —
  // feeds the informational "recent review surge" flag (reviewSurge.ts). Runs
  // after the hourly reviews sync has had all night to populate review_count.
  cron.schedule('45 4 * * *', async () => {
    try {
      await refreshReviewSurgeBaseline()
    } catch (err) {
      logCronError('review surge baseline', err)
    }
  })

  // Refresh the software_versions cache (latest Nutshell/cdk releases from GitHub)
  // every day at 3:45am — feeds the version rule (shared/versionRule.ts) via getLatestVersionsMap().
  cron.schedule('45 3 * * *', async () => {
    try {
      await fetchLatestUpstreamVersions()
    } catch (err) {
      logCronError('version catalog update', err)
    }
  })

  // Reviews sync (reviewsSync.ts): its own hourly timer, a few minutes after boot, each tick
  // moved by up to 5 minutes of random jitter (reviewsSchedule.ts). It fetches kind:38000 reviews
  // for every known mint into `mint_reviews` so Mint Detail can serve review count / avg rating /
  // list from the DB instead of a live relay query on every page open. Single-flight: a tick that
  // finds the previous run still going is skipped. Allowlist mode makes no relay traffic at all.
  startReviewsSyncTimer({
    run: refreshAllMintReviews,
    isRunning: isReviewSyncRunning,
    shouldSkip: isAllowlistMode,
  })

  // Discovery: run once after 10s, then every 6h.
  setTimeout(async () => {
    if (isAllowlistMode()) {
      console.log('[cron] allowlist mode: skipping nostr/api discovery and reviews sync')
      return
    }
    console.log('[cron] running initial discovery...')
    await runDiscovery()
  }, 10_000)

  // Backfill server_location for mints that were never resolved (one-time catch-up). Sends each mint's address to ipinfo.io,
  // so allowlist mode skips it like the daily refresh below.
  setTimeout(() => { if (!isAllowlistMode()) void backfillServerLocations() }, 30_000)
  // Refresh every mint's location (a mint that moved hosts kept its first city): once after boot, then daily.
  setTimeout(() => { if (!isAllowlistMode()) void refreshServerLocations() }, 120_000)
  cron.schedule('30 5 * * *', async () => {
    if (isAllowlistMode()) return
    await refreshServerLocations()
  })

  // TLS certificate end dates (tlsExpiry.ts, 2026-12-10): a handshake with each https mint that answered in 24 h,
  // once after boot, then daily; warns subscribers TLS_WARN_DAYS before the end.
  const tlsRun = async (): Promise<void> => {
    try {
      const r = await refreshTlsExpiry()
      console.log(`[cron] tls expiry: ${r.read} of ${r.checked} certificates read`)
    } catch (err) {
      logCronError('tls expiry', err)
    }
  }
  setTimeout(() => { void tlsRun() }, 150_000)
  cron.schedule('40 5 * * *', tlsRun)

  // Announced maintenance (maintenance.ts, methodology 11): kind 38190 events from DISCOVERY_RELAYS every 15 minutes
  // (offset from the probe cycle), once after boot. A window must be seen by us 1 h before it starts.
  const maintenanceRun = async (): Promise<void> => {
    if (isAllowlistMode()) return
    try {
      const r = await syncMaintenance()
      if (r.valid > 0 || r.added > 0 || r.cancelled > 0) {
        console.log(`[cron] maintenance: ${r.events} events, ${r.valid} valid, ${r.added} added, ${r.rejected} rejected, ${r.cancelled} withdrawn`)
      }
    } catch (err) {
      logCronError('maintenance sync', err)
    }
  }
  setTimeout(() => { void maintenanceRun() }, 75_000)
  cron.schedule('6,21,36,51 * * * *', maintenanceRun)

  // Public IPv4 of every mint host (own DNS lookup): once after boot, then every 6 hours.
  setTimeout(() => { if (!isAllowlistMode()) void refreshMintAddresses() }, 45_000)
  cron.schedule('20 */6 * * *', async () => {
    if (isAllowlistMode()) return
    await refreshMintAddresses()
  })

  // Monthly reports (monthlyReportStore.ts): freeze every missing closed month at 02:05 UTC (after the cashu.info
  // detail runs of 00:08 / 00:38 / 01:08 stored the 1st's 7-day snapshots, before the 03:00 history prune), and once
  // 90 s after boot so a deploy builds what is missing at once. The article of the last closed month goes out at 09:00
  // UTC on the 1st when the publish rule allows it (monthlyReportNostr.ts; MONTHLY_REPORT_NOSTR=off stops it).
  const freezeReports = async (): Promise<void> => {
    try {
      const done = await ensureMonthlyReports()
      if (done.length > 0) console.log(`[monthly-report] frozen: ${done.join(', ')}`)
      await getReportsCached()
    } catch (err) {
      logCronError('monthly report freeze', err)
    }
  }
  cron.schedule('5 2 * * *', freezeReports, { timezone: 'Etc/UTC' })
  setTimeout(() => { void freezeReports() }, 90_000)
  cron.schedule('0 9 1 * *', async () => {
    if (isAllowlistMode()) return
    await autoPublishLastMonth()
  }, { timezone: 'Etc/UTC' })

  // Prime the Reliability Score Movers rollup shortly after boot so a fresh
  // deploy/restart serves real data before the first 5-minute probe tick.
  setTimeout(() => { void refreshReliabilityMoversRollup() }, 15_000)
  // Align card review_count with the empty-review filter without waiting for the next hourly relay sync.
  setTimeout(() => { void recomputeReviewCountRollups() }, 12_000)
  // Seed / advance the review-count baseline shortly after boot too. review_count
  // persists across restarts, so on a normal redeploy most mints already have a
  // value and get their baseline set without waiting for the 4:45am slot.
  setTimeout(() => { void refreshReviewSurgeBaseline() }, 60_000)
  setInterval(async () => {
    if (isAllowlistMode()) return
    console.log('[cron] running scheduled discovery...')
    await runDiscovery()
  }, 6 * 60 * 60 * 1000)
}

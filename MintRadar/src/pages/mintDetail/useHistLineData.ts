// The points of the History chart (moved out of MintDetail.tsx on 2026-12-15, no change), and the fallback score
// computation the page uses when the server has no stored score.
import { useMemo } from 'react'
import { formatDate } from '@/utils/formatDate'
import { auditLongOf } from '@/utils/auditWindows'
import { computeReliabilityScore as sharedComputeReliabilityScore, type AuditInput } from '@/utils/reliabilityScore'
import { latestMapFor, type LatestVersions } from '@/utils/versionRule'
import { type KnownMint } from '@/hooks/useKnownMints'
import { type MintStatus } from '@/core/mint/api'
import { type ChartInterval, type useMintDetailQueries } from './useMintDetailQueries'

function contactCountOf(email?: string, twitter?: string, nostr?: string): number {
  return [email, twitter, nostr].filter(Boolean).length
}

// Thin adapter over the shared computation so the call sites can keep passing the
// three contact fields they already have. Only ever used as a fallback — the
// server-side score in KnownMint.reliabilityScore wins whenever it exists.
export function computeReliabilityScore(
  uptimePct: number,
  nutCount: number,
  versionStr: string | null | undefined,
  email?: string,
  twitter?: string,
  nostr?: string,
  audit?: AuditInput,
  latestVersions?: LatestVersions,
): number {
  return sharedComputeReliabilityScore(
    uptimePct,
    nutCount,
    versionStr ?? null,
    contactCountOf(email, twitter, nostr),
    audit ?? { blamed: null, total: null, fetchedAt: null },
    latestVersions,
  )
}

type ChartHistory = ReturnType<typeof useMintDetailQueries>['chartHistoryData']

export function useHistLineData(chartHistoryData: ChartHistory, chartInterval: ChartInterval, knownMint: KnownMint | null, data: MintStatus | undefined, now: number) {
  // The slot grid only changes when the current hour/day bucket does, so key the memo on the bucket, not on every 30 s
  // useNow tick: a new data array on each tick made the chart re-run its line animation.
  const slotBucketMs = chartInterval === '24h' ? 3_600_000 : 86_400_000
  const currentBucketMs = Math.floor(now / slotBucketMs) * slotBucketMs
  const histLineData = useMemo(() => {
    const segs = chartHistoryData?.segments ?? []
    const nutCount = knownMint?.nutCount ?? 0
    const versionStr = knownMint?.version ?? data?.info?.version ?? null
    const auditInput: AuditInput = {
      blamed: knownMint?.auditCzBlamed ?? null,
      total: knownMint?.auditCzTotal ?? null,
      fetchedAt: knownMint?.auditCzFetchedAt ?? null,
      long: auditLongOf(knownMint),
    }
    const emailVal = data?.info?.contact?.find((c: { method: string }) => c.method === 'email')?.info
    const twitterVal = data?.info?.contact?.find((c: { method: string }) => c.method === 'twitter')?.info
    const nostrVal = data?.info?.contact?.find((c: { method: string }) => c.method === 'nostr')?.info
    function bucketLabel(bucket: string): string {
      const d = new Date(bucket)
      if (chartInterval === '24h') return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
      return formatDate(d, { year: false, local: true })
    }
    function makePoint(seg: typeof segs[0] | null, label: string) {
      if (!seg) return { label, latency: null as number | null, uptime: null as number | null, reliability: null as number | null }
      const reliabilityVal = seg.reliabilityScore !== null && seg.reliabilityScore !== undefined
        ? seg.reliabilityScore
        : seg.uptimePct !== null
          ? computeReliabilityScore(seg.uptimePct, nutCount, versionStr, emailVal, twitterVal, nostrVal, auditInput, latestMapFor(versionStr, knownMint?.softwareLatest))
          : null
      return { label, latency: seg.latencyMs, uptime: seg.uptimePct, reliability: reliabilityVal }
    }
    // For empty data or 90d (weekly buckets), use segments as-is
    if (segs.length === 0 || chartInterval === '90d') {
      return segs.map(seg => makePoint(seg, bucketLabel(seg.bucket)))
    }
    // Generate full expected time slots so sparse data maps to correct X positions
    const isHourly = chartInterval === '24h'
    const slotCount = chartInterval === '24h' ? 24 : chartInterval === '7d' ? 7 : 30
    const bucketMs = isHourly ? 3_600_000 : 86_400_000
    const keyLen = isHourly ? 13 : 10
    const segMap = new Map(segs.map(s => [s.bucket.slice(0, keyLen), s]))
    return Array.from({ length: slotCount }, (_, i) => {
      const slotMs = currentBucketMs - (slotCount - 1 - i) * bucketMs
      const iso = new Date(slotMs).toISOString()
      return makePoint(segMap.get(iso.slice(0, keyLen)) ?? null, bucketLabel(iso))
    })
  }, [chartHistoryData?.segments, chartInterval, knownMint, data?.info?.version, data?.info?.contact, currentBucketMs])
  return histLineData
}

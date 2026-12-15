// The history queries of Mint Detail (moved out of MintDetail.tsx on 2026-12-15, no change): the chart history of the
// picked period, the 24 h history of the header tile, the version history and the outages of the outage window (OUTAGES_WINDOW_DAYS).
import { useQuery } from '@tanstack/react-query'
import { OUTAGES_WINDOW_DAYS } from '@/utils/tooltipTexts'
import { type OutagesResponse } from '@/utils/mintDetailFacts'

export type ChartInterval = '24h' | '7d' | '30d' | '90d'

export function useMintDetailQueries(url: string, chartInterval: ChartInterval) {
  const { data: chartHistoryData } = useQuery({
    queryKey: ['mint', 'chart-history', url, chartInterval],
    queryFn: async () => {
      const res = await fetch(`/api/mints/history?url=${encodeURIComponent(url)}&period=${chartInterval}`)
      if (!res.ok) throw new Error('Failed to fetch chart history')
      return res.json() as Promise<{
        period: string
        segments: Array<{ bucket: string; online: boolean; latencyMs: number | null; total: number; onlineCount: number; uptimePct: number | null; reliabilityScore: number | null }>
        uptimePct: number | null
        avgLatencyMs: number | null
        p50LatencyMs?: number | null
        p95LatencyMs?: number | null
        prevUptimePct: number | null
        prevAvgLatencyMs: number | null
        earliestCheckedAt: string | null
        daysOfDataAvailable: number
        periodDays: number
        prevPeriodInsufficientHistory: boolean
      }>
    },
    staleTime: 5 * 60 * 1000,
  })
  // Dedicated 24h query for the header — shares TanStack cache with historyData when historyPeriod='24h'
  const { data: uptime24hData, isError: uptime24hError } = useQuery({
    queryKey: ['mint', 'history-api', url, '24h'],
    queryFn: async () => {
      const res = await fetch(`/api/mints/history?url=${encodeURIComponent(url)}&period=24h`)
      if (!res.ok) throw new Error('Failed to fetch history')
      return res.json() as Promise<{
        period: string
        segments: Array<{ bucket: string; online: boolean; latencyMs: number | null; total: number; onlineCount: number; uptimePct: number | null; reliabilityScore: number | null }>
        uptimePct: number | null
        avgLatencyMs: number | null
        prevUptimePct: number | null
        prevAvgLatencyMs: number | null
        history: Array<{ online: boolean; latencyMs: number | null; checkedAt: string }>
      }>
    },
    staleTime: 5 * 60 * 1000,
    refetchInterval: 5 * 60 * 1000,
  })
  const { data: versionHistoryData } = useQuery({
    queryKey: ['mint', 'version-history', url],
    queryFn: async () => {
      const res = await fetch(`/api/mints/version-history?url=${encodeURIComponent(url)}`)
      if (!res.ok) throw new Error('Failed to fetch version history')
      return await res.json() as { history: Array<{ version: string; firstSeenAt: string }>; latestGlobalVersion: string | null }
    },
    staleTime: 10 * 60 * 1000,
  })
  const versionHistory = versionHistoryData?.history

  const { data: outagesData } = useQuery({
    queryKey: ['mint', 'outages', url],
    queryFn: async () => {
      const res = await fetch(`/api/mints/outages?url=${encodeURIComponent(url)}&days=${OUTAGES_WINDOW_DAYS}`)
      if (!res.ok) throw new Error('Failed to fetch outages')
      return await res.json() as OutagesResponse
    },
    staleTime: 5 * 60 * 1000,
  })

  return { chartHistoryData, uptime24hData, uptime24hError, versionHistory, outagesData }
}

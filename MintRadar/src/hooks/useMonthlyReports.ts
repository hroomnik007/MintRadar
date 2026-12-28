import { useQuery } from '@tanstack/react-query'
import type { MoverReason } from '@/utils/moverReasons'

// Monthly reports (docs/claude/monthly-reports.md): the archive list (GET /api/reports) and one frozen report
// (GET /api/reports/YYYY-MM). The shape mirrors backend/src/monthlyReport.ts (publicReport: no per-mint table). A frozen
// report does not change, so both queries keep their data for a long time.

export interface ReportMintRef { url: string; name: string }
export interface ReportMover extends ReportMintRef {
  prevScore: number; score: number; delta: number; daily: Array<number | null>
  /** What stands beside the move (moverWhy() in utils/monthlyReport.ts); absent without the previous month's report. */
  prevUptimePct?: number | null; uptimePct?: number | null; failedPct?: number | null; reasons?: MoverReason[]
}
/** The month against the previous one over the same mints: those that answered in both. */
export interface SameMints { count: number; uptimePct: number; prevUptimePct: number; at999: number; prevAt999: number; score: number | null; prevScore: number | null }
export interface ReportFacts {
  joined: number; wentQuiet: number; cameBack: number; movers: number; upgrades: number; nutChanges: number
  uptimeChange: number; paymentFailures: number; total: number
}
/** prevOnLine / prevTotal: the previous month on this same line. prevNewest: the previous month's own newest line when it
 *  was another one (a new release line came out this month); absent in reports frozen before 2026-12-01. */
export interface SoftwareLine {
  label: string; line: string; onLine: number; total: number; prevOnLine: number | null; prevTotal: number | null
  prevNewest?: { line: string; onLine: number; total: number } | null
}

export interface MonthlyReport {
  formatVersion: number
  month: string
  start: string
  end: string
  frozenAt: string
  rebuilt: boolean
  methodologyVersion: number
  baseline: boolean
  prevMonth: string | null
  summary: string
  network: {
    trackedCount: number
    liveCount: number
    silentCount: number
    avgUptimePct: number | null
    mintsAt999: number
    avgScore: number | null
    daily: Array<{ day: string; uptimePct: number | null }>
  }
  /** baseline / rebuilt: the previous report's own flags (absent before 2026-12-01). */
  prev: { liveCount: number; avgUptimePct: number | null; mintsAt999: number; avgScore: number | null; paymentsFailedPct: number | null; baseline?: boolean; rebuilt?: boolean } | null
  same?: SameMints | null
  joined: Array<ReportMintRef & { firstSeen: string; version: string | null; endScore: number | null; daysOnline: number }>
  wentQuiet: Array<ReportMintRef & { offlineSince: string; endScore: number | null }>
  offlineAtEnd: Array<ReportMintRef & { offlineSince: string }>
  cameBack: ReportMintRef[] | null
  movers: { rose: ReportMover[]; fell: ReportMover[]; total: number } | null
  outages: Array<ReportMintRef & { longestMs: number; startedAt: string; ongoing: boolean; daily: Array<number | null> }>
  software: { lines: SoftwareLine[]; upgrades: Array<ReportMintRef & { from: string; to: string; at: string | null; software?: string }>; upgradesTotal: number }
  /** known: live mints with a known NUT list at month end, the denominator of the counts. compared: mints live with a
   *  known NUT list in both months; the deltas are changes among them (absent before 2026-12-01). */
  nuts: { counts: Record<string, number>; known?: number; compared?: number; changes: Array<{ nut: string; count: number; delta: number }> | null }
  reviews: { newCount: number; total: number; byMint: Array<ReportMintRef & { count: number }> }
  payments: {
    days: number
    from: string
    to: string
    total: number
    blamed: number
    failedPct: number | null
    rows: Array<ReportMintRef & { uptimePct: number | null; sent: number | null; received: number | null; total: number; blamed: number; failedPct: number }>
  } | null
  silentAllMonth: ReportMintRef[]
  facts: ReportFacts
}

export interface ReportListEntry {
  month: string
  frozenAt: string
  rebuilt: boolean
  baseline: boolean
  summary: string
  facts: ReportFacts
  joined: number
  wentQuiet: number
  topSoftware: SoftwareLine | null
  daily: Array<{ day: string; uptimePct: number | null }>
  /** R1: the month's average score, its change among the same mints (null for a baseline) and the longest outage in ms (null when none). */
  avgScore?: number | null
  scoreChange?: number | null
  longestOutageMs?: number | null
  naddr: string | null
}

export interface ReportResponse {
  report: MonthlyReport
  naddr: string | null
  newerMonth: string | null
  olderMonth: string | null
}

/** A 404 from /api/reports/:month (no report for that month), told apart from a failed request. */
export class ReportNotFoundError extends Error {
  constructor() { super('No report for this month'); this.name = 'ReportNotFoundError' }
}

const LONG = 10 * 60_000

/** `quiet`: no retries (the Stats chart's month labels are an extra; a failed list just draws none). */
export function useMonthlyReportList(opts: { quiet?: boolean } = {}) {
  return useQuery({
    queryKey: ['reports'],
    ...(opts.quiet ? { retry: false } : {}),
    queryFn: async (): Promise<ReportListEntry[]> => {
      const res = await fetch('/api/reports')
      if (!res.ok) throw new Error('Failed to fetch reports')
      const body = await res.json() as { reports: ReportListEntry[] }
      return body.reports
    },
    staleTime: LONG,
  })
}

export function useMonthlyReport(month: string, enabled: boolean) {
  return useQuery({
    queryKey: ['report', month],
    enabled,
    queryFn: async (): Promise<ReportResponse> => {
      const res = await fetch(`/api/reports/${encodeURIComponent(month)}`)
      if (res.status === 404) throw new ReportNotFoundError()
      if (!res.ok) throw new Error('Failed to fetch report')
      return res.json() as Promise<ReportResponse>
    },
    staleTime: LONG,
    retry: (count, err) => !(err instanceof ReportNotFoundError) && count < 2,
  })
}

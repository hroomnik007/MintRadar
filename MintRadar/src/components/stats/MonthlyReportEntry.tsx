import { Link } from 'react-router-dom'
import { useNow } from '@/hooks/useNow'
import { monthLabel, reportEntryState, signed } from '@/utils/monthlyReport'
import type { SoftwareLine } from '@/hooks/useMonthlyReports'
import '@/pages/Reports.css'

// The way from Stats to the newest monthly report (owner P4, 2026-11-29; docs/claude/monthly-reports.md). For
// REPORT_ENTRY_FRESH_DAYS after the month closed: a card on desktop (the month, three facts, two buttons) and one split row
// on a phone ("November 2026 report  Read" | "All reports", no facts; owner chose variant B of the 2026-12-01 mockup). Two
// sibling links, since a link cannot hold another. After that only a small link under the page heading. The data
// comes with /api/stats (`latestReport`), so the entry appears together with the panels and nothing below it moves.

export interface LatestReport {
  month: string
  frozenAt: string
  joined: number
  wentQuiet: number
  topSoftware: SoftwareLine | null
}

export function MonthlyReportEntry({ report, now: nowProp }: { report: LatestReport | null | undefined; now?: number }) {
  const clock = useNow()
  const now = nowProp ?? clock
  if (!report) return null
  const label = monthLabel(report.month)
  const to = `/reports/${report.month}`
  if (reportEntryState(report.month, now) === 'link') {
    return (
      <div className="rp-entry is-link">
        <Link to={to} className="rp-elink">Monthly report: {label}</Link>
      </div>
    )
  }
  const sw = report.topSoftware
  const swDelta = sw && sw.prevOnLine !== null ? sw.onLine - sw.prevOnLine : null
  return (
    <section className="rp-entry" aria-label={`${label} report`}>
      <div className="rp-card">
        <h2 className="rp-card-mo">{label}<span className="rp-card-sub">Monthly report, final</span></h2>
        <div className="rp-facts">
          <span className="rp-fact is-up"><b>{report.joined}</b> {report.joined === 1 ? 'mint joined' : 'mints joined'}</span>
          <span className="rp-fact is-down"><b>{report.wentQuiet}</b> went quiet</span>
          {sw && (
            <span className="rp-fact">{sw.label} {sw.line} on <b>{sw.onLine} of {sw.total}</b>{swDelta !== null && swDelta !== 0 && <> (<b className={swDelta > 0 ? 'is-up' : 'is-down'}>{signed(swDelta)}</b>)</>}</span>
          )}
        </div>
        <div className="rp-card-btns">
          <Link to="/reports" className="rp-btn">All reports</Link>
          <Link to={to} className="rp-btn is-fill">Read the report</Link>
        </div>
      </div>
      <div className="rp-erow">
        <Link to={to} className="rp-erow-main"><b>{label} report</b><span>Read</span></Link>
        <Link to="/reports" className="rp-erow-all">All reports</Link>
      </div>
    </section>
  )
}

import { Link } from 'react-router-dom'
import { BackLink } from '@/components/BackLink'
import { PageHead } from '@/components/layout/PageHead'
import { LoadError, LoadingNote } from '@/components/LoadError'
import { useDocumentMeta } from '@/hooks/useDocumentMeta'
import { useMonthlyReportList, type ReportListEntry } from '@/hooks/useMonthlyReports'
import { ROUTE_META_BY_PATH } from '@/utils/pageMeta'
import { archiveScaleLow, monthLabel, signed, softwareLineDelta } from '@/utils/monthlyReport'
import './Reports.css'

// The archive of monthly reports, /reports (docs/claude/monthly-reports.md): one row per frozen month, newest first, with
// the month's day-by-day network uptime and its main changes. The live numbers are on Stats.

const LIST_ERROR = 'Could not load the reports. Please try again.'

/** "5 h" under a day, else "4 d" (rounded down). */
function outageLength(ms: number): string {
  const h = ms / 3_600_000
  return h < 24 ? `${Math.floor(h)} h` : `${Math.floor(h / 24)} d`
}

/** The change against the month before, small beside the figure; nothing when there is none. */
function Delta({ n }: { n: number }) {
  return n === 0 ? null : <> <small className={n > 0 ? 'is-up' : 'is-warn'}>{signed(n)}</small></>
}

/** The month's days as small bars on the shared scale (decorative: the sentence is in the row). */
function MiniDays({ daily, lo }: { daily: ReportListEntry['daily']; lo: number }) {
  const vals = daily.map(d => d.uptimePct)
  return (
    <span className="rp-mini" aria-hidden="true">
      {vals.map((v, i) => <i key={i} style={{ height: v === null ? '0%' : `${Math.max(8, ((v - lo) / (100 - lo)) * 100)}%` }} />)}
    </span>
  )
}

export default function Reports() {
  const meta = ROUTE_META_BY_PATH['/reports']
  useDocumentMeta(meta.title, meta.description)
  const { data, isPending, error, refetch } = useMonthlyReportList()
  const scaleLow = data ? archiveScaleLow(data) : 90
  return (
    <div className="rp-page">
      <PageHead
        title="Monthly reports"
        description="One page per month that has ended, frozen when it closed. For today's numbers, see Stats."
        back={<BackLink to="/stats" className="page-back" label="Stats" />}
      />
      <div className="rp-wrap rp-archive">
        {error ? <LoadError message={LIST_ERROR} onRetry={() => { void refetch() }} />
          : isPending || !data ? <LoadingNote />
            : data.length === 0 ? <p className="rp-empty">The first report appears when a month has ended.</p>
              : (
                <ul className="rp-arch">
                  {data.map(r => (
                    // D2 (review 2026-12-01): the month link stretches over the whole row, so the row is the link.
                    <li key={r.month} className="rp-arow">
                      <Link to={`/reports/${r.month}`} className="rp-am">{monthLabel(r.month)}</Link>
                      <span className="rp-mini-wrap">
                        <MiniDays daily={r.daily} lo={scaleLow} />
                        <span className="rp-mini-cap" aria-hidden="true"><span>Uptime per day</span><span>{scaleLow}–100%</span></span>
                      </span>
                      {/* R1 (owner-approved 2026-12-22): figures in columns, so two months compare by eye; they were chips. */}
                      <dl className="rp-figs">
                        {typeof r.avgScore === 'number' && (
                          <div data-testid="rp-score"><dt>Score</dt><dd>{Math.round(r.avgScore)}{typeof r.prevAvgScore === 'number' && <Delta n={Math.round(r.avgScore) - Math.round(r.prevAvgScore)} />}</dd></div>
                        )}
                        <div><dt>Joined</dt><dd>{r.joined}</dd></div>
                        <div><dt>Went quiet</dt><dd>{r.wentQuiet}</dd></div>
                        {typeof r.longestOutageMs === 'number' && r.longestOutageMs >= 3_600_000 && (
                          <div data-testid="rp-outage"><dt>Longest outage</dt><dd>{outageLength(r.longestOutageMs)}</dd></div>
                        )}
                        {r.topSoftware && (
                          <div className="rp-fig-sw"><dt>{r.topSoftware.label} {r.topSoftware.line}</dt><dd>{r.topSoftware.onLine} of {r.topSoftware.total}<Delta n={softwareLineDelta(r.topSoftware) ?? 0} /></dd></div>
                        )}
                      </dl>
                      <span className="rp-state">{r.rebuilt ? 'Built from history' : 'Final'}</span>
                    </li>
                  ))}
                </ul>
              )}
        <p className="rp-method">Our probe history keeps 90 days, so the archive starts with October 2026. Each report is stored when its month ends and does not change after that.</p>
      </div>
    </div>
  )
}

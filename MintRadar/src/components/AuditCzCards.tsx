import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { InfoTooltip } from '@/components/InfoTooltip'
import {
  auditCzStateTitle, auditCzStageText, AUDIT_CZ_NEUTRAL_TEXT, AUDIT_CZ_NEUTRAL_TITLE, formatSwapDuration, filterAuditSwaps,
  auditVerdictHeadline, auditVerdictSentence, auditSuccessTile, auditSuccessRateCaption, AUDIT_SCORE_HINT,
  auditWeekLabel, auditWeeksForChart,
  type AuditSwapRow, type AuditSwapFilter, type AuditVerdict, type AuditDirectionFigure, type AuditDay,
} from '@/utils/auditCz'
import type { AuditCzWeek } from '@/hooks/useAuditCz'
import type { AuditSourceFigures } from '@/utils/auditBoth'
import { mintHostname, formatTimeAgo } from '@/utils/mintFormatting'
import { formatDateTimeUtc, DATE_MONTHS } from '@/utils/formatDate'

// The parts of the Audit tab below the header (cashu.info and IMF added up, utils/auditBoth.ts): the period switch's verdict and tiles (7 or 30 days),
// Swaps per day (7 days) or Swaps per week (30 days), and one swap list with a filter. Every string from the source is rendered as plain text (React escapes it).
//
// Colours: red is only the failures caused by THIS mint (a 7-day total, the verdict and the bar).
// A failed swap whose cause is not known has the grey hatch of "failed elsewhere" in the bars (F1, 2026-12-22) and an amber
// word in the swap list; a swap that succeeded is plain text there (F2), so only the failures stand out.

const ROWS_DEFAULT = 8
/** Fewer swaps than this say little: a failure among them is grey, not red. */
const FEW_SWAPS = 5

/** The period heading and the score hint. The grey longer-window line was removed in favour of the 7/30-day switch. */
export function AuditVerdictBlock({ verdict, days }: { verdict: AuditVerdict; days: 7 | 30 }) {
  const tone = verdict.total === 0 || (verdict.blamed > 0 && verdict.total < FEW_SWAPS) ? 'au-verdict-few' : verdict.blamed > 0 ? 'au-verdict-bad' : 'au-verdict-ok'
  return (
    // The big number beside its sentence, on phones too (owner, 2026-11-18); the readout names the whole headline.
    <div className="au-verdict au-headline" data-testid="audit-verdict">
      <span className={`au-headline-n ${tone}`} role="img" aria-label={auditVerdictHeadline(verdict, days)} data-testid="audit-verdict-n">{auditVerdictSentence(verdict, days).number}</span>
      <div className="au-verdict-text">
        <span>
          <strong className={tone === 'au-verdict-bad' ? tone : undefined} data-testid="audit-verdict-headline" aria-hidden="true">{auditVerdictSentence(verdict, days).words}</strong>
          {' '}<InfoTooltip iconSize={12} width={240} about="failures and the score" text={AUDIT_SCORE_HINT} />
        </span>
      </div>
    </div>
  )
}

/** The 7 days as one bar: succeeded, failed elsewhere, caused by this mint. The legend carries the numbers. */
export function AuditStack({ verdict }: { verdict: AuditVerdict }) {
  if (verdict.total <= 0) return null
  const n = (v: number) => v.toLocaleString('en-US')
  return (
    <div className="au-stack-wrap">
      <div className="au-stack" role="img" aria-label={`${n(verdict.ok)} succeeded, ${n(verdict.failedElsewhere)} failed elsewhere, ${n(verdict.blamed)} caused by this mint`}>
        {verdict.ok > 0 && <i className="au-seg-ok" style={{ flexGrow: verdict.ok }} />}
        {verdict.failedElsewhere > 0 && <i className="au-seg-else" style={{ flexGrow: verdict.failedElsewhere }} />}
        {verdict.blamed > 0 && <i className="au-seg-mint" style={{ flexGrow: verdict.blamed }} />}
      </div>
      <div className="au-legend" data-testid="audit-legend">
        <span><i className="au-seg-ok" />{n(verdict.ok)} succeeded</span>
        <span><i className="au-seg-else" />{n(verdict.failedElsewhere)} failed elsewhere</span>
        <span><i className="au-seg-mint" />{n(verdict.blamed)} caused by this mint</span>
      </div>
    </div>
  )
}

/**
 * One bar per audit under each other, each with its number of swaps, and one legend with the sums. With a single audit
 * (no IMF data) the plain bar of AuditStack.
 */
export function AuditSources({ verdict, sources }: { verdict: AuditVerdict; sources: AuditSourceFigures[] }) {
  if (sources.length < 2 || verdict.total <= 0) return <AuditStack verdict={verdict} />
  const n = (v: number) => v.toLocaleString('en-US')
  return (
    <div className="au-stack-wrap" data-testid="audit-sources">
      {sources.map(({ name, figures: f }) => (
        <div className="au-source" key={name} data-source={name}>
          <span className="au-source-name">{name}</span>
          {f.swaps > 0 ? (
            <div className="au-stack" role="img" aria-label={`${n(f.succeeded)} succeeded, ${n(f.failedElsewhere)} failed elsewhere, ${n(f.attributedFailures)} caused by this mint`}>
              {f.succeeded > 0 && <i className="au-seg-ok" style={{ flexGrow: f.succeeded }} />}
              {f.failedElsewhere > 0 && <i className="au-seg-else" style={{ flexGrow: f.failedElsewhere }} />}
              {f.attributedFailures > 0 && <i className="au-seg-mint" style={{ flexGrow: f.attributedFailures }} />}
            </div>
          ) : <span className="au-source-none">no swaps</span>}
          <span className="au-source-n">{n(f.swaps)}</span>
        </div>
      ))}
      <div className="au-legend" data-testid="audit-legend">
        <span><i className="au-seg-ok" />{n(verdict.ok)} succeeded</span>
        <span><i className="au-seg-else" />{n(verdict.failedElsewhere)} failed elsewhere</span>
        <span><i className="au-seg-mint" />{n(verdict.blamed)} caused by this mint</span>
      </div>
    </div>
  )
}

/** Deposits and withdrawals side by side, then success rate and average swap time in the same figure style. */
export function AuditDirections({ directions, avgSwapTime, verdict, days = 7 }: {
  directions: AuditDirectionFigure[]
  avgSwapTime?: string | null
  verdict?: AuditVerdict | null
  days?: 7 | 30
}) {
  const tile = verdict ? auditSuccessTile(verdict) : null
  const rate = tile?.value ?? null
  const caption = auditSuccessRateCaption(days)
  return (
    <div className="au-figures">
      <div className="au-dirs">
        {directions.map(d => (
          <div className="au-dir" key={d.key} data-tile={d.key}>
            <span className="au-dir-label">{d.label}<InfoTooltip text={d.tooltip} width={240} iconSize={11} label={`About ${d.label}`} /></span>
            {d.ok === null || d.total === null ? (
              <span className="au-dir-value au-dir-nodata">No data</span>
            ) : (<>
              <span className="au-dir-value">{d.ok.toLocaleString('en-US')} <small>of {d.total.toLocaleString('en-US')}</small></span>
              {d.total > 0 && (
                <div className="au-mini" aria-hidden="true">
                  {d.ok > 0 && <i className="au-seg-ok" style={{ flexGrow: d.ok }} />}
                  {d.failed > 0 && <i className="au-seg-fail" style={{ flexGrow: d.failed }} />}
                </div>
              )}
              {d.failed > 0 && <span className="au-dir-sub">{d.failed.toLocaleString('en-US')} failed</span>}
            </>)}
          </div>
        ))}
      </div>
      {(verdict || avgSwapTime) && (
        <div className="au-dirs au-dirs-metrics">
          {verdict && (
            <div
              className="au-dir au-dir-rate"
              data-testid="audit-success-rate"
              role="group"
              aria-label={`${caption}: ${rate}${tile?.sub ? `, ${tile.sub}` : ''}`}
            >
              <span className="au-dir-label">{caption}</span>
              <span className="au-dir-value">{rate}</span>
              {tile?.sub && <span className="au-dir-sub" data-testid="audit-success-all">{tile.sub}</span>}
            </div>
          )}
          {avgSwapTime && (
            <div className="au-dir" data-tile="avg" data-testid="audit-avg-swap" role="group" aria-label={`Average swap time: ${avgSwapTime}`}>
              <span className="au-dir-label">Average swap time</span>
              <span className="au-dir-value">{avgSwapTime}</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** AU1 (report 1216c, 2026-12-16): the tallest column in px; the chart sits beside the verdict, 84 px tall (it was 150). */
const BAR_MAX_PX = 84

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

/**
 * Swaps per day / per week (owner, 2026-11-26): a mouse hovering a column, a tap on it or keyboard focus shows that
 * column's figures above it and dims the others. A tap elsewhere, a second tap on the same column or Escape closes it.
 * The readout is aria-hidden: each column's aria-label already says the same.
 */
function useColumnReadout() {
  const [active, setActive] = useState<number | null>(null)
  const [touch, setTouch] = useState(false)
  const rootRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!touch || active === null) return
    const outside = (e: PointerEvent) => {
      if (rootRef.current && e.target instanceof Node && rootRef.current.contains(e.target)) return
      setActive(null); setTouch(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [touch, active])
  const rootProps = {
    ref: rootRef,
    'data-active': active !== null ? 'true' : undefined,
    onPointerLeave: (e: React.PointerEvent) => { if (e.pointerType === 'mouse' && !touch) setActive(null) },
  }
  const columnProps = (i: number) => ({
    tabIndex: 0,
    'data-on': active === i ? 'true' : undefined,
    onPointerEnter: (e: React.PointerEvent) => { if (e.pointerType === 'mouse') { setTouch(false); setActive(i) } },
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse') return
      setTouch(true)
      setActive(a => (a === i ? null : i))
    },
    onFocus: () => setActive(i),
    onBlur: () => { if (!touch) setActive(null) },
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Escape') setActive(null) },
  })
  return { active, rootProps, columnProps }
}

/** The figures of one column, above it; pinned to the edge for the first and last column so it stays in the panel. */
function ColumnReadout({ i, n, title, rows }: { i: number; n: number; title: string; rows: Array<{ cls: string; text: string }> }) {
  const align = n > 2 && i === 0 ? 'start' : n > 2 && i === n - 1 ? 'end' : 'mid'
  return (
    <div className={`au-day-tip au-day-tip-${align}`} aria-hidden="true" data-testid="audit-day-readout">
      <span className="au-day-tip-title">{title}</span>
      {rows.map(r => <span key={r.cls} className="au-day-tip-row"><i className={r.cls} />{r.text}</span>)}
    </div>
  )
}

/** MintRadar's own count of the stored swaps per UTC day. Nothing renders while no day has a swap. Shown on the 7-day view. */
export function AuditDays({ daily, today }: { daily: AuditDay[]; today?: string }) {
  const { active, rootProps, columnProps } = useColumnReadout()
  const max = Math.max(0, ...daily.map(d => d.ok + d.failed))
  if (max === 0) return null
  const unit = BAR_MAX_PX / max
  return (
    <div className="au-days-wrap" data-testid="audit-days">
      <div className="au-days-title">Swaps per day</div>
      <div className="au-days" {...rootProps}>
        {daily.map((d, i) => {
          const t = new Date(`${d.day}T00:00:00Z`)
          const label = `${WEEKDAYS[t.getUTCDay()]} ${t.getUTCDate()} ${DATE_MONTHS[t.getUTCMonth()]}`
          const count = d.ok + d.failed
          return (
            <div className={`au-day${d.day === today ? ' is-today' : ''}`} key={d.day} role="img" aria-label={`${label}${d.day === today ? ' (today)' : ''}: ${d.ok} succeeded, ${d.failed} failed`} {...columnProps(i)}>
              {active === i && (
                <ColumnReadout i={i} n={daily.length} title={label} rows={[
                  { cls: 'au-seg-ok', text: `${d.ok} succeeded` },
                  { cls: 'au-seg-fail', text: `${d.failed} failed` },
                ]} />
              )}
              <span className="au-day-count">{count > 0 ? count : ''}</span>
              <div className="au-day-col">
                {d.failed > 0 && <i className="au-seg-fail" style={{ height: `${Math.max(2, d.failed * unit)}px` }} />}
                {d.ok > 0 && <i className="au-seg-ok" style={{ height: `${Math.max(2, d.ok * unit)}px` }} />}
              </div>
              <span className="au-day-label">{WEEKDAYS[t.getUTCDay()]}</span>
            </div>
          )
        })}
      </div>
      <div className="au-legend au-legend-small">
        <span><i className="au-seg-ok" />succeeded</span>
        <span><i className="au-seg-fail" />failed, any cause</span>
      </div>
    </div>
  )
}

function weekStack(w: AuditCzWeek): { ok: number; elsewhere: number; blamed: number; split: boolean } {
  if (w.succeeded !== null && w.failedElsewhere !== null) {
    return { ok: w.succeeded, elsewhere: w.failedElsewhere, blamed: w.attributedFailures, split: true }
  }
  if (w.failed !== null) {
    return { ok: Math.max(0, w.swaps - w.failed), elsewhere: w.failed, blamed: 0, split: false }
  }
  return { ok: Math.max(0, w.swaps - w.attributedFailures), elsewhere: 0, blamed: w.attributedFailures, split: true }
}

/**
 * The newest four weekly windows (cashu.info's stored 7-day windows, IMF's swaps added), shown on the 30-day view.
 * Only weeks that exist are drawn — missing weeks are not shown as empty columns.
 */
export function AuditWeeks({ weeks, note }: { weeks: AuditCzWeek[]; note: string }) {
  const { active, rootProps, columnProps } = useColumnReadout()
  const shown = auditWeeksForChart(weeks)
  const stacks = shown.map(weekStack)
  const max = Math.max(0, ...stacks.map(s => s.ok + s.elsewhere + s.blamed))
  if (shown.length === 0 || max === 0) return null
  const unit = BAR_MAX_PX / max
  const hasSplit = stacks.some(s => s.split)
  return (
    <div className="au-days-wrap au-weeks-wrap" data-testid="audit-weeks">
      <div className="au-days-title">Swaps per week <span>{note}</span></div>
      <div className="au-days au-weeks" style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }} {...rootProps}>
        {shown.map((w, i) => {
          const s = stacks[i]!
          const label = auditWeekLabel(w.start, w.end)
          const count = s.ok + s.elsewhere + s.blamed
          const aria = s.split
            ? `${label}: ${s.ok} succeeded, ${s.elsewhere} failed elsewhere, ${s.blamed} caused by this mint`
            : `${label}: ${s.ok} succeeded, ${s.elsewhere} failed`
          return (
            <div className="au-day" key={`${w.start}-${w.end}`} role="img" aria-label={aria} {...columnProps(i)}>
              {active === i && (
                <ColumnReadout i={i} n={shown.length} title={label} rows={s.split ? [
                  { cls: 'au-seg-ok', text: `${s.ok.toLocaleString('en-US')} succeeded` },
                  { cls: 'au-seg-else', text: `${s.elsewhere.toLocaleString('en-US')} failed elsewhere` },
                  { cls: 'au-seg-mint', text: `${s.blamed.toLocaleString('en-US')} caused by this mint` },
                ] : [
                  { cls: 'au-seg-ok', text: `${s.ok.toLocaleString('en-US')} succeeded` },
                  { cls: 'au-seg-fail', text: `${s.elsewhere.toLocaleString('en-US')} failed` },
                ]} />
              )}
              <span className="au-day-count">{count > 0 ? count.toLocaleString('en-US') : ''}</span>
              <div className="au-day-col">
                {s.split ? (
                  <>
                    {s.blamed > 0 && <i className="au-seg-mint" style={{ height: `${Math.max(2, s.blamed * unit)}px` }} />}
                    {s.elsewhere > 0 && <i className="au-seg-else" style={{ height: `${Math.max(2, s.elsewhere * unit)}px` }} />}
                    {s.ok > 0 && <i className="au-seg-ok" style={{ height: `${Math.max(2, s.ok * unit)}px` }} />}
                  </>
                ) : (
                  <>
                    {s.elsewhere > 0 && <i className="au-seg-fail" style={{ height: `${Math.max(2, s.elsewhere * unit)}px` }} />}
                    {s.ok > 0 && <i className="au-seg-ok" style={{ height: `${Math.max(2, s.ok * unit)}px` }} />}
                  </>
                )}
              </div>
              <span className="au-day-label">{label}</span>
            </div>
          )
        })}
      </div>
      <div className="au-legend au-legend-small">
        <span><i className="au-seg-ok" />succeeded</span>
        {hasSplit ? (
          <>
            <span><i className="au-seg-else" />failed elsewhere</span>
            <span><i className="au-seg-mint" />caused by this mint</span>
          </>
        ) : (
          <span><i className="au-seg-fail" />failed, any cause</span>
        )}
      </div>
    </div>
  )
}

/**
 * A swap duration ("4 h 48 min", "2 d 3 h") whose value-and-unit pairs never split: on phones the narrow cell may wrap at the
 * space BETWEEN pairs ("4 h" / "48 min"), not inside one. The text stays exactly the formatted string.
 */
function DurationText({ text }: { text: string }) {
  const pairs = text.match(/\d+ [a-z]+/g)
  if (!pairs || pairs.length < 2 || pairs.join(' ') !== text) return <>{text}</>
  return <>{pairs.map((p, i) => <Fragment key={i}>{i > 0 ? ' ' : null}<span className="audit-dur-pair">{p}</span></Fragment>)}</>
}

/** A line-break opportunity after each "_" ("mint_quote" wraps as "mint_" / "quote", never inside a word); no <wbr> text is added. */
function breakAfterUnderscore(text: string): ReactNode {
  return text.split('_').map((part, i, all) => <Fragment key={i}>{part}{i < all.length - 1 ? <>_<wbr /></> : null}</Fragment>)
}

/**
 * The State cell text of a swap row: the state (or the grey-row wording) and, for a row that is not OK, the failure
 * text as an InfoTooltip on it and as visually hidden text (a title is not available on touch or to screen readers).
 * Plain text only.
 */
export function AuditStateText({ row: s }: { row: AuditSwapRow }) {
  const tip = auditCzStateTitle(s)
  // "Succeeded" for cashu.info's OK (2026-11-19 redesign); any other state stays the source's word, its stage in plain
  // words ("failed at Lightning quote", T4 2026-11-22), the source's stage code kept in data-stage.
  const text = s.neutral === 'limits' || s.neutral === 'balance' ? AUDIT_CZ_NEUTRAL_TEXT[s.neutral]
    : s.state === 'OK' ? 'Succeeded'
    : <>{breakAfterUnderscore(s.state)}{s.stage ? <>{' '}<span data-stage={s.stage}>{auditCzStageText(s.stage)}</span></> : null}</>
  return (
    <>
      {tip ? <InfoTooltip text={tip} width={240}><span>{text}</span></InfoTooltip> : text}
      {s.reason ? <>{' '}<span className="sr-only">{s.reason}</span></> : null}
    </>
  )
}

// `short`: the chip text on phones of 420px and less (M4, UI/UX report 2026-11-22: "All · In · Out · Failed"; the full
// set was 364px in a 320px row and hid "Failed"). Drawn by CSS from data-short; the full word stays in the text (and the
// accessible name "In Deposits 2" still starts with what is seen).
const FILTERS: ReadonlyArray<{ key: AuditSwapFilter; label: string; short?: string }> = [
  { key: 'all', label: 'All' },
  // AU3 (owner-approved review 2026-12-16): the same words as on desktop; only "Withdrawals" is cut to "Withdr." to fit 320 px.
  { key: 'deposits', label: 'Deposits' },
  { key: 'withdrawals', label: 'Withdrawals', short: 'Withdr.' },
  { key: 'failed', label: 'Failed' },
]

/** One list of the stored swaps of the selected period with a filter (was two tables behind a From / To switch). */
export function AuditSwapList({ rows, now, days = 7 }: { rows: AuditSwapRow[]; now: number; days?: 7 | 30 }) {
  const [filter, setFilter] = useState<AuditSwapFilter>('all')
  const [expanded, setExpanded] = useState(false)
  if (rows.length === 0) return <p className="audit-cz-muted" data-testid="audit-swaps-empty">No swaps collected in the last {days} days.</p>
  const byFilter = filterAuditSwaps(rows, filter)
  const filtered = byFilter
  // Two audits: every row names its own, beside the time (its own column on wide screens, by CSS).
  const tagged = rows.some(r => r.audit !== undefined)
  const shown = expanded ? filtered : filtered.slice(0, ROWS_DEFAULT)
  return (
    <div className="au-swaps" data-testid="audit-swap-list">
      <div className="au-chips-wrap">
        <div className="au-chips" role="group" aria-label="Filter swaps">
          {FILTERS.map(f => (
            <button key={f.key} type="button" className="au-chip" aria-pressed={filter === f.key} onClick={() => { setFilter(f.key); setExpanded(false) }}>
              {f.short ? <span className="au-chip-label" data-short={f.short}>{f.label}</span> : f.label} <span className="au-chip-n">{filterAuditSwaps(rows, f.key).length}</span>
            </button>
          ))}
        </div>
      </div>
      {filtered.length === 0 ? (
        <p className="audit-cz-muted" data-testid="audit-swaps-none">No swaps match this filter.</p>
      ) : (
        <div className="audit-swaps-table-wrap" tabIndex={0} role="group" aria-label={`Swaps of the last ${days} days (scrollable)`}>
          <table className={`audit-swaps-table au-table${tagged ? ' au-tagged' : ''}`}>
            <colgroup><col className="au-w-when" /><col className="au-w-res" /><col className="au-w-swap" /><col className="au-w-amt" /><col className="au-w-fee" /><col className="au-w-dur" /></colgroup>
            <thead>
              {/* AU2 (report 1216c, 2026-12-16): fixed column shares, the result read first, "Direction" and "Other mint" one
                  column ("Withdrawal to antifiat.cash"), the numbers last and right-aligned, the fee with its unit. */}
              <tr><th className="au-col-when"><span className="au-when">When</span>{tagged && <span>Audit</span>}</th><th className="au-col-res">Result</th><th className="au-col-swap">Swap</th><th className="au-num au-col-amt">Amount</th><th className="au-num au-col-fee">Fee</th><th className="au-num au-col-dur">Time</th></tr>
            </thead>
            <tbody>
              {shown.map(s => {
                const at = s.createdAt ? new Date(s.createdAt) : null
                return (
                  <tr key={s.swapId} className={s.state === 'OK' ? '' : s.neutral ? 'audit-swap-row-neutral' : 'au-row-fail'} {...(s.neutral === 'limits' || s.neutral === 'balance' ? { title: AUDIT_CZ_NEUTRAL_TITLE[s.neutral] } : {})}>
                    <td className="au-col-when">{at ? <time className="au-when" dateTime={at.toISOString()} title={formatDateTimeUtc(at)}>{formatTimeAgo(at, now)}</time> : <span className="au-when">—</span>}{s.audit && <span className="au-tag">{s.audit}</span>}</td>
                    <td className="au-col-res"><span className={`au-res ${s.state === 'OK' ? 'au-res-ok' : s.neutral ? 'au-res-neutral' : 'au-res-fail'}`}><AuditStateText row={s} /></span></td>
                    <td className="au-col-swap"><span className="au-swap-dir">{s.direction === 'to' ? 'Deposit' : 'Withdrawal'}<span className="au-swap-prep">{s.direction === 'to' ? ' from' : ' to'}</span></span>{' '}<span className="au-mono au-swap-host">{s.toUrl ? mintHostname(s.toUrl) : '—'}</span></td>
                    <td className="au-num au-col-amt">{s.amount !== null ? `${s.amount} sat` : '—'}</td>
                    <td className="au-num au-col-fee">{s.fee !== null ? `${s.fee} sat` : '—'}</td>
                    <td className="au-num au-col-dur">{s.timeTakenMs !== null ? <DurationText text={formatSwapDuration(s.timeTakenMs)} /> : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {filtered.length > ROWS_DEFAULT && (
        <button type="button" className="audit-swaps-show-all-btn" onClick={() => setExpanded(v => !v)}>
          {expanded ? 'Show fewer' : `Show all ${filtered.length} swaps`}
        </button>
      )}
    </div>
  )
}

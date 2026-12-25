// Mint Detail "Audit" tab: ONE panel for both audits, cashu.info and IMF (audit.imf.gg), and one list of their swaps
// (owner-approved mockup v4, 2026-12-24). Every figure is the sum of the two (utils/auditBoth.ts); the bars stay one per
// audit, and each swap of the list names its audit. Without IMF data the tab is cashu.info alone, as before.
// The queries (useAuditCz, useAuditImf) stay in MintDetail; this component holds the period switch and AuditSyncNote's
// wrap measurement.
import { useLayoutEffect, useRef, useState } from 'react'
import { InfoTooltip } from '@/components/InfoTooltip'
import { AuditVerdictBlock, AuditSources, AuditDirections, AuditDays, AuditWeeks, AuditSwapList } from '@/components/AuditCzCards'
import { openingPeriod, type AuditTabView } from '@/utils/auditBoth'
import { auditVerdictFromPeriod, auditDirectionsFromPeriod, auditAvgFromPeriod, auditSwapsForPeriod, auditSwapsSinceNote } from '@/utils/auditCz'
import { auditNoDataText, auditViewText } from '@/utils/tooltipTexts'

// ⓘ next to the "Audit stats" heading. A local component so the identical icon can be dropped into both the desktop
// header and the mobile heading.
function AuditSourceInfoIcon({ text }: { text: string }) {
  return <InfoTooltip className="md-audit-info" iconSize={11} width={230} about="Audit stats" text={text} />
}

// The cashu.info sync note in the Audit stats header ("· synced 17 min ago" / "· not updated recently"). The time
// is muted 12 px with a dotted underline (the look of the former "fetched … ago" line of Fees & limits) and its tooltip gives the
// exact sync time. When the note does not fit after the source ⓘ it wraps onto the next line and its leading "·" is
// hidden: the dot keeps its place in the layout (so the note never jumps back up once the dot is gone) and the note
// is shifted left by the dot's width with a transform, which does not change the layout, so the text starts at the
// left edge of the line.
function AuditSyncNote({ note, testId }: { note: { text: string; stale: boolean; tip: string | null }; testId: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [wrapped, setWrapped] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current
    const row = el?.parentElement
    const prev = el?.previousElementSibling as HTMLElement | null | undefined
    const dot = el?.querySelector<HTMLElement>('.md-audit-sync-sep')
    if (!el || !row || !prev || !dot) return
    const check = () => {
      const rowBox = row.getBoundingClientRect()
      if (rowBox.width === 0) return // the other (hidden) header
      const rowCs = getComputedStyle(row)
      el.style.setProperty('--md-sync-sep', `${dot.getBoundingClientRect().width}px`)
      const prevRight = prev.getBoundingClientRect().right + (parseFloat(getComputedStyle(prev).marginRight) || 0)
      const free = rowBox.right - (parseFloat(rowCs.paddingRight) || 0) - (parseFloat(rowCs.borderRightWidth) || 0) - prevRight - (parseFloat(rowCs.columnGap) || 0)
      setWrapped(el.getBoundingClientRect().width > free + 0.5)
    }
    check()
    const ro = new ResizeObserver(check)
    ro.observe(row)
    return () => ro.disconnect()
  }, [note.text])
  return (
    <span ref={ref} className={`md-audit-sync${note.stale ? ' md-audit-sync-stale' : ''}${wrapped ? ' md-audit-sync-wrapped' : ''}`} data-testid={testId}>
      <span className="md-audit-sync-sep" aria-hidden={wrapped || undefined}>·{' '}</span>
      {note.tip
        ? <InfoTooltip className="md-audit-sync-time" width={230} text={note.tip}>{note.text}</InfoTooltip>
        : <span>{note.text}</span>}
    </span>
  )
}

export interface AuditTabProps {
  loading: boolean
  /** Both audits of this mint; null when neither has tested it. */
  view: AuditTabView | null
  now: number
}

export function AuditTab({ loading, view, now }: AuditTabProps) {
  if (loading) {
    return <div className="md-audit-loading" style={{fontSize:13,color:'var(--text3)',fontFamily:'var(--font-body)'}} role="status">Loading audit data…</div>
  }
  if (view === null) {
    return (
      <div className="md-panel">
        <div className="md-audit-header">
          <span className="md-panel-title" style={{marginBottom:0}}>Audit stats</span>
          <AuditSourceInfoIcon text={auditNoDataText()} />
        </div>
        <div style={{fontSize:13,color:'var(--text3)',fontFamily:'var(--font-body)'}}>No audit data available for this mint.</div>
      </div>
    )
  }
  return <AuditTabBody view={view} now={now} />
}

function AuditTabBody({ view, now }: { view: AuditTabView; now: number }) {
  // Opens on 7 days, or on 30 when nothing happened in the last 7: an empty week hid that all older swaps had failed.
  const [period, setPeriod] = useState<7 | 30>(() => openingPeriod(view))
  const has30 = view.d30 !== null
  const days: 7 | 30 = period === 30 && has30 ? 30 : 7
  const selected = days === 30 ? view.d30 : view.d7
  const verdict = selected ? auditVerdictFromPeriod(selected.sum) : null
  const hasDays = view.daily.some(d => d.ok + d.failed > 0)
  const hasWeeks = view.weeks.some(w => w.swaps > 0)
  const swapRows = auditSwapsForPeriod(view.swaps, days, now)
  const swapsSinceNote = auditSwapsSinceNote(view.swapsSince, days, now)
  // AU1 (report 1216c, owner-approved 2026-12-16): ONE panel. Head: the title, the source, the sync time and the 7 / 30 days
  // switch on the right. Body: the verdict, its bars and legend on the left; the small Swaps per day (7 days) or Swaps per
  // week (30 days) chart on the right. Then the four figures as one strip and the links to the sources. Phones: stacked,
  // the figures 2 x 2.
  const today = new Date(now).toISOString().slice(0, 10)
  const chart = days === 7
    ? (hasDays ? <AuditDays daily={view.daily} today={today} /> : null)
    : (hasWeeks ? <AuditWeeks weeks={view.weeks} note={view.hasImf ? 'Last four 7-day windows' : 'Last four stored 7-day windows from cashu.info'} /> : null)
  const via = [view.hasCz && 'cashu.info', view.hasImf && 'IMF'].filter(Boolean).join(' and ')
  return (
    <div className="md-audit">
      <section className="md-panel md-audit-one" aria-labelledby="md-audit-title" data-testid="audit-panel">
        <div className="md-audit-head">
          <div className="md-audit-header md-audit-header-main">
            <h2 className="md-panel-title" id="md-audit-title">Audit stats</h2>
            <span className="md-audit-via">via {via}</span>
            <AuditSourceInfoIcon text={auditViewText()} />
            {view.syncNote && <AuditSyncNote note={view.syncNote} testId="audit-cz-sync" />}
          </div>
          <div className="md-audit-period" data-testid="audit-period-switch">
            <div className="md-seg" role="group" aria-label="Period">
              <button type="button" className={days === 7 ? 'on' : ''} aria-pressed={days === 7} onClick={() => setPeriod(7)}>7 days</button>
              <button type="button" className={days === 30 ? 'on' : ''} aria-pressed={days === 30} disabled={!has30} onClick={() => setPeriod(30)}>30 days</button>
            </div>
          </div>
        </div>
        {!has30 && <p className="audit-cz-muted md-audit-period-note" data-testid="audit-period-missing">30-day swap figures are not stored yet.</p>}
        <div className={`md-audit-body${chart ? '' : ' no-chart'}`}>
          <div className="md-audit-verdict">
            {verdict && <AuditVerdictBlock verdict={verdict} days={days} />}
            {verdict && selected && <AuditSources verdict={verdict} sources={selected.sources} />}
          </div>
          {chart && <div className="md-audit-chart" aria-label={days === 7 ? 'Swaps per day' : 'Swaps per week'} role="group">{chart}</div>}
        </div>
        {/* No totals sent (selected null): the tiles stay, a side without numbers says "No data". */}
        <AuditDirections directions={selected ? auditDirectionsFromPeriod(selected.sum) : view.directions} avgSwapTime={selected ? auditAvgFromPeriod(selected.sum) : null} verdict={verdict} days={days} />
        {(view.czHref || view.imfHref) && (
          <p className="md-audit-src">
            {view.czHref && <a href={view.czHref} target="_blank" rel="noopener noreferrer" className="audit-external-link">Open this mint on cashu.info</a>}
            {view.imfHref && <a href={view.imfHref} target="_blank" rel="noopener noreferrer" className="audit-external-link">Open this mint on audit.imf.gg</a>}
          </p>
        )}
      </section>

      <section className="md-panel md-audit-swaps" aria-labelledby="md-audit-swaps-title">
        <h2 id="md-audit-swaps-title" className="md-panel-title">
          Recent swaps
          {swapsSinceNote && <span className="md-audit-swaps-since" data-testid="audit-swaps-since">{swapsSinceNote}</span>}
        </h2>
        <AuditSwapList key={days} rows={swapRows} now={now} days={days} />
      </section>
    </div>
  )
}

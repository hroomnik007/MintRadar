import { useMemo, useState, type MouseEvent, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowUpRight, Check, Link2 } from 'lucide-react'
import { useKnownMints } from '@/hooks/useKnownMints'
import { useMonthlyReport, ReportNotFoundError, type MonthlyReport as Report, type ReportMintRef } from '@/hooks/useMonthlyReports'
import { useDocumentMeta } from '@/hooks/useDocumentMeta'
import { monthlyReportMeta, MONTHLY_REPORT_NOT_FOUND_TITLE } from '@/utils/pageMeta'
import { computeDuplicateMintNames, displayName } from '@/utils/mintFormatting'
import { isReportMonth, monthLabel, monthName, monthShort, dayMonth, frozenDate, formatOutage, signed, softwareLineDelta, moverWhy, mergeUpgrades } from '@/utils/monthlyReport'
import { scoreRulesNote } from '@/utils/methodology'
import { keepInView } from '@/utils/keepInView'
import { njumpNaddrUrl } from '@/utils/nostrLinks'
import { MintFavicon } from '@/components/mint/MintFavicon'
import { InfoTooltip } from '@/components/InfoTooltip'
import { SectionTabs } from '@/components/layout/SectionTabs'
import { useIsMobile } from '@/hooks/useIsMobile'
import { UptimeBars } from '@/components/mint/UptimeBars'
import { LoadError, LoadingNote } from '@/components/LoadError'
import { NetworkDailyChart, ScoreSpark, dailyAxisFloor, type ChartEvent } from '@/components/reports/ReportCharts'
import { NUT_NAMES } from '@/constants/nuts'
import './Reports.css'

// One frozen monthly report, /reports/YYYY-MM (owner-approved mockups ~/Claude/refs/mintradar-reports-mockup-1129 and,
// for the layout of 2026-12-01, ~/Claude/refs/mintradar-report-polish-1201; docs/claude/monthly-reports.md). Order: the
// month, the month in four figures against the previous one and the month in short (jump links); the
// network's days; who came and went beside the score movers; longest outages; failed payments; software; NUTs beside
// reviews; the mints silent all month; the pager. Nothing here is live: the page shows the stored document. Stats is the
// live page.

/** Upgrades and payment rows shown on a phone before "Show all" (R3). */
const ROWS_ON_PHONE = 5
/** Movers each way and reviewed mints shown before "Show all", on every width. */
const TOP_ROWS = 3

const REPORT_ERROR = 'Could not load the report. Please try again.'

type Namer = (m: ReportMintRef) => { name: string; iconUrl: string | null }

/** "Show all N …", then "Show less" (as on Stats); after the collapse the button stays on screen. */
function ShowAllButton({ open, setOpen, count, noun }: { open: boolean; setOpen: (v: boolean) => void; count: number; noun: string }) {
  return (
    <button type="button" className="rp-allbtn" aria-expanded={open} onClick={e => {
      setOpen(!open)
      if (open) keepInView(e.currentTarget)
    }}>{open ? 'Show less' : `Show all ${count} ${noun}`}</button>
  )
}

function MintName({ m, namer }: { m: ReportMintRef; namer: Namer }) {
  const { name, iconUrl } = namer(m)
  return (
    <span className="rp-mint">
      <MintFavicon url={m.url} name={name} iconUrl={iconUrl} size={26} radius={6} />
      <Link to={`/mint/${encodeURIComponent(m.url)}`} className="rp-mint-link">{name}</Link>
    </span>
  )
}

export default function MonthlyReport() {
  const { month = '' } = useParams()
  const valid = isReportMonth(month)
  const { data, isPending, error, refetch } = useMonthlyReport(month, valid)
  const notFound = !valid || error instanceof ReportNotFoundError
  const meta = valid ? monthlyReportMeta(month) : null
  useDocumentMeta(
    notFound || !meta ? MONTHLY_REPORT_NOT_FOUND_TITLE : meta.title,
    notFound || !meta ? undefined : meta.description,
    notFound ? { notFound: true, noindex: true } : undefined,
  )

  const { data: known } = useKnownMints()
  const namer = useMemo<Namer>(() => {
    const list = known ?? []
    const dup = computeDuplicateMintNames(list)
    const byUrl = new Map(list.map(k => [k.url, k]))
    return (m: ReportMintRef) => {
      const k = byUrl.get(m.url)
      return { name: displayName({ name: m.name, url: m.url }, dup), iconUrl: k?.iconUrl ?? null }
    }
  }, [known])

  if (notFound) {
    return (
      <div className="rp-page">
        <div className="rp-wrap">
          <nav className="rp-crumb" aria-label="Breadcrumb"><Link to="/stats">Stats</Link> / <Link to="/reports">Monthly reports</Link></nav>
          <h1 className="rp-h1-small">There is no report for {valid ? monthLabel(month) : 'this address'}</h1>
          <p className="rp-lede">A report is made when a month has ended. <Link to="/reports">See all monthly reports</Link> or <Link to="/stats">today's numbers on Stats</Link>.</p>
        </div>
      </div>
    )
  }
  if (error) return <div className="rp-page"><div className="rp-wrap rp-state"><LoadError message={REPORT_ERROR} onRetry={() => { void refetch() }} /></div></div>
  if (isPending || !data) return <div className="rp-page"><div className="rp-wrap rp-state"><LoadingNote /></div></div>

  return <ReportBody r={data.report} naddr={data.naddr} newer={data.newerMonth} older={data.olderMonth} namer={namer} />
}


/** A jump link of "the month in short": scrolls to its panel and moves focus to the panel's heading (the URL keeps no
 *  hash: the route is the report). */
function jumpTo(e: MouseEvent<HTMLAnchorElement>, id: string) {
  const h = document.getElementById(id)
  if (!h) return
  e.preventDefault()
  const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ;(h.closest('section') ?? h).scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' })
  h.focus({ preventScroll: true })
}

interface Headline { id: string; tone: 'bad' | 'warn' | 'good' | ''; label: string; text: ReactNode; value: ReactNode }

/** The month in short (point 2): one line per section that has news, each a link to its panel. */
function headlines(r: Report, nameOf: (m: ReportMintRef) => string, prevLabel: string): Headline[] {
  const out: Headline[] = []
  const o = r.outages[0]
  if (o) out.push({ id: 'rp-outages', tone: 'bad', label: 'Outage', value: formatOutage(o.longestMs),
    text: <><b>{nameOf(o)}</b> stopped answering on {dayMonth(o.startedAt)}{o.ongoing ? ' and was still down at the month’s end' : ''}</> })
  if (r.payments && r.payments.failedPct !== null && r.payments.total > 0) out.push({ id: 'rp-pay', tone: r.payments.failedPct >= 10 ? 'bad' : 'warn', label: 'Payments',
    value: `${r.payments.failedPct}%`,
    text: <><b>{r.payments.blamed.toLocaleString('en-US')} of {r.payments.total.toLocaleString('en-US')}</b> payments failed on the mint</> })
  if (r.movers && (r.movers.rose.length > 0 || r.movers.fell.length > 0)) {
    const { rose, fell } = r.movers
    const lo = fell.length ? Math.min(...fell.map(m => m.delta)) : 0
    const hi = rose.length ? Math.max(...rose.map(m => m.delta)) : 0
    const names = (ms: typeof rose, d: number) => ms.filter(m => m.delta === d).map((m, i, a) => <span key={m.url}>{i > 0 ? (i === a.length - 1 ? ' and ' : ', ') : ''}<b>{nameOf(m)}</b></span>)
    out.push({ id: 'rp-movers', tone: fell.length ? 'warn' : 'good', label: 'Scores',
      text: <>{fell.length > 0 && <>{names(fell, lo)} fell most</>}{fell.length > 0 && rose.length > 0 && ', '}{rose.length > 0 && <>{names(rose, hi)} rose most</>}</>,
      value: <>{fell.length > 0 && <span className="is-down">{signed(lo)}</span>}{fell.length > 0 && rose.length > 0 && ' / '}{rose.length > 0 && <span className="is-up">{signed(hi)}</span>}</> })
  }
  const fresh = r.software.lines.find(l => l.prevNewest)
  const moved = r.software.lines.find(l => { const d = softwareLineDelta(l); return d !== null && d !== 0 })
  if (fresh) out.push({ id: 'rp-sw', tone: '', label: 'Software', value: `${fresh.onLine} of ${fresh.total}`,
    text: <>{fresh.label} <b>{fresh.line}</b> is new this month: {fresh.onLine} of {fresh.total} {fresh.label} mints run it</> })
  else if (moved) { const d = softwareLineDelta(moved)!; out.push({ id: 'rp-sw', tone: '', label: 'Software', value: `${moved.onLine} of ${moved.total}`,
    text: <>{moved.onLine} of {moved.total} {moved.label} mints run <b>{moved.line}</b>, {signed(d)} since {prevLabel}</> }) }
  const nut = r.nuts.changes && r.nuts.changes.length > 0 ? [...r.nuts.changes].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0] : undefined
  if (nut) {
    const key = `NUT-${nut.nut.padStart(2, '0')}`
    out.push({ id: 'rp-nuts', tone: nut.delta > 0 ? 'good' : 'bad', label: 'NUTs', value: <span className={nut.delta > 0 ? 'is-up' : 'is-down'}>{signed(nut.delta)}</span>,
      text: <>{Math.abs(nut.delta)} {nut.delta > 0 ? 'more' : 'fewer'} {Math.abs(nut.delta) === 1 ? 'mint supports' : 'mints support'} <b>{key}</b>{NUT_NAMES[key] ? `, ${NUT_NAMES[key]!.toLowerCase()}` : ''}</> })
  }
  if (r.reviews.newCount > 0) {
    const top = r.reviews.byMint[0]
    out.push({ id: 'rp-rev', tone: '', label: 'Reviews', value: String(r.reviews.newCount),
      text: <>{r.reviews.newCount} new {r.reviews.newCount === 1 ? 'review' : 'reviews'}{top ? <>, most for <b>{nameOf(top)}</b> ({top.count})</> : null}</> })
  }
  return out
}

function ReportBody({ r, naddr, newer, older, namer }: { r: Report; naddr: string | null; newer: string | null; older: string | null; namer: Namer }) {
  const [showSilent, setShowSilent] = useState(false)
  const [copied, setCopied] = useState(false)
  const [allUpgrades, setAllUpgrades] = useState(false)
  const [allMovers, setAllMovers] = useState(false)
  const [allReviews, setAllReviews] = useState(false)
  const [allPayments, setAllPayments] = useState(false)
  const isMobile = useIsMobile()
  const name = monthName(r.month)
  const prevLabel = r.prevMonth ? monthName(r.prevMonth) : ''
  const nostrUrl = njumpNaddrUrl(naddr)
  const p = r.baseline ? null : r.prev
  const nameOf = (m: ReportMintRef) => namer(m).name
  // NUT counts read as "48 of 48": the denominator is the live mints whose NUT list is known at month end.
  const nutsKnown = typeof r.nuts.known === 'number' ? r.nuts.known : null
  const nutOf = (c: number) => (nutsKnown === null ? String(c) : `${c} of ${nutsKnown}`)
  // One row per mint, with its software in its own column (owner 2026-12-01, point 8).
  const upgrades = mergeUpgrades(r.software.upgrades)
  // The sent / received column only when at least one row has the counts (stored since 2026-11-22).
  const hasSentReceived = r.payments?.rows.some(x => x.sent !== null && x.received !== null) ?? false
  // Point 6: how many of the most-failing mints were up nearly all month (answering is not paying).
  const payUp = r.payments ? r.payments.rows.filter(x => x.uptimePct !== null && x.uptimePct >= 99.5).length : 0
  const copy = () => {
    const url = `https://mintradar.org/reports/${r.month}`
    navigator.clipboard.writeText(url).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 2000) }).catch(() => {})
  }
  const dayReadouts = (days: ReadonlyArray<number | null>) => days.map((v, i) => ({
    date: dayMonth(`${r.month}-${String(i + 1).padStart(2, '0')}T00:00:00Z`),
    text: v === null ? 'no checks' : `${v}% uptime`,
  }))
  const heads = headlines(r, nameOf, prevLabel)
  // Point 4: the starts of the three longest outages that began inside the month, under the day axis.
  const events: ChartEvent[] = r.outages.slice(0, 3)
    .filter(o => o.startedAt >= r.start && o.startedAt < r.end)
    .map(o => ({ day: new Date(o.startedAt).getUTCDate(), date: dayMonth(o.startedAt), text: `${nameOf(o)}, down ${formatOutage(o.longestMs)}` }))
  const days = r.network.daily.length
  // R2: the month in four figures, each with its change against the month before. Uptime and score compare the same mints
  // (2026-12-28): the plain averages moved mostly because mints that stopped answering left them.
  const same = p ? r.same ?? null : null
  const figure = (label: ReactNode, cur: number | null, change: readonly [number | null | undefined, number | null | undefined], unit = '', digits = 0) => {
    const [now, before] = change
    const d = typeof now === 'number' && typeof before === 'number' ? Math.round((now - before) * 10 ** digits) / 10 ** digits : null
    return (
      <div className="rp-kpi">
        <dt>{label}</dt>
        <dd>
          <span className="rp-kpi-v">{cur === null ? '—' : cur}{cur !== null && unit && <small>{unit}</small>}</span>
          {p && d !== null && (
            <span className="rp-kpi-d">{d === 0
              ? `same as in ${prevLabel}`
              : <><b className={d > 0 ? 'is-up' : 'is-warn'}>{signed(d, digits)}{unit === '%' ? ' pt' : ''}</b> since {prevLabel}</>}</span>
          )}
        </dd>
      </div>
    )
  }
  // The score rules changed in one of the two compared months: said beside the average score and the movers.
  const rulesNote = r.baseline ? null : scoreRulesNote(r.month, r.prevMonth, monthName)
  const payRows = r.payments?.rows ?? []
  const payShown = isMobile && !allPayments ? payRows.slice(0, ROWS_ON_PHONE) : payRows
  const moversCut = r.movers !== null && (r.movers.rose.length > TOP_ROWS || r.movers.fell.length > TOP_ROWS)
  const upgradesShown = isMobile && !allUpgrades ? upgrades.slice(0, ROWS_ON_PHONE) : upgrades
  const sections = [
    { id: 'rp-sum', label: 'Summary' }, { id: 'rp-days', label: 'Uptime' }, { id: r.movers ? 'rp-movers' : 'rp-cw', label: r.movers ? 'Scores' : 'Mints' },
    { id: 'rp-pay', label: 'Payments' }, { id: 'rp-sw', label: 'Software' },
  ]
  const quiet = [...r.wentQuiet].sort((a, b) => b.offlineSince.localeCompare(a.offlineSince))
  const zero: string[] = []
  if (r.joined.length === 0) zero.push(`No new mint answered in ${name}.`)
  if (r.wentQuiet.length === 0) zero.push('No mint stopped answering for a week or more.')
  if (r.cameBack === null) zero.push('Came back: needs the month before; shown from the next report on.')
  else if (r.cameBack.length === 0) zero.push('No mint came back after a quiet month.')
  const swPrevTick = r.software.lines.some(l => softwareLineDelta(l) !== null && l.prevTotal)

  return (
    <div className="rp-page">
      <div className="rp-wrap">
        <div className="rp-top">
          <nav className="rp-crumb" aria-label="Breadcrumb"><Link to="/stats">Stats</Link> / <Link to="/reports">Monthly reports</Link> / {monthLabel(r.month)}</nav>
          <div className="rp-actions">
            <button type="button" className="rp-btn" onClick={copy}>{copied ? <Check size={16} aria-hidden="true" /> : <Link2 size={16} aria-hidden="true" />}{copied ? 'Link copied' : 'Copy link'}</button>
            {nostrUrl && <a className="rp-btn" href={nostrUrl} target="_blank" rel="noopener noreferrer"><ArrowUpRight size={16} aria-hidden="true" />Read on Nostr</a>}
          </div>
        </div>
        <h1 className="rp-month" id="rp-sum">{monthLabel(r.month)}<span className="sr-only">: monthly report on Cashu mints</span></h1>
        <p className="rp-frozen">{r.rebuilt ? 'Built from stored history' : 'Frozen'} on {frozenDate(r.frozenAt)}</p>
        {/* R3: on phones the page is over 6,000 px long. */}
        <SectionTabs sections={sections} label="Sections of this report" />
        <dl className="rp-kpis" aria-label={p ? `${name} against ${prevLabel}` : `${name} in four figures`}>
          {figure('Live mints', r.network.liveCount, [r.network.liveCount, p?.liveCount])}
          {figure('Average uptime', r.network.avgUptimePct, [same?.uptimePct, same?.prevUptimePct], '%', 1)}
          {figure('At 99.9% or better', r.network.mintsAt999, [same?.at999, same?.prevAt999])}
          {figure(rulesNote ? <>Average score<InfoTooltip text={rulesNote} about="the average score" iconSize={12} width={280} /></> : 'Average score', r.network.avgScore, [same?.score, same?.prevScore])}
        </dl>
        {same && <p className="rp-note">Changes in uptime and score compare the {same.count} mints that answered in both months.</p>}
        {r.baseline && <p className="rp-note">This is the first month of the archive, so there is no earlier month to compare with.</p>}
        {heads.length > 0 && (
          <ul className="rp-heads" aria-label={`${name} in short`}>
            {heads.map(h => (
              <li key={h.id}>
                <a href={`#${h.id}`} onClick={e => jumpTo(e, h.id)}>
                  <span className="rp-hk"><i className={`rp-dot${h.tone ? ` is-${h.tone}` : ''}`} aria-hidden="true" />{h.label}</span>
                  <span className="rp-ht">{h.text}</span>
                  <span className="rp-hv">{h.value}</span>
                </a>
              </li>
            ))}
          </ul>
        )}

        <section className="rp-panel" aria-labelledby="rp-days">
          <h2 id="rp-days" className="rp-pt" tabIndex={-1}>Uptime of live mints, day by day</h2>
          <p className="rp-pd">Average of the {r.network.liveCount} mints that answered. The axis starts at {dailyAxisFloor(r.network.daily)}%.</p>
          {(r.network.avgUptimePct !== null || events.length > 0) && (
            <p className="rp-legend">
              {r.network.avgUptimePct !== null && <span><i className="rp-legend-avg" aria-hidden="true" />{name} average, {r.network.avgUptimePct}%</span>}
              {events.length > 0 && <span><i className="rp-legend-ev" aria-hidden="true" />Start of one of the {events.length === 1 ? 'longest outages' : `${events.length} longest outages`}</span>}
            </p>
          )}
          <NetworkDailyChart daily={r.network.daily} label={`Average uptime per day, ${monthLabel(r.month)}`} average={r.network.avgUptimePct} events={events} />
        </section>

        <div className={`rp-grid2${r.movers ? '' : ' is-one'}`}>
          <section className="rp-panel rp-cw" aria-labelledby="rp-cw">
            <h2 id="rp-cw" className="rp-pt" tabIndex={-1}>Who came and went</h2>
            {r.joined.length > 0 && (
              <div className="rp-grp is-join">
                <h3 className="rp-lh"><span className="rp-n">{r.joined.length}</span> joined</h3>
                {r.joined.map(j => (
                  <div className="rp-row" key={j.url}>
                    <MintName m={j} namer={namer} />
                    <span className="rp-sub">First answered {dayMonth(j.firstSeen)}{j.version ? `, ${j.version}` : ''}</span>
                    {j.endScore !== null && <span className="rp-val"><span className="sr-only">Reliability Score at the month's end: </span>{j.endScore}<small aria-hidden="true">score</small></span>}
                  </div>
                ))}
              </div>
            )}
            {quiet.length > 0 && (
              <div className="rp-grp is-gone">
                <h3 className="rp-lh"><span className="rp-n">{quiet.length}</span> went quiet</h3>
                {quiet.map(q => (
                  <div className="rp-row" key={q.url}>
                    <MintName m={q} namer={namer} />
                    <span className="rp-sub">{q.offlineSince < r.start ? `Last answer ${dayMonth(q.offlineSince)}, silent all ${name}` : `No answer since ${dayMonth(q.offlineSince)}`}</span>
                    {q.endScore !== null && <span className="rp-val is-down"><span className="sr-only">Reliability Score at the month's end: </span>{q.endScore}<small aria-hidden="true">score</small></span>}
                  </div>
                ))}
              </div>
            )}
            {r.offlineAtEnd.length > 0 && (
              <div className="rp-grp is-end">
                <h3 className="rp-lh"><span className="rp-n">{r.offlineAtEnd.length}</span> down at the month&rsquo;s end, under 7 days</h3>
                {r.offlineAtEnd.map(o => (
                  <div className="rp-row" key={o.url}><MintName m={o} namer={namer} /><span className="rp-sub">No answer since {dayMonth(o.offlineSince)}</span></div>
                ))}
              </div>
            )}
            {r.cameBack && r.cameBack.length > 0 && (
              <div className="rp-grp is-back">
                <h3 className="rp-lh"><span className="rp-n">{r.cameBack.length}</span> came back</h3>
                {r.cameBack.map(c => <div className="rp-row" key={c.url}><MintName m={c} namer={namer} /></div>)}
              </div>
            )}
            {zero.map(z => <p className="rp-zero" key={z}>{z}</p>)}
          </section>

          {r.movers && (
            <section className="rp-panel" aria-labelledby="rp-movers">
              <h2 id="rp-movers" className="rp-pt" tabIndex={-1}>Score movers</h2>
              <p className="rp-pd">Changes of 10 points or more in the month’s average. The line is the daily score in {name}.</p>
              {rulesNote && <p className="rp-rules">{rulesNote} <Link to="/methodology#change-log">See what changed</Link></p>}
              {r.movers.rose.length === 0 && r.movers.fell.length === 0
                ? <p className="rp-empty">No mint's average score moved by 10 points or more.</p>
                : (['rose', 'fell'] as const).filter(side => r.movers![side].length > 0).map(side => (
                    <div key={side}>
                      <h3 className={`rp-mh is-${side}`}>{side === 'rose' ? 'Rose' : 'Fell'}</h3>
                      {r.movers![side].slice(0, allMovers ? undefined : TOP_ROWS).map(m => (
                        <div className="rp-mover" key={m.url}>
                          <MintName m={m} namer={namer} />
                          <span className="rp-sub">{m.prevScore} to {m.score}{moverWhy(m) && <span className="rp-why">{moverWhy(m)}</span>}</span>
                          <ScoreSpark daily={m.daily} direction={side === 'rose' ? 'up' : 'down'} />
                          <span className={`rp-md is-${side}`}>{signed(m.delta)}</span>
                        </div>
                      ))}
                    </div>
                  ))}
              {moversCut && <ShowAllButton open={allMovers} setOpen={setAllMovers} count={r.movers.rose.length + r.movers.fell.length} noun="mints" />}
            </section>
          )}
        </div>

        <section className="rp-panel" aria-labelledby="rp-outages">
          <h2 id="rp-outages" className="rp-pt" tabIndex={-1}>Longest outages</h2>
          <p className="rp-pd">One bar per day.</p>
          {r.outages.length === 0 && <p className="rp-empty">No live mint had an outage of two checks or more.</p>}
          {r.outages.map(o => (
            <div className="rp-outage" key={o.url}>
              <div className="rp-outage-name">
                <MintName m={o} namer={namer} />
                <span className={`rp-sub${o.ongoing ? ' is-still' : ''}`}>{o.ongoing ? `Since ${dayMonth(o.startedAt)}, still down` : `Longest from ${dayMonth(o.startedAt)}`}</span>
              </div>
              <UptimeBars days={o.daily} variant="wide" className="rp-outage-bars" readouts={dayReadouts(o.daily)} summaryHead={`Uptime per day, ${monthLabel(r.month)}`} />
              <span className="rp-val">{formatOutage(o.longestMs)}</span>
            </div>
          ))}
          {r.outages.length > 0 && days > 0 && (
            <div className="rp-dayaxis" aria-hidden="true">
              <span />
              <div>{[1, 8, 15, 22, days].map(d => <span key={d} style={{ left: `${((d - 0.5) / days) * 100}%` }}>{d === 1 ? `1 ${monthShort(r.month)}` : d}</span>)}</div>
              <span />
            </div>
          )}
        </section>

        <section className="rp-panel" aria-labelledby="rp-pay">
          <h2 id="rp-pay" className="rp-pt" tabIndex={-1}>Most failed payments</h2>
          {r.payments ? (
            <>
              <p className="rp-pd">Real payments between mints by the cashu.info auditor, {dayMonth(r.payments.from + 'T00:00:00Z')} to {dayMonth(r.payments.to + 'T00:00:00Z')}. Only failures caused by the mint are counted; sorted by their number.</p>
              {r.payments.failedPct !== null && (
                <p className="rp-fsum">
                  <strong className={r.payments.failedPct >= 10 ? 'is-down' : 'is-warn'}>{r.payments.failedPct}%</strong>
                  <span>failed on the mint: <b>{r.payments.blamed.toLocaleString('en-US')}</b> of <b>{r.payments.total.toLocaleString('en-US')}</b>{p?.paymentsFailedPct != null && <>, against {p.paymentsFailedPct}% in {prevLabel}</>}.</span>
                </p>
              )}
              {payUp >= 2 && (
                <p className="rp-insight">{payUp === r.payments.rows.length ? `All ${payUp}` : `${payUp} of these ${r.payments.rows.length}`} mints were up 99.5% of the time or more. Being up does not mean payments go through.</p>
              )}
              {r.payments.rows.length === 0
                ? <p className="rp-empty">No live mint with 10 or more payments had a failure on the mint.</p>
                : (
                  <div className="rp-tablewrap">
                    <table className="rp-table rp-payt">
                      <thead><tr><th scope="col"><span className="sr-only">Rank</span></th><th scope="col">Mint</th><th scope="col">Uptime</th>{hasSentReceived && <th scope="col">Sent / received</th>}<th scope="col">Failed on the mint</th><th scope="col">Share of its payments</th></tr></thead>
                      <tbody>
                        {payShown.map((row, i) => (
                          <tr key={row.url}>
                            <td className="rp-rank">{i + 1}</td>
                            <td className="rp-c-name"><Link to={`/mint/${encodeURIComponent(row.url)}#audit`}>{namer(row).name}</Link></td>
                            <td className={`rp-c-up${row.uptimePct !== null && row.uptimePct < 99 ? ' is-warn' : ''}`} data-label="Uptime">{row.uptimePct !== null ? `${row.uptimePct}%` : '—'}</td>
                            {hasSentReceived && <td className="rp-c-sr" data-label="Sent / received">{row.sent !== null && row.received !== null ? `${row.sent} / ${row.received}` : '—'}</td>}
                            <td className="rp-c-fail"><b>{row.blamed}</b> of {row.total}</td>
                            <td className="rp-c-share"><span className="rp-share"><span className="rp-share-track"><i className={row.failedPct >= 50 ? 'is-bad' : row.failedPct >= 20 ? 'is-warn' : ''} style={{ width: `${row.failedPct}%` }} /></span><span>{row.failedPct}%</span></span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {isMobile && payRows.length > ROWS_ON_PHONE && <ShowAllButton open={allPayments} setOpen={setAllPayments} count={payRows.length} noun="mints" />}
                  </div>
                )}
              <p className="rp-sub2">Mints with fewer than 10 payments are left out. A payment between two tracked mints counts for both.</p>
            </>
          ) : (
            <p className="rp-empty">No payment data for {name}: cashu.info's payment results are stored since 14 November 2026.</p>
          )}
        </section>

        <section className="rp-panel" aria-labelledby="rp-sw">
          <h2 id="rp-sw" className="rp-pt" tabIndex={-1}>Software</h2>
          {/* R4 (owner-approved 2026-12-22): the release lines side by side, the upgrades under them in two columns. */}
              <p className="rp-pd">Mints on the newest release line at the end of {name}{swPrevTick ? `. The tick marks ${prevLabel}` : ''}.</p>
              <div className="rp-swlines">
              {r.software.lines.map(l => {
                const dl = softwareLineDelta(l)
                return (
                  <div className="rp-swr" key={l.label}>
                    <span className="rp-swn">{l.label} {l.line}</span>
                    <span className="rp-val">{l.onLine} of {l.total} mints{dl !== null && dl !== 0 && <span className={`rp-chg ${dl > 0 ? 'is-up' : 'is-down'}`}> {signed(dl)}</span>}</span>
                    <span className="rp-track" aria-hidden="true">
                      <i style={{ width: `${l.total > 0 ? (l.onLine / l.total) * 100 : 0}%` }} />
                      {dl !== null && l.prevOnLine !== null && l.prevTotal ? <b style={{ left: `${(l.prevOnLine / l.prevTotal) * 100}%` }} /> : null}
                    </span>
                    {l.prevNewest && <span className="rp-swprev">New release line in {name}. {prevLabel}'s newest, {l.label} {l.prevNewest.line}: {l.prevNewest.onLine} of {l.prevNewest.total} mints.</span>}
                  </div>
                )
              })}
              </div>
              <h3 className="rp-ph">Upgrades in {name}</h3>
              {upgrades.length === 0
                ? <p className="rp-empty">No upgrade seen in {name}.</p>
                : (
                  <div className="rp-tablewrap">
                    <table className="rp-table rp-upgt">
                      <thead><tr><th scope="col">Mint</th><th scope="col">Software</th><th scope="col">Version</th><th scope="col">Date</th></tr></thead>
                      <tbody>
                        {upgradesShown.map(u => (
                          <tr key={u.url}>
                            <td className="rp-c-name"><Link to={`/mint/${encodeURIComponent(u.url)}`}>{namer(u).name}</Link></td>
                            <td className="rp-c-soft">{u.software || 'Other'}</td>
                            <td className="rp-c-ver"><span className="rp-ver">{u.from} to {u.to}</span>{u.steps > 1 && <span className="rp-steps">{u.steps} steps</span>}</td>
                            <td className="rp-c-date">{u.at ? dayMonth(u.at) : ''}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {isMobile && upgrades.length > ROWS_ON_PHONE && <ShowAllButton open={allUpgrades} setOpen={setAllUpgrades} count={upgrades.length} noun="upgrades" />}
                  </div>
                )}
        </section>

        <div className="rp-grid2">
          <section className="rp-panel" aria-labelledby="rp-nuts">
            <h2 id="rp-nuts" className="rp-pt" tabIndex={-1}>{r.nuts.changes ? 'NUT support changes' : 'NUT support'}</h2>
            <p className="rp-pd">{nutsKnown === null
              ? (r.nuts.changes ? `NUTs whose number of supporting live mints changed in ${name}.` : `Live mints supporting each NUT at the end of ${name}.`)
              : r.nuts.changes
                ? typeof r.nuts.compared === 'number'
                  ? `Added or dropped among the ${r.nuts.compared} mints known in both months.`
                  : `NUTs whose number of supporting mints changed in ${name}.`
                : `Live mints supporting each NUT at the end of ${name}.`}</p>
            {r.nuts.changes === null
              ? Object.entries(r.nuts.counts).sort((a, b) => Number(a[0]) - Number(b[0])).map(([k, c]) => (
                  <div className="rp-nutr" key={k}><span className="rp-tag">NUT-{k.padStart(2, '0')}</span><span>{NUT_NAMES[`NUT-${k.padStart(2, '0')}`] ?? ''}</span><span className="rp-val">{nutOf(c)}</span></div>
                ))
              : r.nuts.changes.length === 0
                ? <p className="rp-empty">No mint added or dropped any of the 14 tracked NUTs.</p>
                : r.nuts.changes.map(c => (
                    <div className="rp-nutr" key={c.nut}><span className="rp-tag">NUT-{c.nut.padStart(2, '0')}</span><span>{NUT_NAMES[`NUT-${c.nut.padStart(2, '0')}`] ?? ''}</span><span className="rp-val">{nutOf(c.count)} <span className={`rp-chg ${c.delta > 0 ? 'is-up' : 'is-down'}`}>{signed(c.delta)}</span></span></div>
                  ))}
          </section>
          <section className="rp-panel" aria-labelledby="rp-rev">
            <h2 id="rp-rev" className="rp-pt" tabIndex={-1}>Reviews</h2>
            <div className="rp-revhead"><span className="rp-tv">{r.reviews.newCount}</span><span className="rp-tl">new Nostr reviews, {r.reviews.total} in total{r.reviews.byMint.length > 0 ? '. Most reviewed:' : ''}</span></div>
            {r.reviews.byMint.slice(0, allReviews ? undefined : TOP_ROWS).map(m => (
              <div className="rp-upg" key={m.url}><Link to={`/mint/${encodeURIComponent(m.url)}#reviews`}>{namer(m).name}</Link><span>+{m.count}</span></div>
            ))}
            {r.reviews.byMint.length > TOP_ROWS && <ShowAllButton open={allReviews} setOpen={setAllReviews} count={r.reviews.byMint.length} noun="mints" />}
          </section>
        </div>

        {r.silentAllMonth.length > 0 && (
          <div className="rp-fold">
            <span>{r.silentAllMonth.length === 1 ? '1 mint' : `${r.silentAllMonth.length} mints`} did not answer at all in {name}, so {r.silentAllMonth.length === 1 ? 'it is' : 'they are'} not in the averages.</span>
            <button type="button" className="rp-btn" aria-expanded={showSilent} onClick={() => setShowSilent(v => !v)}>{showSilent ? 'Hide the list' : `Show the ${r.silentAllMonth.length === 1 ? 'mint' : `${r.silentAllMonth.length} mints`}`}</button>
            {showSilent && (
              <ul className="rp-silent">
                {r.silentAllMonth.map(s => <li key={s.url}><Link to={`/mint/${encodeURIComponent(s.url)}`}>{namer(s).name}</Link></li>)}
              </ul>
            )}
          </div>
        )}

        <nav className="rp-pager" aria-label="Other months">
          <div>
            {older && <><small>Previous month</small><Link to={`/reports/${older}`}>{monthLabel(older)}</Link></>}
          </div>
          <div className="rp-pager-next">
            <small>Next month</small>
            {newer
              ? <Link to={`/reports/${newer}`}>{monthLabel(newer)}</Link>
              : <span className="rp-off">{monthLabel(nextOf(r.month))}: not out yet. <Link to="/stats">See Stats</Link></span>}
          </div>
        </nav>
      </div>
    </div>
  )
}

function nextOf(month: string): string {
  const y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7))
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
}

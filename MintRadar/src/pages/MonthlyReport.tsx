import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useKnownMints } from '@/hooks/useKnownMints'
import { useMonthlyReport, ReportNotFoundError, type MonthlyReport as Report, type ReportMintRef } from '@/hooks/useMonthlyReports'
import { useDocumentMeta } from '@/hooks/useDocumentMeta'
import { monthlyReportMeta, MONTHLY_REPORT_NOT_FOUND_TITLE } from '@/utils/pageMeta'
import { computeDuplicateMintNames, displayName } from '@/utils/mintFormatting'
import { isReportMonth, monthLabel, monthName, dayMonth, frozenStamp, formatOutage, signed, softwareLineDelta } from '@/utils/monthlyReport'
import { njumpNaddrUrl } from '@/utils/nostrLinks'
import { MintFavicon } from '@/components/mint/MintFavicon'
import { UptimeBars } from '@/components/mint/UptimeBars'
import { LoadError, LoadingNote } from '@/components/LoadError'
import { NetworkDailyChart, ScoreSpark, dailyAxisFloor } from '@/components/reports/ReportCharts'
import { NUT_NAMES } from '@/constants/nuts'
import './Reports.css'

// One frozen monthly report, /reports/YYYY-MM (owner-approved mockup ~/Claude/refs/mintradar-reports-mockup-1129, decisions
// 2026-11-29; docs/claude/monthly-reports.md). Order: the month and its sentence, the network's days and four figures with
// the previous month, what changed (joined / went quiet / came back), score movers, longest outages, failed payments,
// software, NUTs, reviews, the mints silent all month, how it is measured. Nothing here is live: the page shows the stored
// document. Stats is the live page.

const REPORT_ERROR = 'Could not load the report. Please try again.'

type Namer = (m: ReportMintRef) => { name: string; iconUrl: string | null }

function MintName({ m, namer }: { m: ReportMintRef; namer: Namer }) {
  const { name, iconUrl } = namer(m)
  return (
    <span className="rp-mint">
      <MintFavicon url={m.url} name={name} iconUrl={iconUrl} size={26} radius={6} />
      <Link to={`/mint/${encodeURIComponent(m.url)}`} className="rp-mint-link">{name}</Link>
    </span>
  )
}

function Delta({ cur, prev, unit = '', digits = 0, prevLabel }: { cur: number | null; prev: number | null | undefined; unit?: string; digits?: number; prevLabel: string }) {
  if (cur === null || prev === null || prev === undefined) return null
  const d = Math.round((cur - prev) * 10 ** digits) / 10 ** digits
  return (
    <div className="rp-tile-delta">
      <span className={d > 0 ? 'is-up' : d < 0 ? 'is-down' : ''}>{d === 0 ? 'Same' : `${signed(d, digits)}${unit}`}</span>{d === 0 ? ' as' : ' from'} {prevLabel}
    </div>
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

function ReportBody({ r, naddr, newer, older, namer }: { r: Report; naddr: string | null; newer: string | null; older: string | null; namer: Namer }) {
  const [showSilent, setShowSilent] = useState(false)
  const [copied, setCopied] = useState(false)
  const name = monthName(r.month)
  const prevLabel = r.prevMonth ? monthName(r.prevMonth) : ''
  const nostrUrl = njumpNaddrUrl(naddr)
  const p = r.prev
  // NUT counts read as "48 of 48": the denominator is the live mints whose NUT list is known at month end.
  const nutsKnown = typeof r.nuts.known === 'number' ? r.nuts.known : null
  const nutOf = (c: number) => (nutsKnown === null ? String(c) : `${c} of ${nutsKnown}`)
  // Upgrades grouped by software (Nutshell, cdk-mintd, then any other), each group by date (owner 2026-11-30: the
  // flat list did not say which software a version belongs to).
  const upgradeGroups: Array<{ software: string; rows: Report['software']['upgrades'] }> = []
  for (const u of r.software.upgrades) {
    const key = u.software ?? ''
    const g = upgradeGroups.find(x => x.software === key)
    if (g) g.rows.push(u)
    else upgradeGroups.push({ software: key, rows: [u] })
  }
  const groupRank = (s: string) => { const i = ['Nutshell', 'cdk-mintd'].indexOf(s); return i === -1 ? (s ? 2 : 3) : i }
  upgradeGroups.sort((a, b) => groupRank(a.software) - groupRank(b.software) || a.software.localeCompare(b.software))
  // The sent / received column only when at least one row has the counts (stored since 2026-11-22).
  const hasSentReceived = r.payments?.rows.some(x => x.sent !== null && x.received !== null) ?? false
  const copy = () => {
    const url = `https://mintradar.org/reports/${r.month}`
    navigator.clipboard.writeText(url).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 2000) }).catch(() => {})
  }
  const dayReadouts = (days: ReadonlyArray<number | null>) => days.map((v, i) => ({
    date: dayMonth(`${r.month}-${String(i + 1).padStart(2, '0')}T00:00:00Z`),
    text: v === null ? 'no checks' : `${v}% uptime`,
  }))

  return (
    <div className="rp-page">
      <div className="rp-wrap">
        <nav className="rp-crumb" aria-label="Breadcrumb"><Link to="/stats">Stats</Link> / <Link to="/reports">Monthly reports</Link> / {monthLabel(r.month)}</nav>
        <header className="rp-hero">
          <div className="rp-hero-text">
            <p className="rp-frozen"><i aria-hidden="true" />{r.rebuilt
              ? `Final. Built from stored history on ${frozenStamp(r.frozenAt)}`
              : `Final. Frozen on ${frozenStamp(r.frozenAt)}`}</p>
            <h1 className="rp-month">{monthLabel(r.month)}<span className="sr-only">: monthly report on Cashu mints</span></h1>
            <p className="rp-summary">{r.summary}</p>
          </div>
          <div className="rp-actions">
            <button type="button" className="rp-btn" onClick={copy}>{copied ? 'Link copied' : 'Copy link'}</button>
            {nostrUrl && <a className="rp-btn" href={nostrUrl} target="_blank" rel="noopener noreferrer">Read on Nostr</a>}
          </div>
        </header>

        <section className="rp-panel" aria-labelledby="rp-days">
          <h2 id="rp-days" className="rp-pt">Uptime of live mints, day by day</h2>
          <p className="rp-pd">Average of the mints that answered at least once in {name}. The axis starts at {dailyAxisFloor(r.network.daily)}%, not at 0.</p>
          <NetworkDailyChart daily={r.network.daily} label={`Average uptime per day, ${monthLabel(r.month)}`} />
          <div className="rp-tiles">
            <div className="rp-tile"><div className="rp-tv">{r.network.liveCount}</div><div className="rp-tl">live mints</div><Delta cur={r.network.liveCount} prev={p?.liveCount} prevLabel={prevLabel} /></div>
            <div className="rp-tile"><div className="rp-tv">{r.network.avgUptimePct ?? '—'}{r.network.avgUptimePct !== null && <small>%</small>}</div><div className="rp-tl">average uptime of live mints</div><Delta cur={r.network.avgUptimePct} prev={p?.avgUptimePct} unit=" pt" digits={1} prevLabel={prevLabel} /></div>
            <div className="rp-tile"><div className="rp-tv">{r.network.mintsAt999}</div><div className="rp-tl">mints at 99.9% or better</div><Delta cur={r.network.mintsAt999} prev={p?.mintsAt999} prevLabel={prevLabel} /></div>
            <div className="rp-tile"><div className="rp-tv">{r.network.avgScore ?? '—'}</div><div className="rp-tl">average Reliability Score</div><Delta cur={r.network.avgScore} prev={p?.avgScore} prevLabel={prevLabel} /></div>
          </div>
          {r.baseline && <p className="rp-note">This is the first month of the archive, so there is no earlier month to compare with.</p>}
          {!r.baseline && p && (
            <p className="rp-note">
              The averages count only the mints that answered at least once in the month: a mint that stops answering still pulls down the month it stopped in, and is left out of the months after.
              {p.baseline && p.rebuilt && ` ${prevLabel} is the archive's first month, built later from stored history.`}
            </p>
          )}
        </section>

        <section className="rp-ledger" aria-label={`What changed in ${name}`}>
          <div className="rp-lc is-join">
            <h2 className="rp-lh"><span className="rp-n">{r.joined.length}</span> joined</h2>
            {r.joined.length === 0 && <p className="rp-empty">No new mint answered in {name}.</p>}
            {r.joined.map(j => (
              <div className="rp-row" key={j.url}>
                <MintName m={j} namer={namer} />
                <span className="rp-sub">First seen {dayMonth(j.firstSeen)}{j.version ? ` · ${j.version}` : ''}</span>
                {j.endScore !== null && <span className="rp-val"><span className="sr-only">Reliability Score at the month's end: </span>{j.endScore}</span>}
              </div>
            ))}
          </div>
          <div className="rp-lc is-gone">
            <h2 className="rp-lh"><span className="rp-n">{r.wentQuiet.length}</span> went quiet</h2>
            {r.wentQuiet.length === 0 && <p className="rp-empty">No mint stopped answering for a week or more.</p>}
            {r.wentQuiet.map(q => (
              <div className="rp-row" key={q.url}>
                <MintName m={q} namer={namer} />
                <span className="rp-sub">No answer since {dayMonth(q.offlineSince)}</span>
                {q.endScore !== null && <span className="rp-val is-down"><span className="sr-only">Reliability Score at the month's end: </span>{q.endScore}</span>}
              </div>
            ))}
            {r.offlineAtEnd.length > 0 && (
              <p className="rp-sub2">Offline at the month's end, less than 7 days: {r.offlineAtEnd.map((o, i) => (
                <span key={o.url}>{i > 0 ? ', ' : ''}<Link to={`/mint/${encodeURIComponent(o.url)}`}>{namer(o).name}</Link> (since {dayMonth(o.offlineSince)})</span>
              ))}.</p>
            )}
          </div>
          <div className="rp-lc is-back">
            <h2 className="rp-lh"><span className="rp-n">{r.cameBack ? r.cameBack.length : '—'}</span> came back</h2>
            {r.cameBack === null && <p className="rp-empty">Needs the month before; shown from the next report on.</p>}
            {r.cameBack !== null && r.cameBack.length === 0 && <p className="rp-empty">No mint came back after a quiet month.</p>}
            {r.cameBack?.map(c => <div className="rp-row" key={c.url}><MintName m={c} namer={namer} /></div>)}
          </div>
        </section>

        {r.movers && (
          <section className="rp-panel" aria-labelledby="rp-movers">
            <h2 id="rp-movers" className="rp-pt">Score movers</h2>
            <p className="rp-pd">Average Reliability Score in {name} against {prevLabel}, changes of 10 points or more. Line: the daily score in {name}.</p>
            {r.movers.rose.length === 0 && r.movers.fell.length === 0
              ? <p className="rp-empty">No mint's average score moved by 10 points or more.</p>
              : (
                <div className="rp-movers">
                  {(['rose', 'fell'] as const).map(side => (
                    <div key={side}>
                      <h3 className={`rp-mh is-${side}`}>{side === 'rose' ? 'Rose' : 'Fell'}</h3>
                      {r.movers![side].length === 0 && <p className="rp-empty">None.</p>}
                      {r.movers![side].map(m => (
                        <div className="rp-mover" key={m.url}>
                          <MintName m={m} namer={namer} />
                          <span className="rp-sub">Month average {m.prevScore} to {m.score}</span>
                          <ScoreSpark daily={m.daily} direction={side === 'rose' ? 'up' : 'down'} />
                          <span className={`rp-md is-${side}`}>{signed(m.delta)}</span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}
          </section>
        )}

        <section className="rp-panel" aria-labelledby="rp-outages">
          <h2 id="rp-outages" className="rp-pt">Longest outages</h2>
          <p className="rp-pd">Live mints only. Bars: each day of {name}.</p>
          {r.outages.length === 0 && <p className="rp-empty">No live mint had an outage of two checks or more.</p>}
          {r.outages.map(o => (
            <div className="rp-outage" key={o.url}>
              <div className="rp-outage-name">
                <MintName m={o} namer={namer} />
                <span className="rp-sub">{o.ongoing ? `Since ${dayMonth(o.startedAt)}, still down at the month's end` : `Longest from ${dayMonth(o.startedAt)}`}</span>
              </div>
              <UptimeBars days={o.daily} variant="wide" className="rp-outage-bars" readouts={dayReadouts(o.daily)} summaryHead={`Uptime per day, ${monthLabel(r.month)}`} />
              <span className="rp-val">{formatOutage(o.longestMs)}</span>
            </div>
          ))}
        </section>

        <section className="rp-panel" aria-labelledby="rp-pay">
          <h2 id="rp-pay" className="rp-pt">Most failed payments</h2>
          {r.payments ? (
            <>
              <p className="rp-pd">Real Lightning payments between mints, made by the cashu.info auditor. A failure counts against a mint only when the evidence points at the mint, not at the route. {r.payments.days / 7} weeks, {dayMonth(r.payments.from + 'T00:00:00Z')} to {dayMonth(r.payments.to + 'T00:00:00Z')}.</p>
              {r.payments.failedPct !== null && (
                <p className="rp-fsum"><b>{r.payments.blamed.toLocaleString('en-US')}</b> of <b>{r.payments.total.toLocaleString('en-US')}</b> mint payments failed on the mint ({r.payments.failedPct}%){p?.paymentsFailedPct != null && <>, <span className={r.payments.failedPct <= p.paymentsFailedPct ? 'is-up' : 'is-down'}>{p.paymentsFailedPct}%</span> in {prevLabel}</>}. A payment between two tracked mints counts once for each of them.</p>
              )}
              {r.payments.rows.length === 0
                ? <p className="rp-empty">No live mint with 10 or more payments had a failure on the mint.</p>
                : (
                  <div className="rp-tablewrap">
                    <table className="rp-table">
                      <thead><tr><th scope="col"><span className="sr-only">Rank</span></th><th scope="col">Mint</th><th scope="col">Uptime</th>{hasSentReceived && <th scope="col">Sent / received</th>}<th scope="col">Failed on the mint</th><th scope="col">Share of its payments</th></tr></thead>
                      <tbody>
                        {r.payments.rows.map((row, i) => (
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
                  </div>
                )}
              <p className="rp-sub2">Mints with fewer than 10 payments in the period are left out. Source: cashu.info; uptime is measured by MintRadar.{!hasSentReceived
                ? ' Sent and received counts are stored since 22 November 2026, so this period has none.'
                : r.payments.rows.some(x => x.sent === null) ? ' Sent / received is stored since 22 November 2026.' : ''}</p>
            </>
          ) : (
            <p className="rp-empty">No payment data for {name}: cashu.info's payment results are stored since 14 November 2026.</p>
          )}
        </section>

        <div className="rp-grid3">
          <section className="rp-panel" aria-labelledby="rp-sw">
            <h2 id="rp-sw" className="rp-pt">Software</h2>
            <p className="rp-pd">How many live mints of each software ran its newest release line at the end of {name}, out of those whose version is known{r.software.lines.some(l => softwareLineDelta(l) !== null && l.prevTotal) ? `; the tick marks ${prevLabel}` : ''}.</p>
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
            <h3 className="rp-ph">Upgrades in {name}</h3>
            {r.software.upgrades.length === 0 && <p className="rp-empty">No upgrade seen in {name}.</p>}
            {upgradeGroups.map(g => (
              <div className="rp-upgg" key={g.software}>
                {(upgradeGroups.length > 1 || g.software !== '') && <h4 className="rp-upgh">{g.software || 'Other software'}</h4>}
                {g.rows.map(u => (
                  <div className="rp-upg" key={`${u.url}-${u.to}`}><Link to={`/mint/${encodeURIComponent(u.url)}`}>{namer(u).name}</Link><span>{u.from} to {u.to}</span></div>
                ))}
              </div>
            ))}
            {r.software.upgradesTotal > r.software.upgrades.length && <p className="rp-sub2">{r.software.upgradesTotal - r.software.upgrades.length} more upgrades.</p>}
          </section>
          <section className="rp-panel" aria-labelledby="rp-nuts">
            <h2 id="rp-nuts" className="rp-pt">{r.nuts.changes ? 'NUT support changes' : 'NUT support'}</h2>
            <p className="rp-pd">{nutsKnown === null
              ? (r.nuts.changes ? `NUTs whose number of supporting live mints changed in ${name}.` : `Live mints supporting each NUT at the end of ${name}.`)
              : r.nuts.changes
                ? typeof r.nuts.compared === 'number'
                  ? `NUTs that mints added or dropped in ${name}, among the ${r.nuts.compared} mints live in both ${prevLabel} and ${name} with a known NUT list. The count is out of all ${nutsKnown} live mints whose NUT list is known.`
                  : `NUTs whose number of supporting mints changed in ${name}, out of the ${nutsKnown} live mints whose NUT list is known.`
                : `How many of the ${nutsKnown} live mints whose NUT list is known support each NUT at the end of ${name}.`}</p>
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
            <h2 id="rp-rev" className="rp-pt">Reviews</h2>
            <p className="rp-pd">Nostr reviews (NIP-87) written in {name}.</p>
            <div className="rp-revhead"><span className="rp-tv">{r.reviews.newCount}</span><span className="rp-tl">new reviews, {r.reviews.total} in total</span></div>
            {r.reviews.byMint.map(m => (
              <div className="rp-upg" key={m.url}><Link to={`/mint/${encodeURIComponent(m.url)}#reviews`}>{namer(m).name}</Link><span>+{m.count}</span></div>
            ))}
          </section>
        </div>

        {r.silentAllMonth.length > 0 && (
          <div className="rp-fold">
            <span>{r.silentAllMonth.length === 1 ? '1 mint' : `${r.silentAllMonth.length} mints`} did not answer at all in {name}. {r.silentAllMonth.length === 1 ? 'It is' : 'They are'} left out of every average on this page.</span>
            <button type="button" className="rp-btn" aria-expanded={showSilent} onClick={() => setShowSilent(v => !v)}>{showSilent ? 'Hide the list' : `Show the ${r.silentAllMonth.length === 1 ? 'mint' : `${r.silentAllMonth.length} mints`}`}</button>
            {showSilent && (
              <ul className="rp-silent">
                {r.silentAllMonth.map(s => <li key={s.url}><Link to={`/mint/${encodeURIComponent(s.url)}`}>{namer(s).name}</Link></li>)}
              </ul>
            )}
          </div>
        )}

        <nav className="rp-pager" aria-label="Other months">
          {older ? <Link to={`/reports/${older}`}>{monthLabel(older)}</Link> : <span />}
          {newer
            ? <Link to={`/reports/${newer}`}>{monthLabel(newer)}</Link>
            : <span className="rp-off">{monthLabel(nextOf(r.month))} has no report yet. <Link to="/stats">See Stats</Link> for today's numbers.</span>}
        </nav>
      </div>
    </div>
  )
}

function nextOf(month: string): string {
  const y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7))
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
}

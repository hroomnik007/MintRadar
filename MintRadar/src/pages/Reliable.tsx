import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Check, AlertCircle } from 'lucide-react'
import { PageHead } from '@/components/layout/PageHead'
import { LoadError, LoadingNote } from '@/components/LoadError'
import { MintFavicon } from '@/components/mint/MintFavicon'
import { UptimeBars } from '@/components/mint/UptimeBars'
import { useDocumentMeta } from '@/hooks/useDocumentMeta'
import { useKnownMints, type KnownMint } from '@/hooks/useKnownMints'
import { useIsMobile } from '@/hooks/useIsMobile'
import { ROUTE_META_BY_PATH } from '@/utils/pageMeta'
import { computeDuplicateMintNames, displayName, reliabilityColor } from '@/utils/mintFormatting'
import { mintHostname } from '@/utils/mintSlug'
import { formatDateTimeUtc } from '@/utils/formatDate'
import { auditAgeHours, AUDIT_MAX_AGE_HOURS } from '@/utils/auditScore'
import { RELIABLE_CHECKS, missingCheckText, reliableLists } from '@/utils/reliableList'
import './Reliable.css'

// "Most reliable right now" (/reliable, 2026-12-14, owner-approved mockup; docs/claude/stats-dashboard-watchlist-ui.md).
// Unlike the Mints page sorted by score, this lists only the mints that pass every check today and says why the ones
// just below are missing, so it answers "which mint today" instead of "how do all mints rank". On a phone the criteria
// box is folded (owner: it took too much room).

const LOAD_ERROR = 'Could not load the mints. Please try again.'

/** A passing mint has no blamed swap: "14 / 14" from fresh data, else a dash (no swaps or no recent data). */
function swapsText(m: KnownMint, now: number): string {
  const age = auditAgeHours(m.auditCzFetchedAt, now)
  return typeof m.auditCzTotal === 'number' && m.auditCzTotal > 0 && age !== null && age <= AUDIT_MAX_AGE_HOURS ? `${m.auditCzTotal} / ${m.auditCzTotal}` : '—'
}

function uptimeText(m: KnownMint): string {
  const v = m.uptimePct30dExact
  return typeof v === 'number' ? `${v} %` : '—'
}

function Criteria() {
  const isMobile = useIsMobile()
  const list = (
    <ul className="rl-checks">
      {RELIABLE_CHECKS.map(c => (
        <li key={c.id} className="rl-check">
          <Check size={16} aria-hidden="true" className="rl-check-ic" />
          <span>
            {c.text}
            {c.note && <span className="rl-check-note">{c.note}</span>}
          </span>
        </li>
      ))}
    </ul>
  )
  const sub = `${RELIABLE_CHECKS.length} checks: the four of the Top five on Stats, plus no failed test swap`
  return (
    // key: a phone and a desktop render start folded / open; the visitor can still toggle it either way.
    <details className="rl-panel rl-criteria" open={!isMobile} key={isMobile ? 'm' : 'd'}>
      <summary className="rl-criteria-sum">
        <span className="rl-h2">What it takes to be on this list</span>
        <span className="rl-sub">{sub}</span>
      </summary>
      {list}
    </details>
  )
}

export default function Reliable() {
  const meta = ROUTE_META_BY_PATH['/reliable']
  useDocumentMeta(meta.title, meta.description)
  const { data, isPending, error, refetch, dataUpdatedAt } = useKnownMints()
  // The time the list was fetched: the checks (probe age, days tracked) are judged at that moment, as the "Updated" line says.
  const now = dataUpdatedAt
  const lists = useMemo(() => reliableLists(data ?? [], now), [data, now])
  const dup = useMemo(() => computeDuplicateMintNames(data ?? []), [data])

  return (
    <div className="rl-page">
      <PageHead
        title="Most reliable right now"
        description="Mints that pass every check today, ranked by Reliability Score. Measured by MintRadar, not a recommendation to deposit."
      />
      <div className="rl-wrap">
        {error ? <LoadError message={LOAD_ERROR} onRetry={() => { void refetch() }} />
          : isPending || !data ? <LoadingNote />
            : (
              <>
                <p className="rl-updated">
                  Updated {formatDateTimeUtc(dataUpdatedAt)} · {lists.pass.length} of {data.length} tracked mints pass
                </p>
                <Criteria />
                <div className="rl-grid">
                  <section className="rl-panel" aria-labelledby="rl-pass-h">
                    <h2 id="rl-pass-h" className="rl-h2">Pass every check ({lists.pass.length})</h2>
                    <p className="rl-sub">Bars: uptime per day, last 30 days.</p>
                    {lists.pass.length === 0 ? <p className="rl-empty">No mint passes every check right now.</p> : (
                      <ol className="rl-list">
                        {lists.pass.map((m, i) => (
                          <li key={m.url}>
                            <Link to={`/mint/${encodeURIComponent(m.url)}`} className="rl-row" data-testid="rl-pass-row">
                              <span className="rl-rank">{i + 1}</span>
                              <MintFavicon url={m.url} name={m.name} iconUrl={m.iconUrl} size={28} />
                              <span className="rl-name">
                                <span className="rl-name-t">{displayName(m, dup)}</span>
                                <span className="rl-host">{mintHostname(m.url)}</span>
                              </span>
                              <span className="rl-fig"><b>{uptimeText(m)}</b><small>uptime 30 d</small></span>
                              <span className="rl-fig rl-fig-swaps"><b>{swapsText(m, now)}</b><small>test swaps 7 d</small></span>
                              <UptimeBars days={m.uptimeDaily30} className="rl-bars" />
                              <span className="rl-score" style={{ color: reliabilityColor(m.reliabilityScore ?? 0) }}>{m.reliabilityScore}</span>
                            </Link>
                          </li>
                        ))}
                      </ol>
                    )}
                  </section>
                  <div className="rl-side">
                    <section className="rl-panel" aria-labelledby="rl-almost-h">
                      <h2 id="rl-almost-h" className="rl-h2">Almost there ({lists.almost.length})</h2>
                      <p className="rl-sub">One check is missing. Each shows which.</p>
                      {lists.almost.length === 0 ? <p className="rl-empty">No mint is one check short.</p> : (
                        <ul className="rl-list">
                          {lists.almost.map(({ mint: m, check }) => (
                            <li key={m.url}>
                              <Link to={`/mint/${encodeURIComponent(m.url)}`} className="rl-row rl-row-almost" data-testid="rl-almost-row">
                                <MintFavicon url={m.url} name={m.name} iconUrl={m.iconUrl} size={28} />
                                <span className="rl-name">
                                  <span className="rl-name-t">{displayName(m, dup)}</span>
                                  <span className="rl-miss"><AlertCircle size={14} aria-hidden="true" />{missingCheckText(m, check, now)}</span>
                                </span>
                                <span className="rl-score rl-score-muted">{m.reliabilityScore}</span>
                              </Link>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                    <section className="rl-panel rl-advice" aria-labelledby="rl-advice-h">
                      <h2 id="rl-advice-h" className="rl-h2">Before you pick a mint</h2>
                      <p>
                        Every Cashu mint holds your sats for you. A good record lowers the risk but does not remove it.{' '}
                        <strong>Keep small amounts and spread larger ones over several mints.</strong>{' '}
                        <Link to="/learn/how-to-choose-a-mint">How to choose a mint</Link>
                      </p>
                    </section>
                  </div>
                </div>
              </>
            )}
      </div>
    </div>
  )
}

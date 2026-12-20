import { useState, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { clickableProps } from '../../utils/clickableProps'
import { InfoTooltip } from '../InfoTooltip'
import { keepInView } from '../../utils/keepInView'
import { hostLabel, lnFootText, lnHostsLead, lnProgressText, shortNodeKey, type HostShare, type LnHostPick, type StatsConcentration } from '../../utils/concentration'

// ST5 (owner-approved review 2026-12-16): "Where the mints are" and "Mints that can fail together" answer the same question
// (where and on what the mints run), so they are one panel in three columns: Cities | Hosting providers | Shared Lightning
// nodes. Every row opens the same mint list as a NUT row (a sheet on phones; the hosting chips are gone), the CDN bucket is
// the column's first line, not its last row. Phones: 5 rows per column, then "Show all" ("Show less" once open).

export type SharedNode = StatsConcentration['sharedNodes'][number]

export interface CityEntry { loc: string; count: number; display: string; flag: ReactNode }

const PHONE_ROWS = 5

type RunTab = 'cities' | 'hosting' | 'nodes'
const TABS: ReadonlyArray<{ id: RunTab; label: string }> = [
  { id: 'cities', label: 'Cities' }, { id: 'hosting', label: 'Hosting' }, { id: 'nodes', label: 'Lightning nodes' },
]

/** "Show all N …" under a phone column, "Show less" once open (2026-12-17). */
function ShowAllToggle({ open, label, onToggle }: { open: boolean; label: string; onToggle: () => void }) {
  return (
    <button type="button" className="stats-run-all" aria-expanded={open} onClick={e => {
      onToggle()
      if (open) keepInView(e.currentTarget)
    }}>{open ? 'Show less' : label}</button>
  )
}

export const WHERE_SOURCES_TEXT =
  "City from the server's IP, not where the operator is. Hosting from its network (ASN), Lightning node from a daily " +
  'invoice (never paid). Online, non-test mints only. When a provider or node goes down, all its mints do.'

/** The share behind a Concentration figure, as the bars of the lists (decorative: the sentence next to the figure says it). */
function TileMeter({ pct, warn = false }: { pct: number; warn?: boolean }) {
  return <span className={`stats-run-tile-meter${warn ? ' is-warn' : ''}`} aria-hidden="true"><i style={{ width: `${Math.max(2, Math.min(100, pct))}%` }} /></span>
}

export function WhereMintsRunPanel({
  cities, cdn, moreLocations, unknownCount, conc, isMobile, onCity, onMoreLocations, onHost, onNode, onLnHost,
}: {
  cities: CityEntry[]
  /** The CDN / anycast bucket (no city), null when there is none. */
  cdn: { loc: string; count: number } | null
  /** Places beyond the listed ones ("View others"). */
  moreLocations: number
  /** Online mints without a location, when not already a row. */
  unknownCount: number
  conc: StatsConcentration | null | undefined
  isMobile: boolean
  onCity: (loc: string) => void
  onMoreLocations: () => void
  onHost: (h: HostShare) => void
  onNode: (n: SharedNode) => void
  /** A "Lightning node hosting" row (2026-12-17: they open the mint list too). */
  onLnHost: (p: LnHostPick) => void
}) {
  const [allCities, setAllCities] = useState(false)
  const [allHosts, setAllHosts] = useState(false)
  const [allNodes, setAllNodes] = useState(false)
  // S8 (report 2026-12-20): one list at a time, behind tabs; the three numbers above them are the finding.
  const [tab, setTab] = useState<RunTab>('cities')
  const cut = <T,>(rows: T[], all: boolean) => (isMobile && !all ? rows.slice(0, PHONE_ROWS) : rows)
  const cityMax = Math.max(1, ...cities.map(c => c.count))
  const hosts = conc ? [...conc.topHosts, ...(conc.otherHosts.hosts ?? [])] : []
  const hostMax = Math.max(1, ...hosts.map(h => h.mints))
  const nodes = conc?.sharedNodes ?? []
  const nodeMax = Math.max(1, ...nodes.map(n => n.mints.length))
  const top = conc?.topHosts[0]
  const lnProgress = conc ? lnProgressText(conc.lnCheckedMints, conc.liveMints) : null
  // ST3 (report 1216c, 2026-12-16): the network of the public Lightning node behind each mint (mempool.space, the same
  // daily lookup as the node names). Rows as Hosting providers; nodes without a network known (Tor only) one grey row.
  const lnHosts = conc?.lnHosts
  const lnHostMax = Math.max(1, ...(lnHosts?.top ?? []).map(h => h.mints), lnHosts?.torOnly ?? 0)
  const lnLead = lnHosts ? lnHostsLead(lnHosts) : null
  return (
    <>
    <section className="stats-panel stats-run-panel" aria-labelledby="stats-run-title" data-testid="stats-where-run">
      <div className="stats-panel-head">
        <div>
          <h2 className="stats-panel-title stats-run-title" id="stats-run-title">
            Where the mints run
            <InfoTooltip iconSize={12} width={260} about="Where the mints run" text={WHERE_SOURCES_TEXT} />
          </h2>
          <div className="stats-panel-desc">Online mints by city, hosting provider and Lightning node.</div>
        </div>
      </div>
      <div className="stats-run-tabs" role="tablist" aria-label="Where the mints run">
        {TABS.map(t => (
          <button key={t.id} type="button" role="tab" id={`stats-run-tab-${t.id}`} aria-selected={tab === t.id} aria-controls={`stats-run-panel-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1} className="stats-run-tab" onClick={() => setTab(t.id)}
            onKeyDown={e => {
              const i = TABS.findIndex(x => x.id === tab)
              const n = e.key === 'ArrowRight' ? (i + 1) % TABS.length : e.key === 'ArrowLeft' ? (i + TABS.length - 1) % TABS.length : -1
              if (n >= 0) { e.preventDefault(); setTab(TABS[n]!.id); document.getElementById(`stats-run-tab-${TABS[n]!.id}`)?.focus() }
            }}>{t.label}</button>
        ))}
      </div>
      <div className="stats-run-cols">
        <div className="stats-run-col" data-testid="stats-run-cities" role="tabpanel" id="stats-run-panel-cities" aria-labelledby="stats-run-tab-cities" hidden={tab !== 'cities'}>
          <h3 className="stats-run-sub">Cities</h3>
          {cdn && (
            <button type="button" className="stats-run-meta is-button" onClick={() => onCity(cdn.loc)} data-testid="stats-run-cdn">
              {cdn.count} behind a CDN, city unknown<ChevronRight size={14} aria-hidden="true" />
            </button>
          )}
          {cities.length === 0 ? <p className="stats-run-empty">No data</p> : (
            <ul className="stats-run-list">
              {cut(cities, allCities).map(c => (
                <li key={c.loc}>
                  <div className="stats-run-row" {...clickableProps(() => onCity(c.loc))}>
                    <span className="stats-geo-flag" aria-hidden="true">{c.flag}</span>
                    <span className="stats-run-name">{c.display}</span>
                    <span className="stats-meter" aria-hidden="true"><i style={{ width: `${(c.count / cityMax) * 100}%` }} /></span>
                    <span className="stats-run-n">{c.count}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {isMobile && cities.length > PHONE_ROWS && <ShowAllToggle open={allCities} label={`Show all ${cities.length} cities`} onToggle={() => setAllCities(v => !v)} />}
          {(moreLocations > 0 || unknownCount > 0) && (
            <div className="stats-run-extra">
              {moreLocations > 0 && <button type="button" className="stats-run-link" onClick={onMoreLocations}>{moreLocations} more {moreLocations === 1 ? 'place' : 'places'}</button>}
              {unknownCount > 0 && <button type="button" className="stats-run-link" onClick={() => onCity('Unknown')}>Location unknown: {unknownCount}</button>}
            </div>
          )}
        </div>

        <div className="stats-run-col" data-testid="stats-run-hosts" role="tabpanel" id="stats-run-panel-hosting" aria-labelledby="stats-run-tab-hosting" hidden={tab !== 'hosting'}>
          <h3 className="stats-run-sub">Hosting providers</h3>
          {top && <p className="stats-run-meta"><b className={top.percent >= 25 ? 'is-warn' : undefined}>{top.percent}%</b> on one host</p>}
          {hosts.length === 0 ? <p className="stats-run-empty">No hosting data yet.</p> : (
            <ul className="stats-run-list">
              {cut(hosts, allHosts).map(h => {
                const opens = (h.mintList?.length ?? 0) > 0
                const body = (<>
                  <span className="stats-run-name">{hostLabel(h.org, h.asn)}<small>AS{h.asn}{h.country ? ` · ${h.country}` : ''}</small></span>
                  <span className="stats-meter" aria-hidden="true"><i style={{ width: `${(h.mints / hostMax) * 100}%` }} /></span>
                  <span className="stats-run-n">{h.mints}</span>
                </>)
                return (
                  <li key={h.asn}>
                    {opens
                      ? <div className="stats-run-row" data-testid="stats-run-host" {...clickableProps(() => onHost(h))}>{body}</div>
                      : <div className="stats-run-row is-static">{body}</div>}
                  </li>
                )
              })}
            </ul>
          )}
          {isMobile && hosts.length > PHONE_ROWS && <ShowAllToggle open={allHosts} label={`Show all ${hosts.length} providers`} onToggle={() => setAllHosts(v => !v)} />}
          {conc && conc.otherHosts.mints > 0 && (conc.otherHosts.hosts ?? []).length === 0 && (
            <p className="stats-run-note">{conc.otherHosts.mints} more {conc.otherHosts.mints === 1 ? 'mint' : 'mints'} on {conc.otherHosts.networks} other {conc.otherHosts.networks === 1 ? 'provider' : 'providers'}</p>
          )}
        </div>

        <div className="stats-run-col" data-testid="stats-run-nodes" role="tabpanel" id="stats-run-panel-nodes" aria-labelledby="stats-run-tab-nodes" hidden={tab !== 'nodes'}>
          <h3 className="stats-run-sub">Shared Lightning nodes</h3>
          {conc && conc.sharedNodeCount > 0 && (
            <p className="stats-run-meta"><b>{conc.mintsOnSharedNodes}</b> {conc.mintsOnSharedNodes === 1 ? 'mint' : 'mints'} on {conc.sharedNodeCount} {conc.sharedNodeCount === 1 ? 'node' : 'nodes'}</p>
          )}
          {nodes.length === 0 ? (
            <p className="stats-run-empty">
              {!conc || conc.lnCheckedMints === 0
                ? (lnProgress ? 'No Lightning node known yet.' : 'No Lightning node known yet: each mint is checked once a day.')
                : `No two of the ${conc.lnCheckedMints} checked mints share a Lightning node${lnProgress ? ' so far' : ''}.`}
            </p>
          ) : (
            <ul className="stats-run-list">
              {cut(nodes, allNodes).map(n => (
                <li key={n.node}>
                  <div className="stats-run-row" data-testid="stats-run-node" {...clickableProps(() => onNode(n))}>
                    <span className="stats-run-name">
                      {n.info?.inGraph && n.info.alias
                        ? <>{n.info.alias}<small className="mono">{shortNodeKey(n.node)}</small></>
                        : <code className="stats-run-key">{shortNodeKey(n.node)}</code>}
                    </span>
                    <span className="stats-meter" aria-hidden="true"><i style={{ width: `${(n.mints.length / nodeMax) * 100}%` }} /></span>
                    <span className="stats-run-n">{n.mints.length}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {isMobile && nodes.length > PHONE_ROWS && <ShowAllToggle open={allNodes} label={`Show all ${nodes.length} nodes`} onToggle={() => setAllNodes(v => !v)} />}

          {lnHosts && (lnHosts.mints > 0 || lnHosts.torOnly > 0) && (
            <div className="stats-run-sec" data-testid="stats-run-ln-hosts">
              {/* X10 (review 2026-12-19): what the column measures is behind the ⓘ; the line keeps the finding. */}
              <h3 className="stats-run-sub">Lightning node hosting<InfoTooltip iconSize={12} width={220} about="Lightning node hosting" text="Network of the public Lightning node behind each mint." /></h3>
              {lnLead && <p className="stats-run-meta"><b>{lnLead.n}</b> {lnLead.rest}.</p>}
              <ul className="stats-run-list">
                {lnHosts.top.map(h => {
                  const opens = (h.mintList?.length ?? 0) > 0
                  return (
                    <li key={h.asn}>
                      <div className={opens ? 'stats-run-row' : 'stats-run-row is-static'} data-testid="stats-run-ln-host"
                        {...(opens ? clickableProps(() => onLnHost({ tor: false, host: h })) : {})}>
                        <span className="stats-run-name">{hostLabel(h.org, h.asn)}<small>AS{h.asn}{h.country ? ` · ${h.country}` : ''}</small></span>
                        <span className="stats-meter" aria-hidden="true"><i style={{ width: `${(h.mints / lnHostMax) * 100}%` }} /></span>
                        <span className="stats-run-n">{h.mints}</span>
                      </div>
                    </li>
                  )
                })}
                {lnHosts.torOnly > 0 && (
                  <li>
                    <div className={(lnHosts.torOnlyList?.length ?? 0) > 0 ? 'stats-run-row is-muted' : 'stats-run-row is-static is-muted'} data-testid="stats-run-ln-tor"
                      {...((lnHosts.torOnlyList?.length ?? 0) > 0 ? clickableProps(() => onLnHost({ tor: true, mintList: lnHosts.torOnlyList ?? [] })) : {})}>
                      <span className="stats-run-name">Tor only, no network known</span>
                      <span className="stats-meter" aria-hidden="true"><i style={{ width: `${(lnHosts.torOnly / lnHostMax) * 100}%` }} /></span>
                      <span className="stats-run-n">{lnHosts.torOnly}</span>
                    </div>
                  </li>
                )}
              </ul>
              {lnHosts.other.mints > 0 && (
                <p className="stats-run-note">{lnHosts.other.mints} more {lnHosts.other.mints === 1 ? 'mint' : 'mints'} on {lnHosts.other.networks} other {lnHosts.other.networks === 1 ? 'network' : 'networks'}</p>
              )}
            </div>
          )}
        </div>
      </div>
      {/* X10: the consequence sentence moved into the title's ⓘ (WHERE_SOURCES_TEXT); the foot keeps the check status. */}
      <p className="stats-run-foot" data-testid="stats-run-foot">{conc ? lnFootText(conc.lnCheckedMints, conc.liveMints) : 'Online mints only.'}</p>
    </section>
    {conc && (
      <section className="stats-panel stats-conc-panel" aria-labelledby="stats-conc-title" data-testid="stats-where-conc">
        <div className="stats-panel-head">
          <div>
            <h2 className="stats-panel-title" id="stats-conc-title">Concentration</h2>
            <div className="stats-panel-desc">What happens if one provider fails.</div>
          </div>
        </div>
        {conc && (
        <div className="stats-run-tiles" data-testid="stats-run-tiles">
            {top && <div className="stats-run-tile"><div className="stats-run-tile-line"><b className={top.percent >= 25 ? 'is-warn' : undefined}>{top.percent}%</b><span>on one host, {hostLabel(top.org, top.asn)}</span></div><TileMeter pct={top.percent} warn={top.percent >= 25} /></div>}
            {conc.sharedNodeCount > 0 && <div className="stats-run-tile"><div className="stats-run-tile-line"><b>{conc.mintsOnSharedNodes}</b><span>{conc.mintsOnSharedNodes === 1 ? 'mint' : 'mints'} on {conc.sharedNodeCount} shared Lightning {conc.sharedNodeCount === 1 ? 'node' : 'nodes'}</span></div><TileMeter pct={conc.lnCheckedMints > 0 ? (conc.mintsOnSharedNodes / conc.lnCheckedMints) * 100 : 0} /></div>}
            {lnLead && lnHosts && <div className="stats-run-tile"><div className="stats-run-tile-line"><b>{lnLead.n}</b><span>{lnLead.rest}</span></div><TileMeter pct={(lnLead.n / lnHosts.mints) * 100} /></div>}
          </div>
        )}
      </section>
    )}
    </>
  )
}

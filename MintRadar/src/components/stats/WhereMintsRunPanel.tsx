import { useState, type CSSProperties, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { clickableProps } from '../../utils/clickableProps'
import { InfoTooltip } from '../InfoTooltip'
import { useIsMobile } from '../../hooks/useIsMobile'
import { keepInView } from '../../utils/keepInView'
import { hostLabel, lnFootText, lnHostsLead, readableAlias, runDescText, shortNodeKey, type HostShare, type LnHostPick, type LnHostRow, type StatsConcentration } from '../../utils/concentration'

// Stats C (owner-approved mockup 2026-12-20, variant C): one full-width panel. The four concentration figures (web
// hosting, Lightning nodes, node hosting, cities) are its tabs; under them every row of the picked list, in three columns
// (two below 1024 px, one on phones; phones show five and "Show all N nodes", S2 2026-12-22). Every row opens the mint list (a sheet on phones). It is the last
// panel of Stats, so its height follows the longest list.

export type SharedNode = StatsConcentration['sharedNodes'][number]

export interface CityEntry { loc: string; count: number; display: string; flag: ReactNode }

type RunTab = 'host' | 'ln' | 'lnh' | 'cities'

export const WHERE_SOURCES_TEXT =
  "City from the server's IP, not where the operator is. Hosting from its network (ASN), Lightning node from a daily " +
  'invoice (never paid). Online, non-test mints only. When a provider or node goes down, all its mints do.'

/** The biggest share first in amber, the next four in greens, the rest quiet (as the mockup). */
const SEG_COLORS = [
  'var(--amber)', 'var(--green)', 'color-mix(in srgb, var(--green) 75%, var(--surface))',
  'color-mix(in srgb, var(--green) 58%, var(--surface))', 'color-mix(in srgb, var(--green) 44%, var(--surface))',
]
const SEG_REST = 'color-mix(in srgb, var(--text3) 32%, transparent)'

/** One row of a list: the same shape on every tab. */
interface RunRow {
  key: string
  name: ReactNode
  small?: string | undefined
  flag?: ReactNode
  n: number
  warn?: boolean
  muted?: boolean
  open?: (() => void) | undefined
  testId?: string
}

interface Figure {
  label: string
  num: string | null
  unit?: string
  warn?: boolean
  text: string
  parts: Array<{ name: string; n: number }>
  total: number
}

/** The share bar under a figure (decorative: the figure and its sentence say it). */
function SegBar({ parts, total }: { parts: Figure['parts']; total: number }) {
  if (total <= 0 || parts.length === 0) return <span className="stats-run-st-bar" aria-hidden="true" />
  const top = parts.slice(0, SEG_COLORS.length)
  const rest = Math.max(0, total - top.reduce((a, p) => a + p.n, 0))
  return (
    <span className="stats-run-st-bar" aria-hidden="true">
      {top.map((p, i) => <i key={i} style={{ width: `${(p.n / total) * 100}%`, background: SEG_COLORS[i] }} />)}
      {rest > 0 && <i style={{ width: `${(rest / total) * 100}%`, background: SEG_REST }} />}
    </span>
  )
}

function Legend({ parts }: { parts: Figure['parts'] }) {
  const top = parts.slice(0, 3)
  if (top.length === 0) return <span className="stats-run-st-lg" aria-hidden="true">{'\u00a0'}</span>
  return (
    <span className="stats-run-st-lg" aria-hidden="true">
      {top.map((p, i) => <span key={i}>{i > 0 && ' · '}{i === 0 ? <b>{p.name} {p.n}</b> : `${p.name} ${p.n}`}</span>)}
    </span>
  )
}

/** Rows a phone shows before "Show all N …" (S2, report 2026-12-22); the whole list stays one tap away. */
const PHONE_ROWS = 5

function Rows({ rows: all, noun }: { rows: RunRow[]; noun: string }) {
  const isMobile = useIsMobile()
  const [open, setOpen] = useState(false)
  // One row more than the cut is shown as it is: a button instead of a single row saves nothing.
  const cut = isMobile && all.length > PHONE_ROWS + 1
  const rows = cut && !open ? all.slice(0, PHONE_ROWS) : all
  const max = Math.max(1, ...all.map(r => r.n))
  const style = { '--rows3': Math.ceil(rows.length / 3), '--rows2': Math.ceil(rows.length / 2) } as CSSProperties
  return (
    <>
    <ul className="stats-run-grid" style={style}>
      {rows.map(r => {
        const cls = `stats-run-row${r.open ? '' : ' is-static'}${r.warn ? ' is-warn' : ''}${r.muted ? ' is-muted' : ''}`
        return (
          <li key={r.key}>
            <div className={cls} data-testid={r.testId} {...(r.open ? clickableProps(r.open) : {})}>
              <span className="stats-run-name">
                {r.flag ? <span className="stats-geo-flag" aria-hidden="true">{r.flag}</span> : null}
                <span className="stats-run-nm">{r.name}</span>
                {r.small && <small>{r.small}</small>}
              </span>
              <span className="stats-meter" aria-hidden="true"><i style={{ width: `${(r.n / max) * 100}%` }} /></span>
              <span className="stats-run-n">{r.n}</span>
              {r.open ? <ChevronRight size={14} className="stats-run-chev" aria-hidden="true" /> : <span aria-hidden="true" />}
            </div>
          </li>
        )
      })}
    </ul>
    {cut && (
      <button type="button" className="stats-showall stats-run-more" aria-expanded={open} onClick={e => {
        setOpen(!open)
        if (open) keepInView(e.currentTarget)
      }}>{open ? 'Show less' : `Show all ${all.length} ${noun}`}</button>
    )}
    </>
  )
}

/** Capacity as on the mockup: "361 BTC", "3.0 BTC", "0.42 BTC"; null when unknown. */
function btcShort(sat: number | null | undefined): string | null {
  if (sat == null || sat <= 0) return null
  const v = sat / 100_000_000
  return `${v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v.toFixed(2)} BTC`
}

const ccOf = (loc: string): string | undefined => {
  const i = loc.lastIndexOf(', ')
  const cc = i === -1 ? '' : loc.slice(i + 2)
  return cc.length === 2 ? cc : undefined
}

const mintWord = (n: number) => (n === 1 ? 'mint' : 'mints')

export function WhereMintsRunPanel({
  cities, cdn, unknownCount, conc, onlineMints, onCity, onHost, onNode, onLnHost,
}: {
  cities: CityEntry[]
  /** The CDN / anycast bucket (no city), null when there is none. */
  cdn: { loc: string; count: number } | null
  /** Online mints without a location. */
  unknownCount: number
  conc: StatsConcentration | null | undefined
  /** All online mints of the same answer, test mints included (the description says how many of those are left out). */
  onlineMints?: number | undefined
  onCity: (loc: string) => void
  onHost: (h: HostShare) => void
  onNode: (n: SharedNode) => void
  onLnHost: (p: LnHostPick) => void
}) {
  const hosts: HostShare[] = conc ? [...conc.topHosts, ...(conc.otherHosts.hosts ?? [])] : []
  const nodes: SharedNode[] = conc?.nodes ?? conc?.sharedNodes ?? []
  const lnHosts = conc?.lnHosts
  const lnHostRows: LnHostRow[] = lnHosts ? [...lnHosts.top, ...(lnHosts.other.hosts ?? [])] : []
  const lnLead = lnHosts ? lnHostsLead(lnHosts) : null
  const topHost = conc?.topHosts[0]
  const topCity = cities[0]

  const [picked, setPicked] = useState<RunTab | null>(null)
  const tab: RunTab = picked ?? (nodes.length > 0 ? 'ln' : hosts.length > 0 ? 'host' : 'cities')

  const cityTotal = cities.reduce((a, c) => a + c.count, 0) + (cdn?.count ?? 0)
  const sharedCount = conc?.sharedNodeCount ?? 0
  const figures: Record<RunTab, Figure> = {
    host: {
      label: 'Web hosting', num: topHost ? String(topHost.percent) : null, unit: '%', warn: (topHost?.percent ?? 0) >= 25,
      text: 'of online mints on one host',
      parts: hosts.map(h => ({ name: hostLabel(h.org, h.asn), n: h.mints })), total: conc?.hostedMints ?? 0,
    },
    ln: {
      label: 'Lightning nodes', num: conc ? String(conc.mintsOnSharedNodes) : null, warn: (conc?.mintsOnSharedNodes ?? 0) > 0,
      text: `${mintWord(conc?.mintsOnSharedNodes ?? 0)} on ${sharedCount} shared ${sharedCount === 1 ? 'node' : 'nodes'}`,
      parts: nodes.map(n => ({ name: readableAlias(n.info?.alias) ?? shortNodeKey(n.node), n: n.mints.length })), total: conc?.lnCheckedMints ?? 0,
    },
    lnh: {
      label: 'Node hosting', num: lnHosts?.top[0] ? String(lnHosts.top[0].percent) : null, unit: '%', warn: (lnHosts?.top[0]?.percent ?? 0) >= 20,
      text: 'of Lightning mints on one host',
      parts: lnHostRows.map(h => ({ name: hostLabel(h.org, h.asn), n: h.mints })), total: lnHosts?.mints ?? 0,
    },
    cities: {
      label: 'Cities', num: topCity ? String(topCity.count) : null,
      text: `${mintWord(topCity?.count ?? 0)} in one city`,
      parts: cities.map(c => ({ name: c.display, n: c.count })), total: cityTotal,
    },
  }
  const ORDER: RunTab[] = ['host', 'ln', 'lnh', 'cities']

  const cityRows: RunRow[] = [
    ...cities.map(c => ({ key: c.loc, name: c.display, flag: c.flag, small: ccOf(c.loc), n: c.count, open: () => onCity(c.loc) })),
    ...(cdn ? [{ key: cdn.loc, name: 'Behind a CDN', small: 'city unknown', n: cdn.count, muted: true, open: () => onCity(cdn.loc), testId: 'stats-run-cdn' }] : []),
    ...(unknownCount > 0 ? [{ key: 'Unknown', name: 'Location unknown', n: unknownCount, muted: true, open: () => onCity('Unknown') }] : []),
  ].sort((a, b) => b.n - a.n)
  const hostRows: RunRow[] = hosts.map(h => ({
    key: String(h.asn), name: hostLabel(h.org, h.asn), small: `AS${h.asn}`, n: h.mints, warn: h.percent >= 25,
    open: (h.mintList?.length ?? 0) > 0 ? () => onHost(h) : undefined, testId: 'stats-run-host',
  }))
  const nodeRows: RunRow[] = nodes.map(n => {
    const alias = n.info?.inGraph ? readableAlias(n.info.alias) : null
    return {
      key: n.node,
      name: alias ?? <code className="stats-run-key">{shortNodeKey(n.node)}</code>,
      small: n.info?.inGraph ? (btcShort(n.info.capacitySat) ?? (alias ? shortNodeKey(n.node) : undefined)) : n.info ? 'private' : undefined,
      n: n.mints.length, warn: n.mints.length > 1, open: () => onNode(n), testId: 'stats-run-node',
    }
  })
  const lnhRows: RunRow[] = [
    ...lnHostRows.map(h => ({
      key: String(h.asn), name: hostLabel(h.org, h.asn), small: `AS${h.asn}`, n: h.mints, warn: h.percent >= 20,
      open: (h.mintList?.length ?? 0) > 0 ? () => onLnHost({ tor: false, host: h }) : undefined, testId: 'stats-run-ln-host',
    })),
    ...(lnHosts && lnHosts.torOnly > 0 ? [{
      key: 'tor', name: 'Tor only', small: 'no network known', n: lnHosts.torOnly, muted: true, testId: 'stats-run-ln-tor',
      open: (lnHosts.torOnlyList?.length ?? 0) > 0 ? () => onLnHost({ tor: true, mintList: lnHosts.torOnlyList ?? [] }) : undefined,
    }] : []),
  ].sort((a, b) => b.n - a.n)

  const leads: Record<RunTab, ReactNode> = {
    host: topHost && conc ? <><b>{topHost.mints}</b> of {conc.hostedMints} online mints on {hostLabel(topHost.org, topHost.asn)}.</> : null,
    ln: conc && nodes.length > 0 ? <>
      <b>{nodes.length}</b> {nodes.length === 1 ? 'node' : 'nodes'} behind {conc.lnCheckedMints} {mintWord(conc.lnCheckedMints)}.
      {conc.sharedNodeCount > 0 && <> <b>{conc.mintsOnSharedNodes}</b> {mintWord(conc.mintsOnSharedNodes)} share {conc.sharedNodeCount} of them.</>}
    </> : null,
    lnh: lnLead ? <><b>{lnLead.n}</b> {lnLead.rest}.</> : null,
    cities: topCity ? <><b>{topCity.count}</b> in {topCity.display}{cdn ? <>, <b>{cdn.count}</b> behind a CDN</> : null}.</> : null,
  }
  const lnEmpty = !conc || conc.lnCheckedMints === 0
    ? 'No Lightning node known yet: each mint is checked once a day.'
    : conc.nodes ? 'No Lightning node known yet.' : `No two of the ${conc.lnCheckedMints} checked mints share a Lightning node.`
  const lists: Record<RunTab, { rows: RunRow[]; noun: string; empty: string; testId: string }> = {
    host: { rows: hostRows, noun: 'hosts', empty: 'No hosting data yet.', testId: 'stats-run-hosts' },
    ln: { rows: nodeRows, noun: 'nodes', empty: lnEmpty, testId: 'stats-run-nodes' },
    lnh: { rows: lnhRows, noun: 'networks', empty: 'No Lightning node hosting known yet.', testId: 'stats-run-ln-hosts' },
    cities: { rows: cityRows, noun: 'places', empty: 'No data', testId: 'stats-run-cities' },
  }
  const lnFoot = conc ? lnFootText(conc.lnCheckedMints, conc.liveMints) : 'Lightning nodes are checked once a day.'
  const foots: Record<RunTab, string> = {
    host: 'Network (AS) of the mint\u2019s API server.',
    ln: `${lnFoot} Capacity from mempool.space.`,
    lnh: 'Network of the public Lightning node behind each mint.',
    cities: 'City from the IP address of the mint\u2019s API server.',
  }

  // X4 (2026-12-22): how a list is made sits in the ⓘ of its lead sentence (it was a line under the list).
  const info = (k: RunTab) => <InfoTooltip iconSize={12} width={240} about={figures[k].label} text={foots[k]} />

  return (
    <section id="stats-hosting" className="stats-panel stats-run-panel" aria-labelledby="stats-run-title" data-testid="stats-where-run">
      <div className="stats-panel-head">
        <div>
          <h2 className="stats-panel-title stats-run-title" id="stats-run-title">
            Where the mints run
            <InfoTooltip iconSize={12} width={260} about="Where the mints run" text={WHERE_SOURCES_TEXT} />
          </h2>
          <div className="stats-panel-desc">{runDescText(conc?.liveMints, onlineMints)}</div>
        </div>
      </div>
      <div className="stats-run-st" role="tablist" aria-label="Where the mints run" data-testid="stats-run-tiles">
        {ORDER.map((k, i) => {
          const f = figures[k]
          return (
            <button key={k} type="button" role="tab" id={`stats-run-tab-${k}`} aria-selected={tab === k} aria-controls={`stats-run-panel-${k}`}
              tabIndex={tab === k ? 0 : -1} className="stats-run-stab" onClick={() => setPicked(k)}
              onKeyDown={e => {
                const n = e.key === 'ArrowRight' ? (i + 1) % ORDER.length : e.key === 'ArrowLeft' ? (i + ORDER.length - 1) % ORDER.length : -1
                if (n >= 0) { e.preventDefault(); setPicked(ORDER[n]!); document.getElementById(`stats-run-tab-${ORDER[n]!}`)?.focus() }
              }}>
              <span className="stats-run-st-lab">{f.label}</span>
              <span className="stats-run-st-ct">
                <b className={`stats-run-st-num${f.warn ? ' is-warn' : ''}`}>{f.num ?? '–'}{f.num !== null && f.unit ? <small>{f.unit}</small> : null}</b>
                <span className="stats-run-st-t">{f.text}</span>
              </span>
              <SegBar parts={f.parts} total={f.total} />
              <Legend parts={f.parts} />
            </button>
          )
        })}
      </div>
      {ORDER.map(k => {
        const l = lists[k]
        return (
          <div key={k} className="stats-run-col" role="tabpanel" id={`stats-run-panel-${k}`} aria-labelledby={`stats-run-tab-${k}`} hidden={tab !== k} data-testid={l.testId}>
            {leads[k] && <p className="stats-run-lead">{leads[k]} {info(k)}</p>}
            {l.rows.length === 0 ? <p className="stats-run-empty">{l.empty}{!leads[k] && <> {info(k)}</>}</p> : <Rows rows={l.rows} noun={l.noun} />}
          </div>
        )
      })}
    </section>
  )
}

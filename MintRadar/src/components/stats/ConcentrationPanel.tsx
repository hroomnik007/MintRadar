import { Link } from 'react-router-dom'
import { MintFavicon } from '../mint/MintFavicon'
import { FROM_STATS, rememberStatsScroll } from '../../utils/statsReturn'
import { hostLabel, mempoolNodeUrl, nodeSizeText, shortNodeKey, type StatsConcentration } from '../../utils/concentration'

// "Mints that can fail together" (2026-12-14, item 5b of the competitor comparison, owner-approved mockup
// m5-concentration-*.png): the hosting networks of the online mints and the Lightning nodes several mints share.
// Under the board like the Keysets v3 row, so the board's reserved heights are untouched (Layout shift rule).

export function ConcentrationPanel({ data, iconOf }: {
  data: StatsConcentration
  /** The mint's proxied icon from the known-mints list, if any. */
  iconOf: (url: string) => string | null | undefined
}) {
  const top = data.topHosts[0]
  return (
    <section className="stats-conc" aria-labelledby="stats-conc-title" data-testid="stats-concentration">
      <div className="stats-panel-head">
        <div>
          <h2 className="stats-panel-title" id="stats-conc-title">Mints that can fail together</h2>
          <div className="stats-panel-desc">When one hosting provider or Lightning node goes down, every mint on it goes down too.</div>
        </div>
      </div>
      <div className="stats-conc-figs">
        {top && (
          <div className="stats-conc-fig">
            <b className={top.percent >= 25 ? 'is-warn' : undefined}>{top.percent}%</b>
            <span>on one host ({hostLabel(top.org, top.asn)})</span>
          </div>
        )}
        <div className="stats-conc-fig">
          <b>{data.mintsOnSharedNodes}</b>
          <span>{data.mintsOnSharedNodes === 1 ? 'mint shares' : 'mints share'} a Lightning node</span>
        </div>
        <div className="stats-conc-fig">
          <b>{data.sharedNodeCount}</b>
          <span>shared {data.sharedNodeCount === 1 ? 'node' : 'nodes'}</span>
        </div>
      </div>
      <div className="stats-conc-cols">
        <div className="stats-conc-col">
          <h3 className="stats-conc-sub">Hosting of the mint API</h3>
          {data.topHosts.length === 0 ? (
            <p className="stats-conc-empty">No hosting data yet.</p>
          ) : (
            <ul className="stats-conc-hosts">
              {data.topHosts.map(h => (
                <li key={h.asn} className="stats-conc-host">
                  <span className="stats-conc-host-name">
                    <span>{hostLabel(h.org, h.asn)}</span>
                    <small>AS{h.asn}{h.country ? ` · ${h.country}` : ''}</small>
                  </span>
                  <span className="stats-meter" aria-hidden="true"><i style={{ width: `${(h.mints / Math.max(1, top?.mints ?? 1)) * 100}%` }} /></span>
                  <span className="stats-conc-host-n">{h.mints} <small>{h.percent}%</small></span>
                </li>
              ))}
            </ul>
          )}
          {data.otherHosts.mints > 0 && (
            <p className="stats-conc-more">
              {data.otherHosts.mints} more {data.otherHosts.mints === 1 ? 'mint' : 'mints'} on {data.otherHosts.networks} other {data.otherHosts.networks === 1 ? 'provider' : 'providers'}
            </p>
          )}
        </div>
        <div className="stats-conc-col">
          <h3 className="stats-conc-sub">Shared Lightning nodes</h3>
          {data.sharedNodes.length === 0 ? (
            <p className="stats-conc-empty">
              {data.lnCheckedMints === 0
                ? 'No Lightning node known yet: each mint is checked once a day.'
                : `No two of the ${data.lnCheckedMints} checked mints share a Lightning node.`}
            </p>
          ) : (
            <ul className="stats-conc-nodes">
              {data.sharedNodes.map(n => (
                <li key={n.node} className="stats-conc-node">
                  <div className="stats-conc-node-head">
                    {n.info?.inGraph && n.info.alias ? (
                      <span className="stats-conc-node-name" data-testid="stats-conc-node-name">
                        <span className="stats-conc-alias">{n.info.alias}</span>
                        <code className="stats-conc-key-sm">{shortNodeKey(n.node)}</code>
                      </span>
                    ) : (
                      <code className="stats-conc-key">{shortNodeKey(n.node)}</code>
                    )}
                    <span className="stats-conc-node-n">{n.mints.length} mints</span>
                  </div>
                  <NodeMeta node={n.node} info={n.info ?? null} />
                  {n.via === 'hint' && <div className="stats-conc-node-via">Reached through a liquidity provider</div>}
                  <div className="stats-conc-chips">
                    {n.mints.map(m => (
                      <Link key={m.url} to={`/mint/${encodeURIComponent(m.url)}`} state={FROM_STATS} onClick={rememberStatsScroll} className="stats-conc-chip">
                        <MintFavicon url={m.url} name={m.name} iconUrl={iconOf(m.url) ?? null} size={18} radius={4} />
                        <span>{m.name}</span>
                      </Link>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <p className="stats-conc-foot">
        Hosting from the network (ASN) of each mint's server, as on Mint Detail. Lightning node from a Lightning invoice the
        mint creates once a day for its smallest amount (a deposit quote that is never paid); node name, channels and
        capacity from the public Lightning graph on mempool.space. Online mints only, test mints left out.
      </p>
    </section>
  )
}

/** Channels and capacity with a link to the node on mempool.space, or a note that the node is not in the public graph. */
function NodeMeta({ node, info }: { node: string; info: StatsConcentration['sharedNodes'][number]['info'] | null }) {
  if (!info) return null
  if (!info.inGraph) {
    return <div className="stats-conc-node-meta" data-testid="stats-conc-node-private">Not in the public Lightning graph (private node)</div>
  }
  const size = nodeSizeText(info)
  const href = mempoolNodeUrl(node)
  if (!size && !href) return null
  return (
    <div className="stats-conc-node-meta" data-testid="stats-conc-node-meta">
      {size && <span>{size}</span>}
      {href && (
        <a href={href} target="_blank" rel="noopener noreferrer" className="stats-conc-node-link">
          mempool.space<span className="sr-only"> (opens in a new tab)</span>
        </a>
      )}
    </div>
  )
}

import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { MintFavicon } from '../mint/MintFavicon'
import { useMediaQuery } from '../../hooks/useIsMobile'
import { FROM_STATS, rememberStatsScroll } from '../../utils/statsReturn'
import { hostLabel, lnProgressText, mempoolNodeUrl, nodeSizeText, shortNodeKey, type HostShare, type StatsConcentration } from '../../utils/concentration'

// "Mints that can fail together" (2026-12-14, item 5b of the competitor comparison, owner-approved mockup
// m5-concentration-*.png): the hosting networks of the online mints and the Lightning nodes several mints share.
// Under the board, so the board's reserved heights are untouched (Layout shift rule).
// 2026-12-14 (owner's feedback): a hosting row opens to list its mints (chips to Mint Detail, like the shared nodes);
// "N more mints on M other providers" opens the rest of the networks; the Lightning column says how many mints the
// daily check has reached so far; sub-headings in sentence case like the rest of Stats.

export function ConcentrationPanel({ data, iconOf }: {
  data: StatsConcentration
  /** The mint's proxied icon from the known-mints list, if any. */
  iconOf: (url: string) => string | null | undefined
}) {
  const top = data.topHosts[0]
  const others = data.otherHosts.hosts ?? []
  const [openOthers, setShowOthers] = useState(false)
  // Owner 2026-12-16: from 769 px the two columns stand side by side and the Lightning column is far longer, so every
  // provider is listed at once (no "N more mints…" button in an empty column); narrower screens keep the button.
  const wide = useMediaQuery('(min-width: 769px)')
  const showOthers = wide || openOthers
  const lnProgress = lnProgressText(data.lnCheckedMints, data.liveMints)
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
          <h3 className="stats-conc-sub">Hosting providers</h3>
          {data.topHosts.length === 0 ? (
            <p className="stats-conc-empty">No hosting data yet.</p>
          ) : (
            <ul className="stats-conc-hosts">
              {data.topHosts.map(h => <HostRow key={h.asn} host={h} topMints={top?.mints ?? 1} iconOf={iconOf} />)}
              {showOthers && others.map(h => <HostRow key={h.asn} host={h} topMints={top?.mints ?? 1} iconOf={iconOf} />)}
            </ul>
          )}
          {data.otherHosts.mints > 0 && (others.length > 0 ? (wide ? null : (
            <button type="button" className="stats-conc-more is-button" aria-expanded={showOthers} onClick={() => setShowOthers(v => !v)} data-testid="stats-conc-more">
              {showOthers
                ? 'Show fewer providers'
                : `${data.otherHosts.mints} more ${data.otherHosts.mints === 1 ? 'mint' : 'mints'} on ${data.otherHosts.networks} other ${data.otherHosts.networks === 1 ? 'provider' : 'providers'}`}
            </button>
          )) : (
            <p className="stats-conc-more">
              {data.otherHosts.mints} more {data.otherHosts.mints === 1 ? 'mint' : 'mints'} on {data.otherHosts.networks} other {data.otherHosts.networks === 1 ? 'provider' : 'providers'}
            </p>
          ))}
        </div>
        <div className="stats-conc-col">
          <h3 className="stats-conc-sub">Shared Lightning nodes</h3>
          {lnProgress && <p className="stats-conc-progress" data-testid="stats-conc-ln-progress">{lnProgress}</p>}
          {data.sharedNodes.length === 0 ? (
            <p className="stats-conc-empty">
              {data.lnCheckedMints === 0
                ? (lnProgress ? 'No Lightning node known yet.' : 'No Lightning node known yet: each mint is checked once a day.')
                : `No two of the ${data.lnCheckedMints} checked mints share a Lightning node${lnProgress ? ' so far' : ''}.`}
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
                    {n.mints.map(m => <MintChip key={m.url} mint={m} iconOf={iconOf} />)}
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

function MintChip({ mint, iconOf }: { mint: { url: string; name: string }; iconOf: (url: string) => string | null | undefined }) {
  return (
    <Link to={`/mint/${encodeURIComponent(mint.url)}`} state={FROM_STATS} onClick={rememberStatsScroll} className="stats-conc-chip">
      <MintFavicon url={mint.url} name={mint.name} iconUrl={iconOf(mint.url) ?? null} size={18} radius={4} />
      <span>{mint.name}</span>
    </Link>
  )
}

/** One hosting network; a button that opens the list of its mints when the API sends it (older API: a plain row). */
function HostRow({ host: h, topMints, iconOf }: {
  host: HostShare; topMints: number; iconOf: (url: string) => string | null | undefined
}) {
  const [open, setOpen] = useState(false)
  const listId = useId()
  const body = (
    <>
      <span className="stats-conc-host-name">
        <span>{hostLabel(h.org, h.asn)}</span>
        <small>AS{h.asn}{h.country ? ` · ${h.country}` : ''}</small>
      </span>
      <span className="stats-meter" aria-hidden="true"><i style={{ width: `${(h.mints / Math.max(1, topMints)) * 100}%` }} /></span>
      <span className="stats-conc-host-n">{h.mints} <small>{h.percent}%</small></span>
    </>
  )
  if (!h.mintList || h.mintList.length === 0) return <li className="stats-conc-host">{body}</li>
  return (
    <li className="stats-conc-host-item">
      <button type="button" className="stats-conc-host is-button" aria-expanded={open} aria-controls={listId}
        onClick={() => setOpen(v => !v)} data-testid="stats-conc-host">
        {body}
        <svg className="stats-conc-chev" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {open && (
        <div className="stats-conc-chips stats-conc-host-mints" id={listId} data-testid="stats-conc-host-mints">
          {h.mintList.map(m => <MintChip key={m.url} mint={m} iconOf={iconOf} />)}
        </div>
      )}
    </li>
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

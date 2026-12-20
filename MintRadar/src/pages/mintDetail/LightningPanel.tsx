// "Lightning" panel of the Mint Detail Overview (report 2026-12-20, D4): the public node this mint's deposit invoice is
// reached through, from the daily quote check (backend quoteCheck.ts) and the Lightning graph (mempool.space, hourly).
// Facts only, no score. Shown only for a mint with a recent check (the API's freshness limit); a failed request shows LoadError.
import { Link } from 'react-router-dom'
import { Zap, ExternalLink } from 'lucide-react'
import { InfoTooltip } from '@/components/InfoTooltip'
import { LoadError } from '@/components/LoadError'
import { useLightningPublic } from '@/hooks/useLightningPublic'
import { formatCapacityBtc, mempoolNodeUrl, nodeHosting, nodeName, shortNodeKey } from '@/utils/lightningFormat'
import { formatTimeAgo } from '@/utils/mintFormatting'

export const LIGHTNING_ERROR = 'Could not load the Lightning node of this mint.'
const LIGHTNING_HINT = 'The mint\'s deposit invoice (the one you pay to add ecash) names the Lightning node the payment reaches. We read it once a day and look the node up in the public Lightning graph. This is a fact about where the mint is connected, not a rating.'

export function LightningPanel({ url, now }: { url: string; now: number }) {
  const { data, isError, refetch } = useLightningPublic()
  if (isError && data === undefined) {
    return <section className="md-panel md-ln-panel"><h2 className="md-panel-title">Lightning</h2><LoadError message={LIGHTNING_ERROR} onRetry={() => { void refetch() }} /></section>
  }
  const ln = data?.[url]
  if (!ln) return null
  const hosting = nodeHosting(ln)
  const capacity = formatCapacityBtc(ln.capacitySat)
  const mempool = mempoolNodeUrl(ln.node)
  const behind = ln.via === 'hint'
  return (
    <section className="md-panel md-ln-panel" aria-labelledby="md-ln-title" data-testid="ln-panel">
      <div className="md-ln-head">
        <h2 id="md-ln-title" className="md-panel-title md-title-tip"><Zap size={15} aria-hidden="true" className="md-ln-ic" />Lightning<InfoTooltip iconSize={13} width={260} about="Lightning" text={LIGHTNING_HINT} /></h2>
        <span className="md-ln-checked">checked {formatTimeAgo(new Date(ln.checkedAt), now)}</span>
      </div>
      <div className="md-info-row"><span className="md-info-label">{behind ? 'Reached through' : 'Node'}</span><span className="md-info-value md-ln-name">{nodeName(ln)}</span></div>
      {ln.inGraph === false ? (
        <p className="md-ln-note" data-testid="ln-not-in-graph">This node has no public announcement in the Lightning graph, so its channels and capacity are not known.</p>
      ) : ln.inGraph === null ? (
        <p className="md-ln-note">The node has not been looked up in the Lightning graph yet.</p>
      ) : (
        <>
          {ln.channels !== null && <div className="md-info-row"><span className="md-info-label">Channels</span><span className="md-info-value">{ln.channels.toLocaleString('en-US')}</span></div>}
          {capacity && <div className="md-info-row"><span className="md-info-label">Capacity</span><span className="md-info-value">{capacity}</span></div>}
          {hosting && <div className="md-info-row"><span className="md-info-label">Hosting</span><span className="md-info-value">{hosting}</span></div>}
        </>
      )}
      <div className="md-info-row"><span className="md-info-label">Node key</span><span className="md-info-value md-info-code">{shortNodeKey(ln.node)}</span></div>
      {behind && <p className="md-ln-note" data-testid="ln-behind">The mint's own node is not shown in the Lightning graph. This is the public node in front of it.</p>}
      {ln.sharedWith.length > 0 && (
        <div className="md-ln-shared" data-testid="ln-shared">
          <p className="md-ln-note">{ln.sharedWith.length === 1 ? 'One other mint is' : `${ln.sharedWith.length} other mints are`} reached through the same node. If it is down, they are affected together.</p>
          <ul className="md-ln-chips">
            {ln.sharedWith.map(m => <li key={m.url}><Link className="md-ln-chip" to={`/mint/${encodeURIComponent(m.url)}`}>{m.name}</Link></li>)}
          </ul>
        </div>
      )}
      {mempool && <a className="md-ln-link" href={mempool} target="_blank" rel="noopener noreferrer">View node on mempool.space <ExternalLink size={12} aria-hidden="true" /></a>}
    </section>
  )
}

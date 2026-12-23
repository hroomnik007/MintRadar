// "Lightning" panel of the Mint Detail Overview (report 2026-12-20, D4): the public node this mint's deposit invoice is
// reached through, from the daily quote check (backend quoteCheck.ts) and the Lightning graph (mempool.space, hourly).
// Facts only, no score. Shown only for a mint with a recent check (the API's freshness limit); a failed request shows LoadError.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Zap, ExternalLink, Share2, Copy, Check } from 'lucide-react'
import { InfoTooltip } from '@/components/InfoTooltip'
import { LoadError } from '@/components/LoadError'
import { MintFavicon } from '@/components/mint/MintFavicon'
import { useKnownMints } from '@/hooks/useKnownMints'
import { useLightningPublic } from '@/hooks/useLightningPublic'
import { formatCapacityBtc, mempoolNodeUrl, nodeHosting, nodeName, shortNodeKey } from '@/utils/lightningFormat'

export const LIGHTNING_ERROR = 'Could not load the Lightning node of this mint.'
const LIGHTNING_HINT = 'The mint\'s deposit invoice (the one you pay to add ecash) names the Lightning node the payment reaches. We read it once a day and look the node up in the public Lightning graph. This is a fact about where the mint is connected, not a rating. The mint\'s own node is often not in the graph; then this is the public node in front of it. Mints reached through the same node are affected together if it is down.'

export function LightningPanel({ url }: { url: string; now?: number }) {
  const [copied, setCopied] = useState(false)
  const { data, isError, refetch } = useLightningPublic()
  const { data: knownMints } = useKnownMints()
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
      </div>
      <div className="md-info-row"><span className="md-info-label">{behind ? 'Reached through' : 'Node'}</span><span className="md-info-value md-ln-name">{mempool ? <a className="md-ln-namelink" href={mempool} target="_blank" rel="noopener noreferrer" aria-label={`${nodeName(ln)}, view the node on mempool.space (opens a new tab)`}>{nodeName(ln)} <ExternalLink size={12} aria-hidden="true" /></a> : nodeName(ln)}</span></div>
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
      <div className="md-info-row"><span className="md-info-label">Node key</span><span className="md-info-value md-info-code">{shortNodeKey(ln.node)}
        <button type="button" className="md-copy-icon md-ln-copy" aria-label="Copy full node key"
          onClick={() => { void navigator.clipboard.writeText(ln.node).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000) }).catch(() => undefined) }}>
          {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
        </button></span></div>
      {ln.sharedWith.length > 0 && (
        <div className="md-ln-shared" data-testid="ln-shared">
          <p className="md-ln-shared-lead"><Share2 size={14} aria-hidden="true" className="md-ln-shared-ic" />Shared with {ln.sharedWith.length === 1 ? '1 other mint' : `${ln.sharedWith.length} other mints`}</p>
          <ul className="md-ln-chips">
            {ln.sharedWith.map(m => <li key={m.url}><Link className="md-ln-chip" to={`/mint/${encodeURIComponent(m.url)}`}><span className="md-ln-chip-ic" aria-hidden="true"><MintFavicon url={m.url} name={m.name} iconUrl={knownMints?.find(k => k.url === m.url)?.iconUrl ?? null} size={20} radius={5} /></span>{m.name}</Link></li>)}
          </ul>
        </div>
      )}
    </section>
  )
}

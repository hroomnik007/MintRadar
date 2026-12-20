// "Shared fate" panel of the Compare dialog (report 2026-12-20, M7): the hosting network and the public Lightning node of every
// compared mint, with a plain sentence when two or more share one. Always shown (not hidden by "Only differences": the
// point of the panel is exactly the rows that are equal). Facts only, no score; a failed request shows LoadError.
import type { CSSProperties } from 'react'
import { AlertTriangle } from 'lucide-react'
import type { KnownMint } from '@/hooks/useKnownMints'
import { useLightningPublic } from '@/hooks/useLightningPublic'
import { LoadError } from '@/components/LoadError'
import { fateSentence, sharedFate } from '@/utils/sharedFate'
import { formatCapacityBtc, nodeHosting, nodeName } from '@/utils/lightningFormat'

interface Props { mints: KnownMint[]; names: string[]; colsStyle: CSSProperties }

export function CompareSharedFate({ mints, names, colsStyle }: Props) {
  const { data: ln, isError, refetch, isPending } = useLightningPublic()
  const fm = mints.map((m, i) => ({ url: m.url, name: names[i] ?? m.url, netAsn: m.netAsn ?? null, netOrg: m.netOrg ?? null }))
  const groups = sharedFate(fm, ln)
  const inGroup = (kind: 'node' | 'host', i: number) => groups.some(g => g.kind === kind && g.indexes.includes(i))
  const anyHost = mints.some(m => typeof m.netAsn === 'number')
  const anyNode = !!ln && mints.some(m => ln[m.url])
  if (isPending || (!anyHost && !anyNode && !isError)) return null
  const row = (id: string, label: string, cell: (i: number) => string | null, shared?: 'node' | 'host') => (
    <div key={id} className="cx-row" data-row={id}>
      <div className="cx-lbl">{label}</div>
      <div className="cx-cols" style={colsStyle}>
        {mints.map((m, i) => {
          const v = cell(i)
          return <div key={m.url} className={`cx-val${shared && v && inGroup(shared, i) ? ' cx-shared' : ''}`}><span className="sr-only">{names[i]}: </span>{v ?? <span className="cx-muted">—</span>}</div>
        })}
      </div>
    </div>
  )
  return (
    <section className="cx-panel" aria-labelledby="cx-h-fate" data-testid="compare-shared-fate">
      <h3 id="cx-h-fate" className="cx-h">Shared fate</h3>
      <div className="cx-panel-body">
        {groups.map(g => (
          <div key={`${g.kind}-${g.label}`} className="cx-fate-note" role="note" data-testid="fate-note">
            <AlertTriangle size={16} aria-hidden="true" /><span>{fateSentence(g, fm)}</span>
          </div>
        ))}
        {isError && ln === undefined && <LoadError message="Could not load the Lightning nodes." onRetry={() => { void refetch() }} />}
        {anyHost && row('hosting', 'Hosting network', i => { const m = mints[i]!; return typeof m.netAsn === 'number' ? [m.netOrg, `AS${m.netAsn}`, m.netCountry].filter(Boolean).join(' · ') : null }, 'host')}
        {anyNode && row('ln-node', 'Lightning node', i => { const l = ln?.[mints[i]!.url]; return l ? nodeName(l) : null }, 'node')}
        {anyNode && row('ln-hosting', 'Node hosting', i => { const l = ln?.[mints[i]!.url]; return l ? nodeHosting(l) : null })}
        {anyNode && row('ln-size', 'Node size', i => {
          const l = ln?.[mints[i]!.url]
          if (!l || l.inGraph !== true || l.channels === null) return null
          const cap = formatCapacityBtc(l.capacitySat)
          return `${l.channels.toLocaleString('en-US')} channels${cap ? ` · ${cap}` : ''}`
        })}
        <p className="cx-fate-src">Amber means two or more of these mints share the value. Lightning node: our daily check of each mint's deposit invoice and the public Lightning graph.</p>
      </div>
    </section>
  )
}

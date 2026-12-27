// Who a stuck payment was going to: the Lightning node named by the invoice, looked up by our server (POST
// /api/lightning/nodes, backend lnNodeLookup.ts). Only the node keys leave the browser, in a body.
import { nodeSizeText, readableAlias } from './concentration'
import type { InvoiceFacts } from './bolt11'
import { shortNodeKey } from './lightningFormat'

export interface PublicNode { inGraph: boolean; alias: string | null; channels: number | null; capacitySat: number | null }
export type NodesByKey = Record<string, PublicNode | null>

/** The nodes of the invoice; {} when the lookup failed (then nothing is claimed about them). Rejects only on abort. */
export async function fetchInvoiceNodes(facts: InvoiceFacts, signal: AbortSignal): Promise<NodesByKey> {
  const keys = [...new Set([facts.payee, ...facts.hints].filter((k): k is string => k !== null))]
  if (keys.length === 0) return {}
  try {
    const res = await fetch('/api/lightning/nodes', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ keys }), credentials: 'omit', signal,
    })
    return res.ok ? ((await res.json()) as { nodes?: NodesByKey }).nodes ?? {} : {}
  } catch (err) {
    if (signal.aborted) throw err
    return {}
  }
}

export type Recipient =
  /** In the public graph. `capacityMsat` only when the invoice names no private route: those channels are not counted there. */
  | { kind: 'public'; name: string; size: string | null; capacityMsat: number | null }
  | { kind: 'private'; via: string }
  /** Neither in the public graph nor with a route in the invoice. */
  | { kind: 'no-route'; name: string }
  | { kind: 'unknown'; name: string }

export function recipientOf(facts: InvoiceFacts, nodes: NodesByKey): Recipient | null {
  if (facts.payee === null) return null
  const node = nodes[facts.payee]
  const name = readableAlias(node?.alias) ?? shortNodeKey(facts.payee)
  if (!node) return { kind: 'unknown', name }
  const hint = facts.hints[0]
  if (node.inGraph) {
    return {
      kind: 'public', name,
      size: nodeSizeText(node),
      capacityMsat: hint === undefined && node.capacitySat !== null ? node.capacitySat * 1000 : null,
    }
  }
  return hint === undefined ? { kind: 'no-route', name } : { kind: 'private', via: readableAlias(nodes[hint]?.alias) ?? shortNodeKey(hint) }
}

export function recipientText(r: Recipient): string {
  switch (r.kind) {
    case 'public': return [r.name, r.size].filter(Boolean).join(' · ')
    case 'private': return `Private node, reached through ${r.via}`
    case 'no-route': return `${r.name}, not in the public Lightning network`
    case 'unknown': return r.name
  }
}

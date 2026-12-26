// "Shared fate" (report 2026-12-20, M7): which of several mints can fail together, from two public facts: the Lightning node
// their deposit invoices are reached through (/api/mints/lightning) and the hosting network of their server (net_asn).
// Pure. Used by Compare and by the Watchlist check; facts and neutral wording only, no score.
import type { LightningByMint } from '@/hooks/useLightningPublic'
import { hostLabel } from '@/utils/concentration'
import { nodeName } from '@/utils/lightningFormat'

export interface FateMint { url: string; name: string; netAsn?: number | null; netOrg?: string | null }
export interface FateGroup {
  kind: 'node' | 'host'
  /** What they share: the node's name, or the hosting organisation. */
  label: string
  /** Positions in the input list, ascending. */
  indexes: number[]
}

/** "A", "A and B", "A, B and C". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

export function sharedFate(mints: readonly FateMint[], ln: LightningByMint | undefined): FateGroup[] {
  const groups: FateGroup[] = []
  const byNode = new Map<string, number[]>()
  const byAsn = new Map<number, number[]>()
  mints.forEach((m, i) => {
    const l = ln?.[m.url]
    if (l) byNode.set(l.node, [...(byNode.get(l.node) ?? []), i])
    if (typeof m.netAsn === 'number') byAsn.set(m.netAsn, [...(byAsn.get(m.netAsn) ?? []), i])
  })
  for (const [node, idx] of byNode) {
    if (idx.length < 2) continue
    const l = ln![mints[idx[0]!]!.url]!
    groups.push({ kind: 'node', label: nodeName({ alias: l.alias, node }), indexes: idx })
  }
  for (const [asn, idx] of byAsn) {
    if (idx.length < 2) continue
    groups.push({ kind: 'host', label: mints[idx[0]!]!.netOrg ?? `AS${asn}`, indexes: idx })
  }
  return groups
}

/** One sentence per group: "Forge, cashu.chat and NostrFeed Mint reach Lightning through the same node (ACINQ)." */
export function fateSentence(g: FateGroup, mints: readonly FateMint[]): string {
  const names = joinNames(g.indexes.map(i => mints[i]!.name))
  return g.kind === 'node'
    ? `${names} reach Lightning through the same node (${g.label}). If it goes down, deposits and withdrawals fail on all of them.`
    : `${names} run on the same hosting network (${g.label}). If it has an outage, they can go down together.`
}

/**
 * The Watchlist's one strip (U6, 2026-12-22): a line per kind of shared fact with every group in it, "Shared hosting: Forge
 * and LNpay Mint (DigitalOcean), Voltz Mint and mint.nostrzap.me (Cloudflare). An outage there can take both down."
 */
export function fateSummary(groups: readonly FateGroup[], mints: readonly FateMint[]): Array<{ kind: FateGroup['kind']; lead: string; text: string }> {
  return (['node', 'host'] as const).flatMap(kind => {
    const of = groups.filter(g => g.kind === kind)
    if (of.length === 0) return []
    const list = of.map(g => `${joinNames(g.indexes.map(i => mints[i]!.name))} (${g.kind === 'host' ? hostLabel(g.label, 0) : g.label})`).join(', ')
    const pairs = of.every(g => g.indexes.length === 2)
    const end = kind === 'node'
      ? `If ${of.length === 1 ? 'it' : 'one'} goes down, Lightning payments fail on ${pairs ? 'both' : 'all'} of its mints.`
      : `An outage there can take ${pairs ? 'both' : 'them'} down${pairs ? '' : ' together'}.`
    return [{ kind, lead: kind === 'node' ? `Shared Lightning ${of.length === 1 ? 'node' : 'nodes'}:` : 'Shared hosting:', text: `${list}. ${end}` }]
  })
}

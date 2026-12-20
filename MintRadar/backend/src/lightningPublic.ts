// "Lightning" panel of Mint Detail, Compare and the Watchlist check (report 2026-12-20, L1): per mint, the public Lightning
// node its deposit invoice is reached through, from the daily quote check (quoteCheck.ts) and the hourly graph lookup
// (lnNodeInfo.ts). Pure; routes/stats.ts feeds it the rows and serves the result from a stale-while-revalidate snapshot.
// No score, no verdict: facts only. The alias is untrusted text (lnNodeInfo.ts cleanAlias already limits it).
import { LN_NODE_MAX_AGE_MS, type LnNodeInfo } from './concentration.js'

export interface LightningRow {
  url: string
  name: string
  isTest: boolean
  lnPayee: string | null
  lnHintNodes: readonly string[] | null
  lnCheckedAt: Date | string | null
  lnNode: LnNodeInfo | null
}

export interface MintLightning {
  /** The public node key (33-byte compressed, hex): the first route-hint hop when there is one, else the invoice payee. */
  node: string
  /** 'hint': the mint's own node is private, behind this (usually a liquidity provider such as ACINQ); 'payee': the node itself. */
  via: 'hint' | 'payee'
  /** From the public graph; null / false until looked up or when the node has no public announcement. */
  inGraph: boolean | null
  alias: string | null
  channels: number | null
  capacitySat: number | null
  asNumber: number | null
  asOrg: string | null
  country: string | null
  checkedAt: string
  /** The other mints reached through the same node (test mints and stale checks left out), by name. */
  sharedWith: Array<{ url: string; name: string }>
}

export interface LightningPublic {
  mints: Record<string, MintLightning>
}

export function computeLightningPublic(rows: readonly LightningRow[], now: number): LightningPublic {
  const fresh: Array<{ row: LightningRow; node: string; via: 'hint' | 'payee'; at: number }> = []
  for (const r of rows) {
    if (r.lnPayee === null || r.lnCheckedAt === null) continue
    const at = new Date(r.lnCheckedAt).getTime()
    if (!Number.isFinite(at) || now - at > LN_NODE_MAX_AGE_MS) continue
    const hint = r.lnHintNodes?.[0] ?? null
    fresh.push({ row: r, node: hint ?? r.lnPayee, via: hint ? 'hint' : 'payee', at })
  }
  const byNode = new Map<string, Array<{ url: string; name: string }>>()
  for (const f of fresh) {
    if (f.row.isTest) continue
    const list = byNode.get(f.node) ?? []
    list.push({ url: f.row.url, name: f.row.name })
    byNode.set(f.node, list)
  }
  const mints: Record<string, MintLightning> = {}
  for (const f of fresh) {
    const info = f.row.lnNode
    mints[f.row.url] = {
      node: f.node,
      via: f.via,
      inGraph: info ? info.inGraph : null,
      alias: info?.alias ?? null,
      channels: info?.channels ?? null,
      capacitySat: info?.capacitySat ?? null,
      asNumber: info?.asNumber ?? null,
      asOrg: info?.asOrg ?? null,
      country: info?.country ?? null,
      checkedAt: new Date(f.at).toISOString(),
      sharedWith: (byNode.get(f.node) ?? []).filter(m => m.url !== f.row.url).sort((a, b) => a.name.localeCompare(b.name)),
    }
  }
  return { mints }
}

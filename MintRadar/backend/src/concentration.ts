// "Mints that can fail together" on Stats (2026-12-14, item 5b of the competitor comparison): how many online mints sit
// on one hosting network (ASN of the server's IP, as on Mint Detail) and which share one Lightning node (from the daily
// unpaid deposit invoice, quoteCheck.ts). Pure; routes/stats.ts feeds it the rows of its own mints query.
// Online mints only, known test mints left out (they are not where people keep money).

export const CONCENTRATION_TOP_HOSTS = 5
export const CONCENTRATION_MAX_NODES = 10
/** Rows of "Lightning node hosting" (ST3, 2026-12-16) before the rest is summed up. */
export const CONCENTRATION_TOP_LN_HOSTS = 6
/** A stored Lightning node older than this is not used (the mint has not answered a quote for a week). */
export const LN_NODE_MAX_AGE_MS = 7 * 24 * 3600_000

export interface ConcentrationRow {
  url: string
  name: string
  online: boolean
  isTest: boolean
  netAsn: number | null
  netOrg: string | null
  netCountry: string | null
  lnPayee: string | null
  lnHintNodes: readonly string[] | null
  lnCheckedAt: Date | string | null
  /** The public-graph data of the node this mint is grouped by (lnNodeInfo.ts, ln_nodes); null when not looked up yet. */
  lnNode?: LnNodeInfo | null
  /** false: the node row predates the hosting fields (not looked up with them yet): left out of lnHosts. */
  lnAsChecked?: boolean
}

export interface LnNodeInfo {
  /** false: mempool.space has no announcement for the key (a private node). */
  inGraph: boolean
  alias: string | null
  capacitySat: number | null
  channels: number | null
  /** Hosting network of the node (mempool.space as_number / as_organization / iso_code); null: Tor only or not yet known. */
  asNumber?: number | null
  asOrg?: string | null
  country?: string | null
}

export interface HostShare {
  asn: number; org: string | null; country: string | null; mints: number; percent: number
  /** The mints on this network, by name (the panel lists them when the row is opened). */
  mintList: Array<{ url: string; name: string }>
}
export interface SharedNode {
  /** The public node key the mints are reached through (33-byte compressed, hex). */
  node: string
  /** 'hint': for at least one of the mints the node is the first hop of its invoice's route hints (that mint's own node is
   *  private, behind it); 'payee': the payee of every invoice. One node is one group whatever its role. */
  via: 'hint' | 'payee'
  mints: Array<{ url: string; name: string }>
  /** Name, channels and capacity from the public Lightning graph; null until the node was looked up. */
  info: LnNodeInfo | null
}

export interface Concentration {
  /** Online, non-test mints with a known hosting network (the percentages' denominator). */
  hostedMints: number
  topHosts: HostShare[]
  /** Mints and distinct networks below the top list, and those networks themselves (most mints first). */
  otherHosts: { mints: number; networks: number; hosts: HostShare[] }
  /** Online, non-test mints: what lnCheckedMints counts towards ("checked 2 of 46 so far"). */
  liveMints: number
  /** Online, non-test mints with a Lightning node from the last 7 days. */
  lnCheckedMints: number
  /** Nodes shared by at least two such mints, most mints first. */
  sharedNodes: SharedNode[]
  /** Every node behind those mints (Stats C, owner-approved 2026-12-20: the panel lists all of them), most mints first,
   *  then the bigger capacity. */
  nodes: SharedNode[]
  /** Mints on a shared node (all of them, also beyond CONCENTRATION_MAX_NODES). */
  mintsOnSharedNodes: number
  sharedNodeCount: number
  /** "Lightning node hosting" (ST3): the network of the PUBLIC node behind each mint with a fresh node, by mints. */
  lnHosts: {
    /** Mints whose node is in the public graph with a known network (the percentages' denominator). */
    mints: number
    /** mintList (2026-12-17, owner: the rows must open like Hosting providers): the mints on that network, by name. */
    top: Array<{ asn: number; org: string | null; country: string | null; mints: number; percent: number; mintList: Array<{ url: string; name: string }> }>
    /** Mints and networks below the top rows, and those networks themselves (Stats C lists every row). */
    other: { mints: number; networks: number; hosts: Array<{ asn: number; org: string | null; country: string | null; mints: number; percent: number; mintList: Array<{ url: string; name: string }> }> }
    /** Mints whose public node has no clearnet address (or no network yet): "Tor only, no network known". */
    torOnly: number
    /** The Tor-only mints, by name (the grey row opens them too). */
    torOnlyList: Array<{ url: string; name: string }>
  }
}

const pct = (n: number, of: number): number => (of > 0 ? Math.round((n / of) * 100) : 0)

export function computeConcentration(rows: readonly ConcentrationRow[], now: number): Concentration {
  const live = rows.filter(r => r.online && !r.isTest)

  const byAsn = new Map<number, { org: string | null; country: string | null; mints: number; list: Array<{ url: string; name: string }> }>()
  for (const r of live) {
    if (r.netAsn === null) continue
    const e = byAsn.get(r.netAsn)
    if (e) {
      e.mints++
      e.list.push({ url: r.url, name: r.name })
      e.org ??= r.netOrg
      e.country ??= r.netCountry
    } else {
      byAsn.set(r.netAsn, { org: r.netOrg, country: r.netCountry, mints: 1, list: [{ url: r.url, name: r.name }] })
    }
  }
  const hostedMints = [...byAsn.values()].reduce((a, e) => a + e.mints, 0)
  const hosts = [...byAsn.entries()]
    .map(([asn, e]) => ({
      asn, org: e.org, country: e.country, mints: e.mints, percent: pct(e.mints, hostedMints),
      mintList: [...e.list].sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => b.mints - a.mints || a.asn - b.asn)
  const topHosts = hosts.slice(0, CONCENTRATION_TOP_HOSTS)
  const rest = hosts.slice(CONCENTRATION_TOP_HOSTS)

  const byNode = new Map<string, SharedNode>()
  const byLnAsn = new Map<number, { org: string | null; country: string | null; mints: number; list: Array<{ url: string; name: string }> }>()
  const lnTorOnly: Array<{ url: string; name: string }> = []
  let lnCheckedMints = 0
  for (const r of live) {
    if (r.lnPayee === null || r.lnCheckedAt === null) continue
    const at = new Date(r.lnCheckedAt).getTime()
    if (!Number.isFinite(at) || now - at > LN_NODE_MAX_AGE_MS) continue
    lnCheckedMints++
    const hint = r.lnHintNodes?.[0] ?? null
    const node = hint ?? r.lnPayee
    const info = r.lnNode ?? null
    if (info?.inGraph && r.lnAsChecked !== false) {
      const asn = info.asNumber ?? null
      const m = { url: r.url, name: r.name }
      if (asn === null) lnTorOnly.push(m)
      else {
        const h = byLnAsn.get(asn)
        if (h) { h.mints++; h.list.push(m); h.org ??= info.asOrg ?? null; h.country ??= info.country ?? null }
        else byLnAsn.set(asn, { org: info.asOrg ?? null, country: info.country ?? null, mints: 1, list: [m] })
      }
    }
    const e = byNode.get(node)
    const mint = { url: r.url, name: r.name }
    if (e) {
      e.mints.push(mint)
      if (hint) e.via = 'hint'
      e.info ??= r.lnNode ?? null
    } else {
      byNode.set(node, { node, via: hint ? 'hint' : 'payee', mints: [mint], info: r.lnNode ?? null })
    }
  }
  const nodes = [...byNode.values()]
    .map(n => ({ ...n, mints: [...n.mints].sort((a, b) => a.name.localeCompare(b.name)) }))
    .sort((a, b) => b.mints.length - a.mints.length || (b.info?.capacitySat ?? -1) - (a.info?.capacitySat ?? -1) || a.node.localeCompare(b.node))
  const shared = nodes
    .filter(n => n.mints.length >= 2)
    .sort((a, b) => b.mints.length - a.mints.length || a.node.localeCompare(b.node))

  const lnHostedMints = [...byLnAsn.values()].reduce((a, e) => a + e.mints, 0)
  const lnHosts = [...byLnAsn.entries()]
    .map(([asn, e]) => ({
      asn, org: e.org, country: e.country, mints: e.mints, percent: pct(e.mints, lnHostedMints),
      mintList: [...e.list].sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => b.mints - a.mints || a.asn - b.asn)
  const lnRest = lnHosts.slice(CONCENTRATION_TOP_LN_HOSTS)

  return {
    hostedMints,
    topHosts,
    otherHosts: { mints: rest.reduce((a, h) => a + h.mints, 0), networks: rest.length, hosts: rest },
    liveMints: live.length,
    lnCheckedMints,
    sharedNodes: shared.slice(0, CONCENTRATION_MAX_NODES),
    mintsOnSharedNodes: shared.reduce((a, n) => a + n.mints.length, 0),
    sharedNodeCount: shared.length,
    nodes,
    lnHosts: {
      mints: lnHostedMints,
      top: lnHosts.slice(0, CONCENTRATION_TOP_LN_HOSTS),
      other: { mints: lnRest.reduce((a, h) => a + h.mints, 0), networks: lnRest.length, hosts: lnRest },
      torOnly: lnTorOnly.length,
      torOnlyList: [...lnTorOnly].sort((a, b) => a.name.localeCompare(b.name)),
    },
  }
}

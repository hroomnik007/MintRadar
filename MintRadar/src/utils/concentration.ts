// The "Mints that can fail together" panel on Stats (2026-12-14): the payload of /api/stats `concentration`
// (backend/src/concentration.ts) and small display helpers.

/** A node's data from the public Lightning graph (backend lnNodeInfo.ts, mempool.space). */
export interface LnNodeInfo {
  inGraph: boolean; alias: string | null; capacitySat: number | null; channels: number | null
  /** The node's hosting network (ST3, 2026-12-16); null for a Tor-only node or one not looked up since. */
  asNumber?: number | null; asOrg?: string | null; country?: string | null
}

/** "Lightning node hosting" (ST3, report 1216c): the network of the public node behind each mint, by mints. */
export interface LnHosts {
  mints: number
  /** mintList since 2026-12-17 (owner: the rows must open like Hosting providers); absent from an older cached answer. */
  top: LnHostRow[]
  /** hosts: the rows below the top ones (Stats C, 2026-12-20); absent from an older cached answer. */
  other: { mints: number; networks: number; hosts?: LnHostRow[] }
  torOnly: number
  /** The Tor-only mints (since 2026-12-17). */
  torOnlyList?: Array<{ url: string; name: string }>
}

export interface LnHostRow {
  asn: number; org: string | null; country: string | null; mints: number; percent: number
  mintList?: Array<{ url: string; name: string }>
}

/** What a "Lightning node hosting" row opens: one network, or the grey Tor-only row. */
export type LnHostPick = { tor: false; host: LnHostRow } | { tor: true; mintList: Array<{ url: string; name: string }> }

/** A hosting network and, since 2026-12-14 (owner: the rows must show which mints), the mints on it. */
export interface HostShare {
  asn: number; org: string | null; country: string | null; mints: number; percent: number
  mintList?: Array<{ url: string; name: string }>
}

export interface StatsConcentration {
  hostedMints: number
  topHosts: HostShare[]
  otherHosts: { mints: number; networks: number; hosts?: HostShare[] }
  /** Online, non-test mints (since 2026-12-14): "checked N of M online mints so far". */
  liveMints?: number
  lnCheckedMints: number
  sharedNodes: Array<{ node: string; via: 'hint' | 'payee'; mints: Array<{ url: string; name: string }>; info?: LnNodeInfo | null }>
  mintsOnSharedNodes: number
  sharedNodeCount: number
  /** Every node behind the checked mints, most mints first (Stats C, 2026-12-20); absent from an older cached answer. */
  nodes?: StatsConcentration['sharedNodes']
  /** Since 2026-12-16 (ST3); absent from an older cached answer. */
  lnHosts?: LnHosts
}

// Company suffixes that only make a provider name longer ("Cloudflare, Inc." → "Cloudflare").
const ORG_SUFFIX_RE = /[,\s]+(?:inc\.?|llc|l\.l\.c\.|ltd\.?|limited|gmbh|ag|s\.?a\.?s?\.?|b\.?v\.?|corp\.?|corporation|co\.?|sp\. z o\.o\.|s\.r\.o\.|uab|oy|ab|pte\.? ltd\.?)$/i

/** A provider name without its company suffix; "AS<n>" when the network has no name. */
export function hostLabel(org: string | null, asn: number): string {
  let s = (org ?? '').trim()
  for (let i = 0; i < 2; i++) s = s.replace(ORG_SUFFIX_RE, '').trim()
  return s === '' ? `AS${asn}` : s
}

/** A node key shortened for display: the first 4 and the last 4 hex digits ("03a1…9f2c"). */
export function shortNodeKey(key: string): string {
  return key.length > 12 ? `${key.slice(0, 4)}…${key.slice(-4)}` : key
}

/**
 * A node's alias when it reads as a name. LND's default alias is the start of the node's key ("ed528ad49bedd1f7a638a"), a
 * number that only looks like one, so an alias of hex digits only (16 or more) gives null and the short key is shown.
 */
export function readableAlias(alias: string | null | undefined): string | null {
  const a = (alias ?? '').trim()
  return a === '' || /^[0-9a-f]{16,}$/i.test(a) ? null : a
}

/** The node's page on mempool.space (opened by the visitor on purpose); only for a well-formed node key. */
export function mempoolNodeUrl(key: string): string | null {
  return /^0[23][0-9a-f]{64}$/.test(key) ? `https://mempool.space/lightning/node/${key}` : null
}

/** "28 channels · 2.98 BTC" from the public graph; null when neither number is known. Capacity below 0.01 BTC in sats. */
export function nodeSizeText(info: LnNodeInfo): string | null {
  const parts: string[] = []
  if (info.channels !== null) parts.push(`${info.channels} ${info.channels === 1 ? 'channel' : 'channels'}`)
  if (info.capacitySat !== null) {
    parts.push(info.capacitySat >= 1_000_000
      ? `${(info.capacitySat / 100_000_000).toFixed(2)} BTC`
      : `${info.capacitySat.toLocaleString('en-US')} sat`)
  }
  return parts.length > 0 ? parts.join(' · ') : null
}

/** Progress of the daily Lightning check: "Checked 2 of 46 online mints so far" while not all are checked, else null. */
export function lnProgressText(checked: number, live: number | undefined): string | null {
  if (live === undefined || live <= 0 || checked >= live) return null
  return `Checked ${checked} of ${live} online mints so far. Each mint is checked once a day.`
}

/** ST3: the panel foot's Lightning sentence, "Lightning nodes are checked once a day: 36 of 43 online mints so far." */
export function lnFootText(checked: number, live: number | undefined): string {
  if (live === undefined || live <= 0 || checked >= live) return 'Lightning nodes are checked once a day.'
  return `Lightning nodes are checked once a day: ${checked} of ${live} online mints so far.`
}

/** ST3: the line under "Lightning node hosting": "7 of 23 on Hetzner Online" (the biggest network), null without data. */
export function lnHostsLead(h: LnHosts): { n: number; rest: string } | null {
  const top = h.top[0]
  if (!top || h.mints <= 0) return null
  return { n: top.mints, rest: `of ${h.mints} on ${hostLabel(top.org, top.asn)}` }
}

/** "42 online mints by city, hosting provider and Lightning node. The 4 online test mints are left out." */
export function runDescText(live: number | undefined, online: number | undefined): string {
  if (live === undefined) return 'Online mints by city, hosting provider and Lightning node.'
  const tests = online === undefined ? 0 : online - live
  return `${live} online ${live === 1 ? 'mint' : 'mints'} by city, hosting provider and Lightning node.`
    + (tests > 0 ? ` The ${tests === 1 ? 'one online test mint is' : `${tests} online test mints are`} left out.` : '')
}

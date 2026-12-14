// The "Mints that can fail together" panel on Stats (2026-12-14): the payload of /api/stats `concentration`
// (backend/src/concentration.ts) and small display helpers.

/** A node's data from the public Lightning graph (backend lnNodeInfo.ts, mempool.space). */
export interface LnNodeInfo { inGraph: boolean; alias: string | null; capacitySat: number | null; channels: number | null }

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

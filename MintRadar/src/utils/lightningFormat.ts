// Text for the public Lightning node of a mint (Mint Detail panel, Compare, Watchlist check; report 2026-12-20).
// Facts only: no score and no verdict. The alias is text from the Lightning graph (untrusted), shown as text only.
import type { MintLightning } from '@/hooks/useLightningPublic'
import { readableAlias } from '@/utils/concentration'

/** "361 BTC" from 36 111 511 053 sat, "0.30 BTC" under 10 BTC, "0.0021 BTC" under 0.01. null / 0: null. */
export function formatCapacityBtc(sat: number | null): string | null {
  if (sat === null || !Number.isFinite(sat) || sat <= 0) return null
  const btc = sat / 1e8
  if (btc >= 10) return `${Math.round(btc).toLocaleString('en-US')} BTC`
  if (btc >= 0.01) return `${btc.toFixed(2)} BTC`
  return `${btc.toFixed(4)} BTC`
}

/** "03864e…3f8f". */
export function shortNodeKey(key: string): string {
  return key.length <= 14 ? key : `${key.slice(0, 6)}…${key.slice(-4)}`
}

/** The node's name: its alias when the graph has a readable one (readableAlias), else the short key. */
export function nodeName(l: Pick<MintLightning, 'alias' | 'node'>): string {
  return readableAlias(l.alias) ?? shortNodeKey(l.node)
}

/** "Amazon.com · AS16509 · US"; null when the node's network is not known (Tor only, or not looked up). */
export function nodeHosting(l: Pick<MintLightning, 'asNumber' | 'asOrg' | 'country'>): string | null {
  if (l.asNumber === null) return null
  return [l.asOrg, `AS${l.asNumber}`, l.country].filter((p): p is string => typeof p === 'string' && p !== '').join(' · ')
}

export function mempoolNodeUrl(node: string): string | null {
  return /^[0-9a-f]{66}$/.test(node) ? `https://mempool.space/lightning/node/${node}` : null
}

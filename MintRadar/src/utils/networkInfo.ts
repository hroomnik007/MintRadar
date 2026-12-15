import type { KnownMint } from '@/hooks/useKnownMints'
import { truncateText } from '@/utils/auditCz'

// Formatters of the Overview "Network" card (public network facts about the mint host). Everything is
// measured by our own backend: IPv4 from DNS, AS number / organisation / country from the ipinfo.io lookup
// that also gives the city, the onion flag from the mint's own /v1/info. Pure. Every input is untrusted text
// or a number and is only ever rendered as text.

const NETWORK_NAME_MAX = 48

/** The mint host's IPv4 address as sent by our backend; anything that is not a plain dotted IPv4 address is dropped. */
export function ipv4Address(v: string | null | undefined): string | null {
  return typeof v === 'string' && /^(\d{1,3})(\.\d{1,3}){3}$/.test(v) && v.split('.').every(n => Number(n) <= 255) ? v : null
}

/** "AS14061 DigitalOcean": the name is what follows the first " - " (else the whole text), cut at the first comma, capped at 48 characters. */
export function networkLabel(asn: number | undefined, asName: string | undefined): string | null {
  let name = typeof asName === 'string' ? asName : ''
  const dash = name.indexOf(' - ')
  if (dash >= 0) name = name.slice(dash + 3)
  const comma = name.indexOf(',')
  if (comma >= 0) name = name.slice(0, comma)
  name = truncateText(name.replace(/\s+/g, ' ').trim(), NETWORK_NAME_MAX)
  const as = typeof asn === 'number' && Number.isFinite(asn) ? `AS${asn}` : ''
  const out = [as, name].filter(Boolean).join(' ')
  return out === '' ? null : out
}

/** English country name from the two-letter code; the code itself when the name is unknown. null without a usable code. */
export function countryName(code: string | undefined): string | null {
  if (typeof code !== 'string' || !/^[A-Z]{2}$/.test(code)) return null
  try {
    const name = new Intl.DisplayNames(['en'], { type: 'region' }).of(code)
    return name && name !== 'Unknown Region' ? name : code
  } catch {
    return code
  }
}

export function torLabel(onion: boolean | undefined): string | null {
  return onion === true ? 'Onion address available' : onion === false ? 'No onion address' : null
}

export interface TorCheckRow { ok: boolean; text: string; sub: string }

function agoText(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60_000))
  if (min < 60) return `${min} min ago`
  const h = Math.floor(min / 60)
  return h < 48 ? `${h} h ago` : `${Math.floor(h / 24)} days ago`
}

/**
 * The "Over Tor" row (2026-12-14): the newest Tor check ("Reachable · 2.4 s" / "Not reachable") and the last 7 days
 * ("29 of 30 checks in 7 days · last 2 h ago"). null without a usable summary (the plain Tor row stays).
 */
export function torCheckRow(t: KnownMint['torCheck'], now: number = Date.now()): TorCheckRow | null {
  if (!t || !Number.isInteger(t.ok) || !Number.isInteger(t.total) || t.total <= 0 || t.ok < 0 || t.ok > t.total) return null
  const at = Date.parse(t.lastAt)
  if (!Number.isFinite(at)) return null
  const ms = t.lastLatencyMs
  const text = t.lastOk ? `Reachable${typeof ms === 'number' && ms >= 0 ? ` · ${(ms / 1000).toFixed(1)} s` : ''}` : 'Not reachable'
  return { ok: t.lastOk, text, sub: `${t.ok} of ${t.total} ${t.total === 1 ? 'check' : 'checks'} in 7 days · last ${agoText(now - at)}` }
}

/** Days before the end at which the certificate row turns amber; the same as the server's DM (tlsExpiry.ts TLS_WARN_DAYS). */
export const TLS_WARN_DAYS = 14
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Valid until 24 Dec 2026", "… (in 9 days)" inside TLS_WARN_DAYS (soon), "Expired on 24 Dec 2026"; null without a date. */
export function tlsLabel(iso: string | null | undefined, now: number = Date.now()): { text: string; soon: boolean } | null {
  const t = typeof iso === 'string' ? Date.parse(iso) : NaN
  if (!Number.isFinite(t)) return null
  const d = new Date(t)
  const date = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`
  const ms = t - now
  if (ms <= 0) return { text: `Expired on ${date}`, soon: true }
  const days = Math.floor(ms / 86_400_000)
  if (days > TLS_WARN_DAYS) return { text: `Valid until ${date}`, soon: false }
  const when = days >= 2 ? `in ${days} days` : days === 1 ? 'in 1 day' : 'within a day'
  return { text: `Valid until ${date} (${when})`, soon: true }
}

export interface NetworkRows {
  ip: string | null
  network: string | null
  country: { name: string } | null
  tor: string | null
  /** Absent when there is no Tor check (older API, no onion address, no check yet). */
  torCheck?: TorCheckRow
  tls: { text: string; soon: boolean } | null
}

/**
 * null when there is nothing to show (the card is not rendered). An offline mint without an address shows "Not resolved"
 * in the IP row (N5, 2026-11-27: "Offline" there read as a value of the IP).
 */
export function networkRows(m: Partial<Pick<KnownMint, 'ipAddress' | 'netAsn' | 'netOrg' | 'netCountry' | 'hasOnion' | 'online' | 'tlsExpiresAt' | 'torCheck'>> | null | undefined, now: number = Date.now()): NetworkRows | null {
  const country = countryName(m?.netCountry ?? undefined)
  const rows: NetworkRows = {
    ip: ipv4Address(m?.ipAddress) ?? (m?.online === false ? 'Not resolved' : null),
    network: networkLabel(m?.netAsn ?? undefined, m?.netOrg ?? undefined),
    country: country ? { name: country } : null,
    tor: torLabel(m?.hasOnion ?? undefined),
    tls: tlsLabel(m?.tlsExpiresAt, now),
  }
  const tor = m?.hasOnion === true ? torCheckRow(m.torCheck, now) : null
  if (tor) rows.torCheck = tor
  return Object.values(rows).some(v => v !== null) ? rows : null
}

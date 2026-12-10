// TLS certificate expiry of the tracked mints (2026-12-10, analysis batch 7). Once a day a TLS handshake with each
// https mint that answered in the last 24 hours reads the end date of its certificate (valid_to); Mint Detail shows it
// and subscribers get one DM when it is TLS_WARN_DAYS or fewer away (notifyTlsExpiry). The handshake uses safeLookup
// (no private addresses, DNS pinned) and never sends a request; a failed handshake leaves the stored date unchanged.
import tls from 'node:tls'
import net from 'node:net'
import pLimit from 'p-limit'
import { pool } from './db.js'
import { safeLookup, isBlockedIpString } from './ssrf.js'
import { notifyTlsExpiry } from './nostrService.js'

export const TLS_CHECK_TIMEOUT_MS = 10_000
export const TLS_WARN_DAYS = 14
const TLS_CHECK_CONCURRENCY = 5

/** The certificate's end date from a TLS handshake with the mint's host, or null (not https, .onion, failure). */
export function readCertExpiry(url: string, timeoutMs: number = TLS_CHECK_TIMEOUT_MS): Promise<Date | null> {
  let u: URL
  try { u = new URL(url) } catch { return Promise.resolve(null) }
  if (u.protocol !== 'https:' || u.hostname.endsWith('.onion')) return Promise.resolve(null)
  const host = u.hostname.replace(/^\[|\]$/g, '')
  // net.connect does not call `lookup` for an IP literal: check it here.
  if (net.isIP(host) && isBlockedIpString(host)) return Promise.resolve(null)
  return new Promise(resolve => {
    let done = false
    const socket = tls.connect({
      host,
      port: u.port === '' ? 443 : Number(u.port),
      ...(net.isIP(host) ? {} : { servername: host }),
      lookup: safeLookup,
      // Only the date is read: an expired or otherwise invalid certificate must still be readable.
      rejectUnauthorized: false,
    })
    const finish = (d: Date | null): void => {
      if (done) return
      done = true
      clearTimeout(timer)
      socket.destroy()
      resolve(d)
    }
    const timer = setTimeout(() => finish(null), timeoutMs)
    socket.once('secureConnect', () => {
      const t = Date.parse(socket.getPeerCertificate()?.valid_to ?? '')
      finish(Number.isFinite(t) ? new Date(t) : null)
    })
    socket.once('error', () => finish(null))
  })
}

/** True when the certificate ends within TLS_WARN_DAYS and has not ended yet. */
export function isTlsExpirySoon(expiresAt: Date, now: Date = new Date()): boolean {
  const ms = expiresAt.getTime() - now.getTime()
  return ms > 0 && ms <= TLS_WARN_DAYS * 86_400_000
}

/** The daily job: read, store, warn. Returns how many mints were checked and how many dates were read. */
export async function refreshTlsExpiry(read: (url: string) => Promise<Date | null> = readCertExpiry): Promise<{ checked: number; read: number }> {
  const res = await pool.query(
    `SELECT m.url FROM mints m
      WHERE m.url LIKE 'https://%'
        AND EXISTS (SELECT 1 FROM mint_history h WHERE h.url = m.url AND h.online AND h.checked_at > now() - INTERVAL '24 hours')`,
  )
  const urls = (res.rows as { url: string }[]).map(r => r.url)
  const limit = pLimit(TLS_CHECK_CONCURRENCY)
  let readCount = 0
  await Promise.all(urls.map(url => limit(async () => {
    const expiresAt = await read(url)
    if (!expiresAt) return
    readCount++
    await pool.query('UPDATE mints SET tls_expires_at = $2, tls_checked_at = now() WHERE url = $1', [url, expiresAt])
    if (isTlsExpirySoon(expiresAt)) await notifyTlsExpiry(url, expiresAt)
  })))
  return { checked: urls.length, read: readCount }
}

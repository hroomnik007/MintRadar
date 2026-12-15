// Per-mint link preview image (owner 2026-12-15, review N6 = backlog #4): GET /api/og/mint-image?url=<mint url>.
//
// A 1200 x 630 PNG drawn as SVG and rasterised with @resvg/resvg-wasm (WebAssembly, no native binary: the backend image
// installs with --omit=optional, which would drop resvg-js's platform packages). Fonts: static TTF instances of the
// site's own MintRadar Sans (OFL; backend/assets/fonts, made from public/fonts with fontTools), passed as buffers, so
// no system font is ever used. Content: mint name (escaped; Latin-1 only, else the host), host, Reliability Score with
// its band, status, and 30 daily uptime bars. Nothing is fetched from the mint.

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { initWasm, Resvg } from '@resvg/resvg-wasm'
import { pool } from './db.js'
import { SCORE_BAND_HIGH, SCORE_BAND_MODERATE } from './shared/methodology.js'
import { publicMintNameOrHost } from './mintNames.js'
import { escapeHtml, formatUptime30d } from './og.js'

export const OG_IMAGE_DAYS = 30

export interface OgImageData {
  name: string
  host: string
  score: number | null
  status: 'online' | 'offline'
  /** Oldest first, OG_IMAGE_DAYS entries: share of successful checks that day (0–100), null = no checks. */
  days: Array<number | null>
}

const BG = '#0b1512'
const PANEL = '#132019'
const TEXT = '#f2f7f4'
const TEXT2 = '#b7c8c0'
const TEXT3 = '#7f948a'
const COPPER = '#d98a5a'
const GREEN = '#45ad8c'
const AMBER = '#d3a446'
const RED = '#db6a5d'
const EMPTY = '#25332c'

const band = (s: number): { word: string; color: string } =>
  s >= SCORE_BAND_HIGH ? { word: 'High', color: GREEN } : s >= SCORE_BAND_MODERATE ? { word: 'Moderate', color: AMBER } : { word: 'Low', color: RED }

/** Bar colour of one day: the Stats/Compare 30-day strip rule (green ≥ 99 %, amber ≥ 90 %, red below, dim without data). */
export function dayColor(pct: number | null): string {
  if (pct === null) return EMPTY
  return pct >= 99 ? GREEN : pct >= 90 ? AMBER : RED
}

/** The name as drawn: only characters the bundled font has (printable Latin-1), else the host. At most 32 characters. */
export function drawableName(name: string, host: string): string {
  const kept = name.replace(/[^\x20-\x7e\u00a0-\u00ff]/g, '').replace(/\s+/g, ' ').trim()
  const n = kept.length >= 2 ? kept : host
  return n.length > 32 ? `${n.slice(0, 31).trimEnd()}…` : n
}

export function renderOgSvg(d: OgImageData): string {
  const name = drawableName(d.name, d.host)
  // ~0.62 em per character of the bold face, 1056 px of room: a 32-character name gets 53 px, a short one 76 px.
  const nameSize = Math.min(76, Math.floor(1056 / (name.length * 0.62)))
  const showHost = name !== d.host
  const measured = d.days.filter((x): x is number => x !== null)
  const avg = measured.length > 0 ? measured.reduce((a, b) => a + b, 0) / measured.length : null
  const bars = d.days.map((pct, i) => {
    const x = 640 + i * 16.8
    return `<rect x="${x.toFixed(1)}" y="392" width="12" height="96" rx="3" fill="${dayColor(pct)}"/>`
  }).join('')
  const score = d.score === null
    ? `<text x="72" y="470" font-size="64" font-weight="700" fill="${TEXT2}">Score pending</text>`
    : (() => {
        const b = band(d.score)
        return `<text x="68" y="488" font-size="168" font-weight="700" fill="${b.color}">${Math.round(d.score)}</text>`
          + `<text x="${d.score >= 100 ? 380 : 290}" y="430" font-size="40" font-weight="700" fill="${b.color}">${b.word}</text>`
          + `<text x="${d.score >= 100 ? 380 : 290}" y="476" font-size="28" fill="${TEXT2}">Reliability Score</text>`
      })()
  const statusColor = d.status === 'online' ? GREEN : RED
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" font-family="MintRadar Sans OG">`
    + `<rect width="1200" height="630" fill="${BG}"/>`
    + `<rect x="32" y="32" width="1136" height="566" rx="28" fill="${PANEL}"/>`
    + `<circle cx="88" cy="96" r="14" fill="none" stroke="${COPPER}" stroke-width="4"/><circle cx="88" cy="96" r="5" fill="${COPPER}"/>`
    + `<text x="116" y="106" font-size="30" font-weight="700" fill="${TEXT}">MintRadar</text>`
    + `<text x="1112" y="106" font-size="26" fill="${TEXT3}" text-anchor="end">mintradar.org</text>`
    + `<text x="72" y="${showHost ? 222 : 236}" font-size="${nameSize}" font-weight="700" fill="${TEXT}">${escapeHtml(name)}</text>`
    + (showHost ? `<text x="72" y="276" font-size="30" fill="${TEXT2}">${escapeHtml(d.host)}</text>` : '')
    + score
    + `<circle cx="652" cy="340" r="9" fill="${statusColor}"/>`
    + `<text x="672" y="350" font-size="28" font-weight="700" fill="${TEXT}">${d.status === 'online' ? 'Online' : 'Offline'}</text>`
    + `<text x="1144" y="350" font-size="26" fill="${TEXT2}" text-anchor="end">${avg === null ? 'No checks yet' : `${formatUptime30d(avg)}% uptime, 30 days`}</text>`
    + bars
    + `<text x="640" y="530" font-size="22" fill="${TEXT3}">30 days ago</text><text x="1144" y="530" font-size="22" fill="${TEXT3}" text-anchor="end">today</text>`
    + `<text x="72" y="562" font-size="22" fill="${TEXT3}">A health signal, not a measure of solvency.</text>`
    + `</svg>`
}

// --- rasterising ---------------------------------------------------------------------------------------------------

let ready: Promise<Uint8Array[]> | null = null
function init(): Promise<Uint8Array[]> {
  if (!ready) {
    ready = (async () => {
      await initWasm(readFileSync(join(dirname(require.resolve('@resvg/resvg-wasm')), 'index_bg.wasm')))
      const fontDir = join(__dirname, '..', 'assets', 'fonts')
      return ['MintRadarSansOG-Regular.ttf', 'MintRadarSansOG-Bold.ttf'].map(f => new Uint8Array(readFileSync(join(fontDir, f))))
    })()
    ready.catch(() => { ready = null })
  }
  return ready
}

export async function renderOgPng(d: OgImageData): Promise<Buffer> {
  const fonts = await init()
  const r = new Resvg(renderOgSvg(d), { font: { fontBuffers: fonts, loadSystemFonts: false, defaultFontFamily: 'MintRadar Sans OG' }, fitTo: { mode: 'original' } })
  try {
    return Buffer.from(r.render().asPng())
  } finally {
    r.free()
  }
}

// --- data ----------------------------------------------------------------------------------------------------------

/** The image data of a tracked mint, or null. Two indexed queries (mints row + latest probe, 30 daily buckets). */
export async function fetchOgImageData(url: string, now: Date = new Date()): Promise<OgImageData | null> {
  const m = await pool.query(
    `SELECT m.name, m.last_reliability_score, latest.online AS latest_online
       FROM mints m
       LEFT JOIN LATERAL (SELECT online FROM mint_history WHERE url = m.url ORDER BY checked_at DESC, id DESC LIMIT 1) latest ON true
      WHERE m.url = $1`,
    [url],
  )
  if (m.rows.length === 0) return null
  const row = m.rows[0] as { name: string | null; last_reliability_score: number | null; latest_online: boolean | null }
  const h = await pool.query(
    `SELECT to_char(date_trunc('day', checked_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS day,
            COUNT(*)::int AS total, SUM(CASE WHEN online THEN 1 ELSE 0 END)::int AS ok
       FROM mint_history
      WHERE url = $1 AND checked_at >= $2
      GROUP BY 1`,
    [url, new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (OG_IMAGE_DAYS - 1))).toISOString()],
  )
  const byDay = new Map((h.rows as Array<{ day: string; total: number; ok: number }>).map(r => [r.day, r]))
  const days: Array<number | null> = []
  for (let i = OG_IMAGE_DAYS - 1; i >= 0; i--) {
    const key = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i)).toISOString().slice(0, 10)
    const r = byDay.get(key)
    days.push(r && r.total > 0 ? (r.ok / r.total) * 100 : null)
  }
  const host = (() => { try { return new URL(url).hostname } catch { return url } })()
  const score = row.last_reliability_score === null || row.last_reliability_score === undefined ? null : Number(row.last_reliability_score)
  return {
    name: publicMintNameOrHost(row.name, url),
    host,
    score: score !== null && Number.isFinite(score) ? score : null,
    status: row.latest_online === false ? 'offline' : 'online',
    days,
  }
}

// --- cache: one PNG per mint for an hour, at most OG_CACHE_MAX mints, concurrent requests share one render ----------

const OG_CACHE_TTL_MS = 60 * 60_000
const OG_CACHE_MAX = 300
const cache = new Map<string, { at: number; png: Buffer | null }>()
const inflight = new Map<string, Promise<Buffer | null>>()

/** The PNG of a tracked mint (null = not tracked), from the cache when it is younger than an hour. */
export async function ogImageFor(url: string, now: number = Date.now()): Promise<Buffer | null> {
  const hit = cache.get(url)
  if (hit && now - hit.at < OG_CACHE_TTL_MS) return hit.png
  const running = inflight.get(url)
  if (running) return running
  const job = (async () => {
    const data = await fetchOgImageData(url, new Date(now))
    const png = data ? await renderOgPng(data) : null
    if (cache.size >= OG_CACHE_MAX && !cache.has(url)) cache.delete(cache.keys().next().value as string)
    cache.set(url, { at: now, png })
    return png
  })()
  inflight.set(url, job)
  try {
    return await job
  } finally {
    inflight.delete(url)
  }
}

export function _resetOgImageCacheForTest(): void {
  cache.clear()
  inflight.clear()
}

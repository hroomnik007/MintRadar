// Reliability Score badge for mint operators' websites (owner 2026-12-15, review N2): GET /api/badge?url=<mint url>.
//
// A small SVG ("MintRadar | 92 High") that another site embeds with <img>. Everything in it comes from fixed words and
// numbers: the mint's name and the request are never written into the image, so there is nothing to escape and nothing
// to inject. The bands are the display bands of the whole site (SCORE_BAND_HIGH / SCORE_BAND_MODERATE).
// nginx sends Cross-Origin-Resource-Policy: cross-origin for /api/badge (map $mintradar_corp, deploy/nginx.conf), or
// browsers would refuse the image on other sites.

import { pool } from './db.js'
import type { BadgeState } from './shared/badgeSvg.js'

export { badgeValue, renderBadgeSvg, type BadgeState } from './shared/badgeSvg.js'

/** The badge state of a tracked mint, or 'untracked'. Score null = pending; the last probe offline = offline. */
export async function fetchBadgeState(url: string): Promise<BadgeState> {
  const result = await pool.query(
    `SELECT m.last_reliability_score, latest.online AS latest_online
       FROM mints m
       LEFT JOIN LATERAL (SELECT online FROM mint_history WHERE url = m.url ORDER BY checked_at DESC, id DESC LIMIT 1) latest ON true
      WHERE m.url = $1`,
    [url],
  )
  if (result.rows.length === 0) return { kind: 'untracked' }
  const row = result.rows[0] as { last_reliability_score: number | null; latest_online: boolean | null }
  if (row.latest_online === false) return { kind: 'offline' }
  const score = row.last_reliability_score === null || row.last_reliability_score === undefined ? null : Number(row.last_reliability_score)
  return score === null || !Number.isFinite(score) ? { kind: 'pending' } : { kind: 'score', score }
}

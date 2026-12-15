// Reliability Score badge for mint operators' websites (owner 2026-12-15, review N2): GET /api/badge?url=<mint url>.
//
// A small SVG ("MintRadar | 92 High") that another site embeds with <img>. Everything in it comes from fixed words and
// numbers: the mint's name and the request are never written into the image, so there is nothing to escape and nothing
// to inject. The bands are the display bands of the whole site (SCORE_BAND_HIGH / SCORE_BAND_MODERATE).
// nginx sends Cross-Origin-Resource-Policy: cross-origin for /api/badge (map $mintradar_corp, deploy/nginx.conf), or
// browsers would refuse the image on other sites.

import { pool } from './db.js'
import { SCORE_BAND_HIGH, SCORE_BAND_MODERATE } from './shared/methodology.js'

export type BadgeState =
  | { kind: 'score'; score: number }
  | { kind: 'pending' }
  | { kind: 'offline' }
  | { kind: 'untracked' }

// Text on the right part, and its background. Dark text (#0b1512) on each background reaches at least 4.5:1.
const INK = '#0b1512'
const PANEL = '#132019'
const LABEL_INK = '#f2f7f4'
const COPPER = '#d98a5a'
const GREEN = '#45ad8c'
const AMBER = '#d3a446'
const RED = '#db6a5d'
const NEUTRAL = '#b7c8c0'

export function badgeValue(state: BadgeState): { text: string; fill: string; title: string } {
  switch (state.kind) {
    case 'score': {
      const s = Math.max(0, Math.min(100, Math.round(state.score)))
      const band = s >= SCORE_BAND_HIGH ? 'High' : s >= SCORE_BAND_MODERATE ? 'Moderate' : 'Low'
      return { text: `${s} ${band}`, fill: band === 'High' ? GREEN : band === 'Moderate' ? AMBER : RED, title: `MintRadar Reliability Score: ${s} of 100 (${band})` }
    }
    case 'pending': return { text: 'Score pending', fill: NEUTRAL, title: 'MintRadar Reliability Score: pending (the mint is new)' }
    case 'offline': return { text: 'Offline', fill: RED, title: 'MintRadar: the mint did not answer the last check' }
    case 'untracked': return { text: 'Not tracked', fill: NEUTRAL, title: 'MintRadar: this address is not a tracked mint' }
  }
}

// Width of a text in Verdana-like 11 px, rounded up; textLength then fits the glyphs to exactly that width, so a
// fallback font never overflows the box.
const textWidth = (t: string, bold = false): number => Math.ceil((bold ? 1.1 : 1) * [...t].reduce((w, c) => w + (c === ' ' ? 3.5 : /[0-9]/.test(c) ? 7 : /[A-Z]/.test(c) ? 7.5 : /[il]/.test(c) ? 3 : /[mw]/.test(c) ? 9.5 : 6.4), 0))

export function renderBadgeSvg(state: BadgeState): string {
  const v = badgeValue(state)
  const label = 'MintRadar'
  const lw = 22 + textWidth(label) + 8 // dot + gap + text + padding
  const vw = 8 + textWidth(v.text, true) + 8
  const w = lw + vw
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="20" viewBox="0 0 ${w} 20" role="img" aria-label="${v.title}"><title>${v.title}</title>`
    // No clipPath (an id could collide when the SVG is inlined): rounded whole, rounded value part, its left corners squared.
    + `<rect width="${w}" height="20" rx="4" fill="${PANEL}"/><rect x="${lw}" width="${vw}" height="20" rx="4" fill="${v.fill}"/>`
    + `<rect x="${lw}" width="4" height="20" fill="${v.fill}"/>`
    + `<circle cx="11" cy="10" r="4" fill="none" stroke="${COPPER}" stroke-width="1.5"/><circle cx="11" cy="10" r="1.5" fill="${COPPER}"/>`
    + `<g font-family="Verdana,DejaVu Sans,Geneva,sans-serif" font-size="11">`
    + `<text x="22" y="14" fill="${LABEL_INK}" textLength="${textWidth(label)}" lengthAdjust="spacingAndGlyphs">${label}</text>`
    + `<text x="${lw + 8}" y="14" fill="${INK}" font-weight="bold" textLength="${textWidth(v.text, true)}" lengthAdjust="spacingAndGlyphs">${v.text}</text>`
    + `</g></svg>`
}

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

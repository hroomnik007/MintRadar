// The picture of the Reliability Score badge (GET /api/badge, badge.ts). Pure, no imports beyond the bands: the page
// /for-operators draws its examples with the same code. The two copies (backend/src/shared, src/utils) must stay
// identical (sharedModules.test.ts).

import { SCORE_BAND_HIGH, SCORE_BAND_MODERATE } from './methodology.js'

export type BadgeState =
  | { kind: 'score'; score: number }
  | { kind: 'pending' }
  | { kind: 'offline' }
  | { kind: 'untracked' }

// Text on the right part, and its background. Dark text (#0b1512) on each background reaches at least 4.5:1.
const INK = '#0b1512'
const PANEL = '#132019'
const LABEL_INK = '#f2f7f4'
const GREEN = '#45ad8c'
const AMBER = '#d3a446'
const RED = '#db6a5d'
const NEUTRAL = '#b7c8c0'

// The site's logo (public/favicon.svg without its tile, so the badge's own dark part is the ground), 16 px in the 20 px high badge.
const LOGO = '<g transform="translate(5 2) scale(.571) translate(-2 -2)" fill="none">'
  + '<circle cx="16" cy="16" r="13" fill="#17251f"/>'
  + '<g fill="#5cc9a3"><path d="M16 16 8.29 6.81A12 12 0 0 1 11.9 4.72Z" opacity=".07"/><path d="M16 16 11.9 4.72A12 12 0 0 1 16 4Z" opacity=".14"/>'
  + '<path d="M16 16V4a12 12 0 0 1 4.1.72Z" opacity=".25"/><path d="M16 16 20.1 4.72a12 12 0 0 1 3.61 2.09Z" opacity=".4"/>'
  + '<path d="M16 16 23.71 6.81A12 12 0 0 1 26.39 10Z" opacity=".58"/></g>'
  + '<circle cx="16" cy="16" r="13" stroke="#5cc9a3" stroke-width="1.7"/><circle cx="16" cy="16" r="6.5" stroke="#5cc9a3" stroke-width=".8" opacity=".35"/>'
  + '<path d="M16 16 26.39 10" stroke="#9ddfc5" stroke-width="1.7" stroke-linecap="round"/><circle cx="16" cy="16" r="1.7" fill="#9ddfc5"/>'
  + '<circle cx="10.2" cy="20.6" r="3.6" fill="#d98a5a" opacity=".25"/><circle cx="10.2" cy="20.6" r="1.9" fill="#d98a5a"/></g>'
const LABEL_X = 27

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
  const lw = LABEL_X + textWidth(label) + 8 // logo + gap + text + padding
  const vw = 8 + textWidth(v.text, true) + 8
  const w = lw + vw
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="20" viewBox="0 0 ${w} 20" role="img" aria-label="${v.title}"><title>${v.title}</title>`
    // No clipPath (an id could collide when the SVG is inlined): rounded whole, rounded value part, its left corners squared.
    + `<rect width="${w}" height="20" rx="4" fill="${PANEL}"/><rect x="${lw}" width="${vw}" height="20" rx="4" fill="${v.fill}"/>`
    + `<rect x="${lw}" width="4" height="20" fill="${v.fill}"/>`
    + LOGO
    + `<g font-family="Verdana,DejaVu Sans,Geneva,sans-serif" font-size="11">`
    + `<text x="${LABEL_X}" y="14" fill="${LABEL_INK}" textLength="${textWidth(label)}" lengthAdjust="spacingAndGlyphs">${label}</text>`
    + `<text x="${lw + 8}" y="14" fill="${INK}" font-weight="bold" textLength="${textWidth(v.text, true)}" lengthAdjust="spacingAndGlyphs">${v.text}</text>`
    + `</g></svg>`
}

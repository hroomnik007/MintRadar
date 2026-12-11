/** Colour of an uptime percentage on Mint Detail (the 24h tile and the score breakdown's uptime row). */
export function uptimeColor(pct: number | null | undefined): string {
  if (pct === null || pct === undefined) return 'var(--text3)'
  if (pct >= 80) return 'var(--accent)'
  if (pct >= 50) return 'var(--amber)'
  return 'var(--red)'
}

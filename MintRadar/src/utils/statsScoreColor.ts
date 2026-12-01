/** Colour of a Reliability Score figure on Stats (the Most reliable rule): green from 70, ochre from 40, red below. */
export function statsScoreColor(score: number | null): string {
  if (score === null) return 'var(--text3)'
  return score >= 70 ? 'var(--accent)' : score >= 40 ? 'var(--amber)' : 'color-mix(in srgb, var(--red) 80%, var(--text))'
}

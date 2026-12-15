import { SCORE_BAND_HIGH, SCORE_BAND_MODERATE } from '@/utils/methodology'
/** Colour of a Reliability Score figure on Stats (the Most reliable rule): green from SCORE_BAND_HIGH (80), ochre from SCORE_BAND_MODERATE (40), red below. */
export function statsScoreColor(score: number | null): string {
  if (score === null) return 'var(--text3)'
  return score >= SCORE_BAND_HIGH ? 'var(--accent)' : score >= SCORE_BAND_MODERATE ? 'var(--amber)' : 'color-mix(in srgb, var(--red) 80%, var(--text))'
}

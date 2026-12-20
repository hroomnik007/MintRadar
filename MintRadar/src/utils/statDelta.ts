// S1 (report 2026-12-20): the change of a Stats figure since the end of yesterday (UTC), as the text under the figure.
// `goodWhen` says which direction is better, so the tone is never decided by the sign alone.
export interface StatDelta { text: string; tone: 'good' | 'bad' | 'same' }

export function statDelta(now: number | null | undefined, before: number | null | undefined, goodWhen: 'up' | 'down', unit = '', decimals = 0): StatDelta | null {
  if (typeof now !== 'number' || typeof before !== 'number' || !Number.isFinite(now) || !Number.isFinite(before)) return null
  const d = Math.round((now - before) * 10 ** decimals) / 10 ** decimals
  if (d === 0) return { text: 'same as yesterday', tone: 'same' }
  const sign = d > 0 ? '+' : '\u2212'
  const abs = Math.abs(d).toFixed(decimals)
  return { text: `${sign}${abs}${unit} since yesterday`, tone: (d > 0) === (goodWhen === 'up') ? 'good' : 'bad' }
}

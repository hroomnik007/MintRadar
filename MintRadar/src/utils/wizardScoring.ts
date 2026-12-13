import type { KnownMint } from '@/hooks/useKnownMints'
import { bayesianRating, RATING_PRIOR } from '@/utils/bayesianRating'
import { LATENCY_SLOW_MS, LATENCY_VERY_SLOW_MS } from '@/utils/mintFormatting'

// Scoring behind the Tools page "Best mint for me" wizard. Pure; Tools.tsx supplies the inputs.

export type WizardCheck = 'fast' | 'reliable' | 'ln' | 'seed' | 'p2pk' | 'ws'
export type SizeOption = 'small' | 'medium' | 'large'

export type Weights = { latency: number; reliability: number; nuts: number; reviews: number }

type CoreWeights = Omit<Weights, 'reviews'>

const FAST_WEIGHTS: CoreWeights = { latency: 0.6, reliability: 0.3, nuts: 0.1 }
const RELIABLE_WEIGHTS: CoreWeights = { latency: 0.2, reliability: 0.7, nuts: 0.1 }

// Share of the final score that comes from community reviews. Deliberately small: the reviews are
// self-published on Nostr, so they nudge the order of otherwise close mints and never decide it.
// The other three weights are scaled by (1 - REVIEWS_WEIGHT), so all four still sum to 1.
export const REVIEWS_WEIGHT = 0.1

// "Preferred software" (wizard option): a SOFT preference worth this many points of the 0..100 Reliability Score. It is its
// own constant, independent of REVIEWS_WEIGHT. The final score is on a 0..1 scale where one Reliability point is
// `weights.reliability / 100`, so the credit is SOFTWARE_PREFERENCE_BONUS / 100 * weights.reliability (softwarePreferenceCredit):
// a mint of the preferred software outranks another mint only when that one leads by less than about this many points
// of Reliability (all else equal), never by 10.
export const SOFTWARE_PREFERENCE_BONUS = 3

/** The score credit (same scale as `weightsFor` scores) of a mint of the preferred software, for the weights of this search. */
export function softwarePreferenceCredit(w: Pick<Weights, 'reliability'>): number {
  return (SOFTWARE_PREFERENCE_BONUS / 100) * w.reliability
}

// A mint needs at least this many rated reviews before its rating counts at all.
export const MIN_REVIEWS_FOR_SCORE = 3

// Fast+Reliable both checked → average the two vectors (each already sums to
// 1, so the average does too — no separate re-normalization step needed).
// Neither checked (only filter-type checks selected) → falls back to the
// Reliable weights, per spec.
function baseWeightsFor(checks: Set<WizardCheck>): CoreWeights {
  const fast = checks.has('fast')
  const reliable = checks.has('reliable')
  if (fast && reliable) {
    return {
      latency: (FAST_WEIGHTS.latency + RELIABLE_WEIGHTS.latency) / 2,
      reliability: (FAST_WEIGHTS.reliability + RELIABLE_WEIGHTS.reliability) / 2,
      nuts: (FAST_WEIGHTS.nuts + RELIABLE_WEIGHTS.nuts) / 2,
    }
  }
  if (fast) return FAST_WEIGHTS
  return RELIABLE_WEIGHTS
}

/**
 * Latency component, 0..1, from the browser measurement of one "Find my mint" click.
 *
 * "Fast from here" selected: relative to the slowest measured candidate, so a faster mint always ranks higher.
 * Not selected: latency only penalises a slow mint, in the bands the cards colour (LATENCY_SLOW_MS,
 * LATENCY_VERY_SLOW_MS). The relative value was used here too until 2026-11-13; it changes on every click
 * (one measurement, network noise), and at the "Reliable" weight a few percent of it outweighed a whole
 * Reliability point, so two identical searches could name a different #1.
 * A mint without a measurement (failed, timed out, blocked by CORS) gets 0 in both modes.
 */
export function latencyScore(latencyMs: number | null, maxLatencyMs: number, fastSelected: boolean): number {
  if (latencyMs === null) return 0
  if (fastSelected) return 1 - latencyMs / Math.max(maxLatencyMs, 1)
  if (latencyMs < LATENCY_SLOW_MS) return 1
  if (latencyMs < LATENCY_VERY_SLOW_MS) return 0.5
  return 0
}

/**
 * Without "Fast from here", latency is only a tie-break: it is worth at most this many points of the 0..100 Reliability
 * Score (same scale as SOFTWARE_PREFERENCE_BONUS), so it can only reorder mints whose other parts are this close. With the
 * full latency weight a failed or slow browser measurement (CORS, a timeout, the 2000 ms band edge) was worth up to about
 * 28 Reliability points under "Reliable", and two identical searches could still name a different #1 (2026-11-14).
 */
export const LATENCY_TIE_BREAK_POINTS = 2

/**
 * The latency part of a wizard score (same 0..1 scale as the other parts of `weightsFor`).
 * "Fast from here" selected: the full latency weight, relative to the slowest measured candidate.
 * Not selected: the latency band (latencyScore) times a credit of LATENCY_TIE_BREAK_POINTS Reliability points.
 */
export function latencyPart(w: Pick<Weights, 'latency' | 'reliability'>, latencyMs: number | null, maxLatencyMs: number, fastSelected: boolean): number {
  const s = latencyScore(latencyMs, maxLatencyMs, fastSelected)
  return fastSelected ? w.latency * s : (LATENCY_TIE_BREAK_POINTS / 100) * w.reliability * s
}

// Larger stored balances carry more risk if the mint turns out unreliable, so
// shift weight toward reliability — proportionally reducing latency/nuts so the
// three weights still sum to 1.
const LARGE_RELIABILITY_BOOST = 0.15

export function weightsFor(checks: Set<WizardCheck>, size: SizeOption): Weights {
  const base = baseWeightsFor(checks)
  let core = base
  if (size === 'large') {
    const scale = (1 - base.reliability - LARGE_RELIABILITY_BOOST) / (1 - base.reliability)
    core = { latency: base.latency * scale, reliability: base.reliability + LARGE_RELIABILITY_BOOST, nuts: base.nuts * scale }
  }
  const keep = 1 - REVIEWS_WEIGHT
  return {
    latency: core.latency * keep,
    reliability: core.reliability * keep,
    nuts: core.nuts * keep,
    reviews: REVIEWS_WEIGHT,
  }
}

/**
 * Review component, 0..1. The Bayesian-adjusted average (same prior as the Rating sort, so one 5★ review
 * can't beat many good ones) mapped from the 1–5 scale. A mint with no usable rating gets the neutral
 * value (the prior itself), so having no reviews neither helps nor hurts. Unusable means: no average,
 * fewer than MIN_REVIEWS_FOR_SCORE rated reviews, or a flagged review surge (possible manipulation).
 * Operator reviews are already excluded from reviewAvgRating/reviewRatedCount by the backend.
 */
export function reviewsScore(
  mint: Pick<KnownMint, 'reviewAvgRating' | 'reviewRatedCount' | 'reviewCount' | 'reviewSurge'>,
): number {
  const n = mint.reviewRatedCount ?? mint.reviewCount ?? 0
  const usable = mint.reviewAvgRating != null && n >= MIN_REVIEWS_FOR_SCORE && !mint.reviewSurge
  const adjusted = usable ? bayesianRating(mint.reviewAvgRating as number, n) : RATING_PRIOR
  return (adjusted - 1) / 4
}

/** The weighted parts of one wizard score (same 0..1 scale as the score itself); `software` is the preference credit. */
export interface WizardParts { latency: number; reliability: number; nuts: number; reviews: number; software: number }

export interface WhyBestEntry {
  parts: WizardParts
  latencyMs: number | null
  mint: Pick<KnownMint, 'reliabilityScore' | 'nutCount' | 'reviewAvgRating' | 'reviewRatedCount' | 'reviewCount' | 'reviewSurge'>
}

/** Fallback line under #1 when there is no concrete reason to give (no runner-up, or nothing ahead of it). */
export const WHY_BEST_FALLBACK = 'Best match for your filters'

/**
 * U5 (UI/UX report 2026-11-22): up to `max` concrete reasons why the first result is ahead of the second, from the
 * parts of the wizard score where #1 gains the most over #2 (largest gain first). Only positive facts about #1 are
 * said; a part where #1 is not ahead is left out. Empty when there is no runner-up or no part puts #1 ahead.
 */
export function whyBestReasons(best: WhyBestEntry, runnerUp: WhyBestEntry | null, max = 2): string[] {
  if (!runnerUp) return []
  const gains = (Object.keys(best.parts) as (keyof WizardParts)[])
    .map(k => ({ k, gain: best.parts[k] - runnerUp.parts[k] }))
    .filter(g => g.gain > 1e-9)
    .sort((a, b) => b.gain - a.gain)
  const out: string[] = []
  for (const { k } of gains) {
    const text = reasonText(k, best, runnerUp)
    if (text) out.push(text)
    if (out.length >= max) break
  }
  // Review 2026-11-28 (W1): when #1 has the lower Reliability Score, the line says so, or the shown scores (98 above
  // 99) would contradict "Best match".
  const b = best.mint.reliabilityScore, o = runnerUp.mint.reliabilityScore
  if (out.length > 0 && b != null && o != null && b < o) {
    out.push(o - b <= NEARLY_SAME_SCORE ? `Reliability Score nearly the same (${b} vs ${o})` : `Reliability Score lower (${b} vs ${o})`)
  }
  return out
}

/** Up to this many Reliability points below #2, the W1 line calls the two scores "nearly the same". */
export const NEARLY_SAME_SCORE = 3

function reasonText(k: keyof WizardParts, best: WhyBestEntry, other: WhyBestEntry): string | null {
  switch (k) {
    case 'reliability':
      return best.mint.reliabilityScore != null && other.mint.reliabilityScore != null
        ? `higher Reliability Score (${best.mint.reliabilityScore} vs ${other.mint.reliabilityScore})`
        : null
    case 'reviews': {
      const n = best.mint.reviewRatedCount ?? best.mint.reviewCount ?? 0
      const usable = best.mint.reviewAvgRating != null && n >= MIN_REVIEWS_FOR_SCORE && !best.mint.reviewSurge
      // A mint without usable ratings is never praised for them (it can only be ahead because #2's are weak).
      if (!usable) return null
      const mine = `${(best.mint.reviewAvgRating as number).toFixed(1)}★ from ${n}`
      const on = other.mint.reviewRatedCount ?? other.mint.reviewCount ?? 0
      const theirs = other.mint.reviewAvgRating != null && on > 0 ? `${other.mint.reviewAvgRating.toFixed(1)}★ from ${on}` : null
      // Review 2026-11-28 (W1): a lower average with more ratings wins because many ratings count for more; say that,
      // not "better reviews" beside a higher average.
      if (theirs && other.mint.reviewAvgRating! >= best.mint.reviewAvgRating!) return `rated by more people (${mine} vs ${theirs})`
      return theirs ? `better reviews (${mine} vs ${theirs})` : `better reviews (${mine} ratings)`
    }
    case 'nuts':
      return best.mint.nutCount != null && other.mint.nutCount != null ? `more NUTs supported (${best.mint.nutCount} vs ${other.mint.nutCount})` : null
    case 'latency':
      // No numbers here: the row already gives #1's latency (the reason line when speed was asked for, else the meta
      // line), and the latency is said once per row. Until 2026-12-13 this read "faster from your browser (30 vs 31 ms)"
      // above "30 ms from your browser".
      if (best.latencyMs === null) return null
      return other.latencyMs !== null ? 'faster from your browser' : 'reachable from your browser'
    case 'software':
      return 'your preferred software'
  }
}

/** The line under #1: "Best match: " and the reasons, or the fallback sentence. */
export function whyBestText(reasons: readonly string[]): string {
  return reasons.length > 0 ? `Best match: ${reasons.join(' · ')}` : WHY_BEST_FALLBACK
}

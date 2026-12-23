// Review-list formatting shared by the Mint Detail page (Overview tile, review modal) and its Reviews tab
// (src/pages/mintDetail/ReviewsTab.tsx). Moved verbatim from MintDetail.tsx; only `export` was added.

// The one short npub form lives in src/utils/npub.ts; re-exported for the Mint Detail imports.
export { shortNpub } from '@/utils/npub'
export function formatReviewDate(ts: number): string {
  return new Date(ts * 1000).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
}

/** A five-character ★/☆ string for a rating, rounded to whole stars. */
export function starString(rating: number): string {
  const full = Math.max(0, Math.min(5, Math.round(rating)))
  return '★'.repeat(full) + '☆'.repeat(5 - full)
}
export interface MergedReviewCandidate {
  id: string
  pubkey: string
  rating: number | null
  comment: string
  createdAt: number
  source: 'mintradar' | 'nostr'
  profile?: { name?: string; nip05?: string; picture?: string; fromServer?: boolean }
}

// RV1 (report 1216c, owner-approved 2026-12-16): the review scale in plain English (it was "steer clear", "rough", "does the
// job", "solid", "works great": idioms a non-native reader may not know). Shown as "4 · Works well" on hover / focus and
// after the choice.
export const RATING_WORDS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: 'Avoid it',
  2: 'Often fails',
  3: 'Works, with problems',
  4: 'Works well',
  5: 'Works great',
}

/** The line under the stars: the hovered / focused star previews its word, else the chosen one, else the prompt. */
export function ratingLine(rating: number, hover: number): { n: number | null; text: string } {
  const v = hover || rating
  return v >= 1 && v <= 5 ? { n: v, text: RATING_WORDS[v as 1 | 2 | 3 | 4 | 5] } : { n: null, text: 'Choose 1 to 5 stars' }
}

/** D4: the reviews somebody wrote, and the ones without a text (only stars, or nothing), each in the given order. */
export function splitByText<T extends { comment: string }>(reviews: readonly T[]): [T[], T[]] {
  return [reviews.filter(r => r.comment.trim() !== ''), reviews.filter(r => r.comment.trim() === '')]
}

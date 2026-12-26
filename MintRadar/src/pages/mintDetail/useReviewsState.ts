// The review state of Mint Detail (moved out of MintDetail.tsx on 2026-12-15, no change in behaviour): the stored list
// (GET /api/mints/nostr-reviews), the lazy live relay read, their merge, the filter chips, the pager, the #review-<id>
// deep link and the NIP-05 checks of the page on screen. The tile numbers and the operator rule stay in MintDetail.
import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useMintReviews } from '@/hooks/useMintReviews'
import { useVerifiedNip05 } from '@/hooks/useVerifiedNip05'
import { mergeStoredAndLiveReviews, visibleReviews, withServerProfileFallback, contactListedKeys, type ServerAuthorProfile } from '@/utils/reviewUtils'
import { splitByText, type MergedReviewCandidate } from './reviewFormat'
import { type MintTab } from './mintTabs'

// Must match backend/src/index.ts's NOSTR_REVIEWS_CACHE_TTL — that endpoint's
// cache is only as fresh as this value lets the frontend re-ask for it, so a
// staleTime longer than the backend TTL silently defeats a backend-side
// shortening (this happened once already: backend TTL was cut from 10min to
// 2min while this stayed at 10min, so nothing changed for users). No shared
// workspace between the two packages (same caveat as NOSTR_REVIEWS_RELAYS in
// docs/claude/reviews-and-nostr.md's "Reviews Feature" section) — keep both in sync by hand.
const NOSTR_REVIEWS_STALE_TIME_MS = 2 * 60 * 1000 // 2 minutes

// RE1 (owner-approved review 2026-12-16): 10 at a time, "Show 10 more" adds the next 10 (it was 5 per page, "Page 1 of 20").
export const REVIEWS_PER_PAGE = 10

interface ReviewsStateArgs {
  url: string
  activeTab: MintTab
  setActiveTab: Dispatch<SetStateAction<MintTab>>
  showReviewModal: boolean
  /** The signed-in viewer's pubkey: their own just-published review is added to the list. */
  viewerPubkey: string | null
}

export function useReviewsState({ url, activeTab, setActiveTab, showReviewModal, viewerPubkey }: ReviewsStateArgs) {
  // A failed request must end in the error state, never in a cached []: an empty list
  // would read as "0 reviews" for the staleTime while the card shows the DB count.
  const { data: nostrReviewsData, isError: storedReviewsFailed } = useQuery({
    queryKey: ['mint', 'nostr-reviews', url],
    queryFn: async () => {
      const res = await fetch(`/api/mints/nostr-reviews?url=${encodeURIComponent(url)}`)
      if (!res.ok) throw new Error('Failed to fetch stored reviews')
      return res.json() as Promise<Array<{ id: string; pubkey: string; content: string; rating: number | null; createdAt: number; source: 'nostr'; listedAsContact?: boolean } & ServerAuthorProfile>>
    },
    staleTime: NOSTR_REVIEWS_STALE_TIME_MS,
    retry: false,
  })
  // Pubkeys from the DB-backed secondary source, so useMintReviews' kind:0
  // profile lookup also covers reviewers who only show up via that path
  // (nostrOnly below) — otherwise they'd only ever get the generic anon
  // avatar even when their Nostr profile is perfectly current.
  const nostrReviewsPubkeys = useMemo(
    () => [...new Set((nostrReviewsData ?? []).map(r => r.pubkey))],
    [nostrReviewsData],
  )
  // Authors whose key the mint itself lists as a nostr contact and whose review is NOT excluded as an operator review
  // (the server decides from the stored contacts, also for an offline mint). Only a neutral label in the list: it never
  // changes a count, an average or a filter.
  const contactListed = useMemo(() => contactListedKeys(nostrReviewsData), [nostrReviewsData])
  // The live relay read of the reviews (and their authors' kind:0 profiles) starts only once the Reviews tab or the
  // review dialog has been opened for this mint (P-B, review 2026-11-27): verifying ~100 signed events cost about
  // 0.8 s of main thread on a phone during page load, for a list the Overview does not show. The rating tile reads the
  // stored rollup and the stored list, which load as before.
  const [liveReviewsFor, setLiveReviewsFor] = useState('')
  if ((activeTab === 'reviews' || showReviewModal) && liveReviewsFor !== url) setLiveReviewsFor(url)
  const { reviews, loading: reviewsLoading, profiles: nostrProfiles } = useMintReviews(url, nostrReviewsPubkeys, liveReviewsFor === url)
  // The list shows the stored reviews as soon as they are here (UX review 2026-12-14): it IS the stored set (live events
  // only replace a stored one with a newer version, or add the signed-in user's own), so waiting for the relays left
  // "Loading reviews…" on a phone for seconds with the list already loaded. Only while the stored list is still on
  // its way (or failed and the live read is running) does it say loading; the live read then updates it in place.
  const reviewsListLoading = nostrReviewsData === undefined && (!storedReviewsFailed || reviewsLoading)
  // Shared shape for mergeStoredAndLiveReviews' two input arrays — `source` has
  // to be the same literal-union type on both sides, not narrowed to a single
  // literal on each ('nostr' / 'mintradar'), or TS unifies the generic to
  // whichever array is inferred first and rejects the other as incompatible.
  // The card shows mints.review_count: one stored review per pubkey. This list
  // is that same set. A live event may replace a stored one when it is newer,
  // and the signed-in user's own just-published review is added so they see it
  // before the next sync. Other live-only events are not added — counting them
  // made this page say 5 while the card said 4.
  const mergedReviews = useMemo(() => {
    const stored: MergedReviewCandidate[] = (nostrReviewsData ?? []).map(r => {
      const profileForReview = nostrProfiles[r.pubkey]
      return {
        id: r.id,
        pubkey: r.pubkey,
        rating: r.rating,
        comment: r.content,
        createdAt: r.createdAt,
        source: 'nostr',
        ...(profileForReview ? { profile: profileForReview } : {}),
      }
    })
    const live: MergedReviewCandidate[] = reviews.map(r => ({ ...r, source: 'mintradar' }))
    // Server-side profile names are only a fallback for reviewers the browser found no name for. They are applied
    // after the merge so a live (newer) review of the same author gets them too.
    const serverProfiles = new Map<string, ServerAuthorProfile>(
      (nostrReviewsData ?? []).map((r): [string, ServerAuthorProfile] => [r.pubkey, r]),
    )
    return withServerProfileFallback(visibleReviews(mergeStoredAndLiveReviews(stored, live, viewerPubkey)), serverProfiles)
  }, [reviews, nostrReviewsData, nostrProfiles, viewerPubkey])
  const [copiedReviewAction, setCopiedReviewAction] = useState<string | null>(null)
  const [highlightedReview, setHighlightedReview] = useState<string | null>(null)
  const [reviewsPageState, setReviewsPageState] = useState<{ key: string; page: number }>({ key: '', page: 1 })
  const [reviewFilterState, setReviewFilterState] = useState<{ key: string; type: 'all' | '5star' | 'critical' }>({ key: '', type: 'all' })
  const [ratingsOpenState, setRatingsOpenState] = useState<{ key: string; on: boolean }>({ key: '', on: false })
  const [reviewHideAnonState, setReviewHideAnonState] = useState<{ key: string; on: boolean }>({ key: '', on: false })

  // Review deep-link (#review-<id>). MintDetail calls this hook above its loading early-return (Rules of Hooks).
  const activeReviewFilter = reviewFilterState.key === url ? reviewFilterState.type : 'all'
  const hideAnonActive = reviewHideAnonState.key === url && reviewHideAnonState.on
  const filteredReviews = useMemo(() => {
    let list = mergedReviews
    if (activeReviewFilter === '5star') list = list.filter(r => r.rating === 5)
    else if (activeReviewFilter === 'critical') list = list.filter(r => r.rating !== null && r.rating <= 2)
    return hideAnonActive ? list.filter(r => !!r.profile?.name) : list
  }, [mergedReviews, activeReviewFilter, hideAnonActive])
  // D4 (owner-approved 2026-12-22): the reviews with a text are the list; the ones without a text (only stars, or nothing)
  // are one row under it that opens. It is open from the start when a rating filter is on (Critical must show a bare one-star
  // rating too) or when there is nothing else to show. The chip counts still include every review.
  const [listReviews, ratingsOnly] = useMemo(() => splitByText(filteredReviews), [filteredReviews])
  const ratingsOpen = ratingsOpenState.key === url ? ratingsOpenState.on : activeReviewFilter !== 'all' || listReviews.length === 0
  const toggleRatings = () => setRatingsOpenState({ key: url, on: !ratingsOpen })

  useEffect(() => {
    const raw = window.location.hash
    const m = raw.match(/^#review-([0-9a-f]{64})$/i)
    if (!m?.[1]) return
    const id = m[1].toLowerCase()
    // This is a one-time reaction to the browser's location hash at mount/hash-change
    // (an external system), not state derived from props/other state — the documented
    // exemption for this rule — but the linter's static check only recognizes that
    // pattern inside an event-listener callback, which a plain hash read on mount has
    // no natural one for.
    setActiveTab('reviews')
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReviewFilterState({ key: url, type: 'all' })
    setReviewHideAnonState({ key: url, on: false })
    const idx = listReviews.findIndex(r => r.id.toLowerCase() === id)
    if (ratingsOnly.some(r => r.id.toLowerCase() === id)) setRatingsOpenState({ key: url, on: true })
    if (idx >= 0) {
      setReviewsPageState({ key: url, page: Math.floor(idx / REVIEWS_PER_PAGE) + 1 })
    }
    setHighlightedReview(id)
    const t = window.setTimeout(() => {
      document.getElementById(`review-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 250)
    const t2 = window.setTimeout(() => setHighlightedReview(null), 2800)
    return () => { window.clearTimeout(t); window.clearTimeout(t2) }
  }, [url, listReviews, ratingsOnly, setActiveTab])

  // Numbered pagination for the Reviews tab, applied to the filtered list. Page is
  // keyed by mint URL so it resets to 1 when navigating to a different mint (no
  // reset effect needed); changing a filter above also resets it to 1.
  const reviewsTotalPages = Math.max(1, Math.ceil(listReviews.length / REVIEWS_PER_PAGE))
  const reviewsPage = Math.min(
    reviewsPageState.key === url ? reviewsPageState.page : 1,
    reviewsTotalPages,
  )
  // "page" N = the first N x 10 reviews are shown (a deep link to review 34 shows the first 40).
  const pagedReviews = listReviews.slice(0, reviewsPage * REVIEWS_PER_PAGE)
  // Only the page actually on screen gets its NIP-05 claim verified — see
  // useVerifiedNip05.ts for why this bounds external requests without needing
  // a separate cap.
  const verifiedNip05ByPubkey = useVerifiedNip05(
    useMemo(() => pagedReviews.map(r => ({ pubkey: r.pubkey, nip05: r.profile?.nip05 })), [pagedReviews])
  )

  // Reviews-tab filter chips. "all" / "5star" / "critical" are mutually exclusive
  // (one active at a time); "hideAnon" is an independent toggle combined on top of
  // whichever exclusive filter is active. Both are keyed by mint URL, same pattern
  // as reviewsPageState, so switching mints resets them without a reset effect.
  // (activeReviewFilter/hideAnonActive/filteredReviews are computed above, with the review deep-link effect.)
  // The All/5★/Critical chip counts must match what "Hide anon" actually leaves in
  // the list below — when it's on, count from the anon-filtered set, not the full
  // mergedReviews, or the chip numbers would disagree with what the user sees.
  const reviewCountBase = hideAnonActive ? mergedReviews.filter(r => !!r.profile?.name) : mergedReviews
  const reviewFilterFiveStarCount = reviewCountBase.filter(r => r.rating === 5).length
  // Critical excludes rating === null explicitly — a rating-less endorsement event
  // is not a bad review, and JS's `null <= 2` (coerces null to 0) would otherwise
  // wrongly include it here.
  const reviewFilterCriticalCount = reviewCountBase.filter(r => r.rating !== null && r.rating <= 2).length
  const reviewFilterAnonCount = mergedReviews.filter(r => !r.profile?.name).length
  const setReviewFilter = (type: 'all' | '5star' | 'critical') => {
    setReviewFilterState({ key: url, type })
    setRatingsOpenState({ key: '', on: false })
    setReviewsPageState({ key: url, page: 1 })
  }
  const toggleReviewHideAnon = () => {
    setReviewHideAnonState({ key: url, on: !hideAnonActive })
    setReviewsPageState({ key: url, page: 1 })
  }

  const goToReviewsPage = (p: number) => setReviewsPageState({ key: url, page: Math.max(1, Math.min(p, reviewsTotalPages)) })

  return {
    nostrReviewsData, storedReviewsFailed, contactListed, reviewsListLoading, mergedReviews,
    activeReviewFilter, hideAnonActive, filteredReviews, reviewsPage, reviewsTotalPages, pagedReviews, verifiedNip05ByPubkey,
    highlightedReview, copiedReviewAction, setCopiedReviewAction,
    reviewCountBase, reviewFilterFiveStarCount, reviewFilterCriticalCount, reviewFilterAnonCount,
    setReviewFilter, toggleReviewHideAnon, goToReviewsPage,
    textReviewCount: listReviews.length, ratingsOnly, ratingsOpen, toggleRatings,
  }
}

import { useState, useEffect, useMemo, useRef, useCallback, lazy, Suspense } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { PageHead } from '@/components/layout/PageHead'
import { useQuery } from '@tanstack/react-query'
import { Bell, ChevronDown, KeyRound, Star } from 'lucide-react'
import { nip19 } from 'nostr-tools'
import type { NostrEvent } from 'nostr-tools'
import { sharedPool } from '@/core/nostr/pool'
import { pickNewestProfileEvents } from '@/core/nostr/profileEvents'
import { useFollowRecommendations, FOLLOW_RELAYS } from '@/hooks/useFollowRecommendations'
import { MintFavicon } from '@/components/mint/MintFavicon'
import { useKnownMints, type KnownMint } from '@/hooks/useKnownMints'
import { WatchlistSharedRisk } from '@/components/WatchlistSharedRisk'
import { LoadError, MINT_LIST_ERROR } from '@/components/LoadError'
import { useWatchlistStore } from '@/stores/watchlist.store'
import { useAuthStore } from '@/stores/auth.store'
import { MintCard } from '@/components/mint/MintCard'
// The alerts MintCard loads lazily show only here: preload them so the cards don't render them a beat late.
import { AlertsSummary, TestAlertLine } from '@/components/mint/NotifyStrip'
import { InfoTooltip } from '@/components/InfoTooltip'
import { MintComparePicker } from '@/components/MintComparePicker'
import { useDocumentMeta } from '@/hooks/useDocumentMeta'
import { ROUTE_META_BY_PATH } from '@/utils/pageMeta'
import { displayName as mintDisplayName, groupMintsByPubkey, sameOperatorUrls, computeDuplicateMintNames } from '@/utils/mintFormatting'
import { watchlistNotifyExplainer } from '@/utils/tooltipTexts'
import { showWatchlistCount } from '@/utils/watchlistCount'
import { watchlistSummary, watchlistSummaryText } from '@/utils/watchlistSummary'
import { needsALook } from '@/utils/watchlistGroups'
import { useLegacyNotifyNotice, LEGACY_NOTIFY_NOTICE_TEXT } from '@/hooks/useLegacyNotifyNotice'
import { parseCompareParam, buildCompareParam, resolveComparedMints } from '@/utils/compareUrlParam'
import './Watchlist.css'
import { pluralize } from '@/utils/plural'
import { openLogin } from '@/utils/openLogin'
import { SCORE_BAND_HIGH, SCORE_BAND_MODERATE } from '@/utils/methodology'
import { mostReliableMints } from '@/utils/mostReliable'

// Same lazy-loading rationale as Dashboard.tsx — Recharts only loads once a
// user actually opens Compare.
const ComparisonModal = lazy(() => import('@/components/ComparisonModal').then(m => ({ default: m.ComparisonModal })))

const IcRadar = () => (
  <svg width="48" height="48" viewBox="0 0 22 22" fill="none">
    <circle cx="11" cy="11" r="9.5" stroke="currentColor" strokeWidth="1.15"/>
    <circle cx="11" cy="11" r="5.8" stroke="currentColor" strokeWidth="0.9" strokeDasharray="2.2 1.8" opacity="0.7"/>
    <circle cx="11" cy="11" r="2.2" stroke="currentColor" strokeWidth="1.1"/>
    <circle cx="11" cy="11" r="0.9" fill="currentColor"/>
    <line x1="11" y1="11" x2="17" y2="5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
  </svg>
)

function getHostname(url: string): string {
  try { return new URL(url).hostname } catch { return url }
}

function SkeletonCard() {
  return (
    <div className="skeleton-card">
      <div className="sk-row">
        <div className="sk-avatar" />
        <div className="sk-lines">
          <div className="sk-line" style={{ width: '58%' }} />
          <div className="sk-line" style={{ width: '38%', marginTop: 6 }} />
        </div>
        <div className="sk-dot" />
      </div>
      <div className="sk-pills">
        <div className="sk-pill" style={{ width: 48 }} />
        <div className="sk-pill" style={{ width: 54 }} />
        <div className="sk-pill" style={{ width: 42 }} />
      </div>
      <div className="sk-bottom">
        <div className="sk-latency" />
        <div className="sk-btn" />
      </div>
    </div>
  )
}

interface ProfileInfo { name: string | undefined }

function FollowRecommendations({ pubkey, watchlistUrls, knownMintsData }: {
  pubkey: string
  watchlistUrls: string[]
  knownMintsData: KnownMint[] | undefined
}) {
  const navigate = useNavigate()
  const addMint = useWatchlistStore(s => s.addMint)
  const { data, isLoading, isError } = useFollowRecommendations(pubkey)

  const knownMap = useMemo(() => {
    const m = new Map<string, KnownMint>()
    if (knownMintsData) for (const mint of knownMintsData) m.set(mint.url, mint)
    return m
  }, [knownMintsData])

  const watchlistSet = useMemo(() => new Set(watchlistUrls), [watchlistUrls])

  const filteredRecs = useMemo(() => {
    if (!data) return []
    return data.recs
      .filter(r => !watchlistSet.has(r.url))
      .filter(r => knownMap.get(r.url)?.online === true)
      .slice(0, 3)
  }, [data, watchlistSet, knownMap])

  const allRecommenderPubkeys = useMemo(
    () => [...new Set(filteredRecs.flatMap(r => r.recommenders))],
    [filteredRecs]
  )

  const { data: profiles } = useQuery({
    queryKey: ['nostr-profiles-batch', [...allRecommenderPubkeys].sort().join(',')],
    queryFn: async () => {
      const events = await Promise.race([
        sharedPool.querySync(FOLLOW_RELAYS, { kinds: [0], authors: allRecommenderPubkeys }),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 6000)),
      ]).catch(() => [] as NostrEvent[])
      const map: Record<string, ProfileInfo> = {}
      for (const ev of pickNewestProfileEvents(events as NostrEvent[], new Set(allRecommenderPubkeys)).values()) {
        try {
          const content = JSON.parse(ev.content) as Record<string, unknown>
          const dn = content['display_name']
          const name = typeof dn === 'string' && dn ? dn : typeof content['name'] === 'string' ? content['name'] : undefined
          map[ev.pubkey] = { name }
        } catch { /* ignore */ }
      }
      return map
    },
    enabled: allRecommenderPubkeys.length > 0,
    staleTime: 10 * 60 * 1000,
  })

  const getDisplayName = (pk: string): string => {
    const info = profiles?.[pk]
    if (info?.name) return info.name.slice(0, 14)
    try { return nip19.npubEncode(pk).slice(0, 10) + '…' } catch { return pk.slice(0, 8) + '…' }
  }

  const followCount = data?.followCount ?? 0

  // Loading and load errors render nothing (no flash of the empty line, no
  // error chrome). The section always sits below the card grid, so the grid
  // never moves with this data.
  if (isLoading || isError) return null

  // Nothing to recommend is nothing to say (owner 2026-12-28; it was a line "None from your follows yet").
  if (filteredRecs.length === 0) return null

  return (
    <section className="wl-rec-panel" aria-label="Recommended by follows">
      <div className="wl-rec-panel-header">
        <span className="wl-rec-panel-title">Recommended by follows</span>
        <span className="wl-rec-panel-badge">NIP-87</span>
      </div>
      <div className="wl-rec-panel-subheader">{pluralize(filteredRecs.length, 'mint')} · from {pluralize(followCount, 'follow')}</div>
      <div className="wl-recs-list">
        {filteredRecs.map(({ url, recommenders }) => {
          const mint = knownMap.get(url)
          const hostname = (() => { try { return new URL(url).hostname } catch { return url } })()
          const name = mint?.name ?? hostname
          const score = mint?.reliabilityScore ?? null
          const scoreTone = score == null ? null : score >= SCORE_BAND_HIGH ? 'green' : score >= SCORE_BAND_MODERATE ? 'amber' : 'red'
          const scoreColor = scoreTone === 'green' ? 'var(--accent)' : scoreTone === 'amber' ? 'var(--amber)' : scoreTone === 'red' ? 'var(--red)' : 'var(--text3)'
          const followerNames = recommenders.slice(0, 3).map(pk => getDisplayName(pk)).join(', ')
          return (
            <div key={url} className="wl-rec-row" onClick={e => { if (!(e.target as Element).closest('a, button')) navigate(`/mint/${encodeURIComponent(url)}`) }}>
              <MintFavicon url={url} name={mint?.name} iconUrl={mint?.iconUrl ?? null} size={28} radius={6} />
              <div className="wl-rec-body">
                <div className="wl-rec-name"><Link to={`/mint/${encodeURIComponent(url)}`} style={{ color: 'inherit', textDecoration: 'none' }}>{name}</Link></div>
                <div className="wl-rec-url">{hostname}</div>
                <div className="wl-rec-followers-row">
                  <div className="wl-rec-avatars-overlap">
                    {recommenders.slice(0, 3).map(pk => {
                      const initial = (profiles?.[pk]?.name ?? pk).slice(0, 1).toUpperCase()
                      return (
                        <div key={pk} className="wl-rec-avatar-overlap" title={getDisplayName(pk)}>
                          <span>{initial}</span>
                        </div>
                      )
                    })}
                  </div>
                  {followerNames && <span className="wl-rec-follower-names">{followerNames}</span>}
                </div>
              </div>
              <div className="wl-rec-right">
                {score != null && (
                  <span className="wl-rec-reliability" style={{ color: scoreColor, borderColor: `var(--${scoreTone}-soft-strong)`, background: `var(--${scoreTone}-soft)` }}>{score}</span>
                )}
                <span className="wl-rec-online-dot">●</span>
                <button
                  type="button"
                  className="wl-rec-watch-btn"
                  onClick={e => { e.stopPropagation(); void addMint(url) }}
                >+ Watch</button>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

export default function Watchlist() {
  const navigate = useNavigate()
  const mints = useWatchlistStore(state => state.mints)
  const loadFromDb = useWatchlistStore(state => state.loadFromDb)
  const syncStatus = useWatchlistStore(state => state.syncStatus)

  const profile = useAuthStore(state => state.profile)
  const legacyNotice = useLegacyNotifyNotice(profile?.pubkey)

  const { data: knownMintsData, isLoading: knownLoading, isError: knownError, refetch: refetchKnown } = useKnownMints()
  const knownMintsMap = useMemo(() => new Map(knownMintsData?.map(m => [m.url, m]) ?? []), [knownMintsData])
  const pubkeyGroups = useMemo(() => groupMintsByPubkey(knownMintsData ?? []), [knownMintsData])
  const duplicateDisplayNames = useMemo(() => computeDuplicateMintNames(knownMintsData ?? []), [knownMintsData])

  const starters = useMemo(() => (profile === null ? mostReliableMints(knownMintsData ?? [], 4) : []), [profile, knownMintsData])

  // Compare feature — same ?compare=url1,url2[,url3,url4] URL persistence as
  // Dashboard.tsx (see "Compare feature" in docs/claude/stats-dashboard-watchlist-ui.md); compareBaseUrl/
  // showComparePicker are transient in-progress picker UI state only.
  const [searchParams, setSearchParams] = useSearchParams()
  const compareUrls = useMemo(() => parseCompareParam(searchParams.get('compare')), [searchParams])
  const comparedMints = useMemo(
    () => resolveComparedMints(compareUrls, knownMintsData ?? []),
    [knownMintsData, compareUrls]
  )
  const [compareBaseUrl, setCompareBaseUrl] = useState<string | null>(null)
  const [showComparePicker, setShowComparePicker] = useState(false)

  function openComparePicker(url: string) {
    setCompareBaseUrl(url)
    setShowComparePicker(true)
  }

  // Functional setSearchParams form so this stays correct even if called
  // from a handler whose closure predates a later URL change (same
  // rationale as Dashboard.tsx's closeComparisonModal).
  const closeComparisonModal = useCallback(() => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev)
      next.delete('compare')
      return next
    }, { replace: true })
  }, [setSearchParams])

  useEffect(() => {
    const handler = (e: Event) => {
      if ((e as CustomEvent).type !== 'mintradar:escape') return
      setShowComparePicker(false)
      closeComparisonModal()
    }
    window.addEventListener('mintradar:escape', handler)
    return () => window.removeEventListener('mintradar:escape', handler)
  }, [closeComparisonModal])

  // Watchlists are small and personal — no filter/sort controls. Show every
  // watched mint: those with a problem first (owner 2026-12-28), each group alphabetical by hostname for a stable layout.
  const { orderedMints, problemCount } = useMemo(() => {
    const byHost = [...mints].sort((a, b) => getHostname(a).localeCompare(getHostname(b)))
    const problems = byHost.filter(url => needsALook(knownMintsMap.get(url)))
    const fine = byHost.filter(url => !problems.includes(url))
    return { orderedMints: [...problems, ...fine], problemCount: problems.length }
  }, [mints, knownMintsMap])

  const sentinelRef = useRef<HTMLDivElement>(null)
  // Pagination extra is keyed by the current list content, so it resets
  // automatically when the visible list changes — no reset effect needed.
  const [extraVisible, setExtraVisible] = useState<{ key: string; n: number }>({ key: '', n: 0 })
  // Which mints, not their order: a mint that changes group must not fold a long list back to its first page.
  const listKey = [...mints].sort().join('\n')
  const visibleCount = 20 + (extraVisible.key === listKey ? extraVisible.n : 0)
  // Without a problem there is one group and no heading: the page is the plain grid.
  const groups = [
    { id: 'problem', heading: 'Needs a look', total: problemCount, urls: orderedMints.slice(0, Math.min(problemCount, visibleCount)) },
    { id: 'fine', heading: problemCount > 0 ? 'Running fine' : 'Watched mints', total: orderedMints.length - problemCount, urls: orderedMints.slice(problemCount, visibleCount) },
  ].filter(g => g.urls.length > 0)

  useEffect(() => {
    void loadFromDb()
  }, [loadFromDb])

  useEffect(() => {
    const el = sentinelRef.current
    if (!el) return
    const observer = new IntersectionObserver(entries => {
      // Every entry, not the first: a busy page delivers "out of view" and "in view" in one call, and as only changes are
      // reported, reading the first one left the list stuck until the visitor scrolled up and down again.
      if (entries.some(e => e.isIntersecting)) {
        setExtraVisible(prev => ({ key: listKey, n: prev.key === listKey ? prev.n + 20 : 20 }))
      }
    }, { rootMargin: '200px' })
    observer.observe(el)
    return () => observer.disconnect()
    // The sentinel only exists once the skeleton is gone (knownLoading / syncStatus), so those are
    // dependencies too — a list that arrived while the skeleton was up used to leave the observer
    // unattached for good ("Showing 20 of N" forever). visibleCount re-creates the observer after
    // every page: an IntersectionObserver reports only CHANGES, so a sentinel that stays in view after
    // a page was appended (e.g. browser scroll anchoring) would otherwise never load the next one.
  }, [listKey, knownLoading, syncStatus, visibleCount])

  useDocumentMeta(ROUTE_META_BY_PATH['/watchlist'].title, ROUTE_META_BY_PATH['/watchlist'].description, { noindex: true })

  if (profile === null) {
    return (
      <div className="watchlist-page">
        {/* 2026-11-19 redesign (phase 6d): left-aligned like the other pages, the solid copper login, what you get as
            three points with an icon each (star, bell, key). Someone without Nostr still gets "What is Nostr?". */}
        <section className="wl-login-gate" aria-labelledby="wl-gate-title">
          <div className="wl-gate-main">
            <h1 id="wl-gate-title">Watchlist</h1>
            <p className="wl-gate-lede">Keep the mints you use in one short list, the same on every device.</p>
            <div className="wl-gate-cta">
              <button
                type="button"
                className="wl-add-btn wl-gate-login"
                onClick={() => openLogin()}
              >
                Log in with Nostr
              </button>
              <Link className="wl-login-browse" to="/">Browse mints without logging in</Link>
            </div>
            <details className="wl-login-what">
              <summary className="disclosure-row"><span>What is Nostr?</span><ChevronDown size={16} aria-hidden="true" className="disclosure-chev" /></summary>
              <p>
                Nostr is an open protocol in which your identity is a key pair, not an account at a company. A browser
                extension or a signer app holds the key and approves each request, so MintRadar only sees your public key.
                If you have no key yet, a signer such as Alby (browser) or Amber (Android) creates one in a minute.
              </p>
            </details>
          </div>
          <ul className="wl-login-points">
            <li><Star size={18} aria-hidden="true" /><span>Star a mint anywhere on the site and it lands here.</span></li>
            <li><Bell size={18} aria-hidden="true" /><span>Turn on alerts for a mint: we message you on Nostr when it goes down, comes back or stops paying out.</span></li>
            <li><KeyRound size={18} aria-hidden="true" /><span>No email, no password. You log in with your Nostr key.</span></li>
          </ul>
        </section>
        {/* W2 (owner-approved 2026-12-22): the first mints to watch, right here. Nothing shows while the list loads or when
            it failed: this is an offer, not a state of the mints. */}
        {starters.length > 0 && (
          <section className="wl-start" aria-labelledby="wl-start-title">
            <h2 id="wl-start-title">Start with a reliable mint</h2>
            <p>Tap the star. We keep your choice while you log in.</p>
            <div className="wl-start-grid">
              {starters.map(m => <MintCard key={m.url} mint={m} sameOperatorUrls={sameOperatorUrls(m, pubkeyGroups)} duplicateDisplayNames={duplicateDisplayNames} />)}
            </div>
          </section>
        )}
      </div>
    )
  }

  return (
    <div className="watchlist-page">
      <PageHead title="Watchlist" description="The mints you follow, synced over Nostr." />
      <div className="wl-body">
        <div className="wl-main-col">
          {syncStatus === 'error' && (
            <div className="wl-sync-error-banner" role="status">
              {mints.length > 0
                ? "Couldn't sync with Nostr relays — showing local data."
                : "Couldn't sync with Nostr relays — your watchlist may be out of date on this device."}
            </div>
          )}
          {knownLoading || syncStatus === 'pending' ? (
            <div className="wl-grid">
              {Array.from({ length: 9 }, (_, i) => <SkeletonCard key={i} />)}
            </div>
          ) : mints.length > 0 && knownMintsData === undefined && knownError ? (
            // The mint list failed: a card built without it would read "offline" / "n/a" for every mint.
            <LoadError message={MINT_LIST_ERROR} onRetry={() => void refetchKnown()} />
          ) : mints.length === 0 ? (
            <div className="wl-empty">
              <div className="wl-empty-icon"><IcRadar /></div>
              <div className="wl-empty-title">No mints watched yet</div>
              <div className="wl-empty-sub">Tap the ☆ on any mint to add it. Your list syncs over Nostr. With alerts on, we message you when a mint goes down, comes back or stops paying out.</div>
              <button type="button" className="wl-add-btn" onClick={() => navigate('/')}>
                Go to Mints
              </button>
            </div>
          ) : (
            <>
              {legacyNotice.visible && (
                <div className="queued-banner queued-banner-info wl-legacy-notice" role="status">
                  <span>{LEGACY_NOTIFY_NOTICE_TEXT}</span>
                  <button type="button" className="queued-banner-dismiss" aria-label="Dismiss" onClick={legacyNotice.dismiss}>
                    ×
                  </button>
                </div>
              )}
              <p className="wl-summary"><span data-testid="wl-summary">{watchlistSummaryText(watchlistSummary(orderedMints, knownMintsData ?? []))}</span></p>
              <WatchlistSharedRisk urls={orderedMints} known={knownMintsMap} duplicateNames={duplicateDisplayNames} />
              {/* Owner 2026-12-17: the explainer lives behind an ⓘ; one short line stays visible, the test message after it. */}
              <div className="wl-notify-line">
                <AlertsSummary mintUrls={mints}>
                  <InfoTooltip text={watchlistNotifyExplainer()} label="How alerts work" width={300} className="wl-notify-info" />
                </AlertsSummary>
                <TestAlertLine nameOf={url => { const m = knownMintsMap.get(url); return m ? mintDisplayName(m, duplicateDisplayNames) : url }} />
              </div>
              {/* Cards like the Mints page (owner, 2026-11-19: rows did not read as clickable), each with its alerts. */}
              {groups.map(g => (
                <section key={g.id} className="wl-group" aria-label={g.heading}>
                  {problemCount > 0 && (
                    <h2 className="wl-group-head" data-group={g.id}>
                      <span className="wl-group-dot" aria-hidden="true" />{g.heading} <span className="wl-group-n">{g.total}</span>
                    </h2>
                  )}
                  <div className="wl-grid">
                    {g.urls.map(url => {
                      const mint = knownMintsMap.get(url) ?? {
                        url, name: null, iconUrl: null, degraded: false, online: null,
                        latencyMs: null, version: null, nutCount: null, tosUrl: null,
                        descriptionLong: null, nutsLimits: null,
                      }
                      return (
                        <MintCard
                          key={url}
                          mint={mint}
                          showAlerts
                          onCompare={openComparePicker}
                          sameOperatorUrls={sameOperatorUrls(mint, pubkeyGroups)}
                          duplicateDisplayNames={duplicateDisplayNames}
                        />
                      )
                    })}
                  </div>
                </section>
              ))}
              {visibleCount < orderedMints.length && (
                <div ref={sentinelRef} style={{height:1}} />
              )}
            </>
          )}
          <FollowRecommendations pubkey={profile.pubkey} watchlistUrls={mints} knownMintsData={knownMintsData} />
        </div>

        {/* Compare picker */}
        {showComparePicker && compareBaseUrl && (() => {
          const baseMint = knownMintsMap.get(compareBaseUrl)
          const candidates = (knownMintsData ?? []).filter(m => m.url !== compareBaseUrl && m.online === true)
          return (
            <MintComparePicker
              candidates={candidates}
              baseLabel={baseMint ? mintDisplayName(baseMint, duplicateDisplayNames) : compareBaseUrl}
              duplicateDisplayNames={duplicateDisplayNames}
              baseUnits={baseMint?.units}
              onClose={() => setShowComparePicker(false)}
              onConfirm={urls => {
                setSearchParams(prev => {
                  const next = new URLSearchParams(prev)
                  next.set('compare', buildCompareParam([compareBaseUrl, ...urls]))
                  return next
                })
                setShowComparePicker(false)
              }}
            />
          )
        })()}

        {/* Comparison modal — driven by ?compare= in the URL so a result can be shared via link */}
        {comparedMints.length >= 2 && (
          <Suspense fallback={null}>
            <ComparisonModal mints={comparedMints} onClose={closeComparisonModal} />
          </Suspense>
        )}
      </div>

      {showWatchlistCount(Math.min(visibleCount, orderedMints.length), orderedMints.length) && (
        <div className="wl-showing">
          Showing {Math.min(visibleCount, orderedMints.length)} of {orderedMints.length}
        </div>
      )}

    </div>
  )
}

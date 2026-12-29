import { DISCOVERY_RELAYS } from '@/core/nostr/relays'
import { njumpEventUrl } from '@/utils/nostrLinks'
import { nip87AnnouncementOf } from '@/utils/nip87Announcement'
import { NIP87_ANNOUNCEMENT_LABEL, NIP87_KIND_TEXT, NIP87_NOT_SEEN_TEXT, nip87KeyText, nip87StoredSuffix } from '@/utils/nip87Texts'
import { useParams, useLocation, Navigate, Link } from 'react-router-dom'
import { useEffect, useState, useMemo, useCallback, lazy, Suspense } from 'react'
import { useQuery } from '@tanstack/react-query'
import { UptimeBars } from '@/components/mint/UptimeBars'
import { outageDays, utcDayOfBar, uptimeDayReadouts } from '@/utils/uptimeBars'
import { ChangeDate, PendingTag } from '@/components/mint/ChangeDate'
import { useMintChanges } from '@/hooks/useMintChanges'
import { infoDates, infoTitle } from '@/utils/changeDates'
import { useMintProbe } from '@/hooks/useMintProbe'
import {
  uptimeRowText, uptimeRowTooltip, auditRowText, NUT_ROW_TEXT, versionRowText, contactRowText, operatorExcludedText,
  auditFailingCapText, noWithdrawalText, auditQuoteFallbackText,
  UPTIME_ROW_LABEL, AUDIT_ROW_LABEL, NUT_ROW_LABEL, VERSION_ROW_LABEL, CONTACT_ROW_LABEL,
  UPTIME_POINTS, AUDIT_POINTS, NUT_POINTS, VERSION_POINTS, CONTACT_POINTS,
  auditTooFewDetail, auditTooOldDetail, AUDIT_WINDOW_DAYS,
} from '@/utils/tooltipTexts'
import { useKnownMints } from '@/hooks/useKnownMints'
import { relatedMints, relatedMintPrefix } from '@/utils/relatedMints'
import { LoadError, LoadingNote, MINT_LIST_ERROR } from '@/components/LoadError'
import { useWatchlistStore } from '@/stores/watchlist.store'
import { removeWatchedMint } from '@/core/nostr/removeWatchedMint'
import { useAuthStore } from '@/stores/auth.store'
import { useModalFocus } from '@/hooks/useModalFocus'
import { MintComparePicker } from '@/components/MintComparePicker'
import { InfoTooltip } from '@/components/InfoTooltip'
import { supportedNutKeys, offeredNutKeys, mintSupportsNut } from '@/utils/nutSupport'
import { displayName as mintDisplayName, isNewMint, firstSeenLabel, reliabilityScoreInfo, SCORE_PENDING_INFO, SCORE_PENDING_TEXT, UPTIME_PENDING_ARIA_LABEL, SCORE_PENDING_ARIA_LABEL, auditReliabilityColor, mintHostname, resolveMintDetailUrl, computeDuplicateMintNames, mintStatusLabel, uptime30dColor, uptime30dShown, formatUptime30d, headlineLatencyMs } from '@/utils/mintFormatting'
import { mintStatus } from '@/utils/mintStatus'
import { TRACKED_NUTS } from '@/constants/nuts'
import { operatorPubkeys } from '@/utils/operatorPubkeys'
import { cleanMintNameDetailed } from '@/utils/cleanMintName'
import { urlIsOnion, listHasOnion } from '@/utils/mintProbeDisplay'
import { auditComponent, auditDataState, auditAgeHours, auditFailingWindow, AUDIT_MIN_SAMPLES } from '@/utils/auditScore'
import { auditOf, decidingAuditWindow, workedSwaps } from '@/utils/auditWindows'
import { useAuditCz } from '@/hooks/useAuditCz'
import { useAuditImf } from '@/hooks/useAuditImf'
import { buildAuditTabView } from '@/utils/auditBoth'
import { formatTimeAgo } from '@/utils/mintFormatting'
import { StateNotice, StateNoticeLine } from './mintDetail/StateNotice'
import { DepositsPanel } from './mintDetail/DepositsPanel'
import { errorSentence } from './mintDetail/MintDetailHeader'
import { walletStateOffText } from './mintDetail/OverviewTab'
import { adaptAuditCz } from '@/utils/auditCz'
import { uptimeComponent, nutComponent, versionComponent, contactComponent } from '@/utils/reliabilityScore'
import { classifyMintVersion, latestMapFor } from '@/utils/versionRule'
import { useNow } from '@/hooks/useNow'
import { mintDetailMeta } from '@/utils/pageMeta'
import { useDocumentMeta } from '@/hooks/useDocumentMeta'
import { BackLink } from '@/components/BackLink'
import { auditSuccessText, uptime30dOutageNote, breakdownRowScore, breakdownPointsColor, contactKindsText, infoTextFor, averageReliability, latencyPercentilesText, showTorFor, formatDuration, uptimeTileText } from '@/utils/mintDetailFacts'
import { readContactChecks, scoreContactKindCounts, contactChecksLine, contactChecksText } from '@/utils/contactChecks'
import { limitedDataReasons, limitedDataText } from '@/utils/limitedData'
import { sanitizeLastError, unavailableHeadline, offlineForText } from '@/utils/unavailableMint'
import { healthRecordFor } from '@/utils/healthRecord'
import { useIsMobile } from '@/hooks/useIsMobile'
import { NutsTab } from './mintDetail/NutsTab'
import { MINT_TABS, MINT_TAB_LABELS, scrollTabsToTop, type MintTab } from './mintDetail/mintTabs'
import { loadHistoryChart } from './mintDetail/loadHistoryChart'
import { savesData } from '@/core/mint/prefetch'
import { useTabDeepLink } from './mintDetail/useTabDeepLink'
import { useReviewsState } from './mintDetail/useReviewsState'
import { useMintDetailQueries } from './mintDetail/useMintDetailQueries'
import { useClientLatency } from './mintDetail/useClientLatency'
import { useHistLineData, computeReliabilityScore } from './mintDetail/useHistLineData'
import { KeysetsPanel } from './mintDetail/KeysetsPanel'
import { lastKnownKeysetsOf } from './mintDetail/keysetsData'
import { ScoreBreakdownPanel } from './mintDetail/ScoreBreakdownPanel'
import { LightningPanel } from './mintDetail/LightningPanel'
import { networkNutMedian } from '@/utils/networkNutMedian'
import { ReliabilityBreakdownModal } from './mintDetail/ReliabilityBreakdownModal'
import { MintNotTracked, MintInvalidUrl } from './mintDetail/MintNotTracked'
import { useEscapeKey } from '@/hooks/useEscapeKey'
import { HistoryTab } from './mintDetail/HistoryTab'

/** How long the outage picked on the "Last 30 days" bars stays marked in History (ms). */
const HISTORY_FOCUS_MS = 4000

import { AuditTab } from './mintDetail/AuditTab'
import { ReviewsTab } from './mintDetail/ReviewsTab'
import { OverviewTab } from './mintDetail/OverviewTab'
import { excusedLineText, maintenanceExcusedSummary, maintenanceNotice, parseMaintenanceWindows } from '@/utils/maintenanceText'
import { MintQrModal } from './mintDetail/MintQrModal'
import { ReviewModal } from './mintDetail/ReviewModal'
import { NutModal } from './mintDetail/NutModal'
import { MintDetailHeader, MintBackLink } from './mintDetail/MintDetailHeader'
import { MintSummaryStrip } from './mintDetail/MintSummaryStrip'
import { uptimeColor } from './mintDetail/uptimeColor'
import { type NutConfig } from './mintDetail/nutCatalog'
import './MintDetail.css'

// Heavy, rarely needed parts load on demand: the Compare modal (only when opened). The History chart (recharts) is lazy in
// mintDetail/HistoryTab.tsx.
const ComparisonModal = lazy(() => import('@/components/ComparisonModal').then(m => ({ default: m.ComparisonModal })))

/** A whole number from 1 to 1,000,000 from a mint's /v1/info, else null (never shown as a number). */
function infoCount(v: unknown): number | null {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 1 && v <= 1_000_000 ? v : null
}

function MintDetailContent({ url }: { url: string }) {
  const now = useNow()
  const { data, isLoading, isError: probeError, refetch: refetchProbe } = useMintProbe(url)
  // Confirmed changes, values seen once and keyset seen dates: dates next to the keysets, fees and mint info (no panel of their own).
  const { data: mintChanges } = useMintChanges(url)
  const { data: knownMintsData } = useKnownMints()
  const knownMint = knownMintsData?.find(m => m.url === url) ?? null

  // Computed over the full known-mints list — see Dashboard.tsx's own
  // duplicateDisplayNames for the rationale.
  const duplicateDisplayNames = useMemo(() => computeDuplicateMintNames(knownMintsData ?? []), [knownMintsData])

  // Name rule: a TRACKED mint uses the known-mint display name only (the backend cleaned it
  // and applied the hidden-names list; null means "show the hostname"), so the live probe's raw name can
  // never override it. An untracked mint (live probe only) uses the live name cleaned here with the same
  // function the backend uses (cleanMintName.ts).
  const liveName = data?.info?.name ? cleanMintNameDetailed(data.info.name, '') : null
  const resolvedName = knownMint ? (knownMint.name ?? null) : ((liveName?.name ?? '') || null)
  const resolvedNameFull = knownMint ? (knownMint.nameFull ?? null) : (liveName?.full ?? null)
  const metaDisplayName = mintDisplayName({ name: resolvedName, url }, duplicateDisplayNames)
  const meta = mintDetailMeta(metaDisplayName, mintHostname(url), knownMint)
  useDocumentMeta(meta.title, meta.description, { canonicalPath: `/mint/${encodeURIComponent(url)}` })

  const [chartInterval, setChartInterval] = useState<'24h' | '7d' | '30d' | '90d'>('7d')
  const [chartMetric, setChartMetric] = useState<'latency' | 'uptime' | 'reliability'>('latency')
  const { chartHistoryData, uptime24hData, uptime24hError, versionHistory, outagesData } = useMintDetailQueries(url, chartInterval)

  const watchlistMints = useWatchlistStore(state => state.mints)
  const addMint = useWatchlistStore(state => state.addMint)
  const loadFromDb = useWatchlistStore(state => state.loadFromDb)
  const profile = useAuthStore(state => state.profile)
  const authMethod = useAuthStore(state => state.method)
  const isLoggedIn = profile !== null

  const [activeTab, setActiveTab] = useState<MintTab>('overview')
  // Announced maintenance windows (methodology 11) for the History tab and, since 2026-12-13 (review U6), the excused
  // line under Uptime in "How the N is made" on the Overview. A failure hides both.
  const { data: maintenanceWindows } = useQuery({
    queryKey: ['mint', 'maintenance', url],
    queryFn: async () => {
      const res = await fetch(`/api/mints/maintenance?url=${encodeURIComponent(url)}`)
      if (!res.ok) throw new Error('Failed to fetch maintenance windows')
      return parseMaintenanceWindows(await res.json())
    },
    enabled: activeTab === 'history' || activeTab === 'overview',
    staleTime: 5 * 60 * 1000,
    retry: false,
  })
  const [showReviewModal, setShowReviewModal] = useState(false)
  const {
    nostrReviewsData, storedReviewsFailed, contactListed, reviewsListLoading, mergedReviews,
    activeReviewFilter, hideAnonActive, filteredReviews, reviewsPage, reviewsTotalPages, pagedReviews, verifiedNip05ByPubkey,
    highlightedReview, copiedReviewAction, setCopiedReviewAction,
    reviewCountBase, reviewFilterFiveStarCount, reviewFilterCriticalCount, reviewFilterAnonCount,
    setReviewFilter, toggleReviewHideAnon, textReviewCount, ratingsOnly, ratingsOpen, toggleRatings, goToReviewsPage,
  } = useReviewsState({ url, activeTab, setActiveTab, showReviewModal, viewerPubkey: profile?.pubkey ?? null })
  const [selectedNut, setSelectedNut] = useState<string | null>(null)
  const [copiedContact, setCopiedContact] = useState<string | null>(null)
  const [copiedUrl, setCopiedUrl] = useState(false)
  const [copiedLink, setCopiedLink] = useState(false)


  // The header icon is a fixed 64px (48px on phones) since the 2026-11-19 redesign; it was sized from the name block.
  const isMobile = useIsMobile()

  const [showQr, setShowQr] = useState(false)
  const [showReliabilityBreakdown, setShowReliabilityBreakdown] = useState(false)
  // 0 = phase 1 (rating not chosen yet); 1-5 = phase 2 (form revealed).
  const [reviewRating, setReviewRating] = useState(0)
  const [reviewHoverRating, setReviewHoverRating] = useState(0)
  const [reviewComment, setReviewComment] = useState('')
  const [reviewSubmitting, setReviewSubmitting] = useState(false)
  const [reviewError, setReviewError] = useState<string | null>(null)
  const [reviewSuccess, setReviewSuccess] = useState(false)
  const { clientLatency, testingLatency, testClientLatency } = useClientLatency(url)
  // A daily bar with an outage opens the History tab with that day's outages marked (owner, 2026-11-26). `seq` makes a
  // second click on the same day scroll to it again.
  const [historyFocus, setHistoryFocus] = useState<{ start: number; end: number; seq: number } | null>(null)
  // The mark is a pointer, not a state: it fades after HISTORY_FOCUS_MS (owner, 2026-11-26; it stayed on for good).
  const historyFocusSeq = historyFocus?.seq ?? null
  useEffect(() => {
    if (historyFocusSeq === null) return
    const t = window.setTimeout(() => setHistoryFocus(null), HISTORY_FOCUS_MS)
    return () => window.clearTimeout(t)
  }, [historyFocusSeq])
  // M4: the panel fades in on a switch (120 ms, CSS), not when the page opens.
  const [tabSwitched, setTabSwitched] = useState(false)
  // `reveal`: a tap on a tab or on a link to a tab brings the tabs under the navbar on phones (P1). A pick on the uptime bars
  // does not: History scrolls to that day's outage itself.
  const selectTab = (tab: MintTab, reveal = true) => {
    if (tab !== activeTab) setTabSwitched(true)
    if (reveal) scrollTabsToTop()
    if (tab !== 'history') setHistoryFocus(null)
    setActiveTab(tab)
    const newHash = `#${tab}`
    // Keeps the router's state (D1: a mint opened from Stats keeps its "Stats" back link after a reload).
    if (window.location.hash !== newHash) window.history.replaceState(window.history.state, '', newHash)
  }
  // Keysets card: inactive keysets are folded by default. Keyed by mint like reviewsPageState, so switching mints folds them again without a reset effect.
  const [keysetsExpandedFor, setKeysetsExpandedFor] = useState<string | null>(null)
  // The two audits: fetched (from our own /api/mints/audit-cz and /api/mints/audit-imf, never from them) only while
  // the Audit tab is open and the known-mints list has loaded. The breakdown's Audit row does not use it.
  const { data: auditCzData, loading: auditCzLoading } = useAuditCz(url, activeTab === 'audit')
  const { data: auditImfData, loading: auditImfLoading } = useAuditImf(url, activeTab === 'audit')
  const auditView = buildAuditTabView(adaptAuditCz(auditCzData, now), auditImfData, now)
  const [showComparePicker, setShowComparePicker] = useState(false)
  const [compareSelectedUrls, setCompareSelectedUrls] = useState<Set<string>>(new Set())
  const [showComparisonModal, setShowComparisonModal] = useState(false)
  const dialogRef = useModalFocus()
  // Close paths for Escape (useEscapeKey) and the dialogs' own buttons: stable, so the key listener is added once per opening.
  const closeQr = useCallback(() => setShowQr(false), [])
  const closeReliabilityBreakdown = useCallback(() => setShowReliabilityBreakdown(false), [])
  const closeComparePicker = useCallback(() => setShowComparePicker(false), [setShowComparePicker])
  const closeNut = useCallback(() => setSelectedNut(null), [])

  useEffect(() => { void loadFromDb() }, [loadFromDb])
  // M5: the History chart's chunk once the page is idle, so the first tap on History has it.
  useEffect(() => {
    if (savesData()) return
    const load = () => { void loadHistoryChart().catch(() => { /* offline: the tab tries again */ }) }
    if (typeof window.requestIdleCallback !== 'function') {
      const t = window.setTimeout(load, 2000)
      return () => window.clearTimeout(t)
    }
    const id = window.requestIdleCallback(load)
    return () => window.cancelIdleCallback(id)
  }, [])

  useEscapeKey(selectedNut !== null, closeNut)

  // Single close path (overlay / × / Cancel / Escape / post-success) — resets
  // every field so the modal always reopens in phase 1. Same pattern as
  // AppShell's closeLoginModal; deliberately NOT an effect.
  const closeReviewModal = useCallback(() => {
    setShowReviewModal(false)
    setReviewRating(0)
    setReviewHoverRating(0)
    setReviewComment('')
    setReviewError(null)
    setReviewSuccess(false)
  }, [])

  // Dismissing (overlay / × / Cancel / Escape) with a comment already typed asks first, so a stray click
  // outside the dialog cannot throw a written review away. Success and sign-out still close directly.
  const requestCloseReviewModal = useCallback(() => {
    if (reviewComment.trim() !== '' && !reviewSuccess && !window.confirm('Discard your review?')) return
    closeReviewModal()
  }, [reviewComment, reviewSuccess, closeReviewModal])

  useEscapeKey(showReviewModal, requestCloseReviewModal)
  useEscapeKey(showQr, closeQr)
  useEscapeKey(showReliabilityBreakdown, closeReliabilityBreakdown)
  useEscapeKey(showComparePicker, closeComparePicker)

  useTabDeepLink(url, setActiveTab)

  const histLineData = useHistLineData(chartHistoryData, chartInterval, knownMint, data, now)

  // Render as soon as EITHER source is ready: the cached mints-known list
  // (near-instant — already fetched by Dashboard in the common flow) or the
  // live probe. Previously this blocked on the live probe alone, so an
  // offline/unresponsive mint showed nothing but the Back button for as
  // long as the probe took to time out (up to ~10-20s+). Header/stat
  // tiles/Overview now render from `knownMint` immediately; fields that
  // only the live probe has (MOTD, description, pubkey, contact, alt URLs)
  // appear once `data` resolves, with `probeLoading` available to show a
  // loading state for just those pieces.
  if (knownMintsData === undefined && data === undefined) {
    return (
      <div className="mint-detail">
        <div className="md-header">
          <BackLink className="md-back" to="/" label="All mints" />
        </div>
      </div>
    )
  }

  const probeLoading = (isLoading || data === undefined) && !probeError

  const displayName = metaDisplayName
  const isOnline = data?.online ?? knownMint?.online ?? false
  // The 24-hour median (else the latest probe), as on the cards and in the sort.
  const latency = knownMint ? headlineLatencyMs(knownMint) : null
  const version = data?.info?.version ?? knownMint?.version ?? undefined
  // The one "latest" of this mint's software family, as the API sent it with the stored score (versionRule.ts).
  const versionLatestMap = latestMapFor(knownMint?.version, knownMint?.softwareLatest)
  // Live MOTD / description, else the last confirmed values of a known mint (probe `lastInfo`) with a muted "last seen".
  const infoText = infoTextFor(data?.info, data?.lastInfo)
  const motd = infoText.motd
  const description = infoText.description
  const infoLastSeenAt = infoText.lastSeenAt
  const pubkey = data?.info?.pubkey ?? knownMint?.pubkey ?? undefined
  const name = resolvedName ?? (knownMint ? mintHostname(url) : undefined)

  const tosUrl = data?.info?.tos_url ?? knownMint?.tosUrl ?? undefined
  const descriptionLong = data?.info?.description_long ?? knownMint?.descriptionLong ?? undefined
  const mintTime = data?.info?.time

  // Live contacts from the probe; fall back to last published contacts when the mint is offline.
  const liveContact = data?.info?.contact
  const lastContacts = data?.lastContacts as { method: string; info: string }[] | undefined
  const lastContactsAt = data?.lastContactsAt as string | null | undefined
  const contactSource = liveContact ?? lastContacts
  const email = contactSource?.find(c => c.method === 'email')?.info
  const twitter = contactSource?.find(c => c.method === 'twitter')?.info
  const nostr = contactSource?.find(c => c.method === 'nostr')?.info
  // The listed contacts the score counts (methodology 9: recognised format only; see scoreContactKindCounts). Only the
  // fallback score and the breakdown row's live text use these; the stored score and breakdown win.
  const liveChecks = readContactChecks(data?.contactChecks)
  const scoreEmail = email && scoreContactKindCounts('email', liveChecks) ? email : undefined
  const scoreTwitter = twitter && scoreContactKindCounts('twitter', liveChecks) ? twitter : undefined
  const scoreNostr = nostr && scoreContactKindCounts('nostr', liveChecks) ? nostr : undefined
  const contactsAreLastSeen = !liveContact && !!lastContacts?.length
  const urls = data?.info?.urls
  const hasOnionAlias = listHasOnion(urls)
  const trackedIsOnion = urlIsOnion(url)
  const showTor = showTorFor(trackedIsOnion, hasOnionAlias, knownMint?.hasOnion)

  const uptimePct = uptime24hData?.uptimePct ?? 0

  // Header "Uptime 24H" — always sourced from server API (same 24h window as Mint History panel)
  const headerUptimePct = uptime24hData?.uptimePct ?? null
  const headerOnlineChecks = (uptime24hData?.segments ?? []).reduce((s, r) => s + r.onlineCount, 0)
  const headerTotalChecks = (uptime24hData?.segments ?? []).reduce((s, r) => s + r.total, 0)
  const uptimeTile = uptimeTileText({
    state: uptime24hData !== undefined ? 'ready' : uptime24hError ? 'error' : 'pending',
    pct: headerUptimePct,
    onlineChecks: headerOnlineChecks,
    totalChecks: headerTotalChecks,
    listPct: knownMint?.uptimePct24h,
  })

  // NUT-04 (minting) and NUT-05 (melting) disabled detection
  const nut4Disabled = (() => {
    const raw = data?.info?.nuts?.['4'] ?? knownMint?.nutsLimits?.['4']
    return raw !== null && raw !== undefined && typeof raw === 'object' && (raw as NutConfig).disabled === true
  })()
  const nut5Disabled = (() => {
    const raw = data?.info?.nuts?.['5'] ?? knownMint?.nutsLimits?.['5']
    return raw !== null && raw !== undefined && typeof raw === 'object' && (raw as NutConfig).disabled === true
  })()

  const discoveredAt = knownMint?.discoveredAt ?? null

  const isWatching = watchlistMints.includes(url)
  const toggleWatch = () => { void (isWatching ? removeWatchedMint(url, displayName) : addMint(url)) }

  // The declared-as-supported NUT numbers (utils/nutSupport.ts: null, absent and `supported: false` are not support) — the
  // rule the backend scores with since methodology 4, so the fallback score below, the NUT row and the grid agree with it.
  const nutsDeclared: Record<string, unknown> | null = data?.info ? (data.info.nuts as Record<string, unknown>) : (knownMint?.nutsLimits ?? null)
  const supportedNutNumbers = supportedNutKeys(nutsDeclared)
  const supportedNuts = TRACKED_NUTS.filter(nut =>
    supportedNutNumbers.has(String(parseInt(nut.slice(4), 10)))
  )
  // Switched off: a declared NUT-04/05 with `disabled: true` is shown as disabled, not supported, and since
  // methodology 5 it does not count for the score either: the fallback score, the NUT row and the header use offeredNuts.
  const offeredNutNumbers = offeredNutKeys(nutsDeclared)
  const offeredNuts = supportedNuts.filter(nut => offeredNutNumbers.has(String(parseInt(nut.slice(4), 10))))
  const disabledNuts = supportedNuts.filter(nut => !offeredNuts.includes(nut))
  // Header NUT count: the same tracked + offered count as the NUTs tab (the stored one until the live /v1/info arrives;
  // since methodology 5 the stored count already leaves the switched-off ones out). Object.keys(nuts).length also
  // counted untracked NUTs and `supported: false` entries.
  const nutCount = data?.info ? offeredNuts.length : (knownMint?.nutCount ?? 0)
  // Adding a mint that does not issue or does not pay out ecash right now to a wallet is a dead end, like an archived one.
  const walletActionsOff = nut4Disabled || nut5Disabled
  // NUT-13 (deterministic secrets) is wallet-side only — mints never advertise
  // it in /v1/info (confirmed against live Nutshell mints and the cashubtc/nuts
  // spec, which lists no mint implementations for NUT-13 at all). The mint-side
  // capability that actually gates seed-phrase backup/restore is NUT-09
  // (restore signatures) — check that instead.
  const supportsBackupRestore = supportedNutNumbers.has('9')
  // "What works with this mint" rows from /v1/info (2026-12-13): login (NUT-21 / NUT-22), the NUT-29 batch size and the
  // top-level max_array_length (live answer, else the stored one: nuts_limits and the prober's max_array_length).
  const nut29 = nutsDeclared?.['29']
  const nutsExtras = {
    auth: { clear: mintSupportsNut(nutsDeclared, '21'), blind: mintSupportsNut(nutsDeclared, '22') },
    batchMax: nut29 !== null && typeof nut29 === 'object' ? infoCount((nut29 as Record<string, unknown>)['max_batch_size']) : null,
    maxArrayLength: data?.info ? infoCount(data.info.max_array_length) : (knownMint?.maxArrayLength ?? null),
  }

  // The stored (server-side) score wins. Without one, the score is computed here from the 24 h uptime: until that history
  // has arrived (or when its request failed) there is no score to show, and computing it with uptime 0 showed a wrong
  // number for a moment (Task F3). Every place below shows SCORE_PENDING_* while `reliabilityScore` is null.
  const audit = auditOf(knownMint)
  const fallbackScore = () => computeReliabilityScore(uptimePct, offeredNuts.length, version, scoreEmail, scoreTwitter, scoreNostr, audit, versionLatestMap)
  const reliabilityScore: number | null = knownMint?.reliabilityScore ?? (uptime24hData ? fallbackScore() : null)
  const scorePending = reliabilityScore === null
  const scoreText = scorePending ? SCORE_PENDING_TEXT : String(reliabilityScore)
  // role="img" gives the placeholder's aria-label something to be announced on.
  const scoreA11y = scorePending ? { role: 'img', 'aria-label': SCORE_PENDING_ARIA_LABEL } as const : {}
  const tsInfo = reliabilityScore === null ? SCORE_PENDING_INFO : reliabilityScoreInfo(reliabilityScore)

  // Reliability Score Breakdown modal rows — hoisted out of the modal's JSX (was a
  // nested IIFE) because the react-compiler ESLint rules disallow reading a
  // ref from inside a hand-rolled nested function during render.
  const breakdownUScore = uptimeComponent(uptimePct)
  // The 24 h history is missing (not loaded yet, or its request failed) or loaded without data (uptimePct null): the Uptime row
  // shows a placeholder, never the 0 that `uptimePct` stands in for (a mint with a stored score showed a red 0% and 0/40). A
  // real 0 (uptimePct 0, a mint that was really down) is still shown as "0%".
  const uptimeRowPending = scorePending || uptime24hData === undefined || uptime24hData.uptimePct === null
  const breakdownNScore = nutComponent(offeredNuts.length)
  const breakdownVScore = versionComponent(version, versionLatestMap)
  const breakdownContactFields = [scoreEmail, scoreTwitter, scoreNostr].filter(Boolean)
  const breakdownCScore = contactComponent(breakdownContactFields.length)
  // The stored record of the shown score (/api/mints/known scoreBreakdown): its points per row win, so the rows add up to
  // the score; the live values below are display text only. null (not written yet): the live computation, as before.
  const storedBreakdown = knownMint?.reliabilityScore != null ? (knownMint.scoreBreakdown ?? null) : null
  const breakdownContactDisplay = breakdownContactFields.length === 0
    ? (storedBreakdown && storedBreakdown.contact.points > 0 ? (contactKindsText(data?.contactChecks) ?? 'Listed at last check') : 'None')
    : (scoreEmail ? 'Email' : '') + (scoreTwitter ? (scoreEmail ? ' + Twitter' : 'Twitter') : '') + (scoreNostr ? ((scoreEmail || scoreTwitter) ? ' + Nostr' : 'Nostr') : '')
  // Audit part of the score: the failures of both audits blamed on this mint (auditOf), the same functions the server
  // scores with (shared/auditScore.ts).
  const { blamed: auditBlamed, total: auditTotal, fetchedAt: auditFetchedAt, long: auditLong } = audit
  const breakdownAScore = auditComponent(auditBlamed, auditTotal, auditFetchedAt, now, auditLong)
  const auditState = auditDataState(auditBlamed, auditTotal, auditFetchedAt, now, auditLong)
  // The window the part takes its points from (the worse one); its numbers are the ones the row shows.
  const auditWindow = decidingAuditWindow(auditBlamed, auditTotal, auditLong)
  const auditAgeH = auditAgeHours(auditFetchedAt, now)
  // A scored row has no line under it; only the neutral states explain themselves.
  // Methodology 13: the stored score took the audit part from our own quote check (cashu.info had nothing usable).
  const auditQuotes = storedBreakdown?.auditQuotes ?? null
  const auditDetailText = auditState === 'scored' || auditQuotes
    ? undefined
    : auditState === 'too-few'
      ? auditTooFewDetail()
      : auditState === 'too-old'
        ? auditTooOldDetail()
        : 'No audit data: neutral'
  // Swaps without an attributed failure / all swaps, the same figure as Compare's "No mint fault (7d)" row (it used to show the
  // attributed failures, "0 / 13", next to 25/25, which read as 0 successes).
  const breakdownAuditDisplay = auditQuotes
    ? `own check · ${auditQuotes.ok} / ${auditQuotes.total}`
    : auditState === 'scored' && auditWindow
    // The long window is named in words ("6 / 20 in 14 days", was "6 / 20 · 14d"; D-D, review 2026-11-27).
    ? `${auditSuccessText(auditWindow.blamed, auditWindow.total) ?? 'neutral'}${auditWindow.days > AUDIT_WINDOW_DAYS ? ` in ${auditWindow.days} days` : ''}`
    : 'neutral'
  const auditAgeDays = !auditQuotes && auditAgeH !== null && auditAgeH > 24 && (auditState === 'scored' || auditState === 'too-few') ? Math.floor(auditAgeH / 24) : null
  const auditStaleNote = auditAgeDays !== null ? `data ${auditAgeDays} ${auditAgeDays === 1 ? 'day' : 'days'} old` : undefined
  // Breakdown row colour: same error-rate colouring over the audit window, muted while neutral.
  const auditRowColor = auditQuotes ? breakdownPointsColor(storedBreakdown!.audit.points, AUDIT_POINTS) : auditReliabilityColor(auditState === 'scored' && auditWindow ? auditWindow.total : null, auditWindow?.blamed ?? null, AUDIT_MIN_SAMPLES)

  // Latest successful /v1/info fetch: the latest probe while the mint is online, else the last time it was seen online.
  const rowUScore = breakdownRowScore(storedBreakdown, 'uptime', uptimeRowPending ? null : breakdownUScore)
  const rowAScore = breakdownRowScore(storedBreakdown, 'audit', breakdownAScore)
  const rowNScore = breakdownRowScore(storedBreakdown, 'nuts', breakdownNScore)
  const rowVScore = breakdownRowScore(storedBreakdown, 'version', breakdownVScore)
  const rowCScore = breakdownRowScore(storedBreakdown, 'contact', breakdownCScore)
  // Methodology 7: the stored record carries the four uptime parts and the 30-day figures they used. The row then
  // names both windows, and its ⓘ lists each part with the figure it used and its points (they add up to the row's
  // points). Without the stored parts the ⓘ is the general explanation. No line under the row besides the source.
  const storedUptimeInputs = storedBreakdown?.uptimeParts ? storedBreakdown.uptimeInputs : undefined
  // N1 (review 2026-11-27): the 30-day figure is cut down like the "Last 30 days" panel (99.96 reads 99.9, never a
  // rounded 100 next to a panel that says 99.9).
  const stored30dShown = storedUptimeInputs ? uptime30dShown(storedUptimeInputs.uptime30dExactPct, storedUptimeInputs.uptime30dPct) : null
  const uptimeRowDisplay = storedUptimeInputs ? `${uptimePct}% · 30d ${stored30dShown === null ? '–' : formatUptime30d(stored30dShown)}%` : `${uptimePct}%`
  const uptimeTooltip = uptimeRowTooltip(storedBreakdown, formatDuration) ?? uptimeRowText()
  // U1: the unrounded 30-day share cut down to one decimal (never a rounded-up 100 % with yellow days).
  const uptime30dShownValue = uptime30dShown(knownMint?.uptimePct30dExact, knownMint?.uptimePct30d)
  // The Contact checks facts (format recognised, mail records, when checked) are part of the Contact row's ⓘ since
  // 2026-11-27 (owner): the muted line under "Get in touch" is gone.
  const contactChecksFacts = contactChecksLine(readContactChecks(data?.contactChecks), now)
  const contactTooltip = contactChecksFacts ? `${contactRowText()} ${contactChecksText(contactChecksFacts)}.` : contactRowText()
  // Time announced maintenance excused in the last EXCUSED_WINDOW_DAYS (review U6), shown under the Uptime row; null = no line.
  const excusedSum = maintenanceExcusedSummary(maintenanceWindows ?? [], now)
  const excused = excusedSum && { ...excusedSum, text: excusedLineText(excusedSum.minutes, excusedSum.windows) }
  const reliabilityBreakdownRows = [
    { label: UPTIME_ROW_LABEL, display: uptimeRowPending ? SCORE_PENDING_TEXT : uptimeRowDisplay, ...(uptimeRowPending ? { displayLabel: UPTIME_PENDING_ARIA_LABEL } : {}), score: rowUScore, max: UPTIME_POINTS, color: storedBreakdown ? breakdownPointsColor(rowUScore, UPTIME_POINTS) : uptimeRowPending ? 'var(--text3)' : uptimeColor(uptimePct), tooltip: uptimeTooltip },
    { label: AUDIT_ROW_LABEL, display: breakdownAuditDisplay, ...(auditDetailText ? { detail: auditDetailText } : {}), score: rowAScore, max: AUDIT_POINTS, color: auditRowColor, tooltip: auditRowText(), ...(auditStaleNote ? { note: auditStaleNote } : {}) },
    { label: NUT_ROW_LABEL, display: `${offeredNuts.length} / ${TRACKED_NUTS.length} NUTs${disabledNuts.length > 0 ? ` · ${disabledNuts.length} disabled` : ''}`, score: rowNScore, max: NUT_POINTS, color: storedBreakdown ? breakdownPointsColor(rowNScore, NUT_POINTS) : offeredNuts.length >= 12 ? 'var(--accent)' : offeredNuts.length >= 8 ? 'var(--amber)' : 'var(--red)', tooltip: NUT_ROW_TEXT },
    { label: VERSION_ROW_LABEL, display: version ?? 'Unknown', displayMono: version != null, score: rowVScore, max: VERSION_POINTS, color: breakdownPointsColor(rowVScore, VERSION_POINTS), tooltip: versionRowText() },
    { label: CONTACT_ROW_LABEL, display: breakdownContactDisplay, score: rowCScore, max: CONTACT_POINTS, color: breakdownPointsColor(rowCScore, CONTACT_POINTS), tooltip: contactTooltip },
  ]
  // The stored new-mint cap correction (0 or negative): one line under the rows, so they still add up to the score.
  const storedCapLine = storedBreakdown && storedBreakdown.newMintCap.points < 0
    ? <div className="rb-cap-line" data-testid="rb-cap-line">New-mint cap: {storedBreakdown.newMintCap.points} (score capped at {storedBreakdown.newMintCap.cap})</div>
    : null
  // Methodology 12: the red line under the Audit row while most swaps of the 7-day or the long window failed on the mint's side.
  const failingWindow = auditFailingWindow(auditBlamed, auditTotal, auditFetchedAt, now, auditLong)
  const auditCapNote = failingWindow?.withdrawals ? noWithdrawalText(failingWindow.total, failingWindow.days)
    : failingWindow ? auditFailingCapText(failingWindow.blamed, failingWindow.total, failingWindow.days) : null
  // Methodology 12: the stored correction of the failed-swaps cap. The red line already names the cap (owner 2026-12-28), so
  // this one stays only for a stored score that is still capped while the live audit data no longer gives that red line.
  const storedAuditCapLine = !auditCapNote && storedBreakdown?.auditCap && storedBreakdown.auditCap.points < 0
    ? <div className="rb-cap-line" data-testid="rb-audit-cap-line">Failed-swaps cap: {storedBreakdown.auditCap.points} (score capped at {storedBreakdown.auditCap.cap})</div>
    : null
  // Methodology 13: the amber line under the Audit row while the part comes from the quote check.
  const auditQuoteNote = auditQuotes
    ? auditQuoteFallbackText(auditQuotes.ok, auditQuotes.total, auditState === 'too-old' && auditAgeH !== null ? Math.floor(auditAgeH / 24) : null)
    : null
  const scoreRows = { reliabilityBreakdownRows, auditCapNote, auditQuoteNote, excused: excused || null, storedAuditCapLine, storedCapLine, onSelectTab: selectTab }
  // "Limited data": the audit part is neutral, or the new-mint cap applies (the score's own constants).
  const limitedReasons = limitedDataReasons({ auditBlamed: auditBlamed, auditTotal: auditTotal, auditFetchedAt: auditFetchedAt, auditLong, auditFromQuotes: auditQuotes !== null, discoveredAt, now })
  const limitedDataLabel = limitedReasons.length > 0 ? (
    <InfoTooltip className="md-limited-data" width={240} text={limitedDataText(limitedReasons)}>
      <span className="md-limited-data-chip">Limited data</span>
    </InfoTooltip>
  ) : null
  // Mint that is not online: an honest block at the top of the Overview (since when, last error, what to do).
  const unavailable = !isOnline && knownMint !== null
  const isArchived = !isOnline && knownMint?.archived === true
  // A mint that is not online keeps its last score, but in grey: a green "High Reliability" next to "Offline" read as a
  // current verdict (2026-11-15 audit). The text stays; the breakdown says it is the last measured score.
  const badgeInfo = unavailable && !scorePending ? { ...tsInfo, color: 'var(--text3)', bg: 'var(--bg3)', border: 'var(--border)' } : tsInfo
  // Said to screen readers too (no title attribute: tooltipPatterns.test.ts allows none for explanations).
  const badgeLastNote = unavailable && !scorePending ? <span className="sr-only"> (last measured score)</span> : null
  const scoreTone = (c: string) => (unavailable ? 'var(--text3)' : c)
  // Status word: the shared rule of the wallet API `status` (utils/mintStatus.ts), so a mint the API calls
  // `degraded` reads "Offline" here as on its card; here with for how long (U2, 2026-12-22). The one
  // input that can differ from the API is `online`: a live probe from this page is newer than the snapshot, and when
  // it succeeds the mint is Online even if the snapshot still says degraded.
  const status = mintStatus({ online: isOnline, degraded: !isOnline && knownMint?.degraded === true, archived: isArchived })
  const statusLabel = status === 'offline' || status === 'degraded'
    ? offlineForText(knownMint?.offlineSince ?? knownMint?.lastOnlineAt, now)
    : mintStatusLabel(status)
  const maintenanceLine = maintenanceNotice(knownMint?.maintenance, now)
  const unavailableInfo = unavailable ? unavailableHeadline({ since: knownMint?.offlineSince ?? knownMint?.lastOnlineAt, archived: knownMint?.archived === true, now }) : null
  const lastErrorText = sanitizeLastError(knownMint?.lastError)
  const unavailableContacts = [email && `email ${email}`, twitter && `Twitter ${twitter}`, nostr && `Nostr ${nostr}`].filter((c): c is string => !!c)
  // Signed health record: only a mint with a current event (not archived, scored, https host that may appear in an event).
  const healthRecord = knownMint && knownMint.archived !== true && typeof knownMint.reliabilityScore === 'number' ? healthRecordFor(url) : null
  const firstSeen = firstSeenLabel(discoveredAt)
  // NIP-87 announcement line (header): only the stored discovery data, nothing is fetched here.
  const nip87 = knownMint ? nip87AnnouncementOf({ announcedAt: knownMint.nostrAnnouncedAt, announceD: knownMint.nostrAnnounceD, infoPubkey: knownMint.pubkey, checkedAt: knownMint.nostrCheckedAt }) : null
  const nip87Key = nip87 ? nip87KeyText(nip87) : null
  // With relay hints (the discovery relays MintRadar found it on), the author and the NIP-87 kind, so njump can find it.
  const nostrAnnounceHref = njumpEventUrl(knownMint?.nostrAnnounceId, { relays: DISCOVERY_RELAYS, author: knownMint?.nostrAnnouncePubkey, kind: 38172 })
  // Shown as a row of the Overview tab's "Mint info" panel (it was a line of the header until 2026-11-13: protocol detail
  // above the fold of every mint page, and a link told apart from its sentence by colour alone).
  const nip87Line = nip87 ? (
    <span className="md-info-nip87" data-testid="md-nip87">
      {nip87.announcement === 'seen' ? (<>
        {nostrAnnounceHref ? (
          <a href={nostrAnnounceHref} target="_blank" rel="noopener noreferrer">{NIP87_ANNOUNCEMENT_LABEL}</a>
        ) : NIP87_ANNOUNCEMENT_LABEL}
        {nip87StoredSuffix(nip87.eventCreatedAt)}
        {' '}<InfoTooltip text={NIP87_KIND_TEXT} label="About Nostr announcements" />
      </>) : NIP87_NOT_SEEN_TEXT}
      {nip87Key && <span className="md-announce-key" data-testid="md-nip87-key">{nip87Key}</span>}
    </span>
  ) : null
  // N5 (owner 2026-12-15): other mints that report the same mint key or share the NIP-87 announcer, as plain facts.
  const related = knownMint ? relatedMints(knownMint, knownMintsData ?? [], now) : []
  const relatedLine = related.length > 0 ? (
    <span className="md-info-related" data-testid="md-related-mints">
      {related.map(r => (
        <span key={r.mint.url} className="md-info-related-item">
          {relatedMintPrefix(r)} <Link to={`/mint/${encodeURIComponent(r.mint.url)}`}>{mintDisplayName(r.mint, duplicateDisplayNames)}</Link> ({mintHostname(r.mint.url)})
        </span>
      ))}
    </span>
  ) : null
  const isNew = isNewMint(discoveredAt)
  // No "Outdated" pill on an archived mint: the version is the last one it reported and it is no longer
  // probed, so comparing it with the current release adds nothing. The version text itself stays.
  const isOutdated = !isArchived && classifyMintVersion(version, versionLatestMap).label === 'outdated'

  // The mint's operator keys: a nostr contact it lists that ALSO authored its NIP-87 announcement
  // (both must agree, decision 2026-10-05). Their reviews stay in the list, labelled "Operator",
  // but are not counted in the tile. Without the live probe's contact list (still loading, or the
  // mint is offline) or the known-mints row (the announcement author) the operator set cannot be
  // worked out here, so the tile then keeps the backend rollup, which applies the same rule.
  // (Plain computation, not a hook: this runs after the component's early return. At most 10 decodes.)
  const operatorKeys = operatorPubkeys({ contact: data?.info?.contact ?? null, announcePubkey: knownMint?.nostrAnnouncePubkey ?? null })
  const operatorKeysKnown = data?.info !== undefined && knownMint !== null
  const countedReviews = mergedReviews.filter(r => !operatorKeys.has(r.pubkey.toLowerCase()))
  const operatorListedCount = mergedReviews.length - countedReviews.length

  // Average rating is computed only over events that actually carry a numeric
  // rating — rating-less endorsement events are counted in the review total but
  // never contribute to (or dilute) the star average.
  const ratedReviews = countedReviews.filter(r => r.rating !== null)
  const avgRating = ratedReviews.length > 0
    ? Math.round(ratedReviews.reduce((s, r) => s + (r.rating as number), 0) / ratedReviews.length * 10) / 10
    : null

  // Same number as the mint card (mints.review_count, one per pubkey, operator excluded). Until
  // the stored list has loaded, show that rollup directly. After it has, the list is the stored
  // set, so its length (minus the operator's) is the card's number — plus one only when the
  // viewer just published a review the sync has not stored yet.
  const storedReviewsReady = nostrReviewsData !== undefined
  const tileFromRollup = !storedReviewsReady || !operatorKeysKnown
  const tileReviewCount = tileFromRollup
    ? (knownMint?.reviewCount ?? (storedReviewsReady ? countedReviews.length : null))
    : countedReviews.length
  const tileAvgRating = tileFromRollup ? (knownMint?.reviewAvgRating ?? (storedReviewsReady ? avgRating : null)) : avgRating
  const tileOperatorExcluded = tileFromRollup ? (knownMint?.operatorReviewCount ?? 0) : operatorListedCount
  const operatorExcludedNote = operatorExcludedText(tileOperatorExcluded)

  const chartAvgLatency = chartHistoryData?.avgLatencyMs ?? null
  const chartPrevLatency = chartHistoryData?.prevAvgLatencyMs ?? null
  const chartAvgUptime = chartHistoryData?.uptimePct ?? null
  const chartPrevUptime = chartHistoryData?.prevUptimePct ?? null
  const chartPrevInsufficientHistory = chartHistoryData?.prevPeriodInsufficientHistory ?? false
  // Mean of the period's non-null segment scores (never the current score); "—" when the period has none.
  const chartAvgReliability = averageReliability(chartHistoryData?.segments)
  const chartLatencyPercentiles = latencyPercentilesText(chartHistoryData?.p50LatencyMs, chartHistoryData?.p95LatencyMs, chartInterval)
  const chartCoverage = chartHistoryData && chartHistoryData.daysOfDataAvailable < chartHistoryData.periodDays
    ? `Showing ${chartHistoryData.daysOfDataAvailable} of ${chartHistoryData.periodDays} days of data (history retention started recently)`
    : null

  // Change dates of the mint info values (utils/changeDates.ts): pubkey "since" only when a change is recorded, MOTD "last
  // changed", name / description only in the title.
  const pubkeyDates = infoDates('pubkey', mintChanges, now)
  const motdDates = infoDates('motd', mintChanges, now)
  const nameTitle = infoTitle(infoDates('name', mintChanges, now))
  const descriptionTitle = infoTitle(infoDates('description', mintChanges, now))
  const nameDates = nameTitle ? { title: nameTitle } : null
  const descriptionDates = descriptionTitle ? { title: descriptionTitle } : null
  const motdDatesLine = (motdDates.changed || motdDates.pending) ? (
    <div className="md-info-dates md-motd-dates" data-testid="motd-dates">
      {motdDates.changed && <ChangeDate prefix="last changed" mark={motdDates.changed} testId="motd-changed" />}
      {motdDates.pending && <PendingTag mark={motdDates.pending} />}
    </div>
  ) : null

  // Keysets panel — same data (data.keysets from the existing probe: id/unit/
  // active), no extra fetch. Rendered on the Overview sidebar on desktop
  // (≥901px) and on the NUTs tab on mobile (<901px); the two wrappers below
  // hide the copy that doesn't belong to the current breakpoint.
  const liveKeysets = data?.keysets ?? null
  const lastKnownKeysets = lastKnownKeysetsOf(unavailable, liveKeysets, knownMint)
  // The Fees and limits group computes its examples from the same keysets (a missing fee stays unknown, not 0).
  const feeKeysets = (lastKnownKeysets ?? liveKeysets)?.map(k => ({ unit: k.unit, active: k.active, inputFeePpk: typeof k.input_fee_ppk === 'number' ? k.input_fee_ppk : null })) ?? null

  const stateOff = walletStateOffText(nut4Disabled, nut5Disabled)
  const showOnOverview = (selector: string) => {
    selectTab('overview')
    requestAnimationFrame(() => document.querySelector(selector)?.scrollIntoView({ block: 'center' }))
  }
  // The one state notice: above the figures. On phones it is one line there and the whole notice on Overview.
  const stateNotice = unavailableInfo ? (
    <StateNotice tone="down" heading={unavailableInfo.text.replace(/^(Unavailable|Not responding) since/, 'Offline since').replace(/ \(.*\)$/, '')}
      text={<>{errorSentence(lastErrorText) ?? 'The mint does not answer.'}{knownMint?.lastCheckedAt ? ` Last check ${formatTimeAgo(new Date(knownMint.lastCheckedAt), now)}.` : ''} The figures {isMobile ? 'above' : 'below'} are the last ones we measured.</>}
      action={isMobile ? null : { label: 'What to do with your tokens', onClick: () => showOnOverview('.md-ua-todo') }} />
  ) : stateOff ? (
    <StateNotice tone="warn" heading={stateOff.title} text={stateOff.text} quote={motd ? { text: motd, caption: motdDatesLine } : null} />
  ) : null
  const depositsPanel = knownMint
    ? <DepositsPanel knownMint={knownMint} keysets={feeKeysets} disabled={{ mint: nut4Disabled, melt: nut5Disabled }} onOpenNuts={() => selectTab('nuts')} />
    : null
  return (
    <div className="mint-detail">
      {/* Header, 2026-11-19 redesign (phase 4): icon | name, state and the watch star right after them (owner, 2026-11-18),
          the shareable URL and "first seen" under it | the actions on the right (under the name on phones). */}
      <MintDetailHeader
        url={url}
        knownMint={knownMint}
        iconName={data?.info?.name ?? knownMint?.name}
        iconUrl={data?.info?.icon_url ?? knownMint?.iconUrl ?? null}
        isMobile={isMobile}
        displayName={displayName}
        resolvedNameFull={resolvedNameFull}
        status={status}
        statusLabel={statusLabel}
        isOnline={isOnline}
        isArchived={isArchived}
        isLoggedIn={isLoggedIn}
        isWatching={isWatching}
        toggleWatch={toggleWatch}
        isNew={isNew}
        copiedLink={copiedLink}
        setCopiedLink={setCopiedLink}
        showTor={showTor}
        trackedIsOnion={trackedIsOnion}
        firstSeen={firstSeen}
        walletActionsOff={walletActionsOff}
        setShowQr={setShowQr}
        hideActions={isMobile && unavailableInfo !== null}
        setShowComparePicker={setShowComparePicker}
      />

      {maintenanceLine && <p className="md-maintenance" role="status" data-testid="md-maintenance">{maintenanceLine}</p>}

      {/* Five figures, 2026-11-19 redesign (phase 4): the score first at every width (the phone donut tile is gone);
          Software joins the version and the NUT count. Phones: the score spans the first row, then 2 x 2. */}
      {!isMobile ? stateNotice
        : unavailableInfo ? <StateNoticeLine tone="down" heading="Mint is offline" hint="What to do with your tokens" onClick={() => showOnOverview('.md-notice')} />
        : stateOff ? <StateNoticeLine tone="warn" heading={stateOff.title} hint={stateOff.hint} onClick={() => showOnOverview('.md-notice')} />
        : null}
      <MintSummaryStrip
        scorePending={scorePending}
        scoreText={scoreText}
        scoreA11y={scoreA11y}
        scoreTone={scoreTone}
        badgeInfo={badgeInfo}
        tsInfo={tsInfo}
        badgeLastNote={badgeLastNote}
        setShowReliabilityBreakdown={setShowReliabilityBreakdown}
        latency={latency}
        isArchived={isArchived}
        testClientLatency={testClientLatency}
        testingLatency={testingLatency}
        clientLatency={clientLatency}
        uptimeTile={uptimeTile}
        tileReviewCount={tileReviewCount}
        tileAvgRating={tileAvgRating}
        reviewSurge={knownMint?.reviewSurge}
        tileOperatorExcluded={tileOperatorExcluded}
        operatorExcludedNote={operatorExcludedNote}
        nutCount={nutCount}
        version={version}
        isOutdated={isOutdated}
        disabledNuts={disabledNuts}
        swapsElsewhere={auditState === 'scored' && auditWindow ? auditWindow.total - (workedSwaps(audit, auditWindow)?.total ?? auditWindow.total) : 0}
        swaps={auditState === 'scored' ? workedSwaps(audit, auditWindow) : null}
      />

      {/* The 30 daily bars, wide (2026-11-19 redesign, phase 4): the same data as the mint cards (/api/mints/known
          uptimeDaily30). The 30-day figure that sat in the Uptime tile is the sentence beside the heading. */}
      {knownMint?.uptimeDaily30 && (
        <section className="md-trace" aria-labelledby="md-trace-h">
          <div className="md-trace-head">
            <h2 id="md-trace-h" className="md-trace-title">Last 30 days</h2>
            {uptime30dShownValue != null && (
              <span className="md-trace-note" data-testid="md-uptime-30d">
                <span style={{ color: uptime30dColor(uptime30dShownValue) }}>{formatUptime30d(uptime30dShownValue)}%</span> uptime
                {uptime30dOutageNote(uptime30dShownValue, outagesData?.outageCount) && (
                  <span className="md-uptime-30d-note">{uptime30dOutageNote(uptime30dShownValue, outagesData?.outageCount)}</span>
                )}
              </span>
            )}
          </div>
          <UptimeBars
            days={knownMint.uptimeDaily30}
            variant="wide"
            readouts={uptimeDayReadouts(knownMint.uptimeDaily30, outagesData?.outages, now)}
            selectable={outageDays(knownMint.uptimeDaily30.length, outagesData?.outages, now)}
            selectHint={{ mouse: 'Click to see it in History', touch: 'Tap again to see it in History' }}
            onSelect={i => {
              const day = utcDayOfBar(i, knownMint.uptimeDaily30!.length, now)
              setHistoryFocus(f => ({ ...day, seq: (f?.seq ?? 0) + 1 }))
              selectTab('history', false)
            }}
          />
          <div className="uptime-scale" aria-hidden="true">
            <span>{new Date(now - 29 * 86_400_000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}</span>
            <span>Today</span>
          </div>
        </section>
      )}

      {/* Tabs (WAI-ARIA tabs pattern): one tab stop, Left/Right/Home/End move and activate, the panel is labelled by its tab. */}
      <div className="md-tabs" role="tablist" aria-label="Mint details">
        {MINT_TABS.map((tab, i) => (
          <button
            key={tab}
            type="button"
            role="tab"
            id={`md-tab-${tab}`}
            aria-selected={activeTab === tab}
            aria-controls="md-tabpanel"
            tabIndex={activeTab === tab ? 0 : -1}
            className={`md-tab${activeTab === tab ? ' active' : ''}`}
            onClick={() => selectTab(tab)}
            onKeyDown={e => {
              const to = e.key === 'ArrowRight' ? (i + 1) % MINT_TABS.length
                : e.key === 'ArrowLeft' ? (i - 1 + MINT_TABS.length) % MINT_TABS.length
                : e.key === 'Home' ? 0
                : e.key === 'End' ? MINT_TABS.length - 1
                : -1
              if (to < 0) return
              e.preventDefault()
              selectTab(MINT_TABS[to]!)
              document.getElementById(`md-tab-${MINT_TABS[to]!}`)?.focus()
            }}
          >
            {MINT_TAB_LABELS[tab]}
          </button>
        ))}
      </div>

      <div className={`md-body md-body-${activeTab}`}>
        <div key={activeTab} className={`md-left${tabSwitched ? ' md-tab-in' : ''}`} role="tabpanel" id="md-tabpanel" aria-labelledby={`md-tab-${activeTab}`}>

          {activeTab === 'overview' && (
            <OverviewTab
              headingName={displayName}
              url={url}
              now={now}
              knownMint={knownMint}
              data={data}
              probeLoading={probeLoading}
              probeError={probeError}
              refetchProbe={refetchProbe}
              unavailableInfo={unavailableInfo}
              supportsBackupRestore={supportsBackupRestore}
              unavailableContacts={unavailableContacts}
              contactListedAtLastCheck={!!storedBreakdown && storedBreakdown.contact.points > 0}
              motd={motd}
              description={description}
              descriptionLong={descriptionLong}
              infoLastSeenAt={infoLastSeenAt}
              motdDatesLine={motdDatesLine}
              descriptionDates={descriptionDates}
              nameDates={nameDates}
              nip87Line={nip87Line}
              relatedLine={relatedLine}
              pubkeyDates={pubkeyDates}
              nut4Disabled={nut4Disabled}
              nut5Disabled={nut5Disabled}
              name={name}
              version={version}
              mintTime={mintTime}
              pubkey={pubkey}
              healthRecord={healthRecord}
              tosUrl={tosUrl}
              urls={urls}
              email={email}
              twitter={twitter}
              nostr={nostr}
              contactsAreLastSeen={contactsAreLastSeen}
              lastContactsAt={lastContactsAt}
              contactSource={contactSource}
              copiedContact={copiedContact}
              setCopiedContact={setCopiedContact}
              depositsPanel={isMobile ? depositsPanel : null}
              stateNotice={isMobile ? stateNotice : null}
            />
          )}

          {activeTab === 'nuts' && (
            <NutsTab
              feesLimits={knownMint ? {
                keysets: feeKeysets,
                keysetsPending: probeLoading && !feeKeysets,
                units: knownMint.units,
                mintMethods: knownMint.mintMethods,
                meltMethods: knownMint.meltMethods,
                disabled: { mint: nut4Disabled, melt: nut5Disabled },
                now,
                changes: mintChanges,
              } : null}
              supportsBackupRestore={supportsBackupRestore}
              networkMedian={networkNutMedian(knownMintsData)}
              supportedNuts={offeredNuts}
              disabledNuts={disabledNuts}
              onSelectNut={setSelectedNut}
              extras={nutsExtras}
            />
          )}

          {activeTab === 'history' && (
            <HistoryTab
              chartInterval={chartInterval}
              onChartInterval={setChartInterval}
              chartMetric={chartMetric}
              onChartMetric={setChartMetric}
              chartAvgLatency={chartAvgLatency}
              chartPrevLatency={chartPrevLatency}
              chartAvgUptime={chartAvgUptime}
              chartPrevUptime={chartPrevUptime}
              chartPrevInsufficientHistory={chartPrevInsufficientHistory}
              chartAvgReliability={chartAvgReliability}
              chartLatencyPercentiles={chartLatencyPercentiles}
              chartCoverage={chartCoverage}
              histLineData={histLineData}
              outagesData={outagesData}
              lastErrorText={lastErrorText}
              versionHistory={versionHistory}
              focus={historyFocus}
              now={now}
              maintenanceWindows={maintenanceWindows ?? []}
            />
          )}

          {activeTab === 'audit' && (
            <AuditTab
              key={url}
              loading={auditCzLoading || auditImfLoading}
              view={auditView}
              now={now}
            />
          )}

          {activeTab === 'reviews' && (
            <ReviewsTab
              url={url}
              isLoggedIn={isLoggedIn}
              setShowReviewModal={setShowReviewModal}
              operatorListedCount={operatorListedCount}
              reviewsLoading={reviewsListLoading}
              mergedReviews={mergedReviews}
              storedReviewsFailed={storedReviewsFailed}
              activeReviewFilter={activeReviewFilter}
              setReviewFilter={setReviewFilter}
              reviewCountBase={reviewCountBase}
              reviewFilterFiveStarCount={reviewFilterFiveStarCount}
              reviewFilterCriticalCount={reviewFilterCriticalCount}
              hideAnonActive={hideAnonActive}
              toggleReviewHideAnon={toggleReviewHideAnon}
              reviewFilterAnonCount={reviewFilterAnonCount}
              filteredReviews={filteredReviews}
              pagedReviews={pagedReviews}
              highlightedReview={highlightedReview}
              verifiedNip05ByPubkey={verifiedNip05ByPubkey}
              operatorKeys={operatorKeys}
              contactListed={contactListed}
              copiedReviewAction={copiedReviewAction}
              setCopiedReviewAction={setCopiedReviewAction}
              reviewsPage={reviewsPage}
              reviewsTotalPages={reviewsTotalPages}
              goToReviewsPage={goToReviewsPage}
              textReviewCount={textReviewCount}
              ratingsOnly={ratingsOnly}
              ratingsOpen={ratingsOpen}
              toggleRatings={toggleRatings}
              summary={{
                avg: tileAvgRating,
                count: tileReviewCount,
                rated: ratedReviews.length,
                perStar: [5, 4, 3, 2, 1].map(s => ratedReviews.filter(r => Math.round(r.rating as number) === s).length) as [number, number, number, number, number],
              }}
            />
          )}

        </div>

        {/* The side column is on Overview only since the 2026-11-19 redesign (phase 4b): the other tabs get the full width
            for charts and tables. Keysets are here at every width (the NUTs tab's phone copy is gone). */}
        {activeTab === 'overview' && (
        <div className="md-right">

          {/* "How the 92 is made" (phase 4b): the score is in the strip, so no gauge here; the five parts, each with its source. */}
          {/* Not on phones (D1, owner 2026-12-22): "How it is made" in the strip opens the same content there. */}
          {!isMobile && <ScoreBreakdownPanel scorePending={scorePending} scoreText={scoreText} limitedDataLabel={limitedDataLabel} unavailable={unavailable}
            isNew={isNew} rows={scoreRows} />}

          {!isMobile && depositsPanel}

          {/* Lightning (report 2026-12-20, D4): the public node this mint is reached through. */}
          <LightningPanel url={url} now={now} />

          {/* One Specification card (D4): Units and methods, then Keysets. */}
          <section className="md-panel md-spec" aria-label="Keysets">
            <div className="md-keysets-at-overview md-um-panel md-um-panel-keysets">
              <KeysetsPanel url={url} lastKnownKeysets={lastKnownKeysets} liveKeysets={liveKeysets} lastKeysetsCheckedAt={knownMint?.lastKeysetsCheckedAt}
                mintChanges={mintChanges} now={now} copiedContact={copiedContact} setCopiedContact={setCopiedContact}
                keysetsExpandedFor={keysetsExpandedFor} setKeysetsExpandedFor={setKeysetsExpandedFor} />
            </div>
          </section>
        </div>
        )}
      </div>

      {showQr && !isArchived && (
        <MintQrModal url={url} name={data?.info?.name ?? knownMint?.name} iconUrl={data?.info?.icon_url ?? null} displayName={displayName}
          isOnline={isOnline} copiedUrl={copiedUrl} setCopiedUrl={setCopiedUrl} dialogRef={dialogRef} onClose={closeQr} />
      )}

      {showReliabilityBreakdown && (
        <ReliabilityBreakdownModal dialogRef={dialogRef} onClose={closeReliabilityBreakdown} reliabilityScore={reliabilityScore}
          scoreTone={scoreTone} scoreA11y={scoreA11y} scoreText={scoreText} badgeInfo={badgeInfo} tsInfo={tsInfo} badgeLastNote={badgeLastNote}
          limitedDataLabel={limitedDataLabel} unavailable={unavailable} isNew={isNew}
          rows={{ ...scoreRows, onSelectTab: tab => { closeReliabilityBreakdown(); selectTab(tab) } }} />
      )}

      {showReviewModal && (
        <ReviewModal url={url} displayName={displayName} profile={profile} authMethod={authMethod} dialogRef={dialogRef}
          form={{
            rating: reviewRating, setRating: setReviewRating, hoverRating: reviewHoverRating, setHoverRating: setReviewHoverRating,
            comment: reviewComment, setComment: setReviewComment, submitting: reviewSubmitting, setSubmitting: setReviewSubmitting,
            error: reviewError, setError: setReviewError, success: reviewSuccess, setSuccess: setReviewSuccess,
          }}
          onRequestClose={requestCloseReviewModal} onClose={closeReviewModal} />
      )}

      {selectedNut && (
        <NutModal selectedNut={selectedNut} supportedNuts={supportedNuts} disabledNuts={disabledNuts} nutsDeclared={nutsDeclared}
          rawNutConfigOf={nutKey => data?.info?.nuts?.[nutKey] ?? knownMint?.nutsLimits?.[nutKey]} knownMintsData={knownMintsData}
          dialogRef={dialogRef} onClose={closeNut} />
      )}

      {showComparePicker && (() => {
        const baseMint = knownMintsData?.find(m => m.url === url)
        const candidates = (knownMintsData ?? []).filter(m => m.url !== url && m.online === true)
        return (
          <MintComparePicker
            candidates={candidates}
            baseLabel={baseMint ? mintDisplayName(baseMint, duplicateDisplayNames) : displayName}
            duplicateDisplayNames={duplicateDisplayNames}
            baseUnits={baseMint?.units}
            onClose={closeComparePicker}
            onConfirm={urls => {
              setCompareSelectedUrls(new Set(urls))
              setShowComparePicker(false)
              setShowComparisonModal(true)
            }}
          />
        )
      })()}

      {showComparisonModal && (() => {
        const comparedMints = [
          ...(knownMintsData?.filter(m => m.url === url) ?? []),
          ...(knownMintsData?.filter(m => compareSelectedUrls.has(m.url)) ?? []),
        ]
        return comparedMints.length >= 2
          ? <Suspense fallback={null}><ComparisonModal mints={comparedMints} onClose={() => setShowComparisonModal(false)} /></Suspense>
          : null
      })()}
    </div>
  )
}

function safeDecode(raw: string): string | null {
  try { return decodeURIComponent(raw) } catch { return null }
}


export default function MintDetail() {
  const params = useParams<{ url: string }>()
  const rawUrl = params['url']
  const { hash } = useLocation()
  const { data: knownMintsData, isError: knownError, refetch: refetchKnown } = useKnownMints()

  const slug = rawUrl === undefined ? null : safeDecode(rawUrl)

  if (slug === null) return <MintInvalidUrl />

  // Need the tracked list before we can canonicalise a bare-host slug and decide
  // between "redirect to the real mint" and "not tracked".
  // A failed list is an error state with a retry, never "Not a tracked mint" (the list is simply missing).
  if (knownMintsData === undefined) {
    return (
      <div className="mint-detail mint-detail-pending">
        <div className="md-header">
          <MintBackLink className="md-back" />
        </div>
        <h1 className="sr-only">Mint details</h1>
        {knownError ? <LoadError message={MINT_LIST_ERROR} onRetry={() => void refetchKnown()} /> : <LoadingNote />}
      </div>
    )
  }

  const resolution = resolveMintDetailUrl(slug, knownMintsData)
  if (resolution.kind === 'redirect') {
    // The hash goes along (#audit, #history, #review-<id>…), so a short link can open a tab.
    return <Navigate to={{ pathname: `/mint/${encodeURIComponent(resolution.url)}`, hash }} replace />
  }
  if (resolution.kind === 'not-tracked') {
    return <MintNotTracked slug={resolution.slug} suggestion={resolution.suggestion} />
  }

  return <MintDetailContent url={resolution.url} />
}

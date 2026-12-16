import { HIDE_TEST_MINTS_TEXT, hiddenMintsText } from '@/utils/tooltipTexts'
import { DEGRADED_AFTER_HOURS } from '@/utils/networkHealthIndex'
import { useState, useMemo, useEffect, useCallback, useRef, lazy, Suspense } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { PageHead } from '@/components/layout/PageHead'
import { Download } from 'lucide-react'
import { downloadMintsCsv } from '@/utils/mintsCsv'
import { useQueryClient } from '@tanstack/react-query'
import { useNostrDiscovery } from '@/hooks/useNostrDiscovery'
import { UptimeBars } from '@/components/mint/UptimeBars'
import { mintHourTone, uptimeHourReadouts } from '@/utils/uptimeBars'
import { MintFavicon } from '@/components/mint/MintFavicon'
import { useKnownMints, type KnownMint } from '@/hooks/useKnownMints'
import { useProbeGaps, probeGapText } from '@/hooks/useProbeGaps'
import { LoadError, MINT_LIST_ERROR } from '@/components/LoadError'
import { useDocumentMeta } from '@/hooks/useDocumentMeta'
import { ROUTE_META_BY_PATH } from '@/utils/pageMeta'

import { SortMenu } from '@/components/SortMenu'
import { MintCard } from '@/components/mint/MintCard'
import { MintComparePicker } from '@/components/MintComparePicker'
import { useMintHoverPrefetch } from '@/hooks/useMintHoverPrefetch'
import { PROBE_LOCATION } from '@/constants/probeLocation'
import { latencyColor, headlineLatencyMs, reliabilityColor, uptimeColor, uptime30dShown, formatUptime30d, displayName as mintDisplayName, groupMintsByPubkey, sameOperatorUrls, computeDuplicateMintNames, mintStatusLabel } from '@/utils/mintFormatting'
import { mintStatus } from '@/utils/mintStatus'
import { parseCompareParam, buildCompareParam, resolveComparedMints } from '@/utils/compareUrlParam'
import { listReliabilityScore } from '@/utils/reliabilitySort'
import { compareMintsForSort, DEFAULT_SORT_DIRS } from '@/utils/mintSort'
import { isNotRecommendedMint, partitionNotRecommended } from '@/utils/notRecommended'
import { trackedCount, onlineCount as countOnline, hiddenByDefaultCount, poolForStatus } from '@/utils/mintCounts'
import { collapseOnline, showingNoteText, mobileCollapseApplies, showLessApplies, MOBILE_COLLAPSED_ONLINE, MOBILE_COLLAPSE_QUERY, MOBILE_EXPANDED_KEY, scrollPageTopAfterCollapse } from '@/utils/mobileCollapse'
import { useMediaQuery } from '@/hooks/useIsMobile'
import { TRACKED_NUT_KEYS } from '@/constants/nuts'
import { hasRequiredNuts } from '@/utils/nutFilters'
import { parseMethodParam, mintMatchesMethod, methodOptions, methodDisplayText } from '@/utils/methodFilter'
import { parseSoftwareParam, buildSoftwareParam, mintMatchesSoftware, softwareGroups, SOFTWARE_UNKNOWN } from '@/utils/softwareFilter'
import { OUTDATED_PARAM, parseOutdatedParam, buildOutdatedParam, mintMatchesOutdated, hasUnknownVersion, unknownKeptNote } from '@/utils/outdatedFilter'
import { UNIT_FILTER_OPTIONS, parseUnitParam, buildUnitParam, mintMatchesUnits, countUnitHidden, unitHiddenNote, type UnitFilterValue } from '@/utils/unitFilter'
import { InfoTooltip } from '@/components/InfoTooltip'
import { SubmitMintModal, type QueuedBanner } from './dashboard/SubmitMintModal'
import { getHostname } from './dashboard/hostname'
import './Dashboard.css'

/** Payment methods left out of the Method filter (M2, 2026-11-22; epoch and hashrate since the review of 2026-11-27, M-A). */
// Historical trend charts pull in Recharts (~380 kB chunk) — lazy-load so
// that chunk only loads when a user actually opens Compare, not on every
// Dashboard visit. Matches the Stats/MintDetail lazy-loading pattern in App.tsx.
const ComparisonModal = lazy(() => import('@/components/ComparisonModal').then(m => ({ default: m.ComparisonModal })))

// ── SVG Icons ──────────────────────────────────────────────────

const IcGrid = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
    <rect x="2" y="2" width="5.5" height="5.5" rx="1.2" stroke="currentColor" strokeWidth="1.1"/>
    <rect x="8.5" y="2" width="5.5" height="5.5" rx="1.2" stroke="currentColor" strokeWidth="1.1"/>
    <rect x="2" y="8.5" width="5.5" height="5.5" rx="1.2" stroke="currentColor" strokeWidth="1.1"/>
    <rect x="8.5" y="8.5" width="5.5" height="5.5" rx="1.2" stroke="currentColor" strokeWidth="1.1"/>
  </svg>
)
const IcSearch = () => (
  <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
    <circle cx="5.8" cy="5.8" r="4.3" stroke="currentColor" strokeWidth="1.3"/>
    <line x1="9.2" y1="9.2" x2="12.5" y2="12.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
  </svg>
)
const IcPlus = () => (
  <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
    <line x1="6" y1="1.5" x2="6" y2="10.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
    <line x1="1.5" y1="6" x2="10.5" y2="6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
  </svg>
)
const IcClearFilters = () => (
  <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden="true">
    <path d="M1.2 2.3h7.2L6.05 6.2v3.4L4.4 11V6.2L1.2 2.3Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round"/>
    <line x1="8.15" y1="2.15" x2="11.75" y2="5.75" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round"/>
    <line x1="11.75" y1="2.15" x2="8.15" y2="5.75" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round"/>
  </svg>
)
const IcFilter = () => (
  <svg width="13" height="13" viewBox="0 0 13 13" fill="none">
    <line x1="1.5" y1="3" x2="11.5" y2="3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
    <line x1="3" y1="6.5" x2="10" y2="6.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
    <line x1="4.5" y1="10" x2="8.5" y2="10" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
  </svg>
)
const IcClose = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
    <line x1="2" y1="2" x2="10" y2="10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
    <line x1="10" y1="2" x2="2" y2="10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
  </svg>
)
// The sort options of the select, in reading order (Reliability Score is the default).
const SORT_LABELS = [['reliability', 'Reliability'], ['reviewCount', 'Most reviewed'], ['rating', 'Rating'], ['latency', 'Latency'], ['name', 'Name']] as const
const IcList = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
    <line x1="5" y1="4" x2="14" y2="4" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round"/>
    <line x1="5" y1="8" x2="14" y2="8" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round"/>
    <line x1="5" y1="12" x2="14" y2="12" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round"/>
    <circle cx="2.5" cy="4" r="1" fill="currentColor"/>
    <circle cx="2.5" cy="8" r="1" fill="currentColor"/>
    <circle cx="2.5" cy="12" r="1" fill="currentColor"/>
  </svg>
)

// ── Helpers ────────────────────────────────────────────────────

function formatTimeAgo(date: Date | null): string {
  if (!date) return '—'
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000)
  if (seconds < 10) return 'just now'
  if (seconds < 60) return `${seconds}s ago`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  return `${hours}h ago`
}



// Wallet-only/auth/method NUTs are deliberately not filterable here — a mint
// never advertises the wallet-only ones, and this should stay in step with
// the same tracked list the Reliability Score/grid/adoption bars use.
const NUT_FILTER_KEYS = TRACKED_NUT_KEYS

interface FilterState {
  status: 'all' | 'online' | 'offline'
  minReliabilityScore: number
  requiredNuts: string[]
  hideTestMints: boolean
  units: UnitFilterValue[]
  /** Payment method (?method=bolt12, utils/methodFilter.ts): offered on deposit or withdrawal, any unit. null = any. */
  method: string | null
  /** Software groups (?software=nutshell,cdk,other,unknown, utils/softwareFilter.ts), OR. [] = any. */
  software: string[]
  /** Hide mints the shared version rule labels "outdated" (?outdated=hide, utils/outdatedFilter.ts). Unknown versions stay. */
  hideOutdated: boolean
}
// New default Dashboard view: online-only, test mints hidden,
// sorted by Reliability Score desc. The Name-sort freeze from earlier passes is
// deliberately lifted for this — see the "Reliability Score default" note.
// hideTestMints defaults to false: a fresh Dashboard SHOWS test
// mints (they still carry a "Test mint" badge). An earlier pass defaulted this
// ON — that is deliberately lifted here. ?testmints=hide is emitted only when
// the user turns the checkbox on; the default never emits a param.
const DEFAULT_FILTERS: FilterState = { status: 'online', minReliabilityScore: 0, requiredNuts: [], hideTestMints: false, units: [], method: null, software: [], hideOutdated: false }

const EMPTY_FAMILIES: ReadonlySet<string> = new Set()

function applyFilters(
  mints: KnownMint[],
  filters: FilterState,
  opts: { showDegraded?: boolean; searching?: boolean; softwareFamilies?: ReadonlySet<string> } = {},
): KnownMint[] {
  return mints.filter(mint => {
    // A name/url search reaches every mint — test mints and the online-only
    // default are both bypassed so a searched-for mint is always findable.
    if (!opts.searching) {
      if (filters.hideTestMints && isNotRecommendedMint(mint)) return false
      // "Show" (showDegraded) reveals every mint the default view hides:
      // 24h+ offline, archived and the <24h-offline ones.
      if (filters.status === 'online' && mint.online !== true && !opts.showDegraded) return false
    }
    if (filters.status === 'offline' && mint.online !== false) return false
    if (listReliabilityScore(mint) < filters.minReliabilityScore) return false
    if (!mintMatchesUnits(mint, filters.units)) return false
    if (!mintMatchesMethod(mint, filters.method)) return false
    if (!mintMatchesSoftware(mint, filters.software, opts.softwareFamilies ?? EMPTY_FAMILIES)) return false
    if (!mintMatchesOutdated(mint, filters.hideOutdated)) return false
    if (filters.requiredNuts.length > 0) {
      const nuts = mint.nutsLimits as Record<string, unknown> | null
      if (!nuts) return false
      if (!hasRequiredNuts(nuts, filters.requiredNuts)) return false
    }
    return true
  })
}

function countActiveFilters(f: FilterState): number {
  return [
    // 'all' widens the view (no status filter) so it isn't "active"; only an
    // explicit Offline filter counts.
    f.status === 'offline' ? 1 : 0,
    f.minReliabilityScore > 0 ? 1 : 0,
    f.requiredNuts.length > 0 ? 1 : 0,
    f.hideTestMints !== DEFAULT_FILTERS.hideTestMints ? 1 : 0,
    f.units.length > 0 ? 1 : 0,
    f.method !== null ? 1 : 0,
    f.software.length > 0 ? 1 : 0,
    f.hideOutdated ? 1 : 0,
  ].reduce((a, b) => a + b, 0)
}

// ── URL persistence (search/sort/filters) ────────────────────────
// Committed Dashboard state (not the in-progress filter-panel draft) is
// encoded into the URL query string so it survives refresh and is
// navigable via browser back/forward. Keys are omitted when at their
// default value, keeping the URL clean (e.g. "/" for the default view).

type SortByValue = 'name' | 'latency' | 'rating' | 'reliability' | 'reviewCount'
const SORT_KEYS: readonly SortByValue[] = ['name', 'latency', 'rating', 'reliability', 'reviewCount']

function parseFilterParams(params: URLSearchParams): {
  search: string
  sortBy: SortByValue
  sortDir: 'asc' | 'desc'
  filters: FilterState
  compareUrls: string[]
} {
  const sortByRaw = params.get('sort')
  const sortBy: SortByValue = (SORT_KEYS as readonly string[]).includes(sortByRaw ?? '') ? (sortByRaw as SortByValue) : 'reliability'
  const dirRaw = params.get('dir')
  const sortDir: 'asc' | 'desc' = dirRaw === 'asc' || dirRaw === 'desc' ? dirRaw : DEFAULT_SORT_DIRS[sortBy]
  const statusRaw = params.get('status')
  const status: FilterState['status'] = statusRaw === 'all' || statusRaw === 'offline' ? statusRaw : 'online'
  const reliabilityRaw = params.get('reliability')
  const reliabilityParsed = reliabilityRaw !== null ? Number(reliabilityRaw) : 0
  const minReliabilityScore = Number.isFinite(reliabilityParsed) ? Math.min(100, Math.max(0, reliabilityParsed)) : 0
  const nutsRaw = params.get('nuts')
  const requiredNuts = nutsRaw ? nutsRaw.split(',').filter(n => NUT_FILTER_KEYS.includes(n)) : []
  // Stats' NUT-coverage rows link here as ?nut=NN (zero-padded, e.g. ?nut=09).
  // Fold that single NUT into requiredNuts so the existing filter/chip/clear
  // machinery handles it. Invalid/unknown values are simply dropped — never
  // an empty grid. Once the user changes anything, buildFilterParams re-emits
  // it in the canonical ?nuts= form.
  const nutRaw = params.get('nut')
  if (nutRaw !== null) {
    const key = String(parseInt(nutRaw, 10))
    if (NUT_FILTER_KEYS.includes(key) && !requiredNuts.includes(key)) requiredNuts.push(key)
  }
  const hideTestMints = params.get('testmints') === 'hide'
  const units = parseUnitParam(params.get('unit'))
  const method = parseMethodParam(params.get('method'))
  const software = parseSoftwareParam(params.get('software'))
  const hideOutdated = parseOutdatedParam(params.get(OUTDATED_PARAM))
  const compareUrls = parseCompareParam(params.get('compare'))
  return {
    search: params.get('q') ?? '',
    sortBy,
    sortDir,
    filters: { status, minReliabilityScore, requiredNuts, hideTestMints, units, method, software, hideOutdated },
    compareUrls,
  }
}

function buildFilterParams(search: string, sortBy: SortByValue, sortDir: 'asc' | 'desc', filters: FilterState, compareUrls: string[]): URLSearchParams {
  const params = new URLSearchParams()
  if (search) params.set('q', search)
  if (sortBy !== 'reliability') params.set('sort', sortBy)
  if (sortDir !== DEFAULT_SORT_DIRS[sortBy]) params.set('dir', sortDir)
  if (filters.status !== 'online') params.set('status', filters.status)
  if (filters.minReliabilityScore > 0) params.set('reliability', String(filters.minReliabilityScore))
  if (filters.requiredNuts.length > 0) params.set('nuts', filters.requiredNuts.join(','))
  if (filters.hideTestMints) params.set('testmints', 'hide')
  const unitParam = buildUnitParam(filters.units)
  if (unitParam) params.set('unit', unitParam)
  if (filters.method) params.set('method', filters.method)
  const softwareParam = buildSoftwareParam(filters.software)
  if (softwareParam) params.set('software', softwareParam)
  const outdatedParam = buildOutdatedParam(filters.hideOutdated)
  if (outdatedParam) params.set(OUTDATED_PARAM, outdatedParam)
  if (compareUrls.length > 0) params.set('compare', buildCompareParam(compareUrls))
  return params
}

// ── Skeleton Card ─────────────────────────────────────────────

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

// Muted suffix on the "Showing X of Y" line: how many mints the active Unit filter hides because
// their units are unknown / not SAT, USD or EUR. Counts only mints the other filters let through and
// that match the same text search as the grid, so it never contradicts "Showing X".
function UnitHiddenNote({ excluded, selected, search }: { excluded: KnownMint[]; selected: UnitFilterValue[]; search: string }) {
  const note = useMemo(() => {
    if (selected.length === 0) return null
    const q = search.toLowerCase()
    const pool = q
      ? excluded.filter(m => getHostname(m.url).toLowerCase().includes(q) || (m.name ?? getHostname(m.url)).toLowerCase().includes(q))
      : excluded
    return unitHiddenNote(countUnitHidden(pool, selected))
  }, [excluded, selected, search])
  return note ? <span className="grid-unit-hidden-note" data-testid="unit-hidden-note"> · {note}</span> : null
}

// Shown instead of the grid / table when the search (and filters) leave no mint, so the visitor always has a next step.
function NoMintsMatch({
  search,
  filtersActive,
  onClearSearch,
  onResetFilters,
  onAddMint,
}: {
  search: string
  filtersActive: boolean
  onClearSearch?: (() => void) | undefined
  onResetFilters?: (() => void) | undefined
  onAddMint?: (() => void) | undefined
}) {
  const q = search.trim()
  return (
    <div className="no-mints-match" role="status" data-testid="no-mints-match">
      <p className="no-mints-match-title">
        {q ? <>No mints match <span className="no-mints-match-q">“{q}”</span></> : 'No mints match these filters'}
      </p>
      {q && filtersActive && <p className="no-mints-match-sub">Filters are on too, so some mints may be hidden by them.</p>}
      <div className="no-mints-match-actions">
        {q && onClearSearch && <button type="button" className="no-mints-match-btn" onClick={onClearSearch}>Clear search</button>}
        {filtersActive && onResetFilters && <button type="button" className="no-mints-match-btn" onClick={onResetFilters}>Reset filters</button>}
        {onAddMint && (
          <button type="button" className="no-mints-match-link" onClick={onAddMint}>Know a mint we don’t list? Add mint</button>
        )}
      </div>
    </div>
  )
}

function ShowAllButton({ total, onClick }: { total: number; onClick: () => void }) {
  return (
    <button type="button" className="show-all-mints-btn" data-testid="show-all-mints" onClick={onClick}>
      Show all {total}
    </button>
  )
}

/** End of an expanded phone list: collapses back to the first MOBILE_COLLAPSED_ONLINE online mints. */
function ShowLessButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="show-all-mints-btn" data-testid="show-less-mints" onClick={onClick}>
      Show less
    </button>
  )
}

interface EmptyStateProps {
  /** Phone default view: cap the online mints at this many (mobileCollapse.ts); null = show all. */
  collapseOnlineTo?: number | null
  onShowAll?: (() => void) | undefined
  /** Expanded phone default view only (showLessApplies); undefined on tablet/desktop and with a search/filter. */
  onShowLess?: (() => void) | undefined
  filtersActive?: boolean
  onClearSearch?: (() => void) | undefined
  onResetFilters?: (() => void) | undefined
  onAddMint?: (() => void) | undefined
}

function MintListView({
  mints,
  search,
  sortBy,
  sortDir,
  totalAll,
  unitExcluded = EMPTY_MINTS,
  unitSelected = EMPTY_UNITS,
  duplicateDisplayNames = EMPTY_DUPLICATE_NAMES,
  filtersActive = false,
  onClearSearch,
  onResetFilters,
  onAddMint,
  collapseOnlineTo = null,
  onShowAll,
  onShowLess,
}: {
  mints: KnownMint[]
  search: string
  sortBy: 'name' | 'latency' | 'rating' | 'reliability' | 'reviewCount'
  sortDir: 'asc' | 'desc'
  totalAll?: number
  unitExcluded?: KnownMint[]
  unitSelected?: UnitFilterValue[]
  duplicateDisplayNames?: ReadonlySet<string> | undefined
} & EmptyStateProps) {
  const navigate = useNavigate()
  const { onMintPointerEnter, onMintPointerLeave } = useMintHoverPrefetch()
  // The hourly readouts name the hour relative to this moment (as on the card; no Date.now in render).
  const [mountedAt] = useState(() => Date.now())
  const sortedFiltered = useMemo(() => {
    const q = search.toLowerCase()
    const filtered = mints.filter(mint => {
      if (!q) return true
      const name = (mint.name ?? getHostname(mint.url)).toLowerCase()
      return getHostname(mint.url).toLowerCase().includes(q) || name.includes(q)
    })
    // Test mints always follow every other mint, whatever the sort mode or direction.
    return partitionNotRecommended([...filtered].sort((a, b) => compareMintsForSort(a, b, sortBy, sortDir, m => mintDisplayName(m, duplicateDisplayNames))))
  }, [mints, search, sortBy, sortDir, duplicateDisplayNames])

  if (sortedFiltered.length === 0 && (search.trim() !== '' || filtersActive)) {
    return <NoMintsMatch search={search} filtersActive={filtersActive} onClearSearch={onClearSearch} onResetFilters={onResetFilters} onAddMint={onAddMint} />
  }

  const { shown, onlineTotal, collapsed } = collapseOnline(sortedFiltered, collapseOnlineTo)

  // 2026-11-19 redesign (phase 3): desktop only (phones show the cards); the same facts as a card, one row per mint.
  return (
    <>
      <div className="mint-list-table-wrap">
        <table className="mint-list-table">
          <thead>
            <tr>
              <th>Mint</th>
              <th>Last 24 h</th>
              <th className="num">Latency</th>
              <th className="num">Uptime 24 h</th>
              <th className="num">Reviews</th>
              <th>Software</th>
              <th className="num">Reliability</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(mint => {
              const isOnline = mint.online === true
              const isArchived = !isOnline && mint.archived === true
              // Same status rule and word as the card and the wallet API: degraded reads "Degraded".
              const statusLabel = mintStatusLabel(mintStatus(mint))
              const displayName = mintDisplayName(mint, duplicateDisplayNames)
              const score = mint.reliabilityScore ?? null
              // The same facts as the card (owner 2026-11-26): the last 24 hours, one bar per hour, and Uptime 24 h.
              const uptime24h = uptime30dShown(mint.uptimePct24hExact, mint.uptimePct24h)
              return (
                <tr key={mint.url} className="mint-list-row" onClick={e => { if (!(e.target as Element).closest('a')) navigate(`/mint/${encodeURIComponent(mint.url)}`) }} onPointerEnter={() => onMintPointerEnter(mint.url)} onPointerLeave={onMintPointerLeave}>
                  <td className="mint-list-td-name">
                    <MintFavicon url={mint.url} name={mint.name} iconUrl={mint.iconUrl ?? null} size={28} radius={7} />
                    <div style={{ minWidth: 0 }}>
                      <div className="mint-list-name" title={displayName}>
                        <span className="mint-list-dot" aria-hidden="true" style={{ background: isOnline ? 'var(--accent)' : isArchived ? 'var(--text3)' : 'var(--red)' }} />
                        <Link className="mint-list-link" to={`/mint/${encodeURIComponent(mint.url)}`}>{displayName}</Link>
                      </div>
                      <span className="sr-only mint-list-status">{statusLabel}</span>
                      {displayName !== getHostname(mint.url) && <div className="mint-list-url" title={getHostname(mint.url)}>{getHostname(mint.url)}</div>}
                    </div>
                  </td>
                  <td className="mint-list-bars">{mint.uptimeHourly24 ? <UptimeBars days={mint.uptimeHourly24} unit="hour" toneOf={mintHourTone} readouts={uptimeHourReadouts(mint.uptimeHourly24, mountedAt)} /> : '—'}</td>
                  <td className="num" style={{ color: isOnline ? latencyColor(headlineLatencyMs(mint)) : 'var(--text3)' }}>
                    {isOnline && headlineLatencyMs(mint) != null ? <>{headlineLatencyMs(mint)}<span className="mint-list-unit">ms</span></> : '—'}
                  </td>
                  <td className="num" data-testid="list-uptime-24h" style={{ color: uptimeColor(uptime24h) }}>
                    {uptime24h != null ? <>{formatUptime30d(uptime24h)}<span className="mint-list-unit">%</span></> : '—'}
                  </td>
                  <td className="num rating-col">
                    {(mint.reviewCount ?? 0) > 0 && mint.reviewAvgRating != null ? (
                      <span aria-label={`${mint.reviewAvgRating.toFixed(1)} out of 5, ${mint.reviewCount} ${mint.reviewCount === 1 ? 'review' : 'reviews'}`}>
                        <span aria-hidden="true" style={{ color: 'var(--amber)' }}>★</span> {mint.reviewAvgRating.toFixed(1)}<span className="mint-list-unit"> ({mint.reviewCount})</span>
                      </span>
                    ) : <span className="mint-list-none">None yet</span>}
                  </td>
                  <td className="mint-list-software">{mint.version ? mint.version.replace('/', ' ') : '—'}</td>
                  <td className="num reliability-col">
                    <span className="mint-list-score" style={{ color: score != null ? (isOnline ? reliabilityColor(score) : 'var(--text3)') : 'var(--text3)' }}>{score != null ? score : '—'}</span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {collapsed && onShowAll && <ShowAllButton total={onlineTotal} onClick={onShowAll} />}
      {!collapsed && onShowLess && onlineTotal > MOBILE_COLLAPSED_ONLINE && <ShowLessButton onClick={onShowLess} />}
      <div className="grid-foot-line">
        <div className="grid-showing-note" style={{ fontSize: 13, color: 'var(--text3)', textAlign: 'center', fontFamily: 'var(--font-mono)' }}>
          {showingNoteText(shown, totalAll || sortedFiltered.length, { collapsed, onlineTotal })}
          <UnitHiddenNote excluded={unitExcluded} selected={unitSelected} search={search} />
        </div>
        <CsvDownload mints={sortedFiltered} />
      </div>
    </>
  )
}

// "Download CSV" (2026-12-14, owner-approved): every mint the current filters and search show, not only the cards on
// screen (a collapsed phone list included). Built in the browser from the list already loaded (utils/mintsCsv.ts).
function CsvDownload({ mints }: { mints: readonly KnownMint[] }) {
  if (mints.length === 0) return null
  return (
    <>
      <span className="grid-csv-sep" aria-hidden="true">·</span>
      <button type="button" className="grid-csv-btn" onClick={() => downloadMintsCsv(mints)}>
        <Download size={14} aria-hidden="true" />
        Download CSV
      </button>
    </>
  )
}

const EMPTY_PUBKEY_GROUPS: Map<string, string[]> = new Map()
const EMPTY_MINTS: KnownMint[] = []
const EMPTY_UNITS: UnitFilterValue[] = []
const EMPTY_DUPLICATE_NAMES: ReadonlySet<string> = new Set()

function MintGrid({
  mints,
  search,
  sortBy,
  sortDir,
  onCompare,
  totalAll,
  unitExcluded = EMPTY_MINTS,
  unitSelected = EMPTY_UNITS,
  pubkeyGroups = EMPTY_PUBKEY_GROUPS,
  duplicateDisplayNames = EMPTY_DUPLICATE_NAMES,
  filtersActive = false,
  onClearSearch,
  onResetFilters,
  onAddMint,
  collapseOnlineTo = null,
  onShowAll,
  onShowLess,
}: {
  mints: KnownMint[]
  search: string
  sortBy: 'name' | 'latency' | 'rating' | 'reliability' | 'reviewCount'
  sortDir: 'asc' | 'desc'
  onCompare?: (url: string) => void
  totalAll?: number
  unitExcluded?: KnownMint[]
  unitSelected?: UnitFilterValue[]
  pubkeyGroups?: Map<string, string[]>
  duplicateDisplayNames?: ReadonlySet<string> | undefined
} & EmptyStateProps) {
  const sortedFiltered = useMemo(() => {
    const q = search.toLowerCase()
    const filtered = mints.filter(mint => {
      if (!q) return true
      const name = (mint.name ?? getHostname(mint.url)).toLowerCase()
      return getHostname(mint.url).toLowerCase().includes(q) || name.includes(q)
    })

    // Test mints always follow every other mint, whatever the sort mode or direction.
    return partitionNotRecommended([...filtered].sort((a, b) => compareMintsForSort(a, b, sortBy, sortDir, m => mintDisplayName(m, duplicateDisplayNames))))
  }, [mints, search, sortBy, sortDir, duplicateDisplayNames])

  if (sortedFiltered.length === 0 && (search.trim() !== '' || filtersActive)) {
    return <NoMintsMatch search={search} filtersActive={filtersActive} onClearSearch={onClearSearch} onResetFilters={onResetFilters} onAddMint={onAddMint} />
  }

  const { shown, onlineTotal, collapsed } = collapseOnline(sortedFiltered, collapseOnlineTo)

  return (
    <>
      <div className="mint-grid">
        {shown.map(mint => (
          <MintCard
            key={mint.url}
            mint={mint}
            {...(onCompare ? { onCompare } : {})}
            sameOperatorUrls={sameOperatorUrls(mint, pubkeyGroups)}
            duplicateDisplayNames={duplicateDisplayNames}
          />
        ))}
      </div>
      {collapsed && onShowAll && <ShowAllButton total={onlineTotal} onClick={onShowAll} />}
      {!collapsed && onShowLess && onlineTotal > MOBILE_COLLAPSED_ONLINE && <ShowLessButton onClick={onShowLess} />}
      <div className="grid-foot-line">
        <div className="grid-showing-note" style={{ fontSize: 13, color: 'var(--text3)', textAlign: 'center', fontFamily: 'var(--font-mono)' }}>
          {showingNoteText(shown, totalAll || sortedFiltered.length, { collapsed, onlineTotal })}
          <UnitHiddenNote excluded={unitExcluded} selected={unitSelected} search={search} />
        </div>
        <CsvDownload mints={sortedFiltered} />
      </div>
    </>
  )
}

// ── Dashboard ──────────────────────────────────────────────────

export default function Dashboard() {
  // Search/sort/filters are persisted in the URL query string (not plain
  // useState) so they survive a refresh and are navigable via browser
  // back/forward — see parseFilterParams/buildFilterParams above.
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const { search, sortBy, sortDir, filters: activeFilters, compareUrls } = useMemo(
    () => parseFilterParams(searchParams),
    [searchParams]
  )

  function commitFilters(
    next: { search?: string; sortBy?: SortByValue; sortDir?: 'asc' | 'desc'; filters?: FilterState; compareUrls?: string[] },
    opts?: { replace?: boolean }
  ) {
    const merged = {
      search: next.search ?? search,
      sortBy: next.sortBy ?? sortBy,
      sortDir: next.sortDir ?? sortDir,
      filters: next.filters ?? activeFilters,
      compareUrls: next.compareUrls ?? compareUrls,
    }
    setSearchParams(buildFilterParams(merged.search, merged.sortBy, merged.sortDir, merged.filters, merged.compareUrls), opts)
  }

  const [viewMode, setViewMode] = useState<'cards' | 'list'>(() => {
    // Blocked site data makes localStorage throw (or be null): fall back to the default view, never crash the page.
    try {
      return localStorage.getItem('mintRadar_viewMode') === 'list' ? 'list' : 'cards'
    } catch {
      return 'cards'
    }
  })
  // Phones (<=768px) always show the cards: the list view is a desktop table (2026-11-19 redesign); the stored choice stays.
  const isNarrow = useMediaQuery('(max-width: 768px)')
  const shownView: 'cards' | 'list' = isNarrow ? 'cards' : viewMode

  // Filter panel draft state — only committed to the URL (activeFilters) via
  // "Apply filter". Re-synced from activeFilters whenever the panel opens
  // (see the "Filters" button below) so it can't go stale after a
  // browser back/forward navigation changed activeFilters while closed.
  const [showFilters, setShowFilters] = useState(false)
  const [pendingFilters, setPendingFilters] = useState<FilterState>(DEFAULT_FILTERS)

  // Comparison state — the confirmed selection (compareUrls) is persisted in
  // the URL via commitFilters/buildFilterParams so a Compare result can be
  // shared by link; compareBaseUrl/showComparePicker are transient
  // in-progress picker UI state only, not persisted.
  const [compareBaseUrl, setCompareBaseUrl] = useState<string | null>(null)
  const [showComparePicker, setShowComparePicker] = useState(false)

  function openComparePicker(url: string) {
    setCompareBaseUrl(url)
    setShowComparePicker(true)
  }

  // Uses the functional setSearchParams form (patches whatever `compare` is
  // present in the URL *at call time*) rather than commitFilters' full
  // rebuild — this is also called from the mintradar:escape effect below,
  // whose handler closure can otherwise go stale relative to other filter
  // state (search/sort/etc.) between effect re-subscriptions.
  const closeComparisonModal = useCallback(() => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev)
      next.delete('compare')
      return next
    }, { replace: true })
  }, [setSearchParams])

  const [, setTick] = useState(0)
  const [showDegraded, setShowDegraded] = useState(false)
  const [showSubmit, setShowSubmit] = useState(false)
  const submitBtnRef = useRef<HTMLButtonElement>(null)
  // Persistent post-submit banner — survives the submit modal closing.
  // `watchUrls` are the newly-added URL(s) the banner waits to see appear in
  // /api/mints/known before auto-dismissing (single-submit only; a bulk
  // banner with nothing newly added has no URL to watch for and stays until
  // manually dismissed). `attempts` bounds the re-invalidate retries below —
  // never an unbounded/unthrottled poll.
  const [queuedBanner, setQueuedBanner] = useState<QueuedBanner | null>(null)
  const [searchFocused, setSearchFocused] = useState(false)
  const searchInputRef = useRef<HTMLInputElement>(null)

  const { data: knownMintsData, isLoading: knownLoading, isError: knownIsError, refetch: refetchKnown } = useKnownMints()
  // Only when there is nothing to show: a failed background refresh keeps the data already loaded.
  const knownError = knownIsError && knownMintsData === undefined


  const queryClient = useQueryClient()
  // Our own probe's network gaps of the last 24 h (2026-12-10): a banner under the status line.
  const probeGapNotice = probeGapText(useProbeGaps())
  // Client-side NIP-87 discovery POSTs newly-announced mint URLs to
  // /api/mints/discover, where the backend validates + probes them before they
  // enter the `mints` table. We deliberately do NOT merge raw, unvalidated Nostr
  // announcements into the grid or the counts — the single source of truth for
  // "how many mints we track" is /api/mints/known, which is exactly what
  // /api/stats counts too (both are an unfiltered `SELECT ... FROM mints`).
  useNostrDiscovery()

  // Grouped once over every known mint (not just the currently filtered/shown
  // set) so a "Same operator" badge still reflects the full network, not just
  // whichever mints happen to be visible after the active filters.
  const pubkeyGroups = useMemo(() => groupMintsByPubkey(knownMintsData ?? []), [knownMintsData])

  // Same reasoning as pubkeyGroups above — computed over the full known-mints
  // list so displayName()'s parent-domain suffix guard only fires for a real
  // sibling-name collision (e.g. two "aleafnd.org" mints), not for a mint
  // whose own name merely happens to be a domain suffix of its own hostname
  // with no actual collision (e.g. name="cashu.chat").
  const duplicateDisplayNames = useMemo(() => computeDuplicateMintNames(knownMintsData ?? []), [knownMintsData])

  // The full set of mints we track — every row of the mints table, archived
  // included: same number as "All Known", Stats "Mints Tracked" and
  // /api/stats `totalMints` (see utils/mintCounts.ts).
  const trackedMints = useMemo(() => knownMintsData ?? [], [knownMintsData])
  const knownTotal = trackedCount(trackedMints)

  // An explicit "Offline" or "All" status must surface degraded (offline 24h+) and
  // archived mints even when the default hidden-mints toggle is off — otherwise
  // Offline would AND against the hidden set and return nothing, and All would
  // not mean all.
  const allMints = useMemo(
    () => poolForStatus(trackedMints, activeFilters.status, showDegraded) as KnownMint[],
    [trackedMints, activeFilters.status, showDegraded],
  )
  const hiddenCount = hiddenByDefaultCount(trackedMints, activeFilters.status)

  // Software groups come from ALL tracked mints (not the status pool), so an option does not appear or vanish when Status changes.
  // M2: no "Unknown" option in the Software filter (it was cut off on phones); kept while it is selected so it can be cleared.
  const softwareChoices = useMemo(() => {
    const g = softwareGroups(trackedMints, pendingFilters.software)
    return { ...g, options: g.options.filter(o => o.key !== SOFTWARE_UNKNOWN || pendingFilters.software.includes(SOFTWARE_UNKNOWN)) }
  }, [trackedMints, pendingFilters.software])
  const softwareFamilies = useMemo(() => softwareGroups(trackedMints).families, [trackedMints])

  const filteredMints = useMemo(() => {
    return applyFilters(allMints, activeFilters, {
      showDegraded,
      searching: search.trim().length > 0,
      softwareFamilies,
    })
  }, [allMints, activeFilters, showDegraded, search, softwareFamilies])
  // Mints that pass every filter except Unit (only needed for the footer note while a unit is selected).
  const unitExcluded = useMemo(() => {
    if (activeFilters.units.length === 0) return EMPTY_MINTS
    const rest = applyFilters(allMints, { ...activeFilters, units: [] }, { showDegraded, searching: search.trim().length > 0, softwareFamilies })
    return rest.filter(m => !mintMatchesUnits(m, activeFilters.units))
  }, [allMints, activeFilters, showDegraded, search, softwareFamilies])
  const activeFilterCount = countActiveFilters(activeFilters)
  // Method filter options: what the tracked mints offer right now (a switched-off NUT-04/05 side does not count), plus the selected one.
  // M2 (UI/UX report 2026-11-22): PayPal, Venmo (and since 2026-11-27 epoch and hashrate) are not offered in the Method filter (they cut the row on phones);
  // a ?method= already set to one of them stays listed so it can be cleared.
  const methodChoices = useMemo(() => methodOptions(allMints, pendingFilters.method), [allMints, pendingFilters.method])
  // Phone default view: first MOBILE_COLLAPSED_ONLINE online mints + "Show all N" (mobileCollapse.ts).
  const isPhone = useMediaQuery(MOBILE_COLLAPSE_QUERY)
  const [mobileExpanded, setMobileExpanded] = useState(() => {
    try { return sessionStorage.getItem(MOBILE_EXPANDED_KEY) === '1' } catch { return false }
  })
  const collapseOnlineTo = mobileCollapseApplies({ isPhone, expanded: mobileExpanded, search, activeFilterCount, status: activeFilters.status }) ? MOBILE_COLLAPSED_ONLINE : null
  function showAllMints(): void {
    setMobileExpanded(true)
    try { sessionStorage.setItem(MOBILE_EXPANDED_KEY, '1') } catch { /* private mode: expanded for this view only */ }
  }
  const showLess = showLessApplies({ isPhone, expanded: mobileExpanded, search, activeFilterCount, status: activeFilters.status })
  // "Show less" sits at the end of a long list; after the collapse the page is much shorter and the visitor would
  // land near the footer, so the effect below goes back to the very top of the page and focuses the Dashboard heading
  // (scrollPageTopAfterCollapse in mobileCollapse.ts).
  const collapseScrollPending = useRef(false)
  function showFewerMints(): void {
    try { sessionStorage.removeItem(MOBILE_EXPANDED_KEY) } catch { /* private mode: nothing stored */ }
    collapseScrollPending.current = true
    setMobileExpanded(false)
  }
  useEffect(() => {
    if (!collapseScrollPending.current || collapseOnlineTo === null) return
    collapseScrollPending.current = false
    scrollPageTopAfterCollapse(window, headingRef.current)
  }, [collapseOnlineTo])
  const closeSubmit = useCallback(() => setShowSubmit(false), [])
  function openSubmit(): void {
    setShowSubmit(true)
  }
  // "Add a mint" from a page that is not the Dashboard (the bad-naddr page, MintNaddr.tsx) arrives with
  // state { openAddMint: true }: open the modal once and drop the state so Back / a refresh does not reopen it.
  const location = useLocation()
  const openAddMintRequested = (location.state as { openAddMint?: boolean } | null)?.openAddMint === true
  // Opened during render (React's "adjust state on a prop change" pattern), keyed by the history entry so it runs once;
  // the effect only rewrites the history entry.
  const [handledAddMintKey, setHandledAddMintKey] = useState<string | null>(null)
  if (openAddMintRequested && handledAddMintKey !== location.key) {
    setHandledAddMintKey(location.key)
    openSubmit()
  }
  useEffect(() => {
    if (!openAddMintRequested) return
    navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null })
  }, [openAddMintRequested, navigate, location.pathname, location.search])
  function clearSearch(): void {
    commitFilters({ search: '' }, { replace: true })
    searchInputRef.current?.focus({ preventScroll: true })
  }
  function resetFilters(): void {
    setPendingFilters(DEFAULT_FILTERS)
    commitFilters({ filters: DEFAULT_FILTERS })
  }
  function resetToDefaults(): void {
    setPendingFilters(DEFAULT_FILTERS)
    setSearchParams(new URLSearchParams())
  }
  const atDefaultView = searchParams.toString() === ''

  // Live count for the filter panel's "Show N of M" button: the same pure
  // applyFilters/pool chain as filteredMints above, but over the *draft*
  // (pendingFilters). Only computed while the panel is open.
  // draftUnknownKept: of those mints, how many have a version the rule cannot compare (the "Hide outdated software"
  // note, shown only while that checkbox is on).
  const { draftCount, draftUnknownKept } = useMemo(() => {
    if (!showFilters) return { draftCount: 0, draftUnknownKept: 0 }
    const pool = poolForStatus(trackedMints, pendingFilters.status, showDegraded) as KnownMint[]
    const shown = applyFilters(pool, pendingFilters, { showDegraded, searching: search.trim().length > 0, softwareFamilies })
    return { draftCount: shown.length, draftUnknownKept: pendingFilters.hideOutdated ? shown.filter(hasUnknownVersion).length : 0 }
  }, [showFilters, trackedMints, pendingFilters, showDegraded, search, softwareFamilies])

  const onlineCount = countOnline(trackedMints)

  // Resolved against the full known-mints set (not the filtered/degraded-hidden
  // allMints) so a shared compare link still works for an offline/degraded
  // mint that's simply hidden from the grid right now. An untracked/invalid
  // URL in the ?compare= param is silently skipped, never crashes the modal.
  const comparedMints = useMemo(
    () => resolveComparedMints(compareUrls, knownMintsData ?? []),
    [knownMintsData, compareUrls]
  )

  const lastCheckTime = useMemo(() => {
    if (!knownMintsData) return null
    let latest: Date | null = null
    for (const mint of knownMintsData) {
      if (mint.lastCheckedAt) {
        const t = new Date(mint.lastCheckedAt)
        if (!latest || t > latest) latest = t
      }
    }
    return latest
  }, [knownMintsData])

  useEffect(() => {
    const interval = setInterval(() => setTick(t => t + 1), 30_000)
    return () => clearInterval(interval)
  }, [])


  useEffect(() => {
    const handler = (e: Event) => {
      if ((e as CustomEvent).type === 'mintradar:escape') {
        setShowFilters(false)
        setShowComparePicker(false)
        closeComparisonModal()
        setShowSubmit(false)
      }
    }
    window.addEventListener('mintradar:escape', handler)
    return () => window.removeEventListener('mintradar:escape', handler)
  }, [closeComparisonModal])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== '/') return
      const tag = (e.target as HTMLElement).tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement).isContentEditable) return
      e.preventDefault()
      searchInputRef.current?.focus()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])


  // Derived, not set-in-effect: true once every watched URL from the last
  // submit is visible in /api/mints/known, so the banner (rendered below via
  // `visibleQueuedBanner`) disappears on its own without an effect calling
  // setState synchronously off current render state.
  const queuedBannerResolved = queuedBanner !== null && queuedBanner.watchUrls.length > 0 &&
    queuedBanner.watchUrls.every(u => (knownMintsData ?? []).some(m => m.url === u))
  const visibleQueuedBanner = queuedBanner && !queuedBannerResolved ? queuedBanner : null

  // While unresolved, re-invalidates the query at the backend's own
  // known-mints cache cadence (60s, KNOWN_MINTS_CACHE_TTL) instead of adding
  // a separate polling interval — bounded to 3 attempts (3 min) so a mint
  // that never becomes visible doesn't retry forever.
  useEffect(() => {
    if (!queuedBanner || queuedBanner.watchUrls.length === 0) return
    if (queuedBannerResolved) return
    if (queuedBanner.attempts >= 3) return
    const t = setTimeout(() => {
      setQueuedBanner(b => b ? { ...b, attempts: b.attempts + 1 } : b)
      void queryClient.invalidateQueries({ queryKey: ['mints-known'] })
    }, 60_000)
    return () => clearTimeout(t)
  }, [queuedBanner, queuedBannerResolved, queryClient])

  function handleViewMode(mode: 'cards' | 'list') {
    setViewMode(mode)
    try { localStorage.setItem('mintRadar_viewMode', mode) } catch { /* blocked or full storage: the choice lasts for this page view */ }
  }

  function handleSortClick(s: typeof sortBy) {
    if (s === sortBy) {
      commitFilters({ sortDir: sortDir === 'asc' ? 'desc' : 'asc' })
    } else {
      commitFilters({ sortBy: s, sortDir: DEFAULT_SORT_DIRS[s] })
    }
  }


  // useModalFocus hands focus back to whatever had it when the dialog opened. Browsers that do not focus a
  // button on click (Safari) leave nothing recorded, so fall back to the Submit button that opened the modal.
  const submitWasOpen = useRef(false)
  useEffect(() => {
    if (showSubmit) { submitWasOpen.current = true; return }
    if (!submitWasOpen.current) return
    submitWasOpen.current = false
    if (!document.activeElement || document.activeElement === document.body) submitBtnRef.current?.focus({ preventScroll: true })
  }, [showSubmit])


  useDocumentMeta(ROUTE_META_BY_PATH['/'].title, ROUTE_META_BY_PATH['/'].description)

  return (
    <div className="dashboard">
      <PageHead
        title="Cashu mints"
        description={<>How reliably each Cashu mint runs, so you can decide where to keep your sats.<span className="page-head-desc-line">New to Cashu? <Link to="/learn/cashu-basics">Start with the basics</Link>.</span></>}
        titleRef={headingRef}
        titleTestId="dashboard-heading"
      />

      {/* 2026-11-19 redesign (phase 3): the network state is one sentence in a box framed like the Filters button
          (owner, 2026-11-18), the two start actions sit beside it (stacked under it on phones). */}
      <div className="dash-intro">
        {!search && !knownError && (
          <div className="dash-status">
            <p className="dash-status-btn">
              <span className="dash-status-live" aria-hidden="true" />
              {/* Two lines since 2026-11-22 (owner): the count on its own, then when and from where, smaller and muted. */}
              <span className="dash-status-item">
                <span className="dash-status-main"><b>{knownLoading ? '—' : onlineCount} of {knownLoading ? '—' : knownTotal}</b> mints online</span>
                <span className="dash-status-sub">
                  Last check <span className="dash-status-time">{formatTimeAgo(lastCheckTime)}</span>{' '}
                  <span className="dash-status-note" data-testid="dash-latency-note">from {PROBE_LOCATION}</span>
                </span>
              </span>
            </p>
          </div>
        )}
        <div className="dash-actions" role="group" aria-label="Get started">
          {/* P2 (UI/UX review 2026-12-16): they go to another page, so they are links (open in a new tab, copy the address). */}
          <Link className="dash-action dash-action-primary" to="/tools#pick">
            Find a mint for me
          </Link>
          <Link className="dash-action" to="/tools#token">
            Inspect a token
          </Link>
        </div>
      </div>
      {probeGapNotice && <p className="queued-banner queued-banner-info dash-probe-gap" role="status">{probeGapNotice}</p>}

      {visibleQueuedBanner && (
        <div className={`queued-banner queued-banner-${visibleQueuedBanner.tone}`} role="status">
          <span>{visibleQueuedBanner.message}</span>
          <button
            type="button"
            className="queued-banner-dismiss"
            aria-label="Dismiss"
            onClick={() => setQueuedBanner(null)}
          >
            ×
          </button>
        </div>
      )}

      <div className="dashboard-controls">
        {/* Wrapper is `display: contents` on desktop (transparent to the flex
            row) and a real flex row on mobile, where the Filters button sits
            beside the search input instead of wrapping to its own line. */}
        <div className="controls-search-line">
          <div className="search-wrap">
            <span className="search-icon"><IcSearch /></span>
            <input
              ref={searchInputRef}
              className="search-input"
              type="text"
              placeholder="Search mints by name or URL"
              aria-label="Search mints by name or URL"
              value={search}
              onChange={e => commitFilters({ search: e.target.value }, { replace: true })}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              data-search-input
            />
            {!searchFocused && search === '' && (
              <span className="search-shortcut">/</span>
            )}
          </div>
          <button
            type="button"
            className={`filter-btn${showFilters ? ' active' : ''}`}
            onClick={() => { if (!showFilters) setPendingFilters(activeFilters); setShowFilters(v => !v) }}
          >
            <IcFilter />
            Filters
            {activeFilterCount > 0 && <span className="filter-badge">{activeFilterCount}</span>}
          </button>
        </div>
        {/* One select instead of five chips (2026-11-19 redesign): the controls take one row. Each option sorts in its
            own direction (score, reviews and rating high first, latency low first, name A to Z); there is no direction
            button since the mockup alignment (owner, 2026-11-19). A ?sortDir= in a shared link still applies. */}
        <div className="sort-control">
          {/* Our own list, not the system one (owner, 2026-11-20): SortMenu. */}
          <SortMenu className="sort-select-wrap" value={sortBy} options={SORT_LABELS} onChange={v => handleSortClick(v)} />
        </div>
        <div className="view-toggle">
          <button type="button" className={`view-toggle-btn${viewMode === 'cards' ? ' active' : ''}`} onClick={() => handleViewMode('cards')} title="Card view" aria-label="Card view" aria-pressed={viewMode === 'cards'}>
            <IcGrid />
          </button>
          <button type="button" className={`view-toggle-btn${viewMode === 'list' ? ' active' : ''}`} onClick={() => handleViewMode('list')} title="List view" aria-label="List view" aria-pressed={viewMode === 'list'}>
            <IcList />
          </button>
        </div>
        {/* Only when something differs from the default view (it was a disabled icon button all the time). */}
        {!atDefaultView && (
          <button
            type="button"
            className="reset-filters-btn"
            aria-label="Reset to defaults"
            data-testid="reset-to-defaults"
            onClick={resetToDefaults}
          >
            <IcClearFilters />
          </button>
        )}
        <button type="button" className="submit-btn" ref={submitBtnRef} onClick={openSubmit} aria-label="Add a mint">
          <IcPlus /> <span className="submit-btn-label">Add<span className="submit-btn-more"> a mint</span></span>
        </button>
      </div>

      {showFilters && (
        <div className="filter-panel">
          {/* Active filter tags */}
          {activeFilterCount > 0 && (
            <div className="filter-active-tags">
              {activeFilters.status === 'offline' && (
                <span className="filter-tag">
                  Offline
                  <button type="button" onClick={() => { const f = { ...activeFilters, status: 'online' as const }; commitFilters({ filters: f }); setPendingFilters(f) }}><IcClose /></button>
                </span>
              )}
              {activeFilters.hideTestMints && (
                <span className="filter-tag">
                  <InfoTooltip text={HIDE_TEST_MINTS_TEXT} width={240}>Test mints hidden</InfoTooltip>
                  <button type="button" onClick={() => { const f = { ...activeFilters, hideTestMints: false }; commitFilters({ filters: f }); setPendingFilters(f) }}><IcClose /></button>
                </span>
              )}
              {activeFilters.minReliabilityScore > 0 && (
                <span className="filter-tag">
                  Reliability ≥ {activeFilters.minReliabilityScore}
                  <button type="button" onClick={() => { const f = { ...activeFilters, minReliabilityScore: 0 }; commitFilters({ filters: f }); setPendingFilters(f) }}><IcClose /></button>
                </span>
              )}
              {activeFilters.units.length > 0 && (
                <span className="filter-tag">
                  Unit: {activeFilters.units.map(u => u.toUpperCase()).join(', ')}
                  <button type="button" aria-label="Clear unit filter" onClick={() => { const f = { ...activeFilters, units: [] }; commitFilters({ filters: f }); setPendingFilters(f) }}><IcClose /></button>
                </span>
              )}
              {activeFilters.method !== null && (
                <span className="filter-tag">
                  Method: {methodDisplayText(activeFilters.method)}
                  <button type="button" aria-label="Clear method filter" onClick={() => { const f = { ...activeFilters, method: null }; commitFilters({ filters: f }); setPendingFilters(f) }}><IcClose /></button>
                </span>
              )}
              {activeFilters.software.length > 0 && (
                <span className="filter-tag">
                  Software: {activeFilters.software.map(k => softwareChoices.options.find(o => o.key === k)?.name ?? k).join(', ')}
                  <button type="button" aria-label="Clear software filter" onClick={() => { const f = { ...activeFilters, software: [] }; commitFilters({ filters: f }); setPendingFilters(f) }}><IcClose /></button>
                </span>
              )}
              {activeFilters.hideOutdated && (
                <span className="filter-tag">
                  Outdated software hidden
                  <button type="button" aria-label="Clear outdated software filter" onClick={() => { const f = { ...activeFilters, hideOutdated: false }; commitFilters({ filters: f }); setPendingFilters(f) }}><IcClose /></button>
                </span>
              )}
              {activeFilters.requiredNuts.map(nut => (
                <span key={nut} className="filter-tag">
                  NUT-{nut.padStart(2, '0')}
                  <button type="button" onClick={() => { const f = { ...activeFilters, requiredNuts: activeFilters.requiredNuts.filter(n => n !== nut) }; commitFilters({ filters: f }); setPendingFilters(f) }}><IcClose /></button>
                </span>
              ))}
            </div>
          )}

          {/* Two rows on desktop, one column on phones (F2): .filter-main = the four segmented groups (Status, Unit,
              Method, Software), .filter-footer = Hide outdated software, Hide test mints, Reliability, Reset, Show N of M. The DOM order is
              the phone order. See .filter-bar in Dashboard.css. */}
          <div className="filter-bar">
            <div className="filter-main">
            <div className="filter-field">
              <span className="filter-field-label" id="filter-status-label">Status</span>
              <div className="filter-seg" role="radiogroup" aria-labelledby="filter-status-label">
                {(['all', 'online', 'offline'] as const).map(s => (
                  <label key={s} className={`filter-seg-opt${pendingFilters.status === s ? ' active' : ''}`}>
                    <input type="radio" name="filter-status" checked={pendingFilters.status === s} onChange={() => setPendingFilters(p => ({ ...p, status: s }))} />
                    <span>{s === 'all' ? 'All' : s === 'online' ? 'Online' : 'Offline'}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="filter-field">
              <span className="filter-field-label" id="filter-unit-label">Unit</span>
              <div className="filter-seg" role="group" aria-labelledby="filter-unit-label">
                {UNIT_FILTER_OPTIONS.map(u => {
                  const on = pendingFilters.units.includes(u)
                  return (
                    <button
                      key={u}
                      type="button"
                      className={`filter-seg-opt filter-unit-chip${on ? ' active' : ''}`}
                      aria-pressed={on}
                      data-unit={u}
                      onClick={() => setPendingFilters(p => ({ ...p, units: UNIT_FILTER_OPTIONS.filter(x => x === u ? !on : p.units.includes(x)) }))}
                    >
                      {u.toUpperCase()}
                    </button>
                  )
                })}
              </div>
            </div>

            {methodChoices.length > 0 && (
              <div className="filter-field">
                <span className="filter-field-label" id="filter-method-label">Method</span>
                <div className="filter-seg" role="group" aria-labelledby="filter-method-label">
                  {methodChoices.map(m => {
                    const on = pendingFilters.method === m
                    return (
                      <button
                        key={m}
                        type="button"
                        className={`filter-seg-opt filter-method-chip${on ? ' active' : ''}`}
                        aria-pressed={on}
                        data-method={m}
                        onClick={() => setPendingFilters(p => ({ ...p, method: on ? null : m }))}
                      >
                        {methodDisplayText(m)}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {softwareChoices.options.length > 0 && (
              <div className="filter-field filter-software">
                <span className="filter-field-label" id="filter-software-label">Software</span>
                <div className="filter-seg" role="group" aria-labelledby="filter-software-label">
                  {softwareChoices.options.map(o => {
                    const on = pendingFilters.software.includes(o.key)
                    return (
                      <button
                        key={o.key}
                        type="button"
                        className={`filter-seg-opt filter-software-chip${on ? ' active' : ''}`}
                        aria-pressed={on}
                        data-software={o.key}
                        onClick={() => setPendingFilters(p => ({ ...p, software: softwareChoices.options.map(x => x.key).filter(k => k === o.key ? !on : p.software.includes(k)) }))}
                      >
                        {o.name}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
            </div>

            <div className="filter-footer">
              {/* "Hide outdated software" comes right after Software in the DOM (and on phones): the first control of row 2,
                  so row 1 keeps the four segmented groups. "Hide test mints" follows it directly, then Reliability. */}
              <div className="filter-outdated">
                <label className="filter-outdated-check">
                  <input
                    type="checkbox"
                    checked={pendingFilters.hideOutdated}
                    onChange={e => setPendingFilters(p => ({ ...p, hideOutdated: e.target.checked }))}
                  />
                  Hide outdated software
                </label>
                {pendingFilters.hideOutdated && (
                  <span className="filter-hint" data-testid="filter-outdated-kept" aria-live="polite">{unknownKeptNote(draftUnknownKept)}</span>
                )}
              </div>
              <label className="filter-check">
                <input
                  type="checkbox"
                  checked={pendingFilters.hideTestMints}
                  onChange={e => setPendingFilters(p => ({ ...p, hideTestMints: e.target.checked }))}
                />
                Hide test mints
              </label>
              <div className="filter-rel">
                {/* The two hidden sizers share the grid cell with the text and hold the label at its widest form, so the
                    slider next to it never moves under the finger when the value changes (0 → "Any score" vs "≥ 80"). */}
                <span className="filter-group-label filter-rel-label">
                  <span className="filter-rel-text">{pendingFilters.minReliabilityScore > 0 ? <>Reliability ≥ <strong>{pendingFilters.minReliabilityScore}</strong></> : <>Reliability: <strong>Any score</strong></>}</span>
                  <span className="filter-rel-sizer" aria-hidden="true">Reliability ≥ <b>100</b></span>
                  <span className="filter-rel-sizer" aria-hidden="true">Reliability: <b>Any score</b></span>
                </span>
                <input
                  type="range" min={0} max={100} step={5}
                  value={pendingFilters.minReliabilityScore}
                  onChange={e => setPendingFilters(p => ({ ...p, minReliabilityScore: parseInt(e.target.value) }))}
                  className="filter-slider"
                  aria-label="Minimum Reliability Score"
                />
              </div>
              <div className="filter-actions-row">
                <button type="button" className="filter-reset-btn" onClick={resetFilters}>Reset</button>
                <button
                  type="button"
                  className="filter-apply-btn"
                  aria-label={`Show ${draftCount} of ${knownTotal} mints`}
                  onClick={() => { commitFilters({ filters: pendingFilters }); setShowFilters(false); window.scrollTo({ top: 0, behavior: 'smooth' }) }}
                >
                  Show {draftCount} of {knownTotal}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {!showFilters && activeFilters.requiredNuts.length > 0 && (
        <div className="active-nut-chips">
          {activeFilters.requiredNuts.map(nut => (
            <span key={nut} className="filter-tag">
              NUT-{nut.padStart(2, '0')}
              <button
                type="button"
                aria-label={`Clear NUT-${nut.padStart(2, '0')} filter`}
                onClick={() => {
                  const f = { ...activeFilters, requiredNuts: activeFilters.requiredNuts.filter(n => n !== nut) }
                  commitFilters({ filters: f })
                  setPendingFilters(f)
                }}
              >
                <IcClose />
              </button>
            </span>
          ))}
        </div>
      )}

      {knownError ? (
        <LoadError message={MINT_LIST_ERROR} onRetry={() => void refetchKnown()} />
      ) : knownLoading ? (
        <div className="mint-grid">
          {Array.from({ length: 9 }, (_, i) => <SkeletonCard key={i} />)}
        </div>
      ) : (
        <>
          {shownView === 'list' ? (
            <MintListView
              mints={filteredMints}
              collapseOnlineTo={collapseOnlineTo}
              onShowAll={showAllMints}
              onShowLess={showLess ? showFewerMints : undefined}
              filtersActive={activeFilterCount > 0}
              onClearSearch={clearSearch}
              onResetFilters={resetFilters}
              onAddMint={openSubmit}
              search={search}
              sortBy={sortBy}
              sortDir={sortDir}
              totalAll={knownTotal}
              unitExcluded={unitExcluded}
              unitSelected={activeFilters.units}
              duplicateDisplayNames={duplicateDisplayNames}
            />
          ) : (
            <MintGrid
              mints={filteredMints}
              collapseOnlineTo={collapseOnlineTo}
              onShowAll={showAllMints}
              onShowLess={showLess ? showFewerMints : undefined}
              filtersActive={activeFilterCount > 0}
              onClearSearch={clearSearch}
              onResetFilters={resetFilters}
              onAddMint={openSubmit}
              search={search}
              sortBy={sortBy}
              sortDir={sortDir}
              onCompare={openComparePicker}
              totalAll={knownTotal}
              unitExcluded={unitExcluded}
              unitSelected={activeFilters.units}
              pubkeyGroups={pubkeyGroups}
              duplicateDisplayNames={duplicateDisplayNames}
            />
          )}
          {hiddenCount > 0 && (
            <button
              type="button"
              className="degraded-note"
              onClick={() => setShowDegraded(v => !v)}
              aria-expanded={showDegraded}
            >
              {!showDegraded && <>{hiddenMintsText(hiddenCount, DEGRADED_AFTER_HOURS)}{' '}</>}
              <span className="degraded-note-action">{showDegraded ? 'Hide them' : 'Show them'}</span>
            </button>
          )}
        </>
      )}

      {/* Compare picker */}
      {showComparePicker && compareBaseUrl && (() => {
        const baseMint = allMints.find(m => m.url === compareBaseUrl)
        const candidates = allMints.filter(m => m.url !== compareBaseUrl && m.online === true)
        return (
          <MintComparePicker
            candidates={candidates}
            baseLabel={baseMint ? mintDisplayName(baseMint, duplicateDisplayNames) : compareBaseUrl}
            duplicateDisplayNames={duplicateDisplayNames}
            baseUnits={baseMint?.units}
            onClose={() => setShowComparePicker(false)}
            onConfirm={urls => {
              commitFilters({ compareUrls: [compareBaseUrl, ...urls] })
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

      {showSubmit && (
        <SubmitMintModal knownMintsData={knownMintsData} onClose={closeSubmit} onQueued={setQueuedBanner} />
      )}
    </div>
  )
}

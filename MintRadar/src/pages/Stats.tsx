import { UptimeBars } from '@/components/mint/UptimeBars'
import { MintFavicon } from '@/components/mint/MintFavicon'
import { archivedUrlSet, withoutArchivedMovers } from '@/utils/reliabilityMovers'
import { TRACKING_HISTORY_TEXT } from '@/utils/tooltipTexts'
import { Fragment, useState, useMemo, useEffect, useLayoutEffect, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, Globe } from 'lucide-react'
import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { clickableProps } from '@/utils/clickableProps'
import { softwareFreshness } from '@/utils/softwareFreshness'
import { StatsMintRow } from '@/components/stats/StatsMintRow'
import { statsScoreColor } from '@/utils/statsScoreColor'
import { groupVersionsByLine, LINE_WORDS } from '@/utils/versionLines'
import { FROM_STATS, rememberStatsScroll, keepsScroll, takeStatsScroll } from '@/utils/statsReturn'
import { averageUptime24h, formatUptimePct, mintsWithFailedCheck, mintUptime24h, networkHourFailures, networkHourly24, networkHourReadoutText, networkHoursSummary, networkHoursText, networkHourTone } from '@/utils/networkUptime24h'
import { uptimeHourReadouts } from '@/utils/uptimeBars'
import { IcClose } from '@/components/IcClose'
import { useNetworkYesterday } from '@/hooks/useNetworkYesterday'
import { statDelta, type StatDelta } from '@/utils/statDelta'
import { ReliabilityTrendView, type TrendMetric } from '@/components/stats/ReliabilityTrendChart'
import { useReliabilityTrend } from '@/hooks/useReliabilityTrend'
import { useModalFocus } from '@/hooks/useModalFocus'
import { useSheetSwipe } from '@/hooks/useSheetSwipe'
import { ReliabilityMoversPanel } from '@/components/stats/ReliabilityMoversPanel'
import { WhereMintsRunPanel, type SharedNode } from '@/components/stats/WhereMintsRunPanel'
import { hostLabel, mempoolNodeUrl, nodeSizeText, shortNodeKey, type HostShare, type LnHostPick } from '@/utils/concentration'
import type { StatsConcentration } from '@/utils/concentration'
import { useKnownMints, type KnownMint } from '@/hooks/useKnownMints'
import { trackedCount, onlineCount as countOnline } from '@/utils/mintCounts'
import { TRACKED_NUTS, NUT_META } from '@/constants/nuts'
import { nutOfferBreakdown } from '@/utils/nutFilters'
import { NutDescription, NutSpecLink } from '@/components/NutSpec'
import { reliabilityColor, reliabilityScoreInfo, displayName, computeDuplicateMintNames, mintAgeBadge } from '@/utils/mintFormatting'
import { isNotRecommendedMint } from '@/utils/notRecommended'
import { isEligibleForRecommendation, hasFreshProbe, hasSteadyUptime } from '@/utils/reliabilityScore'
import { formatDate } from '@/utils/formatDate'
import { compareMintVersionNumbers, classifyVersion } from '@/utils/versionRule'
import { trendScoreDomain } from '@/utils/trendTicks'
import { computeGeoDistribution, normalizeGeoLoc, CDN_BUCKET } from '@/utils/geoDistribution'
import { useIsMobile } from '@/hooks/useIsMobile'
import { StatsPageHead } from '@/components/stats/StatsPageHead'
import { MonthlyReportEntry, type LatestReport } from '@/components/stats/MonthlyReportEntry'
import { useMonthlyReportList } from '@/hooks/useMonthlyReports'
import { useDocumentMeta } from '@/hooks/useDocumentMeta'
import { ROUTE_META_BY_PATH } from '@/utils/pageMeta'
import { InfoTooltip } from '@/components/InfoTooltip'
import { LoadError } from '@/components/LoadError'
import {
  NHI_WEIGHTS, advancedAdoptionPercent, nhiScore, nhiSubtitle,
  nhiOnlineRowText, nhiReliabilityRowText, nhiAdvancedRowText, avgUptimeLeftOutText, NHI_REFRESH_TEXT,
} from '@/utils/networkHealthIndex'
import { pluralize } from '@/utils/plural'
import { SCORE_BAND_HIGH, SCORE_BAND_MODERATE } from '@/utils/methodology'
import { keepInView } from '@/utils/keepInView'
import './Stats.css'

const STATS_ERROR = 'Could not load the statistics. Please try again.'

interface StatsData {
  totalMints: number
  onlineMints: number
  offlineMints: number
  avgReliabilityScore: number | null
  avgLatency24h: number | null
  reliabilityDistribution: { low: number; moderate: number; high: number }
  nutAdoption: Array<{ nut: string; count: number; percent: number }>
  /** Newest release per tracked software with its date (S6); absent from an older API. */
  softwareReleases?: Record<string, { version: string; releasedAt: string }>
  top5ByReliabilityScore: Array<{ url: string; name: string | null; reliabilityScore: number }>
  /** Newest frozen monthly report (absent on an older API, null when there is none). */
  latestReport?: LatestReport | null
  /** Online mints with an active keysets v3 keyset, of the online mints with a keysets check (absent on an older API). */
  keysetsV3?: { mints: number; checkedMints: number }
  /** "Mints that can fail together" (2026-12-14); absent from an older API. */
  concentration?: StatsConcentration
}

function uptimeColor(pct: number): string {
  if (pct >= 80) return 'var(--accent)'
  if (pct >= 50) return 'var(--amber)'
  return 'var(--red)'
}


function countryFlag(cc: string): string {
  if (cc.length !== 2) return ''
  const base = 0x1F1E6 - 65
  return String.fromCodePoint(base + cc.toUpperCase().charCodeAt(0), base + cc.toUpperCase().charCodeAt(1))
}

const CITY_SHORT: Record<string, string> = {
  'Frankfurt am Main': 'Frankfurt',
  'Saint Petersburg': 'St. Petersburg',
}

// Named substitutions only (e.g. spelling out a shorter, still-full name for
// a specific city) — no length-based "…" cut. Geographic labels always show
// the full city name; the panel's own CSS (.dist-label-city) allows a single
// wrap instead of truncating.
function shortenCity(city: string): string {
  return CITY_SHORT[city] ?? city
}

// S9 (UI/UX review 2026-12-16): the CDN bucket shows the lucide globe in --text3, not the 🌐 emoji (country flags stay emoji).
const CDN_ICON = <Globe size={16} aria-hidden="true" className="stats-cdn-icon" />

function geoLabel(loc: string): { display: string; flag: ReactNode; color?: string } {
  if (loc === CDN_BUCKET || loc === 'Cloudflare CDN') return { display: CDN_BUCKET, flag: CDN_ICON, color: 'var(--amber)' }
  if (loc === 'Unknown') return { display: 'Geolocation unavailable', flag: '' }
  const commaIdx = loc.lastIndexOf(', ')
  if (commaIdx === -1) return { display: shortenCity(loc), flag: '' }
  const cc = loc.slice(commaIdx + 2)
  const city = loc.slice(0, commaIdx)
  return { display: shortenCity(city), flag: cc.length === 2 ? countryFlag(cc) : '' }
}

interface SoftwareVersionEntry {
  ver: string
  count: number
  fullVersion: string
  /** 'latest' | 'outdated' by the shared version rule, null = no label. */
  badge: 'latest' | 'outdated' | null
  badgeColor: string
  badgeBg: string
  badgeBorder: string
  /** True when the rule could classify this version (recognised software with a readable version and a latest). */
  classifiable: boolean
  /** Release line "0.22" (major.minor), null when the version is not readable (M2, review 2026-12-01). */
  line: string | null
  /** Minor versions behind the newest stable line (classifyVersion), null when not comparable. */
  minorsBehind: number | null
}

// Dialog parts shared by the Stats dialogs (review 2026-12-01, M1/M3): the count as plain text after the title (it was a
// mono box), "Show all" as an outlined copper button (it was mono text), one line of footer. On phones (CSS, 767 px and
// below) every Stats dialog is a bottom sheet like Compare.
// "Show less" once open (2026-12-17): the same button collapses the list again.
function ShowAllButton({ count, expanded, onClick }: { count: number; expanded: boolean; onClick: () => void }) {
  return (
    <button type="button" className="stats-showall" aria-expanded={expanded} onClick={e => {
      e.stopPropagation()
      onClick()
      if (expanded) keepInView(e.currentTarget)
    }}>
      {expanded ? 'Show less' : `Show all ${count} mints`}
    </button>
  )
}

const BY_SCORE = (a: KnownMint, b: KnownMint) => (b.reliabilityScore ?? 0) - (a.reliabilityScore ?? 0)
const SCORE_FOOT = 'Highest score first. Offline mints are not counted.'

function scoreRow(m: KnownMint, duplicateDisplayNames: ReadonlySet<string> | undefined) {
  const score = m.reliabilityScore ?? null
  return <StatsMintRow key={m.url} mint={m} name={displayName(m, duplicateDisplayNames)} value={score !== null ? String(score) : '—'} valueColor={statsScoreColor(score)} />
}

/** Up to 10 rows, then "Show all N mints" (and "Show less" once open). */
function MintRows({ mints, row }: { mints: readonly KnownMint[]; row: (m: KnownMint) => ReactNode }) {
  const [showAll, setShowAll] = useState(false)
  return (
    <>
      {(showAll ? mints : mints.slice(0, 10)).map(row)}
      {mints.length > 10 && <ShowAllButton count={mints.length} expanded={showAll} onClick={() => setShowAll(v => !v)} />}
      {mints.length === 0 && <div className="nut-modal-empty">No mints</div>}
    </>
  )
}

function useEscape(onClose: () => void) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])
}

// Mint-list level of SoftwareModal: the online mints running one version, highest score first.
function VersionMintsView({ sw, ver, mints, onBack, duplicateDisplayNames }: {
  sw: string
  ver: string
  mints: KnownMint[]
  onBack: () => void
  duplicateDisplayNames?: ReadonlySet<string> | undefined
}) {
  const sorted = useMemo(() => [...mints].sort(BY_SCORE), [mints])
  const title = ver ? `${sw} ${ver}` : sw
  return (
    <>
      <div className="nut-modal-header">
        <div className="nut-modal-head-row nut-modal-head-row--plain">
          <button type="button" className="nut-modal-back" onClick={onBack} aria-label={`Back to ${sw} versions`}>‹</button>
          <span className="nut-modal-title">{title}</span>
          <span className="nut-modal-count">{pluralize(mints.length, 'online mint')}</span>
        </div>
      </div>
      <div className="nut-modal-list" role="group" aria-label="Mints">
        <MintRows mints={sorted} row={m => scoreRow(m, duplicateDisplayNames)} />
      </div>
      <div className="nut-modal-foot1">{SCORE_FOOT}</div>
    </>
  )
}

// Version-list level of SoftwareModal (review 2026-12-01, M2): versions under one heading per release line ("0.22 ·
// current line", "0.21 · one behind, full points", "0.20 · outdated"), each version a button with a chevron (it opens the
// version's mints). The bars share one scale (the largest version) and one column, so their lengths compare (the
// badges of different widths made them uneven).
function SoftwareVersionsView({ sw, versions, total, latest, onSelectVersion }: {
  sw: string
  versions: SoftwareVersionEntry[]
  total: number
  latest: string | null
  onSelectVersion: (v: SoftwareVersionEntry) => void
}) {
  const groups = useMemo(() => groupVersionsByLine(versions), [versions])
  const max = Math.max(1, ...versions.map(v => v.count))
  return (
    <>
      <div className="nut-modal-header">
        <div className="nut-modal-head-row nut-modal-head-row--plain">
          <span className="nut-modal-title">{sw}</span>
          <span className="nut-modal-count">{pluralize(total, 'online mint')}, {pluralize(versions.length, 'version')}</span>
        </div>
      </div>
      <div className="nut-modal-list" role="group" aria-label="Versions">
        {groups.map(g => (
          <div key={g.line} className="stats-vgroup" data-tone={g.tone ?? 'none'}>
            <div className="stats-vgroup-head">
              <span className="stats-vgroup-line">{g.line}{g.tone && <> · {LINE_WORDS[g.tone]}</>}</span>
              <span className="stats-vgroup-count">{pluralize(g.count, 'mint')}</span>
            </div>
            {g.versions.map(v => (
              <button key={v.ver} type="button" className="stats-vrow" onClick={() => onSelectVersion(v)} aria-label={`${v.ver || sw}: ${pluralize(v.count, 'mint')}`}>
                <span className="stats-vrow-ver">{v.ver || '—'}</span>
                <span className="stats-meter" aria-hidden="true"><i style={{ width: `${(v.count / max) * 100}%` }} /></span>
                <span className="stats-vrow-count" aria-hidden="true">{v.count}</span>
                <ChevronRight size={16} aria-hidden="true" className="stats-vrow-chev" />
              </button>
            ))}
          </div>
        ))}
        {versions.length === 0 && <div className="nut-modal-empty">No versions</div>}
      </div>
      <div className="nut-modal-foot1">
        {latest ? `Outdated means two or more minor versions behind ${latest}. ` : ''}Open a version to see its mints.
      </div>
    </>
  )
}

// Two-level drill-down modal: version list → mint list, sharing one overlay
// and one close button. Close (✕ / overlay click / Escape) always tears down
// the whole modal regardless of the level; only the mint-list level's "‹"
// steps back up, and it never closes the modal.
function SoftwareModal({ sw, versions, total, latest, allMints, onClose, duplicateDisplayNames }: {
  sw: string
  versions: SoftwareVersionEntry[]
  total: number
  latest: string | null
  allMints: KnownMint[]
  onClose: () => void
  duplicateDisplayNames?: ReadonlySet<string> | undefined
}) {
  const [drilled, setDrilled] = useState<SoftwareVersionEntry | null>(null)
  const dialogRef = useModalFocus()
  const swipe = useSheetSwipe(onClose)
  useEscape(onClose)

  const drilledMints = useMemo(
    // Online mints only: the Software in use card and the version list count online mints.
    () => drilled ? allMints.filter(m => m.online === true && m.version === drilled.fullVersion) : [],
    [drilled, allMints]
  )

  return (
    <div className="nut-modal-overlay" onClick={onClose}>
      <div className="nut-modal" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={drilled ? `${sw} ${drilled.ver}` : `${sw} versions`} ref={dialogRef} {...swipe}>
        <button type="button" className="nut-modal-close" onClick={onClose} aria-label="Close"><IcClose /></button>
        {drilled ? (
          <VersionMintsView
            key={drilled.fullVersion}
            sw={sw}
            ver={drilled.ver}
            mints={drilledMints}
            onBack={() => setDrilled(null)}
            duplicateDisplayNames={duplicateDisplayNames}
          />
        ) : (
          <SoftwareVersionsView sw={sw} versions={versions} total={total} latest={latest} onSelectVersion={setDrilled} />
        )}
      </div>
    </div>
  )
}

// A list of mints in one dialog: a city or the CDN bucket (highest score first), or the mints with a failed check in
// the last 24 h (N1, lowest uptime first, the row ends with the 24 h uptime).
/** The host of a mint URL for the second line under a name another row shares; the raw text when it does not parse. */
function hostnameOf(url: string): string {
  try { return new URL(url).hostname } catch { return url }
}

function MintListModal({ label, flag, heading, countText, note, mints, row, foot, onClose }: {
  label: string
  flag?: ReactNode
  heading: string
  countText: string
  note?: ReactNode
  mints: KnownMint[]
  row: (m: KnownMint) => ReactNode
  foot: string
  onClose: () => void
}) {
  const dialogRef = useModalFocus()
  const swipe = useSheetSwipe(onClose)
  useEscape(onClose)
  return (
    <div className="nut-modal-overlay" onClick={onClose}>
      {/* Wider than the other dialogs (owner, 2026-12-17): the row ends with a version or a percentage, not a two-digit score. */}
      <div className="nut-modal nut-modal--list" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={label} ref={dialogRef} {...swipe}>
        <button type="button" className="nut-modal-close" onClick={onClose} aria-label="Close"><IcClose /></button>
        <div className="nut-modal-header">
          <div className="nut-modal-head-row nut-modal-head-row--plain">
            {flag && <span className="nut-modal-flag" aria-hidden="true">{flag}</span>}
            <span className="nut-modal-title">{heading}</span>
            <span className="nut-modal-count">{countText}</span>
          </div>
        </div>
        {note && <div className="nut-modal-note">{note}</div>}
        <div className="nut-modal-list" role="group" aria-label="Mints">
          <MintRows mints={mints} row={row} />
        </div>
        <div className="nut-modal-foot1">{foot}</div>
      </div>
    </div>
  )
}

function CityMintsModal({ loc, mints, onClose, duplicateDisplayNames }: {
  loc: string
  mints: KnownMint[]
  onClose: () => void
  duplicateDisplayNames?: ReadonlySet<string> | undefined
}) {
  const sorted = useMemo(() => [...mints].sort(BY_SCORE), [mints])
  const { display, flag } = geoLabel(loc)
  return (
    <MintListModal
      label={display}
      flag={flag || undefined}
      heading={display}
      countText={pluralize(mints.length, 'online mint')}
      note={display === CDN_BUCKET ? 'CDN / anycast addresses are not a city' : undefined}
      mints={sorted}
      row={m => scoreRow(m, duplicateDisplayNames)}
      foot={SCORE_FOOT}
      onClose={onClose}
    />
  )
}

// Mints supporting one NUT, opened from the NUT coverage panel. The count is in the header ("48 of 49 online mints"),
// the footer is one line.
function NutMintsModal({ nut, mints, lacking, noData, onlineTotal, onClose, duplicateDisplayNames }: {
  nut: string
  /** Online mints that offer the NUT. */
  mints: KnownMint[]
  /** Online mints that have NUT data and do not offer this NUT. */
  lacking: KnownMint[]
  /** Online mints with no NUT data stored yet (in neither list). */
  noData: number
  /** All online mints (the denominator of "N of M"). */
  onlineTotal: number
  onClose: () => void
  duplicateDisplayNames?: ReadonlySet<string> | undefined
}) {
  const [lackingOpen, setLackingOpen] = useState(false)
  const dialogRef = useModalFocus()
  const swipe = useSheetSwipe(onClose)
  useEscape(onClose)

  const sorted = useMemo(() => [...mints].sort(BY_SCORE), [mints])
  const sortedLacking = useMemo(() => [...lacking].sort(BY_SCORE), [lacking])
  const meta = NUT_META[nut]
  const row = (m: KnownMint) => scoreRow(m, duplicateDisplayNames)

  return (
    <div className="nut-modal-overlay" onClick={onClose}>
      <div className="nut-modal" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={`${nut}${meta ? ` · ${meta.short}` : ''}`} ref={dialogRef} {...swipe}>
        <button type="button" className="nut-modal-close" onClick={onClose} aria-label="Close"><IcClose /></button>
        <div className="nut-modal-header nut-modal-header--full">
          <div className="nut-modal-head-row">
            <span className="nut-modal-title">{nut}{meta ? `: ${meta.short}` : ''}</span>
            <span className="nut-modal-count" data-testid="nut-modal-count">{mints.length} of {onlineTotal} online mints</span>
          </div>
          <NutDescription nut={nut} />
          <NutSpecLink nut={nut} />
        </div>
        <div className="nut-modal-list" role="group" aria-label="Mints">
          <MintRows mints={sorted} row={row} />
          {lackingOpen && sortedLacking.length > 0 && (
            <div id="nut-modal-lacking" role="group" aria-label="Online mints without this NUT" className="nut-modal-lacking">
              <div className="nut-modal-lacking-head">Online mints without this NUT</div>
              <MintRows mints={sortedLacking} row={row} />
            </div>
          )}
        </div>
        {/* UI/UX review 2026-12-16 (B2): the toggle sits under the scrolling list, not as its last row, so it is never
            cut in half at the list's bottom edge. One disclosure look (S5): label left, chevron right. */}
        {sortedLacking.length > 0 && (
          <button
            type="button"
            className="nut-modal-lacking-toggle disclosure-row"
            aria-expanded={lackingOpen}
            aria-controls="nut-modal-lacking"
            onClick={() => setLackingOpen(o => !o)}
          >
            <span>Online mints without this NUT ({sortedLacking.length})</span>
            <ChevronDown size={16} aria-hidden="true" className="disclosure-chev" />
          </button>
        )}
        <div className="nut-modal-foot1">{SCORE_FOOT}</div>
        {noData > 0 && <div className="nut-modal-note">{noData} online mint{noData !== 1 ? 's have' : ' has'} no NUT data yet.</div>}
      </div>
    </div>
  )
}

function MoreLocationsModal({ locations, onClose, onSelectLocation }: {
  locations: { loc: string; count: number; pct: number }[]
  onClose: () => void
  onSelectLocation: (loc: string) => void
}) {
  const dialogRef = useModalFocus()
  const swipe = useSheetSwipe(onClose)
  useEscape(onClose)
  const total = locations.reduce((sum, l) => sum + l.count, 0)

  return (
    <div className="nut-modal-overlay" onClick={onClose}>
      <div className="nut-modal" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Other locations" ref={dialogRef} {...swipe}>
        <button type="button" className="nut-modal-close" onClick={onClose} aria-label="Close"><IcClose /></button>
        <div className="nut-modal-header">
          <div className="nut-modal-head-row nut-modal-head-row--plain">
            <span className="nut-modal-title">Other locations</span>
            <span className="nut-modal-count">{pluralize(locations.length, 'location')}</span>
          </div>
        </div>
        <div className="nut-modal-list" role="group" aria-label="Locations">
          {/* Buttons (B3): they were click-only rows the keyboard could not reach. */}
          {locations.map(({ loc, count }) => {
            const { display, flag } = geoLabel(loc)
            return (
              <button key={loc} type="button" className="stats-vrow stats-locrow" onClick={() => onSelectLocation(loc)}>
                <span className="stats-vrow-ver">{flag ? <>{flag} {display}</> : display}</span>
                <span className="stats-vrow-count">{count}</span>
                <ChevronRight size={16} aria-hidden="true" className="stats-vrow-chev" />
              </button>
            )
          })}
          {locations.length === 0 && <div className="nut-modal-empty">No locations</div>}
        </div>
        <div className="nut-modal-foot1">{pluralize(total, 'mint')} across {pluralize(locations.length, 'location')}</div>
      </div>
    </div>
  )
}

interface NetworkHealthComponent { label: string; value: number; weight: number; tooltip: string }

// Single source of truth for rendering one Network Health Index breakdown row
// — used identically by NetworkHealthModal (mobile, in a floating overlay)
// and the inline desktop breakdown in Stats() below, so the two can never
// silently drift apart. `compact` shrinks spacing/type for the narrower
// desktop panel (span-1 grid column) without changing the modal's sizing.
function NetworkHealthComponentRow({ component: c }: { component: NetworkHealthComponent }) {
  const points = Math.round(c.value * c.weight / 100)
  const color = reliabilityColor(c.value)
  // 2026-11-19 redesign (phase 5): label and weight, "<points> of <weight>" in the band colour, a thin bar.
  return (
    <div className="nhi-row">
      <div className="nhi-row-top">
        <span className="nhi-row-label">
          <span className="nhi-row-name">{c.label}</span>
          <span className="nhi-row-weight">{c.weight}%</span>
          <InfoTooltip iconSize={11} width={220} about={c.label} text={c.tooltip} />
        </span>
        {/* "29/30 pts" (S-A, review 2026-11-27): "29 of 30" next to "47 mints online" read as a count of mints. */}
        <span className="nhi-row-pts" style={{ color }}>{points}<span className="nhi-row-of">/{c.weight} pts</span></span>
      </div>
      <div className="nhi-row-meter" role="img" aria-label={`${c.label}: ${Math.round(c.value)}%`}>
        <i style={{ width: `${Math.min(100, Math.max(0, c.value))}%`, background: color }} />
      </div>
    </div>
  )
}

function semverCmp(a: string, b: string): number {
  return compareMintVersionNumbers(b, a)
}

/** S1: the change since yesterday under a figure. The line is always there (empty without data), so nothing moves when it fills. */
function StatDeltaLine({ d, testId }: { d: StatDelta | null; testId: string }) {
  return <span className={`stat-delta${d ? ` stat-delta--${d.tone}` : ''}`} data-testid={testId}>{d ? d.text : '\u00a0'}</span>
}

export default function Stats() {
  const navigate = useNavigate()
  const [cityModal, setCityModal] = useState<string | null>(null)
  const [showMoreLocations, setShowMoreLocations] = useState(false)
  const [softwareModal, setSoftwareModal] = useState<string | null>(null)
  const [nutModal, setNutModal] = useState<string | null>(null)
  const [reliableTab, setReliableTab] = useState<'reliable' | 'reliability'>('reliability')
  const [trendMetric, setTrendMetric] = useState<TrendMetric>('score')
  const [moversPeriod, setMoversPeriod] = useState<'7d' | '30d'>('7d')
  const [trendDays, setTrendDays] = useState<30 | 90>(30)
  // Same 768px breakpoint as the rest of the app's mobile/desktop split (see
  // useIsMobile.ts). Desktop shows the breakdown inline in the panel itself
  // (no reason to click through to a modal that would show the exact same
  // rows again); mobile keeps today's compact panel + tap-to-open modal.
  const isMobile = useIsMobile()

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['stats'],
    queryFn: async (): Promise<StatsData> => {
      const res = await fetch('/api/stats')
      if (!res.ok) throw new Error('Failed to fetch stats')
      return res.json() as Promise<StatsData>
    },
    staleTime: 2 * 60 * 1000,
    refetchInterval: 2 * 60 * 1000,
  })

  // dataUpdatedAt: when the list (and its hourly bars, aligned to that hour) was fetched; the network bars' hour labels.
  const { data: knownMintsData, dataUpdatedAt: knownFetchedAt } = useKnownMints()
  // Month lines in the score chart (monthly reports): the archive list, fetched once; a failed fetch just draws no lines.
  const { data: reportList } = useMonthlyReportList({ quiet: true })
  const reportMonths = useMemo(() => new Set((reportList ?? []).map(r => r.month)), [reportList])

  // Computed once over the full known-mints list — see Dashboard.tsx's own
  // duplicateDisplayNames for the full rationale (parent-domain suffix guard
  // should only collapse a title when a real sibling-name collision exists).
  const duplicateDisplayNames = useMemo(() => computeDuplicateMintNames(knownMintsData ?? []), [knownMintsData])

  // B4/N1 (review 2026-12-01): one decimal rounded down (it was Math.round of whole percentages: 100 % while mints had
  // failed checks), the mints with a failed check in 24 h and the network's 24 hourly bars, all over one population
  // (utils/networkUptime24h.ts).
  const avgUptime24h = useMemo(() => averageUptime24h(knownMintsData ?? []), [knownMintsData])
  const failedCheckMints = useMemo(() => mintsWithFailedCheck(knownMintsData ?? []), [knownMintsData])
  // S1 (report 2026-12-20): the change since the end of yesterday under four of the figures; nothing until a day is stored.
  const { data: yesterday } = useNetworkYesterday()
  const yday = yesterday && yesterday.day ? yesterday : null
  const onlineNow = knownMintsData ? countOnline(knownMintsData) : null
  const deltaOnline = yday && onlineNow !== null ? statDelta(onlineNow, yday.online, 'up') : null
  const deltaUptime = yday ? statDelta(avgUptime24h, yday.avgUptime24h, 'up', ' pts', 1) : null
  const deltaLatency = yday ? statDelta(data?.avgLatency24h, yday.latencyMs, 'down', ' ms') : null
  const deltaFailed = yday && knownMintsData ? statDelta(failedCheckMints.length, yday.failedCheck, 'down') : null
  const networkHours = useMemo(() => networkHourly24(knownMintsData ?? []), [knownMintsData])
  const networkFailures = useMemo(() => networkHourFailures(knownMintsData ?? []), [knownMintsData])
  // Review 2026-12-15 F1: the colour of an hour = how many mints failed in it; the readout names them.
  const networkHourBars = useMemo(() => {
    const base = uptimeHourReadouts(networkHours, knownFetchedAt)
    return {
      tones: networkHours.map((_, i) => networkHourTone(networkFailures[i]?.length ?? null)),
      readouts: base.map((r, i) => ({ date: r.date, text: networkHourReadoutText(networkHours[i] ?? null, networkFailures[i]?.map(m => displayName(m, duplicateDisplayNames)) ?? null) })),
    }
  }, [networkHours, networkFailures, knownFetchedAt, duplicateDisplayNames])
  const [failedModal, setFailedModal] = useState(false)
  const [nutAll, setNutAll] = useState(false)
  const [outdatedModal, setOutdatedModal] = useState(false)

  // Back to top 5 (was briefly top 4, matching row-1 siblings before those
  // siblings got their own height fixes — see the row-1 height
  // investigation) — top 5 now lands close to Network Health Index's 319px.
  //
  // Ranks by uptimePct7d, not uptimePct24h — on a 24h window most
  // of the network sits at 100% uptime, so the ranking barely differentiated
  // mints that have been reliable for a while from ones that just got lucky
  // on the last few probe cycles. This is unrelated to isEligibleForRecommendation()
  // (the 14-day mint-age gate on Reliability Score top-5, see "Recommendation-surface
  // minimum age gate") — that's about the mint's age, this is about the length
  // of the uptime measurement window, and top5ByUptime deliberately still has
  // no age gate (see that section for why).
  const top5ByUptime = useMemo(() => {
    if (!knownMintsData) return []
    return [...knownMintsData]
      // Test/dev mints are excluded from this "best of" list (same as the
      // Best Mint wizard and the backend's top5ByReliabilityScore); the Reliability tab
      // just below has its own, separate isTestMint()/age-gate filtering.
      // Online AND probed recently (hasFreshProbe, methodology 6): "online" alone is only the newest stored probe,
      // however old, so a mint whose probes stopped landing would keep its place here.
      .filter(m => m.online === true && hasFreshProbe(m.lastCheckedAt) && m.uptimePct7d != null && !isNotRecommendedMint(m))
      // A month without long downtime (methodology 7): a week-long outage that ended 8 days ago is 100 % on this 7-day
      // window, so both lists of this panel ask for hasSteadyUptime.
      .filter(m => hasSteadyUptime(m.uptimePct30dExact)) // unrounded: 94.5 % must not pass as 95 %
      .sort((a, b) => (b.uptimePct7d ?? 0) - (a.uptimePct7d ?? 0))
      .slice(0, 5)
  }, [knownMintsData])

  const top5ByReliability = useMemo(() => {
    if (!knownMintsData) return []
    return [...knownMintsData]
      .filter(m => m.online === true && hasFreshProbe(m.lastCheckedAt) && m.reliabilityScore != null)
      // Known dev/test-only mints are excluded from this recommendation list —
      // this mirror previously had NO test-mint exclusion at all, unlike the
      // backend's top5ByReliabilityScore and this page's own top5ByUptime just above
      // (2026-09-19 audit run-3 finding).
      .filter(m => !isNotRecommendedMint(m))
      // Minimum observation window before a mint can be recommended — additive
      // to NEW_MINT_RELIABILITY_CAP (which only discounts score, not eligibility).
      // Same gate as the backend's top5ByReliabilityScore (isEligibleForRecommendation).
      .filter(m => isEligibleForRecommendation(m.discoveredAt))
      // And at least MIN_RECOMMENDATION_UPTIME_30D_PCT uptime in 30 days (methodology 7), as in /api/stats.
      .filter(m => hasSteadyUptime(m.uptimePct30dExact)) // unrounded: 94.5 % must not pass as 95 %
      .sort((a, b) => (b.reliabilityScore ?? 0) - (a.reliabilityScore ?? 0))
      .slice(0, 5)
  }, [knownMintsData])

  // Desktop: topN=20 (not the util's own default of 8) — rendered as two
  // columns of up to 10 rows each (see .stats-geo-cols below), so the panel's
  // height stays the same as the old single-column topN=10 list while
  // showing twice as many locations. In practice this covers every distinct
  // location the network currently has, so "View others" (gated on
  // geoDist.moreCount > 0) drops out on its own instead of needing a
  // separate "does it fit" check. computeGeoDistribution's own default
  // stays 8 for other callers/tests — only this page's usage needs this.
  //
  // Same cut on every width (24 places; "View others" lists the rest). The CDN / anycast bucket is not a place:
  // it is the last cell of the two balanced columns, next to the odd city.
  const geoTopN = 24
  const geoDist = useMemo(() => computeGeoDistribution(knownMintsData ?? [], geoTopN), [knownMintsData])
  const geoCdn = geoDist.top.find(e => e.loc === CDN_BUCKET) ?? null
  const geoCities = geoDist.top.filter(e => e.loc !== CDN_BUCKET)
  // Review 2026-11-28 (S3): one sentence over the list; the CDN row stays in it (owner), with its bar.
  // ST5 (2026-12-16): the cities of "Where the mints run" (the panel cuts them to 5 on phones, "Show all N cities").
  const geoCitiesAll = useMemo(() => geoCities.map(({ loc, count }) => ({ loc, count, ...geoLabel(loc) })), [geoCities])
  // ST5: hosting providers and shared Lightning nodes open the same mint list as a city (the chips are gone).
  const [hostModal, setHostModal] = useState<HostShare | null>(null)
  const [lnHostModal, setLnHostModal] = useState<LnHostPick | null>(null)
  const [nodeModal, setNodeModal] = useState<SharedNode | null>(null)
  const mintsOf = (list: ReadonlyArray<{ url: string }> | undefined) => {
    const byUrl = new Map((knownMintsData ?? []).map(m => [m.url, m]))
    return (list ?? []).flatMap(x => { const m = byUrl.get(x.url); return m ? [m] : [] }).sort(BY_SCORE)
  }

  const cityMints = useMemo(() => {
    if (!cityModal || !knownMintsData) return []
    // Online mints only: the Geographic distribution card (computeGeoDistribution) counts online mints.
    return knownMintsData.filter(m => m.online === true && normalizeGeoLoc(m.serverLocation) === cityModal)
  }, [cityModal, knownMintsData])

  const nutModalBreakdown = useMemo(() => {
    if (!nutModal || !knownMintsData) return null
    // NUT support = the mint's /v1/info declares the NUT and does not mark it
    // `supported: false` (nutOfferBreakdown -> mintOffersNut: the same rule as /api/stats nutAdoption and the
    // Dashboard ?nuts= filter). nutModal is "NUT-09"; the nuts object is keyed by the unpadded number.
    // Online mints only: the NUT coverage card's count (/api/stats nutAdoption) is over online mints.
    return nutOfferBreakdown(knownMintsData, String(parseInt(nutModal.slice(4), 10)))
  }, [nutModal, knownMintsData])

  const { data: trendResponse, isPending: trendPending, isError: trendError, isPlaceholderData: trendPlaceholder, refetch: refetchTrend } = useReliabilityTrend(trendDays)

  const trendData = trendResponse?.trend
  // The summary describes the data on screen, which is the previous period while the other one loads.
  const trendPeriod = trendResponse?.periodDays ?? trendDays
  const trendCoverage = trendResponse && trendResponse.daysOfDataAvailable < trendResponse.periodDays
    ? `Showing ${trendResponse.daysOfDataAvailable} of ${trendResponse.periodDays} days of data (history retention started recently)`
    : null

  const trendSummary = useMemo(() => {
    if (!trendData || trendData.length === 0) return null
    const vals = trendData.map(d => d.avgReliability)
    const current = vals[vals.length - 1] ?? null
    const high90 = Math.max(...vals)
    const low90 = Math.min(...vals)
    return { current, high: high90, low: low90, axisFrom: trendScoreDomain(vals).lo }
  }, [trendData])

  interface ReliabilityMover { url: string; name: string | null; delta: number }
  interface ReliabilityMoversResponse { period: '7d' | '30d'; risers: ReliabilityMover[]; fallers: ReliabilityMover[] }

  const { data: moversData, isPending: moversPending, isFetching: moversFetching } = useQuery({
    queryKey: ['stats-reliability-movers', moversPeriod],
    queryFn: async (): Promise<ReliabilityMoversResponse> => {
      const res = await fetch(`/api/stats/reliability-movers?period=${moversPeriod}`)
      if (!res.ok) throw new Error('reliability-movers fetch failed')
      return res.json() as Promise<ReliabilityMoversResponse>
    },
    staleTime: 60 * 1000,
    // Keep the previous period's rows on screen while the other period loads, so
    // toggling 7d↔30d dims the existing data instead of flashing a skeleton.
    placeholderData: keepPreviousData,
  })
  // isPending is true only with no data at all (first load); once keepPreviousData
  // has something to show it flips false and isFetching carries the refresh state.
  const moversLoading = moversPending
  const archivedUrls = useMemo(() => archivedUrlSet(knownMintsData), [knownMintsData])
  const moversShown = useMemo(() => withoutArchivedMovers(moversData, archivedUrls), [moversData, archivedUrls])
  const moversRefreshing = moversFetching && !moversPending

  const versionDist = useMemo(() => {
    if (!knownMintsData) return []
    const swMap = new Map<string, Map<string, number>>()
    // The one "latest" per reported software name, from the API (each mint carries its family's value).
    const latestBySw = new Map<string, { major: number; minor: number }>()
    for (const m of knownMintsData) {
      if (m.online !== true || !m.version) continue
      const slashIdx = m.version.indexOf('/')
      const sw = slashIdx >= 0 ? m.version.slice(0, slashIdx) : m.version
      const ver = slashIdx >= 0 ? m.version.slice(slashIdx + 1) : ''
      if (!swMap.has(sw)) swMap.set(sw, new Map())
      if (m.softwareLatest && !latestBySw.has(sw)) latestBySw.set(sw, m.softwareLatest)
      const vmap = swMap.get(sw)!
      vmap.set(ver, (vmap.get(ver) ?? 0) + 1)
    }
    return [...swMap.entries()]
      .sort((a, b) => {
        const sumA = [...a[1].values()].reduce((s, n) => s + n, 0)
        const sumB = [...b[1].values()].reduce((s, n) => s + n, 0)
        return sumB - sumA
      })
      .map(([sw, vmap]) => {
        const versions = [...vmap.entries()]
          .sort((a, b) => semverCmp(a[0], b[0]))
          .map(([ver, count]): SoftwareVersionEntry => {
            const latest = latestBySw.get(sw)
            const c = classifyVersion(sw, ver, latest)
            const badge = c.label
            // A line newer than the newest stable one (a pre-release) gets no line word (M2).
            const ahead = c.parsed !== null && latest !== undefined && (c.parsed.major > latest.major || (c.parsed.major === latest.major && c.parsed.minor > latest.minor))
            return {
              ver,
              count,
              fullVersion: ver ? `${sw}/${ver}` : sw,
              badge,
              badgeColor: badge === 'latest' ? 'var(--accent)' : 'var(--amber)',
              badgeBg: badge === 'latest' ? 'var(--green-soft)' : 'var(--amber-soft)',
              badgeBorder: badge === 'latest' ? 'var(--green-soft-strong)' : 'var(--amber-soft-strong)',
              classifiable: c.minorsBehind !== null,
              line: c.parsed ? `${c.parsed.major}.${c.parsed.minor}` : null,
              minorsBehind: ahead ? null : c.minorsBehind,
            }
          })
        const total = versions.reduce((s, v) => s + v.count, 0)
        const lt = latestBySw.get(sw)
        return { sw, total, versions, latest: lt ? `${lt.major}.${lt.minor}` : null }
      })
  }, [knownMintsData])

  const swFreshnessSummary = useMemo(() => {
    // Share of the mints the rule can classify (Nutshell / cdk-mintd with a readable version) that are
    // OUTDATED = two or more minor versions behind the newest stable release of their software.
    let total = 0
    let outdated = 0
    for (const { versions } of versionDist) {
      for (const v of versions) {
        if (!v.classifiable) continue
        total += v.count
        if (v.badge === 'outdated') outdated += v.count
      }
    }
    return { total, pct: total > 0 ? Math.round(outdated / total * 100) : 0 }
  }, [versionDist])
  // ST3: the online mints whose version the rule calls outdated (the same versions the percentage counts), lowest score first.
  const outdatedMints = useMemo(() => {
    const outdated = new Set(versionDist.flatMap(d => d.versions.filter(v => v.badge === 'outdated').map(v => v.fullVersion)))
    return (knownMintsData ?? []).filter(m => m.online === true && m.version && outdated.has(m.version)).sort(BY_SCORE)
  }, [versionDist, knownMintsData])
  // Report 2026-12-20: the outdated dialog groups the mints by software (the bigger group first), the furthest behind first,
  // with the newest line of each software in the group heading and "N behind" on the row.
  const outdatedInfo = useMemo(() => {
    const behind = new Map<string, { sw: string; behind: number | null; latest: string | null; rank: number }>()
    versionDist.forEach((d, rank) => d.versions.forEach(v => { if (v.badge === 'outdated') behind.set(v.fullVersion, { sw: d.sw, behind: v.minorsBehind, latest: d.latest, rank }) }))
    const sorted = [...outdatedMints].sort((a, b) => {
      const x = behind.get(a.version ?? ''); const y = behind.get(b.version ?? '')
      return (x?.rank ?? 0) - (y?.rank ?? 0) || (y?.behind ?? 0) - (x?.behind ?? 0)
    })
    const sizes = new Map<string, number>()
    for (const m of sorted) { const sw = behind.get(m.version ?? '')?.sw ?? ''; sizes.set(sw, (sizes.get(sw) ?? 0) + 1) }
    return { sorted, behind, sizes }
  }, [versionDist, outdatedMints])

  // Cashu Network Health Index: composite 0-100 score across 5 weighted
  // components. All inputs are already fetched by this page (no new backend
  // calls). "Tracking history" (how long MintRadar has known the mints) stands in for churn
  // rate — see the commit message / task writeup for why churn rate itself
  // isn't reliably computable from current data.
  const networkHealth = useMemo(() => {
    if (!data || !knownMintsData || knownMintsData.length === 0) return null

    const active = knownMintsData.filter(m => m.degraded !== true)
    const onlinePct = active.length > 0
      ? active.filter(m => m.online === true).length / active.length * 100
      : 0
    const avgReliability = data.avgReliabilityScore ?? 0

    const swTotal = versionDist.reduce((s, d) => s + d.total, 0)
    const hhi = swTotal > 0 ? versionDist.reduce((s, d) => s + (d.total / swTotal) ** 2, 0) : 1
    const diversity = swTotal > 0 ? (1 - hhi) * 100 : 0

    const advancedAdoption = advancedAdoptionPercent(data.nutAdoption, undefined, knownMintsData)

    const notFresh = knownMintsData.filter(m => mintAgeBadge(m.discoveredAt)?.label !== 'Fresh').length
    const stability = notFresh / knownMintsData.length * 100

    const score = nhiScore({ online: onlinePct, reliability: avgReliability, diversity, advanced: advancedAdoption, stability })

    // Matches NetworkHealthComponentRow's own points formula so the tooltip's
    // numbers can never drift from what the row actually displays.
    const onlinePts = Math.round(onlinePct * NHI_WEIGHTS.online / 100)

    return {
      score,
      components: [
        {
          label: 'Online mints',
          value: onlinePct,
          weight: NHI_WEIGHTS.online,
          tooltip: nhiOnlineRowText(onlinePts),
        },
        { label: 'Average Reliability Score', value: avgReliability, weight: NHI_WEIGHTS.reliability, tooltip: nhiReliabilityRowText() },
        { label: 'Software diversity', value: diversity, weight: NHI_WEIGHTS.diversity, tooltip: 'How evenly mints are spread across different software - heavy reliance on one implementation scores lower.' },
        { label: 'Advanced feature adoption', value: advancedAdoption, weight: NHI_WEIGHTS.advanced, tooltip: nhiAdvancedRowText() },
        { label: 'Tracking history', value: stability, weight: NHI_WEIGHTS.stability, tooltip: TRACKING_HISTORY_TEXT },
      ],
    }
  }, [data, knownMintsData, versionDist])

  useDocumentMeta(ROUTE_META_BY_PATH['/stats'].title, ROUTE_META_BY_PATH['/stats'].description)

  // D1 (review 2026-12-01): back from a mint opened here ("‹ Stats" on Mint Detail), the page returns to where it was
  // left. The board's heights are reserved (Layout shift rule), so the position is right as soon as the board is drawn.
  const location = useLocation()
  const boardReady = data !== undefined
  useLayoutEffect(() => {
    if (!boardReady || !keepsScroll(location.state)) return
    const y = takeStatsScroll()
    if (y !== null) window.scrollTo(0, y)
  }, [boardReady, location.state])

  if (isLoading) return (
    <div className="stats-page">
      <StatsPageHead />
      <div className="stats-loading">Loading…</div>
    </div>
  )

  if (error !== null && error !== undefined || !data) return (
    <div className="stats-page">
      <StatsPageHead />
      <LoadError message={STATS_ERROR} onRetry={() => { void refetch() }} />
    </div>
  )

  const nutAdoptionMap = Object.fromEntries(data.nutAdoption.map(n => [n.nut, n]))
  const nutRowsShown: readonly string[] = isMobile && !nutAll
    ? [...TRACKED_NUTS].sort((a, b) => (nutAdoptionMap[a]?.count ?? 0) - (nutAdoptionMap[b]?.count ?? 0)).slice(0, 6)
    : TRACKED_NUTS


  return (
    <div className="stats-page">
      <StatsPageHead />
      <MonthlyReportEntry report={data.latestReport} />
      {/* Board (grid areas in Stats.css). DOM order = visual reading order at every breakpoint:
          Network health, The network right now, [Top + Software], NUT coverage, Geographic distribution,
          movers, trend. Desktop: 3 rows; tablet: 2 columns; mobile: one column. Extra cards go last. */}
      <div className="stats-board-grid">

        {/* ST1 (owner-approved review 2026-12-16): five bands by the question each answers. DOM order = reading order:
            right now | health; most reliable | score movers; score over time; software | NUT coverage; where the mints run. */}
        {/* Network right now: the headline figures, in one panel next to the Network Health Index.
            Keeps the .stats-metrics / .stat-card / .stat-note class names (specs and the 701-900px
            note rules key off them); the icon wells and the separate "Mints Tracked" tile are gone,
            the tracked count lives in the first tile's note. The "behind latest release" bar moved here
            from Software in Use. */}
        <div className="stats-panel stats-now-panel">
          <div className="stats-panel-head">
            <div>
              <div className="stats-panel-title">The network right now</div>
            </div>
          </div>
          <div className="stats-metrics">
            <div className="stat-card">
              <div className="stat-figure"><span className="stat-value">{knownMintsData ? countOnline(knownMintsData) : data.onlineMints}</span></div>
              <div className="stat-label">mints online</div>
              <span className="stat-note">of {trackedCount(knownMintsData ?? []) || data.totalMints} tracked</span>
              <StatDeltaLine d={deltaOnline} testId="delta-online" />
            </div>
            <div className="stat-card">
              <div className="stat-figure"><span className="stat-value" style={{color: avgUptime24h != null ? uptimeColor(avgUptime24h) : undefined}}>{avgUptime24h != null ? formatUptimePct(avgUptime24h) : '—'}</span></div>
              {/* X7 (review 2026-12-19): which mints count is behind the ⓘ, not a line under the panel title. */}
              <div className="stat-label">average uptime<InfoTooltip iconSize={12} width={240} about="Average uptime" text={avgUptimeLeftOutText()} /></div>
              <span className="stat-note">last 24 h</span>
              <StatDeltaLine d={deltaUptime} testId="delta-uptime" />
            </div>
            <div className="stat-card">
              <div className="stat-figure">
                <span className="stat-value">{data.avgLatency24h != null ? data.avgLatency24h : '—'}</span>
                {data.avgLatency24h != null && <span className="stat-unit">ms</span>}
              </div>
              <div className="stat-label">median latency</div>
              {/* X7: "from Nuremberg" is in the page intro already. */}
              <span className="stat-note">last 24 h</span>
              <StatDeltaLine d={deltaLatency} testId="delta-latency" />
            </div>
            {/* N1 (review 2026-12-01): replaces "14 NUTs tracked of the Cashu spec", a constant. The number opens the list. */}
            {/* P6 (UI/UX review 2026-12-16): the number is a state (amber), not a copper link; "See which mints ›" beside it
                says the tile opens the list, and the whole tile is the button (a band over it, hover background). The
                line keeps the tile's height, so nothing moves when the data lands. */}
            <div className={`stat-card${knownMintsData && failedCheckMints.length > 0 ? ' stat-card--opens' : ''}`} data-testid="failed-check-tile">
              <div className="stat-figure">
                {knownMintsData
                  ? failedCheckMints.length > 0
                    ? (
                      <button type="button" className="stat-tile-btn" onClick={() => setFailedModal(true)} aria-label={`${pluralize(failedCheckMints.length, 'mint')} with a failed check in the last 24 h: show them`}>
                        <span className="stat-value stat-value--warn">{failedCheckMints.length}</span>
                        <span className="stat-see" aria-hidden="true"><span className="stat-see-text">See which mints</span><ChevronRight size={14} /></span>
                      </button>
                    )
                    : <span className="stat-value">0</span>
                  : <span className="stat-value">—</span>}
              </div>
              <div className="stat-label">failed a check</div>
              <span className="stat-note">last 24 h</span>
              <StatDeltaLine d={deltaFailed} testId="delta-failed" />
            </div>
            {/* ST3 (owner-approved review 2026-12-16): the share of tracked mints on outdated software is a fifth figure that
                opens its list (it was an amber box with a bar under the figures, which read like a warning). */}
            <div className={`stat-card${outdatedMints.length > 0 ? ' stat-card--opens' : ''}`} data-testid="outdated-tile">
              <div className="stat-figure">
                {knownMintsData && swFreshnessSummary.total > 0
                  ? outdatedMints.length > 0
                    ? (
                      <button type="button" className="stat-tile-btn" onClick={() => setOutdatedModal(true)} aria-label={`${swFreshnessSummary.pct}% of tracked mints run outdated software: show them`}>
                        <span className="stat-value stat-value--warn">{swFreshnessSummary.pct}<span className="stat-unit">%</span></span>
                        <span className="stat-see" aria-hidden="true"><span className="stat-see-text">See which mints</span><ChevronRight size={14} /></span>
                      </button>
                    )
                    : <span className="stat-value">0<span className="stat-unit">%</span></span>
                  : <span className="stat-value">—</span>}
              </div>
              <div className="stat-label">outdated software</div>
              <span className="stat-note">of tracked mints</span>
            </div>
          </div>
          {/* N1: the whole network per hour, in the bars of the mint cards (the reserved height is the same while the
              mint list loads, so nothing moves when it lands). */}
          <div className="stats-net24" data-testid="network-24h">
            <div className="stats-net24-head">
              <span>Network, last 24 hours</span>
              {/* Always present (a blank while the mint list loads), so the line does not wrap only once the data lands. */}
              <span>{networkHours.length > 0 ? networkHoursText(networkFailures) : '\u00a0'}</span>
            </div>
            <div className="stats-net24-bars">
              {networkHours.length > 0 && (
                <UptimeBars days={networkHours} unit="hour" tones={networkHourBars.tones} summary={networkHoursSummary(networkFailures)} readouts={networkHourBars.readouts} />
              )}
            </div>
            <div className="uptime-scale" aria-hidden="true"><span>24 h</span><span>Now</span></div>
          </div>
        </div>

        {/* Network Health Index (first card of the board). */}
        {networkHealth && (() => {
          const info = reliabilityScoreInfo(networkHealth.score)
          // S14 (UI/UX review 2026-12-16, option A): the same bands as a mint's score (High / Moderate / Low, from
          // SCORE_BAND_*), so the word, the colour of the number and the legend always agree. Display only.
          const word = networkHealth.score >= SCORE_BAND_HIGH ? 'High' : networkHealth.score >= SCORE_BAND_MODERATE ? 'Moderate' : 'Low'
          // 2026-11-19 redesign (phase 5): the condensed number and its word (no second ring: the Mint Detail one meant
          // something else), the five factors beside it at every width, the bands as a line of dots.
          return (
            <div className="stats-panel stats-nhi-panel">
              <div className="stats-panel-head">
                <div>
                  {/* X8 (review 2026-12-19): "Five factors, weighted. Updated every 5 minutes." behind the title's ⓘ. */}
                  <div className="stats-panel-title nhi-title-row">
                    Network health<InfoTooltip iconSize={12} width={240} about="Network health" text={`${nhiSubtitle()} ${NHI_REFRESH_TEXT}`} />
                  </div>
                </div>
              </div>
              <div className="nhi-fill">
                <div className="nhi-health">
                  <div className="nhi-big">
                    <span className="nhi-gauge-num nhi-readout" style={{ color: info.color }}>{networkHealth.score}</span>
                    <span className="nhi-word">{word}</span>
                  </div>
                  <div className="nhi-breakdown">
                    {networkHealth.components.map(c => (
                      <NetworkHealthComponentRow key={c.label} component={c} />
                    ))}
                  </div>
                </div>
                {/* The band legend under the factors again (owner 2026-12-20, reverts X8's tooltip on the band word). */}
                <div className="nhi-legend">
                  <span><i className="nhi-legend-dot" style={{ background: 'var(--accent)' }} />High from {SCORE_BAND_HIGH}</span>
                  <span><i className="nhi-legend-dot" style={{ background: 'var(--amber)' }} />Moderate {SCORE_BAND_MODERATE} to {SCORE_BAND_HIGH - 1}</span>
                  <span><i className="nhi-legend-dot" style={{ background: 'var(--red)' }} />Low below {SCORE_BAND_MODERATE}</span>
                </div>
              </div>
            </div>
          )
        })()}

        {/* Row 1, 2nd panel: Most Reliable. Mockup order is Software | Most
            Reliable on row 1, Geographic Distribution | Network Health Index
            on row 2 — see .stats-hero-grid below. City subtitle added under
            each row's name (2026-09-12) using the existing serverLocation
            field already carried on KnownMint / used by Geographic
            Distribution — omitted when a mint has none. */}
        <div className="stats-panel stats-reliable-panel">
          <div className="stats-panel-head">
            <div>
              {/* X9 (review 2026-12-19): the switch beside says Uptime / Score; what is ranked is behind the ⓘ. */}
              <div className="stats-panel-title">
                Most reliable<InfoTooltip iconSize={12} width={220} about="Most reliable" text={reliableTab === 'reliable' ? 'Top five by 7-day uptime.' : 'Top five by Reliability Score.'} />
              </div>
            </div>
            <div className="stats-tab-toggle">
              {/* "Uptime" (was "Reliable") — this tab ranks by raw 7-day uptime %,
                  not Reliability Score, and sitting next to a "Reliability" tab the old
                  "Reliable"/"Reliability" pair read as near-duplicates rather than two
                  distinct metrics. */}
              <button type="button" aria-pressed={reliableTab === 'reliable'} className={`stats-tab-btn${reliableTab === 'reliable' ? ' active' : ''}`} onClick={() => setReliableTab('reliable')}>Uptime</button>
              <button type="button" aria-pressed={reliableTab === 'reliability'} className={`stats-tab-btn${reliableTab === 'reliability' ? ' active' : ''}`} onClick={() => setReliableTab('reliability')}>Score</button>
            </div>
          </div>
          <div className="stats-top5-list">
            {reliableTab === 'reliable' ? (
              top5ByUptime.length === 0 ? (
                <div style={{color:'var(--text3)',fontSize:12,fontFamily:'var(--font-mono)'}}>No data yet</div>
              ) : top5ByUptime.map((mint, idx) => {
                const uptime = mint.uptimePct7d ?? 0
                const color = uptimeColor(uptime)
                return (
                  <Link key={mint.url} to={`/mint/${encodeURIComponent(mint.url)}`} state={FROM_STATS} onClick={rememberStatsScroll} className="stats-top5-row">
                    <span className="stats-top5-rank">{idx+1}</span>
                    {/* The mint's icon, as in the movers rows (logo, else initials). */}
                    <MintFavicon url={mint.url} name={mint.name} iconUrl={mint.iconUrl} size={22} />
                    <div style={{flex:1,minWidth:0}}>
                      <div className="stats-top5-name">{displayName(mint, duplicateDisplayNames)}</div>
                    </div>
                    {/* The mint's last 30 days, the site's own bar strip (G-D, review 2026-11-27): in the row, so its height stays. */}
                    <UptimeBars days={mint.uptimeDaily30} className="stats-top5-bars" />
                    <span className="stats-top5-value" style={{color}}>{uptime}%</span>
                  </Link>
                )
              })
            ) : (
              top5ByReliability.length === 0 ? (
                <div style={{color:'var(--text3)',fontSize:12,fontFamily:'var(--font-mono)'}}>No data yet</div>
              ) : top5ByReliability.map((mint, idx) => {
                const score = mint.reliabilityScore ?? 0
                const color = score >= SCORE_BAND_HIGH ? 'var(--accent)' : score >= SCORE_BAND_MODERATE ? 'var(--amber)' : 'color-mix(in srgb, var(--red) 80%, var(--text))'
                return (
                  <Link key={mint.url} to={`/mint/${encodeURIComponent(mint.url)}`} state={FROM_STATS} onClick={rememberStatsScroll} className="stats-top5-row">
                    <span className="stats-top5-rank">{idx+1}</span>
                    {/* The mint's icon, as in the movers rows (logo, else initials). */}
                    <MintFavicon url={mint.url} name={mint.name} iconUrl={mint.iconUrl} size={22} />
                    <div style={{flex:1,minWidth:0}}>
                      <div className="stats-top5-name">{displayName(mint, duplicateDisplayNames)}</div>
                    </div>
                    {/* The mint's last 30 days, the site's own bar strip (G-D, review 2026-11-27): in the row, so its height stays. */}
                    <UptimeBars days={mint.uptimeDaily30} className="stats-top5-bars" />
                    <span className="stats-top5-value" style={{color}}>{score}</span>
                  </Link>
                )
              })
            )}
          </div>
        </div>

        {/* Row 2, col 4: Reliability Score Movers. Moved here from row 1 (was the
            4th equal column alongside Software in Use/Geographic
            Distribution/Most Reliable) — its row count varies with how many
            mints actually moved this period (2 empty-state lines up to
            6+ rows across risers+fallers), which stood out against that
            row's other panels' comparatively stable heights. Here, next to
            the naturally taller NUT Coverage panel, a shorter/variable
            height reads as normal rather than as a mismatch — nothing else
            in row 2 is uniform height either (NUT Coverage's rows vs. a
            single narrow column). Swapped with Network Health Index, which
            took this panel's old spot in row 1. */}
        <ReliabilityMoversPanel
          period={moversPeriod}
          onPeriodChange={setMoversPeriod}
          data={moversShown}
          loading={moversLoading}
          refreshing={moversRefreshing}
          getDisplayName={m => displayName(m, duplicateDisplayNames)}
          getIconUrl={m => knownMintsData?.find(km => km.url === m.url)?.iconUrl ?? null}
          getCurrent={m => {
            const km = knownMintsData?.find(k => k.url === m.url)
            return km ? { score: km.reliabilityScore ?? null, online: km.online ?? null, lastOnlineAt: km.lastOnlineAt ?? null } : null
          }}
        />

        {/* Row 3, full width: Reliability Score Trend. Chart height is unchanged
            (height:120 below, same as before) — only the panel's width grows,
            so the x-axis can fit more date labels instead of skipping most of
            them (interval="preserveStartEnd" already reacts to available
            width; it was never hardcoded to a fixed tick count). */}
        <div className="stats-panel stats-trend-panel">
          <div className="stats-panel-head">
            <div>
              <div className="stats-panel-title">{trendMetric === 'score' ? 'Network score over time' : trendMetric === 'uptime' ? 'Network uptime over time' : 'Network latency over time'}</div>
              <div className="stats-panel-desc">{trendMetric === 'score' ? 'Average Reliability Score of all mints. Copper lines mark methodology versions.' : trendMetric === 'uptime' ? 'Share of probes that succeeded each day, all mints.' : 'Median latency of successful probes each day, all mints.'}</div>
            </div>
            <div className="stats-trend-toggles">
            <div className="stats-tab-toggle" role="group" aria-label="Metric">
              {(['score', 'uptime', 'latency'] as const).map(k => (
                <button key={k} type="button" aria-label={`Show ${k} trend`} aria-pressed={trendMetric === k} className={`stats-tab-btn${trendMetric === k ? ' active' : ''}`} onClick={() => setTrendMetric(k)}>{k === 'score' ? 'Score' : k === 'uptime' ? 'Uptime' : 'Latency'}</button>
              ))}
            </div>
            <div className="stats-tab-toggle">
              <button type="button" aria-pressed={trendDays === 30} className={`stats-tab-btn${trendDays === 30 ? ' active' : ''}`} onClick={() => setTrendDays(30)}>30d</button>
              <button type="button" aria-pressed={trendDays === 90} className={`stats-tab-btn${trendDays === 90 ? ' active' : ''}`} onClick={() => setTrendDays(90)}>90d</button>
            </div>
            </div>
          </div>
          <ReliabilityTrendView metric={trendMetric} data={trendData} isPending={trendPending} isError={trendError} isPlaceholderData={trendPlaceholder} onRetry={() => { void refetchTrend() }} reportMonths={reportMonths} onOpenReport={m => navigate(`/reports/${m}`)} onOpenMethodology={() => navigate('/methodology#change-log')} />
          {trendSummary && trendMetric === 'score' && (
            <div className="trend-summary-row">
              <span className="trend-summary-item"><span className="trend-summary-label">Current</span><span style={{color:'var(--accent)',fontWeight:700}}>{trendSummary.current}</span></span>
              <span className="trend-summary-sep">·</span>
              <span className="trend-summary-item"><span className="trend-summary-label">{trendPeriod}d high</span><span style={{color:'var(--accent)'}}>{trendSummary.high}</span></span>
              <span className="trend-summary-sep">·</span>
              <span className="trend-summary-item"><span className="trend-summary-label">{trendPeriod}d low</span><span style={{color:'var(--text2)'}}>{trendSummary.low}</span></span>
              {trendSummary.axisFrom > 0 && <span className="trend-summary-axis" data-testid="trend-axis-from">Scale starts at {trendSummary.axisFrom}, not 0<InfoTooltip iconSize={12} width={220} about="the chart scale" text={`The vertical axis starts at ${trendSummary.axisFrom} so small changes stay visible. It does not start at zero.`} /></span>}
            </div>
          )}
          {trendCoverage && (
            <div className="trend-coverage" style={{marginTop:6,fontSize:12,color:'var(--text3)',fontFamily:'var(--font-body)'}}>{trendCoverage}</div>
          )}
        </div>
        {/* Card 1: Software in Use — stretched to match its row's tallest
              panel via .stats-hero-grid's align-items:stretch, same
              mechanism as .stats-nhi-panel. .stats-sw-fill's flex:1 absorbs
              the resulting surplus height so it lands below the version
              list instead of stretching the rows themselves. */}
          <div className="stats-panel stats-sw-panel">
            <div className="stats-panel-head">
              <div>
                <div className="stats-panel-title">Software in use</div>
                <div className="stats-panel-desc">Online mints by implementation. Open one for its versions.</div>
              </div>
            </div>
            <div className="stats-sw-fill">
              <div>
                <div style={{display:'flex',flexDirection:'column',gap:'var(--stats-row-gap)'}}>
                  {versionDist.length === 0 ? (
                    <div style={{color:'var(--text3)',fontSize:12,fontFamily:'var(--font-mono)'}}>No data</div>
                  ) : versionDist.map(({sw, total, versions, latest}) => {
                    // ST2 (report 1216c, 2026-12-16): how current the implementation's online mints are, as a bar and one
                    // sentence (the rule of the version badges: outdated = 2 or more minor versions behind).
                    const fresh = softwareFreshness(versions, latest)
                    return (
                      <div
                        key={sw}
                        className="sw-row sw-row-fresh"
                        data-testid="sw-row"
                        {...clickableProps(() => setSoftwareModal(sw))}
                      >
                        <div className="sw-row-head">
                          <span className="dist-label sw-row-name">{sw}</span>
                          <span className="dist-count">{total}</span>
                          <ChevronRight size={16} aria-hidden="true" className="sw-chevron" />
                        </div>
                        <div className="sw-fresh-bar" aria-hidden="true">
                          {fresh.parts.map(p => <i key={p.bucket} className={`sw-fresh-${p.bucket}`} style={{ flexGrow: p.count }} />)}
                        </div>
                        <div className="sw-fresh-text" data-testid="sw-fresh-text">
                          {fresh.sentence.map((p, i) => <Fragment key={i}>{i > 0 ? ' · ' : ''}{p.warn ? <span className="sw-fresh-warn">{p.text}</span> : p.text}</Fragment>)}
                        </div>
                        {(() => {
                          // S6: when the newest release came out (software_versions, GitHub's published_at).
                          const rel = data.softwareReleases?.[sw]
                          const when = rel ? formatDate(rel.releasedAt, { year: false }) : ''
                          return rel && when ? <div className="sw-fresh-rel" data-testid="sw-release">Newest release {rel.version}, {when}</div> : null
                        })()}
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          </div>

        {/* Row 2, cols 1-3: NUT Coverage — span 3 so its rows (14, after the
            2026-09-14 mint-side-only cut) split into 3
            inner columns instead of 2 (shorter, less vertical scrolling) now
            that Reliability Score Movers shares this row as a standalone
            1-column panel. DOM order matters here: this must come before
            Reliability Score Movers below so CSS Grid's auto-placement fills row 2
            left-to-right (NUT Coverage cols 1-3, then Movers falls into the
            remaining col 4) instead of Movers grabbing col 1 first. */}
        <div className="stats-panel stats-nut-panel">
          <div className="stats-panel-head">
            <div>
              <div className="stats-panel-title">NUT coverage</div>
              <div className="stats-panel-desc">How many of the {data.onlineMints} online mints support each feature.</div>
            </div>
          </div>
          {/* ST4 (owner-approved review 2026-12-16): two columns of 7 from 769 px; on phones the 6 NUTs with the lowest
              coverage (the interesting ones) first, then "Show all 14 NUTs". */}
          <div className="stats-nut-rows-grid">
            {nutRowsShown.map(nut => {
              const adoption = nutAdoptionMap[nut] ?? { count: 0, percent: 0 }
              const { count, percent } = adoption
              const meta = NUT_META[nut]
              if (!meta) return null
              const barColor = percent >= 80 ? 'var(--accent)' : percent >= 40 ? 'var(--amber)' : 'var(--red)'
              return (
                <div key={nut} className={`stats-nut-row${percent < 80 ? ' is-low' : ''}`} {...clickableProps(() => setNutModal(nut))}>
                  <span className="snr-nut-tag">{nut}</span>
                  {/* Name over a thin share bar, "<n> of <online>" (2026-11-19 redesign; it was a coloured "n/online"). */}
                  <span className="snr-nut-name">
                    <span>{meta.short}</span>
                    <span className="stats-meter" aria-hidden="true"><i style={{ width: `${Math.min(100, Math.max(0, percent))}%`, background: barColor }} /></span>
                  </span>
                  <span className="snr-nut-count"><b>{count}</b> of {data.onlineMints}</span>
                </div>
              )
            })}
          </div>
          {isMobile && (
            <button type="button" className="stats-run-all stats-nut-all" aria-expanded={nutAll} onClick={e => {
              setNutAll(!nutAll)
              if (nutAll) keepInView(e.currentTarget)
            }}>{nutAll ? 'Show less' : `Show all ${TRACKED_NUTS.length} NUTs`}</button>
          )}
        </div>

        {/* Band 5 (ST5, owner-approved review 2026-12-16): Where the mints run, cities | hosting providers | shared Lightning
            nodes in one panel; every row opens the mint list sheet. It replaces "Where the mints are" and the
            "Mints that can fail together" panel that stood under the board. */}
        <WhereMintsRunPanel
          cities={geoCitiesAll}
          cdn={geoCdn}
          moreLocations={geoDist.moreCount}
          unknownCount={geoDist.unknownCount > 0 && !geoDist.unknownShownInTop ? geoDist.unknownCount : 0}
          conc={data.concentration}
          isMobile={isMobile}
          onCity={setCityModal}
          onMoreLocations={() => setShowMoreLocations(true)}
          onHost={setHostModal}
          onNode={setNodeModal}
          onLnHost={setLnHostModal}
        />
      </div>
      {cityModal !== null && (
        <CityMintsModal
          loc={cityModal}
          mints={cityMints}
          onClose={() => setCityModal(null)}
          duplicateDisplayNames={duplicateDisplayNames}
        />
      )}
      {hostModal !== null && (
        <MintListModal
          label={hostLabel(hostModal.org, hostModal.asn)}
          heading={hostLabel(hostModal.org, hostModal.asn)}
          countText={`AS${hostModal.asn}${hostModal.country ? ` · ${hostModal.country}` : ''} · ${pluralize(hostModal.mints, 'online mint')}`}
          note={`If ${hostLabel(hostModal.org, hostModal.asn)} goes down, these mints go down with it.`}
          mints={mintsOf(hostModal.mintList)}
          row={m => scoreRow(m, duplicateDisplayNames)}
          foot={SCORE_FOOT}
          onClose={() => setHostModal(null)}
        />
      )}
      {lnHostModal !== null && (lnHostModal.tor ? (
        <MintListModal
          label="Lightning node on Tor only"
          heading="Tor only, no network known"
          countText={pluralize(lnHostModal.mintList.length, 'online mint')}
          note="The public Lightning node behind these mints has no clearnet address, so its hosting network is not known."
          mints={mintsOf(lnHostModal.mintList)}
          row={m => scoreRow(m, duplicateDisplayNames)}
          foot={SCORE_FOOT}
          onClose={() => setLnHostModal(null)}
        />
      ) : (() => {
        const h = lnHostModal.host
        const name = hostLabel(h.org, h.asn)
        return (
          <MintListModal
            label={`Lightning nodes on ${name}`}
            heading={name}
            countText={`AS${h.asn}${h.country ? ` · ${h.country}` : ''} · ${pluralize(h.mints, 'online mint')}`}
            note={`The public Lightning node behind these mints runs on ${name}. If it goes down, their Lightning payments stop.`}
            mints={mintsOf(h.mintList ?? [])}
            row={m => scoreRow(m, duplicateDisplayNames)}
            foot={SCORE_FOOT}
            onClose={() => setLnHostModal(null)}
          />
        )
      })())}
      {nodeModal !== null && (() => {
        const name = nodeModal.info?.inGraph && nodeModal.info.alias ? nodeModal.info.alias : shortNodeKey(nodeModal.node)
        const size = nodeModal.info?.inGraph ? nodeSizeText(nodeModal.info) : null
        const href = nodeModal.info?.inGraph ? mempoolNodeUrl(nodeModal.node) : null
        return (
          <MintListModal
            label={`Lightning node ${name}`}
            heading={name}
            countText={pluralize(nodeModal.mints.length, 'online mint')}
            note={<>
              {nodeModal.info && !nodeModal.info.inGraph ? 'Not in the public Lightning graph (private node). ' : null}
              {size ? `${size}. ` : null}
              {nodeModal.via === 'hint' ? 'Reached through a liquidity provider. ' : null}
              {href && <a href={href} target="_blank" rel="noopener noreferrer" className="stats-run-node-link">mempool.space<span className="sr-only"> (opens in a new tab)</span></a>}
            </>}
            mints={mintsOf(nodeModal.mints)}
            row={m => scoreRow(m, duplicateDisplayNames)}
            foot={SCORE_FOOT}
            onClose={() => setNodeModal(null)}
          />
        )
      })()}
      {outdatedModal && (
        <MintListModal
          label="Mints running outdated software"
          heading="Outdated software"
          countText={pluralize(outdatedMints.length, 'online mint')}
          note="Two or more minor versions behind the newest stable release. Not a security score."
          mints={outdatedInfo.sorted}
          row={m => {
            const info = outdatedInfo.behind.get(m.version ?? '')
            const first = outdatedInfo.sorted.find(x => outdatedInfo.behind.get(x.version ?? '')?.sw === info?.sw) === m
            const nm = displayName(m, duplicateDisplayNames)
            const dup = outdatedInfo.sorted.filter(x => displayName(x, duplicateDisplayNames) === nm).length > 1 ? hostnameOf(m.url) : undefined
            return (
              <Fragment key={m.url}>
                {info && first && <div className="stats-vgroup-head stats-vgroup-head--out"><span className="stats-vgroup-line">{info.sw} · outdated</span><span className="stats-vgroup-count">{pluralize(outdatedInfo.sizes.get(info.sw) ?? 0, 'mint')}{info.latest ? ` · newest ${info.latest}` : ''}</span></div>}
                <StatsMintRow mint={m} name={nm} sub={dup} bars={false}
                  chip={info?.behind != null ? { text: `${info.behind} behind`, tone: info.behind >= 5 ? 'bad' : 'warn' } : undefined}
                  value={m.version?.split('/').pop() ?? '—'} valueColor="var(--amber)" />
              </Fragment>
            )
          }}
          foot="Test mints and mints that are offline are not counted."
          onClose={() => setOutdatedModal(false)}
        />
      )}
      {failedModal && (
        <MintListModal
          label="Mints with a failed check"
          heading="Failed checks, last 24 h"
          countText={`${pluralize(failedCheckMints.length, 'mint')} · lowest uptime first`}
          mints={failedCheckMints}
          row={m => {
            const up = mintUptime24h(m)
            const hours = (m.uptimeHourly24 ?? []).filter(v => typeof v === 'number' && v < 100).length
            return <StatsMintRow key={m.url} mint={m} name={displayName(m, duplicateDisplayNames)} bars={false}
              sub={hours > 0 ? `Checks failed in ${hours} of the last 24 hours` : 'A check failed in the last 24 hours'}
              value={up !== null ? formatUptimePct(up) : '—'} valueColor={up !== null && up < 95 ? 'var(--amber)' : 'var(--text)'} />
          }}
          foot="Mints offline for more than 24 h are left out."
          onClose={() => setFailedModal(false)}
        />
      )}

      {nutModal !== null && (
        <NutMintsModal
          nut={nutModal}
          mints={nutModalBreakdown?.offering ?? []}
          lacking={nutModalBreakdown?.lacking ?? []}
          noData={nutModalBreakdown?.noData ?? 0}
          onlineTotal={nutModalBreakdown?.online ?? 0}
          onClose={() => setNutModal(null)}
          duplicateDisplayNames={duplicateDisplayNames}
        />
      )}
      {showMoreLocations && (
        <MoreLocationsModal
          locations={geoDist.more}
          onClose={() => setShowMoreLocations(false)}
          onSelectLocation={loc => { setShowMoreLocations(false); setCityModal(loc) }}
        />
      )}
      {softwareModal !== null && (() => {
        const entry = versionDist.find(d => d.sw === softwareModal)
        if (!entry) return null
        return (
          <SoftwareModal
            sw={entry.sw}
            versions={entry.versions}
            total={entry.total}
            latest={entry.latest}
            allMints={knownMintsData ?? []}
            onClose={() => setSoftwareModal(null)}
            duplicateDisplayNames={duplicateDisplayNames}
          />
        )
      })()}
    </div>
  )
}

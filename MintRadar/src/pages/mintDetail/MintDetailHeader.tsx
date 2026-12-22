// Mint Detail header (moved out of MintDetail.tsx on 2026-12-11, no behaviour change): icon | name, state, watch star and badges,
// the shareable URL and "first seen" under it | Mint QR, Open in Cashu.me and Compare. The state stays in MintDetail.
import { Fragment } from 'react'
import { useLocation } from 'react-router-dom'
import { Copy, Info, QrCode, ArrowUpRight, ArrowLeftRight } from 'lucide-react'
import { MintFavicon } from '@/components/mint/MintFavicon'
import { IcStar } from '@/components/mint/IcStar'
import { InfoTooltip } from '@/components/InfoTooltip'
import { BackLink } from '@/components/BackLink'
import { isTestMint } from '@/constants/testMints'
import { isFromStats, BACK_TO_STATS } from '@/utils/statsReturn'
import { mintAnnounceNaddr } from '@/utils/nostrLinks'
import { HTTP_ERROR_EXPLANATIONS, NON_HTTP_ERROR_EXPLANATIONS, TEST_MINT_TEXT, newMintBadgeText } from '@/utils/tooltipTexts'
import type { KnownMint } from '@/hooks/useKnownMints'
import type { MintStatus } from '@/utils/mintStatus'

function httpErrorTooltip(lastError: string): string | undefined {
  const m = lastError.match(/^HTTP (\d+)$/)
  if (m && m[1]) return HTTP_ERROR_EXPLANATIONS[m[1]] ?? `The mint returned HTTP ${m[1]} — an unexpected error status`
  return NON_HTTP_ERROR_EXPLANATIONS[lastError]
}

// D1 (review 2026-12-01): opened from Stats, the back link is "Stats" and Stats comes back where it was left
// (utils/statsReturn.ts); otherwise "All mints" to the list.
export function MintBackLink({ className }: { className: string }) {
  const { state } = useLocation()
  return isFromStats(state)
    ? <BackLink className={className} to="/stats" label="Stats" state={BACK_TO_STATS} />
    : <BackLink className={className} to="/" label="All mints" />
}

export interface MintDetailHeaderProps {
  url: string
  knownMint: KnownMint | null
  /** Name and icon for the favicon: the live /v1/info values first, then the known-mints row. */
  iconName: string | null | undefined
  iconUrl: string | null
  isMobile: boolean
  displayName: string
  resolvedNameFull: string | null
  status: MintStatus
  statusLabel: string
  isOnline: boolean
  isArchived: boolean
  isLoggedIn: boolean
  isWatching: boolean
  toggleWatch: () => void
  setShowWatchLoginModal: (open: boolean) => void
  isNew: boolean
  copiedLink: boolean
  setCopiedLink: (copied: boolean) => void
  showTor: boolean
  trackedIsOnion: boolean
  firstSeen: string | null
  walletActionsOff: boolean
  setShowQr: (open: boolean) => void
  setShowComparePicker: (open: boolean) => void
}

export function MintDetailHeader({
  url, knownMint, iconName, iconUrl, isMobile, displayName, resolvedNameFull, status, statusLabel, isOnline, isArchived,
  isLoggedIn, isWatching, toggleWatch, setShowWatchLoginModal, isNew, copiedLink, setCopiedLink, showTor, trackedIsOnion,
  firstSeen, walletActionsOff, setShowQr, setShowComparePicker,
}: MintDetailHeaderProps) {
  // T5 (review 2026-12-19, owner): on phones the status starts the URL line, so the watch star stays on the name line
  // (it wrapped onto a row of its own). Desktop keeps name, status, star (2026-11-18).
  const statusEl = (
    <span className={`md-status-inline ${status === 'online' ? '' : status === 'archived' ? 'offline archived' : status === 'degraded' ? 'offline degraded' : 'offline'}`} data-status={status}>
      <span className={`status-dot ${isOnline ? '' : 'offline'}`} />
      <span>{statusLabel}</span>
    </span>
  )
  // The probe error sits right after the state it explains (U2, 2026-12-22; it stood among the action buttons).
  const errorEl = !isOnline && knownMint?.lastError ? (
    <span className="md-hdr-error" style={{display:'inline-flex',alignItems:'center',gap:4}}>
      <span
        className="md-error-badge"
        style={{fontSize:13,color:'color-mix(in srgb, var(--red) 75%, var(--text))',fontFamily:'var(--font-mono)',background:'var(--red-soft)',border:'0.5px solid var(--red-soft-strong)',borderRadius:5,padding:'2px 7px',whiteSpace:'nowrap'}}
      >
        {knownMint.lastError}
      </span>
      {httpErrorTooltip(knownMint.lastError) ? (
        <InfoTooltip iconSize={11} width={200} about={knownMint.lastError} text={httpErrorTooltip(knownMint.lastError) ?? ''} />
      ) : (
        // No explanation for this error: the icon stays (as before) but is not a control that opens nothing.
        <Info size={11} color="#6b7280" style={{cursor:'help'}} aria-hidden="true" />
      )}
    </span>
  ) : null
  return (
    <div className="md-header md-dh">
      {/* "All mints" to the list (mockup alignment 2026-11-19; it was "← Back" through the browser history). */}
      <MintBackLink className="md-back md-back-compact" />
      <div className="md-dh-main">
        <MintFavicon url={url} name={iconName} iconUrl={iconUrl} size={isMobile ? 48 : 64} radius={isMobile ? 12 : 14} className="md-hdr-favicon" />
        <div className="md-namebox">
          <div className="md-name md-dh-title">
            <h1 className="md-name-h1" {...(resolvedNameFull ? { title: resolvedNameFull } : {})}>{displayName}</h1>
            {!isMobile && statusEl}
            {!isMobile && errorEl}
            {isLoggedIn
              ? (
                <button
                  type="button"
                  className={`md-watch-star md-dh-star${isWatching ? ' on' : ''}`}
                  aria-label={isWatching ? `Remove ${displayName} from watchlist` : `Add ${displayName} to watchlist`}
                  aria-pressed={isWatching}
                  title={isWatching ? `Remove ${displayName} from watchlist` : `Add ${displayName} to watchlist`}
                  onClick={toggleWatch}
                >
                  <IcStar filled={isWatching} />
                </button>
              ) : (
                <button
                  type="button"
                  className="md-watch-star md-dh-star"
                  aria-label={`Add ${displayName} to watchlist`}
                  aria-pressed={false}
                  title={`Add ${displayName} to watchlist`}
                  onClick={() => setShowWatchLoginModal(true)}
                >
                  <IcStar filled={false} />
                </button>
              )
            }
            {isNew && (
              <InfoTooltip text={newMintBadgeText()} width={240}><span className="md-age-badge-inline md-dh-badge">New</span></InfoTooltip>
            )}
            {isTestMint(url) && (
              <InfoTooltip text={TEST_MINT_TEXT}>
                <span className="md-dh-badge">
                  Test mint
                </span>
              </InfoTooltip>
            )}
          </div>
          <div className="md-url-row">
          {isMobile && statusEl}
          {isMobile && errorEl}
          <button
            type="button"
            className={`md-url md-url-copy ${copiedLink ? 'copied' : ''}`}
            onClick={() => {
              const naddr = mintAnnounceNaddr(knownMint?.nostrAnnouncePubkey, knownMint?.nostrAnnounceD)
              const shareLink = naddr
                ? `${window.location.origin}/mint/nostr/${naddr}`
                : window.location.href
              void navigator.clipboard.writeText(shareLink)
              setCopiedLink(true)
              setTimeout(() => setCopiedLink(false), 2000)
            }}
          >
            <span>
              {showTor && (
                <span className="md-url-tor" title={trackedIsOnion ? 'Tor hidden service — reachable only over the Tor network' : 'Mint also advertises a .onion URL'}>Tor</span>
              )}
              {(() => {
                // The scheme is hidden on phones (CSS) so a typical URL fits one line; it stays in the DOM.
                const m = /^(https?:\/\/)(.*)$/.exec(url)
                const rest = m ? m[2]! : url
                return (
                  <>
                    {m && <span className="md-url-scheme">{m[1]}</span>}
                    {rest.split(/(?<=\/)/).map((part, i) => <Fragment key={i}>{part}<wbr /></Fragment>)}
                  </>
                )
              })()}
            </span>
            {copiedLink ? <span className="md-url-copied-label">Link copied</span> : <Copy size={14} aria-label="Copy link" />}
          </button>
          </div>
          {firstSeen && (
            <div className="md-first-seen">{firstSeen}</div>
          )}
        </div>
        <div className="md-hdr-actions">
          <div className="md-hdr-center">
            {/* Not for an archived mint: it is no longer probed and was offline for a long time, so adding it to a wallet is
                a dead end. "Open in Cashu.me" went first (2026-10-25); Mint QR (its dialog is "Add … to wallet") followed
                (2026-10-27). The URL itself stays in the header. */}
            {!isArchived && (
            <>
            {/* MH1 (owner-approved headers report v3, 2026-12-16): Mint QR is the one filled button, it works with every wallet. */}
            <button className="md-quick-btn md-qr-btn" onClick={() => setShowQr(true)}>
              <QrCode size={16} aria-hidden="true" /> Mint QR
            </button>
            {/* Nor for a mint that switched minting or melting off (NUT-04/05 `disabled: true`): Cashu.me
                only; Mint QR stays for it (the URL is still a fact). */}
            {!walletActionsOff && (
            <a
              className="md-quick-btn"
              href={`https://wallet.cashu.me/?mint=${encodeURIComponent(url)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ArrowUpRight size={16} aria-hidden="true" />
              <span className="md-qb-full">Open in Cashu.me</span>
              <span className="md-qb-short">Cashu.me</span>
            </a>
            )}
            </>
            )}
          </div>
          <div className="md-hdr-right">
            <button
              className="md-compare-btn"
              onClick={() => setShowComparePicker(true)}
            >
              <ArrowLeftRight size={16} aria-hidden="true" />
              <span className="md-compare-label">Compare</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

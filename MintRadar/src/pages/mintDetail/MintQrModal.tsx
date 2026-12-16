import { QRCodeSVG } from 'qrcode.react'
import { Check, Copy } from 'lucide-react'
import { MintFavicon } from '@/components/mint/MintFavicon'
import { IcClose } from '@/components/IcClose'
import { isTestMint } from '@/constants/testMints'
import { UrlBreaks } from './UrlBreaks'
import { useSheetSwipe } from '@/hooks/useSheetSwipe'

// Mint QR: the QR standard asks for a quiet zone of 4 modules around the code (it was 1); error correction M survives a
// scratched or glared screen better than L at the same URL length. 200px keeps each module above 5px for a typical URL.
const QR_SIZE = 240
const QR_QUIET_ZONE_MODULES = 4

/** "Add to wallet" dialog of Mint Detail (moved out of MintDetail.tsx on 2026-12-10, unchanged). */
export function MintQrModal({ url, name, iconUrl, displayName, isOnline, copiedUrl, setCopiedUrl, dialogRef, onClose }: {
  url: string
  name: string | null | undefined
  iconUrl: string | null
  displayName: string
  isOnline: boolean
  copiedUrl: boolean
  setCopiedUrl: (copied: boolean) => void
  dialogRef: (dialog: HTMLElement | null) => void
  onClose: () => void
}) {
  const sheetSwipe = useSheetSwipe(onClose) // S7 (UI/UX review 2026-12-16): a bottom sheet on phones, pulled down to close
  return (
    <div className="qr-modal-overlay" onClick={onClose}>
      <div className="qr-modal" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="qr-modal-title" ref={dialogRef} {...sheetSwipe}>
        <div className="qr-modal-header">
          <MintFavicon url={url} name={name} iconUrl={iconUrl} size={38} radius={9} />
          <div className="qr-modal-heading">
            <div id="qr-modal-title" className="qr-modal-title">Add to wallet</div>
            <div className="qr-modal-sub qr-modal-mint">{displayName}</div>
          </div>
          <button type="button" className="qr-modal-close" onClick={onClose} aria-label="Close"><IcClose /></button>
        </div>
        {/* Q4 (owner, 2026-11-28): one amber sentence above the code only when adding this mint needs a second
            thought; a healthy mint gets nothing extra. */}
        {(isTestMint(url) || !isOnline) && (
          <p className="qr-modal-warn" data-testid="qr-modal-warn">
            {[isTestMint(url) ? 'Test mint: its ecash has no value.' : null, !isOnline ? 'This mint did not answer its last check.' : null].filter(Boolean).join(' ')}
          </p>
        )}
        <div className="qr-modal-code">
          <div className="qr-modal-code-frame">
            <QRCodeSVG
              value={url}
              size={QR_SIZE}
              level="M"
              marginSize={QR_QUIET_ZONE_MODULES}
              bgColor="#ffffff"
              fgColor="#000000"
              role="img"
              aria-label="QR Code"
              style={{display:'block',width:QR_SIZE,height:QR_SIZE}}
            />
          </div>
        </div>
        {/* A phone cannot scan its own screen: there the code is for another phone (CSS shows one of the two). */}
        <div className="qr-modal-scan"><span className="qr-scan-wide">Scan with any Cashu wallet app</span><span className="qr-scan-phone">Scan from another phone</span></div>
        {/* Plain text, not a field: nothing to focus, no caret. Under it one full-width copper "Copy mint URL" (owner,
            2026-11-28: the approved desktop variant at every width, the button worded and filled like the phone one). */}
        <div className="qr-modal-url-row">
          <div className="qr-modal-url" data-testid="qr-modal-url"><UrlBreaks url={url} /></div>
        </div>
        <button
          type="button"
          className={`qr-modal-copy${copiedUrl ? ' is-copied' : ''}`}
          onClick={() => { void navigator.clipboard.writeText(url); setCopiedUrl(true); setTimeout(() => setCopiedUrl(false), 2000) }}
        >
          {copiedUrl ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
          <span className="qr-modal-copy-text">{copiedUrl ? 'Copied' : 'Copy mint URL'}</span>
        </button>
        <span className="sr-only" role="status">{copiedUrl ? 'Copied' : ''}</span>
      </div>
    </div>
  )
}

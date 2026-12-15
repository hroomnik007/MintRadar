// "Watch this mint" while logged out (moved out of MintDetail.tsx on 2026-12-15, no change).
import { Zap } from 'lucide-react'
import { IcClose } from '@/components/IcClose'

export function WatchLoginModal({ dialogRef, closeWatchLoginModal, confirmWatchLogin }: {
  dialogRef: (dialog: HTMLElement | null) => void
  closeWatchLoginModal: () => void
  confirmWatchLogin: () => void
}) {
  return (
    <div className="rv-modal-overlay" onClick={closeWatchLoginModal}>
      <div className="rv-modal" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Watch this mint" ref={dialogRef}>
        <div className="rv-modal-head">
          <div className="rv-modal-heading">
            <div className="rv-modal-title">Watch this mint</div>
            <div className="rv-modal-sub">
              Log in with Nostr to add it to your watchlist. Your list syncs over Nostr. You can then turn on an optional Nostr DM for this mint when it goes offline or comes back online.
            </div>
          </div>
          <button type="button" className="rv-modal-close" onClick={closeWatchLoginModal} aria-label="Close"><IcClose /></button>
        </div>
        <div className="rv-actions">
          <button type="button" className="rv-btn-cancel" onClick={closeWatchLoginModal}>Cancel</button>
          <button type="button" className="rv-btn-submit rv-btn-login" onClick={confirmWatchLogin}><Zap size={14} strokeWidth={2.2} aria-hidden="true" /> Log in with Nostr</button>
        </div>
      </div>
    </div>
  )
}

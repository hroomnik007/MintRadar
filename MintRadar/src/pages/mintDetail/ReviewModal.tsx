import { User } from 'lucide-react'
import type { NostrProfile } from '@/core/nostr/client'
import type { LoginMethod } from '@/stores/auth.store'
import { IcClose } from '@/components/IcClose'
import { submitMintReview } from '@/hooks/useSubmitReview'
import { avatarInitial } from '@/utils/npub'
import { reviewAvatarColor, avatarTextColor } from '@/utils/avatarColors'
import { shortNpub, RATING_WORDS, ratingLine } from './reviewFormat'
import { useSheetSwipe } from '@/hooks/useSheetSwipe'

// RV1 (report 1216c, owner-approved 2026-12-16): how the review is signed, as a neutral S4 chip ("Extension" read as a
// green "all good" state).
const METHOD_CHIP: Record<'nip07' | 'nsec' | 'remote-signer', string> = {
  nip07: 'Browser extension',
  nsec: 'nsec',
  'remote-signer': 'Remote signer',
}

/** An outline star (RV1: the empty star was a filled dark shape that read as switched off). */
function StarIcon() {
  return (
    <svg viewBox="0 0 24 24" width="38" height="38" aria-hidden="true">
      <path d="M12 2.8l2.83 5.73 6.32.92-4.57 4.46 1.08 6.3L12 17.24l-5.66 2.97 1.08-6.3L2.85 9.45l6.32-.92z" strokeLinejoin="round" />
    </svg>
  )
}

/** The form state lives in MintDetail (its close paths reset it and ask before discarding a typed comment). */
export interface ReviewForm {
  rating: number; setRating: (v: number) => void
  hoverRating: number; setHoverRating: (v: number) => void
  comment: string; setComment: (v: string) => void
  submitting: boolean; setSubmitting: (v: boolean) => void
  error: string | null; setError: (v: string | null) => void
  success: boolean; setSuccess: (v: boolean) => void
}

/** "Write a review" dialog of Mint Detail (moved out of MintDetail.tsx on 2026-12-10, unchanged). */
export function ReviewModal({ url, displayName, profile, authMethod, form, dialogRef, onRequestClose, onClose }: {
  url: string
  displayName: string
  profile: NostrProfile | null
  authMethod: LoginMethod
  form: ReviewForm
  dialogRef: (dialog: HTMLElement | null) => void
  onRequestClose: () => void
  onClose: () => void
}) {
  const sheetSwipe = useSheetSwipe(onRequestClose) // S7 (UI/UX review 2026-12-16): a bottom sheet on phones, pulled down to close
  const { rating, setRating, hoverRating, setHoverRating, comment, setComment, submitting, setSubmitting, error, setError, success, setSuccess } = form
  return (
    <div className="rv-modal-overlay" onClick={onRequestClose}>
      <div className="rv-modal" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="rv-modal-title" ref={dialogRef} {...sheetSwipe}>
        <div className="rv-modal-head">
          <div className="rv-modal-heading">
            <h2 className="rv-modal-title" id="rv-modal-title">Review {displayName}</h2>
            <div className="rv-modal-sub">How did this mint work for you?</div>
          </div>
          <button className="rv-modal-close" onClick={onRequestClose} aria-label="Close"><IcClose /></button>
        </div>

        {/* Phase 1 + 2 share the star row. Hover/focus previews up to the
            pointer; once a star is clicked the form below unfolds. */}
        <div className="rv-rate">
          <div className="rv-stars" onMouseLeave={() => setHoverRating(0)}>
            {[1, 2, 3, 4, 5].map(star => (
              <button
                key={star}
                type="button"
                className="rv-star"
                // filled: chosen; preview: under the pointer / focus (half-filled), until a click fills it
                data-filled={hoverRating === 0 ? star <= rating : hoverRating === rating && star <= rating}
                data-preview={hoverRating > 0 && hoverRating !== rating && star <= hoverRating}
                aria-label={`${star} star${star > 1 ? 's' : ''}, ${RATING_WORDS[star as 1 | 2 | 3 | 4 | 5]}`}
                aria-pressed={rating === star}
                onMouseEnter={() => setHoverRating(star)}
                // Keyboard focus previews like hover; the focus the dialog moves here on open does not
                // (it lit stars the user had not chosen). :focus-visible tells the two apart.
                onFocus={e => { if (e.currentTarget.matches(':focus-visible')) setHoverRating(star) }}
                onBlur={() => setHoverRating(0)}
                onClick={() => setRating(star)}
              >
                <StarIcon />
              </button>
            ))}
          </div>
          {(() => {
            const line = ratingLine(rating, hoverRating)
            return (
              <span className="rv-rate-label" data-chosen={rating > 0} data-testid="rv-rate-label">
                {line.n !== null ? <><b>{line.n}</b> · {line.text}</> : line.text}
              </span>
            )
          })()}
        </div>

        {rating > 0 && (
          <div className="rv-phase2">
            <div className="rv-signer">
              {profile?.picture?.startsWith('https://')
                ? <img src={profile.picture} alt="" className="rv-signer-avatar" onError={e => { e.currentTarget.style.display = 'none' }} />
                : <div className="rv-signer-avatar rv-signer-avatar-fallback" style={{ background: reviewAvatarColor(profile?.pubkey ?? '0'), color: avatarTextColor(reviewAvatarColor(profile?.pubkey ?? '0')) }}>
                    {avatarInitial(profile?.name) ?? <User size={15} strokeWidth={2.4} aria-hidden="true" />}
                  </div>}
              <div className="rv-signer-text">
                <span className="rv-signer-label">Signed by</span>
                <span className="rv-signer-id">
                  <span className="rv-signer-name">{profile?.name ?? (profile ? shortNpub(profile.npub) : 'Nostr account')}</span>
                </span>
              </div>
              {authMethod !== null && <span className="rv-signer-badge">{METHOD_CHIP[authMethod]}</span>}
            </div>

            <div className="rv-field">
              <label className="rv-field-label" htmlFor="rv-comment">What should others know? <span className="rv-field-opt">(optional)</span></label>
              <textarea
                id="rv-comment"
                aria-describedby="rv-charcount"
                className="rv-textarea"
                value={comment}
                onChange={e => setComment(e.target.value)}
                placeholder="Deposits, withdrawals, fees, outages…"
                maxLength={500}
                rows={3}
              />
              <div className="rv-charcount" id="rv-charcount">{comment.length} / 500<span className="sr-only"> characters</span></div>
            </div>

            {error !== null && <div className="rv-msg rv-msg-error">{error}</div>}
            {success && <div className="rv-msg rv-msg-success">✓ Review published!</div>}

            {/* RV1: what publishing means, before the choice (it was under the buttons and said "permanently", which is not
                true: a review is a replaceable kind 38000 event, one per author and mint, d = the mint URL). */}
            <p className="rv-permanence-note" data-testid="rv-public-note">Your review is public on Nostr. If you review this mint again, the new review replaces this one.</p>

            <div className="rv-actions">
              <button type="button" className="rv-btn-cancel" onClick={onRequestClose}>
                Cancel
              </button>
              <button
                type="button"
                className="rv-btn-submit"
                disabled={submitting}
                onClick={() => {
                  void (async () => {
                    setSubmitting(true)
                    setError(null)
                    try {
                      await submitMintReview(url, rating, comment)
                      setSuccess(true)
                      setTimeout(() => { onClose() }, 1500)
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Failed to publish review')
                    } finally {
                      setSubmitting(false)
                    }
                  })()
                }}
              >
                {submitting ? 'Publishing…' : 'Publish review'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

import { User } from 'lucide-react'
import type { NostrProfile } from '@/core/nostr/client'
import type { LoginMethod } from '@/stores/auth.store'
import { IcClose } from '@/components/IcClose'
import { submitMintReview } from '@/hooks/useSubmitReview'
import { avatarInitial } from '@/utils/npub'
import { reviewAvatarColor, avatarTextColor } from '@/utils/avatarColors'
import { shortNpub } from './reviewFormat'
import { useSheetSwipe } from '@/hooks/useSheetSwipe'

// Short label for the "Signing with" row — mirrors AppShell's navbar profile
// METHOD_BADGE so the two read identically (Extension / nsec / Remote signer).
const METHOD_BADGE: Record<'nip07' | 'nsec' | 'remote-signer', string> = {
  nip07: 'Extension',
  nsec: 'nsec',
  'remote-signer': 'Remote signer',
}
// One-word gloss for each star value, shown next to the chosen rating ("5: works great").
const RATING_LABELS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: 'steer clear',
  2: 'rough',
  3: 'does the job',
  4: 'solid',
  5: 'works great',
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
      <div className="rv-modal" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Write a review" ref={dialogRef} {...sheetSwipe}>
        <div className="rv-modal-head">
          <div className="rv-modal-heading">
            <div className="rv-modal-title">Write a review for {displayName}</div>
            <div className="rv-modal-sub">Share your experience with this mint.</div>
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
                data-filled={star <= (hoverRating || rating)}
                aria-label={`${star} star${star > 1 ? 's' : ''}${RATING_LABELS[star as 1 | 2 | 3 | 4 | 5] ? ` — ${RATING_LABELS[star as 1 | 2 | 3 | 4 | 5]}` : ''}`}
                aria-pressed={rating === star}
                onMouseEnter={() => setHoverRating(star)}
                // Keyboard focus previews like hover; the focus the dialog moves here on open does not
                // (it lit stars the user had not chosen). :focus-visible tells the two apart.
                onFocus={e => { if (e.currentTarget.matches(':focus-visible')) setHoverRating(star) }}
                onBlur={() => setHoverRating(0)}
                onClick={() => setRating(star)}
              >
                ★
              </button>
            ))}
          </div>
          <span className="rv-rate-label" data-chosen={rating > 0}>
            {rating > 0
              ? `${rating}: ${RATING_LABELS[rating as 1 | 2 | 3 | 4 | 5]}`
              : 'Choose a rating'}
          </span>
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
                <span className="rv-signer-label">Signing with</span>
                <span className="rv-signer-id">
                  <span className="rv-signer-name">{profile?.name ?? (profile ? shortNpub(profile.npub) : 'Nostr account')}</span>
                </span>
              </div>
              {authMethod !== null && <span className="rv-signer-badge">{METHOD_BADGE[authMethod]}</span>}
            </div>

            <div className="rv-field">
              <label className="rv-field-label" htmlFor="rv-comment">Your review (optional)</label>
              <textarea
                id="rv-comment"
                aria-describedby="rv-charcount"
                className="rv-textarea"
                value={comment}
                onChange={e => setComment(e.target.value)}
                placeholder="What should other people know?"
                maxLength={500}
                rows={3}
              />
              <div className="rv-charcount" id="rv-charcount">{comment.length} / 500 characters</div>
            </div>

            {error !== null && <div className="rv-msg rv-msg-error">{error}</div>}
            {success && <div className="rv-msg rv-msg-success">✓ Review published!</div>}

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
                {submitting ? 'Publishing...' : 'Sign and publish'}
              </button>
            </div>
            <p className="rv-permanence-note">Published permanently to public Nostr relays.</p>
          </div>
        )}
      </div>
    </div>
  )
}

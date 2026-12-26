import type { NostrEvent } from 'nostr-tools'
import { sharedPool } from '@/core/nostr/pool'
import { REVIEW_PUBLISH_RELAYS } from '@/core/nostr/relays'
import { formatReviewContent } from '@/utils/reviewUtils'

export const WRONG_SIGNER_ACCOUNT = 'Your signer uses a different account than the one you are logged in with. Switch it back or log in again.'

/** `pubkey`: the logged-in account. A review signed by any other key is not published. */
export async function submitMintReview(
  pubkey: string,
  mintUrl: string,
  rating: number,
  comment: string
): Promise<void> {
  // All three login methods (NIP-07 extension, nsec, NIP-46 remote signer)
  // expose signing through a window.nostr shim — so a missing/!invalid one
  // means the session's signer is gone, not that "an extension" is absent.
  if (!window.nostr || typeof window.nostr.signEvent !== 'function') {
    throw new Error('Unable to sign — please reconnect your Nostr account')
  }

  const event = {
    kind: 38000,
    created_at: Math.floor(Date.now() / 1000),
    tags: [
      ['d', mintUrl],
      // NIP-87: `k` = kind of the reviewed object (38172 mint announcement); clients such as
      // cashu.me filter reviews by #k. The `u` tag carries the "cashu" marker; `d` stays the mint URL.
      ['k', '38172'],
      ['u', mintUrl, 'cashu'],
      ['rating', rating.toString()],
      ...(comment.trim() ? [['comment', comment.trim()]] : []),
    ],
    content: formatReviewContent(rating, comment),
  }

  const signed = await window.nostr.signEvent(event) as NostrEvent
  // An extension can be switched to another account after login; the dialog names the logged-in one as the author.
  if (signed.pubkey !== pubkey) throw new Error(WRONG_SIGNER_ACCOUNT)
  const publishPromises = sharedPool.publish(REVIEW_PUBLISH_RELAYS, signed)
  publishPromises.forEach(p => p.catch(() => {}))
  await Promise.any(publishPromises)
}

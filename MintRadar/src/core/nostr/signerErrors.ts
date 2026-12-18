// nostr-tools (2.26.x, nip46.js) failures after which a NEW request can still succeed:
//  - `failed to send "<method>" to any relay: …` — no relay took the request (connection failure
//    or publish timeout, typically right after the browser returns from the background); the
//    next request opens fresh relay connections.
//  - `timeout after <ms>ms waiting for "<method>"` — nostr-tools gives up on ONE request after its timeout;
//    later requests are independent and may still be answered.
//  - `subscription to the remote signer was closed` — the signer's subscription closed; the signer
//    object stays open and sendRequest() re-creates the subscription for the next request. (With
//    ResilientNip46Pool this only surfaces when the pool is torn down.)
// Everything else is terminal: `this signer is not open anymore…`, `…signer was closed`, the signer's
// own error text (incl. a user rejection; no nostr-tools prefix), `…requires auth … no onauth()`,
// `…response has neither result nor error`, and AbortError. A signer's own error text that happened to
// start with one of these prefixes would only cost a retry.
// Kept apart from client.ts so the alert requests (notificationSubscription.ts) can use it without loading the login code.
const TRANSIENT_SIGNER_ERROR_PREFIXES = [
  'nostr-tools/nip46: failed to send ',
  'nostr-tools/nip46: timeout after ',
  'nostr-tools/nip46: subscription to the remote signer was closed',
]
export function isTransientSignerError(err: unknown): boolean {
  return err instanceof Error
    && err.name !== 'AbortError'
    && TRANSIENT_SIGNER_ERROR_PREFIXES.some(prefix => err.message.startsWith(prefix))
}

/** No relay took the request at all: sending it once more is safe (the signer never saw it). */
export function isSignerSendFailure(err: unknown): boolean {
  return err instanceof Error && err.message.startsWith('nostr-tools/nip46: failed to send ')
}

/**
 * How long one NIP-46 request (sign_event, nip44_*) may wait for the remote signer. nostr-tools' own default is 30 s,
 * too short when the user has to switch to the signer app (Amber) and approve: the request then failed after 30 s
 * while the callers' own 60 s budget never applied (2026-12-17: "Send a test message" on Android).
 */
export const NIP46_REQUEST_TIMEOUT_MS = 60_000

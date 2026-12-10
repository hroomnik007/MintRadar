import { nip19, nip44, generateSecretKey, getPublicKey as nostrGetPublicKey, finalizeEvent } from 'nostr-tools'
import { BunkerSigner, parseBunkerInput, createNostrConnectURI, toBunkerURL } from 'nostr-tools/nip46'
import { SimplePool } from 'nostr-tools/pool'
import { ResilientNip46Pool } from '@/core/nostr/resilientPool'
import type { EventTemplate, Filter, NostrEvent } from 'nostr-tools'
import { bytesToHex, hexToBytes } from 'nostr-tools/utils'
import { sharedPool } from '@/core/nostr/pool'
import { sanitizeUserRelays } from '@/core/nostr/relayHints'
import { isAcceptedEvent } from '@/core/nostr/profileEvents'
import { useAuthStore } from '@/stores/auth.store'
import { BUNKER_URI_KEY, BUNKER_SECRET_KEY, BUNKER_PUBKEY_KEY } from '@/core/nostr/bunkerSessionKeys'

export interface NostrProfile {
  pubkey: string
  npub: string
  name?: string
  picture?: string
}

// Small, fast relay set for the post-login bootstrap (kind:0 profile + kind:10002
// relay list). purplepag.es specifically indexes exactly these two replaceable
// kinds; primal/damus/nos.lol give broad coverage and all connect + EOSE well
// under ~600ms (same fast-path rationale as REVIEW_READ_RELAYS in relays.ts).
// Deliberately NOT the project-wide relay set — the slow / often-unreachable
// relays that used to live here (nostr.cypherpunk.today, nostr.bitcoiner.social,
// nostr-pub.wellorder.net, offchain.pub, relay.snort.social) each cost up to
// ~3s of dead wait on the login path for no extra yield.
const META_RELAYS = [
  'wss://purplepag.es',
  'wss://relay.primal.net',
  'wss://relay.damus.io',
  'wss://nos.lol',
]

const USER_BOOTSTRAP_TIMEOUT_MS = 6000

type SubHandle = { close: (reason?: string) => void }

// Resolve as soon as the first event that passes isAcceptedEvent() (kind, author `expected.pubkey`,
// signature) arrives, then tear the subscription down — never block on the
// slower relays reaching EOSE (that per-relay ceiling was ~4.4s and dominated the
// old querySync path). Resolves null on all-relays-EOSE-with-nothing or the timeout.
//
// Author binding (2026-09-07 security audit, finding M6): a relay can
// ignore the `authors` filter and serve a validly-signed event for a DIFFERENT
// key. verifyEvent() only proves the signature is self-consistent, not that the
// event belongs to the user we asked about — so callers that act on the result
// (profile name/avatar, NIP-65 relay list) must pin the author and kind explicitly.
// A rejected event is ignored silently and the subscription keeps waiting.
function subscribeFirstEvent(relays: string[], filter: Filter, timeoutMs: number, expected: { kind: number; pubkey: string }): Promise<NostrEvent | null> {
  return new Promise(resolve => {
    const held: { sub?: SubHandle } = {}
    let done = false
    const finish = (ev: NostrEvent | null) => {
      if (done) return
      done = true
      clearTimeout(timer)
      try { held.sub?.close() } catch { /* already closed */ }
      resolve(ev)
    }
    const timer = setTimeout(() => finish(null), timeoutMs)
    held.sub = sharedPool.subscribeMany(relays, filter, {
      onevent: (ev: NostrEvent) => {
        if (!isAcceptedEvent(ev, expected.kind, expected.pubkey)) return
        finish(ev)
      },
      oneose: () => finish(null),
      onclose: () => finish(null),
    })
  })
}

function parseProfileMeta(content: string): { name?: string; picture?: string } {
  try {
    const meta = JSON.parse(content) as { display_name?: unknown; name?: unknown; picture?: unknown }
    const result: { name?: string; picture?: string } = {}
    // Only strings: kind:0 content is anyone's JSON, a number or object here would crash a render.
    const nameVal = typeof meta.display_name === 'string' && meta.display_name ? meta.display_name : meta.name
    if (typeof nameVal === 'string') result.name = nameVal
    if (typeof meta.picture === 'string') result.picture = meta.picture
    return result
  } catch { return {} }
}

// NIP-65: unmarked r-tags = both read+write, t[2]==='read'/'write' = one side only.
function parseNip65Tags(tags: string[][]): { read: string[]; write: string[] } {
  const pick = (side: 'read' | 'write') => tags
    .filter(t => t[0] === 'r' && (!t[2] || t[2] === side))
    .map(t => t[1])
    .filter((r): r is string => Boolean(r))
  return { read: pick('read'), write: pick('write') }
}

// NIP-17: a kind 10050 event lists the user's DM inbox relays as ["relay", url] tags. Same filter and cap as the
// user's NIP-65 relays (wss only, public host, no credentials, de-duplicated, MAX_USER_RELAYS).
export function parseDmRelayTags(tags: string[][]): string[] {
  return sanitizeUserRelays(tags.filter(t => t[0] === 'relay').map(t => t[1]).filter((r): r is string => typeof r === 'string'))
}

export async function fetchNostrProfile(pubkey: string, extraRelays?: string[]): Promise<{ name?: string; picture?: string }> {
  const own = sanitizeUserRelays(extraRelays)
  const relays = own.length > 0
    ? [...new Set([...META_RELAYS, ...own])]
    : META_RELAYS
  const event = await subscribeFirstEvent(relays, { kinds: [0], authors: [pubkey], limit: 1 }, USER_BOOTSTRAP_TIMEOUT_MS, { kind: 0, pubkey })
  return event ? parseProfileMeta(event.content) : {}
}

// Module-level guard so the two triggers for a bootstrap (the login call path
// and useUserRelays mounting) never open two parallel subscriptions.
let bootstrapInFlight: string | null = null

// One subscription for BOTH the kind:0 profile and the kind:10002 relay list,
// instead of the old two separate waves (loginWith* profile fetch + a distinct
// useUserRelays kind:10002 fetch). Fills name/avatar via updateProfileMeta() and
// the relay list via setNip65Relays() as each arrives; closes on first-of-each,
// all-EOSE, or timeout. Returns a disposer for the effect cleanup.
export function bootstrapUserData(pubkey: string): () => void {
  const noop = () => {}
  if (bootstrapInFlight === pubkey) return noop
  const auth = useAuthStore.getState()
  if (auth.nip65Relays !== null && auth.dmRelays !== null && auth.profile?.pubkey === pubkey) return noop
  bootstrapInFlight = pubkey

  const held: { sub?: SubHandle } = {}
  let gotProfile = false
  let gotRelays = false
  let gotDm = false
  let dmRelays: string[] = []
  let closed = false

  // `settle` is true when the subscription ran its course (all found, all-EOSE, timeout, close) and false for the
  // disposer. The kind 10050 result (the list, or [] when there is none) is written to the store only here, so
  // `dmRelays !== null` means "this bootstrap is done" — the once-per-login notification refresh waits for that.
  const finish = (settle: boolean) => {
    if (closed) return
    closed = true
    clearTimeout(timer)
    try { held.sub?.close() } catch { /* already closed */ }
    if (bootstrapInFlight === pubkey) bootstrapInFlight = null
    if (settle && stillCurrent()) useAuthStore.getState().setDmRelays(dmRelays)
  }
  const timer = setTimeout(() => finish(true), USER_BOOTSTRAP_TIMEOUT_MS)
  const stillCurrent = () => useAuthStore.getState().profile?.pubkey === pubkey

  held.sub = sharedPool.subscribeMany(META_RELAYS, { kinds: [0, 10002, 10050], authors: [pubkey] }, {
    onevent: (ev: NostrEvent) => {
      if (ev.kind !== 0 && ev.kind !== 10002 && ev.kind !== 10050) return
      // M6 (2026-09-07 security audit): a hostile relay in META_RELAYS can ignore
      // the `authors` filter and return a validly-signed kind:0 / kind:10002 for a
      // DIFFERENT pubkey. verifyEvent() does not bind the event to `pubkey`. Acting
      // on such an event would let the relay set the victim's displayed name/avatar
      // and — the real damage — swap in an attacker-controlled NIP-65 relay list,
      // redirecting the victim's outbound watchlist/DM traffic. Drop it.
      if (!isAcceptedEvent(ev, ev.kind, pubkey)) return
      if (!stillCurrent()) { finish(false); return }
      if (ev.kind === 0 && !gotProfile) {
        gotProfile = true
        const meta = parseProfileMeta(ev.content)
        if (meta.name !== undefined || meta.picture !== undefined) {
          useAuthStore.getState().updateProfileMeta(pubkey, meta)
        }
      } else if (ev.kind === 10002 && !gotRelays) {
        gotRelays = true
        const { read, write } = parseNip65Tags(ev.tags)
        if (read.length > 0 || write.length > 0) {
          useAuthStore.getState().setNip65Relays({ read, write })
          // Rare fallback: profile absent from the shared relays but the user
          // just told us their own — one more non-blocking look there.
          if (!gotProfile && read.length > 0) {
            void fetchNostrProfile(pubkey, read).then(m => {
              if (stillCurrent() && (m.name !== undefined || m.picture !== undefined)) {
                useAuthStore.getState().updateProfileMeta(pubkey, m)
              }
            })
          }
        }
      } else if (ev.kind === 10050 && !gotDm) {
        // Same author binding as above (isAcceptedEvent ran for every kind): a relay cannot hand us a DM relay list
        // of another pubkey. The first accepted event wins.
        gotDm = true
        dmRelays = parseDmRelayTags(ev.tags)
      }
      if (gotProfile && gotRelays && gotDm) finish(true)
    },
    oneose: () => finish(true),
    onclose: () => finish(true),
  })

  return () => finish(false)
}

export function isNip07Available(): boolean {
  return typeof window !== 'undefined' && window.nostr !== undefined
}

// Best-effort classification of the active signer, for diagnostic logging only.
// Bunker AND nsec both install a window.nostr shim too, so both must be
// checked before falling back to "a real nip-07 extension is present".
export function detectLoginMethod(): 'bunker' | 'nip-07' | 'nsec' {
  if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(BUNKER_PUBKEY_KEY)) return 'bunker'
  if (activeNsecPrivkey !== null) return 'nsec'
  if (typeof window !== 'undefined' && window.nostr !== undefined) return 'nip-07'
  return 'nsec'
}

export async function loginWithNip07(): Promise<NostrProfile> {
  if (!isNip07Available()) {
    throw new Error('NIP-07 extension not available')
  }
  const pubkey = await window.nostr!.getPublicKey()
  const npub = nip19.npubEncode(pubkey)
  // Return the moment we have the pubkey — the navbar shows the logged-in state
  // immediately (short npub as the name fallback). Name, avatar and the NIP-65
  // relay list are filled in afterwards by bootstrapUserData(), triggered from
  // useUserRelays once the auth store holds this pubkey.
  return { pubkey, npub }
}

export async function loginWithNsec(input: string): Promise<NostrProfile> {
  let privkeyBytes: Uint8Array
  if (input.startsWith('nsec1')) {
    const decoded = nip19.decode(input)
    if (decoded.type !== 'nsec') throw new Error('Invalid nsec key')
    privkeyBytes = decoded.data as Uint8Array
  } else if (/^[0-9a-f]{64}$/i.test(input)) {
    privkeyBytes = hexToBytes(input)
  } else {
    throw new Error('Enter a valid nsec1... key or 64-char hex private key')
  }
  const pubkeyHex = nostrGetPublicKey(privkeyBytes)
  installNsecShim(privkeyBytes, pubkeyHex)
  const npub = nip19.npubEncode(pubkeyHex)
  return { pubkey: pubkeyHex, npub }
}

// ── nsec session (in-memory signing) ────────────────────────────

// The derived private key is held in memory for the session so this app can
// sign events on the user's behalf (notifications, watchlist sync, reviews).
// Module-scope only — NEVER written to sessionStorage/localStorage/IndexedDB —
// so it does not survive a page reload, and is explicitly zeroed on logout via
// removeNsecShim(). installNsecShim() holds the exact same Uint8Array instance
// passed in (no copy), so zeroing it here invalidates every closure that
// captured it, without needing to track/duplicate the key material elsewhere.
let activeNsecPrivkey: Uint8Array | null = null
// Saved NIP-07 extension reference so it can be restored on logout (same
// distinction installBunkerShim/removeBunkerShim make below).
let originalNostrForNsec: Window['nostr'] | undefined = undefined

function installNsecShim(privkeyBytes: Uint8Array, pubkeyHex: string): void {
  if (typeof window === 'undefined') return
  if (window.nostr !== undefined) {
    if (window.nostr.__mintradarShim) {
      forceTeardownExistingShim()
    } else {
      originalNostrForNsec = window.nostr
    }
  }
  activeNsecPrivkey = privkeyBytes
  window.nostr = {
    __mintradarShim: true,
    getPublicKey: async () => pubkeyHex,
    signEvent: async (event: object) => finalizeEvent(event as EventTemplate, privkeyBytes),
    nip44: {
      encrypt: async (pubkey: string, plaintext: string) => {
        const conversationKey = nip44.getConversationKey(privkeyBytes, pubkey)
        return nip44.encrypt(plaintext, conversationKey)
      },
      decrypt: async (pubkey: string, ciphertext: string) => {
        const conversationKey = nip44.getConversationKey(privkeyBytes, pubkey)
        return nip44.decrypt(ciphertext, conversationKey)
      },
    },
    nip04: {
      encrypt: async () => { throw new Error('NIP-04 not supported for nsec login') },
      decrypt: async () => { throw new Error('NIP-04 not supported for nsec login') },
    },
  }
}

// True while an nsec key is held in memory. False after a page reload (the key
// is never persisted) — used by the auth store to drop a stale nsec session.
export function hasActiveNsecKey(): boolean {
  return activeNsecPrivkey !== null
}

export function removeNsecShim(): void {
  if (activeNsecPrivkey === null) return
  activeNsecPrivkey.fill(0)
  activeNsecPrivkey = null
  if (typeof window !== 'undefined') {
    if (originalNostrForNsec !== undefined) {
      window.nostr = originalNostrForNsec
      originalNostrForNsec = undefined
    } else {
      delete window.nostr
    }
  }
}

// ── NIP-46 bunker session ──────────────────────────────────────

// Ephemeral client key for the NIP-46 session — NOT the user's identity key.
// Lives only in sessionStorage; cleared on logout or tab close.
let activeBunkerSigner: BunkerSigner | null = null
// The QR pairing flow runs on its own disposable SimplePool (not the app's
// sharedPool, which must never be destroyed). Once a pairing succeeds the pool
// is handed to the live signer and kept here so logout can close its sockets.
let activeBunkerPool: SimplePool | null = null
// Saved NIP-07 extension reference so it can be restored on logout
let originalNostr: Window['nostr'] | undefined = undefined

// BUNKER_*_KEY: in bunkerSessionKeys.ts, so startup can check for a stored session without loading this module.

const NIP46_RELAYS = ['wss://relay.damus.io', 'wss://nos.lol', 'wss://relay.primal.net', 'wss://relay.snort.social', 'wss://nostr.bitcoiner.social', 'wss://nostr.cypherpunk.today']

// bunker:// paste is a pure relay round-trip → 30s. The QR flow additionally
// waits for a human to pick up their phone, open the signer app, scan and
// approve, so it gets a longer budget.
const BUNKER_CONNECT_TIMEOUT_MS = 30_000
const QR_PAIRING_TIMEOUT_MS = 120_000

// NIP-46 `onauth`: the remote signer sends an approval URL and nostr-tools hands
// it straight through — no validation. A malicious or compromised bunker could
// return a phishing URL, a `javascript:`/`data:` URL, or (without noopener) one
// that reverse-tabnabs the MintRadar tab via window.opener. So: only ever open
// an https:// URL, and always with noopener,noreferrer. (2026-09-07 audit, L3.)
// Exported for unit testing.
export function openRemoteSignerAuthUrl(url: unknown): void {
  if (typeof url === 'string' && /^https:\/\//i.test(url)) {
    window.open(url, '_blank', 'noopener,noreferrer')
  } else {
    console.warn('[nip46] ignoring non-https auth URL from remote signer')
  }
}

function installBunkerShim(signer: BunkerSigner, pubkeyHex: string): void {
  if (typeof window === 'undefined') return
  if (window.nostr !== undefined) {
    if (window.nostr.__mintradarShim) {
      forceTeardownExistingShim()
    } else {
      originalNostr = window.nostr
    }
  }
  activeBunkerSigner = signer
  window.nostr = {
    __mintradarShim: true,
    getPublicKey: async () => pubkeyHex,
    signEvent: (event: object) =>
      signer.signEvent(event as EventTemplate) as Promise<object>,
    nip44: {
      encrypt: (pubkey: string, plaintext: string) => signer.nip44Encrypt(pubkey, plaintext),
      decrypt: (pubkey: string, ciphertext: string) => signer.nip44Decrypt(pubkey, ciphertext),
    },
    nip04: {
      encrypt: async () => { throw new Error('NIP-04 not supported by remote signer') },
      decrypt: async () => { throw new Error('NIP-04 not supported by remote signer') },
    },
  }
}

export function removeBunkerShim(): void {
  if (activeBunkerSigner === null) return
  if (typeof window !== 'undefined') {
    if (originalNostr !== undefined) {
      window.nostr = originalNostr
      originalNostr = undefined
    } else {
      delete window.nostr
    }
  }
  activeBunkerSigner.close().catch(() => {})
  activeBunkerSigner = null
  activeBunkerPool?.destroy()
  activeBunkerPool = null
  sessionStorage.removeItem(BUNKER_URI_KEY)
  sessionStorage.removeItem(BUNKER_SECRET_KEY)
  sessionStorage.removeItem(BUNKER_PUBKEY_KEY)
}

// Called by installNsecShim/installBunkerShim when window.nostr is already a
// still-live MintRadar shim (marked __mintradarShim) from a different,
// incomplete login flow — e.g. a bunker/QR pairing still in flight when an
// nsec login is submitted. Actively tears down whichever shim is live
// instead of capturing it as `original`, so it can never be resurrected via
// removeNsecShim()/removeBunkerShim() restoring it after logout.
function forceTeardownExistingShim(): void {
  if (activeNsecPrivkey !== null) {
    activeNsecPrivkey.fill(0)
    activeNsecPrivkey = null
    originalNostrForNsec = undefined
  }
  if (activeBunkerSigner !== null) {
    activeBunkerSigner.close().catch(() => {})
    activeBunkerSigner = null
    activeBunkerPool?.destroy()
    activeBunkerPool = null
    originalNostr = undefined
    sessionStorage.removeItem(BUNKER_URI_KEY)
    sessionStorage.removeItem(BUNKER_SECRET_KEY)
    sessionStorage.removeItem(BUNKER_PUBKEY_KEY)
  }
  if (typeof window !== 'undefined') delete window.nostr
}

// Amber answers a `connect` whose secret it does not know with the bare text "invalid secret" (or "no secret"
// for a blank one; EventNotificationConsumer.kt). A connection that was created by pairing a nostrconnect:// link is
// stored without a bunker secret, so the bunker:// link Amber shows for it carries none (or none a NEW client
// may use) and is rejected until the bunker is reset in Amber. Say that instead of the bare signer text.
// Only the presence of a secret is reported, never its value. Any other error is returned unchanged.
export function explainRejectedBunkerSecret(err: unknown, linkHasSecret: boolean): unknown {
  if (!(err instanceof Error)) return err
  const text = err.message.trim().toLowerCase()
  if (text !== 'invalid secret' && text !== 'no secret') return err
  return new Error(linkHasSecret
    ? 'The signer does not accept the secret in this bunker link (it is unknown or already used). Create a new bunker link in your signer (in Amber: reset the bunker) and paste that one, or use the QR code.'
    : 'This bunker link contains no secret, and the signer only accepts a link with one. Create a new bunker link in your signer (in Amber: reset the bunker) and paste that one, or use the QR code.')
}

export async function loginWithBunker(bunkerInput: string): Promise<NostrProfile> {
  const clientSecretKey = generateSecretKey()
  const bp = await parseBunkerInput(bunkerInput)
  if (!bp) throw new Error('Invalid bunker URI or NIP-05 identifier')
  const signer = BunkerSigner.fromBunker(clientSecretKey, bp, {
    onauth: openRemoteSignerAuthUrl,
  })
  try {
    await Promise.race([
      signer.connect(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Connection timeout — bunker relay did not respond within 30 seconds')), BUNKER_CONNECT_TIMEOUT_MS)),
    ])
  } catch (err) {
    throw explainRejectedBunkerSecret(err, !!bp.secret)
  }
  const pubkeyHex = await Promise.race([
    signer.getPublicKey(),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Remote signer did not return a public key within 30 seconds')), BUNKER_CONNECT_TIMEOUT_MS)),
  ])
  installBunkerShim(signer, pubkeyHex)
  // Store canonical bunker:// URL so restore never needs a network lookup
  sessionStorage.setItem(BUNKER_URI_KEY, toBunkerURL(bp))
  sessionStorage.setItem(BUNKER_SECRET_KEY, bytesToHex(clientSecretKey))
  sessionStorage.setItem(BUNKER_PUBKEY_KEY, pubkeyHex)
  const npub = nip19.npubEncode(pubkeyHex)
  return { pubkey: pubkeyHex, npub }
}

// Amber <= v6.6.9 can publish the connect ack before its listening subscription
// for the new connection is registered, so an immediate get_public_key (an
// ephemeral kind 24133 event) can be dropped by the relay (see the comment in
// upstream Amber BunkerRequestUtils, fixed after v6.6.9). Re-send it every
// GPK_RETRY_MS until one answer (or a terminal error) arrives or the pairing is aborted.
// The identity is ONLY ever taken from a get_public_key answer, never from the
// signer event's pubkey. Exported for unit testing.
//
// A TRANSIENT failure of one attempt (isTransientSignerError) does not end the
// login: the schedule (now, then every GPK_RETRY_MS) simply goes on, bounded by the
// owner's abort signal (the 2-minute pairing deadline, cancel). Any other error is
// TERMINAL and ends it at once. Only get_public_key is ever re-sent here.
export const GPK_RETRY_MS = 8_000

// nostr-tools (2.25.x, nip46.js) failures after which a NEW get_public_key can still succeed:
//  - `failed to send "<method>" to any relay: …` — no relay took the request (connection failure
//    or publish timeout, typically right after the browser returns from the background); the
//    next request opens fresh relay connections.
//  - `timeout after <ms>ms waiting for "<method>"` — nostr-tools gives up on ONE request after 30 s;
//    later requests of the schedule are independent and may still be answered.
//  - `subscription to the remote signer was closed` — the signer's subscription closed; the signer
//    object stays open and sendRequest() re-creates the subscription for the next request. (With
//    ResilientNip46Pool this only surfaces when the pool is torn down, i.e. when the login ends anyway.)
// Everything else is terminal: `this signer is not open anymore…`, `…signer was closed`, the signer's
// own error text (incl. a user rejection; no nostr-tools prefix), `…requires auth … no onauth()`,
// `…response has neither result nor error`, and AbortError. A signer's own error text that happened to
// start with one of these prefixes would only cost retries until the same deadline.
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

export function requestPubkeyWithRetry(
  signer: Pick<BunkerSigner, 'getPublicKey'>,
  signal: AbortSignal,
  intervalMs = GPK_RETRY_MS,
): Promise<string> {
  return new Promise((resolve, reject) => {
    let done = false
    const finish = (fn: () => void) => {
      if (done) return
      done = true
      clearInterval(timer)
      signal.removeEventListener('abort', onAbort)
      fn()
    }
    const onAbort = () => finish(() => reject(new DOMException('Pairing cancelled', 'AbortError')))
    const attempt = () => {
      if (done) return
      signer.getPublicKey().then(
        pk => finish(() => resolve(pk)),
        (err: unknown) => {
          if (isTransientSignerError(err)) return // the next tick sends a new request; the abort signal bounds it
          finish(() => reject(err))
        },
      )
    }
    const timer = setInterval(attempt, intervalMs)
    if (signal.aborted) { onAbort(); return }
    signal.addEventListener('abort', onAbort)
    attempt()
  })
}

// Builds a fresh client-initiated nostrconnect:// URI plus its ephemeral client
// key. Exported so the URI-shape invariants (secret entropy, relay set, name)
// can be unit-tested without touching the network.
export function buildNostrConnectURI(): { uri: string; clientSecretKey: Uint8Array } {
  const clientSecretKey = generateSecretKey()
  const clientPubkey = nostrGetPublicKey(clientSecretKey)
  // Full 32-byte random secret (NIP-46 puts no length cap on it; BunkerSigner
  // only does an exact string compare against the signer's ack).
  const secret = bytesToHex(generateSecretKey())
  const uri = createNostrConnectURI({ clientPubkey, relays: NIP46_RELAYS, secret, name: 'MintRadar' })
  return { uri, clientSecretKey }
}

// Initiates a client-initiated nostrconnect:// pairing flow (QR scanned by a
// mobile signer app). Returns the URI to display as QR and a promise that
// resolves once the signer connects back.
export const PAIRING_CONNECTION_LOST = 'PairingConnectionLost'
export const PAIRING_CONNECTION_LOST_MESSAGE = 'Lost the connection to the pairing relays before your signer answered (this can happen when the browser is in the background). Get a new link and try again.'
export type PairingStage = 'awaiting-signer' | 'awaiting-pubkey'

export function initBunkerQR(onStage?: (stage: PairingStage) => void): {
  uri: string
  loginPromise: Promise<NostrProfile>
  cancel: () => void
  /** Epoch ms when the pairing gives up (the 2-minute timeout), for the countdown in the login modal. */
  deadline: number
  /** True while at least one pairing relay has an open connection (shown as "Connected to relay"). */
  relayConnected: () => boolean
} {
  const { uri, clientSecretKey } = buildNostrConnectURI()
  const abortCtrl = new AbortController()
  let timeoutId: ReturnType<typeof setTimeout> | undefined

  // Dedicated pool for this attempt so cancel()/timeout can close every socket
  // it opened. On success the live signer takes ownership (see `handedOff`).
  const pairingPool = new ResilientNip46Pool()
  let handedOff = false
  const disposePool = () => { if (!handedOff) pairingPool.destroy() }
  const deadline = Date.now() + QR_PAIRING_TIMEOUT_MS
  const relayConnected = (): boolean => {
    const status = typeof pairingPool.listConnectionStatus === 'function' ? pairingPool.listConnectionStatus() : null
    if (!status) return false
    for (const open of status.values()) if (open) return true
    return false
  }

  const rawSigner = BunkerSigner.fromURI(
    clientSecretKey,
    uri,
    // skipSwitchRelays: Amber answers switch_relays with its own default relays and
    // moves its listener there, while nostr-tools only waits 1s for that answer
    // before sending get_public_key on the OLD relays (Amber EventNotificationConsumer
    // SWITCH_RELAYS branch; nostr-tools nip46 fromURI). Stay on the URI's relays.
    { onauth: openRemoteSignerAuthUrl, pool: pairingPool, skipSwitchRelays: true },
    abortCtrl.signal
  )
  // If the timeout wins the race below, fromURI still rejects on abort — keep
  // that from surfacing as an unhandled rejection.
  rawSigner.catch(() => {})
  // nostr-tools rejects with "subscription closed before connection was established." both
  // when WE closed it (cancel/timeout → abort) and when every pairing relay dropped (no
  // auto-reconnect in SimplePool). Tell the two apart: our own abort is an AbortError the UI
  // ignores; a genuine drop is a typed, actionable error (it used to be swallowed by the UI,
  // leaving the modal waiting forever with the 2-minute timer already cleared).
  const signerOrLost = rawSigner.catch((err: unknown) => {
    if (abortCtrl.signal.aborted) throw new DOMException('Pairing cancelled', 'AbortError')
    if (err instanceof Error && err.message.includes('subscription closed')) {
      const lost = new Error(PAIRING_CONNECTION_LOST_MESSAGE)
      lost.name = PAIRING_CONNECTION_LOST
      throw lost
    }
    throw err
  })
  onStage?.('awaiting-signer')

  // The timeout bounds the WHOLE flow (connect-ack + get_public_key), not just
  // the ack: a signer that acks but never answers get_public_key (e.g. Amber
  // closing after approval) used to leave the QR modal waiting forever.
  const loginPromise = Promise.race([
    signerOrLost.then(async signer => {
    // The pairing can be cancelled (Cancel button / modal close → cancel()) or
    // time out in the very tick the signer's connect-ack resolved this promise.
    // Promise.race would still hand us the resolved signer — and installing the
    // window.nostr shim + writing the bunker credentials to sessionStorage here
    // would leave a live signer and silently re-log the user in on the next page
    // load, after they believed they'd backed out. So bail on an aborted signal
    // (re-checked after every await), tearing the signer down and committing NO
    // state. (2026-09-07 security audit, L2.)
    const bailIfAborted = async (): Promise<boolean> => {
      if (!abortCtrl.signal.aborted) return false
      try { await signer.close() } catch { /* already down */ }
      // handedOff is still false → disposePool() in .finally destroys the pool.
      return true
    }
    if (await bailIfAborted()) throw new DOMException('Pairing cancelled', 'AbortError')
    onStage?.('awaiting-pubkey')

    let pubkeyHex: string
    try {
      pubkeyHex = await requestPubkeyWithRetry(signer, abortCtrl.signal)
    } catch (err) {
      try { await signer.close() } catch { /* already down */ }
      throw err
    }
    if (await bailIfAborted()) throw new DOMException('Pairing cancelled', 'AbortError')

    // Commit — past this point the live signer owns the pool and the session.
    handedOff = true
    activeBunkerPool = pairingPool
    installBunkerShim(signer, pubkeyHex)
    // Derive canonical bunker:// from signer.bp so restore doesn't reuse a one-time URI
    sessionStorage.setItem(BUNKER_URI_KEY, toBunkerURL(signer.bp))
    sessionStorage.setItem(BUNKER_SECRET_KEY, bytesToHex(clientSecretKey))
    sessionStorage.setItem(BUNKER_PUBKEY_KEY, pubkeyHex)
    const npub = nip19.npubEncode(pubkeyHex)
    return { pubkey: pubkeyHex, npub }
    }),
    new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        // Still without any relay at the deadline → the actionable connection error, not a generic timeout.
        const lostConnection = pairingPool.isDisconnected()
        abortCtrl.abort()
        if (lostConnection) {
          const lost = new Error(PAIRING_CONNECTION_LOST_MESSAGE)
          lost.name = PAIRING_CONNECTION_LOST
          reject(lost)
        } else {
          reject(new Error('Pairing timed out — signer did not finish connecting within 2 minutes. Refresh the QR and try again.'))
        }
      }, QR_PAIRING_TIMEOUT_MS)
    }),
  ]).finally(() => {
    if (timeoutId !== undefined) clearTimeout(timeoutId)
    disposePool()
  })

  return {
    uri,
    loginPromise,
    deadline,
    relayConnected,
    cancel: () => {
      if (timeoutId !== undefined) clearTimeout(timeoutId)
      abortCtrl.abort()
      disposePool()
    },
  }
}

// Restores a bunker session after a page refresh.
// Installs the window.nostr shim synchronously with the stored pubkey,
// then re-establishes the relay subscription in the background.
export async function restoreBunkerSession(): Promise<void> {
  const storedUri = sessionStorage.getItem(BUNKER_URI_KEY)
  const secretHex = sessionStorage.getItem(BUNKER_SECRET_KEY)
  const storedPubkey = sessionStorage.getItem(BUNKER_PUBKEY_KEY)
  if (!storedUri || !secretHex || !storedPubkey) return
  try {
    const clientSecretKey = hexToBytes(secretHex)
    const bp = await parseBunkerInput(storedUri)
    if (!bp) throw new Error('Invalid stored bunker URI')
    // Logged out while this was loading or parsing (logout clears the keys): install nothing.
    if (sessionStorage.getItem(BUNKER_PUBKEY_KEY) !== storedPubkey) return
    const pool = new ResilientNip46Pool()
    const signer = BunkerSigner.fromBunker(clientSecretKey, bp, {
      onauth: openRemoteSignerAuthUrl,
      pool,
    })
    // Optimistic restore: shim installed before connect() resolves to allow
    // synchronous window.nostr access on page refresh. If connect() fails,
    // M-1 fix ensures auth store is cleared and user is logged out cleanly.
    installBunkerShim(signer, storedPubkey)
    activeBunkerPool = pool // torn down with the session (removeBunkerShim / a newer login)
    // Reconnect relay subscription in background; clear session and log out if it fails
    // Only act if THIS restored signer is still the live one: a fresh login (QR/bunker/nsec)
    // meanwhile tears it down (its close() rejects this connect), and that rejection must not
    // remove the NEW shim/session or log the new login out. A late success needs nothing.
    void signer.connect().catch(() => {
      if (activeBunkerSigner !== signer) return
      removeBunkerShim()
      useAuthStore.getState().logout()
    })
  } catch {
    sessionStorage.removeItem(BUNKER_URI_KEY)
    sessionStorage.removeItem(BUNKER_SECRET_KEY)
    sessionStorage.removeItem(BUNKER_PUBKEY_KEY)
  }
}

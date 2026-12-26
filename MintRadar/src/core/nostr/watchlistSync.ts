import type { Filter, NostrEvent } from 'nostr-tools'
import { verifyEvent } from 'nostr-tools'
import { sharedPool } from '@/core/nostr/pool'
import { detectLoginMethod } from '@/core/nostr/client'
import { sanitizeUserRelays } from '@/core/nostr/relayHints'

// `relay.nostr.band` (confirmed dead — TIMEOUT on both WS connect and NIP-11, 2026-09-19
// audit + re-verified 2026-09-23), `pyramid.fiatjaf.com` (restricted_writes: true, connects
// but never yields events) and `nostr.lopp.social` (connects but 0 events) were removed
// 2026-09-23 — same three relays already dropped from REVIEW_PUBLISH_RELAYS for the same
// measured reasons (see relays.ts).
export const WATCHLIST_RELAYS = [
  'wss://relay.damus.io',
  'wss://nos.lol',
  'wss://relay.primal.net',
  'wss://relay.snort.social',
  'wss://offchain.pub',
  'wss://nostr-pub.wellorder.net',
  'wss://nostr.bitcoiner.social',
  'wss://nostr.mom',
  'wss://nostr.oxtr.dev',
  'wss://relay.mostr.pub',
  'wss://relay.noswhere.com',
  'wss://nostr.cypherpunk.today',
]

// The watchlist is app data (NIP-78, kind 30078, `d` = WATCHLIST_D), nip44-encrypted to the user. Until 2026-12-10 it
// was published as kind 10003, which NIP-51 defines as the user's Bookmarks list: every publish replaced the bookmarks
// other clients (Primal, Amethyst, Coracle) keep there, and a bookmark edit elsewhere replaced the watchlist (security
// audit run-5, finding 1). Now 30078 is the only kind ever published; 10003 is only READ, as a one-time migration
// source, and only when it is MintRadar's own shape (no tags, content decrypts to an array of strings).
export const WATCHLIST_KIND = 30078
export const WATCHLIST_D = 'mintradar:watchlist'
export const LEGACY_WATCHLIST_KIND = 10003

// Our fixed relays plus the user's own (NIP-65) ones, the latter limited to public wss:// hosts and the first 10
// (relayHints.ts) — the user's list in their account is not touched, only our connections are capped.
function mergeUserRelays(userRelays: string[] | null | undefined): string[] {
  const own = sanitizeUserRelays(userRelays)
  return own.length > 0 ? [...new Set([...WATCHLIST_RELAYS, ...own])] : WATCHLIST_RELAYS
}

export interface RemoteWatchlistResult {
  urls: string[]
  /**
   * true when the fetch could not be completed (no nip44 on the signer, relay timeout, decrypt/parse
   * failure, or every relay rejecting for a reason other than "no matching
   * event") — as opposed to a genuinely empty remote list. Lets the caller
   * show an error fallback instead of silently treating "couldn't sync" the
   * same as "user has nothing watched".
   */
  failed: boolean
  /** true when a list exists on the relays but the signer could not decrypt it (or its content is broken). */
  unreadable?: boolean
}

// SimplePool.querySync() resolves with [] when the connection was refused, exactly as for "nothing stored". Here the
// difference decides whether our list may replace the one on the relays, so the close reason is read: only a relay that
// finished the query counts as having answered.
const EOSE_CLOSE_REASON = 'closed automatically on eose' // nostr-tools SimplePool.subscribeEose
function queryRelay(relay: string, filter: Filter): Promise<NostrEvent[]> {
  return new Promise((resolve, reject) => {
    const events: NostrEvent[] = []
    sharedPool.subscribeManyEose([relay], filter, {
      onevent: e => { events.push(e) },
      onclose: closes => {
        const reason = closes[0]?.reason
        if (events.length > 0 || reason === EOSE_CLOSE_REASON) resolve(events)
        else reject(new Error(reason ?? 'closed'))
      },
    })
  })
}

// Overall ceiling for the remote fetch (unchanged from the old Promise.race
// timeout). Once the first valid event lands we only wait GRACE_AFTER_FIRST_MS
// more for a possibly-newer revision from a slower relay, so the common case
// stays well under the hard cap.
const MAX_WAIT_MS = 3000
const GRACE_AFTER_FIRST_MS = 1200

/**
 * "No list" is believed only when more than half of the relays really answered. A relay that refuses the connection is
 * then ignored (some always do); one that stays silent still means `failed`, except with `retry`, the second look before
 * a list is published after a failed sync: otherwise a new user could never sync while one relay hangs.
 */
export async function fetchRemoteWatchlist(pubkey: string, userWriteRelays?: string[] | null, opts: { retry?: boolean } = {}): Promise<RemoteWatchlistResult> {
  const pk = pubkey.slice(0, 8)
  const method = detectLoginMethod()

  if (!window.nostr?.nip44) {
    console.warn(`[watchlist-sync] no nip44 support on signer, skipping remote fetch (pubkey=${pk}, method=${method})`)
    // Nothing was read, so this is not "no list": reported as empty, a later publish could replace the saved list.
    return { urls: [], failed: true }
  }

  const nip44 = window.nostr.nip44
  const decrypt = (content: string) => nip44.decrypt(pubkey, content)
  const relays = mergeUserRelays(userWriteRelays)

  const total = relays.length
  const errors: unknown[] = []
  const current: NostrEvent[] = []
  const legacy: NostrEvent[] = []
  let currentAnswered = 0
  let legacyAnswered = 0
  let currentRefused = 0
  let legacyRefused = 0

  // Replaceable events: the authoritative copy is the one with the highest created_at. A lagging or malicious relay
  // can still hold an OLDER revision, and taking the first responder rolled the watchlist back for good (2026-09-07
  // security audit, finding M5). So events are COLLECTED across relays within the wait window and the newest is kept.
  // Only a kind 30078 event starts the short grace period: the legacy list is consulted only when every relay has
  // answered the 30078 query with nothing, so a slow relay can never make an old 10003 list win over a newer 30078.
  let sawFirstEvent = false
  let graceTimer: ReturnType<typeof setTimeout> | undefined
  let resolveWait: (() => void) | undefined
  const noteEvent = () => {
    if (sawFirstEvent) return
    sawFirstEvent = true
    graceTimer = setTimeout(() => resolveWait?.(), GRACE_AFTER_FIRST_MS)
  }
  // verifyEvent: signature self-consistent. pubkey === pubkey: the relay did not swap in someone else's event
  // (it can ignore the authors filter). kind and d are checked too: a relay can ignore those filters as well.
  const newestValid = (evs: NostrEvent[], ok: (e: NostrEvent) => boolean): NostrEvent | null => {
    const valid = evs.filter(e => verifyEvent(e) && e.pubkey === pubkey && !!e.content && ok(e))
    return valid.length === 0 ? null : valid.reduce((a, b) => (b.created_at > a.created_at ? b : a))
  }

  const queries = relays.flatMap(relay => [
    queryRelay(relay, { kinds: [WATCHLIST_KIND], authors: [pubkey], '#d': [WATCHLIST_D], limit: 1 })
      .then(evs => {
        currentAnswered++
        const e = newestValid(evs, x => x.kind === WATCHLIST_KIND && x.tags.some(t => t[0] === 'd' && t[1] === WATCHLIST_D))
        if (e) { current.push(e); noteEvent() }
      })
      .catch(err => { currentRefused++; errors.push(err) }),
    queryRelay(relay, { kinds: [LEGACY_WATCHLIST_KIND], authors: [pubkey], limit: 1 })
      .then(evs => {
        legacyAnswered++
        // MintRadar always published it with no tags; a list with tags is the user's real bookmarks.
        const e = newestValid(evs, x => x.kind === LEGACY_WATCHLIST_KIND && x.tags.length === 0)
        if (e) legacy.push(e)
      })
      .catch(err => { legacyRefused++; errors.push(err) }),
  ])

  let hardCap: ReturnType<typeof setTimeout> | undefined
  await new Promise<void>(resolve => {
    resolveWait = resolve
    hardCap = setTimeout(resolve, MAX_WAIT_MS)
    void Promise.allSettled(queries).then(() => resolve())
  }).finally(() => {
    if (graceTimer) clearTimeout(graceTimer)
    if (hardCap) clearTimeout(hardCap)
  })

  const newestOf = (evs: NostrEvent[]) => evs.reduce((a, b) => (b.created_at > a.created_at ? b : a))

  if (current.length > 0) {
    const newest = newestOf(current)
    const list = await decryptList(newest, decrypt, pk, method)
    if (list === 'undecryptable' || list === 'malformed') return { urls: [], failed: true, unreadable: true }
    if (list.length === 0) console.debug(`[watchlist-sync] remote list genuinely empty (pubkey=${pk}, method=${method})`)
    return { urls: list, failed: false }
  }

  const complete = (answered: number, refused: number) => answered * 2 > total && (opts.retry === true || answered + refused === total)

  if (!complete(currentAnswered, currentRefused)) {
    // Without these answers to the 30078 query, a newer list may exist on a relay that did not answer.
    console.warn(`[watchlist-sync] relay fetch incomplete after ${MAX_WAIT_MS}ms, ${currentAnswered}/${total} relays answered (pubkey=${pk}, method=${method})`, errors[0])
    return { urls: [], failed: true }
  }

  if (legacy.length > 0) {
    // One-time migration from the old kind 10003 list. Anything that is not MintRadar's own shape (a nip04 or
    // NIP-51 private bookmark list that does not decrypt to strings) is the user's bookmarks: ignored, not a failure.
    const list = await decryptList(newestOf(legacy), decrypt, pk, method)
    if (Array.isArray(list)) return { urls: list, failed: false }
    console.debug(`[watchlist-sync] kind ${LEGACY_WATCHLIST_KIND} is not a MintRadar watchlist (bookmarks), ignored (pubkey=${pk})`)
    return { urls: [], failed: false }
  }

  if (!complete(legacyAnswered, legacyRefused)) {
    console.warn(`[watchlist-sync] legacy list fetch incomplete, ${legacyAnswered}/${total} relays answered (pubkey=${pk}, method=${method})`, errors[0])
    return { urls: [], failed: true }
  }

  // Enough relays answered both queries and none held a matching event: genuinely empty.
  console.debug(`[watchlist-sync] remote list genuinely empty: no relay returned a watchlist (pubkey=${pk}, method=${method}, ${total} relays)`)
  return { urls: [], failed: false }
}

// Decrypts and parses a watchlist event. An array whose items are not ALL strings is not a watchlist (a NIP-51
// private bookmark list decrypts to an array of tag arrays).
async function decryptList(ev: NostrEvent, decrypt: (content: string) => Promise<string>, pk: string, method: string): Promise<string[] | 'undecryptable' | 'malformed'> {
  let decrypted: string
  try {
    decrypted = await decrypt(ev.content)
  } catch (decryptErr) {
    console.warn(`[watchlist-sync] decryption failed for event ${ev.id} (pubkey=${pk}, method=${method})`, decryptErr)
    return 'undecryptable'
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(decrypted)
  } catch (parseErr) {
    console.warn(`[watchlist-sync] malformed JSON payload in event ${ev.id} (pubkey=${pk}, method=${method})`, parseErr)
    return 'malformed'
  }
  if (!Array.isArray(parsed) || !parsed.every(u => typeof u === 'string')) return 'malformed'
  return parsed as string[]
}

export async function publishWatchlist(pubkey: string, mints: string[], userWriteRelays?: string[] | null): Promise<void> {
  if (!window.nostr?.nip44) return
  const relays = mergeUserRelays(userWriteRelays)
  try {
    const encrypted = await window.nostr.nip44.encrypt(pubkey, JSON.stringify(mints))
    // Always kind 30078 with our d tag, never 10003 (the user's NIP-51 bookmarks).
    const event = {
      kind: WATCHLIST_KIND,
      created_at: Math.floor(Date.now() / 1000),
      tags: [['d', WATCHLIST_D]],
      content: encrypted,
    }
    const signed = await window.nostr.signEvent(event) as NostrEvent
    // An extension can be switched to another account after login; its signature would replace THAT account's list.
    if (signed.pubkey !== pubkey) {
      console.warn('[watchlistSync] the signer uses a different account than the logged-in one, nothing published')
      return
    }
    const publishPromises = sharedPool.publish(relays, signed)
    publishPromises.forEach(p => p.catch(() => {}))
    await Promise.any(publishPromises).catch((err: unknown) => {
      console.warn('[watchlistSync] all relays rejected publish:', err)
    })
  } catch (err) {
    console.warn('[watchlistSync] publish failed:', err)
  }
}

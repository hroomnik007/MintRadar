/**
 * Stars added or removed while the login sync (useWatchlistSync Phase 1) is still running, or after it failed. The sync replaces the local
 * list with the one from the relays, so without this record a mint starred in those seconds was dropped again, and an
 * unstarred one came back. The sync applies the record on top of the list it loaded, then clears it
 * (after a failed sync: once a retry has read the relays, so an unstarred mint does not come back). Kept per account:
 * an edit of one user is never applied to the list of another.
 */
export type WatchlistEdit = 'add' | 'remove'

let owner: string | null = null
const edits = new Map<string, WatchlistEdit>()

export function recordWatchlistEdit(pubkey: string, url: string, edit: WatchlistEdit): void {
  if (owner !== pubkey) { edits.clear(); owner = pubkey }
  edits.set(url, edit)
}

export function watchlistEditsOf(pubkey: string): [url: string, edit: WatchlistEdit][] {
  return owner === pubkey ? [...edits] : []
}

export function clearWatchlistEdits(): void {
  edits.clear()
  owner = null
}

/** The edits as one string for the Dexie `meta` table: they must outlive a reload while nothing could be published. */
export function serializeWatchlistEdits(pubkey: string): string {
  return JSON.stringify({ pubkey, edits: watchlistEditsOf(pubkey) })
}

/** Takes stored edits back; an edit made since then on the same mint wins. Anything malformed or of another account is ignored. */
export function restoreWatchlistEdits(pubkey: string, stored: string | undefined): void {
  if (!stored) return
  try {
    const v = JSON.parse(stored) as { pubkey?: unknown; edits?: unknown }
    if (v.pubkey !== pubkey || !Array.isArray(v.edits)) return
    const newer = new Set(watchlistEditsOf(pubkey).map(([url]) => url))
    for (const e of v.edits as unknown[]) {
      if (!Array.isArray(e) || typeof e[0] !== 'string' || newer.has(e[0])) continue
      if (e[1] === 'add' || e[1] === 'remove') recordWatchlistEdit(pubkey, e[0], e[1])
    }
  } catch { /* not ours: ignored */ }
}

/**
 * Stars added or removed while the login sync (useWatchlistSync Phase 1) is still running. The sync replaces the local
 * list with the one from the relays, so without this record a mint starred in those seconds was dropped again, and an
 * unstarred one came back. The sync applies the record on top of the list it loaded, then clears it. Kept per account:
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

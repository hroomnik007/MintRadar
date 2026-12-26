import { useCallback, useEffect, useRef } from 'react'
import { useAuthStore } from '@/stores/auth.store'
import { useWatchlistStore } from '@/stores/watchlist.store'
import { useUserRelays } from '@/hooks/useUserRelays'
import { deriveUserRelays, waitForRelayLists } from '@/core/nostr/userRelayLists'
import { loadDb, whenBunkerRestored } from '@/core/nostr/lazy'
import { WATCHLIST_UNREADABLE_NOTICE } from '@/utils/tooltipTexts'
import { clearWatchlistEdits, restoreWatchlistEdits, serializeWatchlistEdits, watchlistEditsOf } from '@/stores/watchlistEdits'

// Runs on every page (AppShell), so the relay/signer/Dexie modules are loaded only once someone is logged in
// (src/core/nostr/lazy.ts): nothing here is in the initial bundle.
const loadWatchlistSync = () => import('@/core/nostr/watchlistSync')
const loadNotificationSubscription = () => import('@/core/nostr/notificationSubscription')

const WATCHLIST_OWNER_KEY = 'watchlistOwner'
const WATCHLIST_EDITS_KEY = 'watchlistEdits'

export function useWatchlistSync() {
  const profile = useAuthStore(s => s.profile)
  const mints = useWatchlistStore(s => s.mints)
  const loadFromDb = useWatchlistStore(s => s.loadFromDb)
  const setSyncStatus = useWatchlistStore(s => s.setSyncStatus)
  const { write: userWriteRelays } = useUserRelays()
  // Ref so Phase 1/2 always use the current relay list without re-triggering on relay changes.
  // Written in an effect (not during render) — this effect is declared first, so it runs
  // before Phase 1/2 effects within the same commit.
  const userWriteRelaysRef = useRef<string[] | null>(null)
  useEffect(() => {
    userWriteRelaysRef.current = userWriteRelays
  }, [userWriteRelays])

  const syncedForPubkey = useRef<string | null>(null)
  const isSyncing = useRef(false)
  // The account whose relay list has been read (or is known not to exist): only then may ours replace it.
  const mayReplaceFor = useRef<string | null>(null)
  const retryingFor = useRef<string | null>(null)
  const unreadableNoticeFor = useRef<string | null>(null)

  // Publishes the current list. After a failed sync the relays may hold a list we have not seen, and publishing would
  // replace it for good, so the relays are asked once more first and what they hold is merged in.
  const publishCurrent = useCallback(async (pubkey: string) => {
    const isStale = () => useAuthStore.getState().profile?.pubkey !== pubkey
    const { fetchRemoteWatchlist, publishWatchlist } = await loadWatchlistSync()
    if (isStale()) return
    if (mayReplaceFor.current === pubkey) {
      await publishWatchlist(pubkey, useWatchlistStore.getState().mints, userWriteRelaysRef.current)
      return
    }
    // Phase 2 also runs when a page only re-reads the list; without an own change there is nothing to send. A retry that
    // is already running sends the latest list when it ends.
    if (watchlistEditsOf(pubkey).length === 0 || retryingFor.current === pubkey) return
    retryingFor.current = pubkey
    try {
      const db = await loadDb()
      // Stored first: until the list is published, a reload must not lose the change to the next successful sync.
      const store = () => db.meta.put({ key: WATCHLIST_EDITS_KEY, value: serializeWatchlistEdits(pubkey) })
      if (isStale()) return
      await store()
      const remote = await fetchRemoteWatchlist(pubkey, userWriteRelaysRef.current, { retry: true })
      if (isStale()) return
      if (remote.failed) {
        await store() // with what changed meanwhile
        if (isStale()) return
        if (remote.unreadable && unreadableNoticeFor.current !== pubkey) {
          unreadableNoticeFor.current = pubkey
          useWatchlistStore.getState().pushNotice(WATCHLIST_UNREADABLE_NOTICE)
        }
        return // kept on this device; the next change asks again
      }
      for (const url of remote.urls) {
        if (isStale()) return
        const removed = watchlistEditsOf(pubkey).some(([u, edit]) => u === url && edit === 'remove')
        if (!removed && !(await db.watchlist.get(url))) {
          await db.watchlist.put({ url, addedAt: new Date(), notifyOnDown: false, notifyOnUp: false })
        }
      }
      if (isStale()) return
      mayReplaceFor.current = pubkey
      clearWatchlistEdits()
      await db.meta.delete(WATCHLIST_EDITS_KEY)
      setSyncStatus('done')
      await loadFromDb() // a new list in the store: Phase 2 publishes it
    } catch (err) {
      console.warn('sync: retry before publishing failed:', err)
    } finally {
      if (retryingFor.current === pubkey) retryingFor.current = null
    }
  }, [loadFromDb, setSyncStatus])

  // Reset ALL sync state on logout so the next login triggers a fresh sync
  useEffect(() => {
    if (!profile?.pubkey) {
      if (import.meta.env.DEV) { console.log('sync: logout detected — resetting all sync state') }
      syncedForPubkey.current = null
      isSyncing.current = false
      mayReplaceFor.current = null
      retryingFor.current = null
      unreadableNoticeFor.current = null
      setSyncStatus('pending')
    }
  }, [profile?.pubkey, setSyncStatus])

  // Phase 1: on login, fetch remote → replace Dexie → load into store
  useEffect(() => {
    const pubkey = profile?.pubkey
    if (!pubkey || syncedForPubkey.current === pubkey) return

    // Set isSyncing IMMEDIATELY (synchronously) before any async work
    // so Phase 2 is blocked from the moment this effect fires
    isSyncing.current = true
    mayReplaceFor.current = null
    setSyncStatus('pending')

    const doSync = async () => {
      // M4 (2026-09-07 security audit): `pubkey` is captured when this effect
      // fired. Every await below yields the event loop, and the user can log out
      // and a DIFFERENT user log in on the same device before it resumes. Writing
      // user A's remote watchlist into Dexie / the store — or letting Phase 2
      // re-publish it — while user B is now the active identity leaks A's private
      // list and republishes it as B's own watchlist event. Re-check the live auth
      // identity after every await and discard the result untouched if it changed.
      const isStale = () => useAuthStore.getState().profile?.pubkey !== pubkey

      try {
        // A remote-signer session restored at startup installs its window.nostr shim only after the client
        // module has loaded; the fetch below decrypts through it.
        await whenBunkerRestored()
        const [db, { fetchRemoteWatchlist }] = await Promise.all([loadDb(), loadWatchlistSync()])
        if (isStale()) { console.warn('sync: pubkey changed while loading — aborting before any Dexie write'); return }

        // Check if the Dexie data belongs to the current pubkey.
        // If a different user was previously logged in on this device, their Dexie
        // data must be cleared before loading — otherwise they'd see another user's mints.
        let dexieOwner: string | undefined
        try {
          const ownerEntry = await db.meta.get(WATCHLIST_OWNER_KEY)
          dexieOwner = ownerEntry?.value
        } catch { /* meta table not yet available on first run */ }

        if (isStale()) { console.warn('sync: pubkey changed mid-sync — aborting before any Dexie write'); return }

        if (dexieOwner !== pubkey) {
          if (import.meta.env.DEV) { console.log('sync: different owner in Dexie — clearing before load') }
          await db.watchlist.clear()
          await db.meta.delete(WATCHLIST_EDITS_KEY)
        } else {
          restoreWatchlistEdits(pubkey, (await db.meta.get(WATCHLIST_EDITS_KEY))?.value)
        }
        if (isStale()) { console.warn('sync: pubkey changed mid-sync — aborting'); return }

        if (import.meta.env.DEV) { console.log('sync: fetching watchlist (kind 30078, legacy 10003) from relays') }
        const { urls: remote, failed: remoteFetchFailed } = await fetchRemoteWatchlist(pubkey, userWriteRelaysRef.current)

        if (isStale()) {
          console.warn('sync: pubkey changed during fetchRemoteWatchlist — discarding result, no write/publish')
          return
        }
        if (import.meta.env.DEV) { console.log(`sync: decrypted ${remote.length} mints`, remote) }

        // Read before the replacement below, so a mint starred during the sync keeps its row.
        const existing = await db.watchlist.toArray()
        const existingByUrl = new Map(existing.map(e => [e.url, e]))
        if (remote.length > 0) {
          // Remote is authoritative for WHICH urls are watched, but notifyOnDown/
          // notifyOnUp, their server confirmation (notifyConfirmedAt) and addedAt are
          // local-only data never synced to Nostr — preserve them for urls that already
          // exist locally instead of resetting on every successful sync. New urls (not
          // previously in Dexie) start with notifications off, matching addMint().
          await db.watchlist.clear()
          await Promise.all(
            remote.map(url => {
              const prior = existingByUrl.get(url)
              return db.watchlist.put({
                url,
                addedAt: prior?.addedAt ?? new Date(),
                notifyOnDown: prior?.notifyOnDown ?? false,
                notifyOnUp: prior?.notifyOnUp ?? false,
                notifyOnMintMeltIssues: prior?.notifyOnMintMeltIssues ?? false,
                notifyOnVersionOutdated: prior?.notifyOnVersionOutdated ?? false,
                notifyOnNutLoss: prior?.notifyOnNutLoss ?? false,
                ...(prior?.notifyConfirmedAt ? { notifyConfirmedAt: prior.notifyConfirmedAt } : {}),
              })
            })
          )
          if (import.meta.env.DEV) { console.log('sync: written to Dexie') }
        } else {
          if (import.meta.env.DEV) { console.log('sync: no remote data — using existing Dexie state for this pubkey') }
        }

        // Stars set or removed while this sync was running (watchlistEdits.ts) win over the relay copy.
        for (const [url, edit] of watchlistEditsOf(pubkey)) {
          if (edit === 'remove') await db.watchlist.delete(url)
          else if (!(await db.watchlist.get(url))) {
            await db.watchlist.put(existingByUrl.get(url) ?? { url, addedAt: new Date(), notifyOnDown: false, notifyOnUp: false })
          }
        }
        if (isStale()) { console.warn('sync: pubkey changed while applying edits — aborting'); return }

        // Record ownership so a different pubkey on next login clears Dexie
        await db.meta.put({ key: WATCHLIST_OWNER_KEY, value: pubkey })

        await loadFromDb()

        if (isStale()) { console.warn('sync: pubkey changed before commit — not marking synced / not publishing'); return }

        syncedForPubkey.current = pubkey
        // Phase 2 was blocked while those edits were made, so send the merged list once here (after a failed fetch only
        // once a retry has read the relays, see publishCurrent).
        const edited = watchlistEditsOf(pubkey).some(([url, edit]) => remote.includes(url) !== (edit === 'add'))
        if (!remoteFetchFailed) {
          mayReplaceFor.current = pubkey
          clearWatchlistEdits()
          void db.meta.delete(WATCHLIST_EDITS_KEY)
        }
        if (edited) void publishCurrent(pubkey)
        setSyncStatus(remoteFetchFailed ? 'error' : 'done')
        if (import.meta.env.DEV) { console.log('sync: complete —', useWatchlistStore.getState().mints.length, 'mints in store') }

        // Best-effort: refresh server-side notification_subscriptions rows
        // (resets their 30-day retention clock) for every entry whose
        // notifications the server has confirmed as on. Non-blocking — failures are logged and
        // swallowed inside refreshAllSubscriptions itself.
        // First restore this account's settings from the server (account-wide source of truth),
        // then refresh. Runs once per login (guarded by syncedForPubkey above), never per render.
        void loadNotificationSubscription().then(async m => {
          await m.restoreServerSettings(isStale)
          if (isStale()) return
          // Wait (at most RELAY_LISTS_WAIT_MS) until the relay lists are loaded or known to be absent, so the
          // refresh does not go out first with the fixed fallback list; then read them fresh from the store.
          await waitForRelayLists()
          if (isStale()) return
          const { nip65Relays, dmRelays } = useAuthStore.getState()
          const { read, dm } = deriveUserRelays(nip65Relays, dmRelays)
          await m.refreshAllSubscriptions(read, dm)
        })
      } catch (err) {
        if (isStale()) { console.warn('sync: error after pubkey change — ignoring', err); return }
        console.warn('sync: error during Phase 1:', err)
        // Mark complete even on error to avoid getting stuck; Phase 2 can resume
        syncedForPubkey.current = pubkey
        setSyncStatus('error')
      } finally {
        // Only release the sync guard if this run still owns the active identity.
        // A newer login for a different pubkey has already synchronously set its
        // own isSyncing=true in the Phase 1 effect and manages its own lifecycle;
        // clearing it here (this run started for the OLD pubkey) would let that
        // newer run's Phase 2 publish race an incomplete sync.
        if (useAuthStore.getState().profile?.pubkey === pubkey) {
          isSyncing.current = false
        }
      }
    }

    void doSync()
  }, [profile?.pubkey, loadFromDb, setSyncStatus, publishCurrent])

  // Phase 2: publish current state to relays on any mint change,
  // but ONLY after sync has completed and is not currently running.
  // userWriteRelays is read from ref (not in deps) so NIP-65 relay list
  // resolving does not trigger an extra publish when mints haven't changed.
  useEffect(() => {
    const pubkey = profile?.pubkey
    if (!pubkey) return
    if (syncedForPubkey.current !== pubkey) return
    if (isSyncing.current) return
    if (import.meta.env.DEV) { console.log('sync: Phase 2 publishing', mints.length, 'mints to relays') }
    void publishCurrent(pubkey)
  }, [mints, profile?.pubkey, publishCurrent])
}

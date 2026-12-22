import { create } from 'zustand'
import { immer } from 'zustand/middleware/immer'
// Dexie is loaded on first use, not in the initial bundle (src/core/nostr/lazy.ts).
import { loadDb } from '@/core/nostr/lazy'
import { useAuthStore } from '@/stores/auth.store'
import { clearWatchlistEdits, recordWatchlistEdit, type WatchlistEdit } from '@/stores/watchlistEdits'

/**
 * 'pending' — Phase 1 sync (relay fetch + Dexie load) hasn't finished yet for
 * the current pubkey. Gates the Watchlist empty-state so it can't flash
 * before real data has had a chance to load — see useWatchlistSync.ts.
 * 'done' — sync finished (with or without remote data).
 * 'error' — sync finished but the remote relay fetch failed outright
 * (timeout / decrypt / connection errors), as opposed to genuinely finding
 * no watchlist event (kind 30078, or the legacy kind 10003 list).
 */
export type WatchlistSyncStatus = 'pending' | 'done' | 'error'

export interface WatchlistNotice { id: number; text: string }

let nextNoticeId = 1
const MAX_NOTICES = 3

interface WatchlistState {
  mints: string[]
  // Short dismissible notices shown by AppShell (e.g. a failed notification cancel on removal).
  notices: WatchlistNotice[]
  pushNotice: (text: string) => void
  dismissNotice: (id: number) => void
  isLoaded: boolean
  syncStatus: WatchlistSyncStatus
  setSyncStatus: (status: WatchlistSyncStatus) => void
  loadFromDb: () => Promise<void>
  addMint: (url: string) => Promise<void>
  removeMint: (url: string) => Promise<void>
  clearWatchlist: () => Promise<void>
  resetInMemory: () => void
  isWatching: (url: string) => boolean
}

export const useWatchlistStore = create<WatchlistState>()(
  immer((set, get) => {
  // Called before the first await of an edit, so the login sync sees every edit whose Dexie write its clear() may undo.
  const noteEdit = (url: string, edit: WatchlistEdit) => {
    const pubkey = useAuthStore.getState().profile?.pubkey
    if (pubkey && get().syncStatus === 'pending') recordWatchlistEdit(pubkey, url, edit)
  }
  return {
    mints: [],
    notices: [],
    isLoaded: false,
    syncStatus: 'pending',

    pushNotice: (text: string) => {
      set(state => {
        state.notices.push({ id: nextNoticeId++, text })
        if (state.notices.length > MAX_NOTICES) state.notices.shift()
      })
    },

    dismissNotice: (id: number) => {
      set(state => {
        state.notices = state.notices.filter(n => n.id !== id)
      })
    },

    setSyncStatus: (status: WatchlistSyncStatus) => {
      set(state => {
        state.syncStatus = status
      })
    },

    loadFromDb: async () => {
      const entries = await (await loadDb()).watchlist.toArray()
      set(state => {
        state.mints = entries.map(e => e.url)
        state.isLoaded = true
      })
    },

    addMint: async (url: string) => {
      if (!url.startsWith('http://') && !url.startsWith('https://')) {
        throw new TypeError('URL must start with http:// or https://')
      }
      noteEdit(url, 'add')
      const db = await loadDb()
      // Never overwrite an entry that already exists in Dexie: the in-memory list
      // can be empty right after login (a slow remote signer delays Phase 1's
      // loadFromDb), and a put() here would reset that mint's saved notification
      // flags and server confirmation to off.
      if (await db.watchlist.get(url)) {
        set(state => { if (!state.mints.includes(url)) state.mints.push(url) })
        return
      }
      await db.watchlist.put({
        url,
        addedAt: new Date(),
        // A newly watched mint starts with notifications OFF; the user turns them on deliberately
        // (that is what creates the server subscription).
        notifyOnDown: false,
        notifyOnUp: false,
      })
      set(state => {
        if (!state.mints.includes(url)) {
          state.mints.push(url)
        }
      })
    },

    removeMint: async (url: string) => {
      noteEdit(url, 'remove')
      await (await loadDb()).watchlist.delete(url)
      set(state => {
        state.mints = state.mints.filter(m => m !== url)
      })
    },

    clearWatchlist: async () => {
      await (await loadDb()).watchlist.clear()
      set(state => {
        state.mints = []
        state.isLoaded = false
      })
    },

    resetInMemory: () => {
      clearWatchlistEdits()
      set(state => {
        state.mints = []
        state.isLoaded = false
        state.syncStatus = 'pending'
      })
    },

    isWatching: (url: string) => {
      return get().mints.includes(url)
    },
  }
  })
)

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'

// ── Fake stores (real zustand, so selector subscriptions / getState / setState
//    all behave; only the persist middleware and I/O deps are replaced). Built
//    in vi.hoisted so the hoisted vi.mock factories below can reference them. ──
const stores = vi.hoisted(async () => {
  const { create } = await import('zustand')
  const { vi } = await import('vitest')
  const setSyncStatus = vi.fn()
  const loadFromDb = vi.fn(async () => {})
  const useAuthStore = create(() => ({
    profile: null as { pubkey: string } | null,
    // undefined = the fake store has no relay-list state: the refresh does not wait (see the relay-list test below)
    nip65Relays: undefined as { read: string[]; write: string[] } | null | undefined,
    dmRelays: undefined as string[] | null | undefined,
  }))
  const useWatchlistStore = create(() => ({ mints: [] as string[], loadFromDb, setSyncStatus }))
  return { useAuthStore, useWatchlistStore, setSyncStatus, loadFromDb }
})

vi.mock('@/stores/auth.store', async () => ({ useAuthStore: (await stores).useAuthStore }))
vi.mock('@/stores/watchlist.store', async () => ({ useWatchlistStore: (await stores).useWatchlistStore }))

// ── Mocked I/O ───────────────────────────────────────────────────────────────
const io = vi.hoisted(() => ({
  fetchRemoteWatchlist: vi.fn<(pk: string, relays: unknown) => Promise<{ urls: string[]; failed: boolean }>>(),
  publishWatchlist: vi.fn<(pk: string, mints: string[], relays: unknown) => Promise<void>>(async () => {}),
  refreshAllSubscriptions: vi.fn(async () => {}),
  dbMetaGet: vi.fn(async () => undefined as { value?: string } | undefined),
  dbMetaPut: vi.fn<(e: { key: string; value: string }) => Promise<void>>(async () => {}),
  dbWatchlistClear: vi.fn(async () => {}),
  dbWatchlistToArray: vi.fn(async () => [] as unknown[]),
  dbWatchlistGet: vi.fn(async () => undefined as unknown),
  dbWatchlistDelete: vi.fn<(url: string) => Promise<void>>(async () => {}),
  dbWatchlistPut: vi.fn<(e: { url: string }) => Promise<void>>(async () => {}),
}))

vi.mock('@/core/nostr/watchlistSync', () => ({
  fetchRemoteWatchlist: io.fetchRemoteWatchlist,
  publishWatchlist: io.publishWatchlist,
}))
vi.mock('@/hooks/useUserRelays', () => {
  const stable = { read: [] as string[], write: [] as string[] }
  return { useUserRelays: () => stable }
})
vi.mock('@/core/nostr/notificationSubscription', () => ({ refreshAllSubscriptions: io.refreshAllSubscriptions, restoreServerSettings: vi.fn(async () => ({ ok: true, updated: 0 })) }))
vi.mock('@/db', () => ({
  db: {
    meta: { get: io.dbMetaGet, put: io.dbMetaPut },
    watchlist: { clear: io.dbWatchlistClear, toArray: io.dbWatchlistToArray, put: io.dbWatchlistPut, get: io.dbWatchlistGet, delete: io.dbWatchlistDelete },
  },
}))

import { useWatchlistSync } from '@/hooks/useWatchlistSync'
import { clearWatchlistEdits, recordWatchlistEdit, watchlistEditsOf } from '@/stores/watchlistEdits'

const { useAuthStore, useWatchlistStore, setSyncStatus } = await stores
const { fetchRemoteWatchlist, publishWatchlist, dbMetaPut, dbWatchlistPut } = io

const PK_A = 'a'.repeat(64)
const PK_B = 'b'.repeat(64)

beforeEach(() => {
  vi.clearAllMocks()
  fetchRemoteWatchlist.mockReset()
  clearWatchlistEdits()
  useAuthStore.setState({ profile: null, nip65Relays: undefined, dmRelays: undefined })
  useWatchlistStore.setState({ mints: [] })
})

describe('useWatchlistSync — pubkey re-check after await (audit finding M4)', () => {
  it("discards user A's remote watchlist when a different user logs in during the fetch", async () => {
    // A per-pubkey deferred so we can control exactly when each fetch resolves.
    type WlResult = { urls: string[]; failed: boolean }
    const deferredByPk = new Map<string, (v: WlResult) => void>()
    fetchRemoteWatchlist.mockImplementation((pk: string) => new Promise<WlResult>(resolve => {
      deferredByPk.set(pk, resolve)
    }))

    useAuthStore.setState({ profile: { pubkey: PK_A } })
    const { unmount } = renderHook(() => useWatchlistSync())

    // doSync(A) is now parked on `await fetchRemoteWatchlist(A)`.
    await waitFor(() => expect(fetchRemoteWatchlist).toHaveBeenCalledWith(PK_A, expect.anything()))

    // User B logs in on the same device, mid-flight.
    act(() => { useAuthStore.setState({ profile: { pubkey: PK_B } }) })
    await waitFor(() => expect(fetchRemoteWatchlist).toHaveBeenCalledWith(PK_B, expect.anything()))

    // A's relay fetch finally lands, carrying A's PRIVATE list. B's lands empty.
    await act(async () => {
      deferredByPk.get(PK_A)!({ urls: ['https://a-private.mint'], failed: false })
      deferredByPk.get(PK_B)!({ urls: [], failed: false })
      await Promise.resolve()
    })
    await waitFor(() => expect(setSyncStatus).toHaveBeenCalledWith('done'))

    // A's list was never written to Dexie...
    expect(dbWatchlistPut).not.toHaveBeenCalledWith(expect.objectContaining({ url: 'https://a-private.mint' }))
    // ...and never re-published under any identity.
    for (const call of publishWatchlist.mock.calls) {
      expect(call[1]).not.toEqual(expect.arrayContaining(['https://a-private.mint']))
    }
    // The stale run for A must not have marked itself as the completed sync.
    expect(dbMetaPut).not.toHaveBeenCalledWith(expect.objectContaining({ value: PK_A }))

    unmount()
  })

  it('syncs and persists normally when the pubkey does not change (positive control)', async () => {
    fetchRemoteWatchlist.mockResolvedValue({ urls: ['https://kept.mint'], failed: false })

    useAuthStore.setState({ profile: { pubkey: PK_A } })
    const { unmount } = renderHook(() => useWatchlistSync())

    await waitFor(() =>
      expect(dbWatchlistPut).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://kept.mint' })),
    )
    await waitFor(() => expect(dbMetaPut).toHaveBeenCalledWith(expect.objectContaining({ value: PK_A })))
    await waitFor(() => expect(setSyncStatus).toHaveBeenCalledWith('done'))

    unmount()
  })
})

describe('useWatchlistSync — notification flags', () => {
  it('a url that was not in Dexie starts with notifications off and no confirmation', async () => {
    fetchRemoteWatchlist.mockResolvedValue({ urls: ['https://new.mint'], failed: false })
    useAuthStore.setState({ profile: { pubkey: PK_A } })
    const { unmount } = renderHook(() => useWatchlistSync())
    await waitFor(() => expect(dbWatchlistPut).toHaveBeenCalled())
    const put = dbWatchlistPut.mock.calls[0]![0] as Record<string, unknown>
    expect(put).toMatchObject({ url: 'https://new.mint', notifyOnDown: false, notifyOnUp: false })
    expect(put).not.toHaveProperty('notifyConfirmedAt')
    unmount()
  })

  it('keeps the flags and the server confirmation of a url that already exists locally', async () => {
    const confirmedAt = new Date('2026-10-01')
    io.dbWatchlistToArray.mockResolvedValueOnce([
      { url: 'https://kept.mint', addedAt: new Date('2026-01-01'), notifyOnDown: true, notifyOnUp: false, notifyConfirmedAt: confirmedAt },
    ])
    fetchRemoteWatchlist.mockResolvedValue({ urls: ['https://kept.mint'], failed: false })
    useAuthStore.setState({ profile: { pubkey: PK_A } })
    const { unmount } = renderHook(() => useWatchlistSync())
    await waitFor(() => expect(dbWatchlistPut).toHaveBeenCalled())
    expect(dbWatchlistPut.mock.calls[0]![0]).toMatchObject({ url: 'https://kept.mint', notifyOnDown: true, notifyOnUp: false, notifyConfirmedAt: confirmedAt })
    unmount()
  })
})


describe('useWatchlistSync — notification refresh waits for the relay lists', () => {
  it('sends the refresh only once dmRelays is known, with the DM relays from the store', async () => {
    io.fetchRemoteWatchlist.mockResolvedValue({ urls: [], failed: false })
    useAuthStore.setState({ profile: { pubkey: PK_A }, nip65Relays: null, dmRelays: null })
    renderHook(() => useWatchlistSync())
    await waitFor(() => expect(setSyncStatus).toHaveBeenCalledWith('done'))
    await new Promise(r => setTimeout(r, 50))
    expect(io.refreshAllSubscriptions).not.toHaveBeenCalled() // still waiting for the lists, no fixed-list refresh
    act(() => { useAuthStore.setState({ nip65Relays: { read: ['wss://r.example.com'], write: [] }, dmRelays: ['wss://dm.example.com'] }) })
    await waitFor(() => expect(io.refreshAllSubscriptions).toHaveBeenCalledWith(['wss://r.example.com'], ['wss://dm.example.com']))
  })

  it('a user with no lists at all (dmRelays [] after the bootstrap) refreshes with nulls, i.e. the fixed fallback', async () => {
    io.fetchRemoteWatchlist.mockResolvedValue({ urls: [], failed: false })
    useAuthStore.setState({ profile: { pubkey: PK_A }, nip65Relays: null, dmRelays: [] })
    renderHook(() => useWatchlistSync())
    await waitFor(() => expect(io.refreshAllSubscriptions).toHaveBeenCalledWith(null, null))
  })
})

describe('useWatchlistSync — stars changed while the sync is running', () => {
  const run = async (result: { urls: string[]; failed: boolean }, by: string) => {
    let land!: (v: { urls: string[]; failed: boolean }) => void
    fetchRemoteWatchlist.mockImplementation(() => new Promise(r => { land = r }))
    useAuthStore.setState({ profile: { pubkey: PK_A } })
    const { unmount } = renderHook(() => useWatchlistSync())
    await waitFor(() => expect(fetchRemoteWatchlist).toHaveBeenCalled())
    recordWatchlistEdit(by, 'https://added.mint', 'add')
    recordWatchlistEdit(by, 'https://removed.mint', 'remove')
    await act(async () => { land(result); await Promise.resolve() })
    await waitFor(() => expect(setSyncStatus).toHaveBeenCalledWith(result.failed ? 'error' : 'done'))
    await new Promise(r => setTimeout(r, 20))
    unmount()
  }
  const REMOTE = ['https://kept.mint', 'https://removed.mint']

  it('the added mint stays, the removed one goes, and the merged list is published once', async () => {
    await run({ urls: REMOTE, failed: false }, PK_A)
    expect(dbWatchlistPut).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://added.mint', notifyOnDown: false }))
    expect(io.dbWatchlistDelete).toHaveBeenCalledWith('https://removed.mint')
    expect(publishWatchlist).toHaveBeenCalledTimes(1)
    expect(watchlistEditsOf(PK_A)).toEqual([])
  })

  it('after a failed fetch the mint is kept locally but nothing is published over the unseen list', async () => {
    await run({ urls: [], failed: true }, PK_A)
    expect(dbWatchlistPut).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://added.mint' }))
    expect(publishWatchlist).not.toHaveBeenCalled()
  })

  it("another account's edits are never applied", async () => {
    await run({ urls: REMOTE, failed: false }, PK_B)
    expect(dbWatchlistPut).not.toHaveBeenCalledWith(expect.objectContaining({ url: 'https://added.mint' }))
    expect(io.dbWatchlistDelete).not.toHaveBeenCalled()
    expect(publishWatchlist).not.toHaveBeenCalled()
  })
})

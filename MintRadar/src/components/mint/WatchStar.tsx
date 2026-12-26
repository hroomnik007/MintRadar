// The watch star of the mint card and of a row in the list view: on the watchlist or not. Logged out it opens the login
// dialog, which adds the mint right after the login (G2, owner-approved 2026-12-22).
import { IcStar } from '@/components/mint/IcStar'
import { useWatchlistStore } from '@/stores/watchlist.store'
import { useAuthStore } from '@/stores/auth.store'
import { openLogin } from '@/utils/openLogin'

// Unwatching also cancels the alert subscription (relay code + Dexie): loaded on use (src/core/nostr/lazy.ts).
const removeWatchedMint = (url: string, name: string) =>
  import('@/core/nostr/removeWatchedMint').then(m => m.removeWatchedMint(url, name))

export function WatchStar({ url, name, className }: { url: string; name: string; className: string }) {
  const isLoggedIn = useAuthStore(state => state.profile !== null)
  const on = useWatchlistStore(state => state.mints.includes(url)) && isLoggedIn
  const addMint = useWatchlistStore(state => state.addMint)
  const label = on ? `Remove ${name} from watchlist` : `Add ${name} to watchlist`
  return (
    <button
      type="button"
      className={`${className}${on ? ' on' : ''}`}
      aria-label={label}
      aria-pressed={on}
      title={label}
      onClick={e => {
        e.stopPropagation()
        if (!isLoggedIn) { openLogin({ url, name }); return }
        void (on ? removeWatchedMint(url, name) : addMint(url))
      }}
    >
      <IcStar filled={on} />
    </button>
  )
}

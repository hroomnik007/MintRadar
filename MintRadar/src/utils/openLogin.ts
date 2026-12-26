// Opens the login dialog from anywhere (AppShell listens). With `watch` the dialog says which mint it is for ("Log in to
// watch 21Mint") and puts it on the watchlist right after the login (G2, owner-approved 2026-12-22: the star opened a
// dialog of its own that only led to this one). Closing the dialog drops the wish.
export const OPEN_LOGIN_EVENT = 'mintradar:open-login'

export interface WatchAfterLogin { url: string; name: string }

export function openLogin(watch: WatchAfterLogin | null = null): void {
  window.dispatchEvent(new CustomEvent<WatchAfterLogin | null>(OPEN_LOGIN_EVENT, { detail: watch }))
}

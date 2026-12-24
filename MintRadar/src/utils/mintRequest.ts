import { Mint, Wallet } from '@cashu/cashu-ts'
import { REQUEST_TIMEOUT_MS, type TokenRun } from '@/utils/tokenRun'

// The only place that touches cashu-ts's private `Mint._request`.
//
// cashu-ts has no public way to cancel a mint request: `Wallet.loadMint()` and
// `checkProofsStates()` take no signal. The supported hook is `new Mint(url, { customRequest })`,
// but the library's default request function (the one that parses big-integer JSON, maps mint
// errors and honours a `signal`) is not exported and is reachable only through the private
// field `mint._request`. We wrap that field and add our own AbortSignal per request.
//
// Verified against @cashu/cashu-ts 4.11.0 (the installed version; package.json declares ^4.11.0):
// aborting closes the connection, including a stall after the response headers, and rejects with
// an error named "CallerAbortError". src/__tests__/mintRequest.contract.test.ts fails loudly if a
// cashu-ts upgrade renames or removes the field. If `_request` is missing at runtime we fall back
// to a plain Wallet: nothing is cancellable then, and only TokenRun.race() + the overall timer
// recover the UI (the request itself may keep running in the background).

type MintCtor = typeof Mint
type WalletCtor = typeof Wallet
type RequestFn = NonNullable<ConstructorParameters<MintCtor>[1]>['customRequest']

export interface MintRequestDeps {
  MintCtor?: MintCtor
  WalletCtor?: WalletCtor
  requestTimeoutMs?: number
}

/**
 * Builds a Wallet whose mint requests are tied to `run`: each request aborts when the run does,
 * and after `requestTimeoutMs` (the run is marked timed out first, then everything in flight is
 * aborted, so the sibling requests of loadMint stop too). Without a run it is a plain Wallet.
 */
/** Thrown when a request would have to leave the relay (wrong origin or path); nothing was sent. */
export class MintRelayUnavailableError extends Error {
  constructor() { super('The request cannot go through the MintRadar relay'); this.name = 'MintRelayUnavailableError' }
}

/**
 * The same-origin relay URL for one request of the browser library to a TRACKED mint (2026-12-13 review, U5;
 * backend/src/mintRelay.ts): the mint sees our server, not the visitor. Only the path below the mint URL is passed;
 * the server forwards /v1/info, /v1/keysets, /v1/keys(/id) and a checkstate { Ys } and refuses everything else.
 * Null when the endpoint is not below the mint URL (never sent then).
 */
export function relayEndpoint(endpoint: string, mintUrl: string, origin: string): string | null {
  let target: URL, base: URL
  try { target = new URL(endpoint); base = new URL(mintUrl) } catch { return null }
  if (target.origin !== base.origin || target.search !== '' || target.hash !== '') return null
  const prefix = base.pathname.replace(/\/+$/, '')
  if (!target.pathname.startsWith(prefix + '/')) return null
  const path = target.pathname.slice(prefix.length)
  return `${origin}/api/mint/relay?mint=${encodeURIComponent(`${base.origin}${prefix}`)}&path=${encodeURIComponent(path)}`
}

/**
 * Is this mint tracked, asked from our server while the mint list is missing (loading or failed)? The relay answers 404
 * `not_tracked` only for an untracked mint. Anything else, also no answer, counts as tracked: the check then goes through
 * the relay or fails, and never shows the visitor's address to a tracked mint (audit run-6, finding 13).
 */
export async function askIsTrackedMint(mintUrl: string, signal?: AbortSignal): Promise<boolean> {
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const endpoint = relayEndpoint(`${mintUrl.replace(/\/+$/, '')}/v1/info`, mintUrl, origin)
  if (!endpoint) return true
  try {
    const res = await fetch(endpoint, { credentials: 'omit', ...(signal ? { signal } : {}) })
    if (res.status !== 404) return true
    const body: unknown = await res.json()
    return !(typeof body === 'object' && body !== null && (body as { error?: unknown }).error === 'not_tracked')
  } catch {
    return true
  }
}

export function createMintWallet(mintUrl: string, unit: string, run?: TokenRun, deps: MintRequestDeps = {}, viaRelay = false): Wallet {
  const { MintCtor = Mint, WalletCtor = Wallet, requestTimeoutMs = REQUEST_TIMEOUT_MS } = deps
  if (!run && !viaRelay) return new WalletCtor(mintUrl, { unit })

  const base = new MintCtor(mintUrl) as unknown as { _request?: unknown }
  const defaultRequest = base._request
  if (typeof defaultRequest !== 'function') {
    // Fail closed through the relay: a plain Wallet would contact the mint directly and show it the visitor's address.
    if (viaRelay) throw new MintRelayUnavailableError()
    return new WalletCtor(mintUrl, { unit })
  }
  const origin = typeof window !== 'undefined' ? window.location.origin : ''

  const customRequest = (async (rawArgs: Parameters<NonNullable<RequestFn>>[0]) => {
    let args = rawArgs
    if (viaRelay) {
      const endpoint = relayEndpoint(String(args.endpoint), mintUrl, origin)
      if (!endpoint) throw new MintRelayUnavailableError()
      args = { ...args, endpoint }
    }
    if (!run) return await (defaultRequest as NonNullable<RequestFn>)(args)
    const controller = new AbortController()
    const abort = () => controller.abort()
    if (run.signal.aborted) abort()
    else run.signal.addEventListener('abort', abort, { once: true })
    const timer = setTimeout(() => run.timeout(), requestTimeoutMs)
    try {
      return await (defaultRequest as NonNullable<RequestFn>)({ ...args, signal: controller.signal })
    } finally {
      clearTimeout(timer)
      run.signal.removeEventListener('abort', abort)
    }
  }) as NonNullable<RequestFn>

  return new WalletCtor(new MintCtor(mintUrl, { customRequest }), { unit })
}

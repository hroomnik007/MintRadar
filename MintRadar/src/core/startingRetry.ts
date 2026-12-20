// P5 (report 2026-12-20): after a backend restart every database route answers 503 {"error":"starting"} with
// Retry-After for a few seconds (backend readiness.ts). Wrap fetch so a same-origin GET /api/ request that gets exactly
// that answer is repeated after the wait, instead of every query showing its error state. Only that answer is retried:
// any other status, a POST, a cross-origin request, or a 503 with another body is returned as it is.
export const STARTING_MAX_RETRIES = 3
export const STARTING_MAX_WAIT_MS = 3000

type FetchFn = typeof fetch

function isApiGet(input: RequestInfo | URL, init: RequestInit | undefined): boolean {
  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
  if (method !== 'GET') return false
  const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  try {
    const u = new URL(raw, location.origin)
    return u.origin === location.origin && u.pathname.startsWith('/api/')
  } catch { return false }
}

async function isStarting(res: Response): Promise<boolean> {
  if (res.status !== 503) return false
  try {
    const body: unknown = await res.clone().json()
    return typeof body === 'object' && body !== null && (body as { error?: unknown }).error === 'starting'
  } catch { return false }
}

function waitMs(res: Response): number {
  const s = Number(res.headers.get('Retry-After'))
  return Math.min(STARTING_MAX_WAIT_MS, Number.isFinite(s) && s > 0 ? s * 1000 : 2000)
}

export function withStartingRetry(base: FetchFn, sleep: (ms: number) => Promise<void> = ms => new Promise(r => setTimeout(r, ms))): FetchFn {
  return async (input, init) => {
    let res = await base(input, init)
    if (!isApiGet(input, init)) return res
    for (let i = 0; i < STARTING_MAX_RETRIES && await isStarting(res); i++) {
      if (init?.signal?.aborted) break
      await sleep(waitMs(res))
      res = await base(input, init)
    }
    return res
  }
}

export function installStartingRetry(): void {
  if (typeof window === 'undefined') return
  window.fetch = withStartingRetry(window.fetch.bind(window))
}

// "Show my latency" on Mint Detail: one /v1/info request from the visitor's browser (moved out of MintDetail.tsx on
// 2026-12-15, no change).
import { useEffect, useState } from 'react'
import { CLIENT_LATENCY_RESULT_MS } from '@/constants/probeLocation'

export function useClientLatency(url: string) {
  const [clientLatency, setClientLatency] = useState<number | string | null>(null)
  const [testingLatency, setTestingLatency] = useState(false)
  // The result goes back to "Show my latency" after 5 minutes (it is a one-off reading). A new measurement first clears the
  // result, so its own result starts a fresh timer; the cleanup also clears it on unmount.
  useEffect(() => {
    if (clientLatency === null) return
    const t = setTimeout(() => setClientLatency(null), CLIENT_LATENCY_RESULT_MS)
    return () => clearTimeout(t)
  }, [clientLatency])

  async function testClientLatency() {
    // `url` is the /mint/:url route param (decodeURIComponent'd) — not
    // guaranteed to be a real mint. Validate before firing a request straight
    // from the visitor's browser, the same way core/mint/api.ts validates a
    // probe URL (https:// scheme + length cap). (2026-09-07 audit, L6.)
    if (!url.startsWith('https://') || url.length > 500) {
      setClientLatency('Invalid mint URL')
      return
    }
    setTestingLatency(true)
    setClientLatency(null)
    const ctrl = new AbortController()
    const timeout = setTimeout(() => ctrl.abort(), 5000)
    const t0 = performance.now()
    try {
      const res = await fetch(url.replace(/\/$/, '') + '/v1/info', { cache: 'no-store', credentials: 'omit', signal: ctrl.signal })
      clearTimeout(timeout)
      if (res.ok) {
        setClientLatency(Math.round(performance.now() - t0))
      } else {
        setClientLatency(`Unreachable (HTTP ${res.status})`)
      }
    } catch {
      clearTimeout(timeout)
      setClientLatency('Unreachable from your location')
    } finally {
      setTestingLatency(false)
    }
  }

  return { clientLatency, testingLatency, testClientLatency }
}

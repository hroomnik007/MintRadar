import { useQuery } from '@tanstack/react-query'
import { useKnownMints } from '@/hooks/useKnownMints'

/** GET /api/mints/audit-imf: the audit.imf.gg swaps with this mint, last 30 days, read from OUR backend (the browser never contacts IMF). */
export interface AuditImfSwap {
  id: number
  at: string
  /** from = this mint paid out (withdrawal), to = this mint received (deposit). */
  direction: 'from' | 'to'
  otherMintUrl: string
  amount: number | null
  fee: number | null
  durationMs: number | null
  /** Worked, failed because of this mint, or failed elsewhere. */
  outcome: 'ok' | 'mint' | 'elsewhere'
  stage: string | null
  error: string | null
}
export interface AuditImfData {
  source: string
  /** When our server last read their list; null before the first time. */
  fetchedAt: string | null
  /** Their number of this mint (its page is /mints/<number>). */
  mintId?: number | null
  swaps: AuditImfSwap[]
}

/** Fetches only while the Audit tab is active and the known-mints list has loaded, like useAuditCz. An error leaves the tab with cashu.info alone. */
export function useAuditImf(url: string, tabActive: boolean) {
  const { data: knownMints } = useKnownMints()
  const wanted = tabActive && knownMints !== undefined
  const query = useQuery({
    queryKey: ['mint', 'audit-imf', url],
    queryFn: async () => {
      const res = await fetch(`/api/mints/audit-imf?url=${encodeURIComponent(url)}`)
      if (!res.ok) throw new Error('Failed to fetch IMF audit data')
      return await res.json() as AuditImfData
    },
    enabled: wanted,
    staleTime: 60 * 1000,
    retry: false,
  })
  return { data: query.data, loading: wanted && query.isLoading }
}

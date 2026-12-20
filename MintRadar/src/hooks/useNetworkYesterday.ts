import { useQuery } from '@tanstack/react-query'

// GET /api/stats/yesterday (backend networkDaily.ts): the network figures as they stood at the end of the previous UTC day,
// or { day: null } until a full day has been recorded.
export interface NetworkYesterday {
  day: string | null
  tracked?: number
  online?: number
  avgUptime24h?: number | null
  failedCheck?: number
  latencyMs?: number | null
}

export function useNetworkYesterday() {
  return useQuery({
    queryKey: ['stats-yesterday'],
    staleTime: 10 * 60_000,
    queryFn: async (): Promise<NetworkYesterday> => {
      const res = await fetch('/api/stats/yesterday')
      if (!res.ok) throw new Error('Failed to fetch yesterday')
      return res.json() as Promise<NetworkYesterday>
    },
  })
}

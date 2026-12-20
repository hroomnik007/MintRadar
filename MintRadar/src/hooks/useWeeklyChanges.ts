import { useQuery } from '@tanstack/react-query'

// GET /api/stats/week (backend weeklyChanges.ts): confirmed structural changes of the tracked mints in the last seven days
// and the mints first seen in that time. Only the kind of change, never the old or new text.
export interface WeeklyChanges {
  since: string
  byType: Record<string, number>
  mintsChanged: number
  items: Array<{ url: string; name: string; type: string; at: string }>
  joined: Array<{ url: string; name: string; at: string }>
}

export function useWeeklyChanges() {
  return useQuery({
    queryKey: ['stats-week'],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<WeeklyChanges> => {
      const res = await fetch('/api/stats/week')
      if (!res.ok) throw new Error('Failed to fetch weekly changes')
      return res.json() as Promise<WeeklyChanges>
    },
  })
}

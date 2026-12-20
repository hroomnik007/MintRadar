import { useQuery } from '@tanstack/react-query'

// GET /api/mints/lightning (backend lightningPublic.ts): the public Lightning node each mint is reached through, for all
// mints with a check from the last 7 days. One small request shared by Mint Detail, Compare and the Watchlist check.
export interface MintLightning {
  node: string
  via: 'hint' | 'payee'
  inGraph: boolean | null
  alias: string | null
  channels: number | null
  capacitySat: number | null
  asNumber: number | null
  asOrg: string | null
  country: string | null
  checkedAt: string
  sharedWith: Array<{ url: string; name: string }>
}

export type LightningByMint = Record<string, MintLightning>

export const LIGHTNING_QUERY_KEY = ['mints-lightning'] as const

export async function fetchLightning(): Promise<LightningByMint> {
  const res = await fetch('/api/mints/lightning')
  if (!res.ok) throw new Error('Failed to fetch Lightning nodes')
  const body = (await res.json()) as { mints?: LightningByMint }
  return body.mints ?? {}
}

export function useLightningPublic(enabled = true) {
  return useQuery({ queryKey: LIGHTNING_QUERY_KEY, queryFn: fetchLightning, staleTime: 5 * 60_000, enabled })
}

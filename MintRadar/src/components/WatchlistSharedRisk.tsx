// N3 (report 2026-12-20): which of the watched mints can fail together, from the same two public facts as Compare's "Shared
// fate" (the Lightning node behind a mint, its hosting network). Computed in the browser from the lists already loaded; the
// watchlist itself is never sent anywhere. Facts only, no score. Shows nothing for fewer than two mints.
import { AlertTriangle } from 'lucide-react'
import type { KnownMint } from '@/hooks/useKnownMints'
import { useLightningPublic } from '@/hooks/useLightningPublic'
import { LoadError } from '@/components/LoadError'
import { displayName } from '@/utils/mintFormatting'
import { fateSummary, sharedFate } from '@/utils/sharedFate'

export function WatchlistSharedRisk({ urls, known, duplicateNames }: { urls: readonly string[]; known: ReadonlyMap<string, KnownMint>; duplicateNames: ReadonlySet<string> }) {
  const { data: ln, isError, refetch } = useLightningPublic()
  const mints = urls.map(u => known.get(u)).filter((m): m is KnownMint => m !== undefined)
    .map(m => ({ url: m.url, name: displayName(m, duplicateNames), netAsn: m.netAsn ?? null, netOrg: m.netOrg ?? null }))
  if (mints.length < 2) return null
  if (isError && ln === undefined) return <LoadError message="Could not check which watched mints share a Lightning node." onRetry={() => { void refetch() }} />
  if (ln === undefined) return null
  const groups = sharedFate(mints, ln)
  return (
    <section className="wl-risk" aria-label="Shared risk among watched mints" data-testid="wl-shared-risk">
      {groups.length === 0 ? (
        <p className="wl-risk-none">No two of your {mints.length} watched mints share a Lightning node or a hosting network that we know of.</p>
      ) : (
        <div className="wl-risk-note" role="note">
          <AlertTriangle size={16} aria-hidden="true" />
          <div>{fateSummary(groups, mints).map(l => <p key={l.kind}><b>{l.lead}</b> {l.text}</p>)}</div>
        </div>
      )}
    </section>
  )
}

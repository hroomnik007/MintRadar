// ST2 (report 1216c, owner-approved 2026-12-16): Stats › Software in use shows, under each implementation, how current its
// online mints are: a bar split into latest / one version behind / outdated / not comparable and one sentence
// ("16 on the latest 0.22 · 2 one version behind · 7 outdated"). The buckets come from the same version rule as everywhere
// else (Stats' versionDist: badge 'latest' / 'outdated' from classifyVersion, minorsBehind). Pure; no new data.

export interface FreshnessVersion {
  ver: string
  count: number
  badge: 'latest' | 'outdated' | null
  minorsBehind: number | null
}

export type FreshnessBucket = 'latest' | 'behind' | 'outdated' | 'unknown'

export interface Freshness {
  /** Mints per bucket, in the bar's order. */
  parts: Array<{ bucket: FreshnessBucket; count: number }>
  /** The sentence as pieces, so the outdated part can be coloured. */
  sentence: Array<{ text: string; warn?: boolean }>
}

/** Which bucket a version falls in. One minor behind is not outdated (outdated = 2 or more, the shared rule). */
export function freshnessBucket(v: FreshnessVersion): FreshnessBucket {
  if (v.badge === 'latest') return 'latest'
  if (v.badge === 'outdated') return 'outdated'
  if (v.minorsBehind === 1) return 'behind'
  if (v.minorsBehind === 0) return 'latest'
  return 'unknown'
}

const MAX_LISTED_VERSIONS = 2

/** The bar parts and the sentence of one implementation; `latest` is its newest stable line ("0.22"), null when none. */
export function softwareFreshness(versions: readonly FreshnessVersion[], latest: string | null): Freshness {
  const n: Record<FreshnessBucket, number> = { latest: 0, behind: 0, outdated: 0, unknown: 0 }
  for (const v of versions) n[freshnessBucket(v)] += v.count
  const parts = (['latest', 'behind', 'outdated', 'unknown'] as const).filter(b => n[b] > 0).map(b => ({ bucket: b, count: n[b] }))
  const comparable = n.latest + n.behind + n.outdated
  if (comparable === 0) {
    // Nutshell-CF, LekMint: nothing to compare with. Name the versions the mints run.
    const listed = [...versions].filter(v => v.count > 0).sort((a, b) => b.count - a.count)
    const named = listed.slice(0, MAX_LISTED_VERSIONS).map(v => (v.ver ? `${v.count} on ${v.ver}` : `${v.count} without a version`))
    const more = listed.length > MAX_LISTED_VERSIONS ? `, ${listed.slice(MAX_LISTED_VERSIONS).reduce((a, v) => a + v.count, 0)} on others` : ''
    return { parts, sentence: [{ text: `${named.join(', ')}${more} · no public releases to compare` }] }
  }
  const sentence: Freshness['sentence'] = []
  if (n.latest > 0) sentence.push({ text: latest ? `${n.latest} on the latest ${latest}` : `${n.latest} on the latest` })
  if (n.behind > 0) sentence.push({ text: `${n.behind} one version behind` })
  if (n.outdated > 0) sentence.push({ text: `${n.outdated} outdated`, warn: true })
  if (n.unknown > 0) sentence.push({ text: `${n.unknown} not comparable` })
  return { parts, sentence }
}

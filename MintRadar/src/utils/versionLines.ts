// Software in use dialog (review 2026-12-01, M2): the versions of one software under one heading per release line, so
// the rule ("outdated" = two or more minor versions behind the newest stable line) shows once per line instead of a
// badge on every version ("latest" twice, nothing on the line in between).

export type LineTone = 'current' | 'one' | 'old'

export const LINE_WORDS: Record<LineTone, string> = {
  current: 'current line',
  one: 'one behind, full points',
  old: 'outdated',
}

export interface LineVersion {
  ver: string
  count: number
  /** "0.22" (major.minor); null when the version is not readable. */
  line: string | null
  /** classifyVersion().minorsBehind: 0 current, 1 one behind, 2+ or Infinity outdated, null not comparable. */
  minorsBehind: number | null
}

export interface VersionLineGroup<T extends LineVersion> {
  line: string
  tone: LineTone | null
  count: number
  versions: T[]
}

/** Groups in the order of the versions (newest first stays newest first); an unreadable version is its own group. */
export function groupVersionsByLine<T extends LineVersion>(versions: readonly T[]): Array<VersionLineGroup<T>> {
  const groups: Array<VersionLineGroup<T>> = []
  for (const v of versions) {
    const line = v.line ?? (v.ver || '—')
    let g = groups.find(x => x.line === line)
    if (!g) {
      const tone: LineTone | null = v.minorsBehind === null ? null : v.minorsBehind === 0 ? 'current' : v.minorsBehind === 1 ? 'one' : 'old'
      g = { line, tone, count: 0, versions: [] }
      groups.push(g)
    }
    g.versions.push(v)
    g.count += v.count
  }
  return groups
}

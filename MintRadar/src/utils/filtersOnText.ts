// The sentence above the buttons of the Mints Filters panel (headers report v3, FI4, 2026-12-16).
import { methodDisplayText } from '@/utils/methodFilter'

export interface FiltersOnDraft {
  status: 'all' | 'online' | 'offline'
  minReliabilityScore: number
  requiredNuts: readonly string[]
  hideTestMints: boolean
  units: readonly string[]
  method: string | null
  software: readonly string[]
  hideOutdated: boolean
}

/** What the draft turns on, in the panel's order, for the sentence above the buttons. */
export function filtersOnList(d: FiltersOnDraft, softwareName: (key: string) => string): string[] {
  const out: string[] = []
  if (d.status !== 'all') out.push(d.status === 'online' ? 'Online' : 'Offline')
  if (d.units.length > 0) out.push(d.units.map(u => u.toUpperCase()).join(', '))
  if (d.method !== null) out.push(methodDisplayText(d.method))
  if (d.software.length > 0) out.push(d.software.map(softwareName).join(', '))
  if (d.minReliabilityScore > 0) out.push(`Reliability at least ${d.minReliabilityScore}`)
  if (d.hideOutdated) out.push('Outdated software hidden')
  if (d.hideTestMints) out.push('Test mints hidden')
  for (const n of d.requiredNuts) out.push(`NUT-${n.padStart(2, '0')}`)
  return out
}

/** "2 filters on: SAT, Reliability at least 40"; "" when nothing is on. */
export function filtersOnText(items: readonly string[]): string {
  if (items.length === 0) return ''
  return `${items.length} ${items.length === 1 ? 'filter' : 'filters'} on: ${items.join(', ')}`
}


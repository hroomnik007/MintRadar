import { describe, it, expect } from 'vitest'
import { computeWeeklyChanges, WEEK_MS } from '../weeklyChanges.js'

const NOW = Date.parse('2026-12-20T12:00:00Z')
const ago = (h: number) => new Date(NOW - h * 3_600_000).toISOString()

describe('computeWeeklyChanges', () => {
  it('counts structural changes of the last 7 days, newest per mint and type first, leaves out text changes and old ones', () => {
    const r = computeWeeklyChanges([
      { url: 'https://a.example', name: 'A', type: 'version_changed', observedAt: ago(5) },
      { url: 'https://a.example', name: 'A', type: 'version_changed', observedAt: ago(50) },
      { url: 'https://b.example', name: 'B', type: 'nuts_changed', observedAt: ago(30) },
      { url: 'https://b.example', name: 'B', type: 'motd_changed', observedAt: ago(1) },
      { url: 'https://c.example', name: 'C', type: 'version_changed', observedAt: new Date(NOW - WEEK_MS - 1000).toISOString() },
    ], [], NOW)
    expect(r.byType).toEqual({ version_changed: 2, nuts_changed: 1 })
    expect(r.mintsChanged).toBe(2)
    expect(r.items.map(i => `${i.name}:${i.type}`)).toEqual(['A:version_changed', 'B:nuts_changed'])
    expect(JSON.stringify(r)).not.toContain('motd')
  })
  it('lists the mints first seen this week, newest first', () => {
    const r = computeWeeklyChanges([], [
      { url: 'https://n1.example', name: 'N1', discoveredAt: ago(100) },
      { url: 'https://n2.example', name: 'N2', discoveredAt: ago(10) },
      { url: 'https://old.example', name: 'Old', discoveredAt: ago(500) },
    ], NOW)
    expect(r.joined.map(j => j.name)).toEqual(['N2', 'N1'])
  })
})

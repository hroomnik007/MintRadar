import { describe, it, expect, beforeEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PRERENDER_FILES, insertNoscript, noscriptBodyFor, _resetSpaBodyCachesForTest } from '../spaBody.js'
import { LEARN_MODULES } from '../shared/learnModules.js'
import type { MonthlyReport } from '../monthlyReport.js'

// Review 2026-12-15 P1: readable content in <noscript> for readers without JavaScript.

const TEMPLATE = '<html><body>\n    <div id="root"></div>\n    <script type="module" src="/assets/x.js"></script></body></html>'

function distWith(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'spabody-'))
  writeFileSync(join(dir, 'index.html'), TEMPLATE)
  mkdirSync(join(dir, 'prerender'))
  for (const [f, html] of Object.entries(files)) writeFileSync(join(dir, 'prerender', f), html)
  return join(dir, 'index.html')
}

const noReport = async (): Promise<MonthlyReport | null> => null

beforeEach(() => _resetSpaBodyCachesForTest())

describe('insertNoscript', () => {
  it('puts the block right after the root div and changes nothing else', () => {
    const out = insertNoscript(TEMPLATE, '<main>Hi $& $1</main>')
    // "$&" and "$1" in the body stay as they are (a replacer function, not a replacement pattern).
    expect(out).toBe('<html><body>\n    <div id="root"></div>\n    <noscript><main>Hi $& $1</main></noscript>\n    <script type="module" src="/assets/x.js"></script></body></html>')
  })
  it('without a body the template is unchanged', () => {
    expect(insertNoscript(TEMPLATE, null)).toBe(TEMPLATE)
    expect(insertNoscript(TEMPLATE, '')).toBe(TEMPLATE)
  })
})

describe('noscriptBodyFor', () => {
  it('maps the static pages and every Learn module to the files the build writes', () => {
    expect([...PRERENDER_FILES.keys()]).toEqual(['/methodology', '/for-wallets', '/about', '/learn', ...LEARN_MODULES.map(m => `/learn/${m.id}`)])
    expect(PRERENDER_FILES.get('/learn/safe-habits')).toBe('learn--safe-habits.html')
  })

  it('reads a prerendered page and re-reads it when the deploy replaces it', async () => {
    const index = distWith({ 'methodology.html': '<main>v1</main>' })
    expect(await noscriptBodyFor('/methodology', { indexHtmlPath: index, getReport: noReport })).toBe('<main>v1</main>')
    const file = join(index, '..', 'prerender', 'methodology.html')
    writeFileSync(file, '<main>version two</main>')
    utimesSync(file, new Date(), new Date(Date.now() + 5_000))
    expect(await noscriptBodyFor('/methodology', { indexHtmlPath: index, getReport: noReport })).toBe('<main>version two</main>')
  })

  it('null for a page without content, a missing file and a report that is not stored or fails', async () => {
    const index = distWith({})
    const deps = { indexHtmlPath: index, getReport: noReport }
    expect(await noscriptBodyFor('/', deps)).toBeNull()
    expect(await noscriptBodyFor('/stats', deps)).toBeNull()
    expect(await noscriptBodyFor('/about', deps)).toBeNull()
    expect(await noscriptBodyFor('/reports/2026-11', deps)).toBeNull()
    expect(await noscriptBodyFor('/reports/2026-10', { indexHtmlPath: index, getReport: () => Promise.reject(new Error('db')) })).toBeNull()
  })

  it('a report is read once and kept for ten minutes', async () => {
    let reads = 0
    const getReport = async (): Promise<MonthlyReport | null> => { reads++; return null }
    const index = distWith({})
    await noscriptBodyFor('/reports/2026-11', { indexHtmlPath: index, getReport, now: 0 })
    await noscriptBodyFor('/reports/2026-11', { indexHtmlPath: index, getReport, now: 9 * 60_000 })
    expect(reads).toBe(1)
    await noscriptBodyFor('/reports/2026-11', { indexHtmlPath: index, getReport, now: 11 * 60_000 })
    expect(reads).toBe(2)
  })
})

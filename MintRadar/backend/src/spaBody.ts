// Readable content in the SPA HTML for readers that do not run JavaScript (review 2026-12-15, P1).
//
// The SPA's <body> is an empty <div id="root">, so search and AI crawlers that do not run scripts saw no text at all on
// the pages most worth citing. For a few pages the server now adds their content inside <noscript> right after the
// root div. A browser that runs JavaScript never renders <noscript> content, so nothing changes for people.
//
// - Static pages (Methodology, For wallets, About, Learn and its modules): the markup the frontend build rendered with
//   React (scripts/prerender-static.mjs → dist/prerender/<file>.html), read from the dist mount next to index.html.
//   Our own build output, inserted as it is.
// - A frozen monthly report (/reports/YYYY-MM): the text of its Nostr article (buildReportArticle), the same facts the
//   page shows, turned into headings, paragraphs and lists here. Mint names and versions come from the mints: the
//   article already defangs and Markdown-escapes them, and every piece of text is HTML-escaped below.
import { readFile, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { escapeHtml } from './og.js'
import { buildReportArticle, reportArticleTitle } from './monthlyReportArticle.js'
import type { MonthlyReport } from './monthlyReport.js'
import { LEARN_MODULES } from './shared/learnModules.js'

/** Canonical path → prerendered file. Mirrors STATIC_PAGES + the Learn modules in scripts/prerender-static.mjs. */
export const PRERENDER_FILES: ReadonlyMap<string, string> = new Map([
  ['/methodology', 'methodology.html'],
  ['/for-wallets', 'for-wallets.html'],
  ['/about', 'about.html'],
  ['/learn', 'learn.html'],
  ...LEARN_MODULES.map(m => [`/learn/${m.id}`, `learn--${m.id}.html`] as [string, string]),
])

export const REPORT_PATH = /^\/reports\/(\d{4}-\d{2})$/

/** The <noscript> block put after <div id="root"></div>; the template is returned unchanged without the div or body. */
export function insertNoscript(html: string, body: string | null): string {
  if (body === null || body === '') return html
  return html.replace('<div id="root"></div>', () => `<div id="root"></div>\n    <noscript>${body}</noscript>`)
}

// ── Monthly report ─────────────────────────────────────────────

/** Undo escapeMarkdown (monthlyReportArticle.ts): the text is HTML-escaped next, so the characters are safe as they are. */
function unescapeMarkdown(s: string): string {
  return s.replace(/\\([\\`*_[\]!<>~])/g, '$1')
}

/**
 * The article as HTML: "## " lines are h2, a block of "- " lines is a list, any other block a paragraph. Only the
 * constructs buildReportArticle writes; everything else is plain text.
 */
export function reportArticleHtml(r: MonthlyReport): string {
  const article = buildReportArticle(r)
  const text = (s: string): string => escapeHtml(unescapeMarkdown(s))
  const blocks = article.content.split(/\n{2,}/).map(b => b.trim()).filter(b => b !== '')
  const parts = blocks.map(b => {
    if (b.startsWith('## ')) return `<h2>${text(b.slice(3))}</h2>`
    const lines = b.split('\n')
    if (lines.every(l => l.startsWith('- '))) return `<ul>${lines.map(l => `<li>${text(l.slice(2))}</li>`).join('')}</ul>`
    return `<p>${text(lines.join(' '))}</p>`
  })
  return `<main><h1>${escapeHtml(reportArticleTitle(r.month))}</h1>${r.summary ? `<p>${escapeHtml(r.summary)}</p>` : ''}${parts.join('')}</main>`
}

// ── Loading ────────────────────────────────────────────────────

const fileCache = new Map<string, { key: string; html: string }>()

/** A prerendered page from <dir of index.html>/prerender/, re-read when the deploy replaces it; null when missing. */
export async function loadPrerendered(file: string, indexHtmlPath: string): Promise<string | null> {
  const path = join(dirname(indexHtmlPath), 'prerender', file)
  try {
    const st = await stat(path)
    const key = `${st.mtimeMs}:${st.size}`
    const hit = fileCache.get(path)
    if (hit?.key === key) return hit.html
    const html = await readFile(path, 'utf8')
    fileCache.set(path, { key, html })
    return html
  } catch {
    return null
  }
}

/** Frozen reports change only when a month is frozen again (by hand), so a short cache is enough. */
const REPORT_CACHE_MS = 10 * 60_000
const reportCache = new Map<string, { at: number; html: string | null }>()

/**
 * The <noscript> body for a page that answered 200 (`canonical` = its canonical URL), or null when it has none.
 * Never throws: a missing file or a failed report read gives null, and the page is served as before.
 */
export async function noscriptBodyFor(
  canonicalPath: string,
  deps: { indexHtmlPath: string; getReport: (month: string) => Promise<MonthlyReport | null>; now?: number },
): Promise<string | null> {
  const file = PRERENDER_FILES.get(canonicalPath)
  if (file) return loadPrerendered(file, deps.indexHtmlPath)
  const m = REPORT_PATH.exec(canonicalPath)
  if (!m) return null
  const month = m[1]!
  const now = deps.now ?? Date.now()
  const hit = reportCache.get(month)
  if (hit && now - hit.at < REPORT_CACHE_MS) return hit.html
  try {
    const report = await deps.getReport(month)
    const html = report ? reportArticleHtml(report) : null
    reportCache.set(month, { at: now, html })
    return html
  } catch {
    return null
  }
}

/** Test hook. */
export function _resetSpaBodyCachesForTest(): void { fileCache.clear(); reportCache.clear() }

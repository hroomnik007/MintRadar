// Static HTML of the pages whose content does not depend on live data (review 2026-12-15, P1), for readers that do
// not run JavaScript (search and AI crawlers, link unfurlers that read the body).
//
// Runs after `vite build` (package.json "build"). Each page is rendered with React's `prerender` (react-dom/static),
// which waits for lazy parts (the Learn module bodies), inside a MemoryRouter at its own path, through Vite's SSR module
// loader (CSS imports are ignored there). The output is the page's markup only, no <html>/<head>, written to
// dist/prerender/<name>.html. The backend (backend/src/spaBody.ts) puts it inside <noscript> after <div id="root">,
// so a browser that runs JavaScript never renders it and nothing about the page changes for people.
//
// Written after the build on purpose: the service worker's precache list is fixed by then, so these files are not
// precached. No new dependency: vite, react and react-router are already installed.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = join(root, 'dist', 'prerender')

/** Route → output file. Learn module routes are added from LEARN_MODULES. Mirrored by PRERENDER_FILES in spaBody.ts. */
const STATIC_PAGES = [
  ['/methodology', 'methodology.html'],
  ['/for-wallets', 'for-wallets.html'],
  ['/about', 'about.html'],
  ['/learn', 'learn.html'],
]

const vite = await createServer({ root, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
try {
  const { renderPage, learnModuleIds } = await vite.ssrLoadModule('/src/prerender/entry.tsx')
  const pages = [...STATIC_PAGES, ...learnModuleIds().map(id => [`/learn/${id}`, `learn--${id}.html`])]
  rmSync(outDir, { recursive: true, force: true })
  mkdirSync(outDir, { recursive: true })
  for (const [path, file] of pages) {
    const html = await renderPage(path)
    // A page that rendered its loading placeholder or nothing at all would claim content it does not have.
    if (html.length < 500 || html.includes('Loading…')) throw new Error(`prerender ${path}: incomplete output (${html.length} chars)`)
    writeFileSync(join(outDir, file), html)
    console.log(`prerender: ${path} → prerender/${file} (${html.length} chars)`)
  }
} finally {
  await vite.close()
}

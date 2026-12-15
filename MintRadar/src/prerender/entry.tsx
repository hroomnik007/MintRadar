// Entry for scripts/prerender-static.mjs (review 2026-12-15, P1): the static pages rendered to HTML at build time for
// readers that do not run JavaScript. Not part of the app bundle (nothing imports it); loaded by Vite's SSR loader only.
import { prerender } from 'react-dom/static'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import Methodology from '@/pages/Methodology'
import About from '@/pages/About'
import ForWallets from '@/pages/ForWallets'
import Learn from '@/pages/Learn'
import LearnModule from '@/pages/LearnModule'
import { LEARN_MODULES } from '@/constants/learnModules'

export function learnModuleIds(): string[] {
  return LEARN_MODULES.map(m => m.id)
}

/** The page at `path` as HTML, after every lazy part has loaded. */
export async function renderPage(path: string): Promise<string> {
  const { prelude } = await prerender(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/methodology" element={<Methodology />} />
        <Route path="/about" element={<About />} />
        <Route path="/for-wallets" element={<ForWallets />} />
        <Route path="/learn" element={<Learn />} />
        <Route path="/learn/:moduleId" element={<LearnModule />} />
      </Routes>
    </MemoryRouter>,
  )
  return new Response(prelude).text()
}

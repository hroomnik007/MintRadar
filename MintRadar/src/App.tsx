import { Suspense } from 'react'
import { createBrowserRouter } from 'react-router-dom'
import { AppShell } from '@/components/layout/AppShell'
import RouteError from '@/components/RouteError'
import Dashboard from '@/pages/Dashboard'
// Watchlist.css and MintDetail.css stay in the initial (render-blocking) CSS although their pages are lazy: Dashboard,
// the compare picker / comparison modal, the login modal and the cards rely on rules in them (.cmp-overlay, .cmp-modal,
// .md-watch-star, the .sk-* skeletons) and on their cascade position. Imported here, where the
// eager Watchlist / MintNaddr imports used to put them, so the bundled CSS order is unchanged
// (docs/claude/deploy-and-infra.md, "Code splitting & bundle layout").
import '@/pages/Watchlist.css'
import '@/pages/MintDetail.css'
// UI/UX review 2026-12-16 (S7): one dialog family; after the page CSS above so it wins over older per-dialog rules.
import '@/styles/dialogs-1216.css'
import '@/styles/controls-1216.css'
import '@/styles/review-1219.css'
import '@/styles/round3-1222.css'
import Learn from '@/pages/Learn'
import LearnModule from '@/pages/LearnModule'
import Wallets from '@/pages/Wallets'
import NotFound from '@/pages/NotFound'
// Moved into their own module (routerLazy.tsx) so this file's only export is
// `router` — a file mixing component exports with a non-component export
// breaks react-refresh's fast-refresh detection (react-refresh/only-export-components).
import { StatsPageHead } from '@/components/stats/StatsPageHead'
import { Stats, MintDetail, Tools, About, Methodology, ForWallets, ForOperators, Watchlist, MintNaddr, Reports, MonthlyReport } from '@/routerLazy'

// The fallback of the long lazy routes (Stats, Tools, Mint Detail, Watchlist, Nostr mint page, and since 2026-11-27 also About,
// Methodology and For wallets: CLS 0.11 on a phone) is as tall as the viewport, so the footer is already
// below the fold when the first frame is painted and does not jump out of view when the page arrives
// (docs/claude/stats-dashboard-watchlist-ui.md, "Layout shift rule").
const viewportFallback = (
  <div style={{ padding: '48px 0', textAlign: 'center', color: 'var(--text2)', minHeight: '100vh' }}>Loading…</div>
)

// The /stats fallback paints the page header (no data, not lazy) so the title and the description do not wait for the Stats
// chunk. The waiting note below it has the box of Stats' own `.stats-loading` (Stats.css is in the lazy chunk and is not
// loaded yet), and the whole fallback is as tall as the viewport for the same footer reason as viewportFallback.
const statsFallback = (
  <div style={{ minHeight: '100vh' }}>
    <StatsPageHead />
    <div className="stats-tabs-space" aria-hidden="true" />
    <div style={{ padding: '60px 20px', textAlign: 'center', color: 'var(--text3)', fontFamily: 'var(--font-body)', fontSize: 13, maxWidth: 'var(--dash-chrome-max)', marginInline: 'auto', width: '100%', boxSizing: 'content-box' }}>Loading…</div>
  </div>
)

export const router = createBrowserRouter([
  {
    element: <AppShell />,
    errorElement: <RouteError />,
    children: [
      // A page that throws is replaced inside the shell: the navigation stays (audit run-6, finding 4).
      {
        errorElement: <RouteError />,
        children: [
          { index: true, element: <Dashboard /> },
          { path: 'watchlist', element: <Suspense fallback={viewportFallback}><Watchlist /></Suspense> },
          { path: 'stats', element: <Suspense fallback={statsFallback}><Stats /></Suspense> },
          { path: 'tools', element: <Suspense fallback={viewportFallback}><Tools /></Suspense> },
          { path: 'about', element: <Suspense fallback={viewportFallback}><About /></Suspense> },
          { path: 'methodology', element: <Suspense fallback={viewportFallback}><Methodology /></Suspense> },
          { path: 'for-wallets', element: <Suspense fallback={viewportFallback}><ForWallets /></Suspense> },
          { path: 'for-operators', element: <Suspense fallback={viewportFallback}><ForOperators /></Suspense> },
          { path: 'reports', element: <Suspense fallback={viewportFallback}><Reports /></Suspense> },
          { path: 'reports/:month', element: <Suspense fallback={viewportFallback}><MonthlyReport /></Suspense> },
          { path: 'wallets', element: <Wallets /> },
          { path: 'learn', element: <Learn /> },
          { path: 'learn/:moduleId', element: <LearnModule /> },
          { path: 'mint/nostr/:naddr', element: <Suspense fallback={viewportFallback}><MintNaddr /></Suspense> },
          { path: 'mint/:url', element: <Suspense fallback={viewportFallback}><MintDetail /></Suspense> },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
])

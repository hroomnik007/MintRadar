# MintRadar — Claude Code Context

> Detailed sections of this file live in `docs/claude/` (see the index below). Read the matching file BEFORE working in that area. Pointers are plain text on purpose — do not `@`-import them. `docs/claude/archive/` holds history only (sections that describe superseded or removed behaviour); do not read it for current rules.

## Index — when you work on X, read docs/claude/Y.md first

| When you work on… | Read first |
|---|---|
| Writing code that fetches URLs, handles user input, authentication, headers or CSP | `docs/claude/backend-api-and-data.md` and `docs/claude/deploy-and-infra.md` |
| Backend `/api/*` endpoints, DB schema/tables, rate limits, cron jobs, notifications, NIP-98 auth | `docs/claude/backend-api-and-data.md` |
| Reliability Score, `prober.ts`, degraded/offline detection, NUT list / NUT tracking scope, score donut arc, Reliability vs Community Rating | `docs/claude/scoring-and-probing.md` |
| Mint discovery pipeline, relay lists, test-mint detection, "Most Reliable" panel, recommendation age gate | `docs/claude/discovery-and-relays.md` |
| Deploy pipeline, GitHub Actions, nginx/CSP/headers, service worker/PWA, OG tags, bundle/chunk-load recovery, dependency versions, backups | `docs/claude/deploy-and-infra.md` |
| `MintCard`, card badges, Mint Detail (header, figure strip, tabs, Keysets incl. the v3 chip, route canonicalization), `mintFormatting.ts` helpers | `docs/claude/card-and-mint-detail-ui.md` |
| Dashboard filters/default view, Watchlist UI, Compare feature, Stats page layout (incl. the keysets v3 row) | `docs/claude/stats-dashboard-watchlist-ui.md` |
| Monthly reports (`/reports`, `/reports/YYYY-MM`, `monthly_reports` table, the Stats entry and month lines, the monthly Nostr article) | `docs/claude/monthly-reports.md` |
| Colors and tokens (`--copper`, `--bg`, palette), typography, `--dash-chrome-max` page width, **badge/chip text must reach 4.5:1 (derive tones with color-mix from tokens)** | `docs/claude/design-palette-and-chrome.md` |
| Tools page, Best Mint Wizard, Token Inspector | `docs/claude/tools-page.md` |
| The `/methodology` and `/for-wallets` pages, `METHODOLOGY_VERSION` / `METHODOLOGY_CHANGES`, `WALLET_MINT_FIELDS`, the sitemap, footer links | `docs/claude/methodology-and-wallet-pages.md` |
| Reviews (kind:38000), `mint_reviews` sync, `sharedPool` | `docs/claude/reviews-and-nostr.md` |
| Signed mint health assertions (Nostr kind 30385, `healthAssertions.ts`/`healthPublisher.ts`, `ATTESTATION_SERVICE_NSEC`, the own-relay allow-list `privileged-pubkeys.txt`) | `docs/claude/nostr-health-assertions.md` |
| What the browser contacts outside our origin (relays, mints, NIP-05 hosts, avatars, QR), Best Mint wizard direct fetches | `docs/claude/third-party-requests.md` |
| Mobile layout, navbar, overflow fixes, tooltips, chart focus ring, **modal dialogs (`useModalFocus`, role/aria-modal/name, focus trap/restore)** | `docs/claude/mobile-and-tooltips.md` |
| Writing or changing an **e2e spec** (`e2e/`): waits, held mocks, the settle helpers, the permanent contract specs, allow-lists, tooltip expected counts, known application findings | `docs/claude/e2e-conventions.md` |
| The `/about` page (privacy notice): its claims and their sources; **update `About.tsx` when what is stored, logged, backed up or contacted changes (full trigger list in the file)** | `docs/claude/privacy-and-about.md` |
| What is planned after the public announcement: week-by-week backlog, "only on feedback" items, fixed future dates | `docs/claude/post-announcement-backlog.md` |
| Security audit history, hardening rationale, external reviews, ESLint cleanup | `docs/claude/security-audit-and-reviews-history.md` |

## Project
Privacy-first Cashu mint monitoring PWA.
Live: https://mintradar.org
GitHub: https://github.com/hroomnik007/MintRadar

## Server
Sensitive values are in CLAUDE.local.md (gitignored) — ask the developer

- VPS: $VPS_HOST, user: $VPS_USER
- Frontend: $VPS_DIST_PATH (served by Nginx)
- Repo: $VPS_REPO_PATH
- Backend: Node/Express, port $BACKEND_PORT, Docker
- DB: PostgreSQL in Docker ($DB_NAME, user: $DB_USER)

## Stack
- Frontend: React 19 + TypeScript + Vite 8 + TanStack Query v5 + Zustand + Dexie (IndexedDB) + Recharts + vite-plugin-pwa
- Backend: Node.js 26 + Express 5 + TypeScript + pg (PostgreSQL 19) + nostr-tools
- Auth: Nostr NIP-07 (nos2x-fox, Alby) + nsec manual entry (key held in memory for the session to enable signing, zeroed on logout — see Nostr Login below) + NIP-46 bunker (implemented, nostr-tools/nip46 BunkerSigner)
- Fonts and CSS: MintRadar Sans + MintRadar Sans Mono (self-hosted subsets of Mona Sans, OFL; the wordmark alone stays DM Sans), CSS variables with the "patina/copper" palette, copper `--action` for anything clickable; hex values, tokens and the type rules: `docs/claude/design-palette-and-chrome.md`.

## Architecture
- Watchlist: IndexedDB only (never on the server). Public mint history: PostgreSQL. `/api/*` is proxied by Nginx to the backend.
- Cron every 5 min probes `/v1/info`: a mint is ONLINE only on a 2xx (`res.ok`) with valid JSON whose `nuts` is an object (`backend/src/prober.ts`).
- Notifications: sent only by the server (NIP-17 DMs); the browser never publishes DMs. Reviews: NIP-87 kind:38000, read/written by the browser. Details: Index table.

## Hard invariants (one-line rules; details in the linked docs/claude files)

- Icon proxy `GET /api/mint/icon`: every mint `<img>` goes through it (never a mint-supplied `icon_url`); known mints only, `safeFetch`, raster only, any failure → 204; nginx reduces the icons to at most 144 x 144 px, the proxy rejects icons above 2048 px, the nginx part is applied by hand. Details: `docs/claude/backend-api-and-data.md` ("Icon proxy", "GET /api/mint/icon") and `docs/claude/deploy-and-infra.md` ("Mint icons resized by nginx").
- Outbound API calls use `safeFetch`. The root `SimplePool` in `discovery.ts` / `reviewsSync.ts` is NOT DNS-pinned (safe only because its relay lists are hardcoded; a dynamic list must use `DnsPinnedWebSocket`). Details: `docs/claude/discovery-and-relays.md` ("Discovery pipeline").
## Relay lists and mint icons
- Relay lists live in 4 places and must be changed together: frontend `DISCOVERY_RELAYS` + `PROFILE_RELAYS` (`src/core/nostr/relays.ts`), backend `DISCOVERY_RELAYS` (`discovery.ts`), backend `NOSTR_REVIEWS_RELAYS` (`index.ts`); the backend cannot import the frontend file. Details: `docs/claude/discovery-and-relays.md`.
- Token Inspector shows a mint icon only for tracked mints; never build an icon URL from a token. Details: `docs/claude/tools-page.md` ("Token Inspector").

## Key features
Pages: Mints (the Dashboard route: mint grid, filters, sort), Mint Detail, Compare (up to 4 mints), Stats, Monthly reports, Tools (Best Mint Wizard, Token Inspector), Watchlist (Nostr login), For wallets (API), Methodology (scoring), Learn (5 modules), About. Details: Index table above.

## Deploy workflow
Deploys run in CI (`.github/workflows/deploy.yml`): a push to `main` first runs backend lint + typecheck, frontend `tsc -b` + `eslint src` and the backend and frontend unit tests (`test` job), then `build` makes the backend image and the frontend on the runner, and `deploy` signs them (GitHub attestation) and sends them to the server, which installs only a verified build of `main` (`deploy/ci-gate.sh`). There is no manual rsync or SSH step.
Commit with the "Git rules" below, then `git push origin main && git push gitea main` and check the CI result. Details, nginx (applied by hand) and server notes: `docs/claude/deploy-and-infra.md`.

## Git rules (several sessions can touch this checkout)

- **Never `git add -A` and never `git commit -a`.** Stage only the files you changed: `git add <paths>`.
- **Before every task** print `git status`, `git stash list` and `git log --oneline -5`. If there are uncommitted changes you did not make: stop and ask.
- **Before every commit** run `git status` and `git diff --cached --stat`. If a file you did not touch is staged: stop and ask.
- **Do not run two sessions in the same checkout at the same time.**
- **If you must change a file another session has modified** (`git diff` shows changes you did not make), stage only your own hunks with `git add -p` and say so in your report.
- **After every push** check the CI result for your commit (`gh run list --limit 3`) and report it first.
- **Remotes: `origin` (GitHub) is the source of truth; local `main` tracks `origin/main`.** Push with one command from one sha: `git push origin main && git push gitea main`. **NEVER `git pull`, `git rebase` or `git merge` from gitea.** If the push to gitea is rejected or the host is unreachable: report it and STOP (no rebase, merge or force). Realigning a diverged gitea: see `docs/claude/deploy-and-infra.md` ("Gitea remote").

## Nostr Login
Three methods (NIP-07, nsec, Amber/NIP-46 bunker) in the login modal of `AppShell.tsx`; implementation details: `docs/claude/reviews-and-nostr.md` ("Login methods").
- **nsec is held in memory only** (`activeNsecPrivkey`), never written to any storage API, zeroed on logout. It does not survive a reload.
- Remote-signer (`onauth`) URLs are opened only as `https://` with `noopener,noreferrer` (`openRemoteSignerAuthUrl()`), and a cancelled `initBunkerQR` pairing must commit no state. History and reasoning: `docs/claude/security-audit-and-reviews-history.md` ("Nostr Login: 2026-09-07 audit fixes").

`sessionStorage` (Zustand persist) stores only the public `NostrProfile` `{ pubkey, npub, name, picture }`. The user's own private key (nsec) is never written to any storage API. **One exception, by design:** a NIP-46 remote-signer session keeps its throwaway *client* key in `sessionStorage` (`bunkerClientSecretKey`, with `bunkerURI` and `bunkerPubkey`; `src/core/nostr/bunkerSessionKeys.ts`) so the pairing survives a reload of the tab. It is not the user's key and is removed on logout, but anyone who can run script on the page can use it to send signing requests to the user's signer while the signer still allows this app; do not move it to `localStorage` or keep it beyond the tab session (the owner refused "remember this device"). For nsec logins the raw key is held in JS memory only (see above), which is a deliberate trade-off (enables signing) — do not add any persistence for it without re-confirming with the maintainer, since that would defeat the "in-memory only, lost on reload" guarantee.

## Watchlist Persistence
**Rule:** Logout MUST call `resetInMemory()`, NOT `clearWatchlist()`; Dexie must survive logout (a cleared Dexie plus an empty relay answer would lose the watchlist for good). Why and implementation: `docs/claude/stats-dashboard-watchlist-ui.md` ("Watchlist Persistence").

## Testing Infrastructure

### Test suites

No test counts are kept in this file (they drift). Each suite prints its current number when it runs:

| Suite | Tool | Location | Current count |
|-------|------|----------|---------------|
| Backend (unit + integration + security) | Vitest | `backend/src/__tests__/` (incl. `integration/`, `security/`) | `(cd backend && npm test)` prints "Test Files" and "Tests" |
| Frontend unit | Vitest | `src/__tests__/` | `npm test` prints "Test Files" and "Tests" |
| E2E | Playwright | `e2e/` | `npx playwright test --list` prints the number of tests and spec files; known skips are marked in the specs |

### Run commands

Run from the app directory (the one holding `package.json`, `e2e/` and `backend/`). Each command is self-contained, so the block can be pasted as-is:

```bash
# Backend (unit + integration + security)
(cd backend && npm test)

# Frontend unit
npm test

# Types (src + node + e2e) and lint (src + e2e); the production build does not check e2e
npm run typecheck
npm run lint

# E2E
npm run test:e2e
```

## Verification policy
Pick the tier by the risk of the change; each tier includes the one before it. Backend: its own lint, typecheck and build.
- **Tier 1, small changes** (documentation, comments, texts, CSS of a single page, e2e-only changes): `npm run typecheck`, `npm run lint`, a production build, and ONLY the targeted specs of the touched area. No full unit suites needed locally (CI runs them before the deploy; lint, typecheck and e2e run in CI too, see the last bullet). No full e2e. Docs-only changes need no suites at all.
- **Tier 2, shared frontend changes** (a component or utility used on several pages, frontend logic): Tier 1 plus the whole backend suite (`cd backend && npm test`) and the whole frontend suite (`npm test`), and the targeted e2e specs of every affected area.
- **Backend-only changes** (`backend/src`, its tests and docs; no API shape, frontend, workflow or build configuration change): backend lint, typecheck, build, the whole backend suite and, when the change touches the database, the backend integration tests against a throwaway Postgres. NOT a full e2e run: e2e mocks the whole API and says nothing about backend code.
- **Tier 3, risky changes** (API shapes, dependency updates including Dependabot bumps, build or router configuration, login and key handling, notifications, anything that touches many pages): Tier 2 plus ONE full e2e run (`npm run test:e2e`) before pushing. A second full run only to investigate flakiness.
- **Milestones:** one full e2e run before announcing the project to others and after a batch of Dependabot updates.
- A task prompt names its tier; if it does not, the task decides by the rules above and says which tier it chose in the report. A full e2e run is never added "just in case" to a Tier 1 or Tier 2 change.
- CI (the `test` job in `deploy.yml`) runs backend lint + typecheck, frontend `tsc -b` + `eslint src` and the backend and frontend unit tests before every deploy (the `Unit tests` workflow runs the same two suites on pull requests), and the server runs the production build during the deploy. The `CI (lint + e2e)` workflow (`ci.yml`, since PR #199) runs lint, typecheck (frontend and backend) and the Playwright e2e suite (4 shards) on every pull request and every push to `main`, but it is a separate workflow: the deploy does not wait for it (`deploy` needs only `test`), so a red e2e run is a report, not a gate. Lint and typecheck of `src` and `backend/src` DO gate the deploy (since 2026-12-10); e2e specs are deliberately left out of that gate.

## Docs rule
A change to user-visible behaviour, to which hosts the browser or the server contacts, or to what is stored about people or for how long updates the matching `docs/claude/` file in the SAME commit; if a public statement changes, also `About.tsx` and `docs/claude/privacy-and-about.md`.
A change to the Reliability Score formula (component weights, the audit rule, the version rule, the new-mint cap, the recommendation gate) also adds a `METHODOLOGY_CHANGES` entry and bumps `METHODOLOGY_VERSION` in the SAME commit (`backend/src/shared/methodology.ts` and its frontend copy `src/utils/methodology.ts`) and updates the `/methodology` page data (`src/constants/methodologyPage.ts`) — its test fails otherwise; a new field of the wallet API's mint object needs its line in `WALLET_MINT_FIELDS` (`docs/claude/methodology-and-wallet-pages.md`).

**README and CONTRIBUTING:** the root `README.md` is the only README. A number in it must be pinned to a code constant in `src/__tests__/readmeFacts.test.ts` (otherwise generalise it or link to `/methodology`); the rules, bans and install-step notes are in that test's header comment.

## Key rules
- **Before starting ANY new task, check `git branch --show-current`.** If it isn't `main`, find out why (a PR awaiting merge vs. a forgotten checkout) before committing anything.
- NEVER modify anything not explicitly requested
- A failed API call is never shown as a mint state (offline / unknown / "Not a tracked mint" / zero counts): show `LoadError` (`src/components/LoadError.tsx`, fixed text + Try again) instead; `docs/claude/stats-dashboard-watchlist-ui.md` ("Error states")
- New tooltips use the `InfoTooltip` component (`src/components/InfoTooltip.tsx`) with a label or `about` — never a `title` attribute for an explanation and never a bespoke popup; contract and how to add one: `docs/claude/mobile-and-tooltips.md`
- ALWAYS run `npm run typecheck` (`tsc -b && npm run typecheck:e2e`) before the build; `npm run lint` is `eslint src e2e`. `npm run build` deliberately does NOT check e2e, and `tsconfig.e2e.json` must never be added to the `tsconfig.json` references (a spec type error must not fail the deploy); details: `docs/claude/deploy-and-infra.md`.
- Never rsync `dist/` by hand: CI deploys on push to `main`
- ALWAYS push to both remotes: `git push origin main && git push gitea main`
- Commit messages: a short imperative sentence. The prefixes the repository actually uses (`fix:`, `style:`, `feat:`, `test:`, `e2e:`, `docs:`, `chore:`) are allowed, not required.
- Node 26 is required since 2026-12-13 (`engines`, `.nvmrc`, Dockerfile, every workflow; it was 22): Node 20 fails the frontend and backend unit suites with `webidl.util.markAsUncloneable is not a function`; `docs/claude/deploy-and-infra.md` ("Dependency policy")
- New dependency: only with a written reason in the commit message, prefer Node/browser APIs and packages already installed, no packages with install scripts; rules, the quarterly audit method and the kept-on-purpose list are in `docs/claude/deploy-and-infra.md` ("Dependency policy")
- Security: always audit new code for SSRF, rate limits, XSS
- Outbound connections to non-hard-coded hosts go through `backend/src/ssrf.ts` (`safeFetch`, `safeLookup`, `DnsPinnedWebSocket`); every nostr-tools pool connects with `RelayWebSocket` (`wsPolyfill.ts`) so a connection error never becomes an uncaughtException; rule table, tests and icon-proxy failure reasons: `docs/claude/backend-api-and-data.md` ("Network layer")
- Security: `verifyEvent()` from nostr-tools must be called on all inbound Nostr events (frontend hooks and backend discovery). Profiles (kind:0) and other replaceable events are used only from the requested author and the NEWEST valid event wins (`src/core/nostr/profileEvents.ts`, `pickNewestProfileEvents` in `backend/src/profilesSync.ts`; follow list: `fetchFollowRecs`); details in `docs/claude/reviews-and-nostr.md` ("Nostr data rule")

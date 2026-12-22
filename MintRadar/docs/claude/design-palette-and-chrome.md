# MintRadar — Patina/Copper palette, typography, cross-page chrome width (split from CLAUDE.md)
> Note: references like "see X below" in this file may point into another docs/claude file; the map is the index in CLAUDE.md.
## Cross-page chrome width unification — `--dash-chrome-max` (2026-09-11)

A same-day wave of CSS-only refactors made every "dashboard-chrome" page (Stats, Watchlist,
Tools, Learn, Wallets) share Dashboard's content column width, so a card grid's left edge lines
up across pages instead of each page picking its own width independently.

**1) What `--dash-chrome-max` is and where it's defined**

`src/index.css` (`:root`, alongside `--page-pad`):
```css
--dash-chrome-max: calc(300px * 4 + 16px * 3 + var(--page-pad) * 2);
```
i.e. 4 cards at their 300px max width + 3× 16px inter-card gaps + the two `--page-pad` side
gutters (border-box, so the gutters are included in the cap, not added on top). It's the single
source of truth for "the page-content shell width used by every dashboard-chrome page" — any page
whose card grid should left-align with Dashboard's `.mint-grid` uses this exact `max-width`
(with `margin-inline: auto` + `padding-inline: var(--page-pad)`, or the equivalent) so the first
card's left edge lines up across pages. It moved here from being locally duplicated on
`.dashboard` and `.watchlist-page` (commit `6222f29`) specifically so Learn/Wallets could adopt
the identical value without a second copy drifting out of sync.

**2) Which pages/components use it now**

`Dashboard.css` (`.stats-bar`, `.dashboard-controls`-adjacent chrome, `.mint-grid`, plus a
`calc(var(--dash-chrome-max) - var(--page-pad) * 2)` variant for one inner panel that needs the
box width *without* re-adding the gutters), `Watchlist.css` (`.wl-body`/`.wl-controls`/
`.wl-grid`), `Stats.css` (`.stats-metrics` hero row, `.stats-hero-grid`, `.stats-cards-grid`),
`Tools.css` (`.tools-grid`), `Learn.css` (index header + card grid) and `LearnModule.css`
(article pages, so index → module navigation doesn't shift content width), and `Wallets.css`
(header, card grid, "Run your own mint" block) — three separate `max-width: var(--dash-chrome-max)`
declarations there for its three content blocks. Decorative full-bleed bands (`.learn-hero`,
`.wallets-hero`, `.stats-header`, the site nav) are deliberately **not** capped — only content
columns that hold card grids or controls are.

**2b) Rule: every Dashboard view uses the shared container edges (2026-10-03)**

Every Dashboard view — card grid (`.mint-grid`) and list table (`.mint-list-table-wrap`) — must have the
same left/right content edges as the search row (`.dashboard-controls`), the stats strip
(`.dash-status`) and the navbar inner row: `--dash-chrome-max` capped, `--page-pad` gutters, centred.
`.app-content` keeps its older 1400px cap, so a view with only `margin-inline: var(--page-pad)` overshoots
the content by ~58px per side on wide screens (that was the list view's bug). `.mint-list-table-wrap` now uses
`width: calc(100% - var(--page-pad) * 2); max-width: calc(var(--dash-chrome-max) - var(--page-pad) * 2); margin-inline: auto`
and scrolls its table inside itself (`overflow-x: auto`) when narrow; it never widens the page. List rows
have a fixed 56px height (`.mint-list-row` + `.mint-list-td-name`, which is `display:flex` and so needs the height
itself to centre) so rows without a hostname line match the two-line rows. Edge alignment is enforced by
`e2e/dashboard-container-edges.spec.ts` (list + cards at 1920–1100px, no page overflow at 900/768/390, equal row heights) —
any new Dashboard view needs a case there.

**2c) Rule: every page's main containers share the navbar's content edges — tested (2026-10-03)**

On every main page (Dashboard grid/list/Filters panel, Watchlist, Stats, Tools, Wallets, Learn, Learn module, Mint Detail
tabs, footer) each main structural container has the same left/right edge as `.navbar-inner`'s content box (±1px), on either
its content box or its border box depending on the container. Intentional exceptions: full-bleed bands (`.learn-hero`,
`.wallets-hero`) and the Compare modal, which only have to stay inside the viewport. `e2e/content-edges.spec.ts` holds the
per-page container table (selector + rule + box) and measures at 1920/1536/1440/1280/1100/900/768/640/390px after fonts are
loaded, animations are off and the boxes are stable for two animation frames; a new page or container must be added there.
`EDGES_REPORT=<file>` turns the spec into a read-only measurement dump. A measured mismatch that cannot be fixed yet is marked `test.fixme` in the spec with
the measured difference (none open at the moment). The ≤640px footer rule uses `var(--page-pad)` too, so the footer's inner row matches the navbar at every width.

**2d) Learn article column (L1, 2026-10-29)**

The Learn index (`/learn`) is, since the 2026-11-19 redesign, a numbered list of the modules beside "The short version" (`card-and-mint-detail-ui.md`, "Learn index and article"); the article is 16px / 1.62 (17px on desktop until the type scale of 2026-12-22) in a column of at most 68 characters (the 780px below is history). The five module pages (`LearnModule.css`, `KeyTakeaway.css`, `LearnDiagrams.css`) keep the chrome-width page shell (`.learn-module-page`), with the article `.learn-module` centred at `max-width: 780px` (was 720px; the same column as `.about-text` on /about, /methodology, /for-wallets, which have their own `.about-*` rules and were not touched). Body text (`.learn-content p`, `li`, the Key takeaway quote) is 16px / line-height 1.7 (was 14px); h1 28px (22px ≤700px), h2 18px, inline code 14px, CTA 15px, module footer title 15px, diagram labels 13–14px. 16px in 780px gives about 100 characters per line at 1440px (14px in 720px gave about 108); a 70–80 character line would need a column of roughly 560px, which was not chosen. Phones keep full width minus `--page-pad`; the small mono labels (`.learn-nav-dir`, `.key-takeaway-label`, `.risk-link-label`) are 12px at ≤767px / ≤620px. Tests: `Learn article column` in `e2e/learn-module.spec.ts`.

**3) State before this wave**

Each page defined its own width independently, so first-card left edges did not line up across
pages: `.dashboard`/`.watchlist-page` each hardcoded their own copy of the same 4-card formula
(already identical in value, just duplicated); Stats' hero tile row and panel grids, Tools'
`.tools-grid`, Learn's index/module pages, and Wallets had no shared cap at all — some were wider/
full-bleed with more empty space around fewer cards (explicitly called out for Watchlist's old
grid in `20275db`), and Watchlist's card grid additionally centered itself independently inside
its flex column rather than sharing one width-capped box with the rest of the page (`18482fc`).
Landing order: `20275db` (Watchlist grid width/gap only) → `18482fc` (Watchlist's whole content
column, not just the grid) → `6222f29` (lifts the token onto `:root`, applies to Learn/Wallets/
Watchlist) → `32bbe47` (Tools + Stats) → `a688aee` (caps the Stats-page-style `.stats-bar` hero
row specifically, matching `.mint-grid`/`.dashboard-controls`) → `fcea79e`/`1dd9cba` (Stats panels
reuse Dashboard's actual card classes/tokens, not just the same outer width — see below).

- **`fcea79e`** — Stats' 5 hero tiles (Mints Tracked / Online Now / Avg mint uptime 24h / Median
  Latency / NUTs in Spec — no tile added/removed) switched from Stats' own `.stats-metric-card`/
  `.smc-*` rules to Dashboard's actual `.stat-card`/`.stat-label`/`.stat-row`/`.stat-icon`/
  `.stat-figure`/`.stat-value`/`.stat-note`/`.stat-unit` classes, so they match Dashboard's stat
  cards pixel-for-pixel (height, padding, radius, border, icon-well fills). The uptime tile keeps
  its own dynamic `uptimeColor()` value and its (i) tooltip trigger (`.smc-label-info`) as the one
  Stats-only addition on top of the shared classes.
- **`1dd9cba`** — Stats' panel chrome (`.stats-panel`, `.stats-nut-rows-grid`) switched from a
  hardcoded 10px-radius recipe to the same literal tokens `.mint-card`/`.stat-card` use
  (`var(--surface)`, `var(--border)`, `var(--r)`); `.stats-panel-title` now matches Dashboard's
  `.stat-label` typography (10px uppercase, 0.1em tracking, `var(--text-dim)`/`--t2`, body font)
  instead of its own 12px/mono heading style; the Software-in-Use row chrome (`.sw-row`) now
  shares Most Reliable/Movers' `.stats-top5-row` border+radius recipe, unifying all 3 inner
  list-row types onto one chrome. Also **dropped the green/copper alternating decorative bar
  colors** on Software in Use and Geographic Distribution (forced to one mint-green fill,
  `!important` over the per-row inline color `Stats.tsx` computes) — NUT Coverage's adoption
  bars, the "Behind current release" freshness bar, and Reliability Score Movers' up/down deltas are
  untouched since those colors are real signal, not decoration. No formula/NHI/modal changes.

**4) Geographic Distribution refactors (`6812cf9` / `d87e462` / `360f285` / `59a3984`)**

Four passes, same day, landing in this order:
- **`6812cf9` — two-column layout, show all current locations.** `geoDist.top` now renders as
  two `.stats-geo-cols` CSS-grid columns (`grid-auto-flow: column`, column 1 fills top-to-bottom
  before column 2, same sort order as before); `Stats.tsx` computes `geoRows = ceil(top.length/2)`
  as the explicit `grid-template-rows` so both columns balance evenly. `computeGeoDistribution`'s
  `topN` argument went **10 → 20** — two 10-row columns keep the panel at its old single-column
  height while covering essentially every distinct location the network currently has, so "View
  others" drops out on its own once everything fits (its gating condition is unchanged). New
  480px breakpoint reverts to one column on narrow phones. `geoLabel()`/`CDN_BUCKET` grouping and
  `computeGeoDistribution`'s own default/unit tests are untouched — only this call site's `topN`.
- **`d87e462` — adoption/coverage bars removed.** Geographic Distribution rows dropped their
  `.dist-track`/`.dist-fill` progress bar entirely, keeping just the city/label and count (the
  per-row `barColor`/`pct`/`idx` that only fed the bar are gone from the row map). `geoColor`
  (used for the label's own text color) is unchanged. The same commit also removed NUT Coverage's
  adoption bar (`.snr-bar-track`/`.snr-bar-fill`) — kept the chip/name/`"N/N"` count, whose color
  still tracks the adoption ratio (`barColor` logic unchanged, just no bar to paint); the row grid
  columns collapse accordingly. Software in Use's own bars (and the "Behind current release" bar)
  are untouched — those classes are still used there, just no longer by Geographic Distribution.
- **`360f285` — city-label ellipsis-cut fix.** Two-layer bug: (1) JS — `shortenCity()` in
  `Stats.tsx` was slicing any city name over 12 chars to 11 chars + `…` **before** it reached the
  DOM, so no amount of CSS could undo the already-truncated string; the length-based cut was
  removed (the deliberate `CITY_SHORT` renames — `"Frankfurt am Main"` → `"Frankfurt"`, `"Saint
  Petersburg"` → `"St. Petersburg"` — are kept, those aren't truncation). (2) CSS —
  `.dist-label-city` now overrides the base `.dist-label`'s nowrap/ellipsis with
  `white-space: normal` + `overflow-wrap: break-word` so a full name can wrap onto a second line;
  scoped to `.dist-label-city` only, Software in Use's plain `.dist-label` keeps single-line
  truncation. `.dist-row` also gained `min-width: 0` — inside `.stats-geo-cols`' grid columns, a
  grid item's implicit `min-width: auto` otherwise lets an unbroken long word blow out the column
  regardless of `overflow-wrap`.
- **`59a3984` — responsive row cap.** Desktop (>700px) unchanged (`topN=20`, two columns).
  Mobile (≤700px) is now capped to the **top 5** locations in a single column (same
  `computeGeoDistribution` `topN` param, no aggregation change) — previously mobile inherited the
  desktop `topN=20` list, producing 10–20 stacked rows on a phone; "View others" now opens the
  same `MoreLocationsModal` with whatever didn't make the cut. New `useMediaQuery(query)` in
  `useIsMobile.ts` (`useIsMobile` is now a thin wrapper over it) lets this panel use its own
  **700px** breakpoint instead of the app's standard 768px; `.stats-geo-cols`' single-column
  media query was widened from 480px to the same 700px to match.

**5) Typographic passes (`2f7eb8e` / `afca9f5`)**

- **`2f7eb8e` — mint card Reliability Score / rating type sizes.** `.card-reliability-score`: 25px → 27px
  desktop, 26px at the existing ≤600px breakpoint. `.card-reliability-rating`: 12px → 14px, and gained
  `font-weight: 500` (was unset/400). Latency block, card name, and `.card-pills` untouched — see
  "MintCard Reliability block" above for where `.card-reliability` itself lives on the card.
  **2026-09-19 follow-up:** `.card-reliability-star` (the ★ glyph itself, next to `.card-reliability-rating`'s
  number) was still 13px — small enough on desktop to read as an afterthought next to the bumped
  rating number beside it — bumped to 16px.
- **`afca9f5` — Tools/Stats "larger, more legible list rows" pass.** Tools page: `.tool-title`
  (card titles — "Token Inspector" / "Best Mint for Me") 12px `var(--text2)` → **16px**
  `var(--text)` (uppercase/letter-spacing/mono kept, only size+color changed); `.tool-subtitle`
  11px `var(--text3)` → 13px `var(--text2)`; `.wizard-q` (wizard step questions) 14px → 16px.
  Stats list rows, 11–12px → **13px**: `.dist-label` (Geographic Distribution city names —
  Software in Use's own name span keeps its separate 13px inline override, so only the geo panel
  visibly changed here), `.snr-nut-name` (NUT Coverage row titles), the Most Reliable name div
  (both Reliable/Reliability tabs), Reliability Score Movers' name div (its hostname subtitle stays 10px).
  `.stats-panel-title` (section titles like "GEOGRAPHIC DISTRIBUTION") was already 10px uppercase
  and confirmed unchanged. Dashboard hero/explainer/mint cards untouched — no Dashboard files in
  this diff. Geographic names' wrap-not-truncate behavior (`360f285`, above) was verified to still
  hold at the new 13px size.

## Typography & Design System Notes

**Current faces: see "Type change, phase 1 of the redesign (2026-11-18)" below.** DM Sans, JetBrains Mono and the
`ui-monospace` data stack described in older sections of this file were retired on that day.

**Stat box padding** — Desktop: Dashboard `.stat-card` and Stats `.stats-metric-card` both use `14px 20px`. MintDetail `.md-sc` uses `12px 16px` intentionally (tighter layout, product decision — do not "unify" without confirmation). Mobile: Dashboard reduces to `10px 14px` at `≤600px`; Stats reduces to `10px 14px` at `≤700px`.

**Mint Info value rows** (MintDetail) — all value `<span>` elements use `.md-info-value` class only, with no inline color/weight/family overrides. Inline `color: var(--text2)` previously made bold text look dim. Full description keeps `style={{textAlign:'left', maxWidth:'none', lineHeight:1.5}}` for layout only.

**Text colors (as of 2026-07-24 redesign)** — `--text` (`#f2f7f4`) for primary/bold values, `--text2`/`--text-dim` (`#b7c8c0`) for secondary/muted, `--text3`/`--t3`/`--text-faint` (`#9aada4`) for tertiary labels. These replace the old DM Sans v2 values (`#F0F2F7`/`#8B90A0`/`#AAB4C7`). **2026-09-04:** `--t3` was `#86988f`, which measured only **4.03:1** on `--surface-card` (`#223a2f`, the mint-card background) — below the WCAG 2.1 AA 4.5:1 threshold for normal text, and `.card-host` / `.latency-label` / `.latency-value.muted` on every Dashboard/Watchlist mint card use it. Bumped to `#9aada4`: now 5.18:1 on `--surface-card`, 7.14:1 on `--bg`, 6.73:1 on `--surface`, 6.26:1 on `--elevated` — AA-clean on every real background. Still clearly the muted tier (L\* 0.39 vs `--t2` 0.55 / `--t1` 0.92).

## Visual Redesign — "Patina/Copper" Palette (2026-07-24)

**Why:** the original palette (pure `#000` background + full neon green) had low contrast on
secondary text and a "punk"/cheap look on buttons (solid color fill, large pill radius with
no subtlety). The new palette fixes both.

**Source of truth:** the design system now lives directly in code, not in a separate
mockup file. Colors/tokens are defined in `src/index.css` (see the CSS custom properties
listed below); component patterns are established by existing shared components (e.g.
`src/components/mint/MintCard.tsx`, `src/components/learn/KeyTakeaway.tsx`). Check those
before changing colors or introducing new component patterns.
(`mintradar_redesign_mockup.html`, previously kept at the repo root as a reference mockup
for this redesign, was deleted once the palette/components below landed in code — do not
recreate it or reference it as if it still exists.)

**New design tokens (`src/index.css`):**
- `--bg` / `--surface` / `--surface-2` / `--surface-3` — dark "verdigris/patina" green-gray instead of pure black (`--bg: #0b1512`)
- `--text` / `--text-dim` / `--text-faint` — see Typography section above for exact values and contrast verification
- `--green` / `--green-bright` — muted "patina" green instead of neon (reference: patina on coins)
- `--copper` — new secondary accent (reference: coin minting); alternates with green on the Stats page's Software-in-Use and Geographic-Distribution bars
- `--amber`, `--red` — semantic colors (fresh/warning, offline/error)
- every color has a `-soft` and `-soft-strong` variant, used for tonal backgrounds/borders instead of solid fills (`--red-soft-strong` rgba(219,106,93,.3) added 2026-10-01 so red has the same trio as green/amber/copper)
- `--font-mono-data` — system `ui-monospace` stack for numeric values only (see Typography section)
- `--radius-m` (10px) — smaller radius for buttons, replacing the old large pill shape
- fonts remain 100% system/self-hosted — no Google Fonts, no external CDN, zero tracking

**Component changes:**
- Buttons (`Login via Nostr`, `Connect`, `+Submit mint`, `+Watch`, `Compare`) — solid neon fill → tonal outline style
- Dashboard mint cards — removed the per-status colored border/gradient (previously every card had a green-tinted border/background regardless of online/offline state); now a neutral border, with color reserved for the status dot and the reliability-score chip only
- Login modal — option cards (Nostr extension/nsec/Amber) get a green tonal border+background only when selected; the nsec security notice box changed from yellow to copper
- Reliability Score ring (Mint Detail) — fixed `--green-bright` ring color (no longer colored by score band), track `--surface-3` — the ring is now purely visual, the score band ("High/Moderate/Low Reliability") is still conveyed by the badge text below it
- `mintAgeBadge()` (`src/utils/mintFormatting.ts`) — Established badge → new tonal green, Fresh badge → copper/amber (was blue); Veteran/OG badges intentionally unchanged (out of scope). **Superseded 2026-09-08: the card no longer shows these badges at all — see "Card badges" below.**
- Stats page — progress bars alternate green/copper by row index instead of one fixed color for all

**Audit reliability score:** see the shared-module note under "Reliability Score calculation" above.

**Audit data source (resolved 2026-08-06):** `audit.8333.space`'s `GET /mints/` API (paginated,
100/page) returns cumulative lifetime counts for `n_mints`/`n_melts`/`n_errors` — these are kept
(as `audit_n_*`) purely for the display-only all-time line on the Audit tab. The Reliability Score's audit
component now matches the reference `pablof7z/cashu-mint-audit` project's approach: it uses a
rolling window of each mint's last ~100 swaps, fetched per-mint from `GET /swaps/mint/{id}`
(`audit_recent_total`/`audit_recent_errors`) — see "Discovery pipeline" above. A mint with fewer
than 3 recent swaps scores as "Unknown" (2.5, same neutral default as no audit data at all)
instead of a misleadingly precise error rate from a tiny sample.

**Manually added mint:** `mint.hanbitkorea.org` was found via an `audit.8333.space` cross-check
and was missing from the DB; added manually.

### Post-redesign fixes (commit 3af7e6f)

Follow-up fix commit addressing regressions/missed spots from the original redesign above:
- Nav bar (`AppShell.css`) — background changed from hardcoded `rgba(15,17,21,.92)` to `var(--bg)`, removing a visible "seam" against the page body
- Stats — Software in Use expand panel (`Stats.css`, `.sw-ver-panel`) — hardcoded `#0d1117` → `var(--surface-2)`
- Stats — Geographic Distribution modal (`Stats.tsx`, `CityMintsModal`) — rebuilt to match the Reliability Score/NUT modal pattern (flag+name+count chip+close header, status dot/name/badge/reliability % rows, footer summary); status dot and reliability colors moved to the new tokens, percentage uses `--font-mono-data`; functionality (click-through to detail, sorting) unchanged
- Mint Detail — "Show QR code" and "Copy" buttons (`MintDetail.tsx`) — solid neon fill → tonal outline, matching "Compare"/"+ Watch"
- Watchlist — Login button (`Watchlist.tsx`) — added ⚡ icon, now identical to the nav button

A before/after reference mockup for all 5 items (tab "Opravy") was included in this commit as `mintradar_redesign_mockup.html`; the file has since been deleted (design system fully landed in code — see "Visual Redesign" above), so this is historical context only, not a file that still exists in the repo.

Verified: typecheck, ESLint, unit tests (counts: "Test suites" in CLAUDE.md), production build all pass; visually confirmed via Playwright.

### Post-redesign fixes round 2 (commit f98694a)

- New shared component `src/components/mint/MintCard.tsx` — used by both Dashboard and Watchlist (Watchlist previously had its own, non-redesigned copy of the mint card). If the card style changes again, change only this file.
- Shared utilities moved into `mintFormatting.ts`: `mintAgeBadge`, `uptimeColor`, `formatTimeAgo` — Watchlist no longer has its own duplicate version.
- New design token `--surface-card` (slightly lighter than `--surface`) + `inset` top highlight on `.mint-card` — visually distinguishes mint cards from other panels.
- Watchlist CTA (empty state) — `.wl-add-btn` is a solid primary button (`var(--green)` fill), deliberately distinct from the smaller outline nav button (secondary vs. primary action).
- Offline/degraded mint cards — opacity 0.7, "Degraded" badge, "Last seen" instead of latency. **Fixed 2026-09-19:** was reading `lastCheckedAt` (the last *probe* time — always recent, since the 5-min cron never stops probing an offline mint), which made a mint that's been down for days claim it was "seen" minutes ago. Now reads `lastOnlineAt` (`mints.last_online_at`, updated only on a successful probe — see `prober.ts`) — the genuine last-seen-online time — and falls back to **"Never seen online"** when that column is `null`. `lastCheckedAt` is unaffected everywhere else it's used (online cards, Audit tab).
- Mint Detail mobile header — compact version on the mobile breakpoint only (icon back button, online pill on the same row, Watch/Compare 50/50); desktop layout unchanged.
- "Show my latency" button unified with the others (tonal outline).
- "NIP-87" badge on Watchlist: purple → copper (`--copper`).

A before/after reference mockup for all items (tabs "Watchlist prihlásený", "Mint Detail mobil header", "Latency btn / Offline / Card elevation") was included in this commit as `mintradar_redesign_mockup.html`; the file has since been deleted (see "Visual Redesign" above), so this is historical context only, not a file that still exists in the repo.

Verified: typecheck, ESLint, unit tests (counts: "Test suites" in CLAUDE.md), production build all pass; visually confirmed via Playwright with mocked API (7 screenshots).

### Card elevation contrast fix (commit 9abda76)

The `--surface-card` token introduced in round 2 above was visually too subtle — on an actual screenshot it was nearly indistinguishable from `--bg`. Strengthened:
- `--surface-card`: `#1c2b25` → `#223a2f`
- `.mint-card` border: now `var(--border-strong)` directly (not just on `:hover`)
- Inset top highlight: opacity `.05` → `.07`

Applied automatically everywhere via the shared `MintCard.tsx` component (Dashboard and Watchlist both pick it up with no per-page changes needed) — see "MintCard.tsx — history" above for why that component being shared matters here.

### QR modal design fix + Mint Detail mobile header v2 (retry)

- QR "Add to wallet" modal — container hardcoded `#161b22`/`#30363d` → `var(--surface-2)`/`var(--border-strong)`; header icon replaced with `MintFavicon` directly; URL input → `var(--surface-3)`/`var(--border)`
- Mint Detail mobile header — finally implemented (it was prepared in an earlier prompt round but never actually shipped by mistake): back arrow (30px circle) on the same row as avatar/name/URL, status dot instead of a separate "Online" pill, age badge on the right. Desktop layout unchanged (new elements hidden outside `@media (max-width: 768px)`)
- Mobile stat tiles (Latency/Uptime/Version/NUTs) — at ≤768px the large icon is hidden, padding narrowed, value 15px/600 on `--font-mono-data`

## Token aliases + "semantic colours must be tokens" (2026-10-01)

**Alias map.** `src/index.css` keeps legacy names so old usages keep working, but since this change they are
`var(<canonical>)` references, not separate literals — edit the canonical token and every alias follows.
Do not add new usages of an alias; prefer the canonical name.

| Alias | → Canonical token |
|---|---|
| `--bg2` | `--surface` |
| `--bg3`, `--surface-2` | `--elevated` |
| `--bg4`, `--surface-3` | `--raised` |
| `--brd` | `--border` |
| `--brd-md` | `--border2` |
| `--brd-hi`, `--border-hi` | `--border-strong` |
| `--t1`, `--t2`, `--t3` | `--text`, `--text2`, `--text3` |
| `--text-dim`, `--text-faint` | `--text2`, `--text3` |
| `--green-bright`, `--fast` | `--accent` |
| `--accent-dim`, `--accent-brd` | `--green-soft`, `--green-soft-strong` |
| `--med`, `--yellow` | `--amber` |
| `--slow` | `--red` |

Canonical tokens: `--bg`, `--surface`, `--surface-card`, `--elevated`, `--raised`, `--border`, `--border2`,
`--border-strong`, `--text`, `--text2`, `--text3`, `--accent`, `--green`, `--green-soft`, `--green-soft-strong`,
`--copper*`, `--amber*`, `--red*`. Unused today: `--brd-md`, `--brd-hi`, `--raised` (canonical, kept),
`--accent-glow-lg`, `--mono`, `--mono-data`, `--sans`, `--header-h`, `--radius-lg`. `--incognito-glow` is referenced by the
unused `@keyframes pulse-incognito` but never defined (dead code).

**Rule.** Semantic colours (online/good/success, offline/error/failed, warning) are **never** hard-coded:
- green → `var(--accent)`, `var(--green-soft)` (tonal bg), `var(--green-soft-strong)` (border), `var(--accent-glow)` (glow/pulse)
- red → `var(--red)`, `var(--red-soft)`, `var(--red-soft-strong)`
- amber → `var(--amber)`, `var(--amber-soft)`, `var(--amber-soft-strong)`
- `mintFormatting.ts` / `mintProbeDisplay.ts` return these tokens as strings (`'var(--accent)'` …) — fine for inline
  `style` and SVG presentation attributes. **Never append a hex alpha** (`color + '44'`) to such a value; return a
  `{color, bg, border}` triple of tokens instead (see the Watchlist recommendation chip and Stats software badges).
- Literal colours that remain on purpose: categorical series/identity colours (ComparisonModal `MINT_COLORS`, review
  avatar palette, OG purple), grey tints, overlays/shadows, QR colours, `public/mint-coin-placeholder.svg`
  (an `<img>`, `var()` does not work there — keep it equal to `--copper`), favicon/manifest/OG image (moved to the current palette 2026-10-01 — see "Brand assets" below).
- `src/__tests__/retiredColours.test.ts` fails when a retired literal (`#17E87F`, `#4ade80`, `#00E676`, `#E24B4A`,
  `#ff4d4d`, `#ffa500`, `#f59e0b`, `#c98058`, `rgba(74,222,128,`, `rgba(23,232,127,`, `rgba(255,61,107,`) reappears
  in non-test source; its explicit allowlist (file + reason) covers the two categorical `#17E87F` uses.

**Copper changed 2026-10-01:** `--copper` `#c98058` → `#d98a5a`, `--copper-soft` rgba(217,138,90,.15),
`--copper-soft-strong` rgba(217,138,90,.3). Contrast of copper text: on `--surface-card` 3.92 → 4.51, `--surface` 5.08 → 5.85,
`--bg` 5.39 → 6.21, `--elevated` 4.73 → 5.44 (copper on its own `-soft` chip over `--surface-card`: 3.25 → 3.64).
**Also on 2026-10-01:** every online/good green is now the single `--accent` `#5cc9a3` (online dot was `#17E87F`,
score greens `#4ade80`); Fresh and Veteran age badges are both `--amber` now (they were amber vs orange).

## Brand assets (2026-10-01)

Browser chrome and brand rasters use the settled palette: `--bg` `#0b1512`, `--accent` `#5cc9a3` (they are plain files, so
`var()` cannot be used — keep them equal to the tokens; `src/__tests__/brandAssets.test.ts` pins this).

| File | What | Source |
|---|---|---|
| `index.html` `<meta name="theme-color">`, `vite.config.ts` manifest `theme_color` + `background_color` | `#0b1512` (`--bg`) | hand-edited |
| `public/favicon.svg` | **The MintRadar mark since 2026-11-14: a radar screen** (dark disc, beam sweeping clockwise with a fading trail, copper blip). Same geometry on a 32 grid as `src/components/layout/NavLogo.tsx` (navbar, 28 px) and the `PageHead` motif (56 px, `opacity: .5`): ONE drawing, three copies to keep in step by hand. `#5cc9a3` / `#9ddfc5` / `#d98a5a` on a `#17251f` disc and a `#0b1512` rx=6 tile. NavLogo uses flat fills with opacity only (no gradient ids) so several copies can sit on one page. The OG images still carry the old target mark (their paths are cached by X; a new mark there means a new file name, see the OG rule) | hand-edited |
| `public/favicon-16x16.png`, `favicon-32x32.png`, `favicon.ico` (one 32x32 PNG inside an ICO), `icons/icon-{72,96,128,144,152,192,384,512}x*.png` | rounded tile with transparent corners (192/512 are declared `maskable` in the manifest, unchanged) | rendered from `favicon.svg` |
| `public/apple-touch-icon.png` | 180x180, opaque `--bg`, same artwork (iOS masks the corners itself) | rendered from `favicon.svg` |
| `public/og-image-radar.svg` / `og-image-radar.png` | **the current OG image since 2026-11-14** (`og:image` + `twitter:image`, `index.html` and `backend/src/og.ts`). Copy of `og-image-reliability.svg` with the radar-screen mark (the `favicon.svg` drawing, 32 grid, `translate(90,145) scale(5.25)`, disc `--bg` so it stands out on the `--surface` panel) instead of the old concentric-ring logo, and the third pill "✓ Uptime" (was "✓ Uptime 24h") | SVG hand-edited, PNG rendered from it by `generate-icons.mjs` |
| `public/og-image-reliability.svg` / `og-image-reliability.png` | **frozen since 2026-11-14, no longer referenced** — cards already shared point at this path; SHA-256 pinned in `brandAssetCacheBust.test.ts`. Copy of `og-image.svg` with a sixth pill "✓ Reviews"; row 2 is Reviews / Watchlist / Nostr Login (3 × 260px, 20px gaps, x=90/370/650) | SVG hand-edited, PNG rendered from it |
| `public/og-image.svg` / `og-image.png` | **frozen, no longer referenced** — X still has this path cached with the old card, so the bytes must not change (SHA-256 pinned in `brandAssetCacheBust.test.ts`). 1200x630. bg `--bg`, panel `--surface`, pills `--surface-card`, dividers/pill borders = `--border-strong` composited over `--surface` (`#414c47`), text `--text` / `--text2` / footer `--text3`, accent `--accent` | SVG hand-edited, PNG rendered from it |
| `public/mint-coin-placeholder.svg` | copper `#d98a5a` (already current) | hand-edited |

**Manifest link (2026-10-20):** `index.html` has NO `<link rel="manifest">`; `vite-plugin-pwa` injects `<link rel="manifest" href="/manifest.webmanifest">` into the built `index.html` (the manual link produced two). After a build expect **exactly one** manifest link: `grep -c 'rel="manifest"' dist/index.html` prints 1. `brandAssets.test.ts` keeps the manual link out of `index.html`. In `vite dev` the plugin injects none (there is no service worker in dev), which is harmless.

**2026-10-02:** `--bg` was darkened (decision D1; only `--bg` changed, surfaces/text/accents/borders untouched), so `theme-color`, the manifest colours, the `favicon.svg` tile, the `og-image.svg` outer rect and `BG` in `generate-icons.mjs` all moved to `#0b1512` and every raster was regenerated. `src/__tests__/retiredPageBackground.test.ts` fails if a text file in `src`, `public`, `scripts` or `index.html` still carries the previous value. On the OG image only the outer rect is `--bg`; the panel (`--surface`) and pills (`--surface-card`) stay.

**Regenerate** (from `MintRadar/`; `sharp` is **not** in `package.json` since 2026-10-14 — install it on demand, which changes neither `package.json` nor the lockfile):
`npm i --no-save sharp@0.35.5 && FONTCONFIG_FILE=<fonts.conf> node scripts/generate-icons.mjs`. The OG text is `font-family: monospace`; the committed PNG was
rasterised with **DejaVu Sans Mono**, so point `FONTCONFIG_FILE` at a fontconfig that has a `<dir>` with `DejaVuSansMono*.ttf`
and `<alias><family>monospace</family><prefer><family>DejaVu Sans Mono</family></prefer></alias>` (any machine default
monospace gives different glyphs). The 8 legacy `public/icons/icon-N.png` files (PrivyZap logo, unreferenced) were removed 2026-10-02; `public/icons/` now holds only the generated `icon-<N>x<N>.png` files (pinned by `brandAssets.test.ts`). `logo-original.png` (the PrivyZap source image; it was a JPEG with a .png extension, 151 kB, referenced by nothing) was deleted 2026-10-14. The nginx `location` below still lists the name; the pattern simply matches nothing now and the server config was not touched.

**OG pills:** the first pill ("✓ Reliability Score", 19 mono chars ≈ 275px at 24px) is 333px wide (the others are 260px) so it keeps the same ~29px inner padding; the other two pills of row 1 are shifted right by 73px. Row 2 was left where it was (so it is no longer centred under row 1). The PNG is rendered straight from the SVG text.

**Cache-busting (2026-10-02):** `public/` brand files are not content-hashed by Vite, and the live nginx serves every
`.png/.svg/.ico` with `expires 1y` + `Cache-Control: public, immutable`. So `vite-brand-assets.ts` (no dependency) appends
`?v=<first 8 hex of sha256(file bytes)>` at **build time only** (dev leaves URLs untouched): a `transformIndexHtml` (order `post`)
step rewrites `apple-touch-icon`, `favicon.ico`, `favicon-32x32.png`, `favicon-16x16.png`
in `index.html`, and `vite.config.ts` wraps the 7 manifest icons in `icon(command, …)`. File names/paths are unchanged (nginx
ignores the query). The workbox precache is keyed by URL without query + a revision hash; `ignoreURLParametersMatching` now
includes `/^v$/` so `?v=` requests still hit it. The precache list comes from `workbox.globPatterns` alone — `VitePWA({ includeAssets })`
is deliberately not set, because the plugin appends it to the glob patterns and the 4 favicon/apple-touch files (already matched by
`ico`/`png`) were listed twice (59 → 55 entries). Pinned by `src/__tests__/brandAssetCacheBust.test.ts`.
- **When an asset changes:** replace the file (e.g. `node scripts/generate-icons.mjs`), commit, deploy — the hash, and with it the
  URL, changes by itself. Nothing to bump by hand.
- **Not covered:** `backend/src/og.ts` (`OG_IMAGE_URL`, the per-mint bot HTML; now `/og-image-radar.png`, see below) and
  `backend/src/nostrService.ts` (profile picture, `/profile/radar-512.png`) — separate package, no build hash available. The profile picture of the Alerts and Health accounts is the frozen file `public/profile/radar-512.png` and gets a NEW file name whenever the picture changes, because clients cache avatars by path (excluded from the service worker precache via `workbox.globIgnores`). Since 2026-12-01 the Alerts account also has a banner, `public/profile/banner-alerts-1500x500.png` (1500 x 500, "mintradar.org" top left, the radar on the right, the bottom-left kept clear for the avatar; generator and the variants in `~/Claude/refs/mintradar-profile-banner-1201`), under the same naming rule. The Health account has no banner. The monthly report articles' cover `public/profile/report-cover-1200x630.png` (2026-12-01) lives in the same folder under the same rule.
- **OG image = new file name, not `?v=` (2026-10-03):** X (and similar platforms) cache the card image **by path** and ignore the query
  string, so `?v=` on `og-image.png` never refreshed the preview. **When the OG image changes, the file name must change** — current
  name `og-image-radar.png` (source `og-image-radar.svg`, an output of `scripts/generate-icons.mjs`; the previous one, `og-image-reliability.png`, is frozen; next time use
  e.g. `og-image-<topic>.png`). `og:image` / `twitter:image` use the absolute URL **without** a query; `/og-image.png` was removed from
  `HTML_ASSETS` in `vite-brand-assets.ts` so the build step leaves them alone (all other brand references keep `?v=`). Update
  `index.html`, `OG_IMAGE_URL` in `backend/src/og.ts` and the tests together. The new file is precached by the same `**/*.png` glob as
  every other png (no manifest entry); nginx serves it with the generic 1-year-immutable `.png` rule, which is fine because a changed
  image gets a new name. Keep the old PNG on disk — the cards already shared still point at it.
- **Social platforms** keep their own copy of a card image per URL: after a deploy that changes `og-image.png`, re-scrape
  `https://mintradar.org/` in each platform's sharing debugger (Facebook/LinkedIn card validators etc.); with a new file name the
  og:image URL is new, but the page itself still has to be re-fetched.
- **nginx (manual, not applied):** `deploy/nginx.conf` is reference-only; the live file is the server's `mintradar.org.conf`.
  Hashed `/assets/*` files currently share the one 1-year-immutable rule. To give
  the un-hashed brand files a short revalidating cache, add this block **above** the `location ~* \.(js|css|png|svg|ico|woff2|webmanifest)$`
  block (regex locations: first match wins):
  ```nginx
  location ~* ^/(?:og-image\.(?:png|svg)|favicon[^/]*|apple-touch-icon\.png|icons/.+|logo-original\.png|mint-coin-placeholder\.svg)$ {
      add_header Cache-Control "public, max-age=86400, must-revalidate";
      add_header X-Frame-Options "DENY" always;
      add_header X-Content-Type-Options "nosniff" always;
      add_header Referrer-Policy "no-referrer" always;
      add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;
      add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
      add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data:; connect-src 'self' https: wss:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self';" always;
  }
  ```
  (no `expires` here — it would add a second `Cache-Control`). Steps: the owner edits the live file on the server, tests the config and reloads nginx (private runbook),
  then `curl -sI https://mintradar.org/og-image.png | grep -i cache-control`;
  mirror the block in `deploy/nginx.conf` (the daily drift check compares the two).

## Dimmed states (offline cards) — no whole-card opacity (2026-10-02)

**Rule:** never express a "muted" state with `opacity` (or `filter`) on a container that holds text. Opacity composites the text
over the page and silently drops contrast (`--text3` at .7 is ~3.4:1; the red status dot ~2.5:1). Instead set explicit colours that
are derived from tokens with `color-mix(in srgb, …)` so they follow any palette change, keep text at full opacity, and mute only
decorative parts (avatar `opacity .55` + `grayscale(.6)`, chip fill/border).

`.mint-card.offline` (class set when `mint.degraded === true`, i.e. offline 24h+; shared by Dashboard grid and Watchlist cards via
`MintCard`): card fill `color-mix(--bg2 45%, --bg)` (darker than a live card, U1 2026-12-22), border `color-mix(--text 14%, transparent)`, name `--text2`, chips
`color-mix(--elevated 70%, --bg)` fill / `--text 7%` border / `--text3` text, avatar `.card-avatar-offline`. Status colours that are
inline in `MintCard.tsx` (score, uptime chip) go through `offlineTone(color, base)` = `color-mix(color 50%, base)`; the
"Offline" state word is `color-mix(--red 65%, --text)`. The status dot stays full `--red`.

Thresholds (checked as *effective* colours by `e2e/offline-card-contrast.spec.ts` via `e2e/fixtures/contrast.ts`): text 4.5:1,
large text (score) 3:1, icons/dot/controls 3:1; the card is darker than a live one and has a border.

**Gotcha:** `.mint-card` runs `animation: fadein … both`, whose `to { opacity: 1 }` fill *overrides* a static `opacity` on the same
element, so the previous `.mint-card.offline { opacity: .7 }` never rendered in browsers (offline cards looked like online ones).
Test with `animation: none` if you ever need to see a static opacity rule. Not dimmed, by design: list-view rows, plain offline
(not yet degraded) cards, archived (same `degraded` rule), Compare picker rows (`.md-picker-item.disabled` is the selection-limit
state, opacity .4, unrelated to offline).

## Badge / chip text contrast rule (2026-10-02)

**Rule:** the text of every badge, chip, pill, tag and notice must reach **4.5:1** (WCAG AA) as an *effective*
colour — translucent `--*-soft` backgrounds and any opacity composited over the real backdrop (card surface,
`--elevated`, banner tint). Icon glyphs / non-text UI need 3:1; disabled controls are exempt.

**How to fix a failing badge:** change the *text colour only*, derive it from tokens with `color-mix`, never a new
hex literal and never a changed token value: `color: color-mix(in srgb, var(--amber) 80%, var(--text))`. Keep the
background, border, size and layout; pick the highest tone share that still reaches ≥4.7:1 so the badge stays
recognisable (amber stays amber). Shares used: amber 80% (Test mint / New on cards), copper 70% (Shared key, was Same op,
wallet platform tags), red 75–85% (up-24h chip <80%, Outdated, md-error-badge, movers delta, bulk "Failed"),
`--text3` 85% (search `/` hint), amber 60% on the Retry button hover, `--text` for struck-through disabled
method chips (kept at `opacity: .5`, 4.55:1). Surfaces differ: the same amber measured 4.20:1 on a card badge but
5.38:1 on the Mint Detail header, so those inline Mint Detail badges were deliberately left alone.

**Guard:** `e2e/badge-contrast.spec.ts` (scanner in `e2e/fixtures/badgeContrast.ts`) walks cards, Mint Detail,
Stats, Wallets, Compare, Token Inspector and the banners at 1440 and 390px, default + hover, and asserts the
thresholds; it also asserts it *reached* the known problem badges so it cannot pass vacuously. Left out on
purpose: MintFavicon initials tiles (avatar placeholders, not badges — copper initials on the tile measure
3.6–4.3:1) and the muted offline avatar (`.card-avatar-offline`, 2.2:1) — report before touching them.

## Avatar initials contrast (2026-10-02)

Every initial on a coloured tile must reach 4.5:1 (measured as effective colour). Inventory: **MintFavicon monogram** (used by cards, Watchlist, Compare, Stats, Tools, Mint Detail) — text is `color-mix(in srgb, var(--copper) 60%, var(--text))` on the 15% copper tile (plain `--copper` was 3.6–4.3:1 on raised/card surfaces; now ≥ 5.3:1 on every surface token). **Review avatars** (`.review-avatar-fallback`, `.rv-signer-avatar-fallback` in Mint Detail) — palette + `avatarTextColor(tileHex)` live in `src/utils/avatarColors.ts`: dark (`--bg` halfway to black; plain `--bg` is only 4.39:1 on the violet tile) or light (`--text`) text chosen by tile luminance; was 1.5–3.9:1 with the inherited colour. **Account chip placeholder** already 5.8:1+ (unchanged). Watchlist recommender avatars 7.4:1 (unchanged). A new palette entry needs no CSS, but `src/__tests__/avatarColors.test.ts` must stay green (it reads real token values from `index.css`).
**Documented exception — dimmed offline avatar** (`.card-avatar-offline`: opacity .55 + grayscale .6): effective letter contrast was 2.19:1 (copper); the shared mix lifts it to ~2.96:1. Reachable at most: `--text` 4.46:1, pure white 4.74:1 — i.e. 4.5 is only possible by making the letter near-white on the faded tile, which changes the offline look, so it was left. E2E pins it at ≥ 2.9. Tests: `e2e/avatar-initials-contrast.spec.ts` (grid 1440/390, Watchlist, account chip, all 6 review colours, offline), `src/__tests__/avatarColors.test.ts`. e2e measurements must disable the 0.22s card fade-in (`animation: none`) or they composite partial opacity.
- **One date format (2026-10-09):** every calendar date shown to a person goes through `formatDate(date, { year?, local? })` in `src/utils/formatDate.ts`: "29 Sep 2026" (no leading zero, FIXED English three-letter months from `DATE_MONTHS`, no Intl/locale — en-GB writes "Sept"), "29 Sep" with `year: false`. UTC by default; `local: true` only where the old code used the viewer's zone (history chart buckets, Compare "since"). Invalid input gives `''` (callers keep their own fallback). Relative times and technical timestamps are not formatted with it; month+year-only labels ("First seen by MintRadar Sep 2026", review dates) are unchanged.

## Accessibility rules found by the 2026-10 verification run (2026-10-14)

### One h1 on every route state

Every route state has exactly **one** `h1`, including the not-found style ones (axe `page-has-heading-one`). Where a state already has a visible title the title is the h1 (same classes, so the look is unchanged): the 404 page, "Not a tracked mint" (`.md-not-tracked-title`), the invalid-mint-URL line, the naddr "Resolving mint…" line. Where there is no title the h1 is visually hidden (`.sr-only`): unknown Learn module ("Module not found") and Mint Detail while the list loads or failed ("Mint details"). A new page or state adds its h1 in the same commit. Guards: `src/__tests__/notFoundHeadings.test.tsx` (the states) and `e2e/headings.spec.ts` (every route, 390px). Not covered: the sub-second `Loading…` fallback of the lazy routes while their chunk loads.

### Reliability badge fits its column at 320px (2026-10-14)

The compact Reliability tile on Mint Detail (<= 640px, `.md-sc-reliability`) puts the badge beside the 44px donut, in a column that is only ~62-95px wide (`.md-sc > div` has `overflow: hidden`). The badge (`.md-sc-reliability-badge`, final rule in the "2026-10-07 redesign" block of `MintDetail.css`, not the first one) used to be one `nowrap` line, so "High Reliability" was cut to "High Relial" at 320/360px and "Moderate Reliability" at 390px. It now wraps inside the column (`white-space: normal; max-width: 100%`, radius 12px so a one-line pill stays a pill), and at <= 360px the tile's inline padding and gap shrink to 8px so "Reliability" fits on a line. The tile is ~14px taller when a label wraps (320: all three; 360/390: "Moderate"). Guard: `e2e/reliability-badge-fit.spec.ts` (box inside column and tile, every text line inside the column, no `scrollWidth` overflow, 320/360/390 x 3 labels).

### Unsupported NUT cards and links in running text (2026-10-14)

**Unsupported NUT cards** (Mint Detail > NUTs, `.nut-card.unsupported`) were `opacity: .4` on the whole card, which dropped the name to 2.21:1 and the description to 2.62:1 (against the panel, then `#17251f`; since 2026-11-20 `#132019`, which only raises the contrast) — the "no whole-card opacity" rule above, applied to this component too. Now: full opacity; `border-style: dashed`; name and description in `--text3` (6.7:1 on the panel, 6.3:1 on hover); the "–" mark stays `--text3`. Supported cards keep the green name (7.8:1), `--text2` description (9.1:1) and "✓", so "unsupported" is dimmer by colour, border style and mark, not by low contrast alone. No palette token changed. Guard: `e2e/nut-cards-and-text-links.spec.ts` measures effective colours (`fixtures/contrast.ts`), normal and hover, at 1440 and 390px.

**Links in running text are underlined** (WCAG 1.4.1: colour alone was 1.16:1 against the text, axe `link-in-text-block`). Rule: a link inside a paragraph, list item or `blockquote` that has other text around it gets `text-decoration: underline` with `text-underline-offset: 3px` (`.about-text a` on /about, /methodology, /for-wallets already did; added `.learn-content p a` / `li a` and the "Back to Learn" link of the not-found module in `LearnModule.css`). Left alone on purpose: navigation, buttons (`.learn-cta-btn`), cards, the footer, `.learn-back-link` / Previous / Next and links in table cells — they are clearly links by layout. A new prose link on a text page needs no extra class; a new CTA must not sit inside a `p`.

## Dashboard grid follows the toolbar width (2026-10-25)

`.mint-grid` is `repeat(auto-fill, minmax(260px, 1fr))` without `justify-content`, and `.mint-card` no longer has `max-width: 300px`: the cards fill the `--dash-chrome-max` column, so the grid's left and right edges line up with the toolbar at 1280 and 768 px (before, 300 px-capped cards left a gap on the right). Phones keep one column.

## Stack summary: fonts and palette (moved from CLAUDE.md, C3-9)

- Fonts (since 2026-11-18): MintRadar Sans (variable, weight 400–700, width 75–100 %, optical size 12–48) and MintRadar Sans Mono (static 400 and 600), both subsets of Mona Sans 2.0.27; the wordmark face is a DM Sans 600 subset of the letters of "MintRadar".
- CSS: CSS variables — "patina/copper" palette as of 2026-07-24 (var(--bg) #0b1512, var(--surface)/var(--surface-2)/var(--surface-3), var(--green)/var(--green-bright) #45ad8c/#5cc9a3, var(--copper) #d98a5a, var(--amber), var(--red), var(--text)/var(--text-dim)/var(--text-faint)); see "Visual Redesign" section below for details

## Type change, phase 1 of the redesign (2026-11-18)

The owner approved the redesign of 2026-11-18 (mockups outside the repo, `~/Claude/refs/mintradar-redesign-1118/`) and chose to ship it
phase by phase. Phase 1 is fonts and tokens only; layouts are later phases.

**Faces** (`public/fonts/`, declared at the top of `src/index.css`, licence and provenance in `public/fonts/OFL.txt`):
- `'MintRadar Sans'` = `--sans` / `--font-body` / `--font-display`, and also `--mono-data` / `--font-mono-data`: a subset of
  **Mona Sans 2.0.27** (GitHub, SIL OFL 1.1). Variable: weight 400–700, width 75–100 % (`font-stretch`), optical size 12–48
  (applied automatically from the font size). Two files with `unicode-range`: `MintRadarSans-2.0.27-latin.woff2` (138 KB)
  and `-latin-ext` (47 KB, loaded only when a page has such characters).
- `'MintRadar Sans Mono'` = `--mono` / `--font-mono`: Mona Sans Mono 2.0.27, static 400 (declared for weights 100–499) and
  600 (declared for 500–900), latin and latin-ext, about 12 KB per file.
- `'MintRadar Wordmark'` = `--font-logo`: DM Sans 600 subset to the letters of "MintRadar" (1.3 KB), used only by
  `.navbar-wordmark`. The logo did not change.
- **Why renamed:** "Mona" is a Reserved Font Name and the OFL treats a subset as a Modified Version, so the subsets carry
  "MintRadar Sans" inside the file and in CSS. Do not rename them back to "Mona Sans". Copyright and licence strings are kept.
- **Rebuilding:** fontTools `varLib.instancer` (axis limits above) + `subset` (same `unicode-range` split as before,
  `layout_features=*`), then the name records except 0/13/14 get "Mona" → "MintRadar". The Mono variable source fails
  to subset (gvar KeyError), so its weights are instantiated as static fonts. File names carry the source version
  because nginx serves `/fonts/*` as `immutable` for a year: a new build gets a new name.

**Rules:**
- **Numbers are not monospace.** `body` sets `font-variant-numeric: tabular-nums`, so figures line up in the sans face;
  `--font-mono-data` now points at the sans face. Monospace is for code-like text only: URLs, keys, versions, tokens.
- **Nothing below 12px.** Every `font-size` / inline `fontSize` under 12px was raised to 12px (211 places in 22 files).
  Scale tokens for new code: `--fs-xs` 12, `--fs-sm` 14, `--fs-md` 16, `--fs-lg` 20, `--fs-xl` 28, `--fs-readout` 44.
- **Copper means "you can act on it".** `--action` (= `--copper`) and `--action-soft`: global links, the focus ring
  (also the chart's), the input focus border. Green, amber and red stay for the health of a mint. Component-level
  buttons, tabs and links that still use `--accent` move to `--action` in phase 2.

**Layout fixes the type change needed** (each found by an e2e spec; the spec names are in brackets):
- Compare modal, phone table: status badges (High Reliability, Supported, No backup, Outdated, New) use the body face; mono
  made the 2-mint table 15px wider than its region at 375px (`compare-mobile-layout`).
- Mint Detail: strip cells 10px side padding below 414px ("30 days 100% · 12 outages" one line, `mint-detail-uptime-30d-line`);
  the phone score badge `font-stretch: 90%` ("Not available yet" one line, so no shift when the score lands,
  `mint-detail-score-pending`); the fee examples line in the body face, 90 % width below 360px (`mint-detail-fees-limits`);
  hero button icons `flex-shrink: 0`.
- Stats: `.dist-label` (cities, software) in the body face; one geography column below 360px (`stats-widgets`); the
  now-panel figures 2 x 2 at 769-1023px and the note never wider than its tile (`long-text-overflow`); trend axis and marker
  labels in the body face at 85 % width, marker label rows 18px apart and 20px wide (`stats-trend-axis`,
  `stats-methodology-marker`); every `--stats-reserve-*` value and the movers note table re-measured (`stats-layout-shift`).
- Dashboard: list headers may wrap on phones ("Uptime 24h", `ux-followups-1114`); "Show N of M" min-width 134px
  (`dashboard-filters-panel`).
- `.stat-note` in the body face. `MintFavicon` initials are at least 12px.
- **Test gotcha:** with `font-variant-numeric: tabular-nums` on `body`, `getComputedStyle(el).font` is `""` (the shorthand
  cannot express it). A probe that copies `font: cs.font` measures in the default font; copy the longhands
  (`long-text-overflow.spec.ts` does).

## Panel colour as in the mockup (2026-11-20)

`--surface` (every panel and the mint cards) went from `#17251f` to the approved mockup's `#132019` (owner: the mockup's
slightly darker panels look better). Only text contrast rises. The QR code of the signer login draws on the panel colour
(`AppShell.tsx` `bgColor`, pinned in `e2e/login.spec.ts`) and moved with it. `--elevated` / `--raised` are unchanged.

## Redesign phase 2: shared chrome (2026-11-18)

- **Copper for every action.** In every CSS rule of a control (selector names with btn, button, link, tab, chip, seg,
  toggle, cta, action, sort) and of links (`a`), the green tokens moved to the action tokens: `--accent` / `--green-bright`
  / `--green` -> `--action`, `--green-soft` -> `--action-soft`, `--green-soft-strong` -> `--copper-soft-strong`; a solid
  hover fill is `color-mix(in srgb, var(--action) 85%, #fff)`. Every focus ring is `--action`. Kept green on purpose
  (they are states, not actions): the audit success segment `.au-seg-ok`, the "copied" confirmation, the online dots,
  the wordmark's "Radar". Solid buttons keep their dark text on copper (6.8:1). New controls use `--action`, new
  health states use `--accent`.
- **`--action-ink`** (`color-mix(in srgb, var(--copper) 72%, #fff)`): the text colour of a control that sits on a copper tint
  (`--action-soft` / `--copper-soft-strong` background, also only on hover). Plain copper on that tint was 3.5-4.1:1
  (`badge-contrast.spec`: "Add mint", "Show my latency"); every such rule uses the ink colour, 14 of them.
- **Page header (`PageHead`):** the dimmed radar motif on the right is gone (decoration only); title `--fs-xl` (28px,
  24px on phones), weight 650; description `--fs-md` (16px); its link copper.
- **Navbar:** see `mobile-and-tooltips.md` ("Navbar since the 2026-11-18 redesign").

**2026-11-22 (UI/UX report):**
- **Tab favicon:** new `public/favicon-tab.svg`, the radar mark without the dark tile and disc (transparent).
  - Default colours are a middle tone that reads on light and dark tab bars.
  - `prefers-color-scheme: light` uses darker greens; `dark` uses the site's mint colours.
  - `favicon-16x16.png`, `favicon-32x32.png` and `favicon.ico` are rendered from it (`generate-icons.mjs`).
  - `index.html` links it as `type="image/svg+xml"`, cache-busted through `HTML_ASSETS`.
  - The app icons (`icons/icon-*`, maskable 192/512) and `apple-touch-icon.png` still come from `favicon.svg` with its solid tile.
- **OG image (D6):** new `public/og-image-mintradar.png` (1200x630, MintRadar Sans, copper and mint accent).
  - Source is `scripts/og-image/og-image-mintradar.html`, rendered with `node scripts/render-og-image.mjs` (Playwright Chromium, no new dependency).
  - It is the new `og:image` / `twitter:image` in `index.html` and `backend/src/og.ts` (a new name because X caches by path).
  - `og-image-radar.png` is frozen from now on (SHA-256 pinned in `brandAssetCacheBust.test.ts`).

## Data-label size (2026-11-27)

`--fs-label: 13px` (G-A of the 2026-11-27 review): on the desktop home 758 of ~1,100 text nodes were 12px. The mint
card's data labels, review count and foot line use it; 12px (`--fs-xs`) stays for times, axis ends and chips.

## One filled action per page (owner, 2026-11-27)

Copper fill (`--action` background, `--bg` text) marks the ONE main action of a page; every other action is a copper or
neutral outline. Home: "Find a mint for me" is filled; "+ Add a mint" and the navbar Log in keep the copper outline,
"Inspect a token" the neutral one. The same action may be filled on a page where it is the main step (Watchlist gate
"Log in with Nostr", Reviews "Log in to write a review") and an outline elsewhere; the navbar Log in is always an outline.
Spec: `e2e/ui-followups-1122.spec.ts` (the plus's border and text equal the fill of "Find a mint for me").


## One look per component (UI/UX review 2026-12-16, owner approved every point)

Report and before/after mockups: `~/Claude/refs/mintradar-uiux-1216/index.html`. Tokens in `src/index.css` (`--btn-*`,
`--modal-*`, `--overlay-*`); the shared rules of the initial bundle are `src/styles/controls-1216.css` and
`src/styles/dialogs-1216.css` (imported by `App.tsx` AFTER the page CSS, so they win over the older per-round rules); the
lazy pages (Tools, Stats, Reports, Learn, doc pages) carry the same values at the end of their own CSS, because their
chunk loads later and would win over a global rule.

- **S1 primary button** (at most one per screen): copper fill, `--bg` text, 14px/600, 40px (44px at 640px and below),
  radius 8, optional 16px icon on the left. Disabled = the same copper at opacity .45 (never grey). Used by: Find a mint
  for me, Find my mint, Inspect token/request, Log in to write a review, Log in with Nostr (Watchlist, Watch prompt),
  Copy mint URL (QR), Show N of M (filters), Add mint (Add a mint dialog; it was a grey outline even when filled).
- **S2 secondary button:** 40px for page actions, toolbars and dialog buttons, 32px for compact rows; grey
  `--border-strong` outline, white text 14px/500, radius 8, icon left. Copper OUTLINE only for signing in and adding
  (navbar Log in, + Add a mint). Reports "Copy link" / "Read on Nostr" are secondary (grey) with their icons.
- **S3 one segmented control:** outer radius 8, 36px cells, selected = `--elevated` with an inset 2px copper bottom line
  (Add a mint Single/Bulk, Stats 7d/30d and Uptime/Score with `aria-pressed`, Tools SAT/USD and software/latency).
- **S4 two chip kinds:** data chip (mono, grey border, radius 5) for codes (NUT-04, SAT, v2, kind); label chip (sans
  12px, sentence case, radius 5, tone by meaning) for words (Wallets platforms, Limited data, Reports pills, the band
  word "Moderate", Compare quick picks with a pressed state). No 999px pills for chips.
- **S5 one disclosure:** a row with the label left and lucide `chevron-down` 16px right, turned 180° when open
  (`.disclosure-row` / `.disclosure-chev` in `index.css`, 44px): New to Nostr?, What is Nostr?, the NUT dialog's "Online
  mints without this NUT", For developers (compact height kept), Compare folds, doc page folds. No ▸ / › text glyphs:
  rows that open something end in lucide `chevron-right`.
- **S6 links:** a link inside a sentence is underlined; a standalone link (CTA under a card, "Read module 1") is copper
  without underline; a row that opens something is a white row with a chevron and a hover background (44px); an external
  link has ONE icon, lucide `arrow-up-right`, AFTER its text (`.ext-icon`; "View NUT spec on GitHub ↗").
- **S7 dialogs:** see `mobile-and-tooltips.md` ("One dialog family").
- **S8 type:** only the token sizes (12, 13, 14, 16, 20, 28, 44; 72 the NHI readout). No 11.5 / 12.5 px. Document
  pages: body 16px, h2 20px, h3 16px/600, small text 13–14px; table headers sentence case 13px `--text2`.
- **S9 icons:** sign-in is always `key-round` (never `zap`); decorative icons are `--text2` (green/amber/red only for a
  state); every ⓘ is `--text3`; the CDN row uses lucide `globe` in `--text3` (no emoji).
- **S10 filters:** drawn checkboxes and a copper slider (see `stats-dashboard-watchlist-ui.md`).
- **S11 back navigation:** "‹ Parent" above the h1 (`BackLink`; `.page-back` in `index.css` via `PageHead`'s `back`
  prop on /reports), 14px `--text2`, the label is shown on phones too.
- **S12 names:** one verb per action (except "Mint QR", which opens the "Add to wallet" dialog: owner kept the button name), "Log in with Nostr" (button, dialog,
  prompt), "How the N is made" (panel and dialog), "Methodology version N", "cdk-mintd", "Shared key".
- **S13 time axes:** left end is a length without "ago" ("24 h", "30 days"), right end "Now" (hours) or "Today" (days).
- **Callouts:** two kinds only: information (neutral `--surface`, ⓘ icon, no left rule; About) and warning (amber, as on
  Mint Detail). Mint Detail shows ONE state warning at the top of the Overview when minting or melting is off (heading,
  one sentence, the operator's message quoted under it; P3).

## Type, motion and text (UI/UX review 2026-12-19, owner approved)

Report with before/after mockups: `~/Claude/refs/mintradar-uiux-1219/index.html`. Shared rules: `src/styles/review-1219.css`
(initial bundle, after `controls-1216.css`), Stats part at the end of `Stats.css`, motion in `dialogs-1216.css`.

- **Type (T1-T4):** readable data is at least `--fs-label` (13px); `--fs-xs` (12px) only for chart axis ends, timestamps and
  chips; links inside data `--fs-sm`. CSS uses the tokens, not literal pixel values (12/13/14/16/20/28/44 were replaced
  one to one). New `--fs-display` (64px then, 44px since 2026-12-22) for the one hero number of a page (Network health, report month, review
  average). Prose stops at 68ch (`.doc-page`, Mint Detail About); headings, mint names and panel titles
  `text-wrap: balance`; the page intro 64ch with `text-wrap: pretty` (U2).
- **Motion (M1-M5):** `--d1` 120ms (hover/focus colours), `--d2` 200ms (dialog, menu, reveal), `--d3` 280ms (bottom
  sheet, cards moving), `--eo` / `--ei` curves; `prefers-reduced-motion` sets the durations to 0 in one rule. Never
  `transition: all`: `var(--tr-ui)` lists what may move. Dialogs and sheets arrive through `@starting-style` (closing
  stays instant, they unmount); a released sheet glides back (`useSheetSwipe`). Inactive keysets, More alerts, the
  desktop Filters panel and phone "Show all" rows fade in. The mint cards have no entry animation; a sort change moves
  each card to its new place (React Router `viewTransition`; MintCard sets `--vt-name` per mint and the card takes it as
  `view-transition-name` only under `:root:active-view-transition`, because a named element is a stacking context that
  would trap the z-index of anything inside the card). Pinned by `e2e/motion-1219.spec.ts`; all other e2e specs run with
  reduced motion (`docs/claude/e2e-conventions.md`).
- **Text (X1-X12):** no "24 h / Now" under the card bars; "Showing N of M" under the grid only when some mints are not
  shown; Mint Detail header has no "Tracked since MintRadar started" line (only "First seen by MintRadar in …" for
  later mints); "Methodology v13" is the link; Keysets explanation and the method meanings (bolt11) are tooltips; Stats:
  uptime rule, Network health factors, Most reliable ranking, Score movers test-mint
  rule and the Lightning hosting explanation are tooltips, latency note "last 24 h"; Tools subtitles one short line and
  "Find a mint for me" first at every width; Wallets one disclaimer (footnote) and 10-16 word blurbs.
- **Layout:** Mint Detail on phones: the status starts the URL line, the star stays on the name line (desktop unchanged).
  Stats ≤1023px: the fifth figure takes a whole row; phones: Network health number beside its band word. Tools token
  fields grow with the content (`field-sizing`, 84-240px).
- Kept on purpose (owner): Mints search field and Filters button sizes unchanged; card hover lift.

## UI/UX round 2 (2026-12-22, owner approved)

Report with before/after mockups: `~/Claude/refs/mintradar-report-1222b/`. F4: the page background stays.

- **Type scale (T2), replaces the sizes of 2026-12-19:** 13, 14, 16, 20, 28, 36, 44 px and nothing else: `--fs-xs` and
  `--fs-label` (13), `--fs-sm`, `--fs-md`, `--fs-lg`, `--fs-xl`, `--fs-num` (36, the figures of a desktop strip),
  `--fs-readout` and `--fs-display` (44). Exceptions: dialog titles 17px, the wordmark, glyphs. Weights 400, 500, 600 and
  680 (figures); widths 100% and 75%. No text is smaller than 13px, chart axes and chips included. CSS uses the tokens.
- **Mint Detail strip (T1):** up to 768px three rows of two in the desktop order (Score | Latency, Uptime | Rating,
  NUTs | Swaps), score 36px, the others 28px in the narrow face, units 14px: 315px tall at 390px (it was 412), so the
  tabs are on the first screen of a 390 x 844 phone. Wider: six equal columns, 36px narrow, the score 44px.

- **Mono only for code (T3):** URLs, hosts, keys, versions, tokens and NUT tags. Sentences ("No data yet", "Loading…"),
  amounts (BTC capacity), counts and ranks use the text face.
- **Fields (F3):** `--field-border` (3.3:1) outlines every field you type in, the operator picker and the radio rows of the
  wizard; buttons and panels keep `--border` / `--border-strong`.
- **Audit colours (F1, F2):** a failure whose cause is not known has the same grey hatch as "failed elsewhere" (it was
  amber), legend "failed, any cause"; in Recent swaps "Succeeded" is plain text and only failures are coloured. What the
  score counts is in the ⓘ after the headline.
- **Text (X1, X4):** Reviews "Anyone can post a review. Treat ratings as a hint, not proof." + ⓘ, no "Rated without a
  comment."; Stats NUT coverage has no description, Where the mints run "42 online mints, test mints left out." with the
  notes in the ⓘ of each list's lead sentence.
- **States (C1, C2):** the wizard tells loading, failed (with Try again) and empty apart; on phones the outdated-software
  figure has its label under the number and "See which mints" at the right.
- **Motion (M1-M5):** see "Phones, a tap on a tab" in `card-and-mint-detail-ui.md` and the dialog and menu rules in
  `mobile-and-tooltips.md`.

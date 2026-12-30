# MintRadar — Mints page (Dashboard), Compare, Watchlist, Stats, Wallets

> Current state, grouped by page. History and superseded layouts: `docs/claude/archive/stats-dashboard-watchlist-ui.md`
> (do not read it for current rules). References like "see X below" may point into another docs/claude file; the map is
> the index in CLAUDE.md. Approved mockups of the 2026-11-19 redesign: `~/Claude/refs/mintradar-redesign-1118/`
> (`mints.html`, `watchlist.html`, `stats.html`, `wallets.html`; phone `mobile-png/07-stats.png`).

# Mints page (`/`, component `Dashboard`)

## Mint list heading and menu name

- The mint list (`/`, component still `Dashboard`) has a VISIBLE h1 through `PageHead`: title "Cashu mints" (the visually hidden " — Reliability Score & Uptime Monitor" and the `srTitle` prop of every page were removed on 2026-12-15, review T2), description "See how reliably each Cashu mint runs before you keep sats on it. New to Cashu? Start with the basics." (link to `/learn/cashu-basics`, underlined). It replaced the `sr-only` h1; `data-testid="dashboard-heading"` and the focus target of "Show less" are the same element (`PageHead` props `titleRef` / `titleTestId`; a heading focused from script shows no ring). The action strip and the slogan below it are unchanged (the slogan is an owner decision).
- The main menu item, the 404 page link and the Watchlist empty state say **"Mints"** / "Go to Mints" (was "Dashboard"). Only the visible text changed: the route `/`, the `/dashboard` redirect, file, class and test-id names keep "dashboard". In e2e use `getByRole('link', { name: 'Mints', exact: true })` (other links contain "mints").

## Mints page head and list view

- **Head:** the description reads "How reliably each Cashu mint runs, so you can decide where to keep your sats."; the
  "We score how it runs…" line is gone. The network state is ONE sentence in a box framed like the Filters button
  (owner, 2026-11-18): "**N of M** mints answered the last check <time> from Nuremberg." (since 2026-11-22 two lines,
  see "Mints page follow-ups") (`.dash-status-btn`, latency note
  `data-testid="dash-latency-note"`). Beside it "Find a mint for me" (copper) and "Inspect a token"; on phones both go under
  the box as two equal buttons. (The box went on 2026-12-16.)
- **Three start actions** (owner, 2026-12-26): "Find a mint for me" (`/tools#pick`), "Inspect a token" (`/tools#token`),
  "Check a stuck payment" (`/tools#stuck-payment`) in one row. Up to 600px the labels shorten to "Find a mint", "Inspect
  token", "Check payment" (`.dash-action-more` is hidden, so the accessible name is the visible label) and stay one 44px
  row; below 350px they may take two lines. Spec: `e2e/dashboard-action-strip.spec.ts`.
- **List view:** desktop only. Columns Mint (status dot + name + host), Last 24 h (the 24 hourly bars with the card's
  hover readout), Latency, Uptime 24 h (`data-testid="list-uptime-24h"`; the same facts as the card since 2026-11-26,
  owner; it was Last 30 days / Uptime 30 d), Reviews, Software, Reliability (condensed readout); no Status or NUTs column (the status word is read out with the dot,
  `.mint-list-status`, sr-only). **Phones (<=768px) always show the cards** and hide the view toggle;
  the stored choice (`mintRadar_viewMode`) is kept for wider screens. `utils/listColumns.ts` (the phone column rule) was
  removed with the phone list.
- **Phones:** "Add mint" is the plus alone (accessible name "Add mint"); sort, reset and the plus share one row.

## Probe network gap banner (2026-12-10)

When our own probe lost its network in the last 24 h (a cycle classified as a suspected vantage outage, `scoring-and-probing.md`), the Mints page shows one amber `role="status"` line between `.dash-intro` and the toolbar (`.dash-probe-gap`, text from `probeGapText()` in `hooks/useProbeGaps.ts`, data `GET /api/probe-gaps`). No gap or a failed request: nothing.

## Mints page follow-ups

- **Mint card:** "Uptime 24 h" (`uptimePct24hExact`, one decimal rounded down; falls back to `uptimePct24h`; ochre below
  the recommendation limit, `data-testid="card-uptime-24h"`, `data-low`) instead of "Uptime 30 d", and 24 hourly bars
  (`uptimeHourly24`, `<UptimeBars unit="hour">`, same colours and thresholds, scale "24 h" … "Now") instead of the 30 daily
  bars. The bar count is a CSS variable (`--n`). Mint Detail, the list view and Compare keep the 30-day figures.
- **Status box: removed (DH1, headers report v3, owner-approved 2026-12-16).** In its place one line above the grid,
  `ShowingHead` (`.dash-showing`, `data-testid="dash-showing"`): "**Showing 61 mints** (● 47 online, ● 14 offline)",
  counted from the grid's result before the phone cut (`showingHeadParts`/`showingHeadText` in `utils/mintCounts.ts`:
  "Showing 47 of 61 mints (47 online)", "Showing 12 of 61 mints (10 online, 2 offline)", "Showing 61 mints (all
  online)"), and on the right (under it to 768 px) "Last check <time> from Nuremberg" (`.dash-status-time`,
  `data-testid="dash-latency-note"`). Up to 768 px the line is "**59 mints** · ● 46 online · ● 13 offline" with the same
  green and red dots. Tests: `src/__tests__/uiQuickWins.test.tsx`.
- **Head:** "New to Cashu? Start with the basics." is its own line under the description (`.page-head-desc-line`).
- **"Add a mint" (the plus):** at every width the copper outline and text of "Find a mint for me" (hover: `--action-soft`
  fill). Its accessible name stays "Add a mint".
- Pinned by `e2e/ui-followups-1122.spec.ts` (1440 and 390).

## Mints toolbar

`mints.html`: one row of 40 px outlined controls on the page background (block at the end of `Dashboard.css`):
search "Search mints by name or URL" (at most 380 px wide from 769 px, DH2 2026-12-16; "+ Add a mint" pushed to the
row's end), Filters, the select "Sort: Reliability" (option label shortened from "Reliability
Score"), the view switch (frame, copper line under the chosen view), "Add a mint" (neutral; was copper "Add mint"; since
2026-11-22 it has the copper outline of "Find a mint for me" again, see "Mints page follow-ups").
The sort control is our own list since 2026-11-20 (`src/components/SortMenu.tsx`, owner: the native list looked like a
system window and only Chromium can restyle it): a button "Sort: Reliability" and a `role="listbox"` panel (check and copper
rule on the chosen option; ArrowDown/Enter/Space open it, arrows/Home/End move, Enter/Space choose, Escape/Tab or a
click outside close, focus returns to the button). Specs pick options with `e2e/fixtures/sortMenu.ts` (`pickSort`). **No direction button any more:** each sort option has its own direction (`DEFAULT_SORT_DIRS`); `?dir=` in a link still
applies. **"Reset to defaults"** shows only off the default view (it was a disabled icon button). The network sentence box
is framed, not filled.

## Card hover lift

- **Card hover lift (owner, after cashu.info):** with `(hover: hover) and (pointer: fine)`, a hovered `.mint-card` moves up 2px (`translate`) and gets a soft drop shadow and a 2px `--copper-soft` ring, with a 150ms transition.
  - Under `prefers-reduced-motion: reduce` there is no movement.
  - `translate` is used rather than `transform` because the `fadein` entry animation holds `transform` (fill: both).
  - cashu.info does `.mint-card:hover { transform: translateY(-2px); box-shadow: var(--shadow), 0 0 0 2px var(--accent-wash) }` with `transition: transform .15s, box-shadow .15s`, and turns it off under reduced motion.
  - Pinned by `e2e/mint-card-hover-lift.spec.ts`.

## Default view

**Defaults** (`DEFAULT_FILTERS` in `Dashboard.tsx`): **`status: 'all'` since 2026-12-16** (DH1/E2 A, owner: every mint,
offline and test mints included, the line above the grid counts them; `?status=online` / `?status=offline` are written
only for those, an old `?status=all` link still reads as the default; Online or Offline counts as an active filter),
` `minReliabilityScore: 0`, `requiredNuts: []`
(URL-only, no panel UI), **`hideTestMints: false`**, plus sort **`reliability`/`desc`** (separate `sortBy`/`sortDir`
state). A fresh load shows every tracked mint, sorted by Reliability Score descending, **with test mints visible** (they
carry a "Test mint" badge; `?testmints=hide` only appears once the checkbox is on). There is no Capabilities (Restore /
Bolt12 / LN) and no Mint age filter group. A Stats NUT coverage row opens `NutMintsModal` (not a Dashboard filter).

## Sort

- One sort menu (`src/components/SortMenu.tsx`, see "Mints toolbar"): Reliability, Most reviewed, Rating, Latency, Name; each
  option has its own direction (`DEFAULT_SORT_DIRS`); `?dir=` in a link still applies. There is no uptime sort.
- **"Most reviewed"** (`sortBy: 'reviewCount'`) orders by `reviewCount` descending; the Rating sort uses the
  confidence-adjusted rating (`reviews-and-nostr.md`). e2e: `e2e/dashboard.spec.ts`.
- **Sort with missing values:** one comparator for the grid and the list, `compareMintsForSort()` in `src/utils/mintSort.ts`
  (with `DEFAULT_SORT_DIRS`, moved from `Dashboard.tsx`). For Rating, Most reviewed and Latency the direction flips only real
  values: unrated mints, mints without reviews and offline / unmeasured mints stay last in both directions (ascending Rating
  put them first). Equal values keep the incoming order. Reliability and Name are unchanged. Tests: `mintSort.test.ts`.
- **Names:** `.card-name` and `.mint-list-name` show up to two lines (`-webkit-line-clamp: 2`, `overflow-wrap: anywhere`)
  instead of one cut line.

## Mint counts

**Supersedes the "archived excluded" rule and the "Online X/Y (Y = non-degraded)" wording below.**
`src/utils/mintCounts.ts` (`trackedCount`, `onlineCount`, `isPoolHidden`, `hiddenByDefaultCount`;
tests `src/__tests__/mintCounts.test.ts`, `e2e/mint-counts.spec.ts`) is the one definition used by
Dashboard and Stats. **"Tracked" = every mint in the DB, archived included** (= `/api/stats` `totalMints`
= `/api/mints/known` length; the public API is unchanged and the UI says what it says).
- Dashboard header: `<online> online mints` · `<tracked> tracked mints` (both counts show an em dash while `/api/mints/known` is pending, never 0); grid footer
  "Showing X of <tracked>" (the Filters panel shows the same numbers on its "Show X of <tracked>" button, for the draft); Stats "Mints Tracked" / "Online Now" use the same helper.
- Counts in visible text go through `pluralize(count, noun)` (`src/utils/plural.ts`): "1 mint hidden", "2 mints hidden"; never write `{n} mints` by hand where `n` can be 1.
- **`/reliable` removed (2026-12-14):** the "Most reliable right now" page (PR #270) was removed the same day on the owner's decision: it duplicated the Mints page sorted by reliability. The Stats "Most reliable" title is plain text again; the route, page meta, sitemap and `llms.txt` entries are gone. MCP `recommend_mints` keeps the same checks (`backend/src/mcp.ts`) and links to the Mints page.
- **Download CSV** (2026-12-14, owner-approved mockup): "Showing X of N · Download CSV" (`.grid-foot-line`, `CsvDownload` in
  `Dashboard.tsx`, grid and list view). Exports every mint the filters + search show (`sortedFiltered`, also the ones a collapsed phone
  list hides), built in the browser by `src/utils/mintsCsv.ts` (`MINTS_CSV_COLUMNS`; no request, no contact values; text cells starting
  with = + - @ get a leading apostrophe against CSV injection). File `mintradar-mints-YYYY-MM-DD.csv`. Tests: `mintsCsv.test.ts`,
  `e2e/dashboard-csv.spec.ts`.
- Banner "N mints hidden: offline for 24 h or gone quiet." + a 32px "Show them" button (sans 13px, no frame, since the
  2026-12-16 UI/UX review, S12/P1; it was "(offline 24h or gone quiet) Show" in mono) (wording since 2026-12-14, owner: "gone quiet" = archived, in place of a separate "Gone quiet" section): N = mints the default view hides, computed from the Status radio
  only (online → every non-online mint: degraded + archived + <24h offline; all → nothing (2026-10-01: All = every tracked mint, "Show 76 of 76", no banner);
  offline → banner hidden). The wording "(offline 24h …)" is deliberately kept although the set also holds
  <24h-offline mints; the degraded rule is untouched. Reliability slider / Hide test mints / search never change N.
- **Show now reveals ALL hidden mints** (was: degraded only), so the footer reads "Showing <tracked> of <tracked>".
  Archived cards then appear in the grid with no "Archived" label. Status=Offline also includes archived mints.
- Compare candidates and Watchlist recommendations filter `online === true`, so archived mints never enter them.

## Dashboard Mint Count Distinction

Current wording, from `src/utils/mintCounts.ts` (see "Mint counts"): the header says `<online> online mints` ·
`<tracked> tracked mints`, and the status box "**N of M** mints online". "Tracked" is every mint in the DB, archived
included; "online" is the latest probe. The grid hides mints that are not online by default (Status "Online") behind
the "N mints hidden (offline 24h or gone quiet) — Show" note; that decluttering is intentional, and the footer shows "Showing X of N"
(`.grid-showing-note`).

**Single source of truth for the total:** `knownTotal = knownMintsData?.length ?? 0` is the one number behind the
tracked count and the grid footer's "of N", and it equals `/api/stats.totalMints` server-side (both an unfiltered
`SELECT … FROM mints`, locked by `integration/known-count-consistency.test.ts`). The Dashboard does not merge the live
client-side kind:38172 query (`useNostrMints`) into its list: those URLs include announcements the backend rejected via
`isValidCashuMint()`. `useNostrDiscovery()` (POSTs new URLs to `/api/mints/discover` for backend validation) stays;
`useNostrMints.ts` / `mintDiscovery.ts` are a dead chain left in place.

## No results, reset, add a mint, phone list

- **No results** (`NoMintsMatch` in `Dashboard.tsx`, `data-testid="no-mints-match"`, `role="status"`): shown in both views when the list is empty because of a search or a filter. Title "No mints match “q”" (search) or "No mints match these filters"; when both are on, a line says filters may hide mints too. Buttons "Clear search" (clears `q`, focuses the search box) and "Reset filters" (only while a filter is on), and a link-style "Know a mint we don’t list? Add mint" that opens the Submit dialog. An empty tracked list with no search / filter keeps the old behaviour.
- **Reset to defaults, no manual refresh (#204, 2026-11-14).** The toolbar's icon button next to "Add mint" is `.reset-filters-btn` (`data-testid="reset-to-defaults"`, funnel-with-x icon `IcClearFilters`, `aria-label="Reset to defaults"`, no `title`, no tooltip). `resetToDefaults()` clears the draft filters and ALL URL query params (search, sort, direction, filters, method, compare), and the button is `disabled` while the URL has no query string (`atDefaultView`). It does not refetch anything: there is no manual refresh button any more (the earlier "Refresh mint list" button, which was itself a re-fetch of `['mints-known']`, was removed). The filter panel's own "Reset" (`resetFilters()`: draft and committed filters back to `DEFAULT_FILTERS`, the search is kept) and "Reset filters" in the no-results state are unchanged. The old combined "Reset filters & refresh" is gone. The list loads through `useKnownMints()` (`staleTime` 5 min, no refetch on window focus or mount). Test: `e2e/ui-quick-wins.spec.ts` ("Reset to defaults" is disabled on the default view...).
- **"Add a mint" from another page:** navigating to `/` with `state: { openAddMint: true }` (the bad-naddr page does) opens the Submit dialog once (keyed by `location.key`) and the history entry is replaced without the state, so Back or a reload never reopens it.
- **Since 2026-12-16 (DH1) the cut counts every mint** (default Status is All): `collapseOnline` keeps the first 10 mints of the result whatever their status, "Show all N" = every mint of the result, and the line under the list is always "Showing X of Y" (`showingNoteText`); the status counts are in the line above the grid. History of the online-only cut: **Phone list: first 10 online mints** (`src/utils/mobileCollapse.ts`): at ≤640 px, in the default view (no search, `countActiveFilters() === 0`, Status "Online") both views show the first `MOBILE_COLLAPSED_ONLINE` (10) ONLINE mints in the current sort order, then a full-width "Show all N" button (`data-testid="show-all-mints"`, N = online mints in the result, 44 px tall). Only online mints are cut: mints revealed by the "N mints hidden (offline 24h+) Show" toggle keep their place and that toggle is unchanged. "Showing X of Y" counts the rows actually shown; **while the list is cut** (2026-10-25, `showingNoteText`) it counts online mints only — "Showing 10 of 50 online" (plus " · N offline" when the hidden-mints toggle revealed rows) — because the tracked total (e.g. 62) next to "Show all 50" read as a contradiction. Uncut (desktop, tablet, expanded phone list, search/filter) the copy is unchanged. Expanding is remembered for the tab (`sessionStorage` `mintradar:dash-expanded`) so Back from a mint page restores the same rows and scroll. A search, any non-default filter or Status All / Offline shows everything. Tablet (641 px+) and desktop never cut. Tests: `src/__tests__/uiQuickWins.test.tsx`, `e2e/ui-quick-wins.spec.ts`. **"Show less" (2026-10-25):** an expanded phone default view (`showLessApplies`: phone + expanded + the cut would apply again) ends the online list with a "Show less" button in the same style (`data-testid="show-less-mints"`, where "Show all N" was, above the "Showing" line; only when there are more than 10 online mints). It removes `mintradar:dash-expanded` from `sessionStorage`, collapses to 10 and then (effect on `collapseOnlineTo`) scrolls the `.mint-grid-anchor` above the list into view (its `scroll-margin-top` is set right before the scroll to the measured `.navbar` height + 12 px, because the phone navbar wraps to two rows, ~104 px, and the CSS 72 px left the first card's top under it; smooth, instant with `prefers-reduced-motion`) so the visitor is not left near the footer of a now much shorter page, and focuses the "Show all N" button with `preventScroll`. No button with a search or filter (everything is shown anyway) and never on tablet/desktop.
- **Reset to defaults** now shows only off the default view (`atDefaultView`: the URL has no query string; it used to be a
  disabled icon button), see "Mints toolbar".
- **Refreshing the list:** there is no manual refresh. `/api/mints/known` is sent with `Cache-Control: public, max-age=300`,
  so a plain refetch is answered from the browser's HTTP cache; `refreshKnownMints(queryClient)` (`hooks/useKnownMints.ts`,
  exported, no caller in `src/`) makes the one refetch use `fetch(..., { cache: 'no-cache' })` (a cheap 304 when
  unchanged). The ordinary call stays exactly `fetch('/api/mints/known')` because the early preload
  (`public/early-preload.js`) must match it. The server list changes at most once per snapshot refresh (60 s).

## Filters

### Filters panel layout

**Since the headers report v3 (2026-12-16, FI1–FI4, E3–E5; `src/pages/dashboard/FiltersPanel.tsx`, CSS
`dashboard/css/14-headers-1216.css`) the rows below are history.** One choice = the segmented control (`.filter-seg`,
radios): **Status** with counts on its options only (All N · Online N · Offline N, E4 B, over every tracked mint) and
**Method** with a first option **Any** (`data-method="any"`, `method: null`). Many choices = drawn checkboxes
(`.filter-check`, S10): **Unit** (`.filter-unit-chip[data-unit]`), **Software** (`.filter-software-chip[data-software]`),
**Hide**: Outdated software (`.filter-outdated-check`) and Test mints (`.filter-test-check`, its `InfoTooltip`). Reliability
is the copper slider with "At least N" / "Any score". Desktop: in the page under the toolbar, two columns (Status, Method,
Reliability | Unit, Software, Hide; one column below 900 px), then a foot: the sentence "2 filters on: SAT, Reliability at
least 40" (`data-testid="filters-on"`, `utils/filtersOnText.ts`), "Reset filters" (underlined text button) and **"Show N
mints"** (S1, `draftCount`). The dismissible tags inside the panel are gone (the sentence names what is on). Phones
(≤640 px, E5): a bottom sheet (`role="dialog"`, `aria-modal`, `useModalFocus`, `useSheetSwipe`, Escape / backdrop /
close button "Close filters" close it without applying) with the groups stacked, checkboxes in two 44 px columns, the
sentence at the end of the list and a sticky foot "Reset" + full-width "Show N mints". The filter logic is unchanged.

- **Rows (desktop):** `.filter-bar` holds **`.filter-main`** = the four segmented groups Status · Unit · Method · Software
  (each label directly before its control, the label as wide as its word), and **`.filter-footer`** = Hide outdated
  software · Hide test mints · Reliability (`.filter-rel`, slider 140px) · Reset · Show N of M (the buttons at the right
  end, `margin-left: auto`). Row 1 spreads its free space BETWEEN the groups with `justify-content: space-between`, but only
  inside `@container (min-width: 1190px)` on `.filter-bar` (`container-type: inline-size`; 1190px = the four groups side
  by side at 12px gaps with the live Method options), so a wrapped line is never stretched; below it the groups wrap
  left-aligned with a 12px gap. The panel is capped by `--dash-chrome-max`; its edges are
  `width: calc(100% - 2 * var(--page-pad))`, inset like the Search row and cards.
- **Phones (≤600px):** one column in DOM order Status, Unit, Method, Software, then Hide outdated software and Hide test
  mints on one row (two rows at about 360px and below), Reliability, then Reset + Show N of M. Labels share a 72px column,
  every control fills the rest of its row; at ≤380px each label sits ABOVE its control.
- **One segmented-control style:** all four groups use the same `.filter-seg` / `.filter-seg-opt` rules in the shared
  `.md-seg` look: 36px tall, 14px/500 text (12.5px/400 on phones), transparent options with hairline separators, the chosen
  option `--elevated` with an inset 2px copper line, hover changes only the text colour (only under `@media (hover:
  hover)`). No per-group overrides. `.filter-seg` is a grid with `grid-auto-columns: 1fr` (options equally wide, as wide
  as the longest text; when the control is narrower, the longer texts keep their width and the others share the rest;
  `min-width: min-content` and option padding `0 4px` on phones); the Method group sizes its options to their text
  (`grid-auto-columns: auto`). Options never wrap (`white-space: nowrap`) or clip (e2e checks `scrollWidth`). Status is
  built from `label` + radio (native arrow keys), the rest are buttons; they look the same. Reset and Show are 36px.
- **Touch targets:** invisible `::before` bands above and below each option (52px total, never sideways), active under
  `@media (pointer: coarse), (max-width: 600px)`; rows are `--filter-row-gap` apart so neighbouring bands meet instead of
  overlapping (Reset has a border, so its band is 1px larger). **Reliability slider:** under `@media (pointer: coarse)`
  only, `.filter-slider` grows itself (a range input cannot take a `::before`) with a negative block margin that keeps its
  layout box, and `position: relative; z-index: 1`, so it wins the overlap with the neighbouring bands. The slider label
  reads "Reliability: Any score" at 0 (was "any" until 2026-12-16, S10). The two checkboxes are drawn (18px, `--border-strong`
  frame, copper with a dark check when on) and the slider is copper (`accent-color: var(--action)`), S10.
- **"Show N of M"** commits the draft (state + URL, panel closes, scroll to top). `N` = `draftCount`, a `useMemo` over the
  same pure `applyFilters` + pool chain as `filteredMints` but fed with the **draft** (`pendingFilters`); only computed
  while the panel is open. `M` = `knownTotal`. `aria-label="Show N of M mints"`, deliberately **no `aria-live`** (every
  slider step would be announced). `font-variant-numeric: tabular-nums` + a `min-width` so the width never changes with
  the count; the width tests load the bold face first (`document.fonts.load(...)`) and wait for the width to settle,
  because `document.fonts.ready` alone does not cover a face requested after first layout. N = 0 keeps the button
  enabled. The panel is a draft that this button applies.
- No info icons on the Unit / Method labels.
- Tests: `e2e/dashboard-filters-panel.spec.ts` (radio click/arrows, unit multi-select, live count, Reset, edges at
  390/1440, no overflow 320–1920, heights, coarse-pointer hit areas, Reliability slider touch target),
  `e2e/dashboard-filters-unified.spec.ts` (identical segment style in all four groups at 1440 / 390, desktop rows, phone
  order and right edges, no overflow or clipped text at 390 / 360 / 320), `e2e/dashboard-unit-filter.spec.ts`,
  `e2e/mint-counts.spec.ts`.

### Unit filter

Filters panel has a multi-select **Unit** chip group (SAT / USD / EUR, `.filter-unit-chip` + `.filter-seg-opt`, `aria-pressed`; 44px hit area on touch — see "Filters panel layout" below). `FilterState.units` (default `[]`) follows the same draft → Apply / Reset / filter-badge (+1 when non-empty) / dismissible "Unit: …" tag / "Show N of M" button pattern as Reliability; the hidden-mints banner stays Status-only. Helpers are pure and live in `src/utils/unitFilter.ts`: `mintMatchesUnits` (empty = no filtering; a mint passes if it advertises ≥1 selected unit, case-insensitive on `KnownMint.units`; `null`/other units like `msat` never match an active filter), `parseUnitParam`/`buildUnitParam`. URL: `?unit=sat,usd` — whitelist `sat|usd|eur`, case-insensitive on read, canonical order + de-duplicated on write, param omitted when empty. Live data 2026-10-01 (76 mints): sat 60, usd 7, eur 1, msat 1, `units: null` 16 (units not yet probed); no `auth`. Best Mint wizard (`Tools.tsx`) derives its unit list independently from online mints' raw units and is unchanged. Tests: `src/__tests__/unitFilter.test.ts`, `e2e/dashboard-unit-filter.spec.ts`.

**Why mints vanish under a Unit filter (2026-10-02):** (1) the "UNIT" label used to carry an `InfoTooltip` explaining that mints with unknown or non-SAT/USD/EUR units are hidden; **removed 2026-10-28 (F1)** — the label is plain text (`.filter-unit-tip`, `.filter-field-labelcell` and `UNIT_FILTER_TEXT` are gone), the explanation lives on in the footer note below. (2) `UnitHiddenNote` appends a muted `· N hidden: units unknown | other units | units unknown or other` to the existing "Showing X of Y" line (grid + list) only while a unit is selected and N > 0. N = mints that pass every *other* filter (Status, Reliability, test-mints, text search) but have `units` null/empty ("unknown") or no SAT/USD/EUR at all ("other", e.g. msat). A mint that is merely on another of the three units (USD while SAT is selected) is ordinary filtering and not counted. Computed in `Dashboard.tsx` (`unitExcluded` memo, one extra `applyFilters` pass) via `countUnitHidden`/`unitHiddenNote` in `unitFilter.ts`. Filter logic, URL params and the "Show N of M" button untouched. (Panel heights quoted here are from before F1; see "Filters panel layout".)

### Method filter

Filters panel has a single-select **Method** chip group (`.filter-method-chip`, `data-method`, `aria-pressed`; a second click on the selected chip clears it), placed after Unit and before the Reliability slider. The options are bolt11, bolt12 and onchain only (`FILTER_METHODS`, owner 2026-11-28: a mint's own methods such as paypal, venmo, issuance, transfer, epoch or hashrate are never options; the former blocklist in Dashboard.tsx missed each new one), each only when a loaded mint advertises it in NUT-04 (deposit) or NUT-05 (withdrawal), any unit; a method in the URL that no mint offers is still listed so it can be cleared. The field is not rendered when no mint advertises a method. `FilterState.method` (default `null`) follows the same draft → Apply / Reset / badge (+1 when set) / dismissible "Method: …" tag pattern as Unit. URL: `?method=bolt12` (lowercase, `[a-z0-9_-]{1,32}`, anything else is ignored). Helpers in `src/utils/methodFilter.ts` (`offeredMethods`, `mintMatchesMethod`, `methodOptions`, `parseMethodParam`). The label has no tooltip (its `InfoTooltip` / `METHOD_FILTER_TEXT` was removed 2026-10-28, F1). All filter labels stay 72px wide (it was widened from 64 for that icon's touch area; kept so no control moved). There is no uptime sort. **Labels (#204, 2026-11-14):** `methodDisplayText()` shows `onchain` as "On-chain" and every other method as it is (bolt11, bolt12, …), so the chips read bolt11, bolt12, On-chain; the earlier "Lightning" plain name, the `.filter-method-proto` span and the phone note `.filter-method-note` are gone (the e2e spec asserts they are absent). The method group sizes its options to their text (`grid-auto-columns: auto`, the other groups keep equal widths) so row 1 at 1440px still holds the four groups with the live set of five methods. The tag reads "Method: bolt11" / "Method: On-chain" (`methodDisplayText`). The value, `data-method` and `?method=` stay the protocol name (`onchain`). Tests: `e2e/ux-followups-1114.spec.ts`, `src/__tests__/methodFilter.test.ts`.

**Switched-off side does not count (deliberate):** a mint whose NUT-04 or NUT-05 is `disabled: true` does not match a method on that side, even if it still lists it. Since `ara/api-method-disabled` (2026-10-27) the Wallet API `method=` filter (`backend/src/walletApi.ts`, `methodRequirementMet`) skips a side with `mintDisabled`/`meltDisabled` true the same way, so both agree. In practice a disabled side usually lists `methods: []`; on the live data of 2026-10-27 only 8333.space (test mint, both sides off, still lists bolt11) changed. Tests: `src/__tests__/methodFilter.test.ts`, `e2e/dashboard-method-filter.spec.ts`.

**Options:** PayPal, Venmo, epoch and hashrate are never offered (only bolt11, bolt12, onchain); an option already set from a URL still shows so it can be removed.

### Software filter

Filters panel has a multi-select **Software** segmented control (`.filter-software-chip`, `data-software`, `aria-pressed`, label id `filter-software-label`), in row 1 after Method (since F2; F1 had it in the second row next to "Hide test mints"). No tooltip. Dashboard-only: the Wallet API and `/api/v1` are unchanged. Helpers in `src/utils/softwareFilter.ts`: a mint's **family** is the part of `KnownMint.version` before "/" (`"Nutshell/0.16.3"`, `"cdk-mintd/0.9.1"`), parsed by the same `splitVersionString` + `canonicalSoftwareName` (`versionRule.ts`) the cards and the Reliability Score use (case-insensitive, no prefix match: `Nutshell-CF` is its own family). **Options** (`softwareGroups`, over ALL tracked mints so they do not change with Status): families with ≥ 2 mints by count (known ones named `Nutshell` / `CDK-Mintd`, others as mints report them) — since 2026-10-29 `MIN_MINTS_FOR_OPTION = 1`, so a single-mint family such as LekMint has its own option and **Other** only appears when `?software=other` is selected (the code path stays) — then **Unknown** (no version string); Unknown appears only when some mint falls in it; a selected key nobody has stays listed so it can be cleared. **Semantics:** multi-select OR like Unit (Method is single-select): a mint passes if its group (own family, `other` or `unknown`) is selected; none selected = no filtering; AND with every other filter. `FilterState.software` (default `[]`) follows the Unit pattern: draft → Apply / Reset / badge (+1 when non-empty) / dismissible "Software: …" tag / "Show N of M". URL: `?software=nutshell,cdk,other,unknown` (lowercase `[a-z0-9._-]{1,32}`, anything else dropped, omitted when empty). Since F2 it is styled exactly like the other groups (equal-width options, see "Since F2" under "Filters panel layout"). Live data 2026-10-28 (61 mints): Nutshell 41, cdk-mintd 17, Nutshell-CF 2, LekMint 1, no version 0 → options (2026-10-29 rule) Nutshell · CDK-Mintd · Nutshell-CF · LekMint. Tests: `src/__tests__/softwareFilter.test.ts`, `e2e/dashboard-software-filter.spec.ts`.

The Software "Unknown" option is gone; `?software=unknown` from a URL still shows so it can be removed.

### "Hide outdated software" filter

A checkbox **Hide outdated software** directly after Software in the DOM: the first item of `.filter-footer` (`.filter-outdated`: a `.filter-outdated-check` label styled like `.filter-check`, same 36px row and 44px touch band, plus the `.filter-hint` kept-note), so row 1 keeps the four segmented groups and the measured panel heights (≤360px at 390px, ≤106px at 1440px) still hold; on phones it sits right under Software. The rule is stated nowhere in the filter panel (2026-10-30: the visible hint was removed, and a tooltip tried instead was rejected); it is in the README and on /methodology. Helpers in `src/utils/outdatedFilter.ts`; the decision is ONLY `classifyMintVersion(version, latestMapFor(version, softwareLatest)).label === 'outdated'` (`versionRule.ts`, the same call as the Mint Detail pill and Compare), no second definition. A mint whose version cannot be compared (`minorsBehind === null`: unknown software such as Nutshell-CF or LekMint, no `softwareLatest`, unreadable or missing version) is never hidden; while the checkbox is on, the panel shows "N mints with unknown software are kept." (`data-testid="filter-outdated-kept"`), N = the unknown-version mints among the draft result (same `applyFilters` chain as "Show N of M"). URL `?outdated=hide`, written only when on (like `?testmints=hide`); AND with every other filter; counts in `countActiveFilters` and has a dismissible tag "Outdated software hidden". Dashboard only: the Wallet API (`outdated` field) is unchanged. Live data 2026-10-30: 49 online mints = 20 latest, 22 one minor behind or pre-release, 4 outdated, 3 unknown software. Tests: `src/__tests__/outdatedFilter.test.ts`, `readmeFacts.test.ts` (README threshold), `e2e/dashboard-outdated-filter.spec.ts`.

### Switched-off NUT-04/05 in lists and filters

- A NUT-04/05 entry with `disabled: true` is **not offered**: the Dashboard `?nuts=` filter, the Best Mint wizard checks and the Stats NUT coverage modal use `mintOffersNut` (`utils/nutFilters.ts`); Compare's NUT chips and Backup row use `offeredNutKeys`; the list-view NUT column and Compare's "NUT Count" show the stored `nutCount`, which since methodology 5 already leaves the switched-off NUTs out (it is the score input). The add-a-mint probe preview counts offered NUTs. Backend `/api/stats` `nutAdoption` uses `isNutOffered` too (the Network Health Index reads only NUT-21/22/25 from that array, so it is unaffected). `COMPARE_NUT_SUPPORT_TEXT` names the switched-off case.

## Add a mint dialog

Owner-approved mockup `~/Claude/refs/mintradar-compare-mockup-1128` (A1-A6).

- Text: "Paste the mint's address, or the npub of its Nostr announcement. We check that it answers as a Cashu mint before
  adding it."; placeholder "mint.example.com or npub1…"; helper "https:// is added for you. Up to 20 mints an hour."
  (Bulk: "… Up to 100 mints at once, 10 times an hour."). An http:// address still gets its own reason line.
- One copper ring while typing (`.submit-modal-input:focus` border + 1 px shadow in `--action`, no second outline).
- Preview of a mint that answers (`data-testid="submit-preview"`): initials (`MintFavicon` with `iconUrl={null}`, an
  untracked mint's icon is never fetched), name, "cdk-mintd 0.18.3 · 14 of 14 NUTs · sat · 132 ms" (the version as
  the mint sends it, the first "/" shown as a space; the old "v" in front is gone; units from the probe's active
  keysets) and a green "Answers as a Cashu mint". A tracked mint reads "Already on MintRadar" with "Open mint page".
- After adding: "Added <name>. Its first check runs within 5 minutes." and an "Open mint page" link beside Close.

## Error states: an API failure is never shown as a mint state

**Rule.** When `/api/mints/known` fails (HTTP error or no network after the query's 2 retries), the page shows the error state instead of anything derived from the missing list. It never shows a mint as offline, unknown or absent, never "Not a tracked mint", and never zero counts ("0 online mints · 0 tracked mints"). This is not a mint state: it is "we could not ask".

**Component.** `src/components/LoadError.tsx` (+ `.css`, built from the `RouteError` card styles): `<LoadError message onRetry />` renders `role="alert"` with a fixed sentence and a **Try again** button; `MINT_LIST_ERROR` = "Could not load the mint list. Please try again."; `<LoadingNote />` is the quiet `role="status"` "Loading…". Callers pass literal sentences only — never `error.message` or anything from the server body. Try again calls the query's `refetch()` (no other request); while it runs the query is pending again, so the page shows its normal loading state, then the data or the error state again.

**Where.**
- Mint Detail (`MintDetail` wrapper, before the URL is resolved): header with Back + `LoadError`; while the list is still loading, `LoadingNote` (it used to be an empty page with only the back arrow, also after a failed request). "Not a tracked mint" only appears for a list that loaded and does not contain the slug.
- Watchlist: `LoadError` in place of the grid when there are watched mints and the list failed (cards built from the fallback object read "offline" / "n/a"). With nothing watched, the normal empty state stays.
- Home (`Dashboard`): `LoadError` in place of the grid; the `.dash-status` strip is not rendered while the list failed.
- Only when nothing is loaded: a failed background refresh with data in the cache keeps showing the data.
- Mint Detail's live probe (`/api/mint/probe`, 2026-10-17): a failed call (HTTP error, no network, timeout) makes `probeMint` throw instead of returning `online:false` / "Mint unreachable"; `useMintProbe` then does not write an offline check to the local history, the page keeps rendering from the stored mint (`isOnline = data?.online ?? knownMint?.online`) and the Mint info panel shows `LoadError` (`LIVE_DATA_ERROR`, Try again = `refetch`). `ComparisonModal`'s fee cell reads "n/a" for a failed probe. Tests: `src/__tests__/probeMintProxy.test.ts`, `e2e/error-states.spec.ts` ("failing live probe"), backend `mint-probe.test.ts`.

Tests: `src/__tests__/loadErrorStates.test.tsx` (component + each page's error branch), `e2e/error-states.spec.ts` (500, network error and a slow response that then fails: error state, no mint state, Try again recovers once the mock is healthy). **Stats (2026-10-14):** it owns its data (`/api/stats`) and uses the same `LoadError`: "Could not load the statistics. Please try again." with Try again (`refetch`); the old "Failed to load …" line is gone. (The NUT Explorer page, `/nuts` and `/api/nuts` had the same treatment and were removed in N1, 2026-10-28.) Tests: `src/__tests__/statsNutsLoadError.test.tsx`, and the second loop of `e2e/error-states.spec.ts` (500 and network error, then healthy and Try again). The other pages keep their own lines (not touched).

# Compare

## Compare feature

Current layout (owner-approved mockup v4 `~/Claude/refs/mintradar-compare-mockup-1127`, second pass and picker review with
`~/Claude/refs/mintradar-compare-mockup-1128` / `~/Claude/refs/mintradar-picker-mockup-1128`, inspired by cashu.info/compare).

- **One layout on every width** (`ComparisonModal.tsx` + `ComparisonModal.css`, classes `.cx-*`): title "Compare N mints",
  toolbar (the "Only differences" switch `.cmp-m-switch` + `role=status` text `.cmp-m-status`, screen-reader only), then one
  panel of **mint cards** (`[data-testid="cmp-card"]`), see "Cards" below. Phones get the same columns,
  tighter; nothing scrolls sideways. Phone label column 120px, sentence case, body font 13px, words not broken; method
  cells in words ("Lightning", "Lightning (BOLT12)").
- **Width follows the mint count:** `.cmp-modal.cx[data-mints]` 2 → 760 px, 3 → 940 px, 4 → 1100 px. Phones (≤767px) keep
  the bottom sheet. The modal is at most 90dvh (92dvh on phones) with `overscroll-behavior: contain`; the overlay does not
  scroll (`.cmp-modal.cx { position: relative }`, so `.sr-only` texts cannot stretch the overlay's scroll area).
- **Slim name bar** `.cx-key`: sticks under the header once the cards scrolled away (IntersectionObserver on the modal, the
  modal is the scroll box); it takes no room of its own.
- **Sections as panels** (headings are bands, `.cx-h` on `--raised`), each row `.cx-row[data-row=id]` = label `.cx-lbl`
  ABOVE one `.cx-val` per mint (each value starts with the mint name in `.sr-only`): Reliability (uptime 24 h, uptime 30
  days, audit "No mint fault (7d)", community rating), Latency ("Latency (your browser)", "From Nuremberg, median of 24 h" since 2026-12-10, `headlineLatencyMs`), Deposits and
  withdrawals (one `method-*` row per payment method from `utils/compareMethodRows.ts`, built on `limitTable()`; Input fee;
  Units), Features (NUT count "N of 14"), Operator (software + Outdated, contact listed, NIP-87). Labels:
  `utils/compareLabels.ts`, `COMPARE_CONTACT_LABEL` / `COMPARE_NIP87_LABEL` in `compareScoreRows.ts`. Words in value cells
  ("not offered", "no limits declared") have the numbers' weight in `--text2`. Limits use short exact amounts
  (`compactAmount`: 10k, 5M, 1.5k; 12,345 stays) with a small "in" / "out" prefix (`MethodLine.side`).
- **BEST** (`bestFlags()` in `utils/compareBest.ts`, on the numbers as the cells print them): accent colour and a small
  "BEST" tag (`.cmp-best`, `data-testid="cmp-best"`) only for the ONE mint strictly better than every other, and on score, uptime and
  browser latency only with a real lead over the runner-up (`BEST_MARGIN`, owner 2026-12-15: score >= 3 points, uptime
  24 h / 30 days >= 1 percentage point, latency >= 50 ms AND >= 20 % of the runner-up; fee and NUT count: no margin); none when the
  top value is shared, when any value of the row is missing or pending, or with fewer than two mints. Rows: score, uptime
  24 h, uptime 30 days (via `uptime30dShown` + `formatUptime30d`), browser latency, input fee (lower `min` ppk; 0 reads
  "free", `compareFeeText()` in `mintProbeDisplay.ts`), NUT count. **Never on the community rating** (owner) nor on the
  server's last-check latency. No overall winner. Tests: `src/__tests__/compareBest.test.ts`, `e2e/compare-best-tag.spec.ts`.
- **NUTs:** only the count with BEST; with "Only differences" ON, one extra row per tracked NUT the mints disagree on
  (`nut-XX`, "✓ Supported" / "– Not supported", `offeredNutKeys`, the same rule as the score and the Mint Detail NUTs tab).
- **Folded panels:** History first (`.md-seg` metric Latency / Uptime / Score and period 24 h–90 d, ONE Recharts chart on
  every width with per-mint colours `#6aa6e8 #e8a06a #7fd0d8 #c48ee8` and a legend `.cx-legend`, then "Software versions"
  per mint column: the last two + "All versions"), then "How each score is made" (the five `*-points` rows). Each opens
  from its whole heading row; opening scrolls the modal so the panel starts under the header and the name bar
  (`revealFold`), History once more when its chart has loaded. The History requests (`chart-history`,
  `version-history`) start only when the panel is first opened; the 24 h uptime row keeps its own query.
- **Browser latency:** "Latency (your browser)" (`data-row="browser-latency"`): when the modal opens, each **online**
  compared mint's `/v1/info` is fetched from the browser once (`measureMintLatency()`, `src/utils/browserLatency.ts`: https
  + length guard, 5 s timeout, `credentials: 'omit'`, `cache: 'no-store'`, `gcTime: 0`). Cells: "measuring…", "N ms", "no
  answer", "—" (offline, not contacted). Privacy: About "Your data" and `third-party-requests.md` list the request.
- **Input fee:** NOT in the DB or `/api/mints/known`; it comes from the on-demand probe (`GET /api/mint/probe` → live
  `/v1/keysets`) via `useQueries` (`['mint','compare-probe',url]`, `probeMint`, no IndexedDB history write). `pickInputFee()`
  (`utils/mintProbeDisplay.ts`) takes the ACTIVE keyset(s) of the primary unit (`sat` if present, else the first active
  keyset's unit); disagreeing active keysets show a range ("0–100 ppk"); "n/a" when unknown or the probe failed, "…" while
  loading. Cost: one probe per compared mint (≤4) when the modal opens. Tests: `pickInputFee.test.ts`,
  `e2e/compare-input-fee.spec.ts`.
- **Score points, contact and NIP-87 rows** (`src/utils/compareScoreRows.ts`, ids `uptime-points`, `audit-points`,
  `nut-points`, `version-points`, `contact-points`, `contact-methods`, `nip87`; plain text, facts only):
  - Points rows "Uptime points", "Audit points", "NUT support points", "Version points", "Contact points":
    `<points> / <max>` (e.g. `38.4 / 40`) from the stored `scoreBreakdown` (`breakdownRowScore`), maxima from
    `UPTIME_POINTS`, `AUDIT_POINTS`, `NUT_POINTS`, `VERSION_POINTS`, `CONTACT_POINTS` (`tooltipTexts.ts`); "—" without a
    stored record (Compare never computes points live). The audit row adds " · neutral" (`auditDataState()`).
  - Contact methods: the kinds a mint lists, "Email · Twitter · Nostr" (then others alphabetically, capped at 12 kinds and 24
    characters each, control and bidi characters removed, de-duplicated case-insensitively), or "None listed". **Addresses
    are never shown or kept.** From the compare probe: live `info.contact`, else `lastContacts`, else the kinds of
    `contactChecks`; "…" pending, "n/a" when unknown (never "None listed" for an unknown).
  - NIP-87: "Seen · event dated 14 Mar 2026" or "Not seen on our relays" (`nip87AnnouncementOf()`); no key sentence, no
    "checked" time.
  - Tests: `compareScoreRows.test.ts`, `compareScoreRowsModal.test.tsx`, `e2e/compare-score-rows.spec.ts`.
- **Audit row** "No mint fault (7d)" (`COMPARE_AUDIT_LABEL`): the x / y of swaps WITHOUT a failure attributed to the mint,
  `(total - blamed) / total`, not the overall success rate.
- **Methods:** `utils/compareMethods.ts` (method names distinct, lowercase, bolt11 / bolt12 / onchain first, then
  alphabetically; none listed reads "None declared"; a side switched off with `disabled: true` reads "Disabled by the
  mint"). Data from `/api/mints/known` (`mintMethods`, `meltMethods`, `units`, `nutsLimits`), no extra request. Tests:
  `compareMethods.test.ts`, `compareMethodRows.test.ts`.
- **"Only differences":** ONE state (`onlyDifferences`, off every time the modal opens) and ONE comparison
  (`rowDiffers` / `visibleCompareRows`, `utils/compareDiff.ts`). A key of `null` (a pending value) keeps the row visible;
  a settled "n/a" or "—" compares like any other value; fewer than two mints never hides a row. Status texts: "Every row
  has the same value for these mints." / "N of M rows differ; rows with the same value are hidden.". Tests:
  `compareDiff.test.ts`, `e2e/compare-mobile-layout.spec.ts`.
- **Cards** (C1-C8): icon first, name with its **status dot right after the last word** (`.cx-name-tail`; the word is
  `.sr-only` when online, visible `.cx-status-word` otherwise), New badge, host, big score `.cx-score[data-row="reliability"]`
  ("97 /100") with BEST, the 30-day bars of `UptimeBars` with "30 days" / "today" (no rise animation); score and bars sit at
  the bottom so they line up when a name wraps. On a phone with 3 or 4 mints the host, bars and "/100" are hidden and BEST
  goes under its value.
- **`?compare=` URL persistence (Dashboard + Watchlist only, not MintDetail):** `src/utils/compareUrlParam.ts`
  (`parseCompareParam`/`buildCompareParam`/`resolveComparedMints`, `MAX_COMPARE_MINTS` = 4). The confirmed selection is
  written to `?compare=` (comma-joined mint URLs); Dashboard folds it into its `parseFilterParams`/`buildFilterParams` URL
  state. The modal renders whenever `resolveComparedMints(...)` yields ≥2 tracked mints; an untracked URL is silently
  dropped. **Values are written as raw, un-encoded URLs**: `URLSearchParams.set()` percent-encodes the whole value, so
  pre-encoding with `encodeURIComponent()` would double-encode; `searchParams.get('compare')` reverses it. Closing clears
  `?compare=` with a `useCallback`-wrapped functional `setSearchParams(prev => …)` so the shared `mintradar:escape`
  handler cannot act on a stale closure. Test: `e2e/compare-url-persistence.spec.ts`.
- Tests: `compareModal.test.tsx`; e2e helper `e2e/fixtures/compare.ts` (`cmpValues`, `cmpRowIds`, `cmpCells`, `cmpNames`,
  `cmpOpenFold`) used by every `compare-*.spec.ts`.

### Compare with… picker

`components/MintComparePicker.tsx` + its own `.css` (it must not borrow `MintDetail.css`, which is not loaded on the
Dashboard route), opened from a card's Compare button and Mint Detail's header Compare, ahead of `ComparisonModal`.
Callers pass a pre-filtered `candidates` pool (online mints only, so archived mints never enter) and get the URLs via
`onConfirm`; Escape closes.
**Quick picks** (2026-12-14, owner-approved mockup; `src/utils/comparePicks.ts`): a chip group above the search ("Top score"
default, "Lowest latency", "Most reviewed", "Same units", "My watchlist"; `aria-pressed`, one at a time). A chip re-orders or
narrows the list and never selects anything. Lowest latency = our 24-hour median (`headlineLatencyMs`); the mockup's
"Fastest from you" was renamed because the picker does not measure from the browser. Same units = the candidate offers
every unit of the base mint (`baseUnits` prop, passed by Dashboard, Watchlist and Mint Detail); the chip and "My
watchlist" are hidden when they would show nothing. Tests: `comparePicks.test.ts`, `e2e/compare-quick-picks.spec.ts`.
- Title "Compare with <base mint>", "Pick up to 3 mints.", chips of the mints in the comparison (`.md-picker-chips`: the
  base mint with "this mint", each picked one with a × "Remove <name>"), the search, the list and the footer. A full pick
  does not dim the list: other rows stay readable with a dashed box (`aria-disabled`) and the footer says "Up to 3. Remove
  one to pick another." (`.md-picker-note`, `role="status"`). Selection and the search ring are copper; no status dot.
  The button reads "Compare" while nothing is picked (disabled), then "Compare N mints" (N includes the base mint), a
  copper outline.
- **Order:** by Reliability Score, highest first, unscored mints after, test mints last; the score as a plain number at
  the right of each row (`.md-picker-score`, hidden label for assistive tech). No autofocus on the search with a coarse
  pointer.
- **Keyboard:** the list is a `role="listbox"` (`aria-multiselectable`) of real `<button type="button" role="option">`
  items (`aria-selected`, `aria-disabled` once 3 are picked, still focusable). ONE Tab stop for the list,
  ArrowUp/ArrowDown/Home/End move, Enter/Space toggle, ArrowDown in the search field jumps into the list. Every candidate is
  listed (no cap). The empty state ("No mints match your search.", `role="status"`) sits outside the listbox. Scope
  `getByRole('option')` in a spec to its listbox.
- The list is the containing block of its `.sr-only` score words and the overlay never scrolls; the dialog is at most 90dvh.
- Tests: `src/__tests__/mintComparePicker.test.tsx`, `e2e/compare-picker-keyboard.spec.ts`,
  `e2e/compare-mobile-layout.spec.ts` ("picker's overlay").

# Watchlist

## Watchlist layout

Approved mockup `~/Claude/refs/mintradar-redesign-1118/watchlist.html`; styles in the "phase 6d" blocks of `Watchlist.css`.
- **Logged out** (four starter cards under it since 2026-12-22, see "UI/UX round 3"): `.wl-login-gate` is ONE panel with two columns (mockup alignment 2026-11-19; it was two boxes), the copper 44 px "Log in with Nostr" has no icon; it is a two-column section at the page width (one column at 860 px and below), left-aligned
  like the other pages. Left panel: h1 "Watchlist", "Keep the mints you use in one short list, the same on every device.",
  the solid copper **"Log in with Nostr"** (it was green "Login via Nostr") with "Browse mints without logging in" beside
  it, then "What is Nostr?". Right panel: three points with an icon each (star, bell, key). The "Watch this mint" dialogs
  (MintCard, Mint Detail) say "Log in with Nostr" too; the navbar button's accessible name is its text "Log in" since 2026-11-27 (A1; it was "Login via Nostr").
- **Logged in:** the Mints page cards (`MintCard` with `showAlerts`) in the usual grid, the summary line and the DM
  explainer above them. A one-panel row layout (WatchlistRow) shipped briefly on 2026-11-19 and was reverted the same
  evening: the owner found the rows did not read as clickable. No "Add a mint" button.
- **Explainer** (`watchlistNotifyExplainer`, shortened 2026-11-20 by the owner): "Optional alerts come as Nostr private
  messages, at most 40 a day. Any alert also tells you when the mint's key or fee changes, its certificate is about to expire or it announces maintenance." (maintenance added 2026-12-11, methodology 11) Checked against the server
  (backend `notificationLimits.ts`, `nostrService.ts`); the once-an-hour limit per direction is not repeated there.
- **Alerts (behind the bell in the card foot since 2026-12-22, see "UI/UX round 3"):** one switch per card (`WatchAlerts` in `NotifyStrip.tsx`, under the card foot, `role="switch"`,
  copper when on) turns "goes down" AND "goes up" on or off together in ONE request
  (`setNotifyFlags` in `notificationSubscription.ts`, one signature); it shows on when either is on. "More alerts" opens the
  other three (mint/melt issues, outdated version, lost NUT-04/05) as pills under it and says "(N on)". Same rules as
  before: on only after the server confirmed, one request per mint at a time, the message under the row. Specs:
  `watchlist-notify-toggles.spec.ts` (rewritten for the switch); the fixture `openWatchlist` waits for the login-time
  restore and refresh before seeding flags.
- The login dialog already matched the mockup's notes (three methods as rows, the signer first on phones, "New to
  Nostr? Get started"); it was not changed.

## Watchlist basics

- No filter or sort UI of its own (the Dashboard's is separate); `Watchlist.tsx` has no filter panel.
- **Empty watchlist** (logged in, zero mints): "No mints watched yet" / "Tap the ☆ on any mint to add it.
  Your list syncs over Nostr. With alerts on, we message you when a mint goes down, comes back or stops paying out." with a
  "Go to Mints" button (navigates to `/`; `/dashboard` is not a route).
- **Star without being logged in** (`WatchStar`: card, list row; `MintDetail`): opens the login dialog itself with the title
  "Log in to watch <mint>"; the mint is added right after the login (since 2026-12-22, see "UI/UX round 3").
- **Skeleton vs empty:** `knownLoading || syncStatus === 'pending'` (`WatchlistSyncStatus` from `useWatchlistStore`), so the
  empty state never flashes before the Nostr sync finished. `syncStatus === 'error'` renders `.wl-sync-error-banner`
  ("Couldn't sync with Nostr relays — showing local data." / "… your watchlist may be out of date on this device.").
- Watchlist: IndexedDB + optional NIP-44 kind:30078 sync (see "Watchlist Nostr kind" below), Nostr login required, no JSON/CSV export; Compare from the
  Watchlist uses the same picker and `?compare=`.

## Watchlist Persistence

**Rule:** Logout MUST call `resetInMemory()`, NOT `clearWatchlist()`. Dexie must survive logout.

**Why:** `fetchRemoteWatchlist()` returns no urls when `window.nostr?.nip44` is unavailable (older extensions) or the relays time out; both are `failed: true` (a missing `nip44` since 2026-12-25; before, it passed as an empty list, so a later publish could replace the saved one). If Dexie was cleared on logout and the relay returns empty, the watchlist is permanently lost.

**Implementation:**
- Dexie `meta` table (version 2): stores `{ key: 'watchlistOwner', value: pubkeyHex }` after every successful sync
- `useWatchlistSync` Phase 1: reads `watchlistOwner` before fetching remote
  - Same pubkey → Dexie preserved as fallback if remote returns `[]`
  - Different pubkey → Dexie cleared (different user on same device), then load from remote
  - A star set or removed while Phase 1 still runs (up to seconds with a slow signer or relay) is recorded in
    `src/stores/watchlistEdits.ts`, per account, and applied on top of the loaded list; the merged list is then published
    once. Until 2026-12-22 the sync dropped it.
- **Our list never replaces one we have not read (2026-12-22, owner):** relays keep only the newest event, so a publish
  after a failed fetch wiped the saved list. `SimplePool.querySync()` resolves `[]` for a refused connection, so
  `fetchRemoteWatchlist` reads the close reason (`queryRelay`) and believes "no list" only when more than half of the
  relays answered; refused ones are then ignored, a silent one is still `failed`. After a failed Phase 1 nothing is
  published until the user changes a star; `publishCurrent` then asks again (`retry`: silent relays tolerated too):
  1. list found → union with the local one minus mints unstarred meanwhile, published once;
  2. list exists, decryption failed (`unreadable`) → nothing published, `WATCHLIST_UNREADABLE_NOTICE` once per login;
  3. most relays answered, no list → the local one is published (new users);
  4. too few answered → nothing, the next change asks again.
  Unpublished changes are kept in Dexie `meta` (`watchlistEdits`, with the account), so a later successful sync applies
  them instead of dropping them. Tests: `watchlistSync.test.ts`, `useWatchlistSync.test.ts`, `watchlist-load-more.spec.ts`.
- `handleLogout` in `AppShell.tsx` calls `resetInMemory()` (in-memory Zustand reset only); so does a remote-signer restore whose `connect()` fails (`restoreBunkerSession()` in `client.ts`, since 2026-12-25)
- `publishWatchlist` publishes only an event signed by the logged-in account: an extension switched to another account would replace that account's list

## Watchlist notification toggles

- **Control:** one switch per card (`WatchAlerts` in `NotifyStrip.tsx`, see "Watchlist layout") for goes down + goes up,
  and three pills, all behind the bell (there is no "More alerts" row since 2026-12-22). Field names keep the old words: `notifyOnUp`, the `up` flag, the API and the stored
  state.
- **A pill is "on" only when the SERVER confirmed it.** `WatchlistEntry.notifyConfirmedAt` (Dexie, non-indexed, no version bump) is set after every successful subscribe/unsubscribe; `confirmedNotify(entry)` (`utils/notifyState.ts`) returns `{down, up}` = the flags only when `notifyConfirmedAt` exists, else both off. The UI and `refreshAllSubscriptions` both read the flags through it. There is no server read route (only `POST subscribe|unsubscribe`), so this stored confirmation is the only truth the client has.
- **Defaults:** a newly watched mint (`addMint`, and `useWatchlistSync` for urls not yet in Dexie) starts with BOTH flags false and no confirmation — starring never creates a server subscription. `useWatchlistSync` preserves `notifyConfirmedAt` of existing rows.
- **Legacy rows** (flags on, no confirmation — the old on/on default, many with a server row created by the login sync) show as OFF, are NOT refreshed at login any more, and their server rows lapse within 30 days of the last refresh. The first toggle on is the idempotent upsert (body = exactly what the UI shows), toggle off is the DELETE.
- **Press flow** (`setNotifyFlag` in `notificationSubscription.ts`): pill disabled + spinner (`aria-busy`) while pending, BOTH pills of the card disabled (one request per mint at a time); target computed from the confirmed state when the request runs; local flags + `notifyConfirmedAt` written only after the server said ok; both flags off → `/unsubscribe`, else `/subscribe`. A per-mint FIFO (`runExclusive`) serialises toggle / login refresh / (later) removal, and a synchronous `busy` ref drops double clicks. `refreshAllSubscriptions` joins a running refresh (React StrictMode re-runs the sync effect in dev).
- **Failures are visible.** `postWithNip98` never throws and logs nothing (no mint URL, no error); it returns `{ok:false, reason}`: `signer-unavailable` / `signer-declined` / `signer-timeout` (60s) / `unreachable` (network or 15s) / `rate-limited` (429) / `limit` (409) / `rejected` (anything else). `.notify-strip-msg` (`role="status"`, always in the DOM, `:empty` hidden) shows "Signer declined the request." / "Couldn't reach the server. Try again." / "Too many requests. Try again later." / "Couldn't turn on|off notifications. Try again." until the next successful toggle; the pill returns to its previous state.
- **More alerts:** switches in the same look as "Goes down or comes back" since 2026-12-24 (owner; `row()` in `NotifyStrip.tsx`, the pills described below are gone). Named "Failed deposits or withdrawals", "Outdated software" and "Deposits or withdrawals stop" since 2026-12-16 (owner-approved review WL1; they were "Mint/melt issues", "Version outdated", "Lost NUT04/05"; flag names unchanged). Since 2026-12-16 they look like the Filters checkboxes (32 px row, 8 px corner, a 14 px box that turns copper with a tick when on; they were round 26 px pills with a grey box). The collapsed "More alerts" row under NOTIFY holds three more pills — "Mint/melt issues", "Version outdated", "Lost NUT04/05" — built by the same `pill()`/`press()` as Goes down/up in `NotifyStrip.tsx` (same `.notify-pill` size, spinner/check slot, 6px gap, on only after the server confirmed). Flags: Dexie `notifyOnMintMeltIssues` / `notifyOnVersionOutdated` / `notifyOnNutLoss` (optional, read via `confirmedMoreNotify`, count only while `notifyConfirmedAt` is set). `setNotifyFlag` always sends all five flags; the server unsubscribes only when all five are off, and the login refresh and `removeWatchedMint` treat any of the five as "subscribed". The server sends the DMs (see backend-api-and-data.md "More alerts" DMs). **Real limits (2026-10-12):** Goes down / Goes up at most one per mint and direction per hour; Mint/melt issues at most one per mint per 12 h; Version outdated and Lost NUT04/05 at most one per mint per 24 h, and only after the condition has been clear for 12 consecutive probes (about an hour); at most 40 DMs per day per subscriber across everything, then one summary DM and the rest dropped. A DM is a fixed text + the mint's host name + a mintradar.org link, never text from the mint. The pills carry no tooltip that states a frequency (only `aria-label`s), so nothing there needed changing; the frequency is stated in the explainer below and (for deletion) the About item; the README only says that alerts are rate-limited and gives no numbers. From 2026-10-14 an open row showed `.notify-more-note` (what triggers each alert, at most one message per 12 h for mint/melt and 24 h for the others), built by `moreAlertsNote()` in `src/utils/tooltipTexts.ts`; since 2026-12-11 the same text is behind an ⓘ after the last pill (owner: the visible line made the open card too tall). Maintenance announcements have no pill of their own: like key, fee and certificate changes they go to anyone with any alert on (the explainer above the grid says so).
- **Copy rule:** notifications are opt-in, so no string may promise automatic ones. Reworded: both watch-login modals (`MintCard`, `MintDetail`: "…You can then turn on an optional Nostr DM for this mint when it goes offline or comes back online."), the login gate + hint, the empty state, the explainer, the Watchlist meta description ("…optionally get a Nostr DM when one goes offline or comes back online.") and Learn Module 5. The root README (since 2026-10-20 the only README) says DMs "can arrive even with the browser tab closed … delivery is not guaranteed". `index.html` descriptions never promised notifications. `e2e/notification-copy.spec.ts` scans the Watchlist page, gate, empty state, both modals and the meta description for "you'll get / you will get … notif|message|alert", "get notified", "notifies you" and "the moment", and requires "optional" wording in the gate and modals.
- **Notifications are sent ONLY by the server.** The browser never publishes a DM on its own: the old in-browser hook `useWatchlistNotifications` (called from `Dashboard.tsx`) was removed. It published a NIP-17 DM to the user's own identity (a) when a watched mint's Reliability Score moved 10+ points between two fetches — even with every pill off, which contradicted "optional, off by default" and caused 2–3 unrequested signer approval prompts — and (b) on down/up transitions when a pill was on, duplicating the server's DM (the server has the per-direction hourly cooldown, the browser path had none). Now the only signer use for notifications is the NIP-98 signature of a pill press / the login-time `refreshAllSubscriptions`; there is no score-change message at all. `NOTIFICATION_RELAYS` (fallback relays sent to the server when the user has no NIP-65 read relays) now lives in `notificationSubscription.ts`; the backend keeps its own copy.
- Tests: `e2e/watchlist-notify-toggles.spec.ts`, `src/__tests__/notificationSubscription.test.ts`, `notifyState.test.ts`, `useWatchlistSync.test.ts`; `watchlist-card-action-row.spec.ts` now sweeps the strip's pills.
- **Explainer:** the current text is in "Watchlist layout" (`watchlistNotifyExplainer`); it is pinned by
  `src/__tests__/displayedNumbers.test.ts`, `e2e/notification-copy.spec.ts` and `e2e/watchlist-notify-toggles.spec.ts`. The
  server's 60-minute cooldown is per direction (`last_notified_down_at` / `last_notified_up_at`). A DM can only arrive
  when the subscription exists, the server has `NOTIFICATION_SERVICE_NSEC` and the user's Nostr app reads NIP-17 from one
  of the target relays (stored NIP-65 read relays ∪ the server's default list, no kind:10050 lookup), so no text
  promises delivery.

### One-time notice for notifications that were switched off

- `useLegacyNotifyNotice(pubkey)` (`hooks/useLegacyNotifyNotice.ts`, used by `Watchlist.tsx`) shows `.queued-banner.queued-banner-info.wl-legacy-notice` (`role="status"`, × dismiss, above the explainer and the cards; the `.wl-legacy-notice` override makes the shared banner fill the page column): "Notifications are now confirmed with the server before they show as on. The ones you had turned on before are shown as off. Turn them on again for the mints you want."
- **Who:** `hasLegacyUnconfirmedFlag(entries)` (`utils/notifyState.ts`) = some watched mint has a local flag ON without `notifyConfirmedAt`. Nothing creates such a row any more (`addMint` and `useWatchlistSync` default to off; `setNotifyFlag` writes the flags and `notifyConfirmedAt` in one `update`), so it is only the pre-change population. It is a live Dexie query, so the notice **disappears by itself** once every such mint is re-enabled (confirmed) or removed; it never shows for a new watchlist or for someone who never had a flag on.
- **Dismissal** is stored per account in Dexie `meta` under `legacyNotifyNoticeDismissed:<pubkey>` (same store as `watchlistOwner` and the flags; survives reload and logout; another account's dismissal does not count). Purely local: no request, no signer prompt, no logging.
- Tests: `e2e/watchlist-legacy-notify-notice.spec.ts`, `src/__tests__/notifyState.test.ts`.

### Removing a watched mint cancels its notifications

- Both star handlers (`MintCard`, `MintDetail`) call `removeWatchedMint(url, displayName)` (`core/nostr/removeWatchedMint.ts`) instead of the store's `removeMint`. It reads the Dexie entry, **removes the mint locally first** (never waits for the request), and then — only if a local flag is on (confirmed OR an unconfirmed legacy flag, whose server row the old login sync may have created) or a toggle request for that mint is still running — sends ONE `cancelSubscription(url)` (`/unsubscribe`, one NIP-98 signature from the user's own click, queued behind any running request for the mint via `runExclusive`). Both flags off/unconfirmed-false → no request, no signer prompt. Re-adding a mint starts with both pills off (fresh Dexie row, no `notifyConfirmedAt`).
- **Failure** (network, 429, 5xx, signer declined/unavailable): the mint stays removed and `useWatchlistStore.pushNotice()` queues "Couldn't turn off notifications for <name>. They stop within 30 days." — rendered by `AppShell` as `.queued-banner.queued-banner-info.watchlist-notice` (`role="status"`, × dismiss, max 3 kept; the same banner pattern as the stale-nsec notice, so it shows on whichever page the removal happened). Nothing is logged.
- Not covered (user-initiated removals only): a mint that disappears because the synced watchlist event changed on another device, or a logout, does not unsubscribe — those server rows lapse via the 30-day prune.
- Tests: `e2e/watchlist-remove-cancels-notifications.spec.ts` (shared setup in `e2e/fixtures/watchlistNotify.ts`).

### "Recommended by follows" below the list

- **No side column any more.** `.wl-body-two-col` / `.wl-side-col` (380px sticky column, ≤900px stacked) are gone; `.wl-body` is one centred `--dash-chrome-max` column, so `.wl-grid` has the full page width like the Dashboard grid (4 cards per row at 1440 instead of 2).
- **`FollowRecommendations` renders below the grid** (inside `.wl-main-col`, after the pagination sentinel — same position in every state, so the card grid never changes with this data). **Loading → nothing** (the old 3-row skeleton is deleted, no flash of the empty line). **Query error (`isError`) → nothing.** **No recommendations → nothing** (2026-12-28, owner; it was a slim line "None from your follows yet"). **With recommendations** → the same panel with heading + subheader, rows in `.wl-recs-list`, now a `repeat(auto-fill, minmax(260px, 300px))` grid (1 column ≤600px) like `.wl-grid`.
- **Data flow untouched** (`useFollowRecommendations`: kind:3 → kind:38000 on `FOLLOW_RELAYS`, 8s/12s timeouts, 5-min staleTime, UI keeps online + not-yet-watched, max 3). Gotcha: `fetchFollowRecs` swallows relay errors/timeouts into an empty result, so a relay failure looks like no recommendations: nothing shows.
- Tests: `e2e/watchlist-recommendations.spec.ts` (empty / with recs / loading / error, identical card layout in both states at 1440/768/390, no overflow at 320–1920; `SHOTS=<dir>` writes screenshots). The error case reroutes the dev-served `useFollowRecommendations.ts` module so `fetchFollowRecs` throws.

### Mints with a problem first (2026-12-28, owner-approved mockup)

- `.wl-group` sections, each with its own `.wl-grid`: "Needs a look N" (red dot), then "Running fine N" (green dot), alphabetical by hostname inside each. With no problem mint there is one grid and no heading.
- Rule: `needsALook()` (`utils/watchlistGroups.ts`): not online (unknown mints too, their card reads "Offline"), deposits or withdrawals switched off, or a Low score (a failed-swaps cap is always Low). A few failed swaps on a Moderate mint are not a problem.
- The page size (20) runs over both groups; `listKey` is the set of mints, not their order, so a status change does not fold the list back.
- The line above has no latency note any more. Tests: `watchlist-summary.spec.ts`, `watchlistGroups.test.ts`.

### Summary line with status counts

- **One muted paragraph** `.wl-summary` (`data-testid="wl-summary"`, `Watchlist.tsx`) sits directly ABOVE the notifications explainer, inside the same column (after the legacy notice, before `.wl-notify-explainer` and the grid; the explainer and the cards keep their order). Plain text: no icon, no tooltip, no link, no `aria-live`, no colours that judge (`--text3`, like the explainer). Font 11.5 px like the explainer, 12 px at 767 px and below (end of `Watchlist.css`). It adds its own height only: the cards keep their sizes and their place relative to each other (e2e measures it at 1440 and 390 px).
- **Text:** "<n> mints watched" (`pluralize`, "1 mint watched") then " · " and one segment for each status that has at least one mint, in this order: "<n> online", "<n> degraded", "<n> offline", "<n> archived" (the words are `mintStatusLabel()` lowercased, not hand-written), and last "<n> not tracked" when some watched URL is not in the known list. Example: "5 mints watched · 4 online · 1 offline".
- **Count rule** (`utils/watchlistSummary.ts`, `watchlistSummary()` / `watchlistSummaryText()`): every watched URL is one card, so `total` = number of watched URLs (ALL of them, not only the 20 cards shown before scrolling; "Showing X of Y" is separate and unchanged). Each URL found in the known list (same exact-URL lookup as the cards) counts under `mintStatus()` (the one status rule: archived, then degraded, then online / offline). A URL that is not in the known list (its card is built from a fallback object without probe data) counts in `total` and `untracked` and in none of the four status counts, so online + degraded + offline + archived + untracked = total, always. (Such a card shows the status word of the fallback, "Offline"; the line says "not tracked" because nothing is known about it.)
- **When it is shown:** only with the normal grid: known list loaded, sync done, watchlist not empty. Not while the skeleton is up (`knownLoading` or `syncStatus === 'pending'`), not while `LoadError` replaces the grid, not for an empty watchlist (the explainer is hidden in the same cases). It is rendered in the same commit as the grid, so nothing moves when it appears. No request, no new data: the watched URLs and the known list the page already has.
- Tests: `src/__tests__/watchlistSummary.test.ts`, `e2e/watchlist-summary.spec.ts`.

### "Showing X of Y" only when cut short

- The footer line (`.wl-showing`, `Watchlist.tsx`) renders only when `showWatchlistCount(shown, total)` (`utils/watchlistCount.ts`) is true: `total > 0 && shown < total`. Complete list → no element at all (no empty block, no spacing). The Watchlist has no filter/search, so this only happens past one 20-card page that has not been scrolled to the end yet. The Dashboard's `.grid-showing-note` is a separate element and unchanged. Tests: `src/__tests__/watchlistCount.test.ts`, `e2e/watchlist-showing-count.spec.ts`.
- **Pagination observer fix (2026-10-03):** the `IntersectionObserver` effect in `Watchlist.tsx` used to depend only on `listKey`. The sentinel `<div>` exists only after the skeleton is gone (`knownLoading || syncStatus === 'pending'`), so a list that arrived from Dexie (or the relay) while the skeleton was still up found no sentinel, and the effect never re-ran once the grid appeared — a watchlist of more than 20 mints stayed at "Showing 20 of N" forever. The deps are now `[listKey, knownLoading, syncStatus, visibleCount]` — `visibleCount` re-creates the observer after every page, because an IntersectionObserver reports only CHANGES and a sentinel that stays in view after a page was appended (browser scroll anchoring) never fired again (seen as an intermittent "Showing 40 of 60" stall). Page size and layout unchanged. Test: `e2e/watchlist-load-more.spec.ts` (60 mints: list from IndexedDB during the sync skeleton, list ready before the known-mints skeleton ends, list from the relay; all 60 cards after scrolling, `.wl-showing` gone). **2026-12-22:** the callback looks at every delivered entry, not only `entries[0]`: a busy page delivers "out of view" and "in view" in one call, and the ignored second one left the list at "Showing 40 of 60" until the visitor scrolled up and down. The name bar of the comparison reads the last entry for the same reason.

# Stats

## Stats board grid

**Superseded on 2026-12-16 by the five bands of ST1** ("Stats in five bands" below: `now nhi` / `top mov` / `trend` / `sw nut` / `run`; The network right now shows its five figures 5 in a row from 1280 px, 3 + 2 at 1024-1279 px, 2 + 2 + 1 below; Network health puts its number above the factors below 1024 px). The table below is the earlier layout.

`.stats-board-grid` (Stats.css) is one CSS grid with named areas; only layout changed, no text, data or component behaviour.

| Breakpoint | Areas |
|---|---|
| desktop, 1280 px and up | `nhi nhi now now` / `top nut nut geo` / `mov trend trend trend` on four tracks 353 : 107 : 246 : 294 (row 1 about 46/54, row 2 about 3 : 3 : 2.5, row 3 about 35/65) |
| tablet, 768 to 1279 px | two equal columns: `nhi now` / `top nut` / `geo mov` / `trend trend` |
| mobile, below 768 px | one column: nhi, now, top, nut, geo, mov, trend |

Areas: `nhi` Network health index, `now` The network right now, `top` `.stats-stack` (Top by Reliability Score above Software in use), `nut` NUT coverage, `geo` Geographic distribution, `mov` Reliability Score movers, `trend` Reliability Score trend.
The NHI breakdown dialog still keys off the JS `isMobile` (768 px and below), not off the grid.

- **DOM order rule:** the markup order is the reading order at every breakpoint (nhi, now, top, nut, geo, mov, trend). No CSS `order`, no placement that puts a card visually before an earlier one, so keyboard Tab order follows the visual order. Change the markup when the order changes.
- **Gap:** one token, `--stats-board-gap` (16 px, 10 px at 768 px and below), for rows, columns and the stack.
- **Equal height:** `align-items: stretch`; content stays at the top of each card.
- **Reserved heights** (typical loaded height, so the page does not jump when data lands; cards may still grow): geo 300 px, movers 280 px, trend 240 px (260 / 240 / 220 px at 768 px and below). The Network health index, the left stack, the page header and the loading screen reserve theirs too: see "Layout shift rule" below.
- **Desktop geo list:** the narrow third column shows cities and the CDN bucket as one list (the inline two-column row template is reset at 1280 px and up).
- **Layout fixes (2026-10-15, 1280 px and up unless noted):**
  - **Geography list row pitch:** 26 px (24 px minimum row + 2 px row gap), one column; text and flags unchanged, same click behaviour. A 21-row list at the old 36 px pitch made the geography card 845 px tall and stretched row 2 (NUT coverage and Software in use had 170 to 250 px empty). Do not cap, group or scroll the list. Tablet keeps its two columns.
  - **Left stack:** `.stats-stack` cards grow by their natural size (`flex: 1 1 auto`), so the Software card does not get half of a large surplus.
  - **Movers:** Risers and Fallers sit side by side (grid on the aria-busy wrapper; DOM order stays label, rows, label, rows), so row 3 is low (about 300 px).
  - **Trend chart fills the card:** the chart wrapper is a flex child (`flex: 1 1 0`, `min-height: 120px`, `position: relative`; its inline `height: 120px` is overridden with `!important`) and the recharts container is `position: absolute; inset: 0`. The chart must NOT drive the row height: with a normal in-flow `height: 100%` chart the card and the chart would size each other (resize loop or a taller row). The row height comes from the movers card. Tablet and mobile keep the 120 px chart.
  - **One accepted exception to the DOM order rule (below 768 px only):** The network right now is shown first and Network health index second (the two names are swapped in the mobile `grid-template-areas`; `order` would not work on cards placed by area). The DOM order is unchanged, so on phones with a hardware keyboard Tab visits Network health index before The network right now.
- **Row 1 look (1280 px and up, 2026-10-15):** The network right now has centred tiles with the dividers and the outdated-software bar as a boxed amber row. The Network health index factors sit next to the ring with 6 px bars and even spacing, and the legend (Healthy, Moderate, At Risk) stays above them on one row (12 px, 8 px gap; it wraps only if the column is too narrow). A one-line "label | bar | value" row was tried and dropped: the label carries weight and tooltip, the value carries percentage and points, so no usable bar is left at this width. Tablet and mobile are unchanged. **Outdated row box (2026-10-16):** the outdated-software row has the same amber box (border, tint, 10 px radius, 12px 16px padding) at every width, declared once in the base `.stats-now-behind > div` rule; only the tile centring stays 1280 px and up. At 320 px the label wraps and the percentage stays on the first line. Test: `e2e/stats-widgets.spec.ts` ("keeps the same box on phones").
- **New card:** add it to the markup after the trend card with the class `stats-extra-panel`; it fills a full-width row after the named rows. To put it in a named row instead, add an area name to all three `grid-template-areas` blocks (desktop, tablet, mobile) and keep the DOM position equal to the reading position.

**Add a mint dialog (since 2026-12-10, analysis P3 refactor; one field instead of Single | Bulk since 2026-12-22):** `src/pages/dashboard/SubmitMintModal.tsx` holds the
dialog with ALL its state (input, key lookup, probe preview, bulk progress) and its effects. Dashboard keeps
`showSubmit`, the Add button's focus fallback, the `openAddMint` route state and the persistent queued banner (`QueuedBanner`,
set through `onQueued`, also when a submit finishes after the dialog closed). The dialog is mounted only while open, so each
open starts empty (as `openSubmit` used to reset every field). `getHostname` lives in `src/pages/dashboard/hostname.ts`.

## Stats page look

Approved mockup `~/Claude/refs/mintradar-redesign-1118/stats.html` (phone: `mobile-png/07-stats.png`); styles in the
"phase 5" block at the end of `Stats.css` (legacy Network health index rules pruned).
- **Network health** (`.stats-nhi-panel`): the condensed number (`.nhi-readout`, band colour) and its word (Healthy /
  Moderate / At risk) beside the five factor rows, AT EVERY WIDTH: "<label> <weight>% ⓘ … <points> of <weight>" with a
  thin bar (`.nhi-row`). The ring, the phone-only "Show details" button and its breakdown dialog are gone (the formula
  text `nhiFormulaText()` is no longer shown; the factor ⓘ say what each part counts, test mints included). The bands
  are one line of dots under it: "High from 80 · Moderate 40 to 79 · Low below 40" (since the 2026-12-16 UI/UX review,
  S14 option A, owner: the same bands and words as a mint's score, built from `SCORE_BAND_HIGH` / `SCORE_BAND_MODERATE`;
  display only, the index itself is unchanged; it was "Healthy from 70 · Moderate 40 to 69 · At risk below 40"). The title has no ⓘ
  (`tooltips-removed-captions.spec.ts`).
- **The network right now:** left-aligned readout numbers with the unit beside them, labels and notes in the text face; the
  boxed ochre "Tracked mints running outdated software" row is kept as it was (owner, 2026-11-18).
- **Rankings, NUT coverage, Software, Where the servers are:** readout numbers in Top by …; NUT rows are tag | name over a
  thin share bar | "<n> of <online>" (it was a coloured "n/online"); Software and Geography rows carry a share bar (against
  the largest row); Geography is ONE column at every width (two columns with bars broke the city names on phones).
- **Movers:** "Up" / "Down" (were Risers / Fallers), the delta is coloured text, no chip; the methodology note in the text
  face. Trend: the summary under the chart in the text face; the copper version markers were already there.
- Toggles (Uptime / Reliability, 7d / 30d, 30d / 90d) in the text face.
- The layout-shift reservations were re-measured for this (see "Reserved heights and how to re-measure"); the spec's
  `LOADED`, `NOTE_HEIGHTS` and the n1 note case date (21 Nov, its text is the measured one) follow.

- **Type scale (2026-12-10, analysis P3):** `Stats.css` uses only the six scale tokens (`--fs-xs` 12, `--fs-sm` 14,
  `--fs-md` 16, `--fs-lg` 20, `--fs-xl` 28, `--fs-readout` 44) plus the Network health number (72 px, 64 px on phones).
  It had 13 sizes on the desktop. Mapping: 12.5→12; 13, 13.5, 14.5→14 (`--fs-label` 13 is not used on Stats); 15→16;
  17, 19→20; 26, 30→28; 40→44. The 44 px figures of The network right now left their tile by 2.6 px at 1024-1044 px, so
  the tiles have 14 px sides at 1024-1279 px (18 px before). New Stats CSS picks one of these tokens; the reservations
  were re-measured (`Stats.css` comment, the spec's `LOADED`).

**Review 2026-12-19 (owner, supersedes parts of the mockup alignment below and of ST3):** the explanation lines under
the panel titles are ⓘ now: "average uptime" (`avgUptimeLeftOutText`, the tile note says "last 24 h"), Network health
(`nhiSubtitle()` + `NHI_REFRESH_TEXT` after the title; the band legend `.nhi-legend` is a line of dots under the factors: X8 moved it behind the band word on 2026-12-19, the owner put it back 2026-12-20),
Most reliable (the ranking per tab), Score movers ("Test mints are not included."), Lightning node hosting ("Network of
the public Lightning node behind each mint."; the line keeps "N of M on X"), and the sources ⓘ of Where the mints run
gained "When a provider or node goes down, all its mints do." (shortened to stay within 220 characters; the foot keeps only the
Lightning check). Small data text is 13 px (`--fs-label`, the movers' "before → now" keeps its 18 px line so the
reserved card does not grow when /api/mints/known lands), the fifth figure of The network right now takes a whole row up
to 1023 px, and on phones the Network health number stands beside its band word. Reservations re-measured 2026-12-20
(`Stats.css` comment, the spec's `LOADED`). Overview of the review: `docs/claude/design-palette-and-chrome.md`.

**Mockup alignment:**
`stats.html`: "Five factors, weighted." with "Updated every 5 minutes." beside it from 768 px (`NHI_REFRESH_TEXT`, hidden
on phones so the index panel keeps its measured height); "Average Reliability Score"; "The network right now" says
"Mints offline for more than 24 h are left out of uptime." (`avgUptimeLeftOutText`) and the uptime tile "last 24 h";
"Most reliable" with "Top five by Reliability Score." / "Top five by 7-day uptime." and the switch "Uptime | Score";
"Mints by implementation. Open one to see its versions." with the names as copper links (no chevron); "How many of the
N online mints support each feature." with the NUT numbers as outlined code tags; "Where the servers are"; "Score
movers"; "Network over time" ("Copper lines mark methodology versions."). All switches are the shared segmented
control. The geography list is NOT collapsed into "And N more cities with one mint each" (the mockup's line): the
"View others" dialog lists only the cities past the top ten, so the hidden single-mint cities would be lost. Phone board
heights re-measured in `stats-layout-shift.spec.ts` (390: 3514, 320: 3687).

## Stats review fixes

Approved mockup for the second part: `~/Claude/refs/mintradar-stats-mockup-1128`.

- **S-A:** the Network health factors read "29/30 pts" (was "29 of 30", which read as a count of mints beside
  "47 mints online"). `e2e/stats-nhi-gauge.spec.ts` still reads the number from the first text node.
- **G-D:** each Most reliable row (both tabs) carries the mint's 30 daily bars (`.stats-top5-bars`, 76 x 14 px, 56 px
  wide at 360 px and below, no rise animation) between the name and the value; the row height does not change.
- Sort menu (A3): the trigger has no `aria-label`; its name is the visible "Sort: <current>" (the listbox keeps
  `aria-label="Sort by"`).
- Compare picker (G-C): "Compare (N)" is a copper outline like every other action (it was the only green one).

- **S1 trend axis:** `trendScoreDomain()` (`utils/trendTicks.ts`): from the lowest value minus 5 to the highest plus 5,
  rounded to 5, inside 0 to 100, ticks every 5 (10 over a 40-point span). On 0 to 100 the 30-day average (80 to 85) was a
  flat line. The summary row adds "Axis from N" (`data-testid="trend-axis-from"`) when the axis does not start at 0;
  "30d high" / "30d low" in sentence case.
- **S2 movers:** no host line (it cut the names off); the name may wrap, the mint's status is a dot after it (green
  online, red otherwise; the word only for screen readers, owner: "len bodkou"), and "before → now" under it
  (`data-testid="movers-from-to"`, before = the current score from the mint list minus the delta, so no API change).
- **S3/S4 geography:** no sentence over the list (the "48 online mints: 32 in 19 cities, …" line and `geoSummaryText()`
  were removed on the owner's request the same day); the CDN / anycast row stays in the list (owner) and now has
  its bar (same scale as the cities). Phones show the first `GEO_PHONE_ROWS` (8) cities and "Show all 19 cities"
  (`.stats-geo-all`) opens the rest in the card. Spare height of the card goes under the list.
- **S5 NUT coverage:** order unchanged (NUT-04 first, owner); the tag, name and "46 of 48" in the mockup's type (12 px
  mono tag, 14 px name, 15 px number; 16 px since the 2026-12-10 type scale).
- **S6:** checked: the labels were already the text face (MintRadar Sans, tabular figures); mono is used only for the NUT
  tags, the Most reliable ranks and the initials avatars. Nothing changed there.
- **S7:** `.nut-modal-list` grows to `calc(80vh - 150px)` (was 280 px), so all 8 Nutshell versions show without inner
  scrolling.
- **Layout-shift reservations re-measured** (fresh loads at the band edges, reservations off): 1440 board 1445 / stack
  743.7; 1024 board 2212.4 with `boardMin` 2244.4; 768 board 1797.8 / stack 641; 390 board 3336.5 / stack 615; 320 board
  3526.3 / stack 650. Stack on phones: 650 up to 373 px, 632.5 at 374 to 381, 615 from 382. `Stats.css` and the
  `LOADED` table of `e2e/stats-layout-shift.spec.ts` follow. Re-measured again after the geography sentence went
  (same day): 1024 board 2178.8 (`boardMin` 2178.8, the note adds nothing there), 390 board 3270.8, 320 board 3441.8;
  board reservations 2128 px (769 to 1279: 2178.8 minus the 50 px note, which adds nothing to the board at 1024) and 3211 px (up to 767, the band's smallest at 767).

## Stats click-throughs and dialogs

Owner approved every point of `~/Claude/refs/mintradar-stats-review-1201`. Supersedes the modal head / footer descriptions in "Stats modals: footers and the CDN row" and "NUT coverage modal" above.
- **B1:** a mint name and its status dot (`components/stats/MintNameWithDot.tsx`): the last word and the dot sit in one
  `.stats-name-tail` (`white-space: nowrap`, only for a last word of up to 16 characters), so the dot never lands alone on
  its own line (Score movers, 30d). Used by the movers rows and by every dialog row.
- **B3:** every row that opens a mint is a real link (`<Link>` to `/mint/<encoded url>`): Most reliable, Score movers
  (`ReliabilityMoversPanel`, `onMintClick` is now an optional callback) and the rows of all Stats dialogs
  (`components/stats/StatsMintRow.tsx`). Keyboard reachable, Ctrl / middle click opens a tab (the dialog then stays
  open; a plain click leaves the page and the dialog goes with it). Version rows and the Other locations rows are buttons.
- **B4 / N1 (The network right now):** the average uptime is one decimal rounded DOWN (`averageUptime24h()`,
  `utils/networkUptime24h.ts`; Math.round of whole percentages showed 100 % while mints had failed checks). The fourth
  tile "14 NUTs tracked of the Cashu spec" (a constant) is now "N failed a check, last 24 h": the mints whose 24 h uptime
  is below 100 % (`mintsWithFailedCheck()`); the number is a button that opens them in a dialog ("Failed checks, last
  24 h", lowest uptime first, the row ends with the 24 h uptime). Under the tiles "Network, last 24 hours": the mean of the
  mints' `uptimeHourly24` per hour (`networkHourly24()`, one decimal down) in the home cards' `UptimeBars` (hour unit,
  readouts, 99.5 / 95 thresholds) with "N hours below 99.5%" (always rendered, a blank while the list loads; two lines up
  to 400 px so the height never depends on the text). One population for all three: not degraded and with a 24 h figure,
  test mints included (the old tile's). No API change.
  **Since 2026-12-15 (review F1)** the bar colour is NOT the average against 99.5 % any more (one mint down of 47 pulled
  the mean to ~97.9 % and turned 13 hours amber beside "Healthy"): `networkHourFailures()` lists the mints with a failed
  check per hour (hourly uptime below 100 %, aligned like `networkHourly24()`), `networkHourTone()` colours by their count
  (0–1 ok, 2–4 warn, 5+ down: `NETWORK_HOUR_OK_MAX_FAILING`, `NETWORK_HOUR_DOWN_MIN_FAILING`) through the new
  `UptimeBars` props `tones` + `summary`; the bar height still follows the average. The readout names up to three
  mints ("Failed checks: MintLND, Nuts and 2 more", `networkHourReadoutText()`), and the line above reads "1 mint failed
  in 13 h" / "All mints answered" (`networkHoursText()`, was "N hours below 99.5%"; kept as short as the old text so it
  still shares one line with the title in the 768 px column, `e2e/long-text-overflow.spec.ts`).
- **N2 (score chart):** `trendMarkers()` groups changes released within `MARKER_GROUP_DAYS` (7) of the first of a group
  into ONE line, labelled "v2–3" (or "v4, v6" when not consecutive), and leaves out `SCORE_UNCHANGED_VERSIONS` (v6, v19: only
  the recommendation gate changed). The label is a link to `/methodology#change-log` (aria-label "Methodology v2 to 3:
  change log"). The movers note is unchanged (it still lists single versions).
- **G1:** the geography card is "Where the mints are" with "Online mints per city, from the server's IP address. Not where
  the operator is." (owner: the numbers are mints).
- **M1:** one dialog row (`StatsMintRow`): the mint's picture, the name with its dot, the 30 daily bars, the value in the
  readout face (score colour rule `statsScoreColor()`).
- **M2 (Software dialog):** versions under one heading per release line (`groupVersionsByLine()`, `utils/versionLines.ts`):
  "0.22 · current line", "0.21 · one behind, full points", "0.20 · outdated" (the version rule: classifyVersion
  `minorsBehind`); a line newer than the newest stable one (a pre-release) has no word. No more `latest` / `outdated`
  chips. Each version is a button with a chevron; the bars share one column and the largest version's scale. Foot:
  "Outdated means two or more minor versions behind 0.22. Open a version to see its mints."
- **M3 (all Stats dialogs):** the count is plain text after the title (`.nut-modal-count`: "6 online mints", "48 of 49 online
  mints", "26 online mints, 8 versions"), "Show all N mints" is an outlined copper button (`.stats-showall`), one line of
  foot (`.nut-modal-foot1`: "Highest score first. Offline mints are not counted."). Up to 767 px the dialogs are bottom
  sheets (like Compare) with a grip; pulling the top 48 px down by more than 80 px closes them (`hooks/useSheetSwipe.ts`).
- **D1 (back to Stats):** links from Stats carry `FROM_STATS` router state and remember the scroll position
  (`utils/statsReturn.ts`, memory only). Mint Detail's back link is then "‹ Stats" (`MintBackLink`), which goes to
  `/stats` with `BACK_TO_STATS`: AppShell skips its scroll-to-top for that state and Stats restores the position once its
  board is drawn. Tabs keep the router state (`replaceState(history.state, …)`). Without the state: "‹ All mints" as before.
- **Layout shift:** re-measured (1 px sweep): row 1 is set by The network right now below 1224 px; reservations and the
  spec's `LOADED` follow (values in the `Stats.css` comment).
- Tests: `src/__tests__/statsReview1201.test.ts`, `methodologyMarkers.test.ts`, `ReliabilityMoversPanel.test.tsx`;
  e2e `stats-software-modal`, `stats-nut-coverage-modal`, `stats-card-modal-counts`, `stats-widgets`,
  `stats-methodology-marker`, `stats-layout-shift`, `badge-contrast`.

## Monthly report entry and month lines

Between the page head and the board: `MonthlyReportEntry` (card on desktop, one split row up to 640 px with Read and All reports, a link 14 days after the month closed), data from `/api/stats` `latestReport`, so it arrives with the panels. The score chart draws a dotted line and an "Oct report" label (class `stats-trend-month`) on the first day of each month with a report; the list comes from `/api/reports` (no retries; every e2e mock set answers it with an empty list). The panel description is unchanged on purpose: a longer sentence wrapped on phones and changed the measured board heights. The Stats layout-shift fixture has no `latestReport`, so its reservations are unchanged. Details: `docs/claude/monthly-reports.md`.

## Stats in five bands (2026-12-16, ST1–ST6, owner-approved review artifact WzgoLDRrDeVCpE7KU3zU9M)

- **ST1:** the board is five bands, each answering one question; DOM order = reading order at every width: The network right
  now | Network health (7 / 5 of 12 columns); Most reliable | Score movers (6 / 6); Network score over time (12); Software in
  use | NUT coverage (4 / 8); Where the mints run (12). Tablet (769–1279): two columns, the same bands. Phones: one column in
  the same order. The `.stats-stack` wrapper is gone (Most reliable and Software are grid items `top` / `sw`).
- **ST2:** Score movers get half the width (whole names); the methodology note is under the list (`footer` of
  `ReliabilityMoversPanel`; it was above it).
- **ST3:** the share of tracked mints on outdated software is the fifth figure of The network right now (`outdated-tile`,
  amber number + "See which mints ›", opens the online mints whose version the rule calls outdated). The amber box with
  the bar under the figures is gone.
- **ST4:** NUT coverage in two columns of seven from 769 px; on phones the six NUTs with the lowest coverage, then
  "Show all 14 NUTs".
- **ST5:** "Where the mints run" (`WhereMintsRunPanel`, `data-testid="stats-where-run"`) replaces "Where the mints are" and
  "Mints that can fail together": three columns (one below 1024 px) Cities | Hosting providers | Shared Lightning nodes.
  Column heads: "16 behind a CDN, city unknown ›" (opens the CDN list), "33% on one host" (amber from 25 %), "12 mints on 5
  nodes". Every row opens the same mint list dialog as a NUT row (`MintListModal`; a sheet on phones): a host "Cloudflare"
  with "AS13335 · US · 14 online mints" and "If Cloudflare goes down, these mints go down with it."; a node with its
  channels, capacity and the mempool.space link in the dialog note. No chips; names via `displayName` (duplicates get
  the host). Phones: 5 rows per column, then "Show all N cities / providers / nodes". The sources are in the title's ⓘ;
  one sentence under the columns. `ConcentrationPanel.tsx` was removed.
- **ST6:** the phone order follows the bands (movers and the chart are no longer at the end).

## Report 1216c on Stats (owner-approved 2026-12-16, ST1–ST3)

- **ST1:** Score movers show the top 4 each way (`RELIABILITY_MOVER_TOP_N` 4, was 3; 5 since 2026-12-17) so the panel matches "Most reliable"
  in height; the ±3 threshold stays; the monthly report keeps its own top 3.
- **ST2:** Software in use: description "Online mints by implementation. Open one for its versions."; each row = name,
  count, chevron, then a freshness bar (latest `--green-bright`, one version behind #2f6e5a, outdated `--amber`, not
  comparable #4a5853) and one sentence, e.g. "16 on the latest 0.22 · 2 one version behind · 7 outdated" (outdated in
  amber) or "2 on 0.0.1 · no public releases to compare" (`utils/softwareFreshness.ts`, buckets from the versionDist badges:
  the shared version rule, outdated = 2+ minor behind). No legend. The row still opens the version list.
- **ST3:** Where the mints run: under Shared Lightning nodes, **Lightning node hosting** (`data-testid="stats-run-ln-hosts"`):
  "Network of the public Lightning node behind each mint. **5** of 8 on Hetzner Online.", rows name · AS · country, bar,
  count (`concentration.lnHosts.top`, at most 6; the rest as "N more mints on M other networks"), and a grey row "Tor only,
  no network known" (`torOnly`: a public node without an AS). Counted by mints over the fresh-LN online non-test mints whose
  node is in the public graph (backend `concentration.ts`). The data is the same daily mempool.space answer as the node
  names (`as_number`, `as_organization`, `iso_code` → `ln_nodes.as_number/as_org/country`, `lnNodeInfo.ts`); no new request,
  no new host. The "Checked N of M…" line moved to the panel foot: "… Lightning nodes are checked once a day: 36 of 43 online
  mints so far." (`lnFootText`). Pinned by `e2e/report-1216c.spec.ts`.

## Mints that can fail together (2026-12-14, replaced by "Where the mints run" on 2026-12-16)

- Item 5b of the competitor comparison (owner-approved mockup `m5-concentration-*.png`). A panel under the board, same width (`.stats-conc`, `data-testid="stats-concentration"`, `src/components/stats/ConcentrationPanel.tsx`). Outside the board so its reserved heights (Layout shift rule) are unchanged.
- Three figures (share of the biggest hosting network, amber from 25 %; mints on a shared Lightning node; shared nodes), then two columns (one below 769 px): "Hosting providers" (named "Hosting of the mint API" until 2026-12-16; top 5 networks: name without company suffix `hostLabel`, `AS<n> · country`, meter relative to the first, count and percent; "N more mints on M other providers") and "Shared Lightning nodes" (short key `shortNodeKey` "03a1…9f2c", "N mints", "Reached through a liquidity provider" when the node is a route-hint hop, chips linking to Mint Detail with the mint icon). Empty states: "No Lightning node known yet: each mint is checked once a day." / "No two of the N checked mints share a Lightning node."
- Owner's feedback 2026-12-14: (1) every hosting row is a button (`data-testid="stats-conc-host"`, `aria-expanded`, chevron) that opens the chips of its mints (`topHosts[].mintList`, same `MintChip` as the shared nodes); an older API without `mintList` keeps the plain row. (2) "N more mints on M other providers" is a button (`stats-conc-more`) that adds the remaining networks (`otherHosts.hosts`) as rows, "Show fewer providers" closes them. Since 2026-12-16 (owner) the button exists only in one column (below 769 px): with two columns every provider is listed at once. (3) While the daily Lightning check has not reached every online mint, the column says "Checked N of M online mints so far. Each mint is checked once a day." (`lnProgressText`, `liveMints`; the empty text gets "so far"). Why the column was empty after the deploy: each mint has one UTC-hour slot a day, so the first day fills gradually. (4) Sub-headings `.stats-conc-sub` in sentence case (no uppercase / letter-spacing), like the panel titles.
- Source: `/api/stats` `concentration` (`backend/src/concentration.ts`, online non-test mints; hosting from `mints.net_asn/net_org/net_country`; node from `mints.ln_payee/ln_hint_nodes/ln_checked_at`, written by the daily quote check `quoteCheck.ts`, used for 7 days). Node name, active channels and capacity since 2026-12-14 (owner's ask) from `sharedNodes[].info` (backend `lnNodeInfo.ts`, mempool.space's public graph, looked up about once a day): the alias heads the node with the short key beside it, a meta line "28 channels · 2.98 BTC" (sats below 0.01 BTC, `nodeSizeText`) and a `mempool.space` link to the node page (`mempoolNodeUrl`, a well-formed key only, `target=_blank rel=noopener noreferrer`, a plain link the visitor follows: no browser request is made by the panel). A node mempool does not know says "Not in the public Lightning graph (private node)". Without `info` (not looked up yet, older API) only the key shows, as before.
- Hidden when the API has no `concentration`. The shared `MOCK_STATS` does NOT carry it (the layout specs run without the panel); `e2e/stats-concentration.spec.ts` adds it. Tests: `backend/src/__tests__/quoteCheck.test.ts` (computeConcentration), `integration/stats.test.ts`, `src/__tests__/concentration.test.ts`.

## Keysets v3 row (removed 2026-12-14)

- The row "Keysets v3 · N of M checked online mints" under the board was removed on the owner's ask (not useful to visitors). `/api/stats` still sends `keysetsV3` (the MCP `network_overview` tool uses it). `e2e/keysets-v3-ui.spec.ts` pins that the row stays gone.

## Layout shift rule

**Rule: any card whose data arrives later reserves its LOADED height** (a `min-height` in its CSS, taken from a measurement
of the loaded state at each breakpoint, never from an estimate), so nothing visible moves when the data lands. A
reservation is the smallest loaded height of its width band, so it never exceeds the loaded height by more than a few px
and never clips. A reserved block with nothing to fill it (known mints fail: no Network health index) leaves an empty area
of its reserved height. Spec: `e2e/stats-layout-shift.spec.ts` (every endpoint held in turn, plus "all at once" and "known
last": layout shift below 0.02 at 1440, 1024, 768, 390 and 320; the reservations against the loaded heights, table
`LOADED`). Fixture: `e2e/fixtures/statsLayout.ts` (50 online mints, 20 geography rows with a CDN row, 5 software
families, 3 risers and 3 fallers, a 30 day trend; `mockStatsEndpoints(page, held)` holds an endpoint until the request
reached the mock).

**The footer counts too.** When a short fallback ("Loading…") is replaced by a long page, the footer leaves the first
screen and counts as a shift. `App.tsx` therefore gives Stats, Tools, Mint Detail, About, Methodology and For wallets one
`viewportFallback` (`min-height: 100vh`); Mint Detail's root has `min-height: 100vh / 100dvh` in every state
(`card-and-mint-detail-ui.md` "Mint Detail minimum height"); `LearnModule.tsx`'s Suspense fallback of the module text has
`min-height: 100vh` (before: CLS 0.232 on `/learn/cashu-basics`, 0.111 on `/methodology`). What remains on Mint Detail is
the About and Get in touch panels, sized by the mint's own `/v1/info` text, not reserved. Spec:
`e2e/layout-shift-tools-mint.spec.ts` (budgets: `/tools` 0.05 at 390 px and 0.02 at 1440 px, Mint Detail load 0.1, a tab
change 0.02).

**Why each reservation exists** (measured before the change: Lighthouse 0.247 on the live phone page):
- Footer: while `/api/stats` is pending the page was a short "Loading…" screen with the footer in view.
- Page header: the loading, error and loaded states render the same `StatsPageHead`
  (`src/components/stats/StatsPageHead.tsx`, not lazy, no data: the single source of the title and the description), so
  the header never changes text or height. The `/stats` route fallback (`statsFallback` in `App.tsx`) is as tall as the
  viewport and paints `StatsPageHead` and a "Loading…" note with the box of `.stats-loading`; it has no `.stats-*`
  classes because `Stats.css` is in the lazy chunk. Pinned by `e2e/stats-header-first.spec.ts`.
- Network health index: its card is not rendered until `/api/mints/known` arrives.
- Most reliable (`.stats-reliable-panel`, was the left stack `.stats-stack` until 2026-12-16): shows "No data yet" while
  known mints load. On 768-1279 px it reserves its row with Score movers (the taller card there since top 5).
- Software in use (`.stats-sw-panel`): alone in its row on phones (`--stats-reserve-sw`).
- Score movers on phones: since ST6 they stand before the chart and NUT coverage, so the card reserves its loaded height
  (531 px, 548 px up to 330 px) plus the note.
- Waiting block: the full-width "Loading…" block becomes the centred board (`--dash-chrome-max`).

### Reserved heights and how to re-measure

All in `Stats.css`, as `--stats-reserve-*` custom properties on `.stats-page`, one value per width band (minimum of the
band); the current numbers are in the `Stats.css` comment and the spec's `LOADED` table, which fails by name and band when
the loaded page drifted.

| Block | Rule |
|---|---|
| Page header | none: every state renders the same `StatsPageHead` |
| Waiting block | `.stats-loading { min-height }` (becomes the board in place; also takes the board's max width and centring; keeps the footer below the fold) |
| Network health index | `.stats-board-grid::before { grid-area: nhi; min-height }` (an empty box: the card does not exist before its data does; the card later sits in the same area) |
| Most reliable | `.stats-reliable-panel { min-height: var(--stats-reserve-stack) }` (+ the note at 768-1279 px); the spec's `LOADED.stack` |
| Software in use | `.stats-sw-panel { min-height: var(--stats-reserve-sw) }`, phones only |
| Board | the whole board, per band (row 1 is set by The network right now below 1224 px) |

Re-measure after a change to a card, a font, the header text, the breakpoints or the methodology change list:
1. A scratch Playwright script OUTSIDE the repo (a folder with a `node_modules` symlink to the app's, a config whose
   `webServer` is `npm run dev` with `cwd` the app and `reuseExistingServer: true`), importing `mockStatsEndpoints` from
   `e2e/fixtures/statsLayout.ts`.
2. Layout shift: an init script with `new PerformanceObserver(...).observe({ type: 'layout-shift', buffered: true })`
   (skip `hadRecentInput`), keep `value` and `sources` (node, previous and current rect), `takeRecords()` before reading.
3. Per viewport (and for a width sweep 320 to 1600 in steps of 10, then 1 px steps around every change) and per held
   endpoint: hold the endpoint, wait until `gate.reached`, wait 1.5 s, release, wait for `networkQuiet` and `layoutReady`,
   read the shift total and its sources; for the loaded heights read `.page-head`, `.stats-nhi-panel`, `.stats-reliable-panel`
   and `.stats-board-grid`, for the waiting state `.stats-loading` with everything held.
4. Set each `--stats-reserve-*` value to the smallest loaded height of its band (a band ends where the loaded height
   changes), update `LOADED` in the spec, and run the spec. Rects of a layout-shift source are clipped to the viewport (a
   card that moves out of view reports `[0, 0, 0, 0]`), so read heights from `getBoundingClientRect`, not from the sources.
   Measure with the real date (a pinned future date makes the fixture's mints stale, so Top by Reliability Score shows
   "No data yet" and the stack is ~175 px short) and with the reservations switched off (`min-height: 0 !important` on
   the stack and the NHI box).

**Movers note reservation (removed 2026-12-17).** The movers no longer show a methodology note (owner), so there is no
`--stats-reserve-note`, no `has-movers-note` class and no `NOTE_HEIGHTS` / `NOTE_CASES` in the spec any more.

Mutation-checked (before ST1, on the stack): removing the stack's `min-height` fails the reserved-heights test at every width and the "stack and the
cards after it already stand where they will" test at 768 px and below; doubling it fails "loaded stack". (The shift
limit alone does not catch the stack; the height assertions do.)

### Recharts loads when the chart is drawn

`ReliabilityTrendChart.tsx` (card body, `ReliabilityTrendView`) no longer imports Recharts. The chart itself is `ReliabilityTrendPlot.tsx`, loaded with `React.lazy` inside a `Suspense` whose fallback is the loading note, in the fixed 120 px `.stats-trend-body`, so nothing moves when it lands. The Stats route chunk therefore does not pull `vendor-charts` (~99 kB gzip): `/stats` LCP 3344 -> 2592 ms (local 150 ms / 1.6 Mbit/s / CPU 4x, median of 3). The chart appears later than before (it is fetched once the trend data has arrived). The Stats-tab warm-up and `/` no longer download `vendor-charts`. Pinned by `src/__tests__/statsChartLazy.test.ts`. Mint Detail (`MintDetailHistoryChart`) and the Compare modal keep their own recharts imports.

### Stats idle warm-up starts after the mint list

`AppShell` warms the Stats page (lazy chunk + `/api/stats`; Recharts is no longer part of it since Task D3b) in an idle moment so a first click without a hover finds it loaded. It used to start at app start, in the same seconds in which `/` downloads the mint list and the icons. Now `scheduleStatsWarmup()` (`src/core/mint/prefetch.ts`) waits until the `['mints-known']` query (`KNOWN_MINTS_QUERY_KEY`) has settled (data or error), then one painted frame (the cards are in the DOM), then `requestIdleCallback`. It runs once per session. If nothing ever asks for the list (About, Methodology, ...) it starts after `STATS_WARMUP_FALLBACK_MS` (5 s); while the list is being fetched it waits however long that takes.

**`/stats` itself is not skipped and does not wait** (`waitForList = false`): the task text suggested skipping it there, but the warm-up on `/stats` fetches `/api/stats` in parallel with the lazy chunk, and skipping it made the Stats LCP ~200 ms later (3144 -> 3352 ms, local 150 ms / 1.6 Mbit/s / CPU 4x). The hover/focus/touch warm-up of the Stats tab is unchanged. Pinned by `src/__tests__/statsWarmup.test.ts` and `e2e/stats-prefetch-order.spec.ts` (nothing of Stats is requested while the list is held at the mock; chunk and data start after the first `.mint-card`; hover still warms at once; fallback on `/about`; `/stats` not delayed). Because the warm-up now happens later (after the list), a spec that asserts "nothing is requested" on a page that reads the list has to let it finish first: `payment-request.spec.ts` (decoding sends nothing) waits for the `/api/stats` request and `networkQuiet` before it starts watching. After Part 1 the lab order on `/` was already "card first" by accident of main-thread load; with a slower list API (+1.5 s) the old code started the chunk before the cards (2050 vs 2985 ms), the new code after them (2967 vs 2759 ms, and the cards arrive ~226 ms earlier).

## Methodology markers, modal populations, hints

- **Methodology marker on the Reliability Score trend.** `ReliabilityTrendChart` draws a thin dashed copper vertical line (`ReferenceLine`, class `stats-trend-marker`) with a `v<N>` label at each `METHODOLOGY_CHANGES` entry whose date lies inside the shown data (30d and 90d). Entry 0 (the initial formula, v1) is not a change and is never marked. The line sits on the first data date on or after the change date. Logic in `src/utils/methodologyMarkers.ts` (`trendMarkers`, `placeMarkerLabels`: a label goes right of its line, or left of it when a line follows closely (so the labels read in the order of their lines) or the plot edge or another label is in the way, and drops one 12 px row when both sides are taken, so two adjacent days (v2 8 Oct, v3 9 Oct) never overlap). It is plain SVG inside the existing chart: the X ticks, the reserved heights and the card layout are unchanged. Text alternative: a `.sr-only` line in `.stats-trend-body` ("Methodology changed to v3 on 9 Oct."), one sentence per marker. Specs: `src/__tests__/methodologyMarkers.test.ts`, `e2e/stats-methodology-marker.spec.ts` (1440/768/390/320 px, 30d and 90d).
- **Movers note (removed 2026-12-17, owner).** The panel used to name the methodology changes inside its 7d window ("Includes methodology changes on ..."). It is gone; the trend chart's markers still show the changes. `e2e/stats-methodology-marker.spec.ts` pins that the panel names none.
- **Cards and their modals count the same mints.** The cards count ONLINE mints (NUT coverage via `/api/stats` `nutAdoption`, Software in use and Geographic distribution from the online known mints), but the modals behind them listed offline mints too (35 vs 32, Nutshell 0.21.0 11 vs 14, CDN 16 vs 18). The NUT coverage modal (`nutModalMints`), the Software in use mint list (`drilledMints`) and the Geographic modal (`cityMints`) now filter `online === true`, and each shows the muted footnote "Offline mints are not counted." (`.nut-modal-note`). The footer still reads "N online · 0 offline". The "Other locations" modal and the version list already counted online mints. A new card/modal pair must filter the same population as its card.
- **Hints must match the click.** The Software in use card says "Click for versions" (it said "Click to filter", but the click opens the version breakdown). The other hints on `/stats` ("Click a row to list them" on NUT coverage) were checked and are right.

## Reliability Score trend: axis and loading

Code: `src/components/stats/ReliabilityTrendChart.tsx` (chart + card body), `src/utils/trendTicks.ts` (tick choice), `src/hooks/useReliabilityTrend.ts` (query + prefetch). Specs: `src/__tests__/trendTicks.test.ts`, `src/__tests__/reliabilityTrendLoading.test.tsx`, `e2e/stats-trend-axis.spec.ts` (fixture `e2e/fixtures/trendSeries.ts`). The Y axis (0 to 100), the tooltip, the summary line and the data are unchanged.

- **X axis rule.** Ticks are chosen BY DATE, not by index: the newest data date minus multiples of a step of 7, 14, 21 or 28 days. The step is the smallest of these that leaves at least 64 px between neighbouring labels at the current chart width (the first-to-last-point span, container width minus 36 px; recomputed on resize through `ResponsiveContainer onResize`). If even 28 days is tighter than 64 px, 28 is used. The newest date is always the last tick. The label is the short format ("16 Oct"); when the ticks cross a calendar year, the first label of the new year also shows it ("1 Jan 2027"). The last label is right aligned (`textAnchor: end`) so it ends at the chart edge, the label of the oldest point (when it is a tick) is left aligned, the others are centred. **Desktop is denser (above 768 px, `useIsMobile`):** steps 2, 3, 7, 14 or 28 days and a 56 px minimum (`DESKTOP_TREND_TICK_STEPS`, `DESKTOP_TREND_TICK_MIN_SPACING`), because a wide chart with the mobile rule got big gaps. Expected at 1440 px: 30d every 3 days (10 labels), 90d weekly (13); mobile (768 px and below) uses 7/14/21/28 and 64 px: 390 px 5 labels in BOTH periods (90d every 21 days, added 2026-10-16 so a phone shows the same count in 30d and 90d), 768 px 30d 5, 90d 7; 320 px 3 and 4.
- **Categorical axis, nearest point.** The chart is categorical (`dataKey="date"`, one point per day, evenly spaced). `XAxis ticks={dates} interval={0}` takes values that exist in the data, so each target date is mapped to the NEAREST data point; with a gap in the series two targets can land on one point (deduped, spacing measured between the chosen points). A series shorter than the step shows only the newest date. Known edge: a "1 Jan 2027" label next to the right-aligned last label has less than 8 px of gap at exactly 64 px spacing (not hit by 30d/90d at the tested widths).
- **Custom tick.** A function tick does not receive the `tick` styles of the axis: the font (9 px mono, `--text3`) is applied in the component (`AXIS_TICK`).
- **Loading rule.** `useReliabilityTrend` uses `placeholderData: keepPreviousData`. While the other period loads, the previous chart stays in the DOM, dimmed (`.stats-trend-body.is-pending`: opacity 0.5, `pointer-events: none`, `aria-busy`), and the toggle already shows the requested period as active (`trendDays` is component state, not query data). The summary line names the period of the data on screen (`periodDays` of the response), so "90d High" never shows 30d numbers. First load with nothing to show: the existing `LoadingNote`. **"No data yet" only for a SUCCESSFUL response with an empty `trend`.** A failed request shows `LoadError` (same sentence as the page-level statistics error, Try again refetches); before this change the chart had no error state and a failed request showed "No data yet". The card body keeps its reserved 120 px (and the card its min-height) in every state.
- **Cause of the old flash.** The query key includes the period and had no placeholder data, so after a click `data` was `undefined` until the response arrived, and `!trendData` rendered "No data yet" for the full request time.
- **Prefetch decision: yes.** The 90d response is about 90 rows, about 3.9 KB raw and 0.5 KB gzipped (measured on a 90-row payload of the endpoint's shape; the endpoint has no cache header). It is below the 20 KB bar, so after the first SUCCESSFUL load the other period is prefetched once when the browser is idle (`requestIdleCallback`, `setTimeout` fallback) with `retry: false`. A failed first load never prefetches. `staleTime` is 10 minutes, so switching back and forth issues no request.
- **Server side:** the 90d aggregate is a sequential scan of most of `mint_history` (no index helps), so each period is cached in process for 10 minutes (`Cache-Control: public, max-age=600`, strong ETag), concurrent misses share one query pair, both periods are computed at startup and refreshed every 9 minutes; an error answers 500 and is not cached (`backend-api-and-data.md`). Tests: `backend/src/__tests__/integration/reliability-trend.test.ts`, `cache-headers.test.ts`. A rollup table is the next step only if the table grows far beyond 90 days of probes.

## Network Health Index definition and tooltip texts

`src/utils/networkHealthIndex.ts` holds the weights (`NHI_WEIGHTS`: online 30, reliability 25, diversity 15, advanced 15, stability 15 — they add up to 100), the advanced-feature list (`ADVANCED_NUTS`), `DEGRADED_AFTER_HOURS` and every text that describes them. `Stats.tsx` computes the index from the same constants (the score arithmetic is bit-identical to the old `* 0.30 …` literals: `30/100 === 0.30`), so a changed weight or feature list changes the tooltip with it. `src/__tests__/networkHealthIndex.test.ts` pins that, plus `e2e/tooltip-facts.spec.ts` for what the browser shows.

Inputs, as computed:
- **Online mints (30):** share of mints with `online === true` among mints whose `degraded` is not true — i.e. all mints except those that are offline with a last probe older than 24 h (or 4+ probes all failed; `backend/src/degraded.ts`). Test mints are included. Mints never probed count as not online. `DEGRADED_AFTER_HOURS` is the frontend twin of `STALE_OFFLINE_MS`; the test compares them.
- **Avg. Reliability Score (25):** `/api/stats` `avgReliabilityScore` = mean of `last_reliability_score` over mints whose latest probe is online; a null score counts as 0; test mints included; `null` (nobody online) → 0.
- **Software diversity (15):** `(1 − HHI) × 100` over the software-name distribution of online mints that report a version (`versionDist`).
- **Advanced feature adoption (15):** plain average over `ADVANCED_NUTS` (11, 12, 14, 17, 21, 22, 25, 30 — NUT-27 and NUT-28 were in the list until 2026-10-14, see the last paragraph). NUT-11/12/14/17/21/22 use `nutAdoption[NUT-nn].percent` (`/api/stats`, over online mints that have a stored `nuts_limits`; a NUT it does not return counts as 0%). **BOLT12 (25) and on-chain (30) are payment METHODS advertised inside NUT-04/05, not `nuts` keys (W5a, 2026-10-20):** their entries carry `method` ('bolt12', 'onchain') and `methodAdoptionPercent()` counts, over the SAME population as `/api/stats` (online mints with a stored `nuts_limits`, test mints included), the mints that list the method in `mintMethods` OR `meltMethods` of `/api/mints/known` (`methodsHaveMethod`, case-insensitive), rounded like `/api/stats`. Before this, the keys 25/30 were looked up in `nuts`, where they never appear, so both counted 0%. No scoring or weight change, no methodology version bump (the NHI is not the Reliability Score).
- **Tracking history (15)** (was "Network stability" until 2026-10-20; the label never said what is measured): share of ALL known mints (offline ones too) whose `mintAgeBadge` is not "Fresh", i.e. whose `discoveredAt` (the day MintRadar first saw the mint) is at least `FRESH_MINT_MONTHS` (1 month = 30.44 days) ago; a mint without `discoveredAt` counts as known for a month or more. It measures how long MintRadar has known the mints, not how stable the network is; a stand-in for churn. Text: `TRACKING_HISTORY_TEXT` (`tooltipTexts.ts`). The weight key in `NHI_WEIGHTS` is still `stability` (internal).

**Why the advanced list is what it is:** the probe stores the whole `nuts` object verbatim in `nuts_limits` (`prober.ts`), so nothing is dropped; NUT-27 and NUT-28 are wallet-side specs no mint advertises and left the index (see below). A feature no mint offers counts as 0%, and the texts say so.

Wording rules: no "Dashboard default grid" (the Dashboard default is online-only, the NHI/uptime sets are not); the Online share is called "share of online mints", never "uptime"; the average-uptime tile skips mints without probe data and includes test mints.

**NUT-27 and NUT-28 left the index (2026-10-14, owner decision).** They are wallet-side specs that no mint ever advertises (see `TRACKED_NUTS` in `src/constants/nuts.ts`), so they were permanently 0% and capped the component: with all 10 features the live value was 39.2, with the 8 that remain it is 49.0 (the same four features at 100/100/98/94, divided by 8 instead of 10). Only `ADVANCED_NUTS` changed — the generated tooltip no longer names "Nostr backup" or "pay-to-blinded-key". Mint-side features stay in the list even when nobody advertises them yet (NUT-21, 22, 25 and 30: 0 of 24 sampled mints on 2026-10-14), because they can be adopted. Untouched: `NHI_WEIGHTS`, `DEGRADED_AFTER_HOURS`, the Reliability Score, `/api/stats` and the backend (`MINT_ADVERTISED_NUT_KEYS` still lacks 27/28, which is now irrelevant to the index). The "NUT coverage" panel iterates `TRACKED_NUTS` only, so it never showed 27/28 and is unchanged. The index arithmetic moved into `nhiScore()` in `src/utils/networkHealthIndex.ts` (same operations, so the rounding is identical) so a test can pin it by hand.

## Stats widgets: lists and buckets

- **Most Reliable list excludes `isTestMint()`** — `top5ByUptime` filters them out.
  (An earlier pass, `f2b25ff`, only *badged* them here; `781617d` actually excludes them from
  the Reliable list.) **Superseded 2026-09-19 (audit run-3 MEDIUM finding):** the Reliability tab
  (`top5ByReliability`) previously had **no test-mint exclusion at all** — a gap versus both
  `top5ByUptime` above and the backend's own `top5ByReliabilityScore` (`backend/src/index.ts`, which
  always had `!isTestMint()`). `top5ByReliability` now filters `!isTestMint(m.url)` too, and the
  🧪 Test badge that used to render in its row markup was removed as dead code (it can never
  fire once test mints are filtered out of the list feeding it). See "Recommendation-surface
  minimum age gate" below for the companion fix landed in the same pass.
- **Geographic Distribution — "CDN / anycast" bucket** — `normalizeGeoLoc()` +
  `CDN_BUCKET` in `src/utils/geoDistribution.ts`: a `serverLocation` matching
  `cloudflare|cdn|aws|amazon|anycast|akamai|fastly|gcp|google cloud|azure|edgecast|bunny|stackpath|cloudfront`
  (case-insensitive) collapses to one **"CDN / anycast"** row (counts merged in
  `computeGeoDistribution`; `Stats.geoLabel` + the `cityMints` modal filter also normalize).
  **The GeoIP lookup / backend is unchanged** — this is display/aggregation only.
- **Movers + Most Reliable rows** — the hostname subtitle `<div>` is omitted when
  `displayName === hostname` (same rule as the mint cards).
- **Movers exclude test mints:** `computeReliabilityMovers()` (`backend/src/reliabilityMovers.ts`) drops every mint for which `isTestMint(url)` (`backend/src/testMints.ts`, the same manual list as the `/api/stats` leaderboards) is true BEFORE the threshold and the top-5 cut (`RELIABILITY_MOVER_TOP_N`, 3 until 2026-12-16, 4 until 2026-12-17: the rows then line up with the five of "Most reliable"; the monthly report keeps its own top 3), in both windows (7d, 30d), so a test mint never takes a slot from the next mint. The filter is server-side only (the panel renders what the endpoint returns); stored scores and the rollup are untouched. The panel's `.stats-panel-desc` reads "Test mints are not included." (shortened 2026-10-17; the title already says what the panel shows) The backend list is a manual mirror of `src/constants/testMints.ts`; `src/__tests__/sharedModules.test.ts` fails when the two drift.
- **Most reliable** opens on the score tab (`reliableTab` default `'reliability'`); the uptime tab is "Top uptime".
- **Software in use:** "Tracked mints running outdated software" = the share (`swFreshnessSummary.pct`) of the Nutshell /
  cdk-mintd mints that are OUTDATED (two or more minor versions behind the newest stable release of their software,
  `shared/versionRule.ts`); other software is not in the denominator; the ⓘ (`.stats-sw-behind-info`) says it is not a
  CVE or security score. Versions are sorted with `compareMintVersionNumbers` (`0.20.3.1` above `0.20.3`, a stable
  version above its pre-releases).
- **Geography rows:** every row, the CDN / anycast one included, opens the same city modal (`setCityModal`); cities come
  from `geoCities`; "View others →" and "Geolocation unavailable" lines stay.
- **Network health "Online mints" factor:** its tooltip text is generated by `nhiOnlineRowText()` (see "Network Health
  Index definition and tooltip texts").
- Mint titles on Stats go through `displayName()` (Most Reliable, Movers, software drilldown, geo modal, NUT-support modal).
- Tests: `e2e/stats-widgets.spec.ts`, `e2e/stats-nhi-gauge.spec.ts`, `src/__tests__/geoDistribution.test.ts` (`normalizeGeoLoc`).

## Stats modals: populations and the NUT coverage modal

The footers of the Software in use and Geographic distribution modals read "N online" (the NUT coverage modal: see "NUT coverage modal" below) (the "· 0 offline" part is gone: offline mints are filtered out and the note under the footer says so). The "CDN / anycast addresses are not a city" explanation moved from a `title` on the card's CDN row to a visible `.nut-modal-note` line in the CDN bucket's modal. Tests: `stats-card-modal-counts`, `stats-nut-coverage-modal`, `stats-software-modal`, `stats-widgets` specs. CLS of `/tools` at 390x844 is 0.056 both before and after W5a (the footer is pushed out when the lazy page replaces its fallback, 0.051, plus the wizard options, 0.005); not a W5a effect, not fixed.

**NUT coverage modal (N1, 2026-10-28).** `NutMintsModal` in `Stats.tsx` shows, under the title, the NUT description and the "View NUT spec on GitHub" link: the same `NutDescription` / `NutSpecLink` components (`components/NutSpec.tsx`, text from `NUT_DESCRIPTIONS` in `pages/mintDetail/nutCatalog.ts`) as the Mint Detail NUT modal. The header badge reads "48 of 49" and the footer "48 of 49 online mints offer this NUT" (plus "Sorted by Reliability Score" and the "Offline mints are not counted." note); numerator and denominator come from ONE client list through `nutOfferBreakdown` (`utils/nutFilters.ts`: `online` = all online known mints, `offering`, `lacking` = online mints WITH NUT data that do not offer it, `noData` = online mints with `nutsLimits == null`, in neither list). A collapsed section "Online mints without this NUT (N)" lists `lacking` (same rows and sort, 10 plus "Show all"; neutral styling, no good/bad wording); when `noData > 0` one plain line "N online mints have no NUT data yet." sits under the footer. The test-mint convention is the existing list's: test mints are not filtered. **Header and footer layout (M1, 2026-10-29).** The header is `.nut-modal-header.nut-modal-header--full` (no right padding, so the description and spec link use the full content width; before, the shared `.nut-modal-header { padding-right: 44px }` that clears the close button also narrowed them: 264 px instead of 308 at 390 px) around `.nut-modal-head-row` (flex, `align-items: flex-start`, `padding-right: 44px` clears the 32 px close button). The "N of M" badge is `.nut-modal-count-badge` (`flex-shrink: 0`, `white-space: nowrap`, 12 px at ≤600 px, 11 px above), so it never wraps and stays on the first title line while the title wraps. The footer is `.nut-modal-footer--split` (CSS class instead of the old inline flex): side by side on wide screens, at ≤600 px one item per line (count, sort note), followed by the notes. Only this modal uses the two modifiers; the Software and Geographic modal footers still carry their inline flex style. Tests: `header and footer layout` in `e2e/stats-nut-coverage-modal.spec.ts`. Tests: `nutFilters.test.ts` (`nutOfferBreakdown`), `e2e/stats-nut-coverage-modal.spec.ts`. **Removed (N1-7, 2026-10-28):** the orphaned `/nuts` page (NUT Explorer, linked from nowhere but the README) and its `/api/nuts` endpoint; `/nuts` is now an unknown path (404 with the SPA 404 page, like any other), and this modal is the NUT-by-NUT view.

The head / foot layout described here is superseded by "Stats click-throughs and dialogs" (M3); the counts, populations and the `lacking` / `noData` lists are current. Since 2026-12-30 opening "Online mints without this NUT" scrolls the list (on phones the sheet) to the section, and the toggle fills the whole band down to the footer line.

# Wallets and Learn

## Wallets

the page sorts the wallets **alphabetically** (`localeCompare`, case-insensitive: an order that cannot be read as a ranking; the description says so), a platform filter (All / Android / iOS / Web, only platforms in the list; `aria-pressed`) sits over the grid, the whole card is the link with the name at 20px (hover: copper name and a stronger border, never an underline: `.wallet-card:hover { text-decoration: none }` against the global `a:hover`), the platforms as tags under it and the site in copper (the platform icons and `WalletIcons.tsx` are gone); the grid keeps a 340px card minimum (3 + 3 + 3 at 1440px). **Run your own mint** is one panel of rows (`.wallets-selfhost-row`: name | sentence + repo link): Nutshell and **cdk-mintd** (added: the Rust mint server of the Cashu Development Kit, `github.com/cashubtc/cdk`). Before: curated list, `src/constants/wallets.ts`. Main grid = 8 end-user wallets (Minibits, Nutstash, Macadamia, Sovran, Cashu.me, Agicash, Coinos, Zeus). **Nutshell** carries `selfHost: true` and renders in a separate **"Run your own mint"** subsection below the grid (2026-09-08 — it's the reference implementation, not a consumer wallet). Card head: platform icon on the left + `.wallet-platform-tag` chips on the right only (the duplicate standalone platform word was removed). `Agicash` was renamed from `Boardwalk Cash`; `eNuts` was removed. No documented inclusion criteria beyond maintainer judgment. **2026-12-16 (owner-approved review, sources cashu.space/wallets, awesome-cashu, cashumints.space, Cashu Q1 2026 report):** Cashu.me is Web + Android + iOS (native apps on cashu.me) and the card links `https://cashu.me` (Learn Module 4 still links the browser wallet `wallet.cashu.me`); **0xChat** added (Nostr messenger with a wallet, Android/iOS); **Numo** (`merchant: true`, Android point-of-sale) renders in a **"For merchants"** panel (`.wallets-merchants`, same look as Run your own mint) and not in the grid or the filter; one sentence under the grid names Nostr apps with a NIP-60 wallet (`data-testid="wallets-nostr-note"`). eNuts stays out (enuts.cash still did not resolve on 2026-12-16).

**Mockup alignment:** `wallets.html`: four columns from 300 px (4 + 4 + 1 at 1440 px, as the mockup), platform tags as outlined code tags, the
filter as the shared segmented control, the link arrow ↗ (lucide ArrowUpRight); "Run your own mint" is one panel
(Nutshell first, then cdk-mintd) with the mockup's short lines; the Cashu.me, Linky and Zeus blurbs as in the mockup.
**2026-12-23 (owner):** "For merchants" and "Run your own mint" are two compact panels side by side (`.wallets-more`; one under the other
up to 900 px), title, line, then rows; each row's text left-aligned beside its name.

## Learn modules and their Nostr copy

- Learn: educational modules under `src/pages/learn/` (`LearnModule.tsx` router, `LEARN_MODULES` metadata). Slugs: `cashu-basics`, `understanding-the-risks`, `how-to-choose-a-mint`, `getting-started-with-a-wallet`, `safe-habits`. **`/learn/1`…`/learn/5` `<Navigate replace>` to the slug** (matched by `.order`); any other number or unknown slug → "Module not found". Footer nav: `← Previous`, `Next: {title}` for middle modules, **"Browse mints" → `/`** on the last module; "← Back to Learn" kept. Module 4/5 also carry their own in-content CTA `Link` (Module 4 → `/wallets`, Module 5 → `/watchlist`).
- Learn Module 4 "Fees" section (2026-10-27), after "Sending and receiving tokens": the input fee is charged per coin and rounded up (many small coins cost more), the Lightning fee reserve applies on melt and is known only from the invoice (NUT-08 mints return the unused part), and a mint's numbers are in the "Fees and limits" card on its NUTs tab (which shows input fee and limits, not fee reserves). The "instant and free" line now says "no Lightning fee (a mint's input fee can still apply)". readingMinutes 3 → 4 in both `src/constants/learnModules.ts` and `backend/src/shared/learnModules.ts`; summary unchanged. Test: `src/__tests__/learnFees.test.tsx`. **Nostr copy:** the modules are also published as NIP-23 articles by `backend/src/scripts/publishLearnModules.ts`, which parses the live `Module{N}.tsx` (no hash or version to bump; kind:30023 with a fixed `d` identifier replaces the old article). A content change needs a manual republish (`--publish`, needs the service nsec) by the owner; until then Nostr shows the old text.
- **Learn → Nostr Markdown (2026-10-27, `ara/learn-publish-h2`):** the converter moved to `backend/src/scripts/learnModuleMarkdown.ts` (pure: fs, path and `shared/learnModules.ts` only; no Nostr import, so tests and local renders cannot sign or publish); `publishLearnModules.ts` keeps only the dry-run / `--print` / `--publish` loop. Fixed: the section headings are `<h2>` in every module and were silently dropped; now `<h2>` → `##`, `<h3>` → `###`. The key takeaway is one quoted line (bold no longer split over lines). Titles and summaries come from `shared/learnModules.ts` (the manual `MODULE_META` copy is gone). `parseModuleSource` now throws when any part of the module body is left unconverted, so a new tag fails loudly instead of being dropped. Test: `backend/src/__tests__/learnModuleMarkdown.test.ts` (renders the real Module1–5 pages). Republish (owner/Jarvis, from `backend/`): `npx tsx src/scripts/publishLearnModules.ts --print` to review, then `--publish` with `NOTIFICATION_SERVICE_NSEC` set; same five `d` identifiers, so the articles are replaced.
- **Learn publish: relays, pauses, retry (2026-10-28, `ara/learn-publish-relays`):** the republish of 2026-10-28 reached 7 of 9 relays per article; `relay.damus.io` rejected modules 1, 3 and 4 (five articles one second apart from server01; most likely its per-IP write limit, size was far below its limits) and `purplepag.es` (profile and relay-list kinds only) stored none. Now: `publishToRelays` also returns `results` (per relay: URL, ok, the OK message or rejection / timeout / connection reason; `succeeded` / `failed` unchanged for other callers). `publishLongFormArticle` publishes to `LONGFORM_RELAYS` (= `META_RELAYS` without `purplepag.es`, since 2026-12-01 with `wss://nostr.mintradar.org` first; kind:0 and DMs unchanged), takes an optional relay list and returns the signed event. The loop moved to `backend/src/scripts/learnPublishRunner.ts` (no Nostr import, dependencies passed in): 15 s between articles (`--delay=N`), each failed relay printed with its reason, one retry of the failed relays with the SAME signed event after 60 s (`--retry-delay=N`, `--no-retry`), `--only=1,3,4`, `--relays=wss://…` (wss only, validated; exit code 2 for a bad option, 1 if a relay still failed). The dry run never waits. Test: `backend/src/__tests__/learnPublishRunner.test.ts` (fake relays) and `nostrService.test.ts`. Resend to damus (owner/Jarvis, from `backend/`): `npx tsx src/scripts/publishLearnModules.ts --only=1,3,4 --relays=wss://relay.damus.io` (dry run), then the same with `--publish`.


## Watchlist Nostr kind (2026-12-10, security audit run-5 finding 1)

The synced watchlist is **kind 30078** (NIP-78 app data) with tag `['d', 'mintradar:watchlist']`, content = nip44 to self of a JSON array of mint URLs (`WATCHLIST_KIND`, `WATCHLIST_D` in `src/core/nostr/watchlistSync.ts`). Until 2026-12-10 it was **kind 10003**, which NIP-51 defines as the user's Bookmarks: every publish replaced the bookmarks other clients keep there (permanent loss), and a bookmark edit elsewhere replaced the watchlist.

- **Publish:** only kind 30078. Kind 10003 is NEVER published again (also no kind 5 deletion of it: a deletion of an addressable 10003 could remove the user's later real bookmarks on some relays).
- **Fetch:** per relay two queries (30078 with `#d`, and legacy 10003). A 30078 event wins whenever one exists. The legacy list is used only when EVERY relay answered the 30078 query with nothing (so a slow relay never lets an old 10003 list win over a newer 30078) AND it is MintRadar's own shape: no tags and content that decrypts to an array of strings. Anything else (public bookmark tags, NIP-51 private items = array of tag arrays, nip04 content that nip44 cannot decrypt) is the user's bookmarks: ignored and reported as "no remote list" (`failed: false`), not as a sync error. The first change after login then writes the migrated list as 30078.
- **Grace window:** only a 30078 event starts the 1.2 s grace period; with none, the fetch waits for all relays (hard cap 3 s) as before.
- Tests: `src/__tests__/watchlistSync.test.ts` ("kind 30078 watchlist, kind 10003 bookmarks untouched"); e2e relay mocks still serve the legacy 10003 shape and so cover the migration path.

## Stats link rows: no underline on hover (2026-12-16)

Owner: a Stats row that is a link (mint rows `.stats-mrow`/`.stats-top5-row`, version and software rows, concentration chips, the NUT dialog rows) never underlines its name or score on hover; the row background and the copper name are the hover cue. The global `a:hover { text-decoration: underline }` sits on the `<a>` itself, so the rule at the end of `Stats.css` removes it there (a child cannot take back an ancestor's decoration). The Find my mint result names follow the same rule (`Tools.css`).

### Stats panels 2026-12-17 (owner-approved mockups)

- **Mint-list dialogs** (Outdated software, Failed checks, a city, a Lightning node; `MintListModal`, class
  `nut-modal--list`) are 560 px wide on desktop (the other dialogs stay 440 px), and the value column of `.stats-mrow`
  takes its text's width (`minmax(34px, auto)`, 30 px on phones): a version "0.20.3" or "99.6%" was cut off by the fixed
  34 px column.
- **Score movers:** top 5 each way (`RELIABILITY_MOVER_TOP_N` 5), no methodology note; the ±3 threshold is unchanged, so
  a quiet week can still show fewer than five.
- **NUT coverage:** the panel is a flex column and `.stats-nut-rows-grid` takes the rest of its height with
  `grid-auto-rows: 1fr`, so the rows spread over the card when Software in use beside it is taller (no empty block).
- Reservations re-measured (Stats.css comment, `LOADED` in `e2e/stats-layout-shift.spec.ts`).

## Compare "Shared fate" and phone Filters chips (2026-12-20)
- **Compare:** a "Shared fate" panel (`components/CompareSharedFate.tsx`, `utils/sharedFate.ts`) between Operator and History. Rows: hosting network (`netAsn`/`netOrg`), Lightning node, node hosting, node size (from `/api/mints/lightning`). Equal values are amber; one sentence per shared node or network. It is always shown (not hidden by "Only differences", since equal values are its point). Test: `sharedFate.test.ts`.
- **Phone Filters sheet (M3):** Unit, Software and Hide are chips (the checkbox is visually hidden, `:has(input:checked)` gives the copper frame and check mark), the header shows "N active" and "Reset" (the footer holds only "Show N mints"). Reliability stays a slider (owner). Desktop panel unchanged.

## NUT coverage rows and the 404 page (2026-12-20)
- **Stats NUT coverage (S7):** rows are 6 px tighter from 769 px; a NUT under 80 % coverage has its name and count in amber, the others are quieter. The tag pill (`.snr-nut-tag`) is unchanged (owner).
- **404 page (G4):** a search field (goes to `/?q=<text>`) and links to Mints, Stats, Learn and About.

## Search palette (removed 2026-12-20)
Built (G1 + N1) and removed the same day on the owner's decision: no global search, the search field of the Mints module is enough. "/" only focuses that field (`[data-search-input]`) and does nothing elsewhere.

## Watchlist shared risk (2026-12-20, report N3)
`components/WatchlistSharedRisk.tsx` under the summary line (two or more watched mints with known-mint data): the same two facts and sentences as Compare's "Shared fate" (`utils/sharedFate.ts`: the public Lightning node from `/api/mints/lightning`, the hosting network from `net_asn`), one amber strip with a line per kind (`fateSummary`: "Shared hosting: Forge and LNpay Mint (DigitalOcean), … An outage there can take both down.", U6 2026-12-22; Compare keeps `fateSentence`); nothing when nothing is shared (2026-12-28, owner; it was a quiet "No two of your…" line). Computed in the browser; the watchlist is not sent anywhere. A failed Lightning request shows `LoadError`.

## Where the mints run: numbers and tabs (2026-12-20, report S8)
`WhereMintsRunPanel`: above the lists a row of up to three figures (the biggest hosting share with its host, mints on shared Lightning nodes, the Lightning node hosting lead; each only when it exists), then tabs Cities | Hosting | Lightning nodes (`role=tablist`, arrow keys), one list at a time; the inactive columns stay in the DOM with `hidden`. Cities is open first. Phones keep 5 rows and "Show all". Heights: the board reservations and `LOADED` in `e2e/stats-layout-shift.spec.ts` were re-measured (768 and phone reservations lowered, not a full 1 px sweep).

## Software in use: release date (2026-12-20, report S6)
`/api/stats` carries `softwareReleases` (newest release per tracked software with its date, from `software_versions`); each row of Software in use gets a line "Newest release 0.22.1, 12 Dec" (`data-testid="sw-release"`, hidden when the software has no stored date). The "latest" used by the freshness sentence is still the grace-period rule of `versionCatalog.ts`, so the dated release can be newer than "the latest" for 14 days.

## Network trend: Score | Uptime | Latency (2026-12-20, report S5)
(Since 2026-12-22/23 the metric is picked by tiles, see "UI/UX round 3", S1.) Beside 30d / 90d a second toggle picks what "Network score over time" draws: the average Reliability Score (as before, with the methodology and report lines and the Current / high / low row), the network's daily uptime (share of successful probes, %), or the daily median latency of successful probes (ms; probes of 0 ms or 10 s and more ignored). The buttons are named "Show score trend" etc. (the Top lists also have buttons called Score and Uptime). `/api/stats/reliability-trend` rows gained `uptimePct` and `medianLatencyMs` (nullable) from the same one scan of `mint_history`; `avgReliability` is unchanged. Outage markers on the line were not built. The two toggles wrap under the title on phones; board reservations in `Stats.css` / `LOADED` were re-measured again (+48 px at 768, +76 at 390).

## Score movers: offline duration (2026-12-20, report S4, part)
A mover that is offline now shows "· offline 6 h" (amber, `data-testid="movers-offline"`) after its "from → to" line, from `lastOnlineAt` of the known-mints list. The other half of S4 (which component moved) is built on the daily snapshots below.

## What changed this week (removed 2026-12-20)
Built (N4) and removed the same day on the owner's decision; neither the panel nor `/api/stats/week` exists.

## Daily snapshots: change since yesterday and why a score moved (2026-12-20, report S1 and S4)
- **Tables** (`db.ts`): `network_daily` (one row per UTC day: tracked, online, avg 24 h uptime, mints with a failed check, median latency) and `mint_score_daily` (per mint and day: score and the component points uptime / audit / nuts / version / contact / caps from `mints.score_breakdown`). `networkDaily.ts` upserts today's row at most hourly after a probe cycle (`recordDailySnapshots`, called in `cron.ts`), so a past day holds its LAST value; 120 days are kept. Numbers only, no text.
- **Definitions mirror the tiles** (`networkFigures`: not-degraded population, rounded down to one decimal, online = latest probe answered, test mints included); the outdated-software share is NOT snapshotted (its rule runs on the version distribution in the client) and has no delta.
- **S1:** `GET /api/stats/yesterday` (`{day: null}` until a full day exists). Under mints online, average uptime, median latency and failed a check, `StatDeltaLine` shows "+2 since yesterday" (tone = better or worse by the figure's own direction, the sign is in the text; same value: "same as yesterday"). The line is always rendered (a non-breaking space without data) so nothing moves when it fills; `LOADED` and the nhi reservations in `Stats.css` were re-measured (+35 px).
- **S4:** `/api/stats/reliability-movers` adds `reasons: [{part, delta}]` (up to two, biggest first, changes under one point left out) to a mover when a stored row at-or-before the period start exists; the extra read is in a try/catch, so the movers answer without it. `ReliabilityMoversPanel` shows "Uptime −30, Audit −15" under the from → to line (`utils/moverReasons.ts`). The first reasons appear one period (7 days) after the deploy, for 30d after 30 days.

- **Outdated and Failed-checks dialogs (owner review 2026-12-20):** both lists have no score bars (`StatsMintRow` `bars={false}`, optional `sub` and `chip`). Outdated: grouped by software with a heading, a chip "N behind" (`minorsBehind`) and the newest stable release from `versionDist`; a host sub-line only where two mints share a name; note "Two or more minor versions behind the newest stable release. Not a security score."; foot "Test mints and mints that are offline are not counted." Failed checks: sub-line "Checks failed in N of the last 24 hours" (`uptimeHourly24`, only the hour is known), "N mints · lowest uptime first", foot "Mints offline for more than 24 h are left out."

- **Stats redesign (owner-approved mockup 2026-12-20):** the board grid's last row is "Where the mints run" (8 of 12 columns, lists in two columns from 1280 px) beside a new **Concentration** panel (4 columns; `WhereMintsRunPanel` now returns two sections; the three figures `.stats-run-tiles` keep their box, dividers and mono numbers, stacked on desktop, three across below 1280 px). Without concentration data the list panel takes the whole row (`.stats-run-panel:last-child`). Trend: the metric toggle and 30d | 90d stay on the title row, 56 px apart from 768 px (`.stats-trend-toggles`), so they do not read as one control. Software in use | NUT coverage are unchanged. Layout-shift reservations re-measured (`--stats-reserve-board` 2106 px from 1280, `LOADED` in `e2e/stats-layout-shift.spec.ts`).

- **Concentration figures with bars (owner-approved mockup 2026-12-20, variant A):** each figure and its sentence sit on one line with a share bar under them (`TileMeter` in `WhereMintsRunPanel.tsx`, decorative): top host share; mints on shared nodes of the mints whose node was checked; mints on the largest node host of the mints with a known node host. The stacked cells no longer stretch empty.

- **Filters panel on desktop (owner-approved mockup 2026-12-20, item 1):** two rows instead of two columns plus a bottom bar (about 235 px -> about 145 px). Row 1: Status, Method, Reliability (slider 130 px) with "Reset filters" and "Show N mints" at the end (`.fp-rows`, `.fp-row` in `14-headers-1216.css`); row 2: Unit, Software, Hide as chips (the look of the phone sheet; the real checkbox sits invisibly on the chip's left 12 px so keyboard, label and `check()` keep working). The sentence naming the active filters (`filters-on`) is read out only. Rows wrap onto more lines when narrow. The phone sheet is unchanged.

- **Round 5 (owner-approved 2026-12-20):** (1) Network, last 24 hours: any hour with a failed check is amber (`NETWORK_HOUR_OK_MAX_FAILING` 0; 1 to 4 mints amber, 5 or more red); the summary reads "all mints answered" when none failed. (2) The trend row says "Scale starts at N, not 0" with an ⓘ (the vertical axis starts at N so small changes stay visible) instead of "Axis from N". (3) The Outdated software dialog looks like the version dialog: coloured group heading ("Nutshell · outdated", count and newest release on the right), versions in the same regular mono, "N behind" as plain amber text (`.stats-mrow--plain`, rows with `bars={false}`). Concentration is unchanged and still open for a redesign.

## Stats C + D1: Where the mints run with figure tabs, Most reliable 4 | Score movers 8 (owner-approved mockup 2026-12-20)
- **C:** "Where the mints run" (`WhereMintsRunPanel`) is the last band, full width; the separate Concentration panel is gone. Its four figures are the tabs (`role=tab`, `#stats-run-tab-host|ln|lnh|cities`, arrow keys): Web hosting (top host %, amber from 25 %), Lightning nodes (mints on shared nodes), Node hosting (top network of the public node, by mints, amber from 20 %), Cities (mints in the top city). Each shows its number, a sentence, a share bar (the top five, the first amber, then greens, the rest grey); no names under the bar (owner 2026-12-24: they were cut off, the list has them). Under them a lead sentence, then EVERY row of the picked list (no "Show all", no "more places") in three columns filled column by column (two at 768-1023 px, one on phones), and the foot sentence of that list. Lightning nodes is open first when there is a node, else Web hosting, else Cities. Rows: name (flag + country code for cities, ASN for networks, capacity in BTC for a named node, "private" for a node outside the public graph), a bar, the count, a chevron; shared nodes and big shares are amber; the CDN, "Location unknown" and "Tor only" rows are grey. Every row opens the same mint list as before (a bottom sheet on phones).
- **API (additive):** `/api/stats` `concentration.nodes` (every node behind the checked mints, most mints first, then capacity) and `concentration.lnHosts.other.hosts` (the networks below the top six). The panel falls back to `sharedNodes` / the top rows for an older cached answer.
- **D1:** from 1280 px Most reliable takes 4 of 12 columns and Score movers 8; Most reliable has no 30-day strip, its five rows share the card's height. Score movers show Up | Down side by side (from 768 px); each row has one line under the name, "70 → 90 · offline 6 d · Audit +15 · Uptime +5", each reason coloured by its direction (`reasonParts` in `utils/moverReasons.ts`), wrapping on phones. At 768-1279 px Most reliable and Score movers each take a full row (Score movers reserve 431.9 px, 383.9 at 768).
- Layout-shift reservations and `LOADED` in `e2e/stats-layout-shift.spec.ts` re-measured (board 2174 px from 1280).

## Report 2026-12-22 (Stats)
- **D1:** `GET /api/stats/yesterday` was deleted by accident with "What changed this week" (`2946452c`); restored, with `integration/stats-yesterday.test.ts` against the real app (the e2e tests answer that request themselves, which hid it).
- **D6 texts:** the outdated tile says "10 of 41 with a known release"; its dialog says test mints are included; the trend panel says which mints each metric covers (score: online mints; uptime: mints that answered that day); Where the mints run says how many mints it covers and how many online test mints it leaves out (`runDescText`).
- **D7:** a node alias of hex digits only (16 or more, LND's default) is not a name: `readableAlias` (`utils/concentration.ts`) drops it and the short key is shown (Stats, Mint Detail, Compare, Watchlist).
- **X4 + C2 (2026-12-22):** the panel says "42 online mints, test mints left out."; the line under each list (`.stats-run-foot`) is now the ⓘ of the list's lead sentence (`foots` in `WhereMintsRunPanel`); NUT coverage has no description; BTC capacities are in the text face. Phones: the outdated-software figure has its label under the number, "See which mints" at the right end. Board heights re-measured in `stats-layout-shift.spec.ts` and `--stats-reserve-board`.

## UI/UX round 3 (owner-approved 2026-12-22)
Report `~/Claude/refs/mintradar-report-1222c`. Rejected by the owner: a star in the card foot (M2), filling the Token Inspector from the clipboard (T2, privacy).
- **S1, "Network over time":** the metric is chosen with three figure tiles (`components/stats/TrendTiles.tsx`: value and range of the period) and 30d | 90d stays alone in the head. Phones: three tiles in a row above the chart. From 769 px (owner 2026-12-23): a 264 px column left of the chart, one metric per row (`.stats-trend-main`); the title no longer names the metric, and the "Current / high / low" row is gone at every width (the tiles carry it), only "Scale starts at N" stays under the chart.
- **S2, S3:** phones have a sticky row of section tabs (`components/layout/SectionTabs.tsx`, shared with the monthly report); "Where the mints run" shows the first rows of the chosen tab with "Show all" (all four tabs).
- **S4:** Most reliable has 5 px rows from 1280 px, so it is exactly as tall as Score movers (361.9 px); the reservations were re-measured (values in `Stats.css`, spec `stats-layout-shift`).
- **M1, reverted (owner, 2026-12-23):** the phone list and its cards | list switch are gone again: up to 768 px always the cards, whatever is stored in `mintRadar_viewMode` (spec `dashboard-container-edges`).
- **M3, list view:** the desktop list has the star and Compare at the end of each row.
- **Watch after login (G2):** `utils/openLogin.ts` opens the login dialog with a mint; after a successful login the dialog itself adds it. Closing the dialog forgets the mint. It replaced `WatchLoginModal` and `usePendingAutoWatch` (both deleted).
- **W1, alerts:** `AlertBell` (`.card-bell`, `aria-expanded`, "Alerts for X: on/off") in the card foot opens `WatchAlerts`: four switches of one look, independent of each other (`.notify-list`; the last three were checkboxes until 2026-12-24): "Goes down or comes back", "Failed deposits or withdrawals", "Outdated software", "Deposits or withdrawals stop". The words are a `<label>`, so they switch too. `AlertsSummary` above the grid says "Alerts on for N of M mints." and offers "Turn on for all": one request (one signature) per mint, one after another; it stops at the first failure.
- **W2, logged out:** four cards "Start with a reliable mint" under the login panel from `utils/mostReliable.ts`, the same list as Most reliable on Stats. Starring one opens the login dialog.
- **X1, Compare picker:** mint icon and coloured score per row, no hint before a pick. **X2:** "Only differences" sits in the dialog head.
- **X3, Add a mint:** one textarea (`#submit-input`). One filled line = a single mint with preview (address or npub); two or more = a list (`parseBulkInput`, https only, up to 100). One full-width button; no tabs, no Cancel. Ctrl/Cmd + Enter submits.

# Archive of stats-dashboard-watchlist-ui.md
> History only: sections moved out of `docs/claude/stats-dashboard-watchlist-ui.md` because they describe superseded or removed behaviour. Do not read this for current rules.

### Dashboard filter bugs (fixed)

- **Reset button (↻):** previously only did `queryClient.invalidateQueries` (refetched data) without resetting search/sort/filters/`showDegraded`. Fixed — now resets everything to default (search cleared, sort **`reliability`/`desc`** — updated 2026-09-09 from the original `name`/`asc`, see "Dashboard default view" below — `activeFilters`/`pendingFilters` → `DEFAULT_FILTERS`, `showDegraded=false`, closes filter panel) and only then refetches.
- **Status=Offline filter returning empty results:** root cause — `allMints` was computed by hiding degraded mints via `showDegraded` *before* `applyFilters()` ran, so Status=Offline and the default `showDegraded=false` behaved like an AND and cancelled each other out. Fix: `effectiveShowDegraded = showDegraded || activeFilters.status === 'offline'` — explicitly picking the Offline filter now overrides the default hiding. The "N mints hidden" message only shows when the Status filter isn't "Offline" (otherwise it would be misleading).
- File: `Dashboard.tsx`
- **Status "All" showed only the online-pool (2026-10-01):** clicking All in the Filters panel left "Show 51 of 76" and the "25 mints hidden" banner, because the pool still stripped degraded (24h+ offline) + archived mints for every status except Offline. Pointer/overlay was NOT the cause (the radio under the pointer is the real input; same behaviour before the panel redesign). Fix: `poolForStatus()` / `revealsHiddenMints()` in `src/utils/mintCounts.ts` — All and Offline both reveal the whole tracked set, only Online (with "Show" off) strips it; used by both the grid pool and the panel's `draftCount`. All = every tracked mint (incl. test mints unless Hide test mints is ticked), `?status=all`.

Verified: typecheck ✅, build ✅, unit tests ✅ (counts: "Test suites" in CLAUDE.md), Playwright confirmed both scenarios (Status=Offline shows offline mints including 24h+; Reset restores default state).

### Dashboard filter panel — Mint age removed (2026-09-08, commit `c02bdac`)

The **"Mint age" (Fresh/Established/Veteran/OG) filter block is gone** — the whole state chain
was removed: `FilterState.mintAges`, `AGE_LABELS`, the `applyFilters` branch,
`countActiveFilters` term, the `?age=` URL param + its filter-tag chip, and the panel group.
At the time, the panel became just **Status** + **Min. Reliability Score**. Rationale: those four labels
stopped being a product concept once the card badge set shrank (see "Card badges" above). On
mobile the two remaining groups sit side by side (`.filter-row` → `row / nowrap`) so the sheet is
shorter. **Superseded 2026-09-10 (`26c4111`):** the separate Capabilities (Restore/Bolt12/LN)
group was also dropped and a **"Hide test mints"** checkbox was added — see "Dashboard default
view + Capabilities filters removed" above for the panel's current, up-to-date contents.
`requiredNuts` filter state is left in place but is URL-only (`?nuts=`), no panel UI.


---

## Full text before the 2026-12-07 condensation

> The whole chronological file as it was before `docs/claude/stats-dashboard-watchlist-ui.md` was rewritten as current state by component. Kept so that no fact or reasoning is lost; where it disagrees with the current file, the current file wins.

> Note: references like "see X below" in this file may point into another docs/claude file; the map is the index in CLAUDE.md.
### Compare feature — shared picker + mobile layout

> **Current layout: Compare redesign (2026-11-28, owner-approved mockup v4 `~/Claude/refs/mintradar-compare-mockup-1127`,
> inspired by cashu.info/compare). Supersedes the desktop `.cmp-grid` / phone `table.cmp-m-table` descriptions below.**
> - **One layout on every width** (`ComparisonModal.tsx` + `ComparisonModal.css`, classes `.cx-*`): title "Compare N mints",
>   toolbar ("N mints side by side" + the unchanged "Only differences" switch `.cmp-m-switch` + `role=status` text `.cmp-m-status`),
>   then one panel of **mint cards** (`[data-testid="cmp-card"]`: icon, name with its **status dot right after the last word**
>   (`.cx-name-tail`, the word is `.sr-only` when online and visible `.cx-status-word` otherwise), New badge, host, big score
>   `.cx-score[data-row="reliability"]` with BEST; no 30-day strip). Phones get the same columns, tighter; nothing scrolls sideways.
> - **Width follows the mint count:** `.cmp-modal.cx[data-mints]` 2 → 760 px, 3 → 940 px, 4 → 1100 px (owner: two mints left
>   the right half empty). Phones (≤767px) keep the bottom sheet.
> - **Slim name bar** `.cx-key`: sticks under the header once the cards scrolled away (IntersectionObserver on the modal, the
>   modal is the scroll box); it takes no room of its own.
> - **Sections as panels**, each row `.cx-row[data-row=id]` = label `.cx-lbl` ABOVE one `.cx-val` per mint (each value starts with
>   the mint name in `.sr-only`): Reliability (uptime 24 h, uptime 30 days, audit, community rating), Speed (from your browser,
>   from Nuremberg), Deposits and withdrawals (one `method-*` row per payment method from `utils/compareMethodRows.ts`, built on
>   `limitTable()`; Input fee; Units), Features (NUT count "N of 14"), Operator (software + Outdated, contact listed, NIP-87).
>   Labels: `utils/compareLabels.ts`, `COMPARE_CONTACT_LABEL` / `COMPARE_NIP87_LABEL` in `compareScoreRows.ts`.
> - **BEST** (`bestFlags`, unique best only, none while any value is missing or pending) on: score, uptime 24 h, uptime 30 days,
>   browser latency, input fee (lower `min` ppk; 0 reads "free", `compareFeeText()` in `mintProbeDisplay.ts`), NUT count.
>   **Never on the community rating** (owner) nor on the server's last-check latency.
> - **NUTs:** only the count with BEST; with "Only differences" ON, one extra row per tracked NUT the mints disagree on
>   (`nut-XX`, "✓ Supported" / "– Not supported", same `offeredNutKeys` rule). The NUT chips, their ⓘ and the Backup row are gone.
> - **"Measure again" removed:** the browser latency is measured once, when Compare opens.
> - **Folded panels:** "How each score is made" (the five `*-points` rows) and History (`.md-seg` metric Latency / Uptime / Score and
>   period 24 h–90 d, ONE Recharts chart on every width with per-mint colours `#6aa6e8 #e8a06a #7fd0d8 #c48ee8` and a legend
>   `.cx-legend`, then "Software versions" per mint column: the last two + "All versions"). The History requests
>   (`chart-history`, `version-history`) start only when the panel is first opened; the 24 h uptime row keeps its own query.
> - Tests: `compareModal.test.tsx`, `compareMethodRows.test.ts`, `pickInputFee.test.ts`; e2e helper `e2e/fixtures/compare.ts`
>   (`cmpValues`, `cmpRowIds`, `cmpCells`, `cmpNames`, `cmpOpenFold`) used by every `compare-*.spec.ts`.

> **UI review (2026-11-10), Dashboard, Compare, Stats, Watchlist:**
> - **List view columns** (superseded on 2026-11-19 by the phase-3 redesign, see "Mints page head, sort and list view" below; `utils/listColumns.ts` is removed): Mint · Status · Uptime 24h · Latency · Reliability · **Rating** (new: "★ 4.8 (89)" or "—") · NUTs. On a phone (≤768px) the table shows Mint, a status dot (no header text, `.sr-only-mobile`), Uptime 24h and ONE more column: the one the list is sorted by (`listMobileColumn(sortBy)` in `utils/listColumns.ts`: latency → Latency, rating / most reviewed → Rating, otherwise Reliability). It used to hide the default sort key. **Since 2026-11-14 Rating is always shown on a phone too** (like the cards), next to the sort column (so the default is Uptime 24h · Reliability · Rating; sorted by rating: Uptime 24h · Rating); on a phone the review count "(89)" is hidden (`.rating-count-mobile-hide`), the hostname line is capped at 120px and the cells have 6px side padding so the four columns fit 390px.
> - **Compare picker:** listed by the shown name (case-insensitive, numeric), test mints last, the Reliability Score as a plain number at the right of each row (`.md-picker-score`, hidden label for assistive tech). The caller's order no longer matters.
> - **Compare "Limits" row** is top-aligned (`.cmp-val[data-row="limits"]`), so mints with a different number of limits can be read across.
> - **Network health index rows** read "30/30 pts": without the unit the points looked like a count of mints next to "49 mints online".
> - **Watchlist:** a visible page head (`PageHead`, "Watchlist") replaces the screen-reader-only h1. The logged-out gate lists what the list gives, has a "What is Nostr?" disclosure and a link back to the Dashboard. A notify pill carries a small box (empty while off, ticked while on) so an off pill does not look like a label.
> - **Not changed on purpose:** the phone navbar keeps the Watchlist count on the label's corner and the account chip without a name (both are the documented fit for 360px, see `mobile-and-tooltips.md`); a local watchlist without login is a product decision that was not taken.

> **Methodology 7 (2026-11-10):** the 30-day uptime is shown on the card (chip only below 95 %), in the Mint Detail header, in the breakdown's Uptime row (its value and its ⓘ), in Compare (row `uptime-30d`) and in the History tab's Outages panel; the Stats "Most Reliable" lists and the wizard require 95 % uptime in 30 days. Details in `scoring-and-probing.md` ("Where the 30-day figure is shown", "Recommendation gate: 95 % uptime in 30 days").


- **`MintComparePicker`** (`src/components/MintComparePicker.tsx` + its own `.css`) is the
  shared "Compare with..." mint-selection UI, opened from both Dashboard's per-card ⇄ Compare
  button and MintDetail's header Compare button, ahead of `ComparisonModal`. **History:** it
  used to borrow CSS classes from `MintDetail.css`, which isn't loaded on the Dashboard route
  — the picker rendered unstyled there until it was extracted into this standalone
  component+stylesheet pair (2026-09-02/03, PRs #78/#79). Filters candidates to online mints
  and closes on Escape. Callers pass a pre-filtered `candidates` pool and get back the
  selected URLs via `onConfirm`.
- **Picker keyboard + full list (2026-10-27):** the list is a `role="listbox"` (`aria-multiselectable`)
  of real `<button type="button" role="option">` items (`aria-selected`, `aria-disabled` once 3 are
  picked — still focusable so arrows pass over them). Roving tabindex: ONE Tab stop for the list,
  ArrowUp/ArrowDown/Home/End move, Enter/Space toggle (native button click), ArrowDown in the search
  field jumps into the list. Visible `:focus-visible` ring (2px green). The buttons are reset so the
  look is unchanged. Every candidate is listed — the old `slice(0, 50)` cap is gone, so a mint can be
  found by scrolling without searching. The empty state ("No mints match your search.", `role="status"`)
  sits outside the listbox. Tests: `src/__tests__/mintComparePicker.test.tsx`,
  `e2e/compare-picker-keyboard.spec.ts`.
- **Mobile stacked/tabbed layout (≤768px, 2026-09-04):** `ComparisonModal`'s desktop
  side-by-side table is replaced on mobile (gated by `useIsMobile()`, same 768px breakpoint)
  with `.cmp-mobile-tabs` (one tab per compared mint, horizontally scrollable) +
  `.cmp-mobile-stack` (that mint's rows shown one at a time, `.cmp-mobile-row` /
  `.cmp-mobile-row-wrap` for rows needing to wrap to a second line). The CSS for all of this
  lives in `Dashboard.css`, not `Watchlist.css` — this is the file to check when a compare-modal
  style looks unstyled on either page.
- **Version History rows** are two-line (`.cmp-mobile-vh` / the desktop `.cmp-vh-scroll`
  variant) rather than the original single-line `nowrap` layout, so a long version string no
  longer clips or forces horizontal scroll.
- **`?compare=` URL persistence (2026-09-19, Dashboard + Watchlist only — not MintDetail)** —
  `src/utils/compareUrlParam.ts` (`parseCompareParam`/`buildCompareParam`/`resolveComparedMints`,
  `MAX_COMPARE_MINTS` = 4). The confirmed selection from `MintComparePicker` is written to
  `?compare=` (comma-joined mint URLs) via each page's `useSearchParams` — Dashboard folds it
  into the existing `parseFilterParams`/`buildFilterParams` URL-state pattern (so it survives
  search/sort/filter changes); Watchlist (which had no Compare entry point before this) got its
  own `MintComparePicker`/`ComparisonModal` wiring plus `onCompare` on its `MintCard` calls,
  using the same helper. `ComparisonModal` itself renders whenever `resolveComparedMints(...)`
  yields ≥2 currently-tracked mints — an untracked/stale URL in the param is silently dropped
  (never a crash), and a resolved list of exactly 1 simply doesn't open the modal. **Values are
  written as raw, un-encoded URLs** — `URLSearchParams.set()` percent-encodes the whole value
  automatically (colons/slashes AND the `,` separator), so pre-encoding each URL with
  `encodeURIComponent()` first (the pattern used for the one-off `/mint/${encodeURIComponent(url)}`
  route link) would double-encode here; reading back via `searchParams.get('compare')` already
  reverses it, no manual decode needed. Closing the modal clears `?compare=` via a
  `useCallback`-wrapped functional `setSearchParams(prev => …)` update (not a full
  `buildFilterParams` rebuild) specifically so the shared `mintradar:escape` window-event handler
  can't act on a stale closure of the other filter state. Tests:
  `e2e/compare-url-persistence.spec.ts`.
- **"Only differences" switch in both layouts (2026-11-03, Task K1):** the switch (`role="switch"`, `aria-checked`, label "Only differences", `.cmp-m-switch`) was phone-only; the desktop `.cmp-grid` now has the same button above the rows (`.cmp-d-toolbar`, right-aligned) plus the same status line (`.cmp-m-status.cmp-d-status`, `role="status"`, 12px). ONE state (`onlyDifferences` in `ComparisonModal`, off every time the modal opens) and ONE comparison (`rowDiffers` / `visibleCompareRows`, `utils/compareDiff.ts`) serve both layouts, so a resize between desktop and phone keeps the choice. The row definitions (`compareRows`, each with `keys`) are built for both layouts; the desktop grid wraps each row in `showRow(id)`, the "Mint" header row is never hidden. **Rule for unknown or loading values:** a key of `null` (Input fee while its probe is pending, Uptime while the 24h history loads) keeps the row visible; a settled "n/a" or "—" is a value and compares like any other; fewer than two mints never hides a row. When on and nothing differs the status line reads "Every row has the same value for these mints." (desktop shows only the Mint header row); otherwise "N of M rows differ; rows with the same value are hidden.". Tests: `compareDiff.test.ts`, `compareMobileTable.test.tsx`, `e2e/compare-only-differences-desktop.spec.ts`, `e2e/compare-mobile-layout.spec.ts`.
- **Input fee row (2026-10-01):** `ComparisonModal` shows "Input fee" right after Latency (desktop `.cmp-grid` + mobile `.cmp-mobile-stack`, ⓘ tooltip in the Audit-success pattern). The fee is NOT in the DB or `/api/mints/known`; it comes from the existing on-demand probe (`GET /api/mint/probe` → live `/v1/keysets`, the same `data.keysets` Mint Detail's Keysets panel reads) via a dedicated `useQueries` entry (`['mint','compare-probe',url]`, `probeMint`, no IndexedDB history write — unlike `useMintProbe`). `pickInputFee()` (`utils/mintProbeDisplay.ts`) takes the ACTIVE keyset(s) of the primary unit (`sat` if present, else the first active keyset's unit); if several active keysets of that unit disagree the range is shown ("0–100 ppk"); formatting reuses `formatKeysetFee` (`free` / `N ppk`) + a muted unit suffix; "n/a" when keysets are unknown/no active keyset reports `input_fee_ppk` (incl. offline mints), "…" while loading. Cost: one extra probe per compared mint (≤4) when the modal opens. Tests: `pickInputFee.test.ts`, `e2e/compare-input-fee.spec.ts`.
- **Score points, contact methods and NIP-87 rows (Task M2, 2026-11-03).** Seven rows, each its own row on the desktop grid and the phone table, directly after "No mint fault (7d)" and before Backup, in this order (builders in `src/utils/compareScoreRows.ts`, rows in `ComparisonModal.tsx`; desktop cells carry `data-row`, the ids are `uptime-points`, `audit-points`, `nut-points`, `version-points`, `contact-points`, `contact-methods`, `nip87`). All are plain text (`.cmp-fact`, mono 13 px, `overflow-wrap: anywhere`), no colour, no icon, no tooltip, facts only. No new request, no new storage.
  - **"Uptime points", "Audit points", "NUT support points", "Version points", "Contact points":** `<points> / <max>`, e.g. `38.4 / 40`. Points are the stored record of the score (`/api/mints/known` `scoreBreakdown`, the same record Mint Detail's breakdown prefers, `breakdownRowScore`), unrounded as stored; the max comes from the shared constants (`UPTIME_POINTS`, `AUDIT_POINTS`, `NUT_POINTS`, `VERSION_POINTS`, `CONTACT_POINTS` in `tooltipTexts.ts`). A mint without a stored score or without the stored record shows "—" (Mint Detail would compute the points live from the 24 h history, the contact entries and the version; Compare does not). The audit row adds " · neutral" while the cashu.info window is too thin, too old or missing (`auditDataState()`, the Mint Detail word). These labels differ from the existing "Uptime 24h" percentage row, which stays. All five inputs are on the known mint, so there is no pending state. `keys` = the displayed string.
  - **"Contact methods":** the kinds a mint lists, "Email · Twitter · Nostr" (that order, then any other kind as the mint states it, alphabetical, capped at 12 kinds and 24 characters each, control and bidi characters removed, de-duplicated without regard to case), or "None listed". **Addresses are deliberately never shown or kept** (only the `method` of each entry is read). The kinds are NOT on `/api/mints/known`; they come from the probe answer the modal already fetches for the Input fee row (`['mint','compare-probe',url]`): the live `info.contact`, else the answer's `lastContacts` (known mints, for a mint that did not answer), else the kinds of `contactChecks`. Pending: "…" while the probe runs; "n/a" when it failed, or when a mint did not answer and nothing is stored about its contacts (never "None listed" for an unknown); `keys` is `null` while pending, so the row stays under "Only differences".
  - **"NIP-87 announcement":** from `nostrAnnouncedAt` through `nip87AnnouncementOf()` (the Mint Detail helper): "Seen · event dated 14 Mar 2026" (the shared UTC `formatDate`) or "Not seen on our relays". No key-match sentence and no "checked" time. On every known mint (the field may be null).
  - **"Only differences"** compares the displayed strings with the shared rule (`compareDiff.ts`), unchanged: an equal row goes, a differing row or one with a pending value stays. The picker, `?compare=`, the focus trap, Escape and the existing rows are unchanged; the modal is taller and already scrolls. Tests: `src/__tests__/compareScoreRows.test.ts`, `compareScoreRowsModal.test.tsx`, `e2e/compare-score-rows.spec.ts` (incl. that one probe per mint is the only request).
- **"BEST" per metric row (2026-11-14):** in both layouts the better value of a row with a direction is accent-coloured and gets a small "BEST" pill (`.cmp-best`, `data-testid="cmp-best"`: the "New" badge recipe — accent on `--green-soft`, `--green-soft-strong` hairline, mono, uppercase; 10px on desktop, 12px at ≤767px). Rows: Reliability Score, Uptime 24h and Uptime 30d (higher wins), Latency (lower wins; since 2026-11-15 the **"Latency (your browser)"** row, see below, not the server's last check). No other row takes part (software, version, methods, NUTs, fee, audit, score points, rating: no single direction or not asked for); TLS expiry is not shown in Compare. Rule (`bestFlags()` in `utils/compareBest.ts`, on the numbers as the cells print them): a tag only for the ONE mint strictly better than every other; none when the top value is shared (100% vs 100%, or two of three tied at the top), when any value of the row is missing or pending (offline score / latency "—", a mint without a stored score, no 30-day figure, the 24h uptime still loading), or with fewer than two mints. A losing value keeps its usual colour. There is no overall winner (no tag on the mint header, no column highlight). Tests: `src/__tests__/compareBest.test.ts`, `e2e/compare-best-tag.spec.ts` (1440 + 390: winners, ties, pending, missing; 390 / 320: no overflow; 3 mints).
- **Methods, limits and units rows (2026-10-27):** after Input fee, `ComparisonModal` shows "Deposit methods" (NUT-04), "Withdrawal methods" (NUT-05), "Limits" and "Units", in both the desktop `.cmp-grid` (`data-row` on each `.cmp-val`) and the mobile table (`mobileRows` ids `deposit-methods`, `withdrawal-methods`, `limits`, `units`, all with `keys` so "Only differences" compares them). Data is `/api/mints/known` (`mintMethods`, `meltMethods`, `units`, `nutsLimits`), no extra request. Pure helpers in `utils/compareMethods.ts`: method names are distinct, lowercase, bolt11 / bolt12 / onchain first, then the rest alphabetically; none listed reads "None declared". A side switched off with `disabled: true` (#168, `isNutDisabled`) reads "⊘ Disabled by the mint" in grey, and its limits read "disabled by the mint". Limits reuse `limitRows()` from `utils/feesLimits.ts` (the Mint Detail "Fees and limits" card) with the short side names "Deposit" / "Withdrawal": one "Deposit · bolt11 · sat" label + "min 1, max 1,000,000" line per method and unit, a missing bound reads "not declared". Units use `sortUnits` uppercased, "—" when unknown. No tooltip on these rows. Tests: `compareMethods.test.ts`, `compareMobileTable.test.tsx`.
- `ComparisonModal` also renders a Community Rating row (★ badge, "—" fallback when no reviews)
  and a shield-badge Reliability Score (see "Reliability Score vs Community Rating" above) — added 2026-09-03.

### Mints toolbar, 2026-11-19 mockup alignment (owner: "the buttons as in the design")

`mints.html`: one row of 40 px outlined controls on the page background (block at the end of `Dashboard.css`):
search "Search mints by name or URL", Filters, the select "Sort: Reliability" (option label shortened from "Reliability
Score"), the view switch (frame, copper line under the chosen view), "Add a mint" (neutral; was copper "Add mint"; since
2026-11-22 it has the copper outline of "Find a mint for me" again, see "Follow-ups (2026-11-22)").
The sort control is our own list since 2026-11-20 (`src/components/SortMenu.tsx`, owner: the native list looked like a
system window and only Chromium can restyle it): a button "Sort: Reliability" and a `role="listbox"` panel (check and copper
rule on the chosen option; ArrowDown/Enter/Space open it, arrows/Home/End move, Enter/Space choose, Escape/Tab or a
click outside close, focus returns to the button). Specs pick options with `e2e/fixtures/sortMenu.ts` (`pickSort`). **No direction button any more:** each sort option has its own direction (`DEFAULT_SORT_DIRS`); `?dir=` in a link still
applies. **"Reset to defaults"** shows only off the default view (it was a disabled icon button). The network sentence box
is framed, not filled.

### Watchlist, 2026-11-19 redesign (phase 6d): current layout, supersedes the card grid described below

Approved mockup `~/Claude/refs/mintradar-redesign-1118/watchlist.html`; styles in the "phase 6d" blocks of `Watchlist.css`.
- **Logged out:** `.wl-login-gate` is ONE panel with two columns (mockup alignment 2026-11-19; it was two boxes), the copper 44 px "Log in with Nostr" has no icon; it is a two-column section at the page width (one column at 860 px and below), left-aligned
  like the other pages. Left panel: h1 "Watchlist", "Keep the mints you use in one short list, the same on every device.",
  the solid copper **"Log in with Nostr"** (it was green "Login via Nostr") with "Browse mints without logging in" beside
  it, then "What is Nostr?". Right panel: three points with an icon each (star, bell, key). The "Watch this mint" dialogs
  (MintCard, Mint Detail) say "Log in with Nostr" too; the navbar button's accessible name is its text "Log in" since 2026-11-27 (A1; it was "Login via Nostr").
- **Logged in:** the Mints page cards (`MintCard` with `showAlerts`) in the usual grid, the summary line and the DM
  explainer above them. A one-panel row layout (WatchlistRow) shipped briefly on 2026-11-19 and was reverted the same
  evening: the owner found the rows did not read as clickable. No "Add a mint" button.
- **Explainer** (`watchlistNotifyExplainer`, shortened 2026-11-20 by the owner): "Optional alerts come as Nostr private
  messages, at most 40 a day. Any alert also tells you when the mint's key or fee changes." Checked against the server
  (backend `notificationLimits.ts`, `nostrService.ts`); the once-an-hour limit per direction is not repeated there.
- **Alerts (owner's choice of 2026-11-19):** one switch per card (`WatchAlerts` in `NotifyStrip.tsx`, under the card foot, `role="switch"`,
  copper when on) turns "goes down" AND "goes up" on or off together in ONE request
  (`setNotifyFlags` in `notificationSubscription.ts`, one signature); it shows on when either is on. "More alerts" opens the
  other three (mint/melt issues, outdated version, lost NUT-04/05) as pills under it and says "(N on)". Same rules as
  before: on only after the server confirmed, one request per mint at a time, the message under the row. Specs:
  `watchlist-notify-toggles.spec.ts` (rewritten for the switch); the fixture `openWatchlist` waits for the login-time
  restore and refresh before seeding flags.
- The login dialog already matched the mockup's notes (three methods as rows, the signer first on phones, "New to
  Nostr? Get started"); it was not changed.

### Watchlist changes (2026-09-04/05)

- **Filters + sort row removed entirely.** Watchlist previously had its own local
  filter/sort UI (duplicating the Dashboard's NUT/status/reliability filter panel); that logic was
  local-only (no relay/DB dependency) and was deleted outright, not hidden — `Watchlist.tsx`
  no longer imports `NUT_FILTER_KEYS` or renders a filter panel. Dashboard's own filter/sort
  is unaffected.
- **Logged-out and empty-state copy (rewritten 2026-09-05, made notification-honest 2026-10-03).** Logged-out gate (`profile === null`):
  "Log in with Nostr to sync your watchlist across devices." (body font, 13px/1.5 like `.wallets-subtitle` /
  `.learn-page-subtitle`; the old mono font is gone) + hint "Stored on Nostr. Optional DMs when a watched
  mint goes down or comes back up, plus key and fee changes." (shortened 2026-10-04, key/fee added Task G3). Empty watchlist (logged in, zero mints): "No mints watched yet" / "Tap the ☆
  on any mint card or mint page to add it. Your list syncs over Nostr. (was "Add mints from the Mints page with + Watch" until
  the 2026-11-15 audit: the control on cards and the detail page is the star; "+ Watch" exists only on recommendation rows) Turn on Nostr DMs per mint if you want to
  hear when its status, key or fee changes." with a "Go to Dashboard" CTA (navigates to `/`; `/dashboard` is not a route).
- **`+Watch` without being logged in (`MintDetail.tsx`)** now shows a confirm modal
  (`showWatchLoginModal` state, `rv-modal-overlay`) — "Login via Nostr" / "Cancel", closable
  via Escape — instead of the watch action silently no-op-ing or the button being hidden.
- **Empty-state gate uses `syncStatus`, not `knownLoading` (2026-09-05).** The watchlist
  page's skeleton-vs-empty decision is `knownLoading || syncStatus === 'pending'` — pulling
  the `WatchlistSyncStatus` (`'pending' | 'done' | 'error'`) from `useWatchlistStore` — so the
  "No mints watched yet" empty state can no longer flash before the Nostr sync has actually
  finished (previously gated on `knownLoading` alone, which settles as soon as `/api/mints/known`
  responds, well before `useWatchlistSync` resolves the user's real list). `syncStatus === 'error'`
  additionally renders a `.wl-sync-error-banner` ("Couldn't sync with Nostr relays...").

#### Watchlist notification toggles — truthful state (2026-10-03)

- **Footer strip, Watchlist cards only.** `NotifyStrip.tsx` (rendered by `MintCard` when `showNotifyToggles`; replaces the old `Down`/`Up` `.notify-toggle-btn` buttons that lived in `.card-actions`, CSS block "Watchlist-only footer strip" in `Dashboard.css`): divider (`border-top`), `NOTIFY` label + bell, two pills **"Goes down"** / **"Goes up"** (`role="group"` labelled `Notifications for <name>`; pills `aria-pressed`, names `Notify when <name> goes down` / `Notify when <name> goes up`; the visible text is contained in the accessible name). The second pill read "Back up" (commit `9a198b3`) until 2026-10-06; that wording decision is **replaced** by "Goes up". Only the label and its accessible name changed: the field `notifyOnUp`, the `up` flag, the API and the stored state keep their names. 26px visible, 44px touch target via `::before` (`top/bottom:-10px` — the 1px border makes the padding box 24px) under `(pointer: coarse), (max-width: 600px)`. On = `--accent-dim` fill + `--accent-brd` border + check; off = outline only. A 10px slot holds the check/spinner in every state, so widths never change. Watchlist cards are ~28px taller than before (206px vs 178px at 1440; the Dashboard card is 164px, decided); Dashboard cards are untouched (screenshots byte-identical).
- **A pill is "on" only when the SERVER confirmed it.** `WatchlistEntry.notifyConfirmedAt` (Dexie, non-indexed, no version bump) is set after every successful subscribe/unsubscribe; `confirmedNotify(entry)` (`utils/notifyState.ts`) returns `{down, up}` = the flags only when `notifyConfirmedAt` exists, else both off. The UI and `refreshAllSubscriptions` both read the flags through it. There is no server read route (only `POST subscribe|unsubscribe`), so this stored confirmation is the only truth the client has.
- **Defaults:** a newly watched mint (`addMint`, and `useWatchlistSync` for urls not yet in Dexie) starts with BOTH flags false and no confirmation — starring never creates a server subscription. `useWatchlistSync` preserves `notifyConfirmedAt` of existing rows.
- **Legacy rows** (flags on, no confirmation — the old on/on default, many with a server row created by the login sync) show as OFF, are NOT refreshed at login any more, and their server rows lapse within 30 days of the last refresh. The first toggle on is the idempotent upsert (body = exactly what the UI shows), toggle off is the DELETE.
- **Press flow** (`setNotifyFlag` in `notificationSubscription.ts`): pill disabled + spinner (`aria-busy`) while pending, BOTH pills of the card disabled (one request per mint at a time); target computed from the confirmed state when the request runs; local flags + `notifyConfirmedAt` written only after the server said ok; both flags off → `/unsubscribe`, else `/subscribe`. A per-mint FIFO (`runExclusive`) serialises toggle / login refresh / (later) removal, and a synchronous `busy` ref drops double clicks. `refreshAllSubscriptions` joins a running refresh (React StrictMode re-runs the sync effect in dev).
- **Failures are visible.** `postWithNip98` never throws and logs nothing (no mint URL, no error); it returns `{ok:false, reason}`: `signer-unavailable` / `signer-declined` / `signer-timeout` (60s) / `unreachable` (network or 15s) / `rate-limited` (429) / `limit` (409) / `rejected` (anything else). `.notify-strip-msg` (`role="status"`, always in the DOM, `:empty` hidden) shows "Signer declined the request." / "Couldn't reach the server. Try again." / "Too many requests. Try again later." / "Couldn't turn on|off notifications. Try again." until the next successful toggle; the pill returns to its previous state.
- **More alerts pills (2026-10-10):** the collapsed "More alerts" row under NOTIFY holds three more pills — "Mint/melt issues", "Version outdated", "Lost NUT04/05" — built by the same `pill()`/`press()` as Goes down/up in `NotifyStrip.tsx` (same `.notify-pill` size, spinner/check slot, 6px gap, on only after the server confirmed). Flags: Dexie `notifyOnMintMeltIssues` / `notifyOnVersionOutdated` / `notifyOnNutLoss` (optional, read via `confirmedMoreNotify`, count only while `notifyConfirmedAt` is set). `setNotifyFlag` always sends all five flags; the server unsubscribes only when all five are off, and the login refresh and `removeWatchedMint` treat any of the five as "subscribed". The server sends the DMs (see backend-api-and-data.md "More alerts" DMs). **Real limits (2026-10-12):** Goes down / Goes up at most one per mint and direction per hour; Mint/melt issues at most one per mint per 12 h; Version outdated and Lost NUT04/05 at most one per mint per 24 h, and only after the condition has been clear for 12 consecutive probes (about an hour); at most 40 DMs per day per subscriber across everything, then one summary DM and the rest dropped. A DM is a fixed text + the mint's host name + a mintradar.org link, never text from the mint. The pills carry no tooltip that states a frequency (only `aria-label`s), so nothing there needed changing; the frequency is stated in the explainer below and (for deletion) the About item; the README only says that alerts are rate-limited and gives no numbers. Since 2026-10-14 an open row also shows `.notify-more-note` (what triggers each alert, at most one message per 12 h for mint/melt and 24 h for the others), built by `moreAlertsNote()` in `src/utils/tooltipTexts.ts`.
- **Explainer** (once, above the grid, hidden for an empty watchlist, 11.5px `--text3`; wording fixed 2026-10-03): "Optional Nostr DMs: one when a watched mint goes down, one when it's back (max once an hour each, 40 a day in total). With any alert on, you also get key and fee changes. Needs a Nostr client with private messages." (Shortened 2026-10-22, Task G2, from a 6-line text at 390 px; the dropped "even if this tab is closed" and "More alerts" clauses are not pinned any more. History: More-alerts clause added 2026-10-12; the key/fee sentence added 2026-10-22, Task G1: `notifyMintChanges` sends those two DMs to every subscriber of the mint with at least one of the five flags on, there is no pill for them, so the text says so. The current text is pinned by `src/__tests__/displayedNumbers.test.ts`, `e2e/notification-copy.spec.ts` and `e2e/watchlist-notify-toggles.spec.ts`.) The server's 60-minute cooldown is per direction (`last_notified_down_at` / `last_notified_up_at`), so it is "one of each per hour", not "one per mint per hour". It can only arrive when the subscription exists, the server has `NOTIFICATION_SERVICE_NSEC` (the client cannot tell) and the user's Nostr app reads NIP-17 from one of the target relays (stored NIP-65 read relays ∪ the server's default list, no kind:10050 lookup) — so no text promises delivery.
- **Copy rule (2026-10-03):** notifications are opt-in, so no string may promise automatic ones. Reworded: both watch-login modals (`MintCard`, `MintDetail`: "…You can then turn on an optional Nostr DM for this mint when it goes offline or comes back online."), the login gate + hint, the empty state, the explainer, the Watchlist meta description ("…optionally get a Nostr DM when one goes offline or comes back online.") and Learn Module 5. The root README (since 2026-10-20 the only README) says DMs "can arrive even with the browser tab closed … delivery is not guaranteed". `index.html` descriptions never promised notifications. `e2e/notification-copy.spec.ts` scans the Watchlist page, gate, empty state, both modals and the meta description for "you'll get / you will get … notif|message|alert", "get notified", "notifies you" and "the moment", and requires "optional" wording in the gate and modals.
- **Notifications are sent ONLY by the server (2026-10-04).** The browser never publishes a DM on its own: the old in-browser hook `useWatchlistNotifications` (called from `Dashboard.tsx`) was removed. It published a NIP-17 DM to the user's own identity (a) when a watched mint's Reliability Score moved 10+ points between two fetches — even with every pill off, which contradicted "optional, off by default" and caused 2–3 unrequested signer approval prompts — and (b) on down/up transitions when a pill was on, duplicating the server's DM (the server has the per-direction hourly cooldown, the browser path had none). Now the only signer use for notifications is the NIP-98 signature of a pill press / the login-time `refreshAllSubscriptions`; there is no score-change message at all. `NOTIFICATION_RELAYS` (fallback relays sent to the server when the user has no NIP-65 read relays) now lives in `notificationSubscription.ts`; the backend keeps its own copy.
- Tests: `e2e/watchlist-notify-toggles.spec.ts`, `src/__tests__/notificationSubscription.test.ts`, `notifyState.test.ts`, `useWatchlistSync.test.ts`; `watchlist-card-action-row.spec.ts` now sweeps the strip's pills.

#### One-time notice for notifications that were switched off (2026-10-03)

- `useLegacyNotifyNotice(pubkey)` (`hooks/useLegacyNotifyNotice.ts`, used by `Watchlist.tsx`) shows `.queued-banner.queued-banner-info.wl-legacy-notice` (`role="status"`, × dismiss, above the explainer and the cards; the `.wl-legacy-notice` override makes the shared banner fill the page column): "Notifications are now confirmed with the server before they show as on. The ones you had turned on before are shown as off. Turn them on again for the mints you want."
- **Who:** `hasLegacyUnconfirmedFlag(entries)` (`utils/notifyState.ts`) = some watched mint has a local flag ON without `notifyConfirmedAt`. Nothing creates such a row any more (`addMint` and `useWatchlistSync` default to off; `setNotifyFlag` writes the flags and `notifyConfirmedAt` in one `update`), so it is only the pre-change population. It is a live Dexie query, so the notice **disappears by itself** once every such mint is re-enabled (confirmed) or removed; it never shows for a new watchlist or for someone who never had a flag on.
- **Dismissal** is stored per account in Dexie `meta` under `legacyNotifyNoticeDismissed:<pubkey>` (same store as `watchlistOwner` and the flags; survives reload and logout; another account's dismissal does not count). Purely local: no request, no signer prompt, no logging.
- Tests: `e2e/watchlist-legacy-notify-notice.spec.ts`, `src/__tests__/notifyState.test.ts`.

#### Removing a watched mint cancels its notifications (2026-10-03)

- Both star handlers (`MintCard`, `MintDetail`) call `removeWatchedMint(url, displayName)` (`core/nostr/removeWatchedMint.ts`) instead of the store's `removeMint`. It reads the Dexie entry, **removes the mint locally first** (never waits for the request), and then — only if a local flag is on (confirmed OR an unconfirmed legacy flag, whose server row the old login sync may have created) or a toggle request for that mint is still running — sends ONE `cancelSubscription(url)` (`/unsubscribe`, one NIP-98 signature from the user's own click, queued behind any running request for the mint via `runExclusive`). Both flags off/unconfirmed-false → no request, no signer prompt. Re-adding a mint starts with both pills off (fresh Dexie row, no `notifyConfirmedAt`).
- **Failure** (network, 429, 5xx, signer declined/unavailable): the mint stays removed and `useWatchlistStore.pushNotice()` queues "Couldn't turn off notifications for <name>. They stop within 30 days." — rendered by `AppShell` as `.queued-banner.queued-banner-info.watchlist-notice` (`role="status"`, × dismiss, max 3 kept; the same banner pattern as the stale-nsec notice, so it shows on whichever page the removal happened). Nothing is logged.
- Not covered (user-initiated removals only): a mint that disappears because the synced kind:10003 list changed on another device, or a logout, does not unsubscribe — those server rows lapse via the 30-day prune.
- Tests: `e2e/watchlist-remove-cancels-notifications.spec.ts` (shared setup in `e2e/fixtures/watchlistNotify.ts`).

#### Watchlist — "Recommended by follows" below the list (2026-10-02)

- **No side column any more.** `.wl-body-two-col` / `.wl-side-col` (380px sticky column, ≤900px stacked) are gone; `.wl-body` is one centred `--dash-chrome-max` column, so `.wl-grid` has the full page width like the Dashboard grid (4 cards per row at 1440 instead of 2).
- **`FollowRecommendations` renders below the grid** (inside `.wl-main-col`, after the pagination sentinel — same position in every state, so the card grid never changes with this data). **Loading → nothing** (the old 3-row skeleton is deleted, no flash of the empty line). **Query error (`isError`) → nothing.** **No recommendations → `.wl-rec-slim`**: one line, `min-height: 44px`, same panel look (`.wl-rec-panel`): label "RECOMMENDED BY FOLLOWS" (`.wl-rec-panel-title`, uppercased in CSS) · `NIP-87` badge · muted 11.5px "None from your follows yet" (`.wl-rec-slim-text`). It wraps (≈62px) only where the three parts can't share a line (phones). **With recommendations** → the same panel with heading + subheader, rows in `.wl-recs-list`, now a `repeat(auto-fill, minmax(260px, 300px))` grid (1 column ≤600px) like `.wl-grid`.
- **Data flow untouched** (`useFollowRecommendations`: kind:3 → kind:38000 on `FOLLOW_RELAYS`, 8s/12s timeouts, 5-min staleTime, UI keeps online + not-yet-watched, max 3). Gotcha: `fetchFollowRecs` swallows relay errors/timeouts into an empty result, so a relay failure still shows the "None from your follows yet" line; only a thrown error (`isError`) hides the section.
- Tests: `e2e/watchlist-recommendations.spec.ts` (empty / with recs / loading / error, identical card layout in both states at 1440/768/390, no overflow at 320–1920; `SHOTS=<dir>` writes screenshots). The error case reroutes the dev-served `useFollowRecommendations.ts` module so `fetchFollowRecs` throws.

#### Watchlist — summary line with status counts (Task W1, 2026-11-03)

- **One muted paragraph** `.wl-summary` (`data-testid="wl-summary"`, `Watchlist.tsx`) sits directly ABOVE the notifications explainer, inside the same column (after the legacy notice, before `.wl-notify-explainer` and the grid; the explainer and the cards keep their order). Plain text: no icon, no tooltip, no link, no `aria-live`, no colours that judge (`--text3`, like the explainer). Font 11.5 px like the explainer, 12 px at 767 px and below (end of `Watchlist.css`). It adds its own height only: the cards keep their sizes and their place relative to each other (e2e measures it at 1440 and 390 px).
- **Text:** "<n> mints watched" (`pluralize`, "1 mint watched") then " · " and one segment for each status that has at least one mint, in this order: "<n> online", "<n> degraded", "<n> offline", "<n> archived" (the words are `mintStatusLabel()` lowercased, not hand-written), and last "<n> not tracked" when some watched URL is not in the known list. Example: "5 mints watched · 4 online · 1 offline".
- **Count rule** (`utils/watchlistSummary.ts`, `watchlistSummary()` / `watchlistSummaryText()`): every watched URL is one card, so `total` = number of watched URLs (ALL of them, not only the 20 cards shown before scrolling; "Showing X of Y" is separate and unchanged). Each URL found in the known list (same exact-URL lookup as the cards) counts under `mintStatus()` (the one status rule: archived, then degraded, then online / offline). A URL that is not in the known list (its card is built from a fallback object without probe data) counts in `total` and `untracked` and in none of the four status counts, so online + degraded + offline + archived + untracked = total, always. (Such a card shows the status word of the fallback, "Offline"; the line says "not tracked" because nothing is known about it.)
- **When it is shown:** only with the normal grid: known list loaded, sync done, watchlist not empty. Not while the skeleton is up (`knownLoading` or `syncStatus === 'pending'`), not while `LoadError` replaces the grid, not for an empty watchlist (the explainer is hidden in the same cases). It is rendered in the same commit as the grid, so nothing moves when it appears. No request, no new data: the watched URLs and the known list the page already has.
- Tests: `src/__tests__/watchlistSummary.test.ts`, `e2e/watchlist-summary.spec.ts`.

#### Watchlist — "Showing X of Y" only when cut short (2026-10-02)

- The footer line (`.wl-showing`, `Watchlist.tsx`) renders only when `showWatchlistCount(shown, total)` (`utils/watchlistCount.ts`) is true: `total > 0 && shown < total`. Complete list → no element at all (no empty block, no spacing). The Watchlist has no filter/search, so this only happens past one 20-card page that has not been scrolled to the end yet. The Dashboard's `.grid-showing-note` is a separate element and unchanged. Tests: `src/__tests__/watchlistCount.test.ts`, `e2e/watchlist-showing-count.spec.ts`.
- **Pagination observer fix (2026-10-03):** the `IntersectionObserver` effect in `Watchlist.tsx` used to depend only on `listKey`. The sentinel `<div>` exists only after the skeleton is gone (`knownLoading || syncStatus === 'pending'`), so a list that arrived from Dexie (or the relay) while the skeleton was still up found no sentinel, and the effect never re-ran once the grid appeared — a watchlist of more than 20 mints stayed at "Showing 20 of N" forever. The deps are now `[listKey, knownLoading, syncStatus, visibleCount]` — `visibleCount` re-creates the observer after every page, because an IntersectionObserver reports only CHANGES and a sentinel that stays in view after a page was appended (browser scroll anchoring) never fired again (seen as an intermittent "Showing 40 of 60" stall). Page size and layout unchanged. Test: `e2e/watchlist-load-more.spec.ts` (60 mints: list from IndexedDB during the sync skeleton, list ready before the known-mints skeleton ends, list from the relay; all 60 cards after scrolling, `.wl-showing` gone).

### Stats board grid (2026-10-15) — current layout, supersedes the grid description in the sections below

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

### Layout shift rule (2026-10-20)


**Lazy route fallbacks (Task X, 2026-10-21).** The footer is part of the layout shift too: when a short fallback ("Loading…") is replaced by a long page, the footer leaves the first screen and counts as a shift (0.104 on `/tools` at 390 x 844, 0.0564 before Task U made the page taller; 0.14 on Mint Detail). `App.tsx` therefore gives Stats, Tools and Mint Detail one `viewportFallback` (`min-height: 100vh`), and Mint Detail's root has `min-height: 100vh / 100dvh` in every state (Task Y M, `card-and-mint-detail-ui.md` "Mint Detail minimum height"; it first was `.mint-detail-pending { min-height: 100vh }`, pending state only). Measured with a layout-shift observer on a production build, 3 loads each (identical every time): `/tools` 390 px 0.104 -> 0, 1440 px 0.003 -> 0.0063 (the footer moves INTO view once: the page is shorter than the viewport there); Mint Detail Overview 390 px 0.178 (with the pending stage) / 0.143 -> 0.0605, 1440 px 0.076 -> 0.060. `/tools` was 0.0564 at `68db837d` (W5a) and `1fbd6c8d` (W7a), 0.104 at `4c44f5e9` (after Task U). What remains on Mint Detail is the About and Get in touch panels, which come with the mint's live `/v1/info` data (description, contacts): their size is the mint's, so it is not reserved. Spec: `e2e/layout-shift-tools-mint.spec.ts` (budgets: `/tools` 0.05 at 390 px and 0.02 at 1440 px, Mint Detail load 0.1, a tab change 0.02); mutation-checked (the Tools fallback back to the short one: 0.104 fails; `.mint-detail-pending` emptied: 0.178 fails).
**Doc pages and Learn modules (review P-C, 2026-11-27).** About, Methodology and For wallets now use the same `viewportFallback`, and `LearnModule.tsx`'s Suspense fallback of the module text has `min-height: 100vh`. Before, the short "Loading…" left "Next, module N" and the footer in the first screen until the lazy chunk arrived: CLS 0.232 on `/learn/cashu-basics` and 0.111 on `/methodology` (Pixel 7, 4x CPU, slow 4G, layout-shift observer on the live site; the font swap was not the cause, the preload and the metric fallback from P2 already covered it).
**Rule: any card whose data arrives later reserves its LOADED height** (a `min-height` in its CSS, taken from a measurement of the loaded state at each breakpoint, never from an estimate), so nothing visible moves when the data lands. A reservation is the smallest loaded height of its width band, so it never exceeds the loaded height by more than a few px and never clips. Spec: `e2e/stats-layout-shift.spec.ts` (every endpoint held in turn, plus "all at once" and "known last": layout shift below 0.02 at 1440, 1024, 768, 390 and 320; the reservations against the loaded heights). Fixture: `e2e/fixtures/statsLayout.ts` (50 online mints, 20 geography rows with a CDN row, 5 software families, 3 risers and 3 fallers, a 30 day trend; `mockStatsEndpoints(page, held)` holds an endpoint until the request reached the mock).

What moved, measured on that fixture before the change (phone: Lighthouse reported 0.247 on the live page; the same page measured 1.08 here):

| What | Why it moved |
|---|---|
| Footer (up to 0.9 at 390 px) | While `/api/stats` is pending the page is a short "Loading…" screen with the footer in view; the board then pushes the footer out of view. The route fallback had the same problem one step earlier. |
| Page header (about 0.02 at 1440, 0.04 at 390) | (History: the loading screen had the short `.stats-header` (59 px) and the loaded page the taller `PageHead`; both are `StatsPageHead` now) (75 to 109 px). React reuses the DOM node, so the board starts 29 to 50 px lower than the waiting block did. |
| Network health index (0.07 to 0.37) | Its card is not rendered until `/api/mints/known` arrives, so row 1 was only as tall as "The network right now" and everything below moved down 90 to 130 px. |
| Left stack (`.stats-stack`) | Top by Reliability Score shows "No data yet" and Software in use shows "No data" while known mints load; the stack grew from 250 to 561 px on a phone. |
| Waiting block width (1440 px) | The full-width "Loading…" block became the centred board (`--dash-chrome-max`), a 58 px sideways move. |

The reservations (all in `Stats.css`, values as `--stats-reserve-*` custom properties on `.stats-page`, one value per width band, minimum of the band):

**Re-measured 2026-11-19 for the phase-5 redesign** (see "Stats, 2026-11-19 redesign (phase 5)" below): board (without the
note) 1424 from 1280, 2125 for 769 to 1279 (at 1024 the Geography card also sets the row: 2157.75 with and without the note, `boardMin` 2157.8; corrected 2026-11-25, the real-date spec had failed since the v9 note left the 7d window on 2026-11-23), 1858 at 768 (the Geography card sets that row, so the note does not add:
`boardMin` 1908.5 in the spec's `LOADED`), 3438 up to 767; Network health 330 from 856, 354 for 769 to 855, 336 at 768, 417
for 418 to 767, 441 up to 417; left stack 722 from 920, 740 for 769 to 919, 637 at 768, 615 for 425 to 767, 632 for 383 to
424, 655 for 333 to 382, 677 for 325 to 332, 695 up to 324. Movers note (text face now): n1 50 up to 331, else 32; n2 50 up
to 398, 32 up to 767, 50 at 768-817, 32 from 818; n3 50 up to 468, 32 up to 767, 50 at 768-957, 32 at 958-1279, 50 from
1280; n4 50 up to 537, 32 up to 767, 50 at 768-1095, 32 at 1096-1279, 50 from 1280; n5 68 up to 334, 50 up to 614, 32 up to
767, 50 at 768-1233, 32 at 1234-1279, 50 from 1280. The table below is the 2026-11-18 state.

**Re-measured 2026-11-18** (MintRadar Sans, 12px text floor; see `design-palette-and-chrome.md`, "Type change"): every value below and the movers note table. The movers note is 12px at every width now (one line 32 px, two 50 px, three 68 px); the new edges are in the `Stats.css` comment and `NOTE_HEIGHTS`. Measured with the real date (a pinned future date makes the fixture's mints stale, so Top by Reliability Score shows "No data yet" and the stack is ~175 px short) and with the reservations switched off (`min-height: 0 !important` on the stack and the NHI box), sweeping 1600 to 320 px in 1 px steps on one loaded page; fresh loads at nine widths gave the same numbers. Also from that day: the now-panel figures are 2 x 2 at 769-1023 px and the geography list is one column below 360 px.

| Block | Rule | Values (px) by width |
|---|---|---|
| Page header | none since Task D3b: the loading and error screens render the same `StatsPageHead` as the loaded page | since the 2026-11-19 page header (28px title, 16px description, no radar motif): 104.8 at 320 and 390, 93.6 at 768, 1024 and 1440 (not swept by width; before: 96 up to 518, 75 for 519 to 640, 109 for 641 to 670, 88 from 671) |
| Waiting block | `.stats-loading { min-height }` (becomes the board in place; also takes the board's max width and centring) | 2731 up to 767, 1658 at 768, 1869 for 769 to 1279, 1385 from 1280 (keeps the footer below the fold) |
| Network health index | `.stats-board-grid::before { grid-area: nhi; min-height }` (an empty box: the card does not exist before its data does; the card later sits in the same area) | 181 up to 767, 274 at 768, 355 for 769 to 999, 332 for 1000 to 1263, 309 for 1264 to 1279, 368 from 1280 |
| Left stack | `.stats-stack { min-height }` = Top by Reliability Score + Software in use + gap | 619 up to 327, 602 for 328 to 349, 584 for 350 to 357, 562 for 358 to 407, 539 for 408 to 449, 522 for 450 to 767, 562 at 768, 663 for 769 to 919, 645 from 920 |

Also: the `/stats` route fallback (`statsFallback` in `App.tsx`) is as tall as the viewport (`min-height: 100vh`), because the footer must be below the fold from the first painted frame. It has no `.stats-*` classes: `Stats.css` is in the lazy chunk and is not loaded while the fallback shows. Since Task D3b (2026-10-22) it paints the page header (`StatsPageHead`, `src/components/stats/StatsPageHead.tsx`, not lazy, no data: the single source of the title and the description) and a "Loading…" note with the box of `.stats-loading`; the loading, error and loaded states of Stats.tsx render the same component, so the header never changes text or height. Local 150 ms / 1.6 Mbit/s / CPU 4x, median of 3: `/stats` LCP 2592 -> 2184 ms (3344 ms before Recharts went lazy). Pinned by `e2e/stats-header-first.spec.ts`.

Result (same fixture, worst case of every endpoint held 1.5 s, all released at once, known last): layout shift 0.0000 to 0.0019 at 1440, 1280, 1024, 768, 390 and 320 px; the document height and the boxes of the main cards after loading are unchanged (0 px, at most 0.3 px). A reserved block with nothing to fill it (known mints fail: no Network health index) leaves an empty area of its reserved height.

**How to re-measure** (after a change to a card, a font, the header text or the breakpoints; the spec's `LOADED` table fails by name and band when the loaded page drifted):
1. A scratch Playwright script OUTSIDE the repo (a folder with a `node_modules` symlink to the app's, a config whose `webServer` is `npm run dev` with `cwd` the app and `reuseExistingServer: true`), importing `mockStatsEndpoints` from `e2e/fixtures/statsLayout.ts`.
2. Layout shift: an init script with `new PerformanceObserver(...).observe({ type: 'layout-shift', buffered: true })` (skip `hadRecentInput`), keep `value` and `sources` (node, previous and current rect), `takeRecords()` before reading.
3. Per viewport (and for a width sweep 320 to 1600 in steps of 10, then 1 px steps around every change) and per held endpoint: hold the endpoint, wait until `gate.reached`, wait 1.5 s, release, wait for `networkQuiet` and `layoutReady`, read the shift total and its sources; for the loaded heights read `.page-head`, `.stats-nhi-panel`, `.stats-stack` and `.stats-board-grid`, for the waiting state `.stats-header` and `.stats-loading` with everything held.
4. Set each `--stats-reserve-*` value to the smallest loaded height of its band (a band ends where the loaded height changes), update `LOADED` in the spec, and run the spec. Rects of a layout-shift source are clipped to the viewport (a card that moves out of view reports `[0, 0, 0, 0]`), so read heights from `getBoundingClientRect`, not from the sources.

**Movers note reservation (2026-10-21, refined the same day).** The muted methodology note under the movers (see "Movers note" below) makes the board taller. Stats.tsx adds `has-movers-note` and `movers-note-n<1|2|3|4>` (number of changes in the window, capped at 4) to `.stats-page` from the SAME condition that shows the note (`moversMethodologyNote(methodologyChangesInWindow(selected window)) !== ''`, so it follows the real date and the 7d/30d toggle). Stats.css turns that into `--stats-reserve-note`, the note's REAL height (8 px margin + 6 px padding + lines), added to `.stats-loading` (the waiting block, always the default 7d window) and to the movers card's `min-height` (280 / 240 px at 768 px and below). The note is part of the first paint of the board (it depends on date and period, not on data). The note is 12 px at 767 px and below (phone text floor, `e2e/mobile-polish.spec.ts`; it was 11.5 px and failed there) and 11.5 px above. Values measured at every width 320 to 1600 px (1 px steps) for 1 to 5 changes: one line 31.25 px (768 px and up) / 32 px (phones), two lines 48.5 px / 50 px, three lines 65.75 px (5 changes at 768 to 807 px) and 68 px (phones). **Re-measured 2026-10-28 with methodology v6.** **Re-measured 2026-11-15 with methodology v9:** n1 to n3 unchanged (same text lengths); n4 (`28 Oct (v6)` to `15 Nov (v9)`, one character longer) is 68 px up to 365 px, 50 px up to 646 px, 32 px up to 767 px; n5 (`27 Oct (v5)` to `(v9)`, two characters longer) is 50 px up to 737 px and 32 px at 738 to 767 px; the other ranges are unchanged. `NOTE_CASES` pins new dates for the v9 texts (no change in the 30d window from 2026-12-16). A window always holds the NEWEST changes, so the change log can produce only ONE text per count: n1 `28 Oct (v6)`, n2 `27 Oct (v5), 28 Oct (v6)`, n3 `21 Oct (v4)` to `(v6)`, n4 `9 Oct (v3)` to `(v6)`, n5 `8 Oct (v2)` to `(v6)` (the 30d window holds all five until 7 Nov). Where the line count flips: n1 wraps up to 372 px; n2 up to 456 px, at 768 to 933 px and from 1280 px; n3 up to 547 px, at 768 to 1115 px and from 1280 px; n4 three lines up to 358 px, two up to 639 px and from 768 px; n5 three lines up to 393 px, two up to 723 px, three at 768 to 807 px, two from 808 px. The table is pinned in `e2e/stats-layout-shift.spec.ts` (`NOTE_HEIGHTS`, one pinned date per count in `NOTE_CASES`) and the CSS comment in `Stats.css`. Stats.tsx caps the class at `n5`. **Rule: every new `METHODOLOGY_CHANGES` entry changes these texts, so it needs a new measurement** (version 6 shipped without one and the 30d view, then also the 7d default, shifted; fixed the same day). **Note above the rows (2026-11-15):** moving the note did not change what it adds to the card (box + 8 px): its 8 px top margin collapses into the head's margin and a per-breakpoint bottom margin (-2 px up to 768 px, -8 px at 769 to 1279 px, +8 px from 1280 px, where the rows wrapper is a grid and the Risers label's margin stays inside it) completes the sum; the loaded board heights were checked equal to main at 390 / 768 / 1024 / 1440 px, so the tables above still hold. Measure with a scratch Playwright spec that pins a date per count, opens `/stats`, clicks 30d and reads `.stats-movers-note` height + margin-top while resizing 320 to 1600 px (not committed).

Mutation-checked: removing the stack's `min-height` fails the reserved-heights test at every width and the "stack and the cards after it already stand where they will" test at 768 px and below; doubling it fails "loaded stack" at every width. (The shift limit alone does not catch the stack: on desktop the row is held by NUT coverage, on a phone the stack's own growth happens below the first screen; the height assertions do.)

### Recharts loads when the chart is drawn (Task D3b, 2026-10-22)

`ReliabilityTrendChart.tsx` (card body, `ReliabilityTrendView`) no longer imports Recharts. The chart itself is `ReliabilityTrendPlot.tsx`, loaded with `React.lazy` inside a `Suspense` whose fallback is the loading note, in the fixed 120 px `.stats-trend-body`, so nothing moves when it lands. The Stats route chunk therefore does not pull `vendor-charts` (~99 kB gzip): `/stats` LCP 3344 -> 2592 ms (local 150 ms / 1.6 Mbit/s / CPU 4x, median of 3). The chart appears later than before (it is fetched once the trend data has arrived). The Stats-tab warm-up and `/` no longer download `vendor-charts`. Pinned by `src/__tests__/statsChartLazy.test.ts`. Mint Detail (`MintDetailHistoryChart`) and the Compare modal keep their own recharts imports.

### Stats idle warm-up starts after the mint list (Task P2 part 2, 2026-10-21)

`AppShell` warms the Stats page (lazy chunk + `/api/stats`; Recharts is no longer part of it since Task D3b) in an idle moment so a first click without a hover finds it loaded. It used to start at app start, in the same seconds in which `/` downloads the mint list and the icons. Now `scheduleStatsWarmup()` (`src/core/mint/prefetch.ts`) waits until the `['mints-known']` query (`KNOWN_MINTS_QUERY_KEY`) has settled (data or error), then one painted frame (the cards are in the DOM), then `requestIdleCallback`. It runs once per session. If nothing ever asks for the list (About, Methodology, ...) it starts after `STATS_WARMUP_FALLBACK_MS` (5 s); while the list is being fetched it waits however long that takes.

**`/stats` itself is not skipped and does not wait** (`waitForList = false`): the task text suggested skipping it there, but the warm-up on `/stats` fetches `/api/stats` in parallel with the lazy chunk, and skipping it made the Stats LCP ~200 ms later (3144 -> 3352 ms, local 150 ms / 1.6 Mbit/s / CPU 4x). The hover/focus/touch warm-up of the Stats tab is unchanged. Pinned by `src/__tests__/statsWarmup.test.ts` and `e2e/stats-prefetch-order.spec.ts` (nothing of Stats is requested while the list is held at the mock; chunk and data start after the first `.mint-card`; hover still warms at once; fallback on `/about`; `/stats` not delayed). Because the warm-up now happens later (after the list), a spec that asserts "nothing is requested" on a page that reads the list has to let it finish first: `payment-request.spec.ts` (decoding sends nothing) waits for the `/api/stats` request and `networkQuiet` before it starts watching. After Part 1 the lab order on `/` was already "card first" by accident of main-thread load; with a slower list API (+1.5 s) the old code started the chunk before the cards (2050 vs 2985 ms), the new code after them (2967 vs 2759 ms, and the cards arrive ~226 ms earlier).

### Methodology markers, modal populations, hints (W5a, 2026-10-20)

- **Methodology marker on the Reliability Score trend.** `ReliabilityTrendChart` draws a thin dashed copper vertical line (`ReferenceLine`, class `stats-trend-marker`) with a `v<N>` label at each `METHODOLOGY_CHANGES` entry whose date lies inside the shown data (30d and 90d). Entry 0 (the initial formula, v1) is not a change and is never marked. The line sits on the first data date on or after the change date. Logic in `src/utils/methodologyMarkers.ts` (`trendMarkers`, `placeMarkerLabels`: a label goes right of its line, or left of it when a line follows closely (so the labels read in the order of their lines) or the plot edge or another label is in the way, and drops one 12 px row when both sides are taken, so two adjacent days (v2 8 Oct, v3 9 Oct) never overlap). It is plain SVG inside the existing chart: the X ticks, the reserved heights and the card layout are unchanged. Text alternative: a `.sr-only` line in `.stats-trend-body` ("Methodology changed to v3 on 9 Oct."), one sentence per marker. Specs: `src/__tests__/methodologyMarkers.test.ts`, `e2e/stats-methodology-marker.spec.ts` (1440/768/390/320 px, 30d and 90d).
- **Movers note.** On the 7d view only (since 2026-11-26, owner: on 30d it listed five changes in one long line, so the
  30d view never shows it and reserves no space for it). When the 7-day window (ending now, UTC dates) contains a methodology change, the panel's `note` slot (under the panel head, ABOVE the Risers list since 2026-11-15 so it is read before the deltas it explains; it was the `footer` slot under the Fallers; `role="note"`) shows one muted line (`.stats-movers-note`, 11.5 px mono `--text3`, same as `.stats-movers-empty`; both are 12 px at 767 px and below, the empty line since Task X: `e2e/mobile-polish.spec.ts` route `stats-no-movers` scans the Stats page with empty movers): "Includes a methodology change on 9 Oct (v3)." or, for several, "Includes methodology changes on 8 Oct (v2), 9 Oct (v3).".
- **Cards and their modals count the same mints.** The cards count ONLINE mints (NUT coverage via `/api/stats` `nutAdoption`, Software in use and Geographic distribution from the online known mints), but the modals behind them listed offline mints too (35 vs 32, Nutshell 0.21.0 11 vs 14, CDN 16 vs 18). The NUT coverage modal (`nutModalMints`), the Software in use mint list (`drilledMints`) and the Geographic modal (`cityMints`) now filter `online === true`, and each shows the muted footnote "Offline mints are not counted." (`.nut-modal-note`). The footer still reads "N online · 0 offline". The "Other locations" modal and the version list already counted online mints. A new card/modal pair must filter the same population as its card.
- **Hints must match the click.** The Software in use card says "Click for versions" (it said "Click to filter", but the click opens the version breakdown). The other hints on `/stats` ("Click a row to list them" on NUT coverage) were checked and are right.

### Reliability Score trend: axis and loading (2026-10-16)

Code: `src/components/stats/ReliabilityTrendChart.tsx` (chart + card body), `src/utils/trendTicks.ts` (tick choice), `src/hooks/useReliabilityTrend.ts` (query + prefetch). Specs: `src/__tests__/trendTicks.test.ts`, `src/__tests__/reliabilityTrendLoading.test.tsx`, `e2e/stats-trend-axis.spec.ts` (fixture `e2e/fixtures/trendSeries.ts`). The Y axis (0 to 100), the tooltip, the summary line and the data are unchanged.

- **X axis rule.** Ticks are chosen BY DATE, not by index: the newest data date minus multiples of a step of 7, 14, 21 or 28 days. The step is the smallest of these that leaves at least 64 px between neighbouring labels at the current chart width (the first-to-last-point span, container width minus 36 px; recomputed on resize through `ResponsiveContainer onResize`). If even 28 days is tighter than 64 px, 28 is used. The newest date is always the last tick. The label is the short format ("16 Oct"); when the ticks cross a calendar year, the first label of the new year also shows it ("1 Jan 2027"). The last label is right aligned (`textAnchor: end`) so it ends at the chart edge, the label of the oldest point (when it is a tick) is left aligned, the others are centred. **Desktop is denser (above 768 px, `useIsMobile`):** steps 2, 3, 7, 14 or 28 days and a 56 px minimum (`DESKTOP_TREND_TICK_STEPS`, `DESKTOP_TREND_TICK_MIN_SPACING`), because a wide chart with the mobile rule got big gaps. Expected at 1440 px: 30d every 3 days (10 labels), 90d weekly (13); mobile (768 px and below) uses 7/14/21/28 and 64 px: 390 px 5 labels in BOTH periods (90d every 21 days, added 2026-10-16 so a phone shows the same count in 30d and 90d), 768 px 30d 5, 90d 7; 320 px 3 and 4.
- **Categorical axis, nearest point.** The chart is categorical (`dataKey="date"`, one point per day, evenly spaced). `XAxis ticks={dates} interval={0}` takes values that exist in the data, so each target date is mapped to the NEAREST data point; with a gap in the series two targets can land on one point (deduped, spacing measured between the chosen points). A series shorter than the step shows only the newest date. Known edge: a "1 Jan 2027" label next to the right-aligned last label has less than 8 px of gap at exactly 64 px spacing (not hit by 30d/90d at the tested widths).
- **Custom tick.** A function tick does not receive the `tick` styles of the axis: the font (9 px mono, `--text3`) is applied in the component (`AXIS_TICK`).
- **Loading rule.** `useReliabilityTrend` uses `placeholderData: keepPreviousData`. While the other period loads, the previous chart stays in the DOM, dimmed (`.stats-trend-body.is-pending`: opacity 0.5, `pointer-events: none`, `aria-busy`), and the toggle already shows the requested period as active (`trendDays` is component state, not query data). The summary line names the period of the data on screen (`periodDays` of the response), so "90d High" never shows 30d numbers. First load with nothing to show: the existing `LoadingNote`. **"No data yet" only for a SUCCESSFUL response with an empty `trend`.** A failed request shows `LoadError` (same sentence as the page-level statistics error, Try again refetches); before this change the chart had no error state and a failed request showed "No data yet". The card body keeps its reserved 120 px (and the card its min-height) in every state.
- **Cause of the old flash.** The query key includes the period and had no placeholder data, so after a click `data` was `undefined` until the response arrived, and `!trendData` rendered "No data yet" for the full request time.
- **Prefetch decision: yes.** The 90d response is about 90 rows, about 3.9 KB raw and 0.5 KB gzipped (measured on a 90-row payload of the endpoint's shape; the endpoint has no cache header). It is below the 20 KB bar, so after the first SUCCESSFUL load the other period is prefetched once when the browser is idle (`requestIdleCallback`, `setTimeout` fallback) with `retry: false`. A failed first load never prefetches. `staleTime` is 10 minutes, so switching back and forth issues no request.
- **Server side time (measured 2026-10-16, fixed the same day).** `EXPLAIN (ANALYZE, BUFFERS)` on production: the 90d aggregate was a Seq Scan over 1.34 M of 1.57 M rows, 1308 ms; 30d 683 ms; `MIN(checked_at)` 326 ms (parallel seq scan); `mint_history` 526 MB. No index helps (the 90d window is 85% of the table; all indexes lead with `url`). The 2 to 3 s the owner saw was this scan under load. Fix (backend, `index.ts`): each period is cached in process for 10 minutes (`Cache-Control: public, max-age=600`, strong ETag, same shape as reliability-movers), concurrent misses share one query pair, both periods are computed at startup and refreshed every 9 minutes (`setInterval`, `unref`), so a visitor normally never pays for the scan; an error answers 500 and is not cached. Tests: `backend/src/__tests__/integration/reliability-trend.test.ts`, `cache-headers.test.ts`. A rollup table is the next step only if the table grows far beyond 90 days of probes.

### Stats Page Layout (as of 2026-09-12, commits `f4e92ec`/`c3523db` — supersedes the old 3-column `.stats-cards-grid`-only layout below)

**`.stats-hero-grid`** — an always-2-column grid (`grid-template-columns: 1fr 1fr`, 1 column at
≤768px), holding exactly 4 panels in DOM order **Software in Use → Most Reliable → Geographic
Distribution → Network Health Index** (this order is also the mobile single-column stack order —
reordering the JSX reorders both, there's no separate mobile-only rule). `align-items: stretch` so
each row's two panels match the taller one's height. Each panel title carries a small muted
**icon well** (`.stats-panel-icon`, green/orange/gray — same recipe as Dashboard's `.stat-icon`):
`IcSwLayers` (gray) for Software in Use, `IcShield` (green) for Most Reliable, `IcGeoGlobe` (gray)
for Geographic Distribution, `IcHealthPulse` (orange) for Network Health Index. Most Reliable rows
also show the mint's city when `serverLocation` is already known (no new data source). This
replaced the older `.stats-left-col` (Software + Geo, 2 cols) / `.stats-right-col` (Most Reliable +
Reliability Score Trend stacked, `grid-row: span 2`) split described lower in this section, which was a
4-across row at the top of the page — the "Network Health Index — final layout" history below is
now itself superseded (NHI moved out of `.stats-right-col` into this hero grid).

- **`.stats-cards-grid`** (below the hero grid, unchanged in kind but now holds fewer panels) —
  4-column grid (2 cols ≤1300px, 1 col ≤768px) holding **only** NUT Coverage Across the Network
  (`grid-column: span 3`, 2 cols ≤1300px), Reliability Score Movers (`span 1`), and Reliability Score Trend
  (always full width `1 / -1`). The 2×2 hero panels moved out of this grid entirely into
  `.stats-hero-grid` above.
- **Software in Use subtitle (`c3523db`):** "Behind current release" → **"% of tracked mints
  behind latest release"**, shown under the panel title. **Replaced 2026-10-09:** the bar is now
  **"Tracked mints running outdated software"** — the share (`swFreshnessSummary.pct`) of the
  Nutshell / cdk-mintd mints that are OUTDATED (two or more minor versions behind the newest stable
  release of their software, `shared/versionRule.ts`); other software is not in the denominator. The (i) tooltip says exactly that.
- **Network Health Index donut (`c3523db`):** desktop gauge enlarged **84px → 112px** (~1.33x,
  filling empty space the panel already had next to the legend); number font scaled to match.
  Legend position, breakdown-bar placement, mobile gauge size, and the score formula are
  unchanged. Uses the shared `reliabilityDonutArc()` geometry helper — see that section above.

#### Network Health Index — pre-hero-grid layout history (commit 92c28d8, several iterations; superseded 2026-09-12 by the `.stats-hero-grid` restructure above)

Before the 2×2 hero grid, NHI went through multiple repositioning attempts:
- Landed in its own panel in `.stats-right-col`, stacked between "Most Reliable" and "Reliability Score
  Trend" — not merged with either.
- **Rejected earlier attempt:** living inside the left 3-column block alongside Software in Use +
  Geographic Distribution. Reverted.
- Card format (horizontal — ring on the left, badge on the right) and `align-items: start`/
  `stretch` reasoning carried forward into the current hero-grid panel.

**Lesson learned:** when a layout "looks different" or "looks empty" mid-iteration, ask immediately for a `getComputedStyle`/pixel probe instead of judging from a screenshot — visual estimation on this task burned several unnecessary rounds before the probe was requested.

#### Stats widgets — 2026-09-08 changes (commits `f2b25ff` / `781617d`)

- **`displayName()` everywhere** (`f2b25ff`) — Most Reliable, Reliability Score Movers, software
  drilldown, geo modal and NUT-support modal now render mint titles via the shared
  `displayName()` denylist fallback instead of raw `info.name`, so `"Cashu mint"` etc. fall
  back to the hostname (matches the Dashboard cards).
- **Header tile subtitles** (`f2b25ff`) — "Mints Tracked"/"Online Now" get "all known"/"of all
  known"; median latency notes "from Nuremberg". Avg mint uptime subtitle: `f2b25ff` set it to
  "across all known (offline pulls it down)"; `781617d` trimmed the parenthetical → **"across
  all known"**.
- **NHI "Online mints" row tooltip** (`f2b25ff`) — now explicitly says `"<n>/30 are NHI points
  (this row is 30% of the index), not <n> mints online. Dashboard listed/online counts are a
  different set."` so it can't be confused with the Dashboard's online headcount. The
  panel-level ⓘ makes the same point.
  **Superseded 2026-10-14:** the wording is now generated by `nhiOnlineRowText()` (see "Network Health
  Index definition and tooltip texts" at the end of this file); the "Dashboard default grid" claim
  was wrong and is gone.
- **Most Reliable panel opens on the Reliability tab (2026-10-07)** — `reliableTab` default is `'reliability'` ("Top Reliability Score"); the Uptime tab ("Top Uptime · 7D") is one click away. Tab order and labels unchanged.
- **Most Reliable list excludes `isTestMint()`** (`781617d`) — `top5ByUptime` filters them out.
  (An earlier pass, `f2b25ff`, only *badged* them here; `781617d` actually excludes them from
  the Reliable list.) **Superseded 2026-09-19 (audit run-3 MEDIUM finding):** the Reliability tab
  (`top5ByReliability`) previously had **no test-mint exclusion at all** — a gap versus both
  `top5ByUptime` above and the backend's own `top5ByReliabilityScore` (`backend/src/index.ts`, which
  always had `!isTestMint()`). `top5ByReliability` now filters `!isTestMint(m.url)` too, and the
  🧪 Test badge that used to render in its row markup was removed as dead code (it can never
  fire once test mints are filtered out of the list feeding it). See "Recommendation-surface
  minimum age gate" below for the companion fix landed in the same pass.
- **Geographic Distribution — "CDN / anycast" bucket** (`781617d`) — `normalizeGeoLoc()` +
  `CDN_BUCKET` in `src/utils/geoDistribution.ts`: a `serverLocation` matching
  `cloudflare|cdn|aws|amazon|anycast|akamai|fastly|gcp|google cloud|azure|edgecast|bunny|stackpath|cloudfront`
  (case-insensitive) collapses to one **"CDN / anycast"** row (counts merged in
  `computeGeoDistribution`; `Stats.geoLabel` + the `cityMints` modal filter also normalize).
  **The GeoIP lookup / backend is unchanged** — this is display/aggregation only.
- **Movers + Most Reliable rows** (`781617d`) — the hostname subtitle `<div>` is omitted when
  `displayName === hostname` (same rule as the mint cards).
- **Movers exclude test mints (2026-10-09):** `computeReliabilityMovers()` (`backend/src/reliabilityMovers.ts`) drops every mint for which `isTestMint(url)` (`backend/src/testMints.ts`, the same manual list as the `/api/stats` leaderboards) is true BEFORE the threshold and the top-3 cut, in both windows (7d, 30d), so a test mint never takes a slot from the next mint. The filter is server-side only (the panel renders what the endpoint returns); stored scores and the rollup are untouched. The panel's `.stats-panel-desc` reads "Test mints are not included." (shortened 2026-10-17; the title already says what the panel shows) The backend list is a manual mirror of `src/constants/testMints.ts`; `src/__tests__/sharedModules.test.ts` fails when the two drift.
- **Audit-source note under Reliability Score movers — REMOVED 2026-10-09 on request** (the "How scoring works" link, `auditSourceSwitch.ts`, its tests, `.stats-movers-note`). `ReliabilityMoversPanel` keeps its optional `footer` prop, unused. Same day: the Uptime tab title is "Top uptime" (no "· 7D"); the Network health ⓘ tooltip opens downward, anchored left (the tooltip itself was removed 2026-10-14, see mobile-and-tooltips.md); compact breakdown rows and the legend use larger type.
- **Software in Use panel** (`781617d`) — "Running outdated or older versions" →
  "Behind current release" + a `.stats-sw-behind-info` (i): "we compare the version each
  mint reports to the latest known release for that implementation — not a CVE or security
  score." **Superseded 2026-09-12 (`c3523db`):** the subtitle text itself was changed again, to
  **"% of tracked mints behind latest release"** — see "Stats Page Layout" above. The (i)
  tooltip content and the old 75% rank-based formula were replaced on 2026-10-09 (see above).
- Tests: `e2e/stats-widgets.spec.ts`, `e2e/stats-nhi-gauge.spec.ts`,
  `src/__tests__/geoDistribution.test.ts` (`normalizeGeoLoc`).

### Mint counts — single helper, archived included (2026-09-30)

**Supersedes the "archived excluded" rule and the "Online X/Y (Y = non-degraded)" wording below.**
`src/utils/mintCounts.ts` (`trackedCount`, `onlineCount`, `isPoolHidden`, `hiddenByDefaultCount`;
tests `src/__tests__/mintCounts.test.ts`, `e2e/mint-counts.spec.ts`) is the one definition used by
Dashboard and Stats. **"Tracked" = every mint in the DB, archived included** (= `/api/stats` `totalMints`
= `/api/mints/known` length; the public API is unchanged and the UI says what it says).
- Dashboard header: `<online> online mints` · `<tracked> tracked mints` (both counts show an em dash while `/api/mints/known` is pending, never 0); grid footer
  "Showing X of <tracked>" (the Filters panel shows the same numbers on its "Show X of <tracked>" button, for the draft); Stats "Mints Tracked" / "Online Now" use the same helper.
- Counts in visible text go through `pluralize(count, noun)` (`src/utils/plural.ts`): "1 mint hidden", "2 mints hidden"; never write `{n} mints` by hand where `n` can be 1.
- Banner "N mints hidden (offline 24h+)": N = mints the default view hides, computed from the Status radio
  only (online → every non-online mint: degraded + archived + <24h offline; all → nothing (2026-10-01: All = every tracked mint, "Show 76 of 76", no banner);
  offline → banner hidden). The wording "(offline 24h+)" is deliberately kept although the set also holds
  <24h-offline mints; the degraded rule is untouched. Reliability slider / Hide test mints / search never change N.
- **Show now reveals ALL hidden mints** (was: degraded only), so the footer reads "Showing <tracked> of <tracked>".
  Archived cards then appear in the grid with no "Archived" label. Status=Offline also includes archived mints.
- Compare candidates and Watchlist recommendations filter `online === true`, so archived mints never enter them.

### Dashboard Mint Count Distinction (deliberate product decision — 2026-06-20; partly superseded, see above)

The Dashboard stat bar intentionally shows TWO different denominators that represent TWO different concepts:

- **"ONLINE MINTS X/Y" denominator** — "active" mints only (excludes mints that have been offline for 24h+, which are hidden from the grid by default behind a "N mints hidden (offline 24h+) — Show" toggle). Matches what's visible in the grid.
- **"KNOWN MINTS"** — absolute total mint count across the whole system (same source as Stats page "MINTS TRACKED", same as `rows.length` from `/api/stats`). Includes long-offline mints.

These are intentionally different numbers (e.g. "ONLINE MINTS 50/69" vs "ALL KNOWN 88"). "Online X/Y" (Y = non-degraded) and "All Known" (the full set) are still a deliberate distinction — do NOT "fix" that.

The grid's default behavior of hiding 24h+ offline mints is intentional decluttering. The footer shows: "Showing X of N" (`.grid-showing-note`) + a separate "N mints hidden (offline 24h+) — Show" note.

**Single source of truth for the total (2026-09-08, commit `03f1aeb`):** the Dashboard used to
merge `useNostrMints()` — a *live client-side* kind:38172 discovery query — into `allMints` and
the footer total, which produced a real mismatch (**footer "of 102" vs "All Known" tile / Stats
"94"**). Those extra URLs were raw Nostr announcements the backend had **rejected** via
`isValidCashuMint()` in `/api/mints/discover` — not tracked mints. `useNostrMints` was removed
from Dashboard entirely (`useNostrDiscovery()`, which POSTs new URLs to `/api/mints/discover`
for backend validation, stays). Now **`knownTotal = knownMintsData?.length ?? 0`** is the one
number behind the "All Known" tile *and* the grid footer's "of N" — and it already equals
`/api/stats.totalMints` server-side (both are an unfiltered `SELECT … FROM mints`, locked by
`integration/known-count-consistency.test.ts`). The footer now always reads "Showing `<shown>`
of `<knownTotal>`" regardless of filters/hiding. `useNostrMints.ts` / `mintDiscovery.ts` are now
a dead chain (left in place, not deleted).

#### Dashboard filter bugs (fixed)
Historical, no longer describes the current code: moved to `docs/claude/archive/stats-dashboard-watchlist-ui.md`.

#### Dashboard controls row (2026-09-05)

- **"Most reviewed" sort** — a 5th sort button (`sortBy: 'reviewCount'`), placed before
  Rating, ordering mints by `reviewCount` descending; mints with `reviewCount` 0 or `null`
  always sort last regardless of direction toggle. Same `reviewCount ?? 0`-last convention
  used for tie-breaking as the Rating sort (see "Rating sort uses a weighted/Bayesian
  rating" and the 2026-10-09 confidence-adjusted change in reviews-and-nostr.md). e2e coverage in `e2e/dashboard.spec.ts`.
- **Floating controls row** — the single shared border+background box that used to wrap
  search/Filters/sort/view-toggle/Submit-mint as one bar was removed. Each control group now
  floats independently with its own border/background (`.search-input`, `.filter-btn`,
  `.sort-segment`, `.view-toggle`, `.submit-btn`, `.reset-filters-btn` (was `.refresh-btn`)), matching the `.stat-card`
  row's visual pattern above it — `.dashboard-controls` itself carries no border/background
  anymore.
- **New `900px` breakpoint** (separate from the general `768px` one) — adding the 5th sort
  button meant the row no longer fit on one line as far up as ~900px; above 768px the
  search+Filters pairing is still desktop-style, so this breakpoint only wraps the row and
  shrinks the sort buttons rather than restructuring search/Filters like the 768px block does.
- **Search + Filters one row on phones (2026-09-30):** at ≤768px `.controls-search-line` is a nowrap flex row; search takes leftover width (`min-width: 140px`), Filters stays content-sized with its label. Applies at 320px too. Watchlist does not share this toolbar. 901–1000px rule unchanged.
- **Stats hero notes (2026-09-30):** `.stats-metrics .stat-note` may wrap so "of all known" / "active mints" / "from Nuremberg" stay inside the tile when the five-up row shrinks (~1140px). Labels and counts unchanged.

#### Dashboard filter panel — Mint age removed (2026-09-08, commit `c02bdac`)
Historical, no longer describes the current code: moved to `docs/claude/archive/stats-dashboard-watchlist-ui.md`.

#### Dashboard unit filter (2026-10-01)

Filters panel has a multi-select **Unit** chip group (SAT / USD / EUR, `.filter-unit-chip` + `.filter-seg-opt`, `aria-pressed`; 44px hit area on touch — see "Filters panel layout" below). `FilterState.units` (default `[]`) follows the same draft → Apply / Reset / filter-badge (+1 when non-empty) / dismissible "Unit: …" tag / "Show N of M" button pattern as Reliability; the hidden-mints banner stays Status-only. Helpers are pure and live in `src/utils/unitFilter.ts`: `mintMatchesUnits` (empty = no filtering; a mint passes if it advertises ≥1 selected unit, case-insensitive on `KnownMint.units`; `null`/other units like `msat` never match an active filter), `parseUnitParam`/`buildUnitParam`. URL: `?unit=sat,usd` — whitelist `sat|usd|eur`, case-insensitive on read, canonical order + de-duplicated on write, param omitted when empty. Live data 2026-10-01 (76 mints): sat 60, usd 7, eur 1, msat 1, `units: null` 16 (units not yet probed); no `auth`. Best Mint wizard (`Tools.tsx`) derives its unit list independently from online mints' raw units and is unchanged. Tests: `src/__tests__/unitFilter.test.ts`, `e2e/dashboard-unit-filter.spec.ts`.

**Why mints vanish under a Unit filter (2026-10-02):** (1) the "UNIT" label used to carry an `InfoTooltip` explaining that mints with unknown or non-SAT/USD/EUR units are hidden; **removed 2026-10-28 (F1)** — the label is plain text (`.filter-unit-tip`, `.filter-field-labelcell` and `UNIT_FILTER_TEXT` are gone), the explanation lives on in the footer note below. (2) `UnitHiddenNote` appends a muted `· N hidden: units unknown | other units | units unknown or other` to the existing "Showing X of Y" line (grid + list) only while a unit is selected and N > 0. N = mints that pass every *other* filter (Status, Reliability, test-mints, text search) but have `units` null/empty ("unknown") or no SAT/USD/EUR at all ("other", e.g. msat). A mint that is merely on another of the three units (USD while SAT is selected) is ordinary filtering and not counted. Computed in `Dashboard.tsx` (`unitExcluded` memo, one extra `applyFilters` pass) via `countUnitHidden`/`unitHiddenNote` in `unitFilter.ts`. Filter logic, URL params and the "Show N of M" button untouched. (Panel heights quoted here are from before F1; see "Filters panel layout".)

#### Dashboard method filter (2026-10-27)

Filters panel has a single-select **Method** chip group (`.filter-method-chip`, `data-method`, `aria-pressed`; a second click on the selected chip clears it), placed after Unit and before the Reliability slider. The options are bolt11, bolt12 and onchain only (`FILTER_METHODS`, owner 2026-11-28: a mint's own methods such as paypal, venmo, issuance, transfer, epoch or hashrate are never options; the former blocklist in Dashboard.tsx missed each new one), each only when a loaded mint advertises it in NUT-04 (deposit) or NUT-05 (withdrawal), any unit; a method in the URL that no mint offers is still listed so it can be cleared. The field is not rendered when no mint advertises a method. `FilterState.method` (default `null`) follows the same draft → Apply / Reset / badge (+1 when set) / dismissible "Method: …" tag pattern as Unit. URL: `?method=bolt12` (lowercase, `[a-z0-9_-]{1,32}`, anything else is ignored). Helpers in `src/utils/methodFilter.ts` (`offeredMethods`, `mintMatchesMethod`, `methodOptions`, `parseMethodParam`). The label has no tooltip (its `InfoTooltip` / `METHOD_FILTER_TEXT` was removed 2026-10-28, F1). All filter labels stay 72px wide (it was widened from 64 for that icon's touch area; kept so no control moved). There is no uptime sort. **Labels (#204, 2026-11-14):** `methodDisplayText()` shows `onchain` as "On-chain" and every other method as it is (bolt11, bolt12, …), so the chips read bolt11, bolt12, On-chain; the earlier "Lightning" plain name, the `.filter-method-proto` span and the phone note `.filter-method-note` are gone (the e2e spec asserts they are absent). The method group sizes its options to their text (`grid-auto-columns: auto`, the other groups keep equal widths) so row 1 at 1440px still holds the four groups with the live set of five methods. The tag reads "Method: bolt11" / "Method: On-chain" (`methodDisplayText`). The value, `data-method` and `?method=` stay the protocol name (`onchain`). Tests: `e2e/ux-followups-1114.spec.ts`, `src/__tests__/methodFilter.test.ts`.

**Switched-off side does not count (deliberate):** a mint whose NUT-04 or NUT-05 is `disabled: true` does not match a method on that side, even if it still lists it. Since `ara/api-method-disabled` (2026-10-27) the Wallet API `method=` filter (`backend/src/walletApi.ts`, `methodRequirementMet`) skips a side with `mintDisabled`/`meltDisabled` true the same way, so both agree. In practice a disabled side usually lists `methods: []`; on the live data of 2026-10-27 only 8333.space (test mint, both sides off, still lists bolt11) changed. Tests: `src/__tests__/methodFilter.test.ts`, `e2e/dashboard-method-filter.spec.ts`.

#### Dashboard software filter (2026-10-28, F1)

Filters panel has a multi-select **Software** segmented control (`.filter-software-chip`, `data-software`, `aria-pressed`, label id `filter-software-label`), in row 1 after Method (since F2; F1 had it in the second row next to "Hide test mints"). No tooltip. Dashboard-only: the Wallet API and `/api/v1` are unchanged. Helpers in `src/utils/softwareFilter.ts`: a mint's **family** is the part of `KnownMint.version` before "/" (`"Nutshell/0.16.3"`, `"cdk-mintd/0.9.1"`), parsed by the same `splitVersionString` + `canonicalSoftwareName` (`versionRule.ts`) the cards and the Reliability Score use (case-insensitive, no prefix match: `Nutshell-CF` is its own family). **Options** (`softwareGroups`, over ALL tracked mints so they do not change with Status): families with ≥ 2 mints by count (known ones named `Nutshell` / `CDK-Mintd`, others as mints report them) — since 2026-10-29 `MIN_MINTS_FOR_OPTION = 1`, so a single-mint family such as LekMint has its own option and **Other** only appears when `?software=other` is selected (the code path stays) — then **Unknown** (no version string); Unknown appears only when some mint falls in it; a selected key nobody has stays listed so it can be cleared. **Semantics:** multi-select OR like Unit (Method is single-select): a mint passes if its group (own family, `other` or `unknown`) is selected; none selected = no filtering; AND with every other filter. `FilterState.software` (default `[]`) follows the Unit pattern: draft → Apply / Reset / badge (+1 when non-empty) / dismissible "Software: …" tag / "Show N of M". URL: `?software=nutshell,cdk,other,unknown` (lowercase `[a-z0-9._-]{1,32}`, anything else dropped, omitted when empty). Since F2 it is styled exactly like the other groups (equal-width options, see "Since F2" under "Filters panel layout"). Live data 2026-10-28 (61 mints): Nutshell 41, cdk-mintd 17, Nutshell-CF 2, LekMint 1, no version 0 → options (2026-10-29 rule) Nutshell · CDK-Mintd · Nutshell-CF · LekMint. Tests: `src/__tests__/softwareFilter.test.ts`, `e2e/dashboard-software-filter.spec.ts`.

#### Dashboard "Hide outdated software" filter (2026-10-30)

A checkbox **Hide outdated software** directly after Software in the DOM: the first item of `.filter-footer` (`.filter-outdated`: a `.filter-outdated-check` label styled like `.filter-check`, same 36px row and 44px touch band, plus the `.filter-hint` kept-note), so row 1 keeps the four segmented groups and the measured panel heights (≤360px at 390px, ≤106px at 1440px) still hold; on phones it sits right under Software. The rule is stated nowhere in the filter panel (2026-10-30: the visible hint was removed, and a tooltip tried instead was rejected); it is in the README and on /methodology. Helpers in `src/utils/outdatedFilter.ts`; the decision is ONLY `classifyMintVersion(version, latestMapFor(version, softwareLatest)).label === 'outdated'` (`versionRule.ts`, the same call as the Mint Detail pill and Compare), no second definition. A mint whose version cannot be compared (`minorsBehind === null`: unknown software such as Nutshell-CF or LekMint, no `softwareLatest`, unreadable or missing version) is never hidden; while the checkbox is on, the panel shows "N mints with unknown software are kept." (`data-testid="filter-outdated-kept"`), N = the unknown-version mints among the draft result (same `applyFilters` chain as "Show N of M"). URL `?outdated=hide`, written only when on (like `?testmints=hide`); AND with every other filter; counts in `countActiveFilters` and has a dismissible tag "Outdated software hidden". Dashboard only: the Wallet API (`outdated` field) is unchanged. Live data 2026-10-30: 49 online mints = 20 latest, 22 one minor behind or pre-release, 4 outdated, 3 unknown software. Tests: `src/__tests__/outdatedFilter.test.ts`, `readmeFacts.test.ts` (README threshold), `e2e/dashboard-outdated-filter.spec.ts`.

#### Dashboard default view + Capabilities filters removed (2026-09-09/10, commits `6bd10ce`/`091231e`/`26c4111`)

**Current defaults** (`DEFAULT_FILTERS` in `Dashboard.tsx`): `status: 'online'`, `minReliabilityScore: 0`,
`requiredNuts: []`, **`hideTestMints: false`** — plus sort **`reliability`/`desc`** (not part of
`FilterState`, held as separate `sortBy`/`sortDir` state). A fresh Dashboard load therefore shows
online mints only, sorted by Reliability Score descending, **with test mints visible** (they still carry
a "Test mint" badge; `?testmints=hide` only appears once the user turns the checkbox on).

This landed in two passes that briefly disagreed with each other — worth knowing if an older note
or commit message says otherwise:
- `6bd10ce` (2026-09-09) set the new online-only + Reliability-sort default **and** defaulted
  `hideTestMints` to `true` ("no test mints"). This is the change that lifted the original
  Name-sort freeze from earlier design passes.
- `091231e` (2026-09-10) flipped `hideTestMints` back to `false` ("show test mints by default")
  as part of a hero-tile/filter-bar pass — this is the value in the code today. Only the
  test-mint-visibility default was reverted; online-only status and Reliability-desc sort from `6bd10ce`
  are unchanged.
- `26c4111` (2026-09-10) separately **removed the Capabilities filter group** (Restore / Bolt12 /
  LN checkboxes) — `FilterState` never had a `capabilities` field distinct from `requiredNuts`;
  this removed a different, since-deleted filter block. The panel is now **Status + Min. Reliability
  Score + a "Hide test mints" checkbox** (Mint age was already gone, see the section below). Same
  commit also made a NUT row on the Stats "NUT Coverage Across the Network" panel open a
  `NutMintsModal` listing the mints supporting that NUT, instead of (or in addition to) any
  Dashboard filter deep-link.

#### Filters panel layout (2026-10-01)
**Since F2 (2026-10-29)** (F1, 2026-10-28, put Software in row 2 and split the rows; F2 moved it and unified the controls). `.filter-bar` holds two rows on desktop: **`.filter-main`** = the four segmented groups Status · Unit · Method · Software (each label directly before its control, the label as wide as its word), and **`.filter-footer`** = Hide outdated software · Hide test mints · Reliability (`.filter-rel`, slider 140px) · Reset · Show N of M (the buttons at the right end, `margin-left: auto`). Row 1 spreads its free space BETWEEN the groups with `justify-content: space-between`, but only inside `@container (min-width: 1190px)` on `.filter-bar` (`container-type: inline-size`): 1190px = the four groups side by side at 12px gaps with the live Method options (1150px of groups + 3 × 12px = 1186px measured). That is exactly while all four fit on one line, so a wrapped line is never stretched; below it the groups wrap left-aligned with the normal 12px gap (also the minimum gap). The panel is capped by `--dash-chrome-max` (inner width 1222px, so 1440 and 1573 look the same, gaps 24px). A Method list long enough to push the groups beyond 1190px while the panel is narrower than their natural width would wrap with stretched lines (not reachable with today's data). The Unit / Method info icons were removed in F1. **Phones (≤600px):** one column in DOM order Status, Unit, Method, Software, Hide outdated software and Hide test mints on one row (they wrap onto two rows at about 360px and below), Reliability, then one row with Reset + Show N of M. Labels share a 72px column, every control fills the rest of its row; at ≤380px each label sits ABOVE its control (label column + Method's five options no longer fit one line at 360/320). Rows are 16px apart (two 8px segment bands), inside the footer 12px (8px band + the checkbox's / slider's 4px). **One segmented-control style (F2):** all four groups use the same `.filter-seg` / `.filter-seg-opt` rules (28px, 12.5px, radius 8px, `padding: 0 8px`, 1px separators, same hover / focus / active colours); there are no per-group overrides (`.filter-software-chip` and the old width tweaks are gone). `.filter-seg` is a grid with `grid-auto-columns: 1fr`: the options of a group are equally wide (as wide as the longest text); when the control is narrower than that, the longer texts keep their own width and the others share the rest (`min-width: min-content` on phones, option padding `0 4px` on phones for ALL groups, so Method's five options fit at 390). Options never wrap (`white-space: nowrap`) or clip (e2e checks `scrollWidth`). Status is the only group built from `label` + radio (native arrow keys), the rest are buttons; they look the same. Reset and "Show N of M" keep their look but are 28px tall like the segments (touch `::before` ±8px, Reset ±9px for its border); the checkbox label is 12px. Panel heights, live data 2026-10-29 (61 mints, Method with five options): 100px at 1190px and wider, 144px at 1024, 188px at 768, 308px at 390, 402px at 360 / 320. (Heights quoted further down from before F1 — 56 / 100 / 176 / 220 — are obsolete.) Children in order: **Status** `.filter-field` = plain-text `.filter-field-label` (id `filter-status-label`; mono 10px uppercase `--text3` like the Reliability label, no fill/border/divider, `cursor:default`, not focusable, fixed width shared with the Unit label so both controls start at the same left edge) + `.filter-seg` (`role="radiogroup" aria-labelledby`, native `input[type=radio] name="filter-status"` inside each `label.filter-seg-opt`, input is `opacity:0` + `inset:0` so it stays focusable/arrow-key native; selected = `.active` + patina tint), **Unit** `.filter-field` (label id `filter-unit-label`) + `.filter-seg` (`role="group" aria-labelledby`, buttons keep `.filter-unit-chip[data-unit]` + `aria-pressed`), **Reliability** `.filter-rel` (label `RELIABILITY ≥ N%` with a `4ch` min-width value + the unchanged range input), **`.filter-footer`** = `Hide test mints` checkbox (`.filter-check`) + `.filter-actions-row` (Reset · primary **"Show N of M"**). **Option look (2026-10-01):** the segmented control is a button row — 1px `--border-strong` frame (`::after` overlay so options stay 28px), each option filled `--surface-3` with `--border2` dividers, hover (`@media (hover:hover)`) = lighter overlay + `--border-strong` inset border, `:active` = `--surface-2`, focus-visible = 2px `--accent` outline offset 2px (z-index 1), selected = accent-dim tint over the raised fill + `--accent` text + inset `--accent-brd` border. (2026-10-01 numbers — one row down to 1125px, heights 56 / 100 / 176 / 220 — are obsolete since F1/F2, see above.)
- The segmented control mirrors `.wizard-unit-seg` (Tools): 28px visible (the 1px frame is a `::after` overlay so the segments inside are the full 28px), option text 12.5px (`font-size` of `.filter-seg-opt`; it was briefly 10px in `6ed4592`/`20b0541` and became 12.5px in `8225e41`, 2026-10-08), `min-width: 44px` and `padding: 0 8px` per option (≤600px: `min-width: min-content`, `padding: 0 4px`, F2). The 44px touch target is an invisible `::before` of each option extending 8px above and below only (28 + 8 + 8 = 44, never sideways), active under `@media (pointer: coarse), (max-width: 600px)`, so with a mouse above 600px the hit area is just the 28px. Rows are `--filter-row-gap: 16px` apart (also in the stacked layout at ≤600px) so the 8px bands of neighbouring rows meet exactly instead of overlapping. (Reset has a border so its `::before` is -9px; Reset and Show are 28px tall since F2, the checkbox row 36px.) Hover only under `@media (hover: hover)`.
- **Reliability slider touch target (2026-10-02):** under `@media (pointer: coarse)` only, `.filter-slider` is `height: 44px; margin-block: -8px; position: relative; z-index: 1` — a range input can't take a `::before`, so the input itself grows while the negative margin keeps its 28px layout box (panel/row heights identical to a mouse context at 1440/900/390/360/320; native track + thumb stay centred, ≤1px antialiasing difference on the thumb). **Trade-off:** the 8px gap to the Unit row above / footer row below is shared with those rows' 4px `::before` bands; the slider wins that overlap (z-index), so those controls lose the 4px band on the slider-facing side (visible 36px untouched, hit area 40 instead of 44 there). The `hit areas are ≥ 44px with a coarse pointer` test accepts a point inside the slider's box as the slider's. Tests: `Reliability slider touch target` in `e2e/dashboard-filters-panel.spec.ts` (touch contexts, CDP touch drag, tap, panel metrics vs mouse context).
- **"Show N of M"** replaced both the old `Apply filter` button text and the separate `Showing N of M` line. It commits the draft exactly like the old button (state + URL, panel closes, scroll to top). `N` = `draftCount`, a `useMemo` over the same pure `applyFilters` + pool chain as `filteredMints` but fed with the **draft** (`pendingFilters`) — the old line used the *committed* `activeFilters`, so it did not follow the draft; both agree whenever draft == committed. Only computed while the panel is open. `M` = `knownTotal`. `aria-label="Show N of M mints"`, deliberately **no `aria-live`** (every slider step would be announced). `font-variant-numeric: tabular-nums` + `min-width: calc(15ch + 24px)` so the width never changes with the count. N = 0 keeps the button enabled (applies an empty result, as before). **Width test (2026-10-03):** the button is 700-weight JetBrains Mono with `font-display: swap` and its `min-width` is `calc(15ch + 24px)`, so until the Bold face has arrived its width steps through fallback values (123 → 125.5 → 127 → 129px, reproduced by delaying `/fonts/**`). `document.fonts.ready` alone does not cover it (the face is requested only after the button's first layout), so the tests (`button width does not change with the count`, `…does not jump between one-digit and three-digit counts` with 120 mints) call `document.fonts.load('700 11px "JetBrains Mono"')`, wait for the measured width to stop changing and then allow 1px. Settled widths: 129px for `Show 120 of 120`, `Show 1 of 120`, `Show 0 of 120` — no app bug; without the `min-width` the three-digit test fails (129 → 115px).
- Panel edges: `width: calc(100% - 2 * var(--page-pad))` (max `--dash-chrome-max` − 2·pad), so below the chrome max it is inset like the Search row and cards (it used to run edge to edge on phones).
- Measured thresholds (F2, live data 2026-10-29): row 1 holds all four groups from a 1190px panel (container width; the viewport where the panel reaches that is ≈1240px); below it the groups wrap (1024px: three groups + Software on line 2). Panel heights: see "Since F2" above.
- Tests: `e2e/dashboard-filters-panel.spec.ts` (radio click/arrows, unit multi-select, live count, Reset, edges at 390/1440, no overflow 320–1920, heights, 28px segments and buttons, coarse-pointer hit areas), `e2e/dashboard-filters-unified.spec.ts` (F2: identical segment style in all four groups at 1440 / 390, desktop rows, phone order and right edges, 12px checkbox label, no overflow or clipped text at 390 / 360 / 320), `e2e/dashboard-unit-filter.spec.ts`, `e2e/mint-counts.spec.ts`.

### Geographic Distribution layout (2026-10-07, owner mockup)
Title row (icon kept) + subtitle "City from the IP address, not where the operator is." (`.stats-geo-sub`). The CDN / anycast bucket (`CDN_BUCKET`) is NOT a city: it gets its own full-width row above the cities (`.stats-geo-cdn`: 🌐 + label + count in the first column, the note "these are not a city." in the second; one column on ≤700px) and is excluded from `geoCities`, which split into two balanced columns (`ceil(n/2)` rows). City rows: flag in a fixed 26px cell (`.stats-geo-flag`, emoji flag, so Windows shows letters as before), name in the body font 15px, count muted; no underline any more (the pointer + hover background stay). Every row, CDN included, still opens the same city modal (`setCityModal`); "View others →" and "Geolocation unavailable" lines are unchanged. Tests: `e2e/stats-widgets.spec.ts` (Geographic cases), `e2e/modal-dialog-semantics.spec.ts`.

- **Software cards and modal labels (2026-10-09):** the version list shows only **`latest`** (green) and **`outdated`** (amber) chips from the one shared rule (`classifyVersion`, `shared/versionRule.ts`; latest = `softwareLatest` sent by `/api/mints/known`). The old rank-based `latest / outdated / old` labelling (rank 0 / 1 / rest) and the red `old` chip are gone: a version one minor behind, a pre-release of the current line and unknown software get no chip. Versions are sorted with `compareMintVersionNumbers` (`0.20.3.1` above `0.20.3`, a stable version above its pre-releases). The Stats note under "Reliability movers" is untouched. Tests: `e2e/stats-software-modal.spec.ts`, `e2e/stats-widgets.spec.ts`, `e2e/badge-contrast.spec.ts`.

### Network Health Index definition and tooltip texts (2026-10-14)
`src/utils/networkHealthIndex.ts` holds the weights (`NHI_WEIGHTS`: online 30, reliability 25, diversity 15, advanced 15, stability 15 — they add up to 100), the advanced-feature list (`ADVANCED_NUTS`), `DEGRADED_AFTER_HOURS` and every text that describes them. `Stats.tsx` computes the index from the same constants (the score arithmetic is bit-identical to the old `* 0.30 …` literals: `30/100 === 0.30`), so a changed weight or feature list changes the tooltip with it. `src/__tests__/networkHealthIndex.test.ts` pins that, plus `e2e/tooltip-facts.spec.ts` for what the browser shows.

Inputs, as computed:
- **Online mints (30):** share of mints with `online === true` among mints whose `degraded` is not true — i.e. all mints except those that are offline with a last probe older than 24 h (or 4+ probes all failed; `backend/src/degraded.ts`). Test mints are included. Mints never probed count as not online. `DEGRADED_AFTER_HOURS` is the frontend twin of `STALE_OFFLINE_MS`; the test compares them.
- **Avg. Reliability Score (25):** `/api/stats` `avgReliabilityScore` = mean of `last_reliability_score` over mints whose latest probe is online; a null score counts as 0; test mints included; `null` (nobody online) → 0.
- **Software diversity (15):** `(1 − HHI) × 100` over the software-name distribution of online mints that report a version (`versionDist`).
- **Advanced feature adoption (15):** plain average over `ADVANCED_NUTS` (11, 12, 14, 17, 21, 22, 25, 30 — NUT-27 and NUT-28 were in the list until 2026-10-14, see the last paragraph). NUT-11/12/14/17/21/22 use `nutAdoption[NUT-nn].percent` (`/api/stats`, over online mints that have a stored `nuts_limits`; a NUT it does not return counts as 0%). **BOLT12 (25) and on-chain (30) are payment METHODS advertised inside NUT-04/05, not `nuts` keys (W5a, 2026-10-20):** their entries carry `method` ('bolt12', 'onchain') and `methodAdoptionPercent()` counts, over the SAME population as `/api/stats` (online mints with a stored `nuts_limits`, test mints included), the mints that list the method in `mintMethods` OR `meltMethods` of `/api/mints/known` (`methodsHaveMethod`, case-insensitive), rounded like `/api/stats`. Before this, the keys 25/30 were looked up in `nuts`, where they never appear, so both counted 0%. No scoring or weight change, no methodology version bump (the NHI is not the Reliability Score).
- **Tracking history (15)** (was "Network stability" until 2026-10-20; the label never said what is measured): share of ALL known mints (offline ones too) whose `mintAgeBadge` is not "Fresh", i.e. whose `discoveredAt` (the day MintRadar first saw the mint) is at least `FRESH_MINT_MONTHS` (1 month = 30.44 days) ago; a mint without `discoveredAt` counts as known for a month or more. It measures how long MintRadar has known the mints, not how stable the network is; a stand-in for churn. Text: `TRACKING_HISTORY_TEXT` (`tooltipTexts.ts`). The weight key in `NHI_WEIGHTS` is still `stability` (internal).

**Measured 2026-10-14 (read-only):** of 24 online mints that answered `GET /v1/info` (cdk-mintd and Nutshell), all report 11/12/14/17; none reports 21, 22, 25, 27, 28 or 30. The probe stores the whole `nuts` object verbatim in `nuts_limits` (`prober.ts`), `/api/mints/known` returns it unchanged, and across all 73 known mints the union of keys is 4, 5, 7, 8, 9, 10, 11, 12, 14, 15, 17, 19, 20, 29. So nothing is dropped; 27/28 are simply not offered (they are wallet-side specs, see `TRACKED_NUTS` in `src/constants/nuts.ts`), and `/api/stats` does not list them (`MINT_ADVERTISED_NUT_KEYS`), which reads as 0%. Result: advanced adoption was 39.2 of 100 (4 of 10 features nonzero) and cannot reach 100 while 27/28 stay listed. The index definition was deliberately left unchanged; the texts now say it ("a feature no mint offers counts as 0%"). Open owner decision: keep 27/28 in (permanent ceiling) or take them out of the index.

Wording rules: no "Dashboard default grid" (the Dashboard default is online-only, the NHI/uptime sets are not); the Online share is called "share of online mints", never "uptime"; the average-uptime tile skips mints without probe data and includes test mints.

**NUT-27 and NUT-28 left the index (2026-10-14, owner decision).** They are wallet-side specs that no mint ever advertises (see `TRACKED_NUTS` in `src/constants/nuts.ts`), so they were permanently 0% and capped the component: with all 10 features the live value was 39.2, with the 8 that remain it is 49.0 (the same four features at 100/100/98/94, divided by 8 instead of 10). Only `ADVANCED_NUTS` changed — the generated tooltip no longer names "Nostr backup" or "pay-to-blinded-key". Mint-side features stay in the list even when nobody advertises them yet (NUT-21, 22, 25 and 30: 0 of 24 sampled mints on 2026-10-14), because they can be adopted. Untouched: `NHI_WEIGHTS`, `DEGRADED_AFTER_HOURS`, the Reliability Score, `/api/stats` and the backend (`MINT_ADVERTISED_NUT_KEYS` still lacks 27/28, which is now irrelevant to the index). The "NUT coverage" panel iterates `TRACKED_NUTS` only, so it never showed 27/28 and is unchanged. The index arithmetic moved into `nhiScore()` in `src/utils/networkHealthIndex.ts` (same operations, so the rounding is identical) so a test can pin it by hand.


### Error states: an API failure is never shown as a mint state (2026-10-14)

**Rule.** When `/api/mints/known` fails (HTTP error or no network after the query's 2 retries), the page shows the error state instead of anything derived from the missing list. It never shows a mint as offline, unknown or absent, never "Not a tracked mint", and never zero counts ("0 online mints · 0 tracked mints"). This is not a mint state: it is "we could not ask".

**Component.** `src/components/LoadError.tsx` (+ `.css`, built from the `RouteError` card styles): `<LoadError message onRetry />` renders `role="alert"` with a fixed sentence and a **Try again** button; `MINT_LIST_ERROR` = "Could not load the mint list. Please try again."; `<LoadingNote />` is the quiet `role="status"` "Loading…". Callers pass literal sentences only — never `error.message` or anything from the server body. Try again calls the query's `refetch()` (no other request); while it runs the query is pending again, so the page shows its normal loading state, then the data or the error state again.

**Where.**
- Mint Detail (`MintDetail` wrapper, before the URL is resolved): header with Back + `LoadError`; while the list is still loading, `LoadingNote` (it used to be an empty page with only the back arrow, also after a failed request). "Not a tracked mint" only appears for a list that loaded and does not contain the slug.
- Watchlist: `LoadError` in place of the grid when there are watched mints and the list failed (cards built from the fallback object read "offline" / "n/a"). With nothing watched, the normal empty state stays.
- Home (`Dashboard`): `LoadError` in place of the grid; the `.dash-status` strip is not rendered while the list failed.
- Only when nothing is loaded: a failed background refresh with data in the cache keeps showing the data.
- Mint Detail's live probe (`/api/mint/probe`, 2026-10-17): a failed call (HTTP error, no network, timeout) makes `probeMint` throw instead of returning `online:false` / "Mint unreachable"; `useMintProbe` then does not write an offline check to the local history, the page keeps rendering from the stored mint (`isOnline = data?.online ?? knownMint?.online`) and the Mint info panel shows `LoadError` (`LIVE_DATA_ERROR`, Try again = `refetch`). `ComparisonModal`'s fee cell reads "n/a" for a failed probe. Tests: `src/__tests__/probeMintProxy.test.ts`, `e2e/error-states.spec.ts` ("failing live probe"), backend `mint-probe.test.ts`.

Tests: `src/__tests__/loadErrorStates.test.tsx` (component + each page's error branch), `e2e/error-states.spec.ts` (500, network error and a slow response that then fails: error state, no mint state, Try again recovers once the mock is healthy). **Stats (2026-10-14):** it owns its data (`/api/stats`) and uses the same `LoadError`: "Could not load the statistics. Please try again." with Try again (`refetch`); the old "Failed to load …" line is gone. (The NUT Explorer page, `/nuts` and `/api/nuts` had the same treatment and were removed in N1, 2026-10-28.) Tests: `src/__tests__/statsNutsLoadError.test.tsx`, and the second loop of `e2e/error-states.spec.ts` (500 and network error, then healthy and Try again). The other pages keep their own lines (not touched).


### Stats modals: footers and the CDN row (2026-10-20)
The footers of the Software in use and Geographic distribution modals read "N online" (the NUT coverage modal: see "NUT coverage modal" below) (the "· 0 offline" part is gone: offline mints are filtered out and the note under the footer says so). The "CDN / anycast addresses are not a city" explanation moved from a `title` on the card's CDN row to a visible `.nut-modal-note` line in the CDN bucket's modal. Tests: `stats-card-modal-counts`, `stats-nut-coverage-modal`, `stats-software-modal`, `stats-widgets` specs. CLS of `/tools` at 390x844 is 0.056 both before and after W5a (the footer is pushed out when the lazy page replaces its fallback, 0.051, plus the wizard options, 0.005); not a W5a effect, not fixed.

**NUT coverage modal (N1, 2026-10-28).** `NutMintsModal` in `Stats.tsx` shows, under the title, the NUT description and the "View NUT spec on GitHub" link: the same `NutDescription` / `NutSpecLink` components (`components/NutSpec.tsx`, text from `NUT_DESCRIPTIONS` in `pages/mintDetail/nutCatalog.ts`) as the Mint Detail NUT modal. The header badge reads "48 of 49" and the footer "48 of 49 online mints offer this NUT" (plus "Sorted by Reliability Score" and the "Offline mints are not counted." note); numerator and denominator come from ONE client list through `nutOfferBreakdown` (`utils/nutFilters.ts`: `online` = all online known mints, `offering`, `lacking` = online mints WITH NUT data that do not offer it, `noData` = online mints with `nutsLimits == null`, in neither list). A collapsed section "Online mints without this NUT (N)" lists `lacking` (same rows and sort, 10 plus "Show all"; neutral styling, no good/bad wording); when `noData > 0` one plain line "N online mints have no NUT data yet." sits under the footer. The test-mint convention is the existing list's: test mints are not filtered. **Header and footer layout (M1, 2026-10-29).** The header is `.nut-modal-header.nut-modal-header--full` (no right padding, so the description and spec link use the full content width; before, the shared `.nut-modal-header { padding-right: 44px }` that clears the close button also narrowed them: 264 px instead of 308 at 390 px) around `.nut-modal-head-row` (flex, `align-items: flex-start`, `padding-right: 44px` clears the 32 px close button). The "N of M" badge is `.nut-modal-count-badge` (`flex-shrink: 0`, `white-space: nowrap`, 12 px at ≤600 px, 11 px above), so it never wraps and stays on the first title line while the title wraps. The footer is `.nut-modal-footer--split` (CSS class instead of the old inline flex): side by side on wide screens, at ≤600 px one item per line (count, sort note), followed by the notes. Only this modal uses the two modifiers; the Software and Geographic modal footers still carry their inline flex style. Tests: `header and footer layout` in `e2e/stats-nut-coverage-modal.spec.ts`. Tests: `nutFilters.test.ts` (`nutOfferBreakdown`), `e2e/stats-nut-coverage-modal.spec.ts`. **Removed (N1-7, 2026-10-28):** the orphaned `/nuts` page (NUT Explorer, linked from nowhere but the README) and its `/api/nuts` endpoint; `/nuts` is now an unknown path (404 with the SPA 404 page, like any other), and this modal is the NUT-by-NUT view.

### Dashboard: no-results state, refresh vs reset, archived movers, phone list cut (2026-10-25)

- **No results** (`NoMintsMatch` in `Dashboard.tsx`, `data-testid="no-mints-match"`, `role="status"`): shown in both views when the list is empty because of a search or a filter. Title "No mints match “q”" (search) or "No mints match these filters"; when both are on, a line says filters may hide mints too. Buttons "Clear search" (clears `q`, focuses the search box) and "Reset filters" (only while a filter is on), and a link-style "Know a mint we don’t list? Add mint" that opens the Submit dialog. An empty tracked list with no search / filter keeps the old behaviour.
- **Reset to defaults, no manual refresh (#204, 2026-11-14).** The toolbar's icon button next to "Add mint" is `.reset-filters-btn` (`data-testid="reset-to-defaults"`, funnel-with-x icon `IcClearFilters`, `aria-label="Reset to defaults"`, no `title`, no tooltip). `resetToDefaults()` clears the draft filters and ALL URL query params (search, sort, direction, filters, method, compare), and the button is `disabled` while the URL has no query string (`atDefaultView`). It does not refetch anything: there is no manual refresh button any more (the earlier "Refresh mint list" button, which was itself a re-fetch of `['mints-known']`, was removed). The filter panel's own "Reset" (`resetFilters()`: draft and committed filters back to `DEFAULT_FILTERS`, the search is kept) and "Reset filters" in the no-results state are unchanged. The old combined "Reset filters & refresh" is gone. The list loads through `useKnownMints()` (`staleTime` 5 min, no refetch on window focus or mount). Test: `e2e/ui-quick-wins.spec.ts` ("Reset to defaults" is disabled on the default view...).
- **"Add a mint" from another page:** navigating to `/` with `state: { openAddMint: true }` (the bad-naddr page does) opens the Submit dialog once (keyed by `location.key`) and the history entry is replaced without the state, so Back or a reload never reopens it.
- **Stats Reliability movers without archived mints** (`src/utils/reliabilityMovers.ts`): the rows from `/api/stats/reliability-movers` are filtered against the known-mints list (`archived === true` leaves). Until that list has loaded, the rows show unchanged. The panel can therefore show fewer than 5 rows; that is deliberate (an archived mint is no longer probed, its "movement" is history ageing).
- **Phone list: first 10 online mints** (`src/utils/mobileCollapse.ts`): at ≤640 px, in the default view (no search, `countActiveFilters() === 0`, Status "Online") both views show the first `MOBILE_COLLAPSED_ONLINE` (10) ONLINE mints in the current sort order, then a full-width "Show all N" button (`data-testid="show-all-mints"`, N = online mints in the result, 44 px tall). Only online mints are cut: mints revealed by the "N mints hidden (offline 24h+) Show" toggle keep their place and that toggle is unchanged. "Showing X of Y" counts the rows actually shown; **while the list is cut** (2026-10-25, `showingNoteText`) it counts online mints only — "Showing 10 of 50 online" (plus " · N offline" when the hidden-mints toggle revealed rows) — because the tracked total (e.g. 62) next to "Show all 50" read as a contradiction. Uncut (desktop, tablet, expanded phone list, search/filter) the copy is unchanged. Expanding is remembered for the tab (`sessionStorage` `mintradar:dash-expanded`) so Back from a mint page restores the same rows and scroll. A search, any non-default filter or Status All / Offline shows everything. Tablet (641 px+) and desktop never cut. Tests: `src/__tests__/uiQuickWins.test.tsx`, `e2e/ui-quick-wins.spec.ts`. **"Show less" (2026-10-25):** an expanded phone default view (`showLessApplies`: phone + expanded + the cut would apply again) ends the online list with a "Show less" button in the same style (`data-testid="show-less-mints"`, where "Show all N" was, above the "Showing" line; only when there are more than 10 online mints). It removes `mintradar:dash-expanded` from `sessionStorage`, collapses to 10 and then (effect on `collapseOnlineTo`) scrolls the `.mint-grid-anchor` above the list into view (its `scroll-margin-top` is set right before the scroll to the measured `.navbar` height + 12 px, because the phone navbar wraps to two rows, ~104 px, and the CSS 72 px left the first card's top under it; smooth, instant with `prefers-reduced-motion`) so the visitor is not left near the footer of a now much shorter page, and focuses the "Show all N" button with `preventScroll`. No button with a search or filter (everything is shown anyway) and never on tablet/desktop.
- **Compare:** the audit row is "No mint fault (7d)" (`COMPARE_AUDIT_LABEL`, was "Audit success"; it is the x / y of swaps WITHOUT a failure attributed to the mint, not the overall success rate, so "success" overstated it; 18 characters fit the 160 px label column with its ⓘ). "NUT Support" has an ⓘ (`COMPARE_NUT_SUPPORT_TEXT`): green = the mint lists the NUT in its `/v1/info` as supported, grey = it does not list it or marks it `{ supported: false }`. The chips and the Backup row use `supportedNutKeys` (`utils/nutSupport.ts`), the same rule as the score and the Mint Detail NUTs tab (before 2026-10-25 Compare tested `nutsLimits[key] != null`, so `{ supported: false }` showed green).

### Key features overview (moved from CLAUDE.md, C3-3)

Moved verbatim from the former "Key features" block of CLAUDE.md. Section names in it ("Compare feature", "Dashboard controls row", "Dashboard default view…", "Stats widgets") are in this file; "Mint Detail Keysets panel" and "Mint Detail route param canonicalization" are in `card-and-mint-detail-ui.md`.

- Dashboard: compact/expanded card view, filter panel (**Status + Min. Reliability Score + Hide test mints** — the "Mint age" Fresh/Established/Veteran/OG block was removed 2026-09-08, and the Capabilities Restore/Bolt12/LN group was removed 2026-09-10, see "Dashboard default view + Capabilities filters removed" below; `requiredNuts` state still exists but URL-only, no panel UI), search, sort (default **Reliability Score desc**, "Most reviewed" before Rating; see "Dashboard controls row" and "Dashboard default view" below), mint comparison tool (up to 4, see "Compare feature" above), stats bar, submit form (single + bulk). One-line explainer above the grid (`.grid-score-explainer`): **"We score how it runs. They score how it went. You pick."** (13.5px / `--t2`).
- Mint Detail: MOTD, NUT compatibility grid with modal, NUT limits (NUT-04/05), a **Keysets panel** (desktop: Overview sidebar; mobile: NUTs tab — see "Mint Detail Keysets panel" below), historical charts (24h/7d/30d/90d, Latency/Uptime/Reliability), Mint History panel, version history (real 3-column table — see below), Reliability Score gauge with breakdown, Audit stats, Add to Wallet + QR, NIP-87 reviews, backup checker (NUT-13). Header carries an inline **Online/Offline** pill next to the name, a **New** badge (< 30d), **First seen by MintRadar `<Mon YYYY>`** on the URL row (`firstSeenLabel()`), and a **`Tor`** label prefixing any `.onion` URL. Route param is canonicalized — see "Mint Detail route param canonicalization" below.
- Stats page: totalMints/onlineMints/offlineMints/avgReliabilityScore/avgLatency cards, NUT adoption horizontal bars, Reliability Score donut chart, Most Reliable / Top Reliability widget, Reliability Score Movers, Network Health Index, Geographic Distribution, Software in Use. See "Stats widgets (2026-09-08)" below for the recent changes (test-mint exclusion, CDN bucket, software copy, subtitle omission).
- Watchlist: IndexedDB + optional NIP-44 kind:10003 sync, Nostr login required, no JSON/CSV export, DMs via POST /api/notifications/subscribe (tab can be closed; opt-in per mint, a pill is on only after the server confirmed it — see docs/claude/stats-dashboard-watchlist-ui.md), mint comparison tool (added 2026-09-19 — see "Compare feature" above, `?compare=` URL persistence)
- Wallets (2026-11-19 redesign, phase 6a, supersedes the card-head details below): the page sorts the wallets **alphabetically** (`localeCompare`, case-insensitive: an order that cannot be read as a ranking; the description says so), a platform filter (All / Android / iOS / Web, only platforms in the list; `aria-pressed`) sits over the grid, the whole card is the link with the name at 20px, the platforms as tags under it and the site in copper (the platform icons and `WalletIcons.tsx` are gone); the grid keeps a 340px card minimum (3 + 3 + 3 at 1440px). **Run your own mint** is one panel of rows (`.wallets-selfhost-row`: name | sentence + repo link): Nutshell and **cdk-mintd** (added: the Rust mint server of the Cashu Development Kit, `github.com/cashubtc/cdk`). Before: curated list, `src/constants/wallets.ts`. Main grid = 8 end-user wallets (Minibits, Nutstash, Macadamia, Sovran, Cashu.me, Agicash, Coinos, Zeus). **Nutshell** carries `selfHost: true` and renders in a separate **"Run your own mint"** subsection below the grid (2026-09-08 — it's the reference implementation, not a consumer wallet). Card head: platform icon on the left + `.wallet-platform-tag` chips on the right only (the duplicate standalone platform word was removed). `Agicash` was renamed from `Boardwalk Cash`; `eNuts` was removed. No documented inclusion criteria beyond maintainer judgment.
- Nostr: NIP-07 login, profile fetch (kind:0), reviews (kind:38000), server-sent DM notifications (opt-in pills), watchlist sync (NIP-44 kind:10003)
- Learn: educational modules under `src/pages/learn/` (`LearnModule.tsx` router, `LEARN_MODULES` metadata). Slugs: `cashu-basics`, `understanding-the-risks`, `how-to-choose-a-mint`, `getting-started-with-a-wallet`, `safe-habits`. **`/learn/1`…`/learn/5` `<Navigate replace>` to the slug** (matched by `.order`); any other number or unknown slug → "Module not found". Footer nav: `← Previous`, `Next: {title}` for middle modules, **"Browse mints" → `/`** on the last module; "← Back to Learn" kept. Module 4/5 also carry their own in-content CTA `Link` (Module 4 → `/wallets`, Module 5 → `/watchlist`).
- Learn Module 4 "Fees" section (2026-10-27), after "Sending and receiving tokens": the input fee is charged per coin and rounded up (many small coins cost more), the Lightning fee reserve applies on melt and is known only from the invoice (NUT-08 mints return the unused part), and a mint's numbers are in the "Fees and limits" card on its NUTs tab (which shows input fee and limits, not fee reserves). The "instant and free" line now says "no Lightning fee (a mint's input fee can still apply)". readingMinutes 3 → 4 in both `src/constants/learnModules.ts` and `backend/src/shared/learnModules.ts`; summary unchanged. Test: `src/__tests__/learnFees.test.tsx`. **Nostr copy:** the modules are also published as NIP-23 articles by `backend/src/scripts/publishLearnModules.ts`, which parses the live `Module{N}.tsx` (no hash or version to bump; kind:30023 with a fixed `d` identifier replaces the old article). A content change needs a manual republish (`--publish`, needs the service nsec) by the owner; until then Nostr shows the old text.
- **Learn → Nostr Markdown (2026-10-27, `ara/learn-publish-h2`):** the converter moved to `backend/src/scripts/learnModuleMarkdown.ts` (pure: fs, path and `shared/learnModules.ts` only; no Nostr import, so tests and local renders cannot sign or publish); `publishLearnModules.ts` keeps only the dry-run / `--print` / `--publish` loop. Fixed: the section headings are `<h2>` in every module and were silently dropped; now `<h2>` → `##`, `<h3>` → `###`. The key takeaway is one quoted line (bold no longer split over lines). Titles and summaries come from `shared/learnModules.ts` (the manual `MODULE_META` copy is gone). `parseModuleSource` now throws when any part of the module body is left unconverted, so a new tag fails loudly instead of being dropped. Test: `backend/src/__tests__/learnModuleMarkdown.test.ts` (renders the real Module1–5 pages). Republish (owner/Jarvis, from `backend/`): `npx tsx src/scripts/publishLearnModules.ts --print` to review, then `--publish` with `NOTIFICATION_SERVICE_NSEC` set; same five `d` identifiers, so the articles are replaced.
- **Learn publish: relays, pauses, retry (2026-10-28, `ara/learn-publish-relays`):** the republish of 2026-10-28 reached 7 of 9 relays per article; `relay.damus.io` rejected modules 1, 3 and 4 (five articles one second apart from server01; most likely its per-IP write limit, size was far below its limits) and `purplepag.es` (profile and relay-list kinds only) stored none. Now: `publishToRelays` also returns `results` (per relay: URL, ok, the OK message or rejection / timeout / connection reason; `succeeded` / `failed` unchanged for other callers). `publishLongFormArticle` publishes to `LONGFORM_RELAYS` (= `META_RELAYS` without `purplepag.es`, since 2026-12-01 with `wss://nostr.mintradar.org` first; kind:0 and DMs unchanged), takes an optional relay list and returns the signed event. The loop moved to `backend/src/scripts/learnPublishRunner.ts` (no Nostr import, dependencies passed in): 15 s between articles (`--delay=N`), each failed relay printed with its reason, one retry of the failed relays with the SAME signed event after 60 s (`--retry-delay=N`, `--no-retry`), `--only=1,3,4`, `--relays=wss://…` (wss only, validated; exit code 2 for a bad option, 1 if a relay still failed). The dry run never waits. Test: `backend/src/__tests__/learnPublishRunner.test.ts` (fake relays) and `nostrService.test.ts`. Resend to damus (owner/Jarvis, from `backend/`): `npx tsx src/scripts/publishLearnModules.ts --only=1,3,4 --relays=wss://relay.damus.io` (dry run), then the same with `--publish`.

### Watchlist Persistence (moved from CLAUDE.md, C3-7)

**Rule:** Logout MUST call `resetInMemory()`, NOT `clearWatchlist()`. Dexie must survive logout.

**Why:** `fetchRemoteWatchlist()` returns `[]` when `window.nostr?.nip44` is unavailable (nsec login, older extensions, relay timeout). If Dexie was cleared on logout and the relay returns empty, the watchlist is permanently lost.

**Implementation:**
- Dexie `meta` table (version 2): stores `{ key: 'watchlistOwner', value: pubkeyHex }` after every successful sync
- `useWatchlistSync` Phase 1: reads `watchlistOwner` before fetching remote
  - Same pubkey → Dexie preserved as fallback if remote returns `[]`
  - Different pubkey → Dexie cleared (different user on same device), then load from remote
- `handleLogout` in `AppShell.tsx` calls `resetInMemory()` (in-memory Zustand reset only)

### Switched-off NUT-04/05 in lists and filters (2026-10-27)

- A NUT-04/05 entry with `disabled: true` is **not offered**: the Dashboard `?nuts=` filter, the Best Mint wizard checks and the Stats NUT coverage modal use `mintOffersNut` (`utils/nutFilters.ts`); Compare's NUT chips and Backup row use `offeredNutKeys`; the list-view NUT column and Compare's "NUT Count" show the stored `nutCount`, which since methodology 5 already leaves the switched-off NUTs out (it is the score input). The add-a-mint probe preview counts offered NUTs. Backend `/api/stats` `nutAdoption` uses `isNutOffered` too (the Network Health Index reads only NUT-21/22/25 from that array, so it is unaffected). `COMPARE_NUT_SUPPORT_TEXT` names the switched-off case.

### Mint list heading and menu name (2026-11-13)

- The mint list (`/`, component still `Dashboard`) has a VISIBLE h1 through `PageHead`: title "Cashu mints" (+ visually hidden " — Reliability Score & Uptime Monitor"), description "See how reliably each Cashu mint runs before you keep sats on it. New to Cashu? Start with the basics." (link to `/learn/cashu-basics`, underlined). It replaced the `sr-only` h1; `data-testid="dashboard-heading"` and the focus target of "Show less" are the same element (`PageHead` props `titleRef` / `titleTestId`; a heading focused from script shows no ring). The action strip and the slogan below it are unchanged (the slogan is an owner decision).
- The main menu item, the 404 page link and the Watchlist empty state say **"Mints"** / "Go to Mints" (was "Dashboard"). Only the visible text changed: the route `/`, the `/dashboard` redirect, file, class and test-id names keep "dashboard". In e2e use `getByRole('link', { name: 'Mints', exact: true })` (other links contain "mints").

### Refresh mint list button (2026-11-14) — button removed by #204
The Dashboard button described here was removed the same day by #204 (see "Reset to defaults, no manual refresh" above); nothing in the UI calls the helper any more. What is left: `/api/mints/known` is sent with `Cache-Control: public, max-age=300`, so a plain refetch is answered from the browser's HTTP cache, and `refreshKnownMints(queryClient)` (`hooks/useKnownMints.ts`, exported, no caller in `src/`) sets a module flag so the one refetch uses `fetch(..., { cache: 'no-cache' })` (a conditional request; an unchanged list is a cheap 304). The ordinary call stays exactly `fetch('/api/mints/known')` because the early preload (`public/early-preload.js`) must match it. The server list itself changes at most once per snapshot refresh (60 s). The button's `disabled` / `aria-busy` / `.refresh-spin` icon and its e2e test are gone.

#### UI/UX audit fixes, Dashboard and Compare (2026-11-15)

- **Sort with missing values:** one comparator for the grid and the list, `compareMintsForSort()` in `src/utils/mintSort.ts`
  (with `DEFAULT_SORT_DIRS`, moved from `Dashboard.tsx`). For Rating, Most reviewed and Latency the direction flips only real
  values: unrated mints, mints without reviews and offline / unmeasured mints stay last in both directions (ascending Rating
  put them first). Equal values keep the incoming order. Reliability and Name are unchanged. Tests: `mintSort.test.ts`.
- **Names:** `.card-name` and `.mint-list-name` show up to two lines (`-webkit-line-clamp: 2`, `overflow-wrap: anywhere`)
  instead of one cut line.
- **Compare, latency from the browser:** a new row "Latency (your browser)" (`data-row="browser-latency"`) sits above
  "Latency (last check)". When the modal opens, each **online** compared mint's `/v1/info` is fetched from the browser
  (`measureMintLatency()`, `src/utils/browserLatency.ts`: https + length guard, 5 s timeout, `credentials: 'omit'`,
  `cache: 'no-store'`). (A "Measure again" button was removed in the 2026-11-28 redesign; one measurement per open, `gcTime: 0`.)
  Cells: "measuring…", "N ms", "no answer", "—" (offline, not contacted). The BEST latency tag uses this row (`bestFlags`,
  same rule: none while any value is pending or missing); the server's "Latency (last check)" row no longer gets a tag.
  Privacy: About "Your data" (updated 15 November 2026) and `third-party-requests.md` list the new request.
- **Offline mint score badge:** on Mint Detail (header tile, phone donut and badge, Reliability card, breakdown dialog) a mint
  that is not online shows its last score and band label in grey (`--text3` on `--bg3`, plus a `.sr-only` " (last measured score)") instead of
  the band colour. Cards were already toned for offline mints.
- Tests: `e2e/ux-audit-1115-dashboard-compare.spec.ts`, `e2e/compare-best-tag.spec.ts` (latency tag on the browser row).

### Mints page head, sort and list view, 2026-11-19 redesign (phase 3)

- **Head:** the description reads "How reliably each Cashu mint runs, so you can decide where to keep your sats."; the
  "We score how it runs…" line is gone. The network state is ONE sentence in a box framed like the Filters button
  (owner, 2026-11-18): "**N of M** mints answered the last check <time> from Nuremberg." (since 2026-11-22 two lines,
  see "Follow-ups (2026-11-22)") (`.dash-status-btn`, latency note
  `data-testid="dash-latency-note"`). Beside it "Find a mint for me" (copper) and "Inspect a token"; on phones both go under
  the box as two equal buttons.
- **Sort:** one `<select class="sort-select">` ("Sort: Reliability Score", Most reviewed, Rating, Latency, Name; each
  starts in its default direction) plus `.sort-dir-btn` (↓ / ↑, named by `aria-label`, no `title`) that flips the
  direction. The five sort chips are gone. Its `<option>`s have role "option" too: scope `getByRole('option')` in a spec
  to its listbox (e.g. the Compare picker, `compare-picker-keyboard.spec.ts`).
- **List view:** desktop only. Columns Mint (status dot + name + host), Last 24 h (the 24 hourly bars with the card's
  hover readout), Latency, Uptime 24 h (`data-testid="list-uptime-24h"`; the same facts as the card since 2026-11-26,
  owner; it was Last 30 days / Uptime 30 d), Reviews, Software, Reliability (condensed readout); no Status or NUTs column (the status word is read out with the dot,
  `.mint-list-status`, sr-only). **Phones (<=768px) always show the cards** and hide the view toggle;
  the stored choice (`mintRadar_viewMode`) is kept for wider screens. `utils/listColumns.ts` (the phone column rule) was
  removed with the phone list.
- **Phones:** "Add mint" is the plus alone (accessible name "Add mint"); sort, reset and the plus share one row.

### Stats, 2026-11-19 redesign (phase 5)

Approved mockup `~/Claude/refs/mintradar-redesign-1118/stats.html` (phone: `mobile-png/07-stats.png`); styles in the
"phase 5" block at the end of `Stats.css` (legacy Network health index rules pruned).
- **Network health** (`.stats-nhi-panel`): the condensed number (`.nhi-readout`, band colour) and its word (Healthy /
  Moderate / At risk) beside the five factor rows, AT EVERY WIDTH: "<label> <weight>% ⓘ … <points> of <weight>" with a
  thin bar (`.nhi-row`). The ring, the phone-only "Show details" button and its breakdown dialog are gone (the formula
  text `nhiFormulaText()` is no longer shown; the factor ⓘ say what each part counts, test mints included). The bands
  are one line of dots under it: "Healthy from 70 · Moderate 40 to 69 · At risk below 40". The title has no ⓘ
  (`tooltips-removed-captions.spec.ts`).
- **The network right now:** left-aligned readout numbers with the unit beside them, labels and notes in the text face; the
  boxed ochre "Tracked mints running outdated software" row is kept as it was (owner, 2026-11-18).
- **Rankings, NUT coverage, Software, Where the servers are:** readout numbers in Top by …; NUT rows are tag | name over a
  thin share bar | "<n> of <online>" (it was a coloured "n/online"); Software and Geography rows carry a share bar (against
  the largest row); Geography is ONE column at every width (two columns with bars broke the city names on phones).
- **Movers:** "Up" / "Down" (were Risers / Fallers), the delta is coloured text, no chip; the methodology note in the text
  face. Trend: the summary under the chart in the text face; the copper version markers were already there.
- Toggles (Uptime / Reliability, 7d / 30d, 30d / 90d) in the text face.
- The layout-shift reservations were re-measured for this (see "Re-measured 2026-11-19" above); the spec's
  `LOADED`, `NOTE_HEIGHTS` and the n1 note case date (21 Nov, its text is the measured one) follow.

### Wallets, 2026-11-19 mockup alignment

`wallets.html`: four columns from 300 px (4 + 4 + 1 at 1440 px, as the mockup), platform tags as outlined code tags, the
filter as the shared segmented control, the link arrow ↗ (lucide ArrowUpRight); "Run your own mint" is one panel
(Nutshell first, then cdk-mintd) with the mockup's short lines; the Cashu.me, Linky and Zeus blurbs as in the mockup.

### Stats, 2026-11-19 mockup alignment

`stats.html`: "Five factors, weighted." with "Updated every 5 minutes." beside it from 768 px (`NHI_REFRESH_TEXT`, hidden
on phones so the index panel keeps its measured height); "Average Reliability Score"; "The network right now" says
"Mints offline for more than 24 h are left out of uptime." (`avgUptimeLeftOutText`) and the uptime tile "last 24 h";
"Most reliable" with "Top five by Reliability Score." / "Top five by 7-day uptime." and the switch "Uptime | Score";
"Mints by implementation. Open one to see its versions." with the names as copper links (no chevron); "How many of the
N online mints support each feature." with the NUT numbers as outlined code tags; "Where the servers are"; "Score
movers"; "Network score over time" ("Copper lines mark methodology versions."). All switches are the shared segmented
control. The geography list is NOT collapsed into "And N more cities with one mint each" (the mockup's line): the
"View others" dialog lists only the cities past the top ten, so the hidden single-mint cities would be lost. Phone board
heights re-measured in `stats-layout-shift.spec.ts` (390: 3514, 320: 3687).

### UI/UX report fixes, Mints page (2026-11-22)
- **Filters (D2):** segmented controls use the shared `.md-seg` look.
  - Size: 36px tall, 14px/500 text; on phones (≤600px) the text is 12.5px/400 so a row of options fits.
  - Style: transparent options with hairline separators. The chosen option is `--elevated` with an inset 2px copper line. Hover changes only the text colour.
  - Reset and Show are 36px. Touch targets are 52px through the ::before bands.
- **Filter options (M2):** PayPal and Venmo (and since the review of 2026-11-27, M-A, epoch and hashrate) are not offered as payment methods, and the Software "Unknown" option is gone.
  An option already set from a URL (e.g. `/?software=unknown`) still shows, so it can be removed.
- **Touch (M3):** the "Start with the basics" link in the intro gets 12px vertical padding with negative margin on coarse pointers, so the hit area is ≥ 44px and the line does not move.
- **Compare picker (M6):** sorted by Reliability Score, highest first, with unscored mints after and test mints last. No autofocus on the search with a coarse pointer, so the keyboard does not cover the list.
- **Compare table on a phone (M1):** the label column is 120px, sentence case, body font 13px, and words are not broken. Method cells use words ("Lightning", "Lightning (BOLT12)"), not bolt11/bolt12.
- **Card hover lift (owner, after cashu.info):** with `(hover: hover) and (pointer: fine)`, a hovered `.mint-card` moves up 2px (`translate`) and gets a soft drop shadow and a 2px `--copper-soft` ring, with a 150ms transition.
  - Under `prefers-reduced-motion: reduce` there is no movement.
  - `translate` is used rather than `transform` because the `fadein` entry animation holds `transform` (fill: both).
  - cashu.info does `.mint-card:hover { transform: translateY(-2px); box-shadow: var(--shadow), 0 0 0 2px var(--accent-wash) }` with `transition: transform .15s, box-shadow .15s`, and turns it off under reduced motion.
  - Pinned by `e2e/mint-card-hover-lift.spec.ts`.

### Follow-ups (2026-11-22, owner)
- **Mint card:** "Uptime 24 h" (`uptimePct24hExact`, one decimal rounded down; falls back to `uptimePct24h`; ochre below
  the recommendation limit, `data-testid="card-uptime-24h"`, `data-low`) instead of "Uptime 30 d", and 24 hourly bars
  (`uptimeHourly24`, `<UptimeBars unit="hour">`, same colours and thresholds, scale "24 h" … "Now") instead of the 30 daily
  bars. The bar count is a CSS variable (`--n`). Mint Detail, the list view and Compare keep the 30-day figures.
- **Status box:** two lines: "**N of M** mints online" (`.dash-status-main`), then "Last check <time> from Nuremberg"
  smaller and muted (`.dash-status-sub`, `--fs-xs`, `--text3`). The word "answered" and the full stop are gone.
- **Head:** "New to Cashu? Start with the basics." is its own line under the description (`.page-head-desc-line`).
- **"Add a mint" (the plus):** at every width the copper outline and text of "Find a mint for me" (hover: `--action-soft`
  fill). Its accessible name stays "Add a mint".
- Pinned by `e2e/ui-followups-1122.spec.ts` (1440 and 390).

### Review fixes on Stats (2026-11-27)

- **S-A:** the Network health factors read "29/30 pts" (was "29 of 30", which read as a count of mints beside
  "47 mints online"). `e2e/stats-nhi-gauge.spec.ts` still reads the number from the first text node.
- **G-D:** each Most reliable row (both tabs) carries the mint's 30 daily bars (`.stats-top5-bars`, 76 x 14 px, 56 px
  wide at 360 px and below, no rise animation) between the name and the value; the row height does not change.
- Sort menu (A3): the trigger has no `aria-label`; its name is the visible "Sort: <current>" (the listbox keeps
  `aria-label="Sort by"`).
- Compare picker (G-C): "Compare (N)" is a copper outline like every other action (it was the only green one).

### Review fixes on Stats (2026-11-28, approved mockup `~/Claude/refs/mintradar-stats-mockup-1128`)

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
  mono tag, 14 px name, 15 px number).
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

#### Add a mint dialog, 2026-11-28 (owner-approved mockup `~/Claude/refs/mintradar-compare-mockup-1128`, A1-A6)

- Text: "Paste the mint's address, or the npub of its Nostr announcement. We check that it answers as a Cashu mint before
  adding it."; placeholder "mint.example.com or npub1…"; helper "https:// is added for you. Up to 20 mints an hour."
  (Bulk: "… Up to 100 mints at once, 10 times an hour."). An http:// address still gets its own reason line.
- One copper ring while typing (`.submit-modal-input:focus` border + 1 px shadow in `--action`, no second outline).
- Preview of a mint that answers (`data-testid="submit-preview"`): initials (`MintFavicon` with `iconUrl={null}`, an
  untracked mint's icon is never fetched), name, "cdk-mintd 0.18.3 · 14 of 14 NUTs · sat · 132 ms" (the version as
  the mint sends it, the first "/" shown as a space; the old "v" in front is gone; units from the probe's active
  keysets) and a green "Answers as a Cashu mint". A tracked mint reads "Already on MintRadar" with "Open mint page".
- After adding: "Added <name>. Its first check runs within 5 minutes." and an "Open mint page" link beside Close.

#### Compare, second pass 2026-11-28 (same mockup, C1-C8)

One card per mint (icon first, name with the status dot, host, "97 /100", the 30-day bars of `UptimeBars` with "30 days"
/ "today"; the score and bars sit at the bottom so they line up when a name wraps); on a phone with 3 or 4 mints the
host, bars and "/100" are hidden and BEST goes under its value. Section headings are bands (`.cx-h` on `--raised`), the
speed section is "Latency", the "N mints side by side" hint is gone and the "rows differ" sentence is screen-reader only.
Words in value cells ("not offered", "no limits declared") have the numbers' weight in `--text2`. Limits use short exact
amounts (`compactAmount`: 10k, 5M, 1.5k; 12,345 stays) with a small "in" / "out" prefix (`MethodLine.side`). The modal
is at most 90dvh (92dvh on phones) with `overscroll-behavior: contain` and the overlay does not scroll, so on a phone
with the browser bar nothing but the modal scrolls (the "only black" below History).
History comes before "How each score is made"; each folded panel opens from its whole heading row (the summary spans the
panel, `.cx-fold` has no side padding, its content keeps a 16 / 10 px inset). Opening one scrolls the modal so the panel
starts under the header and the name bar (`revealFold`); History scrolls once more when its chart has loaded (it is
short while "Loading history…"). The overlay fix: `.cmp-modal.cx { position: relative }` (the `.sr-only` texts had the
fixed overlay as their containing block and stretched its scroll area).

#### Compare with… picker, review 2026-11-28 (owner-approved mockup `~/Claude/refs/mintradar-picker-mockup-1128`, P1-P7)

`components/MintComparePicker.tsx`: title "Compare with <base mint>", "Pick up to 3 mints.", then chips of the mints in
the comparison (`.md-picker-chips`: the base mint with "this mint", each picked one with a × "Remove <name>"), the
search, the list and the footer. A full pick does not dim the list: the other rows stay readable with a dashed box
(`aria-disabled`) and the footer says "Up to 3. Remove one to pick another." (`.md-picker-note`, `role="status"`).
Selection and the search ring are copper; no status dot (every candidate is online). The button reads "Compare" while
nothing is picked (disabled), then "Compare N mints" with N including the base mint, the title of the dialog it opens.
B1: the list is the containing block of its `.sr-only` score words and the overlay never scrolls (they had stretched the
overlay by 2285 px on a phone); the dialog is at most 90dvh. Tests: `mintComparePicker.test.tsx`,
`e2e/compare-picker-keyboard.spec.ts`, `e2e/compare-mobile-layout.spec.ts` ("picker's overlay").

### Monthly report entry and month lines (2026-11-29)
Between the page head and the board: `MonthlyReportEntry` (card on desktop, one split row up to 640 px with Read and All reports, a link 14 days after the month closed), data from `/api/stats` `latestReport`, so it arrives with the panels. The score chart draws a dotted line and an "Oct report" label (class `stats-trend-month`) on the first day of each month with a report; the list comes from `/api/reports` (no retries; every e2e mock set answers it with an empty list). The panel description is unchanged on purpose: a longer sentence wrapped on phones and changed the measured board heights. The Stats layout-shift fixture has no `latestReport`, so its reservations are unchanged. Details: `docs/claude/monthly-reports.md`.

### Review fixes on Stats and its click-throughs (2026-12-01, owner approved every point of `~/Claude/refs/mintradar-stats-review-1201`)

Supersedes the modal head / footer descriptions in "Stats modals: footers and the CDN row" and "NUT coverage modal" above.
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
- **N2 (score chart):** `trendMarkers()` groups changes released within `MARKER_GROUP_DAYS` (7) of the first of a group
  into ONE line, labelled "v2–3" (or "v4, v6" when not consecutive), and leaves out `SCORE_UNCHANGED_VERSIONS` (v6: only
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

### Keysets v3 row (2026-12-07)

- One row under the board (after `.stats-board-grid`, before the modals): "Keysets v3 ⓘ · **N** of M checked online mints" (`STATS_KEYSETS_V3_TEXT`), `.stats-keysets-v3`, `data-testid="stats-keysets-v3"`, same width and centring as the board's panels. Source: `/api/stats` `keysetsV3 { mints, checkedMints }` (`routes/stats.ts`: per mint, the count of active `mint_keysets` rows whose id matches `^02[0-9a-f]{64}$` in the latest keysets check, the same `last_seen_at >= keysets_checked_at - 10 min` window as the wallet API; NULL when never checked). Population: online mints with a keysets check.
- **Why outside the board:** a line inside the NUT coverage panel made row 2 taller and broke every reserved height of the Layout shift rule (`stats-layout-shift` "loaded board" / "loaded stack" at all widths). Under the board it changes no reservation and is below the first screen at every width (the board is at least 1445 px tall).
- Hidden when the API has no `keysetsV3` (older backend). The shared e2e `MOCK_STATS` carries it, so `stats-layout-shift` and the other layout specs run with the row.
- Tests: `backend/src/__tests__/integration/stats.test.ts` (keysetsV3), `e2e/keysets-v3-ui.spec.ts`; the new ⓘ text is in `e2e/fixtures/tooltip-texts.json` (stats states only regenerated with `TT_WRITE_TEXTS=1`).

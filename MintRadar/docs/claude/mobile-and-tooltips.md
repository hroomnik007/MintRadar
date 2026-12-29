# MintRadar — Mobile responsive fixes, tooltip positioning (split from CLAUDE.md)
> Note: references like "see X below" in this file may point into another docs/claude file; the map is the index in CLAUDE.md.
## Mobile Responsive Fixes (as of 2026-06-30)

- **Filter panel (Dashboard only):** on phones (≤600px) one column in DOM order Status, Unit, Method, Software, Hide outdated software + Hide test mints (one row; they wrap onto two rows at about 360px and below), Reliability, then Reset + Show N of M; labels share a 72px column and the controls fill the rest, at ≤380px the labels sit above their controls; all four segmented groups share one style (28px, 12.5px, `padding: 0 4px` on phones); the checkbox label is 12px. Details, heights and the desktop rows: `stats-dashboard-watchlist-ui.md` ("Filters panel layout", "Since F2").
- **Stats page:** Sections stack vertically on mobile; NUT Coverage bars don't overflow (`overflow: hidden`, shorter progress bar max-width)
- **Mint Detail:** Public key truncated on mobile (first+last 8 chars), full hex on desktop

## Rule: data-driven text must never widen the page (2026-10-02)

Mint names, hostnames, URLs, operator notices (MOTD / description), NIP-05 values, reviewer names, version strings and review texts come from third parties, so any length of them must fit at every width from 320px up — no horizontal page scroll, no card / tile / chip pushed off screen.

- **Grid and flex items need `min-width: 0`.** A `nowrap` + `text-overflow: ellipsis` title only truncates when its grid/flex ancestors can shrink; otherwise the item's min-content width is the full text and a `1fr` track grows past the viewport (the 2026-10 bug: a mint name over ~31 characters pushed the whole mobile grid off the left edge). Already applied to `.mint-card`, `.stats-panel`, `.tool-anchor`.
- **Single-line titles** (card name / host, list rows, compare version): keep `nowrap` + ellipsis and put the full text in a `title` attribute. **Free text** (`.md-name`, `.md-sc-value`, `.md-motd-text`, `.md-mint-alert-text`, `.review-comment`): `overflow-wrap: anywhere` so a 60-character word with no spaces wraps. **Review item typography (2026-10-14):** `.review-comment` is 15px / line-height 1.55 / `var(--text)` (was 13px / 1.5 / `--text2`; contrast 13.7:1 on the desktop card background, 17:1 on the page background, was 8.5:1 / 10.7:1; the rule is at least 7:1). Reviewer name 14px, short key 11px, date 10px, stars 12px and the copy/open/link icons are unchanged; a review without text renders no comment element. Covered by `e2e/review-comment-typography.spec.ts` (computed style, contrast from computed backgrounds, a 220-character word and a long URL at 320 px).
- Render the data as plain React text; fix it with CSS, not by slicing the string.
- `e2e/long-text-overflow.spec.ts` checks `scrollWidth <= clientWidth` and that cards / tiles / chips stay inside the viewport at 320 / 360 / 390 / 768px for extreme names, hostnames, notices, NIP-05 values, reviewer names and versions on Dashboard (grid + list), Watchlist, Compare, Stats, Tools and every Mint Detail tab. Add a case there when a new surface shows third-party text.
- Audit tab "Recent success rate" tile: below a 445px strip width the `N / 100` and `NN% ok` sit on two lines (container query on `.audit-summary-strip`).

## Modal dialogs — semantics + focus handling (2026-10-03)

**Motion (review 2026-12-19):** dialogs fade and scale in (200 ms), phone bottom sheets slide up (280 ms), both through
`@starting-style` in `src/styles/dialogs-1216.css`; closing stays instant (they unmount). A released swipe glides back
(`useSheetSwipe`). Reduced motion: none of it.

Every modal now has `role="dialog"` + `aria-modal="true"` + an accessible name (`aria-labelledby` an id on the visible title, or `aria-label` where the title is computed), and gets its focus behaviour from one shared hook, **`src/hooks/useModalFocus.ts`**:

```tsx
const dialogRef = useModalFocus()            // or useModalFocus('.md-picker-search') to start in a field
{open && <div role="dialog" aria-modal="true" aria-labelledby="…" ref={dialogRef}>…</div>}
```

It is a React 19 callback ref (works for dialogs rendered conditionally inside a big page component; the returned cleanup runs on unmount). On mount it remembers `document.activeElement` as the trigger and focuses the dialog container (`tabindex=-1`, outline off, so nothing looks different) or the `initialFocus` selector; Tab / Shift+Tab wrap inside the topmost open dialog (a stack handles two dialogs mounted in one commit), a `focusin` guard pulls back focus that escapes some other way; on unmount focus returns to the trigger if it is still in the DOM. **Escape, outside click and the close button are NOT in the hook** — each modal already had its own (window `keydown` listener, overlay `onClick`); an open ⓘ tooltip still swallows Escape first via `tooltipManager`'s capture-phase listener. A new modal = `role`/`aria-modal`/name + `ref={useModalFocus()}`; give its close glyph button `aria-label="Close"`.

| Modal | File | Name from |
|---|---|---|
| Login | `AppShell.tsx` | `#nostr-modal-title` (both views) |
| Watch this mint (card / Mint Detail) | `MintCard.tsx` / `MintDetail.tsx` | `aria-label` |
| Write a review | `mintDetail/ReviewModal.tsx` (in `MintDetail.tsx` until 2026-12-10) | `aria-label` (already had role + aria-modal before) |
| Mint QR · Reliability breakdown · NUT detail | `mintDetail/MintQrModal.tsx` · `MintDetail.tsx` · `mintDetail/NutModal.tsx` (the QR and NUT dialogs moved out on 2026-12-10; the form state of the review and the shared `dialogRef` stay in `MintDetail.tsx`) | `#qr-modal-title` / `#reliability-breakdown-title` / `#nut-modal-title` |
| Submit a mint | `dashboard/SubmitMintModal.tsx` | `#submit-modal-title` |
| Compare picker (Dashboard / Watchlist / Mint Detail) | `MintComparePicker.tsx` | `#md-picker-title` — starts in the search field (`autoFocus` replaced by `useModalFocus('.md-picker-search')`); the list is one Tab stop (listbox of button options, arrow keys inside, ArrowDown from search enters it) |
| Comparison | `ComparisonModal.tsx` | `#cmp-modal-title` |
| Stats: software versions / location mints / NUT coverage / other locations / failed checks (bottom sheets up to 767 px since 2026-12-01, `useSheetSwipe`) | `Stats.tsx` | `aria-label` |

**One dialog family (UI/UX review 2026-12-16, S7, owner approved):** every dialog above is 440 px wide on desktop
(`--modal-w`; Compare keeps its own width), title 17px/600 in sentence case with the subtitle under it, one backdrop
(`--overlay-bg`, no blur since 2026-12-22, M2: it made sheets stutter on phones), and on phones (767 px and below) EVERY dialog is a bottom sheet with a grip that is
pulled down to close (`useSheetSwipe` on each dialog element; `src/styles/dialogs-1216.css` for the shared rules, the
Stats sheets keep theirs in `Stats.css`). The login dialog is "Log in with Nostr" (was "Connect with Nostr"), the score
breakdown "How the N is made" (was "Reliability Score Breakdown") with "Methodology version N" under it, and from 1024 px
"How it is made" scrolls to the Overview side panel instead of opening the dialog (P5, `openScoreBreakdown()` in
`MintSummaryStrip.tsx`; the dialog stays below 1024 px and on the other tabs).

- **Close button added** only to the Submit modal (`.submit-modal-close`, ✕, absolutely positioned in the corner like `.nut-modal-close`; `.submit-modal` got `position: relative`, nothing reflows). Every other modal already had one; the glyph-only ones (`×`, `✕`, `IcClose`) got `aria-label="Close"`.
- **Submit modal Single input (2026-10):** `src/utils/submitInput.ts` `classifySubmitInput()` sorts the field into empty / https URL (parsed, normalised like backend `normalizeUrl`, ≤500) / npub (bech32-decoded) / invalid npub / nsec1 / hex / nprofile / http / spaces / too-long / junk. ONLY `url` and `npub` may cause a `/api/mint/probe` or relay request; everything else stays in the browser (verified by counting WS frames + probe requests). npub only — no hex/nprofile. The key lookup queries the same 6 `NOSTR_LOOKUP_RELAYS` one subscription each so a real EOSE (<4 s) is told apart from nostr-tools' own 4.4 s EOSE timeout → distinct messages (found / none found / relays unreachable / non-https announcement); only events of kind 38172 authored by the typed key are used, and of those the one with the highest `created_at` wins (equal → first received; any relay, any arrival order) and its first `u` tag is the mint (2026-10-04) — an event stamped more than 10 min in the future is ignored, and the newest announcement is never replaced by an older one (newest non-https → the non-https message, newest without `u` → "none found"). The Submit button uses `aria-disabled` (focusable, click guarded in `handleSubmitMint`), and the reason + lookup + preview share one `#submit-status` live region.
- **Submit modal, one field (2026-12-22):** the Single | Bulk tabs are gone; the rules of the next points apply to one line and to a list of lines in the same `#submit-input` (`stats-dashboard-watchlist-ui.md`, "UI/UX round 3").
- **Submit modal Bulk (2026-10):** `src/utils/bulkInput.ts` `parseBulkInput()` reuses the Single classifier per line (trim, blanks ignored, https only, de-duplicated after `normalizeMintUrl`, npub/hex/nsec lines invalid — an nsec line is never echoed). A debounced (400 ms) live summary (`N valid · N invalid · N duplicates · N already tracked`) sits in `#bulk-status`; the button reads `Submit N mints`, is `aria-disabled` at 0 and above `MAX_BULK_URLS` (100, mirrors `MAX_DISCOVER_BATCH`) where nothing is sent. Results show full normalised URLs; a failed row shows `✗ Failed` plus the message from `probeErrorMessage(errorKind)` (`bulkFailureMessage` in `bulkInput.ts`; there is no separate blocked status — the backend reports a blocked address as `dns`), and only when no `errorKind` came back does the server's error string pick a fallback text (`classifyBulkError`). Response rows map to sent lines by index only if `results.length` equals the lines sent, else one whole-submission error. 502/503/504, network errors and non-JSON answers give one 'took too long' message and return to the form with the text kept. Summary/banner tone: success / warning (amber, banner `info`) / error (`queued-banner-error`). Known limit: the backend probes sequentially (up to 10 s per mint) and the repo's nginx sets no `proxy_read_timeout` (default 60 s), so a large batch of slow mints can 504 although the server keeps going.
- **Submit modal a11y (2026-10):** Single/Bulk are a real `role=tablist` (roving tabindex, ←/→/Home/End keep focus on the tab; a click still moves focus to the tab's field) with `role=tabpanel` panels labelled by their tab; the active tab has an accent border + soft fill. Fields have visually hidden `<label>`s, `aria-describedby` → limits / helper / status regions (the Submit button's own `aria-describedby` is `#submit-desc #submit-helper` / `#bulk-desc #bulk-limits` while the field is empty — those already say what to enter — and `#submit-status` / `#bulk-status` once it is not), `inputMode=url`, `autocapitalize=none`, no autocorrect/spellcheck. `#submit-status` / `#bulk-status` are `role=status`; `role=alert` only for the 429, whole-submission and submit failures. After a result the Close button gets focus (the Submit button is gone). Contrast uses `--submit-field-border` / `--submit-error-text` (color-mix of existing tokens, ≥3:1 borders, ≥4.5:1 text; unavailable Submit = flat muted fill, not opacity .4). Touch (`pointer: coarse` / ≤600px): 44px hit areas via `::before` on tabs/Cancel/Submit/close, input min-height 44px; close button visible size 24px. The dialog has `max-height: calc(100dvh - 24px)` + `overflow-y: auto` (overlay scrolls too) so close + footer are reachable at 320–500px heights.
- **Submit modal empty field + fonts (2026-10-04):** with an empty field the reason line renders nothing (Single: the `empty` class; Bulk: the debounced `bulkSettled` is blank) — the description and the helper line above already say it; every reason for non-empty input is unchanged (`submitInputReason()`, `bulkReason`). `#submit-status` / `#bulk-status` stay in the DOM as empty `role=status` regions so later states are still announced, and carry `.submit-status-reserve` (`min-height: calc(11px * 1.5 + 10px)` = one reason line + its margin) so the dialog does not change height when the first character produces a reason (measured: Single empty → "x" and Bulk empty → one valid line keep the same dialog height and Cancel/Submit position at 1440 and 390px). The empty state therefore keeps a ~26px gap above the buttons on purpose. Fonts, measured on a production build with the platform font from CDP `CSS.getPlatformFontsForNode`: descriptions, hints, limits, reasons, status/result messages and the tab labels are DM Sans; the input, textarea, placeholders, URLs/hostnames in results and the inline `code` are JetBrains Mono; the title and the Cancel/Submit buttons were JetBrains Mono and are now DM Sans like the title and buttons of every other modal (sizes/weights untouched — the other modals disagree with each other: titles 14–16px, buttons 12–13px). Known, unchanged: the close `✕` (U+2715) is in neither web font and renders from the system fallback, same as the five Stats `.nut-modal-close` buttons; `✓` / `⟳` in the Bulk status column likewise.
- **Not modals, left alone:** the account menu panel (`AccountMenu.tsx`) and the Filters panel are disclosure panels (`aria-expanded`, no overlay, no trap).
- **Known gap, not changed:** the page behind a dialog is not `inert` (no `inert` attribute anywhere in `src/`; Tab is trapped inside the topmost dialog by `useModalFocus` instead, and a screen-reader virtual cursor can still leave the dialog). Fixed since the earlier note of this entry (verified 2026-10-08): the page behind does not scroll while a dialog is open (`lockScroll()` in `useModalFocus.ts`, reference-counted), and the click rows that had no focusable trigger (NUT card on Mint Detail, `.sw-row`, `.stats-nut-row`, `.dist-row-clickable`, `.dist-more-row` on Stats) now use `clickableProps()` (`role="button"`, `tabIndex=0`, Enter/Space), so focus returns to them when the modal closes.
- Test: `e2e/modal-dialog-semantics.spec.ts` (one test per modal × requirement; `MODAL_AUDIT=1` prints a JSON line per modal for the pass/fail table; also 390 / 320px overflow). `e2e/mint-detail-review-modal.spec.ts` now finds the review modal by `getByRole('dialog', { name: 'Write a review' })`. **Both were written without being run** (2026-10-03, on request: no test runs) — run `npx playwright test e2e/modal-dialog-semantics.spec.ts` before relying on them.

### White focus ring on chart tap (2026-08-07) — the element is the `<g>`, not the `<svg>`

**GOTCHA — two earlier fixes targeted the wrong element and shipped without effect.**

Tapping any Recharts chart on mobile painted a white, rounded rectangle around the
chart's plot area. Root cause: Recharts 3.x renders its internal z-index layers as
`<g tabindex="-1">` inside the chart `<svg>` (`recharts/zIndex/ZIndexPortal.js` —
`.recharts-zIndex-layer_100` for Area, `_400` for Line, and so on; the tooltip wrapper
in `component/TooltipBoundingBox.js` is the same). `tabindex="-1"` is not
keyboard-reachable, but Chrome **does** focus such an element when it is tapped, and
then paints its default two-tone focus ring (`outline: auto` — white outer ring, dark
`rgb(16,16,16)` inner ring, rounded corners) around that `<g>`'s box.

Why the earlier attempts missed it:
- `.recharts-surface:focus { outline: none }` — `.recharts-surface` is the `<svg>`. The
  innermost focusable element under the finger is the `<g>` inside it, so the `<svg>`
  only ever gets focus when the tap lands on the chart's blank outer margin.
- `-webkit-tap-highlight-color` — that controls the Android tap *flash*, a different
  mechanism entirely from a focus ring.

Fix (`src/index.css`): `.recharts-wrapper [tabindex="-1"]:focus{,-visible}` → `outline: none`.
Matching on the attribute rather than the generated class name survives recharts
renaming its layers. Zero a11y cost — `tabindex="-1"` can never be reached by keyboard,
and the keyboard ring on the `<svg>` (`tabIndex={0}`) is deliberately kept.

**Diagnostic method that found it** (use it again for any "mystery visual state on tap"):
`page.touchscreen.tap()` on an emulated mobile device, then walk the full ancestor chain
from `document.elementFromPoint(x,y)` to `<html>` and diff `getComputedStyle()` before vs.
immediately after the tap — never assume which element is involved. Automated assertions
alone were what let the two bad fixes pass; a clipped screenshot before/after at
production contrast is what actually proved the ring's position and shape.

Regression test: `e2e/chart-tap-focus.spec.ts` (Pixel 7 emulation). It asserts that *no*
element in the chain under the tap point has a non-`none` `outline-style`, so it stays
correct even if recharts moves the focus to a different node. Verified the test actually
fails without the CSS rule (not just that it passes with it) before landing.

**Verified on Chromium/Android only** (Playwright + Pixel 7 emulation). iOS Safari/WebKit
has NOT been verified — WebKit handles focus on `tabindex="-1"` differently from Chrome,
so if the white ring reappears on iOS this needs its own targeted diagnostic pass, not an
assumption that the same fix covers it.

### Navbar since the 2026-11-18 redesign (phase 2) — current rules

- **Links:** plain text links, no segmented box; the current page is `color: var(--text)` with a 2px copper underline
  (`box-shadow: inset 0 -2px 0 var(--action)`). The Watchlist count badge is copper (a count, not a health state).
- **Log in:** a neutral outlined button (`--border-strong`, `--text`), visible text "Log in" (the accessible name stays
  "Login via Nostr"). Copper is kept for the one primary action of a page.
- **Phones (<=640px): a menu button** (`.navbar-menu-btn`, `aria-expanded`, `aria-controls="navbar-links"`, name "Menu" /
  "Close menu") left of Log in replaces the row of links. Open, `.navbar-inner.menu-open` shows `.navbar-tabs` as a column
  under the bar (over the page since 2026-12-22, M3: absolute, `--surface`, rows 44px+, the current page in copper; nothing moves). It closes on a new page (the state is "open on this
  pathname", so no effect is needed), on Escape (focus back to the button) and on a pointer down outside the navbar.
  The old two-row layout (logo + Login, then the six links wrapped below) and its <=430 / <=359 px tweaks are gone.
- Above 640px everything below still applies (one row, the shrink steps by width and login state).

### Navbar — one row between 641px and where it fits (2026-09-29, `AppShell.css`)

The 640px two-row breakpoint is unchanged. Above it, the single-row navbar used to overflow every
page (140px at 700, 72px at 768, 40px at 800; logged-in up to ~980px) because the Login button /
profile chip is `flex-shrink: 0` + `nowrap`. Natural widths (measured with transitions off — `.nav-tab`
used to have `transition: all`, which made live-resize measurements lie; since 2026-09-30 it only transitions
`color`/`background-color`/`border-color`, hover and active look identical. Still `transition: all` in
`AppShell.css`, deliberately untouched: `.navbar-login-btn`, `.nostr-cancel-btn`,
`.nostr-connect-btn` — the first two change padding at the ≤765/≤660px steps and so can still animate it): logo 124 (icon only 28), tabs 520
(tightened 426), Login 144 (short 75), profile chip + Disconnect 281 (135 without name/badge/npub) — superseded 2026-10-01, see "Account chip + panel";
the row needs those + 72px (36 padding + 3×12 gaps). Each step starts at the width where it is first
needed; wider viewports look as before. `.navbar-inner` gets `.is-authed` when logged in.

**Navbar width + Login button (2026-10-01):** `.navbar-inner` uses `max-width: var(--dash-chrome-max)` and `padding: 0 var(--page-pad)` — the same variables as the page content — so its edges equal the content edges at every width (was a fixed 1400px, 58px wider per side at 1920). The `.navbar` background/border stays full-bleed. The Login button is always just "Login" (lucide `Zap` line icon — outline, no fill, no ⚡ character — `aria-label="Login via Nostr"`); the old ≤765px label switch and `.navbar-login-extra` span are gone, so "Login 144" above is now ≈ 90 (short 75). Login modal header badge uses the same `Zap` line icon (18px, stroke 1.75) instead of ⚡ (it was `LogIn` for one commit, swapped back to the bolt on 2026-10-01). Test: `navbar inner row edges equal the content edges` in `e2e/navbar-tablet-layout.spec.ts`. LN pills on mint cards, Watchlist/MintCard/MintDetail login prompts (`⚡ Login via Nostr`) were deliberately left unchanged. **Follow-up (2026-10-01):** the modal's nsec/extension `Connect` and `Retry` buttons now use the same lucide `Zap` outline (13px, stroke 2.4, `aria-hidden`) instead of ⚡; the nsec warning box uses a lucide `TriangleAlert` (13px, copper, `aria-hidden`, flex-aligned to the first line) instead of ⚠️ and the text is shortened ("Pasting a private key into a browser is risky. Prefer a NIP-07 extension or a remote signer, and only use this on a device you trust."); nsec subtitle is "Your key is held in this browser's memory for this session, cleared on logout." (matches the in-memory-only + `removeNsecShim()` behaviour). The remote-signer paste-row `Connect` (same `.nostr-connect-btn` class, separate `<button>`) got the same `Zap` later the same day; the icon stays rendered in the loading state (label `…`) so it never toggles. Test: `e2e/login-nip07.spec.ts`.

| Step | Logged out | Logged in |
|---|---|---|
| tabs `padding 6px 9px`, `gap 2px` | ≤ 840px | ≤ 996px |
| wordmark hidden (`.navbar-wordmark` visually hidden; home link has `title="MintRadar"`) | ≤ 696px | ≤ 902px |

Logged-out fits untouched from 840px, logged-in from 997px. Not done on purpose: making the auth
area shrinkable (no effect — nowrap contents just clip) and a separate "hide npub only" step (the
npub sits under the name row, so hiding it saves height, not width). Long display names are clamped from
641px (2026-09-30, see "Layout overflow fixes" below). Between 841 and 858px the logged-out row already has less
than its 18px right padding (content fits, but a slower font swap can push it over — the e2e test
waits for `document.fonts.ready`). Tests: `e2e/navbar-tablet-layout.spec.ts`. The two Dashboard overflows seen while measuring (`.submit-btn` at
~901–990px, `.sort-segment` at 360px) were fixed 2026-09-30, see below.

**Phones ≤430px — tab links on one row (2026-09-29):** the six labels are ≈296px of text in a 324px row at
360px, so the 16px column gap plus the inline Watchlist count badge (rendered only when logged in with
watched mints) pushed "Learn" onto a second row. `@media (max-width: 430px)`: `justify-content:
space-between; column-gap: 6px`, and `.nav-tab-badge` is absolutely positioned on the label's top-right
corner (takes no width). One row from 360px up; below ~350px the labels still wrap (`flex-wrap` kept).
Test: `navbar-mobile-layout.spec.ts` ("tab links stay on one row…", badge injected into the DOM).

### Layout overflow fixes (2026-09-30)

Measured with `scrollWidth` vs `clientWidth` at 320–1440px on Dashboard (cards/list, Filters open/closed,
logged out/in), Watchlist, Stats, Tools, Wallets, Learn and a tracked Mint Detail. Watchlist does NOT share
the Dashboard toolbar (its Filters/sort row was removed 2026-09-04) and never overflowed.

1. **Dashboard `.submit-btn` at 901–990px.** Overflow 90px at 901, 41 at 950, 1 at 990, 0 from 991; identical in
   every state. Cause: `.dashboard-controls` (non-wrapping flex row; search + Filters + sort segment + view
   toggle + refresh + Submit) needs 991px, and `.submit-btn` is `flex-shrink: 0` with its right edge at 991px.
   The ≤900px block (`flex-wrap`) did not cover 901+. Fix (`Dashboard.css`): `@media (min-width: 901px) and
   (max-width: 1000px)` wraps the row and gives only `.search-wrap` its own line (Filters joins the sort row);
   controls keep desktop size, Submit stays in the toolbar, 9px slack above the 991px limit.
2. **Dashboard `.sort-segment` at ≤360px.** Its five buttons have a 351px minimum (`flex: 1 1 100%`, implicit
   `min-width: auto`); the row has 332px at 360px (5px over), 312 at 340 (25), 292 at 320 (45). 375px and up fit.
   Fix: `@media (max-width: 370px)` — `.sort-btn` horizontal padding 3px (fits 340–370px, no scrolling) and
   `.sort-segment { min-width: 0; overflow-x: auto }` (scrollbar hidden) so 320px scrolls inside the segment
   only. `Dashboard.tsx` keeps the active option centred in view via `sortSegmentRef` when the segment overflows
   (the default "Reliability Score" is the last button).
3. **Navbar long display name above 640px.** Superseded 2026-10-01: the `100cqw − N` constants (685/781/875) and `container-type` on `.navbar-inner` are gone — the chip and `.navbar-auth` (logged in) are shrinkable flex items and `.navbar-username` is `flex: 0 1 auto; max-width: 200px` with an ellipsis, so the name takes whatever room the row has left. Measured min name width 50px at 641px (80-char name), so the name never has to be dropped in the one-row layout.

**Rule applied:** wrap or shrink the smallest thing inside the toolbar that overflows, in a media query that
covers only the overflowing range; never hide or move a control. Everything else in the matrix
(320…1440px, all pages, logged out/in) has `scrollWidth <= clientWidth`. Tests: `e2e/layout-overflow.spec.ts`.

4. **Mint Detail `.md-summary` at 769–864px (2026-09-30, the "intermittent" `.md-sc` overflow).** Not timing and
   not login: it depends on the Community-rating tile. A *rated* tile (`★★★★☆ 4.2` + "N reviews") has an
   unshrinkable min-content (~224px card), and the five `.md-sc` flex items (`flex: 1`, implicit
   `min-width: auto`) together need ~845px ("1 review") to ~865px ("12 reviews"). Above 768px `.md-summary` is a
   non-wrapping flex row (≤768px it is a 2-col grid), so 769–864px pushed the page sideways (html is
   `overflow-x: visible`, only body clips — the page really scrolled: 73px at 769, 42 at 800; logged in and out
   alike). It looked intermittent only because the tile flips between states: until the stored reviews load it
   shows the `/api/mints/known` rollup (`reviewCount`/`reviewAvgRating` → stars), then "No reviews yet" when the
   stored list is empty (the e2e mocks: rollup says 12 reviews, stored list is empty → overflow at first paint
   only, gone at network idle). Real mints with ≥1 rated review overflowed permanently. Fix (`MintDetail.css`):
   `.md-summary { flex-wrap: wrap }` — tiles wrap to a second row only where the row would not fit (769–860px
   with a rated tile), one row from ~861px and unchanged when the tile is "No reviews yet"/"Unrated".
   **Rule: a `display: flex` row of tiles with `min-width: auto` items needs `flex-wrap: wrap` (or `min-width: 0`
   plus wrapping content) — a tile whose content can change after load (rating, badges) will widen the row.**
   Tests (fonts delayed 1.5s, late and stored reviews, moments a/b/c): `e2e/layout-overflow.spec.ts` "Mint Detail".
   The 4px `.md-sc`/`.md-tab` overflow at 320px noted earlier did not reproduce (321px, rated tile: 0px) and was
   not touched; a `.md-tab` overflow was not re-investigated.

## Tooltips — one component (2026-10-14, supersedes the per-container positioning fixes and `useTapTooltip`)

**Every explanation in the app is an `InfoTooltip`** (`src/components/InfoTooltip.tsx`). The bespoke popups (`.audit-tooltip` and its
`-down` variant, the inline-style boxes of `ComparisonModal`, the `useTapTooltip` hook and its per-trigger `useRef`s) and title-attribute
explanations on chips are migrated and deleted. A test (`src/__tests__/tooltipPatterns.test.ts`) fails if one of them comes back.

**Review 2026-12-19 (owner):** explanation lines that repeated on every visit moved into ⓘ again: Keysets (Mint Detail),
the payment method names (chips in Units and methods, replaced 2026-12-29 by Deposits and withdrawals), and on Stats average uptime, Network health (title + band word),
Most reliable, Score movers and Lightning node hosting. Counts in `e2e/fixtures/tooltipExpected.ts`, texts in
`tooltip-texts.json` (regenerated). Full list: `docs/claude/design-palette-and-chrome.md`.

**The contract** (also at the top of `InfoTooltip.tsx`; checked on every page/state, five viewports, mouse and touch, by
`e2e/tooltips-contract.spec.ts`):
- **Trigger:** a real `<button type="button" data-tooltip-trigger>`. Icon mode (no children): the ⓘ (or ⚠ with `tone="warn"`), named by
  `label`, or `about="Latency"` → "More information about Latency", default "More information". Chip mode (children): the chip / badge /
  value the tooltip explains is the button's content (the chip keeps its own classes inside; nothing looks different), and the content is
  its accessible name. While open the button has `aria-describedby` → the tooltip's id; the tooltip is `role="tooltip"` and exists in the
  DOM only while open.
- **Opening:** mouse hover after ~100 ms (leaving closes); keyboard `:focus-visible` opens, blur closes, Enter / Space toggle; touch: a
  tap opens, a second tap on the trigger or a tap anywhere else closes. **Escape closes only the tooltip** (window capture listener,
  `stopPropagation` — every container listens in the *bubble* phase, so a new Escape handler for a dialog/panel must not use the capture
  phase) and focus stays on the trigger. One tooltip at a time.
- **`src/utils/tooltipManager.ts`** owns that: the one open tooltip, and the only document/window listeners (Escape, `pointerdown`
  outside, resize, orientationchange, visual-viewport and scroll re-placement). They are registered when a tooltip opens and removed
  when it closes; nothing is held while all tooltips are closed, and an unmount cleans up.
- **Position:** `src/utils/tooltipPosition.ts` (`computeTooltipPosition`, pure, unit-tested): above the trigger, else below, centred and
  clamped inside the visual viewport with an 8 px margin, a 6 px gap (never covers its trigger), cut to the roomier side and scrolling
  when neither fits, kept inside when the trigger has scrolled away (the component closes then). One rectangle read per placement.
  `position: fixed` in a portal: the nearest enclosing `[role="dialog"]` when the trigger is inside one (above the dialog's content and
  inside its focus trap — `useModalFocus` makes nothing inert, it traps Tab and locks scroll — and the Escape stays with the tooltip),
  else `document.body`; `z-index: 2000`. An ancestor with a `transform` or a `backdrop-filter` is the containing block of fixed
  descendants: the component lays the box out at 0/0 first and corrects by where that landed, so the result is right wherever the
  containing block sits. Width: the `width` prop (default 220), capped at `min(320px, 100vw − 16px)`.
- **Hit area:** the visible icon stays 10–13 px; the button is padded by 7 px per side with the same negative margin (24+ px square, the
  layout does not move). Chips get 3.5 px above and below (24+ px high). Where a neighbouring control is within reach the hit area is cut
  on that side with `--tt-hit-t/r/b/l` (and `--tt-ml` for an icon that used to carry a margin-left); cases: the New / Test mint chips above the URL button (`.md-namebox`: 4 px above,
  2 px below), the filter tag's text (`.filter-tag`: 6 px, the close button is beside it). The NIP-05 icon keeps its 44 px touch
  overlay (`::before`); the Dashboard Unit / Method icons are gone (F1, 2026-10-28). Cards: `.mint-card .info-tooltip` stays above the stretched-link overlay; `click` never reaches the host
  (`stopPropagation` + `preventDefault`), so a card, a label or a dialog backdrop is not activated.

**Adding a tooltip:** use `<InfoTooltip text="…" about="Visible label" />` (icon) or `<InfoTooltip text="…"><span className="chip">…</span></InfoTooltip>`
(chip). Never a `title` attribute for an explanation, never a bespoke popup, never an `aria-label`-less icon. Build the text from the
constant the code uses (see `utils/networkHealthIndex.ts`). Titles that remain (labels of icon-only buttons, text that repeats the visible
name or an ellipsised value) are listed with their reason in `tooltipPatterns.test.ts`; a new one fails that test.

**Tooltip texts: style and where they come from (2026-10-14).** Rules for every text: English, plain words, one or two short sentences, 160
characters where possible and **220 at most**, no ALL CAPS word (technical names like DLEQ are the only exceptions), none of "safe",
"secure", "trusted", "guaranteed", "recommended" as a verdict, nothing that implies solvency or reserves (the score is operational
health only), and the same terms everywhere: "Reliability Score", "Community Rating", "audit data from cashu.info", "attributed to this
mint", "probe", "mint" (never "minter"), numbers with units.
- **A number, window, threshold, list or button name in a text comes from the constant or function the code uses, never typed a second
  time.** `src/utils/tooltipTexts.ts` holds the builders (`reviewSurgeText()`, `versionRowText()`, `auditRowText()`, `scoreFormulaText()`,
  `cashuInfoViewText()`, `moreAlertsNote()`, the HTTP-error explanations ...); numbers shown OUTSIDE tooltips follow the same rule (2026-10-14: breakdown row labels, audit detail lines, Outages label, Watchlist explainer, notification notices, Dashboard hidden-mints note, `FRESH_MINT_MONTHS` in the NHI formula; each is a builder or constant in `tooltipTexts.ts` / `networkHealthIndex.ts` with a parameter, covered by `displayedNumbers.test.ts`); the Network Health Index texts stay in
  `networkHealthIndex.ts`, the Latency caption in `constants/probeLocation.ts`. Score-component maxima are derived by calling the real
  functions (`uptimeComponent(100)`, `pointsForMinorsBehind(0)`, `contactComponent(99)`, `auditComponent(0, ...)`), so the text cannot drift
  from the score. Facts only the backend defines (review surge rule, audit window of ~100 swaps, alert cooldowns, the 24 h uptime window)
  are declared once in `tooltipTexts.ts` and compared with the backend by `src/__tests__/tooltipTexts.test.ts`.
- **`tooltipTexts.test.ts`** fails when a number in a built text differs from its source (it extracts the numbers and compares them with the
  expected list), and runs the style rules on every built text and on every text of the e2e extraction fixture (`styleProblems()`).
- **If a text and the code disagree, the text changes to match the code** (the meaning of a computed value is never changed to fit a
  sentence). Update the builder, not the string at the call site.
- **`e2e/fixtures/tooltip-texts.json`** is the text of every tooltip / explanatory title of every state in `fixtures/tooltipStates.ts` at
  1440 and 390 px; `tooltips-contract.spec.ts` compares the browser with it. After changing a text: `TT_WRITE_TEXTS=1 npx playwright test
  e2e/tooltip-texts-update.spec.ts` (about 6 minutes), then read the JSON diff - it is the list of what users will see.
- **e2e rule (2026-10-14): never fix a race with a timeout.** Assert server-confirmed UI (a pill that is on, a saved flag) only after awaiting the mocked response (`await api.release()` waits until the gated request has reached the mock; `seedFlags` waits until the pills show the seed); read tooltip text only after the tooltip is open (the trigger has `aria-describedby` and its `role="tooltip"` target is visible - `extractTooltipTexts`), never after a fixed `waitForTimeout`.

**Not migrated, on purpose:**
- Chart tooltips (hover values drawn inside a chart): the Recharts `<Tooltip>` of the uptime/latency chart on Mint Detail (`MintDetailHistoryChart.tsx`),
  the two in `ComparisonModal.tsx` (history lines) and the Stats reliability trend chart (`ReliabilityTrendChart.tsx`).
- Titles on hosts that are themselves controls, where a nested button would be invalid or change what the host does: the Tor chip inside the copy-URL button, the CDN / anycast row of Geographic Distribution (a
  clickable row), the "Redeem to Lightning" link.
- Titles on table rows (the grey swap rows) and the swap bar ("Last swaps, newest first": kept on purpose, nothing else on the page says which end is the newest) and its outcome marks (a sparkline-like strip of
  hover values). Their text is also reachable another way (the State cell's tooltip and visually hidden text).
- The Stats software modal has no tooltip trigger of its own.

**Visible differences from the old popups:** none in size, colours, font, radius or shadow (the box CSS is the old `.audit-tooltip` /
`.info-tooltip-pop`). The tooltips no longer inherit `text-transform` from the label they sat in (the Tools "Signature check" tooltip was
upper-case because its trigger was in an upper-case label); they open above dialogs and are no longer clipped by scrolling containers.
The icons' hit area is bigger. (The ⓘ beside an error badge whose error has no explanation is still drawn, as a plain decorative icon —
it used to be a control that opened nothing.)

e2e: `e2e/tooltips-contract.spec.ts` (+ `fixtures/tooltipStates.ts`, `tooltipExtract.ts`, `tooltipHitArea.ts`, and `fixtures/tooltip-texts.json`,
the text of every tooltip and explanatory title, which the spec compares against), `tooltip-escape.spec.ts`,
`tooltip-facts.spec.ts`. Unit: `InfoTooltip.test.tsx`, `tooltipPosition.test.ts`, `tooltipPatterns.test.ts`.

**Escape (2026-10-02, now in `tooltipManager.ts`):** while a tooltip is open (hover, tap or keyboard focus), Escape closes only that
tooltip and is stopped before the surrounding container sees it; focus is not moved. A second Escape closes the container as before.
Every container (Filters panel via `mintradar:escape` from `AppShell.tsx`, the account menu's `document` listener, every modal's `window`
listener) listens in the **bubble** phase. e2e: `e2e/tooltip-escape.spec.ts`.

## Mobile navbar row 1 (2026-09-30)
Logo + auth stay on one row at ≤640px. Npub line is hidden; display name ellipsizes (72px, 56px at ≤360px); method badge hides at ≤360px. Tabs still wrap to row 2.


## Account chip + panel (2026-10-01)

`src/components/layout/AccountMenu.tsx` (used by `AppShell.tsx`). The logged-in chip is a `<button class="navbar-profile">` — avatar (`.navbar-avatar`, a fixed 22px round slot; https-only `<img>` loaded exactly as before: direct URL, no proxy/cache/prefetch) + name + chevron (up while open) — and a disclosure (`aria-expanded`, `aria-controls="navbar-account-panel"`, no `role="menu"`). Badge, npub and Disconnect are no longer in the chip. ≤640px (two-row layout) the name is hidden: chip = avatar + chevron, accessible name `Account: <name>`.

Panel `#navbar-account-panel` (always rendered, `hidden` when closed): name (wraps) + method badge (`nsec` has the copper `--nsec` variant + title "key held in this browser"), the shortened npub as one full-width button (click → `navigator.clipboard.writeText(full npub)` in try/catch → "Copied" / "Copy failed" for 1.5s, `aria-live="polite"` sr-only region, timer cleared on close/unmount), and **Log out** (min-height 44px; same `handleLogout` as the old Disconnect — `logout()` + `resetInMemory()`). Closes on Escape (focus → chip), outside `pointerdown`, Log out, route change, and Tab leaving the widget (`focusout` with a non-null `relatedTarget`; null = pointer, handled by pointerdown — Safari doesn't focus buttons on click). Desktop: 264px, right-aligned under the chip; ≤640px: 244px, `max-width: calc(100vw - 24px)`, right edge 12px from the screen (`right: calc(12px - var(--page-pad))`). `position: absolute` inside `.navbar-account` (relative) — it overlays, never shifts layout; it lives in the sticky `.navbar` stacking context (z-index 100), above the page chrome (verified with `elementFromPoint` on 7 pages). `.navbar-inner` is no longer a size container, so nothing clips it. `(pointer: coarse)`: chip and npub row get 44px min-height. Tests: `e2e/profile-dropdown.spec.ts`. The 3 old mobile failures there (`.navbar-npub` was `display: none` ≤640px, test clicked it) were stale-test failures, fixed by the rework.

**Avatar fallback (2026-10-01):** no picture, a non-https URL or an `onError` → `.navbar-avatar--placeholder` of the same 22px size (so nothing shifts), tinted like `.nostr-modal-icon` (`--green-soft` / `--green-bright`), showing the first *grapheme* of the name (`Intl.Segmenter`, uppercased, rendered as React text) or a lucide `User` icon when the name is empty / an npub / null. The failed URL is kept in state (`failedSrc`) and compared with the current `profile.picture`, so a different URL shows the image again without an effect. Placeholder is `aria-hidden`; the chip's `aria-label` is `Account: <name>` (falls back to the short npub for an empty name, `shortNpub()` in `src/utils/npub.ts`, since 2026-11-15; it was 8 hex characters of the pubkey) so the name is exposed even where the visible name is hidden (≤640px). The only other remote profile picture still loaded is the logged-in user's own in `MintDetail.tsx` `.rv-signer-avatar` (same `<img>` + `onError` pattern). Other people's pictures (review cards, Watchlist recommendation avatars) are no longer loaded or stored at all (2026-10-04): they show the initials tile, `profile.picture` of a kind:0 from a reviewer/recommender is not read. `MintFavicon.tsx` (mint icons) goes through the backend proxy with its own failure cache. **Testing note:** the Vite dev server CSP is `img-src 'self' data: blob:` (production nginx allows `https:`), so remote avatars never load in dev/e2e — `e2e/navbar-avatar-fallback.spec.ts` uses `test.use({ bypassCSP: true })` plus `page.route`. Tests: `e2e/navbar-avatar-fallback.spec.ts`, `e2e/navbar-avatar-scheme-guard.spec.ts`.

**Control heights + UI font (2026-10-01):** from 641px `.navbar-inner` sets `--navbar-control-h: 43px` (the tab group's measured outer height: 3+3 padding, 2 border, 35 tab) and the tab group (`height`), the Login button and the account chip (both `height` + `padding-block: 0`, 8px radius, 1px border) all use it, so top/bottom edges line up on the row's centre axis (tabs 3.5→46.5 inside the 50px row). `--nav-h` and the navbar height (51px incl. border) are unchanged. The chip avatar is 30px there (placeholder letter 14px, icon 17px); below 641px sizes are untouched. On touch tablets (`pointer: coarse`, ≥641px) the chip is 43px, not 44 — equal height wins; the npub row and ≤640px keep 44px. The name in the chip (`.navbar-username`) and in the panel (`.navbar-account-name`) use `var(--font-body)` (the chip name used to be monospace via an explicit `--font-mono` rule copied from the old chip; the panel name inherited the body font); the npub row stays monospace. Re-swept 641–1920px/3px (logged out, short and 80-char name): one row, no overflow/overlap, ellipsis kept; the minimum name width at 641px dropped from 50 to 42px (wider avatar), no step needed changing. Tests: `navbar controls match the tab group height and edges` in `e2e/navbar-tablet-layout.spec.ts`.

## Small container overflows at 320 / 360 / 768px (2026-10-02)

Elements that did not widen the page but left their own container (scan: every child vs its nearest layout parent, Dashboard / Mint Detail all tabs / Stats / Watchlist / Tools / Wallets / Learn at 320/360/390/768 with the long-text fixtures). **Fixed (CSS only, except one className hook):** Dashboard sort buttons ≤349px (segment scrolled: 319px of buttons in 290px at 320 → 10px type, 1px padding, 1px gap); Stats hero `.stat-note` at 700–900px and ≤335px (`min-width: 0; overflow-wrap: anywhere`, 10px at 700–900 so "active" stays whole; "from Nuremberg" stuck out up to 24px); Mint Detail History summary cards at ≤340px (`.md-hist-summary` className added, inline styles need `!important`; third card stuck out 19px at 320); a very long `lastError` badge (`.md-hdr-error`/`.md-error-badge`, ran ~2000px past the header at every width; ≥641px capped at 60vw because `.md-hdr-center` never shrinks). **Deliberately not fixed:** (1) Mint Detail header buttons at 352–376px — equal-thirds row of 208px at 360; Cashu.me glyphs clipped by ≤3.3px (0 at ~378px) and the Mint QR icon is squeezed to 0 width at 360–~388px; only fixable by changing padding/wrapping at normal phone widths (≤350px already wraps Compare to its own row); (2) ~~the 12px Unit info icon poking out of `.filter-field-labelcell`~~ — gone with the Unit / Method icons (F1); (3) `.dist-row-clickable` Geography rows — intentional `margin: 0 -4px` hover bleed. Tests: `container overflows @ Npx` in `e2e/long-text-overflow.spec.ts`.

### Hero action buttons at 360–379px (2026-10-03, supersedes "deliberately not fixed (1)" above)
Measured with a Range over each button's contents vs its border box (the label is a bare text node, so child rects miss it): the one-row equal-thirds action row (`flex: 1 1 0`, `overflow: hidden`, content centred, wrap fallback only ≤359px) clipped "Cashu.me" by 3.3px at 360px (Compare 1.7px), fading to 0 at ~380px; 340/350px (wrapped) and ≥380px were clean. Side padding does not help (centred content is clipped at the border box), so `@media (min-width: 360px) and (max-width: 379px)` shrinks only gaps: 6→2px between buttons, 4→2px icon↔label, letter-spacing 0.03em→0. Font, height, colours, one-row layout and everything ≥380px unchanged (boxes at 390 and 1440 are pinned in the test). Not touched: the Mint QR icon is squeezed to ~0–2px by flex-shrink at 360–~390px (pre-existing, also at 390). Tests: `hero buttons are not clipped` / `hero button boxes are unchanged` in `e2e/long-text-overflow.spec.ts`.

### Stats hero notes wrap at spaces (2026-10-03, supersedes the a9e02c5 note rule above)
History of `.stats-metrics .stat-note`: 11px / `nowrap` is the original (`Dashboard.css .stat-note`); `Stats.css:62` (89b232f) added `white-space: normal; flex-shrink: 1`; 8.5px at ≤700px (22832b4). Commit 47638ce did not touch it. The **10px size and the mid-word break were a side effect of our own overflow fix a9e02c5** (`overflow-wrap: anywhere` + `font-size: 10px` at 700–900px), not original design: `anywhere` lets the flex column shrink to nothing, so at 720px (note column 29px) "known" broke as "know|n" over 4 lines. Layout fact: ≥701px the five tiles sit in one row (tile 123px at 701 → 163px at 900; icon 40px + 28px row gap), so the note column is only ~25px at 701, 39px at 768, 45px at 800, 65px at 900 (≤700px is a 3-column grid, 54px+). Now: `overflow-wrap: break-word` + `min-width: 0` (701–900px and ≤335px) and `font-size: clamp(8px, calc(5.3vw - 30.6px), 11px)` at 701–900px — about the largest size at which "active" (6 mono chars) still fits the column: 8px at 701, ~10.1px at 768, the original 11px from ~780px. Remaining mid-word breaks: "Nuremberg" while the column is narrower than the word (< ~870px, at any size) and "active" at 701–~725px (column < 30px; 7.6px would be needed, below the 8px floor). Hero tile heights changed only inside 701–900px (a few px, 143→123 etc. because notes now wrap at spaces); 320/390/640/700/901/1000/1440 are identical. Tests: `Stats notes …` and `Stats hero with long-text fixture …` in `e2e/long-text-overflow.spec.ts`.

### Hero buttons are text-only below 400px (2026-10-03, supersedes the 360–379px gap rule and the "squeezed Mint QR icon" note above)
The Mint QR icon was flex-shrunk to 0–2px at 360–399px (7.7px at 320, 5.3px at 400) while Cashu.me (7.3px) and Compare (11.3px) kept theirs. `@media (max-width: 399.98px)` now hides all three decorative icons (`.md-quick-btn > svg`, `.md-quick-btn > span[aria-hidden]`, `.md-compare-btn > span[aria-hidden]`; text labels are the accessible names). With no icons the febda7d reductions (row gap 6→2px, icon gap, letter-spacing) are no longer needed — a 330–400px sweep shows 0px clipping without them — so that block was removed and the normal 6px gap is back. Side effect: Mint QR is 27px high like the others (28px with its icon). ≥400px is unchanged, including the still-squeezed Mint QR icon at 400px (5.3px; 12px from ~430px). The buttons' hit area is the visible 27–28px box (there is no 44px `::before` on them; unchanged). Tests: `hero buttons are text-only`, `hero icons keep their size`, `hero button boxes are unchanged @ 400/1440` and the clipping cases (now incl. 399px) in `e2e/long-text-overflow.spec.ts`.

### Hero icons hidden below 420px (2026-10-03, supersedes the 400px breakpoint above)
Sweep 340–460px (normal + long name, icons forced on): the Mint QR icon is below its 12px size at every width up to 418px — 0px at 360, 1.3px at 388, 5.3px at 400, 9.3px at 412, 10px at 414, 10.7px at 416, 12px from 420px (≥11.5px at ≈418.4px, rounded up to 420); Cashu.me (7.3px) and Compare (11.3px) are constant. So `@media (max-width: 419.98px)` hides all three icons and from 420px all render at full size (12 / 7.3 / 11.3px; 12 / 7.4 / 12.4px at 1440). With icons hidden no button text is clipped at 400–419px (the clipping at 360–376px only came with the Cashu.me/Compare icons). Boxes ≥420px are unchanged (pinned in the test at 420 and 1440). Tests: `hero buttons are text-only` (320–414px), `hero icons keep their size` (420/430/1440), clipping cases at 340/360/375/412/414/428px.

### Hero buttons: 44px touch target (2026-10-03)
Measured (touch context): visible height 27px ≤640px (padding 7/8), 30px above (padding 8/15); `position: static`, `overflow: hidden` ≤640px; 6–8px gaps; the only things 8px above/below are the non-interactive First seen line / `md-hdr-left` container and the card padding (15px below, 23px at 1440). So the existing invisible-`::before` pattern fits without touching a clickable neighbour. `@media (pointer: coarse)`: buttons get `position: relative` and a vertical-only `::before` (inset ±8px → 44px on 30px buttons; ±9.5px → 44px on 27px buttons, because it is positioned from the padding box); ≤640px `overflow: hidden` is lifted on touch (it would clip the extension, and nothing clips now the icons are gone below 420px). **Exception:** at ≤359px the row wraps (Compare 6px under the other two), so the facing edges get 4px (3px beyond the border): hit area 38.5px there instead of 44px, to avoid overlapping the other row. Mouse/keyboard, focus ring, visible boxes and page height unchanged (compared against a mouse context in the test). Tests: `hero buttons have a … touch target` in `e2e/long-text-overflow.spec.ts` (360/390/768/1440 ≥44px, 320 ≥38px; scan by `elementFromPoint`).

**Removed or merged tooltips (2026-10-14, review verdicts REMOVE / MERGE):**
- cashu.info tile "Avg swap time": no ⓘ any more (`AuditCzTile.tooltip` is optional); the label says what it is and the sibling tiles' tooltips and the tab's ⓘ state the 7 days and the source.
- "Hide test mints": the `title` on the checkbox label is gone; the one explanation is the InfoTooltip on the "Test mints hidden" tag (the card's "Test mint" badge only exists while test mints are shown, so it cannot carry it).
- Reviews tab filter-group `title` ("Counts every listed review ..."): gone; its fact moved into the Community Rating tile's ⓘ (`operatorExcludedText()`: "Excludes N review(s) from a key that is both listed as the mint's Nostr contact and the author of its NIP-87 announcement. The Reviews tab still lists it, marked Operator.").

**Four more explanations removed (2026-10-14, owner decision; `e2e/tooltips-removed-captions.spec.ts`).** The ⓘ and its text are gone; the rows INSIDE the score
breakdowns and every other tooltip stay. Where each fact lives now:
- Mint Detail **Latency** tile: caption `latencyCaption()` ("server · {PROBE_LOCATION}", `constants/probeLocation.ts`) says where the number comes from; the
  "Show my latency" button (`CLIENT_LATENCY_BUTTON_LABEL`) keeps its label and its own ⓘ. Not carried: "at the last probe" (the tile shows the latest probe anyway).
- Stats **"Network health index"** header: the subtitle `nhiSubtitle()` is "Weighted from five factors." at every width (the gauge hint "Tap or click the gauge for the breakdown." was removed 2026-10-17: the "Show details ›" link says the same)
  - that is where the gauge (`.nhi-wrap`, `role=button`, tabbable, Enter/Space) opens the dialog; above 768 px the breakdown is inline and the gauge is not clickable, so the hint
  would be false. The weights are the "(30%)" in each breakdown row; the online-set sentence (`nhiOnlineSetText()`) is in the dialog footer and the Online row's tooltip (on desktop only there).
- Stats **"average uptime"** tile: the caption `avgUptimeCaption()` is "excludes mints offline {DEGRADED_AFTER_HOURS}h+" (2026-11-13; was "of mints not offline for {N}h+", before that "of active mints"; the unit test caps it at 32 characters). The rule is the code's: mints with
  `degraded === true` (backend `computeDegraded`: >= 4 probes in 24 h and none online, or offline with the last probe older than 24 h) and mints without probe data are left out.
  Not carried (32-character limit): the 24-hour window, "mints without probe data are skipped", "test mints are included"; `Methodology` has the full definition.
- Mint Detail **"Reliability Score"** card header: the five weights are the row labels ("Uptime (40%)" ...), the new-mint cap is the `.rb-new-note` line when it applies, and the
  breakdown dialog (mobile) still shows the formula line `scoreFormulaText()`. New: one muted `.rb-scope-note` "Operational health, not solvency." under the badge (the card is hidden at <= 640 px,
  where the compact tile opens the dialog). Not carried on the desktop card: the formula as one sentence.
The extraction fixture lost exactly these four texts (and the trigger counts); `tooltipTexts.test.ts` checks they are gone and that every remaining text obeys the style rules.

**Explanations promoted from a tooltip to visible text (2026-10-14).** Each is one muted line in the existing style, next to what it explains, and
only when it applies (all in `tooltipTexts.ts`; `e2e/tooltip-promoted-lines.spec.ts` checks text, condition and fit at 320 / 390 / 1440 px):
- Keysets: `.md-panel-hint` under the title (`KEYSETS_HINT`), replaces the title's tooltip (both the Overview sidebar and the NUTs tab copy).
- New mint: `.rb-new-note` "Capped at 75 for the first 30 days (new mint)." under the score in the Reliability Score panel. The panel is hidden at
  <= 640 px, so the "New" badge KEEPS a (shorter) tooltip, `newMintBadgeText()`; the breakdown dialog's visible formula line also states the cap.
- Operator reviews: `.reviews-disclaimer` line `OPERATOR_REVIEW_NOTE` above the filters (only when an operator review is listed); the badge is a plain span.
- Watchlist "More alerts": was `.notify-more-note` under the three pills; since 2026-12-11 (owner: the open card grew too tall) it is an
  `InfoTooltip` (`.notify-more-info`, name "When these alerts are sent") after the last switch, present only while the row is open
  (`moreAlertsNote()`: what triggers each alert and the 12 h / 24 h limits, built from the same constants as the backend's
  `alertTriggers.ts` / `notificationLimits.ts`). The `watchlist-3-notify` trigger count stays 0 because the rows start closed.
- The swap bar's outcome marks (still `title`s, hover values) read "OK · 13 Oct 2026, 19:59 UTC" (`formatDateTimeUtc()` in `utils/formatDate.ts`), not the raw ISO timestamp; the extraction fixture normalises both forms (`<ISO>`, `<DATE>`) because the mock times move with the clock.

## Phone text floor, 24 px targets, steady status strip (2026-10-20)

- **12 px minimum at <=767px.** No HTML text is smaller than 12px on a phone. The rules are local, at the END of each page stylesheet in a `@media (max-width: 767px)` block (`Dashboard.css`, `Stats.css`, `MintDetail.css`, `Tools.css`, `Watchlist.css`); there is no global change and the desktop sizes are untouched. Elements whose size is an inline `style` (the Stats host line and trend coverage, the Mint Detail Outdated / Backup supported / keyset pills, the sort arrow) got a class and a `!important` rule in the same block: an inline size cannot be overridden otherwise. A new small label on a phone gets 12px the same way.
- **Exemptions (the allow-list of `e2e/mobile-polish.spec.ts`):** text inside SVG charts (axis ticks and labels, sized by Recharts, not HTML), text inside an image-like element (`role="img"`), and `.sr-only`. In practice the only HTML text left below 12px is the two-letter monogram of a mint without an icon (`MintFavicon`, 42% of its tile: 9px in the 22px Stats rows) — decoration with an aria-label that would not fit its tile at 12px.
- **Dashboard sort row:** five 12px labels need ~361px, so `.sort-segment` is `flex-wrap: wrap` on phones: one row at 390px, a second row below ~380px (the active button is never scrolled out of sight; the old <=370px scroll fallback has nothing left to scroll).
- **Touch targets:** (`button.nhi-show-details` is gone with the 2026-11-19 Stats redesign; the five Network health factor ⓘ are 24 x 24, `mobile-polish.spec.ts`.) Not touched on purpose: inline links inside a sentence (`/about`, `/methodology`, `/for-wallets`), and `.card-link` / `.learn-card-link`, whose `::after` stretches over the whole card (the card is the target).
- **Home status strip:** `.dash-status-item b` is `inline-block; min-width: 2ch; tabular-nums`, so the "—" shown while `/api/mints/known` is pending and a two-digit count take the same room; nothing after them moves when the data arrives (the dashes themselves are unchanged).
- Tests: `e2e/mobile-polish.spec.ts` (text-size scan of every audit route and the five Mint Detail tabs at 390 and 320 with the allow-list above, the 24px target, no overflow on Home, the Home layout shift with `/api/mints/known` held until the request reached the mock: total < 0.02 and the strip, its items and the controls keep their boxes).

## Touch hit areas, 320 px nav and sort row, phone list cut (2026-10-25)

- **Hit areas grow only for a coarse pointer.** Small icon buttons (card star / compare, Mint Detail copy icons, hero star, review actions, nav tabs, `.md-back`) get an invisible `::before` (`position: absolute; inset: -Npx`) inside `@media (pointer: coarse)` so the tap area reaches up to 44 px. The visible size, colours and layout are unchanged (no padding, no new box), the desktop (fine pointer) is untouched; the inset is capped so two neighbours' areas never overlap (checked by the hit probe: `elementFromPoint` at the edges of each enlarged area lands on its own button). `.md-back` uses `margin-inline-start: -9px` to keep its text aligned while its target is 44 px.
- **320 px:** below 390 px the Dashboard sort chips use short labels (`.sort-lbl-short` / `.sort-lbl-full`, e.g. "Reliability Score" → "Reliability"), so the row does not wrap a single chip; below 360 px the nav tabs are 12.5 px with a 4 px gap, so "Learn" stays on the row. At 390 px and wider nothing changes.
- **Phone Dashboard (≤640 px, `src/utils/mobileCollapse.ts`):** see `stats-dashboard-watchlist-ui.md` ("Phone list: first 10 online mints"). The cut uses `useMediaQuery('(max-width: 640px)')`, not `useIsMobile()` (768 px), so portrait tablets are unchanged. `useMediaQuery` reads "not matching" where `window.matchMedia` does not exist (jsdom without a stub).

## Login on a phone (UI/UX report, 2026-11-22)
- **M7:** on a phone (`isMobileDevice()`), Remote signer leads with a filled **"Open in signer app"** (48px).
  - The copy link and "New link" follow.
  - The QR (a phone cannot scan its own screen) is folded under **"Show QR for another device"** (`.nostr-qr-toggle`, `aria-expanded`).
  - A desktop is unchanged: QR first and no open link.
- **F1:** Nostr extension on a phone without one shows "Extensions don't run in most phone browsers" instead of the install link.
  - It also shows a button, **"Use Amber instead"** on Android and "Use a signer app instead" elsewhere, which switches to Remote signer.
- **F2:** the pairing status (`PairingStatus.tsx`, `utils/pairingStatus.ts`) reads, for example, "Connected to relay · waiting for approval (1:42)".
  - Before a relay is connected it reads "Connecting to relay… (1:58)", and after approval "Signer approved, waiting for your public key (m:ss)".
  - The countdown runs to the 2-minute pairing timeout (`initBunkerQR` returns `deadline` and `relayConnected()`).

## Add a mint and Mint QR polish (2026-11-26)

- **Mints toolbar on a phone (≤ 600px):** the Add a mint button keeps its label ("+ Add a mint", copper outline); the Sort button keeps "Sort: <option>" (it replaced the word with an icon for a few hours on 2026-11-26; the owner wanted the word back and it fits), the accessible names are unchanged (`Add a mint`, `Sort by: <option>`). At ≤ 330px the label shortens to "+ Add" (`.submit-btn-more` is hidden). Measured with the longest sort label and the reset button visible, with "Sort:" shown: see the spec for the widths it asserts. Both buttons reach 44px on touch through an invisible `::before` (3px above and below the 38px inside the border). Spec: `e2e/addmint-qr-polish.spec.ts`.
- **Add a mint dialog:** the Single preview says "Already tracked" (neutral box, name and "Open mint page") for a URL in `/api/mints/known` (`knownUrlSet`, same normalised form), does not probe it and keeps Add mint disabled; the box starts with the mint's icon (`MintFavicon`, 36px, the mint card's component and monogram fallback); the server is unchanged (a re-submit still answers `isNew: false`). The hints say "https:// is added to a bare address, http:// is not accepted". The Bulk field is 16px on touch / ≤ 600px (iOS does not zoom).
- **Keyboard:** `useVisualViewportFit(showSubmit)` publishes `--vv-top` / `--vv-h` on `<html>` from `window.visualViewport`; `.submit-modal-overlay` uses them as its top and height and `.submit-modal` as its max-height base, so the dialog is centred in what the keyboard leaves visible, scrolls inside itself, and the button row is `position: sticky` at the bottom of the box.
- **Mint QR:** error correction M, 4-module quiet zone (`QR_QUIET_ZONE_MODULES`), 200px. The header is "Add to wallet" on one line (`nowrap`) with the mint name under it (`.qr-modal-mint`, `text-wrap: balance`; the old "Add <name> to wallet" broke mid-phrase on a phone) and "Scan with any Cashu wallet app" under the code. The URL is plain read-only text (`.qr-modal-url`, a div: no focus, no caret; mono 13px) with `<wbr>` after each `/` and `.` (scheme kept whole, same idea as the URL under the mint name; `overflow-wrap: anywhere` is only the fallback for a single over-long token) in a rounded box with a 32px copy icon button inside on the right (`aria-label="Copy mint URL"`, 44px touch area through `::before`, swaps to a check for 2s, a polite status says "Copied"); there is no Copy word button. The close button has a 44px touch area.

## Navbar Log in button (2026-11-27)

A1 / G-C of the 2026-11-27 review: no `aria-label` (it was "Login via Nostr", which does not contain the visible "Log in",
so voice control could not find it; axe `label-content-name-mismatch` on every page); the accessible name is "Log in".
The icon is lucide `KeyRound` (14px, stroke 2.2): the lightning bolt means payments on this site. Since the same day (owner)
the button is a copper outline (`--action` text and border, `--action-soft` on hover), the recipe of "Find a mint for me";
not filled, so it never competes with a page's one filled primary action. Later the same day (owner: the dialog did not follow the new look) the dialog's header badge became the same
copper key (`--action-soft` / `--action`, was a green bolt), the Connect / Retry buttons carry `KeyRound` instead of
`Zap`, and "New to Nostr? Get started" is a copper link (was muted grey). Specs select the button with `getByRole('button', { name: 'Log in', exact: true })`.
`BackLink` (M-B): `aria-label` = its label, because the label is hidden on phones and the chevron alone had no name.

## Touch hit areas: Learn back link, ⓘ on Stats and Tools, card star (2026-11-29)
Measured by probing `elementFromPoint` from each control's centre in each direction (it follows `::before`; the box alone said 16 / 25–27 / 28 px, and the card ⇄ was already 46 × 52). On a coarse pointer only, invisible `::before` bands, the visible boxes and the layout unchanged, a fine pointer untouched:
- **Learn back link** (`.learn-back-link`, phones show only the chevron, 16 px): `left: 0; right: 0; min-width: 44px; top: -6px; height: 44px` (6 px up, the sticky header ends just above; 22 px down into empty margin).
- **ⓘ on Stats and Tools** (`.stats-page` / `.tools-page` `.info-tooltip`, not chip mode): 44 × 44 centred (`InfoTooltip.css`). Other pages keep the 24–27 px hit area.
- **Card ☆** (`.mint-card .card-star`): was 42 px wide (the band was sized for a 26 px button); now `left: -1px; right: -15px`, 1 + 28 + 15 = 44. 1 px towards the name (half the 2 px gap), 15 px out into the empty space after the star. The ⇄ keeps its band (46 × 52).
Learn module 3 ends with "Find a mint for me" linking to `/tools#pick`, the same target as the home button (the Tools page lights the wizard card for 2.8 s and focuses it).
Tests: `e2e/touch-targets-learn-link.spec.ts` (360/390 touch: ≥ 44 × 44 and no covered neighbour; 1440 mouse: nothing grows; Learn 3 → Tools highlight equals the home flow).

## Section tabs on phones (2026-12-22)
`components/layout/SectionTabs.tsx`: a sticky row of links to the sections of a long page (Stats, a monthly report) under the navbar, phones only. The section in view is marked. The learn module and the document pages keep their own reader.

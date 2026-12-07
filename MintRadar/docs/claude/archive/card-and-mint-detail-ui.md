# Archive of card-and-mint-detail-ui.md
> History only: sections moved out of `docs/claude/card-and-mint-detail-ui.md` because they describe superseded or removed behaviour. Do not read this for current rules.

### MintCard.tsx — history (was dead code, now the real shared component)

An earlier `src/components/mint/MintCard.tsx`/`.css` was deleted (zero imports at the time). For a while Dashboard and Watchlist each had their own separate inline card renderer instead of a shared one.

**This is no longer true as of the "Post-redesign fixes round 2" session (commit f98694a) below.** `src/components/mint/MintCard.tsx` was recreated and is now the real, actively-imported shared card component used by both `src/pages/Dashboard.tsx` and `src/pages/Watchlist.tsx`. Any task targeting "the mint card" or "the watch button" should edit this file — not Dashboard.tsx/Watchlist.tsx directly — unless the change is genuinely page-specific.


---

## Full text before the 2026-12-07 condensation

> The whole chronological file as it was before `docs/claude/card-and-mint-detail-ui.md` was rewritten as current state by component. Kept so that no fact or reasoning is lost; where it disagrees with the current file, the current file wins.

> Note: references like "see X below" in this file may point into another docs/claude file; the map is the index in CLAUDE.md.
### Shared mint-formatting helpers (`src/utils/mintFormatting.ts`)

Pure, side-effect-free, unit-tested (`src/__tests__/mintFormatting.test.ts`). Import from here
instead of re-inlining — several of these exist specifically because the same logic had drifted
across components.

- **`mintHostname(url)`** — `new URL(url).hostname`, or the raw string if unparsable.
- **`displayName({ name, url })`** — the title shown on cards, in the Name sort, the Compare
  picker, and (as of `f2b25ff`) on the Stats page (Most Reliable, Reliability Score Movers, software
  drilldown, geo modal, NUT-support modal). Steps: trim → strip **one** pair of wrapping
  `"`/`'` quotes → if the result is empty or in `GENERIC_NAME_DENYLIST` (`cashu`, `cashu mint`,
  `mint`, case-insensitive) return the hostname → **suffix-collision guard (2026-09-08):** if
  the resolved name is a parent-domain suffix of the host (`host === name` or
  `host.endsWith('.' + name)`) return the full hostname. That last step fixes
  `bitcoin.aleafnd.org` vs `btc.aleafnd.org` both titling as `aleafnd.org`. `"Cashu test mint"`
  is deliberately NOT denylisted (real known test mint, kept verbatim).
- **Mint names: cleaning and the hidden list (2026-10-05).** A mint's `name` is untrusted text from its
  own `/v1/info`, so what we SHOW is cleaned; stored database values are never changed.
  `cleanMintName(raw, url)` (`backend/src/shared/cleanMintName.ts`, identical frontend copy
  `src/utils/cleanMintName.ts`, pinned by `sharedModules.test.ts`): NFC; removes control characters,
  zero-width/invisible characters (ZWSP, ZWNJ, ZWJ, word joiner, BOM, soft hyphen, blank fillers), bidi
  marks/overrides/isolates, tag characters and variation-selector abuse (one U+FE0E/FE0F straight after a
  visible character is kept); collapses whitespace; caps any run of more than 3 consecutive emoji at 3;
  caps the name at 48 grapheme clusters (`Intl.Segmenter`, ending in `…`); nothing left -> the hostname.
  `cleanMintNameDetailed` also returns `full` (the control-cleaned name) only when the shown name was
  truncated or emoji-capped: that is the card/hero `title` tooltip (`KnownMint.nameFull`). Normal, CJK,
  accented and punctuation names are unchanged. (ZWJ is stripped, so a family emoji splits into its
  members; ZWNJ-dependent scripts lose the joiner.)
  **Backend boundary** (`backend/src/mintNames.ts`, `publicMintName()` / `publicMintNameOrHost()`):
  `/api/mints/known` (`name`, `nameFull`), `/api/mint/probe` (`info.name`), `/api/mint/submit` and
  `/api/mints/discover` (`name`, `aliasOf[].name`), `/api/stats` `top5ByReliabilityScore`,
  `/api/stats/reliability-movers`, the audit-cz swap counterpart `otherMintName`, and the bot OG HTML
  (`og.ts`). Not affected: the sitemap (URLs only), notification DMs (hostname only).
  `name: null` from the API means "show the hostname" (hidden list, or nothing displayable) and the
  frontend `displayName()` then falls back to it with no duplicate host line.
  **Hidden list:** `backend/src/data/hiddenMintNames.json`, `[{ "url": "https://host", "reason": "short" }]`
  (validated at startup by `loadHiddenMintNames`: invalid entries ignored with a warning, max 200, url
  normalised like `normalizeUrl`). A listed mint shows only its hostname everywhere above; its raw name is
  never sent, not even as a tooltip. Seeded with `https://mint.sortug.com` ("vulgar name; reported by a
  reviewer"). **To add a name:** criteria are slurs, sexual vulgarity or spam; add one entry with a one-line
  reason, commit, deploy the backend (the file is compiled into `dist/data`, so a Docker rebuild is needed).
  **Frontend:** `displayName()` runs the same cleaning on whatever it is given; Submit preview cleans the
  live probe name. Mint Detail rule: a TRACKED mint uses only the known-mint name (`knownMint.name`, null ->
  hostname) for hero, document title/description and the "Name" info row, so the live probe's raw name can
  never override it; a mint with no tracked row would use the live name cleaned client-side (in practice the
  route resolves only tracked mints).
- **`mintFaviconInitials(url)`** — 2-letter monogram fallback for a mint with no icon. Strips a
  leading `www.` and/or `mint.` (case-insensitive, both if stacked — `6987e27`) before taking
  the first two hostname chars, so `mint.example.com` and `example.com` don't both render `MI`.
- **`cardReliabilityLabel(score)`** → `"Reliability <n>"` (word + number, never a bare `NN%`), `"Reliability n/a"`
  for null/undefined. Rendered on the card as `IcShield` + this label, colored by band
  (`--green-bright` ≥ 70 / `--amber` ≥ 40 / `--red` else / `--t3` when null). Same formatting is
  reused by the Best Mint wizard result rows (2026-09-08).
- **`cardLatencyLabel({ latencyMs, lastError })`** → `"<n> ms"` when a sample exists, `"timeout"`
  when the probe timed out with no sample, `"n/a"` otherwise. The card's latency row is **always
  rendered** — never a blank or `"—"`. The uptime chip reads `"<n>% up 24h"`.
- **`cardLightningLabel({ mintMethods, meltMethods })`** (2026-09-08, commit `b796eff`) →
  `'LN' | 'LN in' | 'LN out' | null`. Lightning = a method entry whose `method` is `bolt11` or
  `bolt12` (case-insensitive); `onchain`/`venmo`/`paypal`/etc. ignored. Both sides → `'LN'`,
  mint-only → `'LN in'`, melt-only → `'LN out'`, methods `null`/`[]` on both sides → `null`
  (never inferred from `nutCount`/`nutsLimits`). Reads the existing `mintMethods`/`meltMethods`
  fields on `KnownMint` (from `/api/mints/known` — no backend change). Centralizes the
  `.some(e => method === 'bolt11'|'bolt12')` check that was duplicated in `MintDetail.tsx` /
  `Tools.tsx`. Card chip: lucide `<Zap size={10}>` in `currentColor` (no gold emoji) + label,
  class `card-pill card-ln`, **no `title`/hover text**. ~30 mints have `null` methods
  (mostly offline / older Nutshell) → they render no chip.
- **`isNewMint(discoveredAt)` / `NEW_MINT_MAX_DAYS` (30)** — the card/header **"New"** badge.
  Replaced the Fresh/Established/Veteran/OG age badges on the card (see "Card badges" below).
- **`firstSeenLabel(discoveredAt)`** → `"First seen by MintRadar <Mon YYYY>"` (UTC), or `null`.
  Mint Detail header only. The "by MintRadar" wording (added 2026-09-20) disambiguates this from
  the adjacent NIP-87 announcement line (was "Announced on Nostr" until 2026-10-30) — this one is `discovered_at` (when MintRadar's own
  probe/discovery first indexed the mint), the other is the mint's own NIP-87 announcement date,
  and the two can differ substantially.
- **NIP-87 announcement line (2026-10-30; since 2026-11-13 a row "Nostr announcement" of the Overview tab's "Mint info" panel, `.md-info-nip87`, built in `MintDetail.tsx` as `nip87Line` and passed to `OverviewTab`; it was in `.md-announce-row` under the URL, moved out of the header because it is protocol detail and its link was told apart by colour alone, axe `link-in-text-block`; the link is now underlined)** (`data-testid="md-nip87"`): facts from
  `nip87AnnouncementOf()` (`src/utils/nip87Announcement.ts`, byte-identical to `backend/src/shared/nip87Announcement.ts`,
  pinned by `sharedModules.test.ts`) over the stored `nostrAnnouncedAt` / `nostrAnnounceD` and the /v1/info `pubkey`; texts in
  `src/utils/nip87Texts.ts`. Found: "NIP-87 announcement (kind:38172) · event dated 14 Mar 2026" (" · stored when first seen" removed 2026-11-15; the label links
  to the existing njump event URL — since 2026-11-15 an `nevent` with up to 3 `DISCOVERY_RELAYS` hints, the announcing pubkey and kind 38172 (`njumpEventUrl(id, hints)` in `utils/nostrLinks.ts`, so njump finds events that are not on its default relays; review links get `REVIEW_READ_RELAYS` + the review author the same way; tests `nostrLinksHints.test.ts`, `e2e/ux-audit-1115-meta-links-stats.spec.ts`); no "seen on our relays" and no "checked", because a stored announcement is never re-checked or cleared: only 3 of the 21 stored on 2026-10-30 were on the relays discovery queries; `nip87StoredSuffix()`). Not seen: "No NIP-87 announcement seen on our relays" — never "does not exist" or
  "verified". Key sentence (`.md-announce-key`, own line) only when the `d` tag is pubkey-shaped (66 hex, 02/03 prefix)
  and the mint's pubkey is stored: "Announcement key matches / differs from the mint's /v1/info pubkey"; NIP-87 says `d`
  SHOULD be the mint pubkey and anyone can publish an announcement, so a missing or other-shaped `d` shows nothing
  (live 2026-10-30: 17 of 19 stored `d` tags are not pubkey-shaped). **"checked {time}" (2026-10-30, no longer shown since 2026-11-15: the not-found row is only "No NIP-87 announcement seen on our relays"; `nostrCheckedAt` is still stored and sent, the page does not render it):** the time of the last discovery run in which a relay completed the kind:38172 query, stored by `discovery.ts` in `app_state` under `discovery_last_success_at` (ISO 8601 UTC; helpers in `backend/src/appState.ts`). Written only when `discoveryReachedRelays()` holds: the query settled without the overall timeout AND (a relay delivered an event OR fewer relays failed to connect than there are `DISCOVERY_RELAYS`); a run where every relay failed or timed out leaves the earlier value. It is never the event time or the current time of a failed run; a failing write is logged and does not fail the run. `/api/mints/known` carries it as `nostrCheckedAt` on every row (a subquery on the same read, no new call). Shown as " · checked 5 min ago" (relative, exact UTC in `title`, `data-testid="md-nip87-checked"`) only after the not-found text; without the key nothing is shown, no placeholder. Same value in the wallet API `nip87.checkedAt`, present only for `announcement: "not_seen"` (omitted for `seen` and without the key). Nothing new is fetched. Tests: `nip87Texts.test.ts`, `sharedModules.test.ts`,
  `backend/src/__tests__/nip87Announcement.test.ts`, `backend/src/__tests__/discoveryLastSuccess.test.ts`.
- **`resolveMintDetailUrl(slug, known)`** (2026-09-08, commit `bbf3eab`) — canonicalizes the
  `/mint/:url` route param. See "Mint Detail route param canonicalization" below.
- Also here (own sections / mentions elsewhere): `reliabilityDonutArc`, `auditReliabilityColor`,
  `formatAuditErrorRatio`, `formatTimeAgo`, `normalizeMintUrl`,
  `reliabilityScoreColor`/`reliabilityScoreInfo`/`reliabilityColor`, `uptimeColor`/`latencyColor`,
  `MIN_MEANINGFUL_REVIEWS`.

#### MintCard.tsx — history (was dead code, now the real shared component)
Historical, no longer describes the current code: moved to `docs/claude/archive/card-and-mint-detail-ui.md`.

#### Cards are real links (2026-10-05)

`MintCard` (Dashboard + Watchlist grids) and the Learn module cards (`Learn.tsx`) are no longer a `div` with an `onClick`. Each has a real react-router `<Link>` around the name/title (the link text is the accessible name, so it contains the mint name) and a stretched-link overlay: `.card-link::after` (Dashboard.css) / `.learn-card-link::after` (Learn.css) is `position: absolute; inset: -1px` over the card (the card is `position: relative`). Middle/ctrl/cmd-click, "copy link address" and crawlers without JS work; same target (`/mint/<encodeURIComponent(url)>`, `/learn/<slug>`), no state, scroll reset still done by `AppShell`. Rules: **no interactive element inside the `<a>`**; the star, Compare, the InfoTooltip, the Notify strip and the chips with a `title` (Test mint / Same op) plus `.card-name` (its `title` shows the full name) are `position: relative; z-index: 1` so they stay above the overlay (`.mint-card …` list in Dashboard.css) — a click on a chip or the name's own box does not navigate by itself except the name (it is inside the `<a>`). The global `a:hover` underline is cancelled for these links. Focus: the link is the first tab stop, the ring (2px `--accent`, offset 2px) is drawn on `::after`, i.e. around the whole card. The hover-prefetch `onPointerEnter/Leave` stays on the card `div`. Dashboard **list view**: the name is a real link (`.mint-list-link`); the `<tr>` click handler stays for mouse convenience but ignores clicks that started inside an `<a>` (otherwise a plain link click would navigate twice, and ctrl-click would also navigate the current tab). Stats rows, the Best Mint wizard rows, Watchlist recommendation rows are still `onClick` rows (not part of this change).

#### Star + Compare accessible names (2026-10-02)

The header star (`.card-star` in `MintCard.tsx`, `.md-watch-star-hero` in `MintDetail.tsx`) and the card's Compare icon button carry the mint's displayed name (`displayName()`, so duplicate-name suffixes apply): star `Add <name> to watchlist` / `Remove <name> from watchlist` (Remove only when logged in AND watched; logged-out stars read "Add …"), `title` identical to the `aria-label`, `aria-pressed` = watched; Compare `Compare <name>` for both `aria-label` and `title`. The logged-out star's old `title` hint ("Login with Nostr to add to watchlist") is gone — the click still opens the login modal. Look and hit areas unchanged. Old names were `Watch` / `Unwatch` / `Compare`; e2e tests find the star with `getByRole('button', { name: /^Add .+ to watchlist$/ })`. Test: `e2e/watch-compare-accessible-names.spec.ts` (Dashboard, Watchlist, Mint Detail).

#### Card badges — reduced set + header slot (2026-09-08, commits `c02bdac` / `c9fdaf7`)

The `.card-pills` row (lower body of `MintCard.tsx`) no longer carries age or identity badges:

- **Established / Veteran / OG are gone entirely.** The only age signal on a card is now the
  **"New"** badge (`isNewMint()`, `discovered_at` < `NEW_MINT_MAX_DAYS` = 30). `mintAgeBadge()`
  still exists and is still used by `ComparisonModal.tsx`, `Stats.tsx` (its own local copy) and
  the Dashboard **list-view "Age" column** — just not the card or any filter.
- **"New" and "Test mint" both live in the card header slot** (top-right of `.card-name-row`,
  next to the online status dot) via a `.card-hdr-badges` wrapper — classes `.card-hdr-new`,
  `.card-hdr-test-mint`, `.card-hdr-badge`. When a mint is both fresh and a known test mint the
  two render side by side. Neither is in `.card-pills` anymore. (`isTestMint()` detection and
  the Stats "Most Reliable" / Best Mint wizard exclusions are unchanged.)
- **Reliability pill moved out of `.card-pills` (2026-09-10, commit `ed672d7`, "right-hand Reliability
  block").** It's now its own `.card-reliability` column at the right edge of `.card-lower` (stacked
  with the Community Rating `★` below it), not a pill in the row above — `.card-pills` is
  unaffected shape-wise, just missing this entry now. `.card-reliability` still uses `IcShield` +
  the same score/color logic (`--green-bright` ≥70 / `--amber` ≥40 / `--red` else / `IcShield` +
  `"Reliability n/a"` when null); `2054bd8` (same day) fixed the bottom row so the action buttons
  (`Compare`, notify toggles) can no longer overlap this column on narrow cards.
- **Version and NUT-count pills removed from the card entirely** (same `ed672d7` pass) —
  neither `mint.version` nor `mint.nutCount` render on `MintCard.tsx` anymore, on any card view.
  NUT count is still visible in the Dashboard's compact **list view** table (a `"NUTs"` column,
  desktop-only via `col-hide-mobile`) and on **Mint Detail** (NUT compatibility grid, Reliability Score
  breakdown). Version is visible only on **Mint Detail** now (header, version history table, Reliability
  Score breakdown's Version Freshness row) — there is no card or list-view column for it.
  **Version stat badge and breakdown row (2026-10-09):** the red `Outdated` badge next to the version, the Version row's points and tooltip and Compare's `Outdated` badge all come from the one shared rule (`shared/versionRule.ts`): outdated = two or more minor versions behind the newest stable release of the mint's own software; 0–1 behind scores the full 15 points. "Latest" is the mint's `softwareLatest` from `/api/mints/known` (the value the stored score used), so the breakdown row equals the version points inside the score. Compare no longer takes "latest" from the compared mints. See docs/claude/scoring-and-probing.md.
- **Community Rating ★ badge** stays, but its `.card-rating-info` **(i) caveat tooltip was
  removed** 2026-09-08 (the caveat now lives only in the Reviews-tab `.reviews-disclaimer`).
  The `reviewSurge` **⚠** flag (`.card-review-surge-flag`) is unchanged. **"No reviews yet"
  empty state (2026-09-19)** — a mint with `reviewCount === 0` (or a `null` average) used to
  render nothing where the ★ rating pill would go; `MintCard.tsx` now renders a
  `.card-reliability-no-reviews` span ("No reviews yet", 11px `--t3`) in that slot instead, so the
  gap is never silent. e2e: `e2e/mint-card-community-rating.spec.ts`.
- **LN chip** (`.card-ln`) — optional, right after the unit chip. See `cardLightningLabel()` above.
- Mint Detail header equivalent: an inline **Online/Offline** pill next to the name, **First
  seen `<Mon YYYY>`** moved onto the URL row (was colliding with the status pill), and a **`Tor`**
  label (`.md-url-tor`) prefixing any `.onion` URL.
- **"Same operator" badge (2026-09-20)** — a 5th `.card-hdr-badges` entry (`.card-hdr-same-operator`,
  copper `--copper`/`--copper-soft` tonal pair, matching the header slot's badge recipe). Flags
  cards whose `/v1/info` `pubkey` matches another tracked mint's — a copper-toned badge to stay
  visually distinct from the amber Test-mint / gold New badges. `groupMintsByPubkey()` /
  `sameOperatorUrls()` (`src/utils/mintFormatting.ts`) group **every known mint** (not just the
  currently filtered/visible set) by non-null `pubkey`; Dashboard and Watchlist each compute this
  once from their own `useKnownMints()` result and pass the sibling URLs into `MintCard` as
  `sameOperatorUrls`. No backend change — `pubkey` was already on `KnownMint`/`/api/mints/known`
  (see `mintPubkey.ts`, previously used only for the submit-time `aliasOf` hint — see "Discovery
  pipeline" above for that mechanism). Cards are never merged or hidden, only labeled; the badge's
  `title` tooltip lists the sibling hostnames and says "Not merged — tracked as separate mints,"
  mirroring the submit-flow's existing "Same mint pubkey as… not merged" copy.

#### Mint Detail route param canonicalization (2026-09-08, commit `bbf3eab`)

`resolveMintDetailUrl(slug, known)` in `mintFormatting.ts`, called by the `MintDetail` default
export **before** rendering `MintDetailContent`. Fixes the "ghost mint" bug where
`/mint/21mint.me` (a bare host pasted by a user) never matched the tracked row
`https://21mint.me` and fell through to a hollow live-probe stub (0 NUTs, ~3% Reliability,
"Discovered NIP-87", offline) — making 21Mint look dead.

- **exact tracked match** → render as-is (`{kind:'ok'}`).
- else canonicalize a bare host → `https://{host}` (path kept, **no invented trailing slash**)
  and resolve **by hostname**. `pickDashboardRow()` picks among same-host rows: a **probed** row
  (`online != null`) always beats a never-probed NIP-87-only stub, then bare-root `https://host`,
  then higher `reliabilityScore`, then shorter URL → `<Navigate replace>` to the canonical encoded URL.
- **nothing tracked on that host** → a short **`<MintNotTracked>`** state (`.md-not-tracked`,
  "Not a tracked mint" + a "Did you mean `<host>`?" link via `closestKnownHostUrl`) — never a
  fabricated full detail.
- Distinct hosts stay distinct (`bitcoin.aleafnd.org` ≠ `btc.aleafnd.org`). `MintDetailContent`
  now only ever receives a URL that is in `known`, so `knownMint` is always non-null there.
- The in-code "Show my latency" SSRF guard stays as defense-in-depth, but an attacker route
  param now hits the not-tracked state first (no probe-driven detail, no latency button).

#### Reliability Score breakdown always visible on Overview (2026-09-20)

> **UI review (2026-11-10), card and Mint Detail:**
> - **Card latency:** no "· Nuremberg" suffix any more (it read as the mint's location and was repeated on every card). The probe location is said once above the cards: `cardsLatencyNote()` (`constants/probeLocation.ts`) in the Dashboard status strip ("last checked … · latency from Nuremberg") and in the Watchlist summary line. `cardLatencyLocationSuffix` and `.latency-source` are gone.
> - **Latency colour, one rule for card and list** (`latencyColor`, `mintFormatting.ts`): plain text under `LATENCY_SLOW_MS` (2000), warning tone under `LATENCY_VERY_SLOW_MS` (5000), error tone above. No green and no warning at the network's typical half second. The card lifts the error tone like the uptime chip does.
> - **Mint Detail tabs are a real tab list:** `.md-tabs` has `role="tablist"`, each button `role="tab"` with `aria-selected`, `aria-controls="md-tabpanel"` and a roving `tabIndex`; Left / Right / Home / End move and activate; `.md-left` is the `role="tabpanel"` labelled by the active tab. Tests select a tab with `getByRole('tab', …)` or `.md-tab`, never `getByRole('button', …)`. The Audit tab has a second tab list of its own (From / To), so scope role queries to `.md-tabs`.
> - **Reviews:** a reviewer without a profile name has ONE line (the short npub as the name); the `.review-author-npub` line under the name is rendered only when there is a profile name, so the same text is not shown twice. The "Open this review on Nostr" link has an `aria-label`.
> - **History chart:** the latency axis starts at 0 (`latencyScale`, `utils/chartScale.ts`); it used to follow the data, which drew a 30 ms change as a cliff. The line animation is 350 ms (the default 1.5 s left the chart empty after every switch).
> - **Learn and Wallets grids:** `minmax(340px, 1fr)`, three columns on a wide screen instead of four (9 wallets were 4 + 4 + 1, 5 modules 4 + 1); the Wallets self-host grid uses the same track width.
> - **Filters:** the slider label reads "Reliability: any" at 0. "Show N of M" stays: the panel is a draft that this button applies.
> - **Left as they are:** the card's score bar (decorative, `aria-hidden`, the number above it is its label) and wallet logos (generic platform icons; real logos would be third-party assets to host and license).
> - **Audit strip note:** when the strip holds a red mark a visible line follows it (`SWAP_STRIP_FAILED_NOTE`, `data-testid="audit-swap-bar-note"`): a red mark is any failed swap, the score counts only attributed ones. cashu.info gives the attribution as a 7-day total, not per swap, so the marks cannot be coloured by cause.

> **Methodology 7 (2026-11-10):** the 30-day uptime is shown on the card (chip only below 95 %), in the Mint Detail header, in the breakdown's Uptime row (its value and its ⓘ), in Compare (row `uptime-30d`) and in the History tab's Outages panel; the Stats "Most Reliable" lists and the wizard require 95 % uptime in 30 days. Details in `scoring-and-probing.md` ("Where the 30-day figure is shown", "Recommendation gate: 95 % uptime in 30 days").


The desktop `.md-reliability-panel` sidebar (Overview tab, ≥901px) now renders all 5 Reliability Score
components (Uptime 40% · Audit reliability 25% · NUT Support 15% · Version 15% · Contact 5%)
and the "Score = Uptime×40% + …" explanatory line directly under the donut/badge — no click on
a "Details ›" link or the donut itself needed anymore (both removed from the desktop panel).
`ReliabilityBreakdownRow` (`MintDetail.tsx`, a top-level component alongside `AuditSourceInfoIcon`)
renders one row (label + ⓘ tooltip + measured value + score bar); it renders its own `InfoTooltip`
(2026-10-14; it was a `useTapTooltip` hook before), so the same
row data (`reliabilityBreakdownRows`) can be rendered in two places at once (the always-visible panel
list AND the "Reliability Score Breakdown" modal) without two DOM nodes fighting over one shared ref.
The Uptime/NUTs/Latency 3-line mini-summary that used to sit in this panel (`.reliability-info`,
CSS now removed as dead) is gone — those numbers were already duplicated in their own stat
tiles higher on Overview (`.md-sc` Latency/Uptime 24h/NUTs tiles), so nothing was lost.

**Reliability Score in the figure strip above 640px (2026-11-14):** `.md-sc.md-sc-score` (`data-testid="md-summary-score"`) is the FIRST tile of `.md-summary`: the score (`scoreText`, the same `scoreA11y` placeholder rules), "Reliability Score", then two sub rows that each take a full row (`flex: 0 0 100%`, nowrap): the badge label ("Not available yet" while pending) and "Details ›" (accent). Two fixed rows keep the tile height when the score replaces the placeholder (one shared row wrapped only for the longer placeholder text and moved the strip, CLS 0.037 at 1440px); a click / Enter / Space opens the breakdown dialog. Hidden at ≤640px, where the phone keeps its compact donut tile `.md-sc-reliability` at the end of the strip. The strip is 6 columns at ≥1200px, 3 × 2 at 769–1199px (six figures in one row broke "Nutshell/0.16.0" inside the word), 2 columns below. The Reliability panel in `.md-right` (gauge + breakdown) is unchanged. Spec: `e2e/mint-detail-summary-score.spec.ts`.

**Community rating tile never splits its number (2026-11-18):** `.md-sc-value` has `overflow-wrap: anywhere`, which broke "4.7" into "4." / "7" (stars on two rows) in the narrow desktop cell. The number is `.md-sc-rating-num`; it and `.md-sc-stars` are `white-space: nowrap`, the row wraps (`flex-wrap: wrap`) so the stars move below the number instead of breaking, and above 768px the stars are `0.6em` of the 26px figure so they fit beside it. Checked in the width loop of `e2e/mint-detail-summary-score.spec.ts` (number on one line, stars beside it, 1440–769px).

**The modal itself still exists** — it's the only way to see the breakdown on **mobile** (<901px,
where `.md-reliability-panel` stays `display: none` and the page shows a compact `.md-sc.md-sc-reliability`
tile instead, which still opens the modal via tap, unchanged). Desktop no longer has any UI
that opens the modal, but nothing prevents it from existing/rendering if `showReliabilityBreakdown`
is ever set true from elsewhere.

**Superseded same day (commit `73e6c3e`) — the "Score = Uptime×40% + …" line is no longer always
visible as text.** It moved into an (i) tooltip beside the panel title, and the gauge/badge
layout changed too — see "Mint Detail sidebar rework" below for the full follow-up session.

#### Keysets v3 chip (2026-12-07)

A keyset whose id is a keysets v3 id (`02` + 64 lowercase hex, NUT-02 after cashubtc/nuts#443, BLS12-381 keys) gets a small mono **"v3"** chip after its unit (`.md-ks-v3`, `data-testid="keyset-v3-chip"`, tooltip `KEYSET_V3_TEXT`). Read from the id client-side (`src/utils/keysetVersion.ts` `isV3KeysetId`), display only, no API field needed; classic ids (v1/v2/legacy) show nothing, so the panel of every current mint is unchanged. Tests: `e2e/keysets-v3-ui.spec.ts`, `src/__tests__/keysetVersion.test.ts`.

#### Mint Detail Keysets panel (2026-09-09/10, commits `313061c`/`5e64dc7`)

New panel showing the mint's keysets from the existing probe data (`data.keysets` — `id` / `unit`
/ `active`, already fetched by the live `/v1/info`+keysets probe used elsewhere on Mint Detail, no
new API call). Each row: keyset id (with a copy-id control) + unit + an Active/Inactive badge;
empty state when no keysets are known. **Rendered once, shown per breakpoint** (`5e64dc7`, same
data — a layout-only follow-up the next day): **desktop (≥901px)** it sits in the Overview sidebar,
directly under "Units & Methods" (same card chrome), and is hidden on the NUTs tab; **mobile
(<901px)** it stays on the **NUTs tab**, under NUT Limits, and is hidden on Overview. The panel
heading has a visible one-line hint (`.md-panel-hint`, `KEYSETS_HINT`; it was a tooltip until 2026-10-14). Tests:
`e2e/mint-detail-keysets.spec.ts` (desktop/Overview and mobile/NUTs-tab describe blocks).

**Superseded 2026-09-20 (commit `c68d98d`) — desktop placement is now "always visible", not
"Overview tab only".** See "Mint Detail sidebar rework" below: the `activeTab === 'overview'`
gate around the desktop copy was a bug (it made Keysets vanish from the sidebar on every other
tab even though the sidebar itself — Reliability Score, Units & Methods — persists across all tabs).
It's also no longer "directly under Units & Methods" but side by side with it
(`.md-um-keysets-row`). The `e2e/mint-detail-keysets.spec.ts` "renders on Overview and NOT on
the NUTs tab" test still has one pre-existing unrelated failure (a stale `"100 ppk"` fee-display
assertion, not caused by this rework — see that section).

**Order (Task Y F, 2026-10-21):** `keysetsPanel` lists ACTIVE keysets first and inactive ones below; inside each group the mint's own order is kept. Display only: the wallet API and the stored `last_keysets` are untouched, and the Fees and limits examples read the unsorted list. Both copies (Overview sidebar, NUTs tab) come from the one `keysetsPanel`. Test: `mint-detail-keysets.spec.ts` ("Keysets order", inactive ids sorting before the active one); mutation: remove the sort -> it fails.

**Fee chip (Task B2, 2026-10-22):** the "150 ppk" / "free" chip of a keyset row is an `InfoTooltip` in chip mode with `KEYSET_FEE_TEXT` (`tooltipTexts.ts`: "Input fee in parts per thousand of the smallest unit, charged per coin spent from this keyset (150 ppk = 0.15 of a unit per coin)."; the panel says "coins", not "proofs"). Its 11 px text made the trigger 23.5 px high at desktop size (the contract wants 24), so `.info-tooltip.md-keyset-fee-tip` (`MintDetail.css`) pads it 4 px above and below instead of the chip default 3.5 px (24.5 px; the displayed chip and the row do not move; on phones the 12 px text was already tall enough). Covered by the tooltip-contract state `mint-fee-nuts` (`e2e/fixtures/tooltipStates.ts`: a probe with a 150 ppk active and a 0 ppk inactive keyset, which also covers the Fees and limits fee-row ⓘ); mutation: remove the CSS rule -> the contract fails at 1024 / 1440 px.

**Inactive keysets folded (Task Z2, 2026-10-21):** the Keysets card shows only the ACTIVE keysets by default and a text button `.md-keysets-toggle` ("Show N inactive keysets", "Show 1 inactive keyset", "Show fewer"; `aria-expanded`, 13 px, 44 px tall on coarse pointers and up to 700 px) expands the rest inline. A mint with no active keyset, with one keyset or with no inactive keyset shows everything and has no button. The state is local (`keysetsExpandedFor`, keyed by the mint url, never persisted) and shared by the two copies (Overview sidebar, NUTs tab); the first render is the folded one. Display only: no API or data change. Measured at 1440x900 (mock mint, 4 keysets, 1 active): right column 1228 -> 1019 px; with one keyset nothing changes (988 px). The empty area under a short left tab stays well above 400 px (Audit, 8333.space view: 827 -> 618 px), because the Reliability Score card (602 px) and Units and methods (162 px) alone are 988 px tall; the owner accepted that and asked for no further layout change. Tests: `mint-detail-keysets.spec.ts` ("Keysets fold"; the older tests in the file open the fold first); mutation: render all keysets by default -> 5 tests fail.

**Final expiry (2026-10-26):** when a keyset states `final_expiry` (live probe: the mint's raw `/v1/keysets` in UNIX seconds; offline: the stored `lastKeysets[].finalExpiry` ISO), its row's dates line gets "Expires 12 Mar 2027" (`.md-keyset-expiry`, `data-testid="keyset-expiry"`, title = local time (your time) · UTC). Under 30 days or already past ("Expired 23 Oct 2026") it gets `.md-keyset-expiry--soon` (`--amber`, 600; 6.9:1 on the panel). Parsing and the threshold live in `utils/keysetExpiry.ts` (0, negative, fractional, non-numeric or after year 3000 = no expiry, the same bound as the backend's `MAX_STORED_EXPIRY_S`). With no expiry nothing renders: zero DOM and pixel change for such mints. Display only, no API change; Compare is untouched (it shows no keyset list). Tests: `src/__tests__/keysetExpiry.test.ts`, `mint-detail-keysets.spec.ts` ("Keyset final expiry"), `mint-detail-w5b.spec.ts` (stored ISO). Mutation: drop the amber colour -> the keysets spec fails.

#### Mint Detail sidebar rework + Watchlist button row (2026-09-20, commits `d802279`→`24187c5`)

Same-day follow-up session to the "Reliability Score breakdown always visible on Overview" change
above — that change made the `.md-right` sidebar taller than the `.md-left` column and kicked
off several rounds of user-reported layout fixes, in landing order:

- **`.md-body` column ratio, tried three times.** Started as a fixed `1fr 250px` (too narrow once
  all 5 breakdown rows were always-visible → right column taller than left, `d802279`). Widened
  to a 60/40 `fr` split (`minmax(0,3fr) minmax(260px,2fr)`) — but `fr` tracks scale with the full
  body width, so on a 1920px monitor the sidebar ballooned to ~650px for content that never
  needed it ("Trust score je za mňa zbytočne široký", `c68d98d`). Final value is a **bounded,
  non-scaling range**: `grid-template-columns: minmax(0, 1fr) minmax(280px, 380px)` — the right
  column stays 280–380px regardless of viewport width, only shrinking below 380px on a narrower
  desktop. This is the value still live today.
- **Keysets was gated to the Overview tab only** (`activeTab === 'overview'` around
  `.md-keysets-at-overview`) even though the rest of the sidebar (Reliability Score, Units & Methods)
  renders on every tab — switching to Audit made Keysets disappear entirely. Fixed by dropping
  the gate (`c68d98d`); see the superseded note on the Keysets section above.
- **Units & Methods + Keysets sit side by side** (`.md-um-keysets-row`, flex row ≥901px, stacked
  below that) instead of stacked full-width — split asymmetrically **38/62 → 46/54** in
  `.md-um-panel-methods`/`.md-um-panel-keysets` (38% was too narrow once 2-per-line chips
  landed, see below; 46/54 is the current value, `c68d98d`→`79c64fe`).
- **Units & Methods method-row layout flipped from label-beside-chips to label-above-chips**
  (`.method-row` `flex-direction: column`) — beside them, a fixed-width label ate room from an
  already-narrow sidebar column and a mint advertising several methods per direction
  (bolt11/bolt12/onchain/venmo) could fit only one chip per line, growing very tall (`c68d98d`).
- **Chips render 2-per-line once there's more than one method** — `chipsClassName()` in
  `MintDetail.tsx` adds `.method-chips-grid` (a `1fr 1fr` CSS grid, denser font/padding than a
  lone chip) only when a direction has >1 method; a single method (just `bolt11`) is untouched,
  no grid applied (`79c64fe`).
- **Mint & Melt collapse into one row when their method sets are identical** — common (e.g.
  bolt11+bolt12+onchain+venmo on both mint and melt) and, shown as two separate rows, just
  repeated the same chip list twice. `methodsUnified` in the units-map body compares
  `mintChips`/`meltChips` method-name sets (order-independent, via a sorted `join('|')` key);
  when neither NUT-04 nor NUT-05 is disabled and the sets match, renders a single **"Mint &
  Melt"** row instead of separate Mint/Melt rows (`67ac2b9`).
- **All method chips are the same neutral color** (`.method-chip`, no green/copper variant) —
  `.method-chip.mint`/`.method-chip.melt` were removed entirely; the earlier mint=green/melt=copper
  coloring was inconsistent with the "Mint & Melt" unified row's neutral chips, and the user
  flagged the mismatch comparing two real mints side by side. The amber "Disabled" badge is
  unchanged (`1e7c329`).
- **Disabled state (`NUT-04`/`NUT-05` `disabled: true`) is a per-direction flag, not per-chip** —
  it used to render as a *second* `.method-chip-off` badge appended after the (already
  struck-through) method chips, which wrapped onto its own line on the narrower sidebar column
  and made a single disabled method take 2–3 lines (worse with both directions disabled — the
  reported "Cashu test mint" case). The badge (renamed `.method-off-badge`, font-size 10 vs. the
  old chip's 12, `padding: 1px 6px` vs. `3px 7px`) now sits once next to the `MINT`/`MELT` label
  itself (`.method-label` became `display: inline-flex`); the chip list below only ever holds the
  real, struck-through method chips (`5f47de3`).
- **Reliability Score panel: formula moved into a tooltip, gauge enlarged, badge repositioned.** The
  "Score = Uptime×40% + …" line used to always render as a text block under the breakdown rows —
  moved into an (i) tooltip beside the "Reliability Score" panel title instead, reclaiming that
  vertical space. Reused `AuditSourceInfoIcon` (previously hardcoded to the audit.8333.space
  blurb) generalized with an optional `text` prop. **Gotcha found and fixed same commit:** the
  icon was first nested *inside* `.md-panel-title`, so the tooltip text inherited that element's
  `text-transform: uppercase` / `letter-spacing: 0.1em` / `font-family: var(--font-mono)` —
  `.audit-tooltip` (gone since 2026-10-14: every tooltip is an `InfoTooltip` in a portal, see `mobile-and-tooltips.md`) only reset `font-family`, not the other two, so the tooltip visibly looked
  like a different font from every other tooltip in the app. Fixed by making the icon a sibling
  of the title `<span>`, matching the layout the Audit tab heading's own `AuditSourceInfoIcon`
  already uses (`73e6c3e` landed it broken, `1e7c329` fixed the nesting same day after the user
  flagged it). Gauge `.gauge-wrap`/svg: `72px → 96px` (viewBox/geometry unchanged — `reliabilityDonutArc()`'s
  `r=27` math is untouched, this is a pure CSS container-size scale-up). `.reliability-wrap` flipped
  from `flex-direction: column` (badge stacked below the gauge) to `row` (badge beside the gauge,
  vertically centered) (`73e6c3e`).
- **Audit tab "Recent success rate" cell overflow.** `.audit-summary-value` forced
  `white-space: nowrap` on its combined `"N / 100 · N% ok"` text, which overflowed the fixed
  5-column strip cell at normal desktop widths (reported as literally spilling outside the
  bordered box). Allowed this one cell to `flexWrap: wrap` so it drops to a second line instead
  of overflowing (`c68d98d`).
- **NUT Limits panel — one payment method per line.** `renderLimits()` used to join each
  method's min–max range with a comma into one wrapping inline block
  (`"1 - 1,000,000 sat (bolt11), 10,000 - 5,000,000 sat (onchain)"`), which wrapped mid-range on
  narrower cards. Each method group now renders in its own row (`575bb4e`).
- **(Superseded 2026-10-03 — the Down/Up buttons are gone, see "Watchlist notification toggles" in stats-dashboard-watchlist-ui.md.)** **Watchlist card: Compare/Down/Up now fit on one line.** `.card-actions` (shared with
  Dashboard's Compare-only case) is `flex-flow: row wrap` inside `.card-bottom-main`, which on a
  Watchlist card is only ~187px wide (the Reliability column takes the rest) — the 3 buttons' combined
  width ran ~18px over that, wrapping Up onto its own second row on every card. Trimmed
  `.card-compare-btn` (padding `5px 10px → 4px 6px`, font `11px → 10.5px`) and
  `.notify-toggle-btn` (padding `3px 7px → 3px 6px`, font `10px → 9.5px`, icon gap `4px → 3px`),
  and `.card-actions` gap `6px → 4px` — cosmetic sizing only, verified against the existing
  `e2e/watchlist-card-action-row.spec.ts` consistency sweep (700–1390px) which still passes
  (`24187c5`).

All of the above is desktop-sidebar-scoped (≥901px); mobile keeps its own separate compact tile
(Reliability Score) and NUTs-tab placement (Keysets, NUT Limits) untouched. Verified each step with a
throwaway Playwright screenshot spec (mocked `/api/mints/known` + `/api/mint/probe`, deleted
after use — see the session transcript, not committed) rather than eyeballing production; typecheck/
build/lint clean throughout (the same 3 pre-existing `MintDetail.tsx` lint errors —
`formatKeysetFee` unused import, a conditional `useEffect`, a `setState`-in-effect — were present
before this session and are unrelated to it, confirmed via `git stash` diffing).

#### Mint Detail Version History — real 3-column table (2026-09-10, commit `9fa6cdd`)

The Version History panel on Mint Detail (distinct from `ComparisonModal`'s own version-history
rows, documented separately under "Compare feature" above) went from loose Date/From/To grid rows
to an actual `<table className="md-vh-table" style="table-layout: fixed">` with **DATE | FROM |
TO** columns. Dates render as `"7 Sep 2026"` (no dotted numeric form); FROM/TO cells are
`font-mono`, single-line, ellipsis on overflow. A first-seen row with no prior version shows `"—"`
in FROM, with TO still column-aligned to every other row. Version-event storage/detection and the
`.md-panel` chrome are unchanged — this was a rendering-layer change only.

#### Mint Detail hover-prefetch (2026-08-30)

`useMintHoverPrefetch()` (`src/hooks/useMintHoverPrefetch.ts`) → `prefetchMintDetail()` (`src/core/mint/prefetch.ts`). `MintCard` and Dashboard's compact list row wire `onPointerEnter`/`onPointerLeave` to it. After a **150ms hover-intent delay** (so a fast grid sweep doesn't fire anything) it `queryClient.prefetchQuery`s the exact queryKeys Mint Detail's own `useQuery` calls use — `['mint','probe',url]` (via the shared `mintProbeQueryOptions` exported from `useMintProbe.ts`), `['mint','chart-history',url,'7d']`, `['mint','history-api',url,'24h']`, `['mint','version-history',url]`, `['mint','nostr-reviews',url]`. Navigation then reuses the primed cache with **zero refetch** (verified). Prefetches that lead to a click are net-neutral on request count; only hover-without-click adds load, which the intent delay minimises. Keys MUST stay in sync with MintDetail.tsx or the prefetch silently primes a dead slot.


#### Mint Detail — "Get in Touch" block, unverified NIP-05 line (2026-10-01)
The block (`MintDetail.tsx`, `.md-panel` + `.md-contact-grid` / `.md-contact-card`, CSS in `MintDetail.css`) shows when `email || twitter || nostr || operatorNip05` (visibility rule unchanged). **The "Get in Touch" heading + card grid render only when `email || twitter || nostr` exists (2026-10-02)**; with only a NIP-05 value the `.md-panel` holds just the muted line — no heading, no empty grid — and `.md-panel > .md-nip05-line:first-child { margin-top: 0 }` makes it start at the panel padding (the same top spacing the heading has); with at least one card the block is unchanged; with nothing it isn't rendered. Cards: Email, Twitter, Nostr (copy buttons; Nostr value links to njump). The old **"NIP-05 (unverified)" card was removed**: `operatorNip05` (`useMintOperatorNip05` — the `nip05` field of the **announcing account's kind:0 profile**, never verified against a `nostr.json`, no extra requests) is now a plain muted line **below the grid**, `.md-nip05-line`: ⓘ + "Profile NIP-05 · not verified:" + the value (mono, `--text2`, `word-break: break-all`), 11.5px/400. Not a card, not a link, no copy button, no hover state, rendered as React text. Only the ⓘ is interactive: the shared `InfoTooltip` with `label` (focusable, `aria-label` = the tooltip text "Taken from the Nostr profile of the account that announced this mint. MintRadar has not checked it."), the new opt-in prop **`openOnFocus`** (keyboard `:focus-visible` opens, blur closes; Escape handling is in `useTapTooltip`, see mobile-and-tooltips.md; default off so every other `InfoTooltip` is unchanged; `useTapTooltip` now also returns `setOpen`), a 44px invisible `::before` hit area under `(pointer: coarse), (max-width: 700px)`, and the popup anchored to the icon's left edge (`left: 0`) so it can't clip on phones. Tests: `e2e/mint-detail-nip05-line.spec.ts` (uses the now-exported `probePayload` fixture + a signed kind:0 served by a `routeWebSocket` stub).

### Canonical unit order + card metrics alignment (2026-10-02)
- **Unit order:** every place that renders a mint's unit list (MintCard unit chip, Mint Detail "Units & Methods") goes through `sortUnits()` (`src/utils/sortUnits.ts`): sat, usd, eur, then others alphabetically (msat/unknown after eur); case-insensitive de-dupe, null-safe, pure. **Display only** — unit filter (`unitFilter.ts`), `?unit=`, search, sort and stored/API data keep the raw order. Compare modal has no unit list (only the main-unit fee suffix). Not changed on purpose: Filters panel (SAT, USD, EUR). The Best Mint wizard's currency control now uses the same `sortUnits()` order (SAT, USD, EUR, then MSAT — changed 2026-10-02; the old `UNIT_ORDER` constant was removed).
- **Metrics alignment rule:** the RELIABILITY label / score / rating block is bottom-pinned in `.card-lower`. `.card-reliability-toprow` grows with a Test mint / Same op badge (18.6px vs 13.5px label), so the label is `align-self: flex-end` — never centre it in that row, or it rides ~2.6px higher on badge cards. Guarded by `e2e/mint-card-units-and-metrics.spec.ts`.
- **Card height rule (2026-10-02):** a Test mint / Same op badge (`.card-reliability-badge`, 18.6px incl. padding+border) is taller than the 13.5px label row, and used to make Test mint cards ~5px taller (168.03 vs 162.89 at ≤600px; 169.03 vs 163.89 above) — via grid row-stretch whole rows grew. `.card-reliability-badges` now has `height: 0` + `align-content: center`, so the row keeps the label's height and the badge overflows evenly into the padding above / gap below (no overlap with pills or score). Don't give that container a real height. Guarded by the "every card variant has the normal card height" cases (7 widths) in `e2e/mint-card-units-and-metrics.spec.ts`.

### CSS leaking between lazy pages — `.status-dot` and the `rv-*` modal (2026-10-03)

`MintDetail.css` is a lazy chunk whose CSS stays in the document after a visit, so any bare class it shares with another page restyles that page. Found: `.status-dot` (7px in Mint Detail, 9px on Dashboard cards) made every Dashboard dot 7px after a Mint Detail visit — now `.mint-detail .status-dot`. The `rv-*` modal rules exist twice (`MintDetail.css` for Mint Detail's own modals, `components/mint/WatchLoginModal.css` for the card's watch prompt, since Mint Detail does not import the latter): 12 rules identical, and `WatchLoginModal.css` now also carries the `:disabled` and ≤480px rules, so the watch modal looks the same whether or not Mint Detail was loaded. Do not remove the `MintDetail.css` copies unless it imports `WatchLoginModal.css`. `.audit-tooltip` was the same kind of leak and is now fixed (2026-10-03): the Mint Detail copy (`left:50%`, `translateX(-50%)`, `width:180px`) shifted every Stats tooltip left by half its width after a Mint Detail visit, and Stats's `font-weight/text-transform/letter-spacing` resets made Mint Detail's tooltips differ depending on whether Stats had loaded. Mint Detail's rule is now `.mint-detail .audit-tooltip` (all its uses, including the Reliability breakdown modal, are inside that root) and carries the same three resets, so tooltips are normal text (not inherited uppercase) in every navigation order. Known, not fixed: the first Audit-tab tooltip is clipped ~21px at the left edge at 390px.

### Mint Detail first-load weight and render churn (2026-10-03)

- **Lazy parts:** `ComparisonModal` is `React.lazy` in `MintDetail.tsx` too (Dashboard and Watchlist already did it), and the History chart lives in `MintDetailHistoryChart.tsx`, lazy-loaded when the History tab first renders, behind a `<Suspense>` placeholder of the same 140px height. recharts (~347 kB raw / 97 kB gzip) and the Compare chunk are no longer part of a first Mint Detail visit: ~479 kB raw / 132 kB gzip → ~100 / 27 kB. Do not import recharts (or anything from `MintDetailHistoryChart`) statically in `MintDetail.tsx`.
- **No re-animation on the 30 s `useNow` tick:** the History chart is `React.memo` and `histLineData` is keyed on the current hour/day bucket, not on `now`. Before, every tick re-rendered the page, recharts rebuilt its points (inline `margin`/`tick` objects) and replayed the line animation: 187 React commits in 65 s on the History tab, now 2. Keep the chart's props stable (primitives or a memoised array) or the churn comes back.
- The unused `useMintHistory(url)` call (a Dexie live query whose result was never read) was removed from `MintDetailContent`; the hook file stays.

### Audit tab: layout of 2026-11-13 (verdict, bar, directions, days, one list)
**This section is the current layout; where the older section below ("rewritten 2026-10-07") speaks of tiles, the source line, the outcome bar or the two swap tables behind a tablist, it describes what this replaced.** Header, the data request, the failure reason of a row, the link rule and the "No audit data" panel are unchanged.
- **Components** (`src/components/AuditCzCards.tsx`, rendered by `pages/mintDetail/AuditTab.tsx`): `AuditVerdictBlock` (the number of failures cashu.info attributes to the mint, big; "of N swaps failed because of this mint"; one line about the other failures; "Last 28 days: …" when the server sends a long window; "Since 1 Aug 2026: …" when more than that is stored; the pill "Audit part 25 / 25" = the points of the breakdown row, only while the part is scored), `AuditStack` (one bar of the 7 days: succeeded / failed elsewhere / caused by this mint, the legend carries the numbers), `AuditDirections` (Deposits (mint), Withdrawals (melt) as "56 of 62" with a small bar and "N failed", and Average swap time; `data-tile` = `mints` / `melts` / `avg`), `AuditDays` (MintRadar's own count of the stored swaps per UTC day, `daily7d` of the endpoint; nothing renders while no day has a swap), `AuditSwapList` (ONE table: When, Direction, Other mint, Amount, Fee, Duration, Result; a filter of four toggle buttons "All / Deposits / Withdrawals / Failed" with counts, `aria-pressed`; 8 rows until "Show all (N)"; a filter change folds the list again; filter and fold state are local to the component).
- **One window:** every figure and the list show the same 7 days the score's short window reads (the adapter drops stored swaps older than 7 days from `view.swaps`). The long window and "Since" are the two extra lines of the verdict, nothing else.
- **Colour rule:** red (`--red`) is ONLY the failures attributed to this mint (the verdict number when above 0, the `.au-seg-mint` part of the bar). A single failed swap is amber (`.au-res-fail`, `.au-seg-fail`): cashu.info gives the blame as a total, not per swap, so a row cannot say who caused it. "Failed elsewhere" in the bar is a hatched neutral. The grey rows (below minimum, auditor balance, pending) keep `audit-swap-row-neutral` and are not in the "Failed" filter.
- **Adapter** (`src/utils/auditCz.ts`): `AuditCzView` has `verdict` (`auditVerdict`: total, blamed, failedElsewhere, ok; null without usable totals), `directions`, `avgSwapTime`, `daily`, `long`, `since`, `swaps`; `filterAuditSwaps`. `tiles`, `fromRows`, `toRows`, the swap strip helpers and `auditScoredLine` are gone. `formatSwapDuration`: under 1 s "640 ms", under 60 s seconds with one decimal, cut not rounded ("10.9 s"), from 60 s the two biggest units as before.
- **Phones (767 px and below):** the directions stack, the list shows four columns (Direction, Other mint with an ellipsis, Amount, Result) in a fixed layout that fits 320 px, filter buttons are 44 px high. **The same four columns also apply when the table box itself is narrower than 560 px (2026-11-15):** `.audit-swaps-table-wrap` is a size container (`container-type: inline-size`) and an `@container (max-width: 559px)` block repeats the phone column rules, because in the two-column layout (about 780-1060 px viewports) the left column is narrower than the full seven-column table and Fee/Duration/Result sat off-screen behind an unmarked sideways scroll. Tested in `e2e/ux-audit-1115-mint-detail.spec.ts` (800/900/1000 px: no sideways scroll; 1440 px: all seven columns).
- CSS: classes `au-*` at the end of `MintDetail.css`. Tests: `src/__tests__/auditCzView.test.ts`, `e2e/mint-detail-audit-cz.spec.ts`, `e2e/mint-detail-audit-split.spec.ts`, `e2e/mint-detail-audit-header.spec.ts`.

### Audit tab: cashu.info view (rewritten 2026-10-07)
Shown when the mint is covered AND the backend has a stored detail (`covered` and `detail` non-null); otherwise the "No audit data available" panel. **audit.8333.space no longer shown (2026-11-08):** the Audit tab is the cashu.info view only (`AuditTab.tsx`); without stored cashu.info detail it is the "No audit data available" panel with `auditNoDataText()` as its ⓘ. Removed from the frontend: the source switch `.md-audit-seg`, the Mints / Melts / Recent success rate / Avg swap time strip, the "Recent swaps" table of `/api/mints/swaps`, the age line, "Open on audit.8333.space →", `src/utils/auditFreshness.ts`, the 8333 texts in `tooltipTexts.ts` and `isAuditUnknown`/`AUDIT_TAB_MIN_SAMPLES` (both copies of `auditScore.ts`). Why: the service has not answered since 2026-09-27 (`/health` `sources.audit8333.status: "down"`). **Unchanged on purpose (owner's choice, frontend only):** the backend sync job, the DB columns, `/api/mints/known`'s 8333 fields, `/api/mints/swaps`, the Wallet API and `/health` `sources.audit8333`, so API clients see no change.

- **Header:** "AUDIT STATS · via cashu.info" + `AuditSourceInfoIcon` text ("checked N minutes ago" from the stored detail's `fetchedAt`, else the feed's; "not updated recently" after **90 minutes** because the detail job runs every 30), the source switch at the right and the bottom link "Open on cashu.info →".
- **Data:** `useAuditCz()` (`src/hooks/useAuditCz.ts`) makes ONE request to OUR `GET /api/mints/audit-cz?url=…&days=30&limit=500&direction=both`, only while the Audit tab is active (`useAuditCz(url, activeTab === 'audit')`; database-only read, never to cashu.info). A visit that never opens the Audit tab makes 0 requests to it; opening the tab makes exactly one, and returning to the Overview and back reuses the cached query. The Reliability breakdown row does not use it. `detail` = the validated subset stored by the 30-minute cron (docs/API.md; every field optional), `swaps` = our stored swaps of both directions, newest first, `stats7d.collectedSince` = oldest stored swap. The old `detail7d` is gone (backend and frontend).
- **Adapter:** `adaptAuditCz()` (`src/utils/auditCz.ts`, pure) returns `tiles`, `checks`, `swaps` (both directions, for the bar), `fromRows` / `toRows` (split by the `direction` field; a swap with this mint on both sides arrives once, as `from`), `notRecent`, `sourceHref`. The component is `src/components/AuditCzCards.tsx` (`AuditCzTiles`, `AuditCzSwapTables`); styles `.audit-cz-*` in `MintDetail.css` (they reuse the `.audit-summary-*` tile classes and the existing surface/border tokens, no new colours).
- **Tiles** (`.audit-cz-tiles`, 2x2 up to 900px, one row above; big number in `var(--accent)` — one constant colour, no thresholds — and an uppercase label via CSS, each with the existing ⓘ `InfoTooltip`): **Deposits (mint)** (first) = `asDest.success / asDest.total` and **Withdrawals (melt)** = `asSource.success / asSource.total` (renamed from Receives / Payouts, Task Y G; mint = a deposit into this mint, melt = a withdrawal from this mint; tile keys stay `mints` / `melts`); a direction with failures gets a small muted `N failed` line under the tile (`failed` of the source, clamped to the attempts; no `failed` field, no line), a direction whose `success` or `total` is missing or not a number reads **"No data"** (muted, same size) instead of numbers, also when the whole `swaps7d` block is missing (the other tiles are hidden then); **Without a failure caused by this mint** (key `clean`, 2026-10-09; replaced the overall "Success rate" tile and the "Caused by this mint" tile, so the view has FOUR tiles) = the SAME figure the Reliability Score's audit part uses, `(all.total - errorsBlamed) / all.total` with `errorsBlamed` clamped to `all.total`: the big number is a whole percent, capped at 99 while anything is attributed (1 of 200 reads 99%, never 100%), neutral colour like the other tiles. No caption lines: the tile has the same structure as the other three (value, left-aligned label, the ⓘ glued to the last word of the label via `.audit-cz-tile-tail`, so a label that wraps never leaves the icon alone), and the tiles start at the top so the four values share one baseline. The counts live in the ⓘ, one sentence: "{total - blamed} of {total} swaps in the last 7 days" plus, when `all.failed` > 0, ", {failed} failed for other reasons" when nothing is attributed, else ", {blamed} caused by this mint" plus ", {failed - blamed} other failure(s)" when there are other failures (singular at 1). Never an "x / y" in the big number. Hidden when `all.total` is missing, 0, NaN or negative, or when `errorsBlamed` is missing/invalid; under 10 swaps the number still shows (the neutral rule is explained in the Reliability breakdown row). No overall success percentage that mixes in unattributed failures is shown anywhere (the Compare "No mint fault (7d)" row, formerly "Audit success", already used `(total - blamed) / total`). **Avg swap time** = `all.avgMs` as "8.3 s" (under a second "640 ms"). The two other tiles are hidden when their source field is missing. The old "Recent success rate" tile and its code (`auditCzSuccessTile`, the 3-swap minimum, `recentTotal/Errors`, `nMints/nMelts`, `detail7d`) are removed from this view. Tooltips (one sentence each, builders `depositsTileText()` / `withdrawalsTileText()`): "Deposits into this mint (mint operations) in the last 7 days, counted by cashu.info: successful of all." / "Withdrawals from this mint (melt operations) in the last 7 days, counted by cashu.info: successful of all."; avg "Average swap time over the last 7 days as reported by cashu.info." (never says it counts only successful swaps).
- **Source line (Task Y G):** ONE muted line under the tiles, `AuditCzSourceLine` / `auditCzSourceLine()`: "cashu.info · last 7 days · synced 10 min ago" (window = `AUDIT_WINDOW_DAYS`, time = the stored detail's `fetchedAt`, else the feed's; the absolute UTC time is the `title` of the "synced ..." part; "not updated recently" is added before it after 90 minutes, which the header tooltip used to say). The two W6b rows "Deposits (mint)" / "Withdrawals (melt)" and both muted sentences of the cashu.info view are removed (`AuditDirections`, `auditDirections.ts` and their test deleted); their meaning is in the ⓘ next to "Audit stats" (`cashuInfoViewText({ fallbackFrom8333 })`): "The Reliability Score uses the combined cashu.info number for the last 7 days. Deposits and withdrawals are the same data split by direction." (prefixed with "audit.8333.space has no recent data for this mint. " when this view is shown as the fallback). The 8333 view keeps its sentence.
- **Outcome bar:** the stored swaps of BOTH directions together (up to 44, newest left), same marks and neutral rule as before. **Caption (Task Y G, cashu.info view only):** `.audit-swap-bar-caption`, derived from the code: "The latest N swaps MintRadar stored from cashu.info, both directions, newest first. Green: succeeded. Red: failed. Grey: not counted against the mint (below the mint's minimum, the auditor's balance, or no outcome yet)." (`state === 'OK'` green; `auditCzNeutralKind()` = stage limits / balance / pending grey; anything else not OK red; N = the marks drawn; no caption without marks). The 8333 strip has none.
- **Checks by the auditor card — REMOVED 2026-10-09 on request** (no `AuditCzChecks` render any more; the adapter's `checks` field, `auditCzChecks()` and their tests were deleted 2026-10-14). **Reliability breakdown Audit row (2026-10-09):** a scored row shows only the `x / y` display (blamed / total) and the points, with the progress bar right under it — NO sentence under it (the "{success} of {total} swaps succeeded…" line and the older "{blamed} of {total} swaps … attributed" text are gone; `auditCzBreakdownText()` removed), and the row looks the same whether or not the Audit tab was opened. The neutral states keep their `.rb-row-detail` line ("Not enough audit data yet (fewer than 10 swaps in the last 7 days): neutral", "No cashu.info audit data: neutral", "Audit data older than 7 days: neutral") and the "data N days old" note. The row is built only from `auditCzTotal`, `auditCzBlamed` and `auditCzFetchedAt` of the known mint. The ⓘ reads exactly: "Failures that cashu.info attributes to this mint, out of its swaps in the last 7 days (not the overall success rate). Under 10 swaps or no recent data: neutral 12.5 of 25." The audit detail (`useAuditCz`) loads only with the Audit tab. Compare uses the known-mint fields and keeps its own, shorter tooltip.
- **Swap tables (Task Y G: one at a time):** a segmented control `AuditCzSwapTables` — `role="tablist"` (`aria-label="Swap direction"`), two `role="tab"` buttons "From this mint (N)" | "To this mint (M)" (N / M = the rows of each direction), roving `tabindex`, ArrowLeft/Right (and Up/Down), Home and End move AND activate (focus follows), 44 px high on phones (<768 px, real height, no pseudo-element), classes `.audit-cz-seg*` (own CSS: it must not carry `.md-audit-seg`, the source switch's class). Default "From this mint"; the state is local to the component (it resets when the tab is left). Only the active `role="tabpanel"` is in the DOM (labelled by its tab); the card title is gone (the tab says it). Panel "From this mint": first column **To** (the destination host); "To this mint": first column **From** (the source host); columns Amount (`N sat`) | Fee | Duration (`N ms`) | State, five rows each with their own "Show all (N)" / "Show fewer" (the expansion state of each panel lives in `MintDetail`, so it survives switching), the same row rules as before (limits / balance / pending neutral with "below minimum" / "auditor balance", failure reason below). An empty card shows "No swaps collected yet". Under the tables "Collected by MintRadar since <d MMM>" (UTC) only while the oldest stored swap is younger than 7 days.
- **Failure reason (2026-10-05):** the State cell of every row that is NOT OK carries the swap's `error` text as a `title` (at most 200 characters, cut with "…") and as visually hidden text (`<span className="sr-only">` after the visible text; a title alone is not available on touch or to screen readers; the hidden text is not cut at 200, the endpoint stops at 300). The visible text stays "failed (melt)" / "below minimum" / "auditor balance" / the pending token. Grey rows (limits, balance) start the title with the fixed explanation ("Not counted against the mint: …") followed by ". " and the error text; they keep the explanation alone when there is no error text. No error text → no title and no hidden element; OK rows never get either, whatever the endpoint sends. The text is untrusted: `cleanAuditError()` (`utils/auditCz.ts`) drops control, zero-width and bidi-override characters, turns line breaks/tabs into spaces, collapses whitespace and caps at 300; `adaptAuditCz` sets `AuditSwapRow.reason` (cz rows only, so the 8333 table is untouched); React renders it as text, it is never a class, URL or HTML. `auditCzStateTitle()` builds the title. `.audit-swaps-table-wrap` is `position: relative` so the absolutely positioned `.sr-only` span of a far-right cell is clipped by the scroll box and cannot widen the page (without it the 390px page overflowed to 708px).
- Never merged into any MintRadar number or the Reliability Score. cashu.info's own score, scoreParts and reviews are never stored, requested by the frontend or shown. cashu.info sends no IP address; the mint host's own public IPv4 is resolved by OUR backend from public DNS (see below).
- Tests: `src/__tests__/auditCzView.test.ts` (tiles, checks, tables, freshness, link validation, neutral kinds, failure reason); `e2e/mint-detail-audit-cz.spec.ts` (cz-only card with the LNpay-shaped detail, request audience `direction=both&days=30&limit=500`, neutral rows, tile cases, checks states, the two tables, source switch incl. keyboard + 44px touch, covered:false / stale 8333, loading state, hostile text in swaps AND in detail fields, link validation, failure reason in the State cell, 390px).

### Overview: info cards and the Network card (2026-10-07)
- **Cards, top to bottom:** About (MOTD / description, unchanged), **Mint info**, **Network** (new), **Get in touch** (unchanged). Mint info (Name, Version, Discovered "NIP-87", Server time with the clock-drift label, Public key with the copy button, ToS link, URLs) keeps all its data and logic; only the grid changed: `.md-info-grid.md-info-list` is ONE column of label-left / value-right rows with hairline dividers (`.md-info-row`, `border-bottom: 1px solid var(--border)`), instead of the old two-column grid.
- **Network card** (`src/components/MintNetworkCard.tsx`, formatters in `src/utils/networkInfo.ts`): a `.md-panel.md-network-card` titled "Network", **independent of cashu.info since 2026-10-07**: everything is measured by our backend and arrives with `/api/mints/known` — `ipAddress` (own DNS `resolve4`, `mintAddress.ts`), `netAsn` / `netOrg` / `netCountry` (the `org` and `country` of the ipinfo.io answer that also gives the city, stored by `lookupGeo` in `prober.ts` next to `server_location`; backfilled at boot for mints with `net_country IS NULL`, refreshed daily), `hasOnion` (the mint's own `/v1/info` `urls` lists a `.onion` host, written on every successful probe; the address itself is never stored). `networkRows(knownMint)` returns null when nothing is measured yet (no card). No TLS row (removed 2026-10-07). The Overview does not request the audit detail (only the Audit tab does).
- **Rows** (each hidden when its data is missing): **IP** = "IPv4 only" / "IPv6 only" / "IPv4 and IPv6" (hidden when both are false or either is unknown); **Network** = "AS{asn} {name}" where the name is the `asName` text after the first " - " (else the whole text), cut at the first comma, capped at 48 characters ("AS14061 DigitalOcean"); **Registered in** (was "Country") = English name from `Intl.DisplayNames` (the code when unknown; hidden unless the value is two capital letters) with an ⓘ tooltip "Country where the network block is registered, not necessarily where the server stands."; **Tor** = "Onion address available" / "No onion address" (from the stored `onion` boolean; the onion address itself is never stored); **TLS** = "{issuer}, expires {d MMM yyyy}" (UTC), "{issuer}, expired {d MMM yyyy}" in `var(--amber)` once the date has passed, and " · expires soon" appended in `var(--amber)` when fewer than 14 days remain.
- **IP row = our own IPv4 lookup (2026-10-07):** `backend/src/mintAddress.ts` resolves every tracked mint host (`resolve4`, private ranges dropped, none for .onion / IP-literal hosts; failed lookup keeps the old value) once after boot and every 6 h (`20 */6 * * *`) into `mints.ip_address`, served as `ipAddress` on `/api/mints/known`. Independent of cashu.info, so mints no audit service covers still get a card with just the IP row (no "via cashu.info" tag). IPv6 is deliberately not shown or stored. An offline mint (`knownMint.online === false`) without an address shows the text "Offline" in the IP row (typically a dead domain: DNS fails). A CDN-fronted mint shows the CDN's address. `networkRows(detail, ip, now)` validates the string as dotted IPv4.
- Tests: `src/__tests__/networkInfo.test.ts` (IP wording, AS name cleaning, country names, onion flag, hostile strings); `e2e/mint-detail-network-card.spec.ts` (measured card without any cashu.info data, row order and divider/alignment recipe, caveat tooltip, IP wording, Tor, nothing measured, hostile strings, own-backend-only requests, 390px); `backend/src/__tests__/refreshServerLocations.test.ts` (network facts stored from the same lookup, `parseIpinfoOrg`).
- **Version history columns/dates (2026-10-09, widths changed 2026-11-15):** desktop `<col>` widths Date 112px / From and To share the rest equally, and From/To values wrap at every width (`.md-vh-col-*` and `.md-vh-from`/`.md-vh-to` in `MintDetail.css`). The old fixed Date 190px / From 260px left the To column at 0 px wide when the left column of the two-column layout was narrow (about 780-940 px viewports) and cramped up to about 1100 px; `e2e/ux-audit-1115-mint-detail.spec.ts` checks 390 to 1440 px. The date is `formatDate()` (`src/utils/formatDate.ts`) on every screen size, "29 Sep 2026". At ≤640px the Date col is 88px (11 monospace characters at 12px + padding), From/To share the rest, text 12px, values WRAP instead of truncating (`<wbr>` after each "/" via `versionWithBreaks()`, `overflow-wrap: anywhere` as the last resort), cells are `vertical-align: top` with equal 10px top/bottom padding so the date lines up with the first line.
- **Outage table typography (2026-10-16):** the "Show outage details" rows (Started, Duration, Error) carry `md-vh-ver md-vh-to md-vh-wrap`, so they use exactly the value style of the Version history "To" column (JetBrains Mono 13px / 12px at ≤640px, weight 500, `--text`, same padding and row height); before, they fell back to the 15px body sans and looked like another table. `md-vh-wrap` only lifts the nowrap/ellipsis so a long error wraps instead of being cut. Header cells were already identical. Test: `e2e/mint-detail.spec.ts` ("outage rows share the Version history value typography").

### Latency tile caption (2026-10-14)
The Latency tile has no ⓘ any more (removed 2026-10-14). The line under the value reads `latencyCaption()` (`src/constants/probeLocation.ts`): "server · {PROBE_LOCATION}", the same constant as the Stats tile's "from {PROBE_LOCATION}". The button label (`CLIENT_LATENCY_BUTTON_LABEL`, "Show my latency") comes from the same file; the ⓘ next to the button ("Your latency from this browser ...") stays. The Reliability Score card header has no ⓘ either; it carries one muted line, "Operational health, not solvency." (`.rb-scope-note`). Covered by `src/__tests__/networkHealthIndex.test.ts`, `e2e/tooltip-facts.spec.ts` and `e2e/tooltips-removed-captions.spec.ts`.



**Latency tile of a mint without latency (Task Y I, 2026-10-21):** on the desktop strip (≥769 px) the tile is a wrapping flex row (value + "Show my latency" button on the first row, label + caption on the second). A mint that is offline, degraded or archived has no latency, the value is the short "—", and the label (order 3) then fitted into the FIRST row beside the button, 22 px above the labels of its neighbours (seen at 1440). `<span class="md-sc-latency-break">` (hidden by default, a 100 % basis zero-height flex item with `order: 2` from 769 px) ends the first row whatever the value's width; heights and the pinned hero boxes are unchanged (the strip is 51 px at 1440 either way). Phones use the grid layout and were already identical. Not changed: at ~1024 px the button of a no-latency mint wraps its own text onto two lines next to the dash (the online value pushes it below). Test: `e2e/mint-detail-hero-offline.spec.ts` (offsets inside the tile and strip heights equal to the online mint at 1440 / 768 / 390 / 320 for offline, degraded, archived).
### Learn index cards: structure and reading time (2026-10-16)

`Learn.tsx` card, top to bottom: a header row `.learn-card-head` (module icon on the left, `.learn-card-time` "N min read" on the right: `margin-left: auto`, `white-space: nowrap`, 12px `--text3`), the label `.learn-card-number` ("Module N", on its own line directly above the title), `.learn-card-title` (the stretched link, see "Cards are real links"), `.learn-card-summary`, `.learn-card-cta`. The time is plain text in the card (no nested interactive element); the link's accessible name is still just the module title. Module titles, summaries, routes and the grid are unchanged. The module pages do not show the reading time; showing it there too would be a possible later change.

**Reading time rule:** `readingMinutes` per module in `LEARN_MODULES` (`src/constants/learnModules.ts`) = `max(1, ceil(words / 200))`, words = whitespace-separated tokens of the visible text of the rendered module component (headings, paragraphs, lists, table text, diagram labels; without `pre` code blocks, `svg`, `aria-hidden`/`hidden`/`.sr-only` text and the page chrome: back link, previous/next). Standalone punctuation tokens such as "—" count as words (a plain split on whitespace); that makes `safe-habits` borderline (403 words, 400 is the 2-minute limit).

**The number cannot drift:** `src/__tests__/learnReadingTime.test.tsx` renders every module component and fails when a constant differs, with a message that prints the expected value. **To refresh a number** after editing a module's text: run that test, copy the `Set readingMinutes: N` value from the failure message into `learnModules.ts`. A new module needs a component in that test's `MODULE_COMPONENTS` map as well as its registry entry. Layout covered by `e2e/learn-cards.spec.ts` (1440/390/320 px: label between header row and title, time at the top right within 56px and on one line, no overlap, no overflow, one link per card, keyboard and click navigation, one h1).


### W5b: score sources, Limited data, unavailable mints, signed health record (2026-10-20)

- **No source line under the Reliability Score rows** (removed 2026-11-28, owner: three of the five lines repeated "declared by the mint in /v1/info"; neither per row nor as a footer). Until then `.rb-row-source` / `src/utils/scoreSources.ts` showed "source · window · sample · time" under each row. A neutral audit row is still explained by the Limited-data line and the row's own detail / note. The score header (panel and dialog) carries "Methodology v{METHODOLOGY_VERSION}" linking to `/methodology`.
- **"Limited data"** (`src/utils/limitedData.ts`, no thresholds of its own: `auditDataState` + `AUDIT_MIN_SAMPLES` + `NEW_MINT_MAX_DAYS`/`NEW_MINT_RELIABILITY_CAP`): shown next to the score badge in the Overview panel and in the breakdown dialog hero (an `InfoTooltip` chip), when the audit part is neutral or the new-mint cap applies; the tooltip lists the reasons ("Audit based on fewer than 10 swaps; tracked for 12 of 30 days, score capped at 75."). **Not** on the phone tile `.md-sc-reliability` (the whole tile is a button; a tooltip button inside would nest controls): phones see it in the dialog the tile opens. **Not on cards:** `MintCard` has no score tooltip or aria-label to extend, so nothing was added there (card heights untouched).
- **Mint that is not online** (`!isOnline`, `unavailableHeadline()` in `src/utils/unavailableMint.ts`): a `.md-unavailable` block at the top of the Overview: "Unavailable since {date} ({N} days)" (from `offlineSince`, else `lastOnlineAt`) or, for under 24 h, "Not responding since {date}" (never "archived"); "Last check {relative}"; "Last error: {text}" (`sanitizeLastError`: no URLs/control characters, 120 characters); the score stays, captioned "Last measured score. Measurements from this mint are not current." (in the sidebar panel from 901 px, repeated in the block on phones, and in the dialog); "What to do with tokens from an unreachable mint" (four sentences incl. whether NUT-09 was listed at the last check and the operator contact when the live probe knew one) + a link to `/learn/understanding-the-risks`. **Not done:** "longest outage in the last 90 days" (the outage history is a 30-day window, 90 days would be a new query).
- **Last known keysets:** `/api/mints/known` carries `offlineSince`, `lastKeysets` ([{id, unit, active, inputFeePpk}]) and `lastKeysetsCheckedAt` for a mint whose latest probe is not online (null / [] for online mints). The Keysets panel shows them, captioned "from the last successful check on {date}", when the live probe has no keysets; otherwise the old "Keyset data not available." stays. These names differ on purpose from the wallet API's `downSince`/`keysets` (the `/known` shape test forbids those names in `/known`).
- **Signed health record** row in Mint info (`.md-hr-row`, `src/utils/healthRecord.ts`): for a mint with a current event (not archived, a stored score, an https host that may appear in an event) two copy buttons (both under "For developers", see Task B2 below), the naddr (kind 30385, `ATTESTATION_PUBKEY_HEX`, the `d` tag, `ATTESTATION_RELAYS_PUBLIC` as hints) and a ready `nak req` command, plus "About signed health records" -> `/for-wallets#signed-health-assertions`; otherwise "No current record" + the same link. **"Last published <relative time>" (Task H1, 2026-11-03):** for a mint with a current event, one muted fact (`.md-hr-published`, `data-testid="hr-published"`, 12 px `--text3`, plain text, no icon or link, the first part of the `.md-hr-fact` line under the title, see Task B2 below) from `knownMint.healthRecordPublishedAt` of `/api/mints/known` (so it is present from the first render of the row; nothing is read from relays in the browser): `healthPublishedLine()` in `healthRecord.ts`, `formatTimeAgo` ("2h ago"), as plain muted text: no tooltip, no `title` attribute and no dotted underline (the owner decided on 2026-11-03 that the exact time is not shown here; `healthPublishedLine()` still returns it as `title`, unused by the row). It states only when the event was last published (about once a day for a stable mint, sooner on a status or rank change) and implies nothing about freshness or health. A null, missing or unreadable time adds nothing (no placeholder); "No current record" is unchanged. Tests: `healthRecord.test.ts`, `e2e/mint-detail-w5b.spec.ts` ("W5b D"). **Task B1 (2026-10-22):** the primary control is now **"View on Nostr"** (`.md-hr-view`, an `<a>` to `https://njump.me/<naddr>` via `njumpNaddrUrl()` in `nostrLinks.ts`, `target="_blank" rel="noopener noreferrer"`, `aria-label` "View on Nostr (opens njump.me, an external site, in a new tab)"); it is not rendered when no valid naddr can be built (`HealthRecord.njumpUrl === null`). "Copy nak command" lives in a native `<details class="md-hr-dev">` "For developers" (collapsed by default, full width under the row, nothing shifts at load) with the relay (`HEALTH_RELAY_URL` = the first of `ATTESTATION_RELAYS_PUBLIC`, `wss://nostr.mintradar.org`), the copy buttons and the sentence "Requires the nak command-line tool (github.com/fiatjaf/nak)." with the URL as a link. No disclosure for "No current record". njump.me is only contacted when the person clicks. No relay connection from the page. `healthIdentifier()` there is a copy of the backend's; `healthRecord.test.ts` imports the backend function and compares them on a URL table. Tests: `e2e/mint-detail-w5b.spec.ts`, `w5bMintDetail.test.ts`, `healthRecord.test.ts`.

### Change log panel, copy buttons, long error in the header (2026-10-20, W4 + Part F)

- **Change log** (`components/mint/MintChangeLog.tsx`, `hooks/useMintChanges.ts`, `utils/mintChangeLog.ts`): an `.md-panel.md-changes` — **since Task U (2026-10-21) on the History tab below Version history, see "Layout tidy-up (Task U)" at the end of this file** (it was at the END of the left column of the Overview; no new tab: the tab list, hash routing and `md-tabs` at 320 px stay as they are). Lazy: `GET /api/mints/changes?url=` is requested only when the panel is mounted AND armed after its first commit (Mint Detail applies a `#history`/`#audit` deep link in an effect after the first render, which briefly shows the Overview; the arming makes that flash request nothing). Newest 10 rows, "Show all (N)" (`audit-swaps-show-all-btn`, the existing pattern) expands to what the route returned (up to 100), "Show fewer" folds back. Row: type in plain words (`CHANGE_LABELS`; unknown type = "Change recorded"), `old → new` (a missing side is "—", the day-summary row `multiple changes` shows only that text), relative time (`formatTimeAgo`) with the absolute UTC time in `title` (`formatDateTimeUtc`), and a muted "seen first <time>" only when the confirmation took clearly longer than one interval (`showFirstSeen`: more than 10 min for `/v1/info` data, 70 min for keyset data). Empty: "No changes recorded yet." and "Tracking since <date>" when the route has `trackingSince`. Failure (or an answer in the wrong shape): `LoadError` with "Change log is not available right now." + Try again, never "no changes". Values wrap (`overflow-wrap: anywhere`), no horizontal scroll at 320 px. While loading a placeholder as tall as the empty state keeps the panel's size (measured within 12 px, layout shift < 0.02, `e2e/mint-detail-change-log.spec.ts`). No tooltip, no `title` explanation. Wording never judges: a change is not a warning. `installApiMocks` answers the route with an empty log.
- **Copy buttons (Part F1):** the labelled copy buttons now follow the pattern of the code blocks on `/for-wallets` (`CodeBlock.tsx`): class `doc-copy-btn` (`DocPage.css`, 32 px, 44 px on a coarse pointer), label "Copy ..." that turns into "Copied" / "Copy failed" for 2 s, `aria-label="Copy: <what>"`, a polite status. On Mint Detail that is the pair in the "For developers" disclosure of the Signed health record row ("Copy naddr", "Copy nak command"), via `components/mint/CopyTextButton.tsx` (which imports `DocPage.css`; `.md-hr-btn` is gone). NOT changed: the icon-only copy buttons next to a value (public key, URLs, contacts, keyset id, reviewer npub, review link: one consistent small control with an `aria-label`, covered by `copy-buttons.spec.ts`), the QR dialog (since 2026-11-26 also an icon-only "Copy mint URL" in the URL box) and every copy control outside Mint Detail.
- **Signed health record layout (Task B2, 2026-11-03; reworked 2026-11-03):** one `.md-hr-block` in Mint info (`.md-info-grid` child) with three parts, in this order. (1) `.md-hr-row`, a normal `.md-info-row` (wraps under the label on a narrow card like the "Fees and limits" rows): "Signed health record" as the muted `.md-info-label` and "Last published <time> ago" as the brighter `.md-info-value` on the right (`data-testid="hr-published"`, plain text: no tooltip, no `title`, no underline; the owner decided the exact time is not shown here; `healthPublishedLine()` still returns it as `title`, unused by the row). Without a publish time there is no value; for "No current record" the value is that text. (2) `.md-hr-actions` (flex-wrap, gap 4 px 12 px, centred vertically; button left, link right): the primary "View on Nostr" (`.md-hr-view`, its content width, external-link icon; 32 px on desktop, a real 44 px up to 640 px) and the "About signed health records" link (`.md-hr-link`, 13 px, `/for-wallets#signed-health-assertions`, 44 px target up to 640 px) on the right (`margin-left: auto`, its right edge is the right edge of the values above, tested at 1440 / 390 / 320 px; the button stays on the left); no dot; at 320-360 px the link wraps under the button, still on the right. (3) The collapsed `<details class="md-hr-dev">` "For developers": the Relay line, then `.md-hr-dev-actions` with the two secondary `CopyTextButton`s "Copy naddr" and "Copy nak command" side by side (plain `.doc-copy-btn`, flex-wrap, gap 8 px, 44 px tall up to 640 px, wrapping under each other when they do not fit), then the nak note with its link. Bottom: as the last child of the card the block has no padding or border below, so the space under "For developers" (closed or open) is the card's own padding, equal to the padding above the "Mint info" title. Tests: `e2e/mint-detail-w5b.spec.ts` ("W5b D"), `e2e/mint-detail-change-log.spec.ts`, `changeDates.test.tsx`.
- **Long lastError in the header (Part F2):** the badge (`.md-error-badge`) stays a single line with an ellipsis. From 641 px it used to keep a `60vw` cap and the action group could not shrink: at 641-768 px Compare ended up off screen, from 769 px the absolutely placed group grew leftwards over the avatar and the name. Now `.md-hdr-center` may shrink, the badge is the only thing that gives way, and from 769 px the group takes at most 56% of the header (`MintDetail.css`, next to `.md-hdr-error`). The full text stays in the badge's DOM and in the unavailable block (capped at 120 characters, unchanged). `long-text-overflow.spec.ts` ("a 600-character lastError is clamped in the header and overlaps nothing") checks 1440/768/390/320 px: the badge is clamped and intersects no leaf element of the header, stays inside the header, no horizontal scroll.

#### Mint Detail — contact checks line (2026-10-20, W6a)
Under the contact information (`.md-panel` of "Get in touch") one muted line, `.md-contact-checks` (12 px, `--text3`, `overflow-wrap: anywhere`, wraps at 320 px), built by `src/utils/contactChecks.ts` (`contactChecksLine`, rendered by `components/ContactChecksLine.tsx`) from the probe answer's `contactChecks` (`MintStatus.contactChecks`, `readContactChecks()` drops malformed entries): `Contact checks: email format recognised, domain has mail records · Nostr contact format recognised · checked 5 min ago`. Facts only: format recognised / not recognised per kind (never "valid" / "invalid": `not recognised` states what MintRadar understood, not that the contact is wrong; Part N), `domain has mail records` / `domain has no mail records` for DNS answers, `domain lookup inconclusive` for `null` (never "no records"); several entries of one kind are counted ("recognised for 2 of 3"). The relative time uses `formatTimeAgo`, the absolute UTC time is the `title` (same pattern as the score source lines). No check (`[]` or no field) means no line. The panel also renders when the only thing it holds is this line (e.g. a mint listing only a website), without the "Get in touch" heading, like the NIP-05-only case; values shown are unchanged. Never the words verified/trusted/fake (`contactChecks.test.ts` pins it). e2e: `mint-detail-contact-checks.spec.ts`.

### Fees and limits, deposits and withdrawals (2026-10-21, W6b)

Facts only, no scoring change, no `METHODOLOGY_VERSION` bump, no new request to a mint or to our API (the group reads what the page already has).

- **"Fees and limits" group** (`components/mint/MintFeesLimits.tsx`, pure logic in `utils/feesLimits.ts`): a `.md-panel.md-fees-limits` — **since Task U on the NUTs tab, first card (see the end of this file)**; it used to sit in the left column of the Overview, right after the Network card. Header `.md-fl-head`: the title and an ⓘ `InfoTooltip` at its right end (`about="Fees and limits"`, text `LIMITS_NOTE`: "Limits are declared by the mint. Lightning fee reserves depend on the invoice and are known only when a quote is requested, so MintRadar does not show them."). Body (Task U2: the small uppercase sub-headings are gone): one `.md-info-row` per unit labelled "Input fee · <unit>" (`data-testid="mint-fees"`, `.md-fl-fees`; its last row keeps the row hairline as the divider), then the declared-limit rows (`data-testid="mint-limits"`), then one muted source line (`.md-fl-note`, 12 px): "declared by the mint in /v1/info · fetched 5 min ago" (relative time with the absolute UTC time as `title`, the same pattern and the same `infoFetchedAt` as the W5b source lines: the latest probe while the mint is online, else `lastOnlineAt`). The explanatory sentence is only in the tooltip, never in the card body, and never in a `title`.
- **Fee examples:** the keysets are the ones the Keysets panel already shows (`data.keysets` of the probe, or `lastKeysets` of a mint that is not online; `feeKeysets` in `MintDetail.tsx`). `feeExamplesOf()` (`utils/feeExamples.ts`, **byte-identical copy of `backend/src/shared/feeExamples.ts`**, pinned by `sharedModules.test.ts`) takes per unit the largest `input_fee_ppk` among the ACTIVE keysets (a keyset that states no `input_fee_ppk` uses the NUT-02 default 0, F2 2026-10-21; so does one that states an UNUSABLE value (negative, fractional, above 1,000,000): the stored column is `null` for both and the wallet `keysets[].inputFeePpk` stays `null` for both. A read of `/v1/keysets` of all tracked mints on 2026-10-21 found 71 active keysets, all with a valid number, none absent, none unusable, so the sync was not changed; if an unusable value ever appears, `keysetsSync.ts` would have to store it differently from an absent field, with W4 protected from a null -> 0 change row) (the W4 "effective fee") and computes the fee of spending 1, 16 and 100 proofs by the NUT-02 rule `ceil(sum ppk / 1000)` in integer arithmetic. Row (Task B1, 2026-10-22; rate first since Task B2, 2026-10-22): label "Input fee · sat", value in two lines — `.md-fee-rate` (primary) "0.15 sat per coin · 150 ppk" and `.md-fee-examples` (12 px, muted) "You pay (rounded up per payment): 1 / 3 / 15 sat for 1 / 16 / 100 coins". The fee is charged per PAYMENT (the ppk of all inputs are summed and the total rounded up, NUT-02), so 150 ppk reads as 0.15 per coin but 1 coin still costs 1 sat; the rate line says it, the examples line shows the rounding. `formatFeeRate(ppk)` (`utils/feesLimits.ts`, integer arithmetic on the thousandths, no float: 1 -> "0.001", 150 -> "0.15", 1000 -> "1", 1500 -> "1.5") is the rate; the unit label is the same `feeUnitLabel()` on both lines (usd/eur -> "cents", no conversion to dollars). **The rate comes from the ACTIVE keyset of each unit** (`feeExamplesOf()`; inactive keysets never count, so mint.macadamia.cash with four sat keysets shows its one active 150 ppk keyset; with several active keysets of a unit the HIGHEST ppk is shown, never an average). A row without a fee is the one line "No input fee" (no examples line). The user-facing text of this card says "coins", never "proof(s)" or "ecash notes" (the wallet API keeps `feeExamples` / `proofs` / `input_fee_ppk`, it is the precise technical term there). `feeUnitLabel()` (`utils/feesLimits.ts`) changes only the LABEL of the unit in the value: `sat` stays, `usd` and `eur` (the only fiat units the app knows: the Dashboard unit filter; there is no ISO-4217 list) read "cents", any other unit is shown as the mint states it; no number is converted (a usd keyset's fee is already in cents). The row label keeps the raw unit ("Input fee · usd"). Each row that has a fee carries an ⓘ (`FEE_PER_COIN_TEXT` in `tooltipTexts.ts`: "Your balance is made of many small coins. The mint charges a small fee per coin used and rounds the total up, so small payments cost relatively more. Fewer, larger coins keep fees low." (184 characters, within the 220 limit, no exemption); label `md-info-label-tip`, `about="input fee in <unit>"`); the "No input fee" row has none. Effective ppk 0 = "No input fee"; no keysets = "Keyset data not available yet"; only inactive keysets = "No active keyset"; several units = one row each, sat first.
- **Limits:** `limitRows()` over `knownMint.mintMethods` / `meltMethods` (the stored NUT-04 / NUT-05 entries): "Deposit (mint) · bolt11 · sat | min 1, max 1,000,000"; a limit that is missing or not a non-negative integer reads "not declared", never a number; a direction with no methods "no methods declared"; a direction the operator disabled "disabled by the mint". Method and unit names must match `[a-z0-9_-]` (untrusted text); numbers use `toLocaleString('en-US')`.
- **Layout:** label left / value right (the `.md-info-row` recipe), the value wraps under the label at 480 px and below, `overflow-wrap: anywhere`, all text 12 px or more. **No layout shift:** while the probe is pending the fee block is a "Checking keysets…" row with `min-height: calc(<units listed> * --md-fl-row-h)` (`reservedFeeLines()`, one line per unit `/api/mints/known` lists), so the keysets arriving later change the group by at most 12 px (measured, layout shift < 0.02 in the spec). Since Task B2 a fee row has two lines, so `--md-fl-row-h` is 47 px (midway between a one-line "No input fee" row, 38 px, and a fee row, 56 px; the placeholder is within 12 px of either) and 78 px at 480 px and below, where the value sits under the label (rows ~60 / ~96 px; within 20 px of either, pinned in the spec at 1440 / 390 / 320 px for both kinds of row).
- **Audit tab rows — REMOVED in Task Y G (2026-10-21)**; the same facts are the Deposits (mint) / Withdrawals (melt) tiles now (see "Audit tab: cashu.info view"). What they were (`components/AuditDirections.tsx`, `utils/auditDirections.ts`, deleted), cashu.info view only, under the four tiles: "Deposits (mint)" = `swaps7d.asDest` (the mint was the destination of a swap), "Withdrawals (melt)" = `swaps7d.asSource`: "62 attempts, 6 failures · 7 days · cashu.info · synced 10 min ago" (absolute UTC time in the `title`), "No data from cashu.info" for a direction without numbers, one muted sentence "The Reliability Score uses the combined number. These rows are the same data split by direction." The sample size is shown as it is (no threshold, no colour). The Deposits (mint) / Withdrawals (melt) tiles (x / y successes) stay. Not shown in the audit.8333.space view (that source has no direction split: `n_mints` / `n_melts` are lifetime counts, `n_errors` has no direction) and not for a mint cashu.info does not cover (the tab then says what it said before).
- **Where the data comes from:** nothing new is stored. The split is in `audit_cz_detail.detail` since the detail job exists (validated `swaps7d.asSource` / `asDest` `{ total, success, failed, avgMs }`, window 7 days); the Audit tab already receives it, and the wallet API reads it with one more sub-select in the snapshot query (`audit_directions_json`, see `backend-api-and-data.md`).
- Tests: `feeExamples.test.ts` (backend) and `feesLimits.test.ts` (frontend; `auditDirections.test.ts` deleted in Task Y G, the tiles are covered by `auditCzView.test.ts`); `e2e/mint-detail-fees-limits.spec.ts`, `e2e/mint-detail-audit-split.spec.ts`.


#### Mint Detail — "Nutzap-related features" group (2026-10-21, W7a)

Facts only, no scoring change, no `METHODOLOGY_VERSION` bump, no verdict, no request of its own.

- **REMOVED in Task U (2026-10-21):** the panel and `MintNutzapFeatures.tsx` are gone, replaced by one muted sentence on the NUTs tab (see the end of this file); `utils/nutzapFeatures.ts` and its unit test were deleted in Task X (nothing imported them). What follows is history. **Component:** `components/mint/MintNutzapFeatures.tsx` + pure rows in `utils/nutzapFeatures.ts`; a `.md-panel.md-nutzap` in the Overview left column, right after "Fees and limits" (only for a tracked mint, like that group). CSS: `.md-nutzap` in `MintDetail.css` (the `.md-info-row` recipe, value wraps under the label at 480 px, all text 12 px or more).
- **Rows:** NUT-07 (Spent check), NUT-10 (Spending conditions), NUT-11 (P2PK locking), NUT-12 (DLEQ proofs), each "supported" or "not declared". "supported" = the number is a key of `nuts` in the mint's `/v1/info` (`data.info`, or the stored `knownMint.nutsLimits` before the probe answers) — **the same rule as the NUT compatibility grid, its modal and its summary count (`utils/nutSupport.ts`, Part G 2026-10-21): an entry that is an object with `supported: false` is NOT supported; `supported: true`, an object without a `supported` key (older mints declare a NUT by presence, with settings), `{}` and any other value stay supported; an absent key is not declared.** This is display-only: the Reliability Score's NUT count on the page (the breakdown row), the backend score (`prober.ts` `nut != null`), `/api/stats` NUT adoption, the wallet API's `nuts` field and the `nuts=` filter (`walletApi.ts` `nutsOf`) still count presence, so a mint with `"7": {"supported": false}` is counted as having NUT-07 there (reported 2026-10-21, not changed; fixing it would change scores and the API). While neither list is known the values read "—" (nothing is claimed either way). No combined "nutzap ready" line, on purpose.
- **Why a group when the grid already lists the NUTs:** the grid shows only ✓ / – per card, with neither the words, nor the source, nor the time. The group says "declared by the mint in /v1/info · fetched <relative> ago" (absolute UTC in the `title`, `limitsSource()` from `utils/feesLimits.ts`, time = `infoFetchedAt` of the page).
- **No tooltip** (so `tooltipExpected.ts` is unchanged). Tests: `e2e/mint-detail-nutzap.spec.ts` (the unit test `nutzapFeatures.test.ts` went with the util).

### Layout tidy-up: Fees and limits, Nutzap sentence, Change log (2026-10-21, Task U)

Frontend only: no scoring, API or data change. Where things are now:

- **NUTs tab** (`MintDetail.tsx`), top to bottom: **Fees and limits** (`MintFeesLimits`, unchanged content: input fee examples, declared limits per method and unit, the muted `/v1/info` sentence and the source/time line; only for a tracked mint) → Keysets (phones only, as before) → NUT compatibility. The old "NUT limits" card (NUT-04 / NUT-05 min–max grid, `groupNutLimits` render) is removed; `utils/nutLimits.ts` and its unit test were deleted in Task X (nothing imported them). The Overview no longer has a Fees and limits group. Keysets stays in the Overview sidebar on desktop.
- **Nutzap-related features panel: removed from the Overview.** Under the NUT compatibility grid one muted sentence (`.md-nut-nutzap-note`, 12 px, `--text3`): "NUT-07, NUT-10, NUT-11 and NUT-12 are the ones nutzaps (NIP-61) rely on · from the mint's /v1/info, checked 5 min ago." (`NUTZAP_NUTS_NOTE` + `nutzapNote()` in `src/utils/mintDetailFacts.ts`; no verdict, no "ready"). Source and time since 2026-10-30: the time is `infoFetchedAt` (the latest probe `lastCheckedAt` while the mint is online, else `lastOnlineAt`, the same time the "fetched …" under Fees and limits shows, via the same `limitsSource()`), relative with the exact UTC time as `title`; without a time only the source. No Wallet API change. Tests: `src/__tests__/nutzapNote.test.tsx`, `e2e/mint-detail-nutzap.spec.ts`. The wallet API docs example `nuts=11,12` is unchanged.
- **Change log: History tab, below Version history** (`MintChangeLog`, still lazy: the request is made when the History tab is shown; failure text "Change log is not available right now." with Try again, in the card). The web list does NOT show `version_changed` rows (`webChangeRows()` in `utils/mintChangeLog.ts`; Version history already lists software versions; the API and the stored rows keep them). Newest 10 of the rest, "Show all (N)" counts the rest. **No rows to show = no card**: one muted line `.md-changes-line` "No changes to keys, fees or keysets recorded since <date>." (no tracking date: "No changes recorded yet."). While loading, a line-high placeholder (`change-log-loading`, `aria-busy`) keeps the height, so an empty log shifts nothing; a log with rows grows the end of the History tab only.
- Reliability Score card and its row tooltips are untouched.
- Tests re-pinned: `e2e/mint-detail-fees-limits.spec.ts` (NUTs tab, first card, absent from the Overview), `e2e/mint-detail-nutzap.spec.ts` (rewritten: panel absent, the sentence, widths, the NUT card shapes), `e2e/mint-detail-change-log.spec.ts` (History tab, no-card line, version_changed filter, loading placeholder), `src/__tests__/mintChangeLog.test.tsx`.

### Mint Detail minimum height (Task Y M, 2026-10-21)

`.mint-detail` (the root of EVERY state: pending, partial, loaded, LoadError, "Not a tracked mint") has `min-height: 100vh; min-height: 100dvh` (vh is the fallback). It replaces Task X's `.mint-detail-pending { min-height: 100vh }` (the class stays on the pending root, the rule is gone), so the footer (`div.app-shell > footer.app-footer`) is always below the first screen and cannot enter or leave it while data arrives. The lazy route fallback (`viewportFallback` in `App.tsx`) and `/tools` are untouched. Cost: a short final page ("Not a tracked mint") has blank space down to one viewport before the footer.

**What was measured (production build to a temp dir, `vite preview`, responses and the `MintDetail` / chart chunks delayed 100–1500 ms in 5 profiles, plus a CDP run with 150 ms latency, 1.6 Mbit/s and 4x CPU; first with the repo mocks, then with the real minibits answers (read-only GETs of `/api/mints/known`, probe, history, reviews, ...) as fixtures; 390 x 844 and 1440 x 900; Overview, History, NUTs):** the footer was never inside the first screen in any state of the loading sequence (the page is at least 996 px tall at 1440 and 1051 px at 390 from the first painted frame: nothing / pending 100vh / partial / loaded), and the layout shift was at most 0.06 at 390 (Overview: the About / Mint info panel growing when the probe's MOTD, description and contact arrive: `div.md-panel` 178 px -> 0 and the next block 21 px) and at most 0.034 at 1440 (Overview: the same panel plus the five `.rb-row` score rows 15 px; History 0.026: the history summary `div.md-panel` 177 -> 134 px). The empty chart area on History does NOT contribute (the lazy chart chunk, delayed up to 1.4 s, moved only `div.md-seg.md-hist-metric` by 0.0009). The live 0.19 of minibits was NOT reproduced; the only short state found is "Not a tracked mint" (footer top 723 px of 844 at 390), which the rule fixes. What stays data-dependent (not hacked around): the About / Contact blocks, whose size is the mint's own text (selector `div.md-panel` of the Overview, `.md-info-row.md-desc-row`).

Test: `e2e/layout-shift-tools-mint.spec.ts` ("the footer is below the first screen while each response is held in turn", "Not a tracked mint ... keeps the footer below the first screen", 390 and 1440, budget 0.1); mutation: remove the rule -> 5 tests of that spec fail.

### Audit swap tables on phones (Task Z, 2026-10-21)

The State text of the cashu.info swap tables was cut by its 54 px cell at 640 px and below ("failed (melt)" read "…led (me", "below minimum" and "auditor balance" the same; at 320 px the counterpart column was 40 px and a 7-digit amount was cut too). Measured before (mock with a failed melt, a failed mint swap, long hosts, 1,234,567 sat): State 54 px clipped in every failed / grey row at 640, 390 and 320; Amount 58 px clipped for 7 digits; counterpart clipped at 390 (110 px) and 320 (40 px); Fee and Duration were never clipped. Now (`MintDetail.css`, `@media (max-width: 640px)`, `.audit-cz-card` tables only; the audit.8333.space table is unchanged): the **Fee column is not shown** on phones (the lowest-value one; it is still shown above 640 px) and the **Duration column is not shown below 360 px**; **Amount and State are 64 px, wrap** (`white-space: normal`, `overflow-wrap: anywhere`, `overflow: visible`) onto two lines of 12 px text, so the full State is readable at 320 px (counterpart 122 px at 390 and 320; it keeps its ellipsis). Failed-row colours, the tooltip on the State text, the hidden failure text, the tabs, tiles and source line are untouched. Test: `e2e/mint-detail-audit-split.spec.ts` ("State text of failed rows is not clipped ..." at 640 / 390 / 320, both panels: cell and text not clipped, amount not clipped, 12 px, no page or table scroll); mutation: the old block fails it.

### NUT count, swap duration and State wrap (Task A1, 2026-10-22)

- **Header NUT count = the NUTs tab = the score.** The Mint Detail header tile (`.md-sc-value.green`) used `Object.keys(data.info.nuts).length`, which counted every key (untracked NUTs such as 13, 21, 22 and entries with `supported: false` or null), so it jumped (lekmint: 4 stored, 8 after the live `/v1/info`) while the tab said "4 of 14 known NUTs supported". It is now `supportedNuts.length` once the live data is there (tracked NUTs that `supportedNutKeys` / `isNutSupported` count) and the stored `knownMint.nutCount` (the same rule, `prober.ts`) before. The same one-line cause was in the Add-a-mint preview (`Dashboard.tsx`, "N NUTs"): it now counts `TRACKED_NUT_KEYS.filter(isNutDeclaredSupported)`. Not affected: the mint card, Compare, Stats, the wizard and the tooltips all use the backend `nutCount`. Test: `e2e/mint-detail-nut-count.spec.ts` (declared entries with `supported: false`, null and untracked keys; the probe is held at the mock: header and tab agree before and after it arrives). `mint-detail.spec.ts` now expects 11 for Alpha (12 keys, NUT-13 is not tracked).
- **Swap Duration (cashu.info tables only).** `formatSwapDuration()` (`utils/auditCz.ts`): under 60 s "{n} ms" as before; from 60 s the two biggest units, cut not rounded, a zero part left out: "1 min 2 s", "4 h 48 min", "2 d 3 h", "1 d". Used by `SwapTable` (both directions); the legacy audit.8333.space "Recent swaps" table in `MintDetail.tsx` still prints ms. No swap is counted differently and no score changes. Unit test with the boundaries in `auditCzView.test.ts`; e2e in `mint-detail-audit-split.spec.ts`.
- **State text wraps only at natural points.** `AuditStateText` puts a `<wbr>` after every "_" of the state and the stage ("failed (mint_" / "quote)"), so the browser breaks at the space or after the underscore; `overflow-wrap: anywhere` of Task Z stays as the last resort for a segment that is still wider than the 64 px cell, so the text is never clipped. The Task Z spec checks that no word is split over two lines (a word = characters between spaces/underscores) for a `mint_quote` row at 640, 390 and 320 px; mutation: remove the `<wbr>` and it fails.
- **Duration wraps between its pairs (Task C2, 2026-10-22).** At 640 px and below the Duration cell (fixed 70 px) cut "4 h 48 min" to "4 h 48 ...". `DurationText` (`AuditCzCards.tsx`) wraps each value-and-unit pair in `.audit-dur-pair` (`white-space: nowrap`; the text content is unchanged) and the cell is `white-space: normal; overflow: visible`, so it breaks at the space between pairs ("4 h" / "48 min"), never inside a number or unit and without widening the table. Hidden under 360 px as before. e2e: the Task Z loop of `mint-detail-audit-split.spec.ts` (rows "4 h 48 min" and "2 d 3 h" at 640 / 390 / 320 px: not cut, not outside the cell, no pair split); mutation: the fixed width without `white-space: normal` -> it fails at 640 and 390 px.

### Score placeholder while the 24 h history is missing (Task F3, 2026-10-22)

A mint WITHOUT a stored score (`knownMint.reliabilityScore == null`) gets its score computed in `MintDetail.tsx` (`fallbackScore()`) from the 24 h uptime. That history (`['mint','history-api',url,'24h']`) used to be read as `uptime24hData?.uptimePct ?? 0`, so for a moment the page showed a number computed with uptime 0 (31 in the fixture) and then replaced it (71). Now `reliabilityScore` is `number | null`: `null` while that history has not arrived or its request failed, and every place shows the placeholder instead: `SCORE_PENDING_TEXT` ("—"), `aria-label` "Score not available yet" on a `role="img"` element (`scoreA11y`), the badge `SCORE_PENDING_INFO` ("Not available yet", muted), the empty donut arc (`strokeOpacity 0`, so no round-cap dot), and the Uptime row of the breakdown (`—` / `—/40`, empty bar). The places: the compact tile (`.md-sc-reliability-num`, phones), the Reliability panel gauge (`.gauge-num`), the breakdown dialog hero (`.rb-hero-score`), the History tab's "Average reliability" tile and the "Reliability Score …" line of an unavailable mint. The boxes keep their size (same fonts, same `.gauge-wrap`), checked by comparing their top and height before and after. A mint with a stored score is NOT touched (it shows the stored value at once; its Uptime row still reads the missing history as 0% for a moment, unchanged). Once the history has arrived the score is computed exactly as before (an arrived history with `uptimePct: null` still counts as 0); formulas and methodology are unchanged. Other consumers (MintCard "Reliability n/a", Compare, Tools, Watchlist, Stats) never compute the fallback: they show the stored value or nothing. Pinned by `e2e/mint-detail-score-pending.spec.ts` (held history, failed history, stored score, layout shift and boxes at 390 and 1440); `mint-detail-nutzap.spec.ts` ("without a stored score") waits for the number before reading it.

### Audit deep link (Task Z3, 2026-10-21)

On a phone (stacked layout, 768px and below) the right column (`.md-right`: Units and methods) sits BELOW the tab. While `/api/mints/audit-cz` loaded, the Audit tab was the one-line "Loading audit data…", so the right column was inside the first screen (y 706 of 844 at 390 px) and left it when the audit card (631 px at 768 wide, 763-855 px on phones, both views) arrived: layout shift **0.137** on a `#audit` deep link at 390 x 844 (live minibits answers as fixtures, production build, CDP 150 ms / 1.6 Mbit/s / CPU 4x; identical in 6 delay profiles, with and without throttling, cold and warm service worker), 0.059 on the repo fixture. Only `div.md-right` moved; nothing else shifted, the Overview, History and NUTs deep links were unaffected.

Fix: the placeholder has the class `md-audit-loading` and, in the stacked layout only (`@media (max-width: 768px)` block of `MintDetail.css`), `min-height: 480px`: below the fold of every phone, and smaller than the smallest loaded audit card, so the card never overflows it. Result at 390 x 844: 0.137 -> 0 (live data), 0.059 -> 0.0003 (fixture); 320 px 0; 1440 px unchanged (0.004, the desktop layout is untouched). Cost: a mint WITHOUT any audit data ("No audit data available for this mint.", 96 px card) now shows blank space under the loading line for the load time and its right column then comes up into view: 0.0139 -> 0.0305 at 390 (still below 0.05).

**Not a regression, not fixed (measured, same session):** the Overview of mint.minibits.cash at 390 x 844 is 0.0159 live (3 loads with the Task M method and one session-long load with a 3 s wait, identical, cold and warm cache): the only shift is `.md-desc-row` of the About panel growing when the probe's description arrives. The 0.194 reported by the Task Z2 live check was not reproduced by any method (it equals the History number of Task X); the repo fixture's Overview is 0.0605 at 390 and 0.060 at 1440 for the same About panel (data-dependent, see above).

Test: `e2e/layout-shift-tools-mint.spec.ts` ("#audit deep link at 390px": the right column is below the first screen while audit-cz is held and once loaded, shift below 0.05); mutation: `.md-audit-loading { min-height: 0 }` -> the test fails (right column at 700 px, expected 844 or more).

**Uptime row placeholder (Task D2, 2026-10-22):** the Uptime row of the Reliability breakdown (desktop panel and 390px dialog) shows "—" / "—/40" in `--text3`, with `role="img"` and `aria-label` "Uptime not available yet" (`UPTIME_PENDING_ARIA_LABEL`), while the 24 h history (`uptime24hData`) has not arrived or its request failed — also for a mint WITH a stored score (before, `uptimePct ?? 0` showed a red "0%" and "0/40"). A loaded value, including a real 0%, is shown as before; the computation and colour rules are unchanged. Spec: `e2e/mint-detail-uptime-pending.spec.ts`. The grey source line under the row gains "N checks" when the history arrives and can wrap at 1440px (pre-existing, not changed).

### Change dates where the data lives; the Changes panel is gone (2026-10-25)

- **The History → "Changes" panel (`MintChangeLog`) and its empty line ("No changes to keys, fees or keysets recorded since …") are removed.** The backend change log, the wallet API `changes` / `changedSince` / `changesPending`, the Nostr `mint_last_change` tag and the DMs are unchanged. `useMintChanges(url)` (`/api/mints/changes`) is now read once by Mint Detail (`MintDetailContent`); a failed request simply shows no dates.
- Rules in `src/utils/changeDates.ts` (tests `src/__tests__/changeDates.test.tsx`), small render parts in `components/mint/ChangeDate.tsx` (`ChangeDate`: "<prefix> <short local date>", `title` = local + UTC; `PendingTag`). A confirmed change is dated by the `firstSeenAt` of its new value (owner's decision, 2026-10-25); the confirming observation (`observedAt`, one interval later) is added to the title as ", confirmed <local> (your time) · <UTC>" (`changeMark`). While the keysets load, the Fees and limits placeholder also reserves the dates line (`--md-fl-date-h`, 21 px per unit) once the change data is there.
  - **Keysets card:** active "Active since <date>" (a confirmed `keyset_added` / `keyset_reactivated`, else `keysetsSeen.firstSeenAt` from `mint_keysets`), "Active since before <tracking start>" when it was already there when tracking started. Inactive (behind "Show N inactive keysets"): "<from> – <to>" with `to` = the confirmed `keyset_deactivated`, "before <tracking start> – <to>" when the start predates tracking, "inactive, first seen inactive <date>" without a known deactivation.
  - **Fees and limits:** under each "Input fee · <unit>" row "since <date>" (last confirmed `input_fee_changed` that changed that unit; a merged "multiple changes" day row dates it too), a "Show fee history" toggle listing the previous values ("100 ppk · 0.1 sat per coin · 20 Oct – 23 Oct", the oldest "before <tracking start> – …"), or "unchanged since <tracking start>" when nothing was recorded.
  - **Mint info / About:** Public key "since <date>" only when a `pubkey_changed` exists; MOTD (both the notice and the plain MOTD) "last changed <date>"; Name and Description get the date only in their `title`.
  - **Seen once** (`pending.diff` of the route, never a confirmed date): the dashed muted tag "seen <time ago>, not confirmed yet" in the same places (name / description: in the title). A keyset seen once shows only the tag.
- "View on Nostr" has one rule (`.md-hr-view`: 32 px, padding 6px 12px, 12 px, line height 1, the same on touch; 2026-10-25 the owner found 44 px too big on phones, so on a coarse pointer an invisible `::after` 44 px tall keeps the tap area while the button stays 32 px; up to 640 px it is a real 44 px button as wide as its content, Task B2); it keeps the primary colours. (Copy naddr no longer shares this rule: it is a plain `.doc-copy-btn` under "For developers", Task B2.) Mint Detail says "coins" in UI text (NUT-03 / 07 / 10 descriptions); "proofs" stays for technical text (API docs).
- e2e: `e2e/mint-detail-change-log.spec.ts` (rewritten: no panel on History, the dates, the pending tag, the compact View on Nostr button), `e2e/mint-detail-w5b.spec.ts` (the Signed health record row: only View on Nostr in the main row, Copy naddr under "For developers", the fact line, 390 / 360 / 320 px without overflow). `installApiMocks` answers the route with no changes and `keysetsSeen: []`.

### Archived mints, the h1, bad naddr links, copy-button names (2026-10-25)

- **Archived** (`archived === true` and not online): the card shows an "Archived" pill first in the header slot (`.card-hdr-archived`, `--text2` on `--bg3`, instead of "Degraded"), the status dot title says "Archived"; the list view's status reads "Archived" in `--text3`. Mint Detail shows "Archived" next to the name (`.md-status-inline.archived`, muted dot) and hides "Open in Cashu.me" (adding an archived mint to a wallet is not something to offer). **2026-10-27:** it also hides "Mint QR" (the dialog is "Add … to wallet", same reason; the dialog cannot open either) and the red "Outdated" pill next to the version (the version is the last one reported by a mint that is no longer probed; the version text stays). The Archived pill, Compare, the unavailable block, the score and the History tab stay. A mint that is only offline keeps all three. Test: `e2e/mint-detail-archived-actions.spec.ts` (1280 and 390).
- **One status rule (2026-10-27).** `src/utils/mintStatus.ts` (`mintStatus`, twin of `backend/src/shared/mintStatus.ts`, pinned by `sharedModules.test.ts`) is the wallet API `status` rule: archived, then degraded, then the latest probe. Every status word on the site comes from it through `mintStatusLabel` (`mintFormatting.ts`): `online` "Online", `offline` "Offline", `degraded` **"Degraded"**, `archived` "Archived". Used by the card dot title, the Dashboard list view, the Mint Detail pill (`.md-status-inline.offline.degraded`, `data-status`), Compare (desktop + phone rows), the Payment request inspector and the link preview (`backend/src/og.ts`, was "Degraded"). Why: lnpay was `degraded` in the API but "Offline" on its Mint Detail page, which built the word from `online` only. The one allowed difference: Mint Detail's own live probe is newer than the snapshot, so a successful live probe shows "Online" even while the snapshot still says degraded. Tests: `src/__tests__/mintStatusUnified.test.ts`, `e2e/mint-status-unified.spec.ts`.
- **The h1 is only the mint name.** The header row is `div.md-name` (flex) with `h1.md-name-h1` (inherits the old font, no visual change) followed by the status and badges; before, the h1 contained them and its accessible name read like "21MintOnline…".
- **Low reliability text** (`LOW_RELIABILITY_TEXT` = `color-mix(in srgb, var(--red) 75%, var(--text))`, used by `reliabilityScoreInfo()` and Compare): 5.3:1 on the archived/offline card background (`#322f28`), was 3.96:1 with plain `--red`.
- **`/mint/nostr/:naddr` failures** (`MintNaddr.tsx`): a link that does not decode to a kind-38172 naddr, or whose announcement is missing / has no https `u` tag, shows "Mint link not found" (`.md-not-tracked`, `data-testid="naddr-error"`) with "Browse tracked mints →" and "Add a mint" (opens the Submit dialog on `/`); a relay timeout shows `LoadError` with Retry. It no longer redirects to `/` silently. The decode is synchronous (no relay request for a bad link).
- **Copy buttons** (`CopyTextButton`): `aria-label` is "<visible label>: <what>" (WCAG 2.5.3 label in name), e.g. "Copy URL: mint URL".

### Switched-off NUT-04/05 (`disabled: true`, 2026-10-27)

- A mint that lists NUT-04 (minting) or NUT-05 (melting) in `/v1/info` with `"disabled": true` (Lek: `"4": { "methods": [], "disabled": true }`) has it shown as **disabled, not supported**. Helpers in BOTH `nutSupport` copies (identical code): `isNutDisabled` (only the boolean `true`), `isNutOffered` (declared and not disabled), `offeredNutKeys`, `mintOffersNut`.
- Mint detail: `offeredNuts` / `disabledNuts` next to `supportedNuts` (live `/v1/info`, else the stored `nutsLimits`). The header tile reads e.g. "11 · supported · 2 disabled" (sub-line `supported · N disabled`); the NUTs tab summary "11 of 14 known NUTs supported · 2 disabled"; the grid cards and the NUT modal read "Disabled by operator" from `disabledNuts` (NutsTab no longer takes `liveNuts`). Since methodology 5 the score breakdown NUT row reads the offered count too, "11 / 14 NUTs · 2 disabled", and the stored `nutCount` already leaves switched-off NUTs out (the header no longer subtracts).
- **NUT modal on Mint Detail (N1, 2026-10-28):** under the description a fact line "Offered by X of Y online mints." (`nutOfferBreakdown` in `utils/nutFilters.ts` over the known-mints list the page already has, no new request; the same function and rule as the Stats NUT coverage modal, which shows "X of Y online mints offer this NUT"). It has no link: there is no deep link that opens a NUT modal on `/stats`. The description and spec link are the shared `NutDescription` / `NutSpecLink` (`components/NutSpec.tsx`, text from `NUT_DESCRIPTIONS`, so the Stats modal's description is word for word the one here, while its title still reads `NUT_META`'s `short`). The chip section that was headed "Features" is headed "What this NUT covers". A NUT that is not supported says which fact it is under the description: "Not listed by this mint" (absent from `/v1/info`) or "Listed, marked unsupported by this mint" (`supported: false`); before N1 both only showed the "– Not supported" badge. Nothing is claimed while the mint's NUT data is unknown. Tests: `e2e/mint-detail-nut-modal.spec.ts`.
- **Cashu.me is hidden** when NUT-04 OR NUT-05 is disabled (`walletActionsOff`; adding a mint that does not issue or pay out right now is a dead end). Mint QR stays (the URL is still a fact).
- **Not changed on purpose:** the fallback score, the Score tab NUT row and `nutComponent` still use the declared `supportedNuts` (the backend score counts declared NUTs; changing that needs a methodology bump, reported to the user).
- Tests: `e2e/mint-detail-disabled-nuts.spec.ts` (1280 + 390), `nutFilters.test.ts`, `sharedModules.test.ts`, backend `nutSupport.test.ts`.

### External UI/UX review fixes (2026-11-13)

Source: an external review of the live site dated 2026-11-11. Tests: `e2e/ux-review-1113.spec.ts`, `src/__tests__/uxReview1113.test.ts`.

- **Audit tab, scored line** (`.audit-scored-line`, `data-testid="audit-scored-line"`, above the tiles, only while the Audit part is scored): `auditScoredLine(auditCzTotal, auditCzBlamed)`, "Counted in the Reliability Score: 12 swaps of the last 7 days, none failed because of this mint. The figures below also show older swaps and failures caused elsewhere." The tab shows four different denominators (strip, tiles, tables, breakdown); this sentence says which one the score uses. Per-swap colouring by cause is still not possible (cashu.info gives the attribution as a 7-day total).
- **30-day uptime of a rounded 100 %** (`md-uptime-30d`): `uptime30dOutageNote()` adds " · 1 outage" from the Outages query (same 30-day window) when the whole-number percentage reads 100 and the window had outages. The percentage itself stays a whole number (the API value is unchanged).
- **Reviews tab, logged out:** the button in the panel head reads "Log in to write a review" (`reviews-login-btn`) and dispatches `mintradar:open-login`; logged in it is "Write a review" as before.
- **"Not a tracked mint" / invalid URL:** `.md-header.md-header-bare` (only Back, no card); a second line "Know this mint? Add a mint" navigates to `/` with location state `openAddMint` (the Dashboard's existing hook). Nothing is submitted from the mint page.
- **Header:** the NIP-87 line moved to "Mint info" (see the NIP-87 bullet above).

### UI/UX audit fixes, Mint Detail (2026-11-15)

- **Tab deep links on a hash-only change:** the plain-tab effect (`#overview|#history|#nuts|#audit|#reviews`) re-runs on the router location hash and listens to `hashchange`, so an in-app link or a typed URL that only changes the fragment switches the tab (it used to apply the hash only when the mint URL changed). Tabs still write their hash with `replaceState`.
- **Uptime 24h tile before its query answers:** `uptimeTileText()` (`src/utils/mintDetailFacts.ts`) shows the 24 h uptime of the known-mints list and "loading checks…" while `/api/mints/history?period=24h` is pending, "checks not loaded" (list value kept) when it failed, "no checks yet" for an answer without checks, else "N / M checks" (or "1 check"). It never shows "0 / 0 checks". Sub-line `data-testid="md-uptime-24h-checks"`.
- **Mint QR dialog title** wraps to a second line instead of an ellipsis; **NUT tile descriptions** wrap to at most two lines (line clamp) instead of a one-line ellipsis.
- Tests: `e2e/ux-audit-1115-mint-detail.spec.ts`, `src/__tests__/mintDetailFacts.test.ts` (`uptimeTileText`).

### Grey score for unavailable mints (UX audit, 2026-11-15)

An unavailable mint (offline or archived, score not pending) keeps its last measured Reliability Score, but every place that showed it in the band colour now shows it grey: the summary score tile (`.md-sc-value`), the overview and breakdown donuts (stroke via `scoreTone()`), the band badges (`badgeInfo`: `--text3` text, `--bg3` fill, `--border` outline; `data-testid="md-sc-reliability-badge"` on the mobile badge) and the breakdown hero. The badge text stays the band label; screen readers get " (last measured score)" (`badgeLastNote`, sr-only; no `title` attribute, `tooltipPatterns.test.ts`). Online mints are unchanged. Test: `e2e/ux-audit-1115-dashboard-compare.spec.ts`.

### Mint Detail tweaks (2026-11-15, after the UX audit)

- **"Details ›" of the strip's Reliability Score tile** (`.md-sc-score-link`) only in the mobile panel layout (≤768px); at 769px and up it is `visibility: hidden` (the whole tile opens the breakdown). Visibility, not display: its row keeps the strip's height while the Uptime 24h sub line wraps during "loading checks…", so the strip does not shrink and grow back (`mint-detail-score-pending.spec.ts` (4), CLS ≤ 0.02).
- **"Show my latency"**: the result replaces the label in the SAME button ("Your latency: 312 ms"; an error shows "Unreachable" with the reason in an sr-only span), one line (`white-space: nowrap`), a click measures again; no extra line under the tile any more. The result turns back into "Show my latency" after 5 minutes (`CLIENT_LATENCY_RESULT_MS`, an effect on `clientLatency`; a new measurement restarts it, cleared on unmount). To fit "Your latency: 1387 ms" on the button's line the Latency column is wider (≥1200px: `0.9fr 1.55fr 0.95fr 1.1fr 0.8fr 1.05fr`; 769–1199px: middle column 1.25fr) and below 375px the button has 3px padding and the tile 10/8px side padding (12px text floor kept).
- **NIP-87 row**: no " · stored when first seen" (found) and no " · checked {time}" (not found).
- Tests: `e2e/mint-detail-tweaks-1115.spec.ts` (strip height, button top and height unchanged after a four-digit result at 1440/1200/1024/769/390/320px; result inside its tile; the 5-minute revert with `page.clock`; NIP-87 texts; uses `bypassCSP` because the dev CSP has `connect-src 'self'`), `src/__tests__/nip87Texts.test.ts`.

### Uptime 24h 30-day line on one line (2026-11-16)

After #211 widened the Latency column, "30 days 100% · 2 outages" wrapped at 1200px and up. The ≥1200px grid is now `0.85fr 1.55fr 1.1fr 1.1fr 0.75fr 1fr` (Uptime 24h 1.1fr, was 0.95fr; Score, NUTs and rating give the room; Latency keeps 1.55fr for "Your latency: 1387 ms"). The outage note is a `white-space: nowrap` span (`.md-uptime-30d-note`): on phones below ~390px, where the line cannot fit half the strip at the 12px text floor, it moves to the next line whole. Spec: `e2e/mint-detail-uptime-30d-line.spec.ts` (one line at 769-1600px and 390-430px with 2 and 12 outages, Version on one line, nothing clipped; unbroken note at 320-375px).

### Mint card, 2026-11-19 redesign (phase 3)

`MintCard.tsx` (Home and Watchlist), styles in the last block of `Dashboard.css`, approved mockup
`~/Claude/refs/mintradar-redesign-1118/mints.html`:
- **Row 1:** icon (36px) | name with the **watch star right after it** (owner, 2026-11-18; it was next to Compare), host
  line under it | the Reliability Score as a condensed 44px readout in its band colour (>= 70 green, >= 40 amber, below
  red, muted when offline) and one word under it: High / Moderate / Low (also when offline: the state is said once, in
  the foot), "No score yet" without a score (the number is then "–").
- **Badges** (Archived / New, Test mint, Same op) sit in the foot, so a badge never makes one card taller than the next.
  No Degraded badge: the foot's state word says it (red, bold). The SAT / LN / "up 24h" / "77% up 30d" chips are gone:
  units and Lightning are text in the foot, uptime is the bars and the Uptime 30 d fact (ochre below the recommendation
  limit, `data-testid="card-uptime-30d"`). Since 2026-11-22 (owner) the card shows the last 24 hours instead: 24 hourly
  bars and "Uptime 24 h" (`card-uptime-24h`); see `stats-dashboard-watchlist-ui.md`, "Follow-ups (2026-11-22)".
- **30 daily bars** (`components/mint/UptimeBars.tsx`, helpers `utils/uptimeBars.ts`): quiet green for a day >= 99.5 %,
  amber >= 95 %, red below (drawn as tall as the uptime, at least a stub), a faint stub for a day without probes; one
  entrance animation (off with reduced motion); `role="img"` with a one-sentence summary. Hidden without `uptimeDaily30`.
  **Hourly bars on the cards have readouts (2026-11-25, owner):** hover (mouse) or tap / slide (touch) shows "14:00–15:00 UTC · 99.5% uptime" (`uptimeHourReadouts()` in `utils/uptimeBars.ts`, last bar "Now, HH:00 UTC"). `.card-trace` sits at `z-index: 1` above the stretched card link, so a tap on the bars opens the readout, not the mint; the rest of the card still navigates.
  The lower block (bars, facts, foot) is pinned to the card's bottom (`.card-lower`, `margin-top: auto`), and the foot is
  43px high with or without the Compare button (offline cards have none), so every card of a grid is one height
  (`e2e/mint-card-units-and-metrics.spec.ts`).
- **Facts** (`dl.card-facts`): Latency (or "Last seen" for an offline mint), Uptime 30 d, Reviews (★ rating (count),
  the surge flag, or "None yet").
- **Foot:** status dot + word (`.card-state-word`; the dot has no `title` any more), badges, units and Lightning
  ("sat, usd, Lightning"), Compare (an icon button) on the right.

### Mint Detail header, strip and 30 days, 2026-11-19 redesign (phase 4a)

Approved mockup `~/Claude/refs/mintradar-redesign-1118/mint.html`; styles in the "phase 4a" block at the end of
`MintDetail.css` (scoped to `.md-dh`, `.md-strip`, `.md-trace`; the legacy header and strip rules were removed, 126 of them).
- **Header (`.md-header.md-dh`):** Back (text link look) on its own row; icon fixed 64px (48px on phones; it was sized from
  the name block with `useElementHeight`, which is removed); name, state word and the **watch star right after them**
  (owner, 2026-11-18; `.md-dh-star`, it was `.md-watch-star-hero` in the top-right corner), New / Test mint badges; the
  shareable URL and "First seen" under it; Mint QR, Open in Cashu.me, Compare at the page's right edge (under the name on
  phones, "Cashu.me" there). DOM and Tab order: Back, star, URL, actions.
- **Strip (`.md-summary.md-strip`):** five figures in one frame with thin rules: Reliability Score (the condensed readout, the
  sentence "<band>. Operational health, not solvency." and a "How it is made" button that opens the breakdown dialog, at
  every width; the sentence keeps its shape while the score is pending, so the tile does not grow when it arrives),
  Latency ("From Nuremberg", `latencyCaption()`, and the "Show my latency" button), Uptime 24h, Community rating, Software
  (`.md-sc-software`: "<n> NUTs" with the count in `.md-sc-nut-count`, the version, Outdated, "<n> disabled" in
  `.md-sc-nut-disabled`). The phone donut tile (`.md-sc-reliability`) and the separate Version and NUTs tiles are gone.
  Phones: the score spans the first row (number left, words right), then 2 x 2. Every figure has one line box (`height:
  1.1em`) so "—" and "50 ms" are the same height.
- **Last 30 days (`.md-trace`):** the 30 daily bars wide (`UptimeBars variant="wide"`, same data as the cards), the 30-day
  figure as "<pct>% uptime, <n> outages" beside the heading (`data-testid="md-uptime-30d"`; it was in the Uptime tile), a
  date scale (29 days ago … Today). Hidden without `uptimeDaily30`.
  **Day readout (owner, 2026-11-20):** with a mouse, hovering a bar shows one line above it, "18 Nov  97.9% uptime, down
  30 min" (`uptimeDayReadouts()` in `utils/uptimeBars.ts`: the day's uptime from `uptimeDaily30`, the time down from the
  /api/mints/outages list cut at midnight UTC, "in N outages" when several, ", still down" for an ongoing one; "No checks
  this day" for a null day; the last bar is "Today, <date>"). The day is picked from the x position, so gaps count. Pinned
  to the panel edge for the first and last three bars; the hovered bar gets an outline. Mouse only (`pointerType`), not on
  the cards (they are links) and not on touch; `aria-hidden`, the summary sentence stays the accessible name.
  Spec: `e2e/mint-detail-day-readout.spec.ts`.
  **Outage day opens History (owner, 2026-11-26):** a bar whose UTC day has an outage (`outageDays()`) is clickable:
  the readout adds "Click to see it in History" (mouse) and a click opens the History tab with that day's outages marked
  in "What happened" (`.md-ev-focus`, `data-focus`, red wash + red left rule) and scrolled into view. On touch the first
  tap shows the readout with "Tap again to see it in History", a second tap on the same bar opens it. The mark fades
  after 4 s (`HISTORY_FOCUS_MS` in MintDetail, 0.6 s transition, none under reduced motion) and is cleared at once when
  another tab is picked. The readout (any bar) is centred on its bar and clamped to the bars' box by measurement
  (`useLayoutEffect` in `UptimeBars`), never wider than the box (the hint wraps onto a second line on phones): with the
  hint it stuck out of the panel near the right edge. Spec: `e2e/ui-followups-1126.spec.ts`.
- **Tabs:** on phones (<=768px) the five tabs are equal grid columns, no sideways scroll (owner, 2026-11-18); 13px below 375px.
- The Overview sidebar (gauge, breakdown, units, keysets) is unchanged in 4a; phase 4b replaces it.

### Mint Detail Overview, 2026-11-19 redesign (phase 4b)

Styles in the "phase 4b" block of `MintDetail.css`.
- **Side column on Overview only** (`.md-body-overview`, `activeTab === 'overview'`); the other tabs are one full-width
  column. On phones the side column follows the main panel (it used to be hidden there).
- **Left:** ONE panel; About, Mint info, Network and Get in touch are sections divided by a rule (`.md-panel` inside
  `.md-body-overview .md-left` lose their own frame). Values in the text face; the mono face only for code (`.md-info-code`:
  version, IP; the public key keeps its own). The MOTD alert title reads "Message from the operator" (was "Operator notice").
- **"How the <score> is made"** (`.md-reliability-panel`): title, "Methodology version N", a "Methodology" link, then the
  five breakdown rows with their sources (and the limited-data / last-score / new-mint notes). No gauge and no band badge:
  the score and "<band>. Operational health, not solvency." are in the strip only.
- **Units and methods** is a table (`.md-methods-table`): Unit (`.unit-badge`) | Deposit | Withdraw, methods by
  `methodsCell()` (shared with Compare; "Disabled by the mint", "None declared") with `methodDisplayText()` ("On-chain"),
  and a line pointing to the NUTs tab for limits and fees. The bolt11 / onchain chips are gone.
- **Keysets** are in the Overview side column at every width; the NUTs tab's phone copy (`.md-keysets-at-nuts`) is gone.

### Mint Detail History, 2026-11-19 redesign (phase 4c)

`mintDetail/HistoryTab.tsx`, helpers in `utils/historyTimeline.ts` (unit test `historyTimeline.test.ts`), styles in the
"phase 4c" block of `MintDetail.css`.
- **Period switch** (24h / 7d / 30d / 90d) heads the tab (its intro sentence "The figures and the chart cover the period
  you pick. …" was removed 2026-11-22, owner); the **metric switch** (Latency / Uptime /
  Score) sits in the chart panel's head ("Latency, 7 days", "From Nuremberg.").
- **Four figures in one frame** (`.md-hist-summary.md-hist-figs`): average latency, average uptime, average reliability
  (band word under it), outages in 30 days (`data-testid="outage-tile-count"`, label `outagesCountLabel(count)`). The line
  under latency and uptime is a sentence against the period before (`compareSentence`: "35 ms faster than the 7 days
  before", "Same as …", "Not enough history to compare yet"); the "+N vs prev period" text is gone. The outage line is
  `outageFigureNote`: "Down for … now" while an outage is ongoing (NEVER a time since the last outage, the old "2m" bug),
  else the mean time to recover, "(longest …)" when there were several, and how long ago the last one was.
- **Chart** at full width, 220px tall; on phones (<=640px) every second X label (`narrow`), seven dates ran together.
- **What happened** (`.md-events`): the outages of the last 30 days and all software changes on one timeline, newest
  first (`buildHistoryEvents`): "Not answering for 10 min" (+ "so far" while ongoing, the start time, the stored last
  error on the ongoing outage only), "Updated cdk-mintd 0.17.7 to 0.18.3", "Switched software from Nutshell 0.20.3 to
  cdk-mintd 0.17.2" (the part before "/" changed), "First seen running …". The Outages tiles, the outage details table and
  the Version history table are gone (`outageTiles` / `outageErrorCell` removed).

### Mint Detail NUTs, 2026-11-19 redesign (phase 4d)

`mintDetail/NutsTab.tsx`, styles in the "phase 4d" block of `MintDetail.css`.
- **Supported NUTs** (left; "Supported features" until 2026-11-28): the 14 tracked NUTs in four groups (`NUT_GROUPS` in `mintDetail/nutCatalog.ts`:
  Deposits and payments, Safety and privacy, Locked tokens, Wallet experience; `nutGroups.test.ts` pins that they cover
  `TRACKED_NUTS` exactly once). A row (`.nut-card.nut-row`, still opens the NUT dialog) is the tag, a plain name with one
  sentence, and the state word "Supported" / "Disabled by operator" / "Not supported" (an unsupported name is one step
  dimmer, >= 4.5:1). The summary line under the title is only "<n> of the 14 NUTs we track" (owner, 2026-11-28: no source, no
  switched-off count, no nutzap sentence; the rows show "Disabled by operator").
- **Side column:** Fees and limits first (`MintFeesLimits`; the limits are now a table method | Deposit | Withdrawal from
  `limitTable()` in `utils/feesLimits.ts`: "1 to 1,000,000", "from 1", "up to …", "no limits declared", "—" where a side
  does not offer the method, "Disabled by the mint"; Compare keeps `limitRows`), then **What works with this mint**:
  Nutzaps (NIP-61) (NUT-07, 10, 11, 12), Restore from seed (NUT-09), Live updates (NUT-17), Pay one invoice from several
  mints (NUT-15), each "Yes, …" / "No, …" (the NUT-09 backup sentence under it was removed 2026-11-28). The "Backup supported" pill and the icon grid
  are gone. Phones (<=860px): one column.

### Mint Detail Audit, 2026-11-19 redesign (phase 4e)

`mintDetail/AuditTab.tsx`, `components/AuditCzCards.tsx`, styles in the "phase 4e" block of `MintDetail.css`.
- **Verdict panel** (`.md-audit-collapsible`, the "Audit stats · via cashu.info ⓘ · synced …" header unchanged): the big
  number of failures cashu.info puts on this mint (`.au-headline-n`, `data-testid="audit-verdict-n"`, red when above 0;
  its `aria-label` is the whole headline `auditVerdictHeadline()`) BESIDE its words (`auditVerdictSentence()`: "failures
  caused by this mint in 126 swaps over 7 days"), on phones too (owner, 2026-11-18); `AUDIT_SCORE_HINT` now reads "The
  Reliability Score counts only the failures cashu.info puts on this mint. A payment that fails somewhere else on
  Lightning is not held against it."; then the bar and its legend.
- **Four figures in one frame** (`.au-figures`): deposits, withdrawals, success rate, average swap time; one row above
  900px, 2 x 2 below; the numbers in the condensed readout face. Below 400px the tiles pad less and the labels wrap.
- **Swaps per day** (only when a stored day has swaps) beside **How the auditor tests**: a fixed sentence of what we
  know of cashu.info's method (test deposits and withdrawals over Lightning, only failures cashu.info puts on the mint
  count, attempts it stops before sending are not swaps; same facts as `scoring-and-probing.md`, nothing about amounts or
  frequency, which we do not know) and "Data from cashu.info, synced … Open this mint on cashu.info" (the old "Open on
  cashu.info →" link).
  **Column readout (owner, 2026-11-26):** in Swaps per day and Swaps per week, hovering a column (mouse), tapping it
  (touch) or focusing it (keyboard, each column is a tab stop) shows its date and figures above it (`.au-day-tip`,
  `data-testid="audit-day-readout"`, aria-hidden: the column's aria-label says the same) and dims the other columns. A tap
  elsewhere, a second tap on the column or Escape closes it. Spec: `e2e/ui-followups-1126.spec.ts`.
- **Recent swaps** in its own panel; the Result is text, not a chip: "Succeeded" for cashu.info's OK, any other state in
  the source's words (amber), neutral rows muted. The whole tab is `.md-audit` (one grid column `minmax(0, 1fr)`, so the
  swap table never widens the page).

### Mint Detail Reviews, 2026-11-19 redesign (phase 4f)

`mintDetail/ReviewsTab.tsx`, styles in the "phase 4f" block of `MintDetail.css`.
- **Summary** (`.md-rv-sum`, left; above the list below 1100px): the average as a readout and stars, "<n> reviews, <n>
  with a rating", one bar per star 5 to 1 (`summary` prop from MintDetail: the strip's `tileAvgRating` /
  `tileReviewCount` and the counted ratings, operator reviews not counted), the visible NIP-87 sentence "Reviews are
  signed Nostr events (NIP-87): you can check who wrote one and that nobody changed it, not that it is true." followed
  by `REVIEWS_NIP87_TEXT` (it was a tooltip), the operator note, and the full-width copper "Write a review" / "Log in
  to write a review" button (`.reviews-write-btn`, `data-testid="reviews-login-btn"` logged out).
- **List** (`.md-rv-list`): one switch "All N / 5 stars N / Critical N" (`.reviews-filter-chip`, `aria-pressed`) and a
  check box "Hide anonymous (N)" (`.md-rv-toggle`; it was a chip); review rows with stars and date on one line, the
  comment at 16px, "Rated without a comment." (`.review-no-comment`, not a `.review-comment`) for a rating without
  text; the pager is "Page N of M" between two arrows (`.reviews-page-of`; `reviewPageList` removed).

### Learn index and article, 2026-11-19 redesign (phase 6b)

Supersedes "Learn index cards" above. `Learn.tsx` / `Learn.css`, `LearnModule.tsx` / `LearnModule.css`, mockups
`learn.html` and `learn-module.html` (approved with their content changes).
- **Index:** the five modules are an ordered list (`.learn-mod`, a real sequence, so the big condensed number means
  something): number | title (the row's one link, stretched over it) + summary + "Read module N" (copper) | "N min". Beside
  it (below 860px under it) **The short version**: three sentences for a reader who will not take the course. The page
  description says "Five short modules, about N minutes in all" (summed from `readingMinutes`). The module icons
  (`LearnIcons.tsx`) are gone.
- **Texts:** module titles in sentence case ("Cashu basics", "Understanding the risks", "How to choose a Cashu mint",
  "Getting started with a wallet", "Safe habits"; `LEARN_MODULES` and each module's h1), the summaries rewritten without
  dashes, and Module 1 edited as in the mockup (commas instead of dashes, "bitcoin" for the currency, the numbered steps as
  a four-part strip `.learn-flow`; `TokenFlowDiagram.tsx` removed). Module 1 is now 2 minutes (`learnReadingTime.test`).
  Modules 2 to 5 keep their wording (their dashes were not part of the approved mockup).
- **Article:** 17px, line height 1.62, column at most 68ch (16px on phones), "Module N of 5, M minutes" above the title,
  "← All modules" (it was "← Back to Learn"), "Previous, module N" / "Next, module N" in the footer, and the Key takeaway
  in sentence case with a 20px sentence (`KeyTakeaway.css`).

### Mint Detail, 2026-11-19 mockup alignment (owner: "not everything looks like the design; the buttons as in the design")

Blocks "Mockup alignment, 2026-11-19" at the end of `MintDetail.css`; `mint.html` of the approved mockups.
- **Header:** "‹ All mints" is a link to `/` (it was "← Back" through the history; since 2026-12-01 a mint opened from Stats shows "‹ Stats" instead, see `stats-dashboard-watchlist-ui.md`, D1); the three actions are 36 px outlined
  buttons with 16 px lucide icons (Mint QR, Open in Cashu.me, Compare; icons hidden below 420 px as before); the watch
  star is an outlined 36 px icon button; the URL shows without its scheme with a copy icon (the click still copies the
  share link); `firstSeenLabel` reads "First seen by MintRadar in June 2026" (full month).
- **Strip:** the score sentence uses the band word alone, "High. Operational health, not solvency." (owner; one line from 1280 px; while pending "Pending. …", same length so nothing moves); the whole value in one size ("50 ms", "11 NUTs"); "Show my latency" is a text link on its own line (the
  result replaces it in place).
- **Overview:** the operator message is one ochre line with a left rule ("Message from the operator: …"); the
  descriptions have no labels (`.md-about-lede`, `.md-about-more`); Mint info drops "Name" unless the mint's own name
  differs from the heading, and "Discovered" + "Nostr announcement" are one row "Found through"; Server time reads "in
  sync with ours"; ToS "Read the terms"; Network rows "IP address", "Hosting network"; Units and methods headers
  "Mint (deposit)" / "Melt (withdraw)" and methods in words (`methodPlainText`: bolt11 → Lightning); keyset rows are flat
  with an outlined Active / Inactive tag on the id line.
- **History:** period "24 h / 7 days / 30 days / 90 days"; the score figure is "Average Reliability Score" with "Lowest N,
  highest M" from the chart points; axis ticks "60 ms" in the text face.
- **Segmented controls** (period, metric, review filter, audit swap filter): a frame, 36 px options, the chosen one a
  step lighter with a copper line under it.
- **NUTs:** "Fees and limits" says "Per payment, in sat." under its title; `limitTable` labels methods in words and adds
  the unit only when there are several; the input fee rows sit under the limits table.
- **Audit:** readout figures without the mini bars, swaps per day with the count and weekday under each bar, the swap
  filter beside "Recent swaps" (desktop).
- **Reviews:** the three actions under the text at the left; the pager is two outlined 36 px buttons.
- Not changed on purpose: the Audit "Audit stats · via cashu.info · synced" header (40+ spec checks), "View on Nostr" as
  a 32 px button (its geometry is pinned in `changeDates.test.tsx`), the score part rows' wording (shared with the "How it
  is made" dialog), the coloured review avatars (the palette is a tested feature).

#### Follow-ups of 2026-11-20 (owner)
- "What happened" marks by kind, never copper (copper = clickable): outage red (ongoing with a halo), update a grey ring
  (green, `--green-bright`, since 2026-11-22, owner),
  switch of software a grey dot, first sighting a small faint dot (`.md-ev-update` / `.md-ev-switch` / `.md-ev-first`).
- Audit: the "How the auditor tests" panel is gone (it repeated the verdict's sentence); its source line "Data from
  cashu.info, synced … Open this mint on cashu.info" sits under the verdict (`.md-audit-src`); swaps per day takes the row.
- The header action icons show on phones too (they were hidden below 420 px); tighter padding up to 640 px.

### UI/UX report fixes (2026-11-22)
- 30-day uptime is shown with one decimal from `uptimePct30dExact`, rounded **down** (`uptime30dShown`,
  `formatUptime30d` in `mintFormatting.ts`), so 99.96 % reads "99.9%", never "100%"; only an exact 100 reads "100%".
  Same on the card, the list view and the detail "Last 30 days" line; the outage note shows from 99.5 % up.
- History: the outage line reads ", the last one 15 days ago" (`roughAgo`, `historyTimeline.ts`).
- Audit (cashu.info) failed rows name the step in plain words: "failed at swap / deposit invoice / issuing coins /
  Lightning quote / Lightning payment" (`AUDIT_CZ_STAGE_TEXT`, `auditCz.ts`).
- NUT names come from one list, `NUT_NAMES` (`constants/nuts.ts`), used by the card chips, the NUTs tab and the groups.
- The score formula tooltip lists the parts in the order Uptime, Audit, NUT support, Version, Contact.
- An unavailable mint without contacts says "This mint lists no contact."

### UI/UX report fixes, Mint Detail and layout (2026-11-22)
- **M4:** Audit (cashu.info) swap chips: at ≤420px the visible labels read "All · In · Out · Failed".
  - This is done with `data-short` + `::before`; the text content and accessible name are unchanged.
- **M5:** when a URL has a tab hash (`#reviews`, `#audit`, …; not `#overview`), the tabs are scrolled up under the navbar (`scrollTabsIntoView`).
  - The offset is the `.navbar` height (57px by default).
  - It only scrolls when the tabs sit below the upper three quarters of the screen, which in practice means a phone (header and figures fill the first screen). On a desktop nothing moves.
  - It waits (fix of 2026-11-22, same day) while the tab shows "Loading …", and then until the page has not resized for 250ms, capped at 2.5s (`scrollTabsWhenSettled`), so content that arrives later does not shift the screen (`layout-shift-tools-mint` #audit).
  - Any input before that cancels it (pointer, key, wheel, touch, scroll, focus, click; `onFirstInput`), so the page never moves under the visitor, e.g. while a tooltip is open.
  - The first version scrolled in a frame that a second render cancelled, so it never ran.
  - Pinned by `e2e/mint-detail-hash-scroll.spec.ts`.
- **M8:** the "not tracked" header back link is auto-sized and does not wrap. A long URL in `code` wraps inside the box.
- **M9:** the History chart X axis has 12px right padding on narrow screens, so the last date is not cut.
- **D3:** "Log in with Nostr" in the reviews box and the watch-login modal is a filled copper button.
- **D5:** every "All mints" / "All modules" back link is one component, `BackLink` (chevron + label).
- **N1:** on touch screens, a tap on the 30-day uptime bars (Mint Detail, where readouts exist) shows the day's readout, and sliding moves it.
  - It closes after 4s or on a tap outside. `touch-action: pan-y` is set, so vertical scrolling still works. Mouse behaviour is unchanged.
- **N5:** "Browse tracked mints →" and "Add a mint" on a not-tracked mint are router links. "Add a mint" opens the add dialog via `state.openAddMint`.

### Review fixes (2026-11-27)

From the live-site review of 2026-11-27 (ids as in that report):
- **P-A:** the hour labels of the home cards' readouts are plain arithmetic and the day labels use one module-level
  `Intl.DateTimeFormat` (`utils/uptimeBars.ts`): a new formatter per bar per card was ~600 ms of main thread on a phone
  (home TBT 1.6-2.1 s -> 0.85-0.9 s, Lighthouse mobile on a local build).
- **N1:** "How the N is made", Uptime row: the 30-day figure is `uptimeInputs.uptime30dExactPct` cut down to one decimal
  (`uptime30dShown` + `formatUptime30d`), the same as the "Last 30 days" panel (99.96 reads 99.9, never a rounded 100 next
  to a panel that says 99.9). The row's tooltip uses the same figure. Older records without the exact share fall back to
  `uptime30dPct`.
- **N5, unavailable mint:** the contact bullet says "This mint listed a contact at its last check; MintRadar has no copy of
  it." when the stored score counted a contact whose text is not stored (`contactSentence(contacts, listedAtLastCheck)`;
  it said "lists no contact" next to "Contact: Listed at last check"). A 30-day share below 50 % is red
  (`uptime30dColor`), 0 reads "0" (`formatUptime30d`). The IP row of an offline mint without an address says
  "Not resolved" (was "Offline"). An archived mint has no "Show my latency" button.
- **N6:** a Nostr contact that is not a key (`njumpProfileUrl` gives no link; Minibits lists the placeholder "npub…") shows
  "· format not recognised" (the Contact checks line's own words) and no copy button.
- **D-D:** "migrat" is no longer an alert word of the operator message (`isMotdAlert`): a lone "migrated" sat in the
  ochre warning frame without saying where to; "moved to" / "new url" still match, "closing" and "withdraw" were added.
  The Audit tab says "synced just now" under a minute (was "synced 0s ago"). The breakdown's long audit window reads
  "6 / 20 in 14 days" (was "6 / 20 · 14d").
- **D-C:** the History chart's X axis has 12px right padding at every width (the last date was cut on the desktop too).
- **A2:** NUTs tab rows have no `aria-label`; their name is their text, so a screen reader hears "Supported" /
  "Not supported".
- **G-B:** monogram initials come from the mint's name when it has a usable one (`mintFaviconInitials(url, name)`:
  generic words mint/cashu/ecash/the skipped, a capital inside a word starts a new word: "Kinda Reckless Mint" KR,
  "WesternBTC Cashu mint" WB); no name, a host-like name or only generic words fall back to the hostname as before.
  `MintFavicon` takes an optional `name`.
- **G-A:** the card's data labels ("Latency", "Uptime 24 h", "Reviews"), the review count and the foot line are 13px
  (`--fs-label`); "24 h" / "Now" and the chips stay 12px.
- **G-D:** the 30 daily bars also sit in the Compare table's "Uptime 30d" cell (desktop and phone), without the rise
  animation.
- **Compare "Uptime 30d" (follow-up, 2026-11-27):** the figure, the Best tag and the "Only differences" key use
  `uptime30dShown(uptimePct30dExact, uptimePct30d)` + `formatUptime30d`, like the cards and Mint Detail (it showed a rounded
  100 % next to yellow days). `e2e/compare-best-tag.spec.ts` sets both fields in its fixture.
- **Keyset row, variant A (owner, 2026-11-27; mockup `~/Claude/refs/mintradar-keyset-mockup-1127/`):** line 1 = state dot
  (filled `--accent` = active, ring = inactive; the word "Active" / "Inactive" is in an sr-only span) + unit (14.5px, 600)
  + the input fee in words on the right (`keysetFeeText`: "No input fee", "0.1 sat per coin", "0.25 cents per coin"; the ⓘ
  keeps `KEYSET_FEE_TEXT`); line 2, indented 16px = id + copy button + period on the right ("since 20 Oct" — the dot
  already says active — "20 Oct – 3 Nov", "inactive by 20 Oct" for one already inactive when first seen, "expires 4 Dec" in amber
  when under 30 days). The outlined "Active" badge and the
  loose "sat free" spans are gone. Classes `.md-ks-top`, `.md-ks-bot`, `.md-ks-dot`, `.md-ks-unit`, `.md-ks-fee`.
- **Get in touch (owner, 2026-11-27):** the muted "Profile NIP-05 · not verified" line (and `useMintOperatorNip05`, a relay
  lookup of the announcing account's kind 0) and the "Contact checks" line under the contacts are gone. The checks' facts
  (`contactChecksLine` / `contactChecksText`, wording unchanged) follow the explanation in the ⓘ of the Contact row of
  "How the N is made". The panel renders only with an email / Twitter / Nostr contact or "Contacts not saved yet".
  Spec: `e2e/mint-detail-contact-checks.spec.ts` (rewritten); `mint-detail-nip05-line.spec.ts` was removed.


### Mint QR dialog, 2026-11-28 (approved mockup `~/Claude/refs/mintradar-compare-mockup-1128`, desktop variant)

The trigger stays "Mint QR" (owner). The dialog (`.qr-modal`, 400 px), desktop order: header (icon, "Add to
wallet", mint name, close), then, only for a test mint or a mint that did not answer its last check, one amber sentence
(`.qr-modal-warn`, `data-testid="qr-modal-warn"`: "Test mint: its ecash has no value." / "This mint did not answer its
last check."), the 240 px code, "Scan with any Cashu wallet app", the URL as plain text in a box and under it one
full-width copper button "Copy mint URL" (`.qr-modal-copy`, "Copied" with a check for 2 s). Phones (<= 767 px, the
mockup's phone variant, owner): the same elements reordered with `order` (header, amber line, address, Copy mint URL,
then a 200 px code with "Scan from another phone"), since a phone cannot scan its own screen. The white frame has no padding
of its own: the white around the code is exactly the standard 4-module quiet zone the SVG draws (the owner asked whether
there was too much white; the extra 8 px are gone). Tests: `e2e/addmint-qr-polish.spec.ts` ("Mint QR dialog"),
`e2e/copy-buttons.spec.ts`, `e2e/mint-detail-qr-warn.spec.ts`.

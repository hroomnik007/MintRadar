# MintRadar — MintCard, badges, Mint Detail UI, mint-formatting helpers

> Current state, grouped by component. History and superseded layouts: `docs/claude/archive/card-and-mint-detail-ui.md`
> (do not read it for current rules). References like "see X below" may point into another docs/claude file; the map is
> the index in CLAUDE.md. Approved mockups of the 2026-11-19 redesign: `~/Claude/refs/mintradar-redesign-1118/`
> (`mints.html`, `mint.html`, `learn.html`, `learn-module.html`).

## Shared mint-formatting helpers (`src/utils/mintFormatting.ts`)

Pure, side-effect-free, unit-tested (`src/__tests__/mintFormatting.test.ts`). Import from here instead of re-inlining:
several of these exist because the same logic had drifted across components.

- **`mintHostname(url)`**: `new URL(url).hostname`, or the raw string if unparsable.
- **`displayName({ name, url })`**: the title on cards, in the Name sort, the Compare picker and on the Stats page (Most
  Reliable, Reliability Score Movers, software drilldown, geo modal, NUT-support modal). Steps: trim → strip **one** pair
  of wrapping `"`/`'` quotes → if empty or in `GENERIC_NAME_DENYLIST` (`cashu`, `cashu mint`, `mint`, case-insensitive)
  return the hostname → **suffix-collision guard:** if the name is a parent-domain suffix of the host (`host === name` or
  `host.endsWith('.' + name)`) return the full hostname (so `bitcoin.aleafnd.org` and `btc.aleafnd.org` do not both read
  `aleafnd.org`). `"Cashu test mint"` is deliberately NOT denylisted (a real known test mint, kept verbatim).
- **Mint names: cleaning and the hidden list.** A mint's `name` is untrusted text from its own `/v1/info`, so what we SHOW
  is cleaned; stored database values are never changed.
  `cleanMintName(raw, url)` (`backend/src/shared/cleanMintName.ts`, identical frontend copy `src/utils/cleanMintName.ts`,
  pinned by `sharedModules.test.ts`): NFC; removes control characters, zero-width/invisible characters (ZWSP, ZWNJ, ZWJ,
  word joiner, BOM, soft hyphen, blank fillers), bidi marks/overrides/isolates, tag characters and variation-selector abuse
  (one U+FE0E/FE0F straight after a visible character is kept); collapses whitespace; caps any run of more than 3
  consecutive emoji at 3; caps the name at 48 grapheme clusters (`Intl.Segmenter`, ending in `…`); nothing left -> the
  hostname. `cleanMintNameDetailed` also returns `full` (the control-cleaned name) only when the shown name was truncated
  or emoji-capped: that is the card/hero `title` tooltip (`KnownMint.nameFull`). Normal, CJK, accented and punctuation
  names are unchanged. (ZWJ is stripped, so a family emoji splits into its members; ZWNJ-dependent scripts lose the joiner.)
  **Backend boundary** (`backend/src/mintNames.ts`, `publicMintName()` / `publicMintNameOrHost()`): `/api/mints/known`
  (`name`, `nameFull`), `/api/mint/probe` (`info.name`), `/api/mint/submit` and `/api/mints/discover` (`name`,
  `aliasOf[].name`), `/api/stats` `top5ByReliabilityScore`, `/api/stats/reliability-movers`, the audit-cz swap counterpart
  `otherMintName`, and the bot OG HTML (`og.ts`). Not affected: the sitemap (URLs only), notification DMs (hostname only).
  `name: null` from the API means "show the hostname" (hidden list, or nothing displayable) and the frontend
  `displayName()` then falls back to it with no duplicate host line.
  **Hidden list:** `backend/src/data/hiddenMintNames.json`, `[{ "url": "https://host", "reason": "short" }]` (validated at
  startup by `loadHiddenMintNames`: invalid entries ignored with a warning, max 200, url normalised like `normalizeUrl`).
  A listed mint shows only its hostname everywhere above; its raw name is never sent, not even as a tooltip. Seeded with
  `https://mint.sortug.com` ("vulgar name; reported by a reviewer"). **To add a name:** criteria are slurs, sexual
  vulgarity or spam; add one entry with a one-line reason, commit, deploy the backend (the file is compiled into
  `dist/data`, so a Docker rebuild is needed).
  **Frontend:** `displayName()` runs the same cleaning on whatever it is given; Submit preview cleans the live probe name.
  Mint Detail rule: a TRACKED mint uses only the known-mint name (`knownMint.name`, null -> hostname) for hero, document
  title/description and the "Name" info row, so the live probe's raw name can never override it; a mint with no tracked
  row would use the live name cleaned client-side (in practice the route resolves only tracked mints).
- **`mintFaviconInitials(url, name)`**: the 2-letter monogram of a mint with no icon. From the mint's name when it has a
  usable one: generic words mint/cashu/ecash/the are skipped, a capital inside a word starts a new word ("Kinda Reckless
  Mint" KR, "WesternBTC Cashu mint" WB). No name, a host-like name or only generic words fall back to the hostname, after
  stripping a leading `www.` and/or `mint.` (case-insensitive, both if stacked), so `mint.example.com` and `example.com`
  do not both render `MI`. `MintFavicon` takes an optional `name`.
- **`cardReliabilityLabel(score)`** → `"Reliability <n>"` (word + number, never a bare `NN%`), `"Reliability n/a"` for
  null/undefined. Used by the Best Mint wizard result rows and the Payment request inspector (the card itself shows the
  condensed readout, see "Mint card").
- **`cardLatencyLabel({ latencyMs, lastError })`** → `"<n> ms"` when a sample exists, `"timeout"` when the probe timed out
  with no sample, `"n/a"` otherwise. The card's latency fact is always rendered, never blank or `"—"`.
- **`latencyColor`**, one rule for card and list: plain text under `LATENCY_SLOW_MS` (2000), warning tone under
  `LATENCY_VERY_SLOW_MS` (5000), error tone above. No green and no warning at the network's typical half second. The card
  lifts the error tone like the uptime fact does.
- **`cardLightningLabel({ mintMethods, meltMethods })`** → `'LN' | 'LN in' | 'LN out' | null`. Lightning = a method entry
  whose `method` is `bolt11` or `bolt12` (case-insensitive); `onchain`/`venmo`/`paypal`/etc. ignored. Both sides → `'LN'`,
  mint-only → `'LN in'`, melt-only → `'LN out'`, methods `null`/`[]` on both sides → `null` (never inferred from
  `nutCount`/`nutsLimits`). Reads `mintMethods`/`meltMethods` of `KnownMint`. Shared by `MintCard.tsx` (shown as
  "LN" / "LN in" / "LN out" text in the foot, `.card-ln`; "Lightning…" until 2026-12-14, owner: users know LN), `Tools.tsx` and `wizardPick.ts`. About 30
  mints have `null` methods (mostly offline / older Nutshell) and show nothing.
- **`isNewMint(discoveredAt)` / `NEW_MINT_MAX_DAYS` (30)**: the card/header **"New"** badge. `mintAgeBadge()`
  (Established / Veteran / OG) is no longer on the card or in any filter; it is still used by `Stats.tsx` and
  `tooltipTexts.ts`.
- **`firstSeenLabel(discoveredAt)`** → `"First seen by MintRadar <Month YYYY>"` (UTC, full month: "First seen by MintRadar
  in June 2026"), or `null`. Mint Detail header only. "by MintRadar" tells it apart from the NIP-87 announcement date:
  this is `discovered_at` (when MintRadar first indexed the mint), the other is the mint's own announcement, and the two
  can differ substantially. Since 2026-12-15 (review F3) a mint whose `discovered_at` falls in the tracking start month
  (`TRACKING_START_YEAR` / `TRACKING_START_MONTH`, June 2026) or earlier shows no line at all (`firstSeenLabel` returns
  null; review 2026-12-19, X3, owner; from 2026-12-15 it read "Tracked since MintRadar started (June 2026)"): those
  mints were indexed when MintRadar started, so the month said nothing about the mint.
- **"Shared keys" row (owner 2026-12-15, review N5, "factual wording")** under "Found through" in the Overview's Mint info, only when another mint shares a key: `relatedMints()` (`utils/relatedMints.ts`) from `/api/mints/known` alone — the same NUT-06 `pubkey` ("Reports the same mint key as <link> (host)") and/or the same NIP-87 announcer `nostrAnnouncePubkey` ("Announced on Nostr by the same key as …"; both: "Reports the same mint key and the same Nostr announcer as …"), both compared case-insensitively, only while BOTH mints answered within 7 days and neither is archived. Never "same operator" and never the contact list: either side can declare these facts alone (a copied key, an announcement by anyone). Live on 2026-12-15: mint.hashu.io ↔ mine.hashu.io (key + announcer), mint.nostrodomo.net ↔ mint.sharegap.net (key). Tests: `relatedMints.test.ts`.
- **NIP-87 announcement row** ("Nostr announcement" row of the Overview's "Mint info", `.md-info-nip87`, built in
  `MintDetail.tsx` as `nip87Line` and passed to `OverviewTab`; `data-testid="md-nip87"`; the link is underlined, axe
  `link-in-text-block`). Facts from `nip87AnnouncementOf()` (`src/utils/nip87Announcement.ts`, byte-identical to
  `backend/src/shared/nip87Announcement.ts`, pinned by `sharedModules.test.ts`) over the stored `nostrAnnouncedAt` /
  `nostrAnnounceD` and the /v1/info `pubkey`; texts in `src/utils/nip87Texts.ts`.
  - Found: "Nostr announcement (NIP-87) · event dated 14 Mar 2026" (since 2026-12-16, S12; the kind number 38172 moved into
    the ⓘ beside the line, `NIP87_KIND_TEXT`); the label links to njump as an `nevent` with up
    to 3 `DISCOVERY_RELAYS` hints, the announcing pubkey and kind 38172 (`njumpEventUrl(id, hints)` in
    `utils/nostrLinks.ts`, so njump finds events that are not on its default relays; review links get
    `REVIEW_READ_RELAYS` + the review author the same way; tests `nostrLinksHints.test.ts`,
    `e2e/ux-audit-1115-meta-links-stats.spec.ts`). No "seen on our relays" and no "checked": a stored announcement is
    never re-checked or cleared (only 3 of the 21 stored on 2026-10-30 were on the relays discovery queries;
    `nip87StoredSuffix()`).
  - Not seen: "No NIP-87 announcement seen on our relays", never "does not exist" or "verified".
  - Key sentence (`.md-announce-key`, own line) only when the `d` tag is pubkey-shaped (66 hex, 02/03 prefix) and the
    mint's pubkey is stored: "Announcement key differs from the mint's /v1/info pubkey" (since 2026-12-16 only the warning: the owner removed the "matches" sentence as saying nothing). NIP-87 says `d` SHOULD
    be the mint pubkey and anyone can publish an announcement, so a missing or other-shaped `d` shows nothing (live
    2026-10-30: 17 of 19 stored `d` tags were not pubkey-shaped).
  - `nostrCheckedAt` (the last discovery run in which a relay completed the kind:38172 query; `app_state`
    `discovery_last_success_at`, written by `discovery.ts` only when `discoveryReachedRelays()` holds: the query settled
    without the overall timeout AND (a relay delivered an event OR fewer relays failed to connect than there are
    `DISCOVERY_RELAYS`); helpers in `backend/src/appState.ts`) is still stored and sent on every `/api/mints/known` row and
    as the wallet API `nip87.checkedAt` (only for `announcement: "not_seen"`), but the page does not render it.
  - Tests: `nip87Texts.test.ts`, `sharedModules.test.ts`, `backend/src/__tests__/nip87Announcement.test.ts`,
    `backend/src/__tests__/discoveryLastSuccess.test.ts`.
- **`resolveMintDetailUrl(slug, known)`**: canonicalizes the `/mint/:url` route param, see "Mint Detail route param
  canonicalization".
- **30-day uptime as shown:** one decimal from `uptimePct30dExact`, rounded **down** (`uptime30dShown(uptimePct30dExact,
  uptimePct30d)`, `formatUptime30d`), so 99.96 % reads "99.9%", never "100%"; only an exact 100 reads "100%", 0 reads "0".
  Used by the card, the list view, Mint Detail's "Last 30 days" line, the breakdown's Uptime row (and its tooltip) and
  Compare's "Uptime 30d" (figure, Best tag, "Only differences" key; `e2e/compare-best-tag.spec.ts` sets both fields; the 30 daily bars also sit in that cell, without the rise animation). Older records without the exact share fall back to
  `uptime30dPct`. Below 50 % the figure is red (`uptime30dColor`).
- **`mintStatusLabel`**: every status word on the site (see "One status rule").
- Also here (own sections / mentions elsewhere): `reliabilityDonutArc`, `auditReliabilityColor`, `formatAuditErrorRatio`,
  `formatTimeAgo`, `normalizeMintUrl`, `reliabilityScoreColor`/`reliabilityScoreInfo`/`reliabilityColor`,
  `uptimeColor`/`latencyColor`, `groupMintsByPubkey()` / `sameOperatorUrls()`, `MIN_MEANINGFUL_REVIEWS`.
- **Unit order:** every place that renders a mint's unit list (card foot, Mint Detail "Deposits and withdrawals") goes through
  `sortUnits()` (`src/utils/sortUnits.ts`): sat, usd, eur, then others alphabetically (msat/unknown after eur);
  case-insensitive de-dupe, null-safe, pure. **Display only**: the unit filter (`unitFilter.ts`), `?unit=`, search, sort
  and stored/API data keep the raw order. The Best Mint wizard's currency control uses the same order (SAT, USD, EUR, then
  MSAT). Not changed on purpose: the Filters panel (SAT, USD, EUR).
- **One status rule.** `src/utils/mintStatus.ts` (`mintStatus`, twin of `backend/src/shared/mintStatus.ts`, pinned by
  `sharedModules.test.ts`) is the wallet API `status` rule: archived, then degraded, then the latest probe. Every status
  word comes from it through `mintStatusLabel`: `online` "Online", `offline` "Offline", `degraded` **"Offline"** too (U2, 2026-12-22; it read "Degraded"; the API value is unchanged, and the Mint Detail header adds for how long: `offlineForText`, "Offline for 5 days"),
  `archived` "Archived". Used by the card, the Dashboard list view, the Mint Detail pill (`.md-status-inline.offline.degraded`,
  `data-status`), Compare (desktop + phone rows), the Payment request inspector and the link preview (`backend/src/og.ts`).
  The one allowed difference: Mint Detail's own live probe is newer than the snapshot, so a successful live probe shows
  "Online" even while the snapshot still says degraded. Tests: `src/__tests__/mintStatusUnified.test.ts`,
  `e2e/mint-status-unified.spec.ts`.
- **Low reliability text** (`LOW_RELIABILITY_TEXT` = `color-mix(in srgb, var(--red) 75%, var(--text))`, used by
  `reliabilityScoreInfo()` and Compare): 5.3:1 on the archived/offline card background (`#322f28`); plain `--red` was 3.96:1.

## Mint card (`MintCard.tsx`)

Home (Dashboard) and Watchlist grids; styles in the last block of `Dashboard.css`; mockup `mints.html`.

- **Row 1:** icon (36px) | name with the **watch star right after it** (owner), host line under it | the Reliability Score
  as a condensed 44px readout in its band colour (>= 70 green, >= 40 amber, below red, muted when offline) and one word
  under it: High / Moderate / Low (also when offline: the state is said once, in the foot), "No score yet" without a score
  (the number is then "–"). `.card-name` carries `title` = `nameFull ?? displayName`.
- **Bars:** 24 hourly bars (owner, 2026-11-22; see `stats-dashboard-watchlist-ui.md`, "Mints page follow-ups"), drawn by
  `components/mint/UptimeBars.tsx` (helpers `utils/uptimeBars.ts`): quiet green for a bucket >= 99.5 %, amber >= 95 %, red
  below (drawn as tall as the uptime, at least a stub), a faint stub without probes; one entrance animation (off with
  reduced motion); `role="img"` with a one-sentence summary. **Readouts:** hover (mouse) or tap / slide (touch) shows
  "14:00–15:00 UTC · 99.5% uptime" (`uptimeHourReadouts()`, last bar "Now, HH:00 UTC"). `.card-trace` sits at
  `z-index: 1` above the stretched card link, so a tap on the bars opens the readout, not the mint; the rest of the card
  still navigates. The hour labels are plain arithmetic and the day labels use one module-level `Intl.DateTimeFormat`
  (a new formatter per bar per card was ~600 ms of main thread on a phone: home TBT 1.6-2.1 s -> 0.85-0.9 s).
- **Facts** (`dl.card-facts`): Latency (or "Last seen" for an offline mint), Uptime 24 h (`data-testid="card-uptime-24h"`,
  ochre below the recommendation limit), Reviews (★ rating (count), the `reviewSurge` ⚠ flag `.card-review-surge-flag`,
  or "None yet", `.card-reliability-no-reviews`; `e2e/mint-card-community-rating.spec.ts`). The data labels ("Latency", "Uptime 24 h", "Reviews"), the review count
  and the foot line are 13px (`--fs-label`); the chips stay 12px. No "24 h … Now" scale under the bars since review
  2026-12-19 (X1): "Uptime 24 h" beside them says the window. No entry animation; a sort change moves the cards (M5,
  `docs/claude/design-palette-and-chrome.md`). Under the grid "Showing N of M" only when some mints are not shown (X2).
- **Latency location:** no "· Nuremberg" suffix on the card (it read as the mint's location). The probe location is said
  once above the cards, in the Dashboard status strip ("from Nuremberg", `PROBE_LOCATION`); the Watchlist's note went on 2026-12-28 (owner).
- **Latency value = 24-hour median (2026-12-10, analysis P4):** `headlineLatencyMs(m)` (`mintFormatting.ts`) = `latencyMedian24hMs` from `/api/mints/known` (median of our successful probes of the last 24 h, the wallet API's `latency24h.p50Ms`), else the latest probe `latencyMs`. Used by the card, the Dashboard list view, the Mint Detail latency tile, Compare's server row ("From Nuremberg, median of 24 h") and the Latency sort (`mintSort.ts`), so a single slow probe no longer moves a mint (8 of 47 mints were off their own median by more than 1.5x). Browser measurements (wizard, Compare's browser row, "Show my latency", the add-mint probe) are unchanged. No "last check" line on the card (the History tab has every probe).
- **Foot:** status dot + word (`.card-state-word`; the dot has no `title`; Degraded/offline red and bold, no Degraded
  badge), badges (`.card-pills`), units and Lightning as text ("sat, usd, LN"), then the **failed-payouts pill** (2026-12-14, owner-approved mockup;
  `.card-payout-pill` in an `InfoTooltip`, "2 failed deposits" / "2 failed payouts" when every failure of the 7 days was on that side (`auditCzFailedDeposits` / `auditCzFailedWithdrawals` of `/api/mints/known`), else "2 failed swaps", D4 2026-12-22): `cardFailedPayouts(m)` (`mintFormatting.ts`) = cashu.info swaps of the
  last 7 days blamed on the mint (`auditCzBlamed`/`auditCzTotal`, clamped), only from data at most 168 h old, any swap count; the units
  keep full width beside it (`flex-shrink: 0`). Text: `failedPayoutsPillText`, tooltip `failedPayoutsTooltip` (`tooltipTexts.ts`). Compare (an icon button, `.card-compare-btn`) on the
  right (`e2e/watchlist-card-action-row.spec.ts`). The foot is 43px high with or without Compare (offline cards have none).
- **Withdrawals off pill** (2026-12-26, owner-approved mockup; `.card-off-pill`, right after the state word): an online mint whose NUT-05 is `disabled: true`. It replaces the failed-payouts pill, the "LN in" text and the New badge (one warning fits the foot). The desktop list shows the same words under the host (`.mint-list-off`). **Deposits off** (2026-12-28, owner): the same pill for NUT-04 `disabled: true`, same places and same replacements; with both sides off only "Withdrawals off" shows. One rule: `switchedOffSide()` (`mintFormatting.ts`), texts in `SIDE_OFF` (`tooltipTexts.ts`). Mint Detail keeps its full warning (`walletStateOffText`).
- **Badges** sit in the foot, so a badge never makes one card taller than the next: (`.card-hdr-badge` each) no Archived pill since 2026-12-22 (U1: the state word says it), **New** (`.card-hdr-new`, `isNewMint()`), **Test mint** (`.card-hdr-test-mint`, `isTestMint()`; the Stats "Most Reliable"
  and Best Mint wizard exclusions are separate), **Shared key** (was "Same op" until 2026-12-16, S12; ⓘ "Same public key as …", never "same operator", owner 2026-12-15): flags cards whose `/v1/info` `pubkey` matches
  another tracked mint's; `groupMintsByPubkey()` / `sameOperatorUrls()` group **every known mint** (not just the filtered
  set) by non-null `pubkey`; Dashboard and Watchlist compute it once from their own `useKnownMints()` and pass the sibling
  URLs as `sameOperatorUrls`. Cards are never merged or hidden, only labelled; the badge's `title` lists the sibling
  hostnames and says "Not merged — tracked as separate mints," (like the submit flow's "Same mint pubkey as… not merged").
- **One height:** the lower block (bars, facts, foot) is pinned to the card's bottom (`.card-lower`, `margin-top: auto`),
  so every card of a grid is one height (`e2e/mint-card-units-and-metrics.spec.ts`).
- **Cards are real links.** `MintCard` (and the list view's name) has a real react-router `<Link>` around the name (the
  link text is the accessible name) and a stretched-link overlay: `.card-link::after` is `position: absolute; inset: -1px`
  over the card (`position: relative`). Middle/ctrl/cmd-click, "copy link address" and crawlers without JS work; target
  `/mint/<encodeURIComponent(url)>`, no state, scroll reset by `AppShell`. Rules: **no interactive element inside the
  `<a>`**; the star, Compare, InfoTooltips, the bars and chips with a `title` are `position: relative; z-index: 1` so they
  stay above the overlay. The global `a:hover` underline is cancelled. Focus: the link is the first tab stop, the ring
  (2px `--accent`, offset 2px) is drawn on `::after`, around the whole card. Dashboard **list view**: the name is a real
  link (`.mint-list-link`); the `<tr>` click handler stays for mouse convenience but ignores clicks that started inside an
  `<a>` (otherwise a link click would navigate twice and ctrl-click would also navigate the current tab). Stats rows, the
  Best Mint wizard rows and Watchlist recommendation rows are still `onClick` rows.
- **Star + Compare accessible names** (card star `.card-star`, Mint Detail star `.md-dh-star`, card Compare): the mint's
  displayed name (`displayName()`). Star `Add <name> to watchlist` / `Remove <name> from watchlist` (Remove only when
  logged in AND watched), `title` identical to the `aria-label`, `aria-pressed` = watched; the logged-out click opens the
  login modal. Compare `Compare <name>` for `aria-label` and `title`. e2e finds the star with
  `getByRole('button', { name: /^Add .+ to watchlist$/ })`. Test: `e2e/watch-compare-accessible-names.spec.ts`.
- **Hover prefetch:** `useMintHoverPrefetch()` (`src/hooks/useMintHoverPrefetch.ts`) → `prefetchMintDetail()`
  (`src/core/mint/prefetch.ts`). `MintCard` and the list row wire `onPointerEnter`/`onPointerLeave`. After a **150ms
  hover-intent delay** it `queryClient.prefetchQuery`s the exact queryKeys Mint Detail uses: `['mint','probe',url]` (via
  `mintProbeQueryOptions` from `useMintProbe.ts`), `['mint','chart-history',url,'7d']`,
  `['mint','history-api',url,'24h']`, `['mint','version-history',url]`, `['mint','nostr-reviews',url]`. Navigation reuses
  the primed cache with zero refetch. Keys MUST stay in sync with `mintDetail/useMintDetailQueries.ts` and `mintDetail/useReviewsState.ts` (in `MintDetail.tsx` until 2026-12-15) or the prefetch silently primes a dead
  slot.

## Mint Detail page shell

**Where the code is (split 2026-12-15, no behaviour change; it was one 1 780-line file):** `MintDetail.tsx` keeps the
route (`MintDetail`), the page state, the derived values and the layout (~1 000 lines). Moved to `src/pages/mintDetail/`:
`useMintDetailQueries.ts` (chart history, 24 h history, version history, outages), `useReviewsState.ts` (stored + live
reviews, merge, filters, pager, `#review-<id>` link, NIP-05 of the page on screen), `useTabDeepLink.ts` (plain-tab links
and the tab scroll; helpers and `MINT_TABS` in `mintTabs.ts`), `useClientLatency.ts` ("Show my latency"),
`useHistLineData.ts` (chart points and the fallback `computeReliabilityScore`), `KeysetsPanel.tsx` (+ `keysetsData.ts`
for the last known keysets), `ScoreBreakdownPanel.tsx`, `ReliabilityBreakdownRow.tsx`, `ReliabilityBreakdownModal.tsx`,
`UnitsMethodsPanel.tsx`, `ScoreBreakdownRows.tsx` (the rows shared by the panel and the dialog), `MintNotTracked.tsx` (not tracked / invalid URL). Every dialog's Escape
goes through `src/hooks/useEscapeKey.ts`. Source-text guards read the whole folder (`displayedNumbers.test.ts`).

### Mint Detail route param canonicalization

`resolveMintDetailUrl(slug, known)` in `mintFormatting.ts`, called by the `MintDetail` default export **before** rendering
`MintDetailContent`. Fixes the "ghost mint" bug where `/mint/21mint.me` (a bare host) never matched the tracked row
`https://21mint.me` and fell through to a hollow live-probe stub that made the mint look dead.
- **exact tracked match** → render as-is (`{kind:'ok'}`).
- else canonicalize a bare host → `https://{host}` (path kept, **no invented trailing slash**) and resolve **by hostname**.
  `pickDashboardRow()` picks among same-host rows: a **probed** row (`online != null`) beats a never-probed NIP-87-only
  stub, then bare-root `https://host`, then higher `reliabilityScore`, then shorter URL → `<Navigate replace>` to the
  canonical encoded URL.
- **nothing tracked on that host** → `<MintNotTracked>` (`.md-not-tracked`, "Not a tracked mint" + "Did you mean
  `<host>`?" via `closestKnownHostUrl`), never a fabricated detail. Its header is `.md-header.md-header-bare` (only the
  back link, auto-sized, no wrap; a long URL in `code` wraps inside the box); a second line "Know this mint? Add a mint";
  "Browse tracked mints →" and "Add a mint" are router links, "Add a mint" opens the add dialog on `/` via
  `state.openAddMint`. Nothing is submitted from the mint page (`e2e/ux-review-1113.spec.ts`).
- Distinct hosts stay distinct. `MintDetailContent` only receives a URL that is in `known`, so `knownMint` is non-null
  there. The "Show my latency" SSRF guard stays as defense-in-depth.
- **`/mint/nostr/:naddr` failures** (`MintNaddr.tsx`): a link that does not decode to a kind-38172 naddr, or whose
  announcement is missing / has no https `u` tag, shows "Mint link not found" (`.md-not-tracked`,
  `data-testid="naddr-error"`) with "Browse tracked mints →" and "Add a mint"; a relay timeout shows `LoadError` with
  Retry. The decode is synchronous (no relay request for a bad link).

### Mint Detail minimum height

`.mint-detail` (the root of EVERY state: pending, partial, loaded, LoadError, "Not a tracked mint") has
`min-height: 100vh; min-height: 100dvh` (vh is the fallback), so the footer (`div.app-shell > footer.app-footer`) is always
below the first screen and cannot enter or leave it while data arrives. `.mint-detail-pending` stays on the pending root
without a rule of its own. The lazy route fallback (`viewportFallback` in `App.tsx`) and `/tools` are untouched. Cost: a
short final page ("Not a tracked mint") has blank space down to one viewport before the footer. What stays
data-dependent (not hacked around): the About / Contact blocks, whose size is the mint's own text (`div.md-panel` of the
Overview, `.md-info-row.md-desc-row`). Test: `e2e/layout-shift-tools-mint.spec.ts` ("the footer is below the first
screen while each response is held in turn", "Not a tracked mint ... keeps the footer below the first screen", 390 and
1440, budget 0.1).

### First-load weight and render churn

- `ComparisonModal` is `React.lazy` in `MintDetail.tsx`, and the History chart lives in `MintDetailHistoryChart.tsx`,
  lazy-loaded when the History tab first renders behind a `<Suspense>` placeholder of the same height. recharts (~347 kB
  raw / 97 kB gzip) and the Compare chunk are not part of a first Mint Detail visit. Do not import recharts (or anything
  from `MintDetailHistoryChart`) statically in `MintDetail.tsx`.
- **No re-animation on the 30 s `useNow` tick:** the History chart is `React.memo` and `histLineData` is keyed on the
  current hour/day bucket, not on `now`. Keep the chart's props stable (primitives or a memoised array) or the churn
  (187 React commits in 65 s) comes back.

### CSS leaking between lazy pages

`MintDetail.css` is a lazy chunk whose CSS stays in the document after a visit, so any bare class it shares with another
page restyles that page. Hence `.mint-detail .status-dot` (Dashboard dots are 9px, Mint Detail's 7px) and
`.mint-detail .audit-tooltip`.

### Tabs and deep links

- `.md-tabs` is a real tab list: `role="tablist"`, each button `role="tab"` with `aria-selected`,
  `aria-controls="md-tabpanel"` and a roving `tabIndex`; Left / Right / Home / End move and activate; `.md-left` is the
  `role="tabpanel"` labelled by the active tab. Tests select a tab with `getByRole('tab', …)` or `.md-tab`, never
  `getByRole('button', …)`; scope role queries to `.md-tabs`. On phones (<=768px) the five tabs are equal grid columns,
  no sideways scroll; 13px below 375px.
- **Hash deep links** (`#overview|#history|#nuts|#audit|#reviews`): the effect re-runs on the router location hash and
  listens to `hashchange`, so a fragment-only change switches the tab. Tabs write their hash with `replaceState`.
- **Scroll to the tabs** (any hash but `#overview`): `scrollTabsIntoView` scrolls the tabs up under the navbar (offset =
  `.navbar` height, 57px by default), only when the tabs sit below the upper three quarters of the screen (in practice a
  phone). It waits while the tab shows "Loading …" and then until the page has not resized for 250ms, capped at 2.5s
  (`scrollTabsWhenSettled`), so content that arrives later does not shift the screen. Any input before that cancels it
  (pointer, key, wheel, touch, scroll, focus, click; `onFirstInput`). Pinned by `e2e/mint-detail-hash-scroll.spec.ts`.
- **Phones, a tap on a tab (P1, P2, 2026-12-22):** `.md-tabs` is sticky under the navbar up to 768px (`top: --navbar-h`, 57px
  up to 640px, 51px above), and every tap on a tab, Overview included, scrolls smoothly so the tabs sit right under it
  (`scrollTabsToTop`; instant under reduced motion, no move when already there). Opening a mint never scrolls. The links in
  the score breakdown do the same; a pick on the uptime bars does not (History scrolls to that day's outage). `.md-body` is
  at least one screen tall there, so a short tab can be scrolled up too. The panel fades in 120ms on a switch (M4), never on
  load. Wider screens: nothing scrolls. Pinned by `e2e/uiux-1222.spec.ts`.
- **First opening (M1, M5, 2026-12-22):** the page's chunk is fetched at the first idle moment of the Mints page (and on a
  card hover), the History chart's chunk at the first idle moment of Mint Detail; not with Save-Data. On phones the chart is
  drawn only when the scroll has stopped (`useScrollSettled`; its height is reserved).
- **Segmented controls** (period, metric, review filter, audit swap filter): a frame, 36 px options, the chosen one a step
  lighter with a copper line under it.
- Every "All mints" / "All modules" back link is one component, `BackLink` (chevron + label).

## Mint Detail header (`.md-header.md-dh`, `mintDetail/MintDetailHeader.tsx`)

Moved out of `MintDetail.tsx` on 2026-12-11 (no behaviour change) with `MintBackLink` and `httpErrorTooltip`; every value and setter still comes from `MintDetail.tsx` as props.

Styles in the "phase 4a" and "Mockup alignment, 2026-11-19" blocks at the end of `MintDetail.css`.
- **Phone status (T5, review 2026-12-19, owner):** below 768 px the state ("● Online") starts the URL line
  (`.md-url-row`, `isMobile`), so the name line holds only the name and the star; desktop keeps the state after the name.
- **Back:** "‹ All mints", a link to `/` on its own row; a mint opened from Stats shows "‹ Stats" instead (see
  `stats-dashboard-watchlist-ui.md`, D1).
- **Icon** fixed 64px (48px on phones). **Name row:** `div.md-name` with `h1.md-name-h1` holding ONLY the mint name, then
  the state word (`.md-status-inline`: Online / Offline / Degraded / Archived; `.md-status-inline.archived` has a muted
  dot), the **watch star
  right after them** (owner; `.md-dh-star`, an outlined 36 px icon button), New / Test mint badges.
- Under the name: the shareable URL without its scheme with a copy icon (the click copies the share link; a `.onion` URL
  is prefixed with `Tor`, `.md-url-tor`) and `firstSeenLabel`.
- **Actions** at the page's right edge (under the name on phones, "Cashu.me" there): Mint QR, Open in Cashu.me, Compare,
  36 px buttons with 16 px lucide icons (icons on phones too). **MH1 (headers report v3, 2026-12-16):** Mint QR
  (`.md-qr-btn`) is the one filled copper button (it works with every wallet); Open in Cashu.me and Compare stay grey
  outlines; sizes unchanged on phones. DOM and Tab order: Back, star, URL, actions.
  - **Archived** (`archived === true` and not online): no Open in Cashu.me, no Mint QR, no red "Outdated" pill (the
    version text stays). The Archived pill, Compare, the state notice, the score and History stay. An offline-only mint
    keeps all actions on desktop. **On phones an unavailable mint shows no action buttons** (`hideActions`, owner
    2026-12-29): the one-line state notice takes their place. Test: `e2e/mint-detail-archived-actions.spec.ts`,
    `e2e/mint-detail-state-notice.spec.ts`.
  - **Cashu.me is hidden** when NUT-04 OR NUT-05 is disabled (`walletActionsOff`); Mint QR stays.
- **Long lastError:** the header has no error chip (removed 2026-12-29); the error is a sentence of the state notice
  (`errorSentence(lastErrorText)`, sanitised, 120 characters). `long-text-overflow.spec.ts` covers a 600-character one.

## State notice (owner-approved mockups 2026-12-29)

`mintDetail/StateNotice.tsx`, CSS `css/18-mint-detail-1229.css`. One notice for a mint you should not add money to: deposits
and / or withdrawals off (`walletStateOffText`, amber, the operator's message quoted inside) or unavailable (red,
"Offline since ...", the last error, the last check). No icons (owner).
- **Desktop:** the whole notice (`md-state-notice`) above the figures on every tab; "What to do with your tokens" opens Overview
  at the list of steps.
- **Phones:** one line (`md-state-line`) above the figures, so Overview ... Reviews stay on the first screen; a tap opens the
  whole notice at the top of Overview. Offline: the line replaces the header buttons. Deposits off: the buttons stay.
- **Mint QR stays the filled copper button in every state** (owner).
- Tests: `e2e/mint-detail-state-notice.spec.ts`.

## Figure strip (`.md-summary.md-strip`, `mintDetail/MintSummaryStrip.tsx`)

Moved out of `MintDetail.tsx` on 2026-12-11 (no behaviour change); the latency-test state and every figure stay in `MintDetail.tsx` and are passed in. `uptimeColor` lives in `mintDetail/uptimeColor.ts` (also used by the score breakdown).

Five figures in one frame with thin rules; every figure has one line box (`height: 1.1em`) so "—" and "50 ms" are the
same height. **Headers report v3 (2026-12-16, `css/14-headers-1216.css`):** three rows per figure (number, name, detail),
units smaller than the number ("50 ms", "99 %" via `splitPercent()`, "11 of 14"); no cell is clickable beyond its own
link. Phones: the score spans the first row (number left, words right), then 2 x 2.

- **Reliability Score:** the condensed readout, the band word alone ("High"; "Pending" while pending) and a "How it is
  made" button on the same line where it fits. The sentence "Operational health, not solvency." was removed from the tile
  on 2026-12-11 (owner: it made the whole strip row taller); the site footer says "Reliability is a health signal, not
  solvency." on every page, and /methodology explains it. The button (`.md-sc-score-link`) opens the breakdown dialog, at every width (`data-testid="md-summary-score"`; `e2e/mint-detail-summary-score.spec.ts`).
  An unavailable mint's score is grey (see "Grey score").
- **Latency:** the label reads "Latency From Nuremberg" (`.md-sc-label-aside`, `PROBE_LOCATION`), "Latency Nuremberg" up to 768 px
  (`.md-sc-from` hidden; E0 A, it did not fit 148 px), the city wraps under the word at 320 px; "Show my latency" is the third row (no ⓘ; `networkHealthIndex.test.ts`,
  `e2e/tooltip-facts.spec.ts`, `e2e/tooltips-removed-captions.spec.ts`). "Show my latency"
  (`CLIENT_LATENCY_BUTTON_LABEL`) is a text link on its own line; the result replaces it in place ("Your latency: 312 ms";
  an error shows "Unreachable" with the reason in an sr-only span), one line, a click measures again; it turns back into
  "Show my latency" after 5 minutes (`CLIENT_LATENCY_RESULT_MS`; a new measurement restarts it, cleared on unmount). An
  archived mint has no "Show my latency". Tests: `e2e/mint-detail-tweaks-1115.spec.ts` (uses `bypassCSP`),
  `e2e/mint-detail-hero-offline.spec.ts`.
- **Uptime 24 h** (label with a space, as on the cards; UX review 2026-12-14): `uptimeTileText()` (`src/utils/mintDetailFacts.ts`): the known-mints 24 h uptime with "loading checks…"
  while `/api/mints/history?period=24h` is pending, "checks not loaded" (list value kept) when it failed, "no checks yet"
  for an answer without checks, else "N / M checks" (or "1 check"); never "0 / 0 checks". Sub-line
  `data-testid="md-uptime-24h-checks"`; test `src/__tests__/mintDetailFacts.test.ts`.
- **Community rating:** the number `.md-sc-rating-num` and `.md-sc-stars` are `white-space: nowrap`, the row wraps so the
  stars move below the number instead of breaking ("4." / "7"); above 768px the stars are `0.6em` of the figure.
- **Software** (`.md-sc-software`): "<n> NUTs" with the count in `.md-sc-nut-count`, the version, Outdated, "<n> disabled"
  in `.md-sc-nut-disabled`. **The NUT count = the NUTs tab = the score:** the offered tracked NUTs of the live `/v1/info`
  once it is there, the stored `knownMint.nutCount` (same rule, `prober.ts`) before; never `Object.keys(nuts).length`
  (that counted untracked NUTs and `supported: false` entries). The Add-a-mint preview counts
  `TRACKED_NUT_KEYS.filter(isNutDeclaredSupported)`. Test: `e2e/mint-detail-nut-count.spec.ts` (`mint-detail.spec.ts`
  expects 11 for Alpha: 12 keys, NUT-13 is not tracked). **Outdated** comes from the shared rule
  (`shared/versionRule.ts`): two or more minor versions behind the newest stable release of the mint's own software
  (`softwareLatest` of `/api/mints/known`); see `scoring-and-probing.md`.

## Last 30 days (`.md-trace`)

Since the headers report v3 (E1, 2026-12-16) it is the bottom row of the figure card: no gap, no own top border or top
radius (`.md-strip + .md-trace`), the strip's bottom rule between them.

The 30 daily bars wide (`UptimeBars variant="wide"`), the 30-day figure as "<pct>% uptime, <n> outages" beside the heading
(`data-testid="md-uptime-30d"`, `uptime30dShown`; the outage note from `uptime30dOutageNote()` (`uxReview1113.test.ts`) is a `white-space: nowrap` span `.md-uptime-30d-note`,
" · 3 outages" whenever the window had one (MH4 2026-12-16; it was only from 99.5 %), that moves to the next line whole on narrow phones), a date scale (29 days ago … Today). Hidden
without `uptimeDaily30`. Daily colours: green >= 99.5 %, amber >= 95 %, red below, faint stub without probes.
- **Day readout:** with a mouse, hovering a bar shows one line above it, "18 Nov  97.9% uptime, down 30 min"
  (`uptimeDayReadouts()` in `utils/uptimeBars.ts`: the day's uptime from `uptimeDaily30`, the time down from the
  /api/mints/outages list cut at midnight UTC, "in N outages" when several, ", still down" for an ongoing one; "No checks
  this day" for a null day; the last bar is "Today, <date>"). The day is picked from the x position, so gaps count; the
  hovered bar gets an outline; `aria-hidden`, the summary sentence stays the accessible name. On touch a tap shows the
  readout and sliding moves it; it closes after 4s or on a tap outside; `touch-action: pan-y` keeps vertical scrolling.
- **Outage day opens History:** a bar whose UTC day has an outage (`outageDays()`) is clickable: the readout adds "Click to
  see it in History" (mouse; "Tap again to see it in History" on touch, a second tap on the same bar opens it), and it
  opens the History tab with that day's outages marked in "What happened" (`.md-ev-focus`, `data-focus`, red wash + red
  left rule) and scrolled into view. The mark fades after 4 s (`HISTORY_FOCUS_MS`, 0.6 s transition, none under reduced
  motion) and is cleared when another tab is picked.
- The readout is centred on its bar and clamped to the bars' box by measurement (`useLayoutEffect` in `UptimeBars`),
  never wider than the box (the hint wraps on phones).
- Specs: `e2e/mint-detail-day-readout.spec.ts`, `e2e/ui-followups-1126.spec.ts`, `e2e/mint-detail-uptime-30d-line.spec.ts`.

## Reliability Score breakdown ("How the N is made")

- **Where:** the panel `.md-reliability-panel` in the Overview side column, and the breakdown dialog (opened by "How it is
  made" in the strip, at every width). Title "How the <score> is made" with the link "Methodology v{METHODOLOGY_VERSION}" to `/methodology` beside it
  (accessible name "Methodology version N"; review 2026-12-19, X4: the line under the title is gone; the dialog header
  has the same link), then the five rows with the limited-data / last-score / new-mint notes. No gauge and no band badge in the
  panel: the score and its sentence are in the strip only.
- **Rows:** `ReliabilityBreakdownRow` (`MintDetail.tsx`) renders one row (label + ⓘ `InfoTooltip` + measured value + score
  bar) from `reliabilityBreakdownRows`, so the panel and the dialog render the same data. The score formula tooltip lists
  the parts in the order Uptime, Audit, NUT support, Version, Contact. **No source line under the rows** (owner, 2026-11-28;
  `.rb-row-source` / `scoreSources.ts` are gone).
  - **Uptime row:** the 30-day figure is `uptimeInputs.uptime30dExactPct` via `uptime30dShown` + `formatUptime30d` (the
    same as the "Last 30 days" panel), also in its tooltip.
  - **Audit row:** a scored row shows only the `x / y` display (blamed / total) and the points with the bar right under
    it, NO sentence; it looks the same whether or not the Audit tab was opened and is built only from `auditCzTotal`,
    `auditCzBlamed` and `auditCzFetchedAt` of the known mint. Neutral states keep their `.rb-row-detail` line ("Not enough
    audit data yet (fewer than 10 swaps in the last 7 days): neutral", "No cashu.info audit data: neutral", "Audit data
    older than 7 days: neutral") and the "data N days old" note. The long window reads "6 / 20 in 14 days". The ⓘ reads
    exactly: "Failures that cashu.info attributes to this mint, out of its swaps in the last 7 days (not the overall
    success rate). Under 10 swaps or no recent data: neutral 12.5 of 25." Compare keeps its own, shorter tooltip; its row "No mint fault (7d)" uses the same
    `(total - blamed) / total`. No overall success percentage that mixes in unattributed failures is shown anywhere.
  - **NUT row:** "11 / 14 NUTs · 2 disabled" (the offered count, methodology 5).
  - **Contact row:** its ⓘ carries the explanation followed by the contact checks' facts (`contactChecksLine` /
    `contactChecksText`, see "Get in touch").
- **"Limited data"** (`src/utils/limitedData.ts`, no thresholds of its own: `auditDataState` + `AUDIT_MIN_SAMPLES` +
  `NEW_MINT_MAX_DAYS`/`NEW_MINT_RELIABILITY_CAP`): an `InfoTooltip` chip when the audit part is neutral or the new-mint cap
  applies; the tooltip lists the reasons ("Audit based on fewer than 10 swaps; tracked for 12 of 30 days, score capped at
  75."). Not on cards (no score tooltip to extend).
- **Score placeholder while the 24 h history is missing.** A mint WITHOUT a stored score (`knownMint.reliabilityScore ==
  null`) gets its score computed in `MintDetail.tsx` (`fallbackScore()`) from the 24 h uptime
  (`['mint','history-api',url,'24h']`). `reliabilityScore` is `number | null`: `null` while that history has not arrived
  or its request failed, and every place shows the placeholder: `SCORE_PENDING_TEXT` ("—"), `aria-label` "Score not
  available yet" on a `role="img"` element (`scoreA11y`), the badge `SCORE_PENDING_INFO` ("Not available yet", muted), the
  Uptime row `—` / `—/40` with an empty bar. The boxes keep their size. A mint with a stored score shows it at once. Once
  the history has arrived the score is computed exactly as before (an arrived history with `uptimePct: null` counts as
  0). Other consumers (MintCard, Compare, Tools, Watchlist, Stats) never compute the fallback. The fallback score, the NUT
  row of that fallback and `nutComponent` use the declared `supportedNuts` (the backend counts declared NUTs; changing
  that needs a methodology bump). Pinned by `e2e/mint-detail-score-pending.spec.ts`.
- **Uptime row placeholder:** the Uptime row (panel and dialog) shows "—" / "—/40" in `--text3`, `role="img"`, `aria-label`
  "Uptime not available yet" (`UPTIME_PENDING_ARIA_LABEL`) while the 24 h history has not arrived or failed, also for a
  mint WITH a stored score (never a red "0%" / "0/40"). Spec: `e2e/mint-detail-uptime-pending.spec.ts`.
- **Grey score:** an unavailable mint (offline or archived, score not pending) keeps its last measured score, shown grey
  everywhere it appears (strip value, dialog hero, `scoreTone()`, band badges via `badgeInfo`: `--text3` text, `--bg3`
  fill, `--border` outline). The badge text stays the band label; screen readers get " (last measured score)"
  (`badgeLastNote`, sr-only; no `title`, `tooltipPatterns.test.ts`). Captioned "Last measured score. Measurements from this mint are not current."
  (`LAST_SCORE_CAPTION`, `.rb-scope-note.md-ua-caption`, in the panel and the dialog).
  Test: `e2e/ux-audit-1115-dashboard-compare.spec.ts`.
- **Methodology 7:** the 30-day uptime is shown on the card, Mint Detail, the breakdown's Uptime row, Compare (row
  `uptime-30d`) and the History tab; details in `scoring-and-probing.md` ("Where the 30-day figure is shown",
  "Recommendation gate: 95 % uptime in 30 days").

## Overview tab

Styles in the "phase 4b" block of `MintDetail.css`.
- **Side column on Overview only** (`.md-body-overview`, `activeTab === 'overview'`); the other tabs are one full-width
  column. On phones the side column follows the main panel. Side column: "How the <score> is made", Deposits and
  withdrawals (`md-deposits`), Lightning, Keysets (`.md-keysets-at-overview`).
- **Left:** ONE panel; About, Get in touch, Mint info and Network (this order since 2026-12-29) are sections divided by a rule (`.md-panel` inside
  `.md-body-overview .md-left` lose their own frame). Values in the text face; the mono face only for code
  (`.md-info-code`: version, IP; the public key keeps its own).
- **About shows an operator notice once** (2026-12-14, owner's feedback: coinos showed its closing notice twice): when the
  description or long description repeats the MOTD (`descriptionRepeatsMotd` in `src/utils/mintProbeDisplay.ts`: equal,
  or one contains the other, case/whitespace/trailing punctuation ignored), only the MOTD alert is shown and that
  description is left out. Tests: `src/__tests__/mintProbeDisplayMotd.test.ts`.
- **Unavailable mint** (`!isOnline`, `unavailableHeadline()` in `src/utils/unavailableMint.ts`): the state notice (above)
  carries the date, the last error and the last check. The `.md-unavailable` block at the top of Overview holds what to do
  with your tokens (four sentences incl. whether NUT-09 was listed at the last check and the operator contact when known) + a
  link to `/learn/understanding-the-risks`.
- **About:** the operator message is one ochre line with a left rule ("Message from the operator: …"; "last changed
  <date>"); alert words of `isMotdAlert` include "moved to", "new url", "closing" and "withdraw" (not "migrat"). The
  descriptions have no labels (`.md-about-lede`, `.md-about-more`).
- **Mint info** (`.md-info-grid.md-info-list`, ONE column of label-left / value-right rows with hairline dividers,
  `.md-info-row`): "Name" only when the mint's own name differs from the heading; Version; "Found through" (discovery +
  the NIP-87 row); Server time "in sync with ours" (clock-drift label); Public key with copy ("since <date>" only when a
  `pubkey_changed` exists); ToS "Read the terms"; URLs; the Signed health record block.
- **Signed health record** (`.md-hr-block`, `src/utils/healthRecord.ts`), in this order:
  1. `.md-hr-row` (a normal `.md-info-row`): "Signed health record" as the label and "Last published <time> ago" as the
     value (`.md-hr-published`, `data-testid="hr-published"`, from `knownMint.healthRecordPublishedAt`,
     `healthPublishedLine()` + `formatTimeAgo`; plain text: no tooltip, no `title`, no underline, owner's decision; it
     implies nothing about freshness or health). Without a publish time no value; without a current event the value is
     "No current record". A current event = not archived, a stored score, an https host that may appear in an event.
  2. "View on Nostr" (`.md-hr-view`, an `<a>` to `https://njump.me/<naddr>` via `njumpNaddrUrl()`, `target="_blank"
     rel="noopener noreferrer"`; not rendered without a valid naddr; its geometry is pinned in `changeDates.test.tsx`).
  3. `<details class="md-hr-dev md-dev">` "For developers" (`mintDetail/HealthRecordDev.tsx`, collapsed, a framed box since
     2026-12-29, not for "No current record"): the rows Relay (`HEALTH_RELAY_URL`), Address (the naddr, cut with an ellipsis)
     and Command (the nak command), each visible with its own "Copy" (`CopyTextButton`, 44 px on touch); under them the nak
     link and "What the record contains" (`/for-wallets#signed-health-assertions`). The naddr has kind 30385,
     `ATTESTATION_PUBKEY_HEX`, the `d` tag and `ATTESTATION_RELAYS_PUBLIC` as hints.
  njump.me is contacted only on click; no relay connection from the page. `healthIdentifier()` is a copy of the
  backend's; `healthRecord.test.ts` compares them on a URL table. Tests: `e2e/mint-detail-w5b.spec.ts`,
  `w5bMintDetail.test.ts`, `healthRecord.test.ts`.
- **Announced maintenance (2026-12-11, methodology 11):** under the header, `maintenanceNotice(knownMint.maintenance, now)` (`src/utils/maintenanceText.ts`) in an amber-tinted box (`.md-maintenance`, `role="status"`, `data-testid="md-maintenance"`): "Planned maintenance on 12 Dec, 02:00–04:00 UTC, announced with the mint's own key. …" before, "In planned maintenance: …" during the window and its 15-minute grace period; gone after. History tab: an "Announced maintenance" panel (`data-testid="md-hist-maint"`) listing `/api/mints/maintenance` windows ("(upcoming)" suffix), fetched only while History is open, hidden without windows or on a failed fetch. e2e: `e2e/maintenance.spec.ts`.
- **TLS certificate row (2026-12-10)** in the Network card (last row, `data-testid="tls-row"`): `tlsLabel(knownMint.tlsExpiresAt)` = "Valid until 1 Mar 2027"; within `TLS_WARN_DAYS` (14, the server's DM window) "Valid until 19 Dec 2026 (in 9 days)" in amber bold (`.md-tls-soon`); past the end "Expired on …" (amber). Hidden without a date. Source: `backend/src/tlsExpiry.ts` (`backend-api-and-data.md`).
- **Network** (`src/components/MintNetworkCard.tsx`, `src/utils/networkInfo.ts`), measured by our backend and delivered
  with `/api/mints/known`, independent of cashu.info. `networkRows(knownMint)` returns null when nothing is measured (no
  section). Rows (each hidden without data): **IP address** = `ipAddress` (own DNS `resolve4` in
  `backend/src/mintAddress.ts` into `mints.ip_address`, once after boot and every 6 h (`20 */6 * * *`), private ranges
  dropped, none for .onion / IP-literal hosts, a failed lookup keeps the old value; IPv4 only, validated as dotted IPv4; IPv6 is deliberately
  not shown or stored; a CDN-fronted mint shows the CDN's address); an offline mint without an address reads "Not
  resolved". **Hosting network** = "AS{asn} {name}" from `netAsn` / `netOrg` (the `asName` text after the first " - ", cut at the first comma, capped at 48
  characters: "AS14061 DigitalOcean"). **Registered in** = `netCountry` as an English name from `Intl.DisplayNames` (only for two capital
  letters) with the ⓘ "Country where the network block is registered, not necessarily where the server stands." **Tor** =
  "Onion address available" / "No onion address" (`hasOnion`; the address itself is never stored). **Over Tor** (2026-12-14, item 5d) replaces that row when `/api/mints/known` `torCheck` has a check of the last 7 days and `hasOnion` is true (`torCheckRow`, `data-testid="tor-check-row"`): a dot (accent / red) and "Reachable · 2.4 s" or "Not reachable" from the newest check, under it "29 of 30 checks in 7 days · last 2 h ago", ⓘ "Every 6 hours MintRadar asks the mint's own Tor address…". Tests: `networkInfo.test.ts`, `e2e/mint-detail-network-card.spec.ts`. `netAsn` / `netOrg` / `netCountry` are the `org` and `country` of the ipinfo.io answer that also gives the city
  (`lookupGeo` in `prober.ts`, next to `server_location`, `parseIpinfoOrg`; backfilled at boot for `net_country IS NULL`,
  refreshed daily). No TLS row. Tests:
  `networkInfo.test.ts`, `e2e/mint-detail-network-card.spec.ts`, `backend/src/__tests__/refreshServerLocations.test.ts`.
- **Get in touch** (`.md-contact-grid` / `.md-contact-card`): renders only with an email / Twitter / Nostr contact or "Contacts not saved yet". Contacts have copy
  buttons; Nostr links to njump (`njumpProfileUrl`). A Nostr contact that is not a key (no link; Minibits lists the
  placeholder "npub…") shows "· format not recognised" and no copy button. An unavailable mint without contacts says "This
  mint lists no contact."; when the stored score counted a contact whose text is not stored it says "This mint listed a
  contact at its last check; MintRadar has no copy of it." (`contactSentence(contacts, listedAtLastCheck)`).
  **Contact checks** (no line under the contacts any more; their facts follow the explanation in the Contact row's ⓘ):
  `src/utils/contactChecks.ts` (`contactChecksLine` / `contactChecksText`) from the probe's `contactChecks`
  (`readContactChecks()` drops malformed entries): "Contact checks: email format recognised, domain has mail records ·
  Nostr contact format recognised · checked 5 min ago". Facts only: format recognised / not recognised per kind (never
  "valid" / "invalid"), `domain has mail records` / `domain has no mail records`, `domain lookup inconclusive` for `null`;
  several entries of one kind are counted ("recognised for 2 of 3"). Never the words verified/trusted/fake
  (`contactChecks.test.ts`). Spec: `e2e/mint-detail-contact-checks.spec.ts`. No operator NIP-05 line (removed with
  `useMintOperatorNip05`).
- **Deposits and withdrawals** (`mintDetail/DepositsPanel.tsx`, `data-testid="md-deposits"`, 2026-12-29; it replaced Units and
  methods): Method | Deposit | Withdraw with the limits (`methodLimitTable`, as on the NUTs tab; "Switched off" for a side
  the mint disabled), the input fee (`feesView`), a line for units no method covers ("Units without a method"), and "Fee
  details" to the NUTs tab. Units in `sortUnits()` order.
- **Change dates** (`src/utils/changeDates.ts`, tests `changeDates.test.tsx`; render parts `components/mint/ChangeDate.tsx`:
  `ChangeDate` "<prefix> <short local date>", `title` = local + UTC; `PendingTag`): read once by `MintDetailContent` from `useMintChanges(url)`
  (`hooks/useMintChanges.ts`, `/api/mints/changes`, with `trackingSince` for the tracking start); a failed request shows no dates. A confirmed change is dated by the `firstSeenAt` of its new
  value (owner's decision); the confirming observation is added to the title as ", confirmed <local> (your time) · <UTC>"
  (`changeMark`). A value seen once (`pending.diff`) shows the dashed muted tag "seen <time ago>, not confirmed yet",
  never a date. Places: Keysets, Fees and limits, Public key, MOTD; Name and Description only in their `title`. The
  backend change log, wallet API `changes` / `changedSince` / `changesPending`, the Nostr `mint_last_change` tag and DMs
  are separate (`backend-api-and-data.md`, "Mint change log"); there is no change-log panel on the page.
  Mint Detail says "coins" in UI text (NUT-03 / 07 / 10 descriptions); "proofs" stays for technical text.
  `installApiMocks` answers the route with no changes and `keysetsSeen: []`. Spec: `e2e/mint-detail-change-log.spec.ts`.
- **Copy buttons:** labelled copy buttons follow the `/for-wallets` code-block pattern (`CopyTextButton`, class
  `doc-copy-btn`, 32 px, 44 px on a coarse pointer, "Copy ..." → "Copied" / "Copy failed" for 2 s, `aria-label`
  "<visible label>: <what>" (WCAG 2.5.3), a polite status). Icon-only copy buttons next to a value (public key, URLs,
  contacts, keyset id, reviewer npub, review link) are one small control with an `aria-label`
  (`copy-buttons.spec.ts`).

## Keysets panel

One `keysetsPanel` (Overview side column at every width); `KEYSETS_HINT` is the ⓘ after the title (review 2026-12-19,
X5, owner; it was the visible `.md-panel-hint` line). Data: the live
probe's `data.keysets`, else, for a mint whose latest probe is not online, the stored `lastKeysets` ([{id, unit, active,
inputFeePpk}], with `offlineSince` and `lastKeysetsCheckedAt` on `/api/mints/known`; null / [] for online mints) captioned
"from the last successful check on {date}"; neither: "Keyset data not available.". These names differ on purpose from
the wallet API's `downSince`/`keysets` (the `/known` shape test forbids those names in `/known`).
- **Order:** ACTIVE keysets first, inactive below, the mint's own order inside each group (display only; the wallet API,
  the stored `last_keysets` and the fee examples use the unsorted list).
- **Fold:** only active keysets by default; `.md-keysets-toggle` ("Show N inactive keysets", "Show 1 inactive keyset",
  "Show fewer"; `aria-expanded`, 13 px, 44 px tall on coarse pointers and up to 700 px) expands the rest. A mint with no
  active keyset, one keyset or no inactive keyset shows everything and has no button. State `keysetsExpandedFor` (keyed
  by mint url, never persisted).
- **Row (variant A, owner; mockup `~/Claude/refs/mintradar-keyset-mockup-1127/`):** line 1 (`.md-ks-top`) = state dot
  (`.md-ks-dot`, filled `--accent` = active, ring = inactive; the word "Active" / "Inactive" in an sr-only span) + unit
  (`.md-ks-unit`, 14.5px, 600) + the id version chip + the input fee in words on the right (`.md-ks-fee`, `keysetFeeText`:
  "No input fee", "0.1 sat per coin", "0.25 cents per coin"; an `InfoTooltip` chip with `KEYSET_FEE_TEXT`: "Input fee in
  parts per thousand of the smallest unit, charged per coin spent from this keyset (150 ppk = 0.15 of a unit per coin).";
  `.info-tooltip.md-keyset-fee-tip` pads it to the 24 px tooltip contract, state `mint-fee-nuts` in
  `e2e/fixtures/tooltipStates.ts`). Line 2 (`.md-ks-bot`, indented 16px) = id + copy button ("Copy full keyset ID") +
  period on the right: "since 20 Oct" (a confirmed `keyset_added` / `keyset_reactivated`, else `keysetsSeen.firstSeenAt`
  from `mint_keysets`; "since before <tracking start>" when it predates tracking), inactive "20 Oct – 3 Nov" (`to` = the
  confirmed `keyset_deactivated`; "before <tracking start> – <to>"), "inactive by 20 Oct" for one already inactive when
  first seen; the full sentence stays in the `title`.
- **Final expiry:** when a keyset states `final_expiry` (live: raw `/v1/keysets` UNIX seconds; offline: stored
  `lastKeysets[].finalExpiry` ISO), line 2 adds "expires 12 Mar 2027" (`.md-keyset-expiry`, `data-testid="keyset-expiry"`,
  title = local time (your time) · UTC); under 30 days or past ("expired 23 Oct 2026") it is `.md-keyset-expiry--soon`
  (`--amber`, 600). Parsing in `utils/keysetExpiry.ts` (0, negative, fractional, non-numeric or after year 3000 = no
  expiry, the backend's `MAX_STORED_EXPIRY_S` bound). No expiry: nothing renders.
- ### Keyset version chip
  Since 2026-12-13 (owner; it was a "v3" chip only) EVERY keyset gets a small mono chip after its unit with its NUT-02 id
  version (`.md-ks-v3`, `data-testid="keyset-version-chip"`), read from the id client-side (`src/utils/keysetVersion.ts`
  `keysetIdVersion`, the patterns of `backend/src/keysetId.ts` `classifyKeysetId` plus v3): **v1** (`00` + 14 hex,
  `KEYSET_V1_TEXT`), **v2** (`01` + 64 hex, `KEYSET_V2_TEXT`: the id also commits to the unit, the input fee and the
  expiry), **v3** (`02` + 64 hex, keysets v3, BLS12-381 keys, `KEYSET_V3_TEXT`), **legacy** (old base64-style ids,
  `KEYSET_LEGACY_TEXT`); an id of no known form gets no chip. The meaning is an `InfoTooltip` (owner: a tooltip, not a
  card). Display only. Tests: `e2e/keysets-v3-ui.spec.ts`, `src/__tests__/keysetVersion.test.ts`.
- Tests: `e2e/mint-detail-keysets.spec.ts` ("Keysets order", "Keysets fold", "Keyset final expiry"),
  `src/__tests__/keysetExpiry.test.ts`, `e2e/mint-detail-w5b.spec.ts` (stored ISO).

## NUTs tab (`mintDetail/NutsTab.tsx`)

Styles in the "phase 4d" block of `MintDetail.css`. Phones (<=860px): one column, Fees and limits before Supported NUTs, and a
supported NUT has a check instead of a "Supported" line (2026-12-29).
- **Supported NUTs** (left): the 14 tracked NUTs in four groups (`NUT_GROUPS` in `mintDetail/nutCatalog.ts`: Deposits and
  payments, Safety and privacy, Locked tokens, Wallet experience; `nutGroups.test.ts` pins that they cover `TRACKED_NUTS`
  exactly once). NUT names come from one list, `NUT_NAMES` (`constants/nuts.ts`). A row (`.nut-card.nut-row`, opens the
  NUT dialog) is the tag, a plain name with one sentence, and the state word "Supported" / "Disabled by operator" / "Not
  supported" (an unsupported name is one step dimmer, >= 4.5:1). Rows have no `aria-label`: their name is their text. The
  summary line is only "<n> of the 14 NUTs we track" (owner, 2026-11-28).
- **Supported vs disabled** (`utils/nutSupport.ts`, both copies identical): an entry that is an object with
  `supported: false` is NOT supported; `supported: true`, an object without a `supported` key, `{}` and any other value
  are supported; an absent key is not declared (`supportedNutKeys` / `isNutSupported`). NUT-04 / NUT-05 with `"disabled": true` (Lek: `"4": { "methods": [],
  "disabled": true }`) is **disabled, not supported**: `isNutDisabled` (only the boolean `true`), `isNutOffered`
  (declared and not disabled), `offeredNutKeys`, `mintOffersNut`. Mint Detail has `offeredNuts` / `disabledNuts` next to
  `supportedNuts` (live `/v1/info`, else the stored `nutsLimits`). The stored `nutCount` already leaves switched-off NUTs
  out. Display only elsewhere: `/api/stats` NUT adoption, the wallet API `nuts` field and the `nuts=` filter
  (`walletApi.ts` `nutsOf`) count presence (not changed: it would change the API). Tests:
  `e2e/mint-detail-disabled-nuts.spec.ts`, `nutFilters.test.ts`, `sharedModules.test.ts`, backend `nutSupport.test.ts`.
- **NUT dialog:** the description and spec link are the shared `NutDescription` / `NutSpecLink` (`components/NutSpec.tsx`,
  text from `NUT_DESCRIPTIONS`; the Stats modal's description is word for word the same, its title reads `NUT_META`'s
  `short`), the fact line "Offered by X of Y online mints." (`nutOfferBreakdown` in `utils/nutFilters.ts`, the same rule as
  the Stats NUT coverage modal; no link), the chip section "What this NUT covers", and for a NUT that is not supported
  "Not listed by this mint" (absent) or "Listed, marked unsupported by this mint" (`supported: false`); nothing is claimed
  while the NUT data is unknown. The title wraps to a second line; descriptions in tiles are clamped to two lines. Tests:
  `e2e/mint-detail-nut-modal.spec.ts`.
- **Side column:** Fees and limits first, then **What works with this mint** (`e2e/mint-detail-nutzap.spec.ts`): Nutzaps (NIP-61) (NUT-07, 10, 11, 12),
  Restore from seed (NUT-09), Live updates (NUT-17), Pay one invoice from several mints (NUT-15), each "Yes, …" / "No, …".
  Since 2026-12-13 (owner; cashu.info's "Authentication" and "Wallet features", in the same list and the same form, no
  sub-heading): **Use without an account** ("Yes, no login required", else amber `.md-works-warn` "No, login required
  (NUT-21, NUT-22)" naming the declared ones), **Safe retry after a dropped connection** (NUT-19 cached responses),
  **Mint several payments at once** (NUT-29, "Yes, up to 100, NUT-29" from `max_batch_size`), **Coins per request**
  ("Up to 1,000" or "not declared": the top-level `/v1/info` `max_array_length`, not a NUT, so no "Yes"; live answer,
  else the stored `maxArrayLength`). WebSocket is not repeated (it is "Live updates"). Numbers from the mint are used only
  as whole numbers 1 to 1,000,000 (`infoCount` in `MintDetail.tsx`, `maxArrayLengthOf` in `prober.ts`).
- **Fees and limits** (`components/mint/MintFeesLimits.tsx`, logic in `utils/feesLimits.ts`; `.md-panel.md-fees-limits`;
  only for a tracked mint). Facts only, no scoring change, no request of its own. Header `.md-fl-head`: the title, "Limits per
  payment, as the mint declares them." under it (2026-12-13), and an ⓘ (`about="Fees and limits"`, `LIMITS_NOTE`: "Limits are declared by the mint.
  Lightning fee reserves depend on the invoice and are known only when a quote is requested, so MintRadar does not show
  them."); the explanation is never in the body or a `title`.
  - **Limits table B** (owner, 2026-12-13) from `methodLimitTable()`: Method | Unit | Deposit (mint) | Withdrawal (melt)
    over `knownMint.mintMethods` / `meltMethods`; the method as the mint names it in the mono face (`bolt11`, not
    "Lightning") with `MethodLegend` under the table; units of one method whose limits are the same on both sides share
    one row ("sat · usd · msat", cashu.info does not merge: 18 rows for testnut); "1 – 1,000,000", "from 1", "up to …",
    "no limits declared", "—" where a side does not offer the method, "switched off" for a side the mint switched off. A
    limit that is missing or not a non-negative integer is never shown as a number. Method and unit names must match
    `[a-z0-9_-]` (untrusted text); numbers use `toLocaleString('en-US')`. Compare keeps `limitRows` / `limitTable` and
    its words.
  - **Input fee rows** under the table, below a rule (`.md-fl-fees` border-top, 2026-12-13: they read like one more
    table row), one per unit ("Input fee · <unit>", `data-testid="mint-fees"`, `.md-fl-fees`, sat
    first), from the keysets the Keysets panel shows (`feeKeysets`). `feeExamplesOf()` (`utils/feeExamples.ts`,
    **byte-identical copy of `backend/src/shared/feeExamples.ts`**, pinned by `sharedModules.test.ts`) takes per unit the
    HIGHEST `input_fee_ppk` among the ACTIVE keysets (never an average; inactive keysets never count; a keyset with no or
    an unusable `input_fee_ppk` uses the NUT-02 default 0) and computes the fee of spending 1, 16 and 100 coins by the
    NUT-02 rule `ceil(sum ppk / 1000)` in integer arithmetic. Value in two lines: `.md-fee-rate` "0.15 sat per coin · 150
    ppk" (`formatFeeRate(ppk)`, integer arithmetic: 1 -> "0.001", 150 -> "0.15", 1000 -> "1", 1500 -> "1.5") and
    `.md-fee-examples` (12 px, muted) "You pay (rounded up per payment): 1 / 3 / 15 sat for 1 / 16 / 100 coins".
    `feeUnitLabel()` changes only the label: `sat` stays, `usd` / `eur` read "cents", others as the mint states them; no
    number is converted; the row label keeps the raw unit ("Input fee · usd"). A fee row carries an ⓘ
    (`FEE_PER_COIN_TEXT`: "Your balance is made of many small coins. The mint charges a small fee per coin used and rounds
    the total up, so small payments cost relatively more. Fewer, larger coins keep fees low."; `md-info-label-tip`,
    `about="input fee in <unit>"`). Other values: "No input fee" (one line, no ⓘ), "Keyset data not available yet", "No
    active keyset". UI text says "coins", never "proofs" or "ecash notes" (the wallet API keeps `feeExamples` / `proofs`
    / `input_fee_ppk`).
  - **Fee dates:** "since <date>" under each fee row (last confirmed `input_fee_changed` of that unit; a merged "multiple
    changes" day row dates it too), "Show fee history" / "Hide fee history" listing previous values ("100 ppk · 0.1 sat
    per coin · 20 Oct – 23 Oct", the oldest "before <tracking start> – …"), or "unchanged since <tracking start>".
  - **No source line** since 2026-12-13 (owner): the "declared by the mint in /v1/info · fetched 5 min ago" footer
    (`.md-fl-note`, `limitsSource()`) is gone; the subtitle says the mint declares the limits.
  - **Layout and no shift:** label left / value right (`.md-info-row`), the value wraps under the label at 480 px and
    below, `overflow-wrap: anywhere`, all text 12 px or more. While the probe is pending the fee block is a "Checking
    keysets…" row with `min-height: calc(<units listed> * --md-fl-row-h)` (`reservedFeeLines()`); `--md-fl-row-h` is 47
    px (78 px at 480 px and below), and once the change data is there the dates line is reserved too (`--md-fl-date-h`,
    21 px per unit).
  - Tests: `feeExamples.test.ts` (backend), `feesLimits.test.ts`, `e2e/mint-detail-fees-limits.spec.ts`.

## History tab (`mintDetail/HistoryTab.tsx`)

Helpers in `utils/historyTimeline.ts` (unit test `historyTimeline.test.ts`), styles in the "phase 4c" block.
- **Period switch** "24 h / 7 days / 30 days / 90 days" heads the tab; the **metric switch** (Latency / Uptime / Score)
  sits in the chart panel's head ("Latency, 7 days", "From Nuremberg.").
- **Four figures in one frame** (`.md-hist-summary.md-hist-figs`): average latency, average uptime, "Average Reliability
  Score" (band word and "Lowest N, highest M" from the chart points), outages in 30 days
  (`data-testid="outage-tile-count"`, label `outagesCountLabel(count)`). The line under latency and uptime compares with
  the period before (`compareSentence`: "35 ms faster than the 7 days before", "Same as …", "Not enough history to compare
  yet"). The outage line is `outageFigureNote`: "Down for … now" while an outage is ongoing (NEVER a time since the last
  outage), else the mean time to recover, "(longest …)" when there were several, and ", the last one 15 days ago"
  (`roughAgo`).
- **Chart** at full width, 220px tall, lazy (`MintDetailHistoryChart.tsx`); the latency axis starts at 0
  (`latencyScale`, `utils/chartScale.ts`); axis ticks "60 ms" in the text face; the line animation is 350 ms; the X axis
  has 12px right padding at every width; on phones (<=640px) every second X label (`narrow`).
- **What happened** (`.md-events`): the outages of the last 30 days and all software changes on one timeline, newest first
  (`buildHistoryEvents`): "Not answering for 10 min" (+ "so far" while ongoing, the start time, the stored last error on
  the ongoing outage only), "Updated cdk-mintd 0.17.7 to 0.18.3", "Switched software from Nutshell 0.20.3 to cdk-mintd
  0.17.2" (the part before "/" changed), "First seen running …". Marks by kind, never copper (copper = clickable): outage
  red (ongoing with a halo), update a green ring (`--green-bright`), switch of software a grey dot, first sighting a small
  faint dot (`.md-ev-update` / `.md-ev-switch` / `.md-ev-first`). There is no separate version-history or outage table.

## Audit tab: cashu.info and IMF (2026-12-25)

Owner-approved mockup v4 (2026-12-24, artifact TUNpYBBo5zipKyHYLpKxyG). Where this block and the older bullets below differ, this block wins.
- **One panel, both audits added up:** `buildAuditTabView()` (`src/utils/auditBoth.ts`) merges `adaptAuditCz()` and `useAuditImf()` (`GET /api/mints/audit-imf`). Headline, chart, four tiles and the list filters are sums (average time weighted by the swaps that worked). "via cashu.info and IMF"; one bar per audit with its number of swaps, "no swaps" when none (`AuditSources`, `data-testid="audit-sources"`). Links: "Open this mint on cashu.info" and "Open this mint on audit.imf.gg" (`/mints/<their number>`, `mintId` of the route; no link when IMF has no swap with the mint in 30 days).
- **Without IMF data** (no sync yet, request failed) the tab is cashu.info alone: one bar, no tags. A mint only IMF knows shows IMF alone. The split into two tabs or panels was rejected by the owner, as was an "unclear" category.
- **List:** each row names its audit (`.au-tag` in the When cell: a second column on wide screens, beside the time on phones; not a table column, so the `nth-child` rules stay valid).
- **"Success, this mint" = worked / (worked + failed because of this mint)** (`auditSuccessTile`); it was (total − blamed) / total, which counted failures elsewhere as successes. "Swaps worked" in the figure strip is the same share over the window the score takes (`workedSwaps`, `auditWindows.ts`); without a stored count of successes the old share. Nothing usable for the score (none, or only IMF with fewer than 10 swaps): "No data" / "Fewer than 10 swaps".
- **Opens on 30 days** when the last 7 are empty and older swaps exist (`openingPeriod`). Under 5 swaps, or none, the big number is grey (`.au-verdict-few`), neither red nor green.
- Weeks at 30 days: IMF swaps fall into cashu.info's stored weeks by UTC day; without stored weeks the last 28 days.

### Audit tab, older description (cashu.info only)

`mintDetail/AuditTab.tsx`, `components/AuditCzCards.tsx`, adapter `src/utils/auditCz.ts`, classes `au-*` in the "phase 4e"
block of `MintDetail.css`. The whole tab is `.md-audit` (one grid column `minmax(0, 1fr)`, so the swap table never widens
the page).
- **Source (until 2026-12-25):** the tab showed cashu.info only. audit.8333.space is no longer shown nor synced; the DB columns, `/api/mints/known`'s 8333 fields, `/api/mints/swaps`, the wallet API and `/health`
  `sources.audit8333` are unchanged. Shown when the mint is covered AND the backend has a stored detail; otherwise the "No
  audit data available" panel ("No audit data available for this mint.") with `auditNoDataText()` as its ⓘ. While the
  request runs the tab shows "Loading audit data…" (`.md-audit-loading`, see "Audit deep link").
- **Data:** `useAuditCz()` (`src/hooks/useAuditCz.ts`) makes ONE request to OUR `GET
  /api/mints/audit-cz?url=…&days=30&limit=500&direction=both`, only while the Audit tab is active (database-only, never to
  cashu.info); returning to the tab reuses the cached query; the breakdown row does not use it. `detail` = the validated
  subset stored by the 30-minute cron (every field optional), `swaps` = our stored swaps of both directions, newest first.
- **Adapter:** `AuditCzView` has `verdict` (`auditVerdict`: total, blamed, failedElsewhere, ok; null without usable
  totals), `directions`, `avgSwapTime`, `daily`, `long`, `since`, `swaps`; `filterAuditSwaps`. Components `AuditVerdictBlock`,
  `AuditStack`, `AuditDirections`, `AuditDays`, `AuditSwapList`.
- **One window:** every figure and the list show the same 7 days the score's short window reads (the adapter drops stored
  swaps older than 7 days). The long window ("Last 28 days: …") and "Since 1 Aug 2026: …" are extra lines of the verdict.
- **Header:** "Audit stats · via cashu.info ⓘ · synced …" (40+ spec checks pin it; "synced just now" under a minute; "not
  updated recently" after **90 minutes**, the detail job runs every 30). The ⓘ (`cashuInfoViewText()`) says the score uses
  the combined 7-day number and deposits / withdrawals are the same data split by direction.
- **Verdict panel** (`.md-audit-collapsible`): the big number of failures cashu.info puts on this mint (`.au-headline-n`,
  `data-testid="audit-verdict-n"`, red when above 0; its `aria-label` is the whole headline `auditVerdictHeadline()`)
  BESIDE its words (`auditVerdictSentence()`: "failures caused by this mint in 126 swaps over 7 days"), on phones too;
  `AUDIT_SCORE_HINT`: "The Reliability Score counts only the failures cashu.info puts on this mint. A payment that fails
  somewhere else on Lightning is not held against it."; the bar (`AuditStack`: succeeded / failed elsewhere / caused by
  this mint; legend with numbers) with its note `SWAP_STRIP_FAILED_NOTE` (`data-testid="audit-swap-bar-note"`) when it
  holds red; the source line "Data from cashu.info, synced … Open this mint on cashu.info" (`.md-audit-src`).
- **Colour rule:** red (`--red`) is ONLY the failures attributed to this mint (verdict number above 0, `.au-seg-mint`). A
  single failed swap is amber (`.au-res-fail`, `.au-seg-fail`): cashu.info gives the blame as a 7-day total, not per swap,
  so a row cannot say who caused it. "Failed elsewhere" is a hatched neutral. Grey rows (below minimum, auditor balance,
  pending) keep `audit-swap-row-neutral` and are not in the "Failed" filter.
- **Four figures in one frame** (`.au-figures`, `AuditDirections` data): Deposits (mint) = `swaps7d.asDest`, Withdrawals
  (melt) = `swaps7d.asSource` ("56 of 62", "N failed"; "No data" for a direction without numbers; tooltips `depositsTileText()` /
  `withdrawalsTileText()`: "Deposits into this mint (mint operations) in the last 7 days, counted by cashu.info: successful
  of all." / "Withdrawals from this mint (melt operations) in the last 7 days, counted by cashu.info: successful of all."),
  success rate, average swap time (`avgSwapTime`); one row above 900px, 2 x 2 below; condensed
  readout face, no mini bars. Below 400px the tiles pad less and labels wrap. `data-tile` = `mints` / `melts` / `avg`.
- **Swaps per day** (`AuditDays`, MintRadar's own count per UTC day, `daily7d`; only when a stored day has swaps) with the
  count and weekday under each bar; **Column readout:** hover (mouse), tap (touch) or focus (keyboard, each column is a
  tab stop) shows date and figures above it (`.au-day-tip`, `data-testid="audit-day-readout"`, aria-hidden: the column's
  aria-label says the same) and dims the other columns; a tap elsewhere, a second tap or Escape closes it. Same in Swaps
  per week. Spec: `e2e/ui-followups-1126.spec.ts`.
- **Recent swaps** (`AuditSwapList`, its own panel): ONE table When, Direction, Other mint, Amount, Fee, Duration, Result;
  the filter "All / Deposits / Withdrawals / Failed" with counts (`aria-pressed`, beside the title on desktop; at ≤420px
  the visible labels read "All · In · Out · Failed" via `data-short` + `::before`, text content and accessible name
  unchanged); 8 rows until "Show all (N)"; a filter change folds the list again. Result is text: "Succeeded" for OK, any
  other state in the source's words (amber), neutral rows muted. Failed rows name the step in plain words: "failed at
  swap / deposit invoice / issuing coins / Lightning quote / Lightning payment" (`AUDIT_CZ_STAGE_TEXT`).
  - **Failure reason:** a not-OK row carries the swap's `error` as a `title` (at most 200 characters, cut with "…") and as
    `<span className="sr-only">` after the visible text (not cut at 200; the endpoint stops at 300). Grey rows start the
    title with "Not counted against the mint: …". No error text → no title, no hidden element; OK rows never get either.
    The text is untrusted: `cleanAuditError()` drops control, zero-width and bidi-override characters, turns line
    breaks/tabs into spaces, collapses whitespace and caps at 300; React renders it as text only. `auditCzStateTitle()`
    builds the title. `.audit-swaps-table-wrap` is `position: relative` so the sr-only span cannot widen the page.
  - **State text** (`AuditStateText`) puts a `<wbr>` after every "_" so it breaks at natural points;
    `overflow-wrap: anywhere` is the last resort. **Duration** (`formatSwapDuration`): under 1 s "640 ms", under 60 s
    seconds with one decimal, cut not rounded ("10.9 s"), from 60 s the two biggest units, cut, a zero part left out ("1
    min 2 s", "4 h 48 min", "2 d 3 h", "1 d"); `DurationText` wraps each pair in `.audit-dur-pair` (nowrap), so it breaks
    only between pairs.
  - **Phones (767 px and below)** and a table box narrower than 560 px (`.audit-swaps-table-wrap` is a size container,
    `@container (max-width: 559px)` repeats the phone rules): four columns (Direction, Other mint with an ellipsis,
    Amount, Result) in a fixed layout that fits 320 px; filter buttons 44 px high.
- Never merged into any MintRadar number or the Reliability Score. cashu.info's own score, scoreParts and reviews are
  never stored, requested by the frontend or shown. cashu.info sends no IP address.
- Tests: `src/__tests__/auditCzView.test.ts`, `e2e/mint-detail-audit-cz.spec.ts`, `e2e/mint-detail-audit-split.spec.ts`,
  `e2e/mint-detail-audit-header.spec.ts`, `e2e/ux-audit-1115-mint-detail.spec.ts`.

### Audit deep link

On a phone (stacked layout, 768px and below) the right column (`.md-right`) sits BELOW the tab. While `/api/mints/audit-cz` loads, the
placeholder `md-audit-loading` has `min-height: 480px` (every width since 2026-12-22, M4: on a desktop the page collapsed for a moment): below the fold
of every phone and smaller than the smallest loaded audit card, so the right column never enters and leaves the first
screen (it caused a 0.137 shift on a `#audit` deep link at 390 x 844). Cost: a mint WITHOUT audit data shows blank space
under the loading line for the load time (shift still below 0.05). Test: `e2e/layout-shift-tools-mint.spec.ts` ("#audit
deep link at 390px": the right column is below the first screen while audit-cz is held and once loaded, shift below 0.05).

## Reviews tab (`mintDetail/ReviewsTab.tsx`)

Styles in the "phase 4f" block.
- **Summary** (`.md-rv-sum`, left; above the list below 1100px): the average as a readout and stars, "<n> reviews, <n> with
  a rating", one bar per star 5 to 1 (`summary` prop from MintDetail: `tileAvgRating` / `tileReviewCount` and the counted
  ratings, operator reviews not counted), the NIP-87 sentence "Reviews are signed Nostr events (NIP-87): you can check who
  wrote one and that nobody changed it, not that it is true." followed by `REVIEWS_NIP87_TEXT`, the operator note, and the
  actions under the text at the left: the full-width copper "Write a review" / "Log in to write a review" button
  (`.reviews-write-btn`, `data-testid="reviews-login-btn"` logged out; it dispatches `mintradar:open-login`). "Log in with
  Nostr" in the reviews box and the watch-login modal is a filled copper button.
- **List** (`.md-rv-list`): one switch "All N / 5 stars N / Critical N" (`.reviews-filter-chip`, `aria-pressed`) and a
  check box "Hide anonymous (N)" (`.md-rv-toggle`); rows with stars and date on one line, the comment at 16px, "Rated
  without a comment." (`.review-no-comment`, not a `.review-comment`) for a rating without text; a reviewer without a
  profile name has ONE line (the short npub; `.review-author-npub` only with a profile name); "Open this review on Nostr"
  has an `aria-label`; coloured avatars (a tested palette). Pager "Page N of M" between two outlined 36 px arrow buttons
  (`.reviews-page-of`).

## Mint QR dialog

Approved mockup `~/Claude/refs/mintradar-compare-mockup-1128`. The trigger stays "Mint QR" (owner; the 2026-12-16 review proposed
"Add to wallet", the owner kept "Mint QR" the same day). The dialog
(`.qr-modal`, 440 px like every dialog since 2026-12-16; a bottom sheet on phones), desktop order: header (icon, "Add to wallet", mint name, close; the title wraps), then, only for a
test mint or a mint that did not answer its last check, one amber sentence (`.qr-modal-warn`,
`data-testid="qr-modal-warn"`: "Test mint: its ecash has no value." / "This mint did not answer its last check."), the
240 px code, "Scan with any Cashu wallet app", the URL as plain text in a box and under it one full-width copper button
"Copy mint URL" (`.qr-modal-copy`, "Copied" with a check for 2 s). Phones (<= 767 px, owner): the same elements reordered
with `order` (header, amber line, address, Copy mint URL, then a 200 px code with "Scan from another phone"), since a phone
cannot scan its own screen. The white frame has no padding of its own: the white around the code is exactly the standard
4-module quiet zone the SVG draws. Not offered for archived mints. Tests: `e2e/addmint-qr-polish.spec.ts` ("Mint QR
dialog"), `e2e/copy-buttons.spec.ts`, `e2e/mint-detail-qr-warn.spec.ts`.

## Learn index and article

`Learn.tsx` / `Learn.css`, `LearnModule.tsx` / `LearnModule.css`, mockups `learn.html` and `learn-module.html`.
- **Index:** the five modules are an ordered list (`.learn-mod`): number | title (the row's one link, stretched over it) +
  summary | "N min"; phones have "Read module N · 2 min" on one line under the summary (X5, 2026-12-22). Beside it (below 860px under it) **The short version**: three sentences
  for a reader who will not take the course. The page description says "Five short modules, about N minutes in all"
  (summed from `readingMinutes`). No module icons. Learn and Wallets grids use `minmax(340px, 1fr)`.
  Layout spec: `e2e/learn-cards.spec.ts`.
- **Texts:** module titles in sentence case ("Cashu basics", "Understanding the risks", "How to choose a Cashu mint",
  "Getting started with a wallet", "Safe habits"; `LEARN_MODULES` and each module's h1), summaries without dashes; Module 1
  uses commas instead of dashes, "bitcoin" for the currency, the numbered steps as a four-part strip `.learn-flow`.
  Modules 2 to 5 keep their wording.
- **Article:** 17px, line height 1.62, column at most 68ch (16px on phones), "Module N of 5, M minutes" above the title,
  "← All modules", "Previous, module N" / "Next, module N" in the footer, the Key takeaway in sentence case with a 20px
  sentence (`KeyTakeaway.css`).
- **Reading time rule:** `readingMinutes` per module in `LEARN_MODULES` (`src/constants/learnModules.ts`) = `max(1,
  ceil(words / 200))`, words = whitespace-separated tokens of the visible text of the rendered module (headings,
  paragraphs, lists, table text, diagram labels; without `pre` code blocks, `svg`, `aria-hidden`/`hidden`/`.sr-only` text
  and the page chrome). Standalone punctuation tokens count as words. **The number cannot drift:**
  `src/__tests__/learnReadingTime.test.tsx` renders every module and fails when a constant differs, printing the
  expected value. **To refresh a number:** run that test, copy the `Set readingMinutes: N` value into `learnModules.ts`.
  A new module needs a component in that test's `MODULE_COMPONENTS` map as well as its registry entry.


## Overview rows after the 2026-12-16 review (OV1, OV2)

- **Nostr contact that is not a key** (e.g. Minibits' placeholder "npub…"): the value as published plus "(not a Nostr key, as published by the mint)" (was "· format not recognised", which read like a page error). No copy button, no link.
- **Signed health record** is one label / value line like the other rows: label + ⓘ (`HEALTH_RECORD_TEXT` in `utils/healthRecord.ts`), value "Last published 2h ago · View on Nostr ↗" (`.md-hr-view` is a copper inline link now, 44 px tap band on touch via `::before`; it was a 32 px outlined button). The For developers box is described under "Overview tab"; an archived mint shows "No current record" and the ⓘ only.

## Mint Detail tabs after the 2026-12-16 review (HI1, HI2, NU1, NU2, AU1–AU3, RE1)

Owner-approved second review (artifact WzgoLDRrDeVCpE7KU3zU9M); specs in `e2e/review-1216b.spec.ts`.
- **History (HI1):** the period switch and the metric switch (Latency · Uptime · Score) share one control row above the four figures; the chart stays its own panel ("Latency, 7 days"). The outage figure follows the period (`outageFigureForPeriod` in `utils/historyTimeline.ts`): 24 hours / 7 days count the outages that overlap that span, with "N in 30 days" (or "None in 30 days") under it; 30 / 90 days show the 30-day count and the recovery sentence as before (the outage list holds 30 days).
- **History (HI2):** the "Outage" / "Software" word ends a row only in the All view, and only when the list holds both kinds; then an All · Outages · Software switch sits in the "What happened" head.
- **NUTs (NU1):** "What works with this mint" first (left column), then "Supported NUTs": the count line ("All 14 NUTs we track" when none is missing) and the 14 NUTs as chips in number order (copper-green supported, amber switched off, red missing; each opens the NUT modal; touch band 44 px). The grouped rows with one sentence each are behind "What each NUT does", closed at every width (owner, 2026-12-16); opening it scrolls the list to its top under the navbar (`scrollIntoView` on `toggle`, smooth unless reduced motion; `scroll-margin-top: nav-h + 16px`). Fees and limits alone on the right.
- **NUTs (NU2):** the ⓘ of Fees and limits sits right after its title.
- **Audit (AU1):** the success tile is "Success, this mint · 7 days" = (total − failures attributed to the mint) / total, so it agrees with the verdict sentence; the plain rate goes under it ("87.5% counting failures elsewhere") when it differs (`auditSuccessTile`). The sync time is in the heading only; the footer is just "Open this mint on cashu.info".
- **Audit (AU2):** Swaps per day / per week span the whole panel, columns 160 px tall (`BAR_MAX_PX` 150).

### Report 1216c (owner-approved 2026-12-16, artifact QnAd9FE1ET4VnZoFYGsCLr; `mintDetail/css/15-report-1216c.css`)

The two lines above (HI2, AU2) are superseded:
- **History › What happened (H1):** the All · Outages · Software switch (with counts) is ALWAYS there. With
  `outageCount === 0` (a real answer, not a failed request) the first row is "30 days ✓ **No outages**" (`data-testid="md-ev-none"`, green check);
  "Outages 0" shows that row. The old `.md-hist-none` sentence above the list is gone. X3 (2026-12-22): no kind column and
  no second line there (an outage is two failed probes in a row, so "answered every check" could be false); the panel says
  "Outages cover the last 30 days.".
- **Audit (AU1):** ONE panel (`.md-audit-one`, `data-testid="audit-panel"`): head = "Audit stats", "via cashu.info", ⓘ, sync
  time, the 7 days / 30 days switch on the right; body = verdict + bar + legend left, the small chart right (`AuditDays` with
  `today` → `.is-today`, or `AuditWeeks` on 30 days): columns 84 px tall (`BAR_MAX_PX` 84), at most 26 px wide, count
  above; then the four figures as a strip with dividers (no box), then "Open this mint on cashu.info". Phones (≤767 px):
  stacked, figures 2 × 2. Recent swaps stays its own panel.
- **Recent swaps (AU2):** fixed column shares (`<colgroup>`, 11/24/37/10/8/10 %), order When · Result · Swap · Amount · Fee ·
  Time; Swap = "Withdrawal to host" / "Deposit from host"; Fee "3 sat"; "Duration" → "Time"; "Show all (18)" → "Show all
  18 swaps". Phones keep the AU3 card (the "to/from" word hidden).
- **Review dialog (RV1):** title "Review {mint}" (the dialog's name), sub "How did this mint work for you?"; outline SVG
  stars 38 px in 44 px buttons; hover / keyboard focus previews half-filled stars and the word, a click fills them; scale
  `RATING_WORDS` (reviewFormat.ts): 1 Avoid it · 2 Often fails · 3 Works, with problems · 4 Works well · 5 Works great, shown
  "4 · Works well" (prompt "Choose 1 to 5 stars"); "Signed by" with a neutral S4 chip "Browser extension" / "Remote signer"
  / "nsec"; field "What should others know? (optional)", placeholder "Deposits, withdrawals, fees, outages…", counter
  "0 / 500"; ABOVE the buttons "Your review is public on Nostr. If you review this mint again, the new review replaces this
  one." (kind 38000, d = mint URL; it said "Published permanently", which was not true); buttons Cancel + "Publish review".
  Pinned by `e2e/report-1216c.spec.ts`.
- **Audit (AU3):** the filter chips keep the desktop words on phones ("Withdrawals" cut to "Withdr." at 420 px and less); each swap is a two-line card on phones ("Withdrawal · 5 sat" with the result right, then the other mint and when).
- **Reviews (RE1):** copy npub / open on Nostr / copy link are items of one ⋯ menu ("Review actions", role menu, Escape returns focus; hidden until hover/focus with a mouse, always shown on touch); a rating without a comment starts under the name like a comment; "Hide anonymous" is the copper check box of Filters; 10 reviews at once with "Showing 1–10 of N" and "Show 10 more" (`REVIEWS_PER_PAGE` 10; a review deep link shows every review up to it).

## Lightning panel and Specification (2026-12-20, report D4)
- Overview right column: How the score is made, **Lightning** (`pages/mintDetail/LightningPanel.tsx`, CSS `css/16-lightning-1220.css`), Keysets (`.md-spec`). Since 2026-12-29 Deposits and withdrawals is a card of its own after the score, the "Specification" heading is gone and the Lightning title has no icon (owner).
- Lightning reads `useLightningPublic()` (`GET /api/mints/lightning`, one request for all mints, 5 min stale time). It shows nothing for a mint without a check from the last 7 days; a failed request shows `LoadError`. Rows: the node (alias, else the short key; label "Reached through" when `via` is `hint`, i.e. the mint's own node is private behind it), channels, capacity (BTC), hosting network, short node key, a note when the node is not in the public graph or when other mints use the same node (chips link to them), a plain link to mempool.space (no request from our page). Facts only: no score, no colour verdict, no methodology change. The alias is untrusted text and is rendered as text. Formatting helpers: `utils/lightningFormat.ts`.
- Get in touch and Network stay in the left card as before (owner, 2026-12-20: nothing is hidden behind a "Technical details" fold).

## NUTs tab and Audit additions (2026-12-20, report D7, D8)
- **NUTs tab:** the line under "Supported NUTs" adds " · network median N" (median count of tracked NUTs over the online, non-archived mints; `utils/networkNutMedian.ts`, hidden for fewer than 5 mints) and, when a tracked NUT is not offered, "Missing: NUT-15 (name), ...".
- **Audit, Recent swaps:** the "N failed: Lightning payment 2, ..." stage chips (D8) were built and removed on 2026-12-20 (owner: the Failed chip already lists them; each failed row still names its stage).

## Figure strip: sixth tile "Swaps worked" (2026-12-20, report D2)
`MintSummaryStrip` has a sixth tile after NUTs supported: the share of swaps without an attributed failure over the deciding audit window (same numbers as the Audit row of the score: `decidingAuditWindow`), with "N of M in D d" under it; "No data" while the audit is not scored. Since 2026-12-29 a second line says "N more failed elsewhere" (failures not caused by this mint), so the tile and the Audit tab add up. Desktop six columns, 3 x 2 up to 1100 px, on phones the score spans row one and this tile spans the last row. `data-testid="md-summary-swaps"`. The TLS row of the Network card was already amber from 30 days before the end (D3, `networkInfo.ts`).

## Percentile chips (removed 2026-12-20)
Built (N6) and removed the same day on the owner's decision ("does not fit there").

- **Supported NUTs chips (2026-12-20):** supported NUTs first, the missing and the disabled ones last (each group by number).

- **Lightning panel and Fees and limits (owner review 2026-12-20):** the node name links to mempool.space (`.md-ln-namelink`), the two explanatory paragraphs live in the ⓘ, Channels and Capacity stay separate rows, shared mints show a `Share2` icon with "Shared with N other mints" and amber chips with the mint's 20 px icon (`MintFavicon`, monogram when it has none), never underlined, also on hover. Fees and limits: the limits table is a raised block with the method as a green chip (`.md-limits-table`), tighter cell padding at 480 px and below (320 px no-overflow spec).

- **Lightning node key and "checked" (owner 2026-12-20):** the node key row has a copy icon (full key, `md-ln-copy`, Check icon for 2 s). The "checked N h ago" line is gone: the node is read once a day, no other panel shows a check time.
- **Fee table (owner-approved mockup 2026-12-20, item 8):** the input fees sit in the same raised block as the limits table. From 560 px of panel width (container query on `.md-fees-limits`) each fee row is a grid Input fee | Per coin | You pay | Last change under a header row (`.md-fee-head`, decorative); narrower they stack inside the block. Texts, the history toggle and the pending tag are unchanged. The pending reservation adds the header height (`--md-fl-head-h`) and the row height is 49 px in the grid (`--md-fl-row-h`, midpoint of a "No input fee" row and a fee row, min row 66 px).

## Report 2026-12-22 (owner approved D1, D3 to D7 and U1 to U6; D2 rejected)
- **U1 cards:** `.mint-card.offline` is darker than a live card (`--bg2` 45 % over `--bg`, border `--text` 14 %); an archived card says "Archived" once (state word, muted). Sorting by Reliability Score keeps offline mints after every online one in both directions, among themselves by their last score (`reliabilitySort.ts`, `mintSort.ts`); the minimum-score filter still counts an offline mint as 0 (`listReliabilityScore`).
- **U2 header:** the state reads "Offline for 5 days" (hours under a day, "Offline" under an hour) from `offlineSince`, else `lastOnlineAt`. The probe error chip that stood after it was replaced by the state notice (2026-12-29).
- **D4 Lightning label:** `cardLightningLabel` treats a side with NUT-04 / NUT-05 `disabled: true` as off, so such a mint reads "LN out" / "LN in" (card, CSV, wizard filter and reason).
- **U3 limits table:** units of up to 8 characters never break inside (`.md-unit-nw`).
- **U4 fee table (from 560 px of panel width):** the value on the first line, its explanation under it (0.1 sat / 100 ppk; 1 / 2 / 10 sat / for 1 / 16 / 100 coins; date / "unchanged since"). The words the header row already says (`.md-fee-narrow`) are visually hidden there and shown in the stacked phone layout; the text content is the same in both.
- **U5 History:** the "All" count is the number of events (the "No outages" row is not one); the metric switch no longer sits 6 px off its row.

## UI/UX round 3 (owner-approved 2026-12-22)
- **D1:** the "How the N is made" panel is not shown up to 768 px; phones open the same rows from "How it is made" in the figure strip. The dialog carries every note of the panel (`ScoreBreakdownRows`).
- **D2, History:** the figures are the switch of the chart (latency, uptime, score); the period stands alone above them, the same rule as on Stats.
- **D3, NUTs:** two columns on desktop; the Supported NUTs card keeps its layout (owner).
- **D4, Reviews:** rating summary beside the list on desktop, above it on phones.
- The watch star is `components/mint/WatchStar.tsx` (card and list row); logged out it opens the login dialog (`stats-dashboard-watchlist-ui.md`, "UI/UX round 3").

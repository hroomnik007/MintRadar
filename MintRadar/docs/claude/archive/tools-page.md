# Archive of tools-page.md
> History only: sections moved out of `docs/claude/tools-page.md` because they describe superseded or removed behaviour. Do not read this for current rules.

### "Look up a mint" card — added then removed (2026-09-09 → 2026-09-10, commits `af595c4`/`efb19ec`)

A third Tools card (`MintLookup` component) briefly existed as an entry point into Mint Detail:
took a mint URL/hostname and navigated to `/mint/{encodeURIComponent(trimmed)}`, relying on
`resolveMintDetailUrl`'s existing bare-host canonicalization — no mint-info UI of its own. Removed
the next day: the component, its `.mint-lookup-*` CSS, the `#lookup` deep-link hash branch/anchor,
and the `tools-mint-lookup` e2e spec are all deleted. **At that time Tools had just the Wizard +
Inspector row** (a third card, the Payment request inspector, was added 2026-10-21, see below; it is not a mint lookup). `resolveMintDetailUrl` and the `/mint/:slug` route themselves are
untouched, so pasting a bare host into the address bar still resolves correctly; only the Tools-page
entry point for doing that was removed.


---

## Full text before the 2026-12-07 condensation

> The whole chronological file as it was before `docs/claude/tools-page.md` was rewritten as current state by component. Kept so that no fact or reasoning is lost; where it disagrees with the current file, the current file wins.

> Note: references like "see X below" in this file may point into another docs/claude file; the map is the index in CLAUDE.md.
#### "Look up a mint" card — added then removed (2026-09-09 → 2026-09-10, commits `af595c4`/`efb19ec`)
Historical, no longer describes the current code: moved to `docs/claude/archive/tools-page.md`.

#### Tools page layout — iterations and final state

Two desktop-layout attempts for the Tools page (`Tools.css`/`Tools.tsx`) were tried and reverted before landing on the final, minimal fix:
- **Attempt 1 (rejected):** `max-width: 420px` on individual elements (`.token-input`, `.tool-btn-primary`, a `.wizard-options-compact` modifier on the Small/Medium/Large option rows). Created dead space inside the panels on wide screens.
- **Attempt 2 (rejected):** `max-width` on the whole content grid via a centered container. Created empty margins on very wide monitors (32"+).
- **Final state:** layout reverted to full width everywhere — panels, the token textarea, and the Small/Medium/Large option rows are all 100% width again, matching the pre-iteration baseline. The only surviving change is the "Inspect Token" button: it got its own `inspect-token-btn` class (kept separate from the shared `.tool-btn-primary`), with `max-width: 280px` and centered, desktop-only.
- Mobile layout was never touched across any of these iterations — confirmed correct throughout.
- The "Tools desktop fix" and "Tools v2" tabs documenting the two rejected attempts lived in `mintradar_redesign_mockup.html`, which has since been deleted (see "Visual Redesign" above) — this list is now the only record of what was tried and why it didn't work.
- **2026-09-20 — wizard button width matched to `inspect-token-btn`.** The wizard's "Find my mints →" button (renamed **"Find my mint →"**, singular) used to render at the full column width on desktop, visibly wider than the Token Inspector's button beside it — it had only `.tool-btn-primary` (100% width), never `.inspect-token-btn`'s desktop-only cap. It now also carries a `.find-my-mint-btn` class, added to the same `@media (min-width: 901px) { max-width: 280px; margin: 0 auto; }` rule as `.inspect-token-btn`, so the two buttons line up at the same width. Mobile (full-width) is unchanged for both. Same pass: **"← Start over"** (the results-screen reset, distinct from the mid-wizard "← Back") got its own `.wizard-start-over-btn` class — the same tonal outline recipe used by `.submit-btn`/`+Watch`/etc. app-wide (`--green-soft` background, `--green-soft-strong` border, `--green-bright` text, `var(--radius-m)`) — instead of sharing `.wizard-back-btn`'s tiny 11px muted text-link style, which read as an afterthought next to the rest of the results UI. `.wizard-back-btn` itself (the mid-wizard step-back link) is unchanged.

#### Best Mint Wizard result cards — mobile compaction pass (2026-09-12, commits `d7055b8`→`ccf5ba8`)

Four iterative CSS/markup rounds on `Tools.css`/`Tools.tsx` fixing mobile overflow/wrap in the
wizard's result cards: stacked layout on mobile, then progressively compacted and re-enlarged type
sizes on both mobile and desktop. Final state also **dropped the `<n> NUTs` meta chip** (latency +
uptime % only now) and **compacted large limit numbers** — `formatCompactAmount()` renders
`1_000_000` as `"1M"` / `1_500` as `"1.5k"` instead of `.toLocaleString()`'s `"1,000,000"`, so
`formatLimits()` output fits the narrower card. Score/reliability formatting (`cardReliabilityLabel()` +
`cardLightningLabel()`) from the `781617d` pass below is unchanged.

#### Best Mint Wizard (`Tools.tsx` `BestMintWizard`) — 2026-09-08 (commit `781617d`)

- **Disclaimer** — `.wizard-disclaimer` under the "Best Mint for Me" title reads exactly
  **"Suggestions from our measurements, not an endorsement."**
- **Test mints excluded** (`!isNotRecommendedMint(m)`, which is `isTestMint`; see "Not recommended" in discovery-and-relays.md) — `candidates` already filters `!isTestMint(m.url)` (line ~499, see
  "Best Mint Wizard recommendation age gate" below for the 2026-09-19 addition of the
  `isEligibleForRecommendation()` filter right after it); unchanged, but now explicitly a
  requirement.
- **Result rows** — use `displayName(rec.mint)` for the name, and the **card formatting** for
  the score: `IcShield` + `cardReliabilityLabel()` colored by band (`.wizard-rec-reliability`) plus a
  `cardLightningLabel()` `<Zap>` chip (`.wizard-rec-ln`) — replacing the old bare `NN%`
  `.wizard-rec-score`. Per-unit NUT-04/05 limits and the whole-mint caveat note are unchanged.
- Token Inspector is untouched by this pass.

#### Best Mint Wizard: community reviews in the score (2026-10-10)

Scoring moved out of `Tools.tsx` into the pure `src/utils/wizardScoring.ts` (`weightsFor`, `reviewsScore`,
`WizardCheck`/`SizeOption`; unit tests in `src/__tests__/wizardScoring.test.ts`). The score is now four parts:
`latency + reliability + nuts + reviews`. **Reviews are the wizard's only use of them; the Reliability Score
formula (Uptime/Audit/NUT/Version/Contact) is unchanged and still contains no reviews.**

- **Weight:** `REVIEWS_WEIGHT = 0.10`. The three existing vectors (Fast / Reliable / average / Large boost) are
  computed exactly as before and then multiplied by 0.9, so the four weights still sum to 1 (Reliable: 0.18 /
  0.63 / 0.09 / 0.10; Fast: 0.54 / 0.27 / 0.09 / 0.10). The Large boost is applied before the 0.9 scaling.
- **Value:** `reviewsScore(mint)` = `(bayesianRating(avg, n) − 1) / 4` (0..1), the same prior (3.5, weight 5) as
  the Rating sort in `utils/bayesianRating.ts`, with `n = reviewRatedCount ?? reviewCount`. Operator reviews are
  already excluded from those fields by the backend.
- **Neutral cases (value 0.625 = the prior, i.e. neither help nor hurt):** no average, fewer than
  `MIN_REVIEWS_FOR_SCORE = 3` rated reviews, or `reviewSurge`. A mint without reviews is never penalized.
- **No review-based filter:** nothing is excluded for bad reviews, only ordered slightly lower.
- **UI:** each result row shows `★ 4.2 (12)` (`.wizard-rec-rating`, same numbers as the mint card, only when
  `reviewCount > 0` and an average exists) and the bottom note adds "Community ratings are self-published on
  Nostr and count only slightly toward the order." E2E: "result rows show the community rating…".
- **#1 reason line (2026-10-10):** the first result only (`idx === 0`, also when just one mint is returned) shows
  "Best match for your filters" (`.wizard-rec-reason`, 13px/500 `--green-bright`) under the badge row. Badges and the line sit
  in `.wizard-rec-badge-col`; ranking, filters and the rest of the card are unchanged.
- The "Suggestions from our measurements, not an endorsement." disclaimer below is no longer rendered (see the
  `.wizard-disclaimer` toHaveCount(0) e2e); it is kept in that section only as history.

#### Best Mint Wizard: reason line, "Preferred software", "Max latency" (Task B2, 2026-11-03)

Pure pieces in `src/utils/wizardPick.ts` (unit tests `src/__tests__/wizardPick.test.ts`), wiring in `Tools.tsx` `BestMintWizard`, e2e `e2e/tools-wizard-b2.spec.ts`. No new request, no new host, no new tooltip; nothing in `third-party-requests.md`, About or the privacy docs changes (the same up to 20 direct `/v1/info` fetches, on the same "Find my mint" click, as before).

- **How the wizard ranks (found while reading it):** Lightning in + out, Restore (NUT-09), Locked payments (NUT-11) and Live updates (NUT-17) are FILTERS (a mint passes or is dropped), they add no score. "Fast" and "Reliable" only choose the weights of `latency / reliability / nuts / reviews` (`wizardScoring.ts`; reviews are `REVIEWS_WEIGHT` = 0.1 of a 0..1 score). The candidates are the online, freshly probed, non-test, 14-day-old mints that issue the unit and pass the filters; the top 20 by Reliability Score are measured from the browser, then ranked, and the best 3 are shown. There was therefore no existing "credit per matched yes/no priority" to copy.
- **Reason line** (`.wizard-rec-facts`, 12 px muted, under the mint/melt limits of each result, built by `wizardReasonText()` from the selections the results were computed with, `recsCtx`): the facts the mint meets, joined with " · ", in this order: "Lightning in and out" (or "Lightning in" / "Lightning out", the `cardLightningLabel()` rule), "Restore (NUT-09)", "Locked payments (NUT-11)", "Live updates (NUT-17)", "Reliability <score>" (Reliable selected), "<n> ms from your browser" (Fast selected or a latency limit chosen, and only when that mint has a measurement), the software name (a preference selected and the mint matches). A selected priority the mint does not meet is left out, no negative wording; nothing to say = no line. Software names come from the mint's version string and are cleaned and capped (`cleanSoftwareName`, 32 characters) and rendered as React text.
- **Preferred software:** an option CARD (`.wizard-opt.wizard-opt-group`, label "Preferred software" in `.wizard-opt-label`, a muted `.wizard-opt-sub` description, the card turns `.active` when a family is chosen) inside "Advanced options" (see "Layout" below), holding a `radiogroup` in the unit control's classes (`wizard-unit-seg wizard-seg-multi`): "Any" (default) and one option per software family of the ONLINE mints, built with `softwareGroups()` / `softwareFamily()` of the Dashboard Software filter (same parsing, same names: "Nutshell", "CDK-Mintd", other families as reported, order: most mints first, ties alphabetical); "Other" and "Unknown" are not offered; the group is absent when there is no family. A matching mint gets a score credit before the sort (`rankWizardRecs()`); nobody is removed by it. **Weight (Task H1, 2026-11-03):** it has its OWN constant, `SOFTWARE_PREFERENCE_BONUS = 3` in `wizardScoring.ts` (points of the 0..100 Reliability Score), independent of `REVIEWS_WEIGHT` (it first reused `REVIEWS_WEIGHT` = 0.1, which could lift a 70-point mint above an 80-point one). The final score is on a 0..1 scale and one Reliability point is `weights.reliability / 100` (that weight is 0.63 for Reliable, 0.27 for Fast, 0.45 for both, 0.765 for Reliable with a large balance), so the credit is `softwarePreferenceCredit(w) = SOFTWARE_PREFERENCE_BONUS / 100 * w.reliability` (0.0189 for Reliable, 0.0081 for Fast, 0.0135 for both): a mint of the preferred software outranks another mint only when that one leads by less than about 3 Reliability points (all else equal), never by 10; a tie or a 2-point lead goes to the preferred mint. Pinned in `wizardPick.test.ts` for four weight sets and in `e2e/tools-wizard-b2.spec.ts`.
- **Max latency:** an option card inside "Advanced options", visible title "Max latency" (the radiogroup's accessible name stays "Max latency (measured from your browser)"; the description says it is measured from the browser and that slower or unmeasured mints are left out), options "Any" (default), "Under 300 ms", "Under 600 ms" (`LATENCY_LIMITS`). It adds NO measurement: the wizard already measures its up to 20 candidates (`/v1/info`, 5 s timeout, in parallel) on every "Find my mint" click whatever is selected, and the limit is applied to those numbers afterwards: only candidates with a measurement strictly under the limit are ranked and shown; a mint whose measurement failed or timed out is not shown for that choice; no score changes. Under the results: "The latency limit applies to the <N> of <M> mints measured from your browser." (N = candidates with a measurement, M = candidates measured; `pluralize` for M). No candidate under the limit: "No measured mint is under <limit> ms. Try a higher limit." (`.wizard-no-results`). "Start over" resets both. Like the other options they take effect on the next "Find my mint".
- **e2e note:** the dev server's CSP blocks a real fetch to a mint host (production allows `https:`), so `tools-wizard-b2.spec.ts` patches `window.fetch` in the page for `*.mint.example/v1/info` (the same convention as `tools.spec.ts`), records the fetches in `window.__mintHits` and asserts that a chosen limit causes exactly the same fetches (the four candidates, once each).

#### Best Mint Wizard steps 1–2 redesign (2026-09-28)

Presentation-only; scoring/filters, results, the six `WizardCheck` booleans and the step-1 size
options are unchanged.
- **Step 1 currency** — the native `<select>` is now a `role="radiogroup"` segmented control
  (`.wizard-unit-seg` / `.wizard-unit-opt`, accent-dim tint on the selected segment). As of
  2026-09-29 it is ONE joined control: single 1px outer border + radius, 1px dividers between
  segments, no gaps, selected = accent-dim background + accent text with no border of its own; full
  width on mobile, content-sized on desktop (≥701px); visible height is 36px everywhere. On mobile each
  segment has an invisible `::before` (4px above/below only, no sideways reach) for a 44px tap
  target, so `.wizard-unit-seg` must NOT have `overflow:hidden` (first/last segment carry the
  corner radius instead). Units still
  come from what online mints advertise; display order is the canonical card/filter order from `sortUnits()` (SAT, USD, EUR,
  then other units such as MSAT; changed from SAT, MSAT, EUR, USD on 2026-10-02), default selection = first = SAT.
- **Size labels follow the unit (2026-09-28):** Small/Medium/Large sub-labels come from the static
  `SIZE_HINTS` table in `Tools.tsx` (sat: < 10k / 10k–100k / > 100k sats; msat, EUR, USD: the same
  tiers as ~10M/100M msat, ~€10/100, ~$10/100). **The MSAT/EUR/USD thresholds are approximate on
  purpose** (hence the `~`) — no FX rate is fetched. A unit not in the table shows no hint. `size`
  is only a bucket key (`'large'` adds +0.15 reliability weight in `weightsFor`, and gates
  `ready`); it is never compared with an amount, converted or sent to the backend.
- **Touch hover (2026-09-28):** the wizard's `.wizard-opt`, `.wizard-unit-opt` and
  `.wizard-adv-toggle` `:hover` rules live in `@media (hover: hover)` — on touch, `:hover` sticks
  after a tap and the accent border looked "selected" on a deselected card. Selected state is
  driven only by `.active` / `aria-checked`; keyboard focus rings (`:focus-visible`) are untouched.
  This is the first `@media (hover: hover)` in the codebase; other `:hover` rules are unchanged.
- **Step 2** — Fast / Reliable / Lightning in and out always visible; Restore from seed / Locked
  payments / Live updates sit behind an "Advanced options" disclosure (`aria-expanded`, unmounted
  when collapsed). **Layout (Task: unified wizard, 2026-11-03):** the panel holds, in this order, Restore from seed, Locked payments,
  Live updates, **Preferred software**, **Max latency** (the last two are option cards like the others: same `.wizard-opt-label`
  size / weight / colour, a muted 12 px description, the segmented control inside; they used to sit below the disclosure with their
  own larger headings). The collapsed section stays the default. The toggle shows a small badge (`.wizard-adv-badge`,
  `data-testid="wizard-adv-badge"`, `aria-hidden`; the button's name gets a screen-reader text "N selected") with the number of active
  choices inside: the cards Restore / Locked / Live plus a chosen Preferred software or Max latency ("Any" does not count); no badge at
  zero; it shows while the section is collapsed, so a selection is never hidden without a sign (this replaced the old "· N selected"
  text). On phones (<= 700 px), and whenever the option card itself is at most 520 px wide (container query
  `wizard-seg` on `.wizard-opt-group`, which also covers the 901-1020 px two-column Tools grid), the segmented controls of the two
  cards wrap into rows (`.wizard-seg-multi`: grid of right/bottom borders, 44 px options, nothing overflows at 320 px). Labels use
  `word-break: keep-all` / `overflow-wrap: normal` at every width, so a name is never broken mid-word (2026-11-15 audit). Line icons come from
  `lucide-react` (`Zap`, `ShieldCheck`, `PlugZap`, `KeyRound`, `Lock`, `Satellite`); NUT numbers no
  longer appear in visible text. "Pick at least one priority" hint (`.wizard-hint`) shows while no priority is selected (the Find button needs one; Preferred software and Max latency alone do not enable it). Tests: `e2e/tools.spec.ts` (badge count, options inside Advanced, hint), `e2e/tools-wizard-b2.spec.ts`.
  Restore from seed / Locked payments / Live updates filter on NUT-9 / 11 / 17 through
  `passesWizardNutChecks` (`src/utils/nutFilters.ts`, 2026-10-25): a `{ supported: false }` entry does
  NOT pass (before, `nutsLimits[key] != null` let it through) — the shared `nutSupport` rule.

#### Best Mint Wizard recommendation age gate (2026-09-19, audit run-3 follow-up)

**Clarification, since this was re-investigated from scratch before the gap below was found:**
the wizard's result rows (`.wizard-rec-row`, see the two sections above) already rendered as
real, clickable mint cards — favicon, Reliability badge, LN chip, latency/uptime, per-unit
NUT-04/05 limits, click-through to `/mint/:url` — as far back as `781617d` (2026-09-08). It
was never a plain-text recommendation; that was a wrong assumption going into this pass, not
an actual prior state of the code.

> **UI review (2026-11-10), Best Mint wizard:** a result row is a two-line grid at every width (rank, icon, text, "View" on the first line; the chips and "Best match for your filters" under them), because the Tools page has two columns and the wizard is about 575px wide even at 1440px. A chosen priority has a ticked box at its right (`.wizard-opt-mark`); hover uses a lighter border than `.active` so a hovered option does not look chosen. The meta line puts " · " only between two facts. The reason line ("Reliability 98") stays: it lists the facts of the selected priorities by design.

> **Methodology 7 (2026-11-10):** recommendation surfaces also require `hasSteadyUptime(uptimePct30d)` (at least 95 % uptime in 30 days) next to the 14-day gate described here; see `scoring-and-probing.md` ("Recommendation gate: 95 % uptime in 30 days").

The real gap: `candidates` filtered `online`, `!isTestMint()`, and unit support, but was
**missing `isEligibleForRecommendation()`** — the same 14-day minimum-age gate wired into the
backend `top5ByReliabilityScore` and frontend `top5ByReliability` (see "Recommendation-surface minimum age
gate" above), added 2026-09-19 but never applied here even though the wizard is exactly the
kind of "recommendation surface" that gate exists for. Fixed by adding the same
`.filter(m => isEligibleForRecommendation(m.discoveredAt))` call to the wizard's candidate
pipeline (`Tools.tsx`). No other wizard logic (scoring weights, unit/backup-pref filtering,
latency probing) was touched.

Also added: a `.wizard-rec-count-note` line ("Only N matching mints found for `<unit>`...")
when the age gate (or any other filter) leaves fewer than 3 eligible candidates — previously
the wizard silently showed however many rows survived with no explanation for why it wasn't
3; the existing zero-candidates `.wizard-no-results` empty state was already fine and is
unchanged. Tests: `e2e/tools.spec.ts` gained cases for the age-gate exclusion (2 of 3 sat
candidates eligible) and the zero-candidates empty state (the only usd mint in the fixture is
too young); the pre-existing "excludes mints that do not issue the chosen unit" test overrides
that one fixture mint's `discoveredAt` locally via `page.route` + `page.reload()` so it keeps
testing unit-filtering in isolation from the age gate. A pre-existing, unrelated test failure
was also fixed in the same pass — `.wizard-rec-limits` assertions still expected the old
`.toLocaleString()`-style `"1,000,000"` formatting; `formatLimits()`/`formatCompactAmount()`
switched to compact `"1M"`/`"500k"` output back in the 2026-09-12 mobile-compaction pass above
and the test was never updated to match.

#### Token Inspector (2026-09-05, `Tools.tsx` + `src/utils/cashuToken.ts`)

- **Memo display** — a decoded token's `memo` field (when present) renders as its own row
  (`.token-memo-row`) in the inspection result.
- **Mint risk badge — REMOVED 2026-09-28.** `mintRiskLevel()` and its `Low/Medium/High risk` /
  `Unknown` badge were deleted (it was only a relabeling of `online`/`degraded`/the Reliability
  Score, and "Low risk" next to an amount read as a safety claim the score doesn't make — it is a
  health signal, not solvency). The Reliability Score and Online/Offline cells are unchanged.
- **"Check if spent" (NUT-07)** — `checkTokenSpentState()` (`src/utils/cashuToken.ts`) asks
  the token's own mint directly whether its proofs have already been redeemed, returning a
  `TokenSpentCheck`. A button in the inspector result triggers this on demand (not automatic
  — doing so tells the mint someone is checking that specific token right now, which the UI
  discloses via a tooltip).
- **`assertProbeableMintUrl()` (`src/utils/cashuToken.ts`, 2026-09-07 audit L4)** — both
  `decodeTokenWithMint()` and `checkTokenSpentState()` call it before `new Wallet(mint)`.
  `info.mint` comes from a fully attacker-controlled pasted token and was handed straight to
  cashu-ts (no host/scheme allowlist), so a crafted token could make the victim's browser
  hit `http://localhost:9200`, `javascript:`, or an internal IP. The guard requires
  `https://`, length ≤ 500, and a public host (rejects loopback / RFC1918 / link-local /
  CGNAT / IPv6 loopback+ULA+link-local) — same policy as `core/mint/api.ts`'s `validateUrl()`
  and the MintDetail "Test latency" guard. Throws a typed `InvalidMintUrlError`; `Tools.tsx`
  renders it as a distinct `"bad-mint-url"` result and makes **no** network request.
- **`InfoTooltip`** (`src/components/InfoTooltip.tsx` + co-located `.css`) — the shared ⓘ
  hover-on-desktop / tap-on-mobile tooltip (`text` / `width` / `iconSize` / `className` /
  `tone` / `label` / `about` props; since 2026-10-14 the one tooltip of the whole app, see `mobile-and-tooltips.md`; popup is `role="tooltip"` with its own
  `.info-tooltip-pop` styling so it renders identically regardless of which page stylesheet is
  loaded). Promoted out of `Tools.tsx` (2026-09-08). **Current uses:** DLEQ / NUT-07 in Tools,
  and the `reviewSurge` **⚠** flag (`tone="warn"`) on the Community Rating tile
  (`.review-surge-flag`) + mint card ★ badge (`.card-review-surge-flag`). **The plain caveat
  (i) on `.community-rating-info` / `.card-rating-info` was REMOVED 2026-09-08** — the
  self-published-reviews caveat now lives only in the Reviews-tab `.reviews-disclaimer`.
  Don't re-add a page-local copy of the component.
- **`normalizeMintUrl()` moved to `src/utils/mintFormatting.ts`** (was previously local to
  `Tools.tsx`) — lowercases the hostname, forces `https:`, strips a trailing `/` on a bare
  root path. Import it from there if another page needs the same normalization.

#### Token Inspector redesign (2026-09-28)

**Privacy, exactly (this is what the UI line under the textarea says and what the code does):**
the token is decoded in the browser and never sent to MintRadar's servers — it lives only in React
state (no storage API, no query cache, no logging; cashu-ts runs with its NullLogger). Two things
do leave the browser or are handed on, and the copy must not be softened past them: (1) **Inspect & Verify**
contacts the mint named in the token — `GET /v1/info`, `/v1/keysets`, `/v1/keys`, none carrying
token data — and **Check if spent** repeats those and adds `POST /v1/checkstate` with each proof's
`Y = hashToCurve(secret)` (never the secret); (2) **Open in cashu.me** links to
`https://wallet.cashu.me/#token=<raw token>` — the token is in the URL **fragment**, which browsers
never send to a server, so it is not in any query string; but the wallet leaves it in the address bar
(it does not clear it) and so in browser history. wallet.cashu.me reads the fragment verbatim
(`hash.split("token=")[1]` in WalletPage.vue, no URL-decoding), hence the raw token, not
`encodeURIComponent`. **Redeem to Lightning** links to the bare `https://redeem.cashu.me/` — no token,
no query: redeem.cashu.me only pre-fills the token when `lightning`/`ln`/`to` is also present, so a
`?token=` was sent for nothing; the user pastes the token there (hint "Paste your token on the redeem
page." under the action row, hidden when Redeem is disabled). `rel="noopener noreferrer"` + nginx
`Referrer-Policy: no-referrer` keep the page URL out of the Referer header. Verified live 2026-10-02
with a fake token: `/#token=…` opens "Receive Ecash" with the token in the field, `redeem.cashu.me/`
loads with empty fields. A pasted token can also name any public https host, so
verifying can make the browser contact a host the token's creator chose (`assertProbeableMintUrl`
blocks only non-public hosts).

- **Signature check states** — `classifySignatureCheck()` (`cashuToken.ts`) maps per-proof DLEQ
  results to one state: `valid` (every proof carries a DLEQ and all verify — green), `invalid`
  (a present DLEQ was checked and failed — copper warning, W5a 2026-10-20), `partial` (only some proofs carry a DLEQ, those
  verify — neutral), `unresolved` (a keyset couldn't be resolved — copper), `no-dleq` (no proof
  carries one — neutral). Plus `unreachable` (copper) and `bad-mint-url` (red) from `Tools.tsx`.
  The `invalid` text is "The DLEQ proof does not match this mint's published keys. The token may have been altered, or the mint may be using different keys." (it used to read "Invalid signature — do not trust this token", which was wrong: the mint's own signature C can be valid while the DLEQ proof does not match). No red or "do not trust" wording anywhere in this flow; the spent/unspent line is independent. **Fixed on purpose:** partial DLEQ and unresolved keysets used to fall into the red "At least one
  proof failed its DLEQ check". "Valid" says nothing about spent-ness (a spent token still verifies).
- **Test mint tokens (W5a):** when the token's mint is a test mint (`isTestMint`, same helper as the "Test mint" chip), the Reliability Score cell shows the neutral line "Test mint. Ecash from it has no value." instead of the score and its band label; the rest of the result stays.
- **Spent check** — `classifySpentCheck()`: all-spent (red), all-unspent (green only when `unspentConfidence()` is
  "confirmed", see below), **all-pending
  (neutral, "the mint is still processing")**, else partial (copper).
- **Input** — `stripTokenWhitespace()` removes ALL whitespace (not just the ends) before parsing
  and before the "Open in cashu.me" `#token=` link is built.
- **UI** — emoji replaced by lucide icons; result copy in the sans font; empty input shows
  "Paste a token first". E2E for the signature states runs real DLEQ proofs against an in-page
  fake mint (`makeDleqMint` / `serveMintInPage` in `e2e/fixtures/mocks.ts`).
- **Guided action flow (2026-09-29)** — order: Check row → its caption or result → action row
  (Redeem to Lightning, View Mint Detail, Open in cashu.me). The old line under the actions ("These open cashu.me with your full token in the link.") was removed 2026-09-29; the privacy line under the textarea was shortened 2026-10-17 to "Decoded in your browser; MintRadar's servers never see your token. Checking contacts the mint named in it."; the `#fragment` / address-bar-and-history caveat of "Open in cashu.me" moved to a note under the action buttons (shown with the result, only when that link is shown) and the bare redeem link is covered by "Paste your token on the redeem page." (the former wording was: "Decoded in your browser, so MintRadar's servers never see your token; checking contacts the mint named in it. "Open in cashu.me" puts the token in the link's #fragment, … "Redeem to Lightning" opens the redeem page without the token, so you paste it there.") Exactly one action
  carries `.token-action-accent` at a time, decided by the pure `tokenActionState(spent)`
  (`cashuToken.ts`, unit-tested per state): no usable result yet / error / unreachable →
  **Check if spent**; all unspent → **Redeem**; partial and all-pending → nobody accented, Redeem
  enabled; all spent → Redeem becomes a non-navigating `<span aria-disabled="true">` (no href,
  opacity .45), **Open in cashu.me is hidden** (don't hand a spent token to a third party) and the
  note reads "Nothing left to redeem." (the only state-specific note left). After a spent check has
  settled (any result, errors included) the check button reads **"Check again"**; before the first
  check, and after editing the textarea, it reads "Check if spent". Editing the textarea resets to the initial state.
  All actions share `.token-action-btn` (quiet: 0.5px neutral border, `--text2`); the two links
  stay `<a>` with unchanged target/rel (hrefs: see the privacy paragraph above). Desktop: one wrapping row; ≤700px: Redeem
  full width on its own row, View Mint Detail + Open in cashu.me side by side in two equal columns
  below it (labels may wrap inside the button; at 360px both fit on one line), 44px min height. A
  lone second-row button (all-spent, or untracked mint) takes the full width. The caption "Asks the mint. It will see that you
  checked." sits UNDER the Check button and only while no spent result is shown (the result takes
  its place).
- **Centering** — on desktop (≥701px) "Inspect & Verify Token" and its "Paste a token first"
  hint are centered like the wizard's "Find my mint"; privacy line, result grid and action rows
  stay left/full width.
- **Result grid typography (2026-09-29)** — mint name (`.trc-name`) is the UI font
  (`--font-body`), 16px/500, hostname under it stays mono; Amount keeps the large mono number but in
  `--text` (no accent green — green in this grid only means healthy/positive: Online, score band).
  Amount, status and Reliability Score (`.trc-value`) are weight 500, not 700, so the mint name
  isn't outweighed. They use `--font-mono-data` (a *system* mono stack, not the self-hosted
  JetBrains Mono), so 500 renders as Medium only where the OS mono font has it and otherwise as 400;
  the computed weight is 500 either way. No font files added.
- **Mint icon (icon only for tracked mints, no third-party icon fetch)** — the MINT cell shows a
  `MintFavicon` tile (36px desktop / 32px mobile, `.trc-mint-icon`) left of name + hostname, ONLY when
  the token's mint is in the known-mints list (`mintInfo`); it uses the same component and
  `/api/mint/icon` backend proxy as the Dashboard, with the initials tile when the mint has no icon.
  For an untracked mint the token's mint URL is chosen by whoever made the token, so NO icon element
  is rendered and nothing is requested for it — never build an icon URL from the token. Covered by
  the "Token Inspector mint icon" e2e tests.
- **Display rules** — offline line "This mint didn't answer its last check, so checking or
  redeeming may not work." shows above the Check row only for a tracked mint with `online ===
  false` (not unknown, not untracked). The Amount cell hides its unit label when
  `amountCarriesCurrencySymbol(unit)` (usd/eur/… — formatted text already has the symbol); sat,
  msat and raw-integer fallbacks keep it. No-DLEQ copy no longer says "common".

#### Token Inspector: request cancellation + timeouts (2026-09-29)

Both network paths (Inspect & Verify: `loadMint` = GET `/v1/info`, `/v1/keysets`, `/v1/keys`; Check if
spent: `loadMint` then POST `/v1/checkstate`, chunked) are cancellable and time-limited. Before this, editing
the textarea only reset the panels: the old request kept running and its result was later written into state
under the new text, and a dead mint left the UI stuck for cashu-ts's default 300 s.

- **Design:** cashu-ts 4.11.0 has no public signal option (`loadMint(forceRefresh?)`, `checkProofsStates(proofs)`
  take none). The only way in is `new Wallet(new Mint(url, { customRequest }), { unit })`, where `customRequest`
  wraps the library's own default request function and adds an `AbortSignal`. That default is not exported; it
  is reachable only through the **private field `mint._request`**. `src/utils/mintRequest.ts` (`createMintWallet`)
  is the ONLY place that touches it. Rejected: our own fetch inside `customRequest` (loses big-integer JSON
  parsing and the library's error mapping) and `setGlobalRequestOptions({ signal })` (one process-wide signal
  would abort unrelated runs).
- **Private-field dependency + guard:** verified against `@cashu/cashu-ts` 4.11.0 (`package.json` has `^4.11.0`,
  the lockfile pins 4.11.0). If `_request` is not a function at runtime the adapter silently falls back to a plain
  `Wallet` (nothing cancellable; the run-id guard and the timers below still recover the UI). Because that would
  hide a broken upgrade, `src/__tests__/mintRequest.contract.test.ts` runs the REAL cashu-ts with a mocked
  `fetch` that never resolves and asserts `_request` is a function and that aborting `loadMint()` /
  `checkProofsStates()` rejects with `name === "CallerAbortError"`. It must fail loudly on an upgrade that removes or
  renames the field: re-verify against the new source, then update `mintRequest.ts`.
- **Version policy: the range stays `^4.11.0` (no pinning) — cashu-ts is updated often and we stay current.** The
  guards are the lockfile (CI and both deploy steps use `npm ci`, which honours it) plus the contract test (part of
  `npm test`, which the deploy workflow's `test` job runs before `deploy`, so a failure blocks the deploy).
- **Upgrade procedure when bumping `@cashu/cashu-ts`:** (1) `npm test` — the contract test
  (`mintRequest.contract.test.ts`) must pass; (2) read the library's changelog for changes to requests, `Mint` or
  `Wallet` (a renamed/removed `_request`, changed `customRequest` args, changed abort/error classes); (3) run
  `npx playwright test e2e/tools.spec.ts` (CI does not run e2e); (4) only then commit the new `package-lock.json`.
- **Runs:** `src/utils/tokenRun.ts`. `startTokenRun()` gives one `AbortController`-backed `TokenRun` per Inspect
  and per Check; `Tools.tsx` aborts it on textarea edit, on a new run of the same kind and on unmount (Inspect and
  Check are guarded separately, so starting one never discards the other).
- **Timeouts:** `REQUEST_TIMEOUT_MS = 10_000` per request and `OPERATION_TIMEOUT_MS = 30_000` per operation
  (Inspect and Check each), both in `tokenRun.ts`. Manual timers, not `AbortSignal.any`: they set `timedOut` first
  and then `abort()`, so a timeout is distinguishable from an edit-abort. A request timeout aborts the whole run,
  so the sibling requests of `loadMint` (`Promise.all`) stop too. The abort covers a stall after the response
  headers as well (verified: the connection closes).
- **Error classification** (`classifyRunError`, pure): test `CallerAbortError` FIRST and by `e.name` (it and
  `UncancellableReadError` are subclasses of `NetworkError` in cashu-ts, so `instanceof NetworkError` would swallow
  an abort). Abort with our `timedOut` flag → `timeout`; any other abort (edit / new run / unmount) → `ignore`
  (silent, no state writes, never "unreachable"); everything else → the existing handling. `TokenRun.race()` also
  rejects with our own `RunAbortError` when the run aborts, so a path the library cannot cancel still settles.
- **UI on timeout (existing states only):** Inspect → the `unreachable` signature-check state; Check → the error
  panel with "The mint didn't answer in time." (never raw library text). The button returns to idle and "Check if
  spent" stays accented; nothing else changed.
- **Run-id guard** (`createRunGuard`): belt and braces. Every async path captures an id and discards its result
  if the id moved on (also after the 300 ms minimum display waits).
- **Tests:** `tokenRun.test.ts`, `mintRequest.test.ts`, `mintRequest.contract.test.ts`; e2e in `tools.spec.ts`
  ("Token Inspector cancellation and timeouts"). Those e2e tests use REAL network requests to a fixture mint via
  `page.route()`, with the document's CSP header stripped (test-only; the dev CSP would otherwise block them) so
  Chromium can report `net::ERR_ABORTED`; timeouts use `page.clock.fastForward()`. CI does not run e2e.
- **Not done:** mint responses have no size limit (cashu-ts reads the body with `res.text()`); only the time limits
  above bound a hostile mint now.


#### Payment request inspector (NUT-18 creqA, NUT-26 creqB), 2026-10-21 (W7a); creqB added 2026-10-28 (Task C8)

A third card on `/tools` (`#payment-request`; since Task U 2026-10-21 in the left column under the Token inspector, see "Tools page: two columns" at the end of this file; it started full width under the other two): `components/PaymentRequestInspector.tsx`, decoding in `utils/paymentRequest.ts`, CSS in `Tools.css` (`.pr-*`; its input / note / hint / error use their own classes `pr-input` / `pr-note` / `pr-hint` / `pr-error` because `tools.spec.ts` and three other specs select `.token-input`, `.token-hint` and `.token-error` and must keep matching only the Token inspector).

- **Local only.** The pasted "creqA…" or "creqB…" string (placeholder `creqA…, creqB… or bitcoin:?creq=…`; subtitle "Paste a Cashu payment request (NUT-18 creqA, NUT-26 creqB or a bitcoin: link that contains one) to read what it asks for and which mints it accepts.") is decoded in the browser by cashu-ts' `PaymentRequest.fromEncodedRequest` (already a dependency; no new one; it reads both formats, so there is no own TLV or CBOR decoder) and lives in React state only. No request is made for it (e2e asserts that no request carries the string and no `/api/` request is caused by decoding). Live decoding on input, no button.
- **Input rules:** trimmed; must start with `creqA` (the prefix is case-insensitive; only these five characters are normalised, a creqA payload is case-sensitive base64) or `creqb1` (any case, NUT-26 asks decoders to accept both; the library lower-cases it) — otherwise "Not a payment request: expected creqA, creqB or a bitcoin: link with a creq parameter."; at most 4,096 characters (own calm message), and a creqB string at most 1,023 characters (the limit of the library's bech32m decoder; same `too-long` result, message with "1,023"); anything that does not decode or lacks the required structure (mints missing or empty, a transport or NUT-10 option of the wrong shape) gives the one message "This does not look like a valid payment request." — no stack, no library text. Unknown extra fields are ignored. Nothing throws into the error boundary (`parsePaymentRequest()` never throws).
- **bitcoin: links (BIP-321, Task P1, 2026-11-03).** NUT-26 "BIP-321 Integration": a payment request can travel as the `creq` query parameter of a `bitcoin:` URI (the whole `creqb1…` string; upper case preferred, both cases accepted). `parsePaymentRequest()` treats trimmed input starting with `bitcoin:` (any case) as such a link, parsed by hand (no `new URL()`): address = text after the colon up to `?`; query = after `?` up to an optional `#`; split on `&`, each pair on the first `=`; keys matched case-insensitively; values percent-decoded with `decodeURIComponent` (a malformed sequence gives the "does not look like a valid payment request" message, never an exception; `+` stays `+`). The FIRST `creq` parameter is used and goes through the unchanged creq path (same prefix rules, caps 4,096 / creqB 1,023, messages, and the `mp` / `sm` reader, which receives the extracted creq string, not the URI). An empty creq value gives the prefix message. **Limits:** the whole link at most 8,192 characters ("This bitcoin: link is longer than 8,192 characters, more than this tool reads."; checked before any parsing), at most the first 32 query parameters are examined. A link without `creq`: "This bitcoin: link has no creq parameter, so there is no Cashu payment request in it." **Note** (`.pr-note`, `data-testid="pr-link-note"`, plain text, never a link, no tooltip): "From a bitcoin: link." plus, when present, " The link also offers: Lightning invoice, BOLT12 offer, on-chain address. Only the Cashu payment request (creq) is decoded here." (only what is present, in that order: parameter `lightning`, parameter `lno`, non-empty address after the colon; empty values do not count) and, with several creq parameters, " The link has N creq parameters; the first one is shown." (`bitcoinLinkNote()`). **Never decoded, shown or sent anywhere:** the Lightning invoice, the BOLT12 offer and the address; only their presence is reported. Nothing is requested for a link (e2e asserts it), so `privacy-and-about.md`, About and `third-party-requests.md` stay as they are.
- **Shown as facts:** request id, amount (`formatTokenAmount`, or "Not specified"), unit, single use ("Yes", otherwise "Not specified" — the library turns an absent `s` and an explicit `false` into the same `false`, so "No" cannot be told from "not set"), description, the NUT-10 locking condition (kind, data and tags as text), accepted mints, transports (type `nostr` / `post`, the target and the transport's tags).
- **Notes under the facts (`.pr-note`, plain 12 px text, no tooltip):** "Open amount: the sender chooses how much to send." when no amount is set; "One-shot: this request can be paid only once." only when single use is true (nothing for "reusable": the library cannot tell false from not set). **Transport tags** are plain text: the NIPs of an `n` tag after the type ("nostr · NIPs: 17", `.pr-transport-nips`, not upper-cased), any other tag as its own line, relay hints (`r`) as "Relays: …" — never a link, no judgement about NIP-04 vs NIP-17 (NUT-18 names NIP-17, NUT-26 NIP-04). With creqB the library returns every nostr target as an `nprofile`.
- **Mint-list flag and supported methods (Task C9, 2026-10-29).** NUT-18 `mp` / NUT-26 tag 0x09 and `sm` (`mn`, `mf`) / tag 0x0a are shown, but they come from our OWN supplementary reader, `src/utils/paymentRequestExtras.ts` (`readPaymentRequestExtras()`), because cashu-ts 4.12.0 drops them for creqA and creqB (`PaymentRequest` has no such property). It has no dependency (a bech32m decoder for HRP `creqb`, a TLV reader, a minimal CBOR reader), never throws, and cannot change the cashu-ts result: it only fills `PaymentRequestView.mintPreferred` (`boolean | null`) and `supportedMethods` (`{ method, fee: bigint | null }[] | null`); null = absent or unreadable. **Bounds:** 4,096 characters (creqB 1,023, the library's limit), CBOR depth 8, 32 methods, 32 bytes per method name, every declared length checked against the bytes left before use, indefinite lengths, tags, floats, negative numbers and other simple values are "unsupported" (nulls for the whole result), a fee is a bigint. Tests: `paymentRequestExtras.test.ts` (both formats, bounds, truncation, a deterministic mutation test: 1,200 calls, worst measured 1.2 to 1.9 ms) and the unchanged-apart-from-two-fields test in `paymentRequest.test.ts`. **If a later cashu-ts exposes these fields:** delete `paymentRequestExtras.ts` and its test, read the two fields from `PaymentRequest` in `parsePaymentRequest()`, keep the UI.
- **What is shown.** Under "Accepted mints", whenever the request lists mints (since 2026-10-30, independent of `sm`), ONE sentence about the list type (`pr-mint-list-type`, `mintListType()` / `mintListTypeText()` in `paymentRequest.ts`): "Mint list: preferred (ecash from other mints is accepted too)." when `mp` is true, "Mint list: strict (only ecash from these mints is accepted)." when `mp` is false or omitted (NUT-18 default; an `mp` the extras reader cannot read counts as omitted). Without a mint list nothing (NUT-18: "If `m` is not set, `mp` SHOULD be ignored"). The old `pr-mint-preferred` note is gone (its text was merged into the preferred sentence). A section **"Other mints"** (only when `sm` is present and not empty; `pr-methods`) with one row per method: "<method> · fee <n> <unit>" or "<method> · no extra fee" (fee 0 or absent; the unit is the request's `u`, and without one the bare number is shown, nothing is invented), and the NUT-18 rule in plain words ("A fee applies only to ecash from a mint outside the accepted mints list, or from any mint if no list is given. The payer owes the lowest fee among the listed methods its mint supports."). No colours, no judgement. Nothing at all when the fields are absent. Method names are free text in the spec (`bolt11`, `bolt12`, `onchain` are examples) and are shown as text. With a strict list (mints listed, `mp` not true) and `sm`, the section stays and one more sentence follows the rule: "Because the mint list is strict, this fee does not apply." (`pr-methods-strict`; shortened 2026-10-30 so it does not repeat the "Mint list: strict" sentence; NUT-18: with a strict list the sender MUST only send proofs from the listed mints). No sentence for a preferred list or when no list is given.
- **Targets are text, never links.** Transport targets (URL, nprofile) and mint URLs are chosen by whoever made the request: plain text with a `CopyTextButton` (`Copy: <type> transport target`), no `<a>`, no icon, nothing requested for them. The only links are "View Mint Detail" for a tracked mint.
- **Mints:** each URL goes through `normalizeMintUrl()` and is looked up in the known-mints list the page already loads. Tracked: name (`displayName`), status word (`mintStatusWord()`: Archived, Degraded, Online, Offline, Unknown, in that order of precedence), "Reliability <n>" (`cardReliabilityLabel`; a test mint shows "Test mint. Ecash from it has no value." instead of a score, as in the Token inspector) and the link. Untracked: the URL and "Not tracked by MintRadar." — no judgement. **Only once the known-mints list has loaded:** while `/api/mints/known` is pending the row says "Looking it up in MintRadar's list…", and when it failed "MintRadar's list could not be loaded, so this mint is not looked up." (`list` prop of the inspector, from `Tools.tsx`); a failed request is never shown as "Not tracked" (found on the live check right after W7a was deployed: a paste made before the list arrived said "Not tracked" for a tracked mint).
- Tests: `paymentRequest.test.ts` (no NUT-18 test vector exists in the repository, so vectors are built with the library plus a small hand-written CBOR encoder for unknown fields and a request without mints; creqB: the example from the NUT-26 text, lower / mixed case, bad checksum, unknown TLV type, truncated TLV, over 1,023 characters, a nostr transport with an `n` tag, built with a small bech32m encoder in the test), `e2e/payment-request.spec.ts` (incl. the NUT-26 example, a bad creqB, the notes and the transport tags). bitcoin: links: `paymentRequestLink.test.ts` (unit, incl. a fuzz-style test) and the `bitcoin: links with a creq parameter` block of the e2e spec.

#### Token inspector: Decode and Verify (2026-10-21, W7a)

The result is two labelled parts (`.token-part`, `data-testid` `token-decode` / `token-verify-part`); only structure, headings and source lines are new, every text is the existing one.

- **Decode** ("Read in your browser from the token itself. Nothing is sent."): the result grid (mint, amount, status and Reliability Score from the known-mints list the page already has), version / proofs / unit, **keyset ids** and **spending conditions** (new, `TokenInfo.keysetIds` / `conditions`, read by `localProofFacts()` in `cashuToken.ts` from the token's own bytes: ids via `getDecodedToken(token, [])` — a token that stores only a short keyset id (a v2 keyset) cannot be resolved without the mint, so no id is shown for it — and the kind of each NUT-10 secret, e.g. P2PK), memo.
- **Verify** ("Asks the mint named in the token."): the Signature check (DLEQ) and Check if spent, each followed by "Asked mint <host> at <date, time UTC>" (`token-verify-source` / `token-spent-source`, hidden while pending and for the `bad-mint-url` case, where no request was made). If the mint does not answer, Decode stays and Verify shows the existing line "Could not reach mint to verify (try again later). This says nothing about the token itself."
- Tests: `cashuToken.test.ts` (facts), `e2e/token-inspector-decode-verify.spec.ts`.

#### W7a follow-ups (2026-10-21)

- **Payment request without mints is valid** (all NUT-18 fields are optional): "No mints specified" in the accepted mints place; every absent optional field reads "Not specified". Only undecodable input, a payload that is not a CBOR map (the library would turn a string or number into an empty request, so `payloadIsCborMap()` checks the first byte), or a field of the wrong type is "This does not look like a valid payment request."
- **Token inspector, list state:** the Mint Status cell says "Looking it up in MintRadar's list…" while `/api/mints/known` loads, "MintRadar's list is not available right now." when it failed, and "Not in database" only for a loaded list that lacks the mint (`list` prop, `ListState` in `Tools.tsx`).
- **Phone text floor in the Token inspector result:** `.trc-label`, `.trc-sub`, `.tdr-label`, `.token-details-row`, `.token-memo-row`, `.token-section-label` and the Test mint chip (inline 10px, hence `!important`) are 12px at <=767px; `e2e/mobile-polish.spec.ts` scans the Token and Payment request results at 390 and 320.

#### Tools page: two columns (2026-10-21, Task U)

Desktop (>=901px): left column (`.tools-col`, a flex column) = Token inspector, then Payment request inspector; right column = "Best mint for me". The grid keeps `align-items: start`, so the cards have their natural height (no stretching to equal height, no empty space under the Token inspector); the textareas fit their column. Up to 900px one column. **DOM order = visual order = keyboard order** on every width: Token inspector (`#token`), Payment request inspector (`#payment-request`), Best mint for me (`#pick`). Ids, anchors, card contents and inspector behaviour are unchanged (`.tool-anchor-wide` is gone). CLS of `/tools` measured with the e2e mocks (dev server, load + settle, 3 loads): 390x844 0.1092 -> 0.1040, 1440x900 0.0041 -> 0.0030.

### Token inspector: one calm sentence for an undecodable token (Task Y I, 2026-10-21)

`parseCashuToken()` returns `INVALID_TOKEN_MESSAGE` — "This does not look like a valid Cashu token." — for any `cashuA` / `cashuB` string the decoder rejects (truncated, not JSON, invalid UTF-8, bad CBOR, not base64url). The decoder's own text ("Malformed UTF-8 sequence", "Unexpected end of data", ...) was appended in brackets before and is no longer read at all, so it cannot reach the DOM. Text that does not start with cashuA / cashuB keeps "Not a Cashu token — expected a string starting with cashuA (v3) or cashuB (v4)." (app-written). The Check-if-spent error is the fixed "Could not check spent status — Could not reach the mint. This says nothing about the token itself." (the fetch / library message is no longer shown). Tests: `cashuToken.test.ts` (nine malformed shapes), `e2e/tools.spec.ts` ("shows no library error text for ...": random text, truncated cashuA, not-JSON cashuA, bad-CBOR cashuB, bare cashuB; the page text is scanned for decoder vocabulary).

### Token inspector: format names v4 and v3 (Task T1, 2026-10-29)

NUT-00 calls `cashuB` the V4 token and `cashuA` the V3 token (deprecated). The Token inspector subtitle now reads "Paste a Cashu token (v4 or v3) to check its mint, amount and reliability before redeeming." and the textarea placeholder "v4 token (cashuB…) or v3 token (cashuA…)" (it may wrap to two lines on a phone). The textarea has no aria-label. The "Not a Cashu token" message and the result's version cell already name both ("cashuA (v3) or cashuB (v4)", "v4 (cashuB)") and are unchanged. Pinned in `e2e/tools.spec.ts`.

### Token inspector: cashuB / cashuA names and keysets v3 tokens (2026-12-07)

Keysets v3 (NUT-02 version byte `02`, cashubtc/nuts#443) made "v3" ambiguous, so the format is named by its prefix only:
the Format row reads `cashuB` / `cashuA`, the subtitle "Paste a Cashu token (cashuB or cashuA) …", the placeholder
"cashuB… or cashuA… token" and the not-a-token message "… starting with cashuB or cashuA." (supersedes the v4/v3 names of
Task T1 below). `utils/tokenKeysetIds.ts` reads the keyset ids from the token text alone (cashuA JSON, a minimal CBOR
reader for cashuB, which carries 8-byte short ids) and `unsupportedKeysetIds` flags ids above
`MAX_SUPPORTED_KEYSET_VERSION_BYTE` (1 = what cashu-ts 4.x decodes; `tokenKeysetIds.test.ts` pins it against the
library, raise it with the upgrade). `TokenInfo.unsupportedKeysetIds`; `decodeTokenWithMint` / `checkTokenSpentState` throw
`UnsupportedKeysetError` after the mint-URL check and BEFORE any request, so such a token used to show "Could not reach the
mint" and now shows the neutral chip "Newer keyset format", the Signatures sentence `UNSUPPORTED_KEYSET_SENTENCE`
(tokenVerdict.ts) and, on Check if spent, "Spent check not available … No request was made to the mint." No "Asked … at" line,
no fee block, no unknown-keyset warning for it. e2e: `token-inspector-decode-verify.spec.ts` (no request reaches the mint).

### Payment request inspector: status dot and transports wording (Task Q1, 2026-10-22)

- **Status dot.** The "Online" mark in an Accepted-mints row used to be a text glyph "●" inside `.pr-mint-status`, which is coloured `--text2`, so every status looked light grey, while the Dashboard card dot is a coloured element. It is now a 9 px `.pr-mint-dot` (`Tools.css`) whose `background` comes from `statusDotColor()` in `utils/mintFormatting.ts`, the same function `MintCard` uses for its `.status-dot` (inline style), so there is one colour definition: Online `--green-bright`, Offline and Degraded (offline 24h+) `--red`, Archived and Unknown `--text3`. The class is NOT the card's `.status-dot`: that rule lives in `Dashboard.css`, a lazy page chunk that is not loaded on a direct visit to `/tools` (see the CSS-leak section in `card-and-mint-detail-ui.md`). The Token inspector's "Mint Status" cell colours its whole "● Online" text with `--accent` (same green as `--green-bright`), so it is not grey and was left alone. Covered by `payment-request.spec.ts` (computed colour equals the card dot's) and `statusDotColor` in `mintFormatting.test.ts`.
- **Transports.** With no transports the section reads "None listed: the payment is returned directly (in-band)" (`data-testid="pr-no-transports"`, plain 12 px text, no `title`); every other empty row keeps "Not specified".

### Token inspector: claim fee and keyset status (2026-10-27, `ara/token-fee-keyset`)

The Verify part gets a "Mint fee" block (`ClaimFee` in `Tools.tsx`, `data-testid` `token-claim-fee`) under the Signature check, shown once Verify has ended (not for `bad-mint-url`). Its ⓘ is `CLAIM_FEE_TEXT`.
- **Fee**: NUT-02 input fee of the one swap that claims the token, `ceil(sum of each proof's keyset input_fee_ppk / 1000)` in the token's unit (`tokenFeeFacts` in `cashuToken.ts`, rounding via `inputFeeFor` from `feeExamples.ts`). A keyset with no `input_fee_ppk` counts 0 (NUT-02 default, same as `feeExamples.ts`). Lines: "Claiming this token costs N sat in mint fees." / "No mint fee to claim this token." / "Mint fee unknown: …". The fee is unknown (never guessed) when any proof's keyset is not listed, or when the mint did not answer and nothing is stored.
- **Keysets**: one row per keyset the proofs use (`token-keyset-status`): id, coin count, rate ("0.4 sat per coin", `formatFeeRate` + `feeUnitLabel`), and Active / "Inactive. The mint no longer issues coins from this keyset. Swap these coins to an active keyset soon." / "Unknown. Not listed by the mint."
- **Source**: the keysets `decodeTokenWithMint` already loaded (`loadMint` fetches `/v1/keysets`; `wallet.keyChain.hasKeyset` / `getKeyset(id)`, cross-unit, `.isActive`, `.fee`), so no extra request. If Verify could not reach the mint, the stored `KnownMint.lastKeysets` (kept for offline mints) are used with the line "From MintRadar's last keyset check (<UTC time>). The mint did not answer now." The per-proof ids for that path are read locally (`localProofKeysetIds`; null for short v2 ids, then the fee stays unknown).
- The fee line uses its own class `.token-fee-result` (same look as `.token-verify-result`), so the Signature check stays the one `.token-verify-result` that existing tests address.
- Tests: `cashuToken.test.ts` (rounding over the sum, missing ppk = 0, inactive, unknown -> null, live keychain lookup), `e2e/token-claim-fee.spec.ts` (fee in sat, no fee + inactive, unlisted keyset, unreachable). `makeDleqMint` takes `inputFeePpk` / `active`. Tooltip fixture and `tools-token-test-mint` count (3) updated.

#### Best Mint Wizard: latency only breaks ties, deterministic order, score once (2026-11-14)

Supersedes the next section for the "not Fast" case. `latencyPart()` in `wizardScoring.ts` is the latency part of a wizard score. With "Fast from here" selected it is `w.latency * latencyScore(...)` (relative to the slowest measured candidate, unchanged: latency is the chosen priority). Without it, it is the `latencyScore` band (1 / 0.5 / 0) times a credit of `LATENCY_TIE_BREAK_POINTS` = **2 Reliability points** (`2 / 100 * w.reliability`, the same scale as `SOFTWARE_PREFERENCE_BONUS`), so latency can only reorder mints whose other parts are within 2 points. Why: with the full latency weight the bands still made a failed or blocked measurement (CORS, the 5 s timeout) or a mint just over 2000 ms cost up to about 28 (or 14) Reliability points under "Reliable", so a higher-scored mint could still lose #1 to a noisy measurement. The weights (`weightsFor`) are unchanged and still sum to 1.

Deterministic order: `rankWizardRecs` (`wizardPick.ts`) breaks a tie of the final score (within 1e-9) by the higher Reliability Score, then the mint URL A to Z, so the same data gives the same order whatever order the candidates came in; the 20 candidates that get measured are also picked by Reliability Score, then URL (`Tools.tsx`). The reason line (`wizardReasonText`) no longer contains "Reliability N": the card's badge already shows the score (it was in one card twice). Tests: `wizardScoring.test.ts` ("latencyPart"), `wizardPick.test.ts` (tie order, reason line), `e2e/tools-wizard-b2.spec.ts`.

#### Best Mint Wizard: latency without "Fast from here" (2026-11-13)

`latencyScore()` in `wizardScoring.ts`. With "Fast from here" selected the latency component is relative to the slowest measured candidate, as before. Without it, latency only penalises a slow mint: 1 under `LATENCY_SLOW_MS` (2000), 0.5 under `LATENCY_VERY_SLOW_MS` (5000), 0 otherwise or without a measurement (the card colour bands). Before, the relative value was used in both modes: at the "Reliable" weight (0.18 of the score, one Reliability point is 0.0063) a few percent of one noisy browser measurement outweighed a Reliability point, so two identical searches named a different #1 (external review 2026-11-11: Minibits 98 vs Kinda Reckless 97). The weights are unchanged; NUT count and reviews still move the order by design. The result line says "% uptime (24h)" (it is `uptimePct24h`).

#### UI/UX audit fixes, Tools (2026-11-15)

- **Unknown keyset:** when the keysets the mint lists (live Verify answer, else its last stored keysets) do not include a
  token keyset, the Verify part shows an amber `role="alert"` block (`.token-unknown-keyset`, `data-testid="token-unknown-keyset"`)
  above the Mint fee block: "This mint does not list keyset <id>. The token may not come from this mint, or may be invalid."
  (`unknownKeysetIds()` in `cashuToken.ts`). The fee note stays separate.
- **Unspent wording:** NUT-07 checkstate only looks up Y = hash(secret), so made-up proofs come back unspent too. The green
  "All N proofs unspent — this token has not been redeemed yet." is kept only when `unspentConfidence()` says "confirmed"
  (signature check `valid` and no unknown keyset). Otherwise the line is neutral (grey): "All N proofs unspent: the mint has not
  marked them as spent. Its signatures could not be confirmed, so this does not show the token is genuine."
- **Wizard results:** each finished "Find my mint" scrolls `.wizard-results` to just below the sticky `.navbar` (its measured
  height: two rows on phones; smooth unless reduced motion) and focuses a visually hidden heading (`data-testid="wizard-results-heading"`, "N recommended mints").
- **One latency per row:** the meta line shows "N ms from your browser" only when the reason line does not already carry it
  (`reasonMentionsLatency()`, `wizardPick.ts`: "Fast from here" or a latency limit chosen).
- **Disabled primary button:** `.tool-btn-primary:disabled` is neutral grey (`--bg3` fill, `--text3` text, inset 1 px border
  shadow, opacity 1) instead of faded green; the height does not change when it becomes enabled.
- Tests: `e2e/ux-audit-1115-tools.spec.ts`, `cashuToken.test.ts` (unspentConfidence / unknownKeysetIds),
  `wizardPick.test.ts` (reasonMentionsLatency).

### Tools, 2026-11-19 redesign (phase 6c)

Approved mockup `~/Claude/refs/mintradar-redesign-1118/tools.html`; styles in the "phase 6c" block of `Tools.css`.
- **Token inspector:** the solid copper action reads **"Inspect token"** (it was "Inspect & Verify Token"; the
  "Inspecting…" / "Verifying with mint…" phases are unchanged) at its own width at the card's left edge, with "Paste a token
  first." beside it while the field is empty (`.tool-act`). The privacy sentence is its own row with a lock (`.tool-private`):
  "Decoded in your browser. Our server never sees the token; checking it contacts only the mint named in it."
  Since 2026-11-28 (owner) both privacy sentences are tooltips: the ⓘ right after each inspector's title (`TOKEN_PRIVACY_TEXT`
  "Where the token goes", `PAYMENT_REQUEST_PRIVACY_TEXT` "Where the payment request goes"); the visible rows are gone.
- **Payment request inspector:** the same privacy sentence ("Decoded in your browser. Nothing you paste here is sent anywhere.") and
  "Paste a payment request first." in the text face.
- **Best mint wizard:** "Step N of 2" over a copper progress bar (`.wizard-step-bar`, `role="progressbar"`; the numbered
  circles are gone); the amounts in words ("under 10,000 sat", "10,000 to 100,000 sat", "over 100,000 sat", and "under about
  $10" etc. for the other units); a chosen answer is copper (`--action`), not the green of a mint state. The "Add to wallet"
  button of the mockup's result was NOT added: the whole result row is already a link to the mint, and a button inside it
  would nest interactive controls.
- `e2e/payment-request.spec.ts` ("decoding sends nothing") ignores same-origin `/fonts/*.woff2` requests: the mono face of
  the result may load only then, and a static font file carries nothing that was pasted.

### Tools, 2026-11-19 mockup alignment (owner: "the buttons as in the design")

- The solid copper action is **faded copper (opacity .45) while disabled**, as in the mockup (it was neutral grey after
  the 2026-11-15 audit; the owner chose the mockup). The privacy lines use an info icon.
- Wizard: title **"Find a mint for me"** with "Step N of 2" at its right, the copper bar under both (the helper line is
  gone); the currency switch is the shared segmented control at the card's width (copper line under the chosen unit);
  "How much do you plan to keep there?" with radio-like rows (dot, word, amount at the right; copper when chosen);
  "Find my mint" is a 40 px solid button at the left; "Start over" is outlined.
- Results: the score as a readout (accessible name "Reliability N"), the name as a link to the mint, the facts under it,
  and an outlined **"Open in Cashu.me"** (owner's choice of name; `wallet.cashu.me/?mint=`). The row is no longer one
  clickable box, so the button is not nested in a link.

- Best Mint Wizard (2026-11-22): the line under #1 names one or two concrete reasons it beats #2
  (`whyBestReasons` / `whyBestText` in `wizardScoring.ts`: higher Reliability Score, better reviews, more NUTs,
  faster from your browser, your preferred software), e.g. "Best match: higher Reliability Score (92 vs 78) · better
  reviews (4.2★ from 12 ratings)". With no runner-up it keeps "Best match for your filters".

- Phone/tablet order (M10, 2026-11-22, owner's choice): at ≤900px the one column shows Best mint for me first, then Token inspector and Payment request inspector.
  - This is done with CSS `order` (`.tools-col { display: contents }`, `#pick.tool-anchor { order: -1 }`); the DOM order is unchanged.

### Review fixes (2026-11-27)

- The wizard does not offer the unit TIH (`WIZARD_HIDDEN_UNITS`; owner: MSAT stays). Since 2026-11-28 it offers only sat, usd,
  eur and msat (`utils/wizardUnits.ts` `WIZARD_UNITS`, owner): a mint's own units ("chf", "chf-employee", "chf-musician"
  of mint-f8xsif6.cdv.be-bop.dev, TIH) are left out; a new currency is added there on purpose.
- "Find my mint" has no "→" (G-C); the same for "Browse tracked mints" and the Learn CTA links.
- The tool a link opens (`#pick`, `#token`, `#payment-request`; `.tool-anchor-hl`, 2.8 s) is highlighted in copper
  (`--action` border, `--action-soft` ring) and its focus ring is copper too (owner; it was green, the colour of a
  mint's health).

### Review 2026-11-28 (approved mockup `~/Claude/refs/mintradar-tools-mockup-1128`)

- **T1, result block at the top of the Token inspector** (`.token-verdict`, `data-testid="token-verdict"`, `data-checked` true
  once the spent check answered): "<amount> · <state>" with the Test mint chip, a sub line, then the actions
  (Check if spent / Check again, Redeem to Lightning, Open in cashu.me, View Mint Detail; no arrows, no `title`). The
  wording of every state is in `utils/tokenVerdict.ts` (tests: `review1128ToolsStats.test.ts`): not checked yet (neutral,
  says the mint will see the check), asking the mint…, ready to redeem (green, only with confirmed signatures,
  `unspentConfidence`), not spent yet (neutral), already spent (red), partly spent and spent status unknown (amber),
  pending, not a usable mint. Decode and Verify follow under it; the old `.token-spent` block in Verify is gone.
- **Spent token:** no Redeem (it was a greyed non-link), no Open in cashu.me, and no Mint fee block (owner).
- **T4:** no ⓘ / `title` on the action buttons (owner); "Paste your token on the redeem page." is gone; the cashu.me line is
  one sentence under the actions (`data-testid="token-wallet-note"`), after the "Asked mint … at …" source.
- **T2:** labels in sentence case in the text face ("Mint status"), the amount with its unit ("21 sat", the unit line is
  gone), the status as a dot + word; mono only for the token, keyset ids and the host (`.trc-host`).
- **Phones:** Check if spent and Redeem each take a row, Open in cashu.me and View Mint Detail share one (44 px).
- **W1:** `whyBestReasons` says "rated by more people (4.9★ from 16 vs 5.0★ from 5)" when #1 has the lower average from
  more ratings, "better reviews (4.8★ from 30 vs 3.9★ from 8)" otherwise, and adds "Reliability Score nearly the same
  (98 vs 99)" (within `NEARLY_SAME_SCORE` = 3) or "Reliability Score lower (90 vs 96)" whenever #1 has the lower score.
- **W2:** a chosen priority's tick is copper (was green). **W3:** each fact of a result's line is one unbreakable piece
  (`.nw`): "766 ms from your browser · Uptime 24 h 100% · ★ 4.9 (16) · LN".
- **Payment request inspector (P1, P2):** "Accepted mints", "Transports" as sentence-case section titles; rows in the
  order Amount (with its unit; the Unit row only for an open amount), Description, Single use ("Yes: can be paid only
  once", `data-testid="pr-single-use"`; the separate one-shot note is gone), Request id, Locking condition.
- Not done on purpose: a privacy line in the wizard (W4, owner); the page layout stays (L1 A).

### Inspectors, second pass 2026-11-28 (owner-approved mockup `~/Claude/refs/mintradar-inspectors-mockup-1128`)

**Token inspector** (`pages/Tools.tsx`, `utils/tokenVerdict.ts`, the "Inspectors, second pass" block of `Tools.css`):
- The result card (`data-testid="token-verdict"`): the amount once and large (`token-amount`, "21 sat"), the Test mint
  chip (with `TEST_MINT_TEXT`) once beside it, then TWO state chips: the signature check (`token-sig-chip`,
  `signatureState()`: "Signed by <mint>", "Checking signatures…", "Signatures not checked", "Signatures don't match
  this mint", …) and the spent check (`token-spent-chip`, `tokenVerdict().chip`: "Spent: not checked yet", "Not spent",
  "Already spent", "Partly spent", "Spent: pending", "Spent status unknown"). "not checked yet" above a green "Verified"
  read as a contradiction; they are two checks. One sentence under them only when needed (`token-verdict-sub`), the
  test-mint sentence once (`token-test-line`). The actions inside the card (Check if spent, Redeem to Lightning, Open in
  cashu.me) and an ⓘ "About these buttons" with `CHECK_SPENT_NOTE` (+ `OPEN_IN_WALLET_NOTE` when that link is shown);
  the visible note lines are gone (owner). No "View Mint Detail" button: the mint's name in the table is the link.
- One details table (`token-details`, `.tdt`) instead of the Decode / Verify parts: Mint (always a picture: the proxied
  icon of a tracked mint, otherwise initials built locally with no request; name as link, host), Mint status, Reliability
  Score ("92 · High Reliability" / "Not scored (test mint)"), Signatures (ⓘ, the full sentence; "All 3 coins signed by
  this mint" + "Does not show whether they are spent."), Mint fee (ⓘ, "1 sat to claim, rounded up", per keyset "3 coins
  × 0.1 sat · keyset 017bc604…40fda · active", the full id in a tooltip), Format ("v4 (cashuB) · 3 coins"; "coins"
  everywhere, no "Proofs"), Spending conditions, Memo. Under it one line: "Read in your browser. Asked <host> about the
  signatures at <time>; whether spent at <time>." (`token-verify-source`, `token-spent-source`). Phones: one column per row,
  each action its own row with the ⓘ after the last.
**Payment request inspector** (`components/PaymentRequestInspector.tsx`): a summary card (`pr-summary`) with the amount
large (`pr-amount`, "Any amount" without one), "· <description>" and one sentence (`pr-summary-line`: "Only ecash from
Testnut mint. Can be paid once." / "Prefers ecash from …; other mints are accepted too." / "Ecash from any mint.", plus
"Locked to a key (P2PK)."); the rows no longer repeat the amount and description; "Locked to a key: No"; "Accepted mints ·
only these / others accepted too" (`MINT_LIST_*_TEXT`, the sentence under the mints is gone); every mint with its picture
(same rule as the token) and its host; "Where to send the payment" with "Give it to the requester directly. The request
names no Nostr or HTTP address." when there is no transport. R1: `.tool-title` has a 6 px gap before its ⓘ.
- **Moves to the result (owner, 2026-11-28):** after "Inspect token" (only that click, not later updates) and after a
  payment request is pasted (`onPaste`; typing does not move the page) the page scrolls so the result card / summary (or
  the request's error) starts 12 px under the sticky navbar, unless its top is already in the upper 55 % of the screen
  (`utils/revealResult.ts`, `revealTarget()` pure + unit-tested; smooth, instant with reduced motion). e2e:
  `e2e/tools-reveal-result.spec.ts`.

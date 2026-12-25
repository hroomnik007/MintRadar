# MintRadar — Reviews feature, Nostr pool singleton (split from CLAUDE.md)
> Note: references like "see X below" in this file may point into another docs/claude file; the map is the index in CLAUDE.md.
## Nostr pool singleton

`src/core/nostr/pool.ts` exports `sharedPool` — a single `SimplePool` instance patched with exponential backoff (1s base, doubles per attempt, 5-min cap, ±20% jitter). All frontend Nostr reads/writes must use `sharedPool`. Never call `sharedPool.destroy()`.

## Nostr data rule (2026-10-20)
Every event from a relay is checked before it is used: right `kind`, `verifyEvent()` true, `pubkey` one of the pubkeys that were asked for. A relay can ignore the `authors` filter, serve other kinds, stale copies or forged events, and a failed check is ignored silently (no log with the content). For replaceable events (kind 0, 3, 10002, 10003) the NEWEST valid event (`created_at`) is used, never the first to arrive.
- **kind 0 (profiles):** frontend `pickNewestProfileEvents()` in `src/core/nostr/profileEvents.ts`, used by `useMintReviews` (reviewer profiles), `useMintOperatorNip05` and the Watchlist recommenders (`Watchlist.tsx`); backend `pickNewestProfileEvents()` in `backend/src/profilesSync.ts` (fills `nostr_profiles`). The two copies are separate (no shared package) and tested separately. Only the newest valid event is parsed: if it has no usable field, an older event is NOT consulted.
- **kind 0 fields are used only when they are strings** (`typeof` check in `useMintReviews`, `parseProfileMeta` in `client.ts`, the Watchlist recommenders; `avatarInitial()` returns null for a non-string), since 2026-12-10: a profile with `"name": 42` threw inside the Reviews tab render and replaced the whole app with the error page (audit run-5 LOW). Tests: `profileReaders.test.tsx`, `npub.test.ts`.
- **kind 3 (follow list):** `fetchFollowRecs` keeps only kind 3, a valid signature and the user's own pubkey as author, sorts by `created_at` descending and uses the first.
- **kind 30078 (watchlist, NIP-78 app data, `d` = `mintradar:watchlist`; legacy kind 10003 read once as a migration source):** `watchlistSync.ts` validates kind, `d`, author and signature and keeps the newest.
- **Login readers: first VALID event wins, on purpose (2026-10-20):** `subscribeFirstEvent()` (`fetchNostrProfile`, kind 0) and `bootstrapUserData()` (kind 0 `gotProfile`, kind 10002 `gotRelays`) in `src/core/nostr/client.ts` act on the first event that passes `isAcceptedEvent(ev, kind, pubkey)` (`src/core/nostr/profileEvents.ts`: right kind, `pubkey` is the user's, `verifyEvent()` true) and close the subscription, so login never waits for the slowest relay (the latency of the first accepted event is its arrival time). A rejected event is ignored silently (nothing logged) and neither ends nor consumes the subscription: the next event is still waited for. These readers do NOT pick the newest, so a stale-but-valid kind 0 or 10002 from a lagging relay can win; that trade-off is accepted for login speed. Tests: `src/__tests__/loginReaders.test.ts` (real signatures, `verifyEvent` not mocked) and `bootstrapUserData.test.ts`.
- **Library fact (nostr-tools 2.25.2, read from `node_modules`):** `new SimplePool()` defaults `verifyEvent` to the library's own (`pool.js`: `super({ verifyEvent, ... })`); `AbstractRelay` calls `matchFilters(filters, event) && this.verifyEvent(event, url)` before `onevent`, otherwise `oninvalidevent` (`abstract-relay.js` ~line 482), and `querySync` and `get` run on `subscribeMany`. `src/core/nostr/pool.ts` passes no option, so signatures and the kind/author filter are already checked for every `subscribeMany`/`querySync`/`get` result. The readers' own checks are defence in depth (and cover the case that an option is ever passed); `verifyEvent` caches its verdict on the event object, so the second call is free. Tests that stub the pool bypass the library, so they must check the readers' own rules.
- A test that forges an event must build it field by field: a `{ ...ev }` spread of a `finalizeEvent()` result copies nostr-tools' internal "already verified" marker and the forged copy passes `verifyEvent()`.

## Reviews Feature (Mint Detail)

**Live read only after the Reviews tab opens (P-B, review 2026-11-27).** `useMintReviews(url, extraPubkeys, enabled)`:
Mint Detail passes `enabled` true once the Reviews tab or the review dialog has been opened for that mint (state
`liveReviewsFor`). Before, the relay read and the signature check of ~100 events ran on every Mint Detail load, about
0.8 s of main thread on a phone (4x CPU) for a list the Overview does not show. The rating tile and the counts use the
stored rollup and `/api/mints/nostr-reviews` as before; the profiles lookup (second effect) waits for the live read too.
**The list does not wait for the live read (2026-12-15, UX review of 12-14):** `reviewsListLoading` in Mint Detail is true only while `/api/mints/nostr-reviews` has not answered (or it failed and the live read still runs). The stored list IS the shown set (live events only replace a stored one with a newer version or add the signed-in user's own), so it is shown at once and the live read updates it in place (avatars from kind:0 arrive with it; until then the server's profile names).

All review-related relay lists live in `src/core/nostr/relays.ts`:
- **REVIEW_READ_RELAYS** (added 2026-08-30) — curated 7-relay fast-path used by `src/hooks/useMintReviews.ts` for the client-side read. `querySync` resolves only once EVERY listed relay EOSEs or times out, so this is deliberately small and only relays measured to connect+EOSE <600ms. Excludes `relay.8333.space` (EHOSTUNREACH), `relay.snort.social` (503 on anon REQ), `nostr.wine` (403), and the slower long-tail. Paired with `{ maxWait: 2000 }` on the querySync call (without it, nostr-tools falls back to a 4400ms per-relay EOSE ceiling — that was the bulk of the old client-side review-load delay).
- **REVIEW_RELAYS** (= DISCOVERY_RELAYS + `relay.minibits.cash`) — no longer used for the read path; kept only as the base for REVIEW_PUBLISH_RELAYS.
- **REVIEW_PUBLISH_RELAYS** (= REVIEW_RELAYS + 7 extra relays: bitcoiner.social, nostr.mom, oxtr.dev, mostr.pub, noswhere.com, pyramid.fiatjaf.com, lopp.social) — wider net used only by `src/hooks/useSubmitReview.ts` when publishing, for propagation reach
- **PROFILE_RELAYS** — unchanged, used for kind:0 profile lookups only

**Announcement `d` is trusted only for its own mint (audit run-5, 2026-12-10).** `reviewMatching.trustedAnnounceD()`: the stored `nostr_announce_d` takes part in review matching (`byId`, the `#d` / `#a` relay filters) only when it is the mint's own pubkey (also the 64-hex x-only form), its own URL, or, for a row without a stored pubkey, an identifier no other row claims. Before, any key could publish a kind:38172 with `u` = mint A and `d` = mint B's pubkey and B's reviews were counted for A (last write wins, rows unordered). Tests: `reviewMatching.test.ts` ("announcement d from an untrusted announcer"), `reviewsSyncRun.test.ts` (prune), `discoveryAnnounceGuard.pg.test.ts` (real Postgres: the upsert guard and the prune).

**Shared identifiers and malformed reviews (audit run-6, 2026-12-24).** A mint can report any pubkey in `/v1/info`. When two tracked mints share an identifier, the one tracked first keeps it (`loadMintReviewIdentities` is ordered by `discovered_at`), and identifiers count only when no URL of the event belongs to a tracked mint. A rating that is not a number is no rating, U+0000 is removed from the text, and an event with an unusable `created_at` (or more than a day ahead) is skipped before it can replace an older one, so one event cannot fail the batch of its mint. Tests: `auditRun6.test.ts`, `auditRun6.pg.test.ts`.

**Review event tags (2026-11-16).** Reviews written on MintRadar (`submitMintReview` in `src/hooks/useSubmitReview.ts`) carry, in this order: `['d', mintUrl]`, `['k', '38172']`, `['u', mintUrl, 'cashu']`, `['rating', N]` and `['comment', text]` only when there is a comment. The NIP-87 `k` tag makes them visible to apps that filter by `#k: ["38172"]` (cashu.me drops any 38000 event without it). `d` stays the mint URL on purpose: cashu.me matches a review to a mint by the `u` tag. Every MintRadar reader of `u` reads only index 1 (the URL), so the third element changes nothing here (`reviewMatching.ts` only skips `u` tags marked `fedimint`). Reviews written before this change have no `k` tag; they are signed by their authors and cannot be changed, so apps that filter by `#k` (cashu.me) do not show them. `submitMintReview` takes the logged-in pubkey and publishes only an event signed by it; another account in the signer gives an error in the dialog (2026-12-25). Test: `src/__tests__/useSubmitReview.test.ts`.

Backend `REVIEW_SYNC_RELAYS` (`backend/src/reviewsSync.ts`, re-exported from `index.ts` as `NOSTR_REVIEWS_RELAYS`) is the broad list used by the hourly background sync — it has a generous time budget so it favours coverage over latency (opposite trade-off from REVIEW_READ_RELAYS). **As of the 2026-09-19 audit it is no longer a straight mirror of the old REVIEW_RELAYS** — see "Discovery relays" above for its current composition (`DISCOVERY_RELAYS` + minibits.cash + mom + eden.nostr.land + nostr21.com). `backend/src/__tests__/nostrReviewsRelays.test.ts` pins the exact array as a drift tripwire, and now also cross-checks `DISCOVERY_RELAYS` directly against the frontend's own array. The frontend fast-path list is deliberately NOT mirrored.

## Reviews sync (hourly, batched, incremental, paced — 2026-10-05)

**Why one hour.** A review published by someone else used to show on MintRadar only after up to 6 hours (the sync rode on the 6h discovery cycle): a kashu.me review published at 16:11 UTC was not there two hours later because the last sync had ended at 15:45. One hour is the owner's decision. To make it cheap for the relays (reads cost them work even though we publish nothing) the sync was rebuilt so each relay sees a handful of requests per hour, not 76 in a burst.

**Schedule** (`reviewsSchedule.ts`, started in `cron.ts`): its own timer, independent of discovery (the discovery cycle no longer calls the sync). `REVIEWS_SYNC_PERIOD_MS` = 60 min, `REVIEWS_SYNC_START_OFFSET_MS` = 3 min after boot, plus a random jitter of up to `REVIEWS_SYNC_JITTER_MAX_MS` = 5 min **per tick** (ticks sit on an hourly grid, each moved by its own jitter, so a long run never shifts the grid) so the load does not line up with the 5-minute probe, the `:03/:13/...` audit sync or the daily jobs. **Single-flight:** a tick that finds the previous run still going is skipped with one log line (`isReviewSyncRunning`, `reviewsSync.ts`); allowlist mode skips the tick silently (no relay traffic).

**One run** (`runReviewsSync` in `reviewsSync.ts`, relay side in `reviewsRelayFetch.ts`; relay list: see "Relays added 2026-10-06" below):
- **One connection per relay per run**, closed at the end, talking plain `ws` (not `SimplePool`, which hides CLOSED reasons and NOTICEs). Relays run in parallel, each one strictly **one REQ in flight**, with a random **1–2 s pause between batches** to the same relay.
- **Batching:** one REQ per batch of `REVIEW_BATCH_SIZE` (20) mints: `{kinds:[38000], "#u":[<=20 urls>], limit:500[, since]}`. Events are mapped back to mints by their `u` tag with the same exact-string match as before (`groupEventsByMint`; an event naming two tracked mints belongs to both), so which review belongs to which mint is unchanged. If an answer reaches `limit` the batch is asked again in halves (down to single mints) so a busy mint cannot push the oldest reviews of the others out of the answer. No NIP-11 document is fetched anywhere in the backend, so the batch size is always the default (the number of tag values a relay accepts is not known).
- **Incremental:** per relay, `since` = start of the last *clean* run on THAT relay minus `REVIEW_SINCE_OVERLAP_S` (2 h). Progress is kept per relay in the table **`reviews_sync_relay_state`** (`last_ok_started_at`, `last_full_at`; survives restarts) and only moves for a relay that answered every batch, and only if everything fetched was stored. After a failure the state stays put, so the next run reaches further back. **Full sweep:** a relay with no state, or whose last full sweep is ≥ 24 h old (minus a 10 min slack for the offset and jitter, so it does not slip to ~25 h), runs without `since`; edited, old or relay-delayed events are picked up there. A failed sweep leaves `last_full_at` alone, so it is retried on the next run. If the state table cannot be read the run is a full sweep.
- **Back-off:** a CLOSED whose reason contains "rate-limited", "too many" or "blocked", a NOTICE of that kind, or the relay closing the connection after a REQ: the relay is skipped for the rest of the run and counted as failed. **3 consecutive failed batches** (timeout, other CLOSED, socket error) skip it too (`REVIEW_MAX_CONSECUTIVE_FAILURES`); a success resets the counter. An unreachable relay fails at connect with no REQ. A failed batch is not retried within the run (the next run reaches back further). Each skipped/failed relay logs one line with the relay URL and a fixed reason code (never relay-supplied text). **Risk to watch after the first deploy:** a relay that rejects 20 tag values with a "too many ..." CLOSED is skipped every run; the per-relay lines show it and the fix is a smaller `REVIEW_BATCH_SIZE`.
- **Maximum run time:** `REVIEW_MAX_RUN_MS` = 10 min; after that the run stops cleanly, logs it, and relays that did not finish are not marked clean.
- **Storage is unchanged:** signature (`verifyEvent`, once per distinct event across relays) and kind are checked, then `dedupeAndParseReviewEvents` → `persistMintReviews` per mint (empty-review and operator rules in `aggregateReviews`, `ON CONFLICT ... WHERE created_at <`, nothing is ever deleted). Only mints that at least one relay answered for are written and stamped (`reviews_checked_at`), so `lastReviewsSyncAt` advances hourly; if no relay answers, nothing is stamped.
- **Log:** one line per relay per run (since 2026-10-13, counts only: `[reviews-sync] relay=<host> result=ok ms=<n> delivered=<n> exclusive=<n> new=<n>`; a failed or skipped relay keeps its earlier text `relay <url> failed|skipped: <reason>` plus the same fields), and one line per run with counts only: `[reviews-sync] done: mints=… relays_used=… relays_failed_or_skipped=… reqs=… events=… reviews_stored=… mints_updated=… full_sweep_relays=… duration=…s`. No keys, no event content.

**Relay delivery counters (2026-10-13, `backend/src/reviewsRelayStats.ts`).** Measures what each sync relay contributes. Nothing about the sync changed (relays, pacing, back-off, incremental/full logic, what is stored in `mint_reviews`); the counters are side bookkeeping and a failure in them only drops that run's counters.
- **Per run, in memory:** after the existing signature/kind check, per relay the ids of the validated events it delivered. `delivered` = distinct ids from that relay, `exclusive` = of those, ids no other relay delivered in the same run (ids from a relay that failed in that run still count as "delivered by someone"), `new` = of those, ids not yet in `mint_reviews` before this run's inserts (one `event_id = ANY(...)` query per run, run before the inserts). Only relays whose result is `ok` are credited; a failed or skipped relay gets `failed_runs`/`skipped_runs` + its `ms`, deliveries 0. A relay that ran out of run time (`deadline`) is not counted as a run. At most 50 000 distinct ids are tracked per run; beyond that the run line carries `accounting=truncated`. `new` counts an id even if a newer event of the same author replaces it in the same run (it is not "stored", only "not seen before").
- **Persistence:** columns added to `reviews_sync_relay_state` (additive, `IF NOT EXISTS`, default 0): `runs`, `ok_runs`, `failed_runs`, `skipped_runs`, `events_delivered`, `events_exclusive`, `events_new`, `total_ms`, `last_run_exclusive`, `counters_since` (per row, set when the row/columns were created, never reset). Written once at the very end of a run in ONE statement for all relays (atomic: an aborted run writes nothing, a finished one exactly once); values only grow. Because a relay that never finished a clean run needs a row too, `last_ok_started_at` became nullable (NULL = no clean run yet; `loadRelayState` ignores such rows, so it still means "full sweep"). No ids, pubkeys, review text or mint URLs are stored.
- **Report (read-only, run by the owner):**

```sql
SELECT relay,
       round(100.0 * ok_runs / NULLIF(runs, 0), 1)       AS ok_pct,
       round(total_ms::numeric / NULLIF(runs, 0))        AS avg_ms_per_run,
       runs, failed_runs, skipped_runs,
       events_delivered, events_exclusive, events_new,
       last_run_exclusive,
       round(extract(epoch FROM now() - counters_since) / 86400, 1) AS days_of_counters
  FROM reviews_sync_relay_state
 ORDER BY events_exclusive ASC, events_new ASC;
```

- **Decision rule:** a relay is a removal candidate only when, after at least 14 days of counters, it contributed zero exclusive AND zero new events AND it failed in more than 20 percent of its runs (`(failed_runs + skipped_runs) / runs`) or never succeeded (`ok_runs = 0`). A reliable relay with zero exclusive events is kept: a relay costs about 4 paced requests per run, and dropping a healthy relay risks missing reviews. A relay missing from the table that is in `REVIEW_SYNC_RELAYS` has not run since the counters exist.

**Relays added 2026-10-06: `nostr-01.yakihonne.com`, `relay.nostr.wirednet.jp`** (`REVIEW_SYNC_RELAYS` is now 18). Server-side only; the browser lists (`REVIEW_READ_RELAYS`, `PROFILE_RELAYS`, `DISCOVERY_RELAYS`) did not change, so the About page, `privacy-and-about.md` and `third-party-requests.md` (all about what the visitor's browser contacts; the sync list is not mentioned there) stay as they are.
- **Why these two:** a read-only measurement of 58 relays (2026-10-06) found 68 kind:38000 events on no sync relay. yakihonne held 55 unique ones, wirednet.jp 12; every other candidate at most 1. Compared with the database only 2 real reviews were missing (Minibits `/Bitcoin` 2024 "[5/5] nice", on yakihonne + data.haus; a 21mint.me operator review on wirednet.jp, which is not counted anyway). So the gain is small and the main value is a safety net for relays that may disappear.
- **Why not `nostr.data.haus`:** it is a near copy of yakihonne (same corpus, 57 vs 55 unique); adding both doubles the requests for no unique gain.
- **New relay = full sweep:** neither relay has a row in `reviews_sync_relay_state`, so `planRelayQuery` returns a full sweep (no `since`) on its first run, then the usual incremental runs and one daily sweep. Cost is the same as any other relay: ⌈76/20⌉ = 4 REQs per run.
- **Re-measurement 2026-10-13** (server logs, only 11 hours = 12 runs, after a deploy): `nostr.oxtr.dev`, `relay.nostr.net`, `nostr21.com` and `relay.damus.io` failed 0 of 12 runs; the only failure was `nostr-01.yakihonne.com` once (`3-failures-in-a-row`). No relay was removed. The unique contribution of a relay could not be measured then (successes were not logged per relay, `mint_reviews` has no source relay); that is what the counters in "Relay delivery counters" above are for.

**REQ load per relay** (76 mints served by `/api/mints/known`, 18 relays in `REVIEW_SYNC_RELAYS`; `getKnownMints()` reads every `mints` row, so the real count can be slightly higher):

| | before (6 h, per mint) | after (hourly, batched) |
|---|---|---|
| REQs per relay per run | 76 (1 216 across 16 relays; 18 since 2026-10-06), 3 at a time, in a burst | ⌈76/20⌉ = **4**, one at a time, 1–2 s apart |
| Runs per day | 4 | 24 |
| REQs per relay per day | 304 | **96** (+ one full sweep per day, still 4, + halving when a batch hits `limit`) |
| Connections per relay per day | 4 | 24 (one per run, closed at the end) |
| Freshness of a new review | up to 6 h | up to ~1 h (+ jitter) |

Tests: `reviewsRelayFetch.test.ts` (since plan: first run / after a failure / after a full sweep; batching; pacing; back-off and failure counter; real `ws` stub relay for CLOSED/NOTICE/close-after-REQ), `reviewsSchedule.test.ts` (fake timers: offset and jitter bounds, tick skipped while running), `reviewsSyncRun.test.ts` (run with stub relays: state, grouping, validation, log line).

**Reviewer profiles on the server (2026-10-06, `backend/src/profilesSync.ts`).** A fallback so the review list can show a name for reviewers the visitor's browser found no profile for. Table **`nostr_profiles`** (`pubkey` PK, `name`, `display_name`, `nip05`, `event_created_at`, `fetched_at`, `found`; unix seconds; additive, `IF NOT EXISTS`). Nothing like it existed before (the backend never stored kind 0 of reviewers; `nip05Verify.ts` only has an in-process cache).
- **Where it runs:** at the end of each hourly reviews run, inside `refreshAllMintReviews()` (same single-flight `reviewSyncRunning`, deadline = run start + `REVIEW_MAX_RUN_MS`). It reuses `connectRelayWs` / `RelayConnection.query` from `reviewsRelayFetch.ts` (one connection per relay, one REQ in flight, 1–2 s between batches, the same back-off: pushback skips the relay, 3 failed batches in a row stop it). The relays are two constants, `wss://profiles.nostr1.com` (primary) and `wss://relay.nos.social` (fallback); **no relay is ever taken from event data**, so no DNS pinning is needed (same rule as the reviews sync).
- **Selection:** up to 200 pubkeys that are review authors (`mint_reviews`) or the announcement (`mints.nostr_announce_pubkey`) / contact (`contact_nostr`, at most 3 entries, same parsing limits as `operatorPubkeys`) keys of tracked mints and have no row, a found row older than 7 days, or a not-found row older than 24 hours (no row first, then the oldest). One REQ `{kinds:[0], authors:[≤50]}` per batch, at most 8 REQs per run over both relays; the fallback is asked only for authors the primary did not have.
- **What is stored:** per author the kind 0 event with the highest `created_at` after `verifyEvent` (an event for an author that was not asked for, another kind or a bad signature is dropped). Content is read only if shorter than 8 KB, and only `name`, `display_name`, `nip05` as strings, each cleaned (NFC; control, zero-width and bidi characters removed; whitespace collapsed; trimmed) and capped (names 48 grapheme clusters; NIP-05 100 characters, **dropped, not cut**, when longer, and dropped when it is not `name@domain` or `domain`). `picture`, `about`, banner, website and every other field are never stored. An author nobody had gets `found=false` (asked again after 24 h); an author no relay answered for gets no row (retried next run). A found profile is kept (only `fetched_at` moves) when the indexers do not have it on a later run, and an older event never replaces a newer stored one.
- **Cleanup:** rows of pubkeys that are no longer a review author or a mint contact/announcement key are deleted when `fetched_at` is older than 30 days.
- **Log:** one line per relay per run (since 2026-10-13, counts only: `[reviews-sync] relay=<host> result=ok ms=<n> delivered=<n> exclusive=<n> new=<n>`; a failed or skipped relay keeps its earlier text `relay <url> failed|skipped: <reason>` plus the same fields), and one line per run with counts only: `[profiles-sync] done: selected=… found=… not_found=… reqs=… relays_failed=… duration=…s`. No names, no keys.
- **API:** `GET /api/mints/nostr-reviews` LEFT JOINs `nostr_profiles` and adds `authorName` (`display_name`, else `name`) and `authorNip05`, only for `found` rows (documented in `docs/API.md`). They never influence the rating, the operator rule or any score.
- **Frontend:** `withServerProfileFallback` (`reviewUtils.ts`) applied in `MintDetail.tsx` after the stored/live merge: the browser's own profile wins whenever it has a name; otherwise `authorName` fills in (and `authorNip05`, unless the browser had one), marked `fromServer`. Text only; the NIP-05 shows as "claimed NIP-05: …" unless `useVerifiedNip05` verifies it (then the existing verified style); initials tile only; the short npub stays next to the name. Server names count as named for "Hide anon". **The browser relay lists and the browser's lookups are unchanged.**
- **Texts:** the About page is NOT updated (owner decision); the gap is recorded in `privacy-and-about.md` ("Known gaps").
- Tests: `profilesSync.test.ts` (selection, cleaning/parsing, newest-wins, batching and the 8-REQ cap, back-off, cleanup), `integration/nostr-reviews.test.ts`, `reviewUtils.test.ts`, `e2e/mint-detail-server-profiles.spec.ts`.

**Two independent review-fetch mechanisms, by design (documented 2026-08-29; reworked 2026-08-30 for load perf):**
- **Primary — `useMintReviews.ts`**: live, client-side, no cache, fetched fresh on every Mint Detail visit via REVIEW_READ_RELAYS + maxWait 2000ms. Still what lets a user see their own review immediately after posting one (`useSubmitReview.ts`). It's now the *background refresh*, not the gate for first paint.
- **Secondary — `GET /api/mints/nostr-reviews`**: as of 2026-08-30 this is a **DB read from `mint_reviews`** (was a live per-request relay query, ~3s — the single biggest Mint Detail load cost). The rows come from the hourly `refreshAllMintReviews()` sync. `MintDetail.tsx`'s `mergedReviews` still only adds reviews the primary fetch didn't find — never shown twice.
- **Community-rating stat tile** reads `knownMint.reviewCount` / `reviewAvgRating` (the `mints` rollup, in `/api/mints/known`) while the live fetch is still running — `tileReviewCount` / `tileAvgRating` in `MintDetail.tsx`. This replaced a ~4s window where the empty live array made the tile flash a wrong "No reviews yet". `null` on both the rollup and the live side renders a "…" skeleton (same idea as the existing "Loading live mint data" placeholder).
- Do not remove either mechanism without re-confirming with the maintainer — see the review-fetch investigation report for the full reasoning.

**Operator reviews are labelled and not counted (2026-10-05; rule tightened the same day; wording corrected 2026-10-21, Task Y L).** A review
from a key that is both listed as the mint's Nostr contact and the author of its NIP-87 announcement is shown with a text badge "Operator" but is NOT in the Community
Rating or the review count. **Public wording (all places, 2026-10-21):** "Reviews from a key that is both listed as the mint's Nostr contact and the author of the mint's NIP-87 announcement are not counted." — never "reviews written by the operator": the rule proves a key match, not who wrote the review, and for a mint without a known announcement (most of them: `nostrAnnouncePubkey` null) NO review is excluded, so a review from a key the mint lists as its own contact IS counted (one of three reviews of LNpay). Sites: `OPERATOR_REVIEW_NOTE` and `operatorExcludedText()` (`tooltipTexts.ts`), Methodology, About, README, `docs/API.md`, `docs/openapi/wallets-v1.yaml`, `WALLET_MINT_FIELDS` `reviews.operatorCount`. **A key is the operator ONLY when BOTH sources agree:** it is (a) listed in the
mint's NUT-06 `contact` entries with method `nostr` as an npub, nprofile or 64-char hex (optional `nostr:`
prefix; at most 3 entries, 300 chars each) AND (b) the author of the NIP-87 announcement (kind:38172) for the
mint's URL (`mints.nostr_announce_pubkey`). `operatorPubkeys(source)` (`backend/src/shared/operatorPubkeys.ts`,
identical frontend copy `src/utils/operatorPubkeys.ts`, pinned by `sharedModules.test.ts`) returns that
intersection (lowercase hex); empty when either source is missing or they disagree — then no review is
labelled or excluded. **Threat it prevents:** the `contact` list is written by the mint and the
announcement can be published by any Nostr user, so either source alone could be abused — a hostile mint
listing a critic's key as its contact would get that review badged "Operator" and left out of the rating.
Now a forger would also need an announcement for that mint signed by the critic's key.
**Only ONE announcement's author is stored** (`nostr_announce_pubkey` is a single column), so a key that signed
another announcement does not count. Which one (`ANNOUNCEMENT_UPSERT_SQL` in `discovery.ts`, since audit run-5,
2026-12-10): an announcement whose `d` equals the mint's own NUT-06 pubkey (`mints.pubkey`, case-insensitive) is
never replaced by one whose `d` does not, however new, and replaces a non-matching one even when older; otherwise
the newer one wins (and always for a mint without a stored pubkey). Before, any key's newer announcement replaced
the operator's and their self-reviews started to count; a stranger's announcement still cannot hide a review,
it can at most leave a mint with no operator. Keeping the set of all authors would need a new
column/array, a discovery change and an additive `/api/mints/known` field — not done. A mint whose
announcement is not known to the backend (`nostrAnnouncePubkey` null) has no operator under this rule.
**NIP-05 contacts (`name@domain`) are NOT resolved**: the backend's `verifyNip05` cache is in-process, keyed
by an already-known pubkey and never persisted, so there is no stored resolution to use, and resolving one
would be a new outbound request. Mitigations still in place: at most 3 contact keys are read, nothing is
deleted, the tile and the badge say why a review is excluded.
- **Neutral label "Key listed as this mint's contact" (2026-10-21, Task Y L):** a review whose author key equals a Nostr contact key the SAME mint lists (same normalisation as the rule: hex, npub, nprofile, optional `nostr:` prefix, at most 3 entries; `contactPubkeys()` in both copies of `operatorPubkeys.ts`, `operatorPubkeys()` is now `contactPubkeys` ∩ announcement author, behaviour unchanged) and that is NOT excluded as an operator review. The exclusion rule is untouched (it protects against a hostile mint listing a critic's key): the labelled review is COUNTED in the rating, the count, the averages and every filter. Data path: `GET /api/mints/nostr-reviews` adds one boolean `listedAsContact` per item (`contactKeysOf()` in `reviewsSync.ts` from `mints.contact_nostr`, read by two uncorrelated sub-selects in the same query together with `nostr_announce_pubkey`; works for an offline mint, the stored list is used; it is `false` for an operator-excluded review so that review keeps only its "Operator" treatment). No contact value leaves the server, the wallet API does not carry the flag. Frontend: `contactListedKeys()` / `showContactLabel()` / `CONTACT_LISTED_LABEL` in `reviewUtils.ts`; `<span class="review-contact-label">` (12 px, `--text3`, wraps with `overflow-wrap: anywhere`) as the last line of `.review-author`, under the short key. A labelled row is one line (two at 320 px) taller than an unlabelled one; review rows have no reserved height, so nothing was re-recorded. Tests: backend `nostr-reviews.test.ts` (contact only flagged and counted, contact + announcement unflagged and excluded, no match, hostile critic only labelled, normalisation, no contact value in the body), `reviewsSync.test.ts`, `operatorPubkeys.test.ts` (both copies, `sharedModules.test.ts`); frontend `contactListedLabel.test.ts`; `e2e/mint-detail-contact-label.spec.ts` (1440 / 390 / 320, counts and chips unchanged, wording of Methodology / About / for-wallets). Mutations: exclude on contact alone fails the rule tests; dropping the label fails the e2e.
- **Backend:** the probe stores the raw `nostr` contact strings in `mints.contact_nostr` (JSONB, rewritten on
  every successful probe, never returned by an endpoint; only the `listedAsContact` boolean above is derived from it). `reviewsSync.ts` `aggregateReviews()` is the single
  counting rule (empty events and operator reviews excluded) used by `persistMintReviews` and
  `recomputeReviewCountRollups` (now computed in JS from the stored rows; the operator set is taken from
  the mints rows at aggregation time). It writes `review_count`, `review_avg_rating` and the new
  `review_operator_count`; stored `mint_reviews` rows are not changed or deleted for a missing event (relays lose
  events). One exception since 2026-12-10: `pruneMisattributedReviews` removes a row (url, event_id) when that
  event was SEEN in the same run, resolves to other mints only, and the mint was covered (audit run-5, finding 2). Everything derived
  (`reviewWeightedRating`, `reviewSurge` baseline) follows automatically. `/api/mints/known` returns the
  additive `operatorReviewCount`. A contact/announcement change shows in the rollups at the next review
  sync (hourly) or the boot-time recompute.
- **Mint Detail:** every review by an operator key carries `.review-operator-badge` ("Operator"; since 2026-10-14 a plain badge, explained by the visible
  `.reviews-disclaimer` line `OPERATOR_REVIEW_NOTE` above the filters, shown only while the list holds an operator review). The Community rating tile
  (`tileReviewCount` / `tileAvgRating`) is computed from the merged list minus operator keys, using the LIVE
  probe's contact list + `knownMint.nostrAnnouncePubkey`; while the live contact list or the known-mints
  row is unavailable (loading or offline mint) the tile keeps the backend rollup, which applies the same rule. When
  at least one operator review is excluded, an ⓘ (`.operator-excluded-info`) says "Excludes N review(s)
  from a key that is both listed as the mint's Nostr contact and the author of its NIP-87 announcement." The list and its filter chips still count/show ALL reviews (the chip
  group's tooltip says so when it differs from the tile). Cards, Compare and the Rating sort read the
  backend rollup and are therefore operator-free.
- About page sentence and `privacy-and-about.md` updated accordingly.

**Rating sort uses a weighted/Bayesian rating, not the raw average (2026-09-03).**
`/api/mints/known` also returns `reviewWeightedRating` per mint — the IMDB formula
`WR = (v/(v+m))·R + (m/(v+m))·C` (`backend/src/weightedRating.ts`): `R` = `reviewAvgRating`,
`v` = `reviewCount`, `m = 8` (≈ p75 / mean of review counts among the 51 rated mints — median 3,
mean 8.73, max 102; a mint must reach the top quartile of review volume before its own average
outweighs the crowd), `C` = mean `reviewAvgRating` over all mints with ≥1 review and a non-null
average. `C` is computed in the `/api/mints/known` handler (which already loads every mint in one
query) — NOT in `reviewsSync`'s per-mint rollup, which would need a full-table scan per mint to
get `C`. **Display is unchanged** — the Community Rating badge still shows `reviewAvgRating` /
`reviewCount`. Tests: `backend/src/__tests__/weightedRating.test.ts`
+ a case in `integration/mints-known.test.ts` (1×5.0 review ranks below 99×4.7).

**Rating sort changed to a confidence-adjusted average (2026-10-09, owner decision).** The IMDB value
above is still computed and returned, but the frontend no longer sorts by it: with `C` ≈ 4.58 (reviews are
overwhelmingly positive) and `m = 8`, a mint with 83 reviews at 4.8 sat on rank 8 behind mints with 3–6
five-star reviews. The Rating sort now orders by `bayesianRating(avg, n, { prior = 3.5, weight = 5 }) =
(n·avg + weight·prior) / (n + weight)` (`src/utils/bayesianRating.ts`, pure, runs on the already loaded
list): 1×5.0 → 3.75, 83×4.8 → 4.73, 30×4.0 → 3.93. Inputs are exactly what the card shows: `reviewAvgRating`
(average over RATED reviews, operator reviews excluded) and `reviewRatedCount` — a new additive field of
`/api/mints/known` (`mints.review_rated_count`, written by the same `aggregateReviews()` rule in
`persistMintReviews` and `recomputeReviewCountRollups`; the startup recount (~12 s after boot) backfills it,
so it is filled right after a deploy; until then the sort falls back to `reviewCount`, which also counts
comment-only reviews; `/api/mints/known` itself keeps `null`). The wallet API (`reviews.ratedCount`) never shows that gap as 0: while the column is NULL the `/api/mints/known` snapshot query also carries the mint's stored reviews (`stored_reviews`, only for NULL mints) and `computeKnownMints` recomputes the whole aggregate with `aggregateReviews()` into `Snapshot.reviewFallback` (not serialised), which `toWalletMint` uses instead of the NULL column. Both writers of `review_count` set `review_rated_count` in the same statement. Mints without a rated review sort after every rated mint (key −1); ties keep the list
order (stable sort — the rating branch never had a tie-breaker). Used by: Dashboard card sort and list sort
(`Dashboard.tsx` ×2) and the rating tie-break of the Reliability Score sort (`listRating` in
`reliabilitySort.ts`). The Watchlist has no rating sort (alphabetical); Compare, Stats and the Best Mint
wizard do not rank by rating. Display is unchanged (stars, average, the count in brackets, chips, Community
rating tile). The sort buttons have no tooltip, so "Mints with few reviews rank lower (confidence-adjusted
average)." lives here and in docs/API.md only. Tests: `src/__tests__/bayesianRating.test.ts`, the "Rating"
case in `e2e/dashboard.spec.ts`, `reviewsSync.test.ts` / `mints-known.test.ts` for the new field.

Key implementation details:
- Rating parsed from `content` via regex `/\[(\d)\/5\]/` — the `rating` tag does not exist in practice
- **REQ `limit` is 500** (`useMintReviews.ts` + backend `/api/mints/nostr-reviews`), raised from 50 on 2026-08-30 — with limit 50 the dominant relays all returned the same newest 50 events, so the pool union barely exceeded 50 and undercounted mints like `mint.minibits.cash/Bitcoin` (~85 real reviews, cashumints.space shows 82) by ~40%.
- Rating-less / comment-less kind:38000 events are **kept and counted** as reviews (a bare event pointing at a mint is still an endorsement — matches how cashumints.space counts). `sortReviewsByNewest()` in `reviewUtils.ts` no longer filters them (was `filterAndSortReviews`). The **average-★ calculation excludes them** (`MintDetail.tsx` `ratedReviews = mergedReviews.filter(r => r.rating !== null)`) so they never dilute the score; the UI list renders them with no stars.
- The header count ("X reviews · via NIP-87") reflects `mergedReviews.length` — the exact array rendered in the list — not the primary browser fetch alone.
- Author Nostr profiles (name + avatar) are fetched inline inside `useMintReviews.ts` via **PROFILE_RELAYS** — a separate `useNostrProfiles` hook was removed due to a React state sync bug
- Author Nostr profiles (name + avatar) are fetched inline inside `useMintReviews.ts` via **PROFILE_RELAYS** — a separate `useNostrProfiles` hook was removed due to a React state sync bug
- Security: `profile.picture` is rendered only if it starts with `https://`

**Hide anon chip alignment (2026-09-30):** at ≤430px `.reviews-filter-row` is `flex-start` so a wrapped "Hide anon" lines up with All; desktop still `space-between`. Behaviour and counts unchanged.

**Reviews tab filter chips + Hide anon (2026-09-04, `MintDetail.tsx`):** the Reviews tab has
an All/5★/Critical filter chip group (`reviews-filter-chip`, one active at a time,
`reviewFilterState` keyed by mint `url`) plus an independent "Hide anon" toggle chip
(`reviewHideAnonState`) applied on top. Critical = `rating !== null && rating <= 2`
(explicitly excludes rating-less endorsement events, not just "≤2 or null"). **Chip counts
follow the Hide anon toggle, not the full review corpus** — `reviewCountBase` is
`mergedReviews` filtered to named authors when Hide anon is on, else the full list; every
chip count (`All`, `5★`, `Critical`) derives from `reviewCountBase` so the numbers on the
chips always match what's actually visible. The "Hide anon" chip's own count is always the
full anonymous-review count (`reviewFilterAnonCount`), independent of its own on/off state.
**Empty reviews are omitted (2026-09-30 collapsed line → replaced by omission, commits `df06678`/`c99cc56`; `isEmptyReview`/`visibleReviews` in `reviewUtils.ts`):** a kind:38000 event with `rating === null` AND an empty/whitespace-only comment is not a review. `processReviewEvents` and the Mint Detail list (`visibleReviews(mergeStoredAndLiveReviews(...))` in `MintDetail.tsx`) drop it, so it is in no card, no chip count (`All · N` etc.) and no pagination, and there is no "N reviews without a rating or comment · Show|Hide" line any more (the `.reviews-empty-line` button and its CSS are gone; `splitEmptyReviews` is still exported and unit-tested but unused by the UI). The backend does the same: `review_count` excludes empty events and the average is over rated reviews only (`reviewsSync.ts`). Rated-only and text-only reviews stay visible. Tests: `e2e/mint-detail-empty-reviews.spec.ts` (asserts no `.reviews-empty-line`, 3 cards + `All · 3` for a mixed set), `reviewUtils.test.ts`.
**Current text (X1, 2026-12-22):** `REVIEWS_HINT_TEXT` "Anyone can post a review. Treat ratings as a hint, not proof." in the
summary panel, with `REVIEWS_NIP87_TEXT` in the ⓘ after it; a rating without a comment has no filler line. History of the line:

A `.reviews-disclaimer` line sits above the chip row, unconditionally. As of 2026-09-08
(sybil Community Rating mitigation, step 1) it reads: "Reviews are self-published Nostr
events (NIP-87). Anyone can create a new key, so a rating can be artificially inflated —
treat it as a directional signal, not proof. Counts may also differ from other sites."
(The `InfoTooltip` (i) that briefly also carried this caveat on the Community Rating tile
`.community-rating-info` and the mint card ★ badge `.card-rating-info` was **removed
2026-09-08** — the Reviews-tab disclaimer is now the only place it lives; the `.review-surge-flag`
⚠ on those two surfaces is unchanged.) Separately, a Community Rating average
backed by fewer than `MIN_MEANINGFUL_REVIEWS` (3, in `mintFormatting.ts`) is de-emphasised
(`opacity: 0.6` on the badge/value, "· too few to be reliable" on the tile sub-line) — this
is display-only; the Rating *sort* handles thin samples via `bayesianRating` (`src/utils/bayesianRating.ts`, see above). e2e: `e2e/community-rating-caveat.spec.ts`.

**Recent review surge flag (2026-09-08, sybil Community Rating mitigation step 2 — "option D"):**
`/api/mints/known` carries a `reviewSurge: boolean` per mint. It is **forgery-resistant** — it
is NOT derived from the Nostr events (an attacker controls `created_at`, author keys, etc.),
only from what MintRadar's own backend observed: the stored `review_count` now vs. a rolling
~1-week-ago snapshot (`review_count_7d_ago` / `_at`, advanced daily — see Cron jobs). Logic in
`backend/src/reviewSurge.ts` (`hasRecentReviewSurge`, unit-tested): flag when the count gained
≥ `SURGE_ABSOLUTE_GAIN` (10) OR at least doubled from a base of ≥ `SURGE_RATIO_MIN_BASELINE`
(5); false-safe on null / >14-day-stale snapshot. Tuned so ordinary organic growth (a few
reviews a week) never trips it, only a sharp jump (e.g. 3→28 between sync cycles). Approach
(b) from the analysis — one sliding snapshot column, not a history table — mirroring the
`reliability_score_7d_ago` rollup; rationale in `reviewSurgeRollup.ts`. **Informational only —
never feeds Reliability Score or `reviewWeightedRating`.** Frontend: `InfoTooltip` gained a
`tone="warn"` variant (quiet amber ⚠ instead of ⓘ); rendered next to the Community Rating on
the Mint Detail tile (`.review-surge-flag`) and mint card ★ badge (`.card-review-surge-flag`)
with the text "This mint's review count grew unusually fast recently — worth a closer look
before trusting the rating." 7-day warm-up after deploy (baselines seed to current count on
the first rollup, can't flag until they've aged). e2e in the same spec above.


## Stale nsec session after reload (2026-10-01)
The Zustand-persisted auth state (`profile`, `method`, `nip65Relays` in sessionStorage) survives a page reload, but the nsec key (module-scoped `activeNsecPrivkey`) never does. `clearStaleNsecSession()` (`auth.store.ts`, called once from `main.tsx` right after `restoreBunkerSession()` and **before the first render** — sessionStorage hydration is synchronous, so it cannot race a fresh login, which installs the key before setting the state) resets a persisted `method === 'nsec'` session with no key held via the normal `logout()` (no server/relay call; Dexie watchlist untouched, `resetInMemory()` NOT called) and sets the in-memory-only `sessionNotice` ("Your key was cleared when the page reloaded. Log in again to sign."). `AppShell` renders it above `<main>` reusing the Dashboard `.queued-banner queued-banner-info` styles (+ `.session-notice` top margin), `role="status"`, dismissible; it is not in `partialize`, so it is shown once and never after the next reload.
- **nip07 is deliberately not checked** (`window.nostr` can be injected after load). **remote-signer is left alone**: `restoreBunkerSession()` reinstalls the shim from the persisted `bunkerURI`/`bunkerClientSecretKey`/`bunkerPubkey` on load and calls `logout()` and the watchlist's `resetInMemory()` itself if `connect()` fails.
- **E2E:** a session seeded via `loginAs(page, name, 'nsec')` is now (correctly) cleared at startup. Specs needing a logged-in nsec user call `page.goto()` first and then `loginAsNsecLive(page, name)` (`e2e/fixtures/mocks.ts`, installs a real throwaway key through the app's own client module). Tests: `e2e/stale-nsec-session.spec.ts`, `src/__tests__/clearStaleNsecSession.test.ts`.

## Stored reviews unavailable (2026-10-20)
`GET /api/mints/nostr-reviews` failing (non-2xx or thrown) is an error state of the query in `MintDetail.tsx` and of `prefetchMintDetail`, never a cached `[]`. The Community rating tile then uses the `review_count`/rating rollup of `/api/mints/known`, and the Reviews tab says "Reviews are not available right now." instead of "No Nostr reviews found for this mint yet." Spec: `e2e/mint-detail-reviews-unavailable.spec.ts` (HTTP 500 and network error; mutation: `return []` on `!res.ok` fails it).

## Login methods (moved from CLAUDE.md, C3-6)

> **Enter submits (2026-11-10):** Enter in the nsec field and in the `bunker://` field does what the Connect button does, under the same conditions (not while loading, not with an empty field). Before, Enter did nothing.

Login modal (`src/components/layout/AppShell.tsx`) supports three methods selectable via radio cards:
- **Order (2026-11-14):** `loginMethodOrder(isMobileDevice())`: on a phone or tablet **Remote signer** is the first row and **Nostr extension** the second (NIP-07 extensions do not run in most mobile browsers); on a desktop Nostr extension stays first. **Nostr key (nsec)** is always the third row, not hidden.
- **"New to Nostr? Get started"** (`.nostr-new-to-nostr-toggle`, `aria-expanded`, under the three rows): opens a short plain text (`data-testid="new-to-nostr"`) with links to Primal, Amber and Alby (`NEW_TO_NOSTR_APPS`, `target="_blank" rel="noopener noreferrer"`) and "Then come back here and sign in with Remote signer or Nostr extension." MintRadar never generates a key (owner decision: a key made here would be lost with the browser data and MintRadar would be holding a private key). Closing the dialog collapses it. Spec: `e2e/login-new-to-nostr.spec.ts`.
- **NIP-07** — calls `window.nostr.getPublicKey()`; all signing stays in the extension
- **nsec** — decoded in `src/core/nostr/client.ts:loginWithNsec`, then held in a module-scoped variable (`activeNsecPrivkey`) for the session via `installNsecShim()` so the app can sign on the user's behalf (notifications, watchlist sync, reviews) — mirrors `installBunkerShim()`'s pattern. **Never written to any storage API** (sessionStorage/localStorage/IndexedDB) — in-memory only, so it does not survive a page reload. Zeroed via `.fill(0)` and cleared on logout by `removeNsecShim()` (called from `useAuthStore.logout()`, alongside `removeBunkerShim()`). The login modal explicitly discloses this to the user (nsec security notice box + footer line in `AppShell.tsx`).
- **Amber / NIP-46 bunker** — fully implemented via `nostr-tools/nip46` `BunkerSigner`; accepts `bunker://` URI or NIP-05 identifier; QR pairing flow for mobile Amber; session persisted in `sessionStorage` (`bunkerURI`, `bunkerClientSecretKey`, `bunkerPubkey`); client keypair is ephemeral (NOT the user's identity key); written to `sessionStorage` only after a completed login
  - **`bunker://` paste** (`loginWithBunker`): 30 s for `connect()` and 30 s for `get_public_key()`, one attempt each. A new client key is generated for every paste, so the signer sees a new client. Amber answers a `connect` whose secret it does not know with the bare text `invalid secret` (`no secret` for a blank one). A connection Amber created by pairing a `nostrconnect://` link is stored WITHOUT a bunker secret (Amber's `NostrConnectUtils` keeps the URI secret only as the ack value), so the `bunker://` link Amber shows for it carries none and a new client is rejected until the bunker is reset in Amber. `explainRejectedBunkerSecret()` turns exactly these two signer texts into an actionable message (reset the bunker in Amber, or use the QR code); it only says whether the link has a secret, never the value. Every other signer error is shown unchanged. (Read from Amber v6.6.9 source on 2026-11-08; not tested against a device.)
  - **QR pairing** (`initBunkerQR`): the whole pairing — waiting for the signer's connect answer plus `get_public_key` — has ONE deadline of **120 s** (`QR_PAIRING_TIMEOUT_MS`), which ends with "Pairing timed out …" (or, if the pairing relays were all lost at that moment, the `PairingConnectionLost` message). The connect answer is awaited on the 6 `NIP46_RELAYS` with `{kinds:[24133], #p:[client key], limit:0}` (no `since`); NIP-46 events are kind 24133 (ephemeral), so an answer published while the page has no open subscription is not replayed. `ResilientNip46Pool` (`resilientPool.ts`) re-opens a subscription whose relays all dropped on `visibilitychange`/`online`/`pageshow` or after 5–30 s.
  - **"Open in signer app"** (`AppShell.tsx`, class `.nostr-open-signer`): on a phone or tablet only (`isMobileDevice()`, `src/utils/isMobileDevice.ts`: `userAgentData.mobile`, else a user-agent test) the QR view also shows a plain same-tab link whose `href` is the pairing `nostrconnect://` URI (the same URI as the QR and the copy button), so a phone that cannot scan its own screen can hand the pairing to Amber (or another signer app) in one tap. It is not shown on desktop, adds no request and stores nothing; whether the browser hands the link to the signer app is up to the browser and the OS (not verified on a device). Specs: `e2e/login.spec.ts` (desktop: absent; phone emulation: present, same URI as copy, no `target`).
  - **`get_public_key` attempts** (`requestPubkeyWithRetry`, QR flow only): a request is sent at once and again every 8 s (`GPK_RETRY_MS`), until the first answer, a terminal error, or the 120 s deadline / a cancel (so at most 15 requests). The first answer wins and the identity is only ever that answer, never the signer's transport key. A **transient** error of one attempt is ignored and the next tick sends a new request: `nostr-tools/nip46: failed to send … to any relay` (no relay took the request, typical right after returning from the background), `… timeout after 30000ms …` (the library gives up on one request after 30 s; later ones are independent) and `… subscription to the remote signer was closed` (the signer object stays open and re-creates the subscription for the next request). Every other error is **terminal** and ends the login at once with its own message (`isTransientSignerError()` in `client.ts`): the signer's own error text incl. a user rejection, `this signer is not open anymore …`, `… signer was closed`, an `auth_url` without a handler, a response without result or error, and a cancel (AbortError). Only `get_public_key` is re-sent; `sign_event` and every other request are never retried automatically. Tests: `nip46Reconnect.test.ts` (real nostr-tools over fake websockets), `initBunkerQR.test.ts`.

### UI/UX audit fixes, identity and reviews (2026-11-15)

- **One short npub form:** `shortNpub()` and `avatarInitial()` live in `src/utils/npub.ts` (`npub1` + 7 characters, "…", the
  last 6). Used by the account chip (also as the name fallback when the profile has no name, where it showed 8 hex characters of
  the pubkey), its copy row, review cards (`reviewFormat.ts` re-exports it) and the review form's "Signing with" row. Before,
  reviews used `npub1dx2xv...uc2f`.
- **Avatar letter:** review cards and the "Signing with" row use `avatarInitial()`: no name or an npub gives a lucide `User` icon
  instead of the "N" every anonymous reviewer got. Named reviewers keep their first grapheme.
- **Review form:** the comment textarea has a visible label "Your review (optional)" (`label[for=rv-comment]`) and the character
  count as its `aria-describedby`. A star previews on hover or on keyboard focus (`:focus-visible`) only, not on focus from a
  click, tap or script.
- Tests: `e2e/ux-audit-1115-identity.spec.ts`, `src/__tests__/npub.test.ts`. No event is published in these tests.

## Login dialog (owner-approved 2026-12-22)
- Order: the main choice is the browser extension when one is found, otherwise the signer app ("Show the code"); then the other of the two ("Get Alby" when no extension is found), then **"Paste a Nostr (nsec) key"** (owner's wording). The key is still held in memory only; the key view warns that anyone with the key controls the account and links back to the signer.
- Opened from a star the title is "Log in to watch <mint>" and the mint is added right after the login (`utils/openLogin.ts`).
- The account menu names a NIP-46 session "Signer app".

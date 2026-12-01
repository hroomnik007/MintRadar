# Monthly reports (2026-11-29)

One frozen page per closed UTC month at `/reports/YYYY-MM`, an archive at `/reports`, an entry on Stats, and a Nostr long-form article. Owner decisions of 2026-11-29 (P1-P4, M1-M5, D1-D2, N1-N4, S1); approved mockups: `~/Claude/refs/mintradar-reports-mockup-1129` (artifact "MintRadar mesačné reporty").

## Rule: Stats is now, a report is a closed month
Stats stays live and unchanged except for the entry and the month lines in the score chart. A report never changes after it is stored (R2). The running month has no report page (P3); the pager points to Stats.

## Data and where it comes from
| Report part | Source | Retention of the source |
|---|---|---|
| Uptime, daily bars, outages, scores | `mint_history` (5-min probes, with `reliability_score`) | 90 days, pruned 03:00 |
| Version at month end, upgrades | `mint_version_history` | not pruned |
| NUT support at month end | today's `mint_change_state.info->>'nuts'` with every later `nuts_changed` row undone (newest first); a merged "multiple changes" row makes the set unknown | `mint_changes` 365 days |
| New mints | `mints.discovered_at` | not pruned |
| Reviews | `mint_reviews.created_at`, counting rule of `reviewsSync.ts` (`aggregateReviews`: no empty events, no operator reviews) | newest review per author and mint |
| Failed payments | `audit_cz_daily`: cashu.info's own 7-day snapshots incl. its blame, the rows on the next month's 1st and 7/14/21 days before (the long audit window, M3); sent = `source_total`, received = `dest_total` | not pruned; stored since 2026-11-14, sent/received since 2026-11-22 |

Consequences: October 2026 has no payment table; November covers 3 weeks (10 to 30 Nov) without sent/received (the page then hides the Sent / received column); December is the first full month. September 2026 is not in the archive (D2): its history aged out.

## Definitions (backend/src/monthlyReport.ts, pure, unit-tested in `monthlyReport.test.ts`)
- Test mints (`testMints.ts`) are left out of everything (November 2026 had counted the test mint "Mint A (identified)" as joined until its URL was added on 2026-12-01 and the month was re-frozen). **Tracked** = at least one probe in the month, **live** = at least one successful probe. Averages are over live mints only; mints silent all month are one folded line.
- Month score of a mint = mean of its daily mean scores (M1). Movers: month score against the previous report's, at least ±10 points, top 3 each way.
- **Went quiet**: live, and at its last probe of the month offline for at least 7 days (M2). Shorter trailing outages: "offline at month end". Also (2026-12-01) a mint live in the previous month and silent all of this one, unless the previous report already listed it as quiet; `offlineSince` = the previous report's "offline at month end" date, else the month's start (aleafnd.org and mint.wolfcoil.com were offline at October's end and silent in November, and had been in no list). **Joined**: first seen in the month and live. **Came back**: silent all of the previous month, live now (needs a previous report).
- Outages: runs of at least 2 failed probes (gaps and islands in SQL), longest per live mint, top 5; a run that holds the month's last probe is ongoing.
- Software: per family (Nutshell, cdk-mintd) the newest stable line that at least 2 live mints run at month end (`newestStableByFamily`), share on it (out of live mints whose version is known), and the previous month's share on the same line. When the previous report's newest line of the family was another one (a new release line came out), the line carries `prevNewest` (that line and its share) and the page, the archive, the Stats card and the article compare with it and show no +/- (`softwareLineDelta()`): "+13 on 0.22" only said that 0.22 did not exist in October.
- NUT changes (2026-12-01): among the same mints, those live with a known NUT list in both months (`nuts.compared`); delta = mints that gained the NUT minus mints that lost it. The count stays out of `nuts.known`. Before, a plain difference of counts made one mint leaving read as "−1" on 11 NUTs. Reports frozen earlier lack `compared` and keep the old text.
- Payments: live mints with at least 10 payments and a failure on the mint, sorted by failures on the mint (M4), top 10. The headline ratio is sum(blamed) / sum(total) over all tracked mints; a payment between two tracked mints counts once for each.
- **Baseline**: no frozen previous month. No comparisons, no movers, no "came back", NUT section shows counts instead of changes.
- NUT counts are shown as "48 of 48": the denominator `nuts.known` = live mints whose NUT list at month end is known (reports frozen before 2026-11-30 lack it; `publicReport` fills it from `perMint`).
- **Rebuilt**: frozen more than a day after the month closed ("Built from history" in the archive, its own line on the page).
- **Facts** (the delta rule, N1): joined with 7+ days online, went quiet, came back, movers, upgrades (only when 2 or more), NUTs changed by 2+ mints, average uptime moved 0.5+ points, payment rows with 50 %+ failed on the mint.

## Storage and jobs (backend/src/monthlyReportStore.ts)
- Table `monthly_reports (month PK 'YYYY-MM', frozen_at, report JSONB, nostr_event_id, nostr_published_at)`, created in `db.ts`, never pruned. Mint facts only (aggregates, versions, NUT lists, review counts); no pubkeys, no review text, nothing about visitors.
- `ensureMonthlyReports()` at 02:05 UTC daily and 90 s after start: freezes every missing closed month from `FIRST_REPORT_MONTH` ('2026-10') whose start is within 90 days, oldest first. 02:05 is after the cashu.info detail runs that store the 1st's snapshots and before the 03:00 prune.
- A correction: `node dist/scripts/monthlyReport.js freeze --month=YYYY-MM --force` in the backend container (rebuilds and replaces). Back up the row first (`SELECT row_to_json(m) FROM monthly_reports m WHERE month = ...`).
- **Known limit of a re-freeze: reviews.** `mint_reviews` keeps only the newest review per author and mint, so a review replaced after the month closed is gone from the month (2026-12-01: the "NutCheck" bot republished 17 reviews at 07:44 and the re-frozen November dropped from 61 to 43 new reviews). After a re-freeze, compare `report->'reviews'` with the backup and put the close-time values back with `jsonb_set` when only the replacement explains the difference (November 2026: 60 new / 365 total = the close-time 61 / 366 minus the one review on the test mint, `byMint` unchanged). Then wait up to 10 minutes: the API's read cache is per process and the CLI's freeze does not reach it.
- Read cache: 10 minutes, invalidated by a freeze. `/api/stats` reads only the cached copy (`peekLatestReport`, no query).

## API (internal, no stability guarantee; docs/API.md)
- `GET /api/reports` -> `{ reports: [{ month, frozenAt, rebuilt, baseline, summary, facts, joined, wentQuiet, topSoftware, daily, naddr }] }`, newest first.
- `GET /api/reports/YYYY-MM` -> `{ report, naddr, newerMonth, olderMonth }`; 400 for a bad month, 404 without a report. The per-mint table (`perMint`) is internal and not sent.
- Both: `Cache-Control: public, max-age=300`, read rate-limit budget (`rateLimits.ts`).
- `/api/stats` carries `latestReport: { month, frozenAt, joined, wentQuiet, topSoftware } | null` so the Stats entry arrives with the panels (no layout shift).

## Pages
- `src/pages/MonthlyReport.tsx`, `src/pages/Reports.tsx`, `src/pages/Reports.css`, charts in `src/components/reports/ReportCharts.tsx` (plain SVG, no recharts). Names: the frozen name, duplicates get the host (backend) and the website's `displayName` rule; icons from the known list (`MintFavicon`).
- No method paragraph and no operator-review note on the report page (owner 2026-11-30); the Methodology page stays linked from Stats.
- Texts (2026-12-01, external review): the day chart's description names the axis floor ("The axis starts at 90%, not at 0", `dailyAxisFloor()`); a note under the four figures says averages count only mints that answered in the month (and names a baseline + rebuilt previous month, from `prev.baseline` / `prev.rebuilt`); movers read "Month average 82 to 57" (the went-quiet value is the end-of-month score); impersonal wording ("whose NUT list is known", "uptime is measured by MintRadar").
- Payments on phones (up to 640 px): each row is stacked (rank, mint, "24 of 28"; the share bar; "Uptime 99.96%" in small type), the column heads stay for screen readers only. The Sent / received column is left out while no row has the counts.
- Server head: `spaHtml.ts` answers `/reports` (ROUTE_META_BY_PATH) and `/reports/YYYY-MM` (200 only for a stored month, `monthlyReportMeta`), sitemap lists `/reports` and every month (`lastmod` = frozen date).
- Stats entry (`src/components/stats/MonthlyReportEntry.tsx`, P4): for 14 days after the month closed (`REPORT_ENTRY_FRESH_DAYS`) a card on desktop (month, joined, went quiet, newest software line with its change, "All reports", "Read the report") and on phones up to 640 px one split row without facts: "November 2026 report  Read" (the report) and, behind a divider, "All reports" (`/reports`; owner 2026-12-01, mockup variant B, two sibling links); after that only the link "Monthly report: November 2026" under the heading. The rebuilt October 2026 was already past its 14 days on arrival, so it starts as the link.
- Score chart (P2): a dotted line on the first day of every month with a report and an underlined "Oct report" label at the foot (methodology labels stay at the top). Class `stats-trend-month`, not `stats-trend-marker` (that one is the methodology spec's).
- e2e: `e2e/monthly-report.spec.ts`.

## Nostr article (backend/src/monthlyReportArticle.ts, monthlyReportNostr.ts)
- kind 30023 from the service account (`NOTIFICATION_SERVICE_NSEC`, the same identity as the Learn articles, N3), `d` = `mintradar-report-YYYY-MM` (a republish replaces it), tags `title` ("State of Cashu mints: November 2026", `reportArticleTitle()`; the page's `<title>` is the same plus " | MintRadar", owner 2026-12-01), `summary` (the report sentence), `published_at`, `r` (the page), `t` cashu / ecash. The payments line reads "Of the 1,403 payments that tracked mints took part in, 193 (13.8%) failed because of the mint."; the NUT line says which mints it compares; the last paragraph is `REPORT_ARTICLE_SCORE_NOTE` (health signal, not solvency, link to /methodology). No `p` tags (N2). Mint names are Markdown-escaped (`escapeMarkdown`). The page's "Read on Nostr" naddr carries the hints nos.lol and offchain.pub (`REPORT_NADDR_RELAYS`; relay.primal.net until 2026-12-01, when it timed out on every write and never stored the November article), not relay.damus.io: damus refuses this server, and njump caches a miss for 20 min (5 h in the browser).
- Rule (N1): a frozen previous month and at least 3 facts (`MIN_FACTS_FOR_ARTICLE`). A baseline month only by hand with `--baseline` (October 2026, the owner's exception).
- Automatic (N4): 09:00 UTC on the 1st, the last closed month, once (`nostr_event_id` is stored). `MONTHLY_REPORT_NOSTR=off` in the backend env stops it. Skipped in allowlist mode.
- By hand: `node dist/scripts/monthlyReport.js article --month=YYYY-MM` prints the article and the rule's verdict (dry run); add `--publish` (and `--baseline` / `--republish` / `--relays=`) to send.
- Not yet: the month's OG image (S1, together with backlog item #4); the article has no `image` tag until then.
- Where the articles are (checked 2026-12-01): the November article was on nos.lol, offchain.pub, nostr.bitcoiner.social and nostr.cypherpunk.today, not on relay.primal.net (the naddr's second hint) or relay.snort.social; October's was on all of these. The service account had no kind 10002 until 2026-12-01 (`publishServiceRelayList()` in `nostrService.ts`, published with the profile). Our own relay takes no long-form from the service key (write policy: privileged keys only; adding the key is an owner decision, not taken).

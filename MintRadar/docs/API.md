# MintRadar Public API

MintRadar provides a public read-only API for querying Cashu mint data. All endpoints are served under the same origin as the web app (`https://mintradar.org/api/`).

**Versioning:** every endpoint is also reachable under `/api/v1/` (e.g. `/api/v1/mints/known`) — same response shape, same rate limits, no behavior differences. `/api/v1` is the preferred path going forward; the unversioned `/api/*` is kept as a legacy alias and may be removed in a future release.

**Stable for wallets:** only [API for wallets (v1)](#api-for-wallets-v1) carries a stability guarantee. `GET /api/mints/recommend` is public with the same CORS and caching rules, but it is **deprecated** (since 2026-10-20, see "Stability"); use the list route of the wallet API instead. Every other route is **internal**: it serves the MintRadar website, may change without notice and has no stability guarantee (`/api/mints/known` (in API-internal.md), `/api/mints/outages`, `swaps`, `audit-cz`, `audit-imf`, `nostr-reviews`, `history`, `version-history`, `/api/stats`, `/api/stats/reliability-trend`, `/api/stats/reliability-movers`, `/api/reports`, `/api/reports/{YYYY-MM}` (monthly reports, since 2026-11-29), `/api/mint/icon`, `/api/nip05/verify`, `/api/og/mint`, `/sitemap.xml`, the notification routes; those from `history` to `nostr-reviews`, `outages`, `stats` and `probe` are described in [API-internal.md](API-internal.md) as a convenience).

---

## API for wallets (v1)

A small, stable, read-only API for wallet developers: one compact health summary per Cashu mint. It is served from the same snapshot as `/api/mints/known` (one database read per 60 seconds for all callers), under `https://mintradar.org/api/v1/wallets/…`. A quick start with runnable examples is on [mintradar.org/for-wallets](https://mintradar.org/for-wallets); the exact rules of the score are on [mintradar.org/methodology](https://mintradar.org/methodology).

> **Operational health signal, not solvency, not a recommendation to deposit funds. Based on MintRadar's probes and third-party audit data; it can be wrong or out of date.**

### Endpoints

| Endpoint | Description |
|---|---|
| `GET /api/v1/wallets/mints` | List of mints with filters (below) |
| `GET /api/v1/wallets/mints/{url}` | One mint; `{url}` is the mint URL, percent-encoded (`https%3A%2F%2Fmint.example.com`) |

Machine-readable description: [`docs/openapi/wallets-v1.yaml`](openapi/wallets-v1.yaml) (OpenAPI 3.1). `/api/wallets/…` (without `v1`) is the same route.

**List query parameters** (all optional; a present but invalid value is a `400`, a repeated parameter counts as invalid, unknown parameters are ignored; the four `include…` flags and `eligible` take exactly `true` or `false` in lower case). `nuts` and `eligible` were **added on 2026-10-20**, and so were `method`, `maxInputFeePpk` and `include` the same day; `changedSince` and the `include` value `changes` came with the mint change log (also 2026-10-20). They are additions, nothing that existed changed:

Without the `include…` flags the list holds only mints that are online (`status` is `online`), not on the test-mint list and with a score; the flags below add the others.

| Parameter | Default | Meaning |
|---|---|---|
| `unit` | — | Keep mints that list this unit (`sat`, `usd`, `eur`, …; case-insensitive; 1 to 16 letters, digits, `_` or `-`, an empty value is a `400`). Mints whose units are unknown (`units: null`) never match. `units` and the `unit=` filter list the units for which the mint declares a payment method (NUT-04/05); units that appear only in keysets (`include=keysets`) are not included, so a mint with no declared methods has `units: null`. |
| `minScore` | — | Integer 0 to 100: keep mints with `score >= minScore` (a mint without a score never matches). |
| `includeOffline` | `false` | Also return `offline` and `degraded` mints (see `status` for the exact rule). |
| `includeArchived` | `false` | Also return `archived` mints (see `status`). This flag alone is enough for them. |
| `includeTest` | `false` | Also return mints from MintRadar's manual test-mint list (`isTest: true`). |
| `includeUnscored` | `false` | Also return mints whose `score` is `null` (not probed yet). |
| `nuts` | — | Comma-separated NUT numbers, for example `4,5`: keep mints that advertise **all** of them (compared with the `nuts` field, so a NUT with `"supported": false` does not match; leading zeros are ignored, a repeated number counts once). 1 to 32 numbers of 1 to 3 digits, spaces around a number are trimmed; an empty value, an empty element (`4,,5`) or anything else is a `400`. A mint whose `nuts` are unknown (`null`) never matches. |
| `eligible` | — | `true`: keep only mints with `eligibleForRecommendation: true`, the mints the deprecated `/mints/recommend` returns. `false`: keep only the others. Absent: no filter. |
| `method` | — | `bolt11`, `bolt12` or `onchain` (lower case or upper case): keep mints that advertise this payment method in NUT-04 (mint) **or** NUT-05 (melt), on any unit; when `unit` is also given, on **that** unit (the method entry must carry that unit). A side the mint has switched off (`mintDisabled` / `meltDisabled` is `true`: NUT-04 / NUT-05 with `"disabled": true`) does not count, even though `methods` still lists its entries (refined 2026-10-27, as the mintradar.org Dashboard filter). A mint whose methods are unknown (`methods: null`) never matches. Any other value, an empty value or a repeated parameter is a `400`. |
| `maxInputFeePpk` | — | Integer 0 to 1000000: keep mints whose **active** keysets for `unit` (every unit when `unit` is not given) **all** have `inputFeePpk <= maxInputFeePpk`. A mint whose fee is unknown (`null`) for any keyset in that scope, a mint without an active keyset in that scope and a mint whose keysets were never checked are **excluded** when this filter is used. Anything else is a `400`. |
| `changedSince` | — | Keep mints with at least one confirmed change (see `changes`) **observed after** this time. Accepted: an ISO 8601 time with `Z` or an offset (`2026-10-20T12:00:00Z`; encode a `+` as `%2B`), a bare date (`2026-10-20`, meaning 00:00 UTC) or UNIX seconds (9 to 11 digits). Anything else (no zone on a time, a month 13, an empty value, a repeated parameter) is a `400` `invalid_parameter`. `total` and `truncated` count the matches. The JSON API writes times as ISO 8601; the Nostr tags use UNIX seconds. |
| `include` | — | Comma-separated, exactly the values `facts`, `keysets`, `methods`, `breakdown`, `changes`: add the heavier fields to **every object of the list** (`facts` brings `pubkey`, `firstSeenAt`, `lastOnlineAt`, `sample`, `contactChecks`, `feeExamples`, `limits`, `auditByDirection`, `auditLong`, `latency24h` and `nip87`; `keysets` brings `keysets` and `keysetsCheckedAt`; `methods` brings `methods`; `breakdown` brings `scoreBreakdown`; `changes` brings the newest 10 `changes` of each mint and `changesPending`). Without it the list objects do not carry them (it keeps the default list about 20% larger than before the additions instead of about 60%); the single-mint endpoint always does. An unknown value, an empty value or a repeated parameter is a `400` `invalid_parameter`. |
| `limit` | `100` | Integer 1 to 200 (`400` outside that range). |

Order: `score` descending (`null` last), then `uptime7dPct` descending (`null` last), then `name` (the hostname when `name` is `null`), then `url`.

**Example, `nuts`:** `GET /api/v1/wallets/mints?nuts=11,12` returns the mints that declare **both** NUT-11 (P2PK) and NUT-12 (DLEQ proofs) in their `/v1/info` (an entry with `"supported": false` is not a declaration), which are the two a Nutzap (NIP-61) relies on. The mint list is still the default one (online, scored, not a test mint); the filter only narrows it. It states what a mint declares, nothing more.

**Replacing `/mints/recommend`:** `GET /api/v1/wallets/mints?eligible=true&unit=sat&minScore=80&nuts=4,5&limit=5` returns the same mints in the same order as `GET /api/v1/mints/recommend?unit=sat&minScore=80&nuts=4,5&limit=5` (the defaults of `/mints/recommend` are `unit=sat`, `minScore=80`, `limit=5`; the list route has no `unit` default and a larger `limit` range). A test compares the two on a fixture.

### Response

```json
{
  "methodology": 5,
  "generatedAt": "2026-10-12T18:30:12.345Z",
  "count": 1,
  "mints": [
    {
      "url": "https://mint.example.com",
      "name": "Example Mint",
      "status": "online",
      "score": 92,
      "scoreStale": false,
      "scoreCappedNew": false,
      "uptime24hPct": 100,
      "uptime7dPct": 99,
      "uptime30dPct": 98,
      "lastCheckedAt": "2026-10-12T18:29:41.000Z",
      "units": ["sat"],
      "nuts": ["4", "5", "7", "8", "9", "10", "11", "12"],
      "mintDisabled": false,
      "meltDisabled": false,
      "software": "Nutshell/0.21.0",
      "outdated": false,
      "isTest": false,
      "audit": { "swaps7d": 104, "attributedFailures": 0, "fetchedAt": "2026-10-12T17:40:00.000Z" },
      "reviews": { "count": 12, "ratedCount": 10, "avg": 4.6, "operatorCount": 1 },
      "eligibleForRecommendation": true,
      "downSince": null,
      "hasOnion": false,
      "authRequired": { "clear": false, "blind": false },
      "auditNeutralReason": null,
      "activeKeysetVersions": ["v1"],
      "nut10Leaves": []
    }
  ]
}
```

(`total` and `truncated` are in the envelope of the example: `"count": 1, "total": 1, "truncated": false`.) With `include=facts,keysets,methods,breakdown,changes` every object additionally carries:

```json
"pubkey": "02a1b2c3d4e5f60718293a4b5c6d7e8f9a0b1c2d3e4f5061728394a5b6c7d8e9f0",
"firstSeenAt": "2026-01-01T00:00:00.000Z",
"lastOnlineAt": "2026-10-12T18:29:41.000Z",
"sample": { "probes24h": 288, "swaps7d": 104 },
"contactChecks": [{ "kind": "email", "formatValid": true, "domainResolves": true, "checkedAt": "2026-10-20T12:00:00.000Z" }, { "kind": "nostr", "formatValid": true, "domainResolves": null, "checkedAt": "2026-10-20T12:00:00.000Z" }],
"feeExamples": [{ "unit": "sat", "inputFeePpk": 100, "examples": [{ "proofs": 1, "fee": 1 }, { "proofs": 16, "fee": 2 }, { "proofs": 100, "fee": 10 }] }],
"limits": { "mint": [{ "method": "bolt11", "unit": "sat", "min": 1, "max": 100000 }], "melt": [{ "method": "bolt11", "unit": "sat", "min": null, "max": null }] },
"latency24h": { "p50Ms": 138, "p95Ms": 412, "samples": 286 },
"nip87": { "announcement": "seen", "dMatchesInfoPubkey": true, "eventCreatedAt": "2026-03-14T09:20:00.000Z" },
"auditByDirection": { "mint": { "attempts": 62, "failures": 6, "windowDays": 7, "source": "cashu.info", "syncedAt": "2026-10-21T04:00:00.000Z" }, "melt": { "attempts": 64, "failures": 13, "windowDays": 7, "source": "cashu.info", "syncedAt": "2026-10-21T04:00:00.000Z" } },
"keysets": [{ "id": "00aaaaaaaaaaaaaa", "unit": "sat", "active": true, "inputFeePpk": 100, "finalExpiry": null, "idVersion": "v1", "idValid": true }],
"keysetsCheckedAt": "2026-10-12T18:00:03.000Z",
"methods": { "mint": [{ "method": "bolt11", "unit": "sat", "minAmount": 1, "maxAmount": 100000 }], "melt": [{ "method": "bolt11", "unit": "sat", "minAmount": null, "maxAmount": null }] },
"scoreBreakdown": { "uptime": { "points": 40, "max": 40 }, "audit": { "points": 25, "max": 25 }, "nuts": { "points": 12, "max": 15 }, "version": { "points": 15, "max": 15 }, "contact": { "points": 0, "max": 5 }, "newMintCap": { "points": 0, "cap": 75 }, "sum": 92 },
"changes": [{ "type": "input_fee_changed", "field": "input_fee", "oldValue": "sat: 0 ppk", "newValue": "sat: 100 ppk", "observedAt": "2026-10-19T09:05:11.000Z", "firstSeenAt": "2026-10-19T08:05:09.000Z" }]
```

`GET /api/v1/wallets/mints/{url}` returns `{ "methodology", "generatedAt", "mint": { … }, "canonicalUrl" }` with the same mint object, **including** `contactChecks`, `feeExamples`, `limits`, `auditByDirection`, `auditLong`, `keysets`, `keysetsCheckedAt`, `methods`, `scoreBreakdown`, `changes` and `changesPending`. If no mint has exactly the normalised URL but **exactly one** mint has a URL that differs from it only in the **letter case of the path** or in **trailing slashes at the end of the path** (same scheme and host), that mint is returned with `200` and `canonicalUrl` set to its stored URL; with several such mints, or none, the answer is the `404` below. `canonicalUrl` is `null` when the URL you asked for is the stored one, which includes a request that differed only in the scheme (`http://`) or the case of the host (both are normalised before the lookup). **The identity of a mint is always `mint.url`:** compare that, never the string you sent. The URL is normalised exactly like stored mint URLs (scheme `https`, lower-case host, a lone trailing slash after the bare host removed; a path is kept as it is, including its case) and checked for a well-formed public `https://` URL (at most 500 characters, no user name or password, a host name with at least one dot or a public IP address) without any DNS lookup or outbound request: a URL with any scheme other than `http` or `https` (`ftp://…`, `javascript:…`, `data:…`) or a malformed one is `400 invalid_url` (`http://` is still normalised to `https://`), an unknown mint `404 mint_not_found`. A test, archived or offline mint is returned when asked for by URL; `status` and `isTest` tell them apart.

| Envelope field | Type | Notes |
|---|---|---|
| `methodology` | integer | Version of the Reliability Score formula (`METHODOLOGY_VERSION`, see "Stability"). |
| `generatedAt` | string, ISO 8601 UTC | When the snapshot behind the answer was read from the database (at most 60 s old; identical for every caller of one snapshot). |
| `count` | integer | Length of `mints` (list only). |
| `total` | integer | How many mints match the filters **before** `limit` is applied (list only; added 2026-10-20). |
| `truncated` | boolean | `true` when `total` is greater than `count`, that is `limit` cut the list (list only; added 2026-10-20). |
| `canonicalUrl` | string \| null | Single-mint endpoint only (added 2026-10-20): `null` when the URL you asked for is the stored one, otherwise the stored URL (see above). |

| Mint field | Type | Notes |
|---|---|---|
| `url` | string | Normalised mint URL (see above). |
| `name` | string \| null | The cleaned display name the website uses; `null` means show the hostname (also for mints on MintRadar's hidden-names list). External text: render as plain text. |
| `status` | `"online"` \| `"offline"` \| `"degraded"` \| `"archived"` | `online`: the latest probe succeeded. `offline`: the latest probe failed (or the mint was never probed). `degraded`: the latest probe failed and either the mint has at least 4 probes in the last 24 hours and none of them succeeded, or that failed probe is more than 24 hours old. `archived`: the latest probe failed and the last successful probe was more than 30 days ago (checked first; a mint that never had a successful probe is not archived). The website uses the same rule (shared code), so it shows the same state: `degraded` reads "Degraded" there. |
| `score` | integer 0–100 \| null | The stored Reliability Score (operational health: uptime 40, audit 25, NUTs 15, software version 15, contact 5). Points out of 100, not a percentage: show it as 97/100, not 97%. `null` until the first probe. |
| `scoreStale` | boolean | `true` when `status` is not `online` (offline, degraded or archived), `false` when it is online. The `score` of a mint that is not online is the **last measured one**: the mint is not reachable now, so the score says nothing about the present. Derived from `status` only; the score value is not changed. Always present, also in the default list. (Added 2026-10-21.) |
| `scoreCappedNew` | boolean | `true` while the mint is younger than 30 days: its score is capped at 75. |
| `uptime24hPct`, `uptime7dPct`, `uptime30dPct` | integer \| null | Share of successful probes in the last 24 hours / 7 days / 30 days (percent, rounded); `null` when there was no probe in the window. `uptime30dPct` was added on 2026-10-25 (on every object, the default list included). |
| `lastCheckedAt` | string, ISO 8601 UTC \| null | Latest probe. |
| `units` | string[] \| null | Units the mint lists (`sat`, `usd`, `eur`, …); `null` when unknown. `units` and the `unit=` filter list the units for which the mint declares a payment method (NUT-04/05); units that appear only in keysets (`include=keysets`) are not included, so a mint with no declared methods has `units: null`. |
| `nuts` | string[] \| null | NUT numbers the mint advertises (ascending, as strings); a NUT whose `/v1/info` entry has `"supported": false` is **not** counted as supported and is not listed (since methodology 4, 2026-10-21); `null` when unknown. |
| `mintDisabled`, `meltDisabled` | boolean \| null | `true` when the mint lists NUT-04 (minting) / NUT-05 (melting) in its `/v1/info` with `"disabled": true`: it does not issue new ecash / does not pay out right now. `false` when the NUT is listed without it or not listed; `null` when the mint's NUTs are unknown. The NUT itself stays in `nuts` (it is declared), so `nuts` and the `nuts=` filter are unchanged; check these two before you offer a mint for deposits or withdrawals. On every object, the default list included. (Added 2026-10-27.) |
| `software` | string \| null | The mint's own version string (`Nutshell/0.21.0`); external text, at most 100 characters. |
| `outdated` | boolean \| null | `true`: two or more minor versions behind the newest stable release of that software family. `false`: not outdated. `null`: unknown software, no or unreadable version, or no reference release. |
| `isTest` | boolean | On MintRadar's manual test-mint list. Test mints are never recommended. |
| `audit` | object \| null | The test swaps of the last 7 days of two auditors, cashu.info and IMF (audit.imf.gg), added up: `swaps7d` (all swaps), `attributedFailures` (swaps that failed because of this mint, never more than `swaps7d`), `fetchedAt` (ISO 8601, when the cashu.info data was fetched; IMF's time when it is alone). `null` when there are none to use; a mint only IMF tests needs at least 10 swaps in 28 days. The Reliability Score takes the worse result of this window and of the long window (`auditLong`); a window with fewer than 10 swaps is not used, and neither is data older than 168 hours. Until 2026-12-25 this was cashu.info alone. |
| `reviews` | object | Community Rating, same definitions as the website: `count` (counted NIP-87 reviews), `ratedCount` (how many carry a rating; always an integer, `0` only when no counted review carries one), `avg` (average rating over those, one decimal, `null` when none), `operatorCount` (reviews from a key that is both listed as the mint's Nostr contact and the author of its NIP-87 announcement; they are left out of the other three). |
| `eligibleForRecommendation` | boolean | `true` when the mint is online, has a score, is not a test mint, was first seen at least 14 days ago, its newest probe (`lastCheckedAt`) is at most 3 hours old and its uptime in the last 30 days is at least 95 % (the last condition since 2026-11-10, methodology version 7; compared unrounded since 2026-11-11, so 94.5 % does not pass although `uptime30dPct` shows 95), and neither `mintDisabled` nor `meltDisabled` is `true` (since 2026-12-26, methodology version 19). |
| `pubkey` | string \| null | **Only with `include=facts`; always on the single-mint endpoint.** The mint's public NUT-06 key as MintRadar last stored it (66 hex characters); `null` when none is stored. Public data the mint publishes itself. (Added 2026-10-20.) |
| `firstSeenAt` | string, ISO 8601 UTC \| null | **Only with `include=facts`; always on the single-mint endpoint.** When MintRadar first saw the mint; `eligibleForRecommendation` counts from this date. |
| `lastOnlineAt` | string, ISO 8601 UTC \| null | **Only with `include=facts`; always on the single-mint endpoint.** Time of the latest successful probe; `null` when the mint never answered. |
| `downSince` | string, ISO 8601 UTC \| null | Start of the **current offline streak**: the first failed probe **after `lastOnlineAt`** (for a mint that never answered: its first failed probe still kept in the 90-day history, so it is never older than that). `null` while `status` is `online`. It is the time of a probe, so it can be up to one probe interval (5 minutes) later than the real outage start. |
| `hasOnion` | boolean | `true` when the mint advertises a Tor (`.onion`) address; `false` when it does not or when that is not known. |
| `authRequired` | object \| null | What the mint **advertises** about authentication: `clear` is `true` when it lists NUT-21 (clear auth) and does not mark it `"supported": false`, `blind` when it lists NUT-22 (blind auth) likewise. MintRadar reads only whether the NUT is listed and does **not** parse `protected_endpoints`, so `true` does not say which endpoints (mint, melt, swap, …) need a token and says nothing about enforcement. `null` when the mint's NUTs are unknown. |
| `sample` | object | **Only with `include=facts`; always on the single-mint endpoint.** How much data the numbers rest on: `probes24h` (probes recorded in the last 24 hours, about 288 for a mint probed every 5 minutes; counted when the snapshot is built) and `swaps7d` (the test swaps of the last 7 days, both audits added up, the same number the audit part of the score uses; `null` when no detail is stored). |
| `contactChecks` | object[] | **Only with `include=facts`; always on the single-mint endpoint.** Facts about the contact entries the mint lists in its `/v1/info`, one object per entry (at most 10 entries, at most 3 of kind `email`): `{ kind, formatValid, domainResolves, checkedAt }`. `kind` is `email`, `nostr`, `twitter`, `x`, `telegram`, `signal`, `url` (the mint's `website` entry) or `other`. `formatValid`: `true` when MintRadar **recognises the format** of the value for its kind (e-mail syntax with a punycode-converted domain; for `nostr`, after trimming whitespace and removing an optional `nostr:` prefix: an `npub` or `nprofile` with a valid bech32 checksum and a 32-byte public key (all lower case or all upper case, mixed case is not accepted), 64 hex characters, or a NIP-05 style `name@domain` (name of `a-z 0-9 - _ .`, a public domain name); an `https` URL with a public host name; for every other kind printable text of a sane length). **`false` means "format not recognised by MintRadar"**: it does not say that the contact is wrong, fake or unusable (it may be a form MintRadar does not know), and it is not a warning. `domainResolves`: **e-mail entries and NIP-05 style `nostr` entries only**, `true` when DNS has MX records for the domain (else A/AAAA records, the implicit-MX rule of RFC 5321), `false` when DNS says there are none (including a null MX, RFC 7505), `null` when it does not apply (not an e-mail, an IP literal, `localhost`, a private or reserved name) or the lookup failed or timed out: **`null` means unknown, never `false`**. `domainResolves` is `null` when the DNS check could not be completed at the last check (for example a timeout) or does not apply to the contact; it is checked again on the next contact check, about every 24 hours. If a later check cannot be completed, an earlier true is kept for up to 48 hours after that answer (checkedAt is then the time of that answer); a real false always replaces it. NXDOMAIN and a domain with no mail records (no MX and no A/AAAA records, or a null MX) give `false`. `checkedAt` is ISO 8601 UTC. MintRadar makes **no HTTP request** to any contact value (a URL is checked for its shape only, a Nostr key is not looked up on a relay, and for a NIP-05 style name `/.well-known/nostr.json` is never requested, so `true` does not say that the name exists), asks DNS only for the domain of an e-mail address or a NIP-05 style name, stores **neither the value nor the domain** (only these four fields), re-checks a mint at most once every 24 hours (sooner only when the kinds of its entries changed, and once more after a change of the format rules above) and caches a domain answer for 7 days. An empty array (never `null`) when nothing was checked. These are facts with a time, not a judgement: a failed check is not a warning, the score does not read this field. Since methodology 9 (2026-11-15) the Contact part of the score counts only email, Twitter and Nostr entries whose value is in a recognised format, by the same format rules as `formatValid` (the DNS result is never used). (Added 2026-10-20.) |
| `feeExamples` | object[] | **Only with `include=facts`; always on the single-mint endpoint.** The input fee in plain amounts, for each unit that has an active keyset: `{ unit, inputFeePpk, examples: [{ proofs, fee }] }`. `inputFeePpk` is the largest `input_fee_ppk` among the **active** keysets of that unit (the same "effective fee" as the change log); a keyset that states no `input_fee_ppk`, or a value that is not an integer from 0 to 1,000,000, counts as `0` (the NUT-02 default for a missing field; the `keysets` field still shows `null` for both). `examples` has three entries, for spending 1, 16 and 100 proofs, computed as in NUT-02: the sum of the spent proofs' `input_fee_ppk` divided by 1000, **rounded up**, in the unit (`inputFeePpk` 100: 1 proof costs 1, 16 proofs cost 2, 100 proofs cost 10). Computed from the stored keysets, **not** from a request to the mint. Units without an active keyset are left out; an empty array (never `null`) when no keyset check has stored an active keyset yet. Facts, not a judgement; the score does not use them. (Added 2026-10-21.) |
| `limits` | object \| null | **Only with `include=facts`; always on the single-mint endpoint.** The limits the mint **declares** in its `/v1/info` for NUT-04 (`mint`, Lightning deposits) and NUT-05 (`melt`, Lightning withdrawals): `{ "mint": [{ method, unit, min, max }], "melt": [{ method, unit, min, max }] }`. `min` and `max` are non-negative integers, or `null` when the mint does not declare that limit (or states it in a form that is not a non-negative integer). `null` when neither NUT-04 nor NUT-05 entries are stored. Lightning fee reserves are **not** here: they depend on the invoice and are only known when a quote is requested. The same entries as `methods`, with the amounts under shorter names. (Added 2026-10-21.) |
| `auditByDirection` | object | **Only with `include=facts`; always on the single-mint endpoint.** The test swaps of the last 7 days of both audits split by direction (the score uses the combined number, not these): `{ "mint": { attempts, failures, windowDays, source, syncedAt } \| null, "melt": { … } \| null }`. `mint` = swaps in which this mint was the **destination** (a Lightning deposit, NUT-04), `melt` = swaps in which it was the **source** (a Lightning withdrawal, NUT-05). `attempts` and `failures` are non-negative integers (`failures` counts every failed swap of that direction, including those not blamed on the mint, and is never larger than `attempts`), `windowDays` is `7`, `source` names the audits the swaps come from: `"cashu.info"`, `"audit.imf.gg"` or `"cashu.info, audit.imf.gg"`, `syncedAt` is the time MintRadar stored the data (ISO 8601 UTC). A direction is `null` when no numbers are stored for it; a small number of attempts is returned as it is. (Added 2026-10-21.) |
| `auditLong` | object \| null | **Only with `include=facts`; always on the single-mint endpoint.** The long audit window of the score (methodology 8, added 2026-11-13), both audits added up since 2026-12-25: `{ swaps, attributedFailures, windowDays }`. For cashu.info it is the sum of 7-day totals that do not overlap, stored 7 days apart; for IMF its swaps of the last 28 days. `windowDays` is 14, 21 or 28 (28 whenever IMF has swaps with the mint); `attributedFailures` is never more than `swaps`. `null` until there is such a window. |
| `latency24h` | object \| null | **Only with `include=facts`; always on the single-mint endpoint.** Response time of the successful probes of the last 24 hours: `{ p50Ms, p95Ms, samples }`, the median and the 95th percentile in whole milliseconds (`percentile_cont` over the probes, not over hourly averages) and how many probes they rest on. `null` when there is no successful probe with a measured time in that window. (Added 2026-10-25.) |
| `nip87` | object | **Only with `include=facts`; always on the single-mint endpoint.** The mint's NIP-87 announcement (Nostr kind 38172) as MintRadar's discovery stored it from its relays: `{ announcement, dMatchesInfoPubkey, eventCreatedAt }`, plus `checkedAt` for `not_seen`. `announcement` is `"seen"` (an announcement event was seen by discovery at some point and stored; it is not re-checked against the relays afterwards) or `"not_seen"` (none seen on our relays; it may still exist elsewhere). `dMatchesInfoPubkey` is `true` / `false` when the event's `d` tag is shaped like a mint pubkey (66 hex characters, 02/03 prefix) and the mint's /v1/info pubkey is stored, else `null` (not comparable; NIP-87 says the `d` tag SHOULD be the mint pubkey, and anyone can publish an announcement, so a match describes the event, not its publisher). `eventCreatedAt` is the event's `created_at` (ISO 8601), `null` when not seen. `checkedAt` (ISO 8601) is the time of the last discovery run that reached the relays (a relay completed the kind 38172 query); it is present **only for `not_seen`**, omitted for `seen`, and omitted until there has been such a run; an unsuccessful run (every relay failed or timed out) does not change it. (Added 2026-10-30.) |
| `auditNeutralReason` | `"low_sample"` \| `"stale"` \| `"no_data"` \| null | Why the audit part of the score is the neutral value 12.5: `low_sample` (fewer swaps than the minimum of 10 in both audits together), `stale` (the stored data is older than 168 hours), `no_data` (nothing stored). `null` while the audit part is measured. It uses the audit rule of the score (no separate thresholds) and is evaluated when the response is built, so right after a change of the stored detail it can be one probe cycle ahead of `scoreBreakdown.audit`. |
| `activeKeysetVersions` | string[] \| null | On every object (added 2026-12-07). The NUT-02 id versions of the mint's **active** keysets in the latest successful keysets check, each once, in the order `v1`, `v2`, `v3`, `legacy`, `unknown` (`v3` = keysets v3, id version byte `02`, BLS12-381 keys). `[]` when the mint has no active keyset; `null` when its keysets were never checked. |
| `nut10Leaves` | string[] \| null | On every object (added 2026-12-07). The NUT-10 spending-condition leaves the mint lists in its `/v1/info` (`"10": { "leaves": [...] }`), as lowercase 4-hex tags, sorted, taken as the mint lists them (MintRadar does not test them). `[]` when it lists none; `null` when its NUTs are unknown. |
| `keysets` | object[] | **Only with `include=keysets`; always on the single-mint endpoint.** The keysets found by the latest successful check (MintRadar asks each mint once an hour), ordered by `id`: `id`, `unit`, `active`, `inputFeePpk` (integer, or `null` when the mint stated no valid fee), `finalExpiry` (ISO 8601 or `null`), `idVersion` (`v1`, `v2`, `v3` for keysets v3 with id version byte `02` since 2026-12-07, `legacy`, or `unknown` for any other id) and `idValid` (`true` or `false` after MintRadar compared the keyset id with the keys it derives from them; `null` means it could not be verified, for example an inactive keyset or a legacy id; for a `v3` id it is MintRadar's recomputation with the v3 derivation). A keyset the mint no longer lists is left out. An empty array when the mint was never checked. |
| `keysetsCheckedAt` | string, ISO 8601 UTC \| null | **Only with `include=keysets`; always on the single-mint endpoint.** Time of the latest successful keysets check; `null` when there was none. |
| `methods` | object \| null | **Only with `include=methods`; always on the single-mint endpoint.** The payment methods the mint advertises, from its stored NUT-04 (`mint`) and NUT-05 (`melt`) entries: `{ "mint": [{ method, unit, minAmount, maxAmount }], "melt": [...] }`. `method` is what the mint advertises (`bolt11`, `bolt12`, `onchain`, …), the amounts are integers or `null` when the mint states none. `null` when neither list is stored; one side is an empty array when only the other is stored. |
| `changes` | object[] | **Only with `include=changes` (the newest 10 per mint); always on the single-mint endpoint (the newest 50).** Confirmed changes in the mint's public data, newest first; an empty array (never `null`) when there are none. Each item is `{ type, field, oldValue, newValue, observedAt, firstSeenAt }`: `type` is one of `pubkey_changed`, `input_fee_changed`, `keyset_added`, `keyset_removed`, `keyset_deactivated`, `keyset_reactivated`, `keyset_final_expiry_changed`, `motd_changed`, `name_changed`, `description_changed`, `contact_changed`, `version_changed`, `nuts_changed`, `methods_changed`; `field` is a short name (`pubkey`, `motd`, `name`, `description`, `description_long`, `contact`, `version`, `nuts`, `methods`, `keyset`, `input_fee`); `observedAt` (ISO 8601 UTC) is when the change was **confirmed** and `firstSeenAt` when the new value was first seen. A difference is recorded only after **two consecutive successful observations** (two probes of `/v1/info`, or two hourly keysets checks), so `observedAt` is later than the first sighting by one interval; a failed or partial answer never counts. `oldValue` and `newValue` are plain text of at most 200 characters, or `null` when there is no old or new side (a keyset added or removed): URLs are replaced by `[link]`, control characters are removed, contacts are only the method kinds and a count (`"email, nostr (2)"`, never a contact value), the version is the string as reported, a public key is its full hex, NUTs and methods are sorted lists (`"4, 5, 7"`, `"mint:bolt11/sat, melt:bolt11/sat"`), an input fee is the largest fee among the active keysets per unit (`"sat: 100 ppk"`). At most 20 rows per mint and UTC day are kept; further changes of that day become one row per `type` whose `newValue` is `"multiple changes"`. Rows are kept for 365 days. These are facts with a source and a time, not a judgement: a change is not a warning and MintRadar does not rate it. The signed health event carries the time of the newest one as `mint_last_change` (UNIX seconds). (Added 2026-10-20.) |
| `changesPending` | object \| null | **Only with `include=changes`; always on the single-mint endpoint.** The differences MintRadar has seen **once** and that wait for their confirming observation: `{ firstSeenAt, diff }`, each `diff` item `{ type, field, oldValue, newValue, firstSeenAt }` in the same text form as `changes` (no `observedAt`); `firstSeenAt` of the object is the earliest one. A pending keysets difference is the difference between the stored keysets and the list seen once (so a new keyset that replaces an old one shows `keyset_added`, `keyset_deactivated` and, when the fee differs, `input_fee_changed`). The next successful observation with the same value confirms it (it then moves to `changes`), a different value replaces it, the old value cancels it. `null` when nothing is pending. Never part of `changes`, never counted by `changedSince` or `mint_last_change`, never announced on Nostr or by DM: a pending difference is not a change and may never become one. (Added 2026-10-25.) |
| `scoreBreakdown` | object \| null | **Only with `include=breakdown`; always on the single-mint endpoint.** The points the score used **at its last computation**: it is written in the same step as `score` (never recomputed when you ask), so its `sum` equals `score` as stored with it. `uptime`, `audit`, `nuts`, `version`, `contact` are `{ points, max }` (maxima 40, 25, 15, 15, 5). Since methodology version 7 (2026-11-10) it also carries `uptimeParts`, the four parts of `uptime` as `{ points, max }` (`last24h` max 20, `last30d` max 10, `longestOutage` max 6, `outageCount` max 4; they add up to `uptime.points`), and `uptimeInputs`, the figures those parts used (`uptime24hPct`, `uptime30dPct`, `outageCount30d`, `longestOutage30dMs`, `ongoingOutage`); both are absent in a breakdown stored before that version. Since methodology version 12 (2026-12-14) it carries `auditCap`, `{ points, cap }` where `points` is the correction (0 or negative) the 39-point cap (49 before methodology 15) made when more than half of at least 10 cashu.info swaps in the last 7 days, or in the long window of up to 28 days, or when none of at least 10 withdrawals in that long window went through (methodology 16) failed on the mint's side (absent in a breakdown stored before; applied before `newMintCap`). Since methodology version 13 (2026-12-14) it carries `auditQuotes`, `{ ok, total }`, when the `audit` points came from MintRadar's own quote check because cashu.info had no usable data: the deposit and withdrawal quotes asked in the last 7 days and how many the mint answered (absent otherwise). `newMintCap` is `{ points, cap }` where `points` is the correction (0 or negative) the 75-point cap for mints younger than 30 days made. Neutral audit data counts 12.5 points, so the five parts can end in `.5`: `sum` = the five parts added, rounded once, plus `auditCap.points` and `newMintCap.points`. `null` until the first probe after this field was introduced (at most one 5-minute cycle). |

The wallet responses never contain IP addresses, AS numbers, hosting organisations, server locations, error messages, reviewer keys, review texts or contact values. They do carry the mint's own public key (`pubkey`), whether it advertises a Tor address (`hasOnion`) and its probe response times (`latency24h`).

**Privacy of your request.** To learn which mints are good without telling MintRadar which one you care about, **download the whole list and filter locally** (the list answer is identical for every caller of one snapshot and can be cached). The single-mint endpoint tells MintRadar which mint you asked about.

### Requests

```bash
# Mints that list sat with a High score, 80 or better (offline, test, archived and unscored mints are left out by default)
curl -s "https://mintradar.org/api/v1/wallets/mints?unit=sat&minScore=80&limit=20"

# One mint
curl -s "https://mintradar.org/api/v1/wallets/mints/https%3A%2F%2Fmint.example.com"

# Conditional request: 304 with no body if the answer is unchanged
curl -si -H 'If-None-Match: "<etag from the last answer>"' "https://mintradar.org/api/v1/wallets/mints?unit=sat"
```

```ts
// Browser or Node 18+; any origin may call these routes
const res = await fetch('https://mintradar.org/api/v1/wallets/mints?unit=sat&minScore=80')
if (!res.ok) throw new Error((await res.json()).error.message)
const { methodology, mints } = await res.json()
```

### CORS

`/api/v1/wallets/*`, `/api/v1/mints/recommend` and `/api/v1/health` (and the unversioned paths) answer **any origin**: `Access-Control-Allow-Origin: *` for `GET`, `HEAD` and `OPTIONS`, no credentials, with `Access-Control-Expose-Headers: ETag, Retry-After, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, Deprecation, Sunset, Link` (since 2026-10-20; the last three let a browser wallet read the deprecation notice of `/api/v1/mints/recommend`). A preflight (`OPTIONS`) is answered with `204` and is not counted against any limit. Every other route (notably `probe`, `submit`, `discover` and `notifications`) only serves the MintRadar website's own origins; a browser request from another origin to one of them gets `403` with `{"error":{"code":"cors_forbidden","message":"…"}}`. Requests without an `Origin` header (servers, curl, native apps) are never affected. Since 2026-10-20 `/api/mints/known` is no longer in the list of public routes: it answers only the MintRadar website's own origins (a browser request from another origin gets the same `403`), while requests without an `Origin` keep working.

### Caching

Every successful `GET` of `/api/v1/wallets/*`, `/api/v1/mints/known` and `/api/v1/mints/recommend` carries `Cache-Control: public, max-age=300` and an `ETag` over the body, on a cache hit as well as a miss. The `ETag` is strong on an uncompressed answer; when the web server compresses the answer (every client that sends `Accept-Encoding: gzip`, including browsers and `fetch`) the same value arrives in the weak form `W/"…"`. Treat it as an opaque string and send it back unchanged. Send `If-None-Match` and, if the answer has not changed, you get `304 Not Modified` (same headers, no body). The list is rebuilt about every 45 seconds and its `ETag` changes with it, so a `304` is likely only for a repeat request within that time; at the 5-minute poll interval expect a full `200`. A matching `If-None-Match` gets the `304` even when the request also says `Cache-Control: no-cache`, which `fetch` (Node, browsers) adds on its own (since 2026-11-04). The data moves with the 5-minute probe cycle, so **poll at most every 5 minutes**; a wallet that fetches the list once when it starts and then every 10 minutes is well within the limits. Error responses are not cached. The read routes of the website that show shared data use the same header form and the same kind of `ETag` with their own `max-age`: `/api/stats` 60 s (`max-age=60`), `/api/stats/reliability-trend` 10 min (`max-age=600`), `/api/stats/reliability-movers` 10 min (`max-age=600`), `/api/mints/swaps` 5 min (`max-age=300`), `/api/mints/audit-cz` 60 s (`max-age=60`), `/api/mints/nostr-reviews` 2 min (`max-age=120`); they are internal and carry no stability guarantee.

### Rate limits

| Routes | Limit |
|---|---|
| `/api/v1/wallets/*` and `/api/v1/mints/recommend` | **300 requests per minute per IP address**, one counter shared by `/api/v1/wallets/*` and `/api/v1/mints/recommend` (the unversioned `/api/...` paths count the same); separate from the 60/min counter |
| `/health`, `/api/stats`, `/api/mint/icon` | no limit (read-only, cached) |
| the website's own read routes: `/api/v1/mints/{known,history,version-history,outages,changes,nostr-reviews,swaps,audit-cz,audit-imf}`, `/api/v1/stats/{reliability-trend,reliability-movers}` (since 2026-10-21), `/api/v1/reports` and `/api/v1/reports/{YYYY-MM}` (since 2026-11-29) | **150 requests / minute / IP**, one counter for all of them |
| every other read route (`/api/v1/mint/probe` included) | **60 requests / minute / IP** |

Responses of limited routes carry `X-RateLimit-Limit`, `X-RateLimit-Remaining` and `X-RateLimit-Reset` (Unix time, seconds, when the window ends). Every `429` carries `Retry-After` (seconds). Preflight requests are not counted. Counters are kept in memory and reset on a restart.

### Errors

The wallet routes answer errors as JSON:

```json
{ "error": { "code": "invalid_parameter", "message": "minScore must be an integer from 0 to 100" } }
```

| Status | `code` | When |
|---|---|---|
| `400` | `invalid_parameter` | a list query value is present but invalid |
| `400` | `invalid_url` | the `{url}` is not valid percent-encoding, has a scheme other than `http`/`https`, or is not a well-formed public `https://` URL |
| `404` | `mint_not_found` | no tracked mint has this URL |
| `404` | `not_found` | unknown route below `/api/v1` (or `/api/wallets`) |
| `429` | `rate_limited` | over 300 requests per minute; also carries `retryAfterSec` |
| `500` | `internal_error` | server error |

Every unknown path below `/api/v1/` is a JSON `404` in this envelope (`/api/v1/foo` gives `{"error":{"code":"not_found","message":"Unknown API route"}}`); an unknown path below the unversioned `/api/` is a JSON `404` `{"error":"Not found"}`. Neither is ever an HTML page. The other routes keep their older shape `{ "error": "text" }` (see "Error Responses"), except the CORS rejection above.

### Stability

- Inside v1 a field is **never renamed or removed**, and its type does not change; changes are **additive** (new fields, new optional parameters). Clients must ignore fields they do not know.
- A removal is announced in this document and on [mintradar.org/for-wallets](https://mintradar.org/for-wallets#stability) at least **90 days** before it takes effect. A route that is going away also says so in its responses: `Deprecation: @<unix seconds>` (RFC 9745, the day of the announcement), `Sunset: <HTTP-date>` (the earliest day of removal) and `Link: <successor>; rel="successor-version"`. Only the route below sends them today; every other route does not.
- **Deprecated: `GET /api/v1/mints/recommend`** (and the unversioned `/api/mints/recommend`, the same route), **since 2026-10-20, sunset 2027-01-26** (98 days). It keeps answering exactly as before until then and sends `Deprecation: @1792454400`, `Sunset: Tue, 26 Jan 2027 00:00:00 GMT` and `Link: <https://mintradar.org/api/v1/wallets/mints?eligible=true&unit=sat&minScore=80&limit=5>; rel="successor-version"`. Replacement: `GET /api/v1/wallets/mints?eligible=true&unit=sat&minScore=80&nuts=4,5&limit=5` (see "Replacing `/mints/recommend`").
- **Additions to v1** (nothing was renamed, removed or changed): 2026-10-20 — the list parameters `nuts` and `eligible`; unknown paths below `/api/v1/` answer a JSON `404`. 2026-10-20 (second addition) — the list parameters `method`, `maxInputFeePpk` and `include`; the list envelope fields `total` and `truncated`; the single-mint envelope field `canonicalUrl` and the case-insensitive path lookup behind it (a `404` that used to be returned for a path that differed only in case can now be a `200`); the mint fields `downSince`, `hasOnion`, `authRequired`, `auditNeutralReason` (on every object) and `pubkey`, `firstSeenAt`, `lastOnlineAt`, `sample`, `keysets`, `keysetsCheckedAt`, `methods`, `scoreBreakdown` (single-mint endpoint and `include=`); the exposed CORS headers `Deprecation`, `Sunset` and `Link`. The mint object now carries `pubkey` and `hasOnion`, which earlier text of this document excluded; the rest of the privacy list is unchanged. 2026-10-20 (third addition) — the mint field `changes` (single-mint endpoint and `include=changes`), the list parameter `changedSince` and the `include` value `changes`; the default list is unchanged. 2026-10-20 (fourth addition) — the mint field `contactChecks` (single-mint endpoint and `include=facts`); the default list is unchanged. 2026-10-21 (fifth addition) — the mint fields `feeExamples`, `limits` and `auditByDirection` (single-mint endpoint and `include=facts`); the default list is unchanged. 2026-10-25 — the mint field `changesPending` (single-mint endpoint and `include=changes`; never counted by `changedSince`); the default list is unchanged. 2026-10-25 (second addition) — the mint field `uptime30dPct` (on every object, the default list included) and the mint field `latency24h` (single-mint endpoint and `include=facts`). 2026-10-30 — the mint field `nip87` (single-mint endpoint and `include=facts`); the default list is unchanged. 2026-10-21 — the mint field `scoreStale` (on every object, the default list included: a boolean that is `true` when `status` is not `online`; the score of such a mint is the last measured one; the score itself is unchanged). 2026-12-07 — keysets v3: the mint fields `activeKeysetVersions` and `nut10Leaves` on every object (appended after the existing fields), and in `keysets` the `idVersion` value `v3` with its `idValid` for ids with version byte `02` (before, such an id read `unknown` / `null`). No existing field, value of a mint without such a keyset, status code, cache header or rate limit changed. 2026-12-25 — **values only**: `audit`, `sample.swaps7d`, `auditLong` and `auditByDirection` count the test swaps of two auditors, cashu.info and IMF (audit.imf.gg), instead of cashu.info alone, like the score does since methodology 17; `auditByDirection.*.source` can therefore also be `"audit.imf.gg"` or `"cashu.info, audit.imf.gg"`. No field, type or status code changed.
- **Refinements in v1** (no field or parameter renamed, removed or retyped; a result can differ): 2026-10-27 — the `method` filter no longer counts a NUT-04 or NUT-05 side that the mint has switched off (`"disabled": true`, reported as `mintDisabled` / `meltDisabled`), matching the mintradar.org Dashboard method filter. A mint that lists a method only on a switched-off side drops out of that `method=` result; `methods`, `limits`, `nuts` and the `nuts=` filter are unchanged.
- `methodology` is an integer that changes **whenever the score formula changes** (weights, audit rule, version rule, NUT rule, new-mint cap). `score` values from different `methodology` numbers are not comparable. The history lives in `backend/src/shared/methodology.ts` (`METHODOLOGY_CHANGES`) and is shown on [mintradar.org/methodology](https://mintradar.org/methodology):

| Version | Date | Change |
|---|---|---|
| 1 | 2026-09-12 | Initial formula: uptime 40, audit 25 (audit.8333.space), NUTs 15, software version 15, contact 5; new mints capped at 75 for 30 days. |
| 2 | 2026-10-08 | Audit part now from cashu.info: failures attributed to the mint divided by swaps in 7 days; neutral under 10 swaps or without recent data. |
| 3 | 2026-10-09 | Version part follows one rule: outdated means two or more minor versions behind the newest stable release; zero or one behind scores full points. |
| 4 | 2026-10-21 | NUT part: a NUT entry with "supported": false in /v1/info no longer counts as support for the NUT component; a NUT counts when the mint lists it and does not mark it as not supported. |
| 5 | 2026-10-27 | NUT part: a NUT the mint has switched off (NUT-04 minting or NUT-05 melting with "disabled": true in /v1/info) no longer counts for the NUT component. |
| 6 | 2026-10-28 | Recommendation gate: a mint is eligible only if its newest probe is at most 3 hours old; the score formula is unchanged. |
| 7 | 2026-11-10 | Uptime part (40) now has four parts: last 24 hours 20, last 30 days 10, longest outage in 30 days 6, number of outages in 30 days 4. Recommendation gate: at least 95% uptime in 30 days. |
| 8 | 2026-11-13 | Audit part: the worse result of two windows, the last 7 days and up to 28 days (four 7-day totals that do not overlap, stored from 2026-11-13 on). A failure blamed on the mint now counts for up to 28 days instead of 7; a window with fewer than 10 swaps is not used. |
| 9 | 2026-11-15 | Contact part: only contact entries whose value is in a recognised format count (an e-mail address; a Nostr npub, nprofile, 64-character hex key or NIP-05 identifier; a Twitter handle that is not empty). An empty or malformed value no longer earns points. |
| 10 | 2026-12-07 | NUT part, keysets v3: on a mint whose active keysets all use keysets v3 (NUT-02 id version 02), a NUT-10 condition leaf the mint lists counts for the NUT it replaces: leaf 0001 (threshold) for NUT-11, leaf 0003 (hashlock) for NUT-14. No effect on a mint with any older keyset. |
| 11 | 2026-12-11 | Announced maintenance: a mint may announce a window of at most 6 hours with a Nostr event (kind 38190) signed with its own NUT-06 key, seen by MintRadar at least 1 hour before it starts, at most 4 windows within 30 days. A failed check inside the window or up to 15 minutes after it is not recorded, so it does not lower uptime or the score and sends no offline alert. Every window is public. |
| 12 | 2026-12-14 | Audit part can reach 0: 30 % or more of swaps failing on the mint's side scores 0 points (15 % to below 30 % still scores 5). When more than half of at least 10 swaps in the last 7 days failed on the mint's side, the whole score is capped at 49, below the 50 from which a score is shown in amber instead of red. |
| 13 | 2026-12-14 | Own quote check as the audit fallback: when cashu.info has no usable data for a mint (none, or older than 7 days), the audit part comes from MintRadar's own daily check instead of the neutral 12.5. Once a day the mint is asked for a Lightning deposit quote and, if it offers withdrawals, a withdrawal quote for that invoice (nothing is paid). With at least 5 quotes in 7 days: all answered 18, under 10 % unanswered 12, under 30 % 6, else 0. At most 18 of 25. |
| 14 | 2026-12-20 | Audit part for a mint that is down: while a mint has an ongoing outage, audit data that is missing, too old or too thin no longer earns the neutral 12.5 points, it scores 0 (the data went stale because the mint stopped answering). Data that is still scored, and the own quote check, count as before. Online mints are unaffected. |
| 15 | 2026-12-22 | Mints where most swaps fail: the cap of the whole score goes from 49 to 39, the top of the Low band, and it also applies when more than half of at least 10 swaps of the long audit window (up to 28 days) failed on the mint's side, not only of the last 7 days. |
| 16 | 2026-12-22 | Mints nobody can withdraw from: the cap of 39 also applies when none of at least 10 withdrawals in the long audit window (up to 28 days) went through and at least 10 failures there are blamed on the mint. Deposits that worked no longer hide it; one successful withdrawal ends it. |
| 17 | 2026-12-25 | Audit part from two audits: the test swaps of audit.imf.gg (IMF, Cashu Mint Auditor) are added to those of cashu.info, in the 7-day and in the long window (up to 28 days); bands, minimum of swaps and caps are unchanged and apply to the sums. While a mint has an ongoing outage, the IMF swaps can only lower its audit part, never raise it. When IMF data is missing or older than 7 days, cashu.info counts alone. |
| 18 | 2026-12-25 | Own quote check: a deposit quote counts as answered only when it holds a valid Lightning invoice for exactly the amount asked. Before, any text in place of the invoice counted. Points and limits are unchanged. |
| 19 | 2026-12-26 | Recommendation gate: a mint that has switched off deposits (NUT-04) or withdrawals (NUT-05) with "disabled": true in /v1/info is not eligible for a recommendation; the score formula is unchanged. |

- **Signed health assertions on Nostr** (kind 30385, early version, published under the key `health@mintradar.org`) carry the same `score` as `rank` and the same `methodology` integer. They are not part of this HTTP API; see [mintradar.org/for-wallets](https://mintradar.org/for-wallets#signed-health-assertions) and [nostr-health-assertions.md](nostr-health-assertions.md).

  **Find the record of a mint from the API**

  To read the signed record of a mint you found through the API, use its `url` field as the `d` tag, query the relays published with the signed health assertions with the filter for one mint, and check the signature against the pinned MintRadar Health key. The record also has an address (naddr) that Nostr clients understand: kind `30385`, the MintRadar Health key, the `d` tag, and the relays as hints. For people, `https://njump.me/<naddr>` opens the record in a browser. njump.me is an external site, so offer the link as an option. The API returns neither the naddr nor the link: build them from the `url` field, as below.

  ```js
  // mint.url is the url field of the wallet API
  const filter = { kinds: [30385], authors: ['2ddd7ce9833d2ed8a0bfaaf903cc71f65641f20d8f8142130163a625aa6b941c'], '#d': [mint.url] }
  const naddr = nip19.naddrEncode({
    kind: 30385,
    pubkey: '2ddd7ce9833d2ed8a0bfaaf903cc71f65641f20d8f8142130163a625aa6b941c',
    identifier: mint.url,
    relays: ['wss://nostr.mintradar.org', 'wss://nos.lol', 'wss://relay.primal.net'],
  })
  const njump = `https://njump.me/${naddr}` // optional, for people
  ```

- **Used by wallet integrations; do not break.** Wallets build a mint directory from one call to `GET /api/v1/wallets/mints` (no query string, `Accept: application/json`, a stock mobile HTTP client user agent). They read the `{ "mints" }` envelope and skip any item whose `url` is not a string or whose field types fail a strict parse; they read `url`, `name`, `status` (`online`, `offline`, `degraded`, `archived`), `score`, `uptime24hPct`, `uptime7dPct`, `uptime30dPct`, `mintDisabled`, `meltDisabled`, `software`, `outdated`, `isTest`, `units`, `audit.swaps7d` and `audit.attributedFailures`, and, when present, `description`, `iconUrl` / `icon_url` and `latency24h.p50Ms`. The unparameterized call uses the default filters (online, scored, not a test mint) and the default limit of 100. The path, the envelope, these fields and their types, the default filters and the default limit are pinned by `backend/src/__tests__/integration/wallet-api-mint-list-contract.test.ts`; changing any of them breaks integrations, on top of the 90-day rule above.
- **Used by wallet integrations; do not break.** Wallets build a mint availability view from one call to `GET /api/v1/wallets/mints/{encodeURIComponent(mintUrl)}` (no query string, `Accept: application/json`, a stock mobile HTTP client user agent). They read the `{ "mint" }` envelope and drop the whole answer when `mint.url` is not a string; they read `status` (`online`, `offline`, `degraded`, `archived`), `score`, `scoreStale`, `uptime24hPct`, `uptime7dPct`, `uptime30dPct`, `lastCheckedAt`, `downSince`, `mintDisabled`, `meltDisabled`, `software`, `outdated`, `isTest`, `audit.swaps7d`, `audit.attributedFailures` and `latency24h.p50Ms`, treat a `404` as "not tracked", and link to `https://mintradar.org/mint/{encodeURIComponent(mint.url)}`. The path, the envelope, these fields and their types, the JSON `404 mint_not_found` and that page route are pinned by `backend/src/__tests__/integration/wallet-api-mint-detail-contract.test.ts` and `e2e/wallet-mint-link.spec.ts`; changing any of them breaks integrations, on top of the 90-day rule above.
- Everything under "Internal routes" below has **no stability guarantee**.

---

## MCP server (AI agents)

Since 2026-12-14, `POST https://mintradar.org/api/mcp` (alias `/api/v1/mcp`) is a Model Context Protocol server (`backend/src/mcp.ts`): Streamable HTTP in its stateless form (one JSON-RPC message per POST, one JSON answer, no session, no SSE stream; `GET` and `DELETE` answer `405`), protocol versions `2025-11-25`, `2025-06-18` and `2025-03-26`, read only, no login. Methods: `initialize`, `ping`, `tools/list`, `tools/call`; a notification gets `202` with no body. Tools: `recommend_mints` (the checks of the Top five on Stats, plus no failed test swap in 7 days), `search_mints`, `get_mint`, `compare_mints` (2 to 4), `network_overview` (the `/api/stats` snapshot), `explain_score`. Every tool answers from the known-mints and stats snapshots (no database query per call) and returns no field the wallet API does not already publish; at most 20 mints per answer. Errors: JSON-RPC `-32700` (parse, `400`), `-32600` (invalid request or a batch), `-32601`, `-32602`, `-32000` with `405`, `400` (unknown `MCP-Protocol-Version`), `415` (not `application/json` or over 16 KiB, `413`), `429` / `503` (limits, with `Retry-After`). `MCP_ENABLED=off` answers `404`. Server card: `https://mintradar.org/.well-known/mcp.json`. Not covered by the wallet API's 90-day rule yet: tool names and fields may change while the protocol settles.

---

## Rate Limits

| Endpoint type | Limit |
|---|---|
| `/api/v1/wallets/*` and `/api/v1/mints/recommend` | **300 requests per minute per IP address**, one counter shared by `/api/v1/wallets/*` and `/api/v1/mints/recommend` (the unversioned `/api/...` paths count the same); separate from the 60/min counter |
| The website's own read endpoints: `/api/mints/{known,history,version-history,outages,changes,nostr-reviews,swaps,audit-cz,audit-imf}`, `/api/stats/{reliability-trend,reliability-movers}`, `/api/reports`, `/api/reports/{YYYY-MM}` (`/api/mints/known` was exempt until 2026-10-20; the separate bucket exists since 2026-10-21; the reports since 2026-11-29) | **150 requests / minute / IP**, one counter for all of them, separate from the 60/min counter |
| Every other read endpoint **except** the wallet routes and `/health`, `/api/stats` and `/api/mint/icon` (these three are exempt), `/api/mint/probe` included | **60 requests / minute / IP** |
| `/api/mcp` (POST, the MCP server) | **60 calls / minute / IP** (IPv6: per /64, and 300 per /48) and **1,200 / minute in all** (its own counters, not the 60/min one); over the per-IP limit `429`, over the total `503`, both with `Retry-After` and a JSON-RPC error |
| `/api/mint/submit` (POST) | **20 requests / hour / IP** |
| `/api/mints/discover` (POST) | **3 requests / hour / IP** by default (`"source": "auto"`), **10 requests / hour / IP** with `"source": "bulk"` (two independent counters) |
| `/api/notifications/list` (POST, NIP-98) | **30 requests / hour / authenticated pubkey**, its own counter (separate from the website's subscribe/unsubscribe budgets) |
| `/api/mint/probe` for a URL that is **not** a tracked mint | additionally **10 requests / minute**, **60 requests / hour** and **3 concurrent probes** per IP (tracked mints: global limit only) |

Rate limit headers are returned on every non-exempt read endpoint:

```
X-RateLimit-Limit: 60
X-RateLimit-Remaining: 58
X-RateLimit-Reset: 1760293860
```

(`/api/v1/wallets/*` and `/api/v1/mints/recommend` report `X-RateLimit-Limit: 300`, the website read endpoints above `150`.)

Exceeding a limit returns HTTP `429 Too Many Requests` with a `Retry-After` header (seconds). The wallet routes answer with the error envelope described under "API for wallets (v1)"; every other route with:

```json
{ "error": "Too many requests" }
```

---

## Internal routes

The routes the website itself uses (`/api/mints/known`, `/api/stats`, `/api/mints/history`, `/api/mints/outages`, `/api/mints/audit-cz`, `/api/mints/audit-imf`, `/api/mint/probe`, `/api/mints/nostr-reviews`, the submit and notification routes, `/health`) are described in [API-internal.md](API-internal.md). They may change without notice.

## Error Responses

| Status | Meaning |
|---|---|
| `400` | Bad request — missing or invalid parameter |
| `404` | Unknown route (`{"error":"Not found"}`, or the wallet envelope below `/api/v1/`) |
| `403` | A browser request from an origin that is not allowed on a non-public route: `{"error":{"code":"cors_forbidden","message":"…"}}` |
| `429` | Rate limit exceeded (`Retry-After` header) |
| `500` | Internal server error |

The error shape of the wallet routes (`{ "error": { "code", "message" } }`) is described in "API for wallets (v1)".

---

## `GET /api/v1/mints/recommend`

> **Deprecated since 2026-10-20; sunset 2027-01-26.** Every response carries `Deprecation: @1792454400`, `Sunset: Tue, 26 Jan 2027 00:00:00 GMT` and `Link: <https://mintradar.org/api/v1/wallets/mints?eligible=true&unit=sat&minScore=80&limit=5>; rel="successor-version"`. Replace it with `GET /api/v1/wallets/mints?eligible=true&unit=sat&minScore=80&nuts=4,5&limit=5`, which returns the same mints in the same order (see "Replacing `/mints/recommend`"). Until the sunset date the behaviour and the body are unchanged. The unversioned `/api/mints/recommend` is the same route and carries the same headers.

A short list of currently healthy mints for a wallet's default or suggested list. For a full, stable view of every mint use [`/api/v1/wallets/mints`](#api-for-wallets-v1); this route keeps the shape it was introduced with on 2026-10-10 (new fields may be added). Built on the same data and the same filter function as the wallet API; public with `Access-Control-Allow-Origin: *`, `Cache-Control: public, max-age=300` and an `ETag` (poll at most every 5 minutes); it uses the same per-IP limit as the wallet API, **300 requests / minute / IP** (one counter shared with `/api/v1/wallets/*`, same `X-RateLimit-*` headers and `Retry-After`; see "Rate limits").

**Only mints with `eligibleForRecommendation` are returned** (since 2026-10-12): online, scored, not on the manual test-mint list, not archived, first seen at least 14 days ago, probed within the last 3 hours (since 2026-10-28; methodology version 6) and with at least 95 % uptime in the last 30 days (since 2026-11-10; methodology version 7) and with deposits and withdrawals not switched off (since 2026-12-26; methodology version 19). Test mints, mints under 14 days, mints without a recent probe and mints with a long outage in the last month never appear.

**Query parameters**

| Parameter | Default | Description |
|-----------|---------|-------------|
| `unit` | `sat` | Unit the mint must list (an empty value turns the filter off) |
| `minScore` | `80` | Minimum reliability score (0–100) |
| `limit` | `5` | Max results (1–10), applied after all filters |
| `nuts` | — | Comma-separated NUT numbers the mint must advertise (e.g. `4,5`) |

An invalid `minScore` or `limit` falls back to its default (`minScore` not a whole number, `limit` not a whole number) or is clamped (`minScore` above 100 becomes 100, `limit` is held between 1 and 10); this route does not return `400` for them. In each result `units` is the mint's own unit list (`null` when unknown), the same as in the wallet API; the requested `unit` only filters. Results are ordered by score (descending), then 7-day uptime, then name.

**Example**

```bash
curl "https://mintradar.org/api/v1/mints/recommend?unit=sat&minScore=85&limit=3&nuts=4,5"
```

**Response**

```json
{
  "recommended": [
    {
      "url": "https://mint.example.com",
      "name": "Example Mint",
      "reliabilityScore": 96,
      "uptimePct24h": 100,
      "latencyMs": 180,
      "version": "Nutshell/0.21.0",
      "units": ["sat"]
    }
  ],
  "generatedAt": "2026-10-12T18:30:12.345Z",
  "methodology": 5
}
```

`generatedAt` is the time of the data snapshot (at most 60 seconds old); `methodology` is the version of the score formula (see "Stability"). Errors keep the older shape `{ "error": "text" }` (also the `429`: `{ "error": "Too many requests" }` with `Retry-After`). A wallet should still let the user override and pin a preferred mint.

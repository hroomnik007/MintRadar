# MintRadar ⚡

> Privacy-first monitoring for Cashu ecash mints — real-time status, reliability scoring, and decentralized discovery via Nostr.

[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Self-Hostable](https://img.shields.io/badge/self--hostable-yes-green.svg)](#-getting-started--self-hosting)
[![Open Source](https://img.shields.io/badge/open%20source-%E2%9D%A4-red.svg)](https://github.com/hroomnik007/MintRadar)

**Live:** [mintradar.org](https://mintradar.org)  
**About, privacy and rules:** [mintradar.org/about](https://mintradar.org/about)

---

## ✨ Features

### 📊 Real-Time Monitoring

- Probes all known mints every **5 minutes** via `/v1/info`
- A mint is ONLINE only if the endpoint answers with a successful HTTP status and valid JSON whose `nuts` field is an object
- Server-side latency measured from Nuremberg, DE (Hetzner Cloud)
- "Show my latency" button for a client-side test directly from your browser
- Each mint reads **Online**, **Degraded**, **Offline** or **Archived**; the site and the wallet API use the same rule (see [mintradar.org/methodology](https://mintradar.org/methodology))

### 🛡️ Reliability Score System

Composite score (0–100, in points, not a percentage) calculated server-side after every probe. Shown alongside a separate **Community Rating** (average of Nostr reviews), so a signal that does not come from the operator sits next to the objective one. This is a health / transparency score — it does not measure solvency or whether a mint can pay out.

Five components feed the score:

| Component | Basis |
|-----------|-------|
| Uptime | Availability over the last 24 hours and the last 30 days, plus the longest outage and the number of outages in 30 days |
| Audit Reliability | Share of test swaps that failed because of the mint, from two audits added up, [cashu.info](https://cashu.info) and [IMF](https://audit.imf.gg): the worse result of the last 7 days' swaps and a longer window of up to 28 days. Without usable audit data, MintRadar's own daily quote check (it asks for a deposit and a withdrawal quote, nothing is paid) is used, and without either a neutral middle value; a mint that is down gets no neutral points. |
| NUT Support | Supported NUT specs, out of the set of mint-side NUTs MintRadar tracks. A NUT-04 or NUT-05 the mint has switched off (`"disabled": true` in `/v1/info`) does not count |
| Version Freshness | How far the mint's software (Nutshell or cdk) is behind the newest stable release of the same software |
| Contact Info | Contact methods provided (email, Twitter, Nostr) in a recognised format; capped, so a long contact list cannot inflate the score |

Mints that were discovered recently are capped below the maximum, even if every component is maxed. A mint where most swaps fail on its side, or where no withdrawal goes through, is capped in the Low band. Maintenance announced in advance on Nostr with the mint's own key does not lower the score.

The exact weights, audit bands, thresholds, cap and the change log are published on [mintradar.org/methodology](https://mintradar.org/methodology) (generated from the same constants the backend uses).

The breakdown on each mint shows the points of every component and what they are based on.

### 🔍 Dashboard & Discovery

- Search by name or URL
- Filter panel: Status (All / Online / Offline), Unit (SAT / USD / EUR, any of the selected), Method (one payment method the mints advertise in NUT-04 or NUT-05, such as bolt11, bolt12 or onchain; a side the mint switched off does not count), Software, Reliability Score minimum, Hide test mints, Hide outdated software (hides mints running 2 or more minor versions behind the newest stable release of the same software, by the same rule as the Outdated label; mints whose version cannot be compared, such as unknown software, stay visible and their count is shown)
- There is **no NUT filter** in the panel; the only way to filter by NUT is a `?nuts=` link (comma-separated NUT numbers, e.g. `?nuts=9,12`; a mint must support all of them), shown as dismissible `NUT-NN` tags
- Active filters shown as dismissible tags at the top of the open panel
- Dashboard state lives in the URL, so views can be shared as links: `?q=` (search), `?sort=` (`name`/`latency`/`rating`/`reliability`/`reviewCount`) with `?dir=` (`asc`/`desc`), `?status=` (`online`/`offline`), `?reliability=` (0–100), `?testmints=hide`, `?outdated=hide`, `?unit=` (`sat`, `usd`, `eur`, comma-separated, e.g. `?unit=sat,usd`), `?method=` (one method, e.g. `?method=bolt12`), `?software=` (comma-separated, e.g. `?software=nutshell,cdk`) and `?compare=` (comma-separated mint URLs, also on the Watchlist page); default values are omitted
- Deep links: Mint Detail tabs open from the URL hash (`#overview`, `#history`, `#nuts`, `#audit`, `#reviews`, `#review-<id>`), and Tools from `/tools#token`, `/tools#payment-request` and `/tools#pick`
- All tracked mints are shown by default; the line above the grid counts them, online and offline
- **Download CSV** saves the mints the current search and filters show
- Sort by Latency / Name / Reliability Score / **Rating** / **Most reviewed** (asc/desc) — Rating uses a confidence-adjusted average, (n·avg + 5·3.5) / (n + 5), so mints with few reviews rank lower and a mint with one 5★ review doesn't outrank one with eighty 4.8★ (the stars and counts shown do not change)
- Compact (list) and expanded (card) view toggle on wider screens; phones show the cards
- Single URL or bulk mint submission (paste multiple URLs at once)
- Recently discovered mints get a **New** badge; known dev/test mints are badged separately

### 🪙 Mint Detail

- Header, NUTs tab and NUT dialog show a NUT-04 (deposit) or NUT-05 (withdrawal) the mint has switched off as **Disabled by operator**; Open in Cashu.me is then hidden
- **Fees and limits** on the NUTs tab: the mint's input fee per coin, with examples per unit, the min/max limits per payment method, and the mint's keysets
- **Lightning** panel: the Lightning node behind the mint, as seen in its own invoices
- **Network** card: IP address, hosting network, TLS certificate end date and, for mints that list a Tor address, whether it answers over Tor
- Archived mints keep their history, but hide the Mint QR, the Cashu.me button and the Outdated pill

### 📈 Historical Data

- Charts for **Latency**, **Uptime**, and **Reliability Score** over 24 h / 7 d / 30 d / 90 d
- Per-period averages for latency and uptime, with the change vs. the previous period
- One timeline of outages and software changes, and the mint's announced maintenance
- **Audit tab** on each mint: swap data from **cashu.info** and **IMF** (audit.imf.gg) added up, with the failures caused by the mint and one list of recent swaps, each marked with its audit. The Reliability Score uses both, and the breakdown says when that detail is getting old

### 🌐 Global Stats

- The network right now: online mints out of tracked, average uptime, median latency, and the share of mints running outdated software
- Network Health Index (one score for the whole network, with its components)
- Most reliable mints, by uptime or by Reliability Score
- Software in use across known mints
- NUT coverage across the network (on [mintradar.org/stats](https://mintradar.org/stats)): how many online mints support each NUT, and which ones
- Where the mints run: web hosting, Lightning nodes, the hosting of those nodes and cities, to show how concentrated the network is
- Score movers: recent risers and fallers, with the reason for the change
- Trend charts of the network's score, uptime and latency
- **Monthly reports** ([mintradar.org/reports](https://mintradar.org/reports)): a frozen summary of every closed month, also published as a Nostr article

### ⚖️ Mint Comparison Tool

Compare up to **4** mints side by side: Reliability Score and its components, uptime, audit result, Community Rating, latency from Nuremberg and from your browser, deposit and withdrawal methods (a side the mint switched off is marked), limits, input fee, units, NUT support, software version, contacts and NIP-87 announcement, plus what the mints share (a hosting network or a Lightning node). The mint picker works from the keyboard. On narrow screens the mints stay side by side in a compact table with a fixed label column (more than two scroll sideways), and an **Only differences** switch hides the rows where all mints agree.

### 👁️ Watchlist with Nostr Login

- Login via **NIP-07 browser extension**, **nsec private key**, or **NIP-46 bunker / Amber**
- Adding a mint to your watchlist requires a Nostr login (you're prompted to sign in first) — this keeps the list portable across devices
- The watchlist itself is stored locally (IndexedDB) and optionally synced across devices as **NIP-44 encrypted kind:30078** events (NIP-78 app data, `d` = `mintradar:watchlist`) on Nostr relays
- There is no watchlist export: the list is the in-app watchlist plus optional Nostr sync
- If the list saved on the relays cannot be read, MintRadar does not publish over it; your change stays on the device until the next successful sync
- Optional downtime/recovery DMs via Nostr (NIP-17 gift wrap). They can arrive even with the browser tab closed, at a Nostr client that supports private messages; delivery depends on relays and your client. The client registers via `POST /api/notifications/subscribe` (NIP-98) and the MintRadar notification service sends gift-wrapped DMs from its service key. Notifications are **off** for a newly watched mint: on the Watchlist card you turn on "Alerts" (the mint goes down or comes back) yourself, and optionally any of the "More alerts" (failed swaps, outdated software, deposits or withdrawals switched off), each one separately, and a switch shows as on only after the server confirmed the subscription (a failed request leaves it off and says so). Alerts are rate-limited per mint and per subscriber, so a flapping mint cannot flood your inbox. A DM contains only a fixed text, the mint's host name and a link to MintRadar, never text taken from the mint. Subscriber relays must use the standard web ports. A mint's URL is sent to the backend only while notifications are on for that mint — turn them off and the URL is not shared

### 📡 Nostr NIP-87 Discovery

Automatic mint discovery on a schedule from a set of public Nostr relays, using **kind:38172** mint announcements and **kind:38000** review events (URL mining).

### 🔧 Tools

- **Token Inspector** — paste a Cashu token (`cashuA` / `cashuB`) to see its mint, amount, unit, proof count, memo, mint status, and Reliability Score, plus a signature check (NUT-12), the exact fee to claim the token (the mint's input fee per coin, rounded up) and whether its keyset is still active at the mint — with a link to Mint Detail or Cashu.me. Optional **Check if spent** queries the mint (NUT-07) for unspent / spent / pending / partial proofs
- **Payment request inspector** — paste a Cashu payment request (`creqA`, `creqB` or a `bitcoin:` link containing one) to see its amount, unit, description, locking condition, transports and accepted mints, each accepted mint with its MintRadar status and Reliability Score when it is tracked
- **Best Mint for Me** — a short wizard: pick your currency unit and how much you plan to store, then multi-select what matters (fast latency measured from your browser, Reliability Score, Lightning in + out, seed-phrase restore/NUT-09, locked payments (P2PK)/NUT-11, live WebSocket updates/NUT-17). The top matches show latency, uptime, Reliability Score, community rating, LN support, and mint/melt limits for the chosen unit

### 📚 Learn

A 5-module "Cashu 101" course, written as plain-language text with illustrated diagrams and key-takeaway callouts. No quizzes; the modules you have read are marked in your browser only:

1. **Cashu Basics** — what Cashu is: the mint holds the Bitcoin, you hold a bearer token, and blind signatures keep transfers private
2. **Understanding the Risks** — why a mint can disappear or refuse to pay, why nobody can currently verify that a mint has real backing, and how to limit what you stand to lose
3. **How to Choose a Cashu Mint** — what to check (uptime, NUT support, software freshness, operator transparency) and how MintRadar's Reliability Score combines those signals
4. **Getting Started with a Wallet** — choosing a wallet, setting up your first mint, a first deposit, sending and receiving tokens, fees (a mint's input fee per coin and the Lightning fee reserve when you withdraw), and backing up your wallet
5. **Day-to-day habits** — keeping your backup current, spreading funds across mints, checking before you commit, redeeming regularly and keeping an eye on your mints

### 👛 Wallet Directory

A hand-maintained list of Cashu-compatible wallets — each with supported platforms, a short description, and a link to the wallet's own site — plus short sections for merchants and on running your own mint. No ranking or reviews.

### ⭐ Nostr-Based Reviews

Mint Detail shows community reviews as **kind:38000** events. On page load they're fetched live from a small fast relay set; a server-side sync additionally aggregates reviews from a broader relay set so counts and averages stay complete. Ratings are parsed from the review's rating tag or its `[N/5]` marker. Author profiles (name + avatar) are resolved from Nostr. Avatars are only loaded over HTTPS.

- Events with **neither a rating nor a comment** are not shown in the list and are not counted on mint cards
- Reviews from a key that is both listed as the mint's Nostr contact and the author of the mint's NIP-87 announcement are labelled and not counted in the Community Rating; a review from a key the mint lists only as a contact is counted and carries a neutral label
- Filter chips: **All**, **5★**, **Critical**, and a separate **Hide anonymous** check box
- A short disclaimer notes these are unverified NIP-87 events from the open Nostr network
- Write your own review from the page, with a "Signing with …" indicator for the active login method

### 🛠 For Mint Operators

[mintradar.org/for-operators](https://mintradar.org/for-operators): a status badge for the mint's own website, how to get a mint listed and how the score works.

### 🔗 Social Link Previews

Sharing a mint page link on Twitter/X, Discord, Telegram, Slack, WhatsApp or Facebook shows a preview card with that mint's name, Reliability Score, and online status — server-rendered for link-preview crawlers that don't run JavaScript.

### 🔒 Privacy-First

- **No analytics, no tracking, no telemetry, no third-party scripts**
- **No cookies**
- Fonts are self-hosted — no requests to Google Fonts or any external font CDN
- Nostr private keys **never leave your browser** and are never stored or transmitted to the backend
- Token Inspector and Payment request inspector: a pasted token or request is decoded in your browser and never sent to MintRadar's servers; the inspector does not contact a request's accepted mints or transports. Verifying and "Check if spent" contact the mint named in the token; "Open in cashu.me" puts the token in the link's #fragment, which browsers do not send to servers, and "Redeem to Lightning" opens the redeem page without the token
- Watchlist data lives in your browser (IndexedDB) and optionally encrypted on Nostr relays under your own key; a mint's URL is additionally sent to MintRadar's backend only while you have notifications on for that mint, so it knows what to monitor for your downtime/recovery DMs

### 🔁 Automatic Backups

The hosted instance takes regular automatic database backups.

### 📎 Public API

Read-only JSON under `https://mintradar.org/api/`, including a stable API for wallets (`GET /api/v1/wallets/mints`, OpenAPI file in [MintRadar/docs/openapi/wallets-v1.yaml](MintRadar/docs/openapi/wallets-v1.yaml)). Per mint it gives status, Reliability Score, units, NUTs, `mintDisabled` / `meltDisabled` for a switched-off NUT-04 / NUT-05, and on request methods, limits, keysets and `feeExamples`; the list filters by `unit`, `minScore`, `nuts`, `method`, `maxInputFeePpk`, `eligible` and `changedSince`. Rate-limited. See [MintRadar/docs/API.md](MintRadar/docs/API.md). How the score is computed (with its change log): [mintradar.org/methodology](https://mintradar.org/methodology); a quick start for wallet developers: [mintradar.org/for-wallets](https://mintradar.org/for-wallets). AI agents can use the read-only MCP server at `POST https://mintradar.org/api/mcp`. Signed health assertions (Nostr kind 30385) are published under the key health@mintradar.org: see [mintradar.org/for-wallets](https://mintradar.org/for-wallets#signed-health-assertions).

---

## 🛠️ Tech Stack

**Frontend**
- React 19 + TypeScript + Vite 8
- TanStack Query v5, Zustand, Dexie (IndexedDB)
- Recharts, vite-plugin-pwa (PWA / offline support)
- nostr-tools (NIP-07, NIP-44, NIP-46 and the nsec login)
- Self-hosted open-source fonts: **MintRadar Sans** and **MintRadar Sans Mono** (subsets of GitHub's Mona Sans, SIL OFL 1.1) and the wordmark in **DM Sans** — no Google Fonts, no CDN

**Backend**
- Node.js 26 + Express 5 + TypeScript
- PostgreSQL 19 (via `pg`)
- nostr-tools for relay communication

**Deployment**
- Docker + Docker Compose (backend + PostgreSQL + a Tor client for the Tor check)
- Nginx (static frontend + `/api/*` reverse proxy)
- GitHub Actions CI and deployment

---

## 🔑 Nostr Login

Supported login methods:

- **NIP-07 extension** — e.g. [Alby](https://getalby.com/alby-extension), [nos2x](https://chromewebstore.google.com/detail/nos2x/kpgefcfmnafjgpblomihpgmejjdanjjp) (Chrome/Edge), [nos2x-fox](https://addons.mozilla.org/en-US/firefox/addon/nos2x-fox/) (Firefox)
- **nsec** — paste your private key; it is held only in JavaScript memory for the session, never written to localStorage, sessionStorage or IndexedDB, and zeroed on logout
- **Amber / NIP-46 bunker** — connect via `bunker://` URI or NIP-05 identifier; also supports QR pairing with the Amber mobile app

---

## 🚀 Getting Started / Self-Hosting

### Prerequisites

- Node.js 26 or newer
- Docker and Docker Compose
- Nginx (for production deployments)

### 1. Clone

```bash
git clone https://github.com/hroomnik007/MintRadar.git
cd MintRadar/MintRadar
```

The frontend and backend source live in the `MintRadar/` subdirectory. The working directory for app code, Docker, and CI is `MintRadar/MintRadar`. The repository root holds only the README, LICENSE, SECURITY.md and repository config (`.github/` with CONTRIBUTING.md and the templates, `.gitignore`, `.gitleaks.toml`).

### 2. Configure the backend

```bash
cp backend/.env.example backend/.env
```

Edit `backend/.env`:

```env
DATABASE_URL=postgresql://mintradar:yourpassword@postgres:5432/mintradar
ALLOWED_ORIGINS=http://localhost:5173
```

With Docker Compose the backend reaches PostgreSQL by its service name `postgres` (the database port is not published to the host). Compose also needs `POSTGRES_PASSWORD` (the same password as in `DATABASE_URL`), either exported in your shell or set in a `.env` file next to `docker-compose.yml`:

```bash
echo "POSTGRES_PASSWORD=yourpassword" > .env
```

### 3. Build and start the backend

```bash
(cd backend && npm ci && npm run build)
docker compose up -d
```

The backend image is built from the compiled `backend/dist/` (git-ignored), so the build must come first. `docker compose up -d` starts PostgreSQL, a Tor client and the backend API on port 3002 (bound to 127.0.0.1 only); `curl http://127.0.0.1:3002/health` answers once it is up.

### 4. Run the frontend

```bash
npm ci
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). The dev server proxies `/api` to the backend on port 3002.

### Production build

```bash
npm run typecheck && npm run build
```

Serve the `dist/` directory with Nginx. See `MintRadar/deploy/nginx.conf` for the Nginx configuration of the hosted instance — it includes the security headers (CSP, HSTS, X-Frame-Options) and the `/api/` reverse proxy block.

### Private mode (`MINT_ALLOWLIST`)

To monitor a fixed set of mints (for example your own) and nothing else, set a comma-separated list of mint URLs in `backend/.env`:

```env
MINT_ALLOWLIST=https://mint.example.com,https://other-mint.example.org
```

Only `https://` entries count. An empty value, or a list without a single valid `https://` URL, means normal mode (the public behaviour is unchanged). At every start the listed mints are added to the database instead of the built-in public seed list.

While the list is active, the backend does not:

- discover mints (Nostr and API discovery, at start and every 6 hours);
- run its daily quote check, the Tor check or the Lightning node lookups (mempool.space), and read maintenance announcements from Nostr;
- run the Nostr reviews sync (and the reviewer profile sync that rides on it);
- publish the daily service profile or the monthly report article;
- publish the signed health assertions (Nostr kind 30385), even if `ATTESTATION_SERVICE_NSEC` is set;
- sync the cashu.info feed, its per-mint audit detail or the audit.imf.gg swap list. The audit part of the Reliability Score is then neutral (its stored data, if any, goes stale and counts as neutral);
- look up mint locations (ipinfo.io: the daily refresh, the start-up catch-up and the geolocation step of the probe) or refresh mint IP addresses. Mints in this mode have no location.

`POST /api/mint/submit` and `GET /api/mint/probe` answer `403` for a URL that is not in the list, and `POST /api/mints/discover` answers `403` to every request.

What still leaves the server in this mode:

- Probing itself: every listed mint is contacted every 5 minutes, as always, and in addition for its keysets, a daily content check and its TLS certificate.
- The newest Nutshell and cdk releases are read from GitHub once a day.
- The contact entries a mint publishes in `/v1/info` are looked up in DNS (system resolver) to check that the domain exists.
- If Nostr DM notifications are enabled (`NOTIFICATION_SERVICE_NSEC`), a notification contains the mint's hostname and a `mintradar.org/mint/...` link with its URL, and it is published to Nostr relays. Leave `NOTIFICATION_SERVICE_NSEC` unset for a private deployment.
- With `NOTIFICATION_SERVICE_NSEC` set, the generic "MintRadar Alerts" service profile is also published once at start (it contains no mint data).

---

## 🔐 Security

MintRadar handles Nostr private keys and is used by the Bitcoin/Cashu community. To report a vulnerability, see **[SECURITY.md](SECURITY.md)**.

- No tracking or telemetry
- Nostr private keys are never sent to the server or written to browser storage; an nsec is held in memory for the session and zeroed on logout
- No `dangerouslySetInnerHTML`; user-controlled URLs are validated before rendering
- Backend SSRF protection (DNS pinning + blocked IP ranges), rate limiting, parameterized SQL
- The backend container runs as the unprivileged `node` user; the backend port is bound to the loopback interface and PostgreSQL is not published to the host
- HTTP security headers (CSP, HSTS, X-Frame-Options, Referrer-Policy, Permissions-Policy)

---

## 🤝 Contributing

Issues and pull requests are welcome. Please open an issue to discuss significant changes before submitting a PR. See [CONTRIBUTING.md](.github/CONTRIBUTING.md).

---

## 🔗 Links

- [MintRadar](https://mintradar.org)
- [Public API](MintRadar/docs/API.md)
- [Cashu Protocol](https://cashu.space)
- [Nostr Protocol](https://nostr.com)
- [NIP-87 — Mint Discovery](https://github.com/nostr-protocol/nips/blob/master/87.md)

---

## 📄 License

[MIT](LICENSE)

App code is MIT. The bundled webfonts are subsets of Mona Sans and DM Sans under the SIL Open Font License 1.1, self-hosted under `MintRadar/public/fonts/`; the licence and what was changed are in `MintRadar/public/fonts/OFL.txt`.

---

**Built with ⚡ for the Cashu & Nostr community**

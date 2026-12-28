// The Nostr long-form article (NIP-23, kind 30023) of a frozen monthly report, and the rule that decides whether it is
// published at all (N1): only with a frozen previous month and at least MIN_FACTS_FOR_ARTICLE delta facts. A baseline
// month (no previous report) is published only when the caller says so explicitly (the owner's one-off exception for
// October 2026, run by hand with the script). PURE: no keys, no relays. docs/claude/monthly-reports.md.
import { defangUrls } from './urlDefang.js'
import { scoreRulesNote } from './shared/methodology.js'
import { MIN_FACTS_FOR_ARTICLE, MOVER_THRESHOLD, monthLabel, monthName, type MonthlyReport } from './monthlyReport.js'

export const SITE_ORIGIN = 'https://mintradar.org'

export function reportArticleIdentifier(month: string): string {
  return `mintradar-report-${month}`
}

export function reportPageUrl(month: string): string {
  return `${SITE_ORIGIN}/reports/${month}`
}

/** The article's title: the same words as the report page's title (src/utils/pageMeta.ts monthlyReportMeta, without
 *  " | MintRadar"). The owner chose this form on 2026-12-01: it reads as a recurring column in a feed. */
export function reportArticleTitle(month: string): string {
  return `State of Cashu mints: ${monthLabel(month)}`
}

/** The article's cover (NIP-23 `image` tag): one static 1200 x 630 picture for every month, "State of Cashu mints /
 *  Monthly report" beside the radar (owner choice 2026-12-01, variant A of ~/Claude/refs/mintradar-report-cover-1201).
 *  Kept in /profile/ (served immutable, left out of the service worker precache), so a new picture needs a new name. A
 *  per-month picture with the month's figures is S1, later. */
export const REPORT_ARTICLE_IMAGE_URL = `${SITE_ORIGIN}/profile/report-cover-1200x630.png`

/** The article's last paragraph: what the score is not, and where its method is. */
export const REPORT_ARTICLE_SCORE_NOTE = `The Reliability Score is a health signal, not a measure of solvency. How it is computed: ${SITE_ORIGIN}/methodology`

/** Movers each way in the article; the page has them all. */
const ARTICLE_MOVERS = 3

export type PublishDecision = { publish: true } | { publish: false; reason: string }

export function decidePublish(r: Pick<MonthlyReport, 'baseline' | 'facts'>, opts: { allowBaseline?: boolean } = {}): PublishDecision {
  if (r.baseline) {
    return opts.allowBaseline
      ? { publish: true }
      : { publish: false, reason: 'baseline month (no frozen previous month); publish only by hand with --baseline' }
  }
  if (r.facts.total < MIN_FACTS_FOR_ARTICLE) return { publish: false, reason: `only ${r.facts.total} delta fact(s), at least ${MIN_FACTS_FOR_ARTICLE} needed` }
  return { publish: true }
}

/** Mint names come from the mints' own /v1/info: escape the Markdown characters that work inside a line (links and
 *  images need [ and ], emphasis, code, strike-through, HTML), so a name cannot become any of them. Parentheses are left
 *  alone (without a ] before them they are plain text; "Cashu mint (host)" stays readable). A name never starts a line in
 *  the article, so line-start syntax (#, -, 1.) needs no escape; line breaks become spaces. */
/** A mint name with every URL-like part replaced by "[link]" (bare host names stay). */
export function defangName(s: string): string {
  return defangUrls(s)
}

export function escapeMarkdown(s: string): string {
  return s.replace(/[\\`*_[\]!<>~]/g, c => `\\${c}`).replace(/[\r\n]+/g, ' ')
}

const shortDate = (iso: string): string => {
  const d = new Date(iso)
  return `${d.getUTCDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]}`
}
export function formatDuration(ms: number): string {
  const h = Math.floor(ms / 3_600_000)
  const d = Math.floor(h / 24)
  if (d >= 1) return h % 24 === 0 ? `${d} d` : `${d} d ${h % 24} h`
  if (h >= 1) return `${h} h`
  return `${Math.max(1, Math.round(ms / 60_000))} min`
}
const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0')
const list = (items: string[]): string => items.join(', ')

export interface ReportArticle {
  identifier: string
  title: string
  summary: string
  content: string
  tags: string[][]
}

export function buildReportArticle(r: MonthlyReport): ReportArticle {
  const label = monthLabel(r.month)
  const name = monthName(r.month)
  const prevName = r.prevMonth ? monthName(r.prevMonth) : null
  // Names: URL-like text becomes "[link]" first (a signed article must carry no link a mint chose; audit run-5).
  const n = (s: string): string => escapeMarkdown(defangName(s))
  const out: string[] = []

  if (r.baseline) {
    out.push(`MintRadar checks every tracked Cashu mint every 5 minutes. This is our first monthly report: it describes ${label} as a starting point. From the next month on, each report compares the month with the one before.`)
  } else {
    out.push(`MintRadar checks every tracked Cashu mint every 5 minutes. This report compares ${label} with ${prevName}.`)
  }

  out.push(`## ${name} in numbers`)
  const nums: string[] = []
  nums.push(`- ${r.network.liveCount} mints answered at least once${r.prev ? ` (${prevName}: ${r.prev.liveCount})` : ''}.${r.network.silentCount > 0 ? ` ${r.network.silentCount} tracked mints did not answer all month and are left out of the averages.` : ''}`)
  // Uptime and score are compared over the same mints; a plain difference mostly shows which mints left the average.
  if (r.network.avgUptimePct !== null) nums.push(`- Live mints averaged ${r.network.avgUptimePct}% uptime; ${r.network.mintsAt999} reached 99.9% or better.`)
  if (r.network.avgScore !== null) nums.push(`- Average Reliability Score of live mints: ${r.network.avgScore}.`)
  const s = r.same
  if (s) nums.push(`- Among the ${s.count} mints that answered in both ${prevName} and ${name}, average uptime went from ${s.prevUptimePct}% to ${s.uptimePct}%${s.score !== null && s.prevScore !== null ? ` and the average score from ${s.prevScore} to ${s.score}` : ''}.`)
  out.push(nums.join('\n'))

  out.push(r.baseline ? `## What happened in ${name}` : `## What changed since ${prevName}`)
  const ch: string[] = []
  ch.push(`- Joined: ${r.joined.length > 0 ? list(r.joined.map(j => `${n(j.name)} (${shortDate(j.firstSeen)})`)) : 'none'}.`)
  ch.push(`- Went quiet: ${r.wentQuiet.length > 0 ? list(r.wentQuiet.map(q => `${n(q.name)} (no answer since ${shortDate(q.offlineSince)})`)) : 'none'}.`)
  if (r.cameBack !== null) ch.push(`- Came back: ${r.cameBack.length > 0 ? list(r.cameBack.map(c => n(c.name))) : 'none'}.`)
  out.push(ch.join('\n'))

  if (r.movers && (r.movers.rose.length > 0 || r.movers.fell.length > 0)) {
    out.push('## Scores')
    const s: string[] = []
    if (r.movers.rose.length > 0) s.push(`- Rose: ${list(r.movers.rose.slice(0, ARTICLE_MOVERS).map(m => `${n(m.name)} ${signed(m.delta)}`))}.`)
    if (r.movers.fell.length > 0) s.push(`- Fell: ${list(r.movers.fell.slice(0, ARTICLE_MOVERS).map(m => `${n(m.name)} ${signed(m.delta)}`))}.`)
    s.push(`- Month averages of the daily Reliability Score; changes of ${MOVER_THRESHOLD} points or more${r.movers.rose.length > ARTICLE_MOVERS || r.movers.fell.length > ARTICLE_MOVERS ? ` (${r.movers.total} mints in all)` : ''}.`)
    const rules = scoreRulesNote(r.month, r.prevMonth, monthName)
    if (rules) s.push(`- ${rules}`)
    out.push(s.join('\n'))
  }

  if (r.software.lines.length > 0 || r.software.upgradesTotal > 0) {
    out.push('## Software')
    const s: string[] = []
    for (const l of r.software.lines) {
      // A new release line this month: compare with the previous month's newest line, not with this line a month ago.
      const before = l.prevNewest
        ? ` (${prevName}: ${l.prevNewest.line}, the newest line then, on ${l.prevNewest.onLine} of ${l.prevNewest.total})`
        : l.prevOnLine !== null && l.prevTotal !== null ? ` (${prevName}: ${l.prevOnLine} of ${l.prevTotal})` : ''
      s.push(`- ${l.label} ${l.line} runs on ${l.onLine} of ${l.total} ${l.label} mints${before}.`)
    }
    if (r.software.upgradesTotal > 0) {
      // Versions come from the mints' own /v1/info too: escaped like the names.
      const shown = r.software.upgrades.slice(0, 5).map(u => `${n(u.name)} (${u.software ? `${n(u.software)} ` : ''}${n(u.from)} to ${n(u.to)})`)
      const more = r.software.upgradesTotal - shown.length
      s.push(`- Upgrades in ${name}: ${list(shown)}${more > 0 ? ` and ${more} more` : ''}.`)
    }
    out.push(s.join('\n'))
  }

  if (r.nuts.changes && r.nuts.changes.length > 0) {
    out.push('## NUT support')
    const nuts = [`- ${list(r.nuts.changes.slice(0, 6).map(c => `NUT-${c.nut.padStart(2, '0')} ${signed(c.delta)} (now ${c.count}${typeof r.nuts.known === 'number' ? ` of ${r.nuts.known}` : ''})`))}.`]
    if (typeof r.nuts.compared === 'number') nuts.push(`- Changes among the ${r.nuts.compared} mints that were live with a known NUT list in both ${prevName} and ${name}.`)
    out.push(nuts.join('\n'))
  }

  if (r.outages.length > 0) {
    out.push('## Longest outages')
    out.push(r.outages.slice(0, 3).map(o => `- ${n(o.name)}: ${formatDuration(o.longestMs)}${o.ongoing ? ', still down at the end of the month' : ''}.`).join('\n'))
  }

  if (r.payments && r.payments.rows.length > 0) {
    out.push('## Payments')
    const pct = r.payments.failedPct
    const prevPct = r.prev?.paymentsFailedPct
    const s: string[] = []
    if (pct !== null) s.push(`- Of the ${r.payments.total.toLocaleString('en-US')} payments that tracked mints took part in, ${r.payments.blamed.toLocaleString('en-US')} (${pct}%) failed because of the mint${prevPct != null ? ` (${prevName}: ${prevPct}%)` : ''}. Real Lightning payments between mints by the cashu.info auditor, ${r.payments.days / 7} weeks to ${shortDate(r.payments.to + 'T00:00:00Z')}.`)
    s.push(`- Most failures on the mint: ${list(r.payments.rows.slice(0, 3).map(p => `${n(p.name)} ${p.blamed} of ${p.total}`))}.`)
    out.push(s.join('\n'))
  }

  if (r.reviews.newCount > 0) {
    out.push('## Reviews')
    out.push(`- ${r.reviews.newCount} new Nostr reviews (NIP-87), ${r.reviews.total} in total.`)
  }

  out.push(`The full report with tables and charts: ${reportPageUrl(r.month)}`)
  out.push(REPORT_ARTICLE_SCORE_NOTE)

  const title = reportArticleTitle(r.month)
  return {
    identifier: reportArticleIdentifier(r.month),
    title,
    summary: r.summary,
    content: out.join('\n\n'),
    tags: [['image', REPORT_ARTICLE_IMAGE_URL], ['r', reportPageUrl(r.month)], ['t', 'cashu'], ['t', 'ecash']],
  }
}


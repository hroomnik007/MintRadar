// Publishing a frozen monthly report as a Nostr long-form article (kind 30023) from the service account
// (NOTIFICATION_SERVICE_NSEC, the same "MintRadar" identity as the Learn articles, N3). The text and the publish rule are
// in monthlyReportArticle.ts. Used by the scheduled job (cron.ts, the 1st of the month, automatic, N4) and by the
// publishMonthlyReport script (by hand, with a dry run first). docs/claude/monthly-reports.md.
import { publishLongFormArticle, LONGFORM_RELAYS, type RelayPublishSummary } from './nostrService.js'
import { buildReportArticle, decidePublish, type ReportArticle } from './monthlyReportArticle.js'
import { getStoredReport, markReportPublished } from './monthlyReportStore.js'
import { lastClosedMonth, withDerivedFields } from './monthlyReport.js'

/** Env switch for the automatic article: "off" stops it (the web report is still frozen). */
export const AUTO_PUBLISH_ENV = 'MONTHLY_REPORT_NOSTR'

export function isAutoPublishEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return (env[AUTO_PUBLISH_ENV] ?? '').trim().toLowerCase() !== 'off'
}

export interface ArticlePublishOutcome {
  month: string
  article: ReportArticle | null
  published: boolean
  reason: string
  summary?: RelayPublishSummary
  eventId?: string
}

/** Builds the article of a stored month and, when the rule allows it and `publish` is set, publishes and records it. */
export async function publishReportArticle(
  month: string,
  opts: { publish: boolean; allowBaseline?: boolean; relays?: readonly string[]; republish?: boolean },
): Promise<ArticlePublishOutcome> {
  const row = await getStoredReport(month)
  if (!row) return { month, article: null, published: false, reason: 'no stored report for this month' }
  const article = buildReportArticle(withDerivedFields(row.report))
  const decision = decidePublish(row.report, { allowBaseline: opts.allowBaseline })
  if (!decision.publish) return { month, article, published: false, reason: decision.reason }
  if (row.nostrEventId && !opts.republish) return { month, article, published: false, reason: `already published (event ${row.nostrEventId}); pass --republish to replace it` }
  if (!opts.publish) return { month, article, published: false, reason: 'dry run' }
  const res = await publishLongFormArticle(
    { identifier: article.identifier, title: article.title, content: article.content, summary: article.summary, extraTags: article.tags },
    opts.relays ?? LONGFORM_RELAYS,
  )
  if (res.succeeded === 0) return { month, article, published: false, reason: 'no relay accepted the event', summary: res }
  await markReportPublished(month, res.event.id, new Date())
  return { month, article, published: true, reason: 'published', summary: res, eventId: res.event.id }
}

/** The scheduled job: the last closed month's article, once, when the rule allows it. Never throws. */
export async function autoPublishLastMonth(now: Date = new Date()): Promise<void> {
  if (!isAutoPublishEnabled()) { console.log(`[monthly-report] automatic article off (${AUTO_PUBLISH_ENV}=off)`); return }
  const month = lastClosedMonth(now)
  try {
    const out = await publishReportArticle(month, { publish: true })
    if (out.published) console.log(`[monthly-report] ${month} article published (${out.summary?.succeeded ?? 0} relays accepted)`)
    else console.log(`[monthly-report] ${month} article not published: ${out.reason}`)
  } catch (err) {
    console.error(`[monthly-report] ${month} article failed:`, err instanceof Error ? err.message : err)
  }
}

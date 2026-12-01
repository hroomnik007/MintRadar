// GET /api/reports (the archive list) and GET /api/reports/:month (one frozen report). Read-only, served from the
// in-memory copy of monthly_reports (monthlyReportStore.ts, 10 min); both count against the read rate-limit budget.
// docs/claude/monthly-reports.md.
import { Router } from 'express'
import { type Request, type Response } from 'express'
import { nip19 } from 'nostr-tools'
import { getReportsCached } from '../monthlyReportStore.js'
import { isReportMonth } from '../monthlyReport.js'
import { reportArticleIdentifier } from '../monthlyReportArticle.js'
import { getServicePubkeyHex } from '../nostrService.js'
import { IS_DEV } from '../serverConfig.js'

export const router = Router()

const REPORTS_MAX_AGE_S = 300

/** Relay hints in the naddr: relays that accept the service account's articles. Not relay.damus.io (it refuses this
 *  server's connections, so a reader such as njump that tries the first hint finds nothing there), and since 2026-12-01
 *  not relay.primal.net (it timed out on every write of the November article, from the server and from elsewhere, and
 *  never stored it); offchain.pub held both report articles when checked. */
export const REPORT_NADDR_RELAYS = ['wss://nos.lol', 'wss://offchain.pub'] as const

/** naddr of a published report article (kind 30023 by the service account), with two relay hints; null otherwise. */
export function reportNaddr(month: string, eventId: string | null, pubkey: string | null = getServicePubkeyHex()): string | null {
  if (!eventId || !pubkey) return null
  return nip19.naddrEncode({ kind: 30023, pubkey, identifier: reportArticleIdentifier(month), relays: [...REPORT_NADDR_RELAYS] })
}

router.get('/api/reports', (_req: Request, res: Response): void => {
  getReportsCached()
    .then(c => {
      res.set('Cache-Control', `public, max-age=${REPORTS_MAX_AGE_S}`)
      res.json({ reports: c.list.map(({ nostrEventId, ...r }) => ({ ...r, naddr: reportNaddr(r.month, nostrEventId) })) })
    })
    .catch((err: unknown) => {
      if (IS_DEV) console.error('[/api/reports]', err)
      res.status(500).json({ error: 'Internal server error' })
    })
})

router.get('/api/reports/:month', (req: Request, res: Response): void => {
  const month = String(req.params['month'] ?? '')
  if (!isReportMonth(month)) { res.status(400).json({ error: 'month must be YYYY-MM' }); return }
  getReportsCached()
    .then(c => {
      const hit = c.byMonth.get(month)
      if (!hit) { res.status(404).json({ error: 'No report for this month' }); return }
      const months = c.list.map(r => r.month)
      const i = months.indexOf(month)
      res.set('Cache-Control', `public, max-age=${REPORTS_MAX_AGE_S}`)
      res.json({
        report: hit.report,
        naddr: reportNaddr(month, hit.nostrEventId),
        newerMonth: i > 0 ? months[i - 1] : null,
        olderMonth: i >= 0 && i < months.length - 1 ? months[i + 1] : null,
      })
    })
    .catch((err: unknown) => {
      if (IS_DEV) console.error('[/api/reports/:month]', err)
      res.status(500).json({ error: 'Internal server error' })
    })
})

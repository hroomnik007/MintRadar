// Monthly reports by hand (docs/claude/monthly-reports.md). Runs inside the backend container like publishLearnModules:
//
//   node dist/scripts/monthlyReport.js freeze --month=2026-10            # build and store a missing closed month
//   node dist/scripts/monthlyReport.js freeze --month=2026-10 --force    # rebuild a stored month (a correction)
//   node dist/scripts/monthlyReport.js article --month=2026-10           # DRY RUN: print the article and the rule
//   node dist/scripts/monthlyReport.js article --month=2026-10 --publish [--baseline] [--republish] [--relays=wss://a,...]
//
// --baseline allows the article of a month with no frozen previous month (the owner's exception for October 2026).
// --republish replaces an article already published (same `d` tag, relays keep only the newest).
// Publishing is public and effectively irreversible: nothing is sent without --publish. Needs NOTIFICATION_SERVICE_NSEC.
import { pool } from '../db.js'
import { freezeMonth } from '../monthlyReportStore.js'
import { publishReportArticle } from '../monthlyReportNostr.js'
import { isReportMonth } from '../monthlyReport.js'
import { parseRelays, UsageError } from './learnPublishRunner.js'

const USAGE = `usage: node dist/scripts/monthlyReport.js <freeze|article> --month=YYYY-MM [options]
  freeze  --force                 rebuild a month that is already stored
  article (no option)             dry run: print the article and whether the rule allows it
          --publish               publish (needs NOTIFICATION_SERVICE_NSEC)
          --baseline              allow a month without a frozen previous month
          --republish             replace an article that was already published
          --relays=wss://a,...    publish to these relays instead of the long-form list`

interface Args { cmd: 'freeze' | 'article'; month: string; force: boolean; publish: boolean; baseline: boolean; republish: boolean; relays: string[] | null }

export function parseCliArgs(argv: readonly string[]): Args {
  const [cmd, ...rest] = argv
  if (cmd !== 'freeze' && cmd !== 'article') throw new UsageError('first argument must be "freeze" or "article"')
  const a: Args = { cmd, month: '', force: false, publish: false, baseline: false, republish: false, relays: null }
  for (const arg of rest) {
    const eq = arg.indexOf('=')
    const flag = eq === -1 ? arg : arg.slice(0, eq)
    const value = eq === -1 ? null : arg.slice(eq + 1)
    const allowed = cmd === 'freeze' ? ['--month', '--force'] : ['--month', '--publish', '--baseline', '--republish', '--relays']
    if (!allowed.includes(flag)) throw new UsageError(`unknown option "${arg}" for ${cmd}`)
    if (flag === '--month') a.month = value ?? ''
    else if (flag === '--relays') a.relays = parseRelays(value ?? '')
    else if (value !== null) throw new UsageError(`${flag} takes no value`)
    else if (flag === '--force') a.force = true
    else if (flag === '--publish') a.publish = true
    else if (flag === '--baseline') a.baseline = true
    else if (flag === '--republish') a.republish = true
  }
  if (!isReportMonth(a.month)) throw new UsageError('--month=YYYY-MM is required')
  return a
}

async function main(): Promise<void> {
  const args = parseCliArgs(process.argv.slice(2))
  if (args.cmd === 'freeze') {
    const res = await freezeMonth(args.month, { force: args.force })
    if (!res.ok) { console.log(`[monthly-report] ${args.month} not frozen: ${res.reason}`); process.exitCode = 1; return }
    const r = res.report
    console.log(`[monthly-report] ${args.month} frozen (${r.rebuilt ? 'rebuilt from history' : 'at close'}, ${r.baseline ? 'baseline' : `compared with ${r.prevMonth}`})`)
    console.log(`  ${r.summary}`)
    console.log(`  facts: ${JSON.stringify(r.facts)}`)
    return
  }
  const out = await publishReportArticle(args.month, { publish: args.publish, allowBaseline: args.baseline, republish: args.republish, relays: args.relays ?? undefined })
  if (out.article) {
    console.log(`----- ${out.article.identifier} -----`)
    console.log(`title:   ${out.article.title}`)
    console.log(`summary: ${out.article.summary}`)
    console.log(`tags:    ${JSON.stringify(out.article.tags)}`)
    console.log('-----')
    console.log(out.article.content)
    console.log('-----')
  }
  console.log(`[monthly-report] ${args.month}: ${out.reason}`)
  for (const r of out.summary?.results ?? []) console.log(`  ${r.relay}: ${r.ok ? 'accepted' : `rejected (${r.message || 'no reason given'})`}`)
  if (out.eventId) console.log(`  event id ${out.eventId}`)
  if (args.publish && !out.published) process.exitCode = 1
}

main()
  .catch(err => {
    if (err instanceof UsageError) { console.error(`[monthly-report] ${err.message}\n${USAGE}`); process.exitCode = 2; return }
    console.error('[monthly-report] failed:', err)
    process.exitCode = 1
  })
  .finally(() => { void pool.end() })

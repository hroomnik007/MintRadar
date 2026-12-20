import { Link } from 'react-router-dom'
import { LoadError } from '@/components/LoadError'
import { useWeeklyChanges } from '@/hooks/useWeeklyChanges'
import { formatDate } from '@/utils/formatDate'

// N4 (report 2026-12-20): "What changed this week" under the Stats board. A line per mint and kind of change, newest first,
// each opening the mint (its History tab shows the values); the heading says how many changes in how many mints.
// Nothing is shown while loading or when nothing changed; a failed request shows LoadError.
const LABEL: Record<string, string> = {
  version_changed: 'software version', nuts_changed: 'NUT support', methods_changed: 'payment methods',
  keyset_added: 'keyset added', keyset_removed: 'keyset removed', keyset_deactivated: 'keyset deactivated',
  keyset_reactivated: 'keyset reactivated', input_fee_changed: 'fee', pubkey_changed: 'mint key',
}

export function WeeklyChangesPanel() {
  const { data, isError, refetch } = useWeeklyChanges()
  if (isError && !data) return <div className="stats-panel stats-week-panel"><LoadError message="Could not load this week's changes." onRetry={() => { void refetch() }} /></div>
  if (!data || typeof data.byType !== 'object' || data.byType === null || !Array.isArray(data.items) || !Array.isArray(data.joined)) return null
  const total = Object.values(data.byType).reduce((a, b) => a + b, 0)
  if (total === 0 && data.joined.length === 0) return null
  return (
    <section className="stats-panel stats-week-panel" aria-labelledby="stats-week-title" data-testid="stats-week">
      <div className="stats-panel-head">
        <div>
          <h2 className="stats-panel-title" id="stats-week-title">What changed this week</h2>
          <div className="stats-panel-desc">
            {total > 0 ? `${total} confirmed ${total === 1 ? 'change' : 'changes'} in ${data.mintsChanged} ${data.mintsChanged === 1 ? 'mint' : 'mints'}` : 'No confirmed changes'}
            {data.joined.length > 0 ? `, ${data.joined.length} new ${data.joined.length === 1 ? 'mint' : 'mints'}` : ''}.
          </div>
        </div>
      </div>
      <ul className="stats-week-list">
        {data.joined.map(j => (
          <li key={`j-${j.url}`}><Link to={`/mint/${encodeURIComponent(j.url)}`}><b>{j.name}</b> joined</Link><time dateTime={j.at}>{formatDate(j.at, { year: false })}</time></li>
        ))}
        {data.items.map(i => (
          <li key={`${i.url}-${i.type}`}><Link to={`/mint/${encodeURIComponent(i.url)}#history`}><b>{i.name}</b>: {LABEL[i.type] ?? 'changed'} changed</Link><time dateTime={i.at}>{formatDate(i.at, { year: false })}</time></li>
        ))}
      </ul>
    </section>
  )
}

import { useId, useState } from 'react'
import { ChevronDown, Search } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { WALLET_MINT_FIELDS, type WalletField } from '@/utils/walletFields'
import {
  FIELD_GROUPS, KEY_FIELD_TEXT, TOP_FIELDS, childFields, fieldAnchor, includeOf, meaningOf, shortMeaning, viewOfHash, type FieldView,
} from '@/utils/walletFieldGroups'
import './WalletFieldList.css'

// The fields of the mint object on /for-wallets (2026-12-29, owner): one searchable list instead of two tables, 83 fields in
// 14,000 px on a phone. Every field stays in the document; the view and the search only hide rows. No storage, no request.

const byName = new Map(TOP_FIELDS.map(f => [f.name, f]))
const inView = (f: WalletField, view: FieldView): boolean =>
  view === 'key' ? f.name in KEY_FIELD_TEXT : view === 'extra' ? includeOf(f) !== null : includeOf(f) === null
const VIEWS: readonly { id: FieldView; label: string }[] = [
  { id: 'key', label: 'Start here' }, { id: 'list', label: 'In every list' }, { id: 'extra', label: 'On request' },
]
const typeText = (f: WalletField): string => `${f.type.replace('string (ISO 8601, UTC)', 'time, ISO 8601').replace(/"/g, '')}${f.nullable ? ' or null' : ''}`

function Row({ field, hidden, hits }: { field: WalletField; hidden: boolean; hits: readonly string[] }) {
  const kids = childFields(field.name)
  const include = includeOf(field)
  return (
    <details className="wf-row" data-field={field.name} hidden={hidden}>
      <summary id={fieldAnchor(field.name)}>
        <span className="wf-name"><code>{field.name}</code> <small>{typeText(field)}</small></span>
        <span className="wf-text">
          {shortMeaning(field)}
          {include && <> <code className="wf-include">include={include}</code></>}
          {hits.length > 0 && <small className="wf-hits">Inside: {hits.join(', ')}</small>}
        </span>
        <ChevronDown size={16} aria-hidden="true" className="disclosure-chev" />
      </summary>
      <div className="wf-body">
        {meaningOf(field) !== shortMeaning(field) && <p>{meaningOf(field)}</p>}
        {include && <p>In the list only with <code>include={include}</code>. The single-mint answer always has it.</p>}
        {kids.length > 0 && (
          <dl>
            {kids.map(k => (
              <div key={k.name} data-field={k.name}>
                <dt><code>{k.name}</code> <small>{typeText(k)}</small></dt>
                <dd>{meaningOf(k)}</dd>
              </div>
            ))}
          </dl>
        )}
        <p><Link to={{ hash: `#${fieldAnchor(field.name)}` }} aria-label={`Link to the field ${field.name}`}>Link to this field</Link></p>
      </div>
    </details>
  )
}

export function WalletFieldList() {
  const uid = useId()
  const { hash } = useLocation()
  const [query, setQuery] = useState('')
  const [view, setView] = useState<FieldView>(() => viewOfHash(hash) ?? 'key')
  // A link to one field shows the view that field is in, also when the page is already open.
  const [seenHash, setSeenHash] = useState(hash)
  if (hash !== seenHash) {
    setSeenHash(hash)
    const target = viewOfHash(hash)
    const field = TOP_FIELDS.find(f => `#${fieldAnchor(f.name)}` === hash)
    if (target && field) { setQuery(''); if (!inView(field, view)) setView(target) }
  }

  const q = query.trim().toLowerCase()
  const matches = (f: WalletField): boolean => `${f.name} ${f.meaning}`.toLowerCase().includes(q)
  const count = q ? WALLET_MINT_FIELDS.filter(matches).length : 0
  const rowOf = (name: string) => {
    const field = byName.get(name)
    if (!field) return null
    const hits = q ? childFields(name).filter(matches).map(k => k.name) : []
    return { field, hits, shown: q ? hits.length > 0 || matches(field) : inView(field, view) }
  }

  return (
    <div className="wf">
      <div className="wf-bar">
        <label className="wf-search">
          <Search size={16} aria-hidden="true" />
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={`Search ${WALLET_MINT_FIELDS.length} fields`} aria-label="Search the fields" autoComplete="off" spellCheck={false} />
        </label>
        <div className="wg-seg wf-views" role="radiogroup" aria-label="Which fields to show">
          {VIEWS.map(v => (
            <label key={v.id} className={`wg-seg-opt${!q && view === v.id ? ' is-active' : ''}`}>
              <input type="radio" name={`${uid}-view`} checked={!q && view === v.id} onChange={() => { setQuery(''); setView(v.id) }} />
              <span>{v.label} {TOP_FIELDS.filter(f => inView(f, v.id)).length}</span>
            </label>
          ))}
        </div>
      </div>
      <p className="wf-count" role="status">{q ? `${count} ${count === 1 ? 'field mentions' : 'fields mention'} “${query.trim()}”` : ''}</p>
      {FIELD_GROUPS.map(g => {
        const rows = g.fields.map(rowOf).filter(r => r !== null)
        return (
          <div key={g.label} className="wf-group" hidden={!rows.some(r => r.shown)}>
            <h3 className="doc-h3">{g.label}</h3>
            {rows.map(r => <Row key={r.field.name} field={r.field} hidden={!r.shown} hits={r.hits} />)}
          </div>
        )
      })}
    </div>
  )
}

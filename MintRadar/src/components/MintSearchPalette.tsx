import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search } from 'lucide-react'
import { useKnownMints, type KnownMint } from '@/hooks/useKnownMints'
import { useModalFocus } from '@/hooks/useModalFocus'
import { displayName, mintHostname } from '@/utils/mintFormatting'
import { rankMintsForQuery } from '@/utils/mintSearchRank'
import './MintSearchPalette.css'

// G1 + N1 (report 2026-12-20): a search from any page. "/" opens it where the page has no search field of its own (the
// Mints list keeps focusing its field), the navbar magnifier opens it everywhere (phones: the menu entry "Search mints").
// It only reads the known-mints list the app already holds; Enter or a click goes to that mint's page.
const MAX_RESULTS = 8

export function MintSearchPalette({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate()
  const { data, isError } = useKnownMints()
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const dialogRef = useModalFocus('input')
  const listRef = useRef<HTMLUListElement | null>(null)
  const results = useMemo<KnownMint[]>(() => rankMintsForQuery(data ?? [], q).slice(0, MAX_RESULTS), [data, q])
  const go = (m: KnownMint) => { onClose(); navigate(`/mint/${encodeURIComponent(m.url)}`) }
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); return }
    if (results.length === 0) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(i => (i + 1) % results.length) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => (i - 1 + results.length) % results.length) }
    else if (e.key === 'Enter') { e.preventDefault(); go(results[Math.min(active, results.length - 1)]!) }
  }
  return (
    <div className="msp-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="msp" role="dialog" aria-modal="true" aria-label="Search mints" ref={dialogRef} onKeyDown={onKey} data-testid="mint-search-palette">
        <div className="msp-field">
          <Search size={16} aria-hidden="true" />
          <input
            type="text" className="msp-input" placeholder="Search mints by name or URL" aria-label="Search mints by name or URL"
            value={q} maxLength={200} autoComplete="off" spellCheck={false}
            role="combobox" aria-expanded={results.length > 0} aria-controls="msp-list" aria-activedescendant={results.length > 0 ? `msp-opt-${active}` : undefined}
            onChange={e => { setQ(e.target.value); setActive(0) }}
          />
          <kbd className="msp-esc" aria-hidden="true">Esc</kbd>
        </div>
        {isError ? (
          <p className="msp-empty" role="status">The mint list could not be loaded. Try again in a moment.</p>
        ) : data === undefined ? (
          <p className="msp-empty" role="status">Loading mints…</p>
        ) : results.length === 0 ? (
          <p className="msp-empty" role="status">No mint matches "{q.trim()}".</p>
        ) : (
          <ul className="msp-list" id="msp-list" role="listbox" aria-label="Mints" ref={listRef}>
            {results.map((m, i) => (
              <li key={m.url} id={`msp-opt-${i}`} role="option" aria-selected={i === active} className={`msp-item${i === active ? ' on' : ''}`}
                onMouseEnter={() => setActive(i)} onMouseDown={e => e.preventDefault()} onClick={() => go(m)}>
                <span className="msp-name">{displayName(m)}</span>
                <span className="msp-host">{mintHostname(m.url)}</span>
                {typeof m.reliabilityScore === 'number' && <span className="msp-score"><span className="sr-only">Reliability Score </span>{m.reliabilityScore}</span>}
              </li>
            ))}
          </ul>
        )}
        <p className="msp-foot">Enter opens the mint. <button type="button" className="msp-link" onClick={() => { onClose(); navigate(q.trim() ? `/?q=${encodeURIComponent(q.trim())}` : '/') }}>Show all matches in the list</button></p>
      </div>
    </div>
  )
}

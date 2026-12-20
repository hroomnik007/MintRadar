// The Mints page Filters panel (headers report v3, owner-approved 2026-12-16, ~/Claude/refs/mintradar-headers-1216):
// one-choice groups are segmented controls (S3: Status with counts, Method with "Any"), many-choice groups are drawn
// checkboxes (S10: Unit, Software, Hide), the Reliability slider reads "At least N". Under the groups one sentence names
// what is on ("2 filters on: SAT, Reliability at least 40"), then "Reset filters" and "Show N mints". Desktop: in the page
// under the toolbar, two columns of groups. Phones (E5): a bottom sheet over the grid, "Show N mints" always at its foot.
// The filter logic is the Dashboard's; this component only draws the draft and hands changes back.
import { useEffect, useId } from 'react'
import { useModalFocus } from '@/hooks/useModalFocus'
import { useSheetSwipe } from '@/hooks/useSheetSwipe'
import { InfoTooltip } from '@/components/InfoTooltip'
import { HIDE_TEST_MINTS_TEXT } from '@/utils/tooltipTexts'
import { methodDisplayText } from '@/utils/methodFilter'
import { unknownKeptNote } from '@/utils/outdatedFilter'
import { UNIT_FILTER_OPTIONS, type UnitFilterValue } from '@/utils/unitFilter'
import { filtersOnList, filtersOnText } from '@/utils/filtersOnText'

export interface DraftFilters {
  status: 'all' | 'online' | 'offline'
  minReliabilityScore: number
  requiredNuts: string[]
  hideTestMints: boolean
  units: UnitFilterValue[]
  method: string | null
  software: string[]
  hideOutdated: boolean
}

export interface FiltersPanelProps {
  draft: DraftFilters
  setDraft: (update: (d: DraftFilters) => DraftFilters) => void
  counts: { all: number; online: number; offline: number }
  methodChoices: readonly string[]
  softwareOptions: ReadonlyArray<{ key: string; name: string }>
  draftCount: number
  draftUnknownKept: number
  sheet: boolean
  onReset: () => void
  onApply: () => void
  onClose: () => void
}

export function FiltersPanel(p: FiltersPanelProps) {
  const { draft, setDraft, counts, sheet } = p
  const id = useId()
  const softwareName = (k: string) => p.softwareOptions.find(o => o.key === k)?.name ?? k
  const onText = filtersOnText(filtersOnList(draft, softwareName))

  const status = (
    <div className="fp-group">
      <span className="fp-label" id={`${id}-status`}>Status</span>
      <div className="filter-seg fp-seg" role="radiogroup" aria-labelledby={`${id}-status`}>
        {(['all', 'online', 'offline'] as const).map(s => (
          <label key={s} className={`filter-seg-opt${draft.status === s ? ' active' : ''}`} data-status={s}>
            <input type="radio" name={`${id}-status`} checked={draft.status === s} onChange={() => setDraft(d => ({ ...d, status: s }))} />
            <span>{s === 'all' ? 'All' : s === 'online' ? 'Online' : 'Offline'}</span>
            {/* E4 B: counts on Status only. */}
            <span className="fp-count">{counts[s]}</span>
          </label>
        ))}
      </div>
    </div>
  )

  const method = p.methodChoices.length > 0 && (
    <div className="fp-group">
      <span className="fp-label" id={`${id}-method`}>Method</span>
      <div className="filter-seg fp-seg" role="radiogroup" aria-labelledby={`${id}-method`}>
        {[null, ...p.methodChoices].map(m => (
          <label key={m ?? 'any'} className={`filter-seg-opt${m === null ? ' filter-method-any' : ' filter-method-chip'}${draft.method === m ? ' active' : ''}`} data-method={m ?? 'any'}>
            <input type="radio" name={`${id}-method`} checked={draft.method === m} onChange={() => setDraft(d => ({ ...d, method: m }))} />
            <span>{m === null ? 'Any' : methodDisplayText(m)}</span>
          </label>
        ))}
      </div>
    </div>
  )

  const reliability = (
    <div className="fp-group">
      <span className="fp-label" id={`${id}-rel`}>Reliability</span>
      <div className="fp-rel">
        <input
          type="range" min={0} max={100} step={5}
          value={draft.minReliabilityScore}
          onChange={e => { const v = parseInt(e.target.value, 10); setDraft(d => ({ ...d, minReliabilityScore: v })) }}
          className="filter-slider"
          aria-label="Minimum Reliability Score"
        />
        <span className="fp-rel-text" aria-hidden="true">{draft.minReliabilityScore > 0 ? <>At least <b>{draft.minReliabilityScore}</b></> : <b>Any score</b>}</span>
      </div>
    </div>
  )

  const units = (
    <div className="fp-group" role="group" aria-labelledby={`${id}-unit`}>
      <span className="fp-label" id={`${id}-unit`}>Unit</span>
      <div className="fp-checks">
        {UNIT_FILTER_OPTIONS.map(u => {
          const on = draft.units.includes(u)
          return (
            <label key={u} className="filter-check fp-check filter-unit-chip" data-unit={u}>
              <input type="checkbox" checked={on} onChange={() => setDraft(d => ({ ...d, units: UNIT_FILTER_OPTIONS.filter(x => x === u ? !on : d.units.includes(x)) }))} />
              {u.toUpperCase()}
            </label>
          )
        })}
      </div>
    </div>
  )

  const software = p.softwareOptions.length > 0 && (
    <div className="fp-group" role="group" aria-labelledby={`${id}-sw`}>
      <span className="fp-label" id={`${id}-sw`}>Software</span>
      <div className="fp-checks">
        {p.softwareOptions.map(o => {
          const on = draft.software.includes(o.key)
          return (
            <label key={o.key} className="filter-check fp-check filter-software-chip" data-software={o.key}>
              <input type="checkbox" checked={on} onChange={() => setDraft(d => ({ ...d, software: p.softwareOptions.map(x => x.key).filter(k => k === o.key ? !on : d.software.includes(k)) }))} />
              {o.name}
            </label>
          )
        })}
      </div>
    </div>
  )

  const hide = (
    <div className="fp-group" role="group" aria-labelledby={`${id}-hide`}>
      <span className="fp-label" id={`${id}-hide`}>Hide</span>
      <div className="fp-checks">
        <label className="filter-outdated-check fp-check">
          <input type="checkbox" aria-label="Hide outdated software" checked={draft.hideOutdated} onChange={e => { const v = e.target.checked; setDraft(d => ({ ...d, hideOutdated: v })) }} />
          Outdated software
        </label>
        <label className="filter-check fp-check filter-test-check">
          <input type="checkbox" aria-label="Hide test mints" checked={draft.hideTestMints} onChange={e => { const v = e.target.checked; setDraft(d => ({ ...d, hideTestMints: v })) }} />
          <InfoTooltip text={HIDE_TEST_MINTS_TEXT} width={240}>Test mints</InfoTooltip>
        </label>
        {draft.hideOutdated && (
          <span className="filter-hint fp-hint" data-testid="filter-outdated-kept" aria-live="polite">{unknownKeptNote(p.draftUnknownKept)}</span>
        )}
      </div>
    </div>
  )

  const buttons = (
    <div className="fp-buttons">
      {!sheet && <button type="button" className="fp-reset filter-reset-btn" onClick={p.onReset} aria-label="Reset filters">Reset</button>}
      <button type="button" className="filter-apply-btn fp-apply" onClick={p.onApply}>
        Show {p.draftCount} {p.draftCount === 1 ? 'mint' : 'mints'}
      </button>
    </div>
  )
  const foot = (
    <div className="fp-foot">
      {buttons}
    </div>
  )

  if (!sheet) {
    // Owner-approved mockup 2026-12-20 (Filters, item 1): two rows, no bottom bar. Row 1: Status, Method, Reliability, then Reset and Show at the end;
    // row 2: Unit, Software, Hide as chips. The sentence that said which filters are on is read out only (the active filters are the tags above the list).
    return (
      <div className="filter-panel fp fp-rows" data-testid="filters-panel">
        <div className="fp-row">{status}{method}{reliability}{buttons}</div>
        <div className="fp-row">{units}{software}{hide}</div>
        <p className="fp-on fp-on-sr" data-testid="filters-on" aria-live="polite">{onText}</p>
      </div>
    )
  }
  return <FiltersSheet titleId={`${id}-title`} onClose={p.onClose} onReset={p.onReset} activeCount={filtersOnList(draft, softwareName).length} onText={onText} foot={foot}>{status}{units}{method}{software}{reliability}{hide}</FiltersSheet>
}

function FiltersSheet({ titleId, onClose, onReset, activeCount, onText, foot, children }: { titleId: string; onClose: () => void; onReset: () => void; activeCount: number; onText: string; foot: React.ReactNode; children: React.ReactNode }) {
  const dialogRef = useModalFocus()
  const swipe = useSheetSwipe(onClose)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="fp-overlay" onClick={onClose}>
      <div className="filter-panel fp fp-sheet" role="dialog" aria-modal="true" aria-labelledby={titleId} data-testid="filters-panel" ref={dialogRef} onClick={e => e.stopPropagation()} {...swipe}>
        <div className="fp-grab" aria-hidden="true" />
        <div className="fp-sheet-head">
          <h2 id={titleId} className="fp-sheet-title">Filters{activeCount > 0 && <span className="fp-active" data-testid="filters-active-count">{activeCount} active</span>}</h2>
          <div className="fp-sheet-actions">
            <button type="button" className="fp-reset filter-reset-btn" onClick={onReset}>Reset</button>
          <button type="button" className="fp-close" aria-label="Close filters" onClick={onClose}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
          </div>
        </div>
        <div className="fp-sheet-body">
          {children}
          {onText && <p className="fp-on" data-testid="filters-on">{onText}</p>}
        </div>
        {foot}
      </div>
    </div>
  )
}

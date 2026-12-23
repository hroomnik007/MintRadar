import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { IcClose } from '@/components/IcClose'
import { MintFavicon } from '@/components/mint/MintFavicon'
import { type KnownMint } from '@/hooks/useKnownMints'
import { useModalFocus } from '@/hooks/useModalFocus'
import { displayName as mintDisplayName, mintHostname as getHostname, reliabilityColor } from '@/utils/mintFormatting'
import { isTestMint } from '@/constants/testMints'
import { useWatchlistStore } from '@/stores/watchlist.store'
import { applyQuickPick, sharesUnits, QUICK_PICK_LABELS, type QuickPick } from '@/utils/comparePicks'
import './MintComparePicker.css'
import { useSheetSwipe } from '@/hooks/useSheetSwipe'

// Shared "Compare with..." mint picker — opened from both Dashboard (per-card
// ⇄ Compare button) and MintDetail (header Compare button) ahead of
// ComparisonModal. `candidates` is the caller-filtered pool to pick from
// (base mint already excluded); selection/search state lives here so callers
// only need to hand back the final URLs via onConfirm.
//
// Review 2026-11-28 (owner-approved mockup ~/Claude/refs/mintradar-picker-mockup-1128, P1-P7): the title names the base
// mint, the picked mints sit as removable chips under it (visible without scrolling), a full pick (3) no longer dims the
// list (the other rows stay readable, only their box is dashed and a sentence says why), selection is copper (green is
// health), no status dot (X1, 2026-12-22: mint icons, the score in the display face and a filled button) (every candidate is online), the button says the result ("Compare 4 mints").
//
// Keyboard: the list is a multi-select listbox of real <button role="option"> items with a roving
// tabindex — one Tab stop for the whole list, ArrowUp/ArrowDown/Home/End move, Enter/Space toggle (native button
// click), ArrowDown in the search field jumps into the list. Every candidate is listed (no 50-item cap), so a mint
// can be found by scrolling without searching first.
export function MintComparePicker({
  candidates,
  baseLabel,
  maxSelect = 3,
  onClose,
  onConfirm,
  duplicateDisplayNames,
  baseUnits,
}: {
  candidates: KnownMint[]
  baseLabel: string
  maxSelect?: number
  onClose: () => void
  onConfirm: (selectedUrls: string[]) => void
  // From computeDuplicateMintNames() over the full known-mints list (not just
  // `candidates`, which is already filtered to online mints) — see MintCard's
  // own duplicateDisplayNames prop for why this matters.
  duplicateDisplayNames?: ReadonlySet<string> | undefined
  /** The base mint's units, for the "Same units" quick pick (no chip without them). */
  baseUnits?: readonly string[] | null | undefined
}) {
  // Search field first on a mouse/keyboard device (was autoFocus). On touch (M6, UI/UX report 2026-11-22) the dialog itself
  // takes focus: focusing the field opened the on-screen keyboard over half of the list.
  const [coarse] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches)
  const dialogRef = useModalFocus(coarse ? undefined : '.md-picker-search')
  const sheetSwipe = useSheetSwipe(onClose) // S7 (UI/UX review 2026-12-16): a bottom sheet on phones, pulled down to close
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const q = search.toLowerCase()
  // Highest Reliability Score first (M6, UI/UX report 2026-11-22: it was A to Z, "21linz, 21Mint, 28MINT…"), then by the
  // name the row shows; a mint without a score after the scored ones; test mints go last, they are rarely what someone
  // wants to compare with.
  const sorted = useMemo(() => [...candidates].sort((a, b) => {
    const test = Number(isTestMint(a.url)) - Number(isTestMint(b.url))
    if (test !== 0) return test
    const byScore = (b.reliabilityScore ?? -1) - (a.reliabilityScore ?? -1)
    if (byScore !== 0) return byScore
    const byName = mintDisplayName(a, duplicateDisplayNames).localeCompare(mintDisplayName(b, duplicateDisplayNames), 'en', { sensitivity: 'base', numeric: true })
    return byName !== 0 ? byName : a.url.localeCompare(b.url)
  }), [candidates, duplicateDisplayNames])
  // Quick picks (2026-12-14, owner-approved mockup): one chip at a time re-orders or narrows the list (utils/comparePicks.ts).
  // A chip that would show nothing (no shared units, no watched candidate) is not offered.
  const watched = useWatchlistStore(state => state.mints)
  const [pick, setPick] = useState<QuickPick>('score')
  const picks = useMemo(() => (Object.keys(QUICK_PICK_LABELS) as QuickPick[]).filter(p =>
    p === 'units' ? candidates.some(m => sharesUnits(m, baseUnits))
      : p === 'watchlist' ? candidates.some(m => watched.includes(m.url))
        : true), [candidates, baseUnits, watched])
  const activePick: QuickPick = picks.includes(pick) ? pick : 'score'
  const picked = useMemo(() => applyQuickPick(activePick, sorted, { baseUnits, watched }), [activePick, sorted, baseUnits, watched])
  const filtered = picked.filter(m =>
    q === '' || mintDisplayName(m, duplicateDisplayNames).toLowerCase().includes(q) || m.url.toLowerCase().includes(q)
  )
  // Roving tabindex: the one option in the Tab order. Clamped so a narrower search never points past the end.
  const [active, setActive] = useState(0)
  const activeIndex = Math.min(active, Math.max(filtered.length - 1, 0))
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([])

  const focusOption = (i: number) => {
    if (filtered.length === 0) return
    const next = Math.max(0, Math.min(i, filtered.length - 1))
    setActive(next)
    optionRefs.current[next]?.focus()
  }

  const byUrl = useMemo(() => new Map(candidates.map(m => [m.url, m])), [candidates])
  const full = selected.size >= maxSelect

  const toggle = (url: string, disabled: boolean) => {
    if (disabled) return
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(url)) next.delete(url); else next.add(url)
      return next
    })
  }

  const onListKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const keys: Record<string, number> = { ArrowDown: activeIndex + 1, ArrowUp: activeIndex - 1, Home: 0, End: filtered.length - 1 }
    if (!(e.key in keys)) return
    e.preventDefault()
    focusOption(keys[e.key]!)
  }

  return (
    <div className="cmp-overlay" onClick={onClose}>
      <div className="md-picker-modal" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="md-picker-title" ref={dialogRef} {...sheetSwipe}>
        <div className="md-picker-header">
          <div id="md-picker-title" className="md-picker-title">Compare with {baseLabel}</div>
          <button type="button" className="md-picker-close" onClick={onClose} aria-label="Close"><IcClose /></button>
        </div>
        <div className="md-picker-top">
          {/* P1: the base mint and the picked ones, each removable here without finding it in the list again. */}
          <ul className="md-picker-chips" aria-label="Mints in the comparison">
            <li className="md-picker-chip base"><span className="md-picker-chip-name">{baseLabel}</span> <small>this mint</small></li>
            {[...selected].map(url => {
              const m = byUrl.get(url)
              const name = m ? mintDisplayName(m, duplicateDisplayNames) : getHostname(url)
              return (
                <li key={url} className="md-picker-chip">
                  <span className="md-picker-chip-name">{name}</span>
                  <button type="button" className="md-picker-chip-x" aria-label={`Remove ${name}`} onClick={() => toggle(url, false)}><IcClose size={10} /></button>
                </li>
              )
            })}
          </ul>
          <div className="md-picker-picks" role="group" aria-label="Quick picks">
            <span className="md-picker-picks-label" aria-hidden="true">Quick picks</span>
            {picks.map(p => (
              <button key={p} type="button" className={`md-picker-pick${activePick === p ? ' active' : ''}`} aria-pressed={activePick === p}
                onClick={() => { setPick(p); setActive(0) }}>
                {QUICK_PICK_LABELS[p]}
              </button>
            ))}
          </div>
          <input
            className="md-picker-search"
            type="text"
            placeholder="Search mints…" aria-label="Search mints"
            value={search}
            onChange={e => setSearch(e.target.value)}
            onKeyDown={e => { if (e.key === 'ArrowDown' && filtered.length > 0) { e.preventDefault(); focusOption(activeIndex) } }}
          />
        </div>
        <div className="md-picker-list">
          {filtered.length > 0 ? (
            <div className="md-picker-options" role="listbox" aria-multiselectable="true" aria-label="Mints to compare" onKeyDown={onListKeyDown}>
              {filtered.map((m, i) => {
                const isChecked = selected.has(m.url)
                const disabled = !isChecked && selected.size >= maxSelect
                return (
                  <button
                    type="button"
                    role="option"
                    key={m.url}
                    ref={el => { optionRefs.current[i] = el }}
                    tabIndex={i === activeIndex ? 0 : -1}
                    aria-selected={isChecked}
                    aria-disabled={disabled || undefined}
                    className={`md-picker-item${isChecked ? ' checked' : ''}${disabled ? ' disabled' : ''}`}
                    onFocus={() => setActive(i)}
                    onClick={() => toggle(m.url, disabled)}
                  >
                    <span className="md-picker-check" aria-hidden="true">{isChecked && '✓'}</span>
                    <MintFavicon url={m.url} name={m.name} iconUrl={m.iconUrl ?? null} size={32} radius={7} />
                    <span className="md-picker-text">
                      <span className="md-picker-name">{mintDisplayName(m, duplicateDisplayNames)}</span>
                      <span className="md-picker-host">{getHostname(m.url)}</span>
                    </span>
                    {typeof m.reliabilityScore === 'number' && (
                      <span className="md-picker-score" style={{ color: reliabilityColor(m.reliabilityScore) }}><span className="sr-only">Reliability Score </span>{m.reliabilityScore}</span>
                    )}
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="md-picker-empty" role="status">No mints match your search.</div>
          )}
        </div>
        <div className="md-picker-footer">
          {/* P2: why the other rows cannot be picked; P5: the button names the result, the same words as the dialog it opens. */}
          <span className="md-picker-note" role="status">{full ? `Up to ${maxSelect}. Remove one to pick another.` : ''}</span>
          <button
            type="button"
            className="md-picker-confirm"
            disabled={selected.size === 0}
            onClick={() => onConfirm([...selected])}
          >
            {selected.size === 0 ? 'Compare' : `Compare ${selected.size + 1} mints`}
          </button>
        </div>
      </div>
    </div>
  )
}

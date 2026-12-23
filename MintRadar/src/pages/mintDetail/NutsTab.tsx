// Mint Detail "NUTs" tab (2026-11-19 redesign, phase 4d): the tracked NUTs in groups, Fees and limits, and what works with
// this mint. All data is computed by MintDetail and passed in; this component holds no state.
import type { ComponentProps } from 'react'
import { Ban, Check, ChevronDown, Minus } from 'lucide-react'
import { MintFeesLimits } from '@/components/mint/MintFeesLimits'
import { TRACKED_NUTS } from '@/constants/nuts'
import { clickableProps } from '@/utils/clickableProps'
import { NUT_GROUPS } from './nutCatalog'

/** The NUTs nutzaps (NIP-61) rely on. */
const NUTZAP_NUTS = ['NUT-07', 'NUT-10', 'NUT-11', 'NUT-12'] as const

export interface NutsTabProps {
  /** Props for the Fees & limits panel; null while the mint is not in the known-mints list (panel hidden). */
  feesLimits: ComponentProps<typeof MintFeesLimits> | null
  supportsBackupRestore: boolean
  /** Tracked NUTs the mint declares as supported and has not switched off. */
  supportedNuts: string[]
  /** Tracked NUTs the mint declares but switched off (NUT-04/05 `disabled: true`, live /v1/info else the stored one). */
  disabledNuts: string[]
  onSelectNut: (nut: string) => void
  /** From the mint's /v1/info (live, else the stored copy): NUT-21 / NUT-22 declared, NUT-29 max_batch_size, the top-level
   *  max_array_length (stored by the prober). Rows of "What works with this mint" since 2026-12-13. */
  extras: { auth: { clear: boolean; blind: boolean }; batchMax: number | null; maxArrayLength: number | null }
  /** D7 (report 2026-12-20): the median number of tracked NUTs among the online mints; null when the list is small or not loaded. */
  networkMedian?: number | null
}

export function NutsTab({ feesLimits, supportsBackupRestore, supportedNuts, disabledNuts, onSelectNut, extras, networkMedian = null }: NutsTabProps) {
  // 2026-11-19 redesign (phase 4d): the tracked NUTs in groups with one plain sentence each, Fees and limits and
  // "What works with this mint" (the NUTs as things a user knows) beside them. No verdict words.
  const state = (nut: string): 'nut-disabled' | 'supported' | 'unsupported' =>
    disabledNuts.includes(nut) ? 'nut-disabled' : supportedNuts.includes(nut) ? 'supported' : 'unsupported'
  const has = (nut: string) => state(nut) === 'supported'
  // D7: the tracked NUTs this mint does not offer, with the catalogue's name for each.
  const missingNuts = NUT_GROUPS.flatMap(g => g.nuts).filter(n => state(n.nut) === 'unsupported').sort((a, b) => a.nut.localeCompare(b.nut))
  const nutzapMissing = NUTZAP_NUTS.filter(n => !has(n))
  // Login (NUT-21 clear auth, NUT-22 blind auth): what is declared, named in the "No" text.
  const authNuts = [extras.auth.clear && 'NUT-21', extras.auth.blind && 'NUT-22'].filter(Boolean) as string[]
  // tone: 'yes' (a check), 'no' (muted), 'warn' (amber: login required), 'fact' (a plain number). One list, every row in the
  // same form (D3, owner-approved 2026-12-22): what a user can do on the left, on the right only the NUT behind it and a
  // check; the green sentences repeated the label. "No" keeps its reason.
  const works: Array<{ label: string; tone: 'yes' | 'no' | 'warn' | 'fact'; text: string }> = [
    { label: 'Nutzaps (NIP-61)', tone: nutzapMissing.length === 0 ? 'yes' : 'no', text: nutzapMissing.length === 0 ? 'NUT-07, 10, 11, 12' : `No, ${nutzapMissing.join(', ')} missing` },
    { label: 'Restore from seed', tone: supportsBackupRestore ? 'yes' : 'no', text: supportsBackupRestore ? 'NUT-09' : 'No, keep your own token backups' },
    { label: 'Live updates', tone: has('NUT-17') ? 'yes' : 'no', text: has('NUT-17') ? 'NUT-17' : 'No, wallets ask the mint again' },
    { label: 'Pay one invoice from several mints', tone: has('NUT-15') ? 'yes' : 'no', text: has('NUT-15') ? 'NUT-15' : 'No' },
    { label: 'Use without an account', tone: authNuts.length === 0 ? 'yes' : 'warn', text: authNuts.length === 0 ? 'no login' : `No, login required (${authNuts.join(', ')})` },
    { label: 'Safe retry after a dropped connection', tone: has('NUT-19') ? 'yes' : 'no', text: has('NUT-19') ? 'NUT-19' : 'No' },
    { label: 'Mint several payments at once', tone: has('NUT-29') ? 'yes' : 'no', text: has('NUT-29') ? (extras.batchMax !== null ? `up to ${extras.batchMax.toLocaleString('en-US')} · NUT-29` : 'NUT-29') : 'No' },
    // Not a NUT: the /v1/info max_array_length, so a plain number and no check.
    { label: 'Coins per request', tone: 'fact', text: extras.maxArrayLength !== null ? `up to ${extras.maxArrayLength.toLocaleString('en-US')}` : 'not declared' },
  ]
  // NU1 (owner-approved review 2026-12-16): the answer for a user first ("What works with this mint"), then the tracked NUTs
  // as one line of chips (a NUT that is missing or switched off stands out in its own colour), the one-sentence description
  // of each NUT behind "What each NUT does" (closed at every width, owner's call). Fees and limits on the right.
  const notOn = TRACKED_NUTS.filter(n => state(n) !== 'supported')
  return (
    <div className="md-nuts">
      <div className="md-nuts-main">
        <section className="md-panel md-nuts-works" aria-labelledby="md-works-title">
          <h2 id="md-works-title" className="md-panel-title">What works with this mint</h2>
          <dl className="md-works">
            {works.map(w => (
              <div key={w.label} className="md-info-row">
                <dt className="md-info-label">{w.label}</dt>
                <dd className={`md-info-value md-works-${w.tone}`}>
                  {w.tone === 'yes' && <span className="sr-only">Yes, </span>}{w.text}
                  {w.tone === 'yes' && <Check size={16} aria-hidden="true" />}
                </dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="md-panel md-nuts-features" aria-labelledby="md-nuts-title">
          <div className="md-panel-h">
            <div>
              <h2 id="md-nuts-title" className="md-panel-title">Supported NUTs</h2>
              {/* Owner, 2026-11-28: only the count; the source and the switched-off rows are in the list itself. */}
              <p className="md-panel-sub nut-summary-line">
                {notOn.length === 0
                  ? <>All <strong>{TRACKED_NUTS.length}</strong> NUTs we track</>
                  : <><strong>{supportedNuts.length}</strong> of the {TRACKED_NUTS.length} NUTs we track</>}
                {networkMedian !== null && <span className="nut-median" data-testid="nut-network-median"> · network median {networkMedian}</span>}
              </p>
              {missingNuts.length > 0 && (
                <p className="md-panel-sub nut-missing-line" data-testid="nut-missing">
                  Missing: {missingNuts.map(m => `${m.nut} (${m.name})`).join(', ')}.
                </p>
              )}
            </div>
          </div>
          {/* Supported NUTs first, the missing and disabled ones last (owner 2026-12-20). */}
          <div className="nut-chips" data-testid="nut-chips">
            {NUT_GROUPS.flatMap(g => g.nuts).slice().sort((a, b) => (state(a.nut) === 'supported' ? 0 : 1) - (state(b.nut) === 'supported' ? 0 : 1) || a.nut.localeCompare(b.nut)).map(({ nut, name }) => {
              const s = state(nut)
              return (
                <button key={nut} type="button" className={`nut-chip ${s}`} onClick={() => onSelectNut(nut)}
                  aria-label={`${nut} ${name}: ${s === 'supported' ? 'supported' : s === 'nut-disabled' ? 'disabled by operator' : 'not supported'}`}>
                  {s === 'nut-disabled' ? <Ban size={12} aria-hidden="true" /> : s === 'unsupported' ? <Minus size={12} aria-hidden="true" /> : null}
                  {nut}
                </button>
              )
            })}
          </div>
          {/* Opening the list scrolls it into view (owner 2026-12-16: the page stayed put, the rows opened below the fold). */}
          <details className="nut-describe" onToggle={e => {
            const d = e.currentTarget
            if (!d.open) return
            const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
            requestAnimationFrame(() => d.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' }))
          }}>
            <summary className="disclosure-row"><span>What each NUT does</span><ChevronDown size={16} aria-hidden="true" className="disclosure-chev" /></summary>
            {NUT_GROUPS.map(g => (
              <div key={g.title} className="nut-group">
                <h3 className="nut-group-title">{g.title}</h3>
                {g.nuts.map(({ nut, name, line }) => {
                  const s = state(nut)
                  // No aria-label (A2, review 2026-11-27): it replaced the row's text, so a screen reader never heard
                  // "Supported" / "Not supported". The name is the text: NUT, name, line and state.
                  return (
                    <div key={nut} className={`nut-card nut-row ${s}`} {...clickableProps(() => onSelectNut(nut))}>
                      <span className="nut-tag">{nut}</span>
                      <span className="nut-row-name"><b>{name}</b><span>{line}</span></span>
                      <span className={`nut-row-state ${s}`}>
                        {s === 'supported' ? <Check size={14} aria-hidden="true" /> : s === 'nut-disabled' ? <Ban size={14} aria-hidden="true" /> : <Minus size={14} aria-hidden="true" />}
                        {s === 'supported' ? 'Supported' : s === 'nut-disabled' ? 'Disabled by operator' : 'Not supported'}
                      </span>
                    </div>
                  )
                })}
              </div>
            ))}
          </details>
        </section>
      </div>
      <div className="md-nuts-side">
        {feesLimits && <MintFeesLimits {...feesLimits} />}
      </div>
    </div>
  )
}

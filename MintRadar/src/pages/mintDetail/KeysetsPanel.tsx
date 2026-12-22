// The Keysets panel of the Mint Detail Overview (moved out of MintDetail.tsx on 2026-12-15, no change): the live keysets,
// or the last known ones of a mint that is not online, active first, inactive folded.
import type { Dispatch, SetStateAction } from 'react'
import { Copy, Check } from 'lucide-react'
import { InfoTooltip } from '@/components/InfoTooltip'
import { PendingTag } from '@/components/mint/ChangeDate'
import { keysetDates, keysetPending } from '@/utils/changeDates'
import { keysetExpiry } from '@/utils/keysetExpiry'
import { keysetFeeText } from '@/utils/mintProbeDisplay'
import { keysetIdVersion, type KeysetIdVersion } from '@/utils/keysetVersion'
import { formatDate } from '@/utils/formatDate'
import { KEYSETS_HINT, KEYSET_FEE_TEXT, KEYSET_V1_TEXT, KEYSET_V2_TEXT, KEYSET_V3_TEXT, KEYSET_LEGACY_TEXT } from '@/utils/tooltipTexts'
import { type MintKeyset } from '@/core/mint/api'
import { type MintChangesData } from '@/utils/mintChangeLog'

/** The tooltip of a keyset's version chip (2026-12-13; v3 keeps its text from 2026-12-07). */
const KEYSET_VERSION_TEXT: Record<KeysetIdVersion, string> = { v1: KEYSET_V1_TEXT, v2: KEYSET_V2_TEXT, v3: KEYSET_V3_TEXT, legacy: KEYSET_LEGACY_TEXT }

interface KeysetsPanelProps {
  url: string
  lastKnownKeysets: MintKeyset[] | null
  liveKeysets: MintKeyset[] | null
  lastKeysetsCheckedAt: string | null | undefined
  mintChanges: MintChangesData | undefined
  now: number
  copiedContact: string | null
  setCopiedContact: Dispatch<SetStateAction<string | null>>
  /** Keyed by mint (like the review pager), so another mint starts folded; kept in MintDetail across tab switches. */
  keysetsExpandedFor: string | null
  setKeysetsExpandedFor: Dispatch<SetStateAction<string | null>>
}

export function KeysetsPanel({ url, lastKnownKeysets, liveKeysets, lastKeysetsCheckedAt, mintChanges, now, copiedContact, setCopiedContact, keysetsExpandedFor, setKeysetsExpandedFor }: KeysetsPanelProps) {
    const lastKnown = lastKnownKeysets
    const rawKeysets = lastKnown ?? liveKeysets
    // Active keysets first, inactive below; the order inside each group is the mint's own (display only, the data is untouched).
    const keysets = rawKeysets ? [...rawKeysets.filter(k => k.active), ...rawKeysets.filter(k => !k.active)] : rawKeysets
    // Only the active keysets show by default. A mint with no active keyset or with a single keyset shows everything and has no button.
    const activeCount = keysets ? keysets.filter(k => k.active).length : 0
    const hiddenCount = keysets && keysets.length > 1 && activeCount > 0 ? keysets.length - activeCount : 0
    const keysetsExpanded = keysetsExpandedFor === url
    const shownKeysets = keysets && hiddenCount > 0 && !keysetsExpanded ? keysets.slice(0, activeCount) : keysets
    return (
      <div className="md-panel">
        {/* X5 (review 2026-12-19): what a keyset is sits behind the ⓘ, not as two permanent lines. */}
        <div className="md-panel-title md-title-tip">Keysets<InfoTooltip iconSize={13} width={240} about="Keysets" text={KEYSETS_HINT} /></div>
        {lastKnown && <div className="md-panel-hint">from the last successful check on {formatDate(lastKeysetsCheckedAt)}</div>}
        {!keysets || keysets.length === 0 ? (
          <div style={{fontSize:13,color:'var(--text3)',fontFamily:'var(--font-body)'}}>Keyset data not available.</div>
        ) : (
          <div className="md-keyset-list">
            {/* One keyset (variant A of the 2026-11-27 keyset mockup, owner): line 1 the unit with a state dot (filled =
                active, ring = inactive; the word is there for screen readers) and the input fee in words; line 2 the id to
                copy and the period / expiry. It used to say "Active" twice and "free" without saying what was free. */}
            {shownKeysets?.map(ks => (
              <div key={ks.id} className={`md-keyset-row${ks.active ? '' : ' is-inactive'}`}>
                <div className="md-ks-top">
                  <span className={`md-ks-dot${ks.active ? ' is-on' : ''}`} aria-hidden="true" />
                  <span className="md-ks-unit">{ks.unit}</span>
                  <span className="sr-only">{ks.active ? 'Active' : 'Inactive'}</span>
                  {(() => {
                    // The NUT-02 id version of every keyset (2026-12-13; only v3 had a chip before), its meaning in the tooltip.
                    const v = keysetIdVersion(ks.id)
                    return v && (
                      <InfoTooltip text={KEYSET_VERSION_TEXT[v]} width={240} className="md-ks-v3-tip"><span className="md-ks-v3" data-testid="keyset-version-chip">{v}</span></InfoTooltip>
                    )
                  })()}
                  {typeof ks.input_fee_ppk === 'number' && (
                    <InfoTooltip text={KEYSET_FEE_TEXT} width={200} className="md-keyset-fee-tip"><span className="md-ks-fee">{keysetFeeText(ks.input_fee_ppk, ks.unit)}</span></InfoTooltip>
                  )}
                </div>
                <div className="md-ks-bot">
                  <span className="md-keyset-id">{ks.id.slice(0, 8)}…{ks.id.slice(-8)}</span>
                  <button
                    onClick={() => {
                      void navigator.clipboard.writeText(ks.id)
                      setCopiedContact(`keyset-${ks.id}`)
                      setTimeout(() => setCopiedContact(null), 2000)
                    }}
                    style={{
                      background: 'none', border: 'none', cursor: 'pointer',
                      color: copiedContact === `keyset-${ks.id}` ? 'var(--accent)' : 'var(--text3)',
                      padding: '2px 4px', display: 'flex', flexShrink: 0,
                    }}
                    className="md-copy-icon"
                    title="Copy full keyset ID"
                    aria-label="Copy full keyset ID"
                  >
                    {copiedContact === `keyset-${ks.id}` ? <Check size={13} /> : <Copy size={13} />}
                  </button>
                  {(() => {
                    const d = keysetDates(ks.id, ks.active, mintChanges, now)
                    const p = keysetPending(ks.id, mintChanges, now)
                    // Only when the mint states a final expiry; highlighted under 30 days or once past.
                    const x = keysetExpiry(ks.final_expiry, now)
                    if (!d && !p && !x) return null
                    return (
                      <div className="md-keyset-dates" data-testid="keyset-dates">
                        {/* The dot already says the state: "since 20 Oct", not "Active since 20 Oct"; a keyset already inactive when first
                            seen reads "inactive by 20 Oct" (the title keeps the full sentence). */}
                        {d && <span className="md-chg-date" title={d.title}>{d.text.replace(/^Active since /, 'since ').replace(/^inactive, first seen inactive /, 'inactive by ')}</span>}
                        {x && <span className={`md-chg-date md-keyset-expiry${x.soon ? ' md-keyset-expiry--soon' : ''}`} data-testid="keyset-expiry" title={x.title}>{x.text.charAt(0).toLowerCase() + x.text.slice(1)}</span>}
                        {p && <PendingTag mark={p} />}
                      </div>
                    )
                  })()}
                </div>
              </div>
            ))}
            {hiddenCount > 0 && (
              <button type="button" className="md-keysets-toggle" aria-expanded={keysetsExpanded} onClick={() => setKeysetsExpandedFor(keysetsExpanded ? null : url)}>
                {keysetsExpanded ? 'Show fewer' : `Show ${hiddenCount} inactive ${hiddenCount === 1 ? 'keyset' : 'keysets'}`}
              </button>
            )}
          </div>
        )}
      </div>
    )
}

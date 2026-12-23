import type { KnownMint } from '@/hooks/useKnownMints'
import { IcClose } from '@/components/IcClose'
import { NutDescription, NutSpecLink } from '@/components/NutSpec'
import { nutOfferBreakdown } from '@/utils/nutFilters'
import { NUT_DESCRIPTIONS, type NutConfig } from './nutCatalog'
import { useSheetSwipe } from '@/hooks/useSheetSwipe'

/** ['Spent coin detection', 'Batch checking'] as "Spent coin detection, batch checking." (abbreviations keep their capitals). */
function featureSentence(features: readonly string[]): string {
  return features.map((f, i) => (i === 0 || /^[A-Z0-9-]{2,}/.test(f) ? f : f.charAt(0).toLowerCase() + f.slice(1))).join(', ') + '.'
}

/** The NUT dialog of Mint Detail (moved out of MintDetail.tsx on 2026-12-10, unchanged). `rawNutConfigOf` reads the
 *  NUT's entry from the live probe, else from the mint list. */
export function NutModal({ selectedNut, supportedNuts, disabledNuts, nutsDeclared, rawNutConfigOf, knownMintsData, dialogRef, onClose }: {
  selectedNut: string
  supportedNuts: readonly string[]
  disabledNuts: readonly string[]
  nutsDeclared: Record<string, unknown> | null
  rawNutConfigOf: (nutKey: string) => unknown
  knownMintsData: KnownMint[] | undefined
  dialogRef: (dialog: HTMLElement | null) => void
  onClose: () => void
}) {
  const sheetSwipe = useSheetSwipe(onClose) // S7 (UI/UX review 2026-12-16): a bottom sheet on phones, pulled down to close
  const meta = NUT_DESCRIPTIONS[selectedNut]
  const supported = supportedNuts.includes(selectedNut)
  const nutKey = parseInt(selectedNut.slice(4), 10).toString()
  const rawNutConfig = rawNutConfigOf(nutKey)
  const nutConfig = (rawNutConfig !== null && typeof rawNutConfig === 'object') ? rawNutConfig as NutConfig : null
  const isNutDisabled = disabledNuts.includes(selectedNut)
  // How many online mints offer this NUT: the same client list and the same rule as the Stats NUT coverage modal.
  const offerCounts = knownMintsData ? nutOfferBreakdown(knownMintsData, nutKey) : null
  // Not supported: say which of the two plain facts it is (absent vs. listed with `supported: false`); unknown while no data.
  const declaredEntry = nutsDeclared?.[nutKey]
  const stateFact = supported || isNutDisabled || nutsDeclared == null ? null
    : declaredEntry != null ? 'Listed, marked unsupported by this mint' : 'Not listed by this mint'
  return (
    <div className="nm-overlay" onClick={onClose}>
      <div
        className="nm"
        onClick={e => e.stopPropagation()}
        role="dialog" aria-modal="true" aria-labelledby="nut-modal-title" ref={dialogRef} {...sheetSwipe}
      >
        <div className="nm-head">
          <div className="nm-heading">
            <div id="nut-modal-title" className="nm-title">{meta?.short ?? selectedNut}</div>
            <div className="nm-code">{selectedNut}</div>
          </div>
          <span className={`nm-status ${isNutDisabled ? 'disabled' : supported ? 'ok' : 'off'}`}>
            {isNutDisabled ? '⊘ Disabled by operator' : supported ? '✓ Supported' : '– Not supported'}
          </span>
          <button type="button" className="rv-modal-close" onClick={onClose} aria-label="Close"><IcClose /></button>
        </div>

        <NutDescription nut={selectedNut} />
        {stateFact && <p className="nm-text nm-fact">{stateFact}</p>}
        {offerCounts && offerCounts.online > 0 && (
          <p className="nm-text nm-fact">Offered by {offerCounts.offering.length} of {offerCounts.online} online mint{offerCounts.online !== 1 ? 's' : ''}.</p>
        )}

        {meta?.features && (
          <div className="nm-sec">
            <div className="nm-sec-label">What this NUT covers</div>
            {/* X4 (2026-12-22): a plain sentence; the bordered words looked like buttons. */}
            <p className="nm-text">{featureSentence(meta.features)}</p>
          </div>
        )}

        {meta?.useCase && (
          <div className="nm-sec">
            <div className="nm-sec-label">Use case</div>
            <p className="nm-text">{meta.useCase}</p>
          </div>
        )}

        {nutConfig?.methods && nutConfig.methods.length > 0 && (
          <div className="nm-sec">
            <div className="nm-sec-label">Limits</div>
            {nutConfig.methods.map((m, i) => (
              <div key={i} className="nm-limit">
                <span className="nm-limit-method">{m.method} / {m.unit}</span>
                <span className="nm-limit-range">
                  {m.min_amount == null && m.max_amount == null ? 'No limits specified' : (<>
                    {m.min_amount != null ? m.min_amount.toLocaleString() : '—'}
                    {' – '}
                    {m.max_amount != null ? m.max_amount.toLocaleString() : '—'}
                  </>)}
                </span>
              </div>
            ))}
          </div>
        )}

        <NutSpecLink nut={selectedNut} />
      </div>
    </div>
  )
}

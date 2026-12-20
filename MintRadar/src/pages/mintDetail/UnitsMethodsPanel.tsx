// "Units and methods" on the Mint Detail Overview (moved out of MintDetail.tsx on 2026-12-15, no change).
import { sortUnits } from '@/utils/sortUnits'
import { methodNames, METHODS_DISABLED, METHODS_NONE } from '@/utils/compareMethods'
import { InfoTooltip } from '@/components/InfoTooltip'
import { PAYMENT_METHOD_MEANING } from '@/utils/feesLimits'
import { type KnownMint } from '@/hooks/useKnownMints'

export function UnitsMethodsPanel({ knownMint, nut4Disabled, nut5Disabled, onOpenNuts }: {
  knownMint: KnownMint & { units: string[] }
  nut4Disabled: boolean
  nut5Disabled: boolean
  onOpenNuts: () => void
}) {
  return (
    <section className="md-panel md-um-panel md-um-panel-methods" aria-labelledby="md-um-title">
      <h2 id="md-um-title" className="md-panel-title">Units and methods</h2>
      {/* One row per unit: what you can deposit with (NUT-04) and withdraw with (NUT-05), as the mint declares it. Method
          names as the mint states them, one per line (bolt11, not "Lightning"; 2026-12-13); the name's tooltip says what it is. */}
      <table className="md-methods-table">
        <thead>
          <tr><th scope="col">Unit</th><th scope="col">Mint (deposit)</th><th scope="col">Melt (withdraw)</th></tr>
        </thead>
        <tbody>
          {sortUnits(knownMint.units).map(unit => {
            const cell = (list: typeof knownMint.mintMethods, off: boolean) => {
              if (off) return <span className="md-methods-disabled">{METHODS_DISABLED}</span>
              const names = methodNames((list ?? []).filter(m => m.unit === unit))
              return names.length === 0
                ? <span className="md-methods-none">{METHODS_NONE}</span>
                : <span className="md-methods-list">{names.map(n => {
                    // X6 (review 2026-12-19): what a method is ("Lightning invoice") opens from the name; no legend line.
                    const meaning = PAYMENT_METHOD_MEANING[n.toLowerCase()]
                    const code = <code className="md-method-name md-method-line">{n}</code>
                    return meaning ? <InfoTooltip key={n} width={200} about={n} text={meaning}>{code}</InfoTooltip> : <span key={n}>{code}</span>
                  })}</span>
            }
            return (
              <tr key={unit}>
                <th scope="row"><span className="unit-badge">{unit.toUpperCase()}</span></th>
                <td>{cell(knownMint.mintMethods, nut4Disabled)}</td>
                <td>{cell(knownMint.meltMethods, nut5Disabled)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="md-panel-hint">Limits and fees are on the <button type="button" className="md-strip-link" onClick={onOpenNuts}>NUTs tab</button>.</p>
    </section>
  )
}

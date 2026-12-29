// "Deposits and withdrawals": methods, limits per payment and the input fee in one place on the Overview.
import { InfoTooltip } from '@/components/InfoTooltip'
import { feesView, methodLimitTable, PAYMENT_METHOD_MEANING, SWITCHED_OFF, NO_INPUT_FEE } from '@/utils/feesLimits'
import { FEE_PER_COIN_TEXT } from '@/utils/tooltipTexts'
import { sortUnits } from '@/utils/sortUnits'
import type { FeeKeysetLike } from '@/utils/feeExamples'
import type { KnownMint } from '@/hooks/useKnownMints'

export function DepositsPanel({ knownMint, keysets, disabled, onOpenNuts }: {
  knownMint: KnownMint
  keysets: readonly FeeKeysetLike[] | null
  disabled: { mint: boolean; melt: boolean }
  onOpenNuts: () => void
}) {
  const rows = methodLimitTable(knownMint.mintMethods, knownMint.meltMethods, disabled)
  const fees = feesView(keysets)
  // Units the methods do not name (a mint can declare units and no methods): said on a line of their own.
  const named = new Set(rows.flatMap(r => r.units))
  const otherUnits = sortUnits(knownMint.units ?? []).map(u => u.toLowerCase()).filter(u => !named.has(u))
  if (rows.length === 0 && otherUnits.length === 0) return null
  const cell = (v: string) => v === SWITCHED_OFF ? <span className="md-methods-disabled">Switched off</span> : v
  return (
    <section className="md-panel md-dep" data-testid="md-deposits" aria-labelledby="md-dep-title">
      <div className="md-dep-head">
        <h2 id="md-dep-title" className="md-panel-title">Deposits and withdrawals</h2>
        <button type="button" className="md-strip-link" onClick={onOpenNuts}>Fee details</button>
      </div>
      {rows.length > 0 && <table className="md-dep-table">
        <thead><tr><th scope="col">Method</th><th scope="col">Deposit</th><th scope="col">Withdraw</th></tr></thead>
        <tbody>
          {rows.map(r => {
            const meaning = PAYMENT_METHOD_MEANING[r.method]
            const code = <code className="md-method-name">{r.method}</code>
            return (
              <tr key={r.key}>
                <th scope="row">{meaning ? <InfoTooltip width={200} about={r.method} text={meaning}>{code}</InfoTooltip> : code}<span className="md-dep-unit">{r.units.join(', ')}</span></th>
                <td>{cell(r.deposit)}</td>
                <td>{cell(r.withdrawal)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>}
      {otherUnits.length > 0 && (
        <div className="md-dep-fee"><span className="md-info-label">{rows.length === 0 ? 'Units, no methods declared' : 'Units without a method'}</span><span className="md-dep-units">{otherUnits.join(', ')}</span></div>
      )}
      {fees.rows.map(f => (
        <div key={f.unit} className="md-dep-fee">
          <span className="md-info-label">Input fee{fees.rows.length > 1 ? ` · ${f.unit}` : ''}{f.text !== NO_INPUT_FEE && <InfoTooltip iconSize={12} width={240} about="input fee" text={FEE_PER_COIN_TEXT} />}</span>
          <span>{f.parts ? `${f.parts.rate} per coin` : 'None'}</span>
        </div>
      ))}
    </section>
  )
}

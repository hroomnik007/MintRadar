import { useState } from 'react'
import { InfoTooltip } from '@/components/InfoTooltip'
import { ChangeDate, PendingTag } from '@/components/mint/ChangeDate'
import { feeDates } from '@/utils/changeDates'
import type { MintChangesData } from '@/utils/mintChangeLog'
import type { FeeKeysetLike } from '@/utils/feeExamples'
import { feesView, methodLimitTable, methodLegend, reservedFeeLines, LIMITS_NOTE, NO_INPUT_FEE } from '@/utils/feesLimits'
import { FEE_PER_COIN_TEXT } from '@/utils/tooltipTexts'

type MethodLike = { method: string; unit: string; [key: string]: unknown }

/** The line under a methods table: what each known method there is ("bolt11 = Lightning invoice"); nothing for other methods. */
export function MethodLegend({ methods }: { methods: readonly string[] }) {
  const items = methodLegend(methods)
  if (items.length === 0) return null
  return (
    <p className="md-method-legend" data-testid="method-legend">
      {items.map((it, i) => (
        <span key={it.method}>{i > 0 && ' · '}<code className="md-method-name">{it.method}</code> = {it.meaning}</span>
      ))}
    </p>
  )
}

/**
 * NUTs tab card "Fees and limits": the limits the mint declares in /v1/info as table B (method | unit | deposit | withdrawal,
 * 2026-12-13), then, under a rule, the input fee rate and rounded examples per unit (from the stored keysets). Every number is
 * plain text. No "fetched … ago" footer since 2026-12-13 (owner): the subtitle says where the limits come from.
 */
export function MintFeesLimits({ keysets, keysetsPending, units, mintMethods, meltMethods, disabled, now, changes }: {
  keysets: readonly FeeKeysetLike[] | null | undefined
  /** The keysets have not arrived yet: reserve the height of the final rows instead of showing a state. */
  keysetsPending: boolean
  units: readonly string[] | null | undefined
  mintMethods: readonly MethodLike[] | null | undefined
  meltMethods: readonly MethodLike[] | null | undefined
  disabled: { mint: boolean; melt: boolean }
  now: number
  /** /api/mints/changes of the mint: "since <date>", the fee history and a fee seen once. Without it no dates show. */
  changes?: MintChangesData | null | undefined
}) {
  const [historyOpen, setHistoryOpen] = useState<string | null>(null)
  const fees = feesView(keysets)
  const limits = methodLimitTable(mintMethods, meltMethods, disabled)
  const reserved = reservedFeeLines(units)
  // With the change data known, every fee row gets a dates line ("since" / "unchanged since"): reserve it too while waiting.
  const datesLine = !!changes && (changes.trackingSince !== null || changes.changes.length > 0)
  return (
    <div className={`md-panel md-fees-limits${fees.rows.length > 0 && fees.rows.every(r => !r.parts) ? ' is-free' : ''}`} data-testid="mint-fees-limits">
      <div className="md-fl-head">
        <div>
          {/* NU2 (owner-approved review 2026-12-16): the ⓘ right after the title, as on the other panels (it sat at the far right). */}
          <div className="md-panel-title md-fl-title">Fees and limits <InfoTooltip iconSize={12} width={240} about="Fees and limits" text={LIMITS_NOTE} /></div>
          {limits.length > 0 && <p className="md-panel-sub">Limits per payment, as the mint declares them.</p>}
        </div>
      </div>
      {/* Table B (owner, 2026-12-13): method | unit | deposit | withdrawal, units with the same limits in one row; method
          names as the mint states them (bolt11, not "Lightning"), explained by the legend under the table. */}
      {limits.length === 0 ? (
        <div className="md-info-grid md-info-list" data-testid="mint-limits">
          <div className="md-info-row"><span className="md-info-label">Limits</span><span className="md-info-value">no methods declared</span></div>
        </div>
      ) : (
        <>
          <table className="md-limits-table" data-testid="mint-limits">
            <thead><tr><th scope="col">Method</th><th scope="col">Unit</th><th scope="col" className="n">Deposit (mint)</th><th scope="col" className="n">Withdrawal (melt)</th></tr></thead>
            <tbody>
              {limits.map(r => (
                <tr key={r.key}>
                  <th scope="row"><code className="md-method-name">{r.method}</code></th>
                  <td className="md-limits-unit">{r.units.map((u, i) => <span key={u}>{i > 0 && ' · '}<span className={u.length <= 8 ? 'md-unit-nw' : undefined}>{u}</span></span>)}</td>
                  <td className="n">{r.deposit}</td>
                  <td className="n">{r.withdrawal}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <MethodLegend methods={limits.map(r => r.method)} />
        </>
      )}
      {/* The input fee under the limits, below a rule (2026-12-13: it read like one more row of the limits table). */}
      <div className="md-info-grid md-info-list md-fl-fees" style={keysetsPending ? { minHeight: `calc(var(--md-fl-head-h, 0px) + ${reserved} * (var(--md-fl-row-h)${datesLine ? ' + var(--md-fl-date-h)' : ''}))` } : undefined} data-testid="mint-fees">
        <div className="md-fee-head" aria-hidden="true"><span>Input fee</span><span>Per coin</span><span>You pay</span><span>Last change</span></div>
        {keysetsPending ? (
          <div className="md-info-row"><span className="md-info-label">Checking keysets…</span></div>
        ) : fees.empty ? (
          <div className="md-info-row"><span className="md-info-label">{fees.empty}</span></div>
        ) : fees.rows.map(r => {
          const d = feeDates(r.unit, changes, now)
          const open = historyOpen === r.unit
          return (
            <div className="md-info-row md-fee-row" key={r.unit} data-testid={`fee-row-${r.unit}`}>
              <span className="md-info-label md-info-label-tip">
                Input fee · {r.unit}
                {r.text !== NO_INPUT_FEE && <InfoTooltip iconSize={11} width={240} about={`input fee in ${r.unit}`} text={FEE_PER_COIN_TEXT} />}
              </span>
              <span className="md-info-value">
                <span className="md-fee-rate">{r.parts ? <>{r.parts.rate}<span className="md-fee-narrow"> per coin · </span><span className="md-fee-sub">{r.parts.ppk}</span></> : r.text}</span>
                {r.parts && <span className="md-fee-examples"><span className="md-fee-narrow">You pay (rounded up per payment): </span><span className="md-fee-pay">{r.parts.pay}</span>{' '}<span className="md-fee-sub">{r.parts.coins}</span></span>}
              </span>
              {d && (d.since || d.unchangedSince || d.pending || d.history.length > 0) && (
                <div className="md-fee-dates">
                  {d.since && <ChangeDate prefix="since" mark={d.since} testId="fee-since" />}
                  {d.unchangedSince && <ChangeDate prefix="unchanged since" mark={d.unchangedSince} testId="fee-unchanged" />}
                  {d.pending && <PendingTag mark={d.pending} />}
                  {d.history.length > 0 && (
                    <button type="button" className="md-fee-history-toggle" aria-expanded={open} onClick={() => setHistoryOpen(open ? null : r.unit)}>
                      {open ? 'Hide fee history' : 'Show fee history'}
                    </button>
                  )}
                </div>
              )}
              {d && open && d.history.length > 0 && (
                <ul className="md-fee-history" data-testid="fee-history">
                  {d.history.map((h, i) => <li key={i} title={h.title}>{h.text}</li>)}
                </ul>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

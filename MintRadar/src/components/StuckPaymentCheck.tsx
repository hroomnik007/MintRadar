import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown } from 'lucide-react'
import { InfoTooltip } from '@/components/InfoTooltip'
import { MintCombobox } from '@/components/MintCombobox'
import { CopyTextButton } from '@/components/mint/CopyTextButton'
import type { KnownMint } from '@/hooks/useKnownMints'
import { probeMint } from '@/core/mint/api'
import { QUOTE_ID_STEPS, WALLETS_WITHOUT_QUOTE_ID } from '@/constants/quoteIdHelp'
import { STUCK_PAYMENT_PRIVACY_TEXT } from '@/utils/tooltipTexts'
import { assertProbeableMintUrl } from '@/utils/cashuToken'
import { displayName, mintHostname, mintStatusLabel, normalizeMintUrl, statusDotColor } from '@/utils/mintFormatting'
import { mintStatusWord } from '@/utils/paymentRequest'
import { unavailableHeadline } from '@/utils/unavailableMint'
import { askIsTrackedMint } from '@/utils/mintRequest'
import { startTokenRun, type TokenRun } from '@/utils/tokenRun'
import { revealResult } from '@/utils/revealResult'
import {
  checkMeltQuote, LIGHTNING_WITHDRAWALS_NOTE, lightningWithdrawalsOf, mintUrlFromInput, needsOperator, operatorReport, paymentCheckView, paymentFromWalletRecord, quoteAmountText, quoteIdProblem,
  QUOTE_ID_PROBLEM_TEXT, type PaymentCheck,
} from '@/utils/meltQuoteCheck'

const MINT_URL_ERROR = 'Enter the mint as a public https:// address.'
/** One request; the shared per-request limit of the Token inspector is 10 s, our relay gives a mint 8 s. */
const CHECK_TIMEOUT_MS = 12_000
const MAX_CONTACTS = 5
const MAX_CONTACT_CHARS = 200

interface Contact { method: string; info: string }
interface Outcome {
  check: PaymentCheck
  mintUrl: string
  quoteId: string
  at: number
  /** null while they load. */
  contacts: Contact[] | null
}

/** The contact entries the mint lists (now, or when it last answered). Shown as text: the mint writes them. */
async function loadContacts(mintUrl: string, signal: AbortSignal): Promise<Contact[]> {
  const probe = await probeMint(mintUrl, signal)
  const listed: unknown = probe.info?.contact ?? probe.lastContacts
  if (!Array.isArray(listed)) return []
  return (listed as Partial<Contact>[])
    .filter((c): c is Contact => typeof c?.method === 'string' && typeof c.info === 'string' && c.info !== '')
    .slice(0, MAX_CONTACTS)
    .map(c => ({ method: c.method.slice(0, 30), info: c.info.slice(0, MAX_CONTACT_CHARS) }))
}

const shortened = (text: string): string => (text.length > 36 ? `${text.slice(0, 20)}…${text.slice(-12)}` : text)

function Row({ label, testId, children }: { label: string; testId: string; children: ReactNode }) {
  return (
    <div className="tdt-row" data-testid={testId}>
      <dt className="tdt-label">{label}</dt>
      <dd className="tdt-value">{children}</dd>
    </div>
  )
}

/**
 * Stuck payment check (owner-approved 2026-12-26): asks the mint for the state of one Lightning withdrawal by its quote
 * id and says what to do next. Everything stays in React state. Rules and wording: src/utils/meltQuoteCheck.ts.
 */
export function StuckPaymentCheck({ knownMints, list }: { knownMints: KnownMint[]; list: 'ready' | 'loading' | 'error' }) {
  const id = useId()
  const [mint, setMint] = useState('')
  const [quoteId, setQuoteId] = useState('')
  /** What was read from a pasted wallet record; the field then holds only the id. */
  const [fromRecord, setFromRecord] = useState<'id' | 'id-and-mint' | null>(null)
  const [error, setError] = useState<{ field: 'mint' | 'quote'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const mintRef = useRef<HTMLInputElement | null>(null)
  const quoteRef = useRef<HTMLTextAreaElement | null>(null)
  const resultRef = useRef<HTMLElement | null>(null)
  const run = useRef<TokenRun | null>(null)
  useEffect(() => () => run.current?.cancel(), [])
  // After "Check payment" the page moves to the answer; once per check, not when the contacts arrive. In an effect: right
  // after setOutcome() the answer is not in the page yet, so a frame requested there could find nothing to move to.
  const revealPending = useRef(false)
  useEffect(() => {
    if (!outcome || !revealPending.current) return
    revealPending.current = false
    requestAnimationFrame(() => revealResult(resultRef.current))
  }, [outcome])

  const known = useMemo(() => new Map(knownMints.map(m => [m.url, m] as const)), [knownMints])
  const missing = quoteId.trim() === '' ? 'Paste the payment first.' : mint.trim() === '' ? 'Choose the mint first.' : null
  // Most wallets copy the mint along with the payment. The field is there only for those that do not: a quote ID does
  // not say which mint made it, and asking every mint would show the payment to all of them.
  const mintFound = fromRecord === 'id-and-mint'
  const mintKey = mintFound ? normalizeMintUrl(mint).replace(/\/+$/, '') : ''
  const askMint = !mintFound && (mint.trim() !== '' || quoteIdProblem(quoteId) === null)

  // An edit clears the answer and drops a running check: an answer never stands under other input.
  const clearAnswer = () => {
    run.current?.cancel()
    run.current = null
    setBusy(false)
    setError(null)
    setOutcome(null)
  }

  const quoteEdited = (value: string) => {
    clearAnswer()
    const record = paymentFromWalletRecord(value)
    setQuoteId(record ? record.quoteId : value)
    setFromRecord(record ? (record.mintUrl ? 'id-and-mint' : 'id') : null)
    if (record?.mintUrl) setMint(record.mintUrl)
    else if (mintFound) setMint('') // it belonged to the payment that was here before
  }

  async function check(): Promise<void> {
    const problem = quoteIdProblem(quoteId)
    if (problem === 'empty') { quoteRef.current?.focus(); return }
    clearAnswer()
    if (problem !== null) { setError({ field: 'quote', text: QUOTE_ID_PROBLEM_TEXT[problem] }); return }
    if (mint.trim() === '') { mintRef.current?.focus(); return }
    const mintUrl = mintUrlFromInput(mint)
    try { assertProbeableMintUrl(mintUrl) } catch { setError({ field: 'mint', text: MINT_URL_ERROR }); return }
    const url = normalizeMintUrl(mintUrl).replace(/\/+$/, '')

    const r = startTokenRun(CHECK_TIMEOUT_MS)
    run.current = r
    setBusy(true)
    let result: PaymentCheck
    let tracked = known.has(url)
    try {
      // While the list is missing our server says whether the mint is tracked, so a tracked mint never sees the visitor.
      if (!tracked && list !== 'ready') tracked = await askIsTrackedMint(url, r.signal)
      result = await checkMeltQuote(url, quoteId, tracked, r.signal)
    } catch {
      if (!r.timedOut) return // edited or left the page
      result = { kind: 'unreachable' }
    } finally {
      r.finish()
    }
    if (run.current !== r) return
    const askContacts = tracked && needsOperator(result)
    setBusy(false)
    revealPending.current = true
    setOutcome({ check: result, mintUrl: url, quoteId, at: Date.now(), contacts: askContacts ? null : [] })
    if (!askContacts) return
    const c = startTokenRun()
    run.current = c
    const contacts = await loadContacts(url, c.signal).catch((): Contact[] => [])
    c.finish()
    if (run.current === c) setOutcome(o => (o ? { ...o, contacts } : o))
  }

  const view = outcome ? paymentCheckView(outcome.check) : null
  const quote = outcome && 'quote' in outcome.check ? outcome.check.quote : null
  const amount = quote ? quoteAmountText(quote) : null
  const mintInfo = outcome ? known.get(outcome.mintUrl) ?? null : null
  const proven = outcome?.check.kind === 'paid' && outcome.check.proof === 'match'
  const operator = outcome !== null && needsOperator(outcome.check)
  const withdrawals = lightningWithdrawalsOf(mintInfo)

  return (
    <div className="tool-card" data-testid="stuck-payment-check">
      <div className="tool-header">
        <div className="tool-title">Stuck payment check<InfoTooltip label="Where the quote ID goes" text={STUCK_PAYMENT_PRIVACY_TEXT} iconSize={13} width={260} /></div>
        <div className="tool-subtitle">Ask the mint what happened to your Lightning withdrawal.</div>
      </div>

      <form className="sp-form" noValidate onSubmit={e => { e.preventDefault(); void check() }}>
        <div className="sp-field">
          <label htmlFor={`${id}-quote`}>Payment details or quote ID</label>
          <textarea
            id={`${id}-quote`} ref={quoteRef} className="sp-input sp-paste" rows={1} value={quoteId} autoComplete="off" autoCapitalize="none" spellCheck={false}
            aria-invalid={error?.field === 'quote'} aria-describedby={error?.field === 'quote' ? `${id}-error` : undefined}
            onChange={e => { quoteEdited(e.target.value) }}
            onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit() } }}
          />
          <span className="sr-only" role="status" data-testid="sp-found">
            {mintFound ? 'Found the quote ID and the mint in what you pasted.' : fromRecord === 'id' ? 'Found the quote ID in what you pasted.' : ''}
          </span>
          {mintFound && (
            <div className="sp-mintline" data-testid="sp-mintline">
              <span>Mint: {known.has(mintKey) ? displayName(known.get(mintKey)!) : mintHostname(mint)}</span>
              <button type="button" className="sp-change" onClick={() => { clearAnswer(); setFromRecord('id'); requestAnimationFrame(() => mintRef.current?.focus()) }}>Change</button>
            </div>
          )}
        </div>
        {askMint && (
          <div className="sp-field">
            <label htmlFor={`${id}-mint`}>Mint you paid from</label>
            <MintCombobox
              id={`${id}-mint`} inputRef={mintRef} mints={knownMints} value={mint} placeholder="Choose a mint or enter its address"
              invalid={error?.field === 'mint'} describedBy={error?.field === 'mint' ? `${id}-error` : undefined}
              onChange={value => { clearAnswer(); setMint(value) }}
            />
          </div>
        )}
        <details className="sp-where" data-testid="sp-where">
          <summary className="disclosure-row"><span>Where to find it in your wallet</span><ChevronDown size={16} aria-hidden="true" className="disclosure-chev" /></summary>
          <dl>
            {QUOTE_ID_STEPS.map(w => <div key={w.wallet}><dt>{w.wallet}</dt><dd>{w.steps}</dd></div>)}
          </dl>
          <p>{WALLETS_WITHOUT_QUOTE_ID}</p>
        </details>
        {error && <div className="token-error" id={`${id}-error`} role="alert" data-testid="sp-error">{error.text}</div>}
        <div className="tool-act">
          <button type="submit" className="tool-btn-primary" disabled={busy}>{busy ? 'Asking the mint…' : 'Check payment'}</button>
          {missing && <span className="sp-missing">{missing}</span>}
        </div>
      </form>

      {/* Always in the page, so a screen reader announces the answer. */}
      <div role="status" className="sr-only">{view ? `${view.chip}. ${view.text}${withdrawals ? ` ${LIGHTNING_WITHDRAWALS_NOTE[withdrawals]}` : ''}` : ''}</div>

      {outcome && view && (
        <>
          <section ref={resultRef} className="token-verdict" aria-label="Payment state" data-testid="sp-result">
            {amount && <div className="tvd-top"><span className="tvd-amount" data-testid="sp-amount">{amount}</span></div>}
            <div className="tvd-states">
              <span className={`tvd-chip tvd-chip-${view.tone}`} data-testid="sp-state">{view.chip}</span>
              {proven && <span className="tvd-chip tvd-chip-ok">Proof matches the invoice</span>}
            </div>
            <div className="tvd-sub" data-testid="sp-text">{view.text}</div>
            {withdrawals && <div className="tvd-sub" data-testid="sp-withdrawals">{LIGHTNING_WITHDRAWALS_NOTE[withdrawals]}</div>}
            <div className="sp-actions">
              {proven && quote?.invoice && quote.preimage && (
                <CopyTextButton label="Copy invoice and proof" what="message for the recipient" value={`Invoice: ${quote.invoice}\nProof of payment (preimage): ${quote.preimage}`} />
              )}
              {operator && (
                <CopyTextButton label="Copy message for the operator" what="payment details" value={operatorReport({ mintUrl: outcome.mintUrl, quoteId: outcome.quoteId, check: outcome.check, now: outcome.at })} />
              )}
            </div>
          </section>

          <section className="token-details" aria-labelledby={`${id}-details`} data-testid="sp-details">
            <h3 className="token-details-title" id={`${id}-details`}>Details</h3>
            <dl className="tdt">
              <Row label="Mint" testId="sp-mint">
                {mintInfo ? <Link className="pr-link" to={`/mint/${encodeURIComponent(mintInfo.url)}`}>{displayName(mintInfo)}</Link> : <span>{mintHostname(outcome.mintUrl)}</span>}
                {mintInfo
                  ? (
                    <span className="tdt-sub">
                      <span className="trc-dot" style={{ background: statusDotColor(mintStatusWord(mintInfo)) }} aria-hidden="true" />
                      {mintInfo.online === false
                        ? unavailableHeadline({ since: mintInfo.offlineSince ?? mintInfo.lastOnlineAt, archived: mintInfo.archived === true, now: outcome.at }).text
                        : `${mintStatusLabel('online')} at our last check`}
                    </span>
                  )
                  : list === 'ready' && <span className="tdt-sub">Not tracked by MintRadar.</span>}
              </Row>
              {operator && mintInfo && (
                <Row label="Operator" testId="sp-operator">
                  {outcome.contacts === null
                    ? <span className="tdt-sub">Looking for a contact…</span>
                    : outcome.contacts.length === 0
                      ? <span>We found no contact for this mint. Be careful with strangers who offer help.</span>
                      : outcome.contacts.map((c, i) => <span key={i}>{c.method}: {c.info}</span>)}
                </Row>
              )}
              {quote?.invoice && (
                <Row label="Invoice" testId="sp-invoice">
                  <span className="sp-copyline"><span className="sp-mono">{shortened(quote.invoice)}</span><CopyTextButton label="Copy" what="invoice" value={quote.invoice} /></span>
                  <span className="tdt-sub">Check that it is the one you paid.</span>
                </Row>
              )}
              {proven && quote?.preimage && (
                <Row label="Proof of payment" testId="sp-proof">
                  <span className="sp-copyline"><span className="sp-mono">{shortened(quote.preimage)}</span><CopyTextButton label="Copy" what="proof of payment" value={quote.preimage} /></span>
                </Row>
              )}
            </dl>
          </section>
        </>
      )}
    </div>
  )
}

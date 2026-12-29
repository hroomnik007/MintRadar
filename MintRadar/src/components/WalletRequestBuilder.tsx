import { useId, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Play } from 'lucide-react'
import { Link } from 'react-router-dom'
import { CodeTabs, type CodeTab } from '@/components/CodeTabs'
import { CopyTextButton } from '@/components/mint/CopyTextButton'
import { LoadError } from '@/components/LoadError'
import { NUT_META, TRACKED_NUTS } from '@/constants/nuts'
import { WALLET_API_BASE } from '@/constants/forWalletsPage'
import { SCORE_BAND_HIGH, SCORE_BAND_MODERATE } from '@/utils/methodology'
import {
  buildWalletRequest, walletCurlSnippet, walletFetchSnippet, WALLET_REQUEST_PARAMS,
  type WalletParamName, type WalletRequestValues,
} from '@/utils/walletRequestBuilder'
import './WalletRequestBuilder.css'

// The "Build a request" section of /for-wallets. State lives in React only: no storage, no URL sync. The one request it makes
// is the visitor's own: Run sends the built GET to this site's public API (same origin) and shows the answer (2026-12-29).
// Every value reaches the snippets through buildWalletRequest (utils/walletRequestBuilder.ts), which validates it
// against the real parser's rules and leaves invalid fields out. All values are rendered as text by React.

const UNITS = ['SAT', 'USD', 'EUR'] as const
const METHODS = ['bolt11', 'bolt12', 'onchain'] as const
const INCLUDES = ['facts', 'keysets', 'methods', 'breakdown', 'changes'] as const
const FLAGS = [
  { name: 'includeOffline', label: 'Offline' },
  { name: 'includeArchived', label: 'Archived' },
  { name: 'includeTest', label: 'Test mints' },
  { name: 'includeUnscored', label: 'Unscored' },
] as const

type FlagName = (typeof FLAGS)[number]['name']

interface FormState {
  unit: string // '' = any, otherwise one of UNITS
  minScore: number
  nuts: string[] // NUT numbers as the API writes them ('4', '11')
  method: string
  limit: string
  maxInputFeePpk: string
  eligible: string // '' | 'true' | 'false'
  flags: Record<FlagName, boolean>
  include: string[]
  changedSince: string
}

const INITIAL: FormState = {
  unit: '', minScore: 0, nuts: [], method: '', limit: '', maxInputFeePpk: '', eligible: '',
  flags: { includeOffline: false, includeArchived: false, includeTest: false, includeUnscored: false },
  include: [], changedSince: '',
}

const maxLen = (name: WalletParamName): number | undefined => WALLET_REQUEST_PARAMS.find(p => p.name === name)?.maxLength
// Longest integer the builder reads (7 digits); the same limit as MAX_INTEGER_DIGITS in the data layer.
const INTEGER_MAX_LENGTH = 7

const HINTS = {
  limit: 'How many mints to return, 1 to 200 (default 100).',
  eligible: 'true: online, scored, not a test mint, first seen 14 or more days ago and checked in the last 3 hours. false: only the others.',
  changedSince: 'Only mints whose public data (key, fees, keysets, name, description, message of the day, contacts, version, NUTs, payment methods) changed after this time. Score and status changes are not included. Accepts an ISO 8601 time with Z or an offset, a date, or UNIX seconds.',
} as const

// The starting points. The first one is the quick-start request and what the form opens with.
const PRESETS: readonly { label: string; form: FormState }[] = [
  { label: 'Sat, score 80+', form: { ...INITIAL, unit: 'SAT', minScore: 80 } },
  { label: 'For Nutzaps', form: { ...INITIAL, unit: 'SAT', nuts: ['11', '12'] } },
  { label: 'USD mints', form: { ...INITIAL, unit: 'USD' } },
  { label: 'Every mint', form: { ...INITIAL, limit: '200', flags: { includeOffline: true, includeArchived: true, includeTest: true, includeUnscored: true } } },
]

const RESULT_ROWS = 5

interface ResultRow { url: string; name: string | null; status: string; score: number | null; uptime: number | null }
interface Answer { url: string; count: number; total: number; rows: ResultRow[]; json: string }

const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)
const num = (v: unknown): number | null => (typeof v === 'number' ? v : null)

function toAnswer(url: string, body: unknown): Answer {
  const b = body as { count?: unknown; total?: unknown; mints?: unknown }
  if (!Array.isArray(b.mints)) throw new Error('unexpected answer')
  const mints = b.mints as Record<string, unknown>[]
  return {
    url,
    count: num(b.count) ?? mints.length,
    total: num(b.total) ?? mints.length,
    rows: mints.slice(0, RESULT_ROWS).map(m => ({ url: str(m['url']) ?? '', name: str(m['name']), status: str(m['status']) ?? '', score: num(m['score']), uptime: num(m['uptime30dPct']) })),
    json: JSON.stringify({ ...b, mints: mints.slice(0, 1) }, null, 2),
  }
}

const hostOf = (url: string): string => url.replace(/^https?:\/\//, '')
const bandOf = (score: number | null): string => (score === null ? 'none' : score >= SCORE_BAND_HIGH ? 'high' : score >= SCORE_BAND_MODERATE ? 'mid' : 'low')

const toggle = (list: string[], v: string): string[] => (list.includes(v) ? list.filter(x => x !== v) : [...list, v])

function toValues(s: FormState): WalletRequestValues {
  return {
    unit: s.unit.toLowerCase(),
    minScore: s.minScore > 0 ? String(s.minScore) : '',
    nuts: s.nuts,
    method: s.method,
    limit: s.limit,
    maxInputFeePpk: s.maxInputFeePpk,
    eligible: s.eligible,
    ...s.flags,
    include: s.include,
    changedSince: s.changedSince,
  }
}

/** How many of the "More options" parameters are set (a parameter counts once, valid or not). */
function moreOptionsSet(s: FormState): number {
  return [
    s.maxInputFeePpk.trim() !== '', s.eligible !== '', ...FLAGS.map(f => s.flags[f.name]),
    s.include.length > 0, s.changedSince.trim() !== '',
  ].filter(Boolean).length
}

function Seg({ legend, param, name, value, options, onChange, hint, hintId }: {
  legend: string; param: string; name: string; value: string
  options: readonly { value: string; label: string }[]; onChange: (v: string) => void
  hint?: string; hintId?: string
}) {
  return (
    <fieldset className="wg-field" aria-describedby={hint ? hintId : undefined}>
      <legend className="wg-label">{legend} <code>{param}</code></legend>
      <div className="wg-seg">
        {options.map(o => (
          <label key={o.value} className={`wg-seg-opt${value === o.value ? ' is-active' : ''}`}>
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
      {hint && <p className="wg-hint" id={hintId}>{hint}</p>}
    </fieldset>
  )
}

function Chips({ legend, param, items, selected, onToggle }: {
  legend: string; param: string; items: readonly { value: string; label: string; text?: string }[]; selected: string[]; onToggle: (v: string) => void
}) {
  return (
    <fieldset className="wg-field">
      <legend className="wg-label">{legend} <code>{param}</code></legend>
      <div className="wg-chips">
        {items.map(i => (
          <label key={i.value} className={`wg-chip${selected.includes(i.value) ? ' is-active' : ''}`}>
            <input type="checkbox" value={i.value} {...(i.text ? { 'aria-label': `${i.label} ${i.text}` } : {})} checked={selected.includes(i.value)} onChange={() => onToggle(i.value)} />
            <span>{i.text ? <><b>{i.label.replace('NUT-', '')}</b> {i.text}</> : i.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function WalletRequestBuilder() {
  const uid = useId()
  const [s, setS] = useState<FormState>(PRESETS[0]!.form)
  const [open, setOpen] = useState(false)
  const [pretty, setPretty] = useState(false)
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [phase, setPhase] = useState<'idle' | 'loading' | 'error'>('idle')
  const [tab, setTab] = useState('curl')
  const runId = useRef(0)
  const outRef = useRef<HTMLDivElement>(null)
  const stickyRef = useRef<HTMLDivElement>(null)
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setS(prev => ({ ...prev, [k]: v }))

  const fill = Math.min(100, Math.max(0, Math.round(s.minScore))) // 0..100, the only value that reaches the style
  const request = useMemo(() => buildWalletRequest(toValues(s)), [s])
  const { curl, fetchCode } = useMemo(() => {
    // The URL comes from the builder, which only emits characters the snippets accept; the fallback is the bare request.
    try { return { curl: walletCurlSnippet(request.url, pretty), fetchCode: walletFetchSnippet(request.url) } } catch {
      const bare = `${WALLET_API_BASE}/wallets/mints`
      return { curl: walletCurlSnippet(bare, pretty), fetchCode: walletFetchSnippet(bare) }
    }
  }, [request.url, pretty])

  const errors = useMemo(() => {
    const m = new Map<WalletParamName, string>()
    for (const e of request.errors) m.set(e.field, e.message)
    return m
  }, [request.errors])

  const run = async (): Promise<void> => {
    const id = ++runId.current
    setPhase('loading')
    try {
      const res = await fetch(request.url.slice(new URL(WALLET_API_BASE).origin.length))
      if (!res.ok) throw new Error('bad status')
      const next = toAnswer(request.url, await res.json())
      if (id !== runId.current) return
      setAnswer(next)
      setTab('result')
      setPhase('idle')
    } catch {
      if (id !== runId.current) return
      setPhase('error')
    }
    // Phones: the bar with Run stays at the bottom while the form scrolls, so the answer can be off the screen.
    if (stickyRef.current?.offsetParent) requestAnimationFrame(() => outRef.current?.scrollIntoView({ block: 'start' }))
  }
  const path = request.url.slice(WALLET_API_BASE.length)
  const outdated = answer !== null && answer.url !== request.url
  const runButton = (
    <button type="button" className="wg-run" disabled={phase === 'loading'} onClick={() => { void run() }}>
      <Play size={14} aria-hidden="true" fill="currentColor" /> {phase === 'loading' ? 'Running…' : 'Run'}
    </button>
  )

  const moreSet = moreOptionsSet(s)
  const panelId = `${uid}-more`
  const err = (f: WalletParamName) => errors.get(f)
  const errId = (f: WalletParamName) => `${uid}-err-${f}`
  const invalid = (f: WalletParamName) => (err(f) ? { 'aria-invalid': true as const } : {})
  const describedBy = (f: WalletParamName, hint?: string) => {
    const ids = [hint, err(f) ? errId(f) : undefined].filter(Boolean).join(' ')
    return ids ? { 'aria-describedby': ids } : {}
  }
  const errLine = (f: WalletParamName) => (err(f) ? <p className="wg-error" id={errId(f)}>{err(f)}</p> : null)

  const nutItems = TRACKED_NUTS.map(n => ({ value: String(parseInt(n.slice(4), 10)), label: n, text: NUT_META[n]?.short ?? '' }))
  const presetOf = PRESETS.findIndex(p => JSON.stringify(p.form) === JSON.stringify(s))

  const tabs: CodeTab[] = [
    ...(answer ? [
      {
        id: 'result', label: `Result · ${answer.total}`, name: 'Result',
        content: (
          <>
            <ul className={`wg-result${outdated ? ' is-outdated' : ''}`}>
              {answer.rows.map(r => (
                <li key={r.url}>
                  <span className={`wg-result-score is-${r.status === 'online' ? bandOf(r.score) : 'none'}`}>{r.score ?? '–'}<span className="doc-sr-only"> score</span></span>
                  <span className="wg-result-mint"><b>{r.name ?? hostOf(r.url)}</b><small>{r.status !== 'online' && `${r.status}, `}{hostOf(r.url)}</small></span>
                  <span className="wg-result-up">{r.uptime === null ? '–' : `${r.uptime}%`}<small>30 days</small></span>
                </li>
              ))}
              {answer.count > answer.rows.length && <li className="wg-result-more">{answer.count - answer.rows.length} more in the answer</li>}
              {answer.count === 0 && <li className="wg-result-more">No mint matches.</li>}
            </ul>
            {answer.count < answer.total && <p className="wg-out-note">{answer.total} mints match, the limit returns {answer.count} of them.</p>}
          </>
        ),
      },
      {
        id: 'json', label: 'JSON', name: 'Answer (JSON)', code: answer.json,
        ...(answer.count > 1 ? { footer: <p className="wg-out-note">Shortened to the first of {answer.count} mints.</p> } : {}),
      },
    ] : []),
    {
      id: 'curl', label: 'curl', name: 'Request builder: curl', code: curl,
      footer: (
        <div className="wg-pretty">
          <label className="wg-check">
            <input type="checkbox" checked={pretty} aria-describedby={`${uid}-pretty-hint`} onChange={e => setPretty(e.target.checked)} />
            <span>Pretty-print with jq</span>
          </label>
          <p className="wg-hint" id={`${uid}-pretty-hint`}>Adds <code>| jq .</code> to the curl command. Needs jq installed.</p>
        </div>
      ),
    },
    { id: 'js', label: 'JavaScript', name: 'Request builder: fetch', code: fetchCode },
  ]

  return (
    <div className="wg-builder">
      <div className="wg-presets" role="group" aria-label="Start from">
        <span aria-hidden="true">Start from</span>
        {PRESETS.map((p, i) => (
          <button key={p.label} type="button" aria-pressed={i === presetOf} onClick={() => setS(p.form)}>{p.label}</button>
        ))}
      </div>
      <div className="wg-cols">
        <div className="wg-form">
          <Seg
            legend="Unit" param="unit" name={`${uid}-unit`} value={s.unit}
            options={[{ value: '', label: 'Any' }, ...UNITS.map(u => ({ value: u, label: u }))]}
            onChange={v => set('unit', v)}
          />

          <div className="wg-field wg-score">
            <label className="wg-label" htmlFor={`${uid}-minScore`}>Minimum score <code>minScore</code></label>
            <output className="wg-readout" htmlFor={`${uid}-minScore`}>{s.minScore === 0 ? 'any' : s.minScore}</output>
            <input
              id={`${uid}-minScore`} className="wg-range" type="range" min={0} max={100} step={1} value={s.minScore}
              style={{ '--wg-fill': `${fill}%` } as CSSProperties}
              aria-valuetext={s.minScore === 0 ? 'any' : String(s.minScore)}
              onChange={e => set('minScore', Number(e.target.value))}
            />
          </div>

          <Chips legend="Must support" param="nuts" items={nutItems} selected={s.nuts} onToggle={v => set('nuts', toggle(s.nuts, v))} />

          <Seg
            legend="Payment method" param="method" name={`${uid}-method`} value={s.method}
            options={[{ value: '', label: 'Any' }, ...METHODS.map(m => ({ value: m, label: m }))]}
            onChange={v => set('method', v)}
          />

          <fieldset className="wg-field">
            <legend className="wg-label">Also return</legend>
            <div className="wg-checks">
              {FLAGS.map(f => (
                <label key={f.name} className="wg-check">
                  <input
                    type="checkbox" checked={s.flags[f.name]}
                    onChange={e => setS(prev => ({ ...prev, flags: { ...prev.flags, [f.name]: e.target.checked } }))}
                  />
                  <span>{f.label} <code>{f.name}</code></span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="wg-more">
            <button
              type="button" className="wg-more-btn" aria-expanded={open} aria-controls={panelId}
              onClick={() => setOpen(o => !o)}
            >
              <svg className="wg-chevron" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" focusable="false">
                <path d="M3 5l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>More options</span>
              {moreSet > 0 && <span className="wg-more-count">({moreSet} set)</span>}
            </button>

            <div id={panelId} className="wg-more-panel" hidden={!open}>
              <div className="wg-field">
                <label className="wg-label" htmlFor={`${uid}-limit`}>Max results <code>limit</code></label>
                <input
                  id={`${uid}-limit`} className="wg-input wg-input-short" type="number" inputMode="numeric" min={1} max={200}
                  placeholder="100" value={s.limit} onChange={e => set('limit', e.target.value.slice(0, INTEGER_MAX_LENGTH))}
                  {...invalid('limit')} {...describedBy('limit', `${uid}-limit-hint`)}
                />
                <p className="wg-hint" id={`${uid}-limit-hint`}>{HINTS.limit}</p>
                {errLine('limit')}
              </div>

              <div className="wg-field">
                <label className="wg-label" htmlFor={`${uid}-fee`}>Max input fee <code>maxInputFeePpk</code></label>
                <input
                  id={`${uid}-fee`} className="wg-input wg-input-short" type="number" inputMode="numeric" min={0} max={1000000}
                  placeholder="no limit" value={s.maxInputFeePpk}
                  onChange={e => set('maxInputFeePpk', e.target.value.slice(0, INTEGER_MAX_LENGTH))}
                  {...invalid('maxInputFeePpk')} {...describedBy('maxInputFeePpk')}
                />
                {errLine('maxInputFeePpk')}
              </div>

              <Seg
                legend="Eligible mints" param="eligible" name={`${uid}-eligible`} value={s.eligible}
                hint={HINTS.eligible} hintId={`${uid}-eligible-hint`}
                options={[{ value: '', label: 'Any' }, { value: 'true', label: 'true' }, { value: 'false', label: 'false' }]}
                onChange={v => set('eligible', v)}
              />

              <Chips
                legend="Extra detail per mint" param="include" items={INCLUDES.map(i => ({ value: i, label: i }))}
                selected={s.include} onToggle={v => set('include', toggle(s.include, v))}
              />

              <div className="wg-field">
                <label className="wg-label" htmlFor={`${uid}-since`}>Changed since <code>changedSince</code></label>
                <input
                  id={`${uid}-since`} className="wg-input" type="text" autoComplete="off" spellCheck={false}
                  maxLength={maxLen('changedSince')} value={s.changedSince} onChange={e => set('changedSince', e.target.value)}
                  {...invalid('changedSince')} {...describedBy('changedSince', `${uid}-since-hint`)}
                />
                <p className="wg-hint" id={`${uid}-since-hint`}>{HINTS.changedSince}</p>
                {errLine('changedSince')}
              </div>
            </div>
          </div>

          <button type="button" className="wg-reset" onClick={() => { setS(INITIAL); setOpen(false); setPretty(false) }}>Reset</button>
        </div>

        <div className="wg-out" ref={outRef}>
          <div className="wg-request">
            <p className="wg-url"><span>GET</span> <code>{path}</code></p>
            <div className="wg-actions">
              {runButton}
              <CopyTextButton label="Copy URL" what="the request" value={request.url} />
            </div>
          </div>
          {phase === 'error' && <LoadError message="The request failed." onRetry={() => { void run() }} />}
          {outdated && <p className="wg-out-note" role="status">You changed the request. Run it again to update the result.</p>}
          {request.errors.length > 0 && <p className="wg-out-note">A field with an error is left out of the request.</p>}
          <CodeTabs label="Result and code" tabs={tabs} active={tab} onActive={setTab} />
          <p className="wg-note">This is a single request. To fetch repeatedly, see <Link to={{ hash: '#polling' }}>How often to fetch</Link>.</p>
        </div>
      </div>
      <div className="wg-sticky" ref={stickyRef}><code>{path}</code>{runButton}</div>
    </div>
  )
}

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Bell, ChevronRight, CircleAlert, Gauge, Plus, Wrench } from 'lucide-react'
import { useDocumentMeta } from '@/hooks/useDocumentMeta'
import { ROUTE_META_BY_PATH } from '@/utils/pageMeta'
import { useKnownMints, type KnownMint } from '@/hooks/useKnownMints'
import { displayName, mintHostname, reliabilityScoreColor } from '@/utils/mintFormatting'
import { SCORE_BAND_HIGH, SCORE_BAND_MODERATE } from '@/utils/methodology'
import { mintSuggestions } from '@/utils/mintSuggestions'
import { LoadError, MINT_LIST_ERROR } from '@/components/LoadError'
import { MintCombobox } from '@/components/MintCombobox'
import { MintFavicon } from '@/components/mint/MintFavicon'
import { badgeHtml, badgeImageUrl, badgeMarkdown } from '@/constants/forOperatorsPage'
import { badgeValue, renderBadgeSvg, type BadgeState } from '@/utils/badgeSvg'
import './About.css'
import './DocPage.css'
import './ForOperators.css'

// For mint operators (owner 2026-12-15, review N2; layout approved 2026-12-29): the operator's mint with what we show
// about it and the badge for its website, and beside it the other things an operator can do here. Deliberately no "how to
// raise your score" steps (N1 declined). The badge image itself is GET /api/badge (backend/src/badge.ts).

const REPO_ISSUES = 'https://github.com/hroomnik007/MintRadar/issues'
const FEEDBACK_MS = 2000
const band = (s: number) => (s >= SCORE_BAND_HIGH ? 'High' : s >= SCORE_BAND_MODERATE ? 'Moderate' : 'Low')

const EXAMPLES: { state: BadgeState; note: string }[] = [
  { state: { kind: 'score', score: 92 }, note: `${SCORE_BAND_HIGH} and more` },
  { state: { kind: 'score', score: 64 }, note: `${SCORE_BAND_MODERATE} to ${SCORE_BAND_HIGH - 1}` },
  { state: { kind: 'score', score: 28 }, note: `below ${SCORE_BAND_MODERATE}` },
  { state: { kind: 'offline' }, note: 'last check failed' },
  { state: { kind: 'pending' }, note: 'new, no score yet' },
]

function CopyCode({ html, markdown }: { html: string; markdown: string }) {
  const [format, setFormat] = useState<'HTML' | 'Markdown'>('HTML')
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const code = format === 'HTML' ? html : markdown
  const copy = async () => {
    if (timer.current) clearTimeout(timer.current)
    try { await navigator.clipboard.writeText(code); setState('copied') } catch { setState('failed') }
    timer.current = setTimeout(() => { setState('idle') }, FEEDBACK_MS)
  }
  return (
    <div className="ops-code">
      <div className="ops-code-head">
        <span className="ops-label">Code for your website</span>
        <div className="ops-seg" role="group" aria-label="Code format">
          {(['HTML', 'Markdown'] as const).map(f => (
            <button key={f} type="button" aria-pressed={format === f} className={format === f ? 'on' : ''} onClick={() => { setFormat(f); setState('idle') }}>{f}</button>
          ))}
        </div>
      </div>
      <pre className="ops-pre" tabIndex={0} aria-label={`Badge ${format}`}><code>{code}</code></pre>
      <button type="button" className="ops-copy" onClick={() => { void copy() }}>{state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : 'Copy code'}</button>
      <span className="doc-sr-only" role="status">{state === 'copied' ? 'Copied to the clipboard' : state === 'failed' ? 'Copy failed' : ''}</span>
    </div>
  )
}

function MintSummary({ mint, onChange }: { mint: KnownMint; onChange: () => void }) {
  const score = mint.reliabilityScore ?? null
  return (
    <div className="ops-mint">
      <div className="ops-mint-top">
        <MintFavicon url={mint.url} name={mint.name} iconUrl={mint.iconUrl} size={44} radius={10} />
        <div className="ops-mint-id"><strong>{displayName(mint)}</strong><span>{mintHostname(mint.url)}</span></div>
        <button type="button" className="ops-change" onClick={onChange}>Change</button>
      </div>
      <dl className="ops-facts">
        <div><dt>Score</dt><dd>{score === null ? 'Pending' : <><b style={{ color: reliabilityScoreColor(score) }}>{score}</b> {band(score)}</>}</dd></div>
        <div><dt>Status</dt><dd>{mint.online === false ? <><i className="ops-dot off" />Offline</> : <><i className="ops-dot" />Online</>}</dd></div>
        <div><dt>Uptime 30 d</dt><dd>{mint.uptimePct30dExact != null ? `${mint.uptimePct30dExact}%` : '-'}</dd></div>
      </dl>
      <Link className="ops-open" to={`/mint/${encodeURIComponent(mint.url)}`}>Open the mint&apos;s page <ChevronRight size={16} aria-hidden="true" /></Link>
    </div>
  )
}

function Row({ icon, name, children, to, href, state }: { icon: ReactNode; name: string; children: ReactNode; to?: string; href?: string; state?: object }) {
  const body = <><span className="ops-row-icon" aria-hidden="true">{icon}</span><span className="ops-row-text"><strong>{name}</strong><span>{children}</span></span><ChevronRight size={18} aria-hidden="true" className="ops-row-chev" /></>
  return <li>{href ? <a className="ops-row" href={href} target="_blank" rel="noopener noreferrer">{body}</a> : <Link className="ops-row" to={to ?? '/'} state={state}>{body}</Link>}</li>
}

export default function ForOperators() {
  useDocumentMeta(ROUTE_META_BY_PATH['/for-operators'].title, ROUTE_META_BY_PATH['/for-operators'].description)
  const { data: known, isError, refetch } = useKnownMints()
  const [params, setParams] = useSearchParams()
  const [typed, setTyped] = useState('')
  const inputRef = useRef<HTMLInputElement | null>(null)
  const hintId = useId()
  const refocus = useRef(false)
  const tracked = useMemo(() => (known ?? []).filter(m => m.archived !== true), [known])
  const own = tracked.find(m => m.url === params.get('mint')) ?? null
  const unknown = typed.includes('.') && known !== undefined && mintSuggestions(tracked, typed).length === 0

  const pick = (url: string | null) => {
    const next = new URLSearchParams(params)
    if (url) next.set('mint', url); else next.delete('mint')
    setParams(next, { replace: true })
  }

  useEffect(() => { if (!own && refocus.current) { refocus.current = false; inputRef.current?.focus() } }, [own])

  return (
    <div className="about-page about-page--no-toc ops-page">
      <header className="ops-head">
        <h1 className="about-h1">For mint operators</h1>
        <p>See how MintRadar shows your mint and put its score on your website. No account, and nothing here can be paid for.</p>
      </header>

      <section className="ops-panel" aria-labelledby="badge">
        <h2 id="badge">Your mint</h2>
        {isError && !known ? <LoadError message={MINT_LIST_ERROR} onRetry={() => { void refetch() }} /> : own ? (
          <MintSummary mint={own} onChange={() => { pick(null); setTyped(''); refocus.current = true }} />
        ) : (
          <div>
            <label className="doc-sr-only" htmlFor="ops-mint">Your mint</label>
            <MintCombobox id="ops-mint" inputRef={inputRef} mints={tracked} value={typed} invalid={false} describedBy={unknown ? hintId : undefined}
              placeholder="Choose a mint or enter its address"
              onChange={v => { setTyped(v); if (tracked.some(m => m.url === v)) pick(v) }} />
            {unknown && (
              <div className="ops-unknown" id={hintId}>
                <p><strong>MintRadar does not track this address yet.</strong> Add it and we start checking it every 5 minutes.</p>
                <Link className="ops-add" to="/" state={{ openAddMint: true, address: typed.trim() }}><Plus size={16} aria-hidden="true" />Add a mint</Link>
              </div>
            )}
          </div>
        )}

        <div className="ops-badge" data-testid="ops-badge">
          <h3>Badge for your website</h3>
          {own ? (
            <>
              <div className="ops-stage">
                <span className="dark"><img src={badgeImageUrl(own.url, '')} alt="MintRadar Reliability Score badge of the chosen mint" height={20} /></span>
                <span className="light"><img src={badgeImageUrl(own.url, '')} alt="" height={20} /></span>
              </div>
              <CopyCode html={badgeHtml(own.url)} markdown={badgeMarkdown(own.url)} />
              <p className="ops-note">The badge updates within 10 minutes and links to your mint&apos;s page. It loads from mintradar.org, which keeps only <Link to="/about#privacy">ordinary access logs</Link>.</p>
            </>
          ) : (
            <>
              <p className="ops-note">Choose your mint and copy the code. The badge always shows the current state:</p>
              <ul className="ops-states">
                {EXAMPLES.map(({ state, note }) => (
                  <li key={note}><img src={`data:image/svg+xml,${encodeURIComponent(renderBadgeSvg(state))}`} alt={badgeValue(state).text} height={20} /><span>{note}</span></li>
                ))}
              </ul>
            </>
          )}
        </div>
      </section>

      <section className="ops-panel ops-more" aria-labelledby="more">
        <h2 id="more">More for operators</h2>
        <ul>
          <Row icon={<Bell size={18} />} name="Get a message when it goes down" to="/watchlist">Watch your own mint and turn on alerts. They come as a private Nostr message.</Row>
          <Row icon={<Wrench size={18} />} name="Announce maintenance" to="/methodology#maintenance">Signed with the mint&apos;s own key, at least 1 hour ahead. Failed checks in that window are not counted.</Row>
          <Row icon={<Gauge size={18} />} name="How the score works" to="/methodology">Every part of the Reliability Score and its weight.</Row>
          {!own && <Row icon={<Plus size={18} />} name="Get your mint listed" to="/" state={{ openAddMint: true }}>We find mints announced on Nostr (NIP-87). You can also add yours by its address.</Row>}
          <Row icon={<CircleAlert size={18} />} name="Something looks wrong?" href={REPO_ISSUES}>Name, icon and contacts come from your mint&apos;s own /v1/info. For anything else open an issue on GitHub.</Row>
        </ul>
      </section>
    </div>
  )
}

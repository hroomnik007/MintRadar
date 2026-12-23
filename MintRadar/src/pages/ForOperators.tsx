import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useDocumentMeta } from '@/hooks/useDocumentMeta'
import { ROUTE_META_BY_PATH } from '@/utils/pageMeta'
import { useKnownMints } from '@/hooks/useKnownMints'
import { displayName, computeDuplicateMintNames, mintHostname } from '@/utils/mintFormatting'
import { SCORE_BAND_HIGH, SCORE_BAND_MODERATE } from '@/utils/methodology'
import { mostReliableMints } from '@/utils/mostReliable'
import { CodeBlock } from '@/components/CodeBlock'
import { LoadError, MINT_LIST_ERROR } from '@/components/LoadError'
import { badgeHtml, badgeImageUrl, badgeMarkdown } from '@/constants/forOperatorsPage'
import './About.css'
import './DocPage.css'
import './ForOperators.css'

// For mint operators (owner 2026-12-15, review N2: "new page For operators"): the Reliability Score badge for an
// operator's own website, how a mint gets listed, where the score is explained. Deliberately no "how to raise your
// score" steps (N1 declined). The badge image itself is GET /api/badge (backend/src/badge.ts).

const REPO_ISSUES = 'https://github.com/hroomnik007/MintRadar/issues'

export default function ForOperators() {
  useDocumentMeta(ROUTE_META_BY_PATH['/for-operators'].title, ROUTE_META_BY_PATH['/for-operators'].description)
  const { data: known, isError, refetch } = useKnownMints()
  const [params, setParams] = useSearchParams()
  const selected = params.get('mint') ?? ''

  const options = useMemo(() => {
    const list = (known ?? []).filter(m => m.archived !== true)
    const dup = computeDuplicateMintNames(list)
    return list
      .map(m => ({ url: m.url, label: `${displayName(m, dup)} (${mintHostname(m.url)})` }))
      .sort((a, b) => a.label.localeCompare(b.label, 'en', { sensitivity: 'base' }))
  }, [known])
  const own = options.find(o => o.url === selected) ?? null
  // O1 (owner-approved 2026-12-22): until an operator chooses their mint, a real badge and its code show as an example.
  const chosen = own ?? options.find(o => o.url === mostReliableMints(known ?? [], 1)[0]?.url) ?? null

  return (
    <div className="about-page about-page--no-toc">
      <div className="about-text">
        <h1 className="about-h1">For mint operators</h1>
        <p>
          Your mint&apos;s page on MintRadar is built from what the mint publishes in <code>/v1/info</code> and from how it
          answers our checks every 5 minutes. You do not need an account, and nothing here can be paid for.
        </p>

        <section aria-labelledby="badge">
          <h2 id="badge" className="about-h2">Badge for your website</h2>
          <p>
            Show your mint&apos;s current Reliability Score on your website. The badge links to the mint&apos;s page here and
            updates within 10 minutes.
          </p>
          {isError && !known ? (
            <LoadError message={MINT_LIST_ERROR} onRetry={() => { void refetch() }} />
          ) : (
            <div className="ops-picker">
              <label htmlFor="ops-mint">Your mint</label>
              <select
                id="ops-mint"
                value={chosen ? chosen.url : ''}
                disabled={!known}
                onChange={e => {
                  const next = new URLSearchParams(params)
                  if (e.target.value) next.set('mint', e.target.value)
                  else next.delete('mint')
                  setParams(next, { replace: true })
                }}
              >
                <option value="">{known ? 'Choose a mint' : 'Loading mints…'}</option>
                {options.map(o => <option key={o.url} value={o.url}>{o.label}</option>)}
              </select>
            </div>
          )}
          {chosen && (
            <div className="ops-badge" data-testid="ops-badge">
              <div className="ops-preview">
                <span className="ops-preview-label">{own ? 'Preview' : 'Example, choose your own mint above'}</span>
                <img src={badgeImageUrl(chosen.url, '')} alt="MintRadar Reliability Score badge of the chosen mint" height={20} />
              </div>
              <CodeBlock label="HTML" title="Badge HTML" code={badgeHtml(chosen.url)} />
              <CodeBlock label="Markdown" title="Badge Markdown" code={badgeMarkdown(chosen.url)} />
            </div>
          )}
          <ul>
            <li>The score with its band: High from {SCORE_BAND_HIGH}, Moderate from {SCORE_BAND_MODERATE}, Low below.</li>
            <li>&ldquo;Offline&rdquo; when the mint did not answer our last check, &ldquo;Score pending&rdquo; while a new mint has no score yet.</li>
            <li>
              The badge is loaded from mintradar.org, so your visitors&apos; browsers ask our server for it. We keep only the
              ordinary access logs described on the <Link to="/about#privacy">About</Link> page.
            </li>
          </ul>
        </section>

        <section aria-labelledby="listed">
          <h2 id="listed" className="about-h2">Getting your mint listed</h2>
          <p>
            MintRadar finds mints announced on Nostr (NIP-87) and mints added with <Link to="/" state={{ openAddMint: true }}>Add a mint</Link> on the Mints
            page. A listed mint is checked from the first day; its score starts once it has enough history.
          </p>
        </section>

        <section aria-labelledby="score">
          <h2 id="score" className="about-h2">How the score works</h2>
          <p>
            Every part of the Reliability Score and its weight is on the <Link to="/methodology">Methodology</Link> page.
            Your mint&apos;s own breakdown is on its page, under the score. If a value looks wrong, open a{' '}
            <a href={REPO_ISSUES} target="_blank" rel="noopener noreferrer">GitHub issue</a>.
          </p>
        </section>
      </div>
    </div>
  )
}

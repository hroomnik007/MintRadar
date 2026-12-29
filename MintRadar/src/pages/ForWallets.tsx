import { useRef, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { DocToc } from '@/components/DocToc'
import { useDocumentMeta } from '@/hooks/useDocumentMeta'
import { useHashScroll, useNavbarOffset } from '@/hooks/useDocPageScroll'
import { CodeBlock } from '@/components/CodeBlock'
import { WalletRequestBuilder } from '@/components/WalletRequestBuilder'
import { CodeTabs } from '@/components/CodeTabs'
import { CopyTextButton } from '@/components/mint/CopyTextButton'
import { WalletFieldList } from '@/components/WalletFieldList'
import { CONTACT_NIP05, CONTACT_NPUB, REPO_URL } from '@/constants/contact'
import {
  EXAMPLE_POLL_MINUTES, WALLET_API_BASE, WALLET_API_FACTS as F, WALLET_API_CHANGES, WALLET_EXAMPLES, LIST_ANSWER, ONE_ANSWER, DOCS_API_URL,
  DOCS_OPENAPI_URL, MCP_FACTS,
} from '@/constants/forWalletsPage'
import {
  ATTESTATION_NIP05, ATTESTATION_PUBKEY_HEX, ATTESTATION_RELAYS_PUBLIC, HEALTH_ASSERTION_TAGS,
} from '@/utils/healthAssertionConstants'
import {
  ATTESTATION_NPUB, HEALTH_FACTS, HEALTH_FILTER_ALL, HEALTH_FILTER_ONE, HEALTH_SECTION_ID, HEALTH_SECTION_TITLE,
  HEALTH_RECORD_READ_CODE, HEALTH_RECORD_READ_TEXT, HEALTH_RECORD_READ_TITLE,
  HEALTH_EXAMPLE_URL, HEALTH_SPEC_URL, HEALTH_SPEC_TAGS_URL,
} from '@/constants/healthAssertionPage'
import { VERIFY_HEALTH_FILE_NAME, VERIFY_HEALTH_INSTALL, VERIFY_HEALTH_RUNTIME_SENTENCE, VERIFY_HEALTH_SNIPPET } from '@/constants/verifyHealthSnippet'
import { METHODOLOGY_VERSION } from '@/utils/methodology'
import { PAGE_META } from '@/utils/pageMeta'
import {
  WALLET_ENVELOPE_FIELDS, WALLET_QUERY_PARAMS, WALLET_ERRORS, type WalletField,
} from '@/utils/walletFields'
import './About.css'
import './DocPage.css'
import './ForWallets.css'

// A static page: it makes no request of its own; only the Run button of the request builder does. The field tables come from
// utils/walletFields.ts (compared with the real mapper in src/__tests__/forWalletsPage.test.tsx), the numbers and
// examples from constants/forWalletsPage.ts. Sources: docs/API.md "API for wallets (v1)".

// The ids are stable: docs/API.md, About, Methodology, Mint Detail and mcp.json link to stability, signed-health-assertions
// and mcp. Older ids live on as sub-headings (polling, cors-and-limits, filters).
const SECTIONS = [
  { id: 'quick-start', label: 'Quick start' },
  { id: 'request-builder', label: 'Build a request' },
  { id: 'ux', label: 'Show it in your wallet' },
  { id: 'response', label: 'Fields' },
  { id: 'errors', label: 'Limits and errors' },
  { id: 'stability', label: 'What changed' },
  { id: HEALTH_SECTION_ID, label: 'Signed events on Nostr' },
  { id: 'mcp', label: 'AI agents (MCP)' },
  { id: 'links', label: 'Docs and contact' },
] as const

const example = (id: string) => {
  const e = WALLET_EXAMPLES.find(x => x.id === id)
  if (!e) throw new Error(`Missing example ${id}`)
  return e
}

function FieldTable({ fields, label }: { fields: readonly WalletField[]; label: string }) {
  return (
    <div className="doc-table-wrap" tabIndex={0} role="region" aria-label={label}>
      <table className="doc-table doc-table-stack">
        <thead>
          <tr><th scope="col">Field</th><th scope="col">Type</th><th scope="col">Null</th><th scope="col">Meaning</th></tr>
        </thead>
        <tbody>
          {fields.map(f => (
            <tr key={f.name} data-field={f.name}>
              <th scope="row" className="doc-nowrap"><code>{f.name}</code></th>
              <td className="doc-nowrap" data-label="Type">{f.type}</td>
              <td className="doc-nowrap" data-label="Null">{f.nullable ? 'yes' : 'no'}</td>
              <td className="doc-wide">{f.meaning}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** One example as tabs: curl, JavaScript and what comes back. */
function ExampleTabs({ name, answer, label }: { name: 'list' | 'one'; answer: string; label: string }) {
  const curl = example(`${name}-curl`), js = example(`${name}-fetch`)
  return (
    <CodeTabs
      label={label}
      tabs={[
        { id: 'curl', label: 'curl', name: curl.title, code: curl.code },
        { id: 'js', label: 'JavaScript', name: js.title, code: js.code },
        { id: 'answer', label: 'Answer', name: `${label}: answer (shortened)`, code: answer },
      ]}
    />
  )
}

/** Text of WALLET_API_CHANGES: what is between backticks is code. */
const withCode = (text: string): ReactNode[] => text.split('`').map((t, i) => (i % 2 === 1 ? <code key={i}>{t}</code> : t))

// How a wallet can show the four cases a list has. Made-up mints; the texts follow the fields named beside them.
const WALLET_CASES: readonly { mint: string; note: string; value: string; tone: 'high' | 'mid' | 'none'; name: string; text: string }[] = [
  { mint: 'Example mint', note: 'Operational health', value: '97/100', tone: 'high', name: 'Normal case', text: 'Label `score` as operational health and show it out of 100.' },
  { mint: 'Second mint', note: 'Not responding · last measured', value: '59/100', tone: 'none', name: 'Mint is not online', text: 'Show `status` first. While `scoreStale` is true, label the score as the last measured one.' },
  { mint: 'Fresh mint', note: 'New mint, score capped at 75', value: '75/100', tone: 'mid', name: 'Mint is new', text: 'Add a short hint while `scoreCappedNew` is true.' },
  { mint: 'mint.example.com', note: 'Not measured so far', value: 'No data yet', tone: 'none', name: 'No score', text: '`score` is `null`: treat it as no data yet, not as a bad score.' },
]

// A section that is looked up, not read through (owner 2026-12-28: four of them were half of the page). The heading keeps
// its id and stays in "On this page"; a link to it opens the section (revealTarget in useDocPageScroll.ts).
function FoldSection({ id, heading, sub, children }: { id: string; heading: string; sub: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <details className="doc-fold">
        <summary>
          <h2 id={id} className="about-h2">{heading}</h2>
          <span className="doc-fold-sub">{sub}</span>
          <ChevronDown size={18} aria-hidden="true" className="disclosure-chev" />
        </summary>
        {children}
      </details>
    </section>
  )
}

export default function ForWallets() {
  useDocumentMeta(PAGE_META['/for-wallets'].title, PAGE_META['/for-wallets'].description)
  const { hash } = useLocation()
  const pageRef = useRef<HTMLDivElement>(null)
  useNavbarOffset(pageRef)
  // Set by the "On this page" links, which scroll smoothly and move focus themselves.
  const tocHandledRef = useRef(false)
  useHashScroll(hash, tocHandledRef)

  return (
    <div className="about-page doc-page fw-page" ref={pageRef}>
      <DocToc sections={SECTIONS} handledRef={tocHandledRef} />

      <div className="about-text">
        <h1 className="about-h1">MintRadar for wallets</h1>
        <p className="fw-lead">
          Show your users how a Cashu mint is doing: its status, uptime and a score. Read-only, no key and no sign-up.
        </p>
        <div className="fw-base">
          <span>Base URL</span>
          <code>{WALLET_API_BASE}</code>
          <CopyTextButton label="Copy" what="base URL" value={WALLET_API_BASE} />
        </div>
        <dl className="fw-facts">
          <div><dt>Fetch</dt><dd>every {F.pollMinutes} minutes or less often</dd></div>
          <div><dt>Limit</dt><dd>{F.rateLimitPerMinute} requests a minute per IP</dd></div>
          <div><dt>Browser</dt><dd>works from any website (CORS)</dd></div>
          <div><dt>Spec</dt><dd><a href={DOCS_OPENAPI_URL} target="_blank" rel="noopener noreferrer">OpenAPI file</a></dd></div>
        </dl>
        <ul className="fw-ways">
          <li><Link to={{ hash: '#quick-start' }}>HTTP API</Link><span>For most wallets. One request returns the list of mints with their scores.</span></li>
          <li><Link to={{ hash: `#${HEALTH_SECTION_ID}` }}>Signed events on Nostr</Link><span>To check the signature yourself and not depend on our server. Early version.</span></li>
          <li><Link to={{ hash: '#mcp' }}>MCP server</Link><span>For AI assistants that answer questions about mints.</span></li>
        </ul>
        <p className="fw-disclaimer" role="note">
          Operational health signal, not solvency, not a recommendation to deposit funds. Based on MintRadar&apos;s
          probes and third-party audit data; it can be wrong or out of date.
        </p>

        <section aria-labelledby="quick-start">
          <h2 id="quick-start" tabIndex={-1} className="about-h2">Quick start</h2>
          <h3 className="doc-h3">Get the list</h3>
          <p>
            Sat mints with a score of 80 or more, best score first. Without other parameters the list holds only mints
            that are online, have a score and are not test mints.
          </p>
          <ExampleTabs name="list" label="Get the list" answer={LIST_ANSWER} />
          <h3 className="doc-h3">Get one mint</h3>
          <p>
            Percent-encode the whole mint URL and put it at the end. This also answers for a mint that is offline,
            archived or a test mint; <code>status</code> and <code>isTest</code> tell them apart.
          </p>
          <ExampleTabs name="one" label="Get one mint" answer={ONE_ANSWER} />
          <p data-testid="request-privacy">
            <strong>Privacy of your request:</strong> download the whole list and filter locally; the single-mint
            endpoint tells MintRadar which mint you asked about.
          </p>
        </section>

        <section aria-labelledby="request-builder">
          <h2 id="request-builder" tabIndex={-1} className="about-h2">Build a request</h2>
          <p>Choose what you need, run it here and copy the code.</p>
          <WalletRequestBuilder />
          <details className="doc-more">
            <summary><h3 id="filters">All {WALLET_QUERY_PARAMS.length} parameters of the list</h3><ChevronDown size={16} aria-hidden="true" className="disclosure-chev" /></summary>
            <p>
              All parameters of the list are optional. A present but invalid value is a <code>400</code> (a repeated
              parameter included; the <code>include…</code> flags take exactly <code>true</code> or <code>false</code>);
              unknown parameters are ignored. Order: <code>score</code> descending (<code>null</code> last), then{' '}
              <code>uptime7dPct</code> descending, then <code>name</code>, then <code>url</code>.
            </p>
            <div className="doc-table-wrap" tabIndex={0} role="region" aria-label="List parameters">
              <table className="doc-table doc-table-stack">
                <thead>
                  <tr><th scope="col">Parameter</th><th scope="col">Type</th><th scope="col">Default</th><th scope="col">Meaning</th></tr>
                </thead>
                <tbody>
                  {WALLET_QUERY_PARAMS.map(p => (
                    <tr key={p.name} data-param={p.name}>
                      <th scope="row" className="doc-nowrap"><code>{p.name}</code></th>
                      <td className="doc-nowrap" data-label="Type">{p.type}</td>
                      <td className="doc-nowrap" data-label="Default"><code>{p.default}</code></td>
                      <td className="doc-wide">{p.meaning}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </section>

        <section aria-labelledby="ux">
          <h2 id="ux" tabIndex={-1} className="about-h2">Show it in your wallet</h2>
          <p>Four cases your list has to handle.</p>
          <ul className="fw-cases">
            {WALLET_CASES.map(c => (
              <li key={c.name}>
                <div className="fw-case">
                  <span className="fw-case-icon" aria-hidden="true">{c.mint[0]?.toUpperCase()}</span>
                  <span className="fw-case-mint"><b>{c.mint}</b><small>{c.note}</small></span>
                  <span className={`fw-case-value is-${c.tone}`}>{c.value}</span>
                </div>
                <div className="fw-case-why"><h3>{c.name}</h3><p>{withCode(c.text)}</p></div>
              </li>
            ))}
          </ul>
          <div className="fw-advice">
            <div>
              <h3>Please do</h3>
              <ul>
                <li>Filter by the <code>unit</code> your wallet holds.</li>
                <li>Hide test mints (<code>isTest: true</code>). The default list already leaves them out.</li>
                <li>Link people to the <Link to="/methodology">methodology</Link>.</li>
              </ul>
            </div>
            <div>
              <h3>Please avoid</h3>
              <ul>
                <li>&ldquo;Safe&rdquo;, &ldquo;trusted&rdquo; or &ldquo;recommended by MintRadar&rdquo;. The score is no advice to deposit funds.</li>
                <li>&ldquo;97%&rdquo;. The score is points out of 100.</li>
                <li>Showing <code>name</code> or <code>software</code> as HTML. They come from the mints: plain text only.</li>
              </ul>
            </div>
          </div>
        </section>

        <section aria-labelledby="response">
          <h2 id="response" tabIndex={-1} className="about-h2">Fields</h2>
          <p>What the answer says about each mint. Ignore any field you do not know: new ones are added over time.</p>
          <WalletFieldList />
          <details className="doc-more">
            <summary><span>Around the mints: count, total, methodology</span><ChevronDown size={16} aria-hidden="true" className="disclosure-chev" /></summary>
            <FieldTable fields={WALLET_ENVELOPE_FIELDS} label="Envelope fields" />
          </details>
          <p>
            The answers never contain IP addresses, AS numbers, hosting organisations, server locations, error messages,
            reviewer keys, review texts or contact values.
          </p>
        </section>

        <section aria-labelledby="errors">
          <h2 id="errors" tabIndex={-1} className="about-h2">Limits and errors</h2>
          <h3 id="polling" tabIndex={-1} className="doc-h3">How often to fetch</h3>
          <p>
            <strong>At most every {F.pollMinutes} minutes.</strong> The data follows our {F.pollMinutes}-minute probe cycle and every
            good answer may be cached that long (<code>Cache-Control: public, max-age={F.cacheMaxAgeSeconds}</code>). Fetching the
            list at start and then every {EXAMPLE_POLL_MINUTES} minutes is plenty. Keep the last answer when a request fails.
          </p>
          <CodeBlock label="JavaScript" title={example('poll-fetch').title} code={example('poll-fetch').code} />
          <p>
            Answers also carry an <code>ETag</code> for <code>If-None-Match</code>. The list is rebuilt about every{' '}
            {F.listRefreshSeconds} seconds and its <code>ETag</code> changes with it, so a <code>304</code> only helps for a repeat request within that time.
          </p>
          <h3 id="cors-and-limits" tabIndex={-1} className="doc-h3">Rate limit and CORS</h3>
          <ul>
            <li>
              <strong>{F.rateLimitPerMinute} requests per minute per IP address</strong>, one counter for the whole wallet API. The{' '}
              <code>X-RateLimit-*</code> headers say how many are left, a <code>429</code> says in <code>Retry-After</code> how long to wait.
              Users behind one NAT share the budget, so a wallet backend should fetch once and serve its users from its own cache.
            </li>
            <li>
              <strong>Any website may call it</strong> with <code>GET</code>, <code>HEAD</code> or <code>OPTIONS</code>, without credentials.
              Browser code can read <code>ETag</code>, <code>Retry-After</code>, <code>X-RateLimit-*</code>, <code>Deprecation</code>, <code>Sunset</code> and <code>Link</code>.
              A preflight does not count against the limit.
            </li>
            <li>The same routes are served without the <code>v1</code> segment (<code>/api/wallets/…</code>) and count the same.</li>
          </ul>
          <h3 className="doc-h3">Errors</h3>
          <p>An error is JSON with a fixed <code>code</code> and a <code>message</code> for people. Errors are not cached.</p>
          <CodeBlock
            label="JSON"
            title="Error body"
            code={'{ "error": { "code": "invalid_parameter", "message": "minScore must be an integer from 0 to 100" } }'}
          />
          <div className="doc-table-wrap" tabIndex={0} role="region" aria-label="Error codes">
            <table className="doc-table doc-table-stack">
              <thead>
                <tr><th scope="col">Status</th><th scope="col">Code</th><th scope="col">When</th></tr>
              </thead>
              <tbody>
                {WALLET_ERRORS.map(e => (
                  <tr key={e.code} data-code={e.code}>
                    <th scope="row" className="doc-nowrap">{e.status}</th>
                    <td className="doc-nowrap" data-label="Code"><code>{e.code}</code></td>
                    <td className="doc-wide">{e.when}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>A <code>429</code> also carries <code>retryAfterSec</code> in the error object.</p>
        </section>

        <section aria-labelledby="stability">
          <h2 id="stability" tabIndex={-1} className="about-h2">What changed</h2>
          <div className="fw-sunset" data-testid="recommend-deprecation">
            <h3>From {F.recommendSunsetOn} an old address may stop working</h3>
            <p>
              <code>GET /api/v1/mints/recommend</code> (and <code>/api/mints/recommend</code>) is deprecated since {F.recommendDeprecatedOn}. Until
              then it answers as before. Use <code>{F.recommendReplacementQuery}</code> instead: the same mints in the same order. Add{' '}
              <code>nuts=4,5</code> for its <code>nuts</code> filter.
            </p>
          </div>
          <p>
            Inside v1 no field is renamed, removed or given another type. A removal is announced here and in <code>docs/API.md</code> at
            least {F.deprecationNoticeDays} days ahead, and the route says so in its <code>Deprecation</code>, <code>Sunset</code> and <code>Link</code> headers.
          </p>
          <ol className="fw-log">
            {WALLET_API_CHANGES.map(c => (
              <li key={c.date}><time dateTime={c.date}>{c.date}</time><b>{c.kind}</b><span>{withCode(c.text)}</span></li>
            ))}
          </ol>
          <details className="doc-more">
            <summary><span>Older changes, up to {F.walletMethodDisabledOn}</span><ChevronDown size={16} aria-hidden="true" className="disclosure-chev" /></summary>
            <ul>
              <li data-testid="refinement-method-disabled">
                Refined {F.walletMethodDisabledOn}: the <code>method</code> filter no longer counts a deposit (NUT-04) or withdrawal (NUT-05) side the mint has switched off (<code>mintDisabled</code> / <code>meltDisabled</code> is <code>true</code>), as the Dashboard filter does. No field or parameter changed.
              </li>
              <li data-testid="additions-score-stale">
                Also added {F.walletScoreStaleAddedOn}: the mint field <code>scoreStale</code>, on every object (the default list included). It is <code>true</code> when <code>status</code> is not <code>online</code> (offline, degraded or archived)
                and <code>false</code> when it is. The <code>score</code> of a mint that is not online is the last measured one; it does not describe the mint now. <code>scoreStale</code> is derived from <code>status</code> only; the score itself is unchanged.
              </li>
              <li data-testid="additions-fees-limits">
                Also added {F.walletFactsAddedOn}: the mint fields <code>feeExamples</code>, <code>limits</code> and <code>auditByDirection</code> (on the single-mint endpoint, and in the list with <code>include=facts</code>).
                <code>feeExamples</code> gives the input fee in plain amounts per unit, for spending 1, 16 and 100 proofs (NUT-02, rounded up), computed from the stored keysets. <code>limits</code> is what the mint declares in its <code>/v1/info</code> for deposits (NUT-04) and withdrawals (NUT-05); a limit it does not declare is <code>null</code>, and Lightning fee reserves are not included because they are only known when a quote is requested.
                <code>auditByDirection</code> splits the test swaps of the last 7 days (cashu.info and IMF) into deposits (<code>mint</code>) and withdrawals (<code>melt</code>), with attempts, failures and the time MintRadar stored them; the score uses the combined number. The default list is unchanged.
              </li>
              <li data-testid="additions-contact-checks">
                Also added {F.walletAdditionsOn}: the mint field <code>contactChecks</code> (on the single-mint endpoint, and in the list with <code>include=facts</code>): per contact entry the kind, whether MintRadar recognises the format of the value (<code>formatValid: false</code> means &quot;format not recognised by MintRadar&quot;, not that the contact is wrong),
                whether the domain of an e-mail address or of a NIP-05 style Nostr name has mail or address records in DNS (<code>null</code> when that is unknown; the name itself is never looked up) and when it was checked. The default list is unchanged.
              </li>
              <li data-testid="additions-changes">
                Also added {F.walletAdditionsOn}, with the mint change log: the mint field <code>changes</code> (on the single-mint endpoint, and in the list with <code>include=changes</code>), the list
                parameter <code>changedSince</code> and the <code>include</code> value <code>changes</code>. The default list is unchanged. The signed health event gets one more tag, <code>mint_last_change</code>,
                only for a mint that has a recorded change.
              </li>
              <li data-testid="additions">
                Added {F.walletAdditionsOn} (nothing renamed, removed or changed): the list parameters <code>method</code>, <code>maxInputFeePpk</code> and{' '}
                <code>include</code>; the list fields <code>total</code> and <code>truncated</code>; the single-mint field <code>canonicalUrl</code> (a path that differs only in letter
                case can now answer <code>200</code> instead of <code>404</code> when exactly one mint matches); the mint fields <code>pubkey</code>, <code>firstSeenAt</code>,{' '}
                <code>lastOnlineAt</code>, <code>downSince</code>, <code>hasOnion</code>, <code>authRequired</code>, <code>sample</code>, <code>auditNeutralReason</code>,{' '}
                <code>keysets</code>, <code>keysetsCheckedAt</code>, <code>methods</code> and <code>scoreBreakdown</code>; and the exposed CORS headers <code>Deprecation</code>, <code>Sunset</code> and <code>Link</code>.
              </li>
            </ul>
          </details>
          <p>
            <code>methodology</code> is an integer (currently {METHODOLOGY_VERSION}) that changes whenever the score formula
            changes. Scores of different numbers are not comparable. The rules and their history are on the{' '}
            <Link to="/methodology">methodology page</Link>.
          </p>
        </section>

        <FoldSection id={HEALTH_SECTION_ID} heading={HEALTH_SECTION_TITLE} sub="Key to pin, relays, tags and how to verify">
          <p className="about-note" role="note" data-testid="early-version-notice">
            <span>
              <strong>Early version.</strong> The <code>mint_*</code> tags are MintRadar&apos;s own tags: NIP-85 defines the
              tags <code>rank</code>, <code>comment_cnt</code> and <code>reaction_cnt</code> for kind 30385, and any other
              tag is agreed between a provider and its clients. The format may change before it is frozen. Changes are
              announced on this page and in <a href={HEALTH_SPEC_URL} target="_blank" rel="noopener noreferrer">the
              spec</a>, and every event carries the <code>methodology</code> integer.
            </span>
          </p>

          <h3 className="doc-h3">What it is</h3>
          <p>
            The same operational health signal as the API above, published as signed Nostr events (kind 30385, one per
            mint) so that a wallet can verify it without relying on a server of ours. Operational health signal, not solvency, not a recommendation to deposit funds. Based on MintRadar&apos;s probes
            and third-party audit data; it can be wrong or out of date.
          </p>

          <h3 className="doc-h3">Who publishes it</h3>
          <p>
            The events are signed by the MintRadar Health key. <strong>Pin this public key in your wallet&apos;s code</strong>{' '}
            and ignore events signed by any other key. You can confirm it once through NIP-05:{' '}
            <code>{ATTESTATION_NIP05}</code> (<code>https://mintradar.org/.well-known/nostr.json?name=health</code>).
            A new key would be announced on this page, in the profile of MintRadar Health and in the NIP-05 entry; events
            of a retired key expire within {HEALTH_FACTS.expiryHours} hours.
          </p>
          <CodeBlock label="npub" title="MintRadar Health public key (npub)" code={ATTESTATION_NPUB} />
          <CodeBlock label="hex" title="MintRadar Health public key (hex)" code={ATTESTATION_PUBKEY_HEX} />

          {/* The format details fold (2026-11-27, owner): the section was a third of the page. */}
          <details className="doc-more">
          <summary><span>Relays, query, tags and how to verify</span><ChevronDown size={16} aria-hidden="true" className="disclosure-chev" /></summary>
          <h3 className="doc-h3">Relays</h3>
          <ul data-testid="health-relays">
            {ATTESTATION_RELAYS_PUBLIC.map(r => <li key={r}><code>{r}</code></li>)}
          </ul>
          <p>Query them together: a relay can be unreachable or can have dropped an event.</p>

          <h3 className="doc-h3">Query</h3>
          <p>
            One query returns every mint, so a limit of {HEALTH_FACTS.queryLimit} is plenty.
          </p>
          <CodeBlock label="Filter" title="Filter for every mint" code={HEALTH_FILTER_ALL} />
          <p>
            For a single mint add <code>&quot;#d&quot;</code> with the normalised mint URL (rules below):
          </p>
          <CodeBlock label="Filter" title="Filter for one mint" code={HEALTH_FILTER_ONE} />

          <h3 className="doc-h3">{HEALTH_RECORD_READ_TITLE}</h3>
          <div data-testid="health-record-read">
            {HEALTH_RECORD_READ_TEXT.map(t => <p key={t}>{t}</p>)}
            <CodeBlock label="JavaScript" title="Filter, naddr and njump link for one mint" code={HEALTH_RECORD_READ_CODE} />
          </div>

          <h3 className="doc-h3">Tags</h3>
          <div className="doc-table-wrap" tabIndex={0} role="region" aria-label="Tags of a health assertion">
            <table className="doc-table doc-table-stack">
              <thead>
                <tr>
                  <th scope="col">Tag</th><th scope="col">Value</th><th scope="col">Defined by</th>
                  <th scope="col">When present</th><th scope="col">Meaning</th>
                </tr>
              </thead>
              <tbody>
                {HEALTH_ASSERTION_TAGS.map(t => (
                  <tr key={t.name} data-tag={t.name}>
                    <th scope="row" className="doc-nowrap"><code>{t.name}</code></th>
                    <td data-label="Value">{t.type}</td>
                    <td data-label="Defined by">{t.source === 'MintRadar' ? 'MintRadar tag' : `defined by ${t.source}`}</td>
                    <td data-label="When present">{t.presence}</td>
                    <td className="doc-wide">{t.meaning}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            The <code>mint_*</code> tags are the measurements; <code>rank</code> is the score derived from them by the
            method of the <code>methodology</code> version. The score is a health signal, not solvency and not a
            recommendation. Clients must ignore tags they do not know. The format is open: any monitor may publish
            events of this shape under its own key.
          </p>

          <h3 className="doc-h3">Updates and expiry</h3>
          <ul>
            <li>
              Every event expires {HEALTH_FACTS.expiryHours} hours after it was created (the <code>expiration</code> tag).
              Check it yourself: a relay can keep an expired event.
            </li>
            <li>
              For each mint a new event is published at most every {HEALTH_FACTS.minIntervalHours} hours, when the score
              changed by at least {HEALTH_FACTS.minRankDelta} points or the methodology changed. A status change is
              published sooner, at the next publisher run (every {HEALTH_FACTS.runIntervalMinutes} minutes). An event that
              is {HEALTH_FACTS.refreshHours} hours old is replaced anyway, so the expiry does not lapse.
            </li>
            <li data-testid="health-state-change-rule">
              <strong>A change of <code>mint_status</code></strong> (for example online to degraded) does not wait for those{' '}
              {HEALTH_FACTS.minIntervalHours} hours: it is published at the next run of the publisher, which runs every{' '}
              {HEALTH_FACTS.runIntervalMinutes} minutes. Limits: at least {HEALTH_FACTS.stateChangeMinGapMinutes} minutes
              between two events of one mint, and at most {HEALTH_FACTS.stateChangeMaxPerHour} such events per hour for all
              mints. A change over the limit waits for the next run; none is dropped.
            </li>
          </ul>

          <h3 className="doc-h3">What is published and what is not</h3>
          <ul>
            <li><strong>Published:</strong> mints that have a score and are not archived. An offline mint is published with <code>mint_status</code> <code>offline</code>; a test mint with <code>mint_test</code> <code>1</code>.</li>
            <li><strong>Not published:</strong> mints without a score, archived mints, and mints whose URL is an onion or an IP address. The last event of a mint that drops out expires after {HEALTH_FACTS.expiryHours} hours.</li>
          </ul>

          <h3 className="doc-h3">How to verify</h3>
          <p>
            For each event: check the signature, check that the author is the pinned key, check that <code>d</code> equals
            <em> your own</em> normalisation of the mint URL, check that <code>expiration</code> is in the future, and
            take the event with the newest <code>created_at</code>. A missing or expired event means{' '}
            <strong>unknown</strong>, not a bad mint. Read <code>methodology</code> before you compare scores. Save the
            code below as <code>{VERIFY_HEALTH_FILE_NAME}</code> and run it. It does all of this, reads each relay on its
            own (an unreachable relay is reported and skipped) and imports nothing but <code>nostr-tools</code>.{' '}
            {VERIFY_HEALTH_RUNTIME_SENTENCE}
          </p>
          <CodeBlock label="Install and run" title="Install nostr-tools and run the example" code={VERIFY_HEALTH_INSTALL} />
          <CodeBlock label="JavaScript" title="Verify a health assertion (JavaScript, nostr-tools)" code={VERIFY_HEALTH_SNIPPET} />
          <ul>
            <li><a href={HEALTH_EXAMPLE_URL} target="_blank" rel="noopener noreferrer">docs/examples/verify-health.mjs</a>: the same code as the block above, as a file.</li>
            <li><a href={HEALTH_SPEC_URL} target="_blank" rel="noopener noreferrer">docs/nostr-health-assertions.md</a>: the specification.</li>
          </ul>
          <p>
            URL normalisation: https, lower-case host, no default port, no trailing slash on a bare host and no fragment.
            Examples for each rule are in the <a href={HEALTH_SPEC_TAGS_URL} target="_blank" rel="noopener noreferrer">tag table of the spec</a>.
          </p>
          </details>
        </FoldSection>

        <FoldSection id="mcp" heading="AI agents (MCP)" sub="The same data for an AI assistant">
          <p data-testid="mcp-intro">
            An AI assistant can read the same data through a Model Context Protocol server. Add this URL as a remote MCP server (connector); it uses the Streamable HTTP
            transport, needs no login and is read only. Every answer comes from the same snapshot as this API.
          </p>
          <CodeBlock label="Server address" title="MCP server address" code={MCP_FACTS.url} />
          <ul data-testid="mcp-tools">
            {MCP_FACTS.tools.map(t => <li key={t.name}><code>{t.name}</code>: {t.text}</li>)}
          </ul>
          <p data-testid="mcp-limits">
            Limits: {MCP_FACTS.perMinute} calls per minute per IP address and {MCP_FACTS.globalPerMinute.toLocaleString('en-US')} in
            all, at most {MCP_FACTS.maxList} mints in one answer. A server that needs more should use the API above.
          </p>
        </FoldSection>

        <FoldSection id="links" heading="Docs and contact" sub="API.md, OpenAPI file, Nostr, GitHub issues">
          <ul>
            <li><a href={DOCS_API_URL} target="_blank" rel="noopener noreferrer">docs/API.md</a>: the wallet API in full, with the history of additions.</li>
            <li><a href={DOCS_OPENAPI_URL} target="_blank" rel="noopener noreferrer">docs/openapi/wallets-v1.yaml</a>: the OpenAPI 3.1 file, served by this site (the source file is in the GitHub repository).</li>
            <li><Link to="/methodology">Reliability Score methodology</Link>: how the score is computed, with its change log.</li>
          </ul>
          <p>Questions, a mistake in a score, or a field you need:</p>
          <div className="about-card" role="group" aria-label="Contact">
            <dl>
              <div><dt>Nostr</dt><dd>{CONTACT_NPUB}</dd></div>
              <div><dt>NIP-05</dt><dd>{CONTACT_NIP05}</dd></div>
              <div>
                <dt>Bugs and ideas</dt>
                <dd><a href={`${REPO_URL}/issues`} target="_blank" rel="noopener noreferrer">GitHub issues</a></dd>
              </div>
            </dl>
          </div>
        </FoldSection>
      </div>
    </div>
  )
}

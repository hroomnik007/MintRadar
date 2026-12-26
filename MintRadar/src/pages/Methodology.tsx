import { useRef } from 'react'
import { ChevronDown } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { DocToc } from '@/components/DocToc'
import { useDocumentMeta } from '@/hooks/useDocumentMeta'
import { useHashScroll, useNavbarOffset } from '@/hooks/useDocPageScroll'
import { PROBE_LOCATION } from '@/constants/probeLocation'
import { METHODOLOGY_PAGE as M } from '@/constants/methodologyPage'
import { CONTACT_NIP05, CONTACT_NPUB, REPO_URL } from '@/constants/contact'
import { METHODOLOGY_CHANGES, METHODOLOGY_VERSION } from '@/utils/methodology'
import { PAGE_META } from '@/utils/pageMeta'
import { formatDate } from '@/utils/formatDate'
import './About.css'
import './DocPage.css'

// Every number on this page comes from METHODOLOGY_PAGE (constants/methodologyPage.ts), which
// src/__tests__/methodologyPage.test.ts compares with the code that computes the score. The change log is
// rendered from METHODOLOGY_CHANGES. Sources: docs/claude/scoring-and-probing.md ("Methodology page").

const SECTIONS = [
  { id: 'what-it-is', label: 'What the score is' },
  { id: 'components', label: 'Components' },
  { id: 'caps-and-gates', label: 'Caps and gates' },
  { id: 'reviews', label: 'Reviews' },
  { id: 'sources', label: 'Data sources' },
  { id: 'not-measured', label: 'Not measured' },
  { id: 'change-log', label: 'Change log' },
  { id: 'where-published', label: 'Where the score is published' },
  { id: 'report-an-error', label: 'Report an error' },
] as const

/** The change log, newest first. */
const CHANGES_NEWEST_FIRST = [...METHODOLOGY_CHANGES].sort((a, b) => b.version - a.version)

const nutLabel = (key: string): string => `NUT-${key.padStart(2, '0')}`

function ChangeEntry({ c }: { c: (typeof METHODOLOGY_CHANGES)[number] }) {
  return (
    <li data-version={c.version}>
      <span className="doc-changelog-head">
        <strong>Methodology {c.version}</strong>
        <time dateTime={c.date}>{formatDate(c.date)}</time>
      </span>
      <span className="doc-changelog-text">{c.summary}</span>
    </li>
  )
}

export default function Methodology() {
  useDocumentMeta(PAGE_META['/methodology'].title, PAGE_META['/methodology'].description)
  const { hash } = useLocation()
  const pageRef = useRef<HTMLDivElement>(null)
  useNavbarOffset(pageRef)
  // Set by the "On this page" links, which scroll smoothly and move focus themselves.
  const tocHandledRef = useRef(false)
  useHashScroll(hash, tocHandledRef)

  const current = CHANGES_NEWEST_FIRST.find(c => c.version === METHODOLOGY_VERSION) ?? CHANGES_NEWEST_FIRST[0]
  const w = M.weights
  const v = M.version

  return (
    <div className="about-page doc-page" ref={pageRef}>
      <DocToc sections={SECTIONS} handledRef={tocHandledRef} />

      <div className="about-text">
        <h1 className="about-h1">How the Reliability Score is computed</h1>
        <p className="about-updated" data-testid="methodology-version">
          Methodology version {METHODOLOGY_VERSION}
          {/* "15 Nov 2026", the site's date format (was the ISO date, 2026-11-27). */}
          {current ? `, last changed ${formatDate(current.date)}` : ''}
        </p>
        <p>
          This page is the reference for the number MintRadar shows as a mint&apos;s Reliability Score. It is written
          from the code that computes the score; when the formula changes, this page and its{' '}
          <a href="#change-log">change log</a> change in the same release.
        </p>

        <section aria-labelledby="what-it-is">
          <h2 id="what-it-is" tabIndex={-1} className="about-h2">What the score is, and what it is not</h2>
          <p>
            The Reliability Score is a number from 0 to 100 that summarises how well a mint is <strong>operating</strong>,
            from MintRadar&apos;s own probes and from third-party audit data. It is an operational health signal.
          </p>
          <p className="about-note" role="note">
            It is not solvency, not proof of reserves, not a statement about who runs the mint, and not a
            recommendation to deposit funds. It can be wrong or out of date.
          </p>
          <p>
            A mint can score 100 and still lose your funds. The <Link to="/learn/how-to-choose-a-mint">Learn module on
            choosing a mint</Link> explains how to limit that risk.
          </p>
        </section>

        <section aria-labelledby="components">
          <h2 id="components" tabIndex={-1} className="about-h2">The five components</h2>
          <p>
            The score is the sum of five components. Each component is rounded to whole points on its own (the neutral
            audit value of {M.audit.neutral} is the one exception), the sum is rounded once and limited to 100, then the
            cap for mints where most swaps fail and, last, the cap for new mints are applied.
          </p>
          <div className="doc-table-wrap" tabIndex={0} role="region" aria-label="Components and maximum points">
            <table className="doc-table">
              <thead>
                <tr><th scope="col">Component</th><th scope="col">Maximum</th><th scope="col">Input</th></tr>
              </thead>
              <tbody>
                <tr><th scope="row">Uptime</th><td>{w.uptime}</td><td>MintRadar probes of the last {M.uptime.windowHours} hours and of the last {M.uptime.windowDays} days</td></tr>
                <tr><th scope="row">Audit reliability</th><td>{w.audit}</td><td>cashu.info and IMF swaps of the last {M.audit.windowDays} and {M.audit.longWindowDays} days</td></tr>
                <tr><th scope="row">NUT support</th><td>{w.nuts}</td><td>NUTs the mint says it supports in <code>/v1/info</code> (an entry with <code>&quot;supported&quot;: false</code>, or a NUT-04/05 the mint has switched off, does not count)</td></tr>
                <tr><th scope="row">Software version</th><td>{w.version}</td><td>The version the mint reports, against the newest stable release</td></tr>
                <tr><th scope="row">Contact</th><td>{w.contact}</td><td>Contact channels the mint publishes</td></tr>
              </tbody>
            </table>
          </div>

          <h3 className="doc-h3">Uptime ({w.uptime} points)</h3>
          <p>
            Every {M.cadence.probeMinutes} minutes the server in {PROBE_LOCATION} requests the mint&apos;s{' '}
            <code>/v1/info</code> ({M.cadence.probeTimeoutSeconds} second timeout, one retry after a network
            failure). A probe counts as successful only if the answer is a 2xx response with a valid JSON body
            in which <code>nuts</code> is an object. Uptime is the share of successful probes among all probes of a
            window, rounded to a whole percent. An outage is {M.uptime.outageMinProbes} or more failed probes in a row;
            a single failed probe is not one. The component has four parts:
          </p>
          <div className="doc-table-wrap" tabIndex={0} role="region" aria-label="Parts of the uptime component">
            <table className="doc-table" data-testid="uptime-parts-table">
              <thead>
                <tr><th scope="col">Part</th><th scope="col">Maximum</th><th scope="col">Points</th></tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Last {M.uptime.windowHours} hours</th><td>{M.uptime.parts.last24h}</td>
                  <td>Uptime of the last {M.uptime.windowHours} hours times {(M.uptime.parts.last24h / 100).toFixed(2)}, rounded to a whole number</td>
                </tr>
                <tr>
                  <th scope="row">Last {M.uptime.windowDays} days</th><td>{M.uptime.parts.last30d}</td>
                  <td>One point for each whole percent of {M.uptime.windowDays}-day uptime above {M.uptime.floorPct30d} %; {M.uptime.floorPct30d} % or less scores 0</td>
                </tr>
                <tr>
                  <th scope="row">Longest outage in {M.uptime.windowDays} days</th><td>{M.uptime.parts.longestOutage}</td>
                  <td>
                    Shorter than {M.uptime.longestOutageBands.map(b => `${b.belowHours} ${b.belowHours === 1 ? 'hour' : 'hours'}: ${b.points}`).join(', shorter than ')}
                    , longer: {M.uptime.longestOutagePointsBeyond}. An outage that has not ended is measured up to now.
                  </td>
                </tr>
                <tr>
                  <th scope="row">Outages in {M.uptime.windowDays} days</th><td>{M.uptime.parts.outageCount}</td>
                  <td>
                    Up to {M.uptime.outageCountBands.map(b => `${b.upTo}: ${b.points}`).join(', up to ')}
                    , more: {M.uptime.outageCountPointsBeyond}. While the mint is in an outage this part scores 0.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p>
            The {M.uptime.windowHours}-hour part says how the mint runs now. The three {M.uptime.windowDays}-day parts
            say how it ran: how much of the month it was down in total, how long funds were out of reach at a time,
            and how often a payment would have failed. A mint tracked for less than {M.uptime.windowDays} days is
            measured on the history that exists; a mint with no probe in a window scores 100 % if the probe now
            succeeds and 0 % if it fails. The outages are the ones the History tab of a mint lists.
          </p>

          <h3 className="doc-h3">Audit reliability ({w.audit} points)</h3>
          <p>
            Input: the real test swaps of two independent auditors, <strong>cashu.info</strong> and{' '}
            <strong>IMF</strong> (audit.imf.gg, the Cashu Mint Auditor; since methodology 17), added up. The error rate is the
            number of swaps in the last {M.audit.windowDays} days that failed because of <em>the mint itself</em> divided by
            all swaps of that window. Failures not blamed on the mint are not counted as failures. For cashu.info the blame is
            its own (<code>errorsBlamed</code>). By default that includes Lightning routing failures, which can sit anywhere on the
            path; cashu.info blames a mint for them only when payments to or from it keep failing across several
            counterparts. Attempts the auditor stops itself before sending anything (too little balance, an amount
            outside the mint&apos;s limits) are not swaps and are not in the total. A count above the total is limited
            to the total.
          </p>
          <p>
            <strong>How the IMF swaps count.</strong> IMF publishes every swap with the mint it blames. Two kinds are left
            out, because no payment was started: attempts that did not reach a mint and attempts the auditor could not fund.
            IMF blames every plain &quot;Payment failed&quot; on the paying mint. When the receiving mint accepted none of at
            least 5 swaps in {M.audit.longWindowDays} days, MintRadar puts that failure on the receiver instead, so one dead
            mint does not cost the others points. While a mint is down, its IMF swaps can only lower this part, never raise
            it: IMF does not test a mint that is offline. If IMF data is missing or older than {M.audit.maxAgeHours} hours,
            cashu.info counts alone.
          </p>
          <p>
            The rate is computed for <strong>two windows</strong> and the part scores the <strong>worse</strong> of the
            two results: the last {M.audit.windowDays} days, and a long window of up to {M.audit.longWindowDays} days.
            A failure blamed on the mint therefore lowers the score at once and keeps counting for up
            to {M.audit.longWindowDays} days. cashu.info publishes only the {M.audit.windowDays}-day totals, so
            MintRadar stores them once a day and adds up totals {M.audit.windowDays} days apart, which do not overlap.
            Storing began on {M.audit.longWindowSince}; until a mint has that much history the long window is shorter.
            A window with fewer than {M.audit.minSwaps} swaps is not used.
          </p>
          <div className="doc-table-wrap" tabIndex={0} role="region" aria-label="Audit bands">
            <table className="doc-table">
              <thead>
                <tr><th scope="col">Error rate</th><th scope="col">Points</th></tr>
              </thead>
              <tbody>
                {M.audit.bands.map(b => (
                  <tr key={b.label}><th scope="row">{b.label}</th><td>{b.points}</td></tr>
                ))}
                <tr>
                  <th scope="row">No usable data</th>
                  <td>{M.audit.neutral} (neutral)</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p>
            <strong>Own quote check (since methodology 13).</strong> When there is no cashu.info data for the mint, or the
            stored data is older than {M.audit.maxAgeHours} hours, and IMF has fewer than {M.audit.minSwaps} swaps, the part comes from MintRadar&apos;s own check instead.
            Once a day the mint is asked for a Lightning deposit quote (NUT-04) for its smallest amount and, if it offers
            withdrawals, a withdrawal quote (NUT-05) for that same invoice. Nothing is paid and no sats move. A deposit quote
            counts as answered only with a valid invoice for exactly the amount asked (since version 18). With at
            least {M.audit.quoteFallback.minChecks} quotes in the last {M.audit.quoteFallback.windowDays} days, the share
            the mint did not answer gives the points below. It can earn at most {M.audit.quoteFallback.maxPoints} of{' '}
            {w.audit}: answering a quote shows the mint takes payment requests, not that payments go through.
          </p>
          <div className="doc-table-wrap" tabIndex={0} role="region" aria-label="Quote check bands">
            <table className="doc-table">
              <thead>
                <tr><th scope="col">Quotes not answered</th><th scope="col">Points</th></tr>
              </thead>
              <tbody>
                {M.audit.quoteFallback.bands.map(b => (
                  <tr key={b.label}><th scope="row">{b.label}</th><td>{b.points}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            The score is <strong>neutral, {M.audit.neutral} of {w.audit}</strong>, instead of a penalty when the mint has
            fewer than {M.audit.minSwaps} swaps in both windows, or when there is no usable audit data and fewer
            than {M.audit.quoteFallback.minChecks} quote checks. <strong>Exception (since version 14):</strong> a mint that is
            down right now scores 0 instead, because its audit data went missing or stale only because it stopped answering.
          </p>
          <p>
            The Audit tab on a mint page can also show a 7-day or 30-day swap view and weekly snapshots of the same two sources; those figures are for reading and are not an input to this score.
          </p>

          <h3 className="doc-h3">NUT support ({w.nuts} points)</h3>
          <p>
            The number of the {M.nuts.tracked.length} tracked NUTs that the mint lists in its <code>/v1/info</code>
            and does not mark with <code>&quot;supported&quot;: false</code>, divided by {M.nuts.tracked.length}, times {w.nuts}, rounded. Tracked:{' '}
            {M.nuts.tracked.map(nutLabel).join(', ')}. Not counted: the NUTs every mint implements (NUT-00 to NUT-03
            and NUT-06), NUTs that only wallets use, authentication (NUT-21, NUT-22) and the payment-method NUTs
            (NUT-23, NUT-25, NUT-30). A NUT-04 (minting) or NUT-05 (melting) entry with{' '}
            <code>&quot;disabled&quot;: true</code> does not count either: the mint has switched it off for now.
          </p>
          <p>
            Keysets v3 (since methodology 10): on a mint whose active keysets all use keysets v3 (NUT-02 keyset id
            version <code>02</code>), spending conditions are NUT-10 condition leaves listed under <code>nuts[&quot;10&quot;].leaves</code>,
            so a listed leaf counts for the NUT it replaces:{' '}
            {M.nuts.v3Leaves.map(l => `leaf ${l.leaf} (${l.name}) for ${nutLabel(l.nut)}`).join(', ')}. A NUT counts once,
            listed directly or through its leaf. A mint with any older keyset is counted as before. This reads what the
            mint states, like every NUT here; it is an operational signal, not a statement about the mint's solvency.
          </p>

          <h3 className="doc-h3">Software version ({w.version} points)</h3>
          <p>
            Compared with the newest <strong>stable</strong> release of the same software, for{' '}
            {v.families.join(' and ')}. A mint that is {v.outdatedFromMinorsBehind} or more minor versions behind
            is <strong>outdated</strong>; zero or one behind scores the full {w.version} points.
          </p>
          <div className="doc-table-wrap" tabIndex={0} role="region" aria-label="Version points">
            <table className="doc-table">
              <thead>
                <tr><th scope="col">Minor versions behind</th><th scope="col">Points</th><th scope="col">Label</th></tr>
              </thead>
              <tbody>
                <tr><th scope="row">0</th><td>{v.pointsByMinorsBehind[0]}</td><td>latest (stable versions only)</td></tr>
                <tr><th scope="row">1</th><td>{v.pointsByMinorsBehind[1]}</td><td>none</td></tr>
                <tr><th scope="row">2</th><td>{v.pointsByMinorsBehind[2]}</td><td>outdated</td></tr>
                <tr><th scope="row">3</th><td>{v.pointsByMinorsBehind[3]}</td><td>outdated</td></tr>
                <tr><th scope="row">4</th><td>{v.pointsByMinorsBehind[4]}</td><td>outdated</td></tr>
                <tr><th scope="row">5 or more, or a lower major version</th><td>{v.pointsFiveOrMoreBehind}</td><td>outdated</td></tr>
              </tbody>
            </table>
          </div>
          <ul>
            <li>A pre-release (such as a release candidate) counts as its base version and is never called outdated against a stable version of its own minor line.</li>
            <li>A higher version than the newest known release counts as current.</li>
            <li>Software MintRadar does not recognise scores {v.pointsUnknownSoftware} points, a recognised software with a version that cannot be read {v.pointsUnreadableVersion}, and a mint that reports no version {v.pointsNoVersion}. A recognised family for which no newest release is known also scores {v.pointsUnknownSoftware}.</li>
            <li>
              <strong>Where &quot;newest&quot; comes from:</strong> the latest non-draft, non-pre-release GitHub
              release of Nutshell and of cdk, refreshed once a day. A new release counts as the newest only{' '}
              {v.releaseGraceDays} days after it was published (until then the previous release is used), so operators
              have time to upgrade. Without a catalog value, the highest stable version that at least{' '}
              {v.fallbackMinMints} different tracked mints report exactly is used; with none, the family has no
              reference.
            </li>
          </ul>

          <h3 className="doc-h3">Contact ({w.contact} points)</h3>
          <p>
            The number of contact entries the mint publishes in <code>/v1/info</code> with the method email, Twitter or
            Nostr, limited to {M.contact.maxChannels}, divided by {M.contact.maxChannels}, times {w.contact}, rounded. Only
            entries whose value is in a recognised format count: an e-mail address; a Nostr npub, nprofile, 64-character
            hex key or NIP-05 identifier; a Twitter handle that is not empty. A placeholder such as <code>npub…</code> or
            an empty value earns nothing. The format is all that is checked.
            This is what the operator says about itself; MintRadar does not verify it, which is why it carries the
            smallest weight. When a probe cannot read <code>/v1/info</code>, the last known count is used.
          </p>
        </section>

        <section aria-labelledby="caps-and-gates">
          <h2 id="caps-and-gates" tabIndex={-1} className="about-h2">Caps and gates</h2>
          <ul>
            <li>
              <strong>New mints are capped at {M.newMint.capPoints}.</strong> For the first {M.newMint.capDays} days after
              MintRadar first saw a mint, its score is the lower of the computed sum and {M.newMint.capPoints}. The wallet
              API marks this with <code>scoreCappedNew</code>.
            </li>
            <li>
              <strong>Mints where most swaps fail are capped at {M.audit.failingCapPoints}.</strong> When more than{' '}
              {M.audit.failingShare * 100} % of at least {M.audit.minSwaps} audit swaps in the last{' '}
              {M.audit.windowDays} days, or in the long window of up to {M.audit.longWindowDays} days, failed on the mint&apos;s side, the score is the lower of the computed sum and{' '}
              {M.audit.failingCapPoints} (shown in red), whatever the other components give. Good uptime and many NUTs do not make
              a mint that fails most swaps a moderate choice. The same cap applies when none of at least {M.audit.minSwaps} withdrawals in
              that long window went through and at least {M.audit.minSwaps} failures there are blamed on the mint: money that goes in
              and cannot come out is worse than a deposit that fails.
            </li>
            <li>
              <strong>Recommendations need {M.recommendation.minAgeDays} days.</strong> A mint is eligible to appear in a
              recommendation (the top lists and the wallet API&apos;s <code>eligibleForRecommendation</code>) only when it
              was first seen at least {M.recommendation.minAgeDays} days ago, is online, has a score, was probed within the last{' '}
              {M.recommendation.maxProbeAgeHours} hours and had at least {M.recommendation.minUptime30dPct} % uptime in the
              last {M.uptime.windowDays} days, and has not switched off deposits or withdrawals. The score describes mostly how a mint runs now; a recommendation also asks
              for a month without long downtime.
            </li>
            <li><strong>Test mints are never recommended.</strong> Mints on MintRadar&apos;s manual test-mint list are marked and excluded.</li>
          </ul>
        </section>

        <section aria-labelledby="reviews">
          <h2 id="reviews" tabIndex={-1} className="about-h2">Reviews are separate</h2>
          <p>
            People&apos;s reviews (NIP-87, from Nostr) form the separate <strong>Community Rating</strong>. It is never
            part of the Reliability Score and the score never changes because of a review. Reviews from a key that is
            both listed as the mint&apos;s Nostr contact and the author of the mint&apos;s NIP-87 announcement are
            labelled Operator and not counted in the Community Rating. A review from a key that the mint lists only as
            a contact is counted and carries the neutral label &quot;Key listed as this mint&apos;s contact&quot;.
            MintRadar does not verify reviewers.
          </p>
        </section>

        <section aria-labelledby="sources">
          <h2 id="sources" tabIndex={-1} className="about-h2">Data sources and cadence</h2>
          <div className="doc-table-wrap" tabIndex={0} role="region" aria-label="Data sources">
            <table className="doc-table doc-table-stack">
              <thead>
                <tr><th scope="col">Source</th><th scope="col">How often</th><th scope="col">When it is missing or old</th></tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">MintRadar probe of <code>/v1/info</code> from {PROBE_LOCATION}</th>
                  <td data-label="How often">Every {M.cadence.probeMinutes} minutes</td>
                  <td>A failed probe counts as offline in uptime. NUT count, software version and contact count keep their last known values.</td>
                </tr>
                <tr>
                  <th scope="row">cashu.info per-mint detail (swaps of the last {M.audit.windowDays} days)</th>
                  <td data-label="How often">Every {M.cadence.detailMinutes} minutes</td>
                  <td>Fewer than {M.audit.minSwaps} swaps: neutral {M.audit.neutral}. No data or data older than {M.audit.maxAgeHours} hours: the own quote check, else neutral. A failed fetch changes nothing that is stored.</td>
                </tr>
                <tr>
                  <th scope="row">audit.imf.gg swap list (IMF, swaps of the last {M.audit.longWindowDays} days)</th>
                  <td data-label="How often">Once an hour</td>
                  <td>Added to the cashu.info swaps. No data or data older than {M.audit.maxAgeHours} hours: cashu.info counts alone. A failed fetch changes nothing that is stored.</td>
                </tr>
                <tr>
                  <th scope="row">MintRadar quote check (an unpaid deposit quote and, if offered, a withdrawal quote)</th>
                  <td data-label="How often">Once a day per mint</td>
                  <td>Used only when there is no usable audit data. Fewer than {M.audit.quoteFallback.minChecks} quotes in {M.audit.quoteFallback.windowDays} days: neutral {M.audit.neutral}. A mint behind NUT-21/22 authentication is not asked.</td>
                </tr>
                <tr>
                  <th scope="row">GitHub releases of Nutshell and cdk</th>
                  <td data-label="How often">Once a day</td>
                  <td>The last known release is kept. Without any, the fallback above applies; without that, {v.pointsUnknownSoftware} points and no label.</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p>
            The score is recomputed after every probe, so it follows the probe cycle. Since a score can only be as current as these
            sources, it can lag behind what a mint is doing right now. If most mints fail from our server at the same moment and
            cashu.info sees them up, MintRadar treats that cycle as a problem on its own side and does not record the
            failures. A mint with at least 4 probes in the last 24 hours
            and none successful, or whose last probe failed more than 24 hours ago, is shown as offline and hidden from the default list (status{' '}
            <code>degraded</code> in the wallet API, the same rule); its score keeps being computed by the same rules.
          </p>
        </section>

        <section aria-labelledby="maintenance">
          <h2 id="maintenance" tabIndex={-1} className="about-h2">Announced maintenance</h2>
          <p>
            A mint can announce a maintenance window. While it lasts, and for {M.maintenance.graceMinutes} minutes after it ends,
            a failed probe of that mint is not recorded: it does not lower uptime or the score, and subscribers get no offline
            alert. A probe that answers is recorded as always. A mint still down {M.maintenance.graceMinutes} minutes after the
            window is treated like any other outage.
          </p>
          <ul>
            <li>
              <strong>Signed with the mint&apos;s own key.</strong> The announcement is a Nostr event of kind{' '}
              <code>{M.maintenance.kind}</code> signed with the key whose public part the mint publishes as <code>pubkey</code>{' '}
              in <code>/v1/info</code> (NUT-06; the Nostr key is its 32-byte x-only form). No other key is accepted, not even
              the author of the mint&apos;s NIP-87 announcement, which anyone can publish.
            </li>
            <li>
              <strong>Tags:</strong> <code>[&quot;d&quot;, &lt;mint URL&gt;]</code>, <code>[&quot;u&quot;, &lt;mint URL&gt;]</code>,{' '}
              <code>[&quot;starts&quot;, &lt;unix seconds&gt;]</code>, <code>[&quot;ends&quot;, &lt;unix seconds&gt;]</code>; to
              withdraw a window that has not started, publish the same <code>d</code> with <code>[&quot;status&quot;, &quot;cancelled&quot;]</code>.
              The content is ignored and never shown. A newer event replaces a window that has not started.
            </li>
            <li>
              <strong>Limits:</strong> at most {M.maintenance.maxHours} hours per window, at most {M.maintenance.maxPer30Days}{' '}
              windows within {M.uptime.windowDays} days, starting at most {M.maintenance.maxAheadDays} days ahead. MintRadar
              reads the relays every {M.maintenance.syncMinutes} minutes and must see the window at least{' '}
              {M.maintenance.minNoticeHours} hour before it starts; a later announcement is ignored.
            </li>
            <li>
              <strong>Public.</strong> Subscribers of the mint get one notice when the window is first seen. Every window is shown
              in the mint&apos;s History tab and returned by <code>/api/mints/maintenance</code> for {M.uptime.windowDays} days after it ends.
            </li>
          </ul>
        </section>

        <section aria-labelledby="not-measured">
          <h2 id="not-measured" tabIndex={-1} className="about-h2">What is not measured</h2>
          <ul>
            <li>Solvency, reserves or whether the mint can pay out everything it owes.</li>
            <li>Who runs the mint, the operator's reputation, or its legal and custody practices. Published contact details are not verified.</li>
            <li>Latency from your location. Latency is measured from {PROBE_LOCATION} and is not part of the score.</li>
            <li>Lightning liquidity and routing, and failures the audits do not attribute to the mint.</li>
            <li>Software quality beyond how recent the version is.</li>
            <li>Whether a mint really supports the NUTs it advertises or runs the software version it reports. MintRadar takes both, and the contact entries, from the mint&apos;s own <code>/v1/info</code>. The audit swaps exercise minting and melting; other NUTs are taken at the mint&apos;s word.</li>
            <li>What people say about the mint (see Reviews above).</li>
          </ul>
        </section>

        <section aria-labelledby="change-log">
          <h2 id="change-log" tabIndex={-1} className="about-h2">Change log</h2>
          <p>
            The methodology number goes up whenever the formula changes. Scores from different numbers are not directly
            comparable. Newest first:
          </p>
          {/* The current version stays open; the earlier ones fold (2026-11-27, owner: the page was long). Both lists carry
              .doc-changelog, so the entries still read newest first. */}
          <ol className="doc-changelog" aria-label="Methodology change log">
            {CHANGES_NEWEST_FIRST.slice(0, 1).map(c => <ChangeEntry key={c.version} c={c} />)}
          </ol>
          {CHANGES_NEWEST_FIRST.length > 1 && (
            <details className="doc-changelog-more">
              <summary><span>Earlier versions ({CHANGES_NEWEST_FIRST.length - 1})</span><ChevronDown size={16} aria-hidden="true" className="disclosure-chev" /></summary>
              <ol className="doc-changelog" aria-label="Earlier methodology versions">
                {CHANGES_NEWEST_FIRST.slice(1).map(c => <ChangeEntry key={c.version} c={c} />)}
              </ol>
            </details>
          )}
        </section>

        <section aria-labelledby="where-published">
          <h2 id="where-published" tabIndex={-1} className="about-h2">Where the score is published</h2>
          <p>
            The <Link to="/for-wallets">wallet API</Link> returns the score as <code>score</code>. MintRadar also
            publishes it as signed health assertions on Nostr (an early version): the <code>rank</code> tag of each event
            carries the score, and the <code>methodology</code> tag carries the number at the top of this page, currently{' '}
            {METHODOLOGY_VERSION}. How to read and verify them:{' '}
            <Link to="/for-wallets#signed-health-assertions">signed health assertions on the wallets page</Link>.
          </p>
        </section>

        <section aria-labelledby="report-an-error">
          <h2 id="report-an-error" tabIndex={-1} className="about-h2">Report an error</h2>
          <p>
            If a score looks wrong, or this page does not match what you observe, tell us. Please include the mint URL
            and the time you looked.
          </p>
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
          <p className="doc-after-card">
            Wallet developers can read the score, and the fields it is built from, through the{' '}
            <Link to="/for-wallets">API for wallets</Link>. Every answer of that API carries the methodology number above.
          </p>
        </section>
      </div>
    </div>
  )
}

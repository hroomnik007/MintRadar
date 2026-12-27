import { useEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Info } from 'lucide-react'
import { CopyTextButton } from '@/components/mint/CopyTextButton'
import { hashTargetId } from '@/hooks/useDocPageScroll'
import { useDocumentMeta } from '@/hooks/useDocumentMeta'
import { ROUTE_META_BY_PATH } from '@/utils/pageMeta'
import { PROBE_LOCATION } from '@/constants/probeLocation'
import { WALLET_API_FACTS } from '@/constants/forWalletsPage'
import './About.css'

// Every factual statement on this page is mapped to its source in
// docs/claude/privacy-and-about.md — update both together (see the rule there).

const REPO_URL = 'https://github.com/hroomnik007/MintRadar'
const NPUB = 'npub1zatej55x47xzhnw06yarqr5ugz7y5el8vygcckek24e5qmrtx77qnmd6rg'
const NIP05 = 'wildcitizen7@mintradar.org'
const PRIVACY_UPDATED = '25 December 2026'
const RULES_UPDATED = '17 October 2026'

// Scrolls the element named by the URL hash into view and moves keyboard focus to it. The
// AppShell resets the scroll to the top on every pathname change from an effect that runs
// AFTER this page's effects (parent effects run last), so the scroll waits one frame; it is
// repeated once the web fonts are in because they re-wrap the text above the target.
function useHashScroll(hash: string): void {
  useEffect(() => {
    const id = hashTargetId(hash)
    if (!id) return
    let cancelled = false
    const go = (focus: boolean): void => {
      if (cancelled) return
      const el = document.getElementById(id)
      if (!el) return
      el.scrollIntoView({ block: 'start' })
      if (focus) el.focus({ preventScroll: true })
    }
    const raf = requestAnimationFrame(() => go(true))
    void document.fonts?.ready.then(() => go(false))
    return () => { cancelled = true; cancelAnimationFrame(raf) }
  }, [hash])
}

// The sticky navbar is 51px on desktop, 86px on phones and 117px at ~320px (its tabs wrap), so a
// fixed scroll-margin would leave headings under it. Keep --about-scroll-offset equal to the real
// navbar height + a gap; the CSS fallback covers the first paint.
function useNavbarOffset(pageRef: React.RefObject<HTMLDivElement | null>): void {
  useEffect(() => {
    const nav = document.querySelector<HTMLElement>('.navbar')
    const page = pageRef.current
    if (!nav || !page) return
    const apply = (): void => { page.style.setProperty('--about-scroll-offset', `${nav.offsetHeight + 16}px`) }
    apply()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(apply)
    ro.observe(nav)
    return () => ro.disconnect()
  }, [pageRef])
}

export default function About() {
  useDocumentMeta(ROUTE_META_BY_PATH['/about'].title, ROUTE_META_BY_PATH['/about'].description)
  const { hash } = useLocation()
  const pageRef = useRef<HTMLDivElement>(null)
  useNavbarOffset(pageRef)
  useHashScroll(hash)

  return (
    <div className="about-page about-page--no-toc" ref={pageRef}>
      {/* No "On this page" list (2026-11-27, owner): three short sections fit on one or two screens. */}
      <div className="about-text">
        <h1 className="about-h1">About MintRadar</h1>

        <section aria-labelledby="about">
          <h2 id="about" tabIndex={-1} className="about-h2">What MintRadar is</h2>
          <p>
            MintRadar is a free, independent monitor and directory for Cashu ecash mints. It shows two separate
            signals: how a mint is running (Reliability Score, from uptime, audit results, supported NUTs, software
            version and published contact), and what other people say about it (Community Rating, from NIP-87 reviews
            posted on Nostr). We do not verify reviewers or what they claim; how reviews from a mint&apos;s own operator are
            handled is on the <Link to="/methodology#reviews">Methodology</Link> page. MintRadar is built on Cashu and on
            NIP-87, the Nostr standard for announcing and reviewing mints.
          </p>
          <p>
            A mint can run perfectly and still lose your funds; the <Link to="/learn">Learn section</Link> explains
            how to limit that risk.
          </p>
          {/* P13 (UI/UX review 2026-12-16): an information callout (neutral surface, ⓘ icon); amber is kept for warnings. */}
          <p className="about-note" role="note">
            <Info size={16} aria-hidden="true" className="about-note-icon" />
            <span>A score is a health signal, not proof that a mint is solvent or honest</span>
          </p>
          <p>
            <strong>How we check.</strong> Every 5 minutes our server in {PROBE_LOCATION}, Germany asks each tracked
            mint for its <code>/v1/info</code>. Latency is measured from that server and can differ from what you see.
            Audit data comes from third-party services and can be out of date; when it is, we say so. cashu.info
            and IMF (audit.imf.gg) feed the audit part of the Reliability Score and are the audit data shown on a mint&apos;s Audit tab. Some mints sit behind firewalls that challenge automated requests; such a mint may work in your wallet
            and still show up here as offline, or fail to be listed.
          </p>
          <p>
            <strong>Independence.</strong> No mint pays for its position or its score, and there are no ads or
            affiliate links. The source code is open (MIT licence):{' '}
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer">github.com/hroomnik007/MintRadar</a>.
          </p>
          <div className="about-card" id="contact" tabIndex={-1} role="group" aria-label="Contact">
            <dl>
              <div><dt>Nostr</dt><dd className="about-npub"><span className="about-npub-val">{NPUB}</span><CopyTextButton label="Copy" what="MintRadar npub" value={NPUB} /></dd></div>
              <div><dt>NIP-05</dt><dd>{NIP05}</dd></div>
              <div>
                <dt>Bugs and ideas</dt>
                <dd><a href={`${REPO_URL}/issues`} target="_blank" rel="noopener noreferrer">GitHub issues</a></dd>
              </div>
              <div>
                <dt>Security</dt>
                <dd>
                  <a href={`${REPO_URL}/security/advisories/new`} target="_blank" rel="noopener noreferrer">
                    GitHub private vulnerability reporting
                  </a>{' '}
                  (see{' '}
                  <a href={`${REPO_URL}/blob/main/SECURITY.md`} target="_blank" rel="noopener noreferrer">SECURITY.md</a>)
                </dd>
              </div>
            </dl>
          </div>
        </section>

        <section aria-labelledby="privacy">
          <h2 id="privacy" tabIndex={-1} className="about-h2">Your data</h2>
          <p className="about-updated">Last updated {PRIVACY_UPDATED}</p>
          <p>
            We set no cookies, use no analytics or advertising and load no third-party scripts or fonts.
          </p>
          <ul>
            <li>
              <strong>Server logs:</strong> the web server keeps ordinary access logs. A line records your IP
              address, the time, the page you asked for, the response status, and the user agent and referrer your
              browser sent, and whether another website started the request. We keep them to debug errors and spot abuse. They are not combined with anything else,
              and they are not sold or shared. The IP address is not anonymised. Logs are kept about 14 days.
            </li>
            <li>
              <strong>Notifications (optional):</strong> if you turn them on we store your Nostr public key, the
              mint, your message relays, your settings, a timestamp, and when the last alert was sent and how many
              relays accepted it. A test message stores nothing. A subscription is deleted when you turn all
              alerts for that mint off, when you remove the mint from your watchlist, or about 30 days after its last
              update (logging in to MintRadar refreshes it). Logging out does not cancel a notification.
            </li>
            <li>
              <strong>Reviews</strong> are public Nostr events. We keep a copy (public key, rating, text,
              timestamps) and display it. Copies are not deleted on a schedule, and deleting a review on Nostr does
              not remove our copy.
            </li>
            <li>
              <strong>Submitting a mint</strong> stores only its address, nothing about who submitted it.
            </li>
            <li>
              <strong>Mint contacts.</strong> We store the last version of the contact details (email, Twitter, Nostr, etc.) that a mint itself publishes in its <code>/v1/info</code>, so they remain visible on Mint Detail while the mint is offline. They are overwritten on every successful probe, removed when the mint removes them, and deleted after 90 days without a successful probe.
            </li>
            <li>
              <strong>In your browser</strong> we store your watchlist and notification settings. A private key
              (nsec) stays in memory for the session only and is never stored or sent. When you are logged in, your
              watchlist is also published to public Nostr relays so it syncs between your devices; it is encrypted to
              your key, so only you can read it.
            </li>
            <li>
              <strong>Your browser contacts some services directly,</strong> and they see your IP address: Nostr
              relays, a mint when you test latency or inspect a token from a mint we do not track, the online mints you compare (Compare measures
              their latency from your browser when it opens), the host of your own profile picture, cashu.me
              when you click &ldquo;Open in cashu.me&rdquo;, a remote signer&rsquo;s pairing relays, and,
              when you log in to a remote signer with a NIP-05 address (name@domain), that domain. Mint icons,
              NIP-05 checks and Token Inspector checks of mints we track go through our server (it relays the mint&rsquo;s
              public info and keys and the spent-check values, never the token itself). For a stuck payment our server also
              asks mempool.space about the Lightning nodes named in the invoice; it sends their public keys only and stores nothing. A review loads the author&rsquo;s https profile picture from their Nostr profile; if it fails, the initial stays. That host sees your IP address.
            </li>
          </ul>
          <p>
            Questions about the data we hold about your public key: <Link to={{ hash: '#contact' }}>contact us</Link>.
          </p>
        </section>

        <section aria-labelledby="terms">
          <h2 id="terms" tabIndex={-1} className="about-h2">Rules</h2>
          <p className="about-updated">Last updated {RULES_UPDATED}</p>
          <ul>
            <li>
              MintRadar is provided as it is, free of charge, without any warranty. It can be unavailable, wrong or
              out of date, and we may change or stop it at any time without notice.
            </li>
            <li>
              Nothing here is financial, legal, tax or investment advice. You can lose funds held in any mint: hold
              only what you can afford to lose.
            </li>
            <li>
              Reviews are the unverified opinions of their authors. We do not endorse them and may stop displaying
              unlawful or abusive content, including mint names.
            </li>
            <li>Mints and wallets listed here belong to their operators; we are not affiliated with them.</li>
            <li>
              The service has rate limits. The wallet API (v1) only changes by adding fields and parameters, and a
              removal is announced at least {WALLET_API_FACTS.deprecationNoticeDays} days ahead (see{' '}
              <Link to="/for-wallets#stability">For wallets</Link>); every other API route may change without notice.
              Do not use the service to attack or overload it or other hosts.
            </li>
            <li>
              To the extent the law allows, we are not liable for losses from using MintRadar.
            </li>
          </ul>
        </section>
      </div>
    </div>
  )
}

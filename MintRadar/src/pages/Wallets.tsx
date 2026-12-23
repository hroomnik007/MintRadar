import { useState } from 'react'
import { ArrowUpRight, Code } from 'lucide-react'
import { WALLETS } from '@/constants/wallets'
import type { WalletInfo, WalletPlatform } from '@/constants/wallets'
import { PageHead } from '@/components/layout/PageHead'
import { useDocumentMeta } from '@/hooks/useDocumentMeta'
import { ROUTE_META_BY_PATH } from '@/utils/pageMeta'
import './Wallets.css'

function hostname(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url }
}

/** Alphabetical, case-insensitive: an order that cannot be read as a ranking (2026-11-19 redesign). */
const byName = (a: WalletInfo, b: WalletInfo) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' })

// L1 (owner-approved 2026-12-22): the site and, where the code is public, its source are two links at the bottom of the
// card, so the card is no longer one big link; the platforms are plain words. Phones show the same markup as one list.
function WalletCard({ w }: { w: WalletInfo }) {
  return (
    <li className="wallet-card">
      <h2 className="wallet-name">{w.name}</h2>
      <span className="wallet-platforms">{w.platforms.join(', ')}</span>
      <p className="wallet-blurb">{w.blurb}</p>
      <div className="wallet-links">
        <a className="wallet-link" href={w.url} target="_blank" rel="noopener noreferrer">{hostname(w.url)}<ArrowUpRight size={14} aria-hidden="true" /></a>
        {w.source && <a className="wallet-source" href={w.source} target="_blank" rel="noopener noreferrer" aria-label={`Source code of ${w.name}`}><Code size={14} aria-hidden="true" />Source</a>}
      </div>
    </li>
  )
}

export default function Wallets() {
  const wallets = WALLETS.filter(w => !w.selfHost && !w.merchant).sort(byName)
  const merchants = WALLETS.filter(w => w.merchant)
  // The reference implementation first, as in the approved mockup (Nutshell, then cdk-mintd).
  const selfHost = WALLETS.filter(w => w.selfHost)
  const platforms = (['Android', 'iOS', 'Web', 'CLI'] as WalletPlatform[]).filter(p => wallets.some(w => w.platforms.includes(p)))
  const [platform, setPlatform] = useState<WalletPlatform | 'all'>('all')
  const shown = platform === 'all' ? wallets : wallets.filter(w => w.platforms.includes(platform))

  useDocumentMeta(ROUTE_META_BY_PATH['/wallets'].title, ROUTE_META_BY_PATH['/wallets'].description)

  return (
    <div className="wallets-page">
      <PageHead
        className="wallets-header"
        titleClassName="wallets-title"
        descriptionClassName="wallets-subtitle"
        title="Wallets"
        description="Wallets that work with Cashu mints, in alphabetical order."
      />

      <div className="wallets-filter">
        <span className="wallets-filter-label" id="wallets-filter-label">Show</span>
        <div className="wallets-seg" role="group" aria-labelledby="wallets-filter-label">
          {(['all', ...platforms] as const).map(p => (
            <button key={p} type="button" className={platform === p ? 'on' : ''} aria-pressed={platform === p} onClick={() => setPlatform(p)}>
              {p === 'all' ? 'All' : p}
            </button>
          ))}
        </div>
      </div>

      <ul className="wallets-grid">
        {shown.map(w => <WalletCard key={w.name} w={w} />)}
      </ul>
      {/* 2026-12-16 (owner-approved review): Nostr apps with a NIP-60 wallet are many, so they get one sentence, not cards. */}
      <p className="wallets-nostr-note" data-testid="wallets-nostr-note">
        Many Nostr apps keep a Cashu wallet too (NIP-60), for example Amethyst and YakiHonne.
      </p>

      {/* Owner 2026-12-23: two compact panels side by side (one under the other on a narrow screen). */}
      <div className="wallets-more">
        {merchants.length > 0 && (
          <section className="wallets-selfhost wallets-merchants" aria-labelledby="wallets-merchants-title">
            <div>
              <h2 id="wallets-merchants-title" className="wallets-selfhost-title">For merchants</h2>
              <p className="wallets-selfhost-sub">Take ecash payments in a shop.</p>
            </div>
            <dl className="wallets-selfhost-rows">
              {merchants.map(w => (
                <div key={w.name} className="wallets-selfhost-row">
                  <dt>{w.name}</dt>
                  <dd>{w.blurb} {w.platforms.join(', ')}. <a href={w.url} target="_blank" rel="noopener noreferrer">{hostname(w.url)}</a></dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {selfHost.length > 0 && (
          <section className="wallets-selfhost" aria-labelledby="wallets-selfhost-title">
            <div>
              <h2 id="wallets-selfhost-title" className="wallets-selfhost-title">Run your own mint</h2>
              <p className="wallets-selfhost-sub">Not a wallet: the reference software for operators and for scripting.</p>
            </div>
            <dl className="wallets-selfhost-rows">
              {selfHost.map(w => (
                <div key={w.name} className="wallets-selfhost-row">
                  <dt>{w.name}</dt>
                  <dd>{w.blurb} <a href={w.url} target="_blank" rel="noopener noreferrer">{hostname(w.url)}{new URL(w.url).pathname.replace(/\/$/, '')}</a></dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </div>

      <div className="wallets-footnote">
        Listing is not an endorsement: we do not rank or review wallets. Check a wallet yourself before putting funds in it.
      </div>
    </div>
  )
}

// The two pages of /mint/:url without a mint (moved out of MintDetail.tsx on 2026-12-15, no change).
import { useNavigate, Link } from 'react-router-dom'
import { useDocumentMeta } from '@/hooks/useDocumentMeta'
import { BackLink } from '@/components/BackLink'
import { mintHostname } from '@/utils/mintFormatting'
import { MINT_NOT_FOUND_TITLE } from '@/utils/pageMeta'

export function MintNotTracked({ slug, suggestion }: { slug: string; suggestion: string | null }) {
  const navigate = useNavigate()
  // Own title (it kept the previous page's title), no canonical link, noindex: the same tags as the 404 page.
  useDocumentMeta(MINT_NOT_FOUND_TITLE, undefined, { noindex: true, notFound: true })
  return (
    <div className="mint-detail">
      {/* Only Back: no card around it (an empty bordered box read as a header that failed to load). */}
      <div className="md-header md-header-bare">
        <BackLink className="md-back" to="/" label="All mints" />
      </div>
      <div className="md-not-tracked">
        <h1 className="md-not-tracked-title">Not a tracked mint</h1>
        <p className="md-not-tracked-body">
          MintRadar isn’t tracking <code>{slug}</code>. It may not be a Cashu mint, or it hasn’t been submitted yet.
        </p>
        {suggestion && (
          <p className="md-not-tracked-suggest">
            Did you mean{' '}
            <button
              type="button"
              className="md-not-tracked-link"
              onClick={() => navigate(`/mint/${encodeURIComponent(suggestion)}`, { replace: true })}
            >
              {mintHostname(suggestion)}
            </button>
            ?
          </p>
        )}
        <p className="md-not-tracked-suggest">
          {/* Links, not buttons with navigate() (N5, UI/UX report 2026-11-22): they open in a new tab and can be copied. */}
          <Link className="md-not-tracked-link" to="/">Browse tracked mints</Link>
        </p>
        <p className="md-not-tracked-suggest">
          {/* Opens the Dashboard's "Add a mint" dialog (location state openAddMint); nothing is submitted from here. */}
          Know this mint?{' '}
          <Link className="md-not-tracked-link" data-testid="not-tracked-add" to="/" state={{ openAddMint: true }}>Add a mint</Link>
        </p>
      </div>
    </div>
  )
}

// A slug that does not decode has no mint page to point a canonical at.
export function MintInvalidUrl() {
  // Own title (it kept the previous page's title), no canonical link, noindex: the same tags as the 404 page.
  useDocumentMeta(MINT_NOT_FOUND_TITLE, undefined, { noindex: true, notFound: true })
  return (
    <div className="mint-detail">
      <div className="md-header md-header-bare">
        <BackLink className="md-back" to="/" label="All mints" />
      </div>
      <h1 style={{ color: 'var(--red)', padding: '24px', fontSize: '14px', fontWeight: 400 }}>Invalid mint URL.</h1>
    </div>
  )
}

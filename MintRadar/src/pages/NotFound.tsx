import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useDocumentMeta } from '@/hooks/useDocumentMeta'
import { NOT_FOUND_TITLE } from '@/utils/pageMeta'
import './NotFound.css'

// Catch-all route (src/App.tsx). Separate from RouteError, which stays the screen for real
// chunk-load / render failures. `notFound` removes the canonical link instead of pointing it at whatever
// unknown path was requested.
export default function NotFound() {
  useDocumentMeta(NOT_FOUND_TITLE, undefined, { noindex: true, notFound: true })
  const navigate = useNavigate()
  const [q, setQ] = useState('')

  return (
    <div className="not-found-page">
      <h1 className="not-found-title">Page not found</h1>
      <p className="not-found-text">
        There is no page at this address. It may have moved, or the link may be mistyped.
      </p>
      {/* G4 (report 2026-12-20): a way on from a dead address: the Mints search (its ?q= parameter) and the main pages. */}
      <form className="not-found-search" role="search" onSubmit={e => { e.preventDefault(); const v = q.trim(); navigate(v ? `/?q=${encodeURIComponent(v)}` : '/') }}>
        <input type="search" className="not-found-input" value={q} onChange={e => setQ(e.target.value)} placeholder="Search mints by name or URL" aria-label="Search mints by name or URL" maxLength={200} autoComplete="off" />
        <button type="submit" className="not-found-go">Search</button>
      </form>
      <p className="not-found-links">
        <Link to="/">Mints</Link>
        <Link to="/stats">Stats</Link>
        <Link to="/learn">Learn</Link>
        <Link to="/about">About</Link>
      </p>
    </div>
  )
}

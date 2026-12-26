import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useLearnProgress } from '@/hooks/useLearnProgress'
import type { ComponentType, LazyExoticComponent } from 'react'
import { useParams, useNavigate, Link, Navigate } from 'react-router-dom'
import { LEARN_MODULES } from '@/constants/learnModules'
import { useDocumentMeta } from '@/hooks/useDocumentMeta'
import { BackLink } from '@/components/BackLink'
import { LEARN_MODULE_NOT_FOUND_TITLE, learnModuleTitle } from '@/utils/pageMeta'
import { LearnRail, SectionsReader, type LearnSection } from '@/pages/learn/LearnRail'
import './LearnModule.css'

const MODULE_COMPONENTS: Record<string, LazyExoticComponent<ComponentType>> = {
  'cashu-basics': lazy(() => import('@/pages/learn/Module1')),
  'understanding-the-risks': lazy(() => import('@/pages/learn/Module2')),
  'how-to-choose-a-mint': lazy(() => import('@/pages/learn/Module3')),
  'getting-started-with-a-wallet': lazy(() => import('@/pages/learn/Module4')),
  'safe-habits': lazy(() => import('@/pages/learn/Module5')),
}

// As tall as the viewport, so "Next, module N" and the footer are below the fold before the module text arrives and do
// not jump out of view (CLS 0.24 on a phone, review 2026-11-27; same rule as App.tsx's viewportFallback).
const lazyFallback = (
  <div style={{ padding: '48px 0', textAlign: 'center', color: 'var(--text2)', minHeight: '100vh' }}>Loading…</div>
)

export default function LearnModule() {
  const { moduleId } = useParams<{ moduleId: string }>()
  const navigate = useNavigate()
  const { read, markRead } = useLearnProgress()
  // The headings of the open module, read when its text is there (LearnRail).
  const [sections, setSections] = useState<LearnSection[]>([])
  const endRef = useRef<HTMLDivElement | null>(null)

  const sorted = [...LEARN_MODULES].sort((a, b) => a.order - b.order)
  const numericRedirectTarget = moduleId && /^[1-9][0-9]*$/.test(moduleId)
    ? sorted.find(m => m.order === Number(moduleId))
    : undefined

  const index = sorted.findIndex(m => m.id === moduleId)
  const mod = index >= 0 ? sorted[index] : null
  const ModuleComponent = mod ? MODULE_COMPONENTS[mod.id] : null

  useDocumentMeta(
    mod ? learnModuleTitle(mod.title) : LEARN_MODULE_NOT_FOUND_TITLE,
    mod ? mod.summary : undefined,
    { notFound: mod === null, noindex: mod === null },
  )

  // LR1: a module counts as read once its end (the Previous / Next row) has been on screen.
  const modId = mod?.id ?? null
  useEffect(() => {
    const el = endRef.current
    if (!modId || !el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) { markRead(modId); io.disconnect() } })
    io.observe(el)
    return () => io.disconnect()
  }, [modId, markRead])

  if (numericRedirectTarget) return <Navigate to={`/learn/${numericRedirectTarget.id}`} replace />

  if (!mod || !ModuleComponent) {
    return (
      <div className="learn-module-page">
        <article className="learn-module">
          <h1 className="sr-only">Module not found</h1>
          <div className="learn-not-found">
            Module not found. <Link to="/learn">Back to Learn</Link>
          </div>
        </article>
      </div>
    )
  }

  const prev = index > 0 ? sorted[index - 1] : null
  const next = index < sorted.length - 1 ? sorted[index + 1] : null

  return (
    <div className="learn-module-page has-rail">
      <LearnRail modules={sorted} current={mod.id} sections={sections} read={read} />
      <article className="learn-module">
      {/* 2026-11-19 redesign (phase 6b): "All modules", where the reader is in the course, and "Next, module N". */}
      <BackLink to="/learn" className="learn-back-link" label="All modules" />
      <p className="learn-kicker">Module {mod.order} of {sorted.length}, {mod.readingMinutes} {mod.readingMinutes === 1 ? 'minute' : 'minutes'}</p>

      {/* E2: on phones five parts show where the reader is (the line above says it in words). */}
      <div className="learn-parts" aria-hidden="true">{sorted.map(m => <i key={m.id} className={m.order <= mod.order ? 'on' : ''} />)}</div>

      <Suspense fallback={lazyFallback}>
        <ModuleComponent />
        <SectionsReader key={mod.id} onSections={setSections} />
      </Suspense>

      <div className="learn-module-nav" ref={endRef}>
        {prev ? (
          <button type="button" className="learn-nav-btn" onClick={() => navigate(`/learn/${prev.id}`)}>
            <span className="learn-nav-dir">Previous, module {prev.order}</span>
            <span className="learn-nav-title">{prev.title}</span>
          </button>
        ) : <span />}
        {next ? (
          <button type="button" className="learn-nav-btn learn-nav-next" onClick={() => navigate(`/learn/${next.id}`)}>
            <span className="learn-nav-dir">Next, module {next.order}</span>
            <span className="learn-nav-title">{next.title}</span>
          </button>
        ) : (
          <button type="button" className="learn-nav-btn learn-nav-next" onClick={() => navigate('/')}>
            <span className="learn-nav-dir">Done</span>
            <span className="learn-nav-title">Browse mints</span>
          </button>
        )}
      </div>
      </article>
    </div>
  )
}

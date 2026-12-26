// The course beside a module on wide screens (E2, owner-approved 2026-12-22): the five modules, and under the open one its
// sections with the current one marked. The sections are read from the module's own h2 headings once its text is there
// (LearnModule renders <SectionsReader> next to the module, inside the same Suspense boundary).
import { useEffect, useState, type MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import { Check } from 'lucide-react'
import { activeSectionId, tocScrollBehavior } from '@/utils/docToc'
import type { LearnModuleMeta } from '@/constants/learnModules'

export interface LearnSection { id: string; label: string }

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** Gives the module's headings an id and reports them; the Key takeaway card has a heading of its own and is left out. */
export function SectionsReader({ onSections }: { onSections: (s: LearnSection[]) => void }) {
  useEffect(() => {
    const heads = [...document.querySelectorAll<HTMLElement>('.learn-content > h2')]
    onSections(heads.map(h => {
      const label = h.textContent ?? ''
      h.id ||= slug(label)
      h.tabIndex = -1
      return { id: h.id, label }
    }))
  }, [onSections])
  return null
}

export function LearnRail({ modules, current, sections, read }: { modules: LearnModuleMeta[]; current: string; sections: LearnSection[]; read: ReadonlySet<string> }) {
  const [active, setActive] = useState<string | null>(null)
  useEffect(() => {
    if (sections.length === 0) return
    let raf = 0
    const update = () => {
      raf = 0
      const tops = sections.flatMap(s => { const el = document.getElementById(s.id); return el ? [{ id: s.id, top: el.getBoundingClientRect().top }] : [] })
      setActive(activeSectionId(tops, (document.querySelector('.navbar')?.getBoundingClientRect().bottom ?? 0) + 48))
    }
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update) }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); if (raf) cancelAnimationFrame(raf) }
  }, [sections])
  const go = (e: MouseEvent<HTMLAnchorElement>, id: string) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    const el = document.getElementById(id)
    if (!el) return
    e.preventDefault()
    el.scrollIntoView({ behavior: tocScrollBehavior(window.matchMedia('(prefers-reduced-motion: reduce)').matches), block: 'start' })
    el.focus({ preventScroll: true })
  }
  return (
    <nav className="learn-rail" aria-label="Modules">
      <p className="learn-rail-title">Modules</p>
      <ol>
        {modules.map(m => (
          <li key={m.id} className={m.id === current ? 'on' : ''}>
            <span className="learn-rail-num" aria-hidden="true">{m.order}</span>
            <div>
              {m.id === current
                ? <span className="learn-rail-mod" aria-current="page">{m.title}</span>
                : <Link className="learn-rail-mod" to={`/learn/${m.id}`}>{m.title}</Link>}
              {m.id === current && sections.length > 0 && (
                <ul>
                  {sections.map(s => <li key={s.id}><a href={`#${s.id}`} aria-current={s.id === active ? 'location' : undefined} onClick={e => go(e, s.id)}>{s.label}</a></li>)}
                </ul>
              )}
            </div>
            {read.has(m.id) && <span className="learn-rail-done"><Check size={14} aria-hidden="true" /><span className="sr-only">Read</span></span>}
          </li>
        ))}
      </ol>
    </nav>
  )
}

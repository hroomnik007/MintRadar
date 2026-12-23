import { useEffect, useState } from 'react'
import './SectionTabs.css'

export interface PageSection { id: string; label: string }

/** Where a section starts once it is scrolled to: under the navbar and this strip, with a small gap. */
function stickyOffset(): number {
  const nav = document.querySelector('.navbar')?.getBoundingClientRect().height ?? 0
  const tabs = document.querySelector('.section-tabs')?.getBoundingClientRect().height ?? 0
  return nav + tabs + 12
}

/**
 * Sticky section links of a long page on phones (S3/R3, owner-approved report 2026-12-22): Stats and the monthly report are
 * over 5,000 px tall there. Same look as the tabs of Mint Detail, but these are links within one page, so it is a nav and
 * the current section carries aria-current. Hidden from 768 px (CSS).
 */
export function SectionTabs({ sections, label }: { sections: readonly PageSection[]; label: string }) {
  const [active, setActive] = useState(sections[0]?.id)

  useEffect(() => {
    let frame = 0
    const read = () => {
      frame = 0
      const line = stickyOffset() + 24
      const tops = sections.map(s => ({ id: s.id, top: document.getElementById(s.id)?.getBoundingClientRect().top ?? Infinity }))
      const atEnd = window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2
      const current = atEnd ? tops.filter(t => t.top < window.innerHeight).at(-1) : tops.filter(t => t.top <= line).at(-1)
      setActive(current?.id ?? sections[0]?.id)
    }
    const onScroll = () => { if (frame === 0) frame = requestAnimationFrame(read) }
    read()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (frame !== 0) cancelAnimationFrame(frame)
    }
  }, [sections])

  const go = (id: string) => {
    const el = document.getElementById(id)
    if (!el) return
    const calm = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - stickyOffset(), behavior: calm ? 'auto' : 'smooth' })
  }

  return (
    <nav className="section-tabs" aria-label={label}>
      {sections.map(s => (
        <button key={s.id} type="button" className="section-tab" aria-current={active === s.id ? 'true' : undefined} onClick={() => go(s.id)}>{s.label}</button>
      ))}
    </nav>
  )
}

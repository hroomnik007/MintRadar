import type { ReactNode, Ref } from 'react'
import './PageHead.css'

// One page header for every page: h1 and one plain line (same chrome width and gutters as the navbar and the card grids
// below it). No hidden keyword text in the h1 any more (review 2026-12-15 T2: it was read out by screen readers and is a
// hidden-text pattern for search engines; the keywords live in <title> and the meta description). The dimmed radar motif on the right was removed in the 2026-11-18 redesign (phase 2): it was decoration only.
export function PageHead({ title, description, className = '', titleClassName = '', descriptionClassName = '', titleRef, titleTestId, back }: {
  title: string
  description: ReactNode
  className?: string
  titleClassName?: string
  descriptionClassName?: string
  /** Set when the page moves focus to its heading (Dashboard "Show less"): the h1 then takes tabIndex -1. */
  titleRef?: Ref<HTMLHeadingElement>
  titleTestId?: string
  /** S11 (UI/UX review 2026-12-16): the way back to the parent page ("‹ Stats"), shown above the h1. */
  back?: ReactNode
}) {
  return (
    <div className={`page-head ${className}`.trim()}>
      <div className="page-head-text">
        {back}
        <h1 className={`page-head-title ${titleClassName}`.trim()} {...(titleRef ? { ref: titleRef, tabIndex: -1 } : {})} {...(titleTestId ? { 'data-testid': titleTestId } : {})}>
          {title}
        </h1>
        <p className={`page-head-desc ${descriptionClassName}`.trim()}>{description}</p>
      </div>
    </div>
  )
}

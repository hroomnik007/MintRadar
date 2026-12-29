// The state notice of a mint you should not add money to. Desktop: whole, above the figures, on every tab. Phones: one line
// there (so the tabs stay on the first screen) and the whole notice at the top of Overview. No icons (owner 2026-12-29).
import type { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'

type Tone = 'warn' | 'down'

export function StateNotice({ tone, heading, text, quote, action }: {
  tone: Tone
  heading: string
  text: ReactNode
  quote?: { text: string; caption: ReactNode } | null
  action?: { label: string; onClick: () => void } | null
}) {
  return (
    <section className={`md-notice md-notice-${tone}`} role="status" data-testid="md-state-notice">
      <div className="md-notice-main">
        <h2 className="md-notice-title">{heading}</h2>
        <p className="md-notice-text">{text}</p>
        {action && <button type="button" className="md-strip-link md-notice-action" onClick={action.onClick}>{action.label}</button>}
      </div>
      {quote && (
        <figure className="md-notice-quote">
          <blockquote>{quote.text}</blockquote>
          <figcaption>From the operator{quote.caption}</figcaption>
        </figure>
      )}
    </section>
  )
}

/** Phones: the notice as one line above the figures; a tap opens the whole one on Overview. */
export function StateNoticeLine({ tone, heading, hint, onClick }: { tone: Tone; heading: string; hint: string; onClick: () => void }) {
  return (
    <button type="button" className={`md-notice-line md-notice-${tone}`} data-testid="md-state-line" onClick={onClick}>
      <span><b>{heading}.</b>{hint && ` ${hint}`}</span>
      <ChevronRight size={16} aria-hidden="true" />
    </button>
  )
}

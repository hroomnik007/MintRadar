import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { CopyTextButton } from '@/components/mint/CopyTextButton'
import { HighlightedCode } from '@/components/HighlightedCode'

// Several views of one example in one box (curl, JavaScript, the answer). A WAI-ARIA tab list: arrows, Home and End move,
// only the chosen tab is a tab stop. Every panel stays in the document (hidden), so the prerendered page has all the code.

export interface CodeTab {
  id: string
  /** Text of the tab. */
  label: string
  /** What the panel is, for the accessible names of the scroll box and the copy button. */
  name: string
  /** The code; the copy button copies exactly this. */
  code?: string
  /** Something other than code (the result list); such a panel has no copy button. */
  content?: ReactNode
  /** A line under the code. */
  footer?: ReactNode
}

interface Props {
  tabs: readonly CodeTab[]
  /** Accessible name of the tab list. */
  label: string
  /** Controlled selection; without it the component keeps its own, starting with the first tab. */
  active?: string
  onActive?: (id: string) => void
}

export function CodeTabs({ tabs, label, active, onActive }: Props) {
  const uid = useId()
  const [own, setOwn] = useState(tabs[0]?.id)
  const listRef = useRef<HTMLDivElement>(null)
  const wanted = active ?? own
  const current = tabs.find(t => t.id === wanted) ?? tabs[0]
  if (!current) return null

  const select = (id: string): void => { setOwn(id); onActive?.(id) }
  const onKeyDown = (e: KeyboardEvent): void => {
    const at = tabs.findIndex(t => t.id === current.id)
    const to = { ArrowRight: (at + 1) % tabs.length, ArrowLeft: (at - 1 + tabs.length) % tabs.length, Home: 0, End: tabs.length - 1 }[e.key]
    const tab = to === undefined ? undefined : tabs[to]
    if (to === undefined || !tab) return
    e.preventDefault()
    select(tab.id)
    listRef.current?.querySelectorAll<HTMLElement>('[role="tab"]')[to]?.focus()
  }

  return (
    <div className="doc-code doc-tabs">
      <div className="doc-code-head">
        <div className="doc-tablist" role="tablist" aria-label={label} ref={listRef} onKeyDown={onKeyDown}>
          {tabs.map(t => (
            <button
              key={t.id} type="button" role="tab" id={`${uid}-tab-${t.id}`} aria-controls={`${uid}-panel-${t.id}`}
              aria-selected={t.id === current.id} tabIndex={t.id === current.id ? 0 : -1} onClick={() => select(t.id)}
            >{t.label}</button>
          ))}
        </div>
        {current.code !== undefined && <CopyTextButton key={current.id} label="Copy" what={current.name} value={current.code} />}
      </div>
      {tabs.map(t => (
        <div key={t.id} role="tabpanel" id={`${uid}-panel-${t.id}`} aria-labelledby={`${uid}-tab-${t.id}`} hidden={t.id !== current.id}>
          {t.code !== undefined && <pre className="doc-code-pre" tabIndex={0} aria-label={t.name}><code><HighlightedCode code={t.code} /></code></pre>}
          {t.content}
          {t.footer}
        </div>
      ))}
    </div>
  )
}

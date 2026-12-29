import { useEffect, useId, useMemo, useRef, useState, type RefObject } from 'react'
import { ChevronDown } from 'lucide-react'
import { MintFavicon } from '@/components/mint/MintFavicon'
import { displayName } from '@/utils/mintFormatting'
import { mintSuggestions, type SuggestedMint } from '@/utils/mintSuggestions'
import './MintCombobox.css'

const GAP = 12

/** Scrolls just enough to show the list above the phone's keyboard, but never pushes the field under the navbar. */
function showList(field: HTMLElement, list: HTMLElement): void {
  const navH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 50
  const view = window.visualViewport
  const visibleBottom = view ? view.offsetTop + view.height : window.innerHeight
  const by = Math.min(list.getBoundingClientRect().bottom + GAP - visibleBottom, field.getBoundingClientRect().top - navH - GAP)
  if (by <= 0) return
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  try { window.scrollBy({ top: by, behavior: reduce ? 'auto' : 'smooth' }) } catch { /* no scrolling in this environment (tests) */ }
}

/**
 * A text field for a mint's address with the tracked mints as suggestions in the site's own list, under the field (owner,
 * 2026-12-26: on Android the browser's own <datalist> covered the page and turned see-through while typing).
 * A tap, typing or ArrowDown / ArrowUp opens it; the arrows move, Enter chooses, Escape, Tab or leaving the field closes.
 * Any other address can still be typed. The focus stays in the field (aria-activedescendant).
 */
export function MintCombobox({ id, inputRef, mints, value, onChange, placeholder, invalid, describedBy }: {
  id: string
  inputRef: RefObject<HTMLInputElement | null>
  mints: readonly SuggestedMint[]
  value: string
  onChange: (value: string) => void
  placeholder: string
  invalid: boolean
  describedBy: string | undefined
}) {
  const listId = useId()
  const [open, setOpen] = useState(false)
  /** The marked option; -1 = none, Enter then submits the form. */
  const [active, setActive] = useState(-1)
  const listRef = useRef<HTMLUListElement | null>(null)

  // A mint that is already chosen does not narrow the list, so another one can be picked without clearing the field.
  const query = mints.some(m => m.url === value) ? '' : value
  const options = useMemo(() => (open ? mintSuggestions(mints, query) : []), [open, mints, query])
  const shown = options.length > 0

  const openList = () => { if (!open) { setActive(-1); setOpen(true) } }
  const close = () => { setOpen(false); setActive(-1) }
  const choose = (url: string) => { onChange(url); close() }

  useEffect(() => {
    if (!shown) return
    const show = () => { if (inputRef.current && listRef.current) showList(inputRef.current, listRef.current) }
    show()
    // The keyboard slides in after the tap and makes the visible part of the page smaller.
    const view = window.visualViewport
    view?.addEventListener('resize', show)
    return () => view?.removeEventListener('resize', show)
  }, [shown, inputRef])

  useEffect(() => {
    if (active >= 0) listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [active])

  return (
    <div className="mint-combo">
      <input
        id={id} ref={inputRef} className="sp-input" type="text" inputMode="url" placeholder={placeholder} value={value}
        autoComplete="off" autoCapitalize="none" spellCheck={false} aria-invalid={invalid} aria-describedby={describedBy}
        role="combobox" aria-autocomplete="list" aria-expanded={shown} aria-controls={shown ? listId : undefined}
        aria-activedescendant={shown && active >= 0 ? `${listId}-${active}` : undefined}
        onChange={e => {
          const typed = e.target.value
          onChange(typed)
          setActive(-1)
          // A whole tracked address (a paste) leaves nothing to suggest; an open list would only cover the button below.
          setOpen(!mints.some(m => m.url === typed))
        }}
        onClick={openList}
        onBlur={close}
        onKeyDown={e => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            if (!shown) { openList(); return }
            const last = options.length - 1
            setActive(i => (e.key === 'ArrowDown' ? (i >= last ? 0 : i + 1) : i <= 0 ? last : i - 1))
          } else if (e.key === 'Enter') {
            const marked = shown ? options[active] : undefined
            if (marked) { e.preventDefault(); choose(marked.url) } else close()
          } else if (e.key === 'Escape' && shown) {
            e.preventDefault()
            close()
          }
        }}
      />
      <ChevronDown size={16} aria-hidden="true" className="mint-combo-chevron" />
      {shown && (
        // mousedown: a click or a drag of the scrollbar must not take the focus from the field, which would close the list.
        <ul ref={listRef} id={listId} className="mint-combo-list" role="listbox" aria-label="Tracked mints" onMouseDown={e => { e.preventDefault() }}>
          {options.map((m, i) => (
            <li
              key={m.url} id={`${listId}-${i}`} role="option" aria-selected={m.url === value}
              className={`mint-combo-option${i === active ? ' is-active' : ''}${m.url === value ? ' is-selected' : ''}`}
              onClick={() => { choose(m.url) }}
            >
              {/* Hidden: the name stands beside it, and the monogram's label would become part of the option's name. */}
              <span className="mint-combo-icon" aria-hidden="true"><MintFavicon url={m.url} name={m.name} iconUrl={m.iconUrl ?? null} size={28} radius={7} /></span>
              <span className="mint-combo-text">
                <span className="mint-combo-name">{displayName(m)}</span>
                <span className="mint-combo-url">{m.url.replace(/^https:\/\//, '')}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

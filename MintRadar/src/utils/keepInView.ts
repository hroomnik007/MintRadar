// "Show less" under a long list (2026-12-17, owner report): collapsing the rows above the button pulls the page (or the
// sheet) up under the visitor's thumb, so the button they just pressed would end up far below the screen. After the
// collapse renders, bring the same button back into view; the list's top rows sit right above it.
export function keepInView(el: HTMLElement | null): void {
  if (!el) return
  requestAnimationFrame(() => el.scrollIntoView({ block: 'nearest' }))
}

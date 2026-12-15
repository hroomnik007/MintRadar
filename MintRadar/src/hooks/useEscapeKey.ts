import { useEffect } from 'react'

// Escape closes an open dialog of a page (one window keydown listener while `open`). Same effect each Mint Detail dialog
// had on its own until 2026-12-15.
export function useEscapeKey(open: boolean, onEscape: () => void): void {
  useEffect(() => {
    if (!open) return
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onEscape() }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [open, onEscape])
}

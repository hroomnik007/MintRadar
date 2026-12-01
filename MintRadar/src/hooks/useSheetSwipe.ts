import { useRef, type TouchEvent } from 'react'

// M3 (review 2026-12-01): on phones (767 px and below) the Stats dialogs are bottom sheets; pulling the top band of the
// sheet (its grip, title and close button, GRIP_PX tall) down by more than CLOSE_PX closes it. A drag that starts
// lower is left to the list's own scrolling. Close, Escape and a tap outside work as before.

const GRIP_PX = 48
const CLOSE_PX = 80

export function useSheetSwipe(onClose: () => void) {
  const drag = useRef<{ y: number; el: HTMLElement } | null>(null)
  const reset = () => {
    if (drag.current) drag.current.el.style.transform = ''
    drag.current = null
  }
  return {
    onTouchStart: (e: TouchEvent<HTMLElement>) => {
      const t = e.touches[0]
      if (!t || !window.matchMedia('(max-width: 767px)').matches) return
      const el = e.currentTarget
      if (t.clientY - el.getBoundingClientRect().top > GRIP_PX) return
      drag.current = { y: t.clientY, el }
    },
    onTouchMove: (e: TouchEvent<HTMLElement>) => {
      const d = drag.current
      const t = e.touches[0]
      if (!d || !t) return
      d.el.style.transform = `translateY(${Math.max(0, t.clientY - d.y)}px)`
    },
    onTouchEnd: (e: TouchEvent<HTMLElement>) => {
      const d = drag.current
      const t = e.changedTouches[0]
      const dy = d && t ? t.clientY - d.y : 0
      reset()
      if (dy > CLOSE_PX) onClose()
    },
    onTouchCancel: reset,
  }
}

import { useCallback, useSyncExternalStore } from 'react'

// LR1 (report 2026-12-20): which Learn modules were read to the end, in this browser only (localStorage, never sent anywhere).
const KEY = 'mintradar-learn-read'
const listeners = new Set<() => void>()
let cache: string | null = null

function read(): string {
  try { return localStorage.getItem(KEY) ?? '[]' } catch { return cache ?? '[]' }
}
function parse(raw: string): string[] {
  try {
    const v: unknown = JSON.parse(raw)
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 50) : []
  } catch { return [] }
}
function subscribe(cb: () => void) {
  listeners.add(cb)
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) cb() }
  window.addEventListener('storage', onStorage)
  return () => { listeners.delete(cb); window.removeEventListener('storage', onStorage) }
}

export function useLearnProgress(): { read: ReadonlySet<string>; markRead: (id: string) => void } {
  const raw = useSyncExternalStore(subscribe, read, () => '[]')
  const markRead = useCallback((id: string) => {
    const now = parse(read())
    if (now.includes(id)) return
    const next = JSON.stringify([...now, id])
    cache = next
    try { localStorage.setItem(KEY, next) } catch { /* blocked or full storage: the mark lasts for this page view */ }
    listeners.forEach(l => l())
  }, [])
  return { read: new Set(parse(raw)), markRead }
}

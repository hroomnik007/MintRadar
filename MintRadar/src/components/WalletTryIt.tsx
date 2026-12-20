import { useState } from 'react'
import { LoadError } from '@/components/LoadError'

// WL2 (report 2026-12-20): "Try it" under the quick start. It runs the same request as the first example against this site's
// own public API (a same-origin GET, no key, nothing about the visitor is sent) and shows the first three mints of the answer.
const PATH = '/api/v1/wallets/mints?unit=sat&minScore=80'

interface Row { url: string; name: string | null; score: number | null; uptime24hPct: number | null }

export function WalletTryIt() {
  const [state, setState] = useState<'idle' | 'loading' | 'error' | 'done'>('idle')
  const [rows, setRows] = useState<Row[]>([])
  const [count, setCount] = useState(0)
  const run = async () => {
    setState('loading')
    try {
      const res = await fetch(PATH)
      if (!res.ok) throw new Error('bad status')
      const body = await res.json() as { count?: number; mints?: Array<Record<string, unknown>> }
      setRows((body.mints ?? []).slice(0, 3).map(m => ({
        url: String(m.url ?? ''), name: typeof m.name === 'string' ? m.name : null,
        score: typeof m.score === 'number' ? m.score : null, uptime24hPct: typeof m.uptime24hPct === 'number' ? m.uptime24hPct : null,
      })))
      setCount(typeof body.count === 'number' ? body.count : (body.mints ?? []).length)
      setState('done')
    } catch { setState('error') }
  }
  return (
    <div className="wtry" data-testid="wallet-try-it">
      <button type="button" className="wtry-btn" onClick={() => { void run() }} disabled={state === 'loading'}>
        {state === 'loading' ? 'Running…' : 'Try it'}
      </button>
      <span className="wtry-note">Runs <code>GET {PATH}</code> here and shows the first three mints.</span>
      {state === 'error' && <LoadError message="The request failed." onRetry={() => { void run() }} />}
      {state === 'done' && (
        <div className="wtry-out" role="status">
          <p className="wtry-count">{count} {count === 1 ? 'mint' : 'mints'} returned; the first {rows.length}:</p>
          <ul>
            {rows.map(r => (
              <li key={r.url}><code>{r.url}</code> <span>score {r.score ?? '–'}{r.uptime24hPct !== null ? `, uptime 24 h ${r.uptime24hPct} %` : ''}</span></li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

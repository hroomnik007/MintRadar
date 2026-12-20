import type { Detected } from '@/utils/inputDetect'

/** The "Detected: token (cashuB)" pill under a Tools inspector field; amber when the text is not what the field takes. */
export function DetectPill({ d }: { d: Detected }) {
  return <span className={`in-pill ${d.ok ? 'is-ok' : 'is-warn'}`} role="status" data-testid="input-detected">{d.text}</span>
}

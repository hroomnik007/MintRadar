// S4 (report 2026-12-20): the score components that moved, as text under a Score mover.
export interface MoverReason { part: string; delta: number }

const REASON_LABEL: Record<string, string> = { uptime: 'Uptime', audit: 'Audit', nuts: 'NUTs', version: 'Software', contact: 'Contact', caps: 'Score cap' }
/** S4: "Uptime −30, Audit −15"; null when there is nothing to name. */
export function reasonsText(reasons: readonly MoverReason[] | undefined): string | null {
  const items = (reasons ?? []).filter(r => REASON_LABEL[r.part] && Number.isFinite(r.delta) && r.delta !== 0)
  return items.length === 0 ? null : items.map(r => `${REASON_LABEL[r.part]} ${r.delta > 0 ? '+' : '\u2212'}${Math.abs(r.delta)}`).join(', ')
}


/** Stats D1 (2026-12-20): the same reasons as parts, so each delta can carry its colour: [{label: 'Uptime', text: '−30', delta: -30}]. */
export function reasonParts(reasons: readonly MoverReason[] | undefined): Array<{ label: string; text: string; delta: number }> {
  return (reasons ?? [])
    .filter(r => REASON_LABEL[r.part] && Number.isFinite(r.delta) && r.delta !== 0)
    .map(r => ({ label: REASON_LABEL[r.part]!, text: `${r.delta > 0 ? '+' : '\u2212'}${Math.abs(r.delta)}`, delta: r.delta }))
}

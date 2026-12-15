// The "Reliability Score Breakdown" dialog of Mint Detail (moved out of MintDetail.tsx on 2026-12-15, no change).
import { type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { IcClose } from '@/components/IcClose'
import { METHODOLOGY_VERSION } from '@/utils/methodology'
import { scoreFormulaText } from '@/utils/tooltipTexts'
import { LAST_SCORE_CAPTION } from '@/utils/unavailableMint'
import { reliabilityScoreColor } from '@/utils/mintFormatting'
import { ReliabilityBreakdownRow, type BreakdownRow } from './ReliabilityBreakdownRow'

export function ReliabilityBreakdownModal({ dialogRef, onClose, reliabilityScore, scoreTone, scoreA11y, scoreText, badgeInfo, tsInfo, badgeLastNote, limitedDataLabel, unavailable, reliabilityBreakdownRows, storedCapLine }: {
  dialogRef: (dialog: HTMLElement | null) => void
  onClose: () => void
  reliabilityScore: number | null
  scoreTone: (c: string) => string
  scoreA11y: { role?: 'img'; 'aria-label'?: string }
  scoreText: string
  badgeInfo: { color: string; bg: string; border: string }
  tsInfo: { label: string }
  badgeLastNote: ReactNode
  limitedDataLabel: ReactNode
  unavailable: boolean
  reliabilityBreakdownRows: BreakdownRow[]
  storedCapLine: ReactNode
}) {
  return (
    <div className="rb-overlay" onClick={onClose}>
      <div className="rb-modal" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="reliability-breakdown-title" ref={dialogRef}>
        <div className="rb-head">
          <div id="reliability-breakdown-title" className="rb-title">Reliability Score Breakdown</div>
          <Link to="/methodology" className="md-method-ver rb-method-ver">Methodology v{METHODOLOGY_VERSION}</Link>
          <button type="button" className="rb-close" onClick={onClose} aria-label="Close"><IcClose /></button>
        </div>
        <div className="rb-hero">
          <div className="rb-hero-score" style={{color:reliabilityScore === null ? 'var(--text3)' : scoreTone(reliabilityScoreColor(reliabilityScore))}} {...scoreA11y}>{scoreText}</div>
          <span className="rb-hero-badge" data-testid="rb-hero-badge" style={{color:badgeInfo.color,background:badgeInfo.bg,borderColor:badgeInfo.border}}>{tsInfo.label}{badgeLastNote}</span>
          {limitedDataLabel}
        </div>
        {unavailable && <div className="rb-scope-note md-ua-caption">{LAST_SCORE_CAPTION}</div>}
        {reliabilityBreakdownRows.map(row => (
          <ReliabilityBreakdownRow key={row.label} {...row} />
        ))}
        {storedCapLine}
        <div className="rb-formula">
          {scoreFormulaText()}
          {' '}<Link to="/methodology" className="rb-method-link">How the score is computed</Link>
        </div>
      </div>
    </div>
  )
}

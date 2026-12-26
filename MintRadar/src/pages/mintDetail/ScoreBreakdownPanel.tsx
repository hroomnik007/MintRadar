// "How the N is made" on the Mint Detail Overview (moved out of MintDetail.tsx on 2026-12-15, no change): the five parts
// of the score with their sources, the cap / quote / excused-maintenance notes and the stored cap lines (ScoreBreakdownRows).
// Not on phones (D1, owner 2026-12-22): there "How it is made" beside the score opens the same content as a dialog.
import { type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { METHODOLOGY_VERSION } from '@/utils/methodology'
import { newMintCapNote } from '@/utils/tooltipTexts'
import { LAST_SCORE_CAPTION } from '@/utils/unavailableMint'
import { ScoreBreakdownRows, type ScoreBreakdownRowsProps } from './ScoreBreakdownRows'

export function ScoreBreakdownPanel({ scorePending, scoreText, limitedDataLabel, unavailable, isNew, rows }: {
  scorePending: boolean
  scoreText: string
  limitedDataLabel: ReactNode
  unavailable: boolean
  isNew: boolean
  rows: ScoreBreakdownRowsProps
}) {
  return (
    <section className="md-panel md-reliability-panel" aria-labelledby="md-rb-title">
      <div className="md-panel-h">
        <div>
          <h2 id="md-rb-title" className="md-panel-title" tabIndex={-1}>{scorePending ? 'How the score is made' : `How the ${scoreText} is made`}</h2>
        </div>
        {/* X4 (review 2026-12-19): the version is part of the link ("Methodology v13"), not a subtitle line. */}
        <Link to="/methodology" className="md-method-ver" aria-label={`Methodology version ${METHODOLOGY_VERSION}`}>Methodology v{METHODOLOGY_VERSION}</Link>
      </div>
      {limitedDataLabel && <div className="md-rb-limited">{limitedDataLabel}</div>}
      {unavailable && <div className="rb-scope-note md-ua-caption">{LAST_SCORE_CAPTION}</div>}
      {isNew && <div className="rb-new-note">{newMintCapNote()}</div>}
      <ScoreBreakdownRows {...rows} />
    </section>
  )
}

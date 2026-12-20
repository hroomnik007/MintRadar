// "How the N is made" on the Mint Detail Overview (moved out of MintDetail.tsx on 2026-12-15, no change): the five parts
// of the score with their sources, the cap / quote / excused-maintenance notes and the stored cap lines.
import { Fragment, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { METHODOLOGY_VERSION } from '@/utils/methodology'
import { newMintCapNote } from '@/utils/tooltipTexts'
import { LAST_SCORE_CAPTION } from '@/utils/unavailableMint'
import { ReliabilityBreakdownRow, type BreakdownRow } from './ReliabilityBreakdownRow'
import { type MintTab } from './mintTabs'

type Note = { strong: string; rest: string; link: string }

export function ScoreBreakdownPanel({ scorePending, scoreText, limitedDataLabel, unavailable, isNew, reliabilityBreakdownRows, auditCapNote, auditQuoteNote, excused, storedAuditCapLine, storedCapLine, onSelectTab }: {
  scorePending: boolean
  scoreText: string
  limitedDataLabel: ReactNode
  unavailable: boolean
  isNew: boolean
  reliabilityBreakdownRows: BreakdownRow[]
  auditCapNote: Note | null
  auditQuoteNote: { strong: string; rest: string } | null
  excused: { text: Note } | null
  storedAuditCapLine: ReactNode
  storedCapLine: ReactNode
  onSelectTab: (tab: MintTab) => void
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
      <div className="md-rb-rows">
        {reliabilityBreakdownRows.map((row, i) => (
          <Fragment key={row.label}>
            <ReliabilityBreakdownRow {...row} />
            {i === 1 && auditCapNote && (
              <div className="md-rb-excused md-rb-capnote" data-testid="md-rb-capnote">
                <span className="md-rb-excused-ic" aria-hidden="true">!</span>
                <span>
                  <strong>{auditCapNote.strong}</strong>{auditCapNote.rest}
                  {' '}<button type="button" className="md-strip-link" onClick={() => onSelectTab('audit')}>{auditCapNote.link}</button>
                </span>
              </div>
            )}
            {i === 1 && auditQuoteNote && (
              <div className="md-rb-excused md-rb-quotenote" data-testid="md-rb-quotenote">
                <span className="md-rb-excused-ic" aria-hidden="true">◷</span>
                <span><strong>{auditQuoteNote.strong}</strong>{auditQuoteNote.rest}</span>
              </div>
            )}
            {i === 0 && excused && (
              <div className="md-rb-excused" data-testid="md-rb-excused">
                <span className="md-rb-excused-ic" aria-hidden="true">◷</span>
                <span>
                  <strong>{excused.text.strong}</strong>{excused.text.rest}
                  {' '}<button type="button" className="md-strip-link" onClick={() => onSelectTab('history')}>{excused.text.link}</button>
                </span>
              </div>
            )}
          </Fragment>
        ))}
        {storedAuditCapLine}
        {storedCapLine}
      </div>
    </section>
  )
}

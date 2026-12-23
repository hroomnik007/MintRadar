// The five parts of the score with the notes that belong under a part (failed-swaps cap, quote check, excused maintenance)
// and the stored cap lines. One list for the Overview panel and the "How it is made" dialog: phones show only the dialog
// (D1, owner 2026-12-22), so the dialog has to say everything the panel says.
import { Fragment, type ReactNode } from 'react'
import { ReliabilityBreakdownRow, type BreakdownRow } from './ReliabilityBreakdownRow'
import { type MintTab } from './mintTabs'

type Note = { strong: string; rest: string; link: string }

export interface ScoreBreakdownRowsProps {
  reliabilityBreakdownRows: BreakdownRow[]
  auditCapNote: Note | null
  auditQuoteNote: { strong: string; rest: string } | null
  excused: { text: Note } | null
  storedAuditCapLine: ReactNode
  storedCapLine: ReactNode
  onSelectTab: (tab: MintTab) => void
}

export function ScoreBreakdownRows({ reliabilityBreakdownRows, auditCapNote, auditQuoteNote, excused, storedAuditCapLine, storedCapLine, onSelectTab }: ScoreBreakdownRowsProps) {
  return (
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
  )
}

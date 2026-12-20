import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ReliabilityMoversPanel, type ReliabilityMoversData } from '../components/stats/ReliabilityMoversPanel'

const sample: ReliabilityMoversData = {
  risers: [{ url: 'https://riser.example.com', name: 'Riser Mint', delta: 12 }],
  fallers: [{ url: 'https://faller.example.com', name: 'Faller Mint', delta: -9 }],
}

function renderPanel(overrides: Partial<React.ComponentProps<typeof ReliabilityMoversPanel>> = {}) {
  const onPeriodChange = vi.fn()
  const onMintClick = vi.fn()
  const utils = render(
    <ReliabilityMoversPanel
      period="7d"
      onPeriodChange={onPeriodChange}
      data={sample}
      loading={false}
      onMintClick={onMintClick}
      getDisplayName={m => m.name ?? m.url}
      getIconUrl={() => null}
      {...overrides}
    />,
    { wrapper: MemoryRouter },
  )
  return { onPeriodChange, onMintClick, ...utils }
}

describe('ReliabilityMoversPanel', () => {
  describe('7d/30d toggle', () => {
    it('marks the current period button active', () => {
      renderPanel({ period: '30d' })
      expect(screen.getByRole('button', { name: '30d' })).toHaveClass('active')
      expect(screen.getByRole('button', { name: '7d' })).not.toHaveClass('active')
    })

    it('calls onPeriodChange with the clicked period', () => {
      const { onPeriodChange } = renderPanel({ period: '7d' })
      fireEvent.click(screen.getByRole('button', { name: '30d' }))
      expect(onPeriodChange).toHaveBeenCalledWith('30d')
    })

    it('does not call onPeriodChange when clicking the already-active period', () => {
      const { onPeriodChange } = renderPanel({ period: '7d' })
      fireEvent.click(screen.getByRole('button', { name: '7d' }))
      expect(onPeriodChange).toHaveBeenCalledWith('7d')
    })
  })

  describe('empty state', () => {
    it('shows "No significant changes this period" under Risers when risers is empty', () => {
      renderPanel({ data: { risers: [], fallers: sample.fallers } })
      const messages = screen.getAllByText('No significant changes this period')
      expect(messages).toHaveLength(1)
    })

    it('shows "No significant changes this period" under Fallers when fallers is empty', () => {
      renderPanel({ data: { risers: sample.risers, fallers: [] } })
      const messages = screen.getAllByText('No significant changes this period')
      expect(messages).toHaveLength(1)
    })

    it('shows the empty message twice when both risers and fallers are empty (stable network)', () => {
      renderPanel({ data: { risers: [], fallers: [] } })
      expect(screen.getAllByText('No significant changes this period')).toHaveLength(2)
    })

    it('shows a skeleton (not "No data yet") while the request is still in flight', () => {
      const { container } = renderPanel({ data: undefined, loading: true })
      expect(container.querySelectorAll('.stats-movers-skeleton')).toHaveLength(2)
      expect(screen.queryByText('No data yet')).not.toBeInTheDocument()
      expect(screen.queryByText('No significant changes this period')).not.toBeInTheDocument()
    })

    it('shows "No data yet" only once the query has settled with no data (e.g. a failed fetch)', () => {
      const { container } = renderPanel({ data: undefined, loading: false })
      expect(screen.getAllByText('No data yet')).toHaveLength(2)
      expect(container.querySelectorAll('.stats-movers-skeleton')).toHaveLength(0)
      expect(screen.queryByText('No significant changes this period')).not.toBeInTheDocument()
    })

    it('keeps the previous rows visible (dimmed) while refreshing, never a skeleton', () => {
      const { container } = renderPanel({ data: sample, loading: false, refreshing: true })
      expect(screen.getByText('Riser Mint')).toBeInTheDocument()
      expect(screen.getByText('Faller Mint')).toBeInTheDocument()
      expect(container.querySelectorAll('.stats-movers-skeleton')).toHaveLength(0)
      expect(screen.queryByText('No data yet')).not.toBeInTheDocument()
    })
  })

  describe('riser/faller color differentiation', () => {
    it('gives a riser delta the "up" class and a "+" prefix', () => {
      renderPanel()
      const delta = screen.getByText('+12')
      expect(delta).toHaveClass('stats-movers-delta', 'up')
      expect(delta).not.toHaveClass('down')
    })

    it('gives a faller delta the "down" class with no "+" prefix (negative sign is native)', () => {
      renderPanel()
      const delta = screen.getByText('-9')
      expect(delta).toHaveClass('stats-movers-delta', 'down')
      expect(delta).not.toHaveClass('up')
    })
  })

  describe('mint click / display name', () => {
    it('calls onMintClick with the mint url when a row is clicked', () => {
      const { onMintClick } = renderPanel()
      fireEvent.click(screen.getByText('Riser Mint'))
      expect(onMintClick).toHaveBeenCalledWith('https://riser.example.com')
    })

    it('each row is a link to its Mint Detail (B3, review 2026-12-01)', () => {
      renderPanel()
      const link = screen.getByText('Riser Mint').closest('a')!
      expect(link).toHaveAttribute('href', '/mint/https%3A%2F%2Friser.example.com')
    })

    it('the name is one line with its full text in the title, the status dot before it (UI/UX review 2026-12-16, B1)', () => {
      const { container } = renderPanel({ getCurrent: () => ({ score: 80, online: true }) })
      const name = container.querySelector('.stats-movers-name')!
      expect(name.getAttribute('title')).toBe('Riser Mint')
      expect(name.firstElementChild).toHaveClass('stats-movers-dot', 'on')
      expect(name.querySelector('.stats-movers-nm')!.textContent).toBe('Riser Mint')
    })

    it('uses getDisplayName to render the row label', () => {
      renderPanel({ getDisplayName: () => 'Custom Label' })
      expect(screen.getAllByText('Custom Label')).toHaveLength(2)
    })
  })

  describe('footer (one-time audit-source note)', () => {
    it('renders the footer under the rows when given, and nothing extra when not', () => {
      const { container, rerender } = renderPanel({ footer: <p data-testid="note">switch note</p> })
      expect(screen.getByTestId('note')).toBeInTheDocument()
      expect(container.querySelector('.stats-movers-panel')?.lastElementChild).toBe(screen.getByTestId('note'))
      rerender(
        <ReliabilityMoversPanel period="7d" onPeriodChange={vi.fn()} data={sample} loading={false}
          onMintClick={vi.fn()} getDisplayName={m => m.name ?? m.url} getIconUrl={() => null} />,
      )
      expect(screen.queryByTestId('note')).toBeNull()
    })
  })

  describe('note (methodology note above the rows)', () => {
    it('renders right after the panel head, before the Risers label', () => {
      const { container } = renderPanel({ note: <p data-testid="mnote">methodology note</p> })
      const panel = container.querySelector('.stats-movers-panel')!
      const head = panel.querySelector('.stats-panel-head')!
      expect(head.nextElementSibling).toBe(screen.getByTestId('mnote'))
      const risers = panel.querySelector('.stats-movers-section-label.up')!
      expect(screen.getByTestId('mnote').compareDocumentPosition(risers) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })
  })
})

describe('S4 reasons text', () => {
  it('names the components that moved with a real minus sign, and nothing for none or unknown parts', async () => {
    const { reasonsText } = await import('../utils/moverReasons')
    expect(reasonsText([{ part: 'uptime', delta: -30 }, { part: 'audit', delta: -15 }])).toBe('Uptime \u221230, Audit \u221215')
    expect(reasonsText([{ part: 'nuts', delta: 3 }])).toBe('NUTs +3')
    expect(reasonsText(undefined)).toBeNull()
    expect(reasonsText([{ part: 'bogus', delta: 4 }])).toBeNull()
  })
})

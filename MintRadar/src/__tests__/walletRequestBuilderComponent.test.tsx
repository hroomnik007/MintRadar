// The "Build a request" section of /for-wallets (components/WalletRequestBuilder.tsx): state only, no storage, no
// request before Run, and every value goes through buildWalletRequest before it reaches a snippet.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, fireEvent, screen, within, cleanup, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { WalletRequestBuilder } from '@/components/WalletRequestBuilder'
import { WALLET_API_BASE, WALLET_EXAMPLES } from '@/constants/forWalletsPage'
import { TRACKED_NUTS } from '@/constants/nuts'

const BARE = `${WALLET_API_BASE}/wallets/mints`
const example = (id: string) => WALLET_EXAMPLES.find(e => e.id === id)!.code

let fetchSpy: ReturnType<typeof vi.fn>
let setItem: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  fetchSpy = vi.fn()
  vi.stubGlobal('fetch', fetchSpy)
  setItem = vi.spyOn(Storage.prototype, 'setItem')
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

const renderRaw = () => render(<MemoryRouter><WalletRequestBuilder /></MemoryRouter>)
// The form opens with the first starting point; most tests start from the empty one.
const renderBuilder = () => { const r = renderRaw(); fireEvent.click(screen.getByRole('button', { name: 'Reset' })); return r }
const curl = () => screen.getByLabelText('Request builder: curl').textContent
const fetchCode = () => screen.getByLabelText('Request builder: fetch').textContent
const more = () => screen.getByRole('button', { name: /More options/ })
const expand = () => { if (more().getAttribute('aria-expanded') === 'false') fireEvent.click(more()) }

describe('WalletRequestBuilder', () => {
  it('Pretty-print with jq: off at start, adds the suffix to curl only, removable, reset by Reset, no fetch and no storage writes', () => {
    renderBuilder()
    const box = screen.getByRole('checkbox', { name: 'Pretty-print with jq' }) as HTMLInputElement
    expect(box.checked).toBe(false)
    expect(document.getElementById(box.getAttribute('aria-describedby')!)!.textContent).toBe('Adds | jq . to the curl command. Needs jq installed.')
    const fetchBefore = fetchCode()
    fireEvent.click(box)
    expect(box.checked).toBe(true)
    expect(curl()).toBe(`curl -s "${BARE}" | jq .`)
    expect(fetchCode()).toBe(fetchBefore)
    fireEvent.click(screen.getByRole('radio', { name: 'SAT' }))
    fireEvent.change(screen.getByLabelText(/Minimum score/), { target: { value: '80' } })
    expect(curl()).toBe(`${example('list-curl')} | jq .`)
    expect(fetchCode()).toBe(example('list-fetch'))
    expect(more().textContent).not.toMatch(/set\)/)
    fireEvent.click(box)
    expect(curl()).toBe(example('list-curl'))
    fireEvent.click(box)
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(box.checked).toBe(false)
    expect(curl()).toBe(`curl -s "${BARE}"`)
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(setItem).not.toHaveBeenCalled()
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
  })

  it('with nothing set the output is the bare list request', () => {
    renderBuilder()
    expect(curl()).toBe(`curl -s "${BARE}"`)
    expect(fetchCode()).toContain(`fetch('${BARE}')`)
  })

  it('Unit SAT plus minScore 80 equals the list-curl and list-fetch examples', () => {
    renderBuilder()
    fireEvent.click(screen.getByRole('radio', { name: 'SAT' }))
    fireEvent.change(screen.getByLabelText(/Minimum score/), { target: { value: '80' } })
    expect(curl()).toBe(example('list-curl'))
    expect(fetchCode()).toBe(example('list-fetch'))
    expect(screen.getByLabelText(/Minimum score/).getAttribute('aria-valuetext')).toBe('80')
  })

  it('shows "any" at minScore 0', () => {
    renderBuilder()
    expect(screen.getByLabelText(/Minimum score/).getAttribute('aria-valuetext')).toBe('any')
    expect(document.querySelector('.wg-readout')!.textContent).toBe('any')
  })

  it('one chip per tracked NUT, and the chips build the nuts list', () => {
    renderBuilder()
    const group = screen.getByRole('group', { name: /Must support/ })
    expect(within(group).getAllByRole('checkbox')).toHaveLength(TRACKED_NUTS.length)
    fireEvent.click(within(group).getByRole('checkbox', { name: /NUT-12/ }))
    fireEvent.click(within(group).getByRole('checkbox', { name: /NUT-11/ }))
    expect(curl()).toContain('?nuts=11,12')
  })

  it('an invalid limit shows an error under the field and stays out of the output; the rest keeps working', () => {
    renderBuilder()
    fireEvent.click(screen.getByRole('radio', { name: 'EUR' }))
    const limit = screen.getByLabelText(/^Max results/)
    fireEvent.change(limit, { target: { value: '500' } })
    expect(limit.getAttribute('aria-invalid')).toBe('true')
    const msg = document.getElementById(limit.getAttribute('aria-describedby')!.split(' ').pop()!)!
    expect(msg.textContent).toMatch(/limit must be an integer from 1 to 200/)
    expect(curl()).toBe(`curl -s "${BARE}?unit=eur"`)
    expect(curl()).not.toContain('limit')
    fireEvent.change(limit, { target: { value: '50' } })
    expect(limit.getAttribute('aria-invalid')).toBeNull()
    expect(curl()).toContain('limit=50')
  })

  it('has no Other unit field; Unit stays a single choice', () => {
    renderBuilder()
    expand()
    expect(screen.queryByLabelText(/Other unit/)).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'SAT' }))
    fireEvent.click(screen.getByRole('radio', { name: 'EUR' }))
    expect(curl()).toBe(`curl -s "${BARE}?unit=eur"`)
    const unit = screen.getByRole('group', { name: /^Unit/ })
    expect(within(unit).getAllByRole('radio').filter(r => (r as HTMLInputElement).checked)).toHaveLength(1)
    expect(more().textContent).not.toMatch(/set\)/)
  })

  it('labels keep the parameter name and each field has its hint linked by aria-describedby', () => {
    renderBuilder()
    expand()
    const hintOf = (el: HTMLElement) => document.getElementById(el.getAttribute('aria-describedby')!.split(' ')[0]!)!.textContent
    const limit = screen.getByLabelText(/^Max results/)
    expect(document.querySelector(`label[for="${limit.id}"] code`)!.textContent).toBe('limit')
    expect(hintOf(limit)).toBe('How many mints to return, 1 to 200 (default 100).')
    const eligible = screen.getByRole('group', { name: /^Eligible mints/ })
    expect(within(eligible).getByText('eligible')).toBeTruthy()
    expect(hintOf(eligible)).toBe('true: online, scored, not a test mint, first seen 14 or more days ago and checked in the last 3 hours. false: only the others.')
    const since = screen.getByLabelText(/Changed since/)
    expect(hintOf(since)).toMatch(/^Only mints whose public data \(.*\) changed after this time\. Score and status changes are not included\. Accepts an ISO 8601 time with Z or an offset, a date, or UNIX seconds\.$/)
  })

  it('the slider fill variable follows the value as a percentage from 0 to 100', () => {
    renderBuilder()
    const range = screen.getByLabelText(/Minimum score/) as HTMLInputElement
    expect(range.style.getPropertyValue('--wg-fill')).toBe('0%')
    fireEvent.change(range, { target: { value: '70' } })
    expect(range.style.getPropertyValue('--wg-fill')).toBe('70%')
    fireEvent.change(range, { target: { value: '9999' } })
    expect(range.style.getPropertyValue('--wg-fill')).toBe('100%')
    fireEvent.change(range, { target: { value: '-5' } })
    expect(range.style.getPropertyValue('--wg-fill')).toBe('0%')
  })

  it('"More options" is collapsed by default, controls its panel and counts the fields set', () => {
    renderBuilder()
    const btn = more()
    expect(btn.getAttribute('aria-expanded')).toBe('false')
    const panel = document.getElementById(btn.getAttribute('aria-controls')!)!
    expect(panel.hidden).toBe(true)
    expect(btn.textContent).not.toMatch(/set\)/)
    fireEvent.click(btn)
    expect(panel.hidden).toBe(false)
    fireEvent.click(screen.getByRole('radio', { name: 'true' }))
    expect(more().textContent).toContain('(1 set)')
    fireEvent.click(screen.getByRole('checkbox', { name: /Test mints/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /^facts$/ }))
    fireEvent.change(screen.getByLabelText(/Max input fee/), { target: { value: '100' } })
    expect(more().textContent).toContain('(4 set)')
    fireEvent.click(screen.getByRole('checkbox', { name: /Test mints/ }))
    expect(more().textContent).toContain('(3 set)')
    expect(curl()).toContain('eligible=true')
    expect(curl()).toContain('include=facts')
    expect(curl()).toContain('maxInputFeePpk=100')
  })

  it('Reset returns the form to its initial state and collapses More options', () => {
    renderBuilder()
    fireEvent.click(screen.getByRole('radio', { name: 'USD' }))
    fireEvent.change(screen.getByLabelText(/Minimum score/), { target: { value: '50' } })
    expand()
    fireEvent.click(screen.getByRole('checkbox', { name: /Offline/ }))
    fireEvent.change(screen.getByLabelText(/^Max results/), { target: { value: '500' } })
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(curl()).toBe(`curl -s "${BARE}"`)
    expect(more().getAttribute('aria-expanded')).toBe('false')
    expect(more().textContent).not.toMatch(/set\)/)
    expect((screen.getByLabelText(/^Max results/) as HTMLInputElement).value).toBe('')
    expect(screen.getByLabelText(/^Max results/).getAttribute('aria-invalid')).toBeNull()
    expect((screen.getByLabelText(/Minimum score/) as HTMLInputElement).value).toBe('0')
    expect((screen.getByRole('radio', { name: 'USD' }) as HTMLInputElement).checked).toBe(false)
  })

  it('never calls fetch and never writes to localStorage or sessionStorage (one spy covers both: both are Storage)', () => {
    renderBuilder()
    fireEvent.click(screen.getByRole('radio', { name: 'SAT' }))
    fireEvent.change(screen.getByLabelText(/Minimum score/), { target: { value: '80' } })
    fireEvent.click(screen.getAllByRole('checkbox')[0]!)
    expand()
    fireEvent.change(screen.getByLabelText(/Changed since/), { target: { value: '2026-10-20' } })
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(setItem).not.toHaveBeenCalled()
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
  })

  it('has unique code block titles, labelled groups and a link to the polling section', () => {
    renderBuilder()
    expand()
    const link = screen.getByRole('link', { name: 'How often to fetch' })
    expect(link.getAttribute('href')).toBe('/#polling')
    expect(screen.getByText(/This is a single request\. To fetch repeatedly, see/)).toBeTruthy()
    expect(screen.getAllByRole('group').length).toBeGreaterThanOrEqual(4)
    expect(document.querySelector('[data-param],[data-field],[data-code]')).toBeNull()
    expect(document.body.textContent).not.toMatch(/undefined|NaN|\bnull\b/)
  })

  it('renders hostile text as text and leaves it out of the output', () => {
    renderBuilder()
    expand()
    fireEvent.change(screen.getByLabelText(/Changed since/), { target: { value: '<img src=x onerror=alert(1)>' } })
    expect(document.querySelector('img')).toBeNull()
    expect(curl()).toBe(`curl -s "${BARE}"`)
  })

  it('opens with the quick-start request; a starting point replaces the whole form and is marked until the form changes', () => {
    renderRaw()
    expect(curl()).toBe(example('list-curl'))
    const pressed = () => screen.getAllByRole('button', { pressed: true }).map(b => b.textContent)
    expect(pressed()).toEqual(['Sat, score 80+'])
    fireEvent.click(screen.getByRole('button', { name: 'For Nutzaps' }))
    expect(curl()).toBe(`curl -s "${BARE}?unit=sat&nuts=11,12"`)
    expect(pressed()).toEqual(['For Nutzaps'])
    fireEvent.click(screen.getByRole('button', { name: 'Every mint' }))
    for (const p of ['includeOffline', 'includeArchived', 'includeTest', 'includeUnscored']) expect(curl()).toContain(`${p}=true`)
    expect(curl()).not.toContain('nuts=')
    fireEvent.click(screen.getByRole('radio', { name: 'EUR' }))
    expect(screen.queryAllByRole('button', { pressed: true })).toHaveLength(0)
  })

  const mint = (i: number) => ({ url: `https://m${i}.example`, name: i === 2 ? null : `Mint ${i}`, status: 'online', score: i === 3 ? null : 90 - i, uptime30dPct: 99 })
  const answer = (n: number, total = n) => ({ ok: true, json: () => Promise.resolve({ methodology: 19, count: n, total, mints: Array.from({ length: n }, (_, i) => mint(i + 1)) }) })
  const run = () => fireEvent.click(screen.getAllByRole('button', { name: 'Run' })[0]!)
  const tabs = () => screen.getAllByRole('tab').map(t => t.textContent)

  it('Run asks this site for exactly the built request, once, and shows the first mints and the JSON', async () => {
    fetchSpy.mockResolvedValue(answer(7, 9))
    renderRaw()
    expect(tabs()).toEqual(['curl', 'JavaScript'])
    run()
    await waitFor(() => expect(tabs()).toEqual(['Result · 9', 'JSON', 'curl', 'JavaScript']))
    expect(fetchSpy.mock.calls).toEqual([['/api/v1/wallets/mints?unit=sat&minScore=80']])
    const panel = screen.getByRole('tabpanel')
    expect(within(panel).getAllByRole('listitem').map(l => l.textContent)).toEqual([
      '89 scoreMint 1m1.example99%30 days', '88 scorem2.examplem2.example99%30 days', '– scoreMint 3m3.example99%30 days',
      '86 scoreMint 4m4.example99%30 days', '85 scoreMint 5m5.example99%30 days', '2 more in the answer',
    ])
    expect(panel.textContent).toContain('9 mints match, the limit returns 7 of them.')
    fireEvent.click(screen.getByRole('tab', { name: 'JSON' }))
    expect((JSON.parse(screen.getByLabelText('Answer (JSON)').textContent!) as { mints: unknown[] }).mints).toHaveLength(1)
    expect(screen.getByRole('tabpanel').textContent).toContain('Shortened to the first of 7 mints.')
    expect(setItem).not.toHaveBeenCalled()
  })

  it('a result of an older request is marked, no match is said, and a failure offers another try', async () => {
    fetchSpy.mockResolvedValueOnce(answer(0)).mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce(answer(1))
    renderRaw()
    run()
    await waitFor(() => expect(screen.getByText('No mint matches.')).toBeTruthy())
    expect(screen.queryByText(/Run it again/)).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'EUR' }))
    expect(screen.getByText('You changed the request. Run it again to update the result.')).toBeTruthy()
    run()
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('The request failed.'))
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(tabs()[0]).toBe('Result · 1'))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByText(/Run it again/)).toBeNull()
  })

  it('the tabs move with the arrow keys and only the chosen one is a tab stop', () => {
    renderRaw()
    const [first, second] = screen.getAllByRole('tab')
    expect([first!.tabIndex, second!.tabIndex]).toEqual([0, -1])
    fireEvent.keyDown(first!, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(second)
    expect(second!.getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(second!, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(first)
  })
})

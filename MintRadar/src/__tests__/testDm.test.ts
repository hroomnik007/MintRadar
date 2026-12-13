import { describe, it, expect } from 'vitest'
import { parseTestDmResponse } from '@/core/nostr/notificationSubscription'
import { testDmResultText } from '@/utils/notifyTexts'

// The test DM (2026-12-10): the server's answer is checked field by field, and the line after the button says how
// many relays took the test and how the newest alert went.
const NOW = Date.parse('2026-12-10T12:00:00Z')
const nameOf = (url: string) => (url === 'https://a.example' ? 'Alpha' : url)

describe('parseTestDmResponse', () => {
  it('accepts the server shape, with or without a last alert', () => {
    expect(parseTestDmResponse({ relaysOk: 3, relaysTotal: 14, lastAlert: null }))
      .toEqual({ ok: true, relaysOk: 3, relaysTotal: 14, lastAlert: null })
    const lastAlert = { mintUrl: 'https://a.example', at: '2026-12-10T10:00:00.000Z', relaysOk: 0, relaysTotal: 14 }
    expect(parseTestDmResponse({ relaysOk: 0, relaysTotal: 14, lastAlert })).toEqual({ ok: true, relaysOk: 0, relaysTotal: 14, lastAlert })
  })
  it('rejects anything else', () => {
    for (const body of [null, 'x', {}, { relaysOk: -1, relaysTotal: 2, lastAlert: null }, { relaysOk: 1.5, relaysTotal: 2, lastAlert: null },
      { relaysOk: 1, relaysTotal: 2 }, { relaysOk: 1, relaysTotal: 2, lastAlert: { mintUrl: 'u', at: 'never', relaysOk: 1, relaysTotal: 1 } },
      { relaysOk: 1, relaysTotal: 2, lastAlert: 'x' }]) {
      expect(parseTestDmResponse(body)).toBeNull()
    }
  })
})

describe('testDmResultText', () => {
  it('says how many relays accepted the test and how the newest alert went', () => {
    expect(testDmResultText({ ok: true, relaysOk: 9, relaysTotal: 14, lastAlert: null }, nameOf, NOW))
      .toBe('Test message sent: 9 of 14 relays accepted it.')
    expect(testDmResultText({ ok: true, relaysOk: 9, relaysTotal: 14, lastAlert: { mintUrl: 'https://a.example', at: '2026-12-10T10:00:00Z', relaysOk: 6, relaysTotal: 14 } }, nameOf, NOW))
      .toBe('Test message sent: 9 of 14 relays accepted it. Last alert (Alpha): 2h ago, 6 of 14 relays.')
    expect(testDmResultText({ ok: true, relaysOk: 0, relaysTotal: 14, lastAlert: { mintUrl: 'https://a.example', at: '2026-12-10T11:30:00Z', relaysOk: 0, relaysTotal: 14 } }, nameOf, NOW))
      .toBe('No relay accepted the test message. Check the DM relays in your Nostr app. Last alert (Alpha): 30 min ago, no relay accepted it.')
  })
  it('turns failures into direction', () => {
    expect(testDmResultText({ ok: false, reason: 'no-alerts' }, nameOf)).toBe('Turn on alerts for a mint first.')
    expect(testDmResultText({ ok: false, reason: 'unavailable' }, nameOf)).toBe('Alerts are not being sent right now. Try again later.')
    expect(testDmResultText({ ok: false, reason: 'rate-limited' }, nameOf)).toBe('Too many requests. Try again later.')
    expect(testDmResultText({ ok: false, reason: 'rejected' }, nameOf)).toBe("Couldn't send a test message. Try again.")
  })
})

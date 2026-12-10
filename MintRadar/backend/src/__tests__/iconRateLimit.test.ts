import { describe, it, expect, vi } from 'vitest'
import type { Request, Response, NextFunction } from 'express'
import { rateLimitMiddleware, ICON_RATE_LIMIT_MAX, RATE_LIMIT_EXEMPT, iconRateLimitStore, readRateLimitStore } from '../rateLimits.js'

// /api/mint/icon has its own per-IP budget (2026-12-10 hardening, audit run-5; it was exempt): large enough for cold
// Dashboard loads behind a NAT, and it neither eats from nor is eaten by the read budget of the page's other requests.
function call(path: string, ip: string): { status: number | null; next: boolean } {
  const out = { status: null as number | null, next: false }
  const res = {
    setHeader: vi.fn(),
    status(code: number) { out.status = code; return this },
    end: vi.fn(),
    json: vi.fn(),
  } as unknown as Response
  rateLimitMiddleware({ path, ip, socket: {} } as unknown as Request, res, (() => { out.next = true }) as NextFunction)
  return out
}

describe('icon rate limit', () => {
  it('is no longer exempt, allows ICON_RATE_LIMIT_MAX a minute per address, then 429 without a body', () => {
    iconRateLimitStore.clear()
    expect(RATE_LIMIT_EXEMPT.has('/api/mint/icon')).toBe(false)
    for (let i = 0; i < ICON_RATE_LIMIT_MAX; i++) expect(call('/api/mint/icon', '9.9.9.9').next).toBe(true)
    expect(call('/api/mint/icon', '9.9.9.9')).toEqual({ status: 429, next: false })
    // another address has its own budget
    expect(call('/api/mint/icon', '8.8.8.8').next).toBe(true)
  })

  it('uses its own counter: icons do not use up the read budget of the page', () => {
    iconRateLimitStore.clear()
    readRateLimitStore.clear()
    for (let i = 0; i < 300; i++) call('/api/mint/icon', '7.7.7.7')
    expect(readRateLimitStore.has('7.7.7.7')).toBe(false)
    expect(call('/api/mints/known', '7.7.7.7').next).toBe(true)
  })
})

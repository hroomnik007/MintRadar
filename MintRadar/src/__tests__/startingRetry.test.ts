import { describe, it, expect, vi } from 'vitest'
import { withStartingRetry } from '@/core/startingRetry'

const starting = () => new Response(JSON.stringify({ error: 'starting' }), { status: 503, headers: { 'Retry-After': '2' } })
const ok = () => new Response('{"a":1}', { status: 200 })

describe('withStartingRetry', () => {
  it('repeats a GET /api/ request that gets 503 starting, after the wait', async () => {
    const base = vi.fn().mockResolvedValueOnce(starting()).mockResolvedValueOnce(starting()).mockResolvedValueOnce(ok())
    const sleep = vi.fn().mockResolvedValue(undefined)
    const res = await withStartingRetry(base as unknown as typeof fetch, sleep)('/api/stats')
    expect(res.status).toBe(200)
    expect(base).toHaveBeenCalledTimes(3)
    expect(sleep).toHaveBeenCalledWith(2000)
  })
  it('gives up after three repeats and returns the 503', async () => {
    const base = vi.fn().mockImplementation(() => Promise.resolve(starting()))
    const res = await withStartingRetry(base as unknown as typeof fetch, async () => {})('/api/stats')
    expect(res.status).toBe(503)
    expect(base).toHaveBeenCalledTimes(4)
  })
  it('leaves other answers, other bodies, POSTs and other origins alone', async () => {
    const other = vi.fn().mockResolvedValue(new Response('{"error":"busy"}', { status: 503 }))
    expect((await withStartingRetry(other as unknown as typeof fetch, async () => {})('/api/stats')).status).toBe(503)
    expect(other).toHaveBeenCalledTimes(1)
    const post = vi.fn().mockResolvedValue(starting())
    await withStartingRetry(post as unknown as typeof fetch, async () => {})('/api/x', { method: 'POST' })
    expect(post).toHaveBeenCalledTimes(1)
    const cross = vi.fn().mockResolvedValue(starting())
    await withStartingRetry(cross as unknown as typeof fetch, async () => {})('https://elsewhere.example/api/x')
    expect(cross).toHaveBeenCalledTimes(1)
  })
})

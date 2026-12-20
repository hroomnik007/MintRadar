import { describe, it, expect } from 'vitest'
import express from 'express'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { serverTiming } from '../serverTiming.js'

describe('serverTiming', () => {
  it('adds app;dur to the response, also for a JSON body', async () => {
    const app = express()
    app.use(serverTiming)
    app.get('/x', (_req, res) => { res.json({ a: 1 }) })
    const server = createServer(app)
    await new Promise<void>(r => server.listen(0, r))
    const port = (server.address() as AddressInfo).port
    const res = await fetch(`http://127.0.0.1:${port}/x`)
    server.close()
    expect(res.headers.get('server-timing')).toMatch(/^app;dur=\d+(\.\d)?$/)
    expect(await res.json()).toEqual({ a: 1 })
  })
})

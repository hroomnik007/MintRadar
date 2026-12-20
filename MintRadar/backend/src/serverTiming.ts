// P6 (report 2026-12-20): a `Server-Timing: app;dur=<ms>` header on every response, the time the app spent from the
// request arriving to its headers being written. DevTools shows it in the request's Timing tab, so "slow" can be told apart
// into the app (this number) and the network (the rest). Only a duration: no path, query or identity.
import type { NextFunction, Request, Response } from 'express'

// Not on /api/mint/icon: its answers must be identical in every header so that nothing tells why an icon is not served
// (a duration would be such a difference).
export function serverTiming(req: Request, res: Response, next: NextFunction): void {
  if (req.path.startsWith('/api/mint/icon') || req.path.startsWith('/api/v1/mint/icon')) { next(); return }
  const start = process.hrtime.bigint()
  const writeHead = res.writeHead.bind(res) as (...args: unknown[]) => Response
  res.writeHead = ((...args: unknown[]) => {
    if (!res.headersSent && !res.hasHeader('Server-Timing')) {
      const ms = Number(process.hrtime.bigint() - start) / 1e6
      res.setHeader('Server-Timing', `app;dur=${ms.toFixed(1)}`)
    }
    return writeHead(...args)
  }) as typeof res.writeHead
  next()
}

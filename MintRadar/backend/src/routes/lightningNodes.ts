// POST /api/lightning/nodes { keys: [...] }: the public Lightning nodes of a payment's recipient (lnNodeLookup.ts).
import { Router, type Request, type Response } from 'express'
import { rateLimitKey } from '../mintAdmission.js'
import { checkNodeLookupRateLimit } from '../rateLimits.js'
import { lookupNodes, nodeKeysOf } from '../lnNodeLookup.js'

export const router = Router()

router.post('/api/lightning/nodes', (req: Request, res: Response): void => {
  res.set('Cache-Control', 'no-store')
  const keys = nodeKeysOf(req.body)
  if (!keys) { res.status(400).json({ error: 'body_not_allowed' }); return }
  const limit = checkNodeLookupRateLimit(rateLimitKey(req.ip ?? req.socket.remoteAddress))
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000))))
    res.status(429).json({ error: 'rate_limited' })
    return
  }
  // Never log the keys. lookupNodes() does not reject.
  void lookupNodes(keys).then(nodes => { res.json({ nodes }) })
})

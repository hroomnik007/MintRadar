// Token Inspector relay (2026-12-13 review, U5; mintRelay.ts has the rules): GET and POST /api/mint/relay?mint=&path=.
import { Router, type Request, type Response } from 'express'
import { IS_DEV } from '../serverConfig.js'
import { rateLimitKey } from '../mintAdmission.js'
import { checkRelayCheckstateRateLimit } from '../rateLimits.js'
import { relayPathFor, checkstateBody, meltQuoteIdOf, MELT_QUOTE_PATH, trackedMintUrl, relayGet, relayCheckstate, relayMeltQuote, takeCheckstateBudget, type RelayAnswer } from '../mintRelay.js'

export const router = Router()

function relayError(res: Response, status: number, code: string): void {
  res.status(status).set('Cache-Control', 'no-store').json({ error: code })
}

/**
 * Said in a header as well: the status and body of a tracked mint are passed on as they are, so it could write the same
 * JSON itself and have the browser contact it directly. No header of the mint is ever passed on.
 */
function notTracked(res: Response): void {
  res.setHeader('X-MintRadar-Not-Tracked', '1')
  relayError(res, 404, 'not_tracked')
}

function send(res: Response, answer: RelayAnswer | null): void {
  if (!answer) { relayError(res, 502, 'mint_unreachable'); return }
  // The mint's own status and JSON body (a mint error is { detail, code }, which the browser library reads).
  res.status(answer.status).set('Cache-Control', 'no-store').type('application/json').send(answer.body)
}

router.get('/api/mint/relay', (req: Request, res: Response): void => {
  const path = relayPathFor('GET', req.query['path'])
  if (!path) { relayError(res, 400, 'path_not_allowed'); return }
  trackedMintUrl(req.query['mint'])
    .then(async mint => {
      if (!mint) { notTracked(res); return }
      const answer = await relayGet(mint, path)
      if (answer === 'busy') {
        res.setHeader('Retry-After', '60')
        relayError(res, 429, 'mint_busy')
        return
      }
      send(res, answer)
    })
    .catch((err: unknown) => {
      if (IS_DEV) console.error('[/api/mint/relay]', err)
      relayError(res, 500, 'internal')
    })
})

router.post('/api/mint/relay', (req: Request, res: Response): void => {
  const path = relayPathFor('POST', req.query['path'])
  if (!path) { relayError(res, 400, 'path_not_allowed'); return }
  // Only { Ys: [...] } with valid points: never a proof, secret or token (the body forwarded is rebuilt from the Ys).
  // For a withdrawal's state only { quote: "<id>" }.
  const isMeltQuote = path === MELT_QUOTE_PATH
  const body = isMeltQuote ? meltQuoteIdOf(req.body) : checkstateBody(req.body)
  if (!body) { relayError(res, 400, 'body_not_allowed'); return }
  const limit = checkRelayCheckstateRateLimit(rateLimitKey(req.ip ?? req.socket.remoteAddress))
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000))))
    relayError(res, 429, 'rate_limited')
    return
  }
  trackedMintUrl(req.query['mint'])
    .then(async mint => {
      if (!mint) { notTracked(res); return }
      if (!takeCheckstateBudget(mint)) {
        res.setHeader('Retry-After', '60')
        relayError(res, 429, 'mint_busy')
        return
      }
      send(res, await (isMeltQuote ? relayMeltQuote(mint, body) : relayCheckstate(mint, body)))
    })
    .catch((err: unknown) => {
      // Never log the request body (the Ys, the quote id).
      if (IS_DEV) console.error('[/api/mint/relay POST]', err instanceof Error ? err.message : 'error')
      relayError(res, 500, 'internal')
    })
})

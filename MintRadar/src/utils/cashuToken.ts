// Cashu token decoding, backed by the official @cashu/cashu-ts library.
//
// getTokenMetadata() is the primary path: it decodes both cashuA… (base64
// JSON) and cashuB… (CBOR) tokens purely locally — no network request, no keysets
// needed — which is exactly what the Token Inspector wants for a paste-and-look
// tool. The heavier full decode (proofs + DLEQ) lives in decodeTokenWithMint()
// below and needs the mint online.
import { CheckStateEnum, getDecodedToken, getTokenMetadata, verifyMintSignatures, type Proof } from '@cashu/cashu-ts'
import { createMintWallet } from '@/utils/mintRequest'
import type { TokenRun } from '@/utils/tokenRun'
import { inputFeeFor } from '@/utils/feeExamples'
import { tokenKeysetIdsRaw, unsupportedKeysetIds } from '@/utils/tokenKeysetIds'

export interface TokenInfo {
  mint: string
  amount: number
  unit: string
  /** Number of proofs in the token, or null when the encoding doesn't expose them. */
  proofsCount: number | null
  /** The token encoding by its prefix: "cashuB" or "cashuA" (not "v3"/"v4", which now also name keyset versions). */
  version: string
  memo: string | null
  /** Distinct keyset ids the proofs carry (empty when the encoding does not expose them locally). */
  keysetIds: string[]
  /** Distinct NUT-10 secret kinds the proofs are locked with ("P2PK", "HTLC", …); empty for plain secrets. */
  conditions: string[]
  /** Keyset ids of the token in a format the inspector cannot check yet (version byte above MAX_SUPPORTED_KEYSET_VERSION_BYTE); usually empty. */
  unsupportedKeysetIds: string[]
}

/**
 * Local only: the keyset ids and spending-condition kinds, read from the token itself. Never throws.
 * cashu-ts 5: getTokenMetadata() no longer returns the proofs (incompleteProofs became proofAmounts), so both come from
 * getDecodedToken(token, []); a token with short keyset ids (v2) needs the mint's keysets and shows neither until then.
 */
function localProofFacts(token: string): { keysetIds: string[]; conditions: string[] } {
  const conditions = new Set<string>()
  const keysetIds = new Set<string>()
  try {
    for (const p of getDecodedToken(token, []).proofs) {
      if (typeof p.id === 'string' && p.id) keysetIds.add(p.id)
      if (typeof p.secret !== 'string' || !p.secret.startsWith('[')) continue
      try {
        const parsed: unknown = JSON.parse(p.secret)
        if (Array.isArray(parsed) && typeof parsed[0] === 'string' && parsed[0]) conditions.add(parsed[0].slice(0, 32))
      } catch { /* a plain secret that merely starts with "[" */ }
    }
  } catch { /* short ids need the mint's keysets: left to the Verify part */ }
  return { keysetIds: [...keysetIds], conditions: [...conditions] }
}

/**
 * Pasted tokens often arrive with a line break or stray spaces in the middle (mail
 * clients, chat apps, terminal wrapping). A Cashu token never contains whitespace, so
 * ALL of it is stripped — not just the ends — before parsing and before the token is
 * put into any wallet link.
 */
export function stripTokenWhitespace(raw: string): string {
  return raw.replace(/\s+/g, '')
}

function tokenVersionLabel(token: string): string {
  if (token.startsWith('cashuB')) return 'cashuB'
  if (token.startsWith('cashuA')) return 'cashuA'
  return 'unknown'
}

/** Thrown before any mint request when the token's keysets use a format the inspector cannot check yet (newer than keysets v3). */
export class UnsupportedKeysetError extends Error {
  constructor(readonly ids: string[]) {
    super('Unsupported keyset version')
    this.name = 'UnsupportedKeysetError'
  }
}

function assertSupportedKeysets(info: TokenInfo): void {
  if (info.unsupportedKeysetIds.length > 0) throw new UnsupportedKeysetError(info.unsupportedKeysetIds)
}

export interface TokenParseResult {
  info: TokenInfo | null
  error: string | null
}

// NUT-01: "For Bitcoin, ISO 4217 currencies (and stablecoins pegged to those
// currencies), Keyset amount values MUST represent an amount in the Minor Unit of that
// currency." So a `usd` token carrying amount 20 is 20 cents ($0.20), not $20.
//
// The exponent is per-currency, NOT a blanket 2 — the spec's own examples are usd → 2
// (1 = 1 cent), jpy → 0 (1 = 1 JPY) and bhd → 3 (1 = 1 fils). A hardcoded /100 would
// silently inflate jpy by 100x and deflate bhd by 10x, so the exponent is looked up.
//
// `sat` is itself Bitcoin's minor unit (and `msat`/`auth` are plain counts), so they are
// deliberately absent here and render as whole numbers.
const MINOR_UNIT_EXPONENT: Record<string, number> = {
  usd: 2, eur: 2, gbp: 2, chf: 2, cad: 2, aud: 2, nzd: 2, cny: 2, hkd: 2,
  sek: 2, nok: 2, dkk: 2, pln: 2, czk: 2, brl: 2, mxn: 2, zar: 2, inr: 2, try: 2,
  jpy: 0, krw: 0, isk: 0, huf: 0, clp: 0, vnd: 0,
  bhd: 3, kwd: 3, omr: 3, jod: 3, tnd: 3,
  // Stablecoins inherit the minor unit of the currency they are pegged to.
  usdt: 2, usdc: 2, dai: 2, eurc: 2, gyen: 0,
}

const CURRENCY_SYMBOL: Record<string, string> = {
  usd: '$', usdt: '$', usdc: '$', dai: '$',
  eur: '€', eurc: '€',
  gbp: '£',
  jpy: '¥', gyen: '¥',
  cny: '¥',
  inr: '₹',
  krw: '₩',
  brl: 'R$',
}

/**
 * Render a token's raw amount the way a human reads it, honouring the unit's NUT-01
 * minor-unit exponent. An unrecognised or future unit falls back to the raw integer
 * rather than guessing an exponent — better a plain number than a wrong one.
 */
export function formatTokenAmount(amount: number, unit: string): string {
  const key = unit.trim().toLowerCase()
  const exponent = MINOR_UNIT_EXPONENT[key]
  if (exponent === undefined) return amount.toLocaleString()

  // Integer math throughout — dividing by 100 in floating point would round amounts
  // like 1234567890 incorrectly, and this is money.
  const negative = amount < 0
  const abs = Math.abs(Math.trunc(amount))
  const divisor = 10 ** exponent
  const whole = Math.floor(abs / divisor)
  const frac = abs % divisor

  const wholeText = whole.toLocaleString()
  const body = exponent === 0 ? wholeText : `${wholeText}.${String(frac).padStart(exponent, '0')}`
  const symbol = CURRENCY_SYMBOL[key] ?? ''
  return `${negative ? '-' : ''}${symbol}${body}`
}

/** True when `formatTokenAmount` already prefixes the amount with a currency symbol, so a
 *  separate unit label under it would only repeat it. Units without a symbol (sat, msat,
 *  unknown units) render a bare number and keep the label. */
export function amountCarriesCurrencySymbol(unit: string): boolean {
  const key = unit.trim().toLowerCase()
  return MINOR_UNIT_EXPONENT[key] !== undefined && (CURRENCY_SYMBOL[key] ?? '') !== ''
}

/** The one sentence shown for a cashuA / cashuB string that cannot be decoded (no library error text). */
export const INVALID_TOKEN_MESSAGE = 'This does not look like a valid Cashu token.'

/**
 * Decode a Cashu token to its metadata. Never throws — an undecodable token
 * comes back as `{ info: null, error }` so the caller can render a message
 * instead of crashing.
 */
export function parseCashuToken(raw: string): TokenParseResult {
  const token = stripTokenWhitespace(raw)
  if (!token) return { info: null, error: 'Paste a Cashu token first.' }
  if (!token.startsWith('cashuA') && !token.startsWith('cashuB')) {
    return { info: null, error: 'Not a Cashu token — expected a string starting with cashuB or cashuA.' }
  }

  try {
    const meta = getTokenMetadata(token)
    const amount = Number(meta.amount.toString())
    return {
      info: {
        mint: meta.mint,
        amount: Number.isFinite(amount) ? amount : 0,
        unit: meta.unit,
        proofsCount: meta.proofAmounts.length > 0 ? meta.proofAmounts.length : null,
        version: tokenVersionLabel(token),
        memo: meta.memo ?? null,
        ...localProofFacts(token),
        unsupportedKeysetIds: unsupportedKeysetIds(tokenKeysetIdsRaw(token) ?? []),
      },
      error: null,
    }
  } catch {
    // The decoder's own message ("Malformed UTF-8 sequence", "Unexpected end of data", ...) is technical and says nothing the visitor can act on: never shown.
    return { info: null, error: INVALID_TOKEN_MESSAGE }
  }
}

const MAX_MINT_URL_LENGTH = 500

/** Thrown when a pasted token's `mint` field is not a safe, public https URL. */
export class InvalidMintUrlError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'InvalidMintUrlError'
  }
}

// Loopback / private / link-local / ULA / unspecified / CGNAT host patterns,
// plus `localhost`. Not a full IP parser — enough to stop the obvious "point
// the token's mint at an internal service" case.
function isNonPublicHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '')
  if (h === 'localhost' || h.endsWith('.localhost')) return true
  if (h === '' || h === '0.0.0.0' || h === '::' || h === '::1') return true
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) {
    const [a, b] = h.split('.').map(Number)
    if (a === 0 || a === 127 || a === 10) return true
    if (a === 192 && b === 168) return true
    if (a === 169 && b === 254) return true
    if (a === 172 && b! >= 16 && b! <= 31) return true
    if (a === 100 && b! >= 64 && b! <= 127) return true // CGNAT 100.64/10
  }
  if (/^f[cd][0-9a-f]{2}:/.test(h)) return true   // ULA fc00::/7
  if (/^fe[89ab][0-9a-f]:/.test(h)) return true   // link-local fe80::/10
  return false
}

/**
 * Guard the mint URL extracted from a *pasted* (fully user-controlled) Cashu
 * token before ANY code path uses it for a network request. Anyone can craft a
 * token whose `mint` field points at an attacker-chosen host — including an
 * internal port/service on the victim's network — so require an https:// URL
 * with a public host and a sane length, consistent with core/mint/api.ts's
 * validateUrl() and the MintDetail "Test latency" guard (2026-09-07 audit, L4).
 * Throws InvalidMintUrlError with a user-facing message.
 */
export function assertProbeableMintUrl(mint: string): void {
  if (typeof mint !== 'string' || mint.length === 0) {
    throw new InvalidMintUrlError("This token doesn't name a mint URL.")
  }
  if (mint.length > MAX_MINT_URL_LENGTH) {
    throw new InvalidMintUrlError('The mint URL in this token is unreasonably long — not contacting it.')
  }
  let url: URL
  try {
    url = new URL(mint)
  } catch {
    throw new InvalidMintUrlError(`The token's mint URL is malformed — not contacting it.`)
  }
  if (url.protocol !== 'https:') {
    throw new InvalidMintUrlError(`The token's mint URL is not https:// — refusing to contact it.`)
  }
  if (isNonPublicHost(url.hostname)) {
    throw new InvalidMintUrlError(`The token's mint URL points at a non-public host (${url.hostname}) — refusing to contact it.`)
  }
}

export interface DecodedProof {
  proof: Proof
  /** Whether this proof actually carries a NUT-12 DLEQ payload at all. */
  hasDleq: boolean
  /** null when the keyset for this proof couldn't be resolved from the mint. */
  dleqValid: boolean | null
}

export interface FullTokenDecode {
  info: TokenInfo
  proofs: DecodedProof[]
  /** How many proofs carried a DLEQ payload that could be checked. */
  proofsWithDleq: number
  /** True only when every proof carries a DLEQ proof AND all of them verify. */
  allDleqValid: boolean
  /** Status and input fee of each keyset the proofs use, from the keysets the mint listed during loadMint. */
  keysets: TokenFeeFacts
}

/** What the mint says about one keyset the token's proofs use. */
export interface KeysetLookup {
  active: boolean
  /** null: the keyset states no (valid) input_fee_ppk; NUT-02 says 0 then (same rule as feeExamples.ts). */
  inputFeePpk: number | null
}

export interface TokenKeysetFact {
  id: string
  /** Number of the token's proofs from this keyset. */
  proofs: number
  /** unknown: the mint does not list this keyset id. */
  status: 'active' | 'inactive' | 'unknown'
  /** The keyset's input_fee_ppk (absent = 0, NUT-02); null when the keyset is unknown. */
  inputFeePpk: number | null
}

export interface TokenFeeFacts {
  keysets: TokenKeysetFact[]
  /**
   * NUT-02 input fee of spending all of the token's proofs in one swap (which is what claiming it is):
   * ceil(sum of each proof's keyset input_fee_ppk / 1000), in the keysets' unit. null when any keyset is
   * unknown: never guessed.
   */
  fee: number | null
}

/**
 * Keyset status and the exact claim fee for a token whose proofs carry `proofKeysetIds` (one entry per proof).
 * Pure: `lookup` answers from keysets the caller already has (the live ones from Verify, or stored ones).
 */
export function tokenFeeFacts(proofKeysetIds: readonly string[], lookup: (id: string) => KeysetLookup | null): TokenFeeFacts {
  const counts = new Map<string, number>()
  for (const id of proofKeysetIds) counts.set(id, (counts.get(id) ?? 0) + 1)
  let ppkSum = 0
  let known = proofKeysetIds.length > 0
  const keysets: TokenKeysetFact[] = []
  for (const [id, proofs] of counts) {
    const k = lookup(id)
    if (!k) {
      known = false
      keysets.push({ id, proofs, status: 'unknown', inputFeePpk: null })
      continue
    }
    const ppk = k.inputFeePpk ?? 0
    ppkSum += ppk * proofs
    keysets.push({ id, proofs, status: k.active ? 'active' : 'inactive', inputFeePpk: ppk })
  }
  return { keysets, fee: known ? inputFeeFor(ppkSum, 1) : null }
}

/**
 * The keyset id of every proof, read locally (one entry per proof, so counts survive). null when the token stores
 * short keyset ids (v2 keysets) that only the mint can resolve, or when it cannot be decoded. Never throws.
 */
export function localProofKeysetIds(raw: string): string[] | null {
  try {
    const ids = getDecodedToken(stripTokenWhitespace(raw), []).proofs.map(p => p.id)
    return ids.length > 0 && ids.every(id => typeof id === 'string' && id.length > 0) ? ids : null
  } catch {
    return null
  }
}

/**
 * Full decode: resolves the token's proofs against the live mint and verifies
 * each proof's NUT-12 DLEQ signature.
 *
 * Unlike parseCashuToken() this needs the mint to be reachable (Wallet.loadMint
 * fetches /v1/info + /v1/keysets + /v1/keys). Drives the Token Inspector's
 * "Signature check" panel — map its result to a UI state with classifySignatureCheck().
 *
 * With `opts.run`, every mint request is cancellable and time-limited (see mintRequest.ts). With `opts.viaRelay` (a
 * tracked mint) every request goes through our /api/mint/relay, so the mint does not see the visitor's address; the
 * token and its secrets stay in the browser either way (2026-12-13 review, U5).
 *
 * @throws if the mint is unreachable or the token can't be resolved.
 */
export async function decodeTokenWithMint(raw: string, opts: { run?: TokenRun; viaRelay?: boolean } = {}): Promise<FullTokenDecode> {
  const token = stripTokenWhitespace(raw)
  const { info, error } = parseCashuToken(token)
  if (!info) throw new Error(error ?? 'Invalid token')
  assertProbeableMintUrl(info.mint)
  assertSupportedKeysets(info)

  const wallet = createMintWallet(info.mint, info.unit, opts.run, {}, opts.viaRelay === true)
  await wallet.loadMint()

  const decoded = wallet.decodeToken(token)
  // cashu-ts 5: verifyMintSignatures replaces hasValidDleq. Default policy is NUT-12 "verify if present", so a v1/v2
  // proof with no DLEQ payload is not a failure (it lands in `valid`), which is why `hasDleq` is tracked separately:
  // "nothing to check" must never be reported as "verified". A keysets v3 proof (id 02…) has no DLEQ: its signature
  // is checked by a pairing, so it counts as checkable. A proof whose keyset (or its keys) cannot be resolved is not
  // passed to the check at all and stays dleqValid null ("unresolved"), as before: never evidence against the token.
  const resolvable = (id: string): boolean => {
    try { return Object.keys(wallet.getKeyset(id).keys ?? {}).length > 0 } catch { return false }
  }
  const checkable = decoded.proofs.filter(p => resolvable(p.id))
  let failed = new Set<Proof>()
  let checkError = false
  try {
    const { invalid } = await verifyMintSignatures(checkable, id => wallet.getKeyset(id))
    failed = new Set(invalid.map(i => i.proof))
  } catch {
    checkError = true
  }
  const checkableSet = new Set(checkable)
  const proofs: DecodedProof[] = decoded.proofs.map(proof => {
    const hasDleq = proof.dleq != null || /^02/.test(proof.id)
    const dleqValid = checkError || !checkableSet.has(proof) ? null : !failed.has(proof)
    return { proof, hasDleq, dleqValid }
  })

  const proofsWithDleq = proofs.filter(p => p.hasDleq).length
  // loadMint fetched /v1/keysets: every keyset the mint lists, any unit, active or not (getKeyset(id) is a direct,
  // cross-unit lookup that does not need the keys, so an inactive keyset whose keys were not loaded is still found).
  const chain = wallet.keyChain
  const keysets = tokenFeeFacts(decoded.proofs.map(p => p.id), id => {
    if (!chain.hasKeyset(id)) return null
    const k = chain.getKeyset(id)
    return { active: k.isActive, inputFeePpk: k.fee }
  })

  return {
    info: { ...info, proofsCount: proofs.length },
    proofs,
    proofsWithDleq,
    allDleqValid: proofs.length > 0 && proofs.every(p => p.hasDleq && p.dleqValid === true),
    keysets,
  }
}

/** Where a token's signature check landed — one UI state each (see Tools.tsx). */
export type SignatureCheck =
  | { status: 'valid'; count: number }
  | { status: 'invalid' }
  | { status: 'partial'; checked: number; total: number }
  | { status: 'unresolved' }
  | { status: 'no-dleq' }

/**
 * Maps per-proof DLEQ results to a single UI state. "Invalid" is reserved for a proof
 * whose DLEQ was actually present AND checked AND failed; a proof whose keyset couldn't
 * be resolved (dleqValid === null) or a proof with no DLEQ at all is never evidence
 * against the token.
 */
export function classifySignatureCheck(proofs: Pick<DecodedProof, 'hasDleq' | 'dleqValid'>[]): SignatureCheck {
  const withDleq = proofs.filter(p => p.hasDleq)
  if (withDleq.length === 0) return { status: 'no-dleq' }
  if (withDleq.some(p => p.dleqValid === false)) return { status: 'invalid' }
  if (withDleq.some(p => p.dleqValid === null)) return { status: 'unresolved' }
  if (withDleq.length < proofs.length) return { status: 'partial', checked: withDleq.length, total: proofs.length }
  return { status: 'valid', count: proofs.length }
}

export interface TokenSpentCheck {
  total: number
  unspent: number
  spent: number
  pending: number
}

/**
 * NUT-07 live spent-state check: asks the token's own mint whether each proof
 * has already been redeemed. Same mint-reachability requirement (and the same
 * decoded proofs) as decodeTokenWithMint() above — this is a second, separate
 * question about the same proofs, not a replacement for the DLEQ check.
 *
 * Deliberately user-initiated only (never called automatically on paste): a
 * checkstate request tells the mint that someone is looking at this specific
 * token right now, which is a privacy leak to the mint operator even though
 * no third party is involved.
 *
 * @throws if the mint is unreachable or the token can't be resolved.
 */
export async function checkTokenSpentState(raw: string, opts: { run?: TokenRun; viaRelay?: boolean } = {}): Promise<TokenSpentCheck> {
  const token = stripTokenWhitespace(raw)
  const { info, error } = parseCashuToken(token)
  if (!info) throw new Error(error ?? 'Invalid token')
  assertProbeableMintUrl(info.mint)
  assertSupportedKeysets(info)

  const wallet = createMintWallet(info.mint, info.unit, opts.run, {}, opts.viaRelay === true)
  await wallet.loadMint()

  const decoded = wallet.decodeToken(token)
  const states = await wallet.checkProofsStates(decoded.proofs)

  let unspent = 0
  let spent = 0
  let pending = 0
  for (const s of states) {
    if (s.state === CheckStateEnum.SPENT) spent++
    else if (s.state === CheckStateEnum.PENDING) pending++
    else unspent++
  }
  return { total: states.length, unspent, spent, pending }
}

export type SpentOutcome = 'all-spent' | 'all-unspent' | 'all-pending' | 'partial'

/** Which result copy a spent check gets. All-pending is its own case: the proofs are
 *  neither usable nor redeemed yet, so "partially usable" would be wrong. */
export function classifySpentCheck({ total, unspent, spent, pending }: TokenSpentCheck): SpentOutcome {
  if (spent === total) return 'all-spent'
  if (unspent === total) return 'all-unspent'
  if (pending === total) return 'all-pending'
  return 'partial'
}

/**
 * How sure an "all unspent" answer may sound. A NUT-07 check only looks up Y = hash(secret), so made-up
 * proofs also come back unspent: the green "not redeemed yet" line is kept for a token whose signatures all
 * verified against keysets the mint lists. Anything less (no or partial signature proofs, a check that could
 * not run, a keyset the mint does not list) gets the neutral line that only says what the mint answered.
 */
export function unspentConfidence(signature: SignatureCheck['status'] | 'unreachable' | 'bad-mint-url' | 'unsupported-keyset' | null, hasUnknownKeyset: boolean): 'confirmed' | 'unconfirmed' {
  return signature === 'valid' && !hasUnknownKeyset ? 'confirmed' : 'unconfirmed'
}

/** The keyset ids of a token's proofs that the mint's listed keysets do not include (from the Verify fee facts). */
export function unknownKeysetIds(facts: TokenFeeFacts | null): string[] {
  return facts ? facts.keysets.filter(k => k.status === 'unknown').map(k => k.id) : []
}

/** Which action the Token Inspector highlights, and what the actions may do, as a function of
 *  the spent check. `null` = no usable result yet (before a check, or after an error /
 *  unreachable / bad-mint-url result): the user's next step is the check itself. */
export interface TokenActionState {
  accent: 'check' | 'redeem' | 'none'
  redeemDisabled: boolean
  showOpenInWallet: boolean
  note: 'sends-token' | 'nothing-left'
}

export function tokenActionState(spent: TokenSpentCheck | null): TokenActionState {
  const open: Omit<TokenActionState, 'accent'> = { redeemDisabled: false, showOpenInWallet: true, note: 'sends-token' }
  if (!spent) return { accent: 'check', ...open }
  switch (classifySpentCheck(spent)) {
    case 'all-unspent': return { accent: 'redeem', ...open }
    case 'all-spent': return { accent: 'none', redeemDisabled: true, showOpenInWallet: false, note: 'nothing-left' }
    default: return { accent: 'none', ...open }
  }
}

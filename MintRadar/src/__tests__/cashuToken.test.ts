import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Amount, getEncodedToken, CheckStateEnum, Wallet } from '@cashu/cashu-ts'
import {
  parseCashuToken, formatTokenAmount, checkTokenSpentState, decodeTokenWithMint,
  classifySignatureCheck, classifySpentCheck, unspentConfidence, unknownKeysetIds, tokenActionState, amountCarriesCurrencySymbol, stripTokenWhitespace,
  assertProbeableMintUrl, InvalidMintUrlError, INVALID_TOKEN_MESSAGE, tokenFeeFacts, localProofKeysetIds, UnsupportedKeysetError,
} from '../utils/cashuToken'

// checkTokenSpentState() needs a live mint (Wallet.loadMint/checkProofsStates), so the
// mint-reachability half is mocked here — same approach the DLEQ code path would need,
// but that one is exercised via e2e (Playwright network routing) instead. Only `Wallet`
// is faked; everything else (getTokenMetadata, CheckStateEnum, …) stays real.
const mockLoadMint = vi.fn()
const mockDecodeToken = vi.fn()
const mockCheckProofsStates = vi.fn()
const mockGetKeyset = vi.fn()
const mockKeyChain = { hasKeyset: vi.fn(), getKeyset: vi.fn() }
vi.mock('@cashu/cashu-ts', async importOriginal => {
  const actual = await importOriginal<typeof import('@cashu/cashu-ts')>()
  return {
    ...actual,
    Wallet: vi.fn().mockImplementation(function MockWallet(this: Record<string, unknown>) {
      this.loadMint = mockLoadMint
      this.decodeToken = mockDecodeToken
      this.checkProofsStates = mockCheckProofsStates
      this.getKeyset = mockGetKeyset
      this.keyChain = mockKeyChain
    }),
  }
})

const MINT = 'https://testnut.cashu.space'
const PROOFS = [
  { id: '009a1f293253e41e', amount: Amount.from(2), secret: '407915bc212be61a77e3e6d2aeb4c727980bda51cd06a6afc29e2861768a7837', C: '02bc9097997d81afb2cc7346b5e4345a9346bd2a506eb7958598a72f0cf85163ea' },
  { id: '009a1f293253e41e', amount: Amount.from(8), secret: 'fe15109314e61d7756b0f8ee0f23a624acaa3f4e042f61433c728c7057b931be', C: '029e8e5050b890a7d6c0968db16bc1d5d5fa040ea1de284f6ec69d61299f671059' },
]

const V4_TOKEN = getEncodedToken({ mint: MINT, unit: 'sat', proofs: PROOFS })

// cashuA is the legacy base64url-JSON encoding; cashu-ts only *emits* cashuB, so the
// cashuA fixture is built by hand the way an old wallet would have encoded it.
const V3_TOKEN = 'cashuA' + Buffer.from(JSON.stringify({
  token: [{ mint: MINT, proofs: PROOFS.map(p => ({ ...p, amount: p.amount.toNumber() })) }],
  unit: 'usd',
  memo: 'lunch',
})).toString('base64url')

describe('parseCashuToken: local facts for the Decode part', () => {
  it('reads the keyset ids from the token itself, once each', () => {
    const { info } = parseCashuToken(V4_TOKEN)
    expect(info?.keysetIds).toEqual(['009a1f293253e41e'])
    expect(info?.conditions).toEqual([])
  })

  it('names the kind of a NUT-10 secret (P2PK) and ignores plain secrets and bracketed non-secrets', () => {
    const locked = getEncodedToken({ mint: MINT, unit: 'sat', proofs: [
      { ...PROOFS[0]!, secret: '["P2PK",{"nonce":"a","data":"02ab","tags":[]}]' },
      { ...PROOFS[1]!, secret: '[not json' },
    ] })
    expect(parseCashuToken(locked).info?.conditions).toEqual(['P2PK'])
  })
  it('cashu-ts 5 reads a keysets v3 token (id version 02) locally: full id in cashuA, its short form in cashuB', () => {
    const V3_ID = '02' + '3f'.repeat(32)
    const v3Proofs = PROOFS.map(p => ({ ...p, id: V3_ID, amount: p.amount.toNumber() }))
    const cashuA = 'cashuA' + Buffer.from(JSON.stringify({ token: [{ mint: MINT, proofs: v3Proofs }], unit: 'sat' })).toString('base64url')
    const a = parseCashuToken(cashuA)
    expect(a.error).toBeNull()
    expect(a.info?.keysetIds).toEqual([V3_ID])
    expect(a.info?.amount).toBe(10)
    const b = parseCashuToken(getEncodedToken({ mint: MINT, unit: 'sat', proofs: PROOFS.map(p => ({ ...p, id: V3_ID })) }))
    expect(b.error).toBeNull()
    expect(b.info?.amount).toBe(10)
    expect(b.info?.proofsCount).toBe(2)
  })
})

describe('parseCashuToken', () => {
  it('decodes a cashuB token', () => {
    const { info, error } = parseCashuToken(V4_TOKEN)
    expect(error).toBeNull()
    expect(info).toMatchObject({ mint: MINT, unit: 'sat', amount: 10, proofsCount: 2, version: 'cashuB' })
  })

  it('decodes a cashuA token, including unit and memo', () => {
    const { info, error } = parseCashuToken(V3_TOKEN)
    expect(error).toBeNull()
    expect(info).toMatchObject({ mint: MINT, unit: 'usd', amount: 10, proofsCount: 2, version: 'cashuA', memo: 'lunch' })
  })

  it('tolerates surrounding whitespace', () => {
    expect(parseCashuToken(`  ${V4_TOKEN}\n`).info?.mint).toBe(MINT)
  })

  it('tolerates whitespace and line breaks inside the token', () => {
    const wrapped = `${V4_TOKEN.slice(0, 20)}\n${V4_TOKEN.slice(20, 40)} \t${V4_TOKEN.slice(40)}`
    expect(stripTokenWhitespace(wrapped)).toBe(V4_TOKEN)
    expect(parseCashuToken(wrapped).info?.mint).toBe(MINT)
  })

  it('rejects an empty input without throwing', () => {
    const { info, error } = parseCashuToken('   ')
    expect(info).toBeNull()
    expect(error).toBeTruthy()
  })

  it('rejects a non-Cashu string without throwing', () => {
    const { info, error } = parseCashuToken('lnbc1invoice')
    expect(info).toBeNull()
    expect(error).toContain('cashuA')
  })

  it('reports a truncated token as undecodable instead of throwing', () => {
    const { info, error } = parseCashuToken(V4_TOKEN.slice(0, V4_TOKEN.length - 20))
    expect(info).toBeNull()
    expect(error).toBeTruthy()
  })

  it('reports garbage after a valid prefix as undecodable', () => {
    const { info, error } = parseCashuToken('cashuBnot-a-real-token')
    expect(info).toBeNull()
    expect(error).toBeTruthy()
  })

  // The decoder's own message ("Unexpected end of data", "Malformed UTF-8 sequence", "Invalid base64url string") never reaches the user.
  it('an undecodable cashuA / cashuB string gets the one calm sentence, with no library text', () => {
    const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url')
    const bad = [
      'cashuA',                                                    // nothing after the prefix
      V3_TOKEN.slice(0, V3_TOKEN.length - 25),                     // truncated cashuA (unterminated JSON string)
      'cashuA' + b64('not json at all'),
      'cashuA' + b64(Buffer.from([0xff, 0xfe, 0xfd])),            // invalid UTF-8
      'cashuA%%%%',                                                // not base64url
      'cashuB',
      'cashuB' + b64(Buffer.from([0xa1, 0x61, 0x74, 0x9f])),     // CBOR: indefinite array never closed
      'cashuB' + b64(Buffer.from([0xff, 0xff, 0xff, 0x01])),     // CBOR: stray break / unknown simple value
      'cashuBo2F0gaJhaUgA',                                        // CBOR: byte string longer than the data
    ]
    for (const t of bad) {
      const { info, error } = parseCashuToken(t)
      expect(info, t).toBeNull()
      expect(error, t).toBe(INVALID_TOKEN_MESSAGE)
    }
    expect(INVALID_TOKEN_MESSAGE).toBe('This does not look like a valid Cashu token.')
    // random text keeps its own, app-written hint
    expect(parseCashuToken('hello world').error).toBe('Not a Cashu token — expected a string starting with cashuB or cashuA.')
  })
})

// NUT-01 denominates ISO 4217 units in the currency's Minor Unit, so the raw integer in
// the token is cents for usd/eur but whole yen for jpy.
describe('formatTokenAmount', () => {
  it('renders sat as a plain integer', () => {
    expect(formatTokenAmount(21, 'sat')).toBe('21')
    expect(formatTokenAmount(2100000, 'sat')).toBe('2,100,000')
  })

  it('renders usd in cents with a currency symbol', () => {
    expect(formatTokenAmount(20, 'usd')).toBe('$0.20')
    expect(formatTokenAmount(5, 'usd')).toBe('$0.05')
    expect(formatTokenAmount(1234, 'usd')).toBe('$12.34')
    expect(formatTokenAmount(100000, 'usd')).toBe('$1,000.00')
  })

  it('renders eur in cents with a euro symbol', () => {
    expect(formatTokenAmount(20, 'eur')).toBe('€0.20')
    expect(formatTokenAmount(999, 'eur')).toBe('€9.99')
  })

  it('honours a zero-exponent currency instead of assuming /100', () => {
    expect(formatTokenAmount(500, 'jpy')).toBe('¥500')
  })

  it('honours a three-exponent currency', () => {
    expect(formatTokenAmount(1234, 'bhd')).toBe('1.234')
  })

  it('is case-insensitive about the unit', () => {
    expect(formatTokenAmount(20, 'USD')).toBe('$0.20')
  })

  it('falls back to the raw amount for an unknown or future unit', () => {
    expect(formatTokenAmount(42, 'xyz')).toBe('42')
    expect(formatTokenAmount(1000, 'msat')).toBe('1,000')
  })

  it('handles zero without producing a malformed fraction', () => {
    expect(formatTokenAmount(0, 'usd')).toBe('$0.00')
  })
})

describe('checkTokenSpentState', () => {
  beforeEach(() => {
    mockLoadMint.mockReset().mockResolvedValue(undefined)
    mockDecodeToken.mockReset().mockReturnValue({ proofs: PROOFS })
    mockCheckProofsStates.mockReset()
  })

  it('reports all proofs unspent', async () => {
    mockCheckProofsStates.mockResolvedValue(PROOFS.map(() => ({ state: CheckStateEnum.UNSPENT })))
    const result = await checkTokenSpentState(V4_TOKEN)
    expect(result).toEqual({ total: 2, unspent: 2, spent: 0, pending: 0 })
  })

  it('reports all proofs spent', async () => {
    mockCheckProofsStates.mockResolvedValue(PROOFS.map(() => ({ state: CheckStateEnum.SPENT })))
    const result = await checkTokenSpentState(V4_TOKEN)
    expect(result).toEqual({ total: 2, unspent: 0, spent: 2, pending: 0 })
  })

  it('reports a mix of spent and unspent proofs', async () => {
    mockCheckProofsStates.mockResolvedValue([
      { state: CheckStateEnum.UNSPENT },
      { state: CheckStateEnum.SPENT },
    ])
    const result = await checkTokenSpentState(V4_TOKEN)
    expect(result).toEqual({ total: 2, unspent: 1, spent: 1, pending: 0 })
  })

  it('counts a pending proof separately from spent/unspent', async () => {
    mockCheckProofsStates.mockResolvedValue([
      { state: CheckStateEnum.PENDING },
      { state: CheckStateEnum.UNSPENT },
    ])
    const result = await checkTokenSpentState(V4_TOKEN)
    expect(result).toEqual({ total: 2, unspent: 1, spent: 0, pending: 1 })
  })

  it('throws for an undecodable token without ever reaching the mint', async () => {
    await expect(checkTokenSpentState('not-a-cashu-token')).rejects.toThrow()
    expect(mockLoadMint).not.toHaveBeenCalled()
  })

  it('propagates a mint-unreachable error to the caller', async () => {
    mockLoadMint.mockRejectedValue(new Error('fetch failed'))
    await expect(checkTokenSpentState(V4_TOKEN)).rejects.toThrow('fetch failed')
  })
})

// L4 (2026-09-07 audit): the mint URL comes from a fully user-controlled pasted
// token. A crafted token could point it at an internal port/service, making the
// victim's browser fire a request there on "Inspect & Verify" / "Check if spent".
// assertProbeableMintUrl() gates every network path on a public https:// URL.

// Hand-built v3 token (base64url JSON) so the mint field can be arbitrary —
// cashu-ts's getEncodedToken only emits v4 and would sanitise the URL.
function v3TokenWithMint(mint: string): string {
  return 'cashuA' + Buffer.from(JSON.stringify({
    token: [{ mint, proofs: PROOFS.map(p => ({ ...p, amount: p.amount.toNumber() })) }],
    unit: 'sat',
  })).toString('base64url')
}

describe('assertProbeableMintUrl', () => {
  it('accepts a normal public https:// mint URL', () => {
    expect(() => assertProbeableMintUrl('https://testnut.cashu.space')).not.toThrow()
    expect(() => assertProbeableMintUrl('https://mint.minibits.cash/Bitcoin')).not.toThrow()
  })

  it.each([
    ['http:// (plaintext)',        'http://mint.example.com'],
    ['javascript: scheme',         'javascript:fetch("//evil")'],
    ['data: scheme',               'data:text/html,<script>1</script>'],
    ['file: scheme',               'file:///etc/passwd'],
    ['localhost',                  'https://localhost:3338'],
    ['*.localhost',                'https://foo.localhost'],
    ['loopback IPv4',              'https://127.0.0.1:9200'],
    ['loopback IPv4 (whole /8)',   'https://127.5.5.5'],
    ['private 10/8',               'https://10.0.0.5/v1/info'],
    ['private 192.168/16',         'https://192.168.1.1'],
    ['private 172.16/12',          'https://172.20.10.1'],
    ['link-local 169.254/16',      'https://169.254.169.254'],
    ['CGNAT 100.64/10',            'https://100.100.0.1'],
    ['unspecified 0.0.0.0',        'https://0.0.0.0'],
    ['IPv6 loopback',              'https://[::1]:8080'],
    ['IPv6 ULA',                   'https://[fd12:3456::1]'],
    ['IPv6 link-local',            'https://[fe80::1]'],
    ['empty string',              ''],
    ['not a URL',                  'this is not a url'],
    ['over-long URL',              'https://mint.example.com/' + 'a'.repeat(600)],
  ])('rejects %s', (_label, url) => {
    expect(() => assertProbeableMintUrl(url)).toThrow(InvalidMintUrlError)
  })

  it('the rejection message is user-facing and names the problem', () => {
    expect(() => assertProbeableMintUrl('http://mint.example')).toThrow(/not https/i)
    expect(() => assertProbeableMintUrl('https://127.0.0.1')).toThrow(/non-public host/i)
  })
})

describe('token network paths refuse an unsafe mint URL (audit finding L4)', () => {
  beforeEach(() => {
    vi.mocked(Wallet).mockClear()
    mockLoadMint.mockReset().mockResolvedValue(undefined)
    mockDecodeToken.mockReset().mockReturnValue({ proofs: PROOFS })
    mockCheckProofsStates.mockReset().mockResolvedValue(PROOFS.map(() => ({ state: CheckStateEnum.UNSPENT })))
  })

  it.each([
    ['checkTokenSpentState', (t: string) => checkTokenSpentState(t)],
    ['decodeTokenWithMint',  (t: string) => decodeTokenWithMint(t)],
  ])('%s rejects a token whose mint is http://localhost and makes NO network call', async (_name, run) => {
    await expect(run(v3TokenWithMint('http://localhost:9200'))).rejects.toBeInstanceOf(InvalidMintUrlError)
    expect(vi.mocked(Wallet)).not.toHaveBeenCalled()
    expect(mockLoadMint).not.toHaveBeenCalled()
    expect(mockCheckProofsStates).not.toHaveBeenCalled()
  })

  it.each([
    'https://127.0.0.1:3338',
    'https://192.168.0.10',
    'http://mint.example.com',
  ])('checkTokenSpentState rejects mint=%s before contacting it', async (mint) => {
    await expect(checkTokenSpentState(v3TokenWithMint(mint))).rejects.toBeInstanceOf(InvalidMintUrlError)
    expect(mockLoadMint).not.toHaveBeenCalled()
  })

  it('a normal https:// token still reaches the mint (positive control)', async () => {
    const res = await checkTokenSpentState(v3TokenWithMint('https://testnut.cashu.space'))
    expect(mockLoadMint).toHaveBeenCalledTimes(1)
    expect(res.total).toBe(2)
  })
})

describe('classifySignatureCheck', () => {
  const ok = { hasDleq: true, dleqValid: true as boolean | null }
  const bad = { hasDleq: true, dleqValid: false as boolean | null }
  const unresolved = { hasDleq: true, dleqValid: null as boolean | null }
  const none = { hasDleq: false, dleqValid: true as boolean | null } // require:false reports true for "nothing to check"

  it('is valid only when every proof carries a DLEQ and all verify', () => {
    expect(classifySignatureCheck([ok, ok])).toEqual({ status: 'valid', count: 2 })
  })
  it('is no-dleq when no proof carries a DLEQ', () => {
    expect(classifySignatureCheck([none, none])).toEqual({ status: 'no-dleq' })
    expect(classifySignatureCheck([])).toEqual({ status: 'no-dleq' })
  })
  it('is partial (not invalid) when only some proofs carry a DLEQ and those verify', () => {
    expect(classifySignatureCheck([ok, none, ok])).toEqual({ status: 'partial', checked: 2, total: 3 })
  })
  it('is invalid only when a present DLEQ actually failed', () => {
    expect(classifySignatureCheck([ok, bad])).toEqual({ status: 'invalid' })
    expect(classifySignatureCheck([bad, none])).toEqual({ status: 'invalid' })
  })
  it('is unresolved (not invalid) when a keyset could not be resolved', () => {
    expect(classifySignatureCheck([ok, unresolved])).toEqual({ status: 'unresolved' })
    expect(classifySignatureCheck([unresolved, none])).toEqual({ status: 'unresolved' })
  })
  it('a real failure wins over an unresolved keyset', () => {
    expect(classifySignatureCheck([bad, unresolved])).toEqual({ status: 'invalid' })
  })
})

describe('classifySpentCheck', () => {
  it('maps each outcome', () => {
    expect(classifySpentCheck({ total: 3, unspent: 0, spent: 3, pending: 0 })).toBe('all-spent')
    expect(classifySpentCheck({ total: 3, unspent: 3, spent: 0, pending: 0 })).toBe('all-unspent')
    expect(classifySpentCheck({ total: 3, unspent: 0, spent: 0, pending: 3 })).toBe('all-pending')
    expect(classifySpentCheck({ total: 3, unspent: 1, spent: 1, pending: 1 })).toBe('partial')
    expect(classifySpentCheck({ total: 3, unspent: 2, spent: 0, pending: 1 })).toBe('partial')
  })
})

describe('tokenActionState', () => {
  const quiet = { redeemDisabled: false, showOpenInWallet: true, note: 'sends-token' }
  it('points at the check before any result, and after an error/unreachable result (null)', () => {
    expect(tokenActionState(null)).toEqual({ accent: 'check', ...quiet })
  })
  it('all unspent → Redeem is the accented action', () => {
    expect(tokenActionState({ total: 2, unspent: 2, spent: 0, pending: 0 })).toEqual({ accent: 'redeem', ...quiet })
  })
  it('all spent → nothing accented, Redeem disabled, Open in cashu.me hidden, "nothing left" note', () => {
    expect(tokenActionState({ total: 2, unspent: 0, spent: 2, pending: 0 }))
      .toEqual({ accent: 'none', redeemDisabled: true, showOpenInWallet: false, note: 'nothing-left' })
  })
  it('partial and all-pending → nobody accented, Redeem stays enabled', () => {
    expect(tokenActionState({ total: 3, unspent: 1, spent: 1, pending: 1 })).toEqual({ accent: 'none', ...quiet })
    expect(tokenActionState({ total: 2, unspent: 0, spent: 0, pending: 2 })).toEqual({ accent: 'none', ...quiet })
  })
})

describe('amountCarriesCurrencySymbol', () => {
  it('is true only for units whose formatted amount has a symbol', () => {
    expect(amountCarriesCurrencySymbol('usd')).toBe(true)
    expect(amountCarriesCurrencySymbol('EUR')).toBe(true)
    expect(amountCarriesCurrencySymbol('sat')).toBe(false)
    expect(amountCarriesCurrencySymbol('msat')).toBe(false)
    expect(amountCarriesCurrencySymbol('zzz')).toBe(false)
    // exponent known but no symbol mapped → formatted amount is a bare number, keep the label
    expect(amountCarriesCurrencySymbol('chf')).toBe(false)
  })
})

describe('tokenFeeFacts: the NUT-02 claim fee and keyset status', () => {
  const lookup = (table: Record<string, { active: boolean; inputFeePpk: number | null }>) => (id: string) => table[id] ?? null

  it('adds the input_fee_ppk of every proof and rounds up once (ceil(sum / 1000))', () => {
    // 3 proofs at 100 ppk + 2 at 250 ppk = 800 ppk -> 1 unit; a per-keyset rounding would give 2.
    const f = tokenFeeFacts(['a', 'a', 'a', 'b', 'b'], lookup({ a: { active: true, inputFeePpk: 100 }, b: { active: true, inputFeePpk: 250 } }))
    expect(f.fee).toBe(1)
    expect(f.keysets).toEqual([
      { id: 'a', proofs: 3, status: 'active', inputFeePpk: 100 },
      { id: 'b', proofs: 2, status: 'active', inputFeePpk: 250 },
    ])
    expect(tokenFeeFacts(['a', 'a', 'a', 'a', 'a', 'a', 'a', 'a', 'a', 'a', 'a'], lookup({ a: { active: true, inputFeePpk: 100 } })).fee).toBe(2)
    expect(tokenFeeFacts(['a', 'a', 'a', 'a', 'a', 'a', 'a', 'a', 'a', 'a'], lookup({ a: { active: true, inputFeePpk: 100 } })).fee).toBe(1)
  })

  it('a keyset without input_fee_ppk costs 0 (NUT-02 default), so the fee is 0, not unknown', () => {
    const f = tokenFeeFacts(['a', 'a'], lookup({ a: { active: true, inputFeePpk: null } }))
    expect(f.fee).toBe(0)
    expect(f.keysets[0]!.inputFeePpk).toBe(0)
  })

  it('marks an inactive keyset; its coins still pay that keyset\'s fee', () => {
    const f = tokenFeeFacts(['old'], lookup({ old: { active: false, inputFeePpk: 1000 } }))
    expect(f.keysets[0]!.status).toBe('inactive')
    expect(f.fee).toBe(1)
  })

  it('a keyset the mint does not list makes the fee unknown (null), never a guess', () => {
    const f = tokenFeeFacts(['a', 'gone'], lookup({ a: { active: true, inputFeePpk: 0 } }))
    expect(f.fee).toBeNull()
    expect(f.keysets[1]).toEqual({ id: 'gone', proofs: 1, status: 'unknown', inputFeePpk: null })
  })

  it('no proofs: fee unknown', () => {
    expect(tokenFeeFacts([], () => ({ active: true, inputFeePpk: 0 })).fee).toBeNull()
  })
})

describe('localProofKeysetIds', () => {
  it('one keyset id per proof, read locally', () => {
    expect(localProofKeysetIds(V4_TOKEN)).toEqual(['009a1f293253e41e', '009a1f293253e41e'])
    expect(localProofKeysetIds(V3_TOKEN)).toEqual(['009a1f293253e41e', '009a1f293253e41e'])
  })
  it('null for text that is not a token', () => {
    expect(localProofKeysetIds('cashuBnope')).toBeNull()
    expect(localProofKeysetIds('')).toBeNull()
  })
})

describe('decodeTokenWithMint: keysets come from what the mint listed', () => {
  beforeEach(() => {
    mockLoadMint.mockReset().mockResolvedValue(undefined)
    mockDecodeToken.mockReset().mockReturnValue({ mint: MINT, unit: 'sat', proofs: PROOFS })
    mockGetKeyset.mockReset().mockImplementation(() => { throw new Error('no keys') })
    mockKeyChain.hasKeyset.mockReset()
    mockKeyChain.getKeyset.mockReset()
  })

  it('reports status and fee from the mint\'s keyset (inactive, 500 ppk, 2 proofs -> 1 sat)', async () => {
    mockKeyChain.hasKeyset.mockReturnValue(true)
    mockKeyChain.getKeyset.mockReturnValue({ isActive: false, fee: 500 })
    const d = await decodeTokenWithMint(V4_TOKEN)
    expect(d.keysets).toEqual({ fee: 1, keysets: [{ id: '009a1f293253e41e', proofs: 2, status: 'inactive', inputFeePpk: 500 }] })
  })

  it('a keyset the mint does not list: unknown, fee null', async () => {
    mockKeyChain.hasKeyset.mockReturnValue(false)
    const d = await decodeTokenWithMint(V4_TOKEN)
    expect(d.keysets.fee).toBeNull()
    expect(d.keysets.keysets[0]!.status).toBe('unknown')
    expect(mockKeyChain.getKeyset).not.toHaveBeenCalled()
  })
})

describe('unspentConfidence / unknownKeysetIds (2026-11-15 audit)', () => {
  it('only verified signatures from listed keysets make an all-unspent answer "confirmed"', () => {
    expect(unspentConfidence('valid', false)).toBe('confirmed')
    expect(unspentConfidence('valid', true)).toBe('unconfirmed')
    for (const s of ['partial', 'no-dleq', 'unresolved', 'invalid', 'unreachable', 'bad-mint-url', null] as const) {
      expect(unspentConfidence(s, false)).toBe('unconfirmed')
    }
  })
  it('lists the keysets the mint does not list, none without facts', () => {
    expect(unknownKeysetIds(null)).toEqual([])
    expect(unknownKeysetIds({ fee: null, keysets: [
      { id: 'a', proofs: 1, status: 'active', inputFeePpk: 0 },
      { id: 'b', proofs: 2, status: 'unknown', inputFeePpk: null },
      { id: 'c', proofs: 1, status: 'inactive', inputFeePpk: 0 },
    ] })).toEqual(['b'])
  })
})

describe('tokens with a keyset id version newer than cashu-ts resolves (03+): read locally, never sent to the mint', () => {
  const SPEC_V3 = 'cashuBo2FtcWh0dHBzOi8vbWludC50ZXN0YXVjc2F0YXSBomFpSAIlRqsKLe6fYXCBpGFhCGFzeEIwMjQwYzE4NmYzZTE5ZjZmOGNkMDBkYjgxYzUyNjZkNWM3NGRkY2E0OGZmODQ4ZWZkMGUzZTEyNWIyODQ2ZjMwZDlhY1gwoz3U3ibqlQBgrlxFvcQI1yqvUbqfTM3u5KBA3wZ8qHx5mkBv7IjCoyi3WykOJ_e2YnNpoWFrWCCTDIitnchTHBR4YtTvnAmBIA_x9RDAqeHAJNtyWh1Wxg'
  const futureToken = getEncodedToken({ mint: MINT, unit: 'sat', proofs: [{ id: '03' + 'cd'.repeat(32), amount: Amount.from(4), secret: 's', C: '02' + 'ab'.repeat(32) }] })

  it('parseCashuToken reads mint, amount and format and lists the unsupported keyset ids', () => {
    const { info, error } = parseCashuToken(futureToken)
    expect(error).toBeNull()
    expect(info).toMatchObject({ mint: MINT, amount: 4, unit: 'sat', version: 'cashuB', unsupportedKeysetIds: ['03cdcdcdcdcdcdcd'] })
  })

  it('a keysets v3 token (version byte 02) is not flagged: cashu-ts 5 resolves it', () => {
    const { info, error } = parseCashuToken(SPEC_V3)
    expect(error).toBeNull()
    expect(info).toMatchObject({ mint: 'https://mint.test', amount: 8, unit: 'sat', version: 'cashuB', unsupportedKeysetIds: [] })
    expect(parseCashuToken(V4_TOKEN).info!.unsupportedKeysetIds).toEqual([])
    expect(parseCashuToken(V3_TOKEN).info!.unsupportedKeysetIds).toEqual([])
  })

  it('decodeTokenWithMint and checkTokenSpentState throw UnsupportedKeysetError before creating a wallet', async () => {
    vi.mocked(Wallet).mockClear()
    await expect(decodeTokenWithMint(futureToken)).rejects.toBeInstanceOf(UnsupportedKeysetError)
    await expect(checkTokenSpentState(futureToken)).rejects.toBeInstanceOf(UnsupportedKeysetError)
    expect(Wallet).not.toHaveBeenCalled()
    expect(mockLoadMint).not.toHaveBeenCalled()
  })

  it('a bad mint URL is still reported first (it is a finding about the token)', async () => {
    const bad = getEncodedToken({ mint: 'http://127.0.0.1', unit: 'sat', proofs: [{ id: '03' + 'cd'.repeat(32), amount: Amount.from(4), secret: 's', C: '02' + 'ab'.repeat(32) }] })
    await expect(decodeTokenWithMint(bad)).rejects.toBeInstanceOf(InvalidMintUrlError)
  })

  it('unspentConfidence is never "confirmed" for it', () => {
    expect(unspentConfidence('unsupported-keyset', false)).toBe('unconfirmed')
  })
})

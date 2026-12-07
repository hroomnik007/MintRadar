import { describe, it, expect } from 'vitest'
import { Amount, getDecodedToken, getEncodedToken } from '@cashu/cashu-ts'
import { tokenKeysetIdsRaw, unsupportedKeysetIds, keysetIdVersionByte, MAX_SUPPORTED_KEYSET_VERSION_BYTE } from '@/utils/tokenKeysetIds'
import { tokenVerdict, signatureState, UNSUPPORTED_KEYSET_SENTENCE } from '@/utils/tokenVerdict'

// The cashuB example of NUT-00 after cashubtc/nuts#443 (keysets v3): mint https://mint.test, 8 sat, short id 022546ab0a2dee9f.
const SPEC_V3 = 'cashuBo2FtcWh0dHBzOi8vbWludC50ZXN0YXVjc2F0YXSBomFpSAIlRqsKLe6fYXCBpGFhCGFzeEIwMjQwYzE4NmYzZTE5ZjZmOGNkMDBkYjgxYzUyNjZkNWM3NGRkY2E0OGZmODQ4ZWZkMGUzZTEyNWIyODQ2ZjMwZDlhY1gwoz3U3ibqlQBgrlxFvcQI1yqvUbqfTM3u5KBA3wZ8qHx5mkBv7IjCoyi3WykOJ_e2YnNpoWFrWCCTDIitnchTHBR4YtTvnAmBIA_x9RDAqeHAJNtyWh1Wxg'
const V3_ID = '022546ab0a2dee9f79510f4e20a4e3d9e894a97361047c594902573a7e64f9d701'
const cashuB = (id: string) => getEncodedToken({
  mint: 'https://mint.example', unit: 'sat',
  proofs: [8, 2].map(a => ({ id, amount: Amount.from(a), secret: `s${a}`, C: '02' + 'ab'.repeat(32) })),
})
const cashuA = (ids: string[]) => 'cashuA' + Buffer.from(JSON.stringify({
  token: [{ mint: 'https://mint.example', proofs: ids.map((id, i) => ({ id, amount: i + 1, secret: 'x', C: '02abc' })) }], unit: 'sat',
})).toString('base64url')

describe('tokenKeysetIdsRaw: the keyset ids read from the token text alone', () => {
  it('reads the short v3 id of the NUT-00 example and of an encoded cashuB token (cashuB carries 8-byte short ids)', () => {
    expect(tokenKeysetIdsRaw(SPEC_V3)).toEqual(['022546ab0a2dee9f'])
    expect(tokenKeysetIdsRaw(cashuB(V3_ID))).toEqual([V3_ID.slice(0, 16)])
    expect(tokenKeysetIdsRaw(cashuB('009a1f293253e41e'))).toEqual(['009a1f293253e41e'])
  })
  it('reads cashuA ids as written, deduplicated', () => {
    expect(tokenKeysetIdsRaw(cashuA([V3_ID, V3_ID, 'I2yN+iRYfkzT']))).toEqual([V3_ID, 'I2yN+iRYfkzT'])
  })
  it('null for anything it cannot read, never a throw', () => {
    for (const t of ['cashuBnotcbor', 'cashuB', 'cashuA!!!', 'cashuA' + Buffer.from('[1]').toString('base64url'), 'hello', 'cashuB' + 'A'.repeat(50)]) {
      expect(tokenKeysetIdsRaw(t), t).toBeNull()
    }
  })
})

describe('unsupportedKeysetIds', () => {
  it('flags ids whose version byte is above what the installed library decodes (03+ with cashu-ts 5; keysets v3 is not flagged)', () => {
    const V4_ID = '03' + V3_ID.slice(2)
    expect(unsupportedKeysetIds(['022546ab0a2dee9f', V3_ID, '009a1f293253e41e', '01' + 'a'.repeat(64), 'I2yN+iRYfkzT', '032546ab0a2dee9f', V4_ID])).toEqual(['032546ab0a2dee9f', V4_ID])
    expect(keysetIdVersionByte('I2yN+iRYfkzT')).toBeNull()
    expect(keysetIdVersionByte('0a' + 'b'.repeat(14))).toBe(10)
  })
  it('the constant matches the installed @cashu/cashu-ts: 5.x decodes keysets v3 (version 02)', () => {
    expect(MAX_SUPPORTED_KEYSET_VERSION_BYTE).toBe(2)
    expect(() => getDecodedToken(cashuB('009a1f293253e41e'), [])).not.toThrow()
    expect(getDecodedToken(cashuA([V3_ID]), []).proofs.map(p => p.id)).toEqual([V3_ID])
    expect(getDecodedToken(cashuB(V3_ID), [V3_ID]).proofs.map(p => p.id)).toEqual([V3_ID, V3_ID])
    expect(getDecodedToken(SPEC_V3, [V3_ID]).proofs.map(p => p.id)).toEqual([V3_ID])
  })
})

describe('the unsupported-keyset wording', () => {
  it('signature chip and spent verdict are neutral, name a newer keyset format and say no request was made', () => {
    expect(signatureState({ status: 'unsupported-keyset' }, false, 'Alpha')).toEqual({ tone: 'neutral', chip: 'Newer keyset format' })
    const v = tokenVerdict({ spent: { status: 'unsupported-keyset' }, checking: false, signaturesConfirmed: false, mintName: 'Alpha', mintHost: 'alpha' })
    expect(v).toEqual({ tone: 'neutral', chip: 'Spent check not available', sub: `${UNSUPPORTED_KEYSET_SENTENCE} No request was made to the mint.` })
    expect(UNSUPPORTED_KEYSET_SENTENCE).toContain('newer keyset format')
    expect(UNSUPPORTED_KEYSET_SENTENCE).not.toContain('keysets v3')
    expect(UNSUPPORTED_KEYSET_SENTENCE).not.toMatch(/\b(trust|proofs?)\b/i)
  })
})

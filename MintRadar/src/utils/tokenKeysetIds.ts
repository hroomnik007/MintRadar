// The keyset ids a Cashu token carries, read from the token text alone (no library decode, no network), and which of
// them use a keyset id version newer than the installed cashu-ts resolves (cashu-ts 5 resolves keysets v3, version byte
// 02: NUT-02 after cashubtc/nuts#443, so today only a future 03+ is flagged). cashu-ts 4.x threw for such a token
// ("Unknown keyset ID version"), which the Token Inspector used to show as "Could not reach the mint". With these ids it
// names the real reason before any request.
//
// cashuA: base64url JSON { token: [{ mint, proofs: [{ id }] }] }. cashuB: CBOR { t: [{ i: bytes, p: [...] }] } (NUT-00);
// the minimal CBOR reader below covers the definite-length major types a token uses and gives up (null) on anything else.

/**
 * The highest keyset id version byte the installed @cashu/cashu-ts decodes (4.x: 01, 5.x: 02 = keysets v3). Raise it
 * together with a library upgrade that resolves a newer version; tokenKeysetIds.test.ts pins it against the library.
 */
export const MAX_SUPPORTED_KEYSET_VERSION_BYTE = 2

const MAX_ITEMS = 10_000

function base64UrlToBytes(s: string): Uint8Array | null {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/')
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(b64)) return null
  try {
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  } catch {
    return null
  }
}

const toHex = (b: Uint8Array): string => Array.from(b, x => x.toString(16).padStart(2, '0')).join('')

/** A CBOR value as far as a token needs it: maps become Map (keys as decoded), byte strings Uint8Array. */
type Cbor = number | string | boolean | null | undefined | Uint8Array | Cbor[] | Map<Cbor, Cbor>

function decodeCbor(bytes: Uint8Array): Cbor | null {
  let pos = 0
  let items = 0
  const len = (info: number): number => {
    if (info < 24) return info
    const n = info === 24 ? 1 : info === 25 ? 2 : info === 26 ? 4 : info === 27 ? 8 : -1
    if (n < 0 || pos + n > bytes.length) throw new Error('cbor')
    let v = 0
    for (let i = 0; i < n; i++) v = v * 256 + bytes[pos++]!
    return v
  }
  const read = (depth: number): Cbor => {
    if (depth > 16 || ++items > MAX_ITEMS || pos >= bytes.length) throw new Error('cbor')
    const b = bytes[pos++]!
    const major = b >> 5
    const info = b & 31
    switch (major) {
      case 0: return len(info)
      case 1: return -1 - len(info)
      case 2: case 3: {
        const n = len(info)
        if (pos + n > bytes.length) throw new Error('cbor')
        const slice = bytes.slice(pos, pos + n)
        pos += n
        return major === 2 ? slice : new TextDecoder().decode(slice)
      }
      case 4: {
        const n = len(info)
        const out: Cbor[] = []
        for (let i = 0; i < n; i++) out.push(read(depth + 1))
        return out
      }
      case 5: {
        const n = len(info)
        const out = new Map<Cbor, Cbor>()
        for (let i = 0; i < n; i++) { const k = read(depth + 1); out.set(k, read(depth + 1)) }
        return out
      }
      case 6: len(info); return read(depth + 1) // a tag: its value
      case 7:
        if (info === 20) return false
        if (info === 21) return true
        if (info === 22) return null
        if (info === 23) return undefined
        if (info === 25 || info === 26 || info === 27) { len(info); return 0 } // floats: not used by tokens
        throw new Error('cbor')
      default: throw new Error('cbor')
    }
  }
  try {
    return read(0)
  } catch {
    return null
  }
}

/** The distinct keyset ids of a token, as lowercase hex for cashuB and as written for cashuA; null when unreadable. */
export function tokenKeysetIdsRaw(token: string): string[] | null {
  const ids = new Set<string>()
  if (token.startsWith('cashuA')) {
    const bytes = base64UrlToBytes(token.slice(6))
    if (!bytes) return null
    try {
      const json: unknown = JSON.parse(new TextDecoder().decode(bytes))
      const entries = (json as { token?: unknown }).token
      if (!Array.isArray(entries)) return null
      for (const e of entries) {
        const proofs = (e as { proofs?: unknown } | null)?.proofs
        if (!Array.isArray(proofs)) continue
        for (const p of proofs) {
          const id = (p as { id?: unknown } | null)?.id
          if (typeof id === 'string' && id.length > 0 && id.length <= 80) ids.add(id)
        }
      }
    } catch {
      return null
    }
    return [...ids]
  }
  if (token.startsWith('cashuB')) {
    const bytes = base64UrlToBytes(token.slice(6))
    const root = bytes ? decodeCbor(bytes) : null
    if (!(root instanceof Map)) return null
    const t = root.get('t')
    if (!Array.isArray(t)) return null
    for (const entry of t) {
      const i = entry instanceof Map ? entry.get('i') : undefined
      if (i instanceof Uint8Array && i.length > 0 && i.length <= 40) ids.add(toHex(i))
    }
    return [...ids]
  }
  return null
}

/** The version byte of a hex keyset id (00 = v1, 01 = v2, 02 = keysets v3); null for a non-hex (legacy) id. */
export function keysetIdVersionByte(id: string): number | null {
  return /^[0-9a-f]{16,}$/i.test(id) && id.length % 2 === 0 ? parseInt(id.slice(0, 2), 16) : null
}

/** The ids whose version byte the installed cashu-ts cannot resolve (03 and above with cashu-ts 5). */
export function unsupportedKeysetIds(ids: readonly string[]): string[] {
  return ids.filter(id => {
    const v = keysetIdVersionByte(id)
    return v !== null && v > MAX_SUPPORTED_KEYSET_VERSION_BYTE
  })
}

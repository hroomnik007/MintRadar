// The /v1/info and /v1/keysets answers of a mint are anyone's JSON (audit run-6, finding 4): a field of the wrong type
// ("motd": 1, "contact": [null]) used to reach the pages, where one string call on it took the whole page down. A field of
// the wrong type is dropped here; everything else passes through unchanged.
type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

const TEXT_FIELDS = ['name', 'version', 'description', 'description_long', 'motd', 'tos_url', 'icon_url', 'pubkey'] as const

/** Only object entries of an array (methods, contacts); a non-array is dropped by the caller. */
const objectsOf = (v: unknown[]): Obj[] => v.filter(isObj)

const NUT_LISTS_OF_OBJECTS = ['methods', 'supported', 'cached_endpoints', 'protected_endpoints'] as const

function cleanNut(entry: unknown): unknown {
  if (!isObj(entry)) return Array.isArray(entry) ? entry.filter(v => v !== null) : entry
  const out: Obj = { ...entry }
  for (const key of NUT_LISTS_OF_OBJECTS) {
    const v = out[key]
    if (key === 'supported' && !Array.isArray(v)) continue // a boolean on most NUTs
    if (v === undefined) continue
    if (Array.isArray(v)) out[key] = key === 'supported' ? v.filter(x => x !== null) : objectsOf(v)
    else delete out[key]
  }
  return out
}

/** The contact entries with a text method and a text info. */
export function sanitizeContacts(raw: unknown): Array<{ method: string; info: string }> {
  if (!Array.isArray(raw)) return []
  return objectsOf(raw).filter((c): c is { method: string; info: string } => typeof c['method'] === 'string' && typeof c['info'] === 'string')
}

/** A /v1/info body with every known field either of its documented type or absent. */
export function sanitizeMintInfo(raw: Obj): Obj {
  const out: Obj = { ...raw }
  for (const key of TEXT_FIELDS) if (key in out && typeof out[key] !== 'string') delete out[key]
  if ('urls' in out) out['urls'] = Array.isArray(out['urls']) ? out['urls'].filter(u => typeof u === 'string') : []
  if ('contact' in out) out['contact'] = sanitizeContacts(out['contact'])
  if ('time' in out && typeof out['time'] !== 'number') delete out['time']
  const nuts = isObj(out['nuts']) ? out['nuts'] : {}
  out['nuts'] = Object.fromEntries(Object.entries(nuts).filter(([, v]) => v !== null).map(([k, v]) => [k, cleanNut(v)]))
  return out
}

export interface CleanKeyset { id: string; unit: string; active: boolean; [key: string]: unknown }

/** The keyset entries with a text id and unit; a fee or expiry that is not a number is dropped. */
export function sanitizeKeysets(raw: readonly unknown[]): CleanKeyset[] {
  const out: CleanKeyset[] = []
  for (const k of raw) {
    if (!isObj(k) || typeof k['id'] !== 'string' || typeof k['unit'] !== 'string') continue
    const row: CleanKeyset = { ...k, id: k['id'], unit: k['unit'], active: k['active'] === true }
    for (const key of ['input_fee_ppk', 'final_expiry']) if (key in row && typeof row[key] !== 'number') delete row[key]
    out.push(row)
  }
  return out
}

/** The value with every U+0000 removed from its strings and keys: Postgres stores none, in text or in jsonb. */
export function stripNul<T>(value: T): T {
  const NUL = '\u0000'
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return v.includes(NUL) ? v.replaceAll(NUL, '') : v
    if (Array.isArray(v)) return v.map(walk)
    if (isObj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [walk(k) as string, walk(x)]))
    return v
  }
  return walk(value) as T
}

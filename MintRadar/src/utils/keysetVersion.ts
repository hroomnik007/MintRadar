// Keysets v3 (NUT-02 after cashubtc/nuts#443): an id is "02" followed by 64 hex characters (the keys are BLS12-381
// points). Display only: Mint Detail marks such a keyset, nothing is derived from it.
const V3_RE = /^02[0-9a-f]{64}$/

export function isV3KeysetId(id: string): boolean {
  return V3_RE.test(id)
}

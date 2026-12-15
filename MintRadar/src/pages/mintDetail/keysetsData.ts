import { keysetExpiryMs } from '@/utils/keysetExpiry'
import { type KnownMint } from '@/hooks/useKnownMints'
import { type MintKeyset } from '@/core/mint/api'

/** A mint that is not online has no live keysets: the last known ones (labelled with their check date), else null. */
export function lastKnownKeysetsOf(unavailable: boolean, liveKeysets: MintKeyset[] | null, knownMint: KnownMint | null): MintKeyset[] | null {
  // A mint that is not online has no live keysets: show the last known ones, labelled with their check date.
  return unavailable && (!liveKeysets || liveKeysets.length === 0) && knownMint?.lastKeysets && knownMint.lastKeysets.length > 0 && knownMint.lastKeysetsCheckedAt
    ? knownMint.lastKeysets.map(k => {
        const expiryMs = keysetExpiryMs(k.finalExpiry)
        return { id: k.id, unit: k.unit, active: k.active, ...(k.inputFeePpk !== null ? { input_fee_ppk: k.inputFeePpk } : {}), ...(expiryMs !== null ? { final_expiry: expiryMs / 1000 } : {}) }
      })
    : null
}

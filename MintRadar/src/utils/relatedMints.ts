// Mints that share a key with this one (owner 2026-12-15, review N5, "factual wording").
//
// Two facts MintRadar observes, worded as facts and never as ownership:
//  - "key": both mints report the same NUT-06 mint key in /v1/info (the same mint behind two addresses, as
//    mint.hashu.io + mine.hashu.io on 2026-12-15);
//  - "announcer": both were announced on Nostr (NIP-87, kind 38172) by the same key.
// Either side can declare these on its own (a mint can copy another's key into its info, anyone can announce any mint),
// so nothing says "same operator", the contact list is not used (too easy to copy), and a pair is shown only while BOTH
// mints answered within RELATED_MINTS_RECENT_DAYS (a dead copy does not stay linked to a live mint).

export const RELATED_MINTS_RECENT_DAYS = 7

export interface RelatedMintInput {
  url: string
  name?: string | null
  archived?: boolean
  lastOnlineAt?: string | null
  pubkey?: string | null
  nostrAnnouncePubkey?: string | null
}

export interface RelatedMint<T> {
  mint: T
  sameKey: boolean
  sameAnnouncer: boolean
}

const recent = (m: RelatedMintInput, now: number): boolean => {
  if (m.archived === true || !m.lastOnlineAt) return false
  const t = Date.parse(m.lastOnlineAt)
  return Number.isFinite(t) && now - t <= RELATED_MINTS_RECENT_DAYS * 86_400_000
}
const key = (v: string | null | undefined): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim().toLowerCase() : null)

/** The other recent mints that share the mint key or the NIP-87 announcer with `mint`, in list order. */
export function relatedMints<T extends RelatedMintInput>(mint: RelatedMintInput, known: readonly T[], now: number = Date.now()): RelatedMint<T>[] {
  if (!recent(mint, now)) return []
  const pk = key(mint.pubkey)
  const ann = key(mint.nostrAnnouncePubkey)
  if (pk === null && ann === null) return []
  const out: RelatedMint<T>[] = []
  for (const m of known) {
    if (m.url === mint.url || !recent(m, now)) continue
    const sameKey = pk !== null && key(m.pubkey) === pk
    const sameAnnouncer = ann !== null && key(m.nostrAnnouncePubkey) === ann
    if (sameKey || sameAnnouncer) out.push({ mint: m, sameKey, sameAnnouncer })
  }
  return out
}

/** The words before the mint's name in one line. */
export function relatedMintPrefix(r: { sameKey: boolean; sameAnnouncer: boolean }): string {
  if (r.sameKey && r.sameAnnouncer) return 'Reports the same mint key and the same Nostr announcer as'
  return r.sameKey ? 'Reports the same mint key as' : 'Announced on Nostr by the same key as'
}

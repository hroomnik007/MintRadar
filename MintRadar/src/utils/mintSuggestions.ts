import { displayName, mintHostname } from '@/utils/mintFormatting'

export interface SuggestedMint { url: string; name: string | null; iconUrl?: string | null; archived?: boolean }

const withoutScheme = (text: string): string => text.trim().toLowerCase().replace(/^https?:\/\//, '')

/**
 * The tracked mints that fit what was typed, by name or address: first the names that start with it, then the
 * addresses that do, then those that contain it, each group A to Z. An empty text gives them all. Mints we no longer check are left out.
 */
export function mintSuggestions<T extends SuggestedMint>(mints: readonly T[], typed: string): T[] {
  const query = withoutScheme(typed)
  return mints
    .filter(m => m.archived !== true)
    .map(mint => {
      const name = displayName(mint)
      const lowerName = name.toLowerCase()
      const addresses = [withoutScheme(mint.url), mintHostname(mint.url).toLowerCase()]
      const rank = lowerName.startsWith(query) ? 0
        : addresses.some(t => t.startsWith(query)) ? 1
        : [lowerName, ...addresses].some(t => t.includes(query)) ? 2 : 3
      return { mint, name, rank }
    })
    .filter(s => s.rank < 3)
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, 'en') || a.mint.url.localeCompare(b.mint.url, 'en'))
    .map(s => s.mint)
}

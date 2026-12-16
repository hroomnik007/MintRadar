// /for-operators (owner 2026-12-15, review N2): the badge snippets. Pure functions, so the tests pin the exact text
// an operator copies onto their website.

export const SITE_ORIGIN = 'https://mintradar.org'
export const BADGE_ALT = 'MintRadar Reliability Score'

export function badgeImageUrl(mintUrl: string, origin: string = SITE_ORIGIN): string {
  return `${origin}/api/badge?url=${encodeURIComponent(mintUrl)}`
}

export function mintPageUrl(mintUrl: string): string {
  return `${SITE_ORIGIN}/mint/${encodeURIComponent(mintUrl)}`
}

export function badgeHtml(mintUrl: string): string {
  return `<a href="${mintPageUrl(mintUrl)}"><img src="${badgeImageUrl(mintUrl)}" alt="${BADGE_ALT}" height="20"></a>`
}

export function badgeMarkdown(mintUrl: string): string {
  return `[![${BADGE_ALT}](${badgeImageUrl(mintUrl)})](${mintPageUrl(mintUrl)})`
}

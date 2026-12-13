// URL-like text in strings a mint controls (names, MOTDs, descriptions) → "[link]". Pure, no imports, so the pure
// report modules (monthlyReport.ts, monthlyReportArticle.ts) can use it without pulling in the DB or Nostr layers.
// A bare host name ("mint.example.com") is kept: it is how a mint without a name is shown.
export const URL_LIKE_RES: readonly RegExp[] = [
  /\b[a-z][a-z0-9+.-]*:\/\/\S*/gi,
  /\b(?:mailto|nostr|lightning|bitcoin|cashu[a-z]*|data|javascript|tel):\S+/gi,
  /\bwww\.\S+/gi,
  /\b(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/\S*|:\d+\S*)/gi,
]

export function defangUrls(s: string): string {
  let out = s
  for (const re of URL_LIKE_RES) out = out.replace(re, '[link]')
  return out
}

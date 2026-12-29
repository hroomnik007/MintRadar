import { Fragment } from 'react'

// Quiet highlighting of the documentation's code (curl, JavaScript, JSON): JavaScript keywords in the action ink, strings
// softer, comments dim. Green, amber and red stay reserved for the health of a mint. The text content is exactly `code`.

const TOKEN_RE = /(\/\/ [^\n]*|'[^'\n]*'|"[^"\n]*"|\b(?:const|let|if|else|for|of|throw|new|await|async|function|return|import|export|from)\b)/g

function kindOf(token: string): string {
  if (token.startsWith('//')) return 'c'
  if (token.startsWith('\'') || token.startsWith('"')) return 's'
  return 'k'
}

export function HighlightedCode({ code }: { code: string }) {
  // split() with one capturing group: every odd item is a token, the even ones are the text between them.
  return code.split(TOKEN_RE).map((part, i) => (
    i % 2 === 1 ? <span key={i} className={`hl-${kindOf(part)}`}>{part}</span> : <Fragment key={i}>{part}</Fragment>
  ))
}

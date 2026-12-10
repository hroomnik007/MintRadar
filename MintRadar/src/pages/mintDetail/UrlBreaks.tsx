import { Fragment } from 'react'

/** Soft wrap opportunities after each "/" and "." (the scheme stays whole). Same idea as the URL under the mint name. */
export function UrlBreaks({ url }: { url: string }) {
  const m = /^(https?:\/\/)(.*)$/.exec(url)
  const scheme = m ? m[1]! : ''
  const rest = m ? m[2]! : url
  return (
    <>
      {scheme}
      {rest.split(/(?<=[/.])/).map((part, i) => <Fragment key={i}>{part}<wbr /></Fragment>)}
    </>
  )
}

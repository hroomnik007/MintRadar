// A mint's name with its status dot after the last word (green online, red offline; the word for screen readers only).
// B1 (review 2026-12-01): the last word and the dot do not break apart, so the dot never lands alone on its own line in
// a narrow column (it did in Score movers at 30d: "SatScribe Mint" / "●"). A last word longer than TAIL_MAX characters
// may still wrap on its own (glued, it could stick out of a phone column).

const TAIL_MAX = 16

export function MintNameWithDot({ name, online }: { name: string; online: boolean | null }) {
  if (online === null) return <>{name}</>
  const k = name.lastIndexOf(' ')
  const head = k < 0 ? '' : name.slice(0, k + 1)
  const tail = k < 0 ? name : name.slice(k + 1)
  const dot = <span className={`stats-movers-dot${online ? ' on' : ''}`} aria-hidden="true" />
  return (
    <>
      {head}
      {tail.length <= TAIL_MAX
        ? <span className="stats-name-tail">{tail}{dot}</span>
        : <>{tail}{dot}</>}
      <span className="sr-only">{online ? 'online' : 'offline'}</span>
    </>
  )
}

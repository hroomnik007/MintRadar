import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Bell } from 'lucide-react'
import { db } from '@/db'
import { useUserRelays } from '@/hooks/useUserRelays'
import { setNotifyFlags, sendTestNotification, type NotifyField } from '@/core/nostr/notificationSubscription'
import { FAILURE_TEXT, testDmResultText } from '@/utils/notifyTexts'
import { confirmedNotify, confirmedMoreNotify, hasConfirmedAlert } from '@/utils/notifyState'
import { moreAlertsNote } from '@/utils/tooltipTexts'
import { InfoTooltip } from '@/components/InfoTooltip'


/** Which control is waiting for the server: "goes down or comes back" or one of the other three alerts. */
type Pending = 'alerts' | NotifyField | null

/**
 * The bell in the foot of a Watchlist card (W1, owner-approved 2026-12-22): copper when any alert of the mint is on, and it
 * opens the card's alert options (WatchAlerts). Every card carried the switch and "More alerts" before.
 */
export function AlertBell({ mintUrl, name, open, onToggle, controls }: { mintUrl: string; name: string; open: boolean; onToggle: () => void; controls: string }) {
  const on = useLiveQuery(async () => hasConfirmedAlert(await db.watchlist.get(mintUrl)), [mintUrl]) ?? false
  return (
    <button
      type="button"
      className={`card-bell${on ? ' on' : ''}`}
      aria-label={`Alerts for ${name}: ${on ? 'on' : 'off'}`}
      aria-expanded={open}
      aria-controls={open ? controls : undefined}
      onClick={e => { e.stopPropagation(); onToggle() }}
    >
      <Bell size={17} aria-hidden="true" />
    </button>
  )
}

/**
 * The alert options of one watched mint, opened by its bell. Four switches of one look (owner 2026-12-24; the last
 * three were checkboxes), independent of each other. The first turns "goes down" and "goes up" on or off together in ONE
 * request. Every control is on only
 * when the server confirmed it (confirmedNotify): a press stays pending until the server answers and never shows "on"
 * early. Returns null until the IndexedDB entry is read.
 */
export function WatchAlerts({ mintUrl, name, id }: { mintUrl: string; name: string; id: string }) {
  const { read: userReadRelays, dm: dmRelays } = useUserRelays()
  const entry = useLiveQuery(() => db.watchlist.get(mintUrl), [mintUrl])
  const [pending, setPending] = useState<Pending>(null)
  const [error, setError] = useState<string | null>(null)
  // Synchronous guard: a second click in the same tick (before React re-renders `pending`) is dropped.
  const busy = useRef(false)

  if (!entry) return null
  const state = confirmedNotify(entry)
  const more = confirmedMoreNotify(entry)
  // On when either is on (an older entry can hold only one of the two); switching sets both to the new value.
  const alertsOn = state.down || state.up

  const send = (which: Exclude<Pending, null>, changes: Partial<Record<NotifyField, boolean>>, turningOn: boolean) => {
    if (busy.current) return
    busy.current = true
    setPending(which)
    void setNotifyFlags(mintUrl, changes, userReadRelays, dmRelays).then(result => {
      if (result.ok) setError(null)
      else setError(FAILURE_TEXT[result.reason] ?? `Couldn't turn ${turningOn ? 'on' : 'off'} notifications. Try again.`)
    }).finally(() => {
      busy.current = false
      setPending(null)
    })
  }

  /** One alert: a switch and its words. The words are a label, so pressing them switches it too. */
  const row = (which: Exclude<Pending, null>, on: boolean, changes: Partial<Record<NotifyField, boolean>>, text: string, label: string, info?: ReactNode) => {
    const switchId = `${id}-${which}`
    return (
      <div className="notify-strip-row">
        <button
          type="button"
          role="switch"
          id={switchId}
          className="wl-switch"
          aria-checked={on}
          aria-label={label}
          aria-busy={pending === which || undefined}
          disabled={pending !== null}
          onClick={() => send(which, changes, !on)}
        >
          {pending === which && <span className="notify-spinner" aria-hidden="true" />}
        </button>
        <label className="wl-switch-label" htmlFor={switchId} aria-hidden="true">{text}</label>
        {info}
      </div>
    )
  }

  return (
    <div className="notify-strip" id={id} onClick={e => e.stopPropagation()}>
      <div className="notify-list" role="group" aria-label={`Alerts for ${name}`}>
        {row('alerts', alertsOn, { notifyOnDown: !alertsOn, notifyOnUp: !alertsOn }, 'Goes down or comes back', `Alerts for ${name}: a private message when it goes down or comes back`)}
        {/* Owner-approved review 2026-12-16 (WL1): what happens, in the words of Mint Detail; the NUT numbers are in the ⓘ. */}
        {row('notifyOnMintMeltIssues', more.mintMelt, { notifyOnMintMeltIssues: !more.mintMelt }, 'Failed deposits or withdrawals', `Notify when deposits or withdrawals at ${name} keep failing`)}
        {row('notifyOnVersionOutdated', more.versionOutdated, { notifyOnVersionOutdated: !more.versionOutdated }, 'Outdated software', `Notify when ${name} runs outdated software`)}
        {/* What triggers the last three and how often: behind an ⓘ after the last one (owner 2026-12-11; a visible line
            from 2026-10-14 made the open card much taller). */}
        {row('notifyOnNutLoss', more.nutLoss, { notifyOnNutLoss: !more.nutLoss }, 'Deposits or withdrawals stop', `Notify when ${name} stops deposits or withdrawals (NUT-04 or NUT-05)`,
          <InfoTooltip text={moreAlertsNote()} label="When these alerts are sent" width={300} className="notify-more-info" />)}
      </div>
      <div className="notify-strip-msg" role="status">{error}</div>
    </div>
  )
}

/**
 * The alerts line above the Watchlist cards: how many mints have an alert on, and "Turn on for all" (goes down and comes
 * back). One signed request per mint, one after the other: a signer may ask for each. It stops at the first failure and
 * says why; what was turned on before that stays on.
 */
export function AlertsSummary({ mintUrls, children }: { mintUrls: readonly string[]; children: ReactNode }) {
  const { read: userReadRelays, dm: dmRelays } = useUserRelays()
  const entries = useLiveQuery(() => db.watchlist.toArray(), [])
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const busy = useRef(false)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  if (!entries) return null
  const mine = entries.filter(e => mintUrls.includes(e.url))
  const on = mine.filter(hasConfirmedAlert).length
  const off = mine.filter(e => { const s = confirmedNotify(e); return !s.down && !s.up }).map(e => e.url)
  const run = async () => {
    if (busy.current) return
    busy.current = true
    setError(null)
    for (const [i, url] of off.entries()) {
      if (!alive.current) break // the visitor left the page: no more signing requests
      setProgress({ done: i, total: off.length })
      const result = await setNotifyFlags(url, { notifyOnDown: true, notifyOnUp: true }, userReadRelays, dmRelays)
      if (!result.ok) { setError(FAILURE_TEXT[result.reason] ?? "Couldn't turn on notifications. Try again."); break }
    }
    busy.current = false
    setProgress(null)
  }
  return (
    <>
      <p className="wl-notify-explainer">
        <span><b>{on === 0 ? 'No alerts on.' : `Alerts on for ${on} of ${mine.length} ${mine.length === 1 ? 'mint' : 'mints'}.`}</b> They come as Nostr private messages.</span>
        {children}
      </p>
      {(off.length > 0 || progress) && (
        <button type="button" className="wl-test-dm-btn wl-all-on" onClick={() => void run()} disabled={progress !== null} aria-busy={progress !== null || undefined}>
          {progress ? <><span className="notify-spinner" aria-hidden="true" />Turning on {progress.done + 1} of {progress.total}</> : mine.length === 1 ? 'Turn on' : 'Turn on for all'}
        </button>
      )}
      <span className="wl-all-msg" role="status">{error}</span>
    </>
  )
}

/**
 * "Send a test message" under the Watchlist explainer (2026-12-10): one signed request, the server sends a fixed DM
 * over the relays the alerts use and answers how many accepted it and how the newest alert went. Shown only while at
 * least one watched mint has an alert on (the server needs a subscription).
 */
export function TestAlertLine({ nameOf }: { nameOf: (mintUrl: string) => string }) {
  const anyAlertOn = useLiveQuery(async () => (await db.watchlist.toArray()).some(hasConfirmedAlert), [])
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const busy = useRef(false)
  if (!anyAlertOn) return null
  const run = () => {
    if (busy.current) return
    busy.current = true
    setPending(true)
    void sendTestNotification().then(result => setMessage(testDmResultText(result, nameOf))).finally(() => {
      busy.current = false
      setPending(false)
    })
  }
  return (
    <p className="wl-test-dm">
      <button type="button" className="wl-test-dm-btn" onClick={run} disabled={pending} aria-busy={pending || undefined}>
        {pending && <span className="notify-spinner" aria-hidden="true" />}Send a test message
      </button>
      <span className="wl-test-dm-msg" role="status">{message}</span>
    </p>
  )
}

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


const IcCheck = () => (
  <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
    <path d="M1.8 5.3L4 7.5L8.2 2.7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
)

/** Which control is waiting for the server: the Alerts switch or one of the three "More alerts" pills. */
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
 * The alert options of one watched mint, opened by its bell. The switch turns "goes down" and "goes up" on or off
 * together in ONE request; the other three are pills under it. Every control is on only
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

  const moreIsOn: Record<'notifyOnMintMeltIssues' | 'notifyOnVersionOutdated' | 'notifyOnNutLoss', boolean> = {
    notifyOnMintMeltIssues: more.mintMelt,
    notifyOnVersionOutdated: more.versionOutdated,
    notifyOnNutLoss: more.nutLoss,
  }
  const pill = (field: keyof typeof moreIsOn, text: string, label: string) => {
    const on = moreIsOn[field]
    return (
      <button
        type="button"
        className={`notify-pill${on ? ' on' : ''}`}
        aria-pressed={on}
        aria-label={label}
        aria-busy={pending === field || undefined}
        disabled={pending !== null}
        onClick={e => { e.stopPropagation(); send(field, { [field]: !on }, !on) }}
      >
        <span className="notify-pill-icon" aria-hidden="true">
          {pending === field ? <span className="notify-spinner" /> : on ? <IcCheck /> : null}
        </span>
        <span>{text}</span>
      </button>
    )
  }

  return (
    <div className="notify-strip" id={id} onClick={e => e.stopPropagation()}>
      <div className="notify-strip-row" role="group" aria-label={`Alerts for ${name}`}>
        <button
          type="button"
          role="switch"
          className="wl-switch"
          aria-checked={alertsOn}
          aria-label={`Alerts for ${name}: a private message when it goes down or comes back`}
          aria-busy={pending === 'alerts' || undefined}
          disabled={pending !== null}
          onClick={() => send('alerts', { notifyOnDown: !alertsOn, notifyOnUp: !alertsOn }, !alertsOn)}
        >
          {pending === 'alerts' && <span className="notify-spinner" aria-hidden="true" />}
        </button>
        <span className="wl-switch-label" aria-hidden="true">Goes down or comes back</span>
      </div>
        <div className="notify-more-pills">
          {/* Owner-approved review 2026-12-16 (WL1): what happens, in the words of Mint Detail; the NUT numbers are in the ⓘ. */}
          {pill('notifyOnMintMeltIssues', 'Failed deposits or withdrawals', `Notify when deposits or withdrawals at ${name} keep failing`)}
          {pill('notifyOnVersionOutdated', 'Outdated software', `Notify when ${name} runs outdated software`)}
          {pill('notifyOnNutLoss', 'Deposits or withdrawals stop', `Notify when ${name} stops deposits or withdrawals (NUT-04 or NUT-05)`)}
          {/* What triggers each pill and how often: behind an ⓘ after the pills (owner 2026-12-11; a visible line
              from 2026-10-14 made the open card much taller). */}
          <InfoTooltip text={moreAlertsNote()} label="When these alerts are sent" width={300} className="notify-more-info" />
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

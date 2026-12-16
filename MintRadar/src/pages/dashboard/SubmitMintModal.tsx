import { useState, useMemo, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import type { NostrEvent } from 'nostr-tools'
import { loadSharedPool } from '@/core/nostr/lazy'
import { MintFavicon } from '@/components/mint/MintFavicon'
import type { KnownMint } from '@/hooks/useKnownMints'
import { useModalFocus } from '@/hooks/useModalFocus'
import { useVisualViewportFit } from '@/hooks/useVisualViewportFit'
import type { MintStatus } from '@core/mint/api'
import { latencyColor, displayName as mintDisplayName } from '@/utils/mintFormatting'
import { cleanMintName } from '@/utils/cleanMintName'
import { TRACKED_NUT_KEYS } from '@/constants/nuts'
import { sortUnits } from '@/utils/sortUnits'
import { isNutOffered } from '@/utils/nutSupport'
import { probeErrorMessage, probeRateLimitMessage, isProbeErrorKind, type ProbeErrorKind } from '@/utils/probeErrorMessages'
import { classifySubmitInput, submitInputReason } from '@/utils/submitInput'
import { parseBulkInput, bulkFailureMessage, MAX_BULK_URLS } from '@/utils/bulkInput'
import { getHostname } from './hostname'
import { useSheetSwipe } from '@/hooks/useSheetSwipe'

const IcClose = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
    <line x1="2" y1="2" x2="10" y2="10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
    <line x1="10" y1="2" x2="2" y2="10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
  </svg>
)

// One clear banner for a 429 from /api/mints/discover, instead of repeating
// "Too many requests" on every row of the Bulk submit list. Uses the
// backend's Retry-After header (seconds) for an exact wait time when
// present; falls back to a generic "try again later" otherwise.
function rateLimitMessage(retryAfterHeader: string | null): string {
  const seconds = retryAfterHeader !== null ? Number(retryAfterHeader) : NaN
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return 'Rate limit reached — try again later.'
  }
  const minutes = Math.ceil(seconds / 60)
  const wait = minutes <= 1 ? 'a minute' : `${minutes} minutes`
  return `Rate limit reached — try again in ${wait}.`
}

// `relay.nostr.band` removed 2026-09-23 — confirmed dead (WS connect timeout), same finding
// as the 2026-09-19 relay audit that already dropped it from DISCOVERY_RELAYS etc.
const NOSTR_LOOKUP_RELAYS = [
  'wss://relay.damus.io',
  'wss://nos.lol',
  'wss://relay.primal.net',
  'wss://relay.snort.social',
  'wss://offchain.pub',
  'wss://nostr-pub.wellorder.net',
]
// nostr-tools gives up waiting for EOSE after 4.4 s; an EOSE that arrives sooner came from the relay.
const LOOKUP_REAL_EOSE_MS = 4000

/** The persistent banner the Mints page shows after a submit (it outlives this dialog). */
export interface QueuedBanner {
  id: number
  message: string
  tone: 'success' | 'info' | 'error'
  watchUrls: string[]
  attempts: number
}

/** "Add a mint" (Single and Bulk), moved out of Dashboard.tsx on 2026-12-10 with its state. It is mounted only while open,
 *  so every open starts empty (Dashboard's openSubmit reset every field before). A submit still in flight when the dialog
 *  closes reports its banner through onQueued, as before. */
export function SubmitMintModal({ knownMintsData, onClose, onQueued }: {
  knownMintsData: KnownMint[] | undefined
  onClose: () => void
  onQueued: (banner: QueuedBanner) => void
}) {
  const dialogRef = useModalFocus('.submit-modal-input') // the Single field first (was autoFocus, which made the input the recorded "trigger")
  const sheetSwipe = useSheetSwipe(onClose) // S7 (UI/UX review 2026-12-16): a bottom sheet on phones, pulled down to close
  const queryClient = useQueryClient()
  const [submitTab, setSubmitTab] = useState<'single' | 'bulk'>('single')
  const [submitInput, setSubmitInput] = useState('')
  const [submitState, setSubmitState] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const [submitMsg, setSubmitMsg] = useState('')
  // Populated when a newly-submitted URL shares a mint pubkey with an
  // already-tracked mint (backend/src/mintPubkey.ts). Informational only —
  // both URLs stay tracked as separate rows, nothing is merged.
  const [submitAliasOf, setSubmitAliasOf] = useState<{ url: string; name: string | null }[]>([])
  // Probe/lookup results are keyed by the input they were produced for —
  // 'loading' and 'idle' are derived below instead of set synchronously in effects.
  const [probe, setProbe] = useState<{ url: string; state: 'success' | 'error'; result: { name: string | null; version: string | null; nutCount: number; latencyMs: number | null; units: string[] } | null; errorKind?: ProbeErrorKind; rateLimitMsg?: string }>({ url: '', state: 'error', result: null })
  // The outcome of one Nostr key lookup, keyed by the input it was run for (derived 'loading' while none matches).
  const [nostrLookup, setNostrLookup] = useState<{ input: string; outcome: 'found' | 'empty' | 'unreachable' | 'nonhttps'; url: string }>({ input: '', outcome: 'empty', url: '' })
  // The reason line follows the input only after a short pause, so the live region does not announce every keystroke.
  const [settledInput, setSettledInput] = useState('')

  // Every URL MintRadar already tracks (the same normalised form the Single field submits): the Add a mint preview says
  // "Already tracked" for these and does not offer to submit them (the server still answers isNew: false for a re-submit).
  const knownUrlSet = useMemo(() => new Set((knownMintsData ?? []).map(m => m.url)), [knownMintsData])

  const submitTrimmed = submitInput.trim()
  const inputClass = useMemo(() => classifySubmitInput(submitInput), [submitInput])
  const lookupPubkey = inputClass.kind === 'npub' ? inputClass.pubkey : null
  const lookupResult = lookupPubkey !== null && nostrLookup.input === submitTrimmed ? nostrLookup : null
  const lookupLoading = lookupPubkey !== null && lookupResult === null
  // The one URL the Single tab previews and submits: a typed https URL, or the mint a key's announcement points to.
  const submitUrl = inputClass.kind === 'url' ? inputClass.url : lookupResult?.outcome === 'found' ? lookupResult.url : ''
  const submitTracked = submitUrl !== '' && knownUrlSet.has(submitUrl)
  const trackedMint = submitTracked ? (knownMintsData ?? []).find(m => m.url === submitUrl) : undefined
  const probeState: 'idle' | 'loading' | 'success' | 'error' =
    submitUrl === '' || submitTracked ? 'idle'
    : probe.url === submitUrl ? probe.state
    : 'loading'
  const probeResult = probe.url === submitUrl && probeState === 'success' ? probe.result : null
  const submitReason = settledInput === submitInput ? submitInputReason(inputClass) : null
  // An empty field shows no reason line (the description and the helper above already say it); the Submit button then
  // points assistive technology at those two instead of at the empty status region.
  const submitEmpty = inputClass.kind === 'empty'
  const submitDisabled = submitTracked || probeState !== 'success' || submitState === 'loading'
  // The URL the last successful submit added (the success view's "Open mint page").
  const [submittedUrl, setSubmittedUrl] = useState('')

  // Bulk submit state
  const [bulkInput, setBulkInput] = useState('')
  const [bulkProgress, setBulkProgress] = useState<Array<{ url: string; status: 'pending' | 'probing' | 'added' | 'duplicate' | 'failed'; error?: string; aliasOf?: { url: string; name: string | null }[] }>>([])
  const [bulkRunning, setBulkRunning] = useState(false)
  // The live summary follows the textarea only after a short pause (it sits in a live region).
  const [bulkSettled, setBulkSettled] = useState('')
  // One message for a whole submission that failed as a whole (timeout, network, bad answer) — never per-row guesses.
  const [bulkError, setBulkError] = useState<string | null>(null)
  // Lines of the submission that were not sent (invalid or duplicate), for the results note.
  const [bulkSkipped, setBulkSkipped] = useState(0)
  const [bulkDone, setBulkDone] = useState(false)
  // Set only on a 429 from /api/mints/discover — a single banner shown above
  // the row list instead of repeating "Too many requests" on every row (see
  // handleBulkSubmit below).
  const [bulkRateLimitMsg, setBulkRateLimitMsg] = useState<string | null>(null)
  const bulkParsed = useMemo(() => parseBulkInput(bulkSettled), [bulkSettled])
  useEffect(() => {
    const timer = setTimeout(() => setBulkSettled(bulkInput), 400)
    return () => clearTimeout(timer)
  }, [bulkInput])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])

  useEffect(() => {
    if (submitState !== 'success') return
    const timer = setTimeout(() => onClose(), 3000)
    return () => clearTimeout(timer)
  }, [submitState, onClose])

  // The on-screen keyboard covers the lower part of the page without resizing it: keep the dialog in what is visible.
  useVisualViewportFit(true)

  // Single <-> Bulk: focus follows the tab to its field, deliberately (the first mount is handled by useModalFocus).
  const prevSubmitTab = useRef(submitTab)
  const tabKeyNav = useRef(false) // arrow/Home/End on the tabs keeps focus on the tab (roving tabindex)
  useEffect(() => {
    if (prevSubmitTab.current === submitTab) return
    prevSubmitTab.current = submitTab
    if (tabKeyNav.current) { tabKeyNav.current = false; return }
    document.querySelector<HTMLElement>(submitTab === 'bulk' ? '.submit-modal .bulk-textarea' : '.submit-modal .submit-modal-input')?.focus({ preventScroll: true })
  }, [submitTab])

  function handleSubmitTabKey(e: React.KeyboardEvent) {
    const order: Array<'single' | 'bulk'> = ['single', 'bulk']
    const i = order.indexOf(submitTab)
    let next: 'single' | 'bulk' | null = null
    if (e.key === 'ArrowRight') next = order[(i + 1) % 2] ?? null
    else if (e.key === 'ArrowLeft') next = order[(i + 1) % 2] ?? null
    else if (e.key === 'Home') next = 'single'
    else if (e.key === 'End') next = 'bulk'
    if (next === null) return
    e.preventDefault()
    if (next !== submitTab) { tabKeyNav.current = true; setSubmitTab(next) }
    document.getElementById(`submit-tab-${next}`)?.focus({ preventScroll: true })
  }

  function handleSubmitInputChange(value: string) {
    setSubmitInput(value)
    // A new value invalidates the previous attempt's error (a submit in flight keeps its 'loading').
    if (submitState === 'error') setSubmitState('idle')
  }

  useEffect(() => {
    const timer = setTimeout(() => setSettledInput(submitInput), 400)
    return () => clearTimeout(timer)
  }, [submitInput])

  // Nostr key lookup — only a valid npub gets here (classifySubmitInput); hex, nsec, nprofile, junk, http and
  // malformed values never reach a relay. Same relays, filter, 600 ms debounce and 8 s limit as before. Every lookup
  // belongs to the input it was started for: the cleanup (input changed, modal closed) marks it stale, closes its
  // subscriptions, and a stale result never touches state.
  // The relays are queried one subscription each (the same as one subscribeMany over all of them) so that a relay
  // that really answered can be told apart from one that never did: nostr-tools declares EOSE on its own after
  // ~4.4 s of silence, which is not an answer.
  useEffect(() => {
    if (lookupPubkey === null) return
    const input = submitTrimmed
    const pubkey = lookupPubkey
    let stale = false
    let done = false
    let answered = 0
    let pending = NOSTR_LOOKUP_RELAYS.length
    let hardTimeout: ReturnType<typeof setTimeout> | undefined
    const events: NostrEvent[] = []
    const subs: { close: (reason?: string) => void }[] = []
    const settle = () => {
      if (stale || done) return
      done = true
      clearTimeout(hardTimeout)
      subs.forEach(sub => sub.close('lookup done'))
      // The authors filter is only a request: ignore anything a relay returns that is not this key's announcement.
      // The newest announcement wins (equal created_at: the first one received), whatever order or relay it came from;
      // one stamped more than 10 minutes ahead of this clock is ignored. An older announcement is never a fallback.
      const horizon = Math.floor(Date.now() / 1000) + 600
      let newest: NostrEvent | undefined
      for (const e of events) {
        if (e.kind !== 38172 || e.pubkey !== pubkey || e.created_at > horizon) continue
        if (!newest || e.created_at > newest.created_at) newest = e
      }
      if (!newest && answered === 0) { setNostrLookup({ input, outcome: 'unreachable', url: '' }); return }
      const announced = newest?.tags.find(t => t[0] === 'u' && t[1])?.[1]
      if (!announced) { setNostrLookup({ input, outcome: 'empty', url: '' }); return }
      const c = classifySubmitInput(announced)
      setNostrLookup(c.kind === 'url' ? { input, outcome: 'found', url: c.url } : { input, outcome: 'nonhttps', url: '' })
    }
    const timer = setTimeout(() => {
      hardTimeout = setTimeout(settle, 8000)
      // The relay pool (nostr-tools) loads on first use, not with the home page (src/core/nostr/lazy.ts). The 8 s
      // deadline already runs, so a slow or failed load ends as "unreachable" like silent relays do.
      void loadSharedPool().then(sharedPool => {
        if (stale) return
        // Measured from the subscribe, so the module download does not count against a relay's answer time.
        const startedAt = Date.now()
        for (const relay of NOSTR_LOOKUP_RELAYS) {
          let relayDone = false
          const relayFinished = (answeredByRelay: boolean) => {
            if (relayDone) return
            relayDone = true
            if (answeredByRelay) answered++
            pending--
            if (pending === 0) settle()
          }
          const sub = sharedPool.subscribeMany([relay], { kinds: [38172], authors: [pubkey], limit: 5 }, {
            onevent: e => { events.push(e) },
            // Faster than the library's own EOSE timeout = the relay really answered. A relay that failed or closed
            // also reports EOSE, synchronously before its onclose: the microtask lets onclose (a failure) win.
            oneose: () => { queueMicrotask(() => { relayFinished(Date.now() - startedAt < LOOKUP_REAL_EOSE_MS); sub.close('lookup done') }) },
            onclose: () => relayFinished(false),
          })
          subs.push(sub)
        }
      }, () => {})
    }, 600)
    return () => { stale = true; clearTimeout(timer); clearTimeout(hardTimeout); subs.forEach(sub => sub.close('stale')) }
  }, [submitTrimmed, lookupPubkey])

  useEffect(() => {
    if (submitUrl === '' || submitTracked) return // a tracked mint needs no probe: the preview says "Already tracked"
    // Same rule as the lookup: the preview belongs to the URL it was probed for; a stale answer is dropped
    // (and the request aborted when the URL changes or the modal closes).
    const ctrl = new AbortController()
    const timer = setTimeout(() => {
      fetch(`/api/mint/probe?url=${encodeURIComponent(submitUrl)}`, { signal: ctrl.signal })
        .then(res => {
          if (res.status === 429) {
            // Our own limit on unknown-URL probes (not the mint host's) — keep the input, no auto-retry.
            if (!ctrl.signal.aborted) setProbe({ url: submitUrl, state: 'error', result: null, rateLimitMsg: probeRateLimitMessage(res.headers.get('Retry-After')) })
            return null
          }
          if (!res.ok) throw new Error()
          return res.json() as Promise<MintStatus>
        })
        .then(data => {
          if (data === null || ctrl.signal.aborted) return
          if (data.online && data.info) {
            const nuts = data.info.nuts as Record<string, unknown>
            setProbe({
              url: submitUrl,
              state: 'success',
              result: {
                // Cleaned like every displayed mint name (cleanMintName.ts); '' = nothing displayable -> "Unknown mint".
                name: cleanMintName(data.info.name, '') || null,
                version: data.info.version ?? null,
                // The tracked NUTs the mint offers (declared, not switched off), like the Mint detail header (not every key of `nuts`).
                nutCount: TRACKED_NUT_KEYS.filter(key => isNutOffered(nuts[key])).length,
                latencyMs: data.latencyMs,
                // The units of its active keysets, sat first (sortUnits), for the preview line.
                units: sortUnits([...new Set((data.keysets ?? []).filter(k => k.active !== false && typeof k.unit === 'string').map(k => k.unit.toLowerCase()))]),
              },
            })
          } else {
            setProbe({ url: submitUrl, state: 'error', result: null, ...(isProbeErrorKind(data.errorKind) ? { errorKind: data.errorKind } : {}) })
          }
        })
        .catch(() => {
          if (ctrl.signal.aborted) return
          setProbe({ url: submitUrl, state: 'error', result: null })
        })
    }, 600)
    return () => { ctrl.abort(); clearTimeout(timer) }
  }, [submitUrl, submitTracked])

  function handleSubmitMint() {
    // aria-disabled keeps the button clickable, so the guard lives here.
    if (submitDisabled) return
    setSubmitState('loading')
    setSubmitAliasOf([])
    fetch('/api/mint/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: submitUrl }),
    })
      .then(res => res.json().then(data => ({ ok: res.ok, data })))
      .then(({ ok, data }: {
        ok: boolean
        data: {
          success?: boolean
          isNew?: boolean
          error?: string
          errorKind?: string
          name?: string | null
          aliasOf?: { url: string; name: string | null }[]
        }
      }) => {
        if (!ok) {
          setSubmitState('error')
          setSubmitMsg(probeErrorMessage(data.errorKind) ?? data.error ?? 'Submission failed')
        } else {
          setSubmitState('success')
          // A6: say which mint and when its first check runs; the success view links to its page.
          const addedName = cleanMintName(data.name ?? probeResult?.name ?? '', '') || getHostname(submitUrl)
          setSubmitMsg(
            data.isNew === false
              ? 'Already tracked — this mint is already known to MintRadar.'
              : `Added ${addedName}. Its first check runs within 5 minutes.`
          )
          setSubmittedUrl(submitUrl)
          setSubmitAliasOf(data.aliasOf ?? [])
          void queryClient.invalidateQueries({ queryKey: ['mints-known'] })
          // Already-tracked URLs keep the modal message only — no persistent
          // banner (nothing new for the dashboard to wait on).
          if (data.isNew !== false) {
            onQueued({
              id: Date.now(),
              message: 'Added. It will show up in the list shortly.',
              tone: 'success',
              watchUrls: [submitUrl],
              attempts: 0,
            })
          }
        }
      })
      .catch(() => {
        setSubmitState('error')
        setSubmitMsg('Network error. Please try again.')
      })
  }

  async function handleBulkSubmit() {
    // Parsed from the live text, not the debounced copy: what is sent is exactly what the textarea holds now.
    const parsed = parseBulkInput(bulkInput)
    const urls = parsed.valid
    if (urls.length === 0 || urls.length > MAX_BULK_URLS) return
    setBulkProgress(urls.map(url => ({ url, status: 'probing' as const })))
    setBulkRunning(true)
    setBulkDone(false)
    setBulkRateLimitMsg(null)
    setBulkError(null)
    setBulkSkipped(parsed.invalid.length + parsed.duplicates.length)

    // Back to the form with the text intact and one message for the whole submission.
    const failAsWhole = (message: string) => {
      setBulkProgress([])
      setBulkRunning(false)
      setBulkDone(false)
      setBulkError(message)
      void queryClient.invalidateQueries({ queryKey: ['mints-known'] })
    }
    const SLOW = 'The server took too long to answer. Some mints may have been added, refresh the list to check.'

    let res: Response
    try {
      // `source: 'bulk'` — an explicit user action, drawing from its own rate-limit budget separate from the
      // background NIP-87 discovery scan (see useNostrDiscovery.ts / DISCOVER_BULK_RATE_LIMIT_MAX).
      res = await fetch('/api/mints/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ urls, source: 'bulk' }),
      })
    } catch {
      failAsWhole(SLOW)
      return
    }
    if (res.status === 429) {
      // Nothing in this batch was processed — rows go back to "pending" and one message explains why.
      setBulkRateLimitMsg(rateLimitMessage(res.headers.get('Retry-After')))
      setBulkProgress(prev => prev.map(p => ({ ...p, status: 'pending' as const })))
      setBulkRunning(false)
      setBulkDone(true)
      return
    }
    if (res.status === 502 || res.status === 503 || res.status === 504) { failAsWhole(SLOW); return }
    let data: {
      error?: string
      results?: Array<{ url: string; success: boolean; isNew: boolean; error?: string; errorKind?: string; aliasOf?: { url: string; name: string | null }[] }>
    }
    try {
      data = await res.json() as typeof data
    } catch {
      failAsWhole(SLOW)
      return
    }
    if (!res.ok || !Array.isArray(data.results)) { failAsWhole(data.error ?? 'Submission failed. Try again.'); return }
    const results = data.results
    // Rows map to the sent lines by index, so they are only trusted when the counts agree.
    if (results.length !== urls.length) {
      failAsWhole('The server returned an unexpected answer. Some mints may have been added, refresh the list to check.')
      return
    }
    const progress = results.map((r, k) => {
      const url = urls[k] ?? r.url
      if (!r.success) return { url, status: 'failed' as const, error: bulkFailureMessage(r.errorKind, r.error) }
      return { url, status: r.isNew ? 'added' as const : 'duplicate' as const, aliasOf: r.aliasOf ?? [] }
    })
    setBulkProgress(progress)
    setBulkRunning(false)
    setBulkDone(true)
    void queryClient.invalidateQueries({ queryKey: ['mints-known'] })

    const added = progress.filter(p => p.status === 'added')
    const tracked = progress.filter(p => p.status === 'duplicate').length
    const failed = progress.filter(p => p.status === 'failed').length
    // One banner summarizing the whole batch, not one per URL.
    onQueued({
      id: Date.now(),
      message: `${added.length} added, ${tracked} already tracked, ${failed} failed`,
      tone: failed === 0 ? 'success' : added.length + tracked === 0 ? 'error' : 'info',
      watchUrls: added.map(p => p.url),
      attempts: 0,
    })
  }

  const bulkAdded = bulkProgress.filter(p => p.status === 'added').length
  const bulkDuplicate = bulkProgress.filter(p => p.status === 'duplicate').length
  const bulkFailed = bulkProgress.filter(p => p.status === 'failed').length
  const bulkTone: 'success' | 'warning' | 'error' = bulkFailed === 0 ? 'success' : bulkAdded + bulkDuplicate === 0 ? 'error' : 'warning'
  const bulkValidCount = bulkParsed.valid.length
  const bulkAlreadyTracked = knownMintsData ? bulkParsed.valid.filter(u => knownUrlSet.has(u)).length : null
  const bulkOverBy = bulkValidCount - MAX_BULK_URLS
  const bulkDisabled = bulkValidCount === 0 || bulkOverBy > 0
  // Same notion of "empty" as the live summary (the debounced copy): no reason line then, the description says it.
  const bulkEmpty = bulkSettled.trim() === ''
  const bulkReason =
    bulkOverBy > 0 ? `Up to ${MAX_BULK_URLS} mints per submission. Remove ${bulkOverBy} ${bulkOverBy === 1 ? 'line' : 'lines'}.`
    : bulkValidCount === 0 ? (bulkSettled.trim() === '' ? 'Paste at least one https:// mint URL.' : 'No valid https:// mint URLs yet.')
    : null

  return (
    <div className="submit-modal-overlay" onClick={() => onClose()}>
      <div className="submit-modal" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="submit-modal-title" ref={dialogRef} {...sheetSwipe}>
        <button type="button" className="submit-modal-close" onClick={() => onClose()} aria-label="Close"><IcClose /></button>
        <div className="submit-modal-title" id="submit-modal-title">Add a mint</div>
        <div className="submit-tabs" role="tablist" aria-label="Submit mode" onKeyDown={handleSubmitTabKey}>
          <button type="button" role="tab" id="submit-tab-single" aria-selected={submitTab === 'single'} aria-controls="submit-panel-single" tabIndex={submitTab === 'single' ? 0 : -1} className={`submit-tab-btn${submitTab === 'single' ? ' active' : ''}`} onClick={() => setSubmitTab('single')}>Single</button>
          <button type="button" role="tab" id="submit-tab-bulk" aria-selected={submitTab === 'bulk'} aria-controls="submit-panel-bulk" tabIndex={submitTab === 'bulk' ? 0 : -1} className={`submit-tab-btn${submitTab === 'bulk' ? ' active' : ''}`} onClick={() => setSubmitTab('bulk')}>Bulk</button>
        </div>

        {submitTab === 'single' && (
          <div role="tabpanel" id="submit-panel-single" aria-labelledby="submit-tab-single">
            <div className="submit-modal-desc" id="submit-desc">
              Paste the mint&apos;s address, or the npub of its Nostr announcement. We check that it answers as a Cashu mint before adding it.
            </div>
            {/* Mirrors SUBMIT_RATE_LIMIT_MAX (20 per hour per IP) in backend/src/index.ts — manually synced like the Bulk limits below. */}
            {submitState !== 'success' && (
              <>
                <label htmlFor="submit-input" className="sr-only">Mint URL or npub</label>
                <input
                  id="submit-input"
                  className="submit-modal-input"
                  type="text"
                  inputMode="url"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  autoComplete="off"
                  placeholder="mint.example.com or npub1…"
                  value={submitInput}
                  onChange={e => handleSubmitInputChange(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !submitDisabled) handleSubmitMint() }}
                  aria-describedby="submit-helper submit-status"
                />
                <div className="submit-input-hint" id="submit-helper">https:// is added for you. Up to 20 mints an hour.</div>
                {/* One status region for everything the field produces: the reason for an unusable value, the key
                    lookup and the mint preview. */}
                <div id="submit-status" className="submit-status-reserve" role="status" aria-live="polite">
                  {submitReason !== null && !submitEmpty && <div className={`submit-reason${inputClass.kind === 'nsec' ? ' warn' : ''}`}>{submitReason}</div>}
                  {lookupLoading && <div className="submit-probe-loading">Looking up mint on Nostr…</div>}
                  {lookupResult?.outcome === 'empty' && <div className="submit-probe-error">No mint announcement found for this key on the relays we checked.</div>}
                  {lookupResult?.outcome === 'unreachable' && <div className="submit-probe-error">Couldn't reach the Nostr relays. Try again.</div>}
                  {lookupResult?.outcome === 'nonhttps' && <div className="submit-probe-error">The announcement points to a non-https address, which can't be listed.</div>}
                  {lookupResult?.outcome === 'found' && (
                    <div className="submit-found">
                      <span>Announced mint:</span>
                      <span className="submit-found-url" title={lookupResult.url}>{lookupResult.url}</span>
                    </div>
                  )}
                  {submitTracked && (
                    <div className="submit-probe-preview submit-tracked" data-testid="submit-tracked">
                      <MintFavicon url={submitUrl} name={trackedMint?.name} iconUrl={trackedMint?.iconUrl ?? null} size={36} radius={9} />
                      <div className="submit-tracked-body">
                        <div className="submit-probe-name">Already on MintRadar</div>
                        <div className="submit-probe-meta">
                          <span>{trackedMint !== undefined ? mintDisplayName(trackedMint) : getHostname(submitUrl)}</span>
                          <span>·</span>
                          <Link to={`/mint/${encodeURIComponent(submitUrl)}`} onClick={() => onClose()}>Open mint page</Link>
                        </div>
                      </div>
                    </div>
                  )}
                  {probeState === 'loading' && <div className="submit-probe-loading">Checking mint…</div>}
                  {probeState === 'success' && probeResult !== null && (
                    // A5 (owner-approved mockup 2026-11-28): initials (an untracked mint's icon is never fetched), the
                    // name, one line of facts and "Answers as a Cashu mint". A1: the version as the mint sends it,
                    // without the old "v" in front ("vcdk-mintd/0.18.3").
                    <div className="submit-probe-preview submit-probe-found" data-testid="submit-preview">
                      <MintFavicon url={submitUrl} name={probeResult.name} iconUrl={null} size={36} radius={9} />
                      <div className="submit-tracked-body">
                        <div className="submit-probe-name">{probeResult.name ?? 'Unknown mint'}</div>
                        <div className="submit-probe-meta">
                          {[
                            probeResult.version ? probeResult.version.replace('/', ' ') : null,
                            `${probeResult.nutCount} of ${TRACKED_NUT_KEYS.length} NUTs`,
                            probeResult.units.length > 0 ? probeResult.units.join(', ') : null,
                          ].filter(Boolean).join(' · ')}
                          {probeResult.latencyMs !== null && <> · <span style={{ color: latencyColor(probeResult.latencyMs) }}>{probeResult.latencyMs} ms</span></>}
                        </div>
                        <div className="submit-probe-ok"><span className="submit-probe-ok-dot" aria-hidden="true" />Answers as a Cashu mint</div>
                      </div>
                    </div>
                  )}
                  {probeState === 'error' && <div className="submit-probe-error">{(probe.url === submitUrl ? (probe.rateLimitMsg ?? probeErrorMessage(probe.errorKind)) : null) ?? 'Mint unreachable or invalid'}</div>}
                </div>
                {submitState === 'error' && <div className="submit-result error" role="alert">{submitMsg}</div>}
                <div className="submit-modal-actions">
                  <button className="submit-cancel-btn" onClick={() => onClose()}>Cancel</button>
                  <button className="submit-ok-btn" onClick={handleSubmitMint} aria-disabled={submitDisabled} aria-describedby={submitEmpty ? 'submit-desc submit-helper' : 'submit-status'}>
                    {submitState === 'loading' ? 'Adding…' : 'Add mint'}
                  </button>
                </div>
              </>
            )}
            {submitState === 'success' && (
              <>
                <div className="submit-result success" role="status">{submitMsg}</div>
                {submitAliasOf.length > 0 && (
                  <div className="submit-alias-hint">
                    Same mint pubkey as:{' '}
                    {submitAliasOf.map((a, i) => (
                      <span key={a.url}>
                        {i > 0 && ', '}
                        <Link to={`/mint/${encodeURIComponent(a.url)}`} onClick={() => onClose()}>
                          {a.name ?? getHostname(a.url)}
                        </Link>
                      </span>
                    ))}
                    . Not merged — tracked as its own URL.
                  </div>
                )}
                <div className="submit-modal-actions">
                  <Link className="submit-open-link" to={`/mint/${encodeURIComponent(submittedUrl)}`} onClick={() => onClose()}>Open mint page</Link>
                  {/* The Submit button is gone: focus goes to Close, the next sensible stop after the result. */}
                  <button className="submit-ok-btn" autoFocus onClick={() => onClose()}>Close</button>
                </div>
              </>
            )}
          </div>
        )}

        {submitTab === 'bulk' && (
          <div role="tabpanel" id="submit-panel-bulk" aria-labelledby="submit-tab-bulk">
            <div className="submit-modal-desc" id="bulk-desc">
              Paste one mint URL per line.
            </div>
            {/* Static limits note — mirrors the backend's MAX_DISCOVER_BATCH
                (100) and DISCOVER_BULK_RATE_LIMIT_MAX (10) constants in
                backend/src/index.ts (no shared workspace between the two
                packages, so this is a manually-synced number like
                testMints.ts/auditScore.ts — update both if either changes). */}
            <div className="submit-input-hint" id="bulk-limits">https:// is added for you. Up to 100 mints at once, 10 times an hour.</div>
            {!bulkRunning && !bulkDone && (
              <>
                <label htmlFor="bulk-input" className="sr-only">Mint URLs, one per line</label>
                <textarea
                  id="bulk-input"
                  className="bulk-textarea"
                  placeholder={'mint1.example.com\nmint2.example.com'}
                  value={bulkInput}
                  onChange={e => setBulkInput(e.target.value)}
                  rows={6}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  autoComplete="off"
                  aria-describedby="bulk-limits bulk-status"
                />
                {/* Live summary, refreshed 400 ms after typing stops. */}
                <div id="bulk-status" className="submit-status-reserve" role="status" aria-live="polite">
                  {bulkSettled.trim() !== '' && (
                    <div className="bulk-summary">
                      {bulkValidCount} valid
                      {bulkParsed.invalid.length > 0 && ` · ${bulkParsed.invalid.length} invalid`}
                      {bulkParsed.duplicates.length > 0 && ` · ${bulkParsed.duplicates.length} ${bulkParsed.duplicates.length === 1 ? 'duplicate' : 'duplicates'}`}
                      {bulkAlreadyTracked !== null && bulkAlreadyTracked > 0 && ` · ${bulkAlreadyTracked} already tracked`}
                    </div>
                  )}
                  {(bulkParsed.invalid.length > 0 || bulkParsed.duplicates.length > 0) && (
                    <ul className="bulk-issues">
                      {bulkParsed.invalid.slice(0, 5).map(i => (
                        <li key={`i${i.line}`}>Line {i.line}: {i.reason}{i.text !== null && <> <span className="bulk-issue-text">{i.text}</span></>}</li>
                      ))}
                      {bulkParsed.invalid.length > 5 && <li>+{bulkParsed.invalid.length - 5} more invalid</li>}
                      {bulkParsed.duplicates.slice(0, 5).map(d => (
                        <li key={`d${d.line}`}>Line {d.line}: duplicate of line {d.of}, sent once.</li>
                      ))}
                      {bulkParsed.duplicates.length > 5 && <li>+{bulkParsed.duplicates.length - 5} more duplicates</li>}
                    </ul>
                  )}
                  {bulkReason !== null && !bulkEmpty && <div className={`submit-reason${bulkOverBy > 0 ? ' warn' : ''}`}>{bulkReason}</div>}
                </div>
                {bulkError && <div className="submit-result error" role="alert">{bulkError}</div>}
                <div className="submit-modal-actions">
                  <button className="submit-cancel-btn" onClick={() => onClose()}>Cancel</button>
                  <button
                    className="submit-ok-btn"
                    onClick={() => { if (!bulkDisabled) void handleBulkSubmit() }}
                    aria-disabled={bulkDisabled}
                    aria-describedby={bulkEmpty ? 'bulk-desc bulk-limits' : 'bulk-status'}
                  >{bulkValidCount === 0 ? 'Add mints' : `Add ${bulkValidCount} ${bulkValidCount === 1 ? 'mint' : 'mints'}`}</button>
                </div>
              </>
            )}
            {/* One banner for a 429 instead of repeating "Too many requests"
                on every row below — the rows themselves fall back to
                "pending" (see handleBulkSubmit), since nothing in the
                batch was actually processed. */}
            {bulkRateLimitMsg && (
              <div className="submit-result error" role="alert">{bulkRateLimitMsg}</div>
            )}
            {(bulkRunning || bulkProgress.length > 0) && (
              <div className="bulk-progress">
                {bulkProgress.map((p, i) => (
                  <div key={i} className={`bulk-row status-${p.status}${(p.status === 'added' && (p.aliasOf?.length ?? 0) > 0) || p.status === 'failed' ? ' bulk-row-alias' : ''}`}>
                    <span className="bulk-url" title={p.url}>{p.url}</span>
                    <span className="bulk-status">
                      {p.status === 'pending' && '…'}
                      {p.status === 'probing' && '⟳ probing'}
                      {p.status === 'added' && '✓ Added'}
                      {p.status === 'duplicate' && '• Already tracked'}
                      {p.status === 'failed' && '✗ Failed'}
                    </span>
                    {p.status === 'failed' && <span className="bulk-row-subtitle bulk-row-fail">{p.error ?? 'Error'}</span>}
                    {p.status === 'added' && (p.aliasOf?.length ?? 0) > 0 && (
                      <span className="bulk-row-subtitle">
                        Same pubkey as {p.aliasOf!.map(a => a.name ?? getHostname(a.url)).join(', ')} — not merged
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
            {bulkDone && (
              <div style={{ marginTop: 10 }}>
                {!bulkRateLimitMsg && (
                  <div className={`submit-result ${bulkTone}`} role="status">
                    {bulkAdded} added, {bulkDuplicate} already tracked, {bulkFailed} failed
                  </div>
                )}
                {!bulkRateLimitMsg && bulkSkipped > 0 && (
                  <div className="submit-reason">{bulkSkipped} {bulkSkipped === 1 ? 'line was' : 'lines were'} not sent (invalid or duplicate).</div>
                )}
                <div className="submit-modal-actions">
                  {/* After the results appear, focus moves to Close: the form (and the Submit button) is gone and Close is the one action left. */}
                  <button className="submit-ok-btn" autoFocus onClick={() => onClose()}>Close</button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

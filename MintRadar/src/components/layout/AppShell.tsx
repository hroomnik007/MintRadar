import { useState, useEffect, useRef, useCallback, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { prefetchStats, scheduleStatsWarmup } from '@/core/mint/prefetch'
import { keepsScroll } from '@/utils/statsReturn'
import { QRCodeSVG } from 'qrcode.react'
import { KeyRound, TriangleAlert, Menu, X, ChevronDown, ChevronRight, Search } from 'lucide-react'
import { MintSearchPalette } from '@/components/MintSearchPalette'
import { useAuthStore } from '@/stores/auth.store'
import { useWatchlistStore } from '@/stores/watchlist.store'
import { useWatchlistSync } from '@/hooks/useWatchlistSync'
import { useModalFocus } from '@/hooks/useModalFocus'
import { loadNostrClient } from '@/core/nostr/lazy'
import { isMobileDevice, isAndroidDevice } from '@/utils/isMobileDevice'
import type { PairingStage } from '@/core/nostr/client'
import { NavLogo } from './NavLogo'
import { PairingStatus } from './PairingStatus'
import { AccountMenu } from './AccountMenu'
import './AppShell.css'
import { useSheetSwipe } from '@/hooks/useSheetSwipe'

const IcClose = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
    <line x1="2" y1="2" x2="10" y2="10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
    <line x1="10" y1="2" x2="2" y2="10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
  </svg>
)
const IcShield = () => (
  <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
    <path d="M7 1.5L2 3.5v3.5C2 9.8 4.2 12.3 7 13c2.8-.7 5-3.2 5-6V3.5L7 1.5z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round"/>
    <polyline points="4.5,7 6.2,8.7 9.5,5.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
)
// Method badges — Tabler icon paths (MIT), stroke-only like the lucide-react icons used elsewhere.
const svgProps = {
  viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
  strokeWidth: 1.75, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const,
  'aria-hidden': true,
}
const IcPuzzle = () => (
  <svg {...svgProps}>
    <path d="M4 7h3a1 1 0 0 0 1 -1v-1a2 2 0 0 1 4 0v1a1 1 0 0 0 1 1h3a1 1 0 0 1 1 1v3a1 1 0 0 0 1 1h1a2 2 0 0 1 0 4h-1a1 1 0 0 0 -1 1v3a1 1 0 0 1 -1 1h-3a1 1 0 0 1 -1 -1v-1a2 2 0 0 0 -4 0v1a1 1 0 0 1 -1 1h-3a1 1 0 0 1 -1 -1v-3a1 1 0 0 1 1 -1h1a2 2 0 0 0 0 -4h-1a1 1 0 0 1 -1 -1v-3a1 1 0 0 1 1 -1" />
  </svg>
)
const IcKey = () => (
  <svg {...svgProps}>
    <path d="M16.555 3.843l3.602 3.602a2.877 2.877 0 0 1 0 4.069l-2.643 2.643a2.877 2.877 0 0 1 -4.069 0l-.301 -.301l-6.558 6.558a2 2 0 0 1 -1.239 .578l-.175 .008h-1.977a1 1 0 0 1 -.993 -.883l-.007 -.117v-1.977a2 2 0 0 1 .467 -1.284l.119 -.13l.414 -.414h2v-2h2v-2l2.144 -2.144l-.301 -.301a2.877 2.877 0 0 1 0 -4.069l2.643 -2.643a2.877 2.877 0 0 1 4.069 0z" />
    <path d="M15 9h.01" />
  </svg>
)
const IcQrcode = () => (
  <svg {...svgProps}>
    <path d="M4 4m0 1a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z" />
    <path d="M7 17l0 .01" />
    <path d="M4 15m0 1a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z" />
    <path d="M17 7l0 .01" />
    <path d="M14 4m0 1a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z" />
    <path d="M14 14l0 .01" /><path d="M14 17l3 0" /><path d="M17 17l0 .01" />
    <path d="M14 20l6 0" /><path d="M20 14l0 6" />
  </svg>
)
const IcCopy = () => (
  <svg {...svgProps}>
    <path d="M8 8m0 2a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2z" />
    <path d="M16 8v-2a2 2 0 0 0 -2 -2h-8a2 2 0 0 0 -2 2v8a2 2 0 0 0 2 2h2" />
  </svg>
)
const IcBack = () => (
  <svg {...svgProps} width="14" height="14">
    <path d="M5 12l14 0" /><path d="M5 12l6 6" /><path d="M5 12l6 -6" />
  </svg>
)

// nostrconnect:// URIs are long; show a head…tail preview in the copy field.
function shortenPairingUri(uri: string): string {
  if (uri.length <= 44) return uri
  return `${uri.slice(0, 26)}…${uri.slice(-12)}`
}

// Method-specific heading + subheading shown once a method is picked and the
// three-way list collapses to the focused view.
const FOCUS_COPY = {
  nip07: {
    title: 'Nostr extension',
    subtitle: 'Sign in with Alby, nos2x or any NIP-07 signer — your key never leaves the extension.',
  },
  nsec: {
    title: 'Nostr key (nsec)',
    subtitle: 'Your key is held in this browser\'s memory for this session, cleared on logout.',
  },
  'remote-signer': {
    title: 'Connect a remote signer',
    subtitle: 'Your key stays in your signer. This site can never see it.',
  },
} as const


type LoginMethodChoice = { id: 'nip07' | 'remote-signer'; title: string; desc: string; icon: ReactNode }
const NIP07_CHOICE: LoginMethodChoice = { id: 'nip07', title: 'Nostr extension', desc: 'Sign in with Alby, nos2x or any NIP-07 signer', icon: <IcPuzzle /> }
const REMOTE_SIGNER_CHOICE: LoginMethodChoice = { id: 'remote-signer', title: 'Remote signer', desc: 'Sign in with Amber, Primal or any NIP-46 signer — your key stays on your phone', icon: <IcQrcode /> }

/**
 * The first two login methods, in picker order. A phone or tablet browser gets Remote signer first: NIP-07 extensions do
 * not run in most mobile browsers (Chrome, Safari), a signer app does. A desktop keeps Nostr extension first. "Nostr key
 * (nsec)" is always the third row, after these two.
 */
function loginMethodOrder(mobile: boolean): readonly LoginMethodChoice[] {
  return mobile ? [REMOTE_SIGNER_CHOICE, NIP07_CHOICE] : [NIP07_CHOICE, REMOTE_SIGNER_CHOICE]
}

/** "New to Nostr?": apps where a person can create a Nostr account; MintRadar never generates a key itself. */
const NEW_TO_NOSTR_APPS: readonly { name: string; href: string; desc: string }[] = [
  { name: 'Primal', href: 'https://primal.net', desc: 'creates an account on iOS, Android or the web and can sign in here as a remote signer' },
  { name: 'Amber', href: 'https://github.com/greenart7c3/Amber', desc: 'an Android app that keeps your key and signs for other apps' },
  { name: 'Alby', href: 'https://getalby.com', desc: 'a browser extension for desktop that keeps your key' },
]

export function AppShell() {
  const queryClient = useQueryClient()
  const warmStats = useCallback(() => prefetchStats(queryClient), [queryClient])
  const { pathname, state: locationState } = useLocation()
  // Idle warm-up so even a first click without a prior hover (keyboard, fast tap) finds the Stats chunk + data already
  // loaded. It starts after the mint list has rendered, not at app start (scheduleStatsWarmup), except on /stats itself
  // where there is nothing to wait for, and runs once.
  const statsWarmed = useRef(false)
  useEffect(() => {
    if (statsWarmed.current) return
    return scheduleStatsWarmup(queryClient, () => { statsWarmed.current = true; warmStats() }, pathname !== '/stats')
  }, [pathname, queryClient, warmStats])
  // A new page starts at the top, except the way back to Stats from a mint opened there (D1, utils/statsReturn.ts):
  // Stats restores its own position.
  const keepScroll = keepsScroll(locationState)
  useEffect(() => { if (!keepScroll) window.scrollTo(0, 0) }, [pathname, keepScroll])
  // Phones (<=640px, CSS): the page links sit behind a menu button (2026-11-18 redesign, phase 2). It closes on a new page,
  // on Escape (focus back to the button) and on a click outside the navbar.
  // Open = opened on THIS page: a new pathname closes it without an effect.
  const [menuOpenOn, setMenuOpenOn] = useState<string | null>(null)
  const menuOpen = menuOpenOn === pathname
  const setMenuOpen = useCallback((open: boolean) => setMenuOpenOn(open ? pathname : null), [pathname])
  const menuBtnRef = useRef<HTMLButtonElement>(null)
  const navRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMenuOpen(false); menuBtnRef.current?.focus() } }
    const onDown = (e: PointerEvent) => { if (navRef.current && !navRef.current.contains(e.target as Node)) setMenuOpen(false) }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pointerdown', onDown) }
  }, [menuOpen, setMenuOpen])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement).tagName
      const editable = tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement).isContentEditable
      if (e.key === '/') {
        if (editable) return
        e.preventDefault()
        // The Mints list has its own field; everywhere else "/" opens the search palette (G1).
        const own = document.querySelector<HTMLInputElement>('[data-search-input]')
        if (own) own.focus()
        else setSearchOpen(true)
      }
      if (e.key === 'Escape') {
        window.dispatchEvent(new CustomEvent('mintradar:escape'))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useWatchlistSync()
  const [searchOpen, setSearchOpen] = useState(false)
  const profile = useAuthStore(state => state.profile)
  const authMethod = useAuthStore(state => state.method)
  // Follow recommendations (kind:3 + kind:38000 over up to 500 authors — the
  // heaviest Nostr query in the app) are no longer prefetched on login here.
  // They load lazily from the Watchlist page's own useFollowRecommendations()
  // so they don't contend for relay sockets with the login profile bootstrap.
  const login = useAuthStore(state => state.login)
  const loginNsec = useAuthStore(state => state.loginNsec)
  const loginBunker = useAuthStore(state => state.loginBunker)
  const logout = useAuthStore(state => state.logout)
  const isLoading = useAuthStore(state => state.isLoading)
  const authError = useAuthStore(state => state.error)
  const sessionNotice = useAuthStore(state => state.sessionNotice)
  const dismissSessionNotice = useAuthStore(state => state.dismissSessionNotice)
  const watchlistCount = useWatchlistStore(state => state.mints.length)
  const watchlistNotices = useWatchlistStore(state => state.notices)
  const dismissWatchlistNotice = useWatchlistStore(state => state.dismissNotice)

  const [showLoginModal, setShowLoginModal] = useState(false)
  // Phone or tablet browser (user agent; does not change during a visit): the Remote signer view leads with
  // "Open in signer app" there, and a missing extension offers the signer app.
  const mobileDevice = isMobileDevice()
  const [loginMethod, setLoginMethod] = useState<'nip07' | 'nsec' | 'remote-signer'>('nip07')
  // false → the three-method picker is shown; true → collapsed to the focused
  // view for `loginMethod`, with a "Back" link to return to the picker.
  const [methodPicked, setMethodPicked] = useState(false)
  // "New to Nostr?" under the three methods: a short text with apps where an account can be made (no key is generated here).
  const [showNewToNostr, setShowNewToNostr] = useState(false)
  const [nsecInput, setNsecInput] = useState('')
  const [nsecError, setNsecError] = useState('')
  const [bunkerInput, setBunkerInput] = useState('')
  const [bunkerError, setBunkerError] = useState('')
  const [qrUri, setQrUri] = useState('')
  const [pairingStage, setPairingStage] = useState<PairingStage>('awaiting-signer')
  // Deadline + relay state of the live pairing, for the status line with the countdown (F2).
  const [pairingInfo, setPairingInfo] = useState<{ deadline: number; relayConnected: () => boolean } | null>(null)
  // Phone: the QR (which a phone cannot scan on its own screen) folds under "Show QR for another device" (M7).
  const [showMobileQr, setShowMobileQr] = useState(false)
  const [copiedUri, setCopiedUri] = useState(false)
  const qrCancelRef = useRef<(() => void) | null>(null)
  // The pairing whose client-module load is still pending (startPairing); a newer start, a teardown or an unmount
  // replaces/clears it so a late load never opens sockets for an abandoned attempt.
  const pairingAttemptRef = useRef<object | null>(null)

  const [nip07Available, setNip07Available] = useState(false)
  useEffect(() => {
    const check = () => setNip07Available(typeof window !== 'undefined' && !!window.nostr)
    check()
    const timer = setTimeout(check, 500)
    return () => clearTimeout(timer)
  }, [])

  // Close the modal and reset all its local state — single close path used by
  // overlay click, X button, Cancel, Escape, and successful login.
  const dialogRef = useModalFocus()
  const closeLoginModal = useCallback(() => {
    setShowLoginModal(false)
    setNsecInput('')
    setNsecError('')
    setLoginMethod('nip07')
    setMethodPicked(false)
    setShowNewToNostr(false)
    setBunkerInput('')
    setBunkerError('')
    setQrUri('')
    setCopiedUri(false)
    qrCancelRef.current?.()
    qrCancelRef.current = null
    pairingAttemptRef.current = null
  }, [])
  const sheetSwipe = useSheetSwipe(closeLoginModal) // S7 (UI/UX review 2026-12-16): a bottom sheet on phones, pulled down to close

  // The Nostr client (nostr-tools, ~147 kB) is not in the initial bundle (src/core/nostr/lazy.ts): start loading it
  // as soon as the login modal opens, so a method picked a moment later does not wait for the download.
  useEffect(() => {
    if (showLoginModal) void loadNostrClient().catch(() => {})
  }, [showLoginModal])

  // Close modal on Escape key
  useEffect(() => {
    if (!showLoginModal) return
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') closeLoginModal() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [showLoginModal, closeLoginModal])

  // Allow any page to open the login modal via custom event
  useEffect(() => {
    const handler = () => setShowLoginModal(true)
    window.addEventListener('mintradar:open-login', handler)
    return () => window.removeEventListener('mintradar:open-login', handler)
  }, [])

  function handleLogout() {
    logout()
    useWatchlistStore.getState().resetInMemory()
  }

  // Start a fresh nostrconnect pairing: opens the websockets, shows the QR, and
  // begins the 120s timeout. Any prior attempt is aborted first. Stale promise
  // callbacks bail out by comparing qrCancelRef against their own `cancel`. The Nostr client module loads first
  // (lazy.ts; normally already loaded since the modal opened); pairingAttemptRef guards that wait.
  const startPairing = useCallback(() => {
    qrCancelRef.current?.()
    qrCancelRef.current = null
    const attempt = {}
    pairingAttemptRef.current = attempt
    void loadNostrClient().then(({ initBunkerQR }) => {
      if (pairingAttemptRef.current !== attempt) return
      pairingAttemptRef.current = null
      let cancel: () => void = () => {}
      const { uri, loginPromise, cancel: cancelPairing, deadline, relayConnected } = initBunkerQR(stage => {
        if (qrCancelRef.current === cancel) setPairingStage(stage)
      })
      cancel = cancelPairing
      qrCancelRef.current = cancel
      setQrUri(uri)
      setPairingInfo({ deadline, relayConnected })
      setPairingStage('awaiting-signer')
      setCopiedUri(false)
      setBunkerError('')
      void loginPromise
        .then(p => {
          if (qrCancelRef.current !== cancel) return
          qrCancelRef.current = null
          useAuthStore.setState({ profile: p, method: 'remote-signer', isLoading: false, error: null })
          closeLoginModal()
        })
        .catch((err: unknown) => {
          if (qrCancelRef.current !== cancel || !(err instanceof Error)) return
          if (err.name === 'AbortError') return
          qrCancelRef.current = null
          // A dead pairing link must not stay copyable/scannable: its relays are gone.
          if (err.name === 'PairingConnectionLost') setQrUri('') // client.ts PAIRING_CONNECTION_LOST (string: keeps the client chunk lazy)
          setBunkerError(err.message || 'Pairing failed')
        })
    }, () => {
      if (pairingAttemptRef.current !== attempt) return
      pairingAttemptRef.current = null
      setBunkerError('Could not load the sign-in module. Check your connection and try again.')
    })
  }, [closeLoginModal])

  // Abort a live pairing if the component ever unmounts.
  useEffect(() => () => { qrCancelRef.current?.(); pairingAttemptRef.current = null }, [])

  // Tear down a live Remote-signer pairing (websockets + QR state). Shared by the
  // "Back" link and any other path that leaves the focused Remote-signer view.
  const teardownPairing = useCallback(() => {
    qrCancelRef.current?.()
    qrCancelRef.current = null
    pairingAttemptRef.current = null
    setQrUri('')
    setPairingInfo(null)
    setShowMobileQr(false)
    setCopiedUri(false)
    setBunkerError('')
  }, [])

  // NIP-07 needs no further input from the user — window.nostr is either there or
  // it isn't — so picking it fires the connect straight away. On success the
  // modal closes; on failure the focused view stays up with the error + an
  // install link to recover from.
  const connectNip07 = useCallback(async () => {
    await login()
    if (useAuthStore.getState().profile !== null) closeLoginModal()
  }, [login, closeLoginModal])

  // Switching between the method list and a method's view removes the control that had focus; hand it to the
  // dialog itself (the next Tab lands on its first control) instead of leaving it on <body>.
  useEffect(() => {
    if (!showLoginModal) return
    if (document.activeElement === document.body || document.activeElement === null) {
      document.querySelector<HTMLElement>('[aria-labelledby="nostr-modal-title"]')?.focus({ preventScroll: true })
    }
  }, [showLoginModal, methodPicked, loginMethod])

  // Pick a method from the list: collapse to its focused view. Remote signer
  // auto-starts QR pairing; Nostr extension auto-fires the connect (see above).
  // Nostr key is the only one that then waits for a Connect click.
  function selectMethod(id: 'nip07' | 'nsec' | 'remote-signer') {
    setLoginMethod(id)
    setMethodPicked(true)
    if (id === 'remote-signer') startPairing()
    else if (id === 'nip07' && nip07Available) void connectNip07()
  }

  // "Back" from a focused view to the three-method picker.
  function backToPicker() {
    if (loginMethod === 'remote-signer') teardownPairing()
    setNsecError('')
    setBunkerError('')
    setMethodPicked(false)
  }

  async function handleModalConnect() {
    if (loginMethod === 'nip07') {
      await login()
    } else if (loginMethod === 'nsec') {
      const trimmed = nsecInput.trim()
      if (!trimmed) { setNsecError('Please enter your nsec key'); return }
      setNsecInput('')
      await loginNsec(trimmed)
      if (useAuthStore.getState().error) {
        setNsecError(useAuthStore.getState().error ?? 'Login failed')
        return
      }
    } else if (loginMethod === 'remote-signer') {
      const trimmed = bunkerInput.trim()
      if (!trimmed) { setBunkerError('Please enter a bunker:// URI or NIP-05 identifier'); return }
      setBunkerError('')
      await loginBunker(trimmed)
      if (useAuthStore.getState().error) {
        setBunkerError(useAuthStore.getState().error ?? 'Connection failed')
        return
      }
    }
    if (useAuthStore.getState().profile !== null) closeLoginModal()
  }

  return (
    <div className="app-shell">
      {/* Skip link: the first Tab stop, visually hidden until focused. It moves focus with JS instead of
          following the hash, so the router and the pages that read location.hash (/for-wallets) are not touched. */}
      <a
        className="skip-link"
        href="#main-content"
        onClick={e => {
          const main = document.getElementById('main-content')
          if (!main) return
          e.preventDefault()
          main.focus({ preventScroll: true })
          main.scrollIntoView({ block: 'start' })
        }}
      >
        Skip to content
      </a>
      <nav className="navbar" aria-label="Main" ref={navRef}>
       <div className={`navbar-inner${profile !== null ? ' is-authed' : ''}${menuOpen ? ' menu-open' : ''}`}>
        <NavLink to="/" className="navbar-brand nav-logo" title="MintRadar">
          <NavLogo />
          <span className="navbar-wordmark">Mint<span style={{color:'var(--accent)'}}>Radar</span></span>
        </NavLink>

        <div className="navbar-spacer" style={{flex:1}}/>

        {/* Page links: plain links with a copper underline on the current page; on phones a menu below the bar. */}
        <div className="navbar-tabs" id="navbar-links">
          <NavLink to="/" end className={({isActive}) => `nav-tab${isActive ? ' active' : ''}`}>
            Mints
          </NavLink>
          <NavLink to="/watchlist" className={({isActive}) => `nav-tab${isActive ? ' active' : ''}`}>
            Watchlist
            {profile !== null && watchlistCount > 0 && <span className="nav-tab-badge">{watchlistCount}</span>}
          </NavLink>
          <NavLink to="/stats" className={({isActive}) => `nav-tab${isActive ? ' active' : ''}`}
            onMouseEnter={warmStats} onFocus={warmStats} onTouchStart={warmStats}>
            Stats
          </NavLink>
          <NavLink to="/tools" className={({isActive}) => `nav-tab${isActive ? ' active' : ''}`}>
            Tools
          </NavLink>
          <NavLink to="/wallets" className={({isActive}) => `nav-tab${isActive ? ' active' : ''}`}>
            Wallets
          </NavLink>
          <NavLink to="/learn" className={({isActive}) => `nav-tab${isActive ? ' active' : ''}`}>
            Learn
          </NavLink>
          {/* Phones: the magnifier of the bar is hidden, the search is the last row of the menu. */}
          <button type="button" className="navbar-search-row" onClick={() => { setMenuOpen(false); setSearchOpen(true) }}>
            <Search size={16} aria-hidden="true" /> Search mints
          </button>
        </div>

        <button
          type="button"
          ref={menuBtnRef}
          className="navbar-menu-btn"
          aria-expanded={menuOpen}
          aria-controls="navbar-links"
          aria-label={menuOpen ? 'Close menu' : 'Menu'}
          onClick={() => setMenuOpen(!menuOpen)}
        >
          {menuOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
        </button>

        <div className="navbar-auth">
          <button type="button" className="navbar-search-btn" aria-label="Search mints" onClick={() => setSearchOpen(true)}>
            <Search size={16} aria-hidden="true" />
          </button>
          {profile === null ? (
            // No aria-label (A1, review 2026-11-27): "Login via Nostr" did not contain the visible "Log in", so voice control
            // could not find it; the name is the text. A key icon, not the lightning bolt, which means payments here (G-C).
            <button type="button" className="navbar-login-btn" onClick={() => setShowLoginModal(true)}>
              <KeyRound size={14} strokeWidth={2.2} aria-hidden="true" /> Log in
            </button>
          ) : (
            <AccountMenu profile={profile} method={authMethod} onLogout={handleLogout} />
          )}
        </div>
       </div>
      </nav>
      {searchOpen && <MintSearchPalette onClose={() => setSearchOpen(false)} />}

      {/* Nostr login modal */}
      {showLoginModal && (
        <div className="nostr-modal-overlay" onClick={closeLoginModal}>
          <div className="nostr-modal" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="nostr-modal-title" ref={dialogRef} {...sheetSwipe}>
            {!methodPicked ? (
              <>
                <div className="nostr-modal-header">
                  <div className="nostr-modal-icon"><KeyRound size={18} strokeWidth={1.75} aria-hidden="true" /></div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="nostr-modal-title" id="nostr-modal-title">Log in with Nostr</div>
                    <div className="nostr-modal-subtitle">MintRadar uses your Nostr identity to save watchlists and post reviews. No email, no password.</div>
                  </div>
                  <button type="button" className="nostr-modal-close" onClick={closeLoginModal} aria-label="Close">
                    <IcClose />
                  </button>
                </div>

                <div className="nostr-modal-methods">
                  {loginMethodOrder(isMobileDevice()).map(m => (
                    <div
                      key={m.id}
                      className="nostr-method-card"
                      role="button"
                      tabIndex={0}
                      onClick={() => selectMethod(m.id)}
                      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectMethod(m.id) } }}
                    >
                      <div className="nostr-method-icon">{m.icon}</div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="nostr-method-title">{m.title}</div>
                        <div className="nostr-method-desc">{m.desc}</div>
                      </div>
                      <div className="nostr-method-chevron" aria-hidden="true"><ChevronRight size={16} /></div>
                    </div>
                  ))}

                  <div
                    className="nostr-method-card nostr-method-card--muted"
                    role="button"
                    tabIndex={0}
                    onClick={() => selectMethod('nsec')}
                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectMethod('nsec') } }}
                  >
                    <div className="nostr-method-icon"><IcKey /></div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="nostr-method-title">Nostr key (nsec)</div>
                      <div className="nostr-method-desc">Paste a private key — held in memory for this session only</div>
                    </div>
                    <div className="nostr-method-chevron" aria-hidden="true"><ChevronRight size={16} /></div>
                  </div>
                </div>

                <div className="nostr-new-to-nostr">
                  <button
                    type="button"
                    className="nostr-new-to-nostr-toggle disclosure-row"
                    aria-expanded={showNewToNostr}
                    aria-controls="nostr-new-to-nostr-panel"
                    onClick={() => setShowNewToNostr(v => !v)}
                  >
                    <span>New to Nostr? Get started</span>
                    <ChevronDown size={16} aria-hidden="true" className="disclosure-chev" />
                  </button>
                  {showNewToNostr && (
                    <div className="nostr-new-to-nostr-panel" id="nostr-new-to-nostr-panel" data-testid="new-to-nostr">
                      <p>A Nostr account is a key that you hold, not a login stored by MintRadar. Create one in one of these apps:</p>
                      <ul>
                        {NEW_TO_NOSTR_APPS.map(a => (
                          <li key={a.name}>
                            <a href={a.href} target="_blank" rel="noopener noreferrer">{a.name}</a> — {a.desc}
                          </li>
                        ))}
                      </ul>
                      <p>Then come back here and sign in with Remote signer or Nostr extension.</p>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="nostr-focus-top">
                  <button type="button" className="nostr-back-btn" onClick={backToPicker}>
                    <IcBack /> Back
                  </button>
                  <button type="button" className="nostr-modal-close" onClick={closeLoginModal} aria-label="Close">
                    <IcClose />
                  </button>
                </div>
                <div className="nostr-modal-header nostr-modal-header--focus">
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="nostr-modal-title" id="nostr-modal-title">{FOCUS_COPY[loginMethod].title}</div>
                    <div className="nostr-modal-subtitle">{FOCUS_COPY[loginMethod].subtitle}</div>
                  </div>
                </div>

                {loginMethod === 'nsec' && (
                  <div className="nostr-nsec-wrap">
                    <div className="nostr-advanced-warn">
                      <TriangleAlert size={13} strokeWidth={2} aria-hidden="true" />
                      <span>Pasting a private key into a browser is risky. Prefer a NIP-07 extension or a remote signer, and only use this on a device you control.</span>
                    </div>
                    {/* A visible label (the placeholder disappears once a key is pasted). No autofill, spell check or capitalisation:
                        a password manager must not offer to save the key as the site's password (2026-12-13 review, L1/U4). */}
                    <label className="nostr-nsec-label" htmlFor="nostr-nsec-input">Private key (nsec or hex)</label>
                    <input
                      id="nostr-nsec-input"
                      className="nostr-nsec-input"
                      type="password"
                      autoComplete="off"
                      autoCapitalize="off"
                      autoCorrect="off"
                      spellCheck={false}
                      placeholder="nsec1... or 64-char hex private key"
                      value={nsecInput}
                      onChange={e => { setNsecInput(e.target.value); setNsecError('') }}
                      // Enter in the field is the Connect button (the same disabled rule), like any single-field form.
                      onKeyDown={e => { if (e.key === 'Enter' && !isLoading && nsecInput.trim()) { e.preventDefault(); void handleModalConnect() } }}
                      autoFocus
                    />
                    {nsecError && <div className="nostr-nsec-error" role="alert">{nsecError}</div>}
                  </div>
                )}

                {loginMethod === 'nip07' && !nip07Available && !isMobileDevice() && (
                  <div className="nostr-warn">
                    No Nostr extension detected.{' '}
                    <a href="https://getalby.com" target="_blank" rel="noopener noreferrer">Install Alby</a> or nos2x to continue.
                  </div>
                )}
                {loginMethod === 'nip07' && !nip07Available && isMobileDevice() && (
                  // F1: extensions do not run in most phone browsers; offer the signer app path instead of an install link.
                  <div className="nostr-warn nostr-warn-mobile">
                    No Nostr extension detected. Extensions don&apos;t run in most phone browsers.
                    <button type="button" className="nostr-connect-btn nostr-use-signer" onClick={() => selectMethod('remote-signer')}>
                      {isAndroidDevice() ? 'Use Amber instead' : 'Use a signer app instead'}
                    </button>
                  </div>
                )}

                {loginMethod === 'nip07' && nip07Available && !authError && (
                  <div className="nostr-warn">Connecting to your Nostr extension…</div>
                )}

                {loginMethod === 'remote-signer' && (
                  <div className={`nostr-remote-wrap${mobileDevice ? ' nostr-remote-wrap-mobile' : ''}`}>
                    {qrUri && mobileDevice && (
                      // M7: a phone cannot scan its own screen, so the main action comes first: hand the pairing link to
                      // the signer app directly. Plain link, same tab; the pairing keeps running while the browser is in
                      // the background.
                      <a className="nostr-connect-btn nostr-open-signer" href={qrUri}>Open in signer app</a>
                    )}
                    {qrUri && (!mobileDevice || showMobileQr) && (
                      <div className="nostr-qr-wrap">
                        {/* #132019 === var(--surface); qrcode.react renders bgColor as an
                            SVG fill attribute, where CSS custom properties don't resolve */}
                        <QRCodeSVG value={qrUri} size={192} bgColor="#132019" fgColor="#f2f7f4" role="img" aria-label="QR code to scan with your signer app" />
                      </div>
                    )}
                    <div className="nostr-qr-caption">
                      <span>{mobileDevice ? 'Or copy the link and paste it in your signer app.' : 'Scan this with your signer app, or copy the link and paste it there.'}</span>
                      <button type="button" className="nostr-qr-refresh" onClick={startPairing}>
                        {mobileDevice ? 'New link' : 'New QR'}
                      </button>
                    </div>
                    {qrUri && (
                      <button
                        type="button"
                        className="nostr-qr-copy"
                        title="Copy pairing link"
                        onClick={() => {
                          void navigator.clipboard.writeText(qrUri)
                          setCopiedUri(true)
                          setTimeout(() => setCopiedUri(false), 2000)
                        }}
                      >
                        {copiedUri
                          ? <span className="nostr-qr-copy-uri">Copied</span>
                          : <><span className="nostr-qr-copy-uri">{shortenPairingUri(qrUri)}</span><IcCopy /></>}
                      </button>
                    )}
                    {qrUri && mobileDevice && (
                      <button
                        type="button"
                        className="nostr-qr-toggle"
                        aria-expanded={showMobileQr}
                        onClick={() => setShowMobileQr(v => !v)}
                      >
                        {showMobileQr ? 'Hide QR' : 'Show QR for another device'}
                      </button>
                    )}
                    <p className="nostr-remote-hint">
                      Works with any NIP-46 signer: nsec.app, Amber, your own bunker.
                    </p>
                    <div className="nostr-remote-divider"><span>Or paste the connection link your signer gave you</span></div>
                    <div className="nostr-remote-paste-row">
                      <input
                        className="nostr-nsec-input"
                        type="text"
                        aria-label="Connection link (bunker://)"
                        autoComplete="off"
                        autoCapitalize="off"
                        autoCorrect="off"
                        spellCheck={false}
                        placeholder="bunker://..."
                        value={bunkerInput}
                        onChange={e => { setBunkerInput(e.target.value); setBunkerError('') }}
                        onKeyDown={e => { if (e.key === 'Enter' && !isLoading && bunkerInput.trim()) { e.preventDefault(); void handleModalConnect() } }}
                      />
                      <button
                        type="button"
                        className="nostr-connect-btn nostr-remote-connect"
                        disabled={isLoading || !bunkerInput.trim()}
                        onClick={() => { void handleModalConnect() }}
                      >
                        <KeyRound size={13} strokeWidth={2.4} aria-hidden="true" /> {isLoading ? '…' : 'Connect'}
                      </button>
                    </div>
                    {qrUri && !bunkerError && pairingInfo && (
                      <PairingStatus key={qrUri} stage={pairingStage} deadline={pairingInfo.deadline} relayConnected={pairingInfo.relayConnected} />
                    )}
                    {bunkerError && (
                      <div className="nostr-nsec-error" role="alert">
                        {bunkerError}
                        {!qrUri && (
                          <button type="button" className="nostr-qr-refresh" onClick={startPairing}>Get a new link</button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {authError && loginMethod === 'nip07' && (
                  <div className="nostr-auth-error">{authError}</div>
                )}

                <div className="nostr-modal-footer">
                  {loginMethod === 'nip07' && (
                    <div className="nostr-privacy-note">
                      <IcShield /> Your key never leaves your extension. MintRadar only requests signatures — it can&apos;t read your private key.
                    </div>
                  )}
                  {/* nsec always needs a Connect click. nip07 shows the actions only
                      to recover — no extension, or a failed/rejected attempt. On the
                      happy path it auto-connects with no buttons. remote-signer has
                      its own inline Connect in the paste row. */}
                  {(loginMethod === 'nsec' || (loginMethod === 'nip07' && (!nip07Available || authError !== null))) && (
                    <div className="nostr-modal-actions">
                      <button type="button" className="nostr-cancel-btn" onClick={closeLoginModal}>
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="nostr-connect-btn"
                        disabled={isLoading || (loginMethod === 'nip07' && !nip07Available)}
                        onClick={() => { void handleModalConnect() }}
                      >
                        {isLoading ? 'Connecting…' : (loginMethod === 'nip07' && authError !== null) ? <><KeyRound size={13} strokeWidth={2.4} aria-hidden="true" /> Retry</> : <><KeyRound size={13} strokeWidth={2.4} aria-hidden="true" /> Connect</>}
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {sessionNotice !== null && (
        <div className="queued-banner queued-banner-info session-notice" role="status">
          <span>{sessionNotice}</span>
          <button type="button" className="queued-banner-dismiss" aria-label="Dismiss" onClick={dismissSessionNotice}>
            ×
          </button>
        </div>
      )}

      {watchlistNotices.map(n => (
        <div key={n.id} className="queued-banner queued-banner-info watchlist-notice" role="status">
          <span>{n.text}</span>
          <button type="button" className="queued-banner-dismiss" aria-label="Dismiss" onClick={() => dismissWatchlistNotice(n.id)}>
            ×
          </button>
        </div>
      ))}

      <main className="app-content" id="main-content" tabIndex={-1}>
        <Outlet />
      </main>

      <footer className="app-footer">
        <div className="app-footer-inner">
          <div className="app-footer-links">
            <a href="https://github.com/hroomnik007/MintRadar" target="_blank" rel="noopener noreferrer">© 2026 MintRadar.org</a>
            {/* "API" opens the wallet API page (2026-11-27, owner): it was a 15,000-word markdown file on GitHub, and a
                second link "For wallets" led to the same page. */}
            <Link to="/for-wallets">API</Link>
            <Link to="/about">About</Link>
            <Link to="/methodology">Methodology</Link>
            <Link to="/for-operators">For operators</Link>
          </div>
          <div className="app-footer-note">
            <span>Reliability is a health signal, not solvency.</span>
            <span className="app-footer-dot">·</span>
            <span>Powered by Cashu and NIP-87</span>
          </div>
        </div>
      </footer>
    </div>
  )
}

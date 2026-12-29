import { TOOLTIP_STATES, VIEWPORTS } from './tooltipStates'

// What tooltips-contract.spec.ts must find in every state, per viewport. Without this a state that LOSES all its
// tooltips (or whose triggers can no longer be reached) would pass silently: the contract only checks the triggers it
// finds. Each entry is [triggers, opened] for the viewports 320, 390, 768, 1024, 1440 (VIEWPORTS order):
//   triggers = visible [data-tooltip-trigger] elements in the state (a MINIMUM: a new tooltip does not fail the spec),
//   opened   = distinct triggers that were hovered / tapped, at most 8 per state (MAX_OPENED_PER_STATE), a MINIMUM too.
//   null     = the state does not exist at this viewport (its run() resolves false) and must keep not existing.
// Derived from a full run on 2026-10-14 (same numbers for the mouse and the touch pointer). 2026-11-08: every Mint Detail
// state lost one trigger, the ⓘ beside "Show my latency" (it repeated the button's label). Same day: the Audit tab
// no longer shows audit.8333.space, so a mint cashu.info does not cover has only the "No audit data" ⓘ there (2 / 7). To change a number:
// run the spec, read the failure message, and say in the commit why the page gained or lost a tooltip.
// A state with 0 triggers is deliberate and says why.
type Cell = [triggers: number, opened: number] | null
const same = (c: Cell): Cell[] => [c, c, c, c, c]
/** An Overview state: up to 768 px the score panel with its five ⓘ is not shown (D1, 2026-12-22); with it goes
 *  a sixth, the note about a capped score or few swaps. */
const overview = (t: number, gone = 5): Cell[] => { const n: Cell = [t - gone, Math.min(5, t - gone - 1)]; const w: Cell = [t, 8]; return [n, n, n, w, w] }

export const EXPECTED_TOOLTIPS: Record<string, Cell[]> = {
  home: same([4, 3]),
  // 4 (F1, 2026-10-28): the Unit and Method ⓘ icons were removed from the Filters panel (it had 6 since 2026-10-27).
  // Filters v3 (2026-12-16): the panel's one ⓘ is on "Test mints" (the tag went); phones (320, 390) open the panel as a
  // bottom sheet over the page, so only that ⓘ can be reached there (its text was added to tooltip-texts.json for home-filters;
  // the hidetest state had it already from the old tag).
  'home-filters': [[1, 1], [1, 1], [4, 3], [4, 3], [4, 3]],
  'home-filters-hidetest': [[1, 1], [1, 1], [4, 3], [4, 3], [4, 3]],
  // 1 since 2026-12-11: the state opens the first card's alert options (its bell since 2026-12-22), whose note is an ⓘ after the pills now (it was a
  // visible line from 2026-10-14; tooltip-promoted-lines.spec.ts). The cards carry no other ⓘ. 2 since 2026-12-17: the
  // Watchlist explainer moved behind the ⓘ of "Alerts come as Nostr private messages" (owner).
  'watchlist-3-notify': same([2, 2]),
  // The outdated-software ⓘ and the five Network health factor ⓘ, at every width since the 2026-11-19 redesign (the
  // factors were behind a phone-only dialog below 1024 px).
  // 11 since review 2026-12-19 (X7-X10): the lines under "average uptime", Network health (title and the band legend from
  // the band word), Most reliable, Score movers and Lightning node hosting became ⓘ. 10 since 2026-12-20: the band legend
  // is a visible line under the factors again (owner).
  stats: same([10, 8]),
  // 0 opened: a modal covers the page, its own content (software list) has no ⓘ, the page's triggers are behind the overlay.
  'stats-software-modal': same([10, 0]),
  // One tool is open at a time (2026-12-26): only the ⓘ next to its title (where a pasted token, quote ID or request goes).
  'tools-token': same([1, 1]),
  'tools-stuck-payment': same([1, 1]),
  'tools-payment-request': same([1, 1]),
  // 5: the title ⓘ, the test-mint chip, the ⓘ after the action buttons (2026-11-28), Signatures and Mint fee.
  'tools-token-test-mint': same([5, 5]),
  // 0 on the content pages: their explanations are visible text (the pages hold no InfoTooltip).
  wallets: same([0, 0]),
  learn: same([0, 0]),
  'learn-module': same([0, 0]),
  about: same([0, 0]),
  methodology: same([0, 0]),
  'for-wallets': same([0, 0]),
  // 2026-11-19 redesign (phase 4b): the side column (the five score rows with their ⓘ, Keysets) is on Overview only, at
  // every width (phones: under the main panel). So Overview has the same count everywhere (phones +5), the other tabs
  // the phone count everywhere (wide -5), and the Keysets fee chip left the NUTs tab (mint-fee-nuts -1).
  // +1 (2026-12-13): every keyset has its id version chip with a tooltip (the mock's keyset is a v1 id).
  // +4 (review 2026-12-19): the Keysets line became the ⓘ after the title (X5) and each payment method name in Units and
  // methods explains itself (X6: the legend under the table went; the mock has bolt11 for mint and melt, +2), and the
  // "Methodology version" line is the link text now (no change in count). 8 opened at most (MAX_OPENED_PER_STATE).
  // -1 (2026-12-29): Deposits and withdrawals names a method once, not once per side; the same for the other Overview states.
  'mint-alpha-overview': overview(11),
  'mint-alpha-history': same([1, 1]),
  // -1 (phase 4d): the backup ⓘ is a visible sentence under "What works with this mint".
  'mint-alpha-nuts': same([2, 2]),
  // A mint with an input fee (Task B2): the Fees and limits card adds the fee row's ⓘ.
  'mint-fee-nuts': same([3, 3]),
  'mint-alpha-audit': same([6, 6]),
  'mint-alpha-audit-nodata': same([2, 2]),
  // -1 (phase 4f): the NIP-87 caveat is visible text in the Reviews summary.
  'mint-alpha-reviews': same([1, 1]),
  // The Reliability Score dialog opens from "How it is made" at every width since the 2026-11-19 redesign (the state opens
  // it on the History tab); the page's one trigger stays counted behind it.
  'mint-alpha-score-dialog': same([6, 5]),
  'mint-offline-overview': overview(8), // +3 (review 2026-12-19, X5 and X6, see mint-alpha-overview)
  'mint-test-overview': overview(10, 6), // +5 (review 2026-12-19, X5 and X6)
  'mint-test-audit': same([2, 2]),
  'mint-new-overview': overview(11, 6), // +1: the "New" badge's ⓘ; +4 (review 2026-12-19, X5 and X6)
  'mint-new-nuts': same([2, 2]),
  'mint-operator-overview': overview(10), // +5 (review 2026-12-19, X5 and X6)
  'mint-operator-reviews': same([1, 1]),
  // +1 (2026-10-25): the ⓘ next to "NUT Support" explains the green / grey NUT chips.
  'compare-modal': same([8, 3]),
  // 0 opened: the Submit dialog has no ⓘ of its own; the page's four triggers sit behind its overlay.
  'submit-modal': same([4, 0]),
  // 0 opened: same for the login dialog.
  'login-modal': same([4, 0]),
}

/** The expected cell of a state at a viewport width (throws when the table has no row: a new state needs one). */
export function expectedTooltips(stateId: string, width: number): Cell {
  const row = EXPECTED_TOOLTIPS[stateId]
  if (!row) throw new Error(`tooltipExpected.ts has no row for the state "${stateId}"`)
  const i = VIEWPORTS.findIndex(v => v.width === width)
  if (i < 0) throw new Error(`unknown viewport width ${width}`)
  return row[i]!
}

/** Every state has a row and every row names a state (a renamed state must not leave a stale expectation behind). */
export function expectedTableProblems(): string[] {
  const ids = new Set(TOOLTIP_STATES.map(s => s.id))
  return [
    ...[...ids].filter(id => !(id in EXPECTED_TOOLTIPS)).map(id => `no expectation for state "${id}"`),
    ...Object.keys(EXPECTED_TOOLTIPS).filter(id => !ids.has(id)).map(id => `expectation for unknown state "${id}"`),
  ]
}

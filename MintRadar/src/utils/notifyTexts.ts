import type { NotifyFailure, TestDmResult } from '@/core/nostr/notificationSubscription'
import { formatTimeAgo } from '@/utils/mintFormatting'
import { notifyLimitText } from '@/utils/tooltipTexts'

/** What the alert controls say when a signed request fails (null = the caller's own generic sentence). */
export const FAILURE_TEXT: Record<NotifyFailure, string | null> = {
  'signer-unavailable': 'No signer available. Log in again.',
  'signer-declined': 'Signer declined the request.',
  'signer-timeout': "Your signer didn't answer. Open your signer app, then try again.",
  unreachable: "Couldn't reach the server. Try again.",
  'rate-limited': 'Too many requests. Try again later.',
  limit: notifyLimitText(),
  rejected: null, // generic message below
}

/** The text after a test DM (2026-12-10): how many relays took it, then how the newest alert went. */
export function testDmResultText(result: TestDmResult, nameOf: (mintUrl: string) => string, now: number = Date.now()): string {
  if (!result.ok) {
    if (result.reason === 'no-alerts') return 'Turn on alerts for a mint first.'
    if (result.reason === 'unavailable') return 'Alerts are not being sent right now. Try again later.'
    return FAILURE_TEXT[result.reason] ?? "Couldn't send a test message. Try again."
  }
  const sent = result.relaysOk > 0
    ? `Test message sent: ${result.relaysOk} of ${result.relaysTotal} relays accepted it.`
    : 'No relay accepted the test message. Check the DM relays in your Nostr app.'
  const a = result.lastAlert
  if (!a) return sent
  const how = a.relaysOk > 0 ? `${a.relaysOk} of ${a.relaysTotal} relays` : 'no relay accepted it'
  return `${sent} Last alert (${nameOf(a.mintUrl)}): ${formatTimeAgo(new Date(a.at), now)}, ${how}.`
}

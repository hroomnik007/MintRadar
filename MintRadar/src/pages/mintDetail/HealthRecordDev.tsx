// "For developers" of the signed health record: three labelled values, each visible and with its own copy button.
import { Link } from 'react-router-dom'
import { ChevronDown } from 'lucide-react'
import { CopyTextButton } from '@/components/mint/CopyTextButton'
import { HEALTH_RELAY_URL, type HealthRecord } from '@/utils/healthRecord'

export function HealthRecordDev({ record }: { record: HealthRecord }) {
  return (
    <details className="md-hr-dev md-dev">
      <summary>
        <span className="md-dev-sum"><b>For developers</b><span>Read this record straight from Nostr</span></span>
        <ChevronDown size={16} aria-hidden="true" className="disclosure-chev" />
      </summary>
      <div className="md-dev-body">
        <dl className="md-dev-list">
          <div><dt>Relay</dt><dd><code>{HEALTH_RELAY_URL}</code><CopyTextButton label="Copy" what="the relay address" value={HEALTH_RELAY_URL} /></dd></div>
          <div><dt>Address</dt><dd><code className="md-dev-cut">{record.naddr}</code><CopyTextButton label="Copy" what="the Nostr address (naddr) of the signed health record" value={record.naddr} /></dd></div>
          <div className="md-dev-cmd"><dt>Command</dt><dd><code>{record.nakCommand}</code><CopyTextButton label="Copy" what="a nak command that fetches the signed health record" value={record.nakCommand} /></dd></div>
        </dl>
        <p className="md-dev-note">The command needs <a href="https://github.com/fiatjaf/nak" target="_blank" rel="noopener noreferrer">nak</a>, a command-line tool for Nostr. <Link className="md-dev-about" to="/for-wallets#signed-health-assertions">What the record contains</Link></p>
      </div>
    </details>
  )
}

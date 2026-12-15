import { describe, expect, it } from 'vitest'
import { descriptionRepeatsMotd, isMotdAlert } from '@/utils/mintProbeDisplay'

describe('isMotdAlert', () => {
  it('flags migration and maintenance MOTDs', () => {
    expect(isMotdAlert('Closing on 1 Dec, please withdraw')).toBe(true)
    expect(isMotdAlert('Scheduled maintenance Friday')).toBe(true)
    expect(isMotdAlert('Mint paused')).toBe(true)
    expect(isMotdAlert('moved to https://new.example')).toBe(true)
  })

  it('leaves greetings and empty as quiet', () => {
    expect(isMotdAlert('welcome')).toBe(false)
    // A lone "migrated" says nothing actionable (review 2026-11-27); a move with a destination matches "moved to".
    expect(isMotdAlert('migrated')).toBe(false)
    expect(isMotdAlert('gm')).toBe(false)
    expect(isMotdAlert('')).toBe(false)
    expect(isMotdAlert(null)).toBe(false)
    expect(isMotdAlert(undefined)).toBe(false)
  })

  it('does not treat common disclaimers as alerts', () => {
    expect(isMotdAlert('Do not use with large amounts of ecash.')).toBe(false)
    expect(isMotdAlert('use at your own risk')).toBe(false)
  })
})

describe('descriptionRepeatsMotd', () => {
  const notice = 'This mint is closing. Deposits and Lightning withdrawals are off. To cash out, send your ecash token and a Lightning address to support@coinos.io before 2027-01-08.'
  it('equal text, case, spacing and a closing full stop ignored', () => {
    expect(descriptionRepeatsMotd(notice, notice)).toBe(true)
    expect(descriptionRepeatsMotd(notice, notice.toUpperCase().replace(/\. /g, '.  ').slice(0, -1))).toBe(true)
  })
  it('one containing the other', () => {
    expect(descriptionRepeatsMotd(notice, 'This mint is closing')).toBe(true)
    expect(descriptionRepeatsMotd('Closing soon', 'Closing soon. Thanks for using us.')).toBe(true)
  })
  it('different text or a missing side', () => {
    expect(descriptionRepeatsMotd('Maintenance tonight', 'A friendly Cashu mint')).toBe(false)
    expect(descriptionRepeatsMotd(undefined, notice)).toBe(false)
    expect(descriptionRepeatsMotd(notice, '  ')).toBe(false)
  })
})

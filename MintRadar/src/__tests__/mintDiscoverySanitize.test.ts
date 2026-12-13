import { describe, it, expect } from 'vitest'
import { sanitizeText } from '../core/nostr/mintDiscovery'

// CodeQL js/incomplete-multi-character-sanitization (2026-12-13): removing tags once could leave a `<` behind.
describe('sanitizeText (Nostr mint announcement name and description)', () => {
  it('keeps plain text and drops tags', () => {
    expect(sanitizeText('Alpha Mint')).toBe('Alpha Mint')
    expect(sanitizeText('<b>Alpha</b> Mint')).toBe('Alpha Mint')
  })

  it('leaves no angle bracket behind, whatever the nesting', () => {
    for (const raw of ['<<b>script>alert(1)<</b>/script>', '<img src=x onerror=alert(1)', 'a < b > c', '<<<>>>', '<scr<script>ipt>']) {
      expect(sanitizeText(raw) ?? '', raw).not.toMatch(/[<>]/)
    }
  })

  it('caps the length and turns an empty result into undefined', () => {
    expect(sanitizeText('x'.repeat(250))).toHaveLength(100)
    expect(sanitizeText('<b></b>')).toBeUndefined()
    expect(sanitizeText(undefined)).toBeUndefined()
  })
})

describe('sanitizeText keeps the old results for ordinary input', () => {
  it('same output as the former tag-strip regex where that regex left no bracket', () => {
    expect(sanitizeText('a < b > c')).toBe('a  c')
    expect(sanitizeText('Mint <i>by</i> Bob')).toBe('Mint by Bob')
    expect(sanitizeText('<p>Fast</p><br/>mint')).toBe('Fastmint')
  })
})

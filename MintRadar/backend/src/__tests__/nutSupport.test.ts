import { describe, it, expect } from 'vitest'
import { isNutSupported, isNutDeclaredSupported, supportedNutKeys, mintSupportsNut, isNutDisabled, isNutOffered, offeredNutKeys, mintOffersNut, depositsAndWithdrawalsOn } from '../shared/nutSupport.js'

// The same table as src/__tests__/nutSupportCases.ts; src/__tests__/sharedModules.test.ts runs both helper copies
// against that one, so the two cannot drift apart.
const CASES: Array<[string, unknown, boolean, boolean]> = [
  ['supported: false', { supported: false }, false, false],
  ['supported: false with settings', { supported: false, methods: [] }, false, false],
  ['supported: true', { supported: true }, true, true],
  ['settings without a supported key', { methods: [{ method: 'bolt11', unit: 'sat' }], disabled: false }, true, true],
  ['empty object', {}, true, true],
  ['supported: "false" (a string) is not the boolean', { supported: 'false' }, true, true],
  ['supported: 0 is not the boolean', { supported: 0 }, true, true],
  ['true (non-object, non-null)', true, true, true],
  ['false (non-object)', false, true, true],
  ['a number', 5, true, true],
  ['an array', [], true, true],
  ['null', null, true, false],
  ['undefined (absent)', undefined, true, false],
]

describe('nutSupport (backend)', () => {
  it.each(CASES)('%s', (_name, entry, supported, declaredSupported) => {
    expect(isNutSupported(entry)).toBe(supported)
    expect(isNutDeclaredSupported(entry)).toBe(declaredSupported)
    expect(mintSupportsNut({ '7': entry }, '7')).toBe(declaredSupported)
  })
  it('mintSupportsNut: null / absent nuts object is not support', () => {
    expect(mintSupportsNut(null, '7')).toBe(false)
    expect(mintSupportsNut(undefined, '7')).toBe(false)
  })
  it('supportedNutKeys drops a null value (not declared), like isNutDeclaredSupported', () => {
    expect([...supportedNutKeys({ '7': null, '4': {}, '11': { supported: true } })].sort()).toEqual(['11', '4'])
    expect(supportedNutKeys({ '7': null }).has('7')).toBe(false)
  })
  it('supportedNutKeys drops supported:false', () => {
    expect([...supportedNutKeys({ '7': { supported: false }, '4': {}, '11': { supported: true } })].sort()).toEqual(['11', '4'])
  })
  it('a switched-off NUT-04/05 (disabled: true) is declared (score, `nuts`) but not offered (site lists and filters)', () => {
    const lek = { '4': { methods: [], disabled: true }, '5': { methods: [], disabled: true }, '7': {}, '12': {} }
    expect(isNutDeclaredSupported(lek['4'])).toBe(true)
    expect(isNutDisabled(lek['4'])).toBe(true)
    expect(isNutOffered(lek['4'])).toBe(false)
    expect(isNutDisabled({ disabled: false })).toBe(false)
    expect(isNutDisabled({ disabled: 'true' })).toBe(false)
    expect(isNutDisabled(null)).toBe(false)
    expect([...supportedNutKeys(lek)].sort()).toEqual(['12', '4', '5', '7'])
    expect([...offeredNutKeys(lek)].sort()).toEqual(['12', '7'])
    expect(mintOffersNut(lek, '4')).toBe(false)
    expect(mintOffersNut(lek, '7')).toBe(true)
    expect(mintOffersNut(null, '7')).toBe(false)
  })
})

describe('depositsAndWithdrawalsOn (recommendation gate, methodology 19)', () => {
  it('is false when NUT-04 or NUT-05 is switched off, true otherwise and for unknown NUTs', () => {
    expect(depositsAndWithdrawalsOn({ '4': { disabled: true }, '5': { disabled: true } })).toBe(false)
    expect(depositsAndWithdrawalsOn({ '4': { disabled: true }, '5': { disabled: false } })).toBe(false)
    expect(depositsAndWithdrawalsOn({ '4': {}, '5': { disabled: true } })).toBe(false)
    expect(depositsAndWithdrawalsOn({ '4': { disabled: false }, '5': {} })).toBe(true)
    expect(depositsAndWithdrawalsOn({ '7': { supported: true } })).toBe(true)
    expect(depositsAndWithdrawalsOn(null)).toBe(true)
  })
})

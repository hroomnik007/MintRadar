import { describe, it, expect } from 'vitest'
import { mintSuggestions } from '@/utils/mintSuggestions'

const MINTS = [
  { url: 'https://mint.zeta.example', name: 'Beta' },
  { url: 'https://cashu.example', name: 'Minibits' },
  { url: 'https://alpha.example/mint', name: 'Alpha' },
  { url: 'https://nameless.example', name: null },
  { url: 'https://gone.example', name: 'Mint gone', archived: true },
]
const urls = (typed: string) => mintSuggestions(MINTS, typed).map(m => m.url)

describe('mintSuggestions', () => {
  it('lists every mint we check A to Z when nothing is typed', () => {
    expect(urls('  ')).toEqual(['https://alpha.example/mint', 'https://mint.zeta.example', 'https://cashu.example', 'https://nameless.example'])
  })
  it('puts names that start with the text first, then addresses that do, then the rest', () => {
    expect(urls('MI')).toEqual(['https://cashu.example', 'https://mint.zeta.example', 'https://alpha.example/mint'])
  })
  it('takes an address with or without https://', () => {
    expect(urls('https://cas')).toEqual(['https://cashu.example'])
    expect(urls('cashu.ex')).toEqual(['https://cashu.example'])
  })
  it('gives nothing for an address we do not track', () => {
    expect(urls('https://other.test')).toEqual([])
  })
})

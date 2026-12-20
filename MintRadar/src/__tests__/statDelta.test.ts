import { describe, it, expect } from 'vitest'
import { statDelta } from '../utils/statDelta'

describe('statDelta', () => {
  it('signs the change and tones it by which direction is better', () => {
    expect(statDelta(52, 50, 'up')).toEqual({ text: '+2 since yesterday', tone: 'good' })
    expect(statDelta(7, 4, 'down')).toEqual({ text: '+3 since yesterday', tone: 'bad' })
    expect(statDelta(99.1, 99.4, 'up', ' pts', 1)).toEqual({ text: '\u22120.3 pts since yesterday', tone: 'bad' })
    expect(statDelta(310, 400, 'down', ' ms')).toEqual({ text: '\u221290 ms since yesterday', tone: 'good' })
  })
  it('says same for no change and nothing without both numbers', () => {
    expect(statDelta(5, 5, 'up')?.tone).toBe('same')
    expect(statDelta(null, 5, 'up')).toBeNull()
    expect(statDelta(5, undefined, 'up')).toBeNull()
  })
})

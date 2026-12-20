import { describe, it, expect } from 'vitest'
import { detectToken, detectPaymentRequest } from '@/utils/inputDetect'

describe('inputDetect', () => {
  it('names the token format, also behind a cashu: prefix', () => {
    expect(detectToken('cashuBo2F0')).toEqual({ ok: true, text: 'Detected: token (cashuB)' })
    expect(detectToken(' cashu:cashuAeyJ0')?.text).toBe('Detected: token (cashuA)')
    expect(detectToken('')).toBeNull()
    expect(detectToken('hello world')?.ok).toBe(false)
    expect(detectToken('creqApWF0')?.ok).toBe(false)
  })
  it('names the payment request format, also inside a bitcoin: link', () => {
    expect(detectPaymentRequest('creqApWF0')?.text).toBe('Detected: payment request (creqA)')
    expect(detectPaymentRequest('creqBxyz')?.text).toBe('Detected: payment request (creqB)')
    expect(detectPaymentRequest('bitcoin:?creq=creqApWF0')?.ok).toBe(true)
    expect(detectPaymentRequest('bitcoin:bc1qxyz')?.ok).toBe(false)
    expect(detectPaymentRequest('cashuBo2F0')?.ok).toBe(false)
  })
})

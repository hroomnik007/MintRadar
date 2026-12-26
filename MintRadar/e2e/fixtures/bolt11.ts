// A made-up invoice that carries only a payment hash (zero signature and checksum): enough for the proof check, not payable.
const CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'

export function testInvoice(paymentHashHex: string): string {
  const bits = [...paymentHashHex].map(c => parseInt(c, 16).toString(2).padStart(4, '0')).join('').padEnd(260, '0')
  const hash = (bits.match(/.{5}/g) ?? []).map(b => CHARSET[parseInt(b, 2)]).join('')
  // timestamp (7 words), field p (type 1, length 52), signature (104), checksum (6)
  return `lnbc210u1${'q'.repeat(7)}pp5${hash}${'q'.repeat(110)}`
}

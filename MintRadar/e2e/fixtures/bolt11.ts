// A made-up invoice that carries only a payment hash (zero signature and checksum): enough for the proof check, not payable.
const CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'

export function testInvoice(paymentHashHex: string): string {
  const bits = [...paymentHashHex].map(c => parseInt(c, 16).toString(2).padStart(4, '0')).join('').padEnd(260, '0')
  const hash = (bits.match(/.{5}/g) ?? []).map(b => CHARSET[parseInt(b, 2)]).join('')
  // timestamp (7 words), field p (type 1, length 52), signature (104), checksum (6)
  return `lnbc210u1${'q'.repeat(7)}pp5${hash}${'q'.repeat(110)}`
}

// Signed by a throwaway key (0x11 repeated), 21,000 sat, payment hash sha256(0x11 repeated), dated 26 Dec 2026 15:46:40 UTC.
export const SIGNED_PAYEE = '034f355bdcb7cc0af728ef3cceb9615d90684bb5b2ca5f859ab0f0b704075871aa'
export const HINT_NODE = '02abababababababababababababababababababababababababababababababab'
/** Valid for the default hour, no route hint. */
export const INVOICE_PLAIN = 'lnbc210u1p4jlctqpp5qt2yngclhvn8ere496vk3fu78e0ujhqmh649qt7kg48tmedyhmwqsp5yg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3qdq2gdhkven9v50yk46yayjjkh4a0r87a4hacm0e48ur89pjjzzfa37vnuts4d2km4cys4zqdswmaqa84c4nnu4ku27wj8jw8glfcdahmnzkxnh7x34jqqn3rwwa'
/** The same with one route hint, through HINT_NODE. */
export const INVOICE_HINT = 'lnbc210u1p4jlctqpp5qt2yngclhvn8ere496vk3fu78e0ujhqmh649qt7kg48tmedyhmwqsp5yg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3qdq2gdhkven9v5rzjq246h2at4w46h2at4w46h2at4w46h2at4w46h2at4w46h2at4w46kqqqqyqqqqgqqyqqqqqqqqqqqqqq9q55e3cx93rdww26dga42e9r97m25f2kj5wv9wyqgj3dw0mhtr076pyu5t6ak97dgersa5e6m9qjr6d5v55j92gma0mwj3ec9erp3tyycpknqtcn'
/** The same as the plain one, valid for ten years. */
export const INVOICE_LONG = 'lnbc210u1p4jlctqpp5qt2yngclhvn8ere496vk3fu78e0ujhqmh649qt7kg48tmedyhmwqsp5yg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3qdq2gdhkven9v5xqxfvcqcqglkds038x6kmyathtegum9ywgmr00tte85twk3qdxmg9jelg09ykqslherc3gsaja5numw49ggx20h7lcus6ea509z9qjglvk43smngqpf7ekz'

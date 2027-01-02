import { createHash } from 'node:crypto';

const BECH32 = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';

/**
 * A BOLT11 for tests, as the api's shop payments have one: the amount, a
 * payment hash, and the description hash of `metadata`. Its timestamp,
 * signature, and checksum are filler, so no wallet can pay it.
 *
 * @param sats - Whole sats.
 * @param metadata - The string whose SHA-256 hash the invoice commits to.
 * @param mark - Character of the filler payment hash, to tell two invoices apart.
 * @returns The invoice.
 */
export function shopInvoice(sats: number, metadata: string, mark = 'q'): string {
  const bits = [...createHash('sha256').update(metadata).digest()]
    .map((byte) => byte.toString(2).padStart(8, '0'))
    .join('')
    .padEnd(260, '0');
  const hash = bits.replace(/.{5}/g, (word) => BECH32.charAt(Number.parseInt(word, 2)));
  return `lnbc${sats * 10}n1${'q'.repeat(7)}pp5${mark.repeat(52)}hp5${hash}${'q'.repeat(110)}`;
}

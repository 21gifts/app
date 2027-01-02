/**
 * Spark addresses and BOLT11 invoices in their real format, with no key behind
 * them, for the OpenCryptoPay tests (also used by `e2e/ocp-wallet.ts`).
 */
import { createHash } from 'node:crypto';

const CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
const GENERATOR = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];

/** Checksum constant of bech32 (BIP-173). */
export const BECH32 = 1;
/** Checksum constant of bech32m (BIP-350). */
export const BECH32M = 0x2bc830a3;

function polymod(values: readonly number[]): number {
  return values.reduce((chk, value) => {
    const mixed = ((chk & 0x1ffffff) << 5) ^ value;
    return GENERATOR.reduce((sum, gen, i) => (((chk >>> 25) >>> i) & 1 ? sum ^ gen : sum), mixed);
  }, 1);
}

/**
 * Encode 5-bit words.
 *
 * @param hrp - Human-readable part.
 * @param words - Words without a checksum.
 * @param constant - {@link BECH32} or {@link BECH32M}.
 * @returns The lower-case text.
 */
export function encodeBech32(hrp: string, words: readonly number[], constant: number): string {
  const codes = [...hrp].map((char) => char.charCodeAt(0));
  const expanded = [...codes.map((code) => code >>> 5), 0, ...codes.map((code) => code & 31)];
  const mod = polymod([...expanded, ...words, 0, 0, 0, 0, 0, 0]) ^ constant;
  const checksum = [0, 1, 2, 3, 4, 5].map((i) => (mod >>> (5 * (5 - i))) & 31);
  return `${hrp}1${[...words, ...checksum].map((word) => CHARSET.charAt(word)).join('')}`;
}

/** Regroup bytes into 5-bit words, padded with zeros. */
export function toWords(bytes: readonly number[]): number[] {
  const bits = bytes.map((byte) => byte.toString(2).padStart(8, '0')).join('');
  return (bits.match(/.{1,5}/g) ?? []).map((part) => parseInt(part.padEnd(5, '0'), 2));
}

/** A number as `count` 5-bit words. */
function numberWords(value: number, count: number): number[] {
  return Array.from({ length: count }, (_, i) => Math.floor(value / 32 ** (count - 1 - i)) % 32);
}

/** The identity key of the stand-in shop: a compressed key of repeated bytes. */
const IDENTITY_KEY = [2, ...Array.from({ length: 32 }, () => 7)];

/**
 * A Spark address.
 *
 * @param options - Parts that differ from a plain mainnet address.
 * @returns The address.
 */
export function sparkAddress(
  options: { hrp?: string; bytes?: readonly number[]; constant?: number } = {},
): string {
  return encodeBech32(
    options.hrp ?? 'spark',
    toWords(options.bytes ?? [0x0a, 33, ...IDENTITY_KEY]),
    options.constant ?? BECH32M,
  );
}

/** Parts of a stand-in invoice. */
export interface InvoiceParts {
  /** Whole sats. */
  sats: number;
  /** When it was issued (epoch ms). */
  issuedAt: number;
  /** Lifetime (s); without it the invoice names none. */
  expirySeconds?: number;
  /** Text whose SHA-256 is the description hash; without it there is none. */
  metadata?: string;
  /** Further tagged fields as `[tag, words]`. */
  extra?: readonly (readonly [number, readonly number[]])[];
  /** Human-readable part, for another network. */
  hrp?: string;
}

/**
 * A BOLT11 invoice with an empty signature, its amount in nano-bitcoin.
 *
 * @param parts - What it says.
 * @returns The invoice.
 */
export function bolt11(parts: InvoiceParts): string {
  const field = (tag: number, words: readonly number[]): number[] => [
    tag,
    ...numberWords(words.length, 2),
    ...words,
  ];
  const hash =
    parts.metadata === undefined
      ? null
      : toWords([...createHash('sha256').update(parts.metadata).digest()]);
  return encodeBech32(
    parts.hrp ?? `lnbc${parts.sats * 10}n`,
    [
      ...numberWords(Math.floor(parts.issuedAt / 1000), 7),
      ...(hash === null ? [] : field(23, hash)),
      ...(parts.expirySeconds === undefined ? [] : field(6, numberWords(parts.expirySeconds, 4))),
      ...(parts.extra ?? []).flatMap(([tag, words]) => field(tag, words)),
      ...Array.from({ length: 104 }, () => 0),
    ],
    BECH32,
  );
}

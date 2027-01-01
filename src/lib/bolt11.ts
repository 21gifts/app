import { bech32Bytes, readBech32 } from '@/lib/lnurl';

/** What the wallet checks in a BOLT11 invoice before it is paid. */
export interface Bolt11Terms {
  /** When the invoice expires (epoch ms). */
  expiresAtMs: number;
  /** `description_hash` in lower-case hex, or `null` when the invoice has none. */
  descriptionHash: string | null;
}

/** Words of the recoverable signature at the end of an invoice. */
const SIGNATURE_WORDS = 104;
/** Words of the timestamp at the start. */
const TIMESTAMP_WORDS = 7;
/** Tag `x`: expiry in seconds. */
const TAG_EXPIRY = 6;
/** Tag `h`: the description hash, always 52 words. */
const TAG_DESCRIPTION_HASH = 23;
const DESCRIPTION_HASH_WORDS = 52;
/** Lifetime (s) of an invoice without an expiry tag, as BOLT11 defines it. */
const DEFAULT_EXPIRY_S = 3600;

function numberOf(words: readonly number[]): number {
  return words.reduce((total, word) => total * 32 + word, 0);
}

/**
 * Read the expiry and the description hash of a Bitcoin mainnet BOLT11
 * invoice. The signature is not checked; the wallet does that when it pays.
 *
 * @param pr - The invoice.
 * @returns The terms, or `null` when the text is no mainnet invoice.
 */
export function readBolt11(pr: string): Bolt11Terms | null {
  const text = readBech32(pr);
  if (
    text === null ||
    text.checksum !== 1 ||
    !/^lnbc(?:\d+[munp]?)?$/.test(text.hrp) ||
    text.words.length < TIMESTAMP_WORDS + SIGNATURE_WORDS
  ) {
    return null;
  }
  const fields = text.words.slice(TIMESTAMP_WORDS, -SIGNATURE_WORDS);
  let expirySeconds = DEFAULT_EXPIRY_S;
  let descriptionHash: string | null = null;
  let at = 0;
  while (at + 3 <= fields.length) {
    const tag = fields[at];
    const length = numberOf(fields.slice(at + 1, at + 3));
    const data = fields.slice(at + 3, at + 3 + length);
    at += 3 + length;
    if (tag === TAG_EXPIRY) {
      expirySeconds = numberOf(data);
    } else if (tag === TAG_DESCRIPTION_HASH && data.length === DESCRIPTION_HASH_WORDS) {
      const bytes = bech32Bytes(data);
      descriptionHash = bytes === null ? null : hexText(bytes);
    }
  }
  const createdAt = numberOf(text.words.slice(0, TIMESTAMP_WORDS));
  return { expiresAtMs: (createdAt + expirySeconds) * 1000, descriptionHash };
}

function hexText(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * SHA-256 of a text's UTF-8 bytes, to compare with a description hash.
 *
 * @param text - The text, such as the `metadata` of a pay request.
 * @returns The hash in lower-case hex.
 */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return hexText(new Uint8Array(digest));
}

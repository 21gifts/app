import { bech32Bytes, readBech32 } from '@/lib/lnurl';

/** Checksum constant of bech32m (BIP-350). */
const BECH32M = 0x2bc830a3;
/** Prefixes of a Spark mainnet address: the current one and the older short one. */
const MAINNET_PREFIXES: readonly string[] = ['spark', 'sp'];
/** Bytes of an address that holds only the identity key: a two-byte header and the key. */
const PLAIN_ADDRESS_BYTES = 35;

/**
 * Whether a text is a plain Spark mainnet address: the right network, a valid
 * checksum, and only an identity key inside. A Spark invoice, which has the
 * same prefix, carries more than that key and is no plain address.
 *
 * @param text - Text to check.
 * @returns `true` for a plain mainnet address.
 */
export function isPlainSparkAddress(text: string): boolean {
  const address = readBech32(text);
  if (
    address === null ||
    address.checksum !== BECH32M ||
    !MAINNET_PREFIXES.includes(address.hrp)
  ) {
    return false;
  }
  const bytes = bech32Bytes(address.words);
  // Field 1 of the address message, 33 bytes long, holding a compressed public key.
  return (
    bytes !== null &&
    bytes.length === PLAIN_ADDRESS_BYTES &&
    bytes[0] === 0x0a &&
    bytes[1] === 33 &&
    (bytes[2] === 2 || bytes[2] === 3)
  );
}

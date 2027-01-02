import { describe, expect, it } from 'vitest';
import { BECH32, BECH32M, encodeBech32, sparkAddress } from '@/__tests__/ocp-fixture';
import { isPlainSparkAddress } from '@/lib/spark-address';

const KEY = [2, ...Array.from({ length: 32 }, () => 7)];

describe('isPlainSparkAddress', () => {
  it('accepts a mainnet address with the current and the older prefix, in either casing', () => {
    expect(isPlainSparkAddress(sparkAddress())).toBe(true);
    expect(isPlainSparkAddress(sparkAddress({ hrp: 'sp' }))).toBe(true);
    expect(isPlainSparkAddress(sparkAddress().toUpperCase())).toBe(true);
    expect(isPlainSparkAddress(sparkAddress({ bytes: [0x0a, 33, 3, ...KEY.slice(1)] }))).toBe(true);
  });

  it.each([
    ['another text', 'bob@example.com'],
    ['a regtest address', sparkAddress({ hrp: 'sparkrt' })],
    ['a wrong checksum', sparkAddress({ constant: BECH32 })],
    ['a Spark invoice', sparkAddress({ bytes: [0x0a, 33, ...KEY, 0x12, 2, 8, 1] })],
    ['words that are no bytes', encodeBech32('spark', [0, 1], BECH32M)],
    ['another field', sparkAddress({ bytes: [0x12, 33, ...KEY] })],
    ['another length', sparkAddress({ bytes: [0x0a, 32, ...KEY] })],
    ['a key that is not compressed', sparkAddress({ bytes: [0x0a, 33, 4, ...KEY.slice(1)] })],
  ])('refuses %s', (_label, text) => {
    expect(isPlainSparkAddress(text)).toBe(false);
  });
});

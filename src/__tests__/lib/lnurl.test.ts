import { describe, expect, it } from 'vitest';
import { BECH32, encodeBech32, toWords } from '@/__tests__/ocp-fixture';
import { bech32Bytes, decodeLnurl, encodeLnurl, readBech32 } from '@/lib/lnurl';

const ADA = 'LNURL1DP68GURN8GHJ7V339ENKJEN5WVHJUAM9D3KZ66MWDAMKUTMVDE6HYMRS9ASKGCGMXDMGQ';

describe('encodeLnurl', () => {
  it('encodes a URL whose byte length is not a multiple of 5', () => {
    expect(encodeLnurl('https://service.io/?q=3fc3645b439ce8e7')).toBe(
      'LNURL1DP68GURN8GHJ7UM9WFMXJCM99E5K7TELWY7NXENRXVMRGDTZXSENJCM98PJNWXQ96S9',
    );
  });

  it('encodes a URL whose byte length is a multiple of 5', () => {
    expect(encodeLnurl('https://aa')).toBe('LNURL1DP68GURN8GHJ7CTP6U9UJJ');
  });
});

describe('decodeLnurl', () => {
  it('round-trips an uppercase and a lowercase LNURL', () => {
    expect(decodeLnurl(ADA)).toBe('https://21.gifts/.well-known/lnurlp/ada');
    const encoded = encodeLnurl('https://21.gifts/.well-known/lnurlp/ada');
    expect(decodeLnurl(encoded)).toBe('https://21.gifts/.well-known/lnurlp/ada');
    expect(decodeLnurl(encoded.toLowerCase())).toBe('https://21.gifts/.well-known/lnurlp/ada');
  });

  it('rejects empty, mixed case, the wrong HRP, and a bad checksum', () => {
    expect(decodeLnurl('')).toBeNull();
    expect(decodeLnurl('Lnurl1dp68')).toBeNull();
    expect(decodeLnurl('bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4')).toBeNull();
    expect(decodeLnurl(`${ADA.slice(0, -1)}q`)).toBeNull();
    expect(decodeLnurl('lnurl1')).toBeNull();
    expect(decodeLnurl('not a lnurl')).toBeNull();
    expect(decodeLnurl('lnurl1qqqqqb')).toBeNull();
    expect(decodeLnurl('lnurl1qqqqqq')).toBeNull();
    expect(decodeLnurl(encodeLnurl(''))).toBeNull();
  });

  it('rejects bytes that are no UTF-8 text and words that are no bytes', () => {
    expect(decodeLnurl(encodeBech32('lnurl', toWords([0xff]), BECH32))).toBeNull();
    expect(decodeLnurl(encodeBech32('lnurl', [1], BECH32))).toBeNull();
  });
});

describe('readBech32', () => {
  it('splits a text of either casing and gives its checksum constant', () => {
    const text = encodeBech32('ab', [1, 2, 3], BECH32);
    const parts = { hrp: 'ab', words: [1, 2, 3], checksum: BECH32 };
    expect(readBech32(text)).toEqual(parts);
    expect(readBech32(text.toUpperCase())).toEqual(parts);
  });

  it.each([
    ['mixed casing', 'Ab1qqqqqq'],
    ['a space', 'a b1qqqqqq'],
    ['no human-readable part', '1qqqqqq'],
    ['too few words', 'ab1qqqqq'],
    ['a letter outside the alphabet', 'ab1qqqqqb'],
  ])('is null for %s', (_label, text) => {
    expect(readBech32(text)).toBeNull();
  });
});

describe('bech32Bytes', () => {
  it('regroups words, and refuses a padding that is not zero or too long', () => {
    expect([...(bech32Bytes(toWords([1, 200, 33])) ?? [])]).toEqual([1, 200, 33]);
    expect(bech32Bytes([0, 1])).toBeNull();
    expect(bech32Bytes([0, 0, 0])).toBeNull();
  });
});

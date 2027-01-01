import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { BECH32, BECH32M, bolt11, encodeBech32 } from '@/__tests__/ocp-fixture';
import { readBolt11, sha256Hex } from '@/lib/bolt11';

const ISSUED = Date.parse('2026-09-24T12:00:00.000Z');

/** An invoice of the BOLT11 text: 2500 microbitcoin, valid for a minute, with a plain description. */
const BOLT11_EXAMPLE =
  'lnbc2500u1pvjluezpp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqdq5xysxxatsyp3k7enxv4jsxqzpuaztrnwngzn3kdzw5hydlzf03qdgm2hdq27cqv3agm2awhz5se903vruatfhq77w3ls4evs3ch9zw97j25emudupq63nyw24cg27h2rspfj9srp';

describe('readBolt11', () => {
  it('reads the expiry of a signed invoice, which has no description hash', () => {
    expect(readBolt11(BOLT11_EXAMPLE)).toEqual({
      expiresAtMs: (1_496_314_658 + 60) * 1000,
      descriptionHash: null,
    });
  });

  it('reads the description hash, and an hour as the lifetime of an invoice without one', () => {
    const metadata = '[["text/plain","Ada"]]';
    expect(readBolt11(bolt11({ sats: 21, issuedAt: ISSUED, metadata }))).toEqual({
      expiresAtMs: ISSUED + 3_600_000,
      descriptionHash: createHash('sha256').update(metadata).digest('hex'),
    });
    expect(
      readBolt11(bolt11({ sats: 21, issuedAt: ISSUED, metadata, expirySeconds: 120 })),
    ).toMatchObject({ expiresAtMs: ISSUED + 120_000 });
  });

  it('skips a field it does not know and a description hash it cannot read', () => {
    const zeros = (count: number): number[] => Array.from({ length: count }, () => 0);
    const invoice = (extra: readonly (readonly [number, readonly number[]])[]): string =>
      bolt11({ sats: 21, issuedAt: ISSUED, extra });
    for (const extra of [
      [[13, [1, 2, 3]]],
      [[23, zeros(51)]],
      [[23, [...zeros(51), 1]]],
    ] as const) {
      expect(readBolt11(invoice(extra))).toEqual({
        expiresAtMs: ISSUED + 3_600_000,
        descriptionHash: null,
      });
    }
  });

  it.each([
    ['another text', 'bob@example.com'],
    ['a wrong checksum', `${BOLT11_EXAMPLE.slice(0, -1)}q`],
    ['a testnet invoice', bolt11({ sats: 21, issuedAt: ISSUED, hrp: 'lntb210n' })],
    [
      'a bech32m text',
      encodeBech32(
        'lnbc210n',
        Array.from({ length: 120 }, () => 0),
        BECH32M,
      ),
    ],
    ['a text too short for a signature', encodeBech32('lnbc210n', [1, 2, 3], BECH32)],
  ])('is null for %s', (_label, text) => {
    expect(readBolt11(text)).toBeNull();
  });
});

describe('sha256Hex', () => {
  it('hashes the UTF-8 bytes', async () => {
    expect(await sha256Hex('Café')).toBe(createHash('sha256').update('Café').digest('hex'));
  });
});

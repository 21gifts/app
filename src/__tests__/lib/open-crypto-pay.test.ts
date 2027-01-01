import { afterEach, describe, expect, it, vi } from 'vitest';
import { shopInvoice } from '@/__tests__/shop-invoice';
import {
  fetchOcpInvoice,
  OCP_PAY_REQUEST_HELD_QUERY,
  OCP_PAY_REQUEST_QUERY,
  readOcpPayLink,
} from '@/lib/open-crypto-pay';

const EXPIRATION = '2026-10-17T12:02:00.000Z';
const METADATA = '[["text/plain","Café 21"]]';

const PAY_REQUEST = {
  version: 2,
  id: 'shop-7',
  tag: 'payRequest',
  callback: 'https://pay.example/cb/1',
  metadata: METADATA,
  quote: { id: 'q1', expiration: EXPIRATION, payment: 'p1' },
  requestedAmount: { asset: 'CHF', amount: '10' },
  methods: [
    { method: 'Lightning', available: true, assets: [{ asset: 'BTC' }] },
    { method: 'Spark', available: false, assets: [{ asset: 'BTC' }] },
    { method: 'Polygon', available: true, assets: [{ asset: 'USDT' }, { asset: 'USDC' }] },
  ],
};

const INVOICE = shopInvoice(21_000, METADATA);

const DETAILS = {
  version: 2,
  method: 'Lightning',
  asset: 'BTC',
  amount: '0.00021',
  expiryDate: '2999-01-01T00:00:00.000Z',
  pr: INVOICE,
};

const NO_CODE = { kind: 'error', code: null, retryAfterMs: null };

function stubFetch(handler: () => Promise<Response>) {
  const mock = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) => handler());
  vi.stubGlobal('fetch', mock);
  return mock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('readOcpPayLink', () => {
  it('asks for version 2, without a wait or held until a payment opens', () => {
    expect(OCP_PAY_REQUEST_QUERY).toBe('version=2&timeout=0');
    expect(OCP_PAY_REQUEST_HELD_QUERY).toBe('version=2&timeout=10');
  });

  it('reads the link it belongs to, the price, and every available method', () => {
    expect(readOcpPayLink(true, PAY_REQUEST)).toEqual({
      kind: 'request',
      request: {
        id: 'shop-7',
        metadata: METADATA,
        callback: 'https://pay.example/cb/1',
        quoteId: 'q1',
        quoteExpiresAt: EXPIRATION,
        payment: 'p1',
        priceAsset: 'CHF',
        priceAmount: '10',
        methods: [
          { method: 'Lightning', assets: ['BTC'] },
          { method: 'Polygon', assets: ['USDT', 'USDC'] },
        ],
      },
    });
  });

  it('skips methods and assets it cannot read', () => {
    const methods = (value: unknown): unknown => {
      const link = readOcpPayLink(true, { ...PAY_REQUEST, methods: value });
      return link?.kind === 'request' ? link.request.methods : null;
    };
    expect(methods(undefined)).toEqual([]);
    expect(
      methods([
        null,
        { method: 7, available: true, assets: [] },
        { method: 'Base', assets: [{ asset: 'USDC' }] },
        { method: 'Base', available: true, assets: 'USDC' },
        { method: 'Spark', available: true, assets: [null, { asset: 1 }, { asset: 'BTC' }] },
      ]),
    ).toEqual([{ method: 'Spark', assets: ['BTC'] }]);
  });

  it('is null for a body that is not version 2', () => {
    for (const body of [null, [], 'text', {}, { version: '2' }, { version: 1 }]) {
      expect(readOcpPayLink(true, body)).toBeNull();
    }
  });

  it('is an error without a code when a required field is missing or wrong', () => {
    for (const patch of [
      { tag: 'withdrawRequest' },
      { id: undefined },
      { metadata: undefined },
      { callback: undefined },
      { callback: 'http://pay.example/cb/1' },
      { quote: undefined },
      { quote: { ...PAY_REQUEST.quote, id: 1 } },
      { quote: { ...PAY_REQUEST.quote, expiration: 1 } },
      { quote: { ...PAY_REQUEST.quote, expiration: 'never' } },
      { quote: { ...PAY_REQUEST.quote, payment: 1 } },
      { requestedAmount: undefined },
    ]) {
      expect(readOcpPayLink(true, { ...PAY_REQUEST, ...patch })).toEqual(NO_CODE);
    }
  });

  it('reads code and retryAfter of an error, and waits at most a minute', () => {
    const error = (patch: object): unknown =>
      readOcpPayLink(false, { version: 2, status: 'ERROR', code: 'RATE_LIMITED', ...patch });
    expect(error({ retryAfter: 5 })).toEqual({
      kind: 'error',
      code: 'RATE_LIMITED',
      retryAfterMs: 5_000,
    });
    expect(error({ retryAfter: 3_600 })).toMatchObject({ retryAfterMs: 60_000 });
    expect(error({ retryAfter: -1 })).toMatchObject({ retryAfterMs: null });
    expect(error({ retryAfter: '5' })).toMatchObject({ retryAfterMs: null });
    expect(error({ code: 7 })).toEqual(NO_CODE);
  });

  it('reads an error status as an error even with a complete pay request', () => {
    expect(readOcpPayLink(false, PAY_REQUEST)).toEqual(NO_CODE);
  });
});

describe('fetchOcpInvoice', () => {
  const request = {
    callback: 'https://pay.example/cb/1?shop=7',
    quoteId: 'q1',
    metadata: METADATA,
  };

  it('asks for the Lightning details, keeps the query of the callback, and returns the deadline', async () => {
    const mock = stubFetch(async () => Response.json(DETAILS));
    expect(await fetchOcpInvoice(request)).toEqual({
      kind: 'invoice',
      amount: '0.00021',
      pr: INVOICE,
      expiresAt: '2999-01-01T00:00:00.000Z',
    });
    expect(String(mock.mock.calls[0]?.[0])).toBe(
      'https://pay.example/cb/1?shop=7&version=2&quote=q1&method=Lightning&asset=BTC',
    );
    expect(mock.mock.calls[0]?.[1]).toEqual({ cache: 'no-store' });
  });

  /** The invoice with another human-readable part. */
  const withPrefix = (prefix: string): string => INVOICE.replace(/^lnbc210000n1/, prefix);

  it.each([
    ['12', withPrefix('lnbc121')],
    ['0.012', withPrefix('lnbc12m1')],
    ['0.00021', withPrefix('lnbc210u1').toUpperCase()],
    ['0.00000021', withPrefix('lnbc210n1')],
    ['0.000000000001', withPrefix('lnbc1p1')],
  ])('accepts an invoice for exactly %s BTC', async (amount, pr) => {
    stubFetch(async () => Response.json({ ...DETAILS, amount, pr }));
    expect(await fetchOcpInvoice(request)).toMatchObject({ kind: 'invoice', amount, pr });
  });

  it('refuses details that are not the requested, unexpired, mainnet invoice for the amount', async () => {
    for (const patch of [
      { version: 1 },
      { method: 'Spark' },
      { asset: 'USDT' },
      { asset: 7 },
      { expiryDate: undefined },
      { expiryDate: 'never' },
      { expiryDate: '2020-01-01T00:00:00.000Z' },
      { amount: 0.00021 },
      { amount: '2.1e-4' },
      { amount: '0.00022' },
      { pr: undefined },
      { pr: withPrefix('lnbc1') },
      { pr: withPrefix('lntb210u1') },
    ]) {
      stubFetch(async () => Response.json({ ...DETAILS, ...patch }));
      expect(await fetchOcpInvoice(request)).toEqual(NO_CODE);
    }
  });

  it('reads the description hash of an invoice that is not of our own making', async () => {
    // Two of the published examples of BOLT 11 ("… the whole list of things is hashed"), with the
    // hash before and after the payment hash. Their description is the text that is hashed.
    const description =
      'One piece of chocolate cake, one icecream cone, one pickle, one slice of swiss cheese, one slice of salami, one lollypop, one piece of cherry pie, one sausage, one cupcake, and one slice of watermelon';
    for (const pr of [
      'lnbc20m1pvjluezhp58yjmdan79s6qqdhdzgynm4zwqd5d7xmw5fk98klysy043l2ahrqspp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqfppj3a24vwu6r8ejrss3axul8rxldph2q7z9kmrgvr7xlaqm47apw3d48zm203kzcq357a4ls9al2ea73r8jcceyjtya6fu5wzzpe50zrge6ulk4nvjcpxlekvmxl6qcs9j3tz0469gq5g658y',
      'lnbc20m1pvjluezpp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqhp58yjmdan79s6qqdhdzgynm4zwqd5d7xmw5fk98klysy043l2ahrqscc6gd6ql3jrc5yzme8v4ntcewwz5cnw92tz0pc8qcuufvq7khhr8wpald05e92xw006sq94mg8v2ndf4sefvf9sygkshp5zfem29trqq2yxxz7',
    ]) {
      stubFetch(async () => Response.json({ ...DETAILS, amount: '0.02', pr }));
      expect(await fetchOcpInvoice({ ...request, metadata: description })).toMatchObject({
        kind: 'invoice',
        pr,
      });
      expect(await fetchOcpInvoice({ ...request, metadata: `${description}.` })).toEqual(NO_CODE);
    }
  });

  it('refuses an invoice that does not commit to the metadata of the pay request', async () => {
    const filler = 'q'.repeat(110);
    for (const pr of [
      // Another shop's invoice for the same amount.
      shopInvoice(21_000, '[["text/plain","Other shop"]]'),
      // No description hash at all, one of another length, a cut one, and no data part.
      `lnbc210u1${'q'.repeat(7)}pp5${'q'.repeat(52)}${filler}`,
      `lnbc210u1${'q'.repeat(7)}hqpq${filler}`,
      `lnbc210u1${'q'.repeat(7)}hp5${'q'.repeat(9)}${filler}`,
      'lnbc210u1shop',
      INVOICE.replace('pp5q', 'pp5b'),
    ]) {
      stubFetch(async () => Response.json({ ...DETAILS, pr }));
      expect(await fetchOcpInvoice(request)).toEqual(NO_CODE);
    }
  });

  it('reads the code and the wait of an error answer', async () => {
    stubFetch(async () =>
      Response.json(
        { version: 2, status: 'ERROR', code: 'TEMPORARILY_UNAVAILABLE', retryAfter: 2 },
        { status: 503 },
      ),
    );
    expect(await fetchOcpInvoice(request)).toEqual({
      kind: 'error',
      code: 'TEMPORARILY_UNAVAILABLE',
      retryAfterMs: 2_000,
    });
  });

  it('is an error without a code for an unreadable answer, a failed request, or a bad callback', async () => {
    stubFetch(async () => new Response('busy', { status: 502 }));
    expect(await fetchOcpInvoice(request)).toEqual(NO_CODE);
    stubFetch(async () => Response.json(null));
    expect(await fetchOcpInvoice(request)).toEqual(NO_CODE);
    const offline = stubFetch(async () => {
      throw new Error('offline');
    });
    expect(await fetchOcpInvoice(request)).toEqual(NO_CODE);
    offline.mockClear();
    expect(await fetchOcpInvoice({ ...request, callback: 'not a url' })).toEqual(NO_CODE);
    expect(offline).not.toHaveBeenCalled();
  });
});

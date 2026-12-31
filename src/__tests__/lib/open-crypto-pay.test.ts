import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchOcpInvoice, OCP_PAY_REQUEST_QUERY, readOcpPayLink } from '@/lib/open-crypto-pay';

const EXPIRATION = '2026-10-17T12:02:00.000Z';

const PAY_REQUEST = {
  version: 2,
  tag: 'payRequest',
  callback: 'https://pay.example/cb/1',
  quote: { id: 'q1', expiration: EXPIRATION, payment: 'p1' },
  requestedAmount: { asset: 'CHF', amount: '10' },
  methods: [
    { method: 'Lightning', available: true, assets: [{ asset: 'BTC' }] },
    { method: 'Spark', available: false, assets: [{ asset: 'BTC' }] },
    { method: 'Polygon', available: true, assets: [{ asset: 'USDT' }, { asset: 'USDC' }] },
  ],
};

const DETAILS = {
  version: 2,
  method: 'Lightning',
  asset: 'BTC',
  amount: '0.00021',
  expiryDate: '2999-01-01T00:00:00.000Z',
  pr: 'lnbc210u1shop',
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
  it('asks for version 2 without a wait', () => {
    expect(OCP_PAY_REQUEST_QUERY).toBe('version=2&timeout=0');
  });

  it('reads the price and every available method', () => {
    expect(readOcpPayLink(true, PAY_REQUEST)).toEqual({
      kind: 'request',
      request: {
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
  const request = { callback: 'https://pay.example/cb/1?shop=7', quoteId: 'q1' };

  it('asks for the Lightning details and keeps the query of the callback', async () => {
    const mock = stubFetch(async () => Response.json(DETAILS));
    expect(await fetchOcpInvoice(request)).toEqual({
      kind: 'invoice',
      amount: '0.00021',
      pr: 'lnbc210u1shop',
    });
    expect(String(mock.mock.calls[0]?.[0])).toBe(
      'https://pay.example/cb/1?shop=7&version=2&quote=q1&method=Lightning&asset=BTC',
    );
    expect(mock.mock.calls[0]?.[1]).toEqual({ cache: 'no-store' });
  });

  it.each([
    ['12', 'lnbc121shop'],
    ['0.012', 'lnbc12m1shop'],
    ['0.00021', 'LNBC210U1SHOP'],
    ['0.00000021', 'lnbc210n1shop'],
    ['0.000000000001', 'lnbc1p1shop'],
  ])('accepts an invoice for exactly %s BTC', async (amount, pr) => {
    stubFetch(async () => Response.json({ ...DETAILS, amount, pr }));
    expect(await fetchOcpInvoice(request)).toEqual({ kind: 'invoice', amount, pr });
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
      { pr: 'lnbc1shop' },
      { pr: 'lntb210u1shop' },
    ]) {
      stubFetch(async () => Response.json({ ...DETAILS, ...patch }));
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

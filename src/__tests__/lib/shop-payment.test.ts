import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchShopInvoice,
  fetchShopPayLink,
  jsonAmountText,
  openShopPayment,
  SHOP_PAYMENT_RECHECK_DELAY_MS,
  SHOP_PAYMENT_START_TIMEOUT_MS,
  type ShopPayRequest,
  waitShopPayment,
} from '@/lib/shop-payment';

const EXPIRATION = '2026-10-17T12:02:00.000Z';

/** The pay request of an open amount, as the contract's "Open amount" table writes it. */
const OPEN_AMOUNT = {
  id: 'ada',
  tag: 'payRequest',
  callback: 'https://21.gifts/lnurlp/cb/ada',
  minSendable: 21_000,
  maxSendable: 21_000,
  metadata: '[]',
  displayName: 'Ada',
  standard: 'OpenCryptoPay',
  possibleStandards: ['OpenCryptoPay'],
  displayQr: false,
  recipient: { name: 'Ada' },
  quote: { id: 'q1', expiration: EXPIRATION, payment: 'p1' },
  requestedAmount: { asset: 'BTC', amount: 0.00021 },
  transferAmounts: [
    {
      method: 'Lightning',
      minFee: 0,
      assets: [{ asset: 'BTC', amount: '0.00021' }],
      available: true,
    },
    {
      method: 'Polygon',
      minFee: 36,
      assets: [
        { asset: 'USDT', amount: '0.2' },
        { asset: 'USDC', amount: 0.21 },
      ],
      available: true,
    },
  ],
};

/** The plain Lightning pay request (LUD-06), with no shop payment. */
const PLAIN = {
  tag: 'payRequest',
  callback: 'https://21.gifts/lnurlp/ada/invoice',
  minSendable: 1_000,
  maxSendable: 100_000_000_000,
  metadata: '[["text/plain","Ada"]]',
};

const REQUEST: ShopPayRequest = {
  version: 1,
  callback: 'https://21.gifts/lnurlp/cb/ada',
  quoteId: 'q1',
  quoteExpiresAt: EXPIRATION,
  payment: 'p1',
  amountSats: 21_000,
  methods: [],
  lines: [],
};

const STABLECOINS = [{ asset: 'USDT' }, { asset: 'USDC' }];

/** The version 2 pay request of an open amount: the price once, and no amount per method. */
const OPEN_AMOUNT_V2 = {
  version: 2,
  tag: 'payRequest',
  callback: 'https://21.gifts/lnurlp/cb/ada',
  quote: { id: 'q1', expiration: EXPIRATION, payment: 'p1' },
  requestedAmount: { asset: 'BTC', amount: '0.00021' },
  methods: [{ method: 'Lightning', available: true, assets: [{ asset: 'BTC' }] }],
};

const REQUEST_V2: ShopPayRequest = {
  ...REQUEST,
  version: 2,
  methods: [{ method: 'Lightning', assets: ['BTC'] }],
};

/** A version 2 error answer. */
function errorV2(code: string, status: number, retryAfter?: number): Response {
  return Response.json(
    {
      version: 2,
      status: 'ERROR',
      code,
      reason: 'text',
      ...(retryAfter === undefined ? {} : { retryAfter }),
    },
    { status },
  );
}

/** The version 2 Lightning transaction details for 21'000 sats. */
function detailsV2(patch: object = {}): Response {
  return Response.json({
    version: 2,
    method: 'Lightning',
    asset: 'BTC',
    amount: '0.00021',
    expiryDate: '2999-01-01T00:00:00.000Z',
    pr: 'lnbc210u1shop',
    ...patch,
  });
}

function stubFetch(handler: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>) {
  const mock = vi.fn(handler);
  vi.stubGlobal('fetch', mock);
  return mock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fetchShopPayLink', () => {
  it('asks this origin for version 2 without a wait and reads a version 1 answer', async () => {
    const mock = stubFetch(async () => Response.json(OPEN_AMOUNT));
    expect(await fetchShopPayLink('a da')).toEqual({
      kind: 'payment',
      request: {
        version: 1,
        callback: 'https://21.gifts/lnurlp/cb/ada',
        quoteId: 'q1',
        quoteExpiresAt: EXPIRATION,
        payment: 'p1',
        amountSats: 21_000,
        methods: [],
        lines: [
          { method: 'Polygon', asset: 'USDT', amount: '0.2' },
          { method: 'Polygon', asset: 'USDC', amount: '0.21' },
        ],
      },
    });
    expect(mock).toHaveBeenCalledTimes(1);
    expect(mock).toHaveBeenCalledWith('/.well-known/lnurlp/a%20da?version=2&timeout=0', {
      cache: 'no-store',
    });
  });

  it('reads the price and Lightning of a version 2 pay request', async () => {
    stubFetch(async () => Response.json(OPEN_AMOUNT_V2));
    expect(await fetchShopPayLink('ada')).toEqual({ kind: 'payment', request: REQUEST_V2 });
  });

  it.each([
    ['Spark', [{ asset: 'BTC' }], ['BTC']],
    ['Ethereum', STABLECOINS, ['USDT', 'USDC']],
    ['Arbitrum', STABLECOINS, ['USDT', 'USDC']],
    ['Optimism', STABLECOINS, ['USDT', 'USDC']],
    ['Polygon', STABLECOINS, ['USDT', 'USDC']],
    ['Base', STABLECOINS, ['USDT', 'USDC']],
    ['BinanceSmartChain', STABLECOINS, ['USDT', 'USDC']],
  ])('names %s in version 2 only while it is available', async (method, assets, names) => {
    stubFetch(async () =>
      Response.json({ ...OPEN_AMOUNT_V2, methods: [{ method, available: true, assets }] }),
    );
    const available = await fetchShopPayLink('ada');
    expect(available.kind === 'payment' ? available.request.methods : null).toEqual([
      { method, assets: names },
    ]);
    stubFetch(async () =>
      Response.json({ ...OPEN_AMOUNT_V2, methods: [{ method, available: false, assets }] }),
    );
    const unavailable = await fetchShopPayLink('ada');
    expect(unavailable.kind === 'payment' ? unavailable.request.methods : null).toEqual([]);
  });

  it('leaves out methods and assets it does not name', async () => {
    stubFetch(async () =>
      Response.json({
        ...OPEN_AMOUNT_V2,
        methods: [
          { method: 'Solana', available: true, assets: STABLECOINS },
          { method: 'Polygon', available: true, assets: [{ asset: 'ZCHF' }, { asset: 'USDC' }] },
          { method: 'Base', available: true, assets: [{ asset: 'ZCHF' }] },
        ],
      }),
    );
    const link = await fetchShopPayLink('ada');
    expect(link.kind === 'payment' ? link.request.methods : null).toEqual([
      { method: 'Polygon', assets: ['USDC'] },
    ]);
  });

  it('reports a version 2 pay request without a bitcoin price, and another version, as an error', async () => {
    for (const patch of [
      { requestedAmount: { asset: 'USD', amount: '12.5' } },
      { requestedAmount: { asset: 'BTC', amount: 'much' } },
      { version: 3 },
    ]) {
      stubFetch(async () => Response.json({ ...OPEN_AMOUNT_V2, ...patch }));
      expect(await fetchShopPayLink('ada')).toEqual({ kind: 'error' });
    }
  });

  it('calls no pending payment plain, in version 2 and in the version 1 answer to timeout=0', async () => {
    stubFetch(async () => errorV2('NO_PENDING_PAYMENT', 404));
    expect(await fetchShopPayLink('ada')).toEqual({ kind: 'plain' });
    const noPending = {
      ...OPEN_AMOUNT,
      quote: undefined,
      requestedAmount: undefined,
      transferAmounts: undefined,
      status: 'ERROR',
      message: 'No pending payment found',
    };
    stubFetch(async () => Response.json(noPending, { status: 404 }));
    expect(await fetchShopPayLink('ada')).toEqual({ kind: 'plain' });
    // The same body with another status, or another 404, says nothing about a payment.
    stubFetch(async () => Response.json(noPending, { status: 503 }));
    expect(await fetchShopPayLink('ada')).toEqual({ kind: 'error' });
    stubFetch(async () => Response.json({ error: 'Not found' }, { status: 404 }));
    expect(await fetchShopPayLink('ada')).toEqual({ kind: 'error' });
  });

  it('reports every other version 2 error, with the wait it asks for', async () => {
    const cases: [Response, object][] = [
      [errorV2('TEMPORARILY_UNAVAILABLE', 503, 5), { kind: 'error', retryAfterMs: 5_000 }],
      [errorV2('RATE_LIMITED', 503, 30), { kind: 'error', retryAfterMs: 30_000 }],
      [errorV2('UNKNOWN_LINK', 404), { kind: 'error' }],
    ];
    for (const [answer, expected] of cases) {
      stubFetch(async () => answer);
      expect(await fetchShopPayLink('ada')).toEqual(expected);
    }
  });

  it('accepts OpenCryptoPay named only in possibleStandards and skips unusable entries', async () => {
    stubFetch(async () =>
      Response.json({
        ...OPEN_AMOUNT,
        standard: 'Lightning',
        transferAmounts: [
          null,
          { method: 7, assets: [] },
          { method: 'Ethereum', available: false, assets: [{ asset: 'USDT', amount: '1' }] },
          { method: 'Arbitrum', assets: 'USDT' },
          {
            method: 'Arbitrum',
            assets: [null, { asset: 1, amount: '1' }, { asset: 'USDT', amount: null }],
          },
          { method: 'Arbitrum', assets: [{ asset: 'USDT', amount: '1.5' }] },
        ],
      }),
    );
    const link = await fetchShopPayLink('ada');
    expect(link.kind === 'payment' ? link.request.lines : null).toEqual([
      { method: 'Arbitrum', asset: 'USDT', amount: '1.5' },
    ]);
  });

  it('reads a pay request without transferAmounts as Lightning only', async () => {
    stubFetch(async () => Response.json({ ...OPEN_AMOUNT, transferAmounts: undefined }));
    const link = await fetchShopPayLink('ada');
    expect(link.kind === 'payment' ? link.request.lines : null).toEqual([]);
    expect(link.kind === 'payment' ? link.request.amountSats : null).toBe(21_000);
  });

  it("reads the payment's exact sats from the Lightning entry, then from requestedAmount", async () => {
    const lightning = (assets: unknown): object => ({
      method: 'Lightning',
      minFee: 0,
      assets,
      available: true,
    });
    const cases: [object, number][] = [
      // The Lightning entry wins over requestedAmount, exactly, without a float.
      [{ transferAmounts: [lightning([{ asset: 'BTC', amount: '0.00238093' }])] }, 238_093],
      [{ transferAmounts: [lightning([{ asset: 'BTC', amount: '0.29' }])] }, 29_000_000],
      [{ transferAmounts: [lightning([{ asset: 'BTC', amount: '12' }])] }, 1_200_000_000],
      [{ transferAmounts: [lightning([{ asset: 'BTC', amount: 0.00031 }])] }, 31_000],
      [{ transferAmounts: [lightning([{ asset: 'BTC', amount: '0.00000001' }])] }, 1],
      // Entries that carry no readable bitcoin amount leave requestedAmount (21'000 sats).
      [
        {
          transferAmounts: [
            null,
            { method: 'Polygon', assets: [{ asset: 'BTC', amount: '1' }] },
            { method: 'Lightning', assets: 'BTC' },
            lightning([
              null,
              { asset: 'USDT', amount: '1' },
              { asset: 'BTC', amount: null },
              { asset: 'BTC', amount: '1e-8' },
              { asset: 'BTC', amount: '0.000000001' },
              { asset: 'BTC', amount: '-1' },
              { asset: 'BTC', amount: '0' },
              { asset: 'BTC', amount: '100000000000' },
            ]),
          ],
        },
        21_000,
      ],
      [{ transferAmounts: 'Lightning' }, 21_000],
    ];
    for (const [patch, sats] of cases) {
      stubFetch(async () => Response.json({ ...OPEN_AMOUNT, ...patch }));
      const link = await fetchShopPayLink('ada');
      expect(link.kind === 'payment' ? link.request.amountSats : null).toBe(sats);
    }
  });

  it('reads 1 to 99 sats that the JSON body writes as a number in exponent form', async () => {
    // JSON.parse turns 0.00000021 into 2.1e-7, whose String() is "2.1e-7".
    const cases: [number, number][] = [
      [1e-8, 1],
      [2.1e-7, 21],
      [9.9e-7, 99],
      [0.00021, 21_000],
    ];
    for (const [amount, sats] of cases) {
      stubFetch(async () =>
        Response.json({
          ...OPEN_AMOUNT,
          transferAmounts: [],
          requestedAmount: { asset: 'BTC', amount },
        }),
      );
      const link = await fetchShopPayLink('ada');
      expect(link.kind === 'payment' ? link.request.amountSats : null).toBe(sats);
    }
    stubFetch(async () =>
      Response.json({
        ...OPEN_AMOUNT,
        transferAmounts: [
          { method: 'Lightning', assets: [{ asset: 'BTC', amount: 2.1e-7 }] },
          {
            method: 'Polygon',
            assets: [
              { asset: 'USDT', amount: 2.1e-7 },
              { asset: 'USDC', amount: 1e-9 },
              { asset: 'DAI', amount: '2.1e-7' },
            ],
          },
        ],
      }),
    );
    const link = await fetchShopPayLink('ada');
    expect(link.kind === 'payment' ? link.request : null).toMatchObject({
      amountSats: 21,
      lines: [
        { method: 'Polygon', asset: 'USDT', amount: '0.00000021' },
        { method: 'Polygon', asset: 'DAI', amount: '2.1e-7' },
      ],
    });
  });

  it('reports a pay request without a readable bitcoin amount as an error', async () => {
    const unreadable: unknown[] = [
      { transferAmounts: [], requestedAmount: undefined },
      { transferAmounts: [], requestedAmount: { asset: 'USD', amount: 12.5 } },
      { transferAmounts: [], requestedAmount: { asset: 'BTC', amount: 1e-9 } },
      { transferAmounts: [], requestedAmount: { asset: 'BTC', amount: 0.000000021 } },
      { transferAmounts: [], requestedAmount: { asset: 'BTC', amount: -0.00021 } },
      { transferAmounts: [], requestedAmount: { asset: 'BTC', amount: 0 } },
      { transferAmounts: [], requestedAmount: null },
    ];
    for (const patch of unreadable) {
      stubFetch(async () => Response.json({ ...OPEN_AMOUNT, ...(patch as object) }));
      expect(await fetchShopPayLink('ada')).toEqual({ kind: 'error' });
    }
  });

  it('calls only a real plain Lightning pay request plain', async () => {
    stubFetch(async () => Response.json(PLAIN));
    expect(await fetchShopPayLink('ada')).toEqual({ kind: 'plain' });
    stubFetch(async () => Response.json({ ...PLAIN, minSendable: 21_000, maxSendable: 21_000 }));
    expect(await fetchShopPayLink('ada')).toEqual({ kind: 'plain' });
    stubFetch(async () => Response.json({ ...PLAIN, possibleStandards: 'OpenCryptoPay' }));
    expect(await fetchShopPayLink('ada')).toEqual({ kind: 'plain' });
  });

  it('reports any other readable body as an error, so it never counts as no open amount', async () => {
    const others: unknown[] = [
      {},
      { status: 'ERROR', reason: 'Not found' },
      { possibleStandards: 'OpenCryptoPay' },
      { ...PLAIN, tag: 'withdrawRequest' },
      { ...PLAIN, callback: 7 },
      { ...PLAIN, metadata: undefined },
      { ...PLAIN, minSendable: '1000' },
      { ...PLAIN, maxSendable: null },
      { ...PLAIN, minSendable: 1.5 },
      { ...PLAIN, maxSendable: Number.MAX_SAFE_INTEGER + 1 },
      { ...PLAIN, minSendable: 0 },
      { ...PLAIN, minSendable: 2_000, maxSendable: 1_000 },
    ];
    for (const body of others) {
      stubFetch(async () => Response.json(body));
      expect(await fetchShopPayLink('ada')).toEqual({ kind: 'error' });
    }
  });

  it('reports an error status, a non-object body, a failed request, and a broken quote', async () => {
    stubFetch(async () => new Response('busy', { status: 503 }));
    expect(await fetchShopPayLink('ada')).toEqual({ kind: 'error' });
    stubFetch(async () => Response.json(null));
    expect(await fetchShopPayLink('ada')).toEqual({ kind: 'error' });
    // JSON, but not a JSON object.
    stubFetch(async () => Response.json([]));
    expect(await fetchShopPayLink('ada')).toEqual({ kind: 'error' });
    stubFetch(async () => new Response('not json', { status: 200 }));
    expect(await fetchShopPayLink('ada')).toEqual({ kind: 'error' });
    stubFetch(async () => {
      throw new Error('offline');
    });
    expect(await fetchShopPayLink('ada')).toEqual({ kind: 'error' });
    const broken: unknown[] = [
      { callback: 1 },
      { quote: null },
      { quote: [] },
      { quote: { ...OPEN_AMOUNT.quote, id: 1 } },
      { quote: { ...OPEN_AMOUNT.quote, payment: 1 } },
      { quote: { ...OPEN_AMOUNT.quote, expiration: 1 } },
      { quote: { ...OPEN_AMOUNT.quote, expiration: 'never' } },
    ];
    for (const patch of broken) {
      stubFetch(async () => Response.json({ ...OPEN_AMOUNT, ...(patch as object) }));
      expect(await fetchShopPayLink('ada')).toEqual({ kind: 'error' });
    }
  });
});

describe('jsonAmountText', () => {
  it('writes a JSON number as exact plain decimal text and keeps a string as written', () => {
    expect(jsonAmountText(1e-8)).toBe('0.00000001');
    expect(jsonAmountText(2.1e-7)).toBe('0.00000021');
    expect(jsonAmountText(9.9e-7)).toBe('0.00000099');
    expect(jsonAmountText(0.00238093)).toBe('0.00238093');
    expect(jsonAmountText(12.5)).toBe('12.5');
    expect(jsonAmountText(12)).toBe('12');
    expect(jsonAmountText(10)).toBe('10');
    expect(jsonAmountText(0)).toBe('0');
    expect(jsonAmountText('2.1e-7')).toBe('2.1e-7');
    expect(jsonAmountText(' 12.50 ')).toBe(' 12.50 ');
  });

  it('rejects a number with more than 8 decimals, a negative or non-finite number, and other values', () => {
    for (const value of [
      1e-9,
      0.000000021,
      0.1 + 0.2,
      1e21,
      -1e-8,
      -12.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      null,
      undefined,
      true,
      {},
    ]) {
      expect(jsonAmountText(value)).toBeNull();
    }
  });
});

describe('fetchShopInvoice', () => {
  const failed = { kind: 'failed', request: REQUEST };

  it("reads the BOLT11 from the version 1 callback's Lightning detail", async () => {
    const mock = stubFetch(async () => Response.json({ pr: 'lnbc210n1shop' }));
    expect(await fetchShopInvoice('ada', REQUEST)).toEqual({
      kind: 'invoice',
      pr: 'lnbc210n1shop',
      request: REQUEST,
    });
    const url = mock.mock.calls[0]?.[0] as URL;
    expect(url.toString()).toBe(
      'https://21.gifts/lnurlp/cb/ada?quote=q1&method=Lightning&asset=BTC',
    );
    expect(mock.mock.calls[0]?.[1]).toEqual({ cache: 'no-store' });
  });

  it('fails in version 1 for an error, an empty or missing pr, a failed request, or a bad callback', async () => {
    stubFetch(async () => new Response('expired', { status: 404 }));
    expect(await fetchShopInvoice('ada', REQUEST)).toEqual(failed);
    stubFetch(async () => Response.json({ pr: '' }));
    expect(await fetchShopInvoice('ada', REQUEST)).toEqual(failed);
    stubFetch(async () => Response.json({ pr: 7 }));
    expect(await fetchShopInvoice('ada', REQUEST)).toEqual(failed);
    stubFetch(async () => Response.json(null));
    expect(await fetchShopInvoice('ada', REQUEST)).toEqual(failed);
    stubFetch(async () => {
      throw new Error('offline');
    });
    expect(await fetchShopInvoice('ada', REQUEST)).toEqual(failed);
    const mock = stubFetch(async () => Response.json({ pr: 'lnbc' }));
    const badCallback = { ...REQUEST, callback: 'not a url' };
    expect(await fetchShopInvoice('ada', badCallback)).toEqual({
      kind: 'failed',
      request: badCallback,
    });
    expect(mock).not.toHaveBeenCalled();
  });

  it('reads the version 2 invoice, and refuses one for other sats than the payment', async () => {
    const mock = stubFetch(async () => detailsV2());
    expect(await fetchShopInvoice('ada', REQUEST_V2)).toEqual({
      kind: 'invoice',
      pr: 'lnbc210u1shop',
      request: REQUEST_V2,
    });
    expect(String(mock.mock.calls[0]?.[0])).toBe(
      'https://21.gifts/lnurlp/cb/ada?version=2&quote=q1&method=Lightning&asset=BTC',
    );
    stubFetch(async () => detailsV2({ amount: '0.00022', pr: 'lnbc220u1shop' }));
    expect(await fetchShopInvoice('ada', REQUEST_V2)).toEqual({
      kind: 'failed',
      request: REQUEST_V2,
    });
  });

  it('reports Lightning as unavailable without a call when the quote does not offer it', async () => {
    const mock = stubFetch(async () => detailsV2());
    const request = { ...REQUEST_V2, methods: [{ method: 'Spark', assets: ['BTC'] }] };
    expect(await fetchShopInvoice('ada', request)).toEqual({ kind: 'unavailable', request });
    expect(mock).not.toHaveBeenCalled();
  });

  it('tells METHOD_UNAVAILABLE from every other version 2 error, and repeats none of them', async () => {
    const cases: [Response, string][] = [
      [errorV2('METHOD_UNAVAILABLE', 400), 'unavailable'],
      [errorV2('TEMPORARILY_UNAVAILABLE', 503, 5), 'failed'],
      [errorV2('RATE_LIMITED', 503, 5), 'failed'],
      [new Response('busy', { status: 502 }), 'failed'],
    ];
    for (const [answer, kind] of cases) {
      const mock = stubFetch(async () => answer);
      expect(await fetchShopInvoice('ada', REQUEST_V2)).toEqual({ kind, request: REQUEST_V2 });
      expect(mock).toHaveBeenCalledTimes(1);
    }
  });

  it.each(['QUOTE_EXPIRED', 'PAYMENT_NOT_PENDING'])(
    'reads the pay link again on %s and asks once more with the new quote',
    async (code) => {
      const answers = [
        errorV2(code, 404),
        Response.json({ ...OPEN_AMOUNT_V2, quote: { ...OPEN_AMOUNT_V2.quote, id: 'q2' } }),
        detailsV2(),
      ];
      const mock = stubFetch(async () => answers.shift() ?? Response.error());
      expect(await fetchShopInvoice('ada', REQUEST_V2)).toEqual({
        kind: 'invoice',
        pr: 'lnbc210u1shop',
        request: { ...REQUEST_V2, quoteId: 'q2' },
      });
      expect(mock.mock.calls.map(([input]) => String(input))).toEqual([
        'https://21.gifts/lnurlp/cb/ada?version=2&quote=q1&method=Lightning&asset=BTC',
        '/.well-known/lnurlp/ada?version=2&timeout=0',
        'https://21.gifts/lnurlp/cb/ada?version=2&quote=q2&method=Lightning&asset=BTC',
      ]);
    },
  );

  it('stops after a second expired quote', async () => {
    const mock = stubFetch(async (input) =>
      String(input).startsWith('/')
        ? Response.json({ ...OPEN_AMOUNT_V2, quote: { ...OPEN_AMOUNT_V2.quote, id: 'q2' } })
        : errorV2('QUOTE_EXPIRED', 404),
    );
    expect(await fetchShopInvoice('ada', REQUEST_V2)).toEqual({
      kind: 'failed',
      request: { ...REQUEST_V2, quoteId: 'q2' },
    });
    expect(mock).toHaveBeenCalledTimes(3);
  });

  it('asks for no other payment, no other sats, and nothing without a pending payment', async () => {
    for (const link of [
      () => errorV2('NO_PENDING_PAYMENT', 404),
      () =>
        Response.json({ ...OPEN_AMOUNT_V2, quote: { ...OPEN_AMOUNT_V2.quote, payment: 'p2' } }),
      () =>
        Response.json({ ...OPEN_AMOUNT_V2, requestedAmount: { asset: 'BTC', amount: '0.0003' } }),
    ]) {
      const mock = stubFetch(async (input) =>
        String(input).startsWith('/') ? link() : errorV2('PAYMENT_NOT_PENDING', 404),
      );
      expect(await fetchShopInvoice('ada', REQUEST_V2)).toEqual({
        kind: 'failed',
        request: REQUEST_V2,
      });
      expect(mock).toHaveBeenCalledTimes(2);
    }
  });
});

describe('openShopPayment', () => {
  const opened = { payment: 'p1', expiresAt: '2026-10-17T12:05:00.000Z' };
  const T0 = Date.parse('2026-10-17T12:00:00.000Z');
  const call = {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ amountSats: 21 }),
    signal: expect.any(AbortSignal),
  };
  const unavailable = (): Response =>
    Response.json(
      { error: 'Stablecoin payment is unavailable', code: 'stablecoin_unavailable' },
      { status: 503 },
    );

  /** A start that never answers until its signal aborts, as a lost request does. */
  function hang(_input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    return new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        reject(new DOMException('aborted', 'AbortError'));
      });
    });
  }

  /** Answers the start route with `starts` in turn and the pay link with `link`. */
  function stubStarts(
    starts: ((input: RequestInfo | URL, init?: RequestInit) => Promise<Response>)[],
    link: () => Promise<Response> = async () => Response.json(PLAIN),
  ) {
    let index = 0;
    return stubFetch(async (input, init) => {
      if (String(input).startsWith('/.well-known/lnurlp/')) {
        return link();
      }
      const next = starts[Math.min(index, starts.length - 1)] ?? hang;
      index += 1;
      return next(input, init);
    });
  }

  function linkReads(mock: { mock: { calls: unknown[][] } }): number {
    return mock.mock.calls.filter(([input]) => String(input).startsWith('/.well-known/lnurlp/'))
      .length;
  }

  function open(
    ambiguousAtMs: number | null = null,
    signal: AbortSignal = new AbortController().signal,
  ) {
    return openShopPayment('ada', 21, { ambiguousAtMs, signal });
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens a payment with the entered sats', async () => {
    const mock = stubFetch(async () => Response.json(opened));
    expect(
      await openShopPayment('a da', 21, {
        ambiguousAtMs: null,
        signal: new AbortController().signal,
      }),
    ).toEqual({
      start: { kind: 'opened', ...opened },
      ambiguousAtMs: null,
    });
    expect(mock).toHaveBeenCalledTimes(1);
    expect(mock).toHaveBeenCalledWith('/pay/a%20da/payment', call);
  });

  it('shows the till charge on 409 payment_open', async () => {
    stubFetch(async () =>
      Response.json({ error: 'A payment is already open', code: 'payment_open' }, { status: 409 }),
    );
    expect(await open()).toEqual({ start: { kind: 'charge' }, ambiguousAtMs: null });
  });

  it('falls back to the invoice on a first stablecoin_unavailable or any other 4xx', async () => {
    const answers = [
      unavailable(),
      Response.json({ error: 'Enter a whole number of sats' }, { status: 400 }),
      Response.json({ error: 'Not found' }, { status: 404 }),
      new Response('not json', { status: 404 }),
      // A readable 409 with another code is "another 4xx".
      Response.json({ error: 'Conflict', code: 'other' }, { status: 409 }),
      Response.json({ error: 'Conflict' }, { status: 409 }),
    ];
    for (const answer of answers) {
      const mock = stubFetch(async () => answer);
      expect(await open()).toEqual({ start: { kind: 'invoice' }, ambiguousAtMs: null });
      expect(mock).toHaveBeenCalledTimes(1);
      expect(linkReads(mock)).toBe(0);
    }
  });

  it('repeats a 409 whose body cannot be read as an unknown outcome and never mints', async () => {
    vi.useFakeTimers({ now: T0 });
    // Each could be a till's `payment_open`: minting beside it could be paid twice.
    const unreadable: (() => Response)[] = [
      () => new Response('not json', { status: 409 }),
      () => new Response(null, { status: 409 }),
      () => Response.json(null, { status: 409 }),
      () => Response.json('payment_open', { status: 409 }),
      // JSON, but not a JSON object.
      () => Response.json([], { status: 409 }),
    ];
    for (const answer of unreadable) {
      const mock = stubFetch(async () => answer());
      expect(await open()).toEqual({ start: { kind: 'failed' }, ambiguousAtMs: T0 });
      expect(mock.mock.calls).toEqual([
        ['/pay/ada/payment', call],
        ['/pay/ada/payment', call],
      ]);
      expect(linkReads(mock)).toBe(0);
    }
  });

  it('reloads the till when the repeat of an unreadable 409 answers payment_open', async () => {
    vi.useFakeTimers({ now: T0 });
    const mock = stubStarts([
      async () => new Response('<html>conflict</html>', { status: 409 }),
      async () =>
        Response.json(
          { error: 'A payment is already open', code: 'payment_open' },
          { status: 409 },
        ),
    ]);
    expect(await open()).toEqual({ start: { kind: 'charge' }, ambiguousAtMs: T0 });
    expect(mock).toHaveBeenCalledTimes(2);
    expect(linkReads(mock)).toBe(0);
    expect(mock.mock.calls.some(([input]) => String(input).includes('/invoice'))).toBe(false);
  });

  it('repeats an unknown outcome once and then reports failed from the end of the repeat', async () => {
    vi.useFakeTimers({ now: T0 });
    const unknowns: (() => Promise<Response>)[] = [
      async () => new Response('bad gateway', { status: 502 }),
      async () => new Response('not json', { status: 503 }),
      async () => Response.json({ code: 'other' }, { status: 503 }),
      async () => Response.json({ payment: '', expiresAt: opened.expiresAt }),
      async () => Response.json({ payment: 7, expiresAt: opened.expiresAt }),
      async () => Response.json({ expiresAt: opened.expiresAt }),
      async () => Response.json(null),
      async () => new Response('not json', { status: 200 }),
      async () => new Response(null, { status: 304 }),
      async () => {
        throw new Error('offline');
      },
    ];
    for (const answer of unknowns) {
      const mock = stubFetch(answer);
      expect(await open()).toEqual({ start: { kind: 'failed' }, ambiguousAtMs: T0 });
      expect(mock.mock.calls).toEqual([
        ['/pay/ada/payment', call],
        ['/pay/ada/payment', call],
      ]);
    }
  });

  it('takes a success with a payment id as that payment, also without a readable window end', async () => {
    for (const expiresAt of [undefined, 'never', 7]) {
      const mock = stubFetch(async () => Response.json({ payment: 'p1', expiresAt }));
      expect(await open()).toEqual({
        start: { kind: 'opened', payment: 'p1', expiresAt: null },
        ambiguousAtMs: null,
      });
      expect(mock).toHaveBeenCalledTimes(1);
    }
  });

  it('gives up on a hanging start after the time limit, repeats once, and keeps the end of the repeat', async () => {
    vi.useFakeTimers({ now: T0 });
    const mock = stubFetch(hang);
    const started = open();
    await vi.advanceTimersByTimeAsync(SHOP_PAYMENT_START_TIMEOUT_MS - 1);
    expect(mock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(mock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(SHOP_PAYMENT_START_TIMEOUT_MS);
    expect(await started).toEqual({
      start: { kind: 'failed' },
      ambiguousAtMs: T0 + 2 * SHOP_PAYMENT_START_TIMEOUT_MS,
    });
    expect(SHOP_PAYMENT_START_TIMEOUT_MS).toBe(15_000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('starts without AbortSignal.timeout, as on older Safari, and clears its timer', async () => {
    const original = Object.getOwnPropertyDescriptor(AbortSignal, 'timeout');
    Reflect.deleteProperty(AbortSignal, 'timeout');
    vi.useFakeTimers();
    try {
      expect('timeout' in AbortSignal).toBe(false);
      const mock = stubFetch(async () => Response.json(opened));
      expect((await open()).start).toEqual({ kind: 'opened', ...opened });
      expect(mock).toHaveBeenCalledWith(
        '/pay/ada/payment',
        expect.objectContaining({ method: 'POST' }),
      );
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      if (original !== undefined) {
        Object.defineProperty(AbortSignal, 'timeout', original);
      }
    }
  });

  it('takes a payment of the repeat and ends the ambiguous state', async () => {
    const mock = stubStarts([
      async () => new Response('timeout', { status: 504 }),
      async () => Response.json(opened),
    ]);
    expect(await open()).toEqual({ start: { kind: 'opened', ...opened }, ambiguousAtMs: null });
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it('reloads the till charge on a 409 of the repeat and keeps the ambiguous state', async () => {
    vi.useFakeTimers({ now: T0 });
    const mock = stubStarts([
      async () => {
        throw new Error('offline');
      },
      async () =>
        Response.json(
          { error: 'A payment is already open', code: 'payment_open' },
          { status: 409 },
        ),
    ]);
    expect(await open()).toEqual({ start: { kind: 'charge' }, ambiguousAtMs: T0 });
    expect(linkReads(mock)).toBe(0);
  });

  it('waits until 20 s after the end of the lost call before a refused repeat reads the pay link', async () => {
    vi.useFakeTimers({ now: T0 });
    const mock = stubStarts([hang, async () => unavailable()]);
    const started = open();
    await vi.advanceTimersByTimeAsync(SHOP_PAYMENT_START_TIMEOUT_MS);
    expect(mock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(SHOP_PAYMENT_RECHECK_DELAY_MS - 1);
    expect(linkReads(mock)).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(await started).toEqual({
      start: { kind: 'invoice' },
      ambiguousAtMs: T0 + SHOP_PAYMENT_START_TIMEOUT_MS,
    });
    expect(linkReads(mock)).toBe(1);
    expect(SHOP_PAYMENT_RECHECK_DELAY_MS).toBe(20_000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('reports failed when the pay link read after a refusal shows an open amount or fails', async () => {
    vi.useFakeTimers({ now: T0 });
    const links: (() => Promise<Response>)[] = [
      async () => Response.json(OPEN_AMOUNT),
      async () => new Response('busy', { status: 503 }),
      async () => Response.json({}),
    ];
    for (const link of links) {
      const mock = stubStarts(
        [async () => new Response('bad gateway', { status: 502 }), async () => unavailable()],
        link,
      );
      const started = open();
      await vi.advanceTimersByTimeAsync(SHOP_PAYMENT_RECHECK_DELAY_MS);
      expect(await started).toEqual({ start: { kind: 'failed' }, ambiguousAtMs: T0 });
      expect(linkReads(mock)).toBe(1);
      expect(mock.mock.calls.some(([input]) => String(input).includes('/invoice'))).toBe(false);
      vi.setSystemTime(T0);
    }
  });

  it('counts the wait of a later refused call from the stored end, for any amount', async () => {
    vi.useFakeTimers({ now: T0 });
    const refused = async (): Promise<Response> =>
      Response.json({ error: 'Enter a whole number of sats' }, { status: 400 });
    let mock = stubStarts([refused]);
    // The 20 s have passed: the pay link is read without a timer, so no clock has to move.
    expect(await open(T0 - SHOP_PAYMENT_RECHECK_DELAY_MS)).toEqual({
      start: { kind: 'invoice' },
      ambiguousAtMs: T0 - SHOP_PAYMENT_RECHECK_DELAY_MS,
    });
    expect(vi.getTimerCount()).toBe(0);
    expect(mock).toHaveBeenCalledTimes(2);
    expect(linkReads(mock)).toBe(1);

    mock = stubStarts([refused]);
    const started = openShopPayment('ada', 4_000, {
      ambiguousAtMs: T0 - 5_000,
      signal: new AbortController().signal,
    });
    await vi.advanceTimersByTimeAsync(SHOP_PAYMENT_RECHECK_DELAY_MS - 5_001);
    expect(linkReads(mock)).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect((await started).start).toEqual({ kind: 'invoice' });
    expect(mock.mock.calls[0]).toEqual([
      '/pay/ada/payment',
      { ...call, body: JSON.stringify({ amountSats: 4_000 }) },
    ]);
  });

  it('handles a later call in the ambiguous state without a repeat', async () => {
    vi.useFakeTimers({ now: T0 });
    const earlier = T0 - 60_000;
    let mock = stubStarts([
      async () =>
        Response.json(
          { error: 'A payment is already open', code: 'payment_open' },
          { status: 409 },
        ),
    ]);
    expect(await open(earlier)).toEqual({ start: { kind: 'charge' }, ambiguousAtMs: earlier });
    mock = stubStarts([async () => Response.json(opened)]);
    expect(await open(earlier)).toEqual({
      start: { kind: 'opened', ...opened },
      ambiguousAtMs: null,
    });
    mock = stubStarts([async () => new Response('bad gateway', { status: 502 })]);
    expect(await open(earlier)).toEqual({ start: { kind: 'failed' }, ambiguousAtMs: T0 });
    expect(mock).toHaveBeenCalledTimes(1);
    expect(linkReads(mock)).toBe(0);
  });

  it('stops without a repeat or a pay-link read once the signal aborts', async () => {
    vi.useFakeTimers({ now: T0 });
    // Already aborted: nothing is sent.
    let controller = new AbortController();
    controller.abort();
    let mock = stubStarts([async () => Response.json(opened)]);
    expect(await open(null, controller.signal)).toEqual({
      start: { kind: 'aborted' },
      ambiguousAtMs: null,
    });
    expect(mock).not.toHaveBeenCalled();

    // Already aborted in the ambiguous state: nothing is sent and the state stays.
    mock = stubStarts([async () => Response.json(opened)]);
    expect(await open(T0 - 5_000, controller.signal)).toEqual({
      start: { kind: 'aborted' },
      ambiguousAtMs: T0 - 5_000,
    });
    expect(mock).not.toHaveBeenCalled();

    // During the first call: no repeat, and its outcome stays unknown from the abort on.
    controller = new AbortController();
    mock = stubStarts([hang]);
    let started = open(null, controller.signal);
    await vi.advanceTimersByTimeAsync(1_000);
    controller.abort();
    expect(await started).toEqual({ start: { kind: 'aborted' }, ambiguousAtMs: T0 + 1_000 });
    expect(mock).toHaveBeenCalledTimes(1);

    // An answer that arrives after the abort is still unknown to the page.
    vi.setSystemTime(T0);
    controller = new AbortController();
    const leaving = controller;
    mock = stubStarts([
      async () => {
        vi.setSystemTime(T0 + 3_000);
        leaving.abort();
        return Response.json(opened);
      },
    ]);
    expect(await open(null, controller.signal)).toEqual({
      start: { kind: 'aborted' },
      ambiguousAtMs: T0 + 3_000,
    });

    // During the repeat: the state moves to the abort.
    vi.setSystemTime(T0);
    controller = new AbortController();
    mock = stubStarts([async () => new Response('bad gateway', { status: 502 }), hang]);
    started = open(null, controller.signal);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(mock).toHaveBeenCalledTimes(2);
    controller.abort();
    expect(await started).toEqual({ start: { kind: 'aborted' }, ambiguousAtMs: T0 + 1_000 });

    // During a call in the ambiguous state: the state moves to the abort.
    vi.setSystemTime(T0);
    controller = new AbortController();
    mock = stubStarts([hang]);
    started = open(T0 - 5_000, controller.signal);
    await vi.advanceTimersByTimeAsync(2_000);
    controller.abort();
    expect(await started).toEqual({ start: { kind: 'aborted' }, ambiguousAtMs: T0 + 2_000 });
    expect(linkReads(mock)).toBe(0);

    // During the 20 s wait: no pay-link read.
    vi.setSystemTime(T0);
    controller = new AbortController();
    mock = stubStarts([
      async () => new Response('bad gateway', { status: 502 }),
      async () => unavailable(),
    ]);
    started = open(null, controller.signal);
    await vi.advanceTimersByTimeAsync(10_000);
    controller.abort();
    expect(await started).toEqual({ start: { kind: 'aborted' }, ambiguousAtMs: T0 });
    await vi.advanceTimersByTimeAsync(SHOP_PAYMENT_RECHECK_DELAY_MS);
    expect(linkReads(mock)).toBe(0);
    expect(vi.getTimerCount()).toBe(0);

    // During the pay-link read: its answer is dropped.
    controller = new AbortController();
    const reading = controller;
    mock = stubStarts([async () => unavailable()], async () => {
      reading.abort();
      return Response.json(PLAIN);
    });
    started = open(T0 - SHOP_PAYMENT_RECHECK_DELAY_MS, controller.signal);
    await vi.advanceTimersByTimeAsync(0);
    expect(await started).toEqual({
      start: { kind: 'aborted' },
      ambiguousAtMs: T0 - SHOP_PAYMENT_RECHECK_DELAY_MS,
    });
    expect(linkReads(mock)).toBe(1);
  });
});

describe('waitShopPayment', () => {
  it('returns every payment status with its DFX status', async () => {
    const bodies = [
      { status: 'Pending', paymentStatus: 'accepted' },
      { status: 'Pending', paymentStatus: 'ended' },
      { status: 'Completed', paymentStatus: 'paid' },
      { status: 'Cancelled', paymentStatus: 'ended' },
      { status: 'Expired', paymentStatus: 'ended' },
    ];
    for (const body of bodies) {
      stubFetch(async () => Response.json({ ...body, invoiceExpiresAt: EXPIRATION }));
      expect(await waitShopPayment('p1', 'open')).toEqual(body);
    }
  });

  it('asks without since first and with the last status after', async () => {
    const mock = stubFetch(async () => Response.json({ status: 'Pending', paymentStatus: 'open' }));
    expect(await waitShopPayment('p 1', null)).toEqual({
      status: 'Pending',
      paymentStatus: 'open',
    });
    expect(mock).toHaveBeenLastCalledWith('/lnurlp/wait/p%201', { cache: 'no-store' });
    const controller = new AbortController();
    await waitShopPayment('p1', 'open', controller.signal);
    expect(mock).toHaveBeenLastCalledWith('/lnurlp/wait/p1?since=open', {
      cache: 'no-store',
      signal: controller.signal,
    });
  });

  it("reports a payment the api does not know as missing, only with the api's error body", async () => {
    const apiBody = {
      statusCode: 404,
      message: 'Not found',
      error: 'Not found',
      status: 'ERROR',
      reason: 'Not found',
    };
    stubFetch(async () => Response.json(apiBody, { status: 404 }));
    expect(await waitShopPayment('p1', 'open')).toBe('missing');
    stubFetch(async () => new Response('<!doctype html><h1>404</h1>', { status: 404 }));
    expect(await waitShopPayment('p1', 'open')).toBeNull();
    stubFetch(async () => Response.json({ error: 'Not found' }, { status: 404 }));
    expect(await waitShopPayment('p1', 'open')).toBeNull();
    stubFetch(async () => errorV2('UNKNOWN_LINK', 404));
    expect(await waitShopPayment('p1', 'open')).toBe('missing');
    stubFetch(async () => Response.json({ status: 'ERROR', reason: 'Other' }, { status: 404 }));
    expect(await waitShopPayment('p1', 'open')).toBeNull();
    stubFetch(async () => Response.json(null, { status: 404 }));
    expect(await waitShopPayment('p1', 'open')).toBeNull();
  });

  it('returns null for an error, an unknown status, a bad body, or a failed request', async () => {
    stubFetch(async () => new Response('slow down', { status: 429 }));
    expect(await waitShopPayment('p1', null)).toBeNull();
    stubFetch(async () => Response.json({ status: 'Pending', paymentStatus: 'refunding' }));
    expect(await waitShopPayment('p1', null)).toBeNull();
    stubFetch(async () => Response.json({ status: 1, paymentStatus: 'open' }));
    expect(await waitShopPayment('p1', null)).toBeNull();
    stubFetch(async () => Response.json(null));
    expect(await waitShopPayment('p1', null)).toBeNull();
    stubFetch(async () => {
      throw new Error('aborted');
    });
    expect(await waitShopPayment('p1', null)).toBeNull();
  });
});

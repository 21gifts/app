import { afterEach, describe, expect, it, vi } from 'vitest';
import { shopInvoice } from '@/__tests__/shop-invoice';
import {
  fetchShopInvoice,
  fetchShopPayLink,
  namesPayment,
  openShopPayment,
  pricesCharge,
  SHOP_PAYMENT_START_TIMEOUT_MS,
  type ShopPayRequest,
  waitShopPayment,
} from '@/lib/shop-payment';

const EXPIRATION = '2026-10-17T12:02:00.000Z';
const METADATA = '[["text/plain","Ada"]]';
const CALLBACK = 'https://21.gifts/lnurlp/cb/ada';
const INVOICE = shopInvoice(21_000, METADATA);
const INVOICE_EXPIRY = '2999-01-01T00:00:00.000Z';

const SHOP = { username: 'ada', origin: 'https://21.gifts' };

/** The pay request of an open amount: the price once, and no amount per method. */
const OPEN_AMOUNT = {
  version: 2,
  id: 'ada',
  tag: 'payRequest',
  callback: CALLBACK,
  metadata: METADATA,
  quote: { id: 'q1', expiration: EXPIRATION, payment: 'p1' },
  requestedAmount: { asset: 'BTC', amount: '0.00021' },
  methods: [{ method: 'Lightning', available: true, assets: [{ asset: 'BTC' }] }],
};

const REQUEST: ShopPayRequest = {
  callback: CALLBACK,
  metadata: METADATA,
  quoteId: 'q1',
  quoteExpiresAt: EXPIRATION,
  payment: 'p1',
  amountSats: 21_000,
  fiatPrice: null,
  methods: [{ method: 'Lightning', assets: ['BTC'] }],
};

/** The same payment priced at the till as PHP 12.00. */
const PESO_AMOUNT = {
  ...OPEN_AMOUNT,
  requestedAmount: { asset: 'PHP', amount: '12', typedAmount: '12.00' },
};
const PESO_REQUEST: ShopPayRequest = {
  ...REQUEST,
  amountSats: null,
  fiatPrice: { code: 'PHP', scaled: 1_200_000_000n },
};

const STABLECOINS = [{ asset: 'USDT' }, { asset: 'USDC' }];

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

/** The Lightning transaction details for 21'000 sats. */
function details(patch: object = {}): Response {
  return Response.json({
    version: 2,
    method: 'Lightning',
    asset: 'BTC',
    amount: '0.00021',
    expiryDate: INVOICE_EXPIRY,
    pr: INVOICE,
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
  it('asks this origin for version 2 and reads the price, the metadata, and Lightning', async () => {
    const mock = stubFetch(async () => Response.json(OPEN_AMOUNT));
    expect(await fetchShopPayLink(SHOP)).toEqual({ kind: 'payment', request: REQUEST });
    expect(mock).toHaveBeenCalledTimes(1);
    expect(mock).toHaveBeenCalledWith('/.well-known/lnurlp/ada?version=2&timeout=0', {
      cache: 'no-store',
    });
  });

  it('lets the api hold the read until a payment opens', async () => {
    const mock = stubFetch(async () => Response.json(OPEN_AMOUNT));
    await fetchShopPayLink(SHOP, true);
    expect(mock).toHaveBeenCalledWith('/.well-known/lnurlp/ada?version=2&timeout=10', {
      cache: 'no-store',
    });
  });

  it.each([
    ['another pay link', { id: 'bob' }],
    ["another shop's callback", { callback: 'https://21.gifts/lnurlp/cb/bob' }],
    ['a callback on another host', { callback: 'https://21.example/lnurlp/cb/ada' }],
    ['a callback with a query', { callback: `${CALLBACK}?to=bob` }],
  ])('reports a pay request with %s as an error', async (_name, patch) => {
    stubFetch(async () => Response.json({ ...OPEN_AMOUNT, ...patch }));
    expect(await fetchShopPayLink(SHOP)).toEqual({ kind: 'error' });
  });

  it('expects the callback of the username it asked for, encoded as in a path', async () => {
    const mock = stubFetch(async () =>
      Response.json({ ...OPEN_AMOUNT, id: 'a da', callback: 'https://21.gifts/lnurlp/cb/a%20da' }),
    );
    const link = await fetchShopPayLink({ ...SHOP, username: 'a da' });
    expect(link.kind).toBe('payment');
    expect(mock.mock.calls[0]?.[0]).toBe('/.well-known/lnurlp/a%20da?version=2&timeout=0');
  });

  it.each([
    ['Spark', [{ asset: 'BTC' }], ['BTC']],
    ['Ethereum', STABLECOINS, ['USDT', 'USDC']],
    ['Arbitrum', STABLECOINS, ['USDT', 'USDC']],
    ['Optimism', STABLECOINS, ['USDT', 'USDC']],
    ['Polygon', STABLECOINS, ['USDT', 'USDC']],
    ['Base', STABLECOINS, ['USDT', 'USDC']],
    ['BinanceSmartChain', STABLECOINS, ['USDT', 'USDC']],
  ])('names %s only while it is available', async (method, assets, names) => {
    stubFetch(async () =>
      Response.json({ ...OPEN_AMOUNT, methods: [{ method, available: true, assets }] }),
    );
    const available = await fetchShopPayLink(SHOP);
    expect(available.kind === 'payment' ? available.request.methods : null).toEqual([
      { method, assets: names },
    ]);
    stubFetch(async () =>
      Response.json({ ...OPEN_AMOUNT, methods: [{ method, available: false, assets }] }),
    );
    const unavailable = await fetchShopPayLink(SHOP);
    expect(unavailable.kind === 'payment' ? unavailable.request.methods : null).toEqual([]);
  });

  it('leaves out methods and assets it does not name', async () => {
    stubFetch(async () =>
      Response.json({
        ...OPEN_AMOUNT,
        methods: [
          { method: 'Solana', available: true, assets: STABLECOINS },
          { method: 'Polygon', available: true, assets: [{ asset: 'ZCHF' }, { asset: 'USDC' }] },
          { method: 'Base', available: true, assets: [{ asset: 'ZCHF' }] },
        ],
      }),
    );
    const link = await fetchShopPayLink(SHOP);
    expect(link.kind === 'payment' ? link.request.methods : null).toEqual([
      { method: 'Polygon', assets: ['USDC'] },
    ]);
  });

  it('reads the exact sats of the price, without a float', async () => {
    for (const [amount, sats] of [
      ['0.00238093', 238_093],
      ['0.29', 29_000_000],
      ['12', 1_200_000_000],
      ['0.00000001', 1],
    ]) {
      stubFetch(async () =>
        Response.json({ ...OPEN_AMOUNT, requestedAmount: { asset: 'BTC', amount } }),
      );
      const link = await fetchShopPayLink(SHOP);
      expect(link.kind === 'payment' ? link.request.amountSats : null).toBe(sats);
    }
  });

  it('reads a price typed in fiat at the till, which names no sats', async () => {
    stubFetch(async () => Response.json(PESO_AMOUNT));
    expect(await fetchShopPayLink(SHOP)).toEqual({ kind: 'payment', request: PESO_REQUEST });
    for (const code of ['USD', 'CHF', 'EUR']) {
      stubFetch(async () =>
        Response.json({ ...OPEN_AMOUNT, requestedAmount: { asset: code, amount: '0.5' } }),
      );
      const link = await fetchShopPayLink(SHOP);
      expect(link.kind === 'payment' ? link.request.fiatPrice : null).toEqual({
        code,
        scaled: 50_000_000n,
      });
    }
  });

  it('reports a pay request without a readable price, and another version, as an error', async () => {
    for (const patch of [
      { requestedAmount: { asset: 'GBP', amount: '12.5' } },
      { requestedAmount: { asset: 'PHP', amount: 'much' } },
      { requestedAmount: { asset: 'PHP', amount: 12 } },
      { requestedAmount: { asset: 'PHP', amount: '0' } },
      { requestedAmount: { asset: 'BTC', amount: 'much' } },
      { requestedAmount: { asset: 'BTC', amount: 0.00021 } },
      { requestedAmount: { asset: 'BTC', amount: '0' } },
      { requestedAmount: { asset: 'BTC', amount: '0.000000001' } },
      { requestedAmount: { asset: 'BTC', amount: '100000000000' } },
      { version: 1 },
      { version: undefined },
      { version: 3 },
    ]) {
      stubFetch(async () => Response.json({ ...OPEN_AMOUNT, ...patch }));
      expect(await fetchShopPayLink(SHOP)).toEqual({ kind: 'error' });
    }
  });

  it('tells no pending payment from every other error', async () => {
    const cases: [Response, object][] = [
      [errorV2('NO_PENDING_PAYMENT', 404), { kind: 'none' }],
      [errorV2('TEMPORARILY_UNAVAILABLE', 503, 5), { kind: 'error' }],
      [errorV2('RATE_LIMITED', 503, 30), { kind: 'error' }],
      [errorV2('UNKNOWN_LINK', 404), { kind: 'error' }],
      [Response.json({ error: 'Not found' }, { status: 404 }), { kind: 'error' }],
      // A plain Lightning pay request (LUD-06) says nothing about a payment.
      [
        Response.json({
          tag: 'payRequest',
          callback: 'https://21.gifts/lnurlp/ada/invoice',
          minSendable: 1_000,
          maxSendable: 100_000_000_000,
          metadata: METADATA,
        }),
        { kind: 'error' },
      ],
    ];
    for (const [answer, expected] of cases) {
      stubFetch(async () => answer);
      expect(await fetchShopPayLink(SHOP)).toEqual(expected);
    }
  });

  it('reports an unreadable body and a failed request as an error', async () => {
    for (const body of ['not json', 'null', '[]']) {
      stubFetch(async () => new Response(body, { status: 200 }));
      expect(await fetchShopPayLink(SHOP)).toEqual({ kind: 'error' });
    }
    stubFetch(async () => {
      throw new Error('offline');
    });
    expect(await fetchShopPayLink(SHOP)).toEqual({ kind: 'error' });
  });
});

describe('pricesCharge', () => {
  const charge = { amountSats: 21_000, amountCurrency: 'PHP', amount: '12.00' };

  it('compares the sats of a price in bitcoin', () => {
    expect(pricesCharge(REQUEST, charge)).toBe(true);
    expect(pricesCharge(REQUEST, { ...charge, amountSats: 21_001 })).toBe(false);
  });

  it('compares the typed currency and figure of a price in fiat, without trailing zeros', () => {
    expect(pricesCharge(PESO_REQUEST, charge)).toBe(true);
    expect(pricesCharge(PESO_REQUEST, { ...charge, amount: '12.01' })).toBe(false);
    expect(pricesCharge(PESO_REQUEST, { ...charge, amountCurrency: 'USD' })).toBe(false);
    expect(pricesCharge(PESO_REQUEST, { ...charge, amount: null })).toBe(false);
  });
});

describe('namesPayment', () => {
  it('asks for the same payment, and for the same sats when the price names them', () => {
    expect(namesPayment(REQUEST, 'p1', 21_000)).toBe(true);
    expect(namesPayment(REQUEST, 'p1', 21_001)).toBe(false);
    expect(namesPayment(REQUEST, 'p2', 21_000)).toBe(false);
    expect(namesPayment(PESO_REQUEST, 'p1', 21_000)).toBe(true);
    expect(namesPayment(PESO_REQUEST, 'p2', 21_000)).toBe(false);
  });
});

describe('fetchShopInvoice', () => {
  const CALL = `${CALLBACK}?version=2&quote=q1&method=Lightning&asset=BTC`;

  it('reads the invoice with its deadline, and refuses one for other sats than the payment', async () => {
    const mock = stubFetch(async () => details());
    expect(await fetchShopInvoice(SHOP, REQUEST, 21_000)).toEqual({
      kind: 'invoice',
      pr: INVOICE,
      expiresAt: INVOICE_EXPIRY,
      request: REQUEST,
    });
    expect(String(mock.mock.calls[0]?.[0])).toBe(CALL);
    stubFetch(async () => details({ amount: '0.00022', pr: shopInvoice(22_000, METADATA) }));
    expect(await fetchShopInvoice(SHOP, REQUEST, 21_000)).toEqual({
      kind: 'other-sats',
      request: REQUEST,
    });
  });

  it('takes the sats of a price in fiat from the invoice, also after an expired quote', async () => {
    const answers = [errorV2('QUOTE_EXPIRED', 404), Response.json(PESO_AMOUNT), details()];
    stubFetch(async () => answers.shift() ?? Response.error());
    expect(await fetchShopInvoice(SHOP, PESO_REQUEST, 21_000)).toEqual({
      kind: 'invoice',
      pr: INVOICE,
      expiresAt: INVOICE_EXPIRY,
      request: PESO_REQUEST,
    });
    stubFetch(async () => details());
    expect(await fetchShopInvoice(SHOP, PESO_REQUEST, 22_000)).toEqual({
      kind: 'other-sats',
      request: PESO_REQUEST,
    });
  });

  it("refuses another shop's invoice for the same sats", async () => {
    stubFetch(async () => details({ pr: shopInvoice(21_000, '[["text/plain","Bob"]]') }));
    expect(await fetchShopInvoice(SHOP, REQUEST, 21_000)).toEqual({
      kind: 'failed',
      request: REQUEST,
    });
  });

  it('reports Lightning as unavailable without a call when the quote does not offer it', async () => {
    const mock = stubFetch(async () => details());
    const request = { ...REQUEST, methods: [{ method: 'Spark', assets: ['BTC'] }] };
    expect(await fetchShopInvoice(SHOP, request, 21_000)).toEqual({ kind: 'unavailable', request });
    expect(mock).not.toHaveBeenCalled();
  });

  it('tells why there is no invoice, and repeats none of these calls', async () => {
    const cases: [Response, string][] = [
      [errorV2('METHOD_UNAVAILABLE', 400), 'unavailable'],
      [errorV2('TEMPORARILY_UNAVAILABLE', 503, 5), 'busy'],
      [errorV2('RATE_LIMITED', 503, 5), 'limited'],
      [errorV2('INTERNAL_ERROR', 500), 'failed'],
      [new Response('busy', { status: 502 }), 'failed'],
    ];
    for (const [answer, kind] of cases) {
      const mock = stubFetch(async () => answer);
      expect(await fetchShopInvoice(SHOP, REQUEST, 21_000)).toEqual({ kind, request: REQUEST });
      expect(mock).toHaveBeenCalledTimes(1);
    }
  });

  it.each(['QUOTE_EXPIRED', 'PAYMENT_NOT_PENDING'])(
    'reads the pay link again on %s and asks once more with the new quote',
    async (code) => {
      const answers = [
        errorV2(code, 404),
        Response.json({ ...OPEN_AMOUNT, quote: { ...OPEN_AMOUNT.quote, id: 'q2' } }),
        details(),
      ];
      const mock = stubFetch(async () => answers.shift() ?? Response.error());
      expect(await fetchShopInvoice(SHOP, REQUEST, 21_000)).toEqual({
        kind: 'invoice',
        pr: INVOICE,
        expiresAt: INVOICE_EXPIRY,
        request: { ...REQUEST, quoteId: 'q2' },
      });
      expect(mock.mock.calls.map(([input]) => String(input))).toEqual([
        CALL,
        '/.well-known/lnurlp/ada?version=2&timeout=0',
        CALL.replace('q1', 'q2'),
      ]);
    },
  );

  it('stops after a second expired quote', async () => {
    const mock = stubFetch(async (input) =>
      String(input).startsWith('/')
        ? Response.json({ ...OPEN_AMOUNT, quote: { ...OPEN_AMOUNT.quote, id: 'q2' } })
        : errorV2('QUOTE_EXPIRED', 404),
    );
    expect(await fetchShopInvoice(SHOP, REQUEST, 21_000)).toEqual({
      kind: 'expired',
      request: { ...REQUEST, quoteId: 'q2' },
    });
    expect(mock).toHaveBeenCalledTimes(3);
  });

  it('asks for no other payment, no other sats, and nothing without a pending payment', async () => {
    const links: [() => Response, string][] = [
      [() => errorV2('NO_PENDING_PAYMENT', 404), 'replaced'],
      [
        () => Response.json({ ...OPEN_AMOUNT, quote: { ...OPEN_AMOUNT.quote, payment: 'p2' } }),
        'replaced',
      ],
      [
        () =>
          Response.json({ ...OPEN_AMOUNT, requestedAmount: { asset: 'BTC', amount: '0.0003' } }),
        'replaced',
      ],
      // An unreadable pay link says nothing about the payment.
      [() => new Response('busy', { status: 502 }), 'failed'],
    ];
    for (const [link, kind] of links) {
      const mock = stubFetch(async (input) =>
        String(input).startsWith('/') ? link() : errorV2('PAYMENT_NOT_PENDING', 404),
      );
      expect(await fetchShopInvoice(SHOP, REQUEST, 21_000)).toEqual({
        kind,
        request: kind === 'replaced' ? null : REQUEST,
      });
      expect(mock).toHaveBeenCalledTimes(2);
    }
  });
});

describe('openShopPayment', () => {
  const opened = { payment: 'p1', expiresAt: '2026-10-17T12:05:00.000Z' };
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
  const paymentOpen = (): Response =>
    Response.json({ error: 'A payment is already open', code: 'payment_open' }, { status: 409 });
  const badGateway = (): Response => new Response('bad gateway', { status: 502 });

  /** A start that never answers until its signal aborts, as a lost request does. */
  function hang(_input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    return new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        reject(new DOMException('aborted', 'AbortError'));
      });
    });
  }

  type Start = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

  /** Answers the start route with `starts` in turn (the last one repeats). */
  function stubStarts(starts: Start[]) {
    let index = 0;
    return stubFetch(async (input, init) => {
      const next = starts[Math.min(index, starts.length - 1)] ?? hang;
      index += 1;
      return next(input, init);
    });
  }

  function open(ambiguous = false, signal: AbortSignal = new AbortController().signal) {
    return openShopPayment('ada', 21, { ambiguous, signal });
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens a payment with the entered sats', async () => {
    const mock = stubFetch(async () => Response.json(opened));
    expect(
      await openShopPayment('a da', 21, {
        ambiguous: false,
        signal: new AbortController().signal,
      }),
    ).toEqual({ start: { kind: 'opened', ...opened }, ambiguous: false });
    expect(mock).toHaveBeenCalledTimes(1);
    expect(mock).toHaveBeenCalledWith('/pay/a%20da/payment', call);
  });

  it('shows the till charge on 409 payment_open', async () => {
    stubFetch(async () => paymentOpen());
    expect(await open()).toEqual({ start: { kind: 'charge' }, ambiguous: false });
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
      expect(await open()).toEqual({ start: { kind: 'invoice' }, ambiguous: false });
      expect(mock).toHaveBeenCalledTimes(1);
    }
  });

  it('repeats an unknown outcome once and then reports failed', async () => {
    const unknowns: Start[] = [
      async () => badGateway(),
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
      // A 409 whose body is no JSON object could be a till's `payment_open`.
      async () => new Response('not json', { status: 409 }),
      async () => new Response(null, { status: 409 }),
      async () => Response.json(null, { status: 409 }),
      async () => Response.json('payment_open', { status: 409 }),
      async () => Response.json([], { status: 409 }),
    ];
    for (const answer of unknowns) {
      const mock = stubFetch(answer);
      expect(await open()).toEqual({ start: { kind: 'failed' }, ambiguous: true });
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
        ambiguous: false,
      });
      expect(mock).toHaveBeenCalledTimes(1);
    }
  });

  it('gives up on a hanging start after the time limit and repeats once', async () => {
    vi.useFakeTimers();
    const mock = stubFetch(hang);
    const started = open();
    await vi.advanceTimersByTimeAsync(SHOP_PAYMENT_START_TIMEOUT_MS - 1);
    expect(mock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(mock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(SHOP_PAYMENT_START_TIMEOUT_MS);
    expect(await started).toEqual({ start: { kind: 'failed' }, ambiguous: true });
    expect(SHOP_PAYMENT_START_TIMEOUT_MS).toBe(15_000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('starts without AbortSignal.timeout, as on older Safari, and clears its timer', async () => {
    const original = Object.getOwnPropertyDescriptor(AbortSignal, 'timeout');
    Reflect.deleteProperty(AbortSignal, 'timeout');
    vi.useFakeTimers();
    try {
      expect('timeout' in AbortSignal).toBe(false);
      stubFetch(async () => Response.json(opened));
      expect((await open()).start).toEqual({ kind: 'opened', ...opened });
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      if (original !== undefined) {
        Object.defineProperty(AbortSignal, 'timeout', original);
      }
    }
  });

  it('takes a payment of the repeat and ends the ambiguous state', async () => {
    const mock = stubStarts([async () => badGateway(), async () => Response.json(opened)]);
    expect(await open()).toEqual({ start: { kind: 'opened', ...opened }, ambiguous: false });
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it('reloads the till charge on a 409 of the repeat and keeps the ambiguous state', async () => {
    stubStarts([async () => badGateway(), async () => paymentOpen()]);
    expect(await open()).toEqual({ start: { kind: 'charge' }, ambiguous: true });
  });

  it('never mints on a refusal after an unknown outcome: that start may have opened a payment', async () => {
    const refusals = [
      unavailable,
      () => Response.json({ error: 'Enter a whole number of sats' }, { status: 400 }),
    ];
    for (const refusal of refusals) {
      let mock = stubStarts([async () => badGateway(), async () => refusal()]);
      expect(await open()).toEqual({ start: { kind: 'failed' }, ambiguous: true });
      expect(mock).toHaveBeenCalledTimes(2);
      // A later call starts in that state: no repeat, and still no mint.
      mock = stubStarts([async () => refusal()]);
      expect(await open(true)).toEqual({ start: { kind: 'failed' }, ambiguous: true });
      expect(mock.mock.calls).toEqual([['/pay/ada/payment', call]]);
    }
  });

  it('handles a later call in the ambiguous state without a repeat', async () => {
    stubStarts([async () => paymentOpen()]);
    expect(await open(true)).toEqual({ start: { kind: 'charge' }, ambiguous: true });
    stubStarts([async () => Response.json(opened)]);
    expect(await open(true)).toEqual({ start: { kind: 'opened', ...opened }, ambiguous: false });
    const mock = stubStarts([async () => badGateway()]);
    expect(await open(true)).toEqual({ start: { kind: 'failed' }, ambiguous: true });
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it('stops without a repeat once the signal aborts, and counts a running call as unknown', async () => {
    // Already aborted: nothing is sent and the state stays.
    const gone = new AbortController();
    gone.abort();
    let mock = stubStarts([async () => Response.json(opened)]);
    for (const ambiguous of [false, true]) {
      expect(await open(ambiguous, gone.signal)).toEqual({ start: { kind: 'aborted' }, ambiguous });
    }
    expect(mock).not.toHaveBeenCalled();

    // During the first call, and during a call whose answer then still arrives.
    const during: Start[] = [
      hang,
      () =>
        new Promise((resolve) => {
          setTimeout(() => resolve(Response.json(opened)), 20);
        }),
    ];
    for (const start of during) {
      const controller = new AbortController();
      mock = stubStarts([start]);
      const started = open(false, controller.signal);
      controller.abort();
      expect(await started).toEqual({ start: { kind: 'aborted' }, ambiguous: true });
      expect(mock).toHaveBeenCalledTimes(1);
    }

    // During the repeat.
    const controller = new AbortController();
    mock = stubStarts([async () => badGateway(), hang]);
    const started = open(false, controller.signal);
    await vi.waitFor(() => {
      expect(mock).toHaveBeenCalledTimes(2);
    });
    controller.abort();
    expect(await started).toEqual({ start: { kind: 'aborted' }, ambiguous: true });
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

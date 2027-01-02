import { afterEach, describe, expect, it, vi } from 'vitest';
import { bolt11, sparkAddress } from '@/__tests__/ocp-fixture';
import { shopInvoice } from '@/__tests__/shop-invoice';
import {
  checkOcpStatusHold,
  fetchOcpDetails,
  fetchOcpInvoice,
  fetchOcpPayRequest,
  OCP_DETAILS_WAIT_MS,
  OCP_PAY_REQUEST_HELD_QUERY,
  OCP_PAY_REQUEST_QUERY,
  OCP_PROOF_WAIT_MS,
  OCP_SCAN_WAIT_MS,
  OCP_STATUS_WAIT_MS,
  ocpPriceSats,
  readOcpPayLink,
  sendOcpProof,
  waitOcpStatus,
  type OcpPayRequest,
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

function stubFetch(handler: (init?: RequestInit) => Promise<Response>) {
  const mock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => handler(init));
  vi.stubGlobal('fetch', mock);
  return mock;
}

/** An answer that never comes; the request ends only when the wallet gives up. */
function noAnswer(init?: RequestInit): Promise<Response> {
  return new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => {
      reject(new Error('aborted'));
    });
  });
}

afterEach(() => {
  vi.useRealTimers();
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
          { method: 'Lightning', assets: ['BTC'], proofKinds: [] },
          { method: 'Polygon', assets: ['USDT', 'USDC'], proofKinds: [] },
        ],
        displayName: null,
      },
    });
  });

  it('reads the shop name, the metadata, and the proof kinds', () => {
    const spark = { method: 'Spark', available: true, assets: [{ asset: 'BTC' }] };
    expect(
      readOcpPayLink(true, {
        ...PAY_REQUEST,
        displayName: 'Ada',
        metadata: '[]',
        methods: [{ ...spark, proofKinds: ['tx', 7] }],
      }),
    ).toMatchObject({
      request: {
        displayName: 'Ada',
        metadata: '[]',
        methods: [{ method: 'Spark', assets: ['BTC'], proofKinds: ['tx'] }],
      },
    });
    expect(readOcpPayLink(true, { ...PAY_REQUEST, displayName: '' })).toMatchObject({
      request: { displayName: null },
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
    ).toEqual([{ method: 'Spark', assets: ['BTC'], proofKinds: [] }]);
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

describe('ocpPriceSats', () => {
  it.each([
    ['BTC', '0.00021', 21_000],
    ['CHF', '10', null],
    ['BTC', 0.00021, null],
    ['BTC', '0.000000001', null],
    ['BTC', '0', null],
    ['BTC', '900000000', null],
  ])('reads a price of %s %s', (priceAsset, priceAmount, sats) => {
    expect(ocpPriceSats({ priceAsset, priceAmount })).toBe(sats);
  });
});

describe('fetchOcpPayRequest', () => {
  const PAY_URL = 'https://pay.example/l?id=7&version=1';

  it('asks for version 2 and keeps the query of the link', async () => {
    const mock = stubFetch(async () => Response.json(PAY_REQUEST));
    expect(await fetchOcpPayRequest(PAY_URL)).toMatchObject({
      kind: 'request',
      request: { payment: 'p1' },
    });
    expect(String(mock.mock.calls[0]?.[0])).toBe('https://pay.example/l?id=7&version=2&timeout=0');
  });

  it('gives the error of version 2, and none for every answer that is not version 2', async () => {
    stubFetch(async () =>
      Response.json({ version: 2, status: 'ERROR', code: 'NO_PENDING_PAYMENT' }, { status: 404 }),
    );
    expect(await fetchOcpPayRequest(PAY_URL)).toMatchObject({
      kind: 'error',
      code: 'NO_PENDING_PAYMENT',
    });
    for (const answer of [
      async () => Response.json({ tag: 'payRequest', minSendable: 1 }),
      async () => new Response('<html>'),
      async () => {
        throw new Error('no CORS');
      },
    ]) {
      stubFetch(answer);
      expect(await fetchOcpPayRequest(PAY_URL)).toEqual({ kind: 'none' });
    }
  });

  it('gives up after ten seconds', async () => {
    vi.useFakeTimers();
    stubFetch(noAnswer);
    const scan = fetchOcpPayRequest(PAY_URL);
    await vi.advanceTimersByTimeAsync(OCP_SCAN_WAIT_MS);
    expect(await scan).toEqual({ kind: 'timeout' });
  });
});

const WALLET_REQUEST: OcpPayRequest = {
  id: 'shop-7',
  callback: 'https://pay.example/cb/1?shop=7',
  quoteId: 'scan',
  quoteExpiresAt: EXPIRATION,
  payment: 'p1',
  priceAsset: 'BTC',
  priceAmount: '0.00021',
  methods: [],
  displayName: 'Ada',
  metadata: METADATA,
};

const ADDRESS = sparkAddress();

const SPARK_DETAILS = {
  version: 2,
  quote: 'details',
  method: 'Spark',
  asset: 'BTC',
  amount: '0.00021',
  expiryDate: '2999-01-01T00:00:00.000Z',
  uri: `spark:${ADDRESS}?amount=0.00021`,
  proof: { url: 'https://pay.example/tx/1', accepts: ['tx'] },
  statusUrl: 'https://pay.example/status/p1',
};

function lightningDetails(patch: object = {}): object {
  return {
    version: 2,
    quote: 'details',
    method: 'Lightning',
    asset: 'BTC',
    amount: '0.00021',
    expiryDate: '2999-01-01T00:00:00.000Z',
    pr: bolt11({ sats: 21_000, issuedAt: Date.now(), metadata: METADATA }),
    ...patch,
  };
}

describe('fetchOcpDetails', () => {
  it('gives checked Spark details', async () => {
    const mock = stubFetch(async () => Response.json(SPARK_DETAILS));
    expect(await fetchOcpDetails(WALLET_REQUEST, 'Spark')).toEqual({
      kind: 'details',
      details: {
        method: 'Spark',
        quoteId: 'details',
        amountSats: 21_000,
        expiresAtMs: Date.parse('2999-01-01T00:00:00.000Z'),
        input: ADDRESS,
        proofUrl: 'https://pay.example/tx/1',
        statusUrl: 'https://pay.example/status/p1',
      },
    });
    expect(String(mock.mock.calls[0]?.[0])).toBe(
      'https://pay.example/cb/1?shop=7&version=2&quote=scan&method=Spark&asset=BTC',
    );
  });

  it('gives checked Lightning details, without a status URL when none is named', async () => {
    const details = lightningDetails({ statusUrl: null });
    stubFetch(async () => Response.json(details));
    expect(await fetchOcpDetails(WALLET_REQUEST, 'Lightning')).toMatchObject({
      kind: 'details',
      details: { amountSats: 21_000, proofUrl: null, statusUrl: null },
    });
  });

  it.each([
    ['no quote', { quote: undefined }],
    ['another method', { method: 'Lightning' }],
    ['another asset', { asset: 'USDT' }],
    ['an amount as a number', { amount: 0.00021 }],
    ['an amount below one sat', { amount: '0.000000001' }],
    ['no expiry', { expiryDate: undefined }],
    ['an expiry that has passed', { expiryDate: '2020-01-01T00:00:00.000Z' }],
    ['a status URL on another host', { statusUrl: 'https://other.example/status' }],
    ['a status URL that is none', { statusUrl: 'status' }],
    ['no URI', { uri: undefined }],
    ['a URI of another network', { uri: `bitcoin:${ADDRESS}?amount=0.00021` }],
    ['a URI for another amount', { uri: `spark:${ADDRESS}?amount=0.00022` }],
    ['a URI with two amounts', { uri: `spark:${ADDRESS}?amount=0.00021&amount=0.00021` }],
    ['a URI without an amount', { uri: `spark:${ADDRESS}?label=x` }],
    ['a regtest address', { uri: `spark:${sparkAddress({ hrp: 'sparkrt' })}?amount=0.00021` }],
    ['no proof', { proof: undefined }],
    ['a proof URL without TLS', { proof: { url: 'http://pay.example/tx/1', accepts: ['tx'] } }],
    ['a proof URL on another host', { proof: { url: 'https://x.example/tx', accepts: ['tx'] } }],
    ['a proof that takes no transfer ID', { proof: { ...SPARK_DETAILS.proof, accepts: ['hex'] } }],
  ])('refuses Spark details with %s', async (_label, patch) => {
    stubFetch(async () => Response.json({ ...SPARK_DETAILS, ...patch }));
    expect(await fetchOcpDetails(WALLET_REQUEST, 'Spark')).toEqual({ kind: 'invalid' });
  });

  it('refuses an invoice that is not the one the pay request describes', async () => {
    const issuedAt = Date.now();
    for (const pr of [
      undefined,
      bolt11({ sats: 21_001, issuedAt, metadata: METADATA }),
      bolt11({ sats: 21_000, issuedAt }),
      bolt11({ sats: 21_000, issuedAt, metadata: 'another shop' }),
      bolt11({ sats: 21_000, issuedAt: issuedAt - 120_000, metadata: METADATA, expirySeconds: 60 }),
      'lnbc210u1shop',
    ]) {
      stubFetch(async () => Response.json(lightningDetails({ pr })));
      expect(await fetchOcpDetails(WALLET_REQUEST, 'Lightning')).toEqual({ kind: 'invalid' });
    }
    stubFetch(async () => Response.json(lightningDetails()));
  });

  it('gives the code of an error answer, and no code for an answer it cannot read', async () => {
    stubFetch(async () =>
      Response.json({ version: 2, status: 'ERROR', code: 'QUOTE_EXPIRED' }, { status: 404 }),
    );
    expect(await fetchOcpDetails(WALLET_REQUEST, 'Spark')).toMatchObject({ code: 'QUOTE_EXPIRED' });
    for (const answer of [
      async () => Response.json({ pr: 'lnbc1' }),
      async () => Response.json({ code: 'PAYMENT_NOT_PENDING' }, { status: 404 }),
      async () => {
        throw new Error('offline');
      },
    ]) {
      stubFetch(answer);
      expect(await fetchOcpDetails(WALLET_REQUEST, 'Spark')).toEqual(NO_CODE);
    }
  });

  it('repeats an unanswered request once, unchanged, and then gives up', async () => {
    vi.useFakeTimers();
    let asked = 0;
    const once = stubFetch(async (init) => {
      asked += 1;
      return asked === 1 ? noAnswer(init) : Response.json(SPARK_DETAILS);
    });
    const second = fetchOcpDetails(WALLET_REQUEST, 'Spark');
    await vi.advanceTimersByTimeAsync(OCP_DETAILS_WAIT_MS);
    expect(await second).toMatchObject({ kind: 'details' });
    expect(String(once.mock.calls[1]?.[0])).toBe(String(once.mock.calls[0]?.[0]));
    const never = stubFetch(noAnswer);
    const none = fetchOcpDetails(WALLET_REQUEST, 'Spark');
    await vi.advanceTimersByTimeAsync(2 * OCP_DETAILS_WAIT_MS);
    expect(await none).toEqual({ kind: 'timeout' });
    expect(never).toHaveBeenCalledTimes(2);
  });
});

describe('sendOcpProof', () => {
  const PROOF = {
    proofUrl: 'https://pay.example/tx/1?shop=7',
    quoteId: 'details',
    transferId: 't1',
  };

  it('reports the transfer ID under the quote of the details', async () => {
    const mock = stubFetch(async () => Response.json({ version: 2, status: 'OK' }));
    expect(await sendOcpProof(PROOF)).toEqual({ kind: 'accepted' });
    expect(String(mock.mock.calls[0]?.[0])).toBe(
      'https://pay.example/tx/1?shop=7&quote=details&method=Spark&asset=BTC&tx=t1',
    );
  });

  it('reads a 4xx of version 2 as refused for good, and a 5xx of it as undecided', async () => {
    const answer = (status: number, body: object): void => {
      stubFetch(async () => Response.json(body, { status }));
    };
    answer(400, { version: 2, code: 'PROOF_REJECTED' });
    expect(await sendOcpProof(PROOF)).toEqual({ kind: 'refused', code: 'PROOF_REJECTED' });
    answer(404, { version: 2 });
    expect(await sendOcpProof(PROOF)).toEqual({ kind: 'refused', code: null });
    answer(503, { version: 2, code: 'PROOF_PENDING', retryAfter: 3 });
    expect(await sendOcpProof(PROOF)).toEqual({ kind: 'pending' });
  });

  it.each([
    ['an empty 404', 404, ''],
    ['the page of a gateway', 403, '<html></html>'],
    ['a 429 with JSON of its own', 429, '{"error":"Too many requests"}'],
    ['a 400 with a code but no version', 400, '{"code":"PROOF_REJECTED"}'],
    ['a 400 of version 1', 400, '{"version":1,"code":"PROOF_REJECTED"}'],
    ['a 408', 408, '{}'],
    ['a 502', 502, '{}'],
    ['a 200 without a version', 200, '{"status":"OK"}'],
  ])('takes %s for no answer, never for a refusal', async (_label, status, body) => {
    stubFetch(async () => new Response(body, { status }));
    expect(await sendOcpProof(PROOF)).toEqual({ kind: 'lost' });
  });

  it('tells that no answer came', async () => {
    stubFetch(async () => {
      throw new Error('offline');
    });
    expect(await sendOcpProof(PROOF)).toEqual({ kind: 'lost' });
    vi.useFakeTimers();
    stubFetch(noAnswer);
    const proof = sendOcpProof(PROOF);
    await vi.advanceTimersByTimeAsync(OCP_PROOF_WAIT_MS);
    expect(await proof).toEqual({ kind: 'lost' });
  });
});

const STATUS_URL = 'https://pay.example/status/p1';

function status(value: string): Response {
  return Response.json({ version: 2, status: value });
}

describe('checkOcpStatusHold', () => {
  it('says held once the read was open for a second, and ends that read', async () => {
    vi.useFakeTimers();
    const mock = stubFetch(noAnswer);
    const check = checkOcpStatusHold(STATUS_URL, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await check).toBe('held');
    expect(String(mock.mock.calls[0]?.[0])).toBe(`${STATUS_URL}?wait=25`);
    expect(mock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  });

  it.each([
    ['an open status at once', async () => status('Pending'), 'notHeld'],
    ['an error', async () => new Response('', { status: 502 }), 'notHeld'],
    ['an unreadable answer', async () => Response.json({ status: 'Pending' }), 'notHeld'],
    ['a final status', async () => status('Expired'), 'Expired'],
  ])('reads %s', async (_label, answer, expected) => {
    stubFetch(answer);
    expect(await checkOcpStatusHold(STATUS_URL, new AbortController().signal)).toBe(expected);
  });

  it('ends with its signal', async () => {
    stubFetch(noAnswer);
    const controller = new AbortController();
    const check = checkOcpStatusHold(STATUS_URL, controller.signal);
    controller.abort();
    expect(await check).toBe('notHeld');
  });
});

describe('waitOcpStatus', () => {
  const HOLDS = { holds: true };

  it.each(['Completed', 'Cancelled', 'Expired'])('gives the final status %s', async (final) => {
    const mock = stubFetch(async () => status(final));
    expect(await waitOcpStatus(STATUS_URL, new AbortController().signal, HOLDS)).toBe(final);
    expect(String(mock.mock.calls[0]?.[0])).toBe(`${STATUS_URL}?wait=25`);
  });

  it('asks again after an answer the provider held, and after one that never came', async () => {
    vi.useFakeTimers();
    let asked = 0;
    stubFetch((init) => {
      asked += 1;
      if (asked === 1) {
        return new Promise((resolve) => {
          setTimeout(() => {
            resolve(status('Pending'));
          }, 25_000);
        });
      }
      return asked === 2 ? noAnswer(init) : Promise.resolve(status('Completed'));
    });
    // Not known to hold: the first held answer shows that it does.
    const wait = waitOcpStatus(STATUS_URL, new AbortController().signal, { holds: false });
    await vi.advanceTimersByTimeAsync(25_000);
    expect(asked).toBe(2);
    await vi.advanceTimersByTimeAsync(OCP_STATUS_WAIT_MS + 1_000);
    expect(await wait).toBe('Completed');
    expect(asked).toBe(3);
  });

  it('stops at a first answer that was not held when the provider is not known to hold', async () => {
    const mock = stubFetch(async () => status('Pending'));
    const signal = new AbortController().signal;
    expect(await waitOcpStatus(STATUS_URL, signal, { holds: false })).toBeNull();
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a 502', async () => new Response('Bad gateway', { status: 502 })],
    ['a 503 of the shop', async () => Response.json({ version: 2 }, { status: 503 })],
    ['a 404 during a restart', async () => new Response('', { status: 404 })],
    ['an unreadable answer', async () => Response.json({ status: 'Completed' })],
    ['a held read let go at once', async () => status('Pending')],
    [
      'no connection',
      async () => {
        throw new Error('offline');
      },
    ],
  ])(
    'opens the read again by itself after %s, and learns what it missed',
    async (_label, broken) => {
      vi.useFakeTimers();
      let answer: () => Promise<Response> = broken;
      const mock = stubFetch(() => answer());
      const wait = waitOcpStatus(STATUS_URL, new AbortController().signal, HOLDS);
      // Tried at once, then after 1, 2, 4, 5, and 5 seconds.
      for (const [index, pauseMs] of [0, 1_000, 2_000, 4_000, 5_000, 5_000].entries()) {
        await vi.advanceTimersByTimeAsync(Math.max(pauseMs - 1, 0));
        expect(mock).toHaveBeenCalledTimes(index === 0 ? 1 : index);
        await vi.advanceTimersByTimeAsync(Math.min(pauseMs, 1));
        expect(mock).toHaveBeenCalledTimes(index + 1);
      }
      answer = async () => status('Completed');
      await vi.advanceTimersByTimeAsync(5_000);
      expect(await wait).toBe('Completed');
    },
  );

  it('tries again at once when the device is back online', async () => {
    vi.useFakeTimers();
    const mock = stubFetch(async () => {
      throw new Error('offline');
    });
    const wait = waitOcpStatus(STATUS_URL, new AbortController().signal, HOLDS);
    await vi.advanceTimersByTimeAsync(0);
    expect(mock).toHaveBeenCalledTimes(1);
    const online = stubFetch(async () => status('Cancelled'));
    window.dispatchEvent(new Event('online'));
    expect(await wait).toBe('Cancelled');
    expect(online).toHaveBeenCalledTimes(1);
  });

  it('tells once per break that the read stands again, and starts after a pause when told so', async () => {
    vi.useFakeTimers();
    const onReconnect = vi.fn();
    const controller = new AbortController();
    const mock = stubFetch(noAnswer);
    const wait = waitOcpStatus(STATUS_URL, controller.signal, {
      holds: true,
      failures: 2,
      onReconnect,
    });
    await vi.advanceTimersByTimeAsync(1_999);
    expect(mock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1 + 999);
    expect(onReconnect).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(onReconnect).toHaveBeenCalledTimes(1);
    controller.abort();
    expect(await wait).toBeNull();
  });

  it('needs nobody to hear of a reconnect', async () => {
    vi.useFakeTimers();
    stubFetch(noAnswer);
    const controller = new AbortController();
    const wait = waitOcpStatus(STATUS_URL, controller.signal, { holds: true, failures: 1 });
    await vi.advanceTimersByTimeAsync(2_000);
    controller.abort();
    expect(await wait).toBeNull();
  });

  it('ends with its signal, also during a pause', async () => {
    const mock = stubFetch(noAnswer);
    const controller = new AbortController();
    const wait = waitOcpStatus(STATUS_URL, controller.signal, HOLDS);
    controller.abort();
    expect(await wait).toBeNull();
    expect(await waitOcpStatus(STATUS_URL, controller.signal, HOLDS)).toBeNull();
    expect(mock).toHaveBeenCalledTimes(1);
    const paused = new AbortController();
    const pause = waitOcpStatus(STATUS_URL, paused.signal, { holds: true, failures: 1 });
    paused.abort();
    expect(await pause).toBeNull();
    expect(mock).toHaveBeenCalledTimes(1);
  });
});

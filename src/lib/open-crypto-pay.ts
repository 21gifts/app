/**
 * Reader for OpenCryptoPay version 2 (`spec/v2-draft.md` of
 * openCryptoPay/landingPage): the pay request, the error body, and the
 * Lightning transaction details. It knows no shop and no page, so every part
 * of the app that speaks version 2 can use it.
 */

/** Query of a version 2 pay request: the version, and no wait for a pending payment. */
export const OCP_PAY_REQUEST_QUERY = 'version=2&timeout=0';

/** Longest `retryAfter` that is followed (seconds). */
const MAX_RETRY_AFTER_S = 60;

/** One payment method a pay request marks as available. */
export interface OcpMethod {
  /** Registered method name, e.g. `BinanceSmartChain`. */
  method: string;
  /** Registered asset names on it, e.g. `USDT`. */
  assets: string[];
}

/** A version 2 pay request: the price and the methods, without amounts per method. */
export interface OcpPayRequest {
  /** HTTPS URL of the callback. */
  callback: string;
  /** `quote.id`, sent with the callback. */
  quoteId: string;
  /** `quote.expiration` (ISO 8601). */
  quoteExpiresAt: string;
  /** `quote.payment`: the pending payment. */
  payment: string;
  /** `requestedAmount.asset`, e.g. `BTC`. */
  priceAsset: string;
  /** `requestedAmount.amount` as the answer carries it. */
  priceAmount: unknown;
  /** The entries of `methods` whose `available` is true. */
  methods: OcpMethod[];
}

/** An error answer. */
export interface OcpError {
  /** `code` of the version 2 error body, or `null` for an answer without one. */
  code: string | null;
  /** `retryAfter` in milliseconds (at most a minute), or `null` when absent. */
  retryAfterMs: number | null;
}

/** What a version 2 pay link answered. */
export type OcpPayLink =
  { kind: 'request'; request: OcpPayRequest } | ({ kind: 'error' } & OcpError);

/** What the callback answered for Lightning. */
export type OcpInvoice =
  { kind: 'invoice'; amount: string; pr: string } | ({ kind: 'error' } & OcpError);

type JsonObject = { [key: string]: unknown };

function jsonObject(value: unknown): JsonObject | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonObject)
    : null;
}

function readError(body: JsonObject | null): { kind: 'error' } & OcpError {
  const code = body?.['code'];
  const retryAfter = body?.['retryAfter'];
  return {
    kind: 'error',
    code: typeof code === 'string' ? code : null,
    retryAfterMs:
      typeof retryAfter === 'number' && retryAfter >= 0
        ? Math.min(retryAfter, MAX_RETRY_AFTER_S) * 1000
        : null,
  };
}

function readMethods(value: unknown): OcpMethod[] {
  const entries: unknown[] = Array.isArray(value) ? value : [];
  return entries.flatMap((item) => {
    const entry = jsonObject(item);
    const method = entry?.['method'];
    const assets = entry?.['assets'];
    if (entry?.['available'] !== true || typeof method !== 'string' || !Array.isArray(assets)) {
      return [];
    }
    const names = assets
      .map((asset) => jsonObject(asset)?.['asset'])
      .filter((name): name is string => typeof name === 'string');
    return [{ method, assets: names }];
  });
}

/**
 * Read the answer of a pay link asked with `OCP_PAY_REQUEST_QUERY`.
 *
 * @param ok - Whether the HTTP status is a success.
 * @param value - The parsed JSON body.
 * @returns The pay request or the error, or `null` when the body is no version
 *   2 body (`version` is not the number 2): the provider answered in version 1
 *   or with a plain Lightning pay request.
 */
export function readOcpPayLink(ok: boolean, value: unknown): OcpPayLink | null {
  const body = jsonObject(value);
  if (body?.['version'] !== 2) {
    return null;
  }
  const callback = body['callback'];
  const quote = jsonObject(body['quote']);
  const quoteId = quote?.['id'];
  const quoteExpiresAt = quote?.['expiration'];
  const payment = quote?.['payment'];
  const price = jsonObject(body['requestedAmount']);
  const priceAsset = price?.['asset'];
  if (
    !ok ||
    body['tag'] !== 'payRequest' ||
    typeof callback !== 'string' ||
    !/^https:\/\//i.test(callback) ||
    typeof quoteId !== 'string' ||
    typeof quoteExpiresAt !== 'string' ||
    !Number.isFinite(Date.parse(quoteExpiresAt)) ||
    typeof payment !== 'string' ||
    typeof priceAsset !== 'string'
  ) {
    return readError(body);
  }
  return {
    kind: 'request',
    request: {
      callback,
      quoteId,
      quoteExpiresAt,
      payment,
      priceAsset,
      priceAmount: price?.['amount'],
      methods: readMethods(body['methods']),
    },
  };
}

/** A version 2 amount in BTC as whole pico-bitcoin, or `null` when it is none. */
function btcPico(amount: string): bigint | null {
  const match = /^(\d+)(?:\.(\d{1,12}))?$/.exec(amount);
  return match === null ? null : BigInt(`${match[1]}${(match[2] ?? '').padEnd(12, '0')}`);
}

/** Amount of a Bitcoin mainnet BOLT11 in pico-bitcoin, or `null` for any other text. */
function invoicePico(pr: string): bigint | null {
  const match = /^lnbc(\d+)([munp]?)1/.exec(pr.toLowerCase());
  if (match === null) {
    return null;
  }
  // No multiplier is whole bitcoin (12 zeros); m, u, n, and p each take three away.
  const zeros = 12 - 3 * ' munp'.indexOf(`${match[2]}`);
  return BigInt(`${match[1]}${'0'.repeat(zeros)}`);
}

function sameName(value: unknown, name: string): boolean {
  return typeof value === 'string' && value.toLowerCase() === name.toLowerCase();
}

/**
 * Ask the callback of a version 2 pay request for its Lightning invoice, and
 * check the answer as section 17.4 of the draft says: the method and asset are
 * the requested ones, the details have not expired, and `pr` is a mainnet
 * invoice for exactly `amount`. The payer's own wallet checks the invoice's
 * expiry and description when it pays.
 *
 * @param request - Callback and scan quote of the pay request.
 * @returns The amount in BTC and the BOLT11, or the error; an answer that
 *   fails a check, an unreadable answer, and a failed request are errors
 *   without a code. Never throws.
 */
export async function fetchOcpInvoice(
  request: Pick<OcpPayRequest, 'callback' | 'quoteId'>,
): Promise<OcpInvoice> {
  try {
    const url = new URL(request.callback);
    url.searchParams.set('version', '2');
    url.searchParams.set('quote', request.quoteId);
    url.searchParams.set('method', 'Lightning');
    url.searchParams.set('asset', 'BTC');
    const response = await fetch(url, { cache: 'no-store' });
    const body = jsonObject(await response.json());
    if (!response.ok || body?.['version'] !== 2) {
      return readError(body);
    }
    const { amount, expiryDate, pr } = body;
    if (
      sameName(body['method'], 'Lightning') &&
      sameName(body['asset'], 'BTC') &&
      typeof expiryDate === 'string' &&
      Date.parse(expiryDate) > Date.now() &&
      typeof amount === 'string' &&
      typeof pr === 'string'
    ) {
      const due = btcPico(amount);
      if (due !== null && due === invoicePico(pr)) {
        return { kind: 'invoice', amount, pr };
      }
    }
  } catch {
    // A failed request or an unreadable body is an error without a code.
  }
  return readError(null);
}

/**
 * The payment page's side of a shop payment (21gifts/api
 * `docs/shop-stablecoin-payment.md`, section "Payment page"): open one for an
 * entered amount, read the shop's pay link, fetch that payment's invoice, and
 * follow its status. The page never calls Orchestra and never records paid.
 */

import { scaleDecimalTo8 } from '@/lib/forum-goal';
import {
  fetchOcpInvoice,
  OCP_PAY_REQUEST_QUERY,
  type OcpMethod,
  type OcpPayRequest,
  readOcpPayLink,
} from '@/lib/open-crypto-pay';

/** The methods and assets the page names; any other one in a pay link is ignored. */
const SHOP_METHODS: ReadonlyMap<string, readonly string[]> = new Map([
  ['Lightning', ['BTC']],
  ['Spark', ['BTC']],
  ['Ethereum', ['USDT', 'USDC']],
  ['Arbitrum', ['USDT', 'USDC']],
  ['Optimism', ['USDT', 'USDC']],
  ['Polygon', ['USDT', 'USDC']],
  ['Base', ['USDT', 'USDC']],
  ['BinanceSmartChain', ['USDT', 'USDC']],
]);

/** The standard a pay link names when it carries a shop payment. */
const OPEN_CRYPTO_PAY = 'OpenCryptoPay';

/**
 * Limit of one `POST /pay/:username/payment` (ms). The api spends at most 8 s
 * on a creation, so an answer that takes longer is lost and counts as unknown.
 * Reaching the limit also aborts the request, which the api sees as a client
 * that disconnected: its creation then writes nothing, and none inserts a
 * payment more than 16 s after its request arrived.
 */
export const SHOP_PAYMENT_START_TIMEOUT_MS = 15_000;

/**
 * Time (ms) after the end of the most recent `POST /pay/:username/payment`
 * whose outcome stayed unknown before a refused call may read the pay link: by
 * then every creation the page started has inserted its payment or written
 * nothing, because none inserts more than 16 s after its request arrived.
 */
export const SHOP_PAYMENT_RECHECK_DELAY_MS = 20_000;

/** `paymentStatus` of a shop payment, as `GET /lnurlp/wait/:payment` reports it. */
export type ShopPaymentStatus = 'open' | 'accepted' | 'paid' | 'ended';

const SHOP_PAYMENT_STATUSES: readonly ShopPaymentStatus[] = ['open', 'accepted', 'paid', 'ended'];

/** One method and asset of a quote's `transferAmounts`. */
export interface ShopTransferLine {
  /** Method, e.g. `Polygon`. */
  method: string;
  /** Asset, e.g. `USDT`. */
  asset: string;
  /** Amount as the pay link writes it, e.g. `12.5`. */
  amount: string;
}

/** An OpenCryptoPay pay request for one shop payment. */
export interface ShopPayRequest {
  /** OpenCryptoPay version of the answer; its quote is used only with that version. */
  version: 1 | 2;
  /** Callback URL for the transaction details. */
  callback: string;
  /** `quote.id`. */
  quoteId: string;
  /** `quote.expiration` (ISO 8601). */
  quoteExpiresAt: string;
  /** `quote.payment`: the shop payment id. */
  payment: string;
  /**
   * Whole sats of the payment, read from this pay request: in version 2
   * `requestedAmount` (asset `BTC`); in version 1 the BTC amount of the
   * `Lightning` entry of `transferAmounts`, or `requestedAmount` when that
   * entry has none. It is the amount the BOLT11 of this payment pays.
   */
  amountSats: number;
  /** Version 2: the available methods the page names, Lightning included. Empty in version 1. */
  methods: Pick<OcpMethod, 'method' | 'assets'>[];
  /** Version 1: every method and asset of `transferAmounts` except Lightning. Empty in version 2. */
  lines: ShopTransferLine[];
}

/** What the pay link answered; `retryAfterMs` is the wait an error answer asked for. */
export type ShopPayLink =
  | { kind: 'payment'; request: ShopPayRequest }
  | { kind: 'plain' }
  | { kind: 'error'; retryAfterMs?: number };

/** One read of the callback's Lightning detail. */
type ShopInvoiceRead =
  | { kind: 'invoice'; pr: string }
  | { kind: 'unavailable' }
  | { kind: 'failed' }
  /** The quote expired or its payment is no longer pending: read the pay link again. */
  | { kind: 'expired' };

/**
 * What `fetchShopInvoice` returns, with the pay request it used last:
 * `unavailable` means that Lightning cannot pay under that request's quote.
 */
export type ShopInvoice = Exclude<ShopInvoiceRead, { kind: 'expired' }> & {
  request: ShopPayRequest;
};

/** Outcome of `POST /pay/:username/payment`. */
export type ShopPaymentStart =
  | { kind: 'opened'; payment: string; expiresAt: string | null }
  | { kind: 'charge' }
  | { kind: 'invoice' }
  | { kind: 'failed' };

/** What `openShopPayment` returns: the outcome, and the state the next call starts from. */
export interface ShopPaymentOpening {
  /**
   * The outcome; `aborted` when `signal` aborted before there was one. A call
   * still running when `signal` aborted may have opened a payment, so its
   * `ambiguousAtMs` is the time of that abort.
   */
  start: ShopPaymentStart | { kind: 'aborted' };
  /**
   * End (epoch ms) of the most recent call whose outcome stayed unknown (an
   * abort while a call was running counts as unknown), or `null` once a call
   * returned a payment or when none was unknown. Pass it to the next call for
   * the same pay link.
   */
  ambiguousAtMs: number | null;
}

/** Options of `openShopPayment`. */
export interface ShopPaymentOpenOptions {
  /** `ambiguousAtMs` of the previous call for this pay link, or `null` for none. */
  ambiguousAtMs: number | null;
  /** Aborts the requests and the wait when the page leaves the pay link. */
  signal: AbortSignal;
}

/** One answer of `GET /lnurlp/wait/:payment`. */
export interface ShopPaymentWait {
  /** DFX status: `Pending` until the payment is paid or closed. */
  status: string;
  /** The shop payment's own status. */
  paymentStatus: ShopPaymentStatus;
}

/** The named fields of a JSON object, or `null` when `value` is not one (an array is not). */
function fields<K extends string>(value: unknown): { [P in K]?: unknown } | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as { [P in K]?: unknown })
    : null;
}

type PayLinkField =
  | 'version'
  | 'standard'
  | 'possibleStandards'
  | 'callback'
  | 'quote'
  | 'requestedAmount'
  | 'transferAmounts'
  | 'tag'
  | 'minSendable'
  | 'maxSendable'
  | 'metadata';

function isOpenCryptoPay(body: { [P in PayLinkField]?: unknown }): boolean {
  if (body.standard === OPEN_CRYPTO_PAY) {
    return true;
  }
  return Array.isArray(body.possibleStandards) && body.possibleStandards.includes(OPEN_CRYPTO_PAY);
}

/** Whether the body is a LUD-06 pay request: the plain Lightning request without a shop payment. */
function isPlainPayRequest(body: { [P in PayLinkField]?: unknown }): boolean {
  const { minSendable, maxSendable } = body;
  return (
    body.tag === 'payRequest' &&
    typeof body.callback === 'string' &&
    typeof body.metadata === 'string' &&
    typeof minSendable === 'number' &&
    typeof maxSendable === 'number' &&
    Number.isSafeInteger(minSendable) &&
    Number.isSafeInteger(maxSendable) &&
    minSendable > 0 &&
    minSendable <= maxSendable
  );
}

/**
 * Text of an amount from a pay link's JSON. A string stays exactly as written.
 * A JSON number (the contract writes `requestedAmount.amount` as one, and
 * `JSON.parse` turns `0.00000021` into `2.1e-7`) becomes plain decimal text
 * without an exponent and without trailing zeros (`2.1e-7` → `0.00000021`,
 * `12.5` → `12.5`, `12` → `12`), but only when it is finite, not negative,
 * and has at most 8 decimals, so the text is exactly the number.
 *
 * @param value - `amount` field as parsed from the JSON body.
 * @returns The text, or `null` for any other value or number.
 */
export function jsonAmountText(value: unknown): string | null {
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return null;
  }
  const fixed = value.toFixed(8);
  if (!/^\d+\.\d{8}$/.test(fixed) || Number(fixed) !== value) {
    return null;
  }
  return fixed.replace(/\.?0+$/, '');
}

function transferLines(value: unknown): ShopTransferLine[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const lines: ShopTransferLine[] = [];
  for (const item of value) {
    const entry = fields<'method' | 'available' | 'assets'>(item);
    if (
      entry === null ||
      typeof entry.method !== 'string' ||
      entry.method === 'Lightning' ||
      entry.available === false ||
      !Array.isArray(entry.assets)
    ) {
      continue;
    }
    for (const assetItem of entry.assets) {
      const asset = fields<'asset' | 'amount'>(assetItem);
      const amount = asset === null ? null : jsonAmountText(asset.amount);
      if (asset !== null && typeof asset.asset === 'string' && amount !== null) {
        lines.push({ method: entry.method, asset: asset.asset, amount });
      }
    }
  }
  return lines;
}

/**
 * Whole sats of a BTC amount as the pay link writes it (`0.00238093`, `12`,
 * or the JSON number `2.1e-7`), exact through `jsonAmountText` and
 * `scaleDecimalTo8`; `null` for any other value, a string in exponent form,
 * zero, or more than a safe integer.
 */
function btcAmountSats(value: unknown): number | null {
  const text = jsonAmountText(value);
  if (text === null) {
    return null;
  }
  const sats = scaleDecimalTo8(text);
  if (sats === null || sats < 1n || sats > BigInt(Number.MAX_SAFE_INTEGER)) {
    return null;
  }
  return Number(sats);
}

/**
 * Sats of the pay request: the BTC amount of its `Lightning` entry of
 * `transferAmounts`, or `requestedAmount` when that entry has no readable one.
 */
function payRequestSats(body: { [P in PayLinkField]?: unknown }): number | null {
  const entries: unknown[] = Array.isArray(body.transferAmounts) ? body.transferAmounts : [];
  for (const item of entries) {
    const entry = fields<'method' | 'assets'>(item);
    if (entry?.method !== 'Lightning' || !Array.isArray(entry.assets)) {
      continue;
    }
    for (const assetItem of entry.assets) {
      const asset = fields<'asset' | 'amount'>(assetItem);
      const sats = asset?.asset === 'BTC' ? btcAmountSats(asset.amount) : null;
      if (sats !== null) {
        return sats;
      }
    }
  }
  const requested = fields<'asset' | 'amount'>(body.requestedAmount);
  return requested?.asset === 'BTC' ? btcAmountSats(requested.amount) : null;
}

function readPayRequest(body: { [P in PayLinkField]?: unknown }): ShopPayRequest | null {
  const quote = fields<'id' | 'payment' | 'expiration'>(body.quote);
  if (
    typeof body.callback !== 'string' ||
    quote === null ||
    typeof quote.id !== 'string' ||
    typeof quote.payment !== 'string' ||
    typeof quote.expiration !== 'string' ||
    !Number.isFinite(Date.parse(quote.expiration))
  ) {
    return null;
  }
  const amountSats = payRequestSats(body);
  if (amountSats === null) {
    return null;
  }
  return {
    version: 1,
    callback: body.callback,
    quoteId: quote.id,
    quoteExpiresAt: quote.expiration,
    payment: quote.payment,
    amountSats,
    methods: [],
    lines: transferLines(body.transferAmounts),
  };
}

/** The shop payment of a version 2 pay request, or `null` without a readable bitcoin price. */
function shopPayRequest(request: OcpPayRequest): ShopPayRequest | null {
  const amountSats = request.priceAsset === 'BTC' ? btcAmountSats(request.priceAmount) : null;
  if (amountSats === null) {
    return null;
  }
  const methods = request.methods.flatMap(({ method, assets }) => {
    const known = SHOP_METHODS.get(method);
    const named = known === undefined ? [] : assets.filter((asset) => known.includes(asset));
    return named.length === 0 ? [] : [{ method, assets: named }];
  });
  return {
    version: 2,
    callback: request.callback,
    quoteId: request.quoteId,
    quoteExpiresAt: request.quoteExpiresAt,
    payment: request.payment,
    amountSats,
    methods,
    lines: [],
  };
}

/**
 * Fetch the shop's pay link on this site's origin as OpenCryptoPay version 2
 * (`?version=2&timeout=0`), and read whether it carries a shop payment. An api
 * that ignores `version` answers in version 1 or with the plain Lightning pay
 * request, and both are read as they are.
 *
 * @param username - The shop's username.
 * @returns `payment` with the OpenCryptoPay pay request; `plain` when no shop
 *   payment is open: the version 2 error `NO_PENDING_PAYMENT`, the version 1
 *   404 for it (an OpenCryptoPay body), or the plain Lightning pay request
 *   (`tag` `payRequest`, a `callback`, whole `minSendable` above 0 and
 *   `maxSendable` not below it, and `metadata`); or `error` for any other
 *   error answer (with the wait it asked for), a failed request, an unreadable
 *   body, any other body, or an OpenCryptoPay body without a usable quote or
 *   without a readable bitcoin amount.
 */
export async function fetchShopPayLink(username: string): Promise<ShopPayLink> {
  try {
    const response = await fetch(
      `/.well-known/lnurlp/${encodeURIComponent(username)}?${OCP_PAY_REQUEST_QUERY}`,
      { cache: 'no-store' },
    );
    const body = fields<PayLinkField>(await response.json());
    const answer = readOcpPayLink(response.ok, body);
    if (answer?.kind === 'error') {
      if (answer.code === 'NO_PENDING_PAYMENT') {
        return { kind: 'plain' };
      }
      return answer.retryAfterMs === null
        ? { kind: 'error' }
        : { kind: 'error', retryAfterMs: answer.retryAfterMs };
    }
    if (answer !== null) {
      const request = shopPayRequest(answer.request);
      return request === null ? { kind: 'error' } : { kind: 'payment', request };
    }
    // Without `version` the api answered in version 1; any other version is not read.
    if (body === null || body.version !== undefined) {
      return { kind: 'error' };
    }
    if (!response.ok) {
      return response.status === 404 && isOpenCryptoPay(body)
        ? { kind: 'plain' }
        : { kind: 'error' };
    }
    if (!isOpenCryptoPay(body)) {
      return isPlainPayRequest(body) ? { kind: 'plain' } : { kind: 'error' };
    }
    const request = readPayRequest(body);
    return request === null ? { kind: 'error' } : { kind: 'payment', request };
  } catch {
    return { kind: 'error' };
  }
}

/** Codes of the callback after which the pay request is fetched again. */
const EXPIRED_CODES: readonly (string | null)[] = ['QUOTE_EXPIRED', 'PAYMENT_NOT_PENDING'];

/** One read of the Lightning detail; a version 2 invoice must be for the payment's sats. */
async function readInvoice(request: ShopPayRequest): Promise<ShopInvoiceRead> {
  if (request.version === 1) {
    const pr = await readInvoiceVersion1(request);
    return pr === null ? { kind: 'failed' } : { kind: 'invoice', pr };
  }
  if (!request.methods.some(({ method }) => method === 'Lightning')) {
    return { kind: 'unavailable' };
  }
  const answer = await fetchOcpInvoice(request);
  if (answer.kind === 'invoice') {
    return btcAmountSats(answer.amount) === request.amountSats
      ? { kind: 'invoice', pr: answer.pr }
      : { kind: 'failed' };
  }
  if (answer.code === 'METHOD_UNAVAILABLE') {
    return { kind: 'unavailable' };
  }
  return { kind: EXPIRED_CODES.includes(answer.code) ? 'expired' : 'failed' };
}

/**
 * Fetch the BOLT11 of a shop payment from the callback's Lightning detail, in
 * the version of the pay request. Never mints. When the version 2 callback
 * says that the quote expired or its payment is no longer pending, the pay
 * link is read again and, while it still names this payment for these sats,
 * the callback is asked once more with the new quote.
 *
 * @param username - The shop's username.
 * @param request - The pay request whose current quote names the payment.
 * @returns `invoice` with the BOLT11, `unavailable` when Lightning cannot pay
 *   under this quote, or `failed` when the invoice could not be read (also
 *   while the api is temporarily unavailable or limits the rate); each with the
 *   pay request used last. Never throws.
 */
export async function fetchShopInvoice(
  username: string,
  request: ShopPayRequest,
): Promise<ShopInvoice> {
  const first = await readInvoice(request);
  if (first.kind !== 'expired') {
    return { ...first, request };
  }
  const link = await fetchShopPayLink(username);
  if (
    link.kind !== 'payment' ||
    link.request.payment !== request.payment ||
    link.request.amountSats !== request.amountSats
  ) {
    return { kind: 'failed', request };
  }
  const second = await readInvoice(link.request);
  return second.kind === 'expired'
    ? { kind: 'failed', request: link.request }
    : { ...second, request: link.request };
}

/** The version 1 Lightning detail (`<callback>?quote=<id>&method=Lightning&asset=BTC`). */
async function readInvoiceVersion1(request: ShopPayRequest): Promise<string | null> {
  try {
    const url = new URL(request.callback);
    url.searchParams.set('quote', request.quoteId);
    url.searchParams.set('method', 'Lightning');
    url.searchParams.set('asset', 'BTC');
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) {
      return null;
    }
    const body = fields<'pr'>(await response.json());
    return body !== null && typeof body.pr === 'string' && body.pr !== '' ? body.pr : null;
  } catch {
    return null;
  }
}

/**
 * The fields of an error body, or `null` when the body cannot be read: it is
 * not JSON or not a JSON object.
 */
async function errorBody(response: Response): Promise<{ code?: unknown } | null> {
  try {
    return fields<'code'>(await response.json());
  } catch {
    return null;
  }
}

/**
 * One answer of `POST /pay/:username/payment`: a payment, a pending till charge,
 * `refused` (503 `stablecoin_unavailable` or another 4xx, a 409 only with a
 * readable body of another code: no payment was opened), `unknown` when its
 * outcome cannot be known, `aborted` when the
 * page had left before the call was sent, or `left` with the time the page left
 * while the call was running (a payment may have been opened).
 */
type ShopPaymentAttempt =
  | { kind: 'opened'; payment: string; expiresAt: string | null }
  | { kind: 'charge' }
  | 'refused'
  | 'unknown'
  | 'aborted'
  | { kind: 'left'; atMs: number };

/** One `POST /pay/:username/payment`, until its time limit or until `signal` aborts. */
async function attemptShopPayment(
  username: string,
  amountSats: number,
  signal: AbortSignal,
): Promise<ShopPaymentAttempt> {
  if (signal.aborted) {
    return 'aborted';
  }
  // A timer, not `AbortSignal.timeout`, which older Safari versions do not have.
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, SHOP_PAYMENT_START_TIMEOUT_MS);
  let leftAtMs = 0;
  const leave = (): void => {
    leftAtMs = Date.now();
    controller.abort();
  };
  signal.addEventListener('abort', leave);
  try {
    const attempt = await readShopPaymentStart(username, amountSats, controller.signal);
    // Whatever the call answered, the page no longer acts on it: its outcome stays unknown.
    return signal.aborted ? { kind: 'left', atMs: leftAtMs } : attempt;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', leave);
  }
}

/** The request and the reading of one `POST /pay/:username/payment`, until `signal` aborts. */
async function readShopPaymentStart(
  username: string,
  amountSats: number,
  signal: AbortSignal,
): Promise<Exclude<ShopPaymentAttempt, 'aborted' | { kind: 'left' }>> {
  let response: Response;
  try {
    response = await fetch(`/pay/${encodeURIComponent(username)}/payment`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ amountSats }),
      signal,
    });
  } catch {
    return 'unknown';
  }
  if (response.ok) {
    try {
      const body = fields<'payment' | 'expiresAt'>(await response.json());
      if (body !== null && typeof body.payment === 'string' && body.payment !== '') {
        // The id is that payment; repeating the call would replace it.
        const expiresAt =
          typeof body.expiresAt === 'string' && Number.isFinite(Date.parse(body.expiresAt))
            ? body.expiresAt
            : null;
        return { kind: 'opened', payment: body.payment, expiresAt };
      }
    } catch {
      // An unreadable success leaves open whether a payment was opened.
    }
    return 'unknown';
  }
  if (response.status === 409) {
    const error = await errorBody(response);
    if (error === null) {
      // An unreadable 409 may be `payment_open`, a till's open payment: never mint beside it.
      return 'unknown';
    }
    // A readable 409 with another code is "another 4xx".
    return error.code === 'payment_open' ? { kind: 'charge' } : 'refused';
  }
  if (response.status >= 400 && response.status < 500) {
    return 'refused';
  }
  if (response.status === 503 && (await errorBody(response))?.code === 'stablecoin_unavailable') {
    return 'refused';
  }
  return 'unknown';
}

/** Resolves after `ms`, or at once when `signal` aborts. */
function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = (): void => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done);
  });
}

/**
 * Open a shop payment for an amount the payer entered
 * (`POST /pay/:username/payment`), as the contract's "Payment page" says.
 *
 * A failed request, a request that reaches `SHOP_PAYMENT_START_TIMEOUT_MS`, a
 * success without a usable payment id, a 409 whose body is not a JSON object
 * (it may be a till's `payment_open`), or a 5xx other than
 * `stablecoin_unavailable` leaves open whether a payment was opened. The first
 * such outcome is repeated once with the same body; a new payer amount
 * replaces any payment the lost answer opened. From then on, until a call
 * returns a payment, the page is in the ambiguous state (`ambiguousAtMs` set),
 * and this call and every later one, for any amount, are handled as follows:
 * a payment ends the state; a 409 `payment_open` is `charge`; a 503
 * `stablecoin_unavailable` or another 4xx reads the pay link once at least
 * `SHOP_PAYMENT_RECHECK_DELAY_MS` have passed since `ambiguousAtMs`, and only
 * the plain Lightning request (no open amount) is `invoice`, while a pay
 * request or a failed read is `failed`; another unknown outcome moves
 * `ambiguousAtMs` to its end and is `failed`. An abort repeats nothing and
 * reads no pay link; an abort while a call is running leaves its outcome
 * unknown, so `ambiguousAtMs` moves to the time of that abort.
 *
 * @param username - The shop's username.
 * @param amountSats - Whole sats the payer entered.
 * @param options - The previous call's `ambiguousAtMs` and the page's abort signal.
 * @returns The outcome and the `ambiguousAtMs` for the next call. `opened` has
 *   the payment id and its window end (`null` when the answer had no readable
 *   `expiresAt`); `charge` means a till charge is pending (reload it);
 *   `invoice` means mint with `POST /pay/:username/invoice`; `failed` means
 *   show the start error and mint nothing; `aborted` means the page left.
 */
export async function openShopPayment(
  username: string,
  amountSats: number,
  options: ShopPaymentOpenOptions,
): Promise<ShopPaymentOpening> {
  const { signal } = options;
  let ambiguousAtMs = options.ambiguousAtMs;
  let attempt = await attemptShopPayment(username, amountSats, signal);
  if (ambiguousAtMs === null) {
    if (attempt === 'aborted') {
      return { start: { kind: 'aborted' }, ambiguousAtMs };
    }
    if (typeof attempt === 'object' && attempt.kind === 'left') {
      return { start: { kind: 'aborted' }, ambiguousAtMs: attempt.atMs };
    }
    if (attempt === 'refused') {
      return { start: { kind: 'invoice' }, ambiguousAtMs };
    }
    if (attempt !== 'unknown') {
      return { start: attempt, ambiguousAtMs };
    }
    ambiguousAtMs = Date.now();
    attempt = await attemptShopPayment(username, amountSats, signal);
  }
  if (attempt === 'aborted') {
    return { start: { kind: 'aborted' }, ambiguousAtMs };
  }
  if (typeof attempt === 'object' && attempt.kind === 'left') {
    return { start: { kind: 'aborted' }, ambiguousAtMs: attempt.atMs };
  }
  if (attempt === 'unknown') {
    return { start: { kind: 'failed' }, ambiguousAtMs: Date.now() };
  }
  if (attempt !== 'refused') {
    // A payment ends the ambiguous state; a pending till charge leaves it as it is.
    return { start: attempt, ambiguousAtMs: attempt.kind === 'opened' ? null : ambiguousAtMs };
  }
  const waitMs = ambiguousAtMs + SHOP_PAYMENT_RECHECK_DELAY_MS - Date.now();
  if (waitMs > 0) {
    // Once the 20 s have passed the pay link is read at once, without a timer.
    await pause(waitMs, signal);
  }
  if (signal.aborted) {
    return { start: { kind: 'aborted' }, ambiguousAtMs };
  }
  const link = await fetchShopPayLink(username);
  if (signal.aborted) {
    return { start: { kind: 'aborted' }, ambiguousAtMs };
  }
  return { start: { kind: link.kind === 'plain' ? 'invoice' : 'failed' }, ambiguousAtMs };
}

/**
 * Ask `GET /lnurlp/wait/:payment` for a shop payment's status. With `since`,
 * the api waits while the status still equals it.
 *
 * @param payment - Shop payment id.
 * @param since - The last `paymentStatus` seen, or `null` for the first call.
 * @param signal - Aborts the request when the page leaves the payment.
 * @returns The status; `missing` for a 404 with the api's error body
 *   (`status` `ERROR` with `reason` `Not found`, or the OpenCryptoPay version 2
 *   `code` `UNKNOWN_LINK`), when the api does not know this payment; `null` for
 *   any other 404 or error status, a failed request, or an unreadable answer.
 */
export async function waitShopPayment(
  payment: string,
  since: ShopPaymentStatus | null,
  signal?: AbortSignal,
): Promise<ShopPaymentWait | 'missing' | null> {
  const query = since === null ? '' : `?since=${since}`;
  try {
    const response = await fetch(`/lnurlp/wait/${encodeURIComponent(payment)}${query}`, {
      cache: 'no-store',
      ...(signal === undefined ? {} : { signal }),
    });
    if (response.status === 404) {
      // Only the api's own error body says it does not know the payment; another 404
      // (for example a page that did not reach the api) is read again.
      const error = fields<'status' | 'reason' | 'code'>(await response.json());
      return error?.status === 'ERROR' &&
        (error.reason === 'Not found' || error.code === 'UNKNOWN_LINK')
        ? 'missing'
        : null;
    }
    if (!response.ok) {
      return null;
    }
    const body = fields<'status' | 'paymentStatus'>(await response.json());
    if (
      body === null ||
      typeof body.status !== 'string' ||
      !SHOP_PAYMENT_STATUSES.includes(body.paymentStatus as ShopPaymentStatus)
    ) {
      return null;
    }
    return { status: body.status, paymentStatus: body.paymentStatus as ShopPaymentStatus };
  } catch {
    return null;
  }
}

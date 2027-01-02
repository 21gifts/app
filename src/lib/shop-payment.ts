/**
 * The payment page's side of a shop payment (21gifts/api
 * `docs/shop-stablecoin-payment.md`, section "Payment page"): open one for an
 * entered amount, read the shop's pay link, fetch that payment's invoice, and
 * follow its status. The page never calls Orchestra and never records paid.
 */

import { scaleDecimalTo8 } from '@/lib/forum-goal';
import {
  fetchOcpInvoice,
  OCP_PAY_REQUEST_HELD_QUERY,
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

/**
 * Limit of one `POST /pay/:username/payment` (ms). The api spends at most 8 s
 * on a creation, so an answer that takes longer is lost and counts as unknown.
 * Reaching the limit also aborts the request, which the api sees as a client
 * that disconnected.
 */
export const SHOP_PAYMENT_START_TIMEOUT_MS = 15_000;

/** `paymentStatus` of a shop payment, as `GET /lnurlp/wait/:payment` reports it. */
export type ShopPaymentStatus = 'open' | 'accepted' | 'paid' | 'ended';

const SHOP_PAYMENT_STATUSES: readonly ShopPaymentStatus[] = ['open', 'accepted', 'paid', 'ended'];

/** The shop whose pay link the page shows; every pay request must belong to it. */
export interface ShopPayTarget {
  /** The shop's username. */
  username: string;
  /** Origin of the pay link (`https://21.gifts`), on which its callback must be too. */
  origin: string;
}

/** An OpenCryptoPay version 2 pay request for one shop payment. */
export interface ShopPayRequest {
  /** Callback URL for the transaction details. */
  callback: string;
  /** The string the payment's BOLT11 commits to. */
  metadata: string;
  /** `quote.id`. */
  quoteId: string;
  /** `quote.expiration` (ISO 8601): the end of the payment's window. */
  quoteExpiresAt: string;
  /** `quote.payment`: the shop payment id. */
  payment: string;
  /**
   * Whole sats of the payment, read from `requestedAmount` in `BTC`. `null` for
   * a price in fiat: then only the Lightning detail tells the sats.
   */
  amountSats: number | null;
  /**
   * The price in fiat as it was typed at the till, scaled by `scaleDecimalTo8`;
   * `null` for a price in `BTC`.
   */
  fiatPrice: { code: string; scaled: bigint } | null;
  /** The available methods the page names, Lightning included. */
  methods: OcpMethod[];
}

/**
 * What the pay link answered. `none` says only that no payment can be scanned
 * now: a till's payment can still be opening, or be accepted but not settled,
 * so it never allows a mint for a charge.
 */
export type ShopPayLink =
  { kind: 'payment'; request: ShopPayRequest } | { kind: 'none' } | { kind: 'error' };

/** One read of the callback's Lightning detail. */
type ShopInvoiceRead =
  /** The BOLT11, and the time (ISO 8601) from which it must not be used any more. */
  | { kind: 'invoice'; pr: string; expiresAt: string }
  | { kind: 'unavailable' }
  | { kind: 'failed' }
  /** `TEMPORARILY_UNAVAILABLE`: the api may already have seen a payment, so it names no invoice. */
  | { kind: 'busy' }
  /** `RATE_LIMITED`: too many requests. */
  | { kind: 'limited' }
  /** The callback answered an invoice for other sats than the page shows. */
  | { kind: 'other-sats' }
  /** The quote expired or its payment is no longer pending. */
  | { kind: 'expired' };

/**
 * What `fetchShopInvoice` returns, with the pay request it used last:
 * `unavailable` means that Lightning cannot pay under that request's quote,
 * and `expired` that the payment gets no invoice any more, also not under the
 * quote of a pay link that was read again. `replaced` means that the pay link
 * no longer names this payment: no pay request stands for it any more, and the
 * shop's sticker leads to another payment or to none.
 */
export type ShopInvoice =
  (ShopInvoiceRead & { request: ShopPayRequest }) | { kind: 'replaced'; request: null };

/** Outcome of `POST /pay/:username/payment`. */
export type ShopPaymentStart =
  | { kind: 'opened'; payment: string; expiresAt: string | null }
  | { kind: 'charge' }
  | { kind: 'invoice' }
  | { kind: 'failed' };

/** What `openShopPayment` returns: the outcome, and the state the next call starts from. */
export interface ShopPaymentOpening {
  /** The outcome; `aborted` when `signal` aborted before there was one. */
  start: ShopPaymentStart | { kind: 'aborted' };
  /**
   * Whether a call whose outcome stayed unknown may have opened a payment (an
   * abort while a call was running counts as unknown). Only a call that
   * returns a payment ends it. Pass it to the next call for the same pay link.
   */
  ambiguous: boolean;
}

/** Options of `openShopPayment`. */
export interface ShopPaymentOpenOptions {
  /** `ambiguous` of the previous call for this pay link, or `false` for none. */
  ambiguous: boolean;
  /** Aborts the requests when the page leaves the pay link. */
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

/**
 * Whole sats of a BTC amount as version 2 writes it (`0.00238093`, `12`),
 * exact through `scaleDecimalTo8`; `null` for any other value, zero, or more
 * than a safe integer.
 */
function btcAmountSats(value: unknown): number | null {
  const sats = typeof value === 'string' ? scaleDecimalTo8(value) : null;
  if (sats === null || sats < 1n || sats > BigInt(Number.MAX_SAFE_INTEGER)) {
    return null;
  }
  return Number(sats);
}

/** Whether a pay request names this shop and a callback of this shop's own pay link. */
function belongsTo(request: OcpPayRequest, shop: ShopPayTarget): boolean {
  const callback = `${shop.origin}/lnurlp/cb/${encodeURIComponent(shop.username)}`;
  return request.id === shop.username && request.callback === callback;
}

/** The currencies a till can type an amount in. */
const TILL_CURRENCIES: readonly string[] = ['USD', 'CHF', 'EUR', 'PHP'];

/** A price in a till's currency, or `null` for any other asset or an unreadable or zero figure. */
function tillPrice(code: string, amount: unknown): ShopPayRequest['fiatPrice'] {
  const scaled =
    TILL_CURRENCIES.includes(code) && typeof amount === 'string' ? scaleDecimalTo8(amount) : null;
  return scaled === null || scaled < 1n ? null : { code, scaled };
}

/** The shop payment of a pay request, or `null` without a readable price. */
function shopPayRequest(request: OcpPayRequest): ShopPayRequest | null {
  const amountSats = request.priceAsset === 'BTC' ? btcAmountSats(request.priceAmount) : null;
  const fiatPrice = tillPrice(request.priceAsset, request.priceAmount);
  if (amountSats === null && fiatPrice === null) {
    return null;
  }
  const methods = request.methods.flatMap(({ method, assets }) => {
    const known = SHOP_METHODS.get(method);
    const named = known === undefined ? [] : assets.filter((asset) => known.includes(asset));
    return named.length === 0 ? [] : [{ method, assets: named }];
  });
  return {
    callback: request.callback,
    metadata: request.metadata,
    quoteId: request.quoteId,
    quoteExpiresAt: request.quoteExpiresAt,
    payment: request.payment,
    amountSats,
    fiatPrice,
    methods,
  };
}

/**
 * Whether a pay request asks for what a till charge asks for: the same sats, or
 * for a price in fiat the same currency and figure (`12` is `12.00`). Two
 * charges of the same figure can differ in sats: before it shows such a payment,
 * the page therefore reads again which charge the till has open.
 *
 * @param request - The pay request of the shop's pay link.
 * @param charge - The till's charge: its sats and the pair typed at the till.
 * @returns `true` when the prices agree.
 */
export function pricesCharge(
  request: ShopPayRequest,
  charge: { amountSats: number; amountCurrency: string | null; amount: string | null },
): boolean {
  const { amountSats, fiatPrice } = request;
  return fiatPrice === null
    ? amountSats === charge.amountSats
    : fiatPrice.code === charge.amountCurrency &&
        fiatPrice.scaled === scaleDecimalTo8(charge.amount ?? '');
}

/**
 * Whether a pay request still names a shown payment for its sats. A price in
 * fiat names no sats, but a payment never changes its price.
 *
 * @param request - The pay request read again.
 * @param payment - Id of the shown payment.
 * @param sats - The sats the page shows for it.
 * @returns `true` when the page can go on with this pay request.
 */
export function namesPayment(request: ShopPayRequest, payment: string, sats: number): boolean {
  return request.payment === payment && (request.amountSats ?? sats) === sats;
}

/**
 * Fetch the shop's pay link on this site's origin as OpenCryptoPay version 2,
 * and read whether it carries a shop payment.
 *
 * @param shop - The shop the pay link belongs to.
 * @param held - Whether the api holds the request (at most 10 s) until a
 *   payment opens, for a till charge whose payment may be opening.
 * @returns `payment` with the pay request; `none` for `NO_PENDING_PAYMENT`; or
 *   `error` for any other error answer, a failed request, a body that is not
 *   version 2 or cannot be read, a pay request without a readable price
 *   in bitcoin or in a till's currency, or one whose `id` or `callback` is not this shop's. Never throws.
 */
export async function fetchShopPayLink(shop: ShopPayTarget, held = false): Promise<ShopPayLink> {
  try {
    const query = held ? OCP_PAY_REQUEST_HELD_QUERY : OCP_PAY_REQUEST_QUERY;
    const response = await fetch(
      `/.well-known/lnurlp/${encodeURIComponent(shop.username)}?${query}`,
      { cache: 'no-store' },
    );
    const answer = readOcpPayLink(response.ok, await response.json());
    if (answer?.kind === 'error' && answer.code === 'NO_PENDING_PAYMENT') {
      return { kind: 'none' };
    }
    if (answer?.kind === 'request' && belongsTo(answer.request, shop)) {
      const request = shopPayRequest(answer.request);
      return request === null ? { kind: 'error' } : { kind: 'payment', request };
    }
  } catch {
    // A failed request or an unreadable body says nothing about a payment.
  }
  return { kind: 'error' };
}

/** Codes of the callback with a meaning of their own; every other answer is `failed`. */
const INVOICE_ERROR_KINDS: ReadonlyMap<
  string | null,
  'unavailable' | 'busy' | 'limited' | 'expired'
> = new Map([
  ['METHOD_UNAVAILABLE', 'unavailable'],
  ['TEMPORARILY_UNAVAILABLE', 'busy'],
  ['RATE_LIMITED', 'limited'],
  // After these two the pay request is fetched again.
  ['QUOTE_EXPIRED', 'expired'],
  ['PAYMENT_NOT_PENDING', 'expired'],
]);

/** One read of the Lightning detail; the invoice must be for the sats the page shows. */
async function readInvoice(request: ShopPayRequest, sats: number): Promise<ShopInvoiceRead> {
  if (!request.methods.some(({ method }) => method === 'Lightning')) {
    return { kind: 'unavailable' };
  }
  const answer = await fetchOcpInvoice(request);
  if (answer.kind === 'invoice') {
    return btcAmountSats(answer.amount) === sats
      ? { kind: 'invoice', pr: answer.pr, expiresAt: answer.expiresAt }
      : { kind: 'other-sats' };
  }
  return { kind: INVOICE_ERROR_KINDS.get(answer.code) ?? 'failed' };
}

/**
 * Fetch the BOLT11 of a shop payment from the callback's Lightning detail.
 * Never mints. When the callback says that the quote expired or its payment is
 * no longer pending, the pay link is read again and, while it still names this
 * payment for these sats, the callback is asked once more with the new quote.
 *
 * @param shop - The shop the pay link belongs to.
 * @param request - The pay request whose current quote names the payment.
 * @param sats - The sats the page shows; the invoice must be for exactly these.
 * @returns `invoice` with the BOLT11 and its deadline, `unavailable` when
 *   Lightning cannot pay under this quote, `other-sats` when the payment's
 *   invoice is for other sats than the page shows, `busy` for
 *   `TEMPORARILY_UNAVAILABLE`, `limited` for `RATE_LIMITED`, `expired` when the
 *   new quote is refused too, `replaced` when the pay link names no payment or
 *   another one, or `failed` when the invoice or the pay link could not be read;
 *   each but `replaced` with the pay request used last. Never throws.
 */
export async function fetchShopInvoice(
  shop: ShopPayTarget,
  request: ShopPayRequest,
  sats: number,
): Promise<ShopInvoice> {
  const first = await readInvoice(request, sats);
  if (first.kind !== 'expired') {
    return { ...first, request };
  }
  const link = await fetchShopPayLink(shop);
  if (link.kind === 'error') {
    return { kind: 'failed', request };
  }
  if (link.kind === 'none' || !namesPayment(link.request, request.payment, sats)) {
    return { kind: 'replaced', request: null };
  }
  return { ...(await readInvoice(link.request, sats)), request: link.request };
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
 * outcome cannot be known, `aborted` when the page had left before the call was
 * sent, or `left` when the page left while the call was running (a payment may
 * have been opened).
 */
type ShopPaymentAttempt =
  | { kind: 'opened'; payment: string; expiresAt: string | null }
  | { kind: 'charge' }
  | { kind: 'refused' }
  | { kind: 'unknown' }
  | { kind: 'aborted' }
  | { kind: 'left' };

/** One `POST /pay/:username/payment`, until its time limit or until `signal` aborts. */
async function attemptShopPayment(
  username: string,
  amountSats: number,
  signal: AbortSignal,
): Promise<ShopPaymentAttempt> {
  if (signal.aborted) {
    return { kind: 'aborted' };
  }
  // A timer, not `AbortSignal.timeout`, which older Safari versions do not have.
  const controller = new AbortController();
  const abort = (): void => {
    controller.abort();
  };
  const timer = setTimeout(abort, SHOP_PAYMENT_START_TIMEOUT_MS);
  signal.addEventListener('abort', abort);
  try {
    const attempt = await readShopPaymentStart(username, amountSats, controller.signal);
    // Whatever the call answered, the page no longer acts on it: its outcome stays unknown.
    return signal.aborted ? { kind: 'left' } : attempt;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}

/** The request and the reading of one `POST /pay/:username/payment`, until `signal` aborts. */
async function readShopPaymentStart(
  username: string,
  amountSats: number,
  signal: AbortSignal,
): Promise<ShopPaymentAttempt> {
  let response: Response;
  try {
    response = await fetch(`/pay/${encodeURIComponent(username)}/payment`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ amountSats }),
      signal,
    });
  } catch {
    return { kind: 'unknown' };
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
    return { kind: 'unknown' };
  }
  if (response.status === 409) {
    const error = await errorBody(response);
    if (error === null) {
      // An unreadable 409 may be `payment_open`, a till's open payment: never mint beside it.
      return { kind: 'unknown' };
    }
    // A readable 409 with another code is "another 4xx".
    return { kind: error.code === 'payment_open' ? 'charge' : 'refused' };
  }
  if (response.status >= 400 && response.status < 500) {
    return { kind: 'refused' };
  }
  if (response.status === 503 && (await errorBody(response))?.code === 'stablecoin_unavailable') {
    return { kind: 'refused' };
  }
  return { kind: 'unknown' };
}

/**
 * Open a shop payment for an amount the payer entered
 * (`POST /pay/:username/payment`).
 *
 * A failed request, a request that reaches `SHOP_PAYMENT_START_TIMEOUT_MS`, a
 * success without a usable payment id, a 409 whose body is not a JSON object
 * (it may be a till's `payment_open`), or a 5xx other than
 * `stablecoin_unavailable` leaves open whether a payment was opened. The first
 * such outcome is repeated once with the same body; a new payer amount
 * replaces any payment the lost answer opened. From then on, until a call
 * returns a payment, the state is `ambiguous`: that payment may be open or
 * already accepted, and the pay link cannot rule it out, so a refusal is
 * `failed` and never `invoice`. An abort repeats nothing; an abort while a call
 * is running leaves its outcome unknown too.
 *
 * @param username - The shop's username.
 * @param amountSats - Whole sats the payer entered.
 * @param options - The previous call's `ambiguous` and the page's abort signal.
 * @returns The outcome and the `ambiguous` for the next call. `opened` has the
 *   payment id and its window end (`null` when the answer had no readable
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
  let { ambiguous } = options;
  let attempt = await attemptShopPayment(username, amountSats, signal);
  if (!ambiguous && attempt.kind === 'unknown') {
    ambiguous = true;
    attempt = await attemptShopPayment(username, amountSats, signal);
  }
  switch (attempt.kind) {
    case 'opened':
      return { start: attempt, ambiguous: false };
    case 'charge':
      return { start: attempt, ambiguous };
    case 'refused':
      return { start: { kind: ambiguous ? 'failed' : 'invoice' }, ambiguous };
    case 'unknown':
      return { start: { kind: 'failed' }, ambiguous };
    case 'aborted':
      return { start: { kind: 'aborted' }, ambiguous };
    case 'left':
      return { start: { kind: 'aborted' }, ambiguous: true };
  }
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

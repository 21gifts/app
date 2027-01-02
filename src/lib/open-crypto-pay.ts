/**
 * Reader for OpenCryptoPay version 2 (`spec/v2-draft.md` of
 * openCryptoPay/landingPage): the pay request, the error body, the
 * transaction details of Lightning and Spark, the Spark proof, and the payment
 * status. It knows no shop and no page, so every part of the app that speaks
 * version 2 can use it.
 */

import { readBolt11, sha256Hex } from '@/lib/bolt11';
import { isPlainSparkAddress } from '@/lib/spark-address';

/** Query of a version 2 pay request: the version, and no wait for a pending payment. */
export const OCP_PAY_REQUEST_QUERY = 'version=2&timeout=0';

/**
 * The same query for a payment that is about to open: the provider holds the
 * request for at most 10 s and answers as soon as the payment is open.
 */
export const OCP_PAY_REQUEST_HELD_QUERY = 'version=2&timeout=10';

/** Longest `retryAfter` that is followed (seconds). */
const MAX_RETRY_AFTER_S = 60;

/** One payment method a pay request marks as available. */
export interface OcpMethod {
  /** Registered method name, e.g. `BinanceSmartChain`. */
  method: string;
  /** Registered asset names on it, e.g. `USDT`. */
  assets: string[];
  /** `proofKinds`: the proofs the provider accepts on it, e.g. `tx`. Empty when it names none. */
  proofKinds: string[];
}

/** A version 2 pay request: the price and the methods, without amounts per method. */
export interface OcpPayRequest {
  /** `id`: the pay link the answer belongs to. */
  id: string;
  /** `metadata`: the exact string whose SHA-256 hash the Lightning invoice commits to. */
  metadata: string;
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
  /** `displayName`, the shop's name shown to the payer, or `null` when it is missing. */
  displayName: string | null;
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

/**
 * What the callback answered for Lightning. `expiresAt` is the `expiryDate` of
 * the details (ISO 8601): from then on `pr` must be neither shown nor paid.
 */
export type OcpInvoice =
  | { kind: 'invoice'; amount: string; pr: string; expiresAt: string }
  | ({ kind: 'error' } & OcpError);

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
    return [{ method, assets: names, proofKinds: textList(entry['proofKinds']) }];
  });
}

/** The texts of a JSON array; an empty list for anything else. */
function textList(value: unknown): string[] {
  const items: unknown[] = Array.isArray(value) ? value : [];
  return items.filter((item): item is string => typeof item === 'string');
}

/**
 * Read the answer of a pay link asked with `OCP_PAY_REQUEST_QUERY` or
 * `OCP_PAY_REQUEST_HELD_QUERY`.
 *
 * @param ok - Whether the HTTP status is a success.
 * @param value - The parsed JSON body.
 * @returns The pay request or the error, or `null` when the body is no version
 *   2 body (`version` is not the number 2).
 */
export function readOcpPayLink(ok: boolean, value: unknown): OcpPayLink | null {
  const body = jsonObject(value);
  if (body?.['version'] !== 2) {
    return null;
  }
  const { id, metadata, callback } = body;
  const quote = jsonObject(body['quote']);
  const quoteId = quote?.['id'];
  const quoteExpiresAt = quote?.['expiration'];
  const payment = quote?.['payment'];
  const price = jsonObject(body['requestedAmount']);
  const priceAsset = price?.['asset'];
  const { displayName } = body;
  if (
    !ok ||
    body['tag'] !== 'payRequest' ||
    typeof id !== 'string' ||
    typeof metadata !== 'string' ||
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
      id,
      metadata,
      callback,
      quoteId,
      quoteExpiresAt,
      payment,
      priceAsset,
      priceAmount: price?.['amount'],
      methods: readMethods(body['methods']),
      displayName: typeof displayName === 'string' && displayName !== '' ? displayName : null,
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

/** The callback of a pay request for one method in bitcoin (section 8.1). */
function callbackUrl(
  request: Pick<OcpPayRequest, 'callback' | 'quoteId'>,
  method: OcpWalletMethod,
): URL {
  const url = new URL(request.callback);
  url.searchParams.set('version', '2');
  url.searchParams.set('quote', request.quoteId);
  url.searchParams.set('method', method);
  url.searchParams.set('asset', 'BTC');
  return url;
}

/** The bech32 characters of a BOLT11 in the order of their values. */
const BECH32 = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';

/** SHA-256 of `text` as the 52 bech32 characters a BOLT11 writes it in (the last 4 bits are 0). */
async function bech32Sha256(text: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  const bits = [...new Uint8Array(hash)]
    .map((byte) => byte.toString(2).padStart(8, '0'))
    .join('')
    .padEnd(260, '0');
  return bits.replace(/.{5}/g, (word) => BECH32.charAt(Number.parseInt(word, 2)));
}

/**
 * Whether a BOLT11's description hash (tag `h`) is the SHA-256 hash of the pay
 * request's `metadata`, so that the invoice was issued for that pay link. The
 * data part is a timestamp (7 characters), the tagged fields (tag, length in
 * two characters, value), then the signature and the checksum (110 characters).
 */
async function commitsToMetadata(pr: string, metadata: string): Promise<boolean> {
  const text = pr.toLowerCase();
  const fields = text.slice(text.lastIndexOf('1') + 8, -110);
  if (!/^[02-9ac-hj-np-z]+$/.test(fields)) {
    return false;
  }
  for (let at = 0; at < fields.length;) {
    const length =
      BECH32.indexOf(fields.charAt(at + 1)) * 32 + BECH32.indexOf(fields.charAt(at + 2));
    // A hash has exactly 52 characters; a reader skips an `h` field of any other length.
    if (fields.charAt(at) === 'h' && length === 52) {
      return fields.slice(at + 3, at + 55) === (await bech32Sha256(metadata));
    }
    at += 3 + length;
  }
  return false;
}

/**
 * Ask the callback of a version 2 pay request for its Lightning invoice, and
 * check the answer as section 17.4 of the draft says: the method and asset are
 * the requested ones, the details have not expired, and `pr` is a mainnet
 * invoice for exactly `amount` whose description hash is the hash of the pay
 * request's `metadata`. The caller keeps `expiresAt` and stops using the
 * invoice then. The payer's own wallet checks the signature when it pays.
 *
 * @param request - Callback, scan quote, and metadata of the pay request.
 * @returns The amount in BTC, the BOLT11, and its deadline, or the error; an
 *   answer that fails a check, an unreadable answer, and a failed request are
 *   errors without a code. Never throws.
 */
export async function fetchOcpInvoice(
  request: Pick<OcpPayRequest, 'callback' | 'quoteId' | 'metadata'>,
): Promise<OcpInvoice> {
  try {
    const url = callbackUrl(request, 'Lightning');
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
      if (
        due !== null &&
        due === invoicePico(pr) &&
        (await commitsToMetadata(pr, request.metadata))
      ) {
        return { kind: 'invoice', amount, pr, expiresAt: expiryDate };
      }
    }
  } catch {
    // A failed request or an unreadable body is an error without a code.
  }
  return readError(null);
}

/** The methods the in-app wallet pays, as the registry names them. */
export type OcpWalletMethod = 'Spark' | 'Lightning';

/** How long the wallet waits for a pay request asked with `timeout=0` (section 7.1). */
export const OCP_SCAN_WAIT_MS = 10_000;
/** How long the wallet waits for the transaction details (section 8.4). */
export const OCP_DETAILS_WAIT_MS = 12_000;
/** How long the wallet waits for the answer to a proof (section 14). */
export const OCP_PROOF_WAIT_MS = 20_000;
/** `wait` of a status request (s), the longest the draft allows. */
const STATUS_HOLD_S = 25;
/** How long the wallet waits for a status answer: `wait` and 10 s more (section 12). */
export const OCP_STATUS_WAIT_MS = 1000 * (STATUS_HOLD_S + 10);
/** A `Pending` answered sooner was not held: the provider tells of no change. */
const STATUS_HELD_MS = 1_000;

/** An answer of any status; `body` is `null` when it is no JSON object. */
interface JsonAnswer {
  ok: boolean;
  status: number;
  body: JsonObject | null;
}

/**
 * One GET with a time limit.
 *
 * @param url - Address to ask.
 * @param waitMs - How long to wait for the whole answer.
 * @param signal - Ends the request early, which counts as failed.
 * @returns The answer, `timeout`, or `failed` when no answer can be read.
 */
async function getJson(
  url: URL,
  waitMs: number,
  signal?: AbortSignal,
): Promise<JsonAnswer | 'timeout' | 'failed'> {
  // A timer, not `AbortSignal.timeout`, which older Safari versions do not have.
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, waitMs);
  const stop = (): void => {
    controller.abort();
  };
  signal?.addEventListener('abort', stop);
  let answer: JsonAnswer | 'timeout' | 'failed';
  try {
    const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
    const text = await response.text();
    let body: JsonObject | null = null;
    try {
      body = jsonObject(JSON.parse(text));
    } catch {
      // No JSON: the answer has a status and nothing to read.
    }
    answer = { ok: response.ok, status: response.status, body };
  } catch {
    answer = timedOut ? 'timeout' : 'failed';
  }
  clearTimeout(timer);
  signal?.removeEventListener('abort', stop);
  return answer;
}

/**
 * What a pay link answered the wallet: the pay request, an error of version 2,
 * `none` for an answer that is not version 2 or cannot be read from this
 * browser, or `timeout` when no answer came in time.
 */
export type OcpScan = OcpPayLink | { kind: 'none' } | { kind: 'timeout' };

/**
 * Ask a pay link for its version 2 pay request (section 7.1).
 *
 * @param payUrl - The pay URL from the code.
 * @returns What it answered. Never throws.
 */
export async function fetchOcpPayRequest(payUrl: string): Promise<OcpScan> {
  const url = new URL(payUrl);
  for (const [name, value] of new URLSearchParams(OCP_PAY_REQUEST_QUERY)) {
    url.searchParams.set(name, value);
  }
  const answer = await getJson(url, OCP_SCAN_WAIT_MS);
  if (answer === 'timeout') {
    return { kind: 'timeout' };
  }
  return (answer === 'failed' ? null : readOcpPayLink(answer.ok, answer.body)) ?? { kind: 'none' };
}

/** Transaction details the wallet has checked and can pay. */
export interface OcpDetails {
  /** The method that was asked for. */
  method: OcpWalletMethod;
  /** `quote`, sent with the proof. */
  quoteId: string;
  /** Whole sats to pay, exactly `amount`. */
  amountSats: number;
  /** `expiryDate` (epoch ms): no payment starts after it. */
  expiresAtMs: number;
  /** What the wallet pays: the Spark address of `uri`, or the BOLT11 of `pr`. */
  input: string;
  /** Where the transfer ID goes, or `null` for Lightning, which has no proof. */
  proofUrl: string | null;
  /** Where the status of the payment is read, or `null` when the provider names none. */
  statusUrl: string | null;
}

/** What the callback answered: `invalid` is an answer that failed a check of section 17.4. */
export type OcpDetailsAnswer =
  | { kind: 'details'; details: OcpDetails }
  | { kind: 'invalid' }
  | { kind: 'timeout' }
  | ({ kind: 'error' } & OcpError);

/** Whether a URL is HTTPS with the scheme, host, and port of the callback. */
function sameSecureOrigin(value: unknown, callback: string): value is string {
  if (typeof value !== 'string') {
    return false;
  }
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.origin === new URL(callback).origin;
  } catch {
    return false;
  }
}

/** Pico-bitcoin in one sat. */
const PICO_PER_SAT = 10_000n;

/** Whole sats of a version 2 amount in BTC, or `null` when it is not a whole positive number. */
function wholeSats(amount: string): number | null {
  const pico = btcPico(amount);
  if (pico === null || pico <= 0n || pico % PICO_PER_SAT !== 0n) {
    return null;
  }
  const sats = Number(pico / PICO_PER_SAT);
  return Number.isSafeInteger(sats) ? sats : null;
}

/**
 * The price of a pay request in whole sats, to show it before a method is
 * chosen. The amount to pay is the one of the transaction details.
 *
 * @param request - The pay request.
 * @returns Whole sats, or `null` when the price is not in bitcoin.
 */
export function ocpPriceSats(
  request: Pick<OcpPayRequest, 'priceAsset' | 'priceAmount'>,
): number | null {
  return request.priceAsset === 'BTC' && typeof request.priceAmount === 'string'
    ? wholeSats(request.priceAmount)
    : null;
}

/** The address of `spark:<address>?amount=<BTC>` when it is plain and for exactly `amount`. */
function sparkAddressOf(uri: unknown, amount: string): string | null {
  const match = typeof uri === 'string' ? /^spark:([^?]+)\?(.+)$/i.exec(uri) : null;
  if (match === null) {
    return null;
  }
  const address = `${match[1]}`;
  const amounts = new URLSearchParams(match[2]).getAll('amount');
  return amounts.length === 1 &&
    btcPico(`${amounts[0]}`) === btcPico(amount) &&
    isPlainSparkAddress(address)
    ? address
    : null;
}

/** The invoice of `pr` when it is for exactly `amount`, unexpired, and for this `metadata`. */
async function invoiceOf(pr: unknown, amount: string, metadata: string): Promise<string | null> {
  if (typeof pr !== 'string' || invoicePico(pr) !== btcPico(amount)) {
    return null;
  }
  const terms = readBolt11(pr);
  return terms !== null &&
    terms.expiresAtMs > Date.now() &&
    terms.descriptionHash === (await sha256Hex(metadata))
    ? pr
    : null;
}

/** The checks of section 17.4 on transaction details; `null` when one fails. */
async function checkedDetails(
  body: JsonObject,
  request: OcpPayRequest,
  method: OcpWalletMethod,
): Promise<OcpDetails | null> {
  const { quote, amount, expiryDate, statusUrl } = body;
  const amountSats = typeof amount === 'string' ? wholeSats(amount) : null;
  const expiresAtMs = typeof expiryDate === 'string' ? Date.parse(expiryDate) : NaN;
  const statusUrlOk =
    statusUrl === undefined || statusUrl === null || sameSecureOrigin(statusUrl, request.callback);
  if (
    typeof quote !== 'string' ||
    !sameName(body['method'], method) ||
    !sameName(body['asset'], 'BTC') ||
    typeof amount !== 'string' ||
    amountSats === null ||
    !(expiresAtMs > Date.now()) ||
    !statusUrlOk
  ) {
    return null;
  }
  const checked = {
    method,
    quoteId: quote,
    amountSats,
    expiresAtMs,
    statusUrl: typeof statusUrl === 'string' ? statusUrl : null,
  };
  if (method === 'Lightning') {
    const input = await invoiceOf(body['pr'], amount, request.metadata);
    return input === null ? null : { ...checked, input, proofUrl: null };
  }
  const input = sparkAddressOf(body['uri'], amount);
  const proof = jsonObject(body['proof']);
  const proofUrl = proof?.['url'];
  return input !== null &&
    sameSecureOrigin(proofUrl, request.callback) &&
    textList(proof?.['accepts']).includes('tx')
    ? { ...checked, input, proofUrl }
    : null;
}

/**
 * Ask the callback for the transaction details of a method the payer chose,
 * and make the checks of section 17.4 that need no wallet: HTTPS and the
 * callback's origin for every URL, the method and asset asked for, the amount
 * of `uri` or `pr` equal to `amount`, a plain Spark mainnet address, a mainnet
 * invoice that has not expired and carries the hash of `metadata`, `expiryDate`
 * ahead, and a proof by transfer ID for Spark. A request that gets no answer in
 * time is repeated once, unchanged.
 *
 * @param request - The pay request.
 * @param method - The method the payer chose.
 * @returns The details, or why there are none. Never throws.
 */
export async function fetchOcpDetails(
  request: OcpPayRequest,
  method: OcpWalletMethod,
): Promise<OcpDetailsAnswer> {
  const url = callbackUrl(request, method);
  let answer = await getJson(url, OCP_DETAILS_WAIT_MS);
  if (answer === 'timeout') {
    answer = await getJson(url, OCP_DETAILS_WAIT_MS);
  }
  if (answer === 'timeout') {
    return { kind: 'timeout' };
  }
  if (answer === 'failed') {
    return readError(null);
  }
  if (answer.body?.['version'] !== 2) {
    // A `code` in it is none of version 2.
    return readError(null);
  }
  if (!answer.ok) {
    return readError(answer.body);
  }
  const details = await checkedDetails(answer.body, request, method);
  return details === null ? { kind: 'invalid' } : { kind: 'details', details };
}

/**
 * What the provider said about a reported transfer: `accepted`; `refused` for
 * good with its code, by a 4xx of version 2; `pending`, when it answered that it
 * cannot decide yet, so the same proof is sent again with the next event; or
 * `lost`, when no answer of version 2 came, whatever its HTTP status, so nobody
 * knows whether the proof arrived and it is sent again as soon as the provider
 * can be reached.
 */
export type OcpProofAnswer =
  | { kind: 'accepted' }
  | { kind: 'refused'; code: string | null }
  | { kind: 'pending' }
  | { kind: 'lost' };

/**
 * Report a Spark transfer to the provider (sections 11.2 and 11.4).
 *
 * @param proof - The proof URL and quote of the details, and the transfer ID.
 * @returns What the provider said. Never throws.
 */
export async function sendOcpProof(proof: {
  proofUrl: string;
  quoteId: string;
  transferId: string;
}): Promise<OcpProofAnswer> {
  const url = new URL(proof.proofUrl);
  url.searchParams.set('quote', proof.quoteId);
  url.searchParams.set('method', 'Spark');
  url.searchParams.set('asset', 'BTC');
  url.searchParams.set('tx', proof.transferId);
  const answer = await getJson(url, OCP_PROOF_WAIT_MS);
  if (answer === 'timeout' || answer === 'failed') {
    return { kind: 'lost' };
  }
  // Whatever its HTTP status, an answer without a version 2 body may come from a
  // gateway or a restarting server, so it decides nothing about the transfer.
  if (answer.body?.['version'] !== 2) {
    return { kind: 'lost' };
  }
  if (answer.ok) {
    return { kind: 'accepted' };
  }
  return answer.status >= 400 && answer.status < 500
    ? { kind: 'refused', code: readError(answer.body).code }
    : { kind: 'pending' };
}

/** A final status of a pending payment (section 12). */
export type OcpFinalStatus = 'Completed' | 'Cancelled' | 'Expired';

const FINAL_STATUSES: readonly unknown[] = ['Completed', 'Cancelled', 'Expired'];

/** Longest pause before a broken status read is opened again (ms). */
const MAX_RECONNECT_MS = 5_000;

/** The status request the provider holds until the status changes. */
function heldStatusUrl(statusUrl: string): URL {
  const url = new URL(statusUrl);
  url.searchParams.set('wait', String(STATUS_HOLD_S));
  return url;
}

/** The final status an answer names; `open` for any other status, `null` when none can be read. */
function statusOf(answer: Awaited<ReturnType<typeof getJson>>): OcpFinalStatus | 'open' | null {
  if (typeof answer === 'string' || !answer.ok || answer.body?.['version'] !== 2) {
    return null;
  }
  const status = answer.body['status'];
  return FINAL_STATUSES.includes(status) ? (status as OcpFinalStatus) : 'open';
}

/**
 * Waits before the next try after `failures` broken ones: 1 s, doubled each
 * time up to {@link MAX_RECONNECT_MS}. Ends at once when the device is back
 * online or `signal` aborts.
 */
function reconnectPause(failures: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = (): void => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      window.removeEventListener('online', done);
      resolve();
    };
    const timer = setTimeout(done, Math.min(1000 * 2 ** (failures - 1), MAX_RECONNECT_MS));
    signal.addEventListener('abort', done);
    window.addEventListener('online', done);
  });
}

/**
 * Find out whether the provider holds a status read. Only then does its
 * decision reach the wallet as an event, so Spark is offered only then.
 *
 * @param statusUrl - `statusUrl` of the details.
 * @param signal - Ends the check.
 * @returns `held` once the read was open for a second, `notHeld` when it was
 *   answered sooner or failed, or the final status it was answered with.
 */
export async function checkOcpStatusHold(
  statusUrl: string,
  signal: AbortSignal,
): Promise<'held' | 'notHeld' | OcpFinalStatus> {
  const read = new AbortController();
  const stop = (): void => {
    read.abort();
  };
  signal.addEventListener('abort', stop);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const held = new Promise<'held'>((resolve) => {
    timer = setTimeout(() => {
      resolve('held');
    }, STATUS_HELD_MS);
  });
  const answer = await Promise.race([
    held,
    getJson(heldStatusUrl(statusUrl), OCP_STATUS_WAIT_MS, read.signal),
  ]);
  clearTimeout(timer);
  signal.removeEventListener('abort', stop);
  read.abort();
  if (answer === 'held') {
    return 'held';
  }
  const status = statusOf(answer);
  return status === null || status === 'open' ? 'notHeld' : status;
}

/** How {@link waitOcpStatus} treats the provider. */
export interface OcpStatusWait {
  /**
   * Whether the provider is known to hold its answers
   * ({@link checkOcpStatusHold}). When it is not, a first answer that was not
   * held ends the wait, because asking on would be polling.
   */
  holds: boolean;
  /** Broken tries so far: with one or more, the wait starts with a pause. Default 0. */
  failures?: number;
  /** Called once per break, when the read is open again: what was missed can be caught up. */
  onReconnect?: () => void;
}

/**
 * Wait until a payment has a final status. The provider holds each request
 * until the status changes, so the change arrives as it happens; the next
 * request follows a held one at once, and nothing is asked on a schedule.
 *
 * A read that breaks (no connection, an error, an unreadable or missing answer,
 * or one a holding provider let go at once) is opened again without the payer,
 * after a short pause or as soon as the device is back online. Its first answer
 * names the status as it is by then.
 *
 * @param statusUrl - `statusUrl` of the details.
 * @param signal - Ends the wait.
 * @param provider - What is known about the provider, and who hears of a reconnect.
 * @returns The final status, or `null` when the wait was ended, or a provider
 *   not known to hold its answers did not hold the first one.
 */
export async function waitOcpStatus(
  statusUrl: string,
  signal: AbortSignal,
  provider: OcpStatusWait,
): Promise<OcpFinalStatus | null> {
  const url = heldStatusUrl(statusUrl);
  let { holds } = provider;
  let failures = provider.failures ?? 0;
  while (!signal.aborted) {
    let reconnected: ReturnType<typeof setTimeout> | undefined;
    if (failures > 0) {
      await reconnectPause(failures, signal);
      if (signal.aborted) {
        break;
      }
      reconnected = setTimeout(() => provider.onReconnect?.(), STATUS_HELD_MS);
    }
    const askedAt = Date.now();
    const answer = await getJson(url, OCP_STATUS_WAIT_MS, signal);
    clearTimeout(reconnected);
    const status = statusOf(answer);
    if (status !== null && status !== 'open') {
      return status;
    }
    if (status === 'open' && Date.now() - askedAt >= STATUS_HELD_MS) {
      holds = true;
      failures = 0;
    } else if (status === 'open' && !holds) {
      return null;
    } else {
      failures += 1;
    }
  }
  return null;
}

/**
 * The in-app wallet's side of an OpenCryptoPay version 2 payment: read a shop's
 * pay link, get the transaction details of the method the payer chose, send
 * once, and bring the payment to an end, also after the app was closed.
 *
 * One rule holds everything together: the transfer ID is chosen and stored
 * before the send. The wallet lists the payment under that ID, so an unclear
 * send is settled by looking for it, and a payment that is stored is never sent
 * again, whatever its method.
 */

import {
  fetchOcpDetails,
  fetchOcpPayRequest,
  sendOcpProof,
  waitOcpStatus,
  type OcpDetails,
  type OcpPayRequest,
  type OcpWalletMethod,
} from '@/lib/open-crypto-pay';
import {
  getWalletPayment,
  refreshWallet,
  type WalletSendResult,
} from '@/lib/wallet/wallet-service';
import {
  addOcpPayment,
  readOcpPayments,
  updateOcpPayment,
  type OcpPayment,
} from '@/stores/ocp-payment-store';
import { useWalletStore } from '@/stores/wallet-store';

/**
 * How long after the send the transfer is reported (section 11.4): the wallet
 * stops then, also when the details would still be valid.
 */
export const OCP_PROOF_WINDOW_MS = 15 * 60_000;

/** Wait before an identical request when the provider named none (ms). */
const DEFAULT_RETRY_MS = 5_000;
/** Shortest wait before an identical request, whatever the provider names (ms). */
const MIN_RETRY_MS = 1_000;

/**
 * Why a shop cannot be paid right now.
 *
 * - `ocpNoPayment`: no payment is open at the shop.
 * - `ocpExpired`: the payment data ran out before anything was sent.
 * - `ocpEnded`: the payment was settled by someone else, or cancelled.
 * - `ocpBusy`: the shop cannot answer now.
 * - `ocpNoMethod`: the shop offers no method this wallet pays.
 * - `ocpInvalid`: the payment data failed a check.
 * - `notFound`: the shop's server does not know the link.
 * - `unreachable`: no answer came in time.
 */
export type OcpAlert =
  | 'ocpNoPayment'
  | 'ocpExpired'
  | 'ocpEnded'
  | 'ocpBusy'
  | 'ocpNoMethod'
  | 'ocpInvalid'
  | 'notFound'
  | 'unreachable';

/**
 * What a shop's pay link means for the wallet: a payment to confirm; `plain`
 * when it gave no version 2 answer, so the code is paid as a plain Lightning
 * code; or an alert.
 */
export type OcpOffer =
  | { kind: 'request'; request: OcpPayRequest; methods: OcpWalletMethod[] }
  | { kind: 'plain' }
  | { kind: 'alert'; error: OcpAlert };

/** The alert for an error code of section 13; an unknown code is the shop's trouble. */
function alertOf(code: string | null): OcpAlert {
  switch (code) {
    case 'NO_PENDING_PAYMENT':
      return 'ocpNoPayment';
    case 'UNKNOWN_LINK':
      return 'notFound';
    case 'QUOTE_EXPIRED':
      return 'ocpExpired';
    case 'PAYMENT_NOT_PENDING':
      return 'ocpEnded';
    case 'METHOD_UNAVAILABLE':
    case 'PAYER_DATA_INVALID':
      return 'ocpNoMethod';
    case 'INVALID_REQUEST':
      return 'ocpInvalid';
    default:
      // TEMPORARILY_UNAVAILABLE, RATE_LIMITED, INTERNAL_ERROR, and no readable code.
      return 'ocpBusy';
  }
}

/**
 * The methods of a pay request the wallet can pay, the preferred one first:
 * Spark when the shop takes a transfer ID as its proof, then Lightning.
 */
function walletMethods(request: OcpPayRequest): OcpWalletMethod[] {
  const offers = (method: OcpWalletMethod, proof: string | null): boolean =>
    request.methods.some(
      (entry) =>
        entry.method.toLowerCase() === method.toLowerCase() &&
        entry.assets.some((asset) => asset.toUpperCase() === 'BTC') &&
        (proof === null || entry.proofKinds.length === 0 || entry.proofKinds.includes(proof)),
    );
  return [
    ...(offers('Spark', 'tx') ? (['Spark'] as const) : []),
    ...(offers('Lightning', null) ? (['Lightning'] as const) : []),
  ];
}

/**
 * Ask a shop's pay link what there is to pay.
 *
 * @param payUrl - The pay URL from the code.
 * @returns The payment and the methods for it, `plain`, or an alert. Never throws.
 */
export async function readOcpOffer(payUrl: string): Promise<OcpOffer> {
  const scan = await fetchOcpPayRequest(payUrl);
  switch (scan.kind) {
    case 'none':
      return { kind: 'plain' };
    case 'timeout':
      return { kind: 'alert', error: 'unreachable' };
    case 'error':
      return { kind: 'alert', error: alertOf(scan.code) };
    case 'request': {
      const methods = walletMethods(scan.request);
      return methods.length === 0
        ? { kind: 'alert', error: 'ocpNoMethod' }
        : { kind: 'request', request: scan.request, methods };
    }
  }
}

/** Codes of the callback after which the pay request is fetched again at once. */
const RESCAN_CODES: readonly (string | null)[] = ['QUOTE_EXPIRED', 'PAYMENT_NOT_PENDING'];
/** Codes of the callback after which it is fetched again once `retryAfter` has passed. */
const LATER_CODES: readonly (string | null)[] = ['TEMPORARILY_UNAVAILABLE', 'RATE_LIMITED'];

/** What {@link getOcpDetails} found; `method` means that this method cannot pay now. */
export type OcpDetailsResult =
  | { kind: 'details'; details: OcpDetails }
  | { kind: 'method' }
  | { kind: 'alert'; error: OcpAlert };

/**
 * Get the transaction details for the method the payer chose. When the quote
 * ran out, the payment is no longer pending, or the shop cannot answer yet, the
 * pay request is fetched again once (after the wait the shop asked for), and
 * the same choice is asked again while the same payment is open.
 *
 * @param payUrl - The pay URL from the code.
 * @param request - The pay request the payer chose from.
 * @param method - The chosen method.
 * @param signal - Ends the wait when the payer leaves.
 * @returns The checked details, or why there are none. Never throws.
 */
export async function getOcpDetails(
  payUrl: string,
  request: OcpPayRequest,
  method: OcpWalletMethod,
  signal: AbortSignal,
): Promise<OcpDetailsResult> {
  const first = await fetchOcpDetails(request, method);
  const rescan = first.kind === 'error' && RESCAN_CODES.includes(first.code);
  const later = first.kind === 'error' && LATER_CODES.includes(first.code);
  if (!rescan && !later) {
    return detailsResult(first);
  }
  if (later) {
    await pause(retryMs(first.retryAfterMs), signal);
  }
  const offer = await readOcpOffer(payUrl);
  if (offer.kind !== 'request') {
    // No payment is open any more: the one the payer saw has ended.
    return {
      kind: 'alert',
      error: offer.kind === 'alert' && offer.error !== 'ocpNoPayment' ? offer.error : 'ocpEnded',
    };
  }
  if (offer.request.payment !== request.payment) {
    return { kind: 'alert', error: 'ocpEnded' };
  }
  return offer.methods.includes(method)
    ? detailsResult(await fetchOcpDetails(offer.request, method))
    : { kind: 'method' };
}

function detailsResult(answer: Awaited<ReturnType<typeof fetchOcpDetails>>): OcpDetailsResult {
  if (answer.kind === 'details') {
    return answer;
  }
  if (answer.kind === 'timeout') {
    return { kind: 'method' };
  }
  const error = answer.kind === 'invalid' ? 'ocpInvalid' : alertOf(answer.code);
  return error === 'ocpNoMethod' ? { kind: 'method' } : { kind: 'alert', error };
}

function retryMs(retryAfterMs: number | null): number {
  return Math.max(retryAfterMs ?? DEFAULT_RETRY_MS, MIN_RETRY_MS);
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
 * Run `work` while no other tab of this browser works on the same payment. The
 * browser frees the lock when a tab closes, and a waiting tab then goes on.
 *
 * @param payment - `quote.payment`.
 * @param wait - Whether to wait for a lock another tab holds.
 * @param work - Runs with `true`, or with `false` when the lock is taken and
 *   `wait` is not set.
 * @returns What `work` returned.
 */
async function withPaymentLock<T>(
  payment: string,
  wait: boolean,
  work: (free: boolean) => Promise<T>,
): Promise<T> {
  // Older browsers have no locks; there the stored payment alone keeps two tabs apart.
  if (navigator.locks === undefined) {
    return work(true);
  }
  return navigator.locks.request(`21gifts.ocp:${payment}`, { ifAvailable: !wait }, (lock) =>
    work(lock !== null),
  ) as Promise<T>;
}

/**
 * The payment this browser already started for a pending payment, unless
 * nothing left the wallet.
 *
 * @param payment - `quote.payment`.
 * @returns It, or `null` when the pending payment may be paid.
 */
export function startedOcpPayment(payment: string): OcpPayment | null {
  return (
    readOcpPayments().find((entry) => entry.payment === payment && entry.state !== 'unsent') ?? null
  );
}

/**
 * What came of a confirmed payment.
 *
 * - `started`: the wallet was asked to send; the stored payment says how it goes on.
 * - `known`: another tab pays this payment, or it was already sent; nothing was sent now.
 * - `notKept`: the browser cannot store the transfer ID, so nothing was sent.
 */
export type OcpSendOutcome =
  | { kind: 'started'; result: WalletSendResult }
  | { kind: 'known'; payment: OcpPayment | null }
  | { kind: 'notKept' };

/** How a payment stands after the wallet was asked to send it. */
function stateAfter(result: WalletSendResult, method: OcpWalletMethod): OcpPayment['state'] {
  if (result.kind === 'paid') {
    return method === 'Spark' ? 'sent' : 'accepted';
  }
  // Only a send the wallet really started can have gone out in spite of its error.
  return result.kind === 'failed' && result.failure.stage === 'send' ? 'sending' : 'unsent';
}

/**
 * Send a confirmed payment once. The payment is stored with its transfer ID
 * first. A payment that is stored already, or that another tab is sending, is
 * not sent. Afterwards it is brought to an end in the background
 * ({@link settleOcpPayment}).
 *
 * @param payment - The payment, without its state.
 * @param send - Sends the prepared payment under `payment.transferId`.
 * @returns What came of it. Rejects only when `send` does.
 */
export async function sendOcpPayment(
  payment: Omit<OcpPayment, 'startedAt' | 'state' | 'reportedAgain' | 'dismissed'>,
  send: () => Promise<WalletSendResult>,
): Promise<OcpSendOutcome> {
  const { transferId, method } = payment;
  const outcome = await withPaymentLock<OcpSendOutcome>(payment.payment, false, async (free) => {
    const known = startedOcpPayment(payment.payment);
    if (!free || known !== null) {
      return { kind: 'known', payment: known };
    }
    const stored = addOcpPayment({
      ...payment,
      startedAt: Date.now(),
      state: 'sending',
      reportedAgain: false,
      dismissed: false,
    });
    if (!stored) {
      return { kind: 'notKept' };
    }
    const result = await send();
    updateOcpPayment(transferId, { state: stateAfter(result, method) });
    if (result.kind === 'failed' && result.sentLate !== undefined) {
      void result.sentLate.then((sent) => {
        if (sent && storedPayment(transferId)?.state === 'sending') {
          updateOcpPayment(transferId, { state: method === 'Spark' ? 'sent' : 'accepted' });
          void settleOcpPayment(transferId);
        }
      });
    }
    return { kind: 'started', result };
  });
  if (outcome.kind === 'started') {
    void settleOcpPayment(transferId);
  }
  return outcome;
}

function storedPayment(transferId: string): OcpPayment | null {
  return readOcpPayments().find((entry) => entry.transferId === transferId) ?? null;
}

/**
 * Look for a payment in the wallet's own list, after a sync.
 *
 * @param payment - The payment.
 * @returns `left` when it left the wallet, `pending` for a Lightning payment
 *   under way, `failed` when it came back, `missing` when the synced list does
 *   not hold it, or `closed` when this wallet is not open or did not sync.
 */
async function findTransfer(
  payment: OcpPayment,
): Promise<'left' | 'pending' | 'failed' | 'missing' | 'closed'> {
  const syncs = useWalletStore.getState().syncCount;
  await refreshWallet({ ensureSynced: true, ignoreFailure: true });
  const { status, identityPubkey, syncCount } = useWalletStore.getState();
  if (status !== 'ready' || identityPubkey !== payment.wallet || syncCount === syncs) {
    return 'closed';
  }
  try {
    const found = await getWalletPayment(payment.transferId);
    if (found.status === 'failed') {
      return 'failed';
    }
    return payment.method === 'Lightning' && found.status === 'pending' ? 'pending' : 'left';
  } catch {
    return 'missing';
  }
}

/** Resolves with the wallet's next sync, or when `signal` aborts. */
function nextSync(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = (): void => {
      unsubscribe();
      signal.removeEventListener('abort', done);
      resolve();
    };
    const unsubscribe = useWalletStore.subscribe((state, before) => {
      if (state.syncCount !== before.syncCount) {
        done();
      }
    });
    signal.addEventListener('abort', done);
  });
}

/** Resolves once the shop's payment has a final status; stays open when that is never told. */
function statusChange(statusUrl: string, signal: AbortSignal): Promise<'final'> {
  return new Promise((resolve) => {
    void waitOcpStatus(statusUrl, signal).then((status) => {
      if (status !== null) {
        resolve('final');
      }
    });
  });
}

/**
 * Ask for new details to report the same transfer under, as section 11.4 item 3
 * allows once.
 *
 * @param payment - The payment whose proof was refused.
 * @returns The new quote and URLs, the wait the shop asked for, or `null` when
 *   the shop gives no new details for this payment.
 */
async function newQuote(
  payment: OcpPayment,
): Promise<Pick<OcpPayment, 'quoteId' | 'proofUrl' | 'statusUrl'> | { retryMs: number } | null> {
  const scan = await fetchOcpPayRequest(payment.payUrl);
  if (scan.kind === 'timeout' || scan.kind === 'none') {
    return { retryMs: DEFAULT_RETRY_MS };
  }
  const answer =
    scan.kind === 'request' && scan.request.payment === payment.payment
      ? await fetchOcpDetails(scan.request, 'Spark')
      : scan;
  if (answer.kind === 'details') {
    const { quoteId, proofUrl, statusUrl } = answer.details;
    return { quoteId, proofUrl, statusUrl };
  }
  if (answer.kind === 'timeout') {
    return { retryMs: DEFAULT_RETRY_MS };
  }
  return answer.kind === 'error' && alertOf(answer.code) === 'ocpBusy'
    ? { retryMs: retryMs(answer.retryAfterMs) }
    : null;
}

/** Codes of a refused proof after which the transfer may be reported once more. */
const REPORT_AGAIN_CODES: readonly (string | null)[] = ['PROOF_REJECTED', 'QUOTE_EXPIRED'];

/** One payment until it has ended or this tab cannot do more for it. */
async function settle(transferId: string): Promise<void> {
  let statusOpen = true;
  for (;;) {
    let payment = storedPayment(transferId);
    if (payment === null || (payment.state !== 'sending' && payment.state !== 'sent')) {
      return;
    }
    const remainingMs = payment.startedAt + OCP_PROOF_WINDOW_MS - Date.now();
    if (payment.state === 'sending') {
      const found = await findTransfer(payment);
      if (found === 'left') {
        updateOcpPayment(transferId, { state: payment.method === 'Spark' ? 'sent' : 'accepted' });
        continue;
      }
      if (found === 'failed' || (found === 'missing' && remainingMs <= 0)) {
        updateOcpPayment(transferId, { state: 'unsent' });
        return;
      }
      if (found === 'closed' && (remainingMs <= 0 || payment.method === 'Lightning')) {
        // Only the open wallet can tell; its next opening starts this again.
        return;
      }
    }
    if (remainingMs <= 0) {
      updateOcpPayment(transferId, { state: 'unconfirmed' });
      return;
    }
    let waitMs = remainingMs;
    let shopUndecided = false;
    if (payment.proofUrl !== null) {
      const { proofUrl, quoteId } = payment;
      const answer = await sendOcpProof({ proofUrl, quoteId, transferId });
      // The send may have been told late while the shop answered.
      payment = storedPayment(transferId) ?? payment;
      if (answer.kind === 'accepted') {
        updateOcpPayment(transferId, { state: 'accepted' });
        return;
      }
      if (answer.kind === 'pending') {
        waitMs = retryMs(answer.retryAfterMs);
        shopUndecided = true;
      } else if (payment.state === 'sent' || answer.code === 'PROOF_REJECTED') {
        // `PROOF_REJECTED` is only said about a transfer the shop has seen.
        const quote =
          !payment.reportedAgain && REPORT_AGAIN_CODES.includes(answer.code)
            ? await newQuote(payment)
            : null;
        if (quote === null) {
          updateOcpPayment(transferId, { state: 'refused' });
          return;
        }
        if (!('retryMs' in quote)) {
          updateOcpPayment(transferId, { ...quote, state: 'sent', reportedAgain: true });
          continue;
        }
        waitMs = quote.retryMs;
      }
    }
    // The wait the shop asked for, cut short by the events that can change the answer.
    const ended = new AbortController();
    const waits: Promise<unknown>[] = [pause(Math.min(waitMs, remainingMs), ended.signal)];
    if (payment.state === 'sending') {
      waits.push(nextSync(ended.signal));
    }
    if (shopUndecided && statusOpen && payment.statusUrl !== null) {
      waits.push(
        statusChange(payment.statusUrl, ended.signal).then(() => {
          // A final status stays final: it cuts only one wait short.
          statusOpen = false;
        }),
      );
    }
    await Promise.race(waits);
    ended.abort();
  }
}

/** The payments this tab is bringing to an end. */
const settling = new Set<string>();

/**
 * Bring a sent payment to an end without ever sending again: an unclear send is
 * looked up in the wallet, and a Spark transfer is reported to the shop until
 * it decides or 15 minutes have passed since the send. Only one tab does this
 * at a time; the next one takes over when that tab closes.
 *
 * @param transferId - The payment's transfer ID.
 * @returns Resolves when the payment has ended or only an open wallet can tell. Never rejects.
 */
export async function settleOcpPayment(transferId: string): Promise<void> {
  const payment = storedPayment(transferId);
  if (payment === null || settling.has(transferId)) {
    return;
  }
  settling.add(transferId);
  try {
    await withPaymentLock(payment.payment, true, () => settle(transferId));
  } finally {
    settling.delete(transferId);
  }
}

/**
 * Go on with every payment of this browser that has not ended: after the app
 * was closed, and when the wallet opens.
 */
export function resumeOcpPayments(): void {
  for (const payment of readOcpPayments()) {
    void settleOcpPayment(payment.transferId);
  }
}

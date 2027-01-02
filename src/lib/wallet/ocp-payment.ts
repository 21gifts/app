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
  checkOcpStatusHold,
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
 * Spark needs a status read the shop holds: after the send, the shop's decision
 * comes only through it. A shop that names no `statusUrl`, or answers that read
 * at once, loses Spark here, before the payer confirms. The check takes the one
 * second a held read has to stay open.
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
    return detailsResult(first, signal);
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
    ? detailsResult(await fetchOcpDetails(offer.request, method), signal)
    : { kind: 'method' };
}

/** What the callback's answer means for the payer; Spark details also need a held status read. */
async function detailsResult(
  answer: Awaited<ReturnType<typeof fetchOcpDetails>>,
  signal: AbortSignal,
): Promise<OcpDetailsResult> {
  if (answer.kind === 'details') {
    const { method, statusUrl } = answer.details;
    if (method === 'Lightning') {
      return answer;
    }
    const status = statusUrl === null ? 'notHeld' : await checkOcpStatusHold(statusUrl, signal);
    if (status === 'held') {
      return answer;
    }
    return status === 'notHeld'
      ? { kind: 'method' }
      : { kind: 'alert', error: status === 'Expired' ? 'ocpExpired' : 'ocpEnded' };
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
        const state = storedPayment(transferId)?.state;
        // The wallet's own word also corrects a payment that counted as not sent.
        if (sent && (state === 'sending' || state === 'unsent')) {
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

function isOpen(payment: OcpPayment): boolean {
  return payment.state === 'sending' || payment.state === 'sent';
}

/** How long the transfer may still be reported (ms); 0 or less when that time is over. */
function remainingMs(payment: OcpPayment): number {
  return payment.startedAt + OCP_PROOF_WINDOW_MS - Date.now();
}

/**
 * Whether the SDK says that its list holds no payment under this ID. Its error
 * has no code of its own for that, only this text; every other error says
 * nothing about the payment.
 */
function saysNotFound(error: unknown, transferId: string): boolean {
  const text = error instanceof Error ? error.message : String(error);
  return text.includes(`Payment with id '${transferId}' not found`);
}

/**
 * Look for a payment in the wallet's list as it stands.
 *
 * @param payment - The payment.
 * @returns `left` when it left the wallet, `failed` when it came back,
 *   `missing` when the SDK says that the list does not hold it, which proves
 *   nothing unless a finished sync completed the list, or `unknown`:
 *   this wallet is not open, the list could not be read, or a Lightning payment
 *   is under way.
 */
async function lookUp(payment: OcpPayment): Promise<'left' | 'failed' | 'missing' | 'unknown'> {
  const { status, identityPubkey } = useWalletStore.getState();
  if (status !== 'ready' || identityPubkey !== payment.wallet) {
    return 'unknown';
  }
  try {
    const found = await getWalletPayment(payment.transferId);
    if (found.status === 'failed') {
      return 'failed';
    }
    return payment.method === 'Lightning' && found.status === 'pending' ? 'unknown' : 'left';
  } catch (error) {
    return saysNotFound(error, payment.transferId) ? 'missing' : 'unknown';
  }
}

/**
 * Ask for new details to report the same transfer under, as section 11.4 item 3
 * allows once.
 *
 * @param payment - The payment whose proof was refused.
 * @returns The new quote and URLs, `later` when the shop cannot answer now, or
 *   `null` when it gives no new details for this payment.
 */
async function newQuote(
  payment: OcpPayment,
): Promise<Pick<OcpPayment, 'quoteId' | 'proofUrl' | 'statusUrl'> | 'later' | null> {
  const scan = await fetchOcpPayRequest(payment.payUrl);
  if (scan.kind === 'timeout' || scan.kind === 'none') {
    return 'later';
  }
  const answer =
    scan.kind === 'request' && scan.request.payment === payment.payment
      ? await fetchOcpDetails(scan.request, 'Spark')
      : scan;
  if (answer.kind === 'details') {
    const { quoteId, proofUrl, statusUrl } = answer.details;
    // The money has left: without a new URL the status is still read where it was held before.
    return { quoteId, proofUrl, statusUrl: statusUrl ?? payment.statusUrl };
  }
  const busy = answer.kind === 'error' && alertOf(answer.code) === 'ocpBusy';
  return busy || answer.kind === 'timeout' ? 'later' : null;
}

/** Codes of a refused proof after which the transfer may be reported once more. */
const REPORT_AGAIN_CODES: readonly (string | null)[] = ['PROOF_REJECTED', 'QUOTE_EXPIRED'];

/**
 * Proofs in a row that got no answer, by transfer ID: each makes the pause
 * before the next one longer.
 */
const lostProofs = new Map<string, number>();

/**
 * The state of an unclear send after a look into the wallet. The SDK answers
 * this read also after a sync that failed, so a transfer its list does not hold
 * changes nothing here; only {@link watch}, which sees the SDK report a finished
 * sync, may conclude from that.
 */
async function settleSend(payment: OcpPayment): Promise<void> {
  const { transferId } = payment;
  await refreshWallet({ ensureSynced: true, ignoreFailure: true });
  const found = await lookUp(payment);
  if (storedPayment(transferId)?.state !== 'sending') {
    // The send itself was told while the wallet was looked through.
    return;
  }
  if (found === 'left') {
    updateOcpPayment(transferId, { state: payment.method === 'Spark' ? 'sent' : 'accepted' });
  } else if (found === 'failed') {
    updateOcpPayment(transferId, { state: 'unsent' });
  }
}

/** One look at an open payment: what the wallet knows, then what the shop says. */
async function settle(transferId: string): Promise<void> {
  const before = storedPayment(transferId);
  if (before?.state === 'sending') {
    await settleSend(before);
  }
  for (;;) {
    let payment = storedPayment(transferId);
    if (payment === null || !isOpen(payment)) {
      return;
    }
    if (remainingMs(payment) <= 0) {
      // An unclear send stays unclear until the wallet can tell.
      if (payment.state === 'sent') {
        updateOcpPayment(transferId, { state: 'unconfirmed' });
      }
      return;
    }
    const { proofUrl, quoteId } = payment;
    if (proofUrl === null) {
      return;
    }
    const answer = await sendOcpProof({ proofUrl, quoteId, transferId });
    if (answer.kind === 'lost') {
      lostProofs.set(transferId, (lostProofs.get(transferId) ?? 0) + 1);
      return;
    }
    lostProofs.delete(transferId);
    if (answer.kind === 'accepted') {
      updateOcpPayment(transferId, { state: 'accepted' });
      return;
    }
    // The send may have been told late while the shop answered.
    payment = storedPayment(transferId) ?? payment;
    // `PROOF_REJECTED` is only said about a transfer the shop has seen.
    if (
      answer.kind === 'pending' ||
      (payment.state !== 'sent' && answer.code !== 'PROOF_REJECTED')
    ) {
      return;
    }
    const quote =
      !payment.reportedAgain && REPORT_AGAIN_CODES.includes(answer.code)
        ? await newQuote(payment)
        : null;
    if (quote === 'later') {
      return;
    }
    if (quote === null) {
      updateOcpPayment(transferId, { state: 'refused' });
      return;
    }
    updateOcpPayment(transferId, { ...quote, state: 'sent', reportedAgain: true });
  }
}

/** Ends what this tab follows for an open payment, by transfer ID. */
const watches = new Map<string, AbortController>();
/** Status URLs that told a final status: each is followed by one look only. */
const finalStatuses = new Set<string>();

/**
 * Follow the events that can change how an open payment stands, until the next
 * look at it: the status read the shop holds, and a wallet sync that settles an
 * unclear send. Nothing is asked on a schedule. When the status read breaks, or
 * the last proof got no answer, the read is opened again by itself, and then the
 * same proof is sent once more, because what happened meanwhile is not known.
 * The one timer asks nobody: it ends the report 15 minutes after the send.
 *
 * An unclear send counts as not sent only here: 15 minutes after it, when the
 * SDK reports a finished sync since this look that began after those 15 minutes,
 * and its list still does not hold the transfer.
 */
function watch(payment: OcpPayment): void {
  const { transferId, statusUrl } = payment;
  const ended = new AbortController();
  watches.set(transferId, ended);
  const leftMs = remainingMs(payment);
  const failures = lostProofs.get(transferId) ?? 0;
  if (statusUrl !== null && leftMs > 0 && (failures > 0 || !finalStatuses.has(statusUrl))) {
    void waitOcpStatus(statusUrl, ended.signal, {
      holds: payment.method === 'Spark',
      failures,
      onReconnect: () => {
        void settleOcpPayment(transferId);
      },
    }).then((status) => {
      if (status !== null && !ended.signal.aborted) {
        finalStatuses.add(statusUrl);
        void settleOcpPayment(transferId);
      }
    });
  }
  if (payment.state === 'sent') {
    void pause(leftMs, ended.signal).then(() => {
      if (!ended.signal.aborted) {
        ended.abort();
        if (storedPayment(transferId)?.state === 'sent') {
          updateOcpPayment(transferId, { state: 'unconfirmed' });
        }
      }
    });
    return;
  }
  let synced = false;
  const unsubscribe = useWalletStore.subscribe((state, before) => {
    const { syncedThroughMs } = state;
    const reported = syncedThroughMs !== before.syncedThroughMs;
    if (!reported && state.syncCount === before.syncCount) {
      return;
    }
    synced ||= reported;
    // The list is complete up to a time at which the transfer had been under way for 15 minutes.
    const complete =
      synced &&
      syncedThroughMs !== null &&
      syncedThroughMs >= payment.startedAt + OCP_PROOF_WINDOW_MS;
    void lookUp(payment).then((found) => {
      if (ended.signal.aborted) {
        return;
      }
      if (found === 'left' || found === 'failed') {
        void settleOcpPayment(transferId);
      } else if (found === 'missing' && complete) {
        ended.abort();
        if (storedPayment(transferId)?.state === 'sending') {
          updateOcpPayment(transferId, { state: 'unsent' });
        }
      }
    });
  });
  ended.signal.addEventListener('abort', unsubscribe);
}

/** The payments this tab looks at, each with whether an event came in meanwhile. */
const settling = new Map<string, boolean>();

/**
 * Look at a sent payment once, without ever sending again: an unclear send is
 * looked up in the wallet, and a Spark transfer is reported to the shop while
 * 15 minutes have not passed since the send. While the payment stays open, this
 * tab then follows its events. Each event calls this again: the app comes to
 * the front or back online, the wallet opens or tells of the send, the shop's
 * status turns final, the broken connection to the shop stands again, or the
 * payer asks. Only one tab looks at a time, and an
 * event during a look is followed by one more.
 *
 * @param transferId - The payment's transfer ID.
 * @returns Resolves after the look. Never rejects.
 */
export async function settleOcpPayment(transferId: string): Promise<void> {
  if (settling.has(transferId)) {
    settling.set(transferId, true);
    return;
  }
  let payment = storedPayment(transferId);
  watches.get(transferId)?.abort();
  watches.delete(transferId);
  try {
    do {
      if (payment === null || !isOpen(payment)) {
        return;
      }
      settling.set(transferId, true);
      await withPaymentLock(payment.payment, true, () => {
        settling.set(transferId, false);
        return settle(transferId);
      });
      payment = storedPayment(transferId);
    } while (settling.get(transferId) === true);
  } finally {
    settling.delete(transferId);
  }
  if (payment !== null && isOpen(payment)) {
    watch(payment);
  }
}

/**
 * Look again at every payment of this browser that has not ended: when the app
 * starts, comes to the front, or is back online, and when the wallet opens.
 */
export function resumeOcpPayments(): void {
  for (const payment of readOcpPayments()) {
    void settleOcpPayment(payment.transferId);
  }
}

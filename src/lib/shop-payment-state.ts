/**
 * What the payment page shows for one shop payment, and what it reads next:
 * one pure function decides both, for every event and in every order.
 *
 * Each fact has one source. Only an event of the api says in which state a
 * payment is; the pay link and the invoice detail say how it can be paid, and
 * never that it was replaced, paid, or ended.
 *
 * | State of the payment  | Source: the newest event says               | The page offers          |
 * | --------------------- | ------------------------------------------- | ------------------------ |
 * | being checked         | nothing yet, or `open` while the api still  | nothing; it says that it |
 * |                       | compares it, or the connection broke since  | checks the payment       |
 * | open (`current`)      | `Pending` with `open`, compared             | invoice and methods      |
 * | on its way            | `Pending` with `accepted`                   | nothing                  |
 * | ended, not closed     | `Pending` with `ended`                      | nothing                  |
 * | paid (`final`)        | `Completed` with `paid`                     | nothing                  |
 * | replaced              | `Cancelled` with `ended`, or `gone`         | leaves the page          |
 * | closed                | `Expired` with `ended`                      | leaves the page          |
 * | sats or payment other | an event for other sats or another payment  | leaves the page          |
 *
 * Any other pair of statuses is no event: it counts as `broken`. A payment on
 * its way or ended shows that status at once, and beside it that the page checks
 * the payment until the api compared it (`current`) and while the connection is
 * broken.
 *
 * `—` leaves the state as it is. "Ours" is an event of the api that names the
 * charge (till) or the payment (payer) the page shows; for a charge, another
 * payment than the one told before counts like other sats. Every read removes the
 * invoice before it starts, and only the answer of the read that runs counts.
 *
 * | Event                                     | Till, payment unknown              | Payment known, not accepted           | Accepted, or ended but not closed | Paid |
 * | ----------------------------------------- | ---------------------------------- | ------------------------------------- | --------------------------------- | ---- |
 * | told: not ours                            | —                                  | —                                     | —                                 | —    |
 * | told: ours, other sats, or refused before | contradicted                       | contradicted                          | contradicted                      | —    |
 * | told: open                                | detail of its pay request, or link | —, or link when it has nothing to show | link                             | —    |
 * | told: accepted or ended                   | status, no invoice                 | status, no invoice                    | status                            | —    |
 * | told: paid                                | paid                               | paid                                  | paid                              | —    |
 * | told: closed unpaid                       | contradicted                       | contradicted (payer: replaced or closed) | as before it                   | —    |
 * | gone                                      | contradicted                       | contradicted                          | contradicted                      | —    |
 * | broken                                    | error, until the api tells         | nothing kept to pay with; once the api tells open, link | checked until the api tells | — |
 * | link: this payment, these sats            | waits for the api to tell          | detail                                | dropped                           | —    |
 * | link: another payment, or other sats      | waits for the api to tell          | expired, followed on                  | dropped                           | —    |
 * | link: no payment                          | error                              | expired, followed on                  | dropped                           | —    |
 * | link: unreadable                          | error                              | error                                 | dropped                           | —    |
 * | detail: invoice for these sats            | cannot happen                      | invoice                               | dropped                           | —    |
 * | detail: invoice for other sats            | cannot happen                      | contradicted, and refused from then on (payer: error, followed on) | dropped | —   |
 * | detail: no longer pending                 | cannot happen                      | link, then detail once more, then expired | dropped                       | —    |
 * | detail: may already be paid (`busy`)      | cannot happen                      | its error, withheld                   | dropped                           | —    |
 * | detail: any other refusal                 | cannot happen                      | its error                             | dropped                           | —    |
 * | retry                                     | the page starts again              | link                                  | not offered                       | —    |
 *
 * "Withheld" takes the methods away, and no later pay link brings them back:
 * only a detail read after it, which the api answers once no payment is on its
 * way any more, does.
 *
 * "Expired" takes the methods and the invoice away. "Followed on" keeps the
 * connection: a wallet can have paid from the sticker before the read, and only
 * the event tells that from a replacement.
 *
 * "Contradicted" ends this payment on the page at once, its status included:
 * a till loads its charge again once and then shows an error, a payer is
 * asked for the amount again.
 */

import {
  namesPayment,
  type ShopInvoiceRead,
  type ShopPayLink,
  type ShopPaymentStatus,
  type ShopPaymentTold,
  type ShopPayRequest,
} from '@/lib/shop-payment';

/** What the page shows a payment for: the till's charge, or the amount this payer entered. */
export type ShopPaymentSubject =
  { kind: 'till'; charge: string; sats: number } | { kind: 'payer'; payment: string; sats: number };

/** Why a shown payment has no invoice. */
export type ShopInvoiceError = Exclude<ShopInvoiceRead['kind'], 'invoice' | 'other-sats'>;

/** A read that runs: of the pay link without `request`, else of that request's Lightning detail. */
export interface ShopPaymentRead {
  /** Number of the read; the first one is 1. */
  id: number;
  /** The pay request whose detail is read, or `null` for the pay link. */
  request: ShopPayRequest | null;
  /** Whether the api holds a pay-link read until a payment opens. */
  held: boolean;
  /** Whether this goes on after the api answered that the payment was not pending. */
  again: boolean;
}

/** One state of the payment on the page. */
export interface ShopPaymentState {
  subject: ShopPaymentSubject;
  /** Whether the page already loaded this charge again once. */
  reloaded: boolean;
  /** Payments whose invoice was for other sats than the page showed for them. */
  refused: ReadonlySet<string>;
  /** The payment's id; `null` until the api names the payment of a till's charge. */
  payment: string | null;
  /** Its status; `null` until the api told it for this subject and these sats. */
  status: ShopPaymentStatus | null;
  /** Paid: nothing changes any more. */
  final: boolean;
  /**
   * Whether `status` is known to hold now: the newest event said so after the
   * api compared it with its sources, and the connection stands since. Until
   * then the page says that it checks the payment, and only an open payment that
   * is current may offer a way to pay.
   */
  current: boolean;
  /** Whether the api said that a payment may be on its way, and no detail has answered since. */
  withheld: boolean;
  /** The pay request whose methods can be used, or `null`. */
  request: ShopPayRequest | null;
  /** The BOLT11 and its deadline (ISO 8601), or `null`. */
  invoice: { pr: string; expiresAt: string } | null;
  error: ShopInvoiceError | null;
  /** The read that runs, or `null`. */
  read: ShopPaymentRead | null;
  /** Reads started so far. */
  reads: number;
  /**
   * How this payment leaves the page: `reload` the pay profile, show the
   * charge with an error (`failed`), ask for the amount because this one was
   * `replaced`, or show the amount form after it `closed`. `null` while it stays.
   */
  leave: 'reload' | 'failed' | 'replaced' | 'closed' | null;
}

/** What can happen to a payment on the page. */
export type ShopPaymentEvent =
  | ShopPaymentTold
  | { type: 'gone' }
  /** The connection to the api broke, or brought something unreadable. */
  | { type: 'broken' }
  | { type: 'link'; read: number; link: ShopPayLink }
  | { type: 'detail'; read: number; detail: ShopInvoiceRead }
  | { type: 'retry' };

/** Starts a read and removes the invoice and its error before it. */
function startRead(
  state: ShopPaymentState,
  request: ShopPayRequest | null,
  again = false,
): ShopPaymentState {
  const id = state.reads + 1;
  return {
    ...state,
    reads: id,
    read: { id, request, held: state.payment === null, again },
    invoice: null,
    error: null,
  };
}

/** The payment leaves the page with everything it showed. */
function leaving(
  state: ShopPaymentState,
  leave: NonNullable<ShopPaymentState['leave']>,
): ShopPaymentState {
  return {
    ...state,
    status: null,
    current: false,
    request: null,
    invoice: null,
    error: null,
    read: null,
    leave,
  };
}

/** The payment is not what the page shows it for. */
function contradicted(state: ShopPaymentState): ShopPaymentState {
  if (state.subject.kind === 'payer') {
    return leaving(state, 'replaced');
  }
  return leaving(state, state.reloaded ? 'failed' : 'reload');
}

/** Nothing offers a way to pay the payment any more; what became of it, only the api tells. */
function expired(state: ShopPaymentState): ShopPaymentState {
  return { ...state, request: null, read: null, error: 'expired' };
}

/**
 * The connection broke. What was read before says nothing about the payment any more: another
 * wallet can have started to pay it meanwhile. So all of it goes, the read that runs too, and the
 * pay link is read again once the api tells that the payment is open.
 */
function onBroken(state: ShopPaymentState): ShopPaymentState {
  if (state.payment === null) {
    return { ...state, request: null, read: null, error: 'failed' };
  }
  return {
    ...state,
    status: state.status === 'open' ? null : state.status,
    current: false,
    request: null,
    invoice: null,
    error: null,
    read: null,
  };
}

/** The api told the state of a payment. */
function onTold(state: ShopPaymentState, event: ShopPaymentTold): ShopPaymentState {
  const { subject } = state;
  const isOurs =
    subject.kind === 'till' ? event.charge === subject.charge : event.payment === subject.payment;
  if (!isOurs) {
    return state;
  }
  const isOther = state.payment !== null && event.payment !== state.payment;
  if (isOther || event.sats !== subject.sats || state.refused.has(event.payment)) {
    return contradicted(state);
  }
  if (event.final && event.status !== 'paid') {
    return subject.kind === 'payer' && !event.replaced
      ? leaving(state, 'closed')
      : contradicted(state);
  }
  const told = {
    ...state,
    payment: event.payment,
    status: event.status,
    final: event.final,
    current: !event.comparing,
  };
  if (event.status !== 'open') {
    return { ...told, request: null, invoice: null, error: null, read: null };
  }
  if (state.status === 'open') {
    return told;
  }
  if (state.request === null) {
    return state.read === null ? startRead(told, null) : told;
  }
  if (state.payment !== null) {
    return told;
  }
  // The pay link answered before the api named the payment of this charge. One that named another
  // payment is read again: it can have been older than this event.
  return namesPayment(state.request, event.payment, subject.sats)
    ? startRead(told, state.request)
    : startRead({ ...told, request: null }, null);
}

/** The pay link answered the read that runs. */
function onLink(
  state: ShopPaymentState,
  read: ShopPaymentRead,
  link: ShopPayLink,
): ShopPaymentState {
  const { payment, subject } = state;
  if (link.kind === 'error' || (link.kind === 'none' && payment === null)) {
    return { ...state, read: null, error: 'failed' };
  }
  if (link.kind === 'none') {
    // Also right after a payer opened it: a wallet can have paid from the sticker already.
    return expired(state);
  }
  if (payment === null) {
    return { ...state, request: link.request, read: null };
  }
  return namesPayment(link.request, payment, subject.sats)
    ? startRead(
        { ...state, request: state.withheld ? null : link.request },
        link.request,
        read.again,
      )
    : expired(state);
}

/** The Lightning detail answered the read that runs. */
function onDetail(
  state: ShopPaymentState,
  request: ShopPayRequest,
  again: boolean,
  detail: ShopInvoiceRead,
): ShopPaymentState {
  const done = { ...state, read: null };
  switch (detail.kind) {
    case 'invoice':
      return {
        ...done,
        withheld: false,
        request,
        invoice: { pr: detail.pr, expiresAt: detail.expiresAt },
      };
    case 'busy':
      return { ...done, withheld: true, request: null, error: 'busy' };
    case 'other-sats':
      // A payer's payment is followed on: asking for the amount again could pay it twice.
      return state.subject.kind === 'payer'
        ? { ...done, request: null, error: 'failed' }
        : contradicted({ ...done, refused: new Set([...state.refused, request.payment]) });
    case 'expired':
      return again ? expired(done) : startRead({ ...done, request: null }, null, true);
    case 'unavailable':
      if (state.withheld) {
        // It can come from the pay link alone, which does not say whether a payment is on its way.
        return { ...done, error: 'unavailable' };
      }
      return {
        ...done,
        request: {
          ...request,
          methods: request.methods.filter(({ method }) => method !== 'Lightning'),
        },
        error: 'unavailable',
      };
    default:
      return { ...done, error: detail.kind };
  }
}

/**
 * Starts to show the payment of a charge or of an entered amount.
 *
 * @param subject - What the page shows the payment for.
 * @param reloaded - Whether the page already loaded this charge again once.
 * @param refused - Payments whose invoice was for other sats.
 * @returns The state, with the first read of the pay link.
 */
export function startShopPayment(
  subject: ShopPaymentSubject,
  reloaded: boolean,
  refused: ReadonlySet<string>,
): ShopPaymentState {
  return startRead(
    {
      subject,
      reloaded,
      refused,
      payment: subject.kind === 'payer' ? subject.payment : null,
      status: null,
      final: false,
      current: false,
      withheld: false,
      request: null,
      invoice: null,
      error: null,
      read: null,
      reads: 0,
      leave: null,
    },
    null,
  );
}

/**
 * The next state of a shown payment (see the table of this file). Pure.
 *
 * @param state - The state before the event.
 * @param event - What happened.
 * @returns The state to show; `read` names the read to start, `leave` how the payment leaves.
 */
export function nextShopPayment(
  state: ShopPaymentState,
  event: ShopPaymentEvent,
): ShopPaymentState {
  if (state.final || state.leave !== null) {
    return state;
  }
  switch (event.type) {
    case 'told':
      return onTold(state, event);
    case 'gone':
      return contradicted(state);
    case 'broken':
      return onBroken(state);
    case 'retry':
      return startRead(state, null);
    case 'link':
      return state.read?.id === event.read ? onLink(state, state.read, event.link) : state;
    case 'detail': {
      const { read } = state;
      return read?.id === event.read && read.request !== null
        ? onDetail(state, read.request, read.again, event.detail)
        : state;
    }
  }
}

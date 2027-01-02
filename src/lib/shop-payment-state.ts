/**
 * What the payment page shows for one shop payment, and what it reads next:
 * one pure function decides both, for every event and in every order.
 *
 * `—` leaves the state as it is. "Ours" is an event of the api that names the
 * charge (till) or the payment (payer) the page shows; for a charge, another
 * payment than the one told before counts like other sats. Every read removes the
 * invoice before it starts, and only the answer of the read that runs counts.
 *
 * | Event                                     | Till, payment unknown             | Payment open                          | Accepted, or ended but not closed | Paid |
 * | ----------------------------------------- | --------------------------------- | ------------------------------------- | --------------------------------- | ---- |
 * | told: not ours                            | —                                 | —                                     | —                                 | —    |
 * | told: ours, other sats, or refused before | contradicted                      | contradicted                          | contradicted                      | —    |
 * | told: open                                | detail of its pay request, or link | —, or link when it has nothing to show | link                              | —    |
 * | told: accepted or ended                   | status, no invoice                | status, no invoice                    | status                            | —    |
 * | told: paid                                | paid                              | paid                                  | paid                              | —    |
 * | told: closed unpaid                       | contradicted                      | contradicted (payer: closed)          | contradicted (payer: closed)      | —    |
 * | gone                                      | contradicted                      | contradicted                          | contradicted                      | —    |
 * | broken                                    | error, until the api tells        | —                                     | —                                 | —    |
 * | link: this payment, these sats            | waits for the api to tell         | detail                                | dropped                           | —    |
 * | link: another payment                     | waits for the api to tell         | first read contradicted, later expired | dropped                           | —    |
 * | link: no payment                          | error                             | expired (payer's first read: contradicted) | dropped                       | —    |
 * | link: unreadable                          | error                             | error                                 | dropped                           | —    |
 * | detail: invoice for these sats            | cannot happen                     | invoice                               | dropped                           | —    |
 * | detail: invoice for other sats            | cannot happen                     | contradicted, and refused from then on | dropped                          | —    |
 * | detail: no longer pending                 | cannot happen                     | link, then detail once more           | dropped                           | —    |
 * | detail: any other refusal                 | cannot happen                     | its error                             | dropped                           | —    |
 * | retry                                     | the page starts again             | link                                  | not offered                       | —    |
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
  return { ...state, status: null, request: null, invoice: null, error: null, read: null, leave };
}

/** The payment is not what the page shows it for. */
function contradicted(state: ShopPaymentState): ShopPaymentState {
  if (state.subject.kind === 'payer') {
    return leaving(state, 'replaced');
  }
  return leaving(state, state.reloaded ? 'failed' : 'reload');
}

/** The pay link does not name the payment, so it offers no way to pay it. */
function notNamed(state: ShopPaymentState, isContradiction: boolean): ShopPaymentState {
  return isContradiction
    ? contradicted(state)
    : { ...state, request: null, read: null, error: 'expired' };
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
    return subject.kind === 'payer' ? leaving(state, 'closed') : contradicted(state);
  }
  const told = {
    ...state,
    payment: event.payment,
    status: event.status,
    final: event.final,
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
  // The pay link answered before the api named the payment of this charge.
  return namesPayment(state.request, event.payment, subject.sats)
    ? startRead(told, state.request)
    : contradicted(state);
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
  const isFirst = read.id === 1;
  if (link.kind === 'none') {
    // Right after a payer opened it, the payment cannot be accepted yet: something replaced it.
    return notNamed(state, isFirst && subject.kind === 'payer');
  }
  if (payment === null) {
    return { ...state, request: link.request, read: null };
  }
  return namesPayment(link.request, payment, subject.sats)
    ? startRead({ ...state, request: link.request }, link.request, read.again)
    : notNamed(state, isFirst);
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
      return { ...done, invoice: { pr: detail.pr, expiresAt: detail.expiresAt } };
    case 'other-sats':
      return contradicted({ ...done, refused: new Set([...state.refused, request.payment]) });
    case 'expired':
      return again
        ? { ...done, error: 'expired' }
        : startRead({ ...done, request: null }, null, true);
    case 'unavailable':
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
      return state.payment === null
        ? { ...state, request: null, read: null, error: 'failed' }
        : state;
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

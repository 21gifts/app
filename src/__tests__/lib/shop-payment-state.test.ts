import { describe, expect, it } from 'vitest';
import type { ShopInvoiceRead, ShopPaymentTold, ShopPayRequest } from '@/lib/shop-payment';
import {
  nextShopPayment,
  startShopPayment,
  type ShopPaymentEvent,
  type ShopPaymentState,
} from '@/lib/shop-payment-state';

const TILL = { kind: 'till', charge: 'c1', sats: 21 } as const;
const PAYER = { kind: 'payer', payment: 'p1', sats: 21 } as const;
const INVOICE: ShopInvoiceRead = {
  kind: 'invoice',
  pr: 'lnbc210n1shop',
  expiresAt: '2999-01-01T00:00:00.000Z',
};
const SHOWN_INVOICE = { pr: 'lnbc210n1shop', expiresAt: '2999-01-01T00:00:00.000Z' };
const GONE: ShopPaymentEvent = { type: 'gone' };
const BROKEN: ShopPaymentEvent = { type: 'broken' };
const RETRY: ShopPaymentEvent = { type: 'retry' };

/** A pay request of payment p1 for 21 sats. */
function request(patch: Partial<ShopPayRequest> = {}): ShopPayRequest {
  return {
    callback: 'https://21.gifts/lnurlp/cb/ada',
    metadata: '[]',
    quoteId: 'q1',
    quoteExpiresAt: '2999-01-01T00:00:00.000Z',
    payment: 'p1',
    amountSats: 21,
    methods: [
      { method: 'Lightning', assets: ['BTC'] },
      { method: 'Spark', assets: ['BTC'] },
    ],
    ...patch,
  };
}

function till(reloaded = false, refused: string[] = []): ShopPaymentState {
  return startShopPayment(TILL, reloaded, new Set(refused));
}

function payer(): ShopPaymentState {
  return startShopPayment(PAYER, false, new Set());
}

/** The state after every event, in this order. */
function after(state: ShopPaymentState, ...events: ShopPaymentEvent[]): ShopPaymentState {
  return events.reduce(nextShopPayment, state);
}

/** The api tells payment p1 of charge c1 for 21 sats. */
function told(
  status: ShopPaymentTold['status'],
  patch: Partial<ShopPaymentTold> = {},
): ShopPaymentTold {
  return {
    type: 'told',
    payment: 'p1',
    charge: 'c1',
    sats: 21,
    status,
    final: status === 'paid',
    replaced: false,
    comparing: false,
    ...patch,
  };
}

/** The api tells that payment p1 closed unpaid: another one took its place, or its time is over. */
function closed(how: 'replaced' | 'expired'): ShopPaymentTold {
  return told('ended', { final: true, replaced: how === 'replaced' });
}

/** Whether the page may offer a way to pay, and which ways the state still holds. */
function offer({ current, request: held, invoice }: ShopPaymentState): object {
  return { current, methods: held !== null, invoice: invoice !== null };
}

/** Read `read` of the pay link names a pay request. */
function link(read: number, patch: Partial<ShopPayRequest> = {}): ShopPaymentEvent {
  return { type: 'link', read, link: { kind: 'payment', request: request(patch) } };
}

function noLink(read: number, kind: 'none' | 'error'): ShopPaymentEvent {
  return { type: 'link', read, link: { kind } };
}

function detail(read: number, answer: ShopInvoiceRead = INVOICE): ShopPaymentEvent {
  return { type: 'detail', read, detail: answer };
}

/** What the page shows of a state. */
function view({ payment, status, invoice, error, leave, read }: ShopPaymentState): object {
  return {
    payment,
    status,
    invoice,
    error,
    leave,
    reads: read === null ? null : read.request === null ? 'link' : 'detail',
  };
}

const STAYS = { error: null, leave: null };
const NOTHING = { invoice: null, error: null, reads: null };

/** Each subject with its payment open and its invoice shown. */
const OPEN: [string, () => ShopPaymentState][] = [
  ['a till', () => after(till(), link(1), told('open'), detail(2))],
  ['a payer', () => after(payer(), told('open'), link(1), detail(2))],
];

/** The same after the payment was accepted or ended. */
const MOVED: [string, () => ShopPaymentState][] = OPEN.flatMap(([name, open]) =>
  (['accepted', 'ended'] as const).map((status): [string, () => ShopPaymentState] => [
    `${name}, ${status}`,
    () => after(open(), told(status)),
  ]),
);

describe('startShopPayment', () => {
  it('reads the pay link first: held for a till, whose payment nobody named yet, at once for a payer', () => {
    expect(till().read).toEqual({ id: 1, request: null, held: true, again: false });
    expect(view(till())).toEqual({
      payment: null,
      status: null,
      invoice: null,
      ...STAYS,
      reads: 'link',
    });
    expect(payer().read).toEqual({ id: 1, request: null, held: false, again: false });
    expect(payer().payment).toBe('p1');
  });
});

describe('nextShopPayment: told', () => {
  it.each(OPEN)('ignores what is not of the charge or the payment of %s', (_name, open) => {
    const state = open();
    const other = told('paid', { payment: 'p2', charge: 'c2' });
    expect(nextShopPayment(state, other)).toBe(state);
  });

  it('asks a till for the charge, also for the same sats, and a payer for the payment', () => {
    const unknown = till();
    expect(nextShopPayment(unknown, told('paid', { charge: 'c2' }))).toBe(unknown);
    expect(nextShopPayment(unknown, told('paid', { charge: null }))).toBe(unknown);
    const entered = payer();
    expect(nextShopPayment(entered, told('paid', { payment: 'p2', charge: null }))).toBe(entered);
  });

  it.each(['open', 'accepted', 'ended', 'paid'] as const)(
    'ends a payment the api tells for other sats at once, with %s and without a status',
    (status) => {
      for (const [, state] of [...OPEN, ...MOVED]) {
        const ended = nextShopPayment(state(), told(status, { sats: 22 }));
        expect(ended.status).toBeNull();
        expect(ended.invoice).toBeNull();
        expect(ended.request).toBeNull();
        expect(ended.leave).toBe(ended.subject.kind === 'till' ? 'reload' : 'replaced');
      }
      expect(nextShopPayment(till(), told(status, { sats: 22 })).leave).toBe('reload');
      expect(nextShopPayment(till(true), told(status, { sats: 22 })).leave).toBe('failed');
    },
  );

  it('ends a payment when the api tells another one for the same charge and sats', () => {
    for (const status of ['open', 'accepted', 'paid'] as const) {
      const state = after(
        till(),
        link(1),
        told('open'),
        detail(2),
        told(status, { payment: 'p2' }),
      );
      expect(state.leave).toBe('reload');
      expect(state.status).toBeNull();
      expect(state.invoice).toBeNull();
    }
  });

  it("reads a payer's detail once, whether the pay link answers before or after the api tells", () => {
    const linkFirst = after(payer(), link(1), told('open'));
    expect(linkFirst).toEqual(after(payer(), told('open'), link(1)));
    expect(linkFirst.reads).toBe(2);
    expect(linkFirst.read?.request).toEqual(request());
  });

  it('never shows a payment again whose invoice was for other sats', () => {
    for (const status of ['open', 'paid'] as const) {
      const state = nextShopPayment(till(true, ['p1']), told(status));
      expect(state.leave).toBe('failed');
      expect(state.status).toBeNull();
    }
  });

  it('reads the detail of a payment it learned from both the pay link and the api, in both orders', () => {
    const linkFirst = after(till(), link(1), told('open'));
    const toldFirst = after(till(), told('open'), link(1));
    for (const state of [linkFirst, toldFirst]) {
      expect(view(state)).toEqual({
        payment: 'p1',
        status: 'open',
        invoice: null,
        ...STAYS,
        reads: 'detail',
      });
      expect(state.read?.request).toEqual(request());
      expect(nextShopPayment(state, detail(2)).invoice).toEqual(SHOWN_INVOICE);
    }
  });

  it('reads the pay link again when it could not be read before the api told', () => {
    const state = after(till(), noLink(1, 'none'), told('open'));
    expect(view(state)).toEqual({
      payment: 'p1',
      status: 'open',
      invoice: null,
      ...STAYS,
      reads: 'link',
    });
    expect(state.read?.held).toBe(false);
  });

  it('takes the payment of a charge from the api alone when the pay link names another one', () => {
    // An answer from before the event is read again.
    const linkFirst = after(till(), link(1, { payment: 'p2' }), told('open'));
    expect(view(linkFirst)).toEqual({
      payment: 'p1',
      status: 'open',
      invoice: null,
      ...STAYS,
      reads: 'link',
    });
    expect(linkFirst.request).toBeNull();
    for (const state of [
      nextShopPayment(linkFirst, link(2, { payment: 'p2' })),
      after(till(), told('open'), link(1, { payment: 'p2' })),
    ]) {
      expect(view(state)).toMatchObject({ payment: 'p1', error: 'expired', leave: null });
      expect(nextShopPayment(state, told('paid')).status).toBe('paid');
    }
  });

  it.each(OPEN)('changes nothing when the api repeats open to %s', (_name, open) => {
    expect(nextShopPayment(open(), told('open'))).toEqual(open());
  });

  it.each(MOVED)('reads the pay link for a payment that is open again: %s', (_name, moved) => {
    const state = nextShopPayment(moved(), told('open'));
    expect(view(state)).toEqual({
      payment: 'p1',
      status: 'open',
      invoice: null,
      ...STAYS,
      reads: 'link',
    });
  });

  it.each(['accepted', 'ended'] as const)(
    'shows %s without an invoice, from every state, also first after a reload',
    (status) => {
      for (const state of [till(), payer(), ...[...OPEN, ...MOVED].map(([, one]) => one())]) {
        const next = nextShopPayment(state, told(status));
        expect(view(next)).toEqual({ payment: 'p1', status, ...STAYS, ...NOTHING });
        expect(next.request).toBeNull();
        expect(next.final).toBe(false);
        // Its settlement follows over the same connection.
        expect(nextShopPayment(next, told('paid')).status).toBe('paid');
      }
    },
  );

  it('shows paid from every state, and nothing changes it afterwards', () => {
    for (const state of [till(), payer(), ...[...OPEN, ...MOVED].map(([, one]) => one())]) {
      const paid = nextShopPayment(state, told('paid'));
      expect(view(paid)).toEqual({ payment: 'p1', status: 'paid', ...STAYS, ...NOTHING });
      for (const event of [
        told('open'),
        told('paid', { sats: 22 }),
        GONE,
        BROKEN,
        RETRY,
        link(1),
        detail(2, { kind: 'other-sats' }),
      ]) {
        expect(nextShopPayment(paid, event)).toBe(paid);
      }
    }
  });

  it('keeps paid when the invoice read before it answers later, for these sats or for others', () => {
    const reading = after(till(), link(1), told('open'));
    for (const answer of [INVOICE, { kind: 'other-sats' } as const]) {
      const paidFirst = after(reading, told('paid'), detail(2, answer));
      expect(view(paidFirst)).toEqual({ payment: 'p1', status: 'paid', ...STAYS, ...NOTHING });
    }
    // In the other order the contradiction comes first, and paid is not shown for these sats.
    const otherFirst = after(reading, detail(2, { kind: 'other-sats' }), told('paid'));
    expect(otherFirst.leave).toBe('reload');
    expect(otherFirst.status).toBeNull();
  });

  it.each([
    ['replaced', 'replaced'],
    ['expired', 'closed'],
  ] as const)(
    'ends a payment that closed unpaid, %s: a till is loaded again, a payer is back at the form',
    (how, leave) => {
      for (const state of [till(), payer(), ...[...OPEN, ...MOVED].map(([, one]) => one())]) {
        const next = nextShopPayment(state, closed(how));
        expect(next.leave).toBe(next.subject.kind === 'till' ? 'reload' : leave);
        expect(next.status).toBeNull();
      }
      expect(nextShopPayment(till(true), closed(how)).leave).toBe('failed');
    },
  );
});

describe('nextShopPayment: gone and broken', () => {
  it('ends what the api does not know, in every state', () => {
    for (const state of [till(), payer(), ...[...OPEN, ...MOVED].map(([, one]) => one())]) {
      expect(nextShopPayment(state, GONE).leave).toBe(
        state.subject.kind === 'till' ? 'reload' : 'replaced',
      );
    }
    expect(nextShopPayment(till(true), GONE).leave).toBe('failed');
  });

  it('shows an error for a till nobody named a payment of, until the api tells', () => {
    const broken = after(till(), link(1), BROKEN);
    expect(view(broken)).toEqual({
      payment: null,
      status: null,
      invoice: null,
      error: 'failed',
      leave: null,
      reads: null,
    });
    expect(view(nextShopPayment(broken, told('open')))).toMatchObject({
      status: 'open',
      error: null,
      reads: 'link',
    });
  });

  it('keeps a known payment on a break, and nothing that was read for it', () => {
    for (const state of [payer(), ...[...OPEN, ...MOVED].map(([, one]) => one())]) {
      expect(nextShopPayment(state, BROKEN)).toEqual({
        ...state,
        status: state.status === 'open' ? null : state.status,
        current: false,
        request: null,
        invoice: null,
        read: null,
      });
    }
  });

  it('drops a read that runs when the connection breaks, and its error', () => {
    const reading = after(payer(), told('open'), link(1));
    const broken = nextShopPayment(reading, BROKEN);
    expect(nextShopPayment(broken, detail(2))).toBe(broken);
    const failed = nextShopPayment(reading, detail(2, { kind: 'failed' }));
    expect(nextShopPayment(failed, BROKEN).error).toBeNull();
  });
});

describe('nextShopPayment: what may be offered', () => {
  const NOTHING_OFFERED = { current: true, methods: false, invoice: false };
  const HELD_BACK = { current: false, methods: true, invoice: true };
  const OFFERED = { current: true, methods: true, invoice: true };

  it("offers a payer's invoice only after the api told the payment open", () => {
    // The detail answers first: a wallet can have paid from the sticker meanwhile.
    const read = after(payer(), link(1), detail(2));
    expect(offer(read)).toEqual(HELD_BACK);
    expect(offer(nextShopPayment(read, told('open')))).toEqual(OFFERED);
    for (const status of ['accepted', 'ended', 'paid'] as const) {
      expect(offer(nextShopPayment(read, told(status)))).toEqual(NOTHING_OFFERED);
    }
  });

  it.each(OPEN)('waits with %s while the api still compares the state', (_name, open) => {
    const comparing = nextShopPayment(open(), told('open', { comparing: true }));
    expect(comparing.status).toBe('open');
    expect(offer(comparing)).toEqual(HELD_BACK);
    expect(offer(nextShopPayment(comparing, told('open')))).toEqual(OFFERED);
    expect(offer(nextShopPayment(comparing, told('accepted')))).toEqual(NOTHING_OFFERED);
  });

  it.each(['accepted', 'ended'] as const)(
    'knows %s as being checked until the api compared it, and again after a break',
    (status) => {
      for (const state of [till(), payer(), ...[...OPEN, ...MOVED].map(([, one]) => one())]) {
        const comparing = nextShopPayment(state, told(status, { comparing: true }));
        expect(comparing).toMatchObject({ status, current: false, request: null, invoice: null });
        const compared = nextShopPayment(comparing, told(status));
        expect(compared).toEqual({ ...comparing, current: true });
        expect(nextShopPayment(compared, BROKEN)).toEqual(comparing);
      }
    },
  );

  it.each(OPEN)(
    'offers %s after a break only with an invoice read since, and a current event',
    (_name, open) => {
      const broken = nextShopPayment(open(), BROKEN);
      expect(offer(broken)).toEqual({ current: false, methods: false, invoice: false });
      expect(offer(nextShopPayment(broken, told('accepted')))).toEqual(NOTHING_OFFERED);
      const reopened = nextShopPayment(broken, told('open'));
      expect(offer(reopened)).toEqual(NOTHING_OFFERED);
      expect(view(reopened)).toMatchObject({ status: 'open', error: null, reads: 'link' });
      // The invoice of before is gone for good: a transfer that settles since keeps it away.
      const held = after(reopened, link(3), detail(4, { kind: 'busy' }));
      expect(offer(held)).toEqual(NOTHING_OFFERED);
      expect(offer(after(reopened, link(3), detail(4)))).toEqual(OFFERED);
      const comparing = after(broken, told('open', { comparing: true }), link(3), detail(4));
      expect(offer(comparing)).toEqual(HELD_BACK);
      expect(offer(nextShopPayment(comparing, told('open')))).toEqual(OFFERED);
    },
  );

  it.each(OPEN)(
    'offers %s no method while a payment may be on its way, also while it is read again',
    (_name, open) => {
      const busy = after(open(), RETRY, link(3), detail(4, { kind: 'busy' }));
      expect(view(busy)).toMatchObject({ error: 'busy', reads: null });
      for (const state of [
        busy,
        nextShopPayment(busy, told('open')),
        after(busy, RETRY),
        after(busy, RETRY, link(5)),
        after(busy, RETRY, noLink(5, 'error')),
        after(busy, RETRY, link(5), detail(6, { kind: 'busy' })),
        after(busy, RETRY, link(5), detail(6, { kind: 'failed' })),
        after(busy, RETRY, link(5), detail(6, { kind: 'unavailable' })),
        after(busy, BROKEN, told('open'), link(5)),
      ]) {
        expect(offer(state)).toEqual(NOTHING_OFFERED);
      }
      const fresh = after(busy, RETRY, link(5), detail(6));
      expect(offer(fresh)).toEqual(OFFERED);
      // From then on a pay link brings the methods at once again.
      expect(after(fresh, RETRY, link(7)).request).toEqual(request());
    },
  );
});

describe('nextShopPayment: link', () => {
  it('waits for the api to tell whose payment a pay link names', () => {
    for (const payment of ['p1', 'p2']) {
      const state = after(till(), link(1, { payment }));
      expect(view(state)).toEqual({
        payment: null,
        status: null,
        ...STAYS,
        ...NOTHING,
      });
    }
  });

  it.each(['none', 'error'] as const)('shows an error for a till whose pay link is %s', (kind) => {
    expect(after(till(), noLink(1, kind)).error).toBe('failed');
  });

  it('takes the sats of a price in fiat from the api', () => {
    const state = after(till(), link(1, { amountSats: null }), told('open'));
    expect(view(state)).toMatchObject({ status: 'open', reads: 'detail' });
  });

  it.each([
    ['another payment', link(1, { payment: 'p2' })],
    ['other sats', link(1, { amountSats: 22 })],
    ['no payment', noLink(1, 'none')],
  ])(
    "follows a payer's payment on when the first pay link names %s, until the api says what it is",
    (_name, event) => {
      const state = nextShopPayment(payer(), event);
      expect(view(state)).toEqual({
        payment: 'p1',
        status: null,
        invoice: null,
        error: 'expired',
        leave: null,
        reads: null,
      });
      expect(offer(state)).toEqual({ current: false, methods: false, invoice: false });
      // A wallet paid from the sticker before that read.
      for (const status of ['accepted', 'paid'] as const) {
        expect(view(nextShopPayment(state, told(status)))).toEqual({
          payment: 'p1',
          status,
          ...STAYS,
          ...NOTHING,
        });
      }
      // Something replaced it, or its time is over.
      expect(nextShopPayment(state, closed('replaced')).leave).toBe('replaced');
      expect(nextShopPayment(state, closed('expired')).leave).toBe('closed');
      // It is open after all: the pay link is read once more.
      expect(view(nextShopPayment(state, told('open')))).toMatchObject({
        status: 'open',
        reads: 'link',
      });
    },
  );

  it('keeps a known payment without a way to pay when a later pay link does not name it', () => {
    for (const [, open] of OPEN) {
      for (const event of [
        link(3, { payment: 'p2' }),
        link(3, { amountSats: 22 }),
        noLink(3, 'none'),
      ]) {
        const state = after(open(), RETRY, event);
        expect(view(state)).toEqual({
          payment: 'p1',
          status: 'open',
          invoice: null,
          error: 'expired',
          leave: null,
          reads: null,
        });
        expect(state.request).toBeNull();
      }
    }
  });

  it("keeps a till's payment when the first pay link names none although the api told it", () => {
    expect(view(after(till(), told('open'), noLink(1, 'none')))).toMatchObject({
      status: 'open',
      error: 'expired',
      leave: null,
    });
  });

  it('keeps the methods, and no invoice, when a later pay link cannot be read', () => {
    for (const [, open] of OPEN) {
      const state = after(open(), RETRY, noLink(3, 'error'));
      expect(state.request).toEqual(request());
      expect(view(state)).toMatchObject({ invoice: null, error: 'failed', reads: null });
    }
  });
});

describe('nextShopPayment: detail', () => {
  const reading = (): ShopPaymentState => after(payer(), told('open'), link(1));

  it('ends and refuses a payment whose invoice is for other sats, with its status', () => {
    for (const [state, leave] of [
      [after(till(), link(1), told('open')), 'reload'],
      [after(till(true), link(1), told('open')), 'failed'],
    ] as const) {
      const next = nextShopPayment(state, detail(2, { kind: 'other-sats' }));
      expect(next.leave).toBe(leave);
      expect(next.status).toBeNull();
      expect(next.refused).toEqual(new Set(['p1']));
    }
  });

  it("follows a payer's payment on without a way to pay when its invoice is for other sats", () => {
    const state = nextShopPayment(reading(), detail(2, { kind: 'other-sats' }));
    expect(view(state)).toEqual({
      payment: 'p1',
      status: 'open',
      invoice: null,
      error: 'failed',
      leave: null,
      reads: null,
    });
    expect(state.request).toBeNull();
    expect(nextShopPayment(state, told('paid')).status).toBe('paid');
  });

  it('removes everything to pay before it reads again for a payment that is not pending', () => {
    const again = nextShopPayment(reading(), detail(2, { kind: 'expired' }));
    expect(again.request).toBeNull();
    expect(again.invoice).toBeNull();
    expect(again.read).toEqual({ id: 3, request: null, held: false, again: true });
    const second = nextShopPayment(again, link(3, { quoteId: 'q2' }));
    expect(second.read?.request?.quoteId).toBe('q2');
    expect(nextShopPayment(second, detail(4)).invoice).toEqual(SHOWN_INVOICE);
    // Only once: then the page says so, and lists no method for a payment the api refused twice.
    const refusedTwice = nextShopPayment(second, detail(4, { kind: 'expired' }));
    expect(view(refusedTwice)).toMatchObject({ invoice: null, error: 'expired', reads: null });
    expect(refusedTwice.request).toBeNull();
  });

  it('takes Lightning from the methods while it is unavailable', () => {
    const state = nextShopPayment(reading(), detail(2, { kind: 'unavailable' }));
    expect(state.error).toBe('unavailable');
    expect(state.request?.methods).toEqual([{ method: 'Spark', assets: ['BTC'] }]);
  });

  it.each(['limited', 'failed'] as const)('shows that the invoice is %s', (kind) => {
    const state = nextShopPayment(reading(), detail(2, { kind }));
    expect(view(state)).toMatchObject({ invoice: null, error: kind, reads: null });
    expect(state.request).toEqual(request());
  });
});

describe('nextShopPayment: order of answers', () => {
  it('removes a shown invoice before Try again reads, and while that read stalls', () => {
    for (const [, open] of OPEN) {
      const state = nextShopPayment(open(), RETRY);
      expect(state.invoice).toBeNull();
      expect(state.error).toBeNull();
      expect(state.read).toEqual({ id: 3, request: null, held: false, again: false });
    }
  });

  it('drops the answer of every read but the one that runs', () => {
    for (const [, open] of OPEN) {
      const state = nextShopPayment(open(), RETRY);
      for (const event of [
        link(1, { payment: 'p2' }),
        link(2, { payment: 'p2' }),
        detail(2, { kind: 'other-sats' }),
        detail(2),
        // A detail cannot answer a read of the pay link.
        detail(3),
      ]) {
        expect(nextShopPayment(state, event)).toBe(state);
      }
    }
  });

  it('drops a read that answers after the payment moved on', () => {
    for (const [, moved] of MOVED) {
      const state = moved();
      for (const event of [link(1), link(2), detail(2), detail(2, { kind: 'expired' })]) {
        expect(nextShopPayment(state, event)).toBe(state);
      }
    }
  });

  it('changes nothing after the payment left the page', () => {
    const left = nextShopPayment(payer(), GONE);
    for (const event of [told('paid'), link(1), RETRY, BROKEN, GONE]) {
      expect(nextShopPayment(left, event)).toBe(left);
    }
  });
});

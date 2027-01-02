import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeEventSource, stubEventSource } from '@/__tests__/fake-event-source';
import { useShopPaymentEvents } from '@/hooks/useShopPaymentEvents';
import type { ShopPaymentEvent, ShopPaymentSubject } from '@/lib/shop-payment-state';

const TILL: ShopPaymentSubject = { kind: 'till', charge: 'c 1', sats: 21 };
const PAYER: ShopPaymentSubject = { kind: 'payer', payment: 'p1', sats: 21 };

beforeEach(stubEventSource);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function render(username: string | null, subject: ShopPaymentSubject | null) {
  const heard: ShopPaymentEvent[] = [];
  const view = renderHook(
    (props: { username: string | null; subject: ShopPaymentSubject | null }) =>
      useShopPaymentEvents(props.username, props.subject, (event) => heard.push(event)),
    { initialProps: { username, subject } },
  );
  return { ...view, heard };
}

describe('useShopPaymentEvents', () => {
  it('follows a till by its charge and an entered amount by its payment', () => {
    const { rerender, unmount } = render('a da', TILL);
    expect(FakeEventSource.latest.url).toBe('/lnurlp/events/a%20da?charge=c+1');
    const first = FakeEventSource.latest;
    // The same subject keeps its connection.
    rerender({ username: 'a da', subject: TILL });
    expect(FakeEventSource.opened).toHaveLength(1);
    rerender({ username: 'a da', subject: PAYER });
    expect(first.readyState).toBe(FakeEventSource.CLOSED);
    expect(FakeEventSource.latest.url).toBe('/lnurlp/events/a%20da?payment=p1');
    unmount();
    expect(FakeEventSource.latest.readyState).toBe(FakeEventSource.CLOSED);
  });

  it('opens nothing without a shop or a payment, and closes once there is none any more', () => {
    const { rerender } = render(null, TILL);
    rerender({ username: 'ada', subject: null });
    expect(FakeEventSource.opened).toEqual([]);
    rerender({ username: 'ada', subject: TILL });
    rerender({ username: 'ada', subject: null });
    expect(FakeEventSource.latest.readyState).toBe(FakeEventSource.CLOSED);
  });

  it('hands on what the api told, that it knows no payment, and that the connection broke', async () => {
    const { heard } = render('ada', PAYER);
    await FakeEventSource.latest.emit('payment', {
      payment: 'p1',
      charge: null,
      amountSats: 21,
      status: 'Completed',
      paymentStatus: 'paid',
      comparing: false,
    });
    await FakeEventSource.latest.emit('payment', { payment: 'p1' });
    await FakeEventSource.latest.emit('gone');
    await FakeEventSource.latest.emit('error');
    expect(heard).toEqual([
      {
        type: 'told',
        payment: 'p1',
        charge: null,
        sats: 21,
        status: 'paid',
        final: true,
        replaced: false,
        comparing: false,
      },
      { type: 'broken' },
      { type: 'gone' },
      { type: 'broken' },
    ]);
  });
});

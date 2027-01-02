'use client';

import { useEffect, useRef } from 'react';
import { openEventStream } from '@/lib/event-stream';
import { readShopPaymentTold } from '@/lib/shop-payment';
import type { ShopPaymentEvent, ShopPaymentSubject } from '@/lib/shop-payment-state';

/**
 * Keeps the connection open over which the api tells the state of a shop
 * payment (`GET /lnurlp/events/:username`).
 *
 * A till's payment is followed by its charge, an entered amount by its
 * payment. Every new connection starts with the state on hand, so after a
 * reload of the page or a break nothing that happened in between is missed.
 *
 * @param username - The shop, or `null` while the page does not know it.
 * @param subject - What the page shows, the same object while it shows it; `null` closes the
 *   connection.
 * @param onEvent - Takes what the api told, and that the connection broke.
 */
export function useShopPaymentEvents(
  username: string | null,
  subject: ShopPaymentSubject | null,
  onEvent: (event: ShopPaymentEvent) => void,
): void {
  const latestOnEvent = useRef(onEvent);

  useEffect(() => {
    latestOnEvent.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    if (username === null || subject === null) {
      return;
    }
    const query = new URLSearchParams(
      subject.kind === 'till' ? { charge: subject.charge } : { payment: subject.payment },
    );
    return openEventStream(
      `/lnurlp/events/${encodeURIComponent(username)}?${query}`,
      (connection) => {
        connection.addEventListener('payment', (event) => {
          latestOnEvent.current(readShopPaymentTold(event.data) ?? { type: 'broken' });
        });
        connection.addEventListener('gone', () => {
          latestOnEvent.current({ type: 'gone' });
        });
        connection.addEventListener('error', () => {
          latestOnEvent.current({ type: 'broken' });
        });
      },
    );
  }, [username, subject]);
}

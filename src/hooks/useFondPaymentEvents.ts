'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/** First pause before a connection the browser gave up is opened again; it doubles up to the longest one. */
const REOPEN_MS = 1_000;
const LONGEST_REOPEN_MS = 30_000;

/**
 * How current the shown payments are: the api compares them with their source
 * (`checking`), they match it (`current`), or that could not be done (`failed`).
 */
export type FondPaymentsFreshness = 'checking' | 'current' | 'failed';

/**
 * Keeps the connection open over which the api reports new payments of a Fond.
 *
 * Every connection makes the api compare the Fond's wallet with its source at
 * once. `refresh` runs for each reported change and when that comparison ends,
 * so a new connection also brings what was missed while the old one was broken.
 * The browser reconnects by itself after a break; a connection it gives up
 * (another status than 200) is opened again here.
 *
 * @param username - Fond handle from the route (e.g. `tondo-fond`).
 * @param refresh - Reads the shown data again; rejects when that fails.
 * @returns The freshness, and `check` to connect and compare again now.
 */
export function useFondPaymentEvents(
  username: string,
  refresh: () => Promise<void>,
): { freshness: FondPaymentsFreshness; check: () => void } {
  const [freshness, setFreshness] = useState<FondPaymentsFreshness>('checking');
  const [attempt, setAttempt] = useState(0);
  const latestRefresh = useRef(refresh);

  useEffect(() => {
    latestRefresh.current = refresh;
  }, [refresh]);

  useEffect(() => {
    let source: EventSource;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pause = REOPEN_MS;
    let ended = false;
    const show = (next: FondPaymentsFreshness): void => {
      if (!ended) {
        setFreshness(next);
      }
    };
    const open = (): void => {
      const connection = new EventSource(`/fonds/${encodeURIComponent(username)}/payments/events`);
      source = connection;
      connection.addEventListener('open', () => {
        pause = REOPEN_MS;
        show('checking');
      });
      connection.addEventListener('payments', () => {
        latestRefresh.current().catch(() => show('failed'));
      });
      connection.addEventListener('compared', (event) => {
        const { ok } = JSON.parse(event.data as string) as { ok: boolean };
        latestRefresh.current().then(
          () => show(ok ? 'current' : 'failed'),
          () => show('failed'),
        );
      });
      connection.addEventListener('error', () => {
        show('failed');
        if (connection.readyState === EventSource.CLOSED) {
          timer = setTimeout(open, pause);
          pause = Math.min(pause * 2, LONGEST_REOPEN_MS);
        }
      });
    };
    setFreshness('checking');
    open();
    return () => {
      ended = true;
      source.close();
      clearTimeout(timer);
    };
  }, [attempt, username]);

  const check = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);

  return { freshness, check };
}

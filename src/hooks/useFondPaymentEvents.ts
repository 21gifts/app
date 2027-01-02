'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { fxSpotSchema, type FxSpot } from '@/lib/api-types';

/** First pause before a refused connection or a failed read is tried again; it doubles up to the longest one. */
const FIRST_PAUSE_MS = 1_000;
const LONGEST_PAUSE_MS = 60_000;

/** Refused connections in a row after which the page stops opening new ones by itself. */
const MOST_REFUSALS = 10;

/**
 * How current the shown payments are: the api compares them with their source
 * (`checking`), they match it (`current`), or that could not be done (`failed`).
 */
export type FondPaymentsFreshness = 'checking' | 'current' | 'failed';

/** What one connection reported so far; its reads are numbered in the order they started. */
interface ConnectionState {
  /** Number of the newest read. */
  reads: number;
  /** Newest read that succeeded, 0 for none. */
  succeeded: number;
  /** Newest read that failed, 0 for none. */
  failed: number;
  /** First read that holds the result of a comparison that worked, or `null`. */
  comparedFrom: number | null;
  /** Whether the connection broke or the api could not compare. */
  broken: boolean;
}

/** A connection that reported nothing yet. */
const NOTHING_REPORTED: ConnectionState = {
  reads: 0,
  succeeded: 0,
  failed: 0,
  comparedFrom: null,
  broken: false,
};

/**
 * How current the payments are after what a connection reported. A read counts
 * by when it started, not by when it ended: an older success never hides that
 * a newer read failed, and a newer success holds what an older one missed.
 *
 * @param state - What the connection reported so far.
 * @returns The freshness to show.
 */
function freshnessOf(state: ConnectionState): FondPaymentsFreshness {
  const { succeeded, failed, comparedFrom, broken } = state;
  if (broken || failed > succeeded) {
    return 'failed';
  }
  return comparedFrom !== null && succeeded >= comparedFrom ? 'current' : 'checking';
}

/**
 * Keeps the connection open over which the api reports new payments of a Fond.
 *
 * Every connection makes the api compare the Fond's wallet with its source at
 * once. `refresh` runs for each reported change and when that comparison ends,
 * so a new connection also brings what was missed while the old one was broken.
 * The result of a read counts only for the connection it started on, and only
 * until a newer read has one. When the newest read fails, it is repeated after
 * pauses that grow to a minute, until one works or the connection changes.
 *
 * The browser reconnects by itself after a break; a connection it gives up
 * (another status than 200) is opened again here, after the same pauses. Ten
 * refusals in a row end that: the next connection is opened when the page comes
 * to the front or the device is online again, or with `check`.
 *
 * The same connection brings the price of 1 BTC, on opening and with each new
 * one. It says nothing about the payments, so it reads none and leaves the
 * freshness as it is.
 *
 * @param username - Fond handle from the route (e.g. `tondo-fond`).
 * @param refresh - Reads the shown data again; rejects when that fails.
 * @param onPrice - Takes each price the api reports.
 * @returns The freshness, and `check` to connect and compare again now.
 */
export function useFondPaymentEvents(
  username: string,
  refresh: () => Promise<void>,
  onPrice?: (spot: FxSpot) => void,
): { freshness: FondPaymentsFreshness; check: () => void } {
  const [freshness, setFreshness] = useState<FondPaymentsFreshness>('checking');
  const [attempt, setAttempt] = useState(0);
  const latestRefresh = useRef(refresh);
  const latestOnPrice = useRef(onPrice);

  useEffect(() => {
    latestRefresh.current = refresh;
    latestOnPrice.current = onPrice;
  }, [refresh, onPrice]);

  useEffect(() => {
    let source: EventSource;
    let openTimer: ReturnType<typeof setTimeout> | undefined;
    let refusals = 0;
    let readTimer: ReturnType<typeof setTimeout> | undefined;
    let readPause = FIRST_PAUSE_MS;
    let state = { ...NOTHING_REPORTED };
    const restart = (broken: boolean): void => {
      clearTimeout(readTimer);
      readPause = FIRST_PAUSE_MS;
      state = { ...NOTHING_REPORTED, broken };
      setFreshness(freshnessOf(state));
    };
    const read = (): void => {
      clearTimeout(readTimer);
      const own = state;
      own.reads += 1;
      const number = own.reads;
      const end = (result: 'succeeded' | 'failed'): void => {
        own[result] = Math.max(own[result], number);
        if (own !== state) {
          return;
        }
        setFreshness(freshnessOf(own));
        if (result === 'succeeded') {
          readPause = FIRST_PAUSE_MS;
        } else if (number === own.reads) {
          // No newer read is on its way that could bring what this one missed.
          readTimer = setTimeout(read, readPause);
          readPause = Math.min(readPause * 2, LONGEST_PAUSE_MS);
        }
      };
      latestRefresh.current().then(
        () => end('succeeded'),
        () => end('failed'),
      );
    };
    const open = (): void => {
      const connection = new EventSource(`/fonds/${encodeURIComponent(username)}/payments/events`);
      source = connection;
      connection.addEventListener('open', () => {
        refusals = 0;
        restart(false);
      });
      connection.addEventListener('payments', read);
      connection.addEventListener('compared', (event) => {
        const { ok } = JSON.parse(event.data as string) as { ok: boolean };
        state.broken = !ok;
        state.comparedFrom = state.reads + 1;
        read();
      });
      connection.addEventListener('price', (event) => {
        latestOnPrice.current?.(fxSpotSchema.parse(JSON.parse(event.data as string)));
      });
      connection.addEventListener('error', () => {
        restart(true);
        if (connection.readyState === EventSource.CLOSED) {
          refusals += 1;
          if (refusals < MOST_REFUSALS) {
            openTimer = setTimeout(
              open,
              Math.min(FIRST_PAUSE_MS * 2 ** (refusals - 1), LONGEST_PAUSE_MS),
            );
          }
        }
      });
    };
    const resume = (): void => {
      if (refusals >= MOST_REFUSALS && document.visibilityState === 'visible') {
        refusals = 0;
        open();
      }
    };
    restart(false);
    open();
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', resume);
    return () => {
      // A read that ends later no longer counts.
      state = { ...NOTHING_REPORTED };
      source.close();
      clearTimeout(openTimer);
      clearTimeout(readTimer);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('online', resume);
    };
  }, [attempt, username]);

  const check = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);

  return { freshness, check };
}

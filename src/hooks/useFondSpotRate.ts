'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { SPOT_REFRESH_MS } from '@/hooks/useSpotRate';
import { fetchFxSpot } from '@/lib/api';
import { spotRateDay, type FiatRateDay } from '@/lib/stats-money';

/**
 * Current price of 1 BTC for the public Fond page, read with its events.
 *
 * The price is read when the page opens and with every `refresh`, which the
 * page calls for each event of its connection, so a new payment comes with the
 * price of its moment. The api announces no price change, so the page also
 * reads the price every {@link SPOT_REFRESH_MS}, as `useSpotRate` does: without
 * an event the price would otherwise grow old without a limit.
 * The newest read with a usable price counts, whichever answers last. A failed
 * read or an answer without any price keeps the last rate. Never throws into
 * the caller. The price is for display only and is never stored on an amount.
 *
 * @returns The current rate, or `null` without a usable price, and `refresh` to read it again.
 */
export function useFondSpotRate(): { rateDay: FiatRateDay | null; refresh: () => void } {
  const [rateDay, setRateDay] = useState<FiatRateDay | null>(null);
  const reads = useRef(0);
  const shownRead = useRef(0);

  const refresh = useCallback((): void => {
    reads.current += 1;
    const read = reads.current;
    fetchFxSpot().then(
      (spot) => {
        const next = spotRateDay(spot.rates);
        if (next !== null && read > shownRead.current) {
          shownRead.current = read;
          setRateDay(next);
        }
      },
      () => undefined,
    );
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, SPOT_REFRESH_MS);
    return () => {
      clearInterval(timer);
    };
  }, [refresh]);

  return { rateDay, refresh };
}

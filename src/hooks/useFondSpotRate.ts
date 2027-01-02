'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchFxSpot } from '@/lib/api';
import { spotRateDay, type FiatRateDay } from '@/lib/stats-money';

/**
 * Current price of 1 BTC for the public Fond page, read when it is needed.
 *
 * The price is read when the page opens, when it comes to the front again, and
 * with every `refresh`, which the page calls whenever it reads amounts to show:
 * for each event of its connection, for **Show more**, and after **Try again**.
 * No timer reads it. The api announces no price change, so a page that stays in
 * front without any of these keeps the price of its last read.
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
    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'visible') {
        refresh();
      }
    };
    refresh();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [refresh]);

  return { rateDay, refresh };
}

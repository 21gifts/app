'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchFxSpot } from '@/lib/api';
import type { FxSpot } from '@/lib/api-types';
import { spotRateDay, type FiatRateDay } from '@/lib/stats-money';

/**
 * Current price of 1 BTC for the public Fond page.
 *
 * Each new price arrives over the event connection of the page, which hands it
 * to `show`. Besides that the price is read when the page opens, when it comes
 * to the front again, and with every `refresh`, which the page calls whenever it
 * reads amounts to show: for each event of the payments, for **Show more**, and
 * after **Try again**. No timer reads it.
 * The price with the newest `asOf` counts, whichever arrives last: an answer out
 * of a cache never replaces a newer one. A failed read or an answer without any
 * price keeps the last rate. Never throws into the caller. The price is for
 * display only and is never stored on an amount.
 *
 * @returns The current rate, or `null` without a usable price; `show` to take a reported price; and `refresh` to read it again.
 */
export function useFondSpotRate(): {
  rateDay: FiatRateDay | null;
  show: (spot: FxSpot) => void;
  refresh: () => void;
} {
  const [rateDay, setRateDay] = useState<FiatRateDay | null>(null);
  const shownAsOf = useRef(0);

  const show = useCallback((spot: FxSpot): void => {
    const next = spotRateDay(spot.rates);
    // An answer without any price has no `asOf`.
    const asOf = Date.parse(String(spot.asOf));
    if (next !== null && asOf >= shownAsOf.current) {
      shownAsOf.current = asOf;
      setRateDay(next);
    }
  }, []);

  const refresh = useCallback((): void => {
    fetchFxSpot().then(show, () => undefined);
  }, [show]);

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

  return { rateDay, show, refresh };
}

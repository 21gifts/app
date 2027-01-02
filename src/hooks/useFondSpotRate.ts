'use client';

import { useCallback, useRef, useState } from 'react';
import type { FxSpot } from '@/lib/api-types';
import { spotRateDay, type FiatRateDay } from '@/lib/stats-money';

/**
 * Current price of 1 BTC for the public Fond page.
 *
 * The event connection of the page brings the price when it opens and each new
 * one after that, and hands it to `show`. Nothing else reads it: no request of
 * its own and no timer.
 * The price with the newest `asOf` counts, whichever arrives last. A report
 * without any price keeps the last rate. The price is for display only and is
 * never stored on an amount.
 *
 * @returns The current rate, or `null` without a usable price; and `show` to take a reported price.
 */
export function useFondSpotRate(): {
  rateDay: FiatRateDay | null;
  show: (spot: FxSpot) => void;
} {
  const [rateDay, setRateDay] = useState<FiatRateDay | null>(null);
  const shownAsOf = useRef(0);

  const show = useCallback((spot: FxSpot): void => {
    const next = spotRateDay(spot.rates);
    // A report without any price has no `asOf`.
    const asOf = Date.parse(String(spot.asOf));
    if (next !== null && asOf >= shownAsOf.current) {
      shownAsOf.current = asOf;
      setRateDay(next);
    }
  }, []);

  return { rateDay, show };
}

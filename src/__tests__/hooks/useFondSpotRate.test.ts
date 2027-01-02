import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFondSpotRate } from '@/hooks/useFondSpotRate';
import type { FxSpot } from '@/lib/api-types';

/** A quote of this CHF price, taken at this minute. */
const quote = (chf: string, minute = 0): FxSpot => ({
  asOf: `2026-10-07T12:0${minute}:00.000Z`,
  source: 'test',
  rates: { CHF: chf },
});

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn());
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('useFondSpotRate', () => {
  it('has no price before one is reported and then shows each reported one', () => {
    const { result } = renderHook(() => useFondSpotRate());
    expect(result.current.rateDay).toBeNull();
    act(() => result.current.show(quote('80000.00')));
    expect(result.current.rateDay?.chf).toBe('80000.00');
    act(() => result.current.show(quote('81000.00', 5)));
    expect(result.current.rateDay?.chf).toBe('81000.00');
  });

  it('reads no price itself: not on opening, not when the page comes back, and by no timer', async () => {
    vi.useFakeTimers();
    renderHook(() => useFondSpotRate());
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('keeps the last price when a report has none', () => {
    const { result } = renderHook(() => useFondSpotRate());
    act(() => result.current.show(quote('80000.00')));
    act(() => result.current.show({ asOf: null, source: null, rates: {} }));
    expect(result.current.rateDay?.chf).toBe('80000.00');
  });

  it('keeps the newer of two prices, whichever arrives last', () => {
    const { result } = renderHook(() => useFondSpotRate());
    act(() => result.current.show(quote('81000.00', 5)));
    act(() => result.current.show(quote('80000.00')));
    expect(result.current.rateDay?.chf).toBe('81000.00');
  });
});

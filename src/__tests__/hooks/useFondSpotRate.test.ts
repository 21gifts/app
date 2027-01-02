import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFondSpotRate } from '@/hooks/useFondSpotRate';
import type { FxSpot } from '@/lib/api-types';

vi.mock('@/lib/api', () => ({ fetchFxSpot: vi.fn() }));

import { fetchFxSpot } from '@/lib/api';

/** Reads in the order they started; each ends when the test says so. */
let reads: { resolve: (spot: FxSpot) => void; reject: (error: Error) => void }[] = [];

/** Ends one read with this CHF price, or without any price. */
const answer = (read: number, chf?: string): Promise<void> =>
  act(async () =>
    reads[read]?.resolve({
      asOf: '2026-10-07T12:00:00.000Z',
      source: 'test',
      rates: chf === undefined ? {} : { CHF: chf },
    }),
  );

beforeEach(() => {
  reads = [];
  vi.mocked(fetchFxSpot).mockImplementation(
    () => new Promise((resolve, reject) => void reads.push({ resolve, reject })),
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('useFondSpotRate', () => {
  it('reads the price on opening and at once with every refresh', async () => {
    const { result } = renderHook(() => useFondSpotRate());
    expect(result.current.rateDay).toBeNull();
    await answer(0, '80000.00');
    expect(result.current.rateDay?.chf).toBe('80000.00');
    act(() => result.current.refresh());
    await answer(1, '81000.00');
    expect(result.current.rateDay?.chf).toBe('81000.00');
  });

  it('reads the price when the page comes to the front again, not when it is hidden or closed', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    const turn = (state: DocumentVisibilityState): void => {
      visibility.mockReturnValue(state);
      act(() => void document.dispatchEvent(new Event('visibilitychange')));
    };
    const { result, unmount } = renderHook(() => useFondSpotRate());
    await answer(0, '80000.00');
    turn('hidden');
    expect(reads).toHaveLength(1);
    turn('visible');
    await answer(1, '81000.00');
    expect(result.current.rateDay?.chf).toBe('81000.00');
    unmount();
    turn('visible');
    expect(reads).toHaveLength(2);
  });

  it('reads the price by no timer', async () => {
    vi.useFakeTimers();
    renderHook(() => useFondSpotRate());
    await answer(0, '80000.00');
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(reads).toHaveLength(1);
  });

  it('keeps the last price when a read fails or has no price', async () => {
    const { result } = renderHook(() => useFondSpotRate());
    await answer(0, '80000.00');
    act(() => result.current.refresh());
    await act(async () => reads[1]?.reject(new Error('503')));
    act(() => result.current.refresh());
    await answer(2);
    expect(result.current.rateDay?.chf).toBe('80000.00');
  });

  it('shows the newer of two reads, whichever answers last', async () => {
    const { result } = renderHook(() => useFondSpotRate());
    act(() => result.current.refresh());
    await answer(1, '81000.00');
    await answer(0, '80000.00');
    expect(result.current.rateDay?.chf).toBe('81000.00');
  });
});

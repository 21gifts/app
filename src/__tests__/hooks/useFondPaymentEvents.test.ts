import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeEventSource, stubEventSource } from '@/__tests__/fake-event-source';
import { useFondPaymentEvents } from '@/hooks/useFondPaymentEvents';

beforeEach(() => {
  stubEventSource();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('useFondPaymentEvents', () => {
  it('compares on opening and is current after the refresh of the result', async () => {
    let finish: () => void = () => undefined;
    const refresh = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const { result } = renderHook(() => useFondPaymentEvents('a/b', refresh));
    expect(FakeEventSource.latest.url).toBe('/fonds/a%2Fb/payments/events');
    expect(result.current.freshness).toBe('checking');
    await FakeEventSource.latest.emit('compared', { ok: true });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(result.current.freshness).toBe('checking');
    await act(async () => finish());
    expect(result.current.freshness).toBe('current');
  });

  it('refreshes with the newest callback for every change', async () => {
    const first = vi.fn(async () => undefined);
    const second = vi.fn(async () => undefined);
    const { rerender } = renderHook(({ refresh }) => useFondPaymentEvents('tondo-fond', refresh), {
      initialProps: { refresh: first },
    });
    await FakeEventSource.latest.emit('payments');
    rerender({ refresh: second });
    await FakeEventSource.latest.emit('payments');
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(FakeEventSource.opened).toHaveLength(1);
  });

  it('hands each price to the newest callback and leaves the payments as they are', async () => {
    const spot = { asOf: '2026-10-07T12:00:00.000Z', source: 'test', rates: { CHF: '80000.00' } };
    const refresh = vi.fn(async () => undefined);
    const first = vi.fn();
    const second = vi.fn();
    const { rerender, result } = renderHook(
      ({ onPrice }: { onPrice?: () => void }) =>
        useFondPaymentEvents('tondo-fond', refresh, onPrice),
      { initialProps: {} },
    );
    await FakeEventSource.latest.emit('price', spot);
    rerender({ onPrice: first });
    await FakeEventSource.latest.emit('price', spot);
    rerender({ onPrice: second });
    await FakeEventSource.latest.emit('price', { ...spot, rates: { CHF: '81000.00' } });
    expect(first.mock.calls).toEqual([[spot]]);
    expect(second.mock.calls).toEqual([[{ ...spot, rates: { CHF: '81000.00' } }]]);
    expect(refresh).not.toHaveBeenCalled();
    expect(result.current.freshness).toBe('checking');
    expect(FakeEventSource.opened).toHaveLength(1);
  });

  it.each<[string, string, object, () => Promise<void>]>([
    ['the api could not compare', 'compared', { ok: false }, () => Promise.resolve()],
    ['the refresh after the comparison fails', 'compared', { ok: true }, () => Promise.reject()],
    ['the refresh after a change fails', 'payments', {}, () => Promise.reject()],
  ])('is failed when %s', async (_name, type, data, refresh) => {
    const { result } = renderHook(() => useFondPaymentEvents('tondo-fond', refresh));
    await FakeEventSource.latest.emit(type, data);
    expect(result.current.freshness).toBe('failed');
  });

  /** Starts the hook with reads that end when the test says so, in the order they started. */
  const withOpenReads = (): {
    end: (read: number, how: 'succeed' | 'fail') => Promise<void>;
    freshness: () => string;
  } => {
    const reads: { succeed: () => void; fail: () => void }[] = [];
    const refresh = (): Promise<void> =>
      new Promise((resolve, reject) => {
        reads.push({ succeed: resolve, fail: () => reject(new Error('503')) });
      });
    const { result } = renderHook(() => useFondPaymentEvents('tondo-fond', refresh));
    return {
      end: (read, how) => act(async () => reads[read]?.[how]()),
      freshness: () => result.current.freshness,
    };
  };

  it('stays failed when the read of a later payment failed and the compared one ends after it', async () => {
    const { end, freshness } = withOpenReads();
    await FakeEventSource.latest.emit('compared', { ok: true });
    await FakeEventSource.latest.emit('payments');
    await end(1, 'fail');
    expect(freshness()).toBe('failed');
    await end(0, 'succeed');
    expect(freshness()).toBe('failed');
  });

  it('is current again once a newer read holds what the failed one missed', async () => {
    const { end, freshness } = withOpenReads();
    await FakeEventSource.latest.emit('compared', { ok: true });
    await FakeEventSource.latest.emit('payments');
    await FakeEventSource.latest.emit('payments');
    await end(1, 'fail');
    expect(freshness()).toBe('failed');
    await end(2, 'succeed');
    expect(freshness()).toBe('current');
    await end(0, 'fail');
    expect(freshness()).toBe('current');
  });

  it('is not current through a read that started before the comparison ended', async () => {
    const { end, freshness } = withOpenReads();
    await FakeEventSource.latest.emit('payments');
    await FakeEventSource.latest.emit('compared', { ok: true });
    await end(0, 'succeed');
    expect(freshness()).toBe('checking');
    await end(1, 'succeed');
    expect(freshness()).toBe('current');
  });

  it('ignores the reads of a connection that broke', async () => {
    const { end, freshness } = withOpenReads();
    await FakeEventSource.latest.emit('compared', { ok: true });
    await FakeEventSource.latest.emit('payments');
    await FakeEventSource.latest.emit('error');
    await end(0, 'succeed');
    expect(freshness()).toBe('failed');
    await FakeEventSource.latest.emit('open');
    await end(1, 'fail');
    expect(freshness()).toBe('checking');
  });

  it('leaves a broken connection to the browser and checks again when it is back', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useFondPaymentEvents('tondo-fond', async () => undefined));
    await FakeEventSource.latest.emit('error');
    expect(result.current.freshness).toBe('failed');
    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    expect(FakeEventSource.opened).toHaveLength(1);
    await FakeEventSource.latest.emit('open');
    expect(result.current.freshness).toBe('checking');
  });

  /** Ends the newest connection the way the browser does when it gives it up. */
  const giveUp = async (): Promise<void> => {
    FakeEventSource.latest.close();
    await FakeEventSource.latest.emit('error');
  };

  /** Refuses ten connections in a row, as many as the hook opens by itself. */
  const refuseAll = async (): Promise<void> => {
    for (let refusal = 0; refusal < 10; refusal += 1) {
      await giveUp();
      await act(async () => vi.advanceTimersByTimeAsync(60_000));
    }
  };

  it('opens no further connection by itself after ten refusals in a row', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useFondPaymentEvents('tondo-fond', async () => undefined));
    await refuseAll();
    expect(FakeEventSource.opened).toHaveLength(10);
    await act(async () => vi.advanceTimersByTimeAsync(60 * 60_000));
    expect(FakeEventSource.opened).toHaveLength(10);
    expect(result.current.freshness).toBe('failed');
    act(() => result.current.check());
    expect(FakeEventSource.opened).toHaveLength(11);
    await FakeEventSource.latest.emit('open');
    await FakeEventSource.latest.emit('compared', { ok: true });
    expect(result.current.freshness).toBe('current');
  });

  it('counts only refusals in a row', async () => {
    vi.useFakeTimers();
    renderHook(() => useFondPaymentEvents('tondo-fond', async () => undefined));
    for (let refusal = 0; refusal < 9; refusal += 1) {
      await giveUp();
      await act(async () => vi.advanceTimersByTimeAsync(60_000));
    }
    await FakeEventSource.latest.emit('open');
    await refuseAll();
    expect(FakeEventSource.opened).toHaveLength(19);
  });

  it('connects again when the page comes to the front or the device is online, and only then', async () => {
    vi.useFakeTimers();
    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    const { unmount } = renderHook(() =>
      useFondPaymentEvents('tondo-fond', async () => undefined),
    );
    const turn = (state: DocumentVisibilityState): void => {
      visibility.mockReturnValue(state);
      act(() => void document.dispatchEvent(new Event('visibilitychange')));
    };
    turn('visible');
    expect(FakeEventSource.opened).toHaveLength(1);
    await refuseAll();
    turn('hidden');
    expect(FakeEventSource.opened).toHaveLength(10);
    turn('visible');
    turn('visible');
    expect(FakeEventSource.opened).toHaveLength(11);
    await refuseAll();
    expect(FakeEventSource.opened).toHaveLength(20);
    act(() => void window.dispatchEvent(new Event('online')));
    expect(FakeEventSource.opened).toHaveLength(21);
    await refuseAll();
    unmount();
    act(() => void window.dispatchEvent(new Event('online')));
    turn('visible');
    expect(FakeEventSource.opened).toHaveLength(30);
  });

  /** Starts the hook with reads that fail until the test says otherwise. */
  const withFailingReads = (): {
    read: ReturnType<typeof vi.fn>;
    freshness: () => string;
    unmount: () => void;
  } => {
    vi.useFakeTimers();
    const read = vi.fn(() => Promise.reject(new Error('503')));
    const { result, unmount } = renderHook(() => useFondPaymentEvents('tondo-fond', read));
    return { read, freshness: () => result.current.freshness, unmount };
  };

  it('repeats a failed read, each time later, up to a minute, until one works', async () => {
    const { read, freshness } = withFailingReads();
    await FakeEventSource.latest.emit('compared', { ok: true });
    let count = 1;
    for (const pause of [1_000, 2_000, 4_000, 8_000, 16_000, 32_000, 60_000, 60_000]) {
      expect(freshness()).toBe('failed');
      await act(async () => vi.advanceTimersByTimeAsync(pause - 1));
      expect(read).toHaveBeenCalledTimes(count);
      await act(async () => vi.advanceTimersByTimeAsync(1));
      count += 1;
      expect(read).toHaveBeenCalledTimes(count);
    }
    read.mockResolvedValue(undefined);
    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    expect(freshness()).toBe('current');
    await act(async () => vi.advanceTimersByTimeAsync(60 * 60_000));
    expect(read).toHaveBeenCalledTimes(count + 1);
    expect(FakeEventSource.opened).toHaveLength(1);
  });

  it('repeats no failed read after a newer event, on a broken connection, or when closed', async () => {
    const { read, unmount } = withFailingReads();
    await FakeEventSource.latest.emit('payments');
    read.mockResolvedValue(undefined);
    await FakeEventSource.latest.emit('payments');
    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    expect(read).toHaveBeenCalledTimes(2);
    read.mockRejectedValue(new Error('503'));
    await FakeEventSource.latest.emit('payments');
    await FakeEventSource.latest.emit('error');
    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    expect(read).toHaveBeenCalledTimes(3);
    await FakeEventSource.latest.emit('open');
    await FakeEventSource.latest.emit('payments');
    unmount();
    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    expect(read).toHaveBeenCalledTimes(4);
  });

  it('starts with the short pause again after a request', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useFondPaymentEvents('tondo-fond', async () => undefined));
    for (let refusal = 0; refusal < 7; refusal += 1) {
      await giveUp();
      await act(async () => vi.advanceTimersByTimeAsync(60_000));
    }
    act(() => result.current.check());
    expect(result.current.freshness).toBe('checking');
    const count = FakeEventSource.opened.length;
    await giveUp();
    await act(async () => vi.advanceTimersByTimeAsync(1_000));
    expect(FakeEventSource.opened).toHaveLength(count + 1);
  });

  it('opens a connection the browser gave up again, each time later, up to a minute', async () => {
    vi.useFakeTimers();
    renderHook(() => useFondPaymentEvents('tondo-fond', async () => undefined));
    let count = 1;
    for (const pause of [1_000, 2_000, 4_000, 8_000, 16_000, 32_000, 60_000, 60_000]) {
      await giveUp();
      await act(async () => vi.advanceTimersByTimeAsync(pause - 1));
      expect(FakeEventSource.opened).toHaveLength(count);
      await act(async () => vi.advanceTimersByTimeAsync(1));
      count += 1;
      expect(FakeEventSource.opened).toHaveLength(count);
    }
    await FakeEventSource.latest.emit('open');
    await giveUp();
    await act(async () => vi.advanceTimersByTimeAsync(1_000));
    expect(FakeEventSource.opened).toHaveLength(count + 1);
  });

  it('connects again on request', async () => {
    const { result } = renderHook(() => useFondPaymentEvents('tondo-fond', async () => undefined));
    const before = FakeEventSource.latest;
    await before.emit('compared', { ok: false });
    act(() => result.current.check());
    expect(result.current.freshness).toBe('checking');
    expect(before.readyState).toBe(FakeEventSource.CLOSED);
    expect(FakeEventSource.opened).toHaveLength(2);
  });

  it('ends the connection and a planned one when it is no longer shown', async () => {
    vi.useFakeTimers();
    let finish: () => void = () => undefined;
    const { unmount, result } = renderHook(() =>
      useFondPaymentEvents('tondo-fond', () => new Promise<void>((resolve) => (finish = resolve))),
    );
    const connection = FakeEventSource.latest;
    await connection.emit('compared', { ok: true });
    connection.close();
    await connection.emit('error');
    unmount();
    await act(async () => finish());
    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    expect(FakeEventSource.opened).toHaveLength(1);
    expect(result.current.freshness).toBe('failed');
  });
});

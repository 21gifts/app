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

  it.each<[string, string, object, () => Promise<void>]>([
    ['the api could not compare', 'compared', { ok: false }, () => Promise.resolve()],
    ['the refresh after the comparison fails', 'compared', { ok: true }, () => Promise.reject()],
    ['the refresh after a change fails', 'payments', {}, () => Promise.reject()],
  ])('is failed when %s', async (_name, type, data, refresh) => {
    const { result } = renderHook(() => useFondPaymentEvents('tondo-fond', refresh));
    await FakeEventSource.latest.emit(type, data);
    expect(result.current.freshness).toBe('failed');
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

  it('opens a connection the browser gave up again, each time later, up to 30 seconds', async () => {
    vi.useFakeTimers();
    renderHook(() => useFondPaymentEvents('tondo-fond', async () => undefined));
    const giveUp = async (): Promise<void> => {
      FakeEventSource.latest.close();
      await FakeEventSource.latest.emit('error');
    };
    let count = 1;
    for (const pause of [1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000]) {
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

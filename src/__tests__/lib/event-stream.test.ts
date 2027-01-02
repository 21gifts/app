import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeEventSource, stubEventSource } from '@/__tests__/fake-event-source';
import { openEventStream } from '@/lib/event-stream';

beforeEach(() => {
  vi.useFakeTimers();
  stubEventSource();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The browser gives the newest connection up, as after another status than 200. */
async function giveUp(): Promise<void> {
  FakeEventSource.latest.readyState = FakeEventSource.CLOSED;
  await FakeEventSource.latest.emit('error');
}

const count = (): number => FakeEventSource.opened.length;

describe('openEventStream', () => {
  it('leaves a break to the browser, which connects again by itself', async () => {
    const heard: string[] = [];
    const close = openEventStream('/events', (connection) => {
      connection.addEventListener('payment', () => heard.push(connection.url));
    });
    await FakeEventSource.latest.emit('error');
    await vi.advanceTimersByTimeAsync(120_000);
    expect(count()).toBe(1);
    await FakeEventSource.latest.emit('payment');
    expect(heard).toEqual(['/events']);
    close();
  });

  it('opens a connection the browser gave up again, after pauses that grow to a minute', async () => {
    const listen = vi.fn();
    const close = openEventStream('/events', listen);
    for (const pause of [1_000, 2_000, 4_000, 8_000, 16_000, 32_000, 60_000, 60_000]) {
      const before = count();
      await giveUp();
      await vi.advanceTimersByTimeAsync(pause - 1);
      expect(count()).toBe(before);
      await vi.advanceTimersByTimeAsync(1);
      expect(count()).toBe(before + 1);
    }
    expect(listen).toHaveBeenCalledTimes(count());
    // Once one opened, the next pause is short again.
    await FakeEventSource.latest.emit('open');
    const before = count();
    await giveUp();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(count()).toBe(before + 1);
    close();
  });

  it('ends the connection and a planned one', async () => {
    const close = openEventStream('/events', () => undefined);
    close();
    expect(FakeEventSource.latest.readyState).toBe(FakeEventSource.CLOSED);
    const closeBroken = openEventStream('/events', () => undefined);
    await giveUp();
    closeBroken();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(count()).toBe(2);
  });
});

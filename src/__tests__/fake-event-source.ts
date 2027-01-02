import { act } from '@testing-library/react';
import { vi } from 'vitest';

/** Stands for the browser's `EventSource`, which jsdom does not have. */
export class FakeEventSource extends EventTarget {
  static readonly CLOSED = 2;
  /** Every connection opened since {@link stubEventSource}, oldest first. */
  static opened: FakeEventSource[] = [];

  /** 1 while the browser keeps the connection, 2 once it gave up. */
  readyState = 1;

  /**
   * @param url - Address of the stream.
   */
  constructor(readonly url: string) {
    super();
    FakeEventSource.opened.push(this);
  }

  /** The newest connection. */
  static get latest(): FakeEventSource {
    return FakeEventSource.opened[FakeEventSource.opened.length - 1] as FakeEventSource;
  }

  /** Ends the connection. */
  close(): void {
    this.readyState = FakeEventSource.CLOSED;
  }

  /**
   * Delivers an event of the api and lets what it starts settle.
   *
   * @param type - Name of the event.
   * @param data - Its JSON data.
   */
  async emit(type: string, data: unknown = {}): Promise<void> {
    await act(async () => {
      this.dispatchEvent(new MessageEvent(type, { data: JSON.stringify(data) }));
      await Promise.resolve();
    });
  }
}

/** Installs {@link FakeEventSource}; `vi.unstubAllGlobals` removes it. */
export function stubEventSource(): void {
  FakeEventSource.opened = [];
  vi.stubGlobal('EventSource', FakeEventSource);
}

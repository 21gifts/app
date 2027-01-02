// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/fonds/[username]/payments/events/route';

const SUMMARY = {
  username: 'tondo-fond',
  receivedSats: 210_000,
  paidOutSats: 21_000,
  feesSats: 210,
  balanceSats: 210_000,
  balanceSyncedAt: '2026-11-11T10:00:00.000Z',
  payoutsPaid: 3,
  payoutsPaidUsd: '3.00',
};

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = 'https://api.test';
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.NEXT_PUBLIC_API_URL;
});

/**
 * Installs an api with this summary and an open event stream.
 *
 * @param summary - Answer of `GET /fond/summary`.
 * @returns The fetch mock and what writes to the stream.
 */
function stubApi(summary: unknown): {
  fetchMock: ReturnType<typeof vi.fn>;
  write: (text: string) => void;
} {
  const upstream = new TransformStream<Uint8Array, Uint8Array>();
  const writer = upstream.writable.getWriter();
  const fetchMock = vi.fn((input: URL, _init: RequestInit) =>
    Promise.resolve(
      input.pathname === '/fond/summary'
        ? Response.json(summary)
        : new Response(upstream.readable, {
            headers: { 'content-type': 'text/event-stream; charset=utf-8' },
          }),
    ),
  );
  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, write: (text) => void writer.write(new TextEncoder().encode(text)) };
}

/**
 * Calls the route for one handle.
 *
 * @param username - Path handle.
 * @param signal - Ends the request of the visitor.
 * @returns The route response.
 */
function callGet(username: string, signal?: AbortSignal): Promise<Response> {
  return GET(
    new Request(
      `http://localhost/fonds/${username}/payments/events`,
      signal === undefined ? {} : { signal },
    ),
    { params: Promise.resolve({ username }) },
  );
}

describe('GET /fonds/[username]/payments/events', () => {
  it('passes every event on while the stream stays open', async () => {
    const { fetchMock, write } = stubApi(SUMMARY);
    const visitor = new AbortController();
    const response = await callGet('tondo-fond', visitor.signal);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/event-stream; charset=utf-8');
    expect(response.headers.get('cache-control')).toBe('no-store, no-transform');
    const reader = (response.body as ReadableStream<Uint8Array>).getReader();
    for (const event of ['retry: 1000\n\n', 'event: payments\ndata: {}\n\n']) {
      write(event);
      expect(new TextDecoder().decode((await reader.read()).value)).toBe(event);
    }
    expect((fetchMock.mock.calls[1]?.[0] as URL).pathname).toBe('/fond/payments/events');
    const upstream = (fetchMock.mock.calls[1]?.[1] as RequestInit).signal as AbortSignal;
    expect(upstream.aborted).toBe(false);
    visitor.abort();
    expect(upstream.aborted).toBe(true);
  });

  it('answers 404 for another handle without opening a stream', async () => {
    const { fetchMock } = stubApi({ ...SUMMARY, username: 'other-fond' });
    const response = await callGet('tondo-fond');
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Not found' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

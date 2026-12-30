import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

vi.unmock('@/lib/interaction-log');

type SentEvent = { name: string; at: string; path: string; props: Record<string, unknown> };
type SentRequest = {
  method: string;
  headers: Record<string, string>;
  body: string;
  keepalive: boolean;
};

const MNEMONIC =
  'abandon ability able about above absent absorb abstract absurd abuse access accident';

/** A 20-word SLIP-39 recovery share. */
const SHARE =
  'body lily academic acid acne violence volume package glen escape prospect wealthy gesture venture legal already activity raspy camera easel';

type Module = typeof import('@/lib/interaction-log');
let mod: Module;
let useAuthStore: typeof import('@/stores/auth-store').useAuthStore;
let fetchMock: Mock;

/**
 * Every request sent so far.
 *
 * @returns The requests, in order.
 */
function requests(): SentRequest[] {
  return fetchMock.mock.calls.map(([url, init]) => {
    expect(url).toBe('/me/events');
    return init as SentRequest;
  });
}

/**
 * Every event sent so far.
 *
 * @returns The events, in order.
 */
function posted(): SentEvent[] {
  return requests().flatMap(
    (request) => (JSON.parse(request.body) as { events: SentEvent[] }).events,
  );
}

/**
 * Names of the events in each request so far.
 *
 * @returns One list of names per request.
 */
function batches(): string[][] {
  return requests().map((request) =>
    (JSON.parse(request.body) as { events: SentEvent[] }).events.map((event) => event.name),
  );
}

/**
 * Makes the next answers succeed, fail with a status, or fail on the network.
 *
 * @param outcome - `ok`, an error status, or a network error.
 */
function answer(outcome: 'ok' | number | Error): void {
  fetchMock.mockImplementation(() => {
    if (outcome instanceof Error) {
      return Promise.reject(outcome);
    }
    return Promise.resolve({ ok: outcome === 'ok', status: outcome === 'ok' ? 204 : outcome });
  });
}

beforeEach(async () => {
  vi.resetModules();
  fetchMock = vi.fn();
  answer('ok');
  vi.stubGlobal('fetch', fetchMock);
  mod = await import('@/lib/interaction-log');
  useAuthStore = (await import('@/stores/auth-store')).useAuthStore;
  useAuthStore.setState({ session: 'sess' });
  window.history.replaceState(null, '', '/wallet?visual=x#y');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('logInteraction', () => {
  it('queues an event with time, path without query, and props', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-07T12:00:00.000Z'));
    mod.logInteraction('screen_view');
    mod.logInteraction('gift_sent', { amountSats: 21, messageId: 'm1', onchain: false, x: null });
    await mod.flushInteractions();
    expect(fetchMock).toHaveBeenCalledWith('/me/events', {
      method: 'POST',
      headers: { Authorization: 'Bearer sess', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        events: [
          { name: 'screen_view', at: '2026-10-07T12:00:00.000Z', path: '/wallet', props: {} },
          {
            name: 'gift_sent',
            at: '2026-10-07T12:00:00.000Z',
            path: '/wallet',
            props: { amountSats: 21, messageId: 'm1', onchain: false, x: null },
          },
        ],
      }),
      keepalive: true,
      signal: expect.any(AbortSignal),
    });
  });

  it('keeps nothing without a session', async () => {
    useAuthStore.setState({ session: null });
    mod.logInteraction('screen_view');
    mod.logInteraction('recovery_done');
    useAuthStore.setState({ session: 'sess' });
    await mod.flushInteractions();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('replaces the access key of a public profile path', async () => {
    window.history.replaceState(null, '', `/view/${'a'.repeat(64)}`);
    mod.logInteraction('screen_view');
    window.history.replaceState(null, '', '/view-key/abc/activity');
    mod.logInteraction('screen_view');
    await mod.flushInteractions();
    expect(posted().map((event) => event.path)).toEqual([
      '/view/[key]',
      '/view-key/[key]/activity',
    ]);
  });

  it('never keeps a secret, a long text, or an unusable prop', async () => {
    mod.logInteraction('search', {
      query: 'coffee',
      mnemonic: 'x',
      recoveryPhrase: 'x',
      seed: 'x',
      prfOutput: 'x',
      preimage: 'x',
      sessionToken: 'x',
      privateKey: 'x',
      shareCode: 'x',
      slip39Identifier: 1,
      payload: `21gifts-share:v1:acc_1:ada:${SHARE}`,
      'bad key': 'x',
      words: MNEMONIC,
      hash: 'f'.repeat(64),
      auth: 'Bearer abc',
      long: 'x'.repeat(201),
      big: Number.POSITIVE_INFINITY,
      count: 3,
    });
    await mod.flushInteractions();
    expect(posted()[0]?.props).toEqual({ query: 'coffee', count: 3 });
    expect(JSON.stringify(requests().map((request) => request.body))).not.toContain(MNEMONIC);
    expect(JSON.stringify(requests().map((request) => request.body))).not.toContain(SHARE);
  });

  it('drops an event it cannot build instead of throwing', async () => {
    const location = window.location;
    Object.defineProperty(window, 'location', { configurable: true, value: {} });
    expect(() => {
      mod.logInteraction('gift_sent', { amountSats: 1 });
    }).not.toThrow();
    Object.defineProperty(window, 'location', { configurable: true, value: location });
    await mod.flushInteractions();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('writes no browser storage', async () => {
    const setItem = vi.spyOn(window.localStorage, 'setItem');
    const setSession = vi.spyOn(Storage.prototype, 'setItem');
    mod.logInteraction('search', { query: 'coffee' });
    await mod.flushInteractions();
    expect(setItem).not.toHaveBeenCalled();
    expect(setSession).not.toHaveBeenCalled();
    setItem.mockRestore();
    setSession.mockRestore();
  });

  it('keeps at most twelve props', async () => {
    const props = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`k${String(i)}`, i]));
    mod.logInteraction('search', props);
    await mod.flushInteractions();
    expect(Object.keys(posted()[0]?.props ?? {})).toHaveLength(12);
  });

  it('sends a full batch at once, in batches of 50', async () => {
    for (let i = 0; i < mod.INTERACTION_BATCH_SIZE; i += 1) {
      mod.logInteraction('screen_view');
    }
    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    expect(posted()).toHaveLength(50);
  });

  it('keeps the newest 500 events while the api cannot be reached', async () => {
    answer(new Error('offline'));
    for (let i = 0; i < 520; i += 1) {
      mod.logInteraction('search', { n: i });
    }
    await vi.waitFor(async () => {
      await mod.flushInteractions();
      expect(fetchMock.mock.calls.length).toBeGreaterThan(0);
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    fetchMock.mockClear();
    answer('ok');
    await mod.flushInteractions();
    const sent = posted();
    expect(sent).toHaveLength(500);
    expect(sent[0]?.props).toEqual({ n: 20 });
    expect(sent.at(-1)?.props).toEqual({ n: 519 });
  });
});

describe('flushInteractions', () => {
  it('puts a failed batch back and sends it next time', async () => {
    mod.logInteraction('login');
    answer(503);
    await mod.flushInteractions();
    answer('ok');
    await mod.flushInteractions();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(posted().map((event) => event.name)).toEqual(['login', 'login']);
  });

  it('drops the queue when the member signed out', async () => {
    mod.logInteraction('login');
    useAuthStore.setState({ session: null });
    await mod.flushInteractions();
    useAuthStore.setState({ session: 'sess' });
    await mod.flushInteractions();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('runs one flush at a time', async () => {
    let release: () => void = () => undefined;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => {
            resolve({ ok: true, status: 204 });
          };
        }),
    );
    mod.logInteraction('login');
    const first = mod.flushInteractions();
    await mod.flushInteractions();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    release();
    await first;
  });
});

describe('a request that does not answer', () => {
  it('is aborted after the time limit and counts as failed', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementationOnce(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => {
            reject(new Error('aborted'));
          });
        }),
    );
    mod.logInteraction('screen_view');
    const first = mod.flushInteractions();
    await vi.advanceTimersByTimeAsync(mod.INTERACTION_REQUEST_TIMEOUT_MS);
    await first;
    await mod.flushInteractions();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(posted().map((event) => event.name)).toEqual(['screen_view', 'screen_view']);
  });

  it('does not hold back the queue of the next session', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementationOnce(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => {
            reject(new Error('aborted'));
          });
        }),
    );
    mod.logInteraction('screen_view');
    const old = mod.flushInteractions();
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    useAuthStore.setState({ session: 'next' });
    mod.logInteraction('login');
    await mod.flushInteractions();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(requests()[1]?.headers['Authorization']).toBe('Bearer next');
    expect(posted().map((event) => event.name)).toEqual(['screen_view', 'login']);
    await vi.advanceTimersByTimeAsync(mod.INTERACTION_REQUEST_TIMEOUT_MS);
    await old;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('signing out while a flush runs', () => {
  it('sends no further batch with the ended session and drops what is left', async () => {
    let release: () => void = () => undefined;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => {
            resolve({ ok: true, status: 204 });
          };
        }),
    );
    for (let i = 0; i < 60; i += 1) {
      mod.logInteraction('screen_view');
    }
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    useAuthStore.setState({ session: null });
    release();
    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    useAuthStore.setState({ session: 'sess' });
    await mod.flushInteractions();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('runs one flush per session even after another session flushed in between', async () => {
    fetchMock.mockImplementationOnce(() => new Promise(() => undefined));
    mod.logInteraction('screen_view');
    void mod.flushInteractions();
    await Promise.resolve();
    useAuthStore.setState({ session: 'next' });
    mod.logInteraction('login');
    await mod.flushInteractions();
    useAuthStore.setState({ session: 'sess' });
    mod.logInteraction('screen_view');
    await mod.flushInteractions();
    expect(requests().map((request) => request.headers['Authorization'])).toEqual([
      'Bearer sess',
      'Bearer next',
    ]);
  });
});

describe('a batch the api refuses', () => {
  it('is dropped instead of sent again, and a 429 is kept', async () => {
    answer(400);
    mod.logInteraction('screen_view');
    await mod.flushInteractions();
    answer(429);
    mod.logInteraction('login');
    await mod.flushInteractions();
    answer('ok');
    await mod.flushInteractions();
    expect(batches()).toEqual([['screen_view'], ['login'], ['login']]);
  });

  it('keeps every wallet event once an api accepts the names', async () => {
    for (const [name, props] of [
      ['wallet_tour_shown', { steps: 3 }],
      ['wallet_tour_step', { step: 1, target: 'receive' }],
      ['wallet_tour_done', { outcome: 'skipped', step: 1 }],
      ['wallet_move_opened', { source: 'receive' }],
      ['wallet_move_step', { step: 'go' }],
      ['wallet_move_copied', { step: 'go' }],
      ['wallet_move_closed', { step: 'waiting' }],
      ['wallet_move_done', { amountSats: 12_000 }],
    ] as const) {
      mod.logInteraction(name, props);
    }
    await mod.flushInteractions();
    expect(posted().map((event) => [event.name, event.props])).toEqual([
      ['wallet_tour_shown', { steps: 3 }],
      ['wallet_tour_step', { step: 1, target: 'receive' }],
      ['wallet_tour_done', { outcome: 'skipped', step: 1 }],
      ['wallet_move_opened', { source: 'receive' }],
      ['wallet_move_step', { step: 'go' }],
      ['wallet_move_copied', { step: 'go' }],
      ['wallet_move_closed', { step: 'waiting' }],
      ['wallet_move_done', { amountSats: 12_000 }],
    ]);
  });
});

describe('failure events the api may not know yet', () => {
  it('go out in a batch of their own, so a 400 for them drops no other event', async () => {
    fetchMock.mockImplementation((_url: string, init: SentRequest) => {
      const names = (JSON.parse(init.body) as { events: SentEvent[] }).events.map((e) => e.name);
      const refused = names.includes('payment_failed');
      return Promise.resolve({ ok: !refused, status: refused ? 400 : 204 });
    });
    mod.logInteraction('payment_sent', { amountSats: 21 });
    mod.logInteraction('payment_failed', { stage: 'send', reason: 'no_route' });
    mod.logInteraction('wallet_open_failed', { reason: 'timeout' });
    mod.logInteraction('gift_sent', { amountSats: 21 });
    await mod.flushInteractions();
    expect(batches()).toEqual([
      ['payment_sent', 'gift_sent'],
      ['payment_failed', 'wallet_open_failed'],
    ]);
    answer('ok');
    await mod.flushInteractions();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('keep the wallet tour and move events apart from the failure events and from the rest', async () => {
    fetchMock.mockImplementation((_url: string, init: SentRequest) => {
      const names = (JSON.parse(init.body) as { events: SentEvent[] }).events.map((e) => e.name);
      // An api that knows the failure events but not the wallet tour and move events yet.
      const refused = names.some(
        (name) => name.startsWith('wallet_tour') || name.startsWith('wallet_move'),
      );
      return Promise.resolve({ ok: !refused, status: refused ? 400 : 204 });
    });
    mod.logInteraction('wallet_tour_shown', { steps: 4 });
    mod.logInteraction('payment_failed', { stage: 'send', reason: 'no_route' });
    mod.logInteraction('screen_view');
    mod.logInteraction('wallet_move_opened', { source: 'link' });
    await mod.flushInteractions();
    expect(batches()).toEqual([
      ['wallet_tour_shown', 'wallet_move_opened'],
      ['payment_failed'],
      ['screen_view'],
    ]);
    // The refused wallet batch is dropped; the others were accepted, so nothing is sent again.
    await mod.flushInteractions();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('keep the recovery event apart, so an api without its name drops no other event', async () => {
    fetchMock.mockImplementation((_url: string, init: SentRequest) => {
      const names = (JSON.parse(init.body) as { events: SentEvent[] }).events.map((e) => e.name);
      // An api that knows every other event but not the recovery event yet.
      const refused = names.includes('recovery_done');
      return Promise.resolve({ ok: !refused, status: refused ? 400 : 204 });
    });
    mod.logInteraction('login');
    mod.logInteraction('recovery_done');
    mod.logInteraction('wallet_tour_shown', { steps: 4 });
    await mod.flushInteractions();
    expect(batches()).toEqual([['login'], ['recovery_done'], ['wallet_tour_shown']]);
    await mod.flushInteractions();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('keep the recovery event, without props, once an api accepts its name', async () => {
    mod.logInteraction('recovery_done');
    await mod.flushInteractions();
    expect(posted().map((event) => [event.name, event.props])).toEqual([['recovery_done', {}]]);
  });

  it('keep the wallet opened event apart with all its props, so an api without its name drops no other event', async () => {
    fetchMock.mockImplementation((_url: string, init: SentRequest) => {
      const names = (JSON.parse(init.body) as { events: SentEvent[] }).events.map((e) => e.name);
      const refused = names.includes('wallet_opened');
      return Promise.resolve({ ok: !refused, status: refused ? 400 : 204 });
    });
    const props = {
      elapsedMs: 600,
      attempts: 1,
      loadMs: 100,
      connectMs: 200,
      syncMs: 300,
      keptMs: null,
      receivedCount: 0,
      receivedCapped: false,
      sinceLastSyncMs: null,
      hidden: false,
      online: true,
    };
    mod.logInteraction('login');
    mod.logInteraction('wallet_open_failed', { reason: 'timeout' });
    mod.logInteraction('wallet_opened', props);
    await mod.flushInteractions();
    expect(batches()).toEqual([['login'], ['wallet_open_failed'], ['wallet_opened']]);
    expect(posted().find((event) => event.name === 'wallet_opened')?.props).toEqual(props);
    await mod.flushInteractions();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('are sent first when they are the oldest, and a failed batch of them is kept', async () => {
    answer(new Error('offline'));
    mod.logInteraction('wallet_open_failed', { reason: 'error' });
    mod.logInteraction('screen_view');
    await mod.flushInteractions();
    answer('ok');
    await mod.flushInteractions();
    expect(batches()).toEqual([['wallet_open_failed'], ['wallet_open_failed'], ['screen_view']]);
  });
});

describe('logInteraction with the session of the action', () => {
  it('keeps the event while that session is still current', async () => {
    mod.logInteraction('search', { query: 'ada', results: 1 }, 'sess');
    await mod.flushInteractions();
    expect(posted().map((event) => event.name)).toEqual(['search']);
  });

  it('drops the event when another session or none is current', async () => {
    useAuthStore.setState({ session: 'other' });
    mod.logInteraction('gift_sent', { amountSats: 21 }, 'sess');
    mod.logInteraction('payment_sent', { amountSats: 21 }, null);
    await mod.flushInteractions();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('logLogout', () => {
  it('sends logout in a request of its own under the ending session, and flushes the queue', async () => {
    mod.logInteraction('screen_view');
    await mod.logLogout();
    expect(batches()).toEqual([['screen_view'], ['logout']]);
    expect(requests().map((request) => request.headers['Authorization'])).toEqual([
      'Bearer sess',
      'Bearer sess',
    ]);
  });

  it('lets LOGOUT_EVENT listeners record under the ending session, sent before it ends', async () => {
    const onLogout = (): void => {
      expect(useAuthStore.getState().session).toBe('sess');
      mod.logInteraction('wallet_move_closed', { step: 'go' });
    };
    window.addEventListener(mod.LOGOUT_EVENT, onLogout);
    try {
      await mod.logLogout();
    } finally {
      window.removeEventListener(mod.LOGOUT_EVENT, onLogout);
    }
    expect(batches()).toEqual([['wallet_move_closed'], ['logout']]);
    expect(requests().map((request) => request.headers['Authorization'])).toEqual([
      'Bearer sess',
      'Bearer sess',
    ]);
  });

  it('sends no LOGOUT_EVENT without a session', async () => {
    useAuthStore.setState({ session: null });
    const onLogout = vi.fn();
    window.addEventListener(mod.LOGOUT_EVENT, onLogout);
    await mod.logLogout();
    window.removeEventListener(mod.LOGOUT_EVENT, onLogout);
    expect(onLogout).not.toHaveBeenCalled();
  });

  it('resolves only after every queued batch is sent', async () => {
    let release: () => void = () => undefined;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => {
            resolve({ ok: true, status: 204 });
          };
        }),
    );
    for (let i = 0; i < 60; i += 1) {
      mod.logInteraction('screen_view');
    }
    let done = false;
    const logout = mod.logLogout().then(() => {
      done = true;
    });
    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
    await Promise.resolve();
    expect(done).toBe(false);
    release();
    await logout;
    expect(batches().map((names) => names.length)).toEqual([50, 1, 10]);
  });

  it('sends a failed queue batch again before it resolves', async () => {
    vi.useFakeTimers();
    fetchMock
      .mockImplementationOnce(() => Promise.resolve({ ok: false, status: 503 }))
      .mockImplementationOnce(() => Promise.resolve({ ok: true, status: 204 }));
    mod.logInteraction('screen_view');
    const logout = mod.logLogout();
    await vi.advanceTimersByTimeAsync(0);
    expect(batches()).toEqual([['screen_view'], ['logout']]);
    await vi.advanceTimersByTimeAsync(mod.LOGOUT_RETRY_MS);
    await logout;
    expect(batches()).toEqual([['screen_view'], ['logout'], ['screen_view']]);
  });

  it('sends an event queued while the logout request was still retrying', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementationOnce(() => Promise.resolve({ ok: false, status: 503 }));
    const logout = mod.logLogout();
    await vi.advanceTimersByTimeAsync(0);
    mod.logInteraction('screen_view');
    await vi.advanceTimersByTimeAsync(mod.LOGOUT_RETRY_MS);
    await logout;
    expect(batches().flat()).toEqual(['logout', 'logout', 'screen_view']);
  });

  it('waits before it sends again after a flush it joined failed', async () => {
    vi.useFakeTimers();
    answer(503);
    mod.logInteraction('screen_view');
    void mod.flushInteractions();
    answer('ok');
    const logout = mod.logLogout();
    await vi.advanceTimersByTimeAsync(0);
    expect(batches()).toEqual([['screen_view'], ['logout']]);
    await vi.advanceTimersByTimeAsync(mod.LOGOUT_RETRY_MS - 1);
    expect(batches()).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    await logout;
    expect(batches()).toEqual([['screen_view'], ['logout'], ['screen_view']]);
  });

  it('ends at once when the api refuses the session', async () => {
    answer(401);
    mod.logInteraction('screen_view');
    await mod.logLogout();
    expect(batches()).toEqual([['screen_view'], ['logout']]);
  });

  it('does not wait for a hanging flush once the api refuses the logout event', async () => {
    fetchMock.mockImplementationOnce(() => new Promise(() => undefined));
    mod.logInteraction('screen_view');
    void mod.flushInteractions();
    answer(401);
    await mod.logLogout();
    expect(batches()).toEqual([['screen_view'], ['logout']]);
  });

  it('is not held back by a flush that does not answer', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementationOnce(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => {
            reject(new Error('aborted'));
          });
        }),
    );
    mod.logInteraction('screen_view');
    void mod.flushInteractions();
    const logout = mod.logLogout();
    await vi.advanceTimersByTimeAsync(0);
    expect(batches()).toEqual([['screen_view'], ['logout']]);
    await vi.advanceTimersByTimeAsync(mod.INTERACTION_REQUEST_TIMEOUT_MS + mod.LOGOUT_RETRY_MS);
    await logout;
  });

  it('sends the logout event again until it is accepted', async () => {
    vi.useFakeTimers();
    answer(503);
    const logout = mod.logLogout();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    answer('ok');
    await vi.advanceTimersByTimeAsync(mod.LOGOUT_RETRY_MS);
    await logout;
    expect(batches()).toEqual([['logout'], ['logout']]);
  });

  it('stops sending again once the session ended', async () => {
    vi.useFakeTimers();
    answer(503);
    const logout = mod.logLogout();
    await vi.advanceTimersByTimeAsync(0);
    useAuthStore.setState({ session: null });
    await vi.advanceTimersByTimeAsync(mod.LOGOUT_RETRY_MS);
    await logout;
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('records and sends nothing without a session or when the event cannot be built', async () => {
    useAuthStore.setState({ session: null });
    await mod.logLogout();
    useAuthStore.setState({ session: 'sess' });
    const location = window.location;
    Object.defineProperty(window, 'location', { configurable: true, value: {} });
    await mod.logLogout();
    Object.defineProperty(window, 'location', { configurable: true, value: location });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps a path of at most 512 characters', async () => {
    window.history.replaceState(null, '', `/${'a'.repeat(600)}`);
    await mod.logLogout();
    expect(posted()[0]?.path).toHaveLength(512);
  });
});

describe('session binding and batch size', () => {
  it('drops events of another member before queuing a new one', async () => {
    mod.logInteraction('login');
    useAuthStore.setState({ session: 'other' });
    mod.logInteraction('screen_view');
    await mod.flushInteractions();
    expect(requests().map((request) => request.headers['Authorization'])).toEqual(['Bearer other']);
    expect(posted().map((event) => event.name)).toEqual(['screen_view']);
  });

  it('never sends queued events with a session they were not recorded under', async () => {
    mod.logInteraction('login');
    useAuthStore.setState({ session: 'other' });
    await mod.flushInteractions();
    useAuthStore.setState({ session: 'sess' });
    await mod.flushInteractions();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('stops after the batch in flight when another member signs in, and drops it on failure', async () => {
    let fail: () => void = () => undefined;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          fail = () => {
            reject(new Error('offline'));
          };
        }),
    );
    for (let i = 0; i < 49; i += 1) {
      mod.logInteraction('screen_view');
    }
    const first = mod.flushInteractions();
    useAuthStore.setState({ session: 'other' });
    mod.logInteraction('login');
    fail();
    await first;
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await mod.flushInteractions();
    expect(requests().map((request) => request.headers['Authorization'])).toEqual([
      'Bearer sess',
      'Bearer other',
    ]);
    expect(
      posted()
        .slice(49)
        .map((event) => event.name),
    ).toEqual(['login']);
  });

  it.each(['x', 'あ'])('keeps each request body under the keepalive limit (%s)', async (char) => {
    const props = Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => [`k${String(i)}`, char.repeat(200)]),
    );
    for (let i = 0; i < 49; i += 1) {
      mod.logInteraction('search', props);
    }
    await mod.flushInteractions();
    expect(fetchMock.mock.calls.length).toBeGreaterThan(1);
    expect(posted()).toHaveLength(49);
    for (const request of requests()) {
      expect(new TextEncoder().encode(request.body).length).toBeLessThanOrEqual(60_000);
    }
  });
});

describe('startInteractionLog', () => {
  it('flushes on the timer and when the page hides, each request kept alive', async () => {
    vi.useFakeTimers();
    const stop = mod.startInteractionLog();
    mod.logInteraction('screen_view');
    await vi.advanceTimersByTimeAsync(mod.INTERACTION_FLUSH_MS);
    expect(requests().map((request) => request.keepalive)).toEqual([true]);
    mod.logInteraction('screen_view');
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    mod.logInteraction('screen_view');
    window.dispatchEvent(new Event('pagehide'));
    await vi.advanceTimersByTimeAsync(0);
    expect(requests().map((request) => request.keepalive)).toEqual([true, true, true]);
    stop();
    mod.logInteraction('screen_view');
    window.dispatchEvent(new Event('pagehide'));
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(mod.INTERACTION_FLUSH_MS);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  });
});

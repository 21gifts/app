// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { proxyApiRequest } from '@/lib/api-proxy';

const API = 'https://api.test';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  delete process.env.NEXT_PUBLIC_API_URL;
});

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = API;
});

/** Installs a `fetch` mock that resolves with the given Response. */
function stubFetch(response: Response): Mock {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('proxyApiRequest', () => {
  it('forwards GET query string and selected headers', async () => {
    const fetchMock = stubFetch(
      new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } }),
    );
    const request = new Request('http://localhost/me?x=1', {
      headers: {
        authorization: 'Bearer tok',
        'time-zone': 'Europe/Zurich',
        origin: 'https://21.gifts',
        'user-agent': 'Copay',
        'x-ignored': 'no',
      },
    });

    const res = await proxyApiRequest(request, '/me');

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/json');
    expect(await res.json()).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(url.toString()).toBe(`${API}/me?x=1`);
    const headers = init.headers as Headers;
    expect(headers.get('authorization')).toBe('Bearer tok');
    expect(headers.get('time-zone')).toBe('Europe/Zurich');
    expect(headers.get('origin')).toBe('https://21.gifts');
    expect(headers.get('user-agent')).toBe('Copay');
    expect(headers.get('x-ignored')).toBeNull();
  });

  /** A social recovery request as the edge hands it to the app. */
  function edgeRequest(client: string): Request {
    return new Request('http://localhost/auth/passkey/recovery/begin?x=1', {
      method: 'POST',
      headers: {
        'cf-connecting-ip': client,
        'cf-ipcountry': 'CH',
        'cf-ray': '0123456789abcdef-ZRH',
        'x-forwarded-for': '192.0.2.99',
        'user-agent': 'Copay',
      },
      body: '{}',
    });
  }

  it('names each client to the api on the internal path', async () => {
    vi.stubEnv('API_INTERNAL_URL', ' http://api.internal:3000 ');
    const fetchMock = stubFetch(new Response('{}', { status: 200 }));
    for (const [index, client] of ['203.0.113.1', '2001:db8:1:2::9'].entries()) {
      await proxyApiRequest(edgeRequest(client), '/auth/passkey/recovery/begin');
      const [url, init] = fetchMock.mock.calls[index] as [URL, RequestInit];
      expect(url.toString()).toBe('http://api.internal:3000/auth/passkey/recovery/begin?x=1');
      const headers = init.headers as Headers;
      expect(headers.get('cf-connecting-ip')).toBe(client);
      expect(headers.get('cf-ipcountry')).toBe('CH');
      expect(headers.get('cf-ray')).toBe('0123456789abcdef-ZRH');
      expect(headers.get('user-agent')).toBe('Copay');
      expect(headers.get('x-forwarded-for')).toBeNull();
    }
  });

  it('adds no client on the internal path when the edge named none', async () => {
    vi.stubEnv('API_INTERNAL_URL', 'http://api.internal:3000');
    const fetchMock = stubFetch(new Response('{}', { status: 200 }));
    await proxyApiRequest(new Request('http://localhost/me'), '/me');
    const headers = (fetchMock.mock.calls[0] as [URL, RequestInit])[1].headers as Headers;
    expect([...headers.keys()]).toEqual([]);
  });

  it.each([undefined, '', '  '])(
    'uses the public api and names no client when API_INTERNAL_URL is %j',
    async (value) => {
      vi.stubEnv('API_INTERNAL_URL', value);
      const fetchMock = stubFetch(new Response('{}', { status: 200 }));
      await proxyApiRequest(edgeRequest('203.0.113.1'), '/auth/passkey/recovery/begin');
      const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
      expect(url.origin).toBe(API);
      const headers = init.headers as Headers;
      for (const name of ['cf-connecting-ip', 'cf-ipcountry', 'cf-ray']) {
        expect(headers.get(name)).toBeNull();
      }
    },
  );

  it('forwards the wallet signature headers', async () => {
    const fetchMock = stubFetch(new Response('{}', { status: 200 }));
    const request = new Request('http://localhost/lnurlpay/abc', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-breez-signature': 'sig',
        'x-breez-timestamp': '1700000000',
      },
      body: '{"username":"ada"}',
    });
    await proxyApiRequest(request, '/lnurlpay/abc');
    const headers = (fetchMock.mock.calls[0] as [URL, RequestInit])[1].headers as Headers;
    expect(headers.get('x-breez-signature')).toBe('sig');
    expect(headers.get('x-breez-timestamp')).toBe('1700000000');
  });

  it('passes the browser X-App-Build through unchanged and never adds one', async () => {
    process.env.NEXT_PUBLIC_BUILD_ID = 'server-build';
    const fetchMock = stubFetch(new Response('{}', { status: 200 }));
    await proxyApiRequest(
      new Request('http://localhost/auth/passkey/authenticate/begin', {
        method: 'POST',
        headers: { 'x-app-build': 'old-tab-build' },
      }),
      '/auth/passkey/authenticate/begin',
    );
    const sent = (fetchMock.mock.calls[0] as [URL, RequestInit])[1].headers as Headers;
    expect(sent.get('x-app-build')).toBe('old-tab-build');
    await proxyApiRequest(
      new Request('http://localhost/auth/passkey/authenticate/begin', { method: 'POST' }),
      '/auth/passkey/authenticate/begin',
    );
    const bare = (fetchMock.mock.calls[1] as [URL, RequestInit])[1].headers as Headers;
    expect(bare.get('x-app-build')).toBeNull();
    delete process.env.NEXT_PUBLIC_BUILD_ID;
  });

  it('forwards a JSON POST body as a buffer without duplex', async () => {
    const fetchMock = stubFetch(new Response('{}', { status: 200 }));
    const body = JSON.stringify({ address: 'a@b.com' });
    const request = new Request('http://localhost/me/lightning-address', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'content-length': String(body.length),
        'transfer-encoding': 'chunked',
      },
      body,
    });

    await proxyApiRequest(request, '/me/lightning-address');

    const [, init] = fetchMock.mock.calls[0] as [URL, RequestInit & { duplex?: string }];
    expect(init.method).toBe('POST');
    expect(init.body).toBeInstanceOf(ArrayBuffer);
    expect(init.duplex).toBeUndefined();
    expect(new TextDecoder().decode(init.body as ArrayBuffer)).toBe(body);
    const headers = init.headers as Headers;
    expect(headers.get('content-length')).toBe(String(body.length));
    expect(headers.get('transfer-encoding')).toBeNull();
  });

  it('forwards a multipart POST body as a stream with duplex half', async () => {
    const fetchMock = stubFetch(new Response('{}', { status: 200 }));
    const body = 'frame-bytes';
    const request = new Request('http://localhost/forum/messages', {
      method: 'POST',
      headers: {
        'content-type': 'multipart/form-data; boundary=x',
        'content-length': String(body.length),
      },
      body,
    });
    const originalBody = request.body;

    await proxyApiRequest(request, '/messages');

    const [, init] = fetchMock.mock.calls[0] as [URL, RequestInit & { duplex?: string }];
    expect(init.body).toBe(originalBody);
    expect(init.duplex).toBe('half');
  });

  it('buffers a POST body when content-type is missing', async () => {
    const fetchMock = stubFetch(new Response('{}', { status: 200 }));
    const bytes = new TextEncoder().encode('{"x":1}');
    const request = new Request('http://localhost/trust/verify', {
      method: 'POST',
      headers: { 'content-length': String(bytes.byteLength) },
      body: bytes,
    });

    await proxyApiRequest(request, '/trust/verify');

    const [, init] = fetchMock.mock.calls[0] as [URL, RequestInit & { duplex?: string }];
    expect(init.duplex).toBeUndefined();
    expect(init.body).toBeInstanceOf(ArrayBuffer);
  });

  it('forwards an empty POST without a duplex body', async () => {
    const fetchMock = stubFetch(new Response('{"error":"Unauthorized"}', { status: 401 }));
    const request = new Request('http://localhost/forum/notifications/read-all', {
      method: 'POST',
      headers: { 'content-length': '0' },
    });

    const res = await proxyApiRequest(request, '/notifications/read-all');

    expect(res.status).toBe(401);
    const [, init] = fetchMock.mock.calls[0] as [URL, RequestInit & { duplex?: string }];
    expect(init.method).toBe('POST');
    expect(init.body).toBeUndefined();
    expect(init.duplex).toBeUndefined();
  });

  it('forwards Range on GET and still drops x-ignored', async () => {
    const fetchMock = stubFetch(
      new Response('ab', { status: 206, headers: { 'content-type': 'video/mp4' } }),
    );
    const request = new Request('http://localhost/messages/m1/video.mp4', {
      headers: {
        Range: 'bytes=0-1',
        'x-ignored': 'no',
      },
    });

    await proxyApiRequest(request, '/messages/m1/video.mp4');

    const [, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    const headers = init.headers as Headers;
    expect(headers.get('range')).toBe('bytes=0-1');
    expect(headers.get('x-ignored')).toBeNull();
  });

  it('copies range and cache response headers from upstream', async () => {
    stubFetch(
      new Response('chunk', {
        status: 206,
        headers: {
          'content-type': 'video/mp4',
          'content-length': '5',
          'content-range': 'bytes 0-4/100',
          'accept-ranges': 'bytes',
          'cache-control': 'public, max-age=60',
          'content-disposition': 'inline',
        },
      }),
    );

    const res = await proxyApiRequest(
      new Request('http://localhost/messages/m1/video.mp4', {
        headers: { Range: 'bytes=0-4' },
      }),
      '/messages/m1/video.mp4',
    );

    expect(res.status).toBe(206);
    expect(res.headers.get('content-type')).toBe('video/mp4');
    expect(res.headers.get('content-length')).toBe('5');
    expect(res.headers.get('content-range')).toBe('bytes 0-4/100');
    expect(res.headers.get('accept-ranges')).toBe('bytes');
    expect(res.headers.get('cache-control')).toBe('public, max-age=60');
    expect(res.headers.get('content-disposition')).toBe('inline');
  });

  it('passes the client abort signal upstream only with forwardAbort', async () => {
    const fetchMock = stubFetch(new Response('{}', { status: 200 }));
    const client = new AbortController();
    const request = new Request('http://localhost/pay/ada/payment', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"amountSats":21}',
      signal: client.signal,
    });
    await proxyApiRequest(request, '/pay/ada/payment', { forwardAbort: true });
    const [, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(init.signal).toBe(request.signal);
    expect(init.signal?.aborted).toBe(false);
    client.abort();
    expect(init.signal?.aborted).toBe(true);
    expect(new TextDecoder().decode(init.body as ArrayBuffer)).toBe('{"amountSats":21}');

    await proxyApiRequest(new Request('http://localhost/me', { signal: client.signal }), '/me');
    const [, plain] = fetchMock.mock.calls[1] as [URL, RequestInit];
    expect(plain.signal).toBeUndefined();
    await proxyApiRequest(new Request('http://localhost/me'), '/me', {});
    expect((fetchMock.mock.calls[2] as [URL, RequestInit])[1].signal).toBeUndefined();
  });

  it('answers 502 when the client disconnects before the api answers', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              reject(new DOMException('aborted', 'AbortError'));
            });
          }),
      ),
    );
    const client = new AbortController();
    const pending = proxyApiRequest(
      new Request('http://localhost/pay/ada/payment', { method: 'POST', signal: client.signal }),
      '/pay/ada/payment',
      { forwardAbort: true },
    );
    client.abort();
    expect((await pending).status).toBe(502);
  });

  it('returns 502 JSON when the api URL is missing', async () => {
    delete process.env.NEXT_PUBLIC_API_URL;
    const res = await proxyApiRequest(new Request('http://localhost/me'), '/me');
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'Upstream api unreachable' });
  });

  it('returns 502 JSON when fetch throws', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')));

    const res = await proxyApiRequest(new Request('http://localhost/me'), '/me');

    expect(res.status).toBe(502);
    expect(res.headers.get('content-type')).toBe('application/json');
    expect(await res.json()).toEqual({ error: 'Upstream api unreachable' });
  });

  it('omits content-type on the client response when upstream has none', async () => {
    stubFetch(new Response(null, { status: 204 }));
    const res = await proxyApiRequest(new Request('http://localhost/me'), '/me');
    expect(res.status).toBe(204);
    expect(res.headers.get('content-type')).toBeNull();
  });
});

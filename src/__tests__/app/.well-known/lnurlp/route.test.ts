import { describe, expect, it, vi } from 'vitest';
import { proxyApiRequest } from '@/lib/api-proxy';

vi.mock('@/lib/api-proxy', () => ({
  proxyApiRequest: vi.fn(async () => new Response('{"tag":"payRequest"}', { status: 200 })),
}));

const proxyMock = vi.mocked(proxyApiRequest);

describe('GET /.well-known/lnurlp/:username', () => {
  it('proxies and sets CORS', async () => {
    const { GET } = await import('@/app/.well-known/lnurlp/[username]/route');
    const request = new Request('https://21.gifts/.well-known/lnurlp/ada');
    const res = await GET(request, { params: Promise.resolve({ username: 'ada' }) });
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(res.headers.get('Access-Control-Allow-Methods')).toBe('GET, OPTIONS');
    expect(proxyMock).toHaveBeenCalledWith(request, '/.well-known/lnurlp/ada');
  });

  it.each([
    ['NO_PENDING_PAYMENT', 404],
    ['RATE_LIMITED', 503],
  ])('passes on the version 2 query and the %s error answer', async (code, status) => {
    const { proxyApiRequest: forward } =
      await vi.importActual<typeof import('@/lib/api-proxy')>('@/lib/api-proxy');
    proxyMock.mockImplementationOnce(forward);
    const error = { version: 2, status: 'ERROR', code, reason: 'text', retryAfter: 5 };
    const upstream = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      Response.json(error, { status }),
    );
    vi.stubGlobal('fetch', upstream);
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.test');
    const { GET } = await import('@/app/.well-known/lnurlp/[username]/route');
    const res = await GET(
      new Request('https://21.gifts/.well-known/lnurlp/ada?version=2&timeout=0'),
      { params: Promise.resolve({ username: 'ada' }) },
    );
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    expect(String(upstream.mock.calls[0]?.[0])).toBe(
      'https://api.test/.well-known/lnurlp/ada?version=2&timeout=0',
    );
    expect(res.status).toBe(status);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(await res.json()).toEqual(error);
  });
});

describe('OPTIONS /.well-known/lnurlp/:username', () => {
  it('returns 204 CORS', async () => {
    const { OPTIONS } = await import('@/app/.well-known/lnurlp/[username]/route');
    const res = OPTIONS();
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });
});

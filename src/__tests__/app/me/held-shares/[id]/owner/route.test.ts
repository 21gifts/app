// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PUT } from '@/app/me/held-shares/[id]/owner/route';

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.NEXT_PUBLIC_API_URL;
});

describe('/me/held-shares/:id/owner', () => {
  it('PUT forwards the encoded id, Bearer auth, the JSON body and the upstream answer', async () => {
    process.env.NEXT_PUBLIC_API_URL = 'https://api.test';
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ error: 'Box has another owner' }, { status: 409 }));
    vi.stubGlobal('fetch', fetchMock);
    const response = await PUT(
      new Request('http://localhost/me/held-shares/id/owner', {
        method: 'PUT',
        headers: { authorization: 'Bearer token', 'content-type': 'application/json' },
        body: '{"ownerAccountId":"acc_bob"}',
      }),
      { params: Promise.resolve({ id: 'a/b' }) },
    );
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: 'Box has another owner' });
    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(String(url)).toBe('https://api.test/me/held-shares/a%2Fb/owner');
    expect(init.method).toBe('PUT');
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer token');
    expect(new TextDecoder().decode(init.body as ArrayBuffer)).toBe('{"ownerAccountId":"acc_bob"}');
  });
});

// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/loans/open/route';

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.NEXT_PUBLIC_API_URL;
});

describe('GET /loans/open', () => {
  it('forwards api GET /loans/open and passes the answer through', async () => {
    process.env.NEXT_PUBLIC_API_URL = 'https://api.test';
    const fetchMock = vi.fn().mockResolvedValue(new Response('[]', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const response = await GET(new Request('http://localhost/loans/open'));
    expect((fetchMock.mock.calls[0]?.[0] as URL).pathname).toBe('/loans/open');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([]);
  });
});

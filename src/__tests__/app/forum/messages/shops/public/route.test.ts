// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/api-proxies', () => ({
  proxyPublicShopsGet: vi.fn(() => Response.json({ shops: [] })),
}));

import { GET } from '@/app/forum/messages/shops/public/route';
import { proxyPublicShopsGet } from '@/lib/api-proxies';

afterEach(() => {
  vi.clearAllMocks();
});

describe('GET /forum/messages/shops/public', () => {
  it('delegates to proxyPublicShopsGet', async () => {
    const request = new Request('http://localhost/forum/messages/shops/public');
    const response = await GET(request);
    expect(proxyPublicShopsGet).toHaveBeenCalledWith(request);
    await expect(response.json()).resolves.toEqual({ shops: [] });
  });
});

// Read-only, so it also runs against the running systems (CONTRIBUTING.md, Live check).
import { expect, test, topic } from '../fixtures/environment';

test(
  'the health answer names the running build',
  topic('Service', 'Health', 'App is healthy'),
  async ({ request }) => {
    const response = await request.get('/healthz');
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({
      status: 'ok',
      version: expect.any(String),
      commit: expect.any(String),
    });
  },
);

test(
  'the api answers through the page',
  topic('Service', 'Api', 'Data arrives through the page'),
  async ({ request }) => {
    for (const path of ['/fx/spot', '/gifts/stats', '/messages/stats']) {
      const response = await request.get(path);
      expect(response.status(), path).toBe(200);
      expect(response.headers()['content-type'], path).toContain('application/json');
    }
  },
);

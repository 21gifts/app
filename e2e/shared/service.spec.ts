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
    for (const path of [
      '/funding/places',
      '/fx/spot',
      '/gifts/stats',
      '/messages/stats',
      '/translate',
    ]) {
      const response = await request.get(path);
      expect(response.status(), path).toBe(200);
      expect(response.headers()['content-type'], path).toContain('application/json');
    }
  },
);

test(
  'the directory of nostr names answers other apps',
  topic('Service', 'Api', 'Other apps find the nostr names'),
  async ({ request }) => {
    const response = await request.get('/.well-known/nostr.json');
    expect(response.status()).toBe(200);
    expect(response.headers()['access-control-allow-origin']).toBe('*');
    // the names stay out of the result lines
    const { names } = (await response.json()) as { names: object };
    expect(Object.keys(names).length > 0, 'a nostr name').toBe(true);
  },
);

test(
  'the app can be installed',
  topic('Service', 'Installation', 'App can be installed'),
  async ({ request }) => {
    const manifest = await request.get('/manifest.webmanifest');
    expect(manifest.status()).toBe(200);
    const { start_url: start, icons } = (await manifest.json()) as {
      start_url: string;
      icons: { src: string }[];
    };
    expect(start).toBe('/welcome');
    expect(icons.length).toBeGreaterThan(0);
    for (const { src } of icons) {
      const icon = await request.get(src);
      expect(icon.status(), src).toBe(200);
      expect(icon.headers()['content-type'], src).toBe('image/png');
    }
    const worker = await request.get('/sw.js');
    expect(worker.status()).toBe(200);
    expect(worker.headers()['content-type']).toContain('javascript');
  },
);

test(
  'search engines find the public pages',
  topic('Service', 'Search engines', 'Search engines find the pages'),
  async ({ request }) => {
    const robots = await request.get('/robots.txt');
    expect(robots.status()).toBe(200);
    expect(await robots.text()).toContain('Sitemap: https://21.gifts/sitemap.xml');
    const sitemap = await request.get('/sitemap.xml');
    expect(sitemap.status()).toBe(200);
    const listed = await sitemap.text();
    for (const path of ['/en', '/de', '/es', '/fil', '/about', '/legal', '/terms', '/stats'])
      expect(listed.includes(`<loc>https://21.gifts${path}</loc>`), path).toBe(true);
    const preview = await request.get('/og.png');
    expect([preview.status(), preview.headers()['content-type']]).toEqual([200, 'image/png']);
  },
);

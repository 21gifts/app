// Read-only, so it also runs against the running systems (CONTRIBUTING.md, Live check).
//
// The shop is the first one of the public directory at run time, which also holds shops without a complete address. No
// assertion compares or prints its name or address, so no result line can name it.
import { expect, test, topic } from '../fixtures/environment';

const SHOPS = '/shops/list?limit=1';

test(
  'the public page of a shop opens',
  topic('Shops', 'Shop page', 'Shop page opens'),
  async ({ page, request }) => {
    const { shops } = (await (await request.get(SHOPS)).json()) as { shops: { npub: string }[] };
    expect(shops.length > 0, 'a public shop').toBe(true);
    await page.goto(`/${shops[0]!.npub}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    // only a page that shows its shop links to the note
    await expect(page.locator('main a[href^="/messages/"]')).not.toHaveCount(0);
    await page.waitForLoadState('networkidle');
  },
);

test(
  'a short link leads to its page',
  topic('Shops', 'Short link', 'Short link leads to its page'),
  async ({ request }) => {
    const { shops } = (await (await request.get(SHOPS)).json()) as { shops: { npub: string }[] };
    expect(shops.length > 0, 'a public shop').toBe(true);
    // the directory names no note, the page of the shop links to it
    const shop = await (await request.get(`/${shops[0]!.npub}`)).text();
    const id = /href="\/messages\/([0-9a-f-]{36})"/.exec(shop)?.[1] ?? '';
    expect(id !== '', 'the note of the shop').toBe(true);
    const response = await request.get(`/l/${id.slice(0, 8)}`);
    expect(response.status()).toBe(200);
    expect(new URL(response.url()).pathname === `/messages/${id}`, 'the page of the note').toBe(
      true,
    );
  },
);

test(
  'the address of the map leads to the shops',
  topic('Shops', 'Map', 'Map address leads to the shops'),
  async ({ request }) => {
    const response = await request.get('/map');
    expect(response.status()).toBe(200);
    expect(new URL(response.url()).pathname).toBe('/shops');
  },
);

test(
  'the map gets its settings',
  topic('Shops', 'Map', 'Map gets its settings'),
  async ({ request }) => {
    const response = await request.get('/maps/key');
    expect(response.status()).toBe(200);
    // the value stays out of the result lines
    expect(Object.keys((await response.json()) as object)).toEqual(['key']);
  },
);

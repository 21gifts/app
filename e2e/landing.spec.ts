import { expect, test, type Page, type Route } from '@playwright/test';
import { getCatalog } from '../src/lib/messages';
import { MAP_LIBRARY, fulfillMapLibrary } from './map-library';

test.beforeEach(({ page }) => page.route(MAP_LIBRARY, fulfillMapLibrary));

/**
 * Marks this document so a document load can be detected.
 *
 * @param page - Page whose current document is marked.
 */
async function markDocument(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as unknown as { e2eDocument?: string }).e2eDocument = 'same';
  });
}

/**
 * Reads the document mark after navigation.
 *
 * @param page - Page whose current document is inspected.
 * @returns The mark, or null after a document load.
 */
async function sameDocument(page: Page): Promise<string | null> {
  return page.evaluate(() => (window as unknown as { e2eDocument?: string }).e2eDocument ?? null);
}

test('landing shows the 21.gifts wordmark', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: '21.gifts' }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: /Help people.*with Bitcoin/i })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Send help' })).toHaveAttribute('href', '/en/donate');
  await expect(page.locator('main').getByText('How it works', { exact: true })).toBeVisible();
  const bitcoinMarks = page.locator('main img[src="/bitcoin-symbol.svg"]');
  await expect(bitcoinMarks).toHaveCount(5);
  for (let index = 0; index < 5; index += 1) {
    const bitcoinMark = bitcoinMarks.nth(index);
    await expect(bitcoinMark).toHaveAttribute('aria-hidden', 'true');
    await expect(bitcoinMark).toBeVisible();
  }
  await expect
    .poll(() =>
      bitcoinMarks.evaluateAll((images) =>
        images.every(
          (image) => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0,
        ),
      ),
    )
    .toBe(true);
  await expect(page.getByRole('spinbutton')).toHaveCount(0);
});

test('opening a second FAQ question closes the first', async ({ page }) => {
  await page.goto('/');
  const questions = page.locator('#faq details');
  await questions.nth(0).locator('summary').click();
  await questions.nth(1).locator('summary').click();
  await expect(questions.nth(0)).toHaveJSProperty('open', false);
});

test('Function: MarketingHeader — the root info page shows no back arrow, the other marketing pages keep it', async ({
  page,
}) => {
  await page.goto('/about');
  const header = page.locator('header');
  await expect(header.getByRole('link', { name: 'Back to the forum' })).toHaveCount(1);
  await header.getByRole('link', { name: '21.gifts', exact: true }).click();
  await expect(page).toHaveURL(/\/en$/);
  await expect(page.getByRole('heading', { name: /Help people.*with Bitcoin/i })).toBeVisible();
  await expect(header.getByRole('link', { name: 'Back', exact: true })).toHaveCount(0);
  await expect(header.getByRole('link', { name: 'Back to the forum' })).toHaveCount(0);
  await expect(header.getByRole('button', { name: 'Back' })).toHaveCount(0);
  await page.goto('/');
  await expect(header.getByRole('link', { name: '21.gifts', exact: true })).toBeVisible();
  await expect(header.getByRole('link', { name: /^Back/ })).toHaveCount(0);
});

test('landing shows the project donate address', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '21.gifts also needs support' })).toBeVisible();
  await expect(page.getByRole('link', { name: '21gifts@21.gifts' })).toHaveAttribute(
    'href',
    'lightning:21gifts@21.gifts',
  );
});

test('Function: projectDonateAddress — the landing donate link is the platform account on this host', async ({
  page,
}) => {
  await page.goto('/');
  const project = page.locator('#project');
  await expect(project.getByRole('link', { name: '21gifts@21.gifts' })).toHaveAttribute(
    'href',
    'lightning:21gifts@21.gifts',
  );
});

test('Function: getPlatformUsername — the build platform username names the donate address', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('#project').getByRole('link', { name: /^21gifts@/ })).toBeVisible();
});

test('Happyland follows the giving journey and hides unverified claims', async ({ page }) => {
  await page.goto('/');
  const sections = page.locator('main > section');
  await expect(sections.nth(1)).toHaveAttribute('id', 'shops');
  await expect(sections.nth(2)).toHaveAttribute('id', 'how');
  await expect(sections.nth(4)).toHaveAttribute('id', 'why');
  await expect(sections.nth(5)).toHaveAttribute('id', 'happyland');
  await expect(page.locator('#shops')).toBeVisible();
  await expect(page.locator('#how')).toBeVisible();
  await expect(page.locator('#happyland')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Happyland in Tondo' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Happyland · Tondo/ })).toHaveAttribute(
    'href',
    '#happyland',
  );
  await expect(page.getByRole('heading', { name: '21.gifts on the ground' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'What your gift makes possible' })).toHaveCount(0);
});

test('Function: HomeMain — the later sections wait only for the first frame', async ({
  page,
  browser,
}) => {
  const layoutOf = (target: Page): Promise<string[]> =>
    target
      .locator('main > section')
      .evaluateAll((all) =>
        all.map((section) => getComputedStyle(section).getPropertyValue('content-visibility')),
      );

  // Without scripts the page stays as the server sent it.
  const context = await browser.newContext({ javaScriptEnabled: false });
  const sent = await context.newPage();
  await sent.goto('/');
  const [first, ...later] = await layoutOf(sent);
  expect(first).toBe('visible');
  expect(later.length).toBeGreaterThan(0);
  expect(new Set(later)).toEqual(new Set(['auto']));
  await sent.goto('/#faq');
  expect(new Set(await layoutOf(sent))).toEqual(new Set(['visible']));
  await context.close();

  await page.goto('/');
  await expect.poll(async () => new Set(await layoutOf(page))).toEqual(new Set(['visible']));
  await page.goto('/about');
  await page.goto('/#faq');
  await expect(page.locator('#faq')).toBeInViewport();
});

const SHOP_LIST = /\/forum\/messages\/shops\/public$/;

function publicShop(name: string, extra: Record<string, unknown>): Record<string, unknown> {
  return {
    id: `00000000-0000-4000-8000-${name.toLowerCase().padStart(12, '0')}`,
    name,
    description: '',
    lat: 14.6203,
    lng: 120.958,
    street: '',
    houseNumber: '',
    postalCode: '',
    city: '',
    country: 'Philippines',
    countryCode: 'PH',
    shopNpub: `npub1${'q'.repeat(58)}`,
    ...extra,
  };
}

/** Four 21.gifts shops in two countries; three share a corner of Manila. */
function shopList(): Record<string, unknown> {
  return {
    shops: [
      publicShop('Sample', {
        street: 'Nairobi road',
        lat: -1.29,
        lng: 36.82,
        photoUrl: 'https://api.21.gifts/messages/00000000-0000-4000-8000-000000sample/photo.jpg',
      }),
      publicShop('North', { street: 'Manila north', shopNpub: `npub1${'p'.repeat(58)}` }),
      publicShop('Mid', {
        street: 'Manila mid',
        lat: 14.62035,
        lng: 120.95805,
        shopNpub: `npub1${'z'.repeat(58)}`,
      }),
      publicShop('South', {
        street: 'Manila south',
        lat: 14.6204,
        lng: 120.9581,
        country: 'Kenya',
        countryCode: 'KE',
        shopNpub: `npub1${'a'.repeat(58)}`,
      }),
    ],
  };
}

/** Two shops in one country. */
function sameCountryList(): Record<string, unknown> {
  return {
    shops: [
      publicShop('Ann', { street: 'Nairobi road', lat: -1.29, lng: 36.82 }),
      publicShop('Bea', { street: 'Manila north', shopNpub: `npub1${'a'.repeat(58)}` }),
    ],
  };
}

async function fulfillShops(route: Route, body: unknown, status = 200): Promise<void> {
  await route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}

/**
 * Serves the public shop list and a decodable cover photo.
 *
 * @param page - Page whose requests are stubbed.
 */
async function stubPublicMap(page: Page): Promise<void> {
  await page.route(SHOP_LIST, (route) => fulfillShops(route, shopList()));
  await page.route(/\/messages\/[^/]+\/photo\.jpg$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAFCAYAAAB4ka1VAAAAH0lEQVR4AWP8+unNfwY8gImBAGBiIACYGAgAJgYCAABwvQPcvej1igAAAABJRU5ErkJggg==',
        'base64',
      ),
    });
  });
}

async function stubSameCountryMap(page: Page): Promise<void> {
  await page.route(SHOP_LIST, (route) => fulfillShops(route, sameCountryList()));
}

async function expectFirstCells(page: Page, names: readonly string[]): Promise<void> {
  await expect(page.locator('#shops tbody tr td:first-child > span:first-child')).toHaveText([
    ...names,
  ]);
}

test('Function: proxyPublicShopsGet — GET /forum/messages/shops/public answers without a session', async ({
  request,
}) => {
  const response = await request.get('/forum/messages/shops/public');
  expect(response.status()).toBe(200);
  expect(response.headers()['cache-control']).toBe('public, max-age=60');
  const body = (await response.json()) as { shops: { name: string; shopNpub: string }[] };
  expect(body.shops.map((shop) => shop.name)).toEqual(['Mock Shop']);
});

test('Function: fetchPublicShops — the homepage lists the shops of the public endpoint', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    requests.push(request.url());
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Table', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Mock Shop', exact: true })).toHaveAttribute(
    'href',
    `/npub1${'q'.repeat(58)}`,
  );
  expect(requests.some((url) => url.endsWith('/forum/messages/shops/public'))).toBe(true);
  expect(requests.some((url) => url.includes('opencryptopay'))).toBe(false);
});

test('Function: HomeShops table fits a 320px phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await stubPublicMap(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Table', exact: true }).click();
  const table = page.locator('#shops table');
  await expect(table).toBeVisible();
  await expect(table.getByRole('link', { name: 'Sample', exact: true })).toBeVisible();
  await expect(table.getByRole('columnheader')).toHaveCount(2);
  await page.evaluate(() => document.fonts.ready);
  await expect
    .poll(() => table.evaluate((node) => node.getBoundingClientRect().right - window.innerWidth))
    .toBeLessThanOrEqual(0);
  await expect
    .poll(() => table.locator('..').evaluate((node) => node.scrollWidth - node.clientWidth))
    .toBeLessThanOrEqual(1);
  for (const name of ['Name', 'Location']) {
    const label = table
      .getByRole('columnheader', { name, exact: true })
      .locator('button > span')
      .first();
    await expect(label).toBeVisible();
    await expect
      .poll(() => label.evaluate((node) => node.scrollWidth - node.clientWidth))
      .toBeLessThanOrEqual(1);
    await expect
      .poll(() =>
        label.evaluate((node) =>
          Math.abs(
            node.getBoundingClientRect().height -
              Number.parseFloat(getComputedStyle(node).lineHeight),
          ),
        ),
      )
      .toBeLessThanOrEqual(1);
  }
  const header = table.locator('th').filter({ hasText: 'Country' });
  await expect(header).toHaveCount(1);
  await expect(header).toBeHidden();
});

test('Function: HomeShops lists the published shops with their links', async ({ page }) => {
  await stubPublicMap(page);
  await page.goto('/');
  await expect(page.locator('section#shops')).toBeVisible();
  await expect(
    page.getByRole('heading', {
      name: 'These shops accept Bitcoin through 21.gifts',
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Table' }).click();
  await expect(page.getByRole('columnheader', { name: 'Country' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Activity' })).toHaveCount(0);
  await expect(page.getByRole('columnheader', { name: 'Shop' })).toHaveCount(0);
  const sample = page.getByRole('link', { name: 'Sample', exact: true });
  await expect(sample).toHaveAttribute('href', `/npub1${'q'.repeat(58)}`);
  await expect(page.getByRole('combobox', { name: 'Activity', exact: true })).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Blockchain', exact: true })).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Asset', exact: true })).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Name', exact: true })).toHaveCount(0);
});

test('Function: HomeShops shows the error and Try again when the list is unavailable', async ({
  page,
}) => {
  let requests = 0;
  await page.route(SHOP_LIST, async (route) => {
    requests += 1;
    if (requests === 1) {
      await fulfillShops(route, { error: 'Messages are unavailable' }, 503);
      return;
    }
    await fulfillShops(route, shopList());
  });
  await page.goto('/');
  await expect(page.getByText(getCatalog('en')['map.error'])).toBeVisible();
  await expect(page.getByText(getCatalog('en')['homeShops.empty'])).toHaveCount(0);
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByText(getCatalog('en')['map.error'])).toHaveCount(0);
  await page.getByRole('button', { name: 'Table', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Sample', exact: true })).toBeVisible();
  expect(requests).toBe(2);
});

test('Function: HomeShops opens the table when the map script fails', async ({ page }) => {
  await stubPublicMap(page);
  await page.route('https://unpkg.com/maplibre-gl@5.6.1/dist/maplibre-gl.js', (route) =>
    route.abort(),
  );
  await page.goto('/');
  await expect(page.getByText(getCatalog('en')['map.error'])).toBeVisible();
  await expect(page.getByRole('button', { name: 'Table' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('columnheader', { name: 'Country' })).toBeVisible();
});

test('Function: HomeShops rejects a body without a shop list without showing empty', async ({
  page,
}) => {
  await page.route(SHOP_LIST, (route) => fulfillShops(route, []));
  await page.goto('/');
  await expect(page.getByText(getCatalog('en')['map.error'])).toBeVisible();
  await expect(page.getByText(getCatalog('en')['homeShops.empty'])).toHaveCount(0);
});

test('Function: HomeShops hides the filter when no shops are published', async ({ page }) => {
  await page.route(SHOP_LIST, (route) => fulfillShops(route, { shops: [] }));
  await page.goto('/');
  await expect(page.getByText(getCatalog('en')['homeShops.empty'])).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Country', exact: true })).toHaveCount(0);
  await expect(page.locator('.shop-legend')).toHaveCount(0);
});

test('Function: FilterMenu shows the chosen value on a 320px phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await stubPublicMap(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Table', exact: true }).click();
  const country = page.getByRole('combobox', { name: 'Country', exact: true });
  await country.click();
  await page.getByRole('option', { name: 'Philippines', exact: true }).click();
  await expect(country).toHaveAttribute('aria-expanded', 'false');
  await expect(country).toHaveAttribute('data-value', 'PH');
  const value = country.locator('[data-shop-value]');
  await expect(value).toHaveText('Philippines');
  await expect(value).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect
    .poll(() => value.evaluate((node) => node.getBoundingClientRect().width))
    .toBeGreaterThanOrEqual(60);
  await expect
    .poll(() => value.evaluate((node) => node.scrollWidth - node.clientWidth))
    .toBeLessThanOrEqual(1);
});

test('Function: MenuScroll shows the country rows', async ({ page }) => {
  await stubPublicMap(page);
  await page.goto('/');
  await page.getByRole('combobox', { name: 'Country', exact: true }).click();
  const list = page.getByRole('listbox', { name: 'Country' });
  await expect(list.getByRole('option', { name: 'All', exact: true })).toBeVisible();
  await expect(list.getByRole('option', { name: 'Kenya', exact: true })).toBeVisible();
});

test('Function: FilterOption selects Kenya', async ({ page }) => {
  await stubPublicMap(page);
  await page.goto('/');
  const filter = page.getByRole('combobox', { name: 'Country', exact: true });
  await filter.click();
  await page.getByRole('option', { name: 'Kenya', exact: true }).click();
  await expect(filter).toContainText('Kenya');
  await expect(page.getByRole('listbox', { name: 'Country' })).toHaveCount(0);
});

test('Function: HomeShops offers the countries of the shops', async ({ page }) => {
  await stubPublicMap(page);
  await page.goto('/');
  await page.getByRole('combobox', { name: 'Country', exact: true }).click();
  await expect(page.getByRole('listbox', { name: 'Country' }).getByRole('option')).toHaveText([
    'All',
    'Kenya',
    'Philippines',
  ]);
  await page.getByRole('option', { name: 'Kenya', exact: true }).click();
  await page.getByRole('button', { name: 'Table' }).click();
  await expectFirstCells(page, ['South']);
});

test('Function: HomeShops hides the country filter when every shop is in one country', async ({
  page,
}) => {
  await stubSameCountryMap(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Table' }).click();
  await expect(page.getByRole('cell', { name: 'Ann', exact: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Country', exact: true })).toHaveCount(0);
  await expect(page.getByRole('columnheader', { name: 'Name' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Location' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Country' })).toHaveCount(0);
});

test('Function: HomeShops sorts each column in both directions', async ({ page }) => {
  await stubPublicMap(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Table' }).click();
  await expectFirstCells(page, ['Mid', 'North', 'Sample', 'South']);
  await page.getByRole('button', { name: 'Name', exact: true }).click();
  await expectFirstCells(page, ['South', 'Sample', 'North', 'Mid']);
  await page.getByRole('button', { name: 'Location', exact: true }).click();
  await expectFirstCells(page, ['Mid', 'North', 'South', 'Sample']);
  await page.getByRole('button', { name: 'Location', exact: true }).click();
  await expectFirstCells(page, ['Sample', 'South', 'North', 'Mid']);
  await page.getByRole('button', { name: 'Country', exact: true }).click();
  await expectFirstCells(page, ['South', 'Mid', 'North', 'Sample']);
  await page.getByRole('button', { name: 'Country', exact: true }).click();
  await expectFirstCells(page, ['Mid', 'North', 'Sample', 'South']);
  await page.getByRole('button', { name: 'Name', exact: true }).click();
  await expectFirstCells(page, ['Mid', 'North', 'Sample', 'South']);
  await page.getByRole('button', { name: 'Location', exact: true }).click();
  await page.getByRole('button', { name: 'Location', exact: true }).click();
  await page.getByRole('combobox', { name: 'Country', exact: true }).click();
  await page.getByRole('option', { name: 'Philippines', exact: true }).click();
  await expectFirstCells(page, ['Sample', 'North', 'Mid']);
});

test('Function: HomeShops clusters overlapping pins and opens them', async ({ page }) => {
  await stubPublicMap(page);
  await page.goto('/');
  const cluster = page.getByRole('button', { name: '3 shops' });
  await expect(cluster).toBeVisible({ timeout: 20_000 });
  const pins = page.locator('#shop-places-map .shop-place-marker:not(.is-clustered)');
  await expect(pins).toHaveCount(1);
  await cluster.click();
  await expect(pins).toHaveCount(4, { timeout: 20_000 });
  await expect(cluster).toHaveCount(0);
});

test('Function: HomeShops moves focus to the map when wheel zoom hides the focused pin', async ({
  page,
}) => {
  await stubPublicMap(page);
  await page.goto('/');
  const canvas = page.locator('#shop-places-map .maplibregl-canvas');
  const pin = page.locator('#shop-places-map button[aria-label="Sample"]');
  await expect(pin).toBeVisible({ timeout: 20_000 });
  await canvas.scrollIntoViewIfNeeded();
  await expect(canvas).toHaveAttribute('tabindex', '0');
  await pin.focus();
  await expect(pin).toBeFocused();
  const box = await canvas.boundingBox();
  if (box === null) throw new Error('missing map canvas box');
  await page.mouse.move(box.x + box.width - 120, box.y + box.height / 2);
  await page.mouse.wheel(0, -600);
  await expect(pin).toHaveClass(/is-offscreen/, { timeout: 10_000 });
  await expect(pin).toBeHidden();
  await expect(canvas).toBeFocused();
});

test('Function: HomeShops popup shows the cover photo when the shop has one', async ({ page }) => {
  await stubPublicMap(page);
  await page.goto('/');
  const lone = page.locator('#shop-places-map .shop-place-marker:not(.is-clustered)');
  await expect(lone).toHaveCount(1, { timeout: 20_000 });
  await page.getByRole('button', { name: 'Sample', exact: true }).click();
  const photo = page.locator('.shop-popup-photo');
  await expect(photo).toBeVisible();
  await expect(photo).toHaveAttribute(
    'src',
    '/messages/00000000-0000-4000-8000-000000sample/photo.jpg',
  );
  await expect
    .poll(() =>
      photo.evaluate((node) => {
        const image = node as HTMLImageElement;
        return image.complete && image.naturalWidth > 0;
      }),
    )
    .toBe(true);
  await page.getByRole('button', { name: 'Close popup' }).click();
  await expect(page.locator('.shop-popup-card')).toHaveCount(0);
  await page.getByRole('button', { name: '3 shops' }).click();
  await page.getByRole('button', { name: 'North', exact: true }).click();
  await expect(page.locator('.shop-popup-photo')).toHaveCount(0);
  await expect(page.locator('.shop-popup-name')).toHaveText('North');
});

test('Function: HomeShops popup name link opens the shop without a document load', async ({
  page,
}) => {
  await stubPublicMap(page);
  await page.goto('/');
  const sample = page.getByRole('button', { name: 'Sample', exact: true });
  await expect(sample).toBeVisible({ timeout: 20_000 });
  await sample.click();
  const link = page.locator('.shop-popup-name');
  const shopPath = `/npub1${'q'.repeat(58)}`;
  await expect(link).toHaveAttribute('href', shopPath);
  await markDocument(page);
  await link.click();
  await expect(page).toHaveURL(new RegExp(`${shopPath}$`));
  expect(await sameDocument(page)).toBe('same');
});

test('Function: HomeShops keeps an open filter list inside a narrow window', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubPublicMap(page);
  await page.goto('/');
  const country = page.getByRole('combobox', { name: 'Country', exact: true });
  await country.scrollIntoViewIfNeeded();
  await country.click();
  const listbox = page.getByRole('listbox', { name: 'Country' });
  await expect(listbox).toBeVisible();
  await expect
    .poll(async () => {
      const box = await listbox.boundingBox();
      if (box === null) return false;
      const right = box.x + box.width;
      const bottom = box.y + box.height;
      return box.x >= 0 && box.y >= 0 && right <= 390 && box.width <= 358 && bottom <= 844;
    })
    .toBe(true);
});

test('Function: HomeShops keeps a pinned filter list inside a short window', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 180 });
  await stubPublicMap(page);
  await page.goto('/');
  const country = page.getByRole('combobox', { name: 'Country', exact: true });
  await country.scrollIntoViewIfNeeded();
  await country.click();
  const listbox = page.getByRole('listbox', { name: 'Country' });
  await expect(listbox).toHaveCSS('position', 'fixed');
  await expect
    .poll(async () => {
      const box = await listbox.boundingBox();
      if (box === null) return false;
      return box.x >= 0 && box.y >= 0 && box.x + box.width <= 390 && box.y + box.height <= 180;
    })
    .toBe(true);
});

test('legal page is reachable', async ({ page }) => {
  await page.goto('/legal');
  await expect(page.getByRole('heading', { name: 'Legal Notice' })).toBeVisible();
});

test('about page is reachable', async ({ page }) => {
  await page.goto('/about');
  await expect(page.getByRole('heading', { name: 'What 21.gifts stands for' })).toBeVisible();
});

test('landing mobile nav opens the section links', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(page.getByLabel('Primary').getByRole('link', { name: 'Handbook' })).toBeVisible();
  await expect(page.getByLabel('Primary').getByRole('link', { name: 'Log in' })).toBeVisible();
});

for (const locale of ['en', 'de', 'es', 'fil'] as const) {
  test(`Function: HappylandSection renders the ${locale} place portrait without overflow`, async ({
    page,
    context,
  }) => {
    await context.addCookies([{ name: 'locale', value: locale, url: 'http://localhost:3000' }]);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/');
    const section = page.locator('#happyland');
    await expect(section.getByRole('heading', { level: 2 })).toContainText('Happyland');
    await expect(section.locator('article')).toHaveCount(3);
    await expect(section.locator('img')).toHaveCount(4);
    await expect(section.locator('figcaption').first()).toContainText('Happyland');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  });
}

test('Happyland uses the original people photographs with equal gallery frames', async ({
  page,
}) => {
  await page.goto('/');
  const section = page.locator('#happyland');
  await expect(section.locator('img')).toHaveCount(4);
  const photos = ['food-stall', 'main-street', 'home', 'household'] as const;
  for (const photo of photos) {
    expect((await page.request.get(`/happyland/${photo}.webp`)).status()).toBe(200);
  }
  const sources = await section
    .locator('img')
    .evaluateAll((images) =>
      images.map((image) => decodeURIComponent((image as HTMLImageElement).currentSrc)),
    );
  expect(sources).toHaveLength(4);
  for (const [index, photo] of photos.entries()) {
    expect(sources[index] ?? '').toContain(`/happyland/${photo}.webp`);
  }
  const galleryImages = section.locator('figure img');
  const expectEqualFourByThree = async (): Promise<void> => {
    const frames = await galleryImages.evaluateAll((images) =>
      images.slice(1).map((image) => ({ width: image.clientWidth, height: image.clientHeight })),
    );
    expect(frames).toHaveLength(3);
    expect(new Set(frames.map(({ width }) => width)).size).toBe(1);
    expect(new Set(frames.map(({ height }) => height)).size).toBe(1);
    for (const frame of frames) {
      expect(Math.abs(frame.width / frame.height - 4 / 3)).toBeLessThanOrEqual(0.02);
    }
  };
  await expectEqualFourByThree();
  await page.setViewportSize({ width: 375, height: 812 });
  await expectEqualFourByThree();
  await expect(section.locator('article')).toHaveCount(3);
  for (const title of [
    'What others throw away',
    'Living in a cramped space',
    'Paths through the neighborhood',
  ]) {
    await expect(section.getByRole('heading', { name: title, exact: true })).toBeVisible();
  }
});

for (const locale of ['en', 'de', 'es', 'fil'] as const) {
  for (const width of [375, 768, 1024, 1280]) {
    test(`Function: MarketingHeader opens Happyland in ${locale} at ${width}px`, async ({
      page,
      context,
    }) => {
      await context.addCookies([{ name: 'locale', value: locale, url: 'http://localhost:3000' }]);
      await page.setViewportSize({ width, height: 812 });
      await page.goto('/');
      const menu = page.getByRole('button', {
        name: getCatalog(locale)['aria.menu'],
        exact: true,
        includeHidden: true,
      });
      if (await menu.isVisible()) await menu.click();
      const nav = page.locator('header nav');
      const happyland = nav.getByRole('link', { name: 'Happyland', exact: true });
      await expect(nav.getByRole('link').nth(0)).toHaveAttribute('href', `/${locale}#how`);
      await expect(nav.getByRole('link').nth(1)).toHaveText('Happyland');
      await expect(happyland).toHaveAttribute('href', `/${locale}#happyland`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      await happyland.click();
      await expect(page).toHaveURL(new RegExp(`/${locale}#happyland$`));
      await expect(page.locator('#happyland-title')).toBeInViewport();
      await expect(menu).toHaveAttribute('aria-expanded', 'false');
      await expect
        .poll(async () => {
          const heading = await page.locator('#happyland-title').boundingBox();
          const header = await page.locator('header').boundingBox();
          return heading !== null && header !== null && heading.y >= header.y + header.height;
        })
        .toBe(true);
    });
  }
}

for (const width of [375, 1280]) {
  test(`Happyland navigation returns from About to the Happyland section at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 812 });
    await page.goto('/about');
    const menu = page.getByRole('button', { name: 'Menu', exact: true, includeHidden: true });
    if (await menu.isVisible()) await menu.click();
    await page.locator('header nav').getByRole('link', { name: 'Happyland', exact: true }).click();
    await expect(page).toHaveURL(/\/en#happyland$/);
    await expect(page.locator('#happyland-title')).toBeInViewport();
    await expect(
      page.getByRole('button', { name: 'Menu', exact: true, includeHidden: true }),
    ).toHaveAttribute('aria-expanded', 'false');
  });
}

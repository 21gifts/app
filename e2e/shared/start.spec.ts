// Read-only, so it also runs against the running systems (CONTRIBUTING.md, Live check).
import { consoleErrors, expect, test, topic } from '../fixtures/environment';

test(
  'the landing page renders without a console error',
  topic('Start', 'Home page', 'Home page opens without an error'),
  async ({ page }) => {
    const errors = consoleErrors(page);
    await page.goto('/');
    await expect(
      page.getByRole('heading', { level: 1, name: /Help people.*with Bitcoin/i }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: '21.gifts' }).first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(errors).toEqual([]);
  },
);

test(
  'the landing page lists the public shops',
  topic('Start', 'Home page', 'Home page lists the shops'),
  async ({ page }) => {
    const list = page.waitForResponse('**/forum/messages/shops/public');
    await page.goto('/');
    const answer = await list;
    expect(answer.status()).toBe(200);
    const { shops } = (await answer.json()) as { shops: unknown[] };
    await page.getByRole('button', { name: 'Table' }).click();
    await expect(page.locator('#shops table')).toBeVisible();
    // the list holds complete shops only and may be empty, which is no failure of the page
    await expect(page.locator('#shops tbody tr')).toHaveCount(shops.length);
    await page.waitForLoadState('networkidle');
  },
);

test(
  'a visitor switches the shops between table and map',
  topic('Start', 'Home page', 'Shops change between table and map'),
  async ({ page }) => {
    await page.goto('/');
    const table = page.getByRole('button', { name: 'Table' });
    const map = page.getByRole('button', { name: 'Map', exact: true });
    // the map library is left out, so the page itself changes to the table once
    await expect(table).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#shop-places-map')).toBeHidden();
    await map.click();
    await expect(map).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#shop-places-map')).toBeVisible();
    await expect(page.locator('#shops table')).toBeHidden();
    await table.click();
    await expect(page.locator('#shops table')).toBeVisible();
    await page.waitForLoadState('networkidle');
  },
);

// The order and the number of the rows are compared as yes or no, so no result line can name a shop.
test(
  'a visitor sorts the table of the shops',
  topic('Start', 'Home page', 'Table of the shops can be sorted'),
  async ({ page }) => {
    const list = page.waitForResponse('**/forum/messages/shops/public');
    await page.goto('/');
    const { shops } = (await (await list).json()) as { shops: unknown[] };
    await page.getByRole('button', { name: 'Table' }).click();
    const rows = page.locator('#shops tbody tr');
    await expect(rows).toHaveCount(shops.length);
    const { compare } = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
    const inOrder = async (direction: 1 | -1): Promise<boolean> => {
      const names = await rows.locator('td:first-child a').allTextContents();
      return names.every(
        (name, index) => index === 0 || compare(names[index - 1]!, name) * direction <= 0,
      );
    };
    const name = page.getByRole('columnheader', { name: 'Name' });
    const location = page.getByRole('columnheader', { name: 'Location' });
    await expect(name).toHaveAttribute('aria-sort', 'ascending');
    expect(await inOrder(1), 'names in order').toBe(true);
    await name.getByRole('button').click();
    await expect(name).toHaveAttribute('aria-sort', 'descending');
    expect(await inOrder(-1), 'names in reverse order').toBe(true);
    await location.getByRole('button').click();
    await expect(location).toHaveAttribute('aria-sort', 'ascending');
    await expect(name).toHaveAttribute('aria-sort', 'none');
    await expect(rows).toHaveCount(shops.length);
    await page.waitForLoadState('networkidle');
  },
);

test(
  'a visitor filters the shops by country when they are in more than one',
  topic('Start', 'Home page', 'Country filter fits the shops'),
  async ({ page }) => {
    const list = page.waitForResponse('**/forum/messages/shops/public');
    await page.goto('/');
    const { shops } = (await (await list).json()) as { shops: { countryCode?: string }[] };
    await page.getByRole('button', { name: 'Table' }).click();
    const rows = page.locator('#shops tbody tr');
    await expect(rows).toHaveCount(shops.length);
    const countries = new Set(shops.flatMap(({ countryCode }) => countryCode || []));
    const filter = page.locator('#shops').getByRole('combobox');
    await expect(filter).toHaveCount(countries.size > 1 ? 1 : 0);
    if (countries.size > 1) {
      await filter.click();
      await page.locator('#shops').getByRole('option').nth(1).click();
      await expect(filter).not.toHaveAttribute('data-value', '');
      const chosen = await filter.getAttribute('data-value');
      await expect(rows).toHaveCount(
        shops.filter(({ countryCode }) => countryCode === chosen).length,
      );
    }
    await page.waitForLoadState('networkidle');
  },
);

test(
  'the login page renders without a console error',
  topic('Start', 'Login', 'Login page opens without an error'),
  async ({ page }) => {
    const errors = consoleErrors(page);
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Log in with your device' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(errors).toEqual([]);
  },
);

test(
  'the recovery page renders without a console error',
  topic('Start', 'Login', 'Recovery page opens without an error'),
  async ({ page }) => {
    const errors = consoleErrors(page);
    await page.goto('/recover');
    await expect(page.getByRole('heading', { name: 'Recover your account' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(errors).toEqual([]);
  },
);

test('the handbook opens', topic('Start', 'Handbook', 'Handbook opens'), async ({ page }) => {
  await page.goto('/handbook');
  await expect(page.getByRole('heading', { name: 'Handbook' }).first()).toBeVisible();
  await page.waitForLoadState('networkidle');
});

// read without a browser: the page of the screens shows hundreds of pictures
test(
  'every part of the handbook answers, and a picture of it',
  topic('Start', 'Handbook', 'All parts of the handbook answer'),
  async ({ request }) => {
    for (const part of ['endpoints', 'functions', 'screens']) {
      const response = await request.get(`/handbook/${part}`);
      expect(response.status(), part).toBe(200);
      expect(/<h1\b/.test(await response.text()), `heading of ${part}`).toBe(true);
    }
    const picture = await request.get('/handbook-images/screen-root-desktop-light.png');
    expect(picture.status()).toBe(200);
    expect(picture.headers()['content-type']).toBe('image/png');
  },
);

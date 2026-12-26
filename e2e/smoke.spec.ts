import { expect, test } from '@playwright/test';

test('unknown path shows the 404 screen', async ({ page }) => {
  await page.goto('/404');
  await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
  await expect(page.getByText('This page does not exist.')).toBeVisible();
});

test('stats nav is on the landing page', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Stats' }),
  ).toBeVisible();
});

test('landing page renders the wordmark', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: '21.gifts' }).first()).toBeVisible();
});

test('healthz returns ok', async ({ request }) => {
  const res = await request.get('/healthz');

  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ status: 'ok', version: 'dev', commit: 'dev' });
});

test('homepage sends HSTS', async ({ request }) => {
  const res = await request.get('/');

  expect(res.status()).toBe(200);
  expect(res.headers()['strict-transport-security']).toBe(
    'max-age=63072000; includeSubDomains; preload',
  );
});

test('http x-forwarded-proto upgrades to https://21.gifts/', async ({ request }) => {
  const res = await request.get('/', {
    headers: { 'x-forwarded-proto': 'http' },
    maxRedirects: 0,
  });

  expect(res.status()).toBe(308);
  expect(res.headers()['location']).toBe('https://21.gifts/');
});

test('favicon.ico is served as an image', async ({ request }) => {
  const res = await request.get('/favicon.ico');

  expect(res.status()).toBe(200);
  expect(res.headers()['content-type'] ?? '').toMatch(/image\//);
});

test('favicon.svg is served as svg', async ({ request }) => {
  const res = await request.get('/favicon.svg');

  expect(res.status()).toBe(200);
  expect(res.headers()['content-type'] ?? '').toMatch(/image\/svg\+xml|svg/);
});

test('apple-touch-icon.png is served as png', async ({ request }) => {
  const res = await request.get('/apple-touch-icon.png');

  expect(res.status()).toBe(200);
  expect(res.headers()['content-type'] ?? '').toMatch(/image\/png/);
});

test('og.png is served as png', async ({ request }) => {
  const res = await request.get('/og.png');

  expect(res.status()).toBe(200);
  expect(res.headers()['content-type'] ?? '').toMatch(/image\/png/);
});

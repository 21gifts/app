import { expect, test, type Page } from '@playwright/test';
import { stubCamera } from './camera';
import { fulfillSpot } from './fx-spot';

/** The member whose profile is opened. */
const CAROL_ID = '22222222-2222-4222-8222-222222222222';

/** View key of Carol's public profile (not the signed-in member's own key). */
const CAROL_VIEW_KEY = 'c'.repeat(64);

const CAROL = {
  id: CAROL_ID,
  name: 'Carol',
  location: null,
  role: 'verified',
  username: 'carol',
  lightningAddress: 'carol@21.gifts',
  createdAt: '2026-01-15T12:00:00.000Z',
  aboutMe: null,
  profileMessage: null,
  postCount: 0,
  replyCount: 0,
};

const EMPTY_ACTIVITY = {
  donatedSats: 0,
  receivedSats: 0,
  donatedOverTime: [],
  receivedOverTime: [],
  fx: {
    quote: 'BTC-USD',
    dayBasis: 'utc',
    source: 'coinbase-exchange-daily-close',
    quotes: [{ code: 'USD', pair: 'BTC-USD', source: 'coinbase-exchange-daily-close' }],
  },
};

const SEND = 'Send from your wallet';

/**
 * Signs in a member whose wallet counts as open in a Playwright build.
 *
 * @param page - The page to sign in.
 * @param username - The member's handle.
 * @param id - The member's account id.
 */
async function signIn(page: Page, username: string, id = 'acc_e2e'): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id,
        linkingKey: `02${'a'.repeat(62)}`,
        role: 'basis',
        name: 'Ada',
        username,
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: true,
        createdAt: 1_700_000_000,
        rulesAgreedAt: 1,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        aboutMeHasPhoto: false,
        setup: null,
        missing: [],
        walletRequired: true,
        walletBackupSeenAt: 1,
        passkeyCredentialId: 'AQIDBAUGBwgJCgsMDQ4PEA',
      }),
    });
  });
}

/**
 * Serves Carol's member card and activity, with `overrides` on the card.
 *
 * @param page - The page under test.
 * @param overrides - Fields replaced on the member card.
 */
async function serveCarol(page: Page, overrides: Record<string, unknown> = {}): Promise<void> {
  await page.route(`**/forum/members/${CAROL_ID}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ...CAROL, ...overrides }),
    });
  });
  await page.route(`**/forum/members/${CAROL_ID}/activity`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(EMPTY_ACTIVITY),
    });
  });
}

test('Function: SendFromWalletButton — a member profile offers Send from your wallet under the address', async ({
  page,
}) => {
  await fulfillSpot(page);
  await signIn(page, 'ada');
  await serveCarol(page);
  await stubCamera(page, { kind: 'blank' });
  await page.route('**/pay/carol', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ charge: null }),
    });
  });
  // `balance-ready` pins the wallet as ready (Playwright builds only).
  await page.goto(`/members/${CAROL_ID}?visual=balance-ready`);
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
  await expect(page.getByText('carol@21.gifts')).toBeVisible();
  const send = page.getByRole('link', { name: SEND });
  await expect(send).toBeVisible();
  await expect(send).toHaveAttribute('href', '/wallet?send=carol');
  await send.click();
  await expect(page).toHaveURL(/\/wallet$/);
  const region = page.getByRole('region', { name: 'Send Bitcoin' });
  await expect(region).toBeVisible();
  // The Playwright build has no wallet key, so the read of Carol's address ends in the
  // send flow's own alert instead of the amount step.
  await expect(region.getByRole('alert')).toHaveText(
    'Your 21.gifts wallet is not available here, so this cannot be paid.',
  );
});

test('Function: SendFromWalletButton — no Send on a member profile without a ready wallet', async ({
  page,
}) => {
  await fulfillSpot(page);
  await signIn(page, 'ada');
  await serveCarol(page);
  // No wallet key in a Playwright build: the wallet is not available, so no Send.
  await page.goto(`/members/${CAROL_ID}`);
  await expect(page.getByText('carol@21.gifts')).toBeVisible();
  await expect(page.getByRole('link', { name: SEND })).toHaveCount(0);
});

test('Function: SendFromWalletButton — no Send for a member who cannot receive yet', async ({
  page,
}) => {
  await fulfillSpot(page);
  await signIn(page, 'ada');
  await serveCarol(page, { lightningAddress: null });
  await page.goto(`/members/${CAROL_ID}?visual=balance-ready`);
  await expect(page.getByText("Can't receive yet")).toBeVisible();
  await expect(page.getByRole('link', { name: SEND })).toHaveCount(0);
});

test('Function: SendFromWalletButton — no Send on your own profile', async ({ page }) => {
  await fulfillSpot(page);
  await signIn(page, 'carol', CAROL_ID);
  await serveCarol(page);
  await page.goto(`/members/${CAROL_ID}?visual=balance-ready`);
  await expect(page.getByText('carol@21.gifts')).toBeVisible();
  await expect(page.getByRole('link', { name: SEND })).toHaveCount(0);
});

/**
 * Serves Carol's public view-key card and its activity.
 *
 * @param page - The page under test.
 */
async function serveCarolView(page: Page): Promise<void> {
  await page.route(new RegExp(`/view-key/${CAROL_VIEW_KEY}$`), async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: CAROL_ID,
        name: 'Carol',
        username: 'carol',
        location: null,
        lightningAddress: 'carol@21.gifts',
        lightningAddressVerified: true,
        createdAt: 1,
        hasPasskey: true,
        aboutMe: null,
      }),
    });
  });
  await page.route('**/view-key/**/activity**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(EMPTY_ACTIVITY),
    });
  });
}

test('Function: SendFromWalletButton — the public view of a profile offers Send to a signed-in member', async ({
  page,
}) => {
  await fulfillSpot(page);
  await signIn(page, 'ada');
  await serveCarol(page);
  await serveCarolView(page);
  await page.goto(`/view/${CAROL_VIEW_KEY}?visual=balance-ready`);
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
  await expect(page.getByText('carol@21.gifts')).toBeVisible();
  await expect(page.getByRole('link', { name: SEND })).toHaveAttribute(
    'href',
    '/wallet?send=carol',
  );
});

test('Function: SendFromWalletButton — signed out, the public view of a profile shows no Send', async ({
  page,
}) => {
  await fulfillSpot(page);
  await serveCarolView(page);
  await page.goto(`/view/${CAROL_VIEW_KEY}?visual=balance-ready`);
  await expect(page.getByText('carol@21.gifts')).toBeVisible();
  await expect(page.getByRole('link', { name: SEND })).toHaveCount(0);
});

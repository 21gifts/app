import { expect, test, type Page } from '@playwright/test';
import { fulfillSpot } from './fx-spot';

/** The mock api's `GET /loans/open` rows, as the same-origin proxy passes them on. */
const OPEN_LOANS = [
  {
    messageId: 'loan-ana',
    accountId: 'acc-ana',
    name: 'Ana',
    currency: 'BTC',
    outstanding: 9000,
    overdue: true,
  },
  {
    messageId: 'loan-ben',
    accountId: 'acc-ben',
    name: 'Ben',
    currency: 'USD',
    outstanding: '12.50',
    overdue: false,
  },
  {
    messageId: 'loan-maria',
    accountId: 'acc-maria',
    name: 'Maria',
    currency: 'PHP',
    outstanding: '1500.00',
    overdue: true,
  },
  {
    messageId: 'loan-jose',
    accountId: 'acc-jose',
    name: 'Jose',
    currency: 'BTC',
    outstanding: 42000,
    overdue: false,
  },
];

/**
 * Signs in a member; a Playwright build has no wallet to open, so the session counts as active.
 *
 * @param page - The page to sign in.
 */
async function signIn(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: `02${'a'.repeat(62)}`,
        role: 'basis',
        name: 'Ada',
        username: 'ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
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

test('Function: OpenLoansPage — /loans shows the open loans without a login', async ({ page }) => {
  await fulfillSpot(page);
  const response = await page.goto('/loans');
  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL(/\/loans$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Open loans' })).toBeVisible();
  await expect(
    page.getByText(
      'Loans that members are still repaying. Overdue loans come first, then the largest amounts.',
    ),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back to the forum' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Menu' })).toHaveCount(0);
});

test('Function: sortOpenLoans — overdue loans first, then the largest worth in bitcoin', async ({
  page,
}) => {
  await fulfillSpot(page);
  await page.goto('/loans');
  const rows = page.getByRole('list', { name: 'Open loans' }).getByRole('listitem');
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0)).toContainText('Maria');
  await expect(rows.nth(1)).toContainText('Ana');
  await expect(rows.nth(2)).toContainText('Jose');
  await expect(rows.nth(3)).toContainText('Ben');
  await expect(rows.nth(0)).toContainText('Overdue');
  await expect(rows.nth(1)).toContainText('Overdue');
  await expect(rows.nth(2)).toContainText('On schedule');
  await expect(rows.nth(3)).toContainText('On schedule');
});

test('Function: OpenLoansLoader — each amount stays in the loan currency with the other unit beside it', async ({
  page,
}) => {
  await fulfillSpot(page);
  await page.goto('/loans');
  const rows = page.getByRole('list', { name: 'Open loans' }).getByRole('listitem');
  // Fiat loans show the stored figure as it is, with its bitcoin worth at the current spot.
  await expect(rows.nth(0)).toContainText("₱1'500.00 · ₿26'786");
  await expect(rows.nth(3)).toContainText("$12.50 · ₿12'500");
  // Bitcoin loans show ₿ with the visitor's fiat at the current spot.
  await expect(rows.nth(1)).toContainText("₿9'000 · $9.00");
  await expect(rows.nth(2)).toContainText("₿42'000 · $42.00");
});

test('Function: OpenLoansLoader — signed out, names are plain text and each row links to its loan post', async ({
  page,
}) => {
  await fulfillSpot(page);
  await page.goto('/loans');
  const list = page.getByRole('list', { name: 'Open loans' });
  await expect(list.getByRole('link', { name: 'Maria' })).toHaveCount(0);
  const posts = list.getByRole('link', { name: 'View loan' });
  await expect(posts).toHaveCount(4);
  await expect(posts.nth(0)).toHaveAttribute('href', '/messages/loan-maria');
  await posts.nth(0).click();
  await expect(page).toHaveURL(/\/messages\/loan-maria$/);
});

test('Function: OpenLoansLoader — signed in, names link to the member profile', async ({
  page,
}) => {
  await fulfillSpot(page);
  await signIn(page);
  await page.goto('/loans');
  const list = page.getByRole('list', { name: 'Open loans' });
  await expect(list.getByRole('link', { name: 'Maria' })).toHaveAttribute(
    'href',
    '/members/acc-maria',
  );
  await expect(page.getByRole('button', { name: 'Menu' })).toBeVisible();
});

test('Function: openLoanSats — without a spot, fiat loans show only their figure and follow the bitcoin loans', async ({
  page,
}) => {
  await fulfillSpot(page, {});
  await page.goto('/loans');
  const rows = page.getByRole('list', { name: 'Open loans' }).getByRole('listitem');
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0)).toContainText('Ana');
  await expect(rows.nth(0)).toContainText("₿9'000");
  await expect(rows.nth(1)).toContainText('Maria');
  await expect(rows.nth(1)).toContainText("₱1'500.00");
  await expect(rows.nth(1)).not.toContainText('₿');
  await expect(rows.nth(2)).toContainText('Jose');
  await expect(rows.nth(3)).toContainText('Ben');
  await expect(rows.nth(3)).not.toContainText('₿');
});

test('Function: OpenLoansLoader — no open loans shows the empty sentence', async ({ page }) => {
  await page.route('**/loans/open', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  await page.goto('/loans');
  await expect(page.getByText('There are no open loans right now.')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Open loans' })).toHaveCount(0);
});

test('Function: OpenLoansLoader — 503 shows the error and Try again loads again', async ({
  page,
}) => {
  await fulfillSpot(page);
  let calls = 0;
  await page.route('**/loans/open', async (route) => {
    calls += 1;
    if (calls === 1) {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Loans unavailable' }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(OPEN_LOANS),
    });
  });
  await page.goto('/loans');
  await expect(page.getByRole('alert')).toHaveText(
    'Could not load the open loans. Please try again.',
  );
  await page.getByRole('button', { name: 'Try again' }).click();
  const rows = page.getByRole('list', { name: 'Open loans' }).getByRole('listitem');
  await expect(rows).toHaveCount(4);
});

test('Function: fetchOpenLoans — a { loans } envelope reads as the same list', async ({ page }) => {
  await fulfillSpot(page);
  await page.route('**/loans/open', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ loans: OPEN_LOANS.slice(0, 1) }),
    });
  });
  await page.goto('/loans');
  const rows = page.getByRole('list', { name: 'Open loans' }).getByRole('listitem');
  await expect(rows).toHaveCount(1);
  await expect(rows.nth(0)).toContainText('Ana');
});

test('Function: fetchOpenLoans — a malformed body shows the error', async ({ page }) => {
  await page.route('**/loans/open', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ ...OPEN_LOANS[0], outstanding: 'many' }]),
    });
  });
  await page.goto('/loans');
  await expect(page.getByText('Could not load the open loans. Please try again.')).toBeVisible();
});

test('Function: proxyOpenLoansGet — GET /loans/open proxies the public open loans', async ({
  request,
}) => {
  const response = await request.get('/loans/open');
  expect(response.status()).toBe(200);
  expect(response.headers()['cache-control']).toBe('no-store');
  expect(await response.json()).toEqual(OPEN_LOANS);
});

test('Function: GET — /loans/open needs no session', async ({ request }) => {
  const response = await request.get('/loans/open');
  expect(response.status()).toBe(200);
  expect(Array.isArray(await response.json())).toBe(true);
});

test('the signed-in Menu row Open loans opens /loans', async ({ page }) => {
  await fulfillSpot(page);
  await signIn(page);
  await page.goto('/wallet');
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('link', { name: 'Open loans', exact: true }).click();
  await expect(page).toHaveURL(/\/loans$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Open loans' })).toBeVisible();
});

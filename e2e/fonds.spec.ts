import { expect, test, type Page } from '@playwright/test';
import { stubCamera } from './camera';
import { fulfillSpot } from './fx-spot';

const FOND_USERNAME = 'tondo-fond';

/** The Fond wallet's deposit address the mock summary carries. */
const ONCHAIN_ADDRESS = 'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr';

const SUMMARY = {
  username: FOND_USERNAME,
  onchainAddress: ONCHAIN_ADDRESS,
  receivedSats: 210_000,
  paidOutSats: 21_000,
  feesSats: 210,
  balanceSats: 189_000,
  balanceSyncedAt: '2026-11-11T10:00:00.000Z',
  payoutsPaid: 3,
  payoutsPaidUsd: '3.00',
};

const PAYMENTS = {
  payments: [
    {
      id: '22222222-2222-4222-8222-222222222222',
      direction: 'in',
      amountSats: 21_000,
      paidAt: '2026-11-11T13:31:01.000Z',
      storedFiat: null,
      counterparty: null,
    },
    {
      id: '33333333-3333-4333-8333-333333333333',
      direction: 'in',
      amountSats: 10_000,
      paidAt: '2026-11-10T09:15:00.000Z',
      storedFiat: null,
      counterparty: {
        accountId: '44444444-4444-4444-8444-444444444444',
        username: 'alice',
        name: 'Alice',
      },
    },
    {
      id: '55555555-5555-4555-8555-555555555555',
      direction: 'out',
      amountSats: 5_000,
      paidAt: '2026-11-09T18:00:00.000Z',
      storedFiat: { currency: 'USD', amount: '3.00' },
      counterparty: null,
    },
  ],
  next: 'fond-payments-next',
};

const PAYMENTS_MORE = {
  payments: [
    {
      id: '66666666-6666-4666-8666-666666666666',
      direction: 'in',
      amountSats: 1_000,
      paidAt: '2026-11-08T08:00:00.000Z',
      storedFiat: null,
      counterparty: null,
    },
  ],
  next: null,
};

/**
 * Signs in a member whose wallet counts as open in a Playwright build.
 *
 * @param page - The page to sign in.
 * @param username - The member's handle.
 */
async function signIn(page: Page, username: string): Promise<void> {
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
        username,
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

test('Function: SendFromWalletButton — signed out, the Fond page shows no Send from your wallet', async ({
  page,
}) => {
  await fulfillSpot(page);
  await page.goto(`/fonds/${FOND_USERNAME}?visual=balance-ready`);
  await expect(page.getByText('tondo-fond@21.gifts')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Send from your wallet' })).toHaveCount(0);
});

test('Function: SendFromWalletButton — signed in without a ready wallet, the Fond page stays as it is', async ({
  page,
}) => {
  await fulfillSpot(page);
  await signIn(page, 'ada');
  // No wallet key in a Playwright build: the wallet is not available, so no Send.
  await page.goto(`/fonds/${FOND_USERNAME}`);
  await expect(page.getByText('tondo-fond@21.gifts')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Send from your wallet' })).toHaveCount(0);
});

test('Function: SendFromWalletButton — the Fond account itself gets no Send from your wallet', async ({
  page,
}) => {
  await fulfillSpot(page);
  await signIn(page, FOND_USERNAME);
  await page.goto(`/fonds/${FOND_USERNAME}?visual=balance-ready`);
  await expect(page.getByText('tondo-fond@21.gifts')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Send from your wallet' })).toHaveCount(0);
});

test('Function: useSendLink — signed in with a ready wallet, Send from your wallet opens the Send flow for the Fond', async ({
  page,
}) => {
  await fulfillSpot(page);
  await signIn(page, 'ada');
  await stubCamera(page, { kind: 'blank' });
  await page.route(`**/pay/${FOND_USERNAME}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ charge: null }),
    });
  });
  // `balance-ready` pins the wallet as ready on the Fond page (Playwright builds only).
  await page.goto(`/fonds/${FOND_USERNAME}?visual=balance-ready`);
  const send = page.getByRole('link', { name: 'Send from your wallet' });
  await expect(send).toBeVisible();
  await expect(send).toHaveAttribute('href', `/wallet?send=${FOND_USERNAME}`);
  await send.click();
  await expect(page).toHaveURL(/\/wallet$/);
  const region = page.getByRole('region', { name: 'Send Bitcoin' });
  await expect(region).toBeVisible();
  // The Playwright build has no wallet key, so the read of the Fond address ends in the
  // send flow's own alert instead of the amount step.
  await expect(region.getByRole('alert')).toHaveText(
    'Your 21.gifts wallet is not available here, so this cannot be paid.',
  );
});

test('e2e:check dynamic path token for /fonds/[username]', async ({ page, request }) => {
  await page.goto('/fonds/[username]');
  // The mock api has no Fond named `[username]`, so the proxy answers 404.
  expect((await request.get('/fonds/[username]/summary')).status()).toBe(404);
  expect((await request.get('/fonds/[username]/payments')).status()).toBe(404);
  expect((await request.get('/fonds/[username]/payments/events')).status()).toBe(404);
});

test('Function: FondPage — public page shows the Fond totals', async ({ page }) => {
  await fulfillSpot(page);
  const response = await page.goto(`/fonds/${FOND_USERNAME}`);
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'tondo-fond' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Fond' })).toBeVisible();
  await expect(page.getByText('Received').first()).toBeVisible();
  await expect(page.getByText("₿210'000")).toBeVisible();
  await expect(page.getByText('$210.00')).toBeVisible();
  await expect(page.getByText('Paid out')).toBeVisible();
  // The payment list below has a payment of the same amount: only the total counts here.
  await expect(page.getByRole('definition').filter({ hasText: "₿21'000" })).toBeVisible();
  await expect(page.getByText('Fees ₿210')).toBeVisible();
  await expect(page.getByText('$0.21')).toBeVisible();
  await expect(page.getByText('Balance')).toBeVisible();
  await expect(page.getByText("₿189'000")).toBeVisible();
  await expect(page.getByText(/as of /)).toBeVisible();
  await expect(page.getByText('3 grant payouts paid (3.00 USD)')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Payments' })).toBeVisible();
  await expect(page.getByText('Received').first()).toBeVisible();
  await expect(page.getByText('Private').first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Alice' })).toHaveAttribute(
    'href',
    '/members/44444444-4444-4444-8444-444444444444',
  );
  await expect(page.getByText('Alice')).toBeVisible();
  await expect(page.getByText('Sent')).toBeVisible();
  await expect(page.getByText("−₿5'000 · $3.00")).toBeVisible();
  // Without a stored fiat figure a payment shows the same spot as the totals.
  await expect(page.getByText(/^\+₿21'000/)).toHaveText("+₿21'000 · $21.00");
  await expect(page.getByText(/^Fee /)).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Back to the forum' })).toBeVisible();
});

test('Function: FondPaymentList — empty payments show the empty line', async ({ page }) => {
  await fulfillSpot(page);
  await page.route(`**/fonds/${FOND_USERNAME}/payments`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ payments: [], next: null }),
    });
  });
  await page.goto(`/fonds/${FOND_USERNAME}`);
  await expect(page.getByText('No payments yet.')).toBeVisible();
});

test('Function: FondPaymentList — Show more appends the next page', async ({ page }) => {
  await fulfillSpot(page);
  await page.goto(`/fonds/${FOND_USERNAME}`);
  await expect(page.getByRole('button', { name: 'Show more' })).toBeVisible();
  await page.getByRole('button', { name: 'Show more' }).click();
  await expect(page.getByRole('region', { name: 'Payments' }).getByRole('listitem')).toHaveCount(4);
  await expect(page.getByText('Show more')).toHaveCount(0);
});

test('Function: FondSummaryLoader — balance null says not reported yet', async ({ page }) => {
  await fulfillSpot(page);
  await page.route(`**/fonds/${FOND_USERNAME}/summary`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ...SUMMARY, balanceSats: null, balanceSyncedAt: null }),
    });
  });
  await page.goto(`/fonds/${FOND_USERNAME}`);
  await expect(page.getByText('not reported yet')).toBeVisible();
  await expect(page.getByText('\u2014')).toBeVisible();
});

test('Function: FondSummaryLoader — 503 shows Try again', async ({ page }) => {
  await page.route(`**/fonds/${FOND_USERNAME}/summary`, async (route) => {
    await route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Fond unavailable' }),
    });
  });
  await page.goto(`/fonds/${FOND_USERNAME}`);
  await expect(page.getByText('Could not load the Fond. Please try again.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
});

test('Function: FondDeposit — Lightning on load, On-chain shows the BIP21 QR and copies the bare address', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await fulfillSpot(page);
  await page.goto(`/fonds/${FOND_USERNAME}`);
  const group = page.getByRole('group', { name: 'Deposit method' });
  await expect(group.getByRole('button', { name: 'Instant payment' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByText('tondo-fond@21.gifts')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Open CryptoPay QR code' })).toBeVisible();
  await expect(page.getByText(ONCHAIN_ADDRESS)).toHaveCount(0);
  await group.getByRole('button', { name: 'On-chain deposit' }).click();
  await expect(group.getByRole('button', { name: 'On-chain deposit' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByText(ONCHAIN_ADDRESS)).toBeVisible();
  await expect(page.getByRole('img', { name: 'Bitcoin address QR code' })).toBeVisible();
  await expect(
    page.getByText(
      'On-chain deposits need confirmations on the Bitcoin network, usually 3, before they show in the balance.',
    ),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Copy' }).click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(ONCHAIN_ADDRESS);
  await page.reload();
  await expect(
    page
      .getByRole('group', { name: 'Deposit method' })
      .getByRole('button', { name: 'Instant payment' }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('Function: FondDeposit — without an on-chain address there is no selector', async ({
  page,
}) => {
  await fulfillSpot(page);
  await page.route(`**/fonds/${FOND_USERNAME}/summary`, async (route) => {
    const { onchainAddress: _omitted, ...withoutAddress } = SUMMARY;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(withoutAddress),
    });
  });
  await page.goto(`/fonds/${FOND_USERNAME}`);
  await expect(page.getByRole('heading', { name: 'Top up this Fond' })).toBeVisible();
  await expect(page.getByText('tondo-fond@21.gifts')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Deposit method' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'On-chain deposit' })).toHaveCount(0);
});

test('Function: isMainnetBitcoinAddress — a malformed summary address is never shown', async ({
  page,
}) => {
  await fulfillSpot(page);
  await page.route(`**/fonds/${FOND_USERNAME}/summary`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ...SUMMARY, onchainAddress: 'javascript:alert(1)' }),
    });
  });
  await page.goto(`/fonds/${FOND_USERNAME}`);
  await expect(page.getByText('tondo-fond@21.gifts')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Deposit method' })).toHaveCount(0);
  await expect(page.getByText('javascript:alert(1)')).toHaveCount(0);
});

test('Function: GET — /fonds/tondo-fond/summary proxies the public Fond summary', async ({
  request,
}) => {
  const response = await request.get(`/fonds/${FOND_USERNAME}/summary`);
  expect(response.status()).toBe(200);
  expect(response.headers()['cache-control']).toBe('no-store');
  expect(await response.json()).toEqual(SUMMARY);
});

test('Function: GET — /fonds/tondo-fond/payments proxies the public Fond payments', async ({
  request,
}) => {
  const response = await request.get(`/fonds/${FOND_USERNAME}/payments`);
  expect(response.status()).toBe(200);
  expect(response.headers()['cache-control']).toBe('no-store');
  expect(await response.json()).toEqual(PAYMENTS);
  const next = await request.get(`/fonds/${FOND_USERNAME}/payments?before=fond-payments-next`);
  expect(next.status()).toBe(200);
  expect(await next.json()).toEqual(PAYMENTS_MORE);
});

test('Function: fetchFondSummary — another handle answers 404', async ({ page, request }) => {
  expect((await request.get('/fonds/other-fond/summary')).status()).toBe(404);
  await page.goto('/fonds/other-fond');
  await expect(page.getByText('This Fond could not be found.')).toBeVisible();
});

test('Function: fetchFondPayments — the first page loads and another handle answers 404', async ({
  page,
  request,
}) => {
  expect((await request.get('/fonds/other-fond/payments')).status()).toBe(404);
  await fulfillSpot(page);
  await page.goto(`/fonds/${FOND_USERNAME}`);
  await expect(page.getByText('Private').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show more' })).toBeVisible();
});

test('Function: FondPaymentsError — a refused next page with 400 reloads the list from the first page', async ({
  page,
}) => {
  let firstPageRequests = 0;
  await fulfillSpot(page);
  await page.route(`**/fonds/${FOND_USERNAME}/payments*`, async (route) => {
    const before = new URL(route.request().url()).searchParams.get('before');
    if (before !== null) {
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Invalid payment cursor' }),
      });
      return;
    }
    firstPageRequests += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(PAYMENTS),
    });
  });
  await page.goto(`/fonds/${FOND_USERNAME}`);
  const payments = page.getByRole('region', { name: 'Payments' });
  await expect(payments.getByRole('listitem')).toHaveCount(3);
  await expect(payments.getByText('Checking for new payments…')).toHaveCount(0);
  const read = firstPageRequests;
  await page.getByRole('button', { name: 'Show more' }).click();
  await expect.poll(() => firstPageRequests).toBe(read + 1);
  await expect(payments.getByRole('listitem')).toHaveCount(3);
  await expect(payments.getByRole('alert')).toHaveCount(0);
});

test('Function: formatStoredFiat — a stored USD figure shows exactly as stored', async ({
  page,
}) => {
  await fulfillSpot(page);
  await page.route(`**/fonds/${FOND_USERNAME}/payments`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        payments: [
          {
            ...PAYMENTS.payments[2],
            storedFiat: { currency: 'USD', amount: '2.5' },
          },
        ],
        next: null,
      }),
    });
  });
  await page.goto(`/fonds/${FOND_USERNAME}`);
  await expect(page.getByText("−₿5'000 · $2.5")).toBeVisible();
  await expect(page.getByText("−₿5'000 · $2.50")).toHaveCount(0);
});

test('Function: FondPaymentList — another handle is not listed', async ({ page }) => {
  await page.goto('/fonds/other-fond');
  await expect(page.getByText('This Fond could not be found.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Payments' })).toHaveCount(0);
});

test('Function: proxyFondSummaryGet — GET /fonds/tondo-fond/summary is reachable', async ({
  request,
}) => {
  expect((await request.get(`/fonds/${FOND_USERNAME}/summary`)).status()).toBe(200);
});

test('Function: proxyFondPaymentsGet — GET /fonds/tondo-fond/payments is reachable', async ({
  request,
}) => {
  expect((await request.get(`/fonds/${FOND_USERNAME}/payments`)).status()).toBe(200);
});

test('Function: proxyFondPaymentEventsGet — the events of the api reach the page while the stream stays open', async ({
  page,
}) => {
  await page.goto('/fonds/other-fond');
  const compared = await page.evaluate(
    (url) =>
      new Promise((resolve) => {
        const events = new EventSource(url);
        events.addEventListener('compared', (event) => {
          resolve([event.data, events.readyState === EventSource.OPEN]);
          events.close();
        });
      }),
    `/fonds/${FOND_USERNAME}/payments/events`,
  );
  expect(compared).toEqual(['{"ok":true}', true]);
});

test('Function: refuseOtherFond — another handle gets neither payments nor their events', async ({
  request,
}) => {
  for (const path of ['payments', 'payments/events']) {
    const response = await request.get(`/fonds/other-fond/${path}`);
    expect(response.status()).toBe(404);
    expect(await response.json()).toEqual({ error: 'Not found' });
  }
});

test('Function: useFondPaymentEvents — a reported payment and its totals appear without a reload', async ({
  page,
}) => {
  await fulfillSpot(page);
  let isPaid = false;
  await page.route(`**/fonds/${FOND_USERNAME}/payments`, async (route) => {
    const paid = { ...PAYMENTS.payments[0], id: 'new-payment', amountSats: 42_000 };
    const payments = isPaid ? [paid, ...PAYMENTS.payments] : PAYMENTS.payments;
    await route.fulfill({ json: { ...PAYMENTS, payments } });
  });
  await page.route(`**/fonds/${FOND_USERNAME}/summary`, async (route) => {
    await route.fulfill({ json: { ...SUMMARY, receivedSats: isPaid ? 252_000 : 210_000 } });
  });
  let report = (): void => undefined;
  const reported = new Promise<void>((resolve) => (report = resolve));
  await page.route(`**/fonds/${FOND_USERNAME}/payments/events`, async (route) => {
    await reported;
    await route.fulfill({
      contentType: 'text/event-stream',
      body: 'event: payments\ndata: {}\n\n',
    });
  });
  await page.goto(`/fonds/${FOND_USERNAME}`);
  const payments = page.getByRole('region', { name: 'Payments' });
  await expect(payments.getByRole('listitem')).toHaveCount(3);
  await expect(payments.getByText('Checking for new payments…')).toBeVisible();
  isPaid = true;
  report();
  await expect(payments.getByRole('listitem')).toHaveCount(4);
  await expect(payments.getByRole('listitem').first()).toContainText("₿42'000");
  await expect(page.getByText("₿252'000")).toBeVisible();
});

test('Function: useFondSpotRate — the price of the totals and the rows follows the events of the payments', async ({
  page,
}) => {
  let usd = '100000.00';
  await page.route('**/fx/spot', async (route) => {
    await route.fulfill({
      json: { asOf: SUMMARY.balanceSyncedAt, source: 'e2e', rates: { USD: usd } },
    });
  });
  let report = (): void => undefined;
  const reported = new Promise<void>((resolve) => (report = resolve));
  await page.route(`**/fonds/${FOND_USERNAME}/payments/events`, async (route) => {
    await reported;
    await route.fulfill({
      contentType: 'text/event-stream',
      body: 'event: payments\ndata: {}\n\n',
    });
  });
  await page.goto(`/fonds/${FOND_USERNAME}`);
  const row = page.getByText(/^\+₿21'000/);
  await expect(row).toHaveText("+₿21'000 · $21.00");
  usd = '200000.00';
  report();
  await expect(row).toHaveText("+₿21'000 · $42.00");
  await expect(page.getByText('$420.00')).toBeVisible();
});

test('Function: useFondSpotRate — a new price alone reaches the open page without a read', async ({
  page,
}) => {
  await fulfillSpot(page);
  let report = (): void => undefined;
  const reported = new Promise<void>((resolve) => (report = resolve));
  await page.route(`**/fonds/${FOND_USERNAME}/payments/events`, async (route) => {
    await reported;
    const price = { asOf: new Date().toISOString(), source: 'e2e', rates: { USD: '200000.00' } };
    await route.fulfill({
      contentType: 'text/event-stream',
      body: `event: price\ndata: ${JSON.stringify(price)}\n\n`,
    });
  });
  await page.goto(`/fonds/${FOND_USERNAME}`);
  const row = page.getByText(/^\+₿21'000/);
  await expect(row).toHaveText("+₿21'000 · $21.00");
  const reads: string[] = [];
  page.on('request', (request) => reads.push(new URL(request.url()).pathname));
  report();
  await expect(row).toHaveText("+₿21'000 · $42.00");
  await expect(page.getByText('$420.00')).toBeVisible();
  expect(reads).not.toContain('/fx/spot');
});

test('Function: useFondSpotRate — Show more and a return to the page read the price again', async ({
  page,
}) => {
  let usd = '100000.00';
  await page.route('**/fx/spot', async (route) => {
    await route.fulfill({
      json: { asOf: SUMMARY.balanceSyncedAt, source: 'e2e', rates: { USD: usd } },
    });
  });
  await page.goto(`/fonds/${FOND_USERNAME}`);
  const payments = page.getByRole('region', { name: 'Payments' });
  await expect(page.getByText('$210.00')).toBeVisible();
  await expect(payments.getByText('Checking for new payments…')).toHaveCount(0);
  usd = '200000.00';
  await payments.getByRole('button', { name: 'Show more' }).click();
  await expect(page.getByText('$420.00')).toBeVisible();
  usd = '300000.00';
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByText('$630.00')).toBeVisible();
});

test('Function: useFondPaymentEvents — a failed comparison says so and Check again repeats it', async ({
  page,
}) => {
  await fulfillSpot(page);
  let isReachable = false;
  await page.route(`**/fonds/${FOND_USERNAME}/payments/events`, async (route) => {
    if (isReachable) await route.continue();
    else await route.fulfill({ status: 503, json: { error: 'Fond payments are unavailable' } });
  });
  await page.goto(`/fonds/${FOND_USERNAME}`);
  const payments = page.getByRole('region', { name: 'Payments' });
  const failed = payments.getByText(
    'Could not check for new payments. The list may be out of date.',
  );
  await expect(failed).toBeVisible();
  await expect(payments.getByRole('listitem')).toHaveCount(3);
  isReachable = true;
  await payments.getByRole('button', { name: 'Check again' }).click();
  await expect(failed).toHaveCount(0);
  await expect(payments.getByText('Checking for new payments…')).toHaveCount(0);
});

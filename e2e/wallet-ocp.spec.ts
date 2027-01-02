import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import {
  bolt11,
  encodeBech32,
  sparkAddress,
  toWords,
  BECH32,
  BECH32M,
} from '../src/__tests__/ocp-fixture';
import {
  enterCode,
  openPayerWallet,
  shopError,
  signInPayer,
  stubShop,
  toShopConfirm,
  SHOP_METADATA,
  SHOP_SATS,
  SHOP_SPARK_ADDRESS,
  type ShopAnswer,
  type ShopStub,
} from './ocp-wallet';

const PAID = 'Paid. The shop has received your payment.';
const REPORTING = 'Your payment was sent. The shop is checking it. You can close this.';
const SENDING = 'Checking whether your payment went out. Do not pay again.';
const REFUSED =
  'Your payment was sent, but the shop did not accept it. Do not pay again. Show the shop this transfer number.';
const EXPIRED = 'The time for this payment has run out. Nothing was paid. Scan the code again.';
const ENDED = 'This payment is no longer open at the shop. Nothing was paid from your wallet.';
const BUSY =
  'The shop cannot take this payment right now. Nothing was paid. Please try again shortly.';
const INVALID = "The shop's payment details are not correct. Nothing was paid.";
const NO_WALLET = 'Your 21.gifts wallet is not available here, so this cannot be paid.';

test.beforeEach(async ({ context }) => {
  await signInPayer(context);
});

/** The input alert of the Send view. */
function alertOf(page: Page, text: string): Locator {
  return page.getByRole('alert').filter({ hasText: text });
}

async function pressSend(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Send', exact: true }).click();
}

/** Presses "Check again" under the payment the Send view shows. */
async function checkAgain(page: Page): Promise<void> {
  await page
    .getByRole('region', { name: 'Send Bitcoin' })
    .getByRole('button', { name: 'Check again' })
    .click();
}

/** The shop's details with some fields replaced. */
function changeDetails(shop: ShopStub, patch: Record<string, unknown>): void {
  const before = shop.details;
  shop.details = (method): ShopAnswer => ({ body: { ...before(method).body, ...patch } });
}

test('Function: sendOcpPayment — Spark: the exact amount to the plain address, reported once, paid', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  await openPayerWallet(page);
  await toShopConfirm(page, shop);
  // Amount, shop, and way to pay stand there before anything is sent.
  await expect(page.getByText("₿7'000")).toBeVisible();
  await expect(page.getByText('Example Store')).toBeVisible();
  await expect(page.getByText('To shop.example')).toBeVisible();
  expect(shop.sends).toEqual([]);
  await pressSend(page);
  await expect(page.getByText(PAID)).toBeVisible();
  expect(shop.sends).toMatchObject([{ input: SHOP_SPARK_ADDRESS, amountSats: SHOP_SATS }]);
  expect(shop.proofs).toHaveLength(1);
  expect(shop.proofs[0]?.searchParams.get('tx')).toBe(shop.sends[0]?.transferId);
});

test('Function: sendOcpPayment — Lightning: pays the invoice of the details and reports nothing', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  await openPayerWallet(page);
  await toShopConfirm(page, shop, 'Lightning');
  await expect(page.getByText('Fee ₿3')).toBeVisible();
  await pressSend(page);
  await expect(page.getByText(PAID)).toBeVisible();
  expect(shop.callbacks.map((url) => url.searchParams.get('method'))).toEqual(['Lightning']);
  expect(shop.sends).toHaveLength(1);
  expect(shop.sends[0]?.input).toMatch(/^lnbc70000n1/);
  expect(shop.proofs).toEqual([]);
});

test('Function: readOcpOffer — Spark is chosen first, Lightning is offered, and no details are asked yet', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  await openPayerWallet(page);
  await enterCode(page, shop.code);
  await expect(page.getByRole('button', { name: 'Spark (BTC)' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('button', { name: 'Lightning (BTC)' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  expect(shop.callbacks).toEqual([]);
});

test('Function: fetchOcpPayRequest — the pay link is asked for version 2', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  await openPayerWallet(page);
  await enterCode(page, shop.code);
  await expect(page.getByText('Example Store')).toBeVisible();
  expect(shop.scans.map((url) => url.search)).toEqual(['?version=2&timeout=0']);
});

test('Function: fetchOcpPayRequest — a shop without version 2 is read as a plain Lightning code', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  shop.scan = () => ({ body: { tag: 'payRequest', callback: 'https://shop.example/api/cb/42' } });
  // Without the stand-in send, the plain read asks the wallet itself, which this build does not have.
  await openPayerWallet(page, '/wallet');
  await enterCode(page, shop.code);
  await expect(alertOf(page, NO_WALLET)).toBeVisible();
  expect(shop.scans).toHaveLength(1);
  expect(shop.callbacks).toEqual([]);
});

test('Function: shopPayLink — a Lightning address and a bare code of another host are not asked for version 2', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  await page.route(/\/lnurl\/pay-request$/, async (route) => {
    await route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Address not found' }),
    });
  });
  for (const text of ['bob@shop.example', shop.code.split('lightning=')[1] ?? '']) {
    await openPayerWallet(page);
    await enterCode(page, text);
    await expect(
      page.getByRole('region', { name: 'Send Bitcoin' }).getByRole('alert'),
    ).toBeVisible();
  }
  expect(shop.scans).toEqual([]);
});

test('Function: ocpPriceSats — the price shows before a way to pay is chosen', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  await openPayerWallet(page);
  await enterCode(page, shop.code);
  await expect(page.getByText("₿7'000")).toBeVisible();
});

test('Function: fetchShopChargeFiat — a shop of this host shows the figure its till stored', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context, true);
  await page.route(/\/pay\/ada$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        name: 'Ada',
        username: 'ada',
        minSats: SHOP_SATS,
        maxSats: SHOP_SATS,
        charge: {
          amountSats: SHOP_SATS,
          expiresAt: new Date(Date.now() + 120_000).toISOString(),
          amountCurrency: 'CHF',
          amount: '5.55',
          amountUsd: null,
          amountChf: '5.55',
          amountEur: null,
          amountPhp: null,
        },
      }),
    });
  });
  await openPayerWallet(page);
  await enterCode(page, shop.code);
  await expect(page.getByText('5.55')).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('With Spark (BTC)')).toBeVisible();
  await expect(page.getByText('5.55')).toBeVisible();
  await pressSend(page);
  await expect(page.getByText(PAID)).toBeVisible();
  expect(shop.scans[0]?.origin).toBe(new URL(page.url()).origin);
});

test('Function: fetchOcpDetails — details for another amount are refused before anything is sent', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  changeDetails(shop, { uri: `spark:${SHOP_SPARK_ADDRESS}?amount=0.00008` });
  await openPayerWallet(page);
  await enterCode(page, shop.code);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(alertOf(page, INVALID)).toBeVisible();
  expect(shop.sends).toEqual([]);
});

/** Opens a shop whose details have `patch` and expects them to be refused. */
async function refusesDetails(
  page: Page,
  context: BrowserContext,
  method: 'Spark' | 'Lightning',
  patch: Record<string, unknown>,
): Promise<void> {
  const shop = await stubShop(context);
  changeDetails(shop, patch);
  await openPayerWallet(page);
  await enterCode(page, shop.code);
  await page.getByRole('button', { name: `${method} (BTC)` }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(alertOf(page, INVALID)).toBeVisible();
  expect(shop.sends).toEqual([]);
}

/** Bytes of the stand-in shop's address: only its identity key. */
const SHOP_KEY = [0x0a, 33, 2, ...Array.from({ length: 32 }, () => 7)];

test('Function: isPlainSparkAddress — an address that carries a Spark invoice is refused', async ({
  page,
  context,
}) => {
  const address = sparkAddress({ bytes: [...SHOP_KEY, 0x12, 2, 0x08, 1] });
  await refusesDetails(page, context, 'Spark', { uri: `spark:${address}?amount=0.00007` });
});

test('Function: readBech32 — an address with the checksum of another encoding is refused', async ({
  page,
  context,
}) => {
  const address = sparkAddress({ constant: BECH32 });
  await refusesDetails(page, context, 'Spark', { uri: `spark:${address}?amount=0.00007` });
});

test('Function: bech32Bytes — an address that is no whole number of bytes is refused', async ({
  page,
  context,
}) => {
  const address = encodeBech32('spark', [...toWords(SHOP_KEY), 1, 1], BECH32M);
  await refusesDetails(page, context, 'Spark', { uri: `spark:${address}?amount=0.00007` });
});

test('Function: readBolt11 — an expired invoice is refused', async ({ page, context }) => {
  await refusesDetails(page, context, 'Lightning', {
    pr: bolt11({
      sats: SHOP_SATS,
      issuedAt: Date.now() - 120_000,
      expirySeconds: 60,
      metadata: SHOP_METADATA,
    }),
  });
});

test('Function: sha256Hex — an invoice for another description is refused', async ({
  page,
  context,
}) => {
  await refusesDetails(page, context, 'Lightning', {
    pr: bolt11({
      sats: SHOP_SATS,
      issuedAt: Date.now(),
      expirySeconds: 60,
      metadata: '[["text/plain","Other Store"]]',
    }),
  });
});

test('Function: getOcpDetails — a quote that ran out is asked for anew once', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  const details = shop.details;
  shop.details = (method) =>
    shop.callbacks.length === 1 ? shopError(404, 'QUOTE_EXPIRED') : details(method);
  await openPayerWallet(page);
  await toShopConfirm(page, shop);
  expect(shop.scans).toHaveLength(2);
  expect(shop.callbacks).toHaveLength(2);
});

test('Function: getOcpDetails — each error code of the shop ends in its own alert', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  const { scan, details } = shop;
  const cases: [ShopAnswer, 'scan' | 'details', string][] = [
    [
      shopError(404, 'NO_PENDING_PAYMENT'),
      'scan',
      'This shop has no open payment right now. Ask the shop to enter the amount, then scan the code again.',
    ],
    [shopError(500, 'INTERNAL_ERROR'), 'scan', BUSY],
    [shopError(503, 'TEMPORARILY_UNAVAILABLE', 1), 'scan', BUSY],
    [shopError(503, 'RATE_LIMITED', 1), 'details', BUSY],
    [shopError(404, 'QUOTE_EXPIRED'), 'details', EXPIRED],
    [shopError(404, 'PAYMENT_NOT_PENDING'), 'details', ENDED],
    [shopError(400, 'INVALID_REQUEST'), 'details', INVALID],
  ];
  for (const [answer, where, text] of cases) {
    shop.scan = where === 'scan' ? () => answer : scan;
    shop.details = where === 'details' ? () => answer : details;
    await openPayerWallet(page);
    await enterCode(page, shop.code);
    if (where === 'details') {
      await page.getByRole('button', { name: 'Continue' }).click();
    }
    await expect(alertOf(page, text)).toBeVisible();
  }
  // Spark alone is refused: Lightning stays to choose.
  shop.scan = scan;
  shop.details = (method) =>
    method === 'Spark' ? shopError(400, 'METHOD_UNAVAILABLE') : details(method);
  await openPayerWallet(page);
  await enterCode(page, shop.code);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(
    alertOf(page, 'This way to pay is not available right now. Choose the other one.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Spark (BTC)' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('With Lightning (BTC)')).toBeVisible();
  expect(shop.sends).toEqual([]);
});

test('Function: useWalletSend — payment data that runs out on the confirm step closes it', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  const details = shop.details;
  shop.details = (method) => ({
    body: {
      ...details(method).body,
      expiryDate: new Date(Date.now() + 2_000).toISOString(),
    },
  });
  await openPayerWallet(page);
  await toShopConfirm(page, shop);
  await expect(alertOf(page, EXPIRED)).toBeVisible();
  expect(shop.sends).toEqual([]);
});

test('Function: waitOcpStatus — a payment settled by someone else closes the confirm step', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  await openPayerWallet(page);
  await toShopConfirm(page, shop);
  shop.finish('Completed');
  await expect(alertOf(page, ENDED)).toBeVisible();
  expect(shop.sends).toEqual([]);
});

test('Function: waitOcpStatus — a broken status read is opened again and still closes the confirm step', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  await openPayerWallet(page);
  await toShopConfirm(page, shop);
  shop.breakStatus();
  // The payment ends while no read is open.
  shop.finish('Cancelled');
  await expect(alertOf(page, ENDED)).toBeVisible();
  expect(shop.sends).toEqual([]);
});

test('Function: checkOcpStatusHold — a shop that does not hold the status read is paid over Lightning only', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  shop.statusNow = { body: { version: 2, status: 'Pending' } };
  await openPayerWallet(page);
  await enterCode(page, shop.code);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(
    alertOf(page, 'This way to pay is not available right now. Choose the other one.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Spark (BTC)' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('With Lightning (BTC)')).toBeVisible();
  expect(shop.sends).toEqual([]);
});

test('Function: getOcpDetails — a shop that names no status URL is paid over Lightning only', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  changeDetails(shop, { statusUrl: null });
  await openPayerWallet(page);
  await enterCode(page, shop.code);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(
    alertOf(page, 'This way to pay is not available right now. Choose the other one.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Spark (BTC)' })).toHaveCount(0);
});

test('Function: settleOcpPayment — after a break the same transfer is reported again without the payer', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  shop.proof = () => shopError(503, 'PROOF_PENDING', 1);
  await openPayerWallet(page);
  await toShopConfirm(page, shop);
  await pressSend(page);
  await expect(page.getByText(REPORTING)).toBeVisible();
  // The wallet opens this read only after the answer to its proof; before, nothing could break.
  await expect.poll(() => shop.statusReads.some((proofs) => proofs > 0)).toBe(true);
  shop.proof = () => ({ body: { version: 2, status: 'OK' } });
  shop.breakStatus();
  await expect(page.getByText(PAID)).toBeVisible();
  expect(new Set(shop.proofs.map((url) => url.searchParams.get('tx')))).toEqual(
    new Set([shop.sends[0]?.transferId]),
  );
  expect(shop.sends).toHaveLength(1);
});

test('Function: settleOcpPayment — a 404 that is no answer of the shop does not end the report', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  shop.proof = () =>
    shop.proofs.length === 1
      ? { status: 404, body: { error: 'Not found' } }
      : { body: { version: 2, status: 'OK' } };
  await openPayerWallet(page);
  await toShopConfirm(page, shop);
  await pressSend(page);
  await expect(page.getByText(PAID)).toBeVisible();
  expect(shop.proofs.map((url) => url.searchParams.get('tx'))).toEqual([
    shop.sends[0]?.transferId,
    shop.sends[0]?.transferId,
  ]);
  expect(shop.scans).toHaveLength(1);
  expect(shop.sends).toHaveLength(1);
});

test('Function: settleOcpPayment — an unclear send is reported under its stored number, never sent again', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  shop.sendIsClear = false;
  shop.proof = () =>
    shop.proofs.length === 1 ? shopError(503, 'PROOF_PENDING', 1) : { body: { version: 2 } };
  await openPayerWallet(page);
  await toShopConfirm(page, shop);
  await pressSend(page);
  await expect(page.getByText(SENDING)).toBeVisible();
  await checkAgain(page);
  await expect(page.getByText(PAID)).toBeVisible();
  expect(shop.sends).toHaveLength(1);
  expect(shop.proofs.map((url) => url.searchParams.get('tx'))).toEqual([
    shop.sends[0]?.transferId,
    shop.sends[0]?.transferId,
  ]);
});

test('Function: settleOcpPayment — an unclear Lightning send stays unclear and is never sent again', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  shop.sendIsClear = false;
  await openPayerWallet(page);
  await toShopConfirm(page, shop, 'Lightning');
  await pressSend(page);
  await expect(page.getByText(SENDING)).toBeVisible();
  // The same code again, also over Spark, shows this payment instead of a new one.
  await openPayerWallet(page);
  await enterCode(page, shop.code);
  await expect(page.getByRole('region', { name: 'Send Bitcoin' }).getByText(SENDING)).toBeVisible();
  expect(shop.sends).toHaveLength(1);
});

test('Function: resumeOcpPayments — after the app was closed the same transfer is reported again', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  shop.proof = () => shopError(503, 'PROOF_PENDING', 1);
  await openPayerWallet(page);
  await toShopConfirm(page, shop);
  await pressSend(page);
  await expect(page.getByText(REPORTING)).toBeVisible();
  await page.close();
  const before = shop.proofs.length;
  shop.proof = () => ({ body: { version: 2, status: 'OK' } });
  const next = await context.newPage();
  await openPayerWallet(next);
  await expect.poll(() => shop.proofs.length).toBeGreaterThan(before);
  await expect(next.getByRole('region', { name: 'Payments at shops' })).toHaveCount(0);
  expect(shop.sends).toHaveLength(1);
  expect(new Set(shop.proofs.map((url) => url.searchParams.get('tx')))).toEqual(
    new Set([shop.sends[0]?.transferId]),
  );
});

test('Function: resumeOcpPayments — an app closed during the send still reports that transfer', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  shop.holdSends();
  await openPayerWallet(page);
  await toShopConfirm(page, shop);
  await pressSend(page);
  await expect.poll(() => shop.sends.length).toBe(1);
  await page.close();
  const next = await context.newPage();
  await openPayerWallet(next);
  await expect.poll(() => shop.proofs.length).toBe(1);
  expect(shop.proofs[0]?.searchParams.get('tx')).toBe(shop.sends[0]?.transferId);
  expect(shop.sends).toHaveLength(1);
  shop.releaseSends();
});

test('Function: resumeOcpPayments — the same transfer is reported again when the app is back online', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  shop.proof = () => shopError(503, 'PROOF_PENDING', 1);
  await openPayerWallet(page);
  await toShopConfirm(page, shop);
  await pressSend(page);
  await expect.poll(() => shop.proofs.length).toBe(1);
  await expect(page.getByText(REPORTING)).toBeVisible();
  await context.setOffline(true);
  shop.proof = () => ({ body: { version: 2, status: 'OK' } });
  await context.setOffline(false);
  await expect(page.getByText(PAID)).toBeVisible();
  expect(shop.proofs.map((url) => url.searchParams.get('tx'))).toEqual([
    shop.sends[0]?.transferId,
    shop.sends[0]?.transferId,
  ]);
  expect(shop.sends).toHaveLength(1);
});

test('Function: startedOcpPayment — a second tab shows the payment the first one is sending', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  shop.holdSends();
  const second = await context.newPage();
  for (const tab of [page, second]) {
    await openPayerWallet(tab);
    await toShopConfirm(tab, shop);
  }
  await pressSend(page);
  await expect.poll(() => shop.sends.length).toBe(1);
  await pressSend(second);
  await expect(second.getByText(SENDING)).toBeVisible();
  shop.releaseSends();
  await expect(page.getByText(PAID)).toBeVisible();
  expect(shop.sends).toHaveLength(1);
});

test('Function: listenForOcpPayments — the end of a payment shows in the other tab too', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  shop.proof = () => shopError(503, 'PROOF_PENDING', 1);
  const second = await context.newPage();
  await openPayerWallet(page);
  await openPayerWallet(second);
  await toShopConfirm(page, shop);
  await pressSend(page);
  const notice = second.getByRole('region', { name: 'Payments at shops' });
  await expect(notice.getByText(REPORTING)).toBeVisible();
  shop.proof = () => shopError(400, 'PROOF_REJECTED');
  await checkAgain(page);
  await expect(notice.getByText(REFUSED)).toBeVisible();
  expect(shop.sends).toHaveLength(1);
});

test('Function: readOcpPayments — the code of a payment that is paid shows that, not a second payment', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  await openPayerWallet(page);
  await toShopConfirm(page, shop);
  await pressSend(page);
  await expect(page.getByText(PAID)).toBeVisible();
  await openPayerWallet(page);
  await enterCode(page, shop.code);
  await expect(page.getByText(PAID)).toBeVisible();
  expect(shop.sends).toHaveLength(1);
});

test('Function: addOcpPayment — without a stored transfer number nothing is sent', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  await page.addInitScript(() => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string): void {
      if (key === '21gifts.ocp-payments') {
        throw new DOMException('full', 'QuotaExceededError');
      }
      setItem.call(this, key, value);
    };
  });
  await openPayerWallet(page);
  await toShopConfirm(page, shop);
  await pressSend(page);
  await expect(page.getByRole('region', { name: 'Send Bitcoin' }).getByRole('alert')).toBeVisible();
  expect(shop.sends).toEqual([]);
});

test('Function: sendOcpProof — a transfer refused twice shows its number and is never paid again', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  shop.proof = () => shopError(400, 'PROOF_REJECTED');
  await openPayerWallet(page);
  await toShopConfirm(page, shop);
  await pressSend(page);
  await expect(alertOf(page, REFUSED)).toBeVisible();
  // Reported once more under new details, as the draft allows.
  expect(shop.proofs).toHaveLength(2);
  expect(shop.scans).toHaveLength(2);
  expect(shop.sends).toHaveLength(1);
  const query = shop.proofs[0]?.searchParams;
  expect([query?.get('quote'), query?.get('method'), query?.get('asset')]).toEqual([
    'details-quote',
    'Spark',
    'BTC',
  ]);
});

test('Function: OcpPaymentStatus — a refused payment names the transfer for the shop', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  shop.proof = () => shopError(400, 'INVALID_REQUEST');
  await openPayerWallet(page);
  await toShopConfirm(page, shop);
  await pressSend(page);
  await expect(alertOf(page, REFUSED)).toBeVisible();
  await expect(page.getByText(`Transfer number: ${shop.sends[0]?.transferId ?? ''}`)).toBeVisible();
  expect(shop.proofs).toHaveLength(1);
});

test('Function: OcpPaymentNotices — a payment still being checked shows on the wallet home', async ({
  page,
  context,
}) => {
  const shop = await stubShop(context);
  shop.proof = () => shopError(503, 'PROOF_PENDING', 1);
  await openPayerWallet(page);
  await toShopConfirm(page, shop);
  await pressSend(page);
  await page.getByRole('button', { name: 'Done' }).click();
  const notice = page.getByRole('region', { name: 'Payments at shops' });
  await expect(notice.getByText(REPORTING)).toBeVisible();
  await expect(notice.getByRole('button', { name: 'Done' })).toHaveCount(0);
  shop.proof = () => ({ body: { version: 2, status: 'OK' } });
  await notice.getByRole('button', { name: 'Check again' }).click();
  await expect(notice).toHaveCount(0);
  expect(shop.sends).toHaveLength(1);
});

/** Opens the wallet with a payment in the store that ended without the shop's yes. */
async function openWithRefused(page: Page): Promise<Locator> {
  await page.addInitScript(() => {
    if (localStorage.getItem('21gifts.ocp-payments') === null) {
      localStorage.setItem(
        '21gifts.ocp-payments',
        JSON.stringify([
          {
            transferId: '0190a8c2-3f4b-4d1e-8a6c-5b2f9e0d4c71',
            wallet: '',
            method: 'Spark',
            payUrl: 'https://shop.example/api/scan/42',
            payment: 'payment-42',
            quoteId: 'details-quote',
            proofUrl: 'https://shop.example/api/tx/42',
            statusUrl: null,
            amountSats: 7000,
            recipient: 'Example Store',
            figure: null,
            startedAt: 0,
            state: 'refused',
            reportedAgain: true,
            dismissed: false,
          },
        ]),
      );
    }
  });
  await openPayerWallet(page);
  return page.getByRole('region', { name: 'Payments at shops' });
}

test('Function: useOcpPaymentStore — a refused payment of an earlier visit is still shown', async ({
  page,
}) => {
  const notice = await openWithRefused(page);
  await expect(notice.getByRole('alert')).toHaveText(REFUSED);
  await expect(notice.getByText("₿7'000")).toBeVisible();
});

test('Function: updateOcpPayment — Done closes a refused payment for good', async ({ page }) => {
  const notice = await openWithRefused(page);
  await notice.getByRole('button', { name: 'Done' }).click();
  await expect(notice).toHaveCount(0);
  await openPayerWallet(page);
  await expect(notice).toHaveCount(0);
});

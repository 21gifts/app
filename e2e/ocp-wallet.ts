import { expect, type BrowserContext, type Page } from '@playwright/test';
import { bolt11, encodeBech32, sparkAddress, toWords, BECH32 } from '../src/__tests__/ocp-fixture';
import { stubCamera } from './camera';
import { fulfillSpot } from './fx-spot';

/** Price of the stand-in shop's payment. */
export const SHOP_SATS = 7_000;
/** The same price in BTC, as the draft writes amounts. */
const SHOP_BTC = '0.00007';
/** Plain Spark address of the stand-in shop. */
export const SHOP_SPARK_ADDRESS = sparkAddress();
/** LUD-06 metadata, whose hash the invoice of the shop carries. */
export const SHOP_METADATA = '[["text/plain","Example Store"]]';

/** An answer of the stand-in shop. */
export interface ShopAnswer {
  /** HTTP status; 200 without it. */
  status?: number;
  body: Record<string, unknown>;
}

/** The stand-in shop: what it answers, and what the wallet asked and sent. */
export interface ShopStub {
  /** Text of the shop's code. */
  code: string;
  /** Answers the pay link. */
  scan: () => ShopAnswer;
  /** Answers the callback for a method. */
  details: (method: string) => ShopAnswer;
  /** Answers a reported transfer. */
  proof: () => ShopAnswer;
  /** Answers every held read of the status, now and from now on. */
  finish: (status: 'Completed' | 'Cancelled' | 'Expired') => void;
  /** Answers a read of the status at once while set, instead of holding it. */
  statusNow: ShopAnswer | null;
  /** Breaks every held read of the status, as a restart of the shop's server does. */
  breakStatus: () => void;
  /** Whether the wallet reports each send as sent; else its result stays unclear. */
  sendIsClear: boolean;
  /** Holds every send until {@link ShopStub.releaseSends}. */
  holdSends: () => void;
  releaseSends: () => void;
  /** Requests so far. */
  scans: URL[];
  callbacks: URL[];
  proofs: URL[];
  /** Per read of the status, in order: how many proofs had come when it was opened. */
  statusReads: number[];
  /** Bodies of the sends, in order. */
  sends: { input: string; amountSats?: number; transferId: string }[];
}

/**
 * An error answer of OpenCryptoPay version 2.
 *
 * @param status - HTTP status.
 * @param code - Error code of the draft.
 * @param retryAfter - Seconds to wait, where the answer names them.
 * @returns The answer.
 */
export function shopError(status: number, code: string, retryAfter?: number): ShopAnswer {
  return {
    status,
    body: {
      version: 2,
      status: 'ERROR',
      reason: code,
      code,
      ...(retryAfter === undefined ? {} : { retryAfter }),
    },
  };
}

/** The LNURL of a pay URL. */
function lnurlOf(url: string): string {
  return encodeBech32('lnurl', toWords([...new TextEncoder().encode(url)]), BECH32);
}

/** A promise with its resolver. */
function held<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/**
 * Stands in for a shop that answers OpenCryptoPay version 2 and for the
 * wallet's send (`POST /e2e/wallet-send`), in every tab of `context`. No real
 * shop, wallet, or money is behind it.
 *
 * @param context - Browser context of the test.
 * @param own - Whether the shop is the member `ada` on this app's own host,
 *   instead of a shop on `shop.example`.
 * @returns The stub, whose answers a test can replace at any time.
 */
export async function stubShop(context: BrowserContext, own = false): Promise<ShopStub> {
  const api = own ? 'https://21.gifts/lnurlp' : 'https://shop.example/api';
  const payUrl = own
    ? 'https://21.gifts/.well-known/lnurlp/ada'
    : 'https://shop.example/api/scan/42';
  const status = held<string>();
  let statusBreak = held<void>();
  let sendGate = Promise.resolve();
  let openGate: () => void = () => undefined;
  const soon = (): string => new Date(Date.now() + 120_000).toISOString();

  const shop: ShopStub = {
    code: `https://${own ? '21.gifts' : 'shop.example'}/pl/?lightning=${lnurlOf(payUrl)}`,
    scan: () => ({
      body: {
        version: 2,
        id: '42',
        tag: 'payRequest',
        callback: `${api}/cb/42`,
        minSendable: SHOP_SATS * 1000,
        maxSendable: SHOP_SATS * 1000,
        metadata: SHOP_METADATA,
        displayName: 'Example Store',
        requestedAmount: { asset: 'BTC', amount: SHOP_BTC },
        quote: { id: 'scan-quote', expiration: soon(), payment: 'payment-42' },
        methods: [
          { method: 'Lightning', available: true, assets: [{ asset: 'BTC' }], proofKinds: [] },
          { method: 'Spark', available: true, assets: [{ asset: 'BTC' }], proofKinds: ['tx'] },
        ],
      },
    }),
    details: (method) => ({
      body: {
        version: 2,
        quote: 'details-quote',
        method,
        asset: 'BTC',
        amount: SHOP_BTC,
        expiryDate: soon(),
        statusUrl: `${api}/status/42`,
        ...(method === 'Spark'
          ? {
              uri: `spark:${SHOP_SPARK_ADDRESS}?amount=${SHOP_BTC}`,
              proof: { url: `${api}/tx/42`, accepts: ['tx'] },
            }
          : {
              pr: bolt11({
                sats: SHOP_SATS,
                issuedAt: Date.now(),
                expirySeconds: 120,
                metadata: SHOP_METADATA,
              }),
            }),
      },
    }),
    proof: () => ({ body: { version: 2, status: 'OK' } }),
    finish: status.resolve,
    statusNow: null,
    breakStatus: () => {
      const broken = statusBreak;
      statusBreak = held<void>();
      broken.resolve();
    },
    sendIsClear: true,
    holdSends: () => {
      const gate = held<void>();
      sendGate = gate.promise;
      openGate = gate.resolve;
    },
    releaseSends: () => {
      openGate();
    },
    scans: [],
    callbacks: [],
    proofs: [],
    statusReads: [],
    sends: [],
  };

  await context.route(
    (url) => url.href.startsWith(`${api}/`) || (own && url.pathname === '/.well-known/lnurlp/ada'),
    async (route) => {
      const url = new URL(route.request().url());
      let answer: ShopAnswer;
      if (url.pathname.includes('/status/')) {
        shop.statusReads.push(shop.proofs.length);
        // Held until the payment has a final status, as the draft allows.
        answer =
          shop.statusNow ??
          (await Promise.race([
            status.promise.then((final) => ({ body: { version: 2, status: final } })),
            statusBreak.promise.then(() => ({ status: 502, body: {} })),
          ]));
      } else if (url.pathname.includes('/tx/')) {
        shop.proofs.push(url);
        answer = shop.proof();
      } else if (url.pathname.includes('/cb/')) {
        shop.callbacks.push(url);
        answer = shop.details(url.searchParams.get('method') ?? '');
      } else {
        shop.scans.push(url);
        answer = shop.scan();
      }
      await route.fulfill({
        status: answer.status ?? 200,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify(answer.body),
      });
    },
  );
  await context.route('**/e2e/wallet-send', async (route) => {
    shop.sends.push(route.request().postDataJSON() as ShopStub['sends'][number]);
    const { sendIsClear } = shop;
    await sendGate;
    await route.fulfill({ status: sendIsClear ? 204 : 504 });
  });
  return shop;
}

/**
 * Signs in a member whose in-app wallet is set up, in every tab of `context`.
 *
 * @param context - Browser context of the test.
 */
export async function signInPayer(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await context.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: `02${'a'.repeat(62)}`,
        role: 'basis',
        name: 'Bea',
        username: 'bea',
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
  await context.route(/\/pos\/charge$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ charge: null, history: [] }),
    });
  });
}

/**
 * Opens `/wallet`, with the stand-in send unless another address is named.
 *
 * @param page - Tab to use.
 * @param path - Address of the wallet.
 */
export async function openPayerWallet(
  page: Page,
  path = '/wallet?visual=ocp-e2e-payment',
): Promise<void> {
  await stubCamera(page, { kind: 'blank' });
  await fulfillSpot(page);
  await page.goto(path);
  await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeVisible();
}

/**
 * Enters a code in the Send view, as a scan does, and reads it.
 *
 * @param page - Tab on the wallet home.
 * @param text - Text of the code.
 */
export async function enterCode(page: Page, text: string): Promise<void> {
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  const region = page.getByRole('region', { name: 'Send Bitcoin' });
  await region.getByRole('button', { name: 'Enter manually' }).click();
  await region.getByLabel('Payment request or address').fill(text);
  await region.getByRole('button', { name: 'Continue' }).click();
}

/**
 * Goes from the wallet home to the confirm step of the shop's payment.
 *
 * @param page - Tab on the wallet home.
 * @param shop - The stand-in shop.
 * @param method - Way to pay.
 */
export async function toShopConfirm(
  page: Page,
  shop: ShopStub,
  method: 'Spark' | 'Lightning' = 'Spark',
): Promise<void> {
  await enterCode(page, shop.code);
  await page.getByRole('button', { name: `${method} (BTC)` }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText(`With ${method} (BTC)`)).toBeVisible();
}

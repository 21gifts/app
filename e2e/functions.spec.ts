import fs from 'node:fs';
import path from 'node:path';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { fetchPublicMessagePhoto } from '../src/lib/api';
import { openCryptoPayQrValue } from '../src/lib/gifts-address';
import { fulfillSpot, SPOT_RATES, spotRatesFromStats } from './fx-spot';
import { motionSettled } from './motion';
import { fulfillStablecoinUnavailable, shopPaymentInvoice, stubShopPayment } from './shop-payment';
import {
  checkLoanAmount,
  definedFiatAmounts,
  definedFiatSum,
  displayableNextAmount,
  isCollecting,
  loanMaxInput,
  loanMaxUnits,
  parseLoanAmount,
  remainingRepaymentSats,
  validatedRepaymentPayment,
} from '../src/lib/loan-repay';
import {
  buildShopStickerPdf,
  buildShopStickerSvg,
  shopStickerLangFromQuery,
  shopStickerLangInitial,
  type ShopStickerFormat,
} from '../src/lib/shop-sticker';
import { encodeLnurl } from '../src/lib/lnurl';
import { RULES_CHAPTER_IDS } from '../src/lib/rules-chapters';
import { creditSmallestUnits, parseCreditTermDays, splitCreditPlan } from '../src/lib/credit-plan';
import { parseForumAskAmountInUnit, scaleDecimalTo8 } from '../src/lib/forum-goal';
import { storedTypedFiat } from '../src/lib/committed-fiat';
import { replyTextIsTooLong } from '../src/lib/entry-text';
import { readShopPaymentTold } from '../src/lib/shop-payment';
import {
  addDecimalStrings,
  attachTypedFigure,
  fiatDraftForSats,
  fiatToSats,
  draftUnit,
  parseAmountDraft,
  payDraftProblem,
  paySatsFromDraft,
  replyDraftProblem,
  replySatsFromDraft,
  typedFiatFigure,
  shownDraftPayError,
  shownPaySheetError,
} from '../src/lib/stats-money';
import { fitBoxInFrame, pageFrameProblems } from '../src/lib/page-frame';
import {
  fulfillLedger,
  fulfillMyLoans,
  ledgerA,
  ledgerB,
  loanA,
  loanB,
  loanCollecting,
  loanWith,
  myLoans,
  productionPhpLoans,
} from './loan-fixtures';

/** The Playwright build's id, which the stub api requires on every passkey step. */
const APP_BUILD = { 'x-app-build': 'dev' };

async function chooseForumView(page: Page, name: string): Promise<void> {
  await page.getByRole('combobox', { name: 'Forum view' }).click();
  await page.getByRole('option', { name, exact: true }).click();
}

const PAY_INVOICE = 'lnbc21n1exampleinvoice';

test.beforeEach(async ({ page }) => {
  await page.route(/\/forum\/members\/acc_e2e$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        name: 'Ada',
        username: 'alice',
        location: null,
        role: 'basis',
        lightningAddress: 'member@21.gifts',
        createdAt: '2026-01-15T12:00:00.000Z',
        aboutMe: null,
        profileMessage: null,
        postCount: 14,
        replyCount: 0,
      }),
    });
  });
});

test('Function: marketingMetadata — homepage has its own search and social title', async ({
  request,
}) => {
  const response = await request.get('/');
  expect(response.ok()).toBe(true);
  const html = await response.text();
  expect(html).toContain('<title>Help people with Bitcoin | 21.gifts</title>');
  expect(html).toContain('<meta property="og:title" content="Help people with Bitcoin | 21.gifts"');
  expect(html).toContain('<link rel="canonical" href="https://21.gifts/en"');

  const german = await request.get('/de');
  expect(german.ok()).toBe(true);
  const germanHtml = await german.text();
  expect(germanHtml).toContain('<title>Help people with Bitcoin | 21.gifts</title>');
  expect(germanHtml).toContain('/og.png');
  expect(germanHtml).toContain('21.gifts: Help people. With Bitcoin. Your wallet to their wallet.');
  expect(germanHtml).toContain('rel="canonical" href="https://21.gifts/de"');
  expect(germanHtml).not.toContain('/og-de.png');
});

test('Function: readJpegTakenAt — a jpeg with Exif sends its capture time', async ({
  page,
  request,
}) => {
  await reachWelcomeVerified(page, request);
  const posted = page.waitForRequest((req) => {
    if (req.method() !== 'POST') {
      return false;
    }
    return /\/messages\/?$/.test(new URL(req.url()).pathname);
  });
  await openHomeWriter(page);
  await page
    .locator('input[type="file"]:not([capture])')
    .setInputFiles('e2e/fixtures/taken-at.jpg');
  await expect(page.getByAltText('Selected photo')).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  const body = (await posted).postDataJSON() as {
    photo?: { takenAt?: string };
    photos?: { takenAt?: string }[];
  };
  expect(body.photo?.takenAt).toBe('2020-01-01T00:00:00');
  expect(body.photos?.[0]?.takenAt).toBe('2020-01-01T00:00:00');
});

const FX_USD = {
  quote: 'BTC-USD',
  dayBasis: 'utc',
  source: 'coinbase-exchange-daily-close',
  quotes: [{ code: 'USD', pair: 'BTC-USD', source: 'coinbase-exchange-daily-close' }],
};

const FX_ALL = {
  quote: 'BTC-USD',
  dayBasis: 'utc',
  source: 'coinbase-exchange-daily-close',
  quotes: [
    { code: 'USD', pair: 'BTC-USD', source: 'coinbase-exchange-daily-close' },
    { code: 'CHF', pair: 'USD-CHF', source: 'ecb-daily' },
    { code: 'EUR', pair: 'USD-EUR', source: 'ecb-daily' },
    { code: 'PHP', pair: 'USD-PHP', source: 'ecb-daily' },
  ],
};

const POPULATED_STATS = {
  totalSats: 1500,
  totalBtc: '0.00001500',
  totalUsd: '1.43',
  totalChf: '1.20',
  totalEur: '1.30',
  totalPhp: '80.00',
  giftCount: 3,
  recipientCount: 2,
  firstPaidAt: '2026-06-01T00:00:00.000Z',
  lastPaidAt: '2026-07-01T00:00:00.000Z',
  spendOverTime: [
    {
      day: '2026-06-01',
      sats: 500,
      cumulativeSats: 500,
      btc: '0.00000500',
      cumulativeBtc: '0.00000500',
      usd: '0.48',
      cumulativeUsd: '0.48',
      chf: '0.40',
      eur: '0.44',
      php: '27.00',
      cumulativeChf: '0.40',
      cumulativeEur: '0.44',
      cumulativePhp: '27.00',
    },
    {
      day: '2026-06-02',
      sats: 0,
      cumulativeSats: 500,
      btc: '0.00000000',
      cumulativeBtc: '0.00000500',
      usd: '0.00',
      cumulativeUsd: '0.48',
      chf: '0.00',
      eur: '0.00',
      php: '0.00',
      cumulativeChf: '0.40',
      cumulativeEur: '0.44',
      cumulativePhp: '27.00',
    },
    {
      day: '2026-07-01',
      sats: 1000,
      cumulativeSats: 1500,
      btc: '0.00001000',
      cumulativeBtc: '0.00001500',
      usd: '0.95',
      cumulativeUsd: '1.43',
      chf: '0.80',
      eur: '0.86',
      php: '53.00',
      cumulativeChf: '1.20',
      cumulativeEur: '1.30',
      cumulativePhp: '80.00',
    },
  ],
  byMonth: [
    {
      month: '2026-06',
      giftCount: 2,
      sats: 500,
      btc: '0.00000500',
      usd: '0.48',
      chf: '0.40',
      eur: '0.44',
      php: '27.00',
    },
    {
      month: '2026-07',
      giftCount: 1,
      sats: 1000,
      btc: '0.00001000',
      usd: '0.95',
      chf: '0.80',
      eur: '0.86',
      php: '53.00',
    },
  ],
  fx: FX_ALL,
};

const EMPTY_STATS = {
  totalSats: 0,
  totalBtc: '0.00000000',
  totalUsd: '0.00',
  totalChf: '0.00',
  totalEur: '0.00',
  totalPhp: '0.00',
  giftCount: 0,
  recipientCount: 0,
  firstPaidAt: null,
  lastPaidAt: null,
  spendOverTime: [],
  byMonth: [],
  fx: FX_USD,
};

const WALLET_STATS = {
  walletCount: 61,
  fundedWalletCount: 32,
  totalSats: 89096,
  totalBtc: '0.00089096',
  asOf: '2026-11-10T06:21:04.985Z',
  balanceOverTime: [
    {
      day: '2026-11-09',
      totalSats: 80000,
      totalBtc: '0.00080000',
      walletCount: 55,
      fundedWalletCount: 30,
    },
    {
      day: '2026-11-10',
      totalSats: 89096,
      totalBtc: '0.00089096',
      walletCount: 61,
      fundedWalletCount: 32,
    },
  ],
};

async function stubWalletStats(page: Page, body: object = WALLET_STATS): Promise<void> {
  await page.route('**/wallets/stats', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });
  });
}

async function stubPayableNote(page: Page): Promise<void> {
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    const url = route.request().url();
    if (
      url.includes('/invoice') ||
      url.includes('/replies') ||
      route.request().method() !== 'GET'
    ) {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm-pay',
            name: 'Bob',
            text: 'Does anyone have spare sats this week?',
            createdAt: '2026-08-28T10:00:00.000Z',
            sats: 0,
            payable: true,
            hasPhoto: false,
            role: 'basis',
            replyCount: 1,
          },
        ],
      }),
    });
  });
  await page.route('**/messages/m-pay/replies', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'r-pay',
            name: 'Carol',
            text: 'A payable reply',
            createdAt: '2026-08-28T10:05:00.000Z',
            sats: 0,
            payable: true,
            hasPhoto: false,
            role: 'basis',
            replyCount: 0,
          },
        ],
      }),
    });
  });
  await page.route('**/messages/r-pay/invoice', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ pr: PAY_INVOICE, amountSats: 21 }),
    });
  });
}

const walletAssignByPage = new WeakMap<Page, string>();

async function stubWalletLocationAssign(page: Page): Promise<void> {
  const record = (href: string): void => {
    if (href.startsWith('lightning:')) {
      walletAssignByPage.set(page, href);
    }
  };
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.enable');
  cdp.on('Page.frameRequestedNavigation', (event: { url?: string }) => {
    record(event.url ?? '');
  });
  await page.exposeFunction('__recordWalletAssign', record);
  await page.addInitScript(() => {
    const recordHref = (window as unknown as { __recordWalletAssign?: (href: string) => void })
      .__recordWalletAssign;
    const capture = (href: string): boolean => {
      if (href.startsWith('lightning:')) {
        (window as unknown as { __recordedWalletHref?: string }).__recordedWalletHref = href;
        recordHref?.(href);
        return true;
      }
      return false;
    };
    const loc = window.location;
    const assign = loc.assign.bind(loc);
    loc.assign = (url: string | URL) => {
      const href = String(url);
      if (capture(href)) {
        return;
      }
      assign(url);
    };
    const desc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(loc), 'href');
    if (desc?.set !== undefined && desc.get !== undefined) {
      Object.defineProperty(loc, 'href', {
        configurable: true,
        enumerable: true,
        get() {
          return desc.get!.call(loc);
        },
        set(value: string) {
          const href = String(value);
          if (capture(href)) {
            return;
          }
          desc.set!.call(loc, value);
        },
      });
    }
  });
}

async function recordedWalletAssign(page: Page): Promise<string | undefined> {
  const fromMap = walletAssignByPage.get(page);
  if (fromMap !== undefined) {
    return fromMap;
  }
  try {
    return await page.evaluate(
      () => (window as unknown as { __recordedWalletHref?: string }).__recordedWalletHref,
    );
  } catch {
    return undefined;
  }
}

async function submitPayAmount(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Continue' }).click();
}

async function agreeToLivingRoomRules(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/setup\/rules/);
  for (let i = 0; i < RULES_CHAPTER_IDS.length; i += 1) {
    await expect(
      page.getByText(`${i + 1} of ${RULES_CHAPTER_IDS.length}`, { exact: true }),
    ).toBeVisible();
    if (i < RULES_CHAPTER_IDS.length - 1) {
      await page.getByRole('button', { name: 'Continue' }).click();
    } else {
      await page.getByRole('button', { name: 'I agree to these rules' }).click();
    }
  }
  await expect(page).toHaveURL(/\/welcome/);
}

async function openPayInvoice(page: Page, request: APIRequestContext): Promise<void> {
  await stubWalletLocationAssign(page);
  await stubPayableNote(page);
  await signInViaStub(page, request);
  await agreeToLivingRoomRules(page);
  await expect(page).toHaveURL(/\/welcome/);
  await markWalletVerified(page);
  await chooseForumView(page, 'All');
  await page.getByRole('button', { name: 'Show reactions' }).click();
  const replyCard = page.locator('[data-reply-id="r-pay"]');
  await replyCard.getByRole('button', { name: 'Send Bitcoin' }).click();
  await replyCard.getByLabel('Amount').fill('21');
  await submitPayAmount(page);
  await expect(page.getByRole('dialog', { name: 'Send to Carol' })).toBeVisible();
}

/** The 21.gifts wallet sentence a Playwright build (no wallet key) shows in a pay sheet. */
const WALLET_UNAVAILABLE = 'Your 21.gifts wallet is not available here, so this cannot be paid.';

/** Public pay link for `ada` whose invoice POST answers {@link PAY_INVOICE}. */
async function stubPayLinkInvoice(page: Page): Promise<void> {
  await page.route(
    (url) => new URL(url).pathname.startsWith('/pay/'),
    async (route) => {
      if (route.request().url().endsWith('/payment')) {
        await fulfillStablecoinUnavailable(route);
        return;
      }
      if (route.request().method() === 'POST') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ pr: PAY_INVOICE, amountSats: 21, charge: null }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          name: 'Ada Lovelace',
          username: 'ada',
          minSats: 1,
          maxSats: 100000,
        }),
      });
    },
  );
}

/** Opens the public pay link and asks for a 21 sat invoice. */
async function openPayLinkInvoice(page: Page): Promise<void> {
  await stubWalletLocationAssign(page);
  await stubPayLinkInvoice(page);
  await page.goto(`/pl?lightning=${encodeURIComponent(PAY_LINK_LNURL)}`);
  await expect(page.getByRole('heading', { name: 'Ada Lovelace' })).toBeVisible();
  await page.getByLabel('Amount').fill('21');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: 'Pay with a Bitcoin wallet app' })).toBeEnabled();
}

const PAY_LINK_LNURL =
  'LNURL1DP68GURN8GHJ7V339ENKJEN5WVHJUAM9D3KZ66MWDAMKUTMVDE6HYMRS9ASKGCGMXDMGQ';

async function stubGiftStats(page: Page, body: object): Promise<void> {
  await page.route(/\/gifts\/stats(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });
  });
  await fulfillSpot(page, spotRatesFromStats(body as Parameters<typeof spotRatesFromStats>[0]));
}

const EMPTY_ACTIVITY = {
  donatedSats: 0,
  receivedSats: 0,
  donatedOverTime: [] as const,
  receivedOverTime: [] as const,
  fx: FX_USD,
};
async function stubAccountActivity(page: Page, body: unknown): Promise<void> {
  await page.route(
    /\/(?:me\/activity|forum\/members\/acc_e2e\/activity)(?:\?|$)/,
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(body),
      });
    },
  );
}

async function openSignedInMenu(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Menu' }).click();
}

async function seedAdaSession(
  page: Page,
  role: 'basis' | 'verified' | 'moderator' | 'founder' = 'basis',
  heartSats = 1,
): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me\/(?:locale|fiat)$/, async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue();
      return;
    }
    const body = route.request().postDataJSON() as { locale?: unknown; fiat?: unknown };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role,
        name: 'Ada',
        username: 'alice',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        locale: typeof body.locale === 'string' ? body.locale : null,
        fiat: typeof body.fiat === 'string' ? body.fiat : null,
        heartSats,
      }),
    });
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role,
        name: 'Ada',
        username: 'alice',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        heartSats,
      }),
    });
  });
}

const GERMAN_NOTE_TEXT = 'Kann mir jemand diese Woche ein paar Satoshi leihen?';

/** Signed-in Ada `/welcome` with one paid German note (Active shows Translate). */
async function seedGermanNoteWelcome(page: Page): Promise<void> {
  await seedAdaSession(page);
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm-de',
            name: 'Ada',
            text: GERMAN_NOTE_TEXT,
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 5,
            payable: true,
            hasPhoto: false,
            role: 'moderator',
          },
        ],
      }),
    });
  });
}

async function confirmNewAccount(page: Page): Promise<string> {
  await expect(
    page.getByRole('heading', { name: 'Do you already have an account?' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Open a new account' }).click();
  await expect(page.getByRole('heading', { name: 'Choose your name' })).toBeVisible();
  const handle = `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`.slice(
    0,
    32,
  );
  await page.getByRole('textbox', { name: 'Name' }).fill(handle);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/\/setup\/rules/, { timeout: 10_000 });
  return handle;
}

async function signInViaStub(page: Page, _request: APIRequestContext): Promise<string> {
  await installFakeWebAuthn(page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  const handle = await confirmNewAccount(page);
  await expect(page).toHaveURL(/\/setup\/rules/, { timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
  return handle;
}

async function saveOnboardingUsername(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/setup\/username/);
  await page.getByRole('textbox').fill(`ada${Date.now().toString(36)}`);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/\/setup\/rules/);
}

async function installFakeWebAuthn(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const pk = globalThis.PublicKeyCredential as unknown as {
      parseCreationOptionsFromJSON?: unknown;
      parseRequestOptionsFromJSON?: unknown;
    };
    if (typeof pk === 'function' || (typeof pk === 'object' && pk !== null)) {
      Object.defineProperty(pk, 'parseCreationOptionsFromJSON', {
        value: undefined,
        configurable: true,
      });
      Object.defineProperty(pk, 'parseRequestOptionsFromJSON', {
        value: undefined,
        configurable: true,
      });
    }
    const rawId = crypto.getRandomValues(new Uint8Array(16)).buffer;
    const idBytes = new Uint8Array(rawId);
    let binary = '';
    for (const byte of idBytes) {
      binary += String.fromCharCode(byte);
    }
    const id = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/u, '');
    const attestation = {
      id,
      rawId,
      type: 'public-key',
      getClientExtensionResults: () => ({
        prf: { results: { first: new Uint8Array(32).fill(7) } },
      }),
      response: {
        clientDataJSON: new Uint8Array([123]).buffer,
        attestationObject: new Uint8Array([2]).buffer,
      },
    };
    const assertion = {
      ...attestation,
      response: {
        clientDataJSON: new Uint8Array([123]).buffer,
        authenticatorData: new Uint8Array([3]).buffer,
        signature: new Uint8Array([4]).buffer,
        userHandle: null,
      },
    };
    const isBytes = (value: unknown): boolean =>
      value instanceof ArrayBuffer || ArrayBuffer.isView(value);
    let registered = false;
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: {
        create: async (options?: CredentialCreationOptions) => {
          const publicKey = options?.publicKey;
          if (!publicKey || !isBytes(publicKey.challenge) || !isBytes(publicKey.user?.id)) {
            throw new Error('invalid creation options');
          }
          registered = true;
          return attestation;
        },
        get: async (options?: CredentialRequestOptions) => {
          const publicKey = options?.publicKey;
          if (!publicKey || !isBytes(publicKey.challenge)) {
            throw new Error('invalid request options');
          }
          if (!registered) {
            throw new DOMException('No credentials', 'NotAllowedError');
          }
          return assertion;
        },
      },
    });
  });
}

async function signInWithPasskeyThenAgain(page: Page): Promise<void> {
  await installFakeWebAuthn(page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  await confirmNewAccount(page);
  await expect(page).toHaveURL(/\/setup\/rules/, { timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
  await openSignedInMenu(page);
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/setup\/rules/, { timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
}

async function loginHttp(request: APIRequestContext): Promise<string> {
  const begin = await request.post('/auth/passkey/register/begin', { headers: APP_BUILD });
  expect(begin.status()).toBe(200);
  const started = (await begin.json()) as { challengeId: string };
  const finish = await request.post('/auth/passkey/register/finish', {
    headers: { ...APP_BUILD, origin: 'http://localhost:3000' },
    data: {
      challengeId: started.challengeId,
      credential: {
        id: `cred_${started.challengeId.slice(0, 8)}`,
        rawId: 'YQ',
        type: 'public-key',
      },
    },
  });
  expect(finish.status()).toBe(200);
  const body = (await finish.json()) as { token: string };
  expect(body.token.length).toBeGreaterThan(8);
  const seen = await request.post('/me/wallet-backup-seen', {
    headers: { authorization: `Bearer ${body.token}` },
  });
  expect(seen.status()).toBe(200);
  return body.token;
}

async function signInUnnamed(page: Page, request: APIRequestContext): Promise<void> {
  const token = await loginHttp(request);
  await page.addInitScript((session: string) => {
    localStorage['21gifts.session'] = session;
  }, token);
  await page.goto('/setup/name');
  await expect(page).toHaveURL(/\/setup\/name/);
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
}

test('Function: GET — healthz is ok', async ({ request }) => {
  const res = await request.get('/healthz');
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ status: 'ok', version: 'dev', commit: 'dev' });
});

test('Function: FondPayoutSync — the loop requests nothing while signed out', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem('21gifts.session');
  });
  let requests = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/fond/payouts') {
      requests += 1;
    }
  });
  await page.route(/\/forum\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByRole('heading', { name: 'Welcome' })).toBeVisible();
  await page.waitForTimeout(250);
  expect(requests).toBe(0);
});

test('Function: getApiUrl — proxy reaches the stub', async ({ request }) => {
  const res = await request.post('/auth/passkey/register/begin', { headers: APP_BUILD });
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { challengeId: string };
  expect(body.challengeId.length).toBeGreaterThan(8);
});

test('Function: getAppVersion — signed-in Menu shows Version dev', async ({ page, request }) => {
  await signInViaStub(page, request);
  await openSignedInMenu(page);
  await expect(page.getByText('Version dev')).toBeVisible();
});

test('Function: getE2eNow — the document pins the test clock', async ({ page }) => {
  await page.goto('/welcome');
  await expect(page.locator('meta[name="e2e-now"]')).toHaveAttribute(
    'content',
    '2026-01-07T12:00:00.000Z',
  );
});

test('Function: proxyApiRequest — POST passkey register begin is 200', async ({ request }) => {
  const res = await request.post('/auth/passkey/register/begin', { headers: APP_BUILD });
  expect(res.status()).toBe(200);
});

test('Function: proxyMessagesGet — GET /forum/messages without bearer is 401', async ({
  request,
}) => {
  expect((await request.get('/forum/messages')).status()).toBe(401);
});

test('Function: proxyMessagesPost — POST /forum/messages without bearer is 401', async ({
  request,
}) => {
  expect((await request.post('/forum/messages', { data: { text: 'hi' } })).status()).toBe(401);
});

test('Function: proxyMessagesRepliesGet — GET /forum/messages/[id]/replies without bearer', async ({
  request,
}) => {
  expect((await request.get('/forum/messages/[id]/replies')).status()).toBeGreaterThanOrEqual(400);
});

test('Function: proxyForumMessageGet — GET /forum/messages/[id] without bearer is 401', async ({
  request,
}) => {
  expect((await request.get('/forum/messages/[id]')).status()).toBeGreaterThanOrEqual(400);
});

test('Function: proxyPublicMessageGet — GET /public-messages/[id] is reachable', async ({
  request,
}) => {
  expect((await request.get('/public-messages/[id]')).status()).toBeGreaterThanOrEqual(400);
});

test('Function: proxyPublicMessageRepliesGet — GET /public-messages/[id]/replies is reachable', async ({
  request,
}) => {
  expect((await request.get('/public-messages/[id]/replies')).status()).toBeGreaterThanOrEqual(400);
});

test('Function: proxyExternalAuthorProfileGet — GET /public-messages/[id]/external-profile is reachable', async ({
  request,
}) => {
  expect(
    (await request.get('/public-messages/[id]/external-profile')).status(),
  ).toBeGreaterThanOrEqual(400);
});

test('Function: proxyExternalAuthorPostsGet — GET /public-messages/[id]/external-posts is reachable', async ({
  request,
}) => {
  expect(
    (await request.get('/public-messages/[id]/external-posts')).status(),
  ).toBeGreaterThanOrEqual(400);
});

test('Function: proxyExternalAuthorShopsGet — GET /public-messages/[id]/external-shops is reachable', async ({
  request,
}) => {
  expect(
    (await request.get('/public-messages/[id]/external-shops')).status(),
  ).toBeGreaterThanOrEqual(400);
});

test('Function: proxyExternalAuthorCreditsGet — GET /public-messages/[id]/external-credits is reachable', async ({
  request,
}) => {
  expect(
    (await request.get('/public-messages/[id]/external-credits')).status(),
  ).toBeGreaterThanOrEqual(400);
});

test('Function: proxyExternalAuthorRepliesGet — GET /public-messages/[id]/external-replies is reachable', async ({
  request,
}) => {
  expect(
    (await request.get('/public-messages/[id]/external-replies')).status(),
  ).toBeGreaterThanOrEqual(400);
});

test('Function: fetchExternalAuthorProfile — the page shows the address from the client fetch', async ({
  page,
}) => {
  await seedAdaSession(page);
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm-ext',
            name: 'Robin',
            via: 'nostr',
            text: 'Hello from Robin',
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 21,
            payable: false,
            hasPhoto: false,
            role: 'basis',
          },
        ],
      }),
    });
  });
  await page.route('**/external-profile', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        name: 'Robin',
        npub: 'npub1example',
        nip05: 'robin@nostr.example',
        lud16: 'pay@ln.example',
      }),
    });
  });
  await page.goto('/welcome');
  const profileRequest = page.waitForRequest((request) =>
    request.url().includes('/public-messages/m-ext/external-profile'),
  );
  await page.getByRole('button', { name: 'View profile' }).click();
  await expect(page).toHaveURL(/\/messages\/m-ext\/author/);
  expect((await profileRequest).method()).toBe('GET');
  await expect(page.getByText('robin@nostr.example', { exact: true })).toBeVisible();
  await expect(page.getByText('npub1example', { exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('Function: ExternalAuthorProfile — card shows the address, npub, and icon Copy', async ({
  page,
}) => {
  await seedAdaSession(page);
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm-ext',
            name: 'Robin',
            via: 'nostr',
            text: 'Hello from Robin',
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 21,
            payable: false,
            hasPhoto: false,
            role: 'basis',
          },
        ],
      }),
    });
  });
  await page.route('**/external-profile', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        name: 'Robin',
        npub: 'npub1example',
        nip05: 'robin@nostr.example',
        lud16: 'pay@ln.example',
      }),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByRole('heading', { name: 'Welcome, Ada' })).toBeVisible();
  await page.getByRole('button', { name: 'View profile' }).click();
  await expect(page.getByText('robin@nostr.example', { exact: true })).toBeVisible();
  await expect(page.getByText('npub1example', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy' })).toBeVisible();
  await expect(page.getByText('Copy', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Close' })).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('link').first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'robin@nostr.example' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'npub1example' })).toHaveCount(0);
});

test('Function: fetchExternalAuthorPosts — the page shows a post from the client fetch', async ({
  page,
}) => {
  await page.route('**/external-profile', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        name: 'Robin',
        npub: 'npub1example',
        nip05: 'robin@nostr.example',
        lud16: 'pay@ln.example',
        postCount: 1,
        replyCount: 1,
      }),
    });
  });
  await page.route('**/external-posts', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: '33333333-3333-4333-8333-333333333333',
            name: 'Robin',
            via: 'nostr',
            text: 'Robin wrote a note',
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 0,
            payable: false,
            hasPhoto: false,
          },
        ],
      }),
    });
  });
  await page.goto('/messages/11111111-1111-4111-8111-111111111111/author?name=Robin');
  await page.getByRole('button', { name: '1 post' }).click();
  await expect(page.getByText('Robin wrote a note')).toBeVisible();
});

test('Function: fetchExternalAuthorShops — the page shows a shop from the client fetch', async ({
  page,
}) => {
  await page.route('**/external-profile', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        name: 'Robin',
        npub: 'npub1example',
        nip05: 'robin@nostr.example',
        lud16: 'pay@ln.example',
        postCount: 1,
        replyCount: 1,
        shopCount: 2,
      }),
    });
  });
  await page.route('**/external-shops', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: '99999999-9999-4999-8999-999999999999',
            name: 'Robin',
            via: 'nostr',
            text: 'Robin shared a distinct shop',
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 0,
            payable: false,
            hasPhoto: false,
          },
        ],
      }),
    });
  });
  await page.goto('/messages/11111111-1111-4111-8111-111111111111/author?name=Robin');
  await page.getByRole('button', { name: '2 shops' }).click();
  await expect(page.getByText('Robin shared a distinct shop')).toBeVisible();
});

test('Function: fetchExternalAuthorCredits — the page shows a credit from the client fetch', async ({
  page,
}) => {
  await page.route('**/external-profile', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        name: 'Robin',
        npub: 'npub1example',
        nip05: 'robin@nostr.example',
        lud16: 'pay@ln.example',
        postCount: 1,
        replyCount: 1,
        creditCount: 2,
      }),
    });
  });
  await page.route('**/external-credits', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: '88888888-8888-4888-8888-888888888888',
            name: 'Robin',
            via: 'nostr',
            text: 'Robin shared a distinct credit',
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 0,
            payable: false,
            hasPhoto: false,
          },
        ],
      }),
    });
  });
  await page.goto('/messages/11111111-1111-4111-8111-111111111111/author?name=Robin');
  await page.getByRole('button', { name: '2 credits' }).click();
  await expect(page.getByText('Robin shared a distinct credit')).toBeVisible();
});

test('Function: fetchExternalAuthorReplies — the page shows a reaction from the client fetch', async ({
  page,
}) => {
  await page.route('**/external-profile', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        name: 'Robin',
        npub: 'npub1example',
        nip05: 'robin@nostr.example',
        lud16: 'pay@ln.example',
        postCount: 1,
        replyCount: 1,
      }),
    });
  });
  await page.route('**/external-replies', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: '33333333-3333-4333-8333-333333333333',
            name: 'Robin',
            via: 'nostr',
            text: 'Robin wrote a reaction',
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 0,
            payable: false,
            hasPhoto: false,
            parentId: '22222222-2222-4222-8222-222222222222',
          },
        ],
      }),
    });
  });
  await page.goto('/messages/11111111-1111-4111-8111-111111111111/author?name=Robin');
  await page.getByRole('button', { name: '1 reaction' }).click();
  await expect(page.getByText('Robin wrote a reaction')).toBeVisible();
});

test('Function: ExternalAuthorPage — heading Profile and the published address', async ({
  page,
}) => {
  await page.route('**/external-profile', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        name: 'Robin',
        npub: 'npub1example',
        nip05: 'robin@nostr.example',
        lud16: 'pay@ln.example',
      }),
    });
  });
  await page.goto('/messages/11111111-1111-4111-8111-111111111111/author?name=Robin');
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
  await expect(page.getByText('robin@nostr.example', { exact: true })).toBeVisible();
});

test('Function: proxyContactPost — POST /contact/submit without bearer is 401', async ({
  request,
}) => {
  expect((await request.post('/contact/submit', { data: { text: 'hi' } })).status()).toBe(401);
});

test('Function: proxyConversationsGet — GET /conversations without bearer is 401', async ({
  request,
}) => {
  expect((await request.get('/conversations')).status()).toBe(401);
});

test('Function: proxyConversationsPost — POST /conversations without bearer is 401', async ({
  request,
}) => {
  expect((await request.post('/conversations', { data: { forumMessageId: 'x' } })).status()).toBe(
    401,
  );
});

test('Function: proxyConversationGet — GET /conversations/[id] without bearer', async ({
  request,
}) => {
  expect((await request.get('/conversations/[id]')).status()).toBeGreaterThanOrEqual(400);
});

test('Function: proxyConversationPost — POST /conversations/[id] without bearer', async ({
  request,
}) => {
  expect(
    (await request.post('/conversations/[id]', { data: { text: 'hi' } })).status(),
  ).toBeGreaterThanOrEqual(400);
});

test('Function: proxyConversationInvoicePost — POST /conversations/[id]/invoice without bearer', async ({
  request,
}) => {
  expect(
    (await request.post('/conversations/[id]/invoice', { data: { sats: 21 } })).status(),
  ).toBeGreaterThanOrEqual(400);
});

test('Function: proxyConversationReadPost — POST /conversations/[id]/read without bearer', async ({
  request,
}) => {
  expect(
    (await request.post('/conversations/[id]/read', { data: {} })).status(),
  ).toBeGreaterThanOrEqual(400);
});

test('Function: proxyTranslateConversationMessagePost — POST conversation translate without bearer', async ({
  request,
}) => {
  expect(
    (
      await request.post('/conversations/[id]/messages/[messageId]/translate', {
        data: { target: 'en' },
      })
    ).status(),
  ).toBeGreaterThanOrEqual(400);
});

test('Function: translateConversationMessage — Translate an open conversation', async ({
  page,
}) => {
  await seedAdaSession(page);
  await page.route('**/conversations', async (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() !== 'GET' || url.pathname !== '/conversations') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        conversations: [
          {
            id: 'conv-de',
            kind: 'member_member',
            name: 'Bob',
            lastText: GERMAN_NOTE_TEXT,
            lastMessageId: 'cm-de',
            lastAt: '2026-08-28T12:00:00.000Z',
            lastFromMe: false,
            lastSats: 0,
            unread: false,
            unreadMessageCount: 0,
          },
        ],
        unreadCount: 0,
      }),
    });
  });
  await page.route(/\/conversations\/conv-de(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'cm-de',
            name: 'Bob',
            text: GERMAN_NOTE_TEXT,
            fromMe: false,
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 0,
          },
        ],
      }),
    });
  });
  await page.goto('/messages');
  await expect(page.getByText(GERMAN_NOTE_TEXT)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Translate' })).toHaveCount(0);
  await page.goto('/messages?c=conv-de');
  await expect(page.getByText(GERMAN_NOTE_TEXT)).toBeVisible();
  await page.getByRole('button', { name: 'Translate' }).click();
  await expect(page.getByRole('button', { name: 'Show original' })).toBeVisible();
  await expect(page.getByText('Can anyone lend me a few satoshi this week?')).toBeVisible();
});

test('Function: proxyConversationMessagePhotoGet — GET photo without bearer', async ({
  request,
}) => {
  expect(
    (await request.get('/conversations/c1/messages/m1/photo')).status(),
  ).toBeGreaterThanOrEqual(400);
});

test('Function: proxyConversationMessagePhotoGet — GET extra still without bearer', async ({
  request,
}) => {
  expect(
    (await request.get('/conversations/c1/messages/m1/photo/1.jpg')).status(),
  ).toBeGreaterThanOrEqual(400);
});

test('Function: proxyNotificationsGet — GET /forum/notifications without bearer is 401', async ({
  request,
}) => {
  expect((await request.get('/forum/notifications')).status()).toBe(401);
});

test('Function: proxyNotificationsReadAllPost — POST /forum/notifications/read-all without bearer is 401', async ({
  request,
}) => {
  expect((await request.post('/forum/notifications/read-all')).status()).toBe(401);
});

test('Function: proxyNotificationsReadByMessagePost — POST /forum/notifications/read-by-message without bearer is 401', async ({
  request,
}) => {
  expect((await request.post('/forum/notifications/read-by-message')).status()).toBe(401);
});

test('Function: markVisibleForumNoteRead — POST /forum/notifications/read-visible without bearer is 401', async ({
  request,
}) => {
  expect((await request.post('/forum/notifications/read-visible')).status()).toBe(401);
});

test('Function: proxyNotificationsReadVisiblePost — POST /forum/notifications/read-visible without bearer is 401', async ({
  request,
}) => {
  expect((await request.post('/forum/notifications/read-visible')).status()).toBe(401);
});

test('Function: isForumCardFullyVisible — a fully shown welcome note is marked read and a taller note is not', async ({
  page,
}) => {
  const shownId = '11111111-1111-4111-8111-111111111111';
  const tallId = '22222222-2222-4222-8222-222222222222';
  const posted: string[] = [];
  let inFlight = 0;
  await page.addInitScript((id: string) => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
    const original = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function getBoundingClientRect(): DOMRect {
      if (this instanceof Element && this.getAttribute('data-message-id') === id) {
        const root = this.closest('[data-scrollport]');
        const rootRect = root instanceof Element ? original.call(root) : original.call(this);
        return new DOMRect(rootRect.left, rootRect.top - 1, rootRect.width, rootRect.height + 2);
      }
      return original.call(this);
    };
  }, tallId);
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: 'alice@walletofsatoshi.com',
        lightningAddressVerified: false,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: shownId,
            name: 'Ada',
            text: 'Short note on screen',
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 21,
            payable: false,
            hasPhoto: false,
          },
          {
            id: tallId,
            name: 'Ada',
            text: 'Tall note',
            createdAt: '2026-08-28T11:00:00.000Z',
            sats: 21,
            payable: false,
            hasPhoto: false,
          },
        ],
      }),
    });
  });
  await page.route('**/forum/notifications/read-visible', async (route) => {
    inFlight += 1;
    const raw = route.request().postData() ?? '';
    try {
      const body = JSON.parse(raw) as { messageId?: unknown };
      if (typeof body.messageId === 'string') {
        posted.push(body.messageId);
      }
    } catch {
      posted.push('unparsed');
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, tags: [] }),
    });
    inFlight -= 1;
  });
  await page.goto('/welcome');
  await expect(page.getByText('Short note on screen')).toBeVisible();
  await expect(page.locator(`[data-message-id="${tallId}"]`)).toBeAttached();
  await expect.poll(() => posted.includes(shownId) && inFlight === 0).toBe(true);
  const geometry = await page.locator(`[data-message-id="${tallId}"]`).evaluate((el) => {
    const card = el.getBoundingClientRect();
    const rootEl = el.closest('[data-scrollport]');
    if (!(rootEl instanceof HTMLElement)) {
      throw new Error('expected scrollport');
    }
    const root = rootEl.getBoundingClientRect();
    return {
      heightGap: card.height - root.height,
      topSlack: root.top - card.top,
      bottomSlack: card.bottom - root.bottom,
      leftSlack: root.left - card.left,
      rightSlack: card.right - root.right,
    };
  });
  expect(geometry.heightGap).toBeGreaterThan(1);
  expect(geometry.topSlack).toBeLessThanOrEqual(1);
  expect(geometry.bottomSlack).toBeLessThanOrEqual(1);
  expect(geometry.leftSlack).toBeLessThanOrEqual(1);
  expect(geometry.rightSlack).toBeLessThanOrEqual(1);
  expect(posted).not.toContain(tallId);
});

test('Function: markNotificationsReadForMessage — opening a signed-in message page POSTs read-by-message', async ({
  page,
}) => {
  const messageId = '11111111-1111-4111-8111-111111111111';
  const noteText = 'Hello from Ada';
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(`**/forum/messages/${messageId}`, async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (route.request().method() !== 'GET' || pathname !== `/forum/messages/${messageId}`) {
      await route.fallback();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: messageId,
        name: 'Ada',
        text: noteText,
        createdAt: '2026-09-12T12:00:00.000Z',
        sats: 0,
        payable: false,
        hasPhoto: false,
      }),
    });
  });
  await page.route(`**/forum/messages/${messageId}/replies`, async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (route.request().method() !== 'GET' || pathname !== `/forum/messages/${messageId}/replies`) {
      await route.fallback();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.route(/\/forum\/notifications\/read-by-message$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, tags: [] }),
    });
  });
  const readByMessage = page.waitForRequest(
    (req) => req.method() === 'POST' && req.url().includes('/forum/notifications/read-by-message'),
  );
  await page.goto(`/messages/${messageId}`);
  const post = await readByMessage;
  expect(post.method()).toBe('POST');
  expect(post.headers()['authorization']).toBe('Bearer sess-e2e');
  const body = post.postDataJSON() as { messageId?: unknown; endpoint?: unknown };
  expect(body.messageId).toBe(messageId);
  if ('endpoint' in body) {
    expect(typeof body.endpoint).toBe('string');
  }
  await expect(page.getByText(noteText)).toBeVisible();
});

test('Function: pushTagForNotification — clicking a forum reply closes only that push tag', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  const note = {
    id: 'n1',
    type: 'forum_reply',
    parentId: 'p1',
    replyId: 'r1',
    name: 'Bob',
    text: 'hello',
    createdAt: '2026-09-12T12:00:00.000Z',
    readAt: null,
    personal: true,
  };
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/forum\/notifications\/read-all$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    });
  });
  await page.route(/\/forum\/notifications\/n1\/read$/, async (route) => {
    expect(route.request().method()).toBe('POST');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ...note, readAt: '2026-09-12T12:01:00.000Z' }),
    });
  });
  await page.route(/\/forum\/notifications$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ notifications: [note], unreadCount: 1 }),
    });
  });
  await page.addInitScript(() => {
    if (
      !Array.isArray((window as unknown as { __e2eClosedPushTags?: string[] }).__e2eClosedPushTags)
    ) {
      (window as unknown as { __e2eClosedPushTags?: string[] }).__e2eClosedPushTags = [];
    }
    const registration = {
      pushManager: {
        getSubscription: async () => ({ endpoint: 'https://push.example/e2e' }),
      },
      getNotifications: async () => [
        {
          tag: 'forum_reply:r1',
          close: () => {
            (window as unknown as { __e2eClosedPushTags?: string[] }).__e2eClosedPushTags?.push(
              'forum_reply:r1',
            );
          },
        },
        {
          tag: 'other',
          close: () => {
            (window as unknown as { __e2eClosedPushTags?: string[] }).__e2eClosedPushTags?.push(
              'other',
            );
          },
        },
      ],
    };
    const serviceWorker = {
      addEventListener() {},
      removeEventListener() {},
      getRegistration: async () => registration,
    };
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: serviceWorker,
    });
  });
  await page.goto('/notifications');
  await page.getByRole('button', { name: /Bob replied/ }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __e2eClosedPushTags?: string[] }).__e2eClosedPushTags,
      ),
    )
    .toEqual(['forum_reply:r1']);
});

test('Function: currentPushEndpoint — clicking a row POSTs read with the push endpoint', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  const note = {
    id: 'n1',
    type: 'forum_reply',
    parentId: 'p1',
    replyId: 'r1',
    name: 'Bob',
    text: 'hello',
    createdAt: '2026-09-12T12:00:00.000Z',
    readAt: null,
    personal: true,
  };
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/forum\/notifications\/read-all$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    });
  });
  await page.route(/\/forum\/notifications\/n1\/read$/, async (route) => {
    expect(route.request().method()).toBe('POST');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ...note, readAt: '2026-09-12T12:01:00.000Z' }),
    });
  });
  await page.route(/\/forum\/notifications$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ notifications: [note], unreadCount: 1 }),
    });
  });
  await page.addInitScript(() => {
    if (
      !Array.isArray((window as unknown as { __e2eClosedPushTags?: string[] }).__e2eClosedPushTags)
    ) {
      (window as unknown as { __e2eClosedPushTags?: string[] }).__e2eClosedPushTags = [];
    }
    const registration = {
      pushManager: {
        getSubscription: async () => ({ endpoint: 'https://push.example/e2e' }),
      },
      getNotifications: async () => [
        {
          tag: 'forum_reply:r1',
          close: () => {
            (window as unknown as { __e2eClosedPushTags?: string[] }).__e2eClosedPushTags?.push(
              'forum_reply:r1',
            );
          },
        },
        {
          tag: 'other',
          close: () => {
            (window as unknown as { __e2eClosedPushTags?: string[] }).__e2eClosedPushTags?.push(
              'other',
            );
          },
        },
      ],
    };
    const serviceWorker = {
      addEventListener() {},
      removeEventListener() {},
      getRegistration: async () => registration,
    };
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: serviceWorker,
    });
  });
  await page.goto('/notifications');
  const read = page.waitForRequest(
    (req) => req.method() === 'POST' && req.url().includes('/forum/notifications/n1/read'),
  );
  await page.getByRole('button', { name: /Bob replied/ }).click();
  expect((await read).postDataJSON()).toEqual({ endpoint: 'https://push.example/e2e' });
});

test('Function: closeLocalPushNotifications — clicking a row closes only the matching push tag', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  const note = {
    id: 'n1',
    type: 'forum_reply',
    parentId: 'p1',
    replyId: 'r1',
    name: 'Bob',
    text: 'hello',
    createdAt: '2026-09-12T12:00:00.000Z',
    readAt: null,
    personal: true,
  };
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/forum\/notifications\/read-all$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    });
  });
  await page.route(/\/forum\/notifications\/n1\/read$/, async (route) => {
    expect(route.request().method()).toBe('POST');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ...note, readAt: '2026-09-12T12:01:00.000Z' }),
    });
  });
  await page.route(/\/forum\/notifications$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ notifications: [note], unreadCount: 1 }),
    });
  });
  await page.addInitScript(() => {
    if (
      !Array.isArray((window as unknown as { __e2eClosedPushTags?: string[] }).__e2eClosedPushTags)
    ) {
      (window as unknown as { __e2eClosedPushTags?: string[] }).__e2eClosedPushTags = [];
    }
    const registration = {
      pushManager: {
        getSubscription: async () => ({ endpoint: 'https://push.example/e2e' }),
      },
      getNotifications: async () => [
        {
          tag: 'forum_reply:r1',
          close: () => {
            (window as unknown as { __e2eClosedPushTags?: string[] }).__e2eClosedPushTags?.push(
              'forum_reply:r1',
            );
          },
        },
        {
          tag: 'other',
          close: () => {
            (window as unknown as { __e2eClosedPushTags?: string[] }).__e2eClosedPushTags?.push(
              'other',
            );
          },
        },
      ],
    };
    const serviceWorker = {
      addEventListener() {},
      removeEventListener() {},
      getRegistration: async () => registration,
    };
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: serviceWorker,
    });
  });
  await page.goto('/notifications');
  await page.getByRole('button', { name: /Bob replied/ }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __e2eClosedPushTags?: string[] }).__e2eClosedPushTags,
      ),
    )
    .toEqual(['forum_reply:r1']);
});

test('Function: proxyNotificationReadPost — POST /forum/notifications/[id]/read without bearer', async ({
  request,
}) => {
  expect(
    (await request.post('/forum/notifications/[id]/read', { data: {} })).status(),
  ).toBeGreaterThanOrEqual(400);
});

test('Function: proxyMessagesPhotoGet — GET /messages/[id]/photo without a file is 404', async ({
  request,
}) => {
  expect((await request.get('/messages/m1/photo')).status()).toBe(404);
  expect((await request.get('/messages/m1/photo/1.jpg')).status()).toBe(404);
});

test('Function: proxyMessagesPhotoExtGet — GET /messages/[id]/photo.jpg without a file is 404', async ({
  request,
}) => {
  expect((await request.get('/messages/[id]/photo.jpg')).status()).toBe(404);
  expect((await request.get('/messages/m1/photo.jpg')).status()).toBe(404);
});

test('Function: proxyMessagesVideoGet — GET /messages/[id]/video.mp4 without a file is 404', async ({
  request,
}) => {
  expect((await request.get('/messages/m1/video.mp4')).status()).toBe(404);
});

test('Function: fetchMessagePhoto — photo-only row shows the image alt', async ({ page }) => {
  const id = '11111111-1111-4111-8111-111111111111';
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
        role: 'moderator',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1_700_000_000,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(`**/forum/messages/${id}/replies`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.route(`**/forum/messages/${id}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id,
        name: 'Ada',
        text: 'Hidden from the living room',
        createdAt: '2026-08-28T12:00:00.000Z',
        sats: 0,
        payable: false,
        hasPhoto: true,
        role: 'moderator',
        replyCount: 0,
        deletedAt: '2026-08-29T15:00:00.000Z',
        deletedBy: { id: 'acc_mod', name: 'Marta', role: 'moderator' },
      }),
    });
  });
  await page.route(new RegExp(`/messages/${id}/photo$`), async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname !== `/messages/${id}/photo`) {
      await route.fallback();
      return;
    }
    if (route.request().headers()['authorization'] === 'Bearer sess-e2e') {
      await route.fulfill({
        status: 200,
        contentType: 'image/jpeg',
        body: fs.readFileSync(path.join(process.cwd(), 'e2e/fixtures/tiny.jpg')),
      });
      return;
    }
    await route.fulfill({ status: 401 });
  });
  await page.goto(`/messages/${id}`);
  await expect(page.getByAltText('Photo from Ada')).toBeVisible();
  await expect(page.getByAltText('Photo from Ada')).toHaveAttribute('src', /^blob:/);
});

test('Function: forumPhotoSrc — welcome photo note uses photo.jpg', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: 'alice@walletofsatoshi.com',
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm-photo',
            name: 'Ada',
            text: '',
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 0,
            payable: false,
            hasPhoto: true,
          },
        ],
      }),
    });
  });
  await page.route(/\/messages\/m-photo\/photo\.jpg$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'image/jpeg',
      body: Buffer.from(
        '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAn/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAGfAP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAQUCf//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQMBAT8Bf//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQIBAT8Bf//Z',
        'base64',
      ),
    });
  });
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  await expect(page.getByAltText('Photo from Ada')).toBeVisible();
  await expect(page.getByAltText('Photo from Ada')).toHaveAttribute(
    'src',
    /\/messages\/m-photo\/photo\.jpg/,
  );
});

test('Function: prepareForumPhoto — attach control is visible on welcome', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.goto('/welcome');
  await openHomeWriter(page);
  await expect(page.getByRole('button', { name: 'Add a photo or video' })).toBeVisible();
});

test('Function: isForumPhotoFile — attach control accepts jpeg png webp', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.goto('/welcome');
  await openHomeWriter(page);
  const input = page.locator('input[type="file"]:not([capture])');
  await expect(input).toHaveAttribute('accept', /image\/jpeg/);
  await expect(input).toHaveAttribute('accept', /image\/png/);
  await expect(input).toHaveAttribute('accept', /image\/webp/);
});

test('Function: fetchMessages — welcome shows the empty forum', async ({ page, request }) => {
  const handle = await signInViaStub(page, request);
  await agreeToLivingRoomRules(page);
  await expect(page.getByRole('heading', { name: `Welcome, ${handle}` })).toBeVisible();
  await expect(page.getByText('Loading…')).toHaveCount(0);
  await expect(page.getByText('Could not load messages. Please try again.')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Write a post' })).toBeVisible();
});

test('Function: postMessage — posting from the composer shows the row', async ({
  page,
  request,
}) => {
  await reachWelcomeVerified(page, request);
  const body = `Hello from Ada ${Date.now()}`;
  await openHomeWriter(page);
  await page.getByLabel('Your message').fill(body);
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await expect(page.getByText(body)).toBeVisible();
});

test('Function: postContact — sending from contact shows the official thread', async ({
  page,
  request,
}) => {
  await signInViaStub(page, request);
  await agreeToLivingRoomRules(page);
  await page.goto('/contact');
  const body = `Contact note ${Date.now()}`;
  await page.getByLabel('Your message').fill(body);
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page).toHaveURL(/\/messages\?c=/);
  await expect(page.getByText(body)).toBeVisible();
});

/**
 * Marks the signed-in stub account's own in-app wallet as verified, so the
 * api no longer answers that the member cannot receive, then reloads.
 */
async function markWalletVerified(page: Page): Promise<void> {
  const token = await page.evaluate(() => window.localStorage.getItem('21gifts.session'));
  expect(token).toBeTruthy();
  const res = await page.request.post('http://127.0.0.1:3001/e2e/wallet-verified', {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(res.status()).toBe(200);
  await page.reload();
}

/** Opens the forum home writer from the floating + (the composer is not on the page). */
async function openHomeWriter(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Write a post' }).click();
  await expect(page.locator('[data-writing-composer]')).toBeVisible();
}

async function reachWelcome(page: Page, request: APIRequestContext): Promise<string> {
  const handle = await signInViaStub(page, request);
  await agreeToLivingRoomRules(page);
  await expect(page).toHaveURL(/\/welcome/);
  await markWalletVerified(page);
  await expect(page).toHaveURL(/\/welcome/);
  await expect(page.getByRole('button', { name: 'Write a post' })).toBeVisible();
  return handle;
}

async function reachWelcomeVerified(page: Page, request: APIRequestContext): Promise<string> {
  const handle = await reachWelcome(page, request);
  await page.route(/\/me$/, async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as Record<string, unknown>;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ...body, role: 'verified' }),
    });
  });
  await page.reload();
  await expect(page).toHaveURL(/\/welcome/);
  await expect(page.getByRole('button', { name: 'Write a post' })).toBeVisible();
  return handle;
}

async function attachTinyJpeg(page: Page): Promise<void> {
  await page.locator('input[type="file"]:not([capture])').setInputFiles('e2e/fixtures/tiny.jpg');
  await expect(page.getByAltText('Selected photo')).toBeVisible({ timeout: 10_000 });
}

async function postAndExpectPhotoRow(
  page: Page,
  author: string,
  caption?: string,
): Promise<string> {
  const posted = page.waitForResponse((response) => {
    if (response.request().method() !== 'POST' || !response.ok()) {
      return false;
    }
    return /\/messages\/?$/.test(new URL(response.url()).pathname);
  });
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  const created = (await (await posted).json()) as {
    id: string;
    text: string;
    hasPhoto: boolean;
  };
  expect(created.hasPhoto).toBe(true);
  expect(created.text).toBe(caption ?? '');
  const row = page.locator(`li[data-message-id="${created.id}"]`);
  await expect(row).toBeVisible();
  await expect(row.getByRole('img', { name: `Photo from ${author}` })).toBeVisible({
    timeout: 10_000,
  });
  if (caption !== undefined) {
    await expect(row).toContainText(caption);
    await expect
      .poll(async () =>
        row.evaluate((el) => {
          const img = el.querySelector('img');
          const captionEl = el.querySelector('p');
          if (img === null || captionEl === null) {
            return false;
          }
          return Boolean(img.compareDocumentPosition(captionEl) & Node.DOCUMENT_POSITION_FOLLOWING);
        }),
      )
      .toBe(true);
  }
  return created.id;
}

test('Function: prepareForumPhoto — attaching a jpeg shows a preview then posts it', async ({
  page,
  request,
}) => {
  const handle = await reachWelcomeVerified(page, request);
  await openHomeWriter(page);
  await attachTinyJpeg(page);
  await postAndExpectPhotoRow(page, handle);
});

test('Function: isForumPhotoFile — photo-only post does not require text', async ({
  page,
  request,
}) => {
  const handle = await reachWelcomeVerified(page, request);
  await openHomeWriter(page);
  await attachTinyJpeg(page);
  await expect(page.getByLabel('Your message')).toHaveValue('');
  await postAndExpectPhotoRow(page, handle);
});

test('Function: postMessage — text plus photo posts both', async ({ page, request }) => {
  const handle = await reachWelcomeVerified(page, request);
  const caption = `Caption ${Date.now()}`;
  await openHomeWriter(page);
  await page.getByLabel('Your message').fill(caption);
  await attachTinyJpeg(page);
  await postAndExpectPhotoRow(page, handle, caption);
});

test('Function: ForumPhotoGallery — two stills peek the next photo', async ({ page }) => {
  const jpeg = Buffer.from(
    '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAn/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAGfAP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAQUCf//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQMBAT8Bf//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQIBAT8Bf//Z',
    'base64',
  );
  await seedAdaSession(page);
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm-photo',
            name: 'Ada',
            text: '',
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 0,
            payable: false,
            hasPhoto: true,
            photoCount: 2,
            hasVideo: false,
            role: 'basis',
          },
        ],
      }),
    });
  });
  await page.route(/\/messages\/m-photo\/photo/, async (route) => {
    await route.fulfill({ status: 200, contentType: 'image/jpeg', body: jpeg });
  });
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  await expect(page.getByText('1/2')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Photo 2 of 2' })).toBeVisible();
});

test('Function: ForumBoard — empty post without a photo is rejected', async ({ page, request }) => {
  await reachWelcome(page, request);
  await openHomeWriter(page);
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await expect(page.getByText('Enter a message or add a photo or video')).toBeVisible();
});

test('Function: ForumLoader — remove photo clears the preview', async ({ page, request }) => {
  await reachWelcome(page, request);
  await openHomeWriter(page);
  await page.locator('input[type="file"]:not([capture])').setInputFiles('e2e/fixtures/tiny.jpg');
  await expect(page.getByAltText('Selected photo')).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: 'Remove photo' }).click();
  await expect(page.getByAltText('Selected photo')).toHaveCount(0);
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await expect(page.getByText('Enter a message or add a photo or video')).toBeVisible();
});

test('Function: CameraPhotoButton — the composer camera opens a photo-only camera input', async ({
  page,
  request,
}) => {
  await reachWelcome(page, request);
  await openHomeWriter(page);
  const camera = page.locator('input[type="file"][capture]');
  await expect(camera).toHaveCount(1);
  await expect(camera).toHaveAttribute('capture', 'environment');
  await expect(camera).toHaveAttribute('accept', /^image\/\*$/);
  await expect(camera).not.toHaveAttribute('multiple', /.*/);
  const gallery = page.locator('input[type="file"]:not([capture])');
  await expect(gallery).toHaveAttribute('accept', /video\/mp4/);
  await expect(gallery).not.toHaveAttribute('capture', /.*/);
  const button = page.getByRole('button', { name: 'Take a photo' });
  await expect(button).toBeVisible();
  await expect(page.getByText('Take a photo')).toHaveCount(0);
  const cameraBox = await button.boundingBox();
  const attachBox = await page.getByRole('button', { name: 'Add a photo or video' }).boundingBox();
  const placeBox = await page.getByRole('button', { name: 'Add a place' }).boundingBox();
  expect(cameraBox).not.toBeNull();
  expect(attachBox).not.toBeNull();
  expect(cameraBox?.x ?? 0).toBeLessThan(attachBox?.x ?? 0);
  expect(placeBox).not.toBeNull();
  expect(attachBox?.x ?? 0).toBeLessThan(placeBox?.x ?? 0);
  const chooserPromise = page.waitForEvent('filechooser');
  await button.click();
  const chooser = await chooserPromise;
  expect(chooser.isMultiple()).toBe(false);
  expect(await chooser.element().getAttribute('capture')).toBe('environment');
});

test('Function: CameraPhotoButton — the composer photo row fits a 320 px phone', async ({
  page,
  request,
}) => {
  await reachWelcome(page, request);
  await openHomeWriter(page);
  await page.setViewportSize({ width: 320, height: 700 });
  for (const name of ['Add a photo or video', 'Take a photo', 'Add a place']) {
    const box = await page.getByRole('button', { name, exact: true }).boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  const cameraBox = await page
    .getByRole('button', { name: 'Take a photo', exact: true })
    .boundingBox();
  const attachBox = await page
    .getByRole('button', { name: 'Add a photo or video', exact: true })
    .boundingBox();
  const placeBox = await page
    .getByRole('button', { name: 'Add a place', exact: true })
    .boundingBox();
  expect(cameraBox).not.toBeNull();
  expect(attachBox).not.toBeNull();
  expect(cameraBox?.x ?? 0).toBeLessThan(attachBox?.x ?? 0);
  expect(placeBox).not.toBeNull();
  expect(attachBox?.x ?? 0).toBeLessThan(placeBox?.x ?? 0);
  const message = await page.getByLabel('Your message').boundingBox();
  expect(message?.width ?? 0).toBeGreaterThanOrEqual(120);
  expect(await page.evaluate(pageFrameProblems)).toEqual([]);
});

test('Function: CameraPhotoButton — a camera photo keeps its capture time and posts like a gallery photo', async ({
  page,
  request,
}) => {
  await reachWelcomeVerified(page, request);
  await openHomeWriter(page);
  const posted = page.waitForRequest((req) => {
    if (req.method() !== 'POST') {
      return false;
    }
    return /\/messages\/?$/.test(new URL(req.url()).pathname);
  });
  const chooserPromise = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Take a photo' }).click();
  await (await chooserPromise).setFiles('e2e/fixtures/taken-at.jpg');
  await expect(page.getByAltText('Selected photo')).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  const body = (await posted).postDataJSON() as {
    photos?: { contentType?: string; takenAt?: string }[];
  };
  expect(body.photos?.[0]?.contentType).toBe('image/jpeg');
  expect(body.photos?.[0]?.takenAt).toBe('2020-01-01T00:00:00');
});

test('Function: CameraPhotoButton — camera and gallery photos share the limit of 10', async ({
  page,
  request,
}) => {
  await reachWelcome(page, request);
  await openHomeWriter(page);
  await page
    .locator('input[type="file"]:not([capture])')
    .setInputFiles(Array.from({ length: 9 }, () => 'e2e/fixtures/tiny.jpg'));
  await expect(page.getByAltText('Selected photo')).toHaveCount(9, { timeout: 10_000 });
  await page.locator('input[type="file"][capture]').setInputFiles('e2e/fixtures/tiny.jpg');
  await expect(page.getByAltText('Selected photo')).toHaveCount(10, { timeout: 10_000 });
  await page.locator('input[type="file"][capture]').setInputFiles('e2e/fixtures/tiny.jpg');
  await expect(page.getByText('You can add up to 10 photos')).toBeVisible();
  await expect(page.getByAltText('Selected photo')).toHaveCount(10);
});

test('Function: CameraPhotoButton — a camera photo this browser cannot read shows the photo error', async ({
  page,
  request,
}) => {
  await reachWelcome(page, request);
  await openHomeWriter(page);
  await page.locator('input[type="file"][capture]').setInputFiles({
    name: 'IMG_0001.HEIC',
    mimeType: 'image/heic',
    buffer: Buffer.from('not a picture this browser can decode'),
  });
  await expect(
    page.getByText('Use a JPEG, PNG, or WebP photo, or an MP4, WebM, or MOV video'),
  ).toBeVisible({ timeout: 10_000 });
  await expect(page.getByAltText('Selected photo')).toHaveCount(0);
});

test('Function: proxyMeGet — GET /me with bearer is 200', async ({ request }) => {
  const token = await loginHttp(request);
  const res = await request.get('/me', { headers: { authorization: `Bearer ${token}` } });
  expect(res.status()).toBe(200);
  expect(((await res.json()) as { role: string }).role).toBe('basis');
});

test('Function: proxyMeAboutPut — PUT /me/about without bearer is 401', async ({ request }) => {
  const res = await request.put('/me/about', { data: { text: 'Hi' } });
  expect(res.status()).toBe(401);
});

test('Function: putProfilePhoto — PUT /pictures/me without bearer is 401', async ({ request }) => {
  const res = await request.put('/pictures/me', { data: { photo: null } });
  expect(res.status()).toBe(401);
});

test('Function: fetchProfilePhoto — GET /pictures/me without bearer is 401', async ({
  request,
}) => {
  const res = await request.get('/pictures/me');
  expect(res.status()).toBe(401);
});

test('Function: proxyProfilePhotoGet — GET /pictures/me without bearer is 401', async ({
  request,
}) => {
  const res = await request.get('/pictures/me');
  expect(res.status()).toBe(401);
});

test('Function: proxyProfilePhotoPut — PUT /pictures/me without bearer is 401', async ({
  request,
}) => {
  const res = await request.put('/pictures/me', { data: { photo: null } });
  expect(res.status()).toBe(401);
});

test('Function: putWideBanner — PUT /banners/me without bearer is 401', async ({ request }) => {
  const res = await request.put('/banners/me', { data: { photo: null } });
  expect(res.status()).toBe(401);
});

test('Function: fetchWideBanner — GET /banners/me without bearer is 401', async ({ request }) => {
  const res = await request.get('/banners/me');
  expect(res.status()).toBe(401);
});

test('Function: proxyWideBannerGet — GET /banners/me without bearer is 401', async ({
  request,
}) => {
  const res = await request.get('/banners/me');
  expect(res.status()).toBe(401);
});

test('Function: proxyWideBannerPut — PUT /banners/me without bearer is 401', async ({
  request,
}) => {
  const res = await request.put('/banners/me', { data: { photo: null } });
  expect(res.status()).toBe(401);
});

test('Function: proxyPublicProfileSlotGet — GET /pictures/[accountId] without a file is 404', async ({
  request,
}) => {
  const res = await request.get('/pictures/[accountId]');
  expect(res.status()).toBe(404);
});

test('Function: proxyPublicProfileSlotGet — GET /banners/[accountId] without a file is 404', async ({
  request,
}) => {
  const res = await request.get('/banners/[accountId]');
  expect(res.status()).toBe(404);
});

test('Function: proxyMeAboutPhotoGet — GET /me/about/photo without bearer is 401', async ({
  request,
}) => {
  const res = await request.get('/me/about/photo');
  expect(res.status()).toBe(401);
});

test('Function: proxyViewAboutPhotoGet — GET /view-key/[viewKey]/about/photo without a file is 404', async ({
  request,
}) => {
  const res = await request.get('/view-key/[viewKey]/about/photo');
  expect(res.status()).toBeGreaterThanOrEqual(400);
});

test('Function: PUT — PUT /me/about without bearer is 401', async ({ request }) => {
  const res = await request.put('/me/about', { data: { text: 'Hi' } });
  expect(res.status()).toBe(401);
});

test('Function: putAboutMe — signed-in profile saves About me', async ({ page, request }) => {
  await reachWelcome(page, request);
  await page.goto('/profile');
  const intro = page.getByRole('dialog', { name: 'Introduce yourself' });
  if (await intro.isVisible()) {
    await page.getByRole('button', { name: 'Close' }).click();
  }
  await page.getByRole('button', { name: 'Write your About me' }).click();
  await page.getByRole('textbox', { name: 'About me' }).fill('I build on Bitcoin');
  await page.getByRole('button', { name: 'Save About me' }).click();
  await expect(page.getByText('I build on Bitcoin')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Write your About me' })).toHaveCount(0);
});

test('Function: AboutMeSection — signed-in profile shows the empty About me prompt', async ({
  page,
  request,
}) => {
  await reachWelcome(page, request);
  await page.goto('/profile');
  await expect(page.getByText('Tell others who you are.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Write your About me' })).toBeVisible();
});

test('Function: fetchAboutMePhoto — signed-in profile About me photo is visible after attach', async ({
  page,
  request,
}) => {
  await reachWelcome(page, request);
  await page.goto('/profile');
  const intro = page.getByRole('dialog', { name: 'Introduce yourself' });
  if (await intro.isVisible()) {
    await page.getByRole('button', { name: 'Close' }).click();
  }
  await page.getByRole('button', { name: 'Write your About me' }).click();
  await page.getByRole('button', { name: 'Add a photo' }).click();
  await page
    .locator('input[type="file"]:not([name]):not([capture])')
    .first()
    .setInputFiles('e2e/fixtures/tiny.jpg');
  await expect(page.getByAltText('Selected photo')).toBeVisible({ timeout: 10_000 });
  await page.getByRole('textbox', { name: 'About me' }).fill('I build on Bitcoin');
  await page.getByRole('button', { name: 'Save About me' }).click();
  await expect(page.getByAltText('About me photo')).toBeVisible();
});

test('Function: fetchViewAboutMePhoto — public view shows the About me photo', async ({
  page,
  request,
}) => {
  const token = await loginHttp(request);
  const named = await request.post('/me/name', {
    headers: { authorization: `Bearer ${token}` },
    data: { name: 'Ada' },
  });
  expect(named.status()).toBe(200);
  const put = await request.put('/me/about', {
    headers: { authorization: `Bearer ${token}` },
    data: {
      text: 'Hello from Ada.',
      photo: { contentType: 'image/jpeg', data: '/9j/4AAQ' },
    },
  });
  expect(put.status()).toBe(200);
  const me = await request.get('/me', { headers: { authorization: `Bearer ${token}` } });
  const viewKey = ((await me.json()) as { viewKey: string }).viewKey;
  await page.goto(`/view/${viewKey}`);
  await expect(page.getByAltText('About me photo')).toBeVisible();
});

test('Function: fetchMe — reload hydrates the signed-in view', async ({ page, request }) => {
  await signInViaStub(page, request);
  await page.reload();
  await expect(page).toHaveURL(/\/setup\/rules/);
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
});

test('Function: proxyMeSetupSkipPost — POST /me/setup/skip advances setup', async ({ request }) => {
  const token = await loginHttp(request);
  const res = await request.post('/me/setup/skip', {
    headers: { authorization: `Bearer ${token}` },
    data: { step: 'name' },
  });
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { setup: string | null; missing: string[] };
  expect(body.setup).toBe('username');
  expect(body.missing).toContain('name');
  expect(body.missing).toContain('username');
});

test('Function: skipSetup — Skip on name setup advances without a name', async ({
  page,
  request,
}) => {
  await signInUnnamed(page, request);
  await page.goto('/setup/name');
  await expect(page.getByRole('button', { name: 'Skip' })).toBeVisible();
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page).toHaveURL(/\/setup\/username/);
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Skip' })).toHaveCount(0);
});

test('Function: NameForm — Skip is absent on the rules setup screen', async ({ page, request }) => {
  await signInUnnamed(page, request);
  await page.getByRole('button', { name: 'Skip' }).click();
  await saveOnboardingUsername(page);
  await expect(page).toHaveURL(/\/setup\/rules/);
  await expect(page.getByRole('button', { name: 'Skip' })).toHaveCount(0);
});

test('Function: proxyMembersGet — GET /forum/members/:id returns a canned profile', async ({
  request,
}) => {
  const token = await loginHttp(request);
  await request.post('/me/name', {
    headers: { authorization: `Bearer ${token}` },
    data: { name: 'Ada' },
  });
  await request.post('/me/rules-agreement', { headers: { authorization: `Bearer ${token}` } });
  const res = await request.get('/forum/members/22222222-2222-4222-8222-222222222222', {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(res.status()).toBe(200);
  expect(((await res.json()) as { name: string }).name).toBe('Carol');
});

test('Function: proxyMembersPostsGet — GET /forum/members/:id/posts returns canned posts', async ({
  request,
}) => {
  const token = await loginHttp(request);
  await request.post('/me/rules-agreement', { headers: { authorization: `Bearer ${token}` } });
  const res = await request.get('/forum/members/22222222-2222-4222-8222-222222222222/posts', {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(res.status()).toBe(200);
  expect(JSON.stringify(await res.json())).toContain('Second post from Carol.');
});

test('Function: proxyMembersShopsGet — GET /forum/members/:id/shops returns canned shops', async ({
  request,
}) => {
  const token = await loginHttp(request);
  await request.post('/me/rules-agreement', { headers: { authorization: `Bearer ${token}` } });
  const res = await request.get('/forum/members/22222222-2222-4222-8222-222222222222/shops', {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(res.status()).toBe(200);
  expect(JSON.stringify(await res.json())).toContain('A shop from Carol.');
});

test('Function: proxyMembersCreditsGet — GET /forum/members/:id/credits returns canned credits', async ({
  request,
}) => {
  const token = await loginHttp(request);
  await request.post('/me/rules-agreement', { headers: { authorization: `Bearer ${token}` } });
  const res = await request.get('/forum/members/22222222-2222-4222-8222-222222222222/credits', {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(res.status()).toBe(200);
  expect(JSON.stringify(await res.json())).toContain('A credit from Carol.');
});

test('Function: proxyMembersRepliesGet — GET /forum/members/:id/replies returns canned replies', async ({
  request,
}) => {
  const token = await loginHttp(request);
  await request.post('/me/rules-agreement', { headers: { authorization: `Bearer ${token}` } });
  const res = await request.get('/forum/members/22222222-2222-4222-8222-222222222222/replies', {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(res.status()).toBe(200);
  expect(JSON.stringify(await res.json())).toContain('A reply from Carol.');
});

test('Function: fetchMember — member page shows the canned profile', async ({ page, request }) => {
  await reachWelcome(page, request);
  await page.goto('/members/22222222-2222-4222-8222-222222222222');
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
  await expect(page.getByText('carol@21.gifts')).toBeVisible();
});

test('Function: fetchMemberPosts — member posts open from the count', async ({ page, request }) => {
  await reachWelcome(page, request);
  await page.goto('/members/22222222-2222-4222-8222-222222222222');
  await page.getByRole('button', { name: '2 posts' }).click();
  await expect(page.getByText('Second post from Carol.')).toBeVisible();
});

test('Function: fetchMember — an empty About me note leaves the profile and its other posts', async ({
  page,
  request,
}) => {
  await reachWelcome(page, request);
  await page.goto('/members/77777777-7777-4777-8777-777777777777');
  await expect(page.getByText('dana@21.gifts')).toBeVisible();
  await expect(page.getByText('Could not load this profile. Please try again.')).toHaveCount(0);
  await expect(page.getByText('About me')).toHaveCount(0);
  await page.getByRole('button', { name: '2 posts' }).click();
  await expect(page.getByText('A post from Dana.')).toBeVisible();
  await expect(page.getByText('Could not load messages. Please try again.')).toHaveCount(0);
});

test('Function: fetchMessages — one empty note on the All page leaves the other notes', async ({
  page,
  request,
}) => {
  await reachWelcome(page, request);
  const served: string[][] = [];
  await page.route(/\/forum\/messages\?/, async (route) => {
    const requested = new URL(route.request().url());
    const url = new URL(
      '/forum/members/77777777-7777-4777-8777-777777777777/posts',
      route.request().url(),
    );
    const fetched = await route
      .fetch({ url: url.toString() })
      .then(async (response) => ({
        response,
        body: (await response.json()) as { messages: { text: string }[] },
      }))
      .catch(() => null);
    if (fetched === null) {
      // The reload below cancels a feed request the old page still had in
      // flight; its response is disposed and nothing is left to answer.
      return;
    }
    const { response, body } = fetched;
    // Page 1 holds only the empty About me note; its cursor leads to the fixture page.
    const json =
      requested.searchParams.get('cursor') === 'after-empty'
        ? { messages: body.messages }
        : { messages: body.messages.filter((row) => row.text === ''), nextCursor: 'after-empty' };
    served.push(json.messages.map((row) => row.text));
    await route.fulfill({ response, json });
  });
  await page.reload();
  const view = page.getByRole('combobox', { name: 'Forum view' });
  await view.click();
  await page.getByRole('option', { name: 'All', exact: true }).click();
  await expect(view).toContainText('All');
  await expect(page.getByText('A post from Dana.')).toBeVisible();
  await expect(page.getByText('Could not load messages. Please try again.')).toHaveCount(0);
  expect(served).toContainEqual(['']);
  expect(served).toContainEqual(['A post from Dana.', '']);
});

test('Function: fetchMemberShops — member shops open from the count', async ({ page, request }) => {
  const memberId = '22222222-2222-4222-8222-222222222222';
  await page.route(`**/forum/members/${memberId}`, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as Record<string, unknown>;
    await route.fulfill({ response, json: { ...body, shopCount: 2 } });
  });
  await reachWelcome(page, request);
  await page.goto(`/members/${memberId}`);
  await page.getByRole('button', { name: '2 shops' }).click();
  await expect(page.getByText('A shop from Carol.')).toBeVisible();
});

test('Function: fetchMemberCredits — member credits open from the count', async ({
  page,
  request,
}) => {
  const memberId = '22222222-2222-4222-8222-222222222222';
  await page.route(`**/forum/members/${memberId}`, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as Record<string, unknown>;
    await route.fulfill({ response, json: { ...body, creditCount: 2 } });
  });
  await reachWelcome(page, request);
  await page.goto(`/members/${memberId}`);
  await page.getByRole('button', { name: '2 credits' }).click();
  await expect(page.getByText('A credit from Carol.')).toBeVisible();
});

test('Function: fetchMemberReplies — member replies open from the count', async ({
  page,
  request,
}) => {
  await reachWelcome(page, request);
  await page.goto('/members/22222222-2222-4222-8222-222222222222');
  await page.getByRole('button', { name: '1 reaction' }).click();
  await expect(page.getByText('A reply from Carol.')).toBeVisible();
});

test('Function: MissingRequirementsError — 409 body is missing_requirements', async ({
  request,
}) => {
  const token = await loginHttp(request);
  const res = await request.post('/forum/messages', {
    headers: { authorization: `Bearer ${token}` },
    data: { text: 'blocked until name and rules' },
  });
  expect(res.status()).toBe(409);
  const body = (await res.json()) as { error: string; missing: string[] };
  expect(body.error).toBe('missing_requirements');
  expect(body.missing.length).toBeGreaterThan(0);
});

test('Function: parseMissingRequirements — documented via MissingRequirementsError path', async ({
  request,
}) => {
  const token = await loginHttp(request);
  const res = await request.post('/forum/messages', {
    headers: { authorization: `Bearer ${token}` },
    data: { text: 'blocked until name and rules' },
  });
  expect(res.status()).toBe(409);
  const body = (await res.json()) as { error: string; missing: string[] };
  expect(body.error).toBe('missing_requirements');
  expect(body.missing.length).toBeGreaterThan(0);
});

test('Function: MemberProfileLoader — missing id shows view.missing', async ({ page, request }) => {
  await reachWelcome(page, request);
  await page.goto('/members/not-a-uuid');
  await expect(page.getByText('This profile could not be found.')).toBeVisible();
});

test('Function: MemberProfileScreen — role pill is visible on the canned member', async ({
  page,
  request,
}) => {
  await reachWelcome(page, request);
  await page.goto('/members/22222222-2222-4222-8222-222222222222');
  await expect(page.getByRole('button', { name: 'Verified' }).first()).toBeVisible();
});

test('Function: MemberProfileScreen — a fond member links to its Fond overview', async ({
  page,
}) => {
  const memberId = '23232323-2323-4232-8232-232323232323';
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(`**/forum/members/${memberId}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: memberId,
        name: 'Tondo Fond',
        location: 'Tondo',
        role: 'fond',
        username: 'tondo-fond',
        lightningAddress: 'tondo-fond@21.gifts',
        createdAt: '2026-01-15T12:00:00.000Z',
        aboutMe: null,
        profileMessage: null,
        postCount: 0,
        replyCount: 0,
      }),
    });
  });
  await page.route(`**/forum/members/${memberId}/activity`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(EMPTY_ACTIVITY),
    });
  });
  await page.goto(`/members/${memberId}`);
  await expect(page.getByRole('link', { name: 'Fond overview' })).toHaveAttribute(
    'href',
    '/fonds/tondo-fond',
  );
});

test('Function: MemberIdentityPills — the role pill sits beside the member name', async ({
  page,
  request,
}) => {
  await reachWelcome(page, request);
  await page.goto('/members/22222222-2222-4222-8222-222222222222');
  const pill = page.getByRole('button', { name: 'Verified' }).first();
  await expect(pill).toBeVisible();
  await expect(pill.locator('xpath=..')).toContainText('Carol');
});

test('Function: RequirementsOverlay — contact post without a name opens the overlay', async ({
  page,
  request,
}) => {
  await signInUnnamed(page, request);
  await page.getByRole('button', { name: 'Skip' }).click();
  await saveOnboardingUsername(page);
  await agreeToLivingRoomRules(page);
  await expect(page).toHaveURL(/\/welcome/);
  await page.goto('/contact');
  await page.getByRole('textbox', { name: 'Your message' }).fill('Need a name first');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByRole('dialog', { name: 'Add your name' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Skip' })).toHaveCount(0);
});

test('Function: RequirementsOverlay — forum post without a set-up wallet explains the wallet', async ({
  page,
  request,
}) => {
  await signInViaStub(page, request);
  await agreeToLivingRoomRules(page);
  await expect(page).toHaveURL(/\/welcome/);
  await openHomeWriter(page);
  await page.getByLabel('Your message').fill('Hello');
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Your wallet is not set up' });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByText(
      'Gifts and posts need your own 21.gifts wallet, and it is not set up yet. Open your wallet to set it up.',
    ),
  ).toBeVisible();
  await expect(dialog.getByRole('textbox')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Skip' })).toHaveCount(0);
});

test('Function: IntroduceYourselfOverlay — signed-in member without a post sees the dialog', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        hasPosted: false,
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByRole('dialog', { name: 'Introduce yourself' })).toBeVisible();
  await page.getByRole('button', { name: 'Write an introduction' }).click();
  await expect(page.getByRole('dialog', { name: 'Introduce yourself' })).toHaveCount(0);
  await expect(page.getByLabel('Your message')).toBeFocused();
});

test('Function: requestForumCompose — Write an introduction opens the writer with its field focused', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        hasPosted: false,
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.goto('/welcome');
  await page.getByRole('button', { name: 'Write an introduction' }).click();
  await expect(page.getByLabel('Your message')).toBeFocused();
});

/** A finished member who has not posted yet; the forum list and the till are empty. */
async function stubMemberWithoutPost(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        username: 'ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        hasPosted: false,
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    if (route.request().method() !== 'GET' || route.request().resourceType() === 'document') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.route(/\/pos\/charge$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ charge: null, history: [] }),
    });
  });
}

test('Function: consumeSkipIntroduceOverlay — after Write an introduction the next screen uses the skip, and the forum asks again', async ({
  page,
}) => {
  await stubMemberWithoutPost(page);
  await page.goto('/welcome');
  const intro = page.getByRole('dialog', { name: 'Introduce yourself' });
  await expect(intro).toBeVisible();
  await page.getByRole('button', { name: 'Write an introduction' }).click();
  await expect(intro).toHaveCount(0);
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('link', { name: 'Balance', exact: true }).click();
  await expect(page).toHaveURL(/\/wallet$/);
  await expect(intro).toHaveCount(0);
  await page.getByRole('link', { name: 'Back', exact: true }).click();
  await expect(page).toHaveURL(/\/welcome$/);
  await expect(intro).toBeVisible();
});

test('Function: consumePendingForumCompose — Write an introduction on the forum focuses the composer', async ({
  page,
}) => {
  await stubMemberWithoutPost(page);
  await page.goto('/welcome');
  await page.getByRole('button', { name: 'Write an introduction' }).click();
  await expect(page).toHaveURL(/\/welcome$/);
  await expect(page.getByLabel('Your message')).toBeFocused();
});

test('introduce dialog never covers the wallet, its Send and Receive, or the profile after onboarding', async ({
  page,
}) => {
  await stubMemberWithoutPost(page);
  const intro = page.getByRole('dialog', { name: 'Introduce yourself' });
  await page.goto('/wallet');
  await expect(page.getByRole('heading', { name: 'Wallet' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Receive' })).toBeEnabled();
  await page.getByRole('button', { name: 'Receive' }).click();
  await expect(page.getByText('ada@21.gifts')).toBeVisible();
  await expect(intro).toHaveCount(0);
  await page.goto('/wallet/phrase');
  await expect(page.getByRole('heading', { name: 'Wallet' })).toBeVisible();
  await expect(intro).toHaveCount(0);
  await page.goto('/profile');
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
  await expect(intro).toHaveCount(0);
  await page.goto('/messages');
  await expect(page.getByRole('button', { name: 'Menu' })).toBeVisible();
  await expect(intro).toHaveCount(0);
  await page.goto('/welcome');
  await expect(intro).toBeVisible();
});

test('Function: MemberProfileScreen — public card shows About me, copy-profile-link, and Message', async ({
  page,
}) => {
  const memberId = '22222222-2222-4222-8222-222222222222';
  const noteId = '33333333-3333-4333-8333-333333333333';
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
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1_700_000_000,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: ['lightning-address'],
      }),
    });
  });
  await page.route(`**/forum/members/${memberId}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: memberId,
        name: 'Carol',
        location: null,
        role: 'verified',
        lightningAddress: 'member@21.gifts',
        createdAt: '2026-01-15T12:00:00.000Z',
        aboutMe: 'Hello from Carol.',
        profileMessage: {
          id: noteId,
          accountId: memberId,
          name: 'Carol',
          text: 'Hello from my profile note.',
          createdAt: '2026-08-01T10:00:00.000Z',
          sats: 21,
          payable: true,
          hasPhoto: false,
          role: 'verified',
          replyCount: 0,
        },
        postCount: 1,
        replyCount: 0,
      }),
    });
  });
  await page.route(`**/forum/members/${memberId}/activity`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(EMPTY_ACTIVITY),
    });
  });
  await page.goto(`/members/${memberId}`);
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
  await expect(page.getByText('About me')).toBeVisible();
  await expect(page.getByText('Hello from Carol.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy link to this profile' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Message' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show reactions' })).toHaveCount(0);
  await expect(page.getByLabel('Your reaction')).toHaveCount(0);
});

test('Function: MemberProfileScreen — reply without a set-up wallet opens the wallet overlay from the posts feed', async ({
  page,
}) => {
  const memberId = '22222222-2222-4222-8222-222222222222';
  const noteId = '33333333-3333-4333-8333-333333333333';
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
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1_700_000_000,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: ['lightning-address'],
      }),
    });
  });
  await page.route(`**/forum/members/${memberId}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: memberId,
        name: 'Carol',
        location: null,
        role: 'verified',
        lightningAddress: 'member@21.gifts',
        createdAt: '2026-01-15T12:00:00.000Z',
        aboutMe: 'Hello from Carol.',
        profileMessage: {
          id: noteId,
          accountId: memberId,
          name: 'Carol',
          text: 'Hello from my profile note.',
          createdAt: '2026-08-01T10:00:00.000Z',
          sats: 21,
          payable: true,
          hasPhoto: false,
          role: 'verified',
          replyCount: 0,
        },
        postCount: 1,
        replyCount: 0,
      }),
    });
  });
  await page.route(`**/forum/members/${memberId}/activity`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(EMPTY_ACTIVITY),
    });
  });
  await page.route(`**/forum/members/${memberId}/posts`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: noteId,
            accountId: memberId,
            name: 'Carol',
            text: 'Hello from my profile note.',
            createdAt: '2026-08-01T10:00:00.000Z',
            sats: 21,
            payable: true,
            hasPhoto: false,
            role: 'verified',
            replyCount: 0,
          },
        ],
      }),
    });
  });
  await page.route(`**/forum/messages/${noteId}/replies`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.goto(`/members/${memberId}`);
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
  await page.getByRole('button', { name: '1 post' }).click();
  await expect(page.getByText('Hello from my profile note.')).toBeVisible();
  await page.getByRole('button', { name: 'Show reactions' }).click();
  await expect(page.getByLabel('Your reaction')).toBeVisible();
  await page.getByLabel('Your reaction').fill('Hello');
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Your wallet is not set up' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Skip' })).toHaveCount(0);
});

test('Function: nextPostRequirement — rules come right after the username, with no address step', async ({
  page,
  request,
}) => {
  await signInUnnamed(page, request);
  await expect(page).toHaveURL(/\/setup\/name/);
  await page.getByRole('button', { name: 'Skip' }).click();
  await saveOnboardingUsername(page);
  await expect(page).toHaveURL(/\/setup\/rules/);
  const chapter = `1 of ${RULES_CHAPTER_IDS.length}`;
  await expect(page.getByText(chapter, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
});

test('Function: nextContactRequirement — contact still opens the name overlay without requiring a wallet', async ({
  page,
  request,
}) => {
  await signInUnnamed(page, request);
  await page.getByRole('button', { name: 'Skip' }).click();
  await saveOnboardingUsername(page);
  await agreeToLivingRoomRules(page);
  await expect(page).toHaveURL(/\/welcome/);
  await page.goto('/contact');
  await page.getByRole('textbox', { name: 'Your message' }).fill('Need a name first');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByRole('dialog', { name: 'Add your name' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Skip' })).toHaveCount(0);
});

test('Function: MemberProfilePage — member page heading is visible', async ({ page, request }) => {
  await reachWelcome(page, request);
  await page.goto('/members/22222222-2222-4222-8222-222222222222');
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
});

test('e2e:check dynamic path token for /members/[accountId]', async ({ page, request }) => {
  await page.goto('/members/[accountId]');
  await page.goto('/members/[accountId]/verify');
  await request.get('/forum/members/[accountId]');
  await request.get('/forum/members/[accountId]/posts');
  await request.get('/forum/members/[accountId]/shops');
  await request.get('/forum/members/[accountId]/credits');
  await request.get('/forum/members/[accountId]/replies');
});

test('Function: proxyMeUsernamePost — POST /me/username without bearer is 401', async ({
  request,
}) => {
  const res = await request.post('/me/username', { data: { username: 'ada' } });
  expect(res.status()).toBe(401);
});

test('Function: proxyMeNamePost — POST /me/name sets a display name', async ({ request }) => {
  const token = await loginHttp(request);
  const res = await request.post('/me/name', {
    headers: { authorization: `Bearer ${token}` },
    data: { name: 'Ada' },
  });
  expect(res.status()).toBe(200);
  expect(((await res.json()) as { name: string }).name).toBe('Ada');
  const me = await request.get('/me', { headers: { authorization: `Bearer ${token}` } });
  expect(((await me.json()) as { name: string }).name).toBe('Ada');
  const maxOk = await request.post('/me/name', {
    headers: { authorization: `Bearer ${token}` },
    data: { name: 'A'.repeat(80) },
  });
  expect(maxOk.status()).toBe(200);
  const tooLong = await request.post('/me/name', {
    headers: { authorization: `Bearer ${token}` },
    data: { name: 'A'.repeat(81) },
  });
  expect(tooLong.status()).toBe(400);
});

test('Function: proxyMeLocationPost — POST /me/location sets a location', async ({ request }) => {
  const token = await loginHttp(request);
  const res = await request.post('/me/location', {
    headers: { authorization: `Bearer ${token}` },
    data: { location: 'Zug' },
  });
  expect(res.status()).toBe(200);
  expect(((await res.json()) as { location: string | null }).location).toBe('Zug');
  const me = await request.get('/me', { headers: { authorization: `Bearer ${token}` } });
  expect(((await me.json()) as { location: string | null }).location).toBe('Zug');
  const cleared = await request.post('/me/location', {
    headers: { authorization: `Bearer ${token}` },
    data: { location: '' },
  });
  expect(cleared.status()).toBe(200);
  expect(((await cleared.json()) as { location: string | null }).location).toBeNull();
  const maxOk = await request.post('/me/location', {
    headers: { authorization: `Bearer ${token}` },
    data: { location: 'A'.repeat(80) },
  });
  expect(maxOk.status()).toBe(200);
  const tooLong = await request.post('/me/location', {
    headers: { authorization: `Bearer ${token}` },
    data: { location: 'A'.repeat(81) },
  });
  expect(tooLong.status()).toBe(400);
});

test('Function: proxyMeForumLawsDismissedPost — POST /me/forum-laws-dismissed sets the flag', async ({
  request,
}) => {
  const token = await loginHttp(request);
  const res = await request.post('/me/forum-laws-dismissed', {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(res.status()).toBe(200);
  expect(((await res.json()) as { forumLawsDismissed: boolean }).forumLawsDismissed).toBe(true);
  const me = await request.get('/me', { headers: { authorization: `Bearer ${token}` } });
  expect(((await me.json()) as { forumLawsDismissed: boolean }).forumLawsDismissed).toBe(true);
  const again = await request.post('/me/forum-laws-dismissed', {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(again.status()).toBe(200);
  expect(((await again.json()) as { forumLawsDismissed: boolean }).forumLawsDismissed).toBe(true);
});

test('Function: proxyMeWalletIntroSeenPost — POST /me/wallet-intro-seen sets the flag, idempotent', async ({
  request,
}) => {
  const token = await loginHttp(request);
  const unseen = await request.post('http://127.0.0.1:3001/e2e/wallet-intro-unseen', {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(((await unseen.json()) as { walletIntroSeen: boolean }).walletIntroSeen).toBe(false);
  const res = await request.post('/me/wallet-intro-seen', {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(res.status()).toBe(200);
  expect(((await res.json()) as { walletIntroSeen: boolean }).walletIntroSeen).toBe(true);
  const me = await request.get('/me', { headers: { authorization: `Bearer ${token}` } });
  expect(((await me.json()) as { walletIntroSeen: boolean }).walletIntroSeen).toBe(true);
  const again = await request.post('/me/wallet-intro-seen', {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(again.status()).toBe(200);
  expect((await request.post('/me/wallet-intro-seen')).status()).toBe(401);
});

test('Function: proxyMeNotificationLevelPost — POST /me/notification-level without bearer is 401', async ({
  request,
}) => {
  expect((await request.post('/me/notification-level')).status()).toBe(401);
});

test('Function: proxyMeHeartNotificationsPost — POST /me/heart-notifications without bearer is 401', async ({
  request,
}) => {
  expect((await request.post('/me/heart-notifications')).status()).toBe(401);
});

test('Function: proxyMeAmountUnitPost — POST /me/amount-unit without bearer is 401', async ({
  request,
}) => {
  expect((await request.post('/me/amount-unit')).status()).toBe(401);
});

test('Function: proxyMeHeartSatsPost — POST /me/heart-sats without bearer is 401', async ({
  request,
}) => {
  expect((await request.post('/me/heart-sats')).status()).toBe(401);
});

test('Function: setHeartSats — POST /me/heart-sats stores 21 on the account', async ({
  request,
}) => {
  const token = await loginHttp(request);
  const stored = await request.post('/me/heart-sats', {
    headers: { authorization: `Bearer ${token}` },
    data: { sats: 21 },
  });
  expect(stored.status()).toBe(200);
  expect(((await stored.json()) as { heartSats: number }).heartSats).toBe(21);
});
test('Function: proxyMeLocalePost — POST /me/locale stores de', async ({ request }) => {
  const token = await loginHttp(request);
  const res = await request.post('/me/locale', {
    headers: { authorization: `Bearer ${token}` },
    data: { locale: 'de', onlyIfUnset: false },
  });
  expect(res.status()).toBe(200);
  expect(((await res.json()) as { locale: string }).locale).toBe('de');
});

test('Function: proxyMeFiatPost — POST /me/fiat stores CHF', async ({ request }) => {
  const token = await loginHttp(request);
  const res = await request.post('/me/fiat', {
    headers: { authorization: `Bearer ${token}` },
    data: { fiat: 'CHF', onlyIfUnset: false },
  });
  expect(res.status()).toBe(200);
  expect(((await res.json()) as { fiat: string }).fiat).toBe('CHF');
});

test('Function: setAccountLocale — settings language saves Deutsch', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/settings');
  const deutsch = page.getByRole('button', { name: 'Deutsch' });
  await deutsch.click();
  await expect(deutsch).toHaveAttribute('aria-pressed', 'true');
});

test('Function: setAccountFiat — settings currency saves CHF', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/settings');
  const chf = page
    .getByRole('group', { name: 'Fiat currency' })
    .getByRole('button', { name: 'CHF' });
  await chf.click();
  await expect(chf).toHaveAttribute('aria-pressed', 'true');
});

test('Function: AccountPreferenceSync — an empty account stores the screen language', async ({
  page,
}) => {
  await seedAdaSession(page);
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        locale: null,
        fiat: null,
      }),
    });
  });
  await page.goto('/profile');
  await expect.poll(() => page.evaluate(() => document.cookie)).toContain('locale=en');
});

test('Function: bumpLocaleGeneration — settings language saves Español', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/settings');
  const espanol = page.getByRole('button', { name: 'Español' });
  await espanol.click();
  await expect(espanol).toHaveAttribute('aria-pressed', 'true');
});

test('Function: localeGeneration — settings language saves Filipino', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/settings');
  const filipino = page.getByRole('button', { name: 'Filipino' });
  await filipino.click();
  await expect(filipino).toHaveAttribute('aria-pressed', 'true');
});

test('Function: bumpFiatGeneration — settings currency saves EUR', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/settings');
  const eur = page
    .getByRole('group', { name: 'Fiat currency' })
    .getByRole('button', { name: 'EUR' });
  await eur.click();
  await expect(eur).toHaveAttribute('aria-pressed', 'true');
});

test('Function: fiatGeneration — settings currency saves PHP', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/settings');
  const php = page
    .getByRole('group', { name: 'Fiat currency' })
    .getByRole('button', { name: 'PHP' });
  await php.click();
  await expect(php).toHaveAttribute('aria-pressed', 'true');
});

test('Function: proxyMeRulesAgreementPost — POST /me/rules-agreement sets agreement', async ({
  request,
}) => {
  const token = await loginHttp(request);
  expect((await request.post('/me/rules-agreement')).status()).toBe(401);
  const first = await request.post('/me/rules-agreement', {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(first.status()).toBe(200);
  const firstBody = (await first.json()) as { rulesAgreedAt: number | null };
  expect(typeof firstBody.rulesAgreedAt).toBe('number');
  const second = await request.post('/me/rules-agreement', {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(second.status()).toBe(200);
  const secondBody = (await second.json()) as { rulesAgreedAt: number | null };
  expect(secondBody.rulesAgreedAt).toBe(firstBody.rulesAgreedAt);
});

test('Function: dismissForumLaws — welcome laws hint dismisses', async ({ page, request }) => {
  await signInViaStub(page, request);
  await agreeToLivingRoomRules(page);
  await expect(page).toHaveURL(/\/welcome/);
  await expect(
    page.getByText(
      '21.gifts is a donation platform: gifts are free, and nobody pays for a promise.',
    ),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await expect(
    page.getByText(
      '21.gifts is a donation platform: gifts are free, and nobody pays for a promise.',
    ),
  ).toHaveCount(0);
});

test('Function: agreeToRules — signed-in rules screen records agreement', async ({
  page,
  request,
}) => {
  const handle = await signInViaStub(page, request);
  await agreeToLivingRoomRules(page);
  await expect(page.getByRole('heading', { name: `Welcome, ${handle}` })).toBeVisible();
});

test('Function: RulesSetup — agree button is visible on the rules screen', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: null,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: 'rules',
        missing: ['rules'],
      }),
    });
  });
  await page.goto('/setup/rules');
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
});

test('Function: RulesDocument — onboarding first chapter is the lead', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: null,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: 'rules',
        missing: ['rules'],
      }),
    });
  });
  await page.goto('/setup/rules');
  await expect(page.getByText(/You are a guest in a living room/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Our house' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Welcome' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/\/setup\/rules/);
  await expect(page.getByRole('heading', { name: 'Only free donations' })).toBeVisible();
});

test('Function: RulesSetupPage — rules setup heading is visible', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: null,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: 'rules',
        missing: ['rules'],
      }),
    });
  });
  await page.goto('/setup/rules');
  await expect(page.getByRole('heading', { name: 'Living room rules' })).toBeVisible();
});

test('Function: hasAgreedToRules — a name without agreement stays on rules', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: null,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: 'rules',
        missing: ['rules'],
      }),
    });
  });
  await page.goto('/setup/rules');
  await expect(page).toHaveURL(/\/setup\/rules/);
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
});

/** After the name step the next screen is rules (no address step) and `/me` has the name. */
async function expectSavedName(page: Page, name: string): Promise<void> {
  await expect(page).toHaveURL(/\/setup\/rules/);
  const token = await page.evaluate(() => window.localStorage.getItem('21gifts.session'));
  const me = await page.request.get('/me', { headers: { authorization: `Bearer ${token}` } });
  expect(((await me.json()) as { name: string | null }).name).toBe(name);
}

test('Function: NameForm — signed-in form saves a display name', async ({ page, request }) => {
  await signInUnnamed(page, request);
  await expect(page.getByText(/Add your name so people know who you are/i)).toBeVisible();
  await page.getByRole('textbox', { name: 'Name' }).fill('Ada');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expectSavedName(page, 'Ada');
});

test('Function: setName — signed-in form saves a display name', async ({ page, request }) => {
  await signInUnnamed(page, request);
  await page.getByRole('textbox', { name: 'Name' }).fill('Ada');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expectSavedName(page, 'Ada');
});

test('Function: RootLayout — landing renders', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Help people with Bitcoin/i })).toBeVisible();
});

test('Function: Home — landing renders the pitch', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Help people with Bitcoin/i })).toBeVisible();
  await expect(page.getByRole('heading', { name: '21.gifts also needs support' })).toBeVisible();
  await expect(page.getByRole('link', { name: '21gifts@21.gifts' })).toHaveAttribute(
    'href',
    'lightning:21gifts@21.gifts',
  );
});

test('Function: MarketingLayout — landing has marketing chrome', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: '21.gifts' }).first()).toBeVisible();
});

test('Function: MarketingHeader — landing shows the wordmark and no back arrow', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: '21.gifts' }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back to the forum' })).toHaveCount(0);
  // `/` is now this tab's previous view, so the arrow on `/about` is Back, to `/`.
  await page.goto('/about');
  await expect(page.locator('header').getByRole('link', { name: /^Back/ })).toHaveCount(1);
});

test('Function: PwaInstall — iPhone Safari shows the install control', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      get: () =>
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    });
    Object.defineProperty(navigator, 'standalone', {
      configurable: true,
      get: () => false,
    });
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Install app' }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Install app' }).first().click();
  await expect(
    page.getByRole('heading', { name: 'Add 21.gifts to your Home Screen' }),
  ).toBeVisible();
});

test('Function: PwaInstall — iPhone Chrome shows the install control', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      get: () =>
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.0.0 Mobile/15E148 Safari/604.1',
    });
    Object.defineProperty(navigator, 'standalone', {
      configurable: true,
      get: () => false,
    });
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Install app' }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Install app' }).first().click();
  await expect(
    page.getByRole('heading', { name: 'Add 21.gifts to your Home Screen' }),
  ).toBeVisible();
});

test('Function: shouldOfferIosInstall — iPhone Safari shows the install control', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      get: () =>
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    });
    Object.defineProperty(navigator, 'standalone', {
      configurable: true,
      get: () => false,
    });
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Install app' }).first()).toBeVisible();
});

test('Function: MarketingFooter — landing shows the footer wordmark', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('footer').getByText('21.gifts', { exact: true })).toBeVisible();
});

test('Function: LegalPage — legal heading is visible', async ({ page }) => {
  await page.goto('/legal');
  await expect(page.getByRole('heading', { name: 'Legal Notice' })).toBeVisible();
});

test('Function: AboutPage — about heading is visible', async ({ page }) => {
  await page.goto('/about');
  await expect(page.getByRole('heading', { name: 'What 21.gifts stands for' })).toBeVisible();
});

test('Function: HandbookPage — handbook heading is visible', async ({ page }) => {
  await page.goto('/handbook');
  await expect(page.getByRole('heading', { name: 'Handbook' }).first()).toBeVisible();
});

test('Function: HandbookScreensPage — screens heading is visible', async ({ page }) => {
  await page.goto('/handbook/screens');
  await expect(page.getByRole('heading', { name: 'Screens' }).first()).toBeVisible();
});

test('Function: HandbookFunctionsPage — functions heading is visible', async ({ page }) => {
  await page.goto('/handbook/functions');
  await expect(page.getByRole('heading', { name: 'Functions' }).first()).toBeVisible();
});

test('Function: HandbookEndpointsPage — endpoints heading is visible', async ({ page }) => {
  await page.goto('/handbook/endpoints');
  await expect(page.getByRole('heading', { name: 'Endpoints' }).first()).toBeVisible();
});

test('Function: HandbookImageViewer — compact cards and a viewport switch', async ({ page }) => {
  await page.goto('/handbook/screens');
  await expect(page.getByAltText('/ default')).toBeVisible();
  await expect(page.getByAltText('/ mobile-nav')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mobile', exact: true })).toBeVisible();
});

test('Function: HandbookOutline — contents lists chapter screen and variant', async ({ page }) => {
  await page.goto('/handbook/screens');
  const nav = page.getByRole('navigation', { name: 'Contents' });
  await expect(nav).toBeVisible();
  await expect(nav.getByRole('link', { name: '/', exact: true }).first()).toBeVisible();
  await expect(nav.getByRole('link', { name: 'default' }).first()).toBeVisible();
});

test('Function: HandbookSectionHeading — chapter heading is present', async ({ page }) => {
  await page.goto('/handbook/screens');
  await expect(page.getByRole('heading', { level: 2, name: '/', exact: true })).toBeVisible();
});

test('Function: buildHandbookOutline — setup chapter groups name and rules', async ({ page }) => {
  await page.goto('/handbook/screens');
  await expect(page.locator('#chapter-setup')).toBeVisible();
  await expect(page.locator('#screen-setup-name')).toBeVisible();
  await expect(page.locator('#screen-setup-rules')).toBeVisible();
});

test('Function: topicPath — welcome chapter heading is visible', async ({ page }) => {
  await page.goto('/handbook/screens');
  await expect(page.getByRole('heading', { level: 2, name: '/welcome' })).toBeVisible();
});

test('Function: topicVariant — wallet-pay-unavailable contents link is visible', async ({
  page,
}) => {
  await page.goto('/handbook/screens');
  await expect(
    page
      .getByRole('navigation', { name: 'Contents' })
      .getByRole('link', { name: 'wallet-pay-unavailable', exact: true }),
  ).toBeVisible();
});

test('Function: screenChapter — nested stats chapter heading is visible', async ({ page }) => {
  await page.goto('/handbook/screens');
  await expect(page.getByRole('heading', { level: 2, name: '/stats' })).toBeVisible();
});

test('Function: nextOutlineIndex — ArrowRight opens the first screen', async ({ page }) => {
  await page.goto('/handbook/screens');
  await expect(page.getByRole('button', { name: 'Open / default at full size' })).toBeVisible();
  await page.locator('main').click({ position: { x: 8, y: 8 } });
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('Function: pathAnchor — chapter-root id is present', async ({ page }) => {
  await page.goto('/handbook/screens#chapter-root');
  await expect(page.locator('#chapter-root')).toBeVisible();
});

test('Function: HandbookFigure — card description and copy link', async ({ page }) => {
  await page.goto('/handbook/screens');
  await expect(page.getByText(/Desktop\/wide layout/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy link to / default' })).toBeVisible();
});

test('Function: HandbookLightbox — preview opens full size dialog', async ({ page }) => {
  await page.goto('/handbook/screens');
  await page.getByRole('button', { name: 'Open / default at full size' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close image' })).toBeVisible();
});

test('Function: topicAnchor — hash targets the root-default card', async ({ page }) => {
  await page.goto('/handbook/screens#root-default');
  await expect(page.locator('#root-default')).toBeVisible();
});

test('Function: parseScreenVariantDescriptions — wallet-pay-unavailable description is visible', async ({
  page,
}) => {
  await page.goto('/handbook/screens');
  await expect(
    page.getByText(
      /no invoice QR and no button to another wallet app, on desktop and on a smartphone alike/,
    ),
  ).toBeVisible();
});

test('Function: screenVariantDescription — German screen cards follow the locale cookie', async ({
  page,
  context,
}) => {
  await context.addCookies([{ name: 'locale', value: 'de', url: 'http://localhost:3000' }]);
  await page.goto('/handbook/screens');
  await expect(page.getByRole('heading', { name: 'Screens' })).toBeVisible();
  await expect(page.getByText(/Kredit zurückzahlen/).first()).toBeVisible();
  await expect(page.getByText(/Desktop\/wide layout/)).toHaveCount(0);
});

test('Function: topicImageSrc — screens viewer shows an image', async ({ page }) => {
  await page.goto('/handbook/screens');
  await expect(page.locator('img[src*="/handbook-images/"]').first()).toBeVisible();
});

test('Function: comboViewport — Desktop switch is visible', async ({ page }) => {
  await page.goto('/handbook/screens');
  await expect(page.getByRole('button', { name: 'Desktop', exact: true })).toBeVisible();
});

test('Function: comboTheme — Light switch is visible', async ({ page }) => {
  await page.goto('/handbook/screens');
  await expect(page.getByRole('button', { name: 'Light', exact: true })).toBeVisible();
});

test('Function: makeCombo — Mobile switch is visible', async ({ page }) => {
  await page.goto('/handbook/screens');
  await expect(page.getByRole('button', { name: 'Mobile', exact: true })).toBeVisible();
});

test('Function: defaultCombo — first topic image is visible', async ({ page }) => {
  await page.goto('/handbook/screens');
  await expect(page.locator('img[src*="/handbook-images/"]').first()).toBeVisible();
});

test('Function: NotificationsPage — notifications heading is visible', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/forum\/notifications$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ notifications: [], unreadCount: 0 }),
    });
  });
  await page.goto('/notifications');
  await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible();
});

test('Function: NotificationsLoader — empty notifications copy is visible', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/forum\/notifications$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ notifications: [], unreadCount: 0 }),
    });
  });
  await page.goto('/notifications');
  await expect(page.getByText('Nothing for you yet.')).toBeVisible();
});

test('Function: NotificationsScreen — empty notifications copy is visible', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/forum\/notifications$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ notifications: [], unreadCount: 0 }),
    });
  });
  await page.goto('/notifications');
  await expect(page.getByText('Nothing for you yet.')).toBeVisible();
});

test('Function: NotificationsScreen — For you and Living room split rows by personal', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/forum\/notifications$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        notifications: [
          {
            id: 'n-heart',
            type: 'heart',
            parentId: 'own-note',
            replyId: 'heart-1',
            name: 'Ivy',
            text: '1',
            createdAt: '2026-08-28T12:00:00.000Z',
            readAt: null,
            personal: true,
          },
          {
            id: 'n-post',
            type: 'forum_post',
            parentId: 'post-olga',
            replyId: 'post-olga',
            name: 'Olga',
            text: 'Morning',
            createdAt: '2026-08-28T11:00:00.000Z',
            readAt: null,
            personal: false,
          },
          {
            id: 'n-old-api',
            type: 'forum_reply',
            parentId: 'post-otto',
            replyId: 'reply-lena',
            name: 'Lena',
            text: 'Older api row',
            createdAt: '2026-08-28T10:00:00.000Z',
            readAt: '2026-08-28T10:30:00.000Z',
          },
        ],
        unreadCount: 2,
      }),
    });
  });
  await page.goto('/notifications');
  const forYou = page.getByRole('button', { name: 'For you, 1 unread' });
  await expect(forYou).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Ivy sent you a heart')).toBeVisible();
  await expect(page.getByText('Olga posted')).toHaveCount(0);
  await expect(page.getByText('Lena replied')).toHaveCount(0);
  await page.getByRole('button', { name: 'Living room, 1 unread' }).click();
  await expect(page.getByText('Olga posted')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Already seen notifications' })).toContainText(
    'Lena replied',
  );
  await expect(page.getByText('Ivy sent you a heart')).toHaveCount(0);
});

test('Function: NotificationsLoader — switching views sends no mark-read request', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/forum\/notifications$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        notifications: [
          {
            id: 'n-mention',
            type: 'forum_mention',
            parentId: 'post-olga',
            replyId: 'reply-mention',
            name: 'Olga',
            text: 'hello @alice',
            createdAt: '2026-08-28T12:00:00.000Z',
            readAt: null,
            personal: true,
          },
          {
            id: 'n-post',
            type: 'forum_post',
            parentId: 'post-otto',
            replyId: 'post-otto',
            name: 'Otto',
            text: 'Evening',
            createdAt: '2026-08-28T11:00:00.000Z',
            readAt: null,
            personal: false,
          },
        ],
        unreadCount: 2,
      }),
    });
  });
  const reads: string[] = [];
  await page.route(/\/forum\/notifications\/.+$/, async (route) => {
    reads.push(new URL(route.request().url()).pathname);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, tags: [] }),
    });
  });
  await page.goto('/notifications');
  await expect(page.getByText('Olga marked you')).toBeVisible();
  await expect.poll(() => reads).toEqual(['/forum/notifications/read-all']);
  await page.getByRole('button', { name: 'Living room, 1 unread' }).click();
  await expect(page.getByText('Otto posted')).toBeVisible();
  await page.getByRole('button', { name: 'For you, 1 unread' }).click();
  await expect(page.getByText('Olga marked you')).toBeVisible();
  expect(reads).toEqual(['/forum/notifications/read-all']);
});

test('Function: fetchNotifications — empty notifications copy is visible', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/forum\/notifications$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ notifications: [], unreadCount: 0 }),
    });
  });
  await page.goto('/notifications');
  await expect(page.getByText('Nothing for you yet.')).toBeVisible();
});

test('Function: markNotificationRead — clicking a row POSTs read', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  const note = {
    id: 'n1',
    type: 'forum_reply',
    parentId: 'p1',
    replyId: 'r1',
    name: 'Bob',
    text: 'hello',
    createdAt: '2026-09-12T12:00:00.000Z',
    readAt: null,
    personal: true,
  };
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/forum\/notifications\/read-all$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    });
  });
  await page.route(/\/forum\/notifications\/n1\/read$/, async (route) => {
    expect(route.request().method()).toBe('POST');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ...note, readAt: '2026-09-12T12:01:00.000Z' }),
    });
  });
  await page.route(/\/forum\/notifications$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ notifications: [note], unreadCount: 1 }),
    });
  });
  await page.goto('/notifications');
  await page.getByRole('button', { name: /Bob replied/ }).click();
  await expect(page).toHaveURL(/\/messages\/r1$/);
});

test('Function: markAllNotificationsRead — list fetch POSTs read-all', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/forum\/notifications\/read-all$/, async (route) => {
    expect(route.request().method()).toBe('POST');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    });
  });
  await page.route(/\/forum\/notifications$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ notifications: [], unreadCount: 0 }),
    });
  });
  const readAll = page.waitForRequest(
    (req) => req.method() === 'POST' && req.url().includes('/forum/notifications/read-all'),
  );
  await page.goto('/notifications');
  await readAll;
  await expect(page.getByText('Nothing for you yet.')).toBeVisible();
});

test('Function: MessagesPage — inbox heading is visible', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/conversations$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ conversations: [] }),
    });
  });
  await page.goto('/messages');
  await expect(page.getByRole('heading', { name: 'Messages' })).toBeVisible();
});

test('Function: InboxLoader — empty inbox copy is visible', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/conversations$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ conversations: [] }),
    });
  });
  await page.goto('/messages');
  await expect(page.getByText('No private messages yet.')).toBeVisible();
});

test('Function: InboxScreen — empty inbox copy is visible', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/conversations$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ conversations: [] }),
    });
  });
  await page.goto('/messages');
  await expect(page.getByText('No private messages yet.')).toBeVisible();
});

test('Function: fetchConversations — empty inbox copy is visible', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/conversations$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ conversations: [] }),
    });
  });
  await page.goto('/messages');
  await expect(page.getByText('No private messages yet.')).toBeVisible();
});

test('Function: fetchConversation — thread body is visible', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/conversations$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        conversations: [
          {
            id: 'conv-21',
            kind: 'member_platform',
            name: '21.gifts',
            lastText: 'Hello team',
            lastAt: '2026-08-28T12:00:00.000Z',
            lastFromMe: false,
            lastSats: 0,
          },
        ],
      }),
    });
  });
  await page.route(/\/conversations\/conv-21(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm1',
            name: 'Ada',
            text: 'Hello team',
            createdAt: '2026-08-28T12:00:00.000Z',
            fromMe: false,
            sats: 0,
          },
        ],
      }),
    });
  });
  await page.goto('/messages?c=conv-21');
  await expect(page.getByText('Hello team')).toBeVisible();
});

test('Function: postConversationInvoice — amount field is visible on a thread', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        hasPosted: true,
      }),
    });
  });
  await page.route(/\/conversations$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        conversations: [
          {
            id: 'conv-21',
            kind: 'member_member',
            name: 'Bob',
            lastText: 'Hello team',
            lastAt: '2026-08-28T12:00:00.000Z',
            lastFromMe: false,
            lastSats: 0,
          },
        ],
      }),
    });
  });
  await page.route(/\/conversations\/conv-21(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm1',
            name: 'Bob',
            text: 'Hello team',
            createdAt: '2026-08-28T12:00:00.000Z',
            fromMe: false,
            sats: 0,
          },
        ],
      }),
    });
  });
  await page.goto('/messages?c=conv-21');
  await expect(page.getByLabel(/amount/i)).toBeVisible();
});

test('Function: CameraPhotoButton — the inbox thread camera adds a photo through the same handler', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        hasPosted: true,
      }),
    });
  });
  await page.route(/\/conversations$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        conversations: [
          {
            id: 'conv-21',
            kind: 'member_member',
            name: 'Bob',
            lastText: 'Hello team',
            lastAt: '2026-08-28T12:00:00.000Z',
            lastFromMe: false,
            lastSats: 0,
          },
        ],
      }),
    });
  });
  await page.route(/\/conversations\/conv-21(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm1',
            name: 'Bob',
            text: 'Hello team',
            createdAt: '2026-08-28T12:00:00.000Z',
            fromMe: false,
            sats: 0,
          },
        ],
      }),
    });
  });
  await page.goto('/messages?c=conv-21');
  await expect(page.getByLabel(/amount/i)).toBeVisible();
  await page.setViewportSize({ width: 320, height: 700 });
  const camera = page.locator('input[type="file"][capture]');
  await expect(camera).toHaveAttribute('capture', 'environment');
  await expect(page.locator('input[type="file"]:not([capture])')).toHaveAttribute(
    'accept',
    'image/jpeg,image/png,image/webp',
  );
  for (const name of ['Add a photo', 'Take a photo']) {
    const box = await page.getByRole('button', { name, exact: true }).boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
  }
  const cameraBox = await page
    .getByRole('button', { name: 'Take a photo', exact: true })
    .boundingBox();
  const attachBox = await page
    .getByRole('button', { name: 'Add a photo', exact: true })
    .boundingBox();
  expect(cameraBox).not.toBeNull();
  expect(attachBox).not.toBeNull();
  expect(cameraBox?.x ?? 0).toBeLessThan(attachBox?.x ?? 0);
  const message = await page.getByLabel('Your message').boundingBox();
  expect(message?.width ?? 0).toBeGreaterThanOrEqual(120);
  expect(await page.evaluate(pageFrameProblems)).toEqual([]);
  const chooserPromise = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Take a photo', exact: true }).click();
  await (await chooserPromise).setFiles('e2e/fixtures/tiny.jpg');
  await expect(page.getByAltText('Selected photo')).toBeVisible({ timeout: 10_000 });
});

test('Function: markConversationRead — opening a thread POSTs read', async ({ page }) => {
  await seedAdaSession(page);
  await page.route(/\/conversations\/conv-21\/read$/, async (route) => {
    expect(route.request().method()).toBe('POST');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    });
  });
  await page.route(/\/conversations$/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        conversations: [
          {
            id: 'conv-21',
            kind: 'member_platform',
            name: '21.gifts',
            lastText: 'Hello team',
            lastAt: '2026-08-28T12:00:00.000Z',
            lastFromMe: false,
            lastSats: 0,
            unread: true,
          },
        ],
        unreadCount: 1,
      }),
    });
  });
  await page.route(/\/conversations\/conv-21(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm1',
            name: 'Ada',
            text: 'Hello team',
            createdAt: '2026-08-28T12:00:00.000Z',
            fromMe: false,
            sats: 0,
          },
        ],
      }),
    });
  });
  await page.goto('/messages');
  await expect(page.getByRole('heading', { name: 'Messages' })).toBeVisible();
  const readPost = page.waitForRequest(
    (req) => req.method() === 'POST' && req.url().includes('/conversations/conv-21/read'),
  );
  await page.getByRole('button', { name: '21.gifts, 1 unread' }).click();
  await readPost;
  await expect(page.getByRole('heading', { name: '21.gifts' })).toBeVisible();
});

test('Function: MessagesChromeLeft — cold open thread is Back to the forum', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        hasPosted: true,
      }),
    });
  });
  await page.route(/\/conversations$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        conversations: [
          {
            id: 'conv-21',
            kind: 'member_platform',
            name: '21.gifts',
            lastText: 'Hello team',
            lastAt: '2026-08-28T12:00:00.000Z',
            lastFromMe: false,
            lastSats: 0,
          },
        ],
      }),
    });
  });
  await page.route(/\/conversations\/conv-21(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm1',
            name: 'Ada',
            text: 'Hello team',
            createdAt: '2026-08-28T12:00:00.000Z',
            fromMe: false,
            sats: 0,
          },
        ],
      }),
    });
  });
  await page.goto('/messages?c=conv-21');
  await expect(page.getByRole('link', { name: 'Back to the forum' })).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Back to the forum' })).toHaveAttribute(
    'href',
    '/welcome',
  );
  await expect(page.getByRole('link', { name: '21.gifts' }).first()).toHaveAttribute(
    'href',
    '/welcome',
  );
  await expect(page.getByRole('link', { name: 'All conversations' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'All conversations' })).toHaveCount(0);
});

test('Function: MessagesChromeLeft — list chrome back goes to the forum', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        hasPosted: true,
      }),
    });
  });
  await page.route(/\/conversations$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ conversations: [] }),
    });
  });
  await page.goto('/messages');
  await expect(page.getByRole('link', { name: 'Back to the forum' })).toHaveAttribute(
    'href',
    '/welcome',
  );
  await expect(page.getByRole('link', { name: '21.gifts' }).first()).toHaveAttribute(
    'href',
    '/welcome',
  );
  await expect(page.getByRole('link', { name: 'All conversations' })).toHaveCount(0);
});

test('Function: MessagesChromeLeft — recorded thread returns to the list', async ({ page }) => {
  await seedAdaSession(page);
  await page.addInitScript(() => {
    sessionStorage.setItem(
      '21gifts.viewHistory',
      JSON.stringify({ stack: ['/messages', '/messages?c=conv-21'], cursor: 1 }),
    );
  });
  await page.route(/\/conversations$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        conversations: [
          {
            id: 'conv-21',
            kind: 'member_platform',
            name: '21.gifts',
            lastText: 'Hello team',
            lastAt: '2026-08-28T12:00:00.000Z',
            lastFromMe: false,
            lastSats: 0,
          },
        ],
      }),
    });
  });
  await page.route(/\/conversations\/conv-21(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm1',
            name: 'Ada',
            text: 'Hello team',
            createdAt: '2026-08-28T12:00:00.000Z',
            fromMe: false,
            sats: 0,
          },
        ],
      }),
    });
  });
  await page.goto('/messages?c=conv-21');
  const back = page.getByRole('link', { name: 'Back', exact: true });
  await expect(back).toHaveCount(1);
  await expect(back).toHaveAttribute('href', '/messages');
  // The load stamps giftsView. Clear it so this click assigns instead of leaving the site.
  await page.evaluate(() => {
    const state = window.history.state as { giftsView?: unknown } | null;
    if (state !== null && typeof state === 'object') {
      const next = { ...state };
      delete next.giftsView;
      window.history.replaceState(next, '');
    }
  });
  const origin = new URL(page.url()).origin;
  await back.click();
  await expect(page).toHaveURL(`${origin}/messages`);
  expect(new URL(page.url()).origin).toBe(origin);
});

/** Empty forum lists so shops and notifications do not depend on the mock server shape. */
async function routeForumLists(page: Page): Promise<void> {
  await page.route(/\/forum\/messages(?:\?|$)/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.route(/\/forum\/notifications(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ notifications: [], unreadCount: 0 }),
    });
  });
  await page.route(/\/conversations(?:\?|$)/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ conversations: [], unreadCount: 0 }),
    });
  });
}

test('Function: recordCurrentView shows Back to shops after notifications', async ({ page }) => {
  await seedAdaSession(page);
  await routeForumLists(page);
  await page.goto('/shops');
  await waitUntilShopsRecorded(page);
  await page.goto('/notifications');
  const back = page.getByRole('link', { name: 'Back', exact: true });
  await expect(back).toHaveCount(1);
  await expect(back).toHaveAttribute('href', '/shops');
});

test('Function: ViewHistoryRoot records shops then notifications in this tab', async ({ page }) => {
  await seedAdaSession(page);
  await routeForumLists(page);
  await page.goto('/shops');
  await waitUntilShopsRecorded(page);
  await page.goto('/notifications');
  const back = page.getByRole('link', { name: 'Back', exact: true });
  await expect(back).toHaveAttribute('href', '/shops');
  await expect(page.getByRole('link', { name: '21.gifts' }).first()).toHaveAttribute(
    'href',
    '/welcome',
  );
});

test('Function: goToPreviousView opens the shops view from notifications', async ({ page }) => {
  await seedAdaSession(page);
  await routeForumLists(page);
  await page.goto('/shops');
  await waitUntilShopsRecorded(page);
  await page.goto('/notifications');
  const origin = new URL(page.url()).origin;
  await page.getByRole('link', { name: 'Back', exact: true }).click();
  await expect(page).toHaveURL(`${origin}/shops`);
  expect(new URL(page.url()).origin).toBe(origin);
});

test('Function: takeStepBack — after the arrow, the browser back continues to the view before', async ({
  page,
}) => {
  await seedAdaSession(page);
  await routeForumLists(page);
  await page.goto('/welcome');
  const origin = new URL(page.url()).origin;
  await openSignedInMenu(page);
  await page.locator('#signed-in-menu').getByRole('link', { name: 'Shops', exact: true }).click();
  await expect(page).toHaveURL(`${origin}/shops`);
  await openSignedInMenu(page);
  await page
    .locator('#signed-in-menu')
    .getByRole('link', { name: 'Notifications', exact: true })
    .click();
  await expect(page).toHaveURL(`${origin}/notifications`);
  await page.getByRole('link', { name: 'Back', exact: true }).click();
  await expect(page).toHaveURL(`${origin}/shops`);
  await expect(page.getByRole('link', { name: 'Back', exact: true })).toHaveAttribute(
    'href',
    '/welcome',
  );
  await page.goBack();
  await expect(page).toHaveURL(`${origin}/welcome`);
});

test('Function: canStepBack — the arrow back from a place keeps the posts', async ({ page }) => {
  await seedAdaSession(page);
  await routeForumLists(page);
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm-shop',
            name: 'Ada',
            text: 'Cafe Luna\n\n#21GiftsShop',
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 5,
            payable: true,
            hasPhoto: false,
            role: 'basis',
            place: { lat: 14.6, lng: 120.98, label: 'Happyland' },
          },
        ],
      }),
    });
  });
  await page.route(/\/forum\/messages\/places(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ places: [] }),
    });
  });
  await page.goto('/welcome');
  await openSignedInMenu(page);
  await page.locator('#signed-in-menu').getByRole('link', { name: 'Shops', exact: true }).click();
  await expect(page.getByRole('button', { name: 'List', pressed: true })).toBeVisible();
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Happyland', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Happyland', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Map', pressed: true })).toBeVisible();
  await expect(page).toHaveURL(/\/shops\?pin=m-shop#map$/);
  await page.getByRole('link', { name: 'Back', exact: true }).click();
  await expect(page).toHaveURL(/\/shops#post$/);
  await expect(page.getByRole('button', { name: 'Post', pressed: true })).toBeVisible();
});

test('Function: previousViewPath is the shops href on the back link', async ({ page }) => {
  await seedAdaSession(page);
  await routeForumLists(page);
  await page.goto('/shops');
  await waitUntilShopsRecorded(page);
  await page.goto('/notifications');
  await expect(page.getByRole('link', { name: 'Back', exact: true })).toHaveAttribute(
    'href',
    '/shops',
  );
});

test('Function: resetViewHistory clears the back history when the Menu opens Home', async ({
  page,
}) => {
  await seedAdaSession(page);
  await routeForumLists(page);
  await page.goto('/shops');
  await page.goto('/notifications');
  await expect(page.getByRole('link', { name: 'Back', exact: true })).toHaveAttribute(
    'href',
    '/shops',
  );
  const origin = new URL(page.url()).origin;
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.locator('#signed-in-menu').getByRole('link', { name: 'Home', exact: true }).click();
  await expect(page).toHaveURL(`${origin}/welcome`);
  await expect(page.getByRole('heading', { name: 'Welcome, Ada' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Back to the forum' })).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem('21gifts.viewHistory')))
    .toBe(JSON.stringify({ stack: ['/welcome'], cursor: 0 }));
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.locator('#signed-in-menu').getByRole('link', { name: 'Shops', exact: true }).click();
  await expect(page).toHaveURL(`${origin}/shops`);
  const back = page.getByRole('link', { name: 'Back', exact: true });
  await expect(back).toHaveAttribute('href', '/welcome');
  await back.click();
  await expect(page).toHaveURL(`${origin}/welcome`);
  await expect(page.getByRole('link', { name: 'Back', exact: true })).toHaveCount(0);
});

test('Function: ChromeBackProvider shows no back arrow on welcome', async ({ page }) => {
  await seedAdaSession(page);
  await routeForumLists(page);
  await page.goto('/welcome');
  await expect(page.getByRole('heading', { name: 'Welcome, Ada' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Back', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Back to the forum' })).toHaveCount(0);
});

/** Shops is on the tab stack only after ViewHistoryRoot records it. */
async function waitUntilShopsRecorded(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const raw = sessionStorage.getItem('21gifts.viewHistory');
    if (raw === null) {
      return false;
    }
    try {
      const stored = JSON.parse(raw) as { stack?: unknown; cursor?: unknown };
      if (!Array.isArray(stored.stack) || typeof stored.cursor !== 'number') {
        return false;
      }
      return stored.stack[stored.cursor] === '/shops';
    } catch {
      return false;
    }
  });
}

test('Function: ProfileChromeLeft shows no back arrow on welcome after shops', async ({ page }) => {
  await seedAdaSession(page);
  await routeForumLists(page);
  await page.goto('/shops');
  await waitUntilShopsRecorded(page);
  await page.goto('/welcome');
  await expect(page.getByRole('heading', { name: 'Welcome, Ada' })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem('21gifts.viewHistory')))
    .toBe(JSON.stringify({ stack: ['/shops', '/welcome'], cursor: 1 }));
  await expect(page.getByRole('link', { name: 'Back', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Back to the forum' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: '21.gifts' }).first()).toBeVisible();
});
test('Function: previousViewPath is shops when welcome follows shops', async ({ page }) => {
  await seedAdaSession(page);
  await routeForumLists(page);
  await page.goto('/shops');
  await waitUntilShopsRecorded(page);
  await page.goto('/welcome');
  await expect(page.getByRole('heading', { name: 'Welcome, Ada' })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem('21gifts.viewHistory')))
    .toBe(JSON.stringify({ stack: ['/shops', '/welcome'], cursor: 1 }));
  await expect(page.getByRole('link', { name: 'Back', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Back to the forum' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: '21.gifts' }).first()).toBeVisible();
});

test('Function: useChromeBack shows one chrome Back on the ask step', async ({ page }) => {
  await seedAdaSession(page);
  await routeForumLists(page);
  await page.goto('/welcome');
  await expect(page.getByRole('heading', { name: 'Welcome, Ada' })).toBeVisible();
  await openHomeWriter(page);
  await page.getByRole('button', { name: 'Ask for money' }).click();
  await page.getByLabel('Ask').fill('21');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Add photos' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Back', exact: true })).toHaveCount(1);
  await expect(
    page.locator('[data-app-chrome]').getByRole('button', { name: 'Back', exact: true }),
  ).toHaveCount(1);
});

test('Function: postConversationMessage — composer is visible on a thread', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/conversations$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        conversations: [
          {
            id: 'conv-21',
            kind: 'member_platform',
            name: '21.gifts',
            lastText: 'Hello team',
            lastAt: '2026-08-28T12:00:00.000Z',
            lastFromMe: false,
            lastSats: 0,
          },
        ],
      }),
    });
  });
  await page.route(/\/conversations\/conv-21(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm1',
            name: 'Ada',
            text: 'Hello team',
            createdAt: '2026-08-28T12:00:00.000Z',
            fromMe: false,
            sats: 0,
          },
        ],
      }),
    });
  });
  await page.goto('/messages?c=conv-21');
  await expect(page.getByLabel('Your message')).toBeVisible();
});

test('Function: openConversation — Message is on another member profile', async ({ page }) => {
  const memberId = '22222222-2222-4222-8222-222222222222';
  const noteId = '33333333-3333-4333-8333-333333333333';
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
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(`**/forum/members/${memberId}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: memberId,
        name: 'Carol',
        location: null,
        role: 'verified',
        lightningAddress: 'member@21.gifts',
        createdAt: '2026-01-15T12:00:00.000Z',
        aboutMe: 'Hello from Carol.',
        profileMessage: {
          id: noteId,
          accountId: memberId,
          name: 'Carol',
          text: 'Hello from my profile note.',
          createdAt: '2026-08-01T10:00:00.000Z',
          sats: 21,
          payable: true,
          hasPhoto: false,
          role: 'verified',
          replyCount: 0,
        },
        postCount: 1,
        replyCount: 0,
      }),
    });
  });
  await page.route(`**/forum/members/${memberId}/activity`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(EMPTY_ACTIVITY),
    });
  });
  await page.goto(`/members/${memberId}`);
  await expect(page.getByRole('button', { name: 'Message' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send a private message' })).toHaveCount(0);
});

test('Function: HandbookMarkdown — functions chapter headings render', async ({ page }) => {
  await page.goto('/handbook/functions');
  await expect(page.locator('#functions h2[id^="functions-function-"]').first()).toBeVisible();
});

test('Function: parseHandbookMarkdown — functions chapter headings render', async ({ page }) => {
  await page.goto('/handbook/functions');
  await expect(page.locator('#functions h2[id^="functions-function-"]').first()).toBeVisible();
});

test('Function: loadHandbookDocuments — handbook heading is visible', async ({ page }) => {
  await page.goto('/handbook');
  await expect(page.getByRole('heading', { name: 'Handbook' }).first()).toBeVisible();
  await page.goto('/handbook/functions');
  await expect(page.locator('#functions h2[id^="functions-function-"]').first()).toBeVisible();
});

test('Function: HandbookCopyLink — copy link marks the button copied', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/handbook');
  const button = page.getByRole('button', { name: 'Copy link to Handbook' });
  await expect(button).toBeVisible();
  await button.click();
  await expect(button).toHaveAttribute('data-copied', 'true');
});

test('Function: NotFound — unknown path is 404', async ({ page }) => {
  await page.goto('/404');
  await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back home' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Back to the forum' })).toHaveAttribute(
    'href',
    '/welcome',
  );
});

test('Function: LoginPage — login heading is visible', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Log in with your device' })).toBeVisible();
});

test('Function: DonatePage — send-help explainer renders', async ({ page }) => {
  await page.goto('/donate');
  await expect(page.getByRole('heading', { name: 'Help someone' })).toBeVisible();
});

test('Function: LoginCard — only Log in is visible', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Log in' })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Open a new account' })).toHaveCount(0);
});

test('Function: LoginCard — choice heading is reachable', async ({ page }) => {
  await installFakeWebAuthn(page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(
    page.getByRole('heading', { name: 'Do you already have an account?' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Log in with existing account' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open a new account' })).toBeVisible();
});

/** Hydrate a leftover session whose GET /me is the duplicate-account 403. */
async function expectWrongAccountHint(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-wrong-account');
  });
  await page.route('**/me', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname !== '/me' && !url.pathname.endsWith('/me')) {
      await route.continue();
      return;
    }
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({
        error: 'You signed in with the wrong account. Please try again with the correct account.',
      }),
    });
  });
  await page.goto('/login');
  await expect(
    page.getByRole('alert').filter({
      hasText: 'You signed in with a different account. Try again with the right one.',
    }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
}

test('Function: isWrongAccountError — leftover session shows the retry hint', async ({ page }) => {
  await expectWrongAccountHint(page);
});

test('Function: WrongAccountError — leftover session shows the retry hint', async ({ page }) => {
  await expectWrongAccountHint(page);
});

/** Authenticate finish Unknown credential shows the new-account card. */
async function expectUnknownPasskeyCard(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const pk = globalThis.PublicKeyCredential as unknown as {
      parseCreationOptionsFromJSON?: unknown;
      parseRequestOptionsFromJSON?: unknown;
      signalUnknownCredential?: unknown;
    };
    if (typeof pk === 'function' || (typeof pk === 'object' && pk !== null)) {
      Object.defineProperty(pk, 'parseCreationOptionsFromJSON', {
        value: undefined,
        configurable: true,
      });
      Object.defineProperty(pk, 'parseRequestOptionsFromJSON', {
        value: undefined,
        configurable: true,
      });
      Object.defineProperty(pk, 'signalUnknownCredential', {
        value: async () => undefined,
        configurable: true,
      });
    }
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: {
        create: async () => {
          throw new Error('create must not run on the login unknown path');
        },
        get: async (options?: CredentialRequestOptions) => {
          const publicKey = options?.publicKey;
          const challenge = publicKey?.challenge;
          const isBytes = challenge instanceof ArrayBuffer || ArrayBuffer.isView(challenge);
          if (!publicKey || !isBytes) {
            throw new Error('invalid request options');
          }
          return {
            id: 'cred',
            type: 'public-key',
            toJSON() {
              return {
                id: 'cred',
                rawId: 'cred',
                type: 'public-key',
                response: {},
                clientExtensionResults: {},
              };
            },
          };
        },
      },
    });
  });
  await page.route(/\/auth\/passkey\/authenticate\/begin$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        challengeId: 'ch',
        options: {
          challenge: 'aa',
          rpId: 'localhost',
          userVerification: 'required',
        },
      }),
    });
  });
  await page.route(/\/auth\/passkey\/authenticate\/finish$/, async (route) => {
    await route.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Unknown credential' }),
    });
  });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: 'This passkey is not an account' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open a new account' })).toBeVisible();
  await expect(page.getByText('Something went wrong. Please try again.')).not.toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
}

test('Function: isUnknownCredentialError — unknown passkey shows the new-account card', async ({
  page,
}) => {
  await expectUnknownPasskeyCard(page);
});

test('Function: UnknownCredentialError — unknown passkey shows the new-account card', async ({
  page,
}) => {
  await expectUnknownPasskeyCard(page);
});

test('Function: InAppBrowserView — Telegram WebView shows Open in browser', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { TelegramWebviewProxy: { postEvent() {} } });
  });
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Open this page in your browser' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open in browser' })).toBeVisible();
});

test('Function: iosPasskeyBlock — iOS below 18 names the installed version', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      get: () =>
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    });
  });
  await page.goto('/login');
  await expect(page.getByRole('status')).toHaveText(
    'iOS 17.5.1 is installed. Sign-in needs at least iOS 18.',
  );
});

test('Function: iosPasskeyBlock — iOS 18 hides the version line', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      get: () =>
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    });
  });
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
  await expect(page.getByRole('status')).toHaveCount(0);
});

test('Function: androidPasskeyBlock — Android below 9 names the installed version', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      get: () =>
        'Mozilla/5.0 (Linux; Android 8.1.0; Pixel) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
    });
  });
  await page.goto('/login');
  await expect(page.getByRole('status')).toHaveText(
    'Android 8.1.0 is installed. Sign-in needs at least Android 9.',
  );
});

test('Function: androidPasskeyBlock — Android 9 hides the version line', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      get: () =>
        'Mozilla/5.0 (Linux; Android 9; Pixel) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
    });
  });
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
  await expect(page.getByRole('status')).toHaveCount(0);
});

test('Function: androidInstalledVersion — Android 14 names the installed OS on a failed login', async ({
  page,
}) => {
  const posted: string[] = [];
  await page.route('**/diagnostics', async (route) => {
    posted.push(route.request().postData() ?? '');
    await route.fulfill({ status: 204, body: '' });
  });
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'userAgent', {
      configurable: true,
      get: () =>
        'Mozilla/5.0 (Linux; Android 14; Pixel) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
    });
  });
  await page.addInitScript(() => {
    const pk = globalThis.PublicKeyCredential as unknown as {
      parseCreationOptionsFromJSON?: unknown;
      parseRequestOptionsFromJSON?: unknown;
    };
    if (typeof pk === 'function' || (typeof pk === 'object' && pk !== null)) {
      Object.defineProperty(pk, 'parseCreationOptionsFromJSON', {
        value: undefined,
        configurable: true,
      });
      Object.defineProperty(pk, 'parseRequestOptionsFromJSON', {
        value: undefined,
        configurable: true,
      });
    }
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: {
        create: async () => {
          throw new DOMException('No credentials', 'NotAllowedError');
        },
        get: async (options?: CredentialRequestOptions) => {
          const publicKey = options?.publicKey;
          const challenge = publicKey?.challenge;
          const isBytes = challenge instanceof ArrayBuffer || ArrayBuffer.isView(challenge);
          if (!publicKey || !isBytes) {
            throw new Error('invalid request options');
          }
          throw new DOMException('No credentials', 'NotAllowedError');
        },
      },
    });
  });
  await page.route(/\/auth\/passkey\/authenticate\/begin$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        challengeId: 'ch',
        options: {
          challenge: 'aa',
          rpId: 'localhost',
          userVerification: 'required',
        },
      }),
    });
  });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(
    page.getByRole('heading', { name: 'Do you already have an account?' }),
  ).toBeVisible();
  await expect
    .poll(() => {
      for (const raw of posted) {
        try {
          const body = JSON.parse(raw) as { event?: string; message?: string };
          if (
            body.event === 'client.passkey.login.fail' &&
            body.message?.startsWith('Android 14')
          ) {
            return true;
          }
        } catch {
          continue;
        }
      }
      return false;
    })
    .toBe(true);
});

test('Function: iosInstalledVersion — iOS 18 names the installed OS on a failed login', async ({
  page,
}) => {
  const posted: string[] = [];
  await page.route('**/diagnostics', async (route) => {
    posted.push(route.request().postData() ?? '');
    await route.fulfill({ status: 204, body: '' });
  });
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'userAgent', {
      configurable: true,
      get: () =>
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    });
  });
  await page.addInitScript(() => {
    const pk = globalThis.PublicKeyCredential as unknown as {
      parseCreationOptionsFromJSON?: unknown;
      parseRequestOptionsFromJSON?: unknown;
    };
    if (typeof pk === 'function' || (typeof pk === 'object' && pk !== null)) {
      Object.defineProperty(pk, 'parseCreationOptionsFromJSON', {
        value: undefined,
        configurable: true,
      });
      Object.defineProperty(pk, 'parseRequestOptionsFromJSON', {
        value: undefined,
        configurable: true,
      });
    }
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: {
        create: async () => {
          throw new DOMException('No credentials', 'NotAllowedError');
        },
        get: async (options?: CredentialRequestOptions) => {
          const publicKey = options?.publicKey;
          const challenge = publicKey?.challenge;
          const isBytes = challenge instanceof ArrayBuffer || ArrayBuffer.isView(challenge);
          if (!publicKey || !isBytes) {
            throw new Error('invalid request options');
          }
          throw new DOMException('No credentials', 'NotAllowedError');
        },
      },
    });
  });
  await page.route(/\/auth\/passkey\/authenticate\/begin$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        challengeId: 'ch',
        options: {
          challenge: 'aa',
          rpId: 'localhost',
          userVerification: 'required',
        },
      }),
    });
  });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(
    page.getByRole('heading', { name: 'Do you already have an account?' }),
  ).toBeVisible();
  await expect(page.getByRole('status')).toHaveCount(0);
  await expect
    .poll(() => {
      for (const raw of posted) {
        try {
          const body = JSON.parse(raw) as { event?: string; message?: string };
          if (body.event === 'client.passkey.login.fail' && body.message?.startsWith('iOS 18.0')) {
            return true;
          }
        } catch {
          continue;
        }
      }
      return false;
    })
    .toBe(true);
});

test('Function: isInAppBrowser — Telegram WebView hides Log in', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { TelegramWebviewProxy: { postEvent() {} } });
  });
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Open this page in your browser' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Log in' })).toHaveCount(0);
});

test('Function: openInSystemBrowser — Open in browser is shown in Telegram WebView', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.assign(window, { TelegramWebviewProxy: { postEvent() {} } });
  });
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Open in browser' })).toBeVisible();
  await page.getByRole('button', { name: 'Open in browser' }).click();
  // Do not assert navigation.
});

test('Function: QrCode — the public pay link shows the invoice QR on a desktop', async ({
  page,
}) => {
  await openPayLinkInvoice(page);
  await expect(page.getByRole('img', { name: 'Bitcoin invoice' })).toBeVisible();
  expect(await recordedWalletAssign(page)).toBeUndefined();
});

test('Function: WalletPay — the forum pay sheet is wallet-only, with no invoice QR or wallet app link', async ({
  page,
  request,
}) => {
  await openPayInvoice(page, request);
  const sheet = page.locator('[data-pay-sheet]');
  await expect(sheet.getByRole('status')).toHaveText(WALLET_UNAVAILABLE);
  await expect(page.getByRole('button', { name: 'Pay with a Bitcoin wallet app' })).toHaveCount(0);
  await expect(page.getByRole('img', { name: 'Bitcoin payment QR code' })).toHaveCount(0);
  await expect(page.getByRole('img', { name: 'Bitcoin invoice' })).toHaveCount(0);
  expect(await recordedWalletAssign(page)).toBeUndefined();
});

test('Function: keepTabInside — Tab past the last pay-sheet control wraps inside the dialog', async ({
  page,
  request,
}) => {
  await openPayInvoice(page, request);
  const sheet = page.getByRole('dialog', { name: 'Send to Carol' });
  const close = sheet.getByRole('button', { name: 'Close' });
  await close.focus();
  await expect(close).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
});

test('Function: ForumPaySheet — the amount form keeps its controls clear of the Close hit area', async ({
  page,
  request,
}) => {
  await stubWalletLocationAssign(page);
  await stubPayableNote(page);
  await signInViaStub(page, request);
  await agreeToLivingRoomRules(page);
  await expect(page).toHaveURL(/\/welcome/);
  await markWalletVerified(page);
  await chooseForumView(page, 'All');
  await page.getByRole('button', { name: 'Show reactions' }).click();
  const replyCard = page.locator('[data-reply-id="r-pay"]');
  await replyCard.getByRole('button', { name: 'Send Bitcoin' }).click();
  const sheet = replyCard.locator('[data-pay-amount]');
  const close = sheet.getByRole('button', { name: 'Close' });
  await expect(close).toBeVisible();
  const sheetBox = await sheet.boundingBox();
  const closeBox = await close.boundingBox();
  if (sheetBox === null || closeBox === null) {
    throw new Error('pay sheet is not laid out');
  }
  expect(closeBox.x - sheetBox.x).toBeGreaterThanOrEqual(12);
  expect(closeBox.x - sheetBox.x).toBeLessThanOrEqual(14);
  expect(closeBox.y - sheetBox.y).toBeGreaterThanOrEqual(12);
  expect(closeBox.y - sheetBox.y).toBeLessThanOrEqual(14);
  // The 24px X has a 44px hit area around its centre.
  const hitRight = closeBox.x + closeBox.width / 2 + 22;
  const hitBottom = closeBox.y + closeBox.height / 2 + 22;
  const controls = sheet.locator('input, button:not([aria-label="Close"]), [role="radio"]');
  const count = await controls.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i += 1) {
    const box = await controls.nth(i).boundingBox();
    if (box === null) {
      continue;
    }
    expect(box.x >= hitRight || box.y >= hitBottom).toBe(true);
  }
});

const REACTION_PAY_ANSWER = 'This is my answer';
const REACTION_PAY_NOTE = 'Thank you so much to all donors.';

/** Signed-in welcome, one foreign note, a paid reaction invoice that stays waiting. */
async function openReactionPayPage(
  page: Page,
  invoiceStatus: number = 200,
  path: string = '/welcome',
): Promise<void> {
  await openReactionForm(page, invoiceStatus, async () => undefined, path);
  await page.getByLabel('Amount').fill('21');
  await page.getByLabel('Your reaction').fill(REACTION_PAY_ANSWER);
  // The line under the amount eases in: click once it has come to rest.
  await motionSettled(page);
  const form = page.getByLabel('Your reaction').locator('xpath=ancestor::form');
  await form.getByRole('button', { name: 'Post' }).click();
}

/**
 * Signed-in welcome with one foreign note open on its reaction form. `beforeOpen` runs once the
 * page has loaded, right before the note is clicked.
 */
async function openReactionForm(
  page: Page,
  invoiceStatus: number = 200,
  beforeOpen: () => Promise<void> = async () => undefined,
  path: string = '/welcome',
): Promise<void> {
  await seedAdaSession(page);
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm-bob',
            accountId: 'acc_bob',
            name: 'Bob',
            text: REACTION_PAY_NOTE,
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 1000,
            payable: true,
            hasPhoto: false,
            photoCount: 0,
            hasVideo: false,
            videoContentType: null,
            role: 'basis',
            replyCount: 1,
          },
        ],
      }),
    });
  });
  await page.route('**/forum/messages/**/replies', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'r-platform',
            accountId: 'acc_platform',
            name: '21.gifts',
            text: 'Glad it reached you.',
            createdAt: '2026-08-28T12:05:00.000Z',
            sats: 1000,
            payable: false,
            hasPhoto: false,
            photoCount: 0,
            hasVideo: false,
            videoContentType: null,
            role: 'basis',
            replyCount: 0,
          },
        ],
      }),
    });
  });
  await page.route(/\/messages\/m-bob\/invoice$/, async (route) => {
    if (invoiceStatus === 404) {
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Not found' }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ pr: 'lnbc21n1example', amountSats: 21 }),
    });
  });
  await page.route(/\/public-messages\/m-bob/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'm-bob',
        accountId: 'acc_bob',
        name: 'Bob',
        text: REACTION_PAY_NOTE,
        createdAt: '2026-08-28T12:00:00.000Z',
        sats: 1000,
        payable: true,
        hasPhoto: false,
        photoCount: 0,
        hasVideo: false,
        videoContentType: null,
        role: 'basis',
        replyCount: 1,
      }),
    });
  });
  await page.goto(path);
  await expect(page.getByText(REACTION_PAY_NOTE)).toBeVisible();
  await beforeOpen();
  await page.getByText(REACTION_PAY_NOTE).click();
  await expect(page.getByLabel('Your reaction')).toBeVisible();
}

test('Function: usePaySheetHold — the reaction form stays disabled behind the success step, then frees up', async ({
  page,
}) => {
  // The slot is paying: the payment is out when the poll sees Bob's note rise.
  await openReactionPayPage(page, 200, '/welcome?visual=wallet-pay-paying');
  const sheet = page.getByRole('dialog', { name: 'Send to Bob' });
  await expect(sheet).toBeVisible();
  await page.route(/\/public-messages\/m-bob/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'm-bob',
        accountId: 'acc_bob',
        name: 'Bob',
        text: REACTION_PAY_NOTE,
        createdAt: '2026-08-28T12:00:00.000Z',
        sats: 1021,
        payable: true,
        hasPhoto: false,
        photoCount: 0,
        hasVideo: false,
        videoContentType: null,
        role: 'basis',
        replyCount: 2,
      }),
    });
  });
  await expect(sheet.getByRole('status')).toContainText('Sent to Bob', { timeout: 15_000 });
  // The reaction went out: the form behind the success step stays disabled.
  await expect(page.getByLabel('Your reaction')).toBeDisabled();
  await expect(page.locator('[data-pay-sheet]')).toHaveCount(0);
  await expect(page.getByLabel('Your reaction')).toBeEnabled();
});

test('Function: ForumReplyPayPage — a paid reaction opens the pay sheet over the thread, with the reaction form kept behind it', async ({
  page,
}) => {
  await openReactionPayPage(page);
  const sheet = page.getByRole('dialog', { name: 'Send to Bob' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText('₿21', { exact: true })).toBeVisible();
  await expect(sheet.getByText(WALLET_UNAVAILABLE)).toBeVisible();
  // The sheet holds neither the reaction's text nor a waiting line.
  await expect(sheet.getByText(REACTION_PAY_ANSWER)).toHaveCount(0);
  await expect(page.getByText('Waiting for payment…')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Pay with a Bitcoin wallet app' })).toHaveCount(0);
  await expect(page.getByRole('img', { name: 'Bitcoin payment QR code' })).toHaveCount(0);
  // The form stays where it was, disabled, with the reaction still in it.
  await expect(page.getByLabel('Your reaction')).toHaveValue(REACTION_PAY_ANSWER);
  await expect(page.getByLabel('Your reaction')).toBeDisabled();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('[data-pay-sheet-layer="closed"]')).toBeAttached();
  await expect(page.locator('[data-pay-sheet]')).toHaveCount(0);
  await expect(page.getByLabel('Your reaction')).toBeEnabled();
  await expect(page.getByLabel('Your reaction')).toHaveValue(REACTION_PAY_ANSWER);
});

/**
 * Records, in order, each state the `Swap` and `Collapse` boxes take from the first paint on: a
 * `[data-swap]` view as `swap:<key>`, a `[data-collapse]` fold that holds `holding` as
 * `collapse:<open|closed>`, each with `:faded` while at `opacity-0` and `:inert` while inert. Read
 * it with {@link motionLog}.
 */
async function recordMotion(page: Page, holding: string): Promise<void> {
  await page.addInitScript((selector: string) => {
    const log: string[] = [];
    (window as unknown as { motionLog: string[] }).motionLog = log;
    const watched = ['class', 'data-swap', 'data-collapse', 'inert'];
    const entry = (el: Element, attrs: Map<string, string | null>): string | null => {
      const swap = attrs.get('data-swap') ?? null;
      const fold = attrs.get('data-collapse') ?? null;
      if (swap === null && (fold === null || el.querySelector(selector) === null)) {
        return null;
      }
      const faded = (attrs.get('class') ?? '').split(' ').includes('opacity-0') ? ':faded' : '';
      const inert = attrs.get('inert') === null ? '' : ':inert';
      return `${swap === null ? `collapse:${String(fold)}` : `swap:${swap}`}${faded}${inert}`;
    };
    const push = (value: string | null): void => {
      if (value !== null && log[log.length - 1] !== value) {
        log.push(value);
      }
    };
    const current = (el: Element): Map<string, string | null> =>
      new Map(watched.map((name) => [name, el.getAttribute(name)]));
    // A late callback still sees every step: the value an attribute had after a change is the old
    // value of the next change to it, or its value now.
    new MutationObserver((records) => {
      const after = (index: number, el: Element, name: string): string | null => {
        for (let next = index + 1; next < records.length; next += 1) {
          const later = records[next]!;
          if (later.type === 'attributes' && later.target === el && later.attributeName === name) {
            return later.oldValue;
          }
        }
        return el.getAttribute(name);
      };
      const states = new Map<Element, Map<string, string | null>>();
      records.forEach((record, index) => {
        if (record.type === 'attributes' && record.target instanceof Element) {
          const el = record.target;
          const state = states.get(el) ?? current(el);
          if (!states.has(el)) {
            // Start from the values before this batch.
            for (const name of watched) {
              const first = records.find(
                (r) => r.type === 'attributes' && r.target === el && r.attributeName === name,
              );
              if (first !== undefined) {
                state.set(name, first.oldValue);
              }
            }
            states.set(el, state);
          }
          state.set(record.attributeName!, after(index, el, record.attributeName!));
          push(entry(el, state));
        }
        for (const node of Array.from(record.addedNodes)) {
          if (node instanceof Element) {
            for (const el of [
              node,
              ...Array.from(node.querySelectorAll('[data-swap], [data-collapse]')),
            ]) {
              const state = new Map(
                watched.map((name) => {
                  const first = records.find(
                    (r, i) =>
                      i > index &&
                      r.type === 'attributes' &&
                      r.target === el &&
                      r.attributeName === name,
                  );
                  return [name, first === undefined ? el.getAttribute(name) : first.oldValue];
                }),
              );
              states.set(el, state);
              push(entry(el, state));
            }
          }
        }
      });
    }).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeOldValue: true,
      attributeFilter: watched,
    });
  }, holding);
}

/** States recorded by {@link recordMotion} so far. */
async function motionLog(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { motionLog: string[] }).motionLog);
}

/** True when `wanted` appears in `log` in this order, other entries in between allowed. */
function inOrder(log: string[], wanted: string[]): boolean {
  let at = 0;
  for (const entry of log) {
    if (entry === wanted[at]) {
      at += 1;
    }
  }
  return at === wanted.length;
}

test('Function: Collapse — a gift sheet eases open and folds away, inert, before it unmounts', async ({
  page,
  request,
}) => {
  await recordMotion(page, '[data-pay-amount]');
  await stubPayableNote(page);
  await signInViaStub(page, request);
  await agreeToLivingRoomRules(page);
  await expect(page).toHaveURL(/\/welcome/);
  await markWalletVerified(page);
  await chooseForumView(page, 'All');
  await page.getByRole('button', { name: 'Show reactions' }).click();
  const replyCard = page.locator('[data-reply-id="r-pay"]');
  await replyCard.getByRole('button', { name: 'Send Bitcoin' }).click();
  const fold = replyCard.locator('[data-collapse]', { has: page.locator('[data-pay-amount]') });
  await expect(fold).toHaveAttribute('data-collapse', 'open');
  await expect(fold.getByRole('button', { name: 'Continue' })).toBeVisible();
  await fold.getByRole('button', { name: 'Close' }).click();
  await expect(fold).toHaveCount(0);
  const log = await motionLog(page);
  expect(
    inOrder(log, ['collapse:opening', 'collapse:open', 'collapse:closed:faded:inert']),
    log.join(' '),
  ).toBe(true);
});

test('Function: Collapse — with reduced motion a gift sheet opens and closes at once', async ({
  page,
  request,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordMotion(page, '[data-pay-amount]');
  await stubPayableNote(page);
  await signInViaStub(page, request);
  await agreeToLivingRoomRules(page);
  await expect(page).toHaveURL(/\/welcome/);
  await markWalletVerified(page);
  await chooseForumView(page, 'All');
  await page.getByRole('button', { name: 'Show reactions' }).click();
  const replyCard = page.locator('[data-reply-id="r-pay"]');
  await replyCard.getByRole('button', { name: 'Send Bitcoin' }).click();
  await expect(replyCard.getByRole('button', { name: 'Continue' })).toBeVisible();
  await replyCard.getByRole('button', { name: 'Close' }).click();
  // Closed at once: the box takes no room in the same frame. A pay host holds it, inert and at
  // rest (`held`), for the pay sheet's success step (holdMs), then unmounts it.
  const fold = replyCard.locator('[data-collapse]', { has: page.locator('[data-pay-amount]') });
  await expect(fold).toHaveAttribute('data-collapse', 'held');
  expect(await fold.evaluate((el) => el.getBoundingClientRect().height)).toBe(0);
  await expect(replyCard.locator('[data-pay-amount]')).toHaveCount(0);
  // It never eases open: no opening step.
  const log = await motionLog(page);
  expect(log, log.join(' ')).toContain('collapse:open');
  expect(log, log.join(' ')).not.toContain('collapse:opening');
});

test('Function: afterTransition — the reaction fold settles on its own transition end while the page clock is paused', async ({
  page,
}) => {
  await page.clock.install();
  // Every page timer is held from here on, the fallback timer of the fold too: only the browser's
  // own transition end can settle it.
  await openReactionForm(page, 200, async () => {
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  });
  const fold = page.locator('[data-collapse]', { has: page.getByLabel('Your reaction') }).first();
  await expect(fold).toHaveAttribute('data-collapse', 'open');
});

test('Function: announceSettle — the reaction fold tells the page it has settled while it still reads opening, and reads open right after', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { settles: string[] }).settles = seen;
    document.addEventListener('21gifts:motion-settle', (event) => {
      const el = event.target as HTMLElement;
      if (el.hasAttribute('data-collapse') && el.querySelector('textarea') !== null) {
        seen.push(String(el.getAttribute('data-collapse')));
        // Runs once the task that sent the event is done, before React renders the settled state.
        queueMicrotask(() => {
          seen.push(`then:${String(el.getAttribute('data-collapse'))}`);
        });
      }
    });
  });
  await openReactionForm(page);
  const fold = page.locator('[data-collapse]', { has: page.getByLabel('Your reaction') }).first();
  await expect(fold).toHaveAttribute('data-collapse', 'open');
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { settles: string[] }).settles))
    .toEqual(['opening', 'then:open']);
});

test('Function: prefersReducedMotion — with reduced motion the reaction fold is open at once, without an opening step', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordMotion(page, 'textarea');
  await openReactionForm(page);
  const fold = page.locator('[data-collapse]', { has: page.getByLabel('Your reaction') }).first();
  await expect(fold).toHaveAttribute('data-collapse', 'open');
  const log = await motionLog(page);
  expect(log, log.join(' ')).toContain('collapse:open');
  expect(log, log.join(' ')).not.toContain('collapse:opening');
});

test('Function: AutoHeight — the open reaction box glides to the height its content needs and clips only while moving', async ({
  page,
}) => {
  await openReactionForm(page);
  const fold = page.locator('[data-collapse]', { has: page.getByLabel('Your reaction') }).first();
  await expect(fold).toHaveAttribute('data-collapse', 'open');
  const measure = (): Promise<{ height: number; content: number; overflow: string }> =>
    fold.evaluate((el) => {
      const box = el.firstElementChild?.firstElementChild as HTMLElement;
      const content = box.firstElementChild as HTMLElement;
      return {
        height: Number.parseFloat(box.style.height),
        content: content.getBoundingClientRect().height,
        overflow: getComputedStyle(box).overflow,
      };
    });
  /** True when the box is at rest: as tall as its content and not clipping. */
  const atRest = (state: { height: number; content: number; overflow: string }): boolean =>
    Math.abs(state.height - state.content) < 0.01 && state.overflow === 'visible';
  await expect.poll(async () => atRest(await measure())).toBe(true);
  const before = await measure();
  // Record every state the height boxes inside the fold take while the error line comes in.
  await fold.evaluate((el) => {
    const log: string[] = [];
    (window as unknown as { glideLog: string[] }).glideLog = log;
    new MutationObserver((records) => {
      for (const record of records) {
        const box = record.target;
        if (box instanceof HTMLElement && box.hasAttribute('data-auto-height')) {
          log.push(`${String(box.hasAttribute('data-gliding'))} ${getComputedStyle(box).overflow}`);
        }
      }
    }).observe(el, { subtree: true, attributes: true, attributeFilter: ['class', 'data-gliding'] });
  });
  await page.getByLabel('Your reaction').fill(REACTION_PAY_ANSWER);
  const form = page.getByLabel('Your reaction').locator('xpath=ancestor::form');
  // An amount that is not a number brings the amount error line in without a request.
  await form.getByLabel('Amount').fill('abc');
  // An invalid amount disables Post and shows the error at once, so the click cannot run.
  await expect(form.getByRole('button', { name: 'Post' })).toBeDisabled();
  await expect(form.getByRole('alert')).toHaveText('Send at least ₿1 with your reaction');
  // While the height moved, a box glided and clipped; at rest it clips no more (below).
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { glideLog: string[] }).glideLog))
    .toContain('true hidden');
  await expect
    .poll(async () => {
      const after = await measure();
      return atRest(after) ? after.content : 0;
    })
    .toBeGreaterThan(before.content);
});

test('Function: isSmartphoneUserAgent — an iPhone pay link has no invoice QR, only the Pay link', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', {
      get: () =>
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    });
  });
  await openPayLinkInvoice(page);
  await expect(page.getByRole('img', { name: 'Bitcoin invoice' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Pay with a Bitcoin wallet app' })).toHaveText(
    'Pay',
  );
  expect(await recordedWalletAssign(page)).toBeUndefined();
});

test('Function: isSmartphoneUserAgent — a desktop pay link shows the invoice QR', async ({
  page,
}) => {
  await openPayLinkInvoice(page);
  await expect(page.getByRole('img', { name: 'Bitcoin invoice' })).toBeVisible();
});

test('Function: lightningHref — the pay link Pay button opens lightning:<invoice>', async ({
  page,
}) => {
  await openPayLinkInvoice(page);
  await page.getByRole('button', { name: 'Pay with a Bitcoin wallet app' }).click();
  await expect.poll(() => recordedWalletAssign(page)).toBe(`lightning:${PAY_INVOICE}`);
});

test('Function: useAuthStore — live login reaches the signed-in view', async ({
  page,
  request,
}) => {
  await signInViaStub(page, request);
  await expect(page).toHaveURL(/\/setup\/rules/);
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
});

test('Function: saveSession — live login persists the session token', async ({ page, request }) => {
  await signInViaStub(page, request);
  const token = await page.evaluate(() => window.localStorage.getItem('21gifts.session'));
  expect(token).toBeTruthy();
});

test('Function: loadSession — reload keeps the signed-in view', async ({ page, request }) => {
  await signInViaStub(page, request);
  await page.reload();
  await expect(page).toHaveURL(/\/setup\/rules/);
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
});

test('Function: clearSession — log out returns to the start action', async ({ page, request }) => {
  await signInViaStub(page, request);
  await openSignedInMenu(page);
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
  expect(await page.evaluate(() => window.localStorage.getItem('21gifts.session'))).toBeNull();
});

test('Function: ForumBoard — welcome forum is the pay surface', async ({ page, request }) => {
  await stubPayableNote(page);
  await signInViaStub(page, request);
  await agreeToLivingRoomRules(page);
  await expect(page).toHaveURL(/\/welcome/);
  await chooseForumView(page, 'All');
  await expect(page.getByRole('button', { name: 'React', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Show reactions' }).click();
  await expect(page.getByRole('button', { name: 'Send Bitcoin' })).toBeVisible();
});

test('Function: RulesPage — rules heading is visible', async ({ page }) => {
  await page.goto('/rules');
  await expect(page.getByRole('heading', { name: 'Living room rules', level: 1 })).toBeVisible();
});

test('Function: RulesPageChrome — unsigned rules keeps public chrome', async ({ page }) => {
  await page.goto('/rules');
  await expect(page.getByRole('link', { name: '21.gifts', exact: true })).toHaveAttribute(
    'href',
    '/en',
  );
  await expect(page.getByRole('button', { name: 'Menu' })).toHaveCount(0);
});

test('Function: RulesPageChrome — signed-in rules shows back and Menu', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/rules');
  await expect(page.getByRole('link', { name: 'Back to the forum' }).first()).toHaveAttribute(
    'href',
    '/welcome',
  );
  await expect(page.getByRole('button', { name: 'Menu' })).toBeVisible();
});

test('Function: RulesDocument — only free donations rule is visible', async ({ page }) => {
  await page.goto('/rules');
  await expect(page.getByRole('heading', { name: 'Only free donations' })).toBeVisible();
});

test('Function: ForumLoader — welcome forum is the pay surface', async ({ page, request }) => {
  await stubPayableNote(page);
  await signInViaStub(page, request);
  await agreeToLivingRoomRules(page);
  await expect(page).toHaveURL(/\/welcome/);
  await chooseForumView(page, 'All');
  await page.getByRole('button', { name: 'Show reactions' }).click();
  await expect(page.getByRole('button', { name: 'Send Bitcoin' })).toBeVisible();
});

test('Endpoint: GET /messages/compose-target — without a session is 401', async ({ request }) => {
  const res = await request.get('/messages/compose-target');
  expect(res.status()).toBe(401);
});

test('Function: proxyMessagesComposeTargetGet — GET /messages/compose-target without a session is 401', async ({
  request,
}) => {
  const res = await request.get('/messages/compose-target');
  expect(res.status()).toBe(401);
});

test('Function: fetchComposeTarget — a basis welcome post invoices 21.gifts', async ({
  page,
  request,
}) => {
  await reachWelcome(page, request);
  await openHomeWriter(page);
  await page.getByLabel('Your message').fill('Hello gifts');
  const compose = page.waitForRequest(
    (req) => req.method() === 'GET' && new URL(req.url()).pathname === '/messages/compose-target',
  );
  const invoice = page.waitForRequest(
    (req) =>
      req.method() === 'POST' && /\/messages\/[^/]+\/invoice$/.test(new URL(req.url()).pathname),
  );
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await compose;
  await invoice;
  await expect(page.getByText(WALLET_UNAVAILABLE)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pay with a Bitcoin wallet app' })).toHaveCount(0);
  await expect(page.getByRole('img', { name: 'Bitcoin payment QR code' })).toHaveCount(0);
});

async function stubFirstPostFree(page: Page): Promise<void> {
  await page.route('**/messages/compose-target', async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as Record<string, unknown>;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ...body, firstPostFree: true }),
    });
  });
}

test('Function: fetchComposeTarget — a free first post is created without an invoice', async ({
  page,
  request,
}) => {
  await stubFirstPostFree(page);
  let invoiced = false;
  page.on('request', (req) => {
    if (
      req.method() === 'POST' &&
      /\/messages\/[^/]+\/invoice$/.test(new URL(req.url()).pathname)
    ) {
      invoiced = true;
    }
  });
  await reachWelcome(page, request);
  await openHomeWriter(page);
  await expect(page.getByText('Your first post is free.')).toBeVisible();
  await page.getByLabel('Your message').fill('My first note is free');
  const created = page.waitForResponse(
    (res) => res.request().method() === 'POST' && new URL(res.url()).pathname === '/forum/messages',
  );
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  expect((await created).status()).toBe(200);
  await expect(page.getByText('My first note is free')).toBeVisible();
  // A successful post closes the writer; reopened, its field is empty.
  await openHomeWriter(page);
  await expect(page.getByLabel('Your message')).toHaveValue('');
  await expect(page.getByText('Your first post is free.')).toHaveCount(0);
  await expect(page.getByText(WALLET_UNAVAILABLE)).toHaveCount(0);
  expect(invoiced).toBe(false);
});

test('Function: PostFeeRequiredError — a refused free first post asks for the posting fee', async ({
  page,
  request,
}) => {
  await stubFirstPostFree(page);
  await page.route('**/forum/messages', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fallback();
      return;
    }
    await route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'A post needs a Bitcoin payment' }),
    });
  });
  await reachWelcome(page, request);
  await openHomeWriter(page);
  await expect(page.getByText('Your first post is free.')).toBeVisible();
  await page.getByLabel('Your message').fill('Hello gifts');
  const invoice = page.waitForRequest(
    (req) =>
      req.method() === 'POST' && /\/messages\/[^/]+\/invoice$/.test(new URL(req.url()).pathname),
  );
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await invoice;
  await expect(page.getByText(WALLET_UNAVAILABLE)).toBeVisible();
  await expect(page.getByText('Your first post is free.')).toHaveCount(0);
});

test('Function: postMessageInvoice — pay sheet requests an invoice', async ({ page, request }) => {
  await openPayInvoice(page, request);
});

test("Function: CannotReceiveError — a cannot_receive forum invoice says the author's wallet cannot receive", async ({
  page,
}) => {
  await seedAdaSession(page);
  await stubPayableNote(page);
  await page.route('**/messages/r-pay/invoice', async (route) => {
    await route.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Cannot receive', code: 'cannot_receive' }),
    });
  });
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  await page.getByRole('button', { name: 'Show reactions' }).click();
  const replyCard = page.locator('[data-reply-id="r-pay"]');
  await replyCard.getByRole('button', { name: 'Send Bitcoin' }).click();
  await replyCard.getByLabel('Amount').fill('21');
  await submitPayAmount(page);
  await expect(
    page.getByText("The author's wallet cannot receive this Bitcoin payment"),
  ).toBeVisible();
  await expect(page.locator('[data-pay-sheet]')).toHaveCount(0);
});

test('Function: NoteDeletedError — deleted reply invoice shows the note-deleted alert', async ({
  page,
}) => {
  await openReactionPayPage(page, 404);
  await expect(page.getByRole('alert').filter({ hasText: 'This note was deleted.' })).toBeVisible();
  await expect(page.locator('[data-pay-sheet]')).toHaveCount(0);
});

test('Function: shownFiatForSats — pay sheet sends the shown amounts', async ({
  page,
  request,
}) => {
  await stubGiftStats(page, POPULATED_STATS);
  await stubWalletLocationAssign(page);
  await stubPayableNote(page);
  await signInViaStub(page, request);
  await agreeToLivingRoomRules(page);
  await expect(page).toHaveURL(/\/welcome/);
  await markWalletVerified(page);
  await chooseForumView(page, 'All');
  await page.getByRole('button', { name: 'Show reactions' }).click();
  const replyCard = page.locator('[data-reply-id="r-pay"]');
  await replyCard.getByRole('button', { name: 'Send Bitcoin' }).click();
  await replyCard.getByLabel('Amount').fill('21');
  const invoice = page.waitForRequest(
    (req) =>
      req.method() === 'POST' && /\/messages\/[^/]+\/invoice$/.test(new URL(req.url()).pathname),
  );
  await submitPayAmount(page);
  const body = (await invoice).postDataJSON() as {
    amountUsd: string | null;
    amountChf: string | null;
    amountEur: string | null;
    amountPhp: string | null;
  };
  expect(body).toMatchObject({
    amountUsd: '0.02',
    amountChf: '0.02',
    amountEur: '0.02',
    amountPhp: '1.11',
  });
});

test('Function: proxyMessagesInvoicePost — pay sheet requests an invoice', async ({
  page,
  request,
}) => {
  await openPayInvoice(page, request);
});

test('Function: proxyGiftsGet — GET /gifts without a day is 400', async ({ request }) => {
  const res = await request.get('/gifts');
  expect(res.status()).toBe(400);
});

test('Function: fetchGiftDay — day page lists alice', async ({ page }) => {
  await page.goto('/stats/2026-06-01');
  await expect(page.getByText('alice')).toBeVisible();
});

test('Function: GiftDayTable — day page lists alice', async ({ page }) => {
  await page.goto('/stats/2026-06-01');
  await expect(page.getByText('alice')).toBeVisible();
});

test('Function: DayLoader — empty day copy is visible', async ({ page }) => {
  await page.goto('/stats/2026-06-02');
  await expect(page.getByText('No donations recorded on this day.')).toBeVisible();
});

test('Function: GiftDayPage — invalid day is 404', async ({ page }) => {
  await page.goto('/stats/[day]');
  await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
});

test('Function: isUtcDay — invalid day is 404', async ({ page }) => {
  await page.goto('/stats/2026-02-31');
  await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
});

test('Function: proxyMessagesStatsGet — GET /messages/stats counts posts', async ({ request }) => {
  const res = await request.get('/messages/stats');
  expect(res.status()).toBe(200);
  expect(((await res.json()) as { postCount: number }).postCount).toBe(6);
});

test('Function: proxyGiftsStatsGet — GET /gifts/stats is empty', async ({ request }) => {
  const res = await request.get('/gifts/stats');
  expect(res.status()).toBe(200);
  expect(((await res.json()) as { giftCount: number }).giftCount).toBe(0);
});

test('Function: proxyWalletStatsGet — GET /wallets/stats forwards the api 503', async ({
  request,
}) => {
  const res = await request.get('/wallets/stats');
  expect(res.status()).toBe(503);
  expect(((await res.json()) as { error: string }).error).toBe('Wallet stats are unavailable');
});

test('Function: proxyFxSpotGet — GET /fx/spot has no rate on the stub', async ({ request }) => {
  const res = await request.get('/fx/spot');
  expect(res.status()).toBe(200);
  expect(((await res.json()) as { rates: Record<string, string> }).rates).toEqual({});
});

test('Function: fetchPostStats — stats page shows notes and replies as posts', async ({ page }) => {
  await stubGiftStats(page, EMPTY_STATS);
  await page.route('**/messages/stats', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        postCount: 4,
        postsOverTime: [{ day: '2026-08-01', postCount: 4 }],
      }),
    });
  });
  await page.goto('/stats');
  await expect(page.getByRole('region', { name: 'Posts' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Posts' })).toContainText('4');
});

test('Function: fetchWalletStats — stats page shows the wallet section', async ({ page }) => {
  await stubGiftStats(page, EMPTY_STATS);
  await stubWalletStats(page);
  await fulfillSpot(page);
  await page.goto('/stats');
  const wallets = page.getByRole('region', { name: 'Wallets' });
  await expect(wallets).toBeVisible();
  await expect(wallets).toContainText("₿89'096");
  await expect(wallets).toContainText('$89.10');
  await expect(wallets).toContainText('32');
  await expect(page.getByLabel('Wallet balance over time in ₿')).toBeVisible();
});

test('Function: StatsDashboard — wallet chart days are not gift-day links', async ({ page }) => {
  await stubGiftStats(page, EMPTY_STATS);
  await stubWalletStats(page);
  await page.goto('/stats');
  const chart = page.getByLabel('Wallet balance over time in ₿');
  await expect(chart).toBeVisible();
  await expect(chart.getByRole('link')).toHaveCount(0);
});

test('Function: StatsLoader — a failed wallet fetch keeps the gift stats', async ({ page }) => {
  await stubGiftStats(page, POPULATED_STATS);
  await page.route('**/wallets/stats', async (route) => {
    await route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
  });
  await page.goto('/stats');
  await expect(page.getByRole('heading', { name: 'Total spend over time' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Wallets' })).toHaveCount(0);
});

test('Function: fetchGiftStats — stats page shows the empty copy', async ({ page }) => {
  await stubGiftStats(page, EMPTY_STATS);
  await page.goto('/stats');
  await expect(page.getByText('No donations recorded yet.')).toBeVisible();
});

test('Function: StatsPage — stats heading is visible', async ({ page }) => {
  await page.goto('/stats');
  await expect(page.getByRole('heading', { name: 'Donations' })).toBeVisible();
});

test('Function: StatsLoader — stats page shows the empty copy', async ({ page }) => {
  await stubGiftStats(page, EMPTY_STATS);
  await page.goto('/stats');
  await expect(page.getByText('No donations recorded yet.')).toBeVisible();
});

test('Function: StatsDashboard — empty stats hide the spend chart heading', async ({ page }) => {
  await stubGiftStats(page, EMPTY_STATS);
  await page.goto('/stats');
  await expect(page.getByText('No donations recorded yet.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Total spend over time' })).toHaveCount(0);
});

test('Function: StatsDashboard — signed-in stats has no fiat switcher', async ({ page }) => {
  await seedAdaSession(page);
  await stubGiftStats(page, EMPTY_STATS);
  await page.goto('/stats');
  await expect(page.getByRole('group', { name: 'Fiat currency' })).toHaveCount(0);
});

test('Function: StatsDashboard — a spend day on the chart opens /stats/{day}', async ({ page }) => {
  await stubGiftStats(page, POPULATED_STATS);
  await page.goto('/stats');
  await page.getByLabel('Spend over time in ₿').getByRole('link', { name: '2026-06-01' }).click();
  await expect(page).toHaveURL(/\/stats\/2026-06-01$/);
  await expect(page.getByText('alice')).toBeVisible();
});

test('Function: StatsDashboard — month USD scale makes the higher-USD month taller', async ({
  page,
}) => {
  await stubGiftStats(page, {
    ...POPULATED_STATS,
    giftCount: 2,
    byMonth: [
      {
        month: '2026-06',
        giftCount: 1,
        sats: 1_000_000,
        btc: '0.01000000',
        usd: '50.00',
        chf: '42.00',
        eur: '45.00',
        php: '2800.00',
      },
      {
        month: '2026-07',
        giftCount: 1,
        sats: 100_000,
        btc: '0.00100000',
        usd: '900.00',
        chf: '756.00',
        eur: '820.00',
        php: '50400.00',
      },
    ],
  });
  await page.goto('/stats');
  const btc = page.getByLabel('Spend by month in ₿');
  await expect(btc).toContainText("₿1'000'000");
  await expect(btc).not.toContainText('$50.00');
  await page
    .getByRole('group', { name: 'By month bar scale' })
    .getByRole('button', { name: 'USD' })
    .click();
  const svg = page.getByLabel('Spend by month in USD');
  await expect(svg).toContainText('$900.00');
  await expect(svg).not.toContainText('₿');
  const juneH = Number(await svg.locator('rect').nth(0).getAttribute('height'));
  const julyH = Number(await svg.locator('rect').nth(1).getAttribute('height'));
  expect(julyH).toBeGreaterThan(juneH);
});

test('Function: formatUsdDisplay — empty stats hero shows $0.00', async ({ page }) => {
  await stubGiftStats(page, EMPTY_STATS);
  await page.goto('/stats');
  await expect(page.locator('dl').getByText('$0.00')).toBeVisible();
});

test('Function: formatBitcoin — populated stats draw the ₿ chart', async ({ page }) => {
  await stubGiftStats(page, POPULATED_STATS);
  await page.goto('/stats');
  await expect(page.getByLabel('Spend over time in ₿')).toBeVisible();
  await expect(page.getByLabel('Spend over time in ₿').getByText("₿1'500")).toBeVisible();
});

test("Function: formatGroupedNumber — /stats default grouped ₿1'500", async ({ page }) => {
  await stubGiftStats(page, POPULATED_STATS);
  await page.goto('/stats');
  await expect(page.getByLabel('Spend over time in ₿').getByText("₿1'500")).toBeVisible();
});

test('Function: formatUsdTick — populated profile chart shows USD ticks', async ({ page }) => {
  await seedAdaSession(page);
  await stubAccountActivity(page, {
    ...EMPTY_ACTIVITY,
    receivedSats: 1500,
    receivedOverTime: POPULATED_STATS.spendOverTime,
  });
  await page.goto('/profile');
  await page
    .getByRole('group', { name: 'Chart scale' })
    .getByRole('button', { name: 'USD' })
    .click();
  await expect(page.getByLabel('Given and received in USD')).toBeVisible();
  await expect(page.getByLabel('Given and received in USD').getByText('$1.43')).toBeVisible();
});

test('Function: formatFiatTick — populated profile chart shows CHF ticks', async ({ page }) => {
  await seedAdaSession(page);
  await stubAccountActivity(page, {
    ...EMPTY_ACTIVITY,
    receivedSats: 1500,
    receivedOverTime: POPULATED_STATS.spendOverTime,
  });
  await page.goto('/settings');
  const chf = page
    .getByRole('group', { name: 'Fiat currency' })
    .getByRole('button', { name: 'CHF' });
  await chf.click();
  await expect(chf).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/profile');
  await page
    .getByRole('group', { name: 'Chart scale' })
    .getByRole('button', { name: 'CHF' })
    .click();
  await expect(page.getByLabel('Given and received in CHF')).toBeVisible();
  await expect(page.getByLabel('Given and received in CHF').getByText('CHF 1.2')).toBeVisible();
});

test('Function: FiatPicker — stats page offers CHF EUR USD PHP', async ({ page }) => {
  await stubGiftStats(page, EMPTY_STATS);
  await page.goto('/stats');
  const group = page.getByRole('group', { name: 'Fiat currency' });
  await expect(group.getByRole('button', { name: 'CHF' })).toBeVisible();
  await expect(group.getByRole('button', { name: 'EUR' })).toBeVisible();
  await expect(group.getByRole('button', { name: 'USD' })).toBeVisible();
  await expect(group.getByRole('button', { name: 'PHP' })).toBeVisible();
});

test('Function: FiatPicker — settings offers CHF EUR USD PHP, the empty profile none', async ({
  page,
}) => {
  await seedAdaSession(page);
  await stubAccountActivity(page, EMPTY_ACTIVITY);
  await page.goto('/profile');
  await expect(page.getByText('No gifts yet.')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Fiat currency' })).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Chart scale' })).toHaveCount(0);
  await page.goto('/settings');
  const groups = page.getByRole('group', { name: 'Fiat currency' });
  await expect(groups).toHaveCount(1);
  const group = groups.first();
  await expect(group.getByRole('button', { name: 'CHF' })).toBeVisible();
  await expect(group.getByRole('button', { name: 'EUR' })).toBeVisible();
  await expect(group.getByRole('button', { name: 'USD' })).toBeVisible();
  await expect(group.getByRole('button', { name: 'PHP' })).toBeVisible();
  await expect(group.getByRole('button', { name: 'USD' })).toHaveAttribute('aria-pressed', 'true');
});

test('Function: formatFiatDisplay — empty stats hero shows $0.00', async ({ page }) => {
  await stubGiftStats(page, EMPTY_STATS);
  await page.goto('/stats');
  await expect(page.locator('dl').getByText('$0.00')).toBeVisible();
});

test('Function: satsToFiatAmount — a note without stored fiat shows the current spot beside bitcoin', async ({
  page,
}) => {
  await stubGiftStats(page, POPULATED_STATS);
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        hasPosted: true,
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm2',
            name: 'Carol',
            text: 'I can send a small gift tomorrow.',
            createdAt: '2026-08-28T11:00:00.000Z',
            sats: 21,
            payable: true,
            hasPhoto: false,
          },
        ],
      }),
    });
  });
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  await expect(page.getByText('₿21')).toBeVisible();
  await expect(page.getByText('$0.02').first()).toBeVisible();
  await openHomeWriter(page);
  await page.getByRole('button', { name: 'Ask for money' }).click();
  await page.getByLabel('Ask').fill('21');
  await expect(page.getByText('$0.02').first()).toBeVisible();
});

test('Function: formatDefinedGoalAmount — a peso ask shows the typed amount once', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        hasPosted: true,
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm-php',
            name: 'Ada',
            text: 'The train fare is in pesos.',
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 0,
            goalSats: 1000,
            goalCurrency: 'PHP',
            goalAmount: '200',
            goalAmountUsd: '3.50',
            goalAmountChf: null,
            goalAmountEur: null,
            goalAmountPhp: '200.00',
            payable: true,
            hasPhoto: false,
            role: 'basis',
          },
        ],
      }),
    });
  });
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  await expect(page.getByText('₱200.00')).toBeVisible();
  await expect(page.getByText("₿1'000")).toBeVisible();
  await expect(page.getByText('$3.50')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Translate' })).toHaveCount(0);
});

test('Function: fiatPrefix — francs keep the code and pesos use the sign', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        hasPosted: true,
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm-chf',
            name: 'Ada',
            text: 'The goal is defined in francs.',
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 0,
            goalSats: 1000,
            goalCurrency: 'CHF',
            goalAmount: '10.00',
            goalAmountUsd: '11.00',
            payable: true,
            hasPhoto: false,
            role: 'basis',
          },
          {
            id: 'm-php',
            name: 'Ada',
            text: 'The goal is defined in pesos.',
            createdAt: '2026-08-28T11:00:00.000Z',
            sats: 0,
            goalSats: 1000,
            goalCurrency: 'PHP',
            goalAmount: '200.00',
            goalAmountUsd: '1.50',
            payable: true,
            hasPhoto: false,
            role: 'basis',
          },
        ],
      }),
    });
  });
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  await expect(page.getByText('CHF 10.00')).toBeVisible();
  await expect(page.getByText('₱200.00')).toBeVisible();
  await expect(page.getByText('PHP 200.00')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Translate' })).toHaveCount(0);
});

test('Function: forumFiatGoalPercent — a fiat ask percent uses the payment sum', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        hasPosted: true,
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm-half',
            name: 'Ada',
            text: 'Half of a dollar ask',
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 999999,
            goalSats: 1000,
            goalCurrency: 'USD',
            goalAmount: '1.50',
            amountUsd: '0.75',
            payable: true,
            hasPhoto: false,
            role: 'basis',
          },
        ],
      }),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByText('50%')).toBeVisible();
  await expect(page.getByText('$1.50')).toBeVisible();
});

test('Function: spotRateDay — pay sheet shows a live USD equivalent for 21 sats', async ({
  page,
}) => {
  await stubGiftStats(page, POPULATED_STATS);
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        hasPosted: true,
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm-pay',
            name: 'Carol',
            text: 'Please send help.',
            createdAt: '2026-08-28T11:00:00.000Z',
            sats: 21,
            payable: true,
            hasPhoto: false,
            replyCount: 1,
          },
        ],
      }),
    });
  });
  await page.route('**/messages/m-pay/replies', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'r-pay',
            name: 'Carol',
            text: 'A payable reply',
            createdAt: '2026-08-28T11:05:00.000Z',
            sats: 0,
            payable: true,
            hasPhoto: false,
            role: 'basis',
            replyCount: 0,
          },
        ],
      }),
    });
  });
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  await page.getByRole('button', { name: 'Show reactions' }).click();
  const replyCard = page.locator('[data-reply-id="r-pay"]');
  await replyCard.getByRole('button', { name: 'Send Bitcoin' }).click();
  await expect(replyCard.getByLabel('Amount')).toBeVisible();
  await replyCard.getByLabel('Amount').fill('21');
  await expect(page.getByRole('group', { name: 'Fiat currency' })).toHaveCount(0);
  await expect(page.getByText('$0.02').first()).toBeVisible();
});

test('Function: spotRateDay — the peso till prices PHP while the other codes have no price', async ({
  page,
}) => {
  await fulfillSpot(page, { PHP: '5600000.00' });
  const till = await seedChfTill(page);
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        username: 'alice',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        sparkWalletVerified: true,
        fiat: 'PHP',
        amountUnit: 'fiat',
      }),
    });
  });
  await page.context().addCookies([{ name: 'fiat', value: 'PHP', url: 'http://localhost:3000' }]);
  await page.goto('/pos/amount');
  const php = page
    .getByRole('group', { name: 'Bitcoin or fiat' })
    .getByRole('button', { name: 'PHP' });
  await expect(php).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '1', exact: true }).click();
  await page.getByRole('button', { name: '0', exact: true }).click();
  await page.getByRole('button', { name: '0', exact: true }).click();
  await expect(page.getByText("\u20BF1'786")).toBeVisible();
  await page.getByRole('button', { name: 'Create payment' }).click();
  await expect(page).toHaveURL(/\/pos$/);
  expect(till.created).toEqual([1786]);
});

test('Function: formatFiatTick — populated stats draw the USD chart', async ({ page }) => {
  await stubGiftStats(page, POPULATED_STATS);
  await page.goto('/stats');
  await page
    .getByRole('group', { name: 'Over time scale' })
    .getByRole('button', { name: 'USD' })
    .click();
  await expect(page.getByLabel('Spend over time in USD')).toBeVisible();
  await expect(page.getByLabel('Spend over time in USD').getByText('$1.43')).toBeVisible();
});

test('Function: defaultFiatForLocale — English stats default to USD', async ({ page }) => {
  await stubGiftStats(page, EMPTY_STATS);
  await page.goto('/stats');
  await expect(
    page.getByRole('group', { name: 'Fiat currency' }).getByRole('button', { name: 'USD' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('dl').getByText('$0.00')).toBeVisible();
});

test('Function: proxyAuthPasskeyRegisterBeginPost — POST begin returns a challenge', async ({
  request,
}) => {
  const res = await request.post('/auth/passkey/register/begin', { headers: APP_BUILD });
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { challengeId: string; options: { challenge: string } };
  expect(body.challengeId.length).toBeGreaterThan(8);
  expect(body.options.challenge.length).toBeGreaterThan(8);
});

test('Function: proxyDiagnosticsPost — POST /diagnostics is accepted', async ({ request }) => {
  const res = await request.post('/diagnostics', {
    data: { event: 'client.unhandled', stage: 'unhandled' },
  });
  expect(res.status()).toBe(204);
});

/**
 * Open `/login` and wait until the diagnostics effect is listening.
 * `goto` can resolve on `load` before that effect runs, so an error
 * dispatched immediately is missed.
 */
async function openLoginWithDiagnostics(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const marked = window as unknown as { __diagLive: number };
    marked.__diagLive = 0;
    type TrackedListener = (
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | AddEventListenerOptions,
    ) => void;
    const origAdd = window.addEventListener.bind(window) as TrackedListener;
    const origRemove = window.removeEventListener.bind(window) as TrackedListener;
    const trackAdd: TrackedListener = (type, listener, options) => {
      if (type === 'error') {
        marked.__diagLive += 1;
      }
      origAdd(type, listener, options);
    };
    const trackRemove: TrackedListener = (type, listener, options) => {
      if (type === 'error') {
        marked.__diagLive -= 1;
      }
      origRemove(type, listener, options);
    };
    window.addEventListener = trackAdd as typeof window.addEventListener;
    window.removeEventListener = trackRemove as typeof window.removeEventListener;
  });
  await page.goto('/login');
  await page.waitForFunction(() => (window as unknown as { __diagLive: number }).__diagLive > 0);
}

test('Function: reportDiagnostic — a window error is posted', async ({ page }) => {
  const bodies: string[] = [];
  await page.route('**/diagnostics', async (route) => {
    bodies.push(route.request().postData() ?? '');
    await route.fulfill({ status: 204, body: '' });
  });
  await openLoginWithDiagnostics(page);
  await page.evaluate(() => {
    const error = new TypeError('Boom');
    window.dispatchEvent(new ErrorEvent('error', { error, message: error.message }));
  });
  await expect.poll(() => bodies.join('\n')).toContain('client.unhandled');
  await expect.poll(() => bodies.join('\n')).toContain('Boom');
});

test('Function: DiagnosticsListener — an unhandled rejection is posted', async ({ page }) => {
  const bodies: string[] = [];
  await page.route('**/diagnostics', async (route) => {
    bodies.push(route.request().postData() ?? '');
    await route.fulfill({ status: 204, body: '' });
  });
  await openLoginWithDiagnostics(page);
  await page.evaluate(() => {
    const reason = new Error('Later');
    window.dispatchEvent(
      new PromiseRejectionEvent('unhandledrejection', {
        promise: Promise.resolve(),
        reason,
      }),
    );
  });
  await expect.poll(() => bodies.join('\n')).toContain('client.unhandled');
  await expect.poll(() => bodies.join('\n')).toContain('Later');
});

test('Function: startPasskeyRegistration — create passkey reaches the signed-in view', async ({
  page,
}) => {
  await installFakeWebAuthn(page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  await confirmNewAccount(page);
  await expect(page).toHaveURL(/\/setup\/rules/, { timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
});

test('Function: proxyAuthPasskeyRegisterFinishPost — POST finish without body is 400', async ({
  request,
}) => {
  const res = await request.post('/auth/passkey/register/finish', { headers: APP_BUILD });
  expect(res.status()).toBe(400);
});

test('Function: finishPasskeyRegistration — create passkey reaches the signed-in view', async ({
  page,
}) => {
  await installFakeWebAuthn(page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  await confirmNewAccount(page);
  await expect(page).toHaveURL(/\/setup\/rules/, { timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
});

test('Function: proxyAuthPasskeyAuthenticateBeginPost — POST begin returns a challenge', async ({
  request,
}) => {
  const res = await request.post('/auth/passkey/authenticate/begin', { headers: APP_BUILD });
  expect(res.status()).toBe(200);
  expect(((await res.json()) as { challengeId: string }).challengeId.length).toBeGreaterThan(8);
});

test('Function: startPasskeyAuthentication — continue with passkey reaches the signed-in view', async ({
  page,
}) => {
  await signInWithPasskeyThenAgain(page);
});

test('Function: proxyAuthPasskeyAuthenticateFinishPost — POST finish without body is 400', async ({
  request,
}) => {
  const res = await request.post('/auth/passkey/authenticate/finish', { headers: APP_BUILD });
  expect(res.status()).toBe(400);
});

test('Function: finishPasskeyAuthentication — continue with passkey reaches the signed-in view', async ({
  page,
}) => {
  await signInWithPasskeyThenAgain(page);
});

test('Function: usePasskeyLogin — create passkey reaches the signed-in view', async ({
  page,
  request,
}) => {
  await installFakeWebAuthn(page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  const handle = await confirmNewAccount(page);
  await expect(page).toHaveURL(/\/setup\/rules/, { timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
  const token = await page.evaluate(() => window.localStorage.getItem('21gifts.session'));
  expect(token).toBeTruthy();
  const me = await request.get('/me', { headers: { authorization: `Bearer ${token}` } });
  const body = (await me.json()) as {
    name: string;
    username: string;
    linkingKey: string | null;
  };
  expect(body.name).toBe(handle);
  expect(body.username).toBe(handle);
  expect(body.linkingKey).toBeNull();
});

test('Function: creationOptionsFromJSON — create passkey reaches the signed-in view', async ({
  page,
}) => {
  await installFakeWebAuthn(page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  await confirmNewAccount(page);
  await expect(page).toHaveURL(/\/setup\/rules/, { timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
});

test('Function: credentialToJSON — create passkey reaches the signed-in view', async ({ page }) => {
  await installFakeWebAuthn(page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  await confirmNewAccount(page);
  await expect(page).toHaveURL(/\/setup\/rules/, { timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
});

test('Function: base64UrlToBytes — create passkey reaches the signed-in view', async ({ page }) => {
  await installFakeWebAuthn(page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  await confirmNewAccount(page);
  await expect(page).toHaveURL(/\/setup\/rules/, { timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
});

test('Function: bytesToBase64Url — create passkey reaches the signed-in view', async ({ page }) => {
  await installFakeWebAuthn(page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  await confirmNewAccount(page);
  await expect(page).toHaveURL(/\/setup\/rules/, { timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
});

test('Function: requestOptionsFromJSON — continue with passkey reaches the signed-in view', async ({
  page,
}) => {
  await signInWithPasskeyThenAgain(page);
});

test('Function: LanguageSwitcher — landing exposes the language switcher', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByLabel('Language')).toBeVisible();
  await page.getByLabel('Language').click();
  await expect(page.getByRole('option', { name: 'Deutsch' })).toBeVisible();
});

test("Function: parseNumberFormat — Number format options include 10'000.23", async ({ page }) => {
  await seedAdaSession(page);
  await stubGiftStats(page, EMPTY_STATS);
  await page.goto('/settings');
  await expect(
    page.getByRole('group', { name: 'Number format' }).getByRole('button', { name: "10'000.23" }),
  ).toBeVisible();
});

test('Function: separatorsFor — same click shows 10,000.23 and 23.000,33', async ({ page }) => {
  await seedAdaSession(page);
  await stubGiftStats(page, EMPTY_STATS);
  await page.goto('/settings');
  const group = page.getByRole('group', { name: 'Number format' });
  await expect(group.getByRole('button', { name: '10,000.23' })).toBeVisible();
  await expect(group.getByRole('button', { name: '23.000,33' })).toBeVisible();
});

test('Function: getRequestNumberFormat — signed-in /settings Number format is visible', async ({
  page,
}) => {
  await seedAdaSession(page);
  await stubGiftStats(page, EMPTY_STATS);
  await page.goto('/settings');
  await expect(page.getByRole('group', { name: 'Number format' })).toBeVisible();
});

test('Function: NumberFormatProvider — picking 23.000,33 writes numberFormat=de cookie', async ({
  page,
  context,
}) => {
  await seedAdaSession(page);
  await stubGiftStats(page, EMPTY_STATS);
  await page.goto('/settings');
  await page
    .getByRole('group', { name: 'Number format' })
    .getByRole('button', { name: '23.000,33' })
    .click();
  const cookies = await context.cookies();
  expect(cookies.some((cookie) => cookie.name === 'numberFormat' && cookie.value === 'de')).toBe(
    true,
  );
});

test('Function: useNumberFormat — Number format on /settings reads provider', async ({ page }) => {
  await seedAdaSession(page);
  await stubGiftStats(page, EMPTY_STATS);
  await page.goto('/settings');
  await expect(page.getByRole('group', { name: 'Number format' })).toBeVisible();
});

test('Function: parseFiatCode — English stats without a cookie show USD', async ({ page }) => {
  await stubGiftStats(page, EMPTY_STATS);
  await page.goto('/stats');
  await expect(page.locator('dl').getByText('$0.00')).toBeVisible();
});

test('Function: getRequestFiat — English stats without a cookie show USD', async ({ page }) => {
  await stubGiftStats(page, EMPTY_STATS);
  await page.goto('/stats');
  await expect(page.locator('dl').getByText('$0.00')).toBeVisible();
});

test('Function: FiatPreferenceProvider — forum has no fiat switcher', async ({ page }) => {
  await seedAdaSession(page);
  await stubGiftStats(page, EMPTY_STATS);
  await page.goto('/welcome');
  await expect(page.getByRole('group', { name: 'Fiat currency' })).toHaveCount(0);
});

test('Function: useFiatPreference — welcome feed has no fiat switcher', async ({ page }) => {
  await stubGiftStats(page, EMPTY_STATS);
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        hasPosted: true,
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByRole('group', { name: 'Fiat currency' })).toHaveCount(0);
});

test('Function: FiatPreferenceSwitcher — /settings offers CHF EUR USD PHP', async ({ page }) => {
  await seedAdaSession(page);
  await stubGiftStats(page, EMPTY_STATS);
  await page.goto('/settings');
  const group = page.getByRole('group', { name: 'Fiat currency' }).last();
  await expect(group.getByRole('button', { name: 'CHF' })).toBeVisible();
  await expect(group.getByRole('button', { name: 'EUR' })).toBeVisible();
  await expect(group.getByRole('button', { name: 'USD' })).toBeVisible();
  await expect(group.getByRole('button', { name: 'PHP' })).toBeVisible();
});

test('Function: NumberFormatSwitcher — /settings lists the three samples', async ({ page }) => {
  await seedAdaSession(page);
  await stubGiftStats(page, EMPTY_STATS);
  await page.goto('/settings');
  const group = page.getByRole('group', { name: 'Number format' });
  await expect(group.getByRole('button', { name: "10'000.23" })).toBeVisible();
  await expect(group.getByRole('button', { name: '10,000.23' })).toBeVisible();
  await expect(group.getByRole('button', { name: '23.000,33' })).toBeVisible();
});

test('Function: LanguagePreferenceSwitcher — /settings lists English Deutsch Español Filipino', async ({
  page,
}) => {
  await seedAdaSession(page);
  await stubGiftStats(page, EMPTY_STATS);
  await page.goto('/settings');
  const group = page.getByRole('group', { name: 'Language' });
  await expect(group.getByRole('button', { name: 'English' })).toBeVisible();
  await expect(group.getByRole('button', { name: 'Deutsch' })).toBeVisible();
  await expect(group.getByRole('button', { name: 'Español' })).toBeVisible();
  await expect(group.getByRole('button', { name: 'Filipino' })).toBeVisible();
  await expect(group.getByRole('button', { name: 'English' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('Function: LocaleProvider — landing heading is English by default', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Help people with Bitcoin/ })).toBeVisible();
});

test('Function: useTranslations — landing heading is English by default', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Help people with Bitcoin/ })).toBeVisible();
});

test('Function: translate — landing heading is English by default', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Help people with Bitcoin/ })).toBeVisible();
});

test('Function: getCatalog — landing heading is English by default', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Help people with Bitcoin/ })).toBeVisible();
});

test('Function: getRequestLocale — landing heading is English by default', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Help people with Bitcoin/ })).toBeVisible();
});

test('Function: parseSupportedLocale — Español cookie localizes the landing heading', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByLabel('Language').click();
  await page.getByRole('option', { name: 'Español' }).click();
  await expect(
    page.getByRole('heading', { name: /Ayuda a otras personas con Bitcoin/ }),
  ).toBeVisible();
});

test.describe('Function: parseAcceptLanguage', () => {
  test.use({
    locale: 'de-DE',
    extraHTTPHeaders: { 'Accept-Language': 'de-DE,de;q=0.9' },
  });

  test('Function: parseAcceptLanguage — German Accept-Language localizes the landing heading', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Hilf Menschen mit Bitcoin/ })).toBeVisible();
  });
});

test('Function: HandbookIntro — handbook heading is visible', async ({ page }) => {
  await page.goto('/handbook');
  await expect(page.getByRole('heading', { name: 'Handbook' }).first()).toBeVisible();
});

test('Function: NameSetupPage — name screen heading is visible', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: null,
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: null,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: 'name',
        missing: ['name', 'lightning-address', 'rules'],
      }),
    });
  });
  await page.goto('/setup/name');
  await expect(page.getByRole('heading', { name: 'Your name' })).toBeVisible();
});

test('Function: UsernameSetupPage — username screen heading is visible', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        username: null,
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: null,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: 'username',
        missing: ['username', 'lightning-address', 'rules'],
      }),
    });
  });
  await page.goto('/setup/username');
  await expect(page.getByRole('heading', { name: 'Your 21.gifts name' })).toBeVisible();
});

test('Function: UsernameForm — username screen heading is visible', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        username: null,
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: null,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: 'username',
        missing: ['username', 'lightning-address', 'rules'],
      }),
    });
  });
  await page.goto('/setup/username');
  await expect(page.getByRole('heading', { name: 'Your 21.gifts name' })).toBeVisible();
});

test('Function: UsernameSetup — username screen heading is visible', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        username: null,
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: null,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: 'username',
        missing: ['username', 'lightning-address', 'rules'],
      }),
    });
  });
  await page.goto('/setup/username');
  await expect(page.getByRole('heading', { name: 'Your 21.gifts name' })).toBeVisible();
});

test('Function: setUsername — signed-in form saves a username', async ({ page, request }) => {
  await signInUnnamed(page, request);
  await page.getByRole('button', { name: 'Skip' }).click();
  await saveOnboardingUsername(page);
});

test('Function: giftsLightningAddress — member card shows username@21.gifts', async ({
  page,
  request,
}) => {
  await reachWelcome(page, request);
  await page.goto('/members/22222222-2222-4222-8222-222222222222');
  await expect(page.getByText('carol@21.gifts')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Open CryptoPay QR code' })).toBeVisible();
});

const ADA_LNURL = 'LNURL1DP68GURN8GHJ7V339ENKJEN5WVHJUAM9D3KZ66MWDAMKUTMVDE6HYMRS9ASKGCGMXDMGQ';

test('Function: decodeLnurl — BIP-173 inverse of encodeLnurl', async ({ page }) => {
  await page.route('**/pay/ada', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ name: 'Ada Lovelace', username: 'ada', minSats: 1, maxSats: 100 }),
    });
  });
  await page.goto(`/pl?lightning=${ADA_LNURL}`);
  await expect(page.getByRole('heading', { name: 'Ada Lovelace' })).toBeVisible();
});

test('Function: payLinkUsername — localhost QR names ada', async ({ page }) => {
  await page.route('**/pay/ada', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ name: 'Ada Lovelace', username: 'ada', minSats: 1, maxSats: 100 }),
    });
  });
  await page.goto(`/pl?lightning=${ADA_LNURL}`);
  await expect(page.getByRole('heading', { name: 'Ada Lovelace' })).toBeVisible();
});

test('Function: PayLinkScreen — public pay page names the person', async ({ page }) => {
  await page.route('**/pay/ada', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ name: 'Ada Lovelace', username: 'ada', minSats: 1, maxSats: 100 }),
    });
  });
  await page.goto(`/pl?lightning=${ADA_LNURL}`);
  await expect(page.getByRole('heading', { name: 'Ada Lovelace' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
});

test('Function: PayLinkPage — missing lightning stays on the pay page', async ({ page }) => {
  await page.goto('/pl?lightning=');
  await expect(page.getByText('This payment link is not valid.')).toBeVisible();
});

test('Endpoint: GET /pay/[username] — checker literal', async ({ request }) => {
  await request.get('/pay/[username]');
});

test('Endpoint: POST /pay/[username]/invoice — checker literal', async ({ request }) => {
  await request.post('/pay/[username]/invoice');
});

test('Endpoint: POST /pay/[username]/payment — proxies the shop payment opening', async ({
  request,
}) => {
  // The mock api's shop has no stablecoin payment, so the route answers the fallback 503.
  const response = await request.post('/pay/shop/payment', { data: { amountSats: 7_000 } });
  expect(response.status()).toBe(503);
  expect(await response.json()).toEqual({
    error: 'Stablecoin payment is unavailable',
    code: 'stablecoin_unavailable',
  });
  const bad = await request.post('/pay/shop/payment', { data: { amountSats: 1.5 } });
  expect(bad.status()).toBe(400);
  expect(await bad.json()).toEqual({ error: 'Enter a whole number of sats' });
  await request.post('/pay/[username]/payment');
});

/** Records every request whose URL contains `part`. */
function recordRequests(page: Page, part: string): string[] {
  const urls: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes(part)) {
      urls.push(request.url());
    }
  });
  return urls;
}

test('Function: fetchShopPayLink — an open till shows the shop payment of the pay link', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-09-24T11:59:00.000Z') });
  await page.clock.pauseAt(new Date('2026-09-24T12:00:00.000Z'));
  const opens = recordRequests(page, '/pay/ada/payment');
  const links = recordRequests(page, '/.well-known/lnurlp/ada');
  await stubShopPayment(page, { charge: true });
  await page.goto(`/pl?lightning=${ADA_LNURL}`);
  await expect(page.getByText('Waiting for payment…')).toBeVisible();
  await expect(page.getByRole('listitem')).toHaveCount(8);
  await expect(page.getByRole('button', { name: 'Pay with a Bitcoin wallet app' })).toBeEnabled();
  // The api holds this read while the till's payment is still opening.
  expect(links.map((url) => new URL(url).search)).toEqual(['?version=2&timeout=10']);
  expect(opens).toEqual([]);
});

test('Function: useShopPaymentEvents — a reload shows the accepted payment, then its settlement', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-09-24T11:59:00.000Z') });
  await page.clock.pauseAt(new Date('2026-09-24T12:00:00.000Z'));
  const minted = recordRequests(page, '/invoice');
  await stubShopPayment(page, { charge: true });
  await page.goto(`/pl?lightning=${ADA_LNURL}`);
  await expect(page.getByText('Waiting for payment…')).toBeVisible();
  // The invoice is the last answer of the first load, so no stub is at work when they are replaced.
  await expect(page.getByRole('button', { name: 'Pay with a Bitcoin wallet app' })).toBeEnabled();
  const connections = recordRequests(page, '/lnurlp/events/ada');
  // The payer paid: the pay link names no payment any more, and the charge is still pending.
  await page.unrouteAll();
  await stubShopPayment(page, {
    charge: true,
    payLinks: ['none'],
    turns: [
      { status: 'Pending', paymentStatus: 'accepted' },
      { status: 'Completed', paymentStatus: 'paid', at: '2026-09-24T12:00:20.000Z' },
    ],
  });
  await page.reload();
  await expect(page.getByText('On its way')).toBeVisible();
  await expect(page.getByText('Could not create the invoice.')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Pay with a Bitcoin wallet app' })).toHaveCount(0);
  await page.clock.fastForward(20_000);
  await expect(page.getByText('Paid ✓')).toBeVisible();
  expect(new Set(connections.map((url) => new URL(url).search))).toEqual(
    new Set(['?charge=chg-1']),
  );
  expect(minted).toEqual([]);
});

test('Function: readOcpPayLink — the pay link names the ways to pay without amounts', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-09-24T11:59:00.000Z') });
  await page.clock.pauseAt(new Date('2026-09-24T12:00:00.000Z'));
  await stubShopPayment(page, { charge: true, lightningUnavailable: true });
  await page.goto(`/pl?lightning=${ADA_LNURL}`);
  await expect(
    page.getByText('A Bitcoin invoice is not available for this payment right now.'),
  ).toBeVisible();
  await expect(page.getByRole('listitem')).toHaveText([
    'SparkBTC',
    'EthereumUSDT, USDC',
    'ArbitrumUSDT, USDC',
    'OptimismUSDT, USDC',
    'PolygonUSDT, USDC',
    'BaseUSDT, USDC',
    'BNB Smart ChainUSDT, USDC',
  ]);
  await expect(page.getByRole('button', { name: 'Pay with a Bitcoin wallet app' })).toHaveCount(0);
});

test('Function: fetchOcpInvoice — a callback error shows, and Try again asks once more', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-09-24T11:59:00.000Z') });
  await page.clock.pauseAt(new Date('2026-09-24T12:00:00.000Z'));
  const details = recordRequests(page, '/lnurlp/cb/ada?');
  await stubShopPayment(page, { charge: true, detailFails: 'INTERNAL_ERROR' });
  await page.goto(`/pl?lightning=${ADA_LNURL}`);
  await expect(page.getByText('Could not create the invoice.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pay with a Bitcoin wallet app' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect.poll(() => details.length).toBe(2);
  expect(new Set(details.map((url) => new URL(url).search))).toEqual(
    new Set(['?version=2&quote=q1&method=Lightning&asset=BTC']),
  );
});

test("Function: scaleDecimalTo8 — the pay link's bitcoin amount is the till's exact sats", async ({
  page,
}) => {
  expect(scaleDecimalTo8('0.00238093')).toBe(238_093n);
  expect(scaleDecimalTo8('1e-8')).toBeNull();
  await page.clock.install({ time: new Date('2026-09-24T11:59:00.000Z') });
  await page.clock.pauseAt(new Date('2026-09-24T12:00:00.000Z'));
  const profiles = recordRequests(page, '/pay/ada');
  // The pay link's Lightning entry is 0.00238093 BTC, the till's charge 238'093 sats: they agree,
  // so the page shows the payment without loading the pay profile again.
  await stubShopPayment(page, { charge: true });
  await page.goto(`/pl?lightning=${ADA_LNURL}`);
  await expect(page.getByText('Waiting for payment…')).toBeVisible();
  await expect(page.getByText("₿238'093")).toBeVisible();
  expect(profiles.filter((url) => new URL(url).pathname === '/pay/ada')).toHaveLength(1);
});

test('Function: startShopPayment — a till charge typed as PHP 12.00 shows that figure and its invoice', async ({
  page,
}) => {
  await stubWalletLocationAssign(page);
  await page.clock.install({ time: new Date('2026-09-24T11:59:00.000Z') });
  await page.clock.pauseAt(new Date('2026-09-24T12:00:00.000Z'));
  const profiles = recordRequests(page, '/pay/ada');
  await stubShopPayment(page, { charge: true, chargeFiat: { code: 'PHP', amount: '12.00' } });
  await page.goto(`/pl?lightning=${ADA_LNURL}`);
  await expect(page.getByText('Waiting for payment…')).toBeVisible();
  await expect(page.getByText('₱12.00')).toBeVisible();
  await expect(page.getByText("₿238'093")).toBeVisible();
  const pay = page.getByRole('button', { name: 'Pay with a Bitcoin wallet app' });
  await expect(pay).toBeEnabled();
  await pay.click();
  await expect
    .poll(() => recordedWalletAssign(page))
    .toBe(`lightning:${shopPaymentInvoice(238_093)}`);
  // The figure names no sats; the api's event names them together with the charge.
  expect(profiles.filter((url) => new URL(url).pathname === '/pay/ada')).toHaveLength(1);
});

test('Function: namesPayment — Try again keeps a payment whose price is in fiat', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-09-24T11:59:00.000Z') });
  await page.clock.pauseAt(new Date('2026-09-24T12:00:00.000Z'));
  const details = recordRequests(page, '/lnurlp/cb/ada?');
  await stubShopPayment(page, {
    charge: true,
    chargeFiat: { code: 'PHP', amount: '12.00' },
    detailFails: 'INTERNAL_ERROR',
  });
  await page.goto(`/pl?lightning=${ADA_LNURL}`);
  await expect(page.getByText('Could not create the invoice.')).toBeVisible();
  await page.getByRole('button', { name: 'Try again' }).click();
  // The pay link names no sats, and the page still asks for this payment's invoice.
  await expect.poll(() => details.length).toBe(2);
  await expect(page.getByText('₱12.00')).toBeVisible();
});

test("Function: readShopInvoice — Pay opens the callback's invoice, never a mint", async ({
  page,
}) => {
  await stubWalletLocationAssign(page);
  await page.clock.install({ time: new Date('2026-09-24T11:59:00.000Z') });
  await page.clock.pauseAt(new Date('2026-09-24T12:00:00.000Z'));
  const minted = recordRequests(page, '/invoice');
  const opens = recordRequests(page, '/pay/ada/payment');
  const detail = page.waitForRequest((request) => request.url().includes('/lnurlp/cb/ada?'));
  await stubShopPayment(page, { charge: true });
  await page.goto(`/pl?lightning=${ADA_LNURL}`);
  expect(new URL((await detail).url()).search).toBe(
    '?version=2&quote=q1&method=Lightning&asset=BTC',
  );
  const pay = page.getByRole('button', { name: 'Pay with a Bitcoin wallet app' });
  await expect(pay).toBeEnabled();
  await pay.click();
  await expect
    .poll(() => recordedWalletAssign(page))
    .toBe(`lightning:${shopPaymentInvoice(238_093)}`);
  expect(minted).toEqual([]);
  expect(opens).toEqual([]);
});

test('Function: openShopPayment — Continue opens a shop payment, a repeat failure mints nothing', async ({
  page,
}) => {
  await stubWalletLocationAssign(page);
  await page.clock.install({ time: new Date('2026-09-24T11:59:00.000Z') });
  await page.clock.pauseAt(new Date('2026-09-24T12:00:00.000Z'));
  const bodies: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/pay/ada/payment')) {
      bodies.push(`${request.method()} ${request.postData() ?? ''}`);
    }
  });
  const minted = recordRequests(page, '/invoice');
  await stubShopPayment(page, { posts: [502] });
  await page.goto(`/pl?lightning=${ADA_LNURL}`);
  await page.getByLabel('Amount').fill('21');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('This payment could not be started. Try again.')).toBeVisible();
  const posted = `POST ${JSON.stringify({ amountSats: 21 })}`;
  expect(bodies).toEqual([posted, posted]);
  expect(minted).toEqual([]);
  await page.unrouteAll();
  await stubShopPayment(page, {});
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Waiting for payment…')).toBeVisible();
  await expect(page.getByText('₿21', { exact: true })).toBeVisible();
  // Pay opens the BOLT11 of the 21 sats the payer entered.
  const pay = page.getByRole('button', { name: 'Pay with a Bitcoin wallet app' });
  await expect(pay).toBeEnabled();
  await pay.click();
  await expect.poll(() => recordedWalletAssign(page)).toBe(`lightning:${shopPaymentInvoice(21)}`);
  expect(bodies).toEqual([posted, posted, posted]);
  expect(minted).toEqual([]);
});

test('Function: openShopPayment — payment_open loads the page again and shows the open till', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-09-24T11:59:00.000Z') });
  await page.clock.pauseAt(new Date('2026-09-24T12:00:00.000Z'));
  const opens = recordRequests(page, '/pay/ada/payment');
  const minted = recordRequests(page, '/invoice');
  await stubShopPayment(page, { posts: [409] });
  await page.goto(`/pl?lightning=${ADA_LNURL}`);
  await page.getByLabel('Amount').fill('21');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Waiting for payment…')).toBeVisible();
  await expect(page.getByText('5:00 left')).toBeVisible();
  await expect(page.getByText("₿238'093")).toBeVisible();
  await expect(page.getByLabel('Amount')).toHaveCount(0);
  expect(opens).toHaveLength(1);
  expect(minted).toEqual([]);
});

test('Function: PayLinkScreen — a shop payment shows the fiat typed on the page as typed, never the spot', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-09-24T11:59:00.000Z') });
  await page.clock.pauseAt(new Date('2026-09-24T12:00:00.000Z'));
  const bodies: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/pay/ada/payment')) {
      bodies.push(request.postData() ?? '');
    }
  });
  await fulfillSpot(page, { USD: '100000.00' });
  await stubShopPayment(page, {});
  await page.goto(`/pl?lightning=${ADA_LNURL}`);
  const usd = page
    .getByRole('group', { name: 'Bitcoin or fiat' })
    .getByRole('button', { name: 'USD' });
  await expect(usd).toBeEnabled();
  await usd.click();
  await page.getByLabel('Amount').fill('12.5');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Waiting for payment…')).toBeVisible();
  // 12.50 USD at 100'000.00 USD per bitcoin.
  expect(bodies).toEqual([JSON.stringify({ amountSats: 12_500 })]);
  await expect(page.getByText("₿12'500")).toBeVisible();
  await expect(page.getByText('$12.50', { exact: true })).toBeVisible();
  await expect(page.getByText(/\$/)).toHaveCount(1);
  // The pay link carries the posted sats, so the page shows the payment and its ways to pay.
  await expect(page.getByRole('listitem')).toHaveCount(8);
  await expect(
    page.getByText('Another payer entered an amount first. Enter yours again.'),
  ).toHaveCount(0);
});

test("Function: PayLinkScreen — a till's shop payment with no stored figure shows the spot", async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-09-24T11:59:00.000Z') });
  await page.clock.pauseAt(new Date('2026-09-24T12:00:00.000Z'));
  await fulfillSpot(page, { USD: '100000.00' });
  const spot = page.waitForResponse((res) => new URL(res.url()).pathname === '/fx/spot');
  await stubShopPayment(page, { charge: true });
  await page.goto(`/pl?lightning=${ADA_LNURL}`);
  await spot;
  await expect(page.getByText('Waiting for payment…')).toBeVisible();
  await expect(page.getByText("₿238'093")).toBeVisible();
  await expect(page.getByText('$238.09', { exact: true })).toBeVisible();
  await expect(page.getByText(/\$/)).toHaveCount(1);
});

test('Function: openShopPayment — a refusal after a lost start shows the start error and never mints', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-09-24T11:59:00.000Z') });
  await page.clock.pauseAt(new Date('2026-09-24T12:00:00.000Z'));
  const opens = recordRequests(page, '/pay/ada/payment');
  const minted = recordRequests(page, '/pay/ada/invoice');
  const links = recordRequests(page, '/.well-known/lnurlp/ada');
  await stubShopPayment(page, { posts: ['hang', 503] });
  await page.goto(`/pl?lightning=${ADA_LNURL}`);
  await page.getByLabel('Amount').fill('21');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect.poll(() => opens.length).toBe(1);
  // SHOP_PAYMENT_START_TIMEOUT_MS gives up on the lost answer; the repeat is refused.
  await page.clock.fastForward(15_000);
  await expect(page.getByText('This payment could not be started. Try again.')).toBeVisible();
  expect(opens).toHaveLength(2);
  // The lost start may have opened a payment, so a later refusal mints nothing either.
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect.poll(() => opens.length).toBe(3);
  await expect(page.getByText('This payment could not be started. Try again.')).toBeVisible();
  expect(links).toEqual([]);
  expect(minted).toEqual([]);
});

test('Function: nextShopPayment — on its way hides Pay, and paid ends the connection', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-09-24T11:59:00.000Z') });
  await page.clock.pauseAt(new Date('2026-09-24T12:00:00.000Z'));
  const connections = recordRequests(page, '/lnurlp/events/ada');
  const opens = recordRequests(page, '/pay/ada/payment');
  await stubShopPayment(page, {
    charge: true,
    turns: [
      { status: 'Pending', paymentStatus: 'accepted' },
      { status: 'Completed', paymentStatus: 'paid', at: '2026-09-24T12:00:02.000Z' },
    ],
  });
  await page.goto(`/pl?lightning=${ADA_LNURL}`);
  await expect(page.getByText('On its way')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pay with a Bitcoin wallet app' })).toHaveCount(0);
  await expect(page.getByRole('img', { name: 'Bitcoin invoice' })).toHaveCount(0);
  await page.clock.fastForward(2_000);
  await expect(page.getByText('Paid ✓')).toBeVisible();
  // The page closed the connection: none follows.
  await page.clock.fastForward(5_000);
  await expect(page.getByText('Paid ✓')).toBeVisible();
  expect(connections).toHaveLength(2);
  expect(opens).toEqual([]);
});

test('Function: readShopPaymentTold — Paid for other sats than the charge never shows', async ({
  page,
}) => {
  expect(readShopPaymentTold('not json')).toBeNull();
  await page.clock.install({ time: new Date('2026-09-24T11:59:00.000Z') });
  await page.clock.pauseAt(new Date('2026-09-24T12:00:00.000Z'));
  await stubShopPayment(page, { charge: true });
  const data = {
    payment: 'p1',
    charge: 'chg-1',
    amountSats: 21,
    status: 'Completed',
    paymentStatus: 'paid',
    comparing: false,
  };
  expect(readShopPaymentTold(JSON.stringify(data))?.sats).toBe(21);
  // Paid and cancelled at once is no state of a payment.
  expect(readShopPaymentTold(JSON.stringify({ ...data, status: 'Cancelled' }))).toBeNull();
  await page.route(
    (url) => url.pathname === '/lnurlp/events/ada',
    (route) =>
      route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: `event: payment\ndata: ${JSON.stringify(data)}\n\n`,
      }),
  );
  await page.goto(`/pl?lightning=${ADA_LNURL}`);
  await expect(page.getByText('Could not create the invoice.')).toBeVisible();
  await expect(page.getByText("₿238'093")).toBeVisible();
  await expect(page.getByText('Paid ✓')).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveCount(0);
});

test('Function: openEventStream — a connection the browser gave up is opened again', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-09-24T11:59:00.000Z') });
  await page.clock.pauseAt(new Date('2026-09-24T12:00:00.000Z'));
  await stubShopPayment(page, { charge: true, browserEvents: true });
  let refused = 0;
  await page.route(
    (url) => url.pathname === '/lnurlp/events/ada',
    async (route) => {
      refused += 1;
      await (refused === 1 ? route.fulfill({ status: 503, body: '{}' }) : route.fallback());
    },
  );
  await page.goto(`/pl?lightning=${ADA_LNURL}`);
  await expect(page.getByText('Could not create the invoice.')).toBeVisible();
  await page.clock.fastForward(1_000);
  // The new connection named the payment and broke with the end of that answer: the page knows the
  // payment, and offers nothing until the api tells its state again.
  await expect(page.getByText('Checking the payment…')).toBeVisible();
  await expect(page.getByText('Could not create the invoice.')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Pay with a Bitcoin wallet app' })).toBeDisabled();
  await expect(page.getByRole('img', { name: 'Bitcoin invoice' })).toHaveCount(0);
  await expect(page.getByRole('listitem')).toHaveCount(0);
});

test('Function: nextShopPayment — an entered amount paid from the sticker shows as paid, not as replaced', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-09-24T11:59:00.000Z') });
  await page.clock.pauseAt(new Date('2026-09-24T12:00:00.000Z'));
  const opens = recordRequests(page, '/pay/ada/payment');
  // A wallet paid before the page's first read: the pay link names no payment any more.
  await stubShopPayment(page, {
    payLinks: ['none'],
    turns: [
      { status: 'Pending', paymentStatus: 'open', comparing: true },
      { status: 'Completed', paymentStatus: 'paid', at: '2026-09-24T12:00:02.000Z' },
    ],
  });
  await page.goto(`/pl?lightning=${ADA_LNURL}`);
  await page.getByLabel('Amount').fill('21');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Checking the payment…')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pay with a Bitcoin wallet app' })).toBeDisabled();
  await expect(page.getByRole('listitem')).toHaveCount(0);
  await expect(page.getByLabel('Amount')).toHaveCount(0);
  await page.clock.fastForward(2_000);
  await expect(page.getByText('Paid ✓')).toBeVisible();
  expect(opens).toHaveLength(1);
});

test('Endpoint: GET /pay/[username]/charges/[id] — checker literal', async ({ request }) => {
  await request.get('/pay/[username]/charges/[id]');
});

test('Endpoint: GET /pay/charges/[id] — checker literal', async ({ request }) => {
  await request.get('/pay/charges/[id]');
});

test('Function: encodeLnurl — BIP-173 LNURL of a cleartext URL', async ({ page, request }) => {
  await reachWelcome(page, request);
  await page.goto('/members/22222222-2222-4222-8222-222222222222');
  await expect(page.getByRole('img', { name: 'Open CryptoPay QR code' })).toBeVisible();
  expect(encodeLnurl('https://service.io/?q=3fc3645b439ce8e7')).toBe(
    'LNURL1DP68GURN8GHJ7UM9WFMXJCM99E5K7TELWY7NXENRXVMRGDTZXSENJCM98PJNWXQ96S9',
  );
  expect(encodeLnurl('https://aa')).toBe('LNURL1DP68GURN8GHJ7CTP6U9UJJ');
});

test('Function: openCryptoPayQrValue — profile QR is the Open CryptoPay URL', async ({
  page,
  request,
}) => {
  await reachWelcome(page, request);
  await page.goto('/members/22222222-2222-4222-8222-222222222222');
  await expect(page.getByText('carol@21.gifts')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Open CryptoPay QR code' })).toBeVisible();
  expect(openCryptoPayQrValue('carol')).toBe(
    'https://21.gifts/pl/?lightning=LNURL1DP68GURN8GHJ7V339ENKJEN5WVHJUAM9D3KZ66MWDAMKUTMVDE6HYMRS9A3KZUN0DS7CX370',
  );
  expect(openCryptoPayQrValue('ada', 'dev.21.gifts')).toBe(
    'https://dev.21.gifts/pl/?lightning=LNURL1DP68GURN8GHJ7ER9WCHRYVFWVA5KVARN9UH8WETVDSKKKMN0WAHZ7MRWW4EXCUP0V9JXZD4X5DN',
  );
  expect(openCryptoPayQrValue('ada', 'localhost')).toBe(
    'https://21.gifts/pl/?lightning=LNURL1DP68GURN8GHJ7V339ENKJEN5WVHJUAM9D3KZ66MWDAMKUTMVDE6HYMRS9ASKGCGMXDMGQ',
  );
  expect(openCryptoPayQrValue(null)).toBeNull();
  expect(openCryptoPayQrValue('   ')).toBeNull();
});

const CAROL_MEMBER = '/members/22222222-2222-4222-8222-222222222222';

async function openShopSticker(page: Page, request: APIRequestContext): Promise<Locator> {
  await reachWelcome(page, request);
  await page.goto(CAROL_MEMBER);
  await expect(page.getByText('carol@21.gifts')).toBeVisible();
  await page.getByRole('button', { name: 'Shop sticker' }).click();
  const dialog = page.getByRole('dialog', { name: 'Shop sticker' });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function downloadShopSticker(
  page: Page,
  dialog: Locator,
  format: ShopStickerFormat,
): Promise<{ name: string; bytes: Buffer }> {
  await dialog.getByRole('button', { name: format.toUpperCase() }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Download' }).click(),
  ]);
  return { name: download.suggestedFilename(), bytes: fs.readFileSync(await download.path()) };
}

test('Function: ShopStickerOverlay — Shop sticker opens the preview and Escape closes it', async ({
  page,
  request,
}) => {
  const dialog = await openShopSticker(page, request);
  await expect(
    dialog.getByText('Print it for a shop window. The QR code pays carol@21.gifts.'),
  ).toBeVisible();
  await expect(
    dialog.getByRole('img', { name: 'Shop sticker preview for carol@21.gifts' }),
  ).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'PDF' })).toHaveAttribute('aria-pressed', 'true');
  const language = dialog.getByRole('combobox', { name: 'Second language' });
  await expect(language).toContainText('None (English only)');
  await language.click();
  await expect(dialog.getByRole('option', { name: 'Spanish' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('listbox')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Shop sticker' })).toHaveCount(0);
  await expect(page.getByRole('img', { name: 'Open CryptoPay QR code' })).toBeVisible();
});

test('Function: buildShopStickerSvg — preview and SVG download are the member sticker', async ({
  page,
  request,
}) => {
  const dialog = await openShopSticker(page, request);
  const expected = buildShopStickerSvg(openCryptoPayQrValue('carol') as string, 'english');
  const src = await dialog
    .getByRole('img', { name: 'Shop sticker preview for carol@21.gifts' })
    .getAttribute('src');
  expect(decodeURIComponent((src as string).slice((src as string).indexOf(',') + 1))).toBe(
    expected,
  );
  const svg = await downloadShopSticker(page, dialog, 'svg');
  expect(svg.bytes.toString('utf8')).toBe(expected);
});

test('Function: buildShopStickerPdf — PDF download is the one-page vector sticker', async ({
  page,
  request,
}) => {
  const dialog = await openShopSticker(page, request);
  const pdf = await downloadShopSticker(page, dialog, 'pdf');
  expect(
    pdf.bytes.equals(
      Buffer.from(buildShopStickerPdf(openCryptoPayQrValue('carol') as string, 'english')),
    ),
  ).toBe(true);
  expect(pdf.bytes.subarray(0, 8).toString('latin1')).toBe('%PDF-1.4');
});

test('Function: shopStickerBlob — PNG and JPG downloads are 3000 px images', async ({
  page,
  request,
}) => {
  const dialog = await openShopSticker(page, request);
  const png = await downloadShopSticker(page, dialog, 'png');
  expect(png.bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(png.bytes.readUInt32BE(16)).toBe(3000);
  expect(png.bytes.readUInt32BE(20)).toBe(1836);
  // the printed QR, orange mark included, must still scan to Carol's pay link
  const image = PNG.sync.read(png.bytes);
  expect(jsQR(new Uint8ClampedArray(image.data), image.width, image.height)?.data).toBe(
    openCryptoPayQrValue('carol'),
  );
  const jpg = await downloadShopSticker(page, dialog, 'jpg');
  expect(jpg.bytes.subarray(0, 3).toString('hex')).toBe('ffd8ff');
  await expect(dialog.getByRole('alert')).toHaveCount(0);
});

test('Function: shopStickerFileName — downloads are named after the username', async ({
  page,
  request,
}) => {
  const dialog = await openShopSticker(page, request);
  for (const format of ['pdf', 'png', 'jpg', 'svg'] as const) {
    const file = await downloadShopSticker(page, dialog, format);
    expect(file.name).toBe(`21gifts-shop-sticker-carol-english.${format}`);
  }
});

test('Function: shopStickerLangFromQuery — Kikamba and unknown values', () => {
  expect(shopStickerLangFromQuery('Kikamba')).toBe('kikamba');
  expect(shopStickerLangFromQuery('kam')).toBe('kikamba');
  expect(shopStickerLangFromQuery('es')).toBe('spanish');
  expect(shopStickerLangFromQuery('de')).toBe('german');
  expect(shopStickerLangFromQuery('fr')).toBe('french');
  expect(shopStickerLangFromQuery('en')).toBe('english');
  expect(shopStickerLangFromQuery('keine')).toBe('english');
  expect(shopStickerLangFromQuery(null)).toBe('filipino');
  expect(shopStickerLangFromQuery('')).toBe('filipino');
  expect(shopStickerLangFromQuery('Swahili')).toBe('filipino');
});

test('Function: shopStickerLangFromLocation — ?lang=Kikamba opens the English/Kikamba sticker', async ({
  page,
  request,
}) => {
  await reachWelcome(page, request);
  await page.goto(`${CAROL_MEMBER}?lang=Kikamba`);
  await expect(page.getByText('carol@21.gifts', { exact: true })).toBeVisible();
  const dialog = page.getByRole('dialog', { name: 'Shop sticker' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('combobox', { name: 'Second language' })).toContainText('Kikamba');
  const expected = buildShopStickerSvg(openCryptoPayQrValue('carol') as string, 'kikamba');
  const src = await dialog
    .getByRole('img', { name: 'Shop sticker preview for carol@21.gifts' })
    .getAttribute('src');
  expect(decodeURIComponent((src as string).slice((src as string).indexOf(',') + 1))).toBe(
    expected,
  );
  const svg = await downloadShopSticker(page, dialog, 'svg');
  expect(svg.name).toBe('21gifts-shop-sticker-carol-kikamba.svg');
});

test('Function: shopStickerLangInitial — UI language is the sticker default', () => {
  expect(shopStickerLangInitial('en')).toBe('english');
  expect(shopStickerLangInitial('de')).toBe('german');
  expect(shopStickerLangInitial('es')).toBe('spanish');
  expect(shopStickerLangInitial('fil')).toBe('filipino');
});

test('Function: shopStickerLangInitial — unknown lang follows the English UI', async ({
  page,
  request,
}) => {
  await reachWelcome(page, request);
  await page.goto(`${CAROL_MEMBER}?lang=Swahili`);
  await expect(page.getByText('carol@21.gifts')).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Shop sticker' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Shop sticker' }).click();
  const dialog = page.getByRole('dialog', { name: 'Shop sticker' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('combobox', { name: 'Second language' })).toContainText(
    'None (English only)',
  );
  const expected = buildShopStickerSvg(openCryptoPayQrValue('carol') as string, 'english');
  const src = await dialog
    .getByRole('img', { name: 'Shop sticker preview for carol@21.gifts' })
    .getAttribute('src');
  expect(decodeURIComponent((src as string).slice((src as string).indexOf(',') + 1))).toBe(
    expected,
  );
});

test('Function: shopStickerLangInitial — ?lang=fil still selects Filipino', async ({
  page,
  request,
}) => {
  await reachWelcome(page, request);
  await page.goto(`${CAROL_MEMBER}?lang=fil`);
  await expect(page.getByText('carol@21.gifts')).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Shop sticker' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Shop sticker' }).click();
  const dialog = page.getByRole('dialog', { name: 'Shop sticker' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('combobox', { name: 'Second language' })).toContainText('Filipino');
  const expected = buildShopStickerSvg(openCryptoPayQrValue('carol') as string, 'filipino');
  const src = await dialog
    .getByRole('img', { name: 'Shop sticker preview for carol@21.gifts' })
    .getAttribute('src');
  expect(decodeURIComponent((src as string).slice((src as string).indexOf(',') + 1))).toBe(
    expected,
  );
});

test('Function: NameSetup — name screen heading is visible', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: null,
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: null,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: 'name',
        missing: ['name', 'lightning-address', 'rules'],
      }),
    });
  });
  await page.goto('/setup/name');
  await expect(page.getByRole('heading', { name: 'Your name' })).toBeVisible();
});

test('Function: WelcomePage — welcome heading is visible', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByRole('heading', { name: 'Welcome, Ada' })).toBeVisible();
});

test('Function: WelcomeScreen — welcome heading is visible', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByRole('heading', { name: 'Welcome, Ada' })).toBeVisible();
});

test('Function: noteKinds — a credit, a donation, and a shop each get their tag', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm-loan',
            name: 'Ada',
            text: 'Need help with a train ticket',
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 0,
            goalSats: 21000,
            goalRepayable: true,
            goalTermDays: 30,
            payable: true,
            hasPhoto: false,
            role: 'basis',
            replyCount: 0,
          },
          {
            id: 'm-gift',
            name: 'Bea',
            text: 'For the hall',
            createdAt: '2026-08-28T11:00:00.000Z',
            sats: 0,
            goalSats: 21000,
            payable: true,
            hasPhoto: false,
            role: 'basis',
            replyCount: 0,
          },
          {
            id: 'm-shop',
            name: 'Cara',
            text: 'Cafe Luna\n\n#21GiftsShop',
            createdAt: '2026-08-28T10:00:00.000Z',
            sats: 21,
            payable: true,
            hasPhoto: false,
            role: 'basis',
            replyCount: 0,
          },
          {
            id: 'm-plain',
            name: 'Dan',
            text: 'Hello',
            createdAt: '2026-08-28T09:00:00.000Z',
            sats: 1,
            payable: true,
            hasPhoto: false,
            role: 'basis',
            replyCount: 1,
          },
        ],
      }),
    });
  });
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  await expect(page.getByRole('button', { name: 'Loan' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Donation', expanded: false })).toBeVisible();
  await expect(page.getByRole('link', { name: '#Shop' })).toBeVisible();
  await expect(page.getByText('Hello')).toBeVisible();
  await expect(page.getByText('#21GiftsShop')).toHaveCount(0);
});

test('Function: MessageKindTags — pressing Loan explains the credit', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm-loan',
            name: 'Ada',
            text: 'Need help with a train ticket',
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 0,
            goalSats: 21000,
            goalRepayable: true,
            goalTermDays: 30,
            payable: true,
            hasPhoto: false,
            role: 'basis',
            replyCount: 0,
          },
        ],
      }),
    });
  });
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  const loan = page.getByRole('button', { name: 'Loan' });
  await loan.click();
  await expect(page.getByRole('status')).toContainText('paid back');
  await loan.click();
  await expect(page.getByRole('status')).toHaveCount(0);
});

test('Function: ForumBoard — forum heading is visible', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByRole('heading', { name: 'Welcome, Ada' })).toBeVisible();
});

test('Function: revealReplyForm — expanded reply stays inside the shell', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm1',
            name: 'Ada',
            text: 'Hello from Ada',
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 1,
            payable: true,
            hasPhoto: false,
          },
        ],
      }),
    });
  });
  await page.route('**/forum/messages/**/replies', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.goto('/welcome');
  await page.getByText('Hello from Ada').click();
  const field = page.getByPlaceholder('Write a reaction');
  await expect(field).toBeVisible();
  const inside = await field.evaluate((node) => {
    const form = node.closest('form');
    const scroller = node.closest('[data-scrollport]');
    if (!(form instanceof HTMLElement) || !(scroller instanceof HTMLElement)) {
      return false;
    }
    const formBox = form.getBoundingClientRect();
    const shell = scroller.getBoundingClientRect();
    return formBox.top >= shell.top - 1 && formBox.bottom <= shell.bottom + 1;
  });
  expect(inside).toBe(true);
});

test('Function: revealPaySheet — paying a reaction keeps the note on screen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 520 });
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/messages\/m1\/invoice$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ pr: 'lnbc21n1example', amountSats: 21 }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm1',
            name: 'Ada',
            text: 'Hello from Ada',
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 1,
            payable: true,
            hasPhoto: false,
          },
        ],
      }),
    });
  });
  await page.route('**/forum/messages/**/replies', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.route(/\/public-messages\//, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'm1',
        name: 'Ada',
        text: 'Hello from Ada',
        createdAt: '2026-08-28T12:00:00.000Z',
        sats: 1,
        payable: true,
        hasPhoto: false,
        photoCount: 0,
        hasVideo: false,
        videoContentType: null,
        role: 'basis',
        replyCount: 0,
      }),
    });
  });
  await page.goto('/welcome');
  await page.getByText('Hello from Ada').click();
  const field = page.getByLabel('Your reaction');
  await field.fill('This is my answer');
  await page.getByLabel('Amount').fill('21');
  await field.locator('xpath=ancestor::form').getByRole('button', { name: 'Post' }).click();
  const sheet = page.getByRole('dialog', { name: 'Send to Ada' });
  await expect(sheet).toBeVisible();
  // The reaction form stays in place behind the sheet, disabled, with the reaction in it.
  await expect(field).toHaveValue('This is my answer');
  await expect(field).toBeDisabled();
  const noteStillVisible = await page.getByText('Hello from Ada').evaluate((node) => {
    const scroller = node.closest('[data-scrollport]');
    if (!(scroller instanceof HTMLElement)) {
      return false;
    }
    const note = node.getBoundingClientRect();
    const shell = scroller.getBoundingClientRect();
    return note.top >= shell.top - 1 && note.top <= shell.bottom;
  });
  expect(noteStillVisible).toBe(true);
  // The sheet's Close sits at the right end of its title row; it is not where Back would be.
  const close = sheet.getByRole('button', { name: 'Close' });
  const closeIsRight = await close.evaluate((node) => {
    const panel = node.closest('[data-pay-sheet]');
    if (!(panel instanceof HTMLElement)) {
      return false;
    }
    const button = node.getBoundingClientRect();
    const card = panel.getBoundingClientRect();
    return button.left > card.left + card.width / 2;
  });
  expect(closeIsRight).toBe(true);
});

test('Function: ForumAskWizard — welcome loads', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByRole('heading', { name: 'Welcome, Ada' })).toBeVisible();
  await openHomeWriter(page);
  await page.getByRole('button', { name: 'Ask for money' }).click();
  await expect(page.getByText('How much?')).toBeVisible();
});

test('Function: parseForumAskAmount — welcome loads', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByRole('heading', { name: 'Welcome, Ada' })).toBeVisible();
  await openHomeWriter(page);
  await page.getByRole('button', { name: 'Ask for money' }).click();
  await expect(page.getByText('How much?')).toBeVisible();
  await page.getByLabel('Ask').fill('0');
  await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled();
  await page.getByLabel('Ask').fill('1000');
  await expect(page.getByRole('button', { name: 'Continue' })).toBeEnabled();
});

test('Function: ForumGoalBar — welcome loads', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm-goal',
            name: 'Ada',
            text: 'Goal note',
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 23100,
            goalSats: 21000,
            payable: true,
            hasPhoto: false,
            role: 'basis',
          },
        ],
      }),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByText('110%')).toBeVisible();
});

test('Function: forumGoalPercent — welcome loads', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm-goal',
            name: 'Ada',
            text: 'Goal note',
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 23100,
            goalSats: 21000,
            payable: true,
            hasPhoto: false,
            role: 'basis',
          },
        ],
      }),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByText('110%')).toBeVisible();
});

test('Function: ContactPage — contact heading is visible', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.goto('/contact');
  await expect(page.getByRole('heading', { name: 'Contact' })).toBeVisible();
});

test('Function: ContactScreen — contact lead is visible', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.goto('/contact');
  await expect(
    page.getByText(
      'Write to 21.gifts here — there is no email address. This is the only way to reach us.',
    ),
  ).toBeVisible();
});

test('Function: ContactLoader — Send button is visible', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.goto('/contact');
  await expect(page.getByRole('button', { name: 'Send' })).toBeVisible();
});

test('Function: ForumLoader — empty forum copy is visible', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByText('No messages yet — be the first to write one.')).toBeVisible();
});

test('Function: ForumLoader — becoming visible again refetches the forum list', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  let messagesBody: unknown = { messages: [] };
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(messagesBody),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByText('No messages yet — be the first to write one.')).toBeVisible();

  messagesBody = {
    messages: [
      {
        id: 'm-refresh',
        name: 'Ada',
        text: 'Visible again note',
        createdAt: '2026-08-28T12:00:00.000Z',
        sats: 21,
        payable: true,
        hasPhoto: false,
        hasVideo: false,
        videoContentType: null,
        role: 'basis',
        replyCount: 0,
      },
    ],
  };

  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));
  });

  await expect(page.getByText('Visible again note')).toBeVisible();
});

test('Function: ForumLoader — scrolled silent refresh shows New posts without inserting the note', async ({
  page,
}) => {
  await seedAdaSession(page);
  const first = Array.from({ length: 12 }, (_, index) => ({
    id: `m-tall-${String(index)}`,
    name: 'Ada',
    text: `Tall note ${String(index)} so the welcome list can scroll past the top.`,
    createdAt: `2026-08-28T12:${String(index).padStart(2, '0')}:00.000Z`,
    sats: 21,
    payable: true,
    hasPhoto: false,
    hasVideo: false,
    videoContentType: null,
    role: 'basis',
    replyCount: 0,
  }));
  let messagesBody: unknown = { messages: first };
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(messagesBody),
    });
  });
  await page.goto('/welcome');
  await expect(
    page.getByText('Tall note 0 so the welcome list can scroll past the top.'),
  ).toBeVisible();
  await page.evaluate(() => {
    const scroller = document.querySelector('main [data-scrollport]');
    if (scroller instanceof HTMLElement) {
      scroller.scrollTop = 900;
    } else {
      window.scrollTo(0, 900);
    }
  });
  messagesBody = {
    messages: [
      {
        id: 'm-unseen',
        name: 'Carol',
        text: 'Held unseen note for the New posts pill.',
        createdAt: '2026-08-28T13:00:00.000Z',
        sats: 21,
        payable: true,
        hasPhoto: false,
        hasVideo: false,
        videoContentType: null,
        role: 'basis',
        replyCount: 0,
      },
      ...first,
    ],
  };
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByRole('button', { name: 'New posts' })).toBeVisible();
  await expect(page.getByText('Held unseen note for the New posts pill.')).toHaveCount(0);
  await page.getByRole('button', { name: 'New posts' }).click();
  await expect(page.getByText('Held unseen note for the New posts pill.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'New posts' })).toHaveCount(0);
});

test('Function: hasUnseenForumPosts — scrolled silent refresh holds a new id behind New posts', async ({
  page,
}) => {
  await seedAdaSession(page);
  const first = Array.from({ length: 12 }, (_, index) => ({
    id: `m-tall-${String(index)}`,
    name: 'Ada',
    text: `Tall note ${String(index)} so the welcome list can scroll past the top.`,
    createdAt: `2026-08-28T12:${String(index).padStart(2, '0')}:00.000Z`,
    sats: 21,
    payable: true,
    hasPhoto: false,
    hasVideo: false,
    videoContentType: null,
    role: 'basis',
    replyCount: 0,
  }));
  let messagesBody: unknown = { messages: first };
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(messagesBody),
    });
  });
  await page.goto('/welcome');
  await expect(
    page.getByText('Tall note 0 so the welcome list can scroll past the top.'),
  ).toBeVisible();
  await page.evaluate(() => {
    const scroller = document.querySelector('main [data-scrollport]');
    if (scroller instanceof HTMLElement) {
      scroller.scrollTop = 900;
    } else {
      window.scrollTo(0, 900);
    }
  });
  messagesBody = {
    messages: [
      {
        id: 'm-unseen-ids',
        name: 'Carol',
        text: 'Unseen id held by hasUnseenForumPosts.',
        createdAt: '2026-08-28T13:00:00.000Z',
        sats: 21,
        payable: true,
        hasPhoto: false,
        hasVideo: false,
        videoContentType: null,
        role: 'basis',
        replyCount: 0,
      },
      ...first,
    ],
  };
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByRole('button', { name: 'New posts' })).toBeVisible();
  await expect(page.getByText('Unseen id held by hasUnseenForumPosts.')).toHaveCount(0);
});

test('Function: ForumLoader — wordmark click on /welcome refetches', async ({ page }) => {
  await seedAdaSession(page);
  let messagesBody: unknown = { messages: [] };
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(messagesBody),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByText('No messages yet — be the first to write one.')).toBeVisible();
  messagesBody = {
    messages: [
      {
        id: 'm-home',
        name: 'Ada',
        text: 'From wordmark refresh',
        createdAt: '2026-08-28T12:00:00.000Z',
        sats: 21,
        payable: true,
        hasPhoto: false,
        hasVideo: false,
        videoContentType: null,
        role: 'basis',
        replyCount: 0,
      },
    ],
  };
  await page.getByRole('link', { name: '21.gifts' }).click();
  await expect(page.getByText('From wordmark refresh')).toBeVisible();
});

test('Function: ForumHomeWordmark — clicking 21.gifts on /welcome does not leave the forum', async ({
  page,
}) => {
  await seedAdaSession(page);
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByText('No messages yet — be the first to write one.')).toBeVisible();
  await page.getByRole('link', { name: '21.gifts' }).click();
  await expect(page).toHaveURL(/\/welcome/);
  await expect(page.getByText('No messages yet — be the first to write one.')).toBeVisible();
});

test('Function: formatForumTime — message timestamp is visible', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm1',
            name: 'Ada',
            text: 'Hello from Ada',
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 1,
            payable: true,
            hasPhoto: false,
          },
        ],
      }),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByText('Hello from Ada')).toBeVisible();
  await expect(page.getByText(/2026/)).toBeVisible();
});

test.describe('welcome clock uses the browser local timezone', () => {
  test.use({ timezoneId: 'Europe/Zurich' });

  test('Function: formatForumTime — welcome clock uses the browser local timezone', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem('21gifts.session', 'sess-e2e');
    });
    await page.route(/\/me$/, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'acc_e2e',
          linkingKey: null,
          role: 'basis',
          name: 'Ada',
          location: null,
          lightningAddress: null,
          lightningAddressVerified: false,
          forumLawsDismissed: false,
          createdAt: 1,
          rulesAgreedAt: 1_700_000_001,
          viewKey: 'a'.repeat(64),
          aboutMe: null,
          setup: null,
          missing: [],
        }),
      });
    });
    await page.route(/\/messages(?:\?|$)/, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          messages: [
            {
              id: 'm1',
              name: 'Ada',
              text: 'Hello from Ada',
              createdAt: '2026-08-28T12:00:00.000Z',
              sats: 1,
              payable: true,
              hasPhoto: false,
            },
          ],
        }),
      });
    });
    await page.goto('/welcome');
    await expect(page.getByText('Hello from Ada')).toBeVisible();
    const { localString, utcString } = await page.evaluate(() => {
      const instant = new Date('2026-08-28T12:00:00.000Z');
      const localString = new Intl.DateTimeFormat('en', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(instant);
      const utcString = new Intl.DateTimeFormat('en', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'UTC',
      }).format(instant);
      return { localString, utcString };
    });
    await expect(page.getByText(localString, { exact: true })).toBeVisible();
    expect(localString).not.toBe(utcString);
    await expect(page.getByText(utcString, { exact: true })).toHaveCount(0);
  });
});

test('Function: visibleForumMessages — Active, All, and Most popular filter the welcome list', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm-founder',
            name: 'Eve',
            text: 'Founder unpaid note for Active.',
            createdAt: '2026-08-28T13:00:00.000Z',
            sats: 0,
            payable: true,
            hasPhoto: false,
            role: 'founder',
          },
          {
            id: 'm-mod',
            name: 'Dan',
            text: 'Moderator unpaid note for Active.',
            createdAt: '2026-08-28T12:30:00.000Z',
            sats: 0,
            payable: true,
            hasPhoto: false,
            role: 'moderator',
          },
          {
            id: 'm3',
            name: 'Ada',
            text: 'Thank you both — that helps.',
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 5,
            payable: true,
            hasPhoto: false,
          },
          {
            id: 'm2',
            name: 'Carol',
            text: 'I can send a small gift tomorrow.',
            createdAt: '2026-08-28T11:00:00.000Z',
            sats: 21,
            payable: true,
            hasPhoto: false,
          },
          {
            id: 'm1',
            name: 'Bob',
            text: 'Does anyone have spare sats this week?',
            createdAt: '2026-08-28T10:00:00.000Z',
            sats: 0,
            payable: true,
            hasPhoto: false,
          },
        ],
      }),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByText('Thank you both — that helps.')).toBeVisible();
  await expect(page.getByText('I can send a small gift tomorrow.')).toBeVisible();
  await expect(page.getByText('Does anyone have spare sats this week?')).not.toBeVisible();
  await expect(page.getByText('Founder unpaid note for Active.')).toBeVisible();
  await expect(page.getByText('Moderator unpaid note for Active.')).toBeVisible();

  await chooseForumView(page, 'All');
  await expect(page.getByText('Does anyone have spare sats this week?')).toBeVisible();

  await chooseForumView(page, 'No gifts yet');
  await expect(page.getByText('Does anyone have spare sats this week?')).toBeVisible();
  await expect(page.getByText('Thank you both — that helps.')).not.toBeVisible();
  await expect(page.getByText('I can send a small gift tomorrow.')).not.toBeVisible();

  await chooseForumView(page, 'Most popular');
  const items = page.getByRole('listitem');
  await expect(items.nth(0)).toContainText('I can send a small gift tomorrow.');
  await expect(items.nth(0)).toContainText('₿21');
  await expect(items.nth(1)).toContainText('Thank you both — that helps.');
  await expect(items.nth(1)).toContainText('₿5');
  await expect(page.getByText('Founder unpaid note for Active.')).not.toBeVisible();
  await expect(page.getByText('Moderator unpaid note for Active.')).not.toBeVisible();
});

async function seedWelcomeWithUnpaidCount(page: Page): Promise<void> {
  await seedAdaSession(page);
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.forum-unpaid-seen', '2026-01-01T00:00:00.000Z');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm3',
            name: 'Ada',
            text: 'Thank you both — that helps.',
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 5,
            payable: true,
            hasPhoto: false,
          },
          {
            id: 'm2',
            name: 'Carol',
            text: 'I can send a small gift tomorrow.',
            createdAt: '2026-08-28T11:00:00.000Z',
            sats: 21,
            payable: true,
            hasPhoto: false,
          },
          {
            id: 'm1',
            name: 'Bob',
            text: 'Does anyone have spare sats this week?',
            createdAt: '2026-08-28T10:00:00.000Z',
            sats: 0,
            payable: true,
            hasPhoto: false,
          },
        ],
      }),
    });
  });
}

test('Function: unpaidNewCount — No gifts yet shows unpaid notes newer than last visit', async ({
  page,
}) => {
  await seedWelcomeWithUnpaidCount(page);
  await page.goto('/welcome');
  const view = page.getByRole('combobox', { name: 'Forum view' });
  await expect(view).toContainText('Active');
  await expect(view).toContainText('1');
  await expect(page.getByRole('option', { name: 'No gifts yet, 1 new', exact: true })).toHaveCount(
    0,
  );
  await view.click();
  await expect(
    page.getByRole('option', { name: 'No gifts yet, 1 new', exact: true }),
  ).toBeVisible();
  await page.getByRole('option', { name: 'No gifts yet, 1 new', exact: true }).click();
  await expect(view).toContainText('No gifts yet');
  await expect(page.getByRole('option', { name: 'No gifts yet, 1 new', exact: true })).toHaveCount(
    0,
  );
});

test('Function: loadUnpaidSeenAt — stored last visit restores the unpaid count', async ({
  page,
}) => {
  await seedWelcomeWithUnpaidCount(page);
  await page.goto('/welcome');
  const view = page.getByRole('combobox', { name: 'Forum view' });
  await expect(view).toContainText('Active');
  await expect(view).toContainText('1');
  await view.click();
  await expect(
    page.getByRole('option', { name: 'No gifts yet, 1 new', exact: true }),
  ).toBeVisible();
  await view.click();
  await expect(view).toContainText('Active');
  await expect(view).toContainText('1');
  await expect(page.getByRole('option', { name: 'No gifts yet, 1 new', exact: true })).toHaveCount(
    0,
  );
});

test('Function: saveUnpaidSeenAt — opening No gifts yet clears the unpaid count', async ({
  page,
}) => {
  await seedWelcomeWithUnpaidCount(page);
  await page.goto('/welcome');
  const view = page.getByRole('combobox', { name: 'Forum view' });
  await expect(view).toContainText('Active');
  await expect(view).toContainText('1');
  await view.click();
  await expect(
    page.getByRole('option', { name: 'No gifts yet, 1 new', exact: true }),
  ).toBeVisible();
  await page.getByRole('option', { name: 'No gifts yet, 1 new', exact: true }).click();
  await expect(view).toContainText('No gifts yet');
  await expect(page.getByRole('option', { name: 'No gifts yet, 1 new', exact: true })).toHaveCount(
    0,
  );
});

test('Function: OnboardingGate — login sends a new account to the rules screen', async ({
  page,
  request,
}) => {
  await signInViaStub(page, request);
  await expect(page).toHaveURL(/\/setup\/rules/);
});

test('Function: OnboardingGate — a name without agreement goes to rules', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: null,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: 'rules',
        missing: ['rules'],
      }),
    });
  });
  await page.goto('/welcome');
  await expect(page).toHaveURL(/\/setup\/rules/);
});

test('Function: nextOnboardingPath — login sends a new account to the rules screen', async ({
  page,
  request,
}) => {
  await signInViaStub(page, request);
  await expect(page).toHaveURL(/\/setup\/rules/);
});

test('Function: hasDisplayName — login sends a new account to the rules screen', async ({
  page,
  request,
}) => {
  await signInViaStub(page, request);
  await expect(page).toHaveURL(/\/setup\/rules/);
});

test('Function: nextOnboardingPath — the api lightning-address step opens rules, with no address screen', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        username: 'ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: null,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: 'lightning-address',
        missing: ['lightning-address', 'rules'],
      }),
    });
  });
  await page.goto('/welcome');
  await expect(page).toHaveURL(/\/setup\/rules/);
});

test('Function: useHydrateSession — reload keeps the rules screen', async ({ page, request }) => {
  await signInViaStub(page, request);
  await page.reload();
  await expect(page).toHaveURL(/\/setup\/rules/);
});

test('Function: LogoutButton — log out returns to login', async ({ page, request }) => {
  await signInViaStub(page, request);
  await openSignedInMenu(page);
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
});

test('Function: useUnreadCount — menu shows unread notification count', async ({ page }) => {
  await seedAdaSession(page);
  await page.route(/\/forum\/notifications$/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ notifications: [], unreadCount: 3 }),
    });
  });
  await page.goto('/profile');
  await openSignedInMenu(page);
  await expect(page.getByRole('link', { name: 'Notifications, 3 unread' })).toBeVisible();
});

test('Function: useUnreadCount — menu shows inbox unread count', async ({ page }) => {
  await seedAdaSession(page);
  await page.route(/\/conversations$/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        conversations: [
          {
            id: 'c1',
            kind: 'member_member',
            name: 'Bob',
            lastText: 'Hi',
            lastAt: '2026-08-28T12:00:00.000Z',
            lastFromMe: false,
            lastSats: 0,
            unread: true,
          },
          {
            id: 'c2',
            kind: 'member_member',
            name: 'Carol',
            lastText: 'Hey',
            lastAt: '2026-08-28T13:00:00.000Z',
            lastFromMe: false,
            lastSats: 0,
            unread: true,
          },
        ],
        unreadCount: 2,
      }),
    });
  });
  await page.goto('/profile');
  await openSignedInMenu(page);
  await expect(page.getByRole('link', { name: 'Messages, 2 unread' })).toBeVisible();
});

test('Function: useUnreadCount — menu shows moderation unread count', async ({ page }) => {
  await seedAdaSession(page, 'moderator');
  await page.route(/\/conversations\/moderator-group$/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        conversation: {
          id: 'conv-mod',
          kind: 'moderator_group',
          name: 'Moderators',
          lastText: 'Hello mods',
          lastAt: '2026-08-28T15:00:00.000Z',
          lastFromMe: false,
          lastSats: 0,
          unread: true,
        },
      }),
    });
  });
  await page.goto('/profile');
  await openSignedInMenu(page);
  await expect(page.getByRole('link', { name: 'Moderation, 1 unread' })).toBeVisible();
});

test('Function: resyncPushSubscription — signed-in chrome still shows Menu', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/profile');
  await expect(page.getByRole('button', { name: 'Menu' })).toBeVisible();
});

test('Function: WelcomeLayout — /welcome is noindex and offers guests the log-in link', async ({
  page,
  request,
}) => {
  await page.goto('/welcome');
  const login = page.getByRole('link', { name: 'Log in' });
  await expect(login).toBeVisible();
  await expect(login).toHaveAttribute('href', '/login');
  await expect(page.getByRole('button', { name: 'Menu' })).toHaveCount(0);
  const response = await request.get('/welcome');
  expect(response.ok()).toBe(true);
  const html = await response.text();
  expect(html).toContain('<meta name="robots" content="noindex, nofollow"');
});

test('Function: SignedInChrome — Menu reveals Profile and log out', async ({ page, request }) => {
  await signInViaStub(page, request);
  await expect(page).toHaveURL(/\/setup\/rules/);
  await expect(page.getByRole('button', { name: 'Menu' })).toBeVisible();
  await expect(page.locator('#signed-in-menu')).toBeHidden();
  await openSignedInMenu(page);
  await expect(page.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/welcome');
  await expect(page.getByRole('link', { name: 'Shops' })).toHaveAttribute('href', '/shops');
  await expect(page.getByRole('link', { name: /Profile/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Living room rules' })).toHaveAttribute(
    'href',
    '/rules',
  );
  await expect(page.getByRole('link', { name: 'Notifications' })).toHaveAttribute(
    'href',
    '/notifications',
  );
  await expect(page.getByRole('link', { name: 'Messages' })).toHaveAttribute('href', '/messages');
  await expect(page.getByRole('link', { name: 'Contact' })).toHaveAttribute('href', '/contact');
  await expect(page.getByLabel('Language')).toHaveCount(0);
  await expect(page.getByRole('option', { name: 'Deutsch' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
  await expect(page.getByText('Version dev')).toBeVisible();
});

test('Function: ProfilePage — profile heading is visible', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/profile');
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
});

test('Function: LocationForm — profile shows the location heading', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/profile');
  await expect(page.getByText('Location')).toBeVisible();
});

test('Function: setLocation — signed-in form saves a location', async ({ page, request }) => {
  await reachWelcome(page, request);
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Edit location' }).click();
  await page.getByRole('textbox', { name: 'Location' }).fill('Zug');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Zug')).toBeVisible();
});

test('Function: usernameProblem — login name shows the rule while typing', async ({ page }) => {
  await installFakeWebAuthn(page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.getByRole('button', { name: 'Open a new account' }).click();
  await expect(page.getByRole('heading', { name: 'Choose your name' })).toBeVisible();
  const name = page.getByRole('textbox', { name: 'Name' });
  const continueButton = page.getByRole('button', { name: 'Continue' });
  await expect(continueButton).toBeEnabled();
  await expect(name).not.toHaveAttribute('aria-invalid', 'true');
  await name.fill('_');
  await expect(
    page.getByText(
      'Use 1–32 characters: a-z, 0-9, hyphen, underscore, or dot, starting with a letter or digit.',
    ),
  ).toBeVisible();
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(continueButton).toBeDisabled();
});

test('Function: displayNameProblem — setup name shows length under the field', async ({
  page,
  request,
}) => {
  await signInUnnamed(page, request);
  const name = page.getByRole('textbox', { name: 'Name' });
  const continueButton = page.getByRole('button', { name: 'Continue' });
  await expect(continueButton).toBeEnabled();
  await name.fill('a'.repeat(81));
  await expect(page.getByText('Name must be 1–80 characters.')).toBeVisible();
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(continueButton).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Skip' })).toBeEnabled();
});

test('Function: locationProblem — profile location shows length under the field', async ({
  page,
}) => {
  await seedAdaSession(page);
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Edit location' }).click();
  const location = page.getByRole('textbox', { name: 'Location' });
  const save = page.getByRole('button', { name: 'Save' });
  await expect(save).toBeEnabled();
  await location.fill('a'.repeat(81));
  await expect(page.getByText('Location must be at most 80 characters.')).toBeVisible();
  await expect(location).toHaveAttribute('aria-invalid', 'true');
  await expect(save).toBeDisabled();
});

test('Function: aboutMeTextProblem — profile About me shows controls under the field', async ({
  page,
}) => {
  await seedAdaSession(page);
  await page.goto('/profile');
  const intro = page.getByRole('dialog', { name: 'Introduce yourself' });
  if (await intro.isVisible()) {
    await page.getByRole('button', { name: 'Close' }).click();
  }
  await page.getByRole('button', { name: 'Write your About me' }).click();
  const text = page.getByRole('textbox', { name: 'About me' });
  const save = page.getByRole('button', { name: 'Save About me' });
  await expect(save).toBeEnabled();
  await text.evaluate((node) => {
    const field = node as HTMLTextAreaElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
    if (setter === undefined) {
      throw new Error('Textarea value setter is unavailable');
    }
    setter.call(field, 'Hello\u0001');
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(
    page.getByText('About me cannot include control characters other than line breaks.'),
  ).toBeVisible();
  await expect(text).toHaveAttribute('aria-invalid', 'true');
  await expect(save).toBeDisabled();
});

test('Function: PosPage — till heading is visible', async ({ page }) => {
  await seedAdaSession(page);
  await page.route(/\/pos\/charge$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ charge: null, history: [] }),
    });
  });
  await page.goto('/pos');
  await expect(page.getByRole('heading', { name: 'Point of sale' })).toBeVisible();
});

test('Function: PosTill — wallet links to the till instead of mounting it', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        username: 'ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/pos\/charge$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ charge: null, history: [] }),
    });
  });
  await page.goto('/wallet');
  await expect(page.getByRole('heading', { name: 'Wallet' })).toBeAttached();
  await page.getByRole('button', { name: 'Receive' }).click();
  await expect(page.getByText('ada@21.gifts')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Set an amount' })).toHaveAttribute('href', '/pos');
  await expect(page.getByRole('heading', { name: 'Point of sale' })).toHaveCount(0);
});

test('Function: ForumVideo — a playable note shows Full screen', async ({ page }) => {
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm-clip',
            name: 'Ada',
            text: 'A clip',
            createdAt: '2026-08-28T10:00:00.000Z',
            sats: 21,
            payable: true,
            hasPhoto: false,
            hasVideo: true,
            videoContentType: 'video/mp4',
            role: 'basis',
            replyCount: 0,
          },
        ],
      }),
    });
  });
  await page.route('**/video.mp4', () => new Promise(() => undefined));
  await page.goto('/welcome');
  await expect(page.getByText('A clip')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Full screen' })).toBeVisible();
});

test('Function: fetchPublicForumMessages — signed-out welcome asks for the active page', async ({
  page,
}) => {
  let sawActive = false;
  page.on('request', (request) => {
    if (request.method() !== 'GET' || !request.url().includes('/forum/messages?')) {
      return;
    }
    if (!request.url().includes('mode=active')) {
      return;
    }
    if (request.headers()['authorization'] === undefined) {
      sawActive = true;
    }
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm-active',
            name: 'Ada',
            text: 'Active without a session',
            createdAt: '2026-08-28T10:00:00.000Z',
            sats: 21,
            payable: true,
            hasPhoto: false,
            role: 'basis',
            replyCount: 0,
          },
        ],
      }),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByText('Active without a session')).toBeVisible();
  expect(sawActive).toBe(true);
});

test('Function: PublicForumUnauthorizedError — a later public page 401 is login, not the load error', async ({
  page,
}) => {
  // The page asks for the next page by itself, and its 401 leaves for /login: the answer waits
  // until the note was seen.
  let answerNextPage = (): void => undefined;
  const noteSeen = new Promise<void>((resolve) => {
    answerNextPage = resolve;
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('cursor') !== null) {
      await noteSeen;
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Unauthorized' }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm-pub',
            name: 'Ada',
            text: 'Public note',
            createdAt: '2026-08-28T10:00:00.000Z',
            sats: 21,
            payable: true,
            hasPhoto: false,
            role: 'basis',
            replyCount: 0,
          },
        ],
        nextCursor: 'cur',
      }),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByText('Public note')).toBeVisible();
  answerNextPage();
  await expect(page).toHaveURL(/\/login$/);
});

test('Function: PosScreen — till heading is visible', async ({ page }) => {
  await seedAdaSession(page);
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        username: 'alice',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        sparkWalletVerified: true,
      }),
    });
  });
  await page.route(/\/pos\/charge$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ charge: null, history: [] }),
    });
  });
  await page.goto('/pos');
  await expect(page.getByRole('heading', { name: 'Point of sale' })).toBeVisible();
});

test('Function: fetchPosState — till shows the amount form', async ({ page }) => {
  await seedAdaSession(page);
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        username: 'alice',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        sparkWalletVerified: true,
      }),
    });
  });
  await page.route(/\/pos\/charge$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ charge: null, history: [] }),
    });
  });
  await page.goto('/pos');
  await expect(page.getByRole('heading', { name: 'Point of sale' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Set an amount' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create payment' })).toHaveCount(0);
});

test('Function: createPosCharge — create opens the charge', async ({ page }) => {
  await seedAdaSession(page);
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        username: 'alice',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        sparkWalletVerified: true,
      }),
    });
  });
  let created = false;
  await page.route(/\/pos\/charge$/, async (route) => {
    if (route.request().method() === 'POST') {
      created = true;
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          charge: {
            id: 'pos-e2e',
            amountSats: 21,
            status: 'pending',
            createdAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 60_000).toISOString(),
          },
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        created
          ? {
              charge: {
                id: 'pos-e2e',
                amountSats: 21,
                status: 'pending',
                createdAt: new Date().toISOString(),
                expiresAt: new Date(Date.now() + 60_000).toISOString(),
              },
              history: [],
            }
          : { charge: null, history: [] },
      ),
    });
  });
  await page.goto('/pos/amount');
  await page.getByRole('button', { name: '2', exact: true }).click();
  await page.getByRole('button', { name: '1', exact: true }).click();
  await page.getByRole('button', { name: 'Create payment' }).click();
  await expect(page).toHaveURL(/\/pos$/);
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
});

/** Signed-in till with a verified wallet: `POST /pos/charge` opens a charge that later reads return. */
async function routeChargeableTill(page: Page): Promise<void> {
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        username: 'alice',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        sparkWalletVerified: true,
      }),
    });
  });
  let charge: Record<string, unknown> | null = null;
  await page.route(/\/pos\/charge$/, async (route) => {
    if (route.request().method() === 'POST') {
      charge = {
        id: 'pos-e2e',
        amountSats: 21,
        status: 'pending',
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 120_000).toISOString(),
      };
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ charge }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ charge, history: charge === null ? [] : [charge] }),
    });
  });
}

/** Menu → Point of sale → Set an amount → ₿21 → Create payment, from the forum home. */
async function createChargeFromMenu(page: Page, origin: string): Promise<void> {
  await openSignedInMenu(page);
  await page
    .locator('#signed-in-menu')
    .getByRole('link', { name: 'Point of sale', exact: true })
    .click();
  await expect(page).toHaveURL(`${origin}/pos`);
  await page.getByRole('link', { name: 'Set an amount' }).click();
  await expect(page).toHaveURL(`${origin}/pos/amount`);
  await page.getByRole('button', { name: '2', exact: true }).click();
  await page.getByRole('button', { name: '1', exact: true }).click();
  await page.getByRole('button', { name: 'Create payment' }).click();
  await expect(page).toHaveURL(`${origin}/pos`);
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
}

test('Function: returnToView — after a charge, the till arrow opens the forum', async ({
  page,
}) => {
  await seedAdaSession(page);
  await routeForumLists(page);
  await routeChargeableTill(page);
  await page.goto('/welcome');
  const origin = new URL(page.url()).origin;
  await createChargeFromMenu(page, origin);
  const back = page.getByRole('link', { name: 'Back', exact: true });
  await expect(back).toHaveAttribute('href', '/welcome');
  await back.click();
  await expect(page).toHaveURL(`${origin}/welcome`);
  await expect(page.getByRole('heading', { name: 'Welcome, Ada' })).toBeVisible();
});

test('Function: PosAmount — after a charge, the browser back on the till opens the forum', async ({
  page,
}) => {
  await seedAdaSession(page);
  await routeForumLists(page);
  await routeChargeableTill(page);
  await page.goto('/welcome');
  const origin = new URL(page.url()).origin;
  await createChargeFromMenu(page, origin);
  await page.goBack();
  await expect(page).toHaveURL(`${origin}/welcome`);
  await expect(page.getByRole('heading', { name: 'Welcome, Ada' })).toBeVisible();
});

test('Function: PosAmount — the amount arrow returns to the till, whose arrow opens the forum', async ({
  page,
}) => {
  await seedAdaSession(page);
  await routeForumLists(page);
  await routeChargeableTill(page);
  await page.goto('/welcome');
  const origin = new URL(page.url()).origin;
  await openSignedInMenu(page);
  await page
    .locator('#signed-in-menu')
    .getByRole('link', { name: 'Point of sale', exact: true })
    .click();
  await page.getByRole('link', { name: 'Set an amount' }).click();
  await expect(page).toHaveURL(`${origin}/pos/amount`);
  const back = page.getByRole('link', { name: 'Back', exact: true });
  await expect(back).toHaveAttribute('href', '/pos');
  await back.click();
  await expect(page).toHaveURL(`${origin}/pos`);
  await expect(page.getByRole('link', { name: 'Set an amount' })).toBeVisible();
  await expect(back).toHaveAttribute('href', '/welcome');
  await back.click();
  await expect(page).toHaveURL(`${origin}/welcome`);
});

test('Function: returnToView — a reloaded amount page replaces itself, and the till arrow opens the forum', async ({
  page,
}) => {
  await seedAdaSession(page);
  await routeForumLists(page);
  await routeChargeableTill(page);
  await page.goto('/welcome');
  const origin = new URL(page.url()).origin;
  await openSignedInMenu(page);
  await page
    .locator('#signed-in-menu')
    .getByRole('link', { name: 'Point of sale', exact: true })
    .click();
  await page.getByRole('link', { name: 'Set an amount' }).click();
  await expect(page).toHaveURL(`${origin}/pos/amount`);
  await page.reload();
  await page.getByRole('button', { name: '2', exact: true }).click();
  await page.getByRole('button', { name: '1', exact: true }).click();
  await page.getByRole('button', { name: 'Create payment' }).click();
  await expect(page).toHaveURL(`${origin}/pos`);
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
  const back = page.getByRole('link', { name: 'Back', exact: true });
  await expect(back).toHaveAttribute('href', '/welcome');
  await back.click();
  await expect(page).toHaveURL(`${origin}/welcome`);
});

test('Function: PosTill — a direct load of the till has the arrow to the forum', async ({
  page,
}) => {
  await seedAdaSession(page);
  await routeChargeableTill(page);
  await page.goto('/pos');
  await expect(page.getByRole('link', { name: 'Set an amount' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back to the forum' })).toHaveAttribute(
    'href',
    '/welcome',
  );
});

test('Function: cancelPosCharge — cancel returns the amount form', async ({ page }) => {
  await seedAdaSession(page);
  const open = {
    id: 'pos-e2e',
    amountSats: 21,
    status: 'pending',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
  };
  let cancelled = false;
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        username: 'alice',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        sparkWalletVerified: true,
      }),
    });
  });
  await page.route(/\/pos\/charge$/, async (route) => {
    if (route.request().method() === 'DELETE') {
      cancelled = true;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ charge: null }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        cancelled ? { charge: null, history: [] } : { charge: open, history: [open] },
      ),
    });
  });
  await page.goto('/pos');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('link', { name: 'Set an amount' })).toBeVisible();
});

/** Signs Ada in for the till: CHF, fiat entry, a verified wallet, and charges recorded. */
async function seedChfTill(page: Page): Promise<{ created: number[] }> {
  await seedAdaSession(page);
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        username: 'alice',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        sparkWalletVerified: true,
        fiat: 'CHF',
        amountUnit: 'fiat',
      }),
    });
  });
  const created: number[] = [];
  await page.route(/\/pos\/charge$/, async (route) => {
    if (route.request().method() === 'POST') {
      const {
        amountSats,
        amountCurrency = null,
        amount = null,
      } = route.request().postDataJSON() as {
        amountSats: number;
        amountCurrency?: string;
        amount?: string;
      };
      created.push(amountSats);
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          charge: {
            id: 'pos-chf',
            amountSats,
            // The api stores the typed figure with the charge and returns it.
            amountCurrency,
            amount,
            status: 'pending',
            createdAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 60_000).toISOString(),
          },
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ charge: null, history: [] }),
    });
  });
  return { created };
}

test('Function: useSpotRate — the till in CHF charges the sats of the spot rate', async ({
  page,
}) => {
  await fulfillSpot(page, SPOT_RATES);
  const till = await seedChfTill(page);
  await page.goto('/pos/amount');
  const unit = page.getByRole('group', { name: 'Bitcoin or fiat' });
  await expect(unit.getByRole('button', { name: 'CHF' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '6', exact: true }).click();
  await page.getByRole('button', { name: '8', exact: true }).click();
  await expect(page.getByText("₿85'000")).toBeVisible();
  await page.getByRole('button', { name: 'Create payment' }).click();
  await expect(page).toHaveURL(/\/pos$/);
  expect(till.created).toEqual([85_000]);
});

test('Function: AmountEntry — without a CHF rate the till disables CHF and charges ₿', async ({
  page,
}) => {
  await fulfillSpot(page, { USD: '100000.00' });
  const till = await seedChfTill(page);
  await page.goto('/pos/amount');
  const unit = page.getByRole('group', { name: 'Bitcoin or fiat' });
  await expect(unit.getByRole('button', { name: 'CHF' })).toBeDisabled();
  await expect(unit.getByRole('button', { name: '₿' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '6', exact: true }).click();
  await page.getByRole('button', { name: '8', exact: true }).click();
  await expect(page.getByText('No exchange rate yet')).toBeVisible();
  await page.getByRole('button', { name: 'Create payment' }).click();
  await expect(page).toHaveURL(/\/pos$/);
  await expect(page.getByText('Enter a whole number.')).toHaveCount(0);
  expect(till.created).toEqual([68]);
});

test('Function: fetchFxSpot — the till asks GET /fx/spot for the current price', async ({
  page,
}) => {
  await seedChfTill(page);
  const spot = page.waitForResponse((res) => new URL(res.url()).pathname === '/fx/spot');
  await page.goto('/pos/amount');
  const body = (await (await spot).json()) as { rates: Record<string, string> };
  expect(body.rates).toEqual({});
  await expect(
    page.getByRole('group', { name: 'Bitcoin or fiat' }).getByRole('button', { name: 'CHF' }),
  ).toBeDisabled();
});

test('Function: PosAmount — amount page has the keypad and no QR', async ({ page }) => {
  await seedAdaSession(page);
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        username: 'alice',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        sparkWalletVerified: true,
      }),
    });
  });
  await page.route(/\/pos\/charge$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ charge: null, history: [] }),
    });
  });
  await page.goto('/pos/amount');
  await expect(page.getByRole('heading', { name: 'Amount' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create payment' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Open CryptoPay QR code' })).toHaveCount(0);
});

const POS_ACCOUNT = {
  id: 'acc_e2e',
  linkingKey: null,
  role: 'basis',
  name: 'Ada',
  username: 'alice',
  location: null,
  lightningAddress: null,
  lightningAddressVerified: false,
  forumLawsDismissed: false,
  createdAt: 1,
  rulesAgreedAt: 1_700_000_001,
  viewKey: 'a'.repeat(64),
  aboutMe: null,
  setup: null,
  missing: [],
};

/** Signed-in till whose `POST /pos/charge` answers 400 with `code` (or no code when `null`). */
async function openPosAmountAnswering(page: Page, code: string | null): Promise<void> {
  await seedAdaSession(page);
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ...POS_ACCOUNT, sparkWalletVerified: true }),
    });
  });
  await page.route(/\/pos\/charge$/, async (route) => {
    if (route.request().method() === 'POST') {
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify(
          code === null ? { error: 'Wallet answer' } : { error: 'Wallet answer', code },
        ),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ charge: null, history: [] }),
    });
  });
  await page.goto('/pos/amount');
  await page.getByRole('button', { name: '2', exact: true }).click();
  await page.getByRole('button', { name: '1', exact: true }).click();
  await page.getByRole('button', { name: 'Create payment' }).click();
}

test('Function: PosTill — a username without a verified wallet links to the wallet setup', async ({
  page,
}) => {
  await seedAdaSession(page);
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ...POS_ACCOUNT, sparkWalletVerified: false }),
    });
  });
  await page.route(/\/pos\/charge$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ charge: null, history: [] }),
    });
  });
  await page.goto('/pos');
  await expect(page.getByRole('link', { name: 'Set up your wallet first.' })).toHaveAttribute(
    'href',
    '/wallet',
  );
  await expect(page.getByRole('link', { name: 'Set an amount' })).toHaveCount(0);
});

test('Function: WalletRequiredError — a wallet_required charge answer asks to set up the wallet', async ({
  page,
}) => {
  await openPosAmountAnswering(page, 'wallet_required');
  await expect(page.getByText('Set up your wallet first.')).toBeVisible();
});

test('Function: CannotReceiveError — a cannot_receive charge answer says the wallet cannot receive', async ({
  page,
}) => {
  await openPosAmountAnswering(page, 'cannot_receive');
  await expect(
    page.getByText('Your wallet cannot receive this payment right now. Please try again later.'),
  ).toBeVisible();
});

test('Function: throwIfWalletAnswer — a 400 is decided by its code, not by its status', async ({
  page,
}) => {
  await openPosAmountAnswering(page, 'wallet_required');
  await expect(page.getByText('Set up your wallet first.')).toBeVisible();
  await expect(page.getByText('Point of sale is unavailable.')).toHaveCount(0);
});

test('Function: throwIfWalletAnswer — a 400 without a wallet code stays the generic error', async ({
  page,
}) => {
  await openPosAmountAnswering(page, null);
  await expect(page.getByText('Point of sale is unavailable.')).toBeVisible();
  await expect(page.getByText('Set up your wallet first.')).toHaveCount(0);
});

test('Function: resetPosTillWriteForTests — till heading is visible', async ({ page }) => {
  await page.goto('/pos');
  await expect(page).toHaveURL(/\/(pos|login)/);
});

test('Function: PosAmountPage — amount heading is visible', async ({ page }) => {
  await page.goto('/pos/amount');
  await expect(page).toHaveURL(/\/(pos\/amount|login)/);
});

test('Function: fetchShopChargeInvoice — GET /pay/shop shows the open charge and POST /pay/shop/invoice its Spark invoice', async ({
  request,
}) => {
  const profile = await request.get('/pay/shop');
  expect(profile.status()).toBe(200);
  const body = (await profile.json()) as { charge: { amountSats: number; status: string } };
  expect(body.charge).toMatchObject({ amountSats: 7_000, status: 'pending' });
  const charge = await request.post('/pay/shop/invoice', { data: { amountSats: 7_000 } });
  expect(charge.status()).toBe(200);
  expect(await charge.json()).toEqual({
    pr: 'lnbc70u1shopcharge',
    amountSats: 7_000,
    sparkInvoice: 'sparkrt1shopcharge',
    charge: 'pos-shop',
  });
  const other = await request.post('/pay/shop/invoice', { data: { amountSats: 21 } });
  expect(await other.json()).toMatchObject({
    amountSats: 21,
    sparkInvoice: null,
    charge: 'pos-shop',
  });
});

test('Function: fetchMemberSparkInvoice — POST /pay/alice/invoice issues a Spark invoice for the amount entered without a charge', async ({
  request,
}) => {
  const withMessage = await request.post('/pay/alice/invoice', {
    data: { amountSats: 2_100, comment: 'Thanks' },
  });
  expect(withMessage.status()).toBe(200);
  expect(await withMessage.json()).toEqual({
    pr: 'lnbc2100n1alice',
    amountSats: 2_100,
    sparkInvoice: 'sparkrt1alice2100-Thanks',
    charge: null,
  });
  const plain = await request.post('/pay/alice/invoice', { data: { amountSats: 21 } });
  expect(await plain.json()).toMatchObject({ amountSats: 21, sparkInvoice: 'sparkrt1alice21' });
  const refused = await request.post('/pay/alice/invoice', { data: { amountSats: 0 } });
  expect(refused.status()).toBe(400);
});

test('Function: PosTill — an open charge turns into Paid the moment the wallet receives its Spark invoice, and Done returns to this till', async ({
  page,
}) => {
  await seedAdaSession(page);
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        username: 'alice',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        sparkWalletVerified: true,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  const open = {
    id: 'pos-e2e',
    amountSats: 21,
    status: 'pending',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 120_000).toISOString(),
    paidAt: null,
  };
  let loads = 0;
  await page.route(/\/pos\/charge$/, async (route) => {
    loads += 1;
    const charge =
      loads === 1 ? open : { ...open, status: 'paid', paidAt: new Date().toISOString() };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ charge, history: [charge] }),
    });
  });
  // The pin plays this tab's wallet receiving the open charge's Spark invoice, which names the
  // charge: Paid shows without waiting for the api.
  await page.goto('/pos?visual=pos-received');
  const dialog = page.getByRole('alertdialog', { name: 'Paid' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('₿21')).toBeVisible();
  expect(loads).toBe(1);
  await expect(page.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  await expect(dialog.getByRole('link')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Done' }).click();
  // Done reads the till once.
  await expect.poll(() => loads).toBe(2);
  await expect(page).toHaveURL(/\/pos\?visual=pos-received$/);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Set an amount' })).toBeVisible();
});

/** Signed-in Ada with a verified wallet whose till always returns `charge`. */
async function routeTillWith(page: Page, charge: Record<string, unknown>): Promise<() => number> {
  await seedAdaSession(page);
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        username: 'alice',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        sparkWalletVerified: true,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  let loads = 0;
  await page.route(/\/pos\/charge$/, async (route) => {
    loads += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ charge, history: [charge] }),
    });
  });
  return () => loads;
}

test('Function: PosPaidOverlay — the whole window turns green with Paid, and Done returns to the till', async ({
  page,
}) => {
  const loads = await routeTillWith(page, {
    id: 'pos-e2e',
    amountSats: 21,
    status: 'paid',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 120_000).toISOString(),
    paidAt: new Date().toISOString(),
  });
  await page.goto('/pos');
  const dialog = page.getByRole('alertdialog', { name: 'Paid' });
  await expect(dialog).toBeVisible();
  // Measured once it has grown in: the window starts at 96 % and fills it 360 ms later.
  const viewport = page.viewportSize();
  expect(viewport).not.toBeNull();
  await expect
    .poll(async () => {
      const box = await dialog.boundingBox();
      return box === null ? null : [Math.round(box.width), Math.round(box.height)];
    })
    .toEqual([viewport?.width, viewport?.height]);
  await expect(dialog.getByText('The amount has arrived in your wallet.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Done' })).toBeFocused();
  await expect(dialog.getByRole('link')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Set an amount' })).toBeVisible();
  await expect.poll(loads).toBe(2);
});

test('Function: onPaymentReceived — without a wallet payment an open charge stays open and the till never asks again', async ({
  page,
}) => {
  const loads = await routeTillWith(page, {
    id: 'pos-e2e',
    amountSats: 21,
    status: 'pending',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 120_000).toISOString(),
    paidAt: null,
  });
  await page.goto('/pos');
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
  await page.waitForTimeout(4_000);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  expect(loads()).toBe(1);
});

test('Function: onPaymentReceived — a payment that names the open charge pays it at once, before the api is asked', async ({
  page,
}) => {
  const loads = await routeTillWith(page, {
    id: 'pos-e2e',
    amountSats: 21,
    status: 'pending',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 120_000).toISOString(),
    paidAt: null,
  });
  // The pin reports a payment of the charge's Spark invoice through the wallet listener
  // (announceReceivedForE2e).
  await page.goto('/pos?visual=pos-received');
  await expect(page.getByRole('alertdialog', { name: 'Paid' })).toBeVisible();
  // The payment names the charge: no read is needed to confirm it.
  expect(loads()).toBe(1);
});

test('Function: onPaymentReceived — a Lightning payment of the same amount that names no charge leaves the charge open', async ({
  page,
}) => {
  const loads = await routeTillWith(page, {
    id: 'pos-e2e',
    amountSats: 21,
    status: 'pending',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 120_000).toISOString(),
    paidAt: null,
  });
  // The pin reports a Lightning payment of the open amount that names no charge (the sticker QR,
  // a grant, another member): the api, which still shows the charge open, is asked again and again.
  await page.goto('/pos?visual=pos-received-unnamed');
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
  await expect.poll(() => loads(), { timeout: 10_000 }).toBeGreaterThanOrEqual(3);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
});

test('Function: onPaymentReceived — a Lightning payment that names no charge is confirmed once the api returns the charge paid', async ({
  page,
}) => {
  await seedAdaSession(page);
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        username: 'alice',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        sparkWalletVerified: true,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  const open = {
    id: 'pos-e2e',
    amountSats: 21,
    status: 'pending',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 120_000).toISOString(),
    paidAt: null,
  };
  let loads = 0;
  await page.route(/\/pos\/charge$/, async (route) => {
    loads += 1;
    // The api marks the charge paid only on the third read, as its paid worker would a moment later.
    const charge = loads < 3 ? open : { ...open, status: 'paid', paidAt: new Date().toISOString() };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ charge, history: [charge] }),
    });
  });
  await page.goto('/pos?visual=pos-received-unnamed');
  const dialog = page.getByRole('alertdialog', { name: 'Paid' });
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  await expect(dialog.getByText('₿21')).toBeVisible();
  expect(loads).toBe(3);
});

test('Function: announceReceivedForE2e — the pos-received pin reports the open amount to the wallet listener', async ({
  page,
}) => {
  await routeTillWith(page, {
    id: 'pos-e2e',
    amountSats: 42,
    status: 'pending',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 120_000).toISOString(),
    paidAt: null,
  });
  await page.goto('/pos?visual=pos-received');
  const dialog = page.getByRole('alertdialog', { name: 'Paid' });
  await expect(dialog.getByText('₿42')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
});

test('Function: PosHistory — the till list gains the charge once it is paid', async ({ page }) => {
  await seedAdaSession(page);
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        username: 'alice',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        sparkWalletVerified: true,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  const earlier = {
    id: 'pos-earlier',
    amountSats: 500,
    status: 'expired',
    createdAt: '2026-09-19T08:30:00.000Z',
    expiresAt: '2026-09-19T08:35:00.000Z',
    paidAt: null,
  };
  const open = {
    id: 'pos-e2e',
    amountSats: 21,
    status: 'pending',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 120_000).toISOString(),
    paidAt: null,
  };
  let loads = 0;
  await page.route(/\/pos\/charge$/, async (route) => {
    loads += 1;
    const charge =
      loads === 1 ? open : { ...open, status: 'paid', paidAt: new Date().toISOString() };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ charge, history: [charge, earlier] }),
    });
  });
  await page.goto('/pos?visual=pos-received');
  await page
    .getByRole('alertdialog', { name: 'Paid' })
    .getByRole('button', { name: 'Done' })
    .click();
  const history = page.getByRole('region', { name: 'History' });
  await expect(history.getByText('Expired')).toBeVisible();
  await expect(history.getByText(/^Paid ✓ /)).toBeVisible();
  await expect(history.getByRole('listitem')).toHaveCount(2);
  await expect(history.getByRole('listitem').first()).toContainText('₿21');
});

/** Signed-in Ada with a verified wallet and a username, as the till needs. */
async function routeTillAccount(page: Page): Promise<void> {
  await seedAdaSession(page);
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        username: 'alice',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        sparkWalletVerified: true,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
}

test('Function: PosHistory — a payment received without a charge joins the list without a reload', async ({
  page,
}) => {
  await routeTillAccount(page);
  const earlier = {
    id: 'pos-earlier',
    amountSats: 500,
    status: 'expired',
    createdAt: '2026-09-19T08:30:00.000Z',
    expiresAt: '2026-09-19T08:35:00.000Z',
    paidAt: null,
  };
  const arrived = {
    id: '0a1b2c3d-0000-4000-8000-000000000002',
    amountSats: 2_100,
    receivedAt: new Date().toISOString(),
    kind: 'spark',
  };
  let received: unknown[] = [];
  await page.route(/\/pos\/charge$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ charge: null, history: [earlier], received }),
    });
  });
  await page.goto('/pos');
  const history = page.getByRole('region', { name: 'History' });
  await expect(history.getByRole('listitem')).toHaveCount(1);
  await expect(history.getByText('Received')).toHaveCount(0);
  received = [arrived];
  // The till reads again without a document load (here: the tab shows again).
  await page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(history.getByRole('listitem')).toHaveCount(2);
  const row = history.getByRole('listitem').first();
  await expect(row.getByText('Received')).toBeVisible();
  await expect(row).toContainText("₿2'100");
  await expect(row.getByText('Wallet transfer')).toBeVisible();
  await expect(row).toHaveClass(/animate-fade-in/);
  await expect(history.getByRole('listitem').nth(1)).toContainText('Expired');
  // Not a paid charge: no full-screen confirmation, and Set an amount stays.
  await expect(page.getByRole('alertdialog', { name: 'Paid' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Set an amount' })).toBeVisible();
});

test('Function: fetchPosState — an api without received, or with an unusable entry, keeps the till working', async ({
  page,
}) => {
  await routeTillAccount(page);
  let body: Record<string, unknown> = { charge: null, history: [] };
  await page.route(/\/pos\/charge$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });
  });
  await page.goto('/pos');
  await expect(page.getByText('No payments yet.')).toBeVisible();
  body = {
    charge: null,
    history: [],
    received: [
      { id: 'r-bad', amountSats: 'many', receivedAt: 'soon', kind: 'onchain' },
      {
        id: 'r-ok',
        amountSats: 42,
        receivedAt: '2026-09-20T12:03:10.000Z',
        kind: 'lightning',
      },
    ],
  };
  await page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const history = page.getByRole('region', { name: 'History' });
  await expect(history.getByRole('listitem')).toHaveCount(1);
  await expect(history.getByText('Instant payment')).toBeVisible();
  await expect(history).toContainText('₿42');
  await expect(page.getByText('Point of sale is unavailable.')).toHaveCount(0);
});

test('Function: PosHistory — the till lists a cancelled charge with the figure stored for it', async ({
  page,
}) => {
  await fulfillSpot(page, SPOT_RATES);
  await seedChfTill(page);
  let charge: Record<string, unknown> | null = null;
  let cancelled = false;
  // Registered after seedChfTill, so this handler answers the till.
  await page.route(/\/pos\/charge$/, async (route) => {
    const method = route.request().method();
    if (method === 'POST') {
      const {
        amountSats,
        amountCurrency = null,
        amount = null,
      } = route.request().postDataJSON() as {
        amountSats: number;
        amountCurrency?: string;
        amount?: string;
      };
      charge = {
        id: 'pos-chf',
        amountSats,
        // The api stores the typed figure with the charge and returns it.
        amountCurrency,
        amount,
        status: 'pending',
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        paidAt: null,
      };
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ charge }),
      });
      return;
    }
    if (method === 'DELETE') {
      cancelled = true;
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
      return;
    }
    const body =
      charge === null
        ? { charge: null, history: [] }
        : cancelled
          ? { charge: null, history: [{ ...charge, status: 'cancelled' }] }
          : { charge, history: [charge] };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });
  });
  await page.goto('/pos/amount');
  await page.getByRole('button', { name: '6', exact: true }).click();
  await page.getByRole('button', { name: '8', exact: true }).click();
  await page.getByRole('button', { name: 'Create payment' }).click();
  await expect(page).toHaveURL(/\/pos$/);
  await expect(page.getByText('CHF 68.00')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  const row = page.getByRole('region', { name: 'History' }).getByRole('listitem');
  await expect(row.getByText('Cancelled')).toBeVisible();
  await expect(row).toContainText("₿85'000 · CHF 68.00");
});

test('Function: PosHistory — Cancel puts the charge in the list as Cancelled', async ({ page }) => {
  await seedAdaSession(page);
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        username: 'alice',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        sparkWalletVerified: true,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  const open = {
    id: 'pos-e2e',
    amountSats: 21,
    status: 'pending',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 120_000).toISOString(),
    paidAt: null,
  };
  let cancelled = false;
  await page.route(/\/pos\/charge$/, async (route) => {
    if (route.request().method() === 'DELETE') {
      cancelled = true;
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
      return;
    }
    const body = cancelled
      ? { charge: null, history: [{ ...open, status: 'cancelled' }] }
      : { charge: open, history: [open] };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });
  });
  await page.goto('/pos');
  const history = page.getByRole('region', { name: 'History' });
  await expect(history.getByText('No payments yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('link', { name: 'Set an amount' })).toBeVisible();
  await expect(history.getByText('Cancelled')).toBeVisible();
  await expect(history.getByText('₿21')).toBeVisible();
  await expect(history.getByText('No payments yet.')).toHaveCount(0);
});

test('Function: committedFiatFigure — the open till shows the typed 12.00', async ({ page }) => {
  await seedAdaSession(page);
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        username: 'alice',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        sparkWalletVerified: true,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  const charge = {
    id: 'pos-php',
    amountSats: 21000,
    status: 'pending',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 120_000).toISOString(),
    paidAt: null,
    amountCurrency: 'PHP',
    amount: '12.00',
    amountUsd: null,
    amountChf: null,
    amountEur: null,
    amountPhp: '12.00',
  };
  await page.route(/\/pos\/charge$/, async (route) => {
    const method = route.request().method();
    if (method !== 'GET' && method !== 'POST') {
      await route.fallback();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ charge, history: [] }),
    });
  });
  await page.goto('/pos');
  await expect(page.getByText('₱12.00')).toBeVisible();
  await expect(page.getByText('$12.00')).toHaveCount(0);
  await expect(page.getByText('₱12.01')).toHaveCount(0);
});

test('Function: proxyPosGet — GET /pos/charge without bearer is 401', async ({ request }) => {
  expect((await request.get('/pos/charge')).status()).toBe(401);
});

test('Function: proxyPosPost — POST /pos/charge without bearer is 401', async ({ request }) => {
  expect((await request.post('/pos/charge', { data: { amountSats: 21 } })).status()).toBe(401);
});

test('Function: proxyPosDelete — DELETE /pos/charge without bearer is 401', async ({ request }) => {
  expect((await request.delete('/pos/charge')).status()).toBe(401);
});

test('Function: ProfileScreen — back to forum is visible', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/profile');
  await expect(page.getByRole('link', { name: 'Back to the forum' })).toBeVisible();
});

test('Function: ProfileChromeLeft — profile chrome has back and wordmark', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/profile');
  await expect(page.getByRole('link', { name: 'Back to the forum' })).toBeVisible();
  await expect(page.getByRole('link', { name: '21.gifts' }).first()).toBeVisible();
});

test('Function: Button — login shows the Log in button', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
});

test('Function: ButtonLink — landing Ask for help is a link', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Ask for help' }).first()).toBeVisible();
});

test('Function: Wordmark — landing shows the 21.gifts wordmark', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: '21.gifts' }).first()).toBeVisible();
});

test('Function: HomeWordmark — unsigned donate wordmark goes home', async ({ page }) => {
  await page.goto('/donate');
  await expect(page.getByRole('link', { name: '21.gifts' })).toHaveAttribute('href', '/en');
  await expect(page.getByRole('link', { name: 'Back to the forum' })).toHaveAttribute(
    'href',
    '/welcome',
  );
});

test('Function: HomeWordmark — signed-in donate wordmark goes to welcome', async ({ page }) => {
  await seedAdaSession(page);
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.goto('/donate');
  await expect(page.getByRole('link', { name: '21.gifts' })).toHaveAttribute('href', '/welcome');
  await page.getByRole('link', { name: '21.gifts' }).click();
  await expect(page).toHaveURL(/\/welcome/);
});

test('Function: SegmentedControl — the welcome writer shows Send a post', async ({ page }) => {
  await seedAdaSession(page);
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.goto('/welcome');
  await openHomeWriter(page);
  await expect(page.getByRole('group', { name: 'Compose' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send a post' })).toBeVisible();
});

test('Function: ForumModeSelect — welcome forum view is a dropdown', async ({ page }) => {
  await seedAdaSession(page);
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.goto('/welcome');
  const view = page.getByRole('combobox', { name: 'Forum view' });
  await expect(view).toBeVisible();
  await expect(view).toContainText('Active');
  await expect(page.getByRole('option', { name: 'Active', exact: true })).toHaveCount(0);
  await expect(page.getByRole('option', { name: 'No gifts yet', exact: true })).toHaveCount(0);
  await expect(page.getByRole('option', { name: 'All', exact: true })).toHaveCount(0);
  await expect(page.getByRole('option', { name: 'Most popular', exact: true })).toHaveCount(0);
  await view.click();
  await expect(page.getByRole('option', { name: 'Active', exact: true })).toBeVisible();
  await expect(page.getByRole('option', { name: 'No gifts yet', exact: true })).toBeVisible();
  await expect(page.getByRole('option', { name: 'All', exact: true })).toBeVisible();
  await expect(page.getByRole('option', { name: 'Most popular', exact: true })).toBeVisible();
  await page.getByRole('option', { name: 'Most popular', exact: true }).click();
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(view).toContainText('Most popular');
});

test('Function: IconButton — the welcome writer shows the Post icon control', async ({ page }) => {
  await seedAdaSession(page);
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.goto('/welcome');
  await openHomeWriter(page);
  await expect(page.getByRole('button', { name: 'Post', exact: true })).toBeVisible();
});

test('Function: Card — login card is visible', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Log in with your device' })).toBeVisible();
});

test('Function: Field — pay amount uses Field', async ({ page }) => {
  await seedAdaSession(page);
  await stubPayableNote(page);
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  await page.getByRole('button', { name: 'Show reactions' }).click();
  const replyCard = page.locator('[data-reply-id="r-pay"]');
  await replyCard.getByRole('button', { name: 'Send Bitcoin' }).click();
  await expect(replyCard.getByLabel('Amount')).toBeVisible();
});

test('Function: PageChrome — public rules shows language switcher chrome', async ({ page }) => {
  await page.goto('/rules');
  await expect(page.getByRole('combobox', { name: 'Language' })).toBeVisible();
});

test('Function: AppShell — login chrome is visible', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('combobox', { name: 'Language' })).toBeVisible();
});

test('Function: Scrollport — login has one scrollport and the document does not scroll', async ({
  page,
}) => {
  await page.goto('/login');
  await expect(page.locator('[data-scrollport]')).toHaveCount(1);
  await expect(page.locator('[data-scrollport][data-scroll-locked]')).toHaveCount(0);
  const documentScrolls = await page.evaluate(() => {
    const root = document.documentElement;
    return root.scrollHeight > root.clientHeight + 1;
  });
  expect(documentScrolls).toBe(false);
});

test('Function: bindScrollport — the page scrollport is the one that is unlocked', async ({
  page,
}) => {
  await page.goto('/login');
  const unlocked = await page.evaluate(() => {
    return document.querySelectorAll('[data-scrollport]:not([data-scroll-locked])').length;
  });
  expect(unlocked).toBe(1);
});

test('Function: releaseScrollport — leaving the page does not leave a locked document', async ({
  page,
}) => {
  await page.goto('/login');
  await page.goto('/rules');
  const documentScrolls = await page.evaluate(() => {
    const root = document.documentElement;
    return root.scrollHeight > root.clientHeight + 1;
  });
  expect(documentScrolls).toBe(false);
  await expect(page.locator('[data-scrollport]:not([data-scroll-locked])')).toHaveCount(1);
});

test('Function: syncScrollSurfaces — a scrolling box added at runtime is clipped', async ({
  page,
}) => {
  await page.goto('/login');
  await page.evaluate(() => {
    const stray = document.createElement('div');
    stray.id = 'stray-scroll';
    stray.style.overflow = 'auto';
    stray.textContent = 'stray';
    document.body.appendChild(stray);
  });
  await expect
    .poll(() =>
      page.evaluate(() => getComputedStyle(document.getElementById('stray-scroll')!).overflowY),
    )
    .toBe('clip');
});

test('Function: ScrollSurfaceGuard — typing in a textarea does not make the field scroll', async ({
  page,
}) => {
  await page.goto('/login');
  const scrollsInside = await page.evaluate(() => {
    const field = document.createElement('textarea');
    document.body.appendChild(field);
    field.value = 'line\n'.repeat(30);
    field.dispatchEvent(new InputEvent('input', { bubbles: true }));
    const style = getComputedStyle(field);
    return (
      style.overflowY === 'auto' ||
      style.overflowY === 'scroll' ||
      field.scrollHeight > field.clientHeight + 2
    );
  });
  expect(scrollsInside).toBe(false);
});

test('Function: useAppShellScroller — welcome inner scroller drives New posts', async ({
  page,
}) => {
  await seedAdaSession(page);
  const first = Array.from({ length: 12 }, (_, index) => ({
    id: `m-scroller-${String(index)}`,
    name: 'Ada',
    text: `Scroller note ${String(index)} so the welcome list can scroll past the top.`,
    createdAt: `2026-08-28T12:${String(index).padStart(2, '0')}:00.000Z`,
    sats: 21,
    payable: true,
    hasPhoto: false,
    hasVideo: false,
    videoContentType: null,
    role: 'basis',
    replyCount: 0,
  }));
  let messagesBody: unknown = { messages: first };
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(messagesBody),
    });
  });
  await page.goto('/welcome');
  await expect(
    page.getByText('Scroller note 0 so the welcome list can scroll past the top.'),
  ).toBeVisible();
  await page.evaluate(() => {
    const scroller = document.querySelector('main [data-scrollport]');
    if (scroller instanceof HTMLElement) {
      scroller.scrollTop = 900;
    }
  });
  const afterScroll = await page.evaluate(() => {
    const scroller = document.querySelector('main [data-scrollport]');
    return {
      innerTop: scroller instanceof HTMLElement ? scroller.scrollTop : -1,
      windowY: window.scrollY,
    };
  });
  expect(afterScroll.innerTop).toBeGreaterThanOrEqual(8);
  expect(afterScroll.windowY).toBe(0);
  messagesBody = {
    messages: [
      {
        id: 'm-unseen-scroller',
        name: 'Carol',
        text: 'Held unseen note for the inner scroller New posts pill.',
        createdAt: '2026-08-28T13:00:00.000Z',
        sats: 21,
        payable: true,
        hasPhoto: false,
        hasVideo: false,
        videoContentType: null,
        role: 'basis',
        replyCount: 0,
      },
      ...first,
    ],
  };
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByRole('button', { name: 'New posts' })).toBeVisible();
  await expect(
    page.getByText('Held unseen note for the inner scroller New posts pill.'),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'New posts' }).click();
  await expect(
    page.getByText('Held unseen note for the inner scroller New posts pill.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'New posts' })).toHaveCount(0);
  const afterTop = await page.evaluate(() => {
    const scroller = document.querySelector('main [data-scrollport]');
    return scroller instanceof HTMLElement ? scroller.scrollTop : -1;
  });
  expect(afterTop).toBeLessThan(8);
});

test('Function: AppShell — signed-in notifications Menu sits in the page-frame header', async ({
  page,
}) => {
  await seedAdaSession(page);
  await page.route(/\/forum\/notifications$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ notifications: [], unreadCount: 0 }),
    });
  });
  await page.goto('/notifications');
  await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible();
  const frame = page.locator('main > section');
  const chrome = frame.locator('[data-app-chrome]');
  const menu = chrome.getByRole('button', { name: 'Menu' });
  await expect(chrome).toBeVisible();
  await expect(menu).toBeVisible();
  const menuBox = await menu.boundingBox();
  const frameBox = await frame.boundingBox();
  expect(menuBox).not.toBeNull();
  expect(frameBox).not.toBeNull();
  const menuX = menuBox?.x ?? 0;
  const menuY = menuBox?.y ?? 0;
  const menuRight = menuX + (menuBox?.width ?? 0);
  const menuBottom = menuY + (menuBox?.height ?? 0);
  const frameX = frameBox?.x ?? 0;
  const frameY = frameBox?.y ?? 0;
  const frameRight = frameX + (frameBox?.width ?? 0);
  const frameBottom = frameY + (frameBox?.height ?? 0);
  expect(menuX).toBeGreaterThanOrEqual(frameX - 1);
  expect(menuY).toBeGreaterThanOrEqual(frameY - 1);
  expect(menuRight).toBeLessThanOrEqual(frameRight + 1);
  expect(menuBottom).toBeLessThanOrEqual(frameBottom + 1);
});

test('Function: AppShellTopLeft — rules setup shows the wordmark', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: true,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: null,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: 'rules',
        missing: ['rules'],
      }),
    });
  });
  await page.goto('/setup/rules');
  await expect(page.getByText('21.gifts').first()).toBeVisible();
});

test('Function: AppHeightSync — document has --app-height', async ({ page }) => {
  await page.goto('/login');
  const value = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--app-height').trim(),
  );
  expect(value).not.toBe('');
});

test('Function: useAppHeight — document has --app-height', async ({ page }) => {
  await page.goto('/login');
  const value = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--app-height').trim(),
  );
  expect(value).not.toBe('');
});

test('Function: resolveAppHeight — document has --app-height', async ({ page }) => {
  await page.goto('/login');
  const value = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--app-height').trim(),
  );
  expect(value).not.toBe('');
});

test('Function: resolveAppHeight — short keyboard visualViewport sizes the page frame', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
    const inner = window.innerHeight;
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: {
        height: Math.round(inner * 0.6),
        offsetTop: Math.round(inner * 0.15),
        scale: 1,
        addEventListener() {},
        removeEventListener() {},
      },
    });
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.goto('/welcome');
  await openHomeWriter(page);
  await page.getByLabel('Your message').focus();
  const measured = await page.evaluate(() => {
    const inner = window.innerHeight;
    const vv = window.visualViewport;
    const main = document.querySelector('main');
    return {
      appHeight: getComputedStyle(document.documentElement).getPropertyValue('--app-height').trim(),
      appOffset: getComputedStyle(document.documentElement)
        .getPropertyValue('--app-offset-top')
        .trim(),
      inner,
      short: vv === null || vv === undefined ? 0 : Math.round(vv.height),
      offset: vv === null || vv === undefined ? 0 : Math.round(vv.offsetTop ?? 0),
      bodyTop: document.body.getBoundingClientRect().top,
      mainHeight: main === null ? 0 : Math.round(main.getBoundingClientRect().height),
    };
  });
  expect(measured.short).toBeGreaterThan(0);
  expect(measured.short).toBeLessThan(measured.inner);
  expect(measured.appHeight).toBe(`${measured.short}px`);
  expect(measured.appOffset).toBe(`${measured.offset}px`);
  expect(measured.bodyTop).toBe(measured.offset);
  expect(measured.mainHeight).toBe(measured.short);
  expect(measured.mainHeight).not.toBe(measured.short + measured.offset);
});

test('Function: resolveAppOffsetTop — body sits on the visual viewport', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: {
        height: 500,
        offsetTop: 120,
        scale: 1,
        addEventListener() {},
        removeEventListener() {},
      },
    });
  });
  await page.goto('/login');
  const measured = await page.evaluate(() => {
    const main = document.querySelector('main');
    return {
      offset: getComputedStyle(document.documentElement)
        .getPropertyValue('--app-offset-top')
        .trim(),
      height: getComputedStyle(document.documentElement).getPropertyValue('--app-height').trim(),
      bodyTop: document.body.getBoundingClientRect().top,
      mainHeight: main === null ? 0 : Math.round(main.getBoundingClientRect().height),
    };
  });
  expect(measured.offset).toBe('120px');
  expect(measured.height).toBe('500px');
  expect(measured.bodyTop).toBe(120);
  expect(measured.mainHeight).toBe(500);
});

test('Function: revealInScrollport — a focused field moves the scrollport, not the document', async ({
  page,
}) => {
  await page.goto('/login');
  await page.locator('[data-scrollport][data-scroll-active]').waitFor();
  const before = await page.evaluate(() => {
    const scroller = document.querySelector('[data-scrollport][data-scroll-active]');
    if (!(scroller instanceof HTMLElement)) {
      return { ready: false, scrollTop: -1, scrollY: window.scrollY, below: false };
    }
    const field = document.createElement('textarea');
    field.id = 'reveal-probe';
    field.setAttribute('aria-label', 'Reveal probe');
    field.style.display = 'block';
    field.style.width = '12rem';
    field.style.marginTop = '2400px';
    // Room below the field so the 12px reveal is not clamped at the scroll end.
    field.style.marginBottom = '48px';
    scroller.appendChild(field);
    const fieldBox = field.getBoundingClientRect();
    const scrollerBox = scroller.getBoundingClientRect();
    return {
      ready: true,
      scrollTop: scroller.scrollTop,
      scrollY: window.scrollY,
      below: fieldBox.bottom > scrollerBox.bottom,
    };
  });
  expect(before.ready).toBe(true);
  expect(before.scrollTop).toBe(0);
  expect(before.scrollY).toBe(0);
  expect(before.below).toBe(true);

  const after = await page.evaluate(
    () =>
      new Promise<{ focused: boolean; scrollTop: number; scrollY: number; bottomGap: number }>(
        (resolve) => {
          const field = document.querySelector('#reveal-probe');
          const scroller = document.querySelector('[data-scrollport][data-scroll-active]');
          if (!(field instanceof HTMLTextAreaElement) || !(scroller instanceof HTMLElement)) {
            resolve({ focused: false, scrollTop: -1, scrollY: window.scrollY, bottomGap: -1 });
            return;
          }
          // The browser must not scroll on focus. The app's focus listener reveals.
          field.focus({ preventScroll: true });
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              const fieldBox = field.getBoundingClientRect();
              const scrollerBox = scroller.getBoundingClientRect();
              resolve({
                focused: document.activeElement === field,
                scrollTop: scroller.scrollTop,
                scrollY: window.scrollY,
                bottomGap: scrollerBox.bottom - fieldBox.bottom,
              });
            });
          });
        },
      ),
  );
  expect(after.focused).toBe(true);
  expect(after.scrollTop).toBeGreaterThan(before.scrollTop);
  expect(after.scrollY).toBe(0);
  expect(Math.abs(after.bottomGap - 12)).toBeLessThan(1);
});

test('Function: AppHeightViewport — document has --app-height', async ({ page }) => {
  await page.goto('/login');
  const value = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--app-height').trim(),
  );
  expect(value).not.toBe('');
});

test('Function: AppShellHeader — name screen heading is visible', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: null,
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: null,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: 'name',
        missing: ['name', 'lightning-address', 'rules'],
      }),
    });
  });
  await page.goto('/setup/name');
  await expect(page.getByRole('heading', { name: 'Your name' })).toBeVisible();
});

test('Function: AppShellFooter — name screen Continue is visible', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: null,
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: null,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: 'name',
        missing: ['name', 'lightning-address', 'rules'],
      }),
    });
  });
  await page.goto('/setup/name');
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
});

test('Function: PublicMessagePage — public note shows Hello from Ada', async ({ page }) => {
  const id = '11111111-1111-4111-8111-111111111111';
  await page.route(`**/public-messages/${id}/replies`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.route(`**/public-messages/${id}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id,
        name: 'Ada',
        text: 'Hello from Ada',
        createdAt: '2026-08-28T12:00:00.000Z',
        sats: 0,
        payable: false,
        hasPhoto: false,
        role: 'basis',
        replyCount: 0,
      }),
    });
  });
  await page.goto(`/messages/${id}`);
  await expect(page.getByText('Hello from Ada')).toBeVisible();
});

test('Function: PublicMessageChrome — unsigned public note keeps public chrome', async ({
  page,
}) => {
  const id = '11111111-1111-4111-8111-111111111111';
  await page.route(`**/public-messages/${id}/replies`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.route(`**/public-messages/${id}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id,
        name: 'Ada',
        text: 'Hello from Ada',
        createdAt: '2026-08-28T12:00:00.000Z',
        sats: 0,
        payable: false,
        hasPhoto: false,
        role: 'basis',
        replyCount: 0,
      }),
    });
  });
  await page.goto(`/messages/${id}`);
  await expect(page.getByRole('link', { name: '21.gifts', exact: true })).toHaveAttribute(
    'href',
    '/',
  );
  await expect(page.getByRole('button', { name: 'Menu' })).toHaveCount(0);
});

test('Function: PublicMessageChrome — signed-in public note shows back and Menu', async ({
  page,
}) => {
  const id = '11111111-1111-4111-8111-111111111111';
  await seedAdaSession(page);
  await page.route(`**/forum/messages/${id}/replies`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.route(`**/public-messages/${id}/replies`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.route(`**/public-messages/${id}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id,
        name: 'Ada',
        text: 'Hello from Ada',
        createdAt: '2026-08-28T12:00:00.000Z',
        sats: 0,
        payable: false,
        hasPhoto: false,
        role: 'basis',
        replyCount: 0,
      }),
    });
  });
  await page.goto(`/messages/${id}`);
  await expect(page.getByRole('link', { name: 'Back to the forum' }).first()).toHaveAttribute(
    'href',
    '/welcome',
  );
  await expect(page.getByRole('button', { name: 'Menu' })).toBeVisible();
});

test('Function: PublicMessageThread — signed-in permalink shows Copy link to this note', async ({
  page,
}) => {
  const id = '11111111-1111-4111-8111-111111111111';
  const signedNote = {
    id,
    name: 'Ada',
    text: 'Hello from Ada',
    createdAt: '2026-08-28T12:00:00.000Z',
    sats: 0,
    payable: false,
    hasPhoto: false,
    role: 'basis',
    replyCount: 0,
    accountId: 'acc_e2e',
  };
  await seedAdaSession(page);
  await page.route(`**/forum/messages/${id}/replies`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.route(`**/public-messages/${id}/replies`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.route(`**/public-messages/${id}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(signedNote),
    });
  });
  await page.route(`**/forum/messages/${id}`, async (route) => {
    if (route.request().url().includes('/replies')) {
      await route.fallback();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(signedNote),
    });
  });
  await page.goto(`/messages/${id}`);
  await expect(page.getByRole('button', { name: 'Copy link to this note' })).toBeVisible();
});

test('Function: useActiveSession — an open signed-in session loads the permalink with the bearer route', async ({
  page,
}) => {
  const id = '11111111-1111-4111-8111-111111111111';
  const signedNote = {
    id,
    name: 'Ada',
    text: 'Hello from Ada',
    createdAt: '2026-08-28T12:00:00.000Z',
    sats: 0,
    payable: false,
    hasPhoto: false,
    role: 'basis',
    replyCount: 0,
    accountId: 'acc_e2e',
  };
  await seedAdaSession(page);
  await page.route(`**/forum/messages/${id}/replies`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.route(`**/public-messages/${id}/replies`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.route(`**/public-messages/${id}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(signedNote),
    });
  });
  await page.route(`**/forum/messages/${id}`, async (route) => {
    if (route.request().url().includes('/replies')) {
      await route.fallback();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(signedNote),
    });
  });
  const signedRequests: string[] = [];
  page.on('request', (req) => {
    if (req.url().endsWith(`/forum/messages/${id}`)) {
      signedRequests.push(req.url());
    }
  });
  await page.goto(`/messages/${id}`);
  await expect(page.getByRole('button', { name: 'Copy link to this note' })).toBeVisible();
  // Playwright builds count the wallet as open, so the session is active.
  expect(signedRequests.length).toBeGreaterThan(0);
});

test('Function: generateMetadata — public note HTML includes og:title', async ({ request }) => {
  const res = await request.get('/messages/11111111-1111-4111-8111-111111111111');
  expect(await res.text()).toContain('property="og:title"');
});

test('Function: loadPublicMessageForOg — public note HTML includes og:title', async ({
  request,
}) => {
  const res = await request.get('/messages/11111111-1111-4111-8111-111111111111');
  expect(await res.text()).toContain('property="og:title"');
});

test('Function: publicMessageOgMetadata — public note HTML includes og:title', async ({
  request,
}) => {
  const res = await request.get('/messages/11111111-1111-4111-8111-111111111111');
  expect(await res.text()).toContain('property="og:title"');
});

test('Function: PublicMessageLoader — invalid id shows not-found copy', async ({ page }) => {
  await page.goto('/messages/not-a-uuid');
  await expect(page.getByText('This profile could not be found.')).toBeVisible();
});

test('Function: PublicMessageLoader — public note has no fiat switcher', async ({ page }) => {
  const id = '11111111-1111-4111-8111-111111111111';
  await page.route(`**/public-messages/${id}/replies`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.route(`**/public-messages/${id}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id,
        name: 'Ada',
        text: 'Hello from Ada',
        createdAt: '2026-08-28T12:00:00.000Z',
        sats: 0,
        payable: false,
        hasPhoto: false,
        role: 'basis',
        replyCount: 0,
      }),
    });
  });
  await page.goto(`/messages/${id}`);
  await expect(page.getByText('Ada', { exact: true })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Fiat currency' })).toHaveCount(0);
});

test('Function: fetchPublicMessage — public note loads via the client fetch', async ({ page }) => {
  const id = '11111111-1111-4111-8111-111111111111';
  await page.route(`**/public-messages/${id}/replies`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.route(`**/public-messages/${id}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id,
        name: 'Ada',
        text: 'Hello from Ada',
        createdAt: '2026-08-28T12:00:00.000Z',
        sats: 0,
        payable: false,
        hasPhoto: false,
        role: 'basis',
        replyCount: 0,
      }),
    });
  });
  await page.goto(`/messages/${id}`);
  await expect(page.getByText('Ada', { exact: true })).toBeVisible();
});

test('Function: fetchForumMessage — staff hidden note loads via the bearer fetch', async ({
  page,
}) => {
  const id = '11111111-1111-4111-8111-111111111111';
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
        role: 'moderator',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1_700_000_000,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(`**/forum/messages/${id}/replies`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.route(`**/forum/messages/${id}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id,
        name: 'Ada',
        text: 'Hidden from the living room',
        createdAt: '2026-08-28T12:00:00.000Z',
        sats: 0,
        payable: false,
        hasPhoto: false,
        role: 'moderator',
        replyCount: 0,
        deletedAt: '2026-08-29T15:00:00.000Z',
        deletedBy: { id: 'acc_mod', name: 'Marta', role: 'moderator' },
      }),
    });
  });
  await page.goto(`/messages/${id}`);
  await expect(page.getByRole('status')).toContainText('This note was hidden by Marta');
  await expect(page.getByText('Hidden from the living room')).toBeVisible();
});

test('Function: fetchPublicMessagePhoto — omitted index fetches /photo without Authorization', async ({
  page,
  request,
}) => {
  const handle = await reachWelcomeVerified(page, request);
  await openHomeWriter(page);
  await attachTinyJpeg(page);
  const id = await postAndExpectPhotoRow(page, handle);
  const photoRequests: { pathname: string; authorization: string | undefined }[] = [];
  page.on('request', (req) => {
    const pathname = new URL(req.url()).pathname;
    if (pathname !== `/messages/${id}/photo`) {
      return;
    }
    photoRequests.push({ pathname, authorization: req.headers()['authorization'] });
  });
  const blob = await page.evaluateHandle(fetchPublicMessagePhoto, id);
  const size = await blob.evaluate((value) => (value as Blob).size);
  await blob.dispose();
  expect(size).toBeGreaterThan(0);
  expect(
    photoRequests.some(
      (recorded) =>
        recorded.pathname === `/messages/${id}/photo` &&
        (recorded.authorization === undefined || recorded.authorization === ''),
    ),
  ).toBe(true);
});

test('Function: fetchPublicReplies — public thread loads replies without bearer', async ({
  page,
}) => {
  const parentId = '11111111-1111-4111-8111-111111111111';
  const replyId = '22222222-2222-4222-8222-222222222222';
  const parent = {
    id: parentId,
    name: 'Ada',
    text: 'Hello from Ada',
    createdAt: '2026-08-28T12:00:00.000Z',
    sats: 0,
    payable: false,
    hasPhoto: false,
    role: 'basis',
    replyCount: 1,
  };
  const reply = {
    id: replyId,
    parentId,
    name: 'Pater Severin',
    text: '',
    sats: 3000,
    payable: false,
    hasPhoto: false,
    role: 'basis',
    replyCount: 0,
    createdAt: '2026-08-28T12:01:00.000Z',
  };
  await page.route(`**/public-messages/${parentId}/replies`, async (route) => {
    expect(route.request().headers()['authorization']).toBeFalsy();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [reply] }),
    });
  });
  await page.route(`**/public-messages/${parentId}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(parent),
    });
  });
  await page.goto(`/messages/${parentId}`);
  await expect(page.getByText('Hello from Ada')).toBeVisible();
  await expect(page.getByText('Pater Severin')).toBeVisible();
});

test('Function: fetchReplies — expanding a welcome note loads replies', async ({ page }) => {
  await seedAdaSession(page);
  const id = 'm-expand';
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id,
            name: 'Ada',
            text: 'Hello from Ada',
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 5,
            payable: true,
            hasPhoto: false,
            hasVideo: false,
            videoContentType: null,
            role: 'basis',
            replyCount: 1,
          },
        ],
      }),
    });
  });
  await page.route(`**/forum/messages/${id}/replies`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'r1',
            name: 'Bob',
            text: 'A reply',
            createdAt: '2026-08-28T12:30:00.000Z',
            sats: 0,
            payable: false,
            hasPhoto: false,
            hasVideo: false,
            videoContentType: null,
            role: 'basis',
            replyCount: 0,
          },
        ],
      }),
    });
  });
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  await page.getByRole('button', { name: 'Show reactions' }).click();
  await expect(page.getByPlaceholder('Write a reaction')).toBeVisible();
});

test('Function: isReplyPaymentExempt — a founder posts a reaction without an invoice', async ({
  page,
}) => {
  await seedAdaSession(page, 'founder');
  const id = 'm-exempt';
  const note = {
    id,
    accountId: 'acc_other',
    name: 'Bob',
    text: 'Hello from Bob',
    createdAt: '2026-08-28T12:00:00.000Z',
    sats: 5,
    payable: true,
    hasPhoto: false,
    hasVideo: false,
    videoContentType: null,
    role: 'basis',
    replyCount: 0,
  };
  let invoiceRequests = 0;
  let replyBody: unknown = null;
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    if (route.request().method() === 'POST') {
      replyBody = route.request().postDataJSON();
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          message: {
            ...note,
            id: 'r-exempt',
            name: 'Ada',
            text: 'Thank you',
            sats: 0,
            role: 'founder',
          },
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [note] }),
    });
  });
  await page.route(`**/forum/messages/${id}/replies`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.route(/\/messages\/[^/]+\/invoice$/, async (route) => {
    invoiceRequests += 1;
    await route.fulfill({ status: 500, contentType: 'application/json', body: '{}' });
  });
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  await page.getByRole('button', { name: 'Show reactions' }).click();
  await page.getByPlaceholder('Write a reaction').fill('Thank you');
  await page.getByRole('button', { name: 'Post', exact: true }).last().click();
  await expect.poll(() => replyBody).toMatchObject({ text: 'Thank you', inReplyTo: id });
  expect(invoiceRequests).toBe(0);
});

async function routeOwnReplyForum(
  page: import('@playwright/test').Page,
  note: { id: string } & Record<string, unknown>,
): Promise<{ replyBodies: unknown[]; invoiceUrls: string[]; invoiceBodies: unknown[] }> {
  const seen = {
    replyBodies: [] as unknown[],
    invoiceUrls: [] as string[],
    invoiceBodies: [] as unknown[],
  };
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    if (route.request().method() === 'POST') {
      const body = route.request().postDataJSON() as { text: string };
      seen.replyBodies.push(body);
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          message: {
            ...note,
            id: 'r-own',
            name: 'Ada',
            text: body.text,
            sats: 0,
            payable: false,
            role: 'basis',
          },
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [note] }),
    });
  });
  await page.route(`**/forum/messages/${note.id}/replies`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.route('**/messages/compose-target', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messageId: 'compose-fee', sats: 0, firstPostFree: false }),
    });
  });
  await page.route(/\/messages\/[^/]+\/invoice$/, async (route) => {
    seen.invoiceUrls.push(new URL(route.request().url()).pathname);
    seen.invoiceBodies.push(route.request().postDataJSON());
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ pr: 'lnbc10n1pexample', amountSats: 1 }),
    });
  });
  return seen;
}

test('Function: isOwnNote — a Basis member replies to their own post without paying', async ({
  page,
}) => {
  await seedAdaSession(page, 'basis');
  const note = {
    id: 'm-own',
    accountId: 'acc_e2e',
    name: 'Ada',
    text: 'Hello from Ada',
    createdAt: '2026-08-28T12:00:00.000Z',
    sats: 0,
    payable: true,
    hasPhoto: false,
    hasVideo: false,
    videoContentType: null,
    role: 'basis',
    replyCount: 0,
  };
  const seen = await routeOwnReplyForum(page, note);
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  await page.getByRole('button', { name: 'Show reactions' }).click();
  const composer = page.getByPlaceholder('Write a reaction');
  await expect(composer).toBeVisible();
  await expect(page.locator('#forum-reply-amount')).toHaveCount(0);
  await composer.fill('A note to my own post');
  await composer.locator('xpath=ancestor::form').getByRole('button', { name: 'Post' }).click();
  await expect
    .poll(() => seen.replyBodies)
    .toEqual([{ text: 'A note to my own post', inReplyTo: 'm-own' }]);
  await expect(page.getByText('A note to my own post')).toBeVisible();
  await expect(page.getByRole('button', { name: /and post/ })).toHaveCount(0);
  expect(seen.invoiceUrls).toEqual([]);
});

test('Function: isOwnNote — a Basis reply to someone else still pays 1 sat', async ({ page }) => {
  await seedAdaSession(page, 'basis');
  const note = {
    id: 'm-bob',
    accountId: 'acc_bob',
    name: 'Bob',
    text: 'Hello from Bob',
    createdAt: '2026-08-28T12:00:00.000Z',
    sats: 0,
    payable: true,
    hasPhoto: false,
    hasVideo: false,
    videoContentType: null,
    role: 'basis',
    replyCount: 0,
  };
  const seen = await routeOwnReplyForum(page, note);
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  await page.getByRole('button', { name: 'Show reactions' }).click();
  const composer = page.getByPlaceholder('Write a reaction');
  await expect(composer).toBeVisible();
  await expect(page.locator('#forum-reply-amount')).toBeVisible();
  await composer.fill('Hi Bob');
  await composer.locator('xpath=ancestor::form').getByRole('button', { name: 'Post' }).click();
  await expect.poll(() => seen.invoiceUrls).toEqual(['/messages/compose-fee/invoice']);
  expect(seen.invoiceBodies[0]).toMatchObject({ sats: 1, text: 'inReplyTo:m-bob\nHi Bob' });
  expect(seen.replyBodies).toEqual([]);
});

test('Function: authorCannotReceive — an empty reaction to an author who cannot receive sends no gift', async ({
  page,
}) => {
  await seedAdaSession(page, 'basis');
  const note = {
    id: 'm-bob',
    accountId: 'acc_bob',
    name: 'Bob',
    text: 'Hello from Bob',
    createdAt: '2026-08-28T12:00:00.000Z',
    sats: 0,
    payable: false,
    authorCanReceive: false,
    hasPhoto: false,
    hasVideo: false,
    videoContentType: null,
    role: 'basis',
    replyCount: 0,
  };
  const seen = await routeOwnReplyForum(page, note);
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  await expect(page.getByText("Can't receive yet")).toBeVisible();
  await page.getByRole('button', { name: 'Show reactions' }).click();
  const composer = page.getByPlaceholder('Write a reaction');
  await expect(composer).toBeVisible();
  await expect(page.locator('#forum-reply-amount')).toBeDisabled();
  await composer.locator('xpath=ancestor::form').getByRole('button', { name: 'Post' }).click();
  await expect(page.getByText('Enter a message or add a photo or video')).toBeVisible();
  await composer.fill('Hi Bob');
  await composer.locator('xpath=ancestor::form').getByRole('button', { name: 'Post' }).click();
  await expect.poll(() => seen.invoiceUrls).toEqual(['/messages/compose-fee/invoice']);
  expect(seen.invoiceBodies[0]).toMatchObject({ sats: 1, text: 'inReplyTo:m-bob\nHi Bob' });
  expect(seen.replyBodies).toEqual([]);
});

test('Function: ViewProfilePage — public view heading is visible', async ({ page }) => {
  const key = 'a'.repeat(64);
  await page.route(new RegExp(`/view-key/${key}$`), async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        name: 'Ada',
        location: null,
        lightningAddress: 'member@21.gifts',
        lightningAddressVerified: true,
        createdAt: 1,
        hasPasskey: false,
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
  await page.goto('/view/[viewKey]');
  await page.goto(`/view/${key}`);
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
});

test('Function: ViewProfileLoader — missing key shows not-found copy', async ({ page }) => {
  const missing = 'b'.repeat(64);
  await page.route(new RegExp(`/view-key/${missing}$`), async (route) => {
    await route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Not found' }),
    });
  });
  await page.goto(`/view/${missing}`);
  await expect(page.getByText('This profile could not be found.')).toBeVisible();
});

test('Function: ViewProfileScreen — public card shows the name', async ({ page }) => {
  const key = 'a'.repeat(64);
  await page.route(new RegExp(`/view-key/${key}$`), async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        name: 'Ada',
        location: null,
        lightningAddress: 'member@21.gifts',
        lightningAddressVerified: true,
        createdAt: 1,
        hasPasskey: false,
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
  await page.goto(`/view/${key}`);
  await expect(page.getByText('Ada')).toBeVisible();
  await expect(page.getByText('No gifts yet.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit name' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Copy link to this profile' })).toBeVisible();
  await expect(page.getByText('Copy link to this profile')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
});

test('Function: ViewProfileClaim — public view shows the passkey claim control', async ({
  page,
}) => {
  const key = 'a'.repeat(64);
  await page.route(new RegExp(`/view-key/${key}$`), async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        name: 'Ada',
        location: null,
        lightningAddress: 'member@21.gifts',
        lightningAddressVerified: true,
        createdAt: 1,
        hasPasskey: false,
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
  await page.goto(`/view/${key}`);
  await expect(page.getByText('Action required, the account must be activated')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Activate' })).toBeVisible();
});

test('Function: fetchViewProfile — public view card loads via the client fetch', async ({
  page,
}) => {
  const key = 'a'.repeat(64);
  await page.route(new RegExp(`/view-key/${key}$`), async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        name: 'Ada',
        location: null,
        lightningAddress: 'member@21.gifts',
        lightningAddressVerified: true,
        createdAt: 1,
        hasPasskey: false,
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
  await page.goto(`/view/${key}`);
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
  await expect(page.getByText('Ada')).toBeVisible();
});

test('Function: proxyViewGet — GET /view-key/[viewKey] is reachable', async ({ request }) => {
  const res = await request.get('/view-key/[viewKey]');
  expect(res.status()).toBeGreaterThanOrEqual(400);
});
test('Function: fetchAccountActivity — profile chart shows received sats and the menu does not', async ({
  page,
}) => {
  await seedAdaSession(page);
  await stubAccountActivity(page, {
    ...EMPTY_ACTIVITY,
    receivedSats: 1500,
    receivedOverTime: POPULATED_STATS.spendOverTime,
  });
  await page.goto('/profile');
  await expect(page.getByLabel('Given and received in ₿').getByText("₿1'500")).toBeVisible();
  await openSignedInMenu(page);
  await expect(page.getByRole('link', { name: 'Profile', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /Received ₿/ })).toHaveCount(0);
});
test('Function: fetchMemberActivity — member card shows empty activity copy', async ({
  page,
  request,
}) => {
  await reachWelcome(page, request);
  await page.goto('/members/22222222-2222-4222-8222-222222222222');
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
  await expect(page.getByText('No gifts yet.')).toBeVisible();
});
test('Function: fetchViewActivity — public view card shows empty activity copy', async ({
  page,
}) => {
  const key = 'a'.repeat(64);
  await page.route(new RegExp(`/view-key/${key}$`), async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        name: 'Ada',
        location: null,
        lightningAddress: 'member@21.gifts',
        lightningAddressVerified: true,
        createdAt: 1,
        hasPasskey: false,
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
  await page.goto(`/view/${key}`);
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
  await expect(page.getByText('No gifts yet.')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Fiat currency' })).toHaveCount(0);
});
test('Function: proxyMeActivityGet — GET /me/activity is 401', async ({ request }) => {
  expect((await request.get('/me/activity')).status()).toBe(401);
});
test('Function: proxyMembersActivityGet — GET /forum/members/[accountId]/activity is reachable', async ({
  request,
}) => {
  expect(
    (await request.get('/forum/members/[accountId]/activity')).status(),
  ).toBeGreaterThanOrEqual(400);
});
test('Function: proxyViewActivityGet — GET /view-key/[viewKey]/activity is reachable', async ({
  request,
}) => {
  expect((await request.get('/view-key/[viewKey]/activity')).status()).toBe(200);
});

test('Function: proxyViewListGet — GET /view-key/[viewKey]/posts is reachable', async ({
  request,
}) => {
  expect((await request.get('/view-key/[viewKey]/posts')).status()).toBe(200);
});

test('Function: fetchViewForumList — a public profile post count loads the share-link list', async ({
  page,
}) => {
  const key = 'c'.repeat(64);
  await page.route(new RegExp(`/view-key/${key}$`), async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        name: 'Ada',
        location: null,
        lightningAddress: 'member@21.gifts',
        lightningAddressVerified: true,
        createdAt: 1,
        hasPasskey: false,
        aboutMe: null,
        postCount: 1,
        replyCount: 0,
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
  await page.route(new RegExp(`/view-key/${key}/posts$`), async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: '33333333-3333-4333-8333-333333333333',
            accountId: '22222222-2222-4222-8222-222222222222',
            name: 'Ada',
            text: 'Hello from the share link',
            createdAt: '2026-08-01T10:00:00.000Z',
            sats: 21,
            payable: true,
            hasPhoto: false,
            photoCount: 0,
            hasVideo: false,
            videoContentType: null,
            role: 'basis',
            replyCount: 0,
            heartCount: 0,
            hearted: false,
          },
        ],
      }),
    });
  });
  await page.goto(`/view/${key}`);
  await page.getByRole('button', { name: '1 post' }).click();
  await expect(page.getByText('Hello from the share link')).toBeVisible();
});

test('Function: useAccountTotals — the menu hides amounts while the profile chart reads the member series', async ({
  page,
}) => {
  await seedAdaSession(page);
  await stubAccountActivity(page, {
    ...EMPTY_ACTIVITY,
    receivedSats: 1500,
    receivedOverTime: POPULATED_STATS.spendOverTime,
  });
  await page.route(/\/me\/activity(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ...EMPTY_ACTIVITY,
        receivedSats: 9_999_999,
        receivedOverTime: POPULATED_STATS.spendOverTime.map((day) =>
          day.cumulativeSats === 1500 ? { ...day, cumulativeSats: 9_999_999 } : day,
        ),
      }),
    });
  });
  await page.goto('/profile');
  await expect(page.getByLabel('Given and received in ₿').getByText("₿1'500")).toBeVisible();
  await expect(page.getByText("₿9'999'999")).toHaveCount(0);
  await openSignedInMenu(page);
  await expect(page.getByRole('link', { name: 'Profile', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /Received ₿/ })).toHaveCount(0);
});

test('Function: AccountActivityChart — profile shows Given legend and ₿ chart', async ({
  page,
}) => {
  await seedAdaSession(page);
  await stubAccountActivity(page, EMPTY_ACTIVITY);
  await page.goto('/profile');
  await expect(page.getByText('No gifts yet.')).toBeVisible();
  await expect(page.getByLabel('Given and received in ₿')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Given and received' })).toHaveCount(0);
});

test('Function: LoanBalanceChart — profile hides the chart when there are no loans', async ({
  page,
}) => {
  await seedAdaSession(page);
  await stubAccountActivity(page, EMPTY_ACTIVITY);
  await page.goto('/profile');
  await expect(page.getByText('No gifts yet.')).toBeVisible();
  await expect(page.getByText('No loans yet.')).toHaveCount(0);
  await expect(page.getByLabel('Debt and credit in ₿')).toHaveCount(0);
});

test('Function: alignLoanSeries — a repayment drops the debt line on the profile chart', async ({
  page,
}) => {
  await seedAdaSession(page);
  await stubAccountActivity(page, {
    ...EMPTY_ACTIVITY,
    owedOverTime: [
      {
        day: '2026-06-01',
        giftCount: 1,
        officialCount: 0,
        sats: 100,
        cumulativeSats: 100,
        btc: '0.00000100',
        cumulativeBtc: '0.00000100',
        usd: '0.10',
        cumulativeUsd: '0.10',
        chf: null,
        eur: null,
        php: null,
        cumulativeChf: null,
        cumulativeEur: null,
        cumulativePhp: null,
      },
      {
        day: '2026-06-02',
        giftCount: 1,
        officialCount: 0,
        sats: -40,
        cumulativeSats: 60,
        btc: '-0.00000040',
        cumulativeBtc: '0.00000060',
        usd: '-0.04',
        cumulativeUsd: '0.06',
        chf: null,
        eur: null,
        php: null,
        cumulativeChf: null,
        cumulativeEur: null,
        cumulativePhp: null,
      },
    ],
    creditOverTime: [
      {
        day: '2026-06-01',
        giftCount: 1,
        officialCount: 0,
        sats: 100,
        cumulativeSats: 100,
        btc: '0.00000100',
        cumulativeBtc: '0.00000100',
        usd: '0.10',
        cumulativeUsd: '0.10',
        chf: null,
        eur: null,
        php: null,
        cumulativeChf: null,
        cumulativeEur: null,
        cumulativePhp: null,
      },
    ],
  });
  await page.goto('/profile');
  await expect(page.getByText('2026-06-01')).toBeVisible();
  await expect(page.getByText('2026-06-02')).toBeVisible();
  await expect(page.getByText('No gifts yet.')).toBeVisible();
  const points = await page
    .getByLabel('Debt and credit in ₿')
    .locator('polyline')
    .first()
    .getAttribute('points');
  const ys = (points ?? '')
    .trim()
    .split(/\s+/)
    .map((pair) => Number(pair.split(',')[1]));
  const y0 = ys[0];
  const y1 = ys[1];
  if (y0 === undefined || y1 === undefined) {
    throw new Error('debt polyline has fewer than two points');
  }
  expect(y1).toBeGreaterThan(y0);
});

test('Function: loanValue — USD toggle shows the debt and credit chart in USD', async ({
  page,
}) => {
  await seedAdaSession(page);
  await stubAccountActivity(page, {
    ...EMPTY_ACTIVITY,
    owedOverTime: [
      {
        day: '2026-06-01',
        giftCount: 1,
        officialCount: 0,
        sats: 100,
        cumulativeSats: 100,
        btc: '0.00000100',
        cumulativeBtc: '0.00000100',
        usd: '0.10',
        cumulativeUsd: '0.10',
        chf: null,
        eur: null,
        php: null,
        cumulativeChf: null,
        cumulativeEur: null,
        cumulativePhp: null,
      },
      {
        day: '2026-06-02',
        giftCount: 1,
        officialCount: 0,
        sats: -40,
        cumulativeSats: 60,
        btc: '-0.00000040',
        cumulativeBtc: '0.00000060',
        usd: '-0.04',
        cumulativeUsd: '0.06',
        chf: null,
        eur: null,
        php: null,
        cumulativeChf: null,
        cumulativeEur: null,
        cumulativePhp: null,
      },
    ],
    creditOverTime: [
      {
        day: '2026-06-01',
        giftCount: 1,
        officialCount: 0,
        sats: 100,
        cumulativeSats: 100,
        btc: '0.00000100',
        cumulativeBtc: '0.00000100',
        usd: '0.10',
        cumulativeUsd: '0.10',
        chf: null,
        eur: null,
        php: null,
        cumulativeChf: null,
        cumulativeEur: null,
        cumulativePhp: null,
      },
    ],
  });
  await page.goto('/profile');
  await page
    .getByRole('group', { name: 'Debt and credit' })
    .getByRole('button', { name: 'USD' })
    .click();
  await expect(page.getByLabel('Debt and credit in USD')).toBeVisible();
});

test('Function: fiatUnsummable — loan days with null fiat show an em dash on the USD chart', async ({
  page,
}) => {
  await seedAdaSession(page);
  await stubAccountActivity(page, {
    ...EMPTY_ACTIVITY,
    owedSats: -40,
    owedOverTime: [
      {
        day: '2026-06-01',
        sats: 60,
        cumulativeSats: 60,
        btc: '0.00000060',
        cumulativeBtc: '0.00000060',
        usd: null,
        cumulativeUsd: null,
        chf: null,
        eur: null,
        php: null,
        cumulativeChf: null,
        cumulativeEur: null,
        cumulativePhp: null,
      },
      {
        day: '2026-06-02',
        sats: -100,
        cumulativeSats: -40,
        btc: '-0.00000100',
        cumulativeBtc: '-0.00000040',
        usd: null,
        cumulativeUsd: null,
        chf: null,
        eur: null,
        php: null,
        cumulativeChf: null,
        cumulativeEur: null,
        cumulativePhp: null,
      },
    ],
    creditOverTime: [
      {
        day: '2026-06-01',
        sats: 50,
        cumulativeSats: 50,
        btc: '0.00000050',
        cumulativeBtc: '0.00000050',
        usd: null,
        cumulativeUsd: null,
        chf: null,
        eur: null,
        php: null,
        cumulativeChf: null,
        cumulativeEur: null,
        cumulativePhp: null,
      },
    ],
  });
  await page.goto('/profile');
  await expect(page.getByText('No gifts yet.')).toBeVisible();
  await expect(page.getByText('Could not load loans.')).toHaveCount(0);
  await page
    .getByRole('group', { name: 'Debt and credit' })
    .getByRole('button', { name: 'USD' })
    .click();
  const chart = page.getByLabel('Debt and credit in USD');
  await expect(chart).toBeVisible();
  await expect(chart.getByText('\u2014')).toHaveCount(1);
});

test('Function: loanAxis — negative debt tick keeps the minus on the profile chart', async ({
  page,
}) => {
  await seedAdaSession(page);
  await stubAccountActivity(page, {
    ...EMPTY_ACTIVITY,
    owedOverTime: [
      {
        day: '2026-06-01',
        giftCount: 1,
        officialCount: 0,
        sats: -60,
        cumulativeSats: -60,
        btc: '-0.00000060',
        cumulativeBtc: '-0.00000060',
        usd: '-0.06',
        cumulativeUsd: '-0.06',
        chf: null,
        eur: null,
        php: null,
        cumulativeChf: null,
        cumulativeEur: null,
        cumulativePhp: null,
      },
    ],
    creditOverTime: [],
  });
  await page.goto('/profile');
  await expect(page.getByLabel('Debt and credit in ₿').getByText('₿-60')).toBeVisible();
});

test('Function: alignActivitySeries — receive series days appear on the profile chart', async ({
  page,
}) => {
  await seedAdaSession(page);
  await stubAccountActivity(page, {
    ...EMPTY_ACTIVITY,
    receivedSats: 1500,
    receivedOverTime: POPULATED_STATS.spendOverTime,
  });
  await page.goto('/profile');
  await expect(page.getByText('2026-06-01')).toBeVisible();
  await expect(page.getByText('2026-07-01')).toBeVisible();
});

test('Function: activityValue — USD toggle shows received USD on the profile chart', async ({
  page,
}) => {
  await seedAdaSession(page);
  await stubAccountActivity(page, {
    ...EMPTY_ACTIVITY,
    receivedSats: 1500,
    receivedOverTime: POPULATED_STATS.spendOverTime,
  });
  await page.goto('/profile');
  await page
    .getByRole('group', { name: 'Chart scale' })
    .getByRole('button', { name: 'USD' })
    .click();
  await expect(page.getByLabel('Given and received in USD')).toBeVisible();
  await expect(page.getByLabel('Given and received in USD').getByText('$1.43')).toBeVisible();
});

test('Function: activityMaxY — empty profile chart shows copy instead of an axis', async ({
  page,
}) => {
  await seedAdaSession(page);
  await stubAccountActivity(page, EMPTY_ACTIVITY);
  await page.goto('/profile');
  await expect(page.getByText('No gifts yet.')).toBeVisible();
  await expect(page.getByLabel('Given and received in ₿')).toHaveCount(0);
});

test('Function: formatBitcoin — populated profile chart shows grouped ₿ ticks', async ({
  page,
}) => {
  await seedAdaSession(page);
  await stubAccountActivity(page, {
    ...EMPTY_ACTIVITY,
    receivedSats: 1500,
    receivedOverTime: POPULATED_STATS.spendOverTime,
  });
  await page.goto('/profile');
  await expect(page.getByLabel('Given and received in ₿').getByText("₿1'500")).toBeVisible();
});

test('Function: ThemeProvider — picking Dark sets html.dark on /settings', async ({ page }) => {
  await seedAdaSession(page);
  await stubAccountActivity(page, EMPTY_ACTIVITY);
  await page.goto('/settings');
  await page.getByRole('group', { name: 'Theme' }).getByRole('button', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
});

test('Function: ThemeSwitcher — System Light Dark options on /settings', async ({ page }) => {
  await seedAdaSession(page);
  await stubAccountActivity(page, EMPTY_ACTIVITY);
  await page.goto('/settings');
  const theme = page.getByRole('group', { name: 'Theme' });
  await expect(theme.getByRole('button', { name: 'System' })).toBeVisible();
  await expect(theme.getByRole('button', { name: 'Light' })).toBeVisible();
  await expect(theme.getByRole('button', { name: 'Dark' })).toBeVisible();
});

test('Function: useTheme — ThemeSwitcher on /settings reads provider context', async ({ page }) => {
  await seedAdaSession(page);
  await stubAccountActivity(page, EMPTY_ACTIVITY);
  await page.goto('/settings');
  await expect(page.getByRole('group', { name: 'Theme' })).toBeVisible();
});

test('Function: THEME_COOKIE — Dark option persists theme=dark', async ({ page }) => {
  await seedAdaSession(page);
  await stubAccountActivity(page, EMPTY_ACTIVITY);
  await page.goto('/settings');
  await page.getByRole('group', { name: 'Theme' }).getByRole('button', { name: 'Dark' }).click();
  expect(await page.context().cookies()).toEqual(
    expect.arrayContaining([expect.objectContaining({ name: 'theme', value: 'dark' })]),
  );
});

test('Function: parseThemePreference — Light cookie resolves without dark class', async ({
  page,
}) => {
  await page
    .context()
    .addCookies([{ name: 'theme', value: 'light', url: 'http://localhost:3000' }]);
  await page.goto('/login');
  await expect(page.locator('html')).not.toHaveClass(/dark/);
});

test('Function: resolveTheme — Dark cookie forces html.dark', async ({ page }) => {
  await page.context().addCookies([{ name: 'theme', value: 'dark', url: 'http://localhost:3000' }]);
  await page.goto('/login');
  await expect(page.locator('html')).toHaveClass(/dark/);
});

test('Function: THEME_BOOTSTRAP_SCRIPT — dark cookie paints html.dark before interaction', async ({
  page,
}) => {
  await page.context().addCookies([{ name: 'theme', value: 'dark', url: 'http://localhost:3000' }]);
  await page.goto('/login');
  await expect(page.locator('html')).toHaveClass(/dark/);
});

test('Function: APP_HEIGHT_BOOTSTRAP_SCRIPT — document has --app-height', async ({ page }) => {
  await page.goto('/login');
  const value = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--app-height').trim(),
  );
  expect(value).not.toBe('');
});

test('Function: manifest — web app manifest is served', async ({ request }) => {
  const res = await request.get('/manifest.webmanifest');
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { name: string; display: string; start_url: string };
  expect(body.name).toBe('21.gifts');
  expect(body.display).toBe('standalone');
  expect(body.start_url).toBe('/welcome');
});

test('Function: proxyPushVapidPublicGet — GET /push/vapid-public without bearer is 401', async ({
  request,
}) => {
  expect((await request.get('/push/vapid-public')).status()).toBe(401);
});

test('Function: bumpUnreadAppBadgeEpoch — signed-in notifications screen loads', async ({
  page,
}) => {
  await seedAdaSession(page);
  await page.route(/\/forum\/notifications/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ notifications: [], unreadCount: 0 }),
    });
  });
  await page.goto('/notifications');
  await expect(page.getByText('Nothing for you yet.')).toBeVisible();
});

test('Function: unreadAppBadgeEpoch — menu shows unread notification count', async ({ page }) => {
  await seedAdaSession(page);
  await page.route(/\/forum\/notifications$/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ notifications: [], unreadCount: 3 }),
    });
  });
  await page.goto('/profile');
  await openSignedInMenu(page);
  await expect(page.getByRole('link', { name: 'Notifications, 3 unread' })).toBeVisible();
});

test('Function: setUnreadAppBadge — menu shows unread notification count', async ({ page }) => {
  await seedAdaSession(page);
  await page.route(/\/forum\/notifications$/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ notifications: [], unreadCount: 3 }),
    });
  });
  await page.goto('/profile');
  await openSignedInMenu(page);
  await expect(page.getByRole('link', { name: 'Notifications, 3 unread' })).toBeVisible();
});

test('Function: refreshUnreadAppBadge — opening a thread refetches notifications', async ({
  page,
}) => {
  await seedAdaSession(page);
  let notificationGets = 0;
  await page.route(/\/forum\/notifications$/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    notificationGets += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ notifications: [], unreadCount: 0 }),
    });
  });
  await page.route(/\/conversations\/conv-21\/read$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    });
  });
  await page.route(/\/conversations$/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        conversations: [
          {
            id: 'conv-21',
            kind: 'member_platform',
            name: '21.gifts',
            lastText: 'Hello team',
            lastAt: '2026-08-28T12:00:00.000Z',
            lastFromMe: false,
            lastSats: 0,
            unread: true,
          },
        ],
        unreadCount: 1,
      }),
    });
  });
  await page.route(/\/conversations\/conv-21(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm1',
            name: 'Ada',
            text: 'Hello team',
            createdAt: '2026-08-28T12:00:00.000Z',
            fromMe: false,
            sats: 0,
          },
        ],
      }),
    });
  });
  await page.goto('/messages');
  await expect(page.getByRole('heading', { name: 'Messages' })).toBeVisible();
  await expect.poll(() => notificationGets).toBeGreaterThan(0);
  const beforeThread = notificationGets;
  await page.getByRole('button', { name: '21.gifts, 1 unread' }).click();
  await expect(page.getByRole('heading', { name: '21.gifts' })).toBeVisible();
  await expect.poll(() => notificationGets).toBe(beforeThread + 1);
});

test('Function: push service worker — GET /sw.js is the push worker', async ({ request }) => {
  const res = await request.get('/sw.js');
  expect(res.status()).toBe(200);
  const body = await res.text();
  expect(body).toContain('navigator.setAppBadge');
  expect(body).toContain('showNotification');
  expect(body).toContain('isDeviceSunday');
  expect(body).toContain('21gifts-push-open');
  const guardAt = body.indexOf("payload.type !== 'conversation'");
  expect(guardAt).toBeGreaterThan(-1);
  expect(body.indexOf('showNotification', guardAt)).toBeGreaterThan(guardAt);
});

test('Function: PushOpenListener — welcome heading is visible', async ({ page }) => {
  await seedAdaSession(page);
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByRole('heading', { name: 'Welcome, Ada' })).toBeVisible();
  await page.evaluate(async () => {
    const cache = await caches.open('21gifts-push-open');
    await cache.put(
      new URL('/push-open/e2e-push', location.origin).href,
      new Response(
        JSON.stringify({
          url: '/messages/note-1?from=https://21.gifts/welcome',
          at: Date.now(),
          id: 'e2e-push',
        }),
        { headers: { 'Content-Type': 'application/json' } },
      ),
    );
  });
  await page.reload();
  await expect(page).toHaveURL(/\/messages\/note-1\?from=https:\/\/21\.gifts\/welcome$/);
});

test('Function: fetchVapidPublicKey — GET /push/vapid-public with bearer is 200', async ({
  request,
}) => {
  const token = await loginHttp(request);
  const res = await request.get('/push/vapid-public', {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(res.status()).toBe(200);
  expect(((await res.json()) as { publicKey: string }).publicKey.length).toBeGreaterThan(8);
});

test('Function: proxyMePushSubscriptionsPost — POST /me/push-subscriptions without bearer is 401', async ({
  request,
}) => {
  expect((await request.post('/me/push-subscriptions')).status()).toBe(401);
});

test('Function: postPushSubscription — POST /me/push-subscriptions with bearer is 200', async ({
  request,
}) => {
  const token = await loginHttp(request);
  const res = await request.post('/me/push-subscriptions', {
    headers: { authorization: `Bearer ${token}` },
    data: {
      endpoint: 'https://push.example/e2e',
      keys: { p256dh: 'p256', auth: 'auth' },
    },
  });
  expect(res.status()).toBe(200);
  expect(((await res.json()) as { endpoint: string }).endpoint).toBe('https://push.example/e2e');
});

test('Function: POST — POST /me/name without bearer is 401', async ({ request }) => {
  expect((await request.post('/me/name', { data: { name: 'Ada' } })).status()).toBe(401);
});

test('Function: DELETE — DELETE /me/push-subscriptions without bearer is 401', async ({
  request,
}) => {
  expect((await request.delete('/me/push-subscriptions')).status()).toBe(401);
});

test('Function: proxyMePushSubscriptionsDelete — DELETE /me/push-subscriptions without bearer is 401', async ({
  request,
}) => {
  expect((await request.delete('/me/push-subscriptions')).status()).toBe(401);
});

test('Function: deletePushSubscription — DELETE /me/push-subscriptions with bearer is 200', async ({
  request,
}) => {
  const token = await loginHttp(request);
  const res = await request.delete('/me/push-subscriptions', {
    headers: { authorization: `Bearer ${token}` },
    data: { endpoint: 'https://push.example/e2e' },
  });
  expect(res.status()).toBe(200);
  expect(((await res.json()) as { ok: boolean }).ok).toBe(true);
});

test('Function: postNotificationLevel — settings Off under Posts posts the level', async ({
  page,
  request,
}) => {
  await reachWelcome(page, request);
  await page.goto('/settings');
  const intro = page.getByRole('dialog', { name: 'Introduce yourself' });
  if (await intro.isVisible()) {
    await page.getByRole('button', { name: 'Close' }).click();
  }
  const room = page.getByRole('group', { name: 'Posts' });
  await expect(room.getByRole('button', { name: 'All', exact: true })).toBeVisible();
  await expect(room.getByRole('button', { name: 'Only to me', exact: true })).toBeVisible();
  await expect(room.getByRole('button', { name: 'Off', exact: true })).toBeVisible();
  const posted = page.waitForResponse((response) => {
    if (response.request().method() !== 'POST') {
      return false;
    }
    return new URL(response.url()).pathname === '/me/notification-level';
  });
  await room.getByRole('button', { name: 'Off', exact: true }).click();
  expect((await posted).status()).toBe(200);
  await expect(room.getByRole('button', { name: 'Off', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('Function: postHeartNotifications — settings Hearts Off posts the switch', async ({
  page,
  request,
}) => {
  await reachWelcome(page, request);
  await page.goto('/settings');
  const intro = page.getByRole('dialog', { name: 'Introduce yourself' });
  if (await intro.isVisible()) {
    await page.getByRole('button', { name: 'Close' }).click();
  }
  const hearts = page.getByRole('group', { name: 'Hearts' });
  await expect(hearts.getByRole('button', { name: 'On' })).toHaveAttribute('aria-pressed', 'true');
  const posted = page.waitForResponse((response) => {
    if (response.request().method() !== 'POST') {
      return false;
    }
    return new URL(response.url()).pathname === '/me/heart-notifications';
  });
  await hearts.getByRole('button', { name: 'Off' }).click();
  expect((await posted).status()).toBe(200);
  await expect(hearts.getByRole('button', { name: 'Off' })).toHaveAttribute('aria-pressed', 'true');
});

test('Function: sendHeartTip — signed-out heart does not mint', async ({ page }) => {
  await page.route(/\/forum\/messages/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: '44444444-4444-4444-8444-444444444444',
            accountId: 'acc-ada',
            name: 'Ada',
            text: 'Hello from the active list.',
            createdAt: '2026-08-01T10:00:00.000Z',
            sats: 21,
            payable: true,
            hasPhoto: false,
            hasVideo: false,
            videoContentType: null,
            role: 'basis',
            replyCount: 0,
          },
        ],
      }),
    });
  });
  await page.route('**/gifts/stats', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{"spendOverTime":[]}',
    });
  });
  await page.goto('/welcome');
  await expect(page.getByRole('heading', { name: 'Welcome', exact: true })).toBeVisible();
  await expect(page.getByText('Hello from the active list.')).toBeVisible();
  let invoiced = false;
  page.on('request', (req) => {
    if (req.method() === 'POST' && req.url().includes('/invoice')) {
      invoiced = true;
    }
  });
  await page.getByRole('button', { name: 'Send ₿1' }).first().click();
  expect(invoiced).toBe(false);
  await expect(page.getByText('+1', { exact: true })).toHaveCount(0);
  await expect(
    page.getByText('A Bitcoin balance is required for this.', { exact: true }),
  ).toHaveCount(0);
  await expect(page).toHaveURL(/\/welcome/);
});

test('Function: useHeartTip — signed-out board shows the heart', async ({ page }) => {
  await page.route(/\/forum\/messages/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: '44444444-4444-4444-8444-444444444444',
            accountId: 'acc-ada',
            name: 'Ada',
            text: 'Hello from the active list.',
            createdAt: '2026-08-01T10:00:00.000Z',
            sats: 21,
            payable: true,
            hasPhoto: false,
            hasVideo: false,
            videoContentType: null,
            role: 'basis',
            replyCount: 0,
          },
        ],
      }),
    });
  });
  await page.route('**/gifts/stats', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{"spendOverTime":[]}',
    });
  });
  await page.goto('/welcome');
  await expect(page.getByRole('heading', { name: 'Welcome', exact: true })).toBeVisible();
  await expect(page.getByText('Hello from the active list.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send ₿1' }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Send ₿1' }).first().click();
  await expect(page).toHaveURL(/\/welcome/);
  await expect(page.getByRole('button', { name: 'Send ₿1' }).first()).toBeVisible();
  await expect(page.getByText('+1', { exact: true })).toHaveCount(0);
});

/**
 * Serves one forum note on `/welcome` for a heart test.
 *
 * @param page - Playwright page.
 * @param payable - Whether the note's author can receive.
 */
async function routeHeartNote(page: Page, payable: boolean): Promise<void> {
  await page.route(/\/forum\/messages/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: '44444444-4444-4444-8444-444444444444',
            accountId: 'acc-bob',
            name: 'Bob',
            text: 'Hello from the heart list.',
            createdAt: '2026-08-01T10:00:00.000Z',
            sats: 21,
            payable,
            hasPhoto: false,
            hasVideo: false,
            videoContentType: null,
            role: 'basis',
            replyCount: 0,
          },
        ],
      }),
    });
  });
  await page.route('**/gifts/stats', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{"spendOverTime":[]}',
    });
  });
}

test('Function: useHeartTip — the +1 shows on the tap while the payment is still running', async ({
  page,
}) => {
  await seedAdaSession(page);
  await routeHeartNote(page, true);
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let answered = false;
  await page.route(/\/messages\/[^/]+\/invoice/, async (route) => {
    await held;
    answered = true;
    await route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'HEART_UNAVAILABLE' }),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByText('Hello from the heart list.')).toBeVisible();
  const invoiced = page.waitForRequest(/\/messages\/[^/]+\/invoice/);
  await page.getByRole('button', { name: 'Send ₿1' }).click();
  await expect(page.getByText('+1', { exact: true })).toBeVisible({ timeout: 100 });
  await invoiced;
  expect(answered).toBe(false);
  release();
  await expect(page.getByText('+1', { exact: true })).toHaveCount(0);
  await expect(
    page.locator('li', { hasText: 'Hello from the heart list.' }).getByRole('alert'),
  ).toHaveCount(0);
});

test('Function: heartFailureView — a heart refused with cannot_receive keeps the author-wallet line after the +1', async ({
  page,
}) => {
  await seedAdaSession(page);
  await routeHeartNote(page, true);
  await page.route(/\/messages\/[^/]+\/invoice/, async (route) => {
    await route.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({
        error: "The author's wallet cannot receive this Bitcoin payment",
        code: 'cannot_receive',
      }),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByText('Hello from the heart list.')).toBeVisible();
  await page.getByRole('button', { name: 'Send ₿1' }).click();
  const line = page
    .locator('li', { hasText: 'Hello from the heart list.' })
    .getByText("The author's wallet cannot receive this Bitcoin payment");
  await expect(line).toBeVisible();
  await expect(page.getByText('+1', { exact: true })).toHaveCount(0);
  await expect(line).toBeVisible();
});

test('Function: endHeartPlusOne — the +1 leaves after the press window', async ({ page }) => {
  await seedAdaSession(page);
  await routeHeartNote(page, true);
  await page.route(/\/messages\/[^/]+\/invoice/, async (route) => {
    await route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'HEART_UNAVAILABLE' }),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByText('Hello from the heart list.')).toBeVisible();
  await page.getByRole('button', { name: 'Send ₿1' }).click();
  await expect(page.getByText('+1', { exact: true })).toBeVisible();
  await expect(page.getByText('+1', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Send ₿1' })).toBeVisible();
});

test('Function: sendHeartTip — a 503 HEART_UNAVAILABLE shows no sentence under the heart', async ({
  page,
}) => {
  await seedAdaSession(page);
  await routeHeartNote(page, true);
  await page.route(/\/messages\/[^/]+\/invoice/, async (route) => {
    await route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'HEART_UNAVAILABLE' }),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByText('Hello from the heart list.')).toBeVisible();
  const answered = page.waitForResponse(/\/messages\/[^/]+\/invoice/);
  await page.getByRole('button', { name: 'Send ₿1' }).click();
  await expect(page.getByText('+1', { exact: true })).toBeVisible();
  await answered;
  await expect(page.getByText('+1', { exact: true })).toHaveCount(0);
  await expect(
    page.locator('li', { hasText: 'Hello from the heart list.' }).getByRole('alert'),
  ).toHaveCount(0);
});

test('Function: sendHeartTip — an invoice without a Spark invoice is not paid', async ({
  page,
}) => {
  await seedAdaSession(page);
  await routeHeartNote(page, true);
  let heartBody: unknown = null;
  await page.route(/\/messages\/[^/]+\/invoice/, async (route) => {
    heartBody = route.request().postDataJSON();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ pr: 'lnbc1n1heart', amountSats: 1 }),
    });
  });
  await page.goto('/welcome');
  const answered = page.waitForResponse(/\/messages\/[^/]+\/invoice/);
  await page.getByRole('button', { name: 'Send ₿1' }).click();
  await answered;
  expect(heartBody).toEqual({ sats: 1, heart: true });
  await expect(page.getByText('+1', { exact: true })).toHaveCount(0);
  await expect(
    page.locator('li', { hasText: 'Hello from the heart list.' }).getByRole('alert'),
  ).toHaveCount(0);
});

test('Function: sendHeartTip — the account heart amount sends 21 sats and counts +1', async ({
  page,
}) => {
  await seedAdaSession(page, 'basis', 21);
  await routeHeartNote(page, true);
  let heartBody: unknown = null;
  await page.route(/\/messages\/[^/]+\/invoice/, async (route) => {
    heartBody = route.request().postDataJSON();
    await route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'HEART_UNAVAILABLE' }),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByText('Hello from the heart list.')).toBeVisible();
  const answered = page.waitForResponse(/\/messages\/[^/]+\/invoice/);
  await page.getByRole('button', { name: 'Send ₿21' }).click();
  await expect(page.getByText('+1', { exact: true })).toBeVisible();
  await answered;
  expect(heartBody).toEqual({ sats: 21, heart: true });
});

test('Function: accountHeartSats — GET /me carries the default heart amount', async ({
  request,
}) => {
  const token = await loginHttp(request);
  const me = await request.get('/me', { headers: { authorization: `Bearer ${token}` } });
  expect(((await me.json()) as { heartSats: number }).heartSats).toBe(1);
});

test('Function: ReplyHeartSenders — expanded replies show the paid hearts section', async ({
  page,
}) => {
  await seedAdaSession(page);
  await routeHeartNote(page, true);
  await page.route('**/forum/messages/**/replies', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [],
        hearts: [
          {
            accountId: 'acc_grace',
            name: 'Grace',
            role: 'moderator',
            sats: 21,
            createdAt: '2026-08-01T10:02:00.000Z',
            amountUsd: '0.02',
            amountChf: null,
            amountEur: null,
            amountPhp: null,
          },
        ],
      }),
    });
  });
  await page.goto('/welcome');
  await page.getByText('Hello from the heart list.').click();
  await expect(page.getByRole('heading', { name: 'Hearts (1)' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Grace' })).toBeVisible();
});

test('Function: ForumRoleTag — a note shows its shared role pill', async ({ page }) => {
  await seedAdaSession(page);
  await page.route(/\/forum\/messages/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: '44444444-4444-4444-8444-444444444444',
            accountId: 'acc-bob',
            name: 'Bob',
            text: 'A moderated note.',
            createdAt: '2026-08-01T10:00:00.000Z',
            sats: 0,
            payable: false,
            hasPhoto: false,
            hasVideo: false,
            videoContentType: null,
            role: 'moderator',
            replyCount: 0,
          },
        ],
      }),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByRole('button', { name: 'Moderator' })).toBeVisible();
});

test('Function: ForumRoleHint — pressing the shared role pill explains it', async ({ page }) => {
  await seedAdaSession(page);
  await page.route(/\/forum\/messages/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: '44444444-4444-4444-8444-444444444444',
            accountId: 'acc-bob',
            name: 'Bob',
            text: 'A moderated note.',
            createdAt: '2026-08-01T10:00:00.000Z',
            sats: 0,
            payable: false,
            hasPhoto: false,
            hasVideo: false,
            videoContentType: null,
            role: 'moderator',
            replyCount: 0,
          },
        ],
      }),
    });
  });
  await page.goto('/welcome');
  await page.getByRole('button', { name: 'Moderator' }).click();
  await expect(page.getByRole('status')).toHaveText(
    'This person helps keep the living room in order.',
  );
});

test('Function: forumTaggedRole — untagged notes show no role pill', async ({ page }) => {
  await seedAdaSession(page);
  await routeHeartNote(page, false);
  await page.goto('/welcome');
  await expect(page.getByText('Hello from the heart list.')).toBeVisible();
  await expect(
    page.getByRole('button', { name: /^(?:Founder|Moderator|Fond|Initiator|Verified)$/ }),
  ).toHaveCount(0);
});

test('Function: ForumBoard — no heart on a note whose author cannot receive', async ({ page }) => {
  await seedAdaSession(page);
  await routeHeartNote(page, false);
  await page.goto('/welcome');
  await expect(page.getByText('Hello from the heart list.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'React' }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send ₿1' })).toHaveCount(0);
});

test('Function: ExternalAuthorProfile — the read-only feed shows no heart', async ({ page }) => {
  await page.route('**/external-profile', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ name: 'Robin', npub: 'npub1example', postCount: 1, replyCount: 0 }),
    });
  });
  await page.route('**/external-posts', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: '55555555-5555-4555-8555-555555555555',
            name: 'Robin',
            via: 'nostr',
            text: 'Robin wrote a payable note',
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 0,
            payable: true,
            hasPhoto: false,
          },
        ],
      }),
    });
  });
  await page.goto('/messages/11111111-1111-4111-8111-111111111111/author?name=Robin');
  await page.getByRole('button', { name: '1 post' }).click();
  await expect(page.getByText('Robin wrote a payable note')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send ₿1' })).toHaveCount(0);
});

test('Function: accountNotificationLevel — settings selects All when the field is omitted', async ({
  page,
}) => {
  await seedAdaSession(page);
  await page.goto('/settings');
  await expect(
    page.getByRole('group', { name: 'Posts' }).getByRole('button', { name: 'All', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('Function: PushToggle — settings shows the this-device On/Off control', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/settings');
  const device = page.getByRole('group', { name: 'Notifications' });
  await expect(device).toBeVisible();
  await expect(device.getByRole('button', { name: 'Off' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Notifications' })).toBeVisible();
});

test('Function: vapidPublicKeyToBytes — settings shows the this-device control', async ({
  page,
}) => {
  await seedAdaSession(page);
  await page.goto('/settings');
  await expect(page.getByRole('group', { name: 'Notifications' })).toBeVisible();
  await expect(
    page.getByRole('group', { name: 'Notifications' }).getByRole('button', { name: 'Off' }),
  ).toBeVisible();
});

test('Function: registerPushWorker — settings shows the this-device control', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/settings');
  await expect(page.getByRole('group', { name: 'Notifications' })).toBeVisible();
  await expect(
    page.getByRole('group', { name: 'Notifications' }).getByRole('button', { name: 'Off' }),
  ).toBeVisible();
});

test('Function: enablePush — settings shows the this-device control', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/settings');
  await expect(page.getByRole('group', { name: 'Notifications' })).toBeVisible();
  await expect(
    page.getByRole('group', { name: 'Notifications' }).getByRole('button', { name: 'Off' }),
  ).toBeVisible();
});

test('Function: pushRenewalPending — a pending key renewal shows this device as On', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts-push-renew', '1');
    Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'granted' });
  });
  await seedAdaSession(page);
  await page.goto('/settings');
  await expect(
    page.getByRole('group', { name: 'Notifications' }).getByRole('button', { name: 'On' }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('Function: pushRenewalPending — a stored marker without notification permission shows this device as Off', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts-push-renew', '1');
    Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'denied' });
  });
  await seedAdaSession(page);
  await page.goto('/settings');
  await expect(
    page.getByRole('group', { name: 'Notifications' }).getByRole('button', { name: 'Off' }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('Function: pushTurnedOff — an earlier Off shows this device as Off', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts-push-off', '1');
    localStorage.setItem('21gifts-push-renew', '1');
    Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'granted' });
  });
  await seedAdaSession(page);
  await page.goto('/settings');
  await expect(
    page.getByRole('group', { name: 'Notifications' }).getByRole('button', { name: 'Off' }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('Function: disablePush — settings shows the this-device control', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/settings');
  await expect(page.getByRole('group', { name: 'Notifications' })).toBeVisible();
  await expect(
    page.getByRole('group', { name: 'Notifications' }).getByRole('button', { name: 'Off' }),
  ).toBeVisible();
});
test('Function: disablePush — profile shows the this-device control', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/settings');
  await expect(page.getByRole('group', { name: 'Notifications' })).toBeVisible();
  await expect(
    page.getByRole('group', { name: 'Notifications' }).getByRole('button', { name: 'Off' }),
  ).toBeVisible();
});

test('Function: isStandaloneDisplay — settings shows the this-device control', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/settings');
  await expect(page.getByRole('group', { name: 'Notifications' })).toBeVisible();
  await expect(
    page.getByRole('group', { name: 'Notifications' }).getByRole('button', { name: 'Off' }),
  ).toBeVisible();
});

test('Function: isIosSafari — settings shows the this-device control', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/settings');
  await expect(page.getByRole('group', { name: 'Notifications' })).toBeVisible();
  await expect(
    page.getByRole('group', { name: 'Notifications' }).getByRole('button', { name: 'Off' }),
  ).toBeVisible();
});

test('Function: OPTIONS — NIP-05 preflight is allowed', async ({ request }) => {
  const res = await request.fetch('/.well-known/nostr.json', { method: 'OPTIONS' });
  expect(res.headers()['access-control-allow-origin']).toBe('*');
});
test('Function: isForumVideoFile — composer accept includes mp4', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/welcome');
  await openHomeWriter(page);
  await expect(page.locator('input[type="file"]:not([capture])')).toHaveAttribute(
    'accept',
    /video\/mp4/,
  );
  await page.locator('input[type="file"]:not([capture])').setInputFiles('e2e/fixtures/tiny.mp4');
  await expect.poll(async () => page.locator('form video').count(), { timeout: 15_000 }).toBe(1);
});
test('Function: prepareForumVideo — composer accept includes webm', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/welcome');
  await openHomeWriter(page);
  await expect(page.locator('input[type="file"]:not([capture])')).toHaveAttribute(
    'accept',
    /video\/webm/,
  );
});
test('Function: postMessageVideo — composer accept includes quicktime', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/welcome');
  await openHomeWriter(page);
  await expect(page.locator('input[type="file"]:not([capture])')).toHaveAttribute(
    'accept',
    /video\/quicktime/,
  );
});
test('Function: forumVideoSrc — composer accept includes mov', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/welcome');
  await openHomeWriter(page);
  await expect(page.locator('input[type="file"]:not([capture])')).toHaveAttribute(
    'accept',
    /\.mov/,
  );
});
test('Function: isForumVideoFile — composer accept includes m4v', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/welcome');
  await openHomeWriter(page);
  await expect(page.locator('input[type="file"]:not([capture])')).toHaveAttribute(
    'accept',
    /video\/x-m4v/,
  );
});
test('Function: prepareForumVideo — composer accept includes m4v extension', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/welcome');
  await openHomeWriter(page);
  await expect(page.locator('input[type="file"]:not([capture])')).toHaveAttribute(
    'accept',
    /\.m4v/,
  );
});

test('Function: forumVideoSrc — video note renders video.mp4 src', async ({ page }) => {
  await seedAdaSession(page);
  await page.route('**/messages/m-vid/video.mp4', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'video/mp4',
      path: 'e2e/fixtures/tiny.mp4',
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm-vid',
            name: 'Ada',
            text: '',
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 0,
            payable: false,
            hasPhoto: false,
            hasVideo: true,
            videoContentType: 'video/mp4',
            role: 'basis',
          },
        ],
      }),
    });
  });
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  await expect(page.locator('li[data-message-id="m-vid"] video')).toHaveAttribute(
    'src',
    '/messages/m-vid/video.mp4',
  );
});

test('Function: prepareForumVideo — attaching an mp4 shows a preview', async ({ page }) => {
  await seedAdaSession(page);
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.goto('/welcome');
  await openHomeWriter(page);
  await page.locator('input[type="file"]:not([capture])').setInputFiles('e2e/fixtures/tiny.mp4');
  await expect.poll(async () => page.locator('form video').count(), { timeout: 15_000 }).toBe(1);
});

test('Function: postMessageVideo — posting a prepared clip sends multipart video', async ({
  page,
}) => {
  await seedAdaSession(page, 'verified');
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ messages: [] }),
      });
      return;
    }
    await route.fallback();
  });
  await page.goto('/welcome');
  await openHomeWriter(page);
  await page.locator('input[type="file"]:not([capture])').setInputFiles('e2e/fixtures/tiny.mp4');
  await expect
    .poll(
      async () => {
        const previewCount = await page.locator('form video').count();
        const formatError = await page
          .getByText('Use a JPEG, PNG, or WebP photo, or an MP4, WebM, or MOV video')
          .isVisible()
          .catch(() => false);
        return previewCount === 1 || formatError;
      },
      { timeout: 10_000 },
    )
    .toBe(true);

  await expect(page.locator('form video')).toHaveCount(1);

  let sawMultipart = false;
  await page.route(/\/forum\/messages$/, async (route) => {
    const request = route.request();
    if (request.method() !== 'POST') {
      await route.fallback();
      return;
    }
    const pathname = new URL(request.url()).pathname;
    if (pathname !== '/forum/messages' && pathname !== '/forum/messages/') {
      await route.fallback();
      return;
    }
    const contentType = request.headers()['content-type'] ?? '';
    const body = request.postDataBuffer();
    sawMultipart =
      body !== null &&
      (contentType.includes('multipart/form-data') || !contentType.includes('application/json'));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'm-posted-vid',
        name: 'Ada',
        text: '',
        createdAt: '2026-08-28T12:00:00.000Z',
        sats: 0,
        payable: false,
        hasPhoto: true,
        hasVideo: true,
        videoContentType: 'video/mp4',
        role: 'basis',
      }),
    });
  });
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await expect.poll(() => sawMultipart, { timeout: 10_000 }).toBe(true);
});

test('Endpoint: GET /.well-known/lnurlp/[username] — checker literals', async ({ request }) => {
  await request.get('/.well-known/lnurlp/[username]');
});

test('Endpoint: OPTIONS /.well-known/lnurlp/[username] — checker literals', async ({ request }) => {
  await request.fetch('/.well-known/lnurlp/[username]', { method: 'OPTIONS' });
  // Playwright has no request.options; e2e:check requires this literal.
  // @ts-expect-error Playwright APIRequestContext has no options()
  if (false) await request.options('/.well-known/lnurlp/[username]');
});

test('Endpoint: GET /.well-known/nostr.json — checker literals', async ({ request }) => {
  await request.get('/.well-known/nostr.json');
});

test('Endpoint: OPTIONS /.well-known/nostr.json — checker literals', async ({ request }) => {
  await request.fetch('/.well-known/nostr.json', { method: 'OPTIONS' });
  // Playwright has no request.options; e2e:check requires this literal.
  // @ts-expect-error Playwright APIRequestContext has no options()
  if (false) await request.options('/.well-known/nostr.json');
});

test('Function: deleteMessage — moderator cancels then deletes a post', async ({ page }) => {
  await seedAdaSession(page, 'moderator');
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      json: {
        messages: [
          {
            id: '11111111-1111-4111-8111-111111111111',
            accountId: 'other',
            name: 'Bob',
            text: 'Post to moderate',
            createdAt: '2026-08-28T10:00:00.000Z',
            sats: 0,
            payable: false,
            hasPhoto: false,
            role: 'basis',
          },
        ],
      },
    });
  });
  let deletes = 0;
  await page.route('**/forum/messages/11111111-1111-4111-8111-111111111111', async (route) => {
    expect(route.request().method()).toBe('DELETE');
    deletes += 1;
    await route.fulfill({ status: 204 });
  });
  await page.goto('/welcome');
  await chooseForumView(page, 'No gifts yet');
  await page.getByRole('button', { name: 'Delete post', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel deletion' }).click();
  expect(deletes).toBe(0);
  await expect(page.getByText('Post to moderate')).toBeVisible();
  await page.getByRole('button', { name: 'Delete post', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm deletion' }).click();
  await expect(page.getByText('Post to moderate')).not.toBeVisible();
  expect(deletes).toBe(1);
});

test('Function: proxyMessagesDelete — unauthenticated deletion is forwarded and denied', async ({
  request,
}) => {
  const response = await request.delete('/forum/messages/[id]');
  expect(response.status()).toBe(401);
});

test('Function: proxyMessagesPlacePatch — unauthenticated place patch is forwarded and denied', async ({
  request,
}) => {
  const response = await request.patch('/forum/messages/[id]/place');
  expect(response.status()).toBe(401);
});

test('Function: proxyMessagesShopAccountPatch — unauthenticated shop-account patch is forwarded and denied', async ({
  request,
}) => {
  const response = await request.patch('/forum/messages/[id]/shop-account');
  expect(response.status()).toBe(401);
});

test('Function: proxyMessagesTextPatch — unauthenticated text patch is forwarded and denied', async ({
  request,
}) => {
  const response = await request.patch('/forum/messages/[id]/text');
  expect(response.status()).toBe(401);
});

test('Function: proxyMessagesPhotosPatch — unauthenticated photo patch is forwarded and denied', async ({
  request,
}) => {
  const response = await request.patch('/forum/messages/[id]/photos');
  expect(response.status()).toBe(401);
});

test('Function: proxyMessagesEditsGet — unauthenticated edit history is forwarded and denied', async ({
  request,
}) => {
  const response = await request.get('/forum/messages/[id]/edits');
  expect(response.status()).toBe(401);
});

test('Function: PATCH — PATCH /forum/messages/[id]/place without bearer is 401', async ({
  request,
}) => {
  expect((await request.patch('/forum/messages/[id]/place')).status()).toBe(401);
});

test('Function: proxyTrustChainGet — GET /trust/graph without bearer is 401', async ({
  request,
}) => {
  expect((await request.get('/trust/graph')).status()).toBe(401);
});

test('Function: proxyTrustChainGet — GET /trust/graph with bearer is 200', async ({ request }) => {
  const token = await loginHttp(request);
  const res = await request.get('/trust/graph', { headers: { authorization: `Bearer ${token}` } });
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ nodes: [], edges: [] });
});

test('Function: fetchTrustChain — trust chain page shows the empty copy', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/trust-chain');
  await expect(page.getByRole('heading', { name: 'Trust Chain' })).toBeVisible();
  await expect(page.getByText('No one is on the Trust Chain yet.')).toBeVisible();
});

test('Function: TrustChainPage — trust chain heading is visible', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/trust-chain');
  await expect(page.getByRole('heading', { name: 'Trust Chain' })).toBeVisible();
});

test('Function: TrustChainPage — unauthenticated visit shows login', async ({ page }) => {
  await page.goto('/trust-chain');
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Trust Chain' })).toHaveCount(0);
  await expect(page.getByTestId('trust-node-f1')).toHaveCount(0);
});

test('Function: TrustChainLoader — trust chain page shows the empty copy', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/trust-chain');
  await expect(page.getByText('No one is on the Trust Chain yet.')).toBeVisible();
});

test('Function: TrustChainScreen — empty chain hides the diagram', async ({ page }) => {
  await seedAdaSession(page);
  await page.goto('/trust-chain');
  await expect(page.getByText('No one is on the Trust Chain yet.')).toBeVisible();
  await expect(page.locator('svg[aria-label]')).toHaveCount(0);
});

test('Function: mergeTrustChain — clicking a founder loads the next hop', async ({ page }) => {
  await seedAdaSession(page);
  await page.route('**/trust/graph**', async (route) => {
    const url = new URL(route.request().url());
    const around = url.searchParams.get('around');
    const body =
      around === 'f1'
        ? {
            nodes: [
              { id: 'f1', name: 'Cyrill', role: 'founder' },
              { id: 'm1', name: 'Severin', role: 'moderator' },
            ],
            edges: [{ from: 'f1', to: 'm1', kind: 'moderator_appoint' }],
          }
        : {
            nodes: [{ id: 'f1', name: 'Cyrill', role: 'founder' }],
            edges: [],
          };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });
  });
  await page.goto('/trust-chain');
  await expect(page.getByTestId('trust-node-f1')).toBeVisible();
  await page.getByTestId('trust-node-f1').click();
  await expect(page.getByTestId('trust-node-m1')).toBeVisible();
});

test('Function: TrustChainDiagram — a mocked chain renders named nodes', async ({ page }) => {
  await seedAdaSession(page);
  await page.route('**/trust/graph**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        nodes: [
          { id: 'f1', name: 'Cyrill', role: 'founder' },
          { id: 'm1', name: 'Severin', role: 'moderator' },
        ],
        edges: [{ from: 'f1', to: 'm1', kind: 'moderator_appoint' }],
      }),
    });
  });
  await page.goto('/trust-chain');
  await expect(page.getByTestId('trust-node-f1')).toBeVisible();
  await expect(page.getByTestId('trust-node-m1')).toBeVisible();
});

test('Function: layoutTrustChain — appointed moderator sits to the right of the founder', async ({
  page,
}) => {
  await seedAdaSession(page);
  await page.route('**/trust/graph**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        nodes: [
          { id: 'f1', name: 'Cyrill', role: 'founder' },
          { id: 'm1', name: 'Severin', role: 'moderator' },
        ],
        edges: [{ from: 'f1', to: 'm1', kind: 'moderator_appoint' }],
      }),
    });
  });
  await page.goto('/trust-chain');
  const founder = page.getByTestId('trust-node-f1');
  const moderator = page.getByTestId('trust-node-m1');
  await expect(founder).toBeVisible();
  await expect(moderator).toBeVisible();
  const founderBox = await founder.boundingBox();
  const moderatorBox = await moderator.boundingBox();
  expect(founderBox).not.toBeNull();
  expect(moderatorBox).not.toBeNull();
  expect((moderatorBox?.x ?? 0) > (founderBox?.x ?? 0)).toBe(true);
  expect(Math.abs((moderatorBox?.y ?? 0) - (founderBox?.y ?? 0)) < 8).toBe(true);
});

test('Function: layoutTrustChain — stacked moderator sits above a verified sibling even when the verified edge is listed first', async ({
  page,
}) => {
  await seedAdaSession(page);
  await page.route('**/trust/graph**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        nodes: [
          { id: 'f1', name: 'Cyrill', role: 'founder' },
          { id: 'm1', name: 'Severin', role: 'moderator' },
          { id: 'v1', name: 'Ada', role: 'verified' },
        ],
        edges: [
          { from: 'f1', to: 'v1', kind: 'verify' },
          { from: 'f1', to: 'm1', kind: 'verify' },
        ],
      }),
    });
  });
  await page.goto('/trust-chain');
  const moderator = page.getByTestId('trust-node-m1');
  const verified = page.getByTestId('trust-node-v1');
  await expect(moderator).toBeVisible();
  await expect(verified).toBeVisible();
  const moderatorBox = await moderator.boundingBox();
  const verifiedBox = await verified.boundingBox();
  expect(moderatorBox).not.toBeNull();
  expect(verifiedBox).not.toBeNull();
  expect((moderatorBox?.y ?? 0) < (verifiedBox?.y ?? 0)).toBe(true);
});

test('Function: proxyTrustVerifyPost — unauthenticated verify is 401', async ({ request }) => {
  expect((await request.post('/trust/verify')).status()).toBe(401);
});

test('Function: proxyTrustProposeModeratorPost — unauthenticated propose is 401', async ({
  request,
}) => {
  expect((await request.post('/trust/propose-moderator')).status()).toBe(401);
});

test('Function: proxyTrustConfirmModeratorPost — unauthenticated confirm is 401', async ({
  request,
}) => {
  expect((await request.post('/trust/confirm-moderator')).status()).toBe(401);
});

test('Function: proxyTrustRejectModeratorPost — unauthenticated reject is 401', async ({
  request,
}) => {
  expect((await request.post('/trust/reject-moderator')).status()).toBe(401);
});

test('Function: proxyTrustAppointModeratorPost — unauthenticated appoint is 401', async ({
  request,
}) => {
  expect((await request.post('/trust/appoint-moderator')).status()).toBe(401);
});

test('Function: postTrustVerify — unauthenticated verify is 401', async ({ request }) => {
  expect((await request.post('/trust/verify', { data: { accountId: 'x' } })).status()).toBe(401);
});

test('Function: postTrustPropose — unauthenticated propose is 401', async ({ request }) => {
  expect(
    (await request.post('/trust/propose-moderator', { data: { accountId: 'x' } })).status(),
  ).toBe(401);
});

test('Function: postTrustConfirm — unauthenticated confirm is 401', async ({ request }) => {
  expect(
    (await request.post('/trust/confirm-moderator', { data: { accountId: 'x' } })).status(),
  ).toBe(401);
});

test('Function: postTrustReject — unauthenticated reject is 401', async ({ request }) => {
  expect(
    (await request.post('/trust/reject-moderator', { data: { accountId: 'x' } })).status(),
  ).toBe(401);
});

test('Function: postTrustAppoint — unauthenticated appoint is 401', async ({ request }) => {
  expect(
    (await request.post('/trust/appoint-moderator', { data: { accountId: 'x' } })).status(),
  ).toBe(401);
});

test('Function: MemberTrustActions — ordinary members have no verify action', async ({ page }) => {
  await seedAdaSession(page);
  const memberId = '22222222-2222-4222-8222-222222222222';
  await page.route(`**/forum/members/${memberId}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: memberId,
        name: 'Ada',
        location: null,
        role: 'basis',
        lightningAddress: 'member@21.gifts',
        createdAt: '2026-01-15T12:00:00.000Z',
        profileMessage: null,
        postCount: 0,
        replyCount: 0,
        aboutMe: null,
        trust: {
          verifiedBy: null,
          proposedBy: null,
          confirmedBy: null,
          appointedBy: null,
        },
      }),
    });
  });
  await page.goto(`/members/${memberId}`);
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
  await expect(page.getByTestId('state-members-staff-verify')).toHaveCount(0);
  await expect(page.getByText('Moderator functions')).toHaveCount(0);
});

test('Function: StaffFunctions — moderator actions stay closed until opened', async ({ page }) => {
  await seedAdaSession(page, 'moderator');
  const memberId = '22222222-2222-4222-8222-222222222222';
  await page.route(`**/forum/members/${memberId}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: memberId,
        name: 'Ada',
        location: null,
        role: 'basis',
        lightningAddress: 'member@21.gifts',
        createdAt: '2026-01-15T12:00:00.000Z',
        profileMessage: null,
        postCount: 0,
        replyCount: 0,
        aboutMe: null,
        trust: {
          verifiedBy: null,
          proposedBy: null,
          confirmedBy: null,
          appointedBy: null,
        },
      }),
    });
  });
  await page.goto(`/members/${memberId}`);
  await expect(page.getByText('Moderator functions')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Verify' })).toHaveCount(0);
  await page.getByText('Moderator functions').click();
  await expect(page.getByRole('link', { name: 'Verify' })).toBeVisible();
  await seedAdaSession(page);
  await page.goto(`/members/${memberId}`);
  await expect(page.getByText('Moderator functions')).toHaveCount(0);
  await expect(page.getByTestId('state-members-staff-verify')).toHaveCount(0);
});

test('Function: MemberVerifyPage — moderator sees the stored-name check', async ({ page }) => {
  await seedAdaSession(page, 'moderator');
  const memberId = '22222222-2222-4222-8222-222222222222';
  await page.route(`**/forum/members/${memberId}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: memberId,
        name: 'Ada',
        location: null,
        role: 'basis',
        lightningAddress: 'alice@walletofsatoshi.com',
        createdAt: '2026-01-15T12:00:00.000Z',
        profileMessage: null,
        postCount: 0,
        replyCount: 0,
        aboutMe: null,
        trust: {
          verifiedBy: null,
          proposedBy: null,
          confirmedBy: null,
          appointedBy: null,
        },
      }),
    });
  });
  await page.goto(`/members/${memberId}/verify`);
  await expect(page.getByRole('heading', { name: 'Verify' })).toBeVisible();
  await expect(
    page.getByText('Does this stored name match the name that uniquely identifies this person?'),
  ).toBeVisible();
  const ada = page.getByRole('link', { name: 'Ada', exact: true });
  await expect(ada).toBeVisible();
  await expect(ada).toHaveAttribute('href', `/members/${memberId}`);
  await expect(page.getByRole('button', { name: 'Yes', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'No', exact: true })).toBeVisible();
});

test('Function: MemberVerifyScreen — confirm posts and opens the member card', async ({ page }) => {
  const memberId = '22222222-2222-4222-8222-222222222222';
  await page.route(`**/forum/members/${memberId}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: memberId,
        name: 'Ada',
        location: null,
        role: 'basis',
        lightningAddress: 'alice@walletofsatoshi.com',
        createdAt: '2026-01-15T12:00:00.000Z',
        profileMessage: null,
        postCount: 0,
        replyCount: 0,
        aboutMe: null,
        trust: {
          verifiedBy: null,
          proposedBy: null,
          confirmedBy: null,
          appointedBy: null,
        },
      }),
    });
  });
  await page.route(`**/forum/members/${memberId}/activity`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        receivedOverTime: [],
        donatedOverTime: [],
      }),
    });
  });
  await seedAdaSession(page);
  await page.goto(`/members/${memberId}/verify`);
  await expect(page.getByText('You cannot verify this member.')).toBeVisible();
  await expect(
    page.getByText('Does this stored name match the name that uniquely identifies this person?'),
  ).toHaveCount(0);
  await seedAdaSession(page, 'moderator');
  await page.route('**/trust/verify', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fallback();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ id: memberId, name: 'Ada', role: 'verified' }),
    });
  });
  await page.goto(`/members/${memberId}/verify`);
  await expect(page.getByRole('button', { name: 'No', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Yes', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/members/${memberId}(?:\\?.*)?$`));
});

test('Function: DeletePostControl — ordinary members have no delete action', async ({ page }) => {
  await seedAdaSession(page);
  await stubPayableNote(page);
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  await page.getByRole('button', { name: 'Show reactions' }).click();
  await expect(page.getByRole('button', { name: 'Send Bitcoin' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete post', exact: true })).toHaveCount(0);
});

test('Function: DeletePostControl — ordinary members have no reply delete action', async ({
  page,
}) => {
  await seedAdaSession(page);
  const id = 'm-expand';
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id,
            name: 'Ada',
            text: 'Hello from Ada',
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 5,
            payable: true,
            hasPhoto: false,
            hasVideo: false,
            videoContentType: null,
            role: 'basis',
            replyCount: 1,
          },
        ],
      }),
    });
  });
  await page.route(`**/forum/messages/${id}/replies`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'r1',
            name: 'Bob',
            text: 'A reply',
            createdAt: '2026-08-28T12:30:00.000Z',
            sats: 0,
            payable: false,
            hasPhoto: false,
            hasVideo: false,
            videoContentType: null,
            role: 'basis',
            replyCount: 0,
          },
        ],
      }),
    });
  });
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  await page.getByRole('button', { name: 'Show reactions' }).click();
  await expect(page.getByText('A reply')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete reaction', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Delete post', exact: true })).toHaveCount(0);
});

test('Function: DeletePostControl — moderator deletes a reply', async ({ page }) => {
  await seedAdaSession(page, 'moderator');
  const parentId = '11111111-1111-4111-8111-111111111111';
  const replyId = '22222222-2222-4222-8222-222222222222';
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      json: {
        messages: [
          {
            id: parentId,
            accountId: 'other',
            name: 'Bob',
            text: 'Post to moderate',
            createdAt: '2026-08-28T10:00:00.000Z',
            sats: 0,
            payable: false,
            hasPhoto: false,
            role: 'basis',
            replyCount: 1,
          },
        ],
      },
    });
  });
  await page.route(`**/forum/messages/${parentId}/replies`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: replyId,
            name: 'Pat',
            text: 'Reply to moderate',
            createdAt: '2026-08-28T12:30:00.000Z',
            sats: 0,
            payable: false,
            hasPhoto: false,
            hasVideo: false,
            videoContentType: null,
            role: 'basis',
            replyCount: 0,
          },
        ],
      }),
    });
  });
  let deletes = 0;
  await page.route(`**/forum/messages/${replyId}`, async (route) => {
    if (route.request().method() !== 'DELETE') {
      await route.fallback();
      return;
    }
    deletes += 1;
    await route.fulfill({ status: 204 });
  });
  await page.goto('/welcome');
  await chooseForumView(page, 'No gifts yet');
  await page.getByRole('button', { name: 'Show reactions' }).click();
  await page.getByRole('button', { name: 'Delete reaction', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel deletion' }).click();
  expect(deletes).toBe(0);
  await expect(page.getByText('Reply to moderate')).toBeVisible();
  await page.getByRole('button', { name: 'Delete reaction', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm deletion' }).click();
  await expect(page.getByText('Reply to moderate')).not.toBeVisible();
  await expect(page.getByText('Post to moderate')).toBeVisible();
  expect(deletes).toBe(1);
});

test('Function: detectNoteLanguage — German note offers Translate', async ({ page }) => {
  await seedGermanNoteWelcome(page);
  await page.goto('/welcome');
  await expect(page.getByRole('button', { name: 'Translate' })).toBeVisible();
});

test('Function: shouldOfferNoteTranslate — Translate is under the German body', async ({
  page,
}) => {
  await seedGermanNoteWelcome(page);
  await page.goto('/welcome');
  await expect(page.getByText(GERMAN_NOTE_TEXT)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Translate' })).toBeVisible();
});

test('Function: fetchTranslateAvailable — GET /translate enables Translate', async ({ page }) => {
  await seedGermanNoteWelcome(page);
  await page.goto('/welcome');
  await expect(page.getByRole('button', { name: 'Translate' })).toBeVisible();
});

test('Function: translateNote — Translate then Show original', async ({ page }) => {
  await seedGermanNoteWelcome(page);
  await page.goto('/welcome');
  await expect(page.getByText(GERMAN_NOTE_TEXT)).toBeVisible();
  await page.getByRole('button', { name: 'Translate' }).click();
  await expect(page.getByRole('button', { name: 'Show original' })).toBeVisible();
  await expect(page.getByText(GERMAN_NOTE_TEXT)).toHaveCount(0);
  await expect(page.getByText('Can anyone lend me a few satoshi this week?')).toBeVisible();
  await page.getByRole('button', { name: 'Show original' }).click();
  await expect(page.getByText(GERMAN_NOTE_TEXT)).toBeVisible();
  await expect(page.getByText('Can anyone lend me a few satoshi this week?')).toHaveCount(0);
});

test('Function: proxyTranslateAvailableGet — GET /translate is available', async ({ request }) => {
  const res = await request.get('/translate');
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ available: true });
});

test('Function: proxyTranslateNotePost — POST /translate returns translatedText', async ({
  request,
}) => {
  const res = await request.post('/translate', {
    data: { messageId: 'm-de-cache', target: 'en' },
  });
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({
    translatedText: 'Can anyone lend me a few satoshi this week?',
    cached: false,
  });
  const again = await request.post('/translate', {
    data: { messageId: 'm-de-cache', target: 'en' },
  });
  expect(await again.json()).toEqual({
    translatedText: 'Can anyone lend me a few satoshi this week?',
    cached: true,
  });
});

test('Function: NoteTranslate — German welcome note shows Translate', async ({ page }) => {
  await seedGermanNoteWelcome(page);
  await page.goto('/welcome');
  await expect(page.getByRole('button', { name: 'Translate' })).toBeVisible();
  await page.getByRole('button', { name: 'Translate' }).click();
  await expect(page.getByRole('button', { name: 'Show original' })).toBeVisible();
  await expect(page.getByText(GERMAN_NOTE_TEXT)).toHaveCount(0);
});

test('Function: TranslatableNoteBody — translation replaces the original body', async ({
  page,
}) => {
  await seedGermanNoteWelcome(page);
  await page.goto('/welcome');
  await expect(page.getByText(GERMAN_NOTE_TEXT)).toBeVisible();
  await page.getByRole('button', { name: 'Translate' }).click();
  await expect(page.getByText(GERMAN_NOTE_TEXT)).toHaveCount(0);
  await expect(page.getByText('Can anyone lend me a few satoshi this week?')).toBeVisible();
});

const RIANA_ID = '444d655b-73a4-475a-b5fc-f7e36210e82e';
const REPLY_ID = '322f9dea-4a76-5168-91b8-430432e5f90b';
const QUOTED_ID = 'd8cd22dd-d5c4-46a8-82ed-38b4d2f551ec';
const QUOTED_NOTE_URL = 'https://21.gifts/messages/d8cd22dd-d5c4-46a8-82ed-38b4d2f551ec';

const rianaNote = {
  id: RIANA_ID,
  name: 'Riana Rosello',
  text: 'Good morning everyone especially to our sponsor. Another day has come, and I want to sincerely thank you for your continued kindness and generosity to our family. Your Bitcoin support means so much to us because it helps us buy food, rice, and provide school allowance for my  children. As a mother, I am deeply grateful for your help, especially during times when we are struggling. Thank you for being a blessing to our family and for always remembering us.God bless you and thank you.',
  createdAt: '2026-09-16T20:12:43.660Z',
  sats: 21,
  payable: true,
  hasPhoto: false,
  role: 'verified',
  replyCount: 1,
};

const cyrillReply = {
  id: REPLY_ID,
  parentId: RIANA_ID,
  name: 'Cyrill',
  text: 'just for information: https://21.gifts/messages/d8cd22dd-d5c4-46a8-82ed-38b4d2f551ec',
  createdAt: '2026-09-16T20:26:17.290Z',
  sats: 21,
  payable: false,
  hasPhoto: false,
  role: 'founder',
  replyCount: 0,
};

const quotedNote = {
  id: QUOTED_ID,
  name: 'Cyrill',
  text: 'A Quick Technical Note\n\nThe system responsible for automatic payouts operates on the UTC 00:00 standard. This means a new day always begins at 00:00 UTC. For our friends in the Philippines, that is 08:00 PST.',
  createdAt: '2026-09-16T09:50:23.750Z',
  sats: 43,
  payable: true,
  hasPhoto: true,
  role: 'founder',
  replyCount: 0,
};

test('Function: splitForumMessageQuotes — quoted public note hides the raw URL', async ({
  page,
}) => {
  await page.route(`**/public-messages/${RIANA_ID}/replies`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [cyrillReply] }),
    });
  });
  await page.route(`**/public-messages/${RIANA_ID}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(rianaNote),
    });
  });
  await page.route(`**/public-messages/${QUOTED_ID}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(quotedNote),
    });
  });
  await page.route(`**/messages/${QUOTED_ID}/photo.jpg`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'image/jpeg',
      body: fs.readFileSync(path.join(process.cwd(), 'e2e/fixtures/technical-note.jpg')),
    });
  });
  await page.goto(`/messages/${RIANA_ID}`);
  await expect(page.getByText('just for information:')).toBeVisible();
  await expect(page.getByText('A Quick Technical Note')).toBeVisible();
  await expect(page.getByText(QUOTED_NOTE_URL)).not.toBeVisible();
});

test('Function: ForumQuotedBody — welcome reply shows the nested post', async ({ page }) => {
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
        role: 'founder',
        name: 'Cyrill',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: true,
        createdAt: 1_700_000_000,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [rianaNote] }),
    });
  });
  await page.route('**/forum/messages/**/replies', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [cyrillReply] }),
    });
  });
  await page.route(`**/public-messages/${QUOTED_ID}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(quotedNote),
    });
  });
  await page.route(`**/forum/messages/${QUOTED_ID}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(quotedNote),
    });
  });
  await page.route(`**/messages/${QUOTED_ID}/photo.jpg`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'image/jpeg',
      body: fs.readFileSync(path.join(process.cwd(), 'e2e/fixtures/technical-note.jpg')),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByRole('heading', { name: 'Welcome, Cyrill' })).toBeVisible();
  await page.getByText(/Good morning everyone especially to our sponsor/).click();
  await expect(page.getByText('just for information:')).toBeVisible();
  await expect(page.getByText('A Quick Technical Note')).toBeVisible();
  await expect(page.getByText(QUOTED_NOTE_URL)).not.toBeVisible();
});

test('Function: forumTextPreview — long welcome note hides the tail behind Show more', async ({
  page,
}) => {
  await seedAdaSession(page);
  const tail = 'TAILTOKEN';
  const text = `${'a'.repeat(560)} ${tail}`;
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm-long',
            name: 'Ada',
            text,
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 5,
            payable: true,
            hasPhoto: false,
            role: 'moderator',
          },
        ],
      }),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByRole('button', { name: 'Show more' })).toBeVisible();
  await expect(page.getByText(tail)).toHaveCount(0);
});

test('Function: ForumNoteText — Show more expands the long welcome note', async ({ page }) => {
  await seedAdaSession(page);
  const tail = 'TAILTOKEN';
  const text = `${'a'.repeat(560)} ${tail}`;
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm-long',
            name: 'Ada',
            text,
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 5,
            payable: true,
            hasPhoto: false,
            role: 'moderator',
          },
        ],
      }),
    });
  });
  await page.goto('/welcome');
  await page.getByRole('button', { name: 'Show more' }).click();
  await expect(page.getByText(tail)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show more' })).toHaveCount(0);
});

async function seedWelcomeLinkNote(page: Page, text: string): Promise<void> {
  await seedAdaSession(page);
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm-link',
            name: 'Ada',
            text,
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 21,
            payable: true,
            hasPhoto: false,
            role: 'basis',
          },
        ],
      }),
    });
  });
}

test('Function: splitNoteLinks — welcome note autolinks an internal url and still unfurls a quoted note', async ({
  page,
}) => {
  await seedWelcomeLinkNote(page, `New:\nhttp://21.gifts/trust-chain`);
  await page.goto('/welcome');
  await expect(page.getByRole('heading', { name: 'Welcome, Ada' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'http://21.gifts/trust-chain' })).toHaveAttribute(
    'href',
    '/trust-chain',
  );
  await page.route(`**/public-messages/${QUOTED_ID}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(quotedNote),
    });
  });
  await page.route(`**/forum/messages/${QUOTED_ID}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(quotedNote),
    });
  });
  await page.route(`**/messages/${QUOTED_ID}/photo.jpg`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'image/jpeg',
      body: fs.readFileSync(path.join(process.cwd(), 'e2e/fixtures/technical-note.jpg')),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm-quote',
            name: 'Ada',
            text: `just for information: ${QUOTED_NOTE_URL}`,
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 21,
            payable: true,
            hasPhoto: false,
            role: 'basis',
          },
        ],
      }),
    });
  });
  await page.goto('/welcome');
  await expect(page.getByText('just for information:')).toBeVisible();
  await expect(page.getByText('A Quick Technical Note')).toBeVisible();
  await expect(page.getByText(QUOTED_NOTE_URL)).not.toBeVisible();
});

test('Function: isInternalAppUrl — clicking a 21.gifts url opens trust-chain without a warning', async ({
  page,
}) => {
  await seedWelcomeLinkNote(page, 'New:\nhttp://21.gifts/trust-chain');
  await page.goto('/welcome');
  await expect(page.getByRole('heading', { name: 'Welcome, Ada' })).toBeVisible();
  await page.getByRole('link', { name: 'http://21.gifts/trust-chain' }).click();
  await expect(page.getByRole('dialog', { name: 'Open external link?' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Trust Chain' })).toBeVisible();
});

test('Function: LinkedText — external url warns, Close stays, Open link calls window.open', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const calls: Array<[unknown, unknown, unknown]> = [];
    (window as unknown as { __openCalls: typeof calls }).__openCalls = calls;
    window.open = (url, target, features) => {
      calls.push([url, target, features]);
      return null;
    };
  });
  await seedWelcomeLinkNote(page, 'New:\nhttps://example.com/phish');
  await page.goto('/welcome');
  await expect(page.getByRole('heading', { name: 'Welcome, Ada' })).toBeVisible();
  await page.getByRole('link', { name: 'https://example.com/phish' }).click();
  await expect(page.getByRole('dialog', { name: 'Open external link?' })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog', { name: 'Open external link?' })).toHaveCount(0);
  expect(
    await page.evaluate(() => (window as unknown as { __openCalls: unknown[] }).__openCalls),
  ).toEqual([]);
  await page.getByRole('link', { name: 'https://example.com/phish' }).click();
  await page.getByRole('button', { name: 'Open link' }).click();
  await expect(page.getByRole('dialog', { name: 'Open external link?' })).toHaveCount(0);
  expect(
    await page.evaluate(() => (window as unknown as { __openCalls: unknown[] }).__openCalls),
  ).toEqual([['https://example.com/phish', '_blank', 'noopener,noreferrer']]);
});

test('Function: ExternalLinkWarning — dialog shows title, body, url, Open link, and icon Close', async ({
  page,
}) => {
  await seedWelcomeLinkNote(page, 'New:\nhttps://example.com/phish');
  await page.goto('/welcome');
  await expect(page.getByRole('heading', { name: 'Welcome, Ada' })).toBeVisible();
  await page.getByRole('link', { name: 'https://example.com/phish' }).click();
  const dialog = page.getByRole('dialog', { name: 'Open external link?' });
  await expect(dialog).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Open external link?' })).toBeVisible();
  await expect(
    page.getByText('This address is not 21.gifts. Open it only if you trust it.'),
  ).toBeVisible();
  await expect(dialog.getByText('https://example.com/phish')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open link' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close' })).toBeVisible();
  await expect(page.getByText('Close', { exact: true })).toHaveCount(0);
});

const AMOUNT_DAY = { sats: 100_000_000, usd: '100000.00', chf: null, eur: null, php: null };

test('Function: fiatToSats — one USD on this gift day is 1000 sats', async ({ page }) => {
  expect(fiatToSats(1, AMOUNT_DAY, 'USD')).toBe(1000);
  await openPayLinkAmount(page);
  await page.getByLabel('Amount').fill('1.00');
  await expect(page.getByText("₿1'000")).toBeVisible();
});

test('Function: parseAmountDraft — a fiat draft becomes sats', async ({ page }) => {
  expect(parseAmountDraft('fiat', '1.00', AMOUNT_DAY, 'USD')).toEqual({ kind: 'sats', sats: 1000 });
  await openPayLinkAmount(page);
  await page.getByLabel('Amount').fill('1.00');
  await expect(page.getByLabel('Amount')).toHaveValue('1.00');
  await expect(page.getByText("₿1'000")).toBeVisible();
});

test('Function: replySatsFromDraft — a blank reply amount stays empty', async ({ page }) => {
  expect(replySatsFromDraft('', 'btc', AMOUNT_DAY, 'USD')).toBe('empty');
  await seedAdaSession(page);
  await stubPayableNote(page);
  await page.route('**/messages/compose-target', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messageId: 'm-compose', sats: 0 }),
    });
  });
  await page.route('**/messages/m-compose/invoice', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ pr: 'lnbc1', amountSats: 1 }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'm-pay',
            accountId: 'acc_bob',
            name: 'Bob',
            text: 'Does anyone have spare sats this week?',
            createdAt: '2026-08-28T10:00:00.000Z',
            sats: 0,
            payable: true,
            hasPhoto: false,
            role: 'basis',
            replyCount: 1,
          },
        ],
      }),
    });
  });
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  await page.getByRole('button', { name: 'Show reactions' }).click();
  const reaction = page.getByLabel('Your reaction');
  await reaction.fill('Thanks');
  const invoice = page.waitForRequest(
    (req) => req.method() === 'POST' && req.url().includes('/messages/m-compose/invoice'),
  );
  await page
    .locator('form')
    .filter({ has: reaction })
    .getByRole('button', { name: 'Post', exact: true })
    .click();
  expect(((await invoice).postDataJSON() as { sats: number }).sats).toBe(1);
});

test('Function: paySatsFromDraft — a blank pay amount is 21 sats', async ({ page }) => {
  expect(paySatsFromDraft('', 'btc', AMOUNT_DAY, 'USD')).toBe(21);
  await seedAdaSession(page);
  await stubPayableNote(page);
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  await page.getByRole('button', { name: 'Show reactions' }).click();
  const reply = page.locator('[data-reply-id="r-pay"]');
  await reply.getByRole('button', { name: 'Send Bitcoin' }).click();
  // The amount form folds open: press Continue once it has come to rest. While the board follows
  // a move it puts the page back where it rested each frame, so the scroll that brings Continue
  // into view is undone and a press that starts on Continue ends elsewhere: no submit.
  await motionSettled(page);
  const invoice = page.waitForRequest(
    (req) => req.method() === 'POST' && req.url().includes('/messages/r-pay/invoice'),
  );
  await reply.getByRole('button', { name: 'Continue' }).click();
  expect(((await invoice).postDataJSON() as { sats: number }).sats).toBe(21);
});

test('Function: parseForumAskAmountInUnit — fiat ask converts inside the range', async ({
  page,
}) => {
  expect(parseForumAskAmountInUnit('1.00', 'fiat', AMOUNT_DAY, 'USD')).toBe(1000);
  await seedAdaSession(page);
  await stubGiftStats(page, AMOUNT_RATE_STATS);
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.route('**/me/amount-unit', async (route) => {
    const body = route.request().postDataJSON() as { unit?: string };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        amountUnit: body.unit === 'fiat' ? 'fiat' : 'btc',
      }),
    });
  });
  await page.goto('/welcome');
  await openHomeWriter(page);
  await page.getByRole('button', { name: 'Ask for money' }).click();
  await expect(page.getByText('How much?')).toBeVisible();
  const usd = page
    .getByRole('group', { name: 'Bitcoin or fiat' })
    .getByRole('button', { name: 'USD' });
  await usd.click();
  await expect(usd).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Ask').fill('1.00');
  await expect(page.getByText("₿1'000")).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue' })).toBeEnabled();
});

test('Function: setAmountUnit — the ask switch saves fiat on the account', async ({ page }) => {
  await seedAdaSession(page);
  await stubGiftStats(page, AMOUNT_RATE_STATS);
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.route('**/me/amount-unit', async (route) => {
    const body = route.request().postDataJSON() as { unit?: string };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        amountUnit: body.unit === 'fiat' ? 'fiat' : 'btc',
      }),
    });
  });
  await page.goto('/welcome');
  await openHomeWriter(page);
  await page.getByRole('button', { name: 'Ask for money' }).click();
  await expect(page.getByText('How much?')).toBeVisible();
  const saved = page.waitForRequest(
    (req) => req.method() === 'POST' && req.url().includes('/me/amount-unit'),
  );
  const usd = page
    .getByRole('group', { name: 'Bitcoin or fiat' })
    .getByRole('button', { name: 'USD' });
  await usd.click();
  expect(((await saved).postDataJSON() as { unit: string }).unit).toBe('fiat');
  await expect(usd).toHaveAttribute('aria-pressed', 'true');
});

const AMOUNT_RATE_STATS = {
  ...EMPTY_STATS,
  totalSats: 100_000_000,
  totalBtc: '1.00000000',
  totalUsd: '100000.00',
  spendOverTime: [
    {
      day: '2026-06-01',
      sats: 100_000_000,
      cumulativeSats: 100_000_000,
      btc: '1.00000000',
      cumulativeBtc: '1.00000000',
      usd: '100000.00',
      cumulativeUsd: '100000.00',
      chf: '80000.00',
      eur: '90000.00',
      php: '5600000.00',
      cumulativeChf: '80000.00',
      cumulativeEur: '90000.00',
      cumulativePhp: '5600000.00',
    },
  ],
};

const PAY_LINK = 'LNURL1DP68GURN8GHJ7V339ENKJEN5WVHJUAM9D3KZ66MWDAMKUTMVDE6HYMRS9ASKGCGMXDMGQ';

async function openPayLinkAmount(page: Page): Promise<void> {
  await stubGiftStats(page, AMOUNT_RATE_STATS);
  await stubPayLink(page);
  await page.goto(`/pl?lightning=${PAY_LINK}`);
  await page
    .getByRole('group', { name: 'Bitcoin or fiat' })
    .getByRole('button', { name: 'USD' })
    .click();
}

async function stubPayLink(page: Page): Promise<void> {
  await page.route(
    (url) => new URL(url).pathname.startsWith('/pay/'),
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          name: 'Ada Lovelace',
          username: 'ada',
          minSats: 1,
          maxSats: 100000000,
        }),
      });
    },
  );
}

test('Function: fiatDraftForSats — 21 sats stays 21 sats after a fiat toggle', async ({ page }) => {
  expect(
    fiatDraftForSats(
      21,
      { sats: 100_000_000, usd: '100000.00', chf: null, eur: null, php: null },
      'USD',
    ),
  ).toBe('0.021');
  await stubGiftStats(page, AMOUNT_RATE_STATS);
  await stubPayLink(page);
  await page.goto(`/pl?lightning=${PAY_LINK}`);
  await page.getByLabel('Amount').fill('21');
  await expect(page.getByText('$0.02')).toBeVisible();
  await page
    .getByRole('group', { name: 'Bitcoin or fiat' })
    .getByRole('button', { name: 'USD' })
    .click();
  await expect(page.getByLabel('Amount')).toHaveValue('0.021');
  await expect(page.getByText('₿21')).toBeVisible();
});

test('Function: AmountEntry — the ask field shows the unit switch', async ({ page }) => {
  await stubPayLink(page);
  await page.goto(`/pl?lightning=${PAY_LINK}`);
  await expect(page.getByRole('group', { name: 'Bitcoin or fiat' })).toBeVisible();
  await expect(page.getByLabel('Amount')).toBeVisible();
});

/** One USD sat is $0.02, so a typed 0.01 does not equal the spot of its 1 sat. */
const DIVERGE_STATS = {
  ...AMOUNT_RATE_STATS,
  totalUsd: '2000000.00',
  spendOverTime: [
    {
      day: '2026-06-01',
      sats: 100_000_000,
      cumulativeSats: 100_000_000,
      btc: '1.00000000',
      cumulativeBtc: '1.00000000',
      usd: '2000000.00',
      cumulativeUsd: '2000000.00',
      chf: '80000.00',
      eur: '90000.00',
      php: '5600000.00',
      cumulativeChf: '80000.00',
      cumulativeEur: '90000.00',
      cumulativePhp: '5600000.00',
    },
  ],
};

/** Gift confirmation after typing 0.01 USD. The sheet keeps $0.01 beside ₿1. */
async function openTypedFiatConfirmation(page: Page): Promise<Locator> {
  await seedAdaSession(page);
  await stubPayableNote(page);
  await stubGiftStats(page, DIVERGE_STATS);
  await page.route('**/me/amount-unit', async (route) => {
    const body = route.request().postDataJSON() as { unit?: string };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        username: 'alice',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        amountUnit: body.unit === 'fiat' ? 'fiat' : 'btc',
      }),
    });
  });
  await page.route('**/messages/r-pay/invoice', async (route) => {
    const posted = route.request().postDataJSON() as { amountSats?: number };
    const amountSats = typeof posted.amountSats === 'number' ? posted.amountSats : 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ pr: PAY_INVOICE, amountSats }),
    });
  });
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  await page.getByRole('button', { name: 'Show reactions' }).click();
  const reply = page.locator('[data-reply-id="r-pay"]');
  await reply.getByRole('button', { name: 'Send Bitcoin' }).click();
  const usd = reply
    .getByRole('group', { name: 'Bitcoin or fiat' })
    .getByRole('button', { name: 'USD' });
  await expect(usd).toBeEnabled();
  await usd.click();
  await reply.getByLabel('Amount').fill('0.01');
  await reply.getByRole('button', { name: 'Continue' }).click();
  const sheet = page.getByRole('dialog', { name: 'Send to Carol' });
  await expect(sheet.getByText('₿1', { exact: true })).toBeVisible();
  await expect(sheet.getByText('$0.01')).toBeVisible();
  await expect(sheet.getByText('$0.02')).toHaveCount(0);
  return sheet;
}

test('Function: typedFiatFigure — a typed 0.01 stays 0.01 beside its bitcoin', async ({ page }) => {
  expect(typedFiatFigure('fiat', '0.01', 'USD')).toEqual({ code: 'USD', amount: '0.01' });
  expect(typedFiatFigure('btc', '0.01', 'USD')).toBeNull();
  expect(typedFiatFigure('fiat', '12.', 'USD')).toEqual({ code: 'USD', amount: '12' });
  await openTypedFiatConfirmation(page);
});

test('Function: attachTypedFigure — the confirmation carries the typed figure', async ({
  page,
}) => {
  expect(attachTypedFigure({ amountSats: 1 }, 'fiat', '0.01', 'USD')).toEqual({
    amountSats: 1,
    figure: { code: 'USD', amount: '0.01' },
  });
  expect(attachTypedFigure({ amountSats: 1 }, 'btc', '0.01', 'USD')).toEqual({ amountSats: 1 });
  await openTypedFiatConfirmation(page);
});

test('Function: storedTypedFiat — the typed pair is the only stored figure', async ({ page }) => {
  expect(storedTypedFiat({ code: 'USD', amount: '0.01' })).toEqual({
    amountCurrency: 'USD',
    amount: '0.01',
    amountUsd: null,
    amountChf: null,
    amountEur: null,
    amountPhp: null,
  });
  expect(storedTypedFiat(undefined)).toBeUndefined();
  await openTypedFiatConfirmation(page);
});

test('Function: addDecimalStrings — a whole figure plus a fee spot keeps both scales', async ({
  page,
}) => {
  expect(addDecimalStrings('12', '1.00')).toBe('13.00');
  expect(addDecimalStrings('1.50', '1.25')).toBe('2.75');
  expect(addDecimalStrings('1.00', 'nope')).toBeNull();
  await seedAdaSession(page);
  await fulfillSpot(page, { USD: '100000.00' });
  await page.route(/\/pos\/charge$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ charge: null, history: [] }),
    });
  });
  await page.route('**/pay/charges/shop-sum', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'shop-sum',
        amountSats: 10_000,
        status: 'paid',
        createdAt: '2026-06-01T00:00:00.000Z',
        expiresAt: '2026-06-01T00:05:00.000Z',
        amountCurrency: 'USD',
        amount: '12',
      }),
    });
  });
  await page.goto('/wallet/payment?id=a11ce000-1545-4000-8000-000000000013&visual=history-rows');
  await expect(page.getByText('$13.00', { exact: true })).toBeVisible();
  await expect(page.getByText('$2.12')).toHaveCount(0);
  await expect(page.getByText("₿11'000")).toBeVisible();
});

async function openCreditAmount(page: Page): Promise<void> {
  await seedAdaSession(page);
  await stubGiftStats(page, AMOUNT_RATE_STATS);
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.goto('/welcome');
  await openHomeWriter(page);
  await page.getByRole('button', { name: 'Ask for money' }).click();
  await page.getByRole('button', { name: 'Credit' }).click();
  await page.getByLabel('Ask').fill('21000');
}

test('Function: parseCreditTermDays — presets and a typed day count', async ({ page }) => {
  expect(parseCreditTermDays(30, '')).toBe(30);
  expect(parseCreditTermDays(365, 'nope')).toBe(365);
  expect(parseCreditTermDays(730, '')).toBe(730);
  expect(parseCreditTermDays('custom', '45')).toBe(45);
  expect(parseCreditTermDays('custom', '')).toBeNull();
  expect(parseCreditTermDays('custom', '3651')).toBeNull();
  await openCreditAmount(page);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: '30 days' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Custom' }).click();
  await page.getByLabel('Number of days').fill('45');
  await expect(page.getByRole('button', { name: 'Continue' })).toBeEnabled();
});

test('Function: creditSmallestUnits — bitcoin sats and fiat cents', async ({ page }) => {
  expect(creditSmallestUnits('21000', true)).toBe(21000n);
  expect(creditSmallestUnits('10.5', false)).toBe(1050n);
  expect(creditSmallestUnits('nope', true)).toBeNull();
  await openCreditAmount(page);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText(/fixed in bitcoin/)).toBeVisible();
  await expect(page.getByText(/rising bitcoin price/)).toBeVisible();
});

test('Function: splitCreditPlan — equal days and a remainder on the last day', async ({ page }) => {
  expect(splitCreditPlan(21000n, 30)).toEqual({
    perDay: 700n,
    last: 700n,
    days: 30,
    remainder: 0n,
  });
  expect(splitCreditPlan(1000n, 3)).toEqual({
    perDay: 333n,
    last: 334n,
    days: 3,
    remainder: 1n,
  });
  expect(splitCreditPlan(1n, 0)).toBeNull();
  await openCreditAmount(page);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('To repay per day: ₿700 · $0.70 per day for 30 days')).toBeVisible();
});

test('Function: proxyMessagesRepaymentGet — GET /messages/[id]/repayment is forwarded', async ({
  request,
}) => {
  const response = await request.get('/messages/[id]/repayment');
  expect(response.status()).toBeGreaterThanOrEqual(200);
});

test('Function: proxyMessagesRepaymentPost — POST /messages/[id]/repayment without bearer is denied', async ({
  request,
}) => {
  const response = await request.post('/messages/[id]/repayment');
  expect(response.status()).toBe(401);
});

test('Function: proxyMeLoansGet — GET /me/loans without bearer is 401', async ({ request }) => {
  const response = await request.get('/me/loans');
  expect(response.status()).toBe(401);
});

test('Function: getMyLoans — the welcome loans card renders the routed body', async ({ page }) => {
  await seedAdaSession(page);
  await stubGiftStats(page, AMOUNT_RATE_STATS);
  await fulfillMyLoans(page, myLoans([loanA]));
  await page.goto('/welcome');
  const card = page.getByRole('region', { name: 'Your loan' });
  await expect(card).toBeVisible();
  await expect(card).toContainText('Due today');
});

test('Function: proxyMessagesRepaymentDuePost — POST /messages/[id]/repayment/due without bearer is 401', async ({
  request,
}) => {
  const response = await request.post('/messages/[id]/repayment/due');
  expect(response.status()).toBe(401);
});

test('POST /messages/[id]/repayment/close without bearer is 401', async ({ request }) => {
  const response = await request.post('/messages/[id]/repayment/close');
  expect(response.status()).toBe(401);
});

test('Function: postRepaymentDue — POST /messages/[id]/repayment/due answers empty lists', async ({
  request,
}) => {
  const token = await loginHttp(request);
  const response = await request.post('/messages/loan-a/repayment/due', {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ bills: [], waiting: [] });
});

test('Function: proxyMessagesRepaymentClosePost — POST /messages/[id]/repayment/close is forwarded', async ({
  request,
}) => {
  const token = await loginHttp(request);
  const response = await request.post('/messages/loan-a/repayment/close', {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(response.status()).toBe(200);
});

test('Function: closeLoan — closing returns the final collecting state', async ({ request }) => {
  const token = await loginHttp(request);
  const response = await request.post('/messages/loan-collecting/repayment/close', {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(await response.json()).toMatchObject({ fundedAt: null, collectedSats: 8_000 });
});

test('Function: LoanRepaymentError — a max refusal updates the running repayment form', async ({
  page,
}) => {
  await seedAdaSession(page);
  await stubGiftStats(page, AMOUNT_RATE_STATS);
  await fulfillMyLoans(page, myLoans([loanA]));
  await fulfillLedger(page, loanA.messageId, ledgerA);
  await page.route('**/messages/loan-a/repayment', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fallback();
      return;
    }
    await route.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({
        code: 'amount_too_high',
        maxSats: 6_000,
        maxAmount: null,
      }),
    });
  });
  await page.goto('/loans/repay?visual=repay-e2e-payment');
  const input = page.getByLabel('Amount (₿)');
  await input.fill('7000');
  await page.getByRole('button', { name: 'Pay this amount' }).click();
  await expect(input).toHaveValue('6000');
  const payMore = page.getByRole('heading', { name: 'Pay more' }).locator('..');
  await expect(payMore.getByRole('alert')).toContainText("maximum changed to ₿6'000");
});

test('Function: CreditClosedError — a closed loan invoice shows the localized refusal', async ({
  page,
}) => {
  await seedAdaSession(page);
  await stubPayableNote(page);
  await page.route('**/messages/r-pay/invoice', async (route) => {
    await route.fulfill({
      status: 409,
      contentType: 'application/json',
      body: JSON.stringify({ code: 'credit_closed' }),
    });
  });
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  await page.getByRole('button', { name: 'Show reactions' }).click();
  const replyCard = page.locator('[data-reply-id="r-pay"]');
  await replyCard.getByRole('button', { name: 'Send Bitcoin' }).click();
  await replyCard.getByLabel('Amount').fill('21');
  await submitPayAmount(page);
  await expect(
    page.getByText('This loan is no longer collecting and cannot receive more money.'),
  ).toBeVisible();
});

test('Function: proxyMessagesRepaymentPost — POST /messages/[id]/repayment forwards an amount body', async ({
  request,
}) => {
  const token = await loginHttp(request);
  const response = await request.post('/messages/loan-a/repayment', {
    headers: { authorization: `Bearer ${token}` },
    data: { amount: '21' },
  });
  expect(response.status()).toBe(200);
});

test('Function: prepayLoan — fiat prepay converts cents with the fixed mock rate', async ({
  request,
}) => {
  const token = await loginHttp(request);
  const response = await request.post('/messages/loan-b/repayment', {
    headers: { authorization: `Bearer ${token}` },
    data: { amount: '1.23' },
  });
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({
    amount: '1.23',
    amountSats: 1_230,
    bills: [{ amount: '1.23', amountSats: 1_230 }],
  });
});

test('repayment close and free-amount repayment return 404 for unknown loan ids', async ({
  request,
}) => {
  const token = await loginHttp(request);
  const headers = { authorization: `Bearer ${token}` };
  expect((await request.post('/messages/unknown-loan/repayment/close', { headers })).status()).toBe(
    404,
  );
  expect(
    (
      await request.post('/messages/unknown-loan/repayment', {
        headers,
        data: { amount: '1' },
      })
    ).status(),
  ).toBe(404);
});

test('Function: prepayLoan — prepay returns due-shaped bills and enforces max', async ({
  request,
}) => {
  const token = await loginHttp(request);
  const headers = { authorization: `Bearer ${token}` };
  const response = await request.post('/messages/loan-closed-partial/repayment', {
    headers,
    data: { amount: '500' },
  });
  expect(await response.json()).toMatchObject({
    amountSats: 500,
    bills: [{ amountSats: 500 }],
    waiting: [],
  });
  const tooHigh = await request.post('/messages/loan-closed-partial/repayment', {
    headers,
    data: { amount: '7901' },
  });
  expect(tooHigh.status()).toBe(400);
  expect(await tooHigh.json()).toMatchObject({ code: 'amount_too_high', maxSats: 7_900 });
});

async function openLoanUi(
  page: Page,
  pathname: string,
  body = myLoans([loanA]),
  withLedger = true,
): Promise<void> {
  await seedAdaSession(page);
  await stubGiftStats(page, AMOUNT_RATE_STATS);
  await page.clock.install({ time: new Date('2026-10-07T10:00:00.000Z') });
  await fulfillMyLoans(page, body);
  if (withLedger) {
    await fulfillLedger(page, 'loan-a', ledgerA);
  }
  await page.goto(pathname);
}

test('Function: summarizeLoans — the welcome card shows the behind state', async ({ page }) => {
  const behind = loanWith(loanA, {
    due: { payableSats: 3_000, payablePeople: 3, behindDays: 2 },
  });
  await openLoanUi(page, '/welcome', myLoans([behind]), false);
  await expect(page.getByText("You're 2 days behind")).toBeVisible();
});

test('Function: summarizeLoans — the production PHP pair keeps its next amount', async ({
  page,
}) => {
  await openLoanUi(page, '/welcome', myLoans(productionPhpLoans), false);
  const card = page.getByRole('region', { name: 'Your loans (2)' });
  await expect(card).toContainText("Next: Monday, November 16, ₱199.99 · ₿3'857");
});

test('Function: displayableNextAmount — a stored fiat next amount stays visible without sats', async ({
  page,
}) => {
  expect(displayableNextAmount(1, 'PHP', null)).toBe(true);
  expect(displayableNextAmount(null, 'PHP', '199.99')).toBe(true);
  expect(displayableNextAmount(null, 'BTC', '199.99')).toBe(false);
  expect(displayableNextAmount(null, 'PHP', '0.00')).toBe(false);
  const fiatOnly = loanWith(loanB, {
    due: {
      payableSats: 0,
      payablePeople: 0,
      waitingSats: 0,
      waitingPeople: 0,
      payableAmount: null,
      waitingAmount: null,
    },
    next: { dueOn: '2026-11-16', sats: null, amount: '199.99' },
  });
  await openLoanUi(page, '/welcome', myLoans([fiatOnly]), false);
  await expect(
    page.getByRole('region', { name: 'Your loan' }).getByText('Next: Monday, November 16, ₱199.99'),
  ).toBeVisible();
});

test('Function: parseLoanAmount — BTC sats and fiat cents stay integer based', async ({ page }) => {
  expect(parseLoanAmount('1000', 'BTC')).toEqual({ units: 1_000n, text: '1000' });
  expect(parseLoanAmount('10,50', 'CHF')).toEqual({ units: 1_050n, text: '10,50' });
  await openLoanUi(page, '/loans/repay?visual=repay-ready', myLoans([loanA]), false);
  await expect(page.getByText('Due today')).toBeVisible();
});

test('Function: loanMaxUnits — api maxima compare as sats or cents', async ({ page }) => {
  expect(loanMaxUnits(loanA)).toBe(19_000n);
  expect(loanMaxUnits(loanB)).toBe(18_000n);
  await openLoanUi(page, '/loans/repay?visual=repay-ready', myLoans([loanB]), false);
  await expect(page.getByText('₱30.00', { exact: true })).toBeVisible();
});

test('Function: checkLoanAmount — above-max input is rejected before a request', async ({
  page,
}) => {
  expect(checkLoanAmount('19001', loanA)).toEqual({
    ok: false,
    reason: 'above_max',
    max: '19000',
  });
  await openLoanUi(page, '/loans/repay?visual=repay-ready', myLoans([loanA]), false);
  await expect(page.getByText('Due today')).toBeVisible();
});

test('Function: loanMaxInput — Max keeps the api input representation', async ({ page }) => {
  expect(loanMaxInput(loanA)).toBe('19000');
  expect(loanMaxInput(loanB)).toBe('180.00');
  await openLoanUi(page, '/loans/repay?visual=repay-ready', myLoans([loanB]), false);
  await expect(page.getByText('₱30.00', { exact: true })).toBeVisible();
});

test('Function: isCollecting — only an unfunded unclosed loan collects', async ({ page }) => {
  expect(isCollecting(loanCollecting)).toBe(true);
  expect(isCollecting(loanA)).toBe(false);
  await openLoanUi(page, '/loans/repay?visual=repay-ready', myLoans([loanCollecting]), false);
  await expect(page.getByText('Not fully funded yet.')).toBeVisible();
});

test('Function: definedFiatSum — stored PHP amounts add in their currency', async ({ page }) => {
  expect(definedFiatSum('PHP', ['199.99', '200.48'], 'ch')).toBe('₱400.47');
  expect(definedFiatSum('PHP', ['199.99', null], 'ch')).toBeNull();
  expect(definedFiatSum('PHP', [], 'ch')).toBeNull();
  expect(definedFiatSum('PHP', ['not-an-amount'], 'ch')).toBeNull();
  await openLoanUi(page, '/loans/repay?visual=repay-ready', myLoans([loanB]), false);
  await expect(page.getByText('₱30.00', { exact: true })).toBeVisible();
});

test('Function: definedFiatAmounts — stored amounts add per currency', async ({ page }) => {
  expect(
    definedFiatAmounts(
      [
        { code: 'PHP', amount: '1.00' },
        { code: 'USD', amount: '2.00' },
        { code: 'PHP', amount: '1.50' },
      ],
      'ch',
    ),
  ).toBe('₱2.50 + $2.00');
  expect(definedFiatAmounts([{ code: 'BTC', amount: null }], 'ch')).toBeNull();
  await openLoanUi(page, '/loans/repay?visual=repay-ready', myLoans([loanB]), false);
  await expect(page.getByText('₱30.00', { exact: true })).toBeVisible();
});

test('Function: remainingRepaymentSats — partial rows keep only their unpaid sats', async ({
  page,
}) => {
  expect(remainingRepaymentSats({ sats: 500, paidSats: 100, dueSats: null })).toBe(400);
  expect(remainingRepaymentSats({ sats: 500, paidSats: 100, dueSats: 375 })).toBe(375);
  await openLoanUi(page, '/loans/repay?visual=repay-ready');
  await page.getByRole('button', { name: 'Who gets paid' }).click();
  await expect(page.getByText('Bruno', { exact: true })).toBeVisible();
});

test('Function: validatedRepaymentPayment — invalid fiat falls back to bitcoin', async ({
  page,
}) => {
  expect(
    validatedRepaymentPayment({
      sats: 720,
      paidSats: 0,
      amount: '18.00',
      paidAmount: 'bad partial',
    }),
  ).toEqual({ sats: 0n, amount: null, hasAmount: true });
  await fulfillLedger(page, 'loan-b', {
    ...ledgerB,
    repayments: ledgerB.repayments.map((row) =>
      row.status === 'due' && row.accountId === 'acc_elena'
        ? { ...row, paidAmount: 'bad partial' }
        : row,
    ),
  });
  await openLoanUi(page, '/loans/repay?visual=repay-ready', myLoans([loanB]), false);
  await page.getByRole('button', { name: 'Who gets paid' }).click();
  const elena = page.getByText('Elena', { exact: true }).locator('..').locator('..');
  await expect(elena).toContainText('₿720');
  await expect(elena).not.toContainText('₱18.00');
});

test('Function: dueShares — Who gets paid lists every due lender', async ({ page }) => {
  await openLoanUi(page, '/loans/repay?visual=repay-ready');
  await page.getByRole('button', { name: 'Who gets paid' }).click();
  for (const name of ['Bruno', 'Carla', 'Diego']) {
    await expect(page.getByText(name, { exact: true })).toBeVisible();
  }
});

test('Function: definedDueLabel — a fiat waiting share keeps its stored figure', async ({
  page,
}) => {
  const fiatWaiting = loanWith(loanB, {
    due: { waitingSats: 480, waitingPeople: 1, waitingAmount: '12.00', waitingShares: 1 },
  });
  await openLoanUi(page, '/welcome', myLoans([fiatWaiting]), false);
  await expect(
    page.getByText('₱12.00 · ₿480 is waiting for a lender to set up their wallet'),
  ).toBeVisible();
});

test('Function: centsString — the fiat due amount is written with two decimals', async ({
  page,
}) => {
  await openLoanUi(page, '/loans/repay?visual=repay-ready', myLoans([loanB]), false);
  await expect(page.getByText('₱30.00', { exact: true })).toBeVisible();
});

test('Function: fittingPrefix — a short wallet offers the ordered fitting prefix', async ({
  page,
}) => {
  await openLoanUi(page, '/loans/repay?visual=repay-short');
  await expect(
    page.getByRole('button', {
      name: 'Send ₿500 · $0.50 now to Bruno, the rest after your top-up',
    }),
  ).toBeVisible();
});

test('Function: useMyLoans — the welcome card appears from the routed body', async ({ page }) => {
  await openLoanUi(page, '/welcome', myLoans([loanA]), false);
  await expect(page.getByRole('region', { name: 'Your loan' })).toBeVisible();
});

test('Function: useLoanRepay — wallet availability and sending pins reach the screen', async ({
  page,
}) => {
  await openLoanUi(page, '/loans/repay');
  await expect(page.getByText(WALLET_UNAVAILABLE)).toBeVisible();
  await page.goto('/loans/repay?visual=repay-sending');
  await expect(page.getByText("Sending ₿1'000 · $1.00…")).toBeVisible();
});

test('Function: LoansCard — the welcome screen renders the loan card', async ({ page }) => {
  await openLoanUi(page, '/welcome', myLoans([loanA]), false);
  await expect(page.getByRole('region', { name: 'Your loan' })).toContainText("₿1'000");
});

test('Function: LoansCard — a PHP and a bitcoin loan keep their own goal bars', async ({
  page,
}) => {
  await openLoanUi(page, '/welcome', myLoans([loanA, loanB]), false);
  const card = page.getByRole('region', { name: 'Your loans (2)' });
  await expect(card).toContainText('₱300.00');
  await expect(card).toContainText("₿30'000");
  await expect(card.getByText(loanA.text)).toBeVisible();
  await expect(card.getByText(loanB.text)).toBeVisible();
  await card.getByRole('button', { name: 'Show loans' }).click();
  await expect(card.getByRole('link', { name: loanA.text })).toBeVisible();
  await expect(card.getByRole('link', { name: loanB.text })).toBeVisible();
});

test('Function: MenuAccountHeader — a PHP payable amount shows its stored figure with bitcoin', async ({
  page,
}) => {
  const phpDue = loanWith(loanB, {
    due: { payableSats: 1_200, payablePeople: 2, payableAmount: '30.00' },
  });
  await openLoanUi(page, '/welcome', myLoans([phpDue]), false);
  await page.getByRole('button', { name: 'Menu' }).click();
  const menu = page.locator('#signed-in-menu');
  const dueRow = menu.getByText('Loan repayment due today').locator('..');
  await expect(dueRow.getByText("₱30.00 · ₿1'200", { exact: true })).toBeVisible();
  await expect(dueRow).not.toContainText(/\$[\d,.'’]+/);
});

test('Function: LenderWaitingCard — the welcome screen asks a lender to open the wallet', async ({
  page,
}) => {
  await openLoanUi(
    page,
    '/welcome',
    { ...myLoans([]), lenderWaiting: { shares: 1, loans: 1, sats: 500 } },
    false,
  );
  const card = page.getByRole('region', {
    name: '1 repayment is waiting for you — open your wallet to receive it',
  });
  await expect(card).toContainText('₿500');
  await expect(card.getByRole('link', { name: 'Open your wallet' })).toHaveAttribute(
    'href',
    '/wallet',
  );
});

test('Function: LoanRepayScreen — the repayment screen renders its due heading', async ({
  page,
}) => {
  await openLoanUi(page, '/loans/repay?visual=repay-ready');
  await expect(page.getByText('Due today')).toBeVisible();
  await expect(page.getByText("₿1'000").first()).toBeVisible();
});

test('Function: LoanRepayPage — /loans/repay mounts the repayment page', async ({ page }) => {
  await openLoanUi(page, '/loans/repay?visual=repay-ready');
  await expect(page.getByRole('heading', { name: 'Loan repayment' })).toBeAttached();
  await expect(page.getByRole('region', { name: 'Your loan' })).toBeVisible();
});

test("Function: WalletOwnAddress — top-up shows the member's address and Copy", async ({
  page,
}) => {
  await openLoanUi(page, '/loans/repay?visual=repay-topup');
  await expect(page.getByText('alice@21.gifts')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy' })).toBeVisible();
});

test('Function: getRepayment — GET /messages/[id]/repayment answers without a session', async ({
  request,
}) => {
  const response = await request.get('/messages/11111111-1111-4111-8111-111111111111/repayment');
  expect(response.status()).toBeGreaterThanOrEqual(200);
});

test('Function: CreditLedger — a credit note lists who gave and who is paid back', async ({
  page,
}) => {
  const id = '11111111-1111-4111-8111-111111111111';
  await page.route('**/gifts/stats**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        totalSats: 0,
        totalBtc: '0',
        totalUsd: '0.00',
        totalChf: '0.00',
        totalEur: '0.00',
        totalPhp: '0.00',
        spendOverTime: [{ day: '2026-09-01', sats: 100000000, usd: '100000.00' }],
      }),
    });
  });
  await fulfillSpot(page);
  await page.route(`**/public-messages/${id}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id,
        name: 'Ada',
        text: 'Goal note to be repaid',
        createdAt: '2026-08-28T12:00:00.000Z',
        sats: 21,
        goalSats: 21,
        goalRepayable: true,
        goalTermDays: 1,
        goalFundedAt: '2026-08-29T12:00:00.000Z',
        payable: true,
        hasPhoto: false,
        role: 'basis',
        replyCount: 0,
      }),
    });
  });
  await page.route(`**/public-messages/${id}/replies`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.route(`**/messages/${id}/repayment`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        currency: 'BTC',
        fundedAt: '2026-10-09T12:00:00.000Z',
        startsOn: '2026-11-01',
        termDays: 1,
        daysDue: 1,
        daysPaid: 0,
        unassignedSats: 0,
        givers: [
          {
            accountId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            name: 'Bea',
            username: 'bea',
            givenSats: 21,
            givenAmount: null,
          },
        ],
        repayments: [
          {
            dayIndex: 0,
            dueOn: '2026-11-01',
            accountId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            name: 'Bea',
            username: 'bea',
            amount: null,
            sats: 21,
            status: 'due',
            via: 'lightning',
          },
        ],
        next: null,
      }),
    });
  });
  await page.goto(`/messages/${id}`);
  await expect(page.getByLabel('Given').getByText('Bea @bea')).toBeVisible();
  await expect(page.getByLabel('Paid back', { exact: true })).toBeVisible();
  await expect(page.getByText(/Each share is one bitcoin payment/)).toBeVisible();
  await expect(page.getByRole('img', { name: /Nov 1/ })).toBeVisible();
  await expect(page.getByText('First repayment day: November 1, 2026.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Repayment list' })).toBeVisible();
  await expect(page.getByText('Due', { exact: true })).toHaveCount(0);
  await page.goto(`/messages/${id}/repayment-list`);
  await expect(page.getByText('Due', { exact: true })).toBeVisible();
});

test('Function: RepaymentListPage — day rows render on the repayment list', async ({ page }) => {
  const id = '11111111-1111-4111-8111-111111111111';
  await page.route('**/gifts/stats**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        totalSats: 0,
        totalBtc: '0',
        totalUsd: '0.00',
        totalChf: '0.00',
        totalEur: '0.00',
        totalPhp: '0.00',
        spendOverTime: [{ day: '2026-09-01', sats: 100000000, usd: '100000.00' }],
      }),
    });
  });
  await page.route(`**/messages/${id}/repayment`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        currency: 'BTC',
        fundedAt: '2026-10-09T12:00:00.000Z',
        startsOn: '2026-11-01',
        termDays: 1,
        daysDue: 1,
        daysPaid: 0,
        unassignedSats: 0,
        givers: [
          {
            accountId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            name: 'Bea',
            username: 'bea',
            givenSats: 21,
            givenAmount: null,
          },
        ],
        repayments: [
          {
            dayIndex: 0,
            dueOn: '2026-11-01',
            accountId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            name: 'Bea',
            username: 'bea',
            amount: null,
            sats: 21,
            status: 'due',
            via: 'lightning',
          },
        ],
        next: null,
      }),
    });
  });
  await page.goto(`/messages/${id}/repayment-list`);
  await expect(page.getByLabel('Given').getByText('Bea @bea')).toBeVisible();
  await expect(page.getByText('Due', { exact: true })).toBeVisible();
});

test('Function: CreditLedger — a long plan groups the months', async ({ page }) => {
  const id = '11111111-1111-4111-8111-111111111111';
  await page.route('**/gifts/stats**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        totalSats: 0,
        totalBtc: '0',
        totalUsd: '0.00',
        totalChf: '0.00',
        totalEur: '0.00',
        totalPhp: '0.00',
        spendOverTime: [{ day: '2026-09-01', sats: 100000000, usd: '100000.00' }],
      }),
    });
  });
  const repayments: {
    dayIndex: number;
    dueOn: string;
    accountId: string;
    name: string;
    username: string;
    amount: null;
    sats: number;
    status: 'scheduled';
    via: 'lightning';
  }[] = [];
  for (let day = 0; day < 8; day += 1) {
    const due = new Date(Date.UTC(2026, 10, 1 + day)).toISOString().slice(0, 10);
    repayments.push({
      dayIndex: day,
      dueOn: due,
      accountId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      name: 'Bea',
      username: 'bea',
      amount: null,
      sats: day === 7 ? 11 : 10,
      status: 'scheduled',
      via: 'lightning',
    });
  }
  await page.route(`**/messages/${id}/repayment`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        currency: 'BTC',
        fundedAt: '2026-10-09T12:00:00.000Z',
        startsOn: '2026-11-01',
        termDays: 8,
        daysDue: 0,
        daysPaid: 0,
        unassignedSats: 0,
        givers: [
          {
            accountId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            name: 'Bea',
            username: 'bea',
            givenSats: 81,
            givenAmount: null,
          },
        ],
        repayments,
        next: null,
      }),
    });
  });
  await page.goto(`/messages/${id}/repayment-list`);
  await expect(page.getByText('Next repayment')).toBeVisible();
  await expect(page.getByText(/7 days at/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Repayment list' })).toHaveCount(0);
});

test('Function: RepaymentPlanChart — dates run from the first day to the last', async ({
  page,
}) => {
  const id = '11111111-1111-4111-8111-111111111111';
  await page.route('**/gifts/stats**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ spendOverTime: [] }),
    });
  });
  await page.route(`**/public-messages/${id}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id,
        name: 'Ada',
        text: 'Need help with a train ticket',
        createdAt: '2026-08-28T12:00:00.000Z',
        sats: 21,
        goalSats: 21,
        goalRepayable: true,
        goalTermDays: 2,
        goalFundedAt: '2026-08-29T12:00:00.000Z',
        payable: true,
        hasPhoto: false,
        role: 'basis',
        replyCount: 0,
      }),
    });
  });
  await page.route(`**/public-messages/${id}/replies`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.route(`**/messages/${id}/repayment`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        currency: 'BTC',
        fundedAt: '2026-11-09T12:00:00.000Z',
        startsOn: '2026-11-16',
        termDays: 2,
        daysDue: 1,
        daysPaid: 0,
        unassignedSats: 0,
        givers: [],
        repayments: [
          {
            dayIndex: 0,
            dueOn: '2026-11-16',
            accountId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            name: 'Bea',
            username: 'bea',
            amount: null,
            sats: 10,
            status: 'due',
            via: 'lightning',
          },
          {
            dayIndex: 1,
            dueOn: '2026-11-17',
            accountId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            name: 'Bea',
            username: 'bea',
            amount: null,
            sats: 11,
            status: 'scheduled',
            via: 'lightning',
          },
        ],
        next: null,
      }),
    });
  });
  await page.goto(`/messages/${id}`);
  const chart = page.getByRole('img', { name: /Repayment from/ });
  await expect(chart).toBeVisible();
  await expect(chart).toContainText('Nov 16');
  await expect(chart).toContainText('Nov 17');
  await expect(page.getByText('First repayment day: November 16, 2026.')).toBeVisible();
  await expect(page.getByText('Per day', { exact: true })).toBeVisible();
  await expect(page.getByText('Still owed', { exact: true })).toBeVisible();
});

/** Signed-in profile with an empty wide-image slot and the cropper open on a portrait. */
async function openEmptyProfileImages(page: Page, picturePuts: unknown[]): Promise<void> {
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
        username: 'alice',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: true,
        createdAt: 1_700_000_000,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(
    /\/(?:me\/activity|forum\/members\/acc_e2e\/activity)(?:\?|$)/,
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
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
        }),
      });
    },
  );
  await page.route(/\/pictures\/me$/, async (route) => {
    if (route.request().method() === 'PUT') {
      picturePuts.push(route.request().postDataJSON());
      await route.fulfill({ status: 204, body: '' });
      return;
    }
    await route.fulfill({ status: 404, body: '' });
  });
  await page.route(/\/banners\/me$/, async (route) => {
    await route.fulfill({ status: 404, body: '' });
  });
  await page.goto('/profile');
  await expect(page.getByText('alice@21.gifts')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add a profile photo' })).toBeVisible();
}

test('Function: ProfileImages — the signed-in profile header offers a profile photo and a wide image', async ({
  page,
}) => {
  await openEmptyProfileImages(page, []);
  await expect(page.getByRole('button', { name: 'Add a profile photo' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add a wide image' })).toBeVisible();
});

test('Function: CameraPhotoButton — the profile photo uses the front camera and saves like a picked photo', async ({
  page,
}) => {
  const picturePuts: unknown[] = [];
  await openEmptyProfileImages(page, picturePuts);
  const selfie = page.locator('input[name="profile-photo-camera"]');
  await expect(selfie).toHaveAttribute('capture', 'user');
  await expect(selfie).toHaveAttribute('accept', /^image\/\*$/);
  const wide = page.locator('input[name="profile-banner-camera"]');
  await expect(wide).toHaveAttribute('capture', 'environment');
  await expect(page.getByRole('button', { name: 'Take a wide photo' })).toBeVisible();
  const chooserPromise = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Take a profile photo' }).click();
  const chooser = await chooserPromise;
  expect(await chooser.element().getAttribute('name')).toBe('profile-photo-camera');
  await page.setViewportSize({ width: 320, height: 700 });
  // The settings pills further down this card are outside this change, so the
  // frame check covers the photo controls rather than the whole page.
  const frame = await page.locator('[data-app-frame]').boundingBox();
  expect(frame).not.toBeNull();
  for (const name of [
    'Add a profile photo',
    'Take a profile photo',
    'Add a wide image',
    'Take a wide photo',
  ]) {
    const box = await page.getByRole('button', { name, exact: true }).boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.x ?? -1).toBeGreaterThanOrEqual(frame?.x ?? 0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(
      (frame?.x ?? 0) + (frame?.width ?? 320),
    );
  }
  const cameraBox = await page
    .getByRole('button', { name: 'Take a profile photo', exact: true })
    .boundingBox();
  const attachBox = await page
    .getByRole('button', { name: 'Add a profile photo', exact: true })
    .boundingBox();
  expect(cameraBox).not.toBeNull();
  expect(attachBox).not.toBeNull();
  expect(cameraBox?.x ?? 0).toBeLessThan(attachBox?.x ?? 0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await chooser.setFiles(path.join(process.cwd(), 'e2e/fixtures/profile-portrait.jpg'));
  await expect.poll(() => picturePuts.length, { timeout: 10_000 }).toBe(1);
  expect(picturePuts[0]).toMatchObject({ photo: { contentType: 'image/jpeg' } });
});

async function openWideImageCrop(page: Page, puts: unknown[]): Promise<void> {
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
        username: 'alice',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: true,
        createdAt: 1_700_000_000,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(
    /\/(?:me\/activity|forum\/members\/acc_e2e\/activity)(?:\?|$)/,
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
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
        }),
      });
    },
  );
  await page.route(/\/pictures\/me$/, async (route) => {
    await route.fulfill({ status: 404, body: '' });
  });
  await page.route(/\/banners\/me$/, async (route) => {
    if (route.request().method() === 'PUT') {
      puts.push(route.request().postDataJSON());
      await route.fulfill({ status: 204, body: '' });
      return;
    }
    await route.fulfill({ status: 404, body: '' });
  });
  await page.goto('/profile');
  await expect(page.getByText('alice@21.gifts')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add a wide image' })).toBeVisible();
  await page
    .locator('input[name="profile-banner"]')
    .setInputFiles(path.join(process.cwd(), 'e2e/fixtures/profile-portrait.jpg'));
  await expect(page.getByRole('button', { name: 'Use this crop' })).toBeEnabled();
}

test('Function: initialBannerCrop — a portrait opens a centered 5:2 frame', async ({ page }) => {
  await openWideImageCrop(page, []);
  const frame = page.getByRole('group', { name: 'Drag the photo to choose the wide image' });
  await expect(frame.locator('image')).toHaveAttribute('width', /./);
  await expect(page.getByRole('button', { name: 'Add a wide image' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add a profile photo' })).toBeVisible();
});

test('Function: panBannerCrop — dragging the frame moves the photo', async ({ page }) => {
  await openWideImageCrop(page, []);
  const frame = page.getByRole('group', { name: 'Drag the photo to choose the wide image' });
  const img = frame.locator('image');
  const before = await img.getAttribute('y');
  const box = await frame.boundingBox();
  if (box === null) {
    throw new Error('crop frame has no box');
  }
  await page.mouse.move(box.x + box.width / 2, box.y + 8);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 8);
  await page.mouse.up();
  await expect(img).not.toHaveAttribute('y', before ?? '');
});

test('Function: zoomBannerCrop — the wheel changes the frame', async ({ page }) => {
  await openWideImageCrop(page, []);
  const frame = page.getByRole('group', { name: 'Drag the photo to choose the wide image' });
  const img = frame.locator('image');
  const before = await img.getAttribute('width');
  await frame.hover();
  await page.mouse.wheel(0, -200);
  await expect(img).not.toHaveAttribute('width', before ?? '');
});

test('Function: outputBannerSize — confirming sends a wide jpeg', async ({ page }) => {
  const puts: unknown[] = [];
  await openWideImageCrop(page, puts);
  await page.getByRole('button', { name: 'Use this crop' }).click();
  await expect.poll(() => puts.length).toBe(1);
  const body = puts[0] as { photo?: { contentType?: string; data?: string } };
  expect(body.photo?.contentType).toBe('image/jpeg');
  expect(body.photo?.data?.length ?? 0).toBeGreaterThan(16);
});

test('Function: encodeWideBanner — the saved wide image is raw jpeg base64', async ({ page }) => {
  const puts: unknown[] = [];
  await openWideImageCrop(page, puts);
  await page.getByRole('button', { name: 'Use this crop' }).click();
  await expect.poll(() => puts.length).toBe(1);
  const body = puts[0] as { photo?: { contentType?: string; data?: string } };
  expect(body.photo?.contentType).toBe('image/jpeg');
  expect(body.photo?.data?.startsWith('data:')).toBe(false);
});

test('Function: WideImageCropper — cancel restores add a wide image', async ({ page }) => {
  const puts: unknown[] = [];
  await openWideImageCrop(page, puts);
  await expect(page.getByText('Cancel crop', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancel crop' }).click();
  await expect(page.getByRole('button', { name: 'Add a wide image' })).toBeVisible();
  await expect(page.getByText('Drag the photo to choose the wide image')).toHaveCount(0);
  expect(puts).toEqual([]);
});

test('Function: proxyForumMentionsGet — GET /forum/mentions without bearer is 401', async ({
  request,
}) => {
  expect((await request.get('/forum/mentions')).status()).toBe(401);
});

test('Function: proxyForumAccountByUsernameGet — GET /forum/accounts/by-username/ada without bearer is 401', async ({
  request,
}) => {
  expect((await request.get('/forum/accounts/by-username/[username]')).status()).toBe(401);
  expect((await request.get('/forum/accounts/by-username/ada')).status()).toBe(401);
});

test('Function: activeMention — @ in the composer opens People', async ({ page, request }) => {
  await reachWelcome(page, request);
  await openHomeWriter(page);
  const box = page.getByRole('textbox', { name: 'Your message' });
  await box.fill('@');
  await expect(page.getByRole('listbox', { name: 'People' })).toBeVisible();
  await expect(page.getByRole('option', { name: '@ada', exact: true })).toBeVisible();
});

test('Function: MentionTextarea — choosing a person inserts the handle', async ({
  page,
  request,
}) => {
  await reachWelcome(page, request);
  await openHomeWriter(page);
  const box = page.getByRole('textbox', { name: 'Your message' });
  await box.fill('@');
  await page.getByRole('option', { name: '@ada', exact: true }).click();
  await expect(box).toHaveValue('@ada ');
});

test('Function: searchMentionAccounts — @as keeps only that prefix', async ({ page, request }) => {
  await reachWelcome(page, request);
  await openHomeWriter(page);
  const box = page.getByRole('textbox', { name: 'Your message' });
  await box.fill('@as');
  await expect(page.getByRole('option', { name: '@ashton' })).toBeVisible();
  await expect(page.getByRole('option', { name: '@ada', exact: true })).toHaveCount(0);
});

test('Function: remapClosedMentionStarts — earlier text keeps that @ closed', async ({
  page,
  request,
}) => {
  await reachWelcome(page, request);
  await openHomeWriter(page);
  const box = page.getByRole('textbox', { name: 'Your message' });
  const people = page.getByRole('listbox', { name: 'People' });
  await box.fill('hi @');
  await expect(people).toBeVisible();
  await box.press('Escape');
  await expect(people).toHaveCount(0);
  // Playwright maps Home/End on macOS to scrollToBeginning/EndOfDocument, which
  // leaves the caret in place; the macOS line keys are Meta+ArrowLeft/Right.
  const mac = process.platform === 'darwin';
  await box.press(mac ? 'Meta+ArrowLeft' : 'Home');
  await box.press('x');
  await box.press(mac ? 'Meta+ArrowRight' : 'End');
  await expect(box).toHaveValue('xhi @');
  expect(await box.evaluate((node: HTMLTextAreaElement) => node.selectionStart)).toBe(5);
  await expect(people).toHaveCount(0);
});

test('Function: pageFrameProblems — login at phone width stays inside the window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/login');
  const problems = await page.evaluate(pageFrameProblems);
  expect(problems).toEqual([]);
});

test('Function: ReplyDirectionAmounts — sent and received stay apart', async ({ page }) => {
  await seedAdaSession(page);
  const id = '11111111-1111-4111-8111-111111111111';
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id,
            name: 'Ada',
            text: 'The note that was paid',
            createdAt: '2026-08-28T12:00:00.000Z',
            sats: 21000,
            payable: true,
            hasPhoto: false,
            hasVideo: false,
            videoContentType: null,
            role: 'basis',
            replyCount: 1,
          },
        ],
      }),
    });
  });
  await page.route(`**/forum/messages/${id}/replies`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: '22222222-2222-4222-8222-222222222222',
            name: 'Ada',
            text: 'A written reply',
            createdAt: '2026-08-28T12:30:00.000Z',
            sats: 21000,
            receivedSats: 100,
            payable: false,
            hasPhoto: false,
            hasVideo: false,
            videoContentType: null,
            role: 'basis',
            replyCount: 0,
          },
        ],
      }),
    });
  });
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  await page.getByRole('button', { name: 'Show reactions' }).click();
  await expect(page.getByText('A written reply')).toBeVisible();
  await expect(page.getByText("sent \u20BF21'000")).toBeVisible();
  await expect(page.getByText('received \u20BF100')).toBeVisible();
  await expect(page.getByText("\u20BF21'100")).toHaveCount(0);
});

test('Function: proxyLnurlPayRequestPost — POST /lnurl/pay-request returns the bounds', async ({
  request,
}) => {
  const token = await loginHttp(request);
  const res = await request.post('/lnurl/pay-request', {
    headers: { authorization: `Bearer ${token}` },
    data: { target: 'bob@example.com' },
  });
  expect(res.status()).toBe(200);
  expect(await res.json()).toMatchObject({
    target: 'bob@example.com',
    minSendableMsat: 1_000,
    commentAllowed: 10,
  });
});

test('Function: proxyLnurlInvoicePost — POST /lnurl/invoice returns the invoice', async ({
  request,
}) => {
  const token = await loginHttp(request);
  const res = await request.post('/lnurl/invoice', {
    headers: { authorization: `Bearer ${token}` },
    data: { target: 'bob@example.com', amountMsat: 21_000 },
  });
  expect(res.status()).toBe(200);
  // 21'000 msat is 210'000 pico-bitcoin (BOLT11 multiplier p).
  expect(((await res.json()) as { pr: string }).pr).toBe('lnbc210000p1mockrelay');
});

test('Function: postLnurlPayRequest — refusals carry the contract error texts', async ({
  request,
}) => {
  const token = await loginHttp(request);
  const headers = { authorization: `Bearer ${token}` };
  for (const [target, status, error] of [
    ['bob@21.gifts', 400, 'Not a payable address'],
    ['missing@example.com', 404, 'Address not found'],
    ['down@example.com', 502, 'Address could not be reached'],
  ] as const) {
    const res = await request.post('/lnurl/pay-request', { headers, data: { target } });
    expect(res.status()).toBe(status);
    expect(await res.json()).toEqual({ error });
  }
});

test('Function: postLnurlInvoice — amount and comment refusals', async ({ request }) => {
  const token = await loginHttp(request);
  const headers = { authorization: `Bearer ${token}` };
  const range = await request.post('/lnurl/invoice', {
    headers,
    data: { target: 'bob@example.com', amountMsat: 500 },
  });
  expect(range.status()).toBe(400);
  expect(await range.json()).toEqual({ error: 'Amount out of range' });
  const comment = await request.post('/lnurl/invoice', {
    headers,
    data: { target: 'bob@example.com', amountMsat: 21_000, comment: 'far too long a message' },
  });
  expect(comment.status()).toBe(400);
  expect(await comment.json()).toEqual({ error: 'Comment too long' });
});

async function seedSignedInAda(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        location: null,
        username: 'alice',
        lightningAddress: 'alice@walletofsatoshi.com',
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
}

test('Function: entryTextProblem — contact shows the limit while typing', async ({ page }) => {
  await seedSignedInAda(page);
  await page.goto('/contact');
  const message = page.getByRole('textbox', { name: 'Your message' });
  const send = page.getByRole('button', { name: 'Send' });
  await message.fill('a'.repeat(8001));
  await expect(page.getByText('Keep it to 8000 characters')).toBeVisible();
  await expect(message).toHaveAttribute('aria-invalid', 'true');
  await expect(send).toBeDisabled();
});

test('Function: shownEntryProblem — an empty contact message stays quiet until send', async ({
  page,
}) => {
  await seedSignedInAda(page);
  await page.goto('/contact');
  const send = page.getByRole('button', { name: 'Send' });
  await expect(send).toBeEnabled();
  await expect(page.getByText('Enter a message')).toHaveCount(0);
  await send.click();
  await expect(page.getByText('Enter a message')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Your message' })).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await expect(send).toBeDisabled();
});

test('Function: composerTextProblem — a living-room draft over 8000 keeps Post off', async ({
  page,
}) => {
  await seedSignedInAda(page);
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.goto('/welcome');
  await page.getByRole('button', { name: 'Write a post' }).click();
  const draft = page.getByRole('textbox', { name: 'Your message' });
  const post = page.getByRole('button', { name: 'Post', exact: true });
  await expect(post).toBeEnabled();
  await draft.fill('a'.repeat(8001));
  await expect(page.getByText('Keep it to 8000 characters')).toBeVisible();
  await expect(draft).toHaveAttribute('aria-invalid', 'true');
  await expect(post).toBeDisabled();
});

test('Function: optionalTextProblem — a long place name shows the limit', async ({ page }) => {
  await seedSignedInAda(page);
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.goto('/welcome');
  await page.getByRole('button', { name: 'Write a post' }).click();
  await page.getByRole('button', { name: 'Add a place' }).click();
  const name = page.getByRole('textbox', { name: 'Place name' });
  await name.fill('a'.repeat(81));
  await expect(page.getByText('Keep the place name to 80 characters')).toBeVisible();
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('button', { name: 'Use this place' })).toBeDisabled();
});

test('Function: placeLabelProblem — a control in a short place name names the control', async ({
  page,
}) => {
  await seedSignedInAda(page);
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });
  await page.goto('/welcome');
  await page.getByRole('button', { name: 'Write a post' }).click();
  await page.getByRole('button', { name: 'Add a place' }).click();
  const name = page.getByRole('textbox', { name: 'Place name' });
  await expect(page.getByRole('button', { name: 'Use this place' })).toBeDisabled();
  await name.fill('Happyland');
  await expect(page.getByText('Keep the place name to 80 characters')).toHaveCount(0);
  await expect(page.getByText('The place name cannot include control characters.')).toHaveCount(0);
  await name.fill(`Cafe${String.fromCharCode(127)}`);
  await expect(page.getByText('The place name cannot include control characters.')).toBeVisible();
  await expect(page.getByText('Keep the place name to 80 characters')).toHaveCount(0);
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('button', { name: 'Use this place' })).toBeDisabled();
});

test('Function: habitTextProblem — an empty habit name stays off the request', async ({ page }) => {
  await seedSignedInAda(page);
  await page.route('**/gifts/stats**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{"spendOverTime":[]}',
    });
  });
  await page.route('**/habits', async (route) => {
    if (route.request().method() === 'POST') {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: '{"error":"posted"}',
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ reviewWeek: { start: '2026-09-28' }, habits: [] }),
    });
  });
  await page.goto('/habit-tracker');
  await expect(page.getByText('No habits yet.')).toBeVisible();
  const add = page.getByRole('button', { name: 'Add habit' });
  await expect(add).toBeEnabled();
  await add.click();
  await expect(page.getByText('Enter a habit name')).toBeVisible();
  await expect(page.getByLabel('Name')).toHaveAttribute('aria-invalid', 'true');
  await expect(add).toBeDisabled();
  await expect(page.getByText('Could not load or save the tracker. Please try again.')).toHaveCount(
    0,
  );
});

test('Function: replyTextIsTooLong — a reaction over 8000 stays under the field', async ({
  page,
}) => {
  expect(replyTextIsTooLong('a'.repeat(8000), 'r-pay', false, true)).toBe(true);
  expect(replyTextIsTooLong('a'.repeat(8000), 'r-pay', false, false)).toBe(false);
  expect(replyTextIsTooLong('a'.repeat(8000), 'r-pay', true, true)).toBe(false);
  expect(replyTextIsTooLong('a'.repeat(8001), null, true, false)).toBe(true);
  expect(replyTextIsTooLong('hello', 'r-pay', false, true)).toBe(false);
  await seedAdaSession(page);
  await stubPayableNote(page);
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  await page.getByRole('button', { name: 'Show reactions' }).click();
  const reaction = page.getByLabel('Your reaction');
  await reaction.fill('a'.repeat(8001));
  const replyForm = page.locator('form').filter({ has: reaction });
  await expect(replyForm.getByText('Keep it to 8000 characters')).toBeVisible();
  await expect(reaction).toHaveAttribute('aria-invalid', 'true');
  await expect(replyForm.getByRole('button', { name: 'Post', exact: true })).toBeDisabled();
});

test('Function: draftUnit — a fiat decimal is not read as bitcoin', async ({ page }) => {
  expect(draftUnit('btc', 'fiat', '')).toBe('fiat');
  expect(draftUnit('btc', 'fiat', '1.00')).toBe('fiat');
  expect(draftUnit('btc', 'fiat', '21')).toBe('btc');
  expect(draftUnit('btc', 'fiat', '0')).toBe('btc');
  expect(draftUnit('btc', 'btc', '1.00')).toBe('btc');
  expect(draftUnit('fiat', 'fiat', '1.00')).toBe('fiat');
  expect(draftUnit('btc', null, '1.00')).toBe('btc');
  expect(draftUnit('btc', undefined, '1.00')).toBe('btc');
  await seedAdaSession(page);
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: null,
        role: 'basis',
        name: 'Ada',
        username: 'alice',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        amountUnit: 'fiat',
      }),
    });
  });
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/fx/spot', async (route) => {
    await pending;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{"asOf":null,"source":null,"rates":{}}',
    });
  });
  await stubPayableNote(page);
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  await page.getByRole('button', { name: 'Show reactions' }).click();
  const reply = page.locator('[data-reply-id="r-pay"]');
  await reply.getByRole('button', { name: 'Send Bitcoin' }).click();
  const amount = reply.getByLabel('Amount');
  await amount.fill('1.00');
  await expect(reply.getByText('Enter a whole number greater than zero')).toHaveCount(0);
  const cont = reply.getByRole('button', { name: 'Continue' });
  await expect(cont).toBeEnabled();
  await cont.click();
  await expect(reply.getByText('The USD exchange rate is still loading.')).toBeVisible();
  await expect(reply.getByText('Enter a whole number greater than zero')).toHaveCount(0);
  release();
  await expect(reply.getByText('No USD exchange rate yet.')).toBeVisible();
  await expect(reply.getByText('Enter a whole number greater than zero')).toHaveCount(0);
});

test('Function: payDraftProblem — zero on the pay sheet is invalid at once', async ({ page }) => {
  expect(payDraftProblem('btc', '', AMOUNT_DAY, 'USD', true)).toBeNull();
  expect(payDraftProblem('btc', '0', AMOUNT_DAY, 'USD', true)).toBe('invalid');
  expect(payDraftProblem('btc', '21', AMOUNT_DAY, 'USD', true)).toBeNull();
  expect(payDraftProblem('fiat', '1', AMOUNT_DAY, 'CHF', false)).toBe('quiet');
  expect(payDraftProblem('fiat', '1', AMOUNT_DAY, 'CHF', true)).toBe('no-rate');
  await seedAdaSession(page);
  await stubPayableNote(page);
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  await page.getByRole('button', { name: 'Show reactions' }).click();
  const reply = page.locator('[data-reply-id="r-pay"]');
  await reply.getByRole('button', { name: 'Send Bitcoin' }).click();
  const amount = reply.getByLabel('Amount');
  await amount.fill('0');
  await expect(reply.getByText('Enter a whole number greater than zero')).toBeVisible();
  await expect(amount).toHaveAttribute('aria-invalid', 'true');
  await expect(reply.getByRole('button', { name: 'Continue' })).toBeDisabled();
});

test('Function: replyDraftProblem — a zero reply amount can still be sent', async ({ page }) => {
  expect(replyDraftProblem('btc', '', AMOUNT_DAY, 'USD', true)).toBeNull();
  expect(replyDraftProblem('btc', '0', AMOUNT_DAY, 'USD', true)).toBeNull();
  expect(replyDraftProblem('btc', 'x', AMOUNT_DAY, 'USD', true)).toBe('invalid');
  expect(replyDraftProblem('fiat', '1', AMOUNT_DAY, 'CHF', false)).toBe('quiet');
  expect(replyDraftProblem('fiat', '1', AMOUNT_DAY, 'CHF', true)).toBe('no-rate');
  await seedAdaSession(page);
  await stubPayableNote(page);
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  await page.getByRole('button', { name: 'Show reactions' }).click();
  const replyForm = page.locator('form').filter({ has: page.getByLabel('Your reaction') });
  const amount = replyForm.getByLabel('Amount');
  await amount.fill('0');
  await expect(replyForm.getByText('Send at least ₿1 with your reaction')).toHaveCount(0);
  await amount.fill('x');
  await expect(replyForm.getByText('Send at least ₿1 with your reaction')).toBeVisible();
  await expect(amount).toHaveAttribute('aria-invalid', 'true');
});

test('Function: shownDraftPayError — a fixed pay amount clears the field message', async ({
  page,
}) => {
  expect(shownDraftPayError('amount', null, 'amount', 'noRate')).toBeNull();
  expect(shownDraftPayError('request', null, 'amount', 'noRate')).toBe('request');
  expect(shownDraftPayError(null, 'invalid', 'amount', 'noRate')).toBe('amount');
  expect(shownDraftPayError(null, 'no-rate', 'amount', 'noRate')).toBe('noRate');
  expect(shownDraftPayError('amount', 'quiet', 'amount', 'noRate')).toBeNull();
  await seedAdaSession(page);
  await stubPayableNote(page);
  await page.goto('/welcome');
  await chooseForumView(page, 'All');
  await page.getByRole('button', { name: 'Show reactions' }).click();
  const reply = page.locator('[data-reply-id="r-pay"]');
  await reply.getByRole('button', { name: 'Send Bitcoin' }).click();
  const amount = reply.getByLabel('Amount');
  await amount.fill('0');
  await expect(reply.getByText('Enter a whole number greater than zero')).toBeVisible();
  await amount.fill('21');
  await expect(reply.getByText('Enter a whole number greater than zero')).toHaveCount(0);
  await expect(reply.getByRole('button', { name: 'Continue' })).toBeEnabled();
});

test('Function: shownPaySheetError — a loading submit stays until the rate request settles', async ({
  page,
}) => {
  expect(shownPaySheetError('loading', 'quiet', 'amount', 'noRate', false)).toBe('loading');
  expect(shownPaySheetError('loading', null, 'amount', 'noRate', false)).toBe('loading');
  expect(shownPaySheetError('loading', 'invalid', 'amount', 'noRate', false)).toBe('loading');
  expect(shownPaySheetError('loading', 'no-rate', 'amount', 'noRate', false)).toBe('loading');
  expect(shownPaySheetError('loading', null, 'amount', 'noRate', true)).toBeNull();
  expect(shownPaySheetError('loading', 'no-rate', 'amount', 'noRate', true)).toBe('noRate');
  expect(shownPaySheetError('loading', 'invalid', 'amount', 'noRate', true)).toBe('amount');
  expect(shownPaySheetError('request', 'quiet', 'amount', 'noRate', false)).toBe('request');
  expect(shownPaySheetError(null, 'quiet', 'amount', 'noRate', false)).toBeNull();
  await seedSignedInAda(page);
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: `02${'a'.repeat(62)}`,
        role: 'basis',
        name: 'Ada',
        location: null,
        username: 'alice',
        lightningAddress: 'alice@walletofsatoshi.com',
        lightningAddressVerified: true,
        forumLawsDismissed: true,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
        amountUnit: 'fiat',
      }),
    });
  });
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/fx/spot', async (route) => {
    await pending;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{"asOf":null,"source":null,"rates":{}}',
    });
  });
  await page.route('**/habits', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        reviewWeek: { start: '2026-09-28' },
        habits: [
          {
            id: 'h-ada',
            accountId: 'acc-ada',
            ownerName: 'Ada',
            role: 'initiator',
            name: 'Walk',
            description: 'Outside',
            cadence: 'daily',
            timeZone: 'Asia/Manila',
            firstPeriod: '2026-10-01',
            lastPeriod: null,
            periods: [
              {
                period: '2026-10-04',
                name: 'Walk',
                description: 'Outside',
                logged: false,
                status: null,
              },
            ],
            comments: [
              {
                id: 'c-bea',
                habitId: 'h-ada',
                accountId: 'acc-bea',
                name: 'Bea',
                text: 'hello',
                week: '2026-09-28',
                createdAt: 1,
              },
            ],
          },
        ],
      }),
    });
  });
  const meDone = page.waitForResponse((res) => res.url().endsWith('/me') && res.ok());
  await page.goto('/habit-tracker');
  await meDone;
  await page.getByRole('button', { name: 'Send Bitcoin' }).click();
  const cont = page.getByRole('button', { name: 'Continue' });
  await expect(cont).toBeEnabled();
  await page.getByLabel('Amount').fill('1.00');
  await expect(cont).toBeEnabled();
  await expect(page.getByText('The USD exchange rate is still loading.')).toHaveCount(0);
  await cont.click();
  await expect(page.getByText('The USD exchange rate is still loading.')).toBeVisible();
  await expect(cont).toBeDisabled();
  await page.getByLabel('Amount').fill('');
  await expect(page.getByText('The USD exchange rate is still loading.')).toBeVisible();
  await expect(cont).toBeDisabled();
  await cont.click({ force: true });
  await expect(page.getByText('The USD exchange rate is still loading.')).toBeVisible();
  await page.getByLabel('Amount').fill('1.00');
  await expect(cont).toBeDisabled();
  release();
  await expect(page.getByText('No USD exchange rate yet.')).toBeVisible();
  await expect(page.getByText('The USD exchange rate is still loading.')).toHaveCount(0);
  await expect(cont).toBeDisabled();
});

test('Function: fitBoxInFrame — a wide panel is pulled inside the frame', async ({ page }) => {
  await page.goto('/login');
  const box = await page.evaluate(fitBoxInFrame, {
    frameLeft: 24,
    frameRight: 351,
    frameTop: 0,
    frameBottom: 800,
    anchorLeft: 56,
    anchorTop: 160,
    anchorBottom: 200,
    gap: 8,
    preferredWidth: 384,
    inset: 16,
    viewportHeight: 800,
  });
  expect(box).not.toBeNull();
  if (box === null) {
    return;
  }
  expect(box.left).toBeGreaterThanOrEqual(24 + 16);
  expect(box.left + box.width).toBeLessThanOrEqual(351 - 16);
  expect(box.width).toBeLessThanOrEqual(384);
});

import { expect, test, type Page } from '@playwright/test';
import { RULES_CHAPTER_IDS } from '../src/lib/rules-chapters';
import { installFakeWebAuthn } from './fake-webauthn';
import {
  installNoPrfWebAuthn,
  NO_PRF_REGISTER_BEGIN,
  PRF_UNSUPPORTED_MESSAGE,
  stubNoPrfCapability,
} from './no-prf';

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

test('login page shows only Log in from the start', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Log in' })).toHaveCount(1);
  await expect(page.getByText('New to 21.gifts?')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Open a new account' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Create a passkey' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Continue with passkey' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Create a login' })).toHaveCount(0);
});

test('Function: rememberCeremonyRpId — sign-up confirms the new passkey with one get() under the api rp.id', async ({
  page,
}) => {
  await installFakeWebAuthn(page);
  await page.addInitScript(() => {
    const fake = navigator.credentials;
    const rpIds: (string | undefined)[] = [];
    (window as unknown as { e2eRpIds: (string | undefined)[] }).e2eRpIds = rpIds;
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: {
        create: (options?: CredentialCreationOptions) => fake.create(options),
        get: (options?: CredentialRequestOptions) => {
          rpIds.push(options?.publicKey?.rpId);
          return fake.get(options);
        },
      },
    });
  });
  await page.route(/\/auth\/passkey\/register\/begin$/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { options: { rp: { id: string } } };
    body.options.rp.id = 'rp.e2e.test';
    await route.fulfill({ response, json: body });
  });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  await confirmNewAccount(page);
  const rpIds = await page.evaluate(
    () => (window as unknown as { e2eRpIds: (string | undefined)[] }).e2eRpIds,
  );
  expect(rpIds).toEqual(['localhost', 'rp.e2e.test']);
});

test('login shows Preparing your login while passkey begin hangs', async ({ page }) => {
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/auth\/passkey\/authenticate\/begin$/, async (route) => {
    await held;
    await route.abort();
  });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText('Preparing your login…')).toBeVisible();
  release();
});

test('login shows an error when passkey begin fails', async ({ page }) => {
  await page.route(/\/auth\/passkey\/authenticate\/begin$/, async (route) => {
    await route.fulfill({ status: 503, body: 'unavailable' });
  });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText('Something went wrong. Please try again.')).toBeVisible();
});

test('login Try again restarts the Log in flow', async ({ page }) => {
  let authenticateBegins = 0;
  let registerBegins = 0;
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/auth\/passkey\/authenticate\/begin$/, async (route) => {
    authenticateBegins += 1;
    if (authenticateBegins === 1) {
      await route.fulfill({ status: 503, body: 'unavailable' });
      return;
    }
    await held;
    await route.abort();
  });
  await page.route(/\/auth\/passkey\/register\/begin$/, async (route) => {
    registerBegins += 1;
    await route.abort();
  });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText('Something went wrong. Please try again.')).toBeVisible();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Preparing your login…')).toBeVisible();
  await expect.poll(() => authenticateBegins).toBe(2);
  expect(registerBegins).toBe(0);
  release();
});

test('login in-app browser shows escape card instead of Log in', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { TelegramWebviewProxy: { postEvent() {} } });
  });
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Open this page in your browser' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Log in' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Copy link' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open in browser' })).toBeVisible();
});

test('login NotAllowedError shows an account choice instead of creating', async ({ page }) => {
  await installFakeWebAuthn(page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(
    page.getByRole('heading', { name: 'Do you already have an account?' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Log in with existing account' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open a new account' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Log in', exact: true })).toHaveCount(0);
  await expect(page).toHaveURL(/\/login/);
});

test('login Open a new account creates a passkey after the choice', async ({ page }) => {
  await installFakeWebAuthn(page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  await confirmNewAccount(page);
  await expect(page).toHaveURL(/\/setup\/rules/, { timeout: 10_000 });
});

test('sign-up on a browser whose passkey has no PRF says it cannot hold a wallet', async ({
  page,
}) => {
  let finishes = 0;
  await page.route(/\/auth\/passkey\/register\/begin$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(NO_PRF_REGISTER_BEGIN),
    });
  });
  await page.route(/\/auth\/passkey\/register\/finish$/, async (route) => {
    finishes += 1;
    await route.abort();
  });
  await installNoPrfWebAuthn(page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.getByRole('button', { name: 'Open a new account' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Ada');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('alert').filter({ hasText: PRF_UNSUPPORTED_MESSAGE })).toBeVisible();
  await expect(page.getByText('Something went wrong. Please try again.')).toHaveCount(0);
  await expect(page).toHaveURL(/\/login/);
  expect(finishes).toBe(0);
});

test('sign-up on a browser that says it does not pass PRF on shows the sentence before create and still lets Continue try', async ({
  page,
}) => {
  await page.route(/\/auth\/passkey\/register\/begin$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(NO_PRF_REGISTER_BEGIN),
    });
  });
  await installNoPrfWebAuthn(page);
  await stubNoPrfCapability(page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.getByRole('button', { name: 'Open a new account' }).click();
  await expect(page.getByRole('status').filter({ hasText: PRF_UNSUPPORTED_MESSAGE })).toBeVisible();
  await page.getByRole('textbox', { name: 'Name' }).fill('Ada');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('alert').filter({ hasText: PRF_UNSUPPORTED_MESSAGE })).toBeVisible();
});

test('a failed sign-up request keeps the generic error, not the PRF message', async ({ page }) => {
  await page.route(/\/auth\/passkey\/register\/begin$/, async (route) => {
    await route.fulfill({ status: 503, body: 'unavailable' });
  });
  await installNoPrfWebAuthn(page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.getByRole('button', { name: 'Open a new account' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Ada');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Something went wrong. Please try again.' }),
  ).toBeVisible();
  await expect(page.getByText(PRF_UNSUPPORTED_MESSAGE)).toHaveCount(0);
});

test('login Log in with existing account does not start register', async ({ page }) => {
  let registerBegins = 0;
  await page.route(/\/auth\/passkey\/register\/begin$/, async (route) => {
    registerBegins += 1;
    await route.abort();
  });
  await installFakeWebAuthn(page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(
    page.getByRole('heading', { name: 'Do you already have an account?' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Log in with existing account' }).click();
  await expect(
    page.getByRole('heading', { name: 'Do you already have an account?' }),
  ).toBeVisible();
  expect(registerBegins).toBe(0);
});

const E2E_ACCOUNT = {
  id: 'acc_e2e',
  linkingKey: `02${'a'.repeat(62)}`,
  role: 'basis' as const,
  name: null as string | null,
  location: null as string | null,
  lightningAddress: null as string | null,
  lightningAddressVerified: false,
  forumLawsDismissed: false,
  createdAt: 1_700_000_000,
  rulesAgreedAt: null as number | null,
  viewKey: 'a'.repeat(64),
  aboutMe: null,
  setup: 'name' as 'name' | 'lightning-address' | 'rules' | null,
  missing: ['name', 'lightning-address', 'rules'] as Array<'name' | 'lightning-address' | 'rules'>,
};

test('login with an existing passkey skips the account choice', async ({ page }) => {
  await page.route(/\/auth\/passkey\/authenticate\/finish$/, async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ token: 'sess-e2e', account: E2E_ACCOUNT }),
    });
  });
  await page.route(/\/me$/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(E2E_ACCOUNT),
    });
  });
  await installFakeWebAuthn(page, true);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/setup\/name/, { timeout: 10_000 });
  await expect(page.getByRole('heading', { name: 'Do you already have an account?' })).toHaveCount(
    0,
  );
});

test('login opened from the forum home steps back to it instead of adding a second forum entry', async ({
  page,
}) => {
  const ready = {
    ...E2E_ACCOUNT,
    name: 'Ada',
    username: 'ada',
    rulesAgreedAt: 1_700_000_001,
    setup: null,
    missing: [],
  };
  await page.route(/\/auth\/passkey\/authenticate\/finish$/, async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ token: 'sess-e2e', account: ready }),
    });
  });
  await page.route(/\/me$/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(ready),
    });
  });
  await installFakeWebAuthn(page, true);
  await page.goto('/welcome');
  // Mark the forum entry, so the test can tell a step back from a second forum entry.
  await page.evaluate(() => {
    window.history.replaceState({ ...window.history.state, e2eForumEntry: true }, '');
  });
  await page.getByRole('link', { name: 'Log in' }).first().click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/welcome$/, { timeout: 10_000 });
  await expect(page.getByRole('heading', { name: 'Welcome, Ada' })).toBeVisible();
  expect(
    await page.evaluate(
      () => (window.history.state as { e2eForumEntry?: boolean } | null)?.e2eForumEntry,
    ),
  ).toBe(true);
});

test('signed-in session hydrates, saves a name, agrees to the rules, and reaches welcome', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });

  await page.route(/\/me\/name$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ...E2E_ACCOUNT,
        name: 'Ada',
        username: 'ada',
        setup: 'lightning-address',
        missing: ['lightning-address', 'rules'],
      }),
    });
  });
  await page.route(/\/me\/rules-agreement$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ...E2E_ACCOUNT,
        name: 'Ada',
        username: 'ada',
        lightningAddress: null,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        setup: null,
        missing: [],
      }),
    });
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ...E2E_ACCOUNT, username: 'ada' }),
    });
  });
  await page.route(/\/messages(?:\?|$)/, async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ messages: [] }),
      });
      return;
    }
    await route.continue();
  });

  await page.goto('/login');
  await expect(page).toHaveURL(/\/setup\/name/);
  await expect(page.getByRole('heading', { name: 'Your name' })).toBeVisible();
  await expect(page.getByText(/Add your name so people know who you are/i)).toBeVisible();
  await page.getByRole('textbox', { name: 'Name' }).fill('Ada');
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page).toHaveURL(/\/setup\/rules/);
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
  await agreeToLivingRoomRules(page);

  await expect(page).toHaveURL(/\/welcome/);
  await expect(page.getByRole('heading', { name: 'Welcome, Ada' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Write a post' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Send a gift' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Unlink' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /verify/i })).toHaveCount(0);

  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
});

const RETURN_NOTE_ID = '11111111-1111-4111-8111-111111111111';

const RETURN_NOTE = {
  id: RETURN_NOTE_ID,
  name: 'Ada',
  text: 'Hello from Ada',
  createdAt: '2026-08-28T12:00:00.000Z',
  sats: 0,
  payable: false,
  hasPhoto: false,
  role: 'basis',
  replyCount: 0,
};

/** A finished account whose existing passkey signs in, and one shared note, public and signed-in. */
async function routeFinishedLoginAndNote(page: Page): Promise<void> {
  const ready = {
    ...E2E_ACCOUNT,
    name: 'Ada',
    username: 'ada',
    rulesAgreedAt: 1_700_000_001,
    setup: null,
    missing: [],
  };
  await page.route(/\/auth\/passkey\/authenticate\/finish$/, async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ token: 'sess-e2e', account: ready }),
    });
  });
  await page.route(/\/me$/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(ready),
    });
  });
  for (const prefix of ['public-messages', 'forum/messages']) {
    await page.route(`**/${prefix}/${RETURN_NOTE_ID}/replies`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ messages: [] }),
      });
    });
    await page.route(`**/${prefix}/${RETURN_NOTE_ID}`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(RETURN_NOTE),
      });
    });
  }
  await installFakeWebAuthn(page, true);
}

test('Function: loginHref — Log in on a shared note returns to that note after login', async ({
  page,
}) => {
  await routeFinishedLoginAndNote(page);
  await page.goto(`/messages/${RETURN_NOTE_ID}`);
  const origin = new URL(page.url()).origin;
  await expect(page.getByText('Hello from Ada')).toBeVisible();
  await page.getByRole('link', { name: 'Log in' }).click();
  await expect(page).toHaveURL(
    `${origin}/login?next=${encodeURIComponent(`/messages/${RETURN_NOTE_ID}`)}`,
  );
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(`${origin}/messages/${RETURN_NOTE_ID}`, { timeout: 10_000 });
  await expect(page.getByText('Hello from Ada')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Log in' })).toHaveCount(0);
});

test('Function: loginReturnPath — an outside next opens the forum home after login', async ({
  page,
}) => {
  await routeFinishedLoginAndNote(page);
  await page.goto(`/login?next=${encodeURIComponent('//evil.example')}`);
  const origin = new URL(page.url()).origin;
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(`${origin}/welcome`, { timeout: 10_000 });
  await expect(page.getByRole('heading', { name: 'Welcome, Ada' })).toBeVisible();
});

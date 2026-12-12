import { expect, test, type Page } from '@playwright/test';

/**
 * Signed-in member; `passkeyCredentialId` decides which recovery control `/security` shows.
 * `extra` overrides account fields (for example a missing username).
 */
async function signIn(
  page: Page,
  passkeyCredentialId: string | null,
  extra: Record<string, unknown> = {},
): Promise<void> {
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
        ...(passkeyCredentialId === null
          ? {}
          : { walletRequired: true, walletBackupSeenAt: 1, passkeyCredentialId }),
        ...extra,
      }),
    });
  });
}

test('Function: SettingsPage — /settings shows the Settings heading and a Wallet section', async ({
  page,
}) => {
  await signIn(page, 'cred-seed');
  await page.goto('/settings');
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Wallet' })).toBeVisible();
});

test('Function: SecurityPage — /security shows the Account security heading and its three sections', async ({
  page,
}) => {
  await signIn(page, 'cred-seed');
  await page.goto('/security');
  await expect(page.getByRole('heading', { level: 1, name: 'Account security' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Protect my account',
    'Help someone else',
    'More options',
  ]);
});

test('security sends a signed-out visitor to log in', async ({ page }) => {
  await page.goto('/security');
  await expect(page).toHaveURL(/\/login/);
});

test('Function: SecurityScreen — Recovery phrase opens /wallet/phrase and Back returns to /security', async ({
  page,
}) => {
  await signIn(page, 'cred-seed');
  await page.goto('/security');
  const section = page.getByRole('region', { name: 'More options' });
  await expect(section.getByRole('link', { name: 'Recovery phrase', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Add recovery phrase' })).toHaveCount(0);
  await section.getByRole('link', { name: 'Recovery phrase', exact: true }).click();
  await expect(page).toHaveURL(/\/wallet\/phrase$/);
  await expect(page.getByRole('button', { name: 'Show recovery phrase' })).toBeVisible();
  await page.getByRole('link', { name: 'Back', exact: true }).click();
  await expect(page).toHaveURL(/\/security$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Account security' })).toBeVisible();
});

test('security offers the add hint and Add recovery phrase without a recovery passkey', async ({
  page,
}) => {
  await signIn(page, null);
  await page.goto('/security');
  const section = page.getByRole('region', { name: 'More options' });
  await expect(
    section.getByText(
      'This creates a recovery phrase on this device. Your existing login passkey stays.',
    ),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Recovery phrase', exact: true })).toHaveCount(0);
  await section.getByRole('link', { name: 'Add recovery phrase' }).click();
  await expect(page).toHaveURL(/\/wallet\/phrase$/);
  await expect(page.getByRole('button', { name: 'Add recovery phrase' })).toBeVisible();
});

test('Function: SettingsScreen — no longer holds the recovery phrase, Social Recovery, or the previous wallets', async ({
  page,
}) => {
  await signIn(page, 'cred-seed');
  await page.goto('/settings');
  await expect(page.getByRole('region', { name: 'Wallet' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Recovery phrase', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Shares I keep for others' })).toHaveCount(0);
  await expect(page.locator('#recovery, #social-recovery, #previous-wallets')).toHaveCount(0);
});

test('the signed-in Menu lists Home and Balance first, then Grants, Open loans, Account security, and Settings', async ({
  page,
}) => {
  await signIn(page, 'cred-seed');
  await page.goto('/wallet');
  await page.getByRole('button', { name: 'Menu' }).click();
  // The account header's profile and balance links come before the rows.
  const rows = page.locator('#signed-in-menu > a');
  const names = (await rows.allInnerTexts()).map((name) => name.trim());
  expect(names.slice(0, 2)).toEqual(['Home', 'Balance']);
  const grants = names.indexOf('Grants');
  expect(grants).toBeGreaterThanOrEqual(0);
  expect(names[grants + 1]).toBe('Open loans');
  expect(names[grants + 2]).toBe('Account security');
  expect(names[grants + 3]).toBe('Settings');
  await page.getByRole('link', { name: 'Account security', exact: true }).click();
  await expect(page).toHaveURL(/\/security$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Account security' })).toBeVisible();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
});

test('settings sends a signed-out visitor to log in', async ({ page }) => {
  await page.goto('/settings');
  await expect(page).toHaveURL(/\/login/);
});

test('settings shows Wallet, Display, Notifications, Account, and About & legal in that order', async ({
  page,
}) => {
  await signIn(page, 'cred-seed');
  await page.goto('/settings');
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Wallet',
    'Display',
    'Notifications',
    'Account',
    'About & legal',
  ]);
  const display = page.getByRole('region', { name: 'Display' });
  for (const name of ['Language', 'Theme', 'Fiat currency', 'Number format']) {
    await expect(display.getByRole('group', { name })).toBeVisible();
  }
  await expect(display.getByText('Saved on this device')).toHaveCount(2);
  const notifications = page.getByRole('region', { name: 'Notifications' });
  await expect(notifications.getByRole('group', { name: 'Posts' })).toBeVisible();
  await expect(notifications.getByRole('group', { name: 'Hearts' })).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Account' }).getByRole('button', { name: 'Log out' }),
  ).toBeVisible();
  const about = page.getByRole('region', { name: 'About & legal' });
  await expect(about.getByRole('link')).toHaveText([
    'Handbook',
    'Legal & Privacy',
    'Terms of Use',
    'Living room rules',
    'Contact',
  ]);
  await expect(about.getByText(/^Version /)).toBeVisible();
});

test('settings About & legal opens the terms without a page load', async ({ page }) => {
  await signIn(page, 'cred-seed');
  await page.goto('/settings');
  await page.evaluate(() => {
    (window as unknown as { settingsMarker?: boolean }).settingsMarker = true;
  });
  await page
    .getByRole('region', { name: 'About & legal' })
    .getByRole('link', { name: 'Terms of Use' })
    .click();
  await expect(page).toHaveURL(/\/terms$/);
  expect(
    await page.evaluate(() => (window as unknown as { settingsMarker?: boolean }).settingsMarker),
  ).toBe(true);
});

test('settings shows the 21.gifts address and copies it', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await signIn(page, 'cred-seed');
  await page.goto('/settings');
  const wallet = page.getByRole('region', { name: 'Wallet' });
  await expect(wallet.getByText('ada@21.gifts')).toBeVisible();
  await wallet.getByRole('button', { name: 'Copy 21.gifts address' }).click();
  await expect(wallet.getByText('Copied')).toBeAttached();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('ada@21.gifts');
});

test('settings offers the username form while no username is set', async ({ page }) => {
  await signIn(page, 'cred-seed', { username: null });
  await page.route(/\/me\/username$/, async (route) => {
    const body = route.request().postDataJSON() as { username?: string };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'acc_e2e',
        linkingKey: `02${'a'.repeat(62)}`,
        role: 'basis',
        name: 'Ada',
        username: body.username,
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
        passkeyCredentialId: 'cred-seed',
      }),
    });
  });
  await page.goto('/settings');
  const wallet = page.getByRole('region', { name: 'Wallet' });
  await expect(wallet.getByText('Set a username first.')).toBeVisible();
  await wallet.getByRole('textbox', { name: 'Your 21.gifts name' }).fill('grace');
  await wallet.getByRole('button', { name: 'Continue' }).click();
  await expect(wallet.getByText('grace@21.gifts')).toBeVisible();
  await expect(wallet.getByText('Set a username first.')).toHaveCount(0);
});

test('Function: saveAmountUnit — the Settings default amount saves fiat on the account', async ({
  page,
}) => {
  await signIn(page, 'cred-seed');
  await page.route(/\/me\/amount-unit$/, async (route) => {
    const body = route.request().postDataJSON() as { unit?: string };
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
        amountUnit: body.unit === 'fiat' ? 'fiat' : 'btc',
      }),
    });
  });
  await page.goto('/settings');
  const group = page.getByRole('group', { name: 'Default amount' });
  await expect(group.getByRole('button', { name: '₿' })).toHaveAttribute('aria-pressed', 'true');
  const saved = page.waitForRequest(
    (req) => req.method() === 'POST' && req.url().includes('/me/amount-unit'),
  );
  await group.getByRole('button', { name: 'USD' }).click();
  expect((await saved).postDataJSON()).toEqual({ unit: 'fiat' });
  await expect(group.getByRole('button', { name: 'USD' })).toHaveAttribute('aria-pressed', 'true');
});

test('Function: saveHeartSats — the Settings heart amount saves 21 on the account', async ({
  page,
}) => {
  await signIn(page, 'cred-seed');
  await page.route(/\/me\/heart-sats$/, async (route) => {
    const body = route.request().postDataJSON() as { sats?: number };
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
        heartSats: body.sats,
      }),
    });
  });
  await page.goto('/settings');
  const field = page.getByLabel('Heart amount');
  await expect(field).toHaveValue('1');
  const saved = page.waitForRequest(
    (req) => req.method() === 'POST' && req.url().includes('/me/heart-sats'),
  );
  await field.fill('21');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  expect((await saved).postDataJSON()).toEqual({ sats: 21 });
  await expect(page.getByText('Saved: ₿21 per heart.')).toBeVisible();
});

test('settings hides Log in at DFX while the in-app wallet is off', async ({ page }) => {
  await signIn(page, 'cred-seed');
  await page.goto('/settings');
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Log in at DFX' })).toHaveCount(0);
});

test('settings shows Log in at DFX from the idle pin without calling DFX', async ({ page }) => {
  const urls: string[] = [];
  page.on('request', (request) => {
    urls.push(request.url());
  });
  await signIn(page, 'cred-seed');
  await page.goto('/settings?visual=dfx-login');
  const wallet = page.getByRole('region', { name: 'Wallet' });
  const button = wallet.getByRole('button', { name: 'Log in at DFX' });
  await expect(button).toBeEnabled();
  await expect(
    wallet.getByText(
      'Opens DFX in a new tab, signed in with your 21.gifts wallet, so you can buy Bitcoin with a bank transfer.',
    ),
  ).toBeVisible();
  await expect(page.getByText('Opening DFX…')).toHaveCount(0);
  await expect(wallet.getByRole('alert')).toHaveCount(0);
  expect(urls.some((url) => url.includes('api.dfx.swiss'))).toBe(false);
});

test('settings shows Log in at DFX busy from the pin without calling DFX', async ({ page }) => {
  const urls: string[] = [];
  page.on('request', (request) => {
    urls.push(request.url());
  });
  await signIn(page, 'cred-seed');
  await page.goto('/settings?visual=dfx-login-busy');
  const button = page.getByRole('button', { name: 'Log in at DFX' });
  await expect(button).toBeDisabled();
  await expect(page.getByText('Opening DFX…')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Wallet' }).getByRole('alert')).toHaveCount(0);
  expect(urls.some((url) => url.includes('api.dfx.swiss'))).toBe(false);
});

test('settings shows the Log in at DFX alert from the pin without calling DFX', async ({
  page,
}) => {
  const urls: string[] = [];
  page.on('request', (request) => {
    urls.push(request.url());
  });
  await signIn(page, 'cred-seed');
  await page.goto('/settings?visual=dfx-login-error');
  await expect(page.getByRole('button', { name: 'Log in at DFX' })).toBeEnabled();
  await expect(page.getByRole('region', { name: 'Wallet' }).getByRole('alert')).toHaveText(
    'DFX could not be opened. Try again. If no new tab opens, allow new tabs for this site.',
  );
  await expect(page.getByText('Opening DFX…')).toHaveCount(0);
  expect(urls.some((url) => url.includes('api.dfx.swiss'))).toBe(false);
});

/**
 * Presses **Log in at DFX** while the in-app wallet is off.
 * The row is shown by the idle pin. The press runs the real sign-in and stops
 * when the wallet cannot open, so DFX is never asked.
 *
 * @param page - Page under test.
 */
async function pressDfxLoginWhileWalletOff(page: Page): Promise<void> {
  const urls: string[] = [];
  page.on('request', (request) => {
    urls.push(request.url());
  });
  await page.route(/api\.dfx\.swiss/, async (route) => {
    await route.abort();
  });
  await signIn(page, 'cred-seed');
  await page.goto('/settings?visual=dfx-login');
  const button = page.getByRole('button', { name: 'Log in at DFX' });
  await expect(button).toBeEnabled();
  const popupPromise = page.waitForEvent('popup', { timeout: 5_000 });
  await button.click();
  await expect(page.getByRole('region', { name: 'Wallet' }).getByRole('alert')).toHaveText(
    'DFX could not be opened. Try again. If no new tab opens, allow new tabs for this site.',
  );
  await expect(button).toBeEnabled();
  expect(urls.some((url) => url.includes('api.dfx.swiss'))).toBe(false);
  expect(urls.some((url) => url.endsWith('.wasm'))).toBe(false);
  const popup = await popupPromise;
  await expect.poll(() => popup.isClosed()).toBe(true);
}

test('Function: dfxLoginUrl — Log in at DFX with the wallet off asks DFX for nothing', async ({
  page,
}) => {
  await pressDfxLoginWhileWalletOff(page);
});

test('Function: signWithWallet — Log in at DFX with the wallet off signs nothing', async ({
  page,
}) => {
  await pressDfxLoginWhileWalletOff(page);
});

test('the notifications page links to the Settings notifications section', async ({ page }) => {
  await signIn(page, 'cred-seed');
  await page.route(/\/forum\/notifications(?:\?|$)/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ notifications: [], unreadCount: 0 }),
    });
  });
  await page.goto('/notifications');
  await page.getByRole('link', { name: 'Notification settings' }).click();
  await expect(page).toHaveURL(/\/settings#notifications$/);
  await expect(page.getByRole('region', { name: 'Notifications' })).toBeInViewport();
});

test('the wallet links Back up your wallet to Account security without a phrase', async ({
  page,
}) => {
  await signIn(page, null);
  await page.goto('/wallet');
  await page.getByRole('link', { name: 'Back up your wallet' }).click();
  await expect(page).toHaveURL(/\/security$/);
  await expect(page.getByRole('link', { name: 'Add recovery phrase' })).toBeVisible();
});

test('the wallet shows no Back up your wallet link once the account has a phrase', async ({
  page,
}) => {
  await signIn(page, 'cred-seed');
  await page.goto('/wallet');
  await expect(page.getByRole('button', { name: 'Receive' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back up your wallet' })).toHaveCount(0);
});

test('Receive without a username links to the Settings address row', async ({ page }) => {
  await signIn(page, 'cred-seed', { username: null });
  await page.goto('/wallet');
  await page.getByRole('button', { name: 'Receive' }).click();
  await page.getByRole('link', { name: 'Set a username first.' }).click();
  await expect(page).toHaveURL(/\/settings#address$/);
  await expect(page.getByText('Set a username first.')).toBeInViewport();
});

import { createHash } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { cameraStats, stubCamera } from './camera';
import { installFakeWebAuthn } from './fake-webauthn';
import { fulfillSpot } from './fx-spot';
import { fakePasskeyWords, PREVIOUS_WORDS, routeHeldShares, sealedBox } from './held-boxes';
import { heldShareBoxKey, newHeldShareBoxId, openHeldShare } from '../src/lib/held-share-box';

/** The Playwright build's id, which the stub api requires on every passkey step. */
const APP_BUILD = { 'x-app-build': 'dev' };

/** The build id plus the app's origin, which a passkey finish also needs. */
const FINISH_HEADERS = { ...APP_BUILD, origin: 'http://localhost:3000' };

const OLD_KEY = `02${'a'.repeat(64)}`;
const NEW_KEY = `03${'b'.repeat(64)}`;

/** Lowercase hex of a 70-byte DER signature, as the lookup carries it. */
const LOOKUP_SIGNATURE = `30440220${'ab'.repeat(32)}0220${'cd'.repeat(32)}`;

/** A well-formed recovery begin of an old wallet the stub api does not know. */
const BEGIN_BODY = {
  sparkPubkey: OLD_KEY,
  lookup: { signature: LOOKUP_SIGNATURE, timestamp: 1_761_700_000 },
};

/** A share in the form the api accepts: 20 lower-case SLIP-39 words. */
const SHARE_WORDS = Array.from({ length: 20 }, () => 'academic').join(' ');

/** A well-formed recovery finish without a begun recovery. */
const FINISH_BODY = {
  challengeId: 'c'.repeat(64),
  credential: { id: 'cred-new', rawId: 'cred-new', type: 'public-key' },
  newSparkPubkey: NEW_KEY,
  signature: { pubkey: OLD_KEY, signature: 'd'.repeat(128) },
};

/**
 * Opens a new account on the api stub.
 *
 * @param request - Request context of the test.
 * @returns The session token.
 */
async function newSession(request: APIRequestContext): Promise<string> {
  const begin = await request.post('/auth/passkey/register/begin', { headers: APP_BUILD });
  expect(begin.status()).toBe(200);
  const started = (await begin.json()) as { challengeId: string };
  const finish = await request.post('/auth/passkey/register/finish', {
    headers: FINISH_HEADERS,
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
  return ((await finish.json()) as { token: string }).token;
}

/**
 * The account id of a session on the api stub.
 *
 * @param request - Request context of the test.
 * @param token - The session token.
 * @returns The account id.
 */
async function accountIdOf(request: APIRequestContext, token: string): Promise<string> {
  const me = await request.get('/me', { headers: { Authorization: `Bearer ${token}` } });
  expect(me.status()).toBe(200);
  return ((await me.json()) as { id: string }).id;
}

/**
 * Lets the login passkey answer, spies on `signalUnknownCredential`, and
 * answers authenticate finish with the api's `recovery_pending` refusal.
 *
 * @param page - The page.
 */
async function answerRecoveryPending(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const signals: unknown[] = [];
    Object.assign(window, { __unknownCredentialSignals: signals });
    const pk = globalThis.PublicKeyCredential as unknown as {
      parseRequestOptionsFromJSON?: unknown;
      signalUnknownCredential?: unknown;
    };
    if (typeof pk === 'function' || (typeof pk === 'object' && pk !== null)) {
      Object.defineProperty(pk, 'parseRequestOptionsFromJSON', {
        value: undefined,
        configurable: true,
      });
      Object.defineProperty(pk, 'signalUnknownCredential', {
        value: async (options: unknown) => {
          signals.push(options);
        },
        configurable: true,
      });
    }
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: {
        create: async () => {
          throw new Error('create must not run on the login path');
        },
        get: async () => ({
          id: 'cred-new',
          type: 'public-key',
          toJSON() {
            return {
              id: 'cred-new',
              rawId: 'cred-new',
              type: 'public-key',
              response: {},
              clientExtensionResults: {},
            };
          },
        }),
      },
    });
  });
  await page.route(/\/auth\/passkey\/authenticate\/begin$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        challengeId: 'ch',
        options: { challenge: 'aa', rpId: 'localhost', userVerification: 'required' },
      }),
    });
  });
  await page.route(/\/auth\/passkey\/authenticate\/finish$/, async (route) => {
    await route.fulfill({
      status: 409,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Recovery is not finished', code: 'recovery_pending' }),
    });
  });
}

test.describe('social recovery endpoints', () => {
  test('Function: proxyAuthPasskeyRecoveryBeginPost — begin is forwarded with the build id', async ({
    request,
  }) => {
    const outdated = await request.post('/auth/passkey/recovery/begin', { data: BEGIN_BODY });
    expect(outdated.status()).toBe(403);
    expect(((await outdated.json()) as { code: string }).code).toBe('app_outdated');
    const malformed = [
      { sparkPubkey: OLD_KEY },
      { ...BEGIN_BODY, words: 'extra' },
      { ...BEGIN_BODY, sparkPubkey: `04${'a'.repeat(64)}` },
      { ...BEGIN_BODY, lookup: { ...BEGIN_BODY.lookup, signature: '3044' } },
      {
        ...BEGIN_BODY,
        lookup: { ...BEGIN_BODY.lookup, signature: LOOKUP_SIGNATURE.toUpperCase() },
      },
      { ...BEGIN_BODY, lookup: { ...BEGIN_BODY.lookup, timestamp: -1 } },
      { ...BEGIN_BODY, lookup: { ...BEGIN_BODY.lookup, timestamp: 1.5 } },
      { ...BEGIN_BODY, lookup: { ...BEGIN_BODY.lookup, extra: true } },
    ];
    for (const data of malformed) {
      const response = await request.post('/auth/passkey/recovery/begin', {
        headers: APP_BUILD,
        data,
      });
      expect(response.status(), JSON.stringify(data)).toBe(400);
      expect(await response.json()).toEqual({
        error: 'Expected a JSON body with sparkPubkey and lookup',
      });
    }
  });

  test('Function: startPasskeyRecovery — an old wallet without an account is not found', async ({
    request,
  }) => {
    // The api normalizes the key, so padding and upper case still look it up.
    for (const sparkPubkey of [OLD_KEY, ` ${OLD_KEY.toUpperCase()} `]) {
      const response = await request.post('/auth/passkey/recovery/begin', {
        headers: APP_BUILD,
        data: { ...BEGIN_BODY, sparkPubkey },
      });
      expect(response.status(), sparkPubkey).toBe(404);
      expect(await response.json()).toEqual({ error: 'Not found' });
    }
  });

  test('Function: proxyAuthPasskeyRecoveryFinishPost — finish is forwarded with the build id', async ({
    request,
  }) => {
    const outdated = await request.post('/auth/passkey/recovery/finish', {
      headers: { 'x-app-build': 'other-build' },
      data: FINISH_BODY,
    });
    expect(outdated.status()).toBe(403);
    expect(((await outdated.json()) as { code: string }).code).toBe('app_outdated');
    const malformed = [
      { challengeId: 'c'.repeat(64) },
      { ...FINISH_BODY, extra: true },
      { ...FINISH_BODY, newSparkPubkey: `04${'b'.repeat(64)}` },
      { ...FINISH_BODY, signature: { ...FINISH_BODY.signature, pubkey: 'a'.repeat(66) } },
      { ...FINISH_BODY, signature: { ...FINISH_BODY.signature, extra: true } },
    ];
    for (const data of malformed) {
      const response = await request.post('/auth/passkey/recovery/finish', {
        headers: APP_BUILD,
        data,
      });
      expect(response.status(), JSON.stringify(data)).toBe(400);
      expect(await response.json()).toEqual({
        error: 'Expected a JSON body with challengeId, credential, newSparkPubkey and signature',
      });
    }
  });

  test('Function: finishPasskeyRecovery — a finish without a begun recovery is refused', async ({
    request,
  }) => {
    const foreign = await request.post('/auth/passkey/recovery/finish', {
      headers: APP_BUILD,
      data: FINISH_BODY,
    });
    expect(foreign.status()).toBe(400);
    expect(await foreign.json()).toEqual({ error: 'Invalid origin' });
    const response = await request.post('/auth/passkey/recovery/finish', {
      headers: FINISH_HEADERS,
      data: FINISH_BODY,
    });
    expect(response.status()).toBe(400);
    expect(await response.json()).toEqual({ error: 'Unknown or expired challenge' });
  });

  test('Function: RecoveryError — begin and finish refusals carry status and text', async ({
    request,
  }) => {
    const begin = await request.post('/auth/passkey/recovery/begin', {
      headers: APP_BUILD,
      data: BEGIN_BODY,
    });
    expect(begin.status()).toBe(404);
    const finish = await request.post('/auth/passkey/recovery/finish', {
      headers: FINISH_HEADERS,
      data: FINISH_BODY,
    });
    expect(finish.status()).toBe(400);
    expect(((await finish.json()) as { error: string }).error).toBe('Unknown or expired challenge');
  });

  test('Function: proxyLnurlpayTransferPost — the address claim is forwarded to the api', async ({
    request,
  }) => {
    expect((await request.post('/lnurlpay/[pubkey]/transfer')).status()).toBe(404);
    const response = await request.post(`/lnurlpay/${NEW_KEY}/transfer`, {
      data: {
        username: 'ada',
        description: 'ada',
        from_pubkey: OLD_KEY,
        from_signature: '3044',
        to_signature: '3045',
        timestamp: 1_761_700_000,
      },
    });
    expect(response.status()).toBe(404);
    expect(await response.json()).toEqual({ error: 'Not found' });
  });

  test('Function: proxyMeRecoverySharePut — put without a session is 401', async ({ request }) => {
    expect((await request.put('/me/recovery-share')).status()).toBe(401);
    const unknown = await request.put('/me/recovery-share', {
      headers: { Authorization: 'Bearer not-a-session' },
      data: { sparkPubkey: OLD_KEY, share: 'academic acid' },
    });
    expect(unknown.status()).toBe(401);
  });

  test('Function: putRecoveryShare — only a share of 20 words for the verified wallet marks the account set up', async ({
    request,
  }) => {
    const token = await newSession(request);
    const auth = { Authorization: `Bearer ${token}` };
    for (const data of [
      { sparkPubkey: OLD_KEY, share: 'academic acid' },
      { sparkPubkey: OLD_KEY, share: SHARE_WORDS.toUpperCase() },
      { sparkPubkey: `04${'a'.repeat(64)}`, share: SHARE_WORDS },
      { sparkPubkey: OLD_KEY, share: SHARE_WORDS, extra: true },
    ]) {
      const refused = await request.put('/me/recovery-share', { headers: auth, data });
      expect(refused.status(), JSON.stringify(data)).toBe(400);
      expect(await refused.json()).toEqual({
        error: 'Expected a JSON body with sparkPubkey and a recovery share',
      });
    }
    const unconnected = await request.put('/me/recovery-share', {
      headers: auth,
      data: { sparkPubkey: OLD_KEY, share: SHARE_WORDS },
    });
    expect(unconnected.status()).toBe(409);
    expect(await unconnected.json()).toEqual({ error: 'Wallet is not connected' });
    // The stub api's own fixture route (not proxied by Next) verifies a wallet.
    const verified = await request.post('http://127.0.0.1:3001/e2e/wallet-verified', {
      headers: auth,
    });
    expect(verified.status()).toBe(200);
    const walletKey = ((await verified.json()) as { sparkPubkey: string }).sparkPubkey;
    const changed = await request.put('/me/recovery-share', {
      headers: auth,
      data: { sparkPubkey: OLD_KEY, share: SHARE_WORDS },
    });
    expect(changed.status()).toBe(409);
    expect(await changed.json()).toEqual({ error: 'Wallet changed' });
    const stored = await request.put('/me/recovery-share', {
      headers: auth,
      data: { sparkPubkey: ` ${walletKey.toUpperCase()} `, share: SHARE_WORDS },
    });
    expect(stored.status()).toBe(200);
    expect(((await stored.json()) as { socialRecoverySetUp?: boolean }).socialRecoverySetUp).toBe(
      true,
    );
    const me = await request.get('/me', { headers: auth });
    expect(((await me.json()) as { socialRecoverySetUp?: boolean }).socialRecoverySetUp).toBe(true);
  });

  test('Function: proxyMePreviousWalletsGet — list without a session is 401', async ({
    request,
  }) => {
    expect((await request.get('/me/previous-wallets')).status()).toBe(401);
  });

  test('Function: fetchPreviousWallets — a new account has no previous wallets', async ({
    request,
  }) => {
    const token = await newSession(request);
    const response = await request.get('/me/previous-wallets', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ wallets: [] });
  });

  test('Function: proxyMePreviousWalletDelete — delete without a session is 401', async ({
    request,
  }) => {
    expect((await request.delete('/me/previous-wallets/[sparkPubkey]')).status()).toBe(401);
  });

  test('Function: deletePreviousWallet — a key that is not one of the account’s previous wallets is not found', async ({
    request,
  }) => {
    const token = await newSession(request);
    const response = await request.delete(`/me/previous-wallets/${OLD_KEY}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(response.status()).toBe(404);
    expect(await response.json()).toEqual({ error: 'Not found' });
  });

  test('Function: proxyMeHeldSharesGet — list without a session is 401', async ({ request }) => {
    expect((await request.get('/me/held-shares')).status()).toBe(401);
  });

  test('Function: fetchHeldShareBoxes — a new account keeps no boxes', async ({ request }) => {
    const token = await newSession(request);
    const response = await request.get('/me/held-shares', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ boxes: [] });
  });

  test('Function: proxyMeHeldSharePut — put without a session is 401', async ({ request }) => {
    expect((await request.put('/me/held-shares/[id]')).status()).toBe(401);
  });

  test('Function: putHeldShareBox — a box is created, replaced, listed, and kept from another account', async ({
    request,
  }) => {
    const token = await newSession(request);
    const auth = { Authorization: `Bearer ${token}` };
    const id = newHeldShareBoxId();
    const first = await sealedBox('acc_any', id, HELD_CODE);
    for (const [path, data] of [
      ['/me/held-shares/NOT-HEX', { ciphertext: first.ciphertext }],
      [`/me/held-shares/${id}`, { ciphertext: 'AQID' }],
      [`/me/held-shares/${id}`, { ciphertext: `Ag${first.ciphertext.slice(2)}` }],
      [`/me/held-shares/${id}`, { ciphertext: first.ciphertext, extra: true }],
    ] as const) {
      const refused = await request.put(path, { headers: auth, data });
      expect(refused.status(), JSON.stringify(data)).toBe(400);
    }
    const created = await request.put(`/me/held-shares/${id}`, {
      headers: auth,
      data: { ciphertext: first.ciphertext },
    });
    expect(created.status()).toBe(201);
    const second = await sealedBox('acc_any', id, HELD_CODE);
    const replaced = await request.put(`/me/held-shares/${id}`, {
      headers: auth,
      data: { ciphertext: second.ciphertext },
    });
    expect(replaced.status()).toBe(200);
    const listed = await request.get('/me/held-shares', { headers: auth });
    expect(
      ((await listed.json()) as { boxes: Array<{ id: string; ciphertext: string }> }).boxes,
    ).toEqual([expect.objectContaining({ id, ciphertext: second.ciphertext })]);
    const other = await newSession(request);
    const taken = await request.put(`/me/held-shares/${id}`, {
      headers: { Authorization: `Bearer ${other}` },
      data: { ciphertext: first.ciphertext },
    });
    expect(taken.status()).toBe(409);
    expect(await taken.json()).toEqual({ error: 'Box id in use' });
    const kept = await request.get('/me/held-shares', { headers: auth });
    expect(
      ((await kept.json()) as { boxes: Array<{ id: string; ciphertext: string }> }).boxes,
    ).toEqual([expect.objectContaining({ id, ciphertext: second.ciphertext })]);
    const none = await request.get('/me/held-shares', {
      headers: { Authorization: `Bearer ${other}` },
    });
    expect(await none.json()).toEqual({ boxes: [] });
  });

  test('Function: putHeldShareBox — a box stored with its owner is listed with that owner, and a replace without one keeps it', async ({
    request,
  }) => {
    const token = await newSession(request);
    const auth = { Authorization: `Bearer ${token}` };
    const owner = await accountIdOf(request, await newSession(request));
    const id = newHeldShareBoxId();
    const box = await sealedBox('acc_any', id, HELD_CODE);
    for (const [ownerAccountId, status] of [
      [await accountIdOf(request, token), 400],
      ['acc_nobody', 404],
    ] as const) {
      const refused = await request.put(`/me/held-shares/${id}`, {
        headers: auth,
        data: { ciphertext: box.ciphertext, ownerAccountId },
      });
      expect(refused.status(), ownerAccountId).toBe(status);
    }
    const created = await request.put(`/me/held-shares/${id}`, {
      headers: auth,
      data: { ciphertext: box.ciphertext, ownerAccountId: owner },
    });
    expect(created.status()).toBe(201);
    const replaced = await request.put(`/me/held-shares/${id}`, {
      headers: auth,
      data: { ciphertext: box.ciphertext },
    });
    expect(replaced.status()).toBe(200);
    const listed = await request.get('/me/held-shares', { headers: auth });
    expect(((await listed.json()) as { boxes: unknown[] }).boxes).toEqual([
      expect.objectContaining({ id, ownerAccountId: owner }),
    ]);
  });

  test('Function: proxyMeHeldShareOwnerPut — label without a session is 401', async ({
    request,
  }) => {
    expect((await request.put('/me/held-shares/[id]/owner')).status()).toBe(401);
  });

  test('Function: labelHeldShareBox — only the label is written; the same owner again is accepted, another owner is 409, another account’s box is 404', async ({
    request,
  }) => {
    const token = await newSession(request);
    const auth = { Authorization: `Bearer ${token}` };
    const other = await newSession(request);
    const owner = await accountIdOf(request, other);
    const secondOwner = await accountIdOf(request, await newSession(request));
    const id = newHeldShareBoxId();
    const box = await sealedBox('acc_any', id, HELD_CODE);
    await request.put(`/me/held-shares/${id}`, {
      headers: auth,
      data: { ciphertext: box.ciphertext },
    });
    const before = (await (await request.get('/me/held-shares', { headers: auth })).json()) as {
      boxes: Array<{ ciphertext: string; ownerAccountId: string | null; updatedAt: string }>;
    };
    expect(before.boxes[0]?.ownerAccountId).toBeNull();
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const labelled = await request.put(`/me/held-shares/${id}/owner`, {
        headers: auth,
        data: { ownerAccountId: owner },
      });
      expect(labelled.status()).toBe(200);
      expect(await labelled.json()).toEqual({ id, ownerAccountId: owner });
    }
    const conflict = await request.put(`/me/held-shares/${id}/owner`, {
      headers: auth,
      data: { ownerAccountId: secondOwner },
    });
    expect(conflict.status()).toBe(409);
    const foreign = await request.put(`/me/held-shares/${id}/owner`, {
      headers: { Authorization: `Bearer ${other}` },
      data: { ownerAccountId: secondOwner },
    });
    expect(foreign.status()).toBe(404);
    const after = (await (await request.get('/me/held-shares', { headers: auth })).json()) as {
      boxes: unknown[];
    };
    expect(after.boxes).toEqual([
      {
        id,
        ciphertext: before.boxes[0]?.ciphertext,
        ownerAccountId: owner,
        updatedAt: before.boxes[0]?.updatedAt,
      },
    ]);
  });

  test('Function: proxyMeHeldShareDelete — delete without a session is 401', async ({
    request,
  }) => {
    expect((await request.delete('/me/held-shares/[id]')).status()).toBe(401);
  });

  test('Function: deleteHeldShareBox — a delete is idempotent and leaves another account’s box alone', async ({
    request,
  }) => {
    const token = await newSession(request);
    const other = await newSession(request);
    const id = newHeldShareBoxId();
    const box = await sealedBox('acc_any', id, HELD_CODE);
    await request.put(`/me/held-shares/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { ciphertext: box.ciphertext },
    });
    const foreign = await request.delete(`/me/held-shares/${id}`, {
      headers: { Authorization: `Bearer ${other}` },
    });
    expect(foreign.status()).toBe(204);
    const kept = await request.get('/me/held-shares', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(
      ((await kept.json()) as { boxes: Array<{ id: string; ciphertext: string }> }).boxes,
    ).toEqual([expect.objectContaining({ id, ciphertext: box.ciphertext })]);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const deleted = await request.delete(`/me/held-shares/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(deleted.status()).toBe(204);
    }
    const gone = await request.get('/me/held-shares', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(await gone.json()).toEqual({ boxes: [] });
  });
});

test('Function: RecoveryPendingError — the pending passkey is never signalled unknown', async ({
  page,
}) => {
  await answerRecoveryPending(page);
  const finished = page.waitForResponse((response) =>
    response.url().endsWith('/auth/passkey/authenticate/finish'),
  );
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  expect((await finished).status()).toBe(409);
  await expect(page.locator('p[role="alert"]')).toHaveText(
    'Your account recovery is not finished yet. Open “Recover account via Social Recovery” to finish it.',
  );
  await expect(page.getByRole('heading', { name: 'This passkey is not an account' })).toHaveCount(
    0,
  );
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { __unknownCredentialSignals: unknown[] }).__unknownCredentialSignals,
    ),
  ).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('21gifts.session'))).toBeNull();
});

test('a passkey of an unfinished recovery is offered the way to finish it', async ({ page }) => {
  await answerRecoveryPending(page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.locator('p[role="alert"]')).toHaveText(
    'Your account recovery is not finished yet. Open “Recover account via Social Recovery” to finish it.',
  );
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await page.getByRole('link', { name: 'Recover account via Social Recovery' }).click();
  await expect(page).toHaveURL(/\/recover$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Recover your account' })).toBeVisible();
});

/** Stores Ada's session and answers `/me` with her account, so `?visual=held-session` holds it back. */
async function holdAdaSession(page: Page): Promise<void> {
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
        forumLawsDismissed: true,
        hasPosted: true,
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

test('a held session on a signed-in screen offers the quiet Social Recovery link under Log in before any Log in, which opens /recover', async ({
  page,
}) => {
  await holdAdaSession(page);
  await page.goto('/welcome?visual=held-session');
  await expect(page.getByText('Welcome back, Ada')).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toHaveCount(0);
  const login = page.getByRole('button', { name: 'Log in', exact: true });
  const entry = page.getByRole('link', { name: 'Recover account via Social Recovery' });
  await expect(entry).toBeVisible();
  await expect(entry).toHaveAttribute('href', '/recover');
  await expect(entry).toHaveClass(/(^|\s)underline(\s|$)/);
  const loginBox = await login.boundingBox();
  const entryBox = await entry.boundingBox();
  if (loginBox === null || entryBox === null) {
    throw new Error('Log in and the Social Recovery link must both be laid out');
  }
  expect(entryBox.y).toBeGreaterThan(loginBox.y);
  await entry.click();
  await expect(page).toHaveURL(/\/recover$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Recover your account' })).toBeVisible();
});

test('a held session whose Log in is answered by the passkey of an unfinished recovery is offered the way to finish it', async ({
  page,
}) => {
  await answerRecoveryPending(page);
  await holdAdaSession(page);
  await page.goto('/welcome?visual=held-session');
  await expect(page.getByText('Welcome back, Ada')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Recover account via Social Recovery' })).toHaveClass(
    /(^|\s)underline(\s|$)/,
  );
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toHaveText(
    'Your account recovery is not finished yet. Open “Recover account via Social Recovery” to finish it.',
  );
  await expect(page.getByText('Welcome back, Ada')).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { __unknownCredentialSignals: unknown[] }).__unknownCredentialSignals,
    ),
  ).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('21gifts.session'))).toBe('sess-e2e');
  await page.getByRole('link', { name: 'Recover account via Social Recovery' }).click();
  await expect(page).toHaveURL(/\/recover$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Recover your account' })).toBeVisible();
});

/** A share of another member's recovery set (20 SLIP-39 words), as a holder keeps it. */
const HELD_CODE =
  '21gifts-share:v1:acc_owner:bob:body lily academic acid acne violence volume package glen escape prospect wealthy gesture venture legal already activity raspy camera easel';

/** Another share of the same set as {@link HELD_CODE} (identifier 2864), member 1. */
const HELD_CODE_2 =
  '21gifts-share:v1:acc_owner:bob:body lily academic agency domain sugar learn owner kitchen exhaust aircraft sled fused dragon froth argue traveler reunion library geology';

/** A share of another recovery set (identifier 7506), kept for Cara. */
const HELD_CARA =
  '21gifts-share:v1:acc_cara:cara:domain morning academic acid disease humidity peasant cleanup trend describe romp terminal should knit often alarm visitor tension universe peanut';

/** Seed passkey id of the fake passkey on the held-shares page: it must decode as base64url. */
const HELD_CREDENTIAL_ID = 'Y3JlZC1zZWVk';

/**
 * Opens `/settings/held-shares` and its boxes with **Open my shares** (the
 * fake passkey gives the words).
 *
 * @param page - The page.
 */
async function openHeldShares(page: Page): Promise<void> {
  await page.goto('/settings/held-shares');
  await page.getByRole('button', { name: 'Open my shares' }).click();
  await expect(page.getByRole('button', { name: 'Keep a share' })).toBeVisible();
}

/**
 * Signs in a member whose account the api route answers, with or without a
 * recovery phrase passkey.
 *
 * @param page - The page.
 * @param passkeyCredentialId - The seed passkey id, or `null` for none yet.
 */
async function signInMember(page: Page, passkeyCredentialId: string | null): Promise<void> {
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
      }),
    });
  });
}

/** Two shares of one recovery set of `@ada` (identifier 2864), as their holders show them. */
const ADA_CODES = [
  '21gifts-share:v1:acc_ada:ada:body lily academic acid acne violence volume package glen escape prospect wealthy gesture venture legal already activity raspy camera easel',
  '21gifts-share:v1:acc_ada:ada:body lily academic agency domain sugar learn owner kitchen exhaust aircraft sled fused dragon froth argue traveler reunion library geology',
] as const;

/** A share of `@ada`'s account from another setup (a share of another recovery set, identifier 7506). */
const ADA_OTHER_SET =
  '21gifts-share:v1:acc_ada:ada:domain morning academic acid disease humidity peasant cleanup trend describe romp terminal should knit often alarm visitor tension universe peanut';

/** Public BIP-39 test phrase: valid old 12 words. */
const OLD_PHRASE = 'legal winner thank year wave sausage worth useful legal winner thank yellow';

/** What `/recover` says when this build has no wallet (no Breez key in Playwright). */
const NO_WALLET = 'Recovery is not available in this version of the app.';

/**
 * Opens `/recover` signed out, optionally on a screenshot pin, and checks
 * that it shows the recovery title.
 *
 * @param page - The page.
 * @param pin - The `?visual=` pin, if any.
 */
async function openRecover(page: Page, pin?: string): Promise<void> {
  await page.goto(pin === undefined ? '/recover' : `/recover?visual=${pin}`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Recover your account' }),
  ).toBeAttached();
}

/**
 * Scans codes on `/recover` with the stubbed camera, one per camera start,
 * and presses **Scan the second code** between the first and the second.
 *
 * @param page - The page.
 * @param codes - The QR texts in turn.
 */
async function scanOnRecover(page: Page, codes: readonly string[]): Promise<void> {
  await stubCamera(page, { kind: 'qrs', texts: codes });
  await openRecover(page);
  await page.getByRole('button', { name: 'Scan two codes' }).click();
  if (codes.length > 1) {
    await page.getByRole('button', { name: 'Scan the second code' }).click();
  }
}

/**
 * Opens **Secure my account** signed in with a verified wallet, on a
 * screenshot pin that splits the fixture words, and returns the QR of the
 * person the pin shows.
 *
 * @param page - The page.
 * @param pin - `sr-share-1` or `sr-share-2`.
 * @returns The QR image of that person's code.
 */
async function openPinnedShare(
  page: Page,
  pin: 'sr-share-1' | 'sr-share-2',
): Promise<ReturnType<Page['getByRole']>> {
  await signInOwner(page, { sparkPubkey: OWNER_KEY, sparkWalletVerified: true });
  await page.goto(`/settings/social-recovery?visual=${pin}`);
  const person = pin === 'sr-share-1' ? 1 : 2;
  await expect(page.getByRole('heading', { level: 2, name: `Person ${person}` })).toBeVisible();
  const qr = page.getByRole('img', { name: `Code for person ${person}` });
  await expect(qr.locator('svg')).toBeVisible();
  return qr;
}

/**
 * Opens `/wallet` signed in without a wallet key in this build, and checks
 * that no wallet code is downloaded and no balance is shown.
 *
 * @param page - The page.
 */
async function openWalletWithoutKey(page: Page): Promise<void> {
  await signInMember(page, 'cred-seed');
  const urls: string[] = [];
  page.on('request', (req) => {
    urls.push(req.url());
  });
  await page.goto('/wallet');
  await expect(page.getByRole('heading', { name: 'Wallet' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Balance' })).toHaveCount(0);
  expect(urls.some((url) => url.endsWith('.wasm'))).toBe(false);
}

test.describe('social recovery libraries', () => {
  test('Function: Slip39Error — the same code twice is refused on /recover', async ({ page }) => {
    await stubCamera(page, { kind: 'qr', text: ADA_CODES[0] });
    await openRecover(page);
    await page.getByRole('button', { name: 'Scan two codes' }).click();
    await page.getByRole('button', { name: 'Scan the second code' }).click();
    await expect(page.locator('p[role="alert"]')).toHaveText(
      "That was the same code twice. Scan the other person's code.",
    );
  });

  test('Function: parseShare — a scanned code is read on /recover', async ({ page }) => {
    await scanOnRecover(page, [ADA_CODES[0]]);
    await expect(page.getByRole('status')).toHaveText('Code 1 of 2 scanned (@ada).');
  });

  test('Function: isRecoveryShare — a scanned code is read as a recovery share on /recover', async ({
    page,
  }) => {
    await scanOnRecover(page, [ADA_CODES[0]]);
    await page.getByRole('button', { name: 'Scan the second code' }).click();
    await expect(page.getByRole('region', { name: 'Scan code 2 of 2' })).toBeVisible();
  });

  test('Function: combineShares — two codes of one setup are combined on /recover', async ({
    page,
  }) => {
    await scanOnRecover(page, ADA_CODES);
    await expect(page.locator('p[role="alert"]')).toHaveText(NO_WALLET);
  });

  test('Function: parseShareCode — a text that is not a share code is refused on /recover', async ({
    page,
  }) => {
    await scanOnRecover(page, ['https://example.com/not-a-share']);
    await expect(page.locator('p[role="alert"]')).toHaveText('This is not a Social Recovery code.');
  });

  test('Function: phraseFromShareCodes — codes of two setups do not belong together on /recover', async ({
    page,
  }) => {
    await scanOnRecover(page, [ADA_CODES[0], ADA_OTHER_SET]);
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'These two codes do not belong together.',
    );
  });

  test('Function: derSignatureHex — /recover, where the old wallet signs its lookup, starts', async ({
    page,
  }) => {
    await openRecover(page);
    await expect(page.getByRole('button', { name: 'Scan two codes' })).toBeVisible();
  });

  test('Function: lnurlRecoverMessage — /recover, where the old wallet signs its lookup, starts', async ({
    page,
  }) => {
    await openRecover(page);
    await expect(page.getByRole('button', { name: 'Type my 12 words' })).toBeVisible();
  });

  test('Function: recoveryMessage — /recover, where the old wallet signs the recovery, starts', async ({
    page,
  }) => {
    await openRecover(page);
    await expect(page.locator('p[role="alert"]')).toHaveCount(0);
  });

  test('Function: splitRecoverySecret — the setup shows the code of person 1 from a split of the words', async ({
    page,
  }) => {
    await openPinnedShare(page, 'sr-share-1');
  });

  test('Function: splitPhrase — Start again with new codes splits the same words into a new set', async ({
    page,
  }) => {
    const qr = await openPinnedShare(page, 'sr-share-1');
    const before = await qr.innerHTML();
    await page.getByRole('button', { name: 'Start again with new codes' }).click();
    await expect.poll(() => qr.innerHTML()).not.toBe(before);
    await expect(page.getByRole('heading', { level: 2, name: 'Person 1' })).toBeVisible();
  });

  test('Function: encodeShareCode — the setup shows the code of person 2 as a QR', async ({
    page,
  }) => {
    await openPinnedShare(page, 'sr-share-2');
  });

  test('Function: loadHeldShares — the boxes are read from the api and listed by username', async ({
    page,
  }) => {
    await installFakeWebAuthn(page, true);
    await routeHeldShares(page, [
      await sealedBox('acc_e2e', 'a'.repeat(32), HELD_CARA),
      await sealedBox('acc_e2e', 'b'.repeat(32), HELD_CODE),
    ]);
    await signInMember(page, HELD_CREDENTIAL_ID);
    await openHeldShares(page);
    await expect(page.getByRole('listitem')).toHaveText(['@bob', '@cara']);
  });

  test('Function: arrangeHeldShares — the share kept last of one owner is current, also when an older box was written later', async ({
    page,
  }) => {
    /** Bob's share of the set he had before his recovery (identifier 7506). */
    const heldBefore =
      '21gifts-share:v1:acc_owner:bob:domain morning academic acid disease humidity peasant cleanup trend describe romp terminal should knit often alarm visitor tension universe peanut';
    await installFakeWebAuthn(page, true);
    await routeHeldShares(page, [
      // Kept first, but written again later (as a re-lock does).
      {
        ...(await sealedBox('acc_e2e', 'a'.repeat(32), heldBefore)),
        updatedAt: '2026-01-09T12:00:00.000Z',
      },
      await sealedBox('acc_e2e', 'b'.repeat(32), HELD_CARA),
      await sealedBox('acc_e2e', 'c'.repeat(32), HELD_CODE),
    ]);
    await signInMember(page, HELD_CREDENTIAL_ID);
    await openHeldShares(page);
    await expect(page.getByRole('listitem')).toHaveText([
      '@bobCurrent share',
      '@bobOlder share',
      '@cara',
    ]);
    await page
      .getByRole('listitem')
      .filter({ hasText: 'Current share' })
      .getByRole('button', { name: 'Show code for @bob' })
      .click();
    await expect(page.getByRole('img', { name: 'Share code' })).toBeVisible();
    await expect(page.getByText(/older share/)).toHaveCount(0);
  });

  test('Function: heldShareBoxKey — the passkey’s words open the boxes, a box of other words stays counted', async ({
    page,
  }) => {
    await installFakeWebAuthn(page, true);
    await routeHeldShares(page, [
      await sealedBox('acc_e2e', 'b'.repeat(32), HELD_CODE),
      await sealedBox('acc_e2e', 'c'.repeat(32), HELD_CARA, PREVIOUS_WORDS),
    ]);
    await signInMember(page, HELD_CREDENTIAL_ID);
    await openHeldShares(page);
    await expect(page.getByRole('listitem')).toHaveText([
      '@bob',
      '1 kept share cannot be opened with your current 12 words.',
    ]);
  });

  test('Function: openHeldShare — a box of another holder does not open', async ({ page }) => {
    await installFakeWebAuthn(page, true);
    await routeHeldShares(page, [await sealedBox('acc_other', 'b'.repeat(32), HELD_CODE)]);
    await signInMember(page, HELD_CREDENTIAL_ID);
    await openHeldShares(page);
    await expect(page.getByRole('listitem')).toHaveText([
      '1 kept share cannot be opened with your current 12 words.',
    ]);
  });

  test('Function: keepHeldShare — a scanned share is kept in a new box only the holder’s words open', async ({
    page,
  }) => {
    await stubCamera(page, { kind: 'qr', text: HELD_CODE });
    await installFakeWebAuthn(page, true);
    const held = await routeHeldShares(page);
    await signInMember(page, HELD_CREDENTIAL_ID);
    await openHeldShares(page);
    const stored = page.waitForRequest(
      (request) =>
        request.method() === 'PUT' && /\/me\/held-shares\/[0-9a-f]{32}$/.test(request.url()),
    );
    await page.getByRole('button', { name: 'Keep a share' }).click();
    await expect(page.getByRole('status')).toHaveText('You now keep a share for @bob.');
    expect(held.boxes).toHaveLength(1);
    const { id, ciphertext } = held.boxes[0] as { id: string; ciphertext: string };
    // Only the owner's account id goes beside the box; the code stays inside it.
    expect((await stored).postDataJSON()).toEqual({ ciphertext, ownerAccountId: 'acc_owner' });
    const key = await heldShareBoxKey(await fakePasskeyWords());
    expect(await openHeldShare(key, 'acc_e2e', id, ciphertext)).toBe(HELD_CODE);
    const otherKey = await heldShareBoxKey(PREVIOUS_WORDS);
    expect(await openHeldShare(otherKey, 'acc_e2e', id, ciphertext)).toBeNull();
  });

  test('Function: listenForHeldShareLabels — without the wallet’s words in tab memory no box is labelled, also after Open my shares', async ({
    page,
  }) => {
    await installFakeWebAuthn(page, true);
    await routeHeldShares(page, [
      { ...(await sealedBox('acc_e2e', 'b'.repeat(32), HELD_CODE)), ownerAccountId: null },
    ]);
    const labels: string[] = [];
    page.on('request', (request) => {
      if (request.url().endsWith('/owner')) {
        labels.push(request.url());
      }
    });
    await signInMember(page, HELD_CREDENTIAL_ID);
    // This build has no wallet, so the passkey opens the page's boxes but puts
    // no words in tab memory, and the background labelling never starts.
    await openHeldShares(page);
    await expect(page.getByRole('listitem')).toHaveCount(1);
    await expect(
      page.waitForRequest((request) => request.url().endsWith('/owner'), { timeout: 1_000 }),
    ).rejects.toThrow();
    expect(labels).toEqual([]);
  });

  test('Function: newHeldShareBoxId — a kept share gets a new 32-hex box id, not one in use', async ({
    page,
  }) => {
    await stubCamera(page, { kind: 'qr', text: HELD_CARA });
    await installFakeWebAuthn(page, true);
    const held = await routeHeldShares(page, [
      await sealedBox('acc_e2e', 'b'.repeat(32), HELD_CODE),
    ]);
    await signInMember(page, HELD_CREDENTIAL_ID);
    await openHeldShares(page);
    await page.getByRole('button', { name: 'Keep a share' }).click();
    await expect(page.getByRole('listitem')).toHaveCount(2);
    expect(held.boxes.map((box) => box.id)).toEqual([
      'b'.repeat(32),
      expect.stringMatching(/^[0-9a-f]{32}$/),
    ]);
    expect(held.boxes[1]?.id).not.toBe('b'.repeat(32));
  });

  test('Function: sealHeldShare — the box on the wire is version 1 in base64url', async ({
    page,
  }) => {
    await stubCamera(page, { kind: 'qr', text: HELD_CODE });
    await installFakeWebAuthn(page, true);
    const held = await routeHeldShares(page);
    await signInMember(page, HELD_CREDENTIAL_ID);
    await openHeldShares(page);
    await page.getByRole('button', { name: 'Keep a share' }).click();
    await expect(page.getByRole('status')).toHaveText('You now keep a share for @bob.');
    const ciphertext = held.boxes[0]?.ciphertext ?? '';
    expect(ciphertext).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(Buffer.from(ciphertext, 'base64url')[0]).toBe(1);
  });

  test('Function: appHost — without a wallet key no wallet code loads', async ({ page }) => {
    await openWalletWithoutKey(page);
  });

  test('Function: mergePrfExtension — Add recovery phrase asks the new passkey for PRF output', async ({
    page,
  }) => {
    await signInMember(page, null);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'credentials', {
        configurable: true,
        value: {
          create: async (options?: CredentialCreationOptions) => {
            const first = (
              options?.publicKey?.extensions as { prf?: { eval?: { first?: BufferSource } } }
            )?.prf?.eval?.first;
            const bytes =
              first === undefined
                ? null
                : ArrayBuffer.isView(first)
                  ? new Uint8Array(first.buffer, first.byteOffset, first.byteLength)
                  : new Uint8Array(first);
            Object.assign(window, { __prfFirst: bytes === null ? null : Array.from(bytes) });
            throw new DOMException('cancelled', 'NotAllowedError');
          },
          get: async () => {
            throw new DOMException('cancelled', 'NotAllowedError');
          },
        },
      });
    });
    await page.route(/\/auth\/passkey\/seed\/begin$/, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          challengeId: 'ch-seed',
          options: {
            challenge: 'AAEC',
            rp: { id: 'localhost', name: '21.gifts' },
            user: { id: 'AQID', name: 'ada', displayName: '21.gifts' },
            pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
            authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
          },
        }),
      });
    });
    await page.goto('/wallet/phrase');
    await page.getByRole('button', { name: 'Add recovery phrase' }).click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __prfFirst?: unknown }).__prfFirst))
      .toEqual(Array.from(createHash('sha256').update('21gifts-nostr-v1').digest()));
  });
});

/** Ada's verified wallet key. */
const OWNER_KEY = `02${'e'.repeat(64)}`;

/** Ada's owner account as `GET /me` answers it, with a recovery passkey. */
const OWNER = {
  id: 'acc_e2e',
  linkingKey: `02${'a'.repeat(62)}`,
  role: 'basis',
  name: 'Ada',
  username: 'ada',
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
  passkeyCredentialId: 'cred-seed',
};

/** Three previous wallets: a balance, an empty one, and one the explorer could not read. */
const PREVIOUS_WALLETS = [
  {
    sparkPubkey: `02${'a'.repeat(64)}`,
    sparkAddress: 'spark1old',
    replacedAt: 1_767_268_800_000,
    balanceSats: 21_000,
  },
  {
    sparkPubkey: `03${'b'.repeat(64)}`,
    sparkAddress: 'spark1older',
    replacedAt: 1_764_590_400_000,
    balanceSats: 0,
  },
  {
    sparkPubkey: `02${'c'.repeat(64)}`,
    sparkAddress: 'spark1oldest',
    replacedAt: 1_761_998_400_000,
    balanceSats: null,
  },
];

/**
 * Signs Ada in with these account fields on top of {@link OWNER}.
 *
 * @param page - The page.
 * @param extra - Account fields to set.
 */
async function signInOwner(page: Page, extra: Record<string, unknown> = {}): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('21gifts.session', 'sess-e2e');
  });
  await page.route(/\/me$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ...OWNER, ...extra }),
    });
  });
}

/**
 * Answers `GET /me/previous-wallets` with the given answers in turn; the last
 * one repeats.
 *
 * @param page - The page.
 * @param answers - Status and body of each answer.
 * @returns How many times the list was read.
 */
async function answerPreviousWallets(
  page: Page,
  answers: ReadonlyArray<{ status: number; body: unknown }>,
): Promise<() => number> {
  let reads = 0;
  await page.route(/\/me\/previous-wallets$/, async (route) => {
    const answer = answers[Math.min(reads, answers.length - 1)]!;
    reads += 1;
    await route.fulfill({
      status: answer.status,
      contentType: 'application/json',
      body: JSON.stringify(answer.body),
    });
  });
  return () => reads;
}

test.describe('social recovery on Account security', () => {
  test('Function: SecurityScreen — without a connected wallet only the kept shares open', async ({
    page,
  }) => {
    await signInOwner(page);
    const reads = await answerPreviousWallets(page, [{ status: 200, body: { wallets: [] } }]);
    await page.goto('/security');
    const row = page.getByRole('region', { name: 'Protect my account' });
    await expect(row.getByText('Available once your wallet is connected.')).toBeVisible();
    await expect(row.getByRole('link', { name: 'Secure my account' })).toHaveCount(0);
    await page
      .getByRole('region', { name: 'Help someone else' })
      .getByRole('link', { name: 'Shares I keep for others' })
      .click();
    await expect(page).toHaveURL(/\/settings\/held-shares$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Shares I keep for others' }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Back', exact: true }).click();
    await expect(page).toHaveURL(/\/security$/);
    await expect(page.getByRole('region', { name: 'Protect my account' })).toBeVisible();
    expect(reads()).toBe(0);
  });

  test('Protect my account says whether it is set up for this wallet', async ({ page }) => {
    await signInOwner(page, { sparkWalletVerified: true, socialRecoverySetUp: false });
    await answerPreviousWallets(page, [{ status: 200, body: { wallets: [] } }]);
    await page.goto('/security');
    const row = page.getByRole('region', { name: 'Protect my account' });
    await expect(
      row.getByText('Not set up yet. Two people you trust can help you get your account back.'),
    ).toBeVisible();
    await expect(row.getByRole('link', { name: 'Secure my account' })).toHaveAttribute(
      'href',
      '/settings/social-recovery',
    );
    await expect(page.locator('#previous-wallets')).toHaveCount(0);
  });

  test('Protect my account says it is set up once 21.gifts keeps the share', async ({ page }) => {
    await signInOwner(page, { sparkWalletVerified: true, socialRecoverySetUp: true });
    await answerPreviousWallets(page, [{ status: 200, body: { wallets: [] } }]);
    await page.goto('/security');
    const row = page.getByRole('region', { name: 'Protect my account' });
    await expect(row.getByText('Set up for this wallet.')).toBeVisible();
    await expect(row.getByRole('link', { name: 'Secure my account' })).toBeVisible();
  });

  test('Function: PreviousWalletsRow — every previous wallet shows its balance and one transfer link, never a remove', async ({
    page,
  }) => {
    await signInOwner(page, { sparkWalletVerified: true, socialRecoverySetUp: true });
    await fulfillSpot(page);
    await answerPreviousWallets(page, [{ status: 200, body: { wallets: PREVIOUS_WALLETS } }]);
    await page.goto('/security');
    const row = page.locator('#previous-wallets');
    await expect(row.getByText('Previous wallets', { exact: true })).toBeVisible();
    const items = row.getByRole('listitem');
    await expect(items).toHaveCount(3);
    await expect(items.nth(0)).toContainText('Replaced on Jan 1, 2026');
    await expect(items.nth(0)).toContainText("₿21'000 · $21.00");
    await expect(items.nth(1)).toContainText('Empty');
    await expect(items.nth(2)).toContainText('Balance unknown');
    const links = row.getByRole('link', { name: 'Transfer remaining balance' });
    await expect(links).toHaveCount(3);
    for (const [index, wallet] of PREVIOUS_WALLETS.entries()) {
      await expect(links.nth(index)).toHaveAttribute(
        'href',
        `/settings/previous-wallets/${wallet.sparkPubkey}`,
      );
    }
    await expect(row.getByRole('button')).toHaveCount(0);
    await expect(page.getByText(/Remove/)).toHaveCount(0);
    await expect(row).not.toContainText('spark1');
  });

  test('Function: usePreviousWallets — a failed list shows the alert, and Try again reads it again', async ({
    page,
  }) => {
    await signInOwner(page, { sparkWalletVerified: true, socialRecoverySetUp: true });
    const reads = await answerPreviousWallets(page, [
      { status: 503, body: { error: 'Wallet data is unavailable' } },
      { status: 200, body: { wallets: [PREVIOUS_WALLETS[1]] } },
    ]);
    await page.goto('/security');
    const row = page.locator('#previous-wallets');
    await expect(row.getByRole('alert')).toHaveText('Previous wallets could not be loaded.');
    await row.getByRole('button', { name: 'Try again' }).click();
    await expect(row.getByRole('listitem')).toHaveCount(1);
    await expect(row.getByRole('alert')).toHaveCount(0);
    expect(reads()).toBe(2);
  });

  test('/security#previous-wallets scrolls to the previous wallets once they loaded', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 640 });
    await signInOwner(page, { sparkWalletVerified: true, socialRecoverySetUp: true });
    await fulfillSpot(page);
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(/\/me\/previous-wallets$/, async (route) => {
      await held;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ wallets: PREVIOUS_WALLETS }),
      });
    });
    await page.goto('/security#previous-wallets');
    await expect(page.getByRole('heading', { level: 1, name: 'Account security' })).toBeVisible();
    await expect(page.locator('#previous-wallets')).toHaveCount(0);
    release();
    const row = page.locator('#previous-wallets');
    await expect(row.getByRole('listitem')).toHaveCount(3);
    // The page ends under the list, so the scroll stops before the row reaches the top.
    await expect
      .poll(() => page.locator('main [data-scrollport]').evaluate((node) => node.scrollTop))
      .toBeGreaterThan(0);
    await expect(row).toBeInViewport();
  });
});

test.describe('shares kept for others', () => {
  test('Function: HeldSharesPage — /settings/held-shares lists no shares for a new holder', async ({
    page,
  }) => {
    await installFakeWebAuthn(page, true);
    await routeHeldShares(page);
    await signInOwner(page, { passkeyCredentialId: HELD_CREDENTIAL_ID });
    await page.goto('/settings/held-shares');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Shares I keep for others' }),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Someone chose you to help restore their account. Keep their share here. Show it only to them, in person, when they ask.',
      ),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Open my shares' }).click();
    await expect(page.getByText('You keep no shares for others yet.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Keep a share' })).toBeVisible();
  });

  test('Function: HeldSharesScreen — the code of a kept share is shown for its owner, and Back returns to the list', async ({
    page,
  }) => {
    await installFakeWebAuthn(page, true);
    // Listed by owner username, not in the api's or the box ids' order.
    await routeHeldShares(page, [
      await sealedBox('acc_e2e', 'b'.repeat(32), HELD_CARA),
      await sealedBox('acc_e2e', 'c'.repeat(32), HELD_CODE),
    ]);
    await signInOwner(page, { passkeyCredentialId: HELD_CREDENTIAL_ID });
    await openHeldShares(page);
    await expect(page.getByRole('listitem')).toHaveText(['@bob', '@cara']);
    const show = page.getByRole('button', { name: 'Show code for @bob' });
    await expect(page.getByText('Show code for @bob')).toHaveCount(0);
    await show.click();
    await expect(page.getByRole('heading', { level: 2, name: 'Share of @bob' })).toBeVisible();
    await expect(
      page.getByText('Show this code only to @bob in person, so they can restore their account.'),
    ).toBeVisible();
    await expect(page.getByRole('img', { name: 'Share code' })).toBeVisible();
    await page.getByRole('link', { name: 'Back to the forum' }).click();
    await expect(page).toHaveURL(/\/settings\/held-shares$/);
    await expect(page.getByRole('listitem')).toHaveCount(2);
  });

  test("Function: useHeldShares — a share of the member's own account is refused and nothing is kept", async ({
    page,
  }) => {
    await stubCamera(page, { kind: 'qr', text: HELD_CODE.replace('acc_owner:bob', 'acc_e2e:ada') });
    await installFakeWebAuthn(page, true);
    const held = await routeHeldShares(page);
    await signInOwner(page, { passkeyCredentialId: HELD_CREDENTIAL_ID });
    await openHeldShares(page);
    await page.getByRole('button', { name: 'Keep a share' }).click();
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'This is a share of your own account. Only other people can keep it.',
    );
    expect(held.boxes).toEqual([]);
  });

  test('a second share of one setup among the holder’s boxes is refused', async ({ page }) => {
    await stubCamera(page, { kind: 'qr', text: HELD_CODE });
    await installFakeWebAuthn(page, true);
    const held = await routeHeldShares(page, [
      await sealedBox('acc_e2e', 'b'.repeat(32), HELD_CODE_2),
    ]);
    await signInOwner(page, { passkeyCredentialId: HELD_CREDENTIAL_ID });
    await openHeldShares(page);
    await page.getByRole('button', { name: 'Keep a share' }).click();
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'This account already keeps a share of this setup for @bob. One person keeps only one share of a setup.',
    );
    expect(held.boxes).toHaveLength(1);
  });

  test('a box the api does not store says so, and nothing is listed', async ({ page }) => {
    await stubCamera(page, { kind: 'qr', text: HELD_CODE });
    await installFakeWebAuthn(page, true);
    const held = await routeHeldShares(page);
    held.putStatus = 409;
    const puts: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'PUT' && request.url().includes('/me/held-shares/')) {
        puts.push(request.url());
      }
    });
    await signInOwner(page, { passkeyCredentialId: HELD_CREDENTIAL_ID });
    await openHeldShares(page);
    await page.getByRole('button', { name: 'Keep a share' }).click();
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'The share could not be kept. Try again.',
    );
    await expect(page.getByText('You keep no shares for others yet.')).toBeVisible();
    expect(puts).toHaveLength(1);
  });

  test('a share whose box was stored while the answer was lost is kept in that box on the next scan', async ({
    page,
  }) => {
    await stubCamera(page, { kind: 'qr', text: HELD_CODE });
    await installFakeWebAuthn(page, true);
    const held = await routeHeldShares(page);
    await page.route(
      /\/me\/held-shares\/[0-9a-f]{32}$/,
      async (route) => {
        const request = route.request();
        if (request.method() !== 'PUT') {
          await route.fallback();
          return;
        }
        // The api stores the box, but its answer never reaches the page.
        const id = new URL(request.url()).pathname.split('/')[3] as string;
        const { ciphertext } = request.postDataJSON() as { ciphertext: string };
        held.boxes = [...held.boxes, { id, ciphertext, updatedAt: '2026-01-07T12:00:00.000Z' }];
        await route.abort('connectionreset');
      },
      { times: 1 },
    );
    const puts: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'PUT' && request.url().includes('/me/held-shares/')) {
        puts.push(request.url());
      }
    });
    await signInOwner(page, { passkeyCredentialId: HELD_CREDENTIAL_ID });
    await openHeldShares(page);
    await page.getByRole('button', { name: 'Keep a share' }).click();
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'The share could not be kept. Try again.',
    );
    expect(held.boxes).toHaveLength(1);
    await page.getByRole('button', { name: 'Keep a share' }).click();
    await expect(page.getByRole('status')).toHaveText('You now keep a share for @bob.');
    await expect(page.getByRole('listitem')).toHaveText(['@bob']);
    expect(held.boxes).toHaveLength(1);
    expect(puts).toHaveLength(1);
  });

  test('a confirmed delete removes the box; Keep closes the confirm', async ({ page }) => {
    await installFakeWebAuthn(page, true);
    const held = await routeHeldShares(page, [
      await sealedBox('acc_e2e', 'b'.repeat(32), HELD_CODE),
    ]);
    await signInOwner(page, { passkeyCredentialId: HELD_CREDENTIAL_ID });
    await openHeldShares(page);
    await page.getByRole('button', { name: 'Delete share of @bob' }).click();
    const confirm = page.getByRole('group', {
      name: 'Delete the share of @bob? Only do this when they ask.',
    });
    await confirm.getByRole('button', { name: 'Keep' }).click();
    await expect(confirm).toBeHidden();
    await expect(page.getByRole('listitem')).toHaveCount(1);
    expect(held.boxes).toHaveLength(1);
    await page.getByRole('button', { name: 'Delete share of @bob' }).click();
    await confirm.getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByText('You keep no shares for others yet.')).toBeVisible();
    expect(held.boxes).toEqual([]);
  });

  test('boxes that do not open are only deleted after the confirm', async ({ page }) => {
    await installFakeWebAuthn(page, true);
    const held = await routeHeldShares(page, [
      await sealedBox('acc_e2e', 'b'.repeat(32), HELD_CODE),
      await sealedBox('acc_e2e', 'c'.repeat(32), HELD_CARA, PREVIOUS_WORDS),
      await sealedBox('acc_e2e', 'd'.repeat(32), HELD_CODE_2, PREVIOUS_WORDS),
    ]);
    await signInOwner(page, { passkeyCredentialId: HELD_CREDENTIAL_ID });
    await openHeldShares(page);
    await expect(
      page.getByText('2 kept shares cannot be opened with your current 12 words.'),
    ).toBeVisible();
    expect(held.boxes).toHaveLength(3);
    const deleteLocked = page.getByRole('button', {
      name: 'Delete the shares that cannot be opened',
    });
    await deleteLocked.click();
    const confirm = page.getByRole('group', { name: 'Delete the shares that cannot be opened?' });
    await expect(confirm).toBeVisible();
    expect(held.boxes).toHaveLength(3);
    await confirm.getByRole('button', { name: 'Keep' }).click();
    await expect(confirm).toBeHidden();
    await expect(
      page.getByText('2 kept shares cannot be opened with your current 12 words.'),
    ).toBeVisible();
    expect(held.boxes).toHaveLength(3);
    await deleteLocked.click();
    await confirm.getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByText(/cannot be opened/)).toHaveCount(0);
    expect(held.boxes.map((box) => box.id)).toEqual(['b'.repeat(32)]);
    await expect(page.getByRole('listitem')).toHaveText(['@bob']);
  });

  test('boxes that cannot be read show Try again, which reads them again', async ({ page }) => {
    await installFakeWebAuthn(page, true);
    const held = await routeHeldShares(page, [
      await sealedBox('acc_e2e', 'b'.repeat(32), HELD_CODE),
    ]);
    held.getStatus = 503;
    await signInOwner(page, { passkeyCredentialId: HELD_CREDENTIAL_ID });
    await page.goto('/settings/held-shares');
    await page.getByRole('button', { name: 'Open my shares' }).click();
    await expect(page.locator('p[role="alert"]')).toHaveText('Your shares could not be loaded.');
    held.getStatus = 200;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('listitem')).toHaveText(['@bob']);
  });

  test('a scanned text that is not a share is refused, and the camera stops', async ({ page }) => {
    await stubCamera(page, { kind: 'qr', text: 'https://example.com/not-a-share' });
    await installFakeWebAuthn(page, true);
    await routeHeldShares(page);
    await signInOwner(page, { passkeyCredentialId: HELD_CREDENTIAL_ID });
    await openHeldShares(page);
    await page.getByRole('button', { name: 'Keep a share' }).click();
    await expect(page.locator('p[role="alert"]')).toHaveText('This is not a Social Recovery code.');
    await expect
      .poll(() =>
        page.evaluate(
          () => (window as unknown as { __cameraStub: { live: number } }).__cameraStub.live,
        ),
      )
      .toBe(0);
  });

  test('the camera layer says how to scan, and Back returns to the list', async ({ page }) => {
    await stubCamera(page, { kind: 'blank' });
    await installFakeWebAuthn(page, true);
    await routeHeldShares(page);
    await signInOwner(page, { passkeyCredentialId: HELD_CREDENTIAL_ID });
    await openHeldShares(page);
    await page.getByRole('button', { name: 'Keep a share' }).click();
    await expect(
      page.getByRole('region', { name: 'Point the camera at the code on the other phone' }),
    ).toBeVisible();
    await expect(page.getByText('Point the camera at a Bitcoin QR code')).toHaveCount(0);
    await page.getByRole('link', { name: 'Back to the forum' }).click();
    await expect(page.getByRole('button', { name: 'Keep a share' })).toBeVisible();
    await expect(page).toHaveURL(/\/settings\/held-shares$/);
  });

  test('a blocked camera says how to allow it', async ({ page }) => {
    await stubCamera(page, { kind: 'denied' });
    await installFakeWebAuthn(page, true);
    await routeHeldShares(page);
    await signInOwner(page, { passkeyCredentialId: HELD_CREDENTIAL_ID });
    await openHeldShares(page);
    await page.getByRole('button', { name: 'Keep a share' }).click();
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'Camera access is off. Allow the camera to scan the code.',
    );
  });

  test('a device without a camera says to use a phone with one', async ({ page }) => {
    await stubCamera(page, { kind: 'none' });
    await installFakeWebAuthn(page, true);
    await routeHeldShares(page);
    await signInOwner(page, { passkeyCredentialId: HELD_CREDENTIAL_ID });
    await openHeldShares(page);
    await page.getByRole('button', { name: 'Keep a share' }).click();
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'No camera found. Use a phone with a camera to scan the code.',
    );
  });
});

test.describe('Secure my account', () => {
  /** Ada with a verified wallet and no Social Recovery yet. */
  const VERIFIED = {
    sparkPubkey: OWNER_KEY,
    sparkWalletVerified: true,
    socialRecoverySetUp: false,
  };

  /**
   * Answers `PUT /me/recovery-share` with the given statuses in turn (the
   * last one repeats); a 200 answers Ada's account set up.
   *
   * @param page - The page.
   * @param statuses - HTTP status of each answer.
   * @returns The requests received.
   */
  async function answerShareUpload(
    page: Page,
    statuses: readonly number[],
  ): Promise<Array<{ authorization: string | undefined; body: unknown }>> {
    const received: Array<{ authorization: string | undefined; body: unknown }> = [];
    await page.route(/\/me\/recovery-share$/, async (route) => {
      const request = route.request();
      received.push({
        authorization: request.headers()['authorization'],
        body: request.postDataJSON(),
      });
      const status = statuses[Math.min(received.length - 1, statuses.length - 1)]!;
      await route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify(
          status === 200
            ? { ...OWNER, ...VERIFIED, socialRecoverySetUp: true }
            : { error: status === 409 ? 'Wallet changed' : 'Social recovery is unavailable' },
        ),
      });
    });
    return received;
  }

  test('Function: SocialRecoveryPage — /settings/social-recovery explains the setup before anything is split', async ({
    page,
  }) => {
    await signInOwner(page, VERIFIED);
    await page.goto('/settings/social-recovery');
    await expect(page.getByRole('heading', { level: 1, name: 'Secure my account' })).toBeVisible();
    await expect(
      page.getByText(
        'Both people together can take over your account and your wallet at once, without you. Only choose people you trust with that.',
      ),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Both need their own 21.gifts account. They keep their part in their app while signed in.',
      ),
    ).toBeVisible();
    await expect(page.getByText(/^A new setup does not cancel/)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
    await expect(page.getByRole('img')).toHaveCount(0);
  });

  test('Function: SocialRecoveryScreen — Secure my account opens from Account security, and the arrow returns there', async ({
    page,
  }) => {
    await signInOwner(page, { ...VERIFIED, socialRecoverySetUp: true });
    await answerPreviousWallets(page, [{ status: 200, body: { wallets: [] } }]);
    await page.goto('/security');
    await page
      .getByRole('region', { name: 'Protect my account' })
      .getByRole('link', { name: 'Secure my account' })
      .click();
    await expect(page).toHaveURL(/\/settings\/social-recovery$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Secure my account' })).toBeVisible();
    await expect(page.getByText(/^A new setup does not cancel the parts/)).toBeVisible();
    await page.getByRole('link', { name: 'Back', exact: true }).click();
    await expect(page).toHaveURL(/\/security$/);
    await expect(page.getByRole('region', { name: 'Protect my account' })).toBeVisible();
  });

  test('Function: useSocialRecoverySetup — Continue without an open wallet says so, and Try again checks again', async ({
    page,
  }) => {
    await signInOwner(page, VERIFIED);
    const uploads = await answerShareUpload(page, [200]);
    await page.goto('/settings/social-recovery');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'Your wallet could not be opened. Please try again.',
    );
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'Your wallet could not be opened. Please try again.',
    );
    await expect(page.getByRole('img')).toHaveCount(0);
    expect(uploads).toHaveLength(0);
  });

  test('the codes of person 1 and person 2 differ, and the arrow steps back to the intro', async ({
    page,
  }) => {
    const first = await openPinnedShare(page, 'sr-share-1');
    await expect(
      page.getByText(
        'Ask person 1 to open 21.gifts, open Account security in the menu, choose “Shares I keep for others”, tap “Keep a share” and scan this code.',
      ),
    ).toBeVisible();
    const firstCode = await first.innerHTML();
    await page.getByRole('button', { name: 'Person 1 has scanned it' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Person 2' })).toBeVisible();
    await expect(page.getByText('Person 2 must be someone other than person 1.')).toBeVisible();
    const second = page.getByRole('img', { name: 'Code for person 2' });
    expect(await second.innerHTML()).not.toBe(firstCode);
    await page.getByRole('link', { name: 'Back to the forum' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Person 1' })).toBeVisible();
    await page.getByRole('link', { name: 'Back to the forum' }).click();
    await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
    await expect(page.getByRole('img')).toHaveCount(0);
    await expect(page).toHaveURL(/\/settings\/social-recovery\?visual=sr-share-1$/);
  });

  test('after person 2 the 21.gifts share is stored with the session, and the settings say it is set up', async ({
    page,
  }) => {
    let stored = false;
    await page.addInitScript(() => {
      localStorage.setItem('21gifts.session', 'sess-e2e');
    });
    await page.route(/\/me$/, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...OWNER, ...VERIFIED, socialRecoverySetUp: stored }),
      });
    });
    await answerPreviousWallets(page, [{ status: 200, body: { wallets: [] } }]);
    const uploads = await answerShareUpload(page, [200]);
    page.on('requestfinished', (request) => {
      if (request.method() === 'PUT' && request.url().endsWith('/me/recovery-share')) {
        stored = true;
      }
    });
    await page.goto('/settings/social-recovery?visual=sr-share-2');
    await page.getByRole('button', { name: 'Person 2 has scanned it' }).click();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Your account is secured' }),
    ).toBeVisible();
    expect(uploads).toHaveLength(1);
    expect(uploads[0]!.authorization).toBe('Bearer sess-e2e');
    const body = uploads[0]!.body as { sparkPubkey: string; share: string };
    expect(Object.keys(body).sort()).toEqual(['share', 'sparkPubkey']);
    expect(body.sparkPubkey).toBe(OWNER_KEY);
    const words = body.share.split(' ');
    expect(words).toHaveLength(20);
    expect(words.slice(2, 4)).toEqual(['academic', 'always']);
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page).toHaveURL(/\/security$/);
    await expect(
      page.getByRole('region', { name: 'Protect my account' }).getByText('Set up for this wallet.'),
    ).toBeVisible();
  });

  test('a failed upload says so, and Try again stores the same share', async ({ page }) => {
    await signInOwner(page, VERIFIED);
    const uploads = await answerShareUpload(page, [503, 200]);
    await page.goto('/settings/social-recovery?visual=sr-share-2');
    await page.getByRole('button', { name: 'Person 2 has scanned it' }).click();
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'The 21.gifts backup could not be saved.',
    );
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Your account is secured' }),
    ).toBeVisible();
    expect(uploads).toHaveLength(2);
    expect(uploads[1]!.body).toEqual(uploads[0]!.body);
  });

  test('a changed wallet stops the upload, and Try again returns to the intro', async ({
    page,
  }) => {
    await signInOwner(page, VERIFIED);
    const uploads = await answerShareUpload(page, [409]);
    await page.goto('/settings/social-recovery?visual=sr-share-2');
    await page.getByRole('button', { name: 'Person 2 has scanned it' }).click();
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'Your wallet changed during setup. Start again.',
    );
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
    expect(uploads).toHaveLength(1);
  });

  test('the pinned save error uploads the fixture share on Try again', async ({ page }) => {
    await signInOwner(page, VERIFIED);
    const uploads = await answerShareUpload(page, [200]);
    await page.goto('/settings/social-recovery?visual=sr-save-error');
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'The 21.gifts backup could not be saved.',
    );
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Your account is secured' }),
    ).toBeVisible();
    expect(uploads).toHaveLength(1);
  });

  test('words that do not open this account’s wallet stop the setup without Try again', async ({
    page,
  }) => {
    await signInOwner(page, VERIFIED);
    await page.goto('/settings/social-recovery?visual=sr-mismatch');
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'These 12 words do not open the wallet of this account. Setup stopped.',
    );
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Continue' })).toHaveCount(0);
  });

  test('the wallet check shows in place of Continue', async ({ page }) => {
    await signInOwner(page, VERIFIED);
    await page.goto('/settings/social-recovery?visual=sr-checking');
    await expect(
      page.getByRole('status').filter({ hasText: 'Checking your wallet…' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continue' })).toHaveCount(0);
  });

  test('a wallet that still syncs is a status without Try again, not an alert', async ({
    page,
  }) => {
    await signInOwner(page, VERIFIED);
    await page.goto('/settings/social-recovery?visual=sr-syncing');
    await expect(
      page.getByRole('status').filter({ hasText: 'Your wallet is still syncing.' }),
    ).toBeVisible();
    await expect(page.locator('p[role="alert"]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  });
});

test.describe('the Social Recovery prompt on the forum home', () => {
  /** The admitted grant of a member. */
  const ADMITTED = {
    status: 'admitted',
    trialUtcDate: null,
    admittedAt: 1_700_000_000_000,
    reviewedByName: 'Mod',
  };

  /**
   * Answers the forum lists with no notes.
   *
   * @param page - The page.
   */
  async function emptyForum(page: Page): Promise<void> {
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
  }

  test('Function: SocialRecoveryPromptOverlay — a grant member without Social Recovery is asked on /welcome', async ({
    page,
  }) => {
    await signInOwner(page, { hasPosted: true, socialRecoverySetUp: false, funding: ADMITTED });
    await emptyForum(page);
    await page.goto('/welcome');
    const dialog = page.getByRole('dialog', { name: 'Social Recovery for your grant' });
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByText(
        'Set up Social Recovery. From 1 January 2027, grant payouts require it. Choose two people who can help you restore your account if you lose your passkey.',
      ),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toHaveCount(0);
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.locator('#signed-in-menu').getByRole('link', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(dialog).toHaveCount(0);
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.locator('#signed-in-menu').getByRole('link', { name: 'Home' }).click();
    await expect(page).toHaveURL(/\/welcome$/);
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Secure my account' }).click();
    await expect(page).toHaveURL(/\/settings\/social-recovery$/);
  });

  test('Introduce yourself comes first, then the Social Recovery prompt', async ({ page }) => {
    await signInOwner(page, { hasPosted: false, socialRecoverySetUp: false, funding: ADMITTED });
    await emptyForum(page);
    await page.goto('/welcome');
    const introduce = page.getByRole('dialog', { name: 'Introduce yourself' });
    await expect(introduce).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Social Recovery for your grant' })).toHaveCount(
      0,
    );
    await introduce.getByRole('button', { name: 'Close' }).click();
    await expect(
      page.getByRole('dialog', { name: 'Social Recovery for your grant' }),
    ).toBeVisible();
  });

  test('Write an introduction opens the writer, and the Social Recovery prompt follows in the same visit', async ({
    page,
  }) => {
    await signInOwner(page, { hasPosted: false, socialRecoverySetUp: false, funding: ADMITTED });
    await emptyForum(page);
    await page.goto('/welcome');
    await page
      .getByRole('dialog', { name: 'Introduce yourself' })
      .getByRole('button', { name: 'Write an introduction' })
      .click();
    await expect(page.getByRole('dialog', { name: 'Introduce yourself' })).toHaveCount(0);
    const prompt = page.getByRole('dialog', { name: 'Social Recovery for your grant' });
    await expect(prompt).toBeVisible();
    await prompt.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByLabel('Your message')).toBeVisible();
  });

  test('no Social Recovery prompt once it is set up', async ({ page }) => {
    await signInOwner(page, { hasPosted: true, socialRecoverySetUp: true, funding: ADMITTED });
    await emptyForum(page);
    await page.goto('/welcome');
    await expect(page.getByRole('heading', { name: 'Welcome, Ada' })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  /** A funding object without a grant; each case below sets its status. */
  const NO_GRANT = { status: 'none', trialUtcDate: null, admittedAt: null, reviewedByName: null };

  for (const [label, funding] of [
    ['a pending application', { ...NO_GRANT, status: 'pending' }],
    ['a rejected application', { ...NO_GRANT, status: 'rejected' }],
    ['no application', NO_GRANT],
    ['no funding object (basis)', null],
  ] as const) {
    test(`no Social Recovery prompt without a grant: ${label}`, async ({ page }) => {
      await signInOwner(page, { hasPosted: true, socialRecoverySetUp: false, funding });
      await emptyForum(page);
      await page.goto('/welcome');
      await expect(page.getByRole('heading', { name: 'Welcome, Ada' })).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });
  }
});

test('the phrase screen warns that the 12 words take over the whole account', async ({ page }) => {
  await signInOwner(page);
  await page.goto('/wallet/phrase?visual=phrase');
  await expect(page.getByText('abandon').first()).toBeVisible();
  await expect(
    page.getByText(
      'Keep these 12 words secret. Whoever has them can take over your whole account, not only the wallet.',
    ),
  ).toBeVisible();
  await expect(page.getByText(/21\.gifts cannot recover/)).toHaveCount(0);
});

test.describe('Recover account via Social Recovery', () => {
  /**
   * Counts the wallet code downloads of the page.
   *
   * @param page - The page.
   * @returns How many `.wasm` files were requested so far.
   */
  function countWasm(page: Page): () => number {
    let wasm = 0;
    page.on('request', (request) => {
      if (request.url().endsWith('.wasm')) {
        wasm += 1;
      }
    });
    return () => wasm;
  }

  /**
   * Types the old words on `/recover`.
   *
   * @param page - The page.
   * @param words - The typed words.
   */
  async function typeWords(page: Page, words: string): Promise<void> {
    await page.getByRole('button', { name: 'Type my 12 words' }).click();
    await page.getByLabel('Your 12 words').fill(words);
    await page.getByRole('button', { name: 'Continue' }).click();
  }

  /**
   * Answers the next login with an unknown credential: the offered passkey is
   * not an account, so the login card shows its unknown-passkey problem view.
   *
   * @param page - The page.
   */
  async function answerUnknownPasskey(page: Page): Promise<void> {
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
              toJSON: () => ({
                id: 'cred',
                rawId: 'cred',
                type: 'public-key',
                response: {},
                clientExtensionResults: {},
              }),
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
  }

  test('Function: RecoverPage — the login card and a login problem offer the Social Recovery entry, which opens /recover', async ({
    page,
  }) => {
    await answerUnknownPasskey(page);
    await page.goto('/login');
    await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Recover account via Social Recovery' }),
    ).toHaveAttribute('href', '/recover');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(
      page.getByRole('heading', { name: 'This passkey is not an account' }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Recover account via Social Recovery' }).click();
    await expect(page).toHaveURL(/\/recover$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Recover your account' }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Back', exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('Function: RecoverScreen — /recover starts with what to have ready and the two ways in', async ({
    page,
  }) => {
    await page.goto('/recover');
    await expect(
      page.getByText('Meet the two people who keep your shares, or have your old 12 words ready.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Scan two codes' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Type my 12 words' })).toBeVisible();
    await expect(page.getByLabel('Language')).toBeVisible();
  });

  test('Function: OldWordsInput — two codes of one setup rebuild the words, and this build without a wallet says so', async ({
    page,
  }) => {
    const wasm = countWasm(page);
    await scanOnRecover(page, ADA_CODES);
    await expect(page.locator('p[role="alert"]')).toHaveText(NO_WALLET);
    await expect(page.getByRole('button', { name: 'Start over' })).toBeVisible();
    expect(wasm()).toBe(0);
  });

  test('after the first code the camera stays off until Scan the second code, so the code still in view is not read twice', async ({
    page,
  }) => {
    await stubCamera(page, { kind: 'qr', text: ADA_CODES[0] });
    await openRecover(page);
    await page.getByRole('button', { name: 'Scan two codes' }).click();
    await expect(page.getByRole('status')).toHaveText('Code 1 of 2 scanned (@ada).');
    await expect(page.getByText('Now ask the second person to show you their code.')).toBeVisible();
    await expect.poll(async () => (await cameraStats(page)).live).toBe(0);
    await page.waitForTimeout(1_500);
    expect(await cameraStats(page)).toEqual({ requests: 1, live: 0 });
    await expect(page.locator('p[role="alert"]')).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Scan code 2 of 2' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Scan the second code' }).click();
    await expect(page.getByRole('status')).toHaveText('Code 1 of 2 scanned (@ada).');
    await expect(page.getByText('Now ask the second person to show you their code.')).toHaveCount(
      0,
    );
    await expect.poll(async () => (await cameraStats(page)).requests).toBe(2);
  });

  test('a refused code stops the camera, and Try again starts it again', async ({ page }) => {
    await stubCamera(page, { kind: 'qr', text: ADA_CODES[0] });
    await openRecover(page);
    await page.getByRole('button', { name: 'Scan two codes' }).click();
    await page.getByRole('button', { name: 'Scan the second code' }).click();
    await expect(page.locator('p[role="alert"]')).toHaveText(
      "That was the same code twice. Scan the other person's code.",
    );
    const stats = (): Promise<{ requests: number; live: number }> =>
      page.evaluate(
        () =>
          (window as unknown as { __cameraStub: { requests: number; live: number } }).__cameraStub,
      );
    await expect.poll(async () => (await stats()).live).toBe(0);
    const before = (await stats()).requests;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect.poll(async () => (await stats()).requests).toBeGreaterThan(before);
  });

  test('a blocked camera says to allow it or type the words', async ({ page }) => {
    await stubCamera(page, { kind: 'denied' });
    await openRecover(page);
    await page.getByRole('button', { name: 'Scan two codes' }).click();
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'Camera access is off. Allow the camera, or type your 12 words.',
    );
  });

  test('Function: rememberOldWords — typed words start the recovery, which this build without a wallet refuses', async ({
    page,
  }) => {
    await openRecover(page);
    await typeWords(page, OLD_PHRASE);
    await expect(page.locator('p[role="alert"]')).toHaveText(NO_WALLET);
    await page.getByRole('button', { name: 'Start over' }).click();
    await expect(page.getByRole('button', { name: 'Scan two codes' })).toBeVisible();
  });

  test('typed words that are not 12 valid words are refused', async ({ page }) => {
    await openRecover(page);
    await typeWords(page, 'legal winner thank year');
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'These are not 12 valid words. Check the spelling.',
    );
  });

  test('Function: useRecoveryStore — leaving /recover and coming back resumes the recovery', async ({
    page,
  }) => {
    await answerUnknownPasskey(page);
    await page.goto('/login');
    await page.getByRole('button', { name: 'Log in' }).click();
    await page.getByRole('link', { name: 'Recover account via Social Recovery' }).click();
    await typeWords(page, OLD_PHRASE);
    await expect(page.locator('p[role="alert"]')).toHaveText(NO_WALLET);
    await page.getByRole('link', { name: 'Back', exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.getByRole('button', { name: 'Log in' }).click();
    await page.getByRole('link', { name: 'Recover account via Social Recovery' }).click();
    await expect(page.locator('p[role="alert"]')).toHaveText(NO_WALLET);
  });

  test('Function: useRecoveryFlow — the arrow steps from the words field back to the start', async ({
    page,
  }) => {
    await openRecover(page);
    await page.getByRole('button', { name: 'Type my 12 words' }).click();
    await expect(page.getByLabel('Your 12 words')).toBeVisible();
    await page.getByRole('link', { name: 'Back to the forum' }).click();
    await expect(page).toHaveURL(/\/recover$/);
    await expect(page.getByRole('button', { name: 'Scan two codes' })).toBeVisible();
  });

  test('Function: defaultRecoveryDeps — without a wallet key in this build no wallet code loads', async ({
    page,
  }) => {
    const wasm = countWasm(page);
    await openRecover(page);
    await typeWords(page, OLD_PHRASE);
    await expect(page.locator('p[role="alert"]')).toHaveText(NO_WALLET);
    expect(wasm()).toBe(0);
  });

  test('Function: openWordsWallet — without a wallet key the old wallet is never connected', async ({
    page,
  }) => {
    const wasm = countWasm(page);
    await scanOnRecover(page, ADA_CODES);
    await expect(page.locator('p[role="alert"]')).toHaveText(NO_WALLET);
    await expect(page.getByText('Opening the old wallet…')).toHaveCount(0);
    expect(wasm()).toBe(0);
  });

  test('Function: BusyLine — the pinned opening step says the old wallet opens', async ({
    page,
  }) => {
    await openRecover(page, 'recover-opening');
    await expect(page.getByRole('status')).toHaveText('Opening the old wallet…');
  });

  test('Function: openAndBegin — the pinned retry offers Try again and Start over', async ({
    page,
  }) => {
    await openRecover(page, 'recover-unavailable');
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'The address service is not reachable right now. Try again in a minute.',
    );
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.locator('p[role="alert"]')).toBeVisible();
    await page.getByRole('button', { name: 'Start over' }).click();
    await expect(page.getByRole('button', { name: 'Scan two codes' })).toBeVisible();
  });

  test('Function: resumeRecovery — the pinned closed logins offer Try again and Start over, and stay after leaving', async ({
    page,
  }) => {
    await answerUnknownPasskey(page);
    await page.goto('/login');
    await expect
      .poll(() => page.evaluate(() => sessionStorage.getItem('21gifts.viewHistory')))
      .toBe(JSON.stringify({ stack: ['/login'], cursor: 0 }));
    await page.goto('/recover?visual=recover-blocked-closed');
    await expect(page.getByRole('status')).toHaveText(
      '21.gifts is updating. Please try again a little later.',
    );
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('status')).toHaveText(
      '21.gifts is updating. Please try again a little later.',
    );
    await page.getByRole('link', { name: 'Back', exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.getByRole('button', { name: 'Log in' }).click();
    await page.getByRole('link', { name: 'Recover account via Social Recovery' }).click();
    await expect(page).toHaveURL(/\/recover$/);
    await expect(page.getByRole('status')).toHaveText(
      '21.gifts is updating. Please try again a little later.',
    );
    await page.getByRole('button', { name: 'Start over' }).click();
    await expect(page.getByRole('button', { name: 'Scan two codes' })).toBeVisible();
  });

  test('Function: createNewPasskey — the pinned found step asks for a new passkey on this phone', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.assign(window, { __created: 0 });
      Object.defineProperty(navigator, 'credentials', {
        configurable: true,
        value: {
          create: async () => {
            (window as unknown as { __created: number }).__created += 1;
            return null;
          },
          get: async () => null,
        },
      });
    });
    await openRecover(page, 'recover-found');
    await expect(
      page.getByRole('heading', { level: 2, name: 'Account @ada found.' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Create new passkey' }).click();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Account @ada found.' }),
    ).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __created: number }).__created)).toBe(
      0,
    );
  });

  test('Function: transfer — Transfer without a recovery in memory moves nothing and stays ready', async ({
    page,
  }) => {
    const calls: string[] = [];
    page.on('request', (request) => {
      if (/\/(?:auth\/passkey|lnurlpay)\//.test(request.url())) {
        calls.push(request.url());
      }
    });
    await openRecover(page, 'recover-transfer');
    const press = page.getByRole('button', { name: 'Transfer' });
    await expect(press).toBeEnabled();
    await press.click();
    await expect(page.getByRole('listitem')).toHaveText(['Account', '21.gifts address', 'Balance']);
    await expect(page.getByRole('status')).toHaveCount(0);
    await expect(page.locator('p[role="alert"]')).toHaveCount(0);
    await expect(press).toBeEnabled();
    expect(calls).toEqual([]);
  });

  test('the pinned transfer in progress lists what moves, each part with its check', async ({
    page,
  }) => {
    await openRecover(page, 'recover-transfer-progress');
    const rows = page.getByRole('listitem');
    await expect(rows).toHaveText(['Account', '21.gifts address', 'Balance']);
    await expect(rows.nth(0).getByRole('img', { name: 'done' })).toBeVisible();
    await expect(rows.nth(2).getByRole('img')).toHaveCount(0);
    await expect(page.getByRole('status')).toHaveText(
      'Confirming the move. This can take a few minutes.',
    );
    await expect(page.getByRole('button', { name: 'Transfer' })).toBeDisabled();
  });

  test('Function: finishWithoutBalance — the pinned balance error offers Move the balance later', async ({
    page,
  }) => {
    await openRecover(page, 'recover-balance-error');
    await expect(page.locator('p[role="alert"]')).toHaveText('The balance could not be moved yet.');
    await expect(page.getByRole('button', { name: 'Start over' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Move the balance later' }).click();
    await expect(page.locator('p[role="alert"]')).toBeVisible();
  });

  test('Function: resetRecovery — Start over after a transfer error shows the start', async ({
    page,
  }) => {
    await openRecover(page, 'recover-transfer-error');
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'Not everything was moved yet. Tap Transfer again to continue.',
    );
    await page.getByRole('button', { name: 'Start over' }).click();
    await expect(page.getByRole('button', { name: 'Scan two codes' })).toBeVisible();
  });

  test('an account recovered before offers Log in, which returns to the login', async ({
    page,
  }) => {
    await page.goto('/login');
    await expect
      .poll(() => page.evaluate(() => sessionStorage.getItem('21gifts.viewHistory')))
      .toBe(JSON.stringify({ stack: ['/login'], cursor: 0 }));
    await page.goto('/recover?visual=recover-done');
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'This account was already recovered. Log in with your new passkey.',
    );
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('the pinned done step with a balance left notes it and keeps the old share', async ({
    page,
  }) => {
    await openRecover(page, 'recover-complete-missing');
    await expect(
      page.getByRole('heading', { level: 2, name: 'Your account is back' }),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Some balance stayed in the previous wallet. You can move it later under Account security in the menu.',
      ),
    ).toBeVisible();
    await expect(page.getByText(/delete your old share/)).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Show new 12 words' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Secure my account' })).toHaveAttribute(
      'href',
      '/settings/social-recovery',
    );
  });

  test('the pinned done step with nothing left says the old share can be deleted', async ({
    page,
  }) => {
    await openRecover(page, 'recover-complete');
    await expect(page.getByText(/^Your two people can now delete your old share\./)).toBeVisible();
    await expect(page.getByText(/Some balance stayed/)).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Secure my account' })).toHaveAttribute(
      'href',
      '/settings/social-recovery',
    );
  });

  test('the arrow steps from the Not now warning back to the done step, on the same page', async ({
    page,
  }) => {
    await openRecover(page, 'recover-complete');
    await page.getByRole('button', { name: 'Not now' }).click();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Continue without protection?' }),
    ).toBeVisible();
    await page.getByRole('link', { name: /^Back/ }).click();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Your account is back' }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/recover/);
  });

  test('Not now warns first, and Secure my account and Continue anyway are its exits', async ({
    page,
  }) => {
    await openRecover(page, 'recover-complete');
    await page.getByRole('button', { name: 'Not now' }).click();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Continue without protection?' }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Secure my account' })).toHaveAttribute(
      'href',
      '/settings/social-recovery',
    );
    await page.getByRole('link', { name: 'Continue anyway' }).click();
    await expect(page).toHaveURL(/\/welcome$/);
  });

  test('an outdated build shows the new-version notice without Reload', async ({ page }) => {
    await openRecover(page, 'recover-blocked-outdated');
    await expect(page.getByRole('status')).toHaveText('A new version is ready');
    await expect(page.getByRole('button', { name: 'Reload' })).toHaveCount(0);
  });
});

test.describe('Transfer remaining balance', () => {
  /** The previous wallet of the page, listed on the account. */
  const PREVIOUS_KEY = PREVIOUS_WALLETS[0]!.sparkPubkey;

  test('Function: PreviousWalletPage — a key that is not one of the account’s previous wallets says so, and only the arrow leaves', async ({
    page,
  }) => {
    await signInOwner(page, { sparkWalletVerified: true, socialRecoverySetUp: true });
    await answerPreviousWallets(page, [{ status: 200, body: { wallets: [] } }]);
    await page.goto('/settings/previous-wallets/[sparkPubkey]');
    await expect(page.getByText('This previous wallet is not on your account.')).toBeVisible();
    await expect(page.locator('p[role="alert"]')).toHaveCount(0);
    // The Menu is the only button: nothing on the card to press.
    await expect(page.getByRole('main').getByRole('button')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Menu' })).toBeVisible();
    await page.getByRole('link', { name: 'Back to the forum' }).click();
    await expect(page).toHaveURL(/\/welcome$/);
  });

  test('Function: RemainingBalanceScreen — the Account security link opens the previous wallet, which asks for its words', async ({
    page,
  }) => {
    await signInOwner(page, { sparkWalletVerified: true, socialRecoverySetUp: true });
    await fulfillSpot(page);
    await answerPreviousWallets(page, [{ status: 200, body: { wallets: PREVIOUS_WALLETS } }]);
    await page.goto('/security');
    await page
      .locator('#previous-wallets')
      .getByRole('link', { name: 'Transfer remaining balance' })
      .first()
      .click();
    await expect(page).toHaveURL(new RegExp(`/settings/previous-wallets/${PREVIOUS_KEY}$`));
    await expect(
      page.getByRole('heading', { level: 1, name: 'Transfer remaining balance' }),
    ).toBeVisible();
    await expect(
      page.getByText('Scan the two codes of this wallet or type its 12 words.'),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Back', exact: true }).click();
    await expect(page).toHaveURL(/\/security$/);
  });

  test('Function: useRemainingBalance — a list that cannot be read offers Try again', async ({
    page,
  }) => {
    await signInOwner(page, { sparkWalletVerified: true, socialRecoverySetUp: true });
    const reads = await answerPreviousWallets(page, [
      { status: 503, body: { error: 'Wallet data is unavailable' } },
      { status: 200, body: { wallets: PREVIOUS_WALLETS } },
    ]);
    await page.goto(`/settings/previous-wallets/${PREVIOUS_KEY}`);
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'Previous wallets could not be loaded.',
    );
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('button', { name: 'Scan two codes' })).toBeVisible();
    expect(reads()).toBe(2);
  });

  test('Function: openPreviousWallet — typed words; without a wallet key in this build the wallet does not open', async ({
    page,
  }) => {
    await signInOwner(page, { sparkWalletVerified: true, socialRecoverySetUp: true });
    await answerPreviousWallets(page, [{ status: 200, body: { wallets: PREVIOUS_WALLETS } }]);
    await page.goto(`/settings/previous-wallets/${PREVIOUS_KEY}`);
    await page.getByRole('button', { name: 'Type my 12 words' }).click();
    await page.getByLabel('Your 12 words').fill(OLD_PHRASE);
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'Your wallet could not be opened. Please try again.',
    );
  });

  test('Function: relockHeldShares — without the wallet’s words in this tab the boxes are read and none is written', async ({
    page,
  }) => {
    await signInOwner(page, { sparkWalletVerified: true, socialRecoverySetUp: true });
    await answerPreviousWallets(page, [{ status: 200, body: { wallets: PREVIOUS_WALLETS } }]);
    const held = await routeHeldShares(page, [
      await sealedBox('acc_e2e', 'b'.repeat(32), HELD_CODE, OLD_PHRASE),
    ]);
    const before = held.boxes.map((box) => box.ciphertext);
    const calls: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/me/held-shares')) {
        calls.push(request.method());
      }
    });
    await page.goto(`/settings/previous-wallets/${PREVIOUS_KEY}`);
    await page.getByRole('button', { name: 'Type my 12 words' }).click();
    await page.getByLabel('Your 12 words').fill(OLD_PHRASE);
    const read = page.waitForResponse(
      (response) =>
        response.url().endsWith('/me/held-shares') && response.request().method() === 'GET',
    );
    await page.getByRole('button', { name: 'Continue' }).click();
    await read;
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'Your wallet could not be opened. Please try again.',
    );
    // The relock runs on its own, so give a late write time to show up.
    await expect(
      page.waitForRequest(
        (request) => request.method() === 'PUT' && request.url().includes('/me/held-shares/'),
        { timeout: 1_000 },
      ),
    ).rejects.toThrow();
    expect(calls).toEqual(['GET']);
    expect(held.boxes.map((box) => box.ciphertext)).toEqual(before);
  });

  test('Function: receiveWalletSparkAddress — Transfer on a previous wallet that is not open reads no address and says the move failed', async ({
    page,
  }) => {
    await signInOwner(page, { sparkWalletVerified: true, socialRecoverySetUp: true });
    await fulfillSpot(page);
    const urls: string[] = [];
    page.on('request', (request) => {
      urls.push(request.url());
    });
    await page.goto(`/settings/previous-wallets/${PREVIOUS_KEY}?visual=prev-balance`);
    await page.getByRole('button', { name: 'Transfer' }).click();
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'The balance could not be moved. Try again.',
    );
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    expect(urls.some((url) => url.endsWith('.wasm'))).toBe(false);
  });

  test('Function: sdkFailureReason — a move that sent nothing records no payment_failed', async ({
    page,
  }) => {
    await signInOwner(page, { sparkWalletVerified: true, socialRecoverySetUp: true });
    await fulfillSpot(page);
    const names: string[] = [];
    await page.route(/\/me\/events$/, async (route) => {
      const body = route.request().postDataJSON() as { events: Array<{ name: string }> };
      names.push(...body.events.map((event) => event.name));
      await route.fulfill({ status: 204, body: '' });
    });
    await page.goto(`/settings/previous-wallets/${PREVIOUS_KEY}?visual=prev-error`);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'The balance could not be moved. Try again.',
    );
    const flushed = page.waitForResponse((response) => response.url().endsWith('/me/events'));
    await page.evaluate(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    await flushed;
    expect(names).toContain('screen_view');
    expect(names).not.toContain('payment_failed');
  });

  test('codes of another account are refused', async ({ page }) => {
    await stubCamera(page, { kind: 'qr', text: ADA_CODES[0] });
    await signInOwner(page, { sparkWalletVerified: true, socialRecoverySetUp: true });
    await answerPreviousWallets(page, [{ status: 200, body: { wallets: PREVIOUS_WALLETS } }]);
    await page.goto(`/settings/previous-wallets/${PREVIOUS_KEY}`);
    await page.getByRole('button', { name: 'Scan two codes' }).click();
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'These codes belong to another account.',
    );
  });

  test('Function: transferRemainingBalance — the pinned error tries the move again', async ({
    page,
  }) => {
    await signInOwner(page, { sparkWalletVerified: true, socialRecoverySetUp: true });
    await fulfillSpot(page);
    await page.goto(`/settings/previous-wallets/${PREVIOUS_KEY}?visual=prev-error`);
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'The balance could not be moved. Try again.',
    );
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'The balance could not be moved. Try again.',
    );
  });

  test('Function: closePreviousWallet — removing an empty wallet asks to confirm, deletes it, and returns to the settings', async ({
    page,
  }) => {
    await signInOwner(page, { sparkWalletVerified: true, socialRecoverySetUp: true });
    await fulfillSpot(page);
    await answerPreviousWallets(page, [{ status: 200, body: { wallets: [] } }]);
    const deleted: string[] = [];
    await page.route(/\/me\/previous-wallets\/[^/]+$/, async (route) => {
      deleted.push(route.request().method());
      await route.fulfill({ status: 204, body: '' });
    });
    await page.goto('/security');
    await page.goto(`/settings/previous-wallets/${PREVIOUS_KEY}?visual=prev-empty`);
    await expect(
      page.getByText('This wallet is empty. You can remove it from your account.'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Remove previous wallet' }).click();
    const confirm = page.getByRole('group', {
      name: 'Remove this previous wallet from your account?',
    });
    await confirm.getByRole('button', { name: 'Keep' }).click();
    await expect(confirm).toHaveCount(0);
    await page.getByRole('button', { name: 'Remove previous wallet' }).click();
    await confirm.getByRole('button', { name: 'Remove' }).click();
    await expect(page).toHaveURL(/\/security$/);
    expect(deleted).toEqual(['DELETE']);
    await expect(page.locator('#previous-wallets')).toHaveCount(0);
  });

  test('a removal that fails says so and keeps the confirm', async ({ page }) => {
    await signInOwner(page, { sparkWalletVerified: true, socialRecoverySetUp: true });
    await fulfillSpot(page);
    await page.route(/\/me\/previous-wallets\/[^/]+$/, async (route) => {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Wallet data is unavailable' }),
      });
    });
    await page.goto(`/settings/previous-wallets/${PREVIOUS_KEY}?visual=prev-done`);
    await expect(page.getByRole('status')).toHaveText('Moved to your wallet.');
    await page.getByRole('button', { name: 'Remove previous wallet' }).click();
    await page
      .getByRole('group', { name: 'Remove this previous wallet from your account?' })
      .getByRole('button', { name: 'Remove' })
      .click();
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'The wallet could not be removed. Try again.',
    );
    await expect(page).toHaveURL(new RegExp(`/settings/previous-wallets/${PREVIOUS_KEY}`));
  });

  test('a removal whose answer was lost ends on the next press, which finds the wallet already removed', async ({
    page,
  }) => {
    await signInOwner(page, { sparkWalletVerified: true, socialRecoverySetUp: true });
    await fulfillSpot(page);
    await answerPreviousWallets(page, [{ status: 200, body: { wallets: [] } }]);
    const answers: number[] = [];
    await page.route(/\/me\/previous-wallets\/[^/]+$/, async (route) => {
      // The api dropped the wallet on the first press, but its answer was lost.
      const status = answers.length === 0 ? 502 : 404;
      answers.push(status);
      await route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify({ error: status === 502 ? 'Bad gateway' : 'Not found' }),
      });
    });
    await page.goto('/security');
    await page.goto(`/settings/previous-wallets/${PREVIOUS_KEY}?visual=prev-done`);
    await page.getByRole('button', { name: 'Remove previous wallet' }).click();
    const confirm = page.getByRole('group', {
      name: 'Remove this previous wallet from your account?',
    });
    await confirm.getByRole('button', { name: 'Remove' }).click();
    await expect(page.locator('p[role="alert"]')).toHaveText(
      'The wallet could not be removed. Try again.',
    );
    await confirm.getByRole('button', { name: 'Remove' }).click();
    await expect(page).toHaveURL(/\/security$/);
    expect(answers).toEqual([502, 404]);
  });
});

// Read-only, so it also runs against the running systems (CONTRIBUTING.md, Live check).
//
// Nobody signs in here: these tests see that every page for members answers and asks for the login, and that the api
// refuses the data of members. What a page shows after the login is covered by the suite only.
import { expect, test, topic } from '../fixtures/environment';

/** An id no member and no note has. */
const NOBODY = '00000000-0000-4000-8000-000000000000';

/** Every page behind the login, by the first part of its address. */
const PAGES = {
  Forum: [
    '/messages',
    `/messages/${NOBODY}/author`,
    `/messages/${NOBODY}/repayment-list`,
    `/members/${NOBODY}`,
    `/members/${NOBODY}/verify`,
    '/notifications',
    '/shops',
    '/trust-chain',
    '/contact',
  ],
  Account: [
    '/profile',
    '/security',
    '/settings',
    '/settings/held-shares',
    '/settings/social-recovery',
    `/settings/previous-wallets/02${'0'.repeat(64)}`,
    '/setup/name',
    '/setup/rules',
    '/setup/username',
  ],
  Wallet: ['/wallet', '/wallet/payment', '/wallet/phrase', '/loans/repay', '/pos', '/pos/amount'],
  Grants: [
    '/grants',
    '/grants/apply',
    '/grants/goals',
    '/grants/applications',
    `/grants/applications/${NOBODY}`,
    '/grants/payments/amounts',
    '/grants/payments/comment',
    '/grants/payments/moderators',
    '/profile/apply',
  ],
  Moderation: [
    '/moderate',
    '/moderate/applications',
    `/moderate/applications/${NOBODY}`,
    '/moderate/group',
    '/moderate/handbook',
    '/moderate/hidden',
    '/moderate/payouts',
    '/moderate/proposals',
    '/moderate/shops',
  ],
} as const;

for (const [name, paths] of Object.entries(PAGES))
  test(
    `every page of the part "${name}" answers`,
    topic('Members', 'Pages', `${name} pages answer`),
    async ({ request }) => {
      for (const path of paths) {
        const response = await request.get(path);
        expect(response.status(), path).toBe(200);
        expect((await response.text()).includes('<html lang="en"'), `page of ${path}`).toBe(true);
      }
    },
  );

// one page of each part: all of them stand behind the same gate
const GATED = [
  { path: '/messages', label: 'Forum asks for the login' },
  { path: '/settings', label: 'Account asks for the login' },
  { path: '/wallet', label: 'Wallet asks for the login' },
  { path: '/grants', label: 'Grants ask for the login' },
  { path: '/moderate', label: 'Moderation asks for the login' },
] as const;

for (const { path, label } of GATED)
  test(
    `a visitor without an account is sent from ${path} to the login and back after it`,
    topic('Members', 'Login', label),
    async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(`/login?next=${encodeURIComponent(path)}`);
      await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
      await page.waitForLoadState('networkidle');
    },
  );

test(
  'the api refuses the data of members without the login',
  topic('Members', 'Data', 'Data of members stays closed'),
  async ({ request }) => {
    for (const path of [
      '/conversations',
      '/forum/messages',
      '/forum/notifications',
      '/funding/applications',
      '/me/loans',
      '/trust/graph',
    ])
      expect((await request.get(path)).status(), path).toBe(401);
  },
);

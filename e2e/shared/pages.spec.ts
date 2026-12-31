// Read-only, so it also runs against the running systems (CONTRIBUTING.md, Live check).
import { consoleErrors, expect, test, topic } from '../fixtures/environment';

const INFORMATION = [
  { path: '/legal', heading: 'Legal Notice', label: 'Legal notice opens' },
  { path: '/terms', heading: 'Terms of Use', label: 'Terms of use open' },
  { path: '/rules', heading: 'Living room rules', label: 'Living room rules open' },
  { path: '/donate', heading: 'Help someone', label: 'Page on how to donate opens' },
] as const;

for (const { path, heading, label } of INFORMATION) {
  test(
    `the page "${heading}" renders without a console error`,
    topic('Pages', 'Information', label),
    async ({ page }) => {
      const errors = consoleErrors(page);
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(errors).toEqual([]);
    },
  );
}

test(
  'an unknown address says that the page does not exist',
  topic('Pages', 'Unknown addresses', 'Unknown page says so'),
  async ({ page }) => {
    const response = await page.goto('/no-such-page');
    expect(response?.status()).toBe(404);
    await expect(page.getByText('This page does not exist.')).toBeVisible();
    await page.waitForLoadState('networkidle');
  },
);

// Two public pages of a note. Which notes have an external author or a loan depends on the data, and both name people, so
// they are opened for an id no note has: the frame of the page is seen, its content by the suite.
const NO_NOTE = '/messages/00000000-0000-4000-8000-000000000000';

test(
  'the page of an external author opens',
  topic('Pages', 'Unknown addresses', 'Page of an external author opens'),
  async ({ page }) => {
    await page.goto(`${NO_NOTE}/author`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Profile', exact: true }),
    ).toBeVisible();
    await expect(page.getByText('External', { exact: true })).toBeVisible();
    await page.waitForLoadState('networkidle');
  },
);

test(
  'the page of a repayment list opens',
  topic('Pages', 'Unknown addresses', 'Page of a repayment list opens'),
  async ({ page }) => {
    await page.goto(`${NO_NOTE}/repayment-list`);
    await expect(page.getByRole('link', { name: 'Back to the forum' })).toBeVisible();
    await page.waitForLoadState('networkidle');
  },
);

// a real view address opens the profile of a member, so only one that cannot exist is opened
test(
  'an unknown view address shows no profile',
  topic('Pages', 'Unknown addresses', 'Unknown profile says so'),
  async ({ page }) => {
    await page.goto(`/view/${'0'.repeat(64)}`);
    await expect(page.getByText('This profile could not be found.')).toBeVisible();
    await page.waitForLoadState('networkidle');
  },
);

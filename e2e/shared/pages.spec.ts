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

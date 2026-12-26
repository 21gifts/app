// Read-only, so it also runs against the running systems (CONTRIBUTING.md, Live check).
import { expect, test, topic } from '../fixtures/environment';

test(
  'a visitor without an account sees the statistics',
  topic('Figures', 'Statistics', 'Statistics show people and shops'),
  async ({ page }) => {
    await page.goto('/statistics');
    await expect(page.getByRole('heading', { name: 'Statistics' })).toBeVisible();
    await expect(page.getByText('People by UTC day')).toBeVisible();
    await expect(page.getByText('Shops by UTC day')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Log in' })).toBeVisible();
    await page.waitForLoadState('networkidle');
  },
);

test(
  'the donation totals are shown',
  topic('Figures', 'Donations', 'Donations over time are shown'),
  async ({ page }) => {
    await page.goto('/stats');
    await expect(page.getByRole('heading', { level: 1, name: 'Donations' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Posts' })).toBeVisible();
    await page.waitForLoadState('networkidle');
  },
);

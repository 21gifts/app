// Read-only, so it also runs against the running systems (CONTRIBUTING.md, Live check).
//
// Posts and habits belong to members: a test counts them and compares or prints no name and no text of them.
import { expect, test, topic } from '../fixtures/environment';

test(
  'a visitor without an account reads the living room',
  topic('Community', 'Living room', 'Posts are shown to visitors'),
  async ({ page }) => {
    await page.goto('/welcome');
    await expect(page.getByRole('heading', { level: 1, name: 'Welcome' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Log in' })).toBeVisible();
    await expect(page.locator('main li')).not.toHaveCount(0);
    await page.waitForLoadState('networkidle');
  },
);

test(
  'a visitor without an account sees the habits',
  topic('Community', 'Habits', 'Habits are shown to visitors'),
  async ({ page }) => {
    await page.goto('/habit-tracker');
    await expect(page.getByRole('heading', { name: 'Habit-Tracker' })).toBeVisible();
    await expect(page.getByRole('article')).not.toHaveCount(0);
    await page.waitForLoadState('networkidle');
  },
);

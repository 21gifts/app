// Read-only, so it also runs against the running systems (CONTRIBUTING.md, Live check).
//
// Posts and habits belong to members: a test counts them and compares or prints no name and no text of them. Both lists
// must hold something: on a system in use an empty one means that the posts or the habits do not arrive.
import { expect, test, topic } from '../fixtures/environment';

test(
  'a visitor without an account reads the living room',
  topic('Community', 'Living room', 'Posts are shown to visitors'),
  async ({ page }) => {
    await page.goto('/welcome');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Welcome', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Log in', exact: true })).toBeVisible();
    await expect(page.locator('main li')).not.toHaveCount(0);
    await page.waitForLoadState('networkidle');
  },
);

test(
  'another view of the living room asks a visitor to log in',
  topic('Community', 'Living room', 'Other views ask for the login'),
  async ({ page }) => {
    await page.goto('/welcome');
    await page.getByRole('combobox', { name: 'Forum view' }).click();
    await page.getByRole('option', { name: 'Most popular', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Log in with your device' })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/login');
    await page.waitForLoadState('networkidle');
  },
);

test(
  'a visitor without an account sees the habits',
  topic('Community', 'Habits', 'Habits are shown to visitors'),
  async ({ page }) => {
    await page.goto('/habit-tracker');
    // exact and by its level: a habit is a heading too, and a failed assertion must not find one of them
    await expect(
      page.getByRole('heading', { level: 1, name: 'Habit-Tracker', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('article')).not.toHaveCount(0);
    await page.waitForLoadState('networkidle');
  },
);

// Read-only, so it also runs against the running systems (CONTRIBUTING.md, Live check).
import { consoleErrors, expect, test, topic } from '../fixtures/environment';

test(
  'the landing page renders without a console error',
  topic('Start', 'Home page', 'Home page opens without an error'),
  async ({ page }) => {
    const errors = consoleErrors(page);
    await page.goto('/');
    await expect(
      page.getByRole('heading', { level: 1, name: /Help people.*with Bitcoin/i }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: '21.gifts' }).first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(errors).toEqual([]);
  },
);

test(
  'the landing page lists the public shops',
  topic('Start', 'Home page', 'Home page lists the shops'),
  async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Table' }).click();
    await expect(page.locator('#shops tbody tr')).not.toHaveCount(0);
    await page.waitForLoadState('networkidle');
  },
);

test(
  'the login page renders without a console error',
  topic('Start', 'Login', 'Login page opens without an error'),
  async ({ page }) => {
    const errors = consoleErrors(page);
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Log in with your device' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(errors).toEqual([]);
  },
);

test('the handbook opens', topic('Start', 'Handbook', 'Handbook opens'), async ({ page }) => {
  await page.goto('/handbook');
  await expect(page.getByRole('heading', { name: 'Handbook' }).first()).toBeVisible();
  await page.waitForLoadState('networkidle');
});

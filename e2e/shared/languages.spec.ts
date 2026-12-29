// Read-only, so it also runs against the running systems (CONTRIBUTING.md, Live check).
import { expect, test, topic } from '../fixtures/environment';

const LANGUAGES = [
  { locale: 'en', language: 'English', about: 'What 21.gifts stands for' },
  { locale: 'de', language: 'German', about: 'Wofür 21.gifts steht' },
  { locale: 'es', language: 'Spanish', about: 'Lo que representa 21.gifts' },
  { locale: 'fil', language: 'Filipino', about: 'Ang pinaninindigan ng 21.gifts' },
] as const;
const PAGES = ['', '/about', '/donate', '/rules'] as const;

test(
  'a visitor changes the language of a page',
  topic('Languages', 'Shown page', 'Language can be changed'),
  async ({ page }) => {
    await page.goto('/en/about');
    const german = page.getByRole('option', { name: 'Deutsch' });
    // the control stands in the page before its program runs, and a click before that opens nothing
    await expect(async () => {
      if (!(await german.isVisible()))
        await page.getByRole('combobox', { name: 'Language' }).click();
      await expect(german).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 15_000 });
    await german.click();
    await page.waitForURL('**/de/about');
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    await expect(page.getByRole('heading', { level: 1, name: LANGUAGES[1].about })).toBeVisible();
    await page.waitForLoadState('networkidle');
  },
);

for (const { locale, language, about } of LANGUAGES) {
  test(
    `the page about 21.gifts is in ${language}`,
    topic('Languages', 'Shown page', `${language} page shows its own words`),
    async ({ page }) => {
      await page.goto(`/${locale}/about`);
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect(page.getByRole('heading', { level: 1, name: about })).toBeVisible();
      await page.waitForLoadState('networkidle');
    },
  );

  test(
    `every public page answers in ${language}`,
    topic('Languages', 'All public pages', `${language} pages answer`),
    async ({ request }) => {
      for (const path of PAGES) {
        const response = await request.get(`/${locale}${path}`);
        expect(response.status(), path).toBe(200);
        const html = await response.text();
        expect(html.includes(`<html lang="${locale}"`), `language of ${path}`).toBe(true);
        expect(
          html.includes(`rel="canonical" href="https://21.gifts/${locale}${path}"`),
          `canonical address of ${path}`,
        ).toBe(true);
      }
    },
  );
}

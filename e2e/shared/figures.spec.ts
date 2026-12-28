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

test(
  'the donations of one day are shown',
  topic('Figures', 'Donations', 'Donations of one day are shown'),
  async ({ page }) => {
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    await page.goto(`/stats/${yesterday}`);
    await expect(
      page.getByRole('heading', { level: 1, name: `Donations on ${yesterday}` }),
    ).toBeVisible();
    // the total of the day, also on a day without a donation
    await expect(page.getByText(/^\S+ donations? · ₿/)).toBeVisible();
    await page.waitForLoadState('networkidle');
  },
);

test(
  'a visitor chooses the currency of the donation totals and of the charts',
  topic('Figures', 'Donations', 'Currency of the donations can be chosen'),
  async ({ page }) => {
    const answer = page.waitForResponse('**/gifts/stats');
    await page.goto('/stats');
    const stats = (await (await answer).json()) as Record<string, unknown>;
    const currency = page.getByRole('group', { name: 'Fiat currency' });
    const total = page
      .locator('dl > div')
      .filter({ has: page.getByText('Total spent', { exact: true }) });
    for (const { code, key, prefix } of [
      { code: 'CHF', key: 'totalChf', prefix: 'CHF ' },
      { code: 'EUR', key: 'totalEur', prefix: 'EUR ' },
      { code: 'PHP', key: 'totalPhp', prefix: '₱' },
      { code: 'USD', key: 'totalUsd', prefix: '$' },
    ]) {
      const choice = currency.getByRole('button', { name: code });
      await choice.click();
      await expect(choice).toHaveAttribute('aria-pressed', 'true');
      // a total without an exchange rate is a dash
      await expect(total).toContainText(stats[key] === null ? '—' : prefix);
    }
    if (stats['giftCount'] === 0) {
      await expect(page.getByText('No donations recorded yet.')).toBeVisible();
    } else {
      for (const { scale, chart } of [
        { scale: 'Over time scale', chart: 'Spend over time in' },
        { scale: 'By month bar scale', chart: 'Spend by month in' },
      ]) {
        await expect(page.getByLabel(`${chart} ₿`, { exact: true })).toBeVisible();
        await page.getByRole('group', { name: scale }).getByRole('button', { name: 'USD' }).click();
        await expect(page.getByLabel(`${chart} USD`, { exact: true })).toBeVisible();
      }
    }
    await page.waitForLoadState('networkidle');
  },
);

test(
  'a visitor chooses another day of the donations',
  topic('Figures', 'Donations', 'Another day can be chosen'),
  async ({ page }) => {
    const [yesterday, before] = [1, 2].map((days) =>
      new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10),
    ) as [string, string];
    await page.goto(`/stats/${yesterday}`);
    // the total shows that the page is ready for the choice
    await expect(page.getByText(/^\S+ donations? · ₿/)).toBeVisible();
    await page.getByLabel('UTC day').fill(before);
    await expect(
      page.getByRole('heading', { level: 1, name: `Donations on ${before}` }),
    ).toBeVisible();
    await expect(page.getByText(/^\S+ donations? · ₿/)).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(`/stats/${before}`);
    await page.waitForLoadState('networkidle');
  },
);

// Read without a browser: the figures of the page take the api about ten seconds each time, too much work for a check
// that repeats every few minutes. The suite checks the charts.
test(
  'the page on the use of the wallet answers',
  topic('Figures', 'Wallets', 'Page on the wallet use answers'),
  async ({ request }) => {
    const response = await request.get('/stats/wallet');
    expect(response.status()).toBe(200);
    expect(/<h1\b[^>]*>Wallet usage</.test(await response.text()), 'heading').toBe(true);
  },
);

// the fund is an account of 21.gifts itself, no member
test(
  'the public page of the fund shows its totals',
  topic('Figures', 'Fund', 'Fund shows its totals'),
  async ({ page }) => {
    await page.goto('/fonds/tondo-fond');
    await expect(page.getByRole('heading', { name: 'Top up this Fond' })).toBeVisible();
    for (const total of ['Received', 'Paid out', 'Balance'])
      await expect(page.getByText(total, { exact: true })).toBeVisible();
    await page.waitForLoadState('networkidle');
  },
);

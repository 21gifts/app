// Read-only, so it also runs against the running systems (CONTRIBUTING.md, Live check).
import { expect, test, topic } from '../fixtures/environment';

/** The currencies a visitor chooses from, with the names of the api for a total and for one donation. */
const CURRENCIES = [
  { code: 'CHF', total: 'totalChf', amount: 'amountChf', prefix: 'CHF ' },
  { code: 'EUR', total: 'totalEur', amount: 'amountEur', prefix: 'EUR ' },
  { code: 'PHP', total: 'totalPhp', amount: 'amountPhp', prefix: '₱' },
  { code: 'USD', total: 'totalUsd', amount: 'amountUsd', prefix: '$' },
] as const;

/** A figure of the api as a page shows it to a visitor who chose no number format: 1425.00 is 1'425.00. */
const shown = (figure: unknown): string => String(figure).replace(/\B(?=(\d{3})+(?!\d))/g, "'");

/** An amount of the api with its currency; an amount without an exchange rate is a dash. */
const shownAmount = (amount: unknown, prefix: string): string =>
  amount === null ? '—' : `${prefix}${shown(amount)}`;

/** The addresses the page of the fund accepts, as in src/lib/bitcoin-address.ts: a shared test imports no app code. */
const BITCOIN_ADDRESS =
  /^(?:bc1q[02-9ac-hj-np-z]{38}|bc1[qp][02-9ac-hj-np-z]{58}|[13][1-9A-HJ-NP-Za-km-z]{25,33})$/;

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
    for (const { code, total: key, prefix } of CURRENCIES) {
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

// The table names who received a donation: only its rows are counted, and the amounts are compared as yes or no.
test(
  'a visitor chooses the currency of the donations of one day',
  topic('Figures', 'Donations', 'Currency of one day can be chosen'),
  async ({ page, request }) => {
    const { lastPaidAt } = (await (await request.get('/gifts/stats')).json()) as {
      lastPaidAt: string | null;
    };
    // the day of the last donation; the stand-in names none and has one donation on this day
    const day = (lastPaidAt ?? '2026-06-01').slice(0, 10);
    const answer = page.waitForResponse(
      (response) => new URL(response.url()).pathname === '/gifts',
    );
    await page.goto(`/stats/${day}`);
    const payload = (await (await answer).json()) as Record<string, unknown> & {
      gifts: Record<string, unknown>[];
    };
    const { gifts } = payload;
    const total = page.getByText(/^\S+ donations? · ₿/);
    const table = page.getByRole('table', { name: `Donations on ${day}` });
    const rows = table.locator('tbody tr');
    await expect(table).toHaveCount(gifts.length === 0 ? 0 : 1);
    await expect(rows).toHaveCount(gifts.length);
    if (gifts.length === 0)
      await expect(page.getByText('No donations recorded on this day.')).toBeVisible();
    for (const { code, total: totalKey, amount, prefix } of CURRENCIES) {
      const choice = page
        .getByRole('group', { name: 'Fiat currency' })
        .getByRole('button', { name: code });
      await choice.click();
      await expect(choice).toHaveAttribute('aria-pressed', 'true');
      await expect(total).toHaveText(
        `${shown(payload['giftCount'])} ${payload['giftCount'] === 1 ? 'donation' : 'donations'} · ` +
          `₿${shown(payload['totalSats'])} · ${shownAmount(payload[totalKey], prefix)}`,
      );
      if (gifts.length > 0) {
        await expect(table.getByRole('columnheader').nth(3)).toHaveText(code);
        // one cell for each donation, in the order of the api: a missing cell makes the lists unequal
        for (const { column, cell, figures } of [
          { column: '₿', cell: 3, figures: gifts.map((gift) => `₿${shown(gift['amountSats'])}`) },
          {
            column: code,
            cell: 4,
            figures: gifts.map((gift) => shownAmount(gift[amount], prefix)),
          },
        ]) {
          const cells = await rows.locator(`td:nth-child(${cell})`).allTextContents();
          expect(
            JSON.stringify(cells) === JSON.stringify(figures),
            `amounts in ${column} are those of the api`,
          ).toBe(true);
        }
      }
    }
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
    // the totals come before the payments, whose rows say Received as well
    for (const total of ['Received', 'Paid out', 'Balance'])
      await expect(page.getByText(total, { exact: true }).first()).toBeVisible();
    await page.waitForLoadState('networkidle');
  },
);

test(
  'a visitor chooses how to top up the fund',
  topic('Figures', 'Fund', 'Way to top up the fund can be chosen'),
  async ({ page }) => {
    const answer = page.waitForResponse('**/fonds/tondo-fond/summary');
    await page.goto('/fonds/tondo-fond');
    // the api may leave the address out, which means the same as null
    const { onchainAddress = null } = (await (await answer).json()) as {
      onchainAddress?: string | null;
    };
    await expect(page.getByRole('heading', { name: 'Top up this Fond' })).toBeVisible();
    const method = page.getByRole('group', { name: 'Deposit method' });
    // without a Bitcoin address of its own the fund takes instant payments only
    const onchain = onchainAddress !== null && BITCOIN_ADDRESS.test(onchainAddress);
    await expect(method).toHaveCount(onchain ? 1 : 0);
    if (onchain) {
      const code = page.getByLabel('Bitcoin address QR code');
      await expect(code).toBeHidden();
      await method.getByRole('button', { name: 'On-chain deposit' }).click();
      await expect(code).toBeVisible();
      await method.getByRole('button', { name: 'Instant payment' }).click();
      await expect(code).toBeHidden();
    }
    await page.waitForLoadState('networkidle');
  },
);

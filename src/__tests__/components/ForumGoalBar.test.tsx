import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ForumGoalBar } from '@/components/ForumGoalBar';
import { renderWithLocale } from '@/__tests__/render-with-locale';
import type { FiatRateDay } from '@/lib/stats-money';

const RATE_DAY: FiatRateDay = {
  sats: 100_000_000,
  usd: '100000.00',
  chf: '80000.00',
  eur: '90000.00',
  php: '5600000.00',
};

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ForumGoalBar', () => {
  it('renders nothing when goalSats is 0 or negative', () => {
    const { rerender } = renderWithLocale(<ForumGoalBar sats={21000} goalSats={0} />);
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByText('0%')).toBeNull();
    rerender(<ForumGoalBar sats={21000} goalSats={-1} />);
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('shows 0% with an empty track and no overflow fill', () => {
    const { container } = renderWithLocale(<ForumGoalBar sats={0} goalSats={21000} />);
    expect(screen.getByText('Ask')).toBeTruthy();
    expect(screen.getByText("₿21'000")).toBeTruthy();
    expect(screen.getByText('0%')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Goal progress 0 percent' })).toBeTruthy();
    expect(container.querySelector('[class*="fill-app-success"]')).toBeNull();
    expect(container.querySelector('[class*="fill-app-accent"]')).toBeNull();
    expect(screen.getByRole('img').querySelector('[style]')).toBeNull();
    expect(screen.getByRole('img').getAttribute('style')).toBeNull();
  });

  it('shows 100% with orange fill and no overflow fill', () => {
    const { container } = renderWithLocale(<ForumGoalBar sats={21000} goalSats={21000} />);
    expect(screen.getByText('100%')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Goal progress 100 percent' })).toBeTruthy();
    expect(container.querySelector('[class*="fill-app-accent"]')).not.toBeNull();
    expect(container.querySelector('[class*="fill-app-success"]')).toBeNull();
    expect(screen.getByRole('img').querySelector('[style]')).toBeNull();
  });

  it('keeps a floored 100% label orange with no green sliver', () => {
    const { container } = renderWithLocale(<ForumGoalBar sats={21001} goalSats={21000} />);
    expect(screen.getByText('100%')).toBeTruthy();
    expect(container.querySelector('[class*="fill-app-success"]')).toBeNull();
  });

  it('shows the spot fiat on a legacy ask when no USD snapshot is stored', () => {
    renderWithLocale(<ForumGoalBar sats={23100} goalSats={21000} rateDay={RATE_DAY} />);
    expect(screen.getByText('Ask')).toBeTruthy();
    expect(screen.getByText("₿21'000")).toBeTruthy();
    expect(screen.getByText('$21.00')).toBeTruthy();
    expect(screen.getByText('110%')).toBeTruthy();
  });

  it('shows bitcoin and the viewer snapshot on a BTC ask without a second defined fiat', () => {
    renderWithLocale(
      <ForumGoalBar
        sats={23100}
        goalSats={21000}
        goalCurrency="BTC"
        goalAmountUsd="21.00"
        rateDay={RATE_DAY}
      />,
    );
    expect(screen.getByText('Ask')).toBeTruthy();
    expect(screen.getByText("₿21'000")).toBeTruthy();
    expect(screen.getByText('$21.00')).toBeTruthy();
    expect(screen.queryByText('CHF')).toBeNull();
    expect(screen.queryByText(/EUR|PHP/)).toBeNull();
  });

  it('shows the defined USD amount and fiat percent, not the snapshot or sats percent', () => {
    renderWithLocale(
      <ForumGoalBar
        sats={21000}
        goalSats={21000}
        goalCurrency="USD"
        goalAmount="200"
        goalAmountUsd="1.99"
        amountUsd="100.00"
      />,
    );
    expect(screen.getByText('$200.00')).toBeTruthy();
    expect(screen.getByText("₿21'000")).toBeTruthy();
    expect(screen.queryByText('$1.99')).toBeNull();
    expect(screen.getByText('50%')).toBeTruthy();
    expect(screen.queryByText('100%')).toBeNull();
  });

  it('shows PHP defined amount, bitcoin, and the USD snapshot', () => {
    renderWithLocale(
      <ForumGoalBar
        sats={0}
        goalSats={21000}
        goalCurrency="PHP"
        goalAmount="10.125"
        goalAmountUsd="1.00"
      />,
    );
    expect(screen.getByText('₱10.125')).toBeTruthy();
    expect(screen.getByText("₿21'000")).toBeTruthy();
    expect(screen.getByText('$1.00')).toBeTruthy();
  });

  it('leaves a missing USD snapshot off a posted PHP ask', () => {
    renderWithLocale(
      <ForumGoalBar
        sats={0}
        goalSats={21000}
        rateDay={RATE_DAY}
        goalCurrency="PHP"
        goalAmount="10.125"
        goalAmountUsd={null}
      />,
    );
    expect(screen.getByText('₱10.125')).toBeTruthy();
    expect(screen.getByText("₿21'000")).toBeTruthy();
    expect(screen.queryByText('$21.00')).toBeNull();
  });

  it('shows 0% when the defined amount is zero', () => {
    renderWithLocale(
      <ForumGoalBar
        sats={21000}
        goalSats={21000}
        goalCurrency="USD"
        goalAmount="0"
        amountUsd="1.00"
      />,
    );
    expect(screen.getByText('0%')).toBeTruthy();
  });

  it('shows 0% when the USD collected snapshot is missing, not the sats percent', () => {
    renderWithLocale(
      <ForumGoalBar
        sats={21000}
        goalSats={21000}
        goalCurrency="USD"
        goalAmount="10"
        amountUsd={null}
      />,
    );
    expect(screen.getByText('0%')).toBeTruthy();
    expect(screen.queryByText('100%')).toBeNull();
  });

  it('shows an uncapped 250% fiat label with overflow fill', () => {
    const { container } = renderWithLocale(
      <ForumGoalBar
        sats={21000}
        goalSats={21000}
        goalCurrency="USD"
        goalAmount="10"
        amountUsd="25.00"
      />,
    );
    expect(screen.getByText('250%')).toBeTruthy();
    const img = screen.getByRole('img', { name: 'Goal progress 250 percent' });
    expect(img.getAttribute('viewBox')).toBe('0 0 200 8');
    const overflow = container.querySelector('[class*="fill-app-success"]');
    expect(overflow).not.toBeNull();
    expect(overflow?.getAttribute('x')).toBe('100');
    expect(overflow?.getAttribute('width')).toBe('100');
  });

  it('shows 110% with overflow fill', () => {
    const { container } = renderWithLocale(<ForumGoalBar sats={23100} goalSats={21000} />);
    expect(screen.getByText('Ask')).toBeTruthy();
    expect(screen.getByText("₿21'000")).toBeTruthy();
    expect(screen.getByText('110%')).toBeTruthy();
    const img = screen.getByRole('img', { name: 'Goal progress 110 percent' });
    expect(img.getAttribute('viewBox')).toBe('0 0 110 8');
    expect(container.querySelector('[class*="fill-app-success"]')).not.toBeNull();
    expect(img.querySelector('[style]')).toBeNull();
    const overflow = container.querySelector('[class*="fill-app-success"]');
    expect(overflow?.getAttribute('x')).toBe('100');
    expect(overflow?.getAttribute('width')).toBe('10');
    expect(container.querySelector('svg[aria-hidden="true"]')).toBeNull();
  });

  it('shows an uncapped 250% label while painted overflow stays capped', () => {
    const { container } = renderWithLocale(<ForumGoalBar sats={52500} goalSats={21000} />);
    expect(screen.getByText('250%')).toBeTruthy();
    const img = screen.getByRole('img', { name: 'Goal progress 250 percent' });
    expect(img.getAttribute('viewBox')).toBe('0 0 200 8');
    const overflow = container.querySelector('[class*="fill-app-success"]');
    expect(overflow).not.toBeNull();
    expect(overflow?.getAttribute('x')).toBe('100');
    expect(overflow?.getAttribute('width')).toBe('100');
    expect(img.querySelector('[style]')).toBeNull();
    expect(container.querySelector('svg[aria-hidden="true"]')).toBeNull();
  });

  it('does not write the loan as a sentence under the ask', () => {
    renderWithLocale(<ForumGoalBar sats={0} goalSats={21000} goalRepayable />);
    expect(screen.getByText('Ask')).toBeTruthy();
    expect(screen.queryByText('To be repaid.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Loan' })).toBeNull();
  });

  it('shows the daily plan for a bitcoin credit and a dollar credit', () => {
    const { rerender } = renderWithLocale(
      <ForumGoalBar
        sats={0}
        goalSats={3000}
        goalRepayable
        goalTermDays={30}
        rateDay={{ sats: 100000000, usd: '100000.00', chf: null, eur: null, php: null }}
      />,
    );
    expect(screen.queryByText(/Interest 0%/)).toBeNull();
    expect(screen.getByText(/₿100 · \$0\.10 per day for 30 days/)).toBeTruthy();
    rerender(
      <ForumGoalBar
        sats={0}
        goalSats={3000}
        goalRepayable
        goalTermDays={30}
        preview
        rateDay={{ sats: 100000000, usd: '100000.00', chf: null, eur: null, php: null }}
      />,
    );
    expect(screen.getByText(/₿100 · \$0\.10 per day for 30 days/)).toBeTruthy();
    rerender(
      <ForumGoalBar
        sats={0}
        goalSats={3000}
        goalRepayable
        goalTermDays={30}
        goalCurrency="BTC"
        goalAmount="3000"
      />,
    );
    expect(screen.getByText(/₿100 per day for 30 days/)).toBeTruthy();
    rerender(
      <ForumGoalBar
        sats={0}
        goalSats={1_000_000}
        goalRepayable
        goalTermDays={30}
        goalCurrency="USD"
        goalAmount="1000"
      />,
    );
    expect(screen.getByText(/\$33\.33 · ₿33'333 per day for 29 days/)).toBeTruthy();
    expect(screen.getByText(/\$33\.43 · ₿33'343/)).toBeTruthy();
    rerender(
      <ForumGoalBar
        sats={0}
        goalSats={12_000}
        goalRepayable
        goalTermDays={1}
        goalCurrency="USD"
        goalAmount="12.00"
      />,
    );
    expect(screen.getByText(/\$12\.00 · ₿12'000 per day for 1 days/)).toBeTruthy();
    rerender(
      <ForumGoalBar
        sats={0}
        goalSats={10_001}
        goalRepayable
        goalTermDays={4}
        goalCurrency="USD"
        goalAmount="10.00"
        rateDay={{ sats: 100000000, usd: '100000.00', chf: null, eur: null, php: null }}
      />,
    );
    expect(screen.getByText(/\$2\.50 · ₿2'500 per day for 4 days/)).toBeTruthy();
    expect(screen.queryByText(/last day/)).toBeNull();
    expect(screen.queryByText(/\$12 per day/)).toBeNull();
    rerender(
      <ForumGoalBar
        sats={0}
        goalSats={1.5}
        goalRepayable
        goalTermDays={4}
        goalCurrency="USD"
        goalAmount="10.00"
      />,
    );
    expect(screen.getByText(/\$2\.50 per day for 4 days/)).toBeTruthy();
    expect(screen.queryByText(/\$2\.50 ·/)).toBeNull();
    expect(screen.queryByText(/last day/)).toBeNull();
    rerender(
      <ForumGoalBar
        sats={0}
        goalSats={1}
        goalRepayable
        goalTermDays={30}
        goalCurrency="USD"
        goalAmount="nope"
      />,
    );
    expect(screen.queryByText(/Interest 0%/)).toBeNull();
    rerender(
      <ForumGoalBar sats={0} goalSats={1} goalRepayable goalTermDays={30} goalCurrency="USD" />,
    );
    expect(screen.queryByText(/Interest 0%/)).toBeNull();
  });
});

describe('ForumGoalBar on a posted loan', () => {
  function noFetch(): ReturnType<typeof vi.fn> {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('shows the loan block with bitcoin, and loads no ledger in a feed card', () => {
    const fetchMock = noFetch();
    const onLend = vi.fn();
    renderWithLocale(
      <ForumGoalBar
        sats={10_500}
        goalSats={21_000}
        rateDay={RATE_DAY}
        goalRepayable
        goalTermDays={30}
        messageId="m1"
        ledgerCollapsed
        onLend={onLend}
      />,
    );
    expect(screen.getByRole('region', { name: 'Loan request' })).toBeTruthy();
    expect(screen.queryByText('Ask')).toBeNull();
    expect(screen.queryByText(/per day/)).toBeNull();
    expect(screen.getByText("₿10'500 · $10.50")).toBeTruthy();
    expect(screen.getByText("of ₿21'000 · $21.00 lent")).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Repayment list' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Lend' }));
    expect(onLend).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('uses the stored viewer figures before the spot rate', () => {
    noFetch();
    renderWithLocale(
      <ForumGoalBar
        sats={10_500}
        goalSats={21_000}
        rateDay={RATE_DAY}
        goalAmountUsd="30.00"
        amountUsd="12.00"
        goalRepayable
        messageId="m1"
        ledgerCollapsed
      />,
    );
    expect(screen.getByText("₿10'500 · $12.00")).toBeTruthy();
    expect(screen.getByText("of ₿21'000 · $30.00 lent")).toBeTruthy();
  });

  it('shows bitcoin alone without a rate', () => {
    noFetch();
    renderWithLocale(
      <ForumGoalBar sats={0} goalSats={21_000} goalRepayable messageId="m1" ledgerCollapsed />,
    );
    expect(screen.getByText('₿0')).toBeTruthy();
    expect(screen.getByText("of ₿21'000 lent")).toBeTruthy();
  });

  it('counts a fiat loan in its own currency, not in sats', () => {
    noFetch();
    renderWithLocale(
      <ForumGoalBar
        sats={5_000}
        goalSats={25_000}
        rateDay={RATE_DAY}
        goalCurrency="CHF"
        goalAmount="20"
        amountChf="10.00"
        goalRepayable
        messageId="m1"
        ledgerCollapsed
      />,
    );
    expect(screen.getByText("CHF 10.00 · ₿5'000")).toBeTruthy();
    expect(screen.getByText("of CHF 20.00 · ₿25'000 lent")).toBeTruthy();
    expect(screen.queryByText('$5.00')).toBeNull();
    expect(screen.queryByText('$25.00')).toBeNull();
    expect(screen.getByText('50%')).toBeTruthy();
  });

  it('appends the stored viewer snapshot on a fiat loan whose currency is not the visitor currency', () => {
    noFetch();
    renderWithLocale(
      <ForumGoalBar
        sats={5_000}
        goalSats={25_000}
        rateDay={RATE_DAY}
        goalCurrency="CHF"
        goalAmount="20"
        goalAmountUsd="22.00"
        amountChf="10.00"
        amountUsd="11.00"
        goalRepayable
        messageId="m1"
        ledgerCollapsed
      />,
    );
    expect(screen.getByText("CHF 10.00 · ₿5'000 · $11.00")).toBeTruthy();
    expect(screen.getByText("of CHF 20.00 · ₿25'000 · $22.00 lent")).toBeTruthy();
    expect(screen.queryByText('$5.00')).toBeNull();
    expect(screen.queryByText('$25.00')).toBeNull();
  });

  it('leaves out a second copy of the fiat when the visitor uses the loan currency', () => {
    noFetch();
    renderWithLocale(
      <ForumGoalBar
        sats={5_000}
        goalSats={25_000}
        rateDay={RATE_DAY}
        goalCurrency="CHF"
        goalAmount="20"
        amountChf="10.00"
        goalRepayable
        messageId="m1"
        ledgerCollapsed
      />,
      'en',
      'ch',
      'CHF',
    );
    expect(screen.getByText("CHF 10.00 · ₿5'000")).toBeTruthy();
    expect(screen.getByText("of CHF 20.00 · ₿25'000 lent")).toBeTruthy();
  });

  it('counts zero in the loan currency when a fiat loan has no collected snapshot', () => {
    noFetch();
    renderWithLocale(
      <ForumGoalBar
        sats={12_500}
        goalSats={25_000}
        rateDay={RATE_DAY}
        goalCurrency="CHF"
        goalAmount="20"
        goalRepayable
        messageId="m1"
        ledgerCollapsed
      />,
    );
    expect(screen.getByText('CHF 0.00 · ₿0')).toBeTruthy();
    expect(screen.getByText("of CHF 20.00 · ₿25'000 lent")).toBeTruthy();
    expect(screen.queryByText('$0.00')).toBeNull();
    expect(screen.queryByText('$25.00')).toBeNull();
    expect(screen.getByText('0%')).toBeTruthy();
    expect(screen.queryByText(/₿12'500/)).toBeNull();
  });

  it('keeps a fiat loan collecting while its currency is short, even with full sats', () => {
    noFetch();
    const { container } = renderWithLocale(
      <ForumGoalBar
        sats={25_000}
        goalSats={25_000}
        rateDay={RATE_DAY}
        goalCurrency="CHF"
        goalAmount="20"
        amountChf="10.00"
        goalRepayable
        messageId="m1"
        ledgerCollapsed
        onLend={vi.fn()}
      />,
    );
    expect(container.querySelector('[data-loan-block="collecting"]')).not.toBeNull();
    expect(screen.queryByText('Fully funded')).toBeNull();
    expect(screen.getByText('50%')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Lend' })).toBeTruthy();
  });

  it('keeps a loan collecting with full amounts until the api stamped it as funded', () => {
    noFetch();
    const { container } = renderWithLocale(
      <ForumGoalBar
        sats={21_000}
        goalSats={21_000}
        goalRepayable
        messageId="m1"
        ledgerCollapsed
        onLend={vi.fn()}
      />,
    );
    expect(container.querySelector('[data-loan-block="collecting"]')).not.toBeNull();
    expect(screen.queryByText('Fully funded')).toBeNull();
  });

  it('keeps a fiat loan the api holds as funded at 100% with a short amount', () => {
    noFetch();
    const { container } = renderWithLocale(
      <ForumGoalBar
        sats={25_000}
        goalSats={25_000}
        rateDay={RATE_DAY}
        goalCurrency="CHF"
        goalAmount="20"
        amountChf="19.40"
        goalRepayable
        goalFundedAt="2026-09-01T10:00:00.000Z"
        messageId="m1"
        ledgerCollapsed
        onLend={vi.fn()}
      />,
    );
    expect(container.querySelector('[data-loan-block="funded"]')).not.toBeNull();
    expect(screen.getByText('Fully funded')).toBeTruthy();
    expect(screen.getByText('100%')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Lend' })).toBeNull();
  });

  it('does not read Fully funded on a loan closed below its goal', () => {
    noFetch();
    const { container } = renderWithLocale(
      <ForumGoalBar
        sats={10_500}
        goalSats={21_000}
        goalRepayable
        goalFundedAt="2026-10-03T10:00:00.000Z"
        goalClosedAt="2026-10-03T10:00:00.000Z"
        messageId="m1"
        ledgerCollapsed
        onLend={vi.fn()}
      />,
    );
    expect(container.querySelector('[data-loan-block="collecting"]')).not.toBeNull();
    expect(screen.queryByText('Fully funded')).toBeNull();
    expect(screen.getByText('50%')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Lend' })).toBeNull();
  });

  it('reads a fiat loan as funded once the api stamped it, with fewer sats', () => {
    noFetch();
    const { container } = renderWithLocale(
      <ForumGoalBar
        sats={20_000}
        goalSats={25_000}
        rateDay={RATE_DAY}
        goalCurrency="CHF"
        goalAmount="20"
        amountChf="20.00"
        goalRepayable
        goalFundedAt="2026-09-01T10:00:00.000Z"
        messageId="m1"
        ledgerCollapsed
        onLend={vi.fn()}
      />,
    );
    expect(container.querySelector('[data-loan-block="funded"]')).not.toBeNull();
    expect(screen.getByText('Fully funded')).toBeTruthy();
    expect(screen.getByText('100%')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Lend' })).toBeNull();
  });

  it('reads Fully funded in a feed card once the loan is full', () => {
    noFetch();
    renderWithLocale(
      <ForumGoalBar
        sats={21_000}
        goalSats={21_000}
        goalRepayable
        goalFundedAt="2026-09-01T10:00:00.000Z"
        messageId="m1"
        ledgerCollapsed
        onLend={vi.fn()}
      />,
    );
    expect(screen.getByText('Fully funded')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Lend' })).toBeNull();
  });

  it('keeps the ask lines in the wizard preview', () => {
    renderWithLocale(
      <ForumGoalBar sats={0} goalSats={21_000} goalRepayable messageId="m1" preview />,
    );
    expect(screen.getByText('Ask')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Loan request' })).toBeNull();
  });
});

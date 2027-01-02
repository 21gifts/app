import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FondSummaryLoader } from '@/components/FondSummaryLoader';
import type { FondSummary } from '@/lib/api-types';
import type { FiatRateDay } from '@/lib/stats-money';
import { renderWithLocale } from '@/__tests__/render-with-locale';

const spot = vi.hoisted(() => ({
  value: null as FiatRateDay | null,
  show: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock('@/hooks/useFondSpotRate', () => ({
  useFondSpotRate: () => ({ rateDay: spot.value, show: spot.show, refresh: spot.refresh }),
}));

const list = vi.hoisted(() => ({
  refresh: (): Promise<void> => Promise.resolve(),
  ask: (): void => undefined,
  price: undefined as unknown,
}));

vi.mock('@/components/FondPaymentList', () => ({
  FondPaymentList: ({
    username,
    rateDay,
    onRefresh,
    onAsk,
    onPrice,
  }: {
    username: string;
    rateDay: FiatRateDay | null;
    onRefresh: () => Promise<void>;
    onAsk: () => void;
    onPrice: unknown;
  }) => {
    list.refresh = onRefresh;
    list.ask = onAsk;
    list.price = onPrice;
    return (
      <div data-testid="fond-payment-list" data-usd={rateDay?.usd}>
        {username}
      </div>
    );
  },
}));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return { ...actual, fetchFondSummary: vi.fn() };
});

import { fetchFondSummary } from '@/lib/api';

const SUMMARY: FondSummary = {
  username: 'tondo-fond',
  receivedSats: 210_000,
  paidOutSats: 21_000,
  feesSats: 210,
  balanceSats: 189_000,
  balanceSyncedAt: '2026-11-11T10:00:00.000Z',
  payoutsPaid: 3,
  payoutsPaidUsd: '3.00',
  onchainAddress: null,
};

afterEach(() => {
  cleanup();
  vi.mocked(fetchFondSummary).mockReset();
  spot.value = null;
  spot.refresh.mockReset();
});

describe('FondSummaryLoader', () => {
  it('shows the loading sentence before the answer', () => {
    vi.mocked(fetchFondSummary).mockReturnValue(new Promise<FondSummary | null>(() => undefined));
    renderWithLocale(<FondSummaryLoader username="tondo-fond" />);
    expect(screen.getByText('Loading…')).toBeTruthy();
  });

  it('shows the handle, KPI tiles, the paid grant-payout line, and the payment list', async () => {
    vi.mocked(fetchFondSummary).mockResolvedValue(SUMMARY);
    renderWithLocale(<FondSummaryLoader username="tondo-fond" />);
    expect(await screen.findByRole('heading', { name: 'tondo-fond' })).toBeTruthy();
    expect(screen.getByText('Received')).toBeTruthy();
    expect(screen.getByText("₿210'000")).toBeTruthy();
    expect(screen.getByText('Paid out')).toBeTruthy();
    expect(screen.getByText("₿21'000")).toBeTruthy();
    expect(screen.getByText('Fees ₿210')).toBeTruthy();
    expect(screen.getByText('Balance')).toBeTruthy();
    expect(screen.getByText("₿189'000")).toBeTruthy();
    expect(screen.getByText(/as of/)).toBeTruthy();
    expect(screen.getByText('3 grant payouts paid (3.00 USD)', { exact: false })).toBeTruthy();
    expect(screen.getByTestId('fond-payment-list').textContent).toBe('tondo-fond');
    expect(fetchFondSummary).toHaveBeenCalledWith('tondo-fond');
  });

  it('shows the deposit block with the summary handle and on-chain address', async () => {
    vi.mocked(fetchFondSummary).mockResolvedValue({
      ...SUMMARY,
      onchainAddress: 'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr',
    });
    renderWithLocale(<FondSummaryLoader username="tondo-fond" />);
    expect(await screen.findByRole('heading', { name: 'Top up this Fond' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Deposit method' })).toBeTruthy();
    expect(await screen.findByText('tondo-fond@21.gifts')).toBeTruthy();
  });

  it('shows one paid grant payout in the singular', async () => {
    vi.mocked(fetchFondSummary).mockResolvedValue({
      ...SUMMARY,
      payoutsPaid: 1,
      payoutsPaidUsd: '1.00',
    });
    renderWithLocale(<FondSummaryLoader username="tondo-fond" />);
    expect(await screen.findByText('1 grant payout paid (1.00 USD)')).toBeTruthy();
  });

  it('shows the preferred fiat from the current spot under each amount', async () => {
    spot.value = { sats: 100_000_000, usd: '100000', chf: null, eur: null, php: null };
    vi.mocked(fetchFondSummary).mockResolvedValue(SUMMARY);
    renderWithLocale(<FondSummaryLoader username="tondo-fond" />);
    expect(await screen.findByText('$210.00')).toBeTruthy();
    expect(screen.getByText('$21.00')).toBeTruthy();
    expect(screen.getByText('$0.21')).toBeTruthy();
    expect(screen.getByText('$189.00')).toBeTruthy();
  });

  it('gives the payment list the same spot and reads it again with each event and each asked page', async () => {
    spot.value = { sats: 100_000_000, usd: '100000', chf: null, eur: null, php: null };
    vi.mocked(fetchFondSummary).mockResolvedValue(SUMMARY);
    renderWithLocale(<FondSummaryLoader username="tondo-fond" />);
    expect((await screen.findByTestId('fond-payment-list')).dataset['usd']).toBe('100000');
    expect(spot.refresh).not.toHaveBeenCalled();
    await act(() => list.refresh());
    expect(spot.refresh).toHaveBeenCalledTimes(1);
    list.ask();
    expect(spot.refresh).toHaveBeenCalledTimes(2);
    expect(list.price).toBe(spot.show);
  });

  it('shows a ₿0 fee with its fiat figure', async () => {
    spot.value = { sats: 100_000_000, usd: '100000', chf: null, eur: null, php: null };
    vi.mocked(fetchFondSummary).mockResolvedValue({ ...SUMMARY, feesSats: 0 });
    renderWithLocale(<FondSummaryLoader username="tondo-fond" />);
    expect(await screen.findByText('Fees ₿0')).toBeTruthy();
    expect(screen.getByText('$0.00')).toBeTruthy();
  });

  it('shows the Fond role hint when the pill is pressed', async () => {
    vi.mocked(fetchFondSummary).mockResolvedValue(SUMMARY);
    renderWithLocale(<FondSummaryLoader username="tondo-fond" />);
    await screen.findByRole('heading', { name: 'tondo-fond' });
    const pill = screen.getByRole('button', { name: 'Fond' });
    expect(pill.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(pill);
    expect(pill.getAttribute('aria-expanded')).toBe('true');
    expect(
      screen.getByText('This account pays the daily gifts from the 21.gifts fund.'),
    ).toBeTruthy();
    fireEvent.click(pill);
    expect(pill.getAttribute('aria-expanded')).toBe('false');
  });

  it('shows an em dash and the not-reported line when the balance is null', async () => {
    vi.mocked(fetchFondSummary).mockResolvedValue({
      ...SUMMARY,
      balanceSats: null,
      balanceSyncedAt: null,
    });
    renderWithLocale(<FondSummaryLoader username="tondo-fond" />);
    expect(await screen.findByText('\u2014')).toBeTruthy();
    expect(screen.getByText('not reported yet')).toBeTruthy();
  });

  it('shows the not-found sentence on 404', async () => {
    vi.mocked(fetchFondSummary).mockResolvedValue(null);
    renderWithLocale(<FondSummaryLoader username="tondo-fond" />);
    expect(await screen.findByText('This Fond could not be found.')).toBeTruthy();
  });

  it('shows the error and retries', async () => {
    vi.mocked(fetchFondSummary).mockRejectedValueOnce(new Error('503'));
    renderWithLocale(<FondSummaryLoader username="tondo-fond" />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Could not load the Fond. Please try again.');
    vi.mocked(fetchFondSummary).mockResolvedValue(SUMMARY);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'tondo-fond' })).toBeTruthy();
    });
    expect(fetchFondSummary).toHaveBeenCalledTimes(2);
    expect(spot.refresh).toHaveBeenCalledTimes(1);
  });

  it('renders German copy for the tiles', async () => {
    vi.mocked(fetchFondSummary).mockResolvedValue(SUMMARY);
    renderWithLocale(<FondSummaryLoader username="tondo-fond" />, 'de');
    expect(await screen.findByText('Eingenommen')).toBeTruthy();
    expect(screen.getByText('Ausgezahlt')).toBeTruthy();
    expect(screen.getByText('Kontostand')).toBeTruthy();
    expect(screen.getByText(/Stand /)).toBeTruthy();
    expect(screen.getByText(/Grant-Auszahlungen ausgezahlt/, { exact: false })).toBeTruthy();
  });

  it('ignores a stale resolve after unmount', async () => {
    let resolveSummary: ((value: FondSummary | null) => void) | undefined;
    vi.mocked(fetchFondSummary).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSummary = resolve;
        }),
    );
    const view = renderWithLocale(<FondSummaryLoader username="tondo-fond" />);
    view.unmount();
    resolveSummary?.(SUMMARY);
    await Promise.resolve();
    expect(fetchFondSummary).toHaveBeenCalled();
  });

  it('ignores a stale missing answer after unmount', async () => {
    let resolveSummary: ((value: FondSummary | null) => void) | undefined;
    vi.mocked(fetchFondSummary).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSummary = resolve;
        }),
    );
    const view = renderWithLocale(<FondSummaryLoader username="tondo-fond" />);
    view.unmount();
    resolveSummary?.(null);
    await Promise.resolve();
    expect(fetchFondSummary).toHaveBeenCalled();
  });

  it('ignores a stale reject after unmount', async () => {
    let rejectSummary: ((reason: Error) => void) | undefined;
    vi.mocked(fetchFondSummary).mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectSummary = reject;
        }),
    );
    const view = renderWithLocale(<FondSummaryLoader username="tondo-fond" />);
    view.unmount();
    rejectSummary?.(new Error('503'));
    await Promise.resolve();
    expect(fetchFondSummary).toHaveBeenCalled();
  });

  it('reads the totals again with the payments and keeps the shown ones until then', async () => {
    const answers: ((summary: FondSummary | null) => void)[] = [];
    vi.mocked(fetchFondSummary)
      .mockResolvedValueOnce(SUMMARY)
      .mockImplementation(() => new Promise((resolve) => void answers.push(resolve)));
    renderWithLocale(<FondSummaryLoader username="tondo-fond" />);
    await screen.findByText("₿210'000");
    const older = list.refresh();
    const newer = list.refresh();
    expect(screen.getByText("₿210'000")).toBeTruthy();
    await act(async () => {
      answers[1]?.({ ...SUMMARY, receivedSats: 252_000 });
      await newer;
      answers[0]?.({ ...SUMMARY, receivedSats: 231_000 });
      await older;
    });
    expect(screen.getByText("₿252'000")).toBeTruthy();
  });

  it('shows the not-found sentence when the Fond is gone at a later read, until a newer one finds it', async () => {
    const answers: ((summary: FondSummary | null) => void)[] = [];
    vi.mocked(fetchFondSummary)
      .mockResolvedValueOnce(SUMMARY)
      .mockImplementation(() => new Promise((resolve) => void answers.push(resolve)));
    renderWithLocale(<FondSummaryLoader username="tondo-fond" />);
    await screen.findByText("₿210'000");
    const reads = [list.refresh(), list.refresh(), list.refresh()];
    await act(async () => {
      answers[1]?.(null);
      await reads[1];
    });
    expect(screen.getByText('This Fond could not be found.')).toBeTruthy();
    expect(screen.queryByText("₿210'000")).toBeNull();
    await act(async () => {
      answers[0]?.(SUMMARY);
      await reads[0];
    });
    expect(screen.getByText('This Fond could not be found.')).toBeTruthy();
    await act(async () => {
      answers[2]?.({ ...SUMMARY, receivedSats: 252_000 });
      await reads[2];
    });
    expect(screen.getByText("₿252'000")).toBeTruthy();
  });

  it('shows each answer while a newer read of the totals is still on its way', async () => {
    const answers: ((summary: FondSummary | null) => void)[] = [];
    vi.mocked(fetchFondSummary)
      .mockResolvedValueOnce(SUMMARY)
      .mockImplementation(() => new Promise((resolve) => void answers.push(resolve)));
    renderWithLocale(<FondSummaryLoader username="tondo-fond" />);
    await screen.findByText("₿210'000");
    const reads = [list.refresh(), list.refresh(), list.refresh()];
    for (const [index, receivedSats] of [231_000, 252_000].entries()) {
      await act(async () => {
        answers[index]?.({ ...SUMMARY, receivedSats });
        await reads[index];
      });
      expect(screen.getByText(`₿${receivedSats / 1000}'000`)).toBeTruthy();
    }
    expect(answers).toHaveLength(3);
  });

  it('tells the payment list when the totals cannot be read again', async () => {
    vi.mocked(fetchFondSummary).mockResolvedValueOnce(SUMMARY).mockRejectedValue(new Error('503'));
    renderWithLocale(<FondSummaryLoader username="tondo-fond" />);
    await screen.findByText("₿210'000");
    await expect(list.refresh()).rejects.toThrow('503');
    expect(screen.getByText("₿210'000")).toBeTruthy();
  });
});

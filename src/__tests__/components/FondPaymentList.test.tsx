import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FondPaymentList } from '@/components/FondPaymentList';
import type { FondPayment, FondPaymentList as FondPaymentPage } from '@/lib/api-types';
import { FakeEventSource, stubEventSource } from '@/__tests__/fake-event-source';
import { renderWithLocale } from '@/__tests__/render-with-locale';

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return { ...actual, fetchFondPayments: vi.fn() };
});

import { fetchFondPayments, FondPaymentsError } from '@/lib/api';

/** 1 BTC is $100'000 and CHF 80'000. */
const SPOT = { sats: 100_000_000, usd: '100000', chf: '80000', eur: null, php: null };

const PAYMENTS: FondPaymentPage = {
  payments: [
    {
      id: 'payment-private',
      direction: 'in',
      amountSats: 21_000,
      paidAt: '2026-11-11T13:31:01.000Z',
      storedFiat: null,
      counterparty: null,
    },
    {
      id: 'payment-member',
      direction: 'out',
      amountSats: 5_000,
      paidAt: '2026-11-10T09:00:00.000Z',
      storedFiat: { currency: 'USD', amount: '3.00' },
      counterparty: { accountId: 'acc-alice', username: 'alice', name: 'Alice' },
    },
    {
      id: 'payment-handle',
      direction: 'in',
      amountSats: 1_000,
      paidAt: '2026-11-09T09:00:00.000Z',
      storedFiat: null,
      counterparty: { accountId: 'acc-bob', username: 'bob', name: '' },
    },
  ],
  next: null,
};

beforeEach(stubEventSource);

afterEach(() => {
  cleanup();
  vi.mocked(fetchFondPayments).mockReset();
  vi.unstubAllGlobals();
});

describe('FondPaymentList', () => {
  it('shows the loading sentence before the first page', () => {
    vi.mocked(fetchFondPayments).mockReturnValue(new Promise(() => undefined));
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    expect(screen.getByText('Loading…')).toBeTruthy();
  });

  it('lists incoming, outgoing, private, member, amount, and time details', async () => {
    vi.mocked(fetchFondPayments).mockResolvedValue(PAYMENTS);
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    expect(await screen.findByRole('region', { name: 'Payments' })).toBeTruthy();
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(within(rows[0]!).getByText('Received')).toBeTruthy();
    expect(within(rows[1]!).getByText('Sent')).toBeTruthy();
    expect(within(rows[2]!).getByText('Received')).toBeTruthy();
    expect(screen.getByText('Private')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Alice' }).getAttribute('href')).toBe(
      '/members/acc-alice',
    );
    expect(screen.getByRole('link', { name: '@bob' }).getAttribute('href')).toBe(
      '/members/acc-bob',
    );
    expect(screen.getByText(/\+₿21'000/)).toBeTruthy();
    expect(screen.getAllByText(/2026/)).toHaveLength(3);
  });

  it('never shows a fee line', async () => {
    vi.mocked(fetchFondPayments).mockResolvedValue({
      payments: [PAYMENTS.payments[1]!],
      next: null,
    });
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    const row = await screen.findByRole('listitem');
    expect(row.textContent).toContain("−₿5'000 · $3.00");
    expect(row.textContent).not.toMatch(/Fee|Gebühr/);
  });

  it.each([
    ['1', '$1'],
    ['2.5', '$2.5'],
    ['3.00', '$3.00'],
  ] as const)('shows the stored USD amount %s as %s and not the spot', async (amount, expected) => {
    vi.mocked(fetchFondPayments).mockResolvedValue({
      payments: [
        {
          ...PAYMENTS.payments[1]!,
          id: `stored-${amount}`,
          storedFiat: { currency: 'USD', amount },
        },
      ],
      next: null,
    });
    renderWithLocale(<FondPaymentList username="tondo-fond" rateDay={SPOT} />);
    const row = await screen.findByRole('listitem');
    expect(row.textContent).toContain(`−₿5'000 · ${expected}`);
    expect(row.textContent).not.toContain('· $5.00');
  });

  it.each([
    ['en', '· $21.00'],
    ['de', '· CHF 16.80'],
  ] as const)('shows the spot in the currency of a visitor in %s', async (locale, expected) => {
    vi.mocked(fetchFondPayments).mockResolvedValue(PAYMENTS);
    renderWithLocale(<FondPaymentList username="tondo-fond" rateDay={SPOT} />, locale);
    const rows = await screen.findAllByRole('listitem');
    expect(rows[0]!.textContent).toContain(`+₿21'000 ${expected}`);
    // A stored figure stays what it is, whatever the spot and the currency of the visitor.
    expect(rows[1]!.textContent).toContain("−₿5'000 · $3.00");
  });

  it('shows ₿ alone only while there is no usable spot', async () => {
    vi.mocked(fetchFondPayments).mockResolvedValue({
      payments: [PAYMENTS.payments[0]!],
      next: null,
    });
    const view = renderWithLocale(<FondPaymentList username="tondo-fond" rateDay={null} />);
    expect((await screen.findByText(/\+₿/)).textContent).toBe("+₿21'000");
    view.rerender(<FondPaymentList username="tondo-fond" rateDay={{ ...SPOT, usd: null }} />);
    expect(screen.getByText(/\+₿/).textContent).toBe("+₿21'000");
    view.rerender(<FondPaymentList username="tondo-fond" rateDay={SPOT} />);
    expect(screen.getByText(/\+₿/).textContent).toBe("+₿21'000 · $21.00");
  });

  it('falls back to @username when the member name is null', async () => {
    vi.mocked(fetchFondPayments).mockResolvedValue({
      payments: [
        {
          ...PAYMENTS.payments[0]!,
          counterparty: { accountId: 'acc-carol', username: 'carol', name: null },
        },
      ],
      next: null,
    });
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    expect(await screen.findByText('@carol')).toBeTruthy();
  });

  it('labels a member without name or username as Unnamed', async () => {
    vi.mocked(fetchFondPayments).mockResolvedValue({
      payments: [
        {
          ...PAYMENTS.payments[0]!,
          counterparty: { accountId: 'acc-dana', username: null, name: null },
        },
      ],
      next: null,
    });
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    const link = await screen.findByRole('link', { name: 'Unnamed' });
    expect(link.getAttribute('href')).toBe('/members/acc-dana');
  });

  it('shows the empty payments line', async () => {
    vi.mocked(fetchFondPayments).mockResolvedValue({ payments: [], next: null });
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    expect(await screen.findByText('No payments yet.')).toBeTruthy();
  });

  it('keeps Show more when an empty page still has a cursor', async () => {
    vi.mocked(fetchFondPayments)
      .mockResolvedValueOnce({ payments: [], next: 'cursor-2' })
      .mockResolvedValueOnce({ payments: [PAYMENTS.payments[0]!], next: null });
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    expect(await screen.findByRole('button', { name: 'Show more' })).toBeTruthy();
    expect(screen.queryByText('No payments yet.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('Private')).toBeTruthy();
    expect(screen.queryByText('No payments yet.')).toBeNull();
    expect(fetchFondPayments).toHaveBeenLastCalledWith('tondo-fond', 'cursor-2');
  });

  it('goes on over an empty page to the one after it', async () => {
    vi.mocked(fetchFondPayments)
      .mockResolvedValueOnce({ payments: [], next: 'cursor-2' })
      .mockResolvedValueOnce({ payments: [], next: 'cursor-3' })
      .mockResolvedValueOnce({ payments: [PAYMENTS.payments[0]!], next: null });
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Show more' }).hasAttribute('disabled')).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('Private')).toBeTruthy();
    expect(fetchFondPayments).toHaveBeenLastCalledWith('tondo-fond', 'cursor-3');
  });

  it('appends the next page and removes Show more at the end', async () => {
    vi.mocked(fetchFondPayments)
      .mockResolvedValueOnce({ payments: [PAYMENTS.payments[0]!], next: 'cursor-2' })
      .mockResolvedValueOnce({ payments: [PAYMENTS.payments[1]!], next: null });
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('Alice')).toBeTruthy();
    expect(screen.getByText('Private')).toBeTruthy();
    expect(fetchFondPayments).toHaveBeenLastCalledWith('tondo-fond', 'cursor-2');
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('disables Show more while the next page is in flight', async () => {
    let resolvePage: ((page: FondPaymentPage | null) => void) | undefined;
    vi.mocked(fetchFondPayments)
      .mockResolvedValueOnce({ payments: [PAYMENTS.payments[0]!], next: 'cursor-2' })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolvePage = resolve;
          }),
      );
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    const button = await screen.findByRole('button', { name: 'Show more' });
    fireEvent.click(button);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Show more' }).hasAttribute('disabled')).toBe(true);
    });
    resolvePage?.({ payments: [PAYMENTS.payments[1]!], next: null });
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
    });
  });

  it('fires one next-page request when Show more is clicked twice', async () => {
    let resolvePage: ((page: FondPaymentPage | null) => void) | undefined;
    vi.mocked(fetchFondPayments)
      .mockResolvedValueOnce({ payments: [PAYMENTS.payments[0]!], next: 'cursor-2' })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolvePage = resolve;
          }),
      );
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    const button = await screen.findByRole('button', { name: 'Show more' });
    act(() => {
      button.click();
      button.click();
    });
    expect(fetchFondPayments).toHaveBeenCalledTimes(2);
    expect(fetchFondPayments).toHaveBeenLastCalledWith('tondo-fond', 'cursor-2');
    resolvePage?.({ payments: [PAYMENTS.payments[1]!], next: null });
    expect(await screen.findByText('Alice')).toBeTruthy();
  });

  it('does not append a next-page payment whose id is already listed', async () => {
    vi.mocked(fetchFondPayments)
      .mockResolvedValueOnce({ payments: [PAYMENTS.payments[0]!], next: 'cursor-2' })
      .mockResolvedValueOnce({
        payments: [PAYMENTS.payments[0]!, PAYMENTS.payments[1]!],
        next: null,
      });
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('Alice')).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getAllByText('Private')).toHaveLength(1);
  });

  it('drops a pending next page after the Fond handle changes and pages the new list', async () => {
    let resolveOldPage: ((page: FondPaymentPage | null) => void) | undefined;
    vi.mocked(fetchFondPayments)
      .mockResolvedValueOnce({ payments: [PAYMENTS.payments[0]!], next: 'old-cursor' })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveOldPage = resolve;
          }),
      )
      .mockResolvedValueOnce({ payments: [PAYMENTS.payments[2]!], next: 'new-cursor' })
      .mockResolvedValueOnce({ payments: [PAYMENTS.payments[1]!], next: null });
    const view = renderWithLocale(<FondPaymentList username="old-fond" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    view.rerender(<FondPaymentList username="new-fond" />);
    expect(await screen.findByText('@bob')).toBeTruthy();
    await act(async () => {
      resolveOldPage?.({ payments: [PAYMENTS.payments[0]!], next: null });
      await Promise.resolve();
    });
    expect(screen.queryByText('Private')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('Alice')).toBeTruthy();
    expect(fetchFondPayments).toHaveBeenLastCalledWith('new-fond', 'new-cursor');
  });

  it('drops a pending next-page rejection after the Fond handle changes', async () => {
    let rejectOldPage: ((reason: Error) => void) | undefined;
    vi.mocked(fetchFondPayments)
      .mockResolvedValueOnce({ payments: [PAYMENTS.payments[0]!], next: 'old-cursor' })
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectOldPage = reject;
          }),
      )
      .mockResolvedValueOnce({ payments: [PAYMENTS.payments[2]!], next: null });
    const view = renderWithLocale(<FondPaymentList username="old-fond" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    view.rerender(<FondPaymentList username="new-fond" />);
    expect(await screen.findByText('@bob')).toBeTruthy();
    await act(async () => {
      rejectOldPage?.(new Error('503'));
      await Promise.resolve();
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });

  it('ignores a stale first page after the Fond handle changes', async () => {
    let resolveOldPage: ((page: FondPaymentPage | null) => void) | undefined;
    vi.mocked(fetchFondPayments)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveOldPage = resolve;
          }),
      )
      .mockResolvedValueOnce({ payments: [PAYMENTS.payments[2]!], next: null });
    const view = renderWithLocale(<FondPaymentList username="old-fond" />);
    view.rerender(<FondPaymentList username="new-fond" />);
    expect(await screen.findByText('@bob')).toBeTruthy();
    await act(async () => {
      resolveOldPage?.(PAYMENTS);
      await Promise.resolve();
    });
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.queryByText('Alice')).toBeNull();
  });

  it('shows the payments error with retry after the first load fails', async () => {
    vi.mocked(fetchFondPayments)
      .mockRejectedValueOnce(new Error('503'))
      .mockResolvedValueOnce(PAYMENTS);
    const onAsk = vi.fn();
    renderWithLocale(<FondPaymentList username="tondo-fond" onAsk={onAsk} />);
    expect(
      await screen.findByText('Could not load the Fond payments. Please try again.'),
    ).toBeTruthy();
    expect(onAsk).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Private')).toBeTruthy();
    expect(fetchFondPayments).toHaveBeenCalledTimes(2);
    expect(onAsk).toHaveBeenCalledTimes(1);
  });

  it('treats a null first page as an error', async () => {
    vi.mocked(fetchFondPayments).mockResolvedValue(null);
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    expect(
      await screen.findByText('Could not load the Fond payments. Please try again.'),
    ).toBeTruthy();
  });

  it.each([
    ['amount with a leading zero', { storedFiat: { currency: 'USD', amount: '03.00' } }],
    ['amount with three decimals', { storedFiat: { currency: 'USD', amount: '3.000' } }],
    ['currency', { storedFiat: { currency: 'CHF', amount: '3.00' } }],
    ['paidAt', { paidAt: '2026-11-11 13:31' }],
  ] as const)('shows the payments error for a malformed %s body', async (_field, override) => {
    const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api');
    vi.mocked(fetchFondPayments).mockImplementation(actual.fetchFondPayments);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            payments: [{ ...PAYMENTS.payments[0]!, ...override }],
            next: null,
          }),
      }),
    );
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    expect(
      await screen.findByText('Could not load the Fond payments. Please try again.'),
    ).toBeTruthy();
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });

  it('keeps the list and retries a failed next page', async () => {
    vi.mocked(fetchFondPayments)
      .mockResolvedValueOnce({ payments: [PAYMENTS.payments[0]!], next: 'cursor-2' })
      .mockRejectedValueOnce(new FondPaymentsError(503))
      .mockResolvedValueOnce({ payments: [PAYMENTS.payments[1]!], next: null });
    const onAsk = vi.fn();
    renderWithLocale(<FondPaymentList username="tondo-fond" onAsk={onAsk} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    expect(onAsk).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByText('Could not load the Fond payments. Please try again.'),
    ).toBeTruthy();
    expect(screen.getByText('Private')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onAsk).toHaveBeenCalledTimes(2);
    expect(await screen.findByText('Alice')).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(fetchFondPayments).toHaveBeenLastCalledWith('tondo-fond', 'cursor-2');
  });

  it('drops the list and reloads the first page after an invalid cursor', async () => {
    let resolveReload: ((page: FondPaymentPage | null) => void) | undefined;
    vi.mocked(fetchFondPayments)
      .mockResolvedValueOnce({ payments: [PAYMENTS.payments[0]!], next: 'cursor-2' })
      .mockRejectedValueOnce(new FondPaymentsError(400))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveReload = resolve;
          }),
      );
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('Loading…')).toBeTruthy();
    expect(screen.queryByText('Private')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(fetchFondPayments).toHaveBeenLastCalledWith('tondo-fond');
    resolveReload?.({ payments: [PAYMENTS.payments[1]!], next: null });
    expect(await screen.findByText('Alice')).toBeTruthy();
  });

  it('appends a successful Try again page once', async () => {
    let resolvePage: ((page: FondPaymentPage | null) => void) | undefined;
    vi.mocked(fetchFondPayments)
      .mockResolvedValueOnce({ payments: [PAYMENTS.payments[0]!], next: 'cursor-2' })
      .mockRejectedValueOnce(new Error('503'))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolvePage = resolve;
          }),
      );
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    expect(
      await screen.findByText('Could not load the Fond payments. Please try again.'),
    ).toBeTruthy();
    const retry = screen.getByRole('button', { name: 'Try again' });
    act(() => {
      retry.click();
      retry.click();
    });
    expect(fetchFondPayments).toHaveBeenCalledTimes(3);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Show more' }).hasAttribute('disabled')).toBe(true);
    });
    resolvePage?.({ payments: [PAYMENTS.payments[1]!], next: null });
    expect(await screen.findByText('Alice')).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('treats a null next-page answer as a retryable failure', async () => {
    vi.mocked(fetchFondPayments)
      .mockResolvedValueOnce({ payments: [PAYMENTS.payments[0]!], next: 'cursor-2' })
      .mockResolvedValueOnce(null);
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    expect(
      await screen.findByText('Could not load the Fond payments. Please try again.'),
    ).toBeTruthy();
    expect(screen.getByText('Private')).toBeTruthy();
  });

  it('retries a null next-page answer after the user presses Try again', async () => {
    vi.mocked(fetchFondPayments)
      .mockResolvedValueOnce({ payments: [PAYMENTS.payments[0]!], next: 'cursor-2' })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ payments: [PAYMENTS.payments[1]!], next: null });
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    expect(
      await screen.findByText('Could not load the Fond payments. Please try again.'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Alice')).toBeTruthy();
    expect(fetchFondPayments).toHaveBeenLastCalledWith('tondo-fond', 'cursor-2');
  });

  it('ignores a stale first page after unmount', async () => {
    let resolvePage: ((page: FondPaymentPage | null) => void) | undefined;
    vi.mocked(fetchFondPayments).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePage = resolve;
        }),
    );
    const view = renderWithLocale(<FondPaymentList username="tondo-fond" />);
    view.unmount();
    resolvePage?.(PAYMENTS);
    await Promise.resolve();
    expect(resolvePage).toBeDefined();
  });

  it('ignores a stale first-page rejection after unmount', async () => {
    let rejectPage: ((reason: Error) => void) | undefined;
    vi.mocked(fetchFondPayments).mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectPage = reject;
        }),
    );
    const view = renderWithLocale(<FondPaymentList username="tondo-fet" />);
    view.unmount();
    rejectPage?.(new Error('503'));
    await Promise.resolve();
    expect(rejectPage).toBeDefined();
  });

  it('ignores a next-page response and rejection after unmount', async () => {
    let resolveNext: ((page: FondPaymentPage | null) => void) | undefined;
    vi.mocked(fetchFondPayments)
      .mockResolvedValueOnce({ payments: [PAYMENTS.payments[0]!], next: 'cursor-2' })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveNext = resolve;
          }),
      );
    const view = renderWithLocale(<FondPaymentList username="tondo-fond" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    view.unmount();
    resolveNext?.({ payments: [PAYMENTS.payments[1]!], next: null });
    await Promise.resolve();
    expect(resolveNext).toBeDefined();
  });

  it('ignores a next-page rejection after unmount', async () => {
    let rejectNext: ((reason: Error) => void) | undefined;
    vi.mocked(fetchFondPayments)
      .mockResolvedValueOnce({ payments: [PAYMENTS.payments[0]!], next: 'cursor-2' })
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectNext = reject;
          }),
      );
    const view = renderWithLocale(<FondPaymentList username="tondo-fond" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    view.unmount();
    rejectNext?.(new Error('503'));
    await Promise.resolve();
    expect(rejectNext).toBeDefined();
  });

  it('shows the German payment labels', async () => {
    vi.mocked(fetchFondPayments).mockResolvedValue({ ...PAYMENTS, next: 'cursor-2' });
    renderWithLocale(<FondPaymentList username="tondo-fond" />, 'de');
    expect(await screen.findByText('Zahlungen')).toBeTruthy();
    const rows = screen.getAllByRole('listitem');
    expect(within(rows[0]!).getByText('Erhalten')).toBeTruthy();
    expect(within(rows[1]!).getByText('Gesendet')).toBeTruthy();
    expect(within(rows[2]!).getByText('Erhalten')).toBeTruthy();
    expect(screen.getByText('Privat')).toBeTruthy();
    expect(screen.getByText('Mehr anzeigen')).toBeTruthy();
  });

  /** What each shown row names as its counterparty. */
  const shown = (): (string | undefined)[] =>
    screen
      .getAllByRole('listitem')
      .map((row) => /Private|Alice|@bob/.exec(row.textContent ?? '')?.[0]);
  const [PRIVATE, ALICE, BOB] = PAYMENTS.payments as [FondPayment, FondPayment, FondPayment];

  it('puts a reported payment on top and keeps the pages below it', async () => {
    const onRefresh = vi.fn(() => Promise.resolve());
    vi.mocked(fetchFondPayments)
      .mockResolvedValueOnce({ payments: [ALICE], next: 'cursor-2' })
      .mockResolvedValueOnce({ payments: [BOB], next: null })
      .mockResolvedValueOnce({ payments: [PRIVATE, ALICE], next: 'cursor-1' })
      .mockResolvedValueOnce({ payments: [BOB], next: null });
    renderWithLocale(<FondPaymentList username="tondo-fond" onRefresh={onRefresh} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    await screen.findByText('@bob');
    expect(onRefresh).not.toHaveBeenCalled();
    await FakeEventSource.latest.emit('payments');
    await screen.findByText('Private');
    expect(shown()).toEqual(['Private', 'Alice', '@bob']);
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
    expect(vi.mocked(fetchFondPayments).mock.calls.slice(2)).toEqual([
      ['tondo-fond'],
      ['tondo-fond', 'cursor-1'],
    ]);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('hands on each price of its connection and reads no payment for it', async () => {
    vi.mocked(fetchFondPayments).mockResolvedValue({ payments: [PRIVATE], next: null });
    const spot = { asOf: '2026-10-07T12:00:00.000Z', source: 'test', rates: { CHF: '80000.00' } };
    const onPrice = vi.fn();
    renderWithLocale(<FondPaymentList username="tondo-fond" onPrice={onPrice} />);
    await screen.findByText('Private');
    await FakeEventSource.latest.emit('price', spot);
    expect(onPrice.mock.calls).toEqual([[spot]]);
    expect(fetchFondPayments).toHaveBeenCalledTimes(1);
  });

  it('shows the whole list again when it has become shorter', async () => {
    vi.mocked(fetchFondPayments)
      .mockResolvedValueOnce({ payments: [ALICE, BOB], next: 'cursor-2' })
      .mockResolvedValueOnce({ payments: [PRIVATE], next: null });
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    await screen.findByText('Alice');
    await FakeEventSource.latest.emit('payments');
    await screen.findByText('Private');
    expect(shown()).toEqual(['Private']);
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  /** Loads the list with reads that end when the test says so; `pages` are shown before it goes on. */
  const withOpenReads = async (
    pages: FondPaymentPage[],
    onRefresh: () => Promise<void> = () => Promise.resolve(),
  ): Promise<{
    answer: (read: number, page: FondPaymentPage) => Promise<void>;
    refuse: (read: number, error: Error) => Promise<void>;
    cursors: () => (string | null | undefined)[];
  }> => {
    const open: { resolve: (page: FondPaymentPage) => void; reject: (error: Error) => void }[] = [];
    vi.mocked(fetchFondPayments).mockImplementation(
      () => new Promise((resolve, reject) => void open.push({ resolve, reject })),
    );
    pages.forEach((page) => vi.mocked(fetchFondPayments).mockResolvedValueOnce(page));
    renderWithLocale(<FondPaymentList username="tondo-fond" onRefresh={onRefresh} />);
    await screen.findAllByRole('listitem');
    for (let read = 1; read < pages.length; read += 1) {
      fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
      await act(async () => undefined);
    }
    return {
      answer: (read, page) => act(async () => open[read]?.resolve(page)),
      refuse: (read, error) => act(async () => open[read]?.reject(error)),
      cursors: () =>
        vi
          .mocked(fetchFondPayments)
          .mock.calls.slice(pages.length)
          .map(([, before]) => before),
    };
  };

  it('finds a late payment that belongs below the first page of a fully loaded list', async () => {
    const { answer, cursors } = await withOpenReads([
      { payments: [PRIVATE], next: 'cursor-2' },
      { payments: [BOB], next: null },
    ]);
    expect(shown()).toEqual(['Private', '@bob']);
    await FakeEventSource.latest.emit('payments');
    await answer(0, { payments: [PRIVATE], next: 'cursor-2' });
    expect(shown()).toEqual(['Private', '@bob']);
    await answer(1, { payments: [ALICE, BOB], next: null });
    expect(shown()).toEqual(['Private', 'Alice', '@bob']);
    expect(cursors()).toEqual([undefined, 'cursor-2']);
  });

  it('goes on to an older payment when the last one is no longer listed', async () => {
    const { answer, cursors } = await withOpenReads([
      { payments: [PRIVATE, ALICE], next: 'cursor-2' },
    ]);
    await FakeEventSource.latest.emit('payments');
    await answer(0, { payments: [PRIVATE], next: 'cursor-1' });
    await answer(1, { payments: [BOB], next: 'cursor-3' });
    expect(shown()).toEqual(['Private', '@bob']);
    expect(cursors()).toEqual([undefined, 'cursor-1']);
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(fetchFondPayments).toHaveBeenLastCalledWith('tondo-fond', 'cursor-3');
  });

  it('leaves no gap while a start that shares no payment with the list is completed', async () => {
    const { answer } = await withOpenReads([
      { payments: [ALICE], next: 'cursor-2' },
      { payments: [BOB], next: null },
    ]);
    await FakeEventSource.latest.emit('payments');
    await answer(0, { payments: [PRIVATE], next: 'cursor-1' });
    expect(shown()).toEqual(['Private']);
    // The visitor asks for the same page meanwhile: the list still comes back to its old length.
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    await answer(2, { payments: [ALICE], next: 'cursor-2' });
    expect(shown()).toEqual(['Private', 'Alice']);
    await answer(1, { payments: [ALICE], next: 'cursor-2' });
    await answer(3, { payments: [BOB], next: null });
    expect(shown()).toEqual(['Private', 'Alice', '@bob']);
  });

  it('keeps what was read and says so when a later page of the list cannot be read', async () => {
    const { answer, refuse } = await withOpenReads([
      { payments: [ALICE], next: 'cursor-2' },
      { payments: [BOB], next: null },
    ]);
    await FakeEventSource.latest.emit('payments');
    await answer(0, { payments: [PRIVATE, ALICE], next: 'cursor-2' });
    await refuse(1, new FondPaymentsError(503));
    expect(shown()).toEqual(['Private', 'Alice', '@bob']);
    expect(screen.getByRole('alert').textContent).toContain('Could not check');
  });

  it('is not current before the newer of two reads has come to its end', async () => {
    const { answer } = await withOpenReads([
      { payments: [PRIVATE], next: 'cursor-2' },
      { payments: [BOB], next: null },
    ]);
    await FakeEventSource.latest.emit('compared', { ok: true });
    await FakeEventSource.latest.emit('payments');
    await answer(1, { payments: [PRIVATE], next: 'cursor-2' });
    await answer(0, { payments: [PRIVATE], next: 'cursor-2' });
    expect(screen.getByText('Checking for new payments…')).toBeTruthy();
    await answer(2, { payments: [ALICE, BOB], next: null });
    expect(shown()).toEqual(['Private', 'Alice', '@bob']);
    expect(screen.queryByText('Checking for new payments…')).toBeNull();
  });

  it('shows the payment when the totals fail, and says that not everything was read', async () => {
    const onRefresh = (): Promise<void> => Promise.reject(new Error('503'));
    const { answer } = await withOpenReads([{ payments: [ALICE], next: null }], onRefresh);
    await FakeEventSource.latest.emit('compared', { ok: true });
    await answer(0, { payments: [PRIVATE, ALICE], next: null });
    expect(shown()).toEqual(['Private', 'Alice']);
    expect(screen.getByRole('alert').textContent).toContain('Could not check');
  });

  it('shows the payment while the totals are still on their way', async () => {
    const onRefresh = (): Promise<void> => new Promise(() => undefined);
    const { answer } = await withOpenReads([{ payments: [ALICE], next: null }], onRefresh);
    await FakeEventSource.latest.emit('compared', { ok: true });
    await answer(0, { payments: [PRIVATE, ALICE], next: null });
    expect(shown()).toEqual(['Private', 'Alice']);
    expect(screen.getByText('Checking for new payments…')).toBeTruthy();
  });

  it.each<[string, () => Promise<FondPaymentPage | null>]>([
    ['arrives', () => Promise.resolve({ payments: [BOB], next: null })],
    ['is missing', () => Promise.resolve(null)],
    ['fails', () => Promise.reject(new FondPaymentsError(503))],
    ['is refused as invalid', () => Promise.reject(new FondPaymentsError(400))],
  ])('drops a next page that %s after an event replaced its cursor', async (_case, outcome) => {
    let end: (page: Promise<FondPaymentPage | null>) => void = () => undefined;
    vi.mocked(fetchFondPayments)
      .mockResolvedValueOnce({ payments: [ALICE], next: 'cursor-2' })
      .mockImplementationOnce(() => new Promise((resolve) => (end = resolve)))
      .mockResolvedValueOnce({ payments: [PRIVATE, ALICE], next: 'cursor-1' })
      .mockResolvedValueOnce({ payments: [BOB], next: null });
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    await FakeEventSource.latest.emit('payments');
    await screen.findByText('Private');
    const more = screen.getByRole('button', { name: 'Show more' });
    expect(more.hasAttribute('disabled')).toBe(false);
    await act(async () => end(outcome()));
    expect(shown()).toEqual(['Private', 'Alice']);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(fetchFondPayments).toHaveBeenCalledTimes(3);
    fireEvent.click(more);
    await screen.findByText('@bob');
    expect(fetchFondPayments).toHaveBeenLastCalledWith('tondo-fond', 'cursor-1');
  });

  it.each<[string, number[]]>([
    ['before the new read of the list', [0, 1]],
    ['after the new read of the list', [1, 0]],
  ])(
    'shows a late payment of a next page that was read too early and ends %s',
    async (_c, order) => {
      const { answer, cursors } = await withOpenReads([{ payments: [PRIVATE], next: 'cursor-2' }]);
      fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
      // The late payment belongs to the page on its way, so the first page keeps its cursor.
      await FakeEventSource.latest.emit('payments');
      const early = { payments: [BOB], next: null };
      for (const read of order) {
        await answer(read, read === 0 ? early : { payments: [PRIVATE], next: 'cursor-2' });
      }
      expect(shown()).toEqual(['Private']);
      expect(screen.getByRole('button', { name: 'Show more' }).hasAttribute('disabled')).toBe(true);
      await answer(2, { payments: [ALICE, BOB], next: null });
      expect(shown()).toEqual(['Private', 'Alice', '@bob']);
      expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
      expect(cursors()).toEqual(['cursor-2', undefined, 'cursor-2']);
    },
  );

  it('offers a retry when a next page cannot be read again after an event', async () => {
    const { answer, refuse } = await withOpenReads([{ payments: [PRIVATE], next: 'cursor-2' }]);
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    await FakeEventSource.latest.emit('payments');
    await answer(1, { payments: [PRIVATE], next: 'cursor-2' });
    await answer(0, { payments: [BOB], next: null });
    await refuse(2, new FondPaymentsError(503));
    expect(shown()).toEqual(['Private']);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await answer(3, { payments: [ALICE, BOB], next: null });
    expect(shown()).toEqual(['Private', 'Alice', '@bob']);
  });

  it('takes the error of a next page away once an event replaced its cursor', async () => {
    vi.mocked(fetchFondPayments)
      .mockResolvedValueOnce({ payments: [ALICE], next: 'cursor-2' })
      .mockRejectedValueOnce(new FondPaymentsError(503))
      .mockResolvedValueOnce({ payments: [PRIVATE, ALICE], next: 'cursor-1' });
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    await screen.findByRole('alert');
    await FakeEventSource.latest.emit('payments');
    await screen.findByText('Private');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Show more' })).toBeTruthy();
  });

  it('says that the payments are compared until that is done', async () => {
    vi.mocked(fetchFondPayments).mockResolvedValue(PAYMENTS);
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    expect(await screen.findByText('Checking for new payments…')).toBeTruthy();
    await FakeEventSource.latest.emit('compared', { ok: true });
    await waitFor(() => expect(screen.queryByText('Checking for new payments…')).toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('keeps the list when the comparison failed, and Check again starts another one', async () => {
    vi.mocked(fetchFondPayments).mockResolvedValue(PAYMENTS);
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    await screen.findByText('Alice');
    await FakeEventSource.latest.emit('compared', { ok: false });
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Could not check for new payments. The list may be out of date.',
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(FakeEventSource.opened).toHaveLength(2);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Checking for new payments…')).toBeTruthy();
  });

  it.each([
    ['fails', () => Promise.reject(new FondPaymentsError(503))],
    ['finds no Fond', () => Promise.resolve(null)],
  ])('keeps the list and says so when the read after an event %s', async (_case, answer) => {
    vi.mocked(fetchFondPayments).mockResolvedValueOnce(PAYMENTS).mockImplementationOnce(answer);
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    await screen.findByText('Alice');
    await FakeEventSource.latest.emit('payments');
    expect((await screen.findByRole('alert')).textContent).toContain('Could not check');
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('shows the newer of two reads of the first page, whichever answers last', async () => {
    const answers: ((page: FondPaymentPage) => void)[] = [];
    vi.mocked(fetchFondPayments).mockImplementation(
      () => new Promise((resolve) => void answers.push(resolve)),
    );
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    await FakeEventSource.latest.emit('payments');
    await FakeEventSource.latest.emit('payments');
    expect(answers).toHaveLength(3);
    await act(async () => answers[2]?.({ payments: [ALICE], next: null }));
    expect(await screen.findByText('Alice')).toBeTruthy();
    await act(async () => {
      answers[0]?.({ payments: [BOB], next: null });
      answers[1]?.({ payments: [PRIVATE], next: null });
    });
    expect(shown()).toEqual(['Alice']);
  });

  it('shows each answer while newer reads are still on their way', async () => {
    const answers: ((page: FondPaymentPage) => void)[] = [];
    vi.mocked(fetchFondPayments).mockImplementation(
      () => new Promise((resolve) => void answers.push(resolve)),
    );
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    await FakeEventSource.latest.emit('payments');
    await act(async () => answers[0]?.({ payments: [BOB], next: null }));
    expect(shown()).toEqual(['@bob']);
    await FakeEventSource.latest.emit('payments');
    await act(async () => answers[1]?.({ payments: [ALICE, BOB], next: null }));
    expect(shown()).toEqual(['Alice', '@bob']);
    await FakeEventSource.latest.emit('payments');
    await act(async () => answers[2]?.({ payments: [PRIVATE, ALICE, BOB], next: null }));
    expect(shown()).toEqual(['Private', 'Alice', '@bob']);
    expect(answers).toHaveLength(4);
  });

  it('keeps loading when the first read finds no Fond and a newer one is on its way', async () => {
    const answers: ((page: FondPaymentPage | null) => void)[] = [];
    vi.mocked(fetchFondPayments).mockImplementation(
      () => new Promise((resolve) => void answers.push(resolve)),
    );
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    await FakeEventSource.latest.emit('payments');
    await act(async () => answers[0]?.(null));
    expect(screen.getByText('Loading…')).toBeTruthy();
    await act(async () => answers[1]?.({ payments: [ALICE], next: null }));
    expect(shown()).toEqual(['Alice']);
  });

  it('shows the payments error when the read that replaced the first one fails', async () => {
    let rejectFirst: (reason: Error) => void = () => undefined;
    vi.mocked(fetchFondPayments)
      .mockImplementationOnce(() => new Promise((_, reject) => (rejectFirst = reject)))
      .mockRejectedValueOnce(new FondPaymentsError(503));
    renderWithLocale(<FondPaymentList username="tondo-fond" />);
    await FakeEventSource.latest.emit('payments');
    const text = 'Could not load the Fond payments. Please try again.';
    expect(await screen.findByText(text)).toBeTruthy();
    await act(async () => rejectFirst(new Error('503')));
    expect(screen.getByText(text)).toBeTruthy();
  });

  it('drops the answer of a read that ends after unmount', async () => {
    let answer: (page: FondPaymentPage | null) => void = () => undefined;
    vi.mocked(fetchFondPayments)
      .mockResolvedValueOnce(PAYMENTS)
      .mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const view = renderWithLocale(<FondPaymentList username="tondo-fond" />);
    await screen.findByText('Alice');
    for (const page of [PAYMENTS, null]) {
      await FakeEventSource.latest.emit('payments');
      view.unmount();
      await act(async () => answer(page));
    }
    expect(FakeEventSource.latest.readyState).toBe(FakeEventSource.CLOSED);
  });
});

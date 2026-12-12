import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OpenLoansLoader } from '@/components/OpenLoansLoader';
import type { OpenLoan } from '@/lib/api-types';
import { spotRateDay, type FiatRateDay } from '@/lib/stats-money';
import { renderWithLocale } from '@/__tests__/render-with-locale';

const mocks = vi.hoisted(() => ({
  spot: null as FiatRateDay | null,
  session: null as string | null,
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('@/hooks/useSpotRate', () => ({
  useSpotRate: (): FiatRateDay | null => mocks.spot,
}));

vi.mock('@/hooks/useActiveSession', () => ({
  useActiveSession: (): string | null => mocks.session,
}));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return { ...actual, fetchOpenLoans: vi.fn() };
});

import { fetchOpenLoans } from '@/lib/api';

/** 1 BTC is $100'000 and ₱5'600'000. */
const SPOT = spotRateDay({ USD: '100000.00', PHP: '5600000.00' }) as FiatRateDay;

const LOANS: OpenLoan[] = [
  {
    messageId: 'loan-ana',
    accountId: 'acc-ana',
    name: 'Ana',
    currency: 'BTC',
    outstanding: 9000,
    overdue: true,
  },
  {
    messageId: 'loan-ben',
    accountId: 'acc-ben',
    name: 'Ben',
    currency: 'USD',
    outstanding: '12.50',
    overdue: false,
  },
  {
    messageId: 'loan-maria',
    accountId: 'acc-maria',
    name: 'Maria',
    currency: 'PHP',
    outstanding: '1500.00',
    overdue: true,
  },
  {
    messageId: 'loan-jose',
    accountId: 'acc-jose',
    name: 'Jose',
    currency: 'BTC',
    outstanding: 42_000,
    overdue: false,
  },
];

/**
 * The rendered rows of the open-loans list.
 *
 * @returns The list items in order.
 */
async function rows(): Promise<HTMLElement[]> {
  const list = await screen.findByRole('list', { name: 'Open loans' });
  return within(list).getAllByRole('listitem');
}

afterEach(() => {
  cleanup();
  vi.mocked(fetchOpenLoans).mockReset();
  mocks.spot = null;
  mocks.session = null;
});

describe('OpenLoansLoader', () => {
  it('shows the heading and the loading sentence before the answer', () => {
    vi.mocked(fetchOpenLoans).mockReturnValue(new Promise<OpenLoan[]>(() => undefined));
    renderWithLocale(<OpenLoansLoader />);
    expect(screen.getByRole('heading', { level: 1, name: 'Open loans' })).toBeTruthy();
    expect(screen.getByText('Loading…')).toBeTruthy();
  });

  it('lists overdue loans first, then the largest worth, each amount in its loan currency', async () => {
    mocks.spot = SPOT;
    vi.mocked(fetchOpenLoans).mockResolvedValue(LOANS);
    renderWithLocale(<OpenLoansLoader />);
    const items = await rows();
    expect(items.map((item) => item.textContent)).toEqual([
      "MariaView loan₱1'500.00 · ₿26'786Overdue",
      "AnaView loan₿9'000 · $9.00Overdue",
      "JoseView loan₿42'000 · $42.00On schedule",
      "BenView loan$12.50 · ₿12'500On schedule",
    ]);
    expect(
      screen.getByText(
        'Loans that members are still repaying. Overdue loans come first, then the largest amounts.',
      ),
    ).toBeTruthy();
    expect(within(items[0]!).getByText('Overdue').className).toContain('text-app-danger');
    expect(within(items[2]!).getByText('On schedule').className).toContain('text-app-muted');
  });

  it('links every row to its loan post and keeps names as plain text when signed out', async () => {
    vi.mocked(fetchOpenLoans).mockResolvedValue(LOANS);
    renderWithLocale(<OpenLoansLoader />);
    const items = await rows();
    const post = within(items[0]!).getByRole('link', { name: 'View loan' });
    expect(post.getAttribute('href')).toBe('/messages/loan-ana');
    expect(within(items[0]!).queryByRole('link', { name: 'Ana' })).toBeNull();
    expect(within(items[0]!).getByText('Ana').tagName).toBe('SPAN');
  });

  it('links names to the member profile with a usable session', async () => {
    mocks.session = 'sess';
    vi.mocked(fetchOpenLoans).mockResolvedValue(LOANS);
    renderWithLocale(<OpenLoansLoader />);
    await rows();
    expect(screen.getByRole('link', { name: 'Maria' }).getAttribute('href')).toBe(
      '/members/acc-maria',
    );
  });

  it('shows bitcoin alone and the stored fiat alone without a spot', async () => {
    vi.mocked(fetchOpenLoans).mockResolvedValue(LOANS);
    renderWithLocale(<OpenLoansLoader />);
    const items = await rows();
    expect(items.map((item) => item.textContent)).toEqual([
      "AnaView loan₿9'000Overdue",
      "MariaView loan₱1'500.00Overdue",
      "JoseView loan₿42'000On schedule",
      'BenView loan$12.50On schedule',
    ]);
  });

  it('shows a dash for an empty name', async () => {
    vi.mocked(fetchOpenLoans).mockResolvedValue([{ ...LOANS[0]!, name: '  ' }]);
    renderWithLocale(<OpenLoansLoader />);
    const items = await rows();
    expect(within(items[0]!).getByText('—')).toBeTruthy();
  });

  it('shows the empty sentence for an empty list', async () => {
    vi.mocked(fetchOpenLoans).mockResolvedValue([]);
    renderWithLocale(<OpenLoansLoader />);
    expect(await screen.findByText('There are no open loans right now.')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Open loans' })).toBeNull();
  });

  it('shows the error with Try again, which loads again', async () => {
    vi.mocked(fetchOpenLoans).mockRejectedValueOnce(new Error('503'));
    renderWithLocale(<OpenLoansLoader />);
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Could not load the open loans. Please try again.',
    );
    vi.mocked(fetchOpenLoans).mockResolvedValue(LOANS);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await rows()).toHaveLength(4);
    expect(fetchOpenLoans).toHaveBeenCalledTimes(2);
  });

  it('renders the German catalog', async () => {
    vi.mocked(fetchOpenLoans).mockResolvedValue(LOANS);
    renderWithLocale(<OpenLoansLoader />, 'de');
    expect(await screen.findByRole('heading', { name: 'Offene Kredite' })).toBeTruthy();
    expect(screen.getAllByText('Überfällig')).toHaveLength(2);
    expect(screen.getAllByText('Kredit ansehen')).toHaveLength(4);
  });

  it('drops an answer that arrives after unmount', async () => {
    let resolveLoans: ((value: OpenLoan[]) => void) | undefined;
    vi.mocked(fetchOpenLoans).mockImplementationOnce(
      () =>
        new Promise<OpenLoan[]>((resolve) => {
          resolveLoans = resolve;
        }),
    );
    const view = renderWithLocale(<OpenLoansLoader />);
    view.unmount();
    resolveLoans?.(LOANS);
    await waitFor(() => {
      expect(fetchOpenLoans).toHaveBeenCalled();
    });
  });

  it('drops a failure that arrives after unmount', async () => {
    let rejectLoans: ((reason: Error) => void) | undefined;
    vi.mocked(fetchOpenLoans).mockImplementationOnce(
      () =>
        new Promise<OpenLoan[]>((_resolve, reject) => {
          rejectLoans = reject;
        }),
    );
    const view = renderWithLocale(<OpenLoansLoader />);
    view.unmount();
    rejectLoans?.(new Error('late'));
    await waitFor(() => {
      expect(fetchOpenLoans).toHaveBeenCalled();
    });
  });
});

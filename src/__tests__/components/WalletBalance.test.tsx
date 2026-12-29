import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WalletBalance } from '@/components/WalletBalance';
import { useSpotRate } from '@/hooks/useSpotRate';
import type { FiatRateDay } from '@/lib/stats-money';
import { renderWithLocale } from '@/__tests__/render-with-locale';

vi.mock('@/hooks/useSpotRate', () => ({
  useSpotRate: vi.fn(),
}));

vi.mock('@/components/WalletSetupNote', () => ({
  WalletSetupNote: () => <p role="alert">setup failed</p>,
}));

const RATE_DAY: FiatRateDay = {
  sats: 100_000_000,
  usd: '100000.00',
  chf: '80000.00',
  eur: '90000.00',
  php: '5600000.00',
};

beforeEach(() => {
  vi.mocked(useSpotRate).mockReset().mockReturnValue(null);
});

afterEach(cleanup);

describe('WalletBalance', () => {
  it('renders nothing while disabled and does not request a rate', () => {
    const { container } = renderWithLocale(
      <WalletBalance status="disabled" balanceSats={null} onRetry={vi.fn()} />,
    );
    expect(container.firstChild).toBeNull();
    expect(useSpotRate).toHaveBeenCalledWith(false);
  });

  it('renders the pending treatment without a button', () => {
    const { container } = renderWithLocale(
      <WalletBalance status="connecting" balanceSats={null} onRetry={vi.fn()} />,
    );
    expect(screen.getByRole('status').textContent).toBe('Opening your wallet…');
    expect(container.querySelector('svg')?.className.baseVal).toContain('animate-spin');
    expect(screen.queryByRole('button')).toBeNull();
    expect(useSpotRate).toHaveBeenCalledWith(false);
  });

  it('says the wallet is downloading while its code is still being downloaded', () => {
    renderWithLocale(
      <WalletBalance status="connecting" balanceSats={null} onRetry={vi.fn()} downloading />,
    );
    expect(screen.getByRole('status').textContent).toBe('Downloading wallet…');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('says a connected wallet still syncs as a status, without an amount or a button', () => {
    const { container } = renderWithLocale(
      <WalletBalance status="connecting" balanceSats={null} onRetry={vi.fn()} syncing />,
    );
    expect(screen.getByRole('status').textContent).toBe(
      'Your wallet is still syncing. This can take a few minutes. Your money is safe.',
    );
    expect(container.querySelector('.animate-spin')).not.toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(container.textContent).not.toContain('₿');
    expect(useSpotRate).toHaveBeenCalledWith(false);
  });

  it('shows the kept balance marked as updating while the wallet still syncs, then the synced one', () => {
    vi.mocked(useSpotRate).mockReturnValue(RATE_DAY);
    const view = renderWithLocale(
      <WalletBalance
        status="connecting"
        balanceSats={null}
        keptBalanceSats={21_000}
        onRetry={vi.fn()}
      />,
    );
    const status = screen.getByRole('status');
    expect(status.textContent).toBe('Updating…');
    expect(status.className).toContain('absolute');
    expect(status.querySelector('svg')?.className.baseVal).toContain('animate-spin');
    expect(useSpotRate).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole('button', { name: "₿21'000 $21.00" }));
    view.rerender(<WalletBalance status="ready" balanceSats={42_000} onRetry={vi.fn()} />);
    // The tapped order stays; only the figure and the mark change.
    expect(screen.getByRole('button', { name: "$42.00 ₿42'000" })).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('is a positioned box only while the balance is marked as updating', () => {
    const isPositioned = (): boolean =>
      screen.getByRole('region', { name: 'Balance' }).classList.contains('relative');
    const view = renderWithLocale(
      <WalletBalance
        status="connecting"
        balanceSats={null}
        keptBalanceSats={21_000}
        onRetry={vi.fn()}
      />,
    );
    expect(isPositioned()).toBe(true);
    view.rerender(<WalletBalance status="ready" balanceSats={42_000} onRetry={vi.fn()} />);
    expect(isPositioned()).toBe(false);
    view.rerender(<WalletBalance status="connecting" balanceSats={null} onRetry={vi.fn()} />);
    expect(isPositioned()).toBe(false);
    view.rerender(<WalletBalance status="error" balanceSats={null} onRetry={vi.fn()} />);
    expect(isPositioned()).toBe(false);
  });

  it('shows a kept balance of 0 as a figure', () => {
    renderWithLocale(
      <WalletBalance
        status="connecting"
        balanceSats={null}
        keptBalanceSats={0}
        onRetry={vi.fn()}
      />,
    );
    expect(screen.getByText('₿0')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Updating…');
  });

  it.each([
    ['en', 'Updating…'],
    ['de', 'Wird aktualisiert…'],
    ['es', 'Actualizando…'],
    ['fil', 'Ina-update…'],
  ] as const)('marks the kept balance in %s', (locale, text) => {
    renderWithLocale(
      <WalletBalance
        status="connecting"
        balanceSats={null}
        keptBalanceSats={21_000}
        onRetry={vi.fn()}
      />,
      locale,
    );
    expect(screen.getByRole('status').textContent).toBe(text);
  });

  it('renders bitcoin and preferred fiat with a usable rate', () => {
    vi.mocked(useSpotRate).mockReturnValue(RATE_DAY);
    renderWithLocale(<WalletBalance status="ready" balanceSats={21_000} onRetry={vi.fn()} />);
    const toggle = screen.getByRole('button', { name: "₿21'000 $21.00" });
    const [large, small] = Array.from(toggle.children);
    expect(large?.textContent).toBe("₿21'000");
    expect(large?.className).toContain('text-5xl');
    expect(small?.textContent).toBe('$21.00');
    expect(small?.className).toContain('text-app-muted');
    expect(useSpotRate).toHaveBeenCalledWith(true);
  });

  it('swaps the large figure between bitcoin and fiat on each tap', () => {
    vi.mocked(useSpotRate).mockReturnValue(RATE_DAY);
    renderWithLocale(<WalletBalance status="ready" balanceSats={21_000} onRetry={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: "₿21'000 $21.00" }));
    const swapped = screen.getByRole('button', { name: "$21.00 ₿21'000" });
    expect(swapped.children[0]?.textContent).toBe('$21.00');
    expect(swapped.children[0]?.className).toContain('text-5xl');
    expect(swapped.children[1]?.textContent).toBe("₿21'000");
    fireEvent.click(swapped);
    expect(screen.getByRole('button', { name: "₿21'000 $21.00" }).children[0]?.textContent).toBe(
      "₿21'000",
    );
  });

  it('renders only bitcoin without a usable rate', () => {
    renderWithLocale(<WalletBalance status="ready" balanceSats={21_000} onRetry={vi.fn()} />);
    expect(screen.getByText("₿21'000").className).toContain('text-5xl');
    expect(screen.queryByText('$21.00')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('keeps the ready region and label when the balance is unavailable', () => {
    renderWithLocale(<WalletBalance status="ready" balanceSats={null} onRetry={vi.fn()} />);
    const region = screen.getByRole('region', { name: 'Balance' });
    expect(region.textContent).toBe('Balance');
  });

  it('renders the error alert and calls retry', () => {
    const onRetry = vi.fn();
    renderWithLocale(<WalletBalance status="error" balanceSats={null} onRetry={onRetry} />);
    expect(screen.getByRole('alert').textContent).toBe(
      'Your wallet could not be opened. Please try again.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(useSpotRate).toHaveBeenCalledWith(false);
  });

  it('renders the inline setup note instead of the ordinary error controls', () => {
    const onRetry = vi.fn();
    renderWithLocale(
      <WalletBalance status="error" balanceSats={null} onRetry={onRetry} setupFailed />,
    );
    expect(screen.getByRole('alert').textContent).toBe('setup failed');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(onRetry).not.toHaveBeenCalled();
  });

  it('does not render prohibited implementation vocabulary', () => {
    vi.mocked(useSpotRate).mockReturnValue(RATE_DAY);
    for (const status of ['connecting', 'ready', 'error'] as const) {
      const { container, unmount } = renderWithLocale(
        <WalletBalance
          status={status}
          balanceSats={status === 'ready' ? 21_000 : null}
          onRetry={vi.fn()}
        />,
      );
      expect(container.textContent).not.toMatch(/Lightning|Spark|LNURL|zap|sats/i);
      unmount();
    }
  });

  it('renders the German strings', () => {
    renderWithLocale(
      <WalletBalance status="connecting" balanceSats={null} onRetry={vi.fn()} />,
      'de',
    );
    expect(screen.getByRole('region', { name: 'Guthaben' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Wallet wird geöffnet…');
  });
});

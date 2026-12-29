import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FiatPreferenceProvider } from '@/components/FiatPreferenceProvider';
import { LocaleProvider } from '@/components/LocaleProvider';
import { NumberFormatProvider } from '@/components/NumberFormatProvider';
import { WalletPaymentDetails } from '@/components/WalletPaymentDetails';
import { useShopChargeFigure } from '@/hooks/useShopChargeFigure';
import { usePaymentCounterparty } from '@/hooks/usePaymentCounterparty';
import { useSpotRateState } from '@/hooks/useSpotRate';
import { useWallet, type UseWalletResult } from '@/hooks/useWallet';
import { useWalletPayment, type WalletPaymentState } from '@/hooks/useWalletPayment';
import { openInSystemBrowser } from '@/lib/in-app-browser';
import { getCatalog } from '@/lib/messages';
import type { FiatRateDay } from '@/lib/stats-money';
import {
  REPAYMENT_BORROWER_VISUAL_HASH,
  REPAYMENT_BORROWER_VISUAL_MESSAGE_ID,
  REPAYMENT_BORROWER_VISUAL_PAYMENT,
  REPAYMENT_GIVER_VISUAL_HASH,
  REPAYMENT_GIVER_VISUAL_MESSAGE_ID,
  REPAYMENT_GIVER_VISUAL_PAYMENT,
  toFixturePayment,
  WALLET_PAYMENT_FIXTURES,
} from '@/lib/wallet/payment-fixtures';
import type { WalletPayment } from '@/lib/wallet/wallet-sdk';
import { useAuthStore } from '@/stores/auth-store';
import { renderWithLocale } from '@/__tests__/render-with-locale';

vi.mock('next/navigation', () => ({
  useSearchParams: (): URLSearchParams => new URLSearchParams('id=p1'),
}));
vi.mock('@/hooks/useSpotRate', () => {
  const useSpotRateState = vi.fn((_enabled?: boolean) => ({ rateDay: null, loading: false }));
  return {
    useSpotRateState,
    useSpotRate: (enabled?: boolean): FiatRateDay | null =>
      useSpotRateState(enabled).rateDay ?? null,
  };
});
vi.mock('@/hooks/useShopChargeFigure', () => ({
  useShopChargeFigure: vi.fn(() => ({ pending: false, figure: null })),
}));
vi.mock('@/hooks/useWalletPayment', () => ({ useWalletPayment: vi.fn() }));
vi.mock('@/hooks/usePaymentCounterparty', () => ({ usePaymentCounterparty: vi.fn() }));
vi.mock('@/lib/in-app-browser', () => ({ openInSystemBrowser: vi.fn() }));
vi.mock('@/hooks/useWallet', () => ({ useWallet: vi.fn() }));
vi.mock('@/components/WalletBalance', () => ({
  WalletBalance: ({ status, setupFailed }: { status: string; setupFailed?: boolean }) => (
    <p>
      Wallet {status}
      {setupFailed === true ? ' setup failed' : ''}
    </p>
  ),
}));

const RATE_DAY: FiatRateDay = {
  sats: 100_000_000,
  usd: '100000.00',
  chf: '80000.00',
  eur: '90000.00',
  php: '5600000.00',
};

/** The mapped fixture payment whose id starts with `prefix`. */
function fixture(prefix: string): WalletPayment {
  const found = WALLET_PAYMENT_FIXTURES.find((payment) => payment.id.startsWith(prefix));
  if (found === undefined) {
    throw new Error(`no fixture ${prefix}`);
  }
  return toFixturePayment(found);
}

const ZAP = 'f43f0362';
const SPARK_SEND = 'df98837c';
const ADDRESS_SEND = 'abe077a7';
const NOTE_RECEIVE = 'b6f8bc08';
const PENDING = '45c2cb5e';
const FAILED = '24c8b87e';
const DEPOSIT = '9bc2f53d';
const WITHDRAW = '71a0b382';

function walletWith(status: UseWalletResult['status']): UseWalletResult {
  return {
    status,
    balanceSats: null,
    retry: vi.fn(),
    downloading: false,
    syncing: false,
    setupFailed: false,
    retrying: false,
    keptBalanceSats: null,
  };
}

function show(state: WalletPaymentState): void {
  vi.mocked(useWalletPayment).mockReturnValue(state);
  renderWithLocale(<WalletPaymentDetails />);
}

function showPayment(payment: WalletPayment): void {
  show({ status: 'ready', payment });
}

/** The value cell of the summary or details row named `label`. */
function row(label: string): HTMLElement {
  const term = screen.getByText(label, { selector: 'dt' });
  return term.nextElementSibling as HTMLElement;
}

function openDetails(): void {
  fireEvent.click(screen.getByText('Details'));
}

beforeEach(() => {
  vi.mocked(usePaymentCounterparty).mockReset().mockReturnValue(null);
  vi.mocked(useShopChargeFigure).mockReset();
  vi.mocked(useShopChargeFigure).mockReturnValue({ pending: false, figure: null });
  vi.mocked(useSpotRateState).mockReset().mockReturnValue({ rateDay: RATE_DAY, loading: false });
  vi.mocked(openInSystemBrowser).mockReset();
  vi.mocked(useWallet).mockReturnValue(walletWith('ready'));
  useAuthStore.setState({ session: null, account: null });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, 'clipboard');
  useAuthStore.setState({ session: null, account: null });
  vi.unstubAllGlobals();
});

describe('WalletPaymentDetails', () => {
  it('shows the recipient for a sent payment without an existing address', () => {
    vi.mocked(usePaymentCounterparty).mockReturnValue({
      id: 'p1',
      accountId: 'acc_bob',
      username: 'bob',
    });
    showPayment({ ...fixture(SPARK_SEND), info: { invoice: 'spark1abc' } });
    expect(screen.getByRole('link', { name: 'bob@21.gifts' }).getAttribute('href')).toBe(
      '/members/acc_bob',
    );
    expect(screen.getAllByText('To', { selector: 'dt' })).toHaveLength(1);
    openDetails();
    expect(screen.queryByText('Payment request')).toBeNull();
  });

  it('keeps the existing To row when the counterparty is known', () => {
    vi.mocked(usePaymentCounterparty).mockReturnValue({
      id: 'p1',
      accountId: 'acc_bob',
      username: 'bob',
    });
    showPayment(fixture(ADDRESS_SEND));
    expect(screen.getAllByText('To', { selector: 'dt' })).toHaveLength(1);
    expect(row('To').textContent).toBe('bob@example.com');
    expect(screen.queryByRole('link', { name: 'bob@21.gifts' })).toBeNull();
    openDetails();
    expect(screen.getByText('Payment request')).toBeTruthy();
  });

  it('prefers the existing member address and member link over the lookup', () => {
    vi.mocked(usePaymentCounterparty).mockReturnValue({
      id: 'p1',
      accountId: 'acc_bob',
      username: 'bob',
    });
    showPayment({
      ...fixture(SPARK_SEND),
      info: { lnAddress: 'alice@21.gifts', memberAccountId: 'acc_alice' },
    });
    expect(screen.getAllByText('To', { selector: 'dt' })).toHaveLength(1);
    expect(
      within(row('To')).getByRole('link', { name: 'alice@21.gifts' }).getAttribute('href'),
    ).toBe('/members/acc_alice');
    expect(screen.queryByRole('link', { name: 'bob@21.gifts' })).toBeNull();
  });

  it('keeps a Spark request for an unknown counterparty', () => {
    showPayment({ ...fixture(SPARK_SEND), info: { invoice: 'spark1abc' } });
    openDetails();
    expect(screen.getByText('Payment request')).toBeTruthy();
  });

  it('hides a Spark request for a known incoming counterparty', () => {
    vi.mocked(usePaymentCounterparty).mockReturnValue({
      id: 'p1',
      accountId: 'acc_e2e',
      username: 'alice',
    });
    showPayment({ ...fixture(NOTE_RECEIVE), info: { invoice: 'spark1abc' } });
    openDetails();
    expect(screen.queryByText('Payment request')).toBeNull();
  });
  it('uses the 21.gifts host during server rendering', () => {
    vi.mocked(usePaymentCounterparty).mockReturnValue({
      id: 'p1',
      accountId: 'acc_e2e',
      username: 'alice',
    });
    vi.mocked(useWalletPayment).mockReturnValue({
      status: 'ready',
      payment: fixture(NOTE_RECEIVE),
    });
    vi.stubGlobal('window', undefined);
    try {
      const html = renderToString(
        <LocaleProvider locale="en" messages={getCatalog('en')}>
          <NumberFormatProvider initial="ch">
            <FiatPreferenceProvider initial="USD">
              <WalletPaymentDetails />
            </FiatPreferenceProvider>
          </NumberFormatProvider>
        </LocaleProvider>,
      );
      expect(html).toContain('alice@21.gifts');
      expect(html).toContain('/members/acc_e2e');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('shows a known sender as a member link on an incoming payment', () => {
    vi.mocked(usePaymentCounterparty).mockReturnValue({
      id: 'p1',
      accountId: 'acc_e2e',
      username: 'alice',
    });
    showPayment(fixture(NOTE_RECEIVE));
    expect(screen.getByText('From', { selector: 'dt' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'alice@21.gifts' }).getAttribute('href')).toBe(
      '/members/acc_e2e',
    );
  });

  it('labels the sender in German', () => {
    vi.mocked(usePaymentCounterparty).mockReturnValue({
      id: 'p1',
      accountId: 'acc_e2e',
      username: 'alice',
    });
    vi.mocked(useWalletPayment).mockReturnValue({
      status: 'ready',
      payment: fixture(NOTE_RECEIVE),
    });
    renderWithLocale(<WalletPaymentDetails />, 'de');
    expect(screen.getByText('Von', { selector: 'dt' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'alice@21.gifts' }).getAttribute('href')).toBe(
      '/members/acc_e2e',
    );
  });

  it('does not show a sender when lookup has no match or an empty username', () => {
    showPayment(fixture(NOTE_RECEIVE));
    expect(screen.queryByText('From', { selector: 'dt' })).toBeNull();
    cleanup();
    vi.mocked(usePaymentCounterparty).mockReturnValue({
      id: 'p1',
      accountId: 'acc_e2e',
      username: '',
    });
    showPayment(fixture(NOTE_RECEIVE));
    expect(screen.queryByText('From', { selector: 'dt' })).toBeNull();
  });

  it('does not show a sender for a sent payment without a lookup match', () => {
    showPayment(fixture(SPARK_SEND));
    expect(screen.queryByText('From', { selector: 'dt' })).toBeNull();
  });
  it('reads the id from the address and shows nothing while loading', () => {
    show({ status: 'loading' });
    expect(useWalletPayment).toHaveBeenCalledWith('p1');
    expect(screen.getByRole('heading', { level: 1, name: 'Payment' }).className).toContain(
      'sr-only',
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText('Date')).toBeNull();
  });

  it('shows the wallet state while the wallet is not open, and says not found without a wallet here', () => {
    vi.mocked(useWallet).mockReturnValue(walletWith('connecting'));
    show({ status: 'loading' });
    expect(screen.getByText('Wallet connecting')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    cleanup();
    vi.mocked(useWallet).mockReturnValue(walletWith('disabled'));
    show({ status: 'loading' });
    expect(screen.getByRole('alert').textContent).toBe('This payment could not be found.');
    expect(screen.queryByRole('button', { name: /^Wallet / })).toBeNull();
  });

  it('says when the payment could not be found', () => {
    show({ status: 'missing' });
    expect(screen.getByRole('alert').textContent).toBe('This payment could not be found.');
  });

  it('says when the payment could not be loaded and reads it again on Try again', () => {
    const retry = vi.fn();
    show({ status: 'error', retry });
    expect(screen.getByRole('alert').textContent).toBe(
      'This payment could not be loaded. Please try again.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('shows a loaded payment in bitcoin while the spot rate is still loading', () => {
    vi.mocked(useSpotRateState).mockReturnValue({ rateDay: null, loading: true });
    showPayment(fixture(ZAP));
    expect(screen.getByText("+₿2'100")).toBeTruthy();
    expect(screen.getByText('Date')).toBeTruthy();
    expect(screen.queryByText(/\$/)).toBeNull();
  });

  it('shows the stored PHP figure under a shop payment and none when the receipt has no figure', () => {
    const shop = {
      ...fixture(ZAP),
      info: { purpose: 'shop' as const, chargeId: 'chg_abc', lnAddress: 'shop@21.gifts' },
    };
    vi.mocked(useShopChargeFigure).mockReturnValue({
      pending: false,
      figure: { code: 'PHP', amount: '12.00' },
    });
    showPayment(shop);
    expect(screen.getByText("+₿2'100")).toBeTruthy();
    expect(screen.getAllByText('₱12.00').length).toBeGreaterThan(0);
    expect(screen.queryByText('$2.10')).toBeNull();
    expect(screen.queryByText(/\$/)).toBeNull();
    cleanup();
    vi.mocked(useShopChargeFigure).mockReturnValue({ pending: false, figure: null });
    showPayment(shop);
    expect(screen.getByText("+₿2'100")).toBeTruthy();
    expect(screen.queryByText('₱12.00')).toBeNull();
    expect(screen.getAllByText('$2.10').length).toBeGreaterThan(0);
  });

  it('keeps a shop amount in bitcoin while its receipt is still loading', () => {
    const shop = {
      ...fixture(ZAP),
      info: { purpose: 'shop' as const, chargeId: 'chg_abc', lnAddress: 'shop@21.gifts' },
    };
    vi.mocked(useShopChargeFigure).mockReturnValue({ pending: true, figure: null });
    showPayment(shop);
    expect(screen.getByText("+₿2'100")).toBeTruthy();
    expect(row('Amount').textContent).toBe("₿2'100");
    expect(screen.queryByText(/\$/)).toBeNull();
    expect(screen.queryByText('₱12.00')).toBeNull();
  });

  it('keeps a shop total on the stored figure plus the fee spot', () => {
    const shop = {
      ...fixture(ADDRESS_SEND),
      feesSats: 1_000,
      info: { purpose: 'shop' as const, chargeId: 'chg_fee' },
    };
    vi.mocked(useShopChargeFigure).mockReturnValue({
      pending: false,
      figure: { code: 'USD', amount: '12.00' },
    });
    showPayment(shop);
    expect(row('Amount').textContent).toBe("₿10'000 · $12.00");
    expect(row('Fee').textContent).toBe("₿1'000 · $1.00");
    expect(row('Total').textContent).toBe("₿11'000 · $13.00");
    expect(screen.queryByText('$11.00')).toBeNull();
    expect(screen.getByText("−₿10'000")).toBeTruthy();
    expect(screen.queryByText('$10.00')).toBeNull();
  });

  it('shows a shop total in another currency beside its own bitcoin plus the fee', () => {
    const shop = {
      ...fixture(ADDRESS_SEND),
      feesSats: 1_000,
      info: { purpose: 'shop' as const, chargeId: 'chg_fee' },
    };
    vi.mocked(useShopChargeFigure).mockReturnValue({
      pending: false,
      figure: { code: 'PHP', amount: '12.00' },
    });
    showPayment(shop);
    expect(row('Amount').textContent).toBe("₿10'000 · ₱12.00");
    expect(row('Fee').textContent).toBe("₿1'000 · $1.00");
    expect(row('Total').textContent).toBe("₱12.00 · ₿10'000 + ₿1'000 · $1.00");
    expect(screen.queryByText('$11.00')).toBeNull();
    expect(screen.queryByText('$13.00')).toBeNull();
  });

  it('keeps a shop total in bitcoin while the receipt is still loading', () => {
    const shop = {
      ...fixture(ADDRESS_SEND),
      feesSats: 1_000,
      info: { purpose: 'shop' as const, chargeId: 'chg_fee' },
    };
    vi.mocked(useShopChargeFigure).mockReturnValue({ pending: true, figure: null });
    showPayment(shop);
    expect(row('Amount').textContent).toBe("₿10'000");
    expect(row('Fee').textContent).toBe("₿1'000 · $1.00");
    expect(row('Total').textContent).toBe("₿11'000");
    expect(screen.getByText("−₿10'000")).toBeTruthy();
    expect(screen.queryByText('$10.00')).toBeNull();
    expect(screen.queryByText('$12.00')).toBeNull();
  });

  it('keeps a shop total on the stored figure when the fee spot is not loaded', () => {
    vi.mocked(useSpotRateState).mockReturnValue({ rateDay: null, loading: false });
    const shop = {
      ...fixture(ADDRESS_SEND),
      feesSats: 1_000,
      info: { purpose: 'shop' as const, chargeId: 'chg_fee' },
    };
    vi.mocked(useShopChargeFigure).mockReturnValue({
      pending: false,
      figure: { code: 'USD', amount: '12.00' },
    });
    showPayment(shop);
    expect(row('Amount').textContent).toBe("₿10'000 · $12.00");
    expect(row('Fee').textContent).toBe("₿1'000");
    expect(row('Total').textContent).toBe("$12.00 · ₿10'000 + ₿1'000");
  });

  it('adds a whole stored shop figure to the fee spot', () => {
    const shop = {
      ...fixture(ADDRESS_SEND),
      feesSats: 1_000,
      info: { purpose: 'shop' as const, chargeId: 'chg_fee' },
    };
    vi.mocked(useShopChargeFigure).mockReturnValue({
      pending: false,
      figure: { code: 'USD', amount: '12' },
    });
    showPayment(shop);
    expect(row('Amount').textContent).toBe("₿10'000 · $12.00");
    expect(row('Fee').textContent).toBe("₿1'000 · $1.00");
    expect(row('Total').textContent).toBe("₿11'000 · $13.00");
  });

  it('keeps the fee spot when the fee equals the shop charge', () => {
    const shop = {
      ...fixture(ADDRESS_SEND),
      feesSats: 10_000,
      info: { purpose: 'shop' as const, chargeId: 'chg_fee' },
    };
    vi.mocked(useShopChargeFigure).mockReturnValue({
      pending: false,
      figure: { code: 'USD', amount: '12.00' },
    });
    showPayment(shop);
    expect(row('Amount').textContent).toBe("₿10'000 · $12.00");
    expect(row('Fee').textContent).toBe("₿10'000 · $10.00");
    expect(row('Total').textContent).toBe("₿20'000 · $22.00");
  });

  it('keeps the fee spot while a matching shop receipt is still loading', () => {
    const shop = {
      ...fixture(ADDRESS_SEND),
      feesSats: 10_000,
      info: { purpose: 'shop' as const, chargeId: 'chg_fee' },
    };
    vi.mocked(useShopChargeFigure).mockReturnValue({ pending: true, figure: null });
    showPayment(shop);
    expect(row('Amount').textContent).toBe("₿10'000");
    expect(row('Fee').textContent).toBe("₿10'000 · $10.00");
    expect(row('Total').textContent).toBe("₿20'000");
  });

  it('shows the stored figure and the fee apart when the stored figure is not a decimal', () => {
    const shop = {
      ...fixture(ADDRESS_SEND),
      feesSats: 1_000,
      info: { purpose: 'shop' as const, chargeId: 'chg_fee' },
    };
    vi.mocked(useShopChargeFigure).mockReturnValue({
      pending: false,
      figure: { code: 'USD', amount: '' },
    });
    showPayment(shop);
    expect(row('Amount').textContent).toBe("₿10'000 · $0.00");
    expect(row('Fee').textContent).toBe("₿1'000 · $1.00");
    expect(row('Total').textContent).toBe("$0.00 · ₿10'000 + ₿1'000 · $1.00");
  });

  it('shows a received zap as a gift on the post: signed bitcoin amount and the message, without a key or note id', () => {
    showPayment(fixture(ZAP));
    expect(screen.getByText('Gift on your post')).toBeTruthy();
    expect(screen.getByText("+₿2'100")).toBeTruthy();
    expect(screen.getAllByText('$2.10').length).toBeGreaterThan(0);
    expect(screen.getByText('Completed').className).toContain('text-app-success');
    expect(screen.getByText('Great photo!')).toBeTruthy();
    expect(row('Type').textContent).toBe('Instant payment');
    expect(screen.queryByText('From', { selector: 'dt' })).toBeNull();
    expect(screen.queryByText('Post', { selector: 'dt' })).toBeNull();
    expect(document.body.textContent).not.toMatch(/npub1|note1|Zap/);
    expect(row('Amount').textContent).toBe("₿2'100 · $2.10");
    // A fee-less receive has no fee row, and a received payment shows no recipient node.
    expect(screen.queryByText('Fee', { selector: 'dt' })).toBeNull();
    expect(screen.queryByText('Recipient node', { selector: 'dt' })).toBeNull();
    expect(screen.queryByText('Payment request', { selector: 'dt' })).toBeNull();
    expect(screen.queryByText('Proof of payment', { selector: 'dt' })).toBeNull();
    openDetails();
    expect(row('Payment request').textContent).toMatch(/^lnbc/);
    expect(row('Proof of payment').textContent).toContain('…');
    expect(screen.queryByText('View on mempool.space')).toBeNull();
  });

  it('shows a Lightning-address send: To, the comment, and the bitcoin fee and total, without the node key', () => {
    showPayment(fixture(ADDRESS_SEND));
    expect(screen.getAllByText('bob@example.com')).toHaveLength(2);
    expect(screen.getByText("−₿10'000")).toBeTruthy();
    expect(screen.getByText('Thanks for dinner')).toBeTruthy();
    expect(row('To').textContent).toBe('bob@example.com');
    expect(within(row('To')).queryByRole('link')).toBeNull();
    expect(row('Fee').textContent).toBe('₿3 · $0.00');
    expect(row('Total').textContent).toBe("₿10'003 · $10.00");
    expect(screen.queryByText('Recipient node', { selector: 'dt' })).toBeNull();
    expect(screen.queryByText('Description', { selector: 'dt' })).toBeNull();
  });

  it('shows Free for a fee-less send and a received payment note', () => {
    showPayment(fixture(SPARK_SEND));
    expect(screen.getByText('Gift')).toBeTruthy();
    expect(row('Type').textContent).toBe('Wallet transfer');
    expect(row('To').textContent).toBe('@alice');
    const toLink = within(row('To')).getByRole('link', { name: '@alice' });
    expect(toLink.getAttribute('href')).toBe('/members/acc_e2e');
    expect(row('Fee').textContent).toBe('Free');
    expect(screen.queryByText('Total', { selector: 'dt' })).toBeNull();
    expect(screen.queryByText('Payment hash', { selector: 'dt' })).toBeNull();
    expect(document.body.textContent).not.toMatch(/zap:/);
    openDetails();
    expect(row('Payment hash').textContent).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/zap:/);
    openDetails();
    expect(screen.queryByText('Payment hash', { selector: 'dt' })).toBeNull();
    cleanup();
    showPayment(fixture(NOTE_RECEIVE));
    expect(screen.getByText('Happy birthday!')).toBeTruthy();
    expect(screen.getByText('Received')).toBeTruthy();
  });

  it('shows a sent heart with its filled accent icon and linked post instead of a gift title', async () => {
    const payment = fixture(SPARK_SEND);
    const paymentHash = payment.info.paymentHash as string;
    useAuthStore.setState({ session: 'session', account: null });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        Response.json({
          hearts: [
            {
              paymentHash: paymentHash.toLowerCase(),
              messageId: 'message-21',
              authorName: 'Ada',
              text: 'A thoughtful post',
              deleted: false,
            },
          ],
        }),
      ),
    );

    showPayment(payment);
    const post = await screen.findByRole('link', { name: 'Ada A thoughtful post' });
    expect(post.getAttribute('href')).toBe('/messages/message-21');
    expect(screen.getByText('Ada')).toBeTruthy();
    expect(screen.getByText('A thoughtful post').className).not.toContain('underline');
    expect(screen.getByText('A thoughtful post').className).toContain('line-clamp-3');
    expect(post.querySelector('.lucide-chevron-right')).toBeTruthy();
    const heartIcon = document.querySelector('.lucide-heart');
    expect(heartIcon?.getAttribute('fill')).toBe('currentColor');
    expect(heartIcon?.getAttribute('class')).toContain('text-app-accent');
    expect(screen.queryByText('Gift')).toBeNull();
    expect(screen.queryByText('Gift on your post')).toBeNull();
    expect(row('To').textContent).toBe('@alice');
    expect(within(row('To')).getByRole('link', { name: '@alice' }).getAttribute('href')).toBe(
      '/members/acc_e2e',
    );
  });

  it('keeps the gift title while the heart lookup is pending', () => {
    const payment = fixture(SPARK_SEND);
    useAuthStore.setState({ session: 'session', account: null });
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => undefined)),
    );

    showPayment(payment);
    expect(screen.getByText('Gift')).toBeTruthy();
    expect(row('To').textContent).toBe('@alice');
    expect(screen.queryByText('Sunday lunch')).toBeNull();
    expect(screen.queryByText('Ada')).toBeNull();
    expect(document.querySelector('.lucide-heart')).toBeNull();
    expect(document.querySelector('.lucide-arrow-up-right')).toBeTruthy();
  });

  it('shows a repayment received as giver: title, credit note, repayment day, and the repayment list, without the marker', async () => {
    const mapped = toFixturePayment(REPAYMENT_GIVER_VISUAL_PAYMENT);
    const payment = {
      ...mapped,
      senderComment: 'See you tomorrow',
      info: { ...mapped.info, description: 'Lightning memo' },
    };
    useAuthStore.setState({ session: 'session', account: null });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        Response.json({
          hearts: [],
          repayments: [
            {
              paymentHash: REPAYMENT_GIVER_VISUAL_HASH,
              messageId: REPAYMENT_GIVER_VISUAL_MESSAGE_ID,
              dayIndex: 2,
              termDays: 7,
              role: 'giver',
              authorName: 'Ben',
              text: 'New bike tyres',
              deleted: false,
            },
          ],
        }),
      ),
    );

    showPayment(payment);
    const note = await screen.findByRole('link', { name: 'Ben New bike tyres' });
    expect(note.getAttribute('href')).toBe(`/messages/${REPAYMENT_GIVER_VISUAL_MESSAGE_ID}`);
    expect(screen.getByText('Loan repayment')).toBeTruthy();
    const icon = document.querySelector('.lucide-hand-coins');
    expect(icon?.getAttribute('class')).toContain('text-app-accent');
    expect(document.querySelector('.lucide-heart')).toBeNull();
    expect(row('Repayment day').textContent).toBe('3 of 7');
    expect(screen.getByRole('link', { name: 'Repayment list' }).getAttribute('href')).toBe(
      `/messages/${REPAYMENT_GIVER_VISUAL_MESSAGE_ID}/repayment-list`,
    );
    expect(screen.queryByText('Gift on your post')).toBeNull();
    expect(screen.queryByText('Message')).toBeNull();
    expect(screen.queryByText('See you tomorrow')).toBeNull();
    expect(screen.queryByText('Description')).toBeNull();
    expect(screen.queryByText('Lightning memo')).toBeNull();
    expect(screen.queryByText(/repay:/)).toBeNull();
    expect(screen.getByText("+₿2'100")).toBeTruthy();
  });

  it('shows a repayment paid as borrower with only the day when the term is unknown', async () => {
    useAuthStore.setState({ session: 'session', account: null });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        Response.json({
          hearts: [],
          repayments: [
            {
              paymentHash: REPAYMENT_BORROWER_VISUAL_HASH,
              messageId: REPAYMENT_BORROWER_VISUAL_MESSAGE_ID,
              dayIndex: 4,
              termDays: null,
              role: 'borrower',
              authorName: 'Mia',
              text: '',
              deleted: true,
            },
          ],
        }),
      ),
    );

    showPayment({
      ...toFixturePayment(REPAYMENT_BORROWER_VISUAL_PAYMENT),
      senderComment: 'Day five',
    });
    const note = await screen.findByRole('link', { name: 'Mia' });
    const icon = document.querySelector('.lucide-hand-coins');
    expect(icon?.getAttribute('class')).toContain('text-app-accent');
    expect(document.querySelector('.lucide-heart')).toBeNull();
    expect(document.querySelector('.lucide-arrow-up-right')).toBeNull();
    expect(screen.queryByText('Message')).toBeNull();
    expect(screen.queryByText('Day five')).toBeNull();
    expect(note.getAttribute('href')).toBe(`/messages/${REPAYMENT_BORROWER_VISUAL_MESSAGE_ID}`);
    expect(screen.getByText('Loan repayment')).toBeTruthy();
    expect(screen.queryByText('Gift')).toBeNull();
    expect(row('Repayment day').textContent).toBe('5');
    expect(screen.getByRole('link', { name: 'Repayment list' }).getAttribute('href')).toBe(
      `/messages/${REPAYMENT_BORROWER_VISUAL_MESSAGE_ID}/repayment-list`,
    );
    expect(screen.getByText("−₿3'000")).toBeTruthy();
  });

  it('shows a received repayment as today while its lookup is out, without the marker', () => {
    useAuthStore.setState({ session: 'session', account: null });
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => undefined)),
    );

    showPayment(toFixturePayment(REPAYMENT_GIVER_VISUAL_PAYMENT));
    expect(screen.getByText('Gift on your post')).toBeTruthy();
    expect(screen.queryByText('Loan repayment')).toBeNull();
    expect(screen.queryByText('Repayment day')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Repayment list' })).toBeNull();
    expect(screen.queryByText('Message')).toBeNull();
    expect(screen.queryByText(/repay:/)).toBeNull();
    expect(document.querySelector('.lucide-hand-coins')).toBeNull();
  });

  it('names an empty heart post Post when the author and the text are empty', async () => {
    const payment = fixture(SPARK_SEND);
    const paymentHash = payment.info.paymentHash as string;
    useAuthStore.setState({ session: 'session', account: null });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        Response.json({
          hearts: [
            {
              paymentHash: paymentHash.toLowerCase(),
              messageId: 'message-empty',
              authorName: '',
              text: '',
              deleted: true,
            },
          ],
        }),
      ),
    );

    showPayment(payment);
    const post = await screen.findByRole('link', { name: 'Post' });
    expect(post.getAttribute('href')).toBe('/messages/message-empty');
    expect(post.textContent).toBe('');
    expect(screen.queryByRole('link', { name: 'message-empty' })).toBeNull();
    expect(screen.queryByText('Gift')).toBeNull();
    expect(document.body.textContent).not.toContain('message-empty');
  });

  it('keeps the gift title on a pending payment even when the lookup would hit', () => {
    const payment = { ...fixture(SPARK_SEND), status: 'pending' as const };
    const paymentHash = payment.info.paymentHash as string;
    useAuthStore.setState({ session: 'session', account: null });
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        hearts: [
          {
            paymentHash: paymentHash.toLowerCase(),
            messageId: 'message-pending',
            authorName: 'Ada',
            text: 'Sunday lunch',
            deleted: false,
          },
        ],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    showPayment(payment);
    expect(screen.getByText('Gift')).toBeTruthy();
    expect(screen.queryByText('Sunday lunch')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Ada Sunday lunch' })).toBeNull();
    expect(document.body.textContent).not.toContain('message-pending');
    expect(document.querySelector('.lucide-heart')).toBeNull();
    expect(document.querySelector('.lucide-arrow-up-right')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps the gift title when the settled lookup has no heart', async () => {
    useAuthStore.setState({ session: 'session', account: null });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ hearts: [] })));

    showPayment(fixture(SPARK_SEND));
    await waitFor(() => expect(screen.getByText('Gift')).toBeTruthy());
    expect(document.querySelector('.lucide-heart')).toBeNull();
    expect(document.querySelector('.lucide-arrow-up-right')).toBeTruthy();
  });

  it('shows a shop payment without a payment hash or the shop memo', () => {
    showPayment(fixture('0c892d4e'));
    expect(screen.getByText('Shop payment')).toBeTruthy();
    expect(screen.queryByText('Payment hash', { selector: 'dt' })).toBeNull();
    expect(document.body.textContent).not.toMatch(/pos:/);
    openDetails();
    expect(screen.queryByText('Payment hash', { selector: 'dt' })).toBeNull();
    expect(document.body.textContent).not.toMatch(/pos:/);
  });

  it('marks a pending send with its hint', () => {
    showPayment(fixture(PENDING));
    expect(screen.getByText('Pending').className).toContain('bg-app-notice');
    expect(
      screen.getByText(
        'Still on its way. The amount stays reserved until it arrives or comes back.',
      ),
    ).toBeTruthy();
    expect(row('Total').textContent).toContain("₿1'502");
  });

  it('strikes a failed send through, hides its fee, and says nothing left the wallet', () => {
    showPayment(fixture(FAILED));
    expect(screen.getByText('Failed').className).toContain('text-app-danger');
    expect(screen.getByText("−₿50'000").className).toContain('line-through');
    expect(screen.getByText('Nothing left your wallet.')).toBeTruthy();
    expect(screen.queryByText('Fee', { selector: 'dt' })).toBeNull();
    expect(screen.queryByText('Total', { selector: 'dt' })).toBeNull();
  });

  it('shows a deposit with what arrived on-chain, the transaction, and the output, and links to mempool.space through the warning', () => {
    showPayment(fixture(DEPOSIT));
    expect(screen.getByText('On-chain deposit', { selector: 'p' })).toBeTruthy();
    expect(row('Fee').textContent).toContain('₿254');
    expect(row('Arrived on-chain').textContent).toContain("₿44'000");
    openDetails();
    expect(row('Output').textContent).toBe('1');
    expect(screen.getByRole('button', { name: 'Copy Output' })).toBeTruthy();
    expect(row('Transaction').textContent).toContain('…');
    const link = screen.getByRole('link', { name: 'View on mempool.space' });
    const url = link.getAttribute('href') as string;
    expect(url).toMatch(/^https:\/\/mempool\.space\/tx\/[0-9a-f]{64}$/);
    fireEvent.click(link);
    const dialog = screen.getByRole('dialog', { name: 'Open external link?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(openInSystemBrowser).not.toHaveBeenCalled();
    fireEvent.click(link);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Open link' }));
    expect(openInSystemBrowser).toHaveBeenCalledWith(url);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows a withdrawal with its network fee and total', () => {
    showPayment(fixture(WITHDRAW));
    expect(screen.getByText('On-chain withdrawal', { selector: 'p' })).toBeTruthy();
    expect(row('Total').textContent).toContain("₿41'840");
    expect(screen.queryByText('Output', { selector: 'dt' })).toBeNull();
    openDetails();
    expect(screen.queryByText('Output', { selector: 'dt' })).toBeNull();
  });

  it('shows the description row when the title is not the description, and the other method, without a rate', () => {
    vi.mocked(useSpotRateState).mockReturnValue({ rateDay: null, loading: false });
    showPayment({
      ...fixture(DEPOSIT),
      method: 'other',
      feesSats: 0,
      info: {
        description: 'Refund',
        zap: { senderPubkey: 'ab'.repeat(32), content: '', noteId: null },
      },
    });
    expect(row('Description').textContent).toBe('Refund');
    expect(row('Type').textContent).toBe('Payment');
    expect(screen.queryByText('Post', { selector: 'dt' })).toBeNull();
    expect(screen.queryByText('Message')).toBeNull();
    expect(screen.queryByText(/\$/)).toBeNull();
  });

  it('keeps the description row under a Lightning address title, and drops it when the description is the title', () => {
    showPayment({
      ...fixture(SPARK_SEND),
      info: { lnAddress: 'bob@example.com', description: 'Coffee' },
    });
    expect(screen.getByText('bob@example.com', { selector: 'p' })).toBeTruthy();
    expect(row('Description').textContent).toBe('Coffee');
    cleanup();
    showPayment({ ...fixture(SPARK_SEND), info: { description: 'Coffee' } });
    expect(screen.getByText('Coffee', { selector: 'p' })).toBeTruthy();
    expect(screen.queryByText('Description', { selector: 'dt' })).toBeNull();
  });

  it('copies a value with the icon-only Copy and confirms for two seconds; a refused clipboard keeps Copy', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const payment = fixture(SPARK_SEND);
    showPayment(payment);
    openDetails();
    const copy = screen.getByRole('button', { name: 'Copy Payment ID' });
    expect(copy.textContent).toBe('');
    await act(async () => {
      fireEvent.click(copy);
      await Promise.resolve();
    });
    expect(writeText).toHaveBeenCalledWith(payment.id);
    expect(screen.getByText('Copied')).toBeTruthy();
    expect(copy.querySelector('svg')?.getAttribute('class')).toContain('text-app-success');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    expect(screen.queryByText('Copied')).toBeNull();
    writeText.mockRejectedValueOnce(new Error('denied'));
    await act(async () => {
      fireEvent.click(copy);
      await Promise.resolve();
    });
    expect(screen.queryByText('Copied')).toBeNull();
  });

  it('hides a loaded payment while the wallet is not open and shows the wallet state instead', () => {
    vi.mocked(useWallet).mockReturnValue(walletWith('error'));
    showPayment(fixture(ZAP));
    expect(screen.queryByText("+₿2'100")).toBeNull();
    expect(screen.getByText('Wallet error')).toBeTruthy();
  });
});

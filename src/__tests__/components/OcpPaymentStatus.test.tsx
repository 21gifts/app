import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OcpPaymentNotices, OcpPaymentStatus } from '@/components/OcpPaymentStatus';
import { settleOcpPayment } from '@/lib/wallet/ocp-payment';
import { renderWithLocale } from '@/__tests__/render-with-locale';
import {
  OCP_PAYMENTS_KEY,
  readOcpPayments,
  useOcpPaymentStore,
  type OcpPayment,
} from '@/stores/ocp-payment-store';
import { useWalletStore } from '@/stores/wallet-store';

vi.mock('@/lib/wallet/ocp-payment', () => ({
  settleOcpPayment: vi.fn(() => Promise.resolve()),
}));

const ID = '0190a8c2-3f4b-7d1e-8a6c-5b2f9e0d4c71';

function payment(state: OcpPayment['state'], patch: Partial<OcpPayment> = {}): OcpPayment {
  return {
    transferId: ID,
    wallet: 'id',
    method: 'Spark',
    payUrl: 'https://pay.example/l',
    payment: 'p1',
    quoteId: 'q1',
    proofUrl: 'https://pay.example/tx',
    statusUrl: null,
    amountSats: 7_000,
    recipient: 'Example Store',
    figure: null,
    startedAt: Date.now(),
    state,
    reportedAgain: false,
    dismissed: false,
    ...patch,
  };
}

function store(...payments: OcpPayment[]): void {
  window.localStorage.setItem(OCP_PAYMENTS_KEY, JSON.stringify(payments));
  readOcpPayments();
}

beforeEach(() => {
  window.localStorage.clear();
  useOcpPaymentStore.setState({ payments: [] });
  useWalletStore.setState({ identityPubkey: 'id' });
  vi.mocked(settleOcpPayment).mockClear();
});

afterEach(() => {
  cleanup();
  useWalletStore.setState({ identityPubkey: null });
});

describe('OcpPaymentStatus', () => {
  it.each([
    ['sending', 'Checking whether your payment went out. Do not pay again.', false],
    ['sent', 'Your payment was sent. The shop is checking it. You can close this.', false],
    ['accepted', 'Paid. The shop has received your payment.', false],
    ['unsent', 'Nothing was sent from your wallet. You can scan the code again.', false],
    [
      'unconfirmed',
      'Your payment was sent, but the shop has not confirmed it. Do not pay again. Show the shop this transfer number.',
      true,
    ],
  ] as const)('tells how a payment stands when it is %s', (state, text, numbered) => {
    renderWithLocale(<OcpPaymentStatus payment={payment(state)} />);
    expect(screen.getByRole('status').textContent).toBe(text);
    expect(screen.queryByText(`Transfer number: ${ID}`) !== null).toBe(numbered);
    const again = screen.queryByRole('button', { name: 'Check again' });
    expect(again !== null).toBe(state === 'sending' || state === 'sent');
  });

  it('looks at an open payment again when the payer asks', () => {
    renderWithLocale(<OcpPaymentStatus payment={payment('sent')} />);
    expect(settleOcpPayment).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(vi.mocked(settleOcpPayment).mock.calls).toEqual([[ID]]);
  });

  it('tells a payer whose transfer was refused, with its number', () => {
    renderWithLocale(<OcpPaymentStatus payment={payment('refused')} />);
    expect(screen.getByRole('alert').textContent).toContain('the shop did not accept it');
    expect(screen.getByRole('alert').textContent).toContain('Do not pay again');
    expect(screen.getByText(`Transfer number: ${ID}`)).toBeTruthy();
  });
});

describe('OcpPaymentNotices', () => {
  it('renders nothing without a payment the payer has to see', () => {
    store(
      payment('accepted'),
      payment('refused', { transferId: crypto.randomUUID(), dismissed: true }),
      payment('refused', { transferId: crypto.randomUUID(), wallet: 'another wallet' }),
    );
    const { container } = renderWithLocale(<OcpPaymentNotices />);
    expect(container.textContent).toBe('');
  });

  it('shows an open payment without Done and a refused one until it is closed', () => {
    store(payment('refused'), payment('sent', { transferId: crypto.randomUUID() }));
    renderWithLocale(<OcpPaymentNotices />);
    expect(screen.getByRole('region', { name: 'Payments at shops' })).toBeTruthy();
    expect(screen.getAllByText('Example Store')).toHaveLength(2);
    expect(screen.getAllByText("₿7'000")).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('status').textContent).toContain('The shop is checking it');
    expect(readOcpPayments()[0]?.dismissed).toBe(true);
  });

  it('shows a payment of a wallet without a known key', () => {
    useWalletStore.setState({ identityPubkey: null });
    store(payment('unsent', { wallet: '' }));
    renderWithLocale(<OcpPaymentNotices />);
    expect(screen.getByRole('status')).toBeTruthy();
  });
});

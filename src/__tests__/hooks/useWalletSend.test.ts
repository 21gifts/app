import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  WALLET_SEND_PIN_OPEN_MS,
  WALLET_SEND_VISUAL_FIXTURE,
  useWalletSend,
  walletSendBounds,
} from '@/hooks/useWalletSend';
import { LnurlRelayError, postLnurlInvoice, postLnurlPayRequest } from '@/lib/api';
import type { LnurlPayRequest } from '@/lib/api-types';
import { encodeLnurl } from '@/lib/lnurl';
import {
  waitOcpStatus,
  type OcpDetails,
  type OcpFinalStatus,
  type OcpPayRequest,
  type OcpWalletMethod,
} from '@/lib/open-crypto-pay';
import { fetchMemberSparkInvoice, fetchShopChargeFiat, fetchShopChargeInvoice } from '@/lib/pos';
import {
  getOcpDetails,
  readOcpOffer,
  sendOcpPayment,
  startedOcpPayment,
  type OcpDetailsResult,
} from '@/lib/wallet/ocp-payment';
import type { OnchainSpeed, WalletTarget } from '@/lib/wallet/wallet-sdk';
import { retryWalletSetup } from '@/lib/wallet/wallet-setup';
import {
  connectWallet,
  parseWalletInput,
  payFromWallet,
  type WalletPayResult,
  type WalletSendResult,
} from '@/lib/wallet/wallet-service';
import { reportPaymentFailure, type PaymentFailure } from '@/lib/wallet/payment-failure';
import { setWalletUsable } from '@/__tests__/wallet-pay-fixture';
import { useAuthStore } from '@/stores/auth-store';
import {
  OCP_PAYMENTS_KEY,
  readOcpPayments,
  useOcpPaymentStore,
  type OcpPayment,
} from '@/stores/ocp-payment-store';
import { useWalletStore } from '@/stores/wallet-store';

vi.mock('@/lib/wallet/wallet-service', () => ({
  connectWallet: vi.fn(),
  parseWalletInput: vi.fn(),
  payFromWallet: vi.fn(),
}));

vi.mock('@/lib/wallet/payment-failure', () => ({ reportPaymentFailure: vi.fn() }));

vi.mock('@/lib/wallet/ocp-payment', () => ({
  getOcpDetails: vi.fn(),
  readOcpOffer: vi.fn(),
  sendOcpPayment: vi.fn(),
  startedOcpPayment: vi.fn(),
}));

vi.mock('@/lib/open-crypto-pay', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/open-crypto-pay')>()),
  waitOcpStatus: vi.fn(),
}));

vi.mock('@/lib/wallet/wallet-setup', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/wallet/wallet-setup')>()),
  retryWalletSetup: vi.fn(),
}));

vi.mock('@/lib/pos', () => ({
  fetchShopChargeFiat: vi.fn(),
  fetchShopChargeInvoice: vi.fn(),
  fetchMemberSparkInvoice: vi.fn(),
}));

vi.mock('@/components/FiatPreferenceProvider', () => ({
  useFiatPreference: (): { fiat: 'USD'; setFiat: () => void } => ({
    fiat: 'USD',
    setFiat: () => undefined,
  }),
}));

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  postLnurlPayRequest: vi.fn(),
  postLnurlInvoice: vi.fn(),
}));

const ORIGINAL_E2E_NOW = process.env.NEXT_PUBLIC_E2E_NOW;
const ORIGINAL_BREEZ_KEY = process.env.NEXT_PUBLIC_BREEZ_API_KEY;

const LNURL: WalletTarget = {
  type: 'lnurl',
  request: { details: { callback: 'x' } },
  minSats: 10,
  maxSats: 1_000,
  commentMaxLength: 5,
  recipient: 'bob@pay.example',
};

/** A prepare the SDK refused. */
const FAILED: PaymentFailure = {
  stage: 'prepare',
  reason: 'sdk_error',
  method: 'lightning',
  amountSats: null,
  feeSats: null,
};
/** A balance too low for amount and fee. */
const LOW: PaymentFailure = { ...FAILED, reason: 'insufficient' };
/** An amount below the SDK minimum for a base-chain address. */
const BELOW: PaymentFailure = { ...FAILED, reason: 'below_minimum', method: 'onchain' };
/** A base-chain fee quote that ran out. */
const EXPIRED: PaymentFailure = {
  ...FAILED,
  stage: 'confirm',
  reason: 'expired',
  method: 'onchain',
};

function target(value: WalletTarget): void {
  vi.mocked(parseWalletInput).mockResolvedValue({ kind: 'target', target: value });
}

function confirmWith(send: () => Promise<WalletSendResult>): WalletPayResult {
  return { kind: 'confirm', amountSats: 2_100, feeSats: 1, method: 'lightning', send };
}

async function typeAndSubmit(
  result: { current: ReturnType<typeof useWalletSend> },
  text: string,
): Promise<void> {
  act(() => {
    result.current.setText(text);
  });
  await act(async () => {
    result.current.submitInput();
  });
}

beforeEach(() => {
  useAuthStore.setState({ session: null, account: null });
  setWalletUsable();
  window.history.replaceState({}, '', '/wallet');
  delete process.env.NEXT_PUBLIC_E2E_NOW;
  vi.mocked(parseWalletInput).mockReset();
  vi.mocked(payFromWallet).mockReset();
  vi.mocked(connectWallet).mockReset();
  useWalletStore.setState({ setupFailedSession: null });
  vi.mocked(retryWalletSetup).mockReset();
  vi.mocked(postLnurlPayRequest).mockReset();
  vi.mocked(postLnurlInvoice).mockReset();
  vi.mocked(fetchShopChargeInvoice).mockReset();
  vi.mocked(fetchShopChargeInvoice).mockResolvedValue({ kind: 'none' });
  vi.mocked(fetchShopChargeFiat).mockReset().mockResolvedValue(null);
  vi.mocked(readOcpOffer).mockReset().mockResolvedValue({ kind: 'plain' });
  vi.mocked(getOcpDetails).mockReset();
  vi.mocked(sendOcpPayment).mockReset();
  vi.mocked(startedOcpPayment).mockReset().mockReturnValue(null);
  vi.mocked(waitOcpStatus)
    .mockReset()
    .mockReturnValue(new Promise(() => undefined));
  window.localStorage.clear();
  useOcpPaymentStore.setState({ payments: [] });
  vi.mocked(fetchMemberSparkInvoice).mockReset();
  vi.mocked(fetchMemberSparkInvoice).mockResolvedValue(null);
  vi.mocked(reportPaymentFailure).mockClear();
  useAuthStore.setState({ session: 'sess' });
});

afterEach(() => {
  cleanup();
  if (ORIGINAL_E2E_NOW === undefined) {
    delete process.env.NEXT_PUBLIC_E2E_NOW;
  } else {
    process.env.NEXT_PUBLIC_E2E_NOW = ORIGINAL_E2E_NOW;
  }
  if (ORIGINAL_BREEZ_KEY === undefined) {
    delete process.env.NEXT_PUBLIC_BREEZ_API_KEY;
  } else {
    process.env.NEXT_PUBLIC_BREEZ_API_KEY = ORIGINAL_BREEZ_KEY;
  }
});

describe('walletSendBounds', () => {
  it('uses the receiver bounds for an LNURL and 1 sat upward otherwise', () => {
    expect(walletSendBounds(LNURL as Extract<WalletTarget, { type: 'lnurl' }>)).toEqual({
      min: 10,
      max: 1_000,
    });
    expect(
      walletSendBounds({ type: 'request', input: 'sp1', amountSats: null, recipient: 'sp1' }),
    ).toEqual({ min: 1, max: Number.MAX_SAFE_INTEGER });
  });
});

describe('walletSendBounds relay', () => {
  it('uses the receiver bounds for an outside address', () => {
    expect(
      walletSendBounds({
        type: 'relay',
        target: 'bob@example.com',
        minSats: 2,
        maxSats: 9,
        commentMaxLength: 0,
        recipient: 'bob@example.com',
      }),
    ).toEqual({ min: 2, max: 9 });
  });
});

describe('useWalletSend input', () => {
  it('starts on the input step', () => {
    const { result } = renderHook(() => useWalletSend());
    expect(result.current.state).toEqual({ step: 'input', error: null });
    expect(result.current.busy).toBe(false);
    expect(result.current.cancel()).toBe(false);
  });

  it('prepares a request with an amount and confirms with amount, fee, and recipient', async () => {
    target({ type: 'request', input: 'lnbc1', amountSats: 21, recipient: 'Coffee' });
    vi.mocked(payFromWallet).mockResolvedValue(confirmWith(async () => ({ kind: 'paid' })));
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, ' lnbc1 ');
    expect(parseWalletInput).toHaveBeenCalledWith(' lnbc1 ');
    expect(payFromWallet).toHaveBeenCalledWith({ type: 'input', input: 'lnbc1' });
    expect(result.current.state).toEqual({
      step: 'confirm',
      recipient: 'Coffee',
      amountSats: 2_100,
      feeSats: 1,
    });
  });

  it('passes an amount taken from a BIP21 URI to prepare', async () => {
    target({
      type: 'request',
      input: 'sp1',
      amountSats: 2_100,
      recipient: 'sp1',
      amountFromUri: true,
    });
    vi.mocked(payFromWallet).mockResolvedValue(confirmWith(async () => ({ kind: 'paid' })));
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'bitcoin:?sp=sp1&amount=0.000021');
    expect(payFromWallet).toHaveBeenCalledWith({ type: 'input', input: 'sp1', amountSats: 2_100 });
    expect(result.current.state.step).toBe('confirm');
  });

  it.each([
    [{ kind: 'unreachable' } as const, 'unreachable'],
    [{ kind: 'invalid' } as const, 'invalid'],
    [{ kind: 'unlock' } as const, 'failed'],
  ])('shows an alert for %o', async (parsed, error) => {
    vi.mocked(parseWalletInput).mockResolvedValue(parsed);
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'x');
    expect(result.current.state).toEqual({ step: 'input', error });
    act(() => {
      result.current.setText('y');
    });
    expect(result.current.state).toEqual({ step: 'input', error: null });
  });

  it('says an input the wallet does not pay is not supported', async () => {
    const { result } = renderHook(() => useWalletSend());
    target({ type: 'unsupported' });
    await typeAndSubmit(result, 'lnurlw');
    expect(result.current.state).toEqual({ step: 'input', error: 'unsupported' });
    expect(payFromWallet).not.toHaveBeenCalled();
  });

  it('keeps the state when text changes without an alert', () => {
    const { result } = renderHook(() => useWalletSend());
    const before = result.current.state;
    act(() => {
      result.current.setText('abc');
    });
    expect(result.current.state).toBe(before);
    expect(result.current.text).toBe('abc');
  });

  it('maps a prepare failure and insufficient balance to input alerts', async () => {
    target({ type: 'request', input: 'lnbc1', amountSats: 21, recipient: 'r' });
    vi.mocked(payFromWallet).mockResolvedValueOnce({ kind: 'failed', failure: FAILED });
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'lnbc1');
    expect(result.current.state).toEqual({ step: 'input', error: 'failed' });
    vi.mocked(payFromWallet).mockResolvedValueOnce({ kind: 'insufficient', failure: LOW });
    await typeAndSubmit(result, 'lnbc1');
    expect(result.current.state).toEqual({ step: 'input', error: 'insufficient' });
  });

  it('ignores a second submit while reading', async () => {
    vi.mocked(parseWalletInput).mockReturnValue(new Promise(() => undefined));
    const { result } = renderHook(() => useWalletSend());
    act(() => {
      result.current.setText('x');
    });
    act(() => {
      result.current.submitInput();
    });
    expect(result.current.busy).toBe(true);
    act(() => {
      result.current.submitInput();
    });
    expect(parseWalletInput).toHaveBeenCalledTimes(1);
  });
});

describe('useWalletSend sendTo', () => {
  const FOND: WalletTarget = { ...LNURL, recipient: 'tondo-fond@21.gifts' };

  it('reads a given address at once, like a pasted one, and opens its amount step', async () => {
    target(FOND);
    const { result } = renderHook(() => useWalletSend());
    await act(async () => {
      result.current.sendTo('tondo-fond@21.gifts');
    });
    expect(result.current.text).toBe('tondo-fond@21.gifts');
    expect(fetchShopChargeInvoice).toHaveBeenCalledWith('tondo-fond');
    expect(parseWalletInput).toHaveBeenCalledWith('tondo-fond@21.gifts');
    expect(result.current.state).toMatchObject({
      step: 'amount',
      target: { type: 'lnurl', member: 'tondo-fond', recipient: 'tondo-fond@21.gifts' },
      amountError: false,
    });
  });

  it('does nothing while a read runs or a step is open', async () => {
    vi.mocked(parseWalletInput).mockReturnValue(new Promise(() => undefined));
    const { result } = renderHook(() => useWalletSend());
    await act(async () => {
      result.current.sendTo('tondo-fond@21.gifts');
    });
    expect(result.current.busy).toBe(true);
    act(() => {
      result.current.sendTo('other@21.gifts');
    });
    expect(result.current.text).toBe('tondo-fond@21.gifts');
    expect(parseWalletInput).toHaveBeenCalledTimes(1);

    vi.mocked(parseWalletInput).mockReset();
    target(FOND);
    const second = renderHook(() => useWalletSend()).result;
    await act(async () => {
      second.current.sendTo('tondo-fond@21.gifts');
    });
    expect(second.current.state.step).toBe('amount');
    act(() => {
      second.current.sendTo('other@21.gifts');
    });
    expect(second.current.text).toBe('tondo-fond@21.gifts');
    expect(parseWalletInput).toHaveBeenCalledTimes(1);
  });

  it('does nothing under a visual pin', () => {
    window.history.replaceState({}, '', '/wallet?visual=send-input');
    process.env.NEXT_PUBLIC_E2E_NOW = '2026-01-07T12:00:00.000Z';
    const { result } = renderHook(() => useWalletSend());
    act(() => {
      result.current.sendTo('tondo-fond@21.gifts');
    });
    expect(result.current.text).toBe('');
    expect(fetchShopChargeInvoice).not.toHaveBeenCalled();
    expect(parseWalletInput).not.toHaveBeenCalled();
  });
});

describe('useWalletSend amount', () => {
  it('asks an LNURL receiver for an amount within bounds and a trimmed, capped comment', async () => {
    target(LNURL);
    vi.mocked(payFromWallet).mockResolvedValue(confirmWith(async () => ({ kind: 'paid' })));
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'bob@21.gifts');
    expect(result.current.state).toMatchObject({ step: 'amount', amountError: false });
    act(() => {
      result.current.submitAmount(5);
    });
    expect(result.current.state).toMatchObject({ step: 'amount', amountError: true });
    act(() => {
      result.current.submitAmount(null);
    });
    expect(result.current.state).toMatchObject({ amountError: true });
    act(() => {
      result.current.submitAmount(2_000);
    });
    expect(payFromWallet).not.toHaveBeenCalled();
    act(() => {
      result.current.setComment('  Thanks a lot ');
    });
    await act(async () => {
      result.current.submitAmount(100);
    });
    expect(payFromWallet).toHaveBeenCalledWith({
      type: 'lnurl',
      request: (LNURL as Extract<WalletTarget, { type: 'lnurl' }>).request,
      amountSats: 100,
      comment: 'Thank',
    });
    expect(result.current.state).toMatchObject({ step: 'confirm', recipient: 'bob@21.gifts' });
  });

  it('sends no comment when it is blank', async () => {
    target(LNURL);
    vi.mocked(payFromWallet).mockResolvedValue({ kind: 'failed', failure: FAILED });
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'bob@21.gifts');
    await act(async () => {
      result.current.submitAmount(100);
    });
    expect(payFromWallet).toHaveBeenCalledWith({
      type: 'lnurl',
      request: (LNURL as Extract<WalletTarget, { type: 'lnurl' }>).request,
      amountSats: 100,
    });
  });

  it('asks for an amount for a request without one (and for a zero amount)', async () => {
    target({ type: 'request', input: 'sp1', amountSats: null, recipient: 'sp1' });
    vi.mocked(payFromWallet).mockResolvedValue(confirmWith(async () => ({ kind: 'paid' })));
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'sp1');
    expect(result.current.state).toMatchObject({ step: 'amount' });
    await act(async () => {
      result.current.submitAmount(500);
    });
    expect(payFromWallet).toHaveBeenCalledWith({ type: 'input', input: 'sp1', amountSats: 500 });
    act(() => {
      result.current.cancel();
    });
    target({ type: 'request', input: 'lnbc0', amountSats: 0, recipient: 'r' });
    await typeAndSubmit(result, 'lnbc0');
    expect(result.current.state).toMatchObject({ step: 'amount' });
  });

  it('ignores an amount outside the amount step', () => {
    const { result } = renderHook(() => useWalletSend());
    act(() => {
      result.current.submitAmount(100);
    });
    expect(payFromWallet).not.toHaveBeenCalled();
  });

  it('cancel returns to input and drops a late prepare result', async () => {
    target(LNURL);
    let finish: (value: WalletPayResult) => void = () => undefined;
    vi.mocked(payFromWallet).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'bob@21.gifts');
    act(() => {
      result.current.submitAmount(100);
    });
    let closed = false;
    act(() => {
      closed = result.current.cancel();
    });
    expect(closed).toBe(true);
    expect(result.current.state).toEqual({ step: 'input', error: null });
    await act(async () => {
      finish(confirmWith(async () => ({ kind: 'paid' })));
    });
    expect(result.current.state).toEqual({ step: 'input', error: null });
  });

  it('drops a late parse result after unmount', async () => {
    let finish: (value: Awaited<ReturnType<typeof parseWalletInput>>) => void = () => undefined;
    vi.mocked(parseWalletInput).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { result, unmount } = renderHook(() => useWalletSend());
    act(() => {
      result.current.setText('x');
    });
    act(() => {
      result.current.submitInput();
    });
    unmount();
    await act(async () => {
      finish({ kind: 'invalid' });
    });
    expect(result.current.state).toEqual({ step: 'input', error: null });
  });
});

describe('useWalletSend confirm', () => {
  async function toConfirm(send: () => Promise<WalletSendResult>): Promise<{
    current: ReturnType<typeof useWalletSend>;
  }> {
    target({ type: 'request', input: 'lnbc1', amountSats: 21, recipient: 'r' });
    vi.mocked(payFromWallet).mockResolvedValue(confirmWith(send));
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'lnbc1');
    return result;
  }

  it('sends once and shows sent, then Done returns to an empty input', async () => {
    const send = vi.fn(async (): Promise<WalletSendResult> => ({ kind: 'paid' }));
    const result = await toConfirm(send);
    await act(async () => {
      result.current.confirm();
    });
    expect(result.current.state).toEqual({ step: 'sent', amountSats: 2_100, recipient: 'r' });
    expect(result.current.text).toBe('');
    act(() => {
      result.current.confirm();
    });
    expect(send).toHaveBeenCalledTimes(1);
    act(() => {
      result.current.cancel();
    });
    expect(result.current.state).toEqual({ step: 'input', error: null });
  });

  it('maps a failed or insufficient send to input alerts without retrying', async () => {
    const failed = await toConfirm(async () => ({ kind: 'failed', failure: FAILED }));
    await act(async () => {
      failed.current.confirm();
    });
    expect(failed.current.state).toEqual({ step: 'input', error: 'failed' });
    cleanup();
    const low = await toConfirm(async () => ({ kind: 'insufficient', failure: LOW }));
    await act(async () => {
      low.current.confirm();
    });
    expect(low.current.state).toEqual({ step: 'input', error: 'insufficient' });
  });

  it('keeps the confirm step while sending, even when back is pressed', async () => {
    let finish: (value: WalletSendResult) => void = () => undefined;
    const result = await toConfirm(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    act(() => {
      result.current.confirm();
    });
    expect(result.current.sending).toBe(true);
    let closed = false;
    act(() => {
      closed = result.current.cancel();
    });
    expect(closed).toBe(true);
    expect(result.current.state).toMatchObject({ step: 'confirm' });
    act(() => {
      result.current.abandon();
    });
    expect(result.current.state).toMatchObject({ step: 'confirm' });
    await act(async () => {
      finish({ kind: 'paid' });
    });
    expect(result.current.state).toMatchObject({ step: 'sent' });
    expect(result.current.sending).toBe(false);
  });

  it('abandon drops a read in flight and empties the field', async () => {
    const read = pending<Awaited<ReturnType<typeof parseWalletInput>>>(vi.mocked(parseWalletInput));
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'lnbc1');
    expect(result.current.busy).toBe(true);
    act(() => {
      result.current.abandon();
    });
    expect(result.current.busy).toBe(false);
    expect(result.current.text).toBe('');
    expect(result.current.state).toEqual({ step: 'input', error: null });
    await act(async () => {
      read.resolve({ kind: 'target', target: LNURL });
    });
    expect(result.current.state).toEqual({ step: 'input', error: null });
  });

  it('abandon does nothing on a pinned flow', () => {
    window.history.replaceState({}, '', '/wallet?visual=send-unreadable');
    process.env.NEXT_PUBLIC_E2E_NOW = '2026-01-07T12:00:00.000Z';
    const { result } = renderHook(() => useWalletSend());
    const before = result.current.state;
    act(() => {
      result.current.abandon();
    });
    expect(result.current.state).toBe(before);
  });

  it('drops a send result after the wallet screen moved on', async () => {
    let finish: (value: WalletSendResult) => void = () => undefined;
    const result = await toConfirm(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    act(() => {
      result.current.confirm();
    });
    cleanup();
    await act(async () => {
      finish({ kind: 'paid' });
    });
    expect(result.current.state).toMatchObject({ step: 'confirm' });
  });
});

describe('useWalletSend visual pins', () => {
  const fixture = WALLET_SEND_VISUAL_FIXTURE;
  it.each([
    ['send-input', { step: 'input', error: null }],
    ['send-amount', { step: 'amount', amountError: false }],
    [
      'send-confirm',
      {
        step: 'confirm',
        recipient: fixture.recipient,
        amountSats: fixture.amountSats,
        feeSats: fixture.feeSats,
      },
    ],
    [
      'send-confirm-fixed',
      {
        step: 'confirm',
        recipient: 'shop@21.gifts',
        amountSats: fixture.fixedAmountSats,
        feeSats: fixture.fixedFeeSats,
      },
    ],
    [
      'send-confirm-shop',
      {
        step: 'confirm',
        recipient: 'shop@21.gifts',
        amountSats: fixture.fixedAmountSats,
        feeSats: 0,
      },
    ],
    [
      'send-confirm-member',
      {
        step: 'confirm',
        recipient: 'alice@21.gifts',
        amountSats: fixture.amountSats,
        feeSats: 0,
      },
    ],
    ['send-sent', { step: 'sent', amountSats: fixture.amountSats, recipient: fixture.recipient }],
    [
      'send-amount-onchain',
      { step: 'amount', amountError: false, target: { type: 'onchain', amountSats: null } },
    ],
    [
      'send-amount-onchain-min',
      { step: 'amount', amountError: true, target: { type: 'onchain', minSats: 294 } },
    ],
    [
      'send-confirm-onchain',
      {
        step: 'confirm',
        recipient: fixture.onchainRecipient,
        amountSats: fixture.onchainAmountSats,
        feeSats: 1_420,
        onchain: { speed: 'medium', spendableFeeSats: fixture.onchainSpendableFeeSats },
      },
    ],
    ['send-confirm-onchain-fast', { feeSats: 2_840, onchain: { speed: 'fast' } }],
    ['send-confirm-onchain-slow', { feeSats: 710, onchain: { speed: 'slow' } }],
    [
      'send-confirm-onchain-low',
      { feeSats: 1_420, onchain: { speed: 'medium', spendableFeeSats: 2_000 } },
    ],
    ['send-confirm-onchain-renewed', { feeSats: 1_420, onchain: { renewed: true } }],
    ['send-unsupported', { step: 'input', error: 'unsupported' }],
    ['send-invalid', { step: 'input', error: 'invalid' }],
    ['send-failed', { step: 'input', error: 'failed' }],
    ['send-insufficient', { step: 'input', error: 'insufficient' }],
    ['send-error', { step: 'input', error: 'unreachable' }],
    ['send-amount-error', { step: 'amount', amountError: true, target: { type: 'lnurl' } }],
    [
      'send-amount-request',
      { step: 'amount', amountError: false, target: { type: 'request', amountSats: null } },
    ],
    ['send-amount-min', { step: 'amount', amountError: true, target: { type: 'request' } }],
    [
      'send-amount-no-comment',
      { step: 'amount', amountError: false, target: { type: 'lnurl', commentMaxLength: 0 } },
    ],
    ['send-not-payable', { step: 'input', error: 'notPayable' }],
    ['send-not-found', { step: 'input', error: 'notFound' }],
    ['send-relay-unreachable', { step: 'input', error: 'relayUnreachable' }],
    ['send-unavailable', { step: 'input', error: 'unavailable' }],
    ['send-unreadable', { step: 'input', error: 'unreadable' }],
    ['send-ocp-method', { step: 'method', methods: ['Spark', 'Lightning'], method: 'Spark' }],
    [
      'send-ocp-method-gone',
      { step: 'method', methods: ['Lightning'], method: 'Lightning', gone: true },
    ],
    [
      'send-ocp-confirm',
      {
        step: 'confirm',
        recipient: 'shop@21.gifts',
        amountSats: fixture.fixedAmountSats,
        feeSats: 0,
        ocp: { merchant: 'Example Store', method: 'Spark' },
      },
    ],
    ['send-ocp-sending', { step: 'ocp', payment: { state: 'sending' } }],
    ['send-ocp-reporting', { step: 'ocp', payment: { state: 'sent' } }],
    ['send-ocp-accepted', { step: 'ocp', payment: { state: 'accepted' } }],
    ['send-ocp-refused', { step: 'ocp', payment: { state: 'refused' } }],
    ['send-ocp-unconfirmed', { step: 'ocp', payment: { state: 'unconfirmed' } }],
    ['send-ocp-unsent', { step: 'ocp', payment: { state: 'unsent' } }],
    ['send-ocp-no-payment', { step: 'input', error: 'ocpNoPayment' }],
    ['send-ocp-expired', { step: 'input', error: 'ocpExpired' }],
    ['send-ocp-ended', { step: 'input', error: 'ocpEnded' }],
    ['send-ocp-busy', { step: 'input', error: 'ocpBusy' }],
    ['send-ocp-no-method', { step: 'input', error: 'ocpNoMethod' }],
    ['send-ocp-invalid', { step: 'input', error: 'ocpInvalid' }],
    [
      'send-comment-long',
      {
        step: 'amount',
        target: { type: 'relay', recipient: fixture.recipient },
        amountError: false,
        commentError: true,
      },
    ],
  ])('pins %s in a Playwright build and keeps actions inert', (visual, state) => {
    process.env.NEXT_PUBLIC_E2E_NOW = '2026-01-07T12:00:00.000Z';
    window.history.replaceState({}, '', `/wallet?visual=${visual}`);
    const { result } = renderHook(() => useWalletSend());
    expect(result.current.state).toMatchObject(state);
    expect(result.current.busy).toBe(false);
    act(() => {
      result.current.submitInput();
      result.current.submitAmount(1);
      result.current.setMethod('Lightning');
      result.current.submitMethod();
      result.current.confirm();
    });
    expect(result.current.cancel()).toBe(false);
    expect(result.current.state).toMatchObject(state);
    expect(getOcpDetails).not.toHaveBeenCalled();
    expect(waitOcpStatus).not.toHaveBeenCalled();
    expect(parseWalletInput).not.toHaveBeenCalled();
    expect(payFromWallet).not.toHaveBeenCalled();
    expect(postLnurlInvoice).not.toHaveBeenCalled();
    expect(fetchMemberSparkInvoice).not.toHaveBeenCalled();
  });

  it('pins send-confirm-sending as a confirm step with a send in flight', () => {
    process.env.NEXT_PUBLIC_E2E_NOW = '2026-01-07T12:00:00.000Z';
    window.history.replaceState({}, '', '/wallet?visual=send-confirm-sending');
    const { result } = renderHook(() => useWalletSend());
    expect(result.current.state.step).toBe('confirm');
    expect(result.current.busy).toBe(true);
    expect(result.current.sending).toBe(true);
    act(() => {
      result.current.confirm();
    });
    expect(payFromWallet).not.toHaveBeenCalled();
  });

  it('pins send-ocp-method-busy as a method step that waits for the amount', () => {
    process.env.NEXT_PUBLIC_E2E_NOW = '2026-01-07T12:00:00.000Z';
    window.history.replaceState({}, '', '/wallet?visual=send-ocp-method-busy');
    const { result } = renderHook(() => useWalletSend());
    expect(result.current.state.step).toBe('method');
    expect(result.current.busy).toBe(true);
    expect(result.current.sending).toBe(false);
  });

  it('pins send-input-busy and send-amount-busy, whose Continue only marks the step busy', () => {
    process.env.NEXT_PUBLIC_E2E_NOW = '2026-01-07T12:00:00.000Z';
    window.history.replaceState({}, '', '/wallet?visual=send-input-busy');
    const input = renderHook(() => useWalletSend()).result;
    expect(input.current.state).toEqual({ step: 'input', error: null });
    expect(input.current.busy).toBe(false);
    act(() => {
      input.current.submitAmount(21);
    });
    expect(input.current.busy).toBe(false);
    act(() => {
      input.current.submitInput();
    });
    expect(input.current.busy).toBe(true);
    window.history.replaceState({}, '', '/wallet?visual=send-amount-busy');
    const amount = renderHook(() => useWalletSend()).result;
    expect(amount.current.state.step).toBe('amount');
    act(() => {
      amount.current.submitInput();
    });
    expect(amount.current.busy).toBe(false);
    act(() => {
      amount.current.submitAmount(21);
    });
    expect(amount.current.busy).toBe(true);
    expect(parseWalletInput).not.toHaveBeenCalled();
    expect(payFromWallet).not.toHaveBeenCalled();
  });

  it.each(['balance-ready', 'history-rows'])(
    'keeps the send actions inert under the %s pin',
    (visual) => {
      process.env.NEXT_PUBLIC_E2E_NOW = '2026-01-07T12:00:00.000Z';
      window.history.replaceState({}, '', `/wallet?visual=${visual}`);
      const { result } = renderHook(() => useWalletSend());
      expect(result.current.state).toEqual({ step: 'input', error: null });
      act(() => {
        result.current.setText('bob@example.com');
      });
      act(() => {
        result.current.submitInput();
        result.current.submitAmount(21);
        result.current.confirm();
      });
      expect(result.current.busy).toBe(false);
      expect(result.current.cancel()).toBe(false);
      expect(parseWalletInput).not.toHaveBeenCalled();
      expect(payFromWallet).not.toHaveBeenCalled();
      expect(postLnurlPayRequest).not.toHaveBeenCalled();
    },
  );

  it.each([
    'send-amount-onchain',
    'send-amount-onchain-min',
    'send-confirm-onchain',
    'send-confirm-onchain-fast',
    'send-confirm-onchain-slow',
    'send-confirm-onchain-low',
    'send-confirm-onchain-renewed',
    'send-confirm-onchain-renewing',
    'send-confirm-onchain-sending',
    'send-unavailable',
    'send-unreadable',
    'send-input-opening',
    'send-input-wallet-error',
    'send-confirm-opening',
    'send-confirm-opens',
    'send-confirm-wallet-error',
  ])('ignores the %s pin outside a Playwright build', (visual) => {
    window.history.replaceState({}, '', `/wallet?visual=${visual}`);
    const { result } = renderHook(() => useWalletSend());
    expect(result.current.state).toEqual({ step: 'input', error: null });
    expect(result.current.busy).toBe(false);
    expect(result.current.sending).toBe(false);
    expect(result.current.walletWait).toBeNull();
  });

  it.each([
    ['send-input-opening', { step: 'input', error: null }, 'opening'],
    ['send-input-wallet-error', { step: 'input', error: null }, 'error'],
    [
      'send-confirm-opening',
      { step: 'quote', recipient: fixture.recipient, amountSats: fixture.amountSats },
      'opening',
    ],
    [
      'send-confirm-wallet-error',
      { step: 'quote', recipient: fixture.recipient, amountSats: fixture.amountSats },
      'error',
    ],
  ] as const)(
    'pins %s as a step that waits for the wallet, busy and inert',
    (visual, state, wait) => {
      process.env.NEXT_PUBLIC_E2E_NOW = '2026-01-07T12:00:00.000Z';
      window.history.replaceState({}, '', `/wallet?visual=${visual}`);
      const { result } = renderHook(() => useWalletSend());
      expect(result.current.state).toEqual(state);
      expect(result.current.busy).toBe(true);
      expect(result.current.walletWait).toBe(wait);
      act(() => {
        result.current.submitInput();
        result.current.confirm();
      });
      expect(parseWalletInput).not.toHaveBeenCalled();
      expect(payFromWallet).not.toHaveBeenCalled();
      expect(connectWallet).not.toHaveBeenCalled();
    },
  );

  it('shows the confirm fixture a moment after send-confirm-opens opened the wallet', () => {
    vi.useFakeTimers();
    try {
      process.env.NEXT_PUBLIC_E2E_NOW = '2026-01-07T12:00:00.000Z';
      window.history.replaceState({}, '', '/wallet?visual=send-confirm-opens');
      const { result } = renderHook(() => useWalletSend());
      expect(result.current.state.step).toBe('quote');
      expect(result.current.walletWait).toBe('opening');
      act(() => {
        vi.advanceTimersByTime(WALLET_SEND_PIN_OPEN_MS - 1);
      });
      expect(result.current.state.step).toBe('quote');
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(result.current.state).toEqual({
        step: 'confirm',
        recipient: fixture.recipient,
        amountSats: fixture.amountSats,
        feeSats: fixture.feeSats,
      });
      expect(result.current.walletWait).toBeNull();
      expect(result.current.busy).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('opens the wallet under send-confirm-wallet-error on Try again, then shows the confirm fixture', () => {
    vi.useFakeTimers();
    try {
      process.env.NEXT_PUBLIC_E2E_NOW = '2026-01-07T12:00:00.000Z';
      window.history.replaceState({}, '', '/wallet?visual=send-confirm-wallet-error');
      const { result } = renderHook(() => useWalletSend());
      act(() => {
        vi.advanceTimersByTime(WALLET_SEND_PIN_OPEN_MS);
      });
      expect(result.current.walletWait).toBe('error');
      act(() => {
        result.current.retryWallet();
      });
      expect(result.current.walletWait).toBe('opening');
      expect(connectWallet).not.toHaveBeenCalled();
      expect(retryWalletSetup).not.toHaveBeenCalled();
      act(() => {
        vi.advanceTimersByTime(WALLET_SEND_PIN_OPEN_MS);
      });
      expect(result.current.state.step).toBe('confirm');
      expect(result.current.walletWait).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps send-input-wallet-error waiting after Try again', () => {
    vi.useFakeTimers();
    try {
      process.env.NEXT_PUBLIC_E2E_NOW = '2026-01-07T12:00:00.000Z';
      window.history.replaceState({}, '', '/wallet?visual=send-input-wallet-error');
      const { result } = renderHook(() => useWalletSend());
      act(() => {
        result.current.retryWallet();
      });
      act(() => {
        vi.advanceTimersByTime(WALLET_SEND_PIN_OPEN_MS * 2);
      });
      expect(result.current.state).toEqual({ step: 'input', error: null });
      expect(result.current.walletWait).toBe('opening');
    } finally {
      vi.useRealTimers();
    }
  });

  it('ignores pins outside a Playwright build and unknown values', () => {
    window.history.replaceState({}, '', '/wallet?visual=send-confirm');
    expect(renderHook(() => useWalletSend()).result.current.state.step).toBe('input');
    window.history.replaceState({}, '', '/wallet?visual=send-confirm-member');
    expect(renderHook(() => useWalletSend()).result.current.state.step).toBe('input');
    process.env.NEXT_PUBLIC_E2E_NOW = '2026-01-07T12:00:00.000Z';
    window.history.replaceState({}, '', '/wallet?visual=balance-ready');
    expect(renderHook(() => useWalletSend()).result.current.state.step).toBe('input');
  });
});

describe('useWalletSend base-chain address', () => {
  const ADDRESS = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq';
  const ONCHAIN: Extract<WalletTarget, { type: 'onchain' }> = {
    type: 'onchain',
    address: ADDRESS,
    amountSats: null,
    recipient: 'bc1qar0srr…wf5mdq',
  };
  const FEES = { fast: 2_840, medium: 1_420, slow: 710 };

  function onchainConfirm(
    send: (speed?: OnchainSpeed) => Promise<WalletSendResult>,
    spendableFeeSats = 10_000,
  ): WalletPayResult {
    return {
      kind: 'confirm',
      amountSats: 50_000,
      feeSats: FEES.medium,
      method: 'onchain',
      onchain: { fees: FEES, spendableFeeSats },
      send,
    };
  }

  async function toOnchainConfirm(
    send: (speed?: OnchainSpeed) => Promise<WalletSendResult>,
    spendableFeeSats = 10_000,
  ): Promise<{ current: ReturnType<typeof useWalletSend> }> {
    target(ONCHAIN);
    vi.mocked(payFromWallet).mockResolvedValue(onchainConfirm(send, spendableFeeSats));
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, ADDRESS);
    await act(async () => {
      result.current.submitAmount(50_000);
    });
    return result;
  }

  it('keeps a typed fiat figure on the on-chain confirm step', async () => {
    target(ONCHAIN);
    vi.mocked(payFromWallet).mockResolvedValue(onchainConfirm(async () => ({ kind: 'paid' })));
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, ADDRESS);
    await act(async () => {
      result.current.submitAmount(50_000, { code: 'USD', amount: '12' });
    });
    expect(result.current.state).toMatchObject({
      step: 'confirm',
      amountSats: 50_000,
      chargeFigure: { code: 'USD', amount: '12' },
    });
  });

  it('asks for an amount, then confirms with the medium speed and its fee', async () => {
    const result = await toOnchainConfirm(async () => ({ kind: 'paid' }));
    expect(payFromWallet).toHaveBeenCalledWith({
      type: 'input',
      input: ADDRESS,
      amountSats: 50_000,
    });
    expect(result.current.state).toEqual({
      step: 'confirm',
      recipient: 'bc1qar0srr…wf5mdq',
      amountSats: 50_000,
      feeSats: 1_420,
      onchain: { fees: FEES, spendableFeeSats: 10_000, speed: 'medium' },
    });
  });

  it('opens with the slow speed when the balance does not cover the medium fee', async () => {
    const result = await toOnchainConfirm(async () => ({ kind: 'paid' }), 1_000);
    expect(result.current.state).toMatchObject({ feeSats: 710, onchain: { speed: 'slow' } });
  });

  it('chooses a covered speed, ignores one the balance does not cover, and sends with the choice', async () => {
    const send = vi.fn(async (): Promise<WalletSendResult> => ({ kind: 'paid' }));
    const result = await toOnchainConfirm(send, 2_000);
    act(() => {
      result.current.setSpeed('fast');
    });
    expect(result.current.state).toMatchObject({ feeSats: 1_420, onchain: { speed: 'medium' } });
    act(() => {
      result.current.setSpeed('slow');
    });
    expect(result.current.state).toMatchObject({ feeSats: 710, onchain: { speed: 'slow' } });
    await act(async () => {
      result.current.confirm();
    });
    expect(send).toHaveBeenCalledWith('slow');
    expect(result.current.state).toEqual({
      step: 'sent',
      amountSats: 50_000,
      recipient: 'bc1qar0srr…wf5mdq',
    });
  });

  it('ignores a speed while sending and outside an on-chain confirm step', async () => {
    let finish: (value: WalletSendResult) => void = () => undefined;
    const result = await toOnchainConfirm(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    act(() => {
      result.current.confirm();
    });
    act(() => {
      result.current.setSpeed('fast');
    });
    expect(result.current.state).toMatchObject({ onchain: { speed: 'medium' } });
    await act(async () => {
      finish({ kind: 'failed', failure: FAILED });
    });
    const before = result.current.state;
    act(() => {
      result.current.setSpeed('fast');
    });
    expect(result.current.state).toBe(before);
    cleanup();
    target({ type: 'request', input: 'lnbc1', amountSats: 21, recipient: 'r' });
    vi.mocked(payFromWallet).mockResolvedValue(confirmWith(async () => ({ kind: 'paid' })));
    const lightning = renderHook(() => useWalletSend()).result;
    await typeAndSubmit(lightning, 'lnbc1');
    const confirm = lightning.current.state;
    act(() => {
      lightning.current.setSpeed('fast');
    });
    expect(lightning.current.state).toBe(confirm);
  });

  it('prepares the amount of a BIP21 URI at once', async () => {
    target({ ...ONCHAIN, amountSats: 50_000 });
    vi.mocked(payFromWallet).mockResolvedValue(onchainConfirm(async () => ({ kind: 'paid' })));
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, `bitcoin:${ADDRESS}?amount=0.0005`);
    expect(payFromWallet).toHaveBeenCalledWith({
      type: 'input',
      input: ADDRESS,
      amountSats: 50_000,
    });
    expect(result.current.state).toMatchObject({ step: 'confirm', onchain: { speed: 'medium' } });
  });

  it('reopens the amount step with the SDK minimum and checks it before asking again', async () => {
    target({ ...ONCHAIN, amountSats: 100 });
    vi.mocked(payFromWallet).mockResolvedValue({
      kind: 'belowMinimum',
      minSats: 294,
      failure: BELOW,
    });
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, `bitcoin:${ADDRESS}?amount=0.000001`);
    expect(result.current.state).toEqual({
      step: 'amount',
      target: { ...ONCHAIN, minSats: 294 },
      amountError: true,
    });
    act(() => {
      result.current.submitAmount(200);
    });
    expect(payFromWallet).toHaveBeenCalledTimes(1);
    await act(async () => {
      result.current.submitAmount(250);
    });
    expect(payFromWallet).toHaveBeenCalledTimes(1);
    expect(walletSendBounds({ ...ONCHAIN, minSats: 294 })).toEqual({
      min: 294,
      max: Number.MAX_SAFE_INTEGER,
    });
    expect(walletSendBounds(ONCHAIN)).toEqual({ min: 1, max: Number.MAX_SAFE_INTEGER });
  });

  it('shows a refused minimum outside a base-chain address as a failed payment', async () => {
    target({ type: 'request', input: 'lnbc1', amountSats: 21, recipient: 'r' });
    vi.mocked(payFromWallet).mockResolvedValue({
      kind: 'belowMinimum',
      minSats: 294,
      failure: BELOW,
    });
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'lnbc1');
    expect(result.current.state).toEqual({ step: 'input', error: 'failed' });
  });

  it('renews an expired quote with the chosen speed and says so, without sending', async () => {
    const expired = vi.fn(async (): Promise<WalletSendResult> => ({
      kind: 'expired',
      failure: EXPIRED,
    }));
    const result = await toOnchainConfirm(expired);
    act(() => {
      result.current.setSpeed('fast');
    });
    const paid = vi.fn(async (): Promise<WalletSendResult> => ({ kind: 'paid' }));
    vi.mocked(payFromWallet).mockResolvedValue(onchainConfirm(paid));
    await act(async () => {
      result.current.confirm();
    });
    expect(expired).toHaveBeenCalledWith('fast');
    expect(payFromWallet).toHaveBeenCalledTimes(2);
    expect(payFromWallet).toHaveBeenLastCalledWith({
      type: 'input',
      input: ADDRESS,
      amountSats: 50_000,
    });
    expect(result.current.busy).toBe(false);
    expect(result.current.state).toEqual({
      step: 'confirm',
      recipient: 'bc1qar0srr…wf5mdq',
      amountSats: 50_000,
      feeSats: 2_840,
      onchain: { fees: FEES, spendableFeeSats: 10_000, speed: 'fast', renewed: true },
    });
    expect(paid).not.toHaveBeenCalled();
    await act(async () => {
      result.current.confirm();
    });
    expect(paid).toHaveBeenCalledWith('fast');
  });

  it('renews with the default speed when the new quote no longer covers the chosen one', async () => {
    const result = await toOnchainConfirm(async () => ({ kind: 'expired', failure: EXPIRED }));
    act(() => {
      result.current.setSpeed('fast');
    });
    vi.mocked(payFromWallet).mockResolvedValue(
      onchainConfirm(async () => ({ kind: 'paid' }), 2_000),
    );
    await act(async () => {
      result.current.confirm();
    });
    expect(result.current.state).toMatchObject({
      feeSats: 1_420,
      onchain: { speed: 'medium', renewed: true },
    });
  });

  it('renews a payment without a quote with its own fee', async () => {
    target({ type: 'request', input: 'lnbc1', amountSats: 21, recipient: 'r' });
    vi.mocked(payFromWallet).mockResolvedValue(
      confirmWith(async () => ({ kind: 'expired', failure: EXPIRED })),
    );
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'lnbc1');
    await act(async () => {
      result.current.confirm();
    });
    expect(payFromWallet).toHaveBeenCalledTimes(2);
    expect(result.current.state).toEqual({
      step: 'confirm',
      recipient: 'r',
      amountSats: 2_100,
      feeSats: 1,
    });
  });

  it('waits for the wallet before it renews a quote that expired after the wallet left ready', async () => {
    let finish: (value: WalletSendResult) => void = () => undefined;
    const result = await toOnchainConfirm(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    act(() => {
      result.current.confirm();
    });
    act(() => {
      useWalletStore.setState({ status: 'locked' });
    });
    expect(result.current.state.step).toBe('confirm');
    await act(async () => {
      finish({ kind: 'expired', failure: EXPIRED });
    });
    expect(payFromWallet).toHaveBeenCalledTimes(1);
    expect(result.current.state).toEqual({
      step: 'quote',
      recipient: 'bc1qar0srr…wf5mdq',
      amountSats: 50_000,
    });
    expect(result.current.walletWait).toBe('opening');
    await act(async () => {
      useWalletStore.setState({ status: 'ready' });
    });
    expect(payFromWallet).toHaveBeenCalledTimes(2);
    expect(result.current.state).toMatchObject({
      step: 'confirm',
      onchain: { speed: 'medium', renewed: true },
    });
  });

  it('closes the confirm step while a quote is renewed and drops the late renewal', async () => {
    const result = await toOnchainConfirm(async () => ({ kind: 'expired', failure: EXPIRED }));
    let finish: (value: WalletPayResult) => void = () => undefined;
    vi.mocked(payFromWallet).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await act(async () => {
      result.current.confirm();
    });
    expect(result.current.busy).toBe(true);
    expect(result.current.sending).toBe(false);
    let closed = false;
    act(() => {
      closed = result.current.cancel();
    });
    expect(closed).toBe(true);
    expect(result.current.state).toEqual({ step: 'input', error: null });
    expect(result.current.busy).toBe(false);
    await act(async () => {
      finish(onchainConfirm(async () => ({ kind: 'paid' })));
    });
    expect(result.current.state).toEqual({ step: 'input', error: null });
  });

  it('quotes again once open when the wallet leaves ready while a quote is renewed', async () => {
    const result = await toOnchainConfirm(async () => ({ kind: 'expired', failure: EXPIRED }));
    vi.mocked(payFromWallet).mockReturnValue(new Promise(() => undefined));
    await act(async () => {
      result.current.confirm();
    });
    expect(result.current.busy).toBe(true);
    act(() => {
      useWalletStore.setState({ status: 'locked' });
    });
    expect(result.current.state).toEqual({
      step: 'quote',
      recipient: 'bc1qar0srr…wf5mdq',
      amountSats: 50_000,
    });
    expect(result.current.busy).toBe(true);
    expect(payFromWallet).toHaveBeenCalledTimes(2);
    await act(async () => {
      useWalletStore.setState({ status: 'ready' });
    });
    expect(payFromWallet).toHaveBeenCalledTimes(3);
  });
});

describe('useWalletSend speed pins', () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_E2E_NOW = '2026-01-07T12:00:00.000Z';
  });

  function pinned(visual: string): { current: ReturnType<typeof useWalletSend> } {
    window.history.replaceState({}, '', `/wallet?visual=${visual}`);
    return renderHook(() => useWalletSend()).result;
  }

  it('lets a speed be chosen under the on-chain confirm pin without sending', () => {
    const result = pinned('send-confirm-onchain');
    act(() => {
      result.current.setSpeed('fast');
    });
    expect(result.current.state).toMatchObject({ feeSats: 2_840, onchain: { speed: 'fast' } });
    act(() => {
      result.current.confirm();
    });
    expect(payFromWallet).not.toHaveBeenCalled();
  });

  it('ignores a speed the low-balance pin does not cover, a sending pin, and other pins', () => {
    const low = pinned('send-confirm-onchain-low');
    act(() => {
      low.current.setSpeed('fast');
    });
    expect(low.current.state).toMatchObject({ onchain: { speed: 'medium' } });
    const renewing = pinned('send-confirm-onchain-renewing');
    expect(renewing.current.busy).toBe(true);
    expect(renewing.current.sending).toBe(false);
    act(() => {
      renewing.current.setSpeed('fast');
    });
    expect(renewing.current.state).toMatchObject({ onchain: { speed: 'medium' } });
    const sending = pinned('send-confirm-onchain-sending');
    expect(sending.current.busy).toBe(true);
    act(() => {
      sending.current.setSpeed('fast');
    });
    expect(sending.current.state).toMatchObject({ onchain: { speed: 'medium' } });
    const lightning = pinned('send-confirm');
    act(() => {
      lightning.current.setSpeed('fast');
    });
    expect(lightning.current.state).not.toHaveProperty('onchain');
    const balance = pinned('balance-ready');
    act(() => {
      balance.current.setSpeed('fast');
    });
    expect(balance.current.state).toEqual({ step: 'input', error: null });
  });
});

describe('useWalletSend wallet status', () => {
  function setStatus(status: 'ready' | 'locked' | 'error' | 'disabled'): void {
    act(() => {
      useWalletStore.setState({ status });
    });
  }

  it('holds a read while the wallet opens, keeps the text, and reads it once it is ready', async () => {
    target({ type: 'request', input: 'lnbc1', amountSats: 21, recipient: 'r' });
    vi.mocked(payFromWallet).mockResolvedValue(confirmWith(async () => ({ kind: 'paid' })));
    setWalletUsable('locked');
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'lnbc1');
    expect(parseWalletInput).not.toHaveBeenCalled();
    expect(result.current.state).toEqual({ step: 'input', error: null });
    expect(result.current.text).toBe('lnbc1');
    expect(result.current.busy).toBe(true);
    expect(result.current.walletWait).toBe('opening');
    setStatus('error');
    expect(result.current.walletWait).toBe('error');
    expect(result.current.text).toBe('lnbc1');
    await act(async () => {
      useWalletStore.setState({ status: 'ready' });
    });
    expect(parseWalletInput).toHaveBeenCalledTimes(1);
    expect(parseWalletInput).toHaveBeenCalledWith('lnbc1');
    expect(result.current.walletWait).toBeNull();
    expect(result.current.state).toMatchObject({ step: 'confirm', amountSats: 2_100 });
  });

  it('keeps an open amount step when the wallet leaves ready, and quotes once it is ready again', async () => {
    target(LNURL);
    vi.mocked(payFromWallet).mockResolvedValue(confirmWith(async () => ({ kind: 'paid' })));
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'bob@21.gifts');
    expect(result.current.state.step).toBe('amount');
    setStatus('locked');
    expect(result.current.state.step).toBe('amount');
    expect(result.current.walletWait).toBeNull();
    await act(async () => {
      result.current.submitAmount(100);
    });
    expect(payFromWallet).not.toHaveBeenCalled();
    expect(result.current.state).toEqual({
      step: 'quote',
      recipient: 'bob@21.gifts',
      amountSats: 100,
    });
    expect(result.current.busy).toBe(true);
    expect(result.current.walletWait).toBe('opening');
    act(() => {
      result.current.confirm();
    });
    expect(payFromWallet).not.toHaveBeenCalled();
    await act(async () => {
      useWalletStore.setState({ status: 'ready' });
    });
    expect(payFromWallet).toHaveBeenCalledWith({
      type: 'lnurl',
      request: LNURL.type === 'lnurl' ? LNURL.request : null,
      amountSats: 100,
    });
    expect(result.current.state.step).toBe('confirm');
    expect(result.current.walletWait).toBeNull();
  });

  it('quotes an idle confirm step again once the wallet is ready after it left ready', async () => {
    const send = vi.fn(async (): Promise<WalletSendResult> => ({ kind: 'paid' }));
    target({ type: 'request', input: 'lnbc1', amountSats: 21, recipient: 'r' });
    vi.mocked(payFromWallet).mockResolvedValue(confirmWith(send));
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'lnbc1');
    expect(result.current.state.step).toBe('confirm');
    setStatus('locked');
    expect(result.current.state).toEqual({ step: 'quote', recipient: 'r', amountSats: 2_100 });
    act(() => {
      result.current.confirm();
    });
    expect(send).not.toHaveBeenCalled();
    expect(payFromWallet).toHaveBeenCalledTimes(1);
    await act(async () => {
      useWalletStore.setState({ status: 'ready' });
    });
    expect(payFromWallet).toHaveBeenCalledTimes(2);
    expect(result.current.state).toEqual({
      step: 'confirm',
      recipient: 'r',
      amountSats: 2_100,
      feeSats: 1,
    });
  });

  it('waits again when a read or prepare settles after the wallet left ready but before React saw it', async () => {
    const lockedView = (): void => {
      const state = useWalletStore.getState();
      vi.spyOn(useWalletStore, 'getState').mockReturnValue({ ...state, status: 'locked' });
    };
    let finishRead: (value: Awaited<ReturnType<typeof parseWalletInput>>) => void = () => undefined;
    vi.mocked(parseWalletInput).mockReturnValueOnce(
      new Promise((resolve) => {
        finishRead = resolve;
      }),
    );
    target(LNURL);
    const { result } = renderHook(() => useWalletSend());
    act(() => {
      result.current.setText('x');
    });
    act(() => {
      result.current.submitInput();
    });
    lockedView();
    await act(async () => {
      finishRead({ kind: 'invalid' });
    });
    expect(result.current.walletWait).toBe('opening');
    vi.mocked(useWalletStore.getState).mockRestore();
    setStatus('locked');
    await act(async () => {
      useWalletStore.setState({ status: 'ready' });
    });
    expect(parseWalletInput).toHaveBeenCalledTimes(2);
    expect(result.current.state.step).toBe('amount');

    let finishPrepare: (value: WalletPayResult) => void = () => undefined;
    vi.mocked(payFromWallet).mockReturnValueOnce(
      new Promise((resolve) => {
        finishPrepare = resolve;
      }),
    );
    vi.mocked(payFromWallet).mockResolvedValue(confirmWith(async () => ({ kind: 'paid' })));
    act(() => {
      result.current.submitAmount(100);
    });
    lockedView();
    await act(async () => {
      finishPrepare({ kind: 'failed', failure: FAILED });
    });
    expect(result.current.state).toEqual({
      step: 'quote',
      recipient: 'bob@pay.example',
      amountSats: 100,
    });
    vi.mocked(useWalletStore.getState).mockRestore();
    setStatus('locked');
    await act(async () => {
      useWalletStore.setState({ status: 'ready' });
    });
    expect(payFromWallet).toHaveBeenCalledTimes(2);
    expect(result.current.state.step).toBe('confirm');
  });

  it('keeps a step held while the store reads not ready, even when the last render saw it ready', async () => {
    target(LNURL);
    const state = useWalletStore.getState();
    vi.spyOn(useWalletStore, 'getState').mockReturnValue({ ...state, status: 'locked' });
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'bob@21.gifts');
    expect(parseWalletInput).not.toHaveBeenCalled();
    expect(result.current.walletWait).toBe('opening');
    vi.mocked(useWalletStore.getState).mockRestore();
    setStatus('locked');
    await act(async () => {
      useWalletStore.setState({ status: 'ready' });
    });
    expect(parseWalletInput).toHaveBeenCalledTimes(1);
    expect(result.current.walletWait).toBeNull();
    expect(result.current.state.step).toBe('amount');
  });

  it('reads the text again when the wallet closed and opened again while the first read ran', async () => {
    let finishRead: (value: Awaited<ReturnType<typeof parseWalletInput>>) => void = () => undefined;
    vi.mocked(parseWalletInput).mockReturnValueOnce(
      new Promise((resolve) => {
        finishRead = resolve;
      }),
    );
    target(LNURL);
    const { result } = renderHook(() => useWalletSend());
    act(() => {
      result.current.setText('lnurl1wallet');
    });
    act(() => {
      result.current.submitInput();
    });
    setStatus('locked');
    setStatus('ready');
    await act(async () => {
      finishRead({ kind: 'unlock' });
    });
    expect(parseWalletInput).toHaveBeenCalledTimes(2);
    expect(result.current.state.step).toBe('amount');
    expect(result.current.text).toBe('lnurl1wallet');
  });

  it('prepares again when the wallet closed and opened again while the first prepare ran', async () => {
    target(LNURL);
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'lnurl1wallet');
    let finishPrepare: (value: WalletPayResult) => void = () => undefined;
    vi.mocked(payFromWallet).mockReturnValueOnce(
      new Promise((resolve) => {
        finishPrepare = resolve;
      }),
    );
    vi.mocked(payFromWallet).mockResolvedValue(confirmWith(async () => ({ kind: 'paid' })));
    act(() => {
      result.current.submitAmount(100);
    });
    setStatus('locked');
    setStatus('ready');
    await act(async () => {
      finishPrepare({ kind: 'failed', failure: FAILED });
    });
    expect(payFromWallet).toHaveBeenCalledTimes(2);
    expect(result.current.state.step).toBe('confirm');
  });

  it('quotes an idle confirm step again on its own when the wallet closed and opened again before a render', async () => {
    const send = vi.fn(async (): Promise<WalletSendResult> => ({ kind: 'paid' }));
    target({ type: 'request', input: 'lnbc1', amountSats: 21, recipient: 'r' });
    vi.mocked(payFromWallet).mockResolvedValue(confirmWith(send));
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'lnbc1');
    expect(result.current.state.step).toBe('confirm');
    await act(async () => {
      useWalletStore.setState({ status: 'locked' });
      useWalletStore.setState({ status: 'ready' });
    });
    expect(payFromWallet).toHaveBeenCalledTimes(2);
    expect(result.current.state.step).toBe('confirm');
    expect(result.current.busy).toBe(false);
    await act(async () => {
      result.current.confirm();
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(result.current.state.step).toBe('sent');
  });

  it('quotes again instead of sending when Send is pressed before React saw the wallet reopen', async () => {
    const send = vi.fn(async (): Promise<WalletSendResult> => ({ kind: 'paid' }));
    target({ type: 'request', input: 'lnbc1', amountSats: 21, recipient: 'r' });
    vi.mocked(payFromWallet).mockResolvedValue(confirmWith(send));
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'lnbc1');
    await act(async () => {
      useWalletStore.setState({ status: 'locked' });
      useWalletStore.setState({ status: 'ready' });
      result.current.confirm();
    });
    expect(send).not.toHaveBeenCalled();
    expect(payFromWallet).toHaveBeenCalledTimes(2);
    expect(result.current.state.step).toBe('confirm');
  });

  it('drops a held step on Cancel or when the view closes', async () => {
    target(LNURL);
    vi.mocked(payFromWallet).mockResolvedValue(confirmWith(async () => ({ kind: 'paid' })));
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'bob@21.gifts');
    setStatus('locked');
    await act(async () => {
      result.current.submitAmount(100);
    });
    expect(result.current.state.step).toBe('quote');
    let closed = false;
    act(() => {
      closed = result.current.cancel();
    });
    expect(closed).toBe(true);
    expect(result.current.state).toEqual({ step: 'input', error: null });
    expect(result.current.busy).toBe(false);
    expect(result.current.walletWait).toBeNull();
    await typeAndSubmit(result, 'bob@21.gifts');
    expect(result.current.walletWait).toBe('opening');
    act(() => {
      result.current.abandon();
    });
    expect(result.current.walletWait).toBeNull();
    expect(result.current.text).toBe('');
    await act(async () => {
      useWalletStore.setState({ status: 'ready' });
    });
    expect(parseWalletInput).toHaveBeenCalledTimes(1);
    expect(payFromWallet).not.toHaveBeenCalled();
    expect(result.current.state).toEqual({ step: 'input', error: null });
  });

  it('opens the wallet again on Try again, or runs the one-time setup again when it gave up', async () => {
    setWalletUsable('error');
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'lnbc1');
    expect(result.current.walletWait).toBe('error');
    act(() => {
      result.current.retryWallet();
    });
    expect(connectWallet).toHaveBeenCalledTimes(1);
    expect(retryWalletSetup).not.toHaveBeenCalled();
    cleanup();
    process.env.NEXT_PUBLIC_BREEZ_API_KEY = 'breez-key';
    const eligible = useAuthStore.getState().account;
    useAuthStore.setState({
      session: 'sess',
      account: { ...eligible!, sparkWalletVerified: false },
    });
    useWalletStore.setState({ status: 'ready', setupFailedSession: 'sess' });
    const setup = renderHook(() => useWalletSend());
    await typeAndSubmit(setup.result, 'lnbc1');
    expect(parseWalletInput).not.toHaveBeenCalled();
    expect(setup.result.current.walletWait).toBe('error');
    act(() => {
      setup.result.current.retryWallet();
    });
    expect(retryWalletSetup).toHaveBeenCalledTimes(1);
    expect(connectWallet).toHaveBeenCalledTimes(1);
  });

  it('ends on the unavailable alert at once when this account has no wallet it can use here', async () => {
    setWalletUsable('disabled');
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'lnbc1');
    expect(parseWalletInput).not.toHaveBeenCalled();
    expect(result.current.state).toEqual({ step: 'input', error: 'unavailable' });
    expect(result.current.busy).toBe(false);
    expect(result.current.walletWait).toBeNull();
    expect(result.current.text).toBe('lnbc1');
  });

  it('ends a held step on the unavailable alert when the account leaves wallet mode', async () => {
    setWalletUsable('locked');
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'lnbc1');
    expect(result.current.walletWait).toBe('opening');
    const eligible = useAuthStore.getState().account;
    act(() => {
      useAuthStore.setState({ account: { ...eligible!, passkeyCredentialId: null } });
    });
    expect(result.current.state).toEqual({ step: 'input', error: 'unavailable' });
    expect(result.current.busy).toBe(false);
    expect(result.current.walletWait).toBeNull();
    act(() => {
      useAuthStore.setState({ account: eligible });
    });
    await act(async () => {
      useWalletStore.setState({ status: 'ready' });
    });
    expect(parseWalletInput).not.toHaveBeenCalled();
  });

  it('waits while the one-time wallet setup runs, then reads the text', async () => {
    process.env.NEXT_PUBLIC_BREEZ_API_KEY = 'breez-key';
    target(LNURL);
    const eligible = useAuthStore.getState().account;
    useAuthStore.setState({ account: { ...eligible!, sparkWalletVerified: false } });
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'bob@21.gifts');
    expect(parseWalletInput).not.toHaveBeenCalled();
    expect(result.current.walletWait).toBe('opening');
    await act(async () => {
      useAuthStore.setState({ account: { ...eligible!, sparkWalletVerified: true } });
    });
    expect(parseWalletInput).toHaveBeenCalledTimes(1);
    expect(result.current.state.step).toBe('amount');
  });

  it('keeps a send in flight and the sent and idle input steps', async () => {
    target({ type: 'request', input: 'lnbc1', amountSats: 21, recipient: 'r' });
    let finish: (value: WalletSendResult) => void = () => undefined;
    vi.mocked(payFromWallet).mockResolvedValue(
      confirmWith(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      ),
    );
    const { result } = renderHook(() => useWalletSend());
    setStatus('locked');
    expect(result.current.state).toEqual({ step: 'input', error: null });
    setStatus('ready');
    await typeAndSubmit(result, 'lnbc1');
    act(() => {
      result.current.confirm();
    });
    setStatus('error');
    expect(result.current.state.step).toBe('confirm');
    await act(async () => {
      finish({ kind: 'paid' });
    });
    expect(result.current.state.step).toBe('sent');
    setStatus('locked');
    expect(result.current.state.step).toBe('sent');
  });

  it('ignores the wallet status while pinned', () => {
    process.env.NEXT_PUBLIC_E2E_NOW = '2026-01-07T12:00:00.000Z';
    window.history.replaceState({}, '', '/wallet?visual=send-confirm');
    useWalletStore.setState({ status: 'disabled' });
    const { result } = renderHook(() => useWalletSend());
    expect(result.current.state.step).toBe('confirm');
  });
});

const PAY_REQUEST: LnurlPayRequest = {
  target: 'bob@example.com',
  minSendableMsat: 1_500,
  maxSendableMsat: 1_000_900,
  commentAllowed: 5,
  description: 'Pay bob',
  domain: 'example.com',
};

const OUTSIDE_LNURL = encodeLnurl('https://example.com/lnurlp/bob');

/**
 * Pastes an outside address and reaches its amount step.
 *
 * @returns The rendered hook.
 */
async function relayAmountStep(): Promise<{ current: ReturnType<typeof useWalletSend> }> {
  vi.mocked(postLnurlPayRequest).mockResolvedValue(PAY_REQUEST);
  const { result } = renderHook(() => useWalletSend());
  await typeAndSubmit(result, 'bob@example.com');
  return result;
}

describe('useWalletSend routing', () => {
  it.each([
    ['an address on another host', 'bob@example.com', 'bob@example.com'],
    ['a lightning: address on another host', 'lightning:bob@example.com', 'bob@example.com'],
    ['an LNURL on another host', OUTSIDE_LNURL, OUTSIDE_LNURL],
  ])('reads %s through the api', async (_label, text, relayed) => {
    vi.mocked(postLnurlPayRequest).mockResolvedValue(PAY_REQUEST);
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, text);
    expect(postLnurlPayRequest).toHaveBeenCalledWith('sess', relayed);
    expect(parseWalletInput).not.toHaveBeenCalled();
  });

  it.each([
    ['an address on the own host', 'bob@21.gifts'],
    ['an LNURL on the own host', encodeLnurl('https://21.gifts/.well-known/lnurlp/bob')],
    ['a Spark address', 'sp1qqexample'],
    ['a payment request', 'lnbc1'],
  ])('reads %s with the wallet', async (_label, text) => {
    target({ type: 'request', input: text, amountSats: null, recipient: text });
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, text);
    expect(parseWalletInput).toHaveBeenCalledWith(text);
    expect(postLnurlPayRequest).not.toHaveBeenCalled();
  });
});

describe('useWalletSend relay pay request', () => {
  it('shows whole-sat bounds, the comment length, and the address', async () => {
    const result = await relayAmountStep();
    expect(result.current.busy).toBe(false);
    expect(result.current.state).toEqual({
      step: 'amount',
      target: {
        type: 'relay',
        target: 'bob@example.com',
        minSats: 2,
        maxSats: 1_000,
        commentMaxLength: 5,
        recipient: 'bob@example.com',
      },
      amountError: false,
    });
  });

  it('names the domain for an LNURL and asks for at least one sat', async () => {
    vi.mocked(postLnurlPayRequest).mockResolvedValue({
      ...PAY_REQUEST,
      target: OUTSIDE_LNURL,
      minSendableMsat: 0,
    });
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, OUTSIDE_LNURL);
    expect(result.current.state).toMatchObject({
      step: 'amount',
      target: { minSats: 1, recipient: 'example.com', target: OUTSIDE_LNURL },
    });
  });

  it('calls a receiver unsupported when its bounds leave no whole sat', async () => {
    vi.mocked(postLnurlPayRequest).mockResolvedValue({
      ...PAY_REQUEST,
      minSendableMsat: 1_100,
      maxSendableMsat: 1_900,
    });
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'bob@example.com');
    expect(result.current.state).toEqual({ step: 'input', error: 'unsupported' });
  });

  it.each([
    [new LnurlRelayError('notPayable'), 'notPayable'],
    [new LnurlRelayError('notFound'), 'notFound'],
    [new LnurlRelayError('unreachable'), 'relayUnreachable'],
    [new LnurlRelayError('failed'), 'failed'],
    [new LnurlRelayError('amount'), 'failed'],
    [new Error('other'), 'failed'],
  ])('maps %o to the %s alert', async (error, alert) => {
    vi.mocked(postLnurlPayRequest).mockRejectedValue(error);
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'bob@example.com');
    expect(result.current.busy).toBe(false);
    expect(result.current.state).toEqual({ step: 'input', error: alert });
  });

  it('fails without a session and asks the api nothing', async () => {
    useAuthStore.setState({ session: null });
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'bob@example.com');
    expect(postLnurlPayRequest).not.toHaveBeenCalled();
    expect(result.current.state).toEqual({ step: 'input', error: 'failed' });
  });

  it('reads an outside address through the api without the wallet, also while it opens', async () => {
    setWalletUsable('locked');
    vi.mocked(postLnurlPayRequest).mockResolvedValue(PAY_REQUEST);
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'bob@example.com');
    expect(parseWalletInput).not.toHaveBeenCalled();
    expect(result.current.state).toMatchObject({
      step: 'amount',
      target: { type: 'relay', recipient: 'bob@example.com' },
    });
    expect(result.current.busy).toBe(false);
    expect(result.current.walletWait).toBeNull();
  });

  it('shows a pay-request refusal while the wallet opens', async () => {
    setWalletUsable('locked');
    vi.mocked(postLnurlPayRequest).mockRejectedValue(new LnurlRelayError('notFound'));
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'bob@example.com');
    expect(result.current.state).toEqual({ step: 'input', error: 'notFound' });
    expect(result.current.walletWait).toBeNull();
  });

  it.each([
    ['a pay request', (finish: Settle<LnurlPayRequest>) => finish.resolve(PAY_REQUEST)],
    ['a pay-request refusal', (finish: Settle<LnurlPayRequest>) => finish.reject(new Error('x'))],
  ])('drops %s that settles after the view closed', async (_label, settle) => {
    const finish = pending(vi.mocked(postLnurlPayRequest));
    const { result } = renderHook(() => useWalletSend());
    act(() => {
      result.current.setText('bob@example.com');
    });
    act(() => {
      result.current.submitInput();
    });
    act(() => {
      result.current.abandon();
    });
    await act(async () => {
      settle(finish);
    });
    expect(result.current.state).toEqual({ step: 'input', error: null });
  });
});

/** Controls of a promise a mock returns. */
interface Settle<T> {
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

/**
 * Makes `mock` return one promise that the test settles.
 *
 * @param mock - Mocked async function.
 * @returns The controls.
 */
function pending<T>(mock: { mockReturnValue: (value: Promise<T>) => unknown }): Settle<T> {
  const controls: Settle<T> = { resolve: () => undefined, reject: () => undefined };
  mock.mockReturnValue(
    new Promise<T>((resolve, reject) => {
      controls.resolve = resolve;
      controls.reject = reject;
    }),
  );
  return controls;
}

describe('useWalletSend relay invoice', () => {
  it('asks the api for an invoice in millisats and pays it with the wallet', async () => {
    const result = await relayAmountStep();
    vi.mocked(postLnurlInvoice).mockResolvedValue({ pr: 'lnbc1relay' });
    vi.mocked(payFromWallet).mockResolvedValue({
      kind: 'confirm',
      amountSats: 100,
      feeSats: 1,
      method: 'lnurl',
      send: async () => ({ kind: 'paid' }),
    });
    act(() => {
      result.current.setComment('  Thanks a lot ');
    });
    await act(async () => {
      result.current.submitAmount(100);
    });
    expect(postLnurlInvoice).toHaveBeenCalledWith('sess', 'bob@example.com', 100_000, 'Thank');
    expect(payFromWallet).toHaveBeenCalledWith({ type: 'input', input: 'lnbc1relay' });
    expect(result.current.state).toEqual({
      step: 'confirm',
      recipient: 'bob@example.com',
      amountSats: 100,
      feeSats: 1,
    });
  });

  it('checks the bounds before it asks the api', async () => {
    const result = await relayAmountStep();
    act(() => {
      result.current.submitAmount(1);
    });
    expect(postLnurlInvoice).not.toHaveBeenCalled();
    expect(result.current.state).toMatchObject({ step: 'amount', amountError: true });
  });

  it('refuses an invoice whose amount differs from the one entered', async () => {
    const result = await relayAmountStep();
    vi.mocked(postLnurlInvoice).mockResolvedValue({ pr: 'lnbc1relay' });
    vi.mocked(payFromWallet).mockResolvedValue({
      kind: 'confirm',
      amountSats: 101,
      feeSats: 1,
      method: 'lightning',
      send: async () => ({ kind: 'paid' }),
    });
    await act(async () => {
      result.current.submitAmount(100);
    });
    expect(result.current.state).toEqual({ step: 'input', error: 'failed' });
  });

  it('keeps the amount step with the amount alert on Amount out of range', async () => {
    const result = await relayAmountStep();
    vi.mocked(postLnurlInvoice).mockRejectedValue(new LnurlRelayError('amount'));
    await act(async () => {
      result.current.submitAmount(100);
    });
    expect(result.current.busy).toBe(false);
    expect(result.current.state).toEqual({
      step: 'amount',
      target: expect.objectContaining({ type: 'relay' }) as unknown,
      amountError: true,
    });
  });

  it('keeps the amount step with the comment alert on Comment too long', async () => {
    const result = await relayAmountStep();
    vi.mocked(postLnurlInvoice).mockRejectedValue(new LnurlRelayError('comment'));
    await act(async () => {
      result.current.submitAmount(100);
    });
    expect(result.current.state).toEqual({
      step: 'amount',
      target: expect.objectContaining({ type: 'relay' }) as unknown,
      amountError: false,
      commentError: true,
    });
    act(() => {
      result.current.submitAmount(1);
    });
    expect(result.current.state).not.toHaveProperty('commentError');
  });

  it.each([
    [new LnurlRelayError('notPayable'), 'notPayable'],
    [new LnurlRelayError('notFound'), 'notFound'],
    [new LnurlRelayError('unreachable'), 'relayUnreachable'],
    [new LnurlRelayError('failed'), 'failed'],
    [new Error('other'), 'failed'],
  ])('returns to the input with an alert on %o', async (error, alert) => {
    const result = await relayAmountStep();
    vi.mocked(postLnurlInvoice).mockRejectedValue(error);
    await act(async () => {
      result.current.submitAmount(100);
    });
    expect(result.current.state).toEqual({ step: 'input', error: alert });
    expect(payFromWallet).not.toHaveBeenCalled();
  });

  it('fails without a session and asks the api nothing', async () => {
    const result = await relayAmountStep();
    act(() => {
      useAuthStore.setState({ session: null });
    });
    await act(async () => {
      result.current.submitAmount(100);
    });
    expect(postLnurlInvoice).not.toHaveBeenCalled();
    expect(result.current.state).toEqual({ step: 'input', error: 'failed' });
  });

  it.each([
    ['an invoice', (finish: Settle<{ pr: string }>) => finish.resolve({ pr: 'lnbc1relay' })],
    ['a refusal', (finish: Settle<{ pr: string }>) => finish.reject(new Error('x'))],
  ])('drops %s that arrives after cancel', async (_label, settle) => {
    const result = await relayAmountStep();
    const finish = pending(vi.mocked(postLnurlInvoice));
    act(() => {
      result.current.submitAmount(100);
    });
    expect(result.current.busy).toBe(true);
    act(() => {
      result.current.cancel();
    });
    await act(async () => {
      settle(finish);
    });
    expect(payFromWallet).not.toHaveBeenCalled();
    expect(result.current.state).toEqual({ step: 'input', error: null });
  });
});

describe('useWalletSend relay answers while the wallet opens', () => {
  it('asks the api for the invoice while the wallet opens, then quotes it once open', async () => {
    const result = await relayAmountStep();
    act(() => {
      useWalletStore.setState({ status: 'locked' });
    });
    vi.mocked(postLnurlInvoice).mockResolvedValue({ pr: 'lnbc1relay' });
    vi.mocked(payFromWallet).mockResolvedValue({
      kind: 'confirm',
      amountSats: 100,
      feeSats: 1,
      method: 'lnurl',
      send: async () => ({ kind: 'paid' }),
    });
    await act(async () => {
      result.current.submitAmount(100);
    });
    expect(postLnurlInvoice).toHaveBeenCalledWith('sess', 'bob@example.com', 100_000, '');
    expect(payFromWallet).not.toHaveBeenCalled();
    expect(result.current.state).toEqual({
      step: 'quote',
      recipient: 'bob@example.com',
      amountSats: 100,
    });
    await act(async () => {
      useWalletStore.setState({ status: 'ready' });
    });
    expect(payFromWallet).toHaveBeenCalledWith({ type: 'input', input: 'lnbc1relay' });
    expect(result.current.state).toMatchObject({ step: 'confirm', recipient: 'bob@example.com' });
  });

  it.each([
    ['an invoice', (finish: Settle<{ pr: string }>) => finish.resolve({ pr: 'lnbc1relay' })],
    ['an invoice refusal', (finish: Settle<{ pr: string }>) => finish.reject(new Error('x'))],
  ])('drops %s that settles after Cancel', async (_label, settle) => {
    const result = await relayAmountStep();
    const finish = pending(vi.mocked(postLnurlInvoice));
    act(() => {
      result.current.submitAmount(100);
    });
    act(() => {
      result.current.cancel();
    });
    await act(async () => {
      settle(finish);
    });
    expect(payFromWallet).not.toHaveBeenCalled();
    expect(result.current.state).toEqual({ step: 'input', error: null });
    expect(result.current.busy).toBe(false);
  });
});

describe('useWalletSend fixed amount', () => {
  const SHOP_URL = 'https://21.gifts/.well-known/lnurlp/shop';
  const SHOP_LNURL = encodeLnurl(SHOP_URL);
  const SHOP_LINK = `https://21.gifts/pl/?lightning=${SHOP_LNURL}`;
  const OUTSIDE_SHOP = encodeLnurl('https://example.com/.well-known/lnurlp/shop');
  const FIXED: WalletTarget = {
    type: 'lnurl',
    request: { details: { callback: 'shop' } },
    minSats: 7,
    maxSats: 7,
    commentMaxLength: 140,
    recipient: '21.gifts',
  };

  function confirmFixed(amountSats = 7): WalletPayResult {
    return {
      kind: 'confirm',
      amountSats,
      feeSats: 1,
      method: 'spark',
      send: async () => ({ kind: 'paid' }),
    };
  }

  it.each([
    ['the /pl/?lightning= link', SHOP_LINK],
    ['the bech32 LNURL', SHOP_LNURL],
    ['the lightning: LNURL', `lightning:${SHOP_LNURL}`],
  ])(
    'goes from %s on the own host straight to confirm without a message, naming the address',
    async (_label, text) => {
      target(FIXED);
      vi.mocked(payFromWallet).mockResolvedValue(confirmFixed());
      const { result } = renderHook(() => useWalletSend());
      act(() => {
        result.current.setComment('left over');
      });
      await typeAndSubmit(result, text);
      expect(parseWalletInput).toHaveBeenCalledWith(text);
      expect(postLnurlPayRequest).not.toHaveBeenCalled();
      expect(payFromWallet).toHaveBeenCalledTimes(1);
      expect(payFromWallet).toHaveBeenCalledWith({
        type: 'lnurl',
        request: FIXED.type === 'lnurl' ? FIXED.request : null,
        amountSats: 7,
      });
      expect(result.current.comment).toBe('');
      expect(result.current.busy).toBe(false);
      expect(result.current.state).toEqual({
        step: 'confirm',
        recipient: 'shop@21.gifts',
        amountSats: 7,
        feeSats: 1,
      });
    },
  );

  it('stays busy from the read until the prepared payment of a fixed amount', async () => {
    target(FIXED);
    const finish = pending(vi.mocked(payFromWallet));
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, SHOP_LINK);
    expect(result.current.busy).toBe(true);
    expect(result.current.state).toEqual({ step: 'input', error: null });
    await act(async () => {
      finish.resolve(confirmFixed());
    });
    expect(result.current.state).toMatchObject({ step: 'confirm', amountSats: 7 });
  });

  it('closes the confirm step of a fixed amount back to the input, not to an amount step', async () => {
    target(FIXED);
    vi.mocked(payFromWallet).mockResolvedValue(confirmFixed());
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, SHOP_LINK);
    expect(result.current.state.step).toBe('confirm');
    let closed = false;
    act(() => {
      closed = result.current.cancel();
    });
    expect(closed).toBe(true);
    expect(result.current.state).toEqual({ step: 'input', error: null });
    expect(result.current.text).toBe(SHOP_LINK);
  });

  it('maps a failed prepare of a fixed amount to the input alert', async () => {
    target(FIXED);
    vi.mocked(payFromWallet).mockResolvedValue({ kind: 'insufficient', failure: LOW });
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, SHOP_LINK);
    expect(result.current.state).toEqual({ step: 'input', error: 'insufficient' });
  });

  it('keeps the amount step for an own-host receiver whose bounds differ, naming the address', async () => {
    target({ ...FIXED, maxSats: 8 });
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, SHOP_LINK);
    expect(payFromWallet).not.toHaveBeenCalled();
    expect(result.current.state).toMatchObject({
      step: 'amount',
      amountError: false,
      target: { type: 'lnurl', minSats: 7, maxSats: 8, recipient: 'shop@21.gifts' },
    });
  });

  it('keeps the domain for an own-host LNURL that is not an address', async () => {
    target(FIXED);
    vi.mocked(payFromWallet).mockResolvedValue(confirmFixed());
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, encodeLnurl('https://21.gifts/pay/shop'));
    expect(result.current.state).toMatchObject({ step: 'confirm', recipient: '21.gifts' });
    expect(fetchMemberSparkInvoice).not.toHaveBeenCalled();
  });

  it('keeps the recipient the wallet read for a pasted Lightning address', async () => {
    target({ ...FIXED, recipient: 'shop@21.gifts' });
    vi.mocked(payFromWallet).mockResolvedValue(confirmFixed());
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'Shop@21.gifts');
    expect(result.current.state).toMatchObject({ step: 'confirm', recipient: 'shop@21.gifts' });
  });

  it.each([
    ['equal bounds', 7_000, 7_000],
    ['bounds that round to one whole sat', 6_001, 7_999],
  ])(
    'asks the api for the invoice of an outside receiver with %s and confirms it',
    async (_label, minSendableMsat, maxSendableMsat) => {
      vi.mocked(postLnurlPayRequest).mockResolvedValue({
        ...PAY_REQUEST,
        target: OUTSIDE_SHOP,
        minSendableMsat,
        maxSendableMsat,
      });
      vi.mocked(postLnurlInvoice).mockResolvedValue({ pr: 'lnbc70n1shop' });
      vi.mocked(payFromWallet).mockResolvedValue(confirmFixed());
      const { result } = renderHook(() => useWalletSend());
      act(() => {
        result.current.setComment('left over');
      });
      await typeAndSubmit(result, OUTSIDE_SHOP);
      expect(postLnurlPayRequest).toHaveBeenCalledWith('sess', OUTSIDE_SHOP);
      expect(postLnurlInvoice).toHaveBeenCalledWith('sess', OUTSIDE_SHOP, 7_000, '');
      expect(payFromWallet).toHaveBeenCalledWith({ type: 'input', input: 'lnbc70n1shop' });
      expect(result.current.comment).toBe('');
      expect(result.current.state).toEqual({
        step: 'confirm',
        recipient: 'shop@example.com',
        amountSats: 7,
        feeSats: 1,
      });
    },
  );

  it('names the address of an outside fixed receiver read from an address', async () => {
    vi.mocked(postLnurlPayRequest).mockResolvedValue({
      ...PAY_REQUEST,
      minSendableMsat: 7_000,
      maxSendableMsat: 7_000,
    });
    vi.mocked(postLnurlInvoice).mockResolvedValue({ pr: 'lnbc70n1shop' });
    vi.mocked(payFromWallet).mockResolvedValue(confirmFixed());
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'bob@example.com');
    expect(postLnurlInvoice).toHaveBeenCalledWith('sess', 'bob@example.com', 7_000, '');
    expect(result.current.state).toMatchObject({ step: 'confirm', recipient: 'bob@example.com' });
  });

  it('refuses an outside fixed invoice whose amount differs', async () => {
    vi.mocked(postLnurlPayRequest).mockResolvedValue({
      ...PAY_REQUEST,
      target: OUTSIDE_SHOP,
      minSendableMsat: 7_000,
      maxSendableMsat: 7_000,
    });
    vi.mocked(postLnurlInvoice).mockResolvedValue({ pr: 'lnbc70n1shop' });
    vi.mocked(payFromWallet).mockResolvedValue(confirmFixed(8));
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, OUTSIDE_SHOP);
    expect(result.current.state).toEqual({ step: 'input', error: 'failed' });
  });

  it.each([
    [new LnurlRelayError('amount'), 'failed'],
    [new LnurlRelayError('comment'), 'failed'],
    [new LnurlRelayError('notFound'), 'notFound'],
  ])(
    'returns to the input, never to an amount step, when the api refuses a fixed amount with %o',
    async (error, alert) => {
      vi.mocked(postLnurlPayRequest).mockResolvedValue({
        ...PAY_REQUEST,
        target: OUTSIDE_SHOP,
        minSendableMsat: 7_000,
        maxSendableMsat: 7_000,
      });
      vi.mocked(postLnurlInvoice).mockRejectedValue(error);
      const { result } = renderHook(() => useWalletSend());
      await typeAndSubmit(result, OUTSIDE_SHOP);
      expect(payFromWallet).not.toHaveBeenCalled();
      expect(result.current.busy).toBe(false);
      expect(result.current.state).toEqual({ step: 'input', error: alert });
    },
  );

  it('prepares a fixed amount again when its prepare settles after the wallet left ready and came back', async () => {
    target(FIXED);
    const finish = pending(vi.mocked(payFromWallet));
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, SHOP_LINK);
    expect(result.current.busy).toBe(true);
    act(() => {
      useWalletStore.setState({ status: 'locked' });
    });
    expect(result.current.busy).toBe(true);
    vi.mocked(payFromWallet).mockResolvedValue(confirmFixed());
    await act(async () => {
      useWalletStore.setState({ status: 'ready' });
    });
    await act(async () => {
      finish.resolve(confirmFixed());
    });
    expect(result.current.state).toMatchObject({ step: 'confirm' });
  });

  it('shows the quote step of an outside fixed amount while the wallet opens', async () => {
    vi.mocked(postLnurlPayRequest).mockResolvedValue({
      ...PAY_REQUEST,
      target: OUTSIDE_SHOP,
      minSendableMsat: 7_000,
      maxSendableMsat: 7_000,
    });
    const finish = pending(vi.mocked(postLnurlInvoice));
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, OUTSIDE_SHOP);
    expect(postLnurlInvoice).toHaveBeenCalled();
    act(() => {
      useWalletStore.setState({ status: 'locked' });
    });
    await act(async () => {
      finish.resolve({ pr: 'lnbc70n1shop' });
    });
    expect(payFromWallet).not.toHaveBeenCalled();
    expect(result.current.state).toMatchObject({ step: 'quote', amountSats: 7 });
    expect(result.current.walletWait).toBe('opening');
  });

  it('keeps the amount step and the address for an outside LNURL whose bounds differ', async () => {
    vi.mocked(postLnurlPayRequest).mockResolvedValue({ ...PAY_REQUEST, target: OUTSIDE_SHOP });
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, OUTSIDE_SHOP);
    expect(postLnurlInvoice).not.toHaveBeenCalled();
    expect(result.current.state).toMatchObject({
      step: 'amount',
      target: { type: 'relay', minSats: 2, maxSats: 1_000, recipient: 'shop@example.com' },
    });
  });
});

describe('useWalletSend shop charge', () => {
  const SHOP_QR = WALLET_SEND_VISUAL_FIXTURE.fixedLink;
  const CHARGE = {
    kind: 'invoice' as const,
    amountSats: 7_000,
    sparkInvoice: 'spark1shop',
    amountCurrency: null,
    amount: null,
    amountUsd: null,
    amountChf: null,
    amountEur: null,
    amountPhp: null,
  };

  function confirmShop(amountSats = 7_000): WalletPayResult {
    return {
      kind: 'confirm',
      amountSats,
      feeSats: 0,
      method: 'spark',
      send: async () => ({ kind: 'paid' }),
    };
  }

  it('pays the open charge of a shop QR with its Spark invoice and no fee', async () => {
    vi.mocked(fetchShopChargeInvoice).mockResolvedValue(CHARGE);
    vi.mocked(payFromWallet).mockResolvedValue(confirmShop());
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, SHOP_QR);
    expect(fetchShopChargeInvoice).toHaveBeenCalledWith('shop');
    expect(parseWalletInput).not.toHaveBeenCalled();
    expect(payFromWallet).toHaveBeenCalledWith({ type: 'input', input: 'spark1shop' });
    expect(result.current.state).toEqual({
      step: 'confirm',
      recipient: 'shop@21.gifts',
      amountSats: 7_000,
      feeSats: 0,
      chargeFigure: null,
    });
    expect(result.current.busy).toBe(false);
  });

  it('keeps the visitor snapshot when the charge has no typed pair', async () => {
    vi.mocked(fetchShopChargeInvoice).mockResolvedValue({
      ...CHARGE,
      amountUsd: '7.00',
    });
    vi.mocked(payFromWallet).mockResolvedValue(confirmShop());
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, SHOP_QR);
    expect(result.current.state).toMatchObject({
      step: 'confirm',
      chargeFigure: { code: 'USD', amount: '7.00' },
    });
  });

  it('keeps the stored PHP figure when the paid charge is sent', async () => {
    vi.mocked(fetchShopChargeInvoice).mockResolvedValue({
      ...CHARGE,
      amountCurrency: 'PHP',
      amount: '12.00',
      amountUsd: null,
      amountChf: null,
      amountEur: null,
      amountPhp: null,
    });
    vi.mocked(payFromWallet).mockResolvedValue(confirmShop());
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, SHOP_QR);
    expect(result.current.state).toEqual({
      step: 'confirm',
      recipient: 'shop@21.gifts',
      amountSats: 7_000,
      feeSats: 0,
      chargeFigure: { code: 'PHP', amount: '12.00' },
    });
    await act(async () => {
      result.current.confirm();
    });
    expect(result.current.state).toEqual({
      step: 'sent',
      amountSats: 7_000,
      recipient: 'shop@21.gifts',
      chargeFigure: { code: 'PHP', amount: '12.00' },
    });
  });

  it('asks a pasted own-host address for its charge', async () => {
    vi.mocked(fetchShopChargeInvoice).mockResolvedValue(CHARGE);
    vi.mocked(payFromWallet).mockResolvedValue(confirmShop());
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'Shop@21.gifts');
    expect(fetchShopChargeInvoice).toHaveBeenCalledWith('shop');
    expect(result.current.state).toMatchObject({ step: 'confirm', recipient: 'shop@21.gifts' });
  });

  it('reads the text with the wallet when the shop has no charge', async () => {
    target(LNURL);
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, SHOP_QR);
    expect(fetchShopChargeInvoice).toHaveBeenCalledWith('shop');
    expect(parseWalletInput).toHaveBeenCalledWith(SHOP_QR);
    expect(payFromWallet).not.toHaveBeenCalled();
    expect(result.current.state).toMatchObject({ step: 'amount', target: { member: 'shop' } });
  });

  it('falls back to the wallet read when the Spark quote fails after the wallet closed and opened again', async () => {
    vi.mocked(fetchShopChargeInvoice).mockResolvedValue(CHARGE);
    vi.mocked(payFromWallet).mockResolvedValueOnce(confirmShop());
    target(LNURL);
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, SHOP_QR);
    expect(result.current.state).toMatchObject({ step: 'confirm', recipient: 'shop@21.gifts' });
    vi.mocked(payFromWallet).mockResolvedValueOnce({ kind: 'failed', failure: FAILED });
    act(() => {
      useWalletStore.setState({ status: 'locked' });
    });
    expect(result.current.state.step).toBe('quote');
    await act(async () => {
      useWalletStore.setState({ status: 'ready' });
    });
    expect(payFromWallet).toHaveBeenCalledTimes(2);
    expect(parseWalletInput).toHaveBeenCalledWith(SHOP_QR);
    expect(result.current.state.step).toBe('amount');
    expect(result.current.busy).toBe(false);
  });

  it('pays an open charge without a Spark invoice over Lightning, without asking again', async () => {
    vi.mocked(fetchShopChargeInvoice).mockResolvedValue({ kind: 'fallback' });
    vi.mocked(payFromWallet).mockResolvedValue(confirmShop());
    target({ ...LNURL, minSats: 7_000, maxSats: 7_000 } as WalletTarget);
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, SHOP_QR);
    expect(parseWalletInput).toHaveBeenCalledWith(SHOP_QR);
    expect(fetchMemberSparkInvoice).not.toHaveBeenCalled();
    expect(payFromWallet).toHaveBeenCalledTimes(1);
    expect(payFromWallet).toHaveBeenCalledWith({
      type: 'lnurl',
      request: (LNURL as Extract<WalletTarget, { type: 'lnurl' }>).request,
      amountSats: 7_000,
    });
    expect(result.current.state).toMatchObject({ step: 'confirm', recipient: 'shop@21.gifts' });
  });

  it.each([
    ['a failed prepare', { kind: 'failed', failure: FAILED } as WalletPayResult],
    ['a closed wallet', { kind: 'unlock' } as WalletPayResult],
    ['another amount', confirmShop(21)],
  ])('falls back to the wallet read after %s', async (_label, prepared) => {
    vi.mocked(fetchShopChargeInvoice).mockResolvedValue(CHARGE);
    vi.mocked(payFromWallet).mockResolvedValue(prepared);
    target({ ...LNURL, minSats: 7_000, maxSats: 7_000 } as WalletTarget);
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, SHOP_QR);
    expect(parseWalletInput).toHaveBeenCalledWith(SHOP_QR);
    expect(payFromWallet).toHaveBeenCalledTimes(2);
    expect(payFromWallet).toHaveBeenLastCalledWith({
      type: 'lnurl',
      request: (LNURL as Extract<WalletTarget, { type: 'lnurl' }>).request,
      amountSats: 7_000,
    });
    expect(fetchMemberSparkInvoice).not.toHaveBeenCalled();
  });

  it('shows the low balance of a Spark payment instead of falling back', async () => {
    vi.mocked(fetchShopChargeInvoice).mockResolvedValue(CHARGE);
    vi.mocked(payFromWallet).mockResolvedValue({ kind: 'insufficient', failure: LOW });
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, SHOP_QR);
    expect(parseWalletInput).not.toHaveBeenCalled();
    expect(result.current.state).toEqual({ step: 'input', error: 'insufficient' });
    expect(result.current.busy).toBe(false);
  });

  it('asks a shop for its charge while the wallet opens, then quotes it once open', async () => {
    setWalletUsable('locked');
    vi.mocked(fetchShopChargeInvoice).mockResolvedValue(CHARGE);
    vi.mocked(payFromWallet).mockResolvedValue(confirmShop());
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, SHOP_QR);
    expect(fetchShopChargeInvoice).toHaveBeenCalledWith('shop');
    expect(payFromWallet).not.toHaveBeenCalled();
    expect(result.current.state).toEqual({
      step: 'quote',
      recipient: 'shop@21.gifts',
      amountSats: CHARGE.amountSats,
      chargeFigure: null,
    });
    await act(async () => {
      useWalletStore.setState({ status: 'ready' });
    });
    expect(payFromWallet).toHaveBeenCalledWith({ type: 'input', input: CHARGE.sparkInvoice });
    expect(result.current.state).toMatchObject({ step: 'confirm', recipient: 'shop@21.gifts' });
  });

  it('drops a charge answer that arrives after Cancel', async () => {
    const finish = pending(vi.mocked(fetchShopChargeInvoice));
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, SHOP_QR);
    act(() => {
      result.current.abandon();
    });
    await act(async () => {
      finish.resolve(CHARGE);
    });
    expect(payFromWallet).not.toHaveBeenCalled();
    expect(parseWalletInput).not.toHaveBeenCalled();
    expect(result.current.state).toEqual({ step: 'input', error: null });
  });
});

describe('useWalletSend member without a charge', () => {
  const MEMBER: WalletTarget = { ...LNURL, recipient: 'alice@21.gifts' };
  const LIGHTNING = {
    type: 'lnurl',
    request: (LNURL as Extract<WalletTarget, { type: 'lnurl' }>).request,
    amountSats: 100,
    comment: 'Thank',
  };
  const LIGHTNING_NO_MESSAGE = {
    type: 'lnurl',
    request: LIGHTNING.request,
    amountSats: 100,
  };

  function prepared(amountSats = 100, feeSats = 0): WalletPayResult {
    return {
      kind: 'confirm',
      amountSats,
      feeSats,
      method: 'spark',
      send: async () => ({ kind: 'paid' }),
    };
  }

  async function memberAmountStep(
    text = 'Alice@21.gifts',
  ): Promise<{ current: ReturnType<typeof useWalletSend> }> {
    target(MEMBER);
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, text);
    act(() => {
      result.current.setComment('  Thanks a lot ');
    });
    return result;
  }

  it.each([
    ['a pasted address', 'Alice@21.gifts'],
    [
      'the /pl/?lightning= link',
      `https://21.gifts/pl/?lightning=${encodeLnurl('https://21.gifts/.well-known/lnurlp/alice')}`,
    ],
  ])(
    'pays the amount entered for %s with the member Spark invoice and no fee',
    async (_label, text) => {
      const result = await memberAmountStep(text);
      expect(fetchShopChargeInvoice).toHaveBeenCalledWith('alice');
      expect(result.current.state).toMatchObject({
        step: 'amount',
        target: { type: 'lnurl', member: 'alice', recipient: 'alice@21.gifts' },
      });
      vi.mocked(fetchMemberSparkInvoice).mockResolvedValue('spark1alice');
      vi.mocked(payFromWallet).mockResolvedValue(prepared());
      await act(async () => {
        result.current.submitAmount(100);
      });
      expect(fetchMemberSparkInvoice).toHaveBeenCalledWith('alice', 100, 'Thank');
      expect(payFromWallet).toHaveBeenCalledTimes(1);
      expect(payFromWallet).toHaveBeenCalledWith({ type: 'input', input: 'spark1alice' });
      expect(result.current.busy).toBe(false);
      expect(result.current.state).toEqual({
        step: 'confirm',
        recipient: 'alice@21.gifts',
        amountSats: 100,
        feeSats: 0,
      });
    },
  );

  it('stays busy while the Spark invoice is asked', async () => {
    const result = await memberAmountStep();
    const finish = pending(vi.mocked(fetchMemberSparkInvoice));
    await act(async () => {
      result.current.submitAmount(100);
    });
    expect(result.current.busy).toBe(true);
    expect(payFromWallet).not.toHaveBeenCalled();
    vi.mocked(payFromWallet).mockResolvedValue(prepared());
    await act(async () => {
      finish.resolve('spark1alice');
    });
    expect(result.current.state).toMatchObject({ step: 'confirm', feeSats: 0 });
  });

  it('pays over Lightning when the api issues no Spark invoice', async () => {
    const result = await memberAmountStep();
    vi.mocked(payFromWallet).mockResolvedValue(prepared(100, 2));
    await act(async () => {
      result.current.submitAmount(100);
    });
    expect(fetchMemberSparkInvoice).toHaveBeenCalledWith('alice', 100, 'Thank');
    expect(payFromWallet).toHaveBeenCalledTimes(1);
    expect(payFromWallet).toHaveBeenCalledWith(LIGHTNING);
    expect(result.current.state).toEqual({
      step: 'confirm',
      recipient: 'alice@21.gifts',
      amountSats: 100,
      feeSats: 2,
    });
  });

  it.each([
    ['a failed prepare', { kind: 'failed', failure: FAILED } as WalletPayResult],
    ['a closed wallet', { kind: 'unlock' } as WalletPayResult],
    ['another amount', prepared(21)],
  ])('pays over Lightning after %s of the Spark invoice', async (_label, first) => {
    const result = await memberAmountStep();
    vi.mocked(fetchMemberSparkInvoice).mockResolvedValue('spark1alice');
    vi.mocked(payFromWallet).mockResolvedValueOnce(first).mockResolvedValueOnce(prepared(100, 2));
    await act(async () => {
      result.current.submitAmount(100);
    });
    expect(payFromWallet).toHaveBeenCalledTimes(2);
    expect(payFromWallet).toHaveBeenLastCalledWith(LIGHTNING);
    expect(result.current.state).toMatchObject({ step: 'confirm', feeSats: 2 });
  });

  it('shows the low balance of the Spark payment instead of falling back', async () => {
    const result = await memberAmountStep();
    vi.mocked(fetchMemberSparkInvoice).mockResolvedValue('spark1alice');
    vi.mocked(payFromWallet).mockResolvedValue({ kind: 'insufficient', failure: LOW });
    await act(async () => {
      result.current.submitAmount(100);
    });
    expect(payFromWallet).toHaveBeenCalledTimes(1);
    expect(result.current.state).toEqual({ step: 'input', error: 'insufficient' });
  });

  it('sends no message when it is blank', async () => {
    const result = await memberAmountStep();
    act(() => {
      result.current.setComment('   ');
    });
    vi.mocked(payFromWallet).mockResolvedValue(prepared());
    await act(async () => {
      result.current.submitAmount(100);
    });
    expect(fetchMemberSparkInvoice).toHaveBeenCalledWith('alice', 100, '');
    expect(payFromWallet).toHaveBeenCalledWith(LIGHTNING_NO_MESSAGE);
  });

  it('drops a Spark invoice that arrives after the amount step was closed', async () => {
    const result = await memberAmountStep();
    const finish = pending(vi.mocked(fetchMemberSparkInvoice));
    await act(async () => {
      result.current.submitAmount(100);
    });
    act(() => {
      result.current.cancel();
    });
    await act(async () => {
      finish.resolve('spark1alice');
    });
    expect(payFromWallet).not.toHaveBeenCalled();
    expect(result.current.state).toEqual({ step: 'input', error: null });
  });

  it('quotes a Spark invoice that arrives after the wallet left ready once it is open', async () => {
    const result = await memberAmountStep();
    const finish = pending(vi.mocked(fetchMemberSparkInvoice));
    await act(async () => {
      result.current.submitAmount(100);
    });
    act(() => {
      useWalletStore.setState({ status: 'locked' });
    });
    await act(async () => {
      finish.resolve('spark1alice');
    });
    expect(payFromWallet).not.toHaveBeenCalled();
    expect(result.current.state).toEqual({
      step: 'quote',
      recipient: 'alice@21.gifts',
      amountSats: 100,
    });
  });

  it('names the member as <name>@<host> whatever case or www. the text uses', async () => {
    const result = await memberAmountStep('Alice@www.21.gifts');
    expect(fetchShopChargeInvoice).toHaveBeenCalledWith('alice');
    expect(result.current.state).toMatchObject({
      step: 'amount',
      target: { member: 'alice', recipient: 'alice@21.gifts' },
    });
  });

  it('asks no Spark invoice for an address on another host read by the wallet', async () => {
    target({ ...LNURL, recipient: 'bob@pay.example' });
    vi.mocked(payFromWallet).mockResolvedValue(prepared(100, 1));
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'sp1qexample');
    await act(async () => {
      result.current.submitAmount(100);
    });
    expect(fetchShopChargeInvoice).not.toHaveBeenCalled();
    expect(fetchMemberSparkInvoice).not.toHaveBeenCalled();
    expect(payFromWallet).toHaveBeenCalledWith(LIGHTNING_NO_MESSAGE);
  });
});

describe('useWalletSend unreadable text', () => {
  it('shows the unreadable alert when reading the text throws', async () => {
    vi.mocked(parseWalletInput).mockResolvedValue({
      kind: 'target',
      target: undefined as unknown as WalletTarget,
    });
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'lnbc1');
    expect(result.current.busy).toBe(false);
    expect(result.current.state).toEqual({ step: 'input', error: 'unreadable' });
  });

  it('shows the unreadable alert when an outside pay request cannot be read', async () => {
    vi.mocked(postLnurlPayRequest).mockResolvedValue({
      minSendableMsat: 1_000,
      maxSendableMsat: 9_000,
      commentAllowed: 0,
      domain: 'example.com',
    } as unknown as LnurlPayRequest);
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'bob@example.com');
    expect(result.current.state).toEqual({ step: 'input', error: 'unreadable' });
  });

  it('shows the unreadable alert when a shop charge answer cannot be read', async () => {
    vi.mocked(fetchShopChargeInvoice).mockResolvedValue(
      null as unknown as Awaited<ReturnType<typeof fetchShopChargeInvoice>>,
    );
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, WALLET_SEND_VISUAL_FIXTURE.fixedLink);
    expect(result.current.state).toEqual({ step: 'input', error: 'unreadable' });
  });

  it('drops a prepare that rejects after Cancel', async () => {
    target(LNURL);
    const prepare = pending<WalletPayResult>(vi.mocked(payFromWallet));
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'bob@21.gifts');
    await act(async () => {
      result.current.submitAmount(100);
    });
    expect(payFromWallet).toHaveBeenCalledTimes(1);
    act(() => {
      result.current.cancel();
    });
    await act(async () => {
      prepare.reject(new Error('gone'));
    });
    expect(result.current.state).toEqual({ step: 'input', error: null });
  });

  it('shows the unreadable alert when a read rejects after the wallet locks', async () => {
    const read = pending<Awaited<ReturnType<typeof parseWalletInput>>>(vi.mocked(parseWalletInput));
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'lnbc1');
    expect(result.current.busy).toBe(true);
    act(() => {
      useWalletStore.setState({ status: 'locked' });
    });
    await act(async () => {
      read.reject(new Error('gone'));
    });
    expect(result.current.state).toEqual({ step: 'input', error: 'unreadable' });
    expect(result.current.busy).toBe(false);
  });

  it('shows the failed alert when a prepare answer cannot be read', async () => {
    target({ type: 'request', input: 'lnbc1', amountSats: 21, recipient: 'Coffee' });
    vi.mocked(payFromWallet).mockResolvedValue(undefined as unknown as WalletPayResult);
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'lnbc1');
    expect(result.current.busy).toBe(false);
    expect(result.current.state).toEqual({ step: 'input', error: 'failed' });
  });
});

describe('useWalletSend failure report', () => {
  const REQUEST: WalletTarget = { type: 'request', input: 'lnbc1', amountSats: 21, recipient: 'r' };

  it('reports a failed prepare under send, with the amount and the session', async () => {
    target(REQUEST);
    vi.mocked(payFromWallet).mockResolvedValue({ kind: 'failed', failure: FAILED });
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'lnbc1');
    expect(result.current.state).toEqual({ step: 'input', error: 'failed' });
    expect(reportPaymentFailure).toHaveBeenCalledTimes(1);
    expect(reportPaymentFailure).toHaveBeenCalledWith({ ...FAILED, amountSats: 21 }, 'send', {
      session: 'sess',
    });
  });

  it('reports a balance too low, which the report keeps out of error reporting', async () => {
    target(REQUEST);
    vi.mocked(payFromWallet).mockResolvedValue({ kind: 'insufficient', failure: LOW });
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'lnbc1');
    expect(reportPaymentFailure).toHaveBeenCalledWith({ ...LOW, amountSats: 21 }, 'send', {
      session: 'sess',
    });
  });

  it('reports a handler that threw as app_error', async () => {
    target(REQUEST);
    vi.mocked(payFromWallet).mockResolvedValue(undefined as unknown as WalletPayResult);
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'lnbc1');
    expect(reportPaymentFailure).toHaveBeenCalledWith(
      expect.objectContaining({
        stage: 'prepare',
        reason: 'app_error',
        method: 'unknown',
        amountSats: 21,
        error: expect.any(TypeError),
      }),
      'send',
      { session: 'sess' },
    );
  });

  it('does not report a prepare that rejects after the view closed', async () => {
    target(REQUEST);
    let reject: (error: Error) => void = () => undefined;
    vi.mocked(payFromWallet).mockReturnValue(
      new Promise<WalletPayResult>((_, fail) => {
        reject = fail;
      }),
    );
    const { result, unmount } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'lnbc1');
    unmount();
    await act(async () => {
      reject(new Error('late'));
    });
    expect(reportPaymentFailure).not.toHaveBeenCalled();
  });

  it('leaves a read that rejects after the view closed ended', async () => {
    let reject: (error: Error) => void = () => undefined;
    vi.mocked(parseWalletInput).mockReturnValue(
      new Promise((_, fail) => {
        reject = fail;
      }),
    );
    const { result, unmount } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'lnbc1');
    expect(parseWalletInput).toHaveBeenCalledWith('lnbc1');
    unmount();
    await act(async () => {
      reject(new Error('late'));
    });
    expect(result.current.state).toEqual({ step: 'input', error: null });
    expect(reportPaymentFailure).not.toHaveBeenCalled();
  });

  it('reports a failed send with its late outcome, under the session the send started in', async () => {
    target(REQUEST);
    const sentLate = Promise.resolve(false);
    const failure: PaymentFailure = { ...FAILED, stage: 'send', reason: 'timeout' };
    vi.mocked(payFromWallet).mockResolvedValue(
      confirmWith(async () => ({ kind: 'failed', failure, sentLate })),
    );
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'lnbc1');
    expect(reportPaymentFailure).not.toHaveBeenCalled();
    await act(async () => {
      result.current.confirm();
    });
    expect(reportPaymentFailure).toHaveBeenCalledWith({ ...failure, amountSats: 2_100 }, 'send', {
      session: 'sess',
      sentLate,
    });
  });

  it('does not report a paid send', async () => {
    target(REQUEST);
    vi.mocked(payFromWallet).mockResolvedValue(confirmWith(async () => ({ kind: 'paid' })));
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'lnbc1');
    await act(async () => {
      result.current.confirm();
    });
    expect(result.current.state.step).toBe('sent');
    expect(reportPaymentFailure).not.toHaveBeenCalled();
  });

  it('renews an expired base-chain quote without a report, and reports the renewed one that fails', async () => {
    const address = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq';
    target({ type: 'onchain', address, amountSats: null, recipient: 'bc1qar0srr…wf5mdq' });
    const fees = { fast: 2_840, medium: 1_420, slow: 710 };
    vi.mocked(payFromWallet).mockResolvedValueOnce({
      kind: 'confirm',
      amountSats: 50_000,
      feeSats: fees.medium,
      method: 'onchain',
      onchain: { fees, spendableFeeSats: 10_000 },
      send: async () => ({ kind: 'expired', failure: EXPIRED }),
    });
    vi.mocked(payFromWallet).mockResolvedValueOnce({ kind: 'failed', failure: BELOW });
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, address);
    await act(async () => {
      result.current.submitAmount(50_000);
    });
    await act(async () => {
      result.current.confirm();
    });
    expect(payFromWallet).toHaveBeenCalledTimes(2);
    expect(reportPaymentFailure).toHaveBeenCalledTimes(1);
    expect(reportPaymentFailure).toHaveBeenCalledWith({ ...BELOW, amountSats: 50_000 }, 'send', {
      session: 'sess',
    });
  });

  it('reports an amount the SDK refuses as too small for a base-chain address', async () => {
    const address = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq';
    target({ type: 'onchain', address, amountSats: null, recipient: 'bc1qar0srr…wf5mdq' });
    vi.mocked(payFromWallet).mockResolvedValue({
      kind: 'belowMinimum',
      minSats: 294,
      failure: BELOW,
    });
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, address);
    await act(async () => {
      result.current.submitAmount(100);
    });
    expect(result.current.state).toMatchObject({ step: 'amount', amountError: true });
    expect(reportPaymentFailure).toHaveBeenCalledWith({ ...BELOW, amountSats: 100 }, 'send', {
      session: 'sess',
    });
  });

  it.each([
    [new LnurlRelayError('notPayable'), 'relay_not_payable'],
    [new LnurlRelayError('notFound'), 'relay_not_found'],
    [new LnurlRelayError('unreachable'), 'relay_unreachable'],
    [new LnurlRelayError('amount'), 'relay_amount'],
    [new LnurlRelayError('comment'), 'relay_comment'],
    [new LnurlRelayError('failed'), 'relay_failed'],
    [new Error('offline'), 'relay_failed'],
  ])('reports the relay invoice refusal %s as %s', async (error, reason) => {
    const result = await relayAmountStep();
    vi.mocked(postLnurlInvoice).mockRejectedValue(error);
    await act(async () => {
      result.current.submitAmount(100);
    });
    expect(reportPaymentFailure).toHaveBeenCalledWith(
      { stage: 'prepare', reason, method: 'lnurl', amountSats: 100, feeSats: null, error },
      'send',
      { session: 'sess' },
    );
  });

  it('reports a relay invoice of another amount as amount_mismatch', async () => {
    const result = await relayAmountStep();
    vi.mocked(postLnurlInvoice).mockResolvedValue({ pr: 'lnbc1relay' });
    vi.mocked(payFromWallet).mockResolvedValue({
      kind: 'confirm',
      amountSats: 101,
      feeSats: 1,
      method: 'lightning',
      send: async () => ({ kind: 'paid' }),
    });
    await act(async () => {
      result.current.submitAmount(100);
    });
    expect(reportPaymentFailure).toHaveBeenCalledWith(
      {
        stage: 'prepare',
        reason: 'amount_mismatch',
        method: 'lightning',
        amountSats: 100,
        feeSats: 1,
      },
      'send',
      { session: 'sess' },
    );
  });

  it('does not report a member Spark invoice that falls back to the address, only the fallback', async () => {
    target({ ...LNURL, recipient: 'alice@21.gifts' });
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, 'Alice@21.gifts');
    vi.mocked(fetchMemberSparkInvoice).mockResolvedValue('spark1alice');
    const lnurlFailure: PaymentFailure = { ...FAILED, method: 'lnurl', amountSats: 100 };
    vi.mocked(payFromWallet)
      .mockResolvedValueOnce({ kind: 'failed', failure: { ...FAILED, method: 'spark' } })
      .mockResolvedValueOnce({ kind: 'failed', failure: lnurlFailure });
    await act(async () => {
      result.current.submitAmount(100);
    });
    expect(payFromWallet).toHaveBeenCalledTimes(2);
    expect(reportPaymentFailure).toHaveBeenCalledTimes(1);
    expect(reportPaymentFailure).toHaveBeenCalledWith(lnurlFailure, 'send', { session: 'sess' });
  });

  const OPEN_CHARGE = {
    kind: 'invoice' as const,
    amountSats: 7_000,
    sparkInvoice: 'spark1shop',
    amountCurrency: null,
    amount: null,
    amountUsd: null,
    amountChf: null,
    amountEur: null,
    amountPhp: null,
  };

  it('reports a shop charge under pos, at prepare and at send', async () => {
    const charge = {
      kind: 'invoice' as const,
      amountSats: 7_000,
      sparkInvoice: 'spark1shop',
      amountCurrency: null,
      amount: null,
      amountUsd: null,
      amountChf: null,
      amountEur: null,
      amountPhp: null,
    };
    vi.mocked(fetchShopChargeInvoice).mockResolvedValue(charge);
    vi.mocked(payFromWallet).mockResolvedValueOnce({ kind: 'insufficient', failure: LOW });
    const low = renderHook(() => useWalletSend());
    await typeAndSubmit(low.result, WALLET_SEND_VISUAL_FIXTURE.fixedLink);
    expect(reportPaymentFailure).toHaveBeenLastCalledWith({ ...LOW, amountSats: 7_000 }, 'pos', {
      session: 'sess',
    });
    low.unmount();

    const failure: PaymentFailure = { ...FAILED, stage: 'send', method: 'spark' };
    vi.mocked(payFromWallet).mockResolvedValueOnce({
      kind: 'confirm',
      amountSats: 7_000,
      feeSats: 0,
      method: 'spark',
      send: async () => ({ kind: 'failed', failure }),
    });
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, WALLET_SEND_VISUAL_FIXTURE.fixedLink);
    await act(async () => {
      result.current.confirm();
    });
    expect(reportPaymentFailure).toHaveBeenLastCalledWith(
      { ...failure, amountSats: 7_000 },
      'pos',
      {
        session: 'sess',
        sentLate: undefined,
      },
    );
  });

  it('reports an open charge whose Spark attempt and fallback both fail once, under pos', async () => {
    vi.mocked(fetchShopChargeInvoice).mockResolvedValue(OPEN_CHARGE);
    target({ ...LNURL, minSats: 7_000, maxSats: 7_000 } as WalletTarget);
    const lnurlFailure: PaymentFailure = { ...FAILED, method: 'lnurl' };
    vi.mocked(payFromWallet)
      .mockResolvedValueOnce({ kind: 'failed', failure: { ...FAILED, method: 'spark' } })
      .mockResolvedValueOnce({ kind: 'failed', failure: lnurlFailure });
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, WALLET_SEND_VISUAL_FIXTURE.fixedLink);
    expect(payFromWallet).toHaveBeenCalledTimes(2);
    expect(reportPaymentFailure).toHaveBeenCalledTimes(1);
    expect(reportPaymentFailure).toHaveBeenCalledWith(
      { ...lnurlFailure, amountSats: 7_000 },
      'pos',
      { session: 'sess' },
    );
    expect(result.current.state).toEqual({ step: 'input', error: 'failed' });
  });

  it('reports a failed fallback of an open charge that reads as an invoice under pos', async () => {
    vi.mocked(fetchShopChargeInvoice).mockResolvedValue(OPEN_CHARGE);
    target({ type: 'request', input: 'lnbc1', amountSats: 7_000, recipient: 'Shop' });
    vi.mocked(payFromWallet)
      .mockResolvedValueOnce({ kind: 'failed', failure: { ...FAILED, method: 'spark' } })
      .mockResolvedValueOnce({ kind: 'failed', failure: FAILED });
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, WALLET_SEND_VISUAL_FIXTURE.fixedLink);
    expect(reportPaymentFailure).toHaveBeenCalledTimes(1);
    expect(reportPaymentFailure).toHaveBeenCalledWith({ ...FAILED, amountSats: 7_000 }, 'pos', {
      session: 'sess',
    });
  });
});

describe('useWalletSend shop payment', () => {
  const STARTED_AT = Date.now();
  const SHOP_LINK = `https://21.gifts/pl/?lightning=${encodeLnurl('https://21.gifts/.well-known/lnurlp/shop')}`;
  const OTHER_LINK = `https://app.example/pl?lightning=${encodeLnurl('https://pay.example/l/7')}`;
  const NO_FIAT = {
    amountCurrency: null,
    amount: null,
    amountUsd: null,
    amountChf: null,
    amountEur: null,
    amountPhp: null,
  };

  function payRequest(patch: Partial<OcpPayRequest> = {}): OcpPayRequest {
    return {
      id: 'shop',
      callback: 'https://21.gifts/lnurlp/cb/shop',
      quoteId: 'scan',
      quoteExpiresAt: '2999-01-01T00:00:00.000Z',
      payment: 'p1',
      priceAsset: 'BTC',
      priceAmount: '0.000021',
      methods: [],
      displayName: 'Example Store',
      metadata: '[]',
      ...patch,
    };
  }

  function offer(
    request = payRequest(),
    methods: OcpWalletMethod[] = ['Spark', 'Lightning'],
  ): void {
    vi.mocked(readOcpOffer).mockResolvedValue({ kind: 'request', request, methods });
  }

  function details(patch: Partial<OcpDetails> = {}): OcpDetailsResult {
    return {
      kind: 'details',
      details: {
        method: 'Spark',
        quoteId: 'details',
        amountSats: 2_100,
        expiresAtMs: Date.now() + 60_000,
        input: 'spark1shop',
        proofUrl: 'https://21.gifts/lnurlp/tx/shop',
        statusUrl: null,
        ...patch,
      },
    };
  }

  function stored(patch: Partial<OcpPayment> = {}): OcpPayment {
    return {
      transferId: '0190a8c2-3f4b-7d1e-8a6c-5b2f9e0d4c71',
      wallet: '',
      method: 'Spark',
      payUrl: 'https://21.gifts/.well-known/lnurlp/shop',
      payment: 'p1',
      quoteId: 'details',
      proofUrl: 'https://21.gifts/lnurlp/tx/shop',
      statusUrl: null,
      amountSats: 2_100,
      recipient: 'Example Store',
      figure: null,
      startedAt: STARTED_AT,
      state: 'sent',
      reportedAgain: false,
      dismissed: false,
      ...patch,
    };
  }

  /** Puts a payment into the store and the storage, as the send left it. */
  function keep(payment: OcpPayment): void {
    window.localStorage.setItem(OCP_PAYMENTS_KEY, JSON.stringify([payment]));
    readOcpPayments();
  }

  function confirmable(
    send: () => Promise<WalletSendResult> = async () => ({ kind: 'paid' }),
  ): void {
    vi.mocked(payFromWallet).mockResolvedValue({
      kind: 'confirm',
      amountSats: 2_100,
      feeSats: 0,
      method: 'spark',
      send,
    });
  }

  type Hook = { current: ReturnType<typeof useWalletSend> };

  async function toMethod(text = SHOP_LINK): Promise<Hook> {
    const { result } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, text);
    return result;
  }

  async function toConfirm(text = SHOP_LINK): Promise<Hook> {
    const result = await toMethod(text);
    await act(async () => {
      result.current.submitMethod();
    });
    return result;
  }

  it('asks a pay link for version 2 first and shows price, shop, and methods', async () => {
    offer();
    vi.mocked(fetchShopChargeFiat).mockResolvedValue({
      ...NO_FIAT,
      amountCurrency: 'PHP',
      amount: '120.00',
    });
    const result = await toMethod();
    expect(readOcpOffer).toHaveBeenCalledWith(`${window.location.origin}/.well-known/lnurlp/shop`);
    expect(fetchShopChargeFiat).toHaveBeenCalledWith('shop', 2_100);
    expect(result.current.state).toMatchObject({
      step: 'method',
      methods: ['Spark', 'Lightning'],
      method: 'Spark',
      offer: {
        link: { recipient: 'shop@21.gifts' },
        chargeFigure: { code: 'PHP', amount: '120.00' },
      },
    });
    expect(result.current.busy).toBe(false);
    expect(getOcpDetails).not.toHaveBeenCalled();
    expect(parseWalletInput).not.toHaveBeenCalled();
  });

  it('takes the fiat price of a shop on another host, and none of a currency it does not show', async () => {
    for (const code of ['USD', 'CHF', 'EUR', 'PHP'] as const) {
      offer(payRequest({ priceAsset: code, priceAmount: '12.50' }));
      const result = await toMethod(OTHER_LINK);
      expect(result.current.state).toMatchObject({
        offer: {
          link: { recipient: 'pay.example', ownShop: null },
          chargeFigure: { code, amount: '12.50' },
        },
      });
    }
    expect(fetchShopChargeFiat).not.toHaveBeenCalled();
    for (const patch of [{ priceAsset: 'THB', priceAmount: '400' }, { priceAmount: 1 }]) {
      offer(payRequest({ priceAsset: 'CHF', ...patch }));
      const result = await toMethod(OTHER_LINK);
      expect(
        result.current.state.step === 'method' && result.current.state.offer,
      ).not.toHaveProperty('chargeFigure');
    }
  });

  it('pays a code without a version 2 answer exactly as before', async () => {
    target(LNURL);
    const result = await toMethod();
    expect(fetchShopChargeInvoice).toHaveBeenCalledWith('shop');
    expect(parseWalletInput).toHaveBeenCalledWith(SHOP_LINK);
    expect(result.current.state.step).toBe('amount');
  });

  it('lets a member of this host without an open payment be paid any amount, another shop not', async () => {
    target(LNURL);
    vi.mocked(readOcpOffer).mockResolvedValue({ kind: 'alert', error: 'ocpNoPayment' });
    const member = await toMethod();
    expect(member.current.state.step).toBe('amount');
    const other = await toMethod(OTHER_LINK);
    expect(other.current.state).toEqual({ step: 'input', error: 'ocpNoPayment' });
    expect(other.current.busy).toBe(false);
  });

  it('never asks a Lightning address or a payment request for version 2', async () => {
    target(LNURL);
    vi.mocked(postLnurlPayRequest).mockRejectedValue(new Error('down'));
    for (const text of ['bob@21.gifts', 'bob@example.com', 'lnbc1']) {
      await toMethod(text);
    }
    expect(readOcpOffer).not.toHaveBeenCalled();
  });

  it('shows the state of a payment that was already sent instead of a second one', async () => {
    offer();
    vi.mocked(startedOcpPayment).mockReturnValue(stored());
    const result = await toMethod();
    expect(startedOcpPayment).toHaveBeenCalledWith('p1');
    expect(result.current.state).toEqual({ step: 'ocp', payment: stored() });
    expect(result.current.busy).toBe(false);
  });

  it('drops an answer that comes after the payer left, and reads a failure as unreadable', async () => {
    let answer: (value: Awaited<ReturnType<typeof readOcpOffer>>) => void = () => undefined;
    vi.mocked(readOcpOffer).mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const result = await toMethod();
    act(() => {
      result.current.abandon();
    });
    await act(async () => {
      answer({ kind: 'alert', error: 'ocpBusy' });
    });
    expect(result.current.state).toEqual({ step: 'input', error: null });
    offer();
    let figure: (value: null) => void = () => undefined;
    vi.mocked(fetchShopChargeFiat).mockReturnValue(
      new Promise((resolve) => {
        figure = resolve;
      }),
    );
    const second = await toMethod();
    act(() => {
      second.current.abandon();
    });
    await act(async () => {
      figure(null);
    });
    expect(second.current.state).toEqual({ step: 'input', error: null });
    vi.mocked(readOcpOffer).mockRejectedValue(new Error('app'));
    const third = await toMethod();
    expect(third.current.state).toEqual({ step: 'input', error: 'unreadable' });
  });

  it('prepares the exact amount to the address under a transfer ID of its own', async () => {
    offer();
    vi.mocked(getOcpDetails).mockResolvedValue(details());
    confirmable();
    const result = await toConfirm();
    expect(getOcpDetails).toHaveBeenCalledWith(
      `${window.location.origin}/.well-known/lnurlp/shop`,
      payRequest(),
      'Spark',
      expect.any(AbortSignal),
    );
    expect(payFromWallet).toHaveBeenCalledWith({
      type: 'input',
      input: 'spark1shop',
      amountSats: 2_100,
      transferId: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
    expect(result.current.state).toMatchObject({
      step: 'confirm',
      recipient: 'shop@21.gifts',
      amountSats: 2_100,
      feeSats: 0,
      ocp: { merchant: 'Example Store', method: 'Spark', statusUrl: null },
    });
    expect(sendOcpPayment).not.toHaveBeenCalled();
  });

  it('pays the invoice as it is when the payer chose Lightning', async () => {
    offer();
    vi.mocked(getOcpDetails).mockResolvedValue(
      details({ method: 'Lightning', input: 'lnbc21u1shop', proofUrl: null }),
    );
    confirmable();
    const result = await toMethod();
    act(() => {
      result.current.setMethod('Lightning');
    });
    expect(result.current.state).toMatchObject({ method: 'Lightning' });
    await act(async () => {
      result.current.submitMethod();
    });
    expect(vi.mocked(payFromWallet).mock.calls[0]?.[0]).toEqual({
      type: 'input',
      input: 'lnbc21u1shop',
      transferId: expect.any(String),
    });
  });

  it('ignores a method the shop does not offer, and every choice outside its step or while busy', async () => {
    offer(payRequest(), ['Spark']);
    vi.mocked(getOcpDetails).mockReturnValue(new Promise(() => undefined));
    const idle = renderHook(() => useWalletSend()).result;
    act(() => {
      idle.current.setMethod('Spark');
      idle.current.submitMethod();
    });
    expect(idle.current.state).toEqual({ step: 'input', error: null });
    const result = await toMethod();
    act(() => {
      result.current.setMethod('Lightning');
    });
    expect(result.current.state).toMatchObject({ method: 'Spark' });
    await act(async () => {
      result.current.submitMethod();
    });
    act(() => {
      result.current.setMethod('Spark');
      result.current.submitMethod();
    });
    expect(getOcpDetails).toHaveBeenCalledTimes(1);
  });

  it('takes a method off that cannot pay, and ends when none is left', async () => {
    offer();
    vi.mocked(getOcpDetails).mockResolvedValue({ kind: 'method' });
    const result = await toConfirm();
    expect(result.current.state).toMatchObject({
      step: 'method',
      methods: ['Lightning'],
      method: 'Lightning',
      gone: true,
    });
    expect(result.current.busy).toBe(false);
    await act(async () => {
      result.current.submitMethod();
    });
    expect(result.current.state).toEqual({ step: 'input', error: 'ocpNoMethod' });
  });

  it('offers Lightning when Spark cannot be prepared, because nothing was sent yet', async () => {
    offer();
    vi.mocked(getOcpDetails).mockResolvedValue(details());
    vi.mocked(payFromWallet).mockResolvedValue({ kind: 'failed', failure: FAILED });
    const result = await toConfirm();
    expect(result.current.state).toMatchObject({ methods: ['Lightning'], gone: true });
    expect(sendOcpPayment).not.toHaveBeenCalled();
  });

  it('shows the alert of a refused choice, and drops an answer after Cancel', async () => {
    offer();
    vi.mocked(getOcpDetails).mockResolvedValue({ kind: 'alert', error: 'ocpInvalid' });
    const result = await toConfirm();
    expect(result.current.state).toEqual({ step: 'input', error: 'ocpInvalid' });
    vi.mocked(getOcpDetails).mockRejectedValue(new Error('app'));
    const broken = await toConfirm();
    expect(broken.current.state).toEqual({ step: 'input', error: 'unreadable' });
    let answer: (value: OcpDetailsResult) => void = () => undefined;
    vi.mocked(getOcpDetails).mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const left = await toConfirm();
    const signal = vi.mocked(getOcpDetails).mock.lastCall?.[3];
    act(() => {
      left.current.cancel();
    });
    expect(signal?.aborted).toBe(true);
    await act(async () => {
      answer(details());
    });
    expect(left.current.state).toEqual({ step: 'input', error: null });
    expect(payFromWallet).not.toHaveBeenCalled();
  });

  it('sends once after the confirmation and follows the stored payment', async () => {
    offer(payRequest({ displayName: null }));
    vi.mocked(getOcpDetails).mockResolvedValue(details());
    const send = vi.fn(async (): Promise<WalletSendResult> => ({ kind: 'paid' }));
    confirmable(send);
    vi.mocked(sendOcpPayment).mockImplementation(async (payment, run) => {
      const result = await run();
      keep({ ...stored(), ...payment });
      vi.mocked(startedOcpPayment).mockReturnValue(readOcpPayments()[0] ?? null);
      return { kind: 'started', result };
    });
    const result = await toConfirm();
    const { transferId } = vi.mocked(payFromWallet).mock.calls[0]?.[0] as { transferId: string };
    await act(async () => {
      result.current.confirm();
      result.current.confirm();
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(sendOcpPayment).toHaveBeenCalledWith(
      {
        transferId,
        wallet: '',
        method: 'Spark',
        payUrl: `${window.location.origin}/.well-known/lnurlp/shop`,
        payment: 'p1',
        quoteId: 'details',
        proofUrl: 'https://21.gifts/lnurlp/tx/shop',
        statusUrl: null,
        amountSats: 2_100,
        recipient: 'shop@21.gifts',
        figure: null,
      },
      expect.any(Function),
    );
    expect(result.current.state).toMatchObject({ step: 'ocp', payment: { state: 'sent' } });
    expect(result.current.text).toBe('');
    expect(reportPaymentFailure).not.toHaveBeenCalled();
    act(() => {
      keep({ ...stored(), transferId, state: 'refused' });
    });
    expect(result.current.state).toMatchObject({ payment: { state: 'refused' } });
    act(() => {
      result.current.cancel();
    });
    expect(result.current.state).toEqual({ step: 'input', error: null });
    expect(readOcpPayments()[0]?.dismissed).toBe(true);
  });

  it('keeps the notice of a payment whose state was closed while it is open', async () => {
    keep(stored());
    offer();
    vi.mocked(startedOcpPayment).mockReturnValue(stored());
    const result = await toMethod();
    act(() => {
      result.current.cancel();
    });
    expect(readOcpPayments()[0]?.dismissed).toBe(false);
  });

  it('reports an unclear send and follows it, never offering another way to pay', async () => {
    offer();
    vi.mocked(getOcpDetails).mockResolvedValue(details());
    confirmable();
    const failure: PaymentFailure = { ...FAILED, stage: 'send', reason: 'timeout' };
    const sentLate = new Promise<boolean>(() => undefined);
    vi.mocked(sendOcpPayment).mockImplementation(async () => {
      vi.mocked(startedOcpPayment).mockReturnValue(stored({ state: 'sending' }));
      return { kind: 'started', result: { kind: 'failed', failure, sentLate } };
    });
    const result = await toConfirm();
    await act(async () => {
      result.current.confirm();
    });
    expect(result.current.state).toMatchObject({ step: 'ocp', payment: { state: 'sending' } });
    expect(reportPaymentFailure).toHaveBeenCalledWith({ ...failure, amountSats: 2_100 }, 'pos', {
      session: 'sess',
      sentLate,
    });
  });

  it.each([
    [{ kind: 'known', payment: null } as const, 'ocpBusy'],
    [{ kind: 'notKept' } as const, 'failed'],
    [{ kind: 'started', result: { kind: 'insufficient', failure: LOW } } as const, 'insufficient'],
    [{ kind: 'started', result: { kind: 'failed', failure: FAILED } } as const, 'failed'],
  ])('returns to the input when nothing was sent: %o', async (outcome, error) => {
    offer();
    vi.mocked(getOcpDetails).mockResolvedValue(details());
    confirmable();
    vi.mocked(sendOcpPayment).mockResolvedValue(outcome);
    const result = await toConfirm();
    await act(async () => {
      result.current.confirm();
    });
    expect(result.current.state).toEqual({ step: 'input', error });
    expect(result.current.sending).toBe(false);
  });

  it('shows the payment another tab sent', async () => {
    offer();
    vi.mocked(getOcpDetails).mockResolvedValue(details());
    confirmable();
    vi.mocked(sendOcpPayment).mockResolvedValue({ kind: 'known', payment: stored() });
    const result = await toConfirm();
    await act(async () => {
      result.current.confirm();
    });
    expect(result.current.state).toEqual({ step: 'ocp', payment: stored() });
  });

  it('drops the result of a send after the view was closed', async () => {
    offer();
    vi.mocked(getOcpDetails).mockResolvedValue(details());
    confirmable();
    let finish: (value: { kind: 'notKept' }) => void = () => undefined;
    vi.mocked(sendOcpPayment).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { result, unmount } = renderHook(() => useWalletSend());
    await typeAndSubmit(result, SHOP_LINK);
    await act(async () => {
      result.current.submitMethod();
    });
    act(() => {
      result.current.confirm();
    });
    expect(result.current.sending).toBe(true);
    unmount();
    await act(async () => {
      finish({ kind: 'notKept' });
    });
    expect(result.current.state).toMatchObject({ step: 'confirm' });
  });

  describe('while the payer looks at the confirm step', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('closes it when the payment data runs out, and never sends after that', async () => {
      offer();
      confirmable();
      vi.useFakeTimers();
      vi.mocked(getOcpDetails).mockResolvedValue(details());
      const result = await toConfirm();
      const { confirm } = result.current;
      act(() => {
        vi.advanceTimersByTime(59_999);
      });
      expect(result.current.state.step).toBe('confirm');
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(result.current.state).toEqual({ step: 'input', error: 'ocpExpired' });
      act(() => {
        confirm();
      });
      expect(sendOcpPayment).not.toHaveBeenCalled();
    });

    it('refuses a Send pressed after the end, before the timer has run', async () => {
      offer();
      confirmable();
      vi.useFakeTimers();
      vi.mocked(getOcpDetails).mockResolvedValue(details());
      const result = await toConfirm();
      vi.setSystemTime(Date.now() + 60_000);
      act(() => {
        result.current.confirm();
      });
      expect(result.current.state).toEqual({ step: 'input', error: 'ocpExpired' });
      expect(sendOcpPayment).not.toHaveBeenCalled();
    });

    it('leaves a payment alone that was sent or cancelled just before its end', async () => {
      offer();
      confirmable();
      vi.useFakeTimers();
      vi.mocked(getOcpDetails).mockResolvedValue(details());
      vi.mocked(sendOcpPayment).mockReturnValue(new Promise(() => undefined));
      const sent = await toConfirm();
      act(() => {
        sent.current.confirm();
        vi.advanceTimersByTime(60_000);
      });
      expect(sent.current.state.step).toBe('confirm');
      expect(sent.current.sending).toBe(true);
      vi.mocked(getOcpDetails).mockResolvedValue(details());
      const cancelled = await toConfirm();
      act(() => {
        cancelled.current.cancel();
        vi.advanceTimersByTime(60_000);
      });
      expect(cancelled.current.state).toEqual({ step: 'input', error: null });
    });

    it.each([
      ['Completed', 'ocpEnded'],
      ['Cancelled', 'ocpEnded'],
      ['Expired', 'ocpExpired'],
    ] as const)('closes it when the shop says %s', async (final, error) => {
      offer();
      confirmable();
      vi.mocked(getOcpDetails).mockResolvedValue(details({ statusUrl: 'https://21.gifts/s' }));
      let tell: (status: OcpFinalStatus | null) => void = () => undefined;
      vi.mocked(waitOcpStatus).mockReturnValue(
        new Promise((resolve) => {
          tell = resolve;
        }),
      );
      const result = await toConfirm();
      expect(waitOcpStatus).toHaveBeenCalledWith('https://21.gifts/s', expect.any(AbortSignal), {
        holds: true,
      });
      await act(async () => {
        tell(final);
      });
      expect(result.current.state).toEqual({ step: 'input', error });
    });

    it('stays open when the status cannot be followed, and stops following on Cancel', async () => {
      offer();
      confirmable();
      vi.mocked(getOcpDetails).mockResolvedValue(
        details({ method: 'Lightning', proofUrl: null, statusUrl: 'https://21.gifts/s' }),
      );
      vi.mocked(waitOcpStatus).mockResolvedValue(null);
      const result = await toConfirm();
      expect(result.current.state.step).toBe('confirm');
      // Only Spark was checked for a held status read.
      expect(vi.mocked(waitOcpStatus).mock.lastCall?.[2]).toEqual({ holds: false });
      act(() => {
        result.current.cancel();
      });
      expect(vi.mocked(waitOcpStatus).mock.lastCall?.[1].aborted).toBe(true);
    });
  });

  it('quotes again under the same transfer ID when the wallet opens anew', async () => {
    offer();
    vi.mocked(getOcpDetails).mockResolvedValue(details());
    confirmable();
    const result = await toConfirm();
    await act(async () => {
      useWalletStore.setState({ status: 'connecting' });
    });
    expect(result.current.state.step).toBe('quote');
    await act(async () => {
      useWalletStore.setState({ status: 'ready' });
    });
    expect(result.current.state).toMatchObject({ step: 'confirm', ocp: { method: 'Spark' } });
    const ids = vi
      .mocked(payFromWallet)
      .mock.calls.map(([request]) => (request.type === 'input' ? request.transferId : null));
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
  });

  it('shows the fiat figure of the offer on the confirm step, and none when the shop names none', async () => {
    vi.mocked(getOcpDetails).mockResolvedValue(details());
    confirmable();
    offer(payRequest({ priceAsset: 'PHP', priceAmount: '120.00' }));
    const figure = await toConfirm(OTHER_LINK);
    expect(figure.current.state).toMatchObject({
      step: 'confirm',
      chargeFigure: { code: 'PHP', amount: '120.00' },
    });
    offer();
    const none = await toConfirm(OTHER_LINK);
    expect(none.current.state.step).toBe('confirm');
    expect(none.current.state).not.toHaveProperty('chargeFigure');
  });

  it('ends the wait for the payment data when the payer leaves the view', async () => {
    offer();
    vi.mocked(getOcpDetails).mockReturnValue(new Promise(() => undefined));
    const result = await toConfirm();
    act(() => {
      result.current.abandon();
    });
    expect(vi.mocked(getOcpDetails).mock.lastCall?.[3].aborted).toBe(true);
    expect(result.current.state).toEqual({ step: 'input', error: null });
  });

  it('treats the stand-in wallet of the e2e pin as open', async () => {
    process.env.NEXT_PUBLIC_E2E_NOW = '2026-01-07T12:00:00.000Z';
    window.history.replaceState({}, '', '/wallet?visual=ocp-e2e-payment');
    useWalletStore.setState({ status: 'disabled' });
    useAuthStore.setState({ account: null });
    offer();
    vi.mocked(getOcpDetails).mockResolvedValue(details());
    confirmable();
    const result = await toConfirm();
    expect(result.current.state.step).toBe('confirm');
  });
});

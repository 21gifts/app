import { act, cleanup, renderHook } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SEND_LINK_PARAM, useSendLink } from '@/hooks/useSendLink';
import { useWalletSend, type UseWalletSendResult } from '@/hooks/useWalletSend';
import { fetchShopChargeInvoice } from '@/lib/pos';
import { parseWalletInput } from '@/lib/wallet/wallet-service';
import { setWalletUsable } from '@/__tests__/wallet-pay-fixture';
import { useAuthStore } from '@/stores/auth-store';

vi.mock('@/lib/wallet/wallet-service', () => ({
  connectWallet: vi.fn(),
  parseWalletInput: vi.fn(),
  payFromWallet: vi.fn(),
}));

vi.mock('@/lib/pos', () => ({
  fetchShopChargeInvoice: vi.fn(),
  fetchMemberSparkInvoice: vi.fn(),
}));

vi.mock('@/components/FiatPreferenceProvider', () => ({
  useFiatPreference: (): { fiat: 'USD'; setFiat: () => void } => ({
    fiat: 'USD',
    setFiat: () => undefined,
  }),
}));

/**
 * Opens a page that uses the hook and waits until its effects have run.
 *
 * @param openSend - The spy for the Send opener.
 * @param sendTo - The spy for `sendTo`, or `undefined` for a page without a send flow.
 * @returns Renders the page again.
 */
async function openPage(
  openSend: () => void,
  sendTo: ((value: string) => void) | undefined,
): Promise<() => Promise<void>> {
  // Only `sendTo` is read by the hook.
  const send = sendTo === undefined ? undefined : ({ sendTo } as unknown as UseWalletSendResult);
  const { rerender } = await act(async () => renderHook(() => useSendLink(openSend, send)));
  return () => act(async () => rerender());
}

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

describe('useSendLink', () => {
  it('uses `send` as the query parameter', () => {
    expect(SEND_LINK_PARAM).toBe('send');
  });

  it('opens Send, reads the member address at once, and removes only `send`', async () => {
    window.history.replaceState(null, '', '/wallet?send=tondo-fond&tab=1#top');
    const openSend = vi.fn();
    const sendTo = vi.fn();
    await openPage(openSend, sendTo);
    expect(openSend).toHaveBeenCalledTimes(1);
    // jsdom runs on localhost, which addresses name as 21.gifts.
    expect(sendTo).toHaveBeenCalledWith('tondo-fond@21.gifts');
    const { pathname, search, hash } = window.location;
    expect(`${pathname}${search}${hash}`).toBe('/wallet?tab=1#top');
  });

  it('lower-cases the handle and leaves a bare path when nothing else was in the query', async () => {
    window.history.replaceState(null, '', '/wallet?send=Tondo-Fond');
    const sendTo = vi.fn();
    await openPage(vi.fn(), sendTo);
    expect(sendTo).toHaveBeenCalledWith('tondo-fond@21.gifts');
    expect(`${window.location.pathname}${window.location.search}`).toBe('/wallet');
  });

  it('runs once: a later render of the same entry opens nothing again', async () => {
    window.history.replaceState(null, '', '/wallet?send=tondo-fond');
    const openSend = vi.fn();
    const sendTo = vi.fn();
    const renderAgain = await openPage(openSend, sendTo);
    await renderAgain();
    expect(openSend).toHaveBeenCalledTimes(1);
    expect(sendTo).toHaveBeenCalledTimes(1);
  });

  it('reaches the amount step of the real send flow when Strict Mode runs the effects twice', async () => {
    useAuthStore.setState({ session: 'sess', account: null });
    setWalletUsable();
    window.history.replaceState(null, '', '/wallet?send=tondo-fond');
    vi.mocked(fetchShopChargeInvoice).mockResolvedValue({ kind: 'none' });
    vi.mocked(parseWalletInput).mockResolvedValue({
      kind: 'target',
      target: {
        type: 'lnurl',
        request: { details: {} },
        minSats: 10,
        maxSats: 1_000,
        commentMaxLength: 0,
        recipient: 'tondo-fond@21.gifts',
      },
    });
    const openSend = vi.fn();
    const { result } = await act(async () =>
      renderHook(
        () => {
          const send = useWalletSend();
          useSendLink(openSend, send);
          return send;
        },
        { wrapper: StrictMode },
      ),
    );
    expect(openSend).toHaveBeenCalledTimes(1);
    expect(fetchShopChargeInvoice).toHaveBeenCalledTimes(1);
    expect(result.current.busy).toBe(false);
    expect(result.current.state).toMatchObject({
      step: 'amount',
      target: { recipient: 'tondo-fond@21.gifts' },
    });
    expect(window.location.search).toBe('');
  });

  it.each([
    ['a full address', 'bob@example.com'],
    // A real BOLT11 request is far longer than the 32 characters a username
    // may have. A short `lnbc…` text is a valid username and is read as the
    // member address `<username>@<host>` (see the test below).
    [
      'a payment request',
      'lnbc21000n1p54u09dpp5gyjj0mzas99ht7ryr67cwkllhun2zxmurqpcpcc7sv7hwl86nkyshp5ewnunlsxs9mz7ctw5x5a8re84asfyuhxr7herhyx54qlz20whr5q',
    ],
    ['a payment request with the `lightning:` scheme', 'lightning:lnbc21n1p54u09d'],
    ['an empty value', ''],
  ])('removes and ignores %s', async (_label, value) => {
    window.history.replaceState(
      null,
      '',
      `/wallet?${SEND_LINK_PARAM}=${encodeURIComponent(value)}`,
    );
    const openSend = vi.fn();
    const sendTo = vi.fn();
    await openPage(openSend, sendTo);
    expect(openSend).not.toHaveBeenCalled();
    expect(sendTo).not.toHaveBeenCalled();
    expect(window.location.search).toBe('');
  });

  it('reads a username that starts like a payment request only as a member address', async () => {
    window.history.replaceState(null, '', '/wallet?send=lnbc1example');
    const sendTo = vi.fn();
    await openPage(vi.fn(), sendTo);
    expect(sendTo).toHaveBeenCalledTimes(1);
    expect(sendTo).toHaveBeenCalledWith('lnbc1example@21.gifts');
    expect(sendTo).not.toHaveBeenCalledWith('lnbc1example');
  });

  it('does nothing without the parameter', async () => {
    window.history.replaceState(null, '', '/wallet?receive=1');
    const openSend = vi.fn();
    const sendTo = vi.fn();
    await openPage(openSend, sendTo);
    expect(openSend).not.toHaveBeenCalled();
    expect(sendTo).not.toHaveBeenCalled();
    expect(window.location.search).toBe('?receive=1');
  });

  it('leaves the parameter for later on a page without a send flow', async () => {
    window.history.replaceState(null, '', '/wallet?send=tondo-fond');
    const openSend = vi.fn();
    await openPage(openSend, undefined);
    expect(openSend).not.toHaveBeenCalled();
    expect(window.location.search).toBe('?send=tondo-fond');
  });
});

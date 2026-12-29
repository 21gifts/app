'use client';

import { useCallback, useEffect, useState } from 'react';
import { useWalletSetup } from '@/hooks/useWalletSetup';
import { visualPin } from '@/lib/visual-pin';
import { canUnlockWallet } from '@/lib/wallet/wallet-phrase';
import { connectWallet } from '@/lib/wallet/wallet-service';
import { useAuthStore } from '@/stores/auth-store';
import { useWalletStore, type WalletStatus } from '@/stores/wallet-store';

/** Balance used by the deterministic `/wallet` visual fixture (Playwright builds only). */
export const WALLET_VISUAL_FIXTURE_SATS = 21_000;

/** Screenshot pin that shows the wallet code still downloading. */
const DOWNLOADING_PIN = 'balance-downloading';

/** Screenshot pin that shows the kept balance while the wallet still syncs. */
const REFRESHING_PIN = 'balance-refreshing';

/** Screenshot pin that shows a connected wallet whose first sync goes on. */
const SYNCING_PIN = 'balance-syncing';

/** Screenshot pin that shows the same while the one-time setup is still due. */
const SETUP_SYNCING_PIN = 'setup-syncing';

/** Screenshot pin that shows a failed open which the wallet recovers from by itself. */
const REOPENING_PIN = 'balance-reopening';

/**
 * How long the `?visual=balance-reopening` pin shows the failed open before
 * it shows the ready wallet, in milliseconds (Playwright builds only).
 */
export const WALLET_VISUAL_REOPEN_MS = 4_000;

/**
 * Wallet state a signed-in screen renders. There is no locked state: signed
 * in means the wallet is open in this tab, so a store that has not started
 * connecting yet shows as `connecting`.
 */
export type WalletViewStatus = Exclude<WalletStatus, 'locked'>;

/** State and actions exposed to the wallet balance entry surface. */
export interface UseWalletResult {
  /** Wallet state the screen should render. */
  status: WalletViewStatus;
  /** Current whole-sat balance, or `null` before it is available. */
  balanceSats: number | null;
  /**
   * While `status` is `connecting`: the balance of the last sync in this
   * browser, to be shown marked as being refreshed; otherwise `null`. Never the
   * basis of a payment.
   */
  keptBalanceSats: number | null;
  /** Connects again after an error, in this page. */
  retry: () => void;
  /**
   * True while `status` is `connecting` and the wallet code is still being
   * downloaded for the first time in this page.
   */
  downloading: boolean;
  /**
   * True while `status` is `connecting` and the connected wallet has been
   * collecting its payments for longer than the connect limit, without a kept
   * balance to show.
   */
  syncing: boolean;
  /**
   * True while `status` is `error` because the background wallet setup gave
   * up; the balance shows the inline setup note instead of the open error.
   */
  setupFailed: boolean;
  /**
   * True while `status` is `error` after a failed open and the wallet is
   * opened again automatically in the background; the status turns `ready`
   * on its own once a retry succeeds.
   */
  retrying: boolean;
}

/**
 * Status pinned by `?visual=`, honoured only in a Playwright build.
 *
 * @param reopened - Whether the `balance-reopening` pin has reached its ready half.
 * @returns The pinned status, or `null` for the live wallet.
 */
function visualStatus(reopened: boolean): WalletViewStatus | null {
  const visual = visualPin();
  switch (visual) {
    case REOPENING_PIN:
      return reopened ? 'ready' : 'error';
    case 'balance-connecting':
    case DOWNLOADING_PIN:
    case REFRESHING_PIN:
    case SYNCING_PIN:
    case SETUP_SYNCING_PIN:
    case 'setup-pending':
      return 'connecting';
    case 'balance-ready':
    case 'history-empty':
    case 'history-rows':
    case 'history-heart':
    case 'history-heart-pending':
    case 'heart-payment':
    case 'heart-payment-pending':
    case 'history-repayment':
    case 'repayment-payment':
    case 'received-from-member':
    case 'received-member-unknown':
    case 'sent-to-member':
    case 'sent-member-unknown':
    case 'history-error':
    case 'wallet-received':
    case 'move-arrived':
    case 'move-minting':
    case 'move-invoice':
    // A balance too low to pay is a ready wallet, so the forum home shows its Receive for Add Bitcoin.
    case 'wallet-pay-insufficient':
      return 'ready';
    case 'balance-error':
    case 'balance-setup-failed':
      return 'error';
    default:
      return visual?.startsWith('send-') === true ? 'ready' : null;
  }
}

/**
 * Selects the wallet balance state and a guarded retry. A signed-in member's
 * wallet is open in this tab (`OnboardingGate` shows the login otherwise), so
 * there is no unlock here: a store that has not connected yet shows
 * `connecting`. While the one-time wallet setup is still due the balance
 * shows `connecting` until the wallet is verified, or `error` with
 * `setupFailed` once the setup gave up. After a failed open the status is
 * `error` with `retrying` set while the wallet service opens the wallet again
 * in the background, and turns `ready` on its own. While the wallet code is
 * still downloading, the status is `connecting` with `downloading` set. While
 * the wallet still syncs and this browser kept its last balance, the status is
 * `connecting` with `keptBalanceSats` set; without a kept balance it is
 * `connecting` with `syncing` set once the sync takes longer than the connect
 * limit, also while the setup is due. Retry
 * connects again in this page; a failed download is downloaded again, so the
 * page is never reloaded. Visual pins (`?visual=balance-…`,
 * `?visual=history-…` including `history-heart`, `history-heart-pending`, and
 * `history-repayment`, `?visual=heart-payment`, `?visual=heart-payment-pending`,
 * `?visual=repayment-payment`, `?visual=received-from-member`,
 * `?visual=received-member-unknown`, `?visual=sent-to-member`, and
 * `?visual=sent-member-unknown`,
 * `?visual=wallet-received`, `?visual=move-arrived`, `?visual=move-minting`,
 * `?visual=move-invoice` and `?visual=wallet-pay-insufficient` as ready,
 * `?visual=setup-pending` as connecting, `?visual=balance-downloading` as
 * connecting with `downloading`, `?visual=balance-refreshing` as connecting
 * with the kept balance, `?visual=balance-syncing` and
 * `?visual=setup-syncing` as connecting with `syncing`, and the `?visual=send-…` pins as ready,
 * and `?visual=balance-reopening` as a failed open with `retrying` that turns
 * ready after {@link WALLET_VISUAL_REOPEN_MS}) are honoured only in a Playwright
 * build
 * (`getE2eNow()` set) and leave retry inert while pinned.
 *
 * @returns Wallet balance state and a stable retry for `/wallet`.
 */
export function useWallet(): UseWalletResult {
  const storeStatus = useWalletStore((state) => state.status);
  const storeBalanceSats = useWalletStore((state) => state.balanceSats);
  const storeKeptBalanceSats = useWalletStore((state) => state.keptBalanceSats);
  const storeRetrying = useWalletStore((state) => state.retrying);
  const storeDownloading = useWalletStore((state) => state.downloading);
  const syncing = useWalletStore((state) => state.syncing);
  const account = useAuthStore((state) => state.account);
  const [reopened, setReopened] = useState(false);
  const pinnedStatus = visualStatus(reopened);
  const setup = useWalletSetup();

  useEffect(() => {
    if (visualPin() !== REOPENING_PIN) {
      return;
    }
    const timer = setTimeout(() => {
      setReopened(true);
    }, WALLET_VISUAL_REOPEN_MS);
    return () => {
      clearTimeout(timer);
    };
  }, []);

  const retry = useCallback((): void => {
    if (pinnedStatus !== null) {
      return;
    }
    void connectWallet();
  }, [pinnedStatus]);

  if (pinnedStatus !== null) {
    return {
      status: pinnedStatus,
      balanceSats: pinnedStatus === 'ready' ? WALLET_VISUAL_FIXTURE_SATS : null,
      keptBalanceSats: visualPin() === REFRESHING_PIN ? WALLET_VISUAL_FIXTURE_SATS : null,
      retry,
      downloading: visualPin() === DOWNLOADING_PIN,
      syncing: visualPin() === SYNCING_PIN || visualPin() === SETUP_SYNCING_PIN,
      setupFailed: pinnedStatus === 'error' && setup.failed,
      retrying: pinnedStatus === 'error' && visualPin() === REOPENING_PIN,
    };
  }
  const base = {
    balanceSats: null,
    keptBalanceSats: null,
    retry,
    downloading: false,
    syncing: false,
    setupFailed: false,
    retrying: false,
  };
  if (storeStatus === 'disabled' || !canUnlockWallet(account)) {
    return { ...base, status: 'disabled' };
  }
  const downloading = storeStatus === 'connecting' && storeDownloading;
  if (setup.due) {
    return setup.failed
      ? { ...base, status: 'error', setupFailed: true }
      : { ...base, status: 'connecting', downloading, syncing };
  }
  return {
    ...base,
    status: storeStatus === 'locked' ? 'connecting' : storeStatus,
    balanceSats: storeBalanceSats,
    keptBalanceSats: storeKeptBalanceSats,
    downloading,
    syncing,
    retrying: storeStatus === 'error' && storeRetrying,
  };
}

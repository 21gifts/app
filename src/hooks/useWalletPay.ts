'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useWalletSetup } from '@/hooks/useWalletSetup';
import { visualPin } from '@/lib/visual-pin';
import { payInvoiceSparkFirst } from '@/lib/wallet/invoice-pay';
import {
  reportPaymentFailure,
  type PayFlow,
  type PaymentFailure,
} from '@/lib/wallet/payment-failure';
import { canUnlockWallet } from '@/lib/wallet/wallet-phrase';
import { needsWalletSetup } from '@/lib/wallet/wallet-setup';
import {
  connectWallet,
  payFromWallet,
  refreshWallet,
  type WalletSendResult,
} from '@/lib/wallet/wallet-service';
import { logInteraction } from '@/lib/interaction-log';
import { useAuthStore } from '@/stores/auth-store';
import { useWalletStore } from '@/stores/wallet-store';

/**
 * How long a pay sheet keeps waiting on its long-poll after a send, before it
 * shows the neutral "not confirmed yet" sentence. A confirmation closes the
 * sheet earlier. Applies to a send that failed or timed out, and to a sent
 * payment whose screen has no long-poll that closes the sheet (repayment).
 */
export const WALLET_PAY_CONFIRM_WAIT_MS = 60_000;

/**
 * How often the pay slot reads the synced wallet balance while `insufficient`
 * shows, so Bitcoin that arrives without a wallet event still ends that view.
 */
export const WALLET_PAY_BALANCE_POLL_MS = 4_000;

/**
 * What the pay slot of a pay sheet shows. The in-app wallet is the only way
 * to pay; there is no other wallet to hand the payment to.
 *
 * - `unavailable`: this account has no wallet it can pay from here (the wallet
 *   is not configured, or the account cannot hold one).
 * - `preparing`: the wallet connects, its one-time setup runs in the
 *   background, or it reads amount and fee.
 * - `syncing`: the wallet is connected and its first sync takes long; the slot
 *   goes on by itself once the wallet is ready.
 * - `setupFailed`: the background wallet setup gave up; the inline setup note
 *   offers **Try again**.
 * - `confirm`: fee shown, **Send** pays.
 * - `paying`: the payment is sent or was sent; the sheet's long-poll waits.
 * - `insufficient`: the balance does not cover the payment; the slot reads the
 *   synced balance every {@link WALLET_PAY_BALANCE_POLL_MS} and prepares again
 *   once it covers amount and known fee.
 * - `failed`: the wallet could not connect or could not prepare this
 *   payment; **Try again** starts over.
 * - `unconfirmed`: the sheet is still open {@link WALLET_PAY_CONFIRM_WAIT_MS}
 *   after a send (failed, timed out, or sent without a confirmation yet).
 */
export type WalletPayView =
  | 'unavailable'
  | 'preparing'
  | 'syncing'
  | 'confirm'
  | 'paying'
  | 'insufficient'
  | 'failed'
  | 'setupFailed'
  | 'unconfirmed';

/**
 * Where the last send stands: `pending` from the tap until the wallet answers (and, for a send the
 * app stopped waiting for, until the SDK says whether it still went out), `paid` once it went out,
 * `null` before a send and after one that did not go out.
 */
export type WalletPaySent = 'pending' | 'paid' | null;

/** State and actions of the pay slot. */
export interface UseWalletPayResult {
  /** What the slot shows. */
  view: WalletPayView;
  /** Where the last send stands; only `paid` means the payment went out. */
  sent: WalletPaySent;
  /** Fee in whole sats from the prepare response, or `null` before it is known. */
  feeSats: number | null;
  /**
   * Whole sats still missing while `insufficient` shows: amount plus the known
   * fee minus the balance, or `null` when the balance is unknown or covers that.
   */
  missingSats: number | null;
  /** Sends the prepared payment once. */
  pay: () => void;
  /** Starts over after `failed`: connects the wallet again or prepares again. */
  retry: () => void;
}

type Phase =
  'idle' | 'preparing' | 'confirm' | 'paying' | 'insufficient' | 'unconfirmed' | 'failed';

/**
 * The invoice and sheet amount a prepared send belongs to: the request tried
 * first, its Lightning payment request (paid when the wallet refuses the Spark
 * invoice), and the amount.
 */
interface PreparedKey {
  input: string;
  pr: string;
  amountSats: number;
}

/** A prepared send together with the invoice and amount it was prepared for. */
interface PreparedSend extends PreparedKey {
  send: () => Promise<WalletSendResult>;
}

/**
 * Whether a prepared send belongs to the invoice and amount the sheet shows now.
 *
 * @param key - Prepared send or its key, or `null`.
 * @param input - Current request text.
 * @param pr - Current Lightning payment request of the same invoice.
 * @param amountSats - Current sheet amount.
 * @returns `true` only for a prepared send of this invoice and amount.
 */
function preparedMatches<T extends PreparedKey>(
  key: T | null,
  input: string,
  pr: string,
  amountSats: number,
): key is T {
  return key !== null && key.input === input && key.pr === pr && key.amountSats === amountSats;
}

const VISUAL_VIEWS: Record<string, WalletPayView> = {
  'wallet-pay-unavailable': 'unavailable',
  'wallet-pay-preparing': 'preparing',
  'wallet-pay-syncing': 'syncing',
  'wallet-pay-confirm': 'confirm',
  'wallet-pay-paying': 'paying',
  'wallet-pay-insufficient': 'insufficient',
  'wallet-pay-failed': 'failed',
  'wallet-pay-setup-failed': 'setupFailed',
  'wallet-pay-unconfirmed': 'unconfirmed',
};

/**
 * Pinned view from `?visual=wallet-pay-…`, honoured only in a Playwright build.
 *
 * @returns The pinned view, or `null`.
 */
function visualView(): WalletPayView | null {
  const visual = visualPin();
  return visual === null ? null : (VISUAL_VIEWS[visual] ?? null);
}

/**
 * Runs the in-app wallet payment of one invoice. The wallet pays
 * `sparkInvoice` when the api issued one, otherwise the payment request `pr`
 * (`payInvoiceSparkFirst`): a Spark invoice the wallet refuses at prepare is
 * reported under `flow` and `pr` is prepared instead, so the sheet still pays
 * over Lightning.
 * The view is `unavailable` when the wallet is not configured or the member
 * cannot hold it. A signed-in member's wallet is open in this tab
 * (`OnboardingGate` shows the login otherwise), so there is no unlock step:
 * once the wallet is `ready` the slot prepares at once so the fee is shown
 * before **Send**. While the one-time wallet setup is still due the
 * slot shows `preparing`, and prepares once the setup is done; a setup that
 * gave up shows `setupFailed`. While a connected wallet's first sync takes
 * long, either wait shows `syncing`. A prepared amount that differs from
 * `amountSats`, a failed prepare, and a wallet in `error` show `failed`. A
 * wallet that leaves
 * `ready` before the send or while `insufficient` shows, or an account that
 * stops being able to pay from it then, starts over. After
 * `insufficient`, a balance that covers amount and the known fee and is above
 * the one held when that prepare or send started, or the lowest one seen since
 * (or a first known balance that covers them), prepares again and ends at
 * `confirm`; a send is never retried on its own. While `insufficient` shows,
 * the slot reads the synced balance every {@link WALLET_PAY_BALANCE_POLL_MS},
 * one read at a time; a failed read leaves the wallet and the view as they
 * are, and the next one tries again. `missingSats` is amount plus the known fee minus the
 * balance. A new request or a new
 * `amountSats` starts over, and a send prepared for an earlier one is never
 * shown or paid. Visual pins (`?visual=wallet-pay-…`) apply only in a
 * Playwright build and leave the actions inert; a pinned `paying` or `unconfirmed` view reports
 * `sent` `paid`. `sent` is `pending` from **Send** until the wallet answers, `paid` only once the
 * payment went out (a send the app stopped waiting for stays `pending` until the SDK says whether
 * it still went out), and `null` again after a send that did not. Every prepare or send that
 * did not pay (also `insufficient`, and a prepared amount that differs, as
 * `amount_mismatch`) is reported with {@link reportPaymentFailure} under
 * `flow` and the sheet amount; a prepare whose sheet moved on meanwhile is not.
 *
 * @param sparkInvoice - Request the api issued for the in-app wallet, or `null`/`undefined`.
 * @param pr - Payment request of the same invoice, paid when there is no `sparkInvoice`
 *   or the wallet refuses it at prepare.
 * @param amountSats - Amount the sheet shows; a prepared payment of another amount is not offered.
 * @param flow - Feature whose sheet this is, for the failure report.
 * @returns View, send state, fee, missing amount, and the pay and retry actions.
 */
export function useWalletPay(
  sparkInvoice: string | null | undefined,
  pr: string,
  amountSats: number,
  flow: PayFlow,
): UseWalletPayResult {
  const status = useWalletStore((state) => state.status);
  const syncing = useWalletStore((state) => state.syncing);
  const balanceSats = useWalletStore((state) => state.balanceSats);
  const account = useAuthStore((state) => state.account);
  const [phase, setPhase] = useState<Phase>('idle');
  const [feeSats, setFeeSats] = useState<number | null>(null);
  const [sent, setSent] = useState<WalletPaySent>(null);
  const sendRef = useRef<PreparedSend | null>(null);
  const [preparedFor, setPreparedFor] = useState<PreparedKey | null>(null);
  const generation = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insufficientBalance = useRef<number | null>(null);
  const input = typeof sparkInvoice === 'string' && sparkInvoice !== '' ? sparkInvoice : pr;
  const pinned = visualView();
  const usable = pinned === null && status !== 'disabled' && canUnlockWallet(account);
  const setupDue = needsWalletSetup(account);
  const setupFailed = useWalletSetup().failed;
  const canPay = usable && !setupDue;

  useEffect(() => {
    generation.current += 1;
    sendRef.current = null;
    setPhase('idle');
    setFeeSats(null);
    setSent(null);
    return () => {
      generation.current += 1;
      if (timer.current !== null) {
        clearTimeout(timer.current);
        timer.current = null;
      }
    };
  }, [input, pr, amountSats]);

  const sendPrepared = useCallback(
    (send: () => Promise<WalletSendResult>, run: number, sats: number, payFlow: PayFlow): void => {
      const balanceBefore = useWalletStore.getState().balanceSats;
      const session = useAuthStore.getState().session;
      setPhase('paying');
      setSent('pending');
      void send().then((result) => {
        let sentLate: Promise<boolean> | undefined;
        if (result.kind === 'paid') {
          // Recorded even when the sheet closed meanwhile: the gift went out.
          logInteraction('gift_sent', { amountSats: sats }, session);
        } else {
          // Reported even when the sheet closed meanwhile: the send did not go out.
          sentLate = result.kind === 'failed' ? result.sentLate : undefined;
          reportPaymentFailure({ ...result.failure, amountSats: sats }, payFlow, {
            session,
            sentLate,
          });
          if (sentLate !== undefined) {
            // A send the app stopped waiting for that the SDK still sent.
            void sentLate.then((wentOut) => {
              if (wentOut) {
                logInteraction('gift_sent', { amountSats: sats }, session);
              }
              if (run === generation.current) {
                setSent(wentOut ? 'paid' : null);
              }
            });
          }
        }
        if (run !== generation.current) {
          return;
        }
        if (result.kind === 'paid') {
          setSent('paid');
        } else if (sentLate === undefined) {
          setSent(null);
        }
        if (result.kind === 'insufficient') {
          insufficientBalance.current = balanceBefore;
          setPhase('insufficient');
          return;
        }
        timer.current = setTimeout(() => {
          timer.current = null;
          if (run === generation.current) {
            setPhase('unconfirmed');
          }
        }, WALLET_PAY_CONFIRM_WAIT_MS);
      });
    },
    [],
  );

  useEffect(() => {
    if (!canPay || status !== 'ready' || phase !== 'idle') {
      return;
    }
    const run = generation.current;
    const balanceBefore = useWalletStore.getState().balanceSats;
    const session = useAuthStore.getState().session;
    setPhase('preparing');
    const reportSparkFailure = (failure: PaymentFailure): void => {
      if (run === generation.current) {
        reportPaymentFailure({ ...failure, amountSats }, flow, { session });
      }
    };
    const preparing = payInvoiceSparkFirst(payFromWallet, { sparkInvoice, pr }, reportSparkFailure);
    void preparing.then((result) => {
      if (run !== generation.current) {
        return;
      }
      if (result.kind === 'confirm' && result.amountSats !== amountSats) {
        reportPaymentFailure(
          {
            stage: 'prepare',
            reason: 'amount_mismatch',
            method: result.method,
            amountSats,
            feeSats: result.feeSats,
          },
          flow,
          { session },
        );
        setPhase('failed');
      } else if (result.kind === 'confirm') {
        sendRef.current = { send: result.send, input, pr, amountSats };
        setPreparedFor({ input, pr, amountSats });
        setFeeSats(result.feeSats);
        setPhase('confirm');
      } else {
        reportPaymentFailure({ ...result.failure, amountSats }, flow, { session });
        if (result.kind === 'insufficient') {
          insufficientBalance.current = balanceBefore;
          setFeeSats(result.feeSats ?? null);
          setPhase('insufficient');
        } else {
          setPhase('failed');
        }
      }
    });
  }, [canPay, status, phase, input, sparkInvoice, pr, amountSats, flow]);

  useEffect(() => {
    if (phase !== 'insufficient' || balanceSats === null) {
      return;
    }
    const seen = insufficientBalance.current;
    const covers = balanceSats >= amountSats + (feeSats ?? 0);
    if (!covers || (seen !== null && balanceSats <= seen)) {
      if (seen === null || balanceSats < seen) {
        insufficientBalance.current = balanceSats;
      }
      return;
    }
    generation.current += 1;
    insufficientBalance.current = null;
    setPhase('idle');
  }, [phase, balanceSats, amountSats, feeSats]);

  useEffect(() => {
    if (phase !== 'insufficient' || status !== 'ready' || !canPay) {
      return;
    }
    let reading = false;
    const poll = setInterval(() => {
      if (reading) {
        return;
      }
      reading = true;
      void refreshWallet({ ensureSynced: true, ignoreFailure: true }).finally(() => {
        reading = false;
      });
    }, WALLET_PAY_BALANCE_POLL_MS);
    return () => {
      clearInterval(poll);
    };
  }, [phase, status, canPay]);

  useEffect(() => {
    if (
      (status === 'ready' && canPay) ||
      (phase !== 'preparing' && phase !== 'confirm' && phase !== 'insufficient')
    ) {
      return;
    }
    generation.current += 1;
    insufficientBalance.current = null;
    sendRef.current = null;
    setFeeSats(null);
    setPhase('idle');
  }, [status, canPay, phase]);

  const pay = useCallback((): void => {
    const prepared = sendRef.current;
    if (
      pinned !== null ||
      !canPay ||
      phase !== 'confirm' ||
      !preparedMatches(prepared, input, pr, amountSats)
    ) {
      return;
    }
    sendRef.current = null;
    sendPrepared(prepared.send, generation.current, prepared.amountSats, flow);
  }, [pinned, canPay, phase, input, pr, amountSats, flow, sendPrepared]);

  const retry = useCallback((): void => {
    if (pinned !== null) {
      return;
    }
    generation.current += 1;
    insufficientBalance.current = null;
    sendRef.current = null;
    setFeeSats(null);
    setPhase('idle');
    if (useWalletStore.getState().status !== 'error') {
      return;
    }
    void connectWallet();
  }, [pinned]);

  if (pinned !== null) {
    // A pinned paying or unconfirmed view stands for a payment that went out.
    const pinnedSent = pinned === 'paying' || pinned === 'unconfirmed' ? 'paid' : null;
    return { view: pinned, sent: pinnedSent, feeSats: 0, missingSats: amountSats, pay, retry };
  }
  let view: WalletPayView;
  if (!usable) {
    view = 'unavailable';
  } else if (setupDue && setupFailed) {
    view = 'setupFailed';
  } else if (syncing && phase === 'idle') {
    view = 'syncing';
  } else if (setupDue && phase === 'idle') {
    view = 'preparing';
  } else if (phase === 'idle' && status === 'error') {
    view = 'failed';
  } else if (phase === 'idle') {
    view = 'preparing';
  } else if (phase === 'confirm') {
    view = preparedMatches(preparedFor, input, pr, amountSats) ? 'confirm' : 'preparing';
  } else {
    view = phase;
  }
  const missing = amountSats + (feeSats ?? 0) - (balanceSats ?? 0);
  const missingSats =
    phase === 'insufficient' && balanceSats !== null && missing > 0 ? missing : null;
  return { view, sent, feeSats, missingSats, pay, retry };
}

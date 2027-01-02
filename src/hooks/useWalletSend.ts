'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useFiatPreference } from '@/components/FiatPreferenceProvider';
import { useWallet, type WalletViewStatus } from '@/hooks/useWallet';
import { useWalletSetup } from '@/hooks/useWalletSetup';
import { LnurlRelayError, postLnurlInvoice, postLnurlPayRequest } from '@/lib/api';
import { encodeLnurl } from '@/lib/lnurl';
import { lnurlPayAddress } from '@/lib/pay-link';
import { committedFiatFigure, type FiatCode } from '@/lib/committed-fiat';
import {
  ocpPriceSats,
  waitOcpStatus,
  type OcpDetails,
  type OcpPayRequest,
  type OcpWalletMethod,
} from '@/lib/open-crypto-pay';
import { fetchMemberSparkInvoice, fetchShopChargeFiat, fetchShopChargeInvoice } from '@/lib/pos';
import { OCP_E2E_PIN, visualPin } from '@/lib/visual-pin';
import {
  lnurlRelayTarget,
  ownShop,
  shopPayLink,
  type OwnShop,
  type ShopPayLink,
} from '@/lib/wallet/lnurl-relay';
import {
  getOcpDetails,
  readOcpOffer,
  sendOcpPayment,
  startedOcpPayment,
  type OcpAlert,
} from '@/lib/wallet/ocp-payment';
import { reportPaymentFailure, type PayFlow, type PayReason } from '@/lib/wallet/payment-failure';
import { canUnlockWallet } from '@/lib/wallet/wallet-phrase';
import { needsWalletSetup } from '@/lib/wallet/wallet-setup';
import { useAuthStore } from '@/stores/auth-store';
import { updateOcpPayment, useOcpPaymentStore, type OcpPayment } from '@/stores/ocp-payment-store';
import { useWalletStore } from '@/stores/wallet-store';
import type { OnchainSpeed, WalletPayRequest, WalletTarget } from '@/lib/wallet/wallet-sdk';
import {
  parseWalletInput,
  payFromWallet,
  type WalletOnchainFees,
  type WalletSendResult,
} from '@/lib/wallet/wallet-service';

/**
 * Whether the wallet can send right now: connected and ready, for an account
 * that is in wallet mode and not in the one-time wallet setup.
 *
 * @returns `true` while the store is `ready` and the account can use the wallet,
 *   and under {@link OCP_E2E_PIN}, whose wallet is a stand-in.
 */
function walletCanSend(): boolean {
  if (visualPin() === OCP_E2E_PIN) {
    return true;
  }
  return (
    useWalletStore.getState().status === 'ready' &&
    canUnlockWallet(useAuthStore.getState().account) &&
    !needsWalletSetup(useAuthStore.getState().account)
  );
}

/**
 * Why the input step shows an alert.
 *
 * - `invalid`: not a payment request or address.
 * - `unreachable`: the receiver's server did not answer this browser.
 * - `notPayable`: the api does not read this address as one it can pay.
 * - `notFound`: the receiver's server does not know this address.
 * - `relayUnreachable`: the receiver's server did not answer the api.
 * - `unsupported`: recognised but not payable from this wallet.
 * - `insufficient`: the balance does not cover amount and fee.
 * - `failed`: prepare or send failed, or the wallet had no connection when the
 *   text was read.
 * - `unavailable`: a step needs the wallet, and this account has no wallet it
 *   can use here (the wallet is not configured, or the account cannot hold one).
 * - `unreadable`: reading the text ended in an unexpected error.
 * - {@link OcpAlert}: why a shop's OpenCryptoPay payment cannot be paid now.
 */
export type WalletSendError =
  | 'invalid'
  | 'unreachable'
  | 'notPayable'
  | 'notFound'
  | 'relayUnreachable'
  | 'unsupported'
  | 'insufficient'
  | 'failed'
  | 'unavailable'
  | 'unreadable'
  | OcpAlert;

/**
 * What a step that needs the open wallet waits for: `opening` while the
 * wallet opens, `error` when it could not be opened (or its one-time setup
 * gave up), so **Try again** shows.
 */
export type WalletSendWait = 'opening' | 'error';

/**
 * How long a Playwright-only pin that opens the wallet waits before it shows
 * the quote (`?visual=send-confirm-opens`, or **Try again** under
 * `?visual=send-confirm-wallet-error`).
 */
export const WALLET_SEND_PIN_OPEN_MS = 1_500;

/**
 * Lightning address or LNURL on another host, read through the api. `target`
 * is the api's normalised target for `POST /lnurl/invoice`.
 */
export interface WalletSendRelayTarget {
  type: 'relay';
  target: string;
  minSats: number;
  maxSats: number;
  commentMaxLength: number;
  recipient: string;
}

/**
 * LNURL receiver read by the wallet. `member` is the lower-case username when
 * it is a 21.gifts member on this app's own host (see `ownShop`) without an
 * open charge, so the amount is first asked as a Spark invoice.
 */
export type WalletSendLnurlTarget = Extract<WalletTarget, { type: 'lnurl' }> & {
  member?: string;
};

/**
 * Base-chain address that still needs an amount. `minSats` is the smallest
 * amount the SDK sends to it, once a prepare refused a smaller one.
 */
export type WalletSendOnchainTarget = Extract<WalletTarget, { type: 'onchain' }> & {
  minSats?: number;
};

/** Receiver that still needs an amount. */
export type WalletSendAmountTarget =
  | Extract<WalletTarget, { type: 'request' }>
  | WalletSendLnurlTarget
  | WalletSendRelayTarget
  | WalletSendOnchainTarget;

/**
 * Speed choice on the confirm step of a payment to a base-chain address:
 * the fee of each speed, the largest fee the balance covers, the chosen
 * speed, and `renewed` when the quote expired and this is the new one.
 */
export interface WalletSendOnchain extends WalletOnchainFees {
  /** Chosen speed; `feeSats` of the confirm step is its fee. */
  speed: OnchainSpeed;
  /** Set when an expired quote was replaced by this one; nothing was sent. */
  renewed?: true;
}

/** Stored fiat of a till charge on the quote, confirm, or sent step. `null` means the charge stored no fiat figure. */
type ChargeFigure = { code: FiatCode; amount: string } | null;

/** An open payment of a shop that speaks OpenCryptoPay version 2. */
export interface WalletSendOffer {
  /** The pay link of the code. */
  link: ShopPayLink;
  /** What the shop answered. */
  request: OcpPayRequest;
  /** Fiat the till stored with this payment, or the shop's own fiat price. Absent without one. */
  chargeFigure?: ChargeFigure;
}

/** What the confirm step of a shop payment shows and watches besides the amount. */
export interface WalletSendOcp {
  /** `displayName` of the shop. */
  merchant: string;
  /** The method the payer chose. */
  method: OcpWalletMethod;
  /** When the payment data ends (epoch ms); nothing is sent after it. */
  expiresAtMs: number;
  /** Where the status of the payment is read, or `null`. */
  statusUrl: string | null;
}

/** Step of the `/wallet` send flow. */
export type WalletSendState =
  | { step: 'input'; error: WalletSendError | null }
  | {
      step: 'amount';
      target: WalletSendAmountTarget;
      amountError: boolean;
      /** Set when the receiver refused the comment as too long. */
      commentError?: true;
    }
  | {
      /**
       * The methods a shop offers for its open payment, the preferred one
       * chosen. The shop is asked for the amount only after **Continue**.
       */
      step: 'method';
      offer: WalletSendOffer;
      methods: OcpWalletMethod[];
      method: OcpWalletMethod;
      /** Set when the method chosen before cannot pay and was taken off. */
      gone?: true;
    }
  | {
      /**
       * A shop payment the wallet was asked to send, kept up to date while it
       * is brought to an end.
       */
      step: 'ocp';
      payment: OcpPayment;
    }
  | {
      /**
       * The confirm step before its fee is known: the payment waits for the
       * wallet to open, then is prepared and becomes `confirm` on its own.
       */
      step: 'quote';
      recipient: string;
      amountSats: number;
      /** Typed fiat, or a till figure. Absent for a bitcoin amount. */
      chargeFigure?: ChargeFigure;
    }
  | {
      step: 'confirm';
      recipient: string;
      amountSats: number;
      feeSats: number;
      /** Speed choice when the payment goes to a base-chain address. */
      onchain?: WalletSendOnchain;
      /** Set when a shop is paid with OpenCryptoPay version 2. */
      ocp?: WalletSendOcp;
      /** Typed fiat, or a till figure. Absent for a bitcoin amount. */
      chargeFigure?: ChargeFigure;
    }
  | {
      step: 'sent';
      amountSats: number;
      recipient: string;
      /** Typed fiat, or a till figure. Absent for a bitcoin amount. */
      chargeFigure?: ChargeFigure;
    };

/** State and actions of the `/wallet` send flow. */
export interface UseWalletSendResult {
  /** Current step. */
  state: WalletSendState;
  /** True while parse, prepare, or send runs, or a read or quote waits for the wallet. */
  busy: boolean;
  /**
   * What the current step waits for, or `null`: set while a read on the
   * input step, or the `quote` step, waits for the wallet to open.
   */
  walletWait: WalletSendWait | null;
  /**
   * **Try again** while `walletWait` is `error`: opens the wallet again (or
   * runs its one-time setup again). The waiting step continues on its own
   * once the wallet is ready.
   */
  retryWallet: () => void;
  /**
   * True only while a confirmed payment is being sent; `busy` without
   * `sending` on the confirm step is the renewal of an expired quote.
   */
  sending: boolean;
  /** Pasted text. */
  text: string;
  /** Updates the pasted text and clears an input alert. */
  setText: (value: string) => void;
  /** Optional comment for a receiver that accepts one. */
  comment: string;
  /** Updates the comment. */
  setComment: (value: string) => void;
  /** Reads the pasted text and moves to amount, confirm, or an alert. */
  submitInput: () => void;
  /**
   * Puts `value` into the field and reads it at once, as if it had been
   * pasted and submitted (a send opened for a known receiver, such as the
   * Fond's address from the public Fond page). Does nothing while a step is
   * open or a read runs, or under a visual pin.
   *
   * @param value - Address or payment request to pay.
   */
  sendTo: (value: string) => void;
  /**
   * Prepares the payment for the entered amount.
   *
   * @param sats - Whole sats from the amount field, or `null` when it cannot be read.
   * @param figure - Fiat the member typed. A bitcoin field omits it, and the
   *   confirm step then shows the spot.
   */
  submitAmount: (sats: number | null, figure?: ChargeFigure) => void;
  /**
   * Chooses the speed of a payment to a base-chain address on the confirm
   * step. A speed whose fee the balance does not cover is ignored.
   *
   * @param speed - The speed to send with.
   */
  setSpeed: (speed: OnchainSpeed) => void;
  /**
   * Chooses how a shop is paid on the method step. Ignored while the amount is
   * being fetched.
   *
   * @param method - One of the step's methods.
   */
  setMethod: (method: OcpWalletMethod) => void;
  /** **Continue** on the method step: asks the shop for the amount and opens the confirm step. */
  submitMethod: () => void;
  /** Sends the confirmed payment once. */
  confirm: () => void;
  /**
   * Closes the amount, method, quote, or confirm step (back to input), the sent
   * step, or the state of a shop payment, which goes on in the background. While
   * a confirm send is in flight it closes nothing and still consumes Back;
   * while an expired quote is being renewed it closes the step and drops the
   * renewal.
   *
   * @returns `true` when Back is consumed (a step was closed or a send is in
   *   flight), `false` when no step is open or the flow is pinned.
   */
  cancel: () => boolean;
  /**
   * Leaves the flow on an empty input step without an alert, dropping a read,
   * prepare, or quote renewal in flight. Does nothing while a confirm send is
   * in flight or the flow is pinned.
   */
  abandon: () => void;
}

/**
 * Recipient, amount, and fee shown by the visual fixtures. `fixedLink` is the
 * point-of-sale QR of `shop@21.gifts`, `fixedAmountSats` its open charge, and
 * `fixedFeeSats` the Lightning fee when that charge is paid over Lightning
 * (paid with the shop's Spark invoice, the fee is `feeSats`).
 * `memberRecipient` is a 21.gifts member on this host, paid `amountSats`
 * with that member's Spark invoice (fee `feeSats`).
 */
export const WALLET_SEND_VISUAL_FIXTURE = {
  recipient: 'bob@example.com',
  amountSats: 2_100,
  feeSats: 0,
  minSats: 1,
  maxSats: 1_000_000,
  commentMaxLength: 140,
  requestRecipient: 'sp1qexample…a9f2',
  fixedLink: `https://21.gifts/pl/?lightning=${encodeLnurl('https://21.gifts/.well-known/lnurlp/shop')}`,
  fixedAmountSats: 7_000,
  fixedFeeSats: 3,
  memberRecipient: 'alice@21.gifts',
  onchainAddress: 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq',
  onchainRecipient: 'bc1qar0srr…wf5mdq',
  onchainAmountSats: 50_000,
  onchainMinSats: 294,
  onchainFees: { fast: 2_840, medium: 1_420, slow: 710 },
  onchainSpendableFeeSats: 950_000,
  onchainLowSpendableFeeSats: 2_000,
} as const;

/** Options of one prepare in {@link useWalletSend}. */
interface PrepareOptions {
  /** Amount the prepared payment must have, or the result counts as failed. */
  expectedSats?: number;
  /** Runs instead of the input alert when the result fails (but not when the balance is too low). */
  fallback?: () => void;
  /** Base-chain address whose amount step reopens when the SDK refuses the amount as too small. */
  onchainTarget?: WalletSendOnchainTarget;
  /** Speed chosen before the quote expired; set only when renewing a quote. */
  renewSpeed?: OnchainSpeed;
  /** Feature that started the payment, for the failure report; absent means `send`. */
  flow?: PayFlow;
  /**
   * Stored figure of a till charge. Omit it for a payment that is still being
   * typed. `null` means the charge stored no fiat.
   */
  chargeFigure?: ChargeFigure;
  /** Set for a shop paid with OpenCryptoPay version 2. */
  ocp?: PreparedOcp;
}

/** A shop payment from the checked details to the send. */
interface PreparedOcp {
  offer: WalletSendOffer;
  details: OcpDetails;
  /** Chosen before the send; the same for every prepare of these details. */
  transferId: string;
}

/** The last prepare that opened the confirm step, kept to renew an expired quote. */
interface PreparedSend {
  request: WalletPayRequest;
  recipient: string;
  options: PrepareOptions;
  /** The wallet opening it was prepared in (see `walletEpoch` in {@link useWalletSend}). */
  epoch: number;
}

/** The shop's name as the payer sees it: `displayName`, or the receiver without one. */
function merchantOf(offer: WalletSendOffer): string {
  return offer.request.displayName ?? offer.link.recipient;
}

/** The stored payment as it stands now, or as it was when the step opened. */
function latestPayment(payment: OcpPayment, payments: readonly OcpPayment[]): OcpPayment {
  return payments.find((entry) => entry.transferId === payment.transferId) ?? payment;
}

/** The shop's price when it is in a fiat the app shows. */
function fiatPrice(request: OcpPayRequest): { chargeFigure: ChargeFigure } | null {
  const { priceAsset, priceAmount } = request;
  return (priceAsset === 'USD' ||
    priceAsset === 'CHF' ||
    priceAsset === 'EUR' ||
    priceAsset === 'PHP') &&
    typeof priceAmount === 'string'
    ? { chargeFigure: { code: priceAsset, amount: priceAmount } }
    : null;
}

/**
 * Speed shown first on the confirm step of a payment to a base-chain
 * address: medium when the balance covers its fee, otherwise slow.
 *
 * @param fees - Fees per speed and the largest fee the balance covers.
 * @returns The default speed.
 */
function defaultSpeed(fees: WalletOnchainFees): OnchainSpeed {
  return fees.fees.medium <= fees.spendableFeeSats ? 'medium' : 'slow';
}

/**
 * Recipient shown for a receiver read from `text`: the Lightning address
 * behind an LNURL for `/.well-known/lnurlp/<name>` (see `lnurlPayAddress`),
 * otherwise `fallback`.
 *
 * @param text - Text as pasted or scanned.
 * @param fallback - Recipient of the receiver (an address or a domain).
 * @returns The recipient to show.
 */
function recipientOf(text: string, fallback: string): string {
  return lnurlPayAddress(text) ?? fallback;
}

/**
 * Pinned step from `?visual=send-…`, honoured only in a Playwright build.
 *
 * @param name - Pin name from {@link visualPin}.
 * @returns The pinned step, or `null`.
 */
function visualState(name: string | null): WalletSendState | null {
  const fixture = WALLET_SEND_VISUAL_FIXTURE;
  const lnurl: WalletSendAmountTarget = {
    type: 'lnurl',
    request: { details: null },
    minSats: fixture.minSats,
    maxSats: fixture.maxSats,
    commentMaxLength: fixture.commentMaxLength,
    recipient: fixture.recipient,
  };
  const request: WalletSendAmountTarget = {
    type: 'request',
    input: fixture.requestRecipient,
    amountSats: null,
    recipient: fixture.requestRecipient,
  };
  const onchainTarget: WalletSendOnchainTarget = {
    type: 'onchain',
    address: fixture.onchainAddress,
    amountSats: null,
    recipient: fixture.onchainRecipient,
  };
  const onchainConfirm = (
    speed: OnchainSpeed,
    spendableFeeSats: number,
    renewed: boolean,
  ): WalletSendState => ({
    step: 'confirm',
    recipient: fixture.onchainRecipient,
    amountSats: fixture.onchainAmountSats,
    feeSats: fixture.onchainFees[speed],
    onchain: {
      fees: { ...fixture.onchainFees },
      spendableFeeSats,
      speed,
      ...(renewed ? { renewed: true as const } : {}),
    },
  });
  const ocpMerchant = 'Example Store';
  const ocpMethods = (
    methods: [OcpWalletMethod, ...OcpWalletMethod[]],
    gone: boolean,
  ): WalletSendState => ({
    step: 'method',
    offer: {
      link: {
        payUrl: 'https://21.gifts/.well-known/lnurlp/shop',
        recipient: 'shop@21.gifts',
        ownShop: 'shop',
      },
      request: {
        id: 'shop',
        callback: 'https://21.gifts/lnurlp/cb/shop',
        quoteId: 'quote',
        quoteExpiresAt: '2999-01-01T00:00:00.000Z',
        payment: 'payment',
        priceAsset: 'BTC',
        priceAmount: '0.00007',
        methods: [],
        displayName: ocpMerchant,
        metadata: '[]',
      },
      chargeFigure: { code: 'USD', amount: '7.00' },
    },
    methods,
    method: methods[0],
    ...(gone ? { gone: true as const } : {}),
  });
  const ocpPayment = (paymentState: OcpPayment['state']): WalletSendState => ({
    step: 'ocp',
    payment: {
      transferId: '0190a8c2-3f4b-7d1e-8a6c-5b2f9e0d4c71',
      wallet: '',
      method: 'Spark',
      payUrl: 'https://21.gifts/.well-known/lnurlp/shop',
      payment: 'payment',
      quoteId: 'quote',
      proofUrl: 'https://21.gifts/lnurlp/tx/shop',
      statusUrl: null,
      amountSats: fixture.fixedAmountSats,
      recipient: ocpMerchant,
      figure: { code: 'USD', amount: '7.00' },
      startedAt: 0,
      state: paymentState,
      reportedAgain: false,
      dismissed: false,
    },
  });
  switch (name) {
    case 'send-ocp-method':
    case 'send-ocp-method-busy':
      return ocpMethods(['Spark', 'Lightning'], false);
    case 'send-ocp-method-gone':
      return ocpMethods(['Lightning'], true);
    case 'send-ocp-confirm':
      return {
        step: 'confirm',
        recipient: 'shop@21.gifts',
        amountSats: fixture.fixedAmountSats,
        feeSats: fixture.feeSats,
        chargeFigure: { code: 'USD', amount: '7.00' },
        ocp: {
          merchant: ocpMerchant,
          method: 'Spark',
          expiresAtMs: Number.MAX_SAFE_INTEGER,
          statusUrl: null,
        },
      };
    case 'send-ocp-sending':
      return ocpPayment('sending');
    case 'send-ocp-reporting':
      return ocpPayment('sent');
    case 'send-ocp-accepted':
      return ocpPayment('accepted');
    case 'send-ocp-refused':
      return ocpPayment('refused');
    case 'send-ocp-unconfirmed':
      return ocpPayment('unconfirmed');
    case 'send-ocp-unsent':
      return ocpPayment('unsent');
    case 'send-ocp-no-payment':
      return { step: 'input', error: 'ocpNoPayment' };
    case 'send-ocp-expired':
      return { step: 'input', error: 'ocpExpired' };
    case 'send-ocp-ended':
      return { step: 'input', error: 'ocpEnded' };
    case 'send-ocp-busy':
      return { step: 'input', error: 'ocpBusy' };
    case 'send-ocp-no-method':
      return { step: 'input', error: 'ocpNoMethod' };
    case 'send-ocp-invalid':
      return { step: 'input', error: 'ocpInvalid' };
    case 'send-input':
    case 'send-input-busy':
      return { step: 'input', error: null };
    case 'send-amount':
    case 'send-amount-busy':
      return { step: 'amount', target: lnurl, amountError: false };
    case 'send-amount-error':
      return { step: 'amount', target: lnurl, amountError: true };
    case 'send-amount-no-comment':
      return { step: 'amount', target: { ...lnurl, commentMaxLength: 0 }, amountError: false };
    case 'send-amount-request':
      return { step: 'amount', target: request, amountError: false };
    case 'send-amount-min':
      return { step: 'amount', target: request, amountError: true };
    case 'send-comment-long':
      return {
        step: 'amount',
        target: {
          type: 'relay',
          target: fixture.recipient,
          minSats: fixture.minSats,
          maxSats: fixture.maxSats,
          commentMaxLength: fixture.commentMaxLength,
          recipient: fixture.recipient,
        },
        amountError: false,
        commentError: true,
      };
    case 'send-confirm':
    case 'send-confirm-sending':
      return {
        step: 'confirm',
        recipient: fixture.recipient,
        amountSats: fixture.amountSats,
        feeSats: fixture.feeSats,
      };
    case 'send-confirm-fixed':
    case 'send-confirm-shop':
      return {
        step: 'confirm',
        recipient: recipientOf(fixture.fixedLink, fixture.recipient),
        amountSats: fixture.fixedAmountSats,
        feeSats: name === 'send-confirm-shop' ? fixture.feeSats : fixture.fixedFeeSats,
        chargeFigure: { code: 'USD', amount: '7.00' },
      };
    case 'send-confirm-member':
      return {
        step: 'confirm',
        recipient: fixture.memberRecipient,
        amountSats: fixture.amountSats,
        feeSats: fixture.feeSats,
      };
    case 'send-amount-onchain':
      return { step: 'amount', target: onchainTarget, amountError: false };
    case 'send-amount-onchain-min':
      return {
        step: 'amount',
        target: { ...onchainTarget, minSats: fixture.onchainMinSats },
        amountError: true,
      };
    case 'send-confirm-onchain':
    case 'send-confirm-onchain-sending':
    case 'send-confirm-onchain-renewing':
      return onchainConfirm('medium', fixture.onchainSpendableFeeSats, false);
    case 'send-confirm-onchain-fast':
      return onchainConfirm('fast', fixture.onchainSpendableFeeSats, false);
    case 'send-confirm-onchain-slow':
      return onchainConfirm('slow', fixture.onchainSpendableFeeSats, false);
    case 'send-confirm-onchain-low':
      return onchainConfirm('medium', fixture.onchainLowSpendableFeeSats, false);
    case 'send-confirm-onchain-renewed':
      return onchainConfirm('medium', fixture.onchainSpendableFeeSats, true);
    case 'send-input-opening':
    case 'send-input-wallet-error':
      return { step: 'input', error: null };
    case 'send-confirm-opening':
    case 'send-confirm-opens':
    case 'send-confirm-wallet-error':
      return { step: 'quote', recipient: fixture.recipient, amountSats: fixture.amountSats };
    case 'send-sent':
      return { step: 'sent', amountSats: fixture.amountSats, recipient: fixture.recipient };
    case 'send-unsupported':
      return { step: 'input', error: 'unsupported' };
    case 'send-invalid':
      return { step: 'input', error: 'invalid' };
    case 'send-failed':
      return { step: 'input', error: 'failed' };
    case 'send-insufficient':
      return { step: 'input', error: 'insufficient' };
    case 'send-error':
      return { step: 'input', error: 'unreachable' };
    case 'send-not-payable':
      return { step: 'input', error: 'notPayable' };
    case 'send-not-found':
      return { step: 'input', error: 'notFound' };
    case 'send-relay-unreachable':
      return { step: 'input', error: 'relayUnreachable' };
    case 'send-unavailable':
      return { step: 'input', error: 'unavailable' };
    case 'send-unreadable':
      return { step: 'input', error: 'unreadable' };
    default:
      return null;
  }
}

/**
 * Bounds of the amount a target accepts.
 *
 * @param target - Receiver that needs an amount.
 * @returns Smallest and largest whole sats.
 */
export function walletSendBounds(target: WalletSendAmountTarget): { min: number; max: number } {
  if (target.type === 'onchain') {
    return { min: target.minSats ?? 1, max: Number.MAX_SAFE_INTEGER };
  }
  if (target.type !== 'request') {
    return { min: target.minSats, max: target.maxSats };
  }
  return { min: 1, max: Number.MAX_SAFE_INTEGER };
}

/**
 * Failure reason of an api refusal of `POST /lnurl/invoice`.
 *
 * @param error - Rejection of `postLnurlInvoice`.
 * @returns The reason code.
 */
function relayFailureReason(error: unknown): PayReason {
  switch (error instanceof LnurlRelayError ? error.reason : 'failed') {
    case 'notPayable':
      return 'relay_not_payable';
    case 'notFound':
      return 'relay_not_found';
    case 'unreachable':
      return 'relay_unreachable';
    case 'amount':
      return 'relay_amount';
    case 'comment':
      return 'relay_comment';
    default:
      return 'relay_failed';
  }
}

/**
 * Input alert for an api refusal of a `/lnurl/…` request.
 *
 * @param error - Rejection of `postLnurlPayRequest` or `postLnurlInvoice`.
 * @returns The alert for the input step.
 */
function relayInputError(error: unknown): WalletSendError {
  switch (error instanceof LnurlRelayError ? error.reason : 'failed') {
    case 'notPayable':
      return 'notPayable';
    case 'notFound':
      return 'notFound';
    case 'unreachable':
      return 'relayUnreachable';
    default:
      return 'failed';
  }
}

/**
 * What a pinned step waits for under `?visual=send-…`, honoured only in a
 * Playwright build (the pin itself comes from {@link visualPin}).
 *
 * @param name - Pin name from {@link visualPin}.
 * @param retried - Whether **Try again** was pressed under the pin.
 * @returns The pinned wait, or `null`.
 */
function visualWait(name: string | null, retried: boolean): WalletSendWait | null {
  switch (name) {
    case 'send-input-opening':
    case 'send-confirm-opening':
    case 'send-confirm-opens':
      return 'opening';
    case 'send-input-wallet-error':
    case 'send-confirm-wallet-error':
      return retried ? 'opening' : 'error';
    default:
      return null;
  }
}

/** A step held until the wallet is ready, and the run it belongs to. */
interface HeldWalletStep {
  run: number;
  go: () => void;
}

/**
 * Drives the `/wallet` send flow: paste, read with the SDK's `parse`, an
 * amount (and optional comment) when the receiver asks for one, a confirm
 * step with amount, fee, and recipient, then one send. Only the steps that
 * need the open wallet wait for it: the SDK read of the text and the
 * prepare that gives the fee. A text the SDK reads waits on the input step
 * (`walletWait`) and is read once the wallet is ready; a payment whose fee
 * is not known yet shows the `quote` step (amount and recipient) and is
 * prepared once the wallet is ready, then shows `confirm`. While the wallet
 * cannot be opened, `walletWait` is `error` and `retryWallet` tries again
 * (or runs the one-time setup again); the text and the step are kept. A
 * step that needs the wallet when this account has no wallet it can use
 * here ends on the input step with `unavailable`. A base-chain address
 * (or a `bitcoin:` URI that offers only one) asks for an amount, or uses the
 * URI amount; an amount below the SDK minimum reopens the amount step with
 * that minimum. Its confirm step offers the speeds the balance covers
 * (`setSpeed`, medium first), and an expired fee quote is prepared again
 * instead of sent, returning to the confirm step marked `renewed`. A
 * receiver whose server this browser
 * cannot reach shows a plain error. A Lightning address or LNURL on another
 * host (see `lnurlRelayTarget`) is read through the api instead, without the
 * wallet: its pay request gives the bounds and comment length, the api
 * returns the invoice for the chosen amount, and the wallet pays that
 * invoice. A shop's pay link (`shopPayLink`) is first asked as OpenCryptoPay
 * version 2 (`readOcpOffer`): with an open payment the `method` step shows the
 * shop, the price, and the methods this wallet pays (Spark first);
 * `submitMethod` gets the checked details (`getOcpDetails`), and the confirm
 * step shows shop, method, amount, and fee. That step closes by itself when the
 * details run out or the shop's status says that the payment has ended.
 * `confirm` then sends once through `sendOcpPayment`, and the `ocp` step
 * follows that payment until the shop has decided. A payment this browser
 * already sent shows that step instead of a second payment. A Spark prepare
 * that fails before anything is sent takes Spark off the method step. A pay
 * link that gives no version 2 answer, and one on this host without an open
 * payment, is read as the following describes.
 * A 21.gifts shop on this host (`ownShop`) is asked for an open
 * charge first (`fetchShopChargeInvoice`, also without the wallet): with
 * one, the wallet pays its Spark invoice for
 * exactly that amount, without a fee; with none, no Spark invoice, or a
 * prepare that fails or gives another amount, the text is read as below.
 * When the shop has no open charge (`none`), the amount entered for that
 * own-host member (shown as `<name>@<host>`) is first asked as a Spark
 * invoice (`fetchMemberSparkInvoice`) and paid without a fee; no Spark
 * invoice, or a prepare that fails or gives another amount, pays the member
 * over Lightning as before. An open charge that cannot be paid with a Spark
 * invoice is read as before, without that member step. Other own-host addresses and Spark targets are read by the
 * wallet. No send is retried on its own; only an expired fee quote is
 * prepared again once, before anything is sent. When the wallet stops being
 * ready, an open confirm step becomes the `quote` step again (its prepared
 * payment belonged to the closed connection) and a read or prepare whose
 * answer arrives meanwhile waits again (one that rejects still ends with its
 * alert); a send in flight is kept, and the amount step stays. A wallet that
 * closes and opens again before a render does the same, through a counter
 * of wallet openings. Visual pins (`?visual=send-…`) apply only in a Playwright
 * build and leave the actions inert (so does any `?visual=balance-…`,
 * `?visual=history-…`, or other `?visual=send-…` value there); under
 * `send-input-busy` and `send-amount-busy`, **Continue** only marks that
 * step busy, and under an idle base-chain confirm pin `setSpeed` chooses a
 * covered speed. `send-input-opening` and `send-input-wallet-error` pin a
 * read that waits for the wallet, `send-confirm-opening` and
 * `send-confirm-wallet-error` the `quote` step; `send-confirm-opens` shows
 * the confirm fixture {@link WALLET_SEND_PIN_OPEN_MS} after it opened, and so
 * does **Try again** under `send-confirm-wallet-error`. `sendTo` puts a
 * known receiver into the field and reads it at once, exactly like
 * **Continue** on the input step (`/wallet?send=<username>`, opened by
 * **Send from your wallet** on the public Fond page or a member profile, see
 * `useSendLink`).
 *
 * @returns The current step, drafts, and actions.
 */
export function useWalletSend(): UseWalletSendResult {
  const [state, setState] = useState<WalletSendState>({ step: 'input', error: null });
  const [busy, setBusy] = useState(false);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinRetried, setPinRetried] = useState(false);
  const [pinOpened, setPinOpened] = useState(false);
  const [text, setTextState] = useState('');
  const [comment, setComment] = useState('');
  const [pinSpeed, setPinSpeed] = useState<OnchainSpeed | null>(null);
  /** Ends the wait for a shop's answer when the flow leaves the method step. */
  const ocpRequest = useRef<AbortController | null>(null);
  const ocpPayments = useOcpPaymentStore((store) => store.payments);
  const sendRef = useRef<((speed?: OnchainSpeed) => Promise<WalletSendResult>) | null>(null);
  /** Feature that started the payment `sendRef` sends. */
  const sendFlowRef = useRef<PayFlow>('send');
  const preparedRef = useRef<PreparedSend | null>(null);
  const sendingRef = useRef(false);
  const [sending, setSending] = useState(false);
  const generation = useRef(0);
  const heldRef = useRef<HeldWalletStep | null>(null);
  /** Whether a step is held for the wallet now. */
  const [holding, setHolding] = useState(false);
  /** Bumped on every hold, so the runner looks again even when `ready` did not change. */
  const [holds, setHolds] = useState(0);
  const pin = visualPin();
  const pinned = visualState(pin);
  const inert = pinned !== null || (pin !== null && /^(balance|history|send)-/.test(pin));
  const status = useWalletStore((store) => store.status);
  const account = useAuthStore((store) => store.account);
  const session = useAuthStore((store) => store.session);
  const ready =
    pin === OCP_E2E_PIN ||
    (status === 'ready' && canUnlockWallet(account) && !needsWalletSetup(account));
  const wallet = useWallet();
  const setup = useWalletSetup();
  const { fiat } = useFiatPreference();
  const walletStatus = useRef<WalletViewStatus>(wallet.status);
  /**
   * Counts every time the wallet store leaves `ready`, also between two
   * renders, so a read or prepare that ran on an earlier opening is told apart
   * from one on the current connection.
   */
  const walletEpoch = useRef(0);
  /** Mirrors `walletEpoch` for rendering, so an idle confirm step re-quotes on its own. */
  const [walletReopens, setWalletReopens] = useState(0);

  useEffect(
    () =>
      useWalletStore.subscribe((next, previous) => {
        if (previous.status === 'ready' && next.status !== 'ready') {
          walletEpoch.current += 1;
          setWalletReopens(walletEpoch.current);
        }
      }),
    [],
  );

  useEffect(() => {
    walletStatus.current = wallet.status;
  });

  useEffect(
    () => () => {
      generation.current += 1;
      ocpRequest.current?.abort();
    },
    [],
  );

  useEffect(() => {
    if (pin !== 'send-confirm-opens' && !(pin === 'send-confirm-wallet-error' && pinRetried)) {
      return;
    }
    const timer = window.setTimeout(() => {
      setPinOpened(true);
    }, WALLET_SEND_PIN_OPEN_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [pin, pinRetried]);

  /**
   * Holds `go` until the wallet is ready, for the step of `run`. Returns
   * `ready` when the wallet can be used now. When this account has no wallet
   * it can use here, the flow ends on the input step with `unavailable`.
   */
  const holdForWallet = useCallback(
    (run: number, go: () => void): 'ready' | 'held' | 'unavailable' => {
      if (walletCanSend()) {
        return 'ready';
      }
      if (walletStatus.current === 'disabled') {
        heldRef.current = null;
        setBusy(false);
        setState({ step: 'input', error: 'unavailable' });
        return 'unavailable';
      }
      heldRef.current = { run, go };
      setBusy(true);
      setHolding(true);
      setHolds((count) => count + 1);
      return 'held';
    },
    [],
  );

  useEffect(() => {
    const step = heldRef.current;
    // The store itself decides: `ready` from the last render may already be stale.
    if (step === null || !walletCanSend()) {
      return;
    }
    heldRef.current = null;
    setHolding(false);
    if (step.run === generation.current) {
      step.go();
    }
  }, [ready, holds]);

  useEffect(() => {
    if (wallet.status !== 'disabled' || heldRef.current === null) {
      return;
    }
    heldRef.current = null;
    generation.current += 1;
    setHolding(false);
    setBusy(false);
    setState({ step: 'input', error: 'unavailable' });
  }, [wallet.status, holds]);

  const setText = useCallback((value: string): void => {
    setTextState(value);
    setState((current) =>
      current.step === 'input' && current.error !== null ? { step: 'input', error: null } : current,
    );
  }, []);

  /**
   * Ends `run` with one plain alert on the input step when its read rejected
   * or its handler threw unexpectedly. A run that a Cancel or a new run
   * already ended stays ended.
   */
  const failRun = useCallback((run: number, error: WalletSendError): void => {
    if (run !== generation.current) {
      return;
    }
    heldRef.current = null;
    setHolding(false);
    setBusy(false);
    setState({ step: 'input', error });
  }, []);

  /**
   * Prepares `request` and opens the confirm step. While the wallet is not
   * ready, the `quote` step shows `amountSats` and `recipient` and the
   * prepare runs once it is; a result that settles after the wallet stopped
   * being ready waits again. A result that is not the
   * expected amount, or that fails, runs `fallback` when given (a balance
   * that is too low still shows that alert), otherwise returns to the input
   * with an alert. An amount the SDK refuses as below its minimum for a
   * base-chain address reopens the amount step with that minimum. A payment
   * to a base-chain address opens with `renewSpeed` when the balance covers
   * it (marked `renewed`), otherwise with {@link defaultSpeed}. Every result
   * that ends the payment (not one that runs `fallback`) is reported with
   * {@link reportPaymentFailure} under `flow` (default `send`) and
   * `amountSats`; a prepared amount that is not `expectedSats` as
   * `amount_mismatch`, and a handler of the current run that threw as `app_error`.
   */
  const prepare = useCallback(
    function prepareSend(
      request: WalletPayRequest,
      recipient: string,
      amountSats: number,
      options: PrepareOptions = {},
    ): void {
      const { expectedSats, fallback, onchainTarget, renewSpeed, flow = 'send' } = options;
      const figureFields =
        options.chargeFigure === undefined ? {} : { chargeFigure: options.chargeFigure };
      const ocpFields =
        options.ocp === undefined
          ? {}
          : {
              ocp: {
                merchant: merchantOf(options.ocp.offer),
                method: options.ocp.details.method,
                expiresAtMs: options.ocp.details.expiresAtMs,
                statusUrl: options.ocp.details.statusUrl,
              },
            };
      const run = generation.current;
      const again = (): void => {
        prepareSend(request, recipient, amountSats, options);
      };
      const wait = holdForWallet(run, again);
      if (wait === 'held') {
        setState({ step: 'quote', recipient, amountSats, ...figureFields });
      }
      if (wait !== 'ready') {
        return;
      }
      setBusy(true);
      const epoch = walletEpoch.current;
      const session = useAuthStore.getState().session;
      void payFromWallet(request)
        .then((result) => {
          if (run !== generation.current) {
            return;
          }
          // The wallet closed meanwhile, so this answer is from a closed connection.
          if (epoch !== walletEpoch.current || !walletCanSend()) {
            again();
            return;
          }
          if (
            result.kind === 'confirm' &&
            (expectedSats === undefined || result.amountSats === expectedSats)
          ) {
            setBusy(false);
            sendRef.current = result.send;
            sendFlowRef.current = flow;
            preparedRef.current = { request, recipient, options, epoch };
            const fees = result.onchain;
            if (fees === undefined) {
              setState({
                step: 'confirm',
                recipient,
                amountSats: result.amountSats,
                feeSats: result.feeSats,
                ...figureFields,
                ...ocpFields,
              });
              return;
            }
            const speed =
              renewSpeed !== undefined && fees.fees[renewSpeed] <= fees.spendableFeeSats
                ? renewSpeed
                : defaultSpeed(fees);
            setState({
              step: 'confirm',
              recipient,
              amountSats: result.amountSats,
              feeSats: fees.fees[speed],
              ...figureFields,
              onchain: {
                ...fees,
                speed,
                ...(renewSpeed === undefined ? {} : { renewed: true as const }),
              },
            });
            return;
          }
          if (result.kind === 'belowMinimum' && onchainTarget !== undefined) {
            reportPaymentFailure({ ...result.failure, amountSats }, flow, { session });
            setBusy(false);
            setState({
              step: 'amount',
              target: { ...onchainTarget, minSats: result.minSats },
              amountError: true,
            });
            return;
          }
          if (fallback !== undefined && result.kind !== 'insufficient') {
            fallback();
            return;
          }
          reportPaymentFailure(
            result.kind === 'confirm'
              ? {
                  stage: 'prepare',
                  reason: 'amount_mismatch',
                  method: result.method,
                  amountSats,
                  feeSats: result.feeSats,
                }
              : { ...result.failure, amountSats },
            flow,
            { session },
          );
          setBusy(false);
          setState({
            step: 'input',
            error: result.kind === 'insufficient' ? 'insufficient' : 'failed',
          });
        })
        .catch((error: unknown) => {
          // A run that a Cancel or a new run already ended is not reported, like every other ending.
          if (run !== generation.current) {
            return;
          }
          reportPaymentFailure(
            {
              stage: 'prepare',
              reason: 'app_error',
              method: 'unknown',
              amountSats,
              feeSats: null,
              error,
            },
            flow,
            { session },
          );
          failRun(run, 'failed');
        });
    },
    [holdForWallet, failRun],
  );

  useEffect(() => {
    if (inert || state.step !== 'confirm' || sendingRef.current) {
      return;
    }
    const last = preparedRef.current;
    /* v8 ignore next 3 -- a live confirm step is only opened by a prepare that stored it */
    if (last === null) {
      return;
    }
    // Ready again before a render saw it close: only an idle step re-quotes; one already doing so stays.
    if (ready && (busy || last.epoch === walletReopens)) {
      return;
    }
    // The prepared payment belongs to the connection that closed: quote it again once open.
    generation.current += 1;
    sendRef.current = null;
    prepare(last.request, last.recipient, state.amountSats, last.options);
  }, [inert, ready, busy, walletReopens, state, prepare]);

  /**
   * Pays `sats` to `target` the way **Continue** in the amount step does: the
   * relay asks the api for an invoice, an LNURL receiver is asked by the
   * wallet, and a request is prepared with that amount. The bounds are
   * already checked. A relay receiver that takes one amount never showed an
   * amount step, so its refusals return to the input. An own-host member is
   * first asked for a Spark invoice of `sats`; without one, or when it cannot
   * be prepared for exactly `sats`, the wallet asks the LNURL receiver.
   * Failures are reported under `flow` (default `send`).
   */
  const payAmount = useCallback(
    (
      target: WalletSendAmountTarget,
      sats: number,
      note: string,
      flow: PayFlow = 'send',
      figure?: ChargeFigure,
    ): void => {
      const carried = figure === undefined ? {} : { chargeFigure: figure };
      if (target.type === 'relay') {
        const trimmed = note.trim().slice(0, target.commentMaxLength);
        const run = generation.current;
        setBusy(true);
        const request =
          session === null
            ? Promise.reject(new LnurlRelayError('failed'))
            : postLnurlInvoice(session, target.target, sats * 1000, trimmed);
        void request.then(
          (invoice) => {
            if (run !== generation.current) {
              return;
            }
            prepare({ type: 'input', input: invoice.pr }, target.recipient, sats, {
              expectedSats: sats,
              flow,
              ...carried,
            });
          },
          (error: unknown) => {
            if (run !== generation.current) {
              return;
            }
            reportPaymentFailure(
              {
                stage: 'prepare',
                reason: relayFailureReason(error),
                method: 'lnurl',
                amountSats: sats,
                feeSats: null,
                error,
              },
              flow,
              { session },
            );
            setBusy(false);
            const reason = error instanceof LnurlRelayError ? error.reason : 'failed';
            if (target.minSats === target.maxSats) {
              setState({ step: 'input', error: relayInputError(error) });
              return;
            }
            if (reason === 'amount' || reason === 'comment') {
              setState({
                step: 'amount',
                target,
                amountError: reason === 'amount',
                ...(reason === 'comment' ? { commentError: true as const } : {}),
              });
              return;
            }
            setState({ step: 'input', error: relayInputError(error) });
          },
        );
        return;
      }
      if (target.type === 'lnurl') {
        const trimmed = note.trim().slice(0, target.commentMaxLength);
        const lightning = (): void => {
          prepare(
            {
              type: 'lnurl',
              request: target.request,
              amountSats: sats,
              ...(trimmed === '' ? {} : { comment: trimmed }),
            },
            target.recipient,
            sats,
            { flow, ...carried },
          );
        };
        if (target.member === undefined) {
          lightning();
          return;
        }
        const run = generation.current;
        setBusy(true);
        void fetchMemberSparkInvoice(target.member, sats, trimmed).then((sparkInvoice) => {
          if (run !== generation.current) {
            return;
          }
          if (sparkInvoice === null) {
            lightning();
            return;
          }
          prepare({ type: 'input', input: sparkInvoice }, target.recipient, sats, {
            expectedSats: sats,
            fallback: lightning,
            flow,
            ...carried,
          });
        });
        return;
      }
      if (target.type === 'onchain') {
        prepare(
          { type: 'input', input: target.address, amountSats: sats },
          target.recipient,
          sats,
          { onchainTarget: target, flow, ...carried },
        );
        return;
      }
      prepare({ type: 'input', input: target.input, amountSats: sats }, target.recipient, sats, {
        flow,
        ...carried,
      });
    },
    [session, prepare],
  );

  /**
   * Opens the amount step for `target`, or pays at once when its whole-sat
   * bounds are one amount (a point-of-sale charge): then no message is sent,
   * and failures are reported under `flow` (default `send`). An amount the
   * member types afterwards is their own payment, reported as `send`.
   */
  const askAmount = useCallback(
    (
      target: Exclude<WalletSendAmountTarget, { type: 'request' | 'onchain' }>,
      flow: PayFlow = 'send',
    ): void => {
      setComment('');
      if (target.minSats === target.maxSats) {
        payAmount(target, target.minSats, '', flow);
        return;
      }
      setBusy(false);
      setState({ step: 'amount', target, amountError: false });
    },
    [payAmount],
  );

  /**
   * Reads `value` without OpenCryptoPay: a receiver on another host through the
   * api, a member of this host by the open charge or as a receiver of any
   * amount, and everything else with the wallet.
   */
  const readPlain = useCallback(
    (value: string): void => {
      const run = generation.current;
      const relay = lnurlRelayTarget(value, window.location.hostname);
      if (relay !== null) {
        const request =
          session === null
            ? Promise.reject(new LnurlRelayError('failed'))
            : postLnurlPayRequest(session, relay);
        void request
          .then(
            (payRequest) => {
              if (run !== generation.current) {
                return;
              }
              const minSats = Math.max(1, Math.ceil(payRequest.minSendableMsat / 1000));
              const maxSats = Math.floor(payRequest.maxSendableMsat / 1000);
              if (minSats > maxSats) {
                setBusy(false);
                setState({ step: 'input', error: 'unsupported' });
                return;
              }
              askAmount({
                type: 'relay',
                target: payRequest.target,
                minSats,
                maxSats,
                commentMaxLength: payRequest.commentAllowed,
                recipient: payRequest.target.includes('@')
                  ? payRequest.target
                  : recipientOf(value, payRequest.domain),
              });
            },
            (error: unknown) => {
              if (run !== generation.current) {
                return;
              }
              setBusy(false);
              setState({ step: 'input', error: relayInputError(error) });
            },
          )
          .catch(() => {
            failRun(run, 'unreadable');
          });
        return;
      }
      // `flow` is `pos` for the fallback of an open shop charge, so its failure is reported as the charge.
      const readWithWallet = (member: OwnShop | null, flow: PayFlow = 'send'): void => {
        // The run of this read: a shop charge's fallback can start it after a re-quote bumped it.
        const read = generation.current;
        const again = (): void => {
          readWithWallet(member, flow);
        };
        if (holdForWallet(read, again) !== 'ready') {
          return;
        }
        const epoch = walletEpoch.current;
        void parseWalletInput(value)
          .then((parsed) => {
            if (read !== generation.current) {
              return;
            }
            // The wallet closed meanwhile, so this answer is from a closed connection.
            if (epoch !== walletEpoch.current || !walletCanSend()) {
              again();
              return;
            }
            if (parsed.kind !== 'target') {
              setBusy(false);
              setState({
                step: 'input',
                error:
                  parsed.kind === 'unreachable'
                    ? 'unreachable'
                    : parsed.kind === 'unlock'
                      ? 'failed'
                      : 'invalid',
              });
              return;
            }
            const target = parsed.target;
            if (target.type === 'unsupported') {
              setBusy(false);
              setState({ step: 'input', error: 'unsupported' });
              return;
            }
            if (target.type === 'onchain') {
              if (target.amountSats !== null) {
                prepare(
                  { type: 'input', input: target.address, amountSats: target.amountSats },
                  target.recipient,
                  target.amountSats,
                  { onchainTarget: { ...target, amountSats: null }, flow },
                );
                return;
              }
              setBusy(false);
              setComment('');
              setState({ step: 'amount', target, amountError: false });
              return;
            }
            if (target.type === 'lnurl') {
              askAmount(
                {
                  ...target,
                  ...(member === null
                    ? { recipient: recipientOf(value, target.recipient) }
                    : { recipient: member.address, member: member.name }),
                },
                flow,
              );
              return;
            }
            if (target.amountSats !== null && target.amountSats > 0) {
              prepare(
                {
                  type: 'input',
                  input: target.input,
                  ...(target.amountFromUri === true ? { amountSats: target.amountSats } : {}),
                },
                target.recipient,
                target.amountSats,
                { flow },
              );
              return;
            }
            setBusy(false);
            setComment('');
            setState({ step: 'amount', target, amountError: false });
          })
          .catch(() => {
            failRun(read, 'unreadable');
          });
      };
      const shop = ownShop(value, window.location.hostname);
      if (shop === null) {
        readWithWallet(null);
        return;
      }
      void fetchShopChargeInvoice(shop.name)
        .then((charge) => {
          if (run !== generation.current) {
            return;
          }
          if (charge.kind !== 'invoice') {
            readWithWallet(charge.kind === 'none' ? shop : null);
            return;
          }
          prepare({ type: 'input', input: charge.sparkInvoice }, shop.address, charge.amountSats, {
            expectedSats: charge.amountSats,
            fallback: () => {
              readWithWallet(null, 'pos');
            },
            flow: 'pos',
            chargeFigure: committedFiatFigure(charge, fiat),
          });
        })
        .catch(() => {
          failRun(run, 'unreadable');
        });
    },
    [session, prepare, askAmount, failRun, holdForWallet, fiat],
  );

  /** Reads `value` the way **Continue** on the input step reads the field. */
  const submitText = useCallback(
    (value: string): void => {
      if (inert) {
        setPinBusy(pin === 'send-input-busy');
        return;
      }
      if (busy || state.step !== 'input') {
        return;
      }
      setBusy(true);
      const link = shopPayLink(value, window.location);
      if (link === null) {
        readPlain(value);
        return;
      }
      const run = generation.current;
      void (async () => {
        const offer = await readOcpOffer(link.payUrl);
        if (run !== generation.current) {
          return;
        }
        if (
          offer.kind === 'plain' ||
          (offer.kind === 'alert' && offer.error === 'ocpNoPayment' && link.ownShop !== null)
        ) {
          // A plain Lightning code, or a member of this host without an open payment: any amount.
          readPlain(value);
          return;
        }
        if (offer.kind === 'alert') {
          failRun(run, offer.error);
          return;
        }
        const { request, methods } = offer;
        const started = startedOcpPayment(request.payment);
        if (started !== null) {
          setBusy(false);
          setState({ step: 'ocp', payment: started });
          return;
        }
        const sats = ocpPriceSats(request);
        const stored =
          link.ownShop === null || sats === null
            ? null
            : await fetchShopChargeFiat(link.ownShop, sats);
        if (run !== generation.current) {
          return;
        }
        setBusy(false);
        setState({
          step: 'method',
          offer: {
            link,
            request,
            ...(stored === null
              ? fiatPrice(request)
              : { chargeFigure: committedFiatFigure(stored, fiat) }),
          },
          methods,
          method: methods[0] as OcpWalletMethod,
        });
      })().catch(() => {
        failRun(run, 'unreadable');
      });
    },
    [pin, inert, busy, state.step, readPlain, failRun, fiat],
  );

  const submitInput = useCallback((): void => {
    submitText(text);
  }, [submitText, text]);

  const sendTo = useCallback(
    (value: string): void => {
      if (inert || busy || state.step !== 'input') {
        return;
      }
      setTextState(value);
      submitText(value);
    },
    [inert, busy, state.step, submitText],
  );

  const submitAmount = useCallback(
    (sats: number | null, figure?: ChargeFigure): void => {
      if (inert) {
        setPinBusy(pin === 'send-amount-busy');
        return;
      }
      if (busy || state.step !== 'amount') {
        return;
      }
      const target = state.target;
      const { min, max } = walletSendBounds(target);
      if (sats === null || sats < min || sats > max) {
        setState({ step: 'amount', target, amountError: true });
        return;
      }
      payAmount(target, sats, comment, 'send', figure);
    },
    [pin, inert, busy, state, comment, payAmount],
  );

  const setMethod = useCallback(
    (method: OcpWalletMethod): void => {
      if (inert || busy) {
        return;
      }
      setState((current) =>
        current.step === 'method' && current.methods.includes(method)
          ? { ...current, method }
          : current,
      );
    },
    [inert, busy],
  );

  const submitMethod = useCallback((): void => {
    if (inert || busy || state.step !== 'method') {
      return;
    }
    const { offer, method } = state;
    const others = state.methods.filter((entry) => entry !== method);
    const run = generation.current;
    /** Takes the chosen method off, or ends the payment when no other is left. */
    const without = (): void => {
      const next = others[0];
      if (next === undefined) {
        failRun(run, 'ocpNoMethod');
        return;
      }
      setBusy(false);
      setState({ step: 'method', offer, methods: others, method: next, gone: true });
    };
    const controller = new AbortController();
    ocpRequest.current = controller;
    setBusy(true);
    void getOcpDetails(offer.link.payUrl, offer.request, method, controller.signal)
      .then((answer) => {
        if (run !== generation.current) {
          return;
        }
        if (answer.kind === 'alert') {
          failRun(run, answer.error);
          return;
        }
        if (answer.kind === 'method') {
          without();
          return;
        }
        const { details } = answer;
        const transferId = crypto.randomUUID();
        prepare(
          {
            type: 'input',
            input: details.input,
            // An invoice carries its amount; an address needs it.
            ...(details.method === 'Spark' ? { amountSats: details.amountSats } : {}),
            transferId,
          },
          offer.link.recipient,
          details.amountSats,
          {
            expectedSats: details.amountSats,
            flow: 'pos',
            fallback: without,
            ...(offer.chargeFigure === undefined ? {} : { chargeFigure: offer.chargeFigure }),
            ocp: { offer, details, transferId },
          },
        );
      })
      .catch(() => {
        failRun(run, 'unreadable');
      });
  }, [inert, busy, state, prepare, failRun]);

  /** The shop payment on an idle confirm step, which its expiry or its end at the shop closes. */
  const watched = !inert && !sending && state.step === 'confirm' ? state.ocp : undefined;
  useEffect(() => {
    if (watched === undefined) {
      return;
    }
    const run = generation.current;
    const end = (error: OcpAlert): void => {
      if (sendingRef.current || run !== generation.current) {
        return;
      }
      failRun(run, error);
      generation.current += 1;
      sendRef.current = null;
    };
    const timer = window.setTimeout(
      () => {
        end('ocpExpired');
      },
      Math.max(0, watched.expiresAtMs - Date.now()),
    );
    const controller = new AbortController();
    if (watched.statusUrl !== null) {
      // Spark is only offered with a held status read (`getOcpDetails`).
      const provider = { holds: watched.method === 'Spark' };
      void waitOcpStatus(watched.statusUrl, controller.signal, provider).then((final) => {
        if (final !== null && !controller.signal.aborted) {
          end(final === 'Expired' ? 'ocpExpired' : 'ocpEnded');
        }
      });
    }
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [watched, failRun]);

  /** Sends a confirmed shop payment once and opens the step that follows it. */
  const confirmOcp = useCallback(
    (ocp: PreparedOcp, send: () => Promise<WalletSendResult>): void => {
      const { offer, details, transferId } = ocp;
      const run = generation.current;
      if (Date.now() >= details.expiresAtMs) {
        failRun(run, 'ocpExpired');
        return;
      }
      const session = useAuthStore.getState().session;
      setBusy(true);
      sendingRef.current = true;
      setSending(true);
      void sendOcpPayment(
        {
          transferId,
          wallet: useWalletStore.getState().identityPubkey ?? '',
          method: details.method,
          payUrl: offer.link.payUrl,
          payment: offer.request.payment,
          quoteId: details.quoteId,
          proofUrl: details.proofUrl,
          statusUrl: details.statusUrl,
          amountSats: details.amountSats,
          recipient: merchantOf(offer),
          figure: offer.chargeFigure ?? null,
        },
        send,
      ).then((outcome) => {
        sendingRef.current = false;
        setSending(false);
        const result = outcome.kind === 'started' ? outcome.result : null;
        if (result !== null && result.kind !== 'paid') {
          reportPaymentFailure({ ...result.failure, amountSats: details.amountSats }, 'pos', {
            session,
            sentLate: result.kind === 'failed' ? result.sentLate : undefined,
          });
        }
        if (run !== generation.current) {
          return;
        }
        const payment =
          outcome.kind === 'known' ? outcome.payment : startedOcpPayment(offer.request.payment);
        if (payment === null) {
          failRun(
            run,
            outcome.kind === 'known'
              ? 'ocpBusy'
              : result?.kind === 'insufficient'
                ? 'insufficient'
                : 'failed',
          );
          return;
        }
        setBusy(false);
        setTextState('');
        setState({ step: 'ocp', payment });
      });
    },
    [failRun],
  );

  const confirm = useCallback((): void => {
    const send = sendRef.current;
    if (inert || !ready || busy || state.step !== 'confirm' || send === null) {
      return;
    }
    sendRef.current = null;
    const prepared = preparedRef.current;
    if (prepared !== null && prepared.epoch !== walletEpoch.current) {
      // Prepared on a connection that has closed since: quote it again instead of sending.
      generation.current += 1;
      prepare(prepared.request, prepared.recipient, state.amountSats, prepared.options);
      return;
    }
    if (prepared?.options.ocp !== undefined) {
      confirmOcp(prepared.options.ocp, () => send());
      return;
    }
    const { amountSats, recipient, chargeFigure } = state;
    const speed = state.onchain?.speed;
    const run = generation.current;
    const flow = sendFlowRef.current;
    const session = useAuthStore.getState().session;
    setBusy(true);
    sendingRef.current = true;
    setSending(true);
    void send(speed).then((result) => {
      sendingRef.current = false;
      setSending(false);
      const last = preparedRef.current;
      const current = run === generation.current;
      // An expired quote of the current step is renewed, not reported.
      if (result.kind !== 'paid' && !(current && result.kind === 'expired' && last !== null)) {
        reportPaymentFailure({ ...result.failure, amountSats }, flow, {
          session,
          sentLate: result.kind === 'failed' ? result.sentLate : undefined,
        });
      }
      if (!current) {
        return;
      }
      if (result.kind === 'expired' && last !== null) {
        prepare(last.request, last.recipient, amountSats, {
          ...last.options,
          renewSpeed: speed ?? 'medium',
        });
        return;
      }
      setBusy(false);
      /* v8 ignore next 4 -- a send is only offered by a prepare that stored itself */
      if (result.kind === 'expired') {
        setState({ step: 'input', error: null });
        return;
      }
      if (result.kind === 'paid') {
        setTextState('');
        setComment('');
        setState(
          chargeFigure === undefined
            ? { step: 'sent', amountSats, recipient }
            : { step: 'sent', amountSats, recipient, chargeFigure },
        );
        return;
      }
      setState({
        step: 'input',
        error: result.kind === 'insufficient' ? 'insufficient' : 'failed',
      });
    });
  }, [inert, ready, busy, state, prepare, confirmOcp]);

  const setSpeed = useCallback(
    (speed: OnchainSpeed): void => {
      const pinnedNow = visualState(pin);
      if (pinnedNow !== null) {
        if (
          pinnedNow.step === 'confirm' &&
          pinnedNow.onchain !== undefined &&
          pin !== 'send-confirm-onchain-sending' &&
          pin !== 'send-confirm-onchain-renewing' &&
          pinnedNow.onchain.fees[speed] <= pinnedNow.onchain.spendableFeeSats
        ) {
          setPinSpeed(speed);
        }
        return;
      }
      if (busy) {
        return;
      }
      setState((current) => {
        if (
          current.step !== 'confirm' ||
          current.onchain === undefined ||
          current.onchain.fees[speed] > current.onchain.spendableFeeSats
        ) {
          return current;
        }
        return {
          ...current,
          feeSats: current.onchain.fees[speed],
          onchain: { ...current.onchain, speed },
        };
      });
    },
    [pin, busy],
  );

  const cancel = useCallback((): boolean => {
    if (inert || state.step === 'input') {
      return false;
    }
    if (state.step === 'confirm' && busy && sendingRef.current) {
      return true;
    }
    if (state.step === 'ocp') {
      const { transferId, state: end } = latestPayment(state.payment, ocpPayments);
      if (end !== 'sending' && end !== 'sent') {
        // The payer has read how it ended; the wallet page does not show it again.
        updateOcpPayment(transferId, { dismissed: true });
      }
    }
    generation.current += 1;
    ocpRequest.current?.abort();
    heldRef.current = null;
    setHolding(false);
    sendRef.current = null;
    setBusy(false);
    setState({ step: 'input', error: null });
    return true;
  }, [inert, state, busy, ocpPayments]);

  const abandon = useCallback((): void => {
    if (inert || sendingRef.current) {
      return;
    }
    generation.current += 1;
    ocpRequest.current?.abort();
    heldRef.current = null;
    setHolding(false);
    sendRef.current = null;
    setBusy(false);
    setTextState('');
    setState({ step: 'input', error: null });
  }, [inert]);

  const retryWallet = useCallback((): void => {
    if (pinned !== null) {
      setPinRetried(true);
      return;
    }
    if (wallet.setupFailed) {
      setup.retry();
      return;
    }
    wallet.retry();
  }, [pinned, wallet, setup]);

  const pinWait = pinOpened ? null : visualWait(pin, pinRetried);
  const opened = pinOpened ? visualState('send-confirm') : null;
  const shown =
    opened ??
    (pinned !== null &&
    pinned.step === 'confirm' &&
    pinned.onchain !== undefined &&
    pinSpeed !== null
      ? {
          ...pinned,
          feeSats: pinned.onchain.fees[pinSpeed],
          onchain: { ...pinned.onchain, speed: pinSpeed },
        }
      : pinned);
  const live: WalletSendState =
    state.step === 'ocp'
      ? { step: 'ocp', payment: latestPayment(state.payment, ocpPayments) }
      : state;
  const current = shown ?? live;
  const waits = current.step === 'quote' || (current.step === 'input' && holding);
  const liveWait: WalletSendWait | null = waits
    ? wallet.status === 'error'
      ? 'error'
      : 'opening'
    : null;
  const pinSending = pin === 'send-confirm-sending' || pin === 'send-confirm-onchain-sending';
  return {
    state: current,
    busy:
      pinned === null
        ? busy
        : pinSending ||
          pinBusy ||
          pin === 'send-ocp-method-busy' ||
          pin === 'send-confirm-onchain-renewing' ||
          pinWait !== null,
    sending: pinned === null ? sending : pinSending,
    walletWait: pinned === null ? liveWait : pinWait,
    retryWallet,
    text,
    setText,
    comment,
    setComment,
    submitInput,
    sendTo,
    submitAmount,
    setSpeed,
    setMethod,
    submitMethod,
    confirm,
    cancel,
    abandon,
  };
}

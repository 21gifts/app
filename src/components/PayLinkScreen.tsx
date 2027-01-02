'use client';

import { type FormEvent, type ReactElement, useCallback, useEffect, useRef, useState } from 'react';
import { HomeWordmark } from '@/components/HomeWordmark';
import { ProfileChromeLeft } from '@/components/ProfileChromeLeft';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { useTranslations } from '@/components/LocaleProvider';
import { QrCode } from '@/components/QrCode';
import { AmountEntry } from '@/components/AmountEntry';
import { useFiatPreference } from '@/components/FiatPreferenceProvider';
import { Button, Card, PageChrome } from '@/components/ui';
import { useNumberFormat } from '@/components/NumberFormatProvider';
import { useSpotRateState } from '@/hooks/useSpotRate';
import type { AmountUnit } from '@/lib/api-types';
import {
  committedFiatFigure,
  storedTypedFiat,
  type FiatCode,
  type StoredFiat,
} from '@/lib/committed-fiat';
import { decodeLnurl } from '@/lib/lnurl';
import { payLinkUsername } from '@/lib/pay-link';
import {
  formatBitcoin,
  formatFiatDisplay,
  parseAmountDraft,
  satsToFiatAmount,
  typedFiatFigure,
  type FiatRateDay,
} from '@/lib/stats-money';
import { formatDefinedGoalAmount } from '@/lib/forum-goal';
import type { NumberFormatStyle } from '@/lib/number-format';
import {
  SHOP_STICKER_PICTOGRAM,
  SHOP_STICKER_PICTOGRAM_VIEW_BOX,
  type ShopStickerPictogramPart,
} from '@/lib/shop-sticker-pictogram';
import { isSmartphoneUserAgent, lightningHref, PAY_POLL_MS } from '@/lib/payment-link';
import {
  fetchShopInvoice,
  fetchShopPayLink,
  namesPayment,
  openShopPayment,
  pricesCharge,
  type ShopPayRequest,
  type ShopPayTarget,
  type ShopPaymentStatus,
  waitShopPayment,
} from '@/lib/shop-payment';
import type { MessageKey } from '@/lib/messages';

function PayLinkAmount(props: {
  value: string;
  onValueChange: (value: string) => void;
  disabled: boolean;
  onUnitChange: (unit: AmountUnit) => void;
  rateDay: FiatRateDay | null;
  onBlur: () => void;
  error?: string;
}): ReactElement {
  const { t } = useTranslations();
  return (
    <AmountEntry
      label={t('pay.amount')}
      placeholder={t('pay.amountPlaceholder')}
      value={props.value}
      disabled={props.disabled}
      rateDay={props.rateDay}
      onUnitChange={props.onUnitChange}
      onValueChange={props.onValueChange}
      onBlur={props.onBlur}
      {...(props.error === undefined || props.error === '' ? {} : { error: props.error })}
    />
  );
}

interface PayCharge extends StoredFiat {
  id: string | null;
  amountSats: number;
  expiresAt: string;
}

interface PayProfile extends ShopPayTarget {
  name: string;
  minSats: number;
  maxSats: number;
  charge: PayCharge | null;
}

/** Remaining time as m:ss. */
function formatLeft(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

/**
 * An unexpired till amount, or `null` when the payload is not one.
 *
 * @param value - `charge` from `GET /pay/:username`, if present.
 * @param now - Clock in epoch milliseconds.
 * @returns The charge the page should show.
 */
/** A stored decimal, or `null` when the field is absent or not a string. */
function readDecimal(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

/** A stored fiat code, or `null` when the field is absent or not one of the four. */
function readFiatCode(value: unknown): FiatCode | null {
  if (value === 'USD' || value === 'CHF' || value === 'EUR' || value === 'PHP') {
    return value;
  }
  return null;
}

function readCharge(value: unknown, now: number): PayCharge | null {
  if (value === null || typeof value !== 'object') {
    return null;
  }
  const record = value as {
    id?: unknown;
    amountSats?: unknown;
    expiresAt?: unknown;
    amountCurrency?: unknown;
    amount?: unknown;
    amountUsd?: unknown;
    amountChf?: unknown;
    amountEur?: unknown;
    amountPhp?: unknown;
  };
  const amountSats = record.amountSats;
  const expiresAt = record.expiresAt;
  if (typeof amountSats !== 'number' || !Number.isSafeInteger(amountSats) || amountSats < 1) {
    return null;
  }
  if (typeof expiresAt !== 'string') {
    return null;
  }
  const expiresMs = Date.parse(expiresAt);
  if (!Number.isFinite(expiresMs) || expiresMs <= now) {
    return null;
  }
  return {
    id: typeof record.id === 'string' ? record.id : null,
    amountSats,
    expiresAt,
    amountCurrency: readFiatCode(record.amountCurrency),
    amount: readDecimal(record.amount),
    amountUsd: readDecimal(record.amountUsd),
    amountChf: readDecimal(record.amountChf),
    amountEur: readDecimal(record.amountEur),
    amountPhp: readDecimal(record.amountPhp),
  };
}

/**
 * Read the pay profile of a shop or member (`GET /pay/:username`).
 *
 * @param username - Username of the pay link.
 * @param origin - Origin of the pay link.
 * @returns The profile with its unexpired charge, or `null` for an error status.
 * @throws When the request fails or its body cannot be read.
 */
async function loadPayProfile(username: string, origin: string): Promise<PayProfile | null> {
  const response = await fetch(`/pay/${encodeURIComponent(username)}`, { cache: 'no-store' });
  if (!response.ok) {
    return null;
  }
  const body = (await response.json()) as PayProfile & { charge?: unknown };
  return {
    name: body.name,
    username: body.username,
    origin,
    minSats: body.minSats,
    maxSats: body.maxSats,
    charge: readCharge(body.charge, Date.now()),
  };
}

/** Whether the till still has the charge the page read before open, and not one in its place. */
function sameCharge(now: PayCharge | null, before: PayCharge): boolean {
  return (
    now !== null &&
    now.id === before.id &&
    now.amountSats === before.amountSats &&
    now.expiresAt === before.expiresAt
  );
}

/**
 * Outer width of the invoice QR plate: 232px modules, `p-4`, and a 1px border.
 * Pay uses this width so it lines up with the plate instead of the page column.
 */
const INVOICE_QR_PLATE_WIDTH = 'w-[16.625rem]';

/** A stored fiat figure. An unusable string uses the two-decimal display of that same string. */
function exactStoredFiat(amount: string, code: FiatCode, style: NumberFormatStyle): string {
  const exact = formatDefinedGoalAmount(amount, code, style);
  return exact === '' ? formatFiatDisplay(amount, code, style) : exact;
}

/** Hand this invoice to the device's Bitcoin wallet app with a generic `lightning:` link. */
function openWallet(invoice: string): void {
  window.location.href = lightningHref(invoice);
}

/**
 * Fiat under a pay-link amount. A stored figure is shown as-is. With none,
 * the current spot stands beside the bitcoin and is not written back.
 */
function ChargeFiat(props: {
  amountSats: number;
  rateDay: FiatRateDay | null;
  stored: StoredFiat | null;
}): ReactElement | null {
  const { numberFormat } = useNumberFormat();
  const { fiat } = useFiatPreference();
  const figure = props.stored === null ? null : committedFiatFigure(props.stored, fiat);
  if (figure !== null) {
    return (
      <p className="text-center text-sm text-app-subtle">
        {exactStoredFiat(figure.amount, figure.code, numberFormat)}
      </p>
    );
  }
  const spot = satsToFiatAmount(props.amountSats, props.rateDay, fiat);
  if (spot === null) {
    return null;
  }
  return (
    <p className="text-center text-sm text-app-subtle">
      {formatFiatDisplay(spot, fiat, numberFormat)}
    </p>
  );
}

/** Gift outline with a Bitcoin symbol, only when the pay link is not valid. */
function GiftGlyph(): ReactElement {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      aria-hidden="true"
      className="h-12 w-12 text-app-fg"
    >
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 32v24a2 2 0 0 0 2 2h36a2 2 0 0 0 2-2V32" />
        <rect x="8" y="23" width="48" height="9" rx="2" />
        <path d="M32 23C29 12 25 7 20 9c-8 3-4 14 12 14ZM32 23c3-11 7-16 12-14 8 3 4 14-12 14ZM32 23v9" />
        <g transform="translate(20 33)">
          <path d="M11.767 19.089c4.924.868 6.14-6.025 1.216-6.894m-1.216 6.894L5.86 18.047m5.908 1.042-.347 1.97m1.563-8.864c4.924.869 6.14-6.025 1.215-6.893m-1.215 6.893-3.94-.694m5.155-6.2L8.29 4.26m5.908 1.042.348-1.97M7.48 20.364l3.126-17.727" />
        </g>
      </g>
    </svg>
  );
}

function shopStroke(part: ShopStickerPictogramPart): {
  stroke?: string;
  strokeWidth?: number;
  strokeLinejoin?: 'round';
} {
  if (part.stroke === undefined) {
    return {};
  }
  if (part.stroke.roundJoin === true) {
    return {
      stroke: part.stroke.color,
      strokeWidth: part.stroke.width,
      strokeLinejoin: 'round',
    };
  }
  return { stroke: part.stroke.color, strokeWidth: part.stroke.width };
}

/** Five minutes, the same lock as an open till. */
const PAYMENT_TTL_MS = 5 * 60 * 1000;

/** One way to pay under the invoice. */
interface ShopPayRow {
  /** Method name as the page writes it. */
  method: string;
  /** Its assets. */
  value: string;
  /** What the scan sentence calls it: `Spark`, or the stablecoins. */
  names: string[];
}

/** Method name as the page writes it; every other registered name is already readable. */
function methodName(method: string): string {
  return method === 'BinanceSmartChain' ? 'BNB Smart Chain' : method;
}

/**
 * The ways to pay a pay request names: each available method with its assets and without an
 * amount, because only the callback tells one.
 */
function shopPayRows(request: ShopPayRequest, lightningOff: boolean): ShopPayRow[] {
  return request.methods
    .filter(({ method }) => method !== 'Lightning' || !lightningOff)
    .map(({ method, assets }) => ({
      method: methodName(method),
      value: assets.join(', '),
      names: method === 'Lightning' ? [] : method === 'Spark' ? [method] : assets,
    }));
}

/** A shop payment the page shows (`quote.payment` of the pay link). */
interface ShopPaymentView {
  /** Shop payment id. */
  id: string;
  /** Whole sats of the payment. */
  sats: number;
  /**
   * Whether the page showed this payment for the till's open charge (`true`)
   * or opened it for the amount this payer entered (`false`). Fixed when the
   * payment is shown: a till charge that runs out on the page stays in the
   * profile, so the charge alone does not tell the two apart.
   */
  till: boolean;
  /**
   * Fiat under the bitcoin. For a till charge this is the stored figure
   * (`committedFiatFigure`: a typed pair wins over the visitor snapshot), or
   * `null` when none was stored (the current spot shows and is not written
   * back). For an amount this payer entered, it is the typed fiat pair, or
   * `null` when the amount was typed in bitcoin (bitcoin only).
   */
  typedFiat: { amount: string; code: FiatCode } | null;
  /**
   * End of the payment's window: the charge's `expiresAt`, or the payer's
   * `expiresAt`; `null` when the opening answer had none.
   */
  windowEndsAt: string | null;
  /**
   * The newest pay request read for this payment; `null` while the pay link
   * does not name it: it could not be read after the payment was opened, or
   * the link names another payment or none by now.
   */
  request: ShopPayRequest | null;
  /**
   * BOLT11 from the callback's Lightning detail, once read, with its deadline
   * (`expiryDate`): from then on it is neither shown nor handed to a wallet.
   */
  invoice: { pr: string; expiresAt: string } | null;
  /** Why there is no invoice, or `null` while none is known to be missing. */
  invoiceError: ShopInvoiceError | null;
  /** Last `paymentStatus` from `GET /lnurlp/wait/:payment`. */
  paymentStatus: ShopPaymentStatus;
  /** `status` is no longer `Pending`: the payment is paid or closed and never changes again. */
  final: boolean;
}

/** Why a shown shop payment has no invoice; the kinds of `fetchShopInvoice` without one. */
type ShopInvoiceError = 'unavailable' | 'failed' | 'busy' | 'limited' | 'expired';

/** Catalog key of each reason; `expired` near the end of the window is `pay.tooLate`. */
const SHOP_INVOICE_ERROR_KEYS: Record<ShopInvoiceError, MessageKey> = {
  unavailable: 'pay.lightningUnavailable',
  failed: 'pay.failed',
  busy: 'pay.invoiceBusy',
  limited: 'pay.invoiceLimited',
  expired: 'pay.failed',
};

/** The api gives out no new payment details with less time than this left (`SHOP_V2_MIN_VALIDITY_MS`). */
const SHOP_PAYMENT_LAST_START_MS = 30_000;

/**
 * Catalog key of a shop payment's status line.
 *
 * @param status - Last `paymentStatus`.
 * @returns "waiting", "on its way", "paid", or "ended".
 */
function shopStatusKey(status: ShopPaymentStatus): MessageKey {
  if (status === 'accepted') {
    return 'pay.onItsWay';
  }
  if (status === 'paid') {
    return 'pos.paid';
  }
  if (status === 'open') {
    return 'pay.waiting';
  }
  return 'pay.ended';
}

/** Shop-sticker storefront, shown on a real pay link. */
function ShopStickerIcon(): ReactElement {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={SHOP_STICKER_PICTOGRAM_VIEW_BOX}
      aria-hidden="true"
      className="h-12 w-12"
    >
      {SHOP_STICKER_PICTOGRAM.map((part) => (
        <path key={part.d} d={part.d} fill={part.fill ?? 'none'} {...shopStroke(part)} />
      ))}
    </svg>
  );
}

/**
 * Public LNURL payment page for one shop or member.
 *
 * @param props - Encoded LNURL from the `lightning` query parameter.
 * @returns Public payment chrome. A valid link shows the shop sticker, then the amount form or the active payment (locked sats, default fiat, and Pay). A shop payment of the pay link (an open till, or an entered amount through `POST /pay/:username/payment`) shows that payment's bitcoin amount (a till charge shows the stored figure from `committedFiatFigure`, typed pair over the visitor snapshot, and the current spot when none was stored, not written back; an amount typed in fiat shows that typed figure; an amount typed in bitcoin shows bitcoin only), its invoice until that invoice's deadline, its status, and one line per available payment method with its assets and no amount; when the invoice cannot be read, or Lightning cannot pay right now, it says so with Try again in place of Pay and QR, and each press reads the pay link once and asks for the invoice only while the link still names this payment for these sats; an open till whose pay link names no payment never mints: the api holds that read until the payment opens, and otherwise (also after a reload while a payment is accepted) the invoice error shows with Try again and no payment is followed; an open till's pay request with a price in fiat names no sats, so before its payment is shown the profile is read again and must still hold the same charge; an open till's pay request whose price differs from the charge, or whose invoice is for other sats (the till replaced the charge after the profile was read), leaves that pair at once, loads the pay profile again once per payment, and shows the invoice error without that payment or its status when it still differs; an entered amount whose pay request names another payment or other sats than the payer entered returns to the amount field and asks for the amount again; once that payment closed without being paid, the page returns to the amount form, or reads the pay link of a till that is still open again; when the wait route first answers that the api does not know the payment, the page reads the pay link once: the same payment for the same sats stays shown and its status is followed from the start, while anything else loads the pay profile again for a payment the page showed for the till's charge, or asks the payer for the amount again for a payment the payer opened (also after a till charge ran out on the page); only an entered amount for which the api opened no shop payment is minted with `POST /pay/:username/invoice`, and that invoice shows only when no till charge was pending right after the mint. Pay hands the invoice to the device's Bitcoin wallet app through a generic `lightning:` link. The invoice QR mounts only when one exists and the visitor is not a smartphone. An invalid link shows the gift glyph.
 */
export function PayLinkScreen({ lightning }: { lightning: string }): ReactElement {
  const { locale, t } = useTranslations();
  const { fiat } = useFiatPreference();
  const { numberFormat } = useNumberFormat();
  const [unit, setUnit] = useState<AmountUnit>('btc');
  const [now, setNow] = useState(() => Date.now());
  const [profile, setProfile] = useState<PayProfile | null>(null);
  const { rateDay, loading: rateLoading } = useSpotRateState(profile !== null);
  const rateSettled = !rateLoading;
  const [invalid, setInvalid] = useState(false);
  const [amount, setAmount] = useState('');
  const [formError, setFormError] = useState<
    'amount' | 'rate' | 'failed' | 'start' | 'replaced' | 'loading' | null
  >(null);
  const [amountTouched, setAmountTouched] = useState(false);
  const [posting, setPosting] = useState(false);
  const [invoice, setInvoice] = useState<string | null>(null);
  const [mintedSats, setMintedSats] = useState<number | null>(null);
  const [mintedExpiresAt, setMintedExpiresAt] = useState<string | null>(null);
  const [mintedFigure, setMintedFigure] = useState<{ code: FiatCode; amount: string } | null>(null);
  const [showInvoiceQr, setShowInvoiceQr] = useState(false);
  const [tillNonce, setTillNonce] = useState(0);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [shop, setShop] = useState<ShopPaymentView | null>(null);
  const postingRef = useRef(false);
  const generationRef = useRef(0);
  const invoiceLoadRef = useRef(0);
  /** Payment ids the page already started again for once, after the api did not know them. */
  const restartedRef = useRef(new Set<string>());
  /**
   * Payment ids that closed without being paid, or that neither the api nor the pay link knows;
   * the page never shows them again.
   */
  const closedRef = useRef(new Set<string>());
  /**
   * Payment ids whose pay request named another price than the till's charge, or whose invoice was
   * for other sats, for which the page already loaded the pay profile again once.
   */
  const amountReloadedRef = useRef(new Set<string>());
  /** Payment ids whose invoice was for other sats than the charge's, with those sats of the charge. */
  const contradictedRef = useRef(new Map<string, number>());
  /** Reads of the pay link for a shown payment: the last one started, and the newest one used. */
  const linkReadRef = useRef({ started: 0, used: 0 });
  /**
   * Usernames for which the outcome of a `POST /pay/:username/payment` stayed unknown
   * (`openShopPayment`), including a call still running when the page left it. Kept for the
   * lifetime of the page: switching to another pay link and back does not end it; only a call
   * that returns a payment does.
   */
  const shopAmbiguousRef = useRef(new Set<string>());
  /** Aborts the running **Continue** and its repeat when the page leaves the pay link. */
  const submitAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setShowInvoiceQr(!isSmartphoneUserAgent(navigator.userAgent));
  }, []);

  useEffect(() => {
    let active = true;
    generationRef.current += 1;
    setInvalid(false);
    setProfile(null);
    setInvoice(null);
    setMintedSats(null);
    setMintedExpiresAt(null);
    setShop(null);
    setMintedFigure(null);
    setFormError(null);
    setPosting(false);
    postingRef.current = false;
    const username = payLinkUsername(lightning, window.location.host);
    if (username === null) {
      setInvalid(true);
      return;
    }

    // `payLinkUsername` accepted the link, so it decodes to the URL of this shop's pay link.
    const origin = new URL(String(decodeLnurl(lightning))).origin;
    void loadPayProfile(username, origin)
      .then((loaded) => {
        if (!active) {
          return;
        }
        if (loaded === null) {
          setInvalid(true);
          return;
        }
        // Same render as a reloaded charge: its first paint already counts from now.
        setNow(Date.now());
        setProfile(loaded);
      })
      .catch(() => {
        if (!active) {
          return;
        }
        setInvalid(true);
      });
    return () => {
      active = false;
      // Leaving the pay link (another link, a reload, or unmount) stops a running Continue.
      submitAbortRef.current?.abort();
      submitAbortRef.current = null;
    };
  }, [lightning, reloadNonce]);

  const charge = profile?.charge ?? null;
  const remaining = charge === null ? 0 : Date.parse(charge.expiresAt) - now;
  const chargeLive = charge !== null && remaining > 0;
  const mintedRemaining = mintedExpiresAt === null ? 0 : Date.parse(mintedExpiresAt) - now;
  const mintedLive = invoice !== null && mintedExpiresAt !== null && mintedRemaining > 0;
  const shopId = shop?.id ?? null;
  const shopSats = shop?.sats ?? null;

  useEffect(() => {
    if (charge === null && mintedExpiresAt === null && shopId === null) {
      return;
    }
    // The clock last moved at mount: a payment opened minutes later counts from now.
    setNow(Date.now());
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [charge, mintedExpiresAt, shopId]);

  useEffect(() => {
    if (charge !== null && !chargeLive) {
      setInvoice(null);
      setFormError(null);
      postingRef.current = false;
      setPosting(false);
    }
  }, [charge, chargeLive]);

  useEffect(() => {
    if (invoice === null || mintedExpiresAt === null || Date.parse(mintedExpiresAt) > now) {
      return;
    }
    setInvoice(null);
    setMintedSats(null);
    setMintedExpiresAt(null);
    setMintedFigure(null);
    setFormError(null);
    postingRef.current = false;
    setPosting(false);
  }, [invoice, mintedExpiresAt, now]);

  /**
   * Update the shown shop payment. A generation shows at most one shop payment
   * and every caller checks its generation first, so this is that payment.
   */
  const patchShop = useCallback((patch: Partial<ShopPaymentView>): void => {
    setShop((current) => {
      /* v8 ignore next 3 -- callers check the generation, and a new generation starts without a shop payment */
      if (current === null) {
        return null;
      }
      return { ...current, ...patch };
    });
  }, []);

  /** Number a read of the pay link for the shown payment, in the order the reads start. */
  const startLinkRead = useCallback((): number => {
    linkReadRef.current.started += 1;
    return linkReadRef.current.started;
  }, []);

  /** Whether the answer of that read may be used: not once a read that started later was. */
  const takeLinkRead = useCallback((read: number): boolean => {
    if (read < linkReadRef.current.used) {
      return false;
    }
    linkReadRef.current.used = read;
    return true;
  }, []);

  /**
   * Read the shop payment's BOLT11 from the callback's Lightning detail.
   * Drop a load superseded by a newer one. An expired quote was replaced by
   * then, so the page goes on with the pay request the answer belongs to. An
   * answer without an invoice also removes the one shown before. An invoice
   * for other sats than shown is never used; a till then leaves the pair of
   * charge and payment at once, so no status shows beside those sats, and loads
   * its profile again once. A payment the pay link no longer names keeps no pay
   * request, so neither its methods nor the scan hint stay: the sticker leads
   * to another payment. A Lightning the callback refused leaves the request's
   * methods until **Try again** reads a new one.
   */
  const loadShopInvoice = useCallback(
    async (
      target: ShopPayTarget,
      request: ShopPayRequest,
      shown: Pick<ShopPaymentView, 'sats' | 'till'>,
      generation: number,
    ): Promise<void> => {
      invoiceLoadRef.current += 1;
      const load = invoiceLoadRef.current;
      const result = await fetchShopInvoice(target, request, shown.sats);
      if (generationRef.current !== generation || invoiceLoadRef.current !== load) {
        return;
      }
      if (result.kind === 'other-sats' && shown.till) {
        // The payment is not for the sats beside it: its status must not show there any more.
        contradictedRef.current.set(request.payment, shown.sats);
        generationRef.current += 1;
        setShop(null);
        if (amountReloadedRef.current.has(request.payment)) {
          setFormError('failed');
          return;
        }
        amountReloadedRef.current.add(request.payment);
        setReloadNonce((nonce) => nonce + 1);
        return;
      }
      if (result.kind === 'replaced') {
        // Newer than every read of the pay link that still runs.
        takeLinkRead(startLinkRead());
        patchShop({ request: null, invoice: null, invoiceError: 'expired' });
        return;
      }
      const { request: used } = result;
      patchShop({
        request:
          result.kind === 'unavailable'
            ? { ...used, methods: used.methods.filter(({ method }) => method !== 'Lightning') }
            : used,
        invoice: result.kind === 'invoice' ? { pr: result.pr, expiresAt: result.expiresAt } : null,
        invoiceError:
          result.kind === 'invoice' ? null : result.kind === 'other-sats' ? 'failed' : result.kind,
      });
    },
    [patchShop, startLinkRead, takeLinkRead],
  );

  /**
   * **Try again** on a shown shop payment: read the pay link once and, while it still names this
   * payment for these sats, ask for its invoice once. Any other answer installs nothing and shows
   * the error again; the payment stays, and its status tells when it was replaced or ended. When
   * the link names another payment or none, its invoice, its methods and the scan hint go: scanning
   * the sticker would pay that other payment. An answer that a later read overtook changes nothing.
   */
  const retryShopInvoice = async (
    target: ShopPayTarget,
    payment: ShopPaymentView,
  ): Promise<void> => {
    const generation = generationRef.current;
    // Drops an invoice load that still runs: this read decides what is shown.
    invoiceLoadRef.current += 1;
    const read = startLinkRead();
    patchShop({ invoiceError: null });
    const link = await fetchShopPayLink(target);
    if (generationRef.current !== generation) {
      return;
    }
    if (link.kind === 'error') {
      patchShop({ invoiceError: 'failed' });
      return;
    }
    if (!takeLinkRead(read)) {
      return;
    }
    if (link.kind === 'none' || !namesPayment(link.request, payment.id, payment.sats)) {
      // Also drops an invoice load that an earlier read started meanwhile.
      invoiceLoadRef.current += 1;
      patchShop({ request: null, invoice: null, invoiceError: 'expired' });
      return;
    }
    await loadShopInvoice(target, link.request, payment, generation);
  };

  /**
   * Show a shop payment and read its invoice; never mints. Without a pay request its status is
   * followed, and **Try again** reads the pay link.
   */
  const showShopPayment = useCallback(
    (
      target: ShopPayTarget,
      id: string,
      sats: number,
      till: boolean,
      typedFiat: ShopPaymentView['typedFiat'],
      windowEndsAt: string | null,
      request: ShopPayRequest | null,
      generation: number,
    ): void => {
      // Same render as the payment: its first paint already counts from now.
      setNow(Date.now());
      setShop({
        id,
        sats,
        till,
        typedFiat,
        windowEndsAt,
        request,
        invoice: null,
        invoiceError: request === null ? 'failed' : null,
        paymentStatus: 'open',
        final: false,
      });
      if (request !== null) {
        void loadShopInvoice(target, request, { sats, till }, generation);
      }
    },
    [loadShopInvoice],
  );

  useEffect(() => {
    if (!chargeLive || profile === null || charge === null) {
      return;
    }
    // Each attempt starts from nothing: a later answer of an earlier attempt (pay link or
    // Lightning detail) is dropped, and only this attempt's one BOLT11 is shown. A charge is
    // never minted here: its one BOLT11 belongs to the shop payment the api opens for it.
    generationRef.current += 1;
    const generation = generationRef.current;
    setShop(null);
    setInvoice(null);
    setMintedSats(null);
    setMintedExpiresAt(null);
    let active = true;
    postingRef.current = true;
    setPosting(true);
    setFormError(null);
    void (async () => {
      try {
        // Nothing can be scanned yet while the till's payment is opening: the api holds this read
        // until it is.
        const link = await fetchShopPayLink(profile, true);
        if (!active || generationRef.current !== generation) {
          return;
        }
        if (link.kind === 'payment' && closedRef.current.has(link.request.payment)) {
          // That payment closed unpaid and is never shown again.
          setFormError('failed');
          return;
        }
        if (link.kind === 'payment' && !pricesCharge(link.request, charge)) {
          // The till replaced its charge after the pay profile was read: never show the old sats
          // next to this payment's invoice. Load the profile again once per payment; when it still
          // disagrees, nothing is shown and Try again reads again.
          if (!amountReloadedRef.current.has(link.request.payment)) {
            amountReloadedRef.current.add(link.request.payment);
            setReloadNonce((nonce) => nonce + 1);
            return;
          }
          setFormError('failed');
          return;
        }
        if (link.kind === 'payment') {
          if (contradictedRef.current.get(link.request.payment) === charge.amountSats) {
            // Its invoice already proved that this payment is for other sats than this charge.
            setFormError('failed');
            return;
          }
          if (link.request.amountSats === null) {
            // A price in fiat names no sats, and a new charge of the same figure can be for other
            // sats. While the till still has this charge open, the payment read before belongs to
            // it. This is settled before the payment is shown, because its status can turn paid
            // without an invoice ever telling the sats.
            const current = await loadPayProfile(profile.username, profile.origin).catch(
              () => null,
            );
            if (!active || generationRef.current !== generation) {
              return;
            }
            if (current === null) {
              setFormError('failed');
              return;
            }
            if (!sameCharge(current.charge, charge)) {
              setReloadNonce((nonce) => nonce + 1);
              return;
            }
          }
          // The window is the charge's `expiresAt`, as the profile was read with it.
          showShopPayment(
            profile,
            link.request.payment,
            charge.amountSats,
            true,
            committedFiatFigure(charge, fiat),
            charge.expiresAt,
            link.request,
            generation,
          );
          return;
        }
        // The payment may still be opening, or be accepted and not settled: never offer a second
        // invoice beside it. Nothing tells the page of its settlement without asking again and
        // again, so it follows none here. Try again reads the pay link once more.
        setFormError('failed');
      } finally {
        if (active && generationRef.current === generation) {
          postingRef.current = false;
          setPosting(false);
        }
      }
    })();
    return () => {
      active = false;
      if (generationRef.current === generation) {
        postingRef.current = false;
        setPosting(false);
      }
    };
  }, [charge, chargeLive, fiat, tillNonce, profile, showShopPayment]);

  // Fixed when the payment was shown: a till charge that ran out on the page stays in `charge`,
  // and the payer's own payment opened after it is still the payer's.
  const shopTill = shop?.till ?? false;

  useEffect(() => {
    if (shopId === null || shopSats === null || profile === null) {
      return;
    }
    const controller = new AbortController();
    const generation = generationRef.current;
    let pause: ReturnType<typeof setTimeout> | undefined;
    let wake: (() => void) | undefined;
    const stale = (): boolean => controller.signal.aborted || generationRef.current !== generation;
    void (async () => {
      let since: ShopPaymentStatus | null = null;
      for (;;) {
        const result = await waitShopPayment(shopId, since, controller.signal);
        if (stale()) {
          return;
        }
        if (result === 'missing' && !restartedRef.current.has(shopId)) {
          // The api does not know this payment: start again from the pay link, once, for a till
          // and for a payer's amount alike.
          const read = startLinkRead();
          const link = await fetchShopPayLink(profile);
          if (stale()) {
            return;
          }
          // A failed read says nothing, and neither does one that Try again overtook: keep the
          // payment as it is, and the next `missing` reads again.
          if (link.kind !== 'error' && takeLinkRead(read)) {
            restartedRef.current.add(shopId);
            if (link.kind === 'payment' && namesPayment(link.request, shopId, shopSats)) {
              // The pay link still names this payment for these sats: show it from this pay
              // request and follow its status from the start.
              patchShop({ request: link.request });
              const shown = { sats: shopSats, till: shopTill };
              void loadShopInvoice(profile, link.request, shown, generation);
              since = null;
              continue;
            }
            if (link.kind === 'none') {
              // Neither the api nor the pay link knows it: do not follow it again.
              closedRef.current.add(shopId);
            }
            if (shopTill) {
              // Anything else, for a payment shown for the till's charge: the till's flow starts
              // again from its profile.
              setReloadNonce((nonce) => nonce + 1);
              return;
            }
            // Another payment, other sats, or no payment, for a payment this payer opened
            // (even after a till charge ran out on the page): this payer's amount was replaced.
            generationRef.current += 1;
            setShop(null);
            setFormError('replaced');
            return;
          }
        }
        if (result !== null && result !== 'missing') {
          since = result.paymentStatus;
          const final = result.status !== 'Pending';
          patchShop({ paymentStatus: result.paymentStatus, final });
          if (final) {
            // Paid stays on screen; a closed payment leaves it (see the effect below).
            return;
          }
          // The api holds a read with `since` while the status is unchanged: ask again at once.
          continue;
        }
        // Only a failed or unreadable read, an unknown payment whose pay link could not be read,
        // or an unknown payment after the one restart, pauses.
        await new Promise<void>((resolve) => {
          wake = resolve;
          pause = setTimeout(resolve, PAY_POLL_MS);
        });
        if (stale()) {
          return;
        }
      }
    })();
    return () => {
      controller.abort();
      clearTimeout(pause);
      wake?.();
    };
  }, [
    shopId,
    shopSats,
    shopTill,
    profile,
    patchShop,
    loadShopInvoice,
    startLinkRead,
    takeLinkRead,
  ]);

  useEffect(() => {
    if (shop === null || !shop.final || shop.paymentStatus !== 'ended') {
      return;
    }
    // Closed unpaid, it never changes again: back to the page's flow, as an expired minted
    // invoice. A till still in its window reads its pay link again for a payment the api opens in
    // its place; a till that ran out shows the amount form.
    closedRef.current.add(shop.id);
    generationRef.current += 1;
    setShop(null);
    setFormError(null);
    postingRef.current = false;
    setPosting(false);
    if (chargeLive) {
      setTillNonce((nonce) => nonce + 1);
    }
  }, [shop, chargeLive]);

  useEffect(() => {
    // A submit that waited for the spot read is done once that read settles.
    // The amount field then says what is wrong, so this sentence does not stay.
    if (formError !== 'loading' || !rateSettled) {
      return;
    }
    setFormError(null);
  }, [formError, rateSettled]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    /* v8 ignore next 3 -- the form is not mounted until a profile exists */
    if (profile === null) {
      return;
    }
    if (postingRef.current || invoice !== null) {
      return;
    }
    if (formError === 'loading' && !rateSettled) {
      return;
    }
    setAmountTouched(true);
    const generation = generationRef.current;
    const parsed = parseAmountDraft(unit, amount, rateDay, fiat);
    if (unit === 'fiat' && !rateSettled && parsed.kind === 'no-rate') {
      setFormError('loading');
      return;
    }
    if (parsed.kind === 'no-rate') {
      setFormError('rate');
      return;
    }
    if (
      parsed.kind !== 'sats' ||
      !Number.isSafeInteger(parsed.sats) ||
      parsed.sats < profile.minSats ||
      parsed.sats > profile.maxSats
    ) {
      setFormError('amount');
      return;
    }
    const amountSats = parsed.sats;
    // The exact digits typed in fiat are the only fiat this payment ever shows.
    const typedFiat = unit === 'fiat' ? { amount: amount.trim(), code: fiat } : null;
    const username = profile.username;

    setFormError(null);
    postingRef.current = true;
    setPosting(true);
    const controller = new AbortController();
    submitAbortRef.current = controller;
    try {
      const opening = await openShopPayment(username, amountSats, {
        ambiguous: shopAmbiguousRef.current.has(username),
        signal: controller.signal,
      });
      // Recorded before the outcome is dropped: a call the page left may still have opened one.
      if (opening.ambiguous) {
        shopAmbiguousRef.current.add(username);
      } else {
        shopAmbiguousRef.current.delete(username);
      }
      const start = opening.start;
      if (start.kind === 'aborted' || generationRef.current !== generation) {
        return;
      }
      if (start.kind === 'charge') {
        setReloadNonce((nonce) => nonce + 1);
        return;
      }
      if (start.kind === 'failed') {
        setFormError('start');
        return;
      }
      if (start.kind === 'opened') {
        const link = await fetchShopPayLink(profile);
        if (generationRef.current !== generation) {
          return;
        }
        // Read right after opening, `none` cannot be this payment accepted or its window passed:
        // something else ended it, so it counts as replaced like another payment's quote.
        // A pay request for other sats is not the amount this payer entered either: never show
        // the entered sats beside its invoice, and count it as replaced too.
        if (
          link.kind === 'none' ||
          (link.kind === 'payment' &&
            (link.request.payment !== start.payment || link.request.amountSats !== amountSats))
        ) {
          setFormError('replaced');
          return;
        }
        // An unreadable pay link keeps the opened payment: Try again reads it, the status tells
        // whether the payment moved on, and Continue would replace the live payment.
        showShopPayment(
          profile,
          start.payment,
          amountSats,
          false,
          typedFiat,
          start.expiresAt,
          link.kind === 'payment' ? link.request : null,
          generation,
        );
        return;
      }
      const response = await fetch(`/pay/${encodeURIComponent(username)}/invoice`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ amountSats }),
      });
      if (generationRef.current !== generation) {
        return;
      }
      if (!response.ok) {
        setFormError('failed');
        return;
      }
      const result = (await response.json()) as { pr: string; amountSats: number };
      // A till that opened a charge for the same sats before the mint owns this BOLT11 beside the
      // charge's own: show it only when no charge is pending now. A later charge cannot own it.
      const after = await loadPayProfile(username, profile.origin);
      if (generationRef.current !== generation) {
        return;
      }
      if (after === null) {
        setFormError('failed');
        return;
      }
      if (after.charge !== null) {
        setReloadNonce((nonce) => nonce + 1);
        return;
      }
      setInvoice(result.pr);
      setMintedSats(result.amountSats);
      setNow(Date.now());
      setMintedExpiresAt(new Date(Date.now() + PAYMENT_TTL_MS).toISOString());
      setMintedFigure(typedFiatFigure(unit, amount, fiat));
    } catch {
      if (generationRef.current === generation) {
        setFormError('failed');
      }
    } finally {
      if (submitAbortRef.current === controller) {
        submitAbortRef.current = null;
      }
      if (generationRef.current === generation) {
        postingRef.current = false;
        setPosting(false);
      }
    }
  };

  const payParsed = profile === null ? null : parseAmountDraft(unit, amount, rateDay, fiat);
  const payBlank = amount.trim() === '';
  let payFieldError: string | null = null;
  if (profile !== null && payParsed !== null && formError !== 'loading') {
    const showField = !payBlank || amountTouched || formError === 'amount' || formError === 'rate';
    if (showField) {
      if (payParsed.kind === 'no-rate') {
        if (!(unit === 'fiat' && !rateSettled)) {
          payFieldError = t('pos.noRate', { code: fiat });
        }
      } else if (payParsed.kind !== 'sats' || !Number.isSafeInteger(payParsed.sats)) {
        payFieldError = t('pay.amountInvalid');
      } else if (payParsed.sats < profile.minSats || payParsed.sats > profile.maxSats) {
        payFieldError = t('pay.amountRange', {
          min: formatBitcoin(profile.minSats, numberFormat),
          max: formatBitcoin(profile.maxSats, numberFormat),
        });
      }
    }
  }
  const activeSats = chargeLive && charge !== null ? charge.amountSats : mintedSats;
  const paymentActive = activeSats !== null && (chargeLive || invoice !== null);
  const shopWindowLeft =
    shop === null || shop.windowEndsAt === null ? 0 : Date.parse(shop.windowEndsAt) - now;
  const shopOpen = shop !== null && shop.paymentStatus === 'open';
  // Past its deadline the invoice is gone, also while a status read hangs; the payment stays and
  // is followed, because a transfer made in time can still move it.
  const shopInvoice =
    shop !== null && shop.invoice !== null && Date.parse(shop.invoice.expiresAt) > now
      ? shop.invoice
      : null;
  const shopInvoiceExpired = shop !== null && shop.invoice !== null && shopInvoice === null;
  const shopError = shop === null || shopInvoice !== null ? null : shop.invoiceError;
  // The api starts nothing new in the last seconds of a window: then Try again cannot help, and
  // no wallet can begin with another method either.
  const shopTooLate =
    shop !== null &&
    shop.windowEndsAt !== null &&
    shopError === 'expired' &&
    shopWindowLeft < SHOP_PAYMENT_LAST_START_MS;
  const shopRequest = shopOpen && !shopTooLate ? shop.request : null;
  const shopRows =
    shopRequest !== null && Date.parse(shopRequest.quoteExpiresAt) > now
      ? shopPayRows(shopRequest, shopInvoiceExpired || shopError === 'unavailable')
      : [];
  const scanNames = [...new Set(shopRows.flatMap((row) => row.names))];

  return (
    <PageChrome
      topLeft={<ProfileChromeLeft wordmark={<HomeWordmark />} />}
      topRight={<LanguageSwitcher tone="light" />}
    >
      <Card maxWidth="xl" surface={false}>
        {invalid ? <GiftGlyph /> : profile !== null ? <ShopStickerIcon /> : null}

        {invalid ? (
          <p role="alert" className="text-sm text-app-danger">
            {t('pay.invalid')}
          </p>
        ) : null}

        {profile !== null ? (
          <>
            <h1 className="text-center text-2xl font-semibold tracking-tight sm:text-3xl">
              {profile.name}
            </h1>
            {shop !== null ? (
              <div className="flex w-full flex-col items-center gap-3">
                {shopOpen && shopWindowLeft > 0 ? (
                  <p className="text-center text-sm text-app-subtle">
                    {t('pay.timeLeft', { time: formatLeft(shopWindowLeft) })}
                  </p>
                ) : null}
                <p className="text-center text-2xl font-semibold tabular-nums lining-nums text-app-fg">
                  {formatBitcoin(shop.sats, numberFormat)}
                </p>
                {shop.typedFiat !== null ? (
                  <p className="text-center text-sm text-app-subtle">
                    {exactStoredFiat(shop.typedFiat.amount, shop.typedFiat.code, numberFormat)}
                  </p>
                ) : shop.till ? (
                  <ChargeFiat amountSats={shop.sats} rateDay={rateDay} stored={null} />
                ) : null}
                <p role="status" className="text-center text-xs text-app-subtle">
                  {t(shopStatusKey(shop.paymentStatus))}
                </p>
                {shopOpen ? (
                  <>
                    {shopError !== null ? (
                      <p role="alert" className="text-center text-sm text-app-danger">
                        {t(shopTooLate ? 'pay.tooLate' : SHOP_INVOICE_ERROR_KEYS[shopError])}
                      </p>
                    ) : null}
                    <div className={`flex max-w-full flex-col gap-3 ${INVOICE_QR_PLATE_WIDTH}`}>
                      {shopInvoice !== null && showInvoiceQr ? (
                        <QrCode value={shopInvoice.pr} label={t('pay.invoiceQr')} />
                      ) : null}
                      {shopTooLate ? null : shopError !== null ? (
                        <Button
                          type="button"
                          className="w-full"
                          onClick={() => {
                            void retryShopInvoice(profile, shop);
                          }}
                        >
                          {t('forum.retry')}
                        </Button>
                      ) : shopInvoiceExpired ? null : (
                        <Button
                          type="button"
                          className="w-full"
                          aria-label={t('forum.payOpenWalletAria')}
                          disabled={shopInvoice === null}
                          {...(shopInvoice === null
                            ? {}
                            : {
                                onClick: () => {
                                  // The shown clock can be a second old: check the deadline again.
                                  const time = Date.now();
                                  if (Date.parse(shopInvoice.expiresAt) > time) {
                                    openWallet(shopInvoice.pr);
                                    return;
                                  }
                                  setNow(time);
                                },
                              })}
                        >
                          {t('forum.payOpenWallet')}
                        </Button>
                      )}
                      {shopRows.length > 0 ? (
                        <ul className="flex w-full flex-col gap-1 text-sm">
                          {shopRows.map((row) => (
                            <li
                              key={`${row.method}-${row.value}`}
                              className="flex justify-between gap-3"
                            >
                              <span className="text-app-subtle">{row.method}</span>
                              <span className="tabular-nums lining-nums text-app-fg">
                                {row.value}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      {scanNames.length > 0 ? (
                        <p className="text-center text-sm text-app-subtle">
                          {t('pay.stablecoinScan', {
                            names: new Intl.ListFormat(locale, { type: 'disjunction' }).format(
                              scanNames,
                            ),
                          })}
                        </p>
                      ) : null}
                    </div>
                  </>
                ) : null}
              </div>
            ) : paymentActive && activeSats !== null ? (
              <div className="flex w-full flex-col items-center gap-3">
                {chargeLive && charge !== null ? (
                  <p className="text-center text-sm text-app-subtle">
                    {t('pay.timeLeft', { time: formatLeft(remaining) })}
                  </p>
                ) : mintedLive ? (
                  <p className="text-center text-sm text-app-subtle">
                    {t('pay.timeLeft', { time: formatLeft(mintedRemaining) })}
                  </p>
                ) : null}
                <p className="text-center text-2xl font-semibold tabular-nums lining-nums text-app-fg">
                  {formatBitcoin(activeSats, numberFormat)}
                </p>
                <ChargeFiat
                  amountSats={activeSats}
                  rateDay={rateDay}
                  stored={
                    chargeLive && charge !== null
                      ? charge
                      : (storedTypedFiat(mintedFigure ?? undefined) ?? null)
                  }
                />
                {formError === 'failed' ? (
                  <p role="alert" className="text-center text-sm text-app-danger">
                    {t('pay.failed')}
                  </p>
                ) : null}
                <div className={`flex max-w-full flex-col gap-3 ${INVOICE_QR_PLATE_WIDTH}`}>
                  {invoice !== null && showInvoiceQr ? (
                    <QrCode value={invoice} label={t('pay.invoiceQr')} />
                  ) : null}
                  {formError === 'failed' ? (
                    <Button
                      type="button"
                      className="w-full"
                      onClick={() => {
                        setTillNonce((nonce) => nonce + 1);
                      }}
                    >
                      {t('forum.retry')}
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      className="w-full"
                      aria-label={t('forum.payOpenWalletAria')}
                      disabled={invoice === null}
                      onClick={() => {
                        openWallet(String(invoice));
                      }}
                    >
                      {t('forum.payOpenWallet')}
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="flex w-full flex-col gap-4">
                <PayLinkAmount
                  value={amount}
                  disabled={posting}
                  onUnitChange={setUnit}
                  onValueChange={setAmount}
                  rateDay={rateDay}
                  onBlur={() => {
                    setAmountTouched(true);
                  }}
                  {...(payFieldError === null ? {} : { error: payFieldError })}
                />
                <Button
                  type="submit"
                  className="w-full"
                  disabled={posting || payFieldError !== null || formError === 'loading'}
                >
                  {t('forum.payContinue')}
                </Button>
                {formError === 'loading' ? (
                  <p role="alert" className="text-sm text-app-danger">
                    {t('pos.rateLoading', { code: fiat })}
                  </p>
                ) : null}
                {formError === 'failed' ? (
                  <p role="alert" className="text-sm text-app-danger">
                    {t('pay.failed')}
                  </p>
                ) : null}
                {formError === 'start' ? (
                  <p role="alert" className="text-sm text-app-danger">
                    {t('pay.startFailed')}
                  </p>
                ) : null}
                {formError === 'replaced' ? (
                  <p role="alert" className="text-sm text-app-danger">
                    {t('pay.replaced')}
                  </p>
                ) : null}
              </form>
            )}
          </>
        ) : null}
      </Card>
    </PageChrome>
  );
}

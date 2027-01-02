'use client';

import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { useFiatPreference } from '@/components/FiatPreferenceProvider';
import { useTranslations } from '@/components/LocaleProvider';
import { useNumberFormat } from '@/components/NumberFormatProvider';
import { Button } from '@/components/ui';
import { useFondPaymentEvents } from '@/hooks/useFondPaymentEvents';
import { fetchFondPayments, FondPaymentsError } from '@/lib/api';
import type { FondPayment, FxSpot } from '@/lib/api-types';
import { formatForumTime } from '@/lib/forum-time';
import type { FiatRateDay } from '@/lib/stats-money';
import {
  formatBitcoin,
  formatFiatDisplay,
  formatStoredFiat,
  satsToFiatAmount,
} from '@/lib/stats-money';

/** The ` · ` suffix followed by an already formatted fiat figure. */
function fiatSuffix(text: string): ReactElement {
  return (
    <>
      <span aria-hidden="true"> · </span>
      <span>{text}</span>
    </>
  );
}

/**
 * Appends a page to the list, skipping payments whose ids are already shown.
 *
 * @param current - Payments already loaded.
 * @param page - The next page returned by the API.
 * @returns The merged list without duplicate ids.
 */
function appendPayments(current: FondPayment[], page: FondPayment[]): FondPayment[] {
  const seen = new Set(current.map((payment) => payment.id));
  return [...current, ...page.filter((payment) => !seen.has(payment.id))];
}

/** The payments shown so far and the cursor of the page after them. */
interface ShownPayments {
  payments: FondPayment[];
  next: string | null;
}

/** Nothing loaded yet. */
const NO_PAYMENTS: ShownPayments = { payments: [], next: null };

/**
 * Lays the newly read beginning of the list over the shown one while the rest is still read.
 *
 * @param shown - Payments already loaded.
 * @param start - The beginning of the list as the API returns it now.
 * @returns The start followed by the shown payments behind it; only the start
 * when it shares no payment with the shown ones, because payments between the
 * two would be missing.
 */
function withStart(shown: ShownPayments, start: ShownPayments): ShownPayments {
  const fresh = new Set(start.payments.map((payment) => payment.id));
  const last = shown.payments.findLastIndex((payment) => fresh.has(payment.id));
  const later = last === -1 ? [] : shown.payments.slice(last + 1);
  return later.length === 0 ? start : { payments: [...start.payments, ...later], next: shown.next };
}

/**
 * Whether newly read payments go back as far as the visitor had loaded the list.
 *
 * @param payments - Payments read so far, newest first.
 * @param oldest - The last payment of the loaded list, or `null` when it had none.
 * @returns `true` once the payment itself or an older one was read.
 */
function reachesBackTo(payments: FondPayment[], oldest: FondPayment | null): boolean {
  return (
    oldest === null ||
    payments.some(
      (payment) =>
        payment.id === oldest.id || Date.parse(payment.paidAt) < Date.parse(oldest.paidAt),
    )
  );
}

/**
 * Read-only payment list of the public Fond.
 *
 * A new component rather than `WalletHistory`: that list reads the connected
 * member's wallet, opens `wallet/payment` details, and labels gifts, loans and
 * shops. The Fond list is public, has no payment detail route, and names the
 * counterparty (or **Private**). It reuses the same row shell, direction
 * icons, `formatBitcoin`, and formatForumTime as the wallet history. A stored
 * fiat figure uses `formatStoredFiat` so its decimal string is unchanged. The
 * rows carry no fee.
 *
 * New payments arrive over {@link useFondPaymentEvents}: everything the visitor
 * has loaded is read again at once, because a late payment may belong to any
 * page. While the api compares the list with its source a line says so, and a
 * comparison that failed offers a retry.
 *
 * A payment without a stored fiat figure shows the current spot in the visitor's
 * currency beside ₿, and ₿ alone only while there is no usable spot.
 *
 * @param props - The Fond handle from the validated summary, the spot, and the refresh around the list.
 * @param props.username - Fond handle whose payments are listed.
 * @param props.rateDay - Current spot, or `null` while there is none.
 * @param props.onRefresh - Reads what else changes with the payments; rejects when that fails.
 * @param props.onAsk - Reads the spot when the visitor asks for payments (**Show more**, **Try again**).
 * @param props.onPrice - Takes each price of 1 BTC the connection of the list brings.
 * @returns The payments section with loading, empty, error, rows, and paging.
 */
export function FondPaymentList({
  username,
  rateDay = null,
  onRefresh,
  onAsk,
  onPrice,
}: {
  username: string;
  rateDay?: FiatRateDay | null;
  onRefresh?: () => Promise<void>;
  onAsk?: () => void;
  onPrice?: (spot: FxSpot) => void;
}): ReactElement {
  const { t, locale } = useTranslations();
  const { numberFormat } = useNumberFormat();
  const { fiat } = useFiatPreference();
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [{ payments, next }, setShown] = useState<ShownPayments>(NO_PAYMENTS);
  const [attempt, setAttempt] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);
  // What the newest render shows or is about to show, for answers that arrive in between.
  const shown = useRef<ShownPayments>(NO_PAYMENTS);
  // The last payment the visitor has loaded: a new read goes back at least as far.
  const oldest = useRef<FondPayment | null>(null);
  // Reads of the list are numbered as they start; the list shows the newest that answered.
  const reads = useRef(0);
  const shownRead = useRef(0);
  const droppedReads = useRef(0);
  const newestRead = useRef<Promise<void>>(Promise.resolve());
  // The one next page that is on its way, 0 for none; a list with another cursor drops it.
  const nextPageReads = useRef(0);
  const nextPageRead = useRef(0);

  const show = useCallback((list: ShownPayments): void => {
    if (list.next !== shown.current.next) {
      nextPageRead.current = 0;
      setLoadingMore(false);
      setLoadMoreFailed(false);
    }
    shown.current = list;
    setShown(list);
  }, []);

  const readList = useCallback((): Promise<void> => {
    reads.current += 1;
    const read = reads.current;
    const run = async (): Promise<void> => {
      let payments: FondPayment[] = [];
      let before: string | null = null;
      try {
        for (;;) {
          const page: ShownPayments | null =
            before === null
              ? await fetchFondPayments(username)
              : await fetchFondPayments(username, before);
          if (read <= droppedReads.current || read < shownRead.current) {
            // A newer read shows its payments now, so its result is the one that counts.
            return reads.current === read ? undefined : newestRead.current;
          }
          if (page === null) {
            throw new FondPaymentsError(404);
          }
          payments = appendPayments(payments, page.payments);
          const list = { payments, next: page.next };
          const complete = page.next === null || reachesBackTo(payments, oldest.current);
          shownRead.current = read;
          show(complete ? list : withStart(shown.current, list));
          setStatus('ready');
          if (complete) {
            oldest.current = payments.at(-1) ?? null;
            return;
          }
          before = page.next;
        }
      } catch (error) {
        if (reads.current === read && read > droppedReads.current) {
          // No newer read is on its way that would end the loading line.
          setStatus((current) => (current === 'loading' ? 'error' : current));
        }
        throw error;
      }
    };
    newestRead.current = run();
    return newestRead.current;
  }, [show, username]);

  useEffect(() => {
    setStatus('loading');
    show(NO_PAYMENTS);
    oldest.current = null;
    // The error line is the whole answer to a first read that fails.
    readList().catch(() => undefined);
    return () => {
      // What is still on its way belongs to the list that is replaced.
      droppedReads.current = reads.current;
      nextPageRead.current = 0;
    };
  }, [attempt, readList, show]);

  const refresh = useCallback(async (): Promise<void> => {
    // Both start at once and neither waits for the other; one that fails makes the refresh fail.
    await Promise.all([readList(), onRefresh?.()]);
  }, [onRefresh, readList]);
  const { freshness, check } = useFondPaymentEvents(username, refresh, onPrice);

  const loadMore = (): void => {
    if (nextPageRead.current !== 0) {
      return;
    }
    onAsk?.();
    nextPageReads.current += 1;
    const read = nextPageReads.current;
    nextPageRead.current = read;
    setLoadMoreFailed(false);
    setLoadingMore(true);
    const fail = (): void => {
      nextPageRead.current = 0;
      setLoadingMore(false);
      setLoadMoreFailed(true);
    };
    const readPage = (): void => {
      const listReads = reads.current;
      fetchFondPayments(username, next).then(
        (page) => {
          if (nextPageRead.current !== read) {
            return;
          }
          if (page === null) {
            fail();
            return;
          }
          if (reads.current !== listReads) {
            // A change was reported meanwhile. It may belong to this page, and the read of the list
            // ends before this page, so the page is asked for again, also with the same cursor.
            readPage();
            return;
          }
          nextPageRead.current = 0;
          setLoadingMore(false);
          const payments = appendPayments(shown.current.payments, page.payments);
          // While a new read has shortened the list, the older payment stays the one to get back to.
          if (reachesBackTo(payments, oldest.current)) {
            oldest.current = payments.at(-1) ?? null;
          }
          show({ payments, next: page.next });
        },
        (error) => {
          if (nextPageRead.current !== read) {
            return;
          }
          if (error instanceof FondPaymentsError && error.status === 400) {
            setAttempt((n) => n + 1);
            return;
          }
          fail();
        },
      );
    };
    readPage();
  };

  let body: ReactElement;
  if (status === 'loading') {
    body = <p className="text-center text-sm text-app-muted">{t('forum.loading')}</p>;
  } else if (status === 'error') {
    body = (
      <div className="flex flex-col items-center gap-3">
        <p role="alert" className="text-center text-sm text-app-danger">
          {t('fond.paymentsError')}
        </p>
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            onAsk?.();
            setAttempt((n) => n + 1);
          }}
        >
          {t('view.retry')}
        </Button>
      </div>
    );
  } else {
    body = (
      <>
        {freshness === 'checking' ? (
          <p role="status" className="text-center text-sm text-app-muted">
            {t('fond.paymentsChecking')}
          </p>
        ) : null}
        {freshness === 'failed' ? (
          <div className="flex flex-col items-center gap-3">
            <p role="alert" className="text-center text-sm text-app-danger">
              {t('fond.paymentsCheckFailed')}
            </p>
            <Button type="button" variant="secondary" onClick={check}>
              {t('fond.paymentsCheckAgain')}
            </Button>
          </div>
        ) : null}
        {payments.length === 0 && next === null ? (
          <p className="text-center text-sm text-app-muted">{t('wallet.historyEmpty')}</p>
        ) : (
          <ul className="flex w-full flex-col gap-2">
            {payments.map((payment) => {
              const incoming = payment.direction === 'in';
              const Icon = incoming ? ArrowDownLeft : ArrowUpRight;
              const name = payment.counterparty?.name?.trim();
              const username = payment.counterparty?.username ?? '';
              const label =
                name !== undefined && name !== ''
                  ? name
                  : username !== ''
                    ? `@${username}`
                    : t('view.unnamed');
              const spotAmount = satsToFiatAmount(payment.amountSats, rateDay, fiat);
              const amountFiat =
                payment.storedFiat !== null
                  ? fiatSuffix(
                      formatStoredFiat(payment.storedFiat.amount, payment.storedFiat.currency),
                    )
                  : spotAmount !== null
                    ? fiatSuffix(formatFiatDisplay(spotAmount, fiat, numberFormat))
                    : null;
              const counterparty =
                payment.counterparty === null ? (
                  <span className="truncate text-sm text-app-muted">{t('fond.private')}</span>
                ) : (
                  <Link
                    href={`/members/${payment.counterparty.accountId}`}
                    className="truncate text-sm text-app-muted underline underline-offset-2"
                  >
                    {label}
                  </Link>
                );
              return (
                <li key={payment.id} className="w-full">
                  <div className="flex w-full items-center gap-3 rounded-2xl border border-app-border bg-app-card-muted px-4 py-3 text-app-fg">
                    <Icon
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0 self-start mt-0.5 text-app-muted"
                    />
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex items-baseline justify-between gap-x-3">
                        <span className="min-w-0 truncate text-sm font-medium">
                          {incoming ? t('wallet.received') : t('wallet.sent')}
                        </span>
                        <span className="shrink-0 text-sm tabular-nums lining-nums">
                          {incoming ? '+' : '−'}
                          {formatBitcoin(payment.amountSats, numberFormat)}
                          {amountFiat}
                        </span>
                      </div>
                      <div className="text-xs text-app-subtle">
                        <time dateTime={payment.paidAt}>
                          {formatForumTime(payment.paidAt, locale)}
                        </time>
                      </div>
                      {counterparty}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {loadMoreFailed ? (
          <div className="flex flex-col items-center gap-3">
            <p role="alert" className="text-center text-sm text-app-danger">
              {t('fond.paymentsError')}
            </p>
            <Button type="button" variant="secondary" disabled={loadingMore} onClick={loadMore}>
              {t('view.retry')}
            </Button>
          </div>
        ) : null}
        {loadMoreFailed || next === null ? null : (
          <Button type="button" variant="secondary" disabled={loadingMore} onClick={loadMore}>
            {t('shops.showMore')}
          </Button>
        )}
      </>
    );
  }

  return (
    <section
      aria-label={t('wallet.historyHeading')}
      className="flex w-full flex-col items-center gap-3"
    >
      <h2 className="text-center text-xs tracking-widest text-app-subtle uppercase">
        {t('wallet.historyHeading')}
      </h2>
      {body}
    </section>
  );
}

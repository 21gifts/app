'use client';

import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { useFiatPreference } from '@/components/FiatPreferenceProvider';
import { useTranslations } from '@/components/LocaleProvider';
import { useNumberFormat } from '@/components/NumberFormatProvider';
import { preferredFiatSuffix } from '@/components/PreferredFiatSuffix';
import { Button } from '@/components/ui';
import { useFondPaymentEvents } from '@/hooks/useFondPaymentEvents';
import { fetchFondPayments, FondPaymentsError } from '@/lib/api';
import type { FondPayment } from '@/lib/api-types';
import { formatForumTime } from '@/lib/forum-time';
import { formatBitcoin, formatStoredFiat, type FiatRateDay } from '@/lib/stats-money';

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
 * Puts a newly read first page over the shown list and keeps the later pages.
 *
 * @param shown - Payments already loaded.
 * @param page - The first page as the API returns it now.
 * @returns The page followed by the shown payments behind it; only the page
 * when it is the whole list or shares no payment with the shown ones, because
 * payments between the two would be missing.
 */
function withFirstPage(shown: ShownPayments, page: ShownPayments): ShownPayments {
  const fresh = new Set(page.payments.map((payment) => payment.id));
  const last = shown.payments.findLastIndex((payment) => fresh.has(payment.id));
  if (page.next === null || last === -1) {
    return page;
  }
  const later = shown.payments.slice(last + 1);
  return later.length === 0 ? page : { payments: [...page.payments, ...later], next: shown.next };
}

/**
 * Read-only payment list of the public Fond.
 *
 * A new component rather than `WalletHistory`: that list reads the connected
 * member's wallet, opens `wallet/payment` details, and labels gifts, loans and
 * shops. The Fond list is public, has no payment detail route, and names the
 * counterparty (or **Private**). It reuses the same row shell, direction
 * icons, `formatBitcoin` + `preferredFiatSuffix` amounts, and formatForumTime
 * as the wallet history. A stored fiat figure uses `formatStoredFiat` so its
 * decimal string is unchanged. The rows carry no fee.
 *
 * New payments arrive over {@link useFondPaymentEvents}: the first page is read
 * again at once and laid over the shown list. While the api compares the list
 * with its source a line says so, and a comparison that failed offers a retry.
 *
 * A payment without a stored fiat figure uses the rate of the page around the
 * list, so the list itself never asks for the price.
 *
 * @param props - The Fond handle from the validated summary, the page's rate, and the refresh around it.
 * @param props.username - Fond handle whose payments are listed.
 * @param props.rateDay - Current spot rate the page already shows its totals with, or `null`.
 * @param props.onRefresh - Reads what else changes with the payments; rejects when that fails.
 * @returns The payments section with loading, empty, error, rows, and paging.
 */
export function FondPaymentList({
  username,
  rateDay,
  onRefresh,
}: {
  username: string;
  rateDay: FiatRateDay | null;
  onRefresh?: () => Promise<void>;
}): ReactElement {
  const { t, locale } = useTranslations();
  const { numberFormat } = useNumberFormat();
  const { fiat } = useFiatPreference();
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [{ payments, next }, setShown] = useState<ShownPayments>(NO_PAYMENTS);
  const [attempt, setAttempt] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);
  const mounted = useRef(true);
  const busy = useRef(false);
  const generation = useRef(0);
  // Reads of the first page are numbered as they start; the list shows the newest that answered.
  const firstPageReads = useRef(0);
  const shownRead = useRef(0);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    generation.current += 1;
    busy.current = false;
    // Every read that started before this one belongs to the list that is replaced.
    shownRead.current = firstPageReads.current;
    firstPageReads.current += 1;
    const read = firstPageReads.current;
    setStatus('loading');
    setShown(NO_PAYMENTS);
    setLoadingMore(false);
    setLoadMoreFailed(false);
    void fetchFondPayments(username).then(
      (page) => {
        // A read that an event started later is newer than this one.
        if (cancelled || shownRead.current > read) {
          return;
        }
        if (page !== null) {
          shownRead.current = read;
          setShown(page);
          setStatus('ready');
        } else if (firstPageReads.current === read) {
          setStatus('error');
        }
      },
      () => {
        if (cancelled || firstPageReads.current !== read) {
          return;
        }
        setStatus('error');
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt, username]);

  const refresh = useCallback(async (): Promise<void> => {
    firstPageReads.current += 1;
    const read = firstPageReads.current;
    try {
      const [page] = await Promise.all([fetchFondPayments(username), onRefresh?.()]);
      if (page === null) {
        throw new FondPaymentsError(404);
      }
      // Only a newer answer replaces this one; a newer read still on its way does not hold it back.
      if (mounted.current && shownRead.current < read) {
        shownRead.current = read;
        setShown((shown) => withFirstPage(shown, page));
        setStatus('ready');
      }
    } catch (error) {
      if (mounted.current && firstPageReads.current === read) {
        // This read replaced the first one, so nobody else ends the loading line.
        setStatus((current) => (current === 'loading' ? 'error' : current));
      }
      throw error;
    }
  }, [onRefresh, username]);
  const { freshness, check } = useFondPaymentEvents(username, refresh);

  const loadMore = (): void => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    const requestGeneration = generation.current;
    setLoadMoreFailed(false);
    setLoadingMore(true);
    void fetchFondPayments(username, next).then(
      (page) => {
        if (!mounted.current || generation.current !== requestGeneration) {
          return;
        }
        busy.current = false;
        setLoadingMore(false);
        if (page === null) {
          setLoadMoreFailed(true);
          return;
        }
        setLoadMoreFailed(false);
        // An event may have replaced the list meanwhile; this page then no longer follows it.
        setShown((shown) =>
          shown.next === next
            ? { payments: appendPayments(shown.payments, page.payments), next: page.next }
            : shown,
        );
      },
      (error) => {
        if (!mounted.current || generation.current !== requestGeneration) {
          return;
        }
        busy.current = false;
        setLoadingMore(false);
        if (error instanceof FondPaymentsError && error.status === 400) {
          setStatus('loading');
          setShown(NO_PAYMENTS);
          setLoadMoreFailed(false);
          setAttempt((n) => n + 1);
          return;
        }
        setLoadMoreFailed(true);
      },
    );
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
              const storedFiatText =
                payment.storedFiat === null
                  ? null
                  : formatStoredFiat(payment.storedFiat.amount, payment.storedFiat.currency);
              const amountFiat =
                storedFiatText === null
                  ? preferredFiatSuffix(payment.amountSats, rateDay, fiat, numberFormat)
                  : fiatSuffix(storedFiatText);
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

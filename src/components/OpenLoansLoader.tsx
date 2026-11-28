'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactElement } from 'react';
import { useFiatPreference } from '@/components/FiatPreferenceProvider';
import { useTranslations } from '@/components/LocaleProvider';
import { useNumberFormat } from '@/components/NumberFormatProvider';
import { preferredFiatSuffix } from '@/components/PreferredFiatSuffix';
import { Button, Card } from '@/components/ui';
import { useActiveSession } from '@/hooks/useActiveSession';
import { useSpotRate } from '@/hooks/useSpotRate';
import { fetchOpenLoans } from '@/lib/api';
import type { OpenLoan } from '@/lib/api-types';
import { formatDefinedGoalAmount } from '@/lib/forum-goal';
import type { NumberFormatStyle } from '@/lib/number-format';
import { openLoanSats, sortOpenLoans } from '@/lib/open-loans';
import { formatBitcoin, type FiatCode, type FiatRateDay } from '@/lib/stats-money';

/**
 * The open amount of one loan in its own currency, with the other unit beside it.
 *
 * A bitcoin loan shows ₿ with the visitor's preferred fiat at the current
 * spot. A fiat loan shows the api's stored figure as it is, with its bitcoin
 * worth at the current spot. The spot is read for display only.
 *
 * @param props - The loan, the spot, the visitor's fiat, and the grouping style.
 * @returns The amount line.
 */
function OpenLoanAmount({
  loan,
  rateDay,
  fiat,
  numberFormat,
}: {
  loan: OpenLoan;
  rateDay: FiatRateDay | null;
  fiat: FiatCode;
  numberFormat: NumberFormatStyle;
}): ReactElement {
  if (loan.currency === 'BTC') {
    return (
      <>
        <span>{formatBitcoin(loan.outstanding, numberFormat)}</span>
        {preferredFiatSuffix(loan.outstanding, rateDay, fiat, numberFormat)}
      </>
    );
  }
  const sats = openLoanSats(loan, rateDay);
  return (
    <>
      <span>{formatDefinedGoalAmount(loan.outstanding, loan.currency, numberFormat)}</span>
      {sats === null ? null : (
        <>
          <span aria-hidden="true"> · </span>
          <span>{formatBitcoin(sats, numberFormat)}</span>
        </>
      )}
    </>
  );
}

/**
 * Client loader for the public `/loans` page.
 *
 * Fetches the open loans from the same-origin `GET /loans/open` proxy and
 * shows loading, an error with **Try again**, the empty sentence, or the list.
 * The list is ordered by {@link sortOpenLoans}: overdue first, then the
 * largest current worth. Each row shows the member's name, the open amount in
 * the loan currency ({@link OpenLoanAmount}), whether it is overdue, and a link
 * to the loan's post. With a usable session the name links to the member
 * profile, as quoted notes do; signed out it is plain text, because member
 * profiles need a login.
 *
 * A new component rather than `LoansCard` or `LoanRepayScreen`, which show the
 * signed-in member's own loans from `GET /me/loans` with repayment actions,
 * and rather than `FondSummaryLoader`, which shows the Fond's totals.
 *
 * @returns Loading, error, empty, or the list card.
 */
export function OpenLoansLoader(): ReactElement {
  const { t } = useTranslations();
  const { numberFormat } = useNumberFormat();
  const { fiat } = useFiatPreference();
  const rateDay = useSpotRate();
  const session = useActiveSession();
  const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading');
  const [loans, setLoans] = useState<OpenLoan[]>([]);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');

    void (async () => {
      try {
        const next = await fetchOpenLoans();
        if (cancelled) {
          return;
        }
        setLoans(next);
        setStatus('ready');
      } catch {
        if (!cancelled) {
          setStatus('error');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const heading = (
    <h1 className="text-center text-2xl font-semibold tracking-tight text-app-fg sm:text-3xl">
      {t('openLoans.title')}
    </h1>
  );

  if (status === 'loading') {
    return (
      <Card maxWidth="xl" surface={false}>
        {heading}
        <p className="text-center text-sm text-app-muted">{t('forum.loading')}</p>
      </Card>
    );
  }

  if (status === 'error') {
    return (
      <Card maxWidth="xl" surface={false}>
        {heading}
        <div className="flex flex-col items-center gap-4">
          <p role="alert" className="text-center text-sm text-app-danger">
            {t('openLoans.error')}
          </p>
          <Button
            type="button"
            onClick={() => {
              setAttempt((n) => n + 1);
            }}
          >
            {t('view.retry')}
          </Button>
        </div>
      </Card>
    );
  }

  if (loans.length === 0) {
    return (
      <Card maxWidth="xl" surface={false}>
        {heading}
        <p className="text-center text-sm text-app-muted">{t('openLoans.empty')}</p>
      </Card>
    );
  }

  const sorted = sortOpenLoans(loans, rateDay);

  return (
    <Card maxWidth="xl" surface={false}>
      {heading}
      <p className="text-center text-sm text-app-muted">{t('openLoans.intro')}</p>
      <ul
        aria-label={t('openLoans.title')}
        className="flex w-full flex-col divide-y divide-app-border"
      >
        {sorted.map((loan) => {
          const name = loan.name.trim() === '' ? '—' : loan.name;
          return (
            <li key={loan.messageId} className="flex min-w-0 items-start gap-3 py-3">
              <div className="min-w-0 flex-1">
                {session !== null ? (
                  <Link
                    href={`/members/${encodeURIComponent(loan.accountId)}`}
                    className="block truncate text-sm font-medium text-app-fg underline underline-offset-2"
                  >
                    {name}
                  </Link>
                ) : (
                  <span className="block truncate text-sm font-medium text-app-fg">{name}</span>
                )}
                <Link
                  href={`/messages/${encodeURIComponent(loan.messageId)}`}
                  className="mt-1 inline-block text-xs text-app-muted underline underline-offset-2"
                >
                  {t('openLoans.post')}
                </Link>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-sm font-semibold tabular-nums lining-nums text-app-fg">
                  <OpenLoanAmount
                    loan={loan}
                    rateDay={rateDay}
                    fiat={fiat}
                    numberFormat={numberFormat}
                  />
                </p>
                <p
                  className={
                    loan.overdue
                      ? 'mt-1 text-xs font-medium text-app-danger'
                      : 'mt-1 text-xs text-app-muted'
                  }
                >
                  {t(loan.overdue ? 'openLoans.overdue' : 'openLoans.onSchedule')}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

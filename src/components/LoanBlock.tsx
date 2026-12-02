'use client';

import { CircleCheck, HandCoins } from 'lucide-react';
import Link from 'next/link';
import { type ReactElement, type ReactNode } from 'react';
import { useTranslations } from '@/components/LocaleProvider';
import { Button } from '@/components/ui';
import type { RepaymentLedger } from '@/lib/api';
import { creditSmallestUnits } from '@/lib/credit-plan';
import { validatedRepaymentPayment } from '@/lib/loan-repay';

type LoanBlockState = 'collecting' | 'funded' | 'repaying' | 'repaid';

function loanBlockState(funded: boolean, ledger: RepaymentLedger | null): LoanBlockState {
  if (!funded) {
    return 'collecting';
  }
  // Without a plan (no 21.gifts giver) nothing is repaid, so the loan stays plainly funded.
  if (ledger === null || ledger.fundedAt === null || ledger.repayments.length === 0) {
    return 'funded';
  }
  return ledger.repayments.every((row) => row.status === 'paid') ? 'repaid' : 'repaying';
}

function paidBackPercent(ledger: RepaymentLedger): number {
  const fiat = ledger.currency !== 'BTC';
  let paid = 0n;
  let total = 0n;
  for (const row of ledger.repayments) {
    const value = fiat
      ? creditSmallestUnits(row.amount ?? '', false)
      : row.sats === null
        ? null
        : BigInt(row.sats);
    if (value === null || value <= 0n) {
      continue;
    }
    total += value;
    if (row.status === 'paid') {
      paid += value;
    } else {
      const payment = validatedRepaymentPayment(row);
      paid += (fiat ? payment.amount : payment.sats) ?? 0n;
    }
  }
  return total <= 0n ? 0 : Math.min(100, Number((paid * 100n) / total));
}

/**
 * Loan block of a posted loan note: what is asked, how far it is, and the
 * **Lend** action while it collects.
 *
 * Collecting and funded follow the api (`forumAskFunded`): a bitcoin loan is
 * funded once its collected sats reach the asked sats, a fiat loan once the
 * collected amount in its own currency reaches the asked amount, like its
 * percent label. The paid-back share includes `paidSats` and
 * `paidAmount` from partial rows. It and **Paid back** need the public ledger
 * with its funding date, which only the open note passes;
 * without it a full loan reads **Fully funded**.
 *
 * @param props - `messageId` (loan note id); `ask` (ask amount markup: defined
 *   fiat, bitcoin, visitor fiat); `collected` and `goal` (amounts with their
 *   fiat for the status line); `percent` (collected percent for the label,
 *   uncapped); `funded` (the ask reached its goal in the unit it was defined in);
 *   `ledger` (public ledger, or `null` when it is not loaded here);
 *   `goalClosedAt` (the message's authoritative close time, which hides
 *   giving before a ledger is loaded);
 *   `ledgerLink` (show the **Repayment list** link on feed and profile cards);
 *   `onLend` (opens the money reaction; omitted when the viewer cannot lend);
 *   `lendBlocked` (the borrower cannot receive yet: **Lend** shows disabled).
 * @returns The block.
 */
export function LoanBlock({
  messageId,
  ask,
  collected,
  goal,
  percent,
  funded,
  ledger,
  goalClosedAt,
  ledgerLink,
  onLend,
  lendBlocked = false,
}: {
  messageId: string;
  ask: ReactNode;
  collected: string;
  goal: string;
  percent: number;
  funded: boolean;
  ledger: RepaymentLedger | null;
  goalClosedAt?: string | undefined;
  ledgerLink: boolean;
  onLend?: (() => void) | undefined;
  lendBlocked?: boolean | undefined;
}): ReactElement {
  const { t } = useTranslations();
  const state = loanBlockState(funded, ledger);
  const paidShown = state === 'repaying' || state === 'repaid';
  const paid =
    ledger === null || !paidShown ? 0 : state === 'repaid' ? 100 : paidBackPercent(ledger);
  // A loan still collecting never reads 100% and a funded one never less, even when an older
  // api closes funding on other figures than the percent shows.
  const shownPercent = state === 'collecting' ? Math.min(99, percent) : Math.max(100, percent);
  const barPercent = paidShown ? paid : Math.min(100, Math.max(0, shownPercent));
  const closed =
    goalClosedAt !== undefined || (ledger?.closedAt !== null && ledger?.closedAt !== undefined);
  const canLend = state === 'collecting' && !closed && onLend !== undefined;
  const showLend = canLend || (state === 'collecting' && !closed && lendBlocked);
  return (
    <section
      data-loan-block={state}
      aria-label={t('forum.loan.title')}
      className="mt-3 flex flex-col gap-1.5"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="flex items-center gap-1.5 text-xs font-medium text-app-muted">
          <HandCoins aria-hidden="true" className="h-3.5 w-3.5 shrink-0 self-center" />
          {t('forum.loan.title')}
        </h3>
        <p className="text-right text-sm font-semibold tabular-nums lining-nums text-app-fg">
          {ask}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <svg
          viewBox="0 0 100 8"
          preserveAspectRatio="none"
          role="img"
          aria-label={
            paidShown
              ? t('forum.loan.paidBarAria', { percent: String(paid) })
              : t('forum.goalBarAria', { percent: String(shownPercent) })
          }
          className="h-2 min-w-0 flex-1"
        >
          <rect x="0" y="0" width="100" height="8" rx="4" className="fill-app-border" />
          {barPercent > 0 ? (
            <rect
              x="0"
              y="0"
              width={barPercent}
              height="8"
              rx="4"
              className={paidShown ? 'fill-app-success' : 'fill-app-accent'}
            />
          ) : null}
        </svg>
        <span className="shrink-0 tabular-nums text-xs text-app-muted">
          {t('forum.goalPercent', { percent: String(paidShown ? paid : shownPercent) })}
        </span>
      </div>
      {state === 'collecting' ? (
        <p className="text-sm tabular-nums lining-nums text-app-fg">
          <span className="font-medium">{collected}</span>{' '}
          <span className="text-app-muted">{t('forum.loan.lentOf', { goal })}</span>
        </p>
      ) : (
        <p
          className={`flex items-center gap-1.5 text-sm font-medium ${
            state === 'repaid' ? 'text-app-success' : 'text-app-fg'
          }`}
        >
          {state === 'repaid' ? (
            <CircleCheck aria-hidden="true" className="h-4 w-4 shrink-0" />
          ) : null}
          {t(
            state === 'repaid'
              ? 'forum.loan.repaid'
              : state === 'repaying'
                ? 'forum.loan.fundedRepaying'
                : 'forum.loan.funded',
          )}
        </p>
      )}
      {showLend || ledgerLink ? (
        <div className="mt-1 flex items-center justify-between gap-3">
          {ledgerLink ? (
            <Link
              href={`/messages/${encodeURIComponent(messageId)}/repayment-list`}
              onClick={(event) => {
                event.stopPropagation();
              }}
              className="text-xs font-medium text-app-fg underline decoration-app-border underline-offset-2"
            >
              {t('forum.creditList')}
            </Link>
          ) : (
            <span />
          )}
          {canLend ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon={<HandCoins aria-hidden="true" className="h-4 w-4" />}
              onClick={(event) => {
                event.stopPropagation();
                onLend();
              }}
            >
              {t('forum.loan.lend')}
            </Button>
          ) : showLend ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled
              icon={<HandCoins aria-hidden="true" className="h-4 w-4" />}
            >
              {t('forum.loan.lend')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

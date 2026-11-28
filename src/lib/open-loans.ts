import type { OpenLoan } from '@/lib/api-types';
import { scaleDecimalTo8 } from '@/lib/forum-goal';
import { parseAmountDraft, type FiatRateDay } from '@/lib/stats-money';

/**
 * What one open loan is worth in bitcoin right now.
 *
 * A bitcoin loan is its `outstanding` sats. A fiat loan turns its stored
 * amount into sats at the current spot of the loan currency. That figure is
 * shown and sorted by only; it is never written onto the loan.
 *
 * @param loan - One row of `GET /loans/open`.
 * @param rateDay - Current spot rate, or `null`.
 * @returns Whole sats, or `null` for a fiat loan while its currency has no rate.
 */
export function openLoanSats(loan: OpenLoan, rateDay: FiatRateDay | null): number | null {
  if (loan.currency === 'BTC') {
    return loan.outstanding;
  }
  const parsed = parseAmountDraft('fiat', loan.outstanding, rateDay, loan.currency);
  return parsed.kind === 'sats' ? parsed.sats : null;
}

/**
 * Compares two strings by code unit, so the order is the same in every locale.
 *
 * @param left - First string.
 * @param right - Second string.
 * @returns Negative, zero, or positive like `Array.prototype.sort` expects.
 */
function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/**
 * Orders open loans for the public `/loans` list.
 *
 * 1. Overdue loans first: they are the ones lenders and moderators look for.
 * 2. Then the largest current worth in bitcoin ({@link openLoanSats}), so loans
 *    in different currencies compare on one scale.
 * 3. A fiat loan whose currency has no rate yet follows the loans with a known
 *    worth, by currency code and then by its exact stored amount, largest first.
 * 4. Ties keep a stable order by name, then by loan id.
 *
 * @param loans - Rows of `GET /loans/open`.
 * @param rateDay - Current spot rate, or `null`.
 * @returns A new, sorted array.
 */
export function sortOpenLoans(loans: readonly OpenLoan[], rateDay: FiatRateDay | null): OpenLoan[] {
  const rows = loans.map((loan) => ({ loan, sats: openLoanSats(loan, rateDay) }));
  rows.sort((left, right) => {
    if (left.loan.overdue !== right.loan.overdue) {
      return left.loan.overdue ? -1 : 1;
    }
    if (left.sats !== null && right.sats !== null && left.sats !== right.sats) {
      return right.sats - left.sats;
    }
    if (left.sats === null && right.sats !== null) {
      return 1;
    }
    if (left.sats !== null && right.sats === null) {
      return -1;
    }
    if (left.sats === null && right.sats === null) {
      const byCode = compareText(left.loan.currency, right.loan.currency);
      if (byCode !== 0) {
        return byCode;
      }
      // Both are fiat rows here (a bitcoin row always has sats); the schema only
      // admits decimal strings, so the scaled amount is never null.
      const leftAmount = scaleDecimalTo8(String(left.loan.outstanding))!;
      const rightAmount = scaleDecimalTo8(String(right.loan.outstanding))!;
      if (leftAmount !== rightAmount) {
        return leftAmount > rightAmount ? -1 : 1;
      }
    }
    return (
      compareText(left.loan.name, right.loan.name) ||
      compareText(left.loan.messageId, right.loan.messageId)
    );
  });
  return rows.map((row) => row.loan);
}

import { describe, expect, it } from 'vitest';
import type { OpenLoan } from '@/lib/api-types';
import { openLoanSats, sortOpenLoans } from '@/lib/open-loans';
import { spotRateDay, type FiatRateDay } from '@/lib/stats-money';

/** 1 BTC is $100'000 and ₱5'600'000; CHF and EUR have no price. */
const SPOT = spotRateDay({ USD: '100000.00', PHP: '5600000.00' }) as FiatRateDay;

/**
 * Builds a bitcoin row.
 *
 * @param id - Loan id and name suffix.
 * @param sats - Outstanding sats.
 * @param overdue - Whether the loan is overdue.
 * @param name - Member name.
 * @returns The row.
 */
function btc(id: string, sats: number, overdue: boolean, name = id): OpenLoan {
  return {
    messageId: id,
    accountId: `acc-${id}`,
    name,
    currency: 'BTC',
    outstanding: sats,
    overdue,
  };
}

/**
 * Builds a fiat row.
 *
 * @param id - Loan id and name suffix.
 * @param currency - Loan currency.
 * @param amount - Outstanding decimal string.
 * @param overdue - Whether the loan is overdue.
 * @param name - Member name.
 * @returns The row.
 */
function fiat(
  id: string,
  currency: 'USD' | 'CHF' | 'EUR' | 'PHP',
  amount: string,
  overdue: boolean,
  name = id,
): OpenLoan {
  return {
    messageId: id,
    accountId: `acc-${id}`,
    name,
    currency,
    outstanding: amount,
    overdue,
  };
}

/**
 * Ids of rows in order.
 *
 * @param loans - Sorted rows.
 * @returns Their message ids.
 */
function ids(loans: readonly OpenLoan[]): string[] {
  return loans.map((loan) => loan.messageId);
}

describe('openLoanSats', () => {
  it('is the outstanding sats of a bitcoin loan, with or without a spot', () => {
    expect(openLoanSats(btc('a', 9000, false), null)).toBe(9000);
    expect(openLoanSats(btc('a', 9000, false), SPOT)).toBe(9000);
  });

  it('turns a fiat loan into sats at the spot of its own currency', () => {
    expect(openLoanSats(fiat('b', 'USD', '12.50', false), SPOT)).toBe(12_500);
    expect(openLoanSats(fiat('m', 'PHP', '1500.00', true), SPOT)).toBe(26_786);
  });

  it('is null for a fiat loan whose currency has no rate', () => {
    expect(openLoanSats(fiat('c', 'CHF', '10.00', false), SPOT)).toBeNull();
    expect(openLoanSats(fiat('b', 'USD', '12.50', false), null)).toBeNull();
  });
});

describe('sortOpenLoans', () => {
  it('puts overdue loans first, then the largest worth in bitcoin', () => {
    const loans = [
      btc('ana', 9000, true),
      fiat('ben', 'USD', '12.50', false),
      fiat('maria', 'PHP', '1500.00', true),
      btc('jose', 42_000, false),
    ];
    expect(ids(sortOpenLoans(loans, SPOT))).toEqual(['maria', 'ana', 'jose', 'ben']);
  });

  it('does not change the input', () => {
    const loans = [btc('a', 1, false), btc('b', 2, true)];
    sortOpenLoans(loans, null);
    expect(ids(loans)).toEqual(['a', 'b']);
  });

  it('puts a fiat loan without a rate after the loans with a known worth', () => {
    const loans = [fiat('chf', 'CHF', '999.00', false), btc('small', 1, false)];
    expect(ids(sortOpenLoans(loans, SPOT))).toEqual(['small', 'chf']);
    expect(ids(sortOpenLoans([...loans].reverse(), SPOT))).toEqual(['small', 'chf']);
  });

  it('orders loans without a rate by currency code, then by the exact amount, largest first', () => {
    const loans = [
      fiat('usd-small', 'USD', '1.5', false),
      fiat('chf', 'CHF', '1.00', false),
      fiat('usd-big', 'USD', '1.50000001', false),
    ];
    expect(ids(sortOpenLoans(loans, null))).toEqual(['chf', 'usd-big', 'usd-small']);
    expect(ids(sortOpenLoans([...loans].reverse(), null))).toEqual(['chf', 'usd-big', 'usd-small']);
  });

  it('breaks ties by name, then by loan id', () => {
    const loans = [
      btc('z', 100, false, 'Bea'),
      btc('y', 100, false, 'Abe'),
      btc('x', 100, false, 'Abe'),
      fiat('w', 'EUR', '5.00', false, 'Cid'),
      fiat('v', 'EUR', '5.00', false, 'Cid'),
    ];
    expect(ids(sortOpenLoans(loans, null))).toEqual(['x', 'y', 'z', 'v', 'w']);
    expect(ids(sortOpenLoans([...loans].reverse(), null))).toEqual(['x', 'y', 'z', 'v', 'w']);
  });
});

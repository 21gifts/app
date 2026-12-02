import { separatorsFor, type NumberFormatStyle } from '@/lib/number-format';
import { fiatPrefix, parseAmountDraft, type FiatCode, type FiatRateDay } from '@/lib/stats-money';

/** Maximum whole-sat ask a member may set on a top-level note. */
export const FORUM_GOAL_SATS_MAX = 10_000_000;

/**
 * Parse a composer Ask draft into a whole-sat goal.
 *
 * Empty, non-digits, zero, or values above {@link FORUM_GOAL_SATS_MAX} are
 * not a goal.
 *
 * @param raw - Field value.
 * @returns Whole sats in 1..{@link FORUM_GOAL_SATS_MAX}, or `null`.
 */
export function parseForumAskAmount(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === '' || !/^\d+$/.test(trimmed)) {
    return null;
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > FORUM_GOAL_SATS_MAX) {
    return null;
  }
  return parsed;
}

/**
 * Integer percent for a forum goal label. Uncapped (110, 250, …).
 *
 * Uses `Math.floor((sats * 100) / goalSats)` when `goalSats` is a positive
 * finite number. Returns 0 when the goal is missing, not finite, or `<= 0`.
 * Negative or non-finite collected sats count as 0 (no negative percent).
 *
 * @param sats - Collected sats on the note.
 * @param goalSats - Whole-sat goal; not positive → 0.
 * @returns Floored percent for the label.
 */
export function forumGoalPercent(sats: number, goalSats: number): number {
  if (!Number.isFinite(goalSats) || goalSats <= 0) {
    return 0;
  }
  const collected = Number.isFinite(sats) && sats > 0 ? sats : 0;
  return Math.floor((collected * 100) / goalSats);
}

const COLLECTED_FIAT_RE = /^\d+\.\d{2}$/;
const GOAL_AMOUNT_RE = /^\d+(\.\d{1,8})?$/;
const SCALE_8 = 100000000n;
/** One cent at 8 decimal places, and half of it, for rounding a goal to cents. */
const CENT_8 = 1000000n;
const CENT_HALF_8 = 500000n;

/**
 * Scale a decimal string to 8 fraction digits as a BigInt.
 * Integer part times 10^8 plus the fraction padded right with zeros, so a
 * bitcoin amount (`0.00238093`) becomes its exact sats (`238093n`).
 *
 * @param raw - Digits with an optional fraction of 1–8 places.
 * @returns Scaled integer, or `null` when `raw` is not that shape.
 */
export function scaleDecimalTo8(raw: string): bigint | null {
  if (!GOAL_AMOUNT_RE.test(raw)) {
    return null;
  }
  const dot = raw.indexOf('.');
  const whole = dot === -1 ? raw : raw.slice(0, dot);
  const frac = (dot === -1 ? '' : raw.slice(dot + 1)).padEnd(8, '0');
  return BigInt(whole) * SCALE_8 + BigInt(frac);
}

/**
 * Integer percent for a fiat Ask. Uncapped (110, 250, …).
 *
 * Scales both strings to 8 decimal places with BigInt (no IEEE float).
 * Unusable collected (`null`, `undefined`, or not two decimals) is 0.
 * Unusable `goalAmount` or a zero scaled goal is 0. The quotient is the
 * BigInt floor; `Number` only when that floor is a safe integer.
 *
 * @param collected - Payment snapshot for the definition code (`"5.06"`).
 * @param goalAmount - Defined amount string (`"200"` / `"10.125"`).
 * @returns Floored percent for the label.
 */
export function forumFiatGoalPercent(
  collected: string | null | undefined,
  goalAmount: string,
): number {
  if (collected === null || collected === undefined || !COLLECTED_FIAT_RE.test(collected)) {
    return 0;
  }
  const collectedScaled = scaleDecimalTo8(collected);
  const goalScaled = scaleDecimalTo8(goalAmount);
  if (collectedScaled === null || goalScaled === null || goalScaled <= 0n) {
    return 0;
  }
  const quotient = (collectedScaled * 100n) / goalScaled;
  if (quotient > BigInt(Number.MAX_SAFE_INTEGER)) {
    return Number.MAX_SAFE_INTEGER;
  }
  return Number(quotient);
}

/** Collected and asked amounts of a top-level note, as the api sends them. */
export interface ForumAskProgress {
  sats: number;
  goalSats: number;
  goalCurrency?: string | undefined;
  goalAmount?: string | undefined;
  amountUsd?: string | null | undefined;
  amountChf?: string | null | undefined;
  amountEur?: string | null | undefined;
  amountPhp?: string | null | undefined;
}

const COLLECTED_BY_CODE = {
  USD: 'amountUsd',
  CHF: 'amountChf',
  EUR: 'amountEur',
  PHP: 'amountPhp',
} as const;

/**
 * Integer percent of a note's Ask, in the unit it was defined in. Uncapped.
 *
 * A fiat Ask (USD, CHF, EUR, or PHP with a usable `goalAmount`) uses
 * {@link forumFiatGoalPercent} of the payment snapshot in that code; every
 * other Ask uses {@link forumGoalPercent} of the sats.
 *
 * @param note - Collected sats, goal, definition, and payment snapshots.
 * @returns Floored percent for the label and the bar. Whether a loan is funded is
 *   {@link forumAskFunded}, not this percent.
 */
export function forumAskPercent(note: ForumAskProgress): number {
  const code = note.goalCurrency;
  if (
    (code === 'USD' || code === 'CHF' || code === 'EUR' || code === 'PHP') &&
    typeof note.goalAmount === 'string' &&
    GOAL_AMOUNT_RE.test(note.goalAmount)
  ) {
    return forumFiatGoalPercent(note[COLLECTED_BY_CODE[code]], note.goalAmount);
  }
  return forumGoalPercent(note.sats, note.goalSats);
}

/**
 * Whether a note's Ask has reached its goal, in the unit it was defined in.
 *
 * A fiat Ask (USD, CHF, EUR, or PHP with a usable `goalAmount`) is reached when
 * the payment snapshot in that code is at least the defined amount rounded to
 * cents, like the api's `ROUND(goal_amount, 2)`: a half cent rounds up (half
 * away from zero, as Postgres rounds numeric), so `20.124` is `20.12` and
 * `20.125` is `20.13`. The comparison is exact in BigInt cents. A goal that
 * rounds to `0.00` is never reached. The sats do not decide it: a fiat
 * loan whose bitcoin passed `goalSats` while its currency is still short is not
 * funded, and one whose currency reached the goal is funded even with fewer
 * sats. A missing or unusable snapshot is not reached. Every other Ask is
 * reached when `sats >= goalSats` with a positive finite goal. This is the same
 * rule the api uses to set a loan's `fundedAt` (21gifts/api#632). Use it only
 * where no `fundedAt` is sent (forum notes); a `MyLoan` from `GET /me/loans`
 * carries the api's `fundedAt`, which wins.
 *
 * @param note - Collected sats, goal, definition, and payment snapshots.
 * @returns True once the goal is reached.
 */
export function forumAskFunded(note: ForumAskProgress): boolean {
  const code = note.goalCurrency;
  if (
    (code === 'USD' || code === 'CHF' || code === 'EUR' || code === 'PHP') &&
    typeof note.goalAmount === 'string' &&
    GOAL_AMOUNT_RE.test(note.goalAmount)
  ) {
    const collected = note[COLLECTED_BY_CODE[code]];
    if (collected === null || collected === undefined || !COLLECTED_FIAT_RE.test(collected)) {
      return false;
    }
    // Both strings match GOAL_AMOUNT_RE here, so neither scale is null. The collected
    // snapshot has exactly two decimals, so its division to cents is exact; the goal
    // rounds half up to cents like the api's ROUND(goal_amount, 2) (never negative).
    const goalCents = (scaleDecimalTo8(note.goalAmount)! + CENT_HALF_8) / CENT_8;
    const collectedCents = scaleDecimalTo8(collected)! / CENT_8;
    return goalCents > 0n && collectedCents >= goalCents;
  }
  return (
    Number.isFinite(note.goalSats) &&
    note.goalSats > 0 &&
    Number.isFinite(note.sats) &&
    note.sats >= note.goalSats
  );
}

function groupIntegerDigits(digits: string, grouping: string): string {
  const parts: string[] = [];
  let remaining = digits;
  while (remaining.length > 3) {
    parts.unshift(remaining.slice(-3));
    remaining = remaining.slice(0, -3);
  }
  parts.unshift(remaining);
  return parts.join(grouping);
}

/**
 * Format a typed or stored Ask definition amount for the goal line.
 *
 * Prefix is `$` for USD and `₱` for PHP, tight against the amount. CHF and
 * EUR keep `CODE `. At most two fraction digits in the string (including a
 * hanging `.` or `,`) pad to two; more than two keep every digit with no
 * rounding. A single comma is the decimal mark.
 * Grouping comes from {@link separatorsFor}, not `Number` and not the
 * two-decimal fiat display helper. Unusable input is `''` so the caller can omit
 * the defined-fiat part.
 *
 * @param amount - Typed or stored amount (`"200"` / `"10,125"`).
 * @param code - Definition fiat.
 * @param style - Visitor grouping style.
 * @returns Prefixed display string, or `''`.
 */
export function formatDefinedGoalAmount(
  amount: string,
  code: FiatCode,
  style: NumberFormatStyle,
): string {
  const trimmed = amount.trim();
  if (trimmed === '') {
    return '';
  }
  const comma = trimmed.indexOf(',');
  const dot = trimmed.indexOf('.');
  if (comma !== -1 && dot !== -1) {
    return '';
  }
  const normalized =
    comma === -1 ? trimmed : `${trimmed.slice(0, comma)}.${trimmed.slice(comma + 1)}`;
  if (!/^\d+(\.\d*)?$/.test(normalized)) {
    return '';
  }
  const sep = normalized.indexOf('.');
  const whole = sep === -1 ? normalized : normalized.slice(0, sep);
  const fraction = sep === -1 ? '' : normalized.slice(sep + 1);
  const displayFraction = fraction.length <= 2 ? fraction.padEnd(2, '0') : fraction;
  const { grouping, decimal } = separatorsFor(style);
  const prefix = fiatPrefix(code);
  return `${prefix}${groupIntegerDigits(whole, grouping)}${decimal}${displayFraction}`;
}

/**
 * Parse an Ask draft in the active typing unit.
 *
 * Bitcoin keeps {@link parseForumAskAmount}. Fiat converts with
 * {@link parseAmountDraft} and then the same 1..{@link FORUM_GOAL_SATS_MAX}
 * range.
 *
 * @param raw - Field value.
 * @param unit - `btc` or `fiat`.
 * @param day - Spot rate for fiat, or `null`.
 * @param code - Preferred fiat.
 * @returns Whole sats in range, or `null`.
 */
export function parseForumAskAmountInUnit(
  raw: string,
  unit: 'btc' | 'fiat',
  day: FiatRateDay | null,
  code: FiatCode,
): number | null {
  if (unit === 'btc') {
    return parseForumAskAmount(raw);
  }
  const parsed = parseAmountDraft('fiat', raw, day, code);
  if (parsed.kind !== 'sats' || !Number.isSafeInteger(parsed.sats)) {
    return null;
  }
  if (parsed.sats < 1 || parsed.sats > FORUM_GOAL_SATS_MAX) {
    return null;
  }
  return parsed.sats;
}

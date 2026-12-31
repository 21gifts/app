/**
 * Account roles in rank order: basis, verified, director, moderator, fond,
 * software_developer, initiator, founder.
 *
 * Numeric ranks: basis 0, verified 1, director 2, moderator 3, fond 4,
 * software_developer 5, initiator 6, founder 7 (the same ranks as the api).
 * Every viewer permission check, including the daily payout roster in
 * {@link canEditDailyPayoutRoster}, is a {@link roleAtLeast} minimum; an
 * equality test on the viewer's role is a defect. Do not write "moderator or
 * initiator" or „Moderator oder Initiator“; permission checks name the minimum
 * rank only. The `director` (film director) is a member of the closed
 * Moderators group ({@link isModeratorGroupMember}) without any moderator
 * permission: every staff check stays `roleAtLeast(role, 'moderator')`.
 */
export const ROLE_ORDER = [
  'basis',
  'verified',
  'director',
  'moderator',
  'fond',
  'software_developer',
  'initiator',
  'founder',
] as const;

/** One of {@link ROLE_ORDER}. */
export type Role = (typeof ROLE_ORDER)[number];

const ROLE_RANK: Record<Role, number> = {
  basis: 0,
  verified: 1,
  director: 2,
  moderator: 3,
  fond: 4,
  software_developer: 5,
  initiator: 6,
  founder: 7,
};

/**
 * Numeric rank of a role from the explicit rank map (not {@link ROLE_ORDER}'s
 * index).
 *
 * @param role - A live account role.
 * @returns Rank from 0 through 7.
 */
export function roleRank(role: Role): number {
  return ROLE_RANK[role];
}

/**
 * True when `role` meets or exceeds `min` by numeric rank. An equal rank
 * meets the minimum.
 *
 * `null` and `undefined` are never at least `min`.
 *
 * @param role - Viewer role, or missing when the account snapshot is absent.
 * @param min - Inclusive minimum role.
 * @returns Whether the viewer meets the minimum.
 */
export function roleAtLeast(role: Role | null | undefined, min: Role): boolean {
  if (role === null || role === undefined) {
    return false;
  }
  return roleRank(role) >= roleRank(min);
}

/**
 * True when the viewer belongs to the closed Moderators group
 * (`/moderate/group`, api `GET /conversations/moderator-group`).
 *
 * Mirrors the api's `isModeratorGroupMember`: every role at least `director`
 * is a member. The director is a member without any moderator permission, so
 * staff tools keep `roleAtLeast(role, 'moderator')`; use this only where the
 * code fetches or shows the group itself. The api also excludes the platform
 * account, but the signed-in account snapshot (`GET /me`) carries no platform
 * flag, so the role alone decides here; a platform account the api refuses
 * gets the api's answer (the group's error copy, or a count of 0).
 *
 * @param role - Viewer role, or missing when the account snapshot is absent.
 * @returns Whether the viewer may fetch and show the Moderators group.
 */
export function isModeratorGroupMember(role: Role | null | undefined): boolean {
  return roleAtLeast(role, 'director');
}

/**
 * True when the signed-in account wrote this note.
 *
 * A wallet cannot pay its own invoice, so nothing on your own note asks you to
 * pay: no reply fee, no amount, no gift, no heart.
 *
 * @param viewerAccountId - Signed-in account id, or missing when signed out.
 * @param noteAccountId - The note's `accountId`, if the api sent one.
 * @returns Whether both ids are present and equal.
 */
export function isOwnNote(
  viewerAccountId: string | null | undefined,
  noteAccountId: string | undefined,
): boolean {
  return (
    typeof viewerAccountId === 'string' &&
    viewerAccountId !== '' &&
    viewerAccountId === noteAccountId
  );
}

/**
 * True when a pay action on this note targets a member who cannot receive yet:
 * the api sent `authorCanReceive: false` for a live member note that is not
 * the viewer's own. An older api body without the field is not this case.
 *
 * Every pay control toward that author shows disabled, and a reply to that
 * note never invoices a gift to the author.
 *
 * @param note - The note's `authorCanReceive`, `accountId`, and `deletedAt`.
 * @param viewerAccountId - Signed-in account id, or missing when signed out.
 * @returns Whether the pay controls toward the author show disabled.
 */
export function authorCannotReceive(
  note: {
    authorCanReceive?: boolean | undefined;
    accountId?: string | undefined;
    deletedAt?: string | undefined;
  },
  viewerAccountId: string | null | undefined,
): boolean {
  return (
    note.authorCanReceive === false &&
    note.accountId !== undefined &&
    note.deletedAt === undefined &&
    !isOwnNote(viewerAccountId, note.accountId)
  );
}

/**
 * True when the signed-in account may reply without paying.
 *
 * Anyone at least verified is exempt, and every role is exempt on its own
 * note ({@link isOwnNote}). Basis on someone else's note must pay 1 sat to
 * 21.gifts to write.
 *
 * @param account - Live account, or `null` when the snapshot is missing.
 * @param parentAccountId - Parent note `accountId`, if the api sent one.
 *   Missing id is not treated as exempt; the caller may POST unpaid and map 403.
 * @returns Whether `POST /messages` is allowed without a zap.
 */
export function isReplyPaymentExempt(
  account: { id: string; role: Role } | null,
  parentAccountId: string | undefined,
): boolean {
  if (account === null) {
    return false;
  }
  return isOwnNote(account.id, parentAccountId) || roleAtLeast(account.role, 'verified');
}

/**
 * True when the signed-in account may edit the daily payout roster.
 *
 * The roster's minimum rank is `initiator`: true for `initiator` and
 * `founder`, false for every lower role (including `fond` and
 * `software_developer`) and for `null` / `undefined`.
 *
 * @param role - Viewer role, or missing when the account snapshot is absent.
 * @returns Whether the viewer may edit the daily payout roster.
 */
export function canEditDailyPayoutRoster(role: Role | null | undefined): boolean {
  return roleAtLeast(role, 'initiator');
}

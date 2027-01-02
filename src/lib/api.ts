import { z } from 'zod';
import { getBuildId } from '@/lib/config';
import { USERNAME_FORMAT_MESSAGE, USERNAME_TAKEN_MESSAGE } from '@/lib/profile-fields';
import { closeLocalPushNotifications, currentPushEndpoint } from '@/lib/push';
import {
  accountSchema,
  contactSchema,
  conversationInvoiceSchema,
  conversationListSchema,
  conversationMessageSchema,
  conversationResponseSchema,
  conversationSchema,
  conversationThreadSchema,
  forumRepliesSchema,
  notificationListSchema,
  notificationSchema,
  forumListSchema,
  forumMessageRowsSchema,
  forumMessageSchema,
  externalAuthorProfileSchema,
  forumPlacesResponseSchema,
  publicShopSchema,
  publicShopsResponseSchema,
  hiddenListSchema,
  lnurlInvoiceSchema,
  lnurlPayRequestSchema,
  giftDaySchema,
  giftStatsSchema,
  fxSpotSchema,
  shopActivitySchema,
  shopActivityShopsSchema,
  shopListResponseSchema,
  grantContinuationSchema,
  grantPlacesSchema,
  postStatsSchema,
  walletStatsSchema,
  walletUsageSchema,
  accountActivitySchema,
  memberProfileSchema,
  messageInvoiceSchema,
  moderatorProposalsResponseSchema,
  fundingApplyResponseSchema,
  fundingWithdrawResponseSchema,
  fundingApplicationDetailSchema,
  fundingApplicationsResponseSchema,
  fundingPayoutDaysResponseSchema,
  fundingDecisionResultSchema,
  dailyRosterSchema,
  fondPaymentListSchema,
  fondPayoutListSchema,
  fondSummarySchema,
  fondPayoutInvoiceSchema,
  fondDepositAddressSchema,
  trustActionResultSchema,
  trustChainSchema,
  passkeyBeginSchema,
  passkeySessionSchema,
  previousWalletsSchema,
  heldShareBoxesSchema,
  pushSubscriptionResponseSchema,
  recoveryBeginSchema,
  vapidPublicSchema,
  viewProfileSchema,
  fiatAmountSchema,
  FORUM_GOAL_CURRENCIES,
  type Account,
  type AmountUnit,
  type NotificationLevel,
  type ContactMessage,
  type Conversation,
  type ConversationInvoice,
  type ConversationMessage,
  type Notification,
  type NotificationList,
  type ForumMessage,
  type ForumReplies,
  type HeartSender,
  type ExternalAuthorProfile,
  type ForumPlacePin,
  type ForumPlaceRow,
  type PublicShop,
  type HiddenMessage,
  type GiftDay,
  type GiftStats,
  type FxSpot,
  type ShopActivityDay,
  type ShopActivityShops,
  type ShopListItem,
  type GrantContinuation,
  type GrantPlaces,
  type PostStats,
  type WalletStats,
  type WalletUsage,
  type AccountActivity,
  type LnurlInvoice,
  type LnurlPayRequest,
  type MemberProfile,
  type MessageInvoice,
  type ModeratorProposal,
  type FundingApplication,
  type FundingApplicationDetail,
  type FundingPayoutDays,
  type FundingDecisionResult,
  type DailyRoster,
  type FondPaymentList,
  type FondPayout,
  type FondSummary,
  type FondPayoutInvoice,
  type OwnerFunding,
  type PasskeyBegin,
  type PasskeySession,
  type PreviousWallet,
  type HeldShareBox,
  type RecoveryBegin,
  type TrustActionResult,
  type TrustChain,
  type ForumGoalCurrency,
  type ViewProfile,
} from '@/lib/api-types';
import { logInteraction } from '@/lib/interaction-log';
import type { Locale } from '@/lib/locale';
import type { WalletReportPayment } from '@/lib/wallet/wallet-sdk';
import { MissingRequirementsError, parseMissingRequirements } from '@/lib/missing-requirements';
import { shortLinkPath } from '@/lib/short-link';
import type { FiatCode } from '@/lib/stats-money';

/**
 * Error text the api sends with HTTP 409 when a moderator tries to delete a
 * credit post that has received sats and is not fully repaid.
 * {@link deleteMessage} throws an `Error` with exactly this message.
 */
export const OPEN_CREDIT_DELETE_ERROR = 'An open credit cannot be deleted';

/**
 * Exact api 403 body when the visitor signed in with a refused account.
 * Matched literally (English).
 */
export const WRONG_ACCOUNT_ERROR =
  'You signed in with the wrong account. Please try again with the correct account.';

/**
 * Api 403 rejection when the session belongs to an account with sessionRefused.
 */
export class WrongAccountError extends Error {
  /**
   * @returns A wrong-account error with the api's exact English copy.
   */
  public constructor() {
    super(WRONG_ACCOUNT_ERROR);
    this.name = 'WrongAccountError';
  }
}

/**
 * Api 404 on a missing or deleted forum note (reply parent or invoice target).
 */
export class NoteDeletedError extends Error {
  constructor() {
    super('This note was deleted');
    this.name = 'NoteDeletedError';
  }
}

/**
 * Api 403 on a forum note create that needs a Bitcoin payment first: a
 * member below verified posting text without a paid fee, including a free
 * first post the api no longer allows. The message is the same visitor copy
 * a plain `Error` carried before, so screens that show it are unchanged.
 */
export class PostFeeRequiredError extends Error {
  /**
   * @param message - Visitor copy for the refusal.
   */
  public constructor(message: string) {
    super(message);
    this.name = 'PostFeeRequiredError';
  }
}

/** Api error `code` (HTTP 400) when the signed-in member has no verified in-app wallet yet. */
export const WALLET_REQUIRED_CODE = 'wallet_required';

/**
 * Api error `code` when the receiving wallet cannot take this payment (HTTP 400,
 * or 409 on a habit donation).
 */
export const CANNOT_RECEIVE_CODE = 'cannot_receive';

/**
 * Api answer with `code` {@link WALLET_REQUIRED_CODE}: the action needs the
 * member's own wallet to be set up first. Recognised by the body's `code`,
 * never by status or text; screens show catalog copy.
 */
export class WalletRequiredError extends Error {
  constructor() {
    super('wallet_required');
    this.name = 'WalletRequiredError';
  }
}

/**
 * Api answer with `code` {@link CANNOT_RECEIVE_CODE}: the receiving wallet
 * cannot take this payment. Recognised by the body's `code`, never by status
 * or text; screens show catalog copy.
 */
export class CannotReceiveError extends Error {
  constructor() {
    super('cannot_receive');
    this.name = 'CannotReceiveError';
  }
}

/** Api 409 `credit_closed`: gifts are final-disabled because this credit stopped collecting. */
export class CreditClosedError extends Error {
  constructor() {
    super('credit_closed');
    this.name = 'CreditClosedError';
  }
}

/** Api error `code` (HTTP 503) when operators closed new logins for an update. */
export const LOGINS_CLOSED_CODE = 'logins_closed';

/** Api error `code` (HTTP 403) when this app build is older than the one the api requires. */
export const APP_OUTDATED_CODE = 'app_outdated';

/**
 * Api answer with `code` {@link LOGINS_CLOSED_CODE} on a step that would
 * create a session. Recognised by the 503 status together with the body's
 * `code`, never by text; screens show catalog copy.
 */
export class LoginsClosedError extends Error {
  constructor() {
    super('logins_closed');
    this.name = 'LoginsClosedError';
  }
}

/**
 * Api answer with `code` {@link APP_OUTDATED_CODE} on a step that would
 * create a session: a newer app build is live and this tab must reload.
 * Recognised by the 403 status together with the body's `code`, never by
 * text; screens show catalog copy.
 */
export class AppOutdatedError extends Error {
  constructor() {
    super('app_outdated');
    this.name = 'AppOutdatedError';
  }
}

/** Non-404 HTTP refusal while loading the public Fond payment list. */
export class FondPaymentsError extends Error {
  /** HTTP status returned by the same-origin proxy. */
  public readonly status: number;

  /**
   * @param status - HTTP status returned by the same-origin proxy.
   */
  public constructor(status: number) {
    super(`Failed to fetch Fond payments: ${status}`);
    this.name = 'FondPaymentsError';
    this.status = status;
  }
}

/**
 * Reads `code` from a clone of an api error body, so the caller can still
 * read the body.
 *
 * @param response - The raw fetch response.
 * @returns The body's `code`, or `undefined` when the body is not a JSON object.
 */
async function readApiCode(response: Response): Promise<unknown> {
  const body: unknown = await response
    .clone()
    .json()
    .catch(() => null);
  return body !== null && typeof body === 'object' ? (body as { code?: unknown }).code : undefined;
}

/**
 * Throws the typed login refusal when a 503 body carries `code`
 * {@link LOGINS_CLOSED_CODE} or a 403 body carries {@link APP_OUTDATED_CODE}.
 * Reads a clone, so the caller can still read the body; any other status,
 * body, or code passes through.
 *
 * @param response - The raw fetch response of a passkey begin or finish.
 * @returns Resolves when the response is not a login refusal.
 * @throws {@link LoginsClosedError} for `logins_closed`, {@link AppOutdatedError} for `app_outdated`.
 */
async function throwIfLoginBlocked(response: Response): Promise<void> {
  if (response.status !== 503 && response.status !== 403) {
    return;
  }
  const code = await readApiCode(response);
  if (response.status === 503 && code === LOGINS_CLOSED_CODE) {
    throw new LoginsClosedError();
  }
  if (response.status === 403 && code === APP_OUTDATED_CODE) {
    throw new AppOutdatedError();
  }
}

/**
 * Headers every passkey begin and finish sends: this build's id, which the
 * api compares with the build it requires.
 *
 * @param extra - Further headers for this request.
 * @returns Headers with `X-App-Build`.
 */
function passkeyHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return { ...extra, 'X-App-Build': getBuildId() };
}

/**
 * Throws the typed wallet answer when a 400 body carries `code`
 * {@link WALLET_REQUIRED_CODE} or {@link CANNOT_RECEIVE_CODE}. Reads a clone,
 * so the caller can still read the body; any other status, body, or code
 * passes through.
 *
 * @param response - The raw fetch response.
 * @returns Resolves when the response is not a wallet answer.
 * @throws {@link WalletRequiredError} for `wallet_required`, {@link CannotReceiveError} for `cannot_receive`.
 */
export async function throwIfWalletAnswer(response: Response): Promise<void> {
  if (response.status !== 400) {
    return;
  }
  const code = await readApiCode(response);
  if (code === WALLET_REQUIRED_CODE) {
    throw new WalletRequiredError();
  }
  if (code === CANNOT_RECEIVE_CODE) {
    throw new CannotReceiveError();
  }
}

/**
 * True for {@link WrongAccountError} or any `Error` whose message is exactly
 * {@link WRONG_ACCOUNT_ERROR}.
 *
 * @param error - Unknown rejection.
 * @returns Whether the visitor signed in with the wrong account.
 */
export function isWrongAccountError(error: unknown): boolean {
  return (
    error instanceof WrongAccountError ||
    (error instanceof Error && error.message === WRONG_ACCOUNT_ERROR)
  );
}

/**
 * Exact api 400 body when authenticate finish does not know the offered credential.
 * Matched literally (English).
 */
export const UNKNOWN_CREDENTIAL_ERROR = 'Unknown credential';

/**
 * Api 400 rejection when authenticate finish does not know the offered credential.
 */
export class UnknownCredentialError extends Error {
  /**
   * @returns An unknown-credential error with the api's exact English copy.
   */
  public constructor() {
    super(UNKNOWN_CREDENTIAL_ERROR);
    this.name = 'UnknownCredentialError';
  }
}

/**
 * True for {@link UnknownCredentialError} or any `Error` whose message is exactly
 * {@link UNKNOWN_CREDENTIAL_ERROR}.
 *
 * @param error - Unknown rejection.
 * @returns Whether the offered credential is unknown to the server.
 */
export function isUnknownCredentialError(error: unknown): boolean {
  return (
    error instanceof UnknownCredentialError ||
    (error instanceof Error && error.message === UNKNOWN_CREDENTIAL_ERROR)
  );
}

/** Api error `code` (HTTP 409) when authenticate finish gets the new passkey of an unfinished recovery. */
const RECOVERY_PENDING_CODE = 'recovery_pending';

/** Api error `code` (HTTP 409) when recovery begin finds the account already recovered. */
const RECOVERY_DONE_CODE = 'recovery_done';

/** Api error `code` (HTTP 409) when recovery begin finds an account only an operator can recover. */
const RECOVERY_OPERATOR_CODE = 'recovery_operator';

/** Api error `code` (HTTP 409) when recovery finish gets a new wallet key that is already in use. */
const RECOVERY_KEY_IN_USE_CODE = 'recovery_key_in_use';

/**
 * Why a social recovery request did not succeed.
 *
 * - `not_found`: the old wallet holds no 21.gifts account.
 * - `done`: the account was already recovered; sign in with the new passkey.
 * - `operator`: only an operator can recover the account.
 * - `unavailable`: the api or the address service cannot answer now (5xx or 429).
 * - `invalid`: the api refused the request (any other non-2xx).
 * - `challenge`: the finish challenge is unknown, expired, or already used; the account did not move.
 * - `pending`: another recovery of the account is pending.
 * - `key_in_use`: the new wallet key is in use; on the share upload, the wallet is not connected or changed.
 */
export type RecoveryErrorKind =
  | 'not_found'
  | 'done'
  | 'operator'
  | 'unavailable'
  | 'invalid'
  | 'challenge'
  | 'pending'
  | 'key_in_use';

/**
 * Rejection of a social recovery request. Recognised by status together with
 * the body's `code` or exact `error`, never by text alone; screens show
 * catalog copy.
 */
export class RecoveryError extends Error {
  /** Why the request did not succeed. */
  public readonly kind: RecoveryErrorKind;

  /**
   * @param kind - Why the request did not succeed.
   */
  public constructor(kind: RecoveryErrorKind) {
    super(`recovery_${kind}`);
    this.name = 'RecoveryError';
    this.kind = kind;
  }
}

/**
 * Api answer 409 with `code` `recovery_pending` on authenticate finish: the
 * passkey belongs to a social recovery that is not finished yet. Recognised
 * by that status together with the body's `code`, never by text. The
 * authenticator must not be told that this passkey is unknown.
 */
export class RecoveryPendingError extends Error {
  constructor() {
    super(RECOVERY_PENDING_CODE);
    this.name = 'RecoveryPendingError';
  }
}

/**
 * Kind of a recovery answer without a kind of its own.
 *
 * @param status - HTTP status of a non-2xx answer.
 * @returns `unavailable` for a server error or a rate limit, which can pass; `invalid` otherwise.
 */
function recoveryStatusKind(status: number): RecoveryErrorKind {
  return status >= 500 || status === 429 ? 'unavailable' : 'invalid';
}

/** Device IANA zone for the Sunday write check. Empty when the runtime has none. */
export function deviceTimeZoneHeader(): Record<string, string> {
  if (typeof window === 'undefined') {
    return {};
  }
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (typeof zone !== 'string' || zone.trim() === '') {
      return {};
    }
    return { 'Time-Zone': zone };
  } catch {
    return {};
  }
}

/**
 * Header for a public write. Setup omits it so onboarding is not refused.
 *
 * @param mode - `setup` for onboarding saves; `enforce` for profile edits.
 * @returns The `Time-Zone` header, or an empty object during setup.
 */
function sundayWriteHeaders(mode: 'enforce' | 'setup'): Record<string, string> {
  if (mode === 'setup') {
    return {};
  }
  return deviceTimeZoneHeader();
}

/** Runtime shape of the api's error envelope, carrying a human-readable message. */
const apiErrorSchema = z.object({ error: z.string() });

/**
 * Rewrites api error text so the visitor never sees Lightning / LNURL jargon.
 *
 * @param raw - The api's `error` string.
 * @returns Copy that speaks only of Bitcoin, addresses, and login.
 */
function toUserFacingError(raw: string): string {
  if (/upstream api unreachable/i.test(raw)) {
    return 'Something went wrong. Please try again.';
  }
  return raw
    .replace(/Lightning Address/gi, 'address')
    .replace(/LNURL-auth/gi, 'login')
    .replace(/LNURL auth/gi, 'login')
    .replace(/\bLNURL\b/gi, 'login')
    .replace(/\binvoice\b/gi, 'payment')
    .replace(/\bLightning\b/gi, 'Bitcoin');
}

/** Error the api returns with 503 when it cannot issue a heart as a fee-free Spark invoice. */
const HEART_UNAVAILABLE_CODE = 'HEART_UNAVAILABLE';

/**
 * Reads `{ error }` from an api error body, or `null` when the body is not that
 * envelope (HTML, invalid JSON, missing `error`).
 *
 * @param response - The raw fetch response.
 * @returns The api's `error` string, or `null`.
 */
async function readApiError(response: Response): Promise<string | null> {
  try {
    const parsed = apiErrorSchema.safeParse(await response.json());
    return parsed.success ? parsed.data.error : null;
  } catch {
    return null;
  }
}

/**
 * Throws {@link WrongAccountError} when a 403 body is the duplicate-account
 * api string. Other 403 bodies are left for the caller fallback.
 *
 * @param response - The raw fetch response.
 * @throws WrongAccountError when the status is 403 and the body matches.
 */
async function throwIfWrongAccount(response: Response): Promise<void> {
  if (response.status !== 403) {
    return;
  }
  const raw = await readApiError(response);
  if (raw === WRONG_ACCOUNT_ERROR) {
    throw new WrongAccountError();
  }
}

/**
 * Sets or replaces the account display name.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @param name - The display name as typed.
 * @param sundayWrite - `setup` omits `Time-Zone` so onboarding is not refused.
 * @returns The updated {@link Account}.
 * @throws Error when the api rejects the name (400) — the api error string
 * when present, otherwise a fallback — on any other non-2xx status, or when
 * the body fails {@link accountSchema} validation.
 */
export async function setName(
  sessionToken: string,
  name: string,
  sundayWrite: 'enforce' | 'setup' = 'enforce',
): Promise<Account> {
  const response = await fetch('/me/name', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
      ...sundayWriteHeaders(sundayWrite),
    },
    body: JSON.stringify({ name }),
  });
  if (response.status === 400) {
    const raw = await readApiError(response);
    throw new Error(raw === null ? 'Could not save your name' : toUserFacingError(raw));
  }
  if (!response.ok) {
    throw new Error('Could not save your name');
  }
  return accountSchema.parse(await response.json());
}

/**
 * Sets, replaces, or clears the account free-text location.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @param location - The location as typed. An empty string is a valid request
 * and clears the stored value.
 * @returns The updated {@link Account}.
 * @throws Error when the api rejects the location (400) — the api error string
 * when present, otherwise a fallback — on any other non-2xx status, or when
 * the body fails {@link accountSchema} validation.
 */
export async function setLocation(sessionToken: string, location: string): Promise<Account> {
  const response = await fetch('/me/location', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
      ...deviceTimeZoneHeader(),
    },
    body: JSON.stringify({ location }),
  });
  if (response.status === 400) {
    const raw = await readApiError(response);
    throw new Error(raw === null ? 'Could not save your location' : toUserFacingError(raw));
  }
  if (!response.ok) {
    throw new Error('Could not save your location');
  }
  return accountSchema.parse(await response.json());
}

/**
 * Sets or replaces the account About me note.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @param text - The About me text as typed.
 * @param photo - JPEG payload to set, `null` to clear, omitted to keep the stored photo.
 * @returns The updated {@link Account}.
 * @throws {@link MissingRequirementsError} on 409 `missing_requirements`.
 * @throws Error with the api string on 400 when the body has one. The About me
 * length sentence passes through {@link toUserFacingError} unchanged.
 * @throws Error `'Could not save. Please try again.'` on a 400 without an error
 * string, a 409 that is not `missing_requirements`, or any other non-2xx status.
 * @throws when the 2xx body fails {@link accountSchema} validation.
 */
export async function putAboutMe(
  sessionToken: string,
  text: string,
  photo?: { contentType: string; data: string; takenAt?: string | null } | null,
): Promise<Account> {
  const response = await fetch('/me/about', {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
      ...deviceTimeZoneHeader(),
    },
    body: JSON.stringify({
      text,
      ...(photo === undefined
        ? {}
        : {
            photo:
              photo === null
                ? null
                : {
                    contentType: photo.contentType,
                    data: photo.data,
                    ...(typeof photo.takenAt === 'string' && photo.takenAt !== ''
                      ? { takenAt: photo.takenAt }
                      : {}),
                  },
          }),
    }),
  });
  if (response.status === 409) {
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new Error('Could not save. Please try again.');
    }
    const missing = parseMissingRequirements(body);
    if (missing !== null) {
      throw missing;
    }
    throw new Error('Could not save. Please try again.');
  }
  if (response.status === 400) {
    const raw = await readApiError(response);
    if (raw !== null) {
      throw new Error(toUserFacingError(raw));
    }
  }
  if (!response.ok) {
    throw new Error('Could not save. Please try again.');
  }
  return accountSchema.parse(await response.json());
}

const ABOUT_ME_PHOTO_LOAD_ERROR = 'Could not load. Please try again.';

/**
 * Stores or clears the signed-in account's profile photo.
 *
 * Not the wide image and not the About me note photo.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @param photo - JPEG payload, or `null` to clear.
 * @throws Error `'Could not save. Please try again.'` on a non-2xx response.
 */
export async function putProfilePhoto(
  sessionToken: string,
  photo: { contentType: string; data: string } | null,
): Promise<void> {
  const response = await fetch('/pictures/me', {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      photo: photo === null ? null : { contentType: photo.contentType, data: photo.data },
    }),
  });
  if (!response.ok) {
    throw new Error('Could not save. Please try again.');
  }
}

/**
 * Fetches the signed-in account's profile photo.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @returns The image as a Blob.
 * @throws Error `'Could not load. Please try again.'` on a non-ok response,
 * an empty blob, or a network failure.
 */
export async function fetchProfilePhoto(sessionToken: string): Promise<Blob> {
  try {
    const response = await fetch('/pictures/me', {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    if (!response.ok) {
      throw new Error(ABOUT_ME_PHOTO_LOAD_ERROR);
    }
    const blob = await response.blob();
    if (blob.size === 0) {
      throw new Error(ABOUT_ME_PHOTO_LOAD_ERROR);
    }
    return blob;
  } catch {
    throw new Error(ABOUT_ME_PHOTO_LOAD_ERROR);
  }
}

/**
 * Stores or clears the signed-in account's wide profile image.
 *
 * The About me photo is unchanged. `null` clears the wide image.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @param photo - JPEG payload, or `null` to clear.
 * @throws Error `'Could not save. Please try again.'` on a non-2xx response.
 */
export async function putWideBanner(
  sessionToken: string,
  photo: { contentType: string; data: string } | null,
): Promise<void> {
  const response = await fetch('/banners/me', {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      photo:
        photo === null
          ? null
          : {
              contentType: photo.contentType,
              data: photo.data,
            },
    }),
  });
  if (!response.ok) {
    throw new Error('Could not save. Please try again.');
  }
}

/**
 * Fetches the signed-in account's wide profile image.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @returns The image as a Blob.
 * @throws Error `'Could not load. Please try again.'` on a non-ok response,
 * an empty blob, or a network failure.
 */
export async function fetchWideBanner(sessionToken: string): Promise<Blob> {
  try {
    const response = await fetch('/banners/me', {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    if (!response.ok) {
      throw new Error(ABOUT_ME_PHOTO_LOAD_ERROR);
    }
    const blob = await response.blob();
    if (blob.size === 0) {
      throw new Error(ABOUT_ME_PHOTO_LOAD_ERROR);
    }
    return blob;
  } catch {
    throw new Error(ABOUT_ME_PHOTO_LOAD_ERROR);
  }
}

/**
 * Fetches the signed-in account's About me photo bytes.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @returns The photo as a Blob.
 * @throws Error `'Could not load. Please try again.'` on a non-ok response,
 * an empty blob, or a network failure.
 */
export async function fetchAboutMePhoto(sessionToken: string): Promise<Blob> {
  try {
    const response = await fetch('/me/about/photo', {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    if (!response.ok) {
      throw new Error(ABOUT_ME_PHOTO_LOAD_ERROR);
    }
    const blob = await response.blob();
    if (blob.size === 0) {
      throw new Error(ABOUT_ME_PHOTO_LOAD_ERROR);
    }
    return blob;
  } catch {
    throw new Error(ABOUT_ME_PHOTO_LOAD_ERROR);
  }
}

/**
 * Fetches a public view-key profile's About me photo bytes.
 *
 * @param viewKey - 64 lowercase hex capability key.
 * @returns The photo as a Blob.
 * @throws Error `'Could not load. Please try again.'` on a non-ok response,
 * an empty blob, or a network failure.
 */
export async function fetchViewAboutMePhoto(viewKey: string): Promise<Blob> {
  try {
    const response = await fetch(`/view-key/${encodeURIComponent(viewKey)}/about/photo`);
    if (!response.ok) {
      throw new Error(ABOUT_ME_PHOTO_LOAD_ERROR);
    }
    const blob = await response.blob();
    if (blob.size === 0) {
      throw new Error(ABOUT_ME_PHOTO_LOAD_ERROR);
    }
    return blob;
  } catch {
    throw new Error(ABOUT_ME_PHOTO_LOAD_ERROR);
  }
}

/**
 * Fetches the account behind a session token.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @returns The {@link Account}, or `null` when the token is rejected (401) —
 * the caller treats that as "not logged in" and clears local state.
 * @throws {@link WrongAccountError} on 403 with the duplicate-account api string.
 * @throws Error with the HTTP `status` on any other non-2xx answer, or a
 * validation error when the success body is invalid.
 */
export async function fetchMe(sessionToken: string): Promise<Account | null> {
  const response = await fetch('/me', {
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
  if (response.status === 401) {
    return null;
  }
  await throwIfWrongAccount(response);
  if (!response.ok) {
    throw new Error(`Failed to fetch account: ${response.status}`);
  }
  return accountSchema.parse(await response.json());
}

/**
 * Fetches a public read-only profile by view key via the same-origin proxy.
 *
 * @param viewKey - 64 lowercase hex capability key.
 * @returns The {@link ViewProfile}, or `null` when the key is unknown (404).
 * @throws Error on any other non-2xx status or a body that fails validation.
 */
export async function fetchViewProfile(viewKey: string): Promise<ViewProfile | null> {
  const response = await fetch(`/view-key/${encodeURIComponent(viewKey)}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Failed to fetch view profile: ${response.status}`);
  return viewProfileSchema.parse(await response.json());
}

/**
 * Skips one onboarding setup step without filling the field.
 *
 * @param sessionToken - Bearer session.
 * @param step - `name` (rules cannot be skipped).
 * @returns The updated {@link Account} with advanced `setup` and refreshed `missing`.
 * @throws Error on a non-2xx status or a body that fails {@link accountSchema}.
 */
export async function skipSetup(sessionToken: string, step: 'name'): Promise<Account> {
  const response = await fetch('/me/setup/skip', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ step }),
  });
  if (!response.ok) {
    throw new Error('Could not skip this step');
  }
  return accountSchema.parse(await response.json());
}

/**
 * Fetches a signed-in member profile by account id.
 *
 * @param sessionToken - Bearer session.
 * @param accountId - Member account id.
 * @returns The {@link MemberProfile}, or `null` on 401/404. A profile note that
 * fails the note schema (an empty About me) is `profileMessage: null`.
 * @throws {@link MissingRequirementsError} on 409 `missing_requirements`.
 * @throws Error on other non-2xx or a body that fails {@link memberProfileSchema}.
 */
export async function fetchMember(
  sessionToken: string,
  accountId: string,
): Promise<MemberProfile | null> {
  const response = await fetch(`/forum/members/${encodeURIComponent(accountId)}`, {
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
  if (response.status === 401 || response.status === 404) {
    return null;
  }
  if (response.status === 409) {
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new Error('Could not load this profile. Please try again.');
    }
    const missing = parseMissingRequirements(body);
    if (missing !== null) {
      throw missing;
    }
    throw new Error('Could not load this profile. Please try again.');
  }
  if (!response.ok) {
    throw new Error('Could not load this profile. Please try again.');
  }
  return memberProfileSchema.parse(await response.json());
}

/**
 * Fetches a member's top-level forum posts, replies, shops, or credits (newest first).
 *
 * @param sessionToken - Bearer session.
 * @param accountId - Member account id.
 * @param suffix - `posts`, `replies`, `shops`, or `credits`.
 * @returns The message list; rows that fail the note schema are dropped.
 * @throws {@link MissingRequirementsError} on 409 `missing_requirements`.
 * @throws Error with visitor-facing copy on other failures or an invalid envelope.
 */
async function fetchMemberForumList(
  sessionToken: string,
  accountId: string,
  suffix: 'posts' | 'replies' | 'shops' | 'credits',
): Promise<ForumMessage[]> {
  try {
    const response = await fetch(`/forum/members/${encodeURIComponent(accountId)}/${suffix}`, {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    if (response.status === 409) {
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        throw new Error('Could not load messages. Please try again.');
      }
      const missing = parseMissingRequirements(body);
      if (missing !== null) {
        throw missing;
      }
      throw new Error('Could not load messages. Please try again.');
    }
    if (!response.ok) {
      throw new Error('Could not load messages. Please try again.');
    }
    return forumListSchema.parse(await response.json()).messages;
  } catch (err) {
    if (err instanceof MissingRequirementsError) {
      throw err;
    }
    throw new Error('Could not load messages. Please try again.');
  }
}

/**
 * Fetches a member's top-level forum posts (newest first, api cap 200).
 *
 * @param sessionToken - Bearer session.
 * @param accountId - Member account id.
 * @returns The message list; rows that fail the note schema are dropped.
 * @throws {@link MissingRequirementsError} on 409 `missing_requirements`.
 * @throws Error with visitor-facing copy on other failures or an invalid envelope.
 */
export async function fetchMemberPosts(
  sessionToken: string,
  accountId: string,
): Promise<ForumMessage[]> {
  return fetchMemberForumList(sessionToken, accountId, 'posts');
}

/**
 * Fetches a member's top-level forum shop notes (newest first, api cap 200).
 *
 * @param sessionToken - Bearer session.
 * @param accountId - Member account id.
 * @returns The message list.
 * @throws {@link MissingRequirementsError} on 409 `missing_requirements`.
 * @throws Error with visitor-facing copy on other failures or schema mismatch.
 */
export async function fetchMemberShops(
  sessionToken: string,
  accountId: string,
): Promise<ForumMessage[]> {
  return fetchMemberForumList(sessionToken, accountId, 'shops');
}

/**
 * Fetches a member's top-level forum credit notes (newest first, api cap 200).
 *
 * @param sessionToken - Bearer session.
 * @param accountId - Member account id.
 * @returns The message list.
 * @throws {@link MissingRequirementsError} on 409 `missing_requirements`.
 * @throws Error with visitor-facing copy on other failures or schema mismatch.
 */
export async function fetchMemberCredits(
  sessionToken: string,
  accountId: string,
): Promise<ForumMessage[]> {
  return fetchMemberForumList(sessionToken, accountId, 'credits');
}

/**
 * Fetches a member's forum replies (newest first, api cap 200).
 *
 * @param sessionToken - Bearer session.
 * @param accountId - Member account id.
 * @returns The message list (reply rows may be payable; optional `parentId`); rows
 * that fail the note schema are dropped.
 * @throws {@link MissingRequirementsError} on 409 `missing_requirements`.
 * @throws Error with visitor-facing copy on other failures or an invalid envelope.
 */
export async function fetchMemberReplies(
  sessionToken: string,
  accountId: string,
): Promise<ForumMessage[]> {
  return fetchMemberForumList(sessionToken, accountId, 'replies');
}

/**
 * Fetches one public list on a view-key profile (newest first, no session).
 *
 * @param viewKey - 64-hex view key.
 * @param kind - `posts`, `replies`, `shops`, or `credits`.
 * @returns The message list; rows that fail the note schema are dropped.
 * @throws Error with visitor-facing copy on a non-2xx status or an invalid envelope.
 */
export async function fetchViewForumList(
  viewKey: string,
  kind: 'posts' | 'replies' | 'shops' | 'credits',
): Promise<ForumMessage[]> {
  try {
    const response = await fetch(`/view-key/${encodeURIComponent(viewKey)}/${kind}`);
    if (!response.ok) {
      throw new Error('Could not load messages. Please try again.');
    }
    return forumListSchema.parse(await response.json()).messages;
  } catch (err) {
    if (err instanceof Error && err.message === 'Could not load messages. Please try again.') {
      throw err;
    }
    throw new Error('Could not load messages. Please try again.');
  }
}

/**
 * Sets the unique 21.gifts username (LUD-16 local-part).
 *
 * @param sessionToken - Bearer session.
 * @param username - Handle (`a-z0-9-_.`).
 * @param sundayWrite - `setup` omits `Time-Zone` so onboarding is not refused.
 * @returns The updated {@link Account}.
 * @throws Error `Username is already in use` when a 409 body is that sentence,
 * otherwise `'username-taken'` on 409.
 * @throws Error `Username must be 1–32 characters of a-z, 0-9, hyphen, underscore, or dot`
 * when a 400 body is that sentence, `'username-invalid'` when a 400 body has no
 * error string, and the raw api string for any other 400.
 * @throws Error `'username-request'` on any other failure.
 */
export async function setUsername(
  sessionToken: string,
  username: string,
  sundayWrite: 'enforce' | 'setup' = 'enforce',
): Promise<Account> {
  const response = await fetch('/me/username', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
      ...sundayWriteHeaders(sundayWrite),
    },
    body: JSON.stringify({ username }),
  });
  if (response.status === 409) {
    const raw = await readApiError(response);
    throw new Error(raw === USERNAME_TAKEN_MESSAGE ? USERNAME_TAKEN_MESSAGE : 'username-taken');
  }
  if (response.status === 400) {
    const raw = await readApiError(response);
    if (raw === null) {
      throw new Error('username-invalid');
    }
    throw new Error(raw === USERNAME_FORMAT_MESSAGE ? USERNAME_FORMAT_MESSAGE : raw);
  }
  if (!response.ok) {
    throw new Error('username-request');
  }
  return accountSchema.parse(await response.json());
}

/**
 * Claims the in-app wallet's identity public key for the account.
 *
 * @param sessionToken - Bearer session.
 * @param sparkPubkey - Wallet identity public key (66 lower-case hex).
 * @returns The updated {@link Account}.
 * @throws Error `wallet-verified` on 409 (the account's wallet is already
 * verified), `wallet-unavailable` on 404 (the feature is off), and
 * `wallet-request` on any other failure or an invalid body.
 */
export async function putWallet(sessionToken: string, sparkPubkey: string): Promise<Account> {
  const response = await fetch('/me/wallet', {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ sparkPubkey }),
  });
  if (response.status === 409) {
    throw new Error('wallet-verified');
  }
  if (response.status === 404) {
    throw new Error('wallet-unavailable');
  }
  if (!response.ok) {
    throw new Error('wallet-request');
  }
  const parsed = accountSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) {
    throw new Error('wallet-request');
  }
  return parsed.data;
}

/**
 * Permanently dismisses the welcome-forum living-room laws hint for the account.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @returns The updated {@link Account}, with `forumLawsDismissed` set to `true`.
 * @throws Error on a non-2xx status or a body that fails {@link accountSchema}
 * validation.
 */
export async function dismissForumLaws(sessionToken: string): Promise<Account> {
  const response = await fetch('/me/forum-laws-dismissed', {
    method: 'POST',
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
  if (!response.ok) {
    throw new Error('Could not dismiss the living-room hint');
  }
  return accountSchema.parse(await response.json());
}

/**
 * Records that the member finished or skipped the one-time wallet tour, so it
 * is not shown again on any device.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @returns The updated {@link Account}, with `walletIntroSeen` set to `true`.
 * @throws Error on a non-2xx status or a body that fails {@link accountSchema}
 * validation.
 */
export async function markWalletIntroSeen(sessionToken: string): Promise<Account> {
  const response = await fetch('/me/wallet-intro-seen', {
    method: 'POST',
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
  if (!response.ok) {
    throw new Error('Could not save the wallet tour');
  }
  return accountSchema.parse(await response.json());
}

/**
 * Sets the signed-in account notification level.
 *
 * @param session - A bearer token from a completed challenge.
 * @param level - `all`, `active`, `mentions`, or `none`.
 * @returns The updated {@link Account}.
 * @throws Error on a non-2xx status or a body that fails {@link accountSchema}
 * validation.
 */
export async function postNotificationLevel(
  session: string,
  level: NotificationLevel,
): Promise<Account> {
  const response = await fetch('/me/notification-level', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${session}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ level }),
  });
  if (!response.ok) {
    throw new Error('Could not save notification level.');
  }
  return accountSchema.parse(await response.json());
}

/**
 * Sets whether the signed-in account is notified of received hearts.
 *
 * @param session - A bearer token from a completed challenge.
 * @param enabled - `true` to notify, `false` to stop.
 * @returns The updated {@link Account}.
 * @throws Error on a non-2xx status or a body that fails {@link accountSchema}
 * validation.
 */
export async function postHeartNotifications(session: string, enabled: boolean): Promise<Account> {
  const response = await fetch('/me/heart-notifications', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${session}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ enabled }),
  });
  if (!response.ok) {
    throw new Error('Could not save the heart setting.');
  }
  return accountSchema.parse(await response.json());
}

/**
 * Sets the signed-in account amount unit.
 *
 * @param session - A bearer token from a completed challenge.
 * @param unit - `btc` or `fiat`.
 * @returns The updated {@link Account}.
 * @throws Error on a non-2xx status or a body that fails {@link accountSchema}
 * validation.
 */
export async function setAmountUnit(session: string, unit: AmountUnit): Promise<Account> {
  const response = await fetch('/me/amount-unit', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${session}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ unit }),
  });
  if (!response.ok) {
    throw new Error('Could not save amount unit.');
  }
  return accountSchema.parse(await response.json());
}

/**
 * Sets the whole-sat amount each heart click sends on the signed-in account.
 *
 * @param session - A bearer token from a completed challenge.
 * @param sats - Whole sats from 1 through 10,000,000.
 * @returns The updated {@link Account}.
 * @throws Error on a non-2xx status or a body that fails {@link accountSchema}
 * validation.
 */
export async function setHeartSats(session: string, sats: number): Promise<Account> {
  const response = await fetch('/me/heart-sats', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${session}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ sats }),
  });
  if (!response.ok) {
    throw new Error('Could not save the heart amount.');
  }
  return accountSchema.parse(await response.json());
}

/**
 * Sets the signed-in account language.
 *
 * @param session - A bearer token from a completed challenge.
 * @param locale - Supported UI language.
 * @param onlyIfUnset - Whether an existing account value must win.
 * @returns The updated {@link Account}.
 * @throws Error on a non-2xx status or a body that fails {@link accountSchema}
 * validation.
 */
export async function setAccountLocale(
  session: string,
  locale: Locale,
  onlyIfUnset: boolean,
): Promise<Account> {
  const response = await fetch('/me/locale', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${session}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ locale, onlyIfUnset }),
  });
  if (!response.ok) {
    throw new Error('Could not save language.');
  }
  return accountSchema.parse(await response.json());
}

/**
 * Sets the signed-in account preferred currency.
 *
 * @param session - A bearer token from a completed challenge.
 * @param fiat - Supported fiat code.
 * @param onlyIfUnset - Whether an existing account value must win.
 * @returns The updated {@link Account}.
 * @throws Error on a non-2xx status or a body that fails {@link accountSchema}
 * validation.
 */
export async function setAccountFiat(
  session: string,
  fiat: FiatCode,
  onlyIfUnset: boolean,
): Promise<Account> {
  const response = await fetch('/me/fiat', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${session}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fiat, onlyIfUnset }),
  });
  if (!response.ok) {
    throw new Error('Could not save currency.');
  }
  return accountSchema.parse(await response.json());
}

/**
 * Records agreement to the living-room rules on the signed-in account.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @returns The updated {@link Account}, with `rulesAgreedAt` set.
 * @throws Error on a non-2xx status or a body that fails {@link accountSchema}
 * validation.
 */
export async function agreeToRules(sessionToken: string): Promise<Account> {
  const response = await fetch('/me/rules-agreement', {
    method: 'POST',
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
  if (!response.ok) {
    throw new Error('Could not save your agreement');
  }
  return accountSchema.parse(await response.json());
}

/**
 * Fetches outbound gifts for one UTC calendar day.
 *
 * @param day - UTC `YYYY-MM-DD`.
 * @returns The {@link GiftDay} payload.
 * @throws Error with visitor-facing copy when the api is unavailable or the
 * body fails {@link giftDaySchema}.
 */
export async function fetchGiftDay(day: string): Promise<GiftDay> {
  try {
    const response = await fetch(`/gifts?day=${encodeURIComponent(day)}`);
    if (!response.ok) {
      throw new Error('Could not load donation stats. Please try again.');
    }
    return giftDaySchema.parse(await response.json());
  } catch {
    throw new Error('Could not load donation stats. Please try again.');
  }
}

/**
 * Fetches aggregated outbound gift statistics.
 *
 * @returns The {@link GiftStats} payload.
 * @throws Error with visitor-facing copy when the api is unavailable or the
 * body fails {@link giftStatsSchema}.
 */
export async function fetchGiftStats(): Promise<GiftStats> {
  try {
    const response = await fetch('/gifts/stats');
    if (!response.ok) {
      throw new Error('Could not load donation stats. Please try again.');
    }
    return giftStatsSchema.parse(await response.json());
  } catch {
    throw new Error('Could not load donation stats. Please try again.');
  }
}

/**
 * Fetches the current price of 1 BTC in USD, CHF, EUR, and PHP. No session.
 *
 * @returns The parsed {@link FxSpot} body.
 * @throws Error with visitor-facing copy when the api is unavailable or the
 * body fails {@link fxSpotSchema}.
 */
export async function fetchFxSpot(): Promise<FxSpot> {
  try {
    const response = await fetch('/fx/spot');
    if (!response.ok) {
      throw new Error('Could not load the exchange rate. Please try again.');
    }
    return fxSpotSchema.parse(await response.json());
  } catch {
    throw new Error('Could not load the exchange rate. Please try again.');
  }
}

const SHOP_ACTIVITY_LOAD_ERROR = 'Could not load shop activity. Please try again.';

/**
 * Fetches public shop counts per UTC day. No session.
 *
 * @returns The 30 {@link ShopActivityDay} rows, oldest first.
 * @throws Error with visitor-facing copy when the api is unavailable or the
 * body fails {@link shopActivitySchema}.
 */
export async function fetchShopActivity(): Promise<ShopActivityDay[]> {
  try {
    const response = await fetch('/shops/activity');
    if (!response.ok) {
      throw new Error(SHOP_ACTIVITY_LOAD_ERROR);
    }
    return shopActivitySchema.parse(await response.json()).days;
  } catch {
    throw new Error(SHOP_ACTIVITY_LOAD_ERROR);
  }
}

/**
 * Fetches the per-shop activity table for staff.
 *
 * Hits same-origin `GET /shops/activity/shops` (Bearer).
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @returns The parsed payload (`windowDays`, `today`, `shops` in api order).
 * @throws Error `'moderate.forbidden'` on 403.
 * @throws Error with visitor-facing copy on 401, 503, other non-2xx, a network
 * failure, or a body that fails {@link shopActivityShopsSchema}.
 */
export async function fetchShopActivityShops(sessionToken: string): Promise<ShopActivityShops> {
  let response: Response;
  try {
    response = await fetch('/shops/activity/shops', {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
  } catch {
    throw new Error(SHOP_ACTIVITY_LOAD_ERROR);
  }
  if (response.status === 403) {
    throw new Error('moderate.forbidden');
  }
  try {
    if (!response.ok) {
      throw new Error(SHOP_ACTIVITY_LOAD_ERROR);
    }
    return shopActivityShopsSchema.parse(await response.json());
  } catch {
    throw new Error(SHOP_ACTIVITY_LOAD_ERROR);
  }
}

const GRANT_PLACES_LOAD_ERROR = 'Could not load the grant places. Please try again.';

/**
 * Fetches the public grant round places. No session.
 *
 * @returns Round, places, admitted, places left, and the next shop goal.
 * @throws Error with visitor-facing copy when the api is unavailable or the
 * body fails {@link grantPlacesSchema}.
 */
export async function fetchGrantPlaces(): Promise<GrantPlaces> {
  try {
    const response = await fetch('/funding/places');
    if (!response.ok) {
      throw new Error(GRANT_PLACES_LOAD_ERROR);
    }
    return grantPlacesSchema.parse(await response.json());
  } catch {
    throw new Error(GRANT_PLACES_LOAD_ERROR);
  }
}

const SHOPS_LOAD_ERROR = 'Could not load shops. Please try again.';

/**
 * Fetches one page of the public shop directory. No Authorization header.
 *
 * @param cursor - Page cursor from the previous response. Omit for the first page.
 * @returns The shops and the next cursor, or null when that key is absent.
 * @throws Error with visitor-facing copy when the response is not ok or the
 * body fails {@link shopListResponseSchema}.
 */
export async function fetchListedShops(
  cursor?: string,
): Promise<{ shops: ShopListItem[]; nextCursor: string | null }> {
  try {
    const params = new URLSearchParams({ limit: '20' });
    if (cursor !== undefined) {
      params.set('cursor', cursor);
    }
    const response = await fetch(`/shops/list?${params.toString()}`);
    if (!response.ok) {
      throw new Error(SHOPS_LOAD_ERROR);
    }
    const body = shopListResponseSchema.parse(await response.json());
    return { shops: body.shops, nextCursor: body.nextCursor ?? null };
  } catch {
    throw new Error(SHOPS_LOAD_ERROR);
  }
}

const GRANT_GOAL_LOAD_ERROR = 'Could not load the shop goal. Please try again.';

/**
 * Fetches the signed-in grant goal: shops per UTC day for the last 7 days,
 * and how many shops meet 5 of those days.
 *
 * Does not call {@link fetchShopActivity}.
 *
 * @param sessionToken - Bearer session from a completed login.
 * @returns The 7-day series and `qualifyingShops`.
 * @throws Error with visitor-facing copy when the api is unavailable or the
 * body fails {@link grantContinuationSchema}.
 */
export async function fetchGrantContinuation(sessionToken: string): Promise<GrantContinuation> {
  try {
    const response = await fetch('/funding/goal', {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    if (!response.ok) {
      throw new Error(GRANT_GOAL_LOAD_ERROR);
    }
    return grantContinuationSchema.parse(await response.json());
  } catch {
    throw new Error(GRANT_GOAL_LOAD_ERROR);
  }
}

/**
 * Fetches public forum activity. Notes and replies are already one count.
 *
 * @returns Living notes plus replies, by UTC day.
 * @throws Error with visitor-facing copy when the api is unavailable or the
 * body fails {@link postStatsSchema}.
 */
export async function fetchPostStats(): Promise<PostStats> {
  try {
    const response = await fetch('/messages/stats');
    if (!response.ok) {
      throw new Error('Could not load post stats. Please try again.');
    }
    return postStatsSchema.parse(await response.json());
  } catch {
    throw new Error('Could not load post stats. Please try again.');
  }
}

/**
 * Fetches self-reported 21.gifts wallet totals and the daily balance series.
 *
 * @returns The {@link WalletStats} payload.
 * @throws Error with visitor-facing copy when the api is unavailable or the
 * body fails {@link walletStatsSchema}.
 */
export async function fetchWalletStats(): Promise<WalletStats> {
  try {
    const response = await fetch('/wallets/stats');
    if (!response.ok) {
      throw new Error('Could not load wallet stats. Please try again.');
    }
    return walletStatsSchema.parse(await response.json());
  } catch {
    throw new Error('Could not load wallet stats. Please try again.');
  }
}

/**
 * Fetches aggregate wallet use since the production release.
 *
 * The payload has no person, account, or payment id.
 *
 * @returns The {@link WalletUsage} payload.
 * @throws Error with visitor-facing copy when the api is unavailable or the
 * body fails {@link walletUsageSchema}.
 */
export async function fetchWalletUsage(): Promise<WalletUsage> {
  try {
    const response = await fetch('/wallets/usage');
    if (!response.ok) {
      throw new Error('Could not load wallet usage. Please try again.');
    }
    return walletUsageSchema.parse(await response.json());
  } catch {
    throw new Error('Could not load wallet usage. Please try again.');
  }
}

const TRUST_CHAIN_LOAD_ERROR = 'Could not load the Trust Chain. Please try again.';
const TRUST_ACTION_ERROR = 'Could not update this member. Please try again.';

/**
 * Fetches the Trust Chain graph (who verified or appointed whom).
 *
 * @param sessionToken - Bearer session from a completed login.
 * @param around - Optional account id; loads one hop when set.
 * @returns The {@link TrustChain} payload.
 * @throws Error with visitor-facing copy when the api is unavailable or the
 * body fails {@link trustChainSchema} (including 401/403).
 */
export async function fetchTrustChain(sessionToken: string, around?: string): Promise<TrustChain> {
  try {
    const path =
      around === undefined || around === ''
        ? '/trust/graph'
        : `/trust/graph?around=${encodeURIComponent(around)}`;
    const response = await fetch(path, {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    if (!response.ok) {
      throw new Error(TRUST_CHAIN_LOAD_ERROR);
    }
    return trustChainSchema.parse(await response.json());
  } catch {
    throw new Error(TRUST_CHAIN_LOAD_ERROR);
  }
}

/**
 * Posts a staff Trust Chain action with the signed-in session.
 *
 * @param path - Same-origin proxy path.
 * @param sessionToken - Bearer session.
 * @param accountId - Subject account id.
 * @param extra - Optional Verify-only `{ confirmedName }`. Omitted, the body is `{ accountId }`.
 * @returns Parsed {@link TrustActionResult}.
 * @throws Error with visitor-facing copy on any failure.
 */
async function postTrustAction(
  path: string,
  sessionToken: string,
  accountId: string,
  extra?: { confirmedName: string },
): Promise<TrustActionResult> {
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${sessionToken}`,
        'Content-Type': 'application/json',
        ...deviceTimeZoneHeader(),
      },
      body: JSON.stringify(extra === undefined ? { accountId } : { accountId, ...extra }),
    });
    if (!response.ok) {
      throw new Error(TRUST_ACTION_ERROR);
    }
    return trustActionResultSchema.parse(await response.json());
  } catch {
    throw new Error(TRUST_ACTION_ERROR);
  }
}

/**
 * Verifies that a basis member is a real person (in-person confirmation).
 *
 * @param sessionToken - Bearer session of a moderator.
 * @param accountId - Subject account id.
 * @param confirmedName - Stored name that uniquely identifies the person.
 * @returns The updated account snapshot.
 * @throws Error with visitor-facing copy on 401/403/404/409/503 or any other failure.
 */
export async function postTrustVerify(
  sessionToken: string,
  accountId: string,
  confirmedName: string,
): Promise<TrustActionResult> {
  return postTrustAction('/trust/verify', sessionToken, accountId, { confirmedName });
}

/**
 * Proposes a verified member as moderator.
 *
 * @param sessionToken - Bearer session of a moderator.
 * @param accountId - Subject account id.
 * @returns The updated account snapshot.
 * @throws Error with visitor-facing copy on 401/403/404/409/503 or any other failure.
 */
export async function postTrustPropose(
  sessionToken: string,
  accountId: string,
): Promise<TrustActionResult> {
  return postTrustAction('/trust/propose-moderator', sessionToken, accountId);
}

/**
 * Confirms a pending moderator proposal (must be a different staff member).
 *
 * @param sessionToken - Bearer session of a moderator.
 * @param accountId - Subject account id.
 * @returns The updated account snapshot.
 * @throws Error with visitor-facing copy on 401/403/404/409/503 or any other failure.
 */
export async function postTrustConfirm(
  sessionToken: string,
  accountId: string,
): Promise<TrustActionResult> {
  return postTrustAction('/trust/confirm-moderator', sessionToken, accountId);
}

/**
 * Rejects a pending moderator proposal.
 *
 * @param sessionToken - Bearer session of a moderator.
 * @param accountId - Subject account id.
 * @returns The updated account snapshot.
 * @throws Error with visitor-facing copy on 401/403/404/409/503 or any other failure.
 */
export async function postTrustReject(
  sessionToken: string,
  accountId: string,
): Promise<TrustActionResult> {
  return postTrustAction('/trust/reject-moderator', sessionToken, accountId);
}

/**
 * Appoints a basis or verified member as moderator (founder only).
 *
 * @param sessionToken - Bearer session of a founder.
 * @param accountId - Subject account id.
 * @returns The updated account snapshot.
 * @throws Error with visitor-facing copy on 401/403/404/409/503 or any other failure.
 */
export async function postTrustAppoint(
  sessionToken: string,
  accountId: string,
): Promise<TrustActionResult> {
  return postTrustAction('/trust/appoint-moderator', sessionToken, accountId);
}

const TRUST_PROPOSALS_LOAD_ERROR = 'Could not load moderator proposals. Please try again.';

/**
 * Fetches open moderator proposals for moderators.
 *
 * Hits same-origin `GET /trust/proposals` (Bearer). Next.js forbids a
 * `route.ts` beside `/moderate/proposals`, so the proxy lives at this path.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @returns The open-proposal list.
 * @throws Error with visitor-facing copy on 401/403/503, other non-2xx, a
 * network failure, or a body that fails {@link moderatorProposalsResponseSchema}.
 */
export async function fetchTrustProposals(sessionToken: string): Promise<ModeratorProposal[]> {
  try {
    const response = await fetch('/trust/proposals', {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    if (!response.ok) {
      throw new Error(TRUST_PROPOSALS_LOAD_ERROR);
    }
    return moderatorProposalsResponseSchema.parse(await response.json()).proposals;
  } catch {
    throw new Error(TRUST_PROPOSALS_LOAD_ERROR);
  }
}

const FUNDING_APPLY_ERROR = 'Could not submit your application. Please try again.';
const FUNDING_WITHDRAW_ERROR = 'Could not withdraw. Please try again.';
const FUNDING_APPLICATIONS_LOAD_ERROR = 'Could not load grant applications. Please try again.';
const FUNDING_APPLICATION_LOAD_ERROR = 'Could not load this application. Please try again.';
const FUNDING_PAYOUT_DAYS_LOAD_ERROR = 'Could not load the payout table. Please try again.';
const FUNDING_ACTION_ERROR = 'Could not update this member. Please try again.';
/**
 * Thrown by {@link postFundingAdmit} when the api answers 409
 * `All grant places are taken`: the current round has no free place.
 */
export const FUNDING_PLACES_FULL_ERROR = 'All grant places are taken';
const FUNDING_DAILY_ROSTER_LOAD_ERROR = 'Could not load daily payments. Please try again.';
const FUNDING_DAILY_ROSTER_SAVE_ERROR = 'funding.daily.saveError';

/** Exact api English mapped to catalog keys so the UI never shows that English. */
const DAILY_ROSTER_API_SAVE_ERRORS: Record<string, string> = {
  'Invalid comment': 'funding.daily.invalidComment',
  'Invalid payments switch': 'funding.daily.invalidSwitch',
  'Invalid address or amount': 'funding.daily.invalidRow',
  'Invalid person or amount': 'funding.daily.invalidPerson',
  'Address already listed': 'funding.daily.duplicate',
  'Unknown address': 'funding.daily.unknown',
  'Unknown person': 'funding.daily.unknownPerson',
  'Person has no Lightning address': 'funding.daily.noLightning',
};

const DAILY_ROSTER_SAVE_KEYS = new Set([
  'funding.daily.invalidComment',
  'funding.daily.invalidSwitch',
  'funding.daily.invalidRow',
  'funding.daily.invalidPerson',
  'funding.daily.duplicate',
  'funding.daily.unknown',
  'funding.daily.unknownPerson',
  'funding.daily.noLightning',
  FUNDING_DAILY_ROSTER_SAVE_ERROR,
]);

/**
 * Maps an api `{ error }` string to a daily-roster save catalog key.
 *
 * @param raw - Api English, or `null` when the body is not that envelope.
 * @returns A `funding.daily.*` key. Never the raw api English.
 */
function dailyRosterSaveErrorKey(raw: string | null): string {
  if (raw === null) {
    return FUNDING_DAILY_ROSTER_SAVE_ERROR;
  }
  return DAILY_ROSTER_API_SAVE_ERRORS[raw] ?? FUNDING_DAILY_ROSTER_SAVE_ERROR;
}

/**
 * Posts a daily-roster mutation and parses the returned {@link DailyRoster}.
 *
 * @param path - Same-origin proxy path.
 * @param session - Bearer session.
 * @param body - JSON body for the proxy.
 * @returns The updated roster.
 * @throws Error whose message is a `funding.daily.*` catalog key.
 */
async function postDailyRoster(path: string, session: string, body: unknown): Promise<DailyRoster> {
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      throw new Error(dailyRosterSaveErrorKey(await readApiError(response)));
    }
    return dailyRosterSchema.parse(await response.json());
  } catch (err) {
    if (err instanceof Error && DAILY_ROSTER_SAVE_KEYS.has(err.message)) {
      throw err;
    }
    throw new Error(FUNDING_DAILY_ROSTER_SAVE_ERROR);
  }
}

/**
 * Applies for the 21 gifts grant (verified and above).
 *
 * Hits same-origin `POST /funding/apply` (Bearer). Role `basis` is 403.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @returns The updated {@link OwnerFunding} object.
 * @throws Error with the API string on 400 `About me is required`,
 * `About me photo is required`, or `Location is required`. Other 401/403/409/503,
 * other non-2xx, a network failure, or a body that fails
 * {@link fundingApplyResponseSchema} use visitor-facing copy.
 */
export async function postFundingApply(sessionToken: string): Promise<OwnerFunding> {
  try {
    const response = await fetch('/funding/apply', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${sessionToken}`,
        'Content-Type': 'application/json',
        ...deviceTimeZoneHeader(),
      },
      body: JSON.stringify({}),
    });
    if (!response.ok) {
      if (response.status === 400) {
        const raw = await readApiError(response);
        throw new Error(raw === null ? FUNDING_APPLY_ERROR : raw);
      }
      throw new Error(FUNDING_APPLY_ERROR);
    }
    return fundingApplyResponseSchema.parse(await response.json()).funding;
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message === 'About me is required' ||
        err.message === 'About me photo is required' ||
        err.message === 'Location is required')
    ) {
      throw err;
    }
    throw new Error(FUNDING_APPLY_ERROR);
  }
}

/**
 * Withdraws the signed-in member's own grant: an open application, a trial,
 * or an admitted place. The place becomes free for someone else.
 *
 * Hits same-origin `POST /funding/withdraw` (Bearer, no body).
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @returns The updated {@link OwnerFunding} object (status `none`).
 * @throws Error `Unauthorized` on 401, so the caller signs the member out.
 * @throws Error `Conflict` on 409 (nothing to withdraw, or a staff decision at
 * the same moment), so the caller reloads the account.
 * @throws Error with visitor-facing copy on 403, 404 (an api without the
 * endpoint), 503, any other non-2xx, a network failure, or a body that fails
 * {@link fundingWithdrawResponseSchema}.
 */
export async function postFundingWithdraw(sessionToken: string): Promise<OwnerFunding> {
  try {
    const response = await fetch('/funding/withdraw', {
      method: 'POST',
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    if (response.status === 401) {
      throw new Error('Unauthorized');
    }
    if (response.status === 409) {
      throw new Error('Conflict');
    }
    if (!response.ok) {
      throw new Error(FUNDING_WITHDRAW_ERROR);
    }
    return fundingWithdrawResponseSchema.parse(await response.json()).funding;
  } catch (err) {
    if (err instanceof Error && (err.message === 'Unauthorized' || err.message === 'Conflict')) {
      throw err;
    }
    throw new Error(FUNDING_WITHDRAW_ERROR);
  }
}

/**
 * Fetches open grant applications for moderators.
 *
 * Hits same-origin `GET /funding/applications` (Bearer). Next.js forbids a
 * `route.ts` beside `/moderate/applications`, so the proxy lives at this path.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @returns The open-application list (oldest `appliedAt` first).
 * @throws Error with visitor-facing copy on 401/403/503, other non-2xx, a
 * network failure, or a body that fails {@link fundingApplicationsResponseSchema}.
 */
export async function fetchFundingApplications(
  sessionToken: string,
): Promise<FundingApplication[]> {
  try {
    const response = await fetch('/funding/applications', {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    if (!response.ok) {
      throw new Error(FUNDING_APPLICATIONS_LOAD_ERROR);
    }
    return fundingApplicationsResponseSchema.parse(await response.json()).applications;
  } catch {
    throw new Error(FUNDING_APPLICATIONS_LOAD_ERROR);
  }
}

/**
 * Fetches the seven-day payout table for moderators.
 *
 * Hits same-origin `GET /funding/payout-days` (Bearer). Next.js forbids a
 * `route.ts` beside `/moderate/payouts`, so the proxy lives at this path.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @returns The parsed payload (`days` plus `rows`), oldest day first.
 * @throws Error with visitor-facing copy on 401/403/503, other non-2xx, a
 * network failure, or a body that fails {@link fundingPayoutDaysResponseSchema}.
 */
export async function fetchFundingPayoutDays(sessionToken: string): Promise<FundingPayoutDays> {
  try {
    const response = await fetch('/funding/payout-days', {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    if (!response.ok) {
      throw new Error(FUNDING_PAYOUT_DAYS_LOAD_ERROR);
    }
    return fundingPayoutDaysResponseSchema.parse(await response.json());
  } catch {
    throw new Error(FUNDING_PAYOUT_DAYS_LOAD_ERROR);
  }
}

/**
 * Fetches one grant application for staff review.
 *
 * Hits same-origin `GET /funding/applications/:accountId` (Bearer).
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @param accountId - Subject account id.
 * @returns Account, grant, and living-room posts; posts that fail the note
 * schema are dropped and counted in one `console.warn`.
 * @throws Error with visitor-facing copy on 401/403/404/503, other non-2xx, a
 * network failure, or an envelope that fails {@link fundingApplicationDetailSchema}.
 */
export async function fetchFundingApplication(
  sessionToken: string,
  accountId: string,
): Promise<FundingApplicationDetail> {
  try {
    const response = await fetch(`/funding/applications/${encodeURIComponent(accountId)}`, {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    if (!response.ok) {
      throw new Error(FUNDING_APPLICATION_LOAD_ERROR);
    }
    return fundingApplicationDetailSchema.parse(await response.json());
  } catch {
    throw new Error(FUNDING_APPLICATION_LOAD_ERROR);
  }
}

/**
 * Posts a staff funding decision with the signed-in session.
 *
 * @param path - Same-origin proxy path.
 * @param sessionToken - Bearer session.
 * @param accountId - Subject account id.
 * @param mapPlacesFull - When true (admit only), a 409 whose `error` is
 *   exactly {@link FUNDING_PLACES_FULL_ERROR} throws that error.
 * @returns Parsed {@link FundingDecisionResult}.
 * @throws Error({@link FUNDING_PLACES_FULL_ERROR}) for that admit 409;
 *   Error with visitor-facing copy on any other failure.
 */
async function postFundingAction(
  path: string,
  sessionToken: string,
  accountId: string,
  mapPlacesFull: boolean,
): Promise<FundingDecisionResult> {
  let placesFull = false;
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${sessionToken}`,
        'Content-Type': 'application/json',
        ...deviceTimeZoneHeader(),
      },
      body: JSON.stringify({ accountId }),
    });
    if (mapPlacesFull && response.status === 409) {
      const body: unknown = await response.json().catch(() => null);
      if (
        typeof body === 'object' &&
        body !== null &&
        (body as { error?: unknown }).error === FUNDING_PLACES_FULL_ERROR
      ) {
        placesFull = true;
      }
    }
    if (!response.ok) {
      throw new Error(FUNDING_ACTION_ERROR);
    }
    return fundingDecisionResultSchema.parse(await response.json());
  } catch {
    throw new Error(placesFull ? FUNDING_PLACES_FULL_ERROR : FUNDING_ACTION_ERROR);
  }
}

/**
 * Admits a member to daily grant payouts (staff). Target pending or trial.
 *
 * @param sessionToken - Bearer session of at least moderator.
 * @param accountId - Subject account id.
 * @returns The updated account snapshot.
 * @throws Error({@link FUNDING_PLACES_FULL_ERROR}) when the round has no free
 * place; Error with visitor-facing copy on 401/403/404/other 409/503 or any
 * other failure.
 */
export async function postFundingAdmit(
  sessionToken: string,
  accountId: string,
): Promise<FundingDecisionResult> {
  return postFundingAction('/funding/admit', sessionToken, accountId, true);
}

/**
 * Rejects a grant application (staff). The subject may re-apply.
 *
 * @param sessionToken - Bearer session of at least moderator.
 * @param accountId - Subject account id.
 * @returns The updated account snapshot.
 * @throws Error with visitor-facing copy on 401/403/404/409/503 or any other failure.
 */
export async function postFundingReject(
  sessionToken: string,
  accountId: string,
): Promise<FundingDecisionResult> {
  return postFundingAction('/funding/reject', sessionToken, accountId, false);
}

/**
 * Fetches the daily payout roster for editors at least initiator
 * (initiator and founder).
 *
 * Hits same-origin `GET /funding/daily-roster` (Bearer). Next.js forbids a
 * `route.ts` beside `/grants/payments/comment`, `/grants/payments/amounts`,
 * and `/grants/payments/moderators`, so the proxy lives at this path.
 *
 * @param session - A bearer token from a completed challenge.
 * @returns The parsed {@link DailyRoster}.
 * @throws Error `'funding.daily.forbidden'` on 403 with api `Forbidden`.
 * @throws Error with visitor-facing copy on 401, other 403, 503, other non-2xx, a
 * network failure, or a body that fails {@link dailyRosterSchema}.
 */
export async function fetchDailyRoster(session: string): Promise<DailyRoster> {
  try {
    const response = await fetch('/funding/daily-roster', {
      headers: { Authorization: `Bearer ${session}` },
    });
    if (!response.ok) {
      if (response.status === 403 && (await readApiError(response)) === 'Forbidden') {
        throw new Error('funding.daily.forbidden');
      }
      throw new Error(FUNDING_DAILY_ROSTER_LOAD_ERROR);
    }
    return dailyRosterSchema.parse(await response.json());
  } catch (err) {
    if (err instanceof Error && err.message === 'funding.daily.forbidden') {
      throw err;
    }
    throw new Error(FUNDING_DAILY_ROSTER_LOAD_ERROR);
  }
}

/**
 * Saves the daily payout comment.
 *
 * Hits same-origin `POST /funding/daily-roster/comment` with `{ comment }`.
 *
 * @param session - Bearer session.
 * @param comment - Comment text as typed.
 * @returns The updated {@link DailyRoster}.
 * @throws Error whose message is a `funding.daily.*` catalog key. Maps
 * `Invalid comment` to `funding.daily.invalidComment`.
 */
export async function saveDailyRosterComment(
  session: string,
  comment: string,
): Promise<DailyRoster> {
  return postDailyRoster('/funding/daily-roster/comment', session, { comment });
}

/**
 * Sets whether daily payments are on.
 *
 * Hits same-origin `POST /funding/daily-roster/payments` with `{ enabled }`.
 *
 * @param session - Bearer session.
 * @param enabled - `true` to turn payments on, `false` to turn them off.
 * @returns The updated {@link DailyRoster}.
 * @throws Error whose message is a `funding.daily.*` catalog key. Maps
 * `Invalid payments switch` to `funding.daily.invalidSwitch`.
 */
export async function saveDailyRosterPayments(
  session: string,
  enabled: boolean,
): Promise<DailyRoster> {
  return postDailyRoster('/funding/daily-roster/payments', session, { enabled });
}

/**
 * Adds a recipient to the daily payout roster.
 *
 * Hits same-origin `POST /funding/daily-roster/recipients` with
 * `{ accountId, amountUsd }`.
 *
 * @param session - Bearer session.
 * @param accountId - Member account id.
 * @param amountUsd - Daily amount in USD.
 * @returns The updated {@link DailyRoster}.
 * @throws Error whose message is a `funding.daily.*` catalog key. Maps
 * `Invalid person or amount`, `Unknown person`, `Person has no Lightning address`,
 * and `Address already listed`.
 */
export async function addDailyRosterRecipient(
  session: string,
  accountId: string,
  amountUsd: number,
): Promise<DailyRoster> {
  return postDailyRoster('/funding/daily-roster/recipients', session, { accountId, amountUsd });
}

/**
 * Updates one daily-payout recipient amount.
 *
 * Hits same-origin `POST /funding/daily-roster/recipients/update` with
 * `{ address, amountUsd }`.
 *
 * @param session - Bearer session.
 * @param address - Recipient address already on the list.
 * @param amountUsd - New daily amount in USD.
 * @returns The updated {@link DailyRoster}.
 * @throws Error whose message is a `funding.daily.*` catalog key. Maps
 * `Invalid address or amount` and `Unknown address`.
 */
export async function updateDailyRosterRecipient(
  session: string,
  address: string,
  amountUsd: number,
): Promise<DailyRoster> {
  return postDailyRoster('/funding/daily-roster/recipients/update', session, {
    address,
    amountUsd,
  });
}

/**
 * Removes a recipient from the daily payout roster.
 *
 * Hits same-origin `POST /funding/daily-roster/recipients/delete` with
 * `{ address }`.
 *
 * @param session - Bearer session.
 * @param address - Recipient address to remove.
 * @returns The updated {@link DailyRoster}.
 * @throws Error whose message is a `funding.daily.*` catalog key. Maps
 * `Unknown address`.
 */
export async function deleteDailyRosterRecipient(
  session: string,
  address: string,
): Promise<DailyRoster> {
  return postDailyRoster('/funding/daily-roster/recipients/delete', session, { address });
}

/**
 * Adds a moderator to the stipend list.
 *
 * Hits same-origin `POST /funding/daily-roster/moderators` with
 * `{ accountId, amountUsd }`.
 *
 * @param session - Bearer session.
 * @param accountId - Member account id.
 * @param amountUsd - Daily stipend in USD.
 * @returns The updated {@link DailyRoster}.
 * @throws Error whose message is a `funding.daily.*` catalog key. Maps
 * `Invalid person or amount`, `Unknown person`, `Person has no Lightning address`,
 * and `Address already listed`.
 */
export async function addDailyRosterModerator(
  session: string,
  accountId: string,
  amountUsd: number,
): Promise<DailyRoster> {
  return postDailyRoster('/funding/daily-roster/moderators', session, { accountId, amountUsd });
}

/**
 * Updates one moderator stipend amount.
 *
 * Hits same-origin `POST /funding/daily-roster/moderators/update` with
 * `{ address, amountUsd }`.
 *
 * @param session - Bearer session.
 * @param address - Moderator address already on the list.
 * @param amountUsd - New daily stipend in USD.
 * @returns The updated {@link DailyRoster}.
 * @throws Error whose message is a `funding.daily.*` catalog key. Maps
 * `Invalid address or amount` and `Unknown address`.
 */
export async function updateDailyRosterModerator(
  session: string,
  address: string,
  amountUsd: number,
): Promise<DailyRoster> {
  return postDailyRoster('/funding/daily-roster/moderators/update', session, {
    address,
    amountUsd,
  });
}

/**
 * Removes a moderator from the stipend list.
 *
 * Hits same-origin `POST /funding/daily-roster/moderators/delete` with
 * `{ address }`.
 *
 * @param session - Bearer session.
 * @param address - Moderator address to remove.
 * @returns The updated {@link DailyRoster}.
 * @throws Error whose message is a `funding.daily.*` catalog key. Maps
 * `Unknown address`.
 */
export async function deleteDailyRosterModerator(
  session: string,
  address: string,
): Promise<DailyRoster> {
  return postDailyRoster('/funding/daily-roster/moderators/delete', session, { address });
}

/**
 * Sets whether moderator stipend payments are on.
 *
 * Hits same-origin `POST /funding/daily-roster/moderators/payments` with
 * `{ enabled }`.
 *
 * @param session - Bearer session.
 * @param enabled - `true` to turn moderator payments on, `false` to turn them off.
 * @returns The updated {@link DailyRoster}.
 * @throws Error whose message is a `funding.daily.*` catalog key. Maps
 * `Invalid payments switch` to `funding.daily.invalidSwitch`.
 */
export async function saveDailyRosterModeratorPayments(
  session: string,
  enabled: boolean,
): Promise<DailyRoster> {
  return postDailyRoster('/funding/daily-roster/moderators/payments', session, { enabled });
}

/**
 * Fetches given and received activity for the signed-in account.
 *
 * Hits same-origin `GET /me/activity` (Bearer). Totals include house gifts and
 * forum zaps and do not require a verified wallet.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @returns The {@link AccountActivity} payload.
 * @throws Error with visitor-facing copy when the api is unavailable or the
 * body fails {@link accountActivitySchema}.
 */
export async function fetchAccountActivity(sessionToken: string): Promise<AccountActivity> {
  try {
    const response = await fetch('/me/activity', {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    if (!response.ok) {
      throw new Error('Could not load gift stats. Please try again.');
    }
    return accountActivitySchema.parse(await response.json());
  } catch {
    throw new Error('Could not load gift stats. Please try again.');
  }
}

/**
 * Fetches given and received activity for a signed-in member profile.
 *
 * Hits same-origin `GET /forum/members/:id/activity` (Bearer).
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @param accountId - Member account id.
 * @returns The {@link AccountActivity} payload.
 * @throws {@link MissingRequirementsError} on 409 `missing_requirements`.
 * @throws Error with visitor-facing copy on 401/404, other non-2xx, or a body
 * that fails {@link accountActivitySchema}.
 */
export async function fetchMemberActivity(
  sessionToken: string,
  accountId: string,
): Promise<AccountActivity> {
  try {
    const response = await fetch(`/forum/members/${encodeURIComponent(accountId)}/activity`, {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    if (response.status === 409) {
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        throw new Error('Could not load gift stats. Please try again.');
      }
      const missing = parseMissingRequirements(body);
      if (missing !== null) {
        throw missing;
      }
      throw new Error('Could not load gift stats. Please try again.');
    }
    if (!response.ok) {
      throw new Error('Could not load gift stats. Please try again.');
    }
    return accountActivitySchema.parse(await response.json());
  } catch (err) {
    if (err instanceof MissingRequirementsError) {
      throw err;
    }
    throw new Error('Could not load gift stats. Please try again.');
  }
}

/**
 * Fetches given and received activity for a public view-key profile.
 *
 * Hits same-origin `GET /view-key/:viewKey/activity` (no auth).
 *
 * @param viewKey - 64 lowercase hex capability key.
 * @returns The {@link AccountActivity} payload.
 * @throws Error with visitor-facing copy when the api is unavailable or the
 * body fails {@link accountActivitySchema}. Callers that keep the profile card
 * on an activity failure should catch and treat both series as empty.
 */
export async function fetchViewActivity(viewKey: string): Promise<AccountActivity> {
  try {
    const response = await fetch(`/view-key/${encodeURIComponent(viewKey)}/activity`);
    if (!response.ok) {
      throw new Error('Could not load gift stats. Please try again.');
    }
    return accountActivitySchema.parse(await response.json());
  } catch {
    throw new Error('Could not load gift stats. Please try again.');
  }
}

/**
 * Fetches the public Fond totals for one handle.
 *
 * Reads the same-origin `GET /fonds/:username/summary` proxy. The proxy
 * answers 404 when the api has no Fond or when the handle is not the Fond's
 * own handle.
 *
 * @param username - Fond handle from the route (e.g. `tondo-fond`).
 * @returns The {@link FondSummary}, or `null` when the Fond is unknown (404).
 * @throws Error on any other non-2xx status or a body that fails validation.
 */
export async function fetchFondSummary(username: string): Promise<FondSummary | null> {
  const response = await fetch(`/fonds/${encodeURIComponent(username)}/summary`);
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`Failed to fetch Fond summary: ${response.status}`);
  }
  return fondSummarySchema.parse(await response.json());
}

/**
 * Fetches one page of the public Fond's completed payments, newest first.
 *
 * Reads the same-origin `GET /fonds/:username/payments` proxy. The proxy
 * answers 404 when the api has no Fond or when the handle is not the Fond's
 * own handle. `before` is the cursor from the previous page; omit it for the
 * first page.
 *
 * @param username - Fond handle from the route (e.g. `tondo-fond`).
 * @param before - Cursor for the following page, or `null` for the first page.
 * @returns The {@link FondPaymentList}, or `null` when the Fond is unknown (404).
 * @throws Error on any other non-2xx status or a body that fails validation.
 */
export async function fetchFondPayments(
  username: string,
  before?: string | null,
): Promise<FondPaymentList | null> {
  const query =
    before === undefined || before === null ? '' : `?before=${encodeURIComponent(before)}`;
  const response = await fetch(`/fonds/${encodeURIComponent(username)}/payments${query}`);
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new FondPaymentsError(response.status);
  }
  return fondPaymentListSchema.parse(await response.json());
}

/** One cursor-paginated page of the forum feed. */
export type ForumFeedPage = { messages: ForumMessage[]; nextCursor: string | null };

/**
 * Fetches one page of public top-level forum messages (newest first).
 *
 * Sends `GET /forum/messages` with an optional mode, optional hashtag (the
 * name without a leading `#`), optional country (ISO 3166-1 alpha-2; only
 * notes pinned in that country), and cursor and an always present limit (20
 * by default).
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @param args - Optional feed mode, hashtag name without `#`, country code,
 * page size, and non-empty page cursor.
 * @returns The validated page; rows that fail the note schema are dropped and
 * `nextCursor` is kept (`null` when the response omits it).
 * @throws Error with visitor-facing copy when the api is unavailable or the
 * envelope fails {@link forumListSchema}.
 */
export async function fetchMessages(
  sessionToken: string,
  args: {
    mode?: 'active' | 'unpaid' | 'all' | 'popular';
    limit?: number;
    cursor?: string | null;
    hashtag?: string;
    country?: string;
  } = {},
): Promise<ForumFeedPage> {
  try {
    const query = new URLSearchParams();
    if (args.mode !== undefined) {
      query.set('mode', args.mode);
    }
    if (args.hashtag !== undefined && args.hashtag !== '') {
      query.set('hashtag', args.hashtag);
    }
    if (args.country !== undefined && args.country !== '') {
      query.set('country', args.country);
    }
    query.set('limit', String(args.limit ?? 20));
    if (args.cursor !== undefined && args.cursor !== null && args.cursor !== '') {
      query.set('cursor', args.cursor);
    }
    const response = await fetch(`/forum/messages?${query.toString()}`, {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    if (response.status === 409) {
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        throw new Error('Could not load messages. Please try again.');
      }
      const missing = parseMissingRequirements(body);
      if (missing !== null) {
        throw missing;
      }
      throw new Error('Could not load messages. Please try again.');
    }
    if (!response.ok) {
      throw new Error('Could not load messages. Please try again.');
    }
    const page = forumListSchema.parse(await response.json());
    return { messages: page.messages, nextCursor: page.nextCursor ?? null };
  } catch (err) {
    if (err instanceof MissingRequirementsError) {
      throw err;
    }
    throw new Error('Could not load messages. Please try again.');
  }
}

/** 401 from the public active page. A later page sends the visitor to log in. */
export class PublicForumUnauthorizedError extends Error {
  constructor() {
    super('Could not load messages. Please try again.');
    this.name = 'PublicForumUnauthorizedError';
  }
}

/**
 * Active living-room page with no Authorization header.
 *
 * @param args - Page size (default 20) and optional cursor.
 * @returns The validated page; rows that fail the note schema are dropped.
 * @throws PublicForumUnauthorizedError on HTTP 401.
 * @throws Error when the api is unavailable or the envelope fails {@link forumListSchema}.
 */
export async function fetchPublicForumMessages(
  args: { limit?: number; cursor?: string | null } = {},
): Promise<ForumFeedPage> {
  const query = new URLSearchParams();
  query.set('mode', 'active');
  query.set('limit', String(args.limit ?? 20));
  if (args.cursor !== undefined && args.cursor !== null && args.cursor !== '') {
    query.set('cursor', args.cursor);
  }
  let response: Response;
  try {
    response = await fetch(`/forum/messages?${query.toString()}`);
  } catch {
    throw new Error('Could not load messages. Please try again.');
  }
  if (response.status === 401) {
    throw new PublicForumUnauthorizedError();
  }
  if (!response.ok) {
    throw new Error('Could not load messages. Please try again.');
  }
  try {
    const page = forumListSchema.parse(await response.json());
    return { messages: page.messages, nextCursor: page.nextCursor ?? null };
  } catch {
    throw new Error('Could not load messages. Please try again.');
  }
}

const HIDDEN_NOTES_ERROR = 'Could not load hidden notes. Please try again.';

/**
 * Fetches hidden forum notes for moderators.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @returns The hidden-note list.
 * @throws Error on HTTP 401 or 403.
 * @throws Error with visitor-facing copy when the api is unavailable or the
 * body fails {@link hiddenListSchema}.
 */
export async function listHiddenMessages(sessionToken: string): Promise<HiddenMessage[]> {
  let response: Response;
  try {
    response = await fetch('/forum/messages/hidden', {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
  } catch {
    throw new Error(HIDDEN_NOTES_ERROR);
  }
  if (response.status === 401 || response.status === 403) {
    throw new Error(`Failed to list hidden notes: ${response.status}`);
  }
  if (!response.ok) {
    throw new Error(HIDDEN_NOTES_ERROR);
  }
  try {
    return hiddenListSchema.parse(await response.json()).messages;
  } catch {
    throw new Error(HIDDEN_NOTES_ERROR);
  }
}

const PLACES_LOAD_ERROR = 'Could not load places. Please try again.';

/**
 * Fetches forum place pins for the signed-in session.
 *
 * Hits same-origin `GET /forum/messages/places` (Bearer).
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @returns Place rows from {@link forumPlacesResponseSchema}.
 * @throws Error with visitor-facing copy on a non-2xx status, a network
 * failure, or a body that fails {@link forumPlacesResponseSchema}.
 */
export async function fetchPlaces(sessionToken: string): Promise<ForumPlaceRow[]> {
  try {
    const response = await fetch('/forum/messages/places', {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    if (!response.ok) {
      throw new Error(PLACES_LOAD_ERROR);
    }
    return forumPlacesResponseSchema.parse(await response.json()).places;
  } catch {
    throw new Error(PLACES_LOAD_ERROR);
  }
}

/**
 * Fetches the public list of listed 21.gifts shops, newest first.
 *
 * Hits same-origin `GET /forum/messages/shops/public` without a session. A
 * row that does not match {@link publicShopSchema} is left out; the others
 * are kept.
 *
 * @param signal - Optional abort signal of the caller.
 * @returns The shops that match {@link publicShopSchema}.
 * @throws Error with visitor-facing copy on a non-2xx status, a network
 * failure, or a body without a `shops` array; the caller's abort is
 * rethrown unchanged.
 */
export async function fetchPublicShops(signal?: AbortSignal): Promise<PublicShop[]> {
  let body: unknown;
  try {
    const response = await fetch('/forum/messages/shops/public', {
      credentials: 'omit',
      ...(signal === undefined ? {} : { signal }),
    });
    if (!response.ok) {
      throw new Error(PLACES_LOAD_ERROR);
    }
    body = await response.json();
  } catch (error: unknown) {
    if (signal?.aborted === true) throw error;
    throw new Error(PLACES_LOAD_ERROR);
  }
  const parsed = publicShopsResponseSchema.safeParse(body);
  if (!parsed.success) {
    throw new Error(PLACES_LOAD_ERROR);
  }
  const shops: PublicShop[] = [];
  for (const row of parsed.data.shops) {
    const shop = publicShopSchema.safeParse(row);
    if (shop.success) shops.push(shop.data);
  }
  return shops;
}

/**
 * Signed-in single-note fetch (app path `/forum/messages/:id`).
 * Staff sessions receive soft-hidden rows; others get 404 → null.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @param id - Forum message UUID.
 * @returns The {@link ForumMessage}, or `null` when the id is unknown (404).
 * @throws Error with visitor-facing copy on other failures or schema mismatch.
 */
export async function fetchForumMessage(
  sessionToken: string,
  id: string,
): Promise<ForumMessage | null> {
  try {
    const response = await fetch(`/forum/messages/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    if (response.status === 404) {
      return null;
    }
    if (!response.ok) {
      throw new Error('Could not load messages. Please try again.');
    }
    return forumMessageSchema.parse(await response.json());
  } catch (err) {
    if (err instanceof Error && err.message === 'Could not load messages. Please try again.') {
      throw err;
    }
    /* Zod / network */
    throw new Error('Could not load messages. Please try again.');
  }
}

/**
 * Fetches one public forum message without a session (HTML note page).
 * Optional `sinceSats` waits on the api until the note has more sats (pay poll).
 * Optional `sinceReceivedSats` waits until a reply has more received sats.
 *
 * @param id - Forum message UUID.
 * @param opts - Optional `sinceSats` / `sinceReceivedSats` query and
 * `AbortSignal` for the fetch.
 * @returns The {@link ForumMessage}, or `null` when the id is unknown (404) or
 * the request was aborted.
 * @throws Error with visitor-facing copy on other failures or schema mismatch.
 */
export async function fetchPublicMessage(
  id: string,
  opts?: { sinceSats?: number; sinceReceivedSats?: number; signal?: AbortSignal },
): Promise<ForumMessage | null> {
  try {
    const sinceSats = opts?.sinceSats;
    const sinceReceivedSats = opts?.sinceReceivedSats;
    const path = `/public-messages/${encodeURIComponent(id)}`;
    const query: string[] = [];
    if (sinceSats !== undefined && Number.isInteger(sinceSats) && sinceSats >= 0) {
      query.push(`sinceSats=${sinceSats}`);
    }
    if (
      sinceReceivedSats !== undefined &&
      Number.isInteger(sinceReceivedSats) &&
      sinceReceivedSats >= 0
    ) {
      query.push(`sinceReceivedSats=${sinceReceivedSats}`);
    }
    const url = query.length === 0 ? path : `${path}?${query.join('&')}`;
    const signal = opts?.signal;
    const response = signal !== undefined ? await fetch(url, { signal }) : await fetch(url);
    if (response.status === 404) {
      return null;
    }
    if (!response.ok) {
      throw new Error('Could not load messages. Please try again.');
    }
    return forumMessageSchema.parse(await response.json());
  } catch (err) {
    if ((err instanceof Error && err.name === 'AbortError') || opts?.signal?.aborted) {
      return null;
    }
    if (err instanceof Error && err.message === 'Could not load messages. Please try again.') {
      throw err;
    }
    /* Zod / network */
    throw new Error('Could not load messages. Please try again.');
  }
}

/**
 * Fetches the public Nostr profile for an external forum author.
 *
 * HTTP 404, other non-OK responses, network failures, JSON failures, and
 * schema mismatch return `null`.
 *
 * @param id - Forum message UUID.
 * @returns The {@link ExternalAuthorProfile}, or `null`.
 * @throws Does not throw.
 */
export async function fetchExternalAuthorProfile(
  id: string,
): Promise<ExternalAuthorProfile | null> {
  try {
    const response = await fetch(`/public-messages/${encodeURIComponent(id)}/external-profile`);
    if (!response.ok) {
      return null;
    }
    const parsed = externalAuthorProfileSchema.safeParse(await response.json());
    if (!parsed.success) {
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

const EXTERNAL_AUTHOR_FEED_ERROR = 'Could not load messages. Please try again.';

/**
 * GET `{ messages }` for an external author's public posts, replies, shops, or credits.
 *
 * @param id - Forum message UUID.
 * @param kind - Path segment after the id.
 * @returns Items that pass {@link forumMessageSchema}; invalid items skipped.
 * @throws Visitor copy on non-OK, network, non-JSON, or a body that is not
 * `{ messages: array }`.
 */
async function fetchExternalAuthorFeed(
  id: string,
  kind: 'external-posts' | 'external-replies' | 'external-shops' | 'external-credits',
): Promise<ForumMessage[]> {
  try {
    const response = await fetch(`/public-messages/${encodeURIComponent(id)}/${kind}`);
    if (!response.ok) {
      throw new Error(EXTERNAL_AUTHOR_FEED_ERROR);
    }
    const body: unknown = await response.json();
    if (
      typeof body !== 'object' ||
      body === null ||
      !('messages' in body) ||
      !Array.isArray(body.messages)
    ) {
      throw new Error(EXTERNAL_AUTHOR_FEED_ERROR);
    }
    return forumMessageRowsSchema.parse(body.messages);
  } catch {
    throw new Error(EXTERNAL_AUTHOR_FEED_ERROR);
  }
}

/**
 * Fetches this external author's public posts without a session.
 *
 * Items that fail {@link forumMessageSchema} are skipped; none surviving
 * returns `[]`. HTTP 200 with an empty list returns `[]`. HTTP 404 is an
 * error (not empty). Does not send Authorization.
 *
 * @param id - Forum message UUID.
 * @returns Post list.
 * @throws Error with visitor-facing copy when the api is unavailable, the
 * id is unknown (404), the body is not JSON, or the body is not
 * `{ messages: array }`.
 */
export async function fetchExternalAuthorPosts(id: string): Promise<ForumMessage[]> {
  return fetchExternalAuthorFeed(id, 'external-posts');
}

/**
 * Fetches this external author's public shop notes without a session.
 *
 * Items that fail {@link forumMessageSchema} are skipped; none surviving
 * returns `[]`. HTTP 200 with an empty list returns `[]`. HTTP 404 is an
 * error (not empty). Does not send Authorization.
 *
 * @param id - Forum message UUID.
 * @returns Shop-note list.
 * @throws Error with visitor-facing copy when the api is unavailable, the
 * id is unknown (404), the body is not JSON, or the body is not
 * `{ messages: array }`.
 */
export async function fetchExternalAuthorShops(id: string): Promise<ForumMessage[]> {
  return fetchExternalAuthorFeed(id, 'external-shops');
}

/**
 * Fetches this external author's public credit notes without a session.
 *
 * Items that fail {@link forumMessageSchema} are skipped; none surviving
 * returns `[]`. HTTP 200 with an empty list returns `[]`. HTTP 404 is an
 * error (not empty). Does not send Authorization.
 *
 * @param id - Forum message UUID.
 * @returns Credit-note list.
 * @throws Error with visitor-facing copy when the api is unavailable, the
 * id is unknown (404), the body is not JSON, or the body is not
 * `{ messages: array }`.
 */
export async function fetchExternalAuthorCredits(id: string): Promise<ForumMessage[]> {
  return fetchExternalAuthorFeed(id, 'external-credits');
}

/**
 * Fetches this external author's public replies without a session.
 *
 * Items that fail {@link forumMessageSchema} are skipped; none surviving
 * returns `[]`. HTTP 200 with an empty list returns `[]`. HTTP 404 is an
 * error (not empty). Does not send Authorization.
 *
 * @param id - Forum message UUID.
 * @returns Reply list.
 * @throws Error with visitor-facing copy when the api is unavailable, the
 * id is unknown (404), the body is not JSON, or the body is not
 * `{ messages: array }`.
 */
export async function fetchExternalAuthorReplies(id: string): Promise<ForumMessage[]> {
  return fetchExternalAuthorFeed(id, 'external-replies');
}

/**
 * Resolves a public short code (`/l/<8 hex>`) to a message or member id.
 *
 * Invalid codes, non-OK responses, and unexpected bodies return `null`.
 * Network and JSON failures return `null` and do not throw.
 *
 * @param code - Eight hex characters (case-insensitive).
 * @returns The kind and lowercased id, or `null`.
 * @throws Does not throw.
 */
export async function fetchShortLink(
  code: string,
): Promise<{ kind: 'message' | 'member'; id: string } | null> {
  if (!/^[0-9a-f]{8}$/i.test(code)) {
    return null;
  }
  try {
    const response = await fetch(`/links/${encodeURIComponent(code)}`);
    if (!response.ok) {
      return null;
    }
    const body: unknown = await response.json();
    const path = shortLinkPath(body);
    if (path === null) {
      return null;
    }
    const kind = path.startsWith('/messages/') ? 'message' : 'member';
    const id = path.slice(path.lastIndexOf('/') + 1);
    return { kind, id };
  } catch {
    return null;
  }
}

/**
 * Fetches live replies for one public forum note without a session (HTML thread).
 * Items that fail {@link forumMessageSchema} are skipped; none surviving
 * returns `[]`. HTTP 200 with an empty list returns `[]`. HTTP 404 is an
 * error (not empty): the parent GET already 404s unknown ids.
 *
 * @param id - Parent forum message UUID.
 * @returns Reply list oldest-first with the parent note's `hearts` newest
 * first (Damus authors may omit role; schema defaults to basis). A missing
 * `hearts` field is `[]`.
 * @throws Error with visitor-facing copy when the api is unavailable, the
 * id is unknown (404), the body is not JSON, or the body is not
 * `{ messages: array }`.
 */
export async function fetchPublicReplies(id: string): Promise<ForumReplies> {
  try {
    const response = await fetch(`/public-messages/${encodeURIComponent(id)}/replies`);
    if (!response.ok) {
      throw new Error('Could not load messages. Please try again.');
    }
    const body: unknown = await response.json();
    if (
      typeof body !== 'object' ||
      body === null ||
      !('messages' in body) ||
      !Array.isArray(body.messages)
    ) {
      throw new Error('Could not load messages. Please try again.');
    }
    const parsed = forumRepliesSchema.parse(body);
    return withReplyHearts(parsed.messages, parsed.hearts);
  } catch {
    throw new Error('Could not load messages. Please try again.');
  }
}

/**
 * Attaches the parent note's paid hearts to a reply array.
 *
 * The property is non-enumerable so existing callers and tests that compare
 * the reply rows as a plain array keep their meaning, while `.hearts` is
 * still available everywhere.
 *
 * @param messages - Parsed replies, oldest first.
 * @param hearts - Paid hearts, newest first.
 * @returns The same array with `hearts` attached.
 */
function withReplyHearts(messages: ForumMessage[], hearts: HeartSender[]): ForumReplies {
  Object.defineProperty(messages, 'hearts', {
    value: hearts,
    enumerable: false,
    configurable: true,
  });
  return messages;
}

/**
 * Fetches replies for one forum note (oldest first).
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @param id - Parent forum message UUID.
 * @returns Reply list oldest-first with the parent note's `hearts` newest
 * first (Damus authors may omit role; schema defaults to basis). A missing
 * `hearts` field is `[]`. Items that fail {@link forumMessageSchema} are
 * skipped; none surviving returns an empty list.
 * @throws Error with visitor-facing copy when the api is unavailable, the
 * body is not JSON, or the body is not `{ messages: array }`.
 */
export async function fetchReplies(sessionToken: string, id: string): Promise<ForumReplies> {
  try {
    const response = await fetch(`/forum/messages/${encodeURIComponent(id)}/replies`, {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    if (!response.ok) {
      throw new Error('Could not load messages. Please try again.');
    }
    const body: unknown = await response.json();
    if (
      typeof body !== 'object' ||
      body === null ||
      !('messages' in body) ||
      !Array.isArray(body.messages)
    ) {
      throw new Error('Could not load messages. Please try again.');
    }
    const parsed = forumRepliesSchema.parse(body);
    const messages = parsed.messages;
    const hearts: HeartSender[] = parsed.hearts;
    return withReplyHearts(messages, hearts);
  } catch {
    throw new Error('Could not load messages. Please try again.');
  }
}

type ForumPostStill = {
  contentType: string;
  data: string;
  takenAt?: string | null;
};

/**
 * Ask fields for a top-level note. Both must be present; replies omit them.
 * `goalAmount` is the trimmed draft (a comma stays a comma).
 * `goalRepayable` is sent only when it is `true` and the ask fields are sent.
 *
 * @param inReplyTo - Parent id when posting a reply.
 * @param goalCurrency - Typed Ask unit, or omitted.
 * @param goalAmount - Typed Ask amount, or omitted.
 * @param goalRepayable - Credit Ask flag, or omitted for a donation.
 * @returns Both fields (and `goalRepayable` when true), or `null` when they must not be sent.
 */
function forumAskGoalFields(
  inReplyTo: string | undefined,
  goalCurrency: ForumGoalCurrency | undefined,
  goalAmount: string | undefined,
  goalRepayable?: true,
  goalTermDays?: number,
): {
  goalCurrency: ForumGoalCurrency;
  goalAmount: string;
  goalRepayable?: true;
  goalTermDays?: number;
} | null {
  if (inReplyTo !== undefined) {
    return null;
  }
  if (goalCurrency === undefined || goalAmount === undefined) {
    return null;
  }
  const amount = goalAmount.trim();
  if (amount === '') {
    return null;
  }
  return {
    goalCurrency,
    goalAmount: amount,
    ...(goalRepayable === true ? { goalRepayable: true as const } : {}),
    ...(goalRepayable === true && typeof goalTermDays === 'number' ? { goalTermDays } : {}),
  };
}

/**
 * Posts a new public forum message (text and/or up to ten photos), or a reply.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @param input - Trimmed text, optional legacy `photo`, optional `photos`,
 * optional `inReplyTo` parent id (thread composer only; omit for top-level
 * notes), optional `goalCurrency` plus `goalAmount` (top-level Ask; omitted
 * on replies and when either is unset; never `goalSats`), optional
 * `goalRepayable: true` on a credit Ask (omitted on a donation), and optional
 * `place` pin (omit when unset; replies must not send it), and optional
 * `shopUsername` (omit when unset; a leading `@` is stripped).
 * @returns The created {@link ForumMessage}.
 * @throws {@link NoteDeletedError} on 404 unless the api error is exactly
 * `No account with that username`.
 * @throws {@link PostFeeRequiredError} on 403 (the post or reply needs a
 * Bitcoin payment), with the api error string when present.
 * @throws Error when the api rejects the body (400 or 429), or on 404
 * whose error is exactly `No account with that username` — the api
 * error string when present, otherwise a fallback — {@link MissingRequirementsError}
 * on 409, on any other non-2xx status, or when the body fails
 * {@link forumMessageSchema} validation.
 */
export async function postMessage(
  sessionToken: string,
  input: {
    text: string;
    photo?: ForumPostStill;
    photos?: ForumPostStill[];
    inReplyTo?: string;
    goalCurrency?: ForumGoalCurrency;
    goalAmount?: string;
    goalRepayable?: true;
    goalTermDays?: number;
    place?: ForumPlacePin;
    shopUsername?: string;
  },
): Promise<ForumMessage> {
  const sourceStills =
    input.photos !== undefined
      ? input.photos.slice(0, 10)
      : input.photo !== undefined
        ? [input.photo]
        : [];
  const stills = sourceStills.map((still) => ({
    contentType: still.contentType,
    data: still.data,
    ...(typeof still.takenAt === 'string' && still.takenAt.trim() !== ''
      ? { takenAt: still.takenAt }
      : {}),
  }));
  const inReplyTo =
    input.inReplyTo !== undefined && input.inReplyTo !== '' ? input.inReplyTo : undefined;
  const askGoal = forumAskGoalFields(
    inReplyTo,
    input.goalCurrency,
    input.goalAmount,
    input.goalRepayable,
    input.goalTermDays,
  );
  const shopUsername = input.shopUsername?.trim().replace(/^@/, '') ?? '';
  const response = await fetch('/forum/messages', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
      ...deviceTimeZoneHeader(),
    },
    body: JSON.stringify({
      text: input.text,
      ...(stills.length === 0 ? {} : { photo: stills[0], photos: stills }),
      ...(inReplyTo !== undefined ? { inReplyTo } : {}),
      ...(askGoal === null ? {} : askGoal),
      ...(inReplyTo === undefined && input.place !== undefined ? { place: input.place } : {}),
      ...(shopUsername === '' ? {} : { shopUsername }),
    }),
  });
  if (response.status === 400 || response.status === 429) {
    const raw = await readApiError(response);
    throw new Error(raw === null ? 'Could not post your message' : toUserFacingError(raw));
  }
  if (response.status === 403) {
    const raw = await readApiError(response);
    throw new PostFeeRequiredError(
      raw === null ? 'A reply needs a Bitcoin payment' : toUserFacingError(raw),
    );
  }
  if (response.status === 409) {
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new Error('Could not post your message');
    }
    const missing = parseMissingRequirements(body);
    if (missing !== null) {
      throw missing;
    }
    throw new Error('Could not post your message');
  }
  if (response.status === 404) {
    const raw = await readApiError(response);
    if (raw === 'No account with that username') {
      throw new Error(toUserFacingError(raw));
    }
    throw new NoteDeletedError();
  }
  if (!response.ok) {
    throw new Error('Could not post your message');
  }
  const created = forumMessageSchema.parse(await response.json());
  if (inReplyTo === undefined) {
    logInteraction(
      'post_created',
      { messageId: created.id, photos: stills.length, ask: askGoal !== null },
      sessionToken,
    );
  } else {
    logInteraction('reply_created', { messageId: created.id, parentId: inReplyTo }, sessionToken);
  }
  return created;
}

/**
 * Posts a forum message with a video file (multipart) and optional poster.
 *
 * @param sessionToken - Bearer session.
 * @param input - Text, video file, optional JPEG poster, optional
 * `goalCurrency` plus `goalAmount` (omitted from the form when either is
 * unset; never `goalSats`), optional `goalRepayable: true` on a credit Ask,
 * and optional `place` pin (omit when unset; form fields only when set),
 * and optional `shopUsername` (omit when unset; a leading `@` is stripped).
 * @returns The created {@link ForumMessage}.
 * @throws {@link PostFeeRequiredError} on 403 (the post needs a Bitcoin payment).
 * @throws Error when the api rejects the body (400, 404, or 429) — the api error
 * string when present, otherwise a fallback — on any other non-2xx status, or
 * when the body fails {@link forumMessageSchema} validation.
 */
export async function postMessageVideo(
  sessionToken: string,
  input: {
    text: string;
    video: File;
    poster?: Blob;
    goalCurrency?: ForumGoalCurrency;
    goalAmount?: string;
    goalRepayable?: true;
    goalTermDays?: number;
    place?: ForumPlacePin;
    shopUsername?: string;
  },
): Promise<ForumMessage> {
  const form = new FormData();
  form.set('text', input.text);
  form.set('video', input.video);
  if (input.poster !== undefined) {
    form.set('poster', input.poster, 'poster.jpg');
  }
  const askGoal = forumAskGoalFields(
    undefined,
    input.goalCurrency,
    input.goalAmount,
    input.goalRepayable,
    input.goalTermDays,
  );
  if (askGoal !== null) {
    form.set('goalCurrency', askGoal.goalCurrency);
    form.set('goalAmount', askGoal.goalAmount);
    if (askGoal.goalRepayable === true) {
      form.set('goalRepayable', 'true');
    }
    if (typeof askGoal.goalTermDays === 'number') {
      form.set('goalTermDays', String(askGoal.goalTermDays));
    }
  }
  if (input.place !== undefined) {
    form.set('placeLat', String(input.place.lat));
    form.set('placeLng', String(input.place.lng));
    if (typeof input.place.label === 'string') {
      form.set('placeLabel', input.place.label);
    }
    const address = input.place.address;
    if (address !== undefined && address !== null) {
      form.set('placeStreet', address.street);
      form.set('placeHouseNumber', address.houseNumber);
      form.set('placePostalCode', address.postalCode);
      form.set('placeCity', address.city);
      form.set('placeCountry', address.country);
    }
  }
  const shopUsername = input.shopUsername?.trim().replace(/^@/, '') ?? '';
  if (shopUsername !== '') {
    form.set('shopUsername', shopUsername);
  }
  const response = await fetch('/forum/messages', {
    method: 'POST',
    headers: { Authorization: `Bearer ${sessionToken}`, ...deviceTimeZoneHeader() },
    body: form,
  });
  if (response.status === 400 || response.status === 404 || response.status === 429) {
    const raw = await readApiError(response);
    throw new Error(raw === null ? 'Could not post your message' : toUserFacingError(raw));
  }
  if (response.status === 403) {
    throw new PostFeeRequiredError('Could not post your message');
  }
  if (response.status === 409) {
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new Error('Could not post your message');
    }
    const missing = parseMissingRequirements(body);
    if (missing !== null) {
      throw missing;
    }
    throw new Error('Could not post your message');
  }
  if (!response.ok) {
    throw new Error('Could not post your message');
  }
  const created = forumMessageSchema.parse(await response.json());
  logInteraction(
    'post_created',
    { messageId: created.id, video: true, ask: askGoal !== null },
    sessionToken,
  );
  return created;
}

/**
 * Loads the official platform profile note so a basis account can invoice
 * 1 sat to 21.gifts before posting or replying, and whether this member's
 * next top-level post is their free first post.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @returns `{ messageId, sats }` for `POST /messages/:id/invoice`, plus
 * `firstPostFree` (true only when the api sends `true`).
 * @throws Error with collapsed visitor copy on non-2xx, or when the body is
 * not `{ messageId, sats }`.
 */
export async function fetchComposeTarget(
  sessionToken: string,
): Promise<{ messageId: string; sats: number; firstPostFree: boolean }> {
  const response = await fetch('/messages/compose-target', {
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
  if (!response.ok) {
    const raw = await readApiError(response);
    throw new Error(raw === null ? 'Could not start the Bitcoin payment' : toUserFacingError(raw));
  }
  const body: unknown = await response.json();
  if (
    typeof body !== 'object' ||
    body === null ||
    typeof (body as { messageId?: unknown }).messageId !== 'string' ||
    typeof (body as { sats?: unknown }).sats !== 'number'
  ) {
    throw new Error('Could not start the Bitcoin payment');
  }
  return {
    messageId: (body as { messageId: string }).messageId,
    sats: (body as { sats: number }).sats,
    firstPostFree: (body as { firstPostFree?: unknown }).firstPostFree === true,
  };
}

/**
 * Requests a BOLT11 invoice to pay a public forum message.
 *
 * Does not increment the message `sats` total — that updates only after the
 * payment is confirmed on the api.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @param messageId - Forum message UUID from the public JSON.
 * @param sats - Whole satoshis to pay (≥ 1).
 * @param text - Optional NIP-57 comment shown as the gift reply body.
 * @param shown - Fiat on screen for these sats. Stored with the payment and not recomputed.
 * @param heart - When true, the body includes `heart: true` (a heart of `sats`
 *   with
 *   no comment). Omitted by existing callers.
 * @returns `{ pr, amountSats }` for the in-app wallet. The body may also carry
 *   `sparkInvoice`, which the in-app wallet pays instead of `pr` (`pr` when the
 *   wallet refuses it, except for a heart, which is paid by the Spark invoice
 *   only).
 * @throws {@link NoteDeletedError} on 404 (missing or deleted invoice target).
 * @throws {@link WalletRequiredError} or {@link CannotReceiveError} on a 400 with that `code`.
 * @throws Error with collapsed visitor copy on 400/403/429/503 (and other
 * non-2xx), {@link MissingRequirementsError} or {@link CreditClosedError} on 409,
 * or when the body fails
 * {@link messageInvoiceSchema}. A 403 `SUNDAY_REST` keeps that code in the
 * thrown message so a heart click can show the Sunday copy. A 503
 * `HEART_UNAVAILABLE` (the api cannot issue a heart as a fee-free Spark
 * invoice) keeps that code in the thrown message the same way.
 */
export async function postMessageInvoice(
  sessionToken: string,
  messageId: string,
  sats: number,
  text?: string,
  shown?: {
    amountUsd: string | null;
    amountChf: string | null;
    amountEur: string | null;
    amountPhp: string | null;
  },
  heart?: boolean,
): Promise<MessageInvoice> {
  const response = await fetch(`/messages/${encodeURIComponent(messageId)}/invoice`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
      ...deviceTimeZoneHeader(),
    },
    body: JSON.stringify({
      sats,
      ...(text === undefined || text === '' ? {} : { text }),
      ...(shown === undefined ? {} : shown),
      ...(heart === true ? { heart: true } : {}),
    }),
  });
  await throwIfWalletAnswer(response);
  if (response.status === 400 || response.status === 403 || response.status === 429) {
    const raw = await readApiError(response);
    throw new Error(raw === null ? 'Could not start the Bitcoin payment' : toUserFacingError(raw));
  }
  if (response.status === 409) {
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new Error('Could not start the Bitcoin payment');
    }
    const missing = parseMissingRequirements(body);
    if (missing !== null) {
      throw missing;
    }
    const conflict = body as { code?: unknown; error?: unknown };
    if (conflict.code === 'credit_closed' || conflict.error === 'credit_closed') {
      throw new CreditClosedError();
    }
    throw new Error('Could not start the Bitcoin payment');
  }
  if (response.status === 404) {
    throw new NoteDeletedError();
  }
  if (response.status === 503) {
    const raw = await readApiError(response);
    throw new Error(
      raw === HEART_UNAVAILABLE_CODE
        ? HEART_UNAVAILABLE_CODE
        : 'Could not start the Bitcoin payment',
    );
  }
  if (!response.ok) {
    throw new Error('Could not start the Bitcoin payment');
  }
  return messageInvoiceSchema.parse(await response.json());
}

const repaymentLineSchema = z.object({
  dayIndex: z.number().int().nonnegative(),
  dueOn: z.string().nullable(),
  accountId: z.string(),
  name: z.string(),
  username: z.string().nullable(),
  amount: z.string().nullable(),
  sats: z.number().int().nonnegative().nullable(),
  /** Optional while an older api omits how much of this line was already paid. */
  paidSats: z.number().int().nonnegative().optional(),
  /** Optional while an older api omits the paid loan-currency amount. */
  paidAmount: z.string().nullable().optional(),
  /** Optional until every deployed api includes the live sats value for due fiat shares. */
  dueSats: z.number().int().nonnegative().nullable().optional().default(null),
  status: z.enum(['scheduled', 'due', 'paid']),
  /** Optional until every deployed api marks a due line whose giver cannot receive. */
  waiting: z.boolean().optional(),
  via: z.literal('lightning'),
});

const repaymentLedgerSchema = z.object({
  currency: z.enum(['BTC', 'USD', 'CHF', 'EUR', 'PHP']),
  fundedAt: z.string().nullable(),
  /** Optional while an older api omits the final collecting timestamp. */
  closedAt: z.string().nullable().optional(),
  startsOn: z.string().nullable().optional(),
  termDays: z.number().int(),
  daysDue: z.number().int().nonnegative(),
  daysPaid: z.number().int().nonnegative(),
  /** Optional until every deployed api counts the `waiting` lines. */
  waitingShares: z.number().int().nonnegative().optional(),
  unassignedSats: z.number().int().nonnegative(),
  givers: z.array(
    z.object({
      accountId: z.string(),
      name: z.string(),
      username: z.string().nullable(),
      givenSats: z.number().int().nonnegative(),
      givenAmount: z.string().nullable(),
      /** Optional until every deployed api includes receiver availability. */
      canReceive: z.boolean().optional().default(true),
    }),
  ),
  repayments: z.array(repaymentLineSchema),
  next: z
    .object({
      dayIndex: z.number().int().nonnegative(),
      sats: z.number().int().nonnegative(),
      recipientAccountId: z.string(),
    })
    .nullable(),
});

/**
 * Public credit ledger from `GET /messages/:id/repayment`.
 * `givers[].canReceive` defaults to true while older api bodies omit it;
 * `repayments[].waiting` marks a due line whose giver cannot receive. Newer
 * bodies also carry collecting `closedAt` and each line's paid sats/amount.
 */
export type RepaymentLedger = z.infer<typeof repaymentLedgerSchema>;

/**
 * One row of {@link RepaymentLedger}; `dueSats` defaults to null while older
 * api bodies omit it; `paidSats` and `paidAmount` describe partial payment.
 */
export type RepaymentLine = z.infer<typeof repaymentLineSchema>;

/**
 * Loads who gave what and the bitcoin repayment plan. No session.
 *
 * @param messageId - Credit note id.
 * @returns The ledger, or null when the note is not a credit or the body is unusable.
 */
export async function getRepayment(messageId: string): Promise<RepaymentLedger | null> {
  try {
    const response = await fetch(`/messages/${encodeURIComponent(messageId)}/repayment`);
    if (!response.ok) {
      return null;
    }
    return repaymentLedgerSchema.parse(await response.json());
  } catch {
    return null;
  }
}

const myLoanSchema = z.object({
  messageId: z.string(),
  text: z.string(),
  createdAt: z.string(),
  goalSats: z.number().int().positive(),
  sats: z.number().int().nonnegative(),
  goalCurrency: z.enum(FORUM_GOAL_CURRENCIES),
  goalAmount: z.string(),
  goalAmountUsd: fiatAmountSchema,
  goalAmountChf: fiatAmountSchema,
  goalAmountEur: fiatAmountSchema,
  goalAmountPhp: fiatAmountSchema,
  amountUsd: fiatAmountSchema,
  amountChf: fiatAmountSchema,
  amountEur: fiatAmountSchema,
  amountPhp: fiatAmountSchema,
  termDays: z.number().int().positive(),
  fundedAt: z.string().nullable(),
  /** Optional while an older api omits the final collecting timestamp. */
  closedAt: z.string().nullable().optional(),
  /** Most the author can repay now, in sats; null when a fiat rate is unavailable. */
  maxSats: z.number().int().nonnegative().nullable().optional(),
  /** Most the author can repay now in the fiat loan currency, otherwise null. */
  maxAmount: z.string().nullable().optional(),
  daysDue: z.number().int().nonnegative(),
  daysPaid: z.number().int().nonnegative(),
  repaidSats: z.number().int().nonnegative(),
  /** Paid plus currently priced unpaid sats; null for a fiat loan without a rate. */
  totalSats: z.number().int().nonnegative().nullable(),
  due: z.object({
    /** Currently payable sats; null for a fiat loan without a rate. */
    payableSats: z.number().int().nonnegative().nullable(),
    payablePeople: z.number().int().nonnegative(),
    /** Waiting sats; null for a fiat loan without a rate. */
    waitingSats: z.number().int().nonnegative().nullable(),
    waitingPeople: z.number().int().nonnegative(),
    /** Optional until every deployed api counts the waiting shares. */
    waitingShares: z.number().int().nonnegative().optional(),
    behindDays: z.number().int().nonnegative(),
    payableAmount: z.string().nullable(),
    waitingAmount: z.string().nullable(),
    lastPayment: z.boolean(),
  }),
  next: z
    .object({
      dueOn: z.string(),
      sats: z.number().int().nonnegative().nullable(),
      amount: z.string().nullable(),
    })
    .nullable(),
});

const myLoansSchema = z.object({
  sundayRest: z.boolean(),
  loans: z.array(myLoanSchema),
  /** Optional until every deployed api reports repayments owed to a caller who cannot receive. */
  lenderWaiting: z
    .object({
      shares: z.number().int().nonnegative(),
      loans: z.number().int().nonnegative(),
      sats: z.number().int().nonnegative().nullable(),
    })
    .optional(),
});

/**
 * `GET /me/loans` body. `lenderWaiting` counts the due shares owed to the
 * caller while the caller cannot receive (all zero when they can).
 */
export type MyLoans = z.infer<typeof myLoansSchema>;

/** One loan of {@link MyLoans}. */
export type MyLoan = MyLoans['loans'][number];

/**
 * Loads the signed-in member's loans that are still collecting or being repaid.
 *
 * @param sessionToken - Bearer session of the member.
 * @returns The member's live loans and the current Sunday-rest flag.
 * @throws Error `Could not load your loans` on any non-2xx response, network
 *   failure, or invalid body.
 */
export async function getMyLoans(sessionToken: string): Promise<MyLoans> {
  try {
    const response = await fetch('/me/loans', {
      headers: { Authorization: `Bearer ${sessionToken}`, ...deviceTimeZoneHeader() },
    });
    if (!response.ok) {
      throw new Error('Could not load your loans');
    }
    return myLoansSchema.parse(await response.json());
  } catch {
    throw new Error('Could not load your loans');
  }
}

const repaymentBillSchema = z.object({
  dayIndex: z.number().int().nonnegative(),
  recipientAccountId: z.string(),
  name: z.string(),
  username: z.string().nullable(),
  amountSats: z.number().int().positive(),
  amount: z.string().nullable(),
  pr: z.string().min(1),
  sparkInvoice: z.string().min(1).nullable().optional().default(null),
});

const repaymentWaitingSchema = repaymentBillSchema.omit({ pr: true, sparkInvoice: true });

const repaymentDueSchema = z.object({
  bills: z.array(repaymentBillSchema),
  waiting: z.array(repaymentWaitingSchema),
});

const repaymentCloseSchema = z.object({
  fundedAt: z.string().nullable(),
  closedAt: z.string(),
  collectedSats: z.number().int().nonnegative(),
  collectedAmount: z.string().nullable(),
});

const repaymentPrepaySchema = repaymentDueSchema.extend({
  /** Sum of bills only; zero when every allocated share is waiting. */
  amountSats: z.number().int().nonnegative(),
  amount: z.string().nullable(),
});

/** Machine-readable refusal returned by a close or free-amount repayment request. */
export type LoanRepaymentErrorCode =
  | 'amount_too_high'
  | 'too_many_shares'
  | 'invalid_amount'
  | 'nothing_due'
  | 'sunday_rest'
  | 'payment_open'
  | 'rate_limited'
  | 'service_unavailable'
  | 'request_failed';

/** Typed error thrown by a close or free-amount repayment request. */
export class LoanRepaymentError extends Error {
  readonly code: LoanRepaymentErrorCode;
  readonly status: number;
  readonly maxSats: number | null;
  readonly maxAmount: string | null;

  /**
   * @param code - Stable client-facing refusal code.
   * @param status - Upstream HTTP status.
   * @param maxSats - Current maximum in sats for max-related errors.
   * @param maxAmount - Current maximum in the fiat loan currency for max-related errors.
   */
  constructor(
    code: LoanRepaymentErrorCode,
    status: number,
    maxSats: number | null = null,
    maxAmount: string | null = null,
  ) {
    super(code);
    this.name = 'LoanRepaymentError';
    this.code = code;
    this.status = status;
    this.maxSats = maxSats;
    this.maxAmount = maxAmount;
  }
}

/** Successful `POST /messages/:id/repayment/close` body. */
export type LoanClose = z.infer<typeof repaymentCloseSchema>;

/** Successful free-amount `POST /messages/:id/repayment` body. */
export type LoanPrepay = z.infer<typeof repaymentPrepaySchema>;

async function throwLoanRepaymentError(response: Response): Promise<never> {
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // The status still supplies a typed fallback below.
  }
  if (response.status === 409) {
    const missing = parseMissingRequirements(body);
    if (missing !== null) {
      throw missing;
    }
  }
  const record =
    typeof body === 'object' && body !== null
      ? (body as {
          code?: unknown;
          error?: unknown;
          maxSats?: unknown;
          maxAmount?: unknown;
        })
      : null;
  const rawMaxSats = record?.maxSats;
  const maxSats =
    typeof rawMaxSats === 'number' && Number.isSafeInteger(rawMaxSats) && rawMaxSats >= 0
      ? rawMaxSats
      : null;
  const maxAmount = typeof record?.maxAmount === 'string' ? record.maxAmount : null;
  if (record?.code === 'amount_too_high' || record?.code === 'too_many_shares') {
    throw new LoanRepaymentError(record.code, response.status, maxSats, maxAmount);
  }
  if (record?.code === 'invalid_amount') {
    throw new LoanRepaymentError('invalid_amount', response.status);
  }
  if (record?.error === 'Nothing is due') {
    throw new LoanRepaymentError('nothing_due', response.status);
  }
  if (record?.error === 'SUNDAY_REST' || record?.code === 'SUNDAY_REST') {
    throw new LoanRepaymentError('sunday_rest', response.status);
  }
  if (record?.error === 'A payment for this share is still open') {
    throw new LoanRepaymentError('payment_open', response.status);
  }
  if (response.status === 429) {
    throw new LoanRepaymentError('rate_limited', response.status);
  }
  if (response.status === 503) {
    throw new LoanRepaymentError('service_unavailable', response.status);
  }
  throw new LoanRepaymentError('request_failed', response.status);
}

/**
 * `POST /messages/:id/repayment/due` body; a missing bill `sparkInvoice` defaults to null.
 */
export type RepaymentDue = z.infer<typeof repaymentDueSchema>;

/** One bill of {@link RepaymentDue}. */
export type RepaymentBill = RepaymentDue['bills'][number];

/** One recipient whose wallet cannot receive a due or prepaid share yet. */
export type RepaymentWaiting = RepaymentDue['waiting'][number];

/**
 * Permanently stops a loan from collecting without changing its repayment plan.
 *
 * @param sessionToken - Bearer session of the credit's author.
 * @param messageId - Credit note id.
 * @returns The final collecting state and collected amounts.
 * @throws {@link MissingRequirementsError} on a matching 409 response, otherwise
 *   a typed {@link LoanRepaymentError} on a refusal.
 */
export async function closeLoan(sessionToken: string, messageId: string): Promise<LoanClose> {
  const response = await fetch(`/messages/${encodeURIComponent(messageId)}/repayment/close`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${sessionToken}`, ...deviceTimeZoneHeader() },
  });
  if (!response.ok) {
    return throwLoanRepaymentError(response);
  }
  return repaymentCloseSchema.parse(await response.json());
}

/**
 * Requests recipient bills for a free repayment amount, including future shares.
 *
 * @param sessionToken - Bearer session of the credit's author.
 * @param messageId - Credit note id.
 * @param amount - Whole sats for BTC, or a decimal amount in the fiat loan currency.
 * @returns The converted amount plus payable bills and waiting shares.
 * @throws {@link MissingRequirementsError} on a matching 409 response, otherwise
 *   a typed {@link LoanRepaymentError}; max errors carry `maxSats` and `maxAmount`.
 */
export async function prepayLoan(
  sessionToken: string,
  messageId: string,
  amount: string,
): Promise<LoanPrepay> {
  const response = await fetch(`/messages/${encodeURIComponent(messageId)}/repayment`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
      ...deviceTimeZoneHeader(),
    },
    body: JSON.stringify({ amount }),
  });
  await throwIfWalletAnswer(response);
  if (!response.ok) {
    return throwLoanRepaymentError(response);
  }
  return repaymentPrepaySchema.parse(await response.json());
}

/**
 * Asks for every payable bill of the author's funded loan at once.
 *
 * @param sessionToken - Bearer session of the credit's author.
 * @param messageId - Credit note id.
 * @returns Payable bills plus due shares whose recipients cannot receive yet.
 * @throws {@link WalletRequiredError} or {@link CannotReceiveError} on a 400 with that `code`.
 * @throws {@link MissingRequirementsError} on a matching 409 response,
 *   otherwise Error with payment copy.
 */
export async function postRepaymentDue(
  sessionToken: string,
  messageId: string,
): Promise<RepaymentDue> {
  const response = await fetch(`/messages/${encodeURIComponent(messageId)}/repayment/due`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${sessionToken}`, ...deviceTimeZoneHeader() },
  });
  await throwIfWalletAnswer(response);
  if (response.status === 400 || response.status === 404 || response.status === 429) {
    const raw = await readApiError(response);
    throw new Error(raw === null ? 'Could not start the Bitcoin payment' : toUserFacingError(raw));
  }
  if (response.status === 409) {
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new Error('Could not start the Bitcoin payment');
    }
    const missing = parseMissingRequirements(body);
    if (missing !== null) {
      throw missing;
    }
    throw new Error('Could not start the Bitcoin payment');
  }
  if (!response.ok) {
    throw new Error('Could not start the Bitcoin payment');
  }
  return repaymentDueSchema.parse(await response.json());
}

/**
 * Posts an in-app contact message to 21.gifts.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @param text - Message body as typed (api trims and validates length).
 * @returns The created {@link ContactMessage}.
 * @throws Error when the api rejects the text (400) — the api error string
 * when present, otherwise a fallback — on any other non-2xx status, or when
 * the body fails {@link contactSchema} validation.
 */
export async function postContact(sessionToken: string, text: string): Promise<ContactMessage> {
  const response = await fetch('/contact/submit', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ text }),
  });
  if (response.status === 400) {
    const raw = await readApiError(response);
    throw new Error(raw === null ? 'Could not send your message' : toUserFacingError(raw));
  }
  if (response.status === 409) {
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new Error('Could not send your message');
    }
    const missing = parseMissingRequirements(body);
    if (missing !== null) {
      throw missing;
    }
    throw new Error('Could not send your message');
  }
  if (!response.ok) {
    throw new Error('Could not send your message');
  }
  return contactSchema.parse(await response.json());
}

/**
 * Fetches private-message threads the session may see (own threads, plus
 * official 21.gifts threads when the role is at least moderator).
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @returns Threads newest-last-message first.
 * @throws Error with visitor-facing copy when the api is unavailable or the
 * body fails {@link conversationListSchema}.
 */
export async function fetchConversations(sessionToken: string): Promise<Conversation[]> {
  try {
    const response = await fetch('/conversations', {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    if (!response.ok) {
      throw new Error('Could not load messages. Please try again.');
    }
    return conversationListSchema.parse(await response.json()).conversations;
  } catch {
    throw new Error('Could not load messages. Please try again.');
  }
}

/**
 * Fetches the closed moderator-group thread for a Moderators group member
 * (at least director; see `isModeratorGroupMember` in `@/lib/roles`).
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @returns The singleton {@link Conversation} row.
 * @throws Error with visitor-facing copy when the api is unavailable or the
 * body fails {@link conversationResponseSchema}.
 */
export async function fetchModeratorGroup(sessionToken: string): Promise<Conversation> {
  try {
    const response = await fetch('/conversations/moderator-group', {
      headers: { Authorization: `Bearer ${sessionToken}`, ...deviceTimeZoneHeader() },
    });
    if (!response.ok) {
      throw new Error('Could not load messages. Please try again.');
    }
    return conversationResponseSchema.parse(await response.json()).conversation;
  } catch {
    throw new Error('Could not load messages. Please try again.');
  }
}

/** Number of conversation messages requested per page. */
export const CONVERSATION_PAGE_LIMIT = 20;
/** How often an open conversation thread asks for newer messages while the tab is visible. */
export const CONVERSATION_LIVE_POLL_MS = 5_000;

/**
 * Fetches one page of messages in a private thread.
 *
 * The first request returns the newest page, ordered oldest-first within that
 * page. `nextCursor` is present only when the page is full; passing it back as
 * `cursor` loads the next older page. When `sinceMessageId` is a non-empty
 * string, the api long-polls until that id exists (or times out). `AbortError`
 * is rethrown so the inbox pay poll can treat cancel as a non-error.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @param id - Conversation UUID.
 * @param opts - Optional older-page cursor, `sinceMessageId` query, and fetch signal.
 * @returns The page's oldest-first messages and its next older-page cursor.
 * @throws Error with visitor-facing copy when the api is unavailable, the
 * thread is missing, or the body fails {@link conversationThreadSchema}.
 * Re-throws `AbortError` when the request was aborted.
 */
export async function fetchConversation(
  sessionToken: string,
  id: string,
  opts?: { sinceMessageId?: string; cursor?: string; signal?: AbortSignal },
): Promise<{ messages: ConversationMessage[]; nextCursor: string | null }> {
  try {
    const query = new URLSearchParams({ limit: String(CONVERSATION_PAGE_LIMIT) });
    const cursor = opts?.cursor;
    const sinceMessageId = opts?.sinceMessageId;
    if (cursor !== undefined && cursor !== '') {
      query.set('cursor', cursor);
    }
    if (sinceMessageId !== undefined && sinceMessageId !== '') {
      query.set('sinceMessageId', sinceMessageId);
    }
    const url = `/conversations/${encodeURIComponent(id)}?${query.toString()}`;
    const init: RequestInit = {
      headers: { Authorization: `Bearer ${sessionToken}`, ...deviceTimeZoneHeader() },
    };
    if (opts?.signal !== undefined) {
      init.signal = opts.signal;
    }
    const response = await fetch(url, init);
    if (!response.ok) {
      throw new Error('Could not load messages. Please try again.');
    }
    const parsed = conversationThreadSchema.parse(await response.json());
    return { messages: parsed.messages, nextCursor: parsed.nextCursor ?? null };
  } catch (err) {
    if ((err instanceof Error && err.name === 'AbortError') || opts?.signal?.aborted) {
      throw err instanceof Error && err.name === 'AbortError'
        ? err
        : new DOMException('The operation was aborted.', 'AbortError');
    }
    throw new Error('Could not load messages. Please try again.');
  }
}

/**
 * Requests a BOLT11 invoice to send bitcoin in a private thread.
 *
 * The api creates the predetermined `messageId` up front; the gift row
 * appears only after payment is confirmed. Empty `text` is omitted.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @param id - Conversation UUID.
 * @param sats - Whole satoshis to pay (≥ 1).
 * @param text - Optional comment shown as the gift body.
 * @param shown - Fiat on screen for these sats. Stored with the payment and not recomputed.
 * @returns `{ pr, amountSats, messageId }` (plus `sparkInvoice`) for the in-app wallet and poll.
 * @throws {@link WalletRequiredError} or {@link CannotReceiveError} on a 400 with that `code`.
 * @throws Error with collapsed visitor copy on 400/404/429/503 (and other
 * non-2xx), {@link MissingRequirementsError} on 409, or when the body fails
 * {@link conversationInvoiceSchema}.
 */
export async function postConversationInvoice(
  sessionToken: string,
  id: string,
  sats: number,
  text?: string,
  shown?: {
    amountUsd: string | null;
    amountChf: string | null;
    amountEur: string | null;
    amountPhp: string | null;
  },
): Promise<ConversationInvoice> {
  const response = await fetch(`/conversations/${encodeURIComponent(id)}/invoice`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      sats,
      ...(text === undefined || text === '' ? {} : { text }),
      ...(shown === undefined ? {} : shown),
    }),
  });
  await throwIfWalletAnswer(response);
  if (response.status === 400 || response.status === 429) {
    const raw = await readApiError(response);
    throw new Error(raw === null ? 'Could not start the Bitcoin payment' : toUserFacingError(raw));
  }
  if (response.status === 409) {
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new Error('Could not start the Bitcoin payment');
    }
    const missing = parseMissingRequirements(body);
    if (missing !== null) {
      throw missing;
    }
    throw new Error('Could not start the Bitcoin payment');
  }
  if (response.status === 404) {
    throw new Error('Could not start the Bitcoin payment');
  }
  if (response.status === 503) {
    throw new Error('Could not start the Bitcoin payment');
  }
  if (!response.ok) {
    throw new Error('Could not start the Bitcoin payment');
  }
  return conversationInvoiceSchema.parse(await response.json());
}

/**
 * Appends a private message to an existing thread.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @param id - Conversation UUID.
 * @param text - Message body as typed (api trims and validates length).
 * @param photos - Optional JPEG/PNG/WebP stills (`contentType` + raw base64 `data`).
 *   When non-empty, the JSON body also sends `photo` (first still) and
 *   `photos` (all stills, max 10). Omitted for existing 3-argument callers.
 * @returns The created {@link ConversationMessage}.
 * @throws Error when the api rejects the text (400) — the api error string
 * when present, otherwise a fallback — on any other non-2xx status, or when
 * the body fails {@link conversationMessageSchema} validation.
 */
export async function postConversationMessage(
  sessionToken: string,
  id: string,
  text: string,
  photos?: { contentType: string; data: string; takenAt?: string | null }[],
): Promise<ConversationMessage> {
  const stills =
    photos !== undefined && photos.length > 0
      ? photos.slice(0, 10).map((still) => ({
          contentType: still.contentType,
          data: still.data,
          ...(typeof still.takenAt === 'string' && still.takenAt !== ''
            ? { takenAt: still.takenAt }
            : {}),
        }))
      : [];
  const response = await fetch(`/conversations/${encodeURIComponent(id)}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
      ...deviceTimeZoneHeader(),
    },
    body: JSON.stringify({
      text,
      ...(stills.length === 0 ? {} : { photo: stills[0], photos: stills }),
    }),
  });
  if (response.status === 400) {
    const raw = await readApiError(response);
    throw new Error(raw === null ? 'Could not send your message' : toUserFacingError(raw));
  }
  if (!response.ok) {
    throw new Error('Could not send your message');
  }
  return conversationMessageSchema.parse(await response.json());
}

/**
 * Fetches the JPEG/PNG/WebP bytes for one indexed conversation message photo.
 *
 * Auth is a Bearer token in JS memory, so callers must use the returned blob
 * (for example via `URL.createObjectURL`) instead of an `<img src>` to the
 * same-origin photo path.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @param conversationId - Conversation UUID.
 * @param messageId - Conversation message id.
 * @param index - Zero-based photo index. Index zero uses the legacy route.
 * @returns The photo body as a `Blob`.
 * @throws Error with visitor-facing copy when the api is unavailable or the
 * response is empty — same family as {@link fetchMessagePhoto}; does not leak
 * status.
 */
export async function fetchConversationMessagePhoto(
  sessionToken: string,
  conversationId: string,
  messageId: string,
  index = 0,
): Promise<Blob> {
  try {
    const base = `/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/photo`;
    const response = await fetch(index <= 0 ? base : `${base}/${index}.jpg`, {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    if (!response.ok) {
      throw new Error('Could not load messages. Please try again.');
    }
    const blob = await response.blob();
    if (blob.size === 0) {
      throw new Error('Could not load messages. Please try again.');
    }
    return blob;
  } catch {
    throw new Error('Could not load messages. Please try again.');
  }
}

/**
 * Opens or returns the private thread with a forum note's author.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @param forumMessageId - Forum note or reply UUID.
 * @returns The {@link Conversation} list row for that thread.
 * @throws Error when the note is unknown (404), the author is the session
 * account (400), on any other non-2xx, or when the body fails
 * {@link conversationSchema}.
 */
export async function openConversation(
  sessionToken: string,
  forumMessageId: string,
): Promise<Conversation> {
  const response = await fetch('/conversations', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ forumMessageId }),
  });
  if (response.status === 400) {
    const raw = await readApiError(response);
    throw new Error(raw === null ? 'Could not send your message' : toUserFacingError(raw));
  }
  if (!response.ok) {
    throw new Error('Could not send your message');
  }
  return conversationSchema.parse(await response.json());
}

/**
 * Marks one private-message thread as read.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @param id - Conversation UUID.
 * @returns Nothing on success.
 * @throws Error with visitor-facing copy when the api is unavailable.
 */
export async function markConversationRead(sessionToken: string, id: string): Promise<void> {
  try {
    const response = await fetch(`/conversations/${encodeURIComponent(id)}/read`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${sessionToken}`, ...deviceTimeZoneHeader() },
    });
    if (!response.ok) {
      throw new Error('Could not mark conversation as read');
    }
  } catch {
    throw new Error('Could not mark conversation as read');
  }
}

/**
 * Fetches notifications (living-room posts, replies, and payments) for the signed-in session.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @returns `{ notifications, unreadCount }` newest-first from the api.
 * @throws Error with visitor-facing copy when the api is unavailable or the
 * body fails {@link notificationListSchema}.
 */
export async function fetchNotifications(sessionToken: string): Promise<NotificationList> {
  try {
    const response = await fetch('/forum/notifications', {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    if (!response.ok) {
      throw new Error('Could not load notifications. Please try again.');
    }
    return notificationListSchema.parse(await response.json());
  } catch {
    throw new Error('Could not load notifications. Please try again.');
  }
}

/**
 * Marks one notification as read.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @param id - Notification id.
 * @returns The updated {@link Notification} with `readAt` set.
 * @throws Error with visitor-facing copy when the api is unavailable or the
 * body fails {@link notificationSchema}.
 */
export async function markNotificationRead(
  sessionToken: string,
  id: string,
): Promise<Notification> {
  try {
    const endpoint = await currentPushEndpoint();
    const headers: Record<string, string> = { Authorization: `Bearer ${sessionToken}` };
    const init: RequestInit = { method: 'POST', headers };
    if (typeof endpoint === 'string' && endpoint !== '') {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify({ endpoint });
    }
    const response = await fetch(`/forum/notifications/${encodeURIComponent(id)}/read`, init);
    if (!response.ok) {
      throw new Error('Could not mark notification as read');
    }
    return notificationSchema.parse(await response.json());
  } catch {
    throw new Error('Could not mark notification as read');
  }
}

/**
 * Marks every notification as read for the session.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @returns Nothing on success.
 * @throws Error with visitor-facing copy when the api is unavailable.
 */
export async function markAllNotificationsRead(sessionToken: string): Promise<void> {
  try {
    const endpoint = await currentPushEndpoint();
    const headers: Record<string, string> = { Authorization: `Bearer ${sessionToken}` };
    const init: RequestInit = { method: 'POST', headers };
    if (typeof endpoint === 'string' && endpoint !== '') {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify({ endpoint });
    }
    const response = await fetch('/forum/notifications/read-all', init);
    if (!response.ok) {
      throw new Error('Could not mark notifications as read');
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      return;
    }
    if (body !== null && typeof body === 'object' && 'tags' in body && Array.isArray(body.tags)) {
      const tags = body.tags.filter((tag): tag is string => typeof tag === 'string');
      await closeLocalPushNotifications(tags);
    }
  } catch {
    throw new Error('Could not mark notifications as read');
  }
}

/**
 * Marks every notification for one forum note as read.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @param messageId - Forum message id (thread root or reply).
 * @returns `{ ok: true, tags }` from the api (`tags` defaults to `[]`).
 * @throws Error with visitor-facing copy when the api is unavailable — same
 * family as {@link markNotificationRead}.
 */
export async function markNotificationsReadForMessage(
  sessionToken: string,
  messageId: string,
): Promise<{ ok: true; tags: string[] }> {
  try {
    const endpoint = await currentPushEndpoint();
    const payload: { messageId: string; endpoint?: string } = { messageId };
    if (typeof endpoint === 'string' && endpoint !== '') {
      payload.endpoint = endpoint;
    }
    const response = await fetch('/forum/notifications/read-by-message', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${sessionToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      throw new Error('Could not mark notification as read');
    }
    const body: unknown = await response.json();
    const tags =
      body !== null && typeof body === 'object' && 'tags' in body && Array.isArray(body.tags)
        ? body.tags.filter((tag): tag is string => typeof tag === 'string')
        : [];
    await closeLocalPushNotifications(tags);
    return { ok: true, tags };
  } catch {
    throw new Error('Could not mark notification as read');
  }
}

/**
 * Marks the notification for one fully visible forum note as read.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @param messageId - Forum message id (thread root or reply).
 * @returns `{ ok: true, tags }` from the api (`tags` defaults to `[]`).
 * @throws Error with visitor-facing copy when the api is unavailable — same
 * family as {@link markNotificationRead}.
 */
export async function markVisibleForumNoteRead(
  sessionToken: string,
  messageId: string,
): Promise<{ ok: true; tags: string[] }> {
  try {
    const endpoint = await currentPushEndpoint();
    const payload: { messageId: string; endpoint?: string } = { messageId };
    if (typeof endpoint === 'string' && endpoint !== '') {
      payload.endpoint = endpoint;
    }
    const response = await fetch('/forum/notifications/read-visible', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${sessionToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      throw new Error('Could not mark notification as read');
    }
    const body: unknown = await response.json();
    const tags =
      body !== null && typeof body === 'object' && 'tags' in body && Array.isArray(body.tags)
        ? body.tags.filter((tag): tag is string => typeof tag === 'string')
        : [];
    await closeLocalPushNotifications(tags);
    return { ok: true, tags };
  } catch {
    throw new Error('Could not mark notification as read');
  }
}

/**
 * Fetches the JPEG/PNG/WebP bytes for one indexed forum message photo.
 *
 * Private bytes (inbox, a deleted staff row, shop editor when the list is
 * shorter than `photoCount`, profile picture) stay as a blob. Public forum
 * stills use `forumPhotoSrc` on an `<img>` without Authorization.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @param id - Forum message id.
 * @param index - Zero-based photo index. Index zero uses the legacy route.
 * @returns The photo body as a `Blob`.
 * @throws Error with visitor-facing copy when the api is unavailable or the
 * response is empty — same family as {@link fetchMessages}; does not leak status.
 */
export async function fetchMessagePhoto(
  sessionToken: string,
  id: string,
  index = 0,
): Promise<Blob> {
  try {
    const base = `/messages/${encodeURIComponent(id)}/photo`;
    const response = await fetch(index <= 0 ? base : `${base}/${index}.jpg`, {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    if (!response.ok) {
      throw new Error('Could not load messages. Please try again.');
    }
    const blob = await response.blob();
    if (blob.size === 0) {
      throw new Error('Could not load messages. Please try again.');
    }
    return blob;
  } catch {
    throw new Error('Could not load messages. Please try again.');
  }
}

/**
 * Fetches an indexed forum message photo for `MemberProfileScreen` when the session is null; public stills use `forumPhotoSrc`.
 *
 * Private bytes stay as a blob. Public forum stills use `forumPhotoSrc` on an
 * `<img>` without Authorization.
 *
 * @param id - Forum message id.
 * @param index - Zero-based photo index. Index zero uses the legacy route.
 * @returns The photo body as a `Blob`.
 * @throws Error with visitor-facing copy when the api is unavailable or empty.
 */
export async function fetchPublicMessagePhoto(id: string, index = 0): Promise<Blob> {
  try {
    const base = `/messages/${encodeURIComponent(id)}/photo`;
    const response = await fetch(index <= 0 ? base : `${base}/${index}.jpg`);
    if (!response.ok) {
      throw new Error('Could not load messages. Please try again.');
    }
    const blob = await response.blob();
    if (blob.size === 0) {
      throw new Error('Could not load messages. Please try again.');
    }
    return blob;
  } catch {
    throw new Error('Could not load messages. Please try again.');
  }
}

/**
 * Fetches the VAPID application server public key for Web Push subscribe.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @returns The url-safe base64 public key string.
 * @throws Error with message `Push is not configured` on 503, on any other
 * non-2xx status, or when the body fails {@link vapidPublicSchema} validation.
 */
export async function fetchVapidPublicKey(sessionToken: string): Promise<string> {
  const response = await fetch('/push/vapid-public', {
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
  if (response.status === 503) {
    throw new Error('Push is not configured');
  }
  if (!response.ok) {
    throw new Error(`Failed to fetch VAPID public key: ${response.status}`);
  }
  return vapidPublicSchema.parse(await response.json()).publicKey;
}

/**
 * Registers a Web Push subscription for the signed-in account.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @param sub - Browser subscription endpoint plus p256dh/auth keys.
 * @throws Error with message `Push is not configured` on 503, when the api
 * rejects the body (400) — the api error string when present — on any other
 * non-2xx status, or when the body fails {@link pushSubscriptionResponseSchema}.
 */
export async function postPushSubscription(
  sessionToken: string,
  sub: { endpoint: string; keys: { p256dh: string; auth: string } },
): Promise<void> {
  const response = await fetch('/me/push-subscriptions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(sub),
  });
  if (response.status === 503) {
    throw new Error('Push is not configured');
  }
  if (response.status === 400) {
    const raw = await readApiError(response);
    throw new Error(raw === null ? 'Invalid subscription' : toUserFacingError(raw));
  }
  if (!response.ok) {
    throw new Error('Could not save push subscription');
  }
  pushSubscriptionResponseSchema.parse(await response.json());
}

/**
 * Removes a Web Push subscription for the signed-in account.
 *
 * @param sessionToken - A bearer token from a completed challenge.
 * @param endpoint - The Push API endpoint URL to delete.
 * @throws Error with message `Push is not configured` on 503, or on any other
 * non-2xx status other than 404 (already gone is treated as success).
 */
export async function deletePushSubscription(
  sessionToken: string,
  endpoint: string,
): Promise<void> {
  const response = await fetch('/me/push-subscriptions', {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ endpoint }),
  });
  if (response.status === 404) {
    return;
  }
  if (response.status === 503) {
    throw new Error('Push is not configured');
  }
  if (!response.ok) {
    throw new Error('Could not remove push subscription');
  }
}

/**
 * Starts a passkey registration ceremony.
 *
 * @param viewKey - Optional 64-hex public view key to claim an existing profile.
 * When set (non-empty), POSTs JSON `{ viewKey }` and ignores `name`.
 * @param name - Optional already-normalized username for a new account. Used only
 * when `viewKey` is absent or empty: a non-empty string POSTs JSON `{ name }`.
 * Otherwise POSTs with no body.
 * @returns Challenge id plus WebAuthn creation options JSON.
 * @throws {@link LoginsClosedError} or {@link AppOutdatedError} on that api `code`.
 * @throws Error with the api `{ error }` string when present on non-2xx, otherwise
 * a status fallback; or when the body fails validation.
 */
export async function startPasskeyRegistration(
  viewKey?: string,
  name?: string,
): Promise<PasskeyBegin> {
  const hasViewKey = viewKey !== undefined && viewKey !== '';
  const hasName = name !== undefined && name !== '';
  const response = hasViewKey
    ? await fetch('/auth/passkey/register/begin', {
        method: 'POST',
        headers: passkeyHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ viewKey }),
      })
    : hasName
      ? await fetch('/auth/passkey/register/begin', {
          method: 'POST',
          headers: passkeyHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ name }),
        })
      : await fetch('/auth/passkey/register/begin', { method: 'POST', headers: passkeyHeaders() });
  await throwIfLoginBlocked(response);
  if (!response.ok) {
    const raw = await readApiError(response);
    throw new Error(
      raw === null ? `Failed to start passkey registration: ${response.status}` : raw,
    );
  }
  return passkeyBeginSchema.parse(await response.json());
}

/**
 * Completes passkey registration and issues a session.
 *
 * @param challengeId - Id returned by {@link startPasskeyRegistration}.
 * @param credential - Browser attestation JSON (`PublicKeyCredential.toJSON()`).
 * @returns Token plus account (`linkingKey` is null).
 * @throws {@link LoginsClosedError} or {@link AppOutdatedError} on that api `code`.
 * @throws {@link WrongAccountError} on 403 with the duplicate-account api string.
 * @throws Error `'Username is already in use'` on 409 with that exact api string.
 * @throws Error on any other non-2xx status or a body that fails validation.
 */
export async function finishPasskeyRegistration(
  challengeId: string,
  credential: unknown,
): Promise<PasskeySession> {
  const response = await fetch('/auth/passkey/register/finish', {
    method: 'POST',
    headers: passkeyHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ challengeId, credential }),
  });
  await throwIfLoginBlocked(response);
  await throwIfWrongAccount(response);
  if (response.status === 409) {
    const raw = await readApiError(response);
    if (raw === 'Username is already in use') {
      throw new Error(raw);
    }
  }
  if (!response.ok) {
    throw new Error(`Failed to finish passkey registration: ${response.status}`);
  }
  return passkeySessionSchema.parse(await response.json());
}

/**
 * Starts a passkey authentication ceremony.
 *
 * @returns Challenge id plus WebAuthn request options JSON.
 * @throws {@link AppOutdatedError} on api `code` `app_outdated` (the api
 *   checks closed logins on authenticate finish, not here).
 * @throws Error on a non-2xx status or a body that fails validation.
 */
export async function startPasskeyAuthentication(): Promise<PasskeyBegin> {
  const response = await fetch('/auth/passkey/authenticate/begin', {
    method: 'POST',
    headers: passkeyHeaders(),
  });
  await throwIfLoginBlocked(response);
  if (!response.ok) {
    throw new Error(`Failed to start passkey authentication: ${response.status}`);
  }
  return passkeyBeginSchema.parse(await response.json());
}

/**
 * Completes passkey authentication and issues a session.
 *
 * @param challengeId - Id returned by {@link startPasskeyAuthentication}.
 * @param credential - Browser assertion JSON.
 * @returns Token plus account.
 * @throws {@link RecoveryPendingError} on 409 with `code` `recovery_pending`:
 *   the passkey belongs to a social recovery that is not finished yet.
 * @throws {@link LoginsClosedError} or {@link AppOutdatedError} on that api `code`.
 * @throws {@link WrongAccountError} on 403 with the duplicate-account api string.
 * @throws {@link UnknownCredentialError} on 400 with the unknown-credential api string.
 * @throws Error on any other non-2xx status or a body that fails validation.
 */
export async function finishPasskeyAuthentication(
  challengeId: string,
  credential: unknown,
): Promise<PasskeySession> {
  const response = await fetch('/auth/passkey/authenticate/finish', {
    method: 'POST',
    headers: passkeyHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ challengeId, credential }),
  });
  if (response.status === 409 && (await readApiCode(response)) === RECOVERY_PENDING_CODE) {
    throw new RecoveryPendingError();
  }
  await throwIfLoginBlocked(response);
  await throwIfWrongAccount(response);
  if (response.status === 400) {
    const raw = await readApiError(response);
    if (raw === UNKNOWN_CREDENTIAL_ERROR) {
      throw new UnknownCredentialError();
    }
  }
  if (!response.ok) {
    throw new Error(`Failed to finish passkey authentication: ${response.status}`);
  }
  return passkeySessionSchema.parse(await response.json());
}

/**
 * Starts the social recovery of the account the old wallet belongs to. The
 * api first checks the old wallet's signed address lookup.
 *
 * @param body - The old wallet's identity key and its signed lookup (lowercase
 *   DER hex signature, timestamp in seconds).
 * @returns Challenge id, creation options for the new passkey, and the
 *   account's id and username.
 * @throws {@link LoginsClosedError} or {@link AppOutdatedError} on that api `code`.
 * @throws {@link WrongAccountError} on 403 with the duplicate-account api string.
 * @throws {@link RecoveryError} `not_found` on 404, `done` or `operator` on 409
 *   with that `code`, `unavailable` on 5xx or 429, `invalid` on any other non-2xx.
 * @throws Error on a body that fails validation.
 */
export async function startPasskeyRecovery(body: {
  sparkPubkey: string;
  lookup: { signature: string; timestamp: number };
}): Promise<RecoveryBegin> {
  const response = await fetch('/auth/passkey/recovery/begin', {
    method: 'POST',
    headers: passkeyHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      sparkPubkey: body.sparkPubkey,
      lookup: { signature: body.lookup.signature, timestamp: body.lookup.timestamp },
    }),
  });
  await throwIfLoginBlocked(response);
  await throwIfWrongAccount(response);
  if (response.status === 404) {
    throw new RecoveryError('not_found');
  }
  if (response.status === 409) {
    const code = await readApiCode(response);
    if (code === RECOVERY_DONE_CODE) {
      throw new RecoveryError('done');
    }
    if (code === RECOVERY_OPERATOR_CODE) {
      throw new RecoveryError('operator');
    }
  }
  if (!response.ok) {
    throw new RecoveryError(recoveryStatusKind(response.status));
  }
  return recoveryBeginSchema.parse(await response.json());
}

/** Exact api `{ error }` bodies of recovery finish and their kinds. */
const RECOVERY_FINISH_ERRORS = new Map<string, { status: number; kind: RecoveryErrorKind }>([
  ['Unknown or expired challenge', { status: 400, kind: 'challenge' }],
  ['Challenge expired', { status: 400, kind: 'challenge' }],
  ['Challenge already used', { status: 400, kind: 'challenge' }],
  ['A recovery is already pending', { status: 409, kind: 'pending' }],
  ['Wallet key is already in use', { status: 409, kind: 'key_in_use' }],
]);

/**
 * Stores the new passkey and the new wallet key as the account's pending
 * social recovery. The old wallet signed both. A repeat of the same finish
 * after a lost answer succeeds again and changes nothing.
 *
 * @param body - Challenge id from {@link startPasskeyRecovery}, the new
 *   passkey's attestation JSON, the new wallet key, and the old wallet's
 *   signature over the recovery message.
 * @returns Resolves once the api stored the pending recovery.
 * @throws {@link LoginsClosedError} or {@link AppOutdatedError} on that api `code`.
 * @throws {@link WrongAccountError} on 403 with the duplicate-account api string.
 * @throws {@link RecoveryError} `challenge` on 400 for an unknown, expired, or
 *   used challenge (the account did not move), `pending` or `key_in_use` on
 *   409 with that api string, `key_in_use` also on 409 with `code`
 *   `recovery_key_in_use` (the new passkey derived a wallet key the api
 *   already knows; nothing was stored), `unavailable` on 5xx or 429, `invalid`
 *   on any other non-2xx.
 */
export async function finishPasskeyRecovery(body: {
  challengeId: string;
  credential: unknown;
  newSparkPubkey: string;
  signature: { pubkey: string; signature: string };
}): Promise<void> {
  const response = await fetch('/auth/passkey/recovery/finish', {
    method: 'POST',
    headers: passkeyHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      challengeId: body.challengeId,
      credential: body.credential,
      newSparkPubkey: body.newSparkPubkey,
      signature: { pubkey: body.signature.pubkey, signature: body.signature.signature },
    }),
  });
  await throwIfLoginBlocked(response);
  await throwIfWrongAccount(response);
  if (response.ok) {
    return;
  }
  if (response.status === 409 && (await readApiCode(response)) === RECOVERY_KEY_IN_USE_CODE) {
    throw new RecoveryError('key_in_use');
  }
  const raw = await readApiError(response);
  const known = raw === null ? undefined : RECOVERY_FINISH_ERRORS.get(raw);
  throw new RecoveryError(
    known !== undefined && known.status === response.status
      ? known.kind
      : recoveryStatusKind(response.status),
  );
}

/**
 * Stores 21.gifts' share of the owner's social recovery for the account's
 * verified wallet. The share is the raw member with index 2, never the code
 * a holder keeps.
 *
 * @param sessionToken - Bearer session.
 * @param body - The account's verified wallet key and the share (20
 *   lowercase words, single spaces).
 * @returns The updated {@link Account}, with `socialRecoverySetUp` true.
 * @throws {@link RecoveryError} `key_in_use` on 409 (the wallet is not
 *   connected or changed), `unavailable` on 5xx or 429, `invalid` on any other
 *   non-2xx.
 * @throws Error on a body that fails {@link accountSchema}.
 */
export async function putRecoveryShare(
  sessionToken: string,
  body: { sparkPubkey: string; share: string },
): Promise<Account> {
  const response = await fetch('/me/recovery-share', {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ sparkPubkey: body.sparkPubkey, share: body.share }),
  });
  if (response.status === 409) {
    throw new RecoveryError('key_in_use');
  }
  if (!response.ok) {
    throw new RecoveryError(recoveryStatusKind(response.status));
  }
  return accountSchema.parse(await response.json());
}

/**
 * Lists the wallets the signed-in account used before a social recovery,
 * each with its public explorer balance or `null` when that is unknown.
 *
 * @param sessionToken - Bearer session.
 * @returns The previous wallets, as the api orders them.
 * @throws Error `Unauthorized` on 401.
 * @throws Error `Previous wallets are unavailable` on any other non-2xx.
 * @throws Error on a body that fails validation.
 */
export async function fetchPreviousWallets(sessionToken: string): Promise<PreviousWallet[]> {
  const response = await fetch('/me/previous-wallets', {
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
  if (response.status === 401) {
    throw new Error('Unauthorized');
  }
  if (!response.ok) {
    throw new Error('Previous wallets are unavailable');
  }
  return previousWalletsSchema.parse(await response.json()).wallets;
}

/**
 * Drops a previous wallet of the signed-in account, together with the
 * 21.gifts share stored for it. The api answers 404 once that wallet is no
 * longer one of the account's (also on a repeat), and the app only asks for a
 * key it found listed, so 404 means the wallet is already removed, e.g. by a
 * press whose answer was lost.
 *
 * @param sessionToken - Bearer session.
 * @param sparkPubkey - The previous wallet's identity key.
 * @returns Resolves on 204, and on 404 (already removed).
 * @throws Error `Could not remove the previous wallet` on any other status.
 */
export async function deletePreviousWallet(
  sessionToken: string,
  sparkPubkey: string,
): Promise<void> {
  const response = await fetch(`/me/previous-wallets/${encodeURIComponent(sparkPubkey)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
  if (response.status !== 204 && response.status !== 404) {
    throw new Error('Could not remove the previous wallet');
  }
}

/**
 * Lists the boxes the signed-in member keeps other members' shares in. The
 * api returns only the caller's own boxes, oldest first, each with its owner
 * label (or `null`); it cannot read them.
 *
 * @param sessionToken - Bearer session.
 * @returns The boxes.
 * @throws Error `Unauthorized` on 401.
 * @throws Error `Held shares are unavailable` on any other non-2xx.
 * @throws Error on a body that fails validation.
 */
export async function fetchHeldShareBoxes(sessionToken: string): Promise<HeldShareBox[]> {
  const response = await fetch('/me/held-shares', {
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
  if (response.status === 401) {
    throw new Error('Unauthorized');
  }
  if (!response.ok) {
    throw new Error('Held shares are unavailable');
  }
  return heldShareBoxesSchema.parse(await response.json()).boxes;
}

/**
 * Creates or replaces one box of the signed-in member (201 or 200). With
 * `ownerAccountId`, the api also stores the account whose share the box holds;
 * without it, a replace keeps the stored owner.
 *
 * @param sessionToken - Bearer session.
 * @param id - The box id (32 lower-case hex digits).
 * @param ciphertext - The encrypted share, base64url.
 * @param ownerAccountId - Account the share belongs to, or `undefined` to send none.
 * @returns `created` on 201 (the account had no box with this id), otherwise
 *   `replaced`.
 * @throws Error `Could not keep the share` on any non-2xx.
 */
export async function putHeldShareBox(
  sessionToken: string,
  id: string,
  ciphertext: string,
  ownerAccountId?: string,
): Promise<'created' | 'replaced'> {
  const response = await fetch(`/me/held-shares/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(
      ownerAccountId === undefined ? { ciphertext } : { ciphertext, ownerAccountId },
    ),
  });
  if (!response.ok) {
    throw new Error('Could not keep the share');
  }
  return response.status === 201 ? 'created' : 'replaced';
}

/**
 * Labels one box of the signed-in member with the account whose share it
 * holds. The api writes only the label, never the box itself; the same owner
 * again is accepted.
 *
 * @param sessionToken - Bearer session.
 * @param id - The box id.
 * @param ownerAccountId - Account the share belongs to.
 * @returns Resolves on 2xx.
 * @throws Error `Could not label the share` on any non-2xx (404 for a box that
 *   is gone or an unknown owner, 409 for a box labelled with another owner, or
 *   an api without the label route).
 */
export async function labelHeldShareBox(
  sessionToken: string,
  id: string,
  ownerAccountId: string,
): Promise<void> {
  const response = await fetch(`/me/held-shares/${encodeURIComponent(id)}/owner`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ ownerAccountId }),
  });
  if (!response.ok) {
    throw new Error('Could not label the share');
  }
}

/**
 * Deletes one box of the signed-in member. The api answers 204 also for a box
 * that is already gone, so a repeat after a lost answer succeeds.
 *
 * @param sessionToken - Bearer session.
 * @param id - The box id.
 * @returns Resolves on 204.
 * @throws Error `Could not delete the share` on any other status.
 */
export async function deleteHeldShareBox(sessionToken: string, id: string): Promise<void> {
  const response = await fetch(`/me/held-shares/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
  if (response.status !== 204) {
    throw new Error('Could not delete the share');
  }
}

/**
 * Starts a signed-in passkey seed ceremony (adds a recovery-phrase passkey).
 *
 * @param sessionToken - Bearer session.
 * @returns Challenge id plus WebAuthn creation options JSON.
 * @throws Error on a non-2xx status (including 409 when a seed already exists)
 * or a body that fails validation.
 */
export async function startPasskeySeed(sessionToken: string): Promise<PasskeyBegin> {
  const response = await fetch('/auth/passkey/seed/begin', {
    method: 'POST',
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
  if (!response.ok) {
    throw new Error(`Failed to start passkey seed: ${response.status}`);
  }
  return passkeyBeginSchema.parse(await response.json());
}

/**
 * Seed finish is not login. The body is the owner account, or that same
 * account under one `account` key when the body has no top-level `id`.
 * A further top-level field is not this form.
 *
 * @param body - Parsed JSON.
 * @returns The value to validate as an {@link Account}.
 */
function ownerAccountBody(body: unknown): unknown {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return body;
  }
  if ('id' in body) {
    return body;
  }
  if (Object.keys(body).length === 1 && Object.keys(body)[0] === 'account') {
    return (body as { account: unknown }).account;
  }
  return body;
}

/**
 * Completes passkey seed and returns the owner account. Does not mint a
 * new session; the existing Bearer stays valid. Does not show a recovery phrase.
 *
 * @param sessionToken - Bearer session.
 * @param challengeId - Id returned by {@link startPasskeySeed}.
 * @param credential - Browser attestation JSON.
 * @returns The owner {@link Account}.
 * @throws Error on a non-2xx status or a body that fails validation.
 */
export async function finishPasskeySeed(
  sessionToken: string,
  challengeId: string,
  credential: unknown,
): Promise<Account> {
  const response = await fetch('/auth/passkey/seed/finish', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ challengeId, credential }),
  });
  if (!response.ok) {
    throw new Error(`Failed to finish passkey seed: ${response.status}`);
  }
  return accountSchema.parse(ownerAccountBody(await response.json()));
}

/**
 * Records that the signed-in member has seen their recovery phrase.
 *
 * @param sessionToken - Bearer session.
 * @returns The updated {@link Account}.
 * @throws Error on a non-2xx status or a body that fails {@link accountSchema}.
 */
export async function postWalletBackupSeen(sessionToken: string): Promise<Account> {
  const response = await fetch('/me/wallet-backup-seen', {
    method: 'POST',
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
  if (!response.ok) {
    throw new Error('Could not save wallet backup');
  }
  return accountSchema.parse(await response.json());
}

/** Body of `POST /me/wallet/report`: the balance and payments the api has not acknowledged. */
export type WalletReportBody = {
  /** Balance in whole satoshis at `syncedAt`. */
  balanceSats: number;
  /** When the wallet read that balance, ISO 8601. */
  syncedAt: string;
  /** Payments the api has not acknowledged yet, at most {@link WALLET_REPORT_PAGE_SIZE}. */
  payments: WalletReportPayment[];
};

/** Most payments one wallet data report carries. */
export const WALLET_REPORT_PAGE_SIZE = 200;

const walletReportResponseSchema = z.object({ acknowledgedIds: z.array(z.string()) });

/**
 * Sends the wallet's balance and the payments the api has not acknowledged.
 * The body holds only the fields of {@link WalletReportBody}: never the
 * recovery phrase, a private key, PRF output, or a preimage.
 *
 * @param sessionToken - Bearer session.
 * @param body - Balance, sync time, and at most {@link WALLET_REPORT_PAGE_SIZE} payments.
 * @returns The payment ids the api acknowledged.
 * @throws Error on a non-2xx status or a body without `acknowledgedIds`.
 */
export async function postWalletReport(
  sessionToken: string,
  body: WalletReportBody,
): Promise<string[]> {
  const response = await fetch('/me/wallet/report', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      balanceSats: body.balanceSats,
      syncedAt: body.syncedAt,
      payments: body.payments,
    }),
  });
  if (!response.ok) {
    throw new Error(`Could not report wallet data: ${response.status}`);
  }
  return walletReportResponseSchema.parse(await response.json()).acknowledgedIds;
}

/** Safe browser report body for `POST /me/passkey-renew/report`. */
export type PasskeyRenewReportBody = {
  stage: 'begin' | 'ceremony' | 'finish';
  outcome: 'failed' | 'cancelled';
  errorName: string;
  errorCode: string | null;
  httpStatus: number | null;
  message: string;
  /** `platform` or `cross-platform`. Omitted when unknown. */
  authenticatorAttachment?: 'platform' | 'cross-platform';
  /** Sorted allowlisted transports. Omitted when none. */
  transports?: string;
  /** 32 lowercase hex authenticator id. Omitted when unknown. */
  aaguid?: string;
  /** Browser `prf.enabled`. Omitted when unknown. */
  prfEnabled?: boolean;
  /** Whether PRF output was present. Omitted when unknown. */
  prfPresent?: boolean;
  /** Sorted allowlisted extension names. Omitted when none. */
  extensions?: string;
  /** WebAuthn flags byte, 0–255. Omitted when unknown. Zero is sent. */
  authenticatorFlags?: number;
  /** COSE public-key algorithm. Omitted when unknown. */
  publicKeyAlgorithm?: number;
  /** `credProps.rk`. Omitted when unknown. */
  residentKey?: boolean;
  /** hmac-secret supported. Omitted when unknown. */
  hmacSecret?: boolean;
  /** Allowlisted credProtect policy. Omitted when unknown. */
  credProtect?: string;
  /** Sorted browser capabilities that are true. Omitted when none. */
  clientCapabilities?: string;
};

/**
 * Reports a passkey-renew ceremony failure or cancel. Body is the six safe
 * fields plus optional public authenticator facts and browser capability
 * names. Never a phrase, PRF bytes, credential, challenge, or session.
 *
 * @param sessionToken - Bearer session.
 * @param body - Safe report fields.
 * @returns The owner {@link Account}.
 * @throws Error on a non-2xx status or a body that fails {@link accountSchema}.
 */
export async function postPasskeyRenewReport(
  sessionToken: string,
  body: PasskeyRenewReportBody,
): Promise<Account> {
  const response = await fetch('/me/passkey-renew/report', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      stage: body.stage,
      outcome: body.outcome,
      errorName: body.errorName,
      errorCode: body.errorCode,
      httpStatus: body.httpStatus,
      message: body.message,
      ...(body.authenticatorAttachment === undefined
        ? {}
        : { authenticatorAttachment: body.authenticatorAttachment }),
      ...(body.transports === undefined ? {} : { transports: body.transports }),
      ...(body.aaguid === undefined ? {} : { aaguid: body.aaguid }),
      ...(body.prfEnabled === undefined ? {} : { prfEnabled: body.prfEnabled }),
      ...(body.prfPresent === undefined ? {} : { prfPresent: body.prfPresent }),
      ...(body.extensions === undefined ? {} : { extensions: body.extensions }),
      ...(body.authenticatorFlags === undefined
        ? {}
        : { authenticatorFlags: body.authenticatorFlags }),
      ...(body.publicKeyAlgorithm === undefined
        ? {}
        : { publicKeyAlgorithm: body.publicKeyAlgorithm }),
      ...(body.residentKey === undefined ? {} : { residentKey: body.residentKey }),
      ...(body.hmacSecret === undefined ? {} : { hmacSecret: body.hmacSecret }),
      ...(body.credProtect === undefined ? {} : { credProtect: body.credProtect }),
      ...(body.clientCapabilities === undefined
        ? {}
        : { clientCapabilities: body.clientCapabilities }),
    }),
  });
  if (!response.ok) {
    throw new Error('Could not report passkey renew');
  }
  return accountSchema.parse(await response.json());
}

/**
 * Acknowledges the passkey-renew failure notice.
 *
 * @param sessionToken - Bearer session.
 * @returns The updated {@link Account}.
 * @throws Error on a non-2xx status or a body that fails {@link accountSchema}.
 */
export async function postPasskeyRenewAck(sessionToken: string): Promise<Account> {
  const response = await fetch('/me/passkey-renew/ack', {
    method: 'POST',
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
  if (!response.ok) {
    throw new Error('Could not acknowledge passkey renew');
  }
  return accountSchema.parse(await response.json());
}

/**
 * Deletes a forum post and its replies using a moderator session.
 *
 * @param sessionToken - Bearer session.
 * @param messageId - Forum post UUID.
 * @returns Resolves after deletion (an already missing post is also complete).
 * @throws Error with message {@link OPEN_CREDIT_DELETE_ERROR} when the post is a
 * credit that is not fully repaid (HTTP 409), or on any other denied or failed deletion.
 */
export async function deleteMessage(sessionToken: string, messageId: string): Promise<void> {
  const response = await fetch(`/forum/messages/${encodeURIComponent(messageId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${sessionToken}`, ...deviceTimeZoneHeader() },
  });
  if (response.status === 409 && (await readApiError(response)) === OPEN_CREDIT_DELETE_ERROR) {
    throw new Error(OPEN_CREDIT_DELETE_ERROR);
  }
  if (response.status !== 204 && response.status !== 404) {
    throw new Error('Message deletion failed');
  }
}

/**
 * Sets or clears the place pin on a forum message (moderator session).
 *
 * @param sessionToken - Bearer session.
 * @param messageId - Forum message UUID.
 * @param place - Pin to store, or `null` to clear.
 * @returns The updated {@link ForumMessage}. Cleared pins are omitted.
 * @throws The API reason on HTTP 400, or `Could not save place` on any other
 * non-2xx status or a body that fails {@link forumMessageSchema}.
 */
export async function setMessagePlace(
  sessionToken: string,
  messageId: string,
  place: ForumPlacePin | null,
): Promise<ForumMessage> {
  const response = await fetch(`/forum/messages/${encodeURIComponent(messageId)}/place`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
      ...deviceTimeZoneHeader(),
    },
    body: JSON.stringify({ place }),
  });
  if (!response.ok) {
    if (response.status === 400) {
      const raw = await readApiError(response);
      throw new Error(raw === null ? 'Could not save place' : toUserFacingError(raw));
    }
    throw new Error('Could not save place');
  }
  return forumMessageSchema.parse(await response.json());
}

/**
 * Sets or clears the shop account on a forum message (moderator session).
 *
 * @param sessionToken - Bearer session.
 * @param messageId - Forum message UUID.
 * @param username - 21.gifts username to attach, or `null` to clear.
 * @returns The updated {@link ForumMessage}. Cleared accounts are omitted.
 * @throws Error `No account with that username` when an HTTP 404 carries that
 * exact API reason. Throws the API reason on HTTP 400, or
 * `Could not save account` on any other non-2xx status or a body that fails
 * {@link forumMessageSchema}.
 */
export async function setMessageShopAccount(
  sessionToken: string,
  messageId: string,
  username: string | null,
): Promise<ForumMessage> {
  const response = await fetch(`/forum/messages/${encodeURIComponent(messageId)}/shop-account`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
      ...deviceTimeZoneHeader(),
    },
    body: JSON.stringify({ username }),
  });
  if (response.status === 404) {
    const raw = await readApiError(response);
    throw new Error(raw === 'No account with that username' ? raw : 'Could not save account');
  }
  if (!response.ok) {
    if (response.status === 400) {
      const raw = await readApiError(response);
      throw new Error(raw === null ? 'Could not save account' : toUserFacingError(raw));
    }
    throw new Error('Could not save account');
  }
  return forumMessageSchema.parse(await response.json());
}

/**
 * Replaces the stills on a shop note (moderator session).
 *
 * An empty list clears stills. Video on the note is left in place.
 *
 * @param sessionToken - Bearer session.
 * @param messageId - Forum message UUID.
 * @param photos - JPEG, PNG, or WebP stills, at most 10.
 * @returns The updated {@link ForumMessage}.
 * @throws The API reason on HTTP 400, or `Could not save shop note` on any
 * other non-2xx status or a body that fails {@link forumMessageSchema}.
 */
export async function setMessageShopPhotos(
  sessionToken: string,
  messageId: string,
  photos: { contentType: string; data: string; takenAt?: string | null }[],
): Promise<ForumMessage> {
  const response = await fetch(`/forum/messages/${encodeURIComponent(messageId)}/photos`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
      ...deviceTimeZoneHeader(),
    },
    body: JSON.stringify({
      photos: photos.map((photo) => ({
        contentType: photo.contentType,
        data: photo.data,
        ...(typeof photo.takenAt === 'string' && photo.takenAt !== ''
          ? { takenAt: photo.takenAt }
          : {}),
      })),
    }),
  });
  if (!response.ok) {
    if (response.status === 400) {
      const raw = await readApiError(response);
      throw new Error(raw === null ? 'Could not save shop note' : toUserFacingError(raw));
    }
    throw new Error('Could not save shop note');
  }
  return forumMessageSchema.parse(await response.json());
}

/** One staff edit of a shop note, newest first when listed. */
export const shopNoteEditSchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  field: z.enum(['text', 'place', 'shopAccount']),
  before: z.unknown(),
  after: z.unknown(),
  actor: z.object({
    id: z.string(),
    name: z.string().nullable(),
    role: z.string().nullable(),
  }),
});

/** Parsed `GET /forum/messages/:id/edits` row. */
export type ShopNoteEdit = z.infer<typeof shopNoteEditSchema>;

const shopNoteEditsSchema = z.object({ edits: z.array(shopNoteEditSchema) });

/**
 * Replaces the visible text of a shop note (moderator session).
 *
 * The stored body keeps `#21GiftsShop`. This sends the draft as typed.
 *
 * @param sessionToken - Bearer session.
 * @param messageId - Forum message UUID.
 * @param text - New visible body. The shop tag may be omitted.
 * @returns The updated {@link ForumMessage}.
 * @throws The API reason on HTTP 400, or `Could not save shop note` on any
 * other non-2xx status or a body that fails {@link forumMessageSchema}.
 */
export async function setMessageShopText(
  sessionToken: string,
  messageId: string,
  text: string,
): Promise<ForumMessage> {
  const response = await fetch(`/forum/messages/${encodeURIComponent(messageId)}/text`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
      ...deviceTimeZoneHeader(),
    },
    body: JSON.stringify({ text }),
  });
  if (!response.ok) {
    if (response.status === 400) {
      const raw = await readApiError(response);
      throw new Error(raw === null ? 'Could not save shop note' : toUserFacingError(raw));
    }
    throw new Error('Could not save shop note');
  }
  return forumMessageSchema.parse(await response.json());
}

/**
 * Loads the staff edit history of one shop note.
 *
 * @param sessionToken - Bearer session.
 * @param messageId - Forum message UUID.
 * @returns Newest-first edits. An empty list means nobody has edited it.
 * @throws Error `Could not load edit history` on a non-2xx status or a body
 * that fails {@link shopNoteEditSchema}.
 */
export async function fetchShopNoteEdits(
  sessionToken: string,
  messageId: string,
): Promise<ShopNoteEdit[]> {
  const response = await fetch(`/forum/messages/${encodeURIComponent(messageId)}/edits`, {
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      ...deviceTimeZoneHeader(),
    },
  });
  if (!response.ok) {
    throw new Error('Could not load edit history');
  }
  return shopNoteEditsSchema.parse(await response.json()).edits;
}

/**
 * Why the api refused a `/lnurl/…` request.
 *
 * - `notPayable`: malformed, not https, not a pay request, or on the app's own host.
 * - `notFound`: the receiver's server does not know the address.
 * - `unreachable`: the receiver's server did not answer the api.
 * - `amount`: the amount is outside the receiver's bounds.
 * - `comment`: the comment is longer than the receiver accepts.
 * - `failed`: any other status, a network error, or an unreadable body.
 */
export type LnurlRelayErrorReason =
  'notPayable' | 'notFound' | 'unreachable' | 'amount' | 'comment' | 'failed';

/** Exact api `{ error }` bodies of the `/lnurl/…` endpoints and their reasons. */
const LNURL_RELAY_ERRORS: Record<string, { status: number; reason: LnurlRelayErrorReason }> = {
  'Not a payable address': { status: 400, reason: 'notPayable' },
  'Address not found': { status: 404, reason: 'notFound' },
  'Address could not be reached': { status: 502, reason: 'unreachable' },
  'Amount out of range': { status: 400, reason: 'amount' },
  'Comment too long': { status: 400, reason: 'comment' },
};

/**
 * Rejection of `POST /lnurl/pay-request` or `POST /lnurl/invoice`.
 */
export class LnurlRelayError extends Error {
  /** Why the request was refused. */
  public readonly reason: LnurlRelayErrorReason;

  /**
   * @param reason - Why the request was refused.
   */
  public constructor(reason: LnurlRelayErrorReason) {
    super(`Lightning address request refused: ${reason}`);
    this.name = 'LnurlRelayError';
    this.reason = reason;
  }
}

/**
 * Posts one `/lnurl/…` request and maps a refusal to {@link LnurlRelayError}.
 *
 * @param path - Same-origin path.
 * @param sessionToken - Bearer session.
 * @param body - JSON body.
 * @returns The parsed JSON success body.
 * @throws {@link LnurlRelayError} on a network error or a non-2xx status.
 */
async function postLnurlRelay(path: string, sessionToken: string, body: unknown): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${sessionToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new LnurlRelayError('failed');
  }
  if (!response.ok) {
    const raw = await readApiError(response);
    const known = raw === null ? undefined : LNURL_RELAY_ERRORS[raw];
    throw new LnurlRelayError(
      known !== undefined && known.status === response.status ? known.reason : 'failed',
    );
  }
  try {
    return await response.json();
  } catch {
    throw new LnurlRelayError('failed');
  }
}

/**
 * Reads the pay request of a Lightning address or LNURL on another host
 * through the api (`POST /lnurl/pay-request`), for its amount bounds and
 * comment length.
 *
 * @param sessionToken - Bearer session.
 * @param target - `user@domain` or a bech32 LNURL.
 * @returns The receiver's bounds, comment length, and normalised target.
 * @throws {@link LnurlRelayError} with `notPayable`, `notFound`, `unreachable`,
 * or `failed` (also when the body fails {@link lnurlPayRequestSchema}).
 */
export async function postLnurlPayRequest(
  sessionToken: string,
  target: string,
): Promise<LnurlPayRequest> {
  const parsed = lnurlPayRequestSchema.safeParse(
    await postLnurlRelay('/lnurl/pay-request', sessionToken, { target }),
  );
  if (!parsed.success) {
    throw new LnurlRelayError('failed');
  }
  return parsed.data;
}

/**
 * Asks the receiver of a Lightning address or LNURL on another host for an
 * invoice through the api (`POST /lnurl/invoice`). The api checks amount,
 * comment, and the returned invoice before it answers.
 *
 * @param sessionToken - Bearer session.
 * @param target - Normalised target from {@link postLnurlPayRequest}.
 * @param amountMsat - Amount in millisats.
 * @param comment - Optional comment; omitted when empty.
 * @returns `{ pr }`, the BOLT11 invoice to pay.
 * @throws {@link LnurlRelayError} with `notPayable`, `notFound`, `unreachable`,
 * `amount`, `comment`, or `failed` (also when the body fails {@link lnurlInvoiceSchema}).
 */
export async function postLnurlInvoice(
  sessionToken: string,
  target: string,
  amountMsat: number,
  comment?: string,
): Promise<LnurlInvoice> {
  const parsed = lnurlInvoiceSchema.safeParse(
    await postLnurlRelay('/lnurl/invoice', sessionToken, {
      target,
      amountMsat,
      ...(comment === undefined || comment === '' ? {} : { comment }),
    }),
  );
  if (!parsed.success) {
    throw new LnurlRelayError('failed');
  }
  return parsed.data;
}

/**
 * Failure of a Fond payout or deposit-address call, without throwing on an HTTP status.
 *
 * `status` is the HTTP status of the same-origin proxy answer (also for a 2xx
 * whose body is unreadable or fails the schema, then with `error: null`), or
 * `0` when the request itself failed (network error).
 */
export interface FondPayoutFailure {
  ok: false;
  /** HTTP status, or `0` for a network failure. */
  status: number;
  /** The api's `error` text, or `null` when the body was not that envelope. */
  error: string | null;
}

/**
 * Calls one `/fond/...` endpoint of the Fond account and reads its body
 * without logging the invoice or address.
 *
 * @param path - Same-origin path.
 * @param session - Bearer session.
 * @param init - Method (`GET` when omitted) and an optional JSON body.
 * @returns The raw response and its parsed JSON body, or a status `0` failure
 *   when the request did not answer.
 */
async function fondPayoutRequest(
  path: string,
  session: string,
  init: { method?: 'POST' | 'PUT'; json?: unknown } = {},
): Promise<{ response: Response; body: unknown } | FondPayoutFailure> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...(init.method === undefined ? {} : { method: init.method }),
      headers: {
        Authorization: `Bearer ${session}`,
        ...(init.json === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(init.json === undefined ? {} : { body: JSON.stringify(init.json) }),
    });
  } catch {
    return { ok: false, status: 0, error: null };
  }
  if (!response.ok) {
    return { ok: false, status: response.status, error: await readApiError(response) };
  }
  const body: unknown = await response.json().catch(() => null);
  return { response, body };
}

/**
 * Lists today's open Fond payouts through `GET /fond/payouts` (Bearer).
 *
 * Never throws on an HTTP status: `404` means the api's Fond surface is off,
 * `403` means this session is not the Fond account, and any other failure is
 * retried by the next tick.
 *
 * @param session - Bearer session of the Fond account.
 * @returns The parsed rows, or a {@link FondPayoutFailure}.
 */
export async function fetchFondPayouts(
  session: string,
): Promise<{ ok: true; payouts: FondPayout[] } | FondPayoutFailure> {
  const result = await fondPayoutRequest('/fond/payouts', session);
  if ('ok' in result) {
    return result;
  }
  const parsed = fondPayoutListSchema.safeParse(result.body);
  if (!parsed.success) {
    return { ok: false, status: result.response.status, error: null };
  }
  return { ok: true, payouts: parsed.data.payouts };
}

/**
 * Asks the api for one payout's invoice through `POST /fond/payouts/:id/invoice`.
 *
 * The api computes the amount from its stored USD amount; the app pays the
 * returned Spark invoice when there is one and the BOLT11 otherwise or when the
 * wallet refuses the Spark invoice, and never
 * rounds an amount itself.
 *
 * @param session - Bearer session of the Fond account.
 * @param id - Payout row id (URL-encoded into the path).
 * @returns The invoice, or a {@link FondPayoutFailure}.
 */
export async function postFondPayoutInvoice(
  session: string,
  id: string,
): Promise<{ ok: true; invoice: FondPayoutInvoice } | FondPayoutFailure> {
  const result = await fondPayoutRequest(
    `/fond/payouts/${encodeURIComponent(id)}/invoice`,
    session,
    { method: 'POST' },
  );
  if ('ok' in result) {
    return result;
  }
  const parsed = fondPayoutInvoiceSchema.safeParse(result.body);
  if (!parsed.success) {
    return { ok: false, status: result.response.status, error: null };
  }
  return { ok: true, invoice: parsed.data };
}

/**
 * Registers the Fond wallet's on-chain deposit address through
 * `PUT /fond/deposit-address` (Bearer). The api stores it idempotently and
 * returns it in the public `GET /fond/summary`.
 *
 * Never throws on an HTTP status: `400` is an address the api refused, `403`
 * a session that is not the Fond account, `404` an api whose Fond surface is
 * off, and `503` an api that cannot store it now.
 *
 * @param session - Bearer session of the Fond account.
 * @param address - The Fond wallet's static Bitcoin deposit address.
 * @returns The stored address, or a {@link FondPayoutFailure}.
 */
export async function putFondDepositAddress(
  session: string,
  address: string,
): Promise<{ ok: true; address: string } | FondPayoutFailure> {
  const result = await fondPayoutRequest('/fond/deposit-address', session, {
    method: 'PUT',
    json: { address },
  });
  if ('ok' in result) {
    return result;
  }
  const parsed = fondDepositAddressSchema.safeParse(result.body);
  if (!parsed.success) {
    return { ok: false, status: result.response.status, error: null };
  }
  return { ok: true, address: parsed.data.address };
}

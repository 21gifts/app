import { z } from 'zod';
import { ROLE_ORDER } from '@/lib/roles';
import { isUtcDay } from '@/lib/utc-day';

/** Notification stages stored on the signed-in account. */
export const NOTIFICATION_LEVELS = ['all', 'active', 'mentions', 'none'] as const;

/** One of {@link NOTIFICATION_LEVELS}. */
export type NotificationLevel = (typeof NOTIFICATION_LEVELS)[number];

/** Typing unit stored on an account. Missing means bitcoin. */
export type AmountUnit = 'btc' | 'fiat';

/**
 * Runtime schema for the owner `funding` object on `GET /me`.
 *
 * `status` is effective (`none` when there is no grant row). `trialUtcDate` is
 * the UTC day when status is `trial`. `admittedAt` is epoch ms when admitted.
 * `reviewedByName` is the live display name of the deciding staff member when
 * admitted, else `null`.
 */
export const ownerFundingSchema = z.object({
  status: z.enum(['none', 'pending', 'trial', 'admitted', 'rejected']),
  trialUtcDate: z.string().nullable(),
  admittedAt: z.number().nullable(),
  reviewedByName: z.string().nullable(),
  /** True when the owner should see the stopped-daily-payout notice. Optional so older payloads still parse. */
  dailyPayoutStoppedNotice: z.boolean().optional(),
  /**
   * For a member in the grant program today: true while the owner's
   * qualifying shop payments today and yesterday UTC are below
   * `shopPaymentRequiredSats` (also true, failing closed, without a stored
   * price or on a roster skip), false once they reach it. False outside the
   * program, `null` when a read failed.
   */
  shopPaymentDue: z.boolean().nullable().optional(),
  /**
   * Whole sats of the member's qualifying shop payments on the payout UTC day
   * and the day before, together. `null` when the member is not in the grant
   * program today or the read failed. Optional so older payloads still parse;
   * missing means `null`.
   */
  shopPaymentSats: z.number().int().nonnegative().nullable().optional(),
  /**
   * Whole sats of the member's shop payments on the same two UTC days that are
   * sent but that the shop's wallet has not received yet. They are not part of
   * `shopPaymentSats` and count only once they arrive. `null` when the member
   * is not in the grant program today or the read failed. Optional so older
   * payloads still parse; missing means `null`.
   */
  shopPaymentPendingSats: z.number().int().nonnegative().nullable().optional(),
  /**
   * Whole sats those shop payments must reach: half the daily grant, rounded
   * up, at least 1. `null` when the member is not in the grant program, the
   * server has no usable stored BTC price, the daily roster decides a skip,
   * or a read failed. Optional so older
   * payloads still parse; missing means `null`.
   */
  shopPaymentRequiredSats: z.number().int().nonnegative().nullable().optional(),
  /** Today's one payout state and, when present, its single reason. */
  payoutToday: z
    .object({
      state: z.enum(['paid', 'due', 'blocked']),
      reason: z.string().nullable(),
    })
    .nullable()
    .optional(),
});

/**
 * Owner-facing funding-program grant JSON.
 */
export type OwnerFunding = z.infer<typeof ownerFundingSchema>;

/**
 * Runtime schema for an {@link Account} as returned by the api.
 *
 * Kept as the single source of truth: {@link Account} is inferred from it so
 * the compile-time type and the runtime validation can never drift apart.
 */
export const accountSchema = z.object({
  id: z.string(),
  linkingKey: z.string().nullable(),
  role: z.enum(ROLE_ORDER),
  name: z.string().min(1).nullable(),
  /** Unique LUD-16 / NIP-05 local-part. Optional so older api bodies still parse. */
  username: z.string().min(1).nullable().optional(),
  location: z.string().min(1).nullable(),
  lightningAddress: z.string().nullable(),
  lightningAddressVerified: z.boolean(),
  forumLawsDismissed: z.boolean(),
  createdAt: z.number(),
  /** Epoch ms of the first living-room rules agreement, or `null` if not yet agreed. */
  rulesAgreedAt: z.number().nullable(),
  viewKey: z.string().regex(/^[0-9a-f]{64}$/),
  /** About me note, or `null` when unfilled (name-only auto notes). */
  aboutMe: z.string().nullable(),
  /**
   * Forum message id for a filled About me note. Optional so older api bodies
   * still parse; missing means null. Set only when `aboutMe` is non-null.
   */
  aboutMessageId: z.string().nullable().optional(),
  /** True when the live profile note has a photo. Optional so older api bodies still parse. */
  aboutMeHasPhoto: z.boolean().optional().default(false),
  /** Next onboarding step from the api, or `null` when onboarding is done. */
  setup: z.enum(['wallet', 'name', 'username', 'lightning-address', 'rules']).nullable(),
  /** Fields still missing for posts (may include skipped onboarding steps). */
  missing: z.array(z.enum(['wallet', 'name', 'username', 'lightning-address', 'rules'])),
  /**
   * True when a recovery phrase is required for this account (new register or
   * first-passkey claim). The wallet balance block reads it together with
   * `passkeyCredentialId` (`canUnlockWallet`); the recovery-phrase view does not.
   * Optional so older api bodies still parse; omitted or false means an
   * existing member.
   */
  walletRequired: z.boolean().optional(),
  /**
   * Epoch ms the api may record after a recovery phrase was shown. The app
   * does not read this field. Null when that has not been recorded.
   * Optional so older api bodies still parse.
   */
  walletBackupSeenAt: z.number().nullable().optional(),
  /**
   * True once the member finished or skipped the one-time wallet tour on the
   * forum home (`POST /me/wallet-intro-seen`). Optional so older api bodies
   * still parse; a missing field counts as seen.
   */
  walletIntroSeen: z.boolean().optional(),
  /**
   * True when the member used a wallet outside 21.gifts before the in-app
   * wallet: the Receive view then offers to move that Bitcoin here. Optional
   * so older api bodies still parse; a missing field hides the offer.
   */
  hadExternalWallet: z.boolean().optional(),
  /**
   * Seed passkey credential id (base64url). Present once a seed passkey
   * exists: new accounts from the start, and older accounts after seed
   * finish (which also sets `walletRequired`). Missing or null means no seed.
   */
  passkeyCredentialId: z.string().min(1).nullable().optional(),
  /**
   * Identity public key of the in-app wallet claimed by `PUT /me/wallet`
   * (66 lower-case hex), or `null` before a claim. Optional so older api
   * bodies still parse.
   */
  sparkPubkey: z.string().nullable().optional(),
  /**
   * Public identity key that 21.gifts' read-only Spark viewer uses. The wallet
   * validates its exact 66-character lower-case hex shape before using it.
   */
  walletViewerPublicKey: z.string().nullable().optional(),
  /**
   * True once the in-app wallet registered the account's address. The wallet
   * and the username are then fixed. Optional so older api bodies still
   * parse; the setup step only opens when this is strictly `false`.
   */
  sparkWalletVerified: z.boolean().optional(),
  /**
   * True after a passkey-renew ceremony failed and the member has not
   * acknowledged the notice. Optional; missing means false.
   */
  passkeyRenewFailed: z.boolean().optional(),
  /** True after the member confirmed a failed renew. The gate stays closed. */
  passkeyRenewClosed: z.boolean().optional(),
  /**
   * True when the open failure is a passkey that did not yield the
   * recovery-phrase key. Optional; missing means false.
   */
  passkeyRenewPrfUnsupported: z.boolean().optional(),
  /**
   * True once 21.gifts stores the account's share of a social recovery for
   * its current verified wallet. Optional so older api bodies still parse;
   * missing means not set up.
   */
  socialRecoverySetUp: z.boolean().optional(),
  /**
   * True after the owner has posted at least one forum note. Optional so current
   * develop api bodies still parse; the introduce overlay only opens when this
   * is strictly `false`.
   */
  hasPosted: z.boolean().optional(),
  /**
   * In-app and Web Push filter. Optional so current develop api bodies still
   * parse; missing or an unknown string, including the dropped value
   * `messages`, means {@link accountNotificationLevel} returns `all`.
   */
  notificationLevel: z.preprocess(
    (value) =>
      typeof value === 'string' && !(NOTIFICATION_LEVELS as readonly string[]).includes(value)
        ? undefined
        : value,
    z.enum(NOTIFICATION_LEVELS).optional(),
  ),
  /**
   * True when the owner wants a notification for each received heart. Optional
   * so older api bodies still parse; missing means true in the UI.
   */
  notifyHearts: z.boolean().optional(),
  /**
   * Typing unit for amount fields (`btc` or `fiat`). Optional so older api
   * bodies still parse. Missing means bitcoin in the UI.
   */
  amountUnit: z.enum(['btc', 'fiat']).optional(),
  /**
   * Whole sats one heart click sends. Optional so older api bodies still
   * parse; missing means 1 in the UI.
   */
  heartSats: z.number().int().min(1).max(10_000_000).optional(),
  /** Stored UI language. Missing means an older api; `null` means unset. */
  locale: z.enum(['en', 'de', 'es', 'fil']).nullable().optional(),
  /** Stored preferred currency. Missing means an older api; `null` means unset. */
  fiat: z.enum(['CHF', 'EUR', 'USD', 'PHP']).nullable().optional(),
  /**
   * Owner funding-program grant. Optional so mixed deploys parse. `basis` is
   * `null`; verified+ is an object (`status: 'none'` when there is no row).
   * Missing or `undefined` is the same as `null` (no funding object).
   */
  funding: ownerFundingSchema.nullable().optional(),
  /**
   * Compatibility location for today's payout on basis accounts. Funding's
   * `payoutToday` is the only source whenever `funding` is an object, including
   * when `payoutToday` is null; this field is read only when `funding` is null
   * or absent.
   */
  grantPayoutToday: z
    .object({
      state: z.enum(['paid', 'due', 'blocked']),
      reason: z.string().nullable(),
    })
    .nullable()
    .optional(),
});

/**
 * An authenticated 21.gifts account.
 *
 * `role` is the live membership tier (`basis`, `verified`, `director`,
 * `moderator`, `fond`, `software_developer`, `initiator`, or `founder`);
 * `linkingKey` is a
 * leftover wallet public key from the retired LNURL-auth login, or `null` for
 * passkey-created accounts.
 * `name` is the non-empty display name, or `null` until the giver sets one.
 * `location` is an optional free-text place (never `""`; empty clears to `null`).
 * `lightningAddress` and `lightningAddressVerified` are accepted from the api
 * for older accounts but unused in the UI: a member receives only on the
 * in-app wallet (`sparkWalletVerified`), and the app cannot link an external
 * address. `forumLawsDismissed` is true after the user dismissed
 * the welcome-forum living-room laws hint; false for new accounts and until
 * they click the X. Forum role tags use `role`, not this flag.
 * `rulesAgreedAt` is the epoch ms of the first agreement to the living-room
 * rules, or `null` until the giver agrees. `viewKey` is a 64-character
 * lowercase hex capability key for the public read-only profile URL
 * `/view/<viewKey>` (owner `/me` only; never shown on the public view payload;
 * never rendered as visible text in the signed-in profile UI).
 * `aboutMe` is the profile card note, or `null` until the giver writes one
 * (name-only auto notes from the api are `null`).
 * `aboutMessageId` is the forum message id for that note when `aboutMe` is
 * set, or `null`. Omitted on older api builds; treat missing as null.
 * `aboutMeHasPhoto` is true when the live profile note has a photo (optional
 * on older api bodies; defaults to false).
 * `setup` is the next onboarding screen (`name`, `username`,
 * `lightning-address`, `rules`) or `null` when onboarding is complete
 * (including after skips). The schema still accepts `wallet` from older
 * responses, and the app does not route to `/wallet` for it. `missing` lists
 * fields still unset for posting; skipped steps stay listed until filled.
 * `walletRequired` is true for a new passkey account and after seed finish;
 * omitted or false means no seed has been stored yet. The app does not use it
 * to choose Add versus Show. The renew gate is `walletRequired === false` and
 * `passkeyRenewClosed !== true`. `passkeyRenewFailed` only selects the failure
 * step. `passkeyRenewPrfUnsupported` selects the missing-key wording on that
 * step. `walletBackupSeenAt` is epoch ms the api may
 * record; the app does not read it. `walletIntroSeen` is false until the
 * member finished or skipped the wallet tour on `/welcome`; omitted on older
 * api builds, which counts as seen (no tour). `hadExternalWallet` is true
 * when the member used an outside wallet before; omitted on older api builds,
 * which hides the Receive view's move offer. `passkeyCredentialId` is set once a seed
 * passkey exists; missing or null means no seed.
 * `sparkPubkey` is the claimed in-app wallet key and `sparkWalletVerified`
 * is true once that wallet registered the account's address; then the
 * username can no longer change. Both are omitted on older api builds.
 * `socialRecoverySetUp` is true once 21.gifts stores the account's share of a
 * social recovery for its current verified wallet; omitted on older api
 * builds, which counts as not set up.
 * `hasPosted` is true after the owner has posted in the forum, false until then,
 * and omitted on older api builds (the introduce overlay fails open when the
 * field is missing).
 * `notificationLevel` is `all` (every living-room post, reply, and gift),
 * `active` (only posts with a gift), `mentions` (replies to the owner, gifts
 * they receive, and @username marks), or `none` (none of that living-room
 * stream, including the dedicated @username channel). Omitted on older api
 * builds and on an unknown string, including the dropped value `messages`;
 * treat as `all`.
 * `notifyHearts` is true when the owner wants a notification for each received
 * heart. Omitted on older api builds; treat as true.
 * `amountUnit` is `btc` or `fiat` for amount fields. Omitted on older api
 * builds; treat as `btc`.
 * `heartSats` is the whole-sat amount one heart sends. Omitted on older api
 * builds; treat as 1.
 * `locale` is the stored UI language and `fiat` is the stored preferred
 * currency. For either field, omitted means an older api response that must
 * not be synchronized, while `null` means the account preference is unset.
 * `funding` is the owner grant object, `null` for `basis`, and omitted on
 * older api builds (treat missing like `null`).
 */
export type Account = z.infer<typeof accountSchema>;

/**
 * Notification stage stored on an account, defaulting to `all` when omitted.
 *
 * @param account - Parsed {@link Account} (field may be missing).
 * @returns `all`, `active`, `mentions`, or `none`.
 */
export function accountNotificationLevel(account: Account): NotificationLevel {
  return account.notificationLevel ?? 'all';
}

/**
 * Whole sats one heart click sends for this account.
 *
 * A missing field on an older api body means 1, not 0.
 *
 * @param account - Parsed account, or `null` before it loaded.
 * @returns `account.heartSats`, or 1 when the field is missing.
 */
export function accountHeartSats(account: Pick<Account, 'heartSats'> | null): number {
  return account?.heartSats ?? 1;
}

/**
 * Runtime schema for a public read-only profile from `GET /view/:viewKey`.
 *
 * `hasPasskey` is true when the profile already has a registered passkey
 * (invite claim is then unnecessary).
 */
export const viewProfileSchema = z.object({
  name: z.string().min(1).nullable(),
  /** Unique LUD-16 / NIP-05 local-part. Optional so older api bodies still parse. */
  username: z.string().min(1).nullable().optional(),
  location: z.string().min(1).nullable(),
  lightningAddress: z.string().nullable(),
  lightningAddressVerified: z.boolean(),
  createdAt: z.number(),
  hasPasskey: z.boolean(),
  /** About me note, or `null` when unfilled. */
  aboutMe: z.string().nullable(),
  /**
   * Forum message id for a filled About me note. Optional so older api bodies
   * still parse; missing means null. Set only when `aboutMe` is non-null.
   */
  aboutMessageId: z.string().nullable().optional(),
  /** True when the live profile note has a photo. Optional so older api bodies still parse. */
  aboutMeHasPhoto: z.boolean().optional().default(false),
  /** Account id. Optional so an older short body still parses. */
  id: z.string().min(1).optional(),
  /** Membership role. Optional so an older short body still parses. */
  role: z.enum(ROLE_ORDER).optional(),
  postCount: z.number().int().nonnegative().optional(),
  replyCount: z.number().int().nonnegative().optional(),
  shopCount: z.number().int().nonnegative().optional(),
  creditCount: z.number().int().nonnegative().optional(),
  /** Live profile note, or null. Optional so an older short body still parses. */
  profileMessage: z.record(z.unknown()).nullable().optional(),
  fundingReviewedAt: z.number().nullable().optional(),
  fundingReviewedByName: z.string().nullable().optional(),
});

/**
 * Public profile fields returned by the view-key endpoint.
 * Omits the view-key value, linkingKey, trust, and owner settings.
 * `aboutMeHasPhoto` is true when the live profile note has a photo.
 */
export type ViewProfile = z.infer<typeof viewProfileSchema>;

/** BTC amount string from the api: whole sats as BTC with exactly 8 decimals. */
export const btcAmountStringSchema = z.string().regex(/^\d+\.\d{8}$/);

/** USD amount string from the api: exactly 2 decimals. */
export const usdAmountStringSchema = z.string().regex(/^\d+\.\d{2}$/);

/** Fiat amount string from the api: two decimals, or `null` when that currency could not be summed. */
export const fiatAmountSchema = usdAmountStringSchema.nullable();

/**
 * FX provenance for gift-day BTC-USD closes plus CHF/EUR/PHP quotes on
 * `GET /gifts/stats` and `GET /gifts?day=`.
 */
export const giftStatsFxSchema = z.object({
  quote: z.literal('BTC-USD'),
  dayBasis: z.literal('utc'),
  source: z.literal('coinbase-exchange-daily-close'),
  quotes: z.array(
    z.object({
      code: z.enum(['USD', 'CHF', 'EUR', 'PHP']),
      pair: z.string().min(1),
      source: z.string().min(1),
    }),
  ),
});

/**
 * One UTC day in the cumulative spend series from `GET /gifts/stats`.
 * `giftCount` is omitted by older apis; consumers treat a missing count as 0.
 */
export const spendDaySchema = z.object({
  day: z.string(),
  giftCount: z.number().int().nonnegative().optional(),
  officialCount: z.number().int().nonnegative().optional(),
  sats: z.number().int().nonnegative(),
  cumulativeSats: z.number().int().nonnegative(),
  btc: btcAmountStringSchema,
  cumulativeBtc: btcAmountStringSchema,
  usd: usdAmountStringSchema,
  cumulativeUsd: usdAmountStringSchema,
  chf: fiatAmountSchema,
  eur: fiatAmountSchema,
  php: fiatAmountSchema,
  cumulativeChf: fiatAmountSchema,
  cumulativeEur: fiatAmountSchema,
  cumulativePhp: fiatAmountSchema,
});

/**
 * Per-month totals from `GET /gifts/stats`.
 */
export const monthSpendSchema = z.object({
  month: z.string(),
  giftCount: z.number().int().nonnegative(),
  sats: z.number().int().nonnegative(),
  btc: btcAmountStringSchema,
  usd: usdAmountStringSchema,
  chf: fiatAmountSchema,
  eur: fiatAmountSchema,
  php: fiatAmountSchema,
});

/**
 * Runtime schema for the payload of `GET /gifts/stats`.
 */
export const giftStatsSchema = z.object({
  totalSats: z.number().int().nonnegative(),
  totalBtc: btcAmountStringSchema,
  totalUsd: usdAmountStringSchema,
  totalChf: fiatAmountSchema,
  totalEur: fiatAmountSchema,
  totalPhp: fiatAmountSchema,
  giftCount: z.number().int().nonnegative(),
  recipientCount: z.number().int().nonnegative(),
  firstPaidAt: z.string().nullable(),
  lastPaidAt: z.string().nullable(),
  spendOverTime: z.array(spendDaySchema),
  byMonth: z.array(monthSpendSchema),
  fx: giftStatsFxSchema,
});

/**
 * Aggregated outbound gift statistics from the api.
 */
export type GiftStats = z.infer<typeof giftStatsSchema>;

/**
 * A decimal price string from the api, such as `"62345.12"`. `"0"` parses here
 * and is treated as no price by `spotRateDay`.
 */
const spotPriceSchema = z.string().regex(/^\d+(\.\d+)?$/);

/**
 * Runtime schema for the payload of `GET /fx/spot`: the current price of
 * 1 BTC in each fiat the api could price. A missing code has no rate now.
 * Without any quote the api answers `asOf` and `source` `null` and empty `rates`.
 */
export const fxSpotSchema = z.object({
  asOf: z.string().nullable(),
  source: z.string().nullable(),
  rates: z
    .object({
      USD: spotPriceSchema,
      CHF: spotPriceSchema,
      EUR: spotPriceSchema,
      PHP: spotPriceSchema,
    })
    .partial(),
});

/** Parsed `GET /fx/spot` body. */
export type FxSpot = z.infer<typeof fxSpotSchema>;

/**
 * One UTC day of shop activity from `GET /shops/activity`.
 */
export const shopActivityDaySchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  shopCount: z.number().int().nonnegative(),
});

/**
 * Runtime schema for the payload of `GET /shops/activity`.
 *
 * Exactly 30 unique contiguous UTC days, oldest first.
 */
export const shopActivitySchema = z.object({
  days: z
    .array(shopActivityDaySchema)
    .length(30)
    .refine((days) => {
      const seen = new Set<string>();
      for (let i = 0; i < days.length; i += 1) {
        const day = days[i]!.day;
        if (seen.has(day)) {
          return false;
        }
        seen.add(day);
        if (i === 0) {
          continue;
        }
        const prevMs = Date.parse(`${days[i - 1]!.day}T00:00:00.000Z`);
        const dayMs = Date.parse(`${day}T00:00:00.000Z`);
        if (dayMs - prevMs !== 86_400_000) {
          return false;
        }
      }
      return true;
    }),
});

/**
 * Shop count for one UTC day.
 */
export type ShopActivityDay = z.infer<typeof shopActivityDaySchema>;

/**
 * Runtime schema for one shop row from `GET /shops/activity/shops`.
 *
 * `npub` and `username` may be null. `activeDays` counts UTC days in the
 * window with at least one POS charge by the assigned till account.
 * `lastChargeDay` is that account's latest POS charge day, null when never.
 */
export const shopActivityShopSchema = z.object({
  noteId: z.string().min(1),
  name: z.string(),
  npub: z.string().min(1).nullable(),
  accountId: z.string().min(1),
  username: z.string().min(1).nullable(),
  activeDays: z.number().int().nonnegative(),
  lastChargeDay: z.string().refine(isUtcDay).nullable(),
});

/**
 * Runtime schema for the payload of `GET /shops/activity/shops` (staff).
 *
 * `shops` keeps the api order: never used first, then oldest last charge first.
 */
export const shopActivityShopsSchema = z.object({
  windowDays: z.number().int().positive(),
  today: z.string().refine(isUtcDay),
  shops: z.array(shopActivityShopSchema),
});

/**
 * One shop row of the staff per-shop activity table.
 */
export type ShopActivityShop = z.infer<typeof shopActivityShopSchema>;

/**
 * Staff per-shop activity table from the api.
 */
export type ShopActivityShops = z.infer<typeof shopActivityShopsSchema>;

/**
 * Runtime schema for the payload of `GET /funding/goal`.
 *
 * Exactly 7 unique contiguous UTC days, oldest first, plus how many shops
 * had a charge on at least 5 of those days. Not {@link shopActivitySchema}.
 */
export const grantContinuationSchema = z.object({
  days: z
    .array(shopActivityDaySchema)
    .length(7)
    .refine((days) => {
      const seen = new Set<string>();
      for (let i = 0; i < days.length; i += 1) {
        const day = days[i]!.day;
        if (seen.has(day)) {
          return false;
        }
        seen.add(day);
        if (i === 0) {
          continue;
        }
        const prevMs = Date.parse(`${days[i - 1]!.day}T00:00:00.000Z`);
        const dayMs = Date.parse(`${day}T00:00:00.000Z`);
        if (dayMs - prevMs !== 86_400_000) {
          return false;
        }
      }
      return true;
    }),
  qualifyingShops: z.number().int().nonnegative(),
});

/**
 * Grant-goal measurement from `GET /funding/goal`.
 */
export type GrantContinuation = z.infer<typeof grantContinuationSchema>;

/**
 * Runtime schema for the public payload of `GET /funding/places`.
 *
 * The current grant round: how many people moderators may admit, how many
 * they have admitted, how many places are left, and the active-shop goal
 * that opens the next round.
 */
export const grantPlacesSchema = z.object({
  round: z.number().int().positive(),
  startsAt: z.string(),
  places: z.number().int().nonnegative(),
  admitted: z.number().int().nonnegative(),
  placesLeft: z.number().int().nonnegative(),
  nextGoalShops: z.number().int().positive(),
});

/**
 * Grant round places from `GET /funding/places`.
 */
export type GrantPlaces = z.infer<typeof grantPlacesSchema>;

/**
 * Runtime schema for `GET /messages/stats`.
 * `postCount` counts living notes and replies together.
 */
export const postStatsSchema = z.object({
  postCount: z.number().int().nonnegative(),
  postsOverTime: z.array(
    z.object({
      day: z.string(),
      postCount: z.number().int().nonnegative(),
    }),
  ),
});

/** Living forum notes and replies, by UTC day. */
export type PostStats = z.infer<typeof postStatsSchema>;

/**
 * One UTC day in the wallet balance series from `GET /wallets/stats`.
 * Each wallet's last reported balance is carried forward.
 */
export const walletStatsDaySchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  totalSats: z.number().int().nonnegative(),
  totalBtc: btcAmountStringSchema,
  walletCount: z.number().int().nonnegative(),
  fundedWalletCount: z.number().int().nonnegative(),
});

/**
 * Runtime schema for the payload of `GET /wallets/stats`.
 * `walletCount` counts wallets that ever reported a balance; `fundedWalletCount`
 * is the subset with a current balance above zero.
 */
export const walletStatsSchema = z.object({
  walletCount: z.number().int().nonnegative(),
  fundedWalletCount: z.number().int().nonnegative(),
  totalSats: z.number().int().nonnegative(),
  totalBtc: btcAmountStringSchema,
  asOf: z.string().nullable(),
  balanceOverTime: z.array(walletStatsDaySchema),
});

/** Self-reported 21.gifts wallet totals, by UTC day. */
export type WalletStats = z.infer<typeof walletStatsSchema>;

/** Parties on a wallet-usage flow. No person, account, or payment id is included. */
export const WALLET_PARTIES = ['outside', 'members', 'fund', 'platform'] as const;

/** One side of a wallet-usage flow. */
export type WalletParty = (typeof WALLET_PARTIES)[number];

/** Why a wallet payment was made. */
export const WALLET_PURPOSES = [
  'deposit',
  'withdrawal',
  'shop_purchase',
  'forum_gift',
  'transfer',
  'fund_deposit',
  'fund_payout',
  'other',
] as const;

/** One purpose on `GET /wallets/usage`. */
export type WalletPurpose = (typeof WALLET_PURPOSES)[number];

/** Amount-bucket keys, smallest first. */
export const WALLET_AMOUNT_BUCKETS = [
  '1',
  '2-10',
  '11-100',
  '101-1k',
  '1k-10k',
  '10k-100k',
  '100k+',
] as const;

/** One amount-bucket key. */
export type WalletAmountBucket = (typeof WALLET_AMOUNT_BUCKETS)[number];

/** UTC `YYYY-MM-DD` day key on the usage payload. */
const walletUsageDayKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/**
 * Count and volume for one purpose on one UTC day.
 * Unknown extra fields are accepted and stripped.
 */
export const walletUsagePurposeCellSchema = z.object({
  count: z.number().int().nonnegative(),
  sats: z.number().int().nonnegative(),
});

/** Payments of one purpose on one day. */
export type WalletUsagePurposeCell = z.infer<typeof walletUsagePurposeCellSchema>;

/**
 * One UTC day of `GET /wallets/usage`.
 * Every purpose key is required. Unknown extra fields are accepted and stripped.
 */
export const walletUsageDaySchema = z.object({
  day: walletUsageDayKeySchema,
  purposes: z.object({
    deposit: walletUsagePurposeCellSchema,
    withdrawal: walletUsagePurposeCellSchema,
    shop_purchase: walletUsagePurposeCellSchema,
    forum_gift: walletUsagePurposeCellSchema,
    transfer: walletUsagePurposeCellSchema,
    fund_deposit: walletUsagePurposeCellSchema,
    fund_payout: walletUsagePurposeCellSchema,
    other: walletUsagePurposeCellSchema,
  }),
  activeWalletCount: z.number().int().nonnegative(),
  sendingWalletCount: z.number().int().nonnegative(),
  receivingWalletCount: z.number().int().nonnegative(),
});

/** One UTC day of wallet use. */
export type WalletUsageDay = z.infer<typeof walletUsageDaySchema>;

/**
 * Payments from one party to another on one UTC day, for one purpose.
 * Unknown extra fields are accepted and stripped.
 */
export const walletUsageFlowSchema = z.object({
  day: walletUsageDayKeySchema,
  from: z.enum(WALLET_PARTIES),
  to: z.enum(WALLET_PARTIES),
  purpose: z.enum(WALLET_PURPOSES),
  count: z.number().int().nonnegative(),
  sats: z.number().int().nonnegative(),
  feeSats: z.number().int().nonnegative(),
});

/** One aggregated flow row. */
export type WalletUsageFlow = z.infer<typeof walletUsageFlowSchema>;

/**
 * How many payments fell in one size bucket.
 * `maxSats` is null on the open top bucket.
 */
export const walletUsageBucketSchema = z.object({
  key: z.enum(WALLET_AMOUNT_BUCKETS),
  minSats: z.number().int().nonnegative(),
  maxSats: z.number().int().nonnegative().nullable(),
  count: z.number().int().nonnegative(),
  sats: z.number().int().nonnegative(),
});

/** One payment-size bucket. */
export type WalletUsageBucket = z.infer<typeof walletUsageBucketSchema>;

/** Payment count in one UTC hour. The payload carries 24 of these. */
export const walletUsageHourSchema = z.object({
  hourUtc: z.number().int().min(0).max(23),
  count: z.number().int().nonnegative(),
});

/** One hour of the time-of-day chart. */
export type WalletUsageHour = z.infer<typeof walletUsageHourSchema>;

/** Forum gifts and hearts on one UTC day, including the 28 days before release. */
export const walletUsageForumDaySchema = z.object({
  day: walletUsageDayKeySchema,
  gifts: z.number().int().nonnegative(),
  hearts: z.number().int().nonnegative(),
  sats: z.number().int().nonnegative(),
});

/** One forum day. */
export type WalletUsageForumDay = z.infer<typeof walletUsageForumDaySchema>;

/** Shop till charges created and paid on one UTC day. */
export const walletUsageShopDaySchema = z.object({
  day: walletUsageDayKeySchema,
  created: z.number().int().nonnegative(),
  paid: z.number().int().nonnegative(),
});

/** One shop-till day. */
export type WalletUsageShopDay = z.infer<typeof walletUsageShopDaySchema>;

/**
 * Headline totals since the wallet release.
 * `topFiveSenderShare` is a fraction from 0 to 1.
 */
export const walletUsageTotalsSchema = z.object({
  paymentCount: z.number().int().nonnegative(),
  volumeSats: z.number().int().nonnegative(),
  feeSats: z.number().int().nonnegative(),
  medianSats: z.number().nonnegative(),
  averageSats: z.number().nonnegative(),
  activeWalletCount: z.number().int().nonnegative(),
  sendingWalletCount: z.number().int().nonnegative(),
  topFiveSenderShare: z.number().min(0).max(1),
  heartCount: z.number().int().nonnegative(),
  paidShopChargeCount: z.number().int().nonnegative(),
});

/** Headline totals. */
export type WalletUsageTotals = z.infer<typeof walletUsageTotalsSchema>;

/**
 * Runtime schema for `GET /wallets/usage`.
 *
 * Unknown extra fields are accepted and stripped. A missing required field
 * fails parsing, and the loader then shows its error line.
 */
export const walletUsageSchema = z.object({
  releasedAt: z.string(),
  asOf: z.string().nullable(),
  totals: walletUsageTotalsSchema,
  days: z.array(walletUsageDaySchema),
  flows: z.array(walletUsageFlowSchema),
  amountBuckets: z.array(walletUsageBucketSchema),
  hours: z.array(walletUsageHourSchema).length(24),
  forum: z.array(walletUsageForumDaySchema),
  shopCharges: z.array(walletUsageShopDaySchema),
});

/** How the in-app wallet has been used since its release. Aggregates only. */
export type WalletUsage = z.infer<typeof walletUsageSchema>;

/**
 * FX on account activity. `quotes` is optional so payloads from an api that
 * has not yet shipped gift-stats fiat currencies still parse.
 */
export const activityFxSchema = giftStatsFxSchema.extend({
  quotes: giftStatsFxSchema.shape.quotes.optional(),
});

/**
 * One UTC day on an activity series. CHF/EUR/PHP columns are optional for the
 * same reason as {@link activityFxSchema}. `usd` and `cumulativeUsd` may be
 * `null` when that currency could not be summed; gift-stats
 * {@link spendDaySchema} days stay non-null USD.
 */
export const activitySpendDaySchema = spendDaySchema
  .partial({
    chf: true,
    eur: true,
    php: true,
    cumulativeChf: true,
    cumulativeEur: true,
    cumulativePhp: true,
  })
  .extend({
    usd: fiatAmountSchema,
    cumulativeUsd: fiatAmountSchema,
  });

/**
 * One UTC day on a loan balance series (`owedOverTime` / `creditOverTime`).
 *
 * Unlike {@link activitySpendDaySchema} / {@link spendDaySchema}, sats and
 * amount strings may be negative (open debt or credit can fall below zero).
 * Own signed regexes — does not relax the unsigned gift-day schemas.
 * Every fiat field (USD included) is nullable: a loan movement stores no fiat
 * figure, so the api sends `null` for all of them on loan days.
 */
export const loanSpendDaySchema = z.object({
  day: z.string(),
  giftCount: z.number().int().nonnegative().optional(),
  officialCount: z.number().int().nonnegative().optional(),
  sats: z.number().int(),
  cumulativeSats: z.number().int(),
  btc: z.string().regex(/^-?\d+\.\d{8}$/),
  cumulativeBtc: z.string().regex(/^-?\d+\.\d{8}$/),
  usd: z
    .string()
    .regex(/^-?\d+\.\d{2}$/)
    .nullable(),
  cumulativeUsd: z
    .string()
    .regex(/^-?\d+\.\d{2}$/)
    .nullable(),
  chf: z
    .string()
    .regex(/^-?\d+\.\d{2}$/)
    .nullable(),
  eur: z
    .string()
    .regex(/^-?\d+\.\d{2}$/)
    .nullable(),
  php: z
    .string()
    .regex(/^-?\d+\.\d{2}$/)
    .nullable(),
  cumulativeChf: z
    .string()
    .regex(/^-?\d+\.\d{2}$/)
    .nullable(),
  cumulativeEur: z
    .string()
    .regex(/^-?\d+\.\d{2}$/)
    .nullable(),
  cumulativePhp: z
    .string()
    .regex(/^-?\d+\.\d{2}$/)
    .nullable(),
});

/**
 * One day on an owed or credit loan series.
 */
export type LoanSpendDay = z.infer<typeof loanSpendDaySchema>;

/**
 * Runtime schema for signed-in, member, and public-view activity
 * (`GET /me/activity`, `GET /members/:id/activity`, `GET /view/:viewKey/activity`).
 *
 * Series share the gift-stats day shape, with optional CHF/EUR/PHP and
 * nullable USD. Totals include house gifts and forum zaps. Optional loan
 * balance fields (`owedSats` / `creditSats` and their over-time series) are
 * omitted on older api bodies; the app treats missing as empty / 0.
 */
export const accountActivitySchema = z.object({
  donatedSats: z.number().int().nonnegative(),
  receivedSats: z.number().int().nonnegative(),
  donatedOverTime: z.array(activitySpendDaySchema),
  receivedOverTime: z.array(activitySpendDaySchema),
  owedSats: z.number().int().optional(),
  creditSats: z.number().int().optional(),
  owedOverTime: z.array(loanSpendDaySchema).optional(),
  creditOverTime: z.array(loanSpendDaySchema).optional(),
  fx: activityFxSchema,
});

/**
 * Given and received sat totals plus cumulative series for one account.
 */
export type AccountActivity = z.infer<typeof accountActivitySchema>;

/**
 * One outbound gift in `GET /gifts?day=`.
 */
export const giftDayGiftSchema = z.object({
  paidAt: z.string(),
  amountSats: z.number().int().nonnegative(),
  amountBtc: btcAmountStringSchema,
  amountUsd: usdAmountStringSchema,
  amountChf: fiatAmountSchema,
  amountEur: fiatAmountSchema,
  amountPhp: fiatAmountSchema,
  recipient: z.string(),
});

/**
 * Runtime schema for the payload of `GET /gifts?day=YYYY-MM-DD`.
 */
export const giftDaySchema = z.object({
  day: z.string(),
  giftCount: z.number().int().nonnegative(),
  totalSats: z.number().int().nonnegative(),
  totalBtc: btcAmountStringSchema,
  totalUsd: usdAmountStringSchema,
  totalChf: fiatAmountSchema,
  totalEur: fiatAmountSchema,
  totalPhp: fiatAmountSchema,
  gifts: z.array(giftDayGiftSchema),
  fx: giftStatsFxSchema,
});

/**
 * Outbound gifts for one UTC day from the api.
 */
export type GiftDay = z.infer<typeof giftDaySchema>;

/**
 * One gift in a per-day list.
 */
export type GiftDayGift = z.infer<typeof giftDayGiftSchema>;

/**
 * Runtime schema for passkey begin (`register` or `authenticate`).
 *
 * `options` is the WebAuthn JSON options object (challenge, rp, user, …).
 */
export const passkeyBeginSchema = z.object({
  challengeId: z.string(),
  options: z.record(z.unknown()),
});

/**
 * A freshly minted passkey ceremony (register or authenticate).
 */
export type PasskeyBegin = z.infer<typeof passkeyBeginSchema>;

/**
 * Runtime schema for passkey finish: session token plus account.
 */
export const passkeySessionSchema = z.object({
  token: z.string(),
  account: accountSchema,
});

/**
 * A session issued immediately after a successful passkey ceremony.
 */
export type PasskeySession = z.infer<typeof passkeySessionSchema>;

/**
 * Runtime schema for social recovery begin: the creation options for the new
 * passkey, plus the id and username of the account the old wallet belongs to.
 */
export const recoveryBeginSchema = passkeyBeginSchema.extend({
  accountId: z.string(),
  username: z.string(),
});

/**
 * A started social recovery of one account.
 */
export type RecoveryBegin = z.infer<typeof recoveryBeginSchema>;

/**
 * Runtime schema for one wallet the owner's account used before a social
 * recovery. `balanceSats` is the public explorer balance the api read, or
 * `null` when it is unknown; it is information only.
 */
export const previousWalletSchema = z.object({
  sparkPubkey: z.string(),
  sparkAddress: z.string(),
  replacedAt: z.number(),
  balanceSats: z.number().int().nonnegative().nullable(),
});

/**
 * A wallet the owner's account used before a social recovery.
 */
export type PreviousWallet = z.infer<typeof previousWalletSchema>;

/**
 * Runtime schema for `GET /me/previous-wallets`.
 */
export const previousWalletsSchema = z.object({
  wallets: z.array(previousWalletSchema),
});

/**
 * Runtime schema for one box a holder keeps another member's share in: the
 * box id, the encrypted share (base64url, opaque to the api), the account the
 * holder's app reported as the share's owner (`null` while the box has no
 * label; absent from an api that does not store labels yet), and when it was
 * last written (ISO 8601).
 */
export const heldShareBoxSchema = z.object({
  id: z.string(),
  ciphertext: z.string(),
  ownerAccountId: z.string().nullable().optional(),
  updatedAt: z.string(),
});

/**
 * One box a holder keeps another member's share in.
 */
export type HeldShareBox = z.infer<typeof heldShareBoxSchema>;

/**
 * Runtime schema for `GET /me/held-shares`: the caller's own boxes, oldest first.
 */
export const heldShareBoxesSchema = z.object({
  boxes: z.array(heldShareBoxSchema),
});

/**
 * Trimmed forum body length accepted by `POST /messages` (api `MESSAGE_MAX_LENGTH`).
 */
export const FORUM_MESSAGE_MAX_LENGTH = 8000;

/** Nostr npub accepted by public shop identities. */
export const SHOP_NPUB_RE = /^npub1[02-9ac-hj-np-z]{58}$/;

/**
 * Runtime schema for a structured postal address on a forum pin.
 */
export const forumPlaceAddressSchema = z.object({
  street: z.string(),
  houseNumber: z.string(),
  postalCode: z.string(),
  city: z.string(),
  country: z.string(),
});

/**
 * Structured postal address on a forum pin.
 */
export type ForumPlaceAddress = z.infer<typeof forumPlaceAddressSchema>;

/**
 * Runtime schema for an optional forum place pin.
 */
export const forumPlacePinSchema = z.object({
  lat: z.number().gte(-90).lte(90),
  lng: z.number().gte(-180).lte(180),
  label: z.string().max(80).nullish(),
  address: forumPlaceAddressSchema.optional().nullable(),
});

/**
 * A confirmed forum place pin (`lat`, `lng`, optional `label`, optional `address`).
 */
export type ForumPlacePin = z.infer<typeof forumPlacePinSchema>;

/** Currency a top-level Ask was typed in. */
export const FORUM_GOAL_CURRENCIES = ['BTC', 'USD', 'CHF', 'EUR', 'PHP'] as const;

/** One of {@link FORUM_GOAL_CURRENCIES}. */
export type ForumGoalCurrency = (typeof FORUM_GOAL_CURRENCIES)[number];

/** Typed Ask amount: integer plus at most eight decimal digits. */
export const FORUM_GOAL_AMOUNT_RE = /^\d+(\.\d{1,8})?$/;

/**
 * Runtime schema for one row of `GET /forum/messages/places`.
 */
export const forumPlaceRowSchema = forumPlacePinSchema.extend({
  id: z.string().min(1),
  name: z.string().min(1),
  createdAt: z.string().min(1),
  accountId: z.string().min(1).optional(),
  /** True when the note is a shop. Omitted by an older api. */
  shop: z.boolean().optional(),
  /** Listed-shop identity; omitted by an older api and normalized to null. */
  shopNpub: z.string().regex(SHOP_NPUB_RE).nullable().optional().default(null),
  /**
   * ISO 3166-1 alpha-2 code of the country that contains the pin, read by the
   * api from the coordinates. Null in the open sea; omitted by an older api.
   */
  countryCode: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .nullish(),
});

/**
 * Runtime schema for `GET /forum/messages/places`.
 */
export const forumPlacesResponseSchema = z.object({
  places: z.array(forumPlaceRowSchema),
});

/**
 * One live top-level forum pin, including the note id and author name.
 */
export type ForumPlaceRow = z.infer<typeof forumPlaceRowSchema>;

/**
 * Runtime schema for one shop of the public `GET /forum/messages/shops/public`
 * (api `GET /messages/shops/public`, no session). `photoUrl` is present only
 * when the shop note has a photo.
 */
export const publicShopSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  description: z.string(),
  lat: z.number().gte(-90).lte(90),
  lng: z.number().gte(-180).lte(180),
  street: z.string(),
  houseNumber: z.string(),
  postalCode: z.string(),
  city: z.string(),
  country: z.string(),
  countryCode: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .nullable(),
  shopNpub: z.string().regex(SHOP_NPUB_RE),
  /** A null or empty photo URL means no photo; the shop itself is kept. */
  photoUrl: z
    .string()
    .nullish()
    .transform((value) =>
      value === null || value === undefined || value === '' ? undefined : value,
    ),
});

/**
 * One listed 21.gifts shop from the public shop list.
 */
export type PublicShop = z.infer<typeof publicShopSchema>;

/**
 * Runtime schema for the body of `GET /forum/messages/shops/public`. Rows are
 * checked one by one with {@link publicShopSchema}.
 */
export const publicShopsResponseSchema = z.object({
  shops: z.array(z.unknown()),
});

/**
 * Runtime schema for one public forum message from `GET`/`POST /messages`.
 *
 * `sats` is the validated payment total for the note (always present, including 0).
 * `payable` is true when a signed-in member can request an invoice for that note.
 * `authorCanReceive` is false when the author cannot receive yet (no verified
 * wallet); optional so an older payload still parses, and absent shows no label.
 * `photoCount` defaults from `hasPhoto` when an older api omits it.
 * `hasVideo` / `videoContentType` default when an older api omits them.
 * `role` is optional with default `basis` so a rolling api deploy without the
 * field still parses and the board stays lit.
 * `replyCount` defaults to 0 so mixed deploys without the field still parse.
 * `heartCount` is the server count of hearts sent on this note; omitted payloads
 * parse as 0. `hearted` is true when the signed-in viewer already sent a heart
 * on this note; omitted payloads parse as false.
 * `accountId` is the author's account id when the api includes it; omitted on mixed/old payloads.
 * `via` is present only on replies from a Nostr user with no 21.gifts account; any other `via` value fails the parse.
 * `parentId` is the parent note id on a reply; omitted on top-level notes.
 * `goalSats` is the optional whole-sat ask on a top-level note; omitted when
 * the note has no goal; mixed/old payloads without the key still parse.
 * `goalCurrency` / `goalAmount` are the Ask definition (fiat code or BTC plus
 * the typed amount string). Optional so an older payload still parses.
 * Absent `goalCurrency` with `goalSats` is a legacy Ask.
 * `goalRepayable` is `true` on a credit Ask; omitted on a donation and on
 * older payloads. `false` is not accepted. `goalFundedAt` is the ISO time a
 * goal was first reached; it is omitted until then, and the app takes the
 * funded state from it. `goalClosedAt` is the ISO time a
 * credit stopped collecting; it is omitted while the credit is open and on
 * older payloads.
 * `goalAmountUsd` / `goalAmountChf` / `goalAmountEur` / `goalAmountPhp` are
 * frozen two-decimal snapshots of that goal, optional, each a string or null.
 * `amountUsd` / `amountChf` / `amountEur` / `amountPhp` are the fiat stored for
 * that row's `sats`, optional so an older payload still parses.
 * On a reply `sats` is the amount sent with the reply, and `receivedSats` is
 * later payments onto that reply. Absent means none yet. Top-level notes omit
 * the keys. The `receivedAmount*` fields are the fiat stored for `receivedSats`,
 * same shape as `amountUsd` / `amountChf` / `amountEur` / `amountPhp`.
 * Gift-only replies may have empty `text` when `sats > 0`.
 * `deletedAt` / `deletedBy` are set on staff GET of a soft-hidden row; live
 * payloads omit them.
 * `place` is optional and is not a body.
 * `shopAccount` is optional on a shop note (`id`, `username`, `name`); omitted when cleared.
 * `shopNpub` is the listed shop identity, null for every other note, and
 * optional only so a rolling api deployment still parses.
 */
export const forumMessageSchema = z
  .object({
    id: z.string().min(1),
    accountId: z.string().min(1).optional(),
    parentId: z.string().min(1).optional(),
    name: z.string().min(1),
    text: z.string(), // may be '' when hasPhoto, hasVideo, or sats > 0
    createdAt: z.string().datetime({ offset: true }),
    sats: z.number().int().nonnegative(),
    amountUsd: fiatAmountSchema.optional(),
    amountChf: fiatAmountSchema.optional(),
    amountEur: fiatAmountSchema.optional(),
    amountPhp: fiatAmountSchema.optional(),
    receivedSats: z.number().int().nonnegative().optional(),
    receivedAmountUsd: fiatAmountSchema.optional(),
    receivedAmountChf: fiatAmountSchema.optional(),
    receivedAmountEur: fiatAmountSchema.optional(),
    receivedAmountPhp: fiatAmountSchema.optional(),
    goalSats: z.number().int().positive().optional(),
    goalCurrency: z.enum(FORUM_GOAL_CURRENCIES).optional(),
    goalAmount: z.string().regex(FORUM_GOAL_AMOUNT_RE).optional(),
    goalRepayable: z.literal(true).optional(),
    goalFundedAt: z.string().datetime({ offset: true }).optional(),
    goalClosedAt: z.string().datetime({ offset: true }).optional(),
    goalTermDays: z.number().int().min(1).max(3650).optional(),
    goalAmountUsd: fiatAmountSchema.optional(),
    goalAmountChf: fiatAmountSchema.optional(),
    goalAmountEur: fiatAmountSchema.optional(),
    goalAmountPhp: fiatAmountSchema.optional(),
    payable: z.boolean(),
    /**
     * False when the author is a member who cannot receive yet. Absent on an
     * older api body; absent means unknown and shows no label.
     */
    authorCanReceive: z.boolean().optional(),
    hasPhoto: z.boolean(),
    photoCount: z.number().int().min(0).max(10).optional(),
    photoTakenAts: z.array(z.string().nullable()).max(10).optional(),
    photoTakenAt: z.string().nullable().optional(),
    hasVideo: z.boolean().optional().default(false),
    videoContentType: z
      .enum(['video/mp4', 'video/webm', 'video/quicktime'])
      .nullable()
      .optional()
      .default(null),
    role: z.enum(ROLE_ORDER).optional().default('basis'),
    replyCount: z.number().int().nonnegative().default(0),
    /** Hearts sent on this note. Older payloads parse as 0. */
    heartCount: z.number().int().nonnegative().default(0),
    /** True when the signed-in viewer already sent a heart on this note. Older payloads parse as false. */
    hearted: z.boolean().default(false),
    via: z.literal('nostr').optional(),
    deletedAt: z.string().datetime({ offset: true }).optional(),
    deletedBy: z
      .object({
        id: z.string().min(1).nullable(),
        name: z.string().min(1).nullable(),
        role: z.enum(ROLE_ORDER).nullable(),
      })
      .optional(),
    place: forumPlacePinSchema.optional(),
    shopAccount: z
      .object({
        id: z.string().min(1),
        username: z.string().min(1),
        name: z.string(),
      })
      .optional(),
    shopNpub: z.string().regex(SHOP_NPUB_RE).nullable().optional(),
    /** Present on a signed-in payload when the body marks members. Omitted with no session. */
    mentions: z
      .array(
        z.object({
          username: z.string().min(1),
          accountId: z.string().min(1),
        }),
      )
      .optional(),
  })
  .refine(
    (message) => message.text !== '' || message.hasPhoto || message.hasVideo || message.sats > 0,
  )
  .transform((message) => ({
    ...message,
    photoCount: message.photoCount ?? (message.hasPhoto ? 1 : 0),
  }));

/**
 * Parses each row with {@link forumMessageSchema} and keeps the rows that pass.
 *
 * One note that cannot be shown (for example an empty About me note) must not
 * hide the rest of a page. Dropped rows are counted in one `console.warn`
 * without their content.
 *
 * @param rows - Raw rows from a list payload.
 * @returns The rows that pass, in their original order.
 */
function keepForumMessageRows(rows: readonly unknown[]): z.infer<typeof forumMessageSchema>[] {
  const kept: z.infer<typeof forumMessageSchema>[] = [];
  for (const row of rows) {
    const parsed = forumMessageSchema.safeParse(row);
    if (parsed.success) {
      kept.push(parsed.data);
    }
  }
  const dropped = rows.length - kept.length;
  if (dropped > 0) {
    console.warn(`Skipped ${dropped} forum note(s) that failed the note schema`);
  }
  return kept;
}

/**
 * Runtime schema for a list of forum notes, parsed row by row.
 *
 * The list must be an array; a row that fails {@link forumMessageSchema} is
 * dropped instead of failing the whole list.
 */
export const forumMessageRowsSchema = z.array(z.unknown()).transform(keepForumMessageRows);

/**
 * Runtime schema for one paid heart returned with `GET /messages/:id/replies`.
 *
 * `name` may be empty for a live unnamed member. A deleted account has no
 * `role` or `username`. `sats` is the exact amount that heart paid.
 */
export const heartSenderSchema = z.object({
  accountId: z.string().min(1),
  name: z.string(),
  username: z.string().min(1).optional(),
  role: z.enum(ROLE_ORDER).optional(),
  sats: z.number().int().positive().max(10_000_000),
  createdAt: z.string().datetime({ offset: true }),
  /** Fiat frozen when the heart was paid. Missing means null. */
  amountUsd: fiatAmountSchema.optional().default(null),
  /** Fiat frozen when the heart was paid. Missing means null. */
  amountChf: fiatAmountSchema.optional().default(null),
  /** Fiat frozen when the heart was paid. Missing means null. */
  amountEur: fiatAmountSchema.optional().default(null),
  /** Fiat frozen when the heart was paid. Missing means null. */
  amountPhp: fiatAmountSchema.optional().default(null),
});

/** One paid heart on a forum note, newest first. */
export type HeartSender = z.infer<typeof heartSenderSchema>;

/**
 * Runtime schema for `GET /messages` and member posts/replies payloads.
 *
 * The forum feed may include a cursor for the next page; member activity
 * endpoints may omit it. Rows are parsed with {@link forumMessageRowsSchema},
 * so only an invalid envelope fails the page.
 */
export const forumListSchema = z.object({
  messages: forumMessageRowsSchema,
  nextCursor: z.string().min(1).optional(),
});

/**
 * Runtime schema for one hidden forum note from `GET /messages/hidden`.
 *
 * `text` and author `name` may be empty. `parentId` is null on a top-level
 * note. `hasVideo` / `videoContentType` default when an older api omits them.
 * `deletedBy.id`, `deletedBy.name`, and `deletedBy.role` may be null when the
 * deleter row is missing.
 * `via` is any non-empty string marking a row written without a 21.gifts
 * account (today the api sends `'nostr'`); only an empty string fails the parse.
 * `goalSats` is the optional whole-sat ask; omitted when the note has no goal;
 * mixed/old payloads without the key still parse.
 */
export const hiddenMessageSchema = z.object({
  id: z.string().min(1),
  /** Set for a 21.gifts author. Omitted on an external row. */
  accountId: z.string().min(1).optional(),
  name: z.string(),
  text: z.string(),
  createdAt: z.string().datetime({ offset: true }),
  sats: z.number().int().nonnegative(),
  goalSats: z.number().int().positive().optional(),
  hasPhoto: z.boolean(),
  hasVideo: z.boolean().optional().default(false),
  videoContentType: z
    .enum(['video/mp4', 'video/webm', 'video/quicktime'])
    .nullable()
    .optional()
    .default(null),
  parentId: z.string().min(1).nullable(),
  deletedAt: z.string().datetime({ offset: true }),
  deletedBy: z.object({
    id: z.string().min(1).nullable(),
    name: z.string().min(1).nullable(),
    role: z.enum(ROLE_ORDER).nullable(),
  }),
  via: z.string().min(1).optional(),
});

/**
 * Runtime schema for the payload of `GET /messages/hidden`.
 */
export const hiddenListSchema = z.object({
  messages: z.array(hiddenMessageSchema),
});

/**
 * One hidden forum note from the api.
 */
export type HiddenMessage = z.infer<typeof hiddenMessageSchema>;

/**
 * Runtime schema for `GET /messages/:id/replies` (oldest-first).
 *
 * Rows are parsed with {@link forumMessageRowsSchema}. `hearts` lists every
 * paid heart on the parent note, newest first; a missing field on an older api
 * means `[]`.
 */
export const forumRepliesSchema = z.object({
  messages: forumMessageRowsSchema,
  hearts: z.array(heartSenderSchema).optional().default([]),
});

/**
 * Reply rows plus the parent note's paid hearts.
 *
 * Kept as an array so existing reply iteration and filtering keep working.
 * `hearts` is optional because older callers and fixtures predate the field.
 */
export type ForumReplies = ForumMessage[] & { hearts?: HeartSender[] };

/**
 * One public forum message from the api.
 */
export type ForumMessage = z.infer<typeof forumMessageSchema>;

/** Runtime schema for one public shop photo. */
export const shopPhotoSchema = z.object({
  url: z.string().min(1),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
});

/** Pin on a public shop. `address` is null until every structured part is set. */
const shopPlaceSchema = z.object({
  lat: z.number().gte(-90).lte(90),
  lng: z.number().gte(-180).lte(180),
  label: z.string(),
  address: z
    .object({
      street: z.string(),
      houseNumber: z.string(),
      postalCode: z.string(),
      city: z.string(),
      country: z.string(),
    })
    .nullable(),
});

/** Runtime schema for `GET /shops/:npub` shop data. `place` is null without coordinates. */
export const shopSchema = z.object({
  npub: z.string().regex(SHOP_NPUB_RE),
  messageId: z.string().uuid(),
  name: z.string().min(1),
  description: z.string(),
  place: shopPlaceSchema.nullable(),
  photos: z.array(shopPhotoSchema).max(10),
  payUsername: z.string().min(1).nullable(),
  nip05: z.string().min(1).nullable(),
  createdAt: z.string().datetime({ offset: true }),
});

/** Runtime schema for the successful `GET /shops/:npub` envelope. */
export const shopResponseSchema = z.object({ shop: shopSchema });

/** Public listed shop returned by `GET /shops/:npub`. */
export type Shop = z.infer<typeof shopSchema>;

/** One directory row from `GET /shops`. `place` and `address` may be null. */
export const shopListItemSchema = z.object({
  npub: z.string().regex(SHOP_NPUB_RE),
  name: z.string(),
  place: z
    .object({
      lat: z.number(),
      lng: z.number(),
      label: z.string(),
      address: forumPlaceAddressSchema.nullable(),
    })
    .nullable(),
});

/** One public shop in the directory. */
export type ShopListItem = z.infer<typeof shopListItemSchema>;

/**
 * Runtime schema for `GET /shops`.
 * `nextCursor` is omitted on the last page. Null is not accepted.
 */
export const shopListResponseSchema = z.object({
  shops: z.array(shopListItemSchema),
  nextCursor: z.string().optional(),
});

/**
 * Runtime schema for `GET /messages/:id/external-profile`.
 * `postCount`, `replyCount`, `shopCount`, and `creditCount` are optional
 * nonnegative integers so today's API still parses.
 */
export const externalAuthorProfileSchema = z.object({
  name: z.string(),
  npub: z.string(),
  nip05: z.string().optional(),
  lud16: z.string().optional(),
  postCount: z.number().int().nonnegative().optional(),
  replyCount: z.number().int().nonnegative().optional(),
  shopCount: z.number().int().nonnegative().optional(),
  creditCount: z.number().int().nonnegative().optional(),
});

/**
 * Public Nostr profile for a forum author with no 21.gifts account.
 */
export type ExternalAuthorProfile = z.infer<typeof externalAuthorProfileSchema>;

/**
 * Runtime schema for `POST /messages/:id/invoice` success body.
 */
export const messageInvoiceSchema = z.object({
  pr: z.string().min(1),
  amountSats: z.number().int().positive(),
  /**
   * Request the member's in-app wallet pays instead of `pr` (`pr` when the wallet
   * refuses it, except for a heart, which is paid by the Spark invoice only), or
   * `null` when the api issued none. Optional so bodies from an api without it
   * still parse.
   */
  sparkInvoice: z.string().min(1).nullable().optional(),
});

/**
 * BOLT11 invoice issued for paying a forum message.
 */
export type MessageInvoice = z.infer<typeof messageInvoiceSchema>;

/**
 * Runtime schema for the `POST /lnurl/pay-request` success body: the pay
 * request of a Lightning address or LNURL on another host, as read by the api.
 */
export const lnurlPayRequestSchema = z.object({
  /** Normalised target to pass back to `POST /lnurl/invoice`. */
  target: z.string().min(1),
  minSendableMsat: z.number().int().nonnegative(),
  maxSendableMsat: z.number().int().nonnegative(),
  /** Longest comment the receiver accepts; `0` means none. */
  commentAllowed: z.number().int().nonnegative(),
  description: z.string(),
  domain: z.string().min(1),
});

/**
 * Pay request of an outside Lightning address or LNURL.
 */
export type LnurlPayRequest = z.infer<typeof lnurlPayRequestSchema>;

/**
 * Runtime schema for the `POST /lnurl/invoice` success body.
 */
export const lnurlInvoiceSchema = z.object({
  /** BOLT11 invoice for exactly the requested amount. */
  pr: z.string().min(1),
});

/**
 * Invoice issued by an outside LNURL server through the api.
 */
export type LnurlInvoice = z.infer<typeof lnurlInvoiceSchema>;

/**
 * Trimmed contact body length accepted by `POST /contact` (api `MESSAGE_MAX_LENGTH`).
 */
export const CONTACT_MESSAGE_MAX_LENGTH = 8000;

/**
 * Runtime schema for one in-app contact message from `POST /contact`.
 */
export const contactSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  text: z.string().min(1),
  createdAt: z.string().datetime({ offset: true }),
});

/**
 * One in-app contact message from the api.
 */
export type ContactMessage = z.infer<typeof contactSchema>;

/**
 * Runtime schema for one conversation list row from `GET /conversations`.
 *
 * `kind` is `member_member` (in-app member conversation), `member_platform`
 * (contact / official 21.gifts thread), `member_damus` (Nostr-only
 * counterpart), or `moderator_group` (closed staff room). `GET /conversations`
 * never returns `moderator_group`; that kind is only on
 * `GET /conversations/moderator-group`. `lastText` may be empty when the
 * thread was opened from a forum note and has no messages yet, or when the
 * last row is gift-only (`lastSats > 0`). `lastFromMe` is true when the last
 * message was sent by this session as the actor, not when another staff
 * member sent as the platform. `lastSats` is the satoshis on that last
 * message (0 for text-only). `accountId` is the optional 21.gifts counterpart
 * id on list rows.
 * `unread` is true when the viewer has inbound mail newer than last-read.
 * `unreadMessageCount` is inbound unread messages (defaults 0 so an older
 * api that omits it still parses). List envelope `unreadCount` stays unread
 * thread count. `canReceive` is false when the counterpart cannot receive yet.
 */
export const conversationSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['member_member', 'member_platform', 'member_damus', 'moderator_group']),
  name: z.string().min(1),
  lastText: z.string(),
  lastAt: z.string().datetime({ offset: true }),
  lastFromMe: z.boolean(),
  lastSats: z.number().int().nonnegative(),
  /**
   * Id of the last message. Optional so older api bodies still parse; missing
   * means null.
   */
  lastMessageId: z.string().nullable().optional(),
  /** Optional 21.gifts counterpart id on list rows. */
  accountId: z.string().min(1).optional(),
  unread: z.boolean().default(false),
  unreadMessageCount: z.number().int().nonnegative().default(0),
  /**
   * False when the counterpart cannot receive yet. Optional so an older api
   * body still parses; absent means unknown and shows no label.
   */
  canReceive: z.boolean().optional(),
});

/**
 * Runtime schema for `GET /conversations`.
 *
 * `unreadCount` defaults to 0 so an older api that omits the field still
 * parses.
 */
export const conversationListSchema = z.object({
  conversations: z.array(conversationSchema),
  unreadCount: z.number().int().nonnegative().default(0),
});

/**
 * Runtime schema for `GET /conversations/moderator-group`.
 *
 * Body is `{ conversation }` using {@link conversationSchema}.
 */
export const conversationResponseSchema = z.object({
  conversation: conversationSchema,
});

/**
 * One private-message thread from the api.
 */
export type Conversation = z.infer<typeof conversationSchema>;

/**
 * Runtime schema for one message in `GET /conversations/:id`.
 *
 * `fromMe` is true when this message was sent by this session as the actor,
 * not when another staff member sent as the platform. `text` may be empty on
 * a gift-only or photo-only row (`sats > 0` or `hasPhoto`). `sats` is the
 * validated payment on that message (0 for text-only). `hasPhoto` /
 * `photoCount` (0–10) flag attached stills. `accountId` is the optional
 * 21.gifts sender id on thread messages. `giftFor` is the optional id of the
 * thread message this row is a paid gift for (moderator-group stipend rows).
 * `amountUsd` / `amountChf` / `amountEur` / `amountPhp` are the fiat stored for
 * that row's `sats`, optional so an older payload still parses.
 * For a staff viewer, `name` and optional `accountId` are that actor when the
 * api sends them. Members still see platform identity (`21.gifts`) on official
 * replies.
 */
export const conversationMessageSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  text: z.string(), // empty allowed (gift-only or photo-only)
  createdAt: z.string().datetime({ offset: true }),
  fromMe: z.boolean(),
  sats: z.number().int().nonnegative(),
  amountUsd: fiatAmountSchema.optional(),
  amountChf: fiatAmountSchema.optional(),
  amountEur: fiatAmountSchema.optional(),
  amountPhp: fiatAmountSchema.optional(),
  hasPhoto: z.boolean().default(false),
  photoCount: z.number().int().min(0).max(10).default(0),
  /** Optional 21.gifts sender id on thread messages. */
  accountId: z.string().min(1).optional(),
  /** Optional id of the thread message this row is a paid gift for (moderator-group stipend rows). */
  giftFor: z.string().min(1).optional(),
  /**
   * Profile links in the body. Present when the text marks a username.
   * These marks do not notify the person.
   */
  mentions: z
    .array(
      z.object({
        username: z.string().min(1),
        accountId: z.string().min(1),
      }),
    )
    .optional(),
});

/**
 * Runtime schema for `GET /conversations/:id`.
 */
export const conversationThreadSchema = z.object({
  messages: z.array(conversationMessageSchema),
  nextCursor: z.string().min(1).optional(),
});

/**
 * One private message from the api.
 */
export type ConversationMessage = z.infer<typeof conversationMessageSchema>;

/**
 * Runtime schema for `POST /conversations/:id/invoice` success body.
 *
 * `messageId` is the predetermined row the client long-polls for after pay.
 */
export const conversationInvoiceSchema = z.object({
  pr: z.string().min(1),
  amountSats: z.number().int().positive(),
  messageId: z.string().min(1),
  /**
   * Request the member's in-app wallet pays instead of `pr` (`pr` when the wallet
   * refuses it), or `null` when the api issued none. Optional so bodies from an api without it still parse.
   */
  sparkInvoice: z.string().min(1).nullable().optional(),
});

/**
 * BOLT11 invoice issued for paying a private-thread counterpart.
 */
export type ConversationInvoice = z.infer<typeof conversationInvoiceSchema>;

/**
 * Runtime schema for one notification from `GET /notifications`.
 *
 * `type` is `forum_post` (new living-room post), `forum_reply`, `zap`
 * (payment), `heart` (a paid heart), `moderator_appointed` (the session was
 * appointed moderator), or `moderator_proposal` (a staff member proposed a
 * moderator). Unknown `type` values fail parse. `text` may be empty when a
 * post or reply is photo-only, when a zap has no amount string, when a heart
 * carries no extra body, or when a moderator appointment or proposal has no
 * body. `parentId` / `replyId` are a forum note id except on
 * `moderator_appointed` and `moderator_proposal`, where they are the subject
 * account id. `readAt` is `null` until the session marks the row read.
 * `personal` is true when the row concerns the member personally (a mention of
 * the member, a heart, a moderator appointment or proposal, or a reply to or
 * payment on the member's own note) and false for other members' posts,
 * replies, and payments. An api that does not send the field yet parses as
 * `false`.
 */
export const notificationSchema = z.object({
  id: z.string().min(1),
  type: z.enum([
    'forum_post',
    'forum_reply',
    'zap',
    'heart',
    'moderator_appointed',
    'moderator_proposal',
    'forum_mention',
  ]),
  parentId: z.string().min(1),
  replyId: z.string().min(1),
  name: z.string(),
  text: z.string(),
  createdAt: z.string().datetime({ offset: true }),
  readAt: z.string().datetime({ offset: true }).nullable(),
  personal: z.boolean().default(false),
});

/**
 * Runtime schema for `GET /notifications`.
 */
export const notificationListSchema = z.object({
  notifications: z.array(notificationSchema),
  unreadCount: z.number().int().nonnegative(),
});

/**
 * One notification from the api (post, reply, zap, heart, moderator
 * appointment, or moderator proposal).
 */
export type Notification = z.infer<typeof notificationSchema>;

/**
 * Signed-in notification list from the api.
 */
export type NotificationList = z.infer<typeof notificationListSchema>;

/**
 * Runtime schema for `GET /push/vapid-public` success body.
 */
export const vapidPublicSchema = z.object({
  publicKey: z.string().min(1),
});

/**
 * VAPID application server public key from the api.
 */
export type VapidPublic = z.infer<typeof vapidPublicSchema>;

/**
 * Runtime schema for `POST /me/push-subscriptions` success body.
 */
export const pushSubscriptionResponseSchema = z.object({
  endpoint: z.string(),
  createdAt: z.string(),
});

/**
 * Confirmed push subscription row from the api.
 */
export type PushSubscriptionResponse = z.infer<typeof pushSubscriptionResponseSchema>;

/**
 * Default all-null trust refs so mixed deploys without `trust` still parse.
 */
const accountTrustNull = {
  verifiedBy: null,
  proposedBy: null,
  confirmedBy: null,
  appointedBy: null,
};

/**
 * Runtime schema for one account named in a trust-chain ref.
 */
export const accountTrustRefSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
});

/**
 * Runtime schema for who verified, proposed, confirmed, or appointed a member.
 */
export const accountTrustSchema = z.object({
  verifiedBy: accountTrustRefSchema.nullable(),
  proposedBy: accountTrustRefSchema.nullable(),
  confirmedBy: accountTrustRefSchema.nullable(),
  appointedBy: accountTrustRefSchema.nullable(),
});

/**
 * Named refs for a member's place on the Trust Chain.
 */
export type AccountTrust = z.infer<typeof accountTrustSchema>;

/**
 * Runtime schema for a signed-in member profile from `GET /members/:id`.
 *
 * `profileMessage` is the member's profile forum note when present (card Message
 * and posts-feed source, not a pinned ForumBoard card).
 * `postCount` / `replyCount` are required uncapped totals; optional `shopCount`
 * is the shop-note total and optional `creditCount` is the credit-note total.
 * Activity feeds are capped at 200.
 * `trust` defaults to all-null when an older api omits the field.
 */
export const memberProfileSchema = z.object({
  id: z.string(),
  name: z.string().min(1).nullable(),
  /** Unique LUD-16 / NIP-05 local-part. Optional so older api bodies still parse. */
  username: z.string().min(1).nullable().optional(),
  location: z.string().min(1).nullable(),
  role: z.enum(ROLE_ORDER),
  lightningAddress: z.string().nullable(),
  createdAt: z.string(),
  /** A note that fails {@link forumMessageSchema} (an empty About me) reads as `null`. */
  profileMessage: z
    .record(z.unknown())
    .nullable()
    .transform((note) => (note === null ? null : (keepForumMessageRows([note])[0] ?? null))),
  postCount: z.number().int().nonnegative(),
  replyCount: z.number().int().nonnegative(),
  shopCount: z.number().int().nonnegative().optional(),
  creditCount: z.number().int().nonnegative().optional(),
  /** About me note, or `null` when unfilled. */
  aboutMe: z.string().nullable(),
  /** True when the live profile note has a photo. Optional so older api bodies still parse. */
  aboutMeHasPhoto: z.boolean().optional().default(false),
  /**
   * Forum message id for About me when `profileMessage` is absent. The share
   * link sends this on a short body. Optional so a member payload still parses.
   */
  aboutMessageId: z.string().nullable().optional(),
  trust: accountTrustSchema.optional().default(accountTrustNull),
  /**
   * Admission time (epoch ms) when the member is admitted to daily grants.
   * Optional so mixed deploys parse; `null` when not admitted.
   */
  fundingReviewedAt: z.number().nullable().optional(),
  /**
   * Display name of the staff member who admitted them. Optional so an older
   * payload still parses; `null` when unnamed.
   */
  fundingReviewedByName: z.string().nullable().optional(),
});

/**
 * Signed-in member profile from the api.
 */
export type MemberProfile = z.infer<typeof memberProfileSchema>;

/**
 * Runtime schema for one node on `GET /trust-chain`.
 */
export const trustChainNodeSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  role: z.enum([
    'verified',
    'director',
    'moderator',
    'fond',
    'software_developer',
    'initiator',
    'founder',
  ]),
});

/**
 * Runtime schema for one directed edge on `GET /trust-chain`.
 */
export const trustChainEdgeSchema = z.object({
  from: z.string(),
  to: z.string(),
  kind: z.enum(['verify', 'moderator_propose', 'moderator_appoint']),
});

/**
 * Runtime schema for the payload of `GET /trust-chain`.
 */
export const trustChainSchema = z.object({
  nodes: z.array(trustChainNodeSchema),
  edges: z.array(trustChainEdgeSchema),
});

/**
 * Public Trust Chain graph from the api.
 */
export type TrustChain = z.infer<typeof trustChainSchema>;

/**
 * One person on the Trust Chain.
 */
export type TrustChainNode = z.infer<typeof trustChainNodeSchema>;

/**
 * One directed verify / propose / appoint edge.
 */
export type TrustChainEdge = z.infer<typeof trustChainEdgeSchema>;

/**
 * Runtime schema for a successful staff trust POST (`verify` / propose / confirm / appoint).
 */
export const trustActionResultSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  role: z.enum(ROLE_ORDER),
});

/**
 * Updated account snapshot after a staff trust action.
 */
export type TrustActionResult = z.infer<typeof trustActionResultSchema>;

/**
 * Runtime schema for one open moderator proposal from `GET /trust/proposals`.
 *
 * `subject.role` is always `verified` (the member is waiting for a second
 * staff confirm). `subject.name` and `proposedBy.name` may be null when the
 * account has no display name yet.
 */
export const moderatorProposalSchema = z.object({
  subject: z.object({
    id: z.string().min(1),
    name: z.string().nullable(),
    role: z.literal('verified'),
  }),
  proposedBy: z.object({
    id: z.string().min(1),
    name: z.string().nullable(),
  }),
  createdAt: z.string().datetime({ offset: true }),
});

/**
 * Runtime schema for the payload of `GET /trust/proposals`.
 */
export const moderatorProposalsResponseSchema = z.object({
  proposals: z.array(moderatorProposalSchema),
});

/**
 * One open moderator proposal from the api.
 */
export type ModeratorProposal = z.infer<typeof moderatorProposalSchema>;

/**
 * Runtime schema for `POST /funding/apply` success `{ funding }`.
 */
export const fundingApplyResponseSchema = z.object({
  funding: ownerFundingSchema,
});

/**
 * Runtime schema for `POST /funding/withdraw` success `{ funding }`. After a
 * withdrawal the owner status is `none`; the enum stays the one of
 * {@link ownerFundingSchema}.
 */
export const fundingWithdrawResponseSchema = z.object({
  funding: ownerFundingSchema,
});

/**
 * Runtime schema for one open grant application from `GET /funding/applications`.
 */
export const fundingApplicationSchema = z.object({
  accountId: z.string().min(1),
  name: z.string().nullable(),
  role: z.enum(ROLE_ORDER),
  appliedAt: z.number(),
});

/**
 * Runtime schema for the payload of `GET /funding/applications`.
 */
export const fundingApplicationsResponseSchema = z.object({
  applications: z.array(fundingApplicationSchema),
});

/**
 * One open grant application from the api.
 */
export type FundingApplication = z.infer<typeof fundingApplicationSchema>;

/**
 * Runtime schema for one payout-day row from `GET /funding/payout-days`.
 *
 * `accountId` is a non-empty string or `null`. `name` may be null or empty.
 * `days` is seven cells, oldest first. `welcome` is optional seven booleans,
 * oldest first; missing means seven falses.
 */
export const fundingPayoutDayRowSchema = z.object({
  accountId: z.string().min(1).nullable(),
  name: z.string().nullable(),
  days: z.array(z.enum(['blocked', 'missed', 'paid'])).length(7),
  welcome: z.array(z.boolean()).length(7).optional(),
});

/**
 * Runtime schema for the payload of `GET /funding/payout-days`.
 *
 * `days` is seven UTC `YYYY-MM-DD` strings, oldest first, last is today.
 */
export const fundingPayoutDaysResponseSchema = z.object({
  days: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).length(7),
  rows: z.array(fundingPayoutDayRowSchema),
});

/**
 * One payout-day row from the api.
 */
export type FundingPayoutDayRow = z.infer<typeof fundingPayoutDayRowSchema>;

/**
 * Seven-day payout table from the api.
 */
export type FundingPayoutDays = z.infer<typeof fundingPayoutDaysResponseSchema>;

/**
 * Runtime schema for the grant snapshot on `GET /funding/applications/:accountId`.
 *
 * `status` is effective. Times are epoch ms.
 */
export const fundingGrantSchema = z.object({
  status: z.enum(['none', 'pending', 'trial', 'admitted', 'rejected']),
  appliedAt: z.number(),
  trialUtcDate: z.string().nullable(),
  admittedAt: z.number().nullable(),
  decidedAt: z.number().nullable(),
});

/**
 * Runtime schema for `GET /funding/applications/:accountId`.
 */
export const fundingApplicationDetailSchema = z.object({
  account: z.object({
    id: z.string().min(1),
    name: z.string().nullable(),
    role: z.enum(ROLE_ORDER),
    lightningAddress: z.string().nullable(),
  }),
  grant: fundingGrantSchema,
  messages: forumMessageRowsSchema,
});

/**
 * Staff review payload for one grant application.
 */
export type FundingApplicationDetail = z.infer<typeof fundingApplicationDetailSchema>;

/**
 * Runtime schema for a successful staff funding POST (`trial` / `admit` / `reject`).
 */
export const fundingDecisionResultSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  role: z.enum(ROLE_ORDER),
  funding: ownerFundingSchema.nullable(),
});

/**
 * Updated account snapshot after a staff funding decision.
 */
export type FundingDecisionResult = z.infer<typeof fundingDecisionResultSchema>;

/**
 * Runtime schema for the daily payout roster (`GET /funding/daily-roster`
 * and the matching POST success bodies).
 */
export const dailyRosterSchema = z.object({
  comment: z.string(),
  paymentsEnabled: z.boolean(),
  /** USD spend pays an unlisted admitted or trial grant. Not a listed row. */
  defaultAmountUsd: z.number().finite(),
  recipients: z.array(
    z.object({
      address: z.string(),
      amountUsd: z.number(),
      accountId: z.string().min(1).nullable(),
      name: z.string().nullable(),
    }),
  ),
  moderatorPaymentsEnabled: z.boolean(),
  moderators: z.array(
    z.object({
      address: z.string(),
      amountUsd: z.number(),
      accountId: z.string().min(1).nullable(),
      name: z.string().nullable(),
    }),
  ),
});

/**
 * Daily payout comment, payments switch, unlisted grant default, recipient list,
 * moderator payments switch, and moderator stipend list.
 */
export type DailyRoster = z.infer<typeof dailyRosterSchema>;

/**
 * Runtime schema for one open row of `GET /fond/payouts`.
 *
 * The api owns every amount, so a row carries no amount: the app asks for the
 * row's invoice and pays what it says. `paymentHash` is present for
 * `invoiced` and `settling` rows and null for `owed` and `issuing`; it is
 * optional so an api without the field still parses.
 */
export const fondPayoutSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['daily', 'moderator', 'welcome']),
  status: z.enum(['owed', 'issuing', 'invoiced', 'settling']),
  utcDay: z.string(),
  paymentHash: z.string().nullable().optional(),
});

/**
 * Runtime schema for the `GET /fond/payouts` body: today's open rows in list order.
 */
export const fondPayoutListSchema = z.object({
  payouts: z.array(fondPayoutSchema),
});

/**
 * One open Fond payout row: what to pay, in which state, and for which UTC day.
 */
export type FondPayout = z.infer<typeof fondPayoutSchema>;

/**
 * The open Fond payouts for today, in the order the api lists them.
 */
export type FondPayoutList = z.infer<typeof fondPayoutListSchema>;

/**
 * Runtime schema for a `POST /fond/payouts/:id/invoice` success body.
 */
export const fondPayoutInvoiceSchema = z.object({
  id: z.string().min(1),
  bolt11: z.string().min(1),
  paymentHash: z.string().min(1),
  sparkInvoice: z.string().nullable(),
});

/**
 * One payout invoice: the BOLT11, the fee-free Spark invoice when the
 * recipient's wallet has one, and the payment hash that identifies the send.
 */
export type FondPayoutInvoice = z.infer<typeof fondPayoutInvoiceSchema>;

/**
 * Runtime schema for a `PUT /fond/deposit-address` success body: the address
 * the api stored for the Fond wallet.
 */
export const fondDepositAddressSchema = z.object({
  address: z.string().min(1),
});

/**
 * Runtime schema for the public `GET /fond/summary` body.
 *
 * `balanceSats` and `balanceSyncedAt` may be `null` until the api has synced
 * the Fond's wallet. `payoutsPaidUsd` is the stored two-decimal USD figure at
 * the moment each grant payout was created and is never recomputed.
 * `onchainAddress` is the Fond wallet's on-chain deposit address once the Fond
 * wallet has registered it; an api that does not send the field reads as `null`.
 */
export const fondSummarySchema = z.object({
  username: z.string().min(1),
  receivedSats: z.number().int().nonnegative(),
  paidOutSats: z.number().int().nonnegative(),
  feesSats: z.number().int().nonnegative(),
  balanceSats: z.number().int().nullable(),
  balanceSyncedAt: z.string().min(1).nullable(),
  payoutsPaid: z.number().int().nonnegative(),
  payoutsPaidUsd: z.string(),
  onchainAddress: z.string().nullable().optional().default(null),
});

/** Public Fond totals: received, paid out with fees, balance, and paid grant payouts. */
export type FondSummary = z.infer<typeof fondSummarySchema>;

/**
 * Runtime schema for one entry of the public `GET /fond/payments` list.
 *
 * `counterparty` names the member only for a direct member transfer
 * (`category = member`); every other category is private and uses `null`. A
 * known member may have `username: null` when no handle is set. `paidAt` is
 * its ISO 8601 timestamp with an offset. `storedFiat` is the USD figure frozen when a
 * paid grant payout was created, or `null` for a row without a stored figure.
 * Each `amount` is the stored string exactly as written: an integer or one to
 * two fraction digits.
 */
export const fondPaymentSchema = z.object({
  id: z.string().min(1),
  direction: z.enum(['in', 'out']),
  amountSats: z.number().int().nonnegative(),
  paidAt: z.string().datetime({ offset: true }),
  storedFiat: z
    .object({
      currency: z.literal('USD'),
      amount: z.string().regex(/^(0|[1-9]\d*)(\.\d{1,2})?$/),
    })
    .nullable(),
  counterparty: z
    .object({
      accountId: z.string().min(1),
      username: z.string().min(1).nullable(),
      name: z.string().nullable(),
    })
    .nullable(),
});

/** One completed public Fond payment, newest first. */
export type FondPayment = z.infer<typeof fondPaymentSchema>;

/**
 * Runtime schema for the public `GET /fond/payments` body.
 *
 * `next` is the cursor for the following page, or `null` at the end.
 */
export const fondPaymentListSchema = z.object({
  payments: z.array(fondPaymentSchema),
  next: z.string().min(1).nullable(),
});

/** One cursor-paginated page of public Fond payments. */
export type FondPaymentList = z.infer<typeof fondPaymentListSchema>;

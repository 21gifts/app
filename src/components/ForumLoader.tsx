'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { flushSync } from 'react-dom';
import { useAppShellScroller } from '@/components/AppShell';
import type { ForumAskCadence, ForumAskObligation } from '@/components/ForumAskWizard';
import {
  ForumBoard,
  type ForumAskStep,
  type ForumComposeIntent,
  type ForumFormError,
  type ForumReplyFormError,
  type ForumPayError,
  type ForumPayInvoice,
  type ForumWriter,
} from '@/components/ForumBoard';
import { PaySheetFailed } from '@/components/PaySheet';
import { RequirementsOverlay } from '@/components/RequirementsOverlay';
import { useFiatPreference } from '@/components/FiatPreferenceProvider';
import { useSpotRateState } from '@/hooks/useSpotRate';
import {
  fiatDraftForSats,
  parseAmountDraft,
  attachTypedFigure,
  draftUnit,
  payDraftProblem,
  paySatsFromDraft,
  replyDraftProblem,
  replySatsFromDraft,
  shownFiatForSats,
  typedFiatFigure,
  shownPaySheetError,
} from '@/lib/stats-money';
import {
  CannotReceiveError,
  CreditClosedError,
  dismissForumLaws,
  fetchComposeTarget,
  fetchMessages,
  fetchNotifications,
  fetchPublicForumMessages,
  fetchPublicMessage,
  fetchPublicReplies,
  fetchReplies,
  markNotificationRead,
  markNotificationsReadForMessage,
  markVisibleForumNoteRead,
  NoteDeletedError,
  postMessage,
  postMessageInvoice,
  postMessageVideo,
  PostFeeRequiredError,
  PublicForumUnauthorizedError,
  WalletRequiredError,
} from '@/lib/api';
import {
  FORUM_MESSAGE_MAX_LENGTH,
  accountHeartSats,
  type AmountUnit,
  type ForumGoalCurrency,
  type ForumMessage,
  type HeartSender,
  type ForumPlacePin,
} from '@/lib/api-types';
import { bumpUnreadAppBadgeEpoch, refreshUnreadAppBadge } from '@/lib/app-badge';
import { isForumCardFullyVisible } from '@/lib/forum-card-visible';
import {
  DEFAULT_FORUM_FEED_MODE,
  FORUM_HOME_EVENT,
  FORUM_LIST_POLL_MS,
  hasUnseenForumPosts,
  type ForumFeedMode,
  unpaidNewCount,
  visibleForumMessages,
} from '@/lib/forum-feed';
import { parseForumAskAmountInUnit } from '@/lib/forum-goal';
import { prepareForumPhoto, type ForumPhotoPayload } from '@/lib/forum-photo';
import {
  SHOP_HASHTAG,
  apiMediaProblem,
  ensureShopHashtag,
  isShopApiProblem,
  isShopNote,
  shopAccountRequiredProblem,
  shopApiProblem,
  shopDescriptionProblem,
  shopNameProblem,
  shopPlaceComplete,
  shopProblemField,
  shopUsernameProblem,
  stripShopHashtag,
  type ShopApiProblem,
} from '@/lib/forum-shop';
import { lookupAccountByUsername } from '@/lib/mention-search';
import { loadUnpaidSeenAt, saveUnpaidSeenAt } from '@/lib/forum-unpaid-seen';
import { isForumVideoFile, prepareForumVideo, type ForumVideoPayload } from '@/lib/forum-video';
import { useHeartTip } from '@/lib/heart-tip';
import { MissingRequirementsError, nextPostRequirement } from '@/lib/missing-requirements';
import { closeLocalPushNotifications, pushTagForNotification } from '@/lib/push';
import { replyTextIsTooLong } from '@/lib/entry-text';
import { authorCannotReceive, isOwnNote, isReplyPaymentExempt, roleAtLeast } from '@/lib/roles';
import { loginHref, returnToView } from '@/lib/view-history';
import { useAuthStore } from '@/stores/auth-store';
import { PAY_POLL_MS } from '@/lib/payment-link';

/** How many times to poll `GET /messages` for payable status. */
const PAY_POLL_ATTEMPTS = 8;

/** Number of notes requested for each forum feed page. */
const FORUM_PAGE_LIMIT = 20;

/** Default invoice amount when the pay sheet amount field is empty or whitespace-only. */
const DEFAULT_FORUM_PAY_SATS = 21;

/**
 * True when a thrown value is the api rate-limit copy for posts or payments.
 *
 * @param err - Caught rejection.
 * @returns Whether the message looks like a rate-limit error.
 */
function isRateLimitError(err: unknown): boolean {
  /* v8 ignore next 3 -- non-Error throw is defensive; callers always reject with Error */
  if (!(err instanceof Error)) {
    return false;
  }
  return /too many (messages|payments)/i.test(err.message);
}

/**
 * Composer error for an API 400: the shop problem, or `shopElsewhere` when a
 * non-shop composer cannot fix shop-only name or address details.
 *
 * @param err - Rejection from posting.
 * @param shop - Whether the composer is the shop composer.
 * @returns The composer error, or `null` when the text is not a shop 400.
 */
function composerShopError(err: unknown, shop: boolean): ShopApiProblem | 'shopElsewhere' | null {
  const problem = err instanceof Error ? shopApiProblem(err.message, shop) : null;
  return !shop && problem !== null && shopProblemField(problem) === 'place'
    ? 'shopElsewhere'
    : problem;
}

/** Whether media changes should preserve the current shop-related composer error. */
function isShopComposerError(error: ForumFormError): error is ShopApiProblem | 'shopElsewhere' {
  return error === 'shopElsewhere' || isShopApiProblem(error);
}

/** Photo reasons that stay until the photos change, because the rejected files are still attached. */
function isAttachedPhotoError(error: ForumFormError): boolean {
  return error === 'tooMany' || error === 'formatOrSize';
}

const SHOP_NAME_FORM_ERROR = {
  name: 'shopName',
  nameAddress: 'shopNameAddress',
  nameLong: 'shopNameLong',
  nameControls: 'shopNameControls',
} as const satisfies Record<NonNullable<ReturnType<typeof shopNameProblem>>, ShopApiProblem>;

/** Revokes a blob object URL when present; no-op for undefined or empty. */
function revokeObjectUrlIfPresent(url: string | undefined): void {
  if (url !== undefined && url !== '') {
    URL.revokeObjectURL(url);
  }
}

/**
 * `/login` for a signed-out visitor, carrying this view so a login returns here.
 *
 * @returns {@link loginHref} of the current pathname and query.
 */
function currentLoginHref(): string {
  return loginHref(`${window.location.pathname}${window.location.search}`);
}

/**
 * Scroll offset of the AppShell scroller, or the document when none is mounted.
 *
 * @param scroller - Inner overflow node from {@link useAppShellScroller}, or `null`.
 * @returns Current scrollTop in pixels.
 */
function shellScrollTop(scroller: HTMLElement | null): number {
  if (scroller !== null) return scroller.scrollTop;
  return window.scrollY || document.documentElement.scrollTop || 0;
}

/**
 * Scrolls the AppShell scroller to the top, or the document when none is mounted.
 *
 * @param scroller - Inner overflow node from {@link useAppShellScroller}, or `null`.
 */
function shellScrollToTop(scroller: HTMLElement | null): void {
  if (scroller !== null) {
    scroller.scrollTo(0, 0);
    return;
  }
  window.scrollTo(0, 0);
}

/**
 * True when a thrown value is the api answer that the receiving wallet
 * cannot take this payment: a {@link CannotReceiveError}, recognised by the
 * api's `code` only.
 *
 * @param err - Caught rejection.
 * @returns Whether the receiver's wallet refused the payment.
 */
function isAuthorWalletError(err: unknown): boolean {
  return err instanceof CannotReceiveError;
}

/**
 * True when the api rejected an unpaid reply.
 *
 * @param err - Caught rejection.
 * @returns Whether the message is the unpaid-reply copy.
 */
function isReplyPaymentError(err: unknown): boolean {
  /* v8 ignore next 3 -- non-Error throw is defensive */
  if (!(err instanceof Error)) {
    return false;
  }
  return /reply needs a bitcoin payment/i.test(err.message);
}

/**
 * Server replyCount minus session-hidden replies. When the server count
 * drops, shrink hidden — those deletes are already reflected in `incoming`.
 */
function combineReplyCount(
  incoming: number,
  hidden: number,
  lastIncoming: number,
  prior: number,
): { replyCount: number; hidden: number; lastIncoming: number } {
  const drop = hidden > 0 ? Math.max(0, lastIncoming - incoming) : 0;
  const nextHidden = Math.max(0, hidden - drop);
  const stale = hidden === 0 && prior > incoming;
  return {
    replyCount: Math.max(prior, Math.max(0, incoming - nextHidden)),
    hidden: nextHidden,
    lastIncoming: stale ? lastIncoming : incoming,
  };
}

function applySessionReplyCount(
  id: string,
  incoming: number,
  hiddenReplyCounts: Map<string, number>,
  lastServerReplyCount: Map<string, number>,
  prior: number,
): number {
  const combined = combineReplyCount(
    incoming,
    hiddenReplyCounts.get(id) ?? 0,
    lastServerReplyCount.get(id) ?? incoming,
    prior,
  );
  hiddenReplyCounts.set(id, combined.hidden);
  lastServerReplyCount.set(id, combined.lastIncoming);
  return combined.replyCount;
}

/**
 * A loan's funding and close time after a new answer. The api never removes
 * either, so an answer without one is older and the known time stays.
 *
 * @param fresh - The note as the api returned it now.
 * @param row - The same note as already listed, when it is.
 * @returns Both times, each from `fresh` or else from `row`.
 */
function knownLoanTimes(
  fresh: ForumMessage,
  row: ForumMessage | undefined,
): Pick<ForumMessage, 'goalFundedAt' | 'goalClosedAt'> {
  return {
    goalFundedAt: fresh.goalFundedAt ?? row?.goalFundedAt,
    goalClosedAt: fresh.goalClosedAt ?? row?.goalClosedAt,
  };
}

/**
 * Merges a fresh page one before previously loaded rows. A listed loan keeps
 * its known funding and close time when the page is older than they are.
 *
 * @param prev - Current list, or `null` before the first successful load.
 * @param next - Fresh list from the api.
 * @param hiddenReplyCounts - Session-deleted reply counts keyed by parent id.
 * @param lastServerReplyCount - Last merged server replyCount per parent id.
 * @returns Merged newest-first list.
 */
function mergePageOne(
  prev: ForumMessage[] | null,
  next: ForumMessage[],
  hiddenReplyCounts: Map<string, number>,
  lastServerReplyCount: Map<string, number>,
): ForumMessage[] {
  const prevById = new Map((prev ?? []).map((message) => [message.id, message]));
  const withHiddenCount = (message: ForumMessage): ForumMessage => ({
    ...message,
    ...knownLoanTimes(message, prevById.get(message.id)),
    replyCount: applySessionReplyCount(
      message.id,
      message.replyCount,
      hiddenReplyCounts,
      lastServerReplyCount,
      prevById.get(message.id)?.replyCount ?? 0,
    ),
  });
  if (prev === null) {
    return next.map(withHiddenCount);
  }
  const mergedNext = next.map(withHiddenCount);
  const ids = new Set(next.map((message) => message.id));
  const older = prev.filter((message) => !ids.has(message.id));
  return [...mergedNext, ...older];
}

/**
 * Appends unseen rows from a later page without reordering loaded rows.
 *
 * @param prev - Current loaded pages, or `null` before page one.
 * @param next - Later page returned by the api.
 * @param hiddenReplyCounts - Session-deleted reply counts keyed by parent id.
 * @param lastServerReplyCount - Last merged server replyCount per parent id.
 * @returns The deduplicated loaded pages in their existing order.
 */
function appendMessages(
  prev: ForumMessage[] | null,
  next: ForumMessage[],
  hiddenReplyCounts: Map<string, number>,
  lastServerReplyCount: Map<string, number>,
): ForumMessage[] {
  /* v8 ignore next 3 -- load-more only appends after page one is in state */
  if (prev === null) {
    return next;
  }
  const ids = new Set(prev.map((message) => message.id));
  const appended = next
    .filter((message) => !ids.has(message.id))
    .map((message) => ({
      ...message,
      replyCount: applySessionReplyCount(
        message.id,
        message.replyCount,
        hiddenReplyCounts,
        lastServerReplyCount,
        0,
      ),
    }));
  return [...prev, ...appended];
}

/**
 * Updates sats, payable, `authorCanReceive`, and the four payment snapshots on
 * ids already in `prev`. Does not insert unseen ids (those wait behind the New
 * posts pill while the visitor is scrolled down).
 *
 * A loan's `goalFundedAt` and `goalClosedAt` come along when one of these values
 * changed, so a loan never shows its full amount and still offers **Lend**. They
 * alone update no row: this read is no path for them.
 *
 * @param prev - Current list, or `null` before the first successful load.
 * @param next - Fresh list from the payable poll GET.
 * @returns Same-length list as `prev`, or `next` when `prev` is null.
 */
function mergePayableStatus(prev: ForumMessage[] | null, next: ForumMessage[]): ForumMessage[] {
  /* v8 ignore next 3 -- payable poll starts only after a listed fetch */
  if (prev === null) {
    return next;
  }
  const byId = new Map(next.map((message) => [message.id, message]));
  return prev.map((row) => {
    const fresh = byId.get(row.id);
    if (fresh === undefined) {
      return row;
    }
    if (
      fresh.payable === row.payable &&
      fresh.authorCanReceive === row.authorCanReceive &&
      fresh.sats === row.sats &&
      fresh.amountUsd === row.amountUsd &&
      fresh.amountChf === row.amountChf &&
      fresh.amountEur === row.amountEur &&
      fresh.amountPhp === row.amountPhp
    ) {
      return row;
    }
    return {
      ...row,
      payable: fresh.payable,
      authorCanReceive: fresh.authorCanReceive,
      sats: fresh.sats,
      amountUsd: fresh.amountUsd,
      amountChf: fresh.amountChf,
      amountEur: fresh.amountEur,
      amountPhp: fresh.amountPhp,
      ...knownLoanTimes(fresh, row),
    };
  });
}

/** Shop handle for a shops-feed post, or null when the field has no username. */
function composeShopUsername(feed: 'living-room' | 'shops', username: string): string | null {
  if (feed !== 'shops') {
    return null;
  }
  if (shopAccountRequiredProblem(username) === 'required') {
    return null;
  }
  return username.trim().replace(/^@/, '').trim().toLowerCase();
}

/**
 * Client loader for the public forum on `/welcome`. Also used on `/shops` with
 * `feed="shops"` (hashtag filter, no laws hint, **Add a shop** instead of the
 * living-room composer, compose appends `#21GiftsShop`, a required shop username
 * on create, staff place editor and staff account editor on listed shop notes).
 *
 * Reads the session and account from the auth store, fetches the first page of
 * 20 messages for the current mode with a cancelled-flag pattern matching
 * {@link StatsLoader}, refetches page one on mode changes, loads photos via Bearer
 * + blob URLs, owns composer draft/photo/video/post state, the Active/No gifts
 * yet/All/Most popular feed mode, and `21gifts.forum-unpaid-seen` (hydrates the
 * last-visit stamp on mount, not in the state initializer; stamps on entering
 * unpaid and while unpaid as the list refreshes; mode itself is still not
 * persisted), payable-reply invoice + sats-poll state, expand/replies
 * (`fetchReplies`, reply composer via invoice or unpaid `postMessage` when
 * exempt), and persists dismiss of the
 * living-room laws hint on the account. After a successful top-level post or
 * reply, sets `hasPosted: true` on the session account when the session token
 * is unchanged and an account is still present (no persist-flag POST). Also
 * polls until unsigned notes become payable. An IntersectionObserver sentinel
 * prefetches the next cursor page near the end of the visible list. Silently
 * re-fetches page one when the
 * document becomes visible again
 * (`visibilitychange` hidden→visible, `pageshow` with `persisted`) and when
 * the board pull-to-refresh fires, plus every 30 seconds while the tab is
 * visible. A silent refresh holds unseen ids behind a New posts pill while the
 * visitor is scrolled down; the pill, welcome wordmark, and already-home menu
 * action scroll to top and force-apply a refetch. With a session, fetches
 * notifications and, when an unread `moderator_appointed` row exists, shows a
 * matching pill that marks that row read and stays on `/welcome` without
 * auto-scroll. Silent refresh keeps an existing list on screen (no loading
 * copy) and does not auto-scroll the newest note. Expanding a note marks that
 * note's notifications read (`markNotificationsReadForMessage`); collapsing
 * does not. A signed-in card fully inside the shell scrollport marks via
 * `markVisibleForumNoteRead` and does not mark replies that are not that card.
 * Renders nothing when there is no session.
 *
 * @param props - Optional `feed`: `'living-room'` (default) or `'shops'`; optional
 * `country` (ISO 3166-1 alpha-2) on the shops feed loads only shops pinned in that
 * country. The parent remounts the loader when the country changes. Optional
 * `onShopsChanged` runs after a shop is created, or a moderator saves a shop note or
 * its place or hides a shop, so the parent can reload what depends on the pins.
 * Optional `writer` (the forum home): the living-room composer lives in that
 * writer instead of on the page (see `ForumBoard`), and every successful own
 * post closes it, also one that the posting fee's payment created.
 * @returns The forum board, or `null` without a session.
 */
export function ForumLoader({
  feed = 'living-room',
  country = null,
  onShopsChanged,
  writer,
}: {
  feed?: 'living-room' | 'shops';
  country?: string | null;
  onShopsChanged?: () => void;
  writer?: ForumWriter;
} = {}): ReactElement | null {
  const writerRef = useRef(writer);
  writerRef.current = writer;
  const session = useAuthStore((state) => state.session);
  const account = useAuthStore((state) => state.account);
  const { fiat } = useFiatPreference();
  const amountUnit = account?.amountUnit ?? 'btc';
  const [payShownUnit, setPayShownUnit] = useState<AmountUnit>(amountUnit);
  const [replyShownUnit, setReplyShownUnit] = useState<AmountUnit>(amountUnit);
  const router = useRouter();
  const scroller = useAppShellScroller();
  const setAccount = useAuthStore((state) => state.setAccount);
  /** Session-local hidden message ids (posts and replies) so stale GETs cannot resurrect either. */
  const deletedIds = useRef(new Set<string>());
  /** Note ids already marked (or attempted) while they stay fully visible. */
  const visibleReadAttemptedIds = useRef(new Set<string>());
  /** Note ids with an in-flight `markVisibleForumNoteRead`. */
  const visibleReadInFlightIds = useRef(new Set<string>());
  const visibleReadSessionRef = useRef(session);
  const visibleReadScrollerRef = useRef(scroller);
  /** Session-deleted nested reply counts keyed by parent id. */
  const hiddenReplyCounts = useRef(new Map<string, number>());
  /** Last merged server replyCount per parent, for shrinking hidden on catch-up. */
  const lastServerReplyCount = useRef(new Map<string, number>());
  /** Last known parent id for each loaded reply, kept after collapse. */
  const replyParentById = useRef(new Map<string, string>());
  const [messages, setMessages] = useState<ForumMessage[] | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [newPostsAvailable, setNewPostsAvailable] = useState(false);
  const [moderatorAppointedId, setModeratorAppointedId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState('');
  const [askDraft, setAskDraft] = useState('');
  const [askDraftUnit, setAskDraftUnit] = useState<AmountUnit>(amountUnit);
  const askUnit = useRef(askDraftUnit);
  askUnit.current = askDraftUnit;
  const [composeIntent, setComposeIntent] = useState<ForumComposeIntent>('post');
  const [askStep, setAskStep] = useState<ForumAskStep>(1);
  const [askCadence, setAskCadence] = useState<ForumAskCadence>('once');
  const [askObligation, setAskObligation] = useState<ForumAskObligation>('donation');
  const [creditTermDays, setCreditTermDays] = useState<number | null>(null);
  const [photoDrafts, setPhotoDrafts] = useState<ForumPhotoPayload[]>([]);
  const photoDraftsRef = useRef(photoDrafts);
  photoDraftsRef.current = photoDrafts;
  const [videoDraft, setVideoDraft] = useState<ForumVideoPayload | null>(null);
  const videoDraftRef = useRef(videoDraft);
  videoDraftRef.current = videoDraft;
  // Media the API rejected for format or size; they block the shop wizard while still attached.
  const [rejectedMedia, setRejectedMedia] = useState<readonly object[]>([]);
  const rememberRejectedMedia = (): void => {
    setRejectedMedia([
      ...photoDraftsRef.current,
      ...(videoDraftRef.current === null ? [] : [videoDraftRef.current]),
    ]);
  };
  const [placeDraft, setPlaceDraft] = useState<ForumPlacePin | null>(null);
  const [shopUsername, setShopUsername] = useState('@');
  const [shopResetToken, setShopResetToken] = useState(0);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const photoUrlsRef = useRef(photoUrls);
  photoUrlsRef.current = photoUrls;
  const [photoVersions, setPhotoVersions] = useState<Record<string, string>>({});
  const [videoUrls, setVideoUrls] = useState<Record<string, string>>({});
  const videoUrlsRef = useRef(videoUrls);
  videoUrlsRef.current = videoUrls;
  const pickGeneration = useRef(0);
  const [posting, setPosting] = useState(false);
  // Sync guard: posting state alone updates only after render.
  const notePostInFlightRef = useRef(false);
  const [preparing, setPreparing] = useState(false);
  const [formError, setFormError] = useState<ForumFormError>(null);
  const [feedMode, setFeedMode] = useState<ForumFeedMode>(
    feed === 'shops' ? 'all' : DEFAULT_FORUM_FEED_MODE,
  );
  const feedModeRef = useRef(feedMode);
  feedModeRef.current = feedMode;
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const nextCursorRef = useRef(nextCursor);
  nextCursorRef.current = nextCursor;
  const [nearEndElement, setNearEndElement] = useState<HTMLElement | null>(null);
  const loadingMoreRef = useRef(false);
  const paginationGeneration = useRef(0);
  const optimisticMessages = useRef(new Map<string, ForumMessage>());
  const [unpaidSeenAt, setUnpaidSeenAt] = useState<string | null>(null);
  const [payMessageId, setPayMessageId] = useState<string | null>(null);
  const [payDraft, setPayDraft] = useState('');
  const [payBusy, setPayBusy] = useState(false);
  const [payError, setPayError] = useState<ForumPayError>(null);
  const [payInvoice, setPayInvoice] = useState<ForumPayInvoice | null>(null);
  const [payWaiting, setPayWaiting] = useState(false);
  const [payHost, setPayHost] = useState<'composer' | 'card' | null>(null);
  const [replyPayPreview, setReplyPayPreview] = useState<string | null>(null);
  // The post behind a paid posting fee failed, so its sheet leaves without Paid and posted. The next
  // payment that opens starts clean.
  const [payPostFailed, setPayPostFailed] = useState(false);
  if (payPostFailed && payInvoice !== null) {
    setPayPostFailed(false);
  }
  const { rateDay, loading: rateLoading } = useSpotRateState();
  const rateSettled = !rateLoading;
  const rateDayRef = useRef(rateDay);
  rateDayRef.current = rateDay;
  /** The rate the last reply amount was read with, so a retry stores fiat from that same rate. */
  const replyRateRef = useRef(rateDay);
  useEffect(() => {
    if (askUnit.current === amountUnit) {
      return;
    }
    if (askStep === 1) {
      return;
    }
    const from = askUnit.current;
    const adopt = (): void => {
      askUnit.current = amountUnit;
      setAskDraftUnit(amountUnit);
    };
    setAskDraft((draft) => {
      const parsed = parseAmountDraft(from, draft, rateDay, fiat);
      /* v8 ignore next 4 -- an empty ask cannot leave step 1 */
      if (parsed.kind === 'empty') {
        adopt();
        return draft;
      }
      /* v8 ignore next 3 -- an unparsable ask cannot leave step 1; a missing rate retries */
      if (parsed.kind !== 'sats') {
        return draft;
      }
      if (amountUnit === 'btc') {
        adopt();
        return String(parsed.sats);
      }
      const next = fiatDraftForSats(parsed.sats, rateDay, fiat);
      if (next === null) {
        return draft;
      }
      adopt();
      return next;
    });
  }, [amountUnit, askStep, fiat, rateDay]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const expandedIdRef = useRef(expandedId);
  expandedIdRef.current = expandedId;
  const prevExpandedIdRef = useRef<string | null>(null);
  const [replies, setReplies] = useState<ForumMessage[] | null>(null);
  const [replyHearts, setReplyHearts] = useState<HeartSender[]>([]);
  const repliesRef = useRef(replies);
  repliesRef.current = replies;
  const heartCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    const listed =
      messages === null
        ? null
        : feed === 'shops'
          ? messages.filter((row) => isShopNote(row.text))
          : messages;
    if (listed !== null) {
      for (const message of listed) {
        counts[message.id] = message.heartCount;
      }
    }
    const boardReplies = expandedId === null ? null : replies;
    if (boardReplies !== null) {
      for (const message of boardReplies) {
        counts[message.id] = message.heartCount;
      }
    }
    return counts;
  }, [messages, feed, expandedId, replies]);
  const { onHeartTip, heartTipViews } = useHeartTip({
    readOnly: session === null,
    heartCounts,
    onPaid: () => {
      if (expandedIdRef.current !== null) {
        setRepliesAttempt((n) => n + 1);
      }
    },
  });
  const [repliesLoading, setRepliesLoading] = useState(false);
  const [repliesError, setRepliesError] = useState(false);
  const [repliesAttempt, setRepliesAttempt] = useState(0);
  const [replyDraft, setReplyDraft] = useState('');
  const [replyAmountDraft, setReplyAmountDraft] = useState('');
  const payUnit = draftUnit(payShownUnit, amountUnit, payDraft);
  const replyUnit = draftUnit(replyShownUnit, amountUnit, replyAmountDraft);
  const [replyPosting, setReplyPosting] = useState(false);
  const [replyFormError, setReplyFormError] = useState<ForumReplyFormError>(null);
  const [overlayRequirement, setOverlayRequirement] = useState<
    'name' | 'username' | 'rules' | 'wallet' | null
  >(null);
  const pendingPostRef = useRef<(() => Promise<void>) | null>(null);
  const pendingComposeTextRef = useRef<string | null>(null);
  const pendingComposePhotosRef = useRef<ForumPhotoPayload[]>([]);
  const pendingComposeVideoRef = useRef<ForumVideoPayload | null>(null);
  const pendingComposeGoalRef = useRef<
    | {
        goalCurrency: ForumGoalCurrency;
        goalAmount: string;
        goalRepayable?: true;
        goalTermDays?: number;
      }
    | undefined
  >(undefined);
  const pendingComposePlaceRef = useRef<ForumPlacePin | null>(null);
  const pendingComposeShopUsernameRef = useRef<string | null>(null);
  const composeFeePaidRef = useRef(false);
  const [firstPostFree, setFirstPostFree] = useState(false);
  /** Bumps whenever the hint is decided, so an older compose-target answer cannot bring it back. */
  const firstPostFreeGeneration = useRef(0);
  const decideFirstPostFree = (free: boolean): void => {
    firstPostFreeGeneration.current += 1;
    setFirstPostFree(free);
  };
  const belowVerified = account !== null && !roleAtLeast(account.role, 'verified');
  const missingCount = (account?.missing ?? []).length;

  useEffect(() => {
    if (session === null || !belowVerified || missingCount > 0) {
      setFirstPostFree(false);
      return;
    }
    let cancelled = false;
    const generation = firstPostFreeGeneration.current;
    void (async () => {
      let free = false;
      try {
        free = (await fetchComposeTarget(session)).firstPostFree;
      } catch {
        // No hint when the fee note cannot be read; Post still asks the api.
      }
      if (!cancelled && generation === firstPostFreeGeneration.current) {
        setFirstPostFree(free);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session, belowVerified, missingCount]);

  const payPollGeneration = useRef(0);
  const payPollAbortRef = useRef<AbortController | null>(null);
  const payablePollGeneration = useRef(0);

  const bumpPayPollGeneration = (): number => {
    payPollAbortRef.current?.abort();
    payPollAbortRef.current = new AbortController();
    payPollGeneration.current += 1;
    return payPollGeneration.current;
  };
  const refreshGeneration = useRef(0);
  const wasHiddenRef = useRef(false);
  const pendingRefreshRef = useRef(false);
  const forceApplyRef = useRef(false);
  const mountedRef = useRef(true);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const loadingRef = useRef(loading);
  loadingRef.current = loading;
  const refreshingRef = useRef(refreshing);
  refreshingRef.current = refreshing;
  const replaceInFlightRef = useRef(false);
  const postingRef = useRef(posting);
  postingRef.current = posting;
  const preparingRef = useRef(preparing);
  preparingRef.current = preparing;
  const payBusyRef = useRef(payBusy);
  payBusyRef.current = payBusy;
  const payWaitingRef = useRef(payWaiting);
  payWaitingRef.current = payWaiting;
  const payMessageIdRef = useRef(payMessageId);
  payMessageIdRef.current = payMessageId;
  const replyPostingRef = useRef(replyPosting);
  replyPostingRef.current = replyPosting;
  const feedHashtag = feed === 'shops' ? SHOP_HASHTAG : undefined;
  const feedCountry = feed === 'shops' && country !== null ? country : undefined;
  const forumPageArgs = (
    mode: ForumFeedMode,
    extras: { cursor?: string } = {},
  ): {
    mode: ForumFeedMode;
    limit: number;
    hashtag?: string;
    country?: string;
    cursor?: string;
  } => ({
    mode,
    limit: FORUM_PAGE_LIMIT,
    ...(feedHashtag !== undefined ? { hashtag: feedHashtag } : {}),
    ...(feedCountry !== undefined ? { country: feedCountry } : {}),
    ...(extras.cursor !== undefined ? { cursor: extras.cursor } : {}),
  });

  const filterListed = (rows: ForumMessage[]): ForumMessage[] =>
    feed === 'shops' ? rows.filter((row) => isShopNote(row.text)) : rows;

  const listedNotes = (rows: ForumMessage[] | null): ForumMessage[] | null =>
    rows === null ? null : filterListed(rows);

  /**
   * Polls `GET /messages` until every merged row is payable or attempts run out.
   * Stop uses `messagesRef` + merge outside setState (empty GET keeps local unsigned extras).
   * Excludes ids in `deletedIds` so a stale GET cannot restore a post already hidden this session.
   *
   * @param activeSession - Session token for the fetch.
   */
  const startPayablePoll = (activeSession: string): void => {
    const generation = ++payablePollGeneration.current;
    void (async () => {
      for (let i = 0; i < PAY_POLL_ATTEMPTS; i += 1) {
        await new Promise((resolve) => {
          setTimeout(resolve, PAY_POLL_MS);
        });
        if (generation !== payablePollGeneration.current) {
          return;
        }
        try {
          const next = await fetchMessages(activeSession, forumPageArgs(feedModeRef.current));
          if (generation !== payablePollGeneration.current) {
            return;
          }
          const merged = mergePayableStatus(messagesRef.current, next.messages);
          setMessages((prev) =>
            mergePayableStatus(prev, next.messages).filter(
              (row) => !deletedIds.current.has(row.id),
            ),
          );
          if (merged.length > 0 && merged.every((message) => message.payable)) {
            return;
          }
        } catch {
          // Keep polling until attempts are exhausted; do not set board error.
        }
      }
    })();
  };

  /**
   * Shared fetch + merge + payable-poll path for mount/retry and silent refresh.
   *
   * @param activeSession - Session token for the fetch.
   * @param activeMode - Feed mode whose first page is being requested.
   * @param shouldContinue - False when the caller was cancelled or superseded.
   * @param forceApply - True when the visitor asked to apply (pill / home); skips the hold.
   * @param replace - True for mount, retry, and mode-switch page-one replacement.
   * @returns `ok` when the list was applied, `error` on failure, `aborted` when skipped.
   */
  const loadMessagesOnce = async (
    activeSession: string,
    activeMode: ForumFeedMode,
    shouldContinue: () => boolean,
    forceApply = false,
    replace = false,
  ): Promise<'ok' | 'error' | 'aborted' | 'requirements'> => {
    try {
      const next = await fetchMessages(activeSession, forumPageArgs(activeMode));
      if (!shouldContinue()) {
        return 'aborted';
      }
      const atTop = shellScrollTop(scroller) < 8;
      const visibleNext = next.messages.filter((message) => !deletedIds.current.has(message.id));
      const currentListed = listedNotes(messagesRef.current);
      const fetchedListed = filterListed(visibleNext);
      if (!replace && !forceApply && !atTop && hasUnseenForumPosts(currentListed, fetchedListed)) {
        // Hold the unseen posts, but keep the rows already shown current: a
        // note whose author can no longer receive must not stay payable.
        setMessages((prev) =>
          /* v8 ignore next -- a hold needs a shown list (hasUnseenForumPosts is false for null) */
          prev === null ? prev : mergePayableStatus(prev, visibleNext),
        );
        setNewPostsAvailable(true);
        return 'ok';
      }
      const serverIds = new Set(visibleNext.map((message) => message.id));
      for (const id of serverIds) {
        optimisticMessages.current.delete(id);
      }
      if (replace) {
        const optimistic = visibleForumMessages(
          [...optimisticMessages.current.values()],
          activeMode,
        ).filter((message) => !serverIds.has(message.id) && !deletedIds.current.has(message.id));
        const pageOne = mergePageOne(
          null,
          visibleNext,
          hiddenReplyCounts.current,
          lastServerReplyCount.current,
        );
        setMessages([...optimistic, ...pageOne]);
        nextCursorRef.current = next.nextCursor;
        setNextCursor(next.nextCursor);
      } else {
        const optimistic = visibleForumMessages(
          [...optimisticMessages.current.values()],
          activeMode,
        ).filter((message) => !serverIds.has(message.id) && !deletedIds.current.has(message.id));
        const optimisticIds = new Set(optimistic.map((message) => message.id));
        setMessages((prev) => {
          const merged = mergePageOne(
            prev,
            visibleNext,
            hiddenReplyCounts.current,
            lastServerReplyCount.current,
          ).filter((row) => !deletedIds.current.has(row.id));
          return [...optimistic, ...merged.filter((row) => !optimisticIds.has(row.id))];
        });
        if (messagesRef.current === null) {
          nextCursorRef.current = next.nextCursor;
          setNextCursor(next.nextCursor);
        }
      }
      setNewPostsAvailable(false);
      if (visibleNext.some((message) => message.payable === false)) {
        startPayablePoll(activeSession);
      }
      return 'ok';
    } catch (err) {
      if (!shouldContinue()) {
        return 'aborted';
      }
      if (err instanceof MissingRequirementsError) {
        return 'requirements';
      }
      return 'error';
    }
  };

  const openOverlayForMissing = (missing: readonly string[]): boolean => {
    const next = nextPostRequirement(missing);
    if (next === null) {
      return false;
    }
    setOverlayRequirement(next);
    return true;
  };

  const refreshMessages = (): boolean => {
    /* v8 ignore next 3 -- board unmounts without a session */
    if (session === null) {
      return false;
    }
    if (loadingRef.current) {
      return false;
    }
    if (replaceInFlightRef.current) {
      pendingRefreshRef.current = true;
      return false;
    }
    if (refreshingRef.current) {
      pendingRefreshRef.current = true;
      return false;
    }
    if (
      postingRef.current ||
      preparingRef.current ||
      payBusyRef.current ||
      payWaitingRef.current ||
      payMessageIdRef.current !== null ||
      replyPostingRef.current
    ) {
      pendingRefreshRef.current = true;
      return false;
    }
    pendingRefreshRef.current = false;
    const forceApply = forceApplyRef.current;
    forceApplyRef.current = false;
    const activeSession = session;
    const activeMode = feedModeRef.current;
    const generation = ++refreshGeneration.current;
    refreshingRef.current = true;
    setRefreshing(true);
    void (async () => {
      const result = await loadMessagesOnce(
        activeSession,
        activeMode,
        () => generation === refreshGeneration.current,
        forceApply,
      );
      if (generation === refreshGeneration.current) {
        // Commit setMessages from loadMessagesOnce while refreshing is still true
        // so ForumBoard's newestId effect skips newest-note scroll.
        flushSync(() => {
          if (result === 'ok') {
            setError(false);
          } else if (result === 'requirements') {
            returnToView('/setup/rules', router);
          } else if (result === 'error') {
            if (messagesRef.current === null) {
              setError(true);
            }
          }
        });
      }
      refreshingRef.current = false;
      setRefreshing(false);
      if (pendingRefreshRef.current && mountedRef.current) {
        refreshMessagesRef.current();
      }
    })();
    return true;
  };

  const refreshMessagesRef = useRef(refreshMessages);
  refreshMessagesRef.current = refreshMessages;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      payablePollGeneration.current += 1;
    };
  }, []);

  const nearEndRef = useCallback((node: HTMLElement | null): void => {
    setNearEndElement(node);
  }, []);

  useEffect(() => {
    if ((session === null && feed === 'shops') || nearEndElement === null || nextCursor === null) {
      return;
    }
    if (session === null && feedMode !== 'active') {
      return;
    }
    let cancelled = false;
    const activeSession = session;
    const activeMode = feedMode;
    const activeCursor = nextCursor;
    const generation = paginationGeneration.current;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting) || loadingMoreRef.current) {
        return;
      }
      loadingMoreRef.current = true;
      void (async () => {
        try {
          const page =
            activeSession === null
              ? await fetchPublicForumMessages({ limit: FORUM_PAGE_LIMIT, cursor: activeCursor })
              : await fetchMessages(
                  activeSession,
                  forumPageArgs(activeMode, { cursor: activeCursor }),
                );
          if (
            cancelled ||
            generation !== paginationGeneration.current ||
            feedModeRef.current !== activeMode
          ) {
            return;
          }
          const appended = page.messages.filter((message) => !deletedIds.current.has(message.id));
          setMessages((prev) =>
            appendMessages(
              prev,
              appended,
              hiddenReplyCounts.current,
              lastServerReplyCount.current,
            ).filter((message) => !deletedIds.current.has(message.id)),
          );
          nextCursorRef.current = page.nextCursor;
          setNextCursor(page.nextCursor);
          if (activeSession !== null && appended.some((message) => message.payable === false)) {
            startPayablePoll(activeSession);
          }
        } catch (err) {
          if (!cancelled && activeSession === null && err instanceof PublicForumUnauthorizedError) {
            returnToView(currentLoginHref(), router);
            return;
          }
          // Keep the current pages and cursor so a later intersection may retry.
        } finally {
          if (!cancelled && generation === paginationGeneration.current) {
            loadingMoreRef.current = false;
          }
        }
      })();
    });
    observer.observe(nearEndElement);
    return () => {
      cancelled = true;
      loadingMoreRef.current = false;
      observer.disconnect();
    };
    /* returnToView(…, router) is used on 401; next/navigation's identity is not stable */
  }, [feed, feedHashtag, feedMode, nearEndElement, nextCursor, session]);

  const onRefresh = useCallback((): void => {
    refreshMessagesRef.current();
  }, []);

  const showNewPosts = useCallback((): void => {
    shellScrollToTop(scroller);
    forceApplyRef.current = true;
    const started = refreshMessagesRef.current();
    if (!started && !pendingRefreshRef.current) {
      forceApplyRef.current = false;
    }
  }, [scroller]);

  useEffect(() => {
    if (pendingRefreshRef.current) {
      refreshMessagesRef.current();
    }
  }, [posting, preparing, payBusy, payWaiting, payMessageId, replyPosting]);

  useEffect(() => {
    if (session === null && feed === 'shops') {
      return;
    }
    if (session === null && feedMode !== 'active') {
      returnToView(currentLoginHref(), router);
      return;
    }
    let cancelled = false;
    paginationGeneration.current += 1;
    loadingMoreRef.current = false;
    nextCursorRef.current = null;
    setNextCursor(null);
    setNewPostsAvailable(false);
    const initial = messagesRef.current === null;
    if (initial) {
      setLoading(true);
    }
    setError(false);
    replaceInFlightRef.current = true;
    void (async () => {
      const result =
        session === null
          ? await (async (): Promise<'ok' | 'error' | 'aborted'> => {
              try {
                const next = await fetchPublicForumMessages({ limit: FORUM_PAGE_LIMIT });
                if (cancelled) {
                  return 'aborted';
                }
                setMessages(next.messages.filter((row) => !deletedIds.current.has(row.id)));
                nextCursorRef.current = next.nextCursor;
                setNextCursor(next.nextCursor);
                setNewPostsAvailable(false);
                return 'ok';
              } catch {
                return cancelled ? 'aborted' : 'error';
              }
            })()
          : await loadMessagesOnce(session, feedMode, () => !cancelled, false, true);
      if (!cancelled && result === 'requirements') {
        returnToView('/setup/rules', router);
        return;
      }
      if (!cancelled && result === 'error') {
        setError(true);
      }
      if (!cancelled) {
        setLoading(false);
      }
      if (!cancelled) {
        replaceInFlightRef.current = false;
        if (pendingRefreshRef.current && mountedRef.current) {
          refreshMessagesRef.current();
        }
      }
    })();
    return () => {
      cancelled = true;
      replaceInFlightRef.current = false;
      paginationGeneration.current += 1;
      loadingMoreRef.current = false;
    };
    /* returnToView(…, router) is used on 409; next/navigation's identity is not stable */
  }, [attempt, feed, feedMode, session]);

  useEffect(() => {
    if (session === null) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const next = await fetchNotifications(session);
        if (cancelled) {
          return;
        }
        const unread = next.notifications.find(
          (row) => row.type === 'moderator_appointed' && row.readAt === null,
        );
        setModeratorAppointedId(unread === undefined ? null : unread.id);
      } catch {
        if (cancelled) {
          return;
        }
        setModeratorAppointedId(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session]);

  useEffect(() => {
    if (session === null) {
      return;
    }
    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'hidden') {
        wasHiddenRef.current = true;
        return;
      }
      if (document.visibilityState === 'visible' && wasHiddenRef.current) {
        wasHiddenRef.current = false;
        refreshMessagesRef.current();
      }
    };
    const onPageShow = (event: Event): void => {
      const persisted = 'persisted' in event && (event as PageTransitionEvent).persisted === true;
      if (persisted) {
        refreshMessagesRef.current();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [session]);

  useEffect(() => {
    if (session === null) {
      return;
    }
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshMessagesRef.current();
      }
    }, FORUM_LIST_POLL_MS);
    return () => {
      window.clearInterval(interval);
    };
  }, [session]);

  useEffect(() => {
    if (session === null) {
      return;
    }
    const onForumHome = (): void => {
      showNewPosts();
    };
    window.addEventListener(FORUM_HOME_EVENT, onForumHome);
    return () => {
      window.removeEventListener(FORUM_HOME_EVENT, onForumHome);
    };
  }, [session, showNewPosts]);

  useEffect(() => {
    if (session === null || !newPostsAvailable) {
      return;
    }
    const onScroll = (): void => {
      const atTop = shellScrollTop(scroller) < 8;
      if (atTop) {
        showNewPosts();
      }
    };
    if (scroller !== null) {
      scroller.addEventListener('scroll', onScroll);
      onScroll();
      return () => {
        scroller.removeEventListener('scroll', onScroll);
      };
    }
    window.addEventListener('scroll', onScroll);
    onScroll();
    return () => {
      window.removeEventListener('scroll', onScroll);
    };
  }, [newPostsAvailable, session, showNewPosts, scroller]);

  const renderedMessageIdsKey =
    messages === null
      ? ''
      : visibleForumMessages(filterListed(messages), feedMode)
          .map((message) => message.id)
          .join('\n');

  useEffect(() => {
    if (visibleReadSessionRef.current !== session || visibleReadScrollerRef.current !== scroller) {
      visibleReadAttemptedIds.current.clear();
      visibleReadInFlightIds.current.clear();
      visibleReadSessionRef.current = session;
      visibleReadScrollerRef.current = scroller;
    }
    if (session === null || scroller === null) {
      return;
    }
    let frame = 0;
    const measure = (): void => {
      const rootRect = scroller.getBoundingClientRect();
      const nextVisible = new Set<string>();
      for (const card of scroller.querySelectorAll('li[data-message-id]')) {
        const id = card.getAttribute('data-message-id');
        if (id === null || id === '') {
          continue;
        }
        if (!isForumCardFullyVisible(card.getBoundingClientRect(), rootRect)) {
          continue;
        }
        nextVisible.add(id);
        if (visibleReadAttemptedIds.current.has(id)) {
          continue;
        }
        visibleReadAttemptedIds.current.add(id);
        visibleReadInFlightIds.current.add(id);
        void markVisibleForumNoteRead(session, id)
          .then(() => {
            visibleReadInFlightIds.current.delete(id);
            bumpUnreadAppBadgeEpoch();
            return refreshUnreadAppBadge(session);
          })
          .catch(() => {
            visibleReadInFlightIds.current.delete(id);
            return undefined;
          });
      }
      for (const id of [...visibleReadAttemptedIds.current]) {
        if (!nextVisible.has(id)) {
          visibleReadAttemptedIds.current.delete(id);
          visibleReadInFlightIds.current.delete(id);
        }
      }
    };
    const schedule = (): void => {
      if (frame !== 0) {
        return;
      }
      frame = requestAnimationFrame(() => {
        frame = 0;
        measure();
      });
    };
    schedule();
    scroller.addEventListener('scroll', schedule, { passive: true });
    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        schedule();
      });
      observer.observe(scroller);
    }
    return () => {
      scroller.removeEventListener('scroll', schedule);
      observer?.disconnect();
      if (frame !== 0) {
        cancelAnimationFrame(frame);
      }
    };
  }, [feedMode, renderedMessageIdsKey, scroller, session]);

  useEffect(() => {
    return () => {
      bumpPayPollGeneration();
      payablePollGeneration.current += 1;
      refreshGeneration.current += 1;
      paginationGeneration.current += 1;
      loadingMoreRef.current = false;
      pickGeneration.current += 1;
      for (const url of Object.values(photoUrlsRef.current)) {
        URL.revokeObjectURL(url);
      }
      for (const url of Object.values(videoUrlsRef.current)) {
        URL.revokeObjectURL(url);
      }
      revokeObjectUrlIfPresent(videoDraftRef.current?.previewUrl);
    };
  }, []);

  useEffect(() => {
    if (session === null && feed === 'shops') {
      return;
    }
    if (expandedId === null) {
      prevExpandedIdRef.current = null;
      return;
    }
    const expandedChanged = prevExpandedIdRef.current !== expandedId;
    prevExpandedIdRef.current = expandedId;
    let cancelled = false;
    setRepliesLoading(true);
    setRepliesError(false);
    if (expandedChanged) {
      setReplies(null);
      setReplyHearts([]);
    }
    void (async () => {
      try {
        const next =
          session === null
            ? await fetchPublicReplies(expandedId)
            : await fetchReplies(session, expandedId);
        if (!cancelled) {
          for (const row of next) {
            replyParentById.current.set(row.id, expandedId);
          }
          const filtered = next.filter((row) => !deletedIds.current.has(row.id));
          setReplies(filtered);
          setReplyHearts(next.hearts ?? []);
          const hiddenForThread = hiddenReplyCounts.current.get(expandedId);
          if (hiddenForThread !== undefined && hiddenForThread > 0) {
            setMessages((prev) => {
              /* v8 ignore next 3 -- expanded fetchReplies only runs after the list has loaded */
              if (prev === null) {
                return prev;
              }
              return prev.map((row) =>
                row.id === expandedId ? { ...row, replyCount: filtered.length } : row,
              );
            });
          }
        }
      } catch {
        if (!cancelled) {
          setRepliesError(true);
        }
      } finally {
        if (!cancelled) {
          setRepliesLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [feed, session, expandedId, repliesAttempt]);

  useEffect(() => {
    setUnpaidSeenAt(loadUnpaidSeenAt());
  }, []);

  useEffect(() => {
    if (feed === 'shops') return;
    if (feedMode !== 'unpaid') return;
    const iso = new Date().toISOString();
    saveUnpaidSeenAt(iso);
    setUnpaidSeenAt(iso);
  }, [feed, feedMode, messages]);

  const lawsVisible = session !== null && account !== null && account.forumLawsDismissed !== true;

  const onDismissLaws = (): void => {
    const snapshot = useAuthStore.getState();
    /* v8 ignore next 3 -- ForumLoader returns null without a session */
    if (snapshot.session === null || snapshot.account === null) {
      return;
    }
    /* v8 ignore next 3 -- dismiss control is hidden when already dismissed */
    if (snapshot.account.forumLawsDismissed === true) {
      return;
    }
    const token = snapshot.session;
    const previousDismissed = snapshot.account.forumLawsDismissed;
    setAccount({ ...snapshot.account, forumLawsDismissed: true });
    void (async () => {
      try {
        const updated = await dismissForumLaws(token);
        const current = useAuthStore.getState();
        if (current.session !== token || current.account === null) {
          return;
        }
        setAccount({ ...current.account, forumLawsDismissed: updated.forumLawsDismissed });
      } catch {
        const current = useAuthStore.getState();
        if (current.session !== token || current.account === null) {
          return;
        }
        setAccount({ ...current.account, forumLawsDismissed: previousDismissed });
      }
    })();
  };

  if (session === null && feed === 'shops') {
    return null;
  }

  const showModeratorAppointed = (): void => {
    /* v8 ignore next -- the appointment pill is only loaded for a signed-in session */
    if (session === null) return;
    const id = moderatorAppointedId;
    /* v8 ignore next 3 -- pill is omitted when the id is null */
    if (id === null) {
      return;
    }
    void markNotificationRead(session, id)
      .then((row) => {
        const current = useAuthStore.getState();
        if (current.session !== session) {
          return;
        }
        const tag = pushTagForNotification(row);
        void closeLocalPushNotifications(tag === null ? [] : [tag]);
        setModeratorAppointedId(null);
      })
      .catch(() => undefined);
  };

  // The kept caption carries the shop tag on Shops; the wizard edits the text without it.
  const restoreComposeCaption = (): void => {
    const keptCaption = pendingComposeTextRef.current;
    if (keptCaption !== null && keptCaption !== '') {
      setDraft(feed === 'shops' ? stripShopHashtag(keptCaption) : keptCaption);
    }
  };

  const clearPaySheet = (): void => {
    bumpPayPollGeneration();
    setPayMessageId(null);
    setPayDraft('');
    setPayBusy(false);
    setPayError(null);
    setPayInvoice(null);
    setPayWaiting(false);
    setReplyPosting(false);
    setPosting(false);
    notePostInFlightRef.current = false;
    setPayHost(null);
    setReplyPayPreview(null);
    restoreComposeCaption();
  };

  const startPayPoll = (
    messageId: string,
    baselineSats: number,
    switchToAll = false,
    replyParentId: string | null = null,
    postAfterPay = false,
    clearReplyDraft = false,
    baselineReceivedSats?: number,
    // The visitor's own top-level post behind the posting fee: once it exists, the writer closes.
    ownPost = false,
  ): void => {
    /* v8 ignore next -- pay polling starts only after a signed-in invoice */
    if (session === null) return;
    const generation = bumpPayPollGeneration();
    const controller = payPollAbortRef.current;
    /* v8 ignore next 3 -- bumpPayPollGeneration always assigns a controller */
    if (controller === null) {
      return;
    }
    const signal = controller.signal;
    setPayWaiting(true);
    void (async () => {
      const composePay = switchToAll || replyParentId !== null;
      const countOwn = async (): Promise<number> => {
        const expected = pendingComposeTextRef.current;
        const me = useAuthStore.getState().account?.id;
        const sess = useAuthStore.getState().session;
        /* v8 ignore next 3 -- compose-pay always sets pending text and session before polling */
        if (expected === null || me === undefined || sess === null) {
          return 0;
        }
        if (replyParentId !== null) {
          const replies = await fetchReplies(sess, replyParentId);
          return replies.filter((row) => row.accountId === me && row.text === expected).length;
        }
        const page = await fetchMessages(sess, forumPageArgs('all'));
        return page.messages.filter((row) => row.accountId === me && row.text === expected).length;
      };
      let baselineOwn: number | null = null;
      if (composePay && !postAfterPay) {
        try {
          baselineOwn = await countOwn();
        } catch {
          // Without a baseline, any own row with this text after the sats rise is the new one.
          baselineOwn = null;
        }
      }
      for (;;) {
        try {
          const next = await fetchPublicMessage(
            messageId,
            typeof baselineReceivedSats === 'number'
              ? { sinceReceivedSats: baselineReceivedSats, signal }
              : { sinceSats: baselineSats, signal },
          );
          if (generation !== payPollGeneration.current || signal.aborted) {
            return;
          }
          if (
            next !== null &&
            (typeof baselineReceivedSats === 'number'
              ? (next.receivedSats ?? 0) > baselineReceivedSats
              : next.sats > baselineSats)
          ) {
            let ownContent = !composePay;
            if (composePay && postAfterPay) {
              ownContent = true;
            } else if (composePay) {
              try {
                ownContent = (await countOwn()) > (baselineOwn ?? 0);
                /* v8 ignore start -- a failed own-content lookup keeps the poll waiting */
              } catch {
                ownContent = false;
              }
              /* v8 ignore stop */
            }
            if (ownContent) {
              if (postAfterPay || switchToAll) {
                setAskCadence('once');
                setAskObligation('donation');
              }
              if (postAfterPay) {
                /* v8 ignore next -- compose-pay always stores trimmed text, including '' */
                const caption = pendingComposeTextRef.current ?? '';
                const photos = pendingComposePhotosRef.current;
                const video = pendingComposeVideoRef.current;
                const askGoal = pendingComposeGoalRef.current;
                const pendingPlace = pendingComposePlaceRef.current;
                const placeFields = pendingPlace !== null ? { place: pendingPlace } : {};
                const pendingShop = pendingComposeShopUsernameRef.current;
                const shopFields = pendingShop === null ? {} : { shopUsername: pendingShop };
                try {
                  const created =
                    video !== null
                      ? await postMessageVideo(session, {
                          text: caption,
                          video: video.file,
                          poster: video.poster,
                          /* v8 ignore next -- Ask plus a video clip is the photo path in tests */
                          ...(askGoal !== undefined ? askGoal : {}),
                          ...placeFields,
                          ...shopFields,
                        })
                      : await postMessage(session, {
                          text: caption,
                          /* v8 ignore next 3 -- postAfterPay with no video always has pending photos */
                          ...(photos.length === 0
                            ? {}
                            : {
                                photos: photos.map(({ contentType, data, takenAt }) => ({
                                  contentType,
                                  data,
                                  ...(takenAt === undefined ? {} : { takenAt }),
                                })),
                              }),
                          ...(askGoal !== undefined ? askGoal : {}),
                          ...placeFields,
                          ...shopFields,
                        });
                  applyCreatedNote(created, photos, video);
                  composeFeePaidRef.current = false;
                  pendingComposeGoalRef.current = undefined;
                  pendingComposePlaceRef.current = null;
                  pendingComposeShopUsernameRef.current = null;
                } catch (err) {
                  setPayPostFailed(true);
                  const mediaProblem =
                    err instanceof Error && feed === 'shops' ? apiMediaProblem(err.message) : null;
                  const shopProblem = composerShopError(err, feed === 'shops');
                  if (mediaProblem === 'formatOrSize') {
                    rememberRejectedMedia();
                  }
                  setFormError(
                    mediaProblem ??
                      shopProblem ??
                      (isRateLimitError(err) ? 'rateLimit' : 'request'),
                  );
                  composeFeePaidRef.current = true;
                  restoreComposeCaption();
                  setPayWaiting(false);
                  setPayInvoice(null);
                  setPayMessageId(null);
                  setPayHost(null);
                  setReplyPayPreview(null);
                  setPayDraft('');
                  setPayError(null);
                  setPosting(false);
                  notePostInFlightRef.current = false;
                  return;
                }
                pendingComposePhotosRef.current = [];
                pendingComposeVideoRef.current = null;
                setPhotoDrafts([]);
                setVideoDraft(null);
              }
              pendingComposeTextRef.current = null;
              setMessages((prev) => {
                /* v8 ignore next 3 -- pay poll only runs after the list has loaded */
                if (prev === null) {
                  return prev;
                }
                return prev
                  .map((row) =>
                    row.id === next.id
                      ? {
                          ...row,
                          ...next,
                          replyCount: applySessionReplyCount(
                            next.id,
                            next.replyCount,
                            hiddenReplyCounts.current,
                            lastServerReplyCount.current,
                            row.replyCount,
                          ),
                        }
                      : row,
                  )
                  .filter((row) => !deletedIds.current.has(row.id));
              });
              setReplies((prev) => {
                /* v8 ignore next 3 -- poll can finish after the thread is collapsed */
                if (prev === null) {
                  return prev;
                }
                return prev.map((row) => (row.id === next.id ? { ...row, ...next } : row));
              });
              setPayWaiting(false);
              setPayInvoice(null);
              setPayMessageId(null);
              setPayHost(null);
              setPayDraft('');
              setPayError(null);
              setPosting(false);
              setReplyPosting(false);
              notePostInFlightRef.current = false;
              if (ownPost && !postAfterPay) {
                // The payment itself created the note (no media to send afterwards).
                writerRef.current?.onClose();
              }
              const current = useAuthStore.getState();
              if (current.session !== session) {
                return;
              }
              if (current.account !== null) {
                setAccount({ ...current.account, hasPosted: true });
              }
              const expanded = expandedIdRef.current;
              /* v8 ignore next -- replies are loaded whenever an expanded poll settles */
              const paidNestedReply = (repliesRef.current ?? []).some(
                (row) => row.id === messageId,
              );
              if (expanded !== null && !paidNestedReply) {
                setRepliesAttempt((n) => n + 1);
              }
              if (replyParentId !== null && replyParentId !== next.id) {
                /* v8 ignore start -- compose-pay reply increment is asserted in tests; identity arm is fixture-only */
                setMessages((prev) => {
                  if (prev === null) {
                    return prev;
                  }
                  return prev.map((row) =>
                    row.id === replyParentId ? { ...row, replyCount: row.replyCount + 1 } : row,
                  );
                });
                /* v8 ignore stop */
              }
              if (clearReplyDraft) {
                setReplyDraft('');
                setReplyAmountDraft('');
              }
              setReplyPayPreview(null);
              payMessageIdRef.current = null;
              payWaitingRef.current = false;
              if (switchToAll && feedModeRef.current !== 'all') {
                replaceInFlightRef.current = true;
                paginationGeneration.current += 1;
                loadingMoreRef.current = false;
                refreshGeneration.current += 1;
                nextCursorRef.current = null;
                setNextCursor(null);
                setNewPostsAvailable(false);
                feedModeRef.current = 'all';
                setFeedMode('all');
              } else if (switchToAll) {
                refreshMessagesRef.current();
              }
              return;
            }
          }
        } catch {
          // Keep waiting while the sheet is open; generic retry is the board load path.
        }
        if (generation !== payPollGeneration.current || signal.aborted) {
          return;
        }
        await new Promise((resolve) => {
          setTimeout(resolve, PAY_POLL_MS);
        });
        if (generation !== payPollGeneration.current || signal.aborted) {
          return;
        }
      }
    })();
  };

  const onPickFiles = (files: File[]): void => {
    /* v8 ignore next 3 -- ForumBoard skips onPickFiles when the FileList is empty */
    if (files.length === 0) {
      return;
    }
    const generation = pickGeneration.current + 1;
    pickGeneration.current = generation;
    setPreparing(true);
    // A new pick replaces the last pick's reason, so a repeated reason is announced again.
    setFormError((current) =>
      current === 'unsupported' ||
      current === 'tooLarge' ||
      current === 'tooMany' ||
      current === 'formatOrSize'
        ? null
        : current,
    );
    void (async () => {
      const videoFile = files.find(isForumVideoFile);
      try {
        if (videoFile !== undefined) {
          const result = await prepareForumVideo(videoFile);
          if (generation !== pickGeneration.current) {
            if (result.ok) {
              revokeObjectUrlIfPresent(result.video.previewUrl);
            }
            return;
          }
          if (!result.ok) {
            revokeObjectUrlIfPresent(videoDraftRef.current?.previewUrl);
            setVideoDraft(null);
            setFormError(result.error);
            return;
          }
          revokeObjectUrlIfPresent(videoDraftRef.current?.previewUrl);
          setPhotoDrafts([]);
          setVideoDraft(result.video);
          // A successful pick keeps a shop error; a failed pick's reason replaces it
          // in the single error slot, and the next post shows it again.
          setFormError((current) => (isShopComposerError(current) ? current : null));
          return;
        }

        revokeObjectUrlIfPresent(videoDraftRef.current?.previewUrl);
        setVideoDraft(null);
        const nextPhotos = photoDraftsRef.current.slice(0, 10);
        let nextError: ForumFormError = null;
        const remaining = 10 - nextPhotos.length;
        if (files.length > remaining) {
          nextError = 'tooMany';
        }
        for (const file of files.slice(0, Math.max(0, remaining))) {
          try {
            const result = await prepareForumPhoto(file);
            if (generation !== pickGeneration.current) {
              return;
            }
            if (result.ok) {
              nextPhotos.push(result.photo);
            } else if (nextError !== 'tooMany') {
              nextError = result.error;
            }
          } catch {
            if (generation !== pickGeneration.current) {
              return;
            }
            if (nextError !== 'tooMany') {
              nextError = 'unsupported';
            }
          }
        }
        /* v8 ignore next 3 -- generation already checked after each await in the stills loop */
        if (generation !== pickGeneration.current) {
          return;
        }
        setPhotoDrafts(nextPhotos);
        setFormError((current) => nextError ?? (isShopComposerError(current) ? current : null));
      } catch {
        if (generation === pickGeneration.current) {
          setFormError('unsupported');
        }
      } finally {
        if (generation === pickGeneration.current) {
          setPreparing(false);
        }
      }
    })();
  };

  const onRemovePhoto = (index: number): void => {
    setPhotoDrafts((current) => current.filter((_, photoIndex) => photoIndex !== index));
    setFormError((current) => (isShopComposerError(current) ? current : null));
  };

  const applyCreatedNote = (
    created: ForumMessage,
    pendingPhotos: ForumPhotoPayload[],
    pendingVideo: ForumVideoPayload | null,
  ): void => {
    /* v8 ignore next -- a created note is only applied for a signed-in post */
    if (session === null) return;
    composeFeePaidRef.current = false;
    decideFirstPostFree(false);
    if (feed === 'shops') {
      onShopsChanged?.();
    }
    optimisticMessages.current.set(created.id, created);
    setMessages((prev) => {
      if (prev === null) {
        return [created];
      }
      if (prev.some((message) => message.id === created.id)) {
        return prev;
      }
      return [created, ...prev];
    });
    if (created.sats === 0) {
      if (feedMode === 'unpaid' && feed !== 'shops') {
        const iso = new Date().toISOString();
        saveUnpaidSeenAt(iso);
        setUnpaidSeenAt(iso);
      }
      if (feedModeRef.current !== 'all') {
        replaceInFlightRef.current = true;
        paginationGeneration.current += 1;
        loadingMoreRef.current = false;
        refreshGeneration.current += 1;
        nextCursorRef.current = null;
        setNextCursor(null);
        setNewPostsAvailable(false);
        feedModeRef.current = 'all';
        setFeedMode('all');
      }
    }
    if (created.hasPhoto && pendingPhotos.length > 0) {
      setPhotoUrls((prev) => {
        const next = { ...prev };
        for (const [index, pendingPhoto] of pendingPhotos.entries()) {
          const key = `${created.id}:${index}`;
          if (next[key] === undefined) {
            next[key] = pendingPhoto.previewUrl;
          }
        }
        return next;
      });
    }
    if (created.hasVideo && pendingVideo !== null) {
      if (videoUrlsRef.current[created.id] !== undefined) {
        revokeObjectUrlIfPresent(pendingVideo.previewUrl);
      } else {
        setVideoUrls((prev) => {
          /* v8 ignore start -- race if the same id was filled while posting */
          if (prev[created.id] !== undefined) {
            return prev;
          }
          /* v8 ignore stop */
          return { ...prev, [created.id]: pendingVideo.previewUrl };
        });
      }
    } else if (pendingVideo !== null) {
      revokeObjectUrlIfPresent(pendingVideo.previewUrl);
    }
    setDraft('');
    setAskDraft('');
    setComposeIntent('post');
    setAskStep(1);
    setAskCadence('once');
    setAskObligation('donation');
    setPlaceDraft(null);
    setShopUsername('@');
    pendingComposeShopUsernameRef.current = null;
    setShopResetToken((token) => token + 1);
    setPhotoDrafts([]);
    setVideoDraft(null);
    startPayablePoll(session);
    writerRef.current?.onClose();
  };

  const createNote = (
    trimmed: string,
    pendingPhotos: ForumPhotoPayload[],
    pendingVideo: ForumVideoPayload | null,
    askGoal:
      | {
          goalCurrency: ForumGoalCurrency;
          goalAmount: string;
          goalRepayable?: true;
          goalTermDays?: number;
        }
      | undefined,
    pendingPlace: ForumPlacePin | null,
    sessionToken: string,
  ): Promise<ForumMessage> => {
    const placeFields = pendingPlace !== null ? { place: pendingPlace } : {};
    const shopHandle = composeShopUsername(feed, shopUsername);
    const shopAccount = shopHandle === null ? {} : { shopUsername: shopHandle };
    return pendingVideo !== null
      ? postMessageVideo(sessionToken, {
          text: trimmed,
          video: pendingVideo.file,
          poster: pendingVideo.poster,
          ...(askGoal !== undefined ? askGoal : {}),
          ...placeFields,
          ...shopAccount,
        })
      : postMessage(sessionToken, {
          text: trimmed,
          ...(pendingPhotos.length === 0
            ? {}
            : {
                photos: pendingPhotos.map(({ contentType, data, takenAt }) => ({
                  contentType,
                  data,
                  ...(takenAt === undefined ? {} : { takenAt }),
                })),
              }),
          ...(askGoal !== undefined ? askGoal : {}),
          ...placeFields,
          ...shopAccount,
        });
  };

  const showCreatedNote = (
    created: ForumMessage,
    pendingPhotos: ForumPhotoPayload[],
    pendingVideo: ForumVideoPayload | null,
    sessionToken: string,
  ): void => {
    applyCreatedNote(created, pendingPhotos, pendingVideo);
    pendingPostRef.current = null;
    const current = useAuthStore.getState();
    if (current.session !== sessionToken || current.account === null) {
      return;
    }
    setAccount({ ...current.account, hasPosted: true });
  };

  const runNotePost = async (
    trimmed: string,
    pendingPhotos: ForumPhotoPayload[],
    pendingVideo: ForumVideoPayload | null,
    isRetry: boolean,
    askGoal:
      | {
          goalCurrency: ForumGoalCurrency;
          goalAmount: string;
          goalRepayable?: true;
          goalTermDays?: number;
        }
      | undefined,
    pendingPlace: ForumPlacePin | null,
  ): Promise<void> => {
    /* v8 ignore next -- the composer is hidden without a session */
    if (session === null) return;
    setPosting(true);
    setFormError(null);
    if (feed !== 'shops' && isShopNote(trimmed)) {
      setFormError('shopElsewhere');
      notePostInFlightRef.current = false;
      setPosting(false);
      return;
    }
    if (feed === 'shops') {
      const nameProblem =
        pendingPlace === null ? null : shopNameProblem(pendingPlace.label, pendingPlace.address);
      if (!shopPlaceComplete(pendingPlace)) {
        setFormError(nameProblem === null ? 'shopAddress' : SHOP_NAME_FORM_ERROR[nameProblem]);
        notePostInFlightRef.current = false;
        setPosting(false);
        return;
      }
      const descriptionProblem = shopDescriptionProblem(trimmed, pendingPlace.label);
      if (descriptionProblem !== null) {
        setFormError(
          descriptionProblem === 'controls' ? 'shopDescriptionControls' : 'shopDescription',
        );
        notePostInFlightRef.current = false;
        setPosting(false);
        return;
      }
      if (shopUsernameProblem(shopUsername) !== null) {
        setFormError('usernameInvalid');
        notePostInFlightRef.current = false;
        setPosting(false);
        return;
      }
      const handle = composeShopUsername(feed, shopUsername);
      if (handle === null) {
        setFormError('usernameRequired');
        notePostInFlightRef.current = false;
        setPosting(false);
        return;
      }
      try {
        const verdict = await lookupAccountByUsername(session, handle);
        if (verdict === 'missing') {
          setFormError('usernameMissing');
          notePostInFlightRef.current = false;
          setPosting(false);
          return;
        }
      } catch {
        // A failed lookup does not block; the posting API validates it.
      }
    }
    let awaitingPay = false;
    try {
      if (
        account !== null &&
        !roleAtLeast(account.role, 'verified') &&
        !composeFeePaidRef.current
      ) {
        const target = await fetchComposeTarget(session);
        decideFirstPostFree(target.firstPostFree);
        if (target.firstPostFree) {
          try {
            const created = await createNote(
              trimmed,
              pendingPhotos,
              pendingVideo,
              askGoal,
              pendingPlace,
              session,
            );
            showCreatedNote(created, pendingPhotos, pendingVideo, session);
            return;
          } catch (err) {
            if (!(err instanceof PostFeeRequiredError)) {
              throw err;
            }
            decideFirstPostFree(false);
          }
        }
        const hasMedia = pendingPhotos.length > 0 || pendingVideo !== null;
        const shopHandle = composeShopUsername(feed, shopUsername);
        const postAfterPay =
          hasMedia || askGoal !== undefined || pendingPlace !== null || shopHandle !== null;
        pendingComposePlaceRef.current = pendingPlace;
        pendingComposeShopUsernameRef.current = shopHandle;
        const invoice = await postMessageInvoice(
          session,
          target.messageId,
          1,
          postAfterPay ? undefined : trimmed,
          shownFiatForSats(1, rateDayRef.current),
        );
        setPayMessageId(target.messageId);
        setPayError(null);
        setPayInvoice({
          messageId: target.messageId,
          pr: invoice.pr,
          amountSats: invoice.amountSats,
          sparkInvoice: invoice.sparkInvoice,
          postsOnPay: true,
        });
        setPayHost('composer');
        pendingComposeTextRef.current = trimmed;
        pendingComposePhotosRef.current = pendingPhotos;
        pendingComposeVideoRef.current = pendingVideo;
        pendingComposeGoalRef.current = askGoal;
        startPayPoll(
          target.messageId,
          target.sats,
          askGoal === undefined,
          null,
          postAfterPay,
          false,
          undefined,
          true,
        );
        pendingPostRef.current = null;
        setDraft('');
        if (!hasMedia) {
          setPhotoDrafts([]);
          setVideoDraft(null);
        }
        awaitingPay = true;
        return;
      }
      const created = await createNote(
        trimmed,
        pendingPhotos,
        pendingVideo,
        askGoal,
        pendingPlace,
        session,
      );
      showCreatedNote(created, pendingPhotos, pendingVideo, session);
    } catch (err) {
      if (err instanceof WalletRequiredError) {
        setOverlayRequirement('wallet');
        return;
      }
      if (err instanceof MissingRequirementsError) {
        if (!isRetry && openOverlayForMissing(err.missing)) {
          pendingPostRef.current = () => {
            startNotePost(trimmed, pendingPhotos, pendingVideo, true, askGoal, pendingPlace);
            return Promise.resolve();
          };
          return;
        }
        setFormError('request');
        return;
      }
      pendingComposePlaceRef.current = null;
      pendingComposeShopUsernameRef.current = null;
      const mediaProblem =
        err instanceof Error && feed === 'shops' ? apiMediaProblem(err.message) : null;
      if (mediaProblem !== null) {
        if (mediaProblem === 'formatOrSize') {
          rememberRejectedMedia();
        }
        setFormError(mediaProblem);
        return;
      }
      const shopProblem = composerShopError(err, feed === 'shops');
      if (shopProblem !== null) {
        setFormError(shopProblem);
        return;
      }
      setFormError(isRateLimitError(err) ? 'rateLimit' : 'request');
    } finally {
      if (!awaitingPay) {
        notePostInFlightRef.current = false;
        setPosting(false);
      }
    }
  };

  const startNotePost = (
    trimmed: string,
    pendingPhotos: ForumPhotoPayload[],
    pendingVideo: ForumVideoPayload | null,
    isRetry: boolean,
    askGoal:
      | {
          goalCurrency: ForumGoalCurrency;
          goalAmount: string;
          goalRepayable?: true;
          goalTermDays?: number;
        }
      | undefined,
    pendingPlace: ForumPlacePin | null,
  ): void => {
    if (notePostInFlightRef.current) return;
    notePostInFlightRef.current = true;
    void runNotePost(trimmed, pendingPhotos, pendingVideo, isRetry, askGoal, pendingPlace);
  };

  const onPost = (): void => {
    const trimmed = draft.trim();
    if (trimmed === '' && photoDrafts.length === 0 && videoDraft === null) {
      setFormError('empty');
      return;
    }
    const body = feed === 'shops' ? ensureShopHashtag(trimmed) : trimmed;
    if (body.length > FORUM_MESSAGE_MAX_LENGTH) {
      setFormError('tooLong');
      return;
    }
    let askGoal:
      | {
          goalCurrency: ForumGoalCurrency;
          goalAmount: string;
          goalRepayable?: true;
          goalTermDays?: number;
        }
      | undefined;
    if (feed !== 'shops' && composeIntent === 'ask') {
      const parsed = parseForumAskAmountInUnit(askDraft, askUnit.current, rateDay, fiat);
      /* v8 ignore next 4 -- step 1 Continue already requires a parseable amount */
      if (parsed === null) {
        setFormError('ask');
        return;
      }
      askGoal = {
        goalCurrency: askUnit.current === 'btc' ? 'BTC' : fiat,
        goalAmount: askDraft.trim(),
        ...(askObligation === 'credit' ? { goalRepayable: true as const } : {}),
        ...(askObligation === 'credit' && creditTermDays !== null
          ? { goalTermDays: creditTermDays }
          : {}),
      };
    }
    const missing = account?.missing ?? [];
    const pendingPlace = placeDraft;
    if (openOverlayForMissing(missing)) {
      const pendingPhotos = photoDrafts;
      const pendingVideo = videoDraft;
      pendingPostRef.current = () => {
        startNotePost(body, pendingPhotos, pendingVideo, true, askGoal, pendingPlace);
        return Promise.resolve();
      };
      return;
    }
    pickGeneration.current += 1;
    const pendingPhotos = photoDrafts;
    const pendingVideo = videoDraft;
    startNotePost(body, pendingPhotos, pendingVideo, false, askGoal, pendingPlace);
  };

  const onPaySubmit = (): void | Promise<ForumPayInvoice | null> => {
    /* v8 ignore next -- the pay sheet is not offered without a session */
    if (session === null) return;
    /* v8 ignore next 3 -- button is disabled when no sheet is open */
    if (payMessageId === null || payBusy) {
      return;
    }
    const listed =
      messages?.find((message) => message.id === payMessageId) ??
      replies?.find((message) => message.id === payMessageId);
    /* v8 ignore next 3 -- sheet only opens on a payable row */
    if (listed === undefined || listed.payable !== true) {
      return;
    }
    /* v8 ignore next 3 -- the pay sheet returns before this handler while its error is loading */
    if (payError === 'loading' && !rateSettled) {
      return;
    }
    const payProblem = payDraftProblem(payUnit, payDraft, rateDay, fiat, rateSettled);
    if (payProblem === 'quiet') {
      setPayError('loading');
      return;
    }
    if (payProblem === 'no-rate') {
      setPayError('noRate');
      return;
    }
    const sats = paySatsFromDraft(payDraft, payUnit, rateDay, fiat);
    // The fiat stored with the invoice uses the same rate as these sats, also on a retry.
    const payRate = rateDay;
    if (sats === 'invalid') {
      setPayError('amount');
      return;
    }
    const messageId = payMessageId;
    const baseline = listed.sats;
    const continuePay = (isRetry: boolean): Promise<ForumPayInvoice | null> => {
      const generation = payPollGeneration.current;
      setPayBusy(true);
      setPayError(null);
      return (async () => {
        let minted: ForumPayInvoice | null = null;
        try {
          const invoice = await postMessageInvoice(
            session,
            messageId,
            sats,
            undefined,
            shownFiatForSats(sats, payRate, typedFiatFigure(payUnit, payDraft, fiat)),
          );
          if (generation !== payPollGeneration.current) {
            return null;
          }
          minted = attachTypedFigure(
            {
              messageId,
              pr: invoice.pr,
              amountSats: invoice.amountSats,
              sparkInvoice: invoice.sparkInvoice,
            },
            payUnit,
            payDraft,
            fiat,
          );
          setPayInvoice(minted);
          setPayBusy(false);
          if (listed.parentId) {
            startPayPoll(messageId, baseline, false, null, false, false, listed.receivedSats ?? 0);
          } else {
            startPayPoll(messageId, baseline);
          }
        } catch (err) {
          if (generation !== payPollGeneration.current) {
            return null;
          }
          if (err instanceof CreditClosedError) {
            setPayError('creditClosed');
            return null;
          }
          if (err instanceof MissingRequirementsError) {
            if (!isRetry && openOverlayForMissing(err.missing)) {
              pendingPostRef.current = () => continuePay(true).then(() => undefined);
              return null;
            }
            setPayError('request');
            return null;
          }
          if (err instanceof NoteDeletedError) {
            setPayError('deleted');
            return null;
          }
          if (err instanceof WalletRequiredError) {
            setPayError(null);
            setOverlayRequirement('wallet');
            return null;
          }
          setPayError(
            isRateLimitError(err)
              ? 'rateLimit'
              : isAuthorWalletError(err)
                ? 'authorWallet'
                : 'request',
          );
        } finally {
          if (generation === payPollGeneration.current) {
            setPayBusy(false);
          }
        }
        return minted;
      })();
    };
    if (account !== null && openOverlayForMissing(account.missing)) {
      pendingPostRef.current = () => continuePay(true).then(() => undefined);
      return;
    }
    return continuePay(false);
  };

  const onModeChange = (next: ForumFeedMode): void => {
    if (next === feedMode) {
      return;
    }
    if (session === null) {
      returnToView(currentLoginHref(), router);
      return;
    }
    const listedParent =
      payMessageId !== null &&
      ((messages !== null &&
        visibleForumMessages(messages, next).some((message) => message.id === payMessageId)) ||
        (replies !== null && replies.some((message) => message.id === payMessageId)));
    if (payMessageId !== null && !listedParent && payHost !== 'composer') {
      clearPaySheet();
    }
    replaceInFlightRef.current = true;
    paginationGeneration.current += 1;
    loadingMoreRef.current = false;
    refreshGeneration.current += 1;
    nextCursorRef.current = null;
    setNextCursor(null);
    setNewPostsAvailable(false);
    feedModeRef.current = next;
    setFeedMode(next);
  };

  const onToggleExpand = (messageId: string): void => {
    if (replyPosting) {
      return;
    }
    if (
      replyPayPreview !== null &&
      /* v8 ignore next -- preview is only non-null while payHost is card */
      payHost === 'card' &&
      /* v8 ignore next -- preview is only non-null while payMessageId is set */
      payMessageId !== null
    ) {
      return;
    }
    if (
      payMessageId !== null &&
      replies !== null &&
      replies.some((row) => row.id === payMessageId)
    ) {
      clearPaySheet();
    }
    if (expandedId === messageId) {
      setExpandedId(null);
      setReplies(null);
      setReplyHearts([]);
      setRepliesError(false);
      setRepliesLoading(false);
      setReplyDraft('');
      setReplyAmountDraft('');
      setReplyFormError(null);
      return;
    }
    if (session !== null) {
      void markNotificationsReadForMessage(session, messageId).catch(() => undefined);
    }
    setExpandedId(messageId);
    setReplies(null);
    setReplyHearts([]);
    setRepliesLoading(true);
    setRepliesError(false);
    setReplyDraft('');
    setReplyAmountDraft('');
    setReplyFormError(null);
    setRepliesAttempt((n) => n + 1);
  };

  const applyCreatedReply = (
    created: ForumMessage,
    parentId: string,
    parentBaseline: number,
  ): void => {
    replyParentById.current.set(created.id, parentId);
    const stillParent = expandedIdRef.current === parentId;
    let alreadyListed = false;
    if (stillParent) {
      alreadyListed =
        repliesRef.current !== null &&
        repliesRef.current.some((message) => message.id === created.id);
      const wasEmpty = repliesRef.current === null;
      setRepliesError(false);
      setRepliesLoading(false);
      setReplies((prev) => {
        /* v8 ignore next 3 -- first successful post before fetch returns */
        if (prev === null) {
          return [created];
        }
        /* v8 ignore next 3 -- duplicate id already in the list */
        if (prev.some((message) => message.id === created.id)) {
          return prev;
        }
        return [...prev, created];
      });
      setReplyDraft('');
      /* v8 ignore next 3 -- first successful post before fetch returns */
      if (wasEmpty) {
        setRepliesAttempt((n) => n + 1);
      }
    }
    if (!alreadyListed) {
      /* v8 ignore next -- page-one merge seeds the parent id before any created reply */
      const prevLast = lastServerReplyCount.current.get(parentId) ?? 0;
      lastServerReplyCount.current.set(parentId, Math.max(prevLast, parentBaseline + 1));
      setMessages((prev) => {
        /* v8 ignore next 3 -- parent list not loaded */
        if (prev === null) {
          return prev;
        }
        return prev.map((message) =>
          message.id === parentId
            ? {
                ...message,
                replyCount: Math.max(message.replyCount, parentBaseline + 1),
              }
            : message,
        );
      });
    }
  };

  const runReplyPost = async (
    trimmed: string,
    parentId: string,
    parentBaseline: number,
    isRetry: boolean,
    ownNote = false,
  ): Promise<void> => {
    /* v8 ignore next -- reactions are not posted without a session */
    if (session === null) return;
    setReplyPosting(true);
    setReplyFormError(null);
    try {
      const created = await postMessage(session, { text: trimmed, inReplyTo: parentId });
      applyCreatedReply(created, parentId, parentBaseline);
      pendingPostRef.current = null;
      const current = useAuthStore.getState();
      if (current.session !== session || current.account === null) {
        return;
      }
      setAccount({ ...current.account, hasPosted: true });
    } catch (err) {
      if (err instanceof MissingRequirementsError) {
        if (!isRetry && openOverlayForMissing(err.missing)) {
          pendingPostRef.current = () =>
            runReplyPost(trimmed, parentId, parentBaseline, true, ownNote);
          return;
        }
        setReplyFormError('request');
        return;
      }
      if (isReplyPaymentError(err)) {
        // A reply on your own note is never paid; the api owes it unpaid.
        if (ownNote) {
          setReplyFormError('request');
          return;
        }
        await runComposePay(trimmed, parentId, 1, isRetry);
        return;
      }
      if (err instanceof NoteDeletedError) {
        /* v8 ignore next 3 -- reply error after the thread was closed */
        if (expandedIdRef.current === parentId) {
          setReplyFormError('deleted');
        }
        return;
      }
      /* v8 ignore next 3 -- reply error after the thread was closed */
      if (expandedIdRef.current === parentId) {
        setReplyFormError(isRateLimitError(err) ? 'rateLimit' : 'request');
      }
    } finally {
      setReplyPosting(false);
    }
  };

  const runPaidReply = async (
    trimmed: string,
    parentId: string,
    sats: number,
    baselineSats: number,
    isRetry: boolean,
  ): Promise<void> => {
    /* v8 ignore next -- a paid reaction starts only for a signed-in session */
    if (session === null) return;
    setReplyPosting(true);
    setReplyFormError(null);
    const generation = payPollGeneration.current;
    try {
      const invoice =
        trimmed === ''
          ? await postMessageInvoice(
              session,
              parentId,
              sats,
              undefined,
              shownFiatForSats(
                sats,
                replyRateRef.current,
                typedFiatFigure(replyUnit, replyAmountDraft, fiat),
              ),
            )
          : await postMessageInvoice(
              session,
              parentId,
              sats,
              trimmed,
              shownFiatForSats(
                sats,
                replyRateRef.current,
                typedFiatFigure(replyUnit, replyAmountDraft, fiat),
              ),
            );
      if (generation !== payPollGeneration.current) {
        return;
      }
      setPayMessageId(parentId);
      setPayError(null);
      setPayInvoice(
        attachTypedFigure(
          {
            messageId: parentId,
            pr: invoice.pr,
            amountSats: invoice.amountSats,
            sparkInvoice: invoice.sparkInvoice,
          },
          replyUnit,
          replyAmountDraft,
          fiat,
        ),
      );
      setPayHost('card');
      setReplyPayPreview(trimmed);
      pendingPostRef.current = null;
      setReplyPosting(false);
      startPayPoll(parentId, baselineSats, false, null, false, true);
    } catch (err) {
      if (generation !== payPollGeneration.current) {
        return;
      }
      if (err instanceof CreditClosedError) {
        setPayMessageId(parentId);
        setPayHost('card');
        setPayError('creditClosed');
        return;
      }
      if (err instanceof WalletRequiredError) {
        setOverlayRequirement('wallet');
        return;
      }
      if (err instanceof MissingRequirementsError) {
        if (!isRetry && openOverlayForMissing(err.missing)) {
          pendingPostRef.current = () => runPaidReply(trimmed, parentId, sats, baselineSats, true);
          return;
        }
        setReplyFormError('request');
        return;
      }
      if (err instanceof NoteDeletedError) {
        /* v8 ignore next 3 -- reply error after the thread was closed */
        if (expandedIdRef.current === parentId) {
          setReplyFormError('deleted');
        }
        return;
      }
      if (expandedIdRef.current === parentId) {
        // The invoice left only after the draft fit the stored limit, so an api
        // length rejection is the same failure as any other post error.
        setReplyFormError(
          isRateLimitError(err)
            ? 'rateLimit'
            : isAuthorWalletError(err)
              ? 'authorWallet'
              : 'request',
        );
      }
    } finally {
      setReplyPosting(false);
    }
  };

  const runComposePay = async (
    trimmed: string,
    parentId: string,
    sats: number,
    isRetry: boolean,
  ): Promise<void> => {
    /* v8 ignore next -- compose pay starts only for a signed-in session */
    if (session === null) return;
    const composeOverhead = `inReplyTo:${parentId}\n`.length;
    if (trimmed.length + composeOverhead > FORUM_MESSAGE_MAX_LENGTH) {
      setReplyFormError('tooLong');
      return;
    }
    setReplyPosting(true);
    setReplyFormError(null);
    const generation = payPollGeneration.current;
    let awaitingPay = false;
    try {
      const target = await fetchComposeTarget(session);
      const invoice = await postMessageInvoice(
        session,
        target.messageId,
        sats,
        `inReplyTo:${parentId}\n${trimmed}`,
        // The 1-sat posting fee is not the typed reply. Store only the spot.
        shownFiatForSats(sats, replyRateRef.current),
      );
      /* v8 ignore next 3 -- pay sheet closed while the compose invoice was minting */
      if (generation !== payPollGeneration.current) {
        return;
      }
      setPayMessageId(target.messageId);
      setPayError(null);
      setPayInvoice({
        messageId: target.messageId,
        pr: invoice.pr,
        amountSats: invoice.amountSats,
        sparkInvoice: invoice.sparkInvoice,
        postsOnPay: true,
      });
      setPayHost('composer');
      setReplyDraft('');
      setReplyAmountDraft('');
      pendingPostRef.current = null;
      pendingComposeTextRef.current = trimmed;
      startPayPoll(target.messageId, target.sats, false, parentId);
      awaitingPay = true;
    } catch (err) {
      /* v8 ignore start -- pay sheet closed while the compose invoice failed */
      if (generation !== payPollGeneration.current) {
        return;
      }
      /* v8 ignore stop */
      if (err instanceof WalletRequiredError) {
        setOverlayRequirement('wallet');
        return;
      }
      if (err instanceof MissingRequirementsError) {
        if (!isRetry && openOverlayForMissing(err.missing)) {
          pendingPostRef.current = () => runComposePay(trimmed, parentId, sats, true);
          return;
        }
        setReplyFormError('request');
        return;
      }
      if (expandedIdRef.current === parentId) {
        setReplyFormError(isRateLimitError(err) ? 'rateLimit' : 'request');
      }
    } finally {
      if (!awaitingPay) {
        setReplyPosting(false);
      }
    }
  };

  const onReplyPost = (): void => {
    /* v8 ignore next 3 -- reply composer only mounts when expanded */
    if (expandedId === null || replyPosting || repliesLoading || repliesError || replies === null) {
      return;
    }
    if (replyFormError === 'loading' && !rateSettled) {
      return;
    }
    const trimmed = replyDraft.trim();
    const parsed = replySatsFromDraft(replyAmountDraft, replyUnit, rateDay, fiat);
    replyRateRef.current = rateDay;
    const parentId = expandedId;
    const parentRow = messagesRef.current?.find((message) => message.id === parentId);
    /* v8 ignore next 2 -- expanded parent is always in the loaded list */
    const parentBaseline = parentRow === undefined ? 0 : parentRow.replyCount;
    const parentSats = parentRow === undefined ? 0 : parentRow.sats;
    const parentAccountId = parentRow?.accountId;
    const own = isOwnNote(account?.id, parentAccountId);
    const exempt = isReplyPaymentExempt(account, parentAccountId);
    const authorUnknown = parentAccountId === undefined;
    const blocked = parentRow !== undefined && authorCannotReceive(parentRow, account?.id);
    if (
      replyTextIsTooLong(
        replyDraft,
        parentId,
        exempt,
        parsed === 'empty' && !exempt && !authorUnknown,
      )
    ) {
      setReplyFormError('tooLong');
      return;
    }
    const replyProblem = replyDraftProblem(replyUnit, replyAmountDraft, rateDay, fiat, rateSettled);
    // A fiat amount with no settled rate is not "at least 1 sat".
    if (replyProblem === 'quiet') {
      setReplyFormError('loading');
      return;
    }
    if (replyProblem === 'no-rate') {
      return;
    }
    const continueReply = (isRetry: boolean): Promise<void> => {
      // Your own note shows no amount field: the reply is posted without a payment.
      if (own) {
        if (trimmed === '') {
          setReplyFormError('empty');
          return Promise.resolve();
        }
        return runReplyPost(trimmed, parentId, parentBaseline, isRetry, true);
      }
      // The author cannot receive yet: the amount field is disabled, so the
      // reply never invoices a gift to the author.
      if (blocked) {
        if (trimmed === '') {
          setReplyFormError('empty');
          return Promise.resolve();
        }
        return exempt
          ? runReplyPost(trimmed, parentId, parentBaseline, isRetry)
          : runComposePay(trimmed, parentId, 1, isRetry);
      }
      if (parsed === 'invalid') {
        setReplyFormError('amount');
        return Promise.resolve();
      }
      if (trimmed === '' && parsed === 'empty') {
        return runPaidReply(trimmed, parentId, DEFAULT_FORUM_PAY_SATS, parentSats, isRetry);
      }
      if (parsed === 'empty') {
        if (exempt || authorUnknown) {
          return runReplyPost(trimmed, parentId, parentBaseline, isRetry);
        }
        return runComposePay(trimmed, parentId, 1, isRetry);
      }
      return runPaidReply(trimmed, parentId, parsed, parentSats, isRetry);
    };
    const missing = account?.missing ?? [];
    if (openOverlayForMissing(missing)) {
      pendingPostRef.current = () => continueReply(true);
      return;
    }
    void continueReply(false);
  };

  const onOverlaySatisfied = (): void => {
    const current = useAuthStore.getState().account;
    /* v8 ignore next 4 -- overlay onSatisfied is not invoked after the account vanishes */
    if (current === null) {
      setOverlayRequirement(null);
      return;
    }
    const still = nextPostRequirement(current.missing);
    if (still !== null) {
      setOverlayRequirement(still);
      return;
    }
    setOverlayRequirement(null);
    const pending = pendingPostRef.current;
    /* v8 ignore next 3 -- overlay cannot satisfy without a queued post */
    if (pending === null) {
      return;
    }
    void pending();
  };

  const replyParentAccountId =
    expandedId === null
      ? undefined
      : messages?.find((message) => message.id === expandedId)?.accountId;
  const replyExempt = isReplyPaymentExempt(account, replyParentAccountId);
  const replyParsed = replySatsFromDraft(replyAmountDraft, replyUnit, rateDay, fiat);
  const replyTextTooLong = replyTextIsTooLong(
    replyDraft,
    expandedId,
    replyExempt,
    replyParsed === 'empty' && !replyExempt && replyParentAccountId !== undefined,
  );
  const replyAmountProblem = replyDraftProblem(
    replyUnit,
    replyAmountDraft,
    rateDay,
    fiat,
    rateSettled,
  );
  // A stored loading submit stays until the rate request finishes. A settled
  // missing rate is the amount flag, not a reply-form code.
  const shownReplyFormError: ForumReplyFormError =
    replyFormError !== 'loading'
      ? replyFormError
      : rateSettled
        ? replyAmountProblem === 'invalid'
          ? 'amount'
          : null
        : 'loading';
  const livePayProblem = payDraftProblem(payUnit, payDraft, rateDay, fiat, rateSettled);
  const shownPayError = shownPaySheetError(
    payError,
    livePayProblem,
    'amount',
    'noRate',
    rateSettled,
  );
  const shopSuffixLen = `\n\n#${SHOP_HASHTAG}`.length; // 14
  const composerMaxLength =
    feed === 'shops' && !isShopNote(draft)
      ? FORUM_MESSAGE_MAX_LENGTH - shopSuffixLen
      : FORUM_MESSAGE_MAX_LENGTH;
  const listed = listedNotes(messages);

  return (
    <>
      {overlayRequirement !== null ? (
        <RequirementsOverlay
          requirement={overlayRequirement}
          onDismiss={() => {
            setOverlayRequirement(null);
            pendingPostRef.current = null;
          }}
          onSatisfied={onOverlaySatisfied}
        />
      ) : null}
      <PaySheetFailed failed={payPostFailed}>
        <ForumBoard
          readOnly={session === null}
          messages={listed}
          {...(feed === 'shops' ? { emptyKey: 'shops.empty' as const } : {})}
          {...(feed === 'shops' ? { modeSelector: false as const } : {})}
          {...(feed === 'shops' ? { allowAsk: false as const } : {})}
          {...(feed === 'shops' ? { composerMaxLength } : {})}
          {...(writer === undefined ? {} : { writer })}
          {...(feed === 'shops'
            ? {
                shopComposer: true as const,
                shopUsername,
                onShopUsernameChange: (value: string) => {
                  setShopUsername(value);
                  // The username step is reachable only once the place and text are valid, so an
                  // error left here belongs to the username or the last request, unless it is about
                  // photos that are still attached.
                  setFormError((current) => (isAttachedPhotoError(current) ? current : null));
                },
                shopResetToken,
                shopRejectedMedia: rejectedMedia,
              }
            : {})}
          {...(feed === 'shops'
            ? {
                shopPlaceEdit: true as const,
                onShopPlaceUpdated: (messageId: string, place: ForumPlacePin | null) => {
                  onShopsChanged?.();
                  setMessages((prev) =>
                    prev!.map((row) => {
                      if (row.id !== messageId) {
                        return row;
                      }
                      if (place === null) {
                        const next = { ...row };
                        delete next.place;
                        return next;
                      }
                      return { ...row, place };
                    }),
                  );
                },
                shopAccountEdit: true as const,
                onShopAccountUpdated: (
                  messageId: string,
                  shopAccount: { id: string; username: string; name: string } | null,
                ) => {
                  setMessages((prev) =>
                    prev!.map((row) => {
                      if (row.id !== messageId) {
                        return row;
                      }
                      if (shopAccount === null) {
                        const next = { ...row };
                        delete next.shopAccount;
                        return next;
                      }
                      return { ...row, shopAccount };
                    }),
                  );
                },
              }
            : {})}
          newPostsAvailable={newPostsAvailable}
          onShowNewPosts={showNewPosts}
          moderatorAppointedAvailable={moderatorAppointedId !== null}
          onShowModeratorAppointed={showModeratorAppointed}
          {...(account !== null && roleAtLeast(account.role, 'moderator')
            ? {
                shopNoteEdit: true as const,
                ...(onShopsChanged !== undefined ? { onShopNoteSaved: onShopsChanged } : {}),
                onShopNoteUpdated: (updated: ForumMessage) => {
                  setPhotoUrls((prev) => {
                    const prefix = `${updated.id}:`;
                    let changed = false;
                    const next = { ...prev };
                    for (const [key, url] of Object.entries(next)) {
                      if (!key.startsWith(prefix)) {
                        continue;
                      }
                      URL.revokeObjectURL(url);
                      delete next[key];
                      changed = true;
                    }
                    return changed ? next : prev;
                  });
                  setPhotoVersions((prev) => ({ ...prev, [updated.id]: String(Date.now()) }));
                  setMessages((prev) =>
                    prev!.map((row) => {
                      if (row.id !== updated.id) {
                        return row;
                      }
                      const next = {
                        ...row,
                        text: updated.text,
                        hasPhoto: updated.hasPhoto,
                        photoCount: updated.photoCount,
                        hasVideo: updated.hasVideo,
                      };
                      if (updated.place === undefined) {
                        delete next.place;
                      } else {
                        next.place = updated.place;
                      }
                      if (updated.shopAccount === undefined) {
                        delete next.shopAccount;
                      } else {
                        next.shopAccount = updated.shopAccount;
                      }
                      return next;
                    }),
                  );
                },
              }
            : {})}
          {...(account !== null && roleAtLeast(account.role, 'moderator')
            ? {
                onDeleted: (messageId: string) => {
                  /* v8 ignore next 3 -- a second confirm for the same id is a remount race */
                  if (deletedIds.current.has(messageId)) {
                    return;
                  }
                  deletedIds.current.add(messageId);
                  const isListedPost =
                    messagesRef.current?.some((row) => row.id === messageId) === true;
                  if (!isListedPost) {
                    const parentId = replyParentById.current.get(messageId);
                    if (expandedIdRef.current === parentId) {
                      setReplies((prev) => {
                        /* v8 ignore next 3 -- replies are null only before the first fetch returns */
                        if (prev === null) {
                          return prev;
                        }
                        return prev.filter((row) => !deletedIds.current.has(row.id));
                      });
                    }
                    if (payMessageIdRef.current === messageId) {
                      clearPaySheet();
                    }
                    /* v8 ignore next 3 -- a reply delete without a remembered parent cannot decrement */
                    if (parentId === undefined) {
                      return;
                    }
                    /* v8 ignore next -- applySessionReplyCount seeds the parent id with 0 before any delete */
                    const prevHidden = hiddenReplyCounts.current.get(parentId) ?? 0;
                    hiddenReplyCounts.current.set(parentId, prevHidden + 1);
                    setMessages((prev) =>
                      prev!.map((row) => {
                        if (row.id !== parentId) {
                          return row;
                        }
                        return {
                          ...row,
                          replyCount: Math.max(0, row.replyCount - 1),
                        };
                      }),
                    );
                    return;
                  }
                  if (feed === 'shops') {
                    onShopsChanged?.();
                  }
                  setMessages((prev) => prev!.filter((row) => row.id !== messageId));
                  const wasExpanded = expandedIdRef.current === messageId;
                  if (wasExpanded) {
                    setExpandedId(null);
                    setReplies(null);
                  }
                  if (payMessageIdRef.current === messageId || wasExpanded) {
                    clearPaySheet();
                  }
                },
              }
            : {})}
          error={error}
          loading={loading}
          refreshing={refreshing}
          onRefresh={onRefresh}
          posting={posting || preparing}
          draft={draft}
          placeDraft={placeDraft}
          onPlaceDraftChange={(next) => {
            // The shop text must be longer than the name, so a new name may fix a text rejection.
            const nameChanged = (next?.label ?? '') !== (placeDraft?.label ?? '');
            setPlaceDraft(next);
            setFormError((current) =>
              current !== null &&
              isShopApiProblem(current) &&
              (shopProblemField(current) === 'place' ||
                (current === 'shopDescription' && nameChanged))
                ? null
                : current,
            );
          }}
          onDraftChange={(value) => {
            setDraft(value);
            setFormError((current) =>
              (current !== null &&
                isShopApiProblem(current) &&
                shopProblemField(current) !== 'text') ||
              isAttachedPhotoError(current)
                ? current
                : null,
            );
          }}
          askDraft={askDraft}
          askDraftUnit={askDraftUnit}
          onAskDraftUnit={setAskDraftUnit}
          onAskDraftChange={(value) => {
            setAskDraft(value);
            setFormError(null);
          }}
          composeIntent={composeIntent}
          onComposeIntentChange={(intent) => {
            setComposeIntent(intent);
            if (intent === 'ask') {
              setPlaceDraft(null);
              pendingComposePlaceRef.current = null;
            }
            if (intent === 'post') {
              setAskStep(1);
            }
            setFormError(null);
          }}
          askStep={askStep}
          onAskStepChange={setAskStep}
          askCadence={askCadence}
          onAskCadenceChange={setAskCadence}
          askObligation={askObligation}
          onAskObligationChange={setAskObligation}
          onCreditTermDays={setCreditTermDays}
          authorName={account?.name ?? ''}
          onPost={onPost}
          onRetry={() => {
            setAttempt((n) => n + 1);
          }}
          formError={formError}
          firstPostFree={firstPostFree}
          photoDrafts={photoDrafts}
          videoDraft={videoDraft}
          onPickFiles={onPickFiles}
          onRemovePhoto={onRemovePhoto}
          onClearPhoto={() => {
            revokeObjectUrlIfPresent(videoDraftRef.current?.previewUrl);
            pickGeneration.current += 1;
            setPhotoDrafts([]);
            setVideoDraft(null);
            setFormError((current) => (isShopComposerError(current) ? current : null));
          }}
          photoUrls={photoUrls}
          photoVersions={photoVersions}
          videoUrls={videoUrls}
          payMessageId={payMessageId}
          payHost={payHost}
          payDraft={payDraft}
          payBusy={payBusy}
          payWaiting={payWaiting}
          payError={shownPayError}
          payInvoice={payInvoice}
          replyPayPreview={replyPayPreview}
          onPayOpen={(messageId) => {
            bumpPayPollGeneration();
            setPayMessageId(messageId);
            setPayHost('card');
            setPayDraft('');
            setPayError(null);
            setPayInvoice(null);
            setReplyPayPreview(null);
            setPayWaiting(false);
            setPayBusy(false);
          }}
          viewerAccountId={account?.id ?? null}
          heartViewerId={account?.id ?? null}
          heartViewerSats={account === null ? null : accountHeartSats(account)}
          onHeartTip={onHeartTip}
          heartTipViews={heartTipViews}
          repayLink
          onPayUnitChange={setPayShownUnit}
          onReplyUnitChange={setReplyShownUnit}
          onPayDraftChange={(value) => {
            setPayDraft(value);
            setPayError((current) =>
              current === 'amount' || current === 'noRate' ? null : current,
            );
          }}
          onPaySubmit={onPaySubmit}
          onPayCancel={clearPaySheet}
          rateDay={rateDay}
          mode={feedMode}
          onModeChange={onModeChange}
          nearEndRef={nearEndRef}
          unpaidNewCount={
            feedMode === 'unpaid' || messages === null
              ? 0
              : unpaidNewCount(filterListed(messages), unpaidSeenAt)
          }
          lawsVisible={feed === 'shops' ? false : lawsVisible}
          onDismissLaws={onDismissLaws}
          expandedId={expandedId}
          onToggleExpand={onToggleExpand}
          replies={expandedId === null ? null : replies}
          replyHearts={expandedId === null ? [] : replyHearts}
          repliesLoading={expandedId !== null && repliesLoading}
          repliesError={expandedId !== null && repliesError}
          onRetryReplies={() => {
            setRepliesAttempt((n) => n + 1);
          }}
          replyDraft={replyDraft}
          onReplyDraftChange={(value) => {
            setReplyDraft(value);
            setReplyFormError((current) => (current === 'loading' ? current : null));
          }}
          replyAmountDraft={replyAmountDraft}
          onReplyAmountDraftChange={(value) => {
            setReplyAmountDraft(value);
            setReplyFormError((current) => (current === 'loading' ? current : null));
          }}
          onReplyPost={onReplyPost}
          replyPosting={replyPosting}
          replyFormError={shownReplyFormError}
          replyTextTooLong={replyTextTooLong}
          replyAmountNoRate={shownReplyFormError !== 'loading' && replyAmountProblem === 'no-rate'}
          replyAmountInvalid={shownReplyFormError !== 'loading' && replyAmountProblem === 'invalid'}
        />
      </PaySheetFailed>
    </>
  );
}

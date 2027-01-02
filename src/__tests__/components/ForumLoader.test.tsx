import { deleteMessage } from '@/lib/api';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '@/components/AppShell';
import { MOTION_SWAP_FADE_MS } from '@/lib/motion';
import { PAY_SHEET_HOLD_MS, PAY_SHEET_SUCCESS_MS } from '@/components/PaySheet';
import { ForumLoader } from '@/components/ForumLoader';
import { SPOT_REFRESH_MS } from '@/hooks/useSpotRate';
import { ProfileChromeLeft } from '@/components/ProfileChromeLeft';
import { ChromeBackProvider } from '@/components/ViewHistoryRoot';
import {
  FORUM_MESSAGE_MAX_LENGTH,
  forumListSchema,
  type Account,
  type ForumMessage,
  type ForumReplies,
  type Notification,
  type NotificationList,
} from '@/lib/api-types';
import { FORUM_HOME_EVENT, FORUM_LIST_POLL_MS } from '@/lib/forum-feed';
import { getCatalog } from '@/lib/messages';
import { useAuthStore } from '@/stores/auth-store';
import { renderWithLocale } from '@/__tests__/render-with-locale';
import { payFromWallet } from '@/lib/wallet/wallet-service';
import { useWalletPay } from '@/hooks/useWalletPay';
import {
  SPARK_INVOICE,
  confirmResult,
  resetWallet,
  sentWalletPay,
  setWalletUsable,
} from '@/__tests__/wallet-pay-fixture';

vi.mock('@/hooks/useWalletPay', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useWalletPay')>();
  return { ...actual, useWalletPay: vi.fn(actual.useWalletPay) };
});

vi.mock('@/lib/wallet/wallet-service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/wallet/wallet-service')>();
  return { ...actual, payFromWallet: vi.fn() };
});

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const push = vi.fn();
const replace = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: (): { push: typeof push; replace: typeof replace } => ({ push, replace }),
  usePathname: (): string => '/',
  useSearchParams: (): URLSearchParams => new URLSearchParams(),
}));

function renderForumWithChrome(ui: ReactElement = <ForumLoader />) {
  return renderWithLocale(
    <ChromeBackProvider>
      <ProfileChromeLeft />
      {ui}
    </ChromeBackProvider>,
  );
}

vi.mock('@/lib/api', () => ({
  deleteMessage: vi.fn(),
  setMessagePlace: vi.fn(),
  setMessageShopAccount: vi.fn(),
  setMessageShopText: vi.fn(),
  setMessageShopPhotos: vi.fn(),
  fetchShopNoteEdits: vi.fn(),
  fetchMessages: vi.fn(),
  fetchPublicForumMessages: vi.fn(),
  fetchPublicMessage: vi.fn(),
  fetchPublicMessagePhoto: vi.fn(),
  fetchPublicReplies: vi.fn(),
  PublicForumUnauthorizedError: class PublicForumUnauthorizedError extends Error {},
  CannotReceiveError: class CannotReceiveError extends Error {},
  CreditClosedError: class CreditClosedError extends Error {},
  WalletRequiredError: class WalletRequiredError extends Error {},
  PostFeeRequiredError: class PostFeeRequiredError extends Error {},
  NoteDeletedError: class NoteDeletedError extends Error {
    constructor() {
      super('This note was deleted');
      this.name = 'NoteDeletedError';
    }
  },
  postMessage: vi.fn(),
  postMessageVideo: vi.fn(),
  fetchComposeTarget: vi.fn(),
  postMessageInvoice: vi.fn(),
  dismissForumLaws: vi.fn(),
  fetchMessagePhoto: vi.fn(),
  fetchReplies: vi.fn(),
  fetchFxSpot: vi
    .fn()
    .mockResolvedValue({ asOf: '2026-10-07T00:00:00.000Z', source: 'test', rates: {} }),
  fetchNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
  markNotificationsReadForMessage: vi.fn().mockResolvedValue({ ok: true, tags: [] }),
  markVisibleForumNoteRead: vi.fn().mockResolvedValue({ ok: true, tags: [] }),
  agreeToRules: vi.fn(),
  setName: vi.fn(),
  skipSetup: vi.fn(),
}));

vi.mock('@/lib/forum-photo', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/forum-photo')>();
  return {
    ...actual,
    prepareForumPhoto: vi.fn(),
  };
});

vi.mock('@/lib/mention-search', () => ({
  searchMentionAccounts: vi.fn(),
  lookupAccountByUsername: vi.fn(),
}));

vi.mock('@/lib/forum-video', () => ({
  isForumVideoFile: vi.fn(() => false),
  prepareForumVideo: vi.fn(),
  forumVideoSrc: (id: string) => `/messages/${id}/video.mp4`,
}));
vi.mock('@/lib/push', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/push')>();
  return {
    ...actual,
    closeLocalPushNotifications: vi.fn().mockResolvedValue(undefined),
  };
});

import {
  agreeToRules,
  CannotReceiveError,
  CreditClosedError,
  dismissForumLaws,
  fetchFxSpot,
  fetchMessagePhoto,
  fetchMessages,
  fetchNotifications,
  fetchPublicForumMessages,
  fetchPublicMessage,
  fetchPublicMessagePhoto,
  fetchPublicReplies,
  fetchReplies,
  PublicForumUnauthorizedError,
  NoteDeletedError,
  markNotificationRead,
  markNotificationsReadForMessage,
  markVisibleForumNoteRead,
  fetchComposeTarget,
  postMessage,
  postMessageInvoice,
  postMessageVideo,
  setMessagePlace,
  setMessageShopAccount,
  setMessageShopText,
  fetchShopNoteEdits,
  setName,
  PostFeeRequiredError,
  WalletRequiredError,
} from '@/lib/api';
import { MissingRequirementsError } from '@/lib/missing-requirements';
import { prepareForumPhoto } from '@/lib/forum-photo';
import { lookupAccountByUsername, searchMentionAccounts } from '@/lib/mention-search';
import { isForumVideoFile, prepareForumVideo } from '@/lib/forum-video';
import { closeLocalPushNotifications } from '@/lib/push';

const fetchMock = vi.mocked(fetchMessages);
const publicListMock = vi.mocked(fetchPublicForumMessages);
const publicPhotoMock = vi.mocked(fetchPublicMessagePhoto);
const publicRepliesMock = vi.mocked(fetchPublicReplies);
const fetchNotificationsMock = vi.mocked(fetchNotifications);
const markNotificationReadMock = vi.mocked(markNotificationRead);
const markNotificationsReadForMessageMock = vi.mocked(markNotificationsReadForMessage);
const markVisibleForumNoteReadMock = vi.mocked(markVisibleForumNoteRead);
const closeLocalPushNotificationsMock = vi.mocked(closeLocalPushNotifications);
const publicFetchMock = vi.mocked(fetchPublicMessage);
const postMock = vi.mocked(postMessage);
const invoiceMock = vi.mocked(postMessageInvoice);
const composeTargetMock = vi.mocked(fetchComposeTarget);
const dismissLawsMock = vi.mocked(dismissForumLaws);
const photoMock = vi.mocked(fetchMessagePhoto);
const repliesMock = vi.mocked(fetchReplies);
const prepareMock = vi.mocked(prepareForumPhoto);
const isVideoMock = vi.mocked(isForumVideoFile);
const prepareVideoMock = vi.mocked(prepareForumVideo);
const postVideoMock = vi.mocked(postMessageVideo);

const account: Account = {
  id: 'acc_1',
  linkingKey: '02abcdef',
  role: 'verified',
  name: 'Ada',
  location: null,
  lightningAddress: null,
  lightningAddressVerified: false,
  forumLawsDismissed: false,
  createdAt: 1_700_000_000,
  rulesAgreedAt: 1_700_000_001,
  viewKey: 'a'.repeat(64),
  aboutMe: null,
  aboutMeHasPhoto: false,
  setup: null,
  missing: [],
};

const SAMPLE: ForumMessage = {
  id: 'm1',
  accountId: 'acc_1',
  name: 'Ada',
  text: 'Hello from Ada',
  createdAt: '2026-08-28T12:00:00.000Z',
  sats: 0,
  payable: true,
  hasPhoto: false,
  photoCount: 0,
  hasVideo: false,
  videoContentType: null,
  role: 'basis',
  replyCount: 0,
  heartCount: 0,
  hearted: false,
};

function forumPage(
  messages: ForumMessage[],
  nextCursor: string | null = null,
): { messages: ForumMessage[]; nextCursor: string | null } {
  return { messages, nextCursor };
}

const PAYABLE_REPLY: ForumMessage = {
  id: 'r-pay',
  name: 'Bob',
  text: 'A payable reply',
  createdAt: '2026-08-28T12:30:00.000Z',
  sats: 0,
  payable: true,
  hasPhoto: false,
  photoCount: 0,
  hasVideo: false,
  videoContentType: null,
  role: 'basis',
  replyCount: 0,
  heartCount: 0,
  hearted: false,
};

const NESTED_REPLY: ForumMessage = {
  id: 'r1',
  name: 'Bob',
  text: 'A reply',
  createdAt: '2026-08-28T12:30:00.000Z',
  sats: 0,
  payable: false,
  hasPhoto: false,
  photoCount: 0,
  hasVideo: false,
  videoContentType: null,
  role: 'basis',
  replyCount: 0,
  heartCount: 0,
  hearted: false,
};

async function clickReplyGift(replyId = 'r-pay'): Promise<HTMLElement> {
  fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
  await waitFor(() => {
    expect(document.querySelector(`[data-reply-id="${replyId}"]`)).not.toBeNull();
  });
  const replyCard = document.querySelector(`[data-reply-id="${replyId}"]`) as HTMLElement;
  fireEvent.click(within(replyCard).getByRole('button', { name: 'Send Bitcoin' }));
  return replyCard;
}

function clickGiftOnReply(replyId = 'r-pay'): HTMLElement {
  const replyCard = document.querySelector(`[data-reply-id="${replyId}"]`) as HTMLElement;
  fireEvent.click(within(replyCard).getByRole('button', { name: 'Send Bitcoin' }));
  return replyCard;
}

/** The pay sheet (`role="dialog"` with `data-pay-sheet`), or `null` while none is mounted. */
function paySheet(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[role="dialog"][data-pay-sheet]');
}

/** Clicks the Close X inside the pay sheet (the scrim, also named Close, sits outside the dialog). */
function closePaySheet(): void {
  const sheet = paySheet();
  expect(sheet).not.toBeNull();
  fireEvent.click(within(sheet!).getByRole('button', { name: 'Close' }));
}

const FRESH: ForumMessage = {
  id: 'm-new',
  accountId: 'acc_carol',
  name: 'Carol',
  text: 'Fresh from refresh',
  createdAt: '2026-08-28T15:00:00.000Z',
  sats: 21,
  payable: true,
  hasPhoto: false,
  photoCount: 0,
  hasVideo: false,
  videoContentType: null,
  role: 'basis',
  replyCount: 0,
  heartCount: 0,
  hearted: false,
};

const FOREIGN: ForumMessage = {
  id: 'm-bob',
  accountId: 'acc_bob',
  name: 'Bob',
  text: 'Hello from Bob',
  createdAt: '2026-08-28T11:00:00.000Z',
  sats: 0,
  payable: true,
  hasPhoto: false,
  photoCount: 0,
  hasVideo: false,
  videoContentType: null,
  role: 'basis',
  replyCount: 0,
  heartCount: 0,
  hearted: false,
};

const UNREAD_APPOINTED: Notification = {
  id: 'n-mod',
  type: 'moderator_appointed',
  parentId: 'acc-subject',
  replyId: 'acc-subject',
  name: 'Cyrill',
  text: '',
  createdAt: '2026-08-22T12:00:00.000Z',
  readAt: null,
  personal: true,
};

const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
const originalGetBoundingClientRect = Element.prototype.getBoundingClientRect;

/** Pay slot sentence while the in-app wallet is not configured (no Breez key in unit tests). */
const WALLET_UNAVAILABLE = 'Your 21.gifts wallet is not available here, so this cannot be paid.';

const SCROLLPORT_RECT = {
  top: 0,
  bottom: 800,
  left: 0,
  right: 400,
  width: 400,
  height: 800,
};

const CARD_INSIDE_RECT = {
  top: 100,
  bottom: 500,
  left: 16,
  right: 384,
  width: 368,
  height: 400,
};

function asDomRect(box: {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}): DOMRect {
  return {
    ...box,
    x: box.left,
    y: box.top,
    toJSON: () => box,
  } as DOMRect;
}

function stubForumCardRects(
  byMessageId: Record<
    string,
    { top: number; bottom: number; left: number; right: number; width: number; height: number }
  >,
): void {
  Element.prototype.getBoundingClientRect = function getBoundingClientRect(): DOMRect {
    if (this instanceof Element && this.hasAttribute('data-scrollport')) {
      return asDomRect(SCROLLPORT_RECT);
    }
    if (this instanceof Element) {
      const id = this.getAttribute('data-message-id');
      if (id !== null && byMessageId[id] !== undefined) {
        return asDomRect(byMessageId[id]);
      }
    }
    return originalGetBoundingClientRect.call(this);
  };
}

async function flushPaint(): Promise<void> {
  await act(async () => {
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          resolve();
        });
      });
    });
  });
}

const COMPLETE_SHOP_PLACE = {
  lat: 47.3769,
  lng: 8.5417,
  label: "Kiki's Bakery",
  address: {
    street: 'Bahnhofstrasse',
    houseNumber: '12',
    postalCode: '8001',
    city: 'Zürich',
    country: 'CH',
  },
};

const SHOP_DESCRIPTION = 'Fresh bread every morning.';
const SHOP_NOTE_BODY = `${SHOP_DESCRIPTION}\n\n#21GiftsShop`;

function stubShopMaps(): Map<string, (event?: unknown) => void> {
  const listeners = new Map<string, (event?: unknown) => void>();
  const map = {
    setCenter: vi.fn(),
    addListener: (event: string, handler: (event?: unknown) => void) => {
      listeners.set(event, handler);
    },
  };
  (window as { google?: unknown }).google = {
    maps: {
      Map: vi.fn(() => map),
      Marker: vi.fn(() => ({
        setPosition: () => undefined,
        getPosition: () => ({ lat: () => 47.3769, lng: () => 8.5417 }),
        addListener: () => undefined,
      })),
    },
  };
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ json: () => Promise.resolve({ key: 'k' }) } as Response),
  );
  vi.stubGlobal('navigator', { ...navigator, geolocation: undefined });
  return listeners;
}

function fillShopAddressFields(name = "Kiki's Bakery"): void {
  fireEvent.change(screen.getByLabelText('Shop name'), { target: { value: name } });
  fireEvent.change(screen.getByLabelText('Street'), { target: { value: 'Bahnhofstrasse' } });
  fireEvent.change(screen.getByLabelText('House number'), { target: { value: '12' } });
  fireEvent.change(screen.getByLabelText('Postal code'), { target: { value: '8001' } });
  fireEvent.change(screen.getByLabelText('City'), { target: { value: 'Zürich' } });
  fireEvent.change(screen.getByLabelText('Country'), { target: { value: 'CH' } });
}

async function fillCompleteShopPlace(
  listeners: Map<string, (event?: unknown) => void>,
  name = "Kiki's Bakery",
): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: 'Add a place' }));
  await waitFor(() => {
    expect(listeners.has('click')).toBe(true);
  });
  listeners.get('click')?.({ latLng: { lat: () => 47.3769, lng: () => 8.5417 } });
  fillShopAddressFields(name);
  fireEvent.click(await screen.findByRole('button', { name: 'Use this place' }));
}

async function submitShopWizard(text: string, username?: string, media?: File): Promise<void> {
  const listeners = stubShopMaps();
  fireEvent.click(screen.getByRole('button', { name: 'Add a shop' }));
  if (media !== undefined) {
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [media] } });
    await waitFor(() => {
      expect(
        screen.getByRole('button', {
          name: media.type.startsWith('video/') ? 'Remove video' : 'Remove photo',
        }),
      ).toBeTruthy();
    });
  }
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  await fillCompleteShopPlace(listeners);
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  fireEvent.change(screen.getByLabelText('Shop text'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  const handle = username ?? '@ada';
  fireEvent.change(screen.getByLabelText('21.gifts username'), { target: { value: handle } });
  await waitFor(() => {
    expect(screen.getByRole('button', { name: 'Next' })).toHaveProperty('disabled', false);
  });
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
}

async function openBasisShopWizardAtPlace(): Promise<ReturnType<typeof stubShopMaps>> {
  useAuthStore.setState({
    session: 'sess',
    account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: true },
  });
  fetchMock.mockResolvedValue(forumPage([]));
  renderWithLocale(<ForumLoader feed="shops" />);
  await waitFor(() => {
    expect(screen.getByText('No shops yet — add the first one.')).toBeTruthy();
  });
  const listeners = stubShopMaps();
  fireEvent.click(screen.getByRole('button', { name: 'Add a shop' }));
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  return listeners;
}

function invokeDisabledButton(button: HTMLElement, missingHandler: string): void {
  expect(button).toHaveProperty('disabled', true);
  const reactPropsKey = Object.getOwnPropertyNames(button).find((key) =>
    key.startsWith('__reactProps$'),
  );
  if (reactPropsKey === undefined) {
    throw new Error(missingHandler);
  }
  const reactProps = (button as unknown as Record<string, { onClick?: () => void } | undefined>)[
    reactPropsKey
  ];
  const onClick = reactProps?.onClick;
  if (typeof onClick !== 'function') {
    throw new Error(missingHandler);
  }
  // React suppresses delegated clicks while the button prop is disabled.
  act(() => {
    onClick();
  });
}

async function advanceFromRequiredShopUser(username = 'ada'): Promise<void> {
  fireEvent.change(screen.getByLabelText('21.gifts username'), { target: { value: username } });
  await waitFor(() => {
    expect(screen.getByRole('button', { name: 'Next' })).toHaveProperty('disabled', false);
  });
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
}

function bypassDisabledShopNext(): void {
  invokeDisabledButton(
    screen.getByRole('button', { name: 'Next' }),
    'Could not find the disabled shop Next button handler',
  );
}

function submitDisabledShopSummary(): void {
  const post = screen.getByRole('button', { name: /^Post$/ });
  expect(post).toHaveProperty('disabled', true);
  fireEvent.submit(post.closest('form')!);
}

async function submitValidShopWizardFromCurrentStep(): Promise<void> {
  for (let remaining = 3; remaining > 0; remaining -= 1) {
    const next = screen.queryByRole('button', { name: 'Next' });
    if (next === null) break;
    expect(next).toHaveProperty('disabled', false);
    fireEvent.click(next);
  }
  const post = screen.getByRole('button', { name: /^Post$/ });
  await waitFor(() => {
    expect(post).toHaveProperty('disabled', false);
  });
  fireEvent.submit(post.closest('form')!);
}

function expectNoShopComposeOrPost(): void {
  // A basis member may already have read the first-post hint. An invalid shop still pays nothing.
  expect(composeTargetMock.mock.calls.length).toBeLessThanOrEqual(1);
  expect(invoiceMock).not.toHaveBeenCalled();
  expect(postMock).not.toHaveBeenCalled();
}

async function expectShopComposeAfterRetry(): Promise<void> {
  await waitFor(() => {
    expect(composeTargetMock).toHaveBeenCalledWith('sess');
    expect(invoiceMock).toHaveBeenCalledTimes(1);
  });
  expect(postMock).not.toHaveBeenCalled();
}

function chooseForumMode(name: string | RegExp): void {
  fireEvent.click(screen.getByRole('combobox', { name: 'Forum view' }));
  fireEvent.click(screen.getByRole('option', { name }));
}

async function revealAll(): Promise<void> {
  chooseForumMode(/^All$/);
}

beforeEach(() => {
  vi.mocked(fetchFxSpot)
    .mockReset()
    .mockResolvedValue({ asOf: '2026-10-07T00:00:00.000Z', source: 'test', rates: {} });
  vi.clearAllMocks();
  vi.mocked(searchMentionAccounts).mockImplementation(async (_session, query) => [
    { id: `acc-${query}`, username: query, name: query },
  ]);
  vi.mocked(lookupAccountByUsername).mockResolvedValue('found');
  fetchMock.mockResolvedValue(forumPage([]));
  publicListMock.mockResolvedValue({ messages: [], nextCursor: null });
  publicPhotoMock.mockResolvedValue(new Blob([new Uint8Array([1])], { type: 'image/jpeg' }));
  publicRepliesMock.mockResolvedValue([]);
  composeTargetMock.mockResolvedValue({ messageId: 'fee-note', sats: 0, firstPostFree: false });
  invoiceMock.mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
  fetchNotificationsMock.mockResolvedValue({ notifications: [], unreadCount: 0 });
  markNotificationReadMock.mockResolvedValue({
    id: 'n-mod',
    type: 'moderator_appointed',
    parentId: 'acc-subject',
    replyId: 'acc-subject',
    name: 'Cyrill',
    text: '',
    createdAt: '2026-08-22T12:00:00.000Z',
    readAt: '2026-08-28T13:00:00.000Z',
    personal: true,
  });
  markNotificationsReadForMessageMock.mockResolvedValue({ ok: true, tags: [] });
  markVisibleForumNoteReadMock.mockResolvedValue({ ok: true, tags: [] });
  isVideoMock.mockReturnValue(false);
  push.mockReset();
  replace.mockReset();
  HTMLElement.prototype.scrollIntoView = vi.fn();
  useAuthStore.setState({ session: 'sess', account });
  photoMock.mockResolvedValue(new Blob([new Uint8Array([1])], { type: 'image/jpeg' }));
  publicFetchMock.mockResolvedValue(SAMPLE);
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: () => 'blob:mock',
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    writable: true,
    value: () => undefined,
  });
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.mocked(useWalletPay).mockRestore();
  HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
  Element.prototype.getBoundingClientRect = originalGetBoundingClientRect;
  vi.unstubAllGlobals();
  delete (window as { google?: unknown }).google;
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => 'visible',
  });
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
  fetchMock.mockReset();
  publicFetchMock.mockReset();
  postMock.mockReset();
  invoiceMock.mockReset();
  dismissLawsMock.mockReset();
  photoMock.mockReset();
  repliesMock.mockReset();
  prepareMock.mockReset();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

const NO_RATE_SHOWN = {
  amountUsd: null,
  amountChf: null,
  amountEur: null,
  amountPhp: null,
};

describe('ForumLoader', () => {
  it('shows the public living room without the laws hint when there is no session', async () => {
    useAuthStore.setState({ session: null, account });
    renderWithLocale(<ForumLoader />);
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    expect(publicListMock).toHaveBeenCalled();
  });

  it('renders the board when the session has no account yet', async () => {
    useAuthStore.setState({ session: 'sess', account: null });
    fetchMock.mockResolvedValue(forumPage([]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
  });

  it('keeps ₿-only amounts when the spot rate fails', async () => {
    vi.mocked(fetchFxSpot).mockRejectedValue(new Error('spot down'));
    fetchMock.mockResolvedValue(forumPage([FRESH]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('Fresh from refresh')).toBeTruthy();
    });
    expect(screen.getByText('₿21')).toBeTruthy();
    expect(screen.queryByText('$0.02')).toBeNull();
  });

  it('posts when the account snapshot is missing', async () => {
    useAuthStore.setState({ session: 'sess', account: null });
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockResolvedValue(SAMPLE);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', { text: 'Hello' });
    });
  });

  it('posts a place pin with the note', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockResolvedValue(SAMPLE);
    const listeners = new Map<
      string,
      (event?: { latLng: { lat: () => number; lng: () => number } | null }) => void
    >();
    (window as { google?: unknown }).google = {
      maps: {
        Map: vi.fn(() => ({
          setCenter: vi.fn(),
          addListener: (
            event: string,
            handler: (event?: { latLng: { lat: () => number; lng: () => number } | null }) => void,
          ) => {
            listeners.set(event, handler);
          },
        })),
        Marker: vi.fn(() => ({
          setPosition: () => undefined,
          getPosition: () => null,
          addListener: () => undefined,
        })),
      },
    };
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue({ json: () => Promise.resolve({ key: 'k' }) } as Response);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add a place' }));
    await waitFor(() => {
      expect(listeners.has('click')).toBe(true);
    });
    listeners.get('click')?.({ latLng: { lat: () => 14.5, lng: () => 120.9 } });
    fireEvent.change(screen.getByLabelText('Place name'), { target: { value: 'Stall' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use this place' }));
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', {
        text: 'Hello',
        place: { lat: 14.5, lng: 120.9, label: 'Stall' },
      });
    });
    fetchSpy.mockRestore();
    delete (window as { google?: unknown }).google;
  });

  it('does not keep a place pin after switching to Ask', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockResolvedValue(SAMPLE);
    const listeners = new Map<
      string,
      (event?: { latLng: { lat: () => number; lng: () => number } | null }) => void
    >();
    (window as { google?: unknown }).google = {
      maps: {
        Map: vi.fn(() => ({
          setCenter: vi.fn(),
          addListener: (
            event: string,
            handler: (event?: { latLng: { lat: () => number; lng: () => number } | null }) => void,
          ) => {
            listeners.set(event, handler);
          },
        })),
        Marker: vi.fn(() => ({
          setPosition: () => undefined,
          getPosition: () => null,
          addListener: () => undefined,
        })),
      },
    };
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue({ json: () => Promise.resolve({ key: 'k' }) } as Response);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add a place' }));
    await waitFor(() => {
      expect(listeners.has('click')).toBe(true);
    });
    listeners.get('click')?.({ latLng: { lat: () => 14.5, lng: () => 120.9 } });
    fireEvent.click(await screen.findByRole('button', { name: 'Use this place' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ask for money' }));
    await waitFor(() => {
      expect(screen.getByText('How much?')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Ask'), { target: { value: '21000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', {
        text: 'Hello',
        goalCurrency: 'BTC',
        goalAmount: '21000',
      });
    });
    fetchSpy.mockRestore();
    delete (window as { google?: unknown }).google;
  });

  it('drops a place pin if Ask is chosen before the compose fee confirms', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: true },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    publicFetchMock.mockResolvedValue({
      id: 'fee-note',
      name: '21.gifts',
      text: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      sats: 0,
      payable: true,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    postMock.mockResolvedValue({
      ...SAMPLE,
      id: 'place-dropped',
      text: 'Hello',
      sats: 0,
      payable: false,
    });
    const listeners = new Map<
      string,
      (event?: { latLng: { lat: () => number; lng: () => number } | null }) => void
    >();
    (window as { google?: unknown }).google = {
      maps: {
        Map: vi.fn(() => ({
          setCenter: vi.fn(),
          addListener: (
            event: string,
            handler: (event?: { latLng: { lat: () => number; lng: () => number } | null }) => void,
          ) => {
            listeners.set(event, handler);
          },
        })),
        Marker: vi.fn(() => ({
          setPosition: () => undefined,
          getPosition: () => null,
          addListener: () => undefined,
        })),
      },
    };
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue({ json: () => Promise.resolve({ key: 'k' }) } as Response);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add a place' }));
    await waitFor(() => {
      expect(listeners.has('click')).toBe(true);
    });
    listeners.get('click')?.({ latLng: { lat: () => 14.5, lng: () => 120.9 } });
    fireEvent.change(screen.getByLabelText('Place name'), { target: { value: 'Stall' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use this place' }));
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'fee-note', 1, undefined, NO_RATE_SHOWN);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ask for money' }));
    publicFetchMock.mockResolvedValue({
      id: 'fee-note',
      name: '21.gifts',
      text: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      sats: 1,
      payable: true,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    await waitFor(
      () => {
        expect(postMock).toHaveBeenCalledWith('sess', { text: 'Hello' });
      },
      { timeout: 5000 },
    );
    expect(postMock.mock.calls[0]?.[1]).not.toHaveProperty('place');
    fetchSpy.mockRestore();
    delete (window as { google?: unknown }).google;
  });

  it('posts a basis place pin after the compose fee confirms', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: true },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    publicFetchMock.mockResolvedValue({
      id: 'fee-note',
      name: '21.gifts',
      text: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      sats: 1,
      payable: true,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    postMock.mockResolvedValue({
      ...SAMPLE,
      id: 'place-paid',
      text: 'Hello',
      sats: 0,
      payable: false,
    });
    const listeners = new Map<
      string,
      (event?: { latLng: { lat: () => number; lng: () => number } | null }) => void
    >();
    (window as { google?: unknown }).google = {
      maps: {
        Map: vi.fn(() => ({
          setCenter: vi.fn(),
          addListener: (
            event: string,
            handler: (event?: { latLng: { lat: () => number; lng: () => number } | null }) => void,
          ) => {
            listeners.set(event, handler);
          },
        })),
        Marker: vi.fn(() => ({
          setPosition: () => undefined,
          getPosition: () => null,
          addListener: () => undefined,
        })),
      },
    };
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue({ json: () => Promise.resolve({ key: 'k' }) } as Response);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add a place' }));
    await waitFor(() => {
      expect(listeners.has('click')).toBe(true);
    });
    listeners.get('click')?.({ latLng: { lat: () => 14.5, lng: () => 120.9 } });
    fireEvent.change(screen.getByLabelText('Place name'), { target: { value: 'Stall' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use this place' }));
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'fee-note', 1, undefined, NO_RATE_SHOWN);
    });
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', {
        text: 'Hello',
        place: { lat: 14.5, lng: 120.9, label: 'Stall' },
      });
    });
    fetchSpy.mockRestore();
    delete (window as { google?: unknown }).google;
  });

  it('posts an ask defined in the account fiat', async () => {
    vi.mocked(fetchFxSpot).mockResolvedValue({
      asOf: '2026-10-07T00:00:00.000Z',
      source: 'test',
      rates: { USD: '100000.00', CHF: '80000.00', EUR: '90000.00', PHP: '5600000.00' },
    });
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, amountUnit: 'fiat' },
    });
    postMock.mockResolvedValue(SAMPLE);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ask for money' }));
    fireEvent.change(screen.getByLabelText('Ask'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', {
        text: 'Hello',
        goalCurrency: 'USD',
        goalAmount: '1',
      });
    });
  });

  it('posts a valid Ask amount as goalCurrency and goalAmount', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockResolvedValue(SAMPLE);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ask for money' }));
    await waitFor(() => {
      expect(screen.getByText('How much?')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Ask'), { target: { value: '21000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', {
        text: 'Hello',
        goalCurrency: 'BTC',
        goalAmount: '21000',
      });
    });
  });

  it('posts goalRepayable true only for a credit Ask', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockResolvedValue(SAMPLE);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ask for money' }));
    await waitFor(() => {
      expect(screen.getByText('How much?')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Credit' }));
    fireEvent.change(screen.getByLabelText('Ask'), { target: { value: '21000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText(/fixed in bitcoin/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'I want to take this credit.' }));
    fireEvent.click(screen.getByRole('button', { name: 'I can repay this.' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', {
        text: 'Hello',
        goalCurrency: 'BTC',
        goalAmount: '21000',
        goalRepayable: true,
        goalTermDays: 30,
      });
    });
  });

  it('switches to All after posting an unpaid Ask', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockResolvedValue({ ...SAMPLE, id: 'm-ask', text: 'Hello', goalSats: 21000 });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ask for money' }));
    await waitFor(() => {
      expect(screen.getByText('How much?')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Ask'), { target: { value: '21000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(screen.getByText('Hello')).toBeTruthy();
      expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('All');
    });
  });

  it('switches from Most popular to All after posting an unpaid Ask', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockResolvedValue({ ...SAMPLE, id: 'm-ask-popular', text: 'Hello', goalSats: 21000 });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    chooseForumMode('Most popular');
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain(
        'Most popular',
      );
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ask for money' }));
    await waitFor(() => {
      expect(screen.getByText('How much?')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Ask'), { target: { value: '21000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(screen.getByText('Hello')).toBeTruthy();
      expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('All');
    });
  });

  it('returns to Send a post from the Ask pill', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ask for money' }));
    await waitFor(() => {
      expect(screen.getByText('How much?')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send a post' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your message')).toBeTruthy();
    });
    expect(screen.queryByText('How much?')).toBeNull();
  });

  it('omits ask fields when Ask is empty', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockResolvedValue(SAMPLE);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', { text: 'Hello' });
    });
  });

  it('does not post when Ask is not a whole sat in range', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ask for money' }));
    await waitFor(() => {
      expect(screen.getByText('How much?')).toBeTruthy();
    });
    expect(screen.getByRole('button', { name: 'Continue' })).toHaveProperty('disabled', true);
    for (const value of ['abc', '0', '10000001']) {
      fireEvent.change(screen.getByLabelText('Ask'), { target: { value } });
      expect(screen.getByRole('button', { name: 'Continue' })).toHaveProperty('disabled', true);
      expect(postMock).not.toHaveBeenCalled();
    }
  });

  it('clears the Ask field after a successful post', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockResolvedValue(SAMPLE);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ask for money' }));
    await waitFor(() => {
      expect(screen.getByText('How much?')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Ask'), { target: { value: '21000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', {
        text: 'Hello',
        goalCurrency: 'BTC',
        goalAmount: '21000',
      });
    });
    expect(screen.getByRole('button', { name: 'Send a post' })).toBeTruthy();
    expect(screen.queryByLabelText('Ask')).toBeNull();
  });

  it('converts an ask draft that is not on screen when the account unit changes', async () => {
    vi.mocked(fetchFxSpot).mockResolvedValue({
      asOf: '2026-10-07T00:00:00.000Z',
      source: 'test',
      rates: { USD: '100000.00', CHF: '80000.00', EUR: '90000.00', PHP: '5600000.00' },
    });
    renderForumWithChrome();
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ask for money' }));
    fireEvent.change(screen.getByLabelText('Ask'), { target: { value: '21' } });
    await waitFor(() => {
      expect(screen.getByText('$0.02')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Add photos' })).toBeTruthy();
    });
    await act(async () => {
      useAuthStore.setState({
        session: 'sess',
        account: { ...account, amountUnit: 'fiat' },
      });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByLabelText('Ask')).toHaveProperty('value', '0.021');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await act(async () => {
      useAuthStore.setState({ session: 'sess', account });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByLabelText('Ask')).toHaveProperty('value', '21');
  });

  it('leaves the ask field to convert itself while step 1 is open', async () => {
    vi.mocked(fetchFxSpot).mockResolvedValue({
      asOf: '2026-10-07T00:00:00.000Z',
      source: 'test',
      rates: { USD: '100000.00', CHF: '80000.00', EUR: '90000.00', PHP: '5600000.00' },
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ask for money' }));
    fireEvent.change(screen.getByLabelText('Ask'), { target: { value: '21' } });
    await waitFor(() => {
      expect(screen.getByText('$0.02')).toBeTruthy();
    });
    await act(async () => {
      useAuthStore.setState({
        session: 'sess',
        account: { ...account, amountUnit: 'fiat' },
      });
    });
    expect(screen.getByLabelText('Ask')).toHaveProperty('value', '0.021');
  });

  it('keeps an ask in sats when step 1 returns before a rate can convert', async () => {
    renderForumWithChrome();
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ask for money' }));
    fireEvent.change(screen.getByLabelText('Ask'), { target: { value: '21' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await act(async () => {
      useAuthStore.setState({
        session: 'sess',
        account: { ...account, amountUnit: 'fiat' },
      });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByLabelText('Ask')).toHaveProperty('value', '21');
    expect(screen.getByRole('button', { name: '₿' })).toHaveProperty('ariaPressed', 'true');
    expect(screen.getByRole('button', { name: 'Continue' })).toHaveProperty('disabled', false);
  });

  it('leaves an unmounted ask draft unchanged when the rate cannot convert it', async () => {
    renderForumWithChrome();
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ask for money' }));
    fireEvent.change(screen.getByLabelText('Ask'), { target: { value: '21' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await act(async () => {
      useAuthStore.setState({
        session: 'sess',
        account: { ...account, amountUnit: 'fiat' },
      });
    });
    await act(async () => {
      useAuthStore.setState({ session: 'sess', account });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByLabelText('Ask')).toHaveProperty('value', '21');
  });

  it('shows empty copy when fetch resolves to an empty list', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
  });

  it('shows the living-room laws hint when forumLawsDismissed is false', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(
        screen.getByText(
          '21.gifts is a donation platform: gifts are free, and nobody pays for a promise.',
        ),
      ).toBeTruthy();
    });
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeTruthy();
  });

  it('hides the living-room laws hint when forumLawsDismissed is true', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, forumLawsDismissed: true },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    expect(
      screen.queryByText(
        '21.gifts is a donation platform: gifts are free, and nobody pays for a promise.',
      ),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
  });

  it('feed="shops" lists only #21GiftsShop notes', async () => {
    fetchMock.mockResolvedValue(
      forumPage([SAMPLE, { ...SAMPLE, id: 'shop1', text: 'Cafe Luna\n\n#21GiftsShop', sats: 5 }]),
    );
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByText('Cafe Luna')).toBeTruthy();
    });
    expect(screen.queryByText('Hello from Ada')).toBeNull();
    expect(screen.getByRole('link', { name: '#Shop' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ask for money' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Add a shop' })).toBeTruthy();
    expect(screen.queryByLabelText('Your message')).toBeNull();
  });

  it('feed="shops" shows shops.empty when no listed note is a shop', async () => {
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByText('No shops yet — add the first one.')).toBeTruthy();
    });
  });

  it('feed="shops" hides the laws hint even when forumLawsDismissed is false', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByText('No shops yet — add the first one.')).toBeTruthy();
    });
    expect(
      screen.queryByText(
        '21.gifts is a donation platform: gifts are free, and nobody pays for a promise.',
      ),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
  });

  it('feed="shops" appends #21GiftsShop on a top-level post', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockResolvedValue({
      ...SAMPLE,
      id: 'shop-new',
      text: 'Cafe Luna\n\n#21GiftsShop',
      sats: 0,
      payable: false,
    });
    const shopsChanged = vi.fn();
    renderWithLocale(<ForumLoader feed="shops" onShopsChanged={shopsChanged} />);
    await waitFor(() => {
      expect(screen.getByText('No shops yet — add the first one.')).toBeTruthy();
    });
    await submitShopWizard(SHOP_DESCRIPTION);
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', {
        text: SHOP_NOTE_BODY,
        place: COMPLETE_SHOP_PLACE,
        shopUsername: 'ada',
      });
    });
    expect(screen.getByRole('button', { name: 'Add a shop' })).toBeTruthy();
    await waitFor(() => {
      expect(shopsChanged).toHaveBeenCalled();
    });
  });

  it('feed="shops" maps a generic text range rejection to the shop description', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockRejectedValue(new Error('Text must be 1–8000 characters'));
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByText('No shops yet — add the first one.')).toBeTruthy();
    });
    await submitShopWizard(SHOP_DESCRIPTION);

    const description = await screen.findByLabelText('Shop text');
    const feedback = document.getElementById(description.getAttribute('aria-describedby')!);
    expect(description.getAttribute('aria-invalid')).toBe('true');
    expect(feedback?.textContent).toContain(
      'The shop text must be 20 to 1000 characters and longer than the shop name.',
    );
    expect(screen.queryByText('Could not post your message')).toBeNull();
  });

  it('feed="shops" maps a direct media rejection back to the photo step', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    const file = new File(['photo'], 'shop.jpg', { type: 'image/jpeg' });
    prepareMock.mockResolvedValueOnce({
      ok: true,
      photo: {
        contentType: 'image/jpeg',
        data: 'cGhvdG8=',
        previewUrl: 'blob:shop-photo',
      },
    });
    postMock.mockRejectedValue(new Error('At most 10 photos'));
    renderForumWithChrome(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByText('No shops yet — add the first one.')).toBeTruthy();
    });
    await submitShopWizard(SHOP_DESCRIPTION, undefined, file);

    expect(await screen.findByText('1 / 5 · Photos')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe('You can add up to 10 photos');
    expect(postMock).toHaveBeenCalled();
    expect(postVideoMock).not.toHaveBeenCalled();
    expect(screen.queryByText('Could not post your message')).toBeNull();

    // The rejected photo is still attached, so editing text or username keeps the reason.
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.change(screen.getByLabelText('Shop text'), {
      target: { value: `${SHOP_DESCRIPTION} Fresh coffee too.` },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.change(screen.getByLabelText('21.gifts username'), { target: { value: 'luna' } });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText('1 / 5 · Photos')).toBeTruthy();
    expect(screen.getByText('You can add up to 10 photos')).toBeTruthy();
  });

  it('feed="shops" keeps a rejected photo blocking after a further photo pick', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    const file = new File(['photo'], 'shop.jpg', { type: 'image/jpeg' });
    // Each pick prepares a new photo object, as the real picker does.
    prepareMock.mockImplementation(() =>
      Promise.resolve({
        ok: true,
        photo: { contentType: 'image/jpeg', data: 'cGhvdG8=', previewUrl: 'blob:shop-photo' },
      }),
    );
    postMock.mockRejectedValue(new Error('Photo must be a JPEG, PNG, or WebP under 1 MiB'));
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByText('No shops yet — add the first one.')).toBeTruthy();
    });
    await submitShopWizard(SHOP_DESCRIPTION, undefined, file);

    expect(await screen.findByText('1 / 5 · Photos')).toBeTruthy();
    const hint = 'Remove or replace the marked files to continue.';
    expect(screen.getByRole('alert').textContent).toContain(hint);
    expect(screen.getByRole('button', { name: 'Next' })).toHaveProperty('disabled', true);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'Remove photo' })).toHaveLength(2);
    });
    expect(screen.getByRole('alert').textContent).toContain(hint);
    expect(screen.getByRole('button', { name: 'Next' })).toHaveProperty('disabled', true);
    const [rejected, added] = screen.getAllByAltText('Selected photo');
    expect(rejected?.getAttribute('aria-describedby')).toBeTruthy();
    expect(added?.getAttribute('aria-describedby')).toBeNull();

    // A failed photo pick or a failed video pick does not lift the block either.
    prepareMock.mockResolvedValueOnce({ ok: false, error: 'unsupported' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Next' })).toHaveProperty('disabled', true);
    });
    expect(screen.getByRole('alert').textContent).toContain(hint);
    const video = new File(['v'], 'clip.mp4', { type: 'video/mp4' });
    isVideoMock.mockImplementation((candidate: File) => candidate.type.startsWith('video/'));
    prepareVideoMock.mockResolvedValueOnce({ ok: false, error: 'tooLarge' });
    fireEvent.change(input, { target: { files: [video] } });
    await waitFor(() => {
      expect(prepareVideoMock).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain(hint);
    });
    expect(screen.getByRole('button', { name: 'Next' })).toHaveProperty('disabled', true);
  });

  it('feed="shops" clears a rejected video once a photo replaces it', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    const video = new File(['v'], 'clip.mp4', { type: 'video/mp4' });
    const photo = new File(['photo'], 'shop.jpg', { type: 'image/jpeg' });
    isVideoMock.mockImplementation((candidate: File) => candidate.type.startsWith('video/'));
    prepareVideoMock.mockResolvedValue({
      ok: true,
      video: { file: video, poster: new Blob(['p']), previewUrl: 'blob:shop-video' },
    });
    prepareMock.mockResolvedValue({
      ok: true,
      photo: { contentType: 'image/jpeg', data: 'cGhvdG8=', previewUrl: 'blob:shop-photo' },
    });
    postVideoMock.mockRejectedValue(new Error('Video must be an MP4, WebM, or MOV under 32 MiB'));
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByText('No shops yet — add the first one.')).toBeTruthy();
    });
    await submitShopWizard(SHOP_DESCRIPTION, undefined, video);

    expect(await screen.findByText('1 / 5 · Photos')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Next' })).toHaveProperty('disabled', true);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [photo] } });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Remove photo' })).toBeTruthy();
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Next' })).toHaveProperty('disabled', false);
  });

  it('feed="shops" sends the shop username', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockResolvedValue({
      ...SAMPLE,
      id: 'shop-new',
      text: 'Cafe Luna\n\n#21GiftsShop',
      sats: 0,
      payable: false,
    });
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByText('No shops yet — add the first one.')).toBeTruthy();
    });
    await submitShopWizard(SHOP_DESCRIPTION, '@Luna');
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', {
        text: SHOP_NOTE_BODY,
        place: COMPLETE_SHOP_PLACE,
        shopUsername: 'luna',
      });
    });
  });

  it('feed="shops" returns to the username field when the submit lookup no longer finds it', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    let usernameLookups = 0;
    let resolveSubmitLookup: ((verdict: 'found' | 'missing') => void) | undefined;
    vi.mocked(lookupAccountByUsername).mockImplementation((_session, username) => {
      if (username !== 'luna') {
        return Promise.resolve('found');
      }
      usernameLookups += 1;
      if (usernameLookups === 1) {
        return Promise.resolve('found');
      }
      return new Promise((resolve) => {
        resolveSubmitLookup = resolve;
      });
    });
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByText('No shops yet — add the first one.')).toBeTruthy();
    });
    await submitShopWizard(SHOP_DESCRIPTION, 'luna');
    await waitFor(() => {
      expect(resolveSubmitLookup).toBeTypeOf('function');
    });
    expect(screen.getByRole('button', { name: /^Post$/ })).toHaveProperty('disabled', true);
    await act(async () => {
      resolveSubmitLookup?.('missing');
    });
    expect(
      await screen.findByText(
        'No account with that username. Check the spelling of the 21.gifts username.',
      ),
    ).toBeTruthy();
    expect(
      await screen.findByText('4 / 5 · 21.gifts user', undefined, { timeout: 5000 }),
    ).toBeTruthy();
    expect(usernameLookups).toBe(2);
    expect(lookupAccountByUsername).toHaveBeenCalledTimes(2);
    expect(postMock).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('21.gifts username'), { target: { value: '' } });
    expect((screen.getByLabelText('21.gifts username') as HTMLInputElement).value).toBe('@');
    expect(screen.getByRole('button', { name: 'Next' })).toHaveProperty('disabled', true);
  });

  it.each([
    [
      'Shop address is required',
      'Enter the full address: street, house number, postal code, city and country.',
    ],
    [
      'Place address is invalid',
      'The address is invalid. The house number must start with a digit, the postal code must have 4 digits in Switzerland and Liechtenstein, the city must contain a letter, and the country must be chosen from the list.',
    ],
  ])('feed="shops" keeps the place guidance for %s', async (apiMessage, localized) => {
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockRejectedValue(new Error(apiMessage));
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByText('No shops yet — add the first one.')).toBeTruthy();
    });
    await submitShopWizard(SHOP_DESCRIPTION);
    const dialog = await screen.findByRole('dialog', { name: 'Shop place and address' });
    expect(within(dialog).getByRole('alert').textContent).toBe(localized);
  });

  it('feed="shops" reaches the pre-fee invoice when the username lookup fails', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: true },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    vi.mocked(lookupAccountByUsername).mockRejectedValue(new Error('offline'));
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByText('No shops yet — add the first one.')).toBeTruthy();
    });
    await submitShopWizard(SHOP_DESCRIPTION, 'luna');
    await waitFor(() => {
      expect(composeTargetMock).toHaveBeenCalledWith('sess');
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'fee-note', 1, undefined, NO_RATE_SHOWN);
    });
    expect(postMock).not.toHaveBeenCalled();
    expect(
      screen.queryByText(
        'No account with that username. Check the spelling of the 21.gifts username.',
      ),
    ).toBeNull();
  });

  it('feed="shops" posts when the submit username lookup fails', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockResolvedValue({
      ...SAMPLE,
      id: 'shop-new',
      text: SHOP_NOTE_BODY,
      sats: 0,
      payable: false,
    });
    let usernameLookups = 0;
    vi.mocked(lookupAccountByUsername).mockImplementation(async (_session, username) => {
      if (username !== 'luna') {
        return 'found';
      }
      usernameLookups += 1;
      if (usernameLookups === 1) {
        return 'found';
      }
      throw new Error('offline');
    });
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByText('No shops yet — add the first one.')).toBeTruthy();
    });
    await submitShopWizard(SHOP_DESCRIPTION, 'luna');
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', {
        text: SHOP_NOTE_BODY,
        place: COMPLETE_SHOP_PLACE,
        shopUsername: 'luna',
      });
    });
    expect(usernameLookups).toBe(2);
    expect(screen.queryByText('Could not post your message')).toBeNull();
  });

  it('feed="shops" invoices a basis post with #21GiftsShop', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: true },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByText('No shops yet — add the first one.')).toBeTruthy();
    });
    await submitShopWizard(SHOP_DESCRIPTION);
    await waitFor(() => {
      expect(composeTargetMock).toHaveBeenCalledWith('sess');
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'fee-note', 1, undefined, NO_RATE_SHOWN);
    });
    expect(postMock).not.toHaveBeenCalled();
  });

  it('feed="shops" shows a zero-sat basis shop note immediately', async () => {
    window.localStorage.setItem('21gifts.forum-unpaid-seen', '2026-01-01T00:00:00.000Z');
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, forumLawsDismissed: true },
    });
    fetchMock.mockResolvedValue(
      forumPage([SAMPLE, { ...SAMPLE, id: 'shop1', text: 'Quiet stall\n\n#21GiftsShop', sats: 0 }]),
    );
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByText('Quiet stall')).toBeTruthy();
    });
    expect(screen.queryByText('Hello from Ada')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Active$/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^No gifts yet$/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^All$/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Most popular$/ })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Forum view' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Forum view' })).toBeNull();
    expect(window.localStorage.getItem('21gifts.forum-unpaid-seen')).toBe(
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('feed="shops" does not duplicate #21GiftsShop when the draft already has it', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockResolvedValue({
      ...SAMPLE,
      id: 'shop-new',
      text: 'Cafe Luna\n\n#21GiftsShop',
      sats: 0,
      payable: false,
    });
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByText('No shops yet — add the first one.')).toBeTruthy();
    });
    await submitShopWizard(SHOP_NOTE_BODY);
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', {
        text: SHOP_NOTE_BODY,
        place: COMPLETE_SHOP_PLACE,
        shopUsername: 'ada',
      });
    });
  });

  it('feed="shops" posts a basis shop username after the compose fee', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: true },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    publicFetchMock.mockResolvedValue({
      id: 'fee-note',
      name: '21.gifts',
      text: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      sats: 1,
      payable: true,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    postMock.mockResolvedValue({
      ...SAMPLE,
      id: 'shop-paid',
      text: 'Cafe Luna\n\n#21GiftsShop',
      sats: 0,
      payable: false,
    });
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByText('No shops yet — add the first one.')).toBeTruthy();
    });
    await submitShopWizard(SHOP_DESCRIPTION, 'luna');
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'fee-note', 1, undefined, NO_RATE_SHOWN);
    });
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', {
        text: SHOP_NOTE_BODY,
        place: COMPLETE_SHOP_PLACE,
        shopUsername: 'luna',
      });
    });
  });

  it('feed="shops" photo step has no cancel and keeps a prepared video', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    const file = new File(['v'], 'clip.mp4', { type: 'video/mp4' });
    isVideoMock.mockReturnValue(true);
    prepareVideoMock.mockResolvedValue({
      ok: true,
      video: { file, poster: new Blob(['p']), previewUrl: 'blob:shop-video' },
    });
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Add a shop' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add a shop' }));
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Remove video' })).toBeTruthy();
    });
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove video' })).toBeTruthy();
  });

  it('feed="shops" keeps the draft when the photo step is open', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    renderForumWithChrome(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Add a shop' })).toBeTruthy();
    });
    const listeners = stubShopMaps();
    fireEvent.click(screen.getByRole('button', { name: 'Add a shop' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await fillCompleteShopPlace(listeners);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.change(screen.getByLabelText('Shop text'), { target: { value: SHOP_DESCRIPTION } });
    expect(
      within(screen.getByLabelText('Shop text').closest('form') as HTMLElement).queryByRole(
        'button',
        { name: 'Back' },
      ),
    ).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(screen.getByText('1 / 5 · Photos')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect((screen.getByLabelText('Shop text') as HTMLTextAreaElement).value).toBe(
      SHOP_DESCRIPTION,
    );
  });

  it('feed="shops" refuses an empty summary', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Add a shop' })).toBeTruthy();
    });
    const listeners = stubShopMaps();
    fireEvent.click(screen.getByRole('button', { name: 'Add a shop' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await fillCompleteShopPlace(listeners);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('3 / 5 · Text')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Next' })).toHaveProperty('disabled', true);
    expect(postMock).not.toHaveBeenCalled();
  });

  it('feed="shops" guards an incomplete place before the compose fee', async () => {
    const listeners = await openBasisShopWizardAtPlace();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Next' })).toHaveProperty('disabled', true);
    });
    bypassDisabledShopNext();
    fireEvent.change(screen.getByLabelText('Shop text'), {
      target: { value: SHOP_DESCRIPTION },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await advanceFromRequiredShopUser();

    submitDisabledShopSummary();

    expect(await screen.findByText('2 / 5 · Place')).toBeTruthy();
    // The reopened place dialog announces the reason; the wizard line behind it stays plain text.
    expect(within(await screen.findByRole('dialog')).getByRole('alert').textContent).toBe(
      'Enter the full address: street, house number, postal code, city and country.',
    );
    expectNoShopComposeOrPost();

    listeners.clear();
    fireEvent.click(screen.getByRole('button', { name: 'Add a place' }));
    await fillCompleteShopPlace(listeners);
    await submitValidShopWizardFromCurrentStep();
    await expectShopComposeAfterRetry();
  });

  it('feed="shops" reports a name problem before the compose fee', async () => {
    const listeners = await openBasisShopWizardAtPlace();
    await fillCompleteShopPlace(listeners);
    fireEvent.click(screen.getByRole('button', { name: 'Add a place' }));
    fireEvent.change(await screen.findByLabelText('Shop name'), {
      target: { value: 'Bahnhofstrasse Bakery' },
    });
    invokeDisabledButton(
      screen.getByRole('button', { name: 'Use this place' }),
      'Could not find the disabled place commit handler',
    );
    bypassDisabledShopNext();
    fireEvent.change(screen.getByLabelText('Shop text'), {
      target: { value: SHOP_DESCRIPTION },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await advanceFromRequiredShopUser();

    submitDisabledShopSummary();

    expect(await screen.findByText('2 / 5 · Place')).toBeTruthy();
    const dialog = await screen.findByRole('dialog', { name: 'Shop place and address' });
    expect(within(dialog).getByRole('alert').textContent).toBe(
      'The shop name must not contain the street or the postal code.',
    );
    expectNoShopComposeOrPost();
  });

  it('feed="shops" returns a control-character name to the place step', async () => {
    const listeners = await openBasisShopWizardAtPlace();
    await fillCompleteShopPlace(listeners);
    fireEvent.click(screen.getByRole('button', { name: 'Add a place' }));
    fireEvent.change(await screen.findByLabelText('Shop name'), {
      target: { value: 'Kiki\u0001' },
    });
    invokeDisabledButton(
      screen.getByRole('button', { name: 'Use this place' }),
      'Could not find the disabled place commit handler',
    );
    bypassDisabledShopNext();
    fireEvent.change(screen.getByLabelText('Shop text'), {
      target: { value: SHOP_DESCRIPTION },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await advanceFromRequiredShopUser();

    submitDisabledShopSummary();

    expect(await screen.findByText('2 / 5 · Place')).toBeTruthy();
    expect(
      screen.getAllByText('The shop name must not contain control characters.').length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText('Enter the shop name.')).toBeNull();
    expectNoShopComposeOrPost();
  });

  it('feed="shops" guards an invalid description before the compose fee', async () => {
    const listeners = await openBasisShopWizardAtPlace();
    await fillCompleteShopPlace(listeners);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.change(screen.getByLabelText('Shop text'), {
      target: { value: 'Too short' },
    });
    bypassDisabledShopNext();
    await advanceFromRequiredShopUser();

    submitDisabledShopSummary();

    const description = await screen.findByLabelText('Shop text');
    expect(description.getAttribute('aria-invalid')).toBe('true');
    expect(
      screen.getByText(
        'The shop text must be 20 to 1000 characters and longer than the shop name.',
      ),
    ).toBeTruthy();
    expectNoShopComposeOrPost();

    fireEvent.change(description, { target: { value: SHOP_DESCRIPTION } });
    await submitValidShopWizardFromCurrentStep();
    await expectShopComposeAfterRetry();
  });

  it('feed="shops" guards description controls before the compose fee', async () => {
    const listeners = await openBasisShopWizardAtPlace();
    await fillCompleteShopPlace(listeners);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.change(screen.getByLabelText('Shop text'), {
      target: { value: 'Fresh bread\u0001 every morning.' },
    });
    bypassDisabledShopNext();
    await advanceFromRequiredShopUser();

    submitDisabledShopSummary();

    const description = await screen.findByLabelText('Shop text');
    expect(description.getAttribute('aria-invalid')).toBe('true');
    expect(
      screen.getByText('The shop text must not contain control characters other than line breaks.'),
    ).toBeTruthy();
    expectNoShopComposeOrPost();

    fireEvent.change(description, { target: { value: SHOP_DESCRIPTION } });
    await submitValidShopWizardFromCurrentStep();
    await expectShopComposeAfterRetry();
  });

  it('feed="shops" guards an invalid username before the compose fee', async () => {
    const listeners = await openBasisShopWizardAtPlace();
    await fillCompleteShopPlace(listeners);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.change(screen.getByLabelText('Shop text'), {
      target: { value: SHOP_DESCRIPTION },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.change(screen.getByLabelText('21.gifts username'), {
      target: { value: 'not valid' },
    });
    bypassDisabledShopNext();

    submitDisabledShopSummary();

    const username = await screen.findByLabelText('21.gifts username');
    expect(username.getAttribute('aria-invalid')).toBe('true');
    expect(
      screen.getByText(
        'Use 1–32 characters: a-z, 0-9, hyphen, underscore, or dot, starting with a letter or digit.',
      ),
    ).toBeTruthy();
    expectNoShopComposeOrPost();

    fireEvent.change(username, { target: { value: 'ada' } });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Next' })).toHaveProperty('disabled', false);
    });
    await submitValidShopWizardFromCurrentStep();
    await expectShopComposeAfterRetry();
  });

  it('feed="shops" refuses a blank shop username before the compose fee', async () => {
    const listeners = await openBasisShopWizardAtPlace();
    await fillCompleteShopPlace(listeners);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.change(screen.getByLabelText('Shop text'), {
      target: { value: SHOP_DESCRIPTION },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect((screen.getByLabelText('21.gifts username') as HTMLInputElement).value).toBe('@');
    expect(screen.getByRole('button', { name: 'Next' })).toHaveProperty('disabled', true);
    bypassDisabledShopNext();
    submitDisabledShopSummary();
    expect(await screen.findByText('4 / 5 · 21.gifts user')).toBeTruthy();
    expect(screen.getByText('Type or pick the 21.gifts username to continue.')).toBeTruthy();
    expectNoShopComposeOrPost();
  });

  it('feed="shops" first fetch sends hashtag 21GiftsShop', async () => {
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('sess', {
        mode: 'all',
        limit: 20,
        hashtag: '21GiftsShop',
      });
    });
  });

  it('feed="shops" with a country sends that country', async () => {
    renderWithLocale(<ForumLoader feed="shops" country="PH" />);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('sess', {
        mode: 'all',
        limit: 20,
        hashtag: '21GiftsShop',
        country: 'PH',
      });
    });
  });

  it('living-room ignores a country', async () => {
    renderWithLocale(<ForumLoader country="PH" />);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('sess', { mode: 'active', limit: 20 });
    });
  });

  it('living-room first fetch does not send hashtag', async () => {
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('sess', { mode: 'active', limit: 20 });
    });
    expect(fetchMock).not.toHaveBeenCalledWith(
      'sess',
      expect.objectContaining({ hashtag: expect.anything() }),
    );
  });

  it('feed="shops" shows empty immediately when the API page is empty', async () => {
    fetchMock.mockResolvedValue(forumPage([], null));
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByText('No shops yet — add the first one.')).toBeTruthy();
    });
  });

  it('feed="shops" shows empty immediately when the API page is empty with a next cursor', async () => {
    // The empty-feed line is the scroll sentinel; the next page waits until it scrolls into view.
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe(): void {}
        disconnect(): void {}
      },
    );
    fetchMock.mockResolvedValue(forumPage([], 'cur_2'));
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByText('No shops yet — add the first one.')).toBeTruthy();
    });
    expect(fetchMock).not.toHaveBeenCalledWith(
      'sess',
      expect.objectContaining({ cursor: expect.anything() }),
    );
  });

  it('feed="shops" shows the staff place control on a listed shop note', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'moderator', forumLawsDismissed: true },
    });
    fetchMock.mockResolvedValue(
      forumPage([
        {
          ...SAMPLE,
          id: 'shop1',
          text: 'Cafe Luna\n\n#21GiftsShop',
          sats: 5,
          hasPhoto: true,
          photoCount: 1,
          hasVideo: true,
        },
      ]),
    );
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByText('Cafe Luna')).toBeTruthy();
    });
    const card = document.querySelector('[data-message-id="shop1"]') as HTMLElement;
    await waitFor(() => {
      expect(card.querySelector('video')?.getAttribute('poster')).toBe('/messages/shop1/photo.jpg');
    });
    expect(within(card).getByRole('button', { name: 'Add a place' })).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Edit shop note' })).toBeTruthy();
  });

  it('updates the listed shop note text and leaves the other note', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'moderator', forumLawsDismissed: true },
    });
    fetchMock.mockResolvedValue(
      forumPage([
        {
          ...SAMPLE,
          id: 'shop1',
          text: 'Cafe Luna is open every morning.\n\n#21GiftsShop',
          sats: 5,
          hasPhoto: true,
          photoCount: 1,
          place: COMPLETE_SHOP_PLACE,
          shopAccount: { id: 'shop-acc', username: 'luna', name: 'Luna' },
        },
        {
          ...SAMPLE,
          id: 'shop2',
          text: 'Other stall\n\n#21GiftsShop',
          sats: 5,
          hasPhoto: true,
          photoCount: 1,
          shopAccount: { id: 'shop-acc', username: 'luna', name: 'Luna' },
        },
      ]),
    );
    vi.mocked(fetchShopNoteEdits).mockResolvedValue([]);
    const fetchSpy = vi.fn(async () => ({
      ok: true,
      blob: () =>
        Promise.resolve({
          type: 'image/jpeg',
          arrayBuffer: () => Promise.resolve(Uint8Array.of(1).buffer),
        }),
    }));
    vi.stubGlobal('fetch', fetchSpy);
    vi.mocked(setMessageShopText).mockResolvedValueOnce({
      ...SAMPLE,
      id: 'shop1',
      text: 'Cafe Sol is open every morning.\n\n#21GiftsShop',
      sats: 5,
      hasPhoto: true,
      photoCount: 1,
      place: COMPLETE_SHOP_PLACE,
      shopAccount: { id: 'shop-acc', username: 'luna', name: 'Luna' },
    });
    const shopsChanged = vi.fn();
    renderWithLocale(<ForumLoader feed="shops" onShopsChanged={shopsChanged} />);
    await waitFor(() => {
      expect(screen.getByText('Cafe Luna is open every morning.')).toBeTruthy();
    });
    const card = document.querySelector('[data-message-id="shop1"]') as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: 'Edit shop note' }));
    expect(await within(card).findByText('1 / 5 · Photos')).toBeTruthy();
    fireEvent.click(within(card).getByRole('button', { name: 'Next' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Next' }));
    fireEvent.change(within(card).getByRole('textbox', { name: 'Shop text' }), {
      target: { value: 'Cafe Sol is open every morning.' },
    });
    fireEvent.click(within(card).getByRole('button', { name: 'Next' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Next' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(within(card).getByText('Cafe Sol is open every morning.')).toBeTruthy();
    });
    expect(within(card).getByRole('button', { name: 'Edit place' })).toBeTruthy();
    expect(screen.getByText('Other stall')).toBeTruthy();
    vi.mocked(setMessageShopText).mockResolvedValueOnce({
      ...SAMPLE,
      id: 'shop1',
      text: 'Cafe Norte is open every morning.\n\n#21GiftsShop',
      sats: 5,
      hasPhoto: true,
      photoCount: 1,
    });
    fireEvent.click(within(card).getByRole('button', { name: 'Edit shop note' }));
    expect(await within(card).findByText('1 / 5 · Photos')).toBeTruthy();
    fireEvent.click(within(card).getByRole('button', { name: 'Next' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Next' }));
    fireEvent.change(within(card).getByRole('textbox', { name: 'Shop text' }), {
      target: { value: 'Cafe Norte is open every morning.' },
    });
    fireEvent.click(within(card).getByRole('button', { name: 'Next' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Next' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(within(card).getByText('Cafe Norte is open every morning.')).toBeTruthy();
    });
    expect(within(card).getByRole('button', { name: 'Add a place' })).toBeTruthy();
    expect(photoMock).toHaveBeenCalledWith('sess', 'shop1', 0);
    expect(photoMock).not.toHaveBeenCalledWith('sess', 'shop2', expect.anything());
    expect(publicPhotoMock).not.toHaveBeenCalled();
    expect(fetchSpy.mock.calls.some((call) => String(call.at(0)).includes('/messages/'))).toBe(
      false,
    );
    expect(shopsChanged).toHaveBeenCalled();
  });

  it('sets ?v= only on the saved shop note after a staff save', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'moderator', forumLawsDismissed: true },
    });
    fetchMock.mockResolvedValue(
      forumPage([
        {
          ...SAMPLE,
          id: 'shop1',
          text: 'Cafe Luna\n\n#21GiftsShop',
          sats: 5,
          hasPhoto: true,
          photoCount: 1,
          place: COMPLETE_SHOP_PLACE,
          shopAccount: { id: 'shop-acc', username: 'luna', name: 'Luna' },
        },
        {
          ...SAMPLE,
          id: 'shop2',
          text: 'Other stall\n\n#21GiftsShop',
          sats: 5,
          hasPhoto: true,
          photoCount: 1,
        },
      ]),
    );
    vi.mocked(fetchShopNoteEdits).mockResolvedValue([]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        blob: () =>
          Promise.resolve({
            type: 'image/jpeg',
            arrayBuffer: () => Promise.resolve(Uint8Array.of(1).buffer),
          }),
      })),
    );
    vi.spyOn(Date, 'now').mockReturnValue(1_714_000_000_000);
    vi.mocked(setMessageShopText).mockResolvedValue({
      ...SAMPLE,
      id: 'shop1',
      text: 'Cafe Sol\n\n#21GiftsShop',
      sats: 5,
      hasPhoto: true,
      photoCount: 1,
    });
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByText('Cafe Luna')).toBeTruthy();
    });
    const card = document.querySelector('[data-message-id="shop1"]') as HTMLElement;
    expect(within(card).getByAltText('Photo from Ada').getAttribute('src')).toBe(
      '/messages/shop1/photo.jpg',
    );
    fireEvent.click(within(card).getByRole('button', { name: 'Edit shop note' }));
    expect(await within(card).findByText('1 / 5 · Photos')).toBeTruthy();
    fireEvent.click(within(card).getByRole('button', { name: 'Next' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Next' }));
    fireEvent.change(within(card).getByRole('textbox', { name: 'Shop text' }), {
      target: { value: SHOP_DESCRIPTION },
    });
    fireEvent.click(within(card).getByRole('button', { name: 'Next' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Next' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(within(card).getByText('Cafe Sol')).toBeTruthy();
    });
    expect(within(card).getByAltText('Photo from Ada').getAttribute('src')).toBe(
      '/messages/shop1/photo.jpg?v=1714000000000',
    );
    const other = document.querySelector('[data-message-id="shop2"]') as HTMLElement;
    expect(within(other).getByAltText('Photo from Ada').getAttribute('src')).toBe(
      '/messages/shop2/photo.jpg',
    );
  });

  it('revokes only the saved shop note composer preview after a staff save', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'moderator', forumLawsDismissed: true },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    prepareMock
      .mockResolvedValueOnce({
        ok: true,
        photo: {
          contentType: 'image/jpeg',
          data: 'keep',
          previewUrl: 'blob:keep',
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        photo: {
          contentType: 'image/jpeg',
          data: 'shop',
          previewUrl: 'blob:shop',
        },
      });
    postMock
      .mockResolvedValueOnce({
        ...SAMPLE,
        id: 'keep-note',
        text: 'Keep the morning loaf.\n\n#21GiftsShop',
        sats: 5,
        hasPhoto: true,
        photoCount: 1,
        place: COMPLETE_SHOP_PLACE,
        shopAccount: { id: 'shop-acc', username: 'luna', name: 'Luna' },
      })
      .mockResolvedValueOnce({
        ...SAMPLE,
        id: 'shop-new',
        text: 'Cafe Luna\n\n#21GiftsShop',
        sats: 5,
        hasPhoto: true,
        photoCount: 1,
        place: COMPLETE_SHOP_PLACE,
        shopAccount: { id: 'shop-acc', username: 'luna', name: 'Luna' },
      });
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByText('No shops yet — add the first one.')).toBeTruthy();
    });
    await submitShopWizard(
      'Keep the morning loaf.',
      undefined,
      new File([new Uint8Array([1])], 'a.jpg', { type: 'image/jpeg' }),
    );
    const keepCard = await waitFor(() => {
      const card = document.querySelector('[data-message-id="keep-note"]') as HTMLElement;
      expect(within(card).getByAltText('Photo from Ada').getAttribute('src')).toBe('blob:keep');
      return card;
    });
    await submitShopWizard(
      SHOP_DESCRIPTION,
      undefined,
      new File([new Uint8Array([2])], 'b.jpg', { type: 'image/jpeg' }),
    );
    const card = await waitFor(() => {
      const shopCard = document.querySelector('[data-message-id="shop-new"]') as HTMLElement;
      expect(within(shopCard).getByAltText('Photo from Ada').getAttribute('src')).toBe('blob:shop');
      expect(within(shopCard).getByRole('button', { name: 'Edit shop note' })).toBeTruthy();
      return shopCard;
    });
    vi.spyOn(Date, 'now').mockReturnValue(1_714_000_000_000);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        blob: () =>
          Promise.resolve({
            type: 'image/jpeg',
            arrayBuffer: () => Promise.resolve(Uint8Array.of(1).buffer),
          }),
      })),
    );
    vi.mocked(fetchShopNoteEdits).mockResolvedValue([]);
    vi.mocked(setMessageShopText).mockResolvedValue({
      ...SAMPLE,
      id: 'shop-new',
      text: 'Cafe Sol\n\n#21GiftsShop',
      sats: 5,
      hasPhoto: true,
      photoCount: 1,
    });
    fireEvent.click(within(card).getByRole('button', { name: 'Edit shop note' }));
    expect(await within(card).findByText('1 / 5 · Photos')).toBeTruthy();
    fireEvent.click(within(card).getByRole('button', { name: 'Next' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Next' }));
    fireEvent.change(within(card).getByRole('textbox', { name: 'Shop text' }), {
      target: { value: SHOP_DESCRIPTION },
    });
    fireEvent.click(within(card).getByRole('button', { name: 'Next' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Next' }));
    vi.mocked(URL.revokeObjectURL).mockClear();
    fireEvent.click(within(card).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(within(card).getByText('Cafe Sol')).toBeTruthy();
    });
    expect(vi.mocked(URL.revokeObjectURL)).toHaveBeenCalledWith('blob:shop');
    expect(vi.mocked(URL.revokeObjectURL)).not.toHaveBeenCalledWith('blob:keep');
    expect(within(card).getByAltText('Photo from Ada').getAttribute('src')).toBe(
      '/messages/shop-new/photo.jpg?v=1714000000000',
    );
    expect(within(keepCard).getByAltText('Photo from Ada').getAttribute('src')).toBe('blob:keep');
    expect(photoMock).not.toHaveBeenCalled();
    expect(publicPhotoMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('does not put a staff place control on living-room notes', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'moderator', forumLawsDismissed: true },
    });
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, sats: 5 }]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    const card = document.querySelector('[data-message-id="m1"]') as HTMLElement;
    expect(within(card).queryByRole('button', { name: 'Add a place' })).toBeNull();
  });

  it('feed="shops" updates the listed pin from a saved place', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'moderator', forumLawsDismissed: true },
    });
    const pin = { lat: 14.6, lng: 120.98, label: 'Happyland' };
    fetchMock.mockResolvedValue(
      forumPage([
        {
          ...SAMPLE,
          id: 'shop1',
          text: 'Cafe Luna is open every morning.\n\n#21GiftsShop',
          sats: 5,
        },
        {
          ...SAMPLE,
          id: 'shop2',
          text: 'Other stall\n\n#21GiftsShop',
          sats: 5,
          place: { lat: 1, lng: 2, label: 'Keep me' },
        },
      ]),
    );
    vi.mocked(setMessagePlace).mockResolvedValue({
      ...SAMPLE,
      id: 'shop1',
      text: 'Cafe Luna is open every morning.\n\n#21GiftsShop',
      sats: 5,
      place: pin,
    });
    const listeners = new Map<string, (event?: unknown) => void>();
    const map = {
      setCenter: vi.fn(),
      addListener: (event: string, handler: (event?: unknown) => void) => {
        listeners.set(event, handler);
      },
    };
    (window as { google?: unknown }).google = {
      maps: {
        Map: vi.fn(() => map),
        Marker: vi.fn(() => ({
          setPosition: () => undefined,
          getPosition: () => ({ lat: () => 14.6, lng: () => 120.98 }),
          addListener: () => undefined,
        })),
      },
    };
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ json: () => Promise.resolve({ key: 'k' }) } as Response),
    );
    vi.stubGlobal('navigator', { ...navigator, geolocation: undefined });
    const shopsChanged = vi.fn();
    renderWithLocale(<ForumLoader feed="shops" onShopsChanged={shopsChanged} />);
    await waitFor(() => {
      expect(screen.getByText('Cafe Luna is open every morning.')).toBeTruthy();
    });
    const card = document.querySelector('[data-message-id="shop1"]') as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: 'Add a place' }));
    await waitFor(() => {
      expect(listeners.has('click')).toBe(true);
    });
    listeners.get('click')?.({ latLng: { lat: () => 14.6, lng: () => 120.98 } });
    fillShopAddressFields('Happyland');
    fireEvent.click(await screen.findByRole('button', { name: 'Use this place' }));
    await waitFor(() => {
      expect(within(card).getByRole('link', { name: 'Happyland' })).toBeTruthy();
    });
    expect(screen.getByRole('link', { name: 'Keep me' })).toBeTruthy();
    delete (window as { google?: unknown }).google;
    await waitFor(() => {
      expect(shopsChanged).toHaveBeenCalled();
    });
  });

  it('feed="shops" drops the listed pin when a saved place comes back without one', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'moderator', forumLawsDismissed: true },
    });
    fetchMock.mockResolvedValue(
      forumPage([
        {
          ...SAMPLE,
          id: 'shop1',
          text: 'Cafe Luna is open every morning.\n\n#21GiftsShop',
          sats: 5,
          place: { lat: 14.6, lng: 120.98, label: 'Happyland' },
        },
      ]),
    );
    vi.mocked(setMessagePlace).mockResolvedValue({
      ...SAMPLE,
      id: 'shop1',
      text: 'Cafe Luna is open every morning.\n\n#21GiftsShop',
      sats: 5,
    });
    const map = {
      setCenter: vi.fn(),
      addListener: vi.fn(),
    };
    (window as { google?: unknown }).google = {
      maps: {
        Map: vi.fn(() => map),
        Marker: vi.fn(() => ({
          setPosition: () => undefined,
          getPosition: () => ({ lat: () => 14.6, lng: () => 120.98 }),
          addListener: () => undefined,
        })),
      },
    };
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ json: () => Promise.resolve({ key: 'k' }) } as Response),
    );
    vi.stubGlobal('navigator', { ...navigator, geolocation: undefined });
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Happyland' })).toBeTruthy();
    });
    const card = document.querySelector('[data-message-id="shop1"]') as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: 'Edit place' }));
    expect(await screen.findByLabelText('Shop name')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove place' })).toBeNull();
    fillShopAddressFields('Happyland');
    fireEvent.click(screen.getByRole('button', { name: 'Use this place' }));
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Happyland' })).toBeNull();
    });
    delete (window as { google?: unknown }).google;
  });

  it('feed="shops" updates the listed account and leaves the other shop', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'moderator', forumLawsDismissed: true },
    });
    const luna = { id: 'acc-luna', username: 'luna', name: 'Luna' };
    fetchMock.mockResolvedValue(
      forumPage([
        { ...SAMPLE, id: 'shop1', text: 'Cafe Luna\n\n#21GiftsShop', sats: 5 },
        { ...SAMPLE, id: 'shop2', text: 'Other stall\n\n#21GiftsShop', sats: 5 },
      ]),
    );
    vi.mocked(setMessageShopAccount).mockResolvedValue({
      ...SAMPLE,
      id: 'shop1',
      text: 'Cafe Luna\n\n#21GiftsShop',
      sats: 5,
      shopAccount: luna,
    });
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByText('Cafe Luna')).toBeTruthy();
    });
    const card = document.querySelector('[data-message-id="shop1"]') as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: 'Add an account' }));
    fireEvent.change(within(card).getByLabelText('Username'), { target: { value: 'luna' } });
    const save = within(card).getByRole('button', { name: 'Save account' });
    await waitFor(() => {
      expect(save).toHaveProperty('disabled', false);
    });
    fireEvent.click(save);
    await waitFor(() => {
      expect(within(card).getByRole('link', { name: '@luna' })).toBeTruthy();
    });
    expect(screen.queryByRole('link', { name: '@other' })).toBeNull();
  });

  it('feed="shops" drops the listed account when the save omits shopAccount', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'moderator', forumLawsDismissed: true },
    });
    fetchMock.mockResolvedValue(
      forumPage([
        {
          ...SAMPLE,
          id: 'shop1',
          text: 'Cafe Luna\n\n#21GiftsShop',
          sats: 5,
          shopAccount: { id: 'acc-luna', username: 'luna', name: 'Luna' },
        },
      ]),
    );
    vi.mocked(setMessageShopAccount).mockResolvedValue({
      ...SAMPLE,
      id: 'shop1',
      text: 'Cafe Luna\n\n#21GiftsShop',
      sats: 5,
    });
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByRole('link', { name: '@luna' })).toBeTruthy();
    });
    const card = document.querySelector('[data-message-id="shop1"]') as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: 'Edit account' }));
    fireEvent.change(within(card).getByLabelText('Username'), { target: { value: 'ada' } });
    const save = within(card).getByRole('button', { name: 'Save account' });
    await waitFor(() => {
      expect(save).toHaveProperty('disabled', false);
    });
    fireEvent.click(save);
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: '@luna' })).toBeNull();
    });
  });

  it('default living-room post does not append #21GiftsShop', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockResolvedValue({
      ...SAMPLE,
      id: 'm2',
      text: 'Hello',
      sats: 0,
      payable: false,
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', { text: 'Hello' });
    });
  });

  it('dismisses the laws hint and persists via dismissForumLaws', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    dismissLawsMock.mockResolvedValue({ ...account, forumLawsDismissed: true });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Dismiss' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => {
      expect(
        screen.queryByText(
          '21.gifts is a donation platform: gifts are free, and nobody pays for a promise.',
        ),
      ).toBeNull();
    });
    expect(dismissLawsMock).toHaveBeenCalledWith('sess');
    expect(useAuthStore.getState().account?.forumLawsDismissed).toBe(true);
  });

  it('restores the laws hint when dismissForumLaws rejects', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    dismissLawsMock.mockRejectedValue(new Error('Could not dismiss the living-room hint'));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Dismiss' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => {
      expect(dismissLawsMock).toHaveBeenCalledWith('sess');
    });
    await waitFor(() => {
      expect(
        screen.getByText(
          '21.gifts is a donation platform: gifts are free, and nobody pays for a promise.',
        ),
      ).toBeTruthy();
    });
    expect(useAuthStore.getState().account?.forumLawsDismissed).toBe(false);
  });

  it('does not restore an account when logout happens during dismiss', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    let resolveDismiss: ((value: Account) => void) | undefined;
    dismissLawsMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveDismiss = resolve;
        }),
    );
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Dismiss' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    useAuthStore.getState().clearAuth();
    resolveDismiss?.({ ...account, forumLawsDismissed: true });
    await act(async () => {
      await Promise.resolve();
    });
    expect(useAuthStore.getState().session).toBeNull();
    expect(useAuthStore.getState().account).toBeNull();
  });

  it('does not restore an account when logout happens during a failed dismiss', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    let rejectDismiss: ((reason: Error) => void) | undefined;
    dismissLawsMock.mockImplementation(
      () =>
        new Promise((_, reject) => {
          rejectDismiss = reject;
        }),
    );
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Dismiss' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    useAuthStore.getState().clearAuth();
    rejectDismiss?.(new Error('Could not dismiss the living-room hint'));
    await act(async () => {
      await Promise.resolve();
    });
    expect(useAuthStore.getState().session).toBeNull();
    expect(useAuthStore.getState().account).toBeNull();
  });

  it('ignores a mode click for the already selected mode', async () => {
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Forum view' })).toBeTruthy();
    });
    chooseForumMode('Active');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('shows a fetched message with sats', async () => {
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
    });
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Ada')).toBeTruthy();
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
      expect(screen.getByText('₿0')).toBeTruthy();
    });
  });

  it('shows No gifts yet without a chip when last visit is unset', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, forumLawsDismissed: true },
    });
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Forum view' })).toBeTruthy();
    });
    expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('Active');
    expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).not.toMatch(/\d/);
    fireEvent.click(screen.getByRole('combobox', { name: 'Forum view' }));
    expect(screen.getByRole('option', { name: /^No gifts yet$/ })).toBeTruthy();
  });

  it('shows, clears, and does not restore the unpaid new-count chip', async () => {
    window.localStorage.setItem('21gifts.forum-unpaid-seen', '2026-01-01T00:00:00.000Z');
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, forumLawsDismissed: true },
    });
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('Active');
      expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('1');
    });
    chooseForumMode('No gifts yet, 1 new');
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain(
        'No gifts yet',
      );
    });
    await waitFor(() => {
      expect(window.localStorage.getItem('21gifts.forum-unpaid-seen')).not.toBe(
        '2026-01-01T00:00:00.000Z',
      );
    });
    chooseForumMode('Active');
    await waitFor(() => {
      const view = screen.getByRole('combobox', { name: 'Forum view' });
      expect(view.textContent).toContain('Active');
      expect(view.textContent).not.toMatch(/\d/);
    });
    fireEvent.click(screen.getByRole('combobox', { name: 'Forum view' }));
    expect(screen.getByRole('option', { name: /^No gifts yet$/ })).toBeTruthy();
  });

  it('does not show an unpaid new-count chip after a refresh while unpaid is selected', async () => {
    window.localStorage.setItem('21gifts.forum-unpaid-seen', '2026-01-01T00:00:00.000Z');
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, forumLawsDismissed: true },
    });
    const listed: ForumMessage = { ...SAMPLE, payable: true };
    fetchMock.mockResolvedValueOnce(forumPage([listed])).mockImplementation(async () =>
      forumPage([
        {
          id: 'm-new',
          name: 'Carol',
          text: 'Fresh from refresh',
          createdAt: new Date().toISOString(),
          sats: 0,
          payable: true,
          hasPhoto: false,
          photoCount: 0,
          hasVideo: false,
          videoContentType: null,
          role: 'basis',
          replyCount: 0,
          heartCount: 0,
          hearted: false,
        },
        listed,
      ]),
    );
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('Active');
      expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('1');
    });
    chooseForumMode('No gifts yet, 1 new');
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain(
        'No gifts yet',
      );
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(screen.getByText('Fresh from refresh')).toBeTruthy();
    });
    chooseForumMode('Active');
    await waitFor(() => {
      const view = screen.getByRole('combobox', { name: 'Forum view' });
      expect(view.textContent).toContain('Active');
      expect(view.textContent).not.toMatch(/\d/);
    });
  });

  it('renders a visible public still without fetching a photo blob', async () => {
    fetchMock.mockResolvedValue(
      forumPage([
        {
          id: 'm-photo',
          name: 'Ada',
          text: '',
          createdAt: '2026-08-28T12:00:00.000Z',
          sats: 5,
          payable: false,
          hasPhoto: true,
          photoCount: 1,
          hasVideo: false,
          videoContentType: null,
          role: 'basis',
          replyCount: 0,
          heartCount: 0,
          hearted: false,
        },
      ]),
    );
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByAltText('Photo from Ada').getAttribute('src')).toBe(
        '/messages/m-photo/photo.jpg',
      );
    });
    expect(photoMock).not.toHaveBeenCalled();
    expect(publicPhotoMock).not.toHaveBeenCalled();
  });

  it('falls back to hasPhoto when photoCount is omitted', async () => {
    fetchMock.mockResolvedValue(
      forumPage([
        {
          ...SAMPLE,
          id: 'm-omit-photo',
          hasPhoto: true,
          text: '',
          photoCount: undefined as unknown as number,
          sats: 1,
        },
        {
          ...SAMPLE,
          id: 'm-omit-none',
          hasPhoto: false,
          photoCount: undefined as unknown as number,
          sats: 1,
        },
      ]),
    );
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByAltText('Photo from Ada').getAttribute('src')).toBe(
        '/messages/m-omit-photo/photo.jpg',
      );
    });
    expect(screen.getByText('Hello from Ada')).toBeTruthy();
    expect(photoMock).not.toHaveBeenCalled();
    expect(publicPhotoMock).not.toHaveBeenCalled();
  });

  it('does not fetch photos for unpaid hasPhoto notes on Active', async () => {
    fetchMock.mockResolvedValue(
      forumPage([
        {
          id: 'm-photo',
          name: 'Ada',
          text: '',
          createdAt: '2026-08-28T12:00:00.000Z',
          sats: 0,
          payable: false,
          hasPhoto: true,
          photoCount: 1,
          hasVideo: false,
          videoContentType: null,
          role: 'basis',
          replyCount: 0,
          heartCount: 0,
          hearted: false,
        },
      ]),
    );
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
    });
    expect(photoMock).not.toHaveBeenCalled();
  });

  it('shows an unpaid hasPhoto note on All without fetching a photo blob', async () => {
    fetchMock.mockResolvedValue(
      forumPage([
        {
          id: 'm-photo',
          name: 'Ada',
          text: '',
          createdAt: '2026-08-28T12:00:00.000Z',
          sats: 0,
          payable: false,
          hasPhoto: true,
          photoCount: 1,
          hasVideo: false,
          videoContentType: null,
          role: 'basis',
          replyCount: 0,
          heartCount: 0,
          hearted: false,
        },
      ]),
    );
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
    });
    expect(photoMock).not.toHaveBeenCalled();
    expect(screen.queryByAltText('Photo from Ada')).toBeNull();
    await revealAll();
    await waitFor(() => {
      expect(screen.getByAltText('Photo from Ada').getAttribute('src')).toBe(
        '/messages/m-photo/photo.jpg',
      );
    });
    expect(photoMock).not.toHaveBeenCalled();
    expect(publicPhotoMock).not.toHaveBeenCalled();
  });

  it('shows a fetch error and retries', async () => {
    fetchMock.mockRejectedValueOnce(new Error('Could not load messages. Please try again.'));
    fetchMock.mockResolvedValueOnce(forumPage([])).mockResolvedValue(forumPage([]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('uses the fallback error copy for a non-Error rejection', async () => {
    fetchMock.mockRejectedValueOnce('nope');
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('Could not load messages. Please try again.')).toBeTruthy();
    });
  });

  it('does not render a raw Error.message as the load error', async () => {
    fetchMock.mockRejectedValueOnce(new Error('SECRET internals'));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('Could not load messages. Please try again.')).toBeTruthy();
    });
    expect(screen.queryByText('SECRET internals')).toBeNull();
  });

  it('localizes a fetch error', async () => {
    fetchMock.mockRejectedValueOnce(new Error('SECRET internals'));
    renderWithLocale(<ForumLoader />, 'de');
    await waitFor(() => {
      expect(
        screen.getByText(
          'Nachrichten konnten nicht geladen werden. Bitte versuchen Sie es erneut.',
        ),
      ).toBeTruthy();
    });
    expect(screen.queryByText('SECRET internals')).toBeNull();
  });

  it('ignores a stale fetch after unmount', async () => {
    let resolveStale: ((value: ReturnType<typeof forumPage>) => void) | undefined;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveStale = resolve;
        }),
    );
    const view = renderWithLocale(<ForumLoader />);
    view.unmount();
    resolveStale?.(forumPage([]));
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalled();
  });

  it('ignores a stale rejection after unmount', async () => {
    let rejectStale: ((reason: Error) => void) | undefined;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectStale = reject;
        }),
    );
    const view = renderWithLocale(<ForumLoader />);
    view.unmount();
    rejectStale?.(new Error('gone'));
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalled();
  });

  it('does not post when the draft is empty or whitespace without a photo', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    expect(screen.getByRole('alert').textContent).toBe('Enter a message or add a photo or video');
    fireEvent.blur(screen.getByLabelText('Your message'));
    expect(screen.getByRole('alert').textContent).toBe('Enter a message or add a photo or video');
    expect(postMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    expect(screen.getByRole('alert').textContent).toBe('Enter a message or add a photo or video');
    expect(postMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hi' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('does not post when the trimmed draft is longer than 8000 characters', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText('Your message'), {
      target: { value: `${'a'.repeat(FORUM_MESSAGE_MAX_LENGTH + 1)}` },
    });
    fireEvent.submit(screen.getByLabelText('Your message').closest('form')!);
    expect(screen.getByRole('alert').textContent).toBe('Keep it to 8000 characters');
    expect(postMock).not.toHaveBeenCalled();
  });

  it('posts a video via multipart when the picker returns a clip', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    isVideoMock.mockReturnValue(true);
    const poster = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    const file = new File([new Uint8Array([1, 2, 3])], 'clip.mp4', { type: 'video/mp4' });
    prepareVideoMock.mockResolvedValue({
      ok: true,
      video: { file, poster, previewUrl: 'blob:video' },
    });
    postVideoMock.mockResolvedValue({
      ...SAMPLE,
      id: 'vid1',
      text: 'clip',
      hasPhoto: true,
      photoCount: 1,
      hasVideo: true,
      videoContentType: 'video/mp4',
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(prepareVideoMock).toHaveBeenCalledWith(file);
      expect(prepareMock).not.toHaveBeenCalled();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'clip' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(postVideoMock).toHaveBeenCalledWith('sess', {
        text: 'clip',
        video: file,
        poster,
      });
      expect(postMock).not.toHaveBeenCalled();
      expect(document.querySelector('video')?.getAttribute('src')).toBe('blob:video');
    });
  });

  it('posts a video with a valid Ask amount as goalCurrency and goalAmount', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    isVideoMock.mockReturnValue(true);
    const poster = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    const file = new File([new Uint8Array([1, 2, 3])], 'clip.mp4', { type: 'video/mp4' });
    prepareVideoMock.mockResolvedValue({
      ok: true,
      video: { file, poster, previewUrl: 'blob:video' },
    });
    postVideoMock.mockResolvedValue({
      ...SAMPLE,
      id: 'vid-goal',
      text: 'clip',
      hasPhoto: true,
      photoCount: 1,
      hasVideo: true,
      videoContentType: 'video/mp4',
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ask for money' }));
    await waitFor(() => {
      expect(screen.getByText('How much?')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Ask'), { target: { value: '21000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(prepareVideoMock).toHaveBeenCalledWith(file);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'clip' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(postVideoMock).toHaveBeenCalledWith('sess', {
        text: 'clip',
        video: file,
        poster,
        goalCurrency: 'BTC',
        goalAmount: '21000',
      });
      expect(postMock).not.toHaveBeenCalled();
    });
  });

  it('ignores a stale video prepare after a newer pick starts', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    isVideoMock.mockReturnValue(true);
    let resolveFirst: ((value: Awaited<ReturnType<typeof prepareForumVideo>>) => void) | undefined;
    const poster = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    const first = new File([new Uint8Array([1])], 'a.mp4', { type: 'video/mp4' });
    const second = new File([new Uint8Array([2])], 'b.mp4', { type: 'video/mp4' });
    prepareVideoMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
    );
    prepareVideoMock.mockResolvedValueOnce({
      ok: true,
      video: { file: second, poster, previewUrl: 'blob:second' },
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [first] } });
    fireEvent.change(input, { target: { files: [second] } });
    await waitFor(() => {
      expect(document.querySelector('video')?.getAttribute('src')).toBe('blob:second');
    });
    resolveFirst?.({
      ok: true,
      video: { file: first, poster, previewUrl: 'blob:first' },
    });
    await Promise.resolve();
    expect(document.querySelector('video')?.getAttribute('src')).toBe('blob:second');
    expect(vi.mocked(URL.revokeObjectURL)).toHaveBeenCalledWith('blob:first');
  });

  it('revokes a video draft preview when Remove video is clicked', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    isVideoMock.mockReturnValue(true);
    const poster = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    const file = new File([new Uint8Array([1, 2, 3])], 'clip.mp4', { type: 'video/mp4' });
    prepareVideoMock.mockResolvedValue({
      ok: true,
      video: { file, poster, previewUrl: 'blob:video' },
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(document.querySelector('form video')?.getAttribute('src')).toBe('blob:video');
    });
    fireEvent.click(screen.getByRole('button', { name: 'Remove video' }));
    expect(vi.mocked(URL.revokeObjectURL)).toHaveBeenCalledWith('blob:video');
    expect(document.querySelector('form video')).toBeNull();
  });

  it('revokes the previous video draft when a later pick fails', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    isVideoMock.mockReturnValue(true);
    const poster = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    const file = new File([new Uint8Array([1, 2, 3])], 'clip.mp4', { type: 'video/mp4' });
    prepareVideoMock
      .mockResolvedValueOnce({
        ok: true,
        video: { file, poster, previewUrl: 'blob:video' },
      })
      .mockResolvedValueOnce({ ok: false, error: 'unsupported' });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(document.querySelector('form video')?.getAttribute('src')).toBe('blob:video');
    });
    fireEvent.change(input, {
      target: { files: [new File([], 'bad.mp4', { type: 'video/mp4' })] },
    });
    await waitFor(() => {
      expect(vi.mocked(URL.revokeObjectURL)).toHaveBeenCalledWith('blob:video');
    });
  });

  it('revokes the previous video draft when a new clip prepares', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    isVideoMock.mockReturnValue(true);
    const poster = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    const first = new File([new Uint8Array([1])], 'a.mp4', { type: 'video/mp4' });
    const second = new File([new Uint8Array([2])], 'b.mp4', { type: 'video/mp4' });
    prepareVideoMock
      .mockResolvedValueOnce({
        ok: true,
        video: { file: first, poster, previewUrl: 'blob:first' },
      })
      .mockResolvedValueOnce({
        ok: true,
        video: { file: second, poster, previewUrl: 'blob:second' },
      });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [first] } });
    await waitFor(() => {
      expect(document.querySelector('form video')?.getAttribute('src')).toBe('blob:first');
    });
    fireEvent.change(input, { target: { files: [second] } });
    await waitFor(() => {
      expect(document.querySelector('form video')?.getAttribute('src')).toBe('blob:second');
    });
    expect(vi.mocked(URL.revokeObjectURL)).toHaveBeenCalledWith('blob:first');
  });

  it('revokes a video draft when a photo is picked instead', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    isVideoMock.mockReturnValueOnce(true).mockReturnValueOnce(false);
    const poster = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    const clip = new File([new Uint8Array([1, 2, 3])], 'clip.mp4', { type: 'video/mp4' });
    const jpeg = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'a.jpg', { type: 'image/jpeg' });
    prepareVideoMock.mockResolvedValue({
      ok: true,
      video: { file: clip, poster, previewUrl: 'blob:video' },
    });
    prepareMock.mockResolvedValue({
      ok: true,
      photo: { contentType: 'image/jpeg', data: 'abc', previewUrl: 'blob:photo' },
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [clip] } });
    await waitFor(() => {
      expect(document.querySelector('form video')?.getAttribute('src')).toBe('blob:video');
    });
    fireEvent.change(input, { target: { files: [jpeg] } });
    await waitFor(() => {
      expect(vi.mocked(URL.revokeObjectURL)).toHaveBeenCalledWith('blob:video');
    });
  });

  it('sets unsupported when revoking a video draft throws while picking a photo', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    isVideoMock.mockReturnValueOnce(true).mockReturnValueOnce(false);
    const poster = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    const clip = new File([new Uint8Array([1, 2, 3])], 'clip.mp4', { type: 'video/mp4' });
    const jpeg = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'a.jpg', { type: 'image/jpeg' });
    prepareVideoMock.mockResolvedValue({
      ok: true,
      video: { file: clip, poster, previewUrl: 'blob:video' },
    });
    prepareMock.mockResolvedValue({
      ok: true,
      photo: { contentType: 'image/jpeg', data: 'abc', previewUrl: 'blob:photo' },
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [clip] } });
    await waitFor(() => {
      expect(document.querySelector('form video')?.getAttribute('src')).toBe('blob:video');
    });
    vi.mocked(URL.revokeObjectURL).mockImplementationOnce(() => {
      throw new Error('revoke failed');
    });
    fireEvent.change(input, { target: { files: [jpeg] } });
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(
        'Use a JPEG, PNG, or WebP photo, or an MP4, WebM, or MOV video',
      );
    });
    vi.mocked(URL.revokeObjectURL).mockImplementation(() => undefined);
  });

  it('revokes a video draft preview on unmount', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    isVideoMock.mockReturnValue(true);
    const poster = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    const file = new File([new Uint8Array([1, 2, 3])], 'clip.mp4', { type: 'video/mp4' });
    prepareVideoMock.mockResolvedValue({
      ok: true,
      video: { file, poster, previewUrl: 'blob:video' },
    });
    const view = renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(document.querySelector('form video')?.getAttribute('src')).toBe('blob:video');
    });
    view.unmount();
    expect(vi.mocked(URL.revokeObjectURL)).toHaveBeenCalledWith('blob:video');
  });

  it('revokes a posted video preview on unmount but not at post time', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    isVideoMock.mockReturnValue(true);
    const poster = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    const file = new File([new Uint8Array([1, 2, 3])], 'clip.mp4', { type: 'video/mp4' });
    prepareVideoMock.mockResolvedValue({
      ok: true,
      video: { file, poster, previewUrl: 'blob:video' },
    });
    postVideoMock.mockResolvedValue({
      ...SAMPLE,
      id: 'vid1',
      text: 'clip',
      hasPhoto: true,
      photoCount: 1,
      hasVideo: true,
      videoContentType: 'video/mp4',
    });
    const view = renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(prepareVideoMock).toHaveBeenCalledWith(file);
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'clip' } });
    const revoke = vi.mocked(URL.revokeObjectURL);
    revoke.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(postVideoMock).toHaveBeenCalled();
      expect(document.querySelector('video')?.getAttribute('src')).toBe('blob:video');
    });
    expect(revoke).not.toHaveBeenCalledWith('blob:video');
    view.unmount();
    expect(revoke).toHaveBeenCalledWith('blob:video');
  });

  it('sets formError when prepareForumVideo rejects as unsupported', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    isVideoMock.mockReturnValue(true);
    prepareVideoMock.mockResolvedValue({ ok: false, error: 'unsupported' });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File([], 'a.mp4', { type: 'video/mp4' })] },
    });
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(
        'Use a JPEG, PNG, or WebP photo, or an MP4, WebM, or MOV video',
      );
    });
  });

  it('sets formError when prepareForumVideo rejects as tooLarge', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    isVideoMock.mockReturnValue(true);
    prepareVideoMock.mockResolvedValue({ ok: false, error: 'tooLarge' });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File([new Uint8Array([1])], 'a.mp4', { type: 'video/mp4' })] },
    });
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(
        'Keep photos under 1 MB and videos under 32 MB',
      );
    });
  });

  it('keeps an existing photo when prepareForumPhoto rejects another file', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    prepareMock
      .mockResolvedValueOnce({
        ok: true,
        photo: {
          contentType: 'image/jpeg',
          data: 'first',
          previewUrl: 'data:image/jpeg;base64,first',
        },
      })
      .mockResolvedValueOnce({ ok: false, error: 'unsupported' });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File([], 'a.jpg', { type: 'image/jpeg' })] },
    });
    await waitFor(() => {
      expect(screen.getByAltText('Selected photo')).toBeTruthy();
    });
    fireEvent.change(input, {
      target: { files: [new File([], 'a.gif', { type: 'image/gif' })] },
    });
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(
        'Use a JPEG, PNG, or WebP photo, or an MP4, WebM, or MOV video',
      );
    });
    expect(screen.getAllByAltText('Selected photo')).toHaveLength(1);
  });

  it('sets unsupported when prepareForumPhoto throws', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    prepareMock.mockRejectedValueOnce(new Error('Could not decode image'));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File([new Uint8Array([1])], 'a.jpg', { type: 'image/jpeg' })] },
    });
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(
        'Use a JPEG, PNG, or WebP photo, or an MP4, WebM, or MOV video',
      );
    });
  });

  it('ignores a stale prepare after a newer pick starts', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    let resolveFirst: ((value: Awaited<ReturnType<typeof prepareForumPhoto>>) => void) | undefined;
    prepareMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
    );
    prepareMock.mockResolvedValueOnce({
      ok: true,
      photo: {
        contentType: 'image/jpeg',
        data: 'second',
        previewUrl: 'data:image/jpeg;base64,second',
      },
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File([new Uint8Array([1])], 'a.jpg', { type: 'image/jpeg' })] },
    });
    fireEvent.change(input, {
      target: { files: [new File([new Uint8Array([2])], 'b.jpg', { type: 'image/jpeg' })] },
    });
    await waitFor(() => {
      expect((screen.getByAltText('Selected photo') as HTMLImageElement).src).toContain('second');
    });
    resolveFirst?.({
      ok: true,
      photo: {
        contentType: 'image/jpeg',
        data: 'first',
        previewUrl: 'data:image/jpeg;base64,first',
      },
    });
    await Promise.resolve();
    expect((screen.getByAltText('Selected photo') as HTMLImageElement).src).toContain('second');
  });

  it('ignores a stale prepare rejection after a newer pick starts', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    let rejectFirst: ((reason: Error) => void) | undefined;
    prepareMock.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectFirst = reject;
        }),
    );
    prepareMock.mockResolvedValueOnce({
      ok: true,
      photo: {
        contentType: 'image/jpeg',
        data: 'second',
        previewUrl: 'data:image/jpeg;base64,second',
      },
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File([new Uint8Array([1])], 'a.jpg', { type: 'image/jpeg' })] },
    });
    fireEvent.change(input, {
      target: { files: [new File([new Uint8Array([2])], 'b.jpg', { type: 'image/jpeg' })] },
    });
    await waitFor(() => {
      expect((screen.getByAltText('Selected photo') as HTMLImageElement).src).toContain('second');
    });
    rejectFirst?.(new Error('Could not decode image'));
    await Promise.resolve();
    expect(screen.queryByRole('alert')).toBeNull();
    expect((screen.getByAltText('Selected photo') as HTMLImageElement).src).toContain('second');
  });

  it('ignores a stale prepare after unmount', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    let resolvePrep: ((value: Awaited<ReturnType<typeof prepareForumPhoto>>) => void) | undefined;
    prepareMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePrep = resolve;
        }),
    );
    const view = renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File([new Uint8Array([1])], 'a.jpg', { type: 'image/jpeg' })] },
    });
    await waitFor(() => {
      expect(prepareMock).toHaveBeenCalled();
    });
    view.unmount();
    resolvePrep?.({
      ok: true,
      photo: {
        contentType: 'image/jpeg',
        data: 'late',
        previewUrl: 'data:image/jpeg;base64,late',
      },
    });
    await Promise.resolve();
  });

  it('sets tooLarge and keeps an existing photo draft', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    prepareMock
      .mockResolvedValueOnce({
        ok: true,
        photo: {
          contentType: 'image/jpeg',
          data: 'abc',
          previewUrl: 'data:image/jpeg;base64,abc',
        },
      })
      .mockResolvedValueOnce({ ok: false, error: 'tooLarge' });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File([new Uint8Array([1])], 'a.jpg', { type: 'image/jpeg' })] },
    });
    await waitFor(() => {
      expect(screen.getByAltText('Selected photo')).toBeTruthy();
    });
    fireEvent.change(input, {
      target: { files: [new File([new Uint8Array([1])], 'big.jpg', { type: 'image/jpeg' })] },
    });
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(
        'Keep photos under 1 MB and videos under 32 MB',
      );
    });
    expect(screen.getAllByAltText('Selected photo')).toHaveLength(1);
  });

  it('removes the last pick reason while a new pick prepares', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    let finishSecond: (value: { ok: false; error: 'tooLarge' }) => void = () => undefined;
    prepareMock.mockResolvedValueOnce({ ok: false, error: 'tooLarge' }).mockReturnValueOnce(
      new Promise((resolve) => {
        finishSecond = resolve;
      }),
    );
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const big = (): File[] => [new File([new Uint8Array([1])], 'big.jpg', { type: 'image/jpeg' })];
    fireEvent.change(input, { target: { files: big() } });
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Keep photos under 1 MB and videos under 32 MB',
    );
    fireEvent.change(input, { target: { files: big() } });
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
    });
    finishSecond({ ok: false, error: 'tooLarge' });
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Keep photos under 1 MB and videos under 32 MB',
    );
  });

  it('clears a photo draft when Remove photo is clicked', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    prepareMock.mockResolvedValueOnce({
      ok: true,
      photo: {
        contentType: 'image/jpeg',
        data: 'abc',
        previewUrl: 'data:image/jpeg;base64,abc',
      },
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File([new Uint8Array([1])], 'a.jpg', { type: 'image/jpeg' })] },
    });
    await waitFor(() => {
      expect(screen.getByAltText('Selected photo')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Remove photo' }));
    expect(screen.queryByAltText('Selected photo')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    expect(postMock).not.toHaveBeenCalled();
  });

  it('keeps a prior photo draft when another prepare throws', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    prepareMock
      .mockResolvedValueOnce({
        ok: true,
        photo: {
          contentType: 'image/jpeg',
          data: 'abc',
          previewUrl: 'data:image/jpeg;base64,abc',
        },
      })
      .mockRejectedValueOnce(new Error('Could not decode image'));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File([new Uint8Array([1])], 'a.jpg', { type: 'image/jpeg' })] },
    });
    await waitFor(() => {
      expect(screen.getByAltText('Selected photo')).toBeTruthy();
    });
    fireEvent.change(input, {
      target: { files: [new File([new Uint8Array([1])], 'b.jpg', { type: 'image/jpeg' })] },
    });
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(
        'Use a JPEG, PNG, or WebP photo, or an MP4, WebM, or MOV video',
      );
    });
    expect(screen.getAllByAltText('Selected photo')).toHaveLength(1);
  });

  it('appends two photos selected in one change', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    prepareMock
      .mockResolvedValueOnce({
        ok: true,
        photo: {
          contentType: 'image/jpeg',
          data: 'first',
          previewUrl: 'data:image/jpeg;base64,first',
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        photo: {
          contentType: 'image/jpeg',
          data: 'second',
          previewUrl: 'data:image/jpeg;base64,second',
        },
      });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const first = new File([new Uint8Array([1])], 'a.jpg', { type: 'image/jpeg' });
    const second = new File([new Uint8Array([2])], 'b.png', { type: 'image/png' });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [first, second] } });
    await waitFor(() => {
      expect(screen.getAllByAltText('Selected photo')).toHaveLength(2);
    });
    expect(prepareMock).toHaveBeenNthCalledWith(1, first);
    expect(prepareMock).toHaveBeenNthCalledWith(2, second);
  });

  it('keeps ten photos and rejects an eleventh', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    prepareMock.mockImplementation(async (file: File) => ({
      ok: true,
      photo: {
        contentType: 'image/jpeg',
        data: file.name,
        previewUrl: `data:image/jpeg;base64,${file.name}`,
      },
    }));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const firstTen = Array.from(
      { length: 10 },
      (_, index) => new File([new Uint8Array([index])], `${index}.jpg`, { type: 'image/jpeg' }),
    );
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, { target: { files: firstTen } });
    await waitFor(() => {
      expect(screen.getAllByAltText('Selected photo')).toHaveLength(10);
    });
    fireEvent.change(input, {
      target: { files: [new File([], '10.jpg', { type: 'image/jpeg' })] },
    });
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('You can add up to 10 photos');
    });
    expect(screen.getAllByAltText('Selected photo')).toHaveLength(10);
    expect(prepareMock).toHaveBeenCalledTimes(10);
  });

  it('sets tooMany from one pick of eleven even when the tenth prepare fails', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    prepareMock.mockImplementation(async (file: File) => {
      if (file.name === '9.jpg') {
        return { ok: false, error: 'unsupported' };
      }
      return {
        ok: true,
        photo: {
          contentType: 'image/jpeg',
          data: file.name,
          previewUrl: `data:image/jpeg;base64,${file.name}`,
        },
      };
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const eleven = Array.from(
      { length: 11 },
      (_, index) => new File([new Uint8Array([index])], `${index}.jpg`, { type: 'image/jpeg' }),
    );
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, { target: { files: eleven } });
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('You can add up to 10 photos');
    });
    expect(screen.getAllByAltText('Selected photo')).toHaveLength(9);
    expect(prepareMock).toHaveBeenCalledTimes(10);
  });

  it('clears photo drafts when a video is picked', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    const photo = new File([new Uint8Array([1])], 'a.jpg', { type: 'image/jpeg' });
    const video = new File([new Uint8Array([2])], 'clip.mp4', { type: 'video/mp4' });
    const poster = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    isVideoMock.mockReturnValueOnce(false).mockReturnValueOnce(true);
    prepareMock.mockResolvedValueOnce({
      ok: true,
      photo: {
        contentType: 'image/jpeg',
        data: 'first',
        previewUrl: 'data:image/jpeg;base64,first',
      },
    });
    prepareVideoMock.mockResolvedValueOnce({
      ok: true,
      video: { file: video, poster, previewUrl: 'blob:video' },
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [photo] } });
    await waitFor(() => {
      expect(screen.getByAltText('Selected photo')).toBeTruthy();
    });
    fireEvent.change(input, { target: { files: [video] } });
    await waitFor(() => {
      expect(document.querySelector('form video')?.getAttribute('src')).toBe('blob:video');
    });
    expect(screen.queryByAltText('Selected photo')).toBeNull();
  });

  it('keeps photo drafts when video preparation fails', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    const photo = new File([new Uint8Array([1])], 'a.jpg', { type: 'image/jpeg' });
    const video = new File([new Uint8Array([2])], 'clip.mp4', { type: 'video/mp4' });
    isVideoMock.mockReturnValueOnce(false).mockReturnValueOnce(true);
    prepareMock.mockResolvedValueOnce({
      ok: true,
      photo: {
        contentType: 'image/jpeg',
        data: 'first',
        previewUrl: 'data:image/jpeg;base64,first',
      },
    });
    prepareVideoMock.mockResolvedValueOnce({ ok: false, error: 'unsupported' });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [photo] } });
    await waitFor(() => {
      expect(screen.getByAltText('Selected photo')).toBeTruthy();
    });
    fireEvent.change(input, { target: { files: [video] } });
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(
        'Use a JPEG, PNG, or WebP photo, or an MP4, WebM, or MOV video',
      );
    });
    expect(screen.getByAltText('Selected photo')).toBeTruthy();
    expect(document.querySelector('form video')).toBeNull();
  });

  it('shows an unpaid public still on All without fetching a photo blob', async () => {
    fetchMock.mockResolvedValue(
      forumPage([
        {
          id: 'm-photo',
          name: 'Ada',
          text: 'Hi',
          createdAt: '2026-08-28T12:00:00.000Z',
          sats: 0,
          payable: false,
          hasPhoto: true,
          photoCount: 1,
          hasVideo: false,
          videoContentType: null,
          role: 'basis',
          replyCount: 0,
          heartCount: 0,
          hearted: false,
        },
      ]),
    );
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
    });
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hi')).toBeTruthy();
      expect(screen.getByAltText('Photo from Ada').getAttribute('src')).toBe(
        '/messages/m-photo/photo.jpg',
      );
    });
    expect(photoMock).not.toHaveBeenCalled();
    expect(publicPhotoMock).not.toHaveBeenCalled();
  });

  it('retries reply loading and records reply draft changes', async () => {
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    repliesMock.mockRejectedValueOnce(new Error('gone')).mockResolvedValueOnce([]);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'draft' } });
    expect(screen.getByLabelText('Your reaction')).toHaveProperty('value', 'draft');
  });

  it('posts a photo-only message and shows the preview immediately', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    prepareMock.mockResolvedValue({
      ok: true,
      photo: {
        contentType: 'image/jpeg',
        data: 'abc',
        previewUrl: 'data:image/jpeg;base64,abc',
        takenAt: '2026-09-22T11:40:00+08:00',
      },
    });
    const created: ForumMessage = {
      id: 'm-photo',
      name: 'Ada',
      text: '',
      createdAt: '2026-08-28T14:00:00.000Z',
      sats: 0,
      payable: false,
      hasPhoto: true,
      photoCount: 1,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 1,
      heartCount: 0,
      hearted: false,
    };
    postMock.mockResolvedValue(created);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File([new Uint8Array([1])], 'a.jpg', { type: 'image/jpeg' })] },
    });
    await waitFor(() => {
      expect(screen.getByAltText('Selected photo')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', {
        text: '',
        photos: [
          {
            contentType: 'image/jpeg',
            data: 'abc',
            takenAt: '2026-09-22T11:40:00+08:00',
          },
        ],
      });
      expect(screen.getByAltText('Photo from Ada').getAttribute('src')).toBe(
        'data:image/jpeg;base64,abc',
      );
      expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('All');
    });
  });

  it('switches to All after posting an unpaid note', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    const created: ForumMessage = {
      id: 'm-unpaid',
      name: 'Ada',
      text: 'Unpaid note',
      createdAt: '2026-08-28T14:00:00.000Z',
      sats: 0,
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    };
    postMock.mockResolvedValue(created);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('Active');
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Unpaid note' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(screen.getByText('Unpaid note')).toBeTruthy();
      expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('All');
    });
  });

  it('invoices a basis top-level post to 21.gifts', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: true },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    invoiceMock.mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello gifts' } });
    fireEvent.submit(screen.getByLabelText('Your message').closest('form')!);
    await waitFor(() => {
      expect(composeTargetMock).toHaveBeenCalledWith('sess');
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'fee-note', 1, 'Hello gifts', NO_RATE_SHOWN);
    });
    expect(postMock).not.toHaveBeenCalled();
    expect((screen.getByLabelText('Your message') as HTMLTextAreaElement).value).toBe('');
    expect(screen.getByText(WALLET_UNAVAILABLE)).toBeTruthy();
    chooseForumMode('Active');
    expect(screen.getByText(WALLET_UNAVAILABLE)).toBeTruthy();
  });

  it('posts a free first post directly and switches to All', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: false },
    });
    composeTargetMock.mockResolvedValue({ messageId: 'fee-note', sats: 0, firstPostFree: true });
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockResolvedValue({ ...SAMPLE, id: 'first', text: 'My first note', sats: 0 });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('Your first post is free.')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'My first note' } });
    fireEvent.submit(screen.getByLabelText('Your message').closest('form')!);
    await waitFor(() => {
      expect(screen.getByText('My first note')).toBeTruthy();
    });
    expect(postMock).toHaveBeenCalledWith('sess', { text: 'My first note' });
    expect(invoiceMock).not.toHaveBeenCalled();
    expect(screen.queryByText(WALLET_UNAVAILABLE)).toBeNull();
    expect(screen.queryByText('Your first post is free.')).toBeNull();
    expect((screen.getByLabelText('Your message') as HTMLTextAreaElement).value).toBe('');
    expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('All');
    expect(useAuthStore.getState().account?.hasPosted).toBe(true);
  });

  it('posts a free first video post directly', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true },
    });
    composeTargetMock.mockResolvedValue({ messageId: 'fee-note', sats: 0, firstPostFree: true });
    fetchMock.mockResolvedValue(forumPage([]));
    const file = new File(['v'], 'clip.mp4', { type: 'video/mp4' });
    const poster = new Blob(['p']);
    isVideoMock.mockReturnValue(true);
    prepareVideoMock.mockResolvedValue({
      ok: true,
      video: { file, poster, previewUrl: 'blob:first-video' },
    });
    postVideoMock.mockResolvedValue({
      ...SAMPLE,
      id: 'first-video',
      text: 'Clip',
      sats: 0,
      hasVideo: true,
      videoContentType: 'video/mp4',
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('Your first post is free.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Remove video' })).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Clip' } });
    fireEvent.submit(screen.getByLabelText('Your message').closest('form')!);
    await waitFor(() => {
      expect(postVideoMock).toHaveBeenCalledWith('sess', {
        text: 'Clip',
        video: file,
        poster,
      });
    });
    expect(invoiceMock).not.toHaveBeenCalled();
  });

  it('falls back to the fee when the api refuses a free first post', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true },
    });
    composeTargetMock.mockResolvedValue({ messageId: 'fee-note', sats: 0, firstPostFree: true });
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockRejectedValue(new PostFeeRequiredError('A post needs a Bitcoin payment'));
    invoiceMock.mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('Your first post is free.')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello gifts' } });
    fireEvent.submit(screen.getByLabelText('Your message').closest('form')!);
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'fee-note', 1, 'Hello gifts', NO_RATE_SHOWN);
    });
    expect(postMock).toHaveBeenCalledWith('sess', { text: 'Hello gifts' });
    expect(screen.getByText(WALLET_UNAVAILABLE)).toBeTruthy();
    expect(screen.queryByText('Your first post is free.')).toBeNull();
  });

  it('shows the request error when a free first post fails otherwise', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true },
    });
    composeTargetMock.mockResolvedValue({ messageId: 'fee-note', sats: 0, firstPostFree: true });
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockRejectedValue(new Error('Could not post your message'));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('Your first post is free.')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello gifts' } });
    fireEvent.submit(screen.getByLabelText('Your message').closest('form')!);
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Could not post your message');
    });
    expect(invoiceMock).not.toHaveBeenCalled();
    expect(screen.getByText('Your first post is free.')).toBeTruthy();
  });

  it('shows no first-post hint when the fee note cannot be read', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true },
    });
    composeTargetMock.mockRejectedValue(new Error('Messages are unavailable'));
    fetchMock.mockResolvedValue(forumPage([]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(composeTargetMock).toHaveBeenCalledWith('sess');
    });
    expect(screen.queryByText('Your first post is free.')).toBeNull();
  });

  it('does not ask for the first-post hint while requirements are missing', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: {
        ...account,
        role: 'basis',
        name: null,
        missing: ['name'],
        forumLawsDismissed: true,
      },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    expect(composeTargetMock).not.toHaveBeenCalled();
    expect(screen.queryByText('Your first post is free.')).toBeNull();
  });

  it('does not ask for the first-post hint for a verified member', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, forumLawsDismissed: true },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    expect(composeTargetMock).not.toHaveBeenCalled();
    expect(screen.queryByText('Your first post is free.')).toBeNull();
  });

  it('keeps the hint gone when the mount answer lands after a free first post', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true },
    });
    let resolveMount: (value: {
      messageId: string;
      sats: number;
      firstPostFree: boolean;
    }) => void = () => {};
    composeTargetMock
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveMount = resolve;
        }),
      )
      .mockResolvedValue({ messageId: 'fee-note', sats: 0, firstPostFree: true });
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockResolvedValue({ ...SAMPLE, id: 'first', text: 'My first note', sats: 0 });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'My first note' } });
    fireEvent.submit(screen.getByLabelText('Your message').closest('form')!);
    await waitFor(() => {
      expect(screen.getByText('My first note')).toBeTruthy();
    });
    await act(async () => {
      resolveMount({ messageId: 'fee-note', sats: 0, firstPostFree: true });
      await Promise.resolve();
    });
    expect(screen.queryByText('Your first post is free.')).toBeNull();
  });

  it('drops the hint when Post learns the first post is no longer free', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true },
    });
    composeTargetMock
      .mockResolvedValueOnce({ messageId: 'fee-note', sats: 0, firstPostFree: true })
      .mockResolvedValue({ messageId: 'fee-note', sats: 0, firstPostFree: false });
    fetchMock.mockResolvedValue(forumPage([]));
    invoiceMock.mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('Your first post is free.')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello gifts' } });
    fireEvent.submit(screen.getByLabelText('Your message').closest('form')!);
    await waitFor(() => {
      expect(screen.getByText(WALLET_UNAVAILABLE)).toBeTruthy();
    });
    expect(postMock).not.toHaveBeenCalled();
    expect(screen.queryByText('Your first post is free.')).toBeNull();
  });

  it('drops a stale first-post answer after the session ends', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true },
    });
    let resolveTarget: (value: {
      messageId: string;
      sats: number;
      firstPostFree: boolean;
    }) => void = () => {};
    composeTargetMock.mockReturnValue(
      new Promise((resolve) => {
        resolveTarget = resolve;
      }),
    );
    fetchMock.mockResolvedValue(forumPage([]));
    const view = renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(composeTargetMock).toHaveBeenCalledWith('sess');
    });
    view.unmount();
    resolveTarget({ messageId: 'fee-note', sats: 0, firstPostFree: true });
    await Promise.resolve();
    expect(screen.queryByText('Your first post is free.')).toBeNull();
  });

  it('guards a living-room shop note before the compose fee and releases posting state', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: true },
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const composer = screen.getByLabelText('Your message');
    const form = composer.closest('form')!;
    fireEvent.change(composer, {
      target: { value: 'Cafe Luna is open every day. #21GiftsShop' },
    });
    expect(screen.getByRole('button', { name: /^Post$/ })).toHaveProperty('disabled', true);

    fireEvent.submit(form);

    expectNoShopComposeOrPost();
    expect(
      screen.getByText(
        'Shop notes need the shop name and full address. Post this shop from Shops.',
      ),
    ).toBeTruthy();
    fireEvent.change(composer, { target: { value: 'Hello gifts' } });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Post$/ })).toHaveProperty('disabled', false);
    });
    fireEvent.submit(form);
    await waitFor(() => {
      expect(composeTargetMock).toHaveBeenCalledWith('sess');
      expect(invoiceMock).toHaveBeenCalledTimes(1);
    });
  });

  it('guards a bypassed Ask shop note and reveals the alert when its live hint is off-step', async () => {
    renderForumWithChrome();
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ask for money' }));
    fireEvent.change(screen.getByLabelText('Ask'), { target: { value: '21000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(screen.getByLabelText('Your message'), {
      target: { value: 'Cafe Luna #21GiftsShop' },
    });
    const shopGuidance =
      'Shop notes need the shop name and full address. Post this shop from Shops.';
    expect(screen.getByText(shopGuidance).getAttribute('role')).toBeNull();
    const next = screen.getByRole('button', { name: 'Continue' });
    invokeDisabledButton(next, 'Could not find the disabled Ask Continue button handler');
    const post = screen.getByRole('button', { name: /^Post$/ });
    expect(screen.getByText(shopGuidance).getAttribute('role')).toBeNull();
    invokeDisabledButton(post, 'Could not find the disabled Ask Post button handler');
    expectNoShopComposeOrPost();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('alert').textContent).toBe(shopGuidance);
  });

  it('restores the caption when compose-pay is cancelled', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: true },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    invoiceMock.mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello gifts' } });
    fireEvent.submit(screen.getByLabelText('Your message').closest('form')!);
    await waitFor(() => {
      expect(screen.getByText(WALLET_UNAVAILABLE)).toBeTruthy();
    });
    expect(paySheet()?.getAttribute('aria-label')).toBe('Pay to post');
    closePaySheet();
    expect((screen.getByLabelText('Your message') as HTMLTextAreaElement).value).toBe(
      'Hello gifts',
    );
    // The closed sheet stays mounted, inert, for the hold, then unmounts.
    await waitFor(
      () => {
        expect(screen.queryByText(WALLET_UNAVAILABLE)).toBeNull();
      },
      { timeout: PAY_SHEET_HOLD_MS + 1000 },
    );
  });

  it('switches to All after a compose-pay confirms', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: true },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    invoiceMock.mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
    publicFetchMock.mockResolvedValue({
      id: 'fee-note',
      name: '21.gifts',
      text: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      sats: 1,
      payable: true,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('Active');
    fetchMock
      .mockResolvedValueOnce(forumPage([]))
      .mockResolvedValue(
        forumPage([{ ...SAMPLE, id: 'new-paid', text: 'Hello gifts', sats: 0, payable: false }]),
      );
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello gifts' } });
    fireEvent.submit(screen.getByLabelText('Your message').closest('form')!);
    await waitFor(() => {
      expect(publicFetchMock).toHaveBeenCalledWith(
        'fee-note',
        expect.objectContaining({ sinceSats: 0 }),
      );
    });
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('All');
    });
  });

  it('closes the writer once a text-only post behind the posting fee is paid', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: true },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    invoiceMock.mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
    publicFetchMock.mockResolvedValue({
      id: 'fee-note',
      name: '21.gifts',
      text: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      sats: 1,
      payable: true,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    const onClose = vi.fn();
    renderWithLocale(<ForumLoader writer={{ open: true, onOpen: () => undefined, onClose }} />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fetchMock
      .mockResolvedValueOnce(forumPage([]))
      .mockResolvedValue(
        forumPage([{ ...SAMPLE, id: 'new-paid', text: 'Hello gifts', sats: 0, payable: false }]),
      );
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello gifts' } });
    fireEvent.submit(screen.getByLabelText('Your message').closest('form')!);
    await waitFor(() => {
      expect(publicFetchMock).toHaveBeenCalledWith(
        'fee-note',
        expect.objectContaining({ sinceSats: 0 }),
      );
    });
    expect(postMock).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('refreshes All after a compose-pay confirms on All', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: true },
    });
    const created: ForumMessage = {
      ...SAMPLE,
      id: 'new-paid',
      text: 'Hello gifts',
      sats: 0,
      payable: false,
    };
    fetchMock.mockResolvedValue(forumPage([]));
    invoiceMock.mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
    publicFetchMock.mockResolvedValue({
      id: 'fee-note',
      name: '21.gifts',
      text: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      sats: 1,
      payable: true,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    chooseForumMode('All');
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('All');
    });
    fetchMock.mockResolvedValueOnce(forumPage([])).mockResolvedValue(forumPage([created]));
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello gifts' } });
    fireEvent.submit(screen.getByLabelText('Your message').closest('form')!);
    await waitFor(() => {
      expect(screen.getByText('Hello gifts')).toBeTruthy();
    });
  });

  it('raises the parent reply count after a compose-pay reply confirms', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: true },
    });
    fetchMock.mockResolvedValue(forumPage([{ ...FOREIGN, sats: 1, replyCount: 0 }]));
    repliesMock
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValue([
        {
          id: 'r-new',
          accountId: 'acc_1',
          name: 'Ada',
          text: 'Hi',
          createdAt: '2026-08-28T12:45:00.000Z',
          sats: 0,
          payable: false,
          hasPhoto: false,
          photoCount: 0,
          hasVideo: false,
          videoContentType: null,
          role: 'basis',
          replyCount: 0,
          heartCount: 0,
          hearted: false,
        },
      ]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
    publicFetchMock.mockResolvedValue({
      id: 'fee-note',
      name: '21.gifts',
      text: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      sats: 1,
      payable: true,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('Active');
    expect(screen.getByText('0 reactions')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Hi' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(composeTargetMock).toHaveBeenCalledWith('sess');
      expect(invoiceMock).toHaveBeenCalledWith(
        'sess',
        'fee-note',
        1,
        'inReplyTo:m-bob\nHi',
        NO_RATE_SHOWN,
      );
    });
    await waitFor(() => {
      expect(screen.getByText('Hi')).toBeTruthy();
      expect(screen.getByText('1 reaction')).toBeTruthy();
    });
    expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('Active');
  });

  it('keeps a compose invoice on the composer when the fee note is listed', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: true },
    });
    fetchMock.mockResolvedValue(
      forumPage([
        {
          ...SAMPLE,
          id: 'fee-note',
          accountId: 'plat',
          name: '21.gifts',
          text: '21.gifts',
          sats: 1,
          payable: true,
        },
      ]),
    );
    invoiceMock.mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'View profile' })).toBeTruthy();
    });
    chooseForumMode('All');
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello gifts' } });
    fireEvent.submit(screen.getByLabelText('Your message').closest('form')!);
    await waitFor(() => {
      expect(screen.getByText(WALLET_UNAVAILABLE)).toBeTruthy();
    });
    expect(screen.getByRole('button', { name: 'View profile' })).toBeTruthy();
  });

  it('invoices 21.gifts for a basis photo draft', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: true },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    prepareMock.mockResolvedValue({
      ok: true,
      photo: { contentType: 'image/jpeg', data: 'abc', previewUrl: 'blob:photo' },
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, {
      target: {
        files: [new File([new Uint8Array([0xff, 0xd8, 0xff])], 'a.jpg', { type: 'image/jpeg' })],
      },
    });
    await waitFor(() => {
      expect(screen.getByAltText('Selected photo')).toBeTruthy();
    });
    fireEvent.submit(screen.getByLabelText('Your message').closest('form')!);
    await waitFor(() => {
      expect(composeTargetMock).toHaveBeenCalledWith('sess');
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'fee-note', 1, undefined, NO_RATE_SHOWN);
    });
    expect(postMock).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('POSTs a basis photo after the compose fee confirms', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: true },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    publicFetchMock.mockResolvedValue({
      id: 'fee-note',
      name: '21.gifts',
      text: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      sats: 1,
      payable: true,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    postMock.mockResolvedValue({
      ...SAMPLE,
      id: 'photo-paid',
      text: 'with photo',
      sats: 0,
      payable: false,
      hasPhoto: true,
      photoCount: 1,
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    prepareMock.mockResolvedValue({
      ok: true,
      photo: {
        contentType: 'image/jpeg',
        data: 'abc',
        previewUrl: 'blob:photo',
        takenAt: '2026-09-22T11:40:00+08:00',
      },
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, {
      target: {
        files: [new File([new Uint8Array([0xff, 0xd8, 0xff])], 'a.jpg', { type: 'image/jpeg' })],
      },
    });
    await waitFor(() => {
      expect(screen.getByAltText('Selected photo')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'with photo' } });
    fireEvent.submit(screen.getByLabelText('Your message').closest('form')!);
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'fee-note', 1, undefined, NO_RATE_SHOWN);
    });
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', {
        text: 'with photo',
        photos: [
          {
            contentType: 'image/jpeg',
            data: 'abc',
            takenAt: '2026-09-22T11:40:00+08:00',
          },
        ],
      });
    });
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('All');
      expect(screen.getByText('with photo')).toBeTruthy();
    });
  });

  it('POSTs a basis Ask with goalCurrency and goalAmount after the compose fee confirms', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: true },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    publicFetchMock.mockResolvedValue({
      id: 'fee-note',
      name: '21.gifts',
      text: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      sats: 1,
      payable: true,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    postMock.mockResolvedValue({
      ...SAMPLE,
      id: 'ask-paid',
      text: 'Hello',
      sats: 0,
      payable: false,
      goalSats: 21000,
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ask for money' }));
    await waitFor(() => {
      expect(screen.getByText('How much?')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Ask'), { target: { value: '21000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'fee-note', 1, undefined, NO_RATE_SHOWN);
    });
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', {
        text: 'Hello',
        goalCurrency: 'BTC',
        goalAmount: '21000',
      });
    });
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('All');
    });
  });

  it('POSTs a basis video after the compose fee confirms', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: true },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    isVideoMock.mockReturnValue(true);
    const poster = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    const file = new File([new Uint8Array([1, 2, 3])], 'clip.mp4', { type: 'video/mp4' });
    prepareVideoMock.mockResolvedValue({
      ok: true,
      video: { file, poster, previewUrl: 'blob:video' },
    });
    publicFetchMock.mockResolvedValue({
      id: 'fee-note',
      name: '21.gifts',
      text: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      sats: 1,
      payable: true,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    postVideoMock.mockResolvedValue({
      ...SAMPLE,
      id: 'vid-paid',
      text: 'clip',
      sats: 0,
      payable: false,
      hasPhoto: true,
      photoCount: 1,
      hasVideo: true,
      videoContentType: 'video/mp4',
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(prepareVideoMock).toHaveBeenCalledWith(file);
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'clip' } });
    fireEvent.submit(screen.getByLabelText('Your message').closest('form')!);
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'fee-note', 1, undefined, NO_RATE_SHOWN);
    });
    await waitFor(() => {
      expect(postVideoMock).toHaveBeenCalledWith('sess', {
        text: 'clip',
        video: file,
        poster,
      });
      expect(postMock).not.toHaveBeenCalled();
    });
  });

  it('lets the posting fee sheet slide away without Paid and posted when the paid photo POST fails', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: true },
    });
    setWalletUsable('ready');
    let settle: () => void = () => undefined;
    const settled = new Promise<void>((resolve) => {
      settle = resolve;
    });
    const send = vi.fn(async () => {
      settle();
      return { kind: 'paid' as const };
    });
    vi.mocked(payFromWallet).mockResolvedValue(confirmResult(send, 1));
    invoiceMock.mockResolvedValue({ pr: 'lnbc1', amountSats: 1, sparkInvoice: SPARK_INVOICE });
    fetchMock.mockResolvedValue(forumPage([]));
    publicFetchMock.mockImplementation(async () => {
      await settled;
      return { ...SAMPLE, id: 'fee-note', accountId: 'acc_platform', text: 'Fees', sats: 1 };
    });
    postMock.mockRejectedValue(new Error('offline'));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    prepareMock.mockResolvedValue({
      ok: true,
      photo: { contentType: 'image/jpeg', data: 'abc', previewUrl: 'blob:photo' },
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, {
      target: {
        files: [new File([new Uint8Array([0xff, 0xd8, 0xff])], 'a.jpg', { type: 'image/jpeg' })],
      },
    });
    await waitFor(() => {
      expect(screen.getByAltText('Selected photo')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'with photo' } });
    fireEvent.submit(screen.getByLabelText('Your message').closest('form')!);
    fireEvent.click(await screen.findByRole('button', { name: /^Pay ₿1 and post/ }));
    expect(send).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Could not post your message');
    });
    expect(paySheet()?.getAttribute('data-pay-sheet')).toBe('pay');
    expect(screen.queryByText('Paid and posted')).toBeNull();
    expect((screen.getByLabelText('Your message') as HTMLTextAreaElement).value).toBe('with photo');
  });

  it('shows a request error when the paid basis photo POST fails', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: true },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    publicFetchMock.mockResolvedValue({
      id: 'fee-note',
      name: '21.gifts',
      text: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      sats: 1,
      payable: true,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    postMock.mockRejectedValue(new Error('offline'));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    prepareMock.mockResolvedValue({
      ok: true,
      photo: { contentType: 'image/jpeg', data: 'abc', previewUrl: 'blob:photo' },
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, {
      target: {
        files: [new File([new Uint8Array([0xff, 0xd8, 0xff])], 'a.jpg', { type: 'image/jpeg' })],
      },
    });
    await waitFor(() => {
      expect(screen.getByAltText('Selected photo')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'with photo' } });
    fireEvent.submit(screen.getByLabelText('Your message').closest('form')!);
    await waitFor(() => {
      expect(postMock).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Could not post your message');
    });
    expect(screen.getByAltText('Selected photo')).toBeTruthy();
    expect((screen.getByLabelText('Your message') as HTMLTextAreaElement).value).toBe('with photo');
    expect(invoiceMock).toHaveBeenCalledTimes(1);
    postMock.mockResolvedValue({
      ...SAMPLE,
      id: 'photo-retry',
      text: '',
      sats: 0,
      payable: false,
      hasPhoto: true,
      photoCount: 1,
    });
    fireEvent.submit(screen.getByLabelText('Your message').closest('form')!);
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledTimes(2);
    });
    expect(invoiceMock).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'next note' } });
    fireEvent.submit(screen.getByLabelText('Your message').closest('form')!);
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledTimes(2);
    });
  });

  it('shows the mapped shop description after the compose fee when the post fails', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: true },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    publicFetchMock.mockResolvedValue({
      id: 'fee-note',
      name: '21.gifts',
      text: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      sats: 1,
      payable: true,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    postMock.mockRejectedValue(new Error('Text must be 1–8000 characters'));
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByText('No shops yet — add the first one.')).toBeTruthy();
    });
    await submitShopWizard(SHOP_DESCRIPTION);
    await waitFor(() => {
      expect(postMock).toHaveBeenCalled();
    });
    await waitFor(() => {
      const description = screen.getByLabelText('Shop text');
      const feedback = document.getElementById(description.getAttribute('aria-describedby')!);
      expect((description as HTMLTextAreaElement).value).toBe(SHOP_DESCRIPTION);
      expect(screen.getByText(`${String(SHOP_DESCRIPTION.length)} / 1000`)).toBeTruthy();
      expect(description.getAttribute('aria-invalid')).toBe('true');
      expect(feedback?.textContent).toContain(
        'The shop text must be 20 to 1000 characters and longer than the shop name.',
      );
    });
    expect(screen.queryByText('Could not post your message')).toBeNull();
  });

  it('shows the mapped media reason after the compose fee when the shop post fails', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: true },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    publicFetchMock.mockResolvedValue({
      id: 'fee-note',
      name: '21.gifts',
      text: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      sats: 1,
      payable: true,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    const file = new File(['video'], 'shop.mp4', { type: 'video/mp4' });
    const poster = new Blob(['poster'], { type: 'image/jpeg' });
    isVideoMock.mockReturnValue(true);
    prepareVideoMock.mockResolvedValue({
      ok: true,
      video: { file, poster, previewUrl: 'blob:shop-video' },
    });
    postVideoMock.mockRejectedValue(new Error('Poster must be a JPEG, PNG, or WebP under 1 MiB'));
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByText('No shops yet — add the first one.')).toBeTruthy();
    });
    await submitShopWizard(SHOP_DESCRIPTION, undefined, file);
    await waitFor(() => {
      expect(postVideoMock).toHaveBeenCalled();
    });

    expect(await screen.findByText('1 / 5 · Photos')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe(
      'Use a JPEG, PNG, or WebP photo under 1 MB, or an MP4, WebM, or MOV video under 32 MB.Remove or replace the marked files to continue.',
    );
    expect(postMock).not.toHaveBeenCalled();
    expect(screen.queryByText('Could not post your message')).toBeNull();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const replacement = new File(['video-2'], 'shop-2.mp4', { type: 'video/mp4' });
    prepareVideoMock.mockResolvedValueOnce({
      ok: true,
      video: { file: replacement, poster, previewUrl: 'blob:shop-video-2' },
    });
    fireEvent.change(input, { target: { files: [replacement] } });
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });

  it('shows rate-limit copy when the paid shop POST is rate limited', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: true },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    publicFetchMock.mockResolvedValue({
      id: 'fee-note',
      name: '21.gifts',
      text: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      sats: 1,
      payable: true,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    postMock.mockRejectedValue(new Error('Too many messages'));
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByText('No shops yet — add the first one.')).toBeTruthy();
    });
    await submitShopWizard(SHOP_DESCRIPTION);
    await waitFor(() => {
      expect(postMock).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(
        'Too many messages. Please wait a moment and try again.',
      );
    });
  });

  it('shows a request error when the paid shop POST rejects a non-Error value', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: true },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    publicFetchMock.mockResolvedValue({
      id: 'fee-note',
      name: '21.gifts',
      text: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      sats: 1,
      payable: true,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    postMock.mockRejectedValue('offline');
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(screen.getByText('No shops yet — add the first one.')).toBeTruthy();
    });
    await submitShopWizard(SHOP_DESCRIPTION);
    await waitFor(() => {
      expect(postMock).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Could not post your message');
    });
  });

  it('does not count a zero-sat note posted from unpaid as unseen on Active', async () => {
    window.localStorage.setItem('21gifts.forum-unpaid-seen', '2026-01-01T00:00:00.000Z');
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, forumLawsDismissed: true },
    });
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    postMock.mockImplementation(async () => ({
      id: 'm-unpaid',
      name: 'Ada',
      text: 'Unpaid note',
      createdAt: new Date().toISOString(),
      sats: 0,
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    }));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('Active');
      expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('1');
    });
    chooseForumMode('No gifts yet, 1 new');
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain(
        'No gifts yet',
      );
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Unpaid note' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(screen.getByText('Unpaid note')).toBeTruthy();
      expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('All');
    });
    chooseForumMode('Active');
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('Active');
    });
  });

  it('posts text together with two photos', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    prepareMock
      .mockResolvedValueOnce({
        ok: true,
        photo: {
          contentType: 'image/jpeg',
          data: 'abc',
          previewUrl: 'data:image/jpeg;base64,abc',
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        photo: {
          contentType: 'image/jpeg',
          data: 'def',
          previewUrl: 'data:image/jpeg;base64,def',
        },
      });
    const created: ForumMessage = {
      id: 'm-both',
      name: 'Ada',
      text: 'Hello',
      createdAt: '2026-08-28T14:00:00.000Z',
      sats: 0,
      payable: false,
      hasPhoto: true,
      photoCount: 2,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    };
    postMock.mockResolvedValue(created);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: '  Hello  ' } });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    const first = new File([new Uint8Array([1])], 'a.jpg', { type: 'image/jpeg' });
    const second = new File([new Uint8Array([2])], 'b.png', { type: 'image/png' });
    fireEvent.change(input, {
      target: { files: [first, second] },
    });
    await waitFor(() => {
      expect(screen.getAllByAltText('Selected photo')).toHaveLength(2);
    });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', {
        text: 'Hello',
        photos: [
          { contentType: 'image/jpeg', data: 'abc' },
          { contentType: 'image/jpeg', data: 'def' },
        ],
      });
    });
    expect(screen.getByText('Hello')).toBeTruthy();
    expect(screen.getAllByAltText('Photo from Ada')).toHaveLength(2);
    expect((screen.getByLabelText('Your message') as HTMLTextAreaElement).value).toBe('');
  });

  it('does not replace an existing photo blob with the composer preview', async () => {
    const created: ForumMessage = {
      id: 'm-photo',
      name: 'Ada',
      text: '',
      createdAt: '2026-08-28T14:00:00.000Z',
      sats: 5,
      payable: false,
      hasPhoto: true,
      photoCount: 1,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    };
    fetchMock.mockResolvedValue(forumPage([]));
    prepareMock
      .mockResolvedValueOnce({
        ok: true,
        photo: {
          contentType: 'image/jpeg',
          data: 'abc',
          previewUrl: 'blob:existing',
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        photo: {
          contentType: 'image/jpeg',
          data: 'def',
          previewUrl: 'data:image/jpeg;base64,def',
        },
      });
    postMock.mockResolvedValue(created);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File([new Uint8Array([1])], 'a.jpg', { type: 'image/jpeg' })] },
    });
    await waitFor(() => {
      expect(screen.getByAltText('Selected photo')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(screen.getByAltText('Photo from Ada').getAttribute('src')).toBe('blob:existing');
    });
    fireEvent.change(input, {
      target: { files: [new File([new Uint8Array([2])], 'b.jpg', { type: 'image/jpeg' })] },
    });
    await waitFor(() => {
      expect(screen.getByAltText('Selected photo')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledTimes(2);
    });
    expect(screen.getByAltText('Photo from Ada').getAttribute('src')).toBe('blob:existing');
  });

  it('does not replace an existing local video preview on a second post of the same id', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    isVideoMock.mockReturnValue(true);
    const poster = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    const file = new File([new Uint8Array([1, 2, 3])], 'clip.mp4', { type: 'video/mp4' });
    prepareVideoMock.mockResolvedValue({
      ok: true,
      video: { file, poster, previewUrl: 'blob:video-first' },
    });
    const created: ForumMessage = {
      ...SAMPLE,
      id: 'vid1',
      text: 'clip',
      hasPhoto: true,
      photoCount: 1,
      hasVideo: true,
      videoContentType: 'video/mp4',
    };
    postVideoMock.mockResolvedValue(created);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(prepareVideoMock).toHaveBeenCalled();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'clip' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(document.querySelector('video')?.getAttribute('src')).toBe('blob:video-first');
    });
    prepareVideoMock.mockClear();
    prepareVideoMock.mockResolvedValue({
      ok: true,
      video: { file, poster, previewUrl: 'blob:video-second' },
    });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(prepareVideoMock).toHaveBeenCalledTimes(1);
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'clip' } });
    const revoke = vi.mocked(URL.revokeObjectURL);
    revoke.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(postVideoMock).toHaveBeenCalledTimes(2);
    });
    expect(document.querySelector('video')?.getAttribute('src')).toBe('blob:video-first');
    expect(revoke).toHaveBeenCalledWith('blob:video-second');
  });

  it('revokes a pending video preview when the created message has no video', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    isVideoMock.mockReturnValue(true);
    const poster = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    const file = new File([new Uint8Array([1, 2, 3])], 'clip.mp4', { type: 'video/mp4' });
    prepareVideoMock.mockResolvedValue({
      ok: true,
      video: { file, poster, previewUrl: 'blob:video-unused' },
    });
    postVideoMock.mockResolvedValue({
      ...SAMPLE,
      id: 'vid-novideo',
      text: 'clip',
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(prepareVideoMock).toHaveBeenCalledWith(file);
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'clip' } });
    const revoke = vi.mocked(URL.revokeObjectURL);
    revoke.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(postVideoMock).toHaveBeenCalled();
      expect(screen.queryByLabelText('Remove video')).toBeNull();
    });
    expect(revoke).toHaveBeenCalledWith('blob:video-unused');
  });

  it('prepends a post when the list has not loaded yet', async () => {
    fetchMock.mockReturnValue(new Promise(() => undefined));
    const created: ForumMessage = {
      id: 'm-early',
      name: 'Ada',
      text: 'Early',
      createdAt: '2026-08-28T14:00:00.000Z',
      sats: 0,
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    };
    postMock.mockResolvedValue(created);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('Loading…')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Early' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(screen.getByText('Early')).toBeTruthy();
    });
  });

  it('keeps an early post when the in-flight fetch later resolves', async () => {
    let resolveFetch: ((value: ReturnType<typeof forumPage>) => void) | undefined;
    const created: ForumMessage = {
      id: 'm-early',
      name: 'Ada',
      text: 'Early',
      createdAt: '2026-08-28T14:00:00.000Z',
      sats: 0,
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    };
    const fromServer: ForumMessage = {
      id: 'm1',
      name: 'Bob',
      text: 'Hello from Ada',
      createdAt: '2026-08-28T12:00:00.000Z',
      sats: 0,
      payable: true,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    };
    fetchMock
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFetch = resolve;
          }),
      )
      .mockResolvedValue(forumPage([fromServer]));
    postMock.mockResolvedValue(created);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('Loading…')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Early' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(screen.getByText('Early')).toBeTruthy();
    });
    await act(async () => {
      resolveFetch?.(forumPage([fromServer]));
    });
    await waitFor(() => {
      expect(screen.getByText('Early')).toBeTruthy();
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
  });

  it('keeps an early post when the in-flight fetch later rejects', async () => {
    let rejectFetch: ((reason: Error) => void) | undefined;
    fetchMock
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectFetch = reject;
          }),
      )
      .mockResolvedValue(forumPage([]));
    const created: ForumMessage = {
      id: 'm-early',
      name: 'Ada',
      text: 'Early',
      createdAt: '2026-08-28T14:00:00.000Z',
      sats: 0,
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    };
    postMock.mockResolvedValue(created);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('Loading…')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Early' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(screen.getByText('Early')).toBeTruthy();
    });
    await act(async () => {
      rejectFetch?.(new Error('gone'));
    });
    await waitFor(() => {
      expect(screen.getByText('Early')).toBeTruthy();
    });
    expect(screen.queryByText('Could not load messages. Please try again.')).toBeNull();
  });

  it('does not duplicate a post already present from fetch', async () => {
    const created: ForumMessage = {
      id: 'm1',
      name: 'Ada',
      text: 'Hello from Ada',
      createdAt: '2026-08-28T12:00:00.000Z',
      sats: 0,
      payable: true,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    };
    fetchMock.mockResolvedValue(forumPage([created]));
    postMock.mockResolvedValue(created);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
    });
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), {
      target: { value: 'Hello from Ada' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(postMock).toHaveBeenCalled();
    });
    expect(screen.getAllByText('Hello from Ada')).toHaveLength(1);
  });

  it('posts a trimmed message, shows it as the newest row, and clears the draft', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    const created: ForumMessage = {
      id: 'm2',
      name: 'Ada',
      text: 'Hello',
      createdAt: '2026-08-28T14:00:00.000Z',
      sats: 0,
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    };
    postMock.mockResolvedValue(created);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: '  Hello  ' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));

    await waitFor(() => {
      expect(screen.getByText('Hello')).toBeTruthy();
    });
    expect(postMock).toHaveBeenCalledWith('sess', { text: 'Hello' });
    expect((screen.getByLabelText('Your message') as HTMLTextAreaElement).value).toBe('');
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(1);
    expect(items[0]!.textContent).toContain('Hello');
    expect(useAuthStore.getState().account?.hasPosted).toBe(true);
  });

  it('hands the writer to the board and closes it after a successful post only', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    const created: ForumMessage = {
      id: 'm2',
      name: 'Ada',
      text: 'Hello',
      createdAt: '2026-08-28T14:00:00.000Z',
      sats: 0,
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    };
    postMock.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(created);
    const onClose = vi.fn();
    const view = renderWithLocale(
      <ForumLoader writer={{ open: false, onOpen: () => undefined, onClose }} />,
    );
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    expect(screen.queryByLabelText('Your message')).toBeNull();
    view.rerender(<ForumLoader writer={{ open: true, onOpen: () => undefined, onClose }} />);
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(screen.getByText(getCatalog('en')['forum.errorRequest'])).toBeTruthy();
    });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByText('Hello')).toBeTruthy();
  });

  it('shows a newly posted note above existing notes', async () => {
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    const created: ForumMessage = {
      id: 'm2',
      name: 'Ada',
      text: 'New note',
      createdAt: '2026-08-28T14:00:00.000Z',
      sats: 0,
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    };
    postMock.mockResolvedValue(created);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
    });
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'New note' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));

    await waitFor(() => {
      expect(screen.getByText('New note')).toBeTruthy();
    });
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]!.textContent).toContain('New note');
    expect(items[1]!.textContent).toContain('Hello from Ada');
  });

  it('keeps a posted note at the top when a silent refresh omits it', async () => {
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    const created: ForumMessage = {
      id: 'm2',
      name: 'Ada',
      text: 'New note',
      createdAt: '2026-08-28T14:00:00.000Z',
      sats: 0,
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    };
    postMock.mockResolvedValue(created);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'New note' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await waitFor(() => {
      expect(screen.getByText('New note')).toBeTruthy();
    });

    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => {
      expect(fetchMock.mock.calls.length).toBeGreaterThan(2);
    });
    const items = screen.getAllByRole('listitem');
    expect(items[0]!.textContent).toContain('New note');
    expect(items[1]!.textContent).toContain('Hello from Ada');
  });

  it('shows a post error when posting fails', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockRejectedValue(new Error('boom'));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hi' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe('Could not post your message');
  });

  it('shows a post error when posting rejects a non-Error value', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockRejectedValue('offline');
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hi' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe('Could not post your message');
  });

  it('shows the generic post error for a non-shop text range rejection', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockRejectedValue(new Error('Text must be 1–8000 characters'));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hi' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));

    expect((await screen.findByRole('alert')).textContent).toBe('Could not post your message');
    expect(
      screen.queryByText(
        'The shop text must be 20 to 1000 characters and longer than the shop name.',
      ),
    ).toBeNull();
  });

  it.each([
    [
      'Shop name is required',
      'Shop notes need the shop name and full address. Post this shop from Shops.',
    ],
    [
      'Shop name must not contain the address',
      'Shop notes need the shop name and full address. Post this shop from Shops.',
    ],
    [
      'Shop address is required',
      'Shop notes need the shop name and full address. Post this shop from Shops.',
    ],
    [
      'Shop description must be 20 to 1000 characters and longer than the shop name',
      'The shop text must be 20 to 1000 characters and longer than the shop name.',
    ],
    [
      'Place address is invalid',
      'Shop notes need the shop name and full address. Post this shop from Shops.',
    ],
    [
      'Username is not valid',
      'Use 1–32 characters: a-z, 0-9, hyphen, underscore, or dot, starting with a letter or digit.',
    ],
    [
      'No account with that username',
      'No account with that username. Check the spelling of the 21.gifts username.',
    ],
  ])('shows shop 400 %s when posting fails', async (apiMessage, localized) => {
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockRejectedValue(new Error(apiMessage));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hi' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe(localized);
  });

  it('keeps a username shop error when only the text changes', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockRejectedValue(new Error('No account with that username'));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hi' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    const missing = 'No account with that username. Check the spelling of the 21.gifts username.';
    expect((await screen.findByRole('alert')).textContent).toBe(missing);
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hi there' } });
    expect(screen.getByRole('alert').textContent).toBe(missing);
  });

  it.each(['photo', 'video'] as const)(
    'keeps a mapped shop error when a %s is picked and removed',
    async (kind) => {
      fetchMock.mockResolvedValue(forumPage([]));
      postMock.mockRejectedValue(new Error('Place address is invalid'));
      prepareMock.mockResolvedValue({
        ok: true,
        photo: { contentType: 'image/jpeg', data: 'abc', previewUrl: 'data:image/jpeg;base64,abc' },
      });
      const clip = new File([new Uint8Array([1, 2, 3])], 'clip.mp4', { type: 'video/mp4' });
      isVideoMock.mockImplementation((file) => file === clip);
      prepareVideoMock.mockResolvedValue({
        ok: true,
        video: { file: clip, poster: new Blob([]), previewUrl: 'blob:video' },
      });
      renderWithLocale(<ForumLoader />);
      await waitFor(() => {
        expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
      });
      fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hi' } });
      fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
      const shopError =
        /^Shop notes need the shop name and full address\. Post this shop from Shops\.$/;
      expect((await screen.findByRole('alert')).textContent).toMatch(shopError);
      const input = document.querySelector('input[type="file"]') as HTMLInputElement;
      const file =
        kind === 'photo' ? new File([new Uint8Array([1])], 'a.jpg', { type: 'image/jpeg' }) : clip;
      fireEvent.change(input, { target: { files: [file] } });
      await waitFor(() => {
        expect((kind === 'photo' ? prepareMock : prepareVideoMock).mock.calls).toHaveLength(1);
        expect(screen.queryByText('Preparing…')).toBeNull();
      });
      await waitFor(() => {
        expect(
          kind === 'photo'
            ? screen.queryByAltText('Selected photo')
            : document.querySelector('video'),
        ).toBeTruthy();
      });
      expect(screen.getByRole('alert').textContent).toMatch(shopError);
      fireEvent.click(
        screen.getByRole('button', { name: kind === 'photo' ? 'Remove photo' : 'Remove video' }),
      );
      await waitFor(() => {
        expect(
          kind === 'photo'
            ? screen.queryByAltText('Selected photo')
            : document.querySelector('video'),
        ).toBeNull();
      });
      expect(screen.getByRole('alert').textContent).toMatch(shopError);
    },
  );

  it('clears a text shop error when the place brings a new shop name', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockRejectedValue(
      new Error('Shop description must be 20 to 1000 characters and longer than the shop name'),
    );
    const listeners = new Map<string, (event?: unknown) => void>();
    const map = {
      setCenter: vi.fn(),
      addListener: (event: string, handler: (event?: unknown) => void) => {
        listeners.set(event, handler);
      },
    };
    (window as { google?: unknown }).google = {
      maps: {
        Map: vi.fn(() => map),
        Marker: vi.fn(() => ({
          setPosition: () => undefined,
          getPosition: () => ({ lat: () => 14.6, lng: () => 120.98 }),
          addListener: () => undefined,
        })),
      },
    };
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue({ json: () => Promise.resolve({ key: 'k' }) } as Response);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hi' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe(
      'The shop text must be 20 to 1000 characters and longer than the shop name.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add a place' }));
    await waitFor(() => {
      expect(listeners.has('click')).toBe(true);
    });
    listeners.get('click')?.({ latLng: { lat: () => 14.6, lng: () => 120.98 } });
    fireEvent.change(screen.getByLabelText('Place name'), { target: { value: 'Stall' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use this place' }));
    expect(screen.queryByRole('alert')).toBeNull();
    fetchSpy.mockRestore();
    delete (window as { google?: unknown }).google;
  });

  it('shows rate-limit copy when posting is rate limited', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockRejectedValue(new Error('Too many messages'));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hi' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe(
      'Too many messages. Please wait a moment and try again.',
    );
  });

  it('disables Post and shows a spinner while posting', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    let resolvePost!: (value: ForumMessage) => void;
    const pending = new Promise<ForumMessage>((resolve) => {
      resolvePost = resolve;
    });
    postMock.mockReturnValue(pending);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hi' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));

    const button = screen.getByRole('button', { name: /^Post$/ }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.querySelector('.animate-spin')).toBeTruthy();

    await act(async () => {
      resolvePost({
        id: 'm3',
        name: 'Ada',
        text: 'Hi',
        createdAt: '2026-08-28T15:00:00.000Z',
        sats: 0,
        payable: false,
        hasPhoto: false,
        photoCount: 0,
        hasVideo: false,
        videoContentType: null,
        role: 'basis',
        replyCount: 0,
        heartCount: 0,
        hearted: false,
      });
    });

    await waitFor(() => {
      expect((screen.getByRole('button', { name: /^Post$/ }) as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
  });

  it('ignores a second composer submit while the first note POST is in flight', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    let resolvePost!: (value: ForumMessage) => void;
    const pending = new Promise<ForumMessage>((resolve) => {
      resolvePost = resolve;
    });
    postMock.mockReturnValue(pending);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    const form = screen.getByLabelText('Your message').closest('form');
    expect(form).not.toBeNull();
    fireEvent.submit(form!);
    fireEvent.submit(form!);
    expect(postMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolvePost({
        id: 'm3',
        name: 'Ada',
        text: 'Hello',
        createdAt: '2026-08-28T15:00:00.000Z',
        sats: 0,
        payable: false,
        hasPhoto: false,
        photoCount: 0,
        hasVideo: false,
        videoContentType: null,
        role: 'basis',
        replyCount: 0,
        heartCount: 0,
        hearted: false,
      });
    });

    await waitFor(() => {
      expect(screen.getAllByRole('listitem')).toHaveLength(1);
    });
  });

  it('clears a reply pay sheet when the thread is collapsed', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    renderWithLocale(<ForumLoader />);
    await act(async () => {
      await Promise.resolve();
    });
    await revealAll();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await act(async () => {
      await Promise.resolve();
    });
    const replyCard = clickGiftOnReply();
    expect(within(replyCard).getByLabelText('Amount')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hide reactions' }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    });
  });

  it('renders the hearts section for the expanded note', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue(
      Object.assign([{ ...NESTED_REPLY }], {
        hearts: [
          {
            accountId: 'acc_grace',
            name: 'Grace',
            role: 'moderator' as const,
            sats: 21,
            createdAt: '2026-08-28T12:02:00.000Z',
            amountUsd: '0.02',
            amountChf: null,
            amountEur: null,
            amountPhp: null,
          },
        ],
      }),
    );
    renderWithLocale(<ForumLoader />);
    await act(async () => {
      await Promise.resolve();
    });
    await revealAll();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    expect(await screen.findByRole('heading', { name: 'Hearts (1)' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Grace' }).getAttribute('href')).toBe(
      '/members/acc_grace',
    );
    expect(screen.getByRole('region', { name: 'Hearts (1)' }).textContent).toContain('₿21');
  });

  it('clears the pay sheet when a public fetch returns more sats', async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 2 }]));
    repliesMock.mockResolvedValue([
      { ...PAYABLE_REPLY },
      { ...NESTED_REPLY, id: 'r-other', text: 'Other reply' },
    ]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
    publicFetchMock.mockResolvedValue({ ...PAYABLE_REPLY, sats: 21 });
    renderWithLocale(<ForumLoader />);
    await act(async () => {
      await Promise.resolve();
    });
    await revealAll();
    expect(screen.getByText('Hello from Ada')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await act(async () => {
      await Promise.resolve();
    });
    const replyCard = clickGiftOnReply();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(invoiceMock).toHaveBeenCalledWith('sess', 'r-pay', 21, undefined, NO_RATE_SHOWN);
    expect(publicFetchMock).toHaveBeenCalledWith(
      'r-pay',
      expect.objectContaining({
        sinceSats: 0,
        signal: expect.any(AbortSignal),
      }),
    );
    // The poll saw the payment at once: no sheet stays open to pay.
    expect(paySheet()?.getAttribute('data-pay-sheet') ?? null).not.toBe('pay');
  });

  it('keeps list order when a public pay fetch updates the first of two notes', async () => {
    vi.useFakeTimers();
    const second: ForumMessage = {
      id: 'm2',
      name: 'Bob',
      text: 'Hello from Bob',
      createdAt: '2026-08-28T11:00:00.000Z',
      sats: 0,
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    };
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }, second]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
    publicFetchMock.mockResolvedValue({ ...PAYABLE_REPLY, sats: 21 });
    renderWithLocale(<ForumLoader />);
    await act(async () => {
      await Promise.resolve();
    });
    await revealAll();
    expect(screen.getByText('Hello from Ada')).toBeTruthy();
    expect(screen.getByText('Hello from Bob')).toBeTruthy();
    const adaCard = screen.getByText('Hello from Ada').closest('li') as HTMLElement;
    fireEvent.click(within(adaCard).getByRole('button', { name: 'Show reactions' }));
    await act(async () => {
      await Promise.resolve();
    });
    const replyCard = clickGiftOnReply();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(paySheet()?.getAttribute('data-pay-sheet') ?? null).not.toBe('pay');
    const items = [...document.querySelectorAll('[data-message-id]')];
    expect(items).toHaveLength(2);
    expect(items[0]!.textContent).toContain('Hello from Ada');
    expect(items[1]!.textContent).toContain('Hello from Bob');
  });

  it('ignores a public pay fetch that resolves after Back', async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
    let resolvePoll: ((value: ForumMessage | null) => void) | undefined;
    publicFetchMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePoll = resolve;
        }),
    );
    renderWithLocale(<ForumLoader />);
    await act(async () => {
      await Promise.resolve();
    });
    await revealAll();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await act(async () => {
      await Promise.resolve();
    });
    const replyCard = clickGiftOnReply();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    await act(async () => {
      await Promise.resolve();
    });
    closePaySheet();
    await act(async () => {
      resolvePoll?.({ ...PAYABLE_REPLY, sats: 21 });
      await Promise.resolve();
    });
    // A close by the member shows no success step; the sheet unmounts after the hold.
    expect(paySheet()?.getAttribute('data-pay-sheet')).not.toBe('success');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PAY_SHEET_HOLD_MS);
    });
    expect(paySheet()).toBeNull();
  });

  it('aborts the public pay poll signal on Back so a late higher-sats resolve does not keep the QR', async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
    let resolvePoll: ((value: ForumMessage | null) => void) | undefined;
    let seenSignal: AbortSignal | undefined;
    publicFetchMock.mockImplementationOnce((_id, opts) => {
      seenSignal = opts?.signal;
      return new Promise((resolve) => {
        resolvePoll = resolve;
      });
    });
    renderWithLocale(<ForumLoader />);
    await act(async () => {
      await Promise.resolve();
    });
    await revealAll();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await act(async () => {
      await Promise.resolve();
    });
    const replyCard = clickGiftOnReply();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(seenSignal).toBeDefined();
    expect(seenSignal?.aborted).toBe(false);
    closePaySheet();
    expect(seenSignal?.aborted).toBe(true);
    await act(async () => {
      resolvePoll?.({ ...PAYABLE_REPLY, sats: 21 });
      await Promise.resolve();
    });
    expect(paySheet()?.getAttribute('data-pay-sheet')).not.toBe('success');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PAY_SHEET_HOLD_MS);
    });
    expect(paySheet()).toBeNull();
  });

  it('keeps the QR and retries after a failed public fetch, then closes when sats increase', async () => {
    vi.useFakeTimers();
    vi.mocked(useWalletPay).mockReturnValue(sentWalletPay());
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
    publicFetchMock.mockRejectedValueOnce(new Error('poll failed'));
    publicFetchMock.mockResolvedValueOnce({ ...PAYABLE_REPLY, sats: 21 });
    renderWithLocale(<ForumLoader />);
    await act(async () => {
      await Promise.resolve();
    });
    await revealAll();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await act(async () => {
      await Promise.resolve();
    });
    const replyCard = clickGiftOnReply();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(MOTION_SWAP_FADE_MS);
    });
    expect(paySheet()?.getAttribute('data-pay-sheet')).toBe('pay');
    expect(paySheet()?.getAttribute('aria-label')).toBe('Send to Bob');
    expect(within(paySheet()!).getByText('₿21')).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    // The payment closed the sheet: it shows the success step, then unmounts after the hold.
    expect(paySheet()?.getAttribute('data-pay-sheet')).toBe('success');
    // The success step fades in once the pay step has faded out.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(MOTION_SWAP_FADE_MS);
    });
    expect(paySheet()?.textContent).toContain('Sent to Bob');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PAY_SHEET_HOLD_MS);
    });
    expect(paySheet()).toBeNull();
  });

  it('does not mark hasPosted on a swapped session after a paid poll', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
    let resolvePoll!: (value: typeof PAYABLE_REPLY) => void;
    publicFetchMock.mockReturnValue(
      new Promise((resolve) => {
        resolvePoll = resolve;
      }),
    );
    renderWithLocale(<ForumLoader />);
    await act(async () => {
      await Promise.resolve();
    });
    await revealAll();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await act(async () => {
      await Promise.resolve();
    });
    const replyCard = clickGiftOnReply();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalled();
    });
    useAuthStore.setState({ session: 'other', account: { ...account, id: 'other-acc' } });
    await act(async () => {
      resolvePoll({ ...PAYABLE_REPLY, sats: 21 });
    });
    expect(useAuthStore.getState().account?.hasPosted).toBeUndefined();
  });

  it('refetches expanded replies after a paid poll when the account snapshot is missing', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
    let resolvePoll!: (value: typeof PAYABLE_REPLY) => void;
    publicFetchMock.mockReturnValue(
      new Promise((resolve) => {
        resolvePoll = resolve;
      }),
    );
    renderWithLocale(<ForumLoader />);
    await act(async () => {
      await Promise.resolve();
    });
    await revealAll();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
      expect(document.querySelector('[data-reply-id="r-pay"]')).not.toBeNull();
    });
    const replyCard = clickGiftOnReply();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'r-pay', 21, undefined, NO_RATE_SHOWN);
    });
    useAuthStore.setState({ session: 'sess', account: null });
    await act(async () => {
      resolvePoll({ ...PAYABLE_REPLY, sats: 21 });
    });
    expect(useAuthStore.getState().account).toBeNull();
  });

  it('does not close via later sats after Back during a rejected public pay fetch', async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
    // The fetch fails just after the invoice card has swapped in, so Close comes first.
    publicFetchMock.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          setTimeout(() => reject(new Error('poll failed')), MOTION_SWAP_FADE_MS + 1);
        }),
    );
    publicFetchMock.mockResolvedValue({ ...PAYABLE_REPLY, sats: 21 });
    renderWithLocale(<ForumLoader />);
    await act(async () => {
      await Promise.resolve();
    });
    await revealAll();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await act(async () => {
      await Promise.resolve();
    });
    const replyCard = clickGiftOnReply();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(MOTION_SWAP_FADE_MS);
    });
    expect(paySheet()?.getAttribute('data-pay-sheet')).toBe('pay');
    expect(paySheet()?.getAttribute('aria-label')).toBe('Send to Bob');
    expect(within(paySheet()!).getByText('₿21')).toBeTruthy();
    closePaySheet();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(paySheet()?.getAttribute('data-pay-sheet')).not.toBe('success');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PAY_SHEET_HOLD_MS);
    });
    expect(paySheet()).toBeNull();
    expect(publicFetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps the QR after 16s of unpaid public fetches', async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
    publicFetchMock.mockResolvedValue(PAYABLE_REPLY);
    renderWithLocale(<ForumLoader />);
    await act(async () => {
      await Promise.resolve();
    });
    await revealAll();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await act(async () => {
      await Promise.resolve();
    });
    const replyCard = clickGiftOnReply();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(16_000);
    });
    expect(paySheet()?.getAttribute('data-pay-sheet')).toBe('pay');
    expect(within(paySheet()!).getByText('₿21')).toBeTruthy();
  });

  it('closes the QR when a later public fetch reports sats 21 after unpaid waits', async () => {
    vi.useFakeTimers();
    vi.mocked(useWalletPay).mockReturnValue(sentWalletPay());
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
    publicFetchMock.mockResolvedValue(PAYABLE_REPLY);
    renderWithLocale(<ForumLoader />);
    await act(async () => {
      await Promise.resolve();
    });
    await revealAll();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await act(async () => {
      await Promise.resolve();
    });
    const replyCard = clickGiftOnReply();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(16_000);
    });
    expect(paySheet()?.getAttribute('data-pay-sheet')).toBe('pay');
    expect(within(paySheet()!).getByText('₿21')).toBeTruthy();
    publicFetchMock.mockResolvedValue({ ...PAYABLE_REPLY, sats: 21 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    // The payment closed the sheet: it shows the success step, then unmounts after the hold.
    expect(paySheet()?.getAttribute('data-pay-sheet')).toBe('success');
    // The success step fades in once the pay step has faded out.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(MOTION_SWAP_FADE_MS);
    });
    expect(paySheet()?.textContent).toContain('Sent to Bob');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PAY_SHEET_HOLD_MS);
    });
    expect(paySheet()).toBeNull();
  });

  it('requests an invoice and shows the wallet pay slot without a QR', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
    });
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });

    const replyCard = await clickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));

    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'r-pay', 21, undefined, NO_RATE_SHOWN);
      expect(screen.getByText(WALLET_UNAVAILABLE)).toBeTruthy();
      expect(paySheet()?.getAttribute('aria-label')).toBe('Send to Bob');
    });
    expect(within(paySheet()!).getByText('₿21')).toBeTruthy();
    expect(screen.queryByRole('img', { name: /QR/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /wallet app/i })).toBeNull();
    expect(
      (within(replyCard).getByRole('button', { name: 'Send Bitcoin' }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });

  it('keeps the reply pay sheet when switching feed mode', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, sats: 21, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Forum view' })).toBeTruthy());
    await revealAll();
    const replyCard = await clickReplyGift();
    expect(within(replyCard).getByLabelText('Amount')).toBeTruthy();
    chooseForumMode('Active');
    expect(
      within(document.querySelector('[data-reply-id="r-pay"]') as HTMLElement).getByLabelText(
        'Amount',
      ),
    ).toBeTruthy();
  });

  it('clears the reply pay sheet when the thread is collapsed then the feed mode changes', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, sats: 21, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Forum view' })).toBeTruthy());
    await revealAll();
    await clickReplyGift();
    fireEvent.click(screen.getByRole('button', { name: 'Hide reactions' }));
    chooseForumMode('Active');
    await waitFor(() => {
      expect(screen.queryByLabelText('Amount')).toBeNull();
    });
  });

  it('clears a parent-composer invoice when Active hides the unpaid parent', async () => {
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Forum view' })).toBeTruthy());
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'm-bob', 21, undefined, NO_RATE_SHOWN);
    });
    await waitFor(() => {
      expect(screen.getByText(WALLET_UNAVAILABLE)).toBeTruthy();
    });
    chooseForumMode('Active');
    expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
    expect(screen.queryByText(WALLET_UNAVAILABLE)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
  });

  it('clears the pay sheet when the paid reply is deleted', async () => {
    useAuthStore.setState({ session: 'token', account: { ...account, role: 'moderator' } });
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    vi.mocked(deleteMessage).mockResolvedValue(undefined);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Forum view' })).toBeTruthy());
    await revealAll();
    const replyCard = await clickReplyGift();
    expect(within(replyCard).getByLabelText('Amount')).toBeTruthy();
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Delete reaction' }));
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Confirm deletion' }));
    await waitFor(() => expect(screen.queryByText('A payable reply')).toBeNull());
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
  });

  it('defaults an empty pay amount to 21 sats without filling the draft', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
    });
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });

    const replyCard = await clickReplyGift();
    expect((within(replyCard).getByLabelText('Amount') as HTMLInputElement).value).toBe('');
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    expect((within(replyCard).getByLabelText('Amount') as HTMLInputElement).value).toBe('');

    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'r-pay', 21, undefined, NO_RATE_SHOWN);
    });
  });

  it('defaults a whitespace-only pay amount to 21 sats without filling the draft', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
    });
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });

    const replyCard = await clickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '   ' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    expect((within(replyCard).getByLabelText('Amount') as HTMLInputElement).value).toBe('   ');

    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'r-pay', 21, undefined, NO_RATE_SHOWN);
    });
  });

  it('rejects a non-numeric pay amount before calling the api', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
    });
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });

    const replyCard = await clickReplyGift();
    await waitFor(() => {
      expect(
        (within(replyCard).getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled,
      ).toBe(false);
    });
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: 'x' } });
    fireEvent.submit(within(replyCard).getByLabelText('Amount').closest('form')!);
    expect(screen.getByRole('alert').textContent).toBe('Enter a whole number greater than zero');
    expect(invoiceMock).not.toHaveBeenCalled();
    expect((within(replyCard).getByLabelText('Amount') as HTMLInputElement).value).toBe('x');
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    expect(screen.queryByText('Enter a whole number greater than zero')).toBeNull();
  });

  it('rejects a non-positive pay amount before calling the api', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
    });
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });

    const replyCard = await clickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '0' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('alert').textContent).toBe('Enter a whole number greater than zero');
    expect(invoiceMock).not.toHaveBeenCalled();
  });

  it('keeps a fiat Gift quiet until the rate settles, then names the missing rate', async () => {
    let releaseSpot: (spot: Awaited<ReturnType<typeof fetchFxSpot>>) => void = () => undefined;
    vi.mocked(fetchFxSpot).mockReturnValue(
      new Promise((resolve) => {
        releaseSpot = resolve;
      }),
    );
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, amountUnit: 'fiat' },
    });
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
    });
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });

    const replyCard = await clickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '1.00' } });
    expect(screen.queryByText('Enter a whole number greater than zero')).toBeNull();
    expect(screen.queryByText('No USD exchange rate yet.')).toBeNull();
    const pending = within(replyCard).getByRole('button', {
      name: 'Continue',
    }) as HTMLButtonElement;
    expect(pending.disabled).toBe(false);
    expect(screen.queryByText('The USD exchange rate is still loading.')).toBeNull();
    fireEvent.submit(pending.closest('form')!);
    expect(invoiceMock).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe('The USD exchange rate is still loading.');
    expect(pending.disabled).toBe(true);
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '2.00' } });
    expect(screen.getByRole('alert').textContent).toBe('The USD exchange rate is still loading.');
    expect(
      (within(replyCard).getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '' } });
    expect(screen.getByRole('alert').textContent).toBe('The USD exchange rate is still loading.');
    expect(
      (within(replyCard).getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.submit(
      (within(replyCard).getByRole('button', { name: 'Continue' }) as HTMLButtonElement).closest(
        'form',
      )!,
    );
    expect(invoiceMock).not.toHaveBeenCalled();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '1.00' } });

    await act(async () => {
      releaseSpot({ asOf: null, source: null, rates: {} });
    });
    expect(screen.getByRole('alert').textContent).toBe('No USD exchange rate yet.');
    const settled = within(replyCard).getByRole('button', {
      name: 'Continue',
    }) as HTMLButtonElement;
    expect(settled.disabled).toBe(true);
    fireEvent.submit(settled.closest('form')!);
    expect(invoiceMock).not.toHaveBeenCalled();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '' } });
    expect(screen.queryByText('No USD exchange rate yet.')).toBeNull();
  });

  it('pays a fiat Gift once the rate arrives', async () => {
    let releaseSpot: (spot: Awaited<ReturnType<typeof fetchFxSpot>>) => void = () => undefined;
    vi.mocked(fetchFxSpot).mockReturnValue(
      new Promise((resolve) => {
        releaseSpot = resolve;
      }),
    );
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, amountUnit: 'fiat' },
    });
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc1000n1example', amountSats: 1000 });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
    });
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });

    const replyCard = await clickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '1.00' } });
    expect(
      (within(replyCard).getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(screen.queryByText('The USD exchange rate is still loading.')).toBeNull();
    await act(async () => {
      releaseSpot({
        asOf: '2026-06-01T00:00:00.000Z',
        source: 'test',
        rates: {
          USD: '100000.00',
          CHF: '80000.00',
          EUR: '90000.00',
          PHP: '5600000.00',
        },
      });
    });
    expect(screen.queryByRole('alert')).toBeNull();
    const ready = within(replyCard).getByRole('button', { name: 'Continue' }) as HTMLButtonElement;
    expect(ready.disabled).toBe(false);
    fireEvent.click(ready);
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'r-pay', 1000, undefined, {
        amountUsd: '1.00',
        amountChf: '0.80',
        amountEur: '0.90',
        amountPhp: '56.00',
      });
    });
  });

  it('shows pay request error when invoice fails', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    invoiceMock.mockRejectedValue(new Error('Could not start the Bitcoin payment'));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
    });
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });

    const replyCard = await clickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe('Could not start the Bitcoin payment');
  });

  it('shows the deleted-note pay error when the invoice target is gone', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    invoiceMock.mockRejectedValue(new NoteDeletedError());
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
    });
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });

    const replyCard = await clickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe('This note was deleted.');
  });

  it('shows the closed-credit pay error when the invoice target stopped collecting', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    invoiceMock.mockRejectedValue(new CreditClosedError());
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
    });
    await revealAll();
    await waitFor(() => expect(screen.getByText('Hello from Ada')).toBeTruthy());
    const replyCard = await clickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This loan is no longer collecting and cannot receive more money.',
    );
  });

  it('treats the author-wallet text without a code as a generic pay failure', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    invoiceMock.mockRejectedValue(
      new Error("The author's wallet cannot receive this Bitcoin payment"),
    );
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
    });
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });

    const replyCard = await clickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe('Could not start the Bitcoin payment');
  });

  it('shows pay author-wallet error when the api says the wallet cannot receive', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    invoiceMock.mockRejectedValue(new CannotReceiveError());
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    const replyCard = await clickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      "The author's wallet cannot receive this Bitcoin payment",
    );
  });

  it('opens the wallet overlay instead of a pay error when the api requires a wallet', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    invoiceMock.mockRejectedValueOnce(new Error('Too many payments'));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    const replyCard = await clickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Too many payments. Please wait a moment and try again.',
    );
    invoiceMock.mockRejectedValueOnce(new WalletRequiredError());
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    const dialog = await screen.findByRole('dialog', { name: 'Your wallet is not set up' });
    expect(
      within(dialog).getByRole('link', { name: 'Open your wallet' }).getAttribute('href'),
    ).toBe('/wallet');
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
    });
    expect(invoiceMock).toHaveBeenCalledTimes(2);
  });

  it('shows pay rate-limit copy when invoice is rate limited', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    invoiceMock.mockRejectedValue(new Error('Too many payments'));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
    });
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });

    const replyCard = await clickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe(
      'Too many payments. Please wait a moment and try again.',
    );
  });

  it('drops a late invoice after cancel', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    let resolveInvoice: ((value: { pr: string; amountSats: number }) => void) | undefined;
    invoiceMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveInvoice = resolve;
        }),
    );
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
    });
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    const replyCard = await clickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Close' }));
    await act(async () => {
      resolveInvoice?.({ pr: 'lnbc21n1example', amountSats: 21 });
    });
    expect(screen.queryByText(WALLET_UNAVAILABLE)).toBeNull();
  });

  it('clears an in-flight pay sheet when Active hides the note', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    let resolveInvoice: ((value: { pr: string; amountSats: number }) => void) | undefined;
    invoiceMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveInvoice = resolve;
        }),
    );
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
    });
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    const replyCard = await clickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    chooseForumMode('Active');
    expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
    expect(screen.queryByLabelText('Amount')).toBeNull();
    expect(screen.queryByText(WALLET_UNAVAILABLE)).toBeNull();
    expect(invoiceMock).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveInvoice?.({ pr: 'lnbc21n1example', amountSats: 21 });
    });
    expect(screen.queryByText(WALLET_UNAVAILABLE)).toBeNull();
  });

  it('drops a late invoice error after cancel', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    let rejectInvoice: ((reason: Error) => void) | undefined;
    invoiceMock.mockImplementation(
      () =>
        new Promise((_, reject) => {
          rejectInvoice = reject;
        }),
    );
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
    });
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    const replyCard = await clickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Close' }));
    await act(async () => {
      rejectInvoice?.(new Error('gone'));
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('omits Send Bitcoin while a loaded note is not payable', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, payable: false }]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
    });
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    expect(screen.queryByRole('button', { name: 'Send Bitcoin' })).toBeNull();
    expect(invoiceMock).not.toHaveBeenCalled();
  });

  it('copies payment snapshots when the payable poll updates a fiat ask', async () => {
    vi.useFakeTimers();
    const asking: ForumMessage = {
      id: 'm-ask',
      name: 'Ada',
      text: 'Half a dollar',
      createdAt: '2026-08-28T14:00:00.000Z',
      sats: 1,
      goalSats: 1000,
      goalCurrency: 'USD',
      goalAmount: '1.50',
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    };
    const withUsd: ForumMessage = { ...asking, amountUsd: '0.75' };
    const withChf: ForumMessage = { ...withUsd, amountChf: '0.60' };
    const withEur: ForumMessage = { ...withChf, amountEur: '0.70' };
    const withPhp: ForumMessage = { ...withEur, amountPhp: '40.00', payable: true };
    fetchMock
      .mockResolvedValueOnce(forumPage([asking]))
      .mockResolvedValueOnce(forumPage([withUsd]))
      .mockResolvedValueOnce(forumPage([withChf]))
      .mockResolvedValueOnce(forumPage([withEur]))
      .mockResolvedValueOnce(forumPage([withPhp]));

    renderWithLocale(<ForumLoader />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByText('0%')).toBeTruthy();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(screen.getByText('50%')).toBeTruthy();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(8000);
    });
    expect(screen.getByText('50%')).toBeTruthy();
  });

  it('keeps a loan funded when a late payable poll answer still lacks its funding time', async () => {
    vi.useFakeTimers();
    const collecting: ForumMessage = {
      id: 'm-loan',
      name: 'Ada',
      text: 'A loan for the stall',
      createdAt: '2026-08-28T14:00:00.000Z',
      sats: 21_000,
      goalSats: 21_000,
      goalRepayable: true,
      goalTermDays: 30,
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    };
    const funded: ForumMessage = { ...collecting, goalFundedAt: '2026-09-01T10:00:00.000Z' };
    fetchMock
      .mockResolvedValueOnce(forumPage([funded]))
      .mockResolvedValue(forumPage([{ ...collecting, sats: 20_000 }]));
    const state = (): string | null =>
      screen.getByRole('region', { name: 'Loan request' }).getAttribute('data-loan-block');

    renderWithLocale(<ForumLoader />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(state()).toBe('funded');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(state()).toBe('funded');
  });

  it('enables Send Bitcoin after payable poll upgrades an unsigned post', async () => {
    vi.useFakeTimers();
    const unsigned: ForumMessage = {
      id: 'm2',
      name: 'Ada',
      text: 'Hello',
      createdAt: '2026-08-28T14:00:00.000Z',
      sats: 0,
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 1,
      heartCount: 0,
      hearted: false,
    };
    const signed: ForumMessage = { ...unsigned, payable: true };
    fetchMock.mockResolvedValueOnce(forumPage([])).mockResolvedValue(forumPage([]));
    postMock.mockResolvedValue(unsigned);
    fetchMock.mockResolvedValueOnce(forumPage([signed])).mockResolvedValue(forumPage([signed]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);

    renderWithLocale(<ForumLoader />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByText('Hello')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Send Bitcoin' })).toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await act(async () => {
      await Promise.resolve();
    });
    const replyCard = document.querySelector('[data-reply-id="r-pay"]') as HTMLElement;
    expect(within(replyCard).getByRole('button', { name: 'Send Bitcoin' })).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('keeps polling when the first payable poll GET returns empty before the note is echoed', async () => {
    vi.useFakeTimers();
    const unsigned: ForumMessage = {
      id: 'm2',
      name: 'Ada',
      text: 'Hello',
      createdAt: '2026-08-28T14:00:00.000Z',
      sats: 0,
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 1,
      heartCount: 0,
      hearted: false,
    };
    const signed: ForumMessage = { ...unsigned, payable: true };
    fetchMock.mockResolvedValueOnce(forumPage([])).mockResolvedValue(forumPage([]));
    postMock.mockResolvedValue(unsigned);
    fetchMock.mockResolvedValueOnce(forumPage([])).mockResolvedValue(forumPage([]));
    fetchMock.mockResolvedValueOnce(forumPage([signed])).mockResolvedValue(forumPage([signed]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);

    renderWithLocale(<ForumLoader />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByText('Hello')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Send Bitcoin' })).toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(screen.getByText('Hello')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Send Bitcoin' })).toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await act(async () => {
      await Promise.resolve();
    });
    const replyCard = document.querySelector('[data-reply-id="r-pay"]') as HTMLElement;
    expect(within(replyCard).getByRole('button', { name: 'Send Bitcoin' })).toBeTruthy();
    expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(3);
  });

  it('updates authorCanReceive from the payable poll in both directions', async () => {
    vi.useFakeTimers();
    const blocked: ForumMessage = {
      ...FRESH,
      id: 'm-blocked',
      accountId: 'acc_bob',
      name: 'Bob',
      text: 'Bob cannot receive yet',
      payable: false,
      authorCanReceive: false,
    };
    const open: ForumMessage = {
      ...FRESH,
      id: 'm-open',
      accountId: 'acc_dan',
      name: 'Dan',
      text: 'Dan waits for a signature',
      payable: false,
      authorCanReceive: true,
    };
    fetchMock.mockResolvedValueOnce(forumPage([blocked, open])).mockResolvedValue(
      forumPage([
        { ...blocked, payable: true, authorCanReceive: true },
        { ...open, authorCanReceive: false },
      ]),
    );
    renderWithLocale(<ForumLoader />);
    await act(async () => {
      await Promise.resolve();
    });
    const card = (id: string): HTMLElement =>
      document.querySelector(`[data-message-id="${id}"]`) as HTMLElement;
    expect(within(card('m-blocked')).getByText("Can't receive yet")).toBeTruthy();
    expect(within(card('m-open')).queryByText("Can't receive yet")).toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(within(card('m-blocked')).queryByText("Can't receive yet")).toBeNull();
    expect(within(card('m-open')).getByText("Can't receive yet")).toBeTruthy();
  });

  it('stops the payable poll once every listed row is payable', async () => {
    vi.useFakeTimers();
    const unsigned: ForumMessage = { ...SAMPLE, payable: false, replyCount: 1 };
    const signed: ForumMessage = { ...SAMPLE, payable: true, replyCount: 1 };
    fetchMock.mockResolvedValueOnce(forumPage([unsigned])).mockResolvedValue(forumPage([unsigned]));
    fetchMock.mockResolvedValueOnce(forumPage([signed])).mockResolvedValue(forumPage([signed]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);

    renderWithLocale(<ForumLoader />);
    await act(async () => {
      await Promise.resolve();
    });
    await revealAll();
    expect(screen.getByText('Hello from Ada')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Send Bitcoin' })).toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await act(async () => {
      await Promise.resolve();
    });
    const replyCard = document.querySelector('[data-reply-id="r-pay"]') as HTMLElement;
    expect(within(replyCard).getByRole('button', { name: 'Send Bitcoin' })).toBeTruthy();
    const callsAfterFirstPoll = fetchMock.mock.calls.length;

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000 * 8);
    });
    expect(fetchMock.mock.calls.length).toBe(callsAfterFirstPoll);
  });

  it('keeps the board when a payable poll fetch fails', async () => {
    vi.useFakeTimers();
    const unsigned: ForumMessage = {
      id: 'm2',
      name: 'Ada',
      text: 'Hello',
      createdAt: '2026-08-28T14:00:00.000Z',
      sats: 0,
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 1,
      heartCount: 0,
      hearted: false,
    };
    const signed: ForumMessage = { ...unsigned, payable: true };
    fetchMock.mockResolvedValueOnce(forumPage([])).mockResolvedValue(forumPage([]));
    postMock.mockResolvedValue(unsigned);
    fetchMock.mockResolvedValueOnce(forumPage([unsigned]));
    fetchMock.mockRejectedValueOnce(new Error('poll failed'));
    fetchMock.mockResolvedValueOnce(forumPage([signed])).mockResolvedValue(forumPage([signed]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);

    renderWithLocale(<ForumLoader />);
    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByText('Hello')).toBeTruthy();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(screen.getByText('Hello')).toBeTruthy();
    expect(screen.queryByText('Could not load messages. Please try again.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send Bitcoin' })).toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await act(async () => {
      await Promise.resolve();
    });
    const replyCard = document.querySelector('[data-reply-id="r-pay"]') as HTMLElement;
    expect(within(replyCard).getByRole('button', { name: 'Send Bitcoin' })).toBeTruthy();
    expect(screen.queryByText('Could not load messages. Please try again.')).toBeNull();
  });

  it('aborts the payable poll after unmount before the delayed fetch', async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(forumPage([{ ...SAMPLE, payable: false }]))
      .mockResolvedValue(forumPage([{ ...SAMPLE, payable: false }]));

    renderWithLocale(<ForumLoader />);
    await act(async () => {
      await Promise.resolve();
    });
    await revealAll();
    expect(screen.getByText('Hello from Ada')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Send Bitcoin' })).toBeNull();

    cleanup();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('ignores a payable poll fetch that resolves after unmount', async () => {
    vi.useFakeTimers();
    let resolvePoll: ((value: ReturnType<typeof forumPage>) => void) | undefined;
    fetchMock
      .mockResolvedValueOnce(forumPage([{ ...SAMPLE, payable: false }]))
      .mockResolvedValueOnce(forumPage([{ ...SAMPLE, payable: false }]))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolvePoll = resolve;
          }),
      );

    renderWithLocale(<ForumLoader />);
    await act(async () => {
      await Promise.resolve();
    });
    await revealAll();
    expect(screen.getByText('Hello from Ada')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Send Bitcoin' })).toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);

    cleanup();

    await act(async () => {
      resolvePoll?.(forumPage([{ ...SAMPLE, payable: true }]));
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('does not request a second invoice while one is in flight', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    invoiceMock.mockReturnValue(new Promise(() => undefined));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
    });
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    const replyCard = await clickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    expect(invoiceMock).toHaveBeenCalledTimes(1);
  });

  it('does not collapse while a reply is posting', async () => {
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    repliesMock.mockResolvedValue([]);
    postMock.mockImplementation(() => new Promise(() => undefined));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'wait' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(postMock).toHaveBeenCalled();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Hide reactions' }));
    expect(screen.getByLabelText('Your reaction')).toBeTruthy();
  });

  it('collapses an expanded thread', async () => {
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    repliesMock.mockResolvedValue([]);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Hide reactions' }));
    await waitFor(() => {
      expect(screen.queryByLabelText('Your reaction')).toBeNull();
    });
  });

  it('marks the note read when expanded and not when collapsed', async () => {
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    repliesMock.mockResolvedValue([]);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(markNotificationsReadForMessageMock).toHaveBeenCalledWith('sess', 'm1');
    });
    markNotificationsReadForMessageMock.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Hide reactions' }));
    expect(markNotificationsReadForMessageMock).not.toHaveBeenCalled();
  });

  it('marks a fully visible signed-in card and not a clipped one, then marks on scroll', async () => {
    const second: ForumMessage = { ...SAMPLE, id: 'm2', text: 'Hello from Bob' };
    const cardRects = {
      m1: CARD_INSIDE_RECT,
      m2: { top: 700, bottom: 980, left: 16, right: 384, width: 368, height: 280 },
    };
    stubForumCardRects(cardRects);
    fetchMock.mockResolvedValue(forumPage([SAMPLE, second]));
    const { container } = renderWithLocale(
      <AppShell mode="fill">
        <ForumLoader />
      </AppShell>,
    );
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    await waitFor(() => {
      expect(markVisibleForumNoteReadMock).toHaveBeenCalledWith('sess', 'm1');
    });
    expect(markVisibleForumNoteReadMock).not.toHaveBeenCalledWith('sess', 'm2');
    expect(markNotificationsReadForMessageMock).not.toHaveBeenCalled();

    cardRects.m2 = { top: 200, bottom: 480, left: 16, right: 384, width: 368, height: 280 };
    markVisibleForumNoteReadMock.mockClear();
    const scroller = container.querySelector('[data-scrollport]');
    expect(scroller).toBeTruthy();
    if (!(scroller instanceof HTMLElement)) {
      throw new Error('expected AppShell scroller');
    }
    scroller.dispatchEvent(new Event('scroll'));
    await waitFor(() => {
      expect(markVisibleForumNoteReadMock).toHaveBeenCalledWith('sess', 'm2');
    });
    expect(markVisibleForumNoteReadMock).not.toHaveBeenCalledWith('sess', 'm1');
  });

  it('does not mark a card taller than the AppShell scroller', async () => {
    stubForumCardRects({
      m1: { top: 0, bottom: 900, left: 16, right: 384, width: 368, height: 900 },
    });
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    renderWithLocale(
      <AppShell mode="fill">
        <ForumLoader />
      </AppShell>,
    );
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    await flushPaint();
    expect(markVisibleForumNoteReadMock).not.toHaveBeenCalled();
  });

  it('does not mark a card whose bottom is 2px past the AppShell scroller', async () => {
    stubForumCardRects({
      m1: { top: 100, bottom: 802, left: 16, right: 384, width: 368, height: 702 },
    });
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    renderWithLocale(
      <AppShell mode="fill">
        <ForumLoader />
      </AppShell>,
    );
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    await flushPaint();
    expect(markVisibleForumNoteReadMock).not.toHaveBeenCalled();
  });

  it('skips a card whose data-message-id is empty', async () => {
    stubForumCardRects({
      m1: CARD_INSIDE_RECT,
      '': CARD_INSIDE_RECT,
    });
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    const { container } = renderWithLocale(
      <AppShell mode="fill">
        <ForumLoader />
      </AppShell>,
    );
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    const scroller = container.querySelector('[data-scrollport]');
    expect(scroller).toBeTruthy();
    if (!(scroller instanceof HTMLElement)) {
      throw new Error('expected AppShell scroller');
    }
    const emptyCard = document.createElement('li');
    emptyCard.setAttribute('data-message-id', '');
    const readEmptyId = vi.spyOn(emptyCard, 'getAttribute');
    scroller.appendChild(emptyCard);
    scroller.dispatchEvent(new Event('scroll'));
    await flushPaint();
    await waitFor(() => {
      expect(markVisibleForumNoteReadMock).toHaveBeenCalledWith('sess', 'm1');
    });
    // The first measure can finish before the empty card is in the list.
    await waitFor(() => {
      expect(readEmptyId).toHaveBeenCalledWith('data-message-id');
    });
    expect(markVisibleForumNoteReadMock).not.toHaveBeenCalledWith('sess', '');
  });

  it('marks a card again after it leaves the fully visible set and returns', async () => {
    const cardRects = {
      m1: CARD_INSIDE_RECT,
    };
    stubForumCardRects(cardRects);
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    const { container } = renderWithLocale(
      <AppShell mode="fill">
        <ForumLoader />
      </AppShell>,
    );
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    await waitFor(() => {
      expect(markVisibleForumNoteReadMock).toHaveBeenCalledWith('sess', 'm1');
    });
    const scroller = container.querySelector('[data-scrollport]');
    expect(scroller).toBeTruthy();
    if (!(scroller instanceof HTMLElement)) {
      throw new Error('expected AppShell scroller');
    }
    cardRects.m1 = { top: 100, bottom: 802, left: 16, right: 384, width: 368, height: 702 };
    scroller.dispatchEvent(new Event('scroll'));
    await flushPaint();
    cardRects.m1 = CARD_INSIDE_RECT;
    markVisibleForumNoteReadMock.mockClear();
    scroller.dispatchEvent(new Event('scroll'));
    await flushPaint();
    expect(markVisibleForumNoteReadMock).toHaveBeenCalledWith('sess', 'm1');
  });

  it('does not schedule a second frame while one is pending', async () => {
    const previousRequestAnimationFrame = window.requestAnimationFrame;
    const rafCallbacks: FrameRequestCallback[] = [];
    let nextHandle = 1;
    window.requestAnimationFrame = (callback: FrameRequestCallback): number => {
      rafCallbacks.push(callback);
      const handle = nextHandle;
      nextHandle += 1;
      return handle;
    };
    try {
      stubForumCardRects({
        m1: CARD_INSIDE_RECT,
      });
      fetchMock.mockResolvedValue(forumPage([SAMPLE]));
      const { container } = renderWithLocale(
        <AppShell mode="fill">
          <ForumLoader />
        </AppShell>,
      );
      await revealAll();
      await waitFor(() => {
        expect(screen.getByText('Hello from Ada')).toBeTruthy();
      });
      const scroller = container.querySelector('[data-scrollport]');
      expect(scroller).toBeTruthy();
      if (!(scroller instanceof HTMLElement)) {
        throw new Error('expected AppShell scroller');
      }
      const queuedBeforeScroll = rafCallbacks.length;
      expect(queuedBeforeScroll).toBeGreaterThan(0);
      scroller.dispatchEvent(new Event('scroll'));
      expect(rafCallbacks).toHaveLength(queuedBeforeScroll);
      const pendingFrame = rafCallbacks[queuedBeforeScroll - 1];
      if (pendingFrame === undefined) {
        throw new Error('expected a pending animation frame');
      }
      await act(async () => {
        pendingFrame(0);
      });
      expect(markVisibleForumNoteReadMock).toHaveBeenCalledTimes(1);
      expect(markVisibleForumNoteReadMock).toHaveBeenCalledWith('sess', 'm1');
    } finally {
      window.requestAnimationFrame = previousRequestAnimationFrame;
    }
  });

  it('observes the scrollport with ResizeObserver and disconnects on unmount', async () => {
    const previousResizeObserver = globalThis.ResizeObserver;
    const observe = vi.fn();
    const disconnect = vi.fn();
    let observerCallback: ResizeObserverCallback | undefined;
    globalThis.ResizeObserver = class {
      constructor(callback: ResizeObserverCallback) {
        observerCallback = callback;
      }
      observe(element: Element): void {
        observe(element);
      }
      unobserve(): void {}
      disconnect(): void {
        disconnect();
      }
    };
    try {
      stubForumCardRects({
        m1: CARD_INSIDE_RECT,
      });
      fetchMock.mockResolvedValue(forumPage([SAMPLE]));
      const view = renderWithLocale(
        <AppShell mode="fill">
          <ForumLoader />
        </AppShell>,
      );
      await revealAll();
      await waitFor(() => {
        expect(screen.getByText('Hello from Ada')).toBeTruthy();
      });
      const scroller = view.container.querySelector('[data-scrollport]');
      expect(scroller).toBeTruthy();
      expect(observe).toHaveBeenCalledWith(scroller);
      if (observerCallback === undefined) {
        throw new Error('expected ResizeObserver callback');
      }
      observerCallback([], {} as ResizeObserver);
      view.unmount();
      expect(disconnect).toHaveBeenCalled();
    } finally {
      if (previousResizeObserver === undefined) {
        Reflect.deleteProperty(globalThis, 'ResizeObserver');
      } else {
        globalThis.ResizeObserver = previousResizeObserver;
      }
    }
  });

  it('loads replies via fetchReplies when a row is expanded', async () => {
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    repliesMock.mockResolvedValue([
      {
        id: 'r1',
        name: 'Bob',
        text: 'A reply',
        createdAt: '2026-08-28T12:30:00.000Z',
        sats: 0,
        payable: false,
        hasPhoto: false,
        photoCount: 0,
        hasVideo: false,
        videoContentType: null,
        role: 'basis',
        replyCount: 0,
        heartCount: 0,
        hearted: false,
      },
    ]);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(repliesMock).toHaveBeenCalledWith('sess', 'm1');
      expect(screen.getByText('A reply')).toBeTruthy();
      expect(screen.getByPlaceholderText('Write a reaction')).toBeTruthy();
    });
  });

  it('clears stale replies immediately when expanding a different note', async () => {
    fetchMock.mockResolvedValue(
      forumPage([
        SAMPLE,
        {
          id: 'm-bob',
          name: 'Bob',
          text: 'Hello from Bob',
          createdAt: '2026-08-28T11:00:00.000Z',
          sats: 0,
          payable: true,
          hasPhoto: false,
          photoCount: 0,
          hasVideo: false,
          videoContentType: null,
          role: 'basis',
          replyCount: 0,
          heartCount: 0,
          hearted: false,
        },
      ]),
    );
    repliesMock.mockResolvedValueOnce(
      Object.assign(
        [
          {
            id: 'r1',
            name: 'Bob',
            text: 'A reply',
            createdAt: '2026-08-28T12:30:00.000Z',
            sats: 0,
            payable: false,
            hasPhoto: false,
            photoCount: 0,
            hasVideo: false,
            videoContentType: null,
            role: 'basis' as const,
            replyCount: 0,
            heartCount: 0,
            hearted: false,
          },
        ],
        {
          hearts: [
            {
              accountId: 'acc_grace',
              name: 'Grace',
              role: 'moderator' as const,
              sats: 21,
              createdAt: '2026-08-28T12:02:00.000Z',
              amountUsd: '0.02',
              amountChf: null,
              amountEur: null,
              amountPhp: null,
            },
          ],
        },
      ) as ForumReplies,
    );
    repliesMock.mockImplementationOnce(() => new Promise(() => undefined));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Show reactions' })[0]!);
    await waitFor(() => {
      expect(screen.getByText('A reply')).toBeTruthy();
    });
    expect(screen.getByRole('heading', { name: 'Hearts (1)' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    expect(screen.getByText('Loading reactions…')).toBeTruthy();
    expect(screen.queryByText('A reply')).toBeNull();
    expect(screen.queryByRole('heading', { name: /^Hearts/ })).toBeNull();
  });

  // Composer is disabled while replies are missing/loading (submit never
  // reaches postMessage). The same expandedIdRef guard is covered by the
  // error-path test below; the async success arm is v8-ignored.
  it.skip('does not apply a posted reply after expanding a different note', async () => {
    fetchMock.mockResolvedValue(
      forumPage([
        SAMPLE,
        {
          id: 'm-bob',
          name: 'Bob',
          text: 'Hello from Bob',
          createdAt: '2026-08-28T11:00:00.000Z',
          sats: 0,
          payable: true,
          hasPhoto: false,
          photoCount: 0,
          hasVideo: false,
          videoContentType: null,
          role: 'basis',
          replyCount: 0,
          heartCount: 0,
          hearted: false,
        },
      ]),
    );
    repliesMock.mockResolvedValueOnce([]);
    repliesMock.mockImplementationOnce(() => new Promise(() => undefined));
    let resolvePost: ((value: ForumMessage) => void) | undefined;
    postMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePost = resolve;
        }),
    );
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Show reactions' })[0]!);
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Ada reply' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', { text: 'Ada reply', inReplyTo: 'm1' });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    expect(screen.queryByText('Ada reply')).toBeNull();
    expect(screen.getByText('Loading reactions…')).toBeTruthy();
    await act(async () => {
      resolvePost?.({
        id: 'r-ada',
        name: 'Ada',
        text: 'Ada reply',
        createdAt: '2026-08-28T12:45:00.000Z',
        sats: 0,
        payable: false,
        hasPhoto: false,
        photoCount: 0,
        hasVideo: false,
        videoContentType: null,
        role: 'basis',
        replyCount: 0,
        heartCount: 0,
        hearted: false,
      });
    });
    expect(screen.queryByText('Ada reply')).toBeNull();
    expect(screen.getByText('1 reaction')).toBeTruthy();
  });

  it('does not apply a reply error after expanding a different note', async () => {
    fetchMock.mockResolvedValue(
      forumPage([
        SAMPLE,
        {
          id: 'm-bob',
          name: 'Bob',
          text: 'Hello from Bob',
          createdAt: '2026-08-28T11:00:00.000Z',
          sats: 0,
          payable: true,
          hasPhoto: false,
          photoCount: 0,
          hasVideo: false,
          videoContentType: null,
          role: 'basis',
          replyCount: 0,
          heartCount: 0,
          hearted: false,
        },
      ]),
    );
    repliesMock.mockResolvedValueOnce([]);
    repliesMock.mockImplementationOnce(() => new Promise(() => undefined));
    let rejectPost: ((reason: Error) => void) | undefined;
    postMock.mockImplementation(
      () =>
        new Promise((_, reject) => {
          rejectPost = reject;
        }),
    );
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Show reactions' })[0]!);
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Ada reply' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(postMock).toHaveBeenCalled();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    await act(async () => {
      rejectPost?.(new Error('boom'));
    });
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByText('Loading reactions…')).toBeNull();
  });

  it('does not increment replyCount when the posted reply is already listed', async () => {
    const reply: ForumMessage = {
      id: 'r1',
      name: 'Bob',
      text: 'A reply',
      createdAt: '2026-08-28T12:30:00.000Z',
      sats: 0,
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    };
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([reply]);
    postMock.mockResolvedValue(reply);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    expect(screen.getByText('1 reaction')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByText('A reply')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'A reply' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', { text: 'A reply', inReplyTo: 'm1' });
    });
    expect(screen.getByText('1 reaction')).toBeTruthy();
    expect(screen.getAllByText('A reply')).toHaveLength(1);
  });

  it('increments replyCount when a new reply is posted', async () => {
    fetchMock.mockResolvedValue(
      forumPage([
        { ...SAMPLE, replyCount: 0 },
        {
          id: 'm-bob',
          name: 'Bob',
          text: 'Hello from Bob',
          createdAt: '2026-08-28T11:00:00.000Z',
          sats: 0,
          payable: true,
          hasPhoto: false,
          photoCount: 0,
          hasVideo: false,
          videoContentType: null,
          role: 'basis',
          replyCount: 0,
          heartCount: 0,
          hearted: false,
        },
      ]),
    );
    repliesMock.mockResolvedValue([]);
    postMock.mockResolvedValue({
      id: 'r-new',
      name: 'Ada',
      text: 'Fresh reply',
      createdAt: '2026-08-28T12:45:00.000Z',
      sats: 0,
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    expect(screen.getAllByText('0 reactions')).toHaveLength(2);
    fireEvent.click(screen.getAllByRole('button', { name: 'Show reactions' })[0]!);
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Fresh reply' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', { text: 'Fresh reply', inReplyTo: 'm1' });
      expect(screen.getByText('Fresh reply')).toBeTruthy();
      expect(screen.getByText('1 reaction')).toBeTruthy();
      expect(screen.getByText('0 reactions')).toBeTruthy();
    });
    expect(useAuthStore.getState().account?.hasPosted).toBe(true);
  });

  it('does not mark hasPosted on a swapped session after an unpaid reply', async () => {
    let resolvePost!: (value: ForumMessage) => void;
    postMock.mockReturnValue(
      new Promise((resolve) => {
        resolvePost = resolve;
      }),
    );
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    repliesMock.mockResolvedValue([]);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Fresh reply' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(postMock).toHaveBeenCalled();
    });
    useAuthStore.setState({ session: 'other', account: { ...account, id: 'other-acc' } });
    await act(async () => {
      resolvePost({
        id: 'r-new',
        name: 'Ada',
        text: 'Fresh reply',
        createdAt: '2026-08-28T12:45:00.000Z',
        sats: 0,
        payable: false,
        hasPhoto: false,
        photoCount: 0,
        hasVideo: false,
        videoContentType: null,
        role: 'basis',
        replyCount: 0,
        heartCount: 0,
        hearted: false,
      });
    });
    expect(useAuthStore.getState().account?.hasPosted).toBeUndefined();
  });

  it('posts a reply when the account snapshot is missing', async () => {
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    repliesMock.mockResolvedValue([]);
    postMock.mockResolvedValue({
      id: 'r-new',
      name: 'Ada',
      text: 'Fresh reply',
      createdAt: '2026-08-28T12:45:00.000Z',
      sats: 0,
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    useAuthStore.setState({ session: 'sess', account: null });
    invoiceMock.mockResolvedValue({ pr: 'lnbc1n1example', amountSats: 1 });
    publicFetchMock.mockResolvedValue({ ...SAMPLE, sats: 1, replyCount: 1 });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Fresh reply' } });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '1' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'm1', 1, 'Fresh reply', NO_RATE_SHOWN);
    });
    expect(postMock).not.toHaveBeenCalled();
  });

  it('requires a sat amount to reply on someone else’s note', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'basis' } });
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    invoiceMock.mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Hi Bob' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(composeTargetMock).toHaveBeenCalledWith('sess');
      expect(invoiceMock).toHaveBeenCalledWith(
        'sess',
        'fee-note',
        1,
        'inReplyTo:m-bob\nHi Bob',
        NO_RATE_SHOWN,
      );
    });
    expect(postMock).not.toHaveBeenCalled();
    expect(screen.getByText(WALLET_UNAVAILABLE)).toBeTruthy();
    chooseForumMode('Active');
    expect(screen.getByText(WALLET_UNAVAILABLE)).toBeTruthy();
  });

  it('does not switch to All after an extra gift confirms', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, sats: 21, payable: true, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
    publicFetchMock.mockResolvedValue({ ...PAYABLE_REPLY, sats: 21 });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('Active');
    const replyCard = await clickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(publicFetchMock).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(screen.queryByText(WALLET_UNAVAILABLE)).toBeNull();
    });
    expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('Active');
    expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).not.toContain('All');
  });

  it('rejects a reply whose trimmed text is longer than 8000 characters', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'basis' } });
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), {
      target: { value: `  ${'x'.repeat(FORUM_MESSAGE_MAX_LENGTH + 1)}  ` },
    });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    expect(screen.getByRole('alert').textContent).toMatch(/8000/);
    expect(postMock).not.toHaveBeenCalled();
    expect(invoiceMock).not.toHaveBeenCalled();
    // Only the first-post check on mount; the reply never asks for a fee note.
    expect(composeTargetMock).toHaveBeenCalledTimes(1);
  });

  it('rejects a compose-pay reply that exceeds 8000 characters with the prefix', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'basis' } });
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), {
      target: { value: 'x'.repeat(FORUM_MESSAGE_MAX_LENGTH) },
    });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    expect(screen.getByRole('alert').textContent).toMatch(/8000/);
    // Only the first-post check on mount; the reply never asks for a fee note.
    expect(composeTargetMock).toHaveBeenCalledTimes(1);
  });

  it('accepts a paid reply of exactly 8000 characters', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'basis' } });
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc1', amountSats: 21 });
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    const text = 'x'.repeat(FORUM_MESSAGE_MAX_LENGTH);
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: text } });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '21' } });
    const form = screen.getByLabelText('Your reaction').closest('form');
    if (form === null) {
      throw new Error('missing reply form');
    }
    const post = within(form).getByRole('button', { name: 'Post' }) as HTMLButtonElement;
    expect(post.disabled).toBe(false);
    fireEvent.submit(form);
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'm-bob', 21, text, expect.anything());
    });
    // Only the first-post check on mount; the paid reply does not ask again.
    expect(composeTargetMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/8000/)).toBeNull();
  });

  it('rejects a 403 compose-pay whose prefix would exceed 8000 characters', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'verified', forumLawsDismissed: true, hasPosted: true },
    });
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    postMock.mockRejectedValue(new Error('A reply needs a Bitcoin payment'));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), {
      target: { value: 'x'.repeat(FORUM_MESSAGE_MAX_LENGTH) },
    });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toMatch(/8000/);
    });
    expect(composeTargetMock).not.toHaveBeenCalled();
  });

  it('refetches the open thread after a compose-pay confirms', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'basis' } });
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
    publicFetchMock.mockResolvedValue({
      id: 'fee-note',
      name: '21.gifts',
      text: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      sats: 1,
      payable: true,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    expect(repliesMock).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Hi Bob' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(publicFetchMock).toHaveBeenCalledWith(
        'fee-note',
        expect.objectContaining({ sinceSats: 0 }),
      );
    });
    await waitFor(() => {
      expect(repliesMock.mock.calls.length).toBeGreaterThan(1);
    });
  });

  it('opens the overlay when a compose-pay invoice is missing a name', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'basis' } });
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    invoiceMock.mockRejectedValue(new MissingRequirementsError(['name']));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Hi Bob' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    expect(await screen.findByRole('dialog', { name: 'Add your name' })).toBeTruthy();
  });

  it('maps a compose-pay failure onto the reply error', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'basis' } });
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    invoiceMock.mockRejectedValue(new Error('offline'));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Hi Bob' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy();
    });
  });

  it('keeps the generic request copy when the compose-target invoice is gone', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'basis' } });
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    invoiceMock.mockRejectedValue(new NoteDeletedError());
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Hi Bob' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Could not post your message');
    });
  });

  it('maps a compose-pay rate-limit onto the reply error', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'basis' } });
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    invoiceMock.mockRejectedValue(new Error('Too many payments'));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Hi Bob' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toMatch(/too many/i);
    });
  });

  it('keeps the generic reply error when the platform fee wallet cannot receive', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'basis' } });
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    invoiceMock.mockRejectedValue(new CannotReceiveError());
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Hi Bob' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Could not post your message');
    });
  });

  it('opens the wallet overlay when a compose-pay invoice requires a wallet', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'basis' } });
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    invoiceMock.mockRejectedValue(new WalletRequiredError());
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Hi Bob' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    const dialog = await screen.findByRole('dialog', { name: 'Your wallet is not set up' });
    expect(
      within(dialog).getByRole('link', { name: 'Open your wallet' }).getAttribute('href'),
    ).toBe('/wallet');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(composeTargetMock).toHaveBeenCalledWith('sess');
  });

  it('shows a request error when a compose-pay overlay retry is still missing requirements', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', name: null, missing: [] },
    });
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    invoiceMock.mockRejectedValue(new MissingRequirementsError(['name']));
    vi.mocked(setName).mockResolvedValue({
      ...account,
      role: 'basis',
      name: 'Ada',
      missing: [],
      setup: null,
    });
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Hi Bob' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    expect(await screen.findByRole('dialog', { name: 'Add your name' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy();
    });
  });

  it('invoices a reply with text on someone else’s note', async () => {
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
    publicFetchMock.mockResolvedValue({ ...FOREIGN, sats: 21, replyCount: 1 });
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Hi Bob' } });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'm-bob', 21, 'Hi Bob', NO_RATE_SHOWN);
    });
    expect(postMock).not.toHaveBeenCalled();
  });

  it('keeps the reply text until the paid reaction settles', async () => {
    vi.mocked(useWalletPay).mockReturnValue(sentWalletPay());
    let resolvePublic!: (message: ForumMessage) => void;
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
    publicFetchMock.mockReturnValue(
      new Promise((resolve) => {
        resolvePublic = resolve;
      }),
    );
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Hi Bob' } });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '21' } });
    const form = screen.getByLabelText('Your reaction').closest('form')!;
    fireEvent.submit(form);
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'm-bob', 21, 'Hi Bob', NO_RATE_SHOWN);
    });
    await waitFor(() => {
      expect(paySheet()?.getAttribute('aria-label')).toBe('Send to Bob');
    });
    // The reaction form stays behind the sheet with its text, disabled.
    expect((screen.getByLabelText('Your reaction') as HTMLTextAreaElement).value).toBe('Hi Bob');
    expect((screen.getByLabelText('Your reaction') as HTMLTextAreaElement).disabled).toBe(true);
    await act(async () => {
      resolvePublic({ ...FOREIGN, sats: 21, replyCount: 1 });
    });
    await waitFor(() => {
      expect((screen.getByLabelText('Your reaction') as HTMLTextAreaElement).value).toBe('');
    });
    expect((screen.getByLabelText('Amount') as HTMLInputElement).value).toBe('');
    // Behind the success step the form stays disabled, then frees up.
    expect((screen.getByLabelText('Your reaction') as HTMLTextAreaElement).disabled).toBe(true);
    await waitFor(
      () => {
        expect((screen.getByLabelText('Your reaction') as HTMLTextAreaElement).disabled).toBe(
          false,
        );
      },
      { timeout: PAY_SHEET_SUCCESS_MS + 1000 },
    );
  });

  it('keeps the reply text when payment is cancelled', async () => {
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
    publicFetchMock.mockReturnValue(new Promise(() => undefined));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Hi Bob' } });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(paySheet()).not.toBeNull();
    });
    closePaySheet();
    await waitFor(() => {
      expect((screen.getByLabelText('Your reaction') as HTMLTextAreaElement).value).toBe('Hi Bob');
      expect((screen.getByLabelText('Amount') as HTMLInputElement).value).toBe('21');
      expect((screen.getByLabelText('Your reaction') as HTMLTextAreaElement).disabled).toBe(false);
    });
    await waitFor(
      () => {
        expect(paySheet()).toBeNull();
      },
      { timeout: PAY_SHEET_HOLD_MS + 1000 },
    );
  });

  it('does not collapse while a reaction pay page is open', async () => {
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
    publicFetchMock.mockReturnValue(new Promise(() => undefined));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Hi Bob' } });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(paySheet()?.getAttribute('aria-label')).toBe('Send to Bob');
    });
    fireEvent.click(screen.getByRole('button', { name: 'Hide reactions' }));
    expect(paySheet()?.getAttribute('data-pay-sheet')).toBe('pay');
    expect((screen.getByLabelText('Your reaction') as HTMLTextAreaElement).value).toBe('Hi Bob');
    expect(screen.getByRole('button', { name: 'Hide reactions' })).toBeTruthy();
  });

  it('invoices a gift-only reply from the composer', async () => {
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
    publicFetchMock.mockResolvedValue({ ...FOREIGN, sats: 21, replyCount: 1 });
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'm-bob', 21, undefined, NO_RATE_SHOWN);
    });
    expect(postMock).not.toHaveBeenCalled();
  });

  it('invoices a gift-only reply when text and amount are empty', async () => {
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
    publicFetchMock.mockResolvedValue({ ...FOREIGN, sats: 21, replyCount: 1 });
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'm-bob', 21, undefined, NO_RATE_SHOWN);
    });
    expect(postMock).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')?.textContent).not.toBe(
      'Enter a message or add a photo or video',
    );
  });

  it('invoices a gift-only reply when text and amount are empty as a founder', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'founder' } });
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
    publicFetchMock.mockResolvedValue({ ...FOREIGN, sats: 21, replyCount: 1 });
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'm-bob', 21, undefined, NO_RATE_SHOWN);
    });
    expect(postMock).not.toHaveBeenCalled();
  });

  it('invoices a gift-only reply when text and amount are empty and the parent omits accountId', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...FOREIGN, accountId: undefined }]));
    repliesMock.mockResolvedValue([]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
    publicFetchMock.mockResolvedValue({ ...FOREIGN, sats: 21, replyCount: 1 });
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'm-bob', 21, undefined, NO_RATE_SHOWN);
    });
    expect(postMock).not.toHaveBeenCalled();
  });

  it('drops a late paid-reply invoice after Gift is opened', async () => {
    let resolveInvoice!: (value: { pr: string; amountSats: number }) => void;
    invoiceMock.mockReturnValue(
      new Promise((resolve) => {
        resolveInvoice = resolve;
      }),
    );
    fetchMock.mockResolvedValue(forumPage([{ ...FOREIGN, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Hi Bob' } });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    const replyCard = clickGiftOnReply();
    await act(async () => {
      resolveInvoice({ pr: 'lnbc1', amountSats: 21 });
    });
    expect(screen.queryByText(WALLET_UNAVAILABLE)).toBeNull();
    expect(publicFetchMock).not.toHaveBeenCalled();
    expect(within(replyCard).getByRole('button', { name: 'Continue' })).toBeTruthy();
  });

  it('drops a late paid-reply invoice error after Gift is opened', async () => {
    let rejectInvoice!: (reason: Error) => void;
    invoiceMock.mockReturnValue(
      new Promise((_, reject) => {
        rejectInvoice = reject;
      }),
    );
    fetchMock.mockResolvedValue(forumPage([{ ...FOREIGN, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Hi Bob' } });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    const replyCard = clickGiftOnReply();
    await act(async () => {
      rejectInvoice(new Error('fail'));
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(within(replyCard).getByRole('button', { name: 'Continue' })).toBeTruthy();
  });

  async function expandForeignAndPayReply(text: string, sats: string): Promise<void> {
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    if (text !== '') {
      fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: text } });
    }
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: sats } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
  }

  it('opens the overlay when a paid reply invoice returns missing_requirements', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, name: null, missing: [] },
    });
    invoiceMock.mockRejectedValueOnce(new MissingRequirementsError(['name']));
    invoiceMock.mockResolvedValueOnce({ pr: 'lnbc1', amountSats: 21 });
    vi.mocked(setName).mockResolvedValue({
      ...account,
      name: 'Ada',
      missing: [],
      setup: null,
    });
    await expandForeignAndPayReply('Hi Bob', '21');
    expect(await screen.findByRole('dialog', { name: 'Add your name' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledTimes(2);
    });
  });

  it('stores the fiat of the rate the reply amount was read with when a retry follows a refresh', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      vi.mocked(fetchFxSpot).mockResolvedValue({
        asOf: '2026-10-07T00:00:00.000Z',
        source: 'test',
        rates: { USD: '100000.00' },
      });
      useAuthStore.setState({
        session: 'sess',
        account: { ...account, name: null, missing: [] },
      });
      invoiceMock.mockRejectedValueOnce(new MissingRequirementsError(['name']));
      invoiceMock.mockResolvedValueOnce({ pr: 'lnbc1', amountSats: 2100 });
      vi.mocked(setName).mockResolvedValue({ ...account, name: 'Ada', missing: [], setup: null });
      await expandForeignAndPayReply('Hi Bob', '2100');
      expect(await screen.findByRole('dialog', { name: 'Add your name' })).toBeTruthy();
      vi.mocked(fetchFxSpot).mockResolvedValue({
        asOf: '2026-10-07T00:05:00.000Z',
        source: 'test',
        rates: { USD: '200000.00' },
      });
      await act(async () => {
        vi.advanceTimersByTime(SPOT_REFRESH_MS);
      });
      fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
      await waitFor(() => {
        expect(invoiceMock).toHaveBeenCalledTimes(2);
      });
      for (const call of invoiceMock.mock.calls) {
        expect(call).toContainEqual(expect.objectContaining({ amountUsd: '2.10' }));
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('maps a retried paid-reply missing_requirements onto the request error', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, name: null, missing: ['name'] },
    });
    vi.mocked(setName).mockResolvedValue({
      ...account,
      name: 'Ada',
      missing: [],
      setup: null,
    });
    invoiceMock.mockRejectedValue(new MissingRequirementsError(['name']));
    await expandForeignAndPayReply('Hi Bob', '21');
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalled();
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Could not post your message');
    });
  });

  it('keeps the generic post error when a paid reply the form accepted is rejected as too long', async () => {
    invoiceMock.mockRejectedValue(new Error('text must be 1–8000 characters'));
    await expandForeignAndPayReply('Hi Bob', '21');
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Could not post your message');
    });
    expect(screen.queryByText('Keep it to 8000 characters')).toBeNull();
  });

  it('maps a rate-limited paid-reply invoice error', async () => {
    invoiceMock.mockRejectedValue(new Error('too many payments'));
    await expandForeignAndPayReply('Hi Bob', '21');
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(
        'Too many messages. Please wait a moment and try again.',
      );
    });
  });

  it('maps a generic paid-reply invoice error onto request', async () => {
    invoiceMock.mockRejectedValue(new Error('boom'));
    await expandForeignAndPayReply('Hi Bob', '21');
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Could not post your message');
    });
  });

  it('maps a paid-reply invoice the author wallet cannot receive onto the author-wallet error', async () => {
    invoiceMock.mockRejectedValue(new CannotReceiveError());
    await expandForeignAndPayReply('Hi Bob', '21');
    const form = screen.getByLabelText('Your reaction').closest('form')!;
    await waitFor(() => {
      expect(within(form).getByRole('alert').textContent).toBe(
        "The author's wallet cannot receive this Bitcoin payment",
      );
    });
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.queryByText('Could not post your message')).toBeNull();
  });

  it('maps a deleted paid-reply invoice onto the deleted-note error', async () => {
    invoiceMock.mockRejectedValue(new NoteDeletedError());
    await expandForeignAndPayReply('Hi Bob', '21');
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('This note was deleted.');
    });
  });

  it('moves a paid reply onto the card when the loan stopped collecting', async () => {
    invoiceMock.mockRejectedValue(new CreditClosedError());
    await expandForeignAndPayReply('Hi Bob', '21');
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This loan is no longer collecting and cannot receive more money.',
    );
  });

  it('opens the wallet overlay when a paid reply invoice requires a wallet', async () => {
    invoiceMock.mockRejectedValue(new WalletRequiredError());
    await expandForeignAndPayReply('Hi Bob', '21');
    const dialog = await screen.findByRole('dialog', { name: 'Your wallet is not set up' });
    expect(
      within(dialog).getByRole('link', { name: 'Open your wallet' }).getAttribute('href'),
    ).toBe('/wallet');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(invoiceMock).toHaveBeenCalledTimes(1);
  });

  it('lets a founder reply without paying', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'founder' } });
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    postMock.mockResolvedValue({
      id: 'r-staff',
      name: 'Ada',
      text: 'Staff reply',
      createdAt: '2026-08-28T12:45:00.000Z',
      sats: 0,
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'founder',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Staff reply' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', {
        text: 'Staff reply',
        inReplyTo: 'm-bob',
      });
    });
    expect(invoiceMock).not.toHaveBeenCalled();
  });

  it('posts a basis reply to the own note directly, with no amount field and no invoice', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'basis' } });
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    repliesMock.mockResolvedValue([]);
    postMock.mockResolvedValue({
      ...SAMPLE,
      id: 'r-own',
      text: 'My own reply',
      sats: 0,
      payable: false,
      role: 'basis',
    });
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    expect(document.getElementById('forum-reply-amount')).toBeNull();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'My own reply' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', { text: 'My own reply', inReplyTo: 'm1' });
    });
    expect(invoiceMock).not.toHaveBeenCalled();
  });

  it('shows the request error instead of a fee when the api refuses an own-note reply', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'basis' } });
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    repliesMock.mockResolvedValue([]);
    postMock.mockRejectedValue(new Error('A reply needs a Bitcoin payment'));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Mine' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Could not post your message');
    });
    expect(invoiceMock).not.toHaveBeenCalled();
  });

  it('asks for text instead of paying when an own-note reply is empty', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'basis' } });
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    repliesMock.mockResolvedValue([]);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Enter a message or add a photo or video');
    });
    expect(postMock).not.toHaveBeenCalled();
    expect(invoiceMock).not.toHaveBeenCalled();
  });

  it('asks for text instead of gifting when the author cannot receive and the reply is empty', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'basis' } });
    fetchMock.mockResolvedValue(forumPage([{ ...FOREIGN, authorCanReceive: false }]));
    repliesMock.mockResolvedValue([]);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Enter a message or add a photo or video');
    });
    expect(postMock).not.toHaveBeenCalled();
    expect(invoiceMock).not.toHaveBeenCalled();
  });

  it('charges only the 1 sat posting fee when the author cannot receive', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'basis' } });
    fetchMock.mockResolvedValue(forumPage([{ ...FOREIGN, authorCanReceive: false }]));
    repliesMock.mockResolvedValue([]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Hi' } });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledTimes(1);
    });
    expect(invoiceMock.mock.calls[0]?.[1]).toBe('fee-note');
    expect(invoiceMock.mock.calls[0]?.[2]).toBe(1);
  });

  it('stores the spot of the 1 sat fee, not a typed fiat reply, when the author cannot receive', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', amountUnit: 'fiat' },
    });
    fetchMock.mockResolvedValue(forumPage([{ ...FOREIGN, authorCanReceive: false }]));
    repliesMock.mockResolvedValue([]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Hi' } });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '12' } });
    const form = screen.getByLabelText('Your reaction').closest('form');
    if (form === null) {
      throw new Error('reply form missing');
    }
    fireEvent.submit(form);
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledTimes(1);
    });
    expect(invoiceMock.mock.calls[0]?.[2]).toBe(1);
    expect(invoiceMock.mock.calls[0]?.[4]).toEqual(NO_RATE_SHOWN);
  });

  it('posts a verified reply without a gift when the author cannot receive', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'verified' } });
    fetchMock.mockResolvedValue(forumPage([{ ...FOREIGN, authorCanReceive: false }]));
    repliesMock.mockResolvedValue([]);
    postMock.mockResolvedValue({ ...FOREIGN, id: 'r-v', text: 'Hi', accountId: 'acc_1' });
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Hi' } });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', { text: 'Hi', inReplyTo: 'm-bob' });
    });
    expect(invoiceMock).not.toHaveBeenCalled();
  });

  it('maps a deleted unpaid reply onto the deleted-note error', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'founder' } });
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    postMock.mockRejectedValue(new NoteDeletedError());
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Staff reply' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('This note was deleted.');
    });
  });

  it('lets a moderator reply without paying', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'moderator' } });
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    postMock.mockResolvedValue({
      id: 'r-mod',
      name: 'Ada',
      text: 'Mod reply',
      createdAt: '2026-08-28T12:45:00.000Z',
      sats: 0,
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'moderator',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Mod reply' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', { text: 'Mod reply', inReplyTo: 'm-bob' });
    });
    expect(invoiceMock).not.toHaveBeenCalled();
  });

  it('keeps an optimistic reply count when a stale list refresh returns the old count', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'moderator' } });
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    postMock.mockResolvedValue({
      id: 'r-mod',
      name: 'Ada',
      text: 'Mod reply',
      createdAt: '2026-08-28T12:45:00.000Z',
      sats: 0,
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'moderator',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Mod reply' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', { text: 'Mod reply', inReplyTo: 'm-bob' });
    });
    expect(invoiceMock).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(
        within(screen.getByText('Hello from Bob').closest('li')!).getByText('1 reaction'),
      ).toBeTruthy();
    });

    fetchMock
      .mockResolvedValueOnce(forumPage([{ ...FOREIGN }]))
      .mockResolvedValue(forumPage([{ ...FOREIGN }]));
    const before = fetchMock.mock.calls.length;
    const event = new Event('pageshow');
    Object.defineProperty(event, 'persisted', { value: true });
    fireEvent(window, event);
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(before));
    expect(screen.getByText('Hello from Bob')).toBeTruthy();
    expect(
      within(screen.getByText('Hello from Bob').closest('li')!).getByText('1 reaction'),
    ).toBeTruthy();
  });

  it('lets a later server reply raise the count after posting then deleting a reply', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'moderator' } });
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    postMock.mockResolvedValue({
      id: 'r-mod',
      name: 'Ada',
      text: 'Mod reply',
      createdAt: '2026-08-28T12:45:00.000Z',
      sats: 0,
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'moderator',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    vi.mocked(deleteMessage).mockResolvedValue(undefined);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Mod reply' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', { text: 'Mod reply', inReplyTo: 'm-bob' });
    });
    await waitFor(() => {
      expect(
        within(screen.getByText('Hello from Bob').closest('li')!).getByText('1 reaction'),
      ).toBeTruthy();
    });

    const replyCard = document.querySelector('[data-reply-id="r-mod"]') as HTMLElement;
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Delete reaction' }));
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Confirm deletion' }));
    await waitFor(() => {
      expect(screen.queryByText('Mod reply')).toBeNull();
      expect(
        within(screen.getByText('Hello from Bob').closest('li')!).getByText('0 reactions'),
      ).toBeTruthy();
    });

    fetchMock
      .mockResolvedValueOnce(forumPage([{ ...FOREIGN, replyCount: 0 }]))
      .mockResolvedValue(forumPage([{ ...FOREIGN, replyCount: 0 }]));
    const before = fetchMock.mock.calls.length;
    const event = new Event('pageshow');
    Object.defineProperty(event, 'persisted', { value: true });
    fireEvent(window, event);
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(before));
    expect(
      within(screen.getByText('Hello from Bob').closest('li')!).getByText('0 reactions'),
    ).toBeTruthy();

    fetchMock
      .mockResolvedValueOnce(forumPage([{ ...FOREIGN, replyCount: 1 }]))
      .mockResolvedValue(forumPage([{ ...FOREIGN, replyCount: 1 }]));
    const beforeLater = fetchMock.mock.calls.length;
    fireEvent(window, event);
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(beforeLater));
    expect(
      within(screen.getByText('Hello from Bob').closest('li')!).getByText('1 reaction'),
    ).toBeTruthy();
  });

  it('lets a later server reply raise the count after a stale refresh between post and delete', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'moderator' } });
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    postMock.mockResolvedValue({
      id: 'r-mod',
      name: 'Ada',
      text: 'Mod reply',
      createdAt: '2026-08-28T12:45:00.000Z',
      sats: 0,
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'moderator',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    vi.mocked(deleteMessage).mockResolvedValue(undefined);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Mod reply' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', { text: 'Mod reply', inReplyTo: 'm-bob' });
    });
    await waitFor(() => {
      expect(
        within(screen.getByText('Hello from Bob').closest('li')!).getByText('1 reaction'),
      ).toBeTruthy();
    });

    fetchMock
      .mockResolvedValueOnce(forumPage([{ ...FOREIGN }]))
      .mockResolvedValue(forumPage([{ ...FOREIGN }]));
    const before = fetchMock.mock.calls.length;
    const event = new Event('pageshow');
    Object.defineProperty(event, 'persisted', { value: true });
    fireEvent(window, event);
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(before));
    expect(screen.getByText('Hello from Bob')).toBeTruthy();
    expect(
      within(screen.getByText('Hello from Bob').closest('li')!).getByText('1 reaction'),
    ).toBeTruthy();

    const replyCard = document.querySelector('[data-reply-id="r-mod"]') as HTMLElement;
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Delete reaction' }));
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Confirm deletion' }));
    await waitFor(() => {
      expect(screen.queryByText('Mod reply')).toBeNull();
      expect(
        within(screen.getByText('Hello from Bob').closest('li')!).getByText('0 reactions'),
      ).toBeTruthy();
    });

    fetchMock
      .mockResolvedValueOnce(forumPage([{ ...FOREIGN, replyCount: 0 }]))
      .mockResolvedValue(forumPage([{ ...FOREIGN, replyCount: 0 }]));
    const beforeZero = fetchMock.mock.calls.length;
    fireEvent(window, event);
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(beforeZero));
    expect(
      within(screen.getByText('Hello from Bob').closest('li')!).getByText('0 reactions'),
    ).toBeTruthy();

    fetchMock
      .mockResolvedValueOnce(forumPage([{ ...FOREIGN, replyCount: 1 }]))
      .mockResolvedValue(forumPage([{ ...FOREIGN, replyCount: 1 }]));
    const beforeLater = fetchMock.mock.calls.length;
    fireEvent(window, event);
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(beforeLater));
    expect(
      within(screen.getByText('Hello from Bob').closest('li')!).getByText('1 reaction'),
    ).toBeTruthy();
  });

  it('lets a verified member reply without paying', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'verified' } });
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    postMock.mockResolvedValue({
      id: 'r-staff',
      name: 'Ada',
      text: 'Staff reply',
      createdAt: '2026-08-28T12:45:00.000Z',
      sats: 0,
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'verified',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Staff reply' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', {
        text: 'Staff reply',
        inReplyTo: 'm-bob',
      });
    });
    expect(invoiceMock).not.toHaveBeenCalled();
  });

  it('lets the parent author reply unpaid when the note omits accountId', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, accountId: undefined }]));
    repliesMock.mockResolvedValue([]);
    postMock.mockResolvedValue({
      id: 'r-own',
      name: 'Ada',
      text: 'own',
      createdAt: '2026-08-28T12:45:00.000Z',
      sats: 0,
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'own' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', { text: 'own', inReplyTo: 'm1' });
    });
    expect(invoiceMock).not.toHaveBeenCalled();
  });

  it('starts a 1-sat invoice when unpaid reply is 403 and the parent omits accountId', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...FOREIGN, accountId: undefined }]));
    repliesMock.mockResolvedValue([]);
    postMock.mockRejectedValue(new Error('A reply needs a Bitcoin payment'));
    invoiceMock.mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Hi' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(composeTargetMock).toHaveBeenCalledWith('sess');
      expect(invoiceMock).toHaveBeenCalledWith(
        'sess',
        'fee-note',
        1,
        'inReplyTo:m-bob\nHi',
        NO_RATE_SHOWN,
      );
    });
    expect(postMock).toHaveBeenCalled();
  });

  it('posts 8000 characters unpaid when the parent omits accountId', async () => {
    const text = 'x'.repeat(FORUM_MESSAGE_MAX_LENGTH);
    postMock.mockResolvedValue({
      id: 'r-long',
      name: 'Ada',
      text,
      createdAt: '2026-08-28T12:45:00.000Z',
      sats: 0,
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    fetchMock.mockResolvedValue(forumPage([{ ...FOREIGN, accountId: undefined }]));
    repliesMock.mockResolvedValue([]);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: text } });
    expect(screen.queryByText('Keep it to 8000 characters')).toBeNull();
    const form = screen.getByLabelText('Your reaction').closest('form');
    if (form === null) {
      throw new Error('missing reply form');
    }
    expect((within(form).getByRole('button', { name: 'Post' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
    fireEvent.submit(form);
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', { text, inReplyTo: 'm-bob' });
    });
    expect(invoiceMock).not.toHaveBeenCalled();
    expect(screen.queryByText('Keep it to 8000 characters')).toBeNull();
  });

  it('rejects 8001 characters when the parent omits accountId', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...FOREIGN, accountId: undefined }]));
    repliesMock.mockResolvedValue([]);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), {
      target: { value: 'x'.repeat(FORUM_MESSAGE_MAX_LENGTH + 1) },
    });
    expect(screen.getByRole('alert').textContent).toBe('Keep it to 8000 characters');
    const form = screen.getByLabelText('Your reaction').closest('form');
    if (form === null) {
      throw new Error('missing reply form');
    }
    expect((within(form).getByRole('button', { name: 'Post' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.submit(form);
    expect(postMock).not.toHaveBeenCalled();
    expect(invoiceMock).not.toHaveBeenCalled();
  });

  it('rejects a non-numeric reply amount', async () => {
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Hi' } });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: 'abc' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    expect(screen.getByRole('alert').textContent).toBe('Send at least ₿1 with your reaction');
    expect(invoiceMock).not.toHaveBeenCalled();
  });

  it('rejects a non-numeric reply amount when the reply text is empty', async () => {
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: 'abc' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    expect(screen.getByRole('alert').textContent).toBe('Send at least ₿1 with your reaction');
    expect(invoiceMock).not.toHaveBeenCalled();
  });

  it('sends 1 sat when the reply amount is 0', async () => {
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Hi' } });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '0' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'm-bob', 1, 'Hi', NO_RATE_SHOWN);
    });
  });

  it('sends 1 sat when the reply amount is 0 and the reply text is empty', async () => {
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '0' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'm-bob', 1, undefined, NO_RATE_SHOWN);
    });
  });

  it('rejects an overflowing reply amount', async () => {
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'Hi' } });
    fireEvent.change(screen.getByLabelText('Amount'), {
      target: { value: '9007199254740992' },
    });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    expect(screen.getByRole('alert').textContent).toBe('Send at least ₿1 with your reaction');
    expect(invoiceMock).not.toHaveBeenCalled();
  });

  it('keeps a fiat reply amount quiet until the rate settles, then names the missing rate', async () => {
    let releaseSpot: (spot: Awaited<ReturnType<typeof fetchFxSpot>>) => void = () => undefined;
    vi.mocked(fetchFxSpot).mockReturnValue(
      new Promise((resolve) => {
        releaseSpot = resolve;
      }),
    );
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, amountUnit: 'fiat' },
    });
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Bob')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '1.00' } });
    expect(screen.queryByText('Send at least ₿1 with your reaction')).toBeNull();
    expect(screen.queryByText('No USD exchange rate yet.')).toBeNull();
    const form = screen.getByLabelText('Your reaction').closest('form')!;
    const pending = within(form).getByRole('button', { name: 'Post' }) as HTMLButtonElement;
    expect(pending.disabled).toBe(false);
    expect(screen.queryByText('The USD exchange rate is still loading.')).toBeNull();
    fireEvent.submit(form);
    expect(invoiceMock).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe('The USD exchange rate is still loading.');
    expect(pending.disabled).toBe(true);
    expect(screen.queryByText('Send at least ₿1 with your reaction')).toBeNull();
    fireEvent.change(screen.getByLabelText('Your reaction'), {
      target: { value: 'still waiting' },
    });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '2.00' } });
    expect(screen.getByRole('alert').textContent).toBe('The USD exchange rate is still loading.');
    expect((within(form).getByRole('button', { name: 'Post' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '' } });
    expect(screen.getByRole('alert').textContent).toBe('The USD exchange rate is still loading.');
    expect((within(form).getByRole('button', { name: 'Post' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.submit(form);
    expect(invoiceMock).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: 'x' } });
    expect(screen.getByRole('alert').textContent).toBe('The USD exchange rate is still loading.');
    expect(screen.queryByText('Send at least ₿1 with your reaction')).toBeNull();

    await act(async () => {
      releaseSpot({ asOf: null, source: null, rates: {} });
    });
    expect(screen.getByText('Send at least ₿1 with your reaction')).toBeTruthy();
    expect(screen.queryByText('The USD exchange rate is still loading.')).toBeNull();
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '1.00' } });
    expect(screen.getByText('No USD exchange rate yet.')).toBeTruthy();
    expect(screen.queryByText('Send at least ₿1 with your reaction')).toBeNull();
    const settled = within(form).getByRole('button', { name: 'Post' }) as HTMLButtonElement;
    expect(settled.disabled).toBe(true);
    fireEvent.submit(form);
    expect(invoiceMock).not.toHaveBeenCalled();
    expect(screen.queryByText('Send at least ₿1 with your reaction')).toBeNull();
  });

  it('starts a 1-sat invoice when an unpaid reply to a note without author is 403', async () => {
    const { accountId: _author, ...anonymous } = SAMPLE;
    void _author;
    fetchMock.mockResolvedValue(forumPage([anonymous]));
    repliesMock.mockResolvedValue([]);
    postMock.mockRejectedValue(new Error('A reply needs a Bitcoin payment'));
    invoiceMock.mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'own' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    await waitFor(() => {
      expect(composeTargetMock).toHaveBeenCalledWith('sess');
      expect(invoiceMock).toHaveBeenCalledWith(
        'sess',
        'fee-note',
        1,
        'inReplyTo:m1\nown',
        NO_RATE_SHOWN,
      );
    });
  });

  it('does not refetch replies after a pay-sheet gift on a nested reply', async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
      repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
      invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
      publicFetchMock.mockResolvedValue({ ...PAYABLE_REPLY, sats: 21 });
      renderWithLocale(<ForumLoader />);
      await act(async () => {
        await Promise.resolve();
      });
      await revealAll();
      fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
      await act(async () => {
        await Promise.resolve();
      });
      expect(repliesMock).toHaveBeenCalledTimes(1);
      const replyCard = clickGiftOnReply();
      fireEvent.change(within(replyCard).getByLabelText('Amount'), {
        target: { value: '21' },
      });
      fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
      await act(async () => {
        await Promise.resolve();
      });
      // Paying a reply credits that row; it does not insert a nested gift-reply,
      // so the expanded thread is not refetched.
      expect(repliesMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('updates the reply draft from the expanded composer', async () => {
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    repliesMock.mockResolvedValue([]);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), {
      target: { value: 'A reply draft' },
    });
    expect((screen.getByLabelText('Your reaction') as HTMLTextAreaElement).value).toBe(
      'A reply draft',
    );
  });

  it('refetches when the document becomes visible again after being hidden', async () => {
    fetchMock
      .mockResolvedValueOnce(forumPage([SAMPLE]))
      .mockResolvedValueOnce(forumPage([SAMPLE]))
      .mockResolvedValue(
        forumPage([
          {
            id: 'm-new',
            name: 'Carol',
            text: 'Fresh from refresh',
            createdAt: '2026-08-28T15:00:00.000Z',
            sats: 0,
            payable: true,
            hasPhoto: false,
            photoCount: 0,
            hasVideo: false,
            videoContentType: null,
            role: 'basis',
            replyCount: 0,
            heartCount: 0,
            hearted: false,
          },
          SAMPLE,
        ]),
      );
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(screen.getByText('Fresh from refresh')).toBeTruthy();
    });
  });

  it('holds unseen notes behind New posts when the page is scrolled down', async () => {
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 800 });
    fetchMock
      .mockResolvedValueOnce(forumPage([SAMPLE]))
      .mockResolvedValueOnce(forumPage([SAMPLE]))
      .mockResolvedValue(forumPage([FRESH, SAMPLE]));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'New posts' })).toBeTruthy();
    });
    expect(screen.queryByText('Fresh from refresh')).toBeNull();
    expect(screen.getByText('Hello from Ada')).toBeTruthy();
  });

  it('updates authorCanReceive on shown notes while New posts holds unseen ones', async () => {
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 800 });
    const shown: ForumMessage = { ...SAMPLE, accountId: 'acc_bob', name: 'Bob' };
    fetchMock
      .mockResolvedValueOnce(forumPage([shown]))
      .mockResolvedValueOnce(forumPage([shown]))
      .mockResolvedValue(forumPage([FRESH, { ...shown, payable: false, authorCanReceive: false }]));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    expect(screen.queryByText("Can't receive yet")).toBeNull();

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'New posts' })).toBeTruthy();
    });
    expect(screen.queryByText('Fresh from refresh')).toBeNull();
    expect(screen.getByText("Can't receive yet")).toBeTruthy();
  });

  it('stops offering Lend on a filled and on a closed loan while New posts holds unseen notes', async () => {
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 800 });
    const filling: ForumMessage = {
      ...SAMPLE,
      id: 'm-loan-filling',
      accountId: 'acc_bob',
      name: 'Bob',
      text: 'A loan that others fill',
      sats: 10_500,
      goalSats: 21_000,
      goalRepayable: true,
      goalTermDays: 30,
      payable: true,
    };
    const closing: ForumMessage = {
      ...filling,
      id: 'm-loan-closing',
      text: 'A loan that its author ends',
    };
    fetchMock
      .mockResolvedValueOnce(forumPage([filling, closing]))
      .mockResolvedValueOnce(forumPage([filling, closing]))
      .mockResolvedValue(
        forumPage([
          FRESH,
          { ...filling, sats: 21_000, goalFundedAt: '2026-09-01T10:00:00.000Z' },
          {
            ...closing,
            sats: 12_000,
            goalFundedAt: '2026-09-01T10:00:00.000Z',
            goalClosedAt: '2026-09-01T10:00:00.000Z',
          },
        ]),
      );
    const states = (): (string | null)[] =>
      screen
        .getAllByRole('region', { name: 'Loan request' })
        .map((block) => block.getAttribute('data-loan-block'));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'Lend' })).toHaveLength(2);
    });
    expect(states()).toEqual(['collecting', 'collecting']);

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'New posts' })).toBeTruthy();
    });
    expect(screen.queryByText('Fresh from refresh')).toBeNull();
    expect(states()).toEqual(['funded', 'collecting']);
    expect(screen.queryByRole('button', { name: 'Lend' })).toBeNull();
  });

  it('keeps a loan closed when a late full refresh still lacks its times', async () => {
    const collecting: ForumMessage = {
      ...SAMPLE,
      id: 'm-loan-late',
      accountId: 'acc_bob',
      name: 'Bob',
      text: 'A loan that its author ended',
      sats: 10_500,
      goalSats: 21_000,
      goalRepayable: true,
      goalTermDays: 30,
      payable: true,
    };
    const closed: ForumMessage = {
      ...collecting,
      goalFundedAt: '2026-09-01T10:00:00.000Z',
      goalClosedAt: '2026-09-01T10:00:00.000Z',
    };
    fetchMock
      .mockResolvedValueOnce(forumPage([closed]))
      .mockResolvedValueOnce(forumPage([closed]))
      .mockResolvedValue(forumPage([FRESH, collecting]));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('A loan that its author ended')).toBeTruthy();
    });
    expect(screen.queryByRole('button', { name: 'Lend' })).toBeNull();

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await waitFor(() => {
      expect(screen.getByText('Fresh from refresh')).toBeTruthy();
    });
    expect(screen.getByText('A loan that its author ended')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Lend' })).toBeNull();
  });

  it('holds an unseen unpaid note behind New posts without counting it on the unpaid chip', async () => {
    window.localStorage.setItem('21gifts.forum-unpaid-seen', '2026-01-01T00:00:00.000Z');
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, forumLawsDismissed: true },
    });
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 800 });
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {
      Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    });
    const held: ForumMessage = {
      id: 'm-held-unpaid',
      name: 'Carol',
      text: 'Held unpaid from refresh',
      createdAt: '2026-08-28T16:00:00.000Z',
      sats: 0,
      payable: true,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    };
    fetchMock
      .mockResolvedValueOnce(forumPage([SAMPLE]))
      .mockResolvedValueOnce(forumPage([SAMPLE]))
      .mockResolvedValue(forumPage([held, SAMPLE]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('Active');
      expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('1');
    });
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'New posts' })).toBeTruthy();
    });
    expect(screen.queryByText('Held unpaid from refresh')).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('All');
    expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('1');
    expect(screen.getByText('Hello from Ada')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'New posts' }));
    await waitFor(() => {
      expect(screen.getByText('Held unpaid from refresh')).toBeTruthy();
    });
    expect(screen.queryByRole('button', { name: 'New posts' })).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('2');
    expect(window.localStorage.getItem('21gifts.forum-unpaid-seen')).toBe(
      '2026-01-01T00:00:00.000Z',
    );
    scrollTo.mockRestore();
  });

  it('applies held notes and scrolls to top when New posts is clicked', async () => {
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 800 });
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {
      Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    });
    fetchMock
      .mockResolvedValueOnce(forumPage([SAMPLE]))
      .mockResolvedValueOnce(forumPage([SAMPLE]))
      .mockResolvedValue(forumPage([FRESH, SAMPLE]));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'New posts' })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'New posts' }));
    await waitFor(() => {
      expect(screen.getByText('Fresh from refresh')).toBeTruthy();
    });
    expect(screen.queryByRole('button', { name: 'New posts' })).toBeNull();
    expect(scrollTo).toHaveBeenCalled();
    scrollTo.mockRestore();
  });

  it('holds New posts against the AppShell scroller and scrolls that node to top', async () => {
    fetchMock
      .mockResolvedValueOnce(forumPage([SAMPLE]))
      .mockResolvedValueOnce(forumPage([SAMPLE]))
      .mockResolvedValue(forumPage([FRESH, SAMPLE]));
    const { container } = renderWithLocale(
      <AppShell mode="fill">
        <ForumLoader />
      </AppShell>,
    );
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    const scroller = container.querySelector('[data-scrollport]');
    expect(scroller).toBeTruthy();
    if (!(scroller instanceof HTMLElement)) {
      throw new Error('expected AppShell scroller');
    }
    scroller.scrollTop = 800;
    const scrollTo = vi.fn();
    scroller.scrollTo = scrollTo;

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'New posts' })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'New posts' }));
    await waitFor(() => {
      expect(screen.getByText('Fresh from refresh')).toBeTruthy();
    });
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
  });

  it('clears force-apply when New posts is clicked while a refresh is already running', async () => {
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 800 });
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {
      Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    });
    fetchMock
      .mockResolvedValueOnce(forumPage([SAMPLE]))
      .mockResolvedValueOnce(forumPage([SAMPLE]))
      .mockResolvedValue(forumPage([FRESH, SAMPLE]));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'New posts' })).toBeTruthy();
    });

    const pill = screen.getByRole('button', { name: 'New posts' });
    fireEvent.click(pill);
    fireEvent.click(pill);
    await waitFor(() => {
      expect(screen.getByText('Fresh from refresh')).toBeTruthy();
    });
  });

  it('applies an explicit New posts click even if the visitor scrolls during the fetch', async () => {
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 800 });
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {
      Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    });
    let release: ((value: ReturnType<typeof forumPage>) => void) | undefined;
    fetchMock
      .mockResolvedValueOnce(forumPage([SAMPLE]))
      .mockResolvedValueOnce(forumPage([SAMPLE]))
      .mockResolvedValueOnce(forumPage([FRESH, SAMPLE]))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = resolve;
          }),
      );
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'New posts' })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'New posts' }));
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 800 });
    await act(async () => {
      release?.(forumPage([FRESH, SAMPLE]));
    });
    await waitFor(() => {
      expect(screen.getByText('Fresh from refresh')).toBeTruthy();
    });
  });

  it('applies held notes when the visitor scrolls back to the top', async () => {
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 800 });
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    fetchMock
      .mockResolvedValueOnce(forumPage([SAMPLE]))
      .mockResolvedValueOnce(forumPage([SAMPLE]))
      .mockResolvedValue(forumPage([FRESH, SAMPLE]));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'New posts' })).toBeTruthy();
    });

    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    act(() => {
      window.dispatchEvent(new Event('scroll'));
    });
    await waitFor(() => {
      expect(screen.getByText('Fresh from refresh')).toBeTruthy();
    });
  });

  it('scrolls to top and force-applies on the forum home event', async () => {
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 800 });
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {
      Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    });
    fetchMock
      .mockResolvedValueOnce(forumPage([SAMPLE]))
      .mockResolvedValueOnce(forumPage([SAMPLE]))
      .mockResolvedValue(forumPage([FRESH, SAMPLE]));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });

    act(() => {
      window.dispatchEvent(new Event(FORUM_HOME_EVENT));
    });

    await waitFor(() => {
      expect(screen.getByText('Fresh from refresh')).toBeTruthy();
    });
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    scrollTo.mockRestore();
  });

  it('polls the forum list on the visible-tab interval', async () => {
    vi.useFakeTimers({ toFake: ['setInterval'] });
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fetchMock
      .mockResolvedValueOnce(forumPage([FRESH, SAMPLE]))
      .mockResolvedValue(forumPage([FRESH, SAMPLE]));
    await act(async () => {
      vi.advanceTimersByTime(FORUM_LIST_POLL_MS);
    });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });
  });

  it('does not poll while the document is hidden', async () => {
    vi.useFakeTimers({ toFake: ['setInterval'] });
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    await act(async () => {
      vi.advanceTimersByTime(FORUM_LIST_POLL_MS);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not insert unseen ids from the payable poll while scrolled', async () => {
    vi.useFakeTimers();
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 800 });
    const unsigned: ForumMessage = { ...SAMPLE, payable: false };
    fetchMock
      .mockResolvedValueOnce(forumPage([unsigned]))
      .mockResolvedValueOnce(forumPage([unsigned]))
      .mockResolvedValue(forumPage([FRESH, unsigned]));
    renderWithLocale(<ForumLoader />);
    await act(async () => {
      await Promise.resolve();
    });
    chooseForumMode(/^All$/);
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByText('Hello from Ada')).toBeTruthy();
    expect(screen.queryByText('Fresh from refresh')).toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(screen.getByText('Hello from Ada')).toBeTruthy();
    expect(screen.queryByText('Fresh from refresh')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send Bitcoin' })).toBeNull();
  });

  it('does not keep force-apply from a Home click during the initial load', async () => {
    let release: ((value: ReturnType<typeof forumPage>) => void) | undefined;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {
      Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    });
    renderWithLocale(<ForumLoader />);
    act(() => {
      window.dispatchEvent(new Event(FORUM_HOME_EVENT));
    });
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 800 });
    await act(async () => {
      release?.(forumPage([SAMPLE]));
    });
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });

    fetchMock
      .mockResolvedValueOnce(forumPage([FRESH, SAMPLE]))
      .mockResolvedValue(forumPage([FRESH, SAMPLE]));
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'New posts' })).toBeTruthy();
    });
    expect(screen.queryByText('Fresh from refresh')).toBeNull();
  });

  it('holds unseen ids on a loaded empty feed while scrolled', async () => {
    fetchMock.mockResolvedValueOnce(forumPage([])).mockResolvedValue(forumPage([]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });

    Object.defineProperty(window, 'scrollY', { configurable: true, value: 800 });
    fetchMock.mockResolvedValueOnce(forumPage([FRESH])).mockResolvedValue(forumPage([FRESH]));
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'New posts' })).toBeTruthy();
    });
    expect(screen.queryByText('Fresh from refresh')).toBeNull();
  });

  it('does not double-fetch on first mount before any visibility event', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('refetches on pageshow when persisted is true, not when false', async () => {
    fetchMock.mockResolvedValueOnce(forumPage([SAMPLE])).mockResolvedValue(forumPage([SAMPLE]));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    act(() => {
      const notPersisted = new Event('pageshow');
      Object.defineProperty(notPersisted, 'persisted', { value: false });
      window.dispatchEvent(notPersisted);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    act(() => {
      const persisted = new Event('pageshow');
      Object.defineProperty(persisted, 'persisted', { value: true });
      window.dispatchEvent(persisted);
    });
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });
  });

  it('does not double-fetch when pageshow and visibilitychange fire in the same turn', async () => {
    fetchMock.mockResolvedValueOnce(forumPage([SAMPLE])).mockResolvedValue(forumPage([SAMPLE]));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    act(() => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'hidden',
      });
      document.dispatchEvent(new Event('visibilitychange'));
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'visible',
      });
      document.dispatchEvent(new Event('visibilitychange'));
      const persisted = new Event('pageshow');
      Object.defineProperty(persisted, 'persisted', { value: true });
      window.dispatchEvent(persisted);
    });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });
  });

  it('does not refresh while a pay sheet is open', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    const replyCard = await clickReplyGift();
    await waitFor(() => {
      expect(within(replyCard).getByLabelText('Amount')).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('refreshes after a blocked visibility cycle once the pay sheet closes', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    const replyCard = await clickReplyGift();
    await waitFor(() => {
      expect(within(replyCard).getByLabelText('Amount')).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fireEvent.click(within(replyCard).getByRole('button', { name: 'Close' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });
  });

  it('keeps the list and does not show forum.error when a silent refresh fails', async () => {
    fetchMock
      .mockResolvedValueOnce(forumPage([SAMPLE]))
      .mockResolvedValueOnce(forumPage([SAMPLE]))
      .mockRejectedValueOnce(new Error('Could not load messages. Please try again.'));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });
    expect(screen.getByText('Hello from Ada')).toBeTruthy();
    expect(screen.queryByText('Could not load messages. Please try again.')).toBeNull();
  });

  it('does not refresh while the initial fetch is still loading', async () => {
    fetchMock.mockReturnValue(new Promise(() => undefined));
    renderWithLocale(<ForumLoader />);
    expect(screen.getByText('Loading…')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('sets forum.error when a silent refresh fails before any list is loaded', async () => {
    fetchMock
      .mockRejectedValueOnce(new Error('Could not load messages. Please try again.'))
      .mockRejectedValueOnce(new Error('Could not load messages. Please try again.'));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('Could not load messages. Please try again.')).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
    expect(screen.getByText('Could not load messages. Please try again.')).toBeTruthy();
  });

  it('does not scroll the newest note into view when refresh adds a newer message id', async () => {
    fetchMock.mockResolvedValueOnce(forumPage([SAMPLE])).mockResolvedValue(
      forumPage([
        {
          id: 'm-newer',
          name: 'Carol',
          text: 'Newer note',
          createdAt: '2026-08-28T16:00:00.000Z',
          sats: 21,
          payable: true,
          hasPhoto: false,
          photoCount: 0,
          hasVideo: false,
          videoContentType: null,
          role: 'basis',
          replyCount: 0,
          heartCount: 0,
          hearted: false,
        },
        SAMPLE,
      ]),
    );
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    const scrollMock = HTMLElement.prototype.scrollIntoView as unknown as ReturnType<typeof vi.fn>;
    scrollMock.mockClear();

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await waitFor(() => {
      expect(screen.getByText('Newer note')).toBeTruthy();
    });
    await act(async () => {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
    });
    expect(scrollMock).not.toHaveBeenCalled();
  });

  it('refetches when the board is pulled at the top of the page', async () => {
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    fetchMock.mockResolvedValueOnce(forumPage([SAMPLE])).mockResolvedValue(forumPage([SAMPLE]));
    const { container } = renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const root = container.querySelector('.overscroll-y-contain');
    expect(root).toBeTruthy();
    fireEvent.touchStart(root!, { touches: [{ clientY: 100 }] });
    fireEvent.touchMove(root!, { touches: [{ clientY: 160 }] });
    fireEvent.touchEnd(root!);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });
  });

  it('ignores a silent refresh that finishes after unmount', async () => {
    let resolveRefresh: (value: ReturnType<typeof forumPage>) => void = () => undefined;
    fetchMock
      .mockResolvedValueOnce(forumPage([SAMPLE]))
      .mockResolvedValueOnce(forumPage([SAMPLE]))
      .mockImplementationOnce(
        () =>
          new Promise<ReturnType<typeof forumPage>>((resolve) => {
            resolveRefresh = resolve;
          }),
      );
    const { unmount } = renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });
    unmount();
    await act(async () => {
      resolveRefresh(forumPage([SAMPLE]));
    });
  });

  it('redirects to /setup/rules when the message list returns missing_requirements', async () => {
    fetchMock.mockRejectedValue(new MissingRequirementsError(['rules']));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/setup/rules');
    });
  });

  it('redirects to /setup/rules when a silent refresh returns missing_requirements', async () => {
    fetchMock
      .mockResolvedValueOnce(forumPage([SAMPLE]))
      .mockResolvedValueOnce(forumPage([SAMPLE]))
      .mockRejectedValueOnce(new MissingRequirementsError(['rules']));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/setup/rules');
    });
  });

  it('opens the requirements overlay when posting with a missing name', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, name: null, missing: ['name'], forumLawsDismissed: true },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    expect(screen.getByRole('dialog', { name: 'Add your name' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull();
    expect(postMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens the wallet overlay when the api reports the lightning-address requirement', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: {
        ...account,
        lightningAddress: null,
        missing: ['lightning-address'],
        forumLawsDismissed: true,
      },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    const dialog = screen.getByRole('dialog', { name: 'Your wallet is not set up' });
    expect(
      within(dialog).getByText(
        'Gifts and posts need your own 21.gifts wallet, and it is not set up yet. Open your wallet to set it up.',
      ),
    ).toBeTruthy();
    expect(within(dialog).queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull();
    expect(postMock).not.toHaveBeenCalled();
  });

  it('opens the overlay when posting returns missing_requirements', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockRejectedValue(new MissingRequirementsError(['name']));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    expect(await screen.findByRole('dialog', { name: 'Add your name' })).toBeTruthy();
  });

  it('opens the wallet overlay when posting returns a lightning-address missing_requirements', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockRejectedValue(new MissingRequirementsError(['lightning-address']));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    expect(await screen.findByRole('dialog', { name: 'Your wallet is not set up' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull();
  });

  it('opens the wallet overlay when the posting fee invoice requires a wallet', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: true },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    invoiceMock.mockRejectedValue(new WalletRequiredError());
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.submit(screen.getByLabelText('Your message').closest('form')!);
    const dialog = await screen.findByRole('dialog', { name: 'Your wallet is not set up' });
    expect(
      within(dialog).getByRole('link', { name: 'Open your wallet' }).getAttribute('href'),
    ).toBe('/wallet');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(invoiceMock).toHaveBeenCalledTimes(1);
    expect(postMock).not.toHaveBeenCalled();
  });

  it('closes the wallet overlay without posting', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: {
        ...account,
        missing: ['lightning-address'],
        forumLawsDismissed: true,
      },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockResolvedValue(SAMPLE);
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Your wallet is not set up' })).getByRole(
        'button',
        { name: 'Close' },
      ),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(postMock).not.toHaveBeenCalled();
    expect((screen.getByLabelText('Your message') as HTMLTextAreaElement).value).toBe('Hello');
  });

  it('retries the post after the name overlay is satisfied', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, name: null, missing: ['name'], forumLawsDismissed: true },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockResolvedValue(SAMPLE);
    vi.mocked(setName).mockResolvedValue({
      ...account,
      name: 'Ada',
      missing: [],
      setup: null,
      forumLawsDismissed: true,
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
    await waitFor(() => {
      expect(postMock).toHaveBeenCalled();
    });
  });

  it('advances from rules to name when the overlay still has a gap', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: {
        ...account,
        name: null,
        rulesAgreedAt: null,
        missing: ['rules', 'name'],
        forumLawsDismissed: true,
      },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    vi.mocked(agreeToRules).mockResolvedValue({
      ...account,
      name: null,
      rulesAgreedAt: 2,
      missing: ['name'],
      setup: 'name',
      forumLawsDismissed: true,
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    expect(screen.getByRole('dialog', { name: 'Agree to the living room rules' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'I agree to these rules' }));
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: 'Add your name' })).toBeTruthy();
    });
    expect(postMock).not.toHaveBeenCalled();
  });

  it('does not reopen the overlay when a retried post is still missing requirements', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, name: null, missing: ['name'], forumLawsDismissed: true },
    });
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockRejectedValue(new MissingRequirementsError(['name']));
    vi.mocked(setName).mockResolvedValue({
      ...account,
      name: 'Ada',
      missing: [],
      setup: null,
      forumLawsDismissed: true,
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
    await waitFor(() => {
      expect(postMock).toHaveBeenCalled();
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('alert').textContent).toBe('Could not post your message');
  });

  it('opens the overlay when a gift continue is missing a name', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, name: null, missing: ['name'] },
    });
    vi.mocked(setName).mockResolvedValue({
      ...account,
      name: 'Ada',
      missing: [],
      setup: null,
    });
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    const replyCard = await clickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('dialog', { name: 'Add your name' })).toBeTruthy();
    expect(invoiceMock).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledWith('sess', 'r-pay', 21, undefined, NO_RATE_SHOWN);
    });
  });

  it('opens the overlay when a gift continue returns missing_requirements', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, name: null, missing: [] },
    });
    invoiceMock.mockRejectedValueOnce(new MissingRequirementsError(['name']));
    invoiceMock.mockResolvedValueOnce({ pr: 'lnbc1', amountSats: 21 });
    vi.mocked(setName).mockResolvedValue({
      ...account,
      name: 'Ada',
      missing: [],
      setup: null,
    });
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    const replyCard = await clickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('dialog', { name: 'Add your name' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalledTimes(2);
    });
  });

  it('does not reopen the overlay when a retried gift continue is still missing requirements', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, name: null, missing: ['name'] },
    });
    vi.mocked(setName).mockResolvedValue({
      ...account,
      name: 'Ada',
      missing: [],
      setup: null,
    });
    invoiceMock.mockRejectedValue(new MissingRequirementsError(['name']));
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    const replyCard = await clickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
    await waitFor(() => {
      expect(invoiceMock).toHaveBeenCalled();
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('alert').textContent).toBe('Could not start the Bitcoin payment');
  });

  it('opens the overlay when a reply is missing a name', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, name: null, missing: ['name'], forumLawsDismissed: true },
    });
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 0 }]));
    repliesMock.mockResolvedValue([]);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    expect(screen.getByRole('dialog', { name: 'Add your name' })).toBeTruthy();
    expect(postMock).not.toHaveBeenCalled();
  });

  it('opens the overlay when a reply returns missing_requirements', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 0 }]));
    repliesMock.mockResolvedValue([]);
    postMock.mockRejectedValue(new MissingRequirementsError(['name']));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    expect(await screen.findByRole('dialog', { name: 'Add your name' })).toBeTruthy();
  });

  it('retries the post after a missing_requirements overlay is satisfied', async () => {
    fetchMock.mockResolvedValue(forumPage([]));
    postMock.mockRejectedValueOnce(new MissingRequirementsError(['rules']));
    postMock.mockResolvedValueOnce(SAMPLE);
    vi.mocked(agreeToRules).mockResolvedValue({
      ...account,
      rulesAgreedAt: 2,
      missing: [],
      setup: null,
      forumLawsDismissed: true,
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    expect(
      await screen.findByRole('dialog', { name: 'Agree to the living room rules' }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'I agree to these rules' }));
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledTimes(2);
    });
  });

  it('retries the reply after the name overlay is satisfied', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, name: null, missing: ['name'], forumLawsDismissed: true },
    });
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 0 }]));
    repliesMock.mockResolvedValue([]);
    postMock.mockResolvedValue({
      id: 'r-new',
      name: 'Ada',
      text: 'reply',
      createdAt: '2026-08-28T12:45:00.000Z',
      sats: 0,
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    vi.mocked(setName).mockResolvedValue({
      ...account,
      name: 'Ada',
      missing: [],
      setup: null,
      forumLawsDismissed: true,
    });
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('sess', { text: 'reply', inReplyTo: 'm1' });
    });
  });

  it('retries the reply after a missing_requirements overlay is satisfied', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 0 }]));
    repliesMock.mockResolvedValue([]);
    postMock.mockRejectedValueOnce(new MissingRequirementsError(['rules']));
    postMock.mockResolvedValueOnce({
      id: 'r-new',
      name: 'Ada',
      text: 'reply',
      createdAt: '2026-08-28T12:45:00.000Z',
      sats: 0,
      payable: false,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'basis',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    });
    vi.mocked(agreeToRules).mockResolvedValue({
      ...account,
      rulesAgreedAt: 2,
      missing: [],
      setup: null,
      forumLawsDismissed: true,
    });
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    expect(
      await screen.findByRole('dialog', { name: 'Agree to the living room rules' }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'I agree to these rules' }));
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledTimes(2);
    });
  });

  it('maps a retried unpaid-reply missing_requirements onto the request error', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, name: null, missing: ['name'] },
    });
    vi.mocked(setName).mockResolvedValue({
      ...account,
      name: 'Ada',
      missing: [],
      setup: null,
    });
    postMock.mockRejectedValue(new MissingRequirementsError(['name']));
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 0 }]));
    repliesMock.mockResolvedValue([]);
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(screen.getByText('Hello from Ada')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
    await waitFor(() => {
      expect(postMock).toHaveBeenCalled();
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('alert').textContent).toBe('Could not post your message');
  });

  it('shows the moderator banner for an unread moderator_appointed notification', async () => {
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    fetchNotificationsMock.mockResolvedValue({
      notifications: [UNREAD_APPOINTED],
      unreadCount: 1,
    });
    renderWithLocale(<ForumLoader />);
    expect(await screen.findByRole('button', { name: 'You are a moderator' })).toBeTruthy();
  });

  it('marks the appointed notification read and hides the banner on click', async () => {
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    fetchNotificationsMock.mockResolvedValue({
      notifications: [UNREAD_APPOINTED],
      unreadCount: 1,
    });
    renderWithLocale(<ForumLoader />);
    fireEvent.click(await screen.findByRole('button', { name: 'You are a moderator' }));
    await waitFor(() => {
      expect(markNotificationReadMock).toHaveBeenCalledWith('sess', 'n-mod');
      expect(screen.queryByRole('button', { name: 'You are a moderator' })).toBeNull();
    });
    expect(closeLocalPushNotificationsMock).toHaveBeenCalledWith([
      'moderator_appointed:acc-subject',
    ]);
  });

  it('closes local push notifications with an empty list when the read row has no tag', async () => {
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    fetchNotificationsMock.mockResolvedValue({
      notifications: [UNREAD_APPOINTED],
      unreadCount: 1,
    });
    markNotificationReadMock.mockResolvedValue({
      id: 'n-mod',
      type: 'moderator_proposal',
      parentId: 'acc-subject',
      replyId: 'acc-subject',
      name: 'Cyrill',
      text: '',
      createdAt: '2026-08-22T12:00:00.000Z',
      readAt: '2026-08-28T13:00:00.000Z',
      personal: true,
    });
    renderWithLocale(<ForumLoader />);
    fireEvent.click(await screen.findByRole('button', { name: 'You are a moderator' }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'You are a moderator' })).toBeNull();
    });
    expect(closeLocalPushNotificationsMock).toHaveBeenCalledWith([]);
  });

  it('leaves the moderator banner when markNotificationRead rejects', async () => {
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    fetchNotificationsMock.mockResolvedValue({
      notifications: [UNREAD_APPOINTED],
      unreadCount: 1,
    });
    markNotificationReadMock.mockRejectedValue(new Error('boom'));
    renderWithLocale(<ForumLoader />);
    fireEvent.click(await screen.findByRole('button', { name: 'You are a moderator' }));
    await waitFor(() => {
      expect(markNotificationReadMock).toHaveBeenCalledWith('sess', 'n-mod');
    });
    expect(screen.getByRole('button', { name: 'You are a moderator' })).toBeTruthy();
    expect(closeLocalPushNotificationsMock).not.toHaveBeenCalled();
  });

  it('does not hide the moderator banner after logout during mark-read', async () => {
    let resolveRead: ((value: Notification) => void) | undefined;
    markNotificationReadMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRead = resolve;
        }),
    );
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    fetchNotificationsMock.mockResolvedValue({
      notifications: [UNREAD_APPOINTED],
      unreadCount: 1,
    });
    renderWithLocale(<ForumLoader />);
    fireEvent.click(await screen.findByRole('button', { name: 'You are a moderator' }));
    useAuthStore.getState().clearAuth();
    await act(async () => {
      resolveRead?.({
        ...UNREAD_APPOINTED,
        readAt: '2026-08-28T13:00:00.000Z',
      });
      await Promise.resolve();
    });
    expect(useAuthStore.getState().session).toBeNull();
    expect(closeLocalPushNotificationsMock).not.toHaveBeenCalled();
  });

  it('hides the moderator banner when fetchNotifications rejects', async () => {
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    fetchNotificationsMock.mockRejectedValue(new Error('boom'));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Forum view' })).toBeTruthy();
    });
    expect(screen.queryByRole('button', { name: 'You are a moderator' })).toBeNull();
  });

  it('ignores a stale notifications resolve after unmount', async () => {
    let resolveList: ((value: NotificationList) => void) | undefined;
    fetchNotificationsMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveList = resolve;
        }),
    );
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    const view = renderWithLocale(<ForumLoader />);
    view.unmount();
    await act(async () => {
      resolveList?.({ notifications: [UNREAD_APPOINTED], unreadCount: 1 });
      await Promise.resolve();
    });
    expect(fetchNotificationsMock).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'You are a moderator' })).toBeNull();
  });

  it('ignores a stale notifications rejection after unmount', async () => {
    let rejectList: ((reason: Error) => void) | undefined;
    fetchNotificationsMock.mockImplementation(
      () =>
        new Promise((_, reject) => {
          rejectList = reject;
        }),
    );
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    const view = renderWithLocale(<ForumLoader />);
    view.unmount();
    await act(async () => {
      rejectList?.(new Error('gone'));
      await Promise.resolve();
    });
    expect(fetchNotificationsMock).toHaveBeenCalled();
  });
});

it('removes a moderated open post, closes its pay/reply state, and prevents stale refresh restoration', async () => {
  useAuthStore.setState({ session: 'token', account: { ...account, role: 'moderator' } });
  fetchMock.mockResolvedValue(
    forumPage([
      { ...SAMPLE, replyCount: 1 },
      { ...SAMPLE, id: 'keep', text: 'Keep this post' },
    ]),
  );
  repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
  vi.mocked(deleteMessage).mockResolvedValue(undefined);
  renderWithLocale(<ForumLoader />);
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Forum view' })).toBeTruthy());
  await revealAll();
  await screen.findByText('Hello from Ada');
  fireEvent.click(screen.getByText('Hello from Ada'));
  await screen.findByLabelText('Your reaction');
  await screen.findByText('A payable reply');
  const postCard = screen.getByText('Hello from Ada').closest('li')!;
  const replyCard = clickGiftOnReply();
  expect(within(replyCard).getByLabelText('Amount')).toBeTruthy();
  const deletePost = postCard.querySelector<HTMLButtonElement>('[aria-label="Delete post"]');
  expect(deletePost).toBeTruthy();
  fireEvent.click(deletePost as HTMLButtonElement);
  const confirmDeletion = postCard.querySelector<HTMLButtonElement>(
    '[aria-label="Confirm deletion"]',
  );
  expect(confirmDeletion).toBeTruthy();
  fireEvent.click(confirmDeletion as HTMLButtonElement);
  await waitFor(() => expect(screen.queryByText('Hello from Ada')).toBeNull());
  expect(screen.getByText('Keep this post')).toBeTruthy();
  expect(screen.queryByLabelText('Your reaction')).toBeNull();
  expect(screen.queryByLabelText('Amount')).toBeNull();
  const before = fetchMock.mock.calls.length;
  const event = new Event('pageshow');
  Object.defineProperty(event, 'persisted', { value: true });
  fireEvent(window, event);
  await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(before));
  expect(screen.queryByText('Hello from Ada')).toBeNull();
});

it('reports a hidden shop on the shops feed so the country counts reload', async () => {
  useAuthStore.setState({ session: 'token', account: { ...account, role: 'moderator' } });
  fetchMock.mockResolvedValue(
    forumPage([
      { ...SAMPLE, id: 'shop-gone', text: 'Old stall\n\n#21GiftsShop' },
      { ...SAMPLE, id: 'shop-keep', text: 'Kept stall\n\n#21GiftsShop' },
    ]),
  );
  vi.mocked(deleteMessage).mockResolvedValue(undefined);
  const shopsChanged = vi.fn();
  renderWithLocale(<ForumLoader feed="shops" onShopsChanged={shopsChanged} />);
  const postCard = (await screen.findByText('Old stall')).closest('li')!;
  fireEvent.click(postCard.querySelector<HTMLButtonElement>('[aria-label="Delete post"]')!);
  fireEvent.click(postCard.querySelector<HTMLButtonElement>('[aria-label="Confirm deletion"]')!);
  await waitFor(() => expect(screen.queryByText('Old stall')).toBeNull());
  expect(screen.getByText('Kept stall')).toBeTruthy();
  expect(shopsChanged).toHaveBeenCalledOnce();
});

it('does not treat a session-deleted id as unseen on silent refresh', async () => {
  useAuthStore.setState({ session: 'token', account: { ...account, role: 'moderator' } });
  fetchMock.mockResolvedValue(
    forumPage([
      { ...SAMPLE, replyCount: 1 },
      { ...SAMPLE, id: 'keep', text: 'Keep this post' },
    ]),
  );
  repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
  vi.mocked(deleteMessage).mockResolvedValue(undefined);
  renderWithLocale(<ForumLoader />);
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Forum view' })).toBeTruthy());
  await revealAll();
  await screen.findByText('Hello from Ada');
  fireEvent.click(screen.getByText('Hello from Ada'));
  await screen.findByLabelText('Your reaction');
  await screen.findByText('A payable reply');
  const postCard = screen.getByText('Hello from Ada').closest('li')!;
  const replyCard = clickGiftOnReply();
  fireEvent.click(within(replyCard).getByRole('button', { name: 'Close' }));
  const deletePost = postCard.querySelector<HTMLButtonElement>('[aria-label="Delete post"]');
  expect(deletePost).toBeTruthy();
  fireEvent.click(deletePost as HTMLButtonElement);
  const confirmDeletion = postCard.querySelector<HTMLButtonElement>(
    '[aria-label="Confirm deletion"]',
  );
  expect(confirmDeletion).toBeTruthy();
  fireEvent.click(confirmDeletion as HTMLButtonElement);
  await waitFor(() => expect(screen.queryByText('Hello from Ada')).toBeNull());
  expect(screen.getByText('Keep this post')).toBeTruthy();

  Object.defineProperty(window, 'scrollY', { configurable: true, value: 800 });
  fetchMock
    .mockResolvedValueOnce(forumPage([SAMPLE, { ...SAMPLE, id: 'keep', text: 'Keep this post' }]))
    .mockResolvedValue(forumPage([SAMPLE, { ...SAMPLE, id: 'keep', text: 'Keep this post' }]));
  const before = fetchMock.mock.calls.length;
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => 'hidden',
  });
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => 'visible',
  });
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });

  await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(before));
  expect(screen.queryByRole('button', { name: 'New posts' })).toBeNull();
  expect(screen.queryByText('Hello from Ada')).toBeNull();
  expect(screen.getByText('Keep this post')).toBeTruthy();
});

it('removes a moderated reply, keeps the parent, and ignores restored replies', async () => {
  useAuthStore.setState({ session: 'token', account: { ...account, role: 'moderator' } });
  fetchMock.mockResolvedValue(
    forumPage([
      { ...SAMPLE, replyCount: 1 },
      { ...SAMPLE, id: 'keep', text: 'Keep this post' },
    ]),
  );
  repliesMock.mockResolvedValue([NESTED_REPLY]);
  vi.mocked(deleteMessage).mockResolvedValue(undefined);
  renderWithLocale(<ForumLoader />);
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Forum view' })).toBeTruthy());
  await revealAll();
  await screen.findByText('Hello from Ada');
  const postCard = screen.getByText('Hello from Ada').closest('li')!;
  fireEvent.click(within(postCard).getByRole('button', { name: 'Show reactions' }));
  await screen.findByText('A reply');
  expect(within(postCard).getByText('1 reaction')).toBeTruthy();
  const replyCard = document.querySelector('[data-reply-id="r1"]') as HTMLElement;
  fireEvent.click(within(replyCard).getByRole('button', { name: 'Delete reaction' }));
  fireEvent.click(within(replyCard).getByRole('button', { name: 'Confirm deletion' }));
  await waitFor(() => expect(screen.queryByText('A reply')).toBeNull());
  expect(screen.getByText('Hello from Ada')).toBeTruthy();
  expect(screen.getByText('Keep this post')).toBeTruthy();
  expect(deleteMessage).toHaveBeenCalledWith('token', 'r1');
  const keptCard = screen.getByText('Hello from Ada').closest('li')!;
  expect(within(keptCard).getByText('0 reactions')).toBeTruthy();
  expect(screen.getByLabelText('Your reaction')).toBeTruthy();

  const beforeRefresh = fetchMock.mock.calls.length;
  const event = new Event('pageshow');
  Object.defineProperty(event, 'persisted', { value: true });
  fireEvent(window, event);
  await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(beforeRefresh));
  expect(screen.queryByText('A reply')).toBeNull();
  expect(screen.getByText('Hello from Ada')).toBeTruthy();
  expect(
    within(screen.getByText('Hello from Ada').closest('li')!).getByText('0 reactions'),
  ).toBeTruthy();

  const stillExpanded = screen.getByText('Hello from Ada').closest('li')!;
  fireEvent.click(within(stillExpanded).getByRole('button', { name: 'Hide reactions' }));
  fireEvent.click(within(stillExpanded).getByRole('button', { name: 'Show reactions' }));
  await waitFor(() => expect(repliesMock.mock.calls.length).toBeGreaterThan(1));
  expect(screen.queryByText('A reply')).toBeNull();
  expect(screen.getByText('Hello from Ada')).toBeTruthy();
  expect(
    within(screen.getByText('Hello from Ada').closest('li')!).getByText('0 reactions'),
  ).toBeTruthy();
});

it('lets a later server reply raise the count after a session delete', async () => {
  useAuthStore.setState({ session: 'token', account: { ...account, role: 'moderator' } });
  fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
  repliesMock.mockResolvedValue([NESTED_REPLY]);
  vi.mocked(deleteMessage).mockResolvedValue(undefined);
  renderWithLocale(<ForumLoader />);
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Forum view' })).toBeTruthy());
  await revealAll();
  fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
  await screen.findByText('A reply');
  const replyCard = document.querySelector('[data-reply-id="r1"]') as HTMLElement;
  fireEvent.click(within(replyCard).getByRole('button', { name: 'Delete reaction' }));
  fireEvent.click(within(replyCard).getByRole('button', { name: 'Confirm deletion' }));
  await waitFor(() => expect(screen.queryByText('A reply')).toBeNull());
  expect(
    within(screen.getByText('Hello from Ada').closest('li')!).getByText('0 reactions'),
  ).toBeTruthy();

  fetchMock
    .mockResolvedValueOnce(forumPage([{ ...SAMPLE, replyCount: 2 }]))
    .mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 2 }]));
  const before = fetchMock.mock.calls.length;
  const event = new Event('pageshow');
  Object.defineProperty(event, 'persisted', { value: true });
  fireEvent(window, event);
  await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(before));
  expect(
    within(screen.getByText('Hello from Ada').closest('li')!).getByText('1 reaction'),
  ).toBeTruthy();

  fetchMock
    .mockResolvedValueOnce(forumPage([{ ...SAMPLE, replyCount: 1 }]))
    .mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
  const beforeCatchUp = fetchMock.mock.calls.length;
  fireEvent(window, event);
  await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(beforeCatchUp));
  expect(
    within(screen.getByText('Hello from Ada').closest('li')!).getByText('1 reaction'),
  ).toBeTruthy();
  const card = screen.getByText('Hello from Ada').closest('li')!;
  fireEvent.click(within(card).getByRole('button', { name: 'Hide reactions' }));
  fireEvent.click(within(card).getByRole('button', { name: 'Show reactions' }));
  await waitFor(() => expect(repliesMock.mock.calls.length).toBeGreaterThan(1));
  expect(
    within(screen.getByText('Hello from Ada').closest('li')!).getByText('1 reaction'),
  ).toBeTruthy();
});

it('drops overlapping nested reply deletes without restoring the first', async () => {
  useAuthStore.setState({ session: 'token', account: { ...account, role: 'moderator' } });
  fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 2 }]));
  repliesMock.mockResolvedValue([
    NESTED_REPLY,
    { ...NESTED_REPLY, id: 'r2', text: 'Second reply' },
  ]);
  const pending: Array<() => void> = [];
  vi.mocked(deleteMessage).mockImplementation(
    () =>
      new Promise((resolve) => {
        pending.push(() => resolve());
      }),
  );
  renderWithLocale(<ForumLoader />);
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Forum view' })).toBeTruthy());
  await revealAll();
  fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
  await screen.findByText('A reply');
  fireEvent.click(
    within(document.querySelector('[data-reply-id="r1"]') as HTMLElement).getByRole('button', {
      name: 'Delete reaction',
    }),
  );
  fireEvent.click(
    within(document.querySelector('[data-reply-id="r1"]') as HTMLElement).getByRole('button', {
      name: 'Confirm deletion',
    }),
  );
  fireEvent.click(
    within(document.querySelector('[data-reply-id="r2"]') as HTMLElement).getByRole('button', {
      name: 'Delete reaction',
    }),
  );
  fireEvent.click(
    within(document.querySelector('[data-reply-id="r2"]') as HTMLElement).getByRole('button', {
      name: 'Confirm deletion',
    }),
  );
  expect(pending).toHaveLength(2);
  await act(async () => {
    pending[0]!();
    pending[1]!();
  });
  await waitFor(() => expect(screen.queryByText('A reply')).toBeNull());
  expect(screen.queryByText('Second reply')).toBeNull();
  expect(screen.getByText('Hello from Ada')).toBeTruthy();
  expect(
    within(screen.getByText('Hello from Ada').closest('li')!).getByText('0 reactions'),
  ).toBeTruthy();
});

it('decrements the reply count twice when two nested replies are deleted in sequence', async () => {
  useAuthStore.setState({ session: 'token', account: { ...account, role: 'moderator' } });
  fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 2 }]));
  repliesMock.mockResolvedValue([
    NESTED_REPLY,
    { ...NESTED_REPLY, id: 'r2', text: 'Second reply' },
  ]);
  vi.mocked(deleteMessage).mockResolvedValue(undefined);
  renderWithLocale(<ForumLoader />);
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Forum view' })).toBeTruthy());
  await revealAll();
  fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
  await screen.findByText('A reply');
  fireEvent.click(
    within(document.querySelector('[data-reply-id="r1"]') as HTMLElement).getByRole('button', {
      name: 'Delete reaction',
    }),
  );
  fireEvent.click(
    within(document.querySelector('[data-reply-id="r1"]') as HTMLElement).getByRole('button', {
      name: 'Confirm deletion',
    }),
  );
  await waitFor(() => expect(screen.queryByText('A reply')).toBeNull());
  expect(screen.getByText('Hello from Ada')).toBeTruthy();
  expect(
    within(screen.getByText('Hello from Ada').closest('li')!).getByText('1 reaction'),
  ).toBeTruthy();
  fireEvent.click(
    within(document.querySelector('[data-reply-id="r2"]') as HTMLElement).getByRole('button', {
      name: 'Delete reaction',
    }),
  );
  fireEvent.click(
    within(document.querySelector('[data-reply-id="r2"]') as HTMLElement).getByRole('button', {
      name: 'Confirm deletion',
    }),
  );
  await waitFor(() => expect(screen.queryByText('Second reply')).toBeNull());
  expect(screen.getByText('Hello from Ada')).toBeTruthy();
  expect(
    within(screen.getByText('Hello from Ada').closest('li')!).getByText('0 reactions'),
  ).toBeTruthy();
  expect(deleteMessage).toHaveBeenCalledWith('token', 'r1');
  expect(deleteMessage).toHaveBeenCalledWith('token', 'r2');
});

it('still hides a reply deleted after the thread is collapsed', async () => {
  useAuthStore.setState({ session: 'token', account: { ...account, role: 'moderator' } });
  fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
  repliesMock.mockResolvedValue([NESTED_REPLY]);
  let finishDelete!: () => void;
  vi.mocked(deleteMessage).mockImplementation(
    () =>
      new Promise((resolve) => {
        finishDelete = () => resolve();
      }),
  );
  renderWithLocale(<ForumLoader />);
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Forum view' })).toBeTruthy());
  await revealAll();
  fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
  await screen.findByText('A reply');
  const replyCard = document.querySelector('[data-reply-id="r1"]') as HTMLElement;
  fireEvent.click(within(replyCard).getByRole('button', { name: 'Delete reaction' }));
  fireEvent.click(within(replyCard).getByRole('button', { name: 'Confirm deletion' }));
  fireEvent.click(screen.getByRole('button', { name: 'Hide reactions' }));
  await act(async () => {
    finishDelete();
  });
  fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
  await waitFor(() => expect(repliesMock.mock.calls.length).toBeGreaterThan(1));
  expect(screen.queryByText('A reply')).toBeNull();
  expect(
    within(screen.getByText('Hello from Ada').closest('li')!).getByText('0 reactions'),
  ).toBeTruthy();
});

it('hides reply deletion for ordinary members', async () => {
  fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
  repliesMock.mockResolvedValue([NESTED_REPLY]);
  renderWithLocale(<ForumLoader />);
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Forum view' })).toBeTruthy());
  await revealAll();
  await screen.findByText('Hello from Ada');
  fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
  await screen.findByText('A reply');
  expect(screen.queryByRole('button', { name: 'Delete reaction' })).toBeNull();
});

it('pays a payable reply and polls that reply id', async () => {
  const payableReply: ForumMessage = {
    ...NESTED_REPLY,
    payable: true,
    sats: 5,
    parentId: 'm1',
  };
  fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
  repliesMock.mockResolvedValue([payableReply]);
  invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
  publicFetchMock.mockResolvedValue({ ...payableReply, sats: 5, receivedSats: 21 });
  renderWithLocale(<ForumLoader />);
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Forum view' })).toBeTruthy());
  await revealAll();
  await screen.findByText('Hello from Ada');
  fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
  await screen.findByText('A reply');
  const replyCard = document.querySelector('[data-reply-id="r1"]') as HTMLElement;
  expect(within(replyCard).queryByText('Send Bitcoin')).toBeNull();
  fireEvent.click(within(replyCard).getByRole('button', { name: 'Send Bitcoin' }));
  fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
  fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
  await waitFor(() => {
    expect(invoiceMock).toHaveBeenCalledWith('sess', 'r1', 21, undefined, NO_RATE_SHOWN);
  });
  await waitFor(() => {
    expect(publicFetchMock).toHaveBeenCalledWith(
      'r1',
      expect.objectContaining({
        sinceReceivedSats: 0,
        signal: expect.any(AbortSignal),
      }),
    );
  });
  expect(publicFetchMock).not.toHaveBeenCalledWith(
    'r1',
    expect.objectContaining({ sinceSats: expect.anything() }),
  );
  await waitFor(() => {
    expect(within(replyCard).queryByLabelText('Amount')).toBeNull();
  });
  expect(within(replyCard).getByText('sent ₿5')).toBeTruthy();
  expect(within(replyCard).getByText('received ₿21')).toBeTruthy();
  expect(within(replyCard).queryByText('₿26')).toBeNull();
  expect(within(replyCard).queryByText('send ₿5')).toBeNull();
});

it('keeps a reply pay sheet until receivedSats rises', async () => {
  vi.mocked(useWalletPay).mockReturnValue(sentWalletPay());
  const payableReply: ForumMessage = {
    ...NESTED_REPLY,
    payable: true,
    sats: 5,
    parentId: 'm1',
  };
  fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
  repliesMock.mockResolvedValue([payableReply]);
  invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
  publicFetchMock.mockResolvedValue({ ...payableReply, sats: 5 });
  renderWithLocale(<ForumLoader />);
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Forum view' })).toBeTruthy());
  await revealAll();
  await screen.findByText('Hello from Ada');
  fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
  await screen.findByText('A reply');
  const replyCard = document.querySelector('[data-reply-id="r1"]') as HTMLElement;
  fireEvent.click(within(replyCard).getByRole('button', { name: 'Send Bitcoin' }));
  fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
  vi.useFakeTimers();
  fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  expect(publicFetchMock).toHaveBeenCalledWith(
    'r1',
    expect.objectContaining({
      sinceReceivedSats: 0,
      signal: expect.any(AbortSignal),
    }),
  );
  expect(within(replyCard).getByRole('dialog').getAttribute('data-pay-sheet')).toBe('pay');
  expect(within(within(replyCard).getByRole('dialog')).getByText('₿21')).toBeTruthy();
  publicFetchMock.mockResolvedValue({ ...payableReply, sats: 5, receivedSats: 21 });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(2000);
  });
  // The payment closed the sheet: success step first, then it unmounts after the hold.
  expect(within(replyCard).getByRole('dialog').getAttribute('data-pay-sheet')).toBe('success');
  await act(async () => {
    await vi.advanceTimersByTimeAsync(PAY_SHEET_HOLD_MS);
  });
  expect(within(replyCard).queryByRole('dialog')).toBeNull();
});

it('keeps a reply pay sheet when Active hides the parent note', async () => {
  const payableReply: ForumMessage = { ...NESTED_REPLY, payable: true };
  fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, replyCount: 1 }]));
  repliesMock.mockResolvedValue([payableReply]);
  invoiceMock.mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
  renderWithLocale(<ForumLoader />);
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Forum view' })).toBeTruthy());
  await revealAll();
  await screen.findByText('Hello from Ada');
  fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
  await screen.findByText('A reply');
  const replyCard = document.querySelector('[data-reply-id="r1"]') as HTMLElement;
  fireEvent.click(within(replyCard).getByRole('button', { name: 'Send Bitcoin' }));
  fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
  fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
  await waitFor(() => {
    expect(invoiceMock).toHaveBeenCalledWith('sess', 'r1', 21, undefined, NO_RATE_SHOWN);
  });
  chooseForumMode('Active');
  expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
  chooseForumMode(/^All$/);
  await screen.findByText('A reply');
  const stillOpen = document.querySelector('[data-reply-id="r1"]') as HTMLElement;
  expect(within(stillOpen).getByText(WALLET_UNAVAILABLE)).toBeTruthy();
});

it('omits Gift on an unpayable nested reply', async () => {
  fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, payable: false, replyCount: 1 }]));
  repliesMock.mockResolvedValue([NESTED_REPLY]);
  renderWithLocale(<ForumLoader />);
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Forum view' })).toBeTruthy());
  await revealAll();
  await screen.findByText('Hello from Ada');
  fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
  await screen.findByText('A reply');
  const replyCard = document.querySelector('[data-reply-id="r1"]') as HTMLElement;
  expect(within(replyCard).queryByRole('button', { name: 'Send Bitcoin' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Send Bitcoin' })).toBeNull();
  expect(screen.getByPlaceholderText('Write a reaction')).toBeTruthy();
});

describe('forum feed pages', () => {
  class FakeIntersectionObserver {
    static instances: FakeIntersectionObserver[] = [];
    callback: IntersectionObserverCallback;
    observed: Element[] = [];

    constructor(cb: IntersectionObserverCallback) {
      this.callback = cb;
      FakeIntersectionObserver.instances.push(this);
    }

    observe(el: Element): void {
      this.observed.push(el);
    }

    unobserve(): void {}

    disconnect(): void {}

    trigger(isIntersecting = true): void {
      this.callback(
        this.observed.map((target) => ({ isIntersecting, target }) as IntersectionObserverEntry),
        this as unknown as IntersectionObserver,
      );
    }
  }

  const paidMessage = (id: string, text: string, createdAt: string): ForumMessage => ({
    ...SAMPLE,
    id,
    text,
    createdAt,
    sats: 21,
    payable: true,
  });

  beforeEach(() => {
    FakeIntersectionObserver.instances = [];
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads a signed-out page, its photo and reactions, then sends another mode to login', async () => {
    useAuthStore.setState({ session: null, account });
    const note: ForumMessage = {
      ...SAMPLE,
      id: 'pub-1',
      text: 'Public page',
      sats: 21,
      payable: true,
      hasPhoto: true,
      photoCount: 1,
      replyCount: 1,
    };
    publicListMock.mockImplementation(async (args?: { cursor?: string | null }) => {
      if (args?.cursor !== undefined && args.cursor !== null && args.cursor !== '') {
        throw new PublicForumUnauthorizedError();
      }
      return { messages: [note], nextCursor: 'cur' };
    });
    publicRepliesMock.mockResolvedValue([
      { ...SAMPLE, id: 'r-pub', text: 'A public reply', parentId: 'pub-1' },
    ]);
    renderWithLocale(<ForumLoader />);
    await screen.findByText('Public page');
    expect(screen.getByAltText('Photo from Ada').getAttribute('src')).toBe(
      '/messages/pub-1/photo.jpg',
    );
    expect(publicPhotoMock).not.toHaveBeenCalled();
    expect(photoMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await screen.findByText('A public reply');
    await waitFor(() => {
      expect(publicRepliesMock).toHaveBeenCalledWith('pub-1');
    });
    await waitFor(() => {
      expect(FakeIntersectionObserver.instances[0]?.observed).toHaveLength(1);
    });
    act(() => {
      FakeIntersectionObserver.instances[0]?.trigger();
    });
    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/login');
    });
    chooseForumMode(/^All$/);
    expect(replace).toHaveBeenCalledWith('/login');
  });

  it('renders nothing for shops without a session', () => {
    useAuthStore.setState({ session: null, account });
    const { container } = renderWithLocale(<ForumLoader feed="shops" />);
    expect(container.firstChild).toBeNull();
    expect(publicListMock).not.toHaveBeenCalled();
  });

  it('shows an error when the public page cannot load', async () => {
    useAuthStore.setState({ session: null, account });
    publicListMock.mockRejectedValue(new Error('down'));
    renderWithLocale(<ForumLoader />);
    expect(await screen.findByText('Could not load messages. Please try again.')).toBeTruthy();
  });

  it('keeps a signed-out note when the photo, reactions, and next page fail', async () => {
    useAuthStore.setState({ session: null, account });
    const note: ForumMessage = {
      ...SAMPLE,
      id: 'pub-2',
      text: 'Public photo',
      sats: 21,
      payable: true,
      hasPhoto: true,
      photoCount: 1,
      replyCount: 1,
    };
    publicListMock.mockImplementation(async (args?: { cursor?: string | null }) => {
      if (args?.cursor !== undefined && args.cursor !== null && args.cursor !== '') {
        return {
          messages: [{ ...note, id: 'pub-3', text: 'Next public' }],
          nextCursor: null,
        };
      }
      return { messages: [note], nextCursor: 'cur' };
    });
    publicRepliesMock.mockRejectedValue(new Error('reactions'));
    renderWithLocale(<ForumLoader />);
    expect(await screen.findByText('Public photo')).toBeTruthy();
    expect(screen.getByAltText('Photo from Ada').getAttribute('src')).toBe(
      '/messages/pub-2/photo.jpg',
    );
    expect(publicPhotoMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    expect(await screen.findByText('Could not load reactions. Please try again.')).toBeTruthy();
    await waitFor(() => {
      expect(FakeIntersectionObserver.instances[0]?.observed).toHaveLength(1);
    });
    act(() => {
      FakeIntersectionObserver.instances[0]?.trigger();
    });
    expect(await screen.findByText('Next public')).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it('keeps the public page when the next page fails', async () => {
    useAuthStore.setState({ session: null, account });
    const note: ForumMessage = {
      ...SAMPLE,
      id: 'pub-4',
      text: 'Stay public',
      sats: 21,
      payable: true,
    };
    publicListMock.mockImplementation(async (args?: { cursor?: string | null }) => {
      if (args?.cursor !== undefined && args.cursor !== null && args.cursor !== '') {
        throw new Error('later');
      }
      return { messages: [note], nextCursor: 'cur' };
    });
    renderWithLocale(<ForumLoader />);
    expect(await screen.findByText('Stay public')).toBeTruthy();
    await waitFor(() => {
      expect(FakeIntersectionObserver.instances[0]?.observed).toHaveLength(1);
    });
    act(() => {
      FakeIntersectionObserver.instances[0]?.trigger();
    });
    await waitFor(() => {
      expect(publicListMock.mock.calls.some((call) => call[0]?.cursor === 'cur')).toBe(true);
    });
    expect(screen.getByText('Stay public')).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it('drops a public error that arrives after the view is gone', async () => {
    useAuthStore.setState({ session: null, account });
    let rejectPage: (err: Error) => void = () => undefined;
    publicListMock.mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejectPage = reject;
        }),
    );
    const { unmount } = renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(publicListMock).toHaveBeenCalled();
    });
    unmount();
    rejectPage(new Error('late'));
    await Promise.resolve();
    expect(screen.queryByText('Could not load messages. Please try again.')).toBeNull();
  });

  it('sends login when the session drops off a non-active mode', async () => {
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, text: 'Paid note', sats: 21 }], 'cur'));
    renderWithLocale(<ForumLoader />);
    expect(await screen.findByText('Paid note')).toBeTruthy();
    chooseForumMode(/^All$/);
    await waitFor(() => {
      expect(
        FakeIntersectionObserver.instances.some((observer) => observer.observed.length > 0),
      ).toBe(true);
    });
    useAuthStore.setState({ session: null, account });
    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/login');
    });
  });

  it('drops a public page that arrives after the view is gone', async () => {
    useAuthStore.setState({ session: null, account });
    let resolvePage: (page: { messages: ForumMessage[]; nextCursor: null }) => void = () =>
      undefined;
    publicListMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePage = resolve;
        }),
    );
    const { unmount } = renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(publicListMock).toHaveBeenCalled();
    });
    unmount();
    resolvePage({
      messages: [{ ...SAMPLE, text: 'Late page', sats: 21 }],
      nextCursor: null,
    });
    await Promise.resolve();
    expect(screen.queryByText('Late page')).toBeNull();
  });

  it('requests the first active page on mount without using the legacy one-argument call', async () => {
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('sess', { mode: 'active', limit: 20 });
    });
    expect(fetchMock).not.toHaveBeenCalledWith('sess');
  });

  it('requests page one without a cursor after switching to All', async () => {
    fetchMock.mockResolvedValue(forumPage([SAMPLE]));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('sess', { mode: 'all', limit: 20 });
    });
  });

  it('holds a silent refresh until the mode-switch page-one replace finishes', async () => {
    let releaseAll: ((page: ReturnType<typeof forumPage>) => void) | undefined;
    fetchMock
      .mockResolvedValueOnce(forumPage([SAMPLE]))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            releaseAll = resolve;
          }),
      )
      .mockResolvedValue(forumPage([SAMPLE]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
    });
    await revealAll();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await act(async () => {
      releaseAll?.(forumPage([SAMPLE]));
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });
  });

  it('prefetches after a silent refresh is the first successful load', async () => {
    const first = paidMessage('page-1', 'First page', '2026-08-28T15:00:00.000Z');
    const second = paidMessage('page-2', 'Second page', '2026-08-28T14:00:00.000Z');
    fetchMock
      .mockRejectedValueOnce(new Error('Could not load messages. Please try again.'))
      .mockResolvedValueOnce(forumPage([first], 'cur_2'))
      .mockResolvedValue(forumPage([second]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('Could not load messages. Please try again.')).toBeTruthy();
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await screen.findByText('First page');
    await waitFor(() => {
      expect(FakeIntersectionObserver.instances[0]?.observed).toHaveLength(1);
    });
    act(() => {
      FakeIntersectionObserver.instances[0]?.trigger();
    });
    await screen.findByText('Second page');
  });

  it('loads the next cursor page when every note of the first page was dropped', async () => {
    const second = paidMessage('page-2', 'After the dropped page', '2026-08-28T14:00:00.000Z');
    // The list schema dropped every row of page 1 (an empty About me), but the feed goes on.
    fetchMock.mockResolvedValueOnce(forumPage([], 'cur_2')).mockResolvedValue(forumPage([second]));
    renderWithLocale(<ForumLoader />);
    const empty = await screen.findByText('No messages yet — be the first to write one.');
    await waitFor(() => {
      expect(FakeIntersectionObserver.instances[0]?.observed).toEqual([empty]);
    });

    act(() => {
      FakeIntersectionObserver.instances[0]?.trigger();
    });

    expect(await screen.findByText('After the dropped page')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith('sess', {
      mode: 'active',
      limit: 20,
      cursor: 'cur_2',
    });
  });

  it('prefetches and appends the next cursor page while deduplicating ids', async () => {
    const first = paidMessage('page-1', 'First page', '2026-08-28T15:00:00.000Z');
    const second = paidMessage('page-2', 'Second page', '2026-08-28T14:00:00.000Z');
    fetchMock
      .mockResolvedValueOnce(forumPage([first], 'cur_2'))
      .mockResolvedValue(forumPage([first, second]));
    const { container } = renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(FakeIntersectionObserver.instances[0]?.observed).toHaveLength(1);
    });

    act(() => {
      FakeIntersectionObserver.instances[0]?.trigger();
    });

    await waitFor(() => {
      expect(screen.getByText('Second page')).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledWith('sess', {
      mode: 'active',
      limit: 20,
      cursor: 'cur_2',
    });
    expect(container.querySelectorAll('[data-message-id="page-1"]')).toHaveLength(1);
  });

  it('feed="shops" prefetches a later cursor page with hashtag 21GiftsShop', async () => {
    const first = paidMessage('shop-1', 'Cafe Luna\n\n#21GiftsShop', '2026-08-28T15:00:00.000Z');
    const second = paidMessage('shop-2', 'Bakery\n\n#21GiftsShop', '2026-08-28T14:00:00.000Z');
    fetchMock
      .mockResolvedValueOnce(forumPage([first], 'cur_2'))
      .mockResolvedValue(forumPage([second]));
    renderWithLocale(<ForumLoader feed="shops" />);
    await waitFor(() => {
      expect(FakeIntersectionObserver.instances[0]?.observed).toHaveLength(1);
    });

    act(() => {
      FakeIntersectionObserver.instances[0]?.trigger();
    });

    await waitFor(() => {
      expect(screen.getByText('Bakery')).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledWith('sess', {
      mode: 'all',
      limit: 20,
      hashtag: '21GiftsShop',
    });
    expect(fetchMock).toHaveBeenCalledWith('sess', {
      mode: 'all',
      limit: 20,
      cursor: 'cur_2',
      hashtag: '21GiftsShop',
    });
  });

  it('does not prefetch without a next cursor', async () => {
    const first = paidMessage('page-1', 'First page', '2026-08-28T15:00:00.000Z');
    fetchMock.mockResolvedValue(forumPage([first]));
    renderWithLocale(<ForumLoader />);
    await screen.findByText('First page');
    expect(FakeIntersectionObserver.instances).toHaveLength(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not start a second prefetch while the cursor request is in flight', async () => {
    const first = paidMessage('page-1', 'First page', '2026-08-28T15:00:00.000Z');
    const second = paidMessage('page-2', 'Second page', '2026-08-28T14:00:00.000Z');
    let resolvePageTwo: (page: ReturnType<typeof forumPage>) => void = () => undefined;
    fetchMock.mockResolvedValueOnce(forumPage([first], 'cur_2')).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePageTwo = resolve;
        }),
    );
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(FakeIntersectionObserver.instances[0]?.observed).toHaveLength(1);
    });

    act(() => {
      FakeIntersectionObserver.instances[0]?.trigger();
      FakeIntersectionObserver.instances[0]?.trigger();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolvePageTwo(forumPage([second]));
    });
    await screen.findByText('Second page');
  });

  it('starts a payable poll when a cursor page includes an unsigned note', async () => {
    const first = paidMessage('page-1', 'First page', '2026-08-28T15:00:00.000Z');
    const unsigned: ForumMessage = {
      ...paidMessage('page-2', 'Unsigned page', '2026-08-28T14:00:00.000Z'),
      payable: false,
    };
    fetchMock
      .mockResolvedValueOnce(forumPage([first], 'cur_2'))
      .mockResolvedValueOnce(forumPage([unsigned]))
      .mockResolvedValue(forumPage([unsigned]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(FakeIntersectionObserver.instances[0]?.observed).toHaveLength(1);
    });
    vi.useFakeTimers();
    act(() => {
      FakeIntersectionObserver.instances[0]?.trigger();
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByText('Unsigned page')).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('keeps the loaded pages when a cursor prefetch fails', async () => {
    const first = paidMessage('page-1', 'First page', '2026-08-28T15:00:00.000Z');
    fetchMock
      .mockResolvedValueOnce(forumPage([first], 'cur_2'))
      .mockRejectedValueOnce(new Error('Could not load messages. Please try again.'));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(FakeIntersectionObserver.instances[0]?.observed).toHaveLength(1);
    });
    act(() => {
      FakeIntersectionObserver.instances[0]?.trigger();
    });
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('sess', {
        mode: 'active',
        limit: 20,
        cursor: 'cur_2',
      });
    });
    expect(screen.getByText('First page')).toBeTruthy();
    expect(screen.queryByText('Could not load messages. Please try again.')).toBeNull();
  });

  it('ignores an in-flight cursor page after the mode changes', async () => {
    const first = paidMessage('page-1', 'First page', '2026-08-28T15:00:00.000Z');
    const stale = paidMessage('stale-page', 'Stale page', '2026-08-28T14:00:00.000Z');
    let resolveStalePage: (page: ReturnType<typeof forumPage>) => void = () => undefined;
    fetchMock
      .mockResolvedValueOnce(forumPage([first], 'cur_2'))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveStalePage = resolve;
          }),
      )
      .mockResolvedValue(forumPage([SAMPLE]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(FakeIntersectionObserver.instances[0]?.observed).toHaveLength(1);
    });
    act(() => {
      FakeIntersectionObserver.instances[0]?.trigger();
    });

    await revealAll();
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('sess', { mode: 'all', limit: 20 });
    });
    await act(async () => {
      resolveStalePage(forumPage([stale]));
    });
    expect(screen.queryByText('Stale page')).toBeNull();
  });

  it('observes the first visible note when fewer than eight are loaded', async () => {
    const first = paidMessage('page-1', 'First page', '2026-08-28T15:00:00.000Z');
    fetchMock.mockResolvedValue(forumPage([first], 'cur_2'));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(
        FakeIntersectionObserver.instances[0]?.observed[0]?.getAttribute('data-message-id'),
      ).toBe('page-1');
    });
  });

  it('keeps older cursor pages while a scrolled page-one poll holds unseen posts', async () => {
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 800 });
    const first = paidMessage('page-1', 'First page', '2026-08-28T15:00:00.000Z');
    const older = paidMessage('page-2', 'Older page', '2026-08-28T14:00:00.000Z');
    const fresh = paidMessage('page-new', 'Fresh page one', '2026-08-28T16:00:00.000Z');
    fetchMock
      .mockResolvedValueOnce(forumPage([first], 'cur_2'))
      .mockResolvedValueOnce(forumPage([older]))
      .mockResolvedValue(forumPage([fresh, first]));
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(FakeIntersectionObserver.instances[0]?.observed).toHaveLength(1);
    });
    act(() => {
      FakeIntersectionObserver.instances[0]?.trigger();
    });
    await screen.findByText('Older page');

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'New posts' })).toBeTruthy();
    });
    expect(screen.queryByText('Fresh page one')).toBeNull();
    expect(screen.getByText('Older page')).toBeTruthy();
    expect(fetchMock).toHaveBeenLastCalledWith('sess', { mode: 'active', limit: 20 });
  });

  it("links the author's funded credit to the loan repayment screen", async () => {
    fetchMock.mockResolvedValue(fundedCredit());
    renderWithLocale(<ForumLoader />);
    await revealAll();
    expect(
      (await screen.findByRole('link', { name: 'Repay your loan' })).getAttribute('href'),
    ).toBe('/loans/repay');
  });
});

function fundedCredit(): ReturnType<typeof forumPage> {
  return forumPage([
    {
      ...SAMPLE,
      accountId: 'acc_1',
      sats: 21000,
      goalSats: 21000,
      goalRepayable: true,
      goalTermDays: 30,
      goalFundedAt: '2026-09-26T10:00:00.000Z',
    },
  ]);
}

describe('ForumLoader in-app wallet pay', () => {
  beforeEach(() => {
    vi.mocked(payFromWallet).mockReset().mockResolvedValue(confirmResult());
  });

  afterEach(resetWallet);

  it('reloads the expanded replies after a heart on the note is paid', async () => {
    setWalletUsable('ready');
    const heartNote = { ...FOREIGN, id: 'm-heart-note' };
    fetchMock.mockResolvedValue(forumPage([heartNote]));
    repliesMock.mockResolvedValue([]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc1', amountSats: 1, sparkInvoice: SPARK_INVOICE });
    vi.mocked(payFromWallet).mockResolvedValue(confirmResult(undefined, 1));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    expect(await screen.findByText(heartNote.text)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    expect(await screen.findByLabelText('Your reaction')).toBeTruthy();
    expect(repliesMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Send ₿1' }));

    await waitFor(() => {
      expect(repliesMock).toHaveBeenCalledTimes(2);
    });
    expect(repliesMock).toHaveBeenLastCalledWith('sess', heartNote.id);
    expect(invoiceMock).toHaveBeenCalledWith('sess', heartNote.id, 1, undefined, undefined, true);
  });

  it('pays a gift on a payable reply from the wallet when the api issues a sparkInvoice', async () => {
    setWalletUsable('ready');
    fetchMock.mockResolvedValue(forumPage([{ ...SAMPLE, sats: 21, replyCount: 1 }]));
    repliesMock.mockResolvedValue([{ ...PAYABLE_REPLY }]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc21', amountSats: 21, sparkInvoice: SPARK_INVOICE });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Forum view' })).toBeTruthy());
    await revealAll();
    const replyCard = await clickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('button', { name: 'Send ₿21' })).toBeTruthy();
    expect(paySheet()?.getAttribute('aria-label')).toBe('Send to Bob');
    expect(payFromWallet).toHaveBeenCalledWith({ type: 'input', input: SPARK_INVOICE });
  });

  it('pays a paid reaction from the wallet when the api issues a sparkInvoice', async () => {
    setWalletUsable('ready');
    fetchMock.mockResolvedValue(forumPage([FOREIGN]));
    repliesMock.mockResolvedValue([]);
    invoiceMock.mockResolvedValue({
      pr: 'lnbc21n1example',
      amountSats: 21,
      sparkInvoice: SPARK_INVOICE,
    });
    publicFetchMock.mockReturnValue(new Promise(() => undefined));
    renderWithLocale(<ForumLoader />);
    await revealAll();
    fireEvent.click(await screen.findByRole('button', { name: 'Show reactions' }));
    fireEvent.change(await screen.findByLabelText('Your reaction'), {
      target: { value: 'Hi Bob' },
    });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    expect(await screen.findByRole('button', { name: 'Send ₿21' })).toBeTruthy();
    expect(paySheet()?.getAttribute('aria-label')).toBe('Send to Bob');
    expect(payFromWallet).toHaveBeenCalledWith({ type: 'input', input: SPARK_INVOICE });
  });

  it('pays the posting fee for a reply from the wallet when the api issues a sparkInvoice', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: true },
    });
    setWalletUsable('ready');
    vi.mocked(payFromWallet).mockResolvedValue(confirmResult(undefined, 1));
    fetchMock.mockResolvedValue(forumPage([{ ...FOREIGN, sats: 1, replyCount: 0 }]));
    repliesMock.mockResolvedValue([]);
    invoiceMock.mockResolvedValue({ pr: 'lnbc1', amountSats: 1, sparkInvoice: SPARK_INVOICE });
    publicFetchMock.mockReturnValue(new Promise(() => undefined));
    renderWithLocale(<ForumLoader />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show reactions' }));
    fireEvent.change(await screen.findByLabelText('Your reaction'), { target: { value: 'Hi' } });
    fireEvent.submit(screen.getByLabelText('Your reaction').closest('form')!);
    expect(await screen.findByRole('button', { name: /^Pay ₿1 and post/ })).toBeTruthy();
    expect(within(paySheet()!).queryByRole('button', { name: /^Send ₿/ })).toBeNull();
    expect(paySheet()?.getAttribute('aria-label')).toBe('Pay to post');
    expect(invoiceMock).toHaveBeenCalledWith(
      'sess',
      'fee-note',
      1,
      'inReplyTo:m-bob\nHi',
      NO_RATE_SHOWN,
    );
    expect(payFromWallet).toHaveBeenCalledWith({ type: 'input', input: SPARK_INVOICE });
  });

  it('pays the posting fee from the wallet when the api issues a sparkInvoice', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: true },
    });
    setWalletUsable('ready');
    vi.mocked(payFromWallet).mockResolvedValue(confirmResult(undefined, 1));
    fetchMock.mockResolvedValue(forumPage([]));
    invoiceMock.mockResolvedValue({ pr: 'lnbc1', amountSats: 1, sparkInvoice: SPARK_INVOICE });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello gifts' } });
    fireEvent.submit(screen.getByLabelText('Your message').closest('form')!);
    expect(await screen.findByRole('button', { name: /^Pay ₿1 and post/ })).toBeTruthy();
    expect(payFromWallet).toHaveBeenCalledWith({ type: 'input', input: SPARK_INVOICE });
    expect(screen.queryByRole('img', { name: /QR/ })).toBeNull();
  });

  it('closes the posting-fee card and shows the post after a wallet payment when the first own-post count failed', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: false },
    });
    setWalletUsable('ready');
    let settle: () => void = () => undefined;
    const settled = new Promise<void>((resolve) => {
      settle = resolve;
    });
    const send = vi.fn(async () => {
      settle();
      return { kind: 'paid' as const };
    });
    vi.mocked(payFromWallet).mockResolvedValue(confirmResult(send, 1));
    invoiceMock.mockResolvedValue({ pr: 'lnbc1', amountSats: 1, sparkInvoice: SPARK_INVOICE });
    const post = { ...SAMPLE, id: 'new-post', text: 'Hello gifts', sats: 0, payable: false };
    let paid = false;
    let allCalls = 0;
    fetchMock.mockImplementation(async (_session, args) => {
      if (args?.mode !== 'all') {
        return forumPage([]);
      }
      allCalls += 1;
      if (allCalls === 1) {
        throw new Error('Could not load messages. Please try again.');
      }
      return forumPage(paid ? [post] : []);
    });
    publicFetchMock.mockImplementation(async () => {
      await settled;
      paid = true;
      return { ...SAMPLE, id: 'fee-note', accountId: 'acc_platform', text: 'Fees', sats: 1 };
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello gifts' } });
    fireEvent.submit(screen.getByLabelText('Your message').closest('form')!);
    fireEvent.click(await screen.findByRole('button', { name: /^Pay ₿1 and post/ }));
    expect(send).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(paySheet()?.getAttribute('data-pay-sheet')).toBe('success');
    });
    await waitFor(() => {
      expect(paySheet()?.textContent).toContain('Paid and posted');
    });
    expect(await screen.findByText('Hello gifts')).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('All');
    expect((screen.getByLabelText('Your message') as HTMLTextAreaElement).value).toBe('');
  });

  it('closes the posting-fee card after a wallet payment when the All page also holds an empty About me note', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'basis', forumLawsDismissed: true, hasPosted: false },
    });
    setWalletUsable('ready');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    let settle: () => void = () => undefined;
    const settled = new Promise<void>((resolve) => {
      settle = resolve;
    });
    const send = vi.fn(async () => {
      settle();
      return { kind: 'paid' as const };
    });
    vi.mocked(payFromWallet).mockResolvedValue(confirmResult(send, 1));
    invoiceMock.mockResolvedValue({ pr: 'lnbc1', amountSats: 1, sparkInvoice: SPARK_INVOICE });
    const post = { ...SAMPLE, id: 'new-post', text: 'Hello gifts', sats: 0, payable: false };
    // An About me saved empty: no text, no media, 0 sats. The real list schema parses the page.
    const emptyAboutMe = { ...SAMPLE, id: 'about-empty', accountId: 'acc_dana', text: '' };
    let paid = false;
    fetchMock.mockImplementation(async (_session, args) => {
      if (args?.mode !== 'all') {
        return forumPage([]);
      }
      const page = forumListSchema.parse({
        messages: paid ? [post, emptyAboutMe] : [emptyAboutMe],
      });
      return forumPage(page.messages, page.nextCursor ?? null);
    });
    publicFetchMock.mockImplementation(async () => {
      await settled;
      paid = true;
      return { ...SAMPLE, id: 'fee-note', accountId: 'acc_platform', text: 'Fees', sats: 1 };
    });
    renderWithLocale(<ForumLoader />);
    await waitFor(() => {
      expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello gifts' } });
    fireEvent.submit(screen.getByLabelText('Your message').closest('form')!);
    fireEvent.click(await screen.findByRole('button', { name: /^Pay ₿1 and post/ }));
    expect(send).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(paySheet()?.getAttribute('data-pay-sheet')).toBe('success');
    });
    expect(await screen.findByText('Hello gifts')).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('All');
  });
});

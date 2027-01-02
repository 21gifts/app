import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemberIdentityPills } from '@/components/MemberIdentityPills';
import { MemberProfileScreen } from '@/components/MemberProfileScreen';
import { MOTION_SWAP_FADE_MS } from '@/lib/motion';
import { PAY_SHEET_HOLD_MS } from '@/components/PaySheet';
import {
  agreeToRules,
  CannotReceiveError,
  CreditClosedError,
  fetchComposeTarget,
  NoteDeletedError,
  fetchFxSpot,
  fetchMember,
  fetchMemberPosts,
  fetchMemberShops,
  fetchMemberCredits,
  fetchShopNoteEdits,
  postTrustAppoint,
  setMessageShopText,
  fetchMemberReplies,
  fetchMessagePhoto,
  fetchPublicMessage,
  fetchPublicMessagePhoto,
  fetchReplies,
  markNotificationsReadForMessage,
  openConversation,
  postMessage,
  postMessageInvoice,
  setName,
  WalletRequiredError,
} from '@/lib/api';
import {
  FORUM_MESSAGE_MAX_LENGTH,
  memberProfileSchema,
  type Account,
  type ForumMessage,
  type ForumReplies,
  type MemberProfile,
} from '@/lib/api-types';
import { formatForumTimeFromMs } from '@/lib/forum-time';
import { MissingRequirementsError } from '@/lib/missing-requirements';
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

/** Status line of an open pay sheet while the in-app wallet is unavailable in tests. */
const PAY_UNAVAILABLE = 'Your 21.gifts wallet is not available here, so this cannot be paid.';

const push = vi.fn();
const refresh = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: (): { push: typeof push; replace: typeof push; refresh: typeof refresh } => ({
    push,
    replace: push,
    refresh,
  }),
  usePathname: (): string => '/',
  useSearchParams: (): URLSearchParams => new URLSearchParams(),
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('@/lib/api', () => ({
  fetchMessages: vi.fn(),
  postMessage: vi.fn(),
  postMessageVideo: vi.fn(),
  postMessageInvoice: vi.fn(),
  NoteDeletedError: class NoteDeletedError extends Error {
    constructor() {
      super('This note was deleted');
      this.name = 'NoteDeletedError';
    }
  },
  CannotReceiveError: class CannotReceiveError extends Error {
    constructor() {
      super('cannot_receive');
      this.name = 'CannotReceiveError';
    }
  },
  CreditClosedError: class CreditClosedError extends Error {
    constructor() {
      super('credit_closed');
      this.name = 'CreditClosedError';
    }
  },
  WalletRequiredError: class WalletRequiredError extends Error {
    constructor() {
      super('wallet_required');
      this.name = 'WalletRequiredError';
    }
  },
  fetchComposeTarget: vi.fn(),
  fetchPublicMessage: vi.fn(),
  dismissForumLaws: vi.fn(),
  fetchMessagePhoto: vi.fn(),
  fetchPublicMessagePhoto: vi.fn(),
  fetchMemberPosts: vi.fn(),
  fetchMemberShops: vi.fn(),
  fetchMemberCredits: vi.fn(),
  fetchAboutMePhoto: vi.fn(),
  fetchProfilePhoto: vi.fn().mockRejectedValue(new Error('none')),
  fetchWideBanner: vi.fn().mockRejectedValue(new Error('none')),
  putAboutMe: vi.fn(),
  putProfilePhoto: vi.fn(),
  putWideBanner: vi.fn(),
  fetchMemberReplies: vi.fn(),
  fetchReplies: vi.fn(),
  openConversation: vi.fn(),
  agreeToRules: vi.fn(),
  setName: vi.fn(),
  setLocation: vi.fn(),
  skipSetup: vi.fn(),
  fetchMember: vi.fn(),
  postTrustVerify: vi.fn(),
  postTrustPropose: vi.fn(),
  postTrustConfirm: vi.fn(),
  postTrustAppoint: vi.fn(),
  fetchFxSpot: vi
    .fn()
    .mockResolvedValue({ asOf: '2026-10-07T00:00:00.000Z', source: 'test', rates: {} }),
  fetchShopNoteEdits: vi.fn(),
  setMessageShopText: vi.fn(),
  markNotificationsReadForMessage: vi.fn().mockResolvedValue({ ok: true, tags: [] }),
}));

vi.mock('@/components/SendFromWalletButton', () => ({
  SendFromWalletButton: ({ username }: { username: string }) => (
    <p data-testid="send-from-wallet" data-username={username} />
  ),
}));

let hydrateReady = true;

vi.mock('@/hooks/useHydrateSession', () => ({
  useHydrateSession: (): { ready: boolean } => ({ ready: hydrateReady }),
}));

const photoMock = vi.mocked(fetchMessagePhoto);
const NULL_TRUST = {
  verifiedBy: null,
  proposedBy: null,
  confirmedBy: null,
  appointedBy: null,
};
const originalClipboard = navigator.clipboard;

/** Stub `navigator.clipboard.writeText`. */
function stubClipboard(writeText: () => Promise<void>): ReturnType<typeof vi.fn> {
  const fn = vi.fn(writeText);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    writable: true,
    value: { writeText: fn },
  });
  return fn;
}

const profile: MemberProfile = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Carol',
  username: 'carol',
  location: null,
  role: 'verified',
  lightningAddress: 'carol@21.gifts',
  createdAt: '2026-01-15T12:00:00.000Z',
  aboutMe: null,
  aboutMeHasPhoto: false,
  profileMessage: null,
  postCount: 0,
  replyCount: 0,
  trust: NULL_TRUST,
};

const note = {
  id: '33333333-3333-4333-8333-333333333333',
  accountId: profile.id,
  name: 'Carol',
  text: 'Hello from my profile note.',
  createdAt: '2026-08-01T10:00:00.000Z',
  sats: 21,
  payable: true,
  hasPhoto: false,
  photoCount: 0,
  hasVideo: false,
  videoContentType: null,
  role: 'verified' as const,
  replyCount: 0,
  heartCount: 0,
  hearted: false,
};

function fundedCredit(): ForumMessage {
  return {
    ...note,
    sats: 21000,
    goalSats: 21000,
    goalRepayable: true,
    goalTermDays: 30,
    goalFundedAt: '2026-09-26T10:00:00.000Z',
  };
}

const profileWithNote: MemberProfile = {
  ...profile,
  profileMessage: note,
  postCount: 1,
};

const secondPost = {
  ...note,
  id: '44444444-4444-4444-8444-444444444444',
  text: 'Second post from Carol.',
  createdAt: '2026-08-02T10:00:00.000Z',
  sats: 0,
};

const stalePinReply = {
  ...note,
  id: '77777777-7777-4777-8777-777777777777',
  text: 'Stale pin thread reply.',
  sats: 0,
  payable: false,
};

const liveSecondReply = {
  ...secondPost,
  id: '88888888-8888-4888-8888-888888888888',
  text: 'Live second-post reply.',
  sats: 0,
  payable: false,
};

const activityReply = {
  ...note,
  id: '66666666-6666-4666-8666-666666666666',
  text: 'A reply from Carol.',
  createdAt: '2026-08-03T10:00:00.000Z',
  sats: 0,
  payable: false,
  parentId: '55555555-5555-4555-8555-555555555555',
};

const account: Account = {
  id: '11111111-1111-4111-8111-111111111111',
  linkingKey: null,
  role: 'basis',
  name: 'Ada',
  location: null,
  lightningAddress: null,
  lightningAddressVerified: false,
  forumLawsDismissed: true,
  createdAt: 1,
  rulesAgreedAt: 1,
  viewKey: 'a'.repeat(64),
  aboutMe: null,
  aboutMeHasPhoto: false,
  setup: null,
  missing: [],
};

const originalUserAgent = navigator.userAgent;

async function openPostsShowingNote(feedNote: ForumMessage = note): Promise<void> {
  vi.mocked(fetchMemberPosts).mockResolvedValue([feedNote]);
  const postsButton = screen.getByRole('button', { name: /posts?/ });
  if (postsButton.getAttribute('aria-pressed') !== 'true') {
    fireEvent.click(postsButton);
  }
  await screen.findByText(feedNote.text);
}

/** Shop text is split from the shop chip, so the raw stored line is not one node. */
async function openShopPosts(feedNote: ForumMessage): Promise<void> {
  vi.mocked(fetchMemberPosts).mockResolvedValue([feedNote]);
  const postsButton = screen.getByRole('button', { name: /posts?/ });
  if (postsButton.getAttribute('aria-pressed') !== 'true') {
    fireEvent.click(postsButton);
  }
  await screen.findByText('Cafe Luna is open every morning.');
}

function stubShopPhotoFetch(): void {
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
}

async function openPostsShowingPhotoNote(): Promise<void> {
  vi.mocked(fetchMemberPosts).mockResolvedValue([{ ...note, hasPhoto: true, photoCount: 1 }]);
  const postsButton = screen.getByRole('button', { name: /posts?/ });
  if (postsButton.getAttribute('aria-pressed') !== 'true') {
    fireEvent.click(postsButton);
  }
  await screen.findByText('Hello from my profile note.');
}

async function expandNote(feedNote: ForumMessage = note): Promise<void> {
  await openPostsShowingNote(feedNote);
  fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
  await waitFor(() => {
    expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    expect((screen.getByLabelText('Your reaction') as HTMLTextAreaElement).disabled).toBe(false);
    expect((screen.getByRole('button', { name: 'Post' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });
}

const PAYABLE_NESTED: ForumMessage = {
  ...stalePinReply,
  id: 'r-pay',
  text: 'Payable nested reply.',
  payable: true,
  sats: 7,
};

async function expandAndClickReplyGift(
  feedNote: ForumMessage = { ...note, replyCount: 1 },
): Promise<HTMLElement> {
  vi.mocked(fetchReplies).mockResolvedValue([PAYABLE_NESTED]);
  await expandNote(feedNote);
  const replyCard = document.querySelector('[data-reply-id="r-pay"]') as HTMLElement;
  fireEvent.click(within(replyCard).getByRole('button', { name: 'Send Bitcoin' }));
  return replyCard;
}

function expandCard(text: string): HTMLLIElement {
  const row = screen.getByText(text).closest('li');
  expect(row).toBeTruthy();
  const expand = row?.querySelector<HTMLButtonElement>('[aria-label="Show reactions"]');
  expect(expand).toBeTruthy();
  fireEvent.click(expand as HTMLButtonElement);
  return row as HTMLLIElement;
}

async function renderTwoPostFeed(posts: ForumMessage[] = [secondPost, note]): Promise<void> {
  vi.mocked(fetchMemberPosts).mockResolvedValue(posts);
  renderWithLocale(
    <MemberProfileScreen
      profile={{ ...profileWithNote, postCount: 2 }}
      received={[]}
      donated={[]}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: '2 posts' }));
  await screen.findByText('Second post from Carol.');
}

function fillPaidReply(text: string, amount = '1'): void {
  fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: text } });
  fireEvent.change(screen.getByLabelText('Amount'), { target: { value: amount } });
}

beforeEach(() => {
  vi.mocked(fetchFxSpot)
    .mockReset()
    .mockResolvedValue({ asOf: '2026-10-07T00:00:00.000Z', source: 'test', rates: {} });
  hydrateReady = true;
  vi.clearAllMocks();
  push.mockClear();
  vi.mocked(fetchMemberPosts).mockResolvedValue([]);
  vi.mocked(fetchMemberShops).mockResolvedValue([]);
  vi.mocked(fetchMemberCredits).mockResolvedValue([]);
  vi.mocked(fetchMemberReplies).mockResolvedValue([]);
  vi.mocked(fetchReplies).mockResolvedValue([]);
  vi.mocked(openConversation).mockResolvedValue({
    id: 'conv-1',
    kind: 'member_member',
    name: 'Carol',
    lastText: '',
    lastAt: '2026-01-01T00:00:00.000Z',
    lastFromMe: false,
    lastSats: 0,
    unreadMessageCount: 0,
    unread: false,
  });
  vi.mocked(postMessageInvoice).mockResolvedValue({ pr: 'lnbc1', amountSats: 21 });
  vi.mocked(fetchComposeTarget).mockResolvedValue({
    messageId: 'fee-note',
    sats: 0,
    firstPostFree: false,
  });
  vi.mocked(fetchPublicMessage).mockResolvedValue(null);
  vi.mocked(postMessage).mockResolvedValue({
    ...note,
    id: '44444444-4444-4444-8444-444444444444',
    text: 'reply',
  });
  useAuthStore.setState({
    session: 'sess',
    account,
  });
  photoMock.mockResolvedValue(new Blob([new Uint8Array([1])], { type: 'image/jpeg' }));
  vi.mocked(fetchPublicMessagePhoto).mockResolvedValue(
    new Blob([new Uint8Array([1])], { type: 'image/jpeg' }),
  );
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
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status: 404 })),
  );
});

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.mocked(useWalletPay).mockRestore();
  await act(async () => {
    await Promise.resolve();
  });
  cleanup();
  window.history.pushState(null, '', '/');
  Object.defineProperty(navigator, 'userAgent', {
    configurable: true,
    value: originalUserAgent,
  });
  Object.assign(navigator, { clipboard: originalClipboard });
});

const NO_RATE_SHOWN = {
  amountUsd: null,
  amountChf: null,
  amountEur: null,
  amountPhp: null,
};

describe('MemberProfileScreen', () => {
  it('keeps member notes ₿-only when the spot rate fails', async () => {
    vi.mocked(fetchFxSpot).mockRejectedValueOnce(new Error('spot down'));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await openPostsShowingNote();
    expect(screen.queryByText('—')).toBeNull();
  });

  it('factsOnly shows the public gifts facts without the profile heading or Message', () => {
    renderWithLocale(
      <MemberProfileScreen
        factsOnly
        profile={{ ...profile, fundingReviewedAt: 1_700_000_000_000 }}
        received={[]}
        donated={[]}
      />,
    );
    expect(screen.queryByRole('heading', { name: 'Profile' })).toBeNull();
    expect(screen.getByText('carol@21.gifts')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Shop sticker' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Message' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Verified' }));
    expect(
      screen.getByText('A moderator has met this person in real life and confirmed they are real.'),
    ).toBeTruthy();
    const fundingLabel = `Takes part in the 21.gifts funding program since ${formatForumTimeFromMs(
      1_700_000_000_000,
      'en',
    )}`;
    const fundingMark = screen.getByRole('button', {
      name: /Takes part in the 21.gifts funding program since/,
    });
    expect(fundingMark).toBeTruthy();
    expect(fundingMark.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText(fundingLabel)).toBeNull();
    fireEvent.click(fundingMark);
    expect(screen.getByText(fundingLabel)).toBeTruthy();
    expect(fundingMark.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(fundingMark);
    expect(screen.queryByText(fundingLabel)).toBeNull();
    expect(fundingMark.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: /Reviewed by a moderator/ })).toBeNull();
  });

  it('factsOnly shows the role pill without a reviewed pill', () => {
    renderWithLocale(
      <MemberProfileScreen factsOnly profile={profile} received={[]} donated={[]} />,
    );
    expect(screen.getByRole('button', { name: 'Verified' })).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: /Takes part in the 21.gifts funding program/ }),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: /Reviewed by a moderator/ })).toBeNull();
  });

  it('factsOnly omits the role and reviewed pills for a basis member', () => {
    renderWithLocale(
      <MemberProfileScreen
        factsOnly
        profile={{ ...profile, role: 'basis' }}
        received={[]}
        donated={[]}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Verified' })).toBeNull();
    expect(
      screen.queryByRole('button', { name: /Takes part in the 21.gifts funding program/ }),
    ).toBeNull();
    expect(screen.getByText('carol@21.gifts')).toBeTruthy();
  });

  it('shows one Software Developer pill with hint on the full card', () => {
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, role: 'software_developer' }}
        received={[]}
        donated={[]}
      />,
    );
    const tag = screen.getByRole('button', { name: 'Software Developer' });
    expect(screen.getAllByText('Software Developer')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Verified' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Moderator' })).toBeNull();
    fireEvent.click(tag);
    expect(
      screen.getByText('This person builds 21.gifts and moderates the living room.'),
    ).toBeTruthy();
  });

  it('factsOnly shows one Software Developer pill', () => {
    renderWithLocale(
      <MemberProfileScreen
        factsOnly
        profile={{ ...profile, role: 'software_developer' }}
        received={[]}
        donated={[]}
      />,
    );
    expect(screen.getByRole('button', { name: 'Software Developer' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Verified' })).toBeNull();
  });

  it('omits Software Developer for a basis member', () => {
    const { unmount } = renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, role: 'basis' }} received={[]} donated={[]} />,
    );
    expect(screen.queryByText('Software Developer')).toBeNull();
    unmount();
    renderWithLocale(
      <MemberProfileScreen
        factsOnly
        profile={{ ...profile, role: 'basis' }}
        received={[]}
        donated={[]}
      />,
    );
    expect(screen.queryByText('Software Developer')).toBeNull();
  });

  it('factsOnly shows the reviewed pill without a role pill', () => {
    renderWithLocale(
      <MemberProfileScreen
        factsOnly
        profile={{ ...profile, role: 'basis', fundingReviewedAt: 1_700_000_000_000 }}
        received={[]}
        donated={[]}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Verified' })).toBeNull();
    expect(
      screen.getByRole('button', { name: /Takes part in the 21.gifts funding program since/ }),
    ).toBeTruthy();
    expect(
      screen.queryByRole('img', { name: /Takes part in the 21.gifts funding program/ }),
    ).toBeNull();
  });

  it('omitPills hides the role pill on the facts card', () => {
    renderWithLocale(
      <MemberProfileScreen factsOnly omitPills profile={profile} received={[]} donated={[]} />,
    );
    expect(screen.queryByRole('button', { name: 'Verified' })).toBeNull();
    expect(screen.getByText('carol@21.gifts')).toBeTruthy();
  });

  it('MemberIdentityPills renders no marks while the profile is still loading', () => {
    renderWithLocale(
      <MemberIdentityPills profile={null}>
        {(marks, hints) => (
          <div>
            <span>Ada</span>
            {marks}
            {hints}
          </div>
        )}
      </MemberIdentityPills>,
    );
    expect(screen.getByText('Ada')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Verified' })).toBeNull();
  });

  it('shows the public photo and wide image and revokes them on unmount', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith(`/pictures/${profile.id}`)) {
          return new Response(new Uint8Array([1, 2]), {
            status: 200,
            headers: { 'content-type': 'image/jpeg' },
          });
        }
        if (url.endsWith(`/banners/${profile.id}`)) {
          return new Response(new Uint8Array([3, 4]), {
            status: 200,
            headers: { 'content-type': 'image/png' },
          });
        }
        return new Response(null, { status: 404 });
      }),
    );
    const view = renderWithLocale(
      <MemberProfileScreen profile={profile} received={[]} donated={[]} />,
    );
    expect(await screen.findByRole('img', { name: 'Profile photo' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Wide profile image' })).toBeTruthy();
    view.unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalled();
  });

  it('shows only the public photo when the wide image is missing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith(`/pictures/${profile.id}`)) {
          return new Response(new Uint8Array([1]), {
            status: 200,
            headers: { 'content-type': 'image/jpeg' },
          });
        }
        return new Response(null, { status: 404 });
      }),
    );
    renderWithLocale(<MemberProfileScreen profile={profile} received={[]} donated={[]} />);
    expect(await screen.findByRole('img', { name: 'Profile photo' })).toBeTruthy();
    expect(screen.queryByRole('img', { name: 'Wide profile image' })).toBeNull();
  });

  it('shows only the public wide image when the photo is missing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith(`/banners/${profile.id}`)) {
          return new Response(new Uint8Array([1]), {
            status: 200,
            headers: { 'content-type': 'image/webp' },
          });
        }
        return new Response(null, { status: 404 });
      }),
    );
    renderWithLocale(<MemberProfileScreen profile={profile} received={[]} donated={[]} />);
    expect(await screen.findByRole('img', { name: 'Wide profile image' })).toBeTruthy();
    expect(screen.queryByRole('img', { name: 'Profile photo' })).toBeNull();
  });

  it('draws nothing for a non-image body, an empty image, or a failed public image load', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith(`/pictures/${profile.id}`)) {
          return new Response('nope', { status: 200, headers: { 'content-type': 'text/plain' } });
        }
        return new Response(new Uint8Array(), {
          status: 200,
          headers: { 'content-type': 'image/jpeg' },
        });
      }),
    );
    const view = renderWithLocale(
      <MemberProfileScreen profile={profile} received={[]} donated={[]} />,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(screen.queryByRole('img', { name: 'Profile photo' })).toBeNull();
    expect(screen.queryByRole('img', { name: 'Wide profile image' })).toBeNull();
    view.unmount();

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline');
      }),
    );
    renderWithLocale(<MemberProfileScreen profile={profile} received={[]} donated={[]} />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(screen.queryByRole('img', { name: 'Profile photo' })).toBeNull();
    expect(screen.queryByRole('img', { name: 'Wide profile image' })).toBeNull();
  });

  it('does not fetch public images on the owner facts card and drops a late image after unmount', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    renderWithLocale(
      <MemberProfileScreen factsOnly profile={profile} received={[]} donated={[]} />,
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(fetchMock).not.toHaveBeenCalled();

    const pending: Array<(response: Response) => void> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            pending.push(resolve);
          }),
      ),
    );
    const view = renderWithLocale(
      <MemberProfileScreen profile={profile} received={[]} donated={[]} />,
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(pending.length).toBe(2);
    view.unmount();
    await act(async () => {
      for (const resolve of pending) {
        resolve(
          new Response(new Uint8Array([1]), {
            status: 200,
            headers: { 'content-type': 'image/jpeg' },
          }),
        );
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(screen.queryByRole('img', { name: 'Profile photo' })).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalled();
  });

  it('shows name, address, chart empty state, and role pill', () => {
    renderWithLocale(<MemberProfileScreen profile={profile} received={[]} donated={[]} />);
    expect(screen.getByRole('heading', { name: 'Profile' }).className).toContain('sm:text-3xl');
    expect(screen.getByText('Carol')).toBeTruthy();
    expect(screen.getByText('carol@21.gifts')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Open CryptoPay QR code' })).toBeTruthy();
    expect(screen.getByText('No gifts yet.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Verified' })).toBeTruthy();
  });

  it('shows the Fond overview link for a fond profile when enabled', () => {
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, role: 'fond', username: 'tondo-fond' }}
        received={[]}
        donated={[]}
        showFondOverview
      />,
    );
    expect(screen.getByRole('button', { name: 'Fond' })).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Fond overview' });
    expect(link.getAttribute('href')).toBe('/fonds/tondo-fond');
    expect(link.className).toContain('w-full');
    expect(link.className).toContain('bg-app-btn');
  });

  it('hides the Fond overview link for another role or without a username', () => {
    const view = renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, role: 'fond', username: null }}
        received={[]}
        donated={[]}
        showFondOverview
      />,
    );
    expect(screen.queryByRole('link', { name: 'Fond overview' })).toBeNull();
    view.rerender(
      <MemberProfileScreen
        profile={{ ...profile, role: 'verified', username: 'tondo-fond' }}
        received={[]}
        donated={[]}
        showFondOverview
      />,
    );
    expect(screen.queryByRole('link', { name: 'Fond overview' })).toBeNull();
    view.rerender(
      <MemberProfileScreen
        profile={{ ...profile, role: 'fond', username: 'tondo-fond' }}
        received={[]}
        donated={[]}
      />,
    );
    expect(screen.queryByRole('link', { name: 'Fond overview' })).toBeNull();
  });

  it('shows the Fond overview link on the owner card when the owner is a fond', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, id: profile.id, role: 'fond', name: 'Carol' },
    });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, role: 'fond', username: 'tondo-fond' }}
        received={[]}
        donated={[]}
        showFondOverview
      />,
    );
    const link = await screen.findByRole('link', { name: 'Fond overview' });
    expect(link.getAttribute('href')).toBe('/fonds/tondo-fond');
  });

  it('shows the Open CryptoPay QR and Shop sticker on a smartphone user agent', () => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
    });
    renderWithLocale(<MemberProfileScreen profile={profile} received={[]} donated={[]} />);
    expect(screen.getByText('carol@21.gifts')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Open CryptoPay QR code' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Shop sticker' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Shop sticker' }));
    expect(screen.getByRole('dialog', { name: 'Shop sticker' })).toBeTruthy();
  });

  it('opens the shop sticker overlay from under the QR and closes it again', () => {
    renderWithLocale(<MemberProfileScreen profile={profile} received={[]} donated={[]} />);
    expect(screen.queryByRole('dialog', { name: 'Shop sticker' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Shop sticker' }));
    expect(screen.getByRole('dialog', { name: 'Shop sticker' })).toBeTruthy();
    expect(
      screen.getByRole('img', { name: 'Shop sticker preview for carol@21.gifts' }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: 'Shop sticker' })).toBeNull();
  });

  it('opens the Kikamba shop sticker from the page language without a click and leaves it closed', () => {
    window.history.pushState(null, '', '/?lang=Kikamba');
    const view = renderWithLocale(
      <MemberProfileScreen profile={profile} received={[]} donated={[]} />,
    );
    expect(screen.getByText('carol@21.gifts')).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Shop sticker' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: 'Shop sticker' })).toBeNull();
    view.rerender(<MemberProfileScreen profile={{ ...profile }} received={[]} donated={[]} />);
    expect(screen.queryByRole('dialog', { name: 'Shop sticker' })).toBeNull();
  });

  it('keeps the Kikamba shop sticker open when the pay QR changes', () => {
    window.history.pushState(null, '', '/?lang=Kikamba');
    const view = renderWithLocale(
      <MemberProfileScreen profile={profile} received={[]} donated={[]} />,
    );
    expect(screen.getByRole('dialog', { name: 'Shop sticker' })).toBeTruthy();
    view.rerender(
      <MemberProfileScreen profile={{ ...profile, username: 'ada' }} received={[]} donated={[]} />,
    );
    expect(screen.getByRole('dialog', { name: 'Shop sticker' })).toBeTruthy();
  });

  it('does not reopen the Kikamba sticker after the pay QR changes', async () => {
    window.history.pushState(null, '', '/?lang=Kikamba');
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'founder' },
    });
    vi.mocked(postTrustAppoint).mockResolvedValueOnce({
      id: profile.id,
      name: 'Carol',
      role: 'moderator',
    });
    vi.mocked(fetchMember).mockResolvedValueOnce({
      ...profile,
      role: 'moderator',
      username: 'ada',
    });
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, role: 'basis' }} received={[]} donated={[]} />,
    );
    expect(screen.getByRole('dialog', { name: 'Shop sticker' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: 'Shop sticker' })).toBeNull();
    fireEvent.click(screen.getByText('Moderator functions'));
    fireEvent.click(screen.getByRole('button', { name: 'Appoint as moderator' }));
    await waitFor(() => {
      expect(postTrustAppoint).toHaveBeenCalledWith('sess', profile.id);
      expect(screen.getByText('ada@21.gifts')).toBeTruthy();
    });
    expect(screen.queryByRole('dialog', { name: 'Shop sticker' })).toBeNull();
  });

  it('offers no Kikamba shop sticker without a username', () => {
    window.history.pushState(null, '', '/?lang=Kikamba');
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, username: null }} received={[]} donated={[]} />,
    );
    expect(screen.queryByRole('button', { name: 'Shop sticker' })).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Shop sticker' })).toBeNull();
  });

  it('offers no shop sticker without a username', () => {
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, username: null }} received={[]} donated={[]} />,
    );
    expect(screen.queryByRole('button', { name: 'Shop sticker' })).toBeNull();
  });

  it('loads the About me photo via the public GET when there is no session', async () => {
    useAuthStore.setState({ session: null, account: null });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: { ...note, hasPhoto: true } }}
        received={[]}
        donated={[]}
      />,
    );
    await waitFor(() => {
      expect(fetchPublicMessagePhoto).toHaveBeenCalledWith(note.id);
    });
  });

  it('shows a read-only location row without edit controls', () => {
    renderWithLocale(<MemberProfileScreen profile={profile} received={[]} donated={[]} />);
    expect(screen.getByText('Location')).toBeTruthy();
    expect(screen.getByText('Not set')).toBeTruthy();
    cleanup();
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, location: 'Zug' }} received={[]} donated={[]} />,
    );
    expect(screen.getByText('Zug')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Edit location' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Clear location' })).toBeNull();
  });

  it('toggles the role hint', () => {
    renderWithLocale(<MemberProfileScreen profile={profile} received={[]} donated={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Verified' }));
    expect(screen.getByText(/confirmed they are real/i)).toBeTruthy();
  });

  it('shows a reviewed-by tag next to the role tag when fundingReviewedAt is a number', () => {
    const admittedAt = Date.parse('2026-08-28T12:00:00.000Z');
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, fundingReviewedAt: admittedAt }}
        received={[]}
        donated={[]}
      />,
    );
    const label = `Takes part in the 21.gifts funding program since ${formatForumTimeFromMs(
      admittedAt,
      'en',
    )}`;
    const mark = screen.getByRole('button', { name: label });
    expect(mark).toBeTruthy();
    expect(mark.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText(label)).toBeNull();
    fireEvent.click(mark);
    expect(screen.getByText(label)).toBeTruthy();
    expect(mark.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(mark);
    expect(screen.queryByText(label)).toBeNull();
    expect(mark.getAttribute('aria-expanded')).toBe('false');
  });

  it('names the reviewer on the funding mark when the API sends a name', () => {
    const admittedAt = Date.parse('2026-08-28T12:00:00.000Z');
    const label = `Takes part in the 21.gifts funding program since ${formatForumTimeFromMs(
      admittedAt,
      'en',
    )}, reviewed by Ada`;
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, fundingReviewedAt: admittedAt, fundingReviewedByName: 'Ada' }}
        received={[]}
        donated={[]}
      />,
    );
    const mark = screen.getByRole('button', { name: label });
    fireEvent.click(mark);
    expect(screen.getByText(label)).toBeTruthy();
  });

  it('keeps the old funding sentence when the reviewer name is null', () => {
    const admittedAt = Date.parse('2026-08-28T12:00:00.000Z');
    const label = `Takes part in the 21.gifts funding program since ${formatForumTimeFromMs(
      admittedAt,
      'en',
    )}`;
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, fundingReviewedAt: admittedAt, fundingReviewedByName: null }}
        received={[]}
        donated={[]}
      />,
    );
    expect(screen.getByRole('button', { name: label })).toBeTruthy();
    expect(screen.queryByText(/reviewed by/)).toBeNull();
  });

  it('does not show a reviewed-by tag when fundingReviewedAt is null', () => {
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, fundingReviewedAt: null }}
        received={[]}
        donated={[]}
      />,
    );
    expect(
      screen.queryByRole('button', { name: /Takes part in the 21.gifts funding program/ }),
    ).toBeNull();
    expect(screen.queryByText(/Reviewed by a moderator/)).toBeNull();
  });

  it('shows clickable post and reply counts, including the empty 0/0 state', () => {
    renderWithLocale(<MemberProfileScreen profile={profile} received={[]} donated={[]} />);
    const posts = screen.getByRole('button', { name: '0 posts' });
    const replies = screen.getByRole('button', { name: '0 reactions', pressed: false });
    expect(posts.getAttribute('aria-pressed')).toBe('false');
    expect(replies.getAttribute('aria-pressed')).toBe('false');
    expect(posts.className).not.toContain('px-3 py-1');
    expect(replies.className).not.toContain('px-3 py-1');
    expect(screen.queryByRole('button', { name: /^\d+ shops?$/ })).toBeNull();
  });

  it('hides a zero shop count', () => {
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, shopCount: 0 }} received={[]} donated={[]} />,
    );
    expect(screen.queryByRole('button', { name: /^\d+ shops?$/ })).toBeNull();
  });

  it('shows shops after reactions and loads, truncates, collapses, and reopens once', async () => {
    vi.mocked(fetchMemberShops).mockResolvedValue([secondPost]);
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, shopCount: 2 }} received={[]} donated={[]} />,
    );
    const reactions = screen.getByRole('button', { name: '0 reactions' });
    const shops = screen.getByRole('button', { name: '2 shops', pressed: false });
    const order = Array.from(reactions.parentElement?.querySelectorAll('button') ?? []).map(
      (button) => button.textContent,
    );
    expect(order.indexOf(shops.textContent)).toBeGreaterThan(order.indexOf(reactions.textContent));

    fireEvent.click(shops);
    expect(await screen.findByText('Second post from Carol.')).toBeTruthy();
    expect(fetchMemberShops).toHaveBeenCalledWith('sess', profile.id);
    expect(screen.getByText('Showing the latest 1 of 2.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '2 shops', pressed: true }));
    expect(screen.queryByText('Second post from Carol.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '2 shops', pressed: false }));
    expect(screen.getByText('Second post from Carol.')).toBeTruthy();
    expect(fetchMemberShops).toHaveBeenCalledTimes(1);
  });

  it('retries a failed shops feed', async () => {
    vi.mocked(fetchMemberShops)
      .mockRejectedValueOnce(new Error('fail'))
      .mockResolvedValueOnce([secondPost]);
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, shopCount: 1 }} received={[]} donated={[]} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 shop' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Could not load messages. Please try again.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Second post from Carol.')).toBeTruthy();
    expect(fetchMemberShops).toHaveBeenCalledTimes(2);
  });

  it('loads photos from the shops feed', async () => {
    vi.mocked(fetchMemberShops).mockResolvedValue([
      { ...secondPost, hasPhoto: true, photoCount: 1 },
    ]);
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, shopCount: 1 }} received={[]} donated={[]} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 shop' }));
    await waitFor(() => {
      expect(screen.getByAltText('Photo from Carol').getAttribute('src')).toBe(
        `/messages/${secondPost.id}/photo.jpg`,
      );
    });
    expect(photoMock).not.toHaveBeenCalledWith('sess', secondPost.id, 0);
  });

  it('uses the forum empty state for an empty shops feed', async () => {
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, shopCount: 1 }} received={[]} donated={[]} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 shop' }));
    expect(await screen.findByText('No messages yet — be the first to write one.')).toBeTruthy();
  });

  it('hides a zero credit count', () => {
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, creditCount: 0 }} received={[]} donated={[]} />,
    );
    expect(screen.queryByRole('button', { name: /^\d+ credits?$/ })).toBeNull();
  });

  it('hides credits when the profile has no creditCount field', () => {
    renderWithLocale(<MemberProfileScreen profile={profile} received={[]} donated={[]} />);
    expect(profile.creditCount).toBeUndefined();
    expect(screen.queryByRole('button', { name: /^\d+ credits?$/ })).toBeNull();
  });

  it('shows credits after shops and loads, truncates, collapses, and reopens once', async () => {
    const credit = { ...secondPost, text: 'A credit from Carol.' };
    vi.mocked(fetchMemberCredits).mockResolvedValue([credit]);
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, shopCount: 1, creditCount: 2 }}
        received={[]}
        donated={[]}
      />,
    );
    const posts = screen.getByRole('button', { name: '0 posts' });
    const reactions = screen.getByRole('button', { name: '0 reactions' });
    const shops = screen.getByRole('button', { name: '1 shop' });
    const credits = screen.getByRole('button', { name: '2 credits', pressed: false });
    const order = Array.from(posts.parentElement?.querySelectorAll('button') ?? []).map(
      (button) => button.textContent,
    );
    expect(order).toEqual([
      posts.textContent,
      reactions.textContent,
      shops.textContent,
      credits.textContent,
    ]);
    expect(order.indexOf(credits.textContent)).toBeGreaterThan(order.indexOf(shops.textContent));

    fireEvent.click(credits);
    expect(await screen.findByText('A credit from Carol.')).toBeTruthy();
    expect(fetchMemberCredits).toHaveBeenCalledWith('sess', profile.id);
    expect(fetchMemberCredits).toHaveBeenCalledTimes(1);
    expect(fetchMemberShops).not.toHaveBeenCalled();
    expect(screen.getByText('Showing the latest 1 of 2.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '2 credits', pressed: true }));
    expect(screen.queryByText('A credit from Carol.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '2 credits', pressed: false }));
    expect(screen.getByText('A credit from Carol.')).toBeTruthy();
    expect(fetchMemberCredits).toHaveBeenCalledTimes(1);
  });

  it('retries a failed credits feed', async () => {
    const credit = { ...secondPost, text: 'A credit from Carol.' };
    vi.mocked(fetchMemberCredits)
      .mockRejectedValueOnce(new Error('fail'))
      .mockResolvedValueOnce([credit]);
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, creditCount: 1 }} received={[]} donated={[]} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 credit' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Could not load messages. Please try again.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('A credit from Carol.')).toBeTruthy();
    expect(fetchMemberCredits).toHaveBeenCalledTimes(2);
  });

  it('loads photos from the credits feed', async () => {
    const credit = { ...secondPost, text: 'A credit from Carol.', hasPhoto: true, photoCount: 1 };
    vi.mocked(fetchMemberCredits).mockResolvedValue([credit]);
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, creditCount: 1 }} received={[]} donated={[]} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 credit' }));
    await waitFor(() => {
      expect(screen.getByAltText('Photo from Carol').getAttribute('src')).toBe(
        `/messages/${credit.id}/photo.jpg`,
      );
    });
    expect(photoMock).not.toHaveBeenCalledWith('sess', credit.id, 0);
  });

  it('uses the forum empty state for an empty credits feed', async () => {
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, creditCount: 1 }} received={[]} donated={[]} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 credit' }));
    expect(await screen.findByText('No messages yet — be the first to write one.')).toBeTruthy();
  });

  it('opens and collapses the posts feed without a pinned forum bio', async () => {
    vi.mocked(fetchMemberPosts).mockResolvedValue([secondPost]);
    renderWithLocale(<MemberProfileScreen profile={profileWithNote} received={[]} donated={[]} />);

    expect(screen.queryByText('Hello from my profile note.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '1 post' }));
    expect(await screen.findByText('Second post from Carol.')).toBeTruthy();
    expect(fetchMemberPosts).toHaveBeenCalledWith('sess', profile.id);

    fireEvent.click(screen.getByRole('button', { name: '1 post' }));
    expect(screen.queryByText('Second post from Carol.')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '1 post' }));
    expect(await screen.findByText('Second post from Carol.')).toBeTruthy();
    expect(fetchMemberPosts).toHaveBeenCalledTimes(1);
  });

  it('does not refetch posts when reopening an in-flight feed', async () => {
    let resolvePosts!: (value: (typeof secondPost)[]) => void;
    vi.mocked(fetchMemberPosts).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePosts = resolve;
        }),
    );
    renderWithLocale(<MemberProfileScreen profile={profileWithNote} received={[]} donated={[]} />);
    fireEvent.click(screen.getByRole('button', { name: '1 post' }));
    await waitFor(() => {
      expect(fetchMemberPosts).toHaveBeenCalledTimes(1);
    });
    fireEvent.click(screen.getByRole('button', { name: '1 post' }));
    fireEvent.click(screen.getByRole('button', { name: '1 post' }));
    expect(fetchMemberPosts).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolvePosts([secondPost]);
    });
  });

  it('opens the replies feed without a pinned forum bio', async () => {
    vi.mocked(fetchMemberReplies).mockResolvedValue([activityReply]);
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profileWithNote, replyCount: 1 }}
        received={[]}
        donated={[]}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '1 reaction', pressed: false }));
    expect(await screen.findByText('A reply from Carol.')).toBeTruthy();
    expect(screen.queryByText('Hello from my profile note.')).toBeNull();
    expect(fetchMemberReplies).toHaveBeenCalledWith('sess', profile.id);

    fireEvent.click(screen.getByRole('button', { name: '1 reaction', pressed: true }));
    fireEvent.click(screen.getByRole('button', { name: '1 reaction', pressed: false }));
    expect(await screen.findByText('A reply from Carol.')).toBeTruthy();
    expect(fetchMemberReplies).toHaveBeenCalledTimes(1);
  });

  it('renders the hearts section inside an expanded profile note', async () => {
    vi.mocked(fetchReplies).mockResolvedValue(
      Object.assign([{ ...activityReply, parentId: note.id }], {
        hearts: [
          {
            accountId: 'acc_grace',
            name: 'Grace',
            role: 'verified' as const,
            sats: 21,
            createdAt: '2026-08-28T12:02:00.000Z',
            amountUsd: '0.02',
            amountChf: null,
            amountEur: null,
            amountPhp: null,
          },
          {
            accountId: 'acc_deleted',
            name: '',
            sats: 1000,
            createdAt: '2026-08-28T12:01:00.000Z',
            amountUsd: null,
            amountChf: null,
            amountEur: null,
            amountPhp: null,
          },
        ],
      }) as ForumReplies,
    );
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profileWithNote, replyCount: 1 }} received={[]} />,
    );
    await expandNote();
    expect(await screen.findByRole('heading', { name: 'Hearts (2)' })).toBeTruthy();
    const heartsSection = screen.getByRole('region', { name: 'Hearts (2)' });
    const heartRows = within(within(heartsSection).getByRole('list')).getAllByRole('listitem');
    expect(heartRows).toHaveLength(2);
    expect(within(heartsSection).getByText('Grace').closest('li')?.textContent).toContain('₿21');
    expect(within(heartsSection).getByText('Deleted account').closest('li')?.textContent).toContain(
      "₿1'000",
    );
  });

  it('updates a replies-feed card after a pay-sheet gift confirms', async () => {
    const payableActivity = { ...activityReply, payable: true, sats: 0 };
    vi.mocked(fetchMemberReplies).mockResolvedValue([
      payableActivity,
      { ...activityReply, id: '77777777-7777-4777-8777-777777777777', text: 'Another reply.' },
    ]);
    vi.mocked(postMessageInvoice).mockResolvedValue({ pr: 'lnbc1', amountSats: 21 });
    vi.mocked(fetchPublicMessage).mockResolvedValue({
      ...payableActivity,
      sats: 0,
      receivedSats: 21,
    });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profileWithNote, replyCount: 1 }}
        received={[]}
        donated={[]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 reaction' }));
    expect(await screen.findByText('A reply from Carol.')).toBeTruthy();
    const replyCard = screen.getByText('A reply from Carol.').closest('li') as HTMLElement;
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Send Bitcoin' }));
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(fetchPublicMessage).toHaveBeenCalledWith(
        payableActivity.id,
        expect.objectContaining({ sinceReceivedSats: 0 }),
      );
    });
    await waitFor(() => {
      expect(within(replyCard).queryByRole('button', { name: 'Continue' })).toBeNull();
    });
  });

  it('keeps a replies-feed Gift sheet until receivedSats rises', async () => {
    vi.mocked(useWalletPay).mockReturnValue(sentWalletPay());
    const payableActivity = { ...activityReply, payable: true, sats: 0 };
    vi.mocked(fetchMemberReplies).mockResolvedValue([payableActivity]);
    vi.mocked(postMessageInvoice).mockResolvedValue({ pr: 'lnbc1', amountSats: 21 });
    vi.mocked(fetchPublicMessage).mockResolvedValueOnce({ ...payableActivity, sats: 0 });
    vi.mocked(fetchPublicMessage).mockResolvedValueOnce({
      ...payableActivity,
      sats: 0,
      receivedSats: 21,
    });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profileWithNote, replyCount: 1 }}
        received={[]}
        donated={[]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 reaction' }));
    expect(await screen.findByText('A reply from Carol.')).toBeTruthy();
    const replyCard = screen.getByText('A reply from Carol.').closest('li') as HTMLElement;
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Send Bitcoin' }));
    vi.useFakeTimers();
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    // The view swaps in after the old one has faded out.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(MOTION_SWAP_FADE_MS);
    });
    const sheet = within(replyCard).getByRole('dialog');
    expect(sheet.getAttribute('data-pay-sheet')).toBe('pay');
    expect(sheet.getAttribute('aria-label')).toBe('Send to Carol');
    expect(within(sheet).getByText('₿21')).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    // The paid sheet shows its success step, then leaves after the host's hold.
    expect(sheet.getAttribute('data-pay-sheet')).toBe('success');
    expect(within(sheet).getByRole('status').textContent).toContain('Sent to Carol');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PAY_SHEET_HOLD_MS);
    });
    expect(within(replyCard).queryByRole('dialog')).toBeNull();
  });

  it('does not refetch replies when reopening an in-flight feed', async () => {
    let resolveReplies!: (value: (typeof activityReply)[]) => void;
    vi.mocked(fetchMemberReplies).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveReplies = resolve;
        }),
    );
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profileWithNote, replyCount: 1 }}
        received={[]}
        donated={[]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 reaction', pressed: false }));
    await waitFor(() => {
      expect(fetchMemberReplies).toHaveBeenCalledTimes(1);
    });
    fireEvent.click(screen.getByRole('button', { name: '1 reaction', pressed: true }));
    fireEvent.click(screen.getByRole('button', { name: '1 reaction', pressed: false }));
    expect(fetchMemberReplies).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveReplies([activityReply]);
    });
  });

  it('shows when the posts feed is truncated', async () => {
    vi.mocked(fetchMemberPosts).mockResolvedValue([secondPost]);
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profileWithNote, postCount: 3 }}
        received={[]}
        donated={[]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '3 posts' }));
    expect(await screen.findByText('Second post from Carol.')).toBeTruthy();
    expect(screen.getByText('Showing the latest 1 of 3.')).toBeTruthy();
  });

  it('opens the parent note when a reply activity card is expanded', async () => {
    vi.mocked(fetchMemberReplies).mockResolvedValue([activityReply]);
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profileWithNote, replyCount: 1 }}
        received={[]}
        donated={[]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 reaction', pressed: false }));
    const replyText = await screen.findByText('A reply from Carol.');
    const replyRow = replyText.closest('li');
    const expand = replyRow?.querySelector<HTMLButtonElement>('[aria-label="Show reactions"]');
    expect(expand).toBeTruthy();
    fireEvent.click(expand as HTMLButtonElement);
    expect(push).toHaveBeenCalledWith('/messages/55555555-5555-4555-8555-555555555555');
  });

  it('shows an activity error when the session is missing', async () => {
    useAuthStore.setState({ session: null, account });
    renderWithLocale(<MemberProfileScreen profile={profileWithNote} received={[]} donated={[]} />);
    fireEvent.click(screen.getByRole('button', { name: '1 post' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Could not load messages. Please try again.');
    expect(alert.className).toContain('text-app-danger');
    expect(fetchMemberPosts).not.toHaveBeenCalled();
  });

  it('sends a missing-requirements feed load to rules setup', async () => {
    vi.mocked(fetchMemberPosts).mockRejectedValueOnce(new MissingRequirementsError(['rules']));
    renderWithLocale(<MemberProfileScreen profile={profileWithNote} received={[]} donated={[]} />);
    fireEvent.click(screen.getByRole('button', { name: '1 post' }));
    await waitFor(() => {
      expect(push).toHaveBeenCalledWith('/setup/rules');
    });
  });

  it('shows an activity error and retries the selected feed', async () => {
    vi.mocked(fetchMemberPosts)
      .mockRejectedValueOnce(new Error('fail'))
      .mockResolvedValueOnce([secondPost]);
    renderWithLocale(<MemberProfileScreen profile={profileWithNote} received={[]} donated={[]} />);
    fireEvent.click(screen.getByRole('button', { name: '1 post' }));
    expect(await screen.findByText('Could not load messages. Please try again.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Second post from Carol.')).toBeTruthy();
    expect(fetchMemberPosts).toHaveBeenCalledTimes(2);
  });

  it('does not apply a stale posts feed error onto a newer success', async () => {
    vi.mocked(fetchMemberPosts).mockRejectedValueOnce(new Error('fail'));
    renderWithLocale(<MemberProfileScreen profile={profileWithNote} received={[]} donated={[]} />);
    fireEvent.click(screen.getByRole('button', { name: '1 post' }));
    expect(await screen.findByText('Could not load messages. Please try again.')).toBeTruthy();
    const retry = screen.getByRole('button', { name: 'Try again' });
    let rejectOlder!: (reason: Error) => void;
    let resolveNewer!: (value: (typeof secondPost)[]) => void;
    let overlapping = 0;
    vi.mocked(fetchMemberPosts).mockImplementation(() => {
      overlapping += 1;
      if (overlapping === 1) {
        const older = new Promise<(typeof secondPost)[]>((_resolve, reject) => {
          rejectOlder = reject;
        });
        retry.click();
        return older;
      }
      return new Promise((resolve) => {
        resolveNewer = resolve;
      });
    });
    fireEvent.click(retry);
    fireEvent.click(retry);
    await waitFor(() => {
      expect(overlapping).toBe(2);
    });
    await act(async () => {
      resolveNewer([secondPost]);
    });
    expect(screen.getByText('Second post from Carol.')).toBeTruthy();
    await act(async () => {
      rejectOlder(new Error('fail'));
    });
    expect(screen.getByText('Second post from Carol.')).toBeTruthy();
    expect(screen.queryByText('Could not load messages. Please try again.')).toBeNull();
  });

  it('does not apply a stale posts feed onto a newer success', async () => {
    vi.mocked(fetchMemberPosts).mockRejectedValueOnce(new Error('fail'));
    renderWithLocale(<MemberProfileScreen profile={profileWithNote} received={[]} donated={[]} />);
    fireEvent.click(screen.getByRole('button', { name: '1 post' }));
    expect(await screen.findByText('Could not load messages. Please try again.')).toBeTruthy();
    const retry = screen.getByRole('button', { name: 'Try again' });
    let resolveOlder!: (value: (typeof secondPost)[]) => void;
    let resolveNewer!: (value: (typeof secondPost)[]) => void;
    let overlapping = 0;
    vi.mocked(fetchMemberPosts).mockImplementation(() => {
      overlapping += 1;
      if (overlapping === 1) {
        const older = new Promise<(typeof secondPost)[]>((resolve) => {
          resolveOlder = resolve;
        });
        retry.click();
        return older;
      }
      return new Promise((resolve) => {
        resolveNewer = resolve;
      });
    });
    fireEvent.click(retry);
    fireEvent.click(retry);
    await waitFor(() => {
      expect(overlapping).toBe(2);
    });
    await act(async () => {
      resolveNewer([secondPost]);
    });
    expect(screen.getByText('Second post from Carol.')).toBeTruthy();
    await act(async () => {
      resolveOlder([note]);
    });
    expect(screen.getByText('Second post from Carol.')).toBeTruthy();
    expect(screen.queryByText('Hello from my profile note.')).toBeNull();
  });

  it('shows About me text when aboutMe is set', async () => {
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, aboutMe: 'Hello from Carol.' }}
        received={[]}
        donated={[]}
      />,
    );
    expect(screen.getByText('About me')).toBeTruthy();
    expect(screen.getByText('Hello from Carol.')).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Copy link to this profile' })).toBeTruthy();
    });
  });

  it('omits the About me heading when aboutMe is null', async () => {
    renderWithLocale(<MemberProfileScreen profile={profile} received={[]} donated={[]} />);
    expect(screen.queryByText('About me')).toBeNull();
    expect(screen.queryByText('Tell others who you are.')).toBeNull();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Copy link to this profile' })).toBeTruthy();
    });
  });

  it('shows the empty About me state when the profile note is an empty About me', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const parsed = memberProfileSchema.parse({
      ...profile,
      aboutMe: '',
      profileMessage: {
        id: '33333333-3333-4333-8333-333333333333',
        accountId: profile.id,
        name: 'Carol',
        text: '',
        createdAt: '2026-08-01T10:00:00.000Z',
        sats: 0,
        payable: false,
        hasPhoto: false,
      },
    });
    warn.mockRestore();
    expect(parsed.profileMessage).toBeNull();
    renderWithLocale(<MemberProfileScreen profile={parsed} received={[]} donated={[]} />);
    expect(screen.getByText('carol@21.gifts')).toBeTruthy();
    expect(screen.queryByText('About me')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Message' })).toBeNull();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Copy link to this profile' })).toBeTruthy();
    });
  });

  it('copies the member profile URL without showing it', async () => {
    const writeText = stubClipboard(() => Promise.resolve());
    renderWithLocale(<MemberProfileScreen profile={profile} received={[]} donated={[]} />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Copy link to this profile' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Copy link to this profile' }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/l/22222222`);
    });
    expect(screen.queryByText(`${window.location.origin}/l/22222222`)).toBeNull();
    expect(screen.queryByText(`${window.location.origin}/members/${profile.id}`)).toBeNull();
    expect(screen.queryByText(`/members/${profile.id}`)).toBeNull();
  });

  it('copies the short member link for the owner when no share key is passed', async () => {
    const ownerKey = 'c'.repeat(64);
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, id: profile.id, viewKey: ownerKey },
    });
    const writeText = stubClipboard(() => Promise.resolve());
    renderWithLocale(<MemberProfileScreen profile={profile} received={[]} donated={[]} />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Copy link to this profile' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Copy link to this profile' }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/l/22222222`);
    });
    expect(writeText).not.toHaveBeenCalledWith(`${window.location.origin}/view/${ownerKey}`);
  });

  it('copies the share-link URL when shareViewKey is set, including for the owner', async () => {
    const shareKey = 'b'.repeat(64);
    const ownerKey = 'c'.repeat(64);
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, id: profile.id, viewKey: ownerKey },
    });
    const writeText = stubClipboard(() => Promise.resolve());
    renderWithLocale(
      <MemberProfileScreen profile={profile} received={[]} donated={[]} shareViewKey={shareKey} />,
    );
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Copy link to this profile' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Copy link to this profile' }));
    const shareUrl = `${window.location.origin}/view/${shareKey}`;
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(shareUrl);
    });
    expect(writeText).not.toHaveBeenCalledWith(`${window.location.origin}/view/${ownerKey}`);
    expect(writeText).not.toHaveBeenCalledWith(`${window.location.origin}/l/22222222`);
    expect(screen.queryByText(shareUrl)).toBeNull();
  });

  it('shows About me through the profile note id', () => {
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, aboutMe: 'Hello from my profile note.', profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    expect(screen.getByText('Hello from my profile note.')).toBeTruthy();
  });

  it('shows Message for another member with a profileMessage', () => {
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    expect(screen.getByRole('button', { name: 'Message' })).toBeTruthy();
    expect(screen.queryByText('Message')).not.toBeNull();
    expect(screen.queryByText('Hello from my profile note.')).toBeNull();
  });

  it('hides Message on the viewer own profile', () => {
    useAuthStore.setState({
      session: 'sess',
      account: {
        ...account,
        id: profile.id,
        role: 'verified',
        name: 'Carol',
        lightningAddress: null,
      },
    });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Message' })).toBeNull();
  });

  it('opens a conversation from Message and navigates to the inbox', async () => {
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Message' }));
    await waitFor(() => {
      expect(openConversation).toHaveBeenCalledWith('sess', note.id);
    });
    await waitFor(() => {
      expect(push).toHaveBeenCalledWith('/messages?c=conv-1');
    });
  });

  it('spins the Message control while openConversation is in flight', async () => {
    let resolveConversation!: (value: Awaited<ReturnType<typeof openConversation>>) => void;
    vi.mocked(openConversation).mockReturnValue(
      new Promise((resolve) => {
        resolveConversation = resolve;
      }),
    );
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Message' }));
    const button = screen.getByRole('button', { name: 'Message' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.querySelector('.animate-spin')).toBeTruthy();
    await act(async () => {
      resolveConversation({
        id: 'conv-1',
        kind: 'member_member',
        name: 'Carol',
        lastText: '',
        lastAt: '2026-01-01T00:00:00.000Z',
        lastFromMe: false,
        lastSats: 0,
        unreadMessageCount: 0,
        unread: false,
      });
    });
    await waitFor(() => {
      expect(push).toHaveBeenCalledWith('/messages?c=conv-1');
    });
  });

  it('requests a pay invoice from the profile note', async () => {
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    const replyCard = await expandAndClickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(postMessageInvoice).toHaveBeenCalledWith(
        'sess',
        PAYABLE_NESTED.id,
        21,
        undefined,
        NO_RATE_SHOWN,
      );
    });
    await waitFor(() => {
      expect(screen.getByText(PAY_UNAVAILABLE)).toBeTruthy();
    });
  });

  it('invoices 21 sats when the member pay amount is left empty', async () => {
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    const replyCard = await expandAndClickReplyGift();
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(postMessageInvoice).toHaveBeenCalledWith(
        'sess',
        PAYABLE_NESTED.id,
        21,
        undefined,
        NO_RATE_SHOWN,
      );
    });
  });

  it('does not open the wallet sheet after cancelling an in-flight pay', async () => {
    let resolveInvoice!: (value: { pr: string; amountSats: number }) => void;
    vi.mocked(postMessageInvoice).mockReturnValue(
      new Promise((resolve) => {
        resolveInvoice = resolve;
      }),
    );
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    const replyCard = await expandAndClickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Close' }));
    await act(async () => {
      resolveInvoice({ pr: 'lnbc1', amountSats: 21 });
    });
    expect(screen.queryByText(PAY_UNAVAILABLE)).toBeNull();
  });

  it('does not show a pay error after cancelling an in-flight pay that fails', async () => {
    let rejectInvoice!: (reason: Error) => void;
    vi.mocked(postMessageInvoice).mockReturnValue(
      new Promise((_, reject) => {
        rejectInvoice = reject;
      }),
    );
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    const replyCard = await expandAndClickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Close' }));
    await act(async () => {
      rejectInvoice(new Error('fail'));
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('drops an invoice that arrives after unmounting during an in-flight pay', async () => {
    let resolveInvoice!: (value: { pr: string; amountSats: number }) => void;
    vi.mocked(postMessageInvoice).mockReturnValue(
      new Promise((resolve) => {
        resolveInvoice = resolve;
      }),
    );
    const { unmount } = renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    const replyCard = await expandAndClickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    unmount();
    await act(async () => {
      resolveInvoice({ pr: 'lnbc1', amountSats: 21 });
    });
    expect(screen.queryByText(PAY_UNAVAILABLE)).toBeNull();
  });

  it('loads replies when the profile note is expanded', async () => {
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    expect(fetchReplies).toHaveBeenCalledWith('sess', note.id);
    expect(markNotificationsReadForMessage).toHaveBeenCalledWith('sess', note.id);
  });

  it('rejects a non-numeric pay amount', async () => {
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    const replyCard = await expandAndClickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: 'x' } });
    fireEvent.submit(within(replyCard).getByRole('button', { name: 'Continue' }).closest('form')!);
    expect(postMessageInvoice).not.toHaveBeenCalled();
  });

  it('shows a pay error when the invoice request fails', async () => {
    vi.mocked(postMessageInvoice).mockRejectedValue(new Error('fail'));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    const replyCard = await expandAndClickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(screen.getByText(/could not start the bitcoin payment/i)).toBeTruthy();
    });
  });

  it('shows the deleted-note pay error when the invoice target is gone', async () => {
    vi.mocked(postMessageInvoice).mockRejectedValue(new NoteDeletedError());
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    const replyCard = await expandAndClickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('This note was deleted.');
    });
  });

  it('shows the closed-credit pay error when the invoice target stopped collecting', async () => {
    vi.mocked(postMessageInvoice).mockRejectedValue(new CreditClosedError());
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    const replyCard = await expandAndClickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This loan is no longer collecting and cannot receive more money.',
    );
  });

  it('retries replies after a failed expand', async () => {
    vi.mocked(fetchReplies).mockRejectedValueOnce(new Error('fail')).mockResolvedValueOnce([]);
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await openPostsShowingNote();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(fetchReplies).toHaveBeenCalledTimes(2);
    });
  });

  it('shows a replies error when retry fails', async () => {
    vi.mocked(fetchReplies).mockRejectedValue(new Error('fail'));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await openPostsShowingNote();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(fetchReplies).toHaveBeenCalledTimes(2);
      expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    });
  });

  it('collapses an expanded profile note', async () => {
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.click(screen.getByRole('button', { name: 'Hide reactions' }));
    await waitFor(() => {
      expect(screen.queryByLabelText('Your reaction')).toBeNull();
    });
  });

  it('cancels an open pay sheet', async () => {
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    const replyCard = await expandAndClickReplyGift();
    expect(within(replyCard).getByLabelText('Amount')).toBeTruthy();
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Close' }));
    await waitFor(() => {
      expect(within(replyCard).queryByRole('button', { name: 'Continue' })).toBeNull();
      expect(within(replyCard).queryByRole('button', { name: 'Close' })).toBeNull();
    });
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
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    const replyCard = await expandAndClickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '1.00' } });
    expect(within(replyCard).queryByText('No USD exchange rate yet.')).toBeNull();
    const pending = within(replyCard).getByRole('button', {
      name: 'Continue',
    }) as HTMLButtonElement;
    expect(pending.disabled).toBe(false);
    expect(within(replyCard).queryByText('The USD exchange rate is still loading.')).toBeNull();
    fireEvent.submit(pending.closest('form')!);
    expect(postMessageInvoice).not.toHaveBeenCalled();
    expect(within(replyCard).getByRole('alert').textContent).toBe(
      'The USD exchange rate is still loading.',
    );
    expect(pending.disabled).toBe(true);
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '2.00' } });
    expect(within(replyCard).getByRole('alert').textContent).toBe(
      'The USD exchange rate is still loading.',
    );
    expect(
      (within(replyCard).getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '' } });
    expect(within(replyCard).getByRole('alert').textContent).toBe(
      'The USD exchange rate is still loading.',
    );
    expect(
      (within(replyCard).getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.submit(
      (within(replyCard).getByRole('button', { name: 'Continue' }) as HTMLButtonElement).closest(
        'form',
      )!,
    );
    expect(postMessageInvoice).not.toHaveBeenCalled();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '1.00' } });

    await act(async () => {
      releaseSpot({ asOf: null, source: null, rates: {} });
    });
    expect(within(replyCard).getByRole('alert').textContent).toBe('No USD exchange rate yet.');
    const settled = within(replyCard).getByRole('button', {
      name: 'Continue',
    }) as HTMLButtonElement;
    expect(settled.disabled).toBe(true);
    fireEvent.submit(settled.closest('form')!);
    expect(postMessageInvoice).not.toHaveBeenCalled();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '' } });
    expect(within(replyCard).queryByText('No USD exchange rate yet.')).toBeNull();
  });

  it('uses expanded-thread sats for nested Gift, not a stale reactions copy', async () => {
    vi.mocked(fetchMemberReplies).mockResolvedValue([
      { ...PAYABLE_NESTED, payable: false, sats: 21 },
    ]);
    vi.mocked(fetchReplies).mockResolvedValue([{ ...PAYABLE_NESTED, payable: true, sats: 0 }]);
    vi.mocked(fetchPublicMessage).mockResolvedValue({
      ...PAYABLE_NESTED,
      payable: true,
      sats: 21,
    });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profileWithNote, replyCount: 1 }}
        received={[]}
        donated={[]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 reaction' }));
    expect(await screen.findByText('Payable nested reply.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '1 reaction', pressed: true }));
    await expandNote({ ...note, replyCount: 1 });
    const replyCard = document.querySelector('[data-reply-id="r-pay"]') as HTMLElement;
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Send Bitcoin' }));
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(fetchPublicMessage).toHaveBeenCalledWith(
        PAYABLE_NESTED.id,
        expect.objectContaining({ sinceSats: 0 }),
      );
    });
  });

  it('uses visible reactions-feed sats for Gift, not a stale expanded copy', async () => {
    vi.mocked(fetchReplies).mockResolvedValue([
      {
        ...PAYABLE_NESTED,
        payable: true,
        sats: 0,
        parentId: activityReply.parentId,
        receivedSats: 0,
      },
    ]);
    vi.mocked(fetchMemberReplies).mockResolvedValue([
      {
        ...PAYABLE_NESTED,
        payable: true,
        sats: 21,
        parentId: activityReply.parentId,
        receivedSats: 21,
      },
    ]);
    vi.mocked(fetchPublicMessage).mockResolvedValue({
      ...PAYABLE_NESTED,
      payable: true,
      sats: 21,
      parentId: activityReply.parentId,
      receivedSats: 42,
    });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profileWithNote, replyCount: 1 }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote({ ...note, replyCount: 1 });
    fireEvent.click(screen.getByRole('button', { name: '1 reaction', pressed: false }));
    expect(await screen.findByText('Payable nested reply.')).toBeTruthy();
    const replyCard = screen.getByText('Payable nested reply.').closest('li') as HTMLElement;
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Send Bitcoin' }));
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(fetchPublicMessage).toHaveBeenCalledWith(
        PAYABLE_NESTED.id,
        expect.objectContaining({ sinceReceivedSats: 21 }),
      );
    });
    expect(fetchPublicMessage).not.toHaveBeenCalledWith(
      PAYABLE_NESTED.id,
      expect.objectContaining({ sinceSats: expect.anything() }),
    );
    await waitFor(() => {
      expect(within(replyCard).queryByRole('button', { name: 'Continue' })).toBeNull();
    });
  });

  it('cancels a reactions-feed Gift when the activity panel is collapsed', async () => {
    const payableActivity = { ...activityReply, payable: true, sats: 0 };
    vi.mocked(fetchMemberReplies).mockResolvedValue([payableActivity]);
    vi.mocked(fetchPublicMessage).mockImplementation(() => new Promise(() => undefined));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profileWithNote, replyCount: 1 }}
        received={[]}
        donated={[]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 reaction' }));
    expect(await screen.findByText('A reply from Carol.')).toBeTruthy();
    const replyCard = screen.getByText('A reply from Carol.').closest('li') as HTMLElement;
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Send Bitcoin' }));
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(within(replyCard).getByRole('button', { name: 'Close' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: '1 reaction', pressed: true }));
    fireEvent.click(screen.getByRole('button', { name: '1 reaction', pressed: false }));
    expect(await screen.findByText('A reply from Carol.')).toBeTruthy();
    const reopened = screen.getByText('A reply from Carol.').closest('li') as HTMLElement;
    expect(within(reopened).queryByRole('button', { name: 'Continue' })).toBeNull();
    expect(within(reopened).queryByRole('button', { name: 'Close' })).toBeNull();
  });

  it('cancels an expanded-thread Gift when Posts is collapsed', async () => {
    vi.mocked(fetchPublicMessage).mockImplementation(() => new Promise(() => undefined));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profileWithNote, replyCount: 1 }}
        received={[]}
        donated={[]}
      />,
    );
    const replyCard = await expandAndClickReplyGift();
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(within(replyCard).getByRole('button', { name: 'Close' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /posts?/, pressed: true }));
    fireEvent.click(screen.getByRole('button', { name: /posts?/, pressed: false }));
    expect(await screen.findByText('Payable nested reply.')).toBeTruthy();
    const reopened = document.querySelector('[data-reply-id="r-pay"]') as HTMLElement;
    expect(within(reopened).queryByRole('button', { name: 'Continue' })).toBeNull();
    expect(within(reopened).queryByRole('button', { name: 'Close' })).toBeNull();
  });

  it('treats the author-wallet text without a code as a generic pay failure', async () => {
    vi.mocked(postMessageInvoice).mockRejectedValue(
      new Error("The author's wallet cannot receive this Bitcoin payment"),
    );
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    const replyCard = await expandAndClickReplyGift();
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe('Could not start the Bitcoin payment');
  });

  it('shows pay author-wallet copy when Gift Continue gets a cannot-receive answer', async () => {
    vi.mocked(postMessageInvoice).mockRejectedValue(new CannotReceiveError());
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    const replyCard = await expandAndClickReplyGift();
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe(
      "The author's wallet cannot receive this Bitcoin payment",
    );
  });

  it('opens the wallet overlay instead of a pay error when Gift Continue needs a wallet', async () => {
    vi.mocked(postMessageInvoice)
      .mockRejectedValueOnce(new Error('Too many payments'))
      .mockRejectedValueOnce(new WalletRequiredError());
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    const replyCard = await expandAndClickReplyGift();
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Too many payments. Please wait a moment and try again.',
    );
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    const dialog = await screen.findByRole('dialog', { name: 'Your wallet is not set up' });
    expect(
      within(dialog).getByRole('link', { name: 'Open your wallet' }).getAttribute('href'),
    ).toBe('/wallet');
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
    });
    expect(postMessageInvoice).toHaveBeenCalledTimes(2);
  });

  it('shows pay rate-limit copy when Gift Continue is limited', async () => {
    vi.mocked(postMessageInvoice).mockRejectedValue(new Error('Too many payments'));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    const replyCard = await expandAndClickReplyGift();
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe(
      'Too many payments. Please wait a moment and try again.',
    );
  });

  it('posts a reply on the expanded profile note', async () => {
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, profileMessage: note }} received={[]} />,
    );
    await expandNote();
    fillPaidReply('reply', '21');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(postMessageInvoice).toHaveBeenCalledWith('sess', note.id, 21, 'reply', NO_RATE_SHOWN);
    });
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('asks for text instead of gifting when the author cannot receive and the reply is empty', async () => {
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, profileMessage: note }} received={[]} />,
    );
    await expandNote({ ...note, authorCanReceive: false });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Enter a message or add a photo or video');
    });
    expect(postMessage).not.toHaveBeenCalled();
    expect(postMessageInvoice).not.toHaveBeenCalled();
  });

  it('charges only the posting fee, never a gift, when the author cannot receive', async () => {
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, profileMessage: note }} received={[]} />,
    );
    await expandNote({ ...note, authorCanReceive: false });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(postMessageInvoice).toHaveBeenCalledWith(
        'sess',
        'fee-note',
        1,
        `inReplyTo:${note.id}\nreply`,
        NO_RATE_SHOWN,
      );
    });
    expect(postMessageInvoice).toHaveBeenCalledTimes(1);
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('stores the spot of the posting fee, not a typed fiat reply, when the author cannot receive', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, amountUnit: 'fiat' } });
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, profileMessage: note }} received={[]} />,
    );
    await expandNote({ ...note, authorCanReceive: false });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(postMessageInvoice).toHaveBeenCalledWith(
        'sess',
        'fee-note',
        1,
        `inReplyTo:${note.id}\nreply`,
        NO_RATE_SHOWN,
      );
    });
    expect(postMessageInvoice).toHaveBeenCalledTimes(1);
  });

  it('posts a verified reply unpaid when the author cannot receive', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'verified' } });
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, profileMessage: note }} received={[]} />,
    );
    await expandNote({ ...note, authorCanReceive: false });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(postMessage).toHaveBeenCalledWith('sess', { text: 'reply', inReplyTo: note.id });
    });
    expect(postMessageInvoice).not.toHaveBeenCalled();
  });

  it('keeps the card and the feed as they are while a paid reaction sheet is open', async () => {
    vi.mocked(fetchPublicMessage).mockReturnValue(new Promise(() => undefined));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fillPaidReply('reply', '21');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(document.querySelector('[role="dialog"][data-pay-sheet="pay"]')).not.toBeNull();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Hide reactions' }));
    fireEvent.click(screen.getByRole('button', { name: '0 reactions', pressed: false }));
    expect((screen.getByLabelText('Your reaction') as HTMLTextAreaElement).value).toBe('reply');
    expect(document.querySelector('[role="dialog"][data-pay-sheet="pay"]')).not.toBeNull();
  });

  it('unlocks the composer and marks hasPosted after a paid reply poll', async () => {
    vi.mocked(fetchPublicMessage).mockResolvedValue({ ...note, sats: 42, replyCount: 1 });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fillPaidReply('reply', '21');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(fetchPublicMessage).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(useAuthStore.getState().account?.hasPosted).toBe(true);
    });
    expect(document.querySelector('[role="dialog"][data-pay-sheet="pay"]')).toBeNull();
    await waitFor(() => {
      expect(fetchReplies).toHaveBeenCalledTimes(2);
    });
    expect((screen.getByLabelText('Your reaction') as HTMLTextAreaElement).disabled).toBe(false);
  });

  it('does not mark hasPosted on a swapped session after a paid poll', async () => {
    let resolvePoll!: (value: typeof PAYABLE_NESTED) => void;
    vi.mocked(fetchPublicMessage).mockReturnValue(
      new Promise((resolve) => {
        resolvePoll = resolve;
      }),
    );
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    const replyCard = await expandAndClickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(postMessageInvoice).toHaveBeenCalled();
    });
    useAuthStore.setState({ session: 'other', account: { ...account, id: 'other-acc' } });
    await act(async () => {
      resolvePoll({ ...PAYABLE_NESTED, sats: 42 });
    });
    expect(useAuthStore.getState().account?.hasPosted).toBeUndefined();
  });

  it('refetches expanded replies after a paid poll when the account snapshot is missing', async () => {
    let resolvePoll!: (value: typeof note) => void;
    vi.mocked(fetchPublicMessage).mockReturnValue(
      new Promise((resolve) => {
        resolvePoll = resolve;
      }),
    );
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    const replyLoads = vi.mocked(fetchReplies).mock.calls.length;
    fillPaidReply('reply', '21');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(postMessageInvoice).toHaveBeenCalled();
    });
    useAuthStore.setState({ session: 'sess', account: null });
    await act(async () => {
      resolvePoll({ ...note, sats: 42, replyCount: 1 });
    });
    await waitFor(() => {
      expect(vi.mocked(fetchReplies).mock.calls.length).toBeGreaterThan(replyLoads);
    });
    expect(useAuthStore.getState().account).toBeNull();
  });

  it('shows a replies error when refetch after pay fails', async () => {
    vi.mocked(fetchPublicMessage).mockResolvedValue({ ...note, sats: 42, replyCount: 1 });
    vi.mocked(fetchReplies).mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('fail'));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fillPaidReply('reply', '21');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    });
  });

  it('polls the parent after paying a profile note from the gift button', async () => {
    vi.mocked(fetchReplies).mockResolvedValue([
      PAYABLE_NESTED,
      { ...PAYABLE_NESTED, id: 'r-other', text: 'Other nested.', payable: false, sats: 0 },
    ]);
    vi.mocked(fetchPublicMessage).mockResolvedValue({ ...PAYABLE_NESTED, sats: 28 });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote({ ...note, replyCount: 2 });
    const replyCard = document.querySelector('[data-reply-id="r-pay"]') as HTMLElement;
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Send Bitcoin' }));
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(fetchPublicMessage).toHaveBeenCalledWith(
        PAYABLE_NESTED.id,
        expect.objectContaining({ sinceSats: 7 }),
      );
    });
    await waitFor(() => {
      expect(document.querySelector('[role="dialog"][data-pay-sheet="pay"]')).toBeNull();
    });
  });

  it('polls a posts-feed note after pay', async () => {
    vi.mocked(fetchReplies).mockResolvedValue([{ ...PAYABLE_NESTED }]);
    vi.mocked(fetchPublicMessage).mockResolvedValue({ ...PAYABLE_NESTED, sats: 28 });
    await renderTwoPostFeed([
      { ...secondPost, replyCount: 1 },
      { ...note, replyCount: 1 },
    ]);
    expandCard('Second post from Carol.');
    await screen.findByText('Payable nested reply.');
    const replyCard = document.querySelector('[data-reply-id="r-pay"]') as HTMLElement;
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Send Bitcoin' }));
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(fetchPublicMessage).toHaveBeenCalledWith(
        PAYABLE_NESTED.id,
        expect.objectContaining({ sinceSats: 7 }),
      );
    });
    await waitFor(() => {
      expect(document.querySelector('[role="dialog"][data-pay-sheet="pay"]')).toBeNull();
    });
  });

  it('stops polling when the pay sheet is closed after a fetch error', async () => {
    let rejectPoll!: (reason: Error) => void;
    vi.mocked(fetchPublicMessage).mockReturnValueOnce(
      new Promise((_, reject) => {
        rejectPoll = reject;
      }),
    );
    vi.mocked(fetchPublicMessage).mockResolvedValue({ ...PAYABLE_NESTED, sats: 28 });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    const replyCard = await expandAndClickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(fetchPublicMessage).toHaveBeenCalled();
    });
    const sheet = within(replyCard).getByRole('dialog');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    await act(async () => {
      rejectPoll(new Error('poll failed'));
    });
    // Closed by the member: the sheet slides away without a success step.
    expect(sheet.getAttribute('data-pay-sheet')).toBe('pay');
    expect(sheet.parentElement?.getAttribute('data-pay-sheet-layer')).toBe('closed');
    expect(fetchPublicMessage).toHaveBeenCalledTimes(1);
  });

  it('drops a late pay invoice after Back', async () => {
    let resolveInvoice!: (value: { pr: string; amountSats: number }) => void;
    vi.mocked(postMessageInvoice).mockReturnValue(
      new Promise((resolve) => {
        resolveInvoice = resolve;
      }),
    );
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    const replyCard = await expandAndClickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Close' }));
    await act(async () => {
      resolveInvoice({ pr: 'lnbc1', amountSats: 21 });
    });
    expect(screen.queryByText(PAY_UNAVAILABLE)).toBeNull();
    expect(fetchPublicMessage).not.toHaveBeenCalled();
  });

  it('drops a late pay invoice error after Back', async () => {
    let rejectInvoice!: (reason: Error) => void;
    vi.mocked(postMessageInvoice).mockReturnValue(
      new Promise((_, reject) => {
        rejectInvoice = reject;
      }),
    );
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    const replyCard = await expandAndClickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Close' }));
    await act(async () => {
      rejectInvoice(new Error('gone'));
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps a later gift sheet when an earlier pay poll confirms', async () => {
    const firstReply: ForumMessage = {
      ...PAYABLE_NESTED,
      id: 'r-pay-first',
      text: 'First payable reply.',
    };
    const secondReply: ForumMessage = {
      ...PAYABLE_NESTED,
      id: 'r-pay-second',
      text: 'Second payable reply.',
    };
    let resolveA!: (value: ForumMessage) => void;
    vi.mocked(fetchReplies).mockImplementation((_session, messageId) =>
      Promise.resolve(messageId === secondPost.id ? [firstReply] : [secondReply]),
    );
    vi.mocked(fetchPublicMessage).mockImplementation((id) => {
      if (id === firstReply.id) {
        return new Promise((resolve) => {
          resolveA = resolve;
        });
      }
      return Promise.resolve({ ...secondReply, sats: secondReply.sats + 21 });
    });
    await renderTwoPostFeed([
      { ...secondPost, replyCount: 1 },
      { ...note, replyCount: 1 },
    ]);
    expandCard('Second post from Carol.');
    await screen.findByText('First payable reply.');
    const firstReplyCard = document.querySelector('[data-reply-id="r-pay-first"]') as HTMLElement;
    fireEvent.click(within(firstReplyCard).getByRole('button', { name: 'Send Bitcoin' }));
    fireEvent.change(within(firstReplyCard).getByLabelText('Amount'), {
      target: { value: '21' },
    });
    fireEvent.click(within(firstReplyCard).getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(screen.getByText(PAY_UNAVAILABLE)).toBeTruthy();
    });
    expandCard('Hello from my profile note.');
    await screen.findByText('Second payable reply.');
    const secondReplyCard = document.querySelector('[data-reply-id="r-pay-second"]') as HTMLElement;
    fireEvent.click(within(secondReplyCard).getByRole('button', { name: 'Send Bitcoin' }));
    expect(within(secondReplyCard).getByLabelText('Amount')).toBeTruthy();
    fireEvent.change(within(secondReplyCard).getByLabelText('Amount'), {
      target: { value: '7' },
    });
    await act(async () => {
      resolveA({ ...firstReply, sats: 28 });
      await Promise.resolve();
    });
    expect(within(secondReplyCard).getByLabelText('Amount')).toBeTruthy();
    expect((within(secondReplyCard).getByLabelText('Amount') as HTMLInputElement).value).toBe('7');
    await waitFor(() => {
      expect(screen.queryByText(PAY_UNAVAILABLE)).toBeNull();
    });
  });

  it('drops a late paid-reply invoice after Gift is opened', async () => {
    let resolveInvoice!: (value: { pr: string; amountSats: number }) => void;
    vi.mocked(postMessageInvoice).mockReturnValue(
      new Promise((resolve) => {
        resolveInvoice = resolve;
      }),
    );
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    vi.mocked(fetchReplies).mockResolvedValue([{ ...PAYABLE_NESTED }]);
    await expandNote({ ...note, replyCount: 1 });
    fillPaidReply('reply', '21');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    const replyCard = document.querySelector('[data-reply-id="r-pay"]') as HTMLElement;
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Send Bitcoin' }));
    await act(async () => {
      resolveInvoice({ pr: 'lnbc1', amountSats: 21 });
    });
    expect(screen.queryByText(PAY_UNAVAILABLE)).toBeNull();
    expect(fetchPublicMessage).not.toHaveBeenCalled();
    expect(within(replyCard).getByRole('button', { name: 'Continue' })).toBeTruthy();
  });

  it('drops a late paid-reply invoice error after Gift is opened', async () => {
    let rejectInvoice!: (reason: Error) => void;
    vi.mocked(postMessageInvoice).mockReturnValue(
      new Promise((_, reject) => {
        rejectInvoice = reject;
      }),
    );
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    vi.mocked(fetchReplies).mockResolvedValue([{ ...PAYABLE_NESTED }]);
    await expandNote({ ...note, replyCount: 1 });
    fillPaidReply('reply', '21');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    const replyCard = document.querySelector('[data-reply-id="r-pay"]') as HTMLElement;
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Send Bitcoin' }));
    await act(async () => {
      rejectInvoice(new Error('fail'));
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(within(replyCard).getByRole('button', { name: 'Continue' })).toBeTruthy();
  });

  it('does not bump another post reply count when posting on a posts-feed card', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'founder' } });
    vi.mocked(postMessage).mockResolvedValue({
      ...secondPost,
      id: '99999999-9999-4999-8999-999999999999',
      text: 'reply',
      payable: false,
    });
    await renderTwoPostFeed();
    const secondRow = expandCard('Second post from Carol.');
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
      expect((screen.getByLabelText('Your reaction') as HTMLTextAreaElement).disabled).toBe(false);
      expect((screen.getByRole('button', { name: 'Post' }) as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(postMessage).toHaveBeenCalledWith('sess', {
        text: 'reply',
        inReplyTo: secondPost.id,
      });
    });
    expect(secondRow.textContent).toMatch(/1 reaction/);
    fireEvent.click(screen.getByRole('button', { name: '2 posts' }));
    expect(screen.queryByText('Hello from my profile note.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '2 posts' }));
    expect(await screen.findByText('Hello from my profile note.')).toBeTruthy();
    const pinRow = screen.getByText('Hello from my profile note.').closest('li');
    expect(pinRow?.textContent).toMatch(/0 reactions/);
    expect(screen.getByRole('button', { name: '0 reactions', pressed: false })).toBeTruthy();
  });

  it('does not apply a stale expand onto a newer thread', async () => {
    let resolveNoteReplies!: (value: Array<typeof note>) => void;
    vi.mocked(fetchReplies).mockImplementation((_session, messageId) => {
      if (messageId === note.id) {
        return new Promise((resolve) => {
          resolveNoteReplies = resolve;
        });
      }
      return Promise.resolve([liveSecondReply]);
    });
    await renderTwoPostFeed();
    expandCard('Hello from my profile note.');
    await waitFor(() => {
      expect(fetchReplies).toHaveBeenCalledWith('sess', note.id);
    });
    expandCard('Second post from Carol.');
    expect(await screen.findByText('Live second-post reply.')).toBeTruthy();
    await act(async () => {
      resolveNoteReplies([stalePinReply]);
    });
    expect(screen.getByText('Live second-post reply.')).toBeTruthy();
    expect(screen.queryByText('Stale pin thread reply.')).toBeNull();
  });

  it('does not apply a stale expand error onto a newer thread', async () => {
    let rejectNoteReplies!: (reason: Error) => void;
    vi.mocked(fetchReplies).mockImplementation((_session, messageId) => {
      if (messageId === note.id) {
        return new Promise((_resolve, reject) => {
          rejectNoteReplies = reject;
        });
      }
      return Promise.resolve([liveSecondReply]);
    });
    await renderTwoPostFeed();
    expandCard('Hello from my profile note.');
    await waitFor(() => {
      expect(fetchReplies).toHaveBeenCalledWith('sess', note.id);
    });
    expandCard('Second post from Carol.');
    expect(await screen.findByText('Live second-post reply.')).toBeTruthy();
    await act(async () => {
      rejectNoteReplies(new Error('fail'));
    });
    expect(screen.getByText('Live second-post reply.')).toBeTruthy();
    expect(screen.queryByText('Could not load reactions. Please try again.')).toBeNull();
  });

  it('does not apply a stale expand onto the same thread after collapse and re-expand', async () => {
    let resolveFirstExpand!: (value: Array<typeof note>) => void;
    vi.mocked(fetchReplies)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirstExpand = resolve;
          }),
      )
      .mockResolvedValue([liveSecondReply]);
    await renderTwoPostFeed();
    expandCard('Hello from my profile note.');
    await waitFor(() => {
      expect(fetchReplies).toHaveBeenCalledWith('sess', note.id);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Hide reactions' }));
    expandCard('Hello from my profile note.');
    expect(await screen.findByText('Live second-post reply.')).toBeTruthy();
    await act(async () => {
      resolveFirstExpand([stalePinReply]);
    });
    expect(screen.getByText('Live second-post reply.')).toBeTruthy();
    expect(screen.queryByText('Stale pin thread reply.')).toBeNull();
  });

  it('does not apply a stale replies retry onto a newer thread', async () => {
    let resolveNoteRetry!: (value: Array<typeof note>) => void;
    vi.mocked(fetchReplies)
      .mockRejectedValueOnce(new Error('fail'))
      .mockImplementation((_session, messageId) => {
        if (messageId === note.id) {
          return new Promise((resolve) => {
            resolveNoteRetry = resolve;
          });
        }
        return Promise.resolve([liveSecondReply]);
      });
    await renderTwoPostFeed();
    expandCard('Hello from my profile note.');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(fetchReplies).toHaveBeenCalledTimes(2);
    });
    expandCard('Second post from Carol.');
    expect(await screen.findByText('Live second-post reply.')).toBeTruthy();
    await act(async () => {
      resolveNoteRetry([stalePinReply]);
    });
    expect(screen.getByText('Live second-post reply.')).toBeTruthy();
    expect(screen.queryByText('Stale pin thread reply.')).toBeNull();
  });

  it('does not apply a stale replies retry error onto a newer thread', async () => {
    let rejectNoteRetry!: (reason: Error) => void;
    vi.mocked(fetchReplies)
      .mockRejectedValueOnce(new Error('fail'))
      .mockImplementation((_session, messageId) => {
        if (messageId === note.id) {
          return new Promise((_resolve, reject) => {
            rejectNoteRetry = reject;
          });
        }
        return Promise.resolve([liveSecondReply]);
      });
    await renderTwoPostFeed();
    expandCard('Hello from my profile note.');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(fetchReplies).toHaveBeenCalledTimes(2);
    });
    expandCard('Second post from Carol.');
    expect(await screen.findByText('Live second-post reply.')).toBeTruthy();
    await act(async () => {
      rejectNoteRetry(new Error('fail'));
    });
    expect(screen.getByText('Live second-post reply.')).toBeTruthy();
    expect(screen.queryByText('Could not load reactions. Please try again.')).toBeNull();
  });

  it('does not apply a stale replies retry onto the same thread after collapse and re-expand', async () => {
    let resolveNoteRetry!: (value: Array<typeof note>) => void;
    vi.mocked(fetchReplies)
      .mockRejectedValueOnce(new Error('fail'))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveNoteRetry = resolve;
          }),
      )
      .mockResolvedValue([liveSecondReply]);
    await renderTwoPostFeed();
    expandCard('Hello from my profile note.');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(fetchReplies).toHaveBeenCalledTimes(2);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Hide reactions' }));
    expandCard('Hello from my profile note.');
    expect(await screen.findByText('Live second-post reply.')).toBeTruthy();
    await act(async () => {
      resolveNoteRetry([stalePinReply]);
    });
    expect(screen.getByText('Live second-post reply.')).toBeTruthy();
    expect(screen.queryByText('Stale pin thread reply.')).toBeNull();
  });

  it('does not append an in-flight reply POST into a different expanded thread', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'founder' } });
    let resolvePost!: (value: typeof note) => void;
    vi.mocked(postMessage).mockReturnValue(
      new Promise((resolve) => {
        resolvePost = resolve;
      }),
    );
    await renderTwoPostFeed();
    expandCard('Hello from my profile note.');
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
      expect((screen.getByLabelText('Your reaction') as HTMLTextAreaElement).disabled).toBe(false);
      expect((screen.getByRole('button', { name: 'Post' }) as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), {
      target: { value: 'In-flight first-thread reply.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    expandCard('Second post from Carol.');
    const secondRow = screen.getByText('Second post from Carol.').closest('li');
    expect(secondRow).toBeTruthy();
    if (secondRow !== null && secondRow.querySelector('[aria-label="Hide reactions"]') !== null) {
      await waitFor(() => {
        const composer = secondRow.querySelector<HTMLTextAreaElement>(
          '[aria-label="Your reaction"]',
        );
        expect(composer).toBeTruthy();
        expect(composer?.disabled).toBe(false);
      });
    }
    await act(async () => {
      resolvePost({
        ...note,
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        text: 'In-flight first-thread reply.',
        sats: 0,
        payable: false,
      });
    });
    expect(screen.getByText('Second post from Carol.').closest('li')?.textContent).not.toMatch(
      /In-flight first-thread reply\./,
    );
  });

  it('still lists an in-flight reply when the same parent is expanded', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'founder' } });
    let resolvePost!: (value: typeof note) => void;
    vi.mocked(postMessage).mockReturnValue(
      new Promise((resolve) => {
        resolvePost = resolve;
      }),
    );
    await renderTwoPostFeed();
    const firstRow = expandCard('Hello from my profile note.');
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
      expect((screen.getByLabelText('Your reaction') as HTMLTextAreaElement).disabled).toBe(false);
      expect((screen.getByRole('button', { name: 'Post' }) as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), {
      target: { value: 'In-flight same-parent reply.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    const hide = firstRow.querySelector<HTMLButtonElement>('[aria-label="Hide reactions"]');
    if (hide !== null) {
      fireEvent.click(hide);
    }
    if (firstRow.querySelector('[aria-label="Show reactions"]') !== null) {
      expandCard('Hello from my profile note.');
      await waitFor(() => {
        expect(screen.getByLabelText('Your reaction')).toBeTruthy();
        expect((screen.getByLabelText('Your reaction') as HTMLTextAreaElement).disabled).toBe(
          false,
        );
      });
    }
    await act(async () => {
      resolvePost({
        ...note,
        id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        text: 'In-flight same-parent reply.',
        sats: 0,
        payable: false,
      });
    });
    if (firstRow.querySelector('[aria-label="Hide reactions"]') !== null) {
      expect(screen.getByText('In-flight same-parent reply.')).toBeTruthy();
    }
  });

  it('does not post a reply after the session is cleared', async () => {
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    useAuthStore.setState({ session: null, account });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('ignores a second reply submit while posting', async () => {
    let resolveInvoice!: (value: { pr: string; amountSats: number }) => void;
    vi.mocked(postMessageInvoice).mockReturnValue(
      new Promise((resolve) => {
        resolveInvoice = resolve;
      }),
    );
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fillPaidReply('reply', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect(postMessageInvoice).toHaveBeenCalledTimes(1);
    resolveInvoice({ pr: 'lnbc1', amountSats: 1 });
    await waitFor(() => {
      expect(postMessageInvoice).toHaveBeenCalledTimes(1);
    });
  });

  it('does not post a reply longer than the forum limit', async () => {
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), {
      target: { value: 'a'.repeat(FORUM_MESSAGE_MAX_LENGTH + 1) },
    });
    fireEvent.submit(screen.getByRole('button', { name: 'Post' }).closest('form')!);
    expect(screen.getByRole('alert').textContent).toMatch(/8000 characters/i);
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('shows a request error when a reply fails', async () => {
    vi.mocked(postMessageInvoice).mockRejectedValue(new Error('fail'));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fillPaidReply('reply', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy();
    });
  });

  it('maps a deleted paid-reply invoice onto the deleted-note error', async () => {
    vi.mocked(postMessageInvoice).mockRejectedValue(new NoteDeletedError());
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fillPaidReply('reply', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('This note was deleted.');
    });
  });

  it('moves a paid reply onto the card when the loan stopped collecting', async () => {
    vi.mocked(postMessageInvoice).mockRejectedValue(new CreditClosedError());
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fillPaidReply('reply', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This loan is no longer collecting and cannot receive more money.',
    );
  });

  it('opens the wallet overlay when a paid reply invoice requires a wallet', async () => {
    vi.mocked(postMessageInvoice).mockRejectedValue(new WalletRequiredError());
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fillPaidReply('reply', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    const dialog = await screen.findByRole('dialog', { name: 'Your wallet is not set up' });
    expect(
      within(dialog).getByRole('link', { name: 'Open your wallet' }).getAttribute('href'),
    ).toBe('/wallet');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(postMessageInvoice).toHaveBeenCalledWith('sess', note.id, 1, 'reply', NO_RATE_SHOWN);
  });

  it('opens the overlay when a compose-pay invoice is missing a name', async () => {
    vi.mocked(postMessageInvoice).mockRejectedValue(new MissingRequirementsError(['name']));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect(await screen.findByRole('dialog', { name: 'Add your name' })).toBeTruthy();
  });

  it('maps a compose-pay failure onto the reply error', async () => {
    vi.mocked(postMessageInvoice).mockRejectedValue(new Error('offline'));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Could not post your message');
    });
    expect(screen.queryByText('Keep it to 8000 characters')).toBeNull();
  });

  it('opens the wallet overlay when a compose-pay invoice requires a wallet', async () => {
    vi.mocked(postMessageInvoice).mockRejectedValue(new WalletRequiredError());
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    const dialog = await screen.findByRole('dialog', { name: 'Your wallet is not set up' });
    expect(
      within(dialog).getByRole('link', { name: 'Open your wallet' }).getAttribute('href'),
    ).toBe('/wallet');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(fetchComposeTarget).toHaveBeenCalledWith('sess');
  });

  it('keeps the generic request copy when the compose-target invoice is gone', async () => {
    vi.mocked(postMessageInvoice).mockRejectedValue(new NoteDeletedError());
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Could not post your message');
    });
  });

  it('keeps the generic post error when a compose reply the form accepted is rejected as too long', async () => {
    vi.mocked(postMessageInvoice).mockRejectedValue(new Error('Text must be 1–8000 characters'));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Could not post your message');
    });
    expect(screen.queryByText('Keep it to 8000 characters')).toBeNull();
  });

  it('rejects a compose-pay reply that exceeds 8000 characters with the prefix', async () => {
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), {
      target: { value: 'x'.repeat(FORUM_MESSAGE_MAX_LENGTH) },
    });
    fireEvent.submit(screen.getByRole('button', { name: 'Post' }).closest('form')!);
    expect(screen.getByRole('alert').textContent).toMatch(/8000/);
    expect(fetchComposeTarget).not.toHaveBeenCalled();
  });

  it('rejects a 403 compose-pay whose prefix would exceed 8000 characters', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'founder' } });
    vi.mocked(postMessage).mockRejectedValue(new Error('A reply needs a Bitcoin payment'));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), {
      target: { value: 'x'.repeat(FORUM_MESSAGE_MAX_LENGTH) },
    });
    fireEvent.submit(screen.getByRole('button', { name: 'Post' }).closest('form')!);
    await waitFor(() => {
      expect(postMessage).toHaveBeenCalled();
      expect(screen.getByRole('alert').textContent).toMatch(/8000/);
    });
    expect(fetchComposeTarget).not.toHaveBeenCalled();
  });

  it('maps a compose-pay rate-limit onto the reply error', async () => {
    vi.mocked(postMessageInvoice).mockRejectedValue(new Error('Too many payments'));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toMatch(/too many/i);
    });
  });

  it('keeps the generic reply error when the platform fee wallet cannot receive', async () => {
    vi.mocked(postMessageInvoice).mockRejectedValue(new CannotReceiveError());
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Could not post your message');
    });
  });

  it('shows a request error when a compose-pay overlay retry is still missing requirements', async () => {
    vi.mocked(postMessageInvoice).mockRejectedValue(new MissingRequirementsError(['name']));
    vi.mocked(setName).mockResolvedValue({
      ...account,
      name: 'Ada',
      missing: [],
      setup: null,
    });
    useAuthStore.setState({ session: 'sess', account: { ...account, name: null, missing: [] } });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect(await screen.findByRole('dialog', { name: 'Add your name' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy();
    });
  });

  it('requires a sat amount to reply on someone else’s note', async () => {
    vi.mocked(postMessageInvoice).mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(fetchComposeTarget).toHaveBeenCalledWith('sess');
      expect(postMessageInvoice).toHaveBeenCalledWith(
        'sess',
        'fee-note',
        1,
        `inReplyTo:${note.id}\nreply`,
        NO_RATE_SHOWN,
      );
    });
    expect(postMessage).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByText(PAY_UNAVAILABLE)).toBeTruthy();
    });
    const parentCard = document.querySelector(`[data-message-id="${note.id}"]`);
    expect(parentCard).not.toBeNull();
    expect(within(parentCard as HTMLElement).queryByText(PAY_UNAVAILABLE)).toBeNull();
  });

  it('raises the parent reply count after a compose-pay reply confirms', async () => {
    const paidReply = {
      ...note,
      id: 'r-new',
      parentId: note.id,
      name: 'Ada',
      accountId: account.id,
      text: 'reply',
      sats: 0,
      payable: false,
      replyCount: 0,
    };
    vi.mocked(fetchReplies)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValue([paidReply]);
    vi.mocked(fetchPublicMessage).mockResolvedValue({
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
    vi.mocked(postMessageInvoice).mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(screen.getByText('reply')).toBeTruthy();
      expect(screen.getAllByText('1 reaction').length).toBeGreaterThan(0);
    });
  });

  it('closes the compose-pay sheet and shows the reply when the first own-reply count failed', async () => {
    const paidReply = {
      ...note,
      id: 'r-new',
      parentId: note.id,
      name: 'Ada',
      accountId: account.id,
      text: 'reply',
      sats: 0,
      payable: false,
      replyCount: 0,
    };
    vi.mocked(fetchReplies)
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new Error('Could not load messages. Please try again.'))
      .mockResolvedValue([paidReply]);
    vi.mocked(fetchPublicMessage).mockResolvedValue({
      ...note,
      id: 'fee-note',
      name: '21.gifts',
      text: '',
      sats: 1,
    });
    vi.mocked(postMessageInvoice).mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(screen.getByText('reply')).toBeTruthy();
      expect(screen.getAllByText('1 reaction').length).toBeGreaterThan(0);
    });
    expect(document.querySelector('[role="dialog"][data-pay-sheet]')).toBeNull();
  });

  it('tries an unpaid reply when someone else’s note omits accountId', async () => {
    const noteWithoutAccount = { ...note, accountId: undefined };
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, postCount: 1 }} received={[]} donated={[]} />,
    );
    await expandNote(noteWithoutAccount);
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(postMessage).toHaveBeenCalledWith('sess', { text: 'reply', inReplyTo: note.id });
    });
    expect(postMessageInvoice).not.toHaveBeenCalled();
  });

  it('posts 8000 characters unpaid when someone else’s note omits accountId', async () => {
    const text = 'x'.repeat(FORUM_MESSAGE_MAX_LENGTH);
    const noteWithoutAccount = { ...note, accountId: undefined };
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, postCount: 1 }} received={[]} donated={[]} />,
    );
    await expandNote(noteWithoutAccount);
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: text } });
    expect(screen.queryByText('Keep it to 8000 characters')).toBeNull();
    expect((screen.getByRole('button', { name: 'Post' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(postMessage).toHaveBeenCalledWith('sess', { text, inReplyTo: note.id });
    });
    expect(postMessageInvoice).not.toHaveBeenCalled();
    expect(screen.queryByText('Keep it to 8000 characters')).toBeNull();
  });

  it('rejects 8001 characters when someone else’s note omits accountId', async () => {
    const noteWithoutAccount = { ...note, accountId: undefined };
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, postCount: 1 }} received={[]} donated={[]} />,
    );
    await expandNote(noteWithoutAccount);
    fireEvent.change(screen.getByLabelText('Your reaction'), {
      target: { value: 'x'.repeat(FORUM_MESSAGE_MAX_LENGTH + 1) },
    });
    expect(screen.getByRole('alert').textContent).toBe('Keep it to 8000 characters');
    expect((screen.getByRole('button', { name: 'Post' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.submit(screen.getByRole('button', { name: 'Post' }).closest('form')!);
    expect(postMessage).not.toHaveBeenCalled();
    expect(postMessageInvoice).not.toHaveBeenCalled();
  });

  it('lets the profile owner reply unpaid when the note omits accountId', async () => {
    const noteWithoutAccount = { ...note, accountId: undefined };
    vi.mocked(postMessage).mockResolvedValue({
      ...noteWithoutAccount,
      id: 'r-own',
      text: 'own',
      sats: 0,
      payable: false,
    });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, id: account.id, postCount: 1 }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote(noteWithoutAccount);
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'own' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(postMessage).toHaveBeenCalledWith('sess', {
        text: 'own',
        inReplyTo: note.id,
      });
    });
    expect(postMessageInvoice).not.toHaveBeenCalled();
  });

  it('rejects a non-numeric reply amount', async () => {
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fillPaidReply('reply', 'abc');
    fireEvent.submit(screen.getByRole('button', { name: 'Post' }).closest('form')!);
    expect(screen.getByRole('alert').textContent).toBe('Send at least ₿1 with your reaction');
    expect(postMessageInvoice).not.toHaveBeenCalled();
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
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '1.00' } });
    expect(screen.queryByText('Send at least ₿1 with your reaction')).toBeNull();
    expect(screen.queryByText('No USD exchange rate yet.')).toBeNull();
    const form = screen.getByLabelText('Your reaction').closest('form')!;
    const pending = within(form).getByRole('button', { name: 'Post' }) as HTMLButtonElement;
    expect(pending.disabled).toBe(false);
    expect(screen.queryByText('The USD exchange rate is still loading.')).toBeNull();
    fireEvent.submit(form);
    expect(postMessageInvoice).not.toHaveBeenCalled();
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
    expect(postMessageInvoice).not.toHaveBeenCalled();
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
    expect(postMessageInvoice).not.toHaveBeenCalled();
  });

  it('sends 1 sat when the reply amount is 0', async () => {
    vi.mocked(postMessageInvoice).mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fillPaidReply('reply', '0');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(postMessageInvoice).toHaveBeenCalledWith('sess', note.id, 1, 'reply', NO_RATE_SHOWN);
    });
  });

  it('rejects an overflowing reply amount', async () => {
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fillPaidReply('reply', '9007199254740992');
    fireEvent.submit(screen.getByRole('button', { name: 'Post' }).closest('form')!);
    expect(screen.getByRole('alert').textContent).toBe('Send at least ₿1 with your reaction');
    expect(postMessageInvoice).not.toHaveBeenCalled();
  });

  it('invoices a gift-only reply from the composer', async () => {
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(postMessageInvoice).toHaveBeenCalledWith(
        'sess',
        note.id,
        21,
        undefined,
        NO_RATE_SHOWN,
      );
    });
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('invoices a gift-only reply when text and amount are empty', async () => {
    vi.mocked(postMessageInvoice).mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, profileMessage: note }} received={[]} />,
    );
    await expandNote();
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(postMessageInvoice).toHaveBeenCalledWith(
        'sess',
        note.id,
        21,
        undefined,
        NO_RATE_SHOWN,
      );
    });
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('invoices a gift-only reply when text and amount are empty as a founder', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'founder' } });
    vi.mocked(postMessageInvoice).mockResolvedValue({ pr: 'lnbc21n1example', amountSats: 21 });
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, profileMessage: note }} received={[]} />,
    );
    await expandNote();
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(postMessageInvoice).toHaveBeenCalledWith(
        'sess',
        note.id,
        21,
        undefined,
        NO_RATE_SHOWN,
      );
    });
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('retries an unpaid staff reply after a missing_requirements overlay is satisfied', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'founder' } });
    vi.mocked(agreeToRules).mockResolvedValue({
      ...account,
      role: 'founder',
      rulesAgreedAt: 2,
      missing: [],
      setup: null,
    });
    vi.mocked(postMessage).mockRejectedValueOnce(new MissingRequirementsError(['rules']));
    vi.mocked(postMessage).mockResolvedValueOnce({
      ...note,
      id: '44444444-4444-4444-8444-444444444444',
      text: 'reply',
    });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect(
      await screen.findByRole('dialog', { name: 'Agree to the living room rules' }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'I agree to these rules' }));
    await waitFor(() => {
      expect(postMessage).toHaveBeenCalledTimes(2);
    });
  });

  it('opens the overlay when an unpaid staff reply returns missing_requirements', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'founder' } });
    vi.mocked(postMessage).mockRejectedValue(new MissingRequirementsError(['name']));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect(await screen.findByRole('dialog', { name: 'Add your name' })).toBeTruthy();
  });

  it('does not reopen the overlay when a retried unpaid staff reply is still missing requirements', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'founder', name: null, missing: ['name'] },
    });
    vi.mocked(setName).mockResolvedValue({
      ...account,
      role: 'founder',
      name: 'Ada',
      missing: [],
      setup: null,
    });
    vi.mocked(postMessage).mockRejectedValue(new MissingRequirementsError(['name']));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
    await waitFor(() => {
      expect(postMessage).toHaveBeenCalled();
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Could not post your message');
    });
  });

  it('maps a reply invoice rate-limit onto the reply error', async () => {
    vi.mocked(postMessageInvoice).mockRejectedValue(new Error('Too many payments'));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fillPaidReply('reply', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toMatch(/too many/i);
    });
  });

  it('maps a reply invoice the author wallet cannot receive onto the author-wallet error', async () => {
    vi.mocked(postMessageInvoice).mockRejectedValue(new CannotReceiveError());
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fillPaidReply('reply', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    const form = screen.getByLabelText('Your reaction').closest('form')!;
    await waitFor(() => {
      expect(within(form).getByRole('alert').textContent).toBe(
        "The author's wallet cannot receive this Bitcoin payment",
      );
    });
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.queryByText('Could not post your message')).toBeNull();
  });

  it('maps an over-long invoice comment onto the reply length error', async () => {
    vi.mocked(postMessageInvoice).mockRejectedValue(new Error('Text must be 1–8000 characters'));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fillPaidReply('reply', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Keep it to 8000 characters');
    });
    expect(screen.queryByText('Could not post your message')).toBeNull();
  });

  it('shows a request error when an unpaid staff reply fails', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'founder' } });
    vi.mocked(postMessage).mockRejectedValue(new Error('fail'));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Could not post your message');
    });
  });

  it('maps a deleted unpaid reply onto the deleted-note error', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'founder' } });
    vi.mocked(postMessage).mockRejectedValue(new NoteDeletedError());
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('This note was deleted.');
    });
  });

  it('maps a staff reply rate-limit onto the reply error', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'founder' } });
    vi.mocked(postMessage).mockRejectedValue(new Error('Too many messages'));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toMatch(/too many/i);
    });
  });

  it('starts a 1-sat invoice when an unpaid reply on a feed post is 403', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'founder' } });
    vi.mocked(fetchReplies).mockResolvedValue([]);
    vi.mocked(postMessage).mockRejectedValue(new Error('A reply needs a Bitcoin payment'));
    vi.mocked(postMessageInvoice).mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
    await renderTwoPostFeed();
    expandCard('Second post from Carol.');
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(fetchComposeTarget).toHaveBeenCalledWith('sess');
      expect(postMessageInvoice).toHaveBeenCalledWith(
        'sess',
        'fee-note',
        1,
        `inReplyTo:${secondPost.id}\nreply`,
        NO_RATE_SHOWN,
      );
    });
  });

  it('starts a 1-sat invoice when an unpaid reply is 403', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'founder' } });
    vi.mocked(postMessage).mockRejectedValue(new Error('A reply needs a Bitcoin payment'));
    vi.mocked(postMessageInvoice).mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(fetchComposeTarget).toHaveBeenCalledWith('sess');
      expect(postMessageInvoice).toHaveBeenCalledWith(
        'sess',
        'fee-note',
        1,
        `inReplyTo:${note.id}\nreply`,
        NO_RATE_SHOWN,
      );
    });
  });

  it('posts a basis reply to the own profile note without an amount field or invoice', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, id: profile.id } });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    expect(document.getElementById('forum-reply-amount')).toBeNull();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(postMessage).toHaveBeenCalledWith('sess', { text: 'reply', inReplyTo: note.id });
    });
    expect(postMessageInvoice).not.toHaveBeenCalled();
    expect(fetchComposeTarget).not.toHaveBeenCalled();
  });

  it('shows the request error instead of a fee when the api refuses an own profile-note reply', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, id: profile.id } });
    vi.mocked(postMessage).mockRejectedValue(new Error('A reply needs a Bitcoin payment'));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Could not post your message');
    });
    expect(fetchComposeTarget).not.toHaveBeenCalled();
    expect(postMessageInvoice).not.toHaveBeenCalled();
  });

  it('asks for text instead of paying when an own profile-note reply is empty', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, id: profile.id } });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Enter a message or add a photo or video');
    });
    expect(postMessage).not.toHaveBeenCalled();
    expect(postMessageInvoice).not.toHaveBeenCalled();
  });

  it('lets a founder reply without paying', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'founder' } });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(postMessage).toHaveBeenCalledWith('sess', { text: 'reply', inReplyTo: note.id });
    });
    expect(postMessageInvoice).not.toHaveBeenCalled();
  });

  it('lets a verified member reply without paying', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'verified' } });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(postMessage).toHaveBeenCalledWith('sess', { text: 'reply', inReplyTo: note.id });
    });
    expect(postMessageInvoice).not.toHaveBeenCalled();
  });

  it('requires a sat amount to reply on someone else’s shop note', async () => {
    const shopNote = { ...note, text: 'A shop from Carol.', sats: 100 };
    vi.mocked(postMessageInvoice).mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
    vi.mocked(fetchMemberShops).mockResolvedValue([shopNote]);
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, shopCount: 1 }} received={[]} donated={[]} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 shop' }));
    expect(await screen.findByText('A shop from Carol.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(fetchComposeTarget).toHaveBeenCalledWith('sess');
      expect(postMessageInvoice).toHaveBeenCalledWith(
        'sess',
        'fee-note',
        1,
        `inReplyTo:${shopNote.id}\nreply`,
        NO_RATE_SHOWN,
      );
    });
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('requires a sat amount to reply on someone else’s credit note', async () => {
    const creditNote = { ...note, text: 'A credit from Carol.', sats: 100 };
    vi.mocked(postMessageInvoice).mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
    vi.mocked(fetchMemberCredits).mockResolvedValue([creditNote]);
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, creditCount: 1 }} received={[]} donated={[]} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 credit' }));
    expect(await screen.findByText('A credit from Carol.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(fetchComposeTarget).toHaveBeenCalledWith('sess');
      expect(postMessageInvoice).toHaveBeenCalledWith(
        'sess',
        'fee-note',
        1,
        `inReplyTo:${creditNote.id}\nreply`,
        NO_RATE_SHOWN,
      );
    });
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('polls a shop note with its sats after a gift reply', async () => {
    const shopNote = { ...note, text: 'A shop from Carol.', sats: 100 };
    vi.mocked(fetchPublicMessage).mockResolvedValue({ ...shopNote, sats: 121 });
    vi.mocked(fetchMemberShops).mockResolvedValue([shopNote]);
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, shopCount: 1 }} received={[]} donated={[]} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 shop' }));
    expect(await screen.findByText('A shop from Carol.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fillPaidReply('reply', '21');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(fetchPublicMessage).toHaveBeenCalledWith(
        shopNote.id,
        expect.objectContaining({ sinceSats: 100 }),
      );
    });
    await waitFor(() => {
      expect(useAuthStore.getState().account?.hasPosted).toBe(true);
    });
  });

  it('polls a credit note with its sats after a gift reply', async () => {
    const creditNote = { ...note, text: 'A credit from Carol.', sats: 100 };
    vi.mocked(fetchPublicMessage).mockResolvedValue({ ...creditNote, sats: 121 });
    vi.mocked(fetchMemberCredits).mockResolvedValue([creditNote]);
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, creditCount: 1 }} received={[]} donated={[]} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 credit' }));
    expect(await screen.findByText('A credit from Carol.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fillPaidReply('reply', '21');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(fetchPublicMessage).toHaveBeenCalledWith(
        creditNote.id,
        expect.objectContaining({ sinceSats: 100 }),
      );
    });
    await waitFor(() => {
      expect(useAuthStore.getState().account?.hasPosted).toBe(true);
    });
  });

  it('raises the parent reply count after a compose-pay reply confirms on a shop note', async () => {
    const shopNote = { ...note, text: 'A shop from Carol.', sats: 100 };
    const paidReply = {
      ...shopNote,
      id: 'r-new',
      parentId: shopNote.id,
      name: 'Ada',
      accountId: account.id,
      text: 'reply',
      sats: 0,
      payable: false,
      replyCount: 0,
    };
    vi.mocked(fetchReplies)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValue([paidReply]);
    vi.mocked(fetchPublicMessage).mockResolvedValue({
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
    vi.mocked(postMessageInvoice).mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
    vi.mocked(fetchMemberShops).mockResolvedValue([shopNote]);
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, shopCount: 1 }} received={[]} donated={[]} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 shop' }));
    expect(await screen.findByText('A shop from Carol.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(screen.getByText('reply')).toBeTruthy();
      expect(screen.getAllByText('1 reaction').length).toBeGreaterThan(0);
    });
  });

  it('raises the parent reply count after a compose-pay reply confirms on a credit note', async () => {
    const creditNote = { ...note, text: 'A credit from Carol.', sats: 100 };
    const paidReply = {
      ...creditNote,
      id: 'r-new',
      parentId: creditNote.id,
      name: 'Ada',
      accountId: account.id,
      text: 'reply',
      sats: 0,
      payable: false,
      replyCount: 0,
    };
    vi.mocked(fetchReplies)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValue([paidReply]);
    vi.mocked(fetchPublicMessage).mockResolvedValue({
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
    vi.mocked(postMessageInvoice).mockResolvedValue({ pr: 'lnbc1', amountSats: 1 });
    vi.mocked(fetchMemberCredits).mockResolvedValue([creditNote]);
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, creditCount: 1 }} received={[]} donated={[]} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 credit' }));
    expect(await screen.findByText('A credit from Carol.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(screen.getByText('reply')).toBeTruthy();
      expect(screen.getAllByText('1 reaction').length).toBeGreaterThan(0);
    });
  });

  it('lets a verified member reply without paying on a shop note and raises the count', async () => {
    const shopNote = { ...note, text: 'A shop from Carol.', sats: 100 };
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'verified' } });
    vi.mocked(fetchMemberShops).mockResolvedValue([shopNote]);
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, shopCount: 1 }} received={[]} donated={[]} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 shop' }));
    expect(await screen.findByText('A shop from Carol.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(postMessage).toHaveBeenCalledWith('sess', { text: 'reply', inReplyTo: shopNote.id });
    });
    expect(postMessageInvoice).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getAllByText('1 reaction').length).toBeGreaterThan(0);
    });
  });

  it('lets a verified member reply without paying on a credit note and raises the count', async () => {
    const creditNote = { ...note, text: 'A credit from Carol.', sats: 100 };
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'verified' } });
    vi.mocked(fetchMemberCredits).mockResolvedValue([creditNote]);
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, creditCount: 1 }} received={[]} donated={[]} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 credit' }));
    expect(await screen.findByText('A credit from Carol.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Your reaction')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(postMessage).toHaveBeenCalledWith('sess', {
        text: 'reply',
        inReplyTo: creditNote.id,
      });
    });
    expect(postMessageInvoice).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getAllByText('1 reaction').length).toBeGreaterThan(0);
    });
    expect(screen.queryByRole('button', { name: 'Edit shop note' })).toBeNull();
  });

  it('sets hasPosted after an unpaid founder reply', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'founder' } });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(useAuthStore.getState().account?.hasPosted).toBe(true);
    });
  });

  it('does not mark hasPosted when the session changes during an unpaid founder reply', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'founder' } });
    let resolvePost!: (value: typeof note) => void;
    vi.mocked(postMessage).mockReturnValue(
      new Promise((resolve) => {
        resolvePost = resolve;
      }),
    );
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    useAuthStore.setState({ session: 'other', account: { ...account, role: 'founder' } });
    await act(async () => {
      resolvePost({
        ...note,
        id: '44444444-4444-4444-8444-444444444444',
        text: 'reply',
        payable: false,
      });
    });
    expect(useAuthStore.getState().account?.hasPosted).toBeUndefined();
  });

  it('does not mark hasPosted when the account vanishes during an unpaid founder reply', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'founder' } });
    let resolvePost!: (value: typeof note) => void;
    vi.mocked(postMessage).mockReturnValue(
      new Promise((resolve) => {
        resolvePost = resolve;
      }),
    );
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    useAuthStore.setState({ session: 'sess', account: null });
    await act(async () => {
      resolvePost({
        ...note,
        id: '44444444-4444-4444-8444-444444444444',
        text: 'reply',
        payable: false,
      });
    });
    expect(useAuthStore.getState().account).toBeNull();
  });

  it('opens the requirements overlay when a reply is missing a name', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, name: null, missing: ['name'] },
    });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect(screen.getByRole('dialog', { name: 'Add your name' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull();
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('opens the wallet step of the requirements overlay when a reply is missing a lightning-address', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, missing: ['lightning-address'] },
    });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    const dialog = screen.getByRole('dialog', { name: 'Your wallet is not set up' });
    expect(
      within(dialog).getByText(
        'Gifts and posts need your own 21.gifts wallet, and it is not set up yet. Open your wallet to set it up.',
      ),
    ).toBeTruthy();
    expect(within(dialog).queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull();
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('does not invoice the reply when the wallet overlay is closed', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, missing: ['lightning-address'] },
    });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fillPaidReply('reply', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    const dialog = screen.getByRole('dialog', { name: 'Your wallet is not set up' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(postMessageInvoice).not.toHaveBeenCalled();
  });

  it('dismisses the reply overlay without posting', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, name: null, missing: ['name'] },
    });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('opens the overlay when a reply returns missing_requirements', async () => {
    vi.mocked(postMessageInvoice).mockRejectedValue(new MissingRequirementsError(['name']));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fillPaidReply('reply', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect(await screen.findByRole('dialog', { name: 'Add your name' })).toBeTruthy();
  });

  it('retries the reply after the name overlay is satisfied', async () => {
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
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fillPaidReply('reply', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
    await waitFor(() => {
      expect(postMessageInvoice).toHaveBeenCalledWith('sess', note.id, 1, 'reply', NO_RATE_SHOWN);
    });
  });

  it('advances from rules to name when the overlay still has a gap', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, name: null, rulesAgreedAt: null, missing: ['rules', 'name'] },
    });
    vi.mocked(agreeToRules).mockResolvedValue({
      ...account,
      name: null,
      rulesAgreedAt: 2,
      missing: ['name'],
      setup: 'name',
    });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect(screen.getByRole('dialog', { name: /rules/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'I agree to these rules' }));
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: 'Add your name' })).toBeTruthy();
    });
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('retries the reply after a missing_requirements overlay is satisfied', async () => {
    vi.mocked(agreeToRules).mockResolvedValue({
      ...account,
      rulesAgreedAt: 2,
      missing: [],
      setup: null,
    });
    vi.mocked(postMessageInvoice).mockRejectedValueOnce(new MissingRequirementsError(['rules']));
    vi.mocked(postMessageInvoice).mockResolvedValueOnce({ pr: 'lnbc1', amountSats: 1 });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fillPaidReply('reply', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect(
      await screen.findByRole('dialog', { name: 'Agree to the living room rules' }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'I agree to these rules' }));
    await waitFor(() => {
      expect(postMessageInvoice).toHaveBeenCalledTimes(2);
    });
  });

  it('does not reopen the overlay when a retried reply is still missing requirements', async () => {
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
    vi.mocked(postMessageInvoice).mockRejectedValue(new MissingRequirementsError(['name']));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fillPaidReply('reply', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
    await waitFor(() => {
      expect(postMessageInvoice).toHaveBeenCalled();
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Could not post your message');
    });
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
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    const replyCard = await expandAndClickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('dialog', { name: 'Add your name' })).toBeTruthy();
    expect(postMessageInvoice).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
    await waitFor(() => {
      expect(postMessageInvoice).toHaveBeenCalledWith(
        'sess',
        PAYABLE_NESTED.id,
        21,
        undefined,
        NO_RATE_SHOWN,
      );
    });
  });

  it('opens the overlay when a gift continue returns missing_requirements', async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, name: null, missing: [] },
    });
    vi.mocked(postMessageInvoice).mockRejectedValueOnce(new MissingRequirementsError(['name']));
    vi.mocked(postMessageInvoice).mockResolvedValueOnce({ pr: 'lnbc1', amountSats: 21 });
    vi.mocked(setName).mockResolvedValue({
      ...account,
      name: 'Ada',
      missing: [],
      setup: null,
    });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    const replyCard = await expandAndClickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('dialog', { name: 'Add your name' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
    await waitFor(() => {
      expect(postMessageInvoice).toHaveBeenCalledTimes(2);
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
    vi.mocked(postMessageInvoice).mockRejectedValue(new MissingRequirementsError(['name']));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    const replyCard = await expandAndClickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
    await waitFor(() => {
      expect(postMessageInvoice).toHaveBeenCalled();
      expect(screen.getByRole('alert').textContent).toBe('Could not start the Bitcoin payment');
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows a replies error when expanding without a session', async () => {
    useAuthStore.setState({ session: null, account });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note, postCount: 1 }}
        received={[]}
        donated={[]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 post' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(fetchMemberPosts).not.toHaveBeenCalled();
  });

  it('does not show a pay control on the card without opening a feed', () => {
    useAuthStore.setState({ session: null, account });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Send Bitcoin' })).toBeNull();
    expect(postMessageInvoice).not.toHaveBeenCalled();
  });

  it('rejects a zero pay amount', async () => {
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    const replyCard = await expandAndClickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '0' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    expect(postMessageInvoice).not.toHaveBeenCalled();
  });

  it('hides Message without a session', () => {
    useAuthStore.setState({ session: null, account });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Message' })).toBeNull();
    expect(openConversation).not.toHaveBeenCalled();
  });

  it('does not retry replies after the session disappears', async () => {
    vi.mocked(fetchReplies).mockRejectedValueOnce(new Error('fail'));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note, postCount: 1 }}
        received={[]}
        donated={[]}
      />,
    );
    await openPostsShowingNote();
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    });
    await act(async () => {
      useAuthStore.setState({ session: null, account });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(fetchReplies).toHaveBeenCalledTimes(1);
  });

  it('shows a replies error when expanding after the session disappears', async () => {
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note, postCount: 1 }}
        received={[]}
        donated={[]}
      />,
    );
    await openPostsShowingNote();
    await act(async () => {
      useAuthStore.setState({ session: null, account });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    });
    expect(fetchReplies).not.toHaveBeenCalled();
  });

  it('clears the Message busy state when opening a conversation fails', async () => {
    vi.mocked(openConversation).mockRejectedValue(new Error('fail'));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Message' }));
    await waitFor(() => {
      expect(openConversation).toHaveBeenCalledTimes(1);
    });
    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Message' }));
    await waitFor(() => {
      expect(openConversation).toHaveBeenCalledTimes(2);
    });
  });

  it('ignores a second Message click while a request is in flight', async () => {
    let resolveThread!: (value: {
      id: string;
      kind: 'member_member' | 'member_platform' | 'member_damus';
      name: string;
      lastText: string;
      lastAt: string;
      lastFromMe: boolean;
      lastSats: number;
      unreadMessageCount: number;
      unread: boolean;
    }) => void;
    vi.mocked(openConversation).mockReturnValue(
      new Promise((resolve) => {
        resolveThread = resolve;
      }),
    );
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await openPostsShowingNote();
    fireEvent.click(screen.getByRole('button', { name: 'Message' }));
    fireEvent.click(screen.getByRole('button', { name: 'Message' }));
    expect(openConversation).toHaveBeenCalledTimes(1);
    resolveThread({
      id: 'conv-1',
      kind: 'member_member',
      name: 'Carol',
      lastText: '',
      lastAt: '2026-01-01T00:00:00.000Z',
      lastFromMe: false,
      lastSats: 0,
      unreadMessageCount: 0,
      unread: false,
    });
    await waitFor(() => {
      expect(push).toHaveBeenCalledWith('/messages?c=conv-1');
    });
  });

  it('does not navigate to the thread when the session changes mid-message', async () => {
    let resolveThread!: (value: {
      id: string;
      kind: 'member_member' | 'member_platform' | 'member_damus';
      name: string;
      lastText: string;
      lastAt: string;
      lastFromMe: boolean;
      lastSats: number;
      unreadMessageCount: number;
      unread: boolean;
    }) => void;
    vi.mocked(openConversation).mockReturnValue(
      new Promise((resolve) => {
        resolveThread = resolve;
      }),
    );
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Message' }));
    act(() => {
      useAuthStore.setState({ session: 'other' });
    });
    resolveThread({
      id: 'conv-1',
      kind: 'member_member',
      name: 'Carol',
      lastText: '',
      lastAt: '2026-01-01T00:00:00.000Z',
      lastFromMe: false,
      lastSats: 0,
      unreadMessageCount: 0,
      unread: false,
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(push).not.toHaveBeenCalled();
  });

  it('ignores a second pay submit while an invoice is in flight', async () => {
    let resolveInvoice!: (value: { pr: string; amountSats: number }) => void;
    vi.mocked(postMessageInvoice).mockReturnValue(
      new Promise((resolve) => {
        resolveInvoice = resolve;
      }),
    );
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    const replyCard = await expandAndClickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    expect(postMessageInvoice).toHaveBeenCalledTimes(1);
    resolveInvoice({ pr: 'lnbc1', amountSats: 21 });
    await waitFor(() => {
      expect(postMessageInvoice).toHaveBeenCalledTimes(1);
    });
  });

  it('shows Verify for a moderator viewing a basis member', () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, role: 'moderator' },
    });
    renderWithLocale(<MemberProfileScreen profile={{ ...profile, role: 'basis' }} received={[]} />);
    expect(screen.getByTestId('state-members-staff-verify')).toBeTruthy();
    fireEvent.click(screen.getByText('Moderator functions'));
    expect(screen.getByRole('link', { name: 'Verify' })).toBeTruthy();
  });

  it('does not show Verify for a basis viewer', () => {
    renderWithLocale(<MemberProfileScreen profile={{ ...profile, role: 'basis' }} received={[]} />);
    expect(screen.queryByRole('link', { name: 'Verify' })).toBeNull();
    expect(screen.queryByTestId('state-members-staff-verify')).toBeNull();
    expect(screen.queryByTestId('staff-functions')).toBeNull();
  });

  it('shows the cannot-receive label instead of the address, QR, and sticker', () => {
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, lightningAddress: null }}
        received={[]}
        donated={[]}
      />,
    );
    expect(screen.getByText("Can't receive yet")).toBeTruthy();
    expect(screen.queryByText(/carol@/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Shop sticker' })).toBeNull();
    expect(screen.queryByText('No 21.gifts address')).toBeNull();
    expect(screen.queryByTestId('send-from-wallet')).toBeNull();
  });

  it('puts Send from your wallet for the member handle right under the 21.gifts address', () => {
    renderWithLocale(<MemberProfileScreen profile={profile} received={[]} donated={[]} />);
    const slot = screen.getByTestId('send-from-wallet');
    expect(slot.getAttribute('data-username')).toBe('carol');
    expect(screen.getByText('carol@21.gifts').nextElementSibling).toBe(slot);
  });

  it('offers no Send slot without a username to pay', () => {
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, username: null }} received={[]} donated={[]} />,
    );
    expect(screen.getByText('No 21.gifts address')).toBeTruthy();
    expect(screen.queryByTestId('send-from-wallet')).toBeNull();
  });

  it('shows unnamed and no-address copy when fields are null', () => {
    renderWithLocale(
      <MemberProfileScreen
        profile={{
          ...profile,
          name: null,
          username: null,
          role: 'basis',
        }}
        received={[]}
        donated={[]}
      />,
    );
    expect(screen.getByText('Unnamed')).toBeTruthy();
    expect(screen.getByText('No 21.gifts address')).toBeTruthy();
  });

  it('hides the 21.gifts address when username is missing', () => {
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, username: null }} received={[]} donated={[]} />,
    );
    expect(screen.getByText('No 21.gifts address')).toBeTruthy();
    expect(screen.queryAllByRole('img', { name: 'Open CryptoPay QR code' })).toHaveLength(0);
  });

  it('posts a reply when the account snapshot is missing', async () => {
    useAuthStore.setState({ session: 'sess', account: null });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fillPaidReply('reply', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(postMessageInvoice).toHaveBeenCalledWith('sess', note.id, 1, 'reply', NO_RATE_SHOWN);
    });
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('renders a public still for hasPhoto posts without fetching a feed blob', async () => {
    vi.mocked(fetchMemberPosts).mockResolvedValue([
      { ...secondPost, hasPhoto: true, photoCount: 1 },
    ]);
    renderWithLocale(<MemberProfileScreen profile={profileWithNote} received={[]} />);
    fireEvent.click(screen.getByRole('button', { name: '1 post' }));
    await waitFor(() => {
      expect(screen.getByAltText('Photo from Carol').getAttribute('src')).toBe(
        `/messages/${secondPost.id}/photo.jpg`,
      );
    });
    expect(photoMock).not.toHaveBeenCalledWith('sess', secondPost.id, 0);
  });

  it('loads a photo blob URL when photoCount is omitted on a hasPhoto post', async () => {
    vi.mocked(fetchMemberPosts).mockResolvedValue([
      { ...secondPost, hasPhoto: true, photoCount: undefined as unknown as number },
      {
        ...secondPost,
        id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        hasPhoto: false,
        photoCount: undefined as unknown as number,
        text: 'plain post',
      },
    ]);
    renderWithLocale(<MemberProfileScreen profile={profileWithNote} received={[]} />);
    fireEvent.click(screen.getByRole('button', { name: '1 post' }));
    await waitFor(() => {
      expect(screen.getByAltText('Photo from Carol').getAttribute('src')).toBe(
        `/messages/${secondPost.id}/photo.jpg`,
      );
    });
    expect(screen.getByText('plain post')).toBeTruthy();
    expect(photoMock).not.toHaveBeenCalledWith('sess', secondPost.id, 0);
  });

  it('loads a photo blob URL for a listed profile note', async () => {
    renderWithLocale(
      <MemberProfileScreen
        profile={{
          ...profile,
          profileMessage: { ...note, hasPhoto: true, photoCount: 1 },
          postCount: 1,
        }}
        received={[]}
        donated={[]}
      />,
    );
    await openPostsShowingPhotoNote();
    await waitFor(() => {
      expect(screen.getByAltText('Photo from Carol').getAttribute('src')).toBe(
        `/messages/${note.id}/photo.jpg`,
      );
    });
    expect(photoMock).toHaveBeenCalledWith('sess', note.id);
  });

  it('loads a photo blob URL for hasPhoto replies', async () => {
    vi.mocked(fetchMemberReplies).mockResolvedValue([
      { ...activityReply, hasPhoto: true, photoCount: 1 },
    ]);
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profileWithNote, replyCount: 1 }} received={[]} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 reaction', pressed: false }));
    await waitFor(() => {
      expect(screen.getByAltText('Photo from Carol').getAttribute('src')).toBe(
        `/messages/${activityReply.id}/photo.jpg`,
      );
    });
    expect(photoMock).not.toHaveBeenCalledWith('sess', activityReply.id, 0);
  });

  it('does not paint a nested thread reply still', async () => {
    vi.mocked(fetchReplies).mockResolvedValue([
      { ...stalePinReply, hasPhoto: true, photoCount: 1 },
    ]);
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, profileMessage: note }} received={[]} />,
    );
    await expandNote();
    expect(screen.queryByAltText('Photo from Carol')).toBeNull();
    expect(photoMock).not.toHaveBeenCalledWith('sess', stalePinReply.id, 0);
  });

  it('does not fetch photos for hasPhoto false posts', async () => {
    vi.mocked(fetchMemberPosts).mockResolvedValue([secondPost]);
    renderWithLocale(<MemberProfileScreen profile={profileWithNote} received={[]} />);
    fireEvent.click(screen.getByRole('button', { name: '1 post' }));
    expect(await screen.findByText('Second post from Carol.')).toBeTruthy();
    expect(photoMock).not.toHaveBeenCalled();
  });

  it('loads the About me photo from the share link when the note id is absent', async () => {
    const loadAboutPhoto = vi
      .fn()
      .mockResolvedValue(new Blob([new Uint8Array([1])], { type: 'image/jpeg' }));
    useAuthStore.setState({ session: null, account: null });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, aboutMeHasPhoto: true, profileMessage: null }}
        received={[]}
        donated={[]}
        loadAboutPhoto={loadAboutPhoto}
      />,
    );
    await waitFor(() => {
      expect(screen.getByAltText('About me photo')).toBeTruthy();
    });
    expect(loadAboutPhoto).toHaveBeenCalledTimes(1);
    expect(fetchPublicMessagePhoto).not.toHaveBeenCalled();
  });

  it('shows the About me photo when aboutMeHasPhoto is true', async () => {
    renderWithLocale(
      <MemberProfileScreen
        profile={{
          ...profile,
          aboutMeHasPhoto: true,
          profileMessage: { ...note, hasPhoto: true },
        }}
        received={[]}
        donated={[]}
      />,
    );
    await waitFor(() => {
      expect(screen.getByAltText('About me photo')).toBeTruthy();
    });
  });

  it('requests a pay invoice from a payable nested reply', async () => {
    const payableReply: ForumMessage = {
      ...stalePinReply,
      id: '99999999-9999-4999-8999-999999999999',
      text: 'Payable nested reply.',
      payable: true,
      sats: 7,
    };
    vi.mocked(fetchReplies).mockResolvedValue([payableReply]);
    vi.mocked(fetchPublicMessage).mockResolvedValue({ ...payableReply, sats: 28 });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    await screen.findByText('Payable nested reply.');
    const replyCard = document.querySelector(
      '[data-reply-id="99999999-9999-4999-8999-999999999999"]',
    ) as HTMLElement;
    expect(replyCard).not.toBeNull();
    expect(within(replyCard).queryByText('Send Bitcoin')).toBeNull();
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Send Bitcoin' }));
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(postMessageInvoice).toHaveBeenCalledWith(
        'sess',
        payableReply.id,
        21,
        undefined,
        NO_RATE_SHOWN,
      );
    });
    await waitFor(() => {
      expect(fetchPublicMessage).toHaveBeenCalledWith(
        payableReply.id,
        expect.objectContaining({ sinceSats: 7 }),
      );
    });
    await waitFor(() => {
      expect(within(replyCard).queryByLabelText('Amount')).toBeNull();
    });
    expect(screen.getByLabelText('Your reaction')).toBeTruthy();
  });

  it('shows the shop pencil on a moderator’s post list and applies a saved note', async () => {
    const shopPlace = {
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
    const shopPost: ForumMessage = {
      ...note,
      text: 'Cafe Luna is open every morning.\n\n#21GiftsShop',
      sats: 0,
      payable: false,
      place: shopPlace,
      shopAccount: { id: 'shop-acc', username: 'luna', name: 'Luna' },
    };
    useAuthStore.setState({ session: 'sess', account: null });
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, postCount: 1 }} received={[]} donated={[]} />,
    );
    await openShopPosts(shopPost);
    expect(screen.queryByRole('button', { name: 'Edit shop note' })).toBeNull();
    cleanup();

    useAuthStore.setState({ session: 'sess', account });
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, postCount: 1 }} received={[]} donated={[]} />,
    );
    await openShopPosts(shopPost);
    expect(screen.queryByRole('button', { name: 'Edit shop note' })).toBeNull();
    cleanup();

    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'moderator' } });
    vi.mocked(fetchShopNoteEdits).mockResolvedValue([]);
    vi.mocked(setMessageShopText).mockResolvedValue({
      ...shopPost,
      text: 'Cafe Sol is open every morning.\n\n#21GiftsShop',
      place: shopPlace,
      shopAccount: { id: 'shop-acc', username: 'luna', name: 'Luna' },
    });
    vi.mocked(fetchMemberPosts).mockResolvedValue([
      shopPost,
      {
        ...note,
        id: '44444444-4444-4444-8444-444444444444',
        text: 'Other note',
        sats: 0,
        payable: false,
      },
    ]);
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, postCount: 2 }} received={[]} donated={[]} />,
    );
    fireEvent.click(screen.getByRole('button', { name: /posts?/ }));
    await screen.findByText('Cafe Luna is open every morning.');
    await screen.findByText('Other note');
    const card = document.querySelector(`[data-message-id="${note.id}"]`) as HTMLElement;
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

    fireEvent.click(screen.getByRole('button', { name: '0 reactions', pressed: false }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Edit shop note' })).toBeNull();
    });
  });

  it('applies a moderator shop-note edit to the shops list', async () => {
    const shopPost: ForumMessage = {
      ...note,
      text: 'Cafe Luna\n\n#21GiftsShop',
      sats: 0,
      payable: false,
      place: {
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
      },
      shopAccount: { id: 'shop-acc', username: 'luna', name: 'Luna' },
    };
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'moderator' } });
    vi.mocked(fetchShopNoteEdits).mockResolvedValue([]);
    vi.mocked(fetchMemberShops).mockResolvedValue([shopPost]);
    vi.mocked(setMessageShopText).mockResolvedValue({
      ...shopPost,
      text: 'Cafe Sol\n\n#21GiftsShop',
    });
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, shopCount: 1 }} received={[]} donated={[]} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 shop' }));
    await screen.findByText('Cafe Luna');
    const card = document.querySelector(`[data-message-id="${note.id}"]`) as HTMLElement;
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
      expect(within(card).getByText('Cafe Sol')).toBeTruthy();
    });
  });

  it('keeps a shop-note edit on the posts list after the shops list was open', async () => {
    const shopPost: ForumMessage = {
      ...note,
      text: 'Cafe Luna\n\n#21GiftsShop',
      sats: 0,
      payable: false,
      place: {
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
      },
      shopAccount: { id: 'shop-acc', username: 'luna', name: 'Luna' },
    };
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'moderator' } });
    vi.mocked(fetchShopNoteEdits).mockResolvedValue([]);
    vi.mocked(fetchMemberPosts).mockResolvedValue([shopPost]);
    vi.mocked(fetchMemberShops).mockResolvedValue([shopPost]);
    vi.mocked(setMessageShopText).mockResolvedValue({
      ...shopPost,
      text: 'Cafe Sol\n\n#21GiftsShop',
    });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, postCount: 1, shopCount: 1 }}
        received={[]}
        donated={[]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 post' }));
    await screen.findByText('Cafe Luna');
    fireEvent.click(screen.getByRole('button', { name: '1 shop' }));
    await screen.findByText('Cafe Luna');
    const card = document.querySelector(`[data-message-id="${note.id}"]`) as HTMLElement;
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
      expect(within(card).getByText('Cafe Sol')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: '1 post' }));
    await screen.findByText('Cafe Sol');
    expect(screen.queryByText('Cafe Luna')).toBeNull();
  });

  it('does not offer shop-note editing on the credits feed', async () => {
    const creditPost: ForumMessage = {
      ...note,
      text: 'A credit from Carol.\n\n#21GiftsShop',
      sats: 0,
      payable: false,
    };
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'moderator' } });
    vi.mocked(fetchMemberCredits).mockResolvedValue([creditPost]);
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, creditCount: 1 }} received={[]} donated={[]} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 credit' }));
    await screen.findByText(/A credit from Carol/);
    expect(screen.queryByRole('button', { name: 'Edit shop note' })).toBeNull();
  });

  it('drops the shop pin and account when a saved note omits them', async () => {
    const shopPlace = {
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
    const shopPost: ForumMessage = {
      ...note,
      text: 'Cafe Luna is open every morning.\n\n#21GiftsShop',
      sats: 0,
      payable: false,
      place: shopPlace,
      shopAccount: { id: 'shop-acc', username: 'luna', name: 'Luna' },
    };
    const withoutPlace: ForumMessage = {
      ...shopPost,
      text: 'Cafe Sol is open every morning.\n\n#21GiftsShop',
    };
    delete withoutPlace.place;
    delete withoutPlace.shopAccount;
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'moderator' } });
    vi.mocked(fetchShopNoteEdits).mockResolvedValue([]);
    vi.mocked(setMessageShopText).mockResolvedValue(withoutPlace);
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, postCount: 1 }} received={[]} donated={[]} />,
    );
    await openShopPosts(shopPost);
    const pinName = "Kiki's Bakery · Bahnhofstrasse 12, 8001 Zürich, Switzerland";
    expect(screen.getByRole('link', { name: pinName })).toBeTruthy();
    expect(document.querySelector('a[href="/members/shop-acc"]')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Edit shop note' }));
    expect(await screen.findByText('1 / 5 · Photos')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Shop text' }), {
      target: { value: 'Cafe Sol is open every morning.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(screen.getByText('Cafe Sol is open every morning.')).toBeTruthy();
    });
    expect(screen.queryByRole('link', { name: pinName })).toBeNull();
    expect(document.querySelector('a[href="/members/shop-acc"]')).toBeNull();
  });

  it('drops stored photo addresses when a shop post’s pictures change', async () => {
    const shopPost: ForumMessage = {
      ...note,
      text: 'Cafe Luna is open every morning.\n\n#21GiftsShop',
      sats: 0,
      payable: false,
      hasPhoto: true,
      photoCount: 1,
      place: {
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
      },
      shopAccount: { id: 'shop-acc', username: 'luna', name: 'Luna' },
    };
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'moderator' } });
    vi.mocked(fetchShopNoteEdits).mockResolvedValue([]);
    vi.mocked(setMessageShopText).mockResolvedValue({
      ...shopPost,
      text: 'Cafe Sol is open every morning.\n\n#21GiftsShop',
    });
    stubShopPhotoFetch();
    let photoUrl = 0;
    vi.mocked(URL.createObjectURL).mockImplementation(() => `blob:profile-${photoUrl++}`);
    vi.mocked(fetchMemberPosts).mockResolvedValue([
      shopPost,
      {
        ...note,
        id: '44444444-4444-4444-8444-444444444444',
        text: 'Other note',
        sats: 0,
        payable: false,
        hasPhoto: true,
        photoCount: 1,
      },
    ]);
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, postCount: 2 }} received={[]} donated={[]} />,
    );
    fireEvent.click(screen.getByRole('button', { name: /posts?/ }));
    await screen.findByText('Cafe Luna is open every morning.');
    const shopCard = document.querySelector(`[data-message-id="${note.id}"]`) as HTMLElement;
    const otherCard = document.querySelector(
      '[data-message-id="44444444-4444-4444-8444-444444444444"]',
    ) as HTMLElement;
    await waitFor(() => {
      expect(within(shopCard).getByAltText('Photo from Carol').getAttribute('src')).toBe(
        `/messages/${note.id}/photo.jpg`,
      );
      expect(within(otherCard).getByAltText('Photo from Carol').getAttribute('src')).toBe(
        '/messages/44444444-4444-4444-8444-444444444444/photo.jpg',
      );
    });
    const shopSrc = within(shopCard).getByAltText('Photo from Carol').getAttribute('src');
    const otherSrc = within(otherCard).getByAltText('Photo from Carol').getAttribute('src');
    expect(shopSrc).not.toBe(otherSrc);
    fireEvent.click(within(shopCard).getByRole('button', { name: 'Edit shop note' }));
    expect(await within(shopCard).findByText('1 / 5 · Photos')).toBeTruthy();
    fireEvent.click(within(shopCard).getByRole('button', { name: 'Next' }));
    fireEvent.click(within(shopCard).getByRole('button', { name: 'Next' }));
    fireEvent.change(within(shopCard).getByRole('textbox', { name: 'Shop text' }), {
      target: { value: 'Cafe Sol is open every morning.' },
    });
    fireEvent.click(within(shopCard).getByRole('button', { name: 'Next' }));
    fireEvent.click(within(shopCard).getByRole('button', { name: 'Next' }));
    fireEvent.click(within(shopCard).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(within(shopCard).getByAltText('Photo from Carol').getAttribute('src')).toMatch(
        new RegExp(`^/messages/${note.id}/photo\\.jpg\\?v=`),
      );
    });
    expect(within(shopCard).getByAltText('Photo from Carol').getAttribute('src')).not.toBe(shopSrc);
    expect(within(otherCard).getByAltText('Photo from Carol').getAttribute('src')).toBe(otherSrc);
  });

  it("links the author's funded credit to the loan repayment screen", async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, id: profile.id },
    });
    renderWithLocale(<MemberProfileScreen profile={profileWithNote} received={[]} donated={[]} />);
    await openPostsShowingNote(fundedCredit());
    expect(screen.getByRole('link', { name: 'Repay your loan' }).getAttribute('href')).toBe(
      '/loans/repay',
    );
  });

  it("does not show the repayment link on another member's funded credit", async () => {
    renderWithLocale(<MemberProfileScreen profile={profileWithNote} received={[]} donated={[]} />);
    await openPostsShowingNote(fundedCredit());
    expect(screen.queryByRole('link', { name: 'Repay your loan' })).toBeNull();
  });

  it("does not show the repayment link on the author's own profile facts", async () => {
    useAuthStore.setState({
      session: 'sess',
      account: { ...account, id: profile.id },
    });
    renderWithLocale(
      <MemberProfileScreen factsOnly profile={profileWithNote} received={[]} donated={[]} />,
    );
    await openPostsShowingNote(fundedCredit());
    expect(screen.queryByRole('link', { name: 'Repay your loan' })).toBeNull();
  });
});

describe('MemberProfileScreen in-app wallet pay', () => {
  function walletReady(amountSats = 21): void {
    setWalletUsable('ready');
    vi.mocked(payFromWallet).mockReset().mockResolvedValue(confirmResult(undefined, amountSats));
    vi.mocked(postMessageInvoice).mockResolvedValue({
      pr: 'lnbc1',
      amountSats,
      sparkInvoice: SPARK_INVOICE,
    });
  }

  afterEach(resetWallet);

  it('pays Gift on a reply from the wallet when the api issues a sparkInvoice', async () => {
    walletReady();
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    const replyCard = await expandAndClickReplyGift();
    fireEvent.change(within(replyCard).getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('button', { name: 'Send ₿21' })).toBeTruthy();
    expect(payFromWallet).toHaveBeenCalledWith({ type: 'input', input: SPARK_INVOICE });
  });

  it('pays a paid reaction from the wallet when the api issues a sparkInvoice', async () => {
    walletReady();
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fillPaidReply('reply', '21');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect(await screen.findByRole('button', { name: 'Send ₿21' })).toBeTruthy();
    expect(payFromWallet).toHaveBeenCalledWith({ type: 'input', input: SPARK_INVOICE });
  });

  it('pays the posting fee for a reply from the wallet', async () => {
    walletReady(1);
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect(await screen.findByRole('button', { name: /^Pay ₿\S+ and post/ })).toBeTruthy();
    expect(payFromWallet).toHaveBeenCalledWith({ type: 'input', input: SPARK_INVOICE });
  });
});

describe('MemberProfileScreen in-app wallet pay', () => {
  beforeEach(() => {
    vi.mocked(payFromWallet).mockReset().mockResolvedValue(confirmResult());
    setWalletUsable('ready');
  });

  afterEach(resetWallet);

  it('reloads the expanded replies after a heart on the note is paid', async () => {
    vi.mocked(postMessageInvoice).mockResolvedValue({
      pr: 'lnbc1',
      amountSats: 1,
      sparkInvoice: SPARK_INVOICE,
    });
    vi.mocked(payFromWallet).mockResolvedValue(confirmResult(undefined, 1));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profileWithNote, replyCount: 1 }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    expect(fetchReplies).toHaveBeenCalledTimes(1);
    const noteCard = document.querySelector(`[data-message-id="${note.id}"]`) as HTMLElement;

    fireEvent.click(within(noteCard).getByRole('button', { name: 'Send ₿1' }));

    await waitFor(() => {
      expect(fetchReplies).toHaveBeenCalledTimes(2);
    });
    expect(fetchReplies).toHaveBeenLastCalledWith('sess', note.id);
    expect(postMessageInvoice).toHaveBeenCalledWith('sess', note.id, 1, undefined, undefined, true);
  });

  it('pays a Gift from the wallet when the api issues a sparkInvoice', async () => {
    vi.mocked(postMessageInvoice).mockResolvedValue({
      pr: 'lnbc1',
      amountSats: 21,
      sparkInvoice: SPARK_INVOICE,
    });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    const replyCard = await expandAndClickReplyGift();
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('button', { name: 'Send ₿21' })).toBeTruthy();
    expect(payFromWallet).toHaveBeenCalledWith({ type: 'input', input: SPARK_INVOICE });
  });

  it('pays a paid reply from the wallet when the api issues a sparkInvoice', async () => {
    vi.mocked(payFromWallet).mockResolvedValue(confirmResult(undefined, 1));
    vi.mocked(postMessageInvoice).mockResolvedValue({
      pr: 'lnbc1',
      amountSats: 1,
      sparkInvoice: SPARK_INVOICE,
    });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fillPaidReply('reply', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect(await screen.findByRole('button', { name: 'Send ₿1' })).toBeTruthy();
    expect(postMessageInvoice).toHaveBeenCalledWith('sess', note.id, 1, 'reply', NO_RATE_SHOWN);
    expect(payFromWallet).toHaveBeenCalledWith({ type: 'input', input: SPARK_INVOICE });
  });

  it('pays the compose fee from the wallet when the api issues a sparkInvoice', async () => {
    vi.mocked(payFromWallet).mockResolvedValue(confirmResult(undefined, 1));
    vi.mocked(postMessageInvoice).mockResolvedValue({
      pr: 'lnbc1',
      amountSats: 1,
      sparkInvoice: SPARK_INVOICE,
    });
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, profileMessage: note }}
        received={[]}
        donated={[]}
      />,
    );
    await expandNote();
    fireEvent.change(screen.getByLabelText('Your reaction'), { target: { value: 'reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect(await screen.findByRole('button', { name: /^Pay ₿\S+ and post/ })).toBeTruthy();
    expect(postMessageInvoice).toHaveBeenCalledWith(
      'sess',
      'fee-note',
      1,
      `inReplyTo:${note.id}\nreply`,
      NO_RATE_SHOWN,
    );
    expect(payFromWallet).toHaveBeenCalledWith({ type: 'input', input: SPARK_INVOICE });
  });
});

describe('MemberProfileScreen public lists', () => {
  it('loads the public list instead of the member route', async () => {
    const loadPublicList = vi.fn().mockResolvedValue([]);
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, postCount: 1 }}
        received={[]}
        donated={[]}
        loadPublicList={loadPublicList}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 post' }));
    await waitFor(() => {
      expect(loadPublicList).toHaveBeenCalledWith('posts');
    });
    expect(fetchMemberPosts).not.toHaveBeenCalled();
  });

  it('shows the feed error when the public list fails', async () => {
    const loadPublicList = vi.fn().mockRejectedValue(new Error('down'));
    renderWithLocale(
      <MemberProfileScreen
        profile={{ ...profile, postCount: 1 }}
        received={[]}
        donated={[]}
        loadPublicList={loadPublicList}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 post' }));
    expect(await screen.findByText('Could not load messages. Please try again.')).toBeTruthy();
  });

  it('shows the feed error when there is no session and no public list', async () => {
    useAuthStore.setState({ session: null, account: null });
    renderWithLocale(
      <MemberProfileScreen profile={{ ...profile, postCount: 1 }} received={[]} donated={[]} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '1 post' }));
    expect(await screen.findByText('Could not load messages. Please try again.')).toBeTruthy();
    expect(fetchMemberPosts).not.toHaveBeenCalled();
  });
});

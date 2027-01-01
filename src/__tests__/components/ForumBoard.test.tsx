import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '@/components/AppShell';
import { PAY_SHEET_HOLD_MS, PAY_SHEET_SUCCESS_MS } from '@/components/PaySheet';
import { MOTION_FOLD_MS, MOTION_SETTLE_EVENT, MOTION_SWAP_FADE_MS } from '@/lib/motion';
import { SCROLL_FOLLOW_ATTR } from '@/lib/reveal-in-scrollport';
import { LocaleProvider } from '@/components/LocaleProvider';
import { ThemeProvider } from '@/components/ThemeProvider';
import {
  ForumBoard,
  type ForumPayInvoice,
  revealPaySheet,
  revealReplyForm,
  type ForumBoardProps,
} from '@/components/ForumBoard';
import { FORUM_MESSAGE_MAX_LENGTH, type ForumMessage, type ForumPlacePin } from '@/lib/api-types';
import { getCatalog } from '@/lib/messages';
import {
  FORUM_COMPOSE_EVENT,
  consumePendingForumCompose,
  consumeSkipIntroduceOverlay,
  requestForumCompose,
  type ForumFeedMode,
} from '@/lib/forum-feed';
import type { ForumPhotoPayload } from '@/lib/forum-photo';
import { formatForumTime } from '@/lib/forum-time';
import type { ForumVideoPayload } from '@/lib/forum-video';
import { useAuthStore } from '@/stores/auth-store';
import { renderWithLocale } from '@/__tests__/render-with-locale';
import { payFromWallet, type WalletSendResult } from '@/lib/wallet/wallet-service';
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

const push = vi.fn();

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    onClick,
    ...rest
  }: {
    href: string;
    children: ReactNode;
    onClick?: (event: { stopPropagation: () => void }) => void;
  }) => (
    <a href={href} onClick={onClick} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('next/navigation', () => ({
  useRouter: (): { push: typeof push; replace: typeof push } => ({ push, replace: push }),
  usePathname: (): string => '/',
  useSearchParams: (): URLSearchParams => new URLSearchParams(),
}));
vi.mock('@/lib/api', () => ({
  fetchPublicMessage: vi.fn().mockResolvedValue(null),
  fetchPublicMessagePhoto: vi.fn().mockRejectedValue(new Error('no photo')),
  fetchExternalAuthorProfile: vi.fn().mockResolvedValue(null),
  setMessagePlace: vi.fn(),
  setMessageShopAccount: vi.fn(),
  markNotificationsReadForMessage: vi.fn().mockResolvedValue({ ok: true, tags: [] }),
  fetchMessagePhoto: vi.fn(),
  fetchShopNoteEdits: vi.fn().mockResolvedValue([]),
}));

import { fetchPublicMessage } from '@/lib/api';
import { fetchMessagePhoto } from '@/lib/api';

const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;

/** Pay slot sentence while the in-app wallet is not configured (no Breez key in unit tests). */
const WALLET_UNAVAILABLE = 'Your 21.gifts wallet is not available here, so this cannot be paid.';

/** Asserts that no pay sheet shows an invoice QR or hands the payment to a wallet app. */
function expectWalletOnly(): void {
  expect(screen.queryByRole('img', { name: /QR/ })).toBeNull();
  expect(screen.queryByRole('button', { name: /wallet app/i })).toBeNull();
}

beforeEach(() => {
  push.mockClear();
  consumePendingForumCompose();
  consumeSkipIntroduceOverlay();
  HTMLElement.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  useAuthStore.getState().clearAuth();
  HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
  vi.mocked(useWalletPay).mockRestore();
});

const SAMPLE: ForumMessage = {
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

const MULTILINE: ForumMessage = {
  id: 'm2',
  name: 'Bob',
  text: 'Line one\nLine two',
  createdAt: '2026-08-28T13:00:00.000Z',
  sats: 21,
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

const FIVE_SATS: ForumMessage = {
  id: 'm5',
  name: 'Ada',
  text: 'Five sats note',
  createdAt: '2026-08-28T14:00:00.000Z',
  sats: 5,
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

const PHOTO: ForumPhotoPayload = {
  contentType: 'image/jpeg',
  data: 'abc',
  previewUrl: 'data:image/jpeg;base64,abc',
};

const PHOTO2: ForumPhotoPayload = {
  contentType: 'image/jpeg',
  data: 'def',
  previewUrl: 'data:image/jpeg;base64,def',
};

const VIDEO: ForumVideoPayload = {
  file: new File([], 'c.mp4'),
  poster: new Blob(),
  previewUrl: 'blob:v',
};

const idleProps: Pick<
  ForumBoardProps,
  | 'payMessageId'
  | 'payDraft'
  | 'payBusy'
  | 'payError'
  | 'payInvoice'
  | 'onPayOpen'
  | 'onPayDraftChange'
  | 'onPaySubmit'
  | 'onPayCancel'
  | 'lawsVisible'
  | 'onDismissLaws'
  | 'photoDrafts'
  | 'onPickFiles'
  | 'onRemovePhoto'
  | 'onClearPhoto'
  | 'photoUrls'
  | 'videoUrls'
  | 'expandedId'
  | 'onToggleExpand'
  | 'replies'
  | 'repliesLoading'
  | 'repliesError'
  | 'onRetryReplies'
  | 'replyDraft'
  | 'onReplyDraftChange'
  | 'onReplyPost'
  | 'replyPosting'
  | 'replyFormError'
  | 'askDraft'
  | 'onAskDraftChange'
  | 'onPlaceDraftChange'
> = {
  payMessageId: null,
  payDraft: '',
  payBusy: false,
  payError: null,
  payInvoice: null,
  onPayOpen: () => undefined,
  onPayDraftChange: () => undefined,
  onPaySubmit: () => undefined,
  onPayCancel: () => undefined,
  lawsVisible: true,
  onDismissLaws: () => undefined,
  photoDrafts: [],
  onPickFiles: () => undefined,
  onRemovePhoto: () => undefined,
  onClearPhoto: () => undefined,
  photoUrls: {},
  videoUrls: {},
  expandedId: null,
  onToggleExpand: () => undefined,
  replies: null,
  repliesLoading: false,
  repliesError: false,
  onRetryReplies: () => undefined,
  replyDraft: '',
  onReplyDraftChange: () => undefined,
  onReplyPost: () => undefined,
  replyPosting: false,
  replyFormError: null,
  askDraft: '',
  onAskDraftChange: () => undefined,
  onPlaceDraftChange: () => undefined,
};

function modeProps(
  mode: ForumFeedMode = 'all',
  onModeChange: (next: ForumFeedMode) => void = () => undefined,
): Pick<ForumBoardProps, 'mode' | 'onModeChange'> {
  return { mode, onModeChange };
}

describe('ForumBoard', () => {
  it('passes stored marks on a note and on a reaction', () => {
    const marks = [{ username: 'bob', accountId: 'acc-bob' }];
    renderWithLocale(
      <ForumBoard
        messages={[
          {
            ...SAMPLE,
            accountId: 'acc-ada',
            mentions: marks,
            text: 'hi @bob',
          },
          {
            ...SAMPLE,
            id: 'm-nostr',
            via: 'nostr',
            accountId: 'acc-ada',
            mentions: marks,
            text: 'nostr @bob',
          },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[
          {
            ...SAMPLE,
            id: 'r1',
            accountId: 'acc-bob',
            mentions: marks,
            text: 'reply @bob',
          },
          {
            ...SAMPLE,
            id: 'r2',
            via: 'nostr',
            accountId: 'acc-bob',
            mentions: marks,
            text: 'nostr reply @bob',
          },
        ]}
        {...modeProps('all')}
      />,
    );
    expect(screen.getAllByRole('button', { name: 'View profile' }).length).toBeGreaterThan(0);
    expect(document.body.textContent).toContain('nostr @bob');
    expect(document.body.textContent).toContain('nostr reply @bob');
  });

  it('collapses a long note behind Show more without toggling replies', () => {
    const onToggleExpand = vi.fn();
    const text = `${'a'.repeat(560)} TAILWORD`;
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, text }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        onToggleExpand={onToggleExpand}
        {...modeProps('all')}
      />,
    );
    const showMore = screen.getByRole('button', { name: 'Show more' });
    expect(showMore).toBeTruthy();
    expect(screen.queryByText(/TAILWORD/)).toBeNull();
    fireEvent.click(showMore);
    expect(onToggleExpand).not.toHaveBeenCalled();
    expect(screen.getByText(/TAILWORD/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('collapses a long reply behind Show more without toggling the parent', () => {
    const onToggleExpand = vi.fn();
    const text = `${'a'.repeat(560)} TAILWORD`;
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        onToggleExpand={onToggleExpand}
        replies={[{ ...SAMPLE, id: 'r1', name: 'Bob', text, sats: 0, payable: false }]}
        {...modeProps('all')}
      />,
    );
    const showMore = screen.getByRole('button', { name: 'Show more' });
    expect(screen.queryByText(/TAILWORD/)).toBeNull();
    fireEvent.click(showMore);
    expect(onToggleExpand).not.toHaveBeenCalled();
    expect(screen.getByText(/TAILWORD/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('links a top-level note to the map and ignores a reply pin', () => {
    renderWithLocale(
      <ForumBoard
        messages={[
          { ...SAMPLE, place: { lat: 14.6, lng: 120.98, label: 'Happyland' } },
          { ...SAMPLE, id: 'm-coords', text: 'Coords', place: { lat: 1, lng: 2, label: null } },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[
          {
            ...SAMPLE,
            id: 'r1',
            parentId: 'm1',
            name: 'Bob',
            text: 'Reply',
            sats: 0,
            payable: false,
            place: { lat: 3, lng: 4, label: 'Stall' },
          },
          {
            ...SAMPLE,
            id: 'r2',
            parentId: 'm1',
            name: 'Cara',
            text: 'Reply two',
            sats: 0,
            payable: false,
            place: { lat: 5, lng: 6, label: null },
          },
        ]}
        {...modeProps('all')}
      />,
    );
    const labeled = screen.getByRole('link', { name: 'Happyland' });
    expect(labeled.getAttribute('href')).toBe('/shops?pin=m1#map');
    fireEvent.click(labeled);
    expect(screen.getByRole('link', { name: '1.00000, 2.00000' }).getAttribute('href')).toBe(
      '/shops?pin=m-coords#map',
    );
    expect(screen.queryByRole('link', { name: 'Stall' })).toBeNull();
    expect(screen.queryByRole('link', { name: '5.00000, 6.00000' })).toBeNull();
  });

  it('keeps a long note full when truncate is off', () => {
    const text = `${'a'.repeat(280)} TAILWORD`;
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, text }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        truncate={false}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByText(/TAILWORD/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('keeps a long reply full when truncate is off', () => {
    const text = `${'a'.repeat(280)} TAILWORD`;
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[{ ...SAMPLE, id: 'r1', name: 'Bob', text, sats: 0, payable: false }]}
        truncate={false}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByText(/TAILWORD/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('mounts the New posts pill only while unseen posts are available', () => {
    const onShowNewPosts = vi.fn();
    const { rerender } = renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByText('New posts')).toBeNull();

    rerender(
      <LocaleProvider locale="en" messages={getCatalog('en')}>
        <ThemeProvider>
          <ForumBoard
            messages={[SAMPLE]}
            error={false}
            loading={false}
            newPostsAvailable
            onShowNewPosts={onShowNewPosts}
            posting={false}
            draft=""
            onDraftChange={() => undefined}
            onPost={() => undefined}
            onRetry={() => undefined}
            formError={null}
            {...idleProps}
            {...modeProps('all')}
          />
        </ThemeProvider>
      </LocaleProvider>,
    );
    const button = screen.getByRole('button', { name: 'New posts' });
    expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    fireEvent.click(button);
    expect(onShowNewPosts).toHaveBeenCalledTimes(1);
  });

  it('mounts the moderator-appointed pill only while the flag is true', () => {
    const onShowModeratorAppointed = vi.fn();
    const { rerender } = renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByRole('button', { name: 'You are a moderator' })).toBeNull();

    rerender(
      <LocaleProvider locale="en" messages={getCatalog('en')}>
        <ThemeProvider>
          <ForumBoard
            messages={[SAMPLE]}
            error={false}
            loading={false}
            moderatorAppointedAvailable
            onShowModeratorAppointed={onShowModeratorAppointed}
            posting={false}
            draft=""
            onDraftChange={() => undefined}
            onPost={() => undefined}
            onRetry={() => undefined}
            formError={null}
            {...idleProps}
            {...modeProps('all')}
          />
        </ThemeProvider>
      </LocaleProvider>,
    );
    const button = screen.getByRole('button', { name: 'You are a moderator' });
    fireEvent.click(button);
    expect(onShowModeratorAppointed).toHaveBeenCalledTimes(1);
  });

  it('stacks the moderator-appointed pill with New posts when both flags are true', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        newPostsAvailable
        onShowNewPosts={() => undefined}
        moderatorAppointedAvailable
        onShowModeratorAppointed={() => undefined}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByRole('button', { name: 'You are a moderator' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'New posts' })).toBeTruthy();
  });

  it('shows the heading, mode selector, attach/send icons, and composer', () => {
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.getByRole('combobox', { name: 'Forum view' })).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Forum view' })).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('Active');
    expect(screen.queryByText('Everyone can read and write.')).toBeNull();
    expect(
      screen.getByText(
        '21.gifts is a donation platform: gifts are free, and nobody pays for a promise.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('Donors are rare — no begging, no drama, no pressure.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Living room rules' }).getAttribute('href')).toBe(
      '/rules',
    );
    expect(screen.getByRole('link', { name: 'Contact' }).getAttribute('href')).toBe('/contact');
    expect(screen.getByRole('button', { name: 'Add a photo or video' })).toBeTruthy();
    expect(screen.queryByText('Add a photo or video')).toBeNull();
    expect(screen.getByLabelText('Your message')).toBeTruthy();
    expect(screen.getByPlaceholderText('Write a message')).toBeTruthy();
    const field = screen.getByLabelText('Your message');
    const button = screen.getByRole('button', { name: /^Post$/ });
    expect(button).toBeTruthy();
    expect(button.textContent?.trim()).toBe('');
    expect(screen.getByLabelText('Add a photo or video').textContent?.trim()).toBe('');
    expect(field.parentElement?.nextElementSibling).toBe(button);
    const photo = screen.getByLabelText('Add a photo or video');
    const place = screen.getByLabelText('Add a place');
    expect(screen.queryByText('Add a place')).toBeNull();
    expect(photo.compareDocumentPosition(place) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(place.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(field.getAttribute('maxLength')).toBeNull();
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeTruthy();
    expect(screen.queryByText('Dismiss')).toBeNull();
  });

  it('omits the place control when the board cannot store a pin', () => {
    const { onPlaceDraftChange, ...withoutPlace } = idleProps;
    expect(onPlaceDraftChange).toBeTypeOf('function');
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...withoutPlace}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByLabelText('Add a place')).toBeNull();
  });

  it('shows live shop guidance under the living-room composer and disables Post', () => {
    const onPlaceDraftChange = vi.fn();
    const onPost = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft="Cafe Luna #21GiftsShop"
        onDraftChange={() => undefined}
        onPost={onPost}
        onRetry={() => undefined}
        formError={null}
        placeDraft={{ lat: 14.6, lng: 120.98, label: 'Cafe Luna' }}
        {...idleProps}
        onPlaceDraftChange={onPlaceDraftChange}
        {...modeProps('active')}
      />,
    );
    const composer = screen.getByLabelText('Your message');
    const composerRow = composer.closest('.flex.items-center');
    const feedback = screen.getByText(
      'Shop notes need the shop name and full address. Post this shop from Shops.',
    );
    const chipText = screen.getByText('Cafe Luna');
    const post = screen.getByRole('button', { name: /^Post$/ });
    expect(composerRow).not.toBeNull();
    expect(chipText.compareDocumentPosition(composerRow!) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(composerRow!.compareDocumentPosition(feedback) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(feedback.getAttribute('role')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(composer.getAttribute('aria-invalid')).toBe('true');
    expect(composer.getAttribute('aria-describedby')).toBe(feedback.id);
    expect(post).toHaveProperty('disabled', true);
    fireEvent.click(post);
    expect(onPost).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Remove place' }));
    expect(onPlaceDraftChange).toHaveBeenCalledWith(null);
  });

  it('focuses the composer after removing its place chip', () => {
    function BoardWithPlace(): ReactElement {
      const [place, setPlace] = useState<ForumPlacePin | null>({
        lat: 14.6,
        lng: 120.98,
        label: 'Cafe Luna',
      });
      return (
        <ForumBoard
          messages={[]}
          error={false}
          loading={false}
          posting={false}
          draft=""
          onDraftChange={() => undefined}
          onPost={() => undefined}
          onRetry={() => undefined}
          formError={null}
          placeDraft={place}
          {...idleProps}
          onPlaceDraftChange={setPlace}
          {...modeProps('active')}
        />
      );
    }

    renderWithLocale(<BoardWithPlace />);
    const composer = screen.getByLabelText('Your message');
    const remove = screen.getByRole('button', { name: 'Remove place' });
    remove.focus();
    fireEvent.click(remove);
    expect(screen.queryByRole('button', { name: 'Remove place' })).toBeNull();
    expect(document.activeElement).toBe(composer);
  });

  it('passes live shop guidance into the Ask text step', () => {
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft="Cafe Luna #21GiftsShop"
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        composeIntent="ask"
        askStep={3}
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    const composer = screen.getByLabelText('Your message');
    const feedback = screen.getByText(
      'Shop notes need the shop name and full address. Post this shop from Shops.',
    );
    expect(composer.getAttribute('aria-invalid')).toBe('true');
    expect(composer.getAttribute('aria-describedby')).toBe(feedback.id);
    expect(screen.getByRole('button', { name: 'Continue' })).toHaveProperty('disabled', true);
  });

  it('shows the shop guard alert on an Ask step without the live hint', () => {
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft="Cafe Luna #21GiftsShop"
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError="shopElsewhere"
        composeIntent="ask"
        askStep={2}
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe(
      'Shop notes need the shop name and full address. Post this shop from Shops.',
    );
  });

  it('shows the composer limit while the draft is still over it', () => {
    const onPost = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft={'a'.repeat(FORUM_MESSAGE_MAX_LENGTH - 13)}
        onDraftChange={() => undefined}
        onPost={onPost}
        onRetry={() => undefined}
        formError={null}
        composerMaxLength={FORUM_MESSAGE_MAX_LENGTH - 14}
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    const field = screen.getByLabelText('Your message');
    expect(field.getAttribute('maxLength')).toBeNull();
    expect(screen.getByRole('alert').textContent).toBe('Keep it to 8000 characters');
    expect((screen.getByRole('button', { name: /^Post$/ }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    expect(onPost).not.toHaveBeenCalled();
  });

  it('hides the composer and mode control when composerHidden', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        composerHidden
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.queryByRole('combobox', { name: 'Forum view' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'All' })).toBeNull();
    expect(document.querySelector('form')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ask for money' })).toBeNull();
  });

  it('shows the Post/Ask pill when the composer is visible', () => {
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.getByRole('button', { name: 'Send a post' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ask for money' })).toBeTruthy();
    expect(screen.queryByText('How much?')).toBeNull();
  });

  it('opens the Ask wizard from the pill', () => {
    const onComposeIntentChange = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        composeIntent="post"
        onComposeIntentChange={onComposeIntentChange}
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Ask for money' }));
    expect(onComposeIntentChange).toHaveBeenCalledWith('ask');
  });

  it('hides Ask for money when allowAsk is false', () => {
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        allowAsk={false}
        composeIntent="ask"
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Ask for money' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send a post' })).toBeNull();
    expect(screen.queryByText('How much?')).toBeNull();
    expect(document.querySelector('form')).not.toBeNull();
  });

  it('shows How much? when composeIntent is ask', () => {
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        composeIntent="ask"
        askStep={1}
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.getByText('How much?')).toBeTruthy();
    expect(screen.getByLabelText('Ask')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Daily' }));
  });

  it('clicks Credit when composeIntent is ask', () => {
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        composeIntent="ask"
        askStep={1}
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.getByText('How much?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Credit' }));
  });

  it('hides the Ask field when composerHidden', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        composerHidden
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.queryByLabelText('Ask')).toBeNull();
  });

  it('omits the mode selector and lists a zero-sat basis note when modeSelector is false', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
        modeSelector={false}
      />,
    );
    expect(screen.getByText('Hello from Ada')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Post' })).toBeTruthy();
    expect(screen.getByLabelText('Your message')).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: 'Forum view' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Forum view' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Active$/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^No gifts yet$/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^All$/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Most popular$/ })).toBeNull();
  });

  it('calls onDismissLaws when the Dismiss button is clicked', () => {
    const onDismissLaws = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps()}
        onDismissLaws={onDismissLaws}
      />,
    );
    const dismiss = screen.getByRole('button', { name: 'Dismiss' });
    expect(dismiss.className.split(' ')).not.toContain('absolute');
    expect(dismiss.parentElement?.className).toBe('absolute right-3 top-3');
    const card = dismiss.closest('[data-laws-card]');
    expect(card?.className).toContain('px-12');
    expect(card?.className).toContain('py-5');
    fireEvent.click(dismiss);
    expect(onDismissLaws).toHaveBeenCalledTimes(1);
  });

  it('hides the laws hint when lawsVisible is false', () => {
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps()}
        lawsVisible={false}
      />,
    );
    expect(screen.getByRole('combobox', { name: 'Forum view' })).toBeTruthy();
    expect(
      screen.queryByText(
        '21.gifts is a donation platform: gifts are free, and nobody pays for a promise.',
      ),
    ).toBeNull();
    expect(screen.queryByRole('link', { name: 'Living room rules' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
  });

  it('keeps the mode selector visible while loading', () => {
    renderWithLocale(
      <ForumBoard
        messages={null}
        error={false}
        loading={true}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.getByRole('combobox', { name: 'Forum view' })).toBeTruthy();
    expect(screen.getByText('Loading…')).toBeTruthy();
  });

  it('shows loading copy when loading and messages are null', () => {
    renderWithLocale(
      <ForumBoard
        messages={null}
        error={false}
        loading={true}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.getByText('Loading…')).toBeTruthy();
  });

  it('shows a fallback loading line when nothing is loaded yet', () => {
    renderWithLocale(
      <ForumBoard
        messages={null}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.getByText('Loading…')).toBeTruthy();
  });

  it('shows an error and retries with the selector still present', () => {
    const onRetry = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={null}
        error={true}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={onRetry}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.getByRole('combobox', { name: 'Forum view' })).toBeTruthy();
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('Could not load messages. Please try again.');
    expect(alert.className).toContain('text-app-danger');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('keeps the list and still shows retry when a load error arrives later', () => {
    const onRetry = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={true}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={onRetry}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByText('Hello from Ada')).toBeTruthy();
    expect(screen.getByText('Could not load messages. Please try again.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('localizes the load error', () => {
    renderWithLocale(
      <ForumBoard
        messages={null}
        error={true}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
      />,
      'de',
    );
    expect(
      screen.getByText('Nachrichten konnten nicht geladen werden. Bitte versuchen Sie es erneut.'),
    ).toBeTruthy();
  });

  it('shows the empty copy, not emptyPaid, when the loaded list is empty', () => {
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
    expect(screen.queryByText('No message has received Bitcoin yet.')).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Forum view' })).toBeTruthy();
  });

  it('hides a zero-sat SAMPLE on Active and shows MULTILINE', () => {
    renderWithLocale(
      <ForumBoard
        messages={[MULTILINE, SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.queryByText('Hello from Ada')).toBeNull();
    expect(
      screen.getByText((content) => content.includes('Line one') && content.includes('Line two')),
    ).toBeTruthy();
  });

  it('shows unpaid moderator notes on Active and hides unpaid verified', () => {
    const unpaidFounder: ForumMessage = {
      ...SAMPLE,
      id: 'm-founder-unpaid',
      name: 'Eve',
      text: 'Unpaid founder welcome note',
      role: 'founder',
    };
    const unpaidModerator: ForumMessage = {
      ...SAMPLE,
      id: 'm-mod-unpaid',
      name: 'Dan',
      text: 'Unpaid moderator welcome note',
      role: 'moderator',
    };
    const unpaidVerified: ForumMessage = {
      ...SAMPLE,
      id: 'm-ver-unpaid',
      name: 'Fay',
      text: 'Unpaid verified welcome note',
      role: 'verified',
    };
    renderWithLocale(
      <ForumBoard
        messages={[unpaidFounder, unpaidModerator, unpaidVerified]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.getByText('Unpaid founder welcome note')).toBeTruthy();
    expect(screen.getByText('Unpaid moderator welcome note')).toBeTruthy();
    expect(screen.queryByText('Unpaid verified welcome note')).toBeNull();
  });

  it('shows emptyPaid when Active hides every loaded row', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.getByText('No message has received Bitcoin yet.')).toBeTruthy();
    expect(screen.queryByText('No messages yet — be the first to write one.')).toBeNull();
  });

  it('shows the specific empty state when no zero-sat notes remain', () => {
    renderWithLocale(
      <ForumBoard
        messages={[MULTILINE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('unpaid')}
      />,
    );
    expect(screen.getByText('Every loaded message has already received Bitcoin.')).toBeTruthy();
    expect(screen.queryByText('No messages yet — be the first to write one.')).toBeNull();
  });

  it('lists both messages on All including zero-sat SAMPLE', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE, MULTILINE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    const list = screen.getByRole('list', { name: 'All messages' });
    expect(list).toBeTruthy();
    expect(screen.getByText('Ada')).toBeTruthy();
    expect(screen.getByText('Hello from Ada')).toBeTruthy();
    expect(screen.getByText('₿0')).toBeTruthy();
    expect(screen.getByText('₿21')).toBeTruthy();
    expect(screen.getByText('₿21').closest('button')?.className).toContain('font-medium');
    expect(screen.queryByText('$0.02')).toBeNull();
    expect(screen.getByText(formatForumTime(SAMPLE.createdAt, 'en'))).toBeTruthy();
    const preWrap = screen.getByText(
      (content) => content.includes('Line one') && content.includes('Line two'),
    );
    expect(preWrap.closest('p')?.className).toContain('whitespace-pre-wrap');
  });

  it('renders newest-first props with newest listitem at the top', () => {
    renderWithLocale(
      <ForumBoard
        messages={[MULTILINE, SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );

    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]!.textContent).toContain('Bob');
    expect(items[0]!.textContent).toContain('Line one');
    expect(items[1]!.textContent).toContain('Ada');
    expect(items[1]!.textContent).toContain('Hello from Ada');
    const composer = screen.getByLabelText('Your message');
    expect(composer.compareDocumentPosition(items[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it('attaches nearEndRef to the eighth visible note from the end', () => {
    const messages = Array.from({ length: 10 }, (_, index) => ({
      ...SAMPLE,
      id: `m${index + 1}`,
      text: `Message ${index + 1}`,
    }));
    const nearEndRef = vi.fn((node: HTMLElement | null): void => {
      void node;
    });
    renderWithLocale(
      <ForumBoard
        messages={messages}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
        nearEndRef={nearEndRef}
      />,
    );

    expect(nearEndRef).toHaveBeenCalledWith(document.querySelector('[data-message-id="m3"]'));
  });

  it('attaches nearEndRef to the empty-feed line when no row is loaded', () => {
    const nearEndRef = vi.fn((node: HTMLElement | null): void => {
      void node;
    });
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
        nearEndRef={nearEndRef}
      />,
    );

    expect(nearEndRef).toHaveBeenCalledWith(
      screen.getByText('No messages yet — be the first to write one.'),
    );
  });

  it('attaches nearEndRef to the first visible note when fewer than eight render', () => {
    const nearEndRef = vi.fn((node: HTMLElement | null): void => {
      void node;
    });
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE, MULTILINE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
        nearEndRef={nearEndRef}
      />,
    );

    expect(nearEndRef).toHaveBeenCalledWith(document.querySelector('[data-message-id="m1"]'));
  });

  it('orders popular by sats descending when input is newest-first', () => {
    renderWithLocale(
      <ForumBoard
        messages={[FIVE_SATS, MULTILINE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('popular')}
      />,
    );
    const items = screen.getAllByRole('listitem');
    expect(items[0]?.textContent).toContain('Line one');
    expect(items[0]?.textContent).toContain('₿21');
    expect(items[1]?.textContent).toContain('Five sats note');
    expect(items[1]?.textContent).toContain('₿5');
  });

  it('does not scroll when messages are empty', () => {
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
      />,
    );

    expect(HTMLElement.prototype.scrollIntoView).not.toHaveBeenCalled();
  });

  it('localizes mode buttons in German', () => {
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
      />,
      'de',
    );
    expect(screen.getByRole('combobox', { name: 'Forum-Ansicht' }).textContent).toContain('Aktiv');
    fireEvent.click(screen.getByRole('combobox', { name: 'Forum-Ansicht' }));
    expect(screen.getByRole('option', { name: 'Aktiv' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Alle' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Beliebteste' })).toBeTruthy();
  });

  it('calls onModeChange when All is clicked', () => {
    const onModeChange = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        mode="active"
        onModeChange={onModeChange}
      />,
    );
    fireEvent.click(screen.getByRole('combobox', { name: 'Forum view' }));
    fireEvent.click(screen.getByRole('option', { name: 'All' }));
    expect(onModeChange).toHaveBeenCalledWith('all');
  });

  it('keeps No gifts yet unbadged by default', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('Active');
    expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).not.toMatch(/\d/);
    fireEvent.click(screen.getByRole('combobox', { name: 'Forum view' }));
    expect(screen.getByRole('option', { name: /^No gifts yet$/ })).toBeTruthy();
  });

  it('keeps No gifts yet unbadged when unpaidNewCount is 0', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
        unpaidNewCount={0}
      />,
    );
    expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).toContain('Active');
    expect(screen.getByRole('combobox', { name: 'Forum view' }).textContent).not.toMatch(/\d/);
    fireEvent.click(screen.getByRole('combobox', { name: 'Forum view' }));
    expect(screen.getByRole('option', { name: /^No gifts yet$/ })).toBeTruthy();
  });

  it('omits the unpaid chip when No gifts yet is selected', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('unpaid')}
        unpaidNewCount={3}
      />,
    );
    const trigger = screen.getByRole('combobox', { name: 'Forum view' });
    expect(trigger.textContent).toContain('No gifts yet');
    expect(trigger.textContent).not.toContain('3');
    fireEvent.click(trigger);
    const unpaid = screen.getByRole('option', { name: /^No gifts yet$/ });
    expect(unpaid.getAttribute('aria-selected')).toBe('true');
    expect(unpaid.textContent).not.toContain('3');
  });

  it('shows a No gifts yet chip when unpaidNewCount is 3 and Active is selected', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
        unpaidNewCount={3}
      />,
    );
    const trigger = screen.getByRole('combobox', { name: 'Forum view' });
    expect(trigger.textContent).toContain('Active');
    expect(trigger.textContent).toContain('3');
    expect(screen.getByText('3')).toBeTruthy();
    fireEvent.click(trigger);
    expect(screen.getByRole('option', { name: 'No gifts yet, 3 new' })).toBeTruthy();
  });

  it('localizes the unpaid new-count chip in German', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
        unpaidNewCount={3}
      />,
      'de',
    );
    expect(screen.getByRole('combobox', { name: 'Forum-Ansicht' }).textContent).toContain('3');
    fireEvent.click(screen.getByRole('combobox', { name: 'Forum-Ansicht' }));
    expect(screen.getByRole('option', { name: 'Noch ohne Geschenk, 3 neu' })).toBeTruthy();
  });

  it('shows ₿1 for a single sat total', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, sats: 1 }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.getByText('₿1')).toBeTruthy();
  });

  it('renders an inline photo and hides an empty text paragraph', () => {
    renderWithLocale(
      <ForumBoard
        messages={[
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
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        photoUrls={{ 'm-photo:0': 'blob:photo' }}
        {...modeProps('all')}
      />,
    );
    expect(document.querySelector('p.whitespace-pre-wrap')).toBeNull();
    expect(screen.getByAltText('Photo from Ada').getAttribute('src')).toBe('blob:photo');
    expect(screen.getByAltText('Photo from Ada').className.split(/\s+/)).toEqual(
      expect.arrayContaining([
        'block',
        'h-auto',
        'max-h-80',
        'w-full',
        'shrink-0',
        'rounded-xl',
        'object-contain',
      ]),
    );
    expect(screen.getByRole('listitem').getAttribute('data-message-id')).toBe('m-photo');
  });

  it('stacks stills in the page scrollport when photoCount is greater than one', () => {
    renderWithLocale(
      <ForumBoard
        messages={[
          {
            id: 'm-gallery',
            name: 'Ada',
            text: '',
            createdAt: '2026-08-28T12:00:00.000Z',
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
          },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        photoUrls={{ 'm-gallery:0': 'blob:g0', 'm-gallery:1': 'blob:g1' }}
        {...modeProps('all')}
      />,
    );
    const photos = screen.getAllByAltText('Photo from Ada');
    expect(photos).toHaveLength(2);
    expect(photos[0]?.getAttribute('data-photo-index')).toBe('0');
    expect(photos[1]?.getAttribute('data-photo-index')).toBe('1');
    const scroller = photos[0]?.parentElement?.parentElement;
    expect(scroller?.contains(photos[1] ?? null)).toBe(true);
    expect(scroller?.getAttribute('data-scroll-x')).toBe('');
    expect(scroller?.className).not.toContain('overflow-');
    expect(photos[0]?.parentElement?.className).toContain('w-[88%]');
    expect((photos[0]?.className ?? '').split(/\s+/)).toEqual(
      expect.arrayContaining(['w-full', 'max-h-80', 'object-contain']),
    );
    expect(screen.getByText('1/2')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Photo 2 of 2' })).toBeTruthy();
    expect(screen.queryByText('Photo 1 of 2')).toBeNull();
    expect(screen.queryByText('Photo 2 of 2')).toBeNull();
  });

  it('renders omitted photoCount as a photo or as text depending on hasPhoto', () => {
    renderWithLocale(
      <ForumBoard
        messages={[
          {
            ...SAMPLE,
            id: 'm-omit-photo',
            hasPhoto: true,
            text: '',
            photoCount: undefined as unknown as number,
          },
          {
            ...SAMPLE,
            id: 'm-omit-none',
            hasPhoto: false,
            photoCount: undefined as unknown as number,
          },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        photoUrls={{ 'm-omit-photo:0': 'blob:photo' }}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByAltText('Photo from Ada').getAttribute('src')).toBe('blob:photo');
    expect(screen.getByText('Hello from Ada')).toBeTruthy();
  });

  it('renders caption text below the photo', () => {
    renderWithLocale(
      <ForumBoard
        messages={[
          {
            id: 'm-photo',
            name: 'Ada',
            text: 'Caption under the photo',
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
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        photoUrls={{ 'm-photo:0': 'blob:photo' }}
        {...modeProps('all')}
      />,
    );
    const img = screen.getByAltText('Photo from Ada');
    const caption = screen.getByText('Caption under the photo');
    expect(img.compareDocumentPosition(caption) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('renders text and an inline photo together', () => {
    renderWithLocale(
      <ForumBoard
        messages={[
          {
            id: 'm-both',
            name: 'Ada',
            text: 'Hello from Ada',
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
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        photoUrls={{ 'm-both:0': 'blob:photo' }}
        {...modeProps('all')}
      />,
    );
    const row = screen.getByRole('listitem');
    expect(row.getAttribute('data-message-id')).toBe('m-both');
    const photo = screen.getByAltText('Photo from Ada');
    const caption = screen.getByText('Hello from Ada');
    expect(photo.getAttribute('src')).toBe('blob:photo');
    expect(photo.compareDocumentPosition(caption) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it('renders a public photo.jpg src without a blob URL', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, id: 'm-photo', hasPhoto: true, photoCount: 1, text: '' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    const img = screen.getByAltText('Photo from Ada');
    expect(img.getAttribute('src')).toBe('/messages/m-photo/photo.jpg');
    expect(img.getAttribute('loading')).toBe('eager');
    expect(img.getAttribute('fetchpriority')).toBe('high');
    expect(img.getAttribute('decoding')).toBe('async');
  });

  it('keeps a data URL composer preview ahead of the public still path', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, id: 'm-photo', hasPhoto: true, photoCount: 1, text: '' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        photoUrls={{ 'm-photo:0': 'data:image/jpeg;base64,abc' }}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByAltText('Photo from Ada').getAttribute('src')).toBe(
      'data:image/jpeg;base64,abc',
    );
  });

  it('keeps a blob photo URL ahead of the public still path', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, id: 'm-photo', hasPhoto: true, photoCount: 1, text: '' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        photoUrls={{ 'm-photo:0': 'blob:photo' }}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByAltText('Photo from Ada').getAttribute('src')).toBe('blob:photo');
  });

  it('renders extra stills as photo/{n}.jpg when photoCount is greater than one', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, id: 'm-gallery', hasPhoto: true, photoCount: 2, text: '' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    const photos = screen.getAllByAltText('Photo from Ada');
    expect(photos[0]?.getAttribute('src')).toBe('/messages/m-gallery/photo.jpg');
    expect(photos[1]?.getAttribute('src')).toBe('/messages/m-gallery/photo/1.jpg');
    expect(photos[0]?.getAttribute('loading')).toBe('eager');
    expect(photos[0]?.getAttribute('fetchpriority')).toBe('high');
    expect(photos[1]?.getAttribute('loading')).toBe('lazy');
    expect(photos[1]?.getAttribute('fetchpriority')).toBe('low');
  });

  it('does not render a public still for a deleted row', () => {
    renderWithLocale(
      <ForumBoard
        messages={[
          {
            ...SAMPLE,
            id: 'm-hidden',
            hasPhoto: true,
            photoCount: 1,
            text: '',
            deletedAt: '2026-08-29T15:00:00.000Z',
          },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByAltText('Photo from Ada')).toBeNull();
  });

  it('keeps a blob still on a deleted row', () => {
    renderWithLocale(
      <ForumBoard
        messages={[
          {
            ...SAMPLE,
            id: 'm-hidden',
            hasPhoto: true,
            photoCount: 1,
            text: '',
            deletedAt: '2026-08-29T15:00:00.000Z',
          },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        photoUrls={{ 'm-hidden:0': 'blob:hidden' }}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByAltText('Photo from Ada').getAttribute('src')).toBe('blob:hidden');
  });

  it('appends ?v= from photoVersions only on that note', () => {
    renderWithLocale(
      <ForumBoard
        messages={[
          { ...SAMPLE, id: 'm-a', hasPhoto: true, photoCount: 1, text: '', sats: 5 },
          { ...SAMPLE, id: 'm-b', name: 'Bob', hasPhoto: true, photoCount: 1, text: '', sats: 5 },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        photoVersions={{ 'm-a': '2', 'm-b': '' }}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByAltText('Photo from Ada').getAttribute('src')).toBe(
      '/messages/m-a/photo.jpg?v=2',
    );
    expect(screen.getByAltText('Photo from Bob').getAttribute('src')).toBe(
      '/messages/m-b/photo.jpg',
    );
  });

  it('uses lazy low priority for the third card still', () => {
    renderWithLocale(
      <ForumBoard
        messages={[
          { ...SAMPLE, id: 'm-0', hasPhoto: true, photoCount: 1, text: 'one', sats: 5 },
          {
            ...SAMPLE,
            id: 'm-1',
            name: 'Bob',
            hasPhoto: true,
            photoCount: 1,
            text: 'two',
            sats: 5,
          },
          {
            ...SAMPLE,
            id: 'm-2',
            name: 'Carol',
            hasPhoto: true,
            photoCount: 1,
            text: 'three',
            sats: 5,
          },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    const third = screen.getByAltText('Photo from Carol');
    expect(third.getAttribute('loading')).toBe('lazy');
    expect(third.getAttribute('fetchpriority')).toBe('low');
  });

  it('does not pass a public still into the shop editor for a deleted row', () => {
    renderWithLocale(
      <ForumBoard
        messages={[
          {
            ...SAMPLE,
            id: 'm-shop',
            text: 'Cafe Luna\n\n#21GiftsShop',
            hasPhoto: true,
            photoCount: 1,
            deletedAt: '2026-08-29T15:00:00.000Z',
            sats: 5,
          },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        shopNoteEdit
        onShopNoteUpdated={() => undefined}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByAltText('Photo from Ada')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit shop note' })).toBeNull();
  });

  it('loads a public shop still through fetchMessagePhoto', async () => {
    useAuthStore.setState({
      session: 'token',
      account: {
        id: 'acc_staff',
        linkingKey: '02abcdef',
        role: 'moderator',
        name: 'Mod',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1_700_000_000,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        setup: null,
        missing: [],
        aboutMe: null,
        aboutMeHasPhoto: false,
      },
    });
    const createObjectURL = URL.createObjectURL;
    const revokeObjectURL = URL.revokeObjectURL;
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn(() => 'blob:loaded'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn(),
    });
    vi.mocked(fetchMessagePhoto).mockResolvedValue(new Blob([Uint8Array.of(1)]));
    try {
      renderWithLocale(
        <ForumBoard
          messages={[
            {
              ...SAMPLE,
              id: 'm-shop',
              text: 'Cafe Luna\n\n#21GiftsShop',
              hasPhoto: true,
              photoCount: 1,
              sats: 5,
            },
          ]}
          error={false}
          loading={false}
          posting={false}
          draft=""
          onDraftChange={() => undefined}
          onPost={() => undefined}
          onRetry={() => undefined}
          formError={null}
          {...idleProps}
          photoUrls={{ 'm-shop:0': '/messages/m-shop/photo.jpg' }}
          shopNoteEdit
          onShopNoteUpdated={() => undefined}
          {...modeProps('all')}
        />,
      );
      expect(screen.getByAltText('Photo from Ada').getAttribute('src')).toBe(
        '/messages/m-shop/photo.jpg',
      );
      fireEvent.click(screen.getByRole('button', { name: 'Edit shop note' }));
      await waitFor(() => {
        expect(fetchMessagePhoto).toHaveBeenCalledTimes(1);
      });
      expect(fetchMessagePhoto).toHaveBeenCalledWith('token', 'm-shop', 0);
    } finally {
      cleanup();
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: createObjectURL,
      });
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: revokeObjectURL,
      });
    }
  });

  it('keeps blob and data stills in the shop editor', async () => {
    useAuthStore.setState({
      session: 'token',
      account: {
        id: 'acc_staff',
        linkingKey: '02abcdef',
        role: 'moderator',
        name: 'Mod',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1_700_000_000,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        setup: null,
        missing: [],
        aboutMe: null,
        aboutMeHasPhoto: false,
      },
    });
    const createObjectURL = URL.createObjectURL;
    const revokeObjectURL = URL.revokeObjectURL;
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn(() => 'blob:copy'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn(),
    });
    const fetchSpy = vi.fn(async (url: string) => {
      if (url === 'blob:kept-0' || url === 'data:image/jpeg;base64,aaa') {
        return {
          ok: true,
          blob: async () => ({
            type: 'image/jpeg',
            arrayBuffer: async () => Uint8Array.of(1).buffer,
          }),
        };
      }
      return {
        ok: false,
        blob: async () => ({ type: '', arrayBuffer: async () => new ArrayBuffer(0) }),
      };
    });
    vi.stubGlobal('fetch', fetchSpy);
    vi.mocked(fetchMessagePhoto).mockClear();
    renderWithLocale(
      <ForumBoard
        messages={[
          {
            ...SAMPLE,
            id: 'm-shop',
            text: 'Cafe Luna\n\n#21GiftsShop',
            hasPhoto: true,
            photoCount: 2,
            sats: 5,
          },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        photoUrls={{ 'm-shop:0': 'blob:kept-0', 'm-shop:1': 'data:image/jpeg;base64,aaa' }}
        shopNoteEdit
        onShopNoteUpdated={() => undefined}
        {...modeProps('all')}
      />,
    );
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Edit shop note' }));
      await waitFor(() => {
        expect(fetchSpy).toHaveBeenCalledWith('blob:kept-0');
        expect(fetchSpy).toHaveBeenCalledWith('data:image/jpeg;base64,aaa');
      });
      expect(fetchMessagePhoto).not.toHaveBeenCalled();
      expect(fetchSpy.mock.calls.some((call) => String(call[0]).includes('/messages/'))).toBe(
        false,
      );
    } finally {
      cleanup();
      vi.unstubAllGlobals();
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: createObjectURL,
      });
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: revokeObjectURL,
      });
    }
  });

  it('removes a still after img error', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, id: 'm-photo', hasPhoto: true, photoCount: 1, text: '' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    fireEvent.error(screen.getByAltText('Photo from Ada'));
    expect(screen.queryByAltText('Photo from Ada')).toBeNull();
  });

  it('shows a new still version after a failed load', () => {
    const { rerender } = renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, id: 'm-photo', hasPhoto: true, photoCount: 1, text: '' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        photoVersions={{ 'm-photo': '1' }}
        {...modeProps('all')}
      />,
    );
    fireEvent.error(screen.getByAltText('Photo from Ada'));
    expect(screen.queryByAltText('Photo from Ada')).toBeNull();
    rerender(
      <ForumBoard
        messages={[{ ...SAMPLE, id: 'm-photo', hasPhoto: true, photoCount: 1, text: '' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        photoVersions={{ 'm-photo': '2' }}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByAltText('Photo from Ada').getAttribute('src')).toBe(
      '/messages/m-photo/photo.jpg?v=2',
    );
  });

  it('omits a dead gallery slide and drops the gallery when none remain', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, id: 'm-gallery', hasPhoto: true, photoCount: 2, text: '' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    const photos = screen.getAllByAltText('Photo from Ada');
    fireEvent.error(photos[1] as HTMLElement);
    expect(screen.getAllByAltText('Photo from Ada')).toHaveLength(1);
    fireEvent.error(screen.getByAltText('Photo from Ada'));
    expect(screen.queryByAltText('Photo from Ada')).toBeNull();
  });

  it('omits Send Bitcoin when payable is false', () => {
    const onPayOpen = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[MULTILINE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        onPayOpen={onPayOpen}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Send Bitcoin' })).toBeNull();
    expect(onPayOpen).not.toHaveBeenCalled();
  });

  it('opens pay when Send Bitcoin is clicked on a payable nested reply', () => {
    const onPayOpen = vi.fn();
    const onToggleExpand = vi.fn();
    const payableReply: ForumMessage = {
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
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[payableReply]}
        onPayOpen={onPayOpen}
        onToggleExpand={onToggleExpand}
        {...modeProps('all')}
      />,
    );
    const replyCard = document.querySelector('[data-reply-id="r-pay"]') as HTMLElement;
    expect(replyCard).not.toBeNull();
    expect(screen.getAllByRole('button', { name: 'Send Bitcoin' })).toHaveLength(1);
    expect(within(replyCard).getByRole('button', { name: 'Send Bitcoin' })).toBeTruthy();
    expect(screen.queryByText('Send Bitcoin')).toBeNull();
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Send Bitcoin' }));
    expect(onPayOpen).toHaveBeenCalledWith('r-pay');
    expect(onToggleExpand).not.toHaveBeenCalled();
    expect(screen.queryByText('Send Bitcoin')).toBeNull();
  });

  it('opens pay when Send Bitcoin is clicked on a payable reply card', () => {
    const onPayOpen = vi.fn();
    const onToggleExpand = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, parentId: 'p1' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        onPayOpen={onPayOpen}
        onToggleExpand={onToggleExpand}
        {...modeProps('all')}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Send Bitcoin' }));
    expect(onPayOpen).toHaveBeenCalledWith('m1');
    expect(onToggleExpand).not.toHaveBeenCalled();
  });

  it("hides the reply amount field on the viewer's own note and keeps it on another note", () => {
    const own: ForumMessage = { ...SAMPLE, accountId: 'acc-ada' };
    const { rerender } = renderWithLocale(
      <ForumBoard
        messages={[own]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[]}
        viewerAccountId="acc-ada"
        {...modeProps('all')}
      />,
    );
    const replyForm = screen.getByLabelText('Your reaction').closest('form')!;
    expect(within(replyForm).getByRole('button', { name: 'Post' })).toBeTruthy();
    expect(document.getElementById('forum-reply-amount')).toBeNull();
    expect(screen.queryByLabelText('Amount')).toBeNull();
    rerender(
      <ForumBoard
        messages={[{ ...own, accountId: 'acc-bob' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[]}
        viewerAccountId="acc-ada"
        {...modeProps('all')}
      />,
    );
    expect(document.getElementById('forum-reply-amount')).not.toBeNull();
  });

  it("shows the reply amount error on the viewer's own note, where the amount field is hidden", () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, accountId: 'acc-ada' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[]}
        viewerAccountId="acc-ada"
        replyFormError="amount"
        {...modeProps('all')}
      />,
    );
    expect(document.getElementById('forum-reply-amount')).toBeNull();
    expect(screen.getByRole('alert').textContent).toBe('Send at least ₿1 with your reaction');
  });

  it("hides Send Bitcoin on the viewer's own payable reply, nested or listed", () => {
    const ownReply: ForumMessage = {
      ...SAMPLE,
      id: 'r-own',
      accountId: 'acc-ada',
      text: 'My own reply',
      parentId: 'p1',
    };
    const foreignReply: ForumMessage = {
      ...ownReply,
      id: 'r-bob',
      accountId: 'acc-bob',
      text: 'Bob reply',
    };
    const { rerender } = renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, accountId: 'acc-bob' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[ownReply, foreignReply]}
        viewerAccountId="acc-ada"
        {...modeProps('all')}
      />,
    );
    const ownCard = document.querySelector('[data-reply-id="r-own"]') as HTMLElement;
    const bobCard = document.querySelector('[data-reply-id="r-bob"]') as HTMLElement;
    expect(within(ownCard).queryByRole('button', { name: 'Send Bitcoin' })).toBeNull();
    expect(within(bobCard).getByRole('button', { name: 'Send Bitcoin' })).toBeTruthy();
    rerender(
      <ForumBoard
        messages={[ownReply]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        viewerAccountId="acc-ada"
        {...modeProps('all')}
      />,
    );
    expect(screen.getByText('My own reply')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Send Bitcoin' })).toBeNull();
  });

  it('shows a photo draft preview and removes it by index', () => {
    const onRemovePhoto = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        photoDrafts={[PHOTO]}
        onRemovePhoto={onRemovePhoto}
        {...modeProps('active')}
      />,
    );
    expect(screen.getByAltText('Selected photo')).toBeTruthy();
    const remove = screen.getByRole('button', { name: 'Remove photo' });
    expect(remove.textContent?.trim()).toBe('');
    fireEvent.click(remove);
    expect(onRemovePhoto).toHaveBeenCalledWith(0);
  });

  it('renders every selected photo draft', () => {
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        photoDrafts={[PHOTO, PHOTO2]}
        {...modeProps('active')}
      />,
    );
    const previews = screen.getAllByAltText('Selected photo');
    expect(previews).toHaveLength(2);
    expect(previews[0]?.getAttribute('src')).toBe(PHOTO.previewUrl);
    expect(previews[1]?.getAttribute('src')).toBe(PHOTO2.previewUrl);
  });

  it('removes a gallery photo draft by index', () => {
    const onRemovePhoto = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        photoDrafts={[PHOTO, PHOTO2]}
        onRemovePhoto={onRemovePhoto}
        {...modeProps('active')}
      />,
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove photo' })[1]!);
    expect(onRemovePhoto).toHaveBeenCalledWith(1);
  });

  it('shows a video draft preview and clear control', () => {
    const onClearPhoto = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        videoDraft={VIDEO}
        onClearPhoto={onClearPhoto}
        {...modeProps('active')}
      />,
    );
    const preview = document.querySelector('form video');
    expect(preview?.getAttribute('src')).toBe('blob:v');
    expect(screen.queryByRole('button', { name: 'Full screen' })).toBeNull();
    expect(preview?.hasAttribute('playsinline')).toBe(true);
    expect(preview?.getAttribute('preload')).toBe('metadata');
    const remove = screen.getByRole('button', { name: 'Remove video' });
    expect(remove.textContent?.trim()).toBe('');
    expect(screen.queryByText('Remove video')).toBeNull();
    fireEvent.click(remove);
    expect(onClearPhoto).toHaveBeenCalledTimes(1);
  });

  it('calls onPickFiles with every chosen file', () => {
    const onPickFiles = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        onPickFiles={onPickFiles}
        {...modeProps('active')}
      />,
    );
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    expect(input.hasAttribute('multiple')).toBe(true);
    const clickSpy = vi.spyOn(input, 'click').mockImplementation(() => undefined);
    fireEvent.click(screen.getByLabelText('Add a photo or video'));
    expect(clickSpy).toHaveBeenCalled();
    const first = new File([new Uint8Array([1])], 'a.jpg', { type: 'image/jpeg' });
    const second = new File([new Uint8Array([2])], 'b.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [first, second] } });
    expect(onPickFiles).toHaveBeenCalledWith([first, second]);
    fireEvent.change(input, { target: { files: [] } });
    expect(onPickFiles).toHaveBeenCalledTimes(1);
    const camera = document.querySelector('input[type="file"][capture]') as HTMLInputElement;
    expect(camera.getAttribute('capture')).toBe('environment');
    expect(camera.getAttribute('accept')).toBe('image/*');
    const cameraClick = vi.spyOn(camera, 'click').mockImplementation(() => undefined);
    fireEvent.click(screen.getByRole('button', { name: 'Take a photo' }));
    expect(cameraClick).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Take a photo')).toBeNull();
    const cameraButton = screen.getByRole('button', { name: 'Take a photo' });
    const attachButton = screen.getByRole('button', { name: 'Add a photo or video' });
    const placeButton = screen.getByRole('button', { name: 'Add a place' });
    expect(
      cameraButton.compareDocumentPosition(attachButton) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      attachButton.compareDocumentPosition(placeButton) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const shot = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'image.jpg', {
      type: 'image/jpeg',
    });
    fireEvent.change(camera, { target: { files: [shot] } });
    expect(onPickFiles).toHaveBeenLastCalledWith([shot]);
  });

  it('renders the amount sheet and submits pay', async () => {
    const onPaySubmit = vi.fn().mockResolvedValue({
      messageId: 'm1',
      pr: 'lnbc21n1example',
      amountSats: 21,
    });
    const onPayDraftChange = vi.fn();
    const onPayCancel = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, parentId: 'p1' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        payMessageId="m1"
        payDraft="21"
        onPayDraftChange={onPayDraftChange}
        onPaySubmit={onPaySubmit}
        onPayCancel={onPayCancel}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByLabelText('Amount')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '42' } });
    expect(onPayDraftChange).toHaveBeenCalledWith('42');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(onPaySubmit).toHaveBeenCalledTimes(1);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByText('Back')).toBeNull();
    expect(onPayCancel).toHaveBeenCalledTimes(1);
  });

  it('shows a composer pay sheet when the invoice target is not a listed card', () => {
    renderWithLocale(
      <ForumBoard
        messages={null}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
        payMessageId="fee-note"
        payInvoice={{ messageId: 'fee-note', pr: 'lnbc1', amountSats: 1 }}
        replies={[{ ...SAMPLE, id: 'r1' }]}
      />,
    );
    expect(screen.getByText(WALLET_UNAVAILABLE)).toBeTruthy();
    expectWalletOnly();
  });

  it('shows a composer pay sheet when the fee note is hidden on Active', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, id: 'fee-note', sats: 0 }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
        payMessageId="fee-note"
        payInvoice={{ messageId: 'fee-note', pr: 'lnbc1', amountSats: 1 }}
      />,
    );
    expect(screen.getByText(WALLET_UNAVAILABLE)).toBeTruthy();
    expectWalletOnly();
  });

  it('keeps the composer pay sheet when payHost is composer and the fee note is listed', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, id: 'fee-note', sats: 1, name: '21.gifts' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
        payMessageId="fee-note"
        payHost="composer"
        payInvoice={{ messageId: 'fee-note', pr: 'lnbc1', amountSats: 1 }}
      />,
    );
    expect(screen.getByText(WALLET_UNAVAILABLE)).toBeTruthy();
    expect(document.querySelector('[data-message-id="fee-note"]')).not.toBeNull();
  });

  it('does not duplicate the composer pay sheet when the target is a loaded reply', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
        payMessageId="r1"
        payInvoice={{ messageId: 'r1', pr: 'lnbc1', amountSats: 1 }}
        replies={[{ ...SAMPLE, id: 'r1', parentId: SAMPLE.id }]}
      />,
    );
    expect(screen.queryByText(WALLET_UNAVAILABLE)).toBeNull();
  });

  it('labels the amount CTA Continue in English and Weiter in German', () => {
    const { unmount } = renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, parentId: 'p1' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        payMessageId="m1"
        payDraft="21"
        {...modeProps('all')}
      />,
    );
    expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Pay' })).toBeNull();
    unmount();
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, parentId: 'p1' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        payMessageId="m1"
        payDraft="21"
        {...modeProps('all')}
      />,
      'de',
    );
    expect(screen.getByRole('button', { name: 'Weiter' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Bezahlen' })).toBeNull();
  });

  it('shows a live CHF equivalent on the German pay sheet without a picker', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, parentId: 'p1' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        payMessageId="m1"
        payDraft="21"
        rateDay={{
          sats: 100_000_000,
          usd: '100000.00',
          chf: '80000.00',
          eur: '90000.00',
          php: '5600000.00',
        }}
        {...modeProps('all')}
      />,
      'de',
    );
    expect(screen.queryByRole('group', { name: 'Fiatwährung' })).toBeNull();
    expect(screen.getAllByText('CHF 0.02').length).toBeGreaterThan(0);
  });

  it('keeps ₿-only when the preferred fiat has no rate', () => {
    renderWithLocale(
      <ForumBoard
        messages={[FIVE_SATS]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        rateDay={{
          sats: 100_000_000,
          usd: '100000.00',
          chf: null,
          eur: '90000.00',
          php: '5600000.00',
        }}
        {...modeProps('all')}
      />,
      'de',
    );
    expect(screen.getByText('₿5')).toBeTruthy();
    expect(screen.queryByText('—')).toBeNull();
    expect(screen.queryByText(/CHF/)).toBeNull();
  });

  it('shows pay amount error', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, parentId: 'p1' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        payMessageId="m1"
        payError="amount"
        {...modeProps('all')}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe('Enter a whole number greater than zero');
  });

  it('shows pay request error', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, parentId: 'p1' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        payMessageId="m1"
        payError="request"
        {...modeProps('all')}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe('Could not start the Bitcoin payment');
  });

  it('shows pay rate-limit error', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, parentId: 'p1' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        payMessageId="m1"
        payError="rateLimit"
        {...modeProps('all')}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe(
      'Too many payments. Please wait a moment and try again.',
    );
  });

  it('shows pay deleted error', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, parentId: 'p1' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        payMessageId="m1"
        payError="deleted"
        {...modeProps('all')}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe('This note was deleted.');
  });

  it('shows the author-wallet alert in the reply composer when replyFormError is authorWallet', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[]}
        replyFormError="authorWallet"
        {...modeProps('all')}
      />,
    );
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe("The author's wallet cannot receive this Bitcoin payment");
    expect(alert.closest('form')).toBe(screen.getByLabelText('Your reaction').closest('form'));
  });

  it('shows pay author-wallet error', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, parentId: 'p1' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        payMessageId="m1"
        payError="authorWallet"
        {...modeProps('all')}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe(
      "The author's wallet cannot receive this Bitcoin payment",
    );
  });

  it('shows the wallet slot without an invoice QR or wallet-app button', () => {
    const onPayCancel = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, parentId: 'p1' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        payMessageId="m1"
        payInvoice={{ messageId: 'm1', pr: 'lnbc21n1example', amountSats: 21 }}
        onPayCancel={onPayCancel}
        {...modeProps('all')}
      />,
    );
    const sheet = screen.getByRole('dialog', { name: 'Send to Ada' });
    expect(sheet.getAttribute('data-pay-sheet')).toBe('pay');
    expect(within(sheet).getByRole('heading', { level: 2 }).textContent).toBe('Send to Ada');
    expect(within(sheet).getByText('₿21')).toBeTruthy();
    expect(within(sheet).getByRole('status').textContent).toBe(WALLET_UNAVAILABLE);
    expectWalletOnly();
    expect(sheet.querySelector('img')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(screen.queryByText('Back')).toBeNull();
    expect(screen.queryByText('Waiting for payment…')).toBeNull();
    // The amount form stays behind the sheet, with its own Close in the corner.
    const form = document.querySelector('form[data-pay-amount]');
    expect(form).not.toBeNull();
    const formClose = within(form as HTMLElement).getByRole('button', { name: 'Close' });
    expect(formClose.parentElement?.className).toContain('absolute');
    expect(formClose.parentElement?.className).toContain('left-3');
    expect(formClose.parentElement?.className).toContain('top-3');
    const close = within(sheet).getByRole('button', { name: 'Close' });
    fireEvent.click(close);
    expect(onPayCancel).toHaveBeenCalledTimes(1);
  });

  it('shows a fiat equivalent on the pay confirm line', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, parentId: 'p1' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        payMessageId="m1"
        payInvoice={{ messageId: 'm1', pr: 'lnbc21n1example', amountSats: 21 }}
        rateDay={{
          sats: 100_000_000,
          usd: '100000.00',
          chf: '80000.00',
          eur: '90000.00',
          php: '5600000.00',
        }}
        {...modeProps('all')}
      />,
    );
    const sheet = screen.getByRole('dialog', { name: 'Send to Ada' });
    expect(within(sheet).getByText('₿21')).toBeTruthy();
    // The fiat sits on its own line under the amount, without a separator.
    expect(within(sheet).getByText('$0.02').tagName).toBe('P');
    expect(within(sheet).queryByText(/·/)).toBeNull();
    expect(screen.getByText(WALLET_UNAVAILABLE)).toBeTruthy();
  });

  it('shows the invoice amount when payDraft is empty', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, parentId: 'p1' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        payMessageId="m1"
        payDraft=""
        payInvoice={{ messageId: 'm1', pr: 'lnbc21n1example', amountSats: 42 }}
        rateDay={{
          sats: 100_000_000,
          usd: '100000.00',
          chf: '80000.00',
          eur: '90000.00',
          php: '5600000.00',
        }}
        {...modeProps('all')}
      />,
    );
    const sheet = screen.getByRole('dialog', { name: 'Send to Ada' });
    expect(within(sheet).getByText('₿42')).toBeTruthy();
    expect(within(sheet).getByText('$0.04')).toBeTruthy();
    expect(screen.queryByText('$0.02')).toBeNull();
  });

  it('keeps the amount form behind the sheet, disabled, once the invoice is minted', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, parentId: 'p1' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        payMessageId="m1"
        payInvoice={{ messageId: 'm1', pr: 'lnbc21n1example', amountSats: 21 }}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByText('Waiting for payment…')).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Send to Ada' })).toBeTruthy();
    expect(screen.getByText(WALLET_UNAVAILABLE)).toBeTruthy();
    const form = document.querySelector('form[data-pay-amount]') as HTMLElement;
    expect(form).not.toBeNull();
    expect((within(form).getByRole('textbox') as HTMLInputElement).disabled).toBe(true);
    expect(
      (within(form).getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('names the author of a reply in the title of its pay sheet', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[{ ...SAMPLE, id: 'r1', parentId: SAMPLE.id, name: 'Bob', text: 'Hi' }]}
        payMessageId="r1"
        payInvoice={{ messageId: 'r1', pr: 'lnbc1', amountSats: 5 }}
        {...modeProps('all')}
      />,
    );
    const sheet = screen.getByRole('dialog', { name: 'Send to Bob' });
    expect(within(sheet).getByText('₿5')).toBeTruthy();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });

  it('shows the success step when the payment closes the card sheet, then unmounts after the hold', () => {
    vi.useFakeTimers();
    try {
      vi.mocked(useWalletPay).mockReturnValue(sentWalletPay());
      const board = (open: boolean): ReactElement => (
        <ForumBoard
          messages={[{ ...SAMPLE, parentId: 'p1' }]}
          error={false}
          loading={false}
          posting={false}
          draft=""
          onDraftChange={() => undefined}
          onPost={() => undefined}
          onRetry={() => undefined}
          formError={null}
          {...idleProps}
          {...(open
            ? {
                payMessageId: 'm1',
                payInvoice: { messageId: 'm1', pr: 'lnbc21n1example', amountSats: 21 },
              }
            : {})}
          {...modeProps('all')}
        />
      );
      const view = renderWithLocale(board(true));
      expect(screen.getByRole('dialog').getAttribute('data-pay-sheet')).toBe('pay');
      // The host's poll saw the payment and closed the slot: the sheet says so for a moment.
      view.rerender(board(false));
      const sheet = screen.getByRole('dialog');
      expect(sheet.getAttribute('data-pay-sheet')).toBe('success');
      // The pay step fades out while the success step fades in.
      act(() => {
        vi.advanceTimersByTime(MOTION_SWAP_FADE_MS);
      });
      expect(within(sheet).getByRole('status').textContent).toContain('Sent to Ada');
      expect(within(sheet).getByText('₿21')).toBeTruthy();
      expect(within(sheet).queryByText(WALLET_UNAVAILABLE)).toBeNull();
      // The closed amount form stays mounted, inert, for the hold.
      expect(document.querySelector('form[data-pay-amount]')?.closest('[inert]')).not.toBeNull();
      act(() => {
        vi.advanceTimersByTime(PAY_SHEET_HOLD_MS - MOTION_SWAP_FADE_MS - 1);
      });
      expect(screen.queryByRole('dialog')).not.toBeNull();
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(document.querySelector('form[data-pay-amount]')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('disables the amount field and Continue while pay is busy', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, parentId: 'p1' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        payMessageId="m1"
        payDraft="21"
        payBusy
        {...modeProps('all')}
      />,
    );
    expect((screen.getByLabelText('Amount') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it('shows German invoice sheet labels', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, parentId: 'p1' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        payMessageId="m1"
        payInvoice={{ messageId: 'm1', pr: 'lnbc21n1example', amountSats: 21 }}
        {...modeProps('all')}
      />,
      'de',
    );
    // The laws hint's dismiss reads Schließen too, so look inside the pay sheet.
    const sheet = document.querySelector('[data-pay-sheet]') as HTMLElement;
    expect(within(sheet).getByRole('button', { name: 'Schließen' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Zurück' })).toBeNull();
    expect(screen.queryByText('Zurück')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe(
      'Ihre 21.gifts-Wallet ist hier nicht verfügbar, darum kann dies nicht bezahlt werden.',
    );
    expect(screen.queryByRole('img', { name: /QR/ })).toBeNull();
  });

  it('shows formError empty alert', () => {
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError="empty"
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe('Enter a message or add a photo or video');
  });

  it('shows formError tooLong alert', () => {
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError="tooLong"
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe('Keep it to 8000 characters');
  });

  it('shows formError request alert', () => {
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError="request"
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe('Could not post your message');
  });

  it('shows formError rateLimit alert', () => {
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError="rateLimit"
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe(
      'Too many messages. Please wait a moment and try again.',
    );
  });

  it('shows formError unsupported alert', () => {
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError="unsupported"
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe(
      'Use a JPEG, PNG, or WebP photo, or an MP4, WebM, or MOV video',
    );
  });

  it('shows formError tooLarge alert', () => {
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError="tooLarge"
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe(
      'Keep photos under 1 MB and videos under 32 MB',
    );
  });

  it('shows formError tooMany alert', () => {
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError="tooMany"
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe('You can add up to 10 photos');
  });

  it('shows tooMany photo feedback inside the shop composer', () => {
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError="tooMany"
        shopComposer
        shopUsername=""
        onShopUsernameChange={() => undefined}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add a shop' }));
    expect(screen.getByText('You can add up to 10 photos')).toBeTruthy();
  });

  it('shows format-or-size feedback inside the shop composer', () => {
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError="formatOrSize"
        shopComposer
        shopUsername=""
        onShopUsernameChange={() => undefined}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add a shop' }));
    expect(screen.getByRole('alert').textContent).toBe(
      'Use a JPEG, PNG, or WebP photo under 1 MB, or an MP4, WebM, or MOV video under 32 MB.',
    );
  });

  it('shows empty and too-long alerts for the shop composer and after blur', () => {
    const view = renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError="empty"
        shopComposer
        shopUsername=""
        onShopUsernameChange={() => undefined}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe('Enter a message or add a photo or video');
    view.rerender(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft={'a'.repeat(FORUM_MESSAGE_MAX_LENGTH + 1)}
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError="tooLong"
        shopComposer
        shopUsername=""
        onShopUsernameChange={() => undefined}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe('Keep it to 8000 characters');
    view.rerender(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.blur(screen.getByLabelText('Your message'));
    expect(screen.getByRole('alert').textContent).toBe('Enter a message or add a photo or video');
  });

  it('shows formError ask alert', () => {
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError="ask"
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe('Enter a whole number to ask for.');
  });

  it.each([
    [
      'shopDescription',
      'The shop text must be 20 to 1000 characters and longer than the shop name.',
    ],
  ] as const)('shows formError %s alert', (formError, copy) => {
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={formError}
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe(copy);
  });

  it.each([
    'shopElsewhere',
    'shopName',
    'shopNameAddress',
    'shopNameLong',
    'shopNameControls',
    'shopAddress',
    'placeAddress',
  ] as const)('points formError %s to Shops outside the shop composer', (formError) => {
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={formError}
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe(
      'Shop notes need the shop name and full address. Post this shop from Shops.',
    );
  });

  it('shows a shop address on a labeled pin', () => {
    renderWithLocale(
      <ForumBoard
        messages={[
          {
            ...SAMPLE,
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
          },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(
      screen
        .getByRole('link', {
          name: "Kiki's Bakery · Bahnhofstrasse 12, 8001 Zürich, Switzerland",
        })
        .getAttribute('href'),
    ).toBe('/shops?pin=m1#map');
  });

  it('renders ForumGoalBar 110% on a top-level note with a goal', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, sats: 23100, goalSats: 21000 }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByText('Ask')).toBeTruthy();
    expect(screen.getByText("₿21'000")).toBeTruthy();
    expect(screen.getByText('110%')).toBeTruthy();
    expect(screen.queryByText('$21.00')).toBeNull();
  });

  it('does not render ForumGoalBar on a reply with goalSats', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, parentId: 'm1', sats: 23100, goalSats: 21000 }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByText('110%')).toBeNull();
  });

  it('stays quiet when the draft is cleared while a post is still in flight', () => {
    const board = (posting: boolean, draft: string) => (
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={posting}
        draft={draft}
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
      />
    );
    const view = renderWithLocale(board(true, 'Hi'));
    fireEvent.blur(screen.getByLabelText('Your message'));
    expect(screen.queryByText('Enter a message or add a photo or video')).toBeNull();
    view.rerender(board(true, ''));
    expect(screen.queryByText('Enter a message or add a photo or video')).toBeNull();
    view.rerender(board(false, ''));
    expect(screen.queryByText('Enter a message or add a photo or video')).toBeNull();
  });

  it('keeps the empty message when the person deletes the draft', () => {
    const board = (draft: string) => (
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft={draft}
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
      />
    );
    const view = renderWithLocale(board('Hi'));
    fireEvent.blur(screen.getByLabelText('Your message'));
    view.rerender(board(''));
    expect(screen.getByRole('alert').textContent).toBe('Enter a message or add a photo or video');
  });

  it('disables submit and shows a spinner while posting', () => {
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={true}
        draft="Hi"
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    const button = screen.getByRole('button', { name: /^Post$/ }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.querySelector('.animate-spin')).toBeTruthy();
  });

  it('calls onDraftChange when typing and onPost on submit', () => {
    const onDraftChange = vi.fn();
    const onPost = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={onDraftChange}
        onPost={onPost}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hi' } });
    expect(onDraftChange).toHaveBeenCalledWith('Hi');
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    expect(onPost).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert').textContent).toBe('Enter a message or add a photo or video');
  });

  it('calls onPost when the draft already has text', () => {
    const onPost = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft="Hi"
        onDraftChange={() => undefined}
        onPost={onPost}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /^Post$/ }));
    expect(onPost).toHaveBeenCalledTimes(1);
  });

  it('does not show a role tag for basis', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Founder' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Moderator' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Verified' })).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('shows Founder, Moderator, Director, Fond, Software Developer, Initiator, and Verified tags', () => {
    renderWithLocale(
      <ForumBoard
        messages={[
          { ...SAMPLE, id: 'm-founder', role: 'founder' },
          { ...SAMPLE, id: 'm-mod', name: 'Bob', role: 'moderator' },
          { ...SAMPLE, id: 'm-dir', name: 'Dora', role: 'director' },
          { ...SAMPLE, id: 'm-fond', name: 'Fiona', role: 'fond' },
          { ...SAMPLE, id: 'm-dev', name: 'Dev', role: 'software_developer' },
          { ...SAMPLE, id: 'm-init', name: 'Ivy', role: 'initiator' },
          { ...SAMPLE, id: 'm-ver', name: 'Carol', role: 'verified' },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByRole('button', { name: 'Founder' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Moderator' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Director' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Fond' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Software Developer' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Initiator' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Verified' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Director' }));
    expect(screen.getByRole('status').textContent).toBe(
      'This person is a member of the closed Moderators group, not a moderator.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Director' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fond' }));
    expect(screen.getByRole('status').textContent).toBe(
      'This account pays the daily gifts from the 21.gifts fund.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Fond' }));
    fireEvent.click(screen.getByRole('button', { name: 'Initiator' }));
    expect(screen.getByRole('status').textContent).toBe('This person was named an initiator.');
  });

  it('shows one Software Developer tag with hint on a note', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, role: 'software_developer' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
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

  it('omits the Software Developer tag for a basis note', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByText('Software Developer')).toBeNull();
  });

  it('shows one Software Developer tag with hint on a reply', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, replyCount: 1 }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[
          {
            ...SAMPLE,
            id: 'r-dev',
            name: 'Bob',
            replyCount: 0,
            role: 'software_developer',
          },
        ]}
        {...modeProps('all')}
      />,
    );
    const tag = screen.getByRole('button', { name: 'Software Developer' });
    expect(screen.getAllByText('Software Developer')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Verified' })).toBeNull();
    fireEvent.click(tag);
    expect(
      screen.getByText('This person builds 21.gifts and moderates the living room.'),
    ).toBeTruthy();
  });

  it('shows one Software Developer tag and no Verified or External badge on a nostr note', () => {
    renderWithLocale(
      <ForumBoard
        messages={[
          {
            ...SAMPLE,
            via: 'nostr',
            role: 'software_developer',
            payable: false,
          },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(screen.getAllByText('Software Developer')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Verified' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'External' })).toBeNull();
  });

  it('shows Founder, Moderator, and Verified tags on replies', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, replyCount: 3 }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[
          { ...SAMPLE, id: 'r-founder', name: 'Ada', role: 'founder', replyCount: 0 },
          { ...SAMPLE, id: 'r-mod', name: 'Bob', role: 'moderator', replyCount: 0 },
          { ...SAMPLE, id: 'r-ver', name: 'Carol', role: 'verified', replyCount: 0 },
        ]}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByRole('button', { name: 'Founder' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Moderator' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Verified' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Founder' }));
    expect(screen.getByRole('status').textContent).toContain('founded 21.gifts');
    fireEvent.click(screen.getByRole('button', { name: 'Founder' }));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('explains a loan and a donation from the tag beside the name', () => {
    const onToggleExpand = vi.fn();
    const { rerender } = renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, goalSats: 21000, goalRepayable: true, text: 'Train ticket' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        onToggleExpand={onToggleExpand}
        {...modeProps('all')}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Loan' }));
    expect(onToggleExpand).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toContain('paid back');
    rerender(
      <ForumBoard
        messages={[{ ...SAMPLE, goalSats: 21000, text: 'Train ticket' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        onToggleExpand={onToggleExpand}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Loan' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Donation' }));
    expect(screen.getByRole('status').textContent).toContain('not paid back');
  });

  it("shows funded and collecting repayment links only for the viewer's own live credit", () => {
    const collecting = {
      ...SAMPLE,
      accountId: 'acc-ada',
      sats: 21000,
      goalSats: 21000,
      goalRepayable: true as const,
    };
    const funded = { ...collecting, goalFundedAt: '2026-10-03T10:00:00.000Z' };
    const onToggleExpand = vi.fn();
    const board = (message: ForumMessage, showRepayLink = true) => (
      <ForumBoard
        messages={[message]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        viewerAccountId="acc-ada"
        repayLink={showRepayLink}
        onToggleExpand={onToggleExpand}
        {...modeProps('all')}
      />
    );
    const { rerender } = renderWithLocale(board(funded));
    const link = screen.getByRole('link', { name: 'Repay your loan' });
    expect(link.getAttribute('href')).toBe('/loans/repay');
    fireEvent.click(link);
    expect(onToggleExpand).not.toHaveBeenCalled();

    rerender(board(funded, false));
    expect(screen.queryByRole('link', { name: 'Repay your loan' })).toBeNull();
    rerender(board({ ...funded, accountId: 'acc-bob' }));
    expect(screen.queryByRole('link', { name: 'Repay your loan' })).toBeNull();
    // Without the api's funding time the loan collects, whatever its amounts.
    rerender(board(collecting));
    expect(screen.getByRole('link', { name: 'Pay early or end collecting' })).toBeTruthy();
    rerender(board({ ...funded, sats: 20999, goalClosedAt: '2026-10-03T10:00:00.000Z' }));
    expect(screen.getByRole('link', { name: 'Repay your loan' })).toBeTruthy();
    rerender(
      board({ ...funded, sats: 100, goalCurrency: 'CHF', goalAmount: '20', amountChf: '19.40' }),
    );
    expect(screen.getByRole('link', { name: 'Repay your loan' })).toBeTruthy();
    rerender(board({ ...funded, deletedAt: '2026-08-29T15:00:00.000Z' }));
    expect(screen.queryByRole('link', { name: 'Repay your loan' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Pay early or end collecting' })).toBeNull();
  });

  it('shows a #Shop pill on a top-level shop note and hides the raw hashtag', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, text: 'Cafe Luna\n\n#21GiftsShop' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    const shopLink = screen.getByRole('link', { name: '#Shop' });
    expect(shopLink.getAttribute('href')).toBe('/shops');
    expect(screen.getByText('Cafe Luna')).toBeTruthy();
    expect(screen.queryByText('#21GiftsShop')).toBeNull();
  });

  it('does not show a #Shop pill on a living-room note', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByRole('link', { name: '#Shop' })).toBeNull();
  });

  it('does not call onToggleExpand when the #Shop pill is clicked', () => {
    const onToggleExpand = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, text: 'Cafe Luna\n\n#21GiftsShop' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        onToggleExpand={onToggleExpand}
        {...modeProps('all')}
      />,
    );
    fireEvent.click(screen.getByRole('link', { name: '#Shop' }));
    expect(onToggleExpand).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole('link', { name: '#Shop' }), { key: 'Enter' });
    expect(onToggleExpand).not.toHaveBeenCalled();
  });

  it('does not show a #Shop pill on a reply that contains the shop hashtag', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, replyCount: 1 }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[
          {
            ...SAMPLE,
            id: 'r-shop',
            parentId: 'm1',
            name: 'Bob',
            text: 'Cafe Luna\n\n#21GiftsShop',
            replyCount: 0,
          },
        ]}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByRole('link', { name: '#Shop' })).toBeNull();
  });

  it('shows the staff place control on a top-level note when shopPlaceEdit and onShopPlaceUpdated are set', () => {
    useAuthStore.setState({
      session: 'token',
      account: {
        id: 'acc_staff',
        linkingKey: '02abcdef',
        role: 'moderator',
        name: 'Mod',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1_700_000_000,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        setup: null,
        missing: [],
        aboutMe: null,
        aboutMeHasPhoto: false,
      },
    });
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, text: 'Cafe Luna\n\n#21GiftsShop' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        shopPlaceEdit
        onShopPlaceUpdated={() => undefined}
        {...modeProps('all')}
      />,
    );
    const card = document.querySelector('[data-message-id="m1"]') as HTMLElement;
    expect(within(card).getByRole('button', { name: 'Add a place' })).toBeTruthy();
  });

  it('omits the staff place control on a nested reply even when shopPlaceEdit is on', () => {
    useAuthStore.setState({
      session: 'token',
      account: {
        id: 'acc_staff',
        linkingKey: '02abcdef',
        role: 'moderator',
        name: 'Mod',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1_700_000_000,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        setup: null,
        missing: [],
        aboutMe: null,
        aboutMeHasPhoto: false,
      },
    });
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, text: 'Cafe Luna\n\n#21GiftsShop', replyCount: 1 }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        shopPlaceEdit
        onShopPlaceUpdated={() => undefined}
        expandedId="m1"
        replies={[
          {
            ...SAMPLE,
            id: 'r-shop',
            parentId: 'm1',
            name: 'Bob',
            text: 'Cafe Luna\n\n#21GiftsShop',
            replyCount: 0,
          },
        ]}
        {...modeProps('all')}
      />,
    );
    const replyCard = document.querySelector('[data-reply-id="r-shop"]') as HTMLElement;
    expect(within(replyCard).queryByRole('button', { name: 'Add a place' })).toBeNull();
    expect(within(replyCard).queryByRole('button', { name: 'Edit place' })).toBeNull();
  });

  it('omits the staff place button when shopPlaceEdit or onShopPlaceUpdated is missing', () => {
    useAuthStore.setState({
      session: 'token',
      account: {
        id: 'acc_staff',
        linkingKey: '02abcdef',
        role: 'moderator',
        name: 'Mod',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1_700_000_000,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        setup: null,
        missing: [],
        aboutMe: null,
        aboutMeHasPhoto: false,
      },
    });
    const shop = { ...SAMPLE, text: 'Cafe Luna\n\n#21GiftsShop' };
    const view = renderWithLocale(
      <ForumBoard
        messages={[shop]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    const card = (): HTMLElement => document.querySelector('[data-message-id="m1"]') as HTMLElement;
    expect(within(card()).queryByRole('button', { name: 'Add a place' })).toBeNull();
    view.rerender(
      <ForumBoard
        messages={[shop]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        shopPlaceEdit
        {...modeProps('all')}
      />,
    );
    expect(within(card()).queryByRole('button', { name: 'Add a place' })).toBeNull();
    view.rerender(
      <ForumBoard
        messages={[shop]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        onShopPlaceUpdated={() => undefined}
        {...modeProps('all')}
      />,
    );
    expect(within(card()).queryByRole('button', { name: 'Add a place' })).toBeNull();
  });

  it('links a shop account @username to the member profile', () => {
    renderWithLocale(
      <ForumBoard
        messages={[
          {
            ...SAMPLE,
            text: 'Cafe Luna\n\n#21GiftsShop',
            shopAccount: { id: 'acc-luna', username: 'luna', name: 'Luna' },
          },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    const linked = screen.getByRole('link', { name: '@luna' });
    expect(linked.getAttribute('href')).toBe('/members/acc-luna');
  });

  it('shows the staff account control on a top-level note when shopAccountEdit and onShopAccountUpdated are set', () => {
    useAuthStore.setState({
      session: 'token',
      account: {
        id: 'acc_staff',
        linkingKey: '02abcdef',
        role: 'moderator',
        name: 'Mod',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1_700_000_000,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        setup: null,
        missing: [],
        aboutMe: null,
        aboutMeHasPhoto: false,
      },
    });
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, text: 'Cafe Luna\n\n#21GiftsShop' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        shopAccountEdit
        onShopAccountUpdated={() => undefined}
        {...modeProps('all')}
      />,
    );
    const card = document.querySelector('[data-message-id="m1"]') as HTMLElement;
    expect(within(card).getByRole('button', { name: 'Add an account' })).toBeTruthy();
  });

  it('omits the staff account control on a nested reply even when shopAccountEdit is on', () => {
    useAuthStore.setState({
      session: 'token',
      account: {
        id: 'acc_staff',
        linkingKey: '02abcdef',
        role: 'moderator',
        name: 'Mod',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1_700_000_000,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        setup: null,
        missing: [],
        aboutMe: null,
        aboutMeHasPhoto: false,
      },
    });
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, text: 'Cafe Luna\n\n#21GiftsShop', replyCount: 1 }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        shopAccountEdit
        onShopAccountUpdated={() => undefined}
        expandedId="m1"
        replies={[
          {
            ...SAMPLE,
            id: 'r-shop',
            parentId: 'm1',
            name: 'Bob',
            text: 'Cafe Luna\n\n#21GiftsShop',
            replyCount: 0,
          },
        ]}
        {...modeProps('all')}
      />,
    );
    const replyCard = document.querySelector('[data-reply-id="r-shop"]') as HTMLElement;
    expect(within(replyCard).queryByRole('button', { name: 'Add an account' })).toBeNull();
    expect(within(replyCard).queryByRole('button', { name: 'Edit account' })).toBeNull();
  });

  it('omits the staff account button when shopAccountEdit or onShopAccountUpdated is missing', () => {
    useAuthStore.setState({
      session: 'token',
      account: {
        id: 'acc_staff',
        linkingKey: '02abcdef',
        role: 'moderator',
        name: 'Mod',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1_700_000_000,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        setup: null,
        missing: [],
        aboutMe: null,
        aboutMeHasPhoto: false,
      },
    });
    const shop = { ...SAMPLE, text: 'Cafe Luna\n\n#21GiftsShop' };
    const view = renderWithLocale(
      <ForumBoard
        messages={[shop]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    const card = (): HTMLElement => document.querySelector('[data-message-id="m1"]') as HTMLElement;
    expect(within(card()).queryByRole('button', { name: 'Add an account' })).toBeNull();
    view.rerender(
      <ForumBoard
        messages={[shop]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        shopAccountEdit
        {...modeProps('all')}
      />,
    );
    expect(within(card()).queryByRole('button', { name: 'Add an account' })).toBeNull();
    view.rerender(
      <ForumBoard
        messages={[shop]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        onShopAccountUpdated={() => undefined}
        {...modeProps('all')}
      />,
    );
    expect(within(card()).queryByRole('button', { name: 'Add an account' })).toBeNull();
  });

  it('shows shops.empty copy when emptyKey is shops.empty', () => {
    renderWithLocale(
      <ForumBoard
        messages={[]}
        emptyKey="shops.empty"
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.getByText('No shops yet — add the first one.')).toBeTruthy();
  });

  it('shows forum.empty copy when emptyKey is omitted', () => {
    renderWithLocale(
      <ForumBoard
        messages={[]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('active')}
      />,
    );
    expect(screen.getByText('No messages yet — be the first to write one.')).toBeTruthy();
  });

  it('unfurls a quoted public note in a reply and hides the raw URL', async () => {
    const rianaId = '444d655b-73a4-475a-b5fc-f7e36210e82e';
    const replyId = '322f9dea-4a76-5168-91b8-430432e5f90b';
    const quotedId = 'd8cd22dd-d5c4-46a8-82ed-38b4d2f551ec';
    const quotedUrl = `https://21.gifts/messages/${quotedId}`;
    const quoted: ForumMessage = {
      id: quotedId,
      name: 'Cyrill',
      text: 'A Quick Technical Note\n\nThe system responsible for automatic payouts operates on the UTC 00:00 standard. This means a new day always begins at 00:00 UTC. For our friends in the Philippines, that is 08:00 PST.',
      createdAt: '2026-09-16T09:50:23.750Z',
      sats: 43,
      payable: true,
      hasPhoto: false,
      photoCount: 0,
      hasVideo: false,
      videoContentType: null,
      role: 'founder',
      replyCount: 0,
      heartCount: 0,
      hearted: false,
    };
    vi.mocked(fetchPublicMessage).mockImplementation(async (id: string) => {
      if (id.toLowerCase() === 'd8cd22dd-d5c4-46a8-82ed-38b4d2f551ec') {
        return quoted;
      }
      return null;
    });
    renderWithLocale(
      <ForumBoard
        messages={[
          {
            id: rianaId,
            name: 'Riana Rosello',
            text: 'Good morning everyone especially to our sponsor',
            createdAt: '2026-09-16T20:12:43.660Z',
            sats: 21,
            payable: true,
            hasPhoto: false,
            photoCount: 0,
            hasVideo: false,
            videoContentType: null,
            role: 'verified',
            replyCount: 1,
            heartCount: 0,
            hearted: false,
          },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId={rianaId}
        replies={[
          {
            id: replyId,
            parentId: rianaId,
            name: 'Cyrill',
            text: `just for information: ${quotedUrl}`,
            createdAt: '2026-09-16T20:26:17.290Z',
            sats: 21,
            payable: false,
            hasPhoto: false,
            photoCount: 0,
            hasVideo: false,
            videoContentType: null,
            role: 'founder',
            replyCount: 0,
            heartCount: 0,
            hearted: false,
          },
        ]}
        {...modeProps('all')}
      />,
    );
    await waitFor(() => {
      expect(screen.getByText(/A Quick Technical Note/)).toBeTruthy();
    });
    expect(screen.getByText(/just for information:/)).toBeTruthy();
    expect(screen.queryByText(quotedUrl)).toBeNull();
    const quotedLink = document.querySelector(`a[href="/messages/${quotedId}"]`);
    expect(quotedLink?.getAttribute('href')).toBe(`/messages/${quotedId}`);
    fireEvent.click(quotedLink as HTMLAnchorElement);
  });

  it('stops card toggle when a quoted nested post on a top-level note is clicked', async () => {
    const quotedId = 'd8cd22dd-d5c4-46a8-82ed-38b4d2f551ec';
    const quotedUrl = `https://21.gifts/messages/${quotedId}`;
    vi.mocked(fetchPublicMessage).mockImplementation(async (id: string) => {
      if (id.toLowerCase() === quotedId) {
        return {
          id: quotedId,
          name: 'Cyrill',
          text: 'A Quick Technical Note',
          createdAt: '2026-09-16T09:50:23.750Z',
          sats: 43,
          payable: true,
          hasPhoto: false,
          photoCount: 0,
          hasVideo: false,
          videoContentType: null,
          role: 'founder',
          replyCount: 0,
          heartCount: 0,
          hearted: false,
        };
      }
      return null;
    });
    renderWithLocale(
      <ForumBoard
        messages={[
          {
            ...SAMPLE,
            text: `just for information: ${quotedUrl}`,
            sats: 21,
            payable: true,
            role: 'founder',
          },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    await waitFor(() => {
      expect(screen.getByText('A Quick Technical Note')).toBeTruthy();
    });
    fireEvent.click(document.querySelector(`a[href="/messages/${quotedId}"]`) as HTMLAnchorElement);
  });

  it('stops card toggle when nested quoted caption is clicked', async () => {
    const quotedId = 'd8cd22dd-d5c4-46a8-82ed-38b4d2f551ec';
    const quotedUrl = `https://21.gifts/messages/${quotedId}`;
    const onToggleExpand = vi.fn();
    vi.mocked(fetchPublicMessage).mockImplementation(async (id: string) => {
      if (id.toLowerCase() === quotedId) {
        return {
          id: quotedId,
          name: 'Cyrill',
          text: 'A Quick Technical Note',
          createdAt: '2026-09-16T09:50:23.750Z',
          sats: 43,
          payable: true,
          hasPhoto: false,
          photoCount: 0,
          hasVideo: false,
          videoContentType: null,
          role: 'founder',
          replyCount: 0,
          heartCount: 0,
          hearted: false,
        };
      }
      return null;
    });
    renderWithLocale(
      <ForumBoard
        messages={[
          {
            ...SAMPLE,
            text: `just for information: ${quotedUrl}`,
            sats: 21,
            payable: true,
            role: 'founder',
          },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        onToggleExpand={onToggleExpand}
        {...modeProps('all')}
      />,
    );
    await waitFor(() => {
      expect(screen.getByText('A Quick Technical Note')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('A Quick Technical Note'));
    expect(onToggleExpand).not.toHaveBeenCalled();
  });

  it('opens a role hint on click and closes it when the same tag is clicked again', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, role: 'verified' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    const tag = screen.getByRole('button', { name: 'Verified' });
    expect(tag.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(tag);
    expect(tag.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('status').textContent).toBe(
      'A moderator has met this person in real life and confirmed they are real.',
    );
    fireEvent.click(tag);
    expect(tag.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('switches the open role hint when another tag is clicked', () => {
    renderWithLocale(
      <ForumBoard
        messages={[
          { ...SAMPLE, id: 'm-ver', role: 'verified' },
          { ...SAMPLE, id: 'm-mod', name: 'Bob', role: 'moderator' },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Verified' }));
    expect(screen.getByRole('status').textContent).toBe(
      'A moderator has met this person in real life and confirmed they are real.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Moderator' }));
    expect(screen.getByRole('status').textContent).toBe(
      'This person helps keep the living room in order.',
    );
    expect(screen.getByRole('button', { name: 'Verified' }).getAttribute('aria-expanded')).toBe(
      'false',
    );
    expect(screen.getByRole('button', { name: 'Moderator' }).getAttribute('aria-expanded')).toBe(
      'true',
    );
  });

  it('localizes the Founder tag label', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, role: 'founder' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
      'de',
    );
    expect(screen.getByRole('button', { name: 'Gründer' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Gründer' }));
    expect(screen.getByRole('status').textContent).toBe('Diese Person hat 21.gifts gegründet.');
  });

  it('shows an External badge and hint on a top-level note', () => {
    const onToggleExpand = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, via: 'nostr', payable: false }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        onToggleExpand={onToggleExpand}
        {...modeProps('all')}
      />,
    );
    const tag = screen.getByRole('button', { name: 'External' });
    expect(tag.getAttribute('aria-expanded')).toBe('false');
    const author = screen.getByRole('button', { name: 'View profile' });
    expect(author.textContent).toBe('Ada');
    fireEvent.click(tag);
    expect(tag.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('status').textContent).toBe(
      'Wrote from another app, not from a 21.gifts account. Shown here because this person sent bitcoin to a post.',
    );
    fireEvent.click(tag);
    expect(tag.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.click(author);
    expect(push).toHaveBeenCalledWith('/messages/m1/author?name=Ada');
    expect(push.mock.calls.some((call) => String(call[0]).includes('/members/'))).toBe(false);
    expect(onToggleExpand).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('renders a via nostr shop note with the shop pill', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, via: 'nostr', payable: false, text: 'Cafe Luna\n\n#21GiftsShop' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByRole('button', { name: 'External' })).toBeTruthy();
    expect(screen.getByRole('link', { name: '#Shop' })).toBeTruthy();
  });

  it('renders a via note url as plain text and does not unfurl a quoted note', async () => {
    const quotedId = 'd8cd22dd-d5c4-46a8-82ed-38b4d2f551ec';
    const quotedUrl = `https://21.gifts/messages/${quotedId}`;
    vi.mocked(fetchPublicMessage).mockClear();
    renderWithLocale(
      <ForumBoard
        messages={[
          {
            ...SAMPLE,
            via: 'nostr',
            payable: false,
            text: `Greetings! https://example.com/hello ${quotedUrl}`,
          },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByText(`Greetings! https://example.com/hello ${quotedUrl}`)).toBeTruthy();
    expect(screen.queryByRole('link', { name: /example\.com/ })).toBeNull();
    expect(screen.queryByRole('link', { name: quotedUrl })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Open linked note from Cyrill' })).toBeNull();
    expect(fetchPublicMessage).not.toHaveBeenCalled();
  });

  it('keeps a long via note full when truncate is off', () => {
    const text = `${'a'.repeat(280)} https://example.com/hello`;
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, via: 'nostr', payable: false, text }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        truncate={false}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
    expect(screen.queryByRole('link', { name: /example\.com/ })).toBeNull();
  });

  it('shows an External badge and hint on a reply and keeps a url as plain text', () => {
    const onToggleExpand = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        onToggleExpand={onToggleExpand}
        replies={[
          {
            ...SAMPLE,
            id: 'r-nostr-text',
            name: 'Robin',
            via: 'nostr',
            text: 'Greetings! https://example.com/hello',
            sats: 0,
            payable: false,
            replyCount: 0,
          },
        ]}
        {...modeProps('all')}
      />,
    );
    const tag = screen.getByRole('button', { name: 'External' });
    const author = screen.getByRole('button', { name: 'View profile' });
    expect(author.textContent).toBe('Robin');
    expect(screen.getByText('Greetings! https://example.com/hello')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /example\.com/ })).toBeNull();
    fireEvent.click(tag);
    expect(onToggleExpand).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toContain('Wrote from another app');
    fireEvent.click(tag);
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.click(author);
    expect(onToggleExpand).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith('/messages/r-nostr-text/author?name=Robin');
    expect(push.mock.calls.some((call) => String(call[0]).includes('/members/'))).toBe(false);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps a long via reply full when truncate is off', () => {
    const text = `${'a'.repeat(280)} https://example.com/hello`;
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[
          {
            ...SAMPLE,
            id: 'r-nostr-long',
            name: 'Robin',
            via: 'nostr',
            text,
            sats: 0,
            payable: false,
            replyCount: 0,
          },
        ]}
        truncate={false}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
    expect(screen.queryByRole('link', { name: /example\.com/ })).toBeNull();
  });

  it('keeps a via gift-only reply as send ₿ with a via badge', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[
          {
            ...SAMPLE,
            id: 'r-nostr-gift',
            name: 'Robin',
            via: 'nostr',
            text: '',
            sats: 69,
            payable: false,
            replyCount: 0,
          },
        ]}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByRole('button', { name: 'External' })).toBeTruthy();
    expect(screen.getByText('send ₿69')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Verified' })).toBeNull();
  });

  it('localizes the External badge', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, via: 'nostr', payable: false }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
      'de',
    );
    expect(screen.getByRole('button', { name: 'Extern' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Extern' }));
    expect(screen.getByRole('status').textContent).toContain('anderen App');
  });

  it('renders webm video from videoContentType', () => {
    renderWithLocale(
      <ForumBoard
        messages={[
          {
            ...SAMPLE,
            id: 'vid-webm',
            hasVideo: true,
            videoContentType: 'video/webm',
          },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    const video = document.querySelector('ul video');
    expect(video).toBeTruthy();
    expect(video?.getAttribute('src')).toBe('/messages/vid-webm/video.webm');
    expect(video?.hasAttribute('controls')).toBe(false);
    expect(video?.hasAttribute('playsinline')).toBe(true);
    const frame = video?.parentElement;
    if (!(frame instanceof HTMLElement)) {
      throw new Error('missing video frame');
    }
    const requestFullscreen = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(frame, 'requestFullscreen', {
      configurable: true,
      value: requestFullscreen,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
    expect(requestFullscreen).toHaveBeenCalledTimes(1);
    const exitFullscreen = vi.fn().mockResolvedValue(undefined);
    document.exitFullscreen = exitFullscreen;
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => frame,
    });
    act(() => {
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    fireEvent.click(screen.getByRole('button', { name: 'Leave full screen' }));
    expect(exitFullscreen).toHaveBeenCalledTimes(1);
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => null,
    });
    act(() => {
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    const webkitEnterFullscreen = vi.fn();
    Object.defineProperty(frame, 'requestFullscreen', {
      configurable: true,
      value: undefined,
    });
    Object.defineProperty(video, 'webkitEnterFullscreen', {
      configurable: true,
      value: webkitEnterFullscreen,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
    expect(webkitEnterFullscreen).toHaveBeenCalledTimes(1);
    Object.defineProperty(video, 'webkitEnterFullscreen', {
      configurable: true,
      value: undefined,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
    expect(video?.getAttribute('preload')).toBe('metadata');
    const tokens = (video?.className ?? '').split(/\s+/);
    expect(tokens).toEqual(
      expect.arrayContaining([
        'mt-2',
        'mx-auto',
        'block',
        'h-auto',
        'w-auto',
        'max-h-80',
        'max-w-full',
        'rounded-xl',
        'object-contain',
        'shrink-0',
      ]),
    );
    expect(tokens).not.toContain('w-full');
    expect(tokens).not.toContain('bg-black');
  });

  it('hides a feed video when playback fails', () => {
    renderWithLocale(
      <ForumBoard
        messages={[
          {
            ...SAMPLE,
            id: 'vid-dead',
            hasVideo: true,
            videoContentType: 'video/mp4',
            text: 'clip',
          },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    const video = document.querySelector('ul video');
    expect(video).toBeTruthy();
    fireEvent.error(video!);
    expect(document.querySelector('ul video')).toBeNull();
    expect(screen.getByText('clip')).toBeTruthy();
  });

  it('renders quicktime video as .mov', () => {
    renderWithLocale(
      <ForumBoard
        messages={[
          {
            ...SAMPLE,
            id: 'vid-mov',
            hasVideo: true,
            videoContentType: 'video/quicktime',
          },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(document.querySelector('video')?.getAttribute('src')).toBe(
      '/messages/vid-mov/video.mov',
    );
  });

  it('defaults missing videoContentType to .mp4', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, id: 'vid-mp4', hasVideo: true, videoContentType: null }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(document.querySelector('video')?.getAttribute('src')).toBe(
      '/messages/vid-mp4/video.mp4',
    );
  });

  it('prefers a local videoUrls preview over the rewrite path', () => {
    renderWithLocale(
      <ForumBoard
        messages={[
          {
            ...SAMPLE,
            id: 'vid-local',
            hasVideo: true,
            videoContentType: 'video/mp4',
          },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        videoUrls={{ 'vid-local': 'blob:preview' }}
        {...modeProps('all')}
      />,
    );
    expect(document.querySelector('video')?.getAttribute('src')).toBe('blob:preview');
  });

  it('uses the public still as the video poster when both are present', () => {
    renderWithLocale(
      <ForumBoard
        messages={[
          {
            ...SAMPLE,
            id: 'vid-poster',
            hasPhoto: true,
            photoCount: 1,
            hasVideo: true,
            videoContentType: 'video/mp4',
          },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(document.querySelector('video')?.getAttribute('poster')).toBe(
      '/messages/vid-poster/photo.jpg',
    );
  });

  it('uses the photo URL as the video poster when both are present', () => {
    renderWithLocale(
      <ForumBoard
        messages={[
          {
            ...SAMPLE,
            id: 'vid-poster',
            hasPhoto: true,
            photoCount: 1,
            hasVideo: true,
            videoContentType: 'video/mp4',
          },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        photoUrls={{ 'vid-poster:0': 'blob:poster' }}
        {...modeProps('all')}
      />,
    );
    expect(document.querySelector('video')?.getAttribute('poster')).toBe('blob:poster');
  });

  it('shows the replyCount text for zero and non-zero counts', () => {
    const { rerender } = renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByText('0 reactions')).toBeTruthy();

    rerender(
      <LocaleProvider locale="en" messages={getCatalog('en')}>
        <ThemeProvider>
          <ForumBoard
            messages={[{ ...SAMPLE, replyCount: 2 }]}
            error={false}
            loading={false}
            posting={false}
            draft=""
            onDraftChange={() => undefined}
            onPost={() => undefined}
            onRetry={() => undefined}
            formError={null}
            {...idleProps}
            {...modeProps('all')}
          />
        </ThemeProvider>
      </LocaleProvider>,
    );
    expect(screen.getByText('2 reactions')).toBeTruthy();
  });

  it('omits the replyCount text on top-level cards that have a parentId', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, id: 'reply-1', parentId: 'parent-1' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByText('0 reactions')).toBeNull();
  });

  it('keeps pay and copy outside the expand control', () => {
    const payableReply: ForumMessage = {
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
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[payableReply]}
        {...modeProps('all')}
      />,
    );
    const replyCard = document.querySelector('[data-reply-id="r-pay"]') as HTMLElement;
    expect(replyCard).not.toBeNull();
    const gift = within(replyCard).getByRole('button', { name: 'Send Bitcoin' });
    expect(screen.getByRole('button', { name: 'Hide reactions' }).contains(gift)).toBe(false);
    expect(
      screen
        .getByRole('button', { name: 'Hide reactions' })
        .contains(screen.getByRole('button', { name: 'Copy link to this note' })),
    ).toBe(false);
  });

  it('expands via the ₿ amount and reply-count buttons', () => {
    const onToggleExpand = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, sats: 21, replyCount: 2 }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        onToggleExpand={onToggleExpand}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByRole('button', { name: 'Show reactions' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '₿21' }));
    expect(onToggleExpand).toHaveBeenCalledWith('m1');
    onToggleExpand.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '2 reactions' }));
    expect(onToggleExpand).toHaveBeenCalledWith('m1');
    onToggleExpand.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Copy link to this note' }));
    expect(onToggleExpand).not.toHaveBeenCalled();
  });

  it('expands and collapses via the card aria-label, not pay/role/copy', () => {
    const onToggleExpand = vi.fn();
    const payableReply: ForumMessage = {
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
    const { rerender } = renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, role: 'verified' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        onToggleExpand={onToggleExpand}
        {...modeProps('all')}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    expect(onToggleExpand).toHaveBeenCalledWith('m1');
    onToggleExpand.mockClear();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Show reactions' }), { key: 'Enter' });
    expect(onToggleExpand).toHaveBeenCalledWith('m1');
    onToggleExpand.mockClear();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Show reactions' }), { key: ' ' });
    expect(onToggleExpand).toHaveBeenCalledWith('m1');
    onToggleExpand.mockClear();

    expect(screen.queryByRole('button', { name: 'Send Bitcoin' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Verified' }));
    expect(onToggleExpand).not.toHaveBeenCalled();

    expect(screen.queryByText('Copy link to this note')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Copy link to this note' }));
    expect(onToggleExpand).not.toHaveBeenCalled();

    rerender(
      <LocaleProvider locale="en" messages={getCatalog('en')}>
        <ThemeProvider>
          <ForumBoard
            messages={[{ ...SAMPLE, role: 'verified' }]}
            error={false}
            loading={false}
            posting={false}
            draft=""
            onDraftChange={() => undefined}
            onPost={() => undefined}
            onRetry={() => undefined}
            formError={null}
            {...idleProps}
            expandedId="m1"
            replies={[payableReply]}
            onToggleExpand={onToggleExpand}
            {...modeProps('all')}
          />
        </ThemeProvider>
      </LocaleProvider>,
    );
    onToggleExpand.mockClear();
    const replyCard = document.querySelector('[data-reply-id="r-pay"]') as HTMLElement;
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Send Bitcoin' }));
    expect(onToggleExpand).not.toHaveBeenCalled();
  });

  it('does not expand when clicking the video or the photo', () => {
    const onToggleExpand = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[
          {
            ...SAMPLE,
            id: 'vid-click',
            hasVideo: true,
            videoContentType: 'video/mp4',
          },
          {
            ...SAMPLE,
            id: 'img-click',
            name: 'Bob',
            text: '',
            hasPhoto: true,
            photoCount: 1,
          },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        photoUrls={{ 'img-click:0': 'blob:photo' }}
        onToggleExpand={onToggleExpand}
        {...modeProps('all')}
      />,
    );
    fireEvent.click(document.querySelector('video') as HTMLVideoElement);
    expect(onToggleExpand).not.toHaveBeenCalled();
    fireEvent.click(screen.getByAltText('Photo from Bob'));
    expect(onToggleExpand).not.toHaveBeenCalled();
  });

  it('does not expand when clicking gallery chrome on a multi-still note', () => {
    const onToggleExpand = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[
          {
            ...SAMPLE,
            id: 'm-gallery',
            name: 'Ada',
            text: '',
            hasPhoto: true,
            photoCount: 2,
          },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        photoUrls={{ 'm-gallery:0': 'blob:g0', 'm-gallery:1': 'blob:g1' }}
        onToggleExpand={onToggleExpand}
        {...modeProps('all')}
      />,
    );
    fireEvent.click(screen.getAllByAltText('Photo from Ada')[0] as HTMLElement);
    const nextDot = screen.getByRole('button', { name: 'Photo 2 of 2' });
    fireEvent.click(nextDot);
    fireEvent.click(nextDot.parentElement as HTMLElement);
    fireEvent.keyDown(nextDot, { key: ' ' });
    fireEvent.keyDown(nextDot, { key: 'Enter' });
    expect(onToggleExpand).not.toHaveBeenCalled();
  });

  it("does not show Send a private message on other people's notes", () => {
    renderWithLocale(
      <ForumBoard
        messages={[MULTILINE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Send a private message' })).toBeNull();
  });

  it('links author names with accountId to the member profile', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, accountId: 'acc_other' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'View profile' }));
    expect(push).toHaveBeenCalledWith('/members/acc_other');
  });

  it('links reply author names with accountId to the member profile', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, accountId: 'acc_note', replyCount: 1 }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[{ ...SAMPLE, id: 'r1', name: 'Carol', accountId: 'acc_reply', replyCount: 0 }]}
        {...modeProps('all')}
      />,
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'View profile' })[1]!);
    expect(push).toHaveBeenCalledWith('/members/acc_reply');
  });

  it('links author names with accountId to the member profile when readOnly', () => {
    const onToggleExpand = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, accountId: 'acc_other' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        readOnly
        onToggleExpand={onToggleExpand}
        {...modeProps('all')}
      />,
    );
    const author = screen.getByRole('button', { name: 'View profile' });
    fireEvent.click(author);
    expect(push).toHaveBeenCalledWith('/members/acc_other');
    expect(onToggleExpand).not.toHaveBeenCalled();
    fireEvent.keyDown(author, { key: 'Enter' });
    fireEvent.keyDown(author, { key: ' ' });
    expect(onToggleExpand).not.toHaveBeenCalled();
  });

  it('does not expand the card when Enter or Space is pressed on a role pill', () => {
    const onToggleExpand = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, accountId: 'acc_other', role: 'verified' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        readOnly
        onToggleExpand={onToggleExpand}
        {...modeProps('all')}
      />,
    );
    const pill = screen.getByRole('button', { name: 'Verified' });
    fireEvent.keyDown(pill, { key: 'Enter' });
    fireEvent.keyDown(pill, { key: ' ' });
    expect(onToggleExpand).not.toHaveBeenCalled();
  });

  it('links reply author names with accountId to the member profile when readOnly', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, replyCount: 1 }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        readOnly
        expandedId="m1"
        replies={[{ ...SAMPLE, id: 'r1', name: 'Carol', accountId: 'acc_reply', replyCount: 0 }]}
        {...modeProps('all')}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'View profile' }));
    expect(push).toHaveBeenCalledWith('/members/acc_reply');
  });

  it('keeps author names as plain text when readOnly and there is no accountId', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        readOnly
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByRole('button', { name: 'View profile' })).toBeNull();
    expect(screen.getByText('Ada')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'React' })).toBeTruthy();
  });

  it('hides React when the board is read-only and the composer is hidden', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        readOnly
        composerHidden
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByRole('button', { name: 'React' })).toBeNull();
  });

  it('keeps Damus-only names as plain text', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByRole('button', { name: 'View profile' })).toBeNull();
    expect(screen.getByText('Ada')).toBeTruthy();
  });

  it('copies the public note URL and sets data-copied', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Copy link to this note' }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/messages/m1`);
      expect(
        screen.getByRole('button', { name: 'Copy link to this note' }).getAttribute('data-copied'),
      ).toBe('true');
    });
  });

  it('copies a uuid note as an 8-hex short link', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    const noteId = '77e0510d-03a8-4063-8716-75d61178e7f1';
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, id: noteId }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Copy link to this note' }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/l/77e0510d`);
    });
  });

  it('labels the copy control of a reply shown as a feed card and copies its own permalink', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, id: 'r-feed', parentId: 'parent-1' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Copy link to this note' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Copy link to this reply' }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/messages/r-feed`);
      expect(
        screen.getByRole('button', { name: 'Copy link to this reply' }).getAttribute('data-copied'),
      ).toBe('true');
    });
  });

  it("copies a reply's own permalink", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[
          {
            id: 'r-own-link',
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
        ]}
        {...modeProps('all')}
      />,
    );
    const replyCard = document.querySelector('[data-reply-id="r-own-link"]') as HTMLElement;
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Copy link to this reply' }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/messages/r-own-link`);
      expect(
        within(replyCard)
          .getByRole('button', { name: 'Copy link to this reply' })
          .getAttribute('data-copied'),
      ).toBe('true');
    });
    expect(
      screen.getByRole('button', { name: 'Copy link to this note' }).getAttribute('data-copied'),
    ).toBeNull();
    expect(screen.queryByText('Copy link to this reply')).toBeNull();
  });

  it('falls back to execCommand for a reply permalink when the clipboard write rejects', async () => {
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    const originalExecCommand = document.execCommand;
    const execCommand = vi.fn(() => true);
    Object.defineProperty(document, 'execCommand', { configurable: true, value: execCommand });
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      renderWithLocale(
        <ForumBoard
          messages={[SAMPLE]}
          error={false}
          loading={false}
          posting={false}
          draft=""
          onDraftChange={() => undefined}
          onPost={() => undefined}
          onRetry={() => undefined}
          formError={null}
          {...idleProps}
          expandedId="m1"
          replies={[
            {
              id: 'r-fallback',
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
          ]}
          {...modeProps('all')}
        />,
      );
      const replyCard = document.querySelector('[data-reply-id="r-fallback"]') as HTMLElement;
      fireEvent.click(within(replyCard).getByRole('button', { name: 'Copy link to this reply' }));
      await waitFor(() => {
        expect(execCommand).toHaveBeenCalledWith('copy');
        expect(
          within(replyCard)
            .getByRole('button', { name: 'Copy link to this reply' })
            .getAttribute('data-copied'),
        ).toBe('true');
      });
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/messages/r-fallback`);
      expect(errorSpy).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
      Object.defineProperty(document, 'execCommand', {
        configurable: true,
        value: originalExecCommand,
      });
      if (originalClipboard === undefined) {
        Reflect.deleteProperty(navigator, 'clipboard');
      } else {
        Object.defineProperty(navigator, 'clipboard', originalClipboard);
      }
    }
  });

  it('leaves a reply copy control unmarked when both copy paths fail', async () => {
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    const originalExecCommand = document.execCommand;
    const execCommand = vi.fn(() => false);
    Object.defineProperty(document, 'execCommand', { configurable: true, value: execCommand });
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      renderWithLocale(
        <ForumBoard
          messages={[SAMPLE]}
          error={false}
          loading={false}
          posting={false}
          draft=""
          onDraftChange={() => undefined}
          onPost={() => undefined}
          onRetry={() => undefined}
          formError={null}
          {...idleProps}
          expandedId="m1"
          replies={[
            {
              id: 'r-copy-fails',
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
          ]}
          {...modeProps('all')}
        />,
      );
      const replyCard = document.querySelector('[data-reply-id="r-copy-fails"]') as HTMLElement;
      fireEvent.click(within(replyCard).getByRole('button', { name: 'Copy link to this reply' }));
      await waitFor(() => {
        expect(errorSpy).toHaveBeenCalledWith('Copy link failed');
      });
      expect(execCommand).toHaveBeenCalledWith('copy');
      expect(
        within(replyCard)
          .getByRole('button', { name: 'Copy link to this reply' })
          .getAttribute('data-copied'),
      ).toBeNull();
    } finally {
      errorSpy.mockRestore();
      Object.defineProperty(document, 'execCommand', {
        configurable: true,
        value: originalExecCommand,
      });
      if (originalClipboard === undefined) {
        Reflect.deleteProperty(navigator, 'clipboard');
      } else {
        Object.defineProperty(navigator, 'clipboard', originalClipboard);
      }
    }
  });

  it('shows the reply copy control alone with the mt-2 row class when not payable or deletable', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[
          {
            id: 'r-plain',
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
        ]}
        {...modeProps('all')}
      />,
    );
    const replyCard = document.querySelector('[data-reply-id="r-plain"]') as HTMLElement;
    const copyButton = within(replyCard).getByRole('button', { name: 'Copy link to this reply' });
    expect(within(replyCard).queryByRole('button', { name: 'Send Bitcoin' })).toBeNull();
    expect(within(replyCard).queryByRole('button', { name: 'Delete reaction' })).toBeNull();
    expect(within(replyCard).queryByRole('button', { name: 'Moderator functions' })).toBeNull();
    expect(within(replyCard).queryByTestId('staff-functions')).toBeNull();
    expect(copyButton.parentElement?.className).toBe('mt-2 flex flex-wrap items-center gap-5');
  });

  it('shows the flex row class when a payable reply also has the copy control', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[
          {
            id: 'r-payable',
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
          },
        ]}
        {...modeProps('all')}
      />,
    );
    const replyCard = document.querySelector('[data-reply-id="r-payable"]') as HTMLElement;
    const copyButton = within(replyCard).getByRole('button', { name: 'Copy link to this reply' });
    expect(within(replyCard).getByRole('button', { name: 'Send Bitcoin' })).toBeTruthy();
    expect(copyButton.parentElement?.className).toBe('mt-2 flex flex-wrap items-center gap-5');
  });

  it('shows the flex row class when a deletable reply also has the copy control', () => {
    useAuthStore.setState({
      session: 'token',
      account: {
        id: 'acc_staff',
        linkingKey: '02abcdef',
        role: 'moderator',
        name: 'Mod',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1_700_000_000,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        setup: null,
        missing: [],
        aboutMe: null,
        aboutMeHasPhoto: false,
      },
    });
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[
          {
            id: 'r-deletable',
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
        ]}
        onDeleted={() => undefined}
        {...modeProps('all')}
      />,
    );
    const replyCard = document.querySelector('[data-reply-id="r-deletable"]') as HTMLElement;
    const copyButton = within(replyCard).getByRole('button', { name: 'Copy link to this reply' });
    expect(within(replyCard).getByRole('button', { name: 'Delete reaction' })).toBeTruthy();
    expect(copyButton.parentElement?.className).toBe('mt-2 flex flex-wrap items-center gap-5');
  });

  it('keeps the flex row class for a viewer without the trash when the board was given onDeleted', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[
          {
            id: 'r-no-trash',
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
        ]}
        onDeleted={() => undefined}
        {...modeProps('all')}
      />,
    );
    const replyCard = document.querySelector('[data-reply-id="r-no-trash"]') as HTMLElement;
    const copyButton = within(replyCard).getByRole('button', { name: 'Copy link to this reply' });
    expect(within(replyCard).queryByRole('button', { name: 'Delete reaction' })).toBeNull();
    expect(within(replyCard).queryByTestId('staff-functions')).toBeNull();
    expect(copyButton.parentElement?.className).toBe('mt-2 flex flex-wrap items-center gap-5');
  });

  it('does not toggle the note card when clicking the reply copy control', () => {
    const onToggleExpand = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        onToggleExpand={onToggleExpand}
        replies={[
          {
            id: 'r-stop',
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
        ]}
        {...modeProps('all')}
      />,
    );
    const replyCard = document.querySelector('[data-reply-id="r-stop"]') as HTMLElement;
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Copy link to this reply' }));
    expect(onToggleExpand).not.toHaveBeenCalled();
  });

  it('shows the reply composer only when expanded', () => {
    const { rerender } = renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByPlaceholderText('Write a reaction')).toBeNull();

    rerender(
      <LocaleProvider locale="en" messages={getCatalog('en')}>
        <ThemeProvider>
          <ForumBoard
            messages={[SAMPLE]}
            error={false}
            loading={false}
            posting={false}
            draft=""
            onDraftChange={() => undefined}
            onPost={() => undefined}
            onRetry={() => undefined}
            formError={null}
            {...idleProps}
            expandedId="m1"
            replies={[]}
            {...modeProps('all')}
          />
        </ThemeProvider>
      </LocaleProvider>,
    );
    expect(screen.getByPlaceholderText('Write a reaction')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Hide reactions' })).toBeTruthy();
  });

  it('retries reply loading from the error state', () => {
    const onRetryReplies = vi.fn();
    const onReplyDraftChange = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={null}
        repliesLoading={false}
        repliesError={true}
        onRetryReplies={onRetryReplies}
        replyDraft="x"
        onReplyDraftChange={onReplyDraftChange}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByRole('alert').className).toContain('text-app-danger');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetryReplies).toHaveBeenCalledTimes(1);
  });

  it('does not post a reply while the thread failed to load or is still empty', () => {
    const onReplyPost = vi.fn();
    const { rerender } = renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={null}
        repliesLoading={false}
        repliesError={true}
        onReplyPost={onReplyPost}
        {...modeProps('all')}
      />,
    );
    const form = screen.getByPlaceholderText('Write a reaction').closest('form');
    expect(form).not.toBeNull();
    fireEvent.submit(form as HTMLFormElement);
    expect(onReplyPost).not.toHaveBeenCalled();

    rerender(
      <LocaleProvider locale="en" messages={getCatalog('en')}>
        <ThemeProvider>
          <ForumBoard
            messages={[SAMPLE]}
            error={false}
            loading={false}
            posting={false}
            draft=""
            onDraftChange={() => undefined}
            onPost={() => undefined}
            onRetry={() => undefined}
            formError={null}
            {...idleProps}
            expandedId="m1"
            replies={null}
            repliesLoading={false}
            repliesError={false}
            onReplyPost={onReplyPost}
            {...modeProps('all')}
          />
        </ThemeProvider>
      </LocaleProvider>,
    );
    const pending = screen.getByPlaceholderText('Write a reaction').closest('form');
    expect(pending).not.toBeNull();
    fireEvent.submit(pending as HTMLFormElement);
    expect(onReplyPost).not.toHaveBeenCalled();

    rerender(
      <LocaleProvider locale="en" messages={getCatalog('en')}>
        <ThemeProvider>
          <ForumBoard
            messages={[SAMPLE]}
            error={false}
            loading={false}
            posting={false}
            draft=""
            onDraftChange={() => undefined}
            onPost={() => undefined}
            onRetry={() => undefined}
            formError={null}
            {...idleProps}
            expandedId="m1"
            replies={[]}
            repliesLoading={true}
            repliesError={false}
            onReplyPost={onReplyPost}
            {...modeProps('all')}
          />
        </ThemeProvider>
      </LocaleProvider>,
    );
    const loading = screen.getByPlaceholderText('Write a reaction').closest('form');
    expect(loading).not.toBeNull();
    fireEvent.submit(loading as HTMLFormElement);
    expect(onReplyPost).not.toHaveBeenCalled();
  });

  it('spins the reply post button while posting and hides PM on own replies', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[{ ...SAMPLE, id: 'r-own', name: 'Ada', text: '', sats: 0, payable: false }]}
        replyPosting={true}
        {...modeProps('all')}
      />,
    );
    expect(screen.getAllByRole('button', { name: 'Post' }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Send a private message' })).toBeNull();
  });

  it("does not show Send a private message on other people's replies", () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[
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
        ]}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Send a private message' })).toBeNull();
  });

  it('renders a gift-only reply as send plus the formatted amount', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[
          {
            id: 'r-gift',
            name: 'Bob',
            text: '',
            createdAt: '2026-08-28T12:30:00.000Z',
            sats: 21000,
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
        ]}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByText("send ₿21'000")).toBeTruthy();
  });

  it('shows stored fiat on a gift-only reply when the live rate differs', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        rateDay={{
          sats: 100_000_000,
          usd: '100000.00',
          chf: '80000.00',
          eur: '90000.00',
          php: '5600000.00',
        }}
        replies={[
          {
            id: 'r-gift',
            name: 'Bob',
            text: '',
            createdAt: '2026-08-28T12:30:00.000Z',
            sats: 21,
            amountUsd: '5.00',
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
        ]}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByText('send ₿21')).toBeTruthy();
    expect(screen.getByText('$5.00')).toBeTruthy();
    expect(screen.queryByText('$0.02')).toBeNull();
  });

  it('shows the spot beside a gift-only reply when no fiat was stored', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        rateDay={{
          sats: 100_000_000,
          usd: '100000.00',
          chf: '80000.00',
          eur: '90000.00',
          php: '5600000.00',
        }}
        replies={[
          {
            id: 'r-gift',
            name: 'Bob',
            text: '',
            createdAt: '2026-08-28T12:30:00.000Z',
            sats: 21000,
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
        ]}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByText("send ₿21'000")).toBeTruthy();
    expect(screen.getByText('$21.00')).toBeTruthy();
  });

  it('keeps a gift-only reply ₿-only when conversion is null', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        rateDay={{
          sats: 100_000_000,
          usd: '100000.00',
          chf: null,
          eur: '90000.00',
          php: '5600000.00',
        }}
        replies={[
          {
            id: 'r-gift',
            name: 'Bob',
            text: '',
            createdAt: '2026-08-28T12:30:00.000Z',
            sats: 21000,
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
        ]}
        {...modeProps('all')}
      />,
      'de',
    );
    expect(screen.getByText("₿21'000 senden")).toBeTruthy();
    expect(screen.queryByText('—')).toBeNull();
    expect(screen.queryByText(/^CHF /)).toBeNull();
  });

  it('shows send and received as separate lines on a gift-only reply', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[
          {
            id: 'r-gift',
            name: 'Bob',
            text: '',
            createdAt: '2026-08-28T12:30:00.000Z',
            sats: 21000,
            receivedSats: 100,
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
        ]}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByText("send ₿21'000")).toBeTruthy();
    expect(screen.getByText('received ₿100')).toBeTruthy();
  });

  it('shows stored sent and received fiat on a text reply without mixing them', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        rateDay={{
          sats: 100_000_000,
          usd: '100000.00',
          chf: '80000.00',
          eur: '90000.00',
          php: '5600000.00',
        }}
        replies={[
          {
            id: 'r-both',
            name: 'Bob',
            text: 'Thanks',
            createdAt: '2026-08-28T12:30:00.000Z',
            sats: 21000,
            amountUsd: '18.14',
            receivedSats: 100,
            receivedAmountUsd: '0.09',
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
        ]}
        {...modeProps('all')}
      />,
    );
    const sent = screen.getByText("sent ₿21'000");
    expect(sent.closest('div')?.className).toContain('border-l-2');
    expect(screen.getAllByText('$18.14')).toHaveLength(1);
    const received = screen.getByText('received ₿100');
    expect(received.closest('div')).toBe(sent.closest('div'));
    expect(screen.getByText('$0.09')).toBeTruthy();
    expect(screen.queryByText("₿21'000")).toBeNull();
    expect(screen.queryByText("₿21'100")).toBeNull();
    expect(screen.queryByText('$21.00')).toBeNull();
    expect(screen.queryByText('$0.10')).toBeNull();
  });

  it('labels sent and received in German without adding them', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[
          {
            id: 'r-de',
            name: 'Bob',
            text: 'Stimmt',
            createdAt: '2026-08-28T12:30:00.000Z',
            sats: 21000,
            receivedSats: 100,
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
        ]}
        {...modeProps('all')}
      />,
      'de',
    );
    expect(screen.getByText("₿21'000 gesendet")).toBeTruthy();
    expect(screen.getByText('₿100 erhalten')).toBeTruthy();
    expect(screen.queryByText("₿21'100")).toBeNull();
  });

  it('shows only the received line when the reply sent nothing', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[
          {
            id: 'r-in',
            name: 'Bob',
            text: 'Thanks',
            createdAt: '2026-08-28T12:30:00.000Z',
            sats: 0,
            receivedSats: 100,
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
        ]}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByText('received ₿100')).toBeTruthy();
    expect(screen.queryByText(/sent /)).toBeNull();
    expect(screen.queryByText("₿21'100")).toBeNull();
  });

  it('omits the received line when receivedSats is absent', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[
          {
            id: 'r-none',
            name: 'Bob',
            text: 'Thanks',
            createdAt: '2026-08-28T12:30:00.000Z',
            sats: 21000,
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
        ]}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByText(/received ₿/)).toBeNull();
  });

  it('omits the received line when receivedSats is 0', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[
          {
            id: 'r-zero',
            name: 'Bob',
            text: 'Thanks',
            createdAt: '2026-08-28T12:30:00.000Z',
            sats: 21000,
            receivedSats: 0,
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
        ]}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByText(/received ₿/)).toBeNull();
    expect(screen.queryByText('received ₿0')).toBeNull();
  });

  it('renders reply text with the gift amount underneath', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[
          {
            id: 'r-both',
            name: 'Bob',
            text: 'Thanks',
            createdAt: '2026-08-28T12:30:00.000Z',
            sats: 21,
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
        ]}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByText('Thanks')).toBeTruthy();
    expect(screen.getByText('₿21')).toBeTruthy();
  });

  it('shows the spot beside a text reply gift when no fiat was stored', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        rateDay={{
          sats: 100_000_000,
          usd: '100000.00',
          chf: '80000.00',
          eur: '90000.00',
          php: '5600000.00',
        }}
        replies={[
          {
            id: 'r-both',
            name: 'Bob',
            text: 'Thanks',
            createdAt: '2026-08-28T12:30:00.000Z',
            sats: 21,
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
        ]}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByText('Thanks')).toBeTruthy();
    expect(screen.getByText('₿21')).toBeTruthy();
    expect(screen.getByText('$0.02')).toBeTruthy();
    expect(screen.queryByText('$21.00')).toBeNull();
  });

  it('forwards reply amount draft changes', () => {
    const onReplyAmountDraftChange = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[]}
        replyAmountDraft=""
        onReplyAmountDraftChange={onReplyAmountDraftChange}
        {...modeProps('all')}
      />,
    );
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '21' } });
    expect(onReplyAmountDraftChange).toHaveBeenCalledWith('21');
  });

  it('shows replyFormError tooLong, request, rateLimit, and deleted when expanded', () => {
    const { rerender } = renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[]}
        replyFormError="empty"
        {...modeProps('all')}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe('Enter a message or add a photo or video');

    rerender(
      <LocaleProvider locale="en" messages={getCatalog('en')}>
        <ThemeProvider>
          <ForumBoard
            messages={[SAMPLE]}
            error={false}
            loading={false}
            posting={false}
            draft=""
            onDraftChange={() => undefined}
            onPost={() => undefined}
            onRetry={() => undefined}
            formError={null}
            {...idleProps}
            expandedId="m1"
            replies={[]}
            replyFormError="amount"
            {...modeProps('all')}
          />
        </ThemeProvider>
      </LocaleProvider>,
    );
    expect(screen.getByRole('alert').textContent).toBe('Send at least ₿1 with your reaction');

    rerender(
      <LocaleProvider locale="en" messages={getCatalog('en')}>
        <ThemeProvider>
          <ForumBoard
            messages={[SAMPLE]}
            error={false}
            loading={false}
            posting={false}
            draft=""
            onDraftChange={() => undefined}
            onPost={() => undefined}
            onRetry={() => undefined}
            formError={null}
            {...idleProps}
            expandedId="m1"
            replies={[]}
            replyFormError="tooLong"
            {...modeProps('all')}
          />
        </ThemeProvider>
      </LocaleProvider>,
    );
    expect(screen.getByRole('alert').textContent).toBe('Keep it to 8000 characters');

    rerender(
      <LocaleProvider locale="en" messages={getCatalog('en')}>
        <ThemeProvider>
          <ForumBoard
            messages={[SAMPLE]}
            error={false}
            loading={false}
            posting={false}
            draft=""
            onDraftChange={() => undefined}
            onPost={() => undefined}
            onRetry={() => undefined}
            formError={null}
            {...idleProps}
            expandedId="m1"
            replies={[]}
            replyFormError="request"
            {...modeProps('all')}
          />
        </ThemeProvider>
      </LocaleProvider>,
    );
    expect(screen.getByRole('alert').textContent).toBe('Could not post your message');

    rerender(
      <LocaleProvider locale="en" messages={getCatalog('en')}>
        <ThemeProvider>
          <ForumBoard
            messages={[SAMPLE]}
            error={false}
            loading={false}
            posting={false}
            draft=""
            onDraftChange={() => undefined}
            onPost={() => undefined}
            onRetry={() => undefined}
            formError={null}
            {...idleProps}
            expandedId="m1"
            replies={[]}
            replyFormError="rateLimit"
            {...modeProps('all')}
          />
        </ThemeProvider>
      </LocaleProvider>,
    );
    expect(screen.getByRole('alert').textContent).toBe(
      'Too many messages. Please wait a moment and try again.',
    );

    rerender(
      <LocaleProvider locale="en" messages={getCatalog('en')}>
        <ThemeProvider>
          <ForumBoard
            messages={[SAMPLE]}
            error={false}
            loading={false}
            posting={false}
            draft=""
            onDraftChange={() => undefined}
            onPost={() => undefined}
            onRetry={() => undefined}
            formError={null}
            {...idleProps}
            expandedId="m1"
            replies={[]}
            replyFormError="deleted"
            {...modeProps('all')}
          />
        </ThemeProvider>
      </LocaleProvider>,
    );
    expect(screen.getByRole('alert').textContent).toBe('This note was deleted.');
  });

  it('calls onRefresh after a pull of at least 56px at the top of the page', () => {
    const onRefresh = vi.fn();
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    const { container } = renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        onRefresh={onRefresh}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    const root = container.querySelector('.overscroll-y-contain');
    expect(root).toBeTruthy();
    fireEvent.touchStart(window, { touches: [{ clientY: 100 }] });
    fireEvent.touchMove(window, { touches: [{ clientY: 160 }] });
    fireEvent.touchEnd(window);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('reads pull-to-refresh scrollTop from the AppShell scroller', () => {
    const onRefresh = vi.fn();
    const { container } = renderWithLocale(
      <AppShell mode="fill">
        <ForumBoard
          messages={[SAMPLE]}
          error={false}
          loading={false}
          posting={false}
          draft=""
          onDraftChange={() => undefined}
          onPost={() => undefined}
          onRetry={() => undefined}
          formError={null}
          onRefresh={onRefresh}
          {...idleProps}
          {...modeProps('all')}
        />
      </AppShell>,
    );
    const scroller = container.querySelector('[data-scrollport]');
    expect(scroller).toBeTruthy();
    if (scroller instanceof HTMLElement) {
      scroller.scrollTop = 0;
    }
    fireEvent.touchStart(window, { touches: [{ clientY: 100 }] });
    fireEvent.touchMove(window, { touches: [{ clientY: 160 }] });
    fireEvent.touchEnd(window);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('does not call onRefresh for a small pull under 56px', () => {
    const onRefresh = vi.fn();
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    const { container } = renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        onRefresh={onRefresh}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    const root = container.querySelector('.overscroll-y-contain');
    expect(root).toBeTruthy();
    fireEvent.touchStart(window, { touches: [{ clientY: 100 }] });
    fireEvent.touchMove(window, { touches: [{ clientY: 140 }] });
    fireEvent.touchEnd(window);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('does not throw on a touch pull when onRefresh is omitted', () => {
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    const { container } = renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    const root = container.querySelector('.overscroll-y-contain');
    expect(root).toBeTruthy();
    expect(() => {
      fireEvent.touchStart(window, { touches: [{ clientY: 100 }] });
      fireEvent.touchMove(window, { touches: [{ clientY: 180 }] });
      fireEvent.touchEnd(window);
    }).not.toThrow();
  });

  it('shows a refreshing status only while refreshing is true', () => {
    const { rerender } = renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByRole('status', { name: 'Refreshing messages' })).toBeNull();

    rerender(
      <LocaleProvider locale="en" messages={getCatalog('en')}>
        <ThemeProvider>
          <ForumBoard
            messages={[SAMPLE]}
            error={false}
            loading={false}
            refreshing
            posting={false}
            draft=""
            onDraftChange={() => undefined}
            onPost={() => undefined}
            onRetry={() => undefined}
            formError={null}
            {...idleProps}
            {...modeProps('all')}
          />
        </ThemeProvider>
      </LocaleProvider>,
    );
    expect(screen.getByRole('status', { name: 'Refreshing messages' })).toBeTruthy();
  });

  it('skips newest-note scroll while refreshing when newestId changes', () => {
    const { rerender } = renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    const scrollMock = HTMLElement.prototype.scrollIntoView as unknown as ReturnType<typeof vi.fn>;
    scrollMock.mockClear();

    rerender(
      <LocaleProvider locale="en" messages={getCatalog('en')}>
        <ThemeProvider>
          <ForumBoard
            messages={[MULTILINE, SAMPLE]}
            error={false}
            loading={false}
            refreshing
            posting={false}
            draft=""
            onDraftChange={() => undefined}
            onPost={() => undefined}
            onRetry={() => undefined}
            formError={null}
            {...idleProps}
            {...modeProps('all')}
          />
        </ThemeProvider>
      </LocaleProvider>,
    );
    expect(scrollMock).not.toHaveBeenCalled();
  });

  it('does not call onRefresh while refreshing is true', () => {
    const onRefresh = vi.fn();
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    const { container } = renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        refreshing
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        onRefresh={onRefresh}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    const root = container.querySelector('.overscroll-y-contain');
    expect(root).toBeTruthy();
    fireEvent.touchStart(window, { touches: [{ clientY: 100 }] });
    fireEvent.touchMove(window, { touches: [{ clientY: 180 }] });
    fireEvent.touchEnd(window);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('marks the message list aria-busy while refreshing', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        refreshing
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByRole('list', { name: 'All messages' }).getAttribute('aria-busy')).toBe(
      'true',
    );
  });

  it('cancels an in-progress pull on touchcancel', () => {
    const onRefresh = vi.fn();
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    const { container } = renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        onRefresh={onRefresh}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    const root = container.querySelector('.overscroll-y-contain');
    expect(root).toBeTruthy();
    fireEvent.touchStart(window, { touches: [{ clientY: 100 }] });
    fireEvent.touchMove(window, { touches: [{ clientY: 180 }] });
    expect(screen.getByRole('status', { name: 'Refreshing messages' })).toBeTruthy();
    fireEvent.touchCancel(window);
    expect(screen.queryByRole('status', { name: 'Refreshing messages' })).toBeNull();
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('does not start a pull when the page is already scrolled', () => {
    const onRefresh = vi.fn();
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 20 });
    const { container } = renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        onRefresh={onRefresh}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    const root = container.querySelector('.overscroll-y-contain');
    expect(root).toBeTruthy();
    fireEvent.touchStart(window, { touches: [{ clientY: 100 }] });
    fireEvent.touchMove(window, { touches: [{ clientY: 180 }] });
    fireEvent.touchEnd(window);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('cancels an in-progress pull when the page scrolls during the gesture', () => {
    const onRefresh = vi.fn();
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    const { container } = renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        onRefresh={onRefresh}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    const root = container.querySelector('.overscroll-y-contain');
    expect(root).toBeTruthy();
    fireEvent.touchStart(window, { touches: [{ clientY: 100 }] });
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 20 });
    fireEvent.touchMove(window, { touches: [{ clientY: 180 }] });
    fireEvent.touchEnd(window);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('ignores a touchstart with an empty TouchList', () => {
    const onRefresh = vi.fn();
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    const { container } = renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        onRefresh={onRefresh}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    const root = container.querySelector('.overscroll-y-contain');
    expect(root).toBeTruthy();
    fireEvent.touchStart(window, { touches: [] });
    fireEvent.touchMove(window, { touches: [{ clientY: 180 }] });
    fireEvent.touchEnd(window);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('focuses the new-post composer on FORUM_COMPOSE_EVENT', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    const textarea = screen.getByLabelText('Your message');
    const scrollMock = HTMLElement.prototype.scrollIntoView as unknown as ReturnType<typeof vi.fn>;
    scrollMock.mockClear();
    act(() => {
      window.dispatchEvent(new Event(FORUM_COMPOSE_EVENT));
    });
    expect(document.activeElement).toBe(textarea);
    expect(scrollMock).not.toHaveBeenCalled();
  });

  it('focuses the new-post composer on mount when compose is pending', () => {
    requestForumCompose();
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(document.activeElement).toBe(screen.getByLabelText('Your message'));
    expect(HTMLElement.prototype.scrollIntoView).not.toHaveBeenCalled();
  });

  it('reveals the new-post composer inside the shell scrollport', () => {
    renderWithLocale(
      <AppShell mode="fill">
        <ForumBoard
          messages={[SAMPLE]}
          error={false}
          loading={false}
          posting={false}
          draft=""
          onDraftChange={() => undefined}
          onPost={() => undefined}
          onRetry={() => undefined}
          formError={null}
          {...idleProps}
          {...modeProps('all')}
        />
      </AppShell>,
    );
    const port = document.querySelector('[data-scrollport]');
    if (!(port instanceof HTMLElement)) {
      throw new Error('missing scrollport');
    }
    let top = 0;
    Object.defineProperty(port, 'scrollTop', {
      configurable: true,
      get: () => top,
      set: (value: number) => {
        top = value;
      },
    });
    act(() => {
      window.dispatchEvent(new Event(FORUM_COMPOSE_EVENT));
    });
    expect(document.activeElement).toBe(screen.getByLabelText('Your message'));
    expect(top).toBe(12);
  });

  it('reveals the open reaction field inside the shell scrollport', () => {
    renderWithLocale(
      <AppShell mode="fill">
        <ForumBoard
          messages={[SAMPLE]}
          error={false}
          loading={false}
          posting={false}
          draft=""
          onDraftChange={() => undefined}
          onPost={() => undefined}
          onRetry={() => undefined}
          formError={null}
          {...idleProps}
          expandedId="m1"
          replies={[]}
          {...modeProps('all')}
        />
      </AppShell>,
    );
    const port = document.querySelector('[data-scrollport]');
    if (!(port instanceof HTMLElement)) {
      throw new Error('missing scrollport');
    }
    let top = 0;
    Object.defineProperty(port, 'scrollTop', {
      configurable: true,
      get: () => top,
      set: (value: number) => {
        top = value;
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'React' }));
    expect(document.activeElement).toBe(screen.getByLabelText('Your reaction'));
    expect(top).toBe(12);
  });

  it('leaves the feed in place behind a posting-fee sheet', () => {
    const board = (payInvoice: ForumPayInvoice | null): ReactElement => (
      <AppShell mode="fill">
        <ForumBoard
          messages={[SAMPLE]}
          error={false}
          loading={false}
          posting={false}
          draft=""
          onDraftChange={() => undefined}
          onPost={() => undefined}
          onRetry={() => undefined}
          formError={null}
          {...idleProps}
          expandedId="m1"
          replies={[]}
          payMessageId={payInvoice === null ? null : 'compose'}
          payHost={payInvoice === null ? null : 'composer'}
          payInvoice={payInvoice}
          {...modeProps('all')}
        />
      </AppShell>
    );
    const view = renderWithLocale(board(null));
    const port = document.querySelector('[data-scrollport]');
    if (!(port instanceof HTMLElement)) {
      throw new Error('missing scrollport');
    }
    let top = 0;
    Object.defineProperty(port, 'scrollTop', {
      configurable: true,
      get: () => top,
      set: (value: number) => {
        top = value;
      },
    });
    // The open note's reaction form is not pulled into view while the fee sheet is open.
    view.rerender(
      board({ messageId: 'compose', pr: 'lnbc1n1example', amountSats: 1, postsOnPay: true }),
    );
    expect(top).toBe(0);
  });

  it('consumes pending compose when the composer is hidden', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        composerHidden
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(() => {
      act(() => {
        requestForumCompose();
      });
    }).not.toThrow();
    expect(consumePendingForumCompose()).toBe(true);
  });

  it('focuses the new-post composer after a hidden board left compose pending', () => {
    const { unmount } = renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        composerHidden
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    act(() => {
      requestForumCompose();
    });
    unmount();
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(document.activeElement).toBe(screen.getByLabelText('Your message'));
  });

  it('renders an empty thread when expanded replies is not an array', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={{ messages: [] } as unknown as ForumMessage[]}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByPlaceholderText('Write a reaction')).toBeTruthy();
    expect(document.querySelector('[data-reply-id]')).toBeNull();
  });

  it('shows an icon-only Delete reaction on nested replies when onDeleted is provided', () => {
    useAuthStore.setState({
      session: 'token',
      account: {
        id: 'acc_staff',
        linkingKey: '02abcdef',
        role: 'moderator',
        name: 'Mod',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1_700_000_000,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        setup: null,
        missing: [],
        aboutMe: null,
        aboutMeHasPhoto: false,
      },
    });
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[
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
        ]}
        onDeleted={() => undefined}
        {...modeProps('all')}
      />,
    );
    const replyCard = document.querySelector('[data-reply-id="r1"]');
    expect(replyCard).not.toBeNull();
    expect(
      within(replyCard as HTMLElement).getByRole('button', { name: 'Delete reaction' }),
    ).toBeTruthy();
    expect(within(replyCard as HTMLElement).queryByText('Delete reaction')).toBeNull();
    expect(screen.getByRole('button', { name: 'Delete post' })).toBeTruthy();
    expect(screen.queryByText('Delete post')).toBeNull();
  });

  it('hides Delete reaction on nested replies when onDeleted is omitted', () => {
    useAuthStore.setState({
      session: 'token',
      account: {
        id: 'acc_staff',
        linkingKey: '02abcdef',
        role: 'moderator',
        name: 'Mod',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1_700_000_000,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        setup: null,
        missing: [],
        aboutMe: null,
        aboutMeHasPhoto: false,
      },
    });
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[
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
        ]}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Delete reaction' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Moderator functions' })).toBeNull();
    expect(screen.queryByTestId('staff-functions')).toBeNull();
  });

  it('shows Delete reaction on own replies that have no PM', () => {
    useAuthStore.setState({
      session: 'token',
      account: {
        id: 'acc_staff',
        linkingKey: '02abcdef',
        role: 'founder',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1_700_000_000,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        setup: null,
        missing: [],
        aboutMe: null,
        aboutMeHasPhoto: false,
      },
    });
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[
          { ...SAMPLE, id: 'r-own', name: 'Ada', text: 'Own reply', sats: 0, payable: false },
        ]}
        onDeleted={() => undefined}
        {...modeProps('all')}
      />,
    );
    const replyCard = document.querySelector('[data-reply-id="r-own"]');
    expect(replyCard).not.toBeNull();
    expect(
      within(replyCard as HTMLElement).getByRole('button', { name: 'Delete reaction' }),
    ).toBeTruthy();
    expect(
      within(replyCard as HTMLElement).queryByRole('button', { name: 'Send a private message' }),
    ).toBeNull();
  });

  it('rings only the nested reply that matches permalinkTargetId', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, replyCount: 2 }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        permalinkTargetId="r1"
        replies={[
          { ...SAMPLE, id: 'r1', name: 'Bob', replyCount: 0 },
          { ...SAMPLE, id: 'r2', name: 'Carol', replyCount: 0 },
        ]}
        {...modeProps('all')}
      />,
    );
    const target = document.querySelector('[data-permalink-target="true"]');
    expect(target).toBe(document.querySelector('[data-reply-id="r1"]'));
    expect(target?.className).toContain('ring-1');
    expect(target?.className).toContain('ring-app-fg');
    expect(
      document.querySelector('[data-reply-id="r2"]')?.hasAttribute('data-permalink-target'),
    ).toBe(false);
    const parent = document.querySelector('[data-message-id="m1"]');
    expect(parent?.hasAttribute('data-permalink-target')).toBe(false);
    expect(parent?.className).not.toContain('ring-app-fg');
  });

  it('shows React on a top-level note and omits Gift', () => {
    const onToggleExpand = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        onToggleExpand={onToggleExpand}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByRole('button', { name: /^React$/ })).toBeTruthy();
    expect(screen.queryByText('React')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send Bitcoin' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^React$/ }));
    expect(onToggleExpand).toHaveBeenCalledWith('m1');
  });

  it('omits interaction controls and the reply composer on a hidden top-level note', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, deletedAt: '2026-08-29T15:00:00.000Z', payable: true }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[]}
        onDeleted={() => undefined}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByRole('button', { name: /^React$/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send Bitcoin' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete post' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send ₿1' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Moderator functions' })).toBeNull();
    expect(screen.queryByTestId('staff-functions')).toBeNull();
    expect(screen.queryByPlaceholderText('Write a reaction')).toBeNull();
    expect(screen.getByRole('button', { name: 'Copy link to this note' })).toBeTruthy();
    expect(screen.getByText('₿0')).toBeTruthy();
  });

  it('omits Gift on a hidden payable reply card', () => {
    renderWithLocale(
      <ForumBoard
        messages={[
          {
            ...SAMPLE,
            parentId: 'p1',
            payable: true,
            deletedAt: '2026-08-29T15:00:00.000Z',
          },
        ]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Send Bitcoin' })).toBeNull();
  });

  it('omits Gift and Delete on a hidden nested reply', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[
          {
            ...SAMPLE,
            id: 'r1',
            parentId: 'm1',
            payable: true,
            deletedAt: '2026-08-29T15:00:00.000Z',
          },
        ]}
        onDeleted={() => undefined}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Send Bitcoin' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete reaction' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Moderator functions' })).toBeNull();
    expect(screen.queryByTestId('staff-functions')).toBeNull();
  });

  it('focuses the reply composer when React is clicked on an expanded note', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[]}
        repliesLoading={false}
        repliesError={false}
        {...modeProps('all')}
      />,
    );
    const composer = screen.getByLabelText('Your reaction');
    fireEvent.click(screen.getByRole('button', { name: /^React$/ }));
    expect(document.activeElement).toBe(composer);
  });

  it('omits React on a nested reply and keeps Gift when payable', () => {
    const onPayOpen = vi.fn();
    const payableReply: ForumMessage = {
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
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[payableReply]}
        onPayOpen={onPayOpen}
        {...modeProps('all')}
      />,
    );
    const replyCard = document.querySelector('[data-reply-id="r-pay"]') as HTMLElement;
    expect(replyCard).not.toBeNull();
    expect(within(replyCard).queryByRole('button', { name: /^React$/ })).toBeNull();
    expect(within(replyCard).getByRole('button', { name: 'Send Bitcoin' })).toBeTruthy();
  });

  it('shows Gift on a payable reply and opens the pay sheet on that reply', () => {
    const onPayOpen = vi.fn();
    const onToggleExpand = vi.fn();
    const payableReply: ForumMessage = {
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
    const { rerender } = renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[payableReply]}
        onPayOpen={onPayOpen}
        onToggleExpand={onToggleExpand}
        {...modeProps('all')}
      />,
    );
    const replyCard = document.querySelector('[data-reply-id="r-pay"]') as HTMLElement;
    expect(replyCard).not.toBeNull();
    expect(within(replyCard).queryByText('Send Bitcoin')).toBeNull();
    fireEvent.click(within(replyCard).getByRole('button', { name: 'Send Bitcoin' }));
    expect(onPayOpen).toHaveBeenCalledWith('r-pay');
    expect(onToggleExpand).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText('Write a reaction')).toBeTruthy();
    expect(within(replyCard).queryByPlaceholderText('Write a reaction')).toBeNull();
    expect(within(replyCard).queryByRole('button', { name: 'Post' })).toBeNull();

    rerender(
      <LocaleProvider locale="en" messages={getCatalog('en')}>
        <ThemeProvider>
          <ForumBoard
            messages={[SAMPLE]}
            error={false}
            loading={false}
            posting={false}
            draft=""
            onDraftChange={() => undefined}
            onPost={() => undefined}
            onRetry={() => undefined}
            formError={null}
            {...idleProps}
            expandedId="m1"
            replies={[payableReply]}
            payMessageId="r-pay"
            payDraft="21"
            onPayOpen={onPayOpen}
            onToggleExpand={onToggleExpand}
            {...modeProps('all')}
          />
        </ThemeProvider>
      </LocaleProvider>,
    );
    const openCard = document.querySelector('[data-reply-id="r-pay"]') as HTMLElement;
    expect(within(openCard).getByLabelText('Amount')).toBeTruthy();
    expect(within(openCard).getByRole('button', { name: 'Continue' })).toBeTruthy();
    expect(screen.getByPlaceholderText('Write a reaction')).toBeTruthy();
  });

  it('omits Gift on an unpayable reply', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, payable: false }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[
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
        ]}
        {...modeProps('all')}
      />,
    );
    const replyCard = document.querySelector('[data-reply-id="r1"]') as HTMLElement;
    expect(replyCard).not.toBeNull();
    expect(within(replyCard).queryByRole('button', { name: 'Send Bitcoin' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send Bitcoin' })).toBeNull();
    expect(screen.getByPlaceholderText('Write a reaction')).toBeTruthy();
  });

  it('keeps Gift and Delete reply on a payable nested reply', () => {
    useAuthStore.setState({
      session: 'token',
      account: {
        id: 'acc_staff',
        linkingKey: '02abcdef',
        role: 'founder',
        name: 'Ada',
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1_700_000_000,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        setup: null,
        missing: [],
        aboutMe: null,
        aboutMeHasPhoto: false,
      },
    });
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[
          {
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
          },
        ]}
        onDeleted={() => undefined}
        {...modeProps('all')}
      />,
    );
    const replyCard = document.querySelector('[data-reply-id="r-pay"]') as HTMLElement;
    expect(replyCard).not.toBeNull();
    expect(within(replyCard).getByRole('button', { name: 'Send Bitcoin' })).toBeTruthy();
    expect(within(replyCard).getByRole('button', { name: 'Delete reaction' })).toBeTruthy();
    expect(within(replyCard).queryByText('Send Bitcoin')).toBeNull();
  });
});

describe('reply form size', () => {
  it('places the page by the final layout when the reaction form has settled', () => {
    class FakeResizeObserver {
      observe(): void {}

      disconnect(): void {}

      unobserve(): void {}
    }
    const previous = globalThis.ResizeObserver;
    globalThis.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;
    const board = (expandedId: string | null) => (
      <AppShell mode="fill">
        <ForumBoard
          messages={[SAMPLE]}
          error={false}
          loading={false}
          posting={false}
          draft=""
          onDraftChange={() => undefined}
          onPost={() => undefined}
          onRetry={() => undefined}
          formError={null}
          {...idleProps}
          expandedId={expandedId}
          replies={[]}
          {...modeProps('all')}
        />
      </AppShell>
    );
    const view = renderWithLocale(board(null));
    const port = document.querySelector('[data-scrollport]') as HTMLElement;
    port.scrollTop = 30;
    port.dispatchEvent(new Event('scroll'));
    view.rerender(board('m1'));
    // The first reveal (jsdom: every box at 0, so it moves the port by its 12px margin). The fold
    // is opening, so the port is marked while the reveal follows it.
    expect(port.scrollTop).toBe(42);
    expect(port.hasAttribute(SCROLL_FOLLOW_ATTR)).toBe(true);
    const form = screen.getByLabelText('Your reaction').closest('form') as HTMLFormElement;
    const settle = (el: Element): void => {
      act(() => {
        el.dispatchEvent(new Event(MOTION_SETTLE_EVENT, { bubbles: true }));
      });
    };
    // In-between scrolls do not move the rest position.
    port.scrollTop = 200;
    port.dispatchEvent(new Event('scroll'));
    // The box around the form glides too: its settle places the page, the mark stays for the fold.
    const glide = form.closest('[data-auto-height]') as HTMLElement;
    glide.toggleAttribute('data-gliding', true);
    const fold = form.closest('[data-collapse]') as HTMLElement;
    port.scrollTop = 200;
    settle(fold);
    expect(port.scrollTop).toBe(42);
    expect(port.hasAttribute(SCROLL_FOLLOW_ATTR)).toBe(true);
    // The fold marks itself open after its settle event (its timer is not run here).
    fold.setAttribute('data-collapse', 'open');
    // While the reveal still follows, a box settling that does not hold the form neither places the
    // page nor ends the follow.
    const outside = document.createElement('div');
    (form.closest('li') as HTMLElement).append(outside);
    port.scrollTop = 200;
    settle(outside);
    expect(port.scrollTop).toBe(200);
    expect(port.hasAttribute(SCROLL_FOLLOW_ATTR)).toBe(true);
    // The last move ends: placed from the rest position by the final layout, mark gone, and one
    // scroll event announces where the page rests.
    let scrolls = 0;
    const onScroll = (): void => {
      scrolls += 1;
    };
    port.addEventListener('scroll', onScroll);
    port.scrollTop = 200;
    settle(glide);
    port.removeEventListener('scroll', onScroll);
    expect(port.scrollTop).toBe(42);
    expect(port.hasAttribute(SCROLL_FOLLOW_ATTR)).toBe(false);
    expect(scrolls).toBe(1);
    glide.toggleAttribute('data-gliding', false);
    // Nor once the follow is over.
    port.scrollTop = 200;
    settle(outside);
    expect(port.scrollTop).toBe(200);
    globalThis.ResizeObserver = previous;
  });

  it('starts the move of a list that arrives after the fold has settled from where the fold started', () => {
    class FakeResizeObserver {
      observe(): void {}

      disconnect(): void {}

      unobserve(): void {}
    }
    const previous = globalThis.ResizeObserver;
    globalThis.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;
    const board = (
      expandedId: string | null,
      replies: ForumMessage[] | null,
      repliesLoading: boolean,
    ) => (
      <AppShell mode="fill">
        <ForumBoard
          messages={[SAMPLE]}
          error={false}
          loading={false}
          posting={false}
          draft=""
          onDraftChange={() => undefined}
          onPost={() => undefined}
          onRetry={() => undefined}
          formError={null}
          {...idleProps}
          expandedId={expandedId}
          replies={replies}
          repliesLoading={repliesLoading}
          {...modeProps('all')}
        />
      </AppShell>
    );
    const settleFold = (): void => {
      const fold = screen.getByLabelText('Your reaction').closest('[data-collapse]') as HTMLElement;
      act(() => {
        fold.dispatchEvent(new Event(MOTION_SETTLE_EVENT, { bubbles: true }));
      });
    };
    const view = renderWithLocale(board(null, null, false));
    const port = document.querySelector('[data-scrollport]') as HTMLElement;
    port.scrollTop = 30;
    port.dispatchEvent(new Event('scroll'));
    // The card opens while its replies load; the fold settles first (jsdom: each reveal adds the
    // 12px margin to where it starts).
    view.rerender(board('m1', null, true));
    settleFold();
    expect(port.scrollTop).toBe(42);
    expect(port.hasAttribute(SCROLL_FOLLOW_ATTR)).toBe(false);
    port.dispatchEvent(new Event('scroll'));
    // The list arrives: placed from 30 again, not from the 42 the first move ended on.
    view.rerender(board('m1', [], false));
    expect(port.scrollTop).toBe(42);

    // When the reader scrolls before the list arrives, the list moves the page from there.
    view.rerender(board(null, null, false));
    port.scrollTop = 30;
    port.dispatchEvent(new Event('scroll'));
    view.rerender(board('m1', null, true));
    settleFold();
    expect(port.scrollTop).toBe(42);
    port.scrollTop = 100;
    port.dispatchEvent(new Event('scroll'));
    view.rerender(board('m1', [], false));
    expect(port.scrollTop).toBe(112);
    globalThis.ResizeObserver = previous;
  });

  it('ends a follow when the fold settles in a browser without ResizeObserver', () => {
    const previous = globalThis.ResizeObserver;
    Reflect.deleteProperty(globalThis, 'ResizeObserver');
    const board = (expandedId: string | null) => (
      <AppShell mode="fill">
        <ForumBoard
          messages={[SAMPLE]}
          error={false}
          loading={false}
          posting={false}
          draft=""
          onDraftChange={() => undefined}
          onPost={() => undefined}
          onRetry={() => undefined}
          formError={null}
          {...idleProps}
          expandedId={expandedId}
          replies={[]}
          {...modeProps('all')}
        />
      </AppShell>
    );
    const view = renderWithLocale(board(null));
    const port = document.querySelector('[data-scrollport]') as HTMLElement;
    port.scrollTop = 30;
    port.dispatchEvent(new Event('scroll'));
    view.rerender(board('m1'));
    expect(port.scrollTop).toBe(42);
    expect(port.hasAttribute(SCROLL_FOLLOW_ATTR)).toBe(true);
    const fold = screen.getByLabelText('Your reaction').closest('[data-collapse]') as HTMLElement;
    let scrolls = 0;
    const onScroll = (): void => {
      scrolls += 1;
    };
    port.addEventListener('scroll', onScroll);
    port.scrollTop = 200;
    act(() => {
      fold.dispatchEvent(new Event(MOTION_SETTLE_EVENT, { bubbles: true }));
    });
    port.removeEventListener('scroll', onScroll);
    // Placed by the final layout from where the page rested, the mark gone, one scroll announced.
    expect(port.scrollTop).toBe(42);
    expect(port.hasAttribute(SCROLL_FOLLOW_ATTR)).toBe(false);
    expect(scrolls).toBe(1);
    globalThis.ResizeObserver = previous;
  });

  it('ignores a settle when no reaction form or sheet is open', () => {
    class FakeResizeObserver {
      observe(): void {}

      disconnect(): void {}

      unobserve(): void {}
    }
    const previous = globalThis.ResizeObserver;
    globalThis.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;
    renderWithLocale(
      <AppShell mode="fill">
        <ForumBoard
          messages={[SAMPLE]}
          error={false}
          loading={false}
          posting={false}
          draft=""
          onDraftChange={() => undefined}
          onPost={() => undefined}
          onRetry={() => undefined}
          formError={null}
          {...idleProps}
          expandedId={null}
          {...modeProps('all')}
        />
      </AppShell>,
    );
    const port = document.querySelector('[data-scrollport]') as HTMLElement;
    port.scrollTop = 200;
    act(() => {
      port.querySelector('li')?.dispatchEvent(new Event(MOTION_SETTLE_EVENT, { bubbles: true }));
    });
    expect(port.scrollTop).toBe(200);
    globalThis.ResizeObserver = previous;
  });

  it('follows the fold only while the reaction form moves into place', () => {
    const made: { onResize: ResizeObserverCallback; observed: Element[] }[] = [];
    class FakeResizeObserver {
      readonly entry: { onResize: ResizeObserverCallback; observed: Element[] };

      constructor(onResize: ResizeObserverCallback) {
        this.entry = { onResize, observed: [] };
        made.push(this.entry);
      }

      observe(target: Element): void {
        this.entry.observed.push(target);
      }

      disconnect(): void {}

      unobserve(): void {}
    }
    const previous = globalThis.ResizeObserver;
    globalThis.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;
    vi.useFakeTimers();
    const boardWith = (expandedId: string | null, replies: ForumMessage[]) => (
      <AppShell mode="fill">
        <ForumBoard
          messages={[SAMPLE]}
          error={false}
          loading={false}
          posting={false}
          draft=""
          onDraftChange={() => undefined}
          onPost={() => undefined}
          onRetry={() => undefined}
          formError={null}
          {...idleProps}
          expandedId={expandedId}
          replies={replies}
          {...modeProps('all')}
        />
      </AppShell>
    );
    const board = (expandedId: string | null) => boardWith(expandedId, []);
    const view = renderWithLocale(board(null));
    view.rerender(board('m1'));
    const port = document.querySelector('[data-scrollport]') as HTMLElement;
    // The latest watch on the fold: each run of the reveal effect makes its own.
    const resize = (): void => {
      const foldWatch = made.findLast((entry) =>
        entry.observed.some((node) => node.hasAttribute('data-collapse')),
      );
      if (foldWatch === undefined) {
        throw new Error('the fold is not observed');
      }
      act(() => {
        foldWatch.onResize([], {} as ResizeObserver);
      });
    };
    // The fold is still opening: the reveal follows it (in jsdom every box is at 0, so the
    // reveal of the form always moves the port by its 12px margin).
    port.scrollTop = 0;
    resize();
    expect(port.scrollTop).toBe(12);
    act(() => {
      vi.advanceTimersByTime(MOTION_FOLD_MS);
    });
    // Open and at rest: a change elsewhere in the fold does not move the page.
    port.scrollTop = 0;
    port.dispatchEvent(new Event('scroll'));
    resize();
    expect(port.scrollTop).toBe(0);
    // A reply above opening its own controls makes the whole replies block glide: the form is
    // not moving into place, so neither that glide nor its end moves the page.
    const replyForm = screen.getByLabelText('Your reaction').closest('form') as HTMLFormElement;
    const outer = replyForm
      .closest('[data-collapse]')
      ?.querySelector('[data-auto-height]') as HTMLElement;
    expect(outer).not.toBe(replyForm.closest('[data-auto-height]'));
    outer.toggleAttribute('data-gliding', true);
    resize();
    expect(port.scrollTop).toBe(0);
    expect(port.hasAttribute(SCROLL_FOLLOW_ATTR)).toBe(false);
    act(() => {
      outer.dispatchEvent(new Event(MOTION_SETTLE_EVENT, { bubbles: true }));
    });
    expect(port.scrollTop).toBe(0);
    outer.toggleAttribute('data-gliding', false);
    // A list that has just arrived makes the same block glide: that moves the form into place.
    view.rerender(boardWith('m1', [{ ...SAMPLE, id: 'r1', name: 'Bob', text: 'Hi', sats: 0 }]));
    port.scrollTop = 0;
    outer.toggleAttribute('data-gliding', true);
    resize();
    expect(port.scrollTop).toBe(12);
    expect(port.hasAttribute(SCROLL_FOLLOW_ATTR)).toBe(true);
    act(() => {
      outer.dispatchEvent(new Event(MOTION_SETTLE_EVENT, { bubbles: true }));
    });
    expect(port.hasAttribute(SCROLL_FOLLOW_ATTR)).toBe(false);
    outer.toggleAttribute('data-gliding', false);
    // Once that move has ended, a later glide of the block is again someone else's.
    port.scrollTop = 0;
    port.dispatchEvent(new Event('scroll'));
    outer.toggleAttribute('data-gliding', true);
    resize();
    expect(port.scrollTop).toBe(0);
    outer.toggleAttribute('data-gliding', false);
    // The box right around the form glides (a line in the form folds in): the reveal follows again.
    const form = screen.getByLabelText('Your reaction').closest('form') as HTMLFormElement;
    const box = form.closest('[data-auto-height]') as HTMLElement;
    box.toggleAttribute('data-gliding', true);
    resize();
    expect(port.scrollTop).toBe(12);
    // Closed card: nothing left to reveal.
    view.rerender(board(null));
    act(() => {
      vi.advanceTimersByTime(MOTION_FOLD_MS);
    });
    port.scrollTop = 0;
    resize();
    expect(port.scrollTop).toBe(0);
    vi.useRealTimers();
    globalThis.ResizeObserver = previous;
  });

  it('follows a list whose height is measured only after the fold has ended', () => {
    const watches: { onResize: ResizeObserverCallback; observed: Element[] }[] = [];
    class FakeResizeObserver {
      readonly entry: { onResize: ResizeObserverCallback; observed: Element[] };

      constructor(onResize: ResizeObserverCallback) {
        this.entry = { onResize, observed: [] };
        watches.push(this.entry);
      }

      observe(target: Element): void {
        this.entry.observed.push(target);
      }

      disconnect(): void {}

      unobserve(): void {}
    }
    const previous = globalThis.ResizeObserver;
    globalThis.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;
    const board = (expandedId: string | null, replies: ForumMessage[] | null) => (
      <AppShell mode="fill">
        <ForumBoard
          messages={[SAMPLE]}
          error={false}
          loading={false}
          posting={false}
          draft=""
          onDraftChange={() => undefined}
          onPost={() => undefined}
          onRetry={() => undefined}
          formError={null}
          {...idleProps}
          expandedId={expandedId}
          replies={replies}
          repliesLoading={expandedId !== null && replies === null}
          {...modeProps('all')}
        />
      </AppShell>
    );
    const view = renderWithLocale(board(null, null));
    const port = document.querySelector('[data-scrollport]') as HTMLElement;
    view.rerender(board('m1', null));
    expect(port.hasAttribute(SCROLL_FOLLOW_ATTR)).toBe(true);
    // The list arrives while the fold still opens, and the fold ends before the browser has
    // measured the list.
    view.rerender(board('m1', [{ ...SAMPLE, id: 'r1', name: 'Bob', text: 'Hi', sats: 0 }]));
    const form = screen.getByLabelText('Your reaction').closest('form') as HTMLFormElement;
    const fold = form.closest('[data-collapse]') as HTMLElement;
    act(() => {
      fold.dispatchEvent(new Event(MOTION_SETTLE_EVENT, { bubbles: true }));
    });
    fold.setAttribute('data-collapse', 'open');
    expect(port.hasAttribute(SCROLL_FOLLOW_ATTR)).toBe(false);
    // Now it is measured, and the replies block glides to its height: still this list's move.
    const block = fold.querySelector('[data-auto-height]') as HTMLElement;
    block.toggleAttribute('data-gliding', true);
    const measure = (): void => {
      const watch = watches.findLast((entry) => entry.observed.includes(fold));
      act(() => {
        watch?.onResize([], {} as ResizeObserver);
      });
    };
    // The short fold stopped the page here (jsdom: a reveal moves the port by its 12px margin).
    port.scrollTop = 20;
    port.dispatchEvent(new Event('scroll'));
    measure();
    expect(port.hasAttribute(SCROLL_FOLLOW_ATTR)).toBe(true);
    expect(port.scrollTop).toBe(32);
    act(() => {
      block.dispatchEvent(new Event(MOTION_SETTLE_EVENT, { bubbles: true }));
    });
    block.toggleAttribute('data-gliding', false);
    expect(port.hasAttribute(SCROLL_FOLLOW_ATTR)).toBe(false);
    // A later glide of the block (a reply above opens its own controls) leaves the page alone.
    port.scrollTop = 20;
    port.dispatchEvent(new Event('scroll'));
    block.toggleAttribute('data-gliding', true);
    measure();
    expect(port.scrollTop).toBe(20);
    view.unmount();
    globalThis.ResizeObserver = previous;
  });

  it('scrolls again when the open reply form changes size', () => {
    const observed: Element[] = [];
    let disconnected = false;
    class FakeResizeObserver {
      constructor(private readonly onResize: ResizeObserverCallback) {
        void this.onResize;
      }

      observe(target: Element): void {
        observed.push(target);
        this.onResize([], this as unknown as ResizeObserver);
      }

      disconnect(): void {
        disconnected = true;
      }

      unobserve(): void {}
    }
    const previous = globalThis.ResizeObserver;
    globalThis.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;
    const view = renderWithLocale(
      <AppShell mode="fill">
        <ForumBoard
          messages={[SAMPLE]}
          error={false}
          loading={false}
          posting={false}
          draft=""
          onDraftChange={() => undefined}
          onPost={() => undefined}
          onRetry={() => undefined}
          formError={null}
          {...idleProps}
          expandedId="m1"
          replies={[]}
          {...modeProps('all')}
        />
      </AppShell>,
    );
    expect(observed.some((node) => node instanceof HTMLFormElement)).toBe(true);
    view.unmount();
    expect(disconnected).toBe(true);
    globalThis.ResizeObserver = previous;
  });

  it('keeps watching the reply form, disabled, behind the reaction pay sheet', () => {
    const observed: Element[] = [];
    class FakeResizeObserver {
      constructor(private readonly onResize: ResizeObserverCallback) {
        void this.onResize;
      }

      observe(target: Element): void {
        observed.push(target);
        this.onResize([], this as unknown as ResizeObserver);
      }

      disconnect(): void {}

      unobserve(): void {}
    }
    const previous = globalThis.ResizeObserver;
    globalThis.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;
    renderWithLocale(
      <AppShell mode="fill">
        <ForumBoard
          messages={[SAMPLE]}
          error={false}
          loading={false}
          posting={false}
          draft=""
          onDraftChange={() => undefined}
          onPost={() => undefined}
          onRetry={() => undefined}
          formError={null}
          {...idleProps}
          expandedId="m1"
          replies={[]}
          replyDraft="Hi Bob"
          replyAmountDraft="21"
          replyPayPreview="Hi Bob"
          payMessageId="m1"
          payHost="card"
          payInvoice={{ messageId: 'm1', pr: 'lnbc21n1example', amountSats: 21 }}
          {...modeProps('all')}
        />
      </AppShell>,
    );
    // The sheet draws itself in the frame's overlay, outside the board: the reveal keeps the
    // reaction form, which stays in place behind it, disabled, with the text kept.
    const sheet = screen.getByRole('dialog', { name: 'Send to Ada' });
    expect(sheet.closest('[data-message-id]')).toBeNull();
    expect(
      observed.some((node) => node instanceof HTMLElement && node.hasAttribute('data-pay-amount')),
    ).toBe(false);
    expect(observed.some((node) => node instanceof HTMLFormElement)).toBe(true);
    const field = screen.getByLabelText('Your reaction') as HTMLTextAreaElement;
    expect(field.value).toBe('Hi Bob');
    expect(field.disabled).toBe(true);
    expect(within(sheet).queryByText('Hi Bob')).toBeNull();
    globalThis.ResizeObserver = previous;
  });

  it('shows the typed fiat on a card reaction sheet, not the spot of the sats', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[]}
        replyDraft="Hi Bob"
        replyAmountDraft="21"
        replyPayPreview="Hi Bob"
        payMessageId="m1"
        payHost="card"
        payInvoice={{
          messageId: 'm1',
          pr: 'lnbc21n1example',
          amountSats: 21,
          figure: { code: 'USD', amount: '12' },
        }}
        rateDay={{
          sats: 100_000_000,
          usd: '100000.00',
          chf: '80000.00',
          eur: '90000.00',
          php: '5600000.00',
        }}
        {...modeProps('all')}
      />,
    );
    const sheet = screen.getByRole('dialog', { name: 'Send to Ada' });
    expect(within(sheet).getByText('$12.00')).toBeTruthy();
    expect(within(sheet).queryByText('$0.02')).toBeNull();
  });

  it('does not take the in-between scrolls of a followed move as the reader position', () => {
    const board = (withSheet: boolean) => (
      <AppShell mode="fill">
        <ForumBoard
          messages={[SAMPLE]}
          error={false}
          loading={false}
          posting={false}
          draft=""
          onDraftChange={() => undefined}
          onPost={() => undefined}
          onRetry={() => undefined}
          formError={null}
          {...idleProps}
          expandedId={withSheet ? 'm1' : null}
          replies={[]}
          {...(withSheet
            ? {
                payMessageId: 'm1' as const,
                payHost: 'card' as const,
                payInvoice: { messageId: 'm1', pr: 'lnbc21n1example', amountSats: 21 },
              }
            : {})}
          {...modeProps('all')}
        />
      </AppShell>
    );
    const view = renderWithLocale(board(false));
    const port = document.querySelector('[data-scrollport]') as HTMLElement;
    port.scrollTop = 30;
    port.dispatchEvent(new Event('scroll'));
    // Opening the card reveals its reaction form (jsdom: the port moves by its 12px margin).
    view.rerender(
      <AppShell mode="fill">
        <ForumBoard
          messages={[SAMPLE]}
          error={false}
          loading={false}
          posting={false}
          draft=""
          onDraftChange={() => undefined}
          onPost={() => undefined}
          onRetry={() => undefined}
          formError={null}
          {...idleProps}
          expandedId="m1"
          replies={[]}
          {...modeProps('all')}
        />
      </AppShell>,
    );
    expect(port.scrollTop).toBe(42);
    // The reveal follows the opening fold: its scroll events are not the reader's position.
    port.dispatchEvent(new Event('scroll'));
    expect(port.hasAttribute(SCROLL_FOLLOW_ATTR)).toBe(true);
    view.rerender(board(true));
    expect(port.scrollTop).toBe(30);
    view.unmount();
    // Leaving the page takes the mark off the port.
    expect(port.hasAttribute(SCROLL_FOLLOW_ATTR)).toBe(false);
  });

  it('does not pull the page back to the reaction form of a closing card', () => {
    vi.useFakeTimers();
    const board = (expandedId: string | null) => (
      <AppShell mode="fill">
        <ForumBoard
          messages={[SAMPLE]}
          error={false}
          loading={false}
          posting={false}
          draft=""
          onDraftChange={() => undefined}
          onPost={() => undefined}
          onRetry={() => undefined}
          formError={null}
          {...idleProps}
          expandedId={expandedId}
          replies={[]}
          {...modeProps('all')}
        />
      </AppShell>
    );
    const view = renderWithLocale(board(null));
    const port = document.querySelector('[data-scrollport]') as HTMLElement;
    const scrolls = vi.fn();
    port.addEventListener('scroll', scrolls);
    // Closed while the form still eases open: the follow ends where the page is, and the board
    // announces that resting position (jsdom: the reveal of the form moves the port by 12px).
    view.rerender(board('m1'));
    expect(port.scrollTop).toBe(12);
    expect(port.hasAttribute(SCROLL_FOLLOW_ATTR)).toBe(true);
    port.scrollTop = 30;
    view.rerender(board(null));
    expect(port.scrollTop).toBe(30);
    expect(port.hasAttribute(SCROLL_FOLLOW_ATTR)).toBe(false);
    expect(scrolls).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(MOTION_FOLD_MS);
    });
    // Closed once open and at rest: the folding form stays mounted, inert, and is not revealed.
    view.rerender(board('m1'));
    act(() => {
      vi.advanceTimersByTime(MOTION_FOLD_MS);
    });
    port.scrollTop = 0;
    port.dispatchEvent(new Event('scroll'));
    view.rerender(board(null));
    expect(screen.getByLabelText('Your reaction').closest('[inert]')).not.toBeNull();
    expect(port.scrollTop).toBe(0);
    vi.useRealTimers();
  });

  it('restores the scroll position when the pay sheet opens', () => {
    const board = (withSheet: boolean, replies: ForumMessage[]) => (
      <AppShell mode="fill">
        <ForumBoard
          messages={[SAMPLE]}
          error={false}
          loading={false}
          posting={false}
          draft=""
          onDraftChange={() => undefined}
          onPost={() => undefined}
          onRetry={() => undefined}
          formError={null}
          {...idleProps}
          expandedId="m1"
          replies={replies}
          replyDraft="Hi Bob"
          {...(withSheet
            ? {
                payMessageId: 'm1' as const,
                payHost: 'card' as const,
                payInvoice: { messageId: 'm1', pr: 'lnbc21n1example', amountSats: 21 },
              }
            : {})}
          {...modeProps('all')}
        />
      </AppShell>
    );
    const resized: ResizeObserverCallback[] = [];
    class FakeResizeObserver {
      constructor(private readonly onResize: ResizeObserverCallback) {
        resized.push(onResize);
      }

      observe(): void {}

      disconnect(): void {}

      unobserve(): void {}
    }
    const previous = globalThis.ResizeObserver;
    globalThis.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;
    vi.useFakeTimers();
    const view = renderWithLocale(board(false, []));
    const port = document.querySelector('[data-scrollport]');
    if (!(port instanceof HTMLElement)) {
      throw new Error('missing scrollport');
    }
    port.scrollTop = 48;
    port.dispatchEvent(new Event('scroll'));
    view.rerender(board(true, []));
    // The card's amount form opens in its fold under the note, with the sheet over the page.
    expect(document.querySelector('form[data-pay-amount]')).not.toBeNull();
    expect(screen.getByRole('dialog', { name: 'Send to Ada' })).toBeTruthy();
    expect(port.scrollTop).toBe(48);
    // The fold glides open, and the observer of the fold hears it.
    act(() => {
      for (const onResize of resized) {
        onResize([], {} as ResizeObserver);
      }
    });
    expect(port.scrollTop).toBe(48);
    view.rerender(board(true, [{ ...SAMPLE, id: 'r-extra', text: 'Later' }]));
    expect(port.scrollTop).toBe(48);
    vi.useRealTimers();
    globalThis.ResizeObserver = previous;
  });

  it('keeps the card pay sheet under a note when the reaction pay preview is absent', () => {
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[]}
        payMessageId="m1"
        payHost="card"
        payInvoice={{ messageId: 'm1', pr: 'lnbc21n1example', amountSats: 21 }}
        {...modeProps('all')}
      />,
    );
    // The card's amount form and its sheet, not the reaction pay sheet (no reaction text).
    expect(document.querySelector('form[data-pay-amount]')).not.toBeNull();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.getByRole('dialog', { name: 'Send to Ada' })).toBeTruthy();
    expect(screen.getByLabelText('Your reaction')).toBeTruthy();
  });
});

describe('revealReplyForm', () => {
  function box(bottom: number, height = bottom): DOMRect {
    return {
      bottom,
      top: bottom - height,
      left: 0,
      right: 0,
      width: 0,
      height,
      x: 0,
      y: bottom - height,
      toJSON: () => ({}),
    };
  }

  it('does nothing without a scroller or a form', () => {
    const form = document.createElement('form');
    const scroller = document.createElement('div');
    scroller.scrollTop = 4;
    revealReplyForm(null, form);
    revealReplyForm(scroller, null);
    expect(scroller.scrollTop).toBe(4);
  });

  it('scrolls only when the form hangs past the shell', () => {
    const scroller = document.createElement('div');
    const form = document.createElement('form');
    scroller.getBoundingClientRect = () => box(100);
    form.getBoundingClientRect = () => box(80, 20);
    revealReplyForm(scroller, form);
    expect(scroller.scrollTop).toBe(0);
    form.getBoundingClientRect = () => box(140, 20);
    revealReplyForm(scroller, form);
    expect(scroller.scrollTop).toBe(52);
  });
});

describe('revealPaySheet', () => {
  function box(top: number, bottom: number): DOMRect {
    return {
      bottom,
      top,
      left: 0,
      right: 0,
      width: 0,
      height: bottom - top,
      x: 0,
      y: top,
      toJSON: () => ({}),
    };
  }

  it('does nothing without a scroller or a sheet', () => {
    const sheet = document.createElement('div');
    const scroller = document.createElement('div');
    scroller.scrollTop = 4;
    revealPaySheet(null, sheet);
    revealPaySheet(scroller, null);
    expect(scroller.scrollTop).toBe(4);
  });

  it('leaves the scroll alone when the sheet top is already inside the shell', () => {
    const scroller = document.createElement('div');
    const sheet = document.createElement('div');
    scroller.scrollTop = 10;
    scroller.getBoundingClientRect = () => box(0, 400);
    sheet.getBoundingClientRect = () => box(80, 500);
    revealPaySheet(scroller, sheet);
    expect(scroller.scrollTop).toBe(10);
  });

  it('scrolls up when the sheet top sits above the shell', () => {
    const scroller = document.createElement('div');
    const sheet = document.createElement('div');
    scroller.scrollTop = 40;
    scroller.getBoundingClientRect = () => box(20, 400);
    sheet.getBoundingClientRect = () => box(0, 300);
    revealPaySheet(scroller, sheet);
    expect(scroller.scrollTop).toBe(20);
  });

  it('does not scroll when the sheet starts below the fold', () => {
    const scroller = document.createElement('div');
    const sheet = document.createElement('div');
    scroller.scrollTop = 0;
    scroller.getBoundingClientRect = () => box(0, 400);
    sheet.getBoundingClientRect = () => box(480, 900);
    revealPaySheet(scroller, sheet);
    expect(scroller.scrollTop).toBe(0);
  });
});

describe('ForumBoard in-app wallet pay', () => {
  function cardBoard(sparkInvoice: string | null): ReactElement {
    return (
      <ForumBoard
        messages={[{ ...SAMPLE, parentId: 'p1' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        payMessageId="m1"
        payInvoice={{ messageId: 'm1', pr: 'lnbc21n1example', amountSats: 21, sparkInvoice }}
        {...modeProps('all')}
      />
    );
  }

  beforeEach(() => {
    vi.mocked(payFromWallet).mockReset().mockResolvedValue(confirmResult());
  });

  afterEach(resetWallet);

  it('pays a gift from a ready wallet, with no invoice QR and no wallet-app button', async () => {
    setWalletUsable('ready');
    const send = vi.fn(async () => ({ kind: 'paid' as const }));
    vi.mocked(payFromWallet).mockResolvedValue(confirmResult(send));
    renderWithLocale(cardBoard(SPARK_INVOICE));
    const sheet = screen.getByRole('dialog', { name: 'Send to Ada' });
    const button = await within(sheet).findByRole('button', { name: 'Send ₿21' });
    expect(button.className).toContain('w-full');
    expect(screen.queryByText(/Fee ₿/)).toBeNull();
    expect(payFromWallet).toHaveBeenCalledWith({ type: 'input', input: SPARK_INVOICE });
    expectWalletOnly();
    fireEvent.click(button);
    expect(await screen.findByText('Paying from your wallet…')).toBeTruthy();
    expect(screen.queryByText('Waiting for payment…')).toBeNull();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('says Pay and post on the posting fee, and keeps Send on other invoices', async () => {
    setWalletUsable('ready');
    const send = vi.fn(async () => ({ kind: 'paid' as const }));
    vi.mocked(payFromWallet).mockResolvedValue(confirmResult(send));
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, parentId: 'p1' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        payMessageId="m1"
        payInvoice={{
          messageId: 'm1',
          pr: 'lnbc21n1example',
          amountSats: 21,
          sparkInvoice: SPARK_INVOICE,
          postsOnPay: true,
        }}
        {...modeProps('all')}
      />,
    );
    const button = await screen.findByRole('button', { name: /^Pay ₿21 and post/ });
    expect(button.textContent).toBe('Pay ₿21 and post');
    const sheet = screen.getByRole('dialog', { name: 'Pay to post' });
    // The posting fee has no amount form.
    expect(document.querySelector('[data-pay-amount]')).toBeNull();
    expect(within(sheet).queryByRole('button', { name: /^Send/ })).toBeNull();
    fireEvent.click(button);
    expect(send).toHaveBeenCalledTimes(1);
    cleanup();
    renderWithLocale(cardBoard(SPARK_INVOICE));
    expect(await screen.findByRole('button', { name: 'Send ₿21' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /and post/ })).toBeNull();
  });

  it('pays the payment request from the wallet without a sparkInvoice', async () => {
    setWalletUsable('ready');
    renderWithLocale(cardBoard(null));
    expect(await screen.findByRole('button', { name: 'Send ₿21' })).toBeTruthy();
    expect(payFromWallet).toHaveBeenCalledWith({ type: 'input', input: 'lnbc21n1example' });
    expectWalletOnly();
  });

  it('offers no other way to pay when the wallet is not configured', () => {
    setWalletUsable('disabled');
    renderWithLocale(cardBoard(SPARK_INVOICE));
    expect(screen.getByText(WALLET_UNAVAILABLE)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Send ₿/ })).toBeNull();
    expectWalletOnly();
    expect(payFromWallet).not.toHaveBeenCalled();
  });

  it('pays the posting fee in the composer sheet from the wallet', async () => {
    setWalletUsable('ready');
    vi.mocked(payFromWallet).mockResolvedValue(confirmResult(undefined, 1));
    renderWithLocale(
      <ForumBoard
        messages={null}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
        payMessageId="fee-note"
        payInvoice={{
          messageId: 'fee-note',
          pr: 'lnbc1',
          amountSats: 1,
          sparkInvoice: SPARK_INVOICE,
        }}
        replies={[{ ...SAMPLE, id: 'r1' }]}
      />,
    );
    // The composer sheet has no one to name: it reads Send.
    const sheet = screen.getByRole('dialog', { name: 'Send' });
    expect(within(sheet).getByRole('heading', { level: 2 }).textContent).toBe('Send');
    expect(await within(sheet).findByRole('button', { name: 'Send ₿1' })).toBeTruthy();
    expectWalletOnly();
  });

  describe('reaction form behind the reaction pay sheet', () => {
    function reactionBoard(
      open: boolean,
      onPayCancel: () => void = () => undefined,
      onToggleExpand: (messageId: string) => void = () => undefined,
    ): ReactElement {
      return (
        <ForumBoard
          messages={[SAMPLE]}
          error={false}
          loading={false}
          posting={false}
          draft=""
          onDraftChange={() => undefined}
          onPost={() => undefined}
          onRetry={() => undefined}
          formError={null}
          {...idleProps}
          onPayCancel={onPayCancel}
          onToggleExpand={onToggleExpand}
          expandedId="m1"
          replies={[]}
          replyDraft="Hi Bob"
          replyAmountDraft="21"
          replyPayPreview={open ? 'Hi Bob' : null}
          payMessageId={open ? 'm1' : null}
          payHost={open ? 'card' : null}
          payInvoice={open ? { messageId: 'm1', pr: 'lnbc21n1example', amountSats: 21 } : null}
          {...modeProps('all')}
        />
      );
    }

    it('stays disabled through the success step after the payment, then frees up', () => {
      vi.useFakeTimers();
      try {
        vi.mocked(useWalletPay).mockReturnValue(sentWalletPay());
        const view = renderWithLocale(reactionBoard(true));
        const field = screen.getByLabelText('Your reaction') as HTMLTextAreaElement;
        expect(field.disabled).toBe(true);
        view.rerender(reactionBoard(false));
        expect(field.disabled).toBe(true);
        act(() => {
          vi.advanceTimersByTime(PAY_SHEET_SUCCESS_MS);
        });
        expect(field.disabled).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });

    it('keeps the card as it is through the success step', () => {
      vi.useFakeTimers();
      try {
        vi.mocked(useWalletPay).mockReturnValue(sentWalletPay());
        const onToggleExpand = vi.fn();
        const view = renderWithLocale(reactionBoard(true, () => undefined, onToggleExpand));
        view.rerender(reactionBoard(false, () => undefined, onToggleExpand));
        fireEvent.click(screen.getByRole('button', { name: 'Hide reactions' }));
        expect(onToggleExpand).not.toHaveBeenCalled();
        act(() => {
          vi.advanceTimersByTime(PAY_SHEET_SUCCESS_MS);
        });
        fireEvent.click(screen.getByRole('button', { name: 'Hide reactions' }));
        expect(onToggleExpand).toHaveBeenCalledWith('m1');
      } finally {
        vi.useRealTimers();
      }
    });

    describe('two cards one after the other', () => {
      const cardB: ForumMessage = { ...SAMPLE, id: 'm2', accountId: 'acc-bea', name: 'Bea' };

      function deferredSend(): {
        send: () => Promise<WalletSendResult>;
        settle: (result: WalletSendResult) => void;
      } {
        let settle: (result: WalletSendResult) => void = () => undefined;
        const pending = new Promise<WalletSendResult>((resolve) => {
          settle = resolve;
        });
        return { send: vi.fn(() => pending), settle };
      }

      function twoCards(expanded: 'm1' | 'm2', open: boolean): ReactElement {
        return (
          <ForumBoard
            messages={[SAMPLE, cardB]}
            error={false}
            loading={false}
            posting={false}
            draft=""
            onDraftChange={() => undefined}
            onPost={() => undefined}
            onRetry={() => undefined}
            formError={null}
            {...idleProps}
            expandedId={expanded}
            replies={[]}
            replyDraft="Hi"
            replyAmountDraft="21"
            replyPayPreview={open ? 'Hi' : null}
            payMessageId={open ? expanded : null}
            payHost={open ? 'card' : null}
            payInvoice={
              open
                ? {
                    messageId: expanded,
                    pr: `lnbc21n1${expanded}`,
                    amountSats: 21,
                    sparkInvoice: `spark-${expanded}`,
                  }
                : null
            }
            {...modeProps('all')}
          />
        );
      }

      function field(): HTMLTextAreaElement {
        return screen.getByLabelText('Your reaction') as HTMLTextAreaElement;
      }

      afterEach(resetWallet);

      it("never lets card A's late failed send free card B's form through B's success step", async () => {
        setWalletUsable('ready');
        const a = deferredSend();
        const b = deferredSend();
        vi.mocked(payFromWallet)
          .mockReset()
          .mockResolvedValueOnce(confirmResult(a.send))
          .mockResolvedValueOnce(confirmResult(b.send));
        const view = renderWithLocale(twoCards('m1', true));
        fireEvent.click(await screen.findByRole('button', { name: /^Send ₿21/ }));
        // A's host closes while A's send is pending: A's form is held.
        view.rerender(twoCards('m1', false));
        expect(field().disabled).toBe(true);
        view.rerender(twoCards('m2', true));
        fireEvent.click(await screen.findByRole('button', { name: /^Send ₿21/ }));
        await act(async () => {
          a.settle({
            kind: 'failed',
            failure: {
              stage: 'send',
              reason: 'sdk_error',
              method: 'spark',
              amountSats: 21,
              feeSats: 0,
            },
          });
          b.settle({ kind: 'paid' });
          await Promise.resolve();
        });
        view.rerender(twoCards('m2', false));
        expect(await screen.findByText('Sent to Bea')).toBeTruthy();
        expect(field().disabled).toBe(true);
      });

      it("never lets card A's late paid send hold card B's form when B sent nothing", async () => {
        setWalletUsable('ready');
        const a = deferredSend();
        vi.mocked(payFromWallet)
          .mockReset()
          .mockResolvedValueOnce(confirmResult(a.send))
          .mockResolvedValueOnce(confirmResult());
        const view = renderWithLocale(twoCards('m1', true));
        fireEvent.click(await screen.findByRole('button', { name: /^Send ₿21/ }));
        view.rerender(twoCards('m1', false));
        view.rerender(twoCards('m2', true));
        await screen.findByRole('button', { name: /^Send ₿21/ });
        await act(async () => {
          a.settle({ kind: 'paid' });
          await Promise.resolve();
        });
        // B closes without a send: nothing to hold.
        view.rerender(twoCards('m2', false));
        expect(field().disabled).toBe(false);
        expect(screen.queryByText('Sent to Bea')).toBeNull();
      });
    });

    it('frees up at once when the member closes the sheet', () => {
      const onPayCancel = vi.fn();
      const view = renderWithLocale(reactionBoard(true, onPayCancel));
      const sheet = screen.getByRole('dialog', { name: 'Send to Ada' });
      fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
      expect(onPayCancel).toHaveBeenCalledTimes(1);
      view.rerender(reactionBoard(false, onPayCancel));
      expect((screen.getByLabelText('Your reaction') as HTMLTextAreaElement).disabled).toBe(false);
    });
  });

  it('passes the sparkInvoice to the reaction pay page', async () => {
    setWalletUsable('ready');
    renderWithLocale(
      <ForumBoard
        messages={[SAMPLE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        expandedId="m1"
        replies={[]}
        replyDraft="Hi Bob"
        replyAmountDraft="21"
        replyPayPreview="Hi Bob"
        payMessageId="m1"
        payHost="card"
        payInvoice={{
          messageId: 'm1',
          pr: 'lnbc21n1example',
          amountSats: 21,
          sparkInvoice: SPARK_INVOICE,
        }}
        {...modeProps('all')}
      />,
    );
    const sheet = screen.getByRole('dialog', { name: 'Send to Ada' });
    expect(await within(sheet).findByRole('button', { name: 'Send ₿21' })).toBeTruthy();
    expect(payFromWallet).toHaveBeenCalledWith({ type: 'input', input: SPARK_INVOICE });
  });

  it('shows Send ₿1 on a post and on a reply without a loaded account amount', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, accountId: 'acc-ada' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        readOnly
        onHeartTip={() => undefined}
        expandedId="m1"
        replies={[
          {
            ...SAMPLE,
            id: 'r1',
            name: 'Bob',
            accountId: 'acc-bob',
            parentId: 'm1',
            payable: true,
            sats: 0,
          },
        ]}
        {...modeProps('all')}
      />,
    );
    expect(screen.getAllByRole('button', { name: 'Send ₿1' })).toHaveLength(2);
    expect(screen.queryByText('Send ₿1')).toBeNull();
  });

  it.each([
    ['en', 'Send ₿21'],
    ['de', '₿21 senden'],
    ['es', 'Enviar ₿21'],
    ['fil', 'Magpadala ng ₿21'],
  ] as const)('names the stored heart amount in %s', (locale, label) => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, accountId: 'acc-ada' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        heartViewerId="acc_viewer"
        heartViewerSats={21}
        onHeartTip={() => undefined}
        {...modeProps('all')}
      />,
      locale,
    );
    const heart = screen.getByRole('button', { name: label });
    expect(heart.getAttribute('title')).toBe(label);
  });

  it('keeps the plain heart name without an account', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, accountId: 'acc-ada' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        heartViewerId="acc_viewer"
        onHeartTip={() => undefined}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByRole('button', { name: 'Send ₿1' })).toBeTruthy();
  });

  it('formats the named heart amount with the app grouping style', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, accountId: 'acc-ada' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        heartViewerId="acc_viewer"
        heartViewerSats={1_000}
        onHeartTip={() => undefined}
        {...modeProps('all')}
      />,
      'en',
    );
    const heart = screen.getByRole('button', { name: "Send ₿1'000" });
    expect(heart.getAttribute('title')).toBe("Send ₿1'000");
  });

  it('hides Send ₿1 on a post and a reply whose author cannot receive', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, accountId: 'acc-ada', payable: false }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        heartViewerId="acc-viewer"
        onHeartTip={() => undefined}
        expandedId="m1"
        replies={[
          {
            ...SAMPLE,
            id: 'r1',
            name: 'Bob',
            accountId: 'acc-bob',
            parentId: 'm1',
            payable: false,
            sats: 0,
          },
        ]}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByText('Bob')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Send ₿1' })).toBeNull();
  });

  it('hides Send ₿1 on the viewer own post and reply', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, accountId: 'acc-ada' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        heartViewerId="acc-ada"
        expandedId="m1"
        replies={[
          {
            ...SAMPLE,
            id: 'r1',
            name: 'Ada',
            accountId: 'acc-ada',
            parentId: 'm1',
            payable: true,
            sats: 0,
          },
        ]}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Send ₿1' })).toBeNull();
  });

  it('does not hide Send ₿1 when only viewerAccountId matches the author', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, accountId: 'acc-ada' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        viewerAccountId="acc-ada"
        onHeartTip={() => undefined}
        expandedId="m1"
        replies={[
          {
            ...SAMPLE,
            id: 'r1',
            name: 'Ada',
            accountId: 'acc-ada',
            parentId: 'm1',
            payable: true,
            sats: 0,
          },
        ]}
        {...modeProps('all')}
      />,
    );
    expect(screen.getAllByRole('button', { name: 'Send ₿1' })).toHaveLength(2);
    expect(screen.queryByText('Send ₿1')).toBeNull();
  });

  it('shows the balance sentence without +1 when needsBalance', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, accountId: 'acc-ada' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        viewerAccountId="acc-viewer"
        onHeartTip={() => undefined}
        heartTipViews={{
          m1: { pressed: false, plusOne: false, needsBalance: true },
        }}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe('A Bitcoin balance is required for this.');
    expect(screen.queryByText('+1')).toBeNull();
  });

  it('shows +1 when the heart is paid', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, accountId: 'acc-ada' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        viewerAccountId="acc-viewer"
        onHeartTip={() => undefined}
        heartTipViews={{
          m1: { pressed: true, plusOne: true, needsBalance: false },
        }}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByText('+1')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Send ₿1' }).querySelector('svg')?.getAttribute('fill'),
    ).toBe('currentColor');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('calls onHeartTip with the message id when Send ₿1 is clicked', () => {
    const onHeartTip = vi.fn();
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, accountId: 'acc-ada' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        heartViewerId="acc-viewer"
        onHeartTip={onHeartTip}
        {...modeProps('all')}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Send ₿1' }));
    expect(screen.queryByText('Send ₿1')).toBeNull();
    expect(onHeartTip).toHaveBeenCalledWith('m1');
  });

  it('hides Send ₿1 on a board without onHeartTip', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, accountId: 'acc-ada' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        heartViewerId="acc-viewer"
        {...modeProps('all')}
      />,
    );
    expect(screen.getByText(SAMPLE.text)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Send ₿1' })).toBeNull();
  });

  it('shows the server heart count to the right of the icon', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, accountId: 'acc-ada', heartCount: 4 }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        onHeartTip={() => undefined}
        {...modeProps('all')}
      />,
    );
    const heart = screen.getByRole('button', { name: 'Send ₿1' });
    expect(heart.parentElement?.nextElementSibling?.textContent).toBe('4');
  });

  it('fills the icon when hearted without a view', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, accountId: 'acc-ada', hearted: true }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        onHeartTip={() => undefined}
        {...modeProps('all')}
      />,
    );
    const heart = screen.getByRole('button', { name: 'Send ₿1' });
    expect(heart.querySelector('svg')?.getAttribute('fill')).toBe('currentColor');
    expect(heart.className.split(' ')).toContain('text-app-accent');
    expect(heart.className.split(' ')).not.toContain('scale-110');
  });

  it('adds extra onto the server heart count', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, accountId: 'acc-ada', heartCount: 4 }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        onHeartTip={() => undefined}
        heartTipViews={{
          m1: { pressed: true, plusOne: false, needsBalance: false, extra: 2 },
        }}
        {...modeProps('all')}
      />,
    );
    const heart = screen.getByRole('button', { name: 'Send ₿1' });
    expect(heart.parentElement?.nextElementSibling?.textContent).toBe('6');
  });

  it('shows +1 when plusOne and keeps the button labelled Send ₿1', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, accountId: 'acc-ada' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        onHeartTip={() => undefined}
        heartTipViews={{
          m1: { pressed: true, plusOne: true, needsBalance: false, extra: 1 },
        }}
        {...modeProps('all')}
      />,
    );
    expect(screen.getByText('+1')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Send ₿1' })).toBeTruthy();
    expect(screen.queryByText('Send ₿1')).toBeNull();
  });

  it('shows the count 0 when heartCount is 0 and there is no extra', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, accountId: 'acc-ada' }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        onHeartTip={() => undefined}
        {...modeProps('all')}
      />,
    );
    const heart = screen.getByRole('button', { name: 'Send ₿1' });
    expect(heart.parentElement?.nextElementSibling?.textContent).toBe('0');
  });

  it('hides the heart and the count without onHeartTip, on the own note, when not payable, and when deleted', () => {
    const { rerender } = renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, accountId: 'acc-ada', heartCount: 4 }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        {...modeProps('all')}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Send ₿1' })).toBeNull();
    expect(screen.queryByText('4')).toBeNull();

    rerender(
      <LocaleProvider locale="en" messages={getCatalog('en')}>
        <ThemeProvider>
          <ForumBoard
            messages={[{ ...SAMPLE, accountId: 'acc-ada', heartCount: 4 }]}
            error={false}
            loading={false}
            posting={false}
            draft=""
            onDraftChange={() => undefined}
            onPost={() => undefined}
            onRetry={() => undefined}
            formError={null}
            {...idleProps}
            heartViewerId="acc-ada"
            onHeartTip={() => undefined}
            {...modeProps('all')}
          />
        </ThemeProvider>
      </LocaleProvider>,
    );
    expect(screen.queryByRole('button', { name: 'Send ₿1' })).toBeNull();
    expect(screen.queryByText('4')).toBeNull();

    rerender(
      <LocaleProvider locale="en" messages={getCatalog('en')}>
        <ThemeProvider>
          <ForumBoard
            messages={[{ ...SAMPLE, accountId: 'acc-ada', payable: false, heartCount: 4 }]}
            error={false}
            loading={false}
            posting={false}
            draft=""
            onDraftChange={() => undefined}
            onPost={() => undefined}
            onRetry={() => undefined}
            formError={null}
            {...idleProps}
            onHeartTip={() => undefined}
            {...modeProps('all')}
          />
        </ThemeProvider>
      </LocaleProvider>,
    );
    expect(screen.queryByRole('button', { name: 'Send ₿1' })).toBeNull();
    expect(screen.queryByText('4')).toBeNull();

    rerender(
      <LocaleProvider locale="en" messages={getCatalog('en')}>
        <ThemeProvider>
          <ForumBoard
            messages={[
              {
                ...SAMPLE,
                accountId: 'acc-ada',
                deletedAt: '2026-08-29T15:00:00.000Z',
                heartCount: 4,
              },
            ]}
            error={false}
            loading={false}
            posting={false}
            draft=""
            onDraftChange={() => undefined}
            onPost={() => undefined}
            onRetry={() => undefined}
            formError={null}
            {...idleProps}
            onHeartTip={() => undefined}
            {...modeProps('all')}
          />
        </ThemeProvider>
      </LocaleProvider>,
    );
    expect(screen.queryByRole('button', { name: 'Send ₿1' })).toBeNull();
    expect(screen.queryByText('4')).toBeNull();
  });

  it('scales only while plusOne; hearted without plusOne is filled and accent', () => {
    renderWithLocale(
      <ForumBoard
        messages={[{ ...SAMPLE, accountId: 'acc-ada', hearted: true }]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        onHeartTip={() => undefined}
        heartTipViews={{
          m1: { pressed: true, plusOne: true, needsBalance: false, extra: 1 },
        }}
        {...modeProps('all')}
      />,
    );
    const withPlusOne = screen.getByRole('button', { name: 'Send ₿1' });
    expect(withPlusOne.className.split(' ')).toContain('scale-110');
    expect(withPlusOne.className.split(' ')).toContain('text-app-accent');
  });
});

describe('ForumBoard writer', () => {
  /** `matchMedia` answering a coarse (touch) or fine primary pointer. */
  function stubPointer(coarse: boolean): void {
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: query.includes('pointer: coarse') && coarse,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      })),
    );
  }

  /** The forum home: a board with a writer whose state lives in the parent, as on `/welcome`. */
  function renderHome(
    props: Partial<ForumBoardProps> = {},
    startOpen = false,
  ): ReturnType<typeof renderWithLocale> & {
    rerenderHome: (next: Partial<ForumBoardProps>) => void;
    onOpen: ReturnType<typeof vi.fn>;
    setOpen: (open: boolean) => void;
  } {
    let setProps: (next: Partial<ForumBoardProps>) => void = () => undefined;
    let setWriterOpen: (open: boolean) => void = () => undefined;
    const onOpen = vi.fn();
    function Home(): ReactElement {
      const [current, setCurrent] = useState(props);
      const [open, setOpen] = useState(startOpen);
      setProps = setCurrent;
      setWriterOpen = setOpen;
      return (
        <AppShell mode="fill">
          <ForumBoard
            messages={[SAMPLE]}
            error={false}
            loading={false}
            posting={false}
            draft=""
            onDraftChange={() => undefined}
            onPost={() => undefined}
            onRetry={() => undefined}
            formError={null}
            allowAsk
            composeIntent="post"
            {...idleProps}
            {...modeProps('all')}
            writer={{
              open,
              onOpen: () => {
                onOpen();
                setOpen(true);
              },
              onClose: () => {
                setOpen(false);
              },
            }}
            {...current}
          />
        </AppShell>
      );
    }
    const view = renderWithLocale(<Home />);
    return {
      ...view,
      onOpen,
      rerenderHome: (next) => {
        act(() => {
          setProps(next);
        });
      },
      setOpen: (open) => {
        act(() => {
          setWriterOpen(open);
        });
      },
    };
  }

  /** The writer layer, or null while it is closed. */
  function writerLayer(container: HTMLElement): HTMLElement | null {
    return container.querySelector('[data-app-body] > .contents > [data-scrollport]');
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('leaves every other ForumBoard as it was, even on a touch device', () => {
    stubPointer(true);
    renderWithLocale(
      <AppShell mode="fill">
        <ForumBoard
          messages={[SAMPLE]}
          error={false}
          loading={false}
          posting={false}
          draft=""
          onDraftChange={() => undefined}
          onPost={() => undefined}
          onRetry={() => undefined}
          formError="empty"
          allowAsk
          composeIntent="post"
          {...idleProps}
          {...modeProps('all')}
        />
      </AppShell>,
    );
    const field = screen.getByRole('textbox', { name: 'Your message' });
    const form = field.closest('form')!;
    const root = form.closest('[class*="border-t"]') as HTMLElement;
    expect(root.className).toBe(
      'flex w-full min-w-0 flex-col gap-4 overscroll-y-contain border-t border-app-border pt-6',
    );
    expect(screen.getByRole('group', { name: 'Compose' }).parentElement).toBe(root);
    expect(form.closest('.sunday-write-field')!.parentElement).toBe(root);
    expect((form.firstElementChild as HTMLElement).className).toBe('flex items-center gap-2');
    expect(field.className).not.toContain('pointer-coarse');
    expect(screen.getByRole('button', { name: 'Post' }).className).not.toContain('pointer-coarse');
    expect(form.hasAttribute('data-writing-composer')).toBe(false);
    expect(document.querySelector('[data-writing-composer]')).toBeNull();
    expect(root.contains(screen.getByRole('alert'))).toBe(true);
    expect(screen.queryByRole('heading', { name: 'Send a post' })).toBeNull();
  });

  it('shows no composer, Post / Ask pill or composer error on the page while the writer is closed', () => {
    const { container } = renderHome({ formError: 'empty' });
    expect(screen.queryByRole('textbox', { name: 'Your message' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Compose' })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(writerLayer(container)).toBeNull();
    // The laws hint, the view filter and the feed stay where they were.
    expect(screen.getByText(getCatalog('en')['forum.laws1'])).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Forum view' })).toBeTruthy();
    expect(screen.getByText(SAMPLE.text)).toBeTruthy();
  });

  it('opens over the frame body with the title, the pill and the composer, and focuses the field', () => {
    stubPointer(true);
    const view = renderHome({ formError: 'empty' });
    view.setOpen(true);
    const layer = writerLayer(view.container)!;
    expect(layer).not.toBeNull();
    expect(layer.className).toBe(
      "min-h-0 min-w-0 absolute inset-0 z-30 rounded-b-3xl bg-app-card [html[data-menu-sheet='1']_&]:hidden",
    );
    const inner = layer.firstElementChild as HTMLElement;
    expect(inner.hasAttribute('data-writing-composer')).toBe(true);
    expect(inner.className).toBe('flex flex-col gap-4 px-5 pt-6 pb-6');
    const heading = within(layer).getByRole('heading', { name: 'Send a post' });
    expect(heading.className).toBe('text-center text-base font-semibold text-app-fg');
    const pill = within(layer).getByRole('group', { name: 'Compose' });
    const field = within(layer).getByRole('textbox', { name: 'Your message' });
    expect(heading.compareDocumentPosition(pill) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(pill.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.activeElement).toBe(field);
    // The same two rows on a touch device: the photo icon row, then the field with send.
    const photoRow = field.closest('form')!.firstElementChild as HTMLElement;
    expect(photoRow.className).toBe('flex items-center gap-2');
    expect(photoRow.contains(within(layer).getByRole('button', { name: 'Take a photo' }))).toBe(
      true,
    );
    expect(
      photoRow.contains(within(layer).getByRole('button', { name: 'Add a photo or video' })),
    ).toBe(true);
    expect(photoRow.contains(field)).toBe(false);
    const post = within(layer).getByRole('button', { name: 'Post' });
    expect(photoRow.contains(post)).toBe(false);
    const textRow = [...(photoRow.parentElement?.children ?? [])].find((child) =>
      child.contains(field),
    ) as HTMLElement;
    expect(textRow.contains(field)).toBe(true);
    expect(textRow.contains(post)).toBe(true);
    expect(field.compareDocumentPosition(post) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(field.className).not.toContain('pointer-coarse:');
    expect(within(layer).getByRole('button', { name: 'Post' }).className).not.toContain(
      'pointer-coarse:',
    );
    expect(within(layer).getByRole('alert').textContent).toBe(getCatalog('en')['forum.errorEmpty']);
    // The feed stays on the page under the writer.
    expect(layer.contains(screen.getByText(SAMPLE.text))).toBe(false);
    expect(document.querySelector('[data-scroll-page]')!.contains(layer)).toBe(false);
  });

  it('shows a chosen place on its own line between the photo row and the text field', () => {
    const view = renderHome(
      {
        placeDraft: { lat: 1, lng: 2, label: 'Stall' },
        onPlaceDraftChange: () => undefined,
      },
      true,
    );
    const layer = writerLayer(view.container)!;
    const stall = within(layer).getByText('Stall');
    const placeButton = within(layer).getByRole('button', { name: 'Add a place' });
    const field = within(layer).getByRole('textbox', {
      name: getCatalog('en')['forum.composerLabel'],
    });
    const form = field.closest('form')!;
    const photoRow = form.firstElementChild as HTMLElement;
    const textRow = [...form.children].find((child) => child.contains(field)) as HTMLElement;
    expect(photoRow.contains(placeButton)).toBe(true);
    expect(photoRow.compareDocumentPosition(stall) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(stall.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(form.contains(stall)).toBe(true);
    expect(photoRow.contains(stall)).toBe(false);
    expect(textRow.contains(stall)).toBe(false);
  });

  it('titles the writer Ask for money and shows the Ask wizard when Ask is chosen', () => {
    const view = renderHome({ composeIntent: 'ask' }, true);
    const layer = writerLayer(view.container)!;
    expect(within(layer).getByRole('heading', { name: 'Ask for money' })).toBeTruthy();
    expect(within(layer).getByText('How much?')).toBeTruthy();
    expect(within(layer).queryByRole('textbox', { name: 'Your message' })).toBeNull();
  });

  /** The amount form of the open pay slot: it sits where the slot is placed (writer or page). */
  function payAmountForm(): HTMLElement {
    const forms = document.querySelectorAll<HTMLElement>(
      'form[data-pay-amount]:not([data-collapse][inert] *)',
    );
    expect(forms).toHaveLength(1);
    return forms[0] as HTMLElement;
  }

  it('hosts the posting-fee sheet on the page, not in the writer, and a loose amount box on the page', () => {
    const composer = renderHome(
      {
        payMessageId: 'fee-note',
        payHost: 'composer',
        payInvoice: { messageId: 'fee-note', pr: 'lnbc1', amountSats: 1, postsOnPay: true },
      },
      true,
    );
    // The posting fee has no amount box; its sheet draws over the frame, outside the writer.
    const sheet = screen.getByRole('dialog', { name: 'Pay to post' });
    expect(within(sheet).getByText(WALLET_UNAVAILABLE)).toBeTruthy();
    expect(writerLayer(composer.container)!.contains(sheet)).toBe(false);
    expect(document.querySelector('form[data-pay-amount]')).toBeNull();
    // Its host is on the page, so a paid post that closes the writer keeps it for the success step.
    const host = document.querySelector('[data-scroll-page] [data-collapse]:not([inert])');
    expect(host).not.toBeNull();
    expect(writerLayer(composer.container)!.contains(host)).toBe(false);
    composer.setOpen(false);
    expect(screen.getByRole('dialog', { name: 'Pay to post' })).toBe(sheet);
    composer.unmount();
    const loose = renderHome(
      {
        payMessageId: 'elsewhere',
        payInvoice: { messageId: 'elsewhere', pr: 'lnbc1', amountSats: 1 },
      },
      true,
    );
    const form = payAmountForm();
    expect(writerLayer(loose.container)!.contains(form)).toBe(false);
    expect(document.querySelector('[data-scroll-page]')!.contains(form)).toBe(true);
    expect(screen.getByText(WALLET_UNAVAILABLE)).toBeTruthy();
    // A tap in the loose amount box stays in it.
    const stop = vi.spyOn(Event.prototype, 'stopPropagation');
    fireEvent.click(form);
    expect(stop).toHaveBeenCalled();
    stop.mockRestore();
  });

  it('keeps a composer pay slot opened with the writer closed on the page, also once the writer opens', () => {
    const view = renderHome({
      payMessageId: 'fee-note',
      payHost: 'composer',
      payInvoice: { messageId: 'fee-note', pr: 'lnbc1', amountSats: 1 },
    });
    const page = document.querySelector('[data-scroll-page]')!;
    const form = payAmountForm();
    expect(page.contains(form)).toBe(true);
    view.setOpen(true);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(payAmountForm()).toBe(form);
    expect(page.contains(form)).toBe(true);
  });

  it('takes a compose request on an open writer without a text field (Ask for money)', () => {
    const view = renderHome({ composeIntent: 'ask' }, true);
    act(() => {
      requestForumCompose();
    });
    expect(view.onOpen).not.toHaveBeenCalled();
    expect(consumePendingForumCompose()).toBe(false);
  });

  it('opens the closed writer on a compose request and focuses its field', () => {
    const view = renderHome();
    act(() => {
      requestForumCompose();
    });
    expect(view.onOpen).toHaveBeenCalledTimes(1);
    expect(consumePendingForumCompose()).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Your message' }));
  });

  it('focuses the open writer on a compose request without moving the page', () => {
    const view = renderHome({}, true);
    const port = document.querySelector('[data-scroll-page]')!.parentElement as HTMLElement;
    let top = 40;
    Object.defineProperty(port, 'scrollTop', {
      configurable: true,
      get: () => top,
      set: (value: number) => {
        top = value;
      },
    });
    const field = screen.getByRole('textbox', { name: 'Your message' });
    field.blur();
    act(() => {
      requestForumCompose();
    });
    expect(view.onOpen).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field);
    expect(top).toBe(40);
  });

  it('opens the writer for a compose request left pending before it mounted', () => {
    requestForumCompose();
    const view = renderHome();
    expect(view.onOpen).toHaveBeenCalledTimes(1);
    expect(consumePendingForumCompose()).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Your message' }));
  });

  it('takes a compose request left pending for a writer that is already open at mount', () => {
    requestForumCompose();
    const view = renderHome({}, true);
    expect(view.onOpen).toHaveBeenCalledTimes(1);
    expect(consumePendingForumCompose()).toBe(false);
    expect(screen.getByRole('textbox', { name: 'Your message' })).toBeTruthy();
  });

  it('does not pull to refresh while the writer is open', () => {
    const onRefresh = vi.fn();
    const view = renderHome({ onRefresh }, true);
    fireEvent.touchStart(window, { touches: [{ clientY: 100 }] });
    fireEvent.touchMove(window, { touches: [{ clientY: 180 }] });
    fireEvent.touchEnd(window);
    expect(onRefresh).not.toHaveBeenCalled();
    view.setOpen(false);
    fireEvent.touchStart(window, { touches: [{ clientY: 100 }] });
    fireEvent.touchMove(window, { touches: [{ clientY: 180 }] });
    fireEvent.touchEnd(window);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('closes on the owner and keeps nothing of the writer on the page', () => {
    const view = renderHome({}, true);
    expect(writerLayer(view.container)).not.toBeNull();
    view.setOpen(false);
    expect(writerLayer(view.container)).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Your message' })).toBeNull();
    view.rerenderHome({ draft: 'Kept draft' });
    view.setOpen(true);
    expect(screen.getByRole('textbox', { name: 'Your message' })).toHaveProperty(
      'value',
      'Kept draft',
    );
  });
});

describe('ForumBoard loan block', () => {
  const LOAN: ForumMessage = {
    ...SAMPLE,
    id: 'loan1',
    name: 'Maria',
    accountId: 'acc-maria',
    text: 'A new burner for the stall',
    sats: 10_500,
    goalSats: 21_000,
    goalRepayable: true,
    goalTermDays: 30,
  };

  function board(props: Partial<ForumBoardProps> = {}): ReactElement {
    return (
      <ForumBoard
        messages={[LOAN]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        viewerAccountId="acc-ada"
        {...modeProps('all')}
        {...props}
      />
    );
  }

  afterEach(() => {
    delete document.documentElement.dataset['localSunday'];
  });

  /** A host that opens and closes the card in the same click, unless it refuses to. */
  function Host({
    refuse = false,
    repliesLoading = false,
    replies = null,
  }: {
    refuse?: boolean;
    repliesLoading?: boolean;
    replies?: ForumMessage[] | null;
  }): ReactElement {
    const [expandedId, setExpandedId] = useState<string | null>(null);
    return board({
      expandedId,
      repliesLoading,
      replies,
      onToggleExpand: (id) => {
        if (!refuse) {
          setExpandedId((current) => (current === id ? null : id));
        }
      },
    });
  }

  function amountField(): HTMLElement | null {
    return document.getElementById('forum-reply-amount');
  }

  it('opens the money reaction from Lend and puts the focus in its amount field', () => {
    const view = renderWithLocale(<Host repliesLoading />);
    expect(screen.getByRole('region', { name: 'Loan request' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Lend' }));
    expect(screen.getByRole('button', { name: 'Hide reactions' })).toBeTruthy();
    expect(document.activeElement).not.toBe(amountField());
    view.rerender(<Host replies={[]} />);
    expect(document.activeElement).toBe(amountField());
    expect(screen.getByLabelText('Amount to lend')).toBe(amountField());
  });

  it('hides every contribution entry point on an unexpanded closed loan card', () => {
    const onPayOpen = vi.fn();
    const onHeartTip = vi.fn();
    renderWithLocale(
      board({
        messages: [{ ...LOAN, goalClosedAt: '2026-10-03T10:00:00.000Z' }],
        onPayOpen,
        onHeartTip,
      }),
    );
    expect(screen.getByRole('region', { name: 'Loan request' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Lend' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send ₿1' })).toBeNull();
    expect(screen.queryByLabelText('Amount to lend')).toBeNull();
    expect(onPayOpen).not.toHaveBeenCalled();
    expect(onHeartTip).not.toHaveBeenCalled();
  });

  it('cancels and hides a contribution sheet when its loan is already closed', () => {
    const onPayCancel = vi.fn();
    renderWithLocale(
      board({
        messages: [{ ...LOAN, goalClosedAt: '2026-10-03T10:00:00.000Z' }],
        expandedId: 'loan1',
        replies: [],
        payMessageId: 'loan1',
        payHost: 'card',
        payDraft: '210',
        payInvoice: { messageId: 'loan1', pr: 'lnbc1', amountSats: 210 },
        replyPayPreview: 'Count me in!',
        onPayCancel,
      }),
    );
    expect(onPayCancel).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
    expect(screen.queryByLabelText('Amount to lend')).toBeNull();
    expect(document.querySelector('[data-loan-notice]')).toBeNull();
  });

  it('posts a free text reaction after an expanded loan refreshes to closed', () => {
    const freeReaction = vi.fn();
    const paidReply = vi.fn();

    function RefreshingLoan({ closed }: { closed: boolean }): ReactElement {
      const [amount, setAmount] = useState('');
      return board({
        messages: [
          {
            ...LOAN,
            ...(closed ? { goalClosedAt: '2026-10-03T10:00:00.000Z' } : {}),
          },
        ],
        expandedId: 'loan1',
        replies: [],
        replyDraft: 'Count me in!',
        replyAmountDraft: amount,
        onReplyAmountDraftChange: setAmount,
        onReplyPost: () => {
          if (amount === '') {
            freeReaction();
          } else {
            paidReply();
          }
        },
      });
    }

    const view = renderWithLocale(<RefreshingLoan closed={false} />);
    const amount = screen.getByLabelText('Amount to lend') as HTMLInputElement;
    fireEvent.change(amount, { target: { value: '210' } });
    expect(amount.value).toBe('210');
    view.rerender(<RefreshingLoan closed />);
    expect(screen.queryByLabelText('Amount to lend')).toBeNull();
    const reactionForm = screen.getByLabelText('Your reaction').closest('form');
    expect(reactionForm).not.toBeNull();
    fireEvent.click(within(reactionForm as HTMLFormElement).getByRole('button', { name: 'Post' }));
    expect(freeReaction).toHaveBeenCalledTimes(1);
    expect(paidReply).not.toHaveBeenCalled();
  });

  it('focuses the amount field of an open card and reveals its form in the scrollport', () => {
    const onToggleExpand = vi.fn();
    renderWithLocale(
      <AppShell mode="fill">
        {board({ onToggleExpand, expandedId: 'loan1', replies: [] })}
      </AppShell>,
    );
    const port = document.querySelector('[data-scrollport]');
    if (!(port instanceof HTMLElement)) {
      throw new Error('missing scrollport');
    }
    const form = amountField()?.closest('form');
    if (!(form instanceof HTMLElement)) {
      throw new Error('missing reaction form');
    }
    vi.spyOn(port, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 300));
    vi.spyOn(form, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 500, 400, 100));
    let top = 0;
    Object.defineProperty(port, 'scrollTop', {
      configurable: true,
      get: () => top,
      set: (value: number) => {
        top = value;
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lend' }));
    expect(onToggleExpand).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(amountField());
    expect(top).toBeGreaterThan(0);
  });

  it('drops the Lend intent when the card is closed before its form is ready', () => {
    const view = renderWithLocale(<Host repliesLoading />);
    fireEvent.click(screen.getByRole('button', { name: 'Lend' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lend' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hide reactions' }));
    view.rerender(<Host replies={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    expect(amountField()).not.toBeNull();
    expect(document.activeElement).not.toBe(amountField());
  });

  it('drops the Lend intent when the host refuses to open the card', () => {
    const view = renderWithLocale(<Host refuse replies={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Lend' }));
    expect(amountField()).toBeNull();
    view.rerender(<Host replies={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show reactions' }));
    expect(amountField()).not.toBeNull();
    expect(document.activeElement).not.toBe(amountField());
  });

  it('drops the Lend focus when the amount field cannot take it', () => {
    const view = renderWithLocale(board({ expandedId: 'loan1', replies: [], replyPosting: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Lend' }));
    expect(document.activeElement).not.toBe(document.getElementById('forum-reply-amount'));
    view.rerender(board({ expandedId: 'loan1', replies: [], replyPosting: false }));
    expect(document.activeElement).not.toBe(document.getElementById('forum-reply-amount'));
  });

  it.each([
    ['on the viewer’s own loan', { viewerAccountId: 'acc-maria' }, LOAN],
    ['on a read-only board', { readOnly: true }, LOAN],
    ['when the author cannot receive', {}, { ...LOAN, payable: false }],
    ['on a deleted loan', {}, { ...LOAN, deletedAt: '2026-09-01T00:00:00.000Z' }],
  ])('offers no Lend %s', (_label, props, message) => {
    renderWithLocale(board({ ...props, messages: [message] }));
    expect(screen.getByRole('region', { name: 'Loan request' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Lend' })).toBeNull();
  });

  it('offers no Lend on the local Sunday', () => {
    document.documentElement.dataset['localSunday'] = '1';
    renderWithLocale(board());
    expect(screen.queryByRole('button', { name: 'Lend' })).toBeNull();
  });

  it('keeps the plain amount label on a loan that is already full', () => {
    renderWithLocale(
      board({
        messages: [{ ...LOAN, sats: 21_000, goalFundedAt: '2026-09-01T10:00:00.000Z' }],
        expandedId: 'loan1',
        replies: [],
      }),
    );
    expect(screen.getByLabelText('Amount')).toBe(document.getElementById('forum-reply-amount'));
    expect(screen.queryByLabelText('Amount to lend')).toBeNull();
  });

  it('lets the funding time of the api decide between lending and a gift on a fiat loan', () => {
    const fiatLoan = {
      ...LOAN,
      goalCurrency: 'USD' as const,
      goalAmount: '20',
    };
    const state = (): string | null =>
      screen.getByRole('region', { name: 'Loan request' }).getAttribute('data-loan-block');
    const notice = (): string | null | undefined =>
      document.querySelector('[data-loan-notice]')?.getAttribute('data-loan-notice');
    const expectLending = (): void => {
      expect(state()).toBe('collecting');
      expect(screen.getByRole('button', { name: 'Lend' })).toBeTruthy();
      expect(screen.getByLabelText('Amount to lend')).toBe(
        document.getElementById('forum-reply-amount'),
      );
      expect(screen.queryByLabelText('Amount')).toBeNull();
      expect(notice()).toBe('lend');
    };
    const expectGift = (): void => {
      expect(state()).toBe('funded');
      expect(screen.queryByRole('button', { name: 'Lend' })).toBeNull();
      expect(screen.getByLabelText('Amount')).toBe(document.getElementById('forum-reply-amount'));
      expect(screen.queryByLabelText('Amount to lend')).toBeNull();
      expect(notice()).toBe('full');
    };
    // Many sats (past goalSats) but the dollars are still short: it still collects.
    const view = renderWithLocale(
      board({
        messages: [{ ...fiatLoan, sats: 21_000, amountUsd: '10.00' }],
        expandedId: 'loan1',
        replies: [],
      }),
    );
    expectLending();
    // Full dollars without the funding time: the app does not decide it on its own.
    view.rerender(
      board({
        messages: [{ ...fiatLoan, sats: 5_000, amountUsd: '20.00' }],
        expandedId: 'loan1',
        replies: [],
      }),
    );
    expectLending();
    // Funded by the api, with few sats: full.
    view.rerender(
      board({
        messages: [
          {
            ...fiatLoan,
            sats: 5_000,
            amountUsd: '20.00',
            goalFundedAt: '2026-09-01T10:00:00.000Z',
          },
        ],
        expandedId: 'loan1',
        replies: [],
      }),
    );
    expectGift();
    // Funded under the earlier sats rule, with short dollars: stays full.
    view.rerender(
      board({
        messages: [
          {
            ...fiatLoan,
            sats: 21_000,
            amountUsd: '19.40',
            goalFundedAt: '2026-09-01T10:00:00.000Z',
          },
        ],
        expandedId: 'loan1',
        replies: [],
      }),
    );
    expectGift();
  });

  it('words the reaction pay page of a loan as lending', () => {
    renderWithLocale(
      board({
        expandedId: 'loan1',
        replies: [],
        replyPayPreview: 'Count me in!',
        payMessageId: 'loan1',
        payHost: 'card',
        payInvoice: { messageId: 'loan1', pr: 'lnbc1', amountSats: 210 },
      }),
    );
    const sheet = screen.getByRole('dialog', { name: 'Lend to Maria' });
    expect(within(sheet).getByText('₿210')).toBeTruthy();
    // The notice stays in the reaction form behind the sheet; the sheet shows none.
    const notice = screen.getByText(
      'You are lending to Maria. Once the loan is fully funded, you get it back in 30 daily payments.',
    );
    expect(sheet.contains(notice)).toBe(false);
    expect(notice.closest('form')?.contains(screen.getByLabelText('Your reaction'))).toBe(true);
    expect((screen.getByLabelText('Your reaction') as HTMLTextAreaElement).disabled).toBe(true);
  });

  it('labels the reaction pay button of a loan Lend, with the amount and its fiat', async () => {
    setWalletUsable('ready');
    vi.mocked(payFromWallet).mockReset().mockResolvedValue(confirmResult(undefined, 210));
    try {
      renderWithLocale(
        board({
          expandedId: 'loan1',
          replies: [],
          replyPayPreview: 'Count me in!',
          payMessageId: 'loan1',
          payHost: 'card',
          payInvoice: { messageId: 'loan1', pr: 'lnbc1', amountSats: 210 },
          rateDay: {
            sats: 100_000_000,
            usd: '100000.00',
            chf: '80000.00',
            eur: '90000.00',
            php: '5600000.00',
          },
        }),
      );
      const sheet = screen.getByRole('dialog', { name: 'Lend to Maria' });
      const button = await within(sheet).findByRole('button', { name: 'Lend ₿210 · $0.21' });
      expect(button.textContent).toBe('Lend ₿210 · $0.21');
    } finally {
      resetWallet();
    }
  });

  it('shows the loan notice in the reaction form without a pay sheet, but not on the own loan', () => {
    const notice =
      'You are lending to Maria. Once the loan is fully funded, you get it back in 30 daily payments.';
    const view = renderWithLocale(board({ expandedId: 'loan1', replies: [] }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText(notice).closest('form')).not.toBeNull();
    view.unmount();
    renderWithLocale(board({ expandedId: 'loan1', replies: [], viewerAccountId: 'acc-maria' }));
    expect(screen.queryByText(notice)).toBeNull();
  });

  it('shows no loan notice in the reaction form when the borrower cannot receive', () => {
    renderWithLocale(
      board({
        messages: [{ ...LOAN, authorCanReceive: false }],
        expandedId: 'loan1',
        replies: [],
      }),
    );
    expect(screen.getByText("Can't receive yet")).toBeTruthy();
    expect(document.querySelector('[data-loan-notice]')).toBeNull();
  });

  it('words the note page pay sheet of a full loan as a gift', () => {
    renderWithLocale(
      board({
        messages: [{ ...LOAN, sats: 21_000, goalFundedAt: '2026-09-01T10:00:00.000Z' }],
        expandedId: 'loan1',
        replies: [],
        payMessageId: 'loan1',
        payHost: 'card',
        payInvoice: { messageId: 'loan1', pr: 'lnbc1', amountSats: 210 },
      }),
    );
    const sheet = screen.getByRole('dialog', { name: 'Send to Maria' });
    expect(within(sheet).getByText('₿210')).toBeTruthy();
    const notices = screen.getAllByText(
      'This loan is already fully funded. What you send now is a gift to Maria.',
    );
    expect(notices.length).toBeGreaterThan(0);
    for (const notice of notices) {
      expect(sheet.contains(notice)).toBe(false);
    }
    expect(notices.some((notice) => notice.closest('form[data-pay-amount]') !== null)).toBe(true);
  });

  it('writes no loan sentence on a donation', () => {
    renderWithLocale(
      board({
        messages: [{ ...LOAN, goalRepayable: undefined }],
        expandedId: 'loan1',
        replies: [],
        payMessageId: 'loan1',
        payHost: 'card',
        payInvoice: { messageId: 'loan1', pr: 'lnbc1', amountSats: 210 },
      }),
    );
    expect(document.querySelector('[data-loan-notice]')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Loan request' })).toBeNull();
  });
});

describe('ForumBoard author who cannot receive', () => {
  const NOTE: ForumMessage = {
    ...SAMPLE,
    accountId: 'acc-bob',
    payable: false,
    authorCanReceive: false,
    heartCount: 3,
  };

  function board(props: Partial<ForumBoardProps> = {}): ReactElement {
    return (
      <ForumBoard
        messages={[NOTE]}
        error={false}
        loading={false}
        posting={false}
        draft=""
        onDraftChange={() => undefined}
        onPost={() => undefined}
        onRetry={() => undefined}
        formError={null}
        {...idleProps}
        viewerAccountId="acc-ada"
        {...modeProps('all')}
        {...props}
      />
    );
  }

  it('shows the label and a disabled heart with its count, and a tap sends nothing', () => {
    const onHeartTip = vi.fn();
    renderWithLocale(board({ onHeartTip }));
    expect(screen.getByText("Can't receive yet")).toBeTruthy();
    const heart = screen.getByRole('button', { name: 'Send ₿1' }) as HTMLButtonElement;
    expect(heart.disabled).toBe(true);
    expect(screen.getByText('3')).toBeTruthy();
    fireEvent.click(heart);
    expect(onHeartTip).not.toHaveBeenCalled();
  });

  it('disables the amount of a reaction on that note', () => {
    renderWithLocale(board({ expandedId: 'm1', replies: [] }));
    expect((screen.getByLabelText('Amount') as HTMLInputElement).disabled).toBe(true);
  });

  it('renders the shared hearts section under an expanded thread and hides it when empty', () => {
    const { rerender } = renderWithLocale(
      board({
        expandedId: 'm1',
        replies: [],
        replyHearts: [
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
    expect(screen.getByRole('heading', { name: 'Hearts (1)' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Grace' }).getAttribute('href')).toBe(
      '/members/acc_grace',
    );
    expect(screen.getByRole('region', { name: 'Hearts (1)' }).textContent).toContain('₿21');
    rerender(
      <LocaleProvider locale="en" messages={getCatalog('en')}>
        <ThemeProvider>{board({ expandedId: 'm1', replies: [] })}</ThemeProvider>
      </LocaleProvider>,
    );
    expect(screen.queryByRole('heading', { name: /^Hearts/ })).toBeNull();
  });

  it('uses USD for signed-out hearts on an English surface despite a stale CHF preference', () => {
    renderWithLocale(
      board({
        viewerAccountId: null,
        expandedId: 'm1',
        replies: [],
        replyHearts: [
          {
            accountId: 'acc_grace',
            name: 'Grace',
            role: 'moderator',
            sats: 21,
            createdAt: '2026-08-28T12:02:00.000Z',
            amountUsd: '0.02',
            amountChf: '0.01',
            amountEur: null,
            amountPhp: null,
          },
        ],
      }),
      'en',
      'ch',
      'CHF',
    );
    const hearts = screen.getByRole('region', { name: 'Hearts (1)' });
    expect(hearts.textContent).toContain('$0.02');
    expect(hearts.textContent).not.toContain('CHF 0.01');
  });

  it('uses the signed-in member fiat preference for hearts', () => {
    renderWithLocale(
      board({
        heartViewerId: 'acc-ada',
        expandedId: 'm1',
        replies: [],
        replyHearts: [
          {
            accountId: 'acc_grace',
            name: 'Grace',
            role: 'moderator',
            sats: 21,
            createdAt: '2026-08-28T12:02:00.000Z',
            amountUsd: '0.02',
            amountChf: '0.01',
            amountEur: null,
            amountPhp: null,
          },
        ],
      }),
      'en',
      'ch',
      'CHF',
    );
    const hearts = screen.getByRole('region', { name: 'Hearts (1)' });
    expect(hearts.textContent).toContain('CHF 0.01');
    expect(hearts.textContent).not.toContain('$0.02');
  });

  it('shows the label and a disabled gift on a reply in the thread', () => {
    const onPayOpen = vi.fn();
    renderWithLocale(
      board({
        messages: [{ ...SAMPLE, accountId: 'acc-carol' }],
        expandedId: 'm1',
        onPayOpen,
        replies: [
          {
            ...SAMPLE,
            id: 'r1',
            parentId: 'm1',
            accountId: 'acc-bob',
            payable: false,
            authorCanReceive: false,
            text: 'A reply from Bob',
          },
        ],
      }),
    );
    expect(screen.getAllByText("Can't receive yet")).toHaveLength(1);
    const gift = screen.getByRole('button', { name: 'Send Bitcoin' }) as HTMLButtonElement;
    expect(gift.disabled).toBe(true);
    fireEvent.click(gift);
    expect(onPayOpen).not.toHaveBeenCalled();
  });

  it('shows a disabled gift on a listed reply unless the board is read-only', () => {
    const reply: ForumMessage = { ...NOTE, id: 'r2', parentId: 'm1' };
    const { rerender } = renderWithLocale(board({ messages: [reply] }));
    expect(
      (screen.getByRole('button', { name: 'Send Bitcoin' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    rerender(
      <LocaleProvider locale="en" messages={getCatalog('en')}>
        <ThemeProvider>{board({ messages: [reply], readOnly: true })}</ThemeProvider>
      </LocaleProvider>,
    );
    expect(screen.queryByRole('button', { name: 'Send Bitcoin' })).toBeNull();
    expect(screen.getByText("Can't receive yet")).toBeTruthy();
  });

  it('gates the disabled gift like a live one on the local Sunday', () => {
    document.documentElement.dataset['localSunday'] = '1';
    try {
      renderWithLocale(board({ messages: [{ ...NOTE, id: 'r2', parentId: 'm1' }] }));
      expect(screen.getByText('Zapping is paused on Sunday.')).toBeTruthy();
      expect(
        screen
          .getByRole('button', { name: 'Send Bitcoin', hidden: true })
          .closest('.sunday-write-field'),
      ).toBeTruthy();
    } finally {
      delete document.documentElement.dataset['localSunday'];
    }
  });

  it('shows no label on the own note, a deleted note, an external note, or an older api body', () => {
    const { rerender } = renderWithLocale(board({ viewerAccountId: 'acc-bob' }));
    expect(screen.queryByText("Can't receive yet")).toBeNull();
    for (const message of [
      { ...NOTE, deletedAt: '2026-08-29T15:00:00.000Z' },
      { ...NOTE, accountId: undefined },
      { ...NOTE, authorCanReceive: undefined },
    ]) {
      rerender(
        <LocaleProvider locale="en" messages={getCatalog('en')}>
          <ThemeProvider>{board({ messages: [message] })}</ThemeProvider>
        </LocaleProvider>,
      );
      expect(screen.queryByText("Can't receive yet")).toBeNull();
    }
  });

  it('shows Lend disabled on a loan whose borrower cannot receive', () => {
    renderWithLocale(
      board({
        messages: [
          { ...NOTE, sats: 10_500, goalSats: 21_000, goalRepayable: true, goalTermDays: 30 },
        ],
      }),
    );
    expect((screen.getByRole('button', { name: 'Lend' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows the author-wallet line after a heart the api refused', () => {
    renderWithLocale(
      board({
        messages: [{ ...SAMPLE, accountId: 'acc-bob' }],
        onHeartTip: () => undefined,
        heartTipViews: {
          m1: { pressed: false, plusOne: false, needsBalance: false, cannotReceive: true },
        },
      }),
    );
    expect(screen.getByRole('alert').textContent).toBe(
      "The author's wallet cannot receive this Bitcoin payment",
    );
  });

  it('shows the localized closed-loan line after a refused heart', () => {
    renderWithLocale(
      board({
        messages: [{ ...SAMPLE, accountId: 'acc-bob' }],
        onHeartTip: () => undefined,
        heartTipViews: {
          m1: { pressed: false, plusOne: false, needsBalance: false, creditClosed: true },
        },
      }),
      'de',
    );
    expect(screen.getByRole('alert').textContent).toBe(
      'Dieser Kredit sammelt nicht mehr und kann kein weiteres Geld erhalten.',
    );
  });

  it('keeps a refused-heart alert after a refresh closes the stale-open loan', () => {
    const loan: ForumMessage = {
      ...NOTE,
      id: 'loan1',
      sats: 10_500,
      goalSats: 21_000,
      goalRepayable: true,
      goalTermDays: 30,
    };
    const props: Partial<ForumBoardProps> = {
      messages: [loan],
      onHeartTip: () => undefined,
    };
    const view = renderWithLocale(board(props));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Send ₿1' })).toBeTruthy();

    const refused = {
      ...props,
      heartTipViews: {
        loan1: { pressed: false, plusOne: false, needsBalance: false, creditClosed: true },
      },
    };
    view.rerender(
      <LocaleProvider locale="en" messages={getCatalog('en')}>
        <ThemeProvider>{board(refused)}</ThemeProvider>
      </LocaleProvider>,
    );
    expect(screen.getByRole('alert').textContent).toBe(
      'This loan is no longer collecting and cannot receive more money.',
    );
    expect(screen.getByRole('button', { name: 'Send ₿1' })).toBeTruthy();

    view.rerender(
      <LocaleProvider locale="en" messages={getCatalog('en')}>
        <ThemeProvider>
          {board({
            ...refused,
            messages: [
              {
                ...loan,
                goalClosedAt: '2026-10-03T10:00:00.000Z',
              },
            ],
          })}
        </ThemeProvider>
      </LocaleProvider>,
    );
    expect(screen.getByRole('alert').textContent).toBe(
      'This loan is no longer collecting and cannot receive more money.',
    );
    expect(screen.queryByRole('button', { name: 'Send ₿1' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Lend' })).toBeNull();
  });

  it('cancels an open gift sheet when a refresh says the reply author cannot receive', () => {
    const onPayCancel = vi.fn();
    const reply: ForumMessage = {
      ...SAMPLE,
      id: 'r1',
      parentId: 'm1',
      accountId: 'acc-bob',
      payable: true,
      text: 'A reply from Bob',
    };
    const props: Partial<ForumBoardProps> = {
      messages: [{ ...SAMPLE, accountId: 'acc-carol' }],
      expandedId: 'm1',
      payMessageId: 'r1',
      payHost: 'card',
      payDraft: '21',
      onPayCancel,
    };
    const { rerender } = renderWithLocale(board({ ...props, replies: [reply] }));
    expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy();
    expect(onPayCancel).not.toHaveBeenCalled();
    rerender(
      <LocaleProvider locale="en" messages={getCatalog('en')}>
        <ThemeProvider>
          {board({
            ...props,
            replies: [{ ...reply, payable: false, authorCanReceive: false }],
          })}
        </ThemeProvider>
      </LocaleProvider>,
    );
    expect(onPayCancel).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
  });

  it('cancels a reaction gift invoice when a refresh says the note author cannot receive', () => {
    const onPayCancel = vi.fn();
    const note: ForumMessage = { ...SAMPLE, accountId: 'acc-carol' };
    const props: Partial<ForumBoardProps> = {
      expandedId: 'm1',
      replies: [],
      payMessageId: 'm1',
      payHost: 'card',
      payInvoice: { messageId: 'm1', pr: 'lnbc1', amountSats: 21 },
      replyPayPreview: 'Thanks for the bread',
      onPayCancel,
    };
    const { rerender } = renderWithLocale(board({ ...props, messages: [note] }));
    // The reaction's sheet is open over the card, the form behind it disabled.
    expect(screen.getByRole('dialog', { name: `Send to ${note.name}` })).toBeTruthy();
    expect((screen.getByLabelText('Your reaction') as HTMLTextAreaElement).disabled).toBe(true);
    rerender(
      <LocaleProvider locale="en" messages={getCatalog('en')}>
        <ThemeProvider>
          {board({
            ...props,
            messages: [{ ...note, payable: false, authorCanReceive: false }],
          })}
        </ThemeProvider>
      </LocaleProvider>,
    );
    expect(onPayCancel).toHaveBeenCalledTimes(1);
    // The sheet leaves like a cancel: nothing went out, so no success step.
    expect(document.querySelector('[data-pay-sheet-layer="open"]')).toBeNull();
    expect(document.querySelector('[data-pay-sheet="success"]')).toBeNull();
  });

  it('keeps the posting-fee sheet on a note whose author cannot receive', () => {
    const onPayCancel = vi.fn();
    renderWithLocale(
      board({
        messages: [{ ...SAMPLE, accountId: 'acc-carol', payable: false, authorCanReceive: false }],
        payMessageId: 'm1',
        payHost: 'composer',
        payInvoice: { messageId: 'm1', pr: 'lnbc1', amountSats: 1 },
        onPayCancel,
      }),
    );
    expect(screen.getByText(WALLET_UNAVAILABLE)).toBeTruthy();
    expect(onPayCancel).not.toHaveBeenCalled();
  });

  it('keeps a tap in its +1 window when a refresh then disables the heart', () => {
    const views = {
      m1: { pressed: true, plusOne: true, needsBalance: false, extra: 1 },
    };
    const live: ForumMessage = { ...SAMPLE, accountId: 'acc-bob', heartCount: 3 };
    const { rerender } = renderWithLocale(
      board({ messages: [live], onHeartTip: () => undefined, heartTipViews: views }),
    );
    const card = (): HTMLElement => document.querySelector('[data-message-id="m1"]') as HTMLElement;
    expect(within(card()).getByText('+1')).toBeTruthy();
    expect(within(card()).getByText('4')).toBeTruthy();
    rerender(
      <LocaleProvider locale="en" messages={getCatalog('en')}>
        <ThemeProvider>
          {board({
            messages: [{ ...live, payable: false, authorCanReceive: false }],
            onHeartTip: () => undefined,
            heartTipViews: views,
          })}
        </ThemeProvider>
      </LocaleProvider>,
    );
    const heart = within(card()).getByRole('button', { name: 'Send ₿1' }) as HTMLButtonElement;
    expect(heart.disabled).toBe(true);
    expect(heart.querySelector('svg')?.getAttribute('fill')).toBe('currentColor');
    expect(within(card()).getByText('+1')).toBeTruthy();
    expect(within(card()).getByText('4')).toBeTruthy();
  });

  it('keeps the author-wallet line when an older api answer makes the note not payable', () => {
    const views = {
      m1: { pressed: false, plusOne: false, needsBalance: false, cannotReceive: true },
    };
    const { rerender } = renderWithLocale(
      board({
        messages: [{ ...SAMPLE, accountId: 'acc-bob' }],
        onHeartTip: () => undefined,
        heartTipViews: views,
      }),
    );
    expect(screen.getByRole('alert').textContent).toBe(
      "The author's wallet cannot receive this Bitcoin payment",
    );
    const legacy: ForumMessage = { ...SAMPLE, accountId: 'acc-bob', payable: false };
    delete legacy.authorCanReceive;
    rerender(
      <LocaleProvider locale="en" messages={getCatalog('en')}>
        <ThemeProvider>
          {board({ messages: [legacy], onHeartTip: () => undefined, heartTipViews: views })}
        </ThemeProvider>
      </LocaleProvider>,
    );
    expect(screen.queryByRole('button', { name: 'Send ₿1' })).toBeNull();
    expect(screen.getByRole('alert').textContent).toBe(
      "The author's wallet cannot receive this Bitcoin payment",
    );
  });

  it('keeps the author-wallet line when a refresh then disables the heart', () => {
    const views = {
      m1: { pressed: false, plusOne: false, needsBalance: false, cannotReceive: true },
    };
    const { rerender } = renderWithLocale(
      board({
        messages: [{ ...SAMPLE, accountId: 'acc-bob' }],
        onHeartTip: () => undefined,
        heartTipViews: views,
      }),
    );
    expect(screen.getByRole('alert').textContent).toBe(
      "The author's wallet cannot receive this Bitcoin payment",
    );
    rerender(
      <LocaleProvider locale="en" messages={getCatalog('en')}>
        <ThemeProvider>
          {board({
            messages: [
              { ...SAMPLE, accountId: 'acc-bob', payable: false, authorCanReceive: false },
            ],
            onHeartTip: () => undefined,
            heartTipViews: views,
          })}
        </ThemeProvider>
      </LocaleProvider>,
    );
    expect((screen.getByRole('button', { name: 'Send ₿1' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(screen.getByText("Can't receive yet")).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe(
      "The author's wallet cannot receive this Bitcoin payment",
    );
  });
});

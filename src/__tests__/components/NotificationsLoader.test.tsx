import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationsLoader } from '@/components/NotificationsLoader';
import type { Account, Notification, NotificationList } from '@/lib/api-types';
import { useAuthStore } from '@/stores/auth-store';
import { renderWithLocale } from '@/__tests__/render-with-locale';

const push = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: (): { push: typeof push } => ({ push }),
}));

vi.mock('@/lib/api', () => ({
  fetchNotifications: vi.fn(),
  fetchConversations: vi.fn(),
  fetchModeratorGroup: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  markNotificationsReadForMessage: vi.fn().mockResolvedValue({ ok: true, tags: [] }),
}));
vi.mock('@/lib/push', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/push')>();
  return {
    ...actual,
    closeLocalPushNotifications: vi.fn().mockResolvedValue(undefined),
  };
});
vi.mock('@/lib/app-badge', () => ({
  setUnreadAppBadge: vi.fn(),
  bumpUnreadAppBadgeEpoch: vi.fn(),
  unreadAppBadgeEpoch: vi.fn(() => 0),
}));

import {
  fetchConversations,
  fetchModeratorGroup,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '@/lib/api';
import { bumpUnreadAppBadgeEpoch, setUnreadAppBadge, unreadAppBadgeEpoch } from '@/lib/app-badge';
import { closeLocalPushNotifications } from '@/lib/push';
import type { Conversation } from '@/lib/api-types';

const listMock = vi.mocked(fetchNotifications);
const conversationsMock = vi.mocked(fetchConversations);
const groupMock = vi.mocked(fetchModeratorGroup);
const markReadMock = vi.mocked(markNotificationRead);
const markAllMock = vi.mocked(markAllNotificationsRead);
const closeLocalMock = vi.mocked(closeLocalPushNotifications);
const setBadgeMock = vi.mocked(setUnreadAppBadge);

const UNREAD_CONVERSATION: Conversation = {
  id: 'c1',
  kind: 'member_member',
  name: 'Bob',
  lastText: 'Hi',
  lastAt: '2026-08-28T12:00:00.000Z',
  lastFromMe: false,
  lastSats: 0,
  unreadMessageCount: 0,
  unread: true,
};

const STAFF_ROOM: Conversation = {
  id: 'conv-mod',
  kind: 'moderator_group',
  name: 'Moderators',
  lastText: 'Hello mods',
  lastAt: '2026-08-28T15:00:00.000Z',
  lastFromMe: false,
  lastSats: 0,
  unreadMessageCount: 0,
  unread: true,
};

const account: Account = {
  id: 'acc_1',
  linkingKey: '02abcdef',
  role: 'basis',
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

const ROW: Notification = {
  id: 'n1',
  type: 'forum_reply',
  parentId: 'parent-1',
  replyId: 'reply-1',
  name: 'Bob',
  text: 'Nice post',
  createdAt: '2026-08-28T12:00:00.000Z',
  readAt: null,
  personal: true,
};

const APPOINTED: Notification = {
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

const PROPOSAL_ROW: Notification = {
  id: 'n-proposal',
  type: 'moderator_proposal',
  parentId: 'acc-rose',
  replyId: 'acc-rose',
  name: 'Bob',
  text: 'Rose',
  createdAt: '2026-08-22T12:00:00.000Z',
  readAt: null,
  personal: true,
};

const LIST: NotificationList = { notifications: [ROW], unreadCount: 1 };

beforeEach(() => {
  vi.clearAllMocks();
  push.mockReset();
  conversationsMock.mockResolvedValue([]);
  groupMock.mockRejectedValue(new Error('no group'));
  markAllMock.mockResolvedValue(undefined);
  markReadMock.mockResolvedValue({ ...ROW, readAt: '2026-08-28T13:00:00.000Z' });
  useAuthStore.setState({ session: 'sess', account });
  window.localStorage.setItem('21gifts.session', 'sess');
});

afterEach(() => {
  const role = useAuthStore.getState().account?.role;
  if (role !== 'director' && role !== 'moderator' && role !== 'founder') {
    expect(groupMock).not.toHaveBeenCalled();
  }
  cleanup();
});

describe('NotificationsLoader', () => {
  it('renders nothing when there is no session', () => {
    useAuthStore.setState({ session: null, account });
    const { container } = renderWithLocale(<NotificationsLoader />);
    expect(container.firstChild).toBeNull();
    expect(setBadgeMock).not.toHaveBeenCalled();
  });

  it('loads the notification list', async () => {
    listMock.mockResolvedValue(LIST);
    renderWithLocale(<NotificationsLoader />);
    expect(await screen.findByText('Bob replied')).toBeTruthy();
    await waitFor(() => {
      expect(markAllMock).toHaveBeenCalledWith('sess');
    });
    expect(setBadgeMock).toHaveBeenCalledWith(0);
    expect(vi.mocked(bumpUnreadAppBadgeEpoch)).toHaveBeenCalled();
    expect(groupMock).not.toHaveBeenCalled();
  });

  it('clears the badge again after mark-all-read resolves', async () => {
    let resolveAll!: () => void;
    markAllMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveAll = () => {
            resolve(undefined);
          };
        }),
    );
    listMock.mockResolvedValue(LIST);
    renderWithLocale(<NotificationsLoader />);
    expect(await screen.findByText('Bob replied')).toBeTruthy();
    await waitFor(() => {
      expect(setBadgeMock).toHaveBeenCalledWith(0);
    });
    const bumps = vi.mocked(bumpUnreadAppBadgeEpoch).mock.calls.length;
    await act(async () => {
      resolveAll();
    });
    await waitFor(() => {
      expect(vi.mocked(bumpUnreadAppBadgeEpoch).mock.calls.length).toBeGreaterThan(bumps);
    });
  });

  it('still clears the badge after unmount when the session is unchanged', async () => {
    let resolveAll!: () => void;
    markAllMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveAll = () => {
            resolve(undefined);
          };
        }),
    );
    listMock.mockResolvedValue(LIST);
    const { unmount } = renderWithLocale(<NotificationsLoader />);
    expect(await screen.findByText('Bob replied')).toBeTruthy();
    const bumps = vi.mocked(bumpUnreadAppBadgeEpoch).mock.calls.length;
    unmount();
    await act(async () => {
      resolveAll();
    });
    expect(vi.mocked(bumpUnreadAppBadgeEpoch).mock.calls.length).toBeGreaterThan(bumps);
    expect(setBadgeMock).toHaveBeenCalledWith(0);
  });

  it('does not apply the second badge clear after logout', async () => {
    let resolveAll!: () => void;
    markAllMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveAll = () => {
            resolve(undefined);
          };
        }),
    );
    listMock.mockResolvedValue(LIST);
    renderWithLocale(<NotificationsLoader />);
    expect(await screen.findByText('Bob replied')).toBeTruthy();
    const bumps = vi.mocked(bumpUnreadAppBadgeEpoch).mock.calls.length;
    useAuthStore.setState({ session: null, account: null });
    await act(async () => {
      resolveAll();
    });
    expect(vi.mocked(bumpUnreadAppBadgeEpoch).mock.calls.length).toBe(bumps);
  });

  it('shows empty copy', async () => {
    listMock.mockResolvedValue({ notifications: [], unreadCount: 0 });
    renderWithLocale(<NotificationsLoader />);
    expect(await screen.findByText('Nothing for you yet.')).toBeTruthy();
    await waitFor(() => {
      expect(markAllMock).toHaveBeenCalledWith('sess');
    });
  });

  it('shows a list error and retries', async () => {
    listMock.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce(LIST);
    renderWithLocale(<NotificationsLoader />);
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(setBadgeMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Bob replied')).toBeTruthy();
  });

  it('ignores a stale list resolve after unmount', async () => {
    let resolveList: ((value: NotificationList) => void) | undefined;
    listMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveList = resolve;
        }),
    );
    const view = renderWithLocale(<NotificationsLoader />);
    view.unmount();
    await act(async () => {
      resolveList?.(LIST);
      await Promise.resolve();
    });
    expect(listMock).toHaveBeenCalled();
    expect(markAllMock).not.toHaveBeenCalled();
    expect(setBadgeMock).not.toHaveBeenCalled();
  });

  it('ignores a stale list rejection after unmount', async () => {
    let rejectList: ((reason: Error) => void) | undefined;
    listMock.mockImplementation(
      () =>
        new Promise((_, reject) => {
          rejectList = reject;
        }),
    );
    const view = renderWithLocale(<NotificationsLoader />);
    view.unmount();
    await act(async () => {
      rejectList?.(new Error('gone'));
      await Promise.resolve();
    });
    expect(listMock).toHaveBeenCalled();
  });

  it('keeps the list when markAllNotificationsRead rejects', async () => {
    listMock.mockResolvedValue(LIST);
    markAllMock.mockRejectedValue(new Error('boom'));
    renderWithLocale(<NotificationsLoader />);
    expect(await screen.findByText('Bob replied')).toBeTruthy();
    await waitFor(() => {
      expect(markAllMock).toHaveBeenCalledWith('sess');
    });
  });

  it('keeps a read row beside unread rows', async () => {
    const readRow: Notification = {
      ...ROW,
      id: 'n-read',
      name: 'Carol',
      text: 'Noted earlier',
      readAt: '2026-08-28T13:00:00.000Z',
    };
    listMock.mockResolvedValue({ notifications: [readRow, ROW], unreadCount: 1 });
    renderWithLocale(<NotificationsLoader />);
    expect(await screen.findByText('Bob replied')).toBeTruthy();
    expect(screen.getByText('Carol replied')).toBeTruthy();
    expect(screen.getByText('Noted earlier')).toBeTruthy();
  });

  it('opens a row even when markNotificationRead fails', async () => {
    listMock.mockResolvedValue(LIST);
    markReadMock.mockRejectedValue(new Error('boom'));
    renderWithLocale(<NotificationsLoader />);
    expect(await screen.findByText('Bob replied')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Bob replied/ }));
    expect(markReadMock).toHaveBeenCalledWith('sess', 'n1');
    expect(closeLocalMock).toHaveBeenCalledWith(['forum_reply:reply-1']);
    expect(push).toHaveBeenCalledWith('/messages/reply-1');
  });

  it('opens a post on the note, a zap on the note, and a mention on the message', async () => {
    const post: Notification = { ...ROW, id: 'n-post', type: 'forum_post', parentId: 'a/b' };
    const zap: Notification = {
      ...ROW,
      id: 'n-zap',
      type: 'zap',
      parentId: 'note-9',
      replyId: 'receipt-1',
      text: '21',
    };
    const mention: Notification = {
      ...ROW,
      id: 'n-mention',
      type: 'forum_mention',
      parentId: 'note-1',
      replyId: 'reply/2',
      text: 'hi',
    };
    listMock.mockResolvedValue({ notifications: [post, zap, mention], unreadCount: 3 });
    renderWithLocale(<NotificationsLoader />);
    fireEvent.click(await screen.findByRole('button', { name: /Bob posted/ }));
    fireEvent.click(screen.getByRole('button', { name: /Bob sent bitcoin/ }));
    fireEvent.click(screen.getByRole('button', { name: /Bob marked you/ }));
    expect(push).toHaveBeenCalledWith('/messages/a%2Fb');
    expect(push).toHaveBeenCalledWith('/messages/note-9');
    expect(push).toHaveBeenCalledWith('/messages/reply%2F2');
  });

  it('opens a moderator proposal row on /moderate/proposals without mark-read', async () => {
    listMock.mockResolvedValue({ notifications: [PROPOSAL_ROW], unreadCount: 1 });
    renderWithLocale(<NotificationsLoader />);
    expect(await screen.findByRole('button', { name: /Bob proposed a moderator/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Bob proposed a moderator/ }));
    expect(push).toHaveBeenCalledWith('/moderate/proposals');
    expect(markReadMock).not.toHaveBeenCalled();
    expect(closeLocalMock).not.toHaveBeenCalled();
  });

  it('opens a moderator appointment row on /welcome after mark-read resolves', async () => {
    let resolveRead!: (value: Notification) => void;
    markReadMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRead = resolve;
        }),
    );
    listMock.mockResolvedValue({ notifications: [APPOINTED], unreadCount: 1 });
    renderWithLocale(<NotificationsLoader />);
    expect(await screen.findByRole('button', { name: /You are a moderator/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /You are a moderator/ }));
    expect(markReadMock).toHaveBeenCalledWith('sess', 'n-mod');
    expect(push).not.toHaveBeenCalled();
    await act(async () => {
      resolveRead({ ...APPOINTED, readAt: '2026-08-28T13:00:00.000Z' });
    });
    await waitFor(() => {
      expect(push).toHaveBeenCalledWith('/welcome');
    });
  });

  it('still opens /welcome when appointment mark-read fails', async () => {
    listMock.mockResolvedValue({ notifications: [APPOINTED], unreadCount: 1 });
    markReadMock.mockRejectedValue(new Error('boom'));
    renderWithLocale(<NotificationsLoader />);
    expect(await screen.findByRole('button', { name: /You are a moderator/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /You are a moderator/ }));
    await waitFor(() => {
      expect(push).toHaveBeenCalledWith('/welcome');
    });
  });

  it('does not open /welcome if the session changes during appointment mark-read', async () => {
    let resolveRead!: (value: Notification) => void;
    markReadMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRead = resolve;
        }),
    );
    listMock.mockResolvedValue({ notifications: [APPOINTED], unreadCount: 1 });
    renderWithLocale(<NotificationsLoader />);
    expect(await screen.findByRole('button', { name: /You are a moderator/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /You are a moderator/ }));
    useAuthStore.setState({ session: null, account: null });
    await act(async () => {
      resolveRead({ ...APPOINTED, readAt: '2026-08-28T13:00:00.000Z' });
    });
    expect(push).not.toHaveBeenCalled();
  });

  it('does not open /welcome if the session changes after appointment mark-read fails', async () => {
    let rejectRead!: (reason: Error) => void;
    markReadMock.mockImplementation(
      () =>
        new Promise((_, reject) => {
          rejectRead = reject;
        }),
    );
    listMock.mockResolvedValue({ notifications: [APPOINTED], unreadCount: 1 });
    renderWithLocale(<NotificationsLoader />);
    expect(await screen.findByRole('button', { name: /You are a moderator/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /You are a moderator/ }));
    useAuthStore.setState({ session: null, account: null });
    await act(async () => {
      rejectRead(new Error('boom'));
    });
    expect(push).not.toHaveBeenCalled();
  });

  it('sets the home-screen badge to remaining inbox unread after the list loads', async () => {
    listMock.mockResolvedValue(LIST);
    conversationsMock.mockResolvedValue([
      UNREAD_CONVERSATION,
      { ...UNREAD_CONVERSATION, id: 'c2' },
      { ...UNREAD_CONVERSATION, id: 'c3', unread: false },
    ]);
    renderWithLocale(<NotificationsLoader />);
    expect(await screen.findByText('Bob replied')).toBeTruthy();
    await waitFor(() => {
      expect(setBadgeMock).toHaveBeenCalledWith(2);
    });
    expect(setBadgeMock).not.toHaveBeenCalledWith(0);
    expect(groupMock).not.toHaveBeenCalled();
  });

  it('clears the home-screen badge when remaining inbox unread cannot be loaded', async () => {
    listMock.mockResolvedValue(LIST);
    conversationsMock.mockRejectedValue(new Error('boom'));
    renderWithLocale(<NotificationsLoader />);
    expect(await screen.findByText('Bob replied')).toBeTruthy();
    await waitFor(() => {
      expect(setBadgeMock).toHaveBeenCalledWith(0);
    });
    expect(groupMock).not.toHaveBeenCalled();
  });

  it('sets the home-screen badge to remaining inbox unread plus staff-room unread', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'moderator' } });
    listMock.mockResolvedValue(LIST);
    conversationsMock.mockResolvedValue([
      UNREAD_CONVERSATION,
      { ...UNREAD_CONVERSATION, id: 'c2' },
    ]);
    groupMock.mockResolvedValue(STAFF_ROOM);
    renderWithLocale(<NotificationsLoader />);
    expect(await screen.findByText('Bob replied')).toBeTruthy();
    await waitFor(() => {
      expect(setBadgeMock).toHaveBeenCalledWith(3);
    });
    expect(groupMock).toHaveBeenCalledWith('sess');
  });

  it('adds the group unread to the remaining badge for a director', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'director' } });
    listMock.mockResolvedValue(LIST);
    conversationsMock.mockResolvedValue([UNREAD_CONVERSATION]);
    groupMock.mockResolvedValue(STAFF_ROOM);
    renderWithLocale(<NotificationsLoader />);
    expect(await screen.findByText('Bob replied')).toBeTruthy();
    await waitFor(() => {
      expect(setBadgeMock).toHaveBeenCalledWith(2);
    });
    expect(groupMock).toHaveBeenCalledWith('sess');
  });

  it('leaves the group out of the remaining badge for a verified account', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'verified' } });
    listMock.mockResolvedValue(LIST);
    conversationsMock.mockResolvedValue([UNREAD_CONVERSATION]);
    groupMock.mockResolvedValue(STAFF_ROOM);
    renderWithLocale(<NotificationsLoader />);
    expect(await screen.findByText('Bob replied')).toBeTruthy();
    await waitFor(() => {
      expect(setBadgeMock).toHaveBeenCalledWith(1);
    });
    expect(groupMock).not.toHaveBeenCalled();
  });

  it('treats a read staff room as 0 on the remaining badge', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'moderator' } });
    listMock.mockResolvedValue(LIST);
    conversationsMock.mockResolvedValue([UNREAD_CONVERSATION]);
    groupMock.mockResolvedValue({ ...STAFF_ROOM, unread: false });
    renderWithLocale(<NotificationsLoader />);
    expect(await screen.findByText('Bob replied')).toBeTruthy();
    await waitFor(() => {
      expect(setBadgeMock).toHaveBeenCalledWith(1);
    });
    expect(groupMock).toHaveBeenCalledWith('sess');
  });

  it('keeps remaining inbox unread on the home-screen badge when the staff-room fetch fails', async () => {
    useAuthStore.setState({ session: 'sess', account: { ...account, role: 'moderator' } });
    listMock.mockResolvedValue(LIST);
    conversationsMock.mockResolvedValue([
      UNREAD_CONVERSATION,
      { ...UNREAD_CONVERSATION, id: 'c2' },
    ]);
    groupMock.mockRejectedValue(new Error('boom'));
    renderWithLocale(<NotificationsLoader />);
    expect(await screen.findByText('Bob replied')).toBeTruthy();
    await waitFor(() => {
      expect(setBadgeMock).toHaveBeenCalledWith(2);
    });
    expect(setBadgeMock).not.toHaveBeenCalledWith(3);
    expect(groupMock).toHaveBeenCalledWith('sess');
  });

  it('does not write a stale inbox badge after the epoch bumps again', async () => {
    const epochMock = vi.mocked(unreadAppBadgeEpoch);
    let epoch = 0;
    epochMock.mockImplementation(() => epoch);
    markAllMock.mockImplementation(() => new Promise(() => undefined));
    let resolveRows!: (value: Conversation[]) => void;
    conversationsMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRows = resolve;
        }),
    );
    listMock.mockResolvedValue(LIST);
    renderWithLocale(<NotificationsLoader />);
    expect(await screen.findByText('Bob replied')).toBeTruthy();
    epoch += 1;
    await act(async () => {
      resolveRows([UNREAD_CONVERSATION, { ...UNREAD_CONVERSATION, id: 'c2' }]);
    });
    expect(setBadgeMock).not.toHaveBeenCalledWith(2);
  });

  it('does not write remaining inbox when the stored session no longer matches', async () => {
    listMock.mockResolvedValue(LIST);
    let resolveRows!: (value: Conversation[]) => void;
    conversationsMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRows = resolve;
        }),
    );
    renderWithLocale(<NotificationsLoader />);
    expect(await screen.findByText('Bob replied')).toBeTruthy();
    window.localStorage.removeItem('21gifts.session');
    await act(async () => {
      resolveRows([UNREAD_CONVERSATION]);
    });
    expect(setBadgeMock).not.toHaveBeenCalledWith(1);
  });

  it('does not write inbox 0 on fetch failure when the stored session no longer matches', async () => {
    listMock.mockResolvedValue(LIST);
    let rejectRows!: (reason?: unknown) => void;
    conversationsMock.mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejectRows = reject;
        }),
    );
    renderWithLocale(<NotificationsLoader />);
    expect(await screen.findByText('Bob replied')).toBeTruthy();
    window.localStorage.removeItem('21gifts.session');
    await act(async () => {
      rejectRows(new Error('fail'));
    });
    expect(setBadgeMock).not.toHaveBeenCalled();
  });

  it('does not write a stale inbox error badge after the epoch bumps again', async () => {
    const epochMock = vi.mocked(unreadAppBadgeEpoch);
    let epoch = 0;
    epochMock.mockImplementation(() => epoch);
    markAllMock.mockImplementation(() => new Promise(() => undefined));
    let rejectRows!: (reason?: unknown) => void;
    conversationsMock.mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejectRows = reject;
        }),
    );
    listMock.mockResolvedValue(LIST);
    renderWithLocale(<NotificationsLoader />);
    expect(await screen.findByText('Bob replied')).toBeTruthy();
    epoch += 1;
    await act(async () => {
      rejectRows(new Error('fail'));
    });
    expect(setBadgeMock).not.toHaveBeenCalledWith(0);
  });

  it('switching views marks nothing beyond the one mark-all after load', async () => {
    const other: Notification = {
      ...ROW,
      id: 'n-other',
      type: 'forum_post',
      parentId: 'other-post',
      replyId: 'other-post',
      name: 'Olga',
      text: 'Morning',
      personal: false,
    };
    listMock.mockResolvedValue({ notifications: [ROW, other], unreadCount: 2 });
    renderWithLocale(<NotificationsLoader />);
    expect(await screen.findByText('Bob replied')).toBeTruthy();
    await waitFor(() => {
      expect(markAllMock).toHaveBeenCalledTimes(1);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Living room, 1 unread' }));
    expect(await screen.findByText('Olga posted')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'For you, 1 unread' }));
    expect(await screen.findByText('Bob replied')).toBeTruthy();
    expect(markAllMock).toHaveBeenCalledTimes(1);
    expect(markReadMock).not.toHaveBeenCalled();
    expect(listMock).toHaveBeenCalledTimes(1);
  });

  it('opening a Living room row marks only that row read', async () => {
    const other: Notification = {
      ...ROW,
      id: 'n-other',
      type: 'forum_post',
      parentId: 'other-post',
      replyId: 'other-post',
      name: 'Olga',
      text: 'Morning',
      personal: false,
    };
    listMock.mockResolvedValue({ notifications: [ROW, other], unreadCount: 2 });
    renderWithLocale(<NotificationsLoader />);
    expect(await screen.findByText('Bob replied')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Living room, 1 unread' }));
    fireEvent.click(await screen.findByRole('button', { name: /Olga posted/ }));
    expect(markReadMock).toHaveBeenCalledTimes(1);
    expect(markReadMock).toHaveBeenCalledWith('sess', 'n-other');
    expect(push).toHaveBeenCalledWith('/messages/other-post');
  });
});

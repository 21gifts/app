import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DeletePostControl } from '@/components/DeletePostControl';
import { deleteMessage } from '@/lib/api';
import type { Account } from '@/lib/api-types';
import { useAuthStore } from '@/stores/auth-store';
import { renderWithLocale } from '@/__tests__/render-with-locale';

vi.mock('@/lib/api', () => ({
  deleteMessage: vi.fn(),
  OPEN_CREDIT_DELETE_ERROR: 'An open credit cannot be deleted',
}));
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

afterEach(() => {
  cleanup();
  useAuthStore.getState().clearAuth();
  vi.clearAllMocks();
});

describe('DeletePostControl', () => {
  it.each(['basis', 'verified', 'director'] as const)('hides deletion for %s', (role) => {
    useAuthStore.setState({ session: 'token', account: { ...account, role } });
    renderWithLocale(<DeletePostControl messageId="post" onDeleted={vi.fn()} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
  it('hides without a session or account', () => {
    useAuthStore.setState({ session: null, account: { ...account, role: 'founder' } });
    const view = renderWithLocale(<DeletePostControl messageId="post" onDeleted={vi.fn()} />);
    expect(screen.queryByRole('button')).toBeNull();
    act(() => useAuthStore.setState({ session: 'token', account: null }));
    view.rerender(<DeletePostControl messageId="post" onDeleted={vi.fn()} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
  it.each(['founder', 'moderator'] as const)('confirms and deletes as %s', async (role) => {
    useAuthStore.setState({ session: 'token', account: { ...account, role } });
    vi.mocked(deleteMessage).mockResolvedValue(undefined);
    const onDeleted = vi.fn();
    const parentClick = vi.fn();
    const parentKey = vi.fn();
    renderWithLocale(
      <div onClick={parentClick} onKeyDown={parentKey}>
        <DeletePostControl messageId="post" onDeleted={onDeleted} />
      </div>,
    );
    expect(screen.queryByText('Delete post')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Delete post' }));
    expect(screen.queryByText('Confirm deletion')).toBeNull();
    expect(screen.queryByText('Cancel deletion')).toBeNull();
    expect(deleteMessage).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Confirm deletion' }), { key: 'Enter' });
    expect(parentClick).not.toHaveBeenCalled();
    expect(parentKey).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm deletion' }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith('post'));
    expect(deleteMessage).toHaveBeenCalledWith('token', 'post');
  });
  it('cancels without deleting and supports German labels', () => {
    useAuthStore.setState({ session: 'token', account: { ...account, role: 'moderator' } });
    renderWithLocale(<DeletePostControl messageId="post" onDeleted={vi.fn()} />, 'de');
    expect(screen.queryByText('Beitrag löschen')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Beitrag löschen' }));
    expect(screen.queryByText('Löschen bestätigen')).toBeNull();
    expect(screen.queryByText('Löschen abbrechen')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Löschen abbrechen' }));
    expect(screen.getByRole('button', { name: 'Beitrag löschen' })).toBeTruthy();
    expect(deleteMessage).not.toHaveBeenCalled();
  });
  it('disables pending controls and preserves the post on failure for retry', async () => {
    useAuthStore.setState({ session: 'token', account: { ...account, role: 'moderator' } });
    let reject!: (reason: Error) => void;
    vi.mocked(deleteMessage).mockImplementationOnce(
      () =>
        new Promise<void>((_, no) => {
          reject = no;
        }),
    );
    const onDeleted = vi.fn();
    renderWithLocale(<DeletePostControl messageId="post" onDeleted={onDeleted} />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete post' }));
    act(() => {
      const button = screen.getByRole('button', { name: 'Confirm deletion' });
      button.click();
      button.click();
    });
    expect(deleteMessage).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Confirm deletion' }).hasAttribute('disabled')).toBe(
      true,
    );
    expect(screen.getByRole('button', { name: 'Cancel deletion' }).hasAttribute('disabled')).toBe(
      true,
    );
    await act(async () => reject(new Error('denied')));
    expect(screen.getByRole('alert').textContent).toContain('Could not delete');
    expect(onDeleted).not.toHaveBeenCalled();
    vi.mocked(deleteMessage).mockResolvedValue(undefined);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm deletion' }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith('post'));
  });
  it.each(['basis', 'verified', 'director'] as const)('hides reply deletion for %s', (role) => {
    useAuthStore.setState({ session: 'token', account: { ...account, role } });
    renderWithLocale(<DeletePostControl kind="reply" messageId="r1" onDeleted={vi.fn()} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
  it.each(['founder', 'moderator'] as const)('confirms and deletes a reply as %s', async (role) => {
    useAuthStore.setState({ session: 'token', account: { ...account, role } });
    vi.mocked(deleteMessage).mockResolvedValue(undefined);
    const onDeleted = vi.fn();
    renderWithLocale(<DeletePostControl kind="reply" messageId="r1" onDeleted={onDeleted} />);
    expect(screen.queryByText('Delete reaction')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Delete reaction' }));
    expect(screen.getByRole('group', { name: 'Delete this reaction from 21.gifts?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm deletion' }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith('r1'));
    expect(deleteMessage).toHaveBeenCalledWith('token', 'r1');
  });
  it('uses the German reply idle name', () => {
    useAuthStore.setState({ session: 'token', account: { ...account, role: 'moderator' } });
    renderWithLocale(<DeletePostControl kind="reply" messageId="r1" onDeleted={vi.fn()} />, 'de');
    expect(screen.queryByText('Reaktion löschen')).toBeNull();
    expect(screen.getByRole('button', { name: 'Reaktion löschen' })).toBeTruthy();
  });
  it('shows the reply error and retries', async () => {
    useAuthStore.setState({ session: 'token', account: { ...account, role: 'moderator' } });
    vi.mocked(deleteMessage).mockRejectedValueOnce(new Error('denied'));
    const onDeleted = vi.fn();
    renderWithLocale(<DeletePostControl kind="reply" messageId="r1" onDeleted={onDeleted} />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete reaction' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm deletion' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain(
        'Could not delete the reaction. Please try again.',
      );
    });
    expect(onDeleted).not.toHaveBeenCalled();
    vi.mocked(deleteMessage).mockResolvedValue(undefined);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm deletion' }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith('r1'));
  });
  it('explains an open credit in every catalog and clears the reason on cancel', async () => {
    useAuthStore.setState({ session: 'token', account: { ...account, role: 'moderator' } });
    vi.mocked(deleteMessage).mockRejectedValue(new Error('An open credit cannot be deleted'));
    const onDeleted = vi.fn();
    renderWithLocale(<DeletePostControl messageId="credit" onDeleted={onDeleted} />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete post' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm deletion' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(
        'This credit is not fully repaid yet and cannot be deleted.',
      );
    });
    expect(screen.queryByText('Could not delete the post. Please try again.')).toBeNull();
    expect(onDeleted).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel deletion' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete post' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it('shows the German open-credit reason', async () => {
    useAuthStore.setState({ session: 'token', account: { ...account, role: 'moderator' } });
    vi.mocked(deleteMessage).mockRejectedValueOnce(new Error('An open credit cannot be deleted'));
    renderWithLocale(<DeletePostControl messageId="credit" onDeleted={vi.fn()} />, 'de');
    fireEvent.click(screen.getByRole('button', { name: 'Beitrag löschen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Löschen bestätigen' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(
        'Dieser Kredit ist noch nicht vollständig zurückgezahlt und kann nicht gelöscht werden.',
      );
    });
  });
  it('keeps the retry error for a non-Error rejection', async () => {
    useAuthStore.setState({ session: 'token', account: { ...account, role: 'moderator' } });
    vi.mocked(deleteMessage).mockRejectedValueOnce('denied');
    renderWithLocale(<DeletePostControl messageId="post" onDeleted={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete post' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm deletion' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(
        'Could not delete the post. Please try again.',
      );
    });
  });
});

import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import OpenLoansPage from '@/app/loans/page';
import { useAuthStore } from '@/stores/auth-store';
import { renderWithLocale } from '@/__tests__/render-with-locale';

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

vi.mock('@/components/OpenLoansLoader', () => ({
  OpenLoansLoader: () => <div data-testid="open-loans-loader" />,
}));

vi.mock('@/components/LanguageSwitcher', () => ({
  LanguageSwitcher: ({ tone }: { tone?: string }) => (
    <div data-testid="language-switcher">{tone}</div>
  ),
}));

vi.mock('@/hooks/useHydrateSession', () => ({
  useHydrateSession: (): { ready: boolean } => ({ ready: true }),
}));

afterEach(() => {
  cleanup();
  useAuthStore.setState({ session: null, account: null });
});

describe('OpenLoansPage', () => {
  it('renders the public chrome around the loader when signed out', () => {
    const { container } = renderWithLocale(<OpenLoansPage />);
    expect(screen.getByTestId('open-loans-loader')).toBeTruthy();
    expect(screen.getByTestId('language-switcher').textContent).toBe('light');
    expect(container.querySelector('[data-view-history-back]')).not.toBeNull();
    expect(screen.getByRole('link', { name: '21.gifts' }).getAttribute('href')).toBe('/');
    expect(screen.getByRole('link', { name: 'Back to the forum' }).getAttribute('href')).toBe(
      '/welcome',
    );
  });
});

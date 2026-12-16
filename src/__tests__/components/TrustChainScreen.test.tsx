import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TrustChainScreen } from '@/components/TrustChainScreen';
import type { TrustChain } from '@/lib/api-types';
import { renderWithLocale } from '@/__tests__/render-with-locale';

afterEach(cleanup);

const EMPTY: TrustChain = { nodes: [], edges: [] };

const POPULATED: TrustChain = {
  nodes: [
    { id: 'f', name: 'Cyrill', role: 'founder' },
    { id: 'm', name: 'Severin', role: 'moderator' },
  ],
  edges: [{ from: 'f', to: 'm', kind: 'moderator_appoint' }],
};

const EXPLAIN_FOUNDER = 'A founder started 21.gifts and is the first link of the chain.';
const EXPLAIN_INITIATOR = 'An initiator is named directly. There is no proposal step.';
const EXPLAIN_SOFTWARE_DEVELOPER =
  'A software developer builds 21.gifts and is in the moderators’ group, with every moderator permission. They cannot edit the daily payout roster.';
const EXPLAIN_FOND = 'Fond: pays the daily gifts from the 21.gifts fund.';

describe('TrustChainScreen', () => {
  it('shows loading copy and the role explanation', () => {
    const { container } = renderWithLocale(
      <TrustChainScreen
        chain={null}
        error={null}
        loading={true}
        onRetry={() => undefined}
        onExpand={() => undefined}
      />,
    );
    const heading = screen.getByRole('heading', { name: 'Trust Chain' });
    expect(heading).toBeTruthy();
    expect(heading.className).toContain('text-app-fg');
    expect(heading.className).toContain('text-2xl');
    expect(heading.className).not.toContain('text-paper');
    expect(screen.getByText('Loading…')).toBeTruthy();
    expect(screen.getByText(EXPLAIN_FOUNDER)).toBeTruthy();
    expect(screen.getByText(EXPLAIN_FOND)).toBeTruthy();
    expect(screen.getByText(EXPLAIN_INITIATOR)).toBeTruthy();
    expect(screen.getByText(EXPLAIN_SOFTWARE_DEVELOPER)).toBeTruthy();
    expect(container.querySelector('svg')).toBeNull();
  });

  it('shows an error string and retries', () => {
    const onRetry = vi.fn();
    renderWithLocale(
      <TrustChainScreen
        chain={null}
        error="Could not load the Trust Chain. Please try again."
        loading={false}
        onRetry={onRetry}
        onExpand={() => undefined}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe(
      'Could not load the Trust Chain. Please try again.',
    );
    const retry = screen.getByRole('button', { name: 'Try again' });
    expect(retry.className).not.toContain('bg-app-accent');
    expect(retry.className).not.toContain('text-ink');
    fireEvent.click(retry);
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByText(EXPLAIN_FOUNDER)).toBeTruthy();
    expect(screen.getByText(EXPLAIN_FOND)).toBeTruthy();
  });

  it('keeps the diagram when a hop error arrives with nodes', () => {
    renderWithLocale(
      <TrustChainScreen
        chain={{ nodes: [{ id: 'f', name: 'Cyrill', role: 'founder' }], edges: [] }}
        error="Could not load the Trust Chain. Please try again."
        loading={false}
        onRetry={() => undefined}
        onExpand={() => undefined}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe(
      'Could not load the Trust Chain. Please try again.',
    );
    expect(screen.getByTestId('trust-node-f')).toBeTruthy();
  });

  it('shows empty copy and no svg when the chain has no nodes', () => {
    const { container } = renderWithLocale(
      <TrustChainScreen
        chain={EMPTY}
        error={null}
        loading={false}
        onRetry={() => undefined}
        onExpand={() => undefined}
      />,
    );
    expect(screen.getByText('No one is on the Trust Chain yet.')).toBeTruthy();
    expect(container.querySelector('svg')).toBeNull();
    expect(screen.getByText(EXPLAIN_FOUNDER)).toBeTruthy();
    expect(screen.getByText(EXPLAIN_FOND)).toBeTruthy();
  });

  it('shows empty copy when the chain is null and not loading', () => {
    const { container } = renderWithLocale(
      <TrustChainScreen
        chain={null}
        error={null}
        loading={false}
        onRetry={() => undefined}
        onExpand={() => undefined}
      />,
    );
    expect(screen.getByText('No one is on the Trust Chain yet.')).toBeTruthy();
    expect(container.querySelector('svg')).toBeNull();
  });

  it.each([
    {
      locale: 'en',
      verified: 'Verified',
      director: 'Director',
      moderator: 'Moderator',
      explain:
        'A director is in the closed Moderators group but has no moderator permission. The role is set directly; there is no proposal step.',
    },
    {
      locale: 'de',
      verified: 'Verifiziert',
      director: 'Regisseur',
      moderator: 'Moderator',
      explain:
        'Ein Regisseur ist in der geschlossenen Moderatoren-Gruppe, hat aber keine Moderationsrechte. Die Rolle wird direkt gesetzt; es gibt keinen Vorschlagsschritt.',
    },
    {
      locale: 'es',
      verified: 'Verificado',
      director: 'Director',
      moderator: 'Moderador',
      explain:
        'Un director está en el grupo cerrado de moderadores, pero no tiene permisos de moderación. El rol se asigna directamente; no hay un paso de propuesta.',
    },
    {
      locale: 'fil',
      verified: 'Verified',
      director: 'Direktor',
      moderator: 'Moderator',
      explain:
        'Ang Direktor ay kasapi ng saradong grupo ng mga moderator, pero wala siyang pahintulot ng moderator. Direktang itinatakda ang tungkulin; walang hakbang ng panukala.',
    },
  ] as const)(
    'explains the director between Verified and Moderator in $locale',
    ({ locale, verified, director, moderator, explain }) => {
      renderWithLocale(
        <TrustChainScreen
          chain={EMPTY}
          error={null}
          loading={false}
          onRetry={() => undefined}
          onExpand={() => undefined}
        />,
        locale,
      );
      const directorHeading = screen.getByRole('heading', { level: 2, name: director });
      const text = screen.getByText(explain);
      expect(directorHeading.parentElement).toBe(text.parentElement);
      const section = directorHeading.parentElement as HTMLElement;
      const verifiedSection = screen.getByRole('heading', { level: 2, name: verified })
        .parentElement as HTMLElement;
      const moderatorSection = screen.getByRole('heading', { level: 2, name: moderator })
        .parentElement as HTMLElement;
      expect(verifiedSection.nextElementSibling).toBe(section);
      expect(section.nextElementSibling).toBe(moderatorSection);
    },
  );

  it('mounts named nodes when the chain is populated', () => {
    renderWithLocale(
      <TrustChainScreen
        chain={POPULATED}
        error={null}
        loading={false}
        onRetry={() => undefined}
        onExpand={() => undefined}
      />,
    );
    expect(screen.getByTestId('trust-node-f')).toBeTruthy();
    expect(screen.getByTestId('trust-node-m')).toBeTruthy();
    expect(screen.getByText(EXPLAIN_FOUNDER)).toBeTruthy();
    expect(screen.getByText(/Who met whom in real life/)).toBeTruthy();
  });
});

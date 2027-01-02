import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { AppShell } from '@/components/AppShell';
import type { ForumWriter } from '@/components/ForumBoard';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProfileChromeLeft } from '@/components/ProfileChromeLeft';
import { ChromeBackProvider } from '@/components/ViewHistoryRoot';
import { WelcomeScreen } from '@/components/WelcomeScreen';
import { useWallet, type UseWalletResult } from '@/hooks/useWallet';
import { useWalletSend, type UseWalletSendResult } from '@/hooks/useWalletSend';
import { FORUM_HOME_EVENT } from '@/lib/forum-feed';
import { useAuthStore } from '@/stores/auth-store';
import { renderWithLocale } from '@/__tests__/render-with-locale';

vi.mock('@/hooks/useWallet', () => ({ useWallet: vi.fn() }));
vi.mock('@/hooks/useWalletSend', () => ({ useWalletSend: vi.fn() }));
vi.mock('@/components/LoansCard', () => ({
  LoansCard: ({ place }: { place: string }) => <section aria-label={`Loans ${place}`} />,
}));
vi.mock('@/components/LenderWaitingCard', () => ({
  LenderWaitingCard: () => <section aria-label="Lender waiting" />,
}));
const askStep = vi.hoisted(() => ({ on: false, inWriter: false, back: vi.fn() }));
vi.mock('@/components/ForumLoader', async () => {
  const { useChromeBack } = await import('@/components/ViewHistoryRoot');
  const { useLayoutEffect, useState } = await import('react');
  const { AddBitcoinButton } = await import('@/components/OpenReceive');
  /** Like an ask-wizard step: registers the Back it gets from its parent's render. */
  function AskStep({ onBack }: { onBack: () => void }): ReactNode {
    const { setOverride } = useChromeBack();
    useLayoutEffect(() => {
      if (askStep.on) {
        setOverride({ labelKey: 'forum.askBack', onClick: onBack });
      }
    }, [onBack, setOverride]);
    return <p>Forum stub</p>;
  }
  /** Like an ask-wizard step inside the writer: mounts with it and registers its own Back. */
  function WriterAskStep(): ReactNode {
    const { setOverride } = useChromeBack();
    useLayoutEffect(() => {
      setOverride({ labelKey: 'forum.askBack', onClick: askStep.back });
      return () => {
        setOverride(null);
      };
    }, [setOverride]);
    return <p>Writer ask step</p>;
  }
  /**
   * Re-renders on demand, so the ask step registers its Back again (a new callback).
   * Shows a stand-in writer while `writer.open`, with a field and a successful post.
   */
  function Forum({ writer }: { writer?: ForumWriter }): ReactNode {
    const [renders, setRenders] = useState(0);
    const [form, setForm] = useState<'closed' | 'open' | 'focused'>('closed');
    return (
      <>
        <button
          type="button"
          onClick={() => {
            setForm('open');
          }}
        >
          Stub open form
        </button>
        <button
          type="button"
          onClick={() => {
            setForm('focused');
          }}
        >
          Stub open form with its field focused
        </button>
        <button
          type="button"
          onClick={() => {
            setForm('closed');
          }}
        >
          Stub close form
        </button>
        {form === 'closed' ? null : (
          <textarea aria-label="Stub form field" autoFocus={form === 'focused'} />
        )}
        <textarea aria-label="Stub reaction" />
        <input aria-label="Stub amount" inputMode="decimal" />
        <input type="checkbox" aria-label="Stub check" />
        <button
          type="button"
          onClick={() => {
            setRenders(renders + 1);
          }}
        >
          Forum re-render
        </button>
        <AskStep onBack={() => undefined} />
        <AddBitcoinButton />
        <button type="button" onClick={() => writer?.onOpen()}>
          Stub compose request
        </button>
        <button type="button" onClick={() => writer?.onClose()}>
          Stub late post
        </button>
        {writer?.open === true ? (
          <div data-testid="writer">
            <textarea aria-label="Writer field" />
            {askStep.inWriter ? <WriterAskStep /> : null}
            <button type="button" onClick={writer.onClose}>
              Stub posted
            </button>
          </div>
        ) : null}
      </>
    );
  }
  return {
    ForumLoader: Forum,
  };
});
vi.mock('@/components/WalletTour', () => ({
  WalletTour: ({ blocked }: { blocked: boolean }) => (
    <p>{blocked ? 'Tour waits' : 'Tour may show'}</p>
  ),
}));
vi.mock('@/components/WalletPanelView', () => ({
  WalletPanelView: ({ panel }: { panel: string }) => <p>Panel {panel}</p>,
}));

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock('next/navigation', () => ({
  useRouter: (): { push: (href: string) => void } => ({ push: vi.fn() }),
  usePathname: (): string => '/',
  useSearchParams: (): URLSearchParams => new URLSearchParams(),
}));

vi.mock('@/lib/api', () => ({
  fetchMessages: vi.fn().mockResolvedValue({ messages: [], nextCursor: null }),
  postMessage: vi.fn(),
  fetchMessagePhoto: vi.fn(),
  fetchReplies: vi.fn(),
  openConversation: vi.fn(),
  postMessageInvoice: vi.fn(),
  dismissForumLaws: vi.fn(),
  fetchGiftStats: vi.fn().mockResolvedValue({ spendOverTime: [] }),
  fetchFxSpot: vi
    .fn()
    .mockResolvedValue({ asOf: '2026-10-07T00:00:00.000Z', source: 'test', rates: {} }),
  markNotificationsReadForMessage: vi.fn().mockResolvedValue({ ok: true, tags: [] }),
}));

function walletWith(status: UseWalletResult['status']): UseWalletResult {
  return {
    status,
    balanceSats: null,
    retry: vi.fn(),
    downloading: false,
    setupFailed: false,
    retrying: false,
    keptBalanceSats: null,
  };
}

const SEND: UseWalletSendResult = {
  state: { step: 'input', error: null },
  busy: false,
  walletWait: null,
  retryWallet: vi.fn(),
  sending: false,
  text: '',
  setText: vi.fn(),
  comment: '',
  setComment: vi.fn(),
  submitInput: vi.fn(),
  sendTo: vi.fn(),
  submitAmount: vi.fn(),
  setSpeed: vi.fn(),
  setMethod: vi.fn(),
  submitMethod: vi.fn(),
  confirm: vi.fn(),
  cancel: vi.fn(() => false),
  abandon: vi.fn(),
};

/** The welcome screen under the chrome back slot, as `/welcome` mounts it. */
function renderWelcome(): void {
  renderWithLocale(
    <ChromeBackProvider>
      <ProfileChromeLeft hideHistoryArrow />
      <WelcomeScreen />
    </ChromeBackProvider>,
  );
}

beforeEach(() => {
  vi.mocked(useWallet).mockReturnValue(walletWith('disabled'));
  vi.mocked(useWalletSend).mockReturnValue(SEND);
  useAuthStore.setState({
    session: 'tok',
    account: {
      id: 'acc_1',
      linkingKey: null,
      role: 'basis',
      name: 'Ada',
      location: null,
      lightningAddress: null,
      lightningAddressVerified: false,
      forumLawsDismissed: false,
      createdAt: 1,
      rulesAgreedAt: 1_700_000_001,
      viewKey: 'a'.repeat(64),
      aboutMe: null,
      aboutMeHasPhoto: false,
      setup: null,
      missing: [],
    },
  });
});

afterEach(() => {
  cleanup();
});

describe('WelcomeScreen', () => {
  it('puts the loans card and the lender card below the heading and before the forum', () => {
    renderWelcome();
    const heading = screen.getByRole('heading', { name: 'Welcome, Ada' });
    const loans = screen.getByRole('region', { name: 'Loans welcome' });
    const lender = screen.getByRole('region', { name: 'Lender waiting' });
    const forum = screen.getByText('Forum stub');
    expect(heading.compareDocumentPosition(loans) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(loans.compareDocumentPosition(lender) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(lender.compareDocumentPosition(forum) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });

  it('shows a welcome without name or address forms', async () => {
    renderWithLocale(<WelcomeScreen />);
    expect(screen.getByRole('heading', { name: 'Welcome, Ada' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /send a gift/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /unlink/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /save name/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /log out/i })).toBeNull();
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Welcome, Ada' })).toBeTruthy();
    });
  });

  it('still renders a welcome heading when the store has no name', () => {
    useAuthStore.setState({
      session: 'tok',
      account: {
        id: 'acc_1',
        linkingKey: null,
        role: 'basis',
        name: null,
        location: null,
        lightningAddress: null,
        lightningAddressVerified: false,
        forumLawsDismissed: false,
        createdAt: 1,
        rulesAgreedAt: 1_700_000_001,
        viewKey: 'a'.repeat(64),
        aboutMe: null,
        aboutMeHasPhoto: false,
        setup: null,
        missing: [],
      },
    });
    renderWithLocale(<WelcomeScreen />);
    expect(screen.getByRole('heading', { name: /Welcome/ })).toBeTruthy();
  });
});

describe('WelcomeScreen writer', () => {
  afterEach(() => {
    askStep.inWriter = false;
    askStep.back.mockClear();
  });

  it('shows no + while signed out', () => {
    useAuthStore.setState({ session: null, account: null });
    renderWelcome();
    expect(screen.queryByRole('button', { name: 'Write a post' })).toBeNull();
    expect(document.querySelector('[data-plus-clearance]')).toBeNull();
  });

  it('ends the signed-in page with room under the last note for the +', () => {
    renderWelcome();
    const clearance = document.querySelector('[data-plus-clearance]') as HTMLElement;
    expect(clearance.getAttribute('aria-hidden')).toBe('true');
    expect(clearance.className).toBe('h-20 w-full shrink-0');
    expect(clearance.previousElementSibling?.textContent).toContain('Welcome, Ada');
  });

  it('floats an icon-only + at the bottom right, above Receive / Send when they are there', () => {
    renderWelcome();
    const plus = screen.getByRole('button', { name: 'Write a post' });
    expect(plus.textContent).toBe('');
    expect(plus.className).toContain('h-14 w-14');
    expect(plus.className).toContain('bg-app-btn text-app-btn-fg');
    expect(plus.className).toContain('absolute right-[11px] bottom-6 z-30 shadow-lg');
    expect(plus.className).toContain(
      'group-has-[[data-footer-actions]]/body:bottom-[calc(4.75rem+23px-1.75rem*var(--footer-collapse,0))]',
    );
    expect(plus.className).toContain('group-data-[footer-snap]/body:duration-320');
    expect(plus.querySelector('svg')?.getAttribute('class')).toContain('lucide-plus');
  });

  it('opens the writer on +, fades the + out, and the top-left Back closes it with the focus taken out', () => {
    renderWelcome();
    expect(screen.queryByTestId('writer')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Write a post' }));
    expect(screen.getByTestId('writer')).toBeTruthy();
    // The + stays mounted and fades out, so it cannot be seen, reached, or pressed.
    expect(plusAside(screen.getByRole('button', { name: 'Write a post' }))).toBe(true);
    const field = screen.getByRole('textbox', { name: 'Writer field' });
    field.focus();
    expect(document.activeElement).toBe(field);
    const blur = vi.fn();
    field.addEventListener('blur', blur);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(blur).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('writer')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    expect(plusAside(screen.getByRole('button', { name: 'Write a post' }))).toBe(false);
  });

  it('closes after a successful post, on the forum home event, and opens on a compose request', () => {
    renderWelcome();
    fireEvent.click(screen.getByRole('button', { name: 'Stub compose request' }));
    expect(screen.getByTestId('writer')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Stub posted' }));
    expect(screen.queryByTestId('writer')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Write a post' }));
    act(() => {
      window.dispatchEvent(new Event(FORUM_HOME_EVENT));
    });
    expect(screen.queryByTestId('writer')).toBeNull();
  });

  it('steps back through an Ask step inside the writer before the arrow closes it', () => {
    askStep.inWriter = true;
    renderWelcome();
    fireEvent.click(screen.getByRole('button', { name: 'Write a post' }));
    expect(screen.getByText('Writer ask step')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(askStep.back).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('writer')).toBeTruthy();
  });

  it('hides the + at once while a wallet view is open, and fades it otherwise', () => {
    vi.mocked(useWallet).mockReturnValue(walletWith('ready'));
    renderWelcome();
    const plus = (): HTMLElement => screen.getByRole('button', { name: 'Write a post' });
    expect(plusAside(plus())).toBe(false);
    expect(plus().className).toContain('transition-[opacity,visibility]');
    expect(plus().className).toContain('transition-[bottom,opacity,visibility]');
    fireEvent.click(screen.getByRole('button', { name: 'Receive' }));
    // The footer it sits above leaves in the same step: no fade and no glide (also not the one of a
    // settled footer) that would show it dropping.
    expect(plusAside(plus())).toBe(true);
    expect(plus().className).not.toContain('transition-[opacity,visibility]');
    expect(plus().className).not.toContain('transition-[bottom,opacity,visibility]');
  });

  it('brings the feed back at the scroll position it had when the writer opened', () => {
    const view = renderWithLocale(
      <ChromeBackProvider>
        <AppShell mode="fill" topLeft={<ProfileChromeLeft hideHistoryArrow />}>
          <WelcomeScreen />
        </AppShell>
      </ChromeBackProvider>,
    );
    const port = view.container.querySelector('[data-scrollport]') as HTMLElement;
    port.scrollTop = 240;
    fireEvent.click(screen.getByRole('button', { name: 'Write a post' }));
    port.scrollTop = 0;
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(port.scrollTop).toBe(240);
    // Closing again without a new opening leaves the page where it is.
    port.scrollTop = 30;
    act(() => {
      window.dispatchEvent(new Event(FORUM_HOME_EVENT));
    });
    expect(port.scrollTop).toBe(30);
  });

  it('shows the top of the feed after a post, and leaves Home its own scroll to the top', () => {
    const view = renderWithLocale(
      <ChromeBackProvider>
        <AppShell mode="fill" topLeft={<ProfileChromeLeft hideHistoryArrow />}>
          <WelcomeScreen />
        </AppShell>
      </ChromeBackProvider>,
    );
    const port = view.container.querySelector('[data-scrollport]') as HTMLElement;
    port.scrollTop = 240;
    fireEvent.click(screen.getByRole('button', { name: 'Write a post' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stub posted' }));
    expect(screen.queryByTestId('writer')).toBeNull();
    expect(port.scrollTop).toBe(0);
    port.scrollTop = 240;
    fireEvent.click(screen.getByRole('button', { name: 'Write a post' }));
    port.scrollTop = 12;
    act(() => {
      window.dispatchEvent(new Event(FORUM_HOME_EVENT));
    });
    expect(screen.queryByTestId('writer')).toBeNull();
    expect(port.scrollTop).toBe(12);
  });

  it('leaves the page and its focus alone when a post completes after the writer closed', () => {
    const view = renderWithLocale(
      <ChromeBackProvider>
        <AppShell mode="fill" topLeft={<ProfileChromeLeft hideHistoryArrow />}>
          <WelcomeScreen />
        </AppShell>
      </ChromeBackProvider>,
    );
    const port = view.container.querySelector('[data-scrollport]') as HTMLElement;
    port.scrollTop = 300;
    fireEvent.click(screen.getByRole('button', { name: 'Write a post' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.queryByTestId('writer')).toBeNull();
    expect(port.scrollTop).toBe(300);
    port.scrollTop = 140;
    const field = screen.getByRole('button', { name: 'Forum re-render' });
    field.focus();
    // ForumLoader's pay poll calls onClose once the note exists, also with the writer closed.
    fireEvent.click(screen.getByRole('button', { name: 'Stub late post' }));
    expect(port.scrollTop).toBe(140);
    expect(document.activeElement).toBe(field);
    expect(screen.queryByTestId('writer')).toBeNull();
  });

  it('posts from a writer opened outside a shell without moving anything', () => {
    renderWelcome();
    fireEvent.click(screen.getByRole('button', { name: 'Write a post' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stub posted' }));
    expect(screen.queryByTestId('writer')).toBeNull();
  });
});

/** The welcome screen inside the shell, with Receive / Send when `wallet` is ready. */
function renderInShell(wallet: 'ready' | 'disabled' = 'ready'): {
  body: HTMLElement;
  plus: () => HTMLElement;
} {
  vi.mocked(useWallet).mockReturnValue(walletWith(wallet));
  const view = renderWithLocale(
    <ChromeBackProvider>
      <AppShell mode="fill" topLeft={<ProfileChromeLeft hideHistoryArrow />}>
        <WelcomeScreen />
      </AppShell>
    </ChromeBackProvider>,
  );
  return {
    body: view.container.querySelector('[data-app-body]') as HTMLElement,
    plus: () => screen.getByRole('button', { name: 'Write a post' }),
  };
}

/** True while the + is faded out and cannot be pressed. */
function plusAside(plus: HTMLElement): boolean {
  return plus.className.endsWith(' pointer-events-none invisible opacity-0');
}

describe('WelcomeScreen while a text field in the page has the focus', () => {
  it('fades the + with the glide easing, at once with reduced motion', () => {
    const { plus } = renderInShell();
    expect(plus().className).toContain(
      'transition-[opacity,visibility] duration-250 ease-glide motion-reduce:transition-none',
    );
    expect(plus().className).toContain(
      'group-data-[footer-snap]/body:transition-[bottom,opacity,visibility] group-data-[footer-snap]/body:duration-320',
    );
    expect(plusAside(plus())).toBe(false);
  });

  it('leaves the + and Receive / Send in place while a form is open, and moves them aside only while its field has the focus', () => {
    const { body, plus } = renderInShell();
    expect(body.hasAttribute('data-footer-fold')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Stub open form' }));
    expect(plusAside(plus())).toBe(false);
    expect(body.hasAttribute('data-footer-fold')).toBe(false);
    act(() => {
      screen.getByRole('textbox', { name: 'Stub form field' }).focus();
    });
    expect(plusAside(plus())).toBe(true);
    expect(body.dataset['footerFold']).toBe('');
    // The focus leaves while the form stays open: both come back.
    act(() => {
      screen.getByRole('textbox', { name: 'Stub form field' }).blur();
    });
    expect(plusAside(plus())).toBe(false);
    expect(body.hasAttribute('data-footer-fold')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Stub close form' }));
    expect(plusAside(plus())).toBe(false);
  });

  it('holds the wallet tour back while Receive / Send are folded away', () => {
    renderInShell();
    expect(screen.getByText('Tour may show')).toBeTruthy();
    // An open form alone folds nothing: the tour may still show.
    fireEvent.click(screen.getByRole('button', { name: 'Stub open form' }));
    expect(screen.getByText('Tour may show')).toBeTruthy();
    act(() => {
      screen.getByRole('textbox', { name: 'Stub form field' }).focus();
    });
    expect(screen.getByText('Tour waits')).toBeTruthy();
    act(() => {
      screen.getByRole('textbox', { name: 'Stub form field' }).blur();
    });
    expect(screen.getByText('Tour may show')).toBeTruthy();
  });

  it('moves them aside when a form opens with its field focused', () => {
    const { body, plus } = renderInShell();
    fireEvent.click(screen.getByRole('button', { name: 'Stub open form with its field focused' }));
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Stub form field' }));
    expect(plusAside(plus())).toBe(true);
    expect(body.dataset['footerFold']).toBe('');
  });

  it('counts a focused field that left with its form as left', async () => {
    const { body, plus } = renderInShell();
    fireEvent.click(screen.getByRole('button', { name: 'Stub open form' }));
    const field = screen.getByRole('textbox', { name: 'Stub form field' });
    act(() => {
      field.focus();
    });
    expect(plusAside(plus())).toBe(true);
    // Another change of the page while the field keeps the focus: still aside.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Forum re-render' }), { detail: 0 });
      field.after(document.createElement('span'));
      await Promise.resolve();
    });
    expect(plusAside(plus())).toBe(true);
    // The form closes under the focused field: no click, so the focus never moved.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Stub close form' }), { detail: 0 });
      await Promise.resolve();
    });
    expect(field.isConnected).toBe(false);
    expect(plusAside(plus())).toBe(false);
    expect(body.hasAttribute('data-footer-fold')).toBe(false);
  });

  it('keeps them aside until a press that took the focus out of the field has ended', async () => {
    const { body, plus } = renderInShell();
    fireEvent.click(screen.getByRole('button', { name: 'Stub open form' }));
    const field = screen.getByRole('textbox', { name: 'Stub form field' });
    const close = screen.getByRole('button', { name: 'Stub close form' });
    /** Lets the task after a release run. */
    const afterRelease = async (): Promise<void> => {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    };
    act(() => {
      field.focus();
    });
    // The pointer goes down on a control of the form and takes the focus: still aside.
    act(() => {
      fireEvent.pointerDown(close);
      close.focus();
    });
    expect(plusAside(plus())).toBe(true);
    expect(body.dataset['footerFold']).toBe('');
    // A change of the page under the held pointer does not bring them back either.
    await act(async () => {
      field.after(document.createElement('span'));
      await Promise.resolve();
    });
    expect(plusAside(plus())).toBe(true);
    // Released, and pressed again before the release counted: the new press holds them.
    act(() => {
      fireEvent.pointerUp(close);
      fireEvent.pointerDown(close);
    });
    await afterRelease();
    expect(plusAside(plus())).toBe(true);
    // Released: after its click both are back.
    act(() => {
      fireEvent.pointerUp(close);
    });
    expect(plusAside(plus())).toBe(true);
    await afterRelease();
    expect(plusAside(plus())).toBe(false);
    expect(body.hasAttribute('data-footer-fold')).toBe(false);

    // A press from one field into another keeps them aside throughout.
    const amount = screen.getByRole('textbox', { name: 'Stub amount' });
    act(() => {
      field.focus();
    });
    act(() => {
      fireEvent.pointerDown(amount);
      amount.focus();
    });
    expect(plusAside(plus())).toBe(true);
    act(() => {
      fireEvent.pointerUp(amount);
    });
    await afterRelease();
    expect(plusAside(plus())).toBe(true);
    // A cancelled press (a scroll) that took the focus ends the same way.
    act(() => {
      fireEvent.pointerDown(close);
      amount.blur();
    });
    expect(plusAside(plus())).toBe(true);
    act(() => {
      fireEvent.pointerCancel(close);
    });
    await afterRelease();
    expect(plusAside(plus())).toBe(false);
  });

  it('moves them aside while a text field in the page has the focus, not for a checkbox', () => {
    const { body, plus } = renderInShell();
    act(() => {
      screen.getByRole('textbox', { name: 'Stub reaction' }).focus();
    });
    expect(plusAside(plus())).toBe(true);
    expect(body.dataset['footerFold']).toBe('');
    // From the text to the amount: still aside.
    act(() => {
      screen.getByRole('textbox', { name: 'Stub amount' }).focus();
    });
    expect(plusAside(plus())).toBe(true);
    act(() => {
      screen.getByRole('checkbox', { name: 'Stub check' }).focus();
    });
    expect(plusAside(plus())).toBe(false);
    act(() => {
      screen.getByRole('textbox', { name: 'Stub amount' }).focus();
    });
    expect(plusAside(plus())).toBe(true);
    act(() => {
      screen.getByRole('textbox', { name: 'Stub amount' }).blur();
    });
    expect(plusAside(plus())).toBe(false);
    expect(body.hasAttribute('data-footer-fold')).toBe(false);
  });

  it('does not count a field outside the page', () => {
    const { plus } = renderInShell();
    const outside = document.createElement('textarea');
    document.body.append(outside);
    act(() => {
      screen.getByRole('textbox', { name: 'Stub reaction' }).focus();
    });
    act(() => {
      outside.focus();
    });
    expect(plusAside(plus())).toBe(false);
    outside.remove();
  });

  it('hides the + also without Receive / Send', () => {
    const { body, plus } = renderInShell('disabled');
    expect(screen.queryByRole('button', { name: 'Receive' })).toBeNull();
    act(() => {
      screen.getByRole('textbox', { name: 'Stub reaction' }).focus();
    });
    expect(plusAside(plus())).toBe(true);
    expect(body.hasAttribute('data-footer-fold')).toBe(false);
  });
});

describe('WelcomeScreen wallet', () => {
  it('shows no Receive or Send without a configured wallet or when signed out', () => {
    renderWelcome();
    expect(screen.queryByRole('button', { name: 'Receive' })).toBeNull();
    cleanup();
    vi.mocked(useWallet).mockReturnValue(walletWith('ready'));
    useAuthStore.setState({ session: null, account: null });
    renderWelcome();
    expect(screen.queryByRole('button', { name: 'Receive' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
  });

  it('opens Receive over the hidden feed with the top-left Back, and Back returns to the feed', () => {
    vi.mocked(useWallet).mockReturnValue(walletWith('ready'));
    renderWelcome();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Receive' }));
    expect(screen.getByText('Panel receive')).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: 'Welcome, Ada', hidden: true }).closest('.hidden'),
    ).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Receive' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.queryByText('Panel receive')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Welcome, Ada' }).closest('.hidden')).toBeNull();
    expect(screen.getByRole('button', { name: 'Receive' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
  });

  it('opens Receive here from Add Bitcoin in a pay sheet, closing the writer first', () => {
    vi.mocked(useWallet).mockReturnValue(walletWith('ready'));
    renderWelcome();
    fireEvent.click(screen.getByRole('button', { name: 'Write a post' }));
    expect(screen.getByTestId('writer')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add Bitcoin', hidden: true }));
    expect(screen.queryByTestId('writer')).toBeNull();
    expect(screen.getByText('Panel receive')).toBeTruthy();
  });

  it('opens Send while ready, and the forum home event closes it', () => {
    vi.mocked(useWallet).mockReturnValue(walletWith('ready'));
    renderWelcome();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(screen.getByText('Panel send')).toBeTruthy();
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    act(() => {
      window.dispatchEvent(new Event(FORUM_HOME_EVENT));
    });
    expect(screen.queryByText('Panel send')).toBeNull();
    expect(screen.getByRole('button', { name: 'Send' })).toBeTruthy();
  });

  it('keeps Send enabled and opens it while the wallet connects', () => {
    vi.mocked(useWallet).mockReturnValue(walletWith('connecting'));
    renderWelcome();
    const send = screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement;
    expect(send.disabled).toBe(false);
    expect((screen.getByRole('button', { name: 'Receive' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
    fireEvent.click(send);
    expect(screen.getByText('Panel send')).toBeTruthy();
  });
});

describe('WelcomeScreen with an ask step', () => {
  afterEach(() => {
    askStep.on = false;
  });

  it('does not re-render the forum when an ask step sets the top-left Back, also with a wallet view open', () => {
    askStep.on = true;
    vi.mocked(useWallet).mockReturnValue(walletWith('ready'));
    renderWelcome();
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Receive' }));
    expect(screen.getByText('Panel receive')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.queryByText('Panel receive')).toBeNull();
    expect(screen.getByText('Forum stub')).toBeTruthy();
  });

  it('keeps the wallet view Back on top when the hidden ask step registers again', () => {
    askStep.on = true;
    vi.mocked(useWallet).mockReturnValue(walletWith('ready'));
    renderWelcome();
    fireEvent.click(screen.getByRole('button', { name: 'Receive' }));
    fireEvent.click(screen.getByRole('button', { name: 'Forum re-render' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.queryByText('Panel receive')).toBeNull();
  });
});

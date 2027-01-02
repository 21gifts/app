import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeEventSource, stubEventSource } from '@/__tests__/fake-event-source';
import { renderWithLocale } from '@/__tests__/render-with-locale';
import { shopInvoice } from '@/__tests__/shop-invoice';
import { useFiatPreference } from '@/components/FiatPreferenceProvider';
import { PayLinkScreen } from '@/components/PayLinkScreen';
import * as spotRate from '@/hooks/useSpotRate';
import { encodeLnurl } from '@/lib/lnurl';
import { formatBitcoin, spotRateDay } from '@/lib/stats-money';

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock('next/navigation', () => ({
  useRouter: (): { push: (href: string) => void } => ({ push: vi.fn() }),
  usePathname: (): string => '/',
}));

const ADA = 'LNURL1DP68GURN8GHJ7V339ENKJEN5WVHJUAM9D3KZ66MWDAMKUTMVDE6HYMRS9ASKGCGMXDMGQ';
const originalUserAgent = navigator.userAgent;

function setUserAgent(userAgent: string): void {
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: userAgent });
}

const profile = {
  name: 'Ada Lovelace',
  username: 'ada',
  minSats: 1,
  maxSats: 100,
};

/** Switches the preferred fiat to PHP, as a change on another screen would. */
function PreferPhp(): ReactElement {
  const { setFiat } = useFiatPreference();
  return (
    <button type="button" onClick={() => setFiat('PHP')}>
      Prefer PHP
    </button>
  );
}

function postedInvoice(): boolean {
  return vi
    .mocked(fetch)
    .mock.calls.some(
      (call) =>
        String(call[0]).includes('/invoice') &&
        (call[1] as RequestInit | undefined)?.method === 'POST',
    );
}

type FetchHandler = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

/**
 * Stubs `fetch` for the Lightning-only path: `POST /pay/:username/payment`
 * answers 503 `stablecoin_unavailable`, so an entered amount is minted, and the
 * pay link names no payment, so an open till shows the invoice error.
 */
function mockFetch(handler: FetchHandler) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/payment')) {
        return Response.json(
          { error: 'Stablecoin payment is unavailable', code: 'stablecoin_unavailable' },
          { status: 503 },
        );
      }
      if (String(input).startsWith('/.well-known/lnurlp/')) {
        return ocpError('NO_PENDING_PAYMENT', 404);
      }
      return handler(input, init);
    }),
  );
}

/** Stubs `fetch` with `handler` alone, for the shop payment paths. */
function mockShopFetch(handler: FetchHandler) {
  vi.stubGlobal('fetch', vi.fn(handler));
}

/** What a connection of the page follows. */
interface Followed {
  charge: string | null;
  payment: string | null;
}

/** Name and data of one event of the api. */
type ApiEvent = [type: string, data?: unknown];

const GONE: ApiEvent = ['gone'];

/** The api tells the state of a payment: p1 of charge `chg_1`, for 21 sats, unless it says otherwise. */
function told(
  paymentStatus: string,
  options: {
    payment?: string;
    charge?: string | null;
    sats?: number;
    status?: string;
    comparing?: boolean;
  } = {},
): ApiEvent {
  const { payment = 'p1', charge = 'chg_1', sats = 21, comparing = false } = options;
  const status = options.status ?? (paymentStatus === 'paid' ? 'Completed' : 'Pending');
  return ['payment', { payment, charge, amountSats: sats, status, paymentStatus, comparing }];
}

/** An open payment p1 for 21 sats; nothing for a charge the page has no id of. */
const tellOpen = ({ charge, payment }: Followed): ApiEvent | null =>
  charge === '' ? null : told('open', { charge, payment: payment ?? 'p1' });

/** What the api tells on a new connection, or `null` while there is nothing to tell. */
let tell: (followed: Followed) => ApiEvent | null = tellOpen;

/** A connection of the page to the api, which tells the state on hand on opening. */
class TellingEventSource extends FakeEventSource {
  constructor(url: string) {
    super(url);
    const query = new URL(url, 'https://21.gifts').searchParams;
    const event = tell({ charge: query.get('charge'), payment: query.get('payment') });
    queueMicrotask(() => {
      if (event !== null && this.readyState !== FakeEventSource.CLOSED) {
        void this.emit(...event);
      }
    });
  }
}

/** Addresses of the connections the page opened, oldest first. */
function connections(): string[] {
  return FakeEventSource.opened.map(({ url }) => url);
}

beforeEach(() => {
  tell = tellOpen;
  stubEventSource();
  vi.stubGlobal('EventSource', TellingEventSource);
});

afterEach(() => {
  cleanup();
  setUserAgent(originalUserAgent);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.cookie = 'fiat=; Max-Age=0; Path=/';
  sessionStorage.clear();
});

describe('PayLinkScreen', () => {
  it('shows the invalid link without fetching', async () => {
    mockFetch(async () => {
      throw new Error('should not fetch');
    });
    renderWithLocale(<PayLinkScreen lightning="" />);
    expect((await screen.findByRole('alert')).textContent).toBe('This payment link is not valid.');
    expect(document.querySelector('path[d^="M12 32v24"]')).not.toBeNull();
    expect(document.querySelector('path[d^="M199.3 516.4"]')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('shows an empty amount after the field is left', async () => {
    mockFetch(async () => Response.json(profile));
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByRole('heading', { name: 'Ada Lovelace' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
    fireEvent.blur(screen.getByLabelText('Amount'));
    expect(screen.getByRole('alert').textContent).toBe('Enter a whole number.');
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it('shows the name and rejects an amount outside the window', async () => {
    mockFetch(async () => Response.json(profile));
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByRole('heading', { name: 'Ada Lovelace' })).toBeTruthy();
    expect(document.querySelector('path[d^="M199.3 516.4"]')).not.toBeNull();
    expect(document.querySelector('path[d^="M12 32v24"]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Enter a whole number.');
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('alert').textContent).toBe('Enter an amount from ₿1 to ₿100.');
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '101' } });
    expect(screen.getByRole('alert').textContent).toBe('Enter an amount from ₿1 to ₿100.');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('alert').textContent).toBe('Enter an amount from ₿1 to ₿100.');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('names the currency when the spot rate cannot price a kept fiat amount', async () => {
    mockFetch(async (input) => {
      if (String(input).includes('/fx/spot')) {
        return Response.json({
          asOf: '2026-09-24T00:00:00.000Z',
          source: 'test',
          rates: { USD: '84000.00' },
        });
      }
      return Response.json(profile);
    });
    renderWithLocale(
      <>
        <PreferPhp />
        <PayLinkScreen lightning={ADA} />
      </>,
      'en',
      'ch',
      'USD',
    );
    expect(await screen.findByRole('heading', { name: 'Ada Lovelace' })).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'USD' })).toHaveProperty('disabled', false);
    });
    fireEvent.click(screen.getByRole('button', { name: 'USD' }));
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '0.05' } });
    fireEvent.click(screen.getByRole('button', { name: 'Prefer PHP' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'PHP' })).toHaveProperty('disabled', true);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect((await screen.findByRole('alert')).textContent).toBe('No PHP exchange rate yet.');
    fireEvent.submit(screen.getByRole('button', { name: 'Continue' }).closest('form')!);
    expect(screen.getByRole('alert').textContent).toBe('No PHP exchange rate yet.');
    expect(postedInvoice()).toBe(false);
  });

  it('says the exchange rate is still loading, then names the missing rate once it settles', async () => {
    const day = spotRateDay({ USD: '100000.00' });
    expect(day).not.toBeNull();
    let spot: { rateDay: typeof day; loading: boolean } = { rateDay: day, loading: false };
    const spy = vi.spyOn(spotRate, 'useSpotRateState').mockImplementation(() => ({
      rateDay: spot.rateDay,
      loading: spot.loading,
    }));
    try {
      mockFetch(async () => Response.json(profile));
      const view = renderWithLocale(<PayLinkScreen lightning={ADA} />, 'en', 'ch', 'USD');
      expect(await screen.findByRole('heading', { name: 'Ada Lovelace' })).toBeTruthy();
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'USD' })).toHaveProperty('disabled', false);
      });
      fireEvent.click(screen.getByRole('button', { name: 'USD' }));
      fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '1.00' } });
      spot = { rateDay: null, loading: true };
      view.rerender(<PayLinkScreen lightning={ADA} />);
      fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
      expect(screen.getByRole('alert').textContent).toBe('The USD exchange rate is still loading.');
      expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(
        true,
      );
      fireEvent.submit(screen.getByRole('button', { name: 'Continue' }).closest('form')!);
      expect(screen.getByRole('alert').textContent).toBe('The USD exchange rate is still loading.');
      expect(postedInvoice()).toBe(false);
      spot = { rateDay: null, loading: false };
      view.rerender(<PayLinkScreen lightning={ADA} />);
      expect(screen.getByRole('alert').textContent).toBe('No USD exchange rate yet.');
      fireEvent.submit(screen.getByRole('button', { name: 'Continue' }).closest('form')!);
      expect(screen.getByRole('alert').textContent).toBe('No USD exchange rate yet.');
      expect(postedInvoice()).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });

  it('shows the invoice QR after a successful mint', async () => {
    mockFetch(async (input, init) => {
      if (String(input).endsWith('/invoice')) {
        expect(init?.method).toBe('POST');
        expect(init?.body).toBe(JSON.stringify({ amountSats: 21 }));
        return Response.json({ pr: 'lnbc210n1paylink', amountSats: 21, charge: null });
      }
      return Response.json(profile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await screen.findByRole('heading', { name: 'Ada Lovelace' });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    const pay = screen.getByRole('button', { name: 'Pay with a Bitcoin wallet app' });
    expect(pay.textContent).toBe('Pay');
    expect(pay.querySelector('img')).toBeNull();
    expect(pay.parentElement?.className).toContain('w-[16.625rem]');
    const hrefs: string[] = [];
    const previous = window.location;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        get href(): string {
          return 'http://localhost/';
        },
        set href(value: string) {
          hrefs.push(value);
        },
      },
    });
    fireEvent.click(pay);
    Object.defineProperty(window, 'location', { configurable: true, value: previous });
    expect(hrefs).toEqual(['lightning:lnbc210n1paylink']);
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
    expect(screen.queryByLabelText('Amount')).toBeNull();
    expect(screen.getByText('₿21')).toBeTruthy();
    expect(screen.getByText(/left/)).toBeTruthy();
  });

  it('shows a typed fiat amount on the invoice, not the spot of the sats', async () => {
    mockFetch(async (input, init) => {
      const url = String(input);
      if (url.includes('/fx/spot')) {
        return Response.json({
          asOf: '2026-09-24T00:00:00.000Z',
          source: 'test',
          rates: { USD: '2000000.00' },
        });
      }
      if (url.endsWith('/invoice')) {
        expect(init?.body).toBe(JSON.stringify({ amountSats: 1 }));
        return Response.json({ pr: 'lnbc10n1paylink', amountSats: 1, charge: null });
      }
      return Response.json(profile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />, 'en', 'ch', 'USD');
    expect(await screen.findByRole('heading', { name: 'Ada Lovelace' })).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'USD' })).toHaveProperty('disabled', false);
    });
    fireEvent.click(screen.getByRole('button', { name: 'USD' }));
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '0.01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('₿1')).toBeTruthy();
    expect(screen.getByText('$0.01')).toBeTruthy();
    expect(screen.queryByText('$0.02')).toBeNull();
  });

  it('keeps the form when the invoice request fails', async () => {
    mockFetch(async (input) => {
      if (String(input).endsWith('/invoice')) {
        return new Response('no', { status: 502 });
      }
      return Response.json(profile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await screen.findByRole('heading', { name: 'Ada Lovelace' });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Could not create the invoice.');
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it('treats a profile error and a thrown invoice request as failures', async () => {
    mockFetch(async () => new Response('missing', { status: 404 }));
    const { unmount } = renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect((await screen.findByRole('alert')).textContent).toBe('This payment link is not valid.');
    unmount();

    mockFetch(async (input) => {
      if (String(input).endsWith('/invoice')) {
        throw new Error('offline');
      }
      return Response.json(profile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await screen.findByRole('heading', { name: 'Ada Lovelace' });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Could not create the invoice.');
  });

  it('ignores a profile response that arrives after unmount', async () => {
    let resolveGet: (response: Response) => void = () => undefined;
    mockFetch(
      () =>
        new Promise((resolve) => {
          resolveGet = resolve;
        }),
    );
    const { unmount } = renderWithLocale(<PayLinkScreen lightning={ADA} />);
    unmount();
    resolveGet(Response.json(profile));
    await waitFor(() => {
      expect(fetch).toHaveBeenCalled();
    });
  });

  it('ignores an error status that arrives after unmount', async () => {
    let resolveGet: (response: Response) => void = () => undefined;
    mockFetch(
      () =>
        new Promise((resolve) => {
          resolveGet = resolve;
        }),
    );
    const { unmount } = renderWithLocale(<PayLinkScreen lightning={ADA} />);
    unmount();
    resolveGet(new Response('missing', { status: 404 }));
    await waitFor(() => {
      expect(fetch).toHaveBeenCalled();
    });
  });

  it('ignores a profile failure that arrives after unmount', async () => {
    let rejectGet: (error: Error) => void = () => undefined;
    mockFetch(
      () =>
        new Promise((_resolve, reject) => {
          rejectGet = reject;
        }),
    );
    const { unmount } = renderWithLocale(<PayLinkScreen lightning={ADA} />);
    unmount();
    rejectGet(new Error('offline'));
    await waitFor(() => {
      expect(fetch).toHaveBeenCalled();
    });
  });

  it('opens the generic lightning link without an invoice QR on an Android phone', async () => {
    setUserAgent(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
    );
    mockFetch(async (input) => {
      if (String(input).endsWith('/invoice')) {
        return Response.json({ pr: 'lnbc210n1paylink', amountSats: 21, charge: null });
      }
      return Response.json(profile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await screen.findByRole('heading', { name: 'Ada Lovelace' });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    const pay = await screen.findByRole('button', { name: 'Pay with a Bitcoin wallet app' });
    expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
    const hrefs: string[] = [];
    const previous = window.location;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        get href(): string {
          return 'http://localhost/';
        },
        set href(value: string) {
          hrefs.push(value);
        },
      },
    });
    fireEvent.click(pay);
    Object.defineProperty(window, 'location', { configurable: true, value: previous });
    expect(hrefs).toEqual(['lightning:lnbc210n1paylink']);
  });

  it('does not apply an in-flight invoice after the link changes', async () => {
    const bob = encodeLnurl('https://21.gifts/.well-known/lnurlp/bob');
    let releaseInvoice: (response: Response) => void = () => undefined;
    mockFetch(async (input) => {
      const url = String(input);
      if (url.endsWith('/invoice')) {
        return new Promise((resolve) => {
          releaseInvoice = resolve;
        });
      }
      if (url.endsWith('/pay/bob')) {
        return Response.json({ name: 'Bob', username: 'bob', minSats: 1, maxSats: 100 });
      }
      return Response.json(profile);
    });
    const view = renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByRole('heading', { name: 'Ada Lovelace' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(postedInvoice()).toBe(true);
    });
    view.rerender(<PayLinkScreen lightning={bob} />);
    expect(await screen.findByRole('heading', { name: 'Bob' })).toBeTruthy();
    releaseInvoice(Response.json({ pr: 'lnbc210n1paylink', amountSats: 21, charge: null }));
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Ada Lovelace' })).toBeNull();
    });
    expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Pay with a Bitcoin wallet app' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy();
  });

  it('drops an invoice body that arrives after the link changes', async () => {
    const bob = encodeLnurl('https://21.gifts/.well-known/lnurlp/bob');
    let releaseJson: (() => void) | undefined;
    mockFetch(async (input) => {
      const url = String(input);
      if (url.endsWith('/invoice')) {
        return {
          ok: true,
          json: () =>
            new Promise((resolve) => {
              releaseJson = () => resolve({ pr: 'lnbc210n1paylink', amountSats: 21, charge: null });
            }),
        } as Response;
      }
      if (url.endsWith('/pay/bob')) {
        return Response.json({ name: 'Bob', username: 'bob', minSats: 1, maxSats: 100 });
      }
      return Response.json(profile);
    });
    const view = renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByRole('heading', { name: 'Ada Lovelace' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(releaseJson).toBeTypeOf('function');
    });
    view.rerender(<PayLinkScreen lightning={bob} />);
    expect(await screen.findByRole('heading', { name: 'Bob' })).toBeTruthy();
    releaseJson?.();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy();
    });
    expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
  });

  it('does not show a stale invoice failure after the link changes', async () => {
    const bob = encodeLnurl('https://21.gifts/.well-known/lnurlp/bob');
    let rejectInvoice: (error: Error) => void = () => undefined;
    mockFetch(async (input) => {
      const url = String(input);
      if (url.endsWith('/invoice')) {
        return new Promise((_resolve, reject) => {
          rejectInvoice = reject;
        });
      }
      if (url.endsWith('/pay/bob')) {
        return Response.json({ name: 'Bob', username: 'bob', minSats: 1, maxSats: 100 });
      }
      return Response.json(profile);
    });
    const view = renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByRole('heading', { name: 'Ada Lovelace' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(postedInvoice()).toBe(true);
    });
    view.rerender(<PayLinkScreen lightning={bob} />);
    expect(await screen.findByRole('heading', { name: 'Bob' })).toBeTruthy();
    rejectInvoice(new Error('offline'));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy();
    });
    expect(screen.queryByText('Could not create the invoice.')).toBeNull();
  });

  it('drops the previous person when the link changes', async () => {
    mockFetch(async () => Response.json(profile));
    const view = renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByRole('heading', { name: 'Ada Lovelace' })).toBeTruthy();
    view.rerender(<PayLinkScreen lightning="" />);
    expect((await screen.findByRole('alert')).textContent).toBe('This payment link is not valid.');
    expect(screen.queryByRole('heading', { name: 'Ada Lovelace' })).toBeNull();
    expect(screen.queryByLabelText('Amount')).toBeNull();
  });

  it('mints only once when submit fires twice before the response', async () => {
    let release: (response: Response) => void = () => undefined;
    mockFetch(async (input) => {
      if (String(input).endsWith('/invoice')) {
        return new Promise((resolve) => {
          release = resolve;
        });
      }
      return Response.json(profile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await screen.findByRole('heading', { name: 'Ada Lovelace' });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '21' } });
    const form = document.querySelector('form');
    if (form === null) {
      throw new Error('amount form missing');
    }
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => {
      expect(
        vi.mocked(fetch).mock.calls.filter((call) => String(call[0]).endsWith('/invoice')).length,
      ).toBe(1);
    });
    expect(
      vi.mocked(fetch).mock.calls.filter((call) => String(call[0]).endsWith('/payment')).length,
    ).toBe(1);
    release(Response.json({ pr: 'lnbc210n1paylink', amountSats: 21, charge: null }));
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    expect(document.querySelector('form')).toBeNull();
    expect(
      vi.mocked(fetch).mock.calls.filter((call) => String(call[0]).endsWith('/invoice')).length,
    ).toBe(1);
  });

  it('treats a profile body that cannot be parsed as an invalid link', async () => {
    mockFetch(async () => new Response('not-json', { status: 200 }));
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect((await screen.findByRole('alert')).textContent).toBe('This payment link is not valid.');
  });

  it('shows an open till whose pay link names no payment with the error, and never mints', async () => {
    const fixed = 1_700_000_000_000;
    vi.spyOn(Date, 'now').mockReturnValue(fixed);
    mockFetch(async () =>
      Response.json({
        ...profile,
        minSats: 238093,
        maxSats: 238093,
        charge: { amountSats: 238093, expiresAt: new Date(fixed + 300_000).toISOString() },
      }),
    );
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByText('5:00 left')).toBeTruthy();
    expect(document.querySelector('path[d^="M199.3 516.4"]')).not.toBeNull();
    expect(document.querySelector('path[d^="M12 32v24"]')).toBeNull();
    expect(screen.getByText("₿238'093")).toBeTruthy();
    expect(screen.queryByLabelText('Amount')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
    expect((await screen.findByRole('alert')).textContent).toBe('Could not create the invoice.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Pay with a Bitcoin wallet app' })).toBeNull();
    expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
    expect(postedInvoice()).toBe(false);
  });

  it('keeps the amount form when the till charge is missing or not payable', async () => {
    const fixed = 1_700_000_000_000;
    vi.spyOn(Date, 'now').mockReturnValue(fixed);
    const charges: unknown[] = [
      null,
      { amountSats: 0, expiresAt: new Date(fixed + 300_000).toISOString() },
      { amountSats: 1.5, expiresAt: new Date(fixed + 300_000).toISOString() },
      { amountSats: 21, expiresAt: fixed },
      { amountSats: 21, expiresAt: 'not-a-date' },
      { amountSats: 21, expiresAt: new Date(fixed - 1_000).toISOString() },
    ];
    for (const charge of charges) {
      mockFetch(async (input) => {
        if (String(input).endsWith('/invoice')) {
          throw new Error('should not mint');
        }
        return Response.json({ ...profile, charge });
      });
      const view = renderWithLocale(<PayLinkScreen lightning={ADA} />);
      expect(await screen.findByRole('button', { name: 'Continue' })).toBeTruthy();
      view.unmount();
    }
  });

  it('shows an open till when the charge id is not a string', async () => {
    const fixed = 1_700_000_000_000;
    vi.spyOn(Date, 'now').mockReturnValue(fixed);
    mockFetch(async () => {
      return Response.json({
        ...profile,
        charge: {
          id: 12,
          amountSats: 21,
          expiresAt: new Date(fixed + 300_000).toISOString(),
        },
      });
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByText('₿21')).toBeTruthy();
    expect(screen.queryByLabelText('Amount')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
  });

  it('shows an open till when the charge id is a string', async () => {
    const fixed = 1_700_000_000_000;
    vi.spyOn(Date, 'now').mockReturnValue(fixed);
    mockFetch(async () => {
      return Response.json({
        ...profile,
        charge: {
          id: 'chg_1',
          amountSats: 21,
          expiresAt: new Date(fixed + 300_000).toISOString(),
        },
      });
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByText('₿21')).toBeTruthy();
    expect(screen.queryByLabelText('Amount')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
  });

  it('shows the spot under an open till whose fiat fields are null', async () => {
    const fixed = 1_700_000_000_000;
    vi.spyOn(Date, 'now').mockReturnValue(fixed);
    mockFetch(async (input) => {
      const url = String(input);
      if (url.includes('/fx/spot')) {
        return Response.json({
          asOf: '2026-09-24T00:00:00.000Z',
          source: 'test',
          rates: { USD: '84000.00' },
        });
      }
      return Response.json({
        ...profile,
        charge: {
          amountSats: 238093,
          expiresAt: new Date(fixed + 300_000).toISOString(),
          amountCurrency: null,
          amount: null,
          amountUsd: null,
          amountChf: null,
          amountEur: null,
          amountPhp: null,
        },
      });
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />, 'en', 'ch', 'USD');
    expect(await screen.findByText("₿238'093")).toBeTruthy();
    await waitFor(() => {
      const spotCalls = vi
        .mocked(fetch)
        .mock.calls.filter(([input]) => String(input).includes('/fx/spot'));
      expect(spotCalls).toHaveLength(1);
    });
    expect(screen.getByText('$200.00')).toBeTruthy();
  });

  it('shows a stored visitor snapshot under an open till that has no typed pair', async () => {
    const fixed = 1_700_000_000_000;
    vi.spyOn(Date, 'now').mockReturnValue(fixed);
    mockFetch(async (input) => {
      const url = String(input);
      if (url.includes('/fx/spot')) {
        return Response.json({
          asOf: '2026-09-24T00:00:00.000Z',
          source: 'test',
          rates: { USD: '84000.00' },
        });
      }
      return Response.json({
        ...profile,
        charge: {
          amountSats: 238093,
          expiresAt: new Date(fixed + 300_000).toISOString(),
          amountCurrency: null,
          amount: null,
          amountUsd: '5.00',
          amountChf: null,
          amountEur: null,
          amountPhp: null,
        },
      });
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />, 'en', 'ch', 'USD');
    expect(await screen.findByText('$5.00')).toBeTruthy();
    expect(screen.getByText("₿238'093")).toBeTruthy();
    expect(screen.queryByText('$200.00')).toBeNull();
  });

  it('shows 12.00 PHP on a pending charge to a viewer whose currency is USD', async () => {
    const fixed = 1_700_000_000_000;
    vi.spyOn(Date, 'now').mockReturnValue(fixed);
    mockFetch(async (input) => {
      const url = String(input);
      if (url.includes('/fx/spot')) {
        return Response.json({
          asOf: '2026-09-24T00:00:00.000Z',
          source: 'test',
          rates: { USD: '100000.00' },
        });
      }
      return Response.json({
        ...profile,
        charge: {
          amountSats: 21,
          expiresAt: new Date(fixed + 300_000).toISOString(),
          amountCurrency: 'PHP',
          amount: '12.00',
          amountUsd: null,
          amountChf: null,
          amountEur: null,
          amountPhp: null,
        },
      });
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />, 'en', 'ch', 'USD');
    expect(await screen.findByText('₱12.00')).toBeTruthy();
    expect(screen.getByText('₿21')).toBeTruthy();
    expect(screen.queryByText('$0.02')).toBeNull();
    expect(screen.queryByText(/\$/)).toBeNull();
  });

  it('shows an empty stored PHP amount as ₱0.00 on a pending charge', async () => {
    const fixed = 1_700_000_000_000;
    vi.spyOn(Date, 'now').mockReturnValue(fixed);
    mockFetch(async (input) => {
      const url = String(input);
      if (url.includes('/fx/spot')) {
        return Response.json({
          asOf: '2026-09-24T00:00:00.000Z',
          source: 'test',
          rates: { USD: '100000.00' },
        });
      }
      return Response.json({
        ...profile,
        charge: {
          amountSats: 21,
          expiresAt: new Date(fixed + 300_000).toISOString(),
          amountCurrency: 'PHP',
          amount: '',
          amountUsd: null,
          amountChf: null,
          amountEur: null,
          amountPhp: null,
        },
      });
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />, 'en', 'ch', 'USD');
    expect(await screen.findByText('₱0.00')).toBeTruthy();
    expect(screen.getByText('₿21')).toBeTruthy();
    expect(screen.queryByText('$0.02')).toBeNull();
  });

  it('stays on bitcoin when a profile has no charge and a rate is loaded', async () => {
    mockFetch(async (input) => {
      if (String(input).includes('/fx/spot')) {
        return Response.json({
          asOf: '2026-09-24T00:00:00.000Z',
          source: 'test',
          rates: { USD: '84000.00' },
        });
      }
      return Response.json(profile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />, 'en', 'ch', 'USD');
    expect(await screen.findByRole('heading', { name: 'Ada Lovelace' })).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'USD' })).toHaveProperty('disabled', false);
    });
    expect(screen.getByRole('button', { name: '₿' })).toHaveProperty('ariaPressed', 'true');
    expect(screen.queryByText(/\$/)).toBeNull();
  });

  it('returns to the amount form when the till runs out', async () => {
    mockFetch(async () => {
      return Response.json({
        ...profile,
        charge: { amountSats: 21, expiresAt: new Date(Date.now() + 1_200).toISOString() },
      });
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByText(/left/)).toBeTruthy();
    await waitFor(
      () => {
        expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy();
      },
      { timeout: 4000 },
    );
    expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
  });

  it('returns to the amount form when a confirmed payment runs out', async () => {
    const start = 1_700_000_000_000;
    vi.spyOn(Date, 'now').mockReturnValue(start);
    mockFetch(async (input) => {
      if (String(input).endsWith('/invoice')) {
        return Response.json({ pr: 'lnbc210n1paylink', amountSats: 21, charge: null });
      }
      return Response.json(profile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await screen.findByRole('heading', { name: 'Ada Lovelace' });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('5:00 left')).toBeTruthy();
    vi.spyOn(Date, 'now').mockReturnValue(start + 5 * 60 * 1000 + 1);
    await waitFor(
      () => {
        expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy();
      },
      { timeout: 4000 },
    );
    expect(screen.queryByText(/left/)).toBeNull();
  });

  it('enables Continue when the till expires while its payment is still opening', async () => {
    const expiresAt = new Date(Date.now() + 1_200).toISOString();
    mockShopFetch(async (input) =>
      isAdaLink(String(input))
        ? pending()
        : Response.json({ ...profile, charge: { amountSats: 21, expiresAt } }),
    );
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByText(/left/)).toBeTruthy();
    await waitFor(
      () => {
        const button = screen.getByRole('button', { name: 'Continue' });
        expect(button.hasAttribute('disabled')).toBe(false);
      },
      { timeout: 4000 },
    );
  });

  it("ignores a till's payment that arrives after unmount", async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    let release: (response: Response) => void = () => undefined;
    mockShopFetch(async (input) =>
      isAdaLink(String(input))
        ? new Promise((resolve) => {
            release = resolve;
          })
        : Response.json(chargeProfile),
    );
    const view = renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByText('5:00 left')).toBeTruthy();
    await waitFor(() => {
      expect(fetchedUrls()).toContain(ADA_HELD);
    });
    view.unmount();
    release(Response.json(shopPayLink()));
    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });
    expect(fetchedUrls().some((url) => url.startsWith('/lnurlp/'))).toBe(false);
  });
});

const FIXED = 1_700_000_000_000;
const CALLBACK = 'https://21.gifts/lnurlp/cb/ada';
const DETAIL = detailUrl();
/** The string the shop's invoices commit to. */
const METADATA = '[["text/plain","Ada Lovelace"]]';
/** The shop's invoice for the 21 sats of payment p1. */
const SHOP_PR = shopInvoice(21, METADATA);
/** The pay link, answered at once. */
const ADA_LINK = '/.well-known/lnurlp/ada?version=2&timeout=0';
/** The pay link, held by the api until a payment opens: a till whose payment is not known yet. */
const ADA_HELD = '/.well-known/lnurlp/ada?version=2&timeout=10';

function isAdaLink(url: string): boolean {
  return url === ADA_LINK || url === ADA_HELD;
}

/** A whole-sat amount below one bitcoin as the pay link writes it in BTC (`21` → `0.00000021`). */
function btcText(sats: number): string {
  return `0.${String(sats).padStart(8, '0')}`;
}

type PayLinkMethod = [method: string, assets: string[], available?: boolean];

/** An OpenCryptoPay pay request for one shop payment (21 sats unless `sats` says otherwise). */
function shopPayLink(
  options: {
    id?: string;
    callback?: string;
    payment?: string;
    quote?: string;
    expiresInMs?: number;
    method?: string;
    methods?: PayLinkMethod[];
    sats?: number;
    price?: object;
  } = {},
): object {
  const methods: PayLinkMethod[] = options.methods ?? [
    ['Lightning', ['BTC']],
    [options.method ?? 'Polygon', ['USDT']],
  ];
  return {
    version: 2,
    id: options.id ?? 'ada',
    tag: 'payRequest',
    callback: options.callback ?? CALLBACK,
    metadata: METADATA,
    quote: {
      id: options.quote ?? 'q1',
      expiration: new Date(FIXED + (options.expiresInMs ?? 300_000)).toISOString(),
      payment: options.payment ?? 'p1',
    },
    requestedAmount: options.price ?? { asset: 'BTC', amount: btcText(options.sats ?? 21) },
    methods: methods.map(([method, assets, available]) => ({
      method,
      available: available ?? true,
      assets: assets.map((asset) => ({ asset })),
    })),
  };
}

/** The Lightning detail url of the callback. */
function detailUrl(quote = 'q1'): string {
  return `${CALLBACK}?version=2&quote=${quote}&method=Lightning&asset=BTC`;
}

/** The Lightning transaction details: the shop's invoice for `sats`. */
function detailsAnswer(
  sats = 21,
  options: { expiresAt?: number; metadata?: string; mark?: string } = {},
): Response {
  return Response.json({
    version: 2,
    method: 'Lightning',
    asset: 'BTC',
    amount: btcText(sats),
    expiryDate: new Date(options.expiresAt ?? Date.UTC(2999, 0, 1)).toISOString(),
    pr: shopInvoice(sats, options.metadata ?? METADATA, options.mark),
  });
}

/** An OpenCryptoPay error answer. */
function ocpError(code: string, status: number, retryAfter?: number): Response {
  return Response.json(
    { version: 2, status: 'ERROR', code, reason: 'text', retryAfter },
    { status },
  );
}

/** The profile of a till with an open charge. */
function tillProfile(id: string, sats: number, figure: object = {}): object {
  return {
    ...profile,
    minSats: sats,
    maxSats: sats,
    charge: {
      id,
      amountSats: sats,
      expiresAt: new Date(FIXED + 300_000).toISOString(),
      ...figure,
    },
  };
}

const chargeProfile = tillProfile('chg_1', 21);

/** A shop whose pay link names payment p1 and its invoice; an entered amount opens p1. */
function mockOpenShop(
  profiles: object | (() => object | undefined),
  details: () => Response | Promise<Response> = detailsAnswer,
  links: () => Response | Promise<Response> = () => Response.json(shopPayLink()),
): void {
  mockShopFetch(async (input) => {
    const url = String(input);
    if (url === '/pay/ada/payment') {
      return Response.json({ payment: 'p1', expiresAt: new Date(FIXED + 300_000).toISOString() });
    }
    if (isAdaLink(url)) {
      return links();
    }
    if (url === DETAIL) {
      return details();
    }
    if (url !== '/pay/ada') {
      throw new Error(`unexpected ${url}`);
    }
    return Response.json(typeof profiles === 'function' ? profiles() : profiles);
  });
}

/** Every text the page shows from now on. */
function watchTexts(): () => string[] {
  const seen: string[] = [];
  const observer = new MutationObserver(() => {
    seen.push(String(document.body.textContent));
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  return () => seen;
}

function fetchedUrls(): string[] {
  return vi.mocked(fetch).mock.calls.map((call) => String(call[0]));
}

function captureHrefs(click: () => void): string[] {
  const hrefs: string[] = [];
  const previous = window.location;
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      get href(): string {
        return 'http://localhost/';
      },
      set href(value: string) {
        hrefs.push(value);
      },
    },
  });
  click();
  Object.defineProperty(window, 'location', { configurable: true, value: previous });
  return hrefs;
}

/** Waits forever, as a stalled request does. */
function pending(): Promise<Response> {
  return new Promise(() => undefined);
}

async function enterAmount(value = '21'): Promise<void> {
  await screen.findByRole('heading', { name: 'Ada Lovelace' });
  fireEvent.change(screen.getByLabelText('Amount'), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
}

describe('PayLinkScreen shop payment', () => {
  it("shows the till's shop payment from the pay link and never mints", async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    mockShopFetch(async (input) => {
      const url = String(input);
      if (url.endsWith('/invoice')) {
        throw new Error('should not mint');
      }
      if (isAdaLink(url)) {
        return Response.json(shopPayLink());
      }
      if (url === DETAIL) {
        return detailsAnswer();
      }
      return Response.json(chargeProfile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    expect(screen.getByText('5:00 left')).toBeTruthy();
    expect(screen.getByText('₿21')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Waiting for payment…');
    expect(screen.getByText('Polygon')).toBeTruthy();
    expect(screen.getByText('USDT')).toBeTruthy();
    expect(screen.getByText('Lightning')).toBeTruthy();
    expect(
      screen.getByText(
        'To pay with USDT, scan the sticker with a wallet that supports OpenCryptoPay version 2.',
      ),
    ).toBeTruthy();
    expect(connections()).toEqual(['/lnurlp/events/ada?charge=chg_1']);
    const hrefs = captureHrefs(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Pay with a Bitcoin wallet app' }));
    });
    expect(hrefs).toEqual([`lightning:${SHOP_PR}`]);
  });

  it('shows no stablecoin line, wallet hint, or phone invoice QR for a Lightning-only quote', async () => {
    setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)');
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    mockShopFetch(async (input) => {
      const url = String(input);
      if (url.endsWith('/invoice')) {
        throw new Error('should not mint');
      }
      if (isAdaLink(url)) {
        return Response.json(shopPayLink({ methods: [['Lightning', ['BTC']]] }));
      }
      if (url === DETAIL) {
        return detailsAnswer();
      }
      return Response.json(chargeProfile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await waitFor(() => {
      expect(
        (
          screen.getByRole('button', {
            name: 'Pay with a Bitcoin wallet app',
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false);
    });
    expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
    expect(screen.queryByText(/OpenCryptoPay|USDT|USDC/)).toBeNull();
    expect(screen.getByText('Waiting for payment…')).toBeTruthy();
    expect(postedInvoice()).toBe(false);
    expect(screen.getAllByText(/left/)).toHaveLength(1);
  });

  describe('with a till charge typed as PHP 12.00', () => {
    const PRICE = { asset: 'PHP', amount: '12', typedAmount: '12.00' };

    /** The profile of a charge, for the sats PHP 12.00 was worth when it was opened. */
    function pesoProfile(sats: number, id = 'chg_1'): object {
      return tillProfile(id, sats, { amountCurrency: 'PHP', amount: '12.00' });
    }

    /** Answers the profiles in turn (the last one repeats) and the details. */
    function mockPeso(
      profiles: object[],
      details: () => Response | Promise<Response>,
      payment = 'p1',
    ): () => number {
      let read = 0;
      mockShopFetch(async (input) => {
        const url = String(input);
        if (isAdaLink(url)) {
          return Response.json(shopPayLink({ price: PRICE, payment }));
        }
        if (url === DETAIL) {
          return details();
        }
        if (url === '/pay/ada') {
          read += 1;
          return Response.json(profiles[Math.min(read, profiles.length) - 1]);
        }
        throw new Error(`unexpected ${url}`);
      });
      return () => read;
    }

    beforeEach(() => {
      vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    });

    it('shows the typed figure and the invoice of a pay request that names no sats', async () => {
      const profiles = mockPeso([pesoProfile(21)], () => detailsAnswer());
      renderWithLocale(<PayLinkScreen lightning={ADA} />, 'en', 'ch', 'USD');
      expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
      expect(screen.getByText('₱12.00')).toBeTruthy();
      expect(screen.getByText('₿21')).toBeTruthy();
      expect(screen.queryByText(/\$/)).toBeNull();
      expect(profiles()).toBe(1);
      const hrefs = captureHrefs(() => {
        fireEvent.click(screen.getByRole('button', { name: 'Pay with a Bitcoin wallet app' }));
      });
      expect(hrefs).toEqual([`lightning:${SHOP_PR}`]);
    });

    it('asks for the invoice again with Try again', async () => {
      const answers = [ocpError('TEMPORARILY_UNAVAILABLE', 503, 5)];
      mockPeso([pesoProfile(21)], () => answers.shift() ?? detailsAnswer());
      renderWithLocale(<PayLinkScreen lightning={ADA} />);
      fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
      expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    });

    it('ends a payment whose invoice is for other sats, and never shows it for them again', async () => {
      const seen = watchTexts();
      // Paid as soon as the page listens again: still not for the 20 sats it shows.
      tell = () => told(connections().length === 1 ? 'open' : 'paid', { sats: 20 });
      const profiles = mockPeso([pesoProfile(20)], () => detailsAnswer());
      renderWithLocale(<PayLinkScreen lightning={ADA} />);
      expect((await screen.findByRole('alert')).textContent).toBe('Could not create the invoice.');
      const before = connections().length;
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await waitFor(() => {
        expect(connections()).toHaveLength(before + 1);
      });
      expect((await screen.findByRole('alert')).textContent).toBe('Could not create the invoice.');
      // One load and one more.
      expect(profiles()).toBe(2);
      expect(seen().some((text) => text.includes('₿20'))).toBe(true);
      expect(seen().filter((text) => text.includes('Paid'))).toEqual([]);
      expect(screen.queryByRole('status')).toBeNull();
      expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Pay with a Bitcoin wallet app' })).toBeNull();
    });

    it.each([
      ['hangs', pending],
      ['is refused', () => ocpError('METHOD_UNAVAILABLE', 400)],
    ])(
      "never shows Paid beside a replaced charge's sats while the detail %s",
      async (_name, detail) => {
        const seen = watchTexts();
        tell = ({ charge }) =>
          charge === 'chg_new' ? told('paid', { payment: 'p2', charge: 'chg_new' }) : GONE;
        mockPeso([pesoProfile(20, 'chg_old'), pesoProfile(21, 'chg_new')], detail, 'p2');
        renderWithLocale(<PayLinkScreen lightning={ADA} />);
        expect(await screen.findByText('Paid ✓')).toBeTruthy();
        expect(screen.getByText('₿21')).toBeTruthy();
        expect(seen().some((text) => text.includes('₿20'))).toBe(true);
        expect(seen().filter((text) => /₿20.*(Paid|Waiting)/.test(text))).toEqual([]);
      },
    );

    it('returns to the amount form when the till has no charge any more', async () => {
      tell = () => GONE;
      mockPeso([pesoProfile(20), profile], pending, 'p2');
      renderWithLocale(<PayLinkScreen lightning={ADA} />);
      expect(await screen.findByLabelText('Amount')).toBeTruthy();
      // An event that was already on its way when the connection closed changes nothing.
      await FakeEventSource.latest.emit(...told('paid', { payment: 'p2' }));
      expect(screen.getByLabelText('Amount')).toBeTruthy();
      expect(screen.queryByText('Paid ✓')).toBeNull();
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });

  it('shows no figure and no deadline of an old charge for a new one of the same bitcoin amount', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    const seen = watchTexts();
    tell = ({ charge }) =>
      charge === 'chg_new' ? told('paid', { payment: 'p2', charge: 'chg_new' }) : GONE;
    const profiles = [
      tillProfile('chg_old', 21, { amountCurrency: 'PHP', amount: '12.00' }),
      tillProfile('chg_new', 21),
    ];
    mockShopFetch(async (input) => {
      const url = String(input);
      if (isAdaLink(url)) {
        return Response.json(shopPayLink({ payment: 'p2' }));
      }
      return url === '/pay/ada' ? Response.json(profiles.shift()) : pending();
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByText('Paid ✓')).toBeTruthy();
    expect(seen().some((text) => text.includes('₱12.00'))).toBe(true);
    expect(seen().filter((text) => /₱12.*(Paid|Waiting)/.test(text))).toEqual([]);
    expect(screen.queryByText('₱12.00')).toBeNull();
  });

  it('offers no pay request for other sats, and goes on following the payment of the charge', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    let profiles = 0;
    mockShopFetch(async (input) => {
      const url = String(input);
      if (url.endsWith('/invoice') || url.startsWith(CALLBACK) || url.startsWith('/lnurlp/')) {
        throw new Error(`unexpected ${url}`);
      }
      if (isAdaLink(url)) {
        return Response.json(shopPayLink({ payment: 'p2', sats: 50 }));
      }
      if (url === '/pay/ada') {
        profiles += 1;
      }
      return Response.json(chargeProfile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect((await screen.findByRole('alert')).textContent).toBe('Could not create the invoice.');
    const links = (): number => fetchedUrls().filter((url) => isAdaLink(url)).length;
    const before = links();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(links()).toBe(before + 1);
    });
    expect((await screen.findByRole('alert')).textContent).toBe('Could not create the invoice.');
    expect(screen.getByText('₿21')).toBeTruthy();
    expect(screen.queryByText('₿50')).toBeNull();
    expect(screen.queryAllByRole('listitem')).toEqual([]);
    expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
    // Paid from the sticker before the pay link named the next payment.
    await FakeEventSource.latest.emit(...told('paid'));
    expect(screen.getByText('Paid ✓')).toBeTruthy();
    expect(profiles).toBe(1);
    expect(postedInvoice()).toBe(false);
  });

  it('ends a payment whose invoice disagrees with its own price after the one reload', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    let profiles = 0;
    tell = () => told('open', { payment: 'p2', sats: 50 });
    mockShopFetch(async (input) => {
      const url = String(input);
      if (isAdaLink(url)) {
        return Response.json(shopPayLink({ payment: 'p2', sats: 50 }));
      }
      if (url === DETAIL) {
        return detailsAnswer(21);
      }
      if (url !== '/pay/ada') {
        return pending();
      }
      profiles += 1;
      return Response.json(profiles === 1 ? chargeProfile : tillProfile('chg_1', 50));
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect((await screen.findByRole('alert')).textContent).toBe('Could not create the invoice.');
    expect(fetchedUrls()).toContain(DETAIL);
    expect(profiles).toBe(2);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
  });

  it('hides the invoice on its way and closes the connection once paid', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    mockOpenShop(chargeProfile);
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    const connection = FakeEventSource.latest;
    await connection.emit(...told('accepted'));
    expect(screen.getByText('On its way')).toBeTruthy();
    expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Pay with a Bitcoin wallet app' })).toBeNull();
    expect(screen.queryByText('USDT')).toBeNull();
    expect(screen.queryByText('5:00 left')).toBeNull();
    expect(connection.readyState).toBe(1);
    await connection.emit(...told('paid'));
    expect(screen.getByText('Paid ✓')).toBeTruthy();
    expect(connection.readyState).toBe(FakeEventSource.CLOSED);
    expect(connections()).toEqual(['/lnurlp/events/ada?charge=chg_1']);
  });

  it('shows an ended payment as Ended until it is closed, then never mints for the live till', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    mockOpenShop(chargeProfile);
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    await FakeEventSource.latest.emit(...told('ended'));
    expect(screen.getByText('Ended')).toBeTruthy();
    expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Pay with a Bitcoin wallet app' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
    tell = () => told('ended', { status: 'Expired' });
    await FakeEventSource.latest.emit(...told('ended', { status: 'Expired' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Could not create the invoice.');
    expect(screen.queryByText('Ended')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
    expect(screen.getByText('5:00 left')).toBeTruthy();
    // The first load and the one reload; Try again does not load the profile again.
    expect(fetchedUrls().filter((url) => url === '/pay/ada')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Could not create the invoice.');
    expect(fetchedUrls().filter((url) => url === '/pay/ada')).toHaveLength(2);
    expect(postedInvoice()).toBe(false);
  });

  it('shows the amount form once the payment of a till that ran out is closed', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    const profiles: object[] = [chargeProfile, profile];
    mockOpenShop(() => profiles.shift());
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    await FakeEventSource.latest.emit(...told('ended'));
    now.mockReturnValue(FIXED + 300_001);
    // Let the page's clock see the till run out.
    await new Promise((resolve) => {
      setTimeout(resolve, 1_200);
    });
    expect(screen.getByText('Ended')).toBeTruthy();
    await FakeEventSource.latest.emit(...told('ended', { status: 'Expired' }));
    expect(await screen.findByRole('button', { name: 'Continue' })).toBeTruthy();
    expect(screen.getByLabelText('Amount')).toBeTruthy();
    expect(screen.queryByText('Ended')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/left/)).toBeNull();
  });

  it('returns an entered amount whose payment closed unpaid to the amount form', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    mockOpenShop(profile);
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await enterAmount();
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    expect(connections()).toEqual(['/lnurlp/events/ada?payment=p1']);
    await FakeEventSource.latest.emit(...told('ended', { charge: null }));
    expect(screen.getByText('Ended')).toBeTruthy();
    expect(screen.queryByLabelText('Amount')).toBeNull();
    await FakeEventSource.latest.emit(...told('ended', { charge: null, status: 'Expired' }));
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
    expect((screen.getByLabelText('Amount') as HTMLInputElement).value).toBe('21');
    expect(screen.queryByText('Ended')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/left/)).toBeNull();
    expect(fetchedUrls().filter((url) => url === '/pay/ada/payment')).toHaveLength(1);
    expect(postedInvoice()).toBe(false);
  });

  it.each([
    ['no longer knows the payment', GONE],
    ['tells that it was replaced', told('ended', { charge: null, status: 'Cancelled' })],
  ])('asks for the amount again when the api %s', async (_name, event) => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    mockOpenShop(profile);
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await enterAmount();
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    await FakeEventSource.latest.emit(...event);
    expect(screen.getByRole('alert').textContent).toBe(
      'Another payer entered an amount first. Enter yours again.',
    );
    expect(screen.queryByText('Waiting for payment…')).toBeNull();
    expect(postedInvoice()).toBe(false);
  });

  it('keeps Paid, and no invoice, when an invoice for other sats answers after it', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    let release: (response: Response) => void = () => undefined;
    mockOpenShop(
      chargeProfile,
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByText('Waiting for payment…')).toBeTruthy();
    await waitFor(() => {
      expect(fetchedUrls()).toContain(DETAIL);
    });
    // The api told Paid together with the 21 sats of this charge.
    await FakeEventSource.latest.emit(...told('paid'));
    await act(async () => {
      release(detailsAnswer(50));
      await new Promise((resolve) => {
        setTimeout(resolve, 20);
      });
    });
    expect(screen.getByText('Paid ✓')).toBeTruthy();
    expect(screen.getByText('₿21')).toBeTruthy();
    expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
    expect(fetchedUrls().filter((url) => url === '/pay/ada')).toHaveLength(1);
  });

  it.each([
    ['a till', chargeProfile],
    ['an entered amount', profile],
  ])('never shows Paid of %s for other sats than the page shows', async (_name, body) => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    const seen = watchTexts();
    mockOpenShop(body);
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    const charge = body === profile ? null : 'chg_1';
    if (charge === null) {
      await enterAmount();
    }
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    tell = () => told('paid', { charge, sats: 50 });
    await FakeEventSource.latest.emit(...told('paid', { charge, sats: 50 }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
    expect(seen().filter((text) => text.includes('Paid'))).toEqual([]);
  });

  it('removes the invoice before it reads again for a payment that is open again', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    const links = [() => Response.json(shopPayLink()), pending];
    mockOpenShop(chargeProfile, detailsAnswer, () => (links.shift() as () => Response)());
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    await FakeEventSource.latest.emit(...told('accepted'));
    await FakeEventSource.latest.emit(...told('open'));
    // The read stalls: no invoice and no method of before is offered meanwhile.
    expect(links).toEqual([]);
    expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
    expect(screen.queryAllByRole('listitem')).toEqual([]);
    expect(
      (screen.getByRole('button', { name: 'Pay with a Bitcoin wallet app' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it('offers nothing for a payment that is not pending while the pay link is read again', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    const links = [() => Response.json(shopPayLink()), pending];
    mockOpenShop(
      chargeProfile,
      () => ocpError('PAYMENT_NOT_PENDING', 409),
      () => (links.shift() as () => Response)(),
    );
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await waitFor(() => {
      expect(links).toEqual([]);
    });
    expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
    expect(screen.queryAllByRole('listitem')).toEqual([]);
    expect(
      (screen.getByRole('button', { name: 'Pay with a Bitcoin wallet app' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it('says so when the connection breaks before the api named the payment, and goes on once it does', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    tell = () => null;
    mockOpenShop(chargeProfile);
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await waitFor(() => {
      expect(connections()).toHaveLength(1);
    });
    await FakeEventSource.latest.emit('error');
    expect(screen.getByRole('alert').textContent).toBe('Could not create the invoice.');
    // The browser connected again by itself.
    await FakeEventSource.latest.emit(...told('open'));
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  /** Nothing can be paid: no invoice, no method, no scan hint, and no working Pay. */
  function expectNoOffer(): void {
    expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
    expect(screen.queryAllByRole('listitem')).toEqual([]);
    expect(screen.queryByText(/scan the sticker/)).toBeNull();
    expect(
      (screen.queryByRole('button', { name: 'Pay with a Bitcoin wallet app' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  }

  it.each([
    ['a break', ['error'] as ApiEvent],
    ['an unknown pair of statuses', told('open', { status: 'Completed' })],
    ['a payment that is paid and cancelled', told('paid', { status: 'Cancelled' })],
  ])(
    'offers nothing after %s until the api tells again that the payment is open',
    async (_name, event) => {
      vi.spyOn(Date, 'now').mockReturnValue(FIXED);
      mockOpenShop(chargeProfile);
      renderWithLocale(<PayLinkScreen lightning={ADA} />);
      expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
      await FakeEventSource.latest.emit(...event);
      expect(screen.getByRole('status').textContent).toBe('Checking the payment…');
      expect(screen.queryByText('Paid ✓')).toBeNull();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.queryByLabelText('Amount')).toBeNull();
      expectNoOffer();
      await FakeEventSource.latest.emit(...told('open', { comparing: true }));
      expectNoOffer();
      await FakeEventSource.latest.emit(...told('open'));
      expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
      expect(screen.getByText('Waiting for payment…')).toBeTruthy();
      // The invoice was read again: the one of before may not be payable any more.
      expect(fetchedUrls().filter((url) => url === DETAIL)).toHaveLength(2);
    },
  );

  it('offers no invoice of before a break while another transfer settles since', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    const details = [detailsAnswer, () => ocpError('TEMPORARILY_UNAVAILABLE', 503, 5)];
    mockOpenShop(chargeProfile, () => (details.shift() as () => Response)());
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    await FakeEventSource.latest.emit('error');
    await FakeEventSource.latest.emit(...told('open'));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'A payment may already be on its way. Wait a moment, then try again.',
    );
    expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Pay with a Bitcoin wallet app' })).toBeNull();
    expect(screen.queryAllByRole('listitem')).toEqual([]);
    expect(screen.queryByText(/scan the sticker/)).toBeNull();
  });

  it('offers no invoice of an entered amount before the api told that its payment is open', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    tell = () => null;
    mockOpenShop(profile);
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await enterAmount();
    await waitFor(() => {
      expect(fetchedUrls()).toContain(DETAIL);
    });
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 20);
      });
    });
    expect(screen.getByRole('status').textContent).toBe('Checking the payment…');
    expectNoOffer();
    // A wallet paid from the sticker in the meantime.
    await FakeEventSource.latest.emit(...told('accepted', { charge: null }));
    expect(screen.getByText('On its way')).toBeTruthy();
    expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
  });

  it('hides the invoice at its deadline and goes on following the payment', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    mockShopFetch(async (input) => {
      const url = String(input);
      if (isAdaLink(url)) {
        return Response.json(shopPayLink());
      }
      if (url === DETAIL) {
        return detailsAnswer(21, { expiresAt: FIXED + 60_000 });
      }
      return Response.json(chargeProfile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    now.mockReturnValue(FIXED + 60_000);
    await waitFor(
      () => {
        expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
      },
      { timeout: 3000 },
    );
    expect(screen.queryByRole('button', { name: 'Pay with a Bitcoin wallet app' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.queryByText('Lightning')).toBeNull();
    // The quote runs on: a wallet can still pay the other way.
    expect(screen.getByText('Polygon')).toBeTruthy();
    now.mockReturnValue(FIXED + 300_001);
    await waitFor(
      () => {
        expect(screen.queryByText('Polygon')).toBeNull();
      },
      { timeout: 3000 },
    );
    expect(screen.queryByText(/left/)).toBeNull();
    expect(screen.queryByText(/scan the sticker/)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Waiting for payment…')).toBeTruthy();
    // A transfer made in time still moves the payment on.
    await FakeEventSource.latest.emit(...told('accepted'));
    expect(await screen.findByText('On its way')).toBeTruthy();
  }, 10_000);

  it('hands an invoice to no wallet when its deadline passed since the clock last moved', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    mockShopFetch(async (input) => {
      const url = String(input);
      if (isAdaLink(url)) {
        return Response.json(shopPayLink());
      }
      if (url === DETAIL) {
        return detailsAnswer(21, { expiresAt: FIXED + 300_000 });
      }
      return Response.json(chargeProfile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    const pay = screen.getByRole('button', { name: 'Pay with a Bitcoin wallet app' });
    now.mockReturnValue(FIXED + 300_000);
    expect(captureHrefs(() => fireEvent.click(pay))).toEqual([]);
    expect(screen.queryByRole('button', { name: 'Pay with a Bitcoin wallet app' })).toBeNull();
    expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
    expect(screen.getByText('Waiting for payment…')).toBeTruthy();
  });

  it('retries a failed Lightning detail with Try again and without minting', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    let details = 0;
    mockShopFetch(async (input) => {
      const url = String(input);
      if (url.endsWith('/invoice')) {
        throw new Error('should not mint');
      }
      if (isAdaLink(url)) {
        return Response.json(shopPayLink());
      }
      if (url === DETAIL) {
        details += 1;
        return details === 1 ? new Response('expired', { status: 404 }) : detailsAnswer();
      }
      return Response.json(chargeProfile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect((await screen.findByRole('alert')).textContent).toBe('Could not create the invoice.');
    expect(screen.queryByRole('button', { name: 'Pay with a Bitcoin wallet app' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(details).toBe(2);
  });

  it('shows the till error without minting when the pay link cannot be read', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    let links = 0;
    mockShopFetch(async (input) => {
      const url = String(input);
      if (url.endsWith('/invoice')) {
        throw new Error('should not mint');
      }
      if (isAdaLink(url)) {
        links += 1;
        return links === 1 ? new Response('busy', { status: 503 }) : Response.json(shopPayLink());
      }
      if (url === DETAIL) {
        return detailsAnswer();
      }
      return Response.json(chargeProfile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect((await screen.findByRole('alert')).textContent).toBe('Could not create the invoice.');
    expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Waiting for payment…')).toBeTruthy();
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    expect(links).toBe(2);
    expect(postedInvoice()).toBe(false);
  });

  it('opens a payer payment and checks that the pay link carries it', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    const bodies: string[] = [];
    mockShopFetch(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/invoice')) {
        throw new Error('should not mint');
      }
      if (url === '/pay/ada/payment') {
        bodies.push(String(init?.body));
        return Response.json({
          payment: 'p1',
          expiresAt: new Date(FIXED + 300_000).toISOString(),
        });
      }
      if (isAdaLink(url)) {
        return Response.json(shopPayLink());
      }
      if (url === DETAIL) {
        return detailsAnswer();
      }
      return Response.json(profile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await enterAmount();
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    expect(bodies).toEqual([JSON.stringify({ amountSats: 21 })]);
    expect(screen.getByText('5:00 left')).toBeTruthy();
    expect(screen.getByText('USDT')).toBeTruthy();
    expect(screen.queryByLabelText('Amount')).toBeNull();
  });

  /**
   * A shop payment of the pay link with a USD spot rate; `starts` holds each start body, and
   * `linkSats` is the payment's sats on the pay link (by default the sats of the last start, as
   * the api names the payer's amount, or 21 before any start).
   */
  function mockPricedShop(
    starts: string[],
    profileBody: object = profile,
    linkSats?: number,
  ): void {
    const sats = (): number => {
      const last = starts.at(-1);
      const started =
        last === undefined ? 21 : (JSON.parse(last) as { amountSats: number }).amountSats;
      return linkSats ?? started;
    };
    tell = ({ charge }) => told('open', { charge, sats: sats() });
    mockShopFetch(async (input, init) => {
      const url = String(input);
      if (url.includes('/fx/spot')) {
        return Response.json({
          asOf: '2026-09-24T00:00:00.000Z',
          source: 'test',
          rates: { USD: '84000.00' },
        });
      }
      if (url.endsWith('/invoice')) {
        throw new Error('should not mint');
      }
      if (url === '/pay/ada/payment') {
        starts.push(String(init?.body));
        return Response.json({ payment: 'p1', expiresAt: new Date(FIXED + 300_000).toISOString() });
      }
      if (isAdaLink(url)) {
        return Response.json(shopPayLink({ sats: sats() }));
      }
      if (url === DETAIL) {
        return detailsAnswer(sats());
      }
      return Response.json(profileBody);
    });
  }

  it('shows a fiat amount exactly as the payer typed it beside the bitcoin', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    const starts: string[] = [];
    mockPricedShop(starts, { ...profile, maxSats: 100_000_000 });
    renderWithLocale(<PayLinkScreen lightning={ADA} />, 'en', 'ch', 'USD');
    await screen.findByRole('heading', { name: 'Ada Lovelace' });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'USD' })).toHaveProperty('disabled', false);
    });
    fireEvent.click(screen.getByRole('button', { name: 'USD' }));
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '1234,125' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    expect(starts).toHaveLength(1);
    const sats = (JSON.parse(starts[0] as string) as { amountSats: number }).amountSats;
    // The typed digits, every one of them, not the sats converted back through the spot.
    expect(screen.getByText("$1'234.125")).toBeTruthy();
    expect(screen.getByText(formatBitcoin(sats, 'ch'))).toBeTruthy();
    expect(screen.queryByText("$1'234.13")).toBeNull();
    expect(screen.queryByText("$1'234.12")).toBeNull();
  });

  it('pads a typed fiat amount to two decimals without rounding it', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    const starts: string[] = [];
    mockPricedShop(starts, { ...profile, maxSats: 100_000_000 });
    renderWithLocale(<PayLinkScreen lightning={ADA} />, 'en', 'ch', 'USD');
    await screen.findByRole('heading', { name: 'Ada Lovelace' });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'USD' })).toHaveProperty('disabled', false);
    });
    fireEvent.click(screen.getByRole('button', { name: 'USD' }));
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: ' 5 ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    expect(screen.getByText('$5.00')).toBeTruthy();
  });

  it('shows only bitcoin for an amount typed in bitcoin, even with a spot rate', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    const starts: string[] = [];
    mockPricedShop(starts, { ...profile, maxSats: 300_000 });
    renderWithLocale(<PayLinkScreen lightning={ADA} />, 'en', 'ch', 'USD');
    await screen.findByRole('heading', { name: 'Ada Lovelace' });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'USD' })).toHaveProperty('disabled', false);
    });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '238093' } });
    // The live counter under the field may use the spot while bitcoin is still typed.
    expect(screen.getByText(/\$200\.00/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    expect(starts).toEqual([JSON.stringify({ amountSats: 238093 })]);
    expect(screen.getByText("₿238'093")).toBeTruthy();
    expect(screen.queryByText(/\$/)).toBeNull();
  });

  it("shows the spot under a till's shop payment that stored no figure", async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    mockPricedShop([], tillProfile('chg_1', 238093), 238093);
    renderWithLocale(<PayLinkScreen lightning={ADA} />, 'en', 'ch', 'USD');
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    expect(await screen.findByText('$200.00')).toBeTruthy();
    expect(screen.getByText("₿238'093")).toBeTruthy();
  });

  it("shows 12.00 PHP on a till's shop payment for a viewer whose currency is USD", async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    mockPricedShop(
      [],
      {
        ...profile,
        charge: {
          id: 'chg_1',
          amountSats: 238093,
          expiresAt: new Date(FIXED + 300_000).toISOString(),
          amountCurrency: 'PHP',
          amount: '12.00',
          amountUsd: '200.00',
          amountChf: null,
          amountEur: null,
          amountPhp: '12.00',
        },
      },
      238093,
    );
    renderWithLocale(<PayLinkScreen lightning={ADA} />, 'en', 'ch', 'USD');
    expect(await screen.findByText('₱12.00')).toBeTruthy();
    expect(screen.getByText("₿238'093")).toBeTruthy();
    expect(screen.queryByText('$200.00')).toBeNull();
    expect(screen.queryByText(/\$/)).toBeNull();
  });

  describe.each([
    ['another payment', () => Response.json(shopPayLink({ payment: 'p2' }))],
    // The same payment id, but 50 sats instead of the 21 entered.
    ['the opened payment for other sats', () => Response.json(shopPayLink({ sats: 50 }))],
    ['no payment', () => ocpError('NO_PENDING_PAYMENT', 404)],
  ])('right after opening, when the pay link names %s', (_name, answer) => {
    /** Opens p1 for 21 sats; the api tells nothing yet, and the first read names something else. */
    async function open(): Promise<void> {
      vi.spyOn(Date, 'now').mockReturnValue(FIXED);
      tell = () => null;
      mockShopFetch(async (input) => {
        const url = String(input);
        if (url === '/pay/ada/payment') {
          return Response.json({
            payment: 'p1',
            expiresAt: new Date(FIXED + 300_000).toISOString(),
          });
        }
        if (isAdaLink(url)) {
          return answer();
        }
        if (url.endsWith('/invoice') || url.startsWith(CALLBACK) || url.startsWith('/lnurlp/')) {
          throw new Error(`unexpected ${url}`);
        }
        return Response.json(profile);
      });
      renderWithLocale(<PayLinkScreen lightning={ADA} />);
      await enterAmount();
      await waitFor(() => {
        expect(fetchedUrls().filter((url) => isAdaLink(url))).toHaveLength(1);
      });
      await act(async () => {
        await new Promise((resolve) => {
          setTimeout(resolve, 20);
        });
      });
      expect(screen.getByRole('status').textContent).toBe('Checking the payment…');
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.queryByLabelText('Amount')).toBeNull();
      expect(screen.queryByText('₿50')).toBeNull();
    }

    it('keeps following it, and shows that it was paid from the sticker', async () => {
      await open();
      await FakeEventSource.latest.emit(...told('accepted', { charge: null }));
      expect(screen.getByText('On its way')).toBeTruthy();
      await FakeEventSource.latest.emit(...told('paid', { charge: null }));
      expect(screen.getByText('Paid ✓')).toBeTruthy();
      expect(fetchedUrls().filter((url) => url === '/pay/ada/payment')).toHaveLength(1);
      expect(postedInvoice()).toBe(false);
    });

    it('asks for the amount again only once the api told that it was replaced', async () => {
      await open();
      await FakeEventSource.latest.emit(...told('ended', { charge: null, status: 'Cancelled' }));
      expect(screen.getByRole('alert').textContent).toBe(
        'Another payer entered an amount first. Enter yours again.',
      );
      expect((screen.getByLabelText('Amount') as HTMLInputElement).value).toBe('21');
      expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy();
      expect(postedInvoice()).toBe(false);
    });
  });

  it("follows a payer's payment on when its invoice is for other sats, and asks for no amount", async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    mockShopFetch(async (input) => {
      const url = String(input);
      if (url === '/pay/ada/payment') {
        return Response.json({ payment: 'p1', expiresAt: new Date(FIXED + 300_000).toISOString() });
      }
      if (isAdaLink(url)) {
        return Response.json(shopPayLink());
      }
      if (url === DETAIL) {
        return detailsAnswer(50);
      }
      return Response.json(profile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await enterAmount();
    expect((await screen.findByRole('alert')).textContent).toBe('Could not create the invoice.');
    expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Pay with a Bitcoin wallet app' })).toBeNull();
    expect(screen.queryAllByRole('listitem')).toEqual([]);
    expect(screen.queryByLabelText('Amount')).toBeNull();
    await FakeEventSource.latest.emit(...told('paid', { charge: null }));
    expect(screen.getByText('Paid ✓')).toBeTruthy();
    expect(postedInvoice()).toBe(false);
  });

  it.each([
    ['accepted', 'On its way'],
    ['ended', 'Ended'],
  ])(
    'keeps an opened payment whose pay link cannot be read, reads nothing by itself, and shows its status %s',
    async (status, line) => {
      vi.spyOn(Date, 'now').mockReturnValue(FIXED);
      let links = 0;
      mockShopFetch(async (input) => {
        const url = String(input);
        if (url === '/pay/ada/payment') {
          return Response.json({
            payment: 'p1',
            expiresAt: new Date(FIXED + 300_000).toISOString(),
          });
        }
        if (isAdaLink(url)) {
          links += 1;
          return new Response('busy', { status: 503 });
        }
        if (url.endsWith('/invoice') || url.startsWith(CALLBACK)) {
          throw new Error(`unexpected ${url}`);
        }
        return Response.json(profile);
      });
      renderWithLocale(<PayLinkScreen lightning={ADA} />);
      await enterAmount();
      expect(await screen.findByText('Waiting for payment…')).toBeTruthy();
      expect((await screen.findByRole('alert')).textContent).toBe('Could not create the invoice.');
      expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Pay with a Bitcoin wallet app' })).toBeNull();
      expect(screen.queryByLabelText('Amount')).toBeNull();
      await new Promise((resolve) => {
        setTimeout(resolve, 2_500);
      });
      expect(links).toBe(1);
      await FakeEventSource.latest.emit(...told(status, { charge: null }));
      expect(screen.getByText(line)).toBeTruthy();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
      expect(links).toBe(1);
      expect(postedInvoice()).toBe(false);
    },
    10_000,
  );

  it('keeps the opened payment and lets Try again read the pay link when it cannot be read', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    let links = 0;
    let starts = 0;
    mockShopFetch(async (input) => {
      const url = String(input);
      if (url.endsWith('/invoice')) {
        throw new Error('should not mint');
      }
      if (url === '/pay/ada/payment') {
        starts += 1;
        return Response.json({
          payment: 'p1',
          expiresAt: new Date(FIXED + 300_000).toISOString(),
        });
      }
      if (isAdaLink(url)) {
        links += 1;
        return links <= 2 ? new Response('busy', { status: 503 }) : Response.json(shopPayLink());
      }
      if (url === DETAIL) {
        return detailsAnswer();
      }
      return Response.json(profile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await enterAmount();
    expect(await screen.findByText('Waiting for payment…')).toBeTruthy();
    expect(screen.queryByText('This payment could not be started. Try again.')).toBeNull();
    expect(screen.queryByLabelText('Amount')).toBeNull();
    expect(connections()).toEqual(['/lnurlp/events/ada?payment=p1']);
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(links).toBe(2);
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    expect(links).toBe(3);
    expect(starts).toBe(1);
    expect(screen.getByText('USDT')).toBeTruthy();
  });

  it.each([
    [
      'other sats for the same payment',
      () => Response.json(shopPayLink({ quote: 'q2', sats: 50 })),
    ],
    ['another payment', () => Response.json(shopPayLink({ quote: 'q2', payment: 'p2' }))],
    ['no payment', () => ocpError('NO_PENDING_PAYMENT', 404)],
  ])(
    'asks for no invoice and keeps the payment when Try again reads %s',
    async (_name, secondLink) => {
      vi.spyOn(Date, 'now').mockReturnValue(FIXED);
      let links = 0;
      mockShopFetch(async (input) => {
        const url = String(input);
        if (isAdaLink(url)) {
          links += 1;
          return links === 1 ? Response.json(shopPayLink()) : secondLink();
        }
        if (url === DETAIL) {
          return ocpError('METHOD_UNAVAILABLE', 400);
        }
        if (url.endsWith('/invoice') || url.startsWith(CALLBACK)) {
          throw new Error(`unexpected ${url}`);
        }
        return Response.json(chargeProfile);
      });
      renderWithLocale(<PayLinkScreen lightning={ADA} />);
      expect((await screen.findByRole('alert')).textContent).toBe(
        'A Bitcoin invoice is not available for this payment right now.',
      );
      expect(screen.getByText('Polygon')).toBeTruthy();
      expect(screen.getByText(/scan the sticker/)).toBeTruthy();
      expect(screen.queryByText('Lightning')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await waitFor(() => {
        expect(screen.getByRole('alert').textContent).toBe('Could not create the invoice.');
      });
      // The sticker leads to another payment now: no method and no scan hint stays.
      expect(screen.queryByText(/scan the sticker/)).toBeNull();
      expect(screen.queryAllByRole('listitem')).toEqual([]);
      expect(links).toBe(2);
      expect(screen.getByText('₿21')).toBeTruthy();
      expect(screen.queryByText('₿50')).toBeNull();
      expect(screen.getByText('Waiting for payment…')).toBeTruthy();
      expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
      expect(fetchedUrls().filter((url) => url.startsWith(CALLBACK))).toEqual([DETAIL]);
    },
  );

  it('drops what Try again read once the page left the payment', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    const bob = encodeLnurl('https://21.gifts/.well-known/lnurlp/bob');
    let links = 0;
    let release: (response: Response) => void = () => undefined;
    mockShopFetch(async (input) => {
      const url = String(input);
      if (url === '/pay/ada/payment') {
        return Response.json({ payment: 'p1' });
      }
      if (isAdaLink(url)) {
        links += 1;
        if (links === 1) {
          return new Response('busy', { status: 503 });
        }
        return new Promise((resolve) => {
          release = resolve;
        });
      }
      if (url.endsWith('/pay/bob')) {
        return Response.json({ name: 'Bob', username: 'bob', minSats: 1, maxSats: 100 });
      }
      return Response.json(profile);
    });
    const view = renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await enterAmount();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(links).toBe(2);
    });
    view.rerender(<PayLinkScreen lightning={bob} />);
    expect(await screen.findByRole('heading', { name: 'Bob' })).toBeTruthy();
    await act(async () => {
      release(Response.json(shopPayLink()));
      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });
    });
    expect(links).toBe(2);
    expect(screen.queryByText('Waiting for payment…')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(fetchedUrls().some((url) => url.startsWith(CALLBACK))).toBe(false);
  });

  it('repeats an unknown start once, then offers Continue again without minting', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    let starts = 0;
    mockShopFetch(async (input) => {
      const url = String(input);
      if (url.endsWith('/invoice')) {
        throw new Error('should not mint');
      }
      if (url === '/pay/ada/payment') {
        starts += 1;
        if (starts <= 2) {
          return new Response('bad gateway', { status: 502 });
        }
        return Response.json({
          payment: 'p1',
          expiresAt: new Date(FIXED + 300_000).toISOString(),
        });
      }
      if (isAdaLink(url)) {
        return Response.json(shopPayLink());
      }
      if (url === DETAIL) {
        return detailsAnswer();
      }
      return Response.json(profile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await enterAmount();
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This payment could not be started. Try again.',
    );
    expect(starts).toBe(2);
    expect(postedInvoice()).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    expect(starts).toBe(3);
  });

  it('reloads and shows the till charge on payment_open', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    let profiles = 0;
    mockShopFetch(async (input) => {
      const url = String(input);
      if (url === '/pay/ada/payment') {
        return Response.json(
          { error: 'A payment is already open', code: 'payment_open' },
          { status: 409 },
        );
      }
      if (isAdaLink(url)) {
        return Response.json(shopPayLink());
      }
      if (url === DETAIL) {
        return detailsAnswer();
      }
      if (url === '/pay/ada') {
        profiles += 1;
      }
      return Response.json(profiles === 1 ? profile : chargeProfile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await enterAmount();
    expect(await screen.findByText('5:00 left')).toBeTruthy();
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    expect(profiles).toBe(2);
    expect(screen.getByText('Waiting for payment…')).toBeTruthy();
    expect(postedInvoice()).toBe(false);
  });

  it('counts a reloaded till charge from now, not from when the page loaded', async () => {
    let clock = FIXED - 120_000;
    vi.spyOn(Date, 'now').mockImplementation(() => clock);
    let profiles = 0;
    mockShopFetch(async (input) => {
      const url = String(input);
      if (url === '/pay/ada/payment') {
        return Response.json(
          { error: 'A payment is already open', code: 'payment_open' },
          { status: 409 },
        );
      }
      if (isAdaLink(url)) {
        return Response.json(shopPayLink());
      }
      if (url === DETAIL) {
        return detailsAnswer();
      }
      if (url === '/pay/ada') {
        profiles += 1;
      }
      return Response.json(profiles === 1 ? profile : chargeProfile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await screen.findByRole('heading', { name: 'Ada Lovelace' });
    // Every text the page ever paints, including values replaced before an effect ran.
    const painted: string[] = [];
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === 'characterData') {
          painted.push(record.oldValue ?? '', record.target.textContent ?? '');
        }
        record.addedNodes.forEach((node) => painted.push(node.textContent ?? ''));
      }
    });
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      characterDataOldValue: true,
    });
    clock = FIXED;
    await enterAmount();
    expect(await screen.findByText('5:00 left')).toBeTruthy();
    observer.disconnect();
    expect(profiles).toBe(2);
    expect(painted.filter((text) => /7:00 left/.test(text))).toEqual([]);
  });

  it('mints on a 4xx answer of the payment route', async () => {
    mockShopFetch(async (input) => {
      const url = String(input);
      if (url === '/pay/ada/payment') {
        return Response.json({ error: 'Enter a whole number of sats' }, { status: 400 });
      }
      if (url.endsWith('/invoice')) {
        return Response.json({ pr: 'lnbc210n1paylink', amountSats: 21, charge: null });
      }
      return Response.json(profile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await enterAmount();
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    expect(postedInvoice()).toBe(true);
  });

  it('drops a start that answers after the link changes', async () => {
    const bob = encodeLnurl('https://21.gifts/.well-known/lnurlp/bob');
    const releases: ((response: Response) => void)[] = [];
    const signals: (AbortSignal | null | undefined)[] = [];
    mockShopFetch(async (input, init) => {
      const url = String(input);
      if (url === '/pay/ada/payment' || isAdaLink(url)) {
        signals.push(init?.signal);
        return new Promise((resolve) => {
          releases.push(resolve);
        });
      }
      if (url.endsWith('/pay/bob')) {
        return Response.json({ name: 'Bob', username: 'bob', minSats: 1, maxSats: 100 });
      }
      if (url.startsWith(CALLBACK) || url.startsWith('/lnurlp/')) {
        throw new Error(`unexpected ${url}`);
      }
      return Response.json(profile);
    });
    const view = renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await enterAmount();
    await waitFor(() => {
      expect(releases).toHaveLength(1);
    });
    expect(signals[0]?.aborted).toBe(false);
    view.rerender(<PayLinkScreen lightning={bob} />);
    expect(await screen.findByRole('heading', { name: 'Bob' })).toBeTruthy();
    // Leaving the pay link aborts the start, so the api sees the page disconnect.
    expect(signals[0]?.aborted).toBe(true);
    releases[0]?.(
      Response.json({ payment: 'p1', expiresAt: new Date(Date.now() + 300_000).toISOString() }),
    );
    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });
    expect(releases).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('drops a pay-link check that answers after the link changes', async () => {
    const bob = encodeLnurl('https://21.gifts/.well-known/lnurlp/bob');
    let releaseLink: (response: Response) => void = () => undefined;
    mockShopFetch(async (input) => {
      const url = String(input);
      if (url === '/pay/ada/payment') {
        return Response.json({
          payment: 'p1',
          expiresAt: new Date(Date.now() + 300_000).toISOString(),
        });
      }
      if (isAdaLink(url)) {
        return new Promise((resolve) => {
          releaseLink = resolve;
        });
      }
      if (url.endsWith('/pay/bob')) {
        return Response.json({ name: 'Bob', username: 'bob', minSats: 1, maxSats: 100 });
      }
      if (url.startsWith(CALLBACK)) {
        return detailsAnswer();
      }
      return Response.json(profile);
    });
    const view = renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await enterAmount();
    await waitFor(() => {
      expect(fetchedUrls()).toContain(ADA_LINK);
    });
    view.rerender(<PayLinkScreen lightning={bob} />);
    expect(await screen.findByRole('heading', { name: 'Bob' })).toBeTruthy();
    releaseLink(Response.json(shopPayLink({ expiresInMs: Date.now() - FIXED + 90_000 })));
    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });
    expect(fetchedUrls().some((url) => url.startsWith(CALLBACK))).toBe(false);
    expect(FakeEventSource.latest.readyState).toBe(FakeEventSource.CLOSED);
    expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
    expect(screen.queryByText('USDT')).toBeNull();
    expect(screen.queryByText('Waiting for payment…')).toBeNull();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy();
  });

  it("drops a till's pay link and invoice that answer after the link changes", async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    const bob = encodeLnurl('https://21.gifts/.well-known/lnurlp/bob');
    let releaseLink: (response: Response) => void = () => undefined;
    const releaseDetails: ((response: Response) => void)[] = [];
    let round = 0;
    let mints = 0;
    mockShopFetch(async (input) => {
      const url = String(input);
      if (isAdaLink(url)) {
        round += 1;
        if (round === 1) {
          return new Promise((resolve) => {
            releaseLink = resolve;
          });
        }
        return Response.json(shopPayLink());
      }
      if (url === DETAIL) {
        return new Promise((resolve) => {
          releaseDetails.push(resolve);
        });
      }
      if (url.endsWith('/pay/bob')) {
        return Response.json({ name: 'Bob', username: 'bob', minSats: 1, maxSats: 100 });
      }
      if (url.endsWith('/invoice')) {
        mints += 1;
        return new Response('no', { status: 500 });
      }
      return Response.json(chargeProfile);
    });
    const view = renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await waitFor(() => {
      expect(round).toBe(1);
    });
    view.rerender(<PayLinkScreen lightning={bob} />);
    expect(await screen.findByRole('heading', { name: 'Bob' })).toBeTruthy();
    await act(async () => {
      releaseLink(Response.json(shopPayLink()));
    });
    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });
    expect(screen.getByRole('heading', { name: 'Bob' })).toBeTruthy();
    expect(screen.queryByText('Waiting for payment…')).toBeNull();
    expect(screen.queryByText('USDT')).toBeNull();
    expect(fetchedUrls()).not.toContain(DETAIL);
    view.rerender(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByText('Waiting for payment…')).toBeTruthy();
    await waitFor(() => {
      expect(releaseDetails).toHaveLength(1);
    });
    view.rerender(<PayLinkScreen lightning={bob} />);
    expect(await screen.findByRole('heading', { name: 'Bob' })).toBeTruthy();
    await act(async () => {
      releaseDetails[0]?.(detailsAnswer());
    });
    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });
    expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
    expect(screen.queryByText('Waiting for payment…')).toBeNull();
    expect(mints).toBe(0);
  });

  it('shows no time left when the opening answer has no window end', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    mockShopFetch(async (input) => {
      const url = String(input);
      if (url === '/pay/ada/payment') {
        return Response.json({ payment: 'p1' });
      }
      if (isAdaLink(url)) {
        return Response.json(shopPayLink());
      }
      if (url === DETAIL) {
        return detailsAnswer();
      }
      return Response.json(profile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await enterAmount();
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    expect(screen.queryByText(/left/)).toBeNull();
    expect(fetchedUrls().filter((url) => url === '/pay/ada/payment')).toHaveLength(1);
  });

  it('counts the time left from the opening, not from when the page loaded', async () => {
    let clock = FIXED - 120_000;
    vi.spyOn(Date, 'now').mockImplementation(() => clock);
    mockShopFetch(async (input) => {
      const url = String(input);
      if (url === '/pay/ada/payment') {
        return Response.json({
          payment: 'p1',
          expiresAt: new Date(FIXED + 300_000).toISOString(),
        });
      }
      if (isAdaLink(url)) {
        return Response.json(shopPayLink());
      }
      if (url === DETAIL) {
        return detailsAnswer();
      }
      return Response.json(profile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await screen.findByRole('heading', { name: 'Ada Lovelace' });
    // Every text the page ever paints, including values replaced before an effect ran.
    const painted: string[] = [];
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === 'characterData') {
          painted.push(record.oldValue ?? '', record.target.textContent ?? '');
        }
        record.addedNodes.forEach((node) => painted.push(node.textContent ?? ''));
      }
    });
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      characterDataOldValue: true,
    });
    clock = FIXED;
    await enterAmount();
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    observer.disconnect();
    expect(screen.getAllByText(/left/).map((node) => node.textContent)).toEqual(['5:00 left']);
    expect(painted.filter((text) => /7:00 left/.test(text))).toEqual([]);
  });

  it('keeps Pay disabled without an invoice QR until the Lightning detail answers', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    let releaseDetail: (response: Response) => void = () => undefined;
    mockShopFetch(async (input) => {
      const url = String(input);
      if (url.endsWith('/invoice')) {
        throw new Error('should not mint');
      }
      if (isAdaLink(url)) {
        return Response.json(shopPayLink());
      }
      if (url === DETAIL) {
        return new Promise((resolve) => {
          releaseDetail = resolve;
        });
      }
      return Response.json(chargeProfile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByText('USDT')).toBeTruthy();
    await waitFor(() => {
      expect(fetchedUrls()).toContain(DETAIL);
    });
    const pay = screen.getByRole('button', {
      name: 'Pay with a Bitcoin wallet app',
    }) as HTMLButtonElement;
    expect(pay.disabled).toBe(true);
    expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Waiting for payment…')).toBeTruthy();
    await act(async () => {
      releaseDetail(detailsAnswer());
    });
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    expect(pay.disabled).toBe(false);
  });

  it('shows the till error and mints nothing when the pay link is no real pay request', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    mockShopFetch(async (input) => {
      const url = String(input);
      if (url.endsWith('/invoice')) {
        throw new Error('should not mint');
      }
      if (isAdaLink(url)) {
        return Response.json({ status: 'ERROR', reason: 'Busy' });
      }
      return Response.json(chargeProfile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect((await screen.findByRole('alert')).textContent).toBe('Could not create the invoice.');
    expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
    expect(postedInvoice()).toBe(false);
  });
});

describe('PayLinkScreen ways to pay', () => {
  const PAY = { name: 'Pay with a Bitcoin wallet app' };

  /** Every registered method; Polygon is unavailable. */
  const ALL_METHODS: PayLinkMethod[] = [
    ['Lightning', ['BTC']],
    ['Spark', ['BTC']],
    ['Ethereum', ['USDT', 'USDC']],
    ['Arbitrum', ['USDT', 'USDC']],
    ['Optimism', ['USDT', 'USDC']],
    ['Polygon', ['USDT', 'USDC'], false],
    ['Base', ['USDC']],
    ['BinanceSmartChain', ['USDT', 'USDC']],
  ];

  /** Answers the pay link and the callback in turn (the last answer repeats), and never mints. */
  function mockOffers(
    links: (() => Response)[],
    details: (() => Response)[],
  ): { links: () => number; details: () => string[] } {
    let read = 0;
    const called: string[] = [];
    mockShopFetch(async (input) => {
      const url = String(input);
      if (url.endsWith('/invoice')) {
        throw new Error('should not mint');
      }
      if (isAdaLink(url)) {
        read += 1;
        return (links[Math.min(read, links.length) - 1] as () => Response)();
      }
      if (url.startsWith(CALLBACK)) {
        called.push(url);
        return (details[Math.min(called.length, details.length) - 1] as () => Response)();
      }
      return Response.json(chargeProfile);
    });
    return { links: () => read, details: () => called };
  }

  function rows(): (string | null)[][] {
    return screen
      .queryAllByRole('listitem')
      .map((item) => [...item.children].map((child) => child.textContent));
  }

  it('names every available method without an amount and pays its Lightning invoice', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    const calls = mockOffers(
      [() => Response.json(shopPayLink({ methods: ALL_METHODS }))],
      [() => detailsAnswer()],
    );
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    expect(calls.details()).toEqual([detailUrl()]);
    // Polygon is marked unavailable, so it is not named.
    expect(rows()).toEqual([
      ['Lightning', 'BTC'],
      ['Spark', 'BTC'],
      ['Ethereum', 'USDT, USDC'],
      ['Arbitrum', 'USDT, USDC'],
      ['Optimism', 'USDT, USDC'],
      ['Base', 'USDC'],
      ['BNB Smart Chain', 'USDT, USDC'],
    ]);
    expect(
      screen.getByText(
        'To pay with Spark, USDT, or USDC, scan the sticker with a wallet that supports OpenCryptoPay version 2.',
      ),
    ).toBeTruthy();
    expect(screen.getAllByText(/left/).map((left) => left.textContent)).toEqual(['5:00 left']);
    const hrefs = captureHrefs(() => {
      fireEvent.click(screen.getByRole('button', PAY));
    });
    expect(hrefs).toEqual([`lightning:${SHOP_PR}`]);
  });

  it("names the methods in the visitor's language", async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    mockOffers(
      [() => Response.json(shopPayLink({ methods: ALL_METHODS }))],
      [() => detailsAnswer()],
    );
    renderWithLocale(<PayLinkScreen lightning={ADA} />, 'de');
    expect(
      await screen.findByText(
        'Um mit Spark, USDT oder USDC zu zahlen, scannen Sie den Sticker mit einer Wallet, die OpenCryptoPay Version 2 unterstützt.',
      ),
    ).toBeTruthy();
  });

  it('names no other wallet when only Lightning is available', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    mockOffers(
      [() => Response.json(shopPayLink({ methods: [['Lightning', ['BTC']]] }))],
      [() => detailsAnswer()],
    );
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    expect(rows()).toEqual([['Lightning', 'BTC']]);
    expect(screen.queryByText(/scan the sticker/)).toBeNull();
  });

  it('says that Lightning is unavailable, and only Try again asks once more', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    const calls = mockOffers(
      [
        () => Response.json(shopPayLink({ methods: ALL_METHODS, expiresInMs: 1_500 })),
        () => Response.json(shopPayLink({ methods: ALL_METHODS, quote: 'q2' })),
      ],
      [() => ocpError('METHOD_UNAVAILABLE', 400), () => detailsAnswer()],
    );
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect((await screen.findByRole('alert')).textContent).toBe(
      'A Bitcoin invoice is not available for this payment right now.',
    );
    expect(screen.queryByRole('button', PAY)).toBeNull();
    expect(screen.queryByText('Lightning')).toBeNull();
    expect(screen.getByText('Spark')).toBeTruthy();
    // No timer reads the pay link, also not once its quote ran out.
    now.mockReturnValue(FIXED + 1_500);
    await new Promise((resolve) => {
      setTimeout(resolve, 2_500);
    });
    expect(calls.links()).toBe(1);
    expect(screen.queryByText('Spark')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', PAY)).toBeTruthy();
    expect(screen.getByText('Lightning')).toBeTruthy();
    expect(calls.links()).toBe(2);
    expect(calls.details()).toEqual([detailUrl(), detailUrl('q2')]);
  }, 10_000);

  it('shows no way to pay and asks for no invoice when no method is available', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    const calls = mockOffers(
      [() => Response.json(shopPayLink({ methods: [['Lightning', ['BTC'], false]] }))],
      [() => detailsAnswer()],
    );
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect((await screen.findByRole('alert')).textContent).toBe(
      'A Bitcoin invoice is not available for this payment right now.',
    );
    expect(rows()).toEqual([]);
    expect(calls.details()).toEqual([]);
  });

  it('keeps the other methods, and Lightning off, when Try again cannot read the pay link', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    mockOffers(
      [
        () => Response.json(shopPayLink({ methods: ALL_METHODS })),
        () => new Response('busy', { status: 503 }),
      ],
      [() => ocpError('METHOD_UNAVAILABLE', 400)],
    );
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Could not create the invoice.');
    });
    // The read says nothing about the payment, and nothing says that Lightning is back.
    expect(rows().map(([name]) => name)).toEqual([
      'Spark',
      'Ethereum',
      'Arbitrum',
      'Optimism',
      'Base',
      'BNB Smart Chain',
    ]);
    expect(screen.getByText(/scan the sticker/)).toBeTruthy();
  });

  it('names no method and no scan hint when the expired quote leads to another payment', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    const calls = mockOffers(
      [
        () => Response.json(shopPayLink({ methods: ALL_METHODS })),
        () => Response.json(shopPayLink({ methods: ALL_METHODS, quote: 'q2', payment: 'p2' })),
      ],
      [() => ocpError('PAYMENT_NOT_PENDING', 404)],
    );
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect((await screen.findByRole('alert')).textContent).toBe('Could not create the invoice.');
    expect(rows()).toEqual([]);
    expect(screen.queryByText(/scan the sticker/)).toBeNull();
    expect(calls.details()).toEqual([detailUrl()]);
    expect(screen.getByText('Waiting for payment…')).toBeTruthy();
  });

  it('goes on with the new quote when the quote expired before the invoice was read', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    const calls = mockOffers(
      [
        () => Response.json(shopPayLink({ methods: ALL_METHODS })),
        () => Response.json(shopPayLink({ quote: 'q2', methods: [['Lightning', ['BTC']]] })),
      ],
      [() => ocpError('QUOTE_EXPIRED', 404), () => detailsAnswer()],
    );
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    expect(calls.details()).toEqual([detailUrl(), detailUrl('q2')]);
    expect(rows()).toEqual([['Lightning', 'BTC']]);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([
    [
      'TEMPORARILY_UNAVAILABLE',
      'A payment may already be on its way. Wait a moment, then try again.',
      0,
    ],
    ['RATE_LIMITED', 'Too many attempts. Wait a moment, then try again.', 7],
    ['INTERNAL_ERROR', 'Could not create the invoice.', 7],
  ])(
    'says why there is no invoice on %s and lets Try again ask once',
    async (code, sentence, listed) => {
      vi.spyOn(Date, 'now').mockReturnValue(FIXED);
      const calls = mockOffers(
        [() => Response.json(shopPayLink({ methods: ALL_METHODS }))],
        [() => ocpError(code, 503, 1), () => detailsAnswer()],
      );
      renderWithLocale(<PayLinkScreen lightning={ADA} />);
      expect((await screen.findByRole('alert')).textContent).toBe(sentence);
      expect(rows()).toHaveLength(listed);
      expect(screen.queryAllByText(/scan the sticker/)).toHaveLength(listed === 0 ? 0 : 1);
      expect(calls.details()).toHaveLength(1);
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
      expect(rows()).toHaveLength(7);
      expect(screen.queryByRole('alert')).toBeNull();
      expect(calls.links()).toBe(2);
    },
  );

  it('offers nothing to start in the last 30 seconds of the window', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(FIXED + 270_000);
    const calls = mockOffers(
      [() => Response.json(shopPayLink({ methods: ALL_METHODS }))],
      [() => ocpError('PAYMENT_NOT_PENDING', 404)],
    );
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    // With exactly 30 seconds left the api still starts a payment, so asking again can help.
    expect((await screen.findByRole('alert')).textContent).toBe('Could not create the invoice.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    // The api refused this payment twice, so the page suggests no scan for it.
    expect(rows()).toEqual([]);
    expect(screen.queryByText(/scan the sticker/)).toBeNull();
    now.mockReturnValue(FIXED + 270_001);
    await waitFor(
      () => {
        expect(screen.getByRole('alert').textContent).toBe(
          'Not enough time is left for this payment. A new one is needed.',
        );
      },
      { timeout: 3_000 },
    );
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.queryByRole('button', PAY)).toBeNull();
    expect(screen.queryByText(/scan the sticker/)).toBeNull();
    expect(rows()).toEqual([]);
    expect(screen.getByText('Waiting for payment…')).toBeTruthy();
    expect(calls.details()).toHaveLength(2);
  });

  it('claims no lack of time for a payment whose window end it does not know', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    mockShopFetch(async (input) => {
      const url = String(input);
      if (url === '/pay/ada/payment') {
        return Response.json({ payment: 'p1' });
      }
      if (isAdaLink(url)) {
        return Response.json(shopPayLink());
      }
      if (url === detailUrl()) {
        return ocpError('PAYMENT_NOT_PENDING', 404);
      }
      return Response.json(profile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await enterAmount();
    expect((await screen.findByRole('alert')).textContent).toBe('Could not create the invoice.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it.each([
    ['another shop', { id: 'bob' }],
    ["another shop's callback", { callback: 'https://21.gifts/lnurlp/cb/bob' }],
    ['a callback on another host', { callback: 'https://21.example/lnurlp/cb/ada' }],
  ])('shows nothing of a pay request that names %s', async (_name, patch) => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    const calls = mockOffers([() => Response.json(shopPayLink(patch))], [() => detailsAnswer()]);
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect((await screen.findByRole('alert')).textContent).toBe('Could not create the invoice.');
    expect(rows()).toEqual([]);
    expect(calls.details()).toEqual([]);
  });

  it("hands over no invoice that does not commit to this shop's metadata", async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    mockOffers(
      [() => Response.json(shopPayLink())],
      [() => detailsAnswer(21, { metadata: '[["text/plain","Bob"]]' })],
    );
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect((await screen.findByRole('alert')).textContent).toBe('Could not create the invoice.');
    expect(screen.queryByRole('img', { name: 'Bitcoin invoice' })).toBeNull();
    expect(screen.queryByRole('button', PAY)).toBeNull();
  });
});

/** A start that never answers until its signal aborts, as a lost request does. */
function hangingStart(init?: RequestInit): Promise<Response> {
  return new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => {
      reject(new DOMException('aborted', 'AbortError'));
    });
  });
}

function stablecoinUnavailable(): Response {
  return Response.json(
    { error: 'Stablecoin payment is unavailable', code: 'stablecoin_unavailable' },
    { status: 503 },
  );
}

function mintBodies(): string[] {
  return vi
    .mocked(fetch)
    .mock.calls.filter((call) => String(call[0]) === '/pay/ada/invoice')
    .map((call) => String((call[1] as RequestInit | undefined)?.body));
}

function linkReads(): number {
  return fetchedUrls().filter(isAdaLink).length;
}

describe('PayLinkScreen ambiguous start', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('never mints when the repeat of a lost start is refused', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: FIXED });
    let starts = 0;
    mockShopFetch(async (input, init) => {
      const url = String(input);
      if (url === '/pay/ada/payment') {
        starts += 1;
        return starts === 1 ? hangingStart(init) : stablecoinUnavailable();
      }
      return Response.json(profile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await enterAmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
    });
    // The lost start may have opened a payment, which may already be accepted.
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This payment could not be started. Try again.',
    );
    expect(starts).toBe(2);
    expect(linkReads()).toBe(0);
    expect(mintBodies()).toEqual([]);
  }, 15_000);

  it('keeps the state for every Continue and any amount until a call returns a payment', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    tell = () => told('open', { charge: null, sats: 42 });
    let starts = 0;
    mockShopFetch(async (input) => {
      const url = String(input);
      if (url === '/pay/ada/payment') {
        starts += 1;
        if (starts === 1) {
          return new Response('bad gateway', { status: 502 });
        }
        return starts < 5
          ? stablecoinUnavailable()
          : Response.json({ payment: 'p1', expiresAt: new Date(FIXED + 300_000).toISOString() });
      }
      if (isAdaLink(url)) {
        return Response.json(shopPayLink({ sats: 42 }));
      }
      if (url === DETAIL) {
        return detailsAnswer(42);
      }
      return Response.json(profile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    for (const [amount, count] of [
      ['21', 2],
      ['21', 3],
      ['42', 4],
    ] as const) {
      await enterAmount(amount);
      await waitFor(() => {
        expect(starts).toBe(count);
      });
      expect((await screen.findByRole('alert')).textContent).toBe(
        'This payment could not be started. Try again.',
      );
    }
    expect(linkReads()).toBe(0);
    await enterAmount('42');
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    expect(starts).toBe(5);
    expect(mintBodies()).toEqual([]);
  });

  it('aborts the repeat when the page unmounts and mints nothing', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: FIXED });
    const signals: (AbortSignal | null | undefined)[] = [];
    mockShopFetch(async (input, init) => {
      const url = String(input);
      if (url === '/pay/ada/payment') {
        signals.push(init?.signal);
        return signals.length === 1
          ? new Response('bad gateway', { status: 502 })
          : hangingStart(init);
      }
      if (isAdaLink(url) || url.endsWith('/invoice')) {
        throw new Error(`unexpected ${url}`);
      }
      return Response.json(profile);
    });
    const view = renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await enterAmount();
    await waitFor(() => {
      expect(signals).toHaveLength(2);
    });
    expect(signals[1]?.aborted).toBe(false);
    view.unmount();
    expect(signals[1]?.aborted).toBe(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(40_000);
    });
    expect(signals).toHaveLength(2);
    expect(linkReads()).toBe(0);
    expect(mintBodies()).toEqual([]);
  }, 15_000);

  it('ends the state with a payment, so the next refusal mints at once', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: FIXED });
    let starts = 0;
    mockShopFetch(async (input) => {
      const url = String(input);
      if (url === '/pay/ada/payment') {
        starts += 1;
        if (starts <= 2) {
          return new Response('bad gateway', { status: 502 });
        }
        tell = () => told('ended', { charge: null, status: 'Cancelled' });
        return starts === 3
          ? Response.json({ payment: 'p1', expiresAt: new Date(FIXED + 300_000).toISOString() })
          : stablecoinUnavailable();
      }
      if (isAdaLink(url)) {
        return Response.json(shopPayLink());
      }
      if (url === DETAIL) {
        return detailsAnswer();
      }
      if (url === '/pay/ada/invoice') {
        return Response.json({ pr: 'lnbc210n1mint', amountSats: 21, charge: null });
      }
      return Response.json(profile);
    });
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await enterAmount();
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This payment could not be started. Try again.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    // The opened payment closed unpaid: back to the amount form, the state is gone.
    await waitFor(() => {
      expect(starts).toBe(3);
    });
    const again = (await screen.findByRole('button', { name: 'Continue' })) as HTMLButtonElement;
    await waitFor(() => {
      expect(again.disabled).toBe(false);
    });
    expect(linkReads()).toBe(1);
    fireEvent.click(again);
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    expect(starts).toBe(4);
    expect(linkReads()).toBe(1);
    expect(mintBodies()).toEqual([JSON.stringify({ amountSats: 21 })]);
  }, 15_000);

  it('keeps the state per pay link when the page switches to another and back', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: FIXED });
    const bob = encodeLnurl('https://21.gifts/.well-known/lnurlp/bob');
    let adaStarts = 0;
    mockShopFetch(async (input) => {
      const url = String(input);
      if (url === '/pay/ada/payment') {
        adaStarts += 1;
        return adaStarts <= 2
          ? new Response('bad gateway', { status: 502 })
          : stablecoinUnavailable();
      }
      if (url === '/pay/bob/payment') {
        return stablecoinUnavailable();
      }
      if (url === '/pay/bob/invoice') {
        return Response.json({ pr: 'lnbc210n1bob', amountSats: 21, charge: null });
      }
      if (url.endsWith('/pay/bob')) {
        return Response.json({ name: 'Bob', username: 'bob', minSats: 1, maxSats: 100 });
      }
      if (url.startsWith('/.well-known/lnurlp/') || url.endsWith('/invoice')) {
        throw new Error(`unexpected ${url}`);
      }
      return Response.json(profile);
    });
    const view = renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await enterAmount();
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This payment could not be started. Try again.',
    );
    // Another pay link has its own state: Bob's refusal mints at once.
    view.rerender(<PayLinkScreen lightning={bob} />);
    expect(await screen.findByRole('heading', { name: 'Bob' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '21' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('img', { name: 'Bitcoin invoice' })).toBeTruthy();
    expect(fetchedUrls().some((url) => url.startsWith('/.well-known/lnurlp/'))).toBe(false);
    // Back on Ada's pay link, her lost start still holds: the refusal mints nothing.
    view.rerender(<PayLinkScreen lightning={ADA} />);
    await enterAmount();
    await waitFor(() => {
      expect(adaStarts).toBe(3);
    });
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This payment could not be started. Try again.',
    );
    expect(linkReads()).toBe(0);
    expect(mintBodies()).toEqual([]);
  }, 15_000);

  it('counts a start the page left while it ran as unknown when it returns', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: FIXED });
    const bob = encodeLnurl('https://21.gifts/.well-known/lnurlp/bob');
    let adaStarts = 0;
    mockShopFetch(async (input, init) => {
      const url = String(input);
      if (url === '/pay/ada/payment') {
        adaStarts += 1;
        return adaStarts === 1 ? hangingStart(init) : stablecoinUnavailable();
      }
      if (url.endsWith('/pay/bob')) {
        return Response.json({ name: 'Bob', username: 'bob', minSats: 1, maxSats: 100 });
      }
      if (url.startsWith('/.well-known/lnurlp/') || url.endsWith('/invoice')) {
        throw new Error(`unexpected ${url}`);
      }
      return Response.json(profile);
    });
    const view = renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await enterAmount();
    await waitFor(() => {
      expect(adaStarts).toBe(1);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    // Leaving while the start runs: it may still have opened a payment.
    view.rerender(<PayLinkScreen lightning={bob} />);
    expect(await screen.findByRole('heading', { name: 'Bob' })).toBeTruthy();
    view.rerender(<PayLinkScreen lightning={ADA} />);
    await enterAmount();
    await waitFor(() => {
      expect(adaStarts).toBe(2);
    });
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This payment could not be started. Try again.',
    );
    expect(linkReads()).toBe(0);
    expect(mintBodies()).toEqual([]);
  }, 15_000);
});

describe('PayLinkScreen till payment', () => {
  const PAY = { name: 'Pay with a Bitcoin wallet app' };
  const QR = { name: 'Bitcoin invoice' };
  const TRY_AGAIN = { name: 'Try again' };
  const FAILED = 'Could not create the invoice.';

  /** A till charge whose pay link answers in turn (the last answer repeats). */
  function mockTill(links: (() => Response | Promise<Response>)[]): void {
    let read = 0;
    mockShopFetch(async (input) => {
      const url = String(input);
      if (isAdaLink(url)) {
        read += 1;
        return (links[Math.min(read, links.length) - 1] as () => Response)();
      }
      if (url === DETAIL) {
        return detailsAnswer();
      }
      return Response.json(chargeProfile);
    });
  }

  const nothingPending = (): Response => ocpError('NO_PENDING_PAYMENT', 404);

  it('waits for the payment that is still opening and shows it once the api names it', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    tell = () => null;
    let opened: (response: Response) => void = () => undefined;
    mockTill([
      () =>
        new Promise((resolve) => {
          opened = resolve;
        }),
    ]);
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByText('5:00 left')).toBeTruthy();
    await waitFor(() => {
      expect(fetchedUrls().filter(isAdaLink)).toEqual([ADA_HELD]);
    });
    expect((screen.getByRole('button', PAY) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('status').textContent).toBe('Checking the payment…');
    expect(screen.queryByRole('img', QR)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    await act(async () => {
      opened(Response.json(shopPayLink()));
    });
    // The pay link names a payment, and the api has not said yet whose it is.
    expect(screen.getByRole('status').textContent).toBe('Checking the payment…');
    expect(fetchedUrls()).not.toContain(DETAIL);
    await FakeEventSource.latest.emit(...told('open'));
    expect(await screen.findByRole('img', QR)).toBeTruthy();
    expect(screen.getByText('Waiting for payment…')).toBeTruthy();
    expect(postedInvoice()).toBe(false);
  });

  it('shows a payment on its way and then paid after a reload while it is accepted', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    mockTill([() => Response.json(shopPayLink())]);
    const first = renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByRole('img', QR)).toBeTruthy();
    first.unmount();
    expect(FakeEventSource.latest.readyState).toBe(FakeEventSource.CLOSED);
    // The payer paid and reloads: the pay link names no payment, the events tell its state.
    tell = () => told('accepted');
    mockTill([nothingPending]);
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByText('On its way')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('img', QR)).toBeNull();
    expect(screen.queryByRole('button', PAY)).toBeNull();
    await FakeEventSource.latest.emit(...told('paid'));
    expect(screen.getByText('Paid ✓')).toBeTruthy();
    expect(screen.getByText('₿21')).toBeTruthy();
    expect(postedInvoice()).toBe(false);
  });

  it.each([
    ['accepted', 'On its way'],
    ['ended', 'Ended'],
  ])(
    'says after a reload that it checks a payment that is %s, until the api compared it',
    async (status, line) => {
      vi.spyOn(Date, 'now').mockReturnValue(FIXED);
      tell = () => told(status, { comparing: true });
      mockTill([nothingPending]);
      renderWithLocale(<PayLinkScreen lightning={ADA} />);
      expect(await screen.findByText(line)).toBeTruthy();
      expect(screen.getByRole('status').textContent).toBe(`${line}Checking the payment…`);
      expect(screen.queryByRole('button', PAY)).toBeNull();
      await FakeEventSource.latest.emit(...told(status));
      expect(screen.getByRole('status').textContent).toBe(line);
      // A break leaves the state open to change again, until the next connection tells it.
      await FakeEventSource.latest.emit('error');
      expect(screen.getByRole('status').textContent).toBe(`${line}Checking the payment…`);
      await FakeEventSource.latest.emit(...told('paid'));
      expect(screen.getByRole('status').textContent).toBe('Paid ✓');
    },
  );

  /** A till whose connection broke before the api told anything, and whose time then ran out. */
  async function runOutUntold(profiles: object[]): Promise<void> {
    const now = vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    tell = () => null;
    mockOpenShop(() => profiles.shift());
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await waitFor(() => {
      expect(connections()).toHaveLength(1);
    });
    await FakeEventSource.latest.emit('error');
    expect(screen.getByRole('alert').textContent).toBe(FAILED);
    now.mockReturnValue(FIXED + 300_001);
    await waitFor(
      () => {
        expect(screen.queryByText(/left/)).toBeNull();
      },
      { timeout: 4_000 },
    );
    expect(screen.getByText('Checking the payment…')).toBeTruthy();
    expect(screen.getByText('₿21')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', TRY_AGAIN)).toBeNull();
    expect(screen.queryByRole('button', PAY)).toBeNull();
    expect(screen.queryByLabelText('Amount')).toBeNull();
    // The same connection: the browser opens it again by itself.
    expect(connections()).toHaveLength(1);
    expect(FakeEventSource.latest.readyState).not.toBe(FakeEventSource.CLOSED);
  }

  it.each([
    ['accepted', 'On its way'],
    ['paid', 'Paid ✓'],
  ])(
    'shows a payment that was %s while the connection was broken and the till ran out',
    async (status, line) => {
      await runOutUntold([chargeProfile]);
      await FakeEventSource.latest.emit(...told(status));
      expect(screen.getByRole('status').textContent).toBe(line);
      expect(screen.getByText('₿21')).toBeTruthy();
      expect(screen.queryByLabelText('Amount')).toBeNull();
      expect(postedInvoice()).toBe(false);
    },
  );

  it('shows the amount form for a till that ran out once the api says that nobody paid it', async () => {
    await runOutUntold([chargeProfile, profile]);
    await FakeEventSource.latest.emit(...GONE);
    expect(await screen.findByRole('button', { name: 'Continue' })).toBeTruthy();
    expect(screen.queryByText('Checking the payment…')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says that it checks the payment after a reload until the delayed first event', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    tell = () => null;
    mockTill([nothingPending]);
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect((await screen.findByRole('status')).textContent).toBe('Checking the payment…');
    await FakeEventSource.latest.emit(...told('accepted'));
    expect(screen.getByRole('status').textContent).toBe('On its way');
  });

  it.each([
    ['accepted', 'On its way'],
    ['paid', 'Paid ✓'],
    ['open', 'Waiting for payment…'],
  ])(
    'follows a charge that has run out on this device when the page loads: %s',
    async (status, line) => {
      vi.spyOn(Date, 'now').mockReturnValue(FIXED + 300_001);
      const seen = watchTexts();
      tell = () => null;
      mockOpenShop(chargeProfile);
      renderWithLocale(<PayLinkScreen lightning={ADA} />);
      expect((await screen.findByRole('status')).textContent).toBe('Checking the payment…');
      expect(screen.getByText('₿21')).toBeTruthy();
      expect(connections()).toEqual(['/lnurlp/events/ada?charge=chg_1']);
      expect(screen.queryByRole('button', PAY)).toBeNull();
      await FakeEventSource.latest.emit(...told(status));
      expect(screen.getByRole('status').textContent).toBe(line);
      // The amount form was there at no time.
      expect(seen().filter((text) => text.includes('Continue'))).toEqual([]);
    },
  );

  it('shows the amount form for such a charge once the api says twice that it has no payment', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED + 300_001);
    tell = () => GONE;
    mockOpenShop(chargeProfile);
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByRole('button', { name: 'Continue' })).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(fetchedUrls().filter((url) => url === '/pay/ada')).toHaveLength(2);
  });

  it('shows the same payment and its one invoice again after a reload while it is open', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    mockTill([() => Response.json(shopPayLink())]);
    const first = renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByRole('img', QR)).toBeTruthy();
    first.unmount();
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect(await screen.findByRole('img', QR)).toBeTruthy();
    const hrefs = captureHrefs(() => {
      fireEvent.click(screen.getByRole('button', PAY));
    });
    expect(hrefs).toEqual([`lightning:${SHOP_PR}`]);
    expect(postedInvoice()).toBe(false);
  });

  it('offers no invoice while no payment is named, and Try again reads the pay link', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    tell = () => (connections().length === 1 ? null : told('open'));
    mockTill([nothingPending, () => Response.json(shopPayLink())]);
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    expect((await screen.findByRole('alert')).textContent).toBe(FAILED);
    expect(screen.queryByRole('button', PAY)).toBeNull();
    // The api can still tell a payment of this charge.
    expect(screen.getByRole('status').textContent).toBe('Checking the payment…');
    expect(postedInvoice()).toBe(false);
    fireEvent.click(screen.getByRole('button', TRY_AGAIN));
    expect(await screen.findByRole('img', QR)).toBeTruthy();
    expect(fetchedUrls().filter(isAdaLink)).toEqual([ADA_HELD, ADA_HELD]);
    expect(postedInvoice()).toBe(false);
  });
});

describe('PayLinkScreen minted amount', () => {
  const QR = { name: 'Bitcoin invoice' };

  /**
   * An amount without a shop payment; `after` answers the profile read right after the mint, and
   * `involved` is what the mint says of a till charge.
   */
  function mockMint(
    after: () => Response | Promise<Response>,
    involved: { charge?: string | null } = { charge: null },
  ): () => number {
    let profiles = 0;
    mockShopFetch(async (input) => {
      const url = String(input);
      if (url === '/pay/ada/payment') {
        return stablecoinUnavailable();
      }
      if (url === '/pay/ada/invoice') {
        return Response.json({ pr: 'lnbc210n1mint', amountSats: 21, ...involved });
      }
      if (isAdaLink(url)) {
        return Response.json(shopPayLink());
      }
      if (url === DETAIL) {
        return detailsAnswer();
      }
      if (url.endsWith('/pay/bob')) {
        return Response.json({ name: 'Bob', username: 'bob', minSats: 1, maxSats: 100 });
      }
      if (url !== '/pay/ada') {
        return Response.json(profile);
      }
      profiles += 1;
      if (profiles === 1) {
        return Response.json(profile);
      }
      return profiles === 2 ? after() : Response.json(chargeProfile);
    });
    return () => profiles;
  }

  it("shows the till's own invoice instead when a charge opened before the mint", async () => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    const profiles = mockMint(() => Response.json(chargeProfile));
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await enterAmount();
    expect(await screen.findByText('Waiting for payment…')).toBeTruthy();
    expect(await screen.findByRole('img', QR)).toBeTruthy();
    expect(profiles()).toBe(3);
    const hrefs = captureHrefs(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Pay with a Bitcoin wallet app' }));
    });
    expect(hrefs).toEqual([`lightning:${SHOP_PR}`]);
  });

  it.each([
    ['answers an error', () => new Response('busy', { status: 503 })],
    ['fails', () => Promise.reject(new Error('offline'))],
  ])('shows no minted invoice when the profile read after it %s', async (_name, after) => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    mockMint(after);
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await enterAmount();
    expect((await screen.findByRole('alert')).textContent).toBe('Could not create the invoice.');
    expect(screen.queryByRole('img', QR)).toBeNull();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy();
  });

  it.each([
    ['names a charge that was paid or cancelled during the mint', { charge: 'chg_1' }],
    ['does not say whether a charge was involved', {}],
  ])('shows no minted invoice when the mint %s', async (_name, involved) => {
    vi.spyOn(Date, 'now').mockReturnValue(FIXED);
    const seen = watchTexts();
    // The charge is closed again, so the profile names none.
    const profiles = mockMint(() => Response.json(profile), involved);
    renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await enterAmount();
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This payment could not be started. Try again.',
    );
    expect(profiles()).toBe(2);
    expect(screen.queryByRole('img', QR)).toBeNull();
    expect(seen().filter((text) => text.includes('left'))).toEqual([]);
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it('drops the profile read after the mint once the page left the pay link', async () => {
    const bob = encodeLnurl('https://21.gifts/.well-known/lnurlp/bob');
    let release: (response: Response) => void = () => undefined;
    const profiles = mockMint(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const view = renderWithLocale(<PayLinkScreen lightning={ADA} />);
    await enterAmount();
    await waitFor(() => {
      expect(profiles()).toBe(2);
    });
    view.rerender(<PayLinkScreen lightning={bob} />);
    expect(await screen.findByRole('heading', { name: 'Bob' })).toBeTruthy();
    await act(async () => {
      release(Response.json(profile));
      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });
    });
    expect(screen.queryByRole('img', QR)).toBeNull();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy();
  });
});

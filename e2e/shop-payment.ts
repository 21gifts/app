/**
 * Playwright stubs for the payment page's shop payment (21gifts/api
 * `docs/shop-stablecoin-payment.md`, "Payment page"). The clock of the tests
 * that use them is 2026-09-24T12:00:00Z.
 */
import type { Page, Route } from '@playwright/test';
import { shopInvoice } from '../src/__tests__/shop-invoice';

/** `POST /pay/:username/payment` without a shop payment: the page mints the entered amount. */
export async function fulfillStablecoinUnavailable(route: Route): Promise<void> {
  await route.fulfill({
    status: 503,
    contentType: 'application/json',
    body: JSON.stringify({
      error: 'Stablecoin payment is unavailable',
      code: 'stablecoin_unavailable',
    }),
  });
}

/** Sats of the till's charge on `GET /pay/ada`. */
const TILL_SATS = 238_093;

/** The string the shop's invoices commit to. */
const METADATA = '[["text/plain","Ada Lovelace"]]';

/** End of the shop payment's window, of its quote, and of its invoice. */
const WINDOW_END = '2026-09-24T12:05:00.000Z';

/** With less time than this left the callback gives out no details (`SHOP_V2_MIN_VALIDITY_MS`). */
const DETAIL_MIN_VALIDITY_MS = 30_000;

/** The chains of a pay request; each takes USDT and USDC. */
const STABLECOIN_CHAINS = [
  'Ethereum',
  'Arbitrum',
  'Optimism',
  'Polygon',
  'Base',
  'BinanceSmartChain',
];

/** `methods` of a pay request: names and assets, without an amount. */
function payMethods(options: { lightning: boolean; lightningOnly: boolean }): object[] {
  const entry = (method: string, assets: string[], available = true): object => ({
    method,
    available,
    assets: assets.map((asset) => ({ asset })),
  });
  return [
    entry('Lightning', ['BTC'], options.lightning),
    ...(options.lightningOnly
      ? []
      : [
          entry('Spark', ['BTC']),
          ...STABLECOIN_CHAINS.map((chain) => entry(chain, ['USDT', 'USDC'])),
        ]),
  ];
}

/** An OpenCryptoPay error answer; the callback is on another origin, so it carries CORS. */
async function fulfillOcpError(route: Route, status: number, code: string): Promise<void> {
  await route.fulfill({
    status,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify({ version: 2, status: 'ERROR', code, reason: code }),
  });
}

/**
 * A whole-sat amount in BTC as the api writes it: eight decimals, then trailing zeros and a
 * trailing point dropped (`21` → `0.00000021`, `100000000` → `1`).
 */
function btcAmount(sats: number): string {
  return (sats / 100_000_000).toFixed(8).replace(/\.?0+$/, '');
}

/**
 * The BOLT11 of the stubbed shop payment: for `sats`, committing to the pay link's metadata.
 *
 * @param sats - Whole sats: the till's 238'093, or what the payer entered.
 */
export function shopPaymentInvoice(sats: number): string {
  return shopInvoice(sats, METADATA);
}

/** The pay link of `ada`, whatever its query (`?version=2` with `timeout=0`, or 10 when held). */
function isAdaPayLink(url: URL): boolean {
  return url.pathname === '/.well-known/lnurlp/ada';
}

/** One state of the payment, as `GET /lnurlp/events/:username` tells it. */
export interface ShopPaymentTurn {
  status: string;
  paymentStatus: string;
  /** Whether the api still compares the state with its sources (`false` when left out). */
  comparing?: boolean;
  /** When the payment gets this state, on the page's clock. */
  at?: string;
}

/** Header of a stubbed event answer that another state follows. */
const MORE_TURNS = 'x-stub-more-turns';

/**
 * Lets the page's connection for payment events stand from one stubbed answer to the next.
 *
 * A route can only answer a request as a whole, and the browser takes the end of that answer for
 * a break of the connection, after which the page offers nothing. So these connections fetch one
 * answer after the other and hand on its events; any other status than 200 ends them, as in the
 * browser.
 *
 * @param page - The page; its next document has the connections.
 */
async function keepPaymentEventsOpen(page: Page): Promise<void> {
  await page.addInitScript((moreTurns) => {
    const connect = (url: string): object => {
      const ended = new AbortController();
      const stream: EventTarget & { url: string; readyState: number; close: () => void } =
        Object.assign(new EventTarget(), {
          url,
          readyState: 1,
          close: () => {
            stream.readyState = 2;
            ended.abort();
          },
        });
      const listen = async (): Promise<void> => {
        for (let isMore = true; isMore;) {
          const answer = await fetch(url, { signal: ended.signal });
          if (answer.status !== 200) {
            throw new Error(`${answer.status}`);
          }
          isMore = answer.headers.has(moreTurns);
          for (const message of (await answer.text()).split('\n\n')) {
            const type = /^event: (.*)$/m.exec(message)?.[1];
            const data = /^data: (.*)$/m.exec(message)?.[1];
            if (type !== undefined) {
              stream.dispatchEvent(new MessageEvent(type, { data }));
            }
          }
        }
      };
      listen().catch(() => {
        if (!ended.signal.aborted) {
          stream.readyState = 2;
          stream.dispatchEvent(new Event('error'));
        }
      });
      return stream;
    };
    window.EventSource = new Proxy(window.EventSource, {
      construct: (browser, args: [string]) =>
        String(args[0]).includes('/lnurlp/events/')
          ? connect(String(args[0]))
          : (Reflect.construct(browser, args) as object),
    });
  }, MORE_TURNS);
}

/** How often a connection that waits for a state looks at the page's clock again, in real time. */
const HELD_READ_CHECK_MS = 50;

/**
 * Resolves once the page's clock reaches `at`, or `false` when the page closed first.
 *
 * @param page - The page whose clock counts.
 * @param at - The time on the page's clock.
 */
async function pageReaches(page: Page, at: number): Promise<boolean> {
  for (;;) {
    let now: number;
    try {
      now = await pageNow(page);
    } catch {
      return false;
    }
    if (now >= at) {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, HELD_READ_CHECK_MS));
  }
}

/**
 * One scripted answer of `POST /pay/ada/payment`: `opened`, an HTTP status, or
 * `hang`, which never answers, so the page's 15 s limit aborts the request.
 */
export type ShopPostAnswer = 'opened' | 'hang' | 400 | 409 | 502 | 503;

/**
 * One scripted answer of the pay link: the open amount, no pending payment, 503, or a read the
 * api still holds because the till's payment is opening.
 */
export type ShopPayLinkAnswer = 'payment' | 'none' | 'error' | 'hang';

/** Never settles, as a request the server holds or never answers. */
function never(): Promise<void> {
  return new Promise(() => undefined);
}

/** The JSON body of a scripted `POST /pay/ada/payment` error status. */
function postErrorBody(status: Exclude<ShopPostAnswer, 'opened' | 'hang'>): object {
  if (status === 409) {
    return { error: 'A payment is already open', code: 'payment_open' };
  }
  if (status === 503) {
    return { error: 'Stablecoin payment is unavailable', code: 'stablecoin_unavailable' };
  }
  return status === 400 ? { error: 'Enter a whole number of sats' } : {};
}

/** The page's own clock (`page.clock`), which the route handlers cannot read directly. */
async function pageNow(page: Page): Promise<number> {
  return page.evaluate(() => Date.now());
}

/**
 * Pay link `ada` with the shop payment `p1`, as the api answers it:
 *
 * - `GET /pay/ada` carries an open till with `charge`, and from the request
 *   after a 409 on.
 * - `POST /pay/ada/payment` answers `posts` in turn (the last one repeated):
 *   `opened` is `{ payment: 'p1', expiresAt }`; 409 `payment_open` is the
 *   default with `charge`, and it opens the till for the next `GET /pay/ada`.
 * - The pay link is the OpenCryptoPay pay request for the till's 238'093 sats,
 *   or, once an `opened` answer came, for the `amountSats` of that post. It
 *   names Lightning, Spark, and USDT and USDC on six chains without amounts
 *   (`lightningOnly`: Lightning alone), and its quote `q1` ends with the
 *   payment's window at 12:05. After a 503 `stablecoin_unavailable` or another
 *   non-409 4xx it is 404 `NO_PENDING_PAYMENT`, and the mint answers.
 * - The callback answers the Lightning transaction details only for
 *   `version=2&quote=q1&method=Lightning&asset=BTC` until 30 s before 12:05, and
 *   an error with its `code` otherwise (`PAYMENT_NOT_PENDING` in those last 30 s,
 *   `QUOTE_EXPIRED` after them). Its invoice is `shopPaymentInvoice` for the pay
 *   link's sats and ends at 12:05.
 * - `chargeFiat` is the pair typed at the till, such as PHP `12.00`: the charge
 *   carries it, and the pay link's price is that figure instead of bitcoin.
 * - `lightningUnavailable` marks Lightning as not available.
 * - `GET /lnurlp/events/ada` tells the state of p1 for the charge or the payment it
 *   is asked for: the first of `turns` at once, and each further one once the
 *   page's clock reaches its `at`, over a connection that stands. Without `turns`
 *   the one state is `status`, `paymentStatus`, and `comparing`. It tells nothing
 *   for a till whose pay link is scripted without a payment, unless a state is given.
 * - `browserEvents` leaves that connection to the browser, which takes the end of
 *   each answer for a break.
 * - `payLinks` scripts the pay-link reads in turn (the last one repeated):
 *   `payment` is the pay request above, `none` is `NO_PENDING_PAYMENT`, `error`
 *   a 503, and `hang` a read that is never answered; without it the reads
 *   follow the rules above.
 * - `detailFails` answers every Lightning detail with that error code;
 *   `detailHangs` never answers it.
 * - Otherwise a mint answers 500, because a shop payment, a till charge, or a
 *   start whose outcome stayed unknown is never minted.
 */
export async function stubShopPayment(
  page: Page,
  options: {
    paymentStatus?: string;
    status?: string;
    comparing?: boolean;
    browserEvents?: boolean;
    charge?: boolean;
    chargeFiat?: { code: string; amount: string };
    payLinkPayment?: string;
    posts?: ShopPostAnswer[];
    lightningOnly?: boolean;
    turns?: ShopPaymentTurn[];
    payLinks?: ShopPayLinkAnswer[];
    detailFails?: 'INTERNAL_ERROR' | 'TEMPORARILY_UNAVAILABLE' | 'RATE_LIMITED';
    detailHangs?: boolean;
    lightningUnavailable?: boolean;
  },
): Promise<void> {
  if (options.browserEvents !== true) {
    await keepPaymentEventsOpen(page);
  }
  const posts = options.posts ?? [options.charge === true ? 409 : 'opened'];
  let post = 0;
  let till = options.charge === true;
  // The sats of the most recent `opened` post: from then on the pay link is that payer's amount.
  let openedSats: number | null = null;
  // A 503 `stablecoin_unavailable` or another non-409 4xx opens no shop payment: the pay
  // link names none and the page mints the entered amount.
  let refused = false;
  await page.route(
    (url) => new URL(url).pathname.startsWith('/pay/'),
    async (route) => {
      const url = route.request().url();
      if (url.endsWith('/payment')) {
        const answer = posts[Math.min(post, posts.length - 1)] ?? 'opened';
        post += 1;
        if (answer === 'hang') {
          await never();
          return;
        }
        if (answer === 'opened') {
          const posted = JSON.parse(route.request().postData() ?? '{}') as { amountSats?: number };
          openedSats = posted.amountSats ?? null;
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ payment: 'p1', expiresAt: WINDOW_END }),
          });
          return;
        }
        if (answer === 409) {
          till = true;
        }
        if (answer === 400 || answer === 503) {
          refused = true;
        }
        await route.fulfill({
          status: answer,
          contentType: 'application/json',
          body: JSON.stringify(postErrorBody(answer)),
        });
        return;
      }
      if (url.includes('/invoice')) {
        if (!refused || till) {
          // A tripwire: a shop payment or a till charge is never minted.
          await route.fulfill({ status: 500, contentType: 'application/json', body: '{}' });
          return;
        }
        const body = JSON.parse(route.request().postData() ?? '{}') as { amountSats?: number };
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            pr: 'lnbc210n1minted',
            amountSats: body.amountSats ?? 0,
            charge: null,
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          name: 'Ada Lovelace',
          username: 'ada',
          minSats: till ? TILL_SATS : 1,
          maxSats: till ? TILL_SATS : 100000000,
          charge: till
            ? {
                id: 'chg-1',
                amountSats: TILL_SATS,
                expiresAt: WINDOW_END,
                amountCurrency: options.chargeFiat?.code ?? null,
                amount: options.chargeFiat?.amount ?? null,
              }
            : null,
        }),
      });
    },
  );
  let payLinkRead = 0;
  await page.route(isAdaPayLink, async (route) => {
    const scripted = options.payLinks?.[Math.min(payLinkRead, options.payLinks.length - 1)];
    payLinkRead += 1;
    if (scripted === 'hang') {
      await never();
      return;
    }
    if (scripted === 'error') {
      await route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
      return;
    }
    if (scripted === 'none' || (scripted === undefined && refused)) {
      await fulfillOcpError(route, 404, 'NO_PENDING_PAYMENT');
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        version: 2,
        id: 'ada',
        tag: 'payRequest',
        callback: 'https://21.gifts/lnurlp/cb/ada',
        metadata: METADATA,
        quote: { id: 'q1', expiration: WINDOW_END, payment: options.payLinkPayment ?? 'p1' },
        requestedAmount:
          options.chargeFiat !== undefined && openedSats === null
            ? {
                asset: options.chargeFiat.code,
                amount: options.chargeFiat.amount.replace(/\.?0+$/, ''),
                typedAmount: options.chargeFiat.amount,
              }
            : { asset: 'BTC', amount: btcAmount(openedSats ?? TILL_SATS) },
        methods: payMethods({
          lightning: options.lightningUnavailable !== true,
          lightningOnly: options.lightningOnly === true,
        }),
      }),
    });
  });
  await page.route(
    (url) => new URL(url).pathname === '/lnurlp/cb/ada',
    async (route) => {
      if (options.detailHangs === true) {
        await never();
        return;
      }
      if (options.detailFails !== undefined) {
        const status = options.detailFails === 'INTERNAL_ERROR' ? 500 : 503;
        await fulfillOcpError(route, status, options.detailFails);
        return;
      }
      const { search } = new URL(route.request().url());
      if (search !== '?version=2&quote=q1&method=Lightning&asset=BTC') {
        await fulfillOcpError(route, 400, 'METHOD_UNAVAILABLE');
        return;
      }
      const left = Date.parse(WINDOW_END) - (await pageNow(page));
      if (left < DETAIL_MIN_VALIDITY_MS) {
        await fulfillOcpError(route, 404, left > 0 ? 'PAYMENT_NOT_PENDING' : 'QUOTE_EXPIRED');
        return;
      }
      const sats = openedSats ?? TILL_SATS;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({
          version: 2,
          method: 'Lightning',
          asset: 'BTC',
          amount: btcAmount(sats),
          expiryDate: WINDOW_END,
          pr: shopPaymentInvoice(sats),
        }),
      });
    },
  );
  const turns: ShopPaymentTurn[] = options.turns ?? [
    {
      status: options.status ?? 'Pending',
      paymentStatus: options.paymentStatus ?? 'open',
      comparing: options.comparing === true,
    },
  ];
  const isUntold =
    options.charge === true &&
    options.turns === undefined &&
    options.paymentStatus === undefined &&
    options.payLinks !== undefined &&
    options.payLinks[0] !== 'payment';
  let turn = 0;
  await page.route(
    (url) => url.pathname === '/lnurlp/events/ada',
    async (route) => {
      const state = turns[turn];
      if (isUntold || state === undefined) {
        // The api has nothing to tell and keeps the connection open.
        await never();
        return;
      }
      turn += 1;
      if (state.at !== undefined && !(await pageReaches(page, Date.parse(state.at)))) {
        return;
      }
      const data = {
        payment: 'p1',
        charge: new URL(route.request().url()).searchParams.get('charge'),
        amountSats: openedSats ?? TILL_SATS,
        status: state.status,
        paymentStatus: state.paymentStatus,
        comparing: state.comparing === true,
      };
      await route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        headers: {
          'cache-control': 'no-store',
          ...(turn < turns.length ? { [MORE_TURNS]: 'yes' } : {}),
        },
        body: `retry: 10\n\nevent: payment\ndata: ${JSON.stringify(data)}\n\n`,
      });
    },
  );
}

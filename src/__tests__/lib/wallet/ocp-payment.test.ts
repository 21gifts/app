import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkOcpStatusHold,
  fetchOcpDetails,
  fetchOcpPayRequest,
  sendOcpProof,
  waitOcpStatus,
  type OcpDetails,
  type OcpError,
  type OcpFinalStatus,
  type OcpMethod,
  type OcpPayRequest,
} from '@/lib/open-crypto-pay';
import {
  getOcpDetails,
  OCP_PROOF_WINDOW_MS,
  readOcpOffer,
  resumeOcpPayments,
  sendOcpPayment,
  settleOcpPayment,
  startedOcpPayment,
  type OcpDetailsResult,
  type OcpSendOutcome,
} from '@/lib/wallet/ocp-payment';
import type { PaymentFailure } from '@/lib/wallet/payment-failure';
import type { WalletPayment } from '@/lib/wallet/wallet-sdk';
import {
  getWalletPayment,
  refreshWallet,
  type WalletSendResult,
} from '@/lib/wallet/wallet-service';
import {
  OCP_PAYMENTS_KEY,
  readOcpPayments,
  useOcpPaymentStore,
  type OcpPayment,
} from '@/stores/ocp-payment-store';
import { useWalletStore } from '@/stores/wallet-store';

vi.mock('@/lib/open-crypto-pay', () => ({
  checkOcpStatusHold: vi.fn(),
  fetchOcpPayRequest: vi.fn(),
  fetchOcpDetails: vi.fn(),
  sendOcpProof: vi.fn(),
  waitOcpStatus: vi.fn(),
}));

vi.mock('@/lib/wallet/wallet-service', () => ({
  getWalletPayment: vi.fn(),
  refreshWallet: vi.fn(),
}));

const PAY_URL = 'https://pay.example/l';
const WALLET = 'identity';

function method(name: string, patch: Partial<OcpMethod> = {}): OcpMethod {
  return { method: name, assets: ['BTC'], proofKinds: [], ...patch };
}

function request(patch: Partial<OcpPayRequest> = {}): OcpPayRequest {
  return {
    callback: 'https://pay.example/cb',
    quoteId: 'scan',
    quoteExpiresAt: '2999-01-01T00:00:00.000Z',
    payment: 'p1',
    priceAsset: 'BTC',
    priceAmount: '0.00021',
    methods: [method('Lightning'), method('Spark', { proofKinds: ['tx'] })],
    displayName: 'Ada',
    metadata: '[]',
    ...patch,
  };
}

function details(patch: Partial<OcpDetails> = {}): OcpDetails {
  return {
    method: 'Spark',
    quoteId: 'details-1',
    amountSats: 21_000,
    expiresAtMs: Date.parse('2999-01-01T00:00:00.000Z'),
    input: 'spark1shop',
    proofUrl: 'https://pay.example/tx',
    statusUrl: 'https://pay.example/status/p1',
    ...patch,
  };
}

function error(
  code: string | null,
  retryAfterMs: number | null = null,
): { kind: 'error' } & OcpError {
  return { kind: 'error', code, retryAfterMs };
}

type NewPayment = Parameters<typeof sendOcpPayment>[0];

/** A payment of its own, so that one left open by another test does not touch it. */
function newPayment(patch: Partial<NewPayment> = {}): NewPayment {
  const transferId = crypto.randomUUID();
  return {
    transferId,
    wallet: WALLET,
    method: 'Spark',
    payUrl: PAY_URL,
    payment: `payment-${transferId}`,
    quoteId: 'details-1',
    proofUrl: 'https://pay.example/tx',
    statusUrl: null,
    amountSats: 21_000,
    recipient: 'Ada',
    figure: null,
    ...patch,
  };
}

/** Puts a payment into the storage as an app that was closed left it. */
function keep(patch: Partial<OcpPayment> = {}): OcpPayment {
  const payment: OcpPayment = {
    ...newPayment(),
    startedAt: Date.now(),
    state: 'sent',
    reportedAgain: false,
    dismissed: false,
    ...patch,
  };
  window.localStorage.setItem(OCP_PAYMENTS_KEY, JSON.stringify([...readOcpPayments(), payment]));
  return payment;
}

function stateOf(transferId: string): string | undefined {
  return readOcpPayments().find((entry) => entry.transferId === transferId)?.state;
}

const PAID = async (): Promise<WalletSendResult> => ({ kind: 'paid' });

const FAILURE: PaymentFailure = {
  stage: 'send',
  reason: 'timeout',
  method: 'spark',
  amountSats: 21_000,
  feeSats: 0,
};

/** A send whose result never came. */
function unclear(sentLate?: Promise<boolean>): WalletSendResult {
  return {
    kind: 'failed',
    failure: FAILURE,
    ...(sentLate === undefined ? {} : { sentLate }),
  };
}

/** What the wallet lists under the transfer ID. */
function listed(status: WalletPayment['status'] | null): void {
  vi.mocked(getWalletPayment).mockImplementation(async (id) => {
    if (status === null) {
      throw new Error(notFoundText(id));
    }
    return { status } as WalletPayment;
  });
}

/** What the SDK says when its list holds no payment under `id`. */
function notFoundText(id: string): string {
  return `Storage error: Implementation error: StorageError - Payment with id '${id}' not found`;
}

/** Lets every answer that is already there arrive. */
async function flush(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
}

/** A promise with its resolver. */
function held<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/** A successful read of the wallet, as after a sync, and also after one that failed. */
function syncWallet(): void {
  useWalletStore.setState((state) => ({ syncCount: state.syncCount + 1 }));
}

/** The SDK reports a finished sync that began after `throughMs`. */
function reportSynced(throughMs = Date.now()): void {
  useWalletStore.getState().setSynced(throughMs);
}

/** Web Locks of one browser, shared by every tab of a test. */
function stubLocks(): void {
  const waiting = new Map<string, number>();
  const tails = new Map<string, Promise<unknown>>();
  const locks = {
    request: async (
      name: string,
      options: { ifAvailable: boolean },
      work: (lock: object | null) => Promise<unknown>,
    ): Promise<unknown> => {
      const count = waiting.get(name) ?? 0;
      if (options.ifAvailable && count > 0) {
        return work(null);
      }
      waiting.set(name, count + 1);
      const run = (tails.get(name) ?? Promise.resolve())
        .then(() => work({ name }))
        .finally(() => {
          waiting.set(name, (waiting.get(name) ?? 1) - 1);
        });
      tails.set(
        name,
        run.catch(() => undefined),
      );
      return run;
    },
  };
  Object.defineProperty(navigator, 'locks', { value: locks, configurable: true });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-09-24T12:00:00.000Z'));
  window.localStorage.clear();
  useOcpPaymentStore.setState({ payments: [] });
  useWalletStore.setState({
    status: 'ready',
    identityPubkey: WALLET,
    syncCount: 0,
    syncedThroughMs: null,
  });
  stubLocks();
  vi.mocked(checkOcpStatusHold).mockReset().mockResolvedValue('held');
  vi.mocked(fetchOcpPayRequest).mockReset().mockResolvedValue({ kind: 'none' });
  vi.mocked(fetchOcpDetails).mockReset().mockResolvedValue({ kind: 'timeout' });
  vi.mocked(sendOcpProof).mockReset().mockResolvedValue({ kind: 'accepted' });
  vi.mocked(waitOcpStatus)
    .mockReset()
    .mockReturnValue(new Promise(() => undefined));
  vi.mocked(getWalletPayment).mockReset();
  vi.mocked(refreshWallet)
    .mockReset()
    .mockImplementation(async () => {
      useWalletStore.setState((state) => ({ syncCount: state.syncCount + 1 }));
    });
  listed(null);
});

afterEach(async () => {
  // A payment that is no longer stored is no longer followed either.
  const open = readOcpPayments();
  window.localStorage.clear();
  await Promise.all(open.map((payment) => settleOcpPayment(payment.transferId)));
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, 'locks');
});

describe('readOcpOffer', () => {
  it('prefers Spark and keeps Lightning as the other choice', async () => {
    const read = request();
    vi.mocked(fetchOcpPayRequest).mockResolvedValue({ kind: 'request', request: read });
    expect(await readOcpOffer(PAY_URL)).toEqual({
      kind: 'request',
      request: read,
      methods: ['Spark', 'Lightning'],
    });
    expect(fetchOcpPayRequest).toHaveBeenCalledWith(PAY_URL);
  });

  it.each([
    ['Spark without a word on proofs', [method('spark', { assets: ['btc'] })], ['Spark']],
    ['only Lightning', [method('Lightning')], ['Lightning']],
    [
      'Spark with another proof than a transfer ID',
      [method('Spark', { proofKinds: ['hex'] }), method('Lightning')],
      ['Lightning'],
    ],
  ])('reads %s', async (_label, methods, expected) => {
    vi.mocked(fetchOcpPayRequest).mockResolvedValue({
      kind: 'request',
      request: request({ methods }),
    });
    expect(await readOcpOffer(PAY_URL)).toMatchObject({ methods: expected });
  });

  it('says when the shop offers no method of this wallet', async () => {
    vi.mocked(fetchOcpPayRequest).mockResolvedValue({
      kind: 'request',
      request: request({ methods: [method('Polygon', { assets: ['USDT'] })] }),
    });
    expect(await readOcpOffer(PAY_URL)).toEqual({ kind: 'alert', error: 'ocpNoMethod' });
  });

  it('reads a code without a version 2 answer as a plain Lightning code', async () => {
    expect(await readOcpOffer(PAY_URL)).toEqual({ kind: 'plain' });
  });

  it('shows an alert and starts no payment when no answer comes', async () => {
    vi.mocked(fetchOcpPayRequest).mockResolvedValue({ kind: 'timeout' });
    expect(await readOcpOffer(PAY_URL)).toEqual({ kind: 'alert', error: 'unreachable' });
  });

  it.each([
    ['NO_PENDING_PAYMENT', 'ocpNoPayment'],
    ['UNKNOWN_LINK', 'notFound'],
    ['QUOTE_EXPIRED', 'ocpExpired'],
    ['PAYMENT_NOT_PENDING', 'ocpEnded'],
    ['METHOD_UNAVAILABLE', 'ocpNoMethod'],
    ['PAYER_DATA_INVALID', 'ocpNoMethod'],
    ['INVALID_REQUEST', 'ocpInvalid'],
    ['TEMPORARILY_UNAVAILABLE', 'ocpBusy'],
    ['RATE_LIMITED', 'ocpBusy'],
    ['INTERNAL_ERROR', 'ocpBusy'],
    ['SOMETHING_NEW', 'ocpBusy'],
    [null, 'ocpBusy'],
  ])('maps the code %s', async (code, alert) => {
    vi.mocked(fetchOcpPayRequest).mockResolvedValue(error(code));
    expect(await readOcpOffer(PAY_URL)).toEqual({ kind: 'alert', error: alert });
  });
});

describe('getOcpDetails', () => {
  const ask = (signal = new AbortController().signal): Promise<OcpDetailsResult> =>
    getOcpDetails(PAY_URL, request(), 'Spark', signal);

  it('gives the details of the chosen method', async () => {
    vi.mocked(fetchOcpDetails).mockResolvedValue({ kind: 'details', details: details() });
    expect(await ask()).toEqual({ kind: 'details', details: details() });
    expect(fetchOcpDetails).toHaveBeenCalledWith(request(), 'Spark');
    expect(fetchOcpPayRequest).not.toHaveBeenCalled();
  });

  it('takes Spark off when the shop names no status URL or does not hold the read', async () => {
    vi.mocked(fetchOcpDetails).mockResolvedValue({
      kind: 'details',
      details: details({ statusUrl: null }),
    });
    expect(await ask()).toEqual({ kind: 'method' });
    expect(checkOcpStatusHold).not.toHaveBeenCalled();
    vi.mocked(fetchOcpDetails).mockResolvedValue({ kind: 'details', details: details() });
    vi.mocked(checkOcpStatusHold).mockResolvedValue('notHeld');
    expect(await ask()).toEqual({ kind: 'method' });
    expect(checkOcpStatusHold).toHaveBeenCalledWith(
      'https://pay.example/status/p1',
      expect.any(AbortSignal),
    );
  });

  it.each([
    ['Completed', 'ocpEnded'],
    ['Cancelled', 'ocpEnded'],
    ['Expired', 'ocpExpired'],
  ] as const)('ends when the status is already %s', async (status, alert) => {
    vi.mocked(fetchOcpDetails).mockResolvedValue({ kind: 'details', details: details() });
    vi.mocked(checkOcpStatusHold).mockResolvedValue(status);
    expect(await ask()).toEqual({ kind: 'alert', error: alert });
  });

  it('gives Lightning without a status read, because the wallet itself knows its end', async () => {
    const lightning = details({ method: 'Lightning', proofUrl: null, statusUrl: null });
    vi.mocked(fetchOcpDetails).mockResolvedValue({ kind: 'details', details: lightning });
    expect(
      await getOcpDetails(PAY_URL, request(), 'Lightning', new AbortController().signal),
    ).toEqual({ kind: 'details', details: lightning });
    expect(checkOcpStatusHold).not.toHaveBeenCalled();
  });

  it.each([
    [{ kind: 'timeout' } as const, { kind: 'method' }],
    [error('METHOD_UNAVAILABLE'), { kind: 'method' }],
    [{ kind: 'invalid' } as const, { kind: 'alert', error: 'ocpInvalid' }],
    [error('UNKNOWN_LINK'), { kind: 'alert', error: 'notFound' }],
  ])('reads %o', async (answer, result) => {
    vi.mocked(fetchOcpDetails).mockResolvedValue(answer);
    expect(await ask()).toEqual(result);
  });

  it('asks the same choice again under a new quote when the scanned quote ran out', async () => {
    const renewed = request({ quoteId: 'scan-2' });
    vi.mocked(fetchOcpPayRequest).mockResolvedValue({ kind: 'request', request: renewed });
    vi.mocked(fetchOcpDetails)
      .mockResolvedValueOnce(error('QUOTE_EXPIRED'))
      .mockResolvedValueOnce({ kind: 'details', details: details() });
    expect(await ask()).toMatchObject({ kind: 'details' });
    expect(fetchOcpDetails).toHaveBeenLastCalledWith(renewed, 'Spark');
  });

  it('ends when someone else settled the payment or another one is open by now', async () => {
    vi.mocked(fetchOcpDetails).mockResolvedValue(error('PAYMENT_NOT_PENDING'));
    const ended = { kind: 'alert', error: 'ocpEnded' };
    vi.mocked(fetchOcpPayRequest).mockResolvedValue(error('NO_PENDING_PAYMENT'));
    expect(await ask()).toEqual(ended);
    vi.mocked(fetchOcpPayRequest).mockResolvedValue({ kind: 'none' });
    expect(await ask()).toEqual(ended);
    vi.mocked(fetchOcpPayRequest).mockResolvedValue({
      kind: 'request',
      request: request({ payment: 'p2' }),
    });
    expect(await ask()).toEqual(ended);
    vi.mocked(fetchOcpPayRequest).mockResolvedValue({ kind: 'timeout' });
    expect(await ask()).toEqual({ kind: 'alert', error: 'unreachable' });
    expect(fetchOcpDetails).toHaveBeenCalledTimes(4);
  });

  it('takes the method off when the renewed pay request no longer offers it', async () => {
    vi.mocked(fetchOcpDetails).mockResolvedValue(error('QUOTE_EXPIRED'));
    vi.mocked(fetchOcpPayRequest).mockResolvedValue({
      kind: 'request',
      request: request({ methods: [method('Lightning')] }),
    });
    expect(await ask()).toEqual({ kind: 'method' });
  });

  it('waits as long as the shop asked before it fetches the pay request again', async () => {
    vi.mocked(fetchOcpPayRequest).mockResolvedValue({ kind: 'request', request: request() });
    vi.mocked(fetchOcpDetails)
      .mockResolvedValueOnce(error('TEMPORARILY_UNAVAILABLE', 8_000))
      .mockResolvedValueOnce({ kind: 'details', details: details() });
    const result = ask();
    await vi.advanceTimersByTimeAsync(7_999);
    expect(fetchOcpPayRequest).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(await result).toMatchObject({ kind: 'details' });
  });

  it('stops waiting when the payer leaves', async () => {
    vi.mocked(fetchOcpDetails).mockResolvedValue(error('RATE_LIMITED'));
    const controller = new AbortController();
    const result = ask(controller.signal);
    await vi.advanceTimersByTimeAsync(10);
    controller.abort();
    expect(await result).toMatchObject({ kind: 'alert' });
  });
});

describe('sendOcpPayment', () => {
  it('stores the transfer ID before the send, reports it, and ends when the shop accepts', async () => {
    const payment = newPayment();
    const send = vi.fn(async (): Promise<WalletSendResult> => {
      expect(stateOf(payment.transferId)).toBe('sending');
      return { kind: 'paid' };
    });
    expect(await sendOcpPayment(payment, send)).toEqual({
      kind: 'started',
      result: { kind: 'paid' },
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(sendOcpProof).toHaveBeenCalledWith({
      proofUrl: payment.proofUrl,
      quoteId: 'details-1',
      transferId: payment.transferId,
    });
    expect(stateOf(payment.transferId)).toBe('accepted');
  });

  it('never sends a second transfer for a payment that was sent', async () => {
    const payment = newPayment();
    await sendOcpPayment(payment, PAID);
    const again = vi.fn(PAID);
    const outcome = await sendOcpPayment({ ...payment, transferId: crypto.randomUUID() }, again);
    expect(again).not.toHaveBeenCalled();
    expect(outcome).toMatchObject({ kind: 'known', payment: { transferId: payment.transferId } });
    expect(readOcpPayments()).toHaveLength(1);
  });

  it('sends once when two tabs confirm the same payment at the same time', async () => {
    const payment = newPayment();
    const sends = vi.fn(PAID);
    const tabs: Promise<OcpSendOutcome>[] = [
      sendOcpPayment(payment, sends),
      sendOcpPayment({ ...payment, transferId: crypto.randomUUID() }, sends),
    ];
    const outcomes = await Promise.all(tabs);
    expect(sends).toHaveBeenCalledTimes(1);
    expect(outcomes.map((outcome) => outcome.kind)).toEqual(['started', 'known']);
  });

  it('works without Web Locks', async () => {
    Reflect.deleteProperty(navigator, 'locks');
    const payment = newPayment();
    expect(await sendOcpPayment(payment, PAID)).toMatchObject({ kind: 'started' });
    await vi.advanceTimersByTimeAsync(0);
    expect(stateOf(payment.transferId)).toBe('accepted');
  });

  it('sends nothing when the browser cannot keep the transfer ID', async () => {
    const full = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    const send = vi.fn(PAID);
    expect(await sendOcpPayment(newPayment(), send)).toEqual({ kind: 'notKept' });
    expect(send).not.toHaveBeenCalled();
    full.mockRestore();
  });

  it('counts a paid Lightning invoice as accepted, without a proof', async () => {
    const payment = newPayment({ method: 'Lightning', proofUrl: null });
    await sendOcpPayment(payment, PAID);
    await vi.advanceTimersByTimeAsync(0);
    expect(stateOf(payment.transferId)).toBe('accepted');
    expect(sendOcpProof).not.toHaveBeenCalled();
  });

  it('lets a payment be paid again only when nothing left the wallet', async () => {
    const payment = newPayment();
    await sendOcpPayment(payment, async () => ({ kind: 'insufficient', failure: FAILURE }));
    expect(stateOf(payment.transferId)).toBe('unsent');
    expect(startedOcpPayment(payment.payment)).toBeNull();
    const stopped = newPayment();
    await sendOcpPayment(stopped, async () => ({
      kind: 'failed',
      failure: { ...FAILURE, stage: 'confirm' },
    }));
    expect(stateOf(stopped.transferId)).toBe('unsent');
  });

  it('goes on when the wallet tells later that an unclear send went out', async () => {
    vi.mocked(sendOcpProof).mockResolvedValue({ kind: 'pending' });
    for (const [method, state] of [
      ['Spark', 'sent'],
      ['Lightning', 'accepted'],
    ] as const) {
      const payment = newPayment(method === 'Spark' ? {} : { method, proofUrl: null });
      let tell: (sent: boolean) => void = () => undefined;
      const late = new Promise<boolean>((resolve) => {
        tell = resolve;
      });
      await sendOcpPayment(payment, async () => unclear(late));
      await vi.advanceTimersByTimeAsync(0);
      expect(stateOf(payment.transferId)).toBe('sending');
      tell(true);
      await vi.advanceTimersByTimeAsync(0);
      expect(stateOf(payment.transferId)).toBe(state);
    }
    // Spark was reported twice: after the send, and with the wallet's late word.
    expect(sendOcpProof).toHaveBeenCalledTimes(2);
  });

  it('corrects a payment that counted as not sent when the wallet tells later that it left', async () => {
    const late = held<boolean>();
    const payment = newPayment();
    listed('failed');
    await sendOcpPayment(payment, async () => unclear(late.promise));
    await flush();
    expect(stateOf(payment.transferId)).toBe('unsent');
    late.resolve(true);
    await flush();
    expect(stateOf(payment.transferId)).toBe('accepted');
    expect(startedOcpPayment(payment.payment)).not.toBeNull();
  });

  it('changes nothing when a late result says that nothing was sent, or comes after the end', async () => {
    const unsent = newPayment();
    await sendOcpPayment(unsent, async () => unclear(Promise.resolve(false)));
    await vi.advanceTimersByTimeAsync(0);
    expect(stateOf(unsent.transferId)).toBe('accepted');
    vi.mocked(sendOcpProof).mockResolvedValue({ kind: 'refused', code: 'PROOF_REJECTED' });
    const refused = newPayment();
    let tell: (sent: boolean) => void = () => undefined;
    const late = new Promise<boolean>((resolve) => {
      tell = resolve;
    });
    vi.mocked(fetchOcpPayRequest).mockResolvedValue(error('NO_PENDING_PAYMENT'));
    await sendOcpPayment(refused, async () => unclear(late));
    await vi.advanceTimersByTimeAsync(0);
    expect(stateOf(refused.transferId)).toBe('refused');
    tell(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(stateOf(refused.transferId)).toBe('refused');
  });
});

describe('settleOcpPayment with a transfer that left', () => {
  it('repeats the identical proof with each event and never on a schedule', async () => {
    vi.mocked(sendOcpProof)
      .mockResolvedValueOnce({ kind: 'pending' })
      .mockResolvedValueOnce({ kind: 'pending' });
    const payment = keep();
    await settleOcpPayment(payment.transferId);
    await vi.advanceTimersByTimeAsync(OCP_PROOF_WINDOW_MS - 1_000);
    expect(sendOcpProof).toHaveBeenCalledTimes(1);
    resumeOcpPayments();
    await flush();
    expect(sendOcpProof).toHaveBeenCalledTimes(2);
    expect(stateOf(payment.transferId)).toBe('sent');
    await settleOcpPayment(payment.transferId);
    const calls = vi.mocked(sendOcpProof).mock.calls;
    expect(calls).toHaveLength(3);
    expect(new Set(calls.map((call) => JSON.stringify(call[0]))).size).toBe(1);
    expect(stateOf(payment.transferId)).toBe('accepted');
  });

  it('asks at once when the shop tells of a final status, and only once for it', async () => {
    vi.mocked(sendOcpProof).mockResolvedValue({ kind: 'pending' });
    const status = held<OcpFinalStatus>();
    vi.mocked(waitOcpStatus).mockReturnValue(status.promise);
    const payment = keep({ statusUrl: 'https://pay.example/status/final' });
    await settleOcpPayment(payment.transferId);
    expect(sendOcpProof).toHaveBeenCalledTimes(1);
    status.resolve('Completed');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sendOcpProof).toHaveBeenCalledTimes(2);
    expect(waitOcpStatus).toHaveBeenCalledTimes(1);
  });

  it('follows the status again with the next event, and drops the read before it', async () => {
    vi.mocked(sendOcpProof).mockResolvedValue({ kind: 'pending' });
    const first = held<OcpFinalStatus | null>();
    vi.mocked(waitOcpStatus).mockReturnValueOnce(first.promise).mockResolvedValue(null);
    const payment = keep({ statusUrl: 'https://pay.example/status/again' });
    await settleOcpPayment(payment.transferId);
    await settleOcpPayment(payment.transferId);
    expect(vi.mocked(waitOcpStatus).mock.calls[0]?.[1].aborted).toBe(true);
    first.resolve('Completed');
    await flush();
    expect(waitOcpStatus).toHaveBeenCalledTimes(2);
    expect(sendOcpProof).toHaveBeenCalledTimes(2);
  });

  it('sends the same proof again when the broken status read stands again', async () => {
    vi.mocked(sendOcpProof).mockResolvedValueOnce({ kind: 'pending' });
    const payment = keep({ statusUrl: 'https://pay.example/status/broken' });
    await settleOcpPayment(payment.transferId);
    const provider = vi.mocked(waitOcpStatus).mock.calls[0]?.[2];
    expect(provider).toMatchObject({ holds: true, failures: 0 });
    provider?.onReconnect?.();
    await flush();
    expect(sendOcpProof).toHaveBeenCalledTimes(2);
    expect(stateOf(payment.transferId)).toBe('accepted');
  });

  it('sends a proof without an answer again by itself, each time after a longer pause', async () => {
    vi.mocked(sendOcpProof)
      .mockResolvedValueOnce({ kind: 'lost' })
      .mockResolvedValueOnce({ kind: 'lost' })
      .mockResolvedValueOnce({ kind: 'pending' });
    const payment = keep({ statusUrl: 'https://pay.example/status/lost' });
    await settleOcpPayment(payment.transferId);
    for (const failures of [1, 2, 0]) {
      expect(vi.mocked(waitOcpStatus).mock.lastCall?.[2]).toMatchObject({ failures });
      expect(stateOf(payment.transferId)).toBe('sent');
      vi.mocked(waitOcpStatus).mock.lastCall?.[2].onReconnect?.();
      await flush();
    }
    const calls = vi.mocked(sendOcpProof).mock.calls;
    expect(calls).toHaveLength(4);
    expect(new Set(calls.map((call) => JSON.stringify(call[0]))).size).toBe(1);
    expect(stateOf(payment.transferId)).toBe('accepted');
  });

  it('goes on after a final status when the proof that followed it got no answer', async () => {
    vi.mocked(sendOcpProof)
      .mockResolvedValueOnce({ kind: 'pending' })
      .mockResolvedValueOnce({ kind: 'lost' });
    vi.mocked(waitOcpStatus).mockResolvedValue('Completed');
    const payment = keep({ statusUrl: 'https://pay.example/status/final-lost' });
    await settleOcpPayment(payment.transferId);
    await flush();
    expect(waitOcpStatus).toHaveBeenCalledTimes(2);
    expect(sendOcpProof).toHaveBeenCalledTimes(3);
    expect(stateOf(payment.transferId)).toBe('accepted');
  });

  it('keeps the held status URL when new details name none', async () => {
    const statusUrl = 'https://pay.example/status/kept';
    const payment = keep({ statusUrl });
    vi.mocked(fetchOcpPayRequest).mockResolvedValue({
      kind: 'request',
      request: request({ payment: payment.payment }),
    });
    vi.mocked(fetchOcpDetails).mockResolvedValue({
      kind: 'details',
      details: details({ statusUrl: null }),
    });
    vi.mocked(sendOcpProof)
      .mockResolvedValueOnce({ kind: 'refused', code: 'PROOF_REJECTED' })
      .mockResolvedValueOnce({ kind: 'pending' });
    await settleOcpPayment(payment.transferId);
    expect(vi.mocked(waitOcpStatus).mock.lastCall?.[0]).toBe(statusUrl);
  });

  it('stops fifteen minutes after the send and says that the shop did not confirm', async () => {
    vi.mocked(sendOcpProof).mockResolvedValue({ kind: 'pending' });
    const payment = keep();
    await settleOcpPayment(payment.transferId);
    await vi.advanceTimersByTimeAsync(OCP_PROOF_WINDOW_MS - 1);
    expect(stateOf(payment.transferId)).toBe('sent');
    await vi.advanceTimersByTimeAsync(1);
    expect(stateOf(payment.transferId)).toBe('unconfirmed');
    expect(sendOcpProof).toHaveBeenCalledTimes(1);
    const late = keep({ startedAt: Date.now() - OCP_PROOF_WINDOW_MS });
    await settleOcpPayment(late.transferId);
    expect(stateOf(late.transferId)).toBe('unconfirmed');
    expect(sendOcpProof).toHaveBeenCalledTimes(1);
  });

  it('leaves the end another tab stored as it is when the fifteen minutes are over', async () => {
    vi.mocked(sendOcpProof).mockResolvedValue({ kind: 'pending' });
    const payment = keep();
    await settleOcpPayment(payment.transferId);
    window.localStorage.setItem(
      OCP_PAYMENTS_KEY,
      JSON.stringify([{ ...payment, state: 'accepted' }]),
    );
    await vi.advanceTimersByTimeAsync(OCP_PROOF_WINDOW_MS);
    expect(stateOf(payment.transferId)).toBe('accepted');
  });

  it('reports a refused transfer once more under new details, never with a second transfer', async () => {
    const payment = keep();
    vi.mocked(fetchOcpPayRequest).mockResolvedValue({
      kind: 'request',
      request: request({ payment: payment.payment }),
    });
    vi.mocked(fetchOcpDetails).mockResolvedValue({
      kind: 'details',
      details: details({ quoteId: 'details-2', proofUrl: 'https://pay.example/tx2' }),
    });
    vi.mocked(sendOcpProof)
      .mockResolvedValueOnce({ kind: 'refused', code: 'QUOTE_EXPIRED' })
      .mockResolvedValueOnce({ kind: 'refused', code: 'PROOF_REJECTED' });
    await settleOcpPayment(payment.transferId);
    expect(vi.mocked(sendOcpProof).mock.calls[1]?.[0]).toEqual({
      proofUrl: 'https://pay.example/tx2',
      quoteId: 'details-2',
      transferId: payment.transferId,
    });
    expect(sendOcpProof).toHaveBeenCalledTimes(2);
    expect(stateOf(payment.transferId)).toBe('refused');
  });

  it('ends at once for a code that allows no second report', async () => {
    vi.mocked(sendOcpProof).mockResolvedValue({ kind: 'refused', code: 'INVALID_REQUEST' });
    const payment = keep();
    await settleOcpPayment(payment.transferId);
    expect(fetchOcpPayRequest).not.toHaveBeenCalled();
    expect(stateOf(payment.transferId)).toBe('refused');
  });

  it('ends when the shop gives no new details for this payment', async () => {
    vi.mocked(sendOcpProof).mockResolvedValue({ kind: 'refused', code: 'PROOF_REJECTED' });
    for (const [scan, answer] of [
      [error('NO_PENDING_PAYMENT'), null],
      [{ kind: 'request', request: request({ payment: 'another' }) } as const, null],
      ['same', { kind: 'invalid' } as const],
    ] as const) {
      const payment = keep();
      vi.mocked(fetchOcpPayRequest).mockResolvedValue(
        scan === 'same'
          ? { kind: 'request', request: request({ payment: payment.payment }) }
          : scan,
      );
      if (answer !== null) {
        vi.mocked(fetchOcpDetails).mockResolvedValue(answer);
      }
      await settleOcpPayment(payment.transferId);
      expect(stateOf(payment.transferId)).toBe('refused');
    }
  });

  it('asks for the new details with the next event when the shop cannot answer now', async () => {
    vi.mocked(sendOcpProof).mockResolvedValue({ kind: 'refused', code: 'PROOF_REJECTED' });
    const payment = keep();
    const same = {
      kind: 'request',
      request: request({ payment: payment.payment }),
    } as const;
    vi.mocked(fetchOcpPayRequest)
      .mockResolvedValueOnce({ kind: 'timeout' })
      .mockResolvedValueOnce(error('TEMPORARILY_UNAVAILABLE', 2_000))
      .mockResolvedValueOnce(same)
      .mockResolvedValueOnce(error('NO_PENDING_PAYMENT'));
    vi.mocked(fetchOcpDetails).mockResolvedValue({ kind: 'timeout' });
    for (const asked of [1, 2, 3]) {
      await settleOcpPayment(payment.transferId);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(fetchOcpPayRequest).toHaveBeenCalledTimes(asked);
      expect(stateOf(payment.transferId)).toBe('sent');
    }
    await settleOcpPayment(payment.transferId);
    expect(fetchOcpPayRequest).toHaveBeenCalledTimes(4);
    expect(stateOf(payment.transferId)).toBe('refused');
  });

  it('looks once more for the events during a look, never at the same time', async () => {
    const answer = held<{ kind: 'pending' }>();
    vi.mocked(sendOcpProof)
      .mockReturnValueOnce(answer.promise)
      .mockResolvedValue({ kind: 'pending' });
    const payment = keep();
    void settleOcpPayment(payment.transferId);
    await flush();
    void settleOcpPayment(payment.transferId);
    void settleOcpPayment(payment.transferId);
    await flush();
    expect(sendOcpProof).toHaveBeenCalledTimes(1);
    answer.resolve({ kind: 'pending' });
    await flush();
    expect(sendOcpProof).toHaveBeenCalledTimes(2);
  });

  it('asks nothing for a payment that is not stored or has ended', async () => {
    await settleOcpPayment('unknown');
    const done = keep({ state: 'accepted' });
    await settleOcpPayment(done.transferId);
    expect(sendOcpProof).not.toHaveBeenCalled();
  });

  it('stops when the payment is no longer stored', async () => {
    const payment = keep();
    vi.mocked(sendOcpProof).mockImplementation(async () => {
      window.localStorage.clear();
      return { kind: 'pending' };
    });
    await settleOcpPayment(payment.transferId);
    await vi.advanceTimersByTimeAsync(OCP_PROOF_WINDOW_MS);
    expect(sendOcpProof).toHaveBeenCalledTimes(1);
  });
});

describe('settleOcpPayment with an unclear send', () => {
  it('finds the transfer in the wallet and reports it', async () => {
    listed('pending');
    const payment = keep({ state: 'sending' });
    await settleOcpPayment(payment.transferId);
    expect(getWalletPayment).toHaveBeenCalledWith(payment.transferId);
    expect(stateOf(payment.transferId)).toBe('accepted');
  });

  it('finds a paid Lightning invoice, and waits for one under way with the next sync', async () => {
    listed('pending');
    const payment = keep({ state: 'sending', method: 'Lightning', proofUrl: null });
    void settleOcpPayment(payment.transferId);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(stateOf(payment.transferId)).toBe('sending');
    listed('completed');
    useWalletStore.setState((state) => ({ syncCount: state.syncCount }));
    expect(getWalletPayment).toHaveBeenCalledTimes(1);
    useWalletStore.setState((state) => ({ syncCount: state.syncCount + 1 }));
    await vi.advanceTimersByTimeAsync(0);
    expect(stateOf(payment.transferId)).toBe('accepted');
  });

  it('says that nothing was sent when the wallet lists the payment as failed', async () => {
    listed('failed');
    const payment = keep({ state: 'sending' });
    await settleOcpPayment(payment.transferId);
    expect(stateOf(payment.transferId)).toBe('unsent');
    expect(sendOcpProof).not.toHaveBeenCalled();
  });

  it('asks the shop while the wallet does not list the transfer, and keeps an unclear payment closed', async () => {
    vi.mocked(sendOcpProof).mockResolvedValue({ kind: 'pending' });
    const payment = keep({ state: 'sending' });
    await settleOcpPayment(payment.transferId);
    expect(sendOcpProof).toHaveBeenCalledTimes(1);
    expect(stateOf(payment.transferId)).toBe('sending');
    await vi.advanceTimersByTimeAsync(OCP_PROOF_WINDOW_MS);
    expect(stateOf(payment.transferId)).toBe('sending');
    expect(startedOcpPayment(payment.payment)).not.toBeNull();
    reportSynced();
    await flush();
    expect(stateOf(payment.transferId)).toBe('unsent');
    expect(sendOcpProof).toHaveBeenCalledTimes(1);
  });

  it('keeps an unclear send unclear after failed syncs, although the wallet answers every read', async () => {
    const payment = keep({ state: 'sending', startedAt: Date.now() - OCP_PROOF_WINDOW_MS });
    // Each look reads the wallet, and the SDK answers although its sync failed.
    await settleOcpPayment(payment.transferId);
    await settleOcpPayment(payment.transferId);
    syncWallet();
    await flush();
    expect(useWalletStore.getState().syncCount).toBe(3);
    expect(getWalletPayment).toHaveBeenCalledTimes(3);
    expect(stateOf(payment.transferId)).toBe('sending');
    expect(startedOcpPayment(payment.payment)).not.toBeNull();
    reportSynced();
    await flush();
    expect(stateOf(payment.transferId)).toBe('unsent');
  });

  it('counts only a sync since the look that began fifteen minutes after the send', async () => {
    const payment = keep({ state: 'sending', startedAt: Date.now() - OCP_PROOF_WINDOW_MS });
    // Reported before the look.
    reportSynced();
    await settleOcpPayment(payment.transferId);
    syncWallet();
    await flush();
    expect(stateOf(payment.transferId)).toBe('sending');
    // Ended since the look, but may have begun before the transfer left.
    reportSynced(payment.startedAt + OCP_PROOF_WINDOW_MS - 1);
    await flush();
    expect(stateOf(payment.transferId)).toBe('sending');
    // A dropped connection takes its report along.
    useWalletStore.setState({ syncedThroughMs: null });
    await flush();
    expect(stateOf(payment.transferId)).toBe('sending');
    reportSynced(payment.startedAt + OCP_PROOF_WINDOW_MS);
    await flush();
    expect(stateOf(payment.transferId)).toBe('unsent');
  });

  it('leaves the end another tab stored as it is when a finished sync finds nothing', async () => {
    const payment = keep({ state: 'sending', startedAt: Date.now() - OCP_PROOF_WINDOW_MS });
    await settleOcpPayment(payment.transferId);
    window.localStorage.setItem(
      OCP_PAYMENTS_KEY,
      JSON.stringify([{ ...payment, state: 'accepted' }]),
    );
    reportSynced();
    await flush();
    expect(stateOf(payment.transferId)).toBe('accepted');
  });

  it('reads the not-found of the SDK also when it is thrown as text', async () => {
    const payment = keep({ state: 'sending', startedAt: Date.now() - OCP_PROOF_WINDOW_MS });
    vi.mocked(getWalletPayment).mockRejectedValue(notFoundText(payment.transferId));
    await settleOcpPayment(payment.transferId);
    reportSynced();
    await flush();
    expect(stateOf(payment.transferId)).toBe('unsent');
  });

  it.each([
    ['a network error', new Error('Network error: connection closed')],
    ['a storage that is not open', new Error('Storage error: Database not initialized')],
    ['a wallet that is not connected', new Error('wallet-connect')],
    ['a payment that is not in bitcoin', new Error('wallet-payment-not-bitcoin')],
    ['another thing that is not found', new Error('Transfer not found')],
    ['the not-found of another payment', new Error(notFoundText(crypto.randomUUID()))],
    ['an error without a text', undefined],
    ['an error that is no Error', { code: 404 }],
  ])('keeps an unclear send unclear after %s, however late', async (_label, error) => {
    vi.mocked(sendOcpProof).mockResolvedValue({ kind: 'pending' });
    vi.mocked(getWalletPayment).mockRejectedValue(error);
    const payment = keep({ state: 'sending' });
    await settleOcpPayment(payment.transferId);
    expect(stateOf(payment.transferId)).toBe('sending');
    await vi.advanceTimersByTimeAsync(OCP_PROOF_WINDOW_MS);
    await settleOcpPayment(payment.transferId);
    reportSynced();
    await flush();
    expect(stateOf(payment.transferId)).toBe('sending');
    expect(startedOcpPayment(payment.payment)).not.toBeNull();
    // The list can be read again and holds the payment.
    listed('completed');
    await settleOcpPayment(payment.transferId);
    expect(stateOf(payment.transferId)).toBe('unconfirmed');
  });

  it('looks into the wallet with each sync and reports only what it finds', async () => {
    vi.mocked(sendOcpProof).mockResolvedValueOnce({ kind: 'pending' });
    const payment = keep({ state: 'sending' });
    await settleOcpPayment(payment.transferId);
    syncWallet();
    await flush();
    expect(getWalletPayment).toHaveBeenCalledTimes(2);
    expect(sendOcpProof).toHaveBeenCalledTimes(1);
    listed('completed');
    syncWallet();
    await flush();
    expect(sendOcpProof).toHaveBeenCalledTimes(2);
    expect(stateOf(payment.transferId)).toBe('accepted');
  });

  it('says that nothing was sent when a later sync lists the payment as failed', async () => {
    vi.mocked(sendOcpProof).mockResolvedValue({ kind: 'pending' });
    const payment = keep({ state: 'sending' });
    await settleOcpPayment(payment.transferId);
    listed('failed');
    syncWallet();
    await flush();
    expect(stateOf(payment.transferId)).toBe('unsent');
    expect(sendOcpProof).toHaveBeenCalledTimes(1);
  });

  it('drops a look of a sync when another event was faster', async () => {
    vi.mocked(sendOcpProof).mockResolvedValue({ kind: 'pending' });
    const payment = keep({ state: 'sending' });
    await settleOcpPayment(payment.transferId);
    const look = held<WalletPayment>();
    vi.mocked(getWalletPayment).mockReturnValueOnce(look.promise);
    syncWallet();
    await settleOcpPayment(payment.transferId);
    look.resolve({ status: 'completed' } as WalletPayment);
    await flush();
    expect(sendOcpProof).toHaveBeenCalledTimes(2);
    expect(stateOf(payment.transferId)).toBe('sending');
  });

  it("keeps the wallet's own word when it comes during a look that finds nothing", async () => {
    const late = held<boolean>();
    const look = held<void>();
    const payment = newPayment();
    vi.mocked(sendOcpProof).mockResolvedValue({ kind: 'pending' });
    vi.mocked(getWalletPayment).mockImplementationOnce(async (id) => {
      await look.promise;
      throw new Error(notFoundText(id));
    });
    await sendOcpPayment(payment, async () => unclear(late.promise));
    await flush();
    late.resolve(true);
    await flush();
    vi.setSystemTime(Date.now() + OCP_PROOF_WINDOW_MS);
    look.resolve();
    await flush();
    expect(stateOf(payment.transferId)).toBe('unconfirmed');
  });

  it('does not take a final proof answer about an unseen transfer as a refusal', async () => {
    vi.mocked(sendOcpProof).mockResolvedValue({ kind: 'refused', code: 'QUOTE_EXPIRED' });
    const payment = keep({ state: 'sending' });
    void settleOcpPayment(payment.transferId);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(stateOf(payment.transferId)).toBe('sending');
    expect(sendOcpProof).toHaveBeenCalledTimes(1);
  });

  it('leaves a payment only the open wallet can tell about for the next opening', async () => {
    vi.mocked(sendOcpProof).mockResolvedValue({ kind: 'pending' });
    for (const closed of [
      (): void => {
        useWalletStore.setState({ status: 'locked' });
      },
      (): void => {
        useWalletStore.setState({ status: 'ready', identityPubkey: 'another wallet' });
      },
    ]) {
      closed();
      const payment = keep({ state: 'sending', method: 'Lightning', proofUrl: null });
      const late = keep({ state: 'sending', startedAt: Date.now() - OCP_PROOF_WINDOW_MS });
      await settleOcpPayment(payment.transferId);
      await settleOcpPayment(late.transferId);
      reportSynced();
      await flush();
      expect(stateOf(payment.transferId)).toBe('sending');
      expect(stateOf(late.transferId)).toBe('sending');
    }
    expect(getWalletPayment).not.toHaveBeenCalled();
  });
});

describe('after the app was closed', () => {
  it('goes on with every payment that has not ended, and sends nothing again', async () => {
    const sent = keep();
    const sending = keep({ state: 'sending' });
    const refused = keep({ state: 'refused' });
    listed('completed');
    useOcpPaymentStore.setState({ payments: [] });
    resumeOcpPayments();
    await vi.advanceTimersByTimeAsync(0);
    expect(
      vi
        .mocked(sendOcpProof)
        .mock.calls.map((call) => call[0].transferId)
        .sort(),
    ).toEqual([sent.transferId, sending.transferId].sort());
    expect(stateOf(sent.transferId)).toBe('accepted');
    expect(stateOf(sending.transferId)).toBe('accepted');
    expect(stateOf(refused.transferId)).toBe('refused');
  });
});

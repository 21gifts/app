import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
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
    statusUrl: null,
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
  vi.mocked(getWalletPayment).mockImplementation(async () => {
    if (status === null) {
      throw new Error('not found');
    }
    return { status } as WalletPayment;
  });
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
  useWalletStore.setState({ status: 'ready', identityPubkey: WALLET, syncCount: 0 });
  stubLocks();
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

afterEach(() => {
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
    vi.mocked(sendOcpProof).mockResolvedValue({ kind: 'pending', retryAfterMs: 60_000 });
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
  it('repeats the identical proof after the wait the shop asked for', async () => {
    vi.mocked(sendOcpProof)
      .mockResolvedValueOnce({ kind: 'pending', retryAfterMs: 8_000 })
      .mockResolvedValueOnce({ kind: 'pending', retryAfterMs: null })
      .mockResolvedValueOnce({ kind: 'pending', retryAfterMs: 0 });
    const payment = keep();
    const settled = settleOcpPayment(payment.transferId);
    await vi.advanceTimersByTimeAsync(7_999);
    expect(sendOcpProof).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(sendOcpProof).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(sendOcpProof).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(1_000);
    await settled;
    const calls = vi.mocked(sendOcpProof).mock.calls;
    expect(calls).toHaveLength(4);
    expect(new Set(calls.map((call) => JSON.stringify(call[0]))).size).toBe(1);
    expect(stateOf(payment.transferId)).toBe('accepted');
  });

  it('asks at once when the shop tells of a final status, which cuts one wait short', async () => {
    vi.mocked(sendOcpProof).mockResolvedValue({ kind: 'pending', retryAfterMs: 60_000 });
    let tell: (status: OcpFinalStatus) => void = () => undefined;
    vi.mocked(waitOcpStatus).mockReturnValue(
      new Promise((resolve) => {
        tell = resolve;
      }),
    );
    const payment = keep({ statusUrl: 'https://pay.example/status' });
    void settleOcpPayment(payment.transferId);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sendOcpProof).toHaveBeenCalledTimes(1);
    tell('Completed');
    await vi.advanceTimersByTimeAsync(0);
    expect(sendOcpProof).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(59_999);
    expect(sendOcpProof).toHaveBeenCalledTimes(2);
    expect(waitOcpStatus).toHaveBeenCalledTimes(1);
  });

  it("keeps the shop's wait when the status cannot be followed", async () => {
    vi.mocked(sendOcpProof).mockResolvedValueOnce({ kind: 'pending', retryAfterMs: 8_000 });
    vi.mocked(waitOcpStatus).mockResolvedValue(null);
    const payment = keep({ statusUrl: 'https://pay.example/status' });
    void settleOcpPayment(payment.transferId);
    await vi.advanceTimersByTimeAsync(7_999);
    expect(sendOcpProof).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(stateOf(payment.transferId)).toBe('accepted');
  });

  it('stops fifteen minutes after the send and says that the shop did not confirm', async () => {
    vi.mocked(sendOcpProof).mockResolvedValue({ kind: 'pending', retryAfterMs: 60_000 });
    const payment = keep();
    const settled = settleOcpPayment(payment.transferId);
    await vi.advanceTimersByTimeAsync(OCP_PROOF_WINDOW_MS);
    await settled;
    expect(stateOf(payment.transferId)).toBe('unconfirmed');
    expect(sendOcpProof).toHaveBeenCalledTimes(15);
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

  it('asks for the new details later when the shop cannot answer now', async () => {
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
    const settled = settleOcpPayment(payment.transferId);
    await vi.advanceTimersByTimeAsync(12_000);
    await settled;
    expect(fetchOcpPayRequest).toHaveBeenCalledTimes(4);
    expect(stateOf(payment.transferId)).toBe('refused');
  });

  it('works on a payment once per tab, and only for one that is open', async () => {
    vi.mocked(sendOcpProof).mockResolvedValue({ kind: 'pending', retryAfterMs: 60_000 });
    const payment = keep();
    void settleOcpPayment(payment.transferId);
    void settleOcpPayment(payment.transferId);
    await vi.advanceTimersByTimeAsync(0);
    expect(sendOcpProof).toHaveBeenCalledTimes(1);
    await settleOcpPayment('unknown');
    const done = keep({ state: 'accepted' });
    await settleOcpPayment(done.transferId);
    expect(sendOcpProof).toHaveBeenCalledTimes(1);
  });

  it('stops when the payment is no longer stored', async () => {
    const payment = keep();
    vi.mocked(sendOcpProof).mockImplementation(async () => {
      window.localStorage.clear();
      return { kind: 'pending', retryAfterMs: 1_000 };
    });
    const settled = settleOcpPayment(payment.transferId);
    await vi.advanceTimersByTimeAsync(1_000);
    await settled;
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
    vi.mocked(sendOcpProof).mockResolvedValue({ kind: 'pending', retryAfterMs: 60_000 });
    const payment = keep({ state: 'sending' });
    const settled = settleOcpPayment(payment.transferId);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(stateOf(payment.transferId)).toBe('sending');
    expect(startedOcpPayment(payment.payment)).not.toBeNull();
    await vi.advanceTimersByTimeAsync(OCP_PROOF_WINDOW_MS);
    await settled;
    expect(stateOf(payment.transferId)).toBe('unsent');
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
    for (const closed of [
      (): void => {
        useWalletStore.setState({ status: 'locked' });
      },
      (): void => {
        useWalletStore.setState({ status: 'ready', identityPubkey: 'another wallet' });
      },
      (): void => {
        useWalletStore.setState({ identityPubkey: WALLET });
        vi.mocked(refreshWallet).mockResolvedValue(undefined);
      },
    ]) {
      closed();
      const payment = keep({ state: 'sending', method: 'Lightning', proofUrl: null });
      await settleOcpPayment(payment.transferId);
      expect(stateOf(payment.transferId)).toBe('sending');
    }
    const late = keep({ state: 'sending', startedAt: Date.now() - OCP_PROOF_WINDOW_MS });
    await settleOcpPayment(late.transferId);
    expect(stateOf(late.transferId)).toBe('sending');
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

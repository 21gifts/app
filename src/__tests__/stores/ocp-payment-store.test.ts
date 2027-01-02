import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addOcpPayment,
  listenForOcpPayments,
  OCP_PAYMENTS_KEY,
  readOcpPayments,
  updateOcpPayment,
  useOcpPaymentStore,
  type OcpPayment,
} from '@/stores/ocp-payment-store';

const DAY_MS = 24 * 60 * 60_000;

function payment(patch: Partial<OcpPayment> = {}): OcpPayment {
  return {
    transferId: '0190a8c2-3f4b-7d1e-8a6c-5b2f9e0d4c71',
    wallet: 'id',
    method: 'Spark',
    payUrl: 'https://pay.example/l',
    payment: 'p1',
    quoteId: 'q1',
    proofUrl: 'https://pay.example/tx',
    statusUrl: null,
    amountSats: 21,
    recipient: 'Ada',
    figure: null,
    startedAt: Date.now(),
    state: 'sending',
    reportedAgain: false,
    dismissed: false,
    ...patch,
  };
}

beforeEach(() => {
  window.localStorage.clear();
  useOcpPaymentStore.setState({ payments: [] });
});

describe('the stored shop payments', () => {
  it('keeps a payment across a closed app and changes only the named one', () => {
    const other = payment({ transferId: crypto.randomUUID(), payment: 'p2' });
    expect(addOcpPayment(payment())).toBe(true);
    expect(addOcpPayment(other)).toBe(true);
    updateOcpPayment(other.transferId, { state: 'sent' });
    useOcpPaymentStore.setState({ payments: [] });
    expect(readOcpPayments().map((entry) => entry.state)).toEqual(['sending', 'sent']);
    expect(useOcpPaymentStore.getState().payments).toHaveLength(2);
  });

  it('leaves out what it cannot read', () => {
    window.localStorage.setItem(OCP_PAYMENTS_KEY, JSON.stringify([{ transferId: 'x' }, payment()]));
    expect(readOcpPayments()).toHaveLength(1);
    window.localStorage.setItem(OCP_PAYMENTS_KEY, '{}');
    expect(readOcpPayments()).toEqual([]);
  });

  it('drops a finished payment after a day and keeps one the payer still has to see', () => {
    const startedAt = Date.now() - DAY_MS;
    const entries = [
      payment({ startedAt, state: 'accepted' }),
      payment({ startedAt, state: 'unsent' }),
      payment({ startedAt, state: 'refused', dismissed: true }),
      payment({ startedAt, state: 'refused' }),
      payment({ startedAt, state: 'sending' }),
      payment({ state: 'accepted' }),
    ];
    window.localStorage.setItem(OCP_PAYMENTS_KEY, JSON.stringify(entries));
    expect(readOcpPayments().map((entry) => entry.state)).toEqual([
      'refused',
      'sending',
      'accepted',
    ]);
  });

  it('keeps what the tab knows when the storage cannot be read', () => {
    addOcpPayment(payment());
    window.localStorage.setItem(OCP_PAYMENTS_KEY, 'no json');
    expect(readOcpPayments()).toHaveLength(1);
  });

  it('says when the browser did not keep a new payment, and forgets it', () => {
    const full = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    expect(addOcpPayment(payment())).toBe(false);
    expect(useOcpPaymentStore.getState().payments).toEqual([]);
    full.mockRestore();
  });
});

describe('listenForOcpPayments', () => {
  it('follows the other tabs until it is stopped', () => {
    window.localStorage.setItem(OCP_PAYMENTS_KEY, JSON.stringify([payment()]));
    const stop = listenForOcpPayments();
    const states = (): string[] =>
      useOcpPaymentStore.getState().payments.map((entry) => entry.state);
    expect(states()).toEqual(['sending']);
    const write = (state: OcpPayment['state'], key: string | null): void => {
      window.localStorage.setItem(OCP_PAYMENTS_KEY, JSON.stringify([payment({ state })]));
      window.dispatchEvent(new StorageEvent('storage', { key }));
    };
    write('sent', OCP_PAYMENTS_KEY);
    expect(states()).toEqual(['sent']);
    write('accepted', 'another key');
    expect(states()).toEqual(['sent']);
    write('accepted', null);
    expect(states()).toEqual(['accepted']);
    stop();
    write('refused', OCP_PAYMENTS_KEY);
    expect(states()).toEqual(['accepted']);
  });
});

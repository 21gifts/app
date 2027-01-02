import { z } from 'zod';
import { create } from 'zustand';

/** `localStorage` key of the shop payments this browser started. */
export const OCP_PAYMENTS_KEY = '21gifts.ocp-payments';

/** How long a finished payment is kept, so its code is not paid again (ms). */
const KEEP_MS = 24 * 60 * 60_000;

const ocpPaymentSchema = z.object({
  /** The transfer ID, chosen before the send; the wallet lists the payment under it. */
  transferId: z.string().uuid(),
  /** Identity public key of the wallet that pays. */
  wallet: z.string(),
  method: z.enum(['Spark', 'Lightning']),
  /** The pay URL of the code, asked again for a second report. */
  payUrl: z.string().url(),
  /** `quote.payment`: the pending payment at the shop. */
  payment: z.string(),
  /** `quote` the proof names. */
  quoteId: z.string(),
  /** Where the proof goes; `null` for Lightning. */
  proofUrl: z.string().url().nullable(),
  /** Where the status is read, when the shop named one. */
  statusUrl: z.string().url().nullable(),
  amountSats: z.number().int().positive(),
  /** The shop as the payer saw it. */
  recipient: z.string(),
  /** Fiat the payer confirmed with the amount, when the shop stored or named one. */
  figure: z.object({ code: z.enum(['USD', 'CHF', 'EUR', 'PHP']), amount: z.string() }).nullable(),
  /** When the send started (epoch ms). */
  startedAt: z.number(),
  /**
   * - `sending`: the send started and its result is not known.
   * - `sent`: the transfer left the wallet; the shop has not decided yet.
   * - `accepted`: the shop took it (Lightning: the wallet reports it paid).
   * - `refused`: the transfer left, and the shop refused it for good.
   * - `unconfirmed`: the transfer left, and the time for a report is over.
   * - `unsent`: nothing left the wallet.
   */
  state: z.enum(['sending', 'sent', 'accepted', 'refused', 'unconfirmed', 'unsent']),
  /** Whether the transfer was reported again under new details, which is allowed once. */
  reportedAgain: z.boolean(),
  /** Whether the payer has closed the notice of a finished payment. */
  dismissed: z.boolean(),
});

/** One shop payment started from this browser, kept across a closed app. */
export type OcpPayment = z.infer<typeof ocpPaymentSchema>;

/** The shop payments of this browser, as the screens read them. */
export const useOcpPaymentStore = create<{ payments: OcpPayment[] }>(() => ({ payments: [] }));

function kept(payment: OcpPayment): boolean {
  const finished = payment.dismissed || payment.state === 'accepted' || payment.state === 'unsent';
  return !finished || Date.now() - payment.startedAt < KEEP_MS;
}

/**
 * Read the payments from `localStorage`, where every tab writes them, into the
 * store. An entry that cannot be read is left out, and a finished one is
 * dropped after a day. When `localStorage` cannot be read, the payments already
 * in the store stay.
 *
 * @returns The payments.
 */
export function readOcpPayments(): OcpPayment[] {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(OCP_PAYMENTS_KEY) ?? '[]');
    const entries: unknown[] = Array.isArray(raw) ? raw : [];
    const payments = entries
      .flatMap((entry) => {
        const parsed = ocpPaymentSchema.safeParse(entry);
        return parsed.success ? [parsed.data] : [];
      })
      .filter(kept);
    useOcpPaymentStore.setState({ payments });
  } catch {
    // Storage is blocked or holds no JSON: this tab keeps what it knows.
  }
  return useOcpPaymentStore.getState().payments;
}

function write(payments: OcpPayment[]): boolean {
  useOcpPaymentStore.setState({ payments });
  try {
    window.localStorage.setItem(OCP_PAYMENTS_KEY, JSON.stringify(payments));
    return true;
  } catch {
    return false;
  }
}

/**
 * Add a payment before it is sent.
 *
 * @param payment - The payment.
 * @returns `false` when the browser did not keep it; then it must not be sent,
 *   because its transfer ID would be lost with the tab. It is not in the store.
 */
export function addOcpPayment(payment: OcpPayment): boolean {
  const before = readOcpPayments();
  if (write([...before, payment])) {
    return true;
  }
  useOcpPaymentStore.setState({ payments: before });
  return false;
}

/**
 * Change one payment.
 *
 * @param transferId - Its transfer ID.
 * @param change - The fields that change.
 */
export function updateOcpPayment(transferId: string, change: Partial<OcpPayment>): void {
  write(
    readOcpPayments().map((payment) =>
      payment.transferId === transferId ? { ...payment, ...change } : payment,
    ),
  );
}

/**
 * Keep the store in step with the other tabs of this browser.
 *
 * @returns Stops listening.
 */
export function listenForOcpPayments(): () => void {
  const onStorage = (event: StorageEvent): void => {
    if (event.key === OCP_PAYMENTS_KEY || event.key === null) {
      readOcpPayments();
    }
  };
  window.addEventListener('storage', onStorage);
  readOcpPayments();
  return () => {
    window.removeEventListener('storage', onStorage);
  };
}

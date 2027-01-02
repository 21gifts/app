/**
 * Narrow adapter over `@breeztech/breez-sdk-spark/web`.
 *
 * The SDK keeps wallet state in IndexedDB; the recovery phrase is passed in
 * memory and never stored by this app. The adapter exposes no availability
 * check for addresses: the account's own username is the only one registered.
 */
import { derSignatureHex, lnurlRecoverMessage } from '@/lib/recovery-lookup';
import { errorCause, type CauseKind } from '@/lib/wallet/error-cause';

/**
 * IndexedDB directory name the SDK uses for this app's wallet state. The SDK
 * appends the network and a hash of the wallet's identity key to this name, so
 * each wallet on a browser gets its own database.
 */
const WALLET_STORAGE_DIR = '21gifts-wallet';

/** The SDK module once imported and initialised. */
type SdkModule = typeof import('@breeztech/breez-sdk-spark/web');

/**
 * The SDK download and initialisation in progress or done, or `null` before
 * the first attempt and after a failed one. The package's `ssr` entry keeps a
 * rejected initialisation for the life of the page, so this adapter imports
 * the `web` entry and keeps its own promise: a failed download or
 * initialisation is dropped and the next attempt starts it again, in the same
 * page, while the recovery phrase stays in tab memory.
 */
let sdkStart: Promise<SdkModule> | null = null;

/**
 * Imports the SDK's `web` entry (its script chunk and the wasm it fetches)
 * and initialises it. A rejected `import()` of a chunk is retried by the
 * bundler on the next call; the wasm code keeps no state until its module has
 * been instantiated, so a failed fetch or instantiation is retried as well.
 *
 * @returns The initialised SDK module.
 */
async function startSdk(): Promise<SdkModule> {
  const sdk = await import('@breeztech/breez-sdk-spark/web');
  await sdk.default();
  return sdk;
}

/** Pause before each further try of a broken download; their number is the number of further tries. */
const LOAD_RETRY_PAUSES_MS: readonly number[] = [1_000, 3_000];

/**
 * Causes that loading again can fix: a script chunk or the wasm that did not
 * arrive, or broke off on the way. `aborted` is how Firefox names a wasm
 * transfer that broke off; nothing here aborts a load itself. A wasm that does
 * not compile, runs out of memory, or fails for an unknown reason is not in it.
 */
const LOAD_RETRY_CAUSES: ReadonlySet<CauseKind> = new Set<CauseKind>([
  'chunk_load_failed',
  'fetch_failed',
  'wasm_download_failed',
  'aborted',
]);

/**
 * Waits until the browser is online.
 *
 * @returns Resolves at once when it is, otherwise with the next `online` event.
 */
function whenOnline(): Promise<void> {
  return new Promise((resolve) => {
    if (navigator.onLine) {
      resolve();
      return;
    }
    window.addEventListener('online', () => resolve(), { once: true });
  });
}

/**
 * Starts the SDK and quietly loads it again when the download broke
 * ({@link LOAD_RETRY_CAUSES}), after each pause of
 * {@link LOAD_RETRY_PAUSES_MS}. A download that failed while the browser is
 * offline uses up no try, and none starts until it is online again.
 *
 * @returns The initialised SDK module.
 * @throws The last error once the tries are used up, or at once an error that
 *   loading again cannot fix.
 */
async function startSdkWithRetries(): Promise<SdkModule> {
  let retries = 0;
  for (;;) {
    try {
      return await startSdk();
    } catch (error) {
      if (!LOAD_RETRY_CAUSES.has(errorCause(error).causeKind)) {
        throw error;
      }
      if (navigator.onLine) {
        const pause = LOAD_RETRY_PAUSES_MS[retries];
        if (pause === undefined) {
          throw error;
        }
        retries += 1;
        await new Promise((resolve) => setTimeout(resolve, pause));
      }
    }
    await whenOnline();
  }
}

/**
 * The shared SDK start: every caller waits on the same download while it
 * runs, its quiet retries included, and a failed one is dropped so the next
 * call starts again.
 *
 * @returns The initialised SDK module.
 */
function sharedSdkStart(): Promise<SdkModule> {
  if (sdkStart === null) {
    const start = startSdkWithRetries();
    sdkStart = start;
    start.catch(() => {
      sdkStart = null;
    });
  }
  return sdkStart;
}

/**
 * Balance and identity returned by a connected wallet.
 */
export interface WalletInfo {
  /** Confirmed balance in satoshis. */
  balanceSats: number;
  /** Wallet identity public key. */
  identityPubkey: string;
}

/**
 * SDK event forwarded to listeners.
 */
export interface WalletSdkEvent {
  /** Event discriminant from the SDK. */
  type: string;
  /**
   * The Bitcoin payment a payment event (`paymentSucceeded`, `paymentPending`,
   * `paymentFailed`, `paymentMetadataUpdated`) is about; absent on other
   * events and on a token payment.
   */
  payment?: WalletPayment;
}

/** Direction of a wallet payment as the member sees it. */
export type WalletPaymentDirection = 'received' | 'sent';

/**
 * One wallet payment in the shape the history list renders.
 */
export interface WalletPayment {
  /** SDK payment id. */
  id: string;
  /** `received` for an incoming payment, `sent` for an outgoing one. */
  direction: WalletPaymentDirection;
  /** Amount in whole satoshis, without fees. */
  amountSats: number;
  /** Fees in whole satoshis: paid on top of a send, deducted from a received deposit. */
  feesSats: number;
  /** Epoch ms when the payment was created. */
  timestamp: number;
  /** Whether the payment settled, is still open, or failed. */
  status: 'completed' | 'pending' | 'failed';
  /** How the payment moved. */
  method: WalletPaymentMethod;
  /** Note the payer attached to a received payment, or `null`. */
  senderComment: string | null;
  /** Method details the payment screen shows; absent fields were not reported by the SDK. */
  info: WalletPaymentInfo;
}

/** How a payment moved: Lightning, a Spark transfer, or on-chain in or out. */
export type WalletPaymentMethod = 'lightning' | 'spark' | 'deposit' | 'withdraw' | 'other';

/** A Nostr zap request (NIP-57 kind 9734) attached to a received Lightning payment. */
export interface WalletPaymentZap {
  /** Hex public key of the zapper. */
  senderPubkey: string;
  /** The zapper's message, trimmed; empty when none. */
  content: string;
  /** Hex id of the zapped note, or `null`. */
  noteId: string | null;
}

/** Method details of one payment. */
export interface WalletPaymentInfo {
  /** Invoice description or the Spark invoice's description. */
  description?: string;
  /** Gift or shop, when the invoice memo names that and is not a sentence. */
  purpose?: 'gift' | 'shop';
  /** Charge id of a shop payment, the text after `pos:`. */
  chargeId?: string;
  /** BOLT11 invoice or Spark invoice. */
  invoice?: string;
  /** Lightning payment hash (hex). */
  paymentHash?: string;
  /** Lightning preimage (hex), the proof of payment once settled. */
  preimage?: string;
  /** Node the Lightning invoice belongs to (hex). */
  destinationPubkey?: string;
  /** Lightning address that was paid. */
  lnAddress?: string;
  /** Account id when To is that member. Absent for a Lightning address. */
  memberAccountId?: string;
  /** Comment sent along with a Lightning-address payment. */
  lnurlComment?: string;
  /** Zap request of a received zap. */
  zap?: WalletPaymentZap;
  /** On-chain transaction id. */
  txId?: string;
  /** Output index of a deposit. */
  vout?: number;
}

/**
 * One page of the wallet's payment list.
 */
export interface WalletPaymentPage {
  /** Number of payments to skip from the newest. */
  offset: number;
  /** Maximum number of payments to return. */
  limit: number;
}

/**
 * Narrow view of an SDK payment that {@link toWalletPayment} reads.
 */
export interface SdkPaymentLike {
  /** SDK payment id. */
  id: string;
  /** `receive` or `send`. */
  paymentType: string;
  /** `completed`, `pending`, or `failed`. */
  status: string;
  /** Amount in satoshis (the SDK uses `bigint`). */
  amount: bigint | number;
  /** Fees in satoshis. */
  fees?: bigint | number;
  /** Creation time in epoch seconds. */
  timestamp: number;
  /** `lightning`, `spark`, `token`, `deposit`, `withdraw`, or `unknown`. */
  method?: string;
  /** Method-specific details. */
  details?: SdkPaymentDetailsLike | undefined;
}

/** The parts of the SDK's payment details (lightning, spark, deposit, withdraw) the app reads. */
export interface SdkPaymentDetailsLike {
  /** Detail variant. */
  type: string;
  /** Lightning invoice description. */
  description?: string;
  /** Lightning invoice. */
  invoice?: string;
  /** Node the Lightning invoice belongs to. */
  destinationPubkey?: string;
  /** Lightning HTLC: payment hash and, once settled, the preimage. */
  htlcDetails?: { paymentHash: string; preimage?: string };
  /** Spark invoice and its description. */
  invoiceDetails?: { description?: string; invoice: string };
  /** Lightning-address send: the address and the comment sent along. */
  lnurlPayInfo?: { lnAddress?: string; comment?: string };
  /** Lightning-address receive: the payer note and a zap request. */
  lnurlReceiveMetadata?: { senderComment?: string; nostrZapRequest?: string };
  /** On-chain transaction id. */
  txId?: string;
  /** Output index of a deposit. */
  vout?: number;
}

/** A 32-byte value in lowercase hex: a Nostr public key or event id. */
const HEX_32 = /^[0-9a-f]{64}$/;

/**
 * Reads a zap request (NIP-57 kind 9734) from its JSON. A public key or zapped
 * note id that is not 64 lowercase hex characters is not accepted.
 *
 * @param raw - The zap request JSON the SDK stored.
 * @returns The zapper, message, and zapped note, or `null` when it is not a zap request.
 */
function parseZap(raw: string | undefined): WalletPaymentZap | null {
  if (raw === undefined) {
    return null;
  }
  let event: unknown;
  try {
    event = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof event !== 'object' || event === null) {
    return null;
  }
  const { kind, pubkey, content, tags } = event as Record<string, unknown>;
  if (kind !== 9734 || typeof pubkey !== 'string' || !HEX_32.test(pubkey)) {
    return null;
  }
  const note = (Array.isArray(tags) ? tags : []).find(
    (tag: unknown): tag is [string, string] =>
      Array.isArray(tag) && tag[0] === 'e' && typeof tag[1] === 'string' && HEX_32.test(tag[1]),
  );
  return {
    senderPubkey: pubkey,
    content: typeof content === 'string' ? content.trim() : '',
    noteId: note === undefined ? null : note[1],
  };
}

/** Gift invoice memo: `zap:` plus 64 hex digits. */
const GIFT_MEMO = /^zap:([0-9a-fA-F]{64})$/;
/** Shop invoice memo: `pos:` plus a charge id with no space. */
const SHOP_MEMO = /^pos:\S+$/;

/**
 * Collects the details the payment screen shows.
 *
 * @param details - SDK payment details.
 * @returns The present fields.
 */
function paymentInfo(details: SdkPaymentDetailsLike | undefined): WalletPaymentInfo {
  const info: WalletPaymentInfo = {};
  if (details === undefined) {
    return info;
  }
  const description = (details.description ?? details.invoiceDetails?.description)?.trim();
  const giftMemo =
    description !== undefined && description !== '' ? GIFT_MEMO.exec(description) : null;
  if (giftMemo !== null) {
    info.purpose = 'gift';
  } else if (description !== undefined && description !== '' && SHOP_MEMO.test(description)) {
    info.purpose = 'shop';
    info.chargeId = description.slice('pos:'.length);
  } else if (description !== undefined && description !== '') {
    info.description = description;
  }
  const invoice = details.invoice ?? details.invoiceDetails?.invoice;
  if (invoice !== undefined) {
    info.invoice = invoice;
  }
  if (details.htlcDetails !== undefined) {
    info.paymentHash = details.htlcDetails.paymentHash;
    if (details.htlcDetails.preimage !== undefined) {
      info.preimage = details.htlcDetails.preimage;
    }
  } else if (giftMemo !== null && giftMemo[1] !== undefined) {
    info.paymentHash = giftMemo[1].toLowerCase();
  }
  if (details.destinationPubkey !== undefined) {
    info.destinationPubkey = details.destinationPubkey;
  }
  if (details.lnurlPayInfo?.lnAddress !== undefined) {
    info.lnAddress = details.lnurlPayInfo.lnAddress;
  }
  const comment = details.lnurlPayInfo?.comment?.trim();
  if (comment !== undefined && comment !== '') {
    info.lnurlComment = comment;
  }
  const zap = parseZap(details.lnurlReceiveMetadata?.nostrZapRequest);
  if (zap !== null) {
    info.zap = zap;
  }
  if (details.txId !== undefined) {
    info.txId = details.txId;
  }
  if (details.vout !== undefined) {
    info.vout = details.vout;
  }
  return info;
}

const METHODS: readonly WalletPaymentMethod[] = ['lightning', 'spark', 'deposit', 'withdraw'];

/**
 * Maps an SDK payment to the {@link WalletPayment} the history list and the
 * payment screen read: fees, method (`token` and unknown methods are
 * `other`), and the method details (description, invoice, payment hash and
 * preimage, the invoice's node, paid Lightning address and comment, a parsed
 * zap request, transaction id and output); the screen does not show the node
 * key or the zap's key and note id. A blank note, description, or comment counts as
 * none; a zap request that is not valid kind-9734 JSON is left out. A gift
 * memo, zap: plus 64 hex digits, is purpose gift with no description; those
 * hex digits are the payment hash when htlcDetails has none. A shop memo,
 * pos: plus a charge id, is purpose shop with that charge id and no description.
 *
 * @param payment - Payment from the SDK's `listPayments`.
 * @returns The mapped payment.
 */
export function toWalletPayment(payment: SdkPaymentLike): WalletPayment {
  const details = payment.details;
  const rawComment =
    details !== undefined && details.type === 'lightning'
      ? details.lnurlReceiveMetadata?.senderComment
      : undefined;
  const comment = typeof rawComment === 'string' ? rawComment.trim() : '';
  return {
    id: payment.id,
    direction: payment.paymentType === 'send' ? 'sent' : 'received',
    amountSats: Number(payment.amount),
    feesSats: Number(payment.fees ?? 0),
    timestamp: payment.timestamp * 1000,
    status:
      payment.status === 'pending' || payment.status === 'failed' ? payment.status : 'completed',
    method: METHODS.find((method) => method === payment.method) ?? 'other',
    senderComment: comment === '' ? null : comment,
    info: paymentInfo(details),
  };
}

/**
 * One wallet payment in the shape the wallet data report sends to the api.
 * It carries only data the SDK lists about a payment: never a preimage, a
 * private key, or anything of the recovery phrase.
 */
export interface WalletReportPayment {
  /** SDK payment id. */
  id: string;
  /** `in` for a received payment, `out` for a sent one. */
  direction: 'in' | 'out';
  /** Whether the payment settled, is still open, or failed. */
  status: 'completed' | 'pending' | 'failed';
  /** Amount in whole satoshis, without fees. */
  amountSats: number;
  /** Fee in whole satoshis. */
  feeSats: number;
  /** Creation time, ISO 8601. */
  timestamp: string;
  /** How the payment moved: `lightning`, `spark`, `onchain`, `token`, or `unknown`. */
  method: 'lightning' | 'spark' | 'onchain' | 'token' | 'unknown';
  /** Payment hash of a Lightning or Spark HTLC payment, or `null`. */
  paymentHash: string | null;
  /** Lightning or Spark payment request, or `null`. */
  invoice: string | null;
  /** Lightning address, LNURL domain, node key, or base-chain transaction id, or `null`. */
  destination: string | null;
  /** Description of the paid request, or `null`. */
  description: string | null;
  /** Comment sent with, or received with, an LNURL payment, or `null`. */
  lnurlComment: string | null;
}

/** Narrow view of the SDK's HTLC details that {@link toWalletReportPayment} reads. */
interface SdkHtlcLike {
  paymentHash?: string;
}

/**
 * Narrow view of an SDK payment that {@link toWalletReportPayment} reads.
 * Fields the SDK sends but this view leaves out (preimages among them) are
 * never copied.
 */
export interface SdkReportPaymentLike {
  /** SDK payment id. */
  id: string;
  /** `receive` or `send`. */
  paymentType: string;
  /** `completed`, `pending`, or `failed`. */
  status: string;
  /** Amount in satoshis (the SDK uses `bigint`). */
  amount: bigint | number;
  /** Fees in satoshis (the SDK uses `bigint`). */
  fees: bigint | number;
  /** Creation time in epoch seconds. */
  timestamp: number;
  /** SDK payment method. */
  method: string;
  /** Method-specific details. */
  details?:
    | {
        type: string;
        description?: string;
        invoice?: string;
        destinationPubkey?: string;
        txId?: string;
        htlcDetails?: SdkHtlcLike;
        invoiceDetails?: { description?: string; invoice?: string };
        lnurlPayInfo?: { lnAddress?: string; domain?: string; comment?: string };
        lnurlReceiveMetadata?: { senderComment?: string };
      }
    | undefined;
}

/**
 * Text of an optional SDK string, or `null` when it is missing or blank.
 *
 * @param value - SDK value.
 * @returns The trimmed text, or `null`.
 */
function textOrNull(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * Maps an SDK payment to the {@link WalletReportPayment} the wallet data
 * report sends. Only the fields named there are read; the HTLC preimage and
 * every other SDK field are left out. `deposit` and `withdraw` are the
 * base-chain method `onchain`.
 *
 * @param payment - Payment from the SDK's `listPayments`.
 * @returns The payment as the report sends it.
 */
export function toWalletReportPayment(payment: SdkReportPaymentLike): WalletReportPayment {
  const details = payment.details;
  const method: WalletReportPayment['method'] =
    payment.method === 'deposit' || payment.method === 'withdraw'
      ? 'onchain'
      : payment.method === 'lightning' || payment.method === 'spark' || payment.method === 'token'
        ? payment.method
        : 'unknown';
  const lnurl = details?.lnurlPayInfo;
  return {
    id: payment.id,
    direction: payment.paymentType === 'send' ? 'out' : 'in',
    status:
      payment.status === 'pending' || payment.status === 'failed' ? payment.status : 'completed',
    amountSats: Number(payment.amount),
    feeSats: Number(payment.fees),
    timestamp: new Date(payment.timestamp * 1000).toISOString(),
    method,
    paymentHash: textOrNull(details?.htlcDetails?.paymentHash),
    invoice: textOrNull(details?.invoice) ?? textOrNull(details?.invoiceDetails?.invoice),
    destination:
      textOrNull(lnurl?.lnAddress) ??
      textOrNull(lnurl?.domain) ??
      textOrNull(details?.txId) ??
      textOrNull(details?.destinationPubkey),
    description:
      textOrNull(details?.description) ?? textOrNull(details?.invoiceDetails?.description),
    lnurlComment:
      textOrNull(lnurl?.comment) ?? textOrNull(details?.lnurlReceiveMetadata?.senderComment),
  };
}

/**
 * A live SDK connection.
 */
export interface WalletConnection {
  /**
   * Reads the current balance and identity key, optionally waiting for the SDK
   * to synchronize first.
   *
   * @param options - Set `ensureSynced` to wait for synchronized wallet state.
   * @returns Balance and identity public key.
   */
  getInfo(options?: { ensureSynced?: boolean }): Promise<WalletInfo>;
  /**
   * Reads the two SDK user settings that keep the wallet private while giving
   * the platform's viewer identity read-only visibility.
   *
   * @returns The private-mode flag and current master viewer identity.
   */
  getUserSettings(): Promise<{
    sparkPrivateModeEnabled: boolean;
    sparkMasterIdentityPublicKey: string | null;
  }>;
  /**
   * Enables Spark private mode and/or sets the platform viewer identity. This
   * narrow surface deliberately cannot disable private mode or unset a viewer.
   *
   * @param settings - Safe settings changes supported by the app.
   * @returns Resolves once the SDK stored the settings.
   */
  updateUserSettings(settings: {
    sparkPrivateModeEnabled?: true;
    sparkMasterIdentityPublicKey?: { type: 'set'; publicKey: string };
  }): Promise<void>;
  /**
   * Registers an event listener on the connection.
   *
   * @param onEvent - Callback invoked for each SDK event.
   * @returns Listener id assigned by the SDK.
   */
  addEventListener(onEvent: (event: WalletSdkEvent) => void): Promise<string>;
  /**
   * Registers `username` as this wallet's address on the configured domain.
   *
   * @param username - The account's username.
   * @returns Resolves once the domain accepted the registration.
   */
  registerAddress(username: string): Promise<void>;
  /**
   * Lists Bitcoin payments newest first (token payments are left out, since
   * their amounts are not satoshis).
   *
   * @param page - Offset and limit.
   * @returns The payments on that page.
   */
  listPayments(page: WalletPaymentPage): Promise<WalletPayment[]>;
  /**
   * Reads one payment by its SDK id.
   *
   * @param id - SDK payment id.
   * @returns The payment.
   */
  getPayment(id: string): Promise<WalletPayment>;
  /**
   * Lists Bitcoin payments newest first in the shape the wallet data report
   * sends (token payments are left out, since their amounts are not satoshis).
   *
   * @param page - Offset and limit.
   * @returns The payments on that page.
   */
  listReportPayments(page: WalletPaymentPage): Promise<WalletReportPayment[]>;
  /**
   * Reads a pasted payment request or address with the SDK's `parse`.
   *
   * @param input - Text as pasted, trimmed.
   * @returns What the text pays and whether the app can pay it.
   * @throws When the SDK cannot read the text or cannot reach the receiver's server.
   */
  parse(input: string): Promise<WalletTarget>;
  /**
   * Prepares a payment and reads its amount and fee. Nothing is sent yet.
   *
   * @param request - Payment request text, or a receiver that asks for an amount.
   * @returns The prepared payment and the function that sends it.
   * @throws When the SDK cannot prepare the payment, or it would pay a token
   *   rather than Bitcoin.
   */
  prepare(request: WalletPayRequest): Promise<WalletPreparedPayment>;
  /**
   * Signs `message` with the wallet's identity key (the SDK's `signMessage`,
   * compact): ECDSA on secp256k1 over one SHA-256 of the UTF-8 text, low S.
   *
   * @param message - Text to sign.
   * @returns The identity public key and the compact r‖s signature, both
   *   lower-case hex.
   * @throws When the SDK refuses the text (its address-server messages are
   *   reserved to the SDK).
   */
  signMessage(message: string): Promise<{ pubkey: string; signature: string }>;
  /**
   * Whether the wallet holds an address on its domain (the SDK's
   * `getLightningAddress`, which looks it up once when it was never read).
   *
   * @returns `true` when it holds one.
   */
  hasAddress(): Promise<boolean>;
  /**
   * Authorizes moving this wallet's address to another wallet. Signs only;
   * nothing is sent.
   *
   * @param transfereePubkey - Identity public key of the wallet that takes the address.
   * @returns The authorization, valid for ten minutes.
   * @throws When the wallet holds no address.
   */
  authorizeAddressTransfer(transfereePubkey: string): Promise<WalletAddressTransfer>;
  /**
   * Claims an address another wallet authorized for this one (the SDK posts
   * `POST /lnurlpay/<own key>/transfer` to the app's host).
   *
   * @param transfer - The authorization from {@link WalletConnection.authorizeAddressTransfer}.
   * @returns Resolves once the address server accepted the claim.
   * @throws When the claim is refused or cannot be sent.
   */
  claimAddressTransfer(transfer: WalletAddressTransfer): Promise<void>;
  /**
   * This wallet's Spark address (the SDK's `receivePayment` for a Spark address).
   *
   * @returns The address.
   */
  receiveSparkAddress(): Promise<string>;
  /**
   * A Lightning invoice (BOLT11) to this wallet with no amount, so the paying
   * wallet asks how much to send (the SDK's `receivePayment` for a BOLT11
   * invoice without `amountSats`), when it was created and when it expires
   * (the SDK's `parse` of that invoice: its `timestamp`, and that plus its
   * `expiry`).
   *
   * @param description - The note the paying wallet shows with the request.
   * @returns The invoice, its creation time, and its expiry.
   * @throws Error `Not a Lightning invoice` when the SDK does not read back a
   *   BOLT11 invoice; otherwise the SDK's error.
   */
  receiveLightningInvoice(description: string): Promise<WalletInvoice>;
  /**
   * This wallet's static Bitcoin deposit address (the SDK's `receivePayment`
   * for a Bitcoin address without `newAddress`, so the existing address).
   *
   * @returns The address.
   */
  receiveBitcoinAddress(): Promise<string>;
  /**
   * Lists the on-chain deposits the SDK tracks and has not finished claiming
   * (the SDK's `listUnclaimedDeposits`).
   *
   * @returns The deposits.
   */
  listUnclaimedDeposits(): Promise<WalletDeposit[]>;
  /**
   * Claims one deposit with a fixed fee ceiling (the SDK's `claimDeposit`).
   * The SDK records the ceiling on the deposit and keeps applying it to its
   * own later claim attempts.
   *
   * @param deposit - Transaction id and output index of the deposit.
   * @param maxFeeSats - Most the claim may cost, in sats.
   * @returns Resolves once the SDK answered (settled, submitted, or deferred).
   * @throws The SDK's error, e.g. a matured deposit whose claim costs more.
   */
  claimDeposit(deposit: { txid: string; vout: number }, maxFeeSats: number): Promise<void>;
  /**
   * Sends exactly `amountSats` to a Spark address. Any other payment method is
   * refused before anything is sent. A send repeated with the same key is not
   * paid twice: the SDK answers the first payment.
   *
   * @param address - Spark address of the receiving wallet.
   * @param amountSats - Whole sats to send.
   * @param idempotencyKey - A UUID for this send and its retries.
   * @returns Resolves once the SDK sent the payment.
   * @throws Error `Not a Spark address` for another method; otherwise the SDK's error.
   */
  sendToSparkAddress(address: string, amountSats: number, idempotencyKey: string): Promise<void>;
  /**
   * Closes the connection.
   *
   * @returns Resolves when the SDK has disconnected.
   */
  disconnect(): Promise<void>;
}

/** A Lightning invoice this wallet issued, when it was created, and when it expires. */
export interface WalletInvoice {
  /** The BOLT11 invoice. */
  invoice: string;
  /** When the invoice was created (its BOLT11 `timestamp`), in epoch milliseconds. */
  createdAtMs: number;
  /** When the invoice expires, in epoch milliseconds. */
  expiresAtMs: number;
}

/** One on-chain deposit the SDK tracks, as the app reads it. */
export interface WalletDeposit {
  /** Funding transaction id. */
  txid: string;
  /** Output index in that transaction. */
  vout: number;
  /** Deposited amount in sats, before the claim fee. */
  amountSats: number;
  /** Whether a claim is submitted or credited, or a refund was made: nothing to claim. */
  done: boolean;
  /** The fixed fee ceiling recorded on this deposit, or `null` when none or another kind. */
  maxClaimFeeSats: number | null;
}

/**
 * A signed authorization to move a wallet's address to another wallet.
 * Opaque to the app; only the adapter reads it.
 */
export interface WalletAddressTransfer {
  /** SDK authorization, passed back unchanged to `claimAddressTransfer`. */
  readonly authorization: unknown;
}

/**
 * Receiver details the SDK needs to ask a receiver's server for a payment
 * request. Opaque to the app; only the adapter reads it.
 */
export interface WalletLnurlRequest {
  /** SDK pay-request details, passed back unchanged to `prepare`. */
  readonly details: unknown;
}

/**
 * What a pasted text pays, as read by {@link WalletConnection.parse}.
 *
 * - `request`: a payment request or an address the SDK pays from `input`.
 *   `amountSats` is `null` when the text carries no amount. `recipient` is the
 *   shortened request or address, never the issuer's description.
 *   `amountFromUri` marks an amount taken from a BIP21 URI for a method
 *   without one; it has to be passed to `prepare`.
 * - `lnurl`: an address whose server issues the request for a chosen amount,
 *   between `minSats` and `maxSats`, with a comment of at most
 *   `commentMaxLength` characters (`0` means no comment).
 * - `onchain`: a Bitcoin mainnet address on the base chain. `address` is what
 *   `prepare` pays, `recipient` its shortened form. `amountSats` is the amount
 *   of a BIP21 URI that offers only this address, otherwise `null`.
 * - `unsupported`: anything else the SDK recognised but the app does not pay,
 *   including a BOLT11 request for less than one whole sat, a BIP21 URI
 *   that names an asset (a token, not Bitcoin), and an address of a test network.
 */
export type WalletTarget =
  | {
      type: 'request';
      input: string;
      amountSats: number | null;
      recipient: string;
      amountFromUri?: true;
    }
  | {
      type: 'lnurl';
      request: WalletLnurlRequest;
      minSats: number;
      maxSats: number;
      commentMaxLength: number;
      recipient: string;
    }
  | { type: 'onchain'; address: string; amountSats: number | null; recipient: string }
  | { type: 'unsupported' };

/**
 * Payment to prepare. `input` pays a request or address text (with
 * `amountSats` when the text carries none; a base-chain address always needs
 * it). `lnurl` asks the receiver's
 * server for a request of `amountSats`, with an optional comment.
 * `transferId` is a UUID chosen by the caller: the payment to a Spark address
 * or a Lightning invoice then has it as its Spark transfer ID and its SDK
 * payment id, and the SDK never pays twice under it.
 */
export type WalletPayRequest =
  | { type: 'input'; input: string; amountSats?: number; transferId?: string }
  | { type: 'lnurl'; request: WalletLnurlRequest; amountSats: number; comment?: string };

/** Confirmation speed of a payment to a base-chain address, as the SDK names it. */
export type OnchainSpeed = 'fast' | 'medium' | 'slow';

/**
 * Fee quote of a payment to a base-chain address: the whole-sat fee of each
 * speed (the fee the wallet pays plus the network fee), and when the quote
 * expires.
 */
export interface WalletOnchainQuote {
  /** Whole sats of fee for each speed. */
  fees: Record<OnchainSpeed, number>;
  /** Epoch ms after which the quote may no longer be sent. */
  expiresAtMs: number;
}

/**
 * A prepared payment: what will leave the wallet, and how to send it.
 */
export interface WalletPreparedPayment {
  /** Whole sats the receiver gets. */
  amountSats: number;
  /** Whole sats of fee on top of `amountSats` (the medium speed for a base-chain address). */
  feeSats: number;
  /** Fee quote when the payment goes to a base-chain address. */
  onchain?: WalletOnchainQuote;
  /**
   * Sends the prepared payment.
   *
   * @param speed - Confirmation speed for a base-chain address (default `medium`);
   *   ignored for other payments.
   * @returns Resolves when the SDK reports the payment sent.
   */
  send(speed?: OnchainSpeed): Promise<void>;
}

/** Characters kept at each end of a shortened request or address. */
const SHORT_HEAD = 10;
const SHORT_TAIL = 6;

/**
 * Shortens a long request or address for the confirm screen.
 *
 * @param value - Full text.
 * @returns The text, or its start and end around an ellipsis.
 */
function shorten(value: string): string {
  if (value.length <= SHORT_HEAD + SHORT_TAIL + 1) {
    return value;
  }
  return `${value.slice(0, SHORT_HEAD)}…${value.slice(-SHORT_TAIL)}`;
}

/** Narrow view of the SDK's parsed input that the adapter reads. */
type ParsedInput =
  | {
      type: 'bolt11Invoice';
      amountMsat?: number;
      invoice: { bolt11: string };
      /** Creation time, epoch seconds. */
      timestamp: number;
      /** Lifetime after `timestamp`, seconds. */
      expiry: number;
    }
  | {
      type: 'sparkInvoice';
      invoice: string;
      amount?: string;
      tokenIdentifier?: string;
    }
  | { type: 'sparkAddress'; address: string }
  | { type: 'lightningAddress'; address: string; payRequest: LnurlDetails }
  | ({ type: 'lnurlPay' } & LnurlDetails)
  | { type: 'bitcoinAddress'; address: string; network: string }
  | { type: 'bip21'; amountSat?: number; assetId?: string; paymentMethods: ParsedInput[] }
  | { type: string };

/** Narrow view of the SDK's pay-request details. */
interface LnurlDetails {
  minSendable: number;
  maxSendable: number;
  commentAllowed: number;
  domain: string;
  address?: string;
}

/**
 * Maps one parsed SDK input to a {@link WalletTarget}.
 *
 * @param parsed - SDK `parse` result.
 * @returns The target, or `null` when this input is not one the app pays.
 */
function targetFromParsed(parsed: ParsedInput): WalletTarget | null {
  switch (parsed.type) {
    case 'bolt11Invoice': {
      const bolt11 = parsed as Extract<ParsedInput, { type: 'bolt11Invoice' }>;
      if (bolt11.amountMsat !== undefined && bolt11.amountMsat < 1000) {
        return { type: 'unsupported' };
      }
      return {
        type: 'request',
        input: bolt11.invoice.bolt11,
        amountSats: bolt11.amountMsat === undefined ? null : Math.floor(bolt11.amountMsat / 1000),
        recipient: shorten(bolt11.invoice.bolt11),
      };
    }
    case 'sparkInvoice': {
      const invoice = parsed as Extract<ParsedInput, { type: 'sparkInvoice' }>;
      if (invoice.tokenIdentifier !== undefined) {
        return { type: 'unsupported' };
      }
      return {
        type: 'request',
        input: invoice.invoice,
        amountSats: invoice.amount === undefined ? null : Number(invoice.amount),
        recipient: shorten(invoice.invoice),
      };
    }
    case 'sparkAddress': {
      const address = (parsed as Extract<ParsedInput, { type: 'sparkAddress' }>).address;
      return { type: 'request', input: address, amountSats: null, recipient: shorten(address) };
    }
    case 'lightningAddress': {
      const address = parsed as Extract<ParsedInput, { type: 'lightningAddress' }>;
      return lnurlTarget(address.payRequest, address.address);
    }
    case 'lnurlPay': {
      const details = parsed as Extract<ParsedInput, { type: 'lnurlPay' }>;
      return lnurlTarget(details, details.address ?? details.domain);
    }
    case 'bitcoinAddress': {
      const bitcoin = parsed as Extract<ParsedInput, { type: 'bitcoinAddress' }>;
      if (bitcoin.network !== 'bitcoin') {
        return { type: 'unsupported' };
      }
      return {
        type: 'onchain',
        address: bitcoin.address,
        amountSats: null,
        recipient: shorten(bitcoin.address),
      };
    }
    case 'bip21': {
      const bip21 = parsed as Extract<ParsedInput, { type: 'bip21' }>;
      if (bip21.assetId !== undefined) {
        return { type: 'unsupported' };
      }
      const methods = bip21.paymentMethods;
      let onchain: Extract<WalletTarget, { type: 'onchain' }> | null = null;
      for (const method of methods) {
        const target = targetFromParsed(method);
        if (target === null || target.type === 'unsupported') {
          continue;
        }
        if (target.type === 'onchain') {
          onchain ??= target;
          continue;
        }
        if (
          target.type === 'request' &&
          target.amountSats === null &&
          bip21.amountSat !== undefined
        ) {
          return { ...target, amountSats: bip21.amountSat, amountFromUri: true };
        }
        return target;
      }
      if (onchain === null) {
        return null;
      }
      const uriSats = bip21.amountSat;
      return uriSats !== undefined && uriSats >= 1
        ? { ...onchain, amountSats: Math.floor(uriSats) }
        : onchain;
    }
    default:
      return null;
  }
}

/**
 * Builds an `lnurl` target from SDK pay-request details (millisat bounds).
 * Bounds that leave no whole sat (at least 1) make the receiver unsupported.
 *
 * @param details - SDK pay-request details.
 * @param recipient - Address or domain shown on the confirm screen.
 * @returns The `lnurl` target, or `unsupported` when the bounds leave no whole sat.
 */
function lnurlTarget(details: LnurlDetails, recipient: string): WalletTarget {
  const minSats = Math.max(1, Math.ceil(details.minSendable / 1000));
  const maxSats = Math.floor(details.maxSendable / 1000);
  if (minSats > maxSats) {
    return { type: 'unsupported' };
  }
  return {
    type: 'lnurl',
    request: { details },
    minSats,
    maxSats,
    commentMaxLength: details.commentAllowed,
    recipient,
  };
}

/** Narrow view of one speed of the SDK's on-chain fee quote. */
interface SpeedFeeQuote {
  userFeeSat: number;
  l1BroadcastFeeSat: number;
}

/** Narrow view of the SDK's prepared send method that the adapter reads. */
type PreparedMethod =
  | { type: 'bolt11Invoice'; lightningFeeSats: number }
  | { type: 'sparkAddress'; fee: string }
  | { type: 'sparkInvoice'; fee: string }
  | {
      type: 'bitcoinAddress';
      feeQuote: {
        expiresAt: number;
        speedFast: SpeedFeeQuote;
        speedMedium: SpeedFeeQuote;
        speedSlow: SpeedFeeQuote;
      };
    }
  | { type: string };

/**
 * Reads the SDK's on-chain fee quote. The fee of a speed is the wallet's fee
 * plus the network fee. The SDK gives the expiry in epoch seconds.
 *
 * @param method - SDK prepared payment method of type `bitcoinAddress`.
 * @returns Fees per speed and the expiry in epoch ms.
 */
function onchainQuoteOf(
  method: Extract<PreparedMethod, { type: 'bitcoinAddress' }>,
): WalletOnchainQuote {
  const quote = method.feeQuote;
  const total = (speed: SpeedFeeQuote): number => speed.userFeeSat + speed.l1BroadcastFeeSat;
  return {
    fees: {
      fast: total(quote.speedFast),
      medium: total(quote.speedMedium),
      slow: total(quote.speedSlow),
    },
    expiresAtMs: quote.expiresAt * 1000,
  };
}

/**
 * Reads the fee of a prepared send. A BOLT11 request is sent over Lightning
 * (`preferSpark: false`), so its fee is `lightningFeeSats`; the SDK's optional
 * `sparkTransferFeeSats` belongs to the Spark route, which is not used.
 *
 * @param method - SDK prepared payment method.
 * @returns Whole sats of fee.
 * @throws When the method is not one the app pays.
 */
function feeOf(method: PreparedMethod): number {
  if (method.type === 'bolt11Invoice') {
    return (method as Extract<PreparedMethod, { type: 'bolt11Invoice' }>).lightningFeeSats;
  }
  if (method.type === 'sparkAddress' || method.type === 'sparkInvoice') {
    return Number((method as { fee: string }).fee);
  }
  throw new Error('Unsupported payment method');
}

/**
 * Lazily loaded wallet SDK surface.
 */
export interface WalletSdk {
  /**
   * Opens a wallet from a mnemonic and API key.
   *
   * @param mnemonic - BIP-39 recovery phrase.
   * @param apiKey - Breez API key.
   * @param lnurlDomain - Host that serves the wallet's address (the app's own host).
   * @returns A live connection.
   */
  connect(mnemonic: string, apiKey: string, lnurlDomain: string): Promise<WalletConnection>;
  /**
   * Identity public key of a set of words, worked out offline: no connect and
   * no network.
   *
   * @param mnemonic - BIP-39 recovery phrase.
   * @returns The identity public key, lower-case hex.
   * @throws When the words are not a valid phrase.
   */
  identityPubkey(mnemonic: string): Promise<string>;
  /**
   * Signs the address lookup of a set of words offline, as the SDK signs its
   * own lookup: the `recover` message for this wallet on `domain`, DER encoded.
   * The SDK's `signMessage` refuses that message, so the SDK's own external
   * signer of the same words signs it.
   *
   * @param mnemonic - BIP-39 recovery phrase.
   * @param domain - Host the address lives on (the app's own host).
   * @param timestampSecs - Unix time in seconds.
   * @returns The identity public key and the DER signature, both lower-case hex.
   * @throws When the words are not a valid phrase.
   */
  signAddressLookup(
    mnemonic: string,
    domain: string,
    timestampSecs: number,
  ): Promise<{ pubkey: string; signature: string }>;
}

/** The SDK's external signer of one set of words, for its wallet's identity key. */
type SparkSigner = ReturnType<SdkModule['defaultExternalSigners']>['sparkSigner'];

/**
 * Lower-case hex of bytes.
 *
 * @param bytes - Byte values.
 * @returns The hex text.
 */
function hexOf(bytes: readonly number[]): string {
  return bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Runs `work` with the SDK's external signer of a set of words on mainnet, and
 * frees the signer's memory afterwards.
 *
 * @param sdk - The initialised SDK module.
 * @param mnemonic - BIP-39 recovery phrase.
 * @param work - What to do with the signer.
 * @returns What `work` resolves to.
 * @throws When the words are not a valid phrase, or what `work` throws.
 */
async function withSparkSigner<T>(
  sdk: SdkModule,
  mnemonic: string,
  work: (signer: SparkSigner) => Promise<T>,
): Promise<T> {
  const signers = sdk.defaultExternalSigners(mnemonic, null, 'mainnet');
  const signer = signers.sparkSigner;
  try {
    return await work(signer);
  } finally {
    signer.free();
    signers.free();
  }
}

/**
 * Downloads and initialises the Breez Spark SDK once per page, and returns a
 * narrow {@link WalletSdk} wrapper. The only module that names the package.
 * Calls while the download runs share it. A download that breaks is tried
 * again quietly, at most two more times, and waits while the browser is
 * offline. After a failed download or initialisation the next call starts it
 * again in the same page, so no page reload is needed.
 *
 * @returns A {@link WalletSdk} whose `connect` opens a mainnet wallet and whose
 * `getInfo` can wait for synchronized state, and whose `identityPubkey` and
 * `signAddressLookup` work from words offline.
 * @throws When the SDK module cannot be imported or its initialisation fails,
 *   after the quiet retries of a broken download.
 */
export async function loadWalletSdk(): Promise<WalletSdk> {
  const sdk = await sharedSdkStart();
  return {
    async connect(
      mnemonic: string,
      apiKey: string,
      lnurlDomain: string,
    ): Promise<WalletConnection> {
      const config = sdk.defaultConfig('mainnet');
      config.apiKey = apiKey;
      config.lnurlDomain = lnurlDomain;
      const handle = await sdk.connect({
        config,
        seed: { type: 'mnemonic', mnemonic },
        storageDir: WALLET_STORAGE_DIR,
      });
      return {
        async getInfo(options?: { ensureSynced?: boolean }): Promise<WalletInfo> {
          const request = options?.ensureSynced === true ? { ensureSynced: true } : {};
          const info = await handle.getInfo(request);
          return {
            balanceSats: info.balanceSats,
            identityPubkey: info.identityPubkey,
          };
        },
        async getUserSettings(): Promise<{
          sparkPrivateModeEnabled: boolean;
          sparkMasterIdentityPublicKey: string | null;
        }> {
          const settings = await handle.getUserSettings();
          return {
            sparkPrivateModeEnabled: settings.sparkPrivateModeEnabled,
            sparkMasterIdentityPublicKey: settings.sparkMasterIdentityPublicKey ?? null,
          };
        },
        async updateUserSettings(settings: {
          sparkPrivateModeEnabled?: true;
          sparkMasterIdentityPublicKey?: { type: 'set'; publicKey: string };
        }): Promise<void> {
          await handle.updateUserSettings(settings);
        },
        async addEventListener(onEvent: (event: WalletSdkEvent) => void): Promise<string> {
          return handle.addEventListener({
            onEvent: (event) => {
              // Token amounts are not satoshis; like the Bitcoin-only list, their payment is left out.
              onEvent(
                'payment' in event && event.payment.method !== 'token'
                  ? { type: event.type, payment: toWalletPayment(event.payment) }
                  : { type: event.type },
              );
            },
          });
        },
        async registerAddress(username: string): Promise<void> {
          await handle.registerLightningAddress({ username });
        },
        async listPayments(page: WalletPaymentPage): Promise<WalletPayment[]> {
          const response = await handle.listPayments({
            offset: page.offset,
            limit: page.limit,
            sortAscending: false,
            assetFilter: { type: 'bitcoin' },
          });
          return response.payments.map(toWalletPayment);
        },
        async getPayment(id: string): Promise<WalletPayment> {
          const response = await handle.getPayment({ paymentId: id });
          // Token amounts are not satoshis; like the Bitcoin-only list, they are not shown.
          if (response.payment.method === 'token') {
            throw new Error('wallet-payment-not-bitcoin');
          }
          return toWalletPayment(response.payment);
        },
        async listReportPayments(page: WalletPaymentPage): Promise<WalletReportPayment[]> {
          const response = await handle.listPayments({
            offset: page.offset,
            limit: page.limit,
            sortAscending: false,
            assetFilter: { type: 'bitcoin' },
          });
          return response.payments.map(toWalletReportPayment);
        },
        async parse(input: string): Promise<WalletTarget> {
          const parsed = (await handle.parse(input)) as ParsedInput;
          return targetFromParsed(parsed) ?? { type: 'unsupported' };
        },
        async prepare(request: WalletPayRequest): Promise<WalletPreparedPayment> {
          if (request.type === 'lnurl') {
            const prepared = await handle.prepareLnurlPay({
              amount: BigInt(request.amountSats),
              payRequest: request.request.details as Parameters<
                typeof handle.prepareLnurlPay
              >[0]['payRequest'],
              ...(request.comment === undefined ? {} : { comment: request.comment }),
            });
            return {
              amountSats: prepared.amountSats,
              feeSats: prepared.feeSats,
              async send(): Promise<void> {
                await handle.lnurlPay({ prepareResponse: prepared });
              },
            };
          }
          const prepared = await handle.prepareSendPayment({
            paymentRequest: { type: 'input', input: request.input },
            ...(request.amountSats === undefined ? {} : { amount: BigInt(request.amountSats) }),
          });
          const methodToken = (prepared.paymentMethod as { tokenIdentifier?: string })
            .tokenIdentifier;
          if (prepared.tokenIdentifier !== undefined || methodToken !== undefined) {
            throw new Error('Unsupported payment method');
          }
          const method = prepared.paymentMethod as PreparedMethod;
          if (method.type === 'bitcoinAddress') {
            const onchain = onchainQuoteOf(
              method as Extract<PreparedMethod, { type: 'bitcoinAddress' }>,
            );
            return {
              amountSats: Number(prepared.amount),
              feeSats: onchain.fees.medium,
              onchain,
              async send(speed: OnchainSpeed = 'medium'): Promise<void> {
                await handle.sendPayment({
                  prepareResponse: prepared,
                  options: { type: 'bitcoinAddress', confirmationSpeed: speed },
                });
              },
            };
          }
          const feeSats = feeOf(method);
          return {
            amountSats: Number(prepared.amount),
            feeSats,
            async send(): Promise<void> {
              const key =
                request.transferId === undefined ? {} : { idempotencyKey: request.transferId };
              await handle.sendPayment(
                prepared.paymentMethod.type === 'bolt11Invoice'
                  ? {
                      prepareResponse: prepared,
                      options: { type: 'bolt11Invoice', preferSpark: false },
                      ...key,
                    }
                  : { prepareResponse: prepared, ...key },
              );
            },
          };
        },
        async signMessage(message: string): Promise<{ pubkey: string; signature: string }> {
          const signed = await handle.signMessage({ message, compact: true });
          return { pubkey: signed.pubkey, signature: signed.signature };
        },
        async hasAddress(): Promise<boolean> {
          return (await handle.getLightningAddress()) !== undefined;
        },
        async authorizeAddressTransfer(transfereePubkey: string): Promise<WalletAddressTransfer> {
          return {
            authorization: await handle.authorizeLightningAddressTransfer({ transfereePubkey }),
          };
        },
        async claimAddressTransfer(transfer: WalletAddressTransfer): Promise<void> {
          await handle.claimLightningAddressTransfer({
            authorization: transfer.authorization as Parameters<
              typeof handle.claimLightningAddressTransfer
            >[0]['authorization'],
          });
        },
        async receiveSparkAddress(): Promise<string> {
          const response = await handle.receivePayment({ paymentMethod: { type: 'sparkAddress' } });
          return response.paymentRequest;
        },
        async receiveLightningInvoice(description: string): Promise<WalletInvoice> {
          const response = await handle.receivePayment({
            paymentMethod: { type: 'bolt11Invoice', description },
          });
          const parsed = (await handle.parse(response.paymentRequest)) as ParsedInput;
          if (parsed.type !== 'bolt11Invoice') {
            throw new Error('Not a Lightning invoice');
          }
          const bolt11 = parsed as Extract<ParsedInput, { type: 'bolt11Invoice' }>;
          return {
            invoice: response.paymentRequest,
            createdAtMs: bolt11.timestamp * 1000,
            expiresAtMs: (bolt11.timestamp + bolt11.expiry) * 1000,
          };
        },
        async receiveBitcoinAddress(): Promise<string> {
          const response = await handle.receivePayment({
            paymentMethod: { type: 'bitcoinAddress' },
          });
          return response.paymentRequest;
        },
        async listUnclaimedDeposits(): Promise<WalletDeposit[]> {
          const response = await handle.listUnclaimedDeposits({});
          return response.deposits.map((deposit) => ({
            txid: deposit.txid,
            vout: deposit.vout,
            amountSats: deposit.amountSats,
            done:
              deposit.instantClaimStatus?.type === 'claimed' ||
              deposit.instantClaimStatus?.type === 'submitted' ||
              deposit.refundTxId !== undefined,
            maxClaimFeeSats:
              deposit.maxClaimFee?.type === 'fixed' ? deposit.maxClaimFee.amount : null,
          }));
        },
        async claimDeposit(
          deposit: { txid: string; vout: number },
          maxFeeSats: number,
        ): Promise<void> {
          await handle.claimDeposit({
            txid: deposit.txid,
            vout: deposit.vout,
            maxFee: { type: 'fixed', amount: maxFeeSats },
          });
        },
        async sendToSparkAddress(
          address: string,
          amountSats: number,
          idempotencyKey: string,
        ): Promise<void> {
          const prepared = await handle.prepareSendPayment({
            paymentRequest: { type: 'input', input: address },
            amount: BigInt(amountSats),
          });
          if (prepared.paymentMethod.type !== 'sparkAddress') {
            throw new Error('Not a Spark address');
          }
          await handle.sendPayment({ prepareResponse: prepared, idempotencyKey });
        },
        async disconnect(): Promise<void> {
          await handle.disconnect();
        },
      };
    },
    async identityPubkey(mnemonic: string): Promise<string> {
      return withSparkSigner(sdk, mnemonic, async (signer) =>
        hexOf((await signer.getIdentityPublicKey()).bytes),
      );
    },
    async signAddressLookup(
      mnemonic: string,
      domain: string,
      timestampSecs: number,
    ): Promise<{ pubkey: string; signature: string }> {
      return withSparkSigner(sdk, mnemonic, async (signer) => {
        const pubkey = hexOf((await signer.getIdentityPublicKey()).bytes);
        const message = lnurlRecoverMessage(domain, pubkey, timestampSecs);
        const signed = await signer.signMessage(new TextEncoder().encode(message));
        return { pubkey, signature: derSignatureHex(Uint8Array.from(signed.bytes)) };
      });
    },
  };
}

import { captureMessage } from '@sentry/nextjs';
import { getBreezApiKey, getE2eNow } from '@/lib/config';
import { logInteraction, type InteractionProps } from '@/lib/interaction-log';
import { traceWallet, type WalletSpanAttributes } from '@/lib/sentry';
import { peekSessionPhrase, SESSION_PHRASE_EVENT } from '@/lib/tab-phrase';
import { errorCause, type ErrorCause } from '@/lib/wallet/error-cause';
import type { PaymentFailure, PayMethod, PayReason, PayStage } from '@/lib/wallet/payment-failure';
import {
  loadWalletSdk,
  type OnchainSpeed,
  type WalletConnection,
  type WalletInvoice,
  type WalletDeposit,
  type WalletPayment,
  type WalletPaymentPage,
  type WalletPayRequest,
  type WalletReportPayment,
  type WalletSdk,
  type WalletSdkEvent,
  type WalletTarget,
} from '@/lib/wallet/wallet-sdk';
import { useAuthStore } from '@/stores/auth-store';
import { useWalletStore } from '@/stores/wallet-store';
import { visualPin } from '@/lib/visual-pin';

/**
 * Loads a {@link WalletSdk}. Injected in tests; defaults to {@link loadWalletSdk}.
 */
export type WalletSdkLoader = () => Promise<WalletSdk>;

/** Current SDK connection, or `null` when disconnected. */
let connection: WalletConnection | null = null;

/** Monotonic run counter; latest connect/disconnect wins. */
let runCounter = 0;

/** Monotonic balance-read counter; only the latest read may write the store. */
let balanceReadCounter = 0;

/**
 * Maximum wait for the connection once the wallet code is loaded; downloading
 * the wallet code is not part of it. A wallet that is connected by then may go
 * on with its first sync ({@link WALLET_SYNC_STALL_MS}); without a kept balance
 * the store then shows `syncing`. Callers that wait for an open wallet wait at
 * most this long too.
 */
export const WALLET_CONNECT_TIMEOUT_MS = 30_000;

/**
 * Loaders that have loaded the wallet code in this page. A connect with one
 * of them does not show the download state, because the code is already there.
 */
const loadedLoaders = new WeakSet<WalletSdkLoader>();

/** Counter value of the read that last wrote the store balance. */
let writtenReadCounter = 0;

/**
 * Safety net for a wallet that {@link awaitsSync | awaits its sync} after the
 * first synchronized read answered without `synced`: how long the balance read
 * after that event may take. While the kept balance shows, also how long the
 * event may still take once the sync started at that answer has ended without
 * it: longer than the SDK's own pause between two syncs, so its next one can
 * still bring the event. Then the open fails and the automatic retries
 * reconnect.
 */
export const WALLET_RESYNC_WAIT_MS = 90_000;

/**
 * How long a connected wallet may take for its first sync, with or without a
 * kept balance to show. Far longer than claiming many pending transfers takes,
 * so it ends only a sync that hangs; transfers claimed until then stay claimed.
 */
export const WALLET_SYNC_STALL_MS = 300_000;

/** Nominal pause before the first automatic retry after a failed open. */
export const WALLET_RETRY_BASE_MS = 2_000;

/** Longest nominal pause between two automatic retries. */
export const WALLET_RETRY_CAP_MS = 60_000;

/**
 * Share of the nominal pause that jitter may take away: each pause is the
 * nominal one times a random factor between `1 - WALLET_RETRY_JITTER` and 1,
 * so tabs that failed together do not retry together and no pause exceeds
 * {@link WALLET_RETRY_CAP_MS}.
 */
export const WALLET_RETRY_JITTER = 0.2;

/**
 * Longest wait for the failed connection to finish disconnecting before the
 * pause of the next retry starts anyway, so a disconnect that never settles
 * cannot hold the retries back.
 */
export const WALLET_RETRY_DISCONNECT_WAIT_MS = 5_000;

/**
 * Automatic retries after the wallet failed, from the first failure until the
 * wallet is ready, the member presses **Try again**, or the wallet is
 * disconnected. There is no attempt limit.
 */
interface RetryCycle {
  /** Failures since the cycle started or since a trigger reset the backoff. */
  failures: number;
  /**
   * Timer of the next retry, or, while the failed connection is closing, of
   * the end of the wait for it; `null` while a retry runs or the cycle waits
   * for a trigger.
   */
  timer: ReturnType<typeof setTimeout> | null;
  /** True while a retry's connect attempt is running. */
  attempting: boolean;
  /**
   * The disconnect of the failed connection, from the failure until it has
   * finished or {@link WALLET_RETRY_DISCONNECT_WAIT_MS} have passed; `null`
   * otherwise. No retry is planned or started meanwhile.
   */
  closing: Promise<void> | null;
}

/** The retry cycle in progress, or `null`. */
let retryCycle: RetryCycle | null = null;

/** Loader of the last connect call, which the automatic retries use; `null` before the first call. */
let retryLoadSdk: WalletSdkLoader | null = null;

/**
 * True once a failed open was reported, until the wallet is ready again or is
 * disconnected. While it is set, later failures are not reported.
 */
let openFailureReported = false;

/**
 * One open of the wallet over all its attempts: from the first attempt, through
 * the automatic retries, until the wallet is ready, a new {@link connectWallet}
 * call starts over, or the retries end.
 */
interface WalletOpen {
  /** `Date.now()` when its first attempt started. */
  startedAt: number;
  /** Attempts started so far. */
  attempts: number;
  /** Whether the page was hidden at any time since the first attempt started. */
  hidden: boolean;
  /** Stops watching whether the page is hidden. */
  stop: () => void;
}

/** The open in progress, or `null`. */
let walletOpen: WalletOpen | null = null;

/** One attempt of a {@link WalletOpen} and when its steps finished (`Date.now()`). */
interface OpenAttempt {
  /** Run number of this attempt. */
  run: number;
  /** The open this attempt belongs to. */
  open: WalletOpen;
  /** The {@link KeptWallet} record when it started, before its own sync replaces it. */
  kept: KeptWallet | null;
  /** When it started. */
  startedAt: number;
  /** When the wallet code was loaded; its start until then. */
  loadedAt: number;
  /** When it was connected, or `null` before that. */
  connectedAt: number | null;
  /** When the kept balance showed, or `null` when it did not. */
  keptAt: number | null;
  /** Reads the known payments of its connection, once however often called; `null` before it is connected. */
  rememberKnown: (() => void) | null;
}

/**
 * The latest attempt that has not reached ready. A synced refresh of the same
 * run that fails while the wallet has not been ready reports the failure for
 * it, at `first_sync`, also when the open's own first read was already
 * overtaken or the listener is still being added. A failure, a newer open, or
 * a disconnect moves the run on, so a stale entry never matches; ready clears
 * it.
 */
let openInProgress: OpenAttempt | null = null;

/**
 * How long a ready wallet's `wallet_opened` event waits for the payment list
 * before it goes out without a count, so an open whose list is never read is
 * still reported.
 */
export const WALLET_OPENED_REPORT_WAIT_MS = 30_000;

/** What the payment list read after an open says for `wallet_opened`. */
interface OpenedList {
  /** Creation times (epoch ms) of the listed received, completed payments; `null` when it was not read. */
  receivedAtMs: number[] | null;
  /** Whether the list was full, so older payments may be missing. */
  full: boolean;
}

/** The payment list of the current connection, or `null` until it was read or given up. */
let openedList: OpenedList | null = null;

/**
 * The `wallet_opened` event of the current connection while it waits for
 * {@link openedList}, or `null`. Dropping the connection drops it.
 */
let openedReport: {
  /** The props known when the wallet became ready. */
  props: InteractionProps;
  /** The last finished sync before this open (epoch ms), or `null` when not known. */
  lastSyncAtMs: number | null;
  /** The session the wallet became ready under. */
  session: string | null;
  /** Until when (epoch ms) a list counts, also when a throttled timer runs late. */
  deadlineAt: number;
  /** Ends the wait after {@link WALLET_OPENED_REPORT_WAIT_MS}. */
  timer: ReturnType<typeof setTimeout>;
} | null = null;

/**
 * Run whose connection reported `synced`. A balance read after that is the
 * result of a finished sync, so it may be recorded as kept.
 */
let syncedRun: number | null = null;

/** The balance refresh the latest `synced` event started. Never rejects. */
let syncedRefresh: Promise<void> = Promise.resolve();

/** When {@link syncedRun} last reported `synced` (epoch ms). */
let syncedAtMs = 0;

/**
 * True while the kept balance or the `syncing` state is shown and the
 * connection of `run` has not reported `synced`. The SDK answers an
 * `ensureSynced` read also after a sync that failed, with the balance it kept,
 * which holds only a part while a first sync still claims transfers; while this
 * is true such an answer is not a synced one. The open then starts a sync at
 * once and waits for its `synced`, within its limits.
 *
 * @param run - Run number that owns the connection.
 * @returns Whether a balance read of this run must not count as synced.
 */
function awaitsSync(run: number): boolean {
  const { keptBalanceSats, syncing } = useWalletStore.getState();
  return syncedRun !== run && (keptBalanceSats !== null || syncing);
}

/**
 * True from the start of the open of `run` until the wallet is ready, the open
 * failed, or another run replaced it.
 *
 * @param run - Run number of the open.
 * @returns Whether that open is still in progress.
 */
function isOpening(run: number): boolean {
  return run === runCounter && openInProgress?.run === run;
}

/** `localStorage` key of the {@link KeptWallet} record. */
const KEPT_WALLET_KEY = '21gifts.wallet-kept';

/**
 * Which wallet last finished a sync in this browser. The SDK answers a plain
 * balance read with 0 both for a kept balance of 0 and when it holds nothing
 * yet, and holds a part of the balance while a first sync still claims
 * transfers; this record tells these apart. It holds no amount.
 */
interface KeptWallet {
  /** Identity public key of that wallet. */
  identityPubkey: string;
  /** Whether its balance was 0. */
  zero: boolean;
  /** When that sync finished (epoch ms). Absent in a record written before this field existed. */
  syncedAtMs?: number;
}

/**
 * Reads the {@link KeptWallet} record.
 *
 * @returns The record, or `null` when there is none, it is not readable, or storage throws.
 */
function loadKeptWallet(): KeptWallet | null {
  try {
    const raw = window.localStorage.getItem(KEPT_WALLET_KEY);
    const value = JSON.parse(raw ?? 'null') as Partial<KeptWallet> | null;
    return typeof value?.identityPubkey === 'string' && typeof value.zero === 'boolean'
      ? {
          identityPubkey: value.identityPubkey,
          zero: value.zero,
          ...(typeof value.syncedAtMs === 'number' ? { syncedAtMs: value.syncedAtMs } : {}),
        }
      : null;
  } catch {
    return null;
  }
}

/**
 * Writes the {@link KeptWallet} record, replacing the one of another wallet.
 * A no-op when storage throws: the next open then waits for its sync.
 *
 * @param kept - The wallet whose sync finished.
 */
function saveKeptWallet(kept: KeptWallet): void {
  try {
    window.localStorage.setItem(KEPT_WALLET_KEY, JSON.stringify(kept));
  } catch {
    // Not kept; see above.
  }
}

/** A compressed secp256k1 public key in lower-case hex. */
const VIEWER_PUBLIC_KEY = /^[0-9a-f]{66}$/;

/** Serialized settings work across every SDK connection. */
let walletSettingsChain: Promise<void> = Promise.resolve();

/** Fixed step names safe to attach to a wallet-settings error report. */
type WalletSettingsStage = 'read' | 'private_mode' | 'viewer';

/** Result of one settings SDK call, or an indication that its handle was dropped. */
type WalletSettingsCallResult<T> =
  | { current: true; ok: true; value: T }
  | { current: true; ok: false; error: unknown }
  | { current: false };

/** Sentinel returned when it is time to check whether a settings handle was dropped. */
const WALLET_SETTINGS_CONNECTION_CHECK = Symbol('wallet settings connection check');

/**
 * Waits for one settings SDK call only while its exact connection remains
 * current. The periodic check bounds how long a call that never settles can
 * hold the shared settings chain after the handle is dropped. Both outcomes
 * of the SDK promise are handled at once, so a rejection after abandonment is
 * swallowed. A successful abandoned call queues a silent full settings pass
 * for the replacement connection, because the stale call may have changed
 * shared wallet settings after that connection configured them.
 *
 * @param conn - Connection that owns the call.
 * @param call - Settings SDK operation to start once.
 * @returns The operation result, or `current: false` after the handle drops.
 */
async function callWalletSettings<T>(
  conn: WalletConnection,
  call: () => Promise<T>,
): Promise<WalletSettingsCallResult<T>> {
  if (connection !== conn) {
    return { current: false };
  }
  let sdkCall: Promise<T>;
  try {
    sdkCall = call();
  } catch (error: unknown) {
    return { current: true, ok: false, error };
  }
  const settled: Promise<WalletSettingsCallResult<T>> = sdkCall.then(
    (value) => ({ current: true, ok: true, value }),
    (error: unknown) => ({ current: true, ok: false, error }),
  );
  while (connection === conn) {
    let check!: ReturnType<typeof setTimeout>;
    const result = await Promise.race([
      settled,
      new Promise<typeof WALLET_SETTINGS_CONNECTION_CHECK>((resolve) => {
        check = setTimeout(
          () => resolve(WALLET_SETTINGS_CONNECTION_CHECK),
          WALLET_RETRY_DISCONNECT_WAIT_MS,
        );
      }),
    ]);
    clearTimeout(check);
    if (result !== WALLET_SETTINGS_CONNECTION_CHECK) {
      return result;
    }
  }
  void settled.then((result) => {
    const currentConnection = connection;
    if (result.current && result.ok && currentConnection !== null && currentConnection !== conn) {
      configureWalletSettingsOnce(currentConnection, true, false);
    }
  });
  return { current: false };
}

/**
 * Reports a settings failure without the viewer key, wallet identity, address,
 * SDK error text, or thrown value.
 *
 * @param stage - Fixed settings operation that failed.
 * @param failed - Rejection narrowed to the existing safe cause codes.
 */
function reportWalletSettingsFailure(stage: WalletSettingsStage, failed: unknown): void {
  const { errorName, errorCode, causeKind } = errorCause(failed);
  captureMessage('Wallet settings not updated', {
    level: 'error',
    fingerprint: ['wallet-settings-failed', stage],
    tags: {
      wallet_settings_stage: stage,
      wallet_settings_error: errorName,
      wallet_settings_error_code: errorCode ?? 'none',
      wallet_settings_cause: causeKind,
    },
    extra: { stage, errorName, errorCode, causeKind },
  });
}

/**
 * Configures one settings run. A new-connection run and the silent repair
 * enable private mode only when it is off; a later viewer-key-change run
 * writes only the viewer key. Each setting changes only in the safe direction:
 * private mode is never disabled and a viewer is never unset or replaced from
 * an invalid value. The current account key is read immediately before the
 * viewer comparison and update.
 *
 * A failed operation is reported only when that call failed while the run
 * still owned the current connection and the run is not the silent repair.
 * The failure of a call that was abandoned is not reported. A failure
 * recorded before a later call in the same run is abandoned is still
 * reported. The silent repair reports neither its read nor its update.
 *
 * @param conn - Current wallet handle.
 * @param configurePrivateMode - Whether this run also enforces private mode.
 * @param reportFailures - Whether eligible failures from this run are reported.
 */
async function configureWalletSettings(
  conn: WalletConnection,
  configurePrivateMode: boolean,
  reportFailures: boolean,
): Promise<void> {
  const readResult = await callWalletSettings(conn, () => conn.getUserSettings());
  if (!readResult.current || connection !== conn) {
    return;
  }
  if (!readResult.ok) {
    if (reportFailures) {
      reportWalletSettingsFailure('read', readResult.error);
    }
    return;
  }
  const settings = readResult.value;

  let firstFailure: { stage: WalletSettingsStage; error: unknown } | null = null;
  if (configurePrivateMode && !settings.sparkPrivateModeEnabled) {
    const privateModeResult = await callWalletSettings(conn, () =>
      conn.updateUserSettings({ sparkPrivateModeEnabled: true }),
    );
    if (!privateModeResult.current || connection !== conn) {
      return;
    }
    if (!privateModeResult.ok) {
      firstFailure = { stage: 'private_mode', error: privateModeResult.error };
    }
  }
  const viewerPublicKey = useAuthStore.getState().account?.walletViewerPublicKey;
  if (
    typeof viewerPublicKey === 'string' &&
    VIEWER_PUBLIC_KEY.test(viewerPublicKey) &&
    settings.sparkMasterIdentityPublicKey !== viewerPublicKey
  ) {
    const viewerResult = await callWalletSettings(conn, () =>
      conn.updateUserSettings({
        sparkMasterIdentityPublicKey: { type: 'set', publicKey: viewerPublicKey },
      }),
    );
    if (!viewerResult.current || connection !== conn) {
      if (reportFailures && firstFailure !== null) {
        reportWalletSettingsFailure(firstFailure.stage, firstFailure.error);
      }
      return;
    }
    if (!viewerResult.ok) {
      firstFailure ??= { stage: 'viewer', error: viewerResult.error };
    }
  }
  if (reportFailures && firstFailure !== null) {
    reportWalletSettingsFailure(firstFailure.stage, firstFailure.error);
  }
}

/**
 * Queues settings work after every earlier run, including runs for replaced
 * connections. Each run reads the current account key and SDK setting only
 * when its turn starts.
 */
function configureWalletSettingsOnce(
  conn: WalletConnection,
  configurePrivateMode: boolean,
  reportFailures = true,
): void {
  walletSettingsChain = walletSettingsChain.then(() =>
    configureWalletSettings(conn, configurePrivateMode, reportFailures),
  );
}

useAuthStore.subscribe((state, previous) => {
  const viewerPublicKey = state.account?.walletViewerPublicKey;
  const conn = connection;
  if (viewerPublicKey === previous.account?.walletViewerPublicKey || conn === null) {
    return;
  }
  configureWalletSettingsOnce(conn, false);
});

/**
 * Balance reads (`getInfo`) of the current connection still running, a payment's until it wrote
 * its balance, so an announcement can wait for the newest balance. Cleared when the connection
 * drops.
 */
const readsInFlight = new Set<Promise<unknown>>();

/**
 * Keeps a running balance read in {@link readsInFlight} until it settles.
 *
 * @param read - The `getInfo` promise, or one that also covers writing its balance.
 * @returns The same promise.
 */
function trackRead<T>(read: Promise<T>): Promise<T> {
  readsInFlight.add(read);
  const settled = (): void => {
    readsInFlight.delete(read);
  };
  read.then(settled, settled);
  return read;
}

/** How many of the newest payments count as known when a wallet connects. */
const KNOWN_PAYMENTS_LIMIT = 100;

/**
 * Ids of the received payments that were already completed when the current
 * connection opened, plus every payment announced since. `null` until that
 * first list was read: payment events before it are not announced.
 */
let knownPaymentIds: Set<string> | null = null;

/**
 * Creation time (epoch ms) of the oldest payment in a known list that was cut
 * at {@link KNOWN_PAYMENTS_LIMIT}, else 0. A payment not newer than it existed
 * before and only did not fit in the list, so it is not announced as new.
 */
let knownSinceMs = 0;

/** Listeners told about each newly received payment. */
const incomingListeners = new Set<(payment: WalletPayment) => void>();

/**
 * Listeners told about each newly received payment at once, before the balance is read again, with
 * `listedAtMs`: `null` for a live report, or the time (epoch ms) from which the payment is only
 * known to exist when it comes from a list (see {@link onPaymentReceived}).
 */
const receivedListeners = new Set<(payment: WalletPayment, listedAtMs: number | null) => void>();

/** Listeners told when the SDK reports new or unclaimed on-chain deposits. */
const depositListeners = new Set<() => void>();

/**
 * Received payments that completed while the known payments of the current
 * connection were still being read; announced once that list is in, unless
 * it holds them.
 */
let heldPayments: WalletPayment[] = [];

/**
 * The received payments the {@link onPaymentReceived} listeners heard, by id
 * in the order told, with the phrase they belong to: whichever way a payment
 * is reported or listed, and across reconnects, they hear it once, and a
 * listener that subscribes later hears them all first. Another phrase starts
 * it over. A sign-out forgets them only when it is still the latest run.
 */
let toldReceived: {
  mnemonic: string;
  /** Each payment with the time it was known to exist: its list read's start, or when it was reported. */
  payments: Map<string, { payment: WalletPayment; knownAtMs: number }>;
} | null = null;

/**
 * Tells every {@link onPaymentReceived} listener about `payment`, unless they
 * already heard it for this phrase.
 *
 * @param mnemonic - Phrase of the connection that reports it.
 * @param payment - The received, completed payment.
 * @param listedAtMs - When the payment list that holds it started to be read (epoch ms), or `null`
 *   for a live report.
 */
function tellReceived(
  mnemonic: string,
  payment: WalletPayment,
  listedAtMs: number | null = null,
): void {
  if (toldReceived === null || toldReceived.mnemonic !== mnemonic) {
    toldReceived = { mnemonic, payments: new Map() };
  }
  if (toldReceived.payments.has(payment.id)) {
    return;
  }
  toldReceived.payments.set(payment.id, { payment, knownAtMs: listedAtMs ?? Date.now() });
  for (const listener of receivedListeners) {
    listener(payment, listedAtMs);
  }
}

/**
 * Host the app is served from. The wallet's address lives on this host, and
 * the app forwards the wallet's address calls to the api. It is the domain
 * every wallet of this app connects and signs with.
 *
 * @returns `window.location.host`.
 */
export function appHost(): string {
  return window.location.host;
}

/**
 * Advances the run counter so in-flight work from an older run is ignored.
 *
 * @returns The new run number.
 */
function bumpRun(): number {
  runCounter += 1;
  return runCounter;
}

/**
 * Pause before the retry that follows the given number of failures: the base
 * doubled per failure, capped, minus the jitter.
 *
 * @param failures - Failures so far in this backoff run.
 * @returns The pause in milliseconds.
 */
function retryDelayMs(failures: number): number {
  const nominal = Math.min(WALLET_RETRY_CAP_MS, WALLET_RETRY_BASE_MS * 2 ** failures);
  return Math.round(nominal * (1 - WALLET_RETRY_JITTER * Math.random()));
}

/**
 * Writes whether an automatic retry is on its way to the store: a cycle is in
 * progress.
 */
function syncRetrying(): void {
  const retrying = retryCycle !== null;
  if (useWalletStore.getState().retrying !== retrying) {
    useWalletStore.getState().setRetrying(retrying);
  }
}

/**
 * Milliseconds between two `Date.now()` values, never negative: the clock may
 * have been set back in between.
 *
 * @param from - The earlier time.
 * @param to - The later time.
 * @returns The duration.
 */
function msBetween(from: number, to: number): number {
  return Math.max(0, to - from);
}

/**
 * Starts a new {@link WalletOpen} that notes when the page is hidden.
 *
 * @returns The open, without an attempt yet.
 */
function startOpen(): WalletOpen {
  const noteHidden = (): void => {
    if (document.visibilityState === 'hidden') {
      open.hidden = true;
    }
  };
  const open: WalletOpen = {
    startedAt: Date.now(),
    attempts: 0,
    hidden: false,
    stop: () => {
      document.removeEventListener('visibilitychange', noteHidden);
    },
  };
  noteHidden();
  document.addEventListener('visibilitychange', noteHidden);
  return open;
}

/**
 * Ends the {@link WalletOpen} in progress and its retry cycle: clears the
 * timer and removes the listeners. A retry attempt that is still running is
 * not stopped here; the run counter does that.
 */
function endRetryCycle(): void {
  walletOpen?.stop();
  walletOpen = null;
  const cycle = retryCycle;
  if (cycle === null) {
    return;
  }
  if (cycle.timer !== null) {
    clearTimeout(cycle.timer);
  }
  retryCycle = null;
  window.removeEventListener('online', onRetryTrigger);
  document.removeEventListener('visibilitychange', onRetryTrigger);
  syncRetrying();
}

/**
 * Starts the timer of the next retry and counts the failure that led to it.
 *
 * @param cycle - The cycle in progress.
 */
function armRetry(cycle: RetryCycle): void {
  const delay = retryDelayMs(cycle.failures);
  cycle.failures += 1;
  cycle.attempting = false;
  cycle.timer = setTimeout(runRetry, delay);
  syncRetrying();
}

/**
 * Plans the next automatic retry after the wallet failed, starting a cycle
 * when none is in progress. The cycle exists at once (the store shows
 * `retrying`), but the pause before the retry only starts once the failed
 * connection has finished disconnecting, or after
 * {@link WALLET_RETRY_DISCONNECT_WAIT_MS} when it has not by then; until then
 * no trigger starts a retry either, so the next connection does not open
 * beside one that is still closing, and a disconnect that never settles
 * cannot hold the retries back. Without a key or a tab phrase there is
 * nothing to retry and a cycle in progress ends.
 *
 * @param dropped - Settles when the failed connection has finished disconnecting.
 */
function scheduleRetry(dropped: Promise<void>): void {
  if (getBreezApiKey() === null || peekSessionPhrase() === null) {
    endRetryCycle();
    return;
  }
  if (retryCycle === null) {
    retryCycle = { failures: 0, timer: null, attempting: false, closing: null };
    window.addEventListener('online', onRetryTrigger);
    document.addEventListener('visibilitychange', onRetryTrigger);
  }
  const cycle = retryCycle;
  cycle.attempting = false;
  cycle.closing = dropped;
  const startPause = (): void => {
    // Ended or replaced meanwhile (sign-out, Try again, a ready wallet), or
    // this wait is already over: nothing to plan.
    if (retryCycle !== cycle || cycle.closing !== dropped) {
      return;
    }
    clearTimeout(wait);
    cycle.closing = null;
    armRetry(cycle);
  };
  const wait = setTimeout(startPause, WALLET_RETRY_DISCONNECT_WAIT_MS);
  cycle.timer = wait;
  syncRetrying();
  void dropped.then(startPause);
}

/**
 * True while a retry must not start: the tab is hidden or the browser is
 * offline. The cycle then waits for `visibilitychange` or `online`.
 *
 * @returns Whether to wait for a trigger.
 */
function retryMustWait(): boolean {
  return document.visibilityState === 'hidden' || !navigator.onLine;
}

/**
 * Runs the retry whose pause is over: a quiet connect attempt that leaves the
 * store at `error` until it succeeds. Before that, one that has connected shows
 * the kept balance, or without one switches to `connecting` with `syncing` when
 * it still syncs at the deadline. Waits for a trigger while the tab is hidden or
 * offline.
 */
function runRetry(): void {
  const cycle = retryCycle;
  const loadSdk = retryLoadSdk;
  /* v8 ignore next 3 -- the timer is cleared whenever the cycle ends, and a cycle only follows a connect call */
  if (cycle === null || loadSdk === null) {
    return;
  }
  cycle.timer = null;
  if (getBreezApiKey() === null || peekSessionPhrase() === null) {
    endRetryCycle();
    return;
  }
  if (retryMustWait()) {
    return;
  }
  cycle.attempting = true;
  syncRetrying();
  void openWallet(loadSdk, true);
}

/**
 * Handles `online` and `visibilitychange` during a retry cycle: once the tab
 * is visible and online, the backoff starts again and the retry runs at once,
 * unless one is already running or the failed connection is still closing.
 */
function onRetryTrigger(): void {
  const cycle = retryCycle;
  /* v8 ignore next 3 -- the listeners are removed whenever the cycle ends */
  if (cycle === null) {
    return;
  }
  if (retryMustWait()) {
    return;
  }
  cycle.failures = 0;
  if (cycle.attempting || cycle.closing !== null) {
    return;
  }
  if (cycle.timer !== null) {
    clearTimeout(cycle.timer);
  }
  runRetry();
}

/**
 * Sends the waiting `wallet_opened` event once the payment list is in too;
 * otherwise a no-op. `receivedCount` is the number of listed payments created
 * after the last finished sync before this open, `null` when that time or the
 * list is not known; a list that came after the deadline counts as not known.
 * The event carries the time and path of this send, not of ready, and is
 * dropped when the session it became ready under is no longer the current one.
 */
function sendWalletOpened(): void {
  if (openedReport === null || openedList === null) {
    return;
  }
  const { props, lastSyncAtMs, session, deadlineAt, timer } = openedReport;
  const { receivedAtMs, full } = openedList;
  const isLate = Date.now() > deadlineAt;
  clearTimeout(timer);
  openedReport = null;
  logInteraction(
    'wallet_opened',
    {
      ...props,
      receivedCount:
        lastSyncAtMs === null || receivedAtMs === null || isLate
          ? null
          : receivedAtMs.filter((createdAt) => createdAt > lastSyncAtMs).length,
      receivedCapped: full && !isLate,
    },
    session,
  );
}

/**
 * Prepares the member event `wallet_opened` of an attempt that just became
 * ready: how long the open and each step of this attempt took, how many
 * attempts it needed, the time from the last finished sync of this wallet in
 * this browser to the start of this attempt, whether the page was hidden
 * meanwhile, and whether the browser is online. Durations, counts, and flags
 * only. It goes out with the payment list (see {@link sendWalletOpened}).
 *
 * @param attempt - The attempt that became ready.
 * @param connectedAt - When it was connected.
 * @param identityPubkey - Identity public key of the wallet that opened.
 */
function reportWalletOpened(
  attempt: OpenAttempt,
  connectedAt: number,
  identityPubkey: string,
): void {
  const { open, kept, startedAt, loadedAt, keptAt } = attempt;
  const readyAt = Date.now();
  const lastSyncAtMs = kept?.identityPubkey === identityPubkey ? (kept.syncedAtMs ?? null) : null;
  openedReport = {
    props: {
      elapsedMs: msBetween(open.startedAt, readyAt),
      attempts: open.attempts,
      loadMs: msBetween(startedAt, loadedAt),
      connectMs: msBetween(loadedAt, connectedAt),
      syncMs: msBetween(connectedAt, readyAt),
      keptMs: keptAt === null ? null : msBetween(startedAt, keptAt),
      sinceLastSyncMs: lastSyncAtMs === null ? null : msBetween(lastSyncAtMs, startedAt),
      hidden: open.hidden,
      online: navigator.onLine,
    },
    lastSyncAtMs,
    session: useAuthStore.getState().session,
    deadlineAt: readyAt + WALLET_OPENED_REPORT_WAIT_MS,
    timer: setTimeout(() => {
      openedList = { receivedAtMs: null, full: false };
      sendWalletOpened();
    }, WALLET_OPENED_REPORT_WAIT_MS),
  };
  sendWalletOpened();
}

/**
 * Writes a read balance to the store as ready. A ready wallet ends the retry
 * cycle, and its next failed open is reported again. The first one of an open
 * prepares its `wallet_opened` event and reads the known payments, whichever
 * read made the wallet ready, unless a `synced` event already did.
 *
 * @param balanceSats - Confirmed balance in satoshis.
 * @param identityPubkey - Wallet identity public key.
 */
function markReady(balanceSats: number, identityPubkey: string): void {
  openFailureReported = false;
  const attempt = openInProgress;
  openInProgress = null;
  if (attempt !== null && attempt.connectedAt !== null) {
    reportWalletOpened(attempt, attempt.connectedAt, identityPubkey);
  }
  useWalletStore.getState().setReady(balanceSats, identityPubkey);
  endRetryCycle();
  attempt?.rememberKnown?.();
}

/**
 * Drops the current connection handle and disconnects it. Errors are swallowed.
 * The handle is cleared and the disconnect is started before the first await.
 * A `wallet_opened` event still waiting for the payment list is dropped too.
 *
 * @returns Resolves after disconnect completes or fails.
 */
async function dropConnection(): Promise<void> {
  const current = connection;
  connection = null;
  knownPaymentIds = null;
  heldPayments = [];
  clearTimeout(openedReport?.timer);
  openedReport = null;
  openedList = null;
  // A read of the dropped connection may never answer; announcements of the next one do not wait for it.
  readsInFlight.clear();
  if (current === null) {
    return;
  }
  try {
    await current.disconnect();
  } catch {
    // Dropped either way.
  }
}

/**
 * Reads balance from a connection when the captured run is still current and
 * this read is still the latest. A stale read returns without writing. A
 * rejection of a stale read is swallowed; a rejection of the latest read under
 * the current run propagates to the caller.
 *
 * @param run - Run number captured by the caller.
 * @param conn - Connection to query.
 * @param options - Set `ensureSynced` for the first read after connecting.
 * @returns Resolves after `setReady`, when the run or read is stale, or without
 *   a write while the wallet still {@link awaitsSync | awaits its sync}.
 */
async function readBalance(
  run: number,
  conn: WalletConnection,
  options?: { ensureSynced?: boolean },
): Promise<void> {
  balanceReadCounter += 1;
  const read = balanceReadCounter;
  try {
    const info = await trackRead(
      options?.ensureSynced === true ? conn.getInfo({ ensureSynced: true }) : conn.getInfo(),
    );
    if (run !== runCounter || read !== balanceReadCounter) {
      return;
    }
    if (awaitsSync(run)) {
      return;
    }
    writtenReadCounter = read;
    markReady(info.balanceSats, info.identityPubkey);
    // `synced` starts a newer read, so a read that still writes after it began after that sync.
    if (syncedRun === run) {
      saveKeptWallet({
        identityPubkey: info.identityPubkey,
        zero: info.balanceSats === 0,
        syncedAtMs,
      });
    }
  } catch (err: unknown) {
    if (run !== runCounter || read !== balanceReadCounter) {
      return;
    }
    throw err;
  }
}

/**
 * Shows the balance the SDK kept from the last sync while the wallet still
 * syncs: a plain read, which does not wait. Shown only when the
 * {@link KeptWallet} record proves that this wallet finished a sync in this
 * browser before; otherwise (first open, another wallet, cleared storage) the
 * store stays as it is. It is not one of the balance reads: it never makes the
 * wallet ready, overtakes no read, and a failure changes nothing.
 *
 * @param run - Run number that owns the connection.
 * @param conn - The fresh connection.
 * @returns Resolves once the kept balance is shown or known not to be.
 */
async function showKeptBalance(run: number, conn: WalletConnection): Promise<void> {
  const kept = loadKeptWallet();
  if (kept === null) {
    return;
  }
  try {
    const info = await conn.getInfo();
    const attempt = openInProgress;
    // Superseded, failed, or already ready with the synced balance.
    if (run !== runCounter || attempt?.run !== run) {
      return;
    }
    if (info.identityPubkey === kept.identityPubkey && (info.balanceSats !== 0 || kept.zero)) {
      attempt.keptAt = Date.now();
      useWalletStore.getState().setKept(info.balanceSats);
    }
  } catch {
    // Nothing to show; the synced read decides about the wallet.
  }
}

/**
 * Marks the store as error, starts closing the connection, and plans the
 * next automatic retry when `run` is still current. The store write, the
 * start of the disconnect, and the retry plan are synchronous so a concurrent
 * logout or reconnect cannot be overwritten after disconnect awaits; the
 * retry itself waits until the disconnect has finished.
 *
 * @param run - Run number that owns this failure.
 * @returns Resolves after disconnect completes or fails.
 */
async function failRun(run: number): Promise<void> {
  if (run !== runCounter) {
    return;
  }
  bumpRun();
  useWalletStore.getState().setError();
  // The disconnect starts first, so the retry plan waits for it.
  const dropped = dropConnection();
  scheduleRetry(dropped);
  await dropped;
}

/**
 * Where an open stopped: downloading and starting the wallet code
 * (`sdk_load`), connecting (`connect`), the first synchronized balance read
 * (`first_sync`), or the connect deadline (`deadline`).
 */
type WalletOpenStage = 'sdk_load' | 'connect' | 'first_sync' | 'deadline';

/**
 * Reports a wallet that did not open: `Wallet did not open` to error reporting
 * (a no-op while it is off; one issue per reason) and the member event
 * `wallet_open_failed` (dropped without a session). Both carry the reason,
 * the stage, the error's name and code, its cause kind from `errorCause`, the
 * time since the attempt started, how long the SDK's connect call took (`null`
 * when it had not returned), whether the
 * browser was online and the page visible, and whether the page was hidden at
 * any time during the open. Never the error itself, and no part of its message. Only the
 * first failure is reported: nothing more goes out until the wallet has been
 * ready again or was disconnected, so the automatic retries and **Try again**
 * stay silent.
 *
 * @param reason - `timeout` at `deadline` without a connection at the connect deadline, or at
 *   `first_sync` when a connected wallet did not finish its first sync in time; `error` when
 *   loading, connecting, or the first read failed.
 * @param stage - Where the open stopped.
 * @param attempt - The attempt that failed.
 * @param failed - `errorCause` of what the failed step rejected with, or
 *   `null` for a `timeout`, where nothing was thrown.
 */
function reportWalletOpenFailure(
  reason: 'timeout' | 'error',
  stage: WalletOpenStage,
  attempt: OpenAttempt,
  failed: ErrorCause | null,
): void {
  if (openFailureReported) {
    return;
  }
  openFailureReported = true;
  const { errorName, errorCode, causeKind } = failed ?? {
    errorName: null,
    errorCode: null,
    causeKind: null,
  };
  const cause = {
    stage,
    errorName,
    errorCode,
    causeKind,
    elapsedMs: msBetween(attempt.startedAt, Date.now()),
    connectMs:
      attempt.connectedAt === null ? null : msBetween(attempt.loadedAt, attempt.connectedAt),
    online: navigator.onLine,
    visibility: document.visibilityState,
    hidden: attempt.open.hidden,
  };
  captureMessage('Wallet did not open', {
    level: 'error',
    fingerprint: ['wallet-open-failed', reason],
    tags: {
      wallet_open_reason: reason,
      wallet_open_stage: stage,
      wallet_open_error: errorName ?? 'none',
      wallet_open_error_code: errorCode ?? 'none',
      wallet_open_cause: causeKind ?? 'none',
      wallet_open_online: cause.online,
      wallet_open_visibility: cause.visibility,
    },
    extra: cause,
  });
  logInteraction('wallet_open_failed', { reason, ...cause });
}

/**
 * Reads the payments a fresh connection already holds, so that only a payment
 * that completes later is announced. A payment that completed while this list
 * was read is announced once it is in, unless the list holds it. A failed
 * read counts as none known and drops the payments held meanwhile for the
 * {@link onIncomingPayment} listeners: the SDK announces only payments that
 * change, so nothing old is announced then. The {@link onPaymentReceived}
 * listeners heard each of them when it was reported. Every listed payment
 * is told to the {@link onPaymentReceived} listeners too, oldest first and
 * once per phrase: one that completed while no connection was open (before
 * the first, or while the wallet reconnected) reaches a till only this way.
 * The same list, or its failure, completes the `wallet_opened` event.
 *
 * @param run - Run number that owns the connection.
 * @param conn - The fresh connection.
 * @param mnemonic - Phrase the connection was opened with.
 * @returns Resolves once the known ids are set, or when the run is stale.
 */
async function rememberKnownPayments(
  run: number,
  conn: WalletConnection,
  mnemonic: string,
): Promise<void> {
  let listed: WalletPayment[] = [];
  let read = false;
  let full = false;
  let sinceMs = 0;
  // Every payment the list holds existed by the time its read started.
  const readStartedAtMs = Date.now();
  try {
    const payments = await conn.listPayments({ offset: 0, limit: KNOWN_PAYMENTS_LIMIT });
    listed = payments.filter(
      (payment) => payment.direction === 'received' && payment.status === 'completed',
    );
    if (payments.length >= KNOWN_PAYMENTS_LIMIT) {
      full = true;
      sinceMs = Math.min(...payments.map((payment) => payment.timestamp));
    }
    read = true;
  } catch {
    // None known; see above.
  }
  if (run !== runCounter || connection !== conn) {
    return;
  }
  const known = new Set(listed.map((payment) => payment.id));
  knownPaymentIds = known;
  knownSinceMs = sinceMs;
  openedList = {
    receivedAtMs: read ? listed.map((payment) => payment.timestamp) : null,
    full,
  };
  sendWalletOpened();
  const held = heldPayments;
  heldPayments = [];
  // No event reports a payment that completed while no connection was open: a till waiting for it
  // hears it from the list (it takes none made before its charge, so an old one does no harm).
  for (const payment of [...listed].reverse()) {
    tellReceived(mnemonic, payment, readStartedAtMs);
  }
  if (read) {
    for (const payment of held) {
      if (known.has(payment.id)) {
        // The list holds it: not announced as new. The onPaymentReceived listeners heard it when it
        // was reported.
        continue;
      }
      void announcePayment(known, mnemonic, payment);
    }
  }
}

/**
 * Announces a newly received payment once per id: adds it to the known ids,
 * tells every {@link onPaymentReceived} listener at once, reads the balance again, and once that read and any newer one are done
 * (a newer read makes this one stale, and only the newest writes) tells every
 * {@link onIncomingPayment} listener, so a listener that shows the balance
 * never shows the one from before the payment. Those listeners are not told
 * about a payment older than a full list of known payments, or when the connection ended meanwhile (sign-out, or a failed read that drops
 * it); the {@link onPaymentReceived} listeners were told before the read.
 *
 * @param known - The known payment ids of the current connection.
 * @param mnemonic - Phrase of that connection.
 * @param payment - The received, completed payment.
 * @returns Resolves after the listeners were told, or when the connection ended.
 */
async function announcePayment(
  known: Set<string>,
  mnemonic: string,
  payment: WalletPayment,
): Promise<void> {
  if (known.has(payment.id)) {
    return;
  }
  known.add(payment.id);
  tellReceived(mnemonic, payment);
  // An older read no longer writes the balance, and a first read that hangs would hold this forever.
  const older = new Set(readsInFlight);
  const newer = (): Promise<unknown>[] => [...readsInFlight].filter((read) => !older.has(read));
  await refreshWallet();
  while (newer().length > 0) {
    await Promise.allSettled(newer());
  }
  if (knownPaymentIds !== known || payment.timestamp <= knownSinceMs) {
    return;
  }
  for (const listener of incomingListeners) {
    listener(payment);
  }
}

/**
 * Handles one SDK event of the current connection: a sync reads the balance
 * again, a new or unclaimed deposit is told to the {@link onWalletDeposits}
 * listeners, and a received payment that just completed is announced to the
 * {@link onIncomingPayment} listeners and read into the balance, once per
 * payment id; one that completes before the payments known at connect were
 * read is held until that list is in.
 *
 * @param event - The SDK event.
 * @param mnemonic - Phrase of the connection that sent it.
 */
function onWalletEvent(event: WalletSdkEvent, mnemonic: string): void {
  if (event.type === 'synced') {
    syncedRun = runCounter;
    syncedAtMs = Date.now();
    syncedRefresh = refreshWallet();
    return;
  }
  if (event.type === 'newDeposits' || event.type === 'unclaimedDeposits') {
    for (const listener of depositListeners) {
      listener();
    }
    return;
  }
  const payment = event.payment;
  if (
    event.type !== 'paymentSucceeded' ||
    payment === undefined ||
    payment.direction !== 'received' ||
    payment.status !== 'completed'
  ) {
    return;
  }
  if (knownPaymentIds === null) {
    heldPayments.push(payment);
    // A till waiting for it hears it now, not only once the known payments are read; it takes no
    // payment made before its charge, so one the wallet already held does no harm.
    tellReceived(mnemonic, payment);
    return;
  }
  void announcePayment(knownPaymentIds, mnemonic, payment);
}

/**
 * Subscribes to received payments that complete while the wallet is open in
 * this tab: never one the wallet already held when it connected, and each
 * payment id once.
 *
 * @param listener - Called with each newly received payment.
 * @returns Unsubscribe function.
 */
export function onIncomingPayment(listener: (payment: WalletPayment) => void): () => void {
  incomingListeners.add(listener);
  return () => {
    incomingListeners.delete(listener);
  };
}

/**
 * Subscribes to every received, completed payment of the signed-in wallet,
 * each id once: the moment the SDK reports it, before the balance is read
 * again (also while the known payments of the connection are still read),
 * and each payment a connection lists when it opens, oldest first, so one
 * that completed while no connection was open is heard too. A new listener
 * first hears the payments told so far. Unlike {@link onIncomingPayment},
 * old payments are included: the listener judges which one it waits for. For
 * a screen that must react to the money arriving without waiting for the
 * balance read. The second argument, `listedAtMs`, is `null` for a live
 * report. For a payment from a list it is the time (epoch ms) by which the
 * payment is known to have existed, though it may have completed any time
 * before: the start of the connection's payment-list read that holds it, or,
 * in this replay, that read's start or the time it was reported.
 *
 * @param listener - Called with each received payment and its `listedAtMs`.
 * @returns Unsubscribe function.
 */
export function onPaymentReceived(
  listener: (payment: WalletPayment, listedAtMs: number | null) => void,
): () => void {
  // Only the payments of the wallet signed in now.
  if (toldReceived !== null && toldReceived.mnemonic === peekSessionPhrase()) {
    for (const { payment, knownAtMs } of toldReceived.payments.values()) {
      listener(payment, knownAtMs);
    }
  }
  receivedListeners.add(listener);
  return () => {
    receivedListeners.delete(listener);
  };
}

/**
 * In a Playwright build only (`getE2eNow()`), tells every
 * {@link onPaymentReceived} listener about `payment` as if the wallet had just
 * reported it, so e2e drives a screen that waits for the money through the
 * same listener without a wallet. Does nothing in any other build.
 *
 * @param payment - The received, completed payment to report.
 */
export function announceReceivedForE2e(payment: WalletPayment): void {
  if (getE2eNow() === null) {
    return;
  }
  for (const listener of receivedListeners) {
    listener(payment, null);
  }
}

/**
 * One connect attempt; see {@link connectWallet}. A quiet attempt is an
 * automatic retry: the store stays at `error` while it runs, and only the
 * kept balance, a first sync that goes on past the deadline (`syncing`), or a
 * success changes it.
 *
 * @param loadSdk - SDK loader.
 * @param quiet - Whether this is an automatic retry.
 * @returns Resolves when the attempt succeeded or failed, is superseded, or reaches its deadline.
 */
async function openWallet(loadSdk: WalletSdkLoader, quiet: boolean): Promise<void> {
  const apiKey = getBreezApiKey();
  const mnemonic = peekSessionPhrase();
  /* v8 ignore next 3 -- both callers checked the key and the phrase */
  if (apiKey === null || mnemonic === null) {
    return;
  }
  const run = bumpRun();
  walletOpen ??= startOpen();
  walletOpen.attempts += 1;
  const startedAt = Date.now();
  const opening: OpenAttempt = {
    run,
    open: walletOpen,
    kept: loadKeptWallet(),
    startedAt,
    loadedAt: startedAt,
    connectedAt: null,
    keptAt: null,
    rememberKnown: null,
  };
  openInProgress = opening;
  const waiting = quiet ? 'error' : 'connecting';
  if (!quiet) {
    useWalletStore.getState().setConnecting();
  }
  void dropConnection();
  const store = useWalletStore.getState();
  if (!quiet && !loadedLoaders.has(loadSdk)) {
    store.setDownloading(true);
  }
  let sdk: WalletSdk;
  try {
    // No deadline here: a slow download keeps going and is shared with every retry.
    sdk = await traceWallet('wallet.sdk.load', loadSdk);
  } catch (error) {
    if (run === runCounter) {
      reportWalletOpenFailure('error', 'sdk_load', opening, errorCause(error));
    }
    await failRun(run);
    return;
  }
  loadedLoaders.add(loadSdk);
  if (run !== runCounter) {
    return;
  }
  opening.loadedAt = Date.now();
  store.setDownloading(false);
  const timeoutSentinel = Symbol('connect timeout');
  let timeout!: ReturnType<typeof setTimeout>;
  const deadline = new Promise<typeof timeoutSentinel>((resolve) => {
    timeout = setTimeout(() => {
      resolve(timeoutSentinel);
    }, WALLET_CONNECT_TIMEOUT_MS);
  });
  const attempt = (async (): Promise<void> => {
    let stage: WalletOpenStage = 'connect';
    // True once the first read answered without counting as synced, until `synced`.
    let resyncing = false;
    let remembered = false;
    // Two timers side by side: the resync limit can only end the open sooner than the stall limit.
    let stallLimit: ReturnType<typeof setTimeout> | undefined;
    let resyncLimit: ReturnType<typeof setTimeout> | undefined;
    // Ends a connected open that is still not ready after `ms`.
    const limitSync = (ms: number): ReturnType<typeof setTimeout> =>
      setTimeout(() => {
        if (isOpening(run)) {
          reportWalletOpenFailure('timeout', 'first_sync', opening, null);
          void failRun(run);
        }
      }, ms);
    // Reads the known payments once: at `synced`, also while the first read is still unanswered,
    // or when a read makes the wallet ready without it.
    const rememberKnown = (conn: WalletConnection): void => {
      if (!remembered) {
        remembered = true;
        void rememberKnownPayments(run, conn, mnemonic);
      }
    };
    try {
      const next = await traceWallet('wallet.connect', () =>
        sdk.connect(mnemonic, apiKey, appHost()),
      );
      if (run !== runCounter) {
        try {
          await next.disconnect();
        } catch {
          // Superseded connection is closed best-effort.
        }
        return;
      }
      connection = next;
      opening.connectedAt = Date.now();
      opening.rememberKnown = () => {
        rememberKnown(next);
      };
      void showKeptBalance(run, next);
      stallLimit = limitSync(WALLET_SYNC_STALL_MS);
      configureWalletSettingsOnce(next, true);
      await next.addEventListener((event) => {
        if (run === runCounter && connection === next) {
          onWalletEvent(event, mnemonic);
          if (event.type === 'synced') {
            if (resyncing) {
              // Synced: only the balance read it starts is still awaited.
              resyncing = false;
              clearTimeout(resyncLimit);
              resyncLimit = limitSync(WALLET_RESYNC_WAIT_MS);
            }
            rememberKnown(next);
          }
        }
      });
      if (run !== runCounter) {
        return;
      }
      stage = 'first_sync';
      await traceWallet('wallet.sync.first', () => readBalance(run, next, { ensureSynced: true }));
      if (run !== runCounter) {
        return;
      }
      // Also when a newer read overtook this one: that one may still be unanswered.
      const isUnsynced = (): boolean => isOpening(run) && syncedRun !== run;
      if (isUnsynced()) {
        resyncing = true;
        // Sync now instead of waiting for the SDK's own next sync. While it runs it may claim many
        // transfers, so only the stall limit holds.
        let failed: ErrorCause | null = null;
        try {
          await next.syncWallet();
        } catch (error) {
          failed = errorCause(error);
        }
        // Until the deadline, and no longer, the answer of a newer read still makes the wallet ready.
        while (isUnsynced() && !awaitsSync(run) && readsInFlight.size > 0) {
          const answered = Promise.allSettled(readsInFlight);
          if ((await Promise.race([answered, deadline])) === timeoutSentinel) {
            break;
          }
        }
        // It can end without `synced`: after a sync that failed, or while the SDK still holds the
        // event back. Only the SDK's own timed sync could bring the event then, so the open ends
        // and reconnects, unless the kept balance shows: that one stays while the event may come.
        if (isUnsynced()) {
          if (useWalletStore.getState().keptBalanceSats !== null) {
            resyncLimit = limitSync(WALLET_RESYNC_WAIT_MS);
          } else {
            reportWalletOpenFailure(
              failed === null ? 'timeout' : 'error',
              'first_sync',
              opening,
              failed,
            );
            await failRun(run);
          }
        }
      }
    } catch (error) {
      if (run === runCounter) {
        reportWalletOpenFailure('error', stage, opening, errorCause(error));
      }
      await failRun(run);
    } finally {
      // A first read overtaken by a newer one that has not answered leaves the wallet opening: the
      // limit then stays, since the deadline no longer ends a connected open.
      if (!isOpening(run)) {
        clearTimeout(stallLimit);
      }
    }
  })();
  const result: void | typeof timeoutSentinel = await Promise.race([attempt, deadline]);
  if (result !== timeoutSentinel) {
    if (run !== runCounter || useWalletStore.getState().status !== waiting) {
      clearTimeout(timeout);
      return;
    }
    await deadline;
  }
  const { status, keptBalanceSats } = useWalletStore.getState();
  // With the kept balance on screen the open goes on: a sync that claims many transfers takes longer.
  if (run === runCounter && status === waiting && keptBalanceSats === null) {
    if (connection !== null) {
      // Connected (this run's: an open drops the one before it): the sync goes on, up to its own limit.
      useWalletStore.getState().setSyncing();
      return;
    }
    reportWalletOpenFailure('timeout', 'deadline', opening, null);
    void failRun(run);
  }
}

/**
 * Connects the in-app wallet from the tab phrase and Breez API key. The wallet
 * code is downloaded first, without a deadline: while it downloads for the
 * first time in this page the store is `connecting` with `downloading` set,
 * and a retry or a second call waits on the same download instead of starting
 * another. Connecting then has the {@link WALLET_CONNECT_TIMEOUT_MS} deadline:
 * without a connection by then the wallet moves to `error`. Once connected,
 * the first synchronized balance read may take longer. A wallet that finished
 * a sync in this browser before shows its kept balance at once
 * (`keptBalanceSats`, still `connecting`); one without a kept balance shows
 * `syncing` from the deadline on, also when an automatic retry got that far.
 * From either on, only a read after a `synced` event makes the wallet ready. A read
 * that rejects ends the open. When the synchronized read answers without that
 * event, a sync is started at once; when that sync ends without the event too,
 * the open fails at once (a newer read still running is waited for until the
 * deadline), or, while the kept balance shows, waits for the event
 * for another {@link WALLET_RESYNC_WAIT_MS}. It ends at
 * the latest {@link WALLET_SYNC_STALL_MS} after connecting. A failed download is a failed open like any
 * other; the next attempt downloads again in the same page. No-ops when either
 * input is missing. Never rejects; failures end in the store.
 *
 * After a failure the wallet is opened again automatically, without an
 * attempt limit, for as long as the tab holds the phrase and the key: the
 * first retry about {@link WALLET_RETRY_BASE_MS} later, each pause twice the
 * one before up to {@link WALLET_RETRY_CAP_MS}, each shortened by up to
 * {@link WALLET_RETRY_JITTER} of itself. A pause starts once the failed
 * connection has finished disconnecting, at the latest
 * {@link WALLET_RETRY_DISCONNECT_WAIT_MS} after the failure. Between and during those retries
 * the store stays at `error` with `retrying` set, so screens keep the
 * could-not-be-opened state with **Try again**, until a retry that connected
 * shows the kept balance or, still syncing at the deadline, `syncing` (both
 * `connecting`), and a retry that succeeds makes the store `ready`. While the tab is hidden or the browser is offline
 * no retry starts; `visibilitychange` and `online` start one at once and
 * begin the backoff again. Calling this function (also from **Try again**)
 * ends the retries in progress and starts over; {@link disconnectWallet} and
 * a ready wallet end them.
 *
 * The first failure is reported as `wallet_open_failed` (`error`, or
 * `timeout` at the deadline, at one of the two limits above, or when the
 * started sync ended without the event) and `Wallet did not open`, with the stage it
 * stopped at (`sdk_load`, `connect`, `first_sync`, or `deadline`), the
 * error's name and code, its cause kind (never its message), the time since the attempt
 * started, how long connecting took, whether the browser was online and the
 * page visible, and whether the page was hidden meanwhile; later
 * failures are not reported until the wallet has been ready again or was
 * disconnected. A wallet that becomes ready is reported once per open as
 * `wallet_opened`, with the duration of each step.
 *
 * @param loadSdk - SDK loader; defaults to {@link loadWalletSdk}.
 * @returns Resolves when the attempt leaves `connecting`, is superseded, or reaches its deadline.
 */
export async function connectWallet(loadSdk: WalletSdkLoader = loadWalletSdk): Promise<void> {
  if (getBreezApiKey() === null || peekSessionPhrase() === null) {
    return;
  }
  retryLoadSdk = loadSdk;
  endRetryCycle();
  await openWallet(loadSdk, false);
}

/**
 * Refreshes the balance on the current connection with a plain read, or a
 * read after the wallet has synced. No-ops without a connection. When reads
 * overlap only the latest one writes. Never rejects; a failure while current
 * ends in the store and starts the automatic retries of {@link connectWallet},
 * unless `ignoreFailure` is set: then a failed read changes nothing and the
 * wallet stays as it is. A failure while an open has not been ready ends that
 * open and is reported once as its failure at `first_sync`, like the open's
 * own failures.
 *
 * @param options - Set `ensureSynced` to read after the wallet has synced, so
 *   a payment that arrived without a wallet event is counted. Set
 *   `ignoreFailure` for a repeated read whose next try follows on its own.
 * @returns Resolves when the refresh finishes or is skipped.
 */
export async function refreshWallet(options?: {
  ensureSynced?: boolean;
  ignoreFailure?: boolean;
}): Promise<void> {
  const run = runCounter;
  const conn = connection;
  if (conn === null) {
    return;
  }
  try {
    await traceWallet('wallet.balance', () => readBalance(run, conn, options));
  } catch (error) {
    if (options?.ignoreFailure !== true) {
      // A refresh that fails before the open was ready ends that open, so the
      // open's failure is reported here; the refresh is a read, so first_sync.
      const opening = openInProgress;
      if (opening !== null && opening.run === run && run === runCounter) {
        reportWalletOpenFailure('error', 'first_sync', opening, errorCause(error));
      }
      await failRun(run);
    }
  }
}

/**
 * Disconnects the wallet, resets the store to its resting status, and invalidates
 * in-flight work, including the automatic retries after a failed open: their
 * timer and listeners are removed. When this sign-out is still the latest run
 * after the handle drops, it forgets the payments told to the
 * {@link onPaymentReceived} listeners, so the next sign-in starts over. A
 * sign-in that already replaced this run keeps the payments it told. Never
 * rejects.
 *
 * @returns Resolves after the handle is dropped.
 */
export async function disconnectWallet(): Promise<void> {
  const run = bumpRun();
  endRetryCycle();
  openFailureReported = false;
  useWalletStore.getState().reset();
  await dropConnection();
  // A sign-in that overlapped this sign-out already told its payments.
  if (run === runCounter) {
    toldReceived = null;
  }
}

/**
 * Subscribes to tab-phrase changes and connects or disconnects the wallet.
 * With no Breez API key, returns a no-op unsubscribe and adds no listener.
 *
 * @param loadSdk - SDK loader forwarded to {@link connectWallet}.
 * @returns Unsubscribe function.
 */
export function listenForWalletPhrase(loadSdk: WalletSdkLoader = loadWalletSdk): () => void {
  if (getBreezApiKey() === null) {
    return () => {
      // No-op when the wallet is disabled.
    };
  }
  const onPhrase = (): void => {
    if (peekSessionPhrase() === null) {
      void disconnectWallet();
    } else {
      void connectWallet(loadSdk);
    }
  };
  window.addEventListener(SESSION_PHRASE_EVENT, onPhrase);
  if (peekSessionPhrase() !== null) {
    void connectWallet(loadSdk);
  }
  return () => {
    window.removeEventListener(SESSION_PHRASE_EVENT, onPhrase);
  };
}

/**
 * Waits until the wallet store leaves `connecting`, at most
 * {@link WALLET_CONNECT_TIMEOUT_MS}: a connected wallet may sync far longer, so
 * the open's own limits do not bound this wait. Time in which the wallet code
 * still downloads does not count, as for the open. The wallet itself goes on
 * opening after the wait ended.
 *
 * @returns The identity public key when the wallet is ready, otherwise `null`.
 */
function settledIdentity(): Promise<string | null> {
  return new Promise((resolve) => {
    let limit: ReturnType<typeof setTimeout> | undefined;
    const settle = (state: ReturnType<typeof useWalletStore.getState>): boolean => {
      if (state.status === 'connecting') {
        if (!state.downloading) {
          limit ??= setTimeout(() => {
            unsubscribe();
            resolve(null);
          }, WALLET_CONNECT_TIMEOUT_MS);
        }
        return false;
      }
      clearTimeout(limit);
      resolve(state.status === 'ready' ? state.identityPubkey : null);
      return true;
    };
    if (settle(useWalletStore.getState())) {
      return;
    }
    const unsubscribe = useWalletStore.subscribe((state) => {
      if (settle(state)) {
        unsubscribe();
      }
    });
  });
}

/**
 * Makes sure the wallet is connected from the tab phrase, reusing a ready or
 * in-flight connection, and returns its identity public key. Waits at most
 * {@link WALLET_CONNECT_TIMEOUT_MS} after the wallet code is loaded; a wallet
 * that is connected but still syncs then goes on opening, and calling this
 * again joins it.
 *
 * @param loadSdk - SDK loader forwarded to {@link connectWallet}.
 * @returns The wallet identity public key.
 * @throws Error `wallet-syncing` when the wait ended while the connected wallet
 * still syncs: not a failure, try again; Error `wallet-connect` when the wallet
 * could not be opened (no key, no tab phrase, or a failed connection).
 */
export async function ensureWalletConnected(
  loadSdk: WalletSdkLoader = loadWalletSdk,
): Promise<string> {
  const status = useWalletStore.getState().status;
  if (status !== 'ready' && status !== 'connecting') {
    // Not awaited: with the kept balance shown it returns only at its deadline, and the wait below ends sooner.
    void connectWallet(loadSdk);
  }
  const identity = await settledIdentity();
  if (identity === null || connection === null) {
    // `connecting` with a connection: only the wait ended, the first sync goes on.
    const syncs = connection !== null && useWalletStore.getState().status === 'connecting';
    throw new Error(syncs ? 'wallet-syncing' : 'wallet-connect');
  }
  return identity;
}

/**
 * Reads the Spark address of the signed-in member's wallet, opening the
 * wallet from the tab phrase first when it is not open yet.
 *
 * @param loadSdk - SDK loader forwarded to {@link ensureWalletConnected}.
 * @returns The wallet's Spark address.
 * @throws Error `wallet-connect` when the wallet could not be opened or closed
 *   meanwhile; Error `wallet-syncing` when it still syncs after the wait of
 *   {@link ensureWalletConnected}; otherwise the SDK's error.
 */
export async function receiveWalletSparkAddress(
  loadSdk: WalletSdkLoader = loadWalletSdk,
): Promise<string> {
  await ensureWalletConnected(loadSdk);
  const conn = connection;
  if (conn === null) {
    throw new Error('wallet-connect');
  }
  return conn.receiveSparkAddress();
}

/**
 * Mints a Lightning invoice (BOLT11) with no amount to the signed-in member's
 * wallet, opening the wallet from the tab phrase first when it is not open
 * yet. The paying wallet asks for the amount and shows `description`. A
 * payment to it is a received, completed payment like any other, so the
 * {@link onIncomingPayment} and {@link onPaymentReceived} listeners hear it.
 * Opening the wallet (also downloading the wallet code) and minting share
 * the {@link WALLET_CONNECT_TIMEOUT_MS} deadline; a download that is still
 * running then carries on for the next call, and the call that timed out
 * mints nothing when the wallet opens later.
 *
 * @param description - The note the paying wallet shows with the request.
 * @param loadSdk - SDK loader forwarded to {@link ensureWalletConnected}.
 * @returns The invoice, when it was created, and when it expires.
 * @throws Error `wallet-connect` when the wallet could not be opened or closed
 *   meanwhile; Error `wallet-timeout` at the deadline; otherwise the SDK's
 *   error.
 */
export async function receiveWalletInvoice(
  description: string,
  loadSdk: WalletSdkLoader = loadWalletSdk,
): Promise<WalletInvoice> {
  let timer!: ReturnType<typeof setTimeout>;
  let timedOut = false;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      reject(new Error('wallet-timeout'));
    }, WALLET_CONNECT_TIMEOUT_MS);
  });
  const mint = async (): Promise<WalletInvoice> => {
    await ensureWalletConnected(loadSdk);
    const conn = connection;
    if (conn === null) {
      throw new Error('wallet-connect');
    }
    // The caller already got `wallet-timeout`: a wallet that opens late mints nothing for it.
    if (timedOut) {
      throw new Error('wallet-timeout');
    }
    return conn.receiveLightningInvoice(description);
  };
  try {
    return await Promise.race([mint(), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Subscribes to the SDK's reports of new or unclaimed on-chain deposits
 * (`newDeposits`, `unclaimedDeposits`) on the current connection.
 *
 * @param listener - Called once per such event.
 * @returns Unsubscribe function.
 */
export function onWalletDeposits(listener: () => void): () => void {
  depositListeners.add(listener);
  return () => {
    depositListeners.delete(listener);
  };
}

/**
 * Reads the static Bitcoin deposit address of the connected wallet.
 *
 * @returns The address.
 * @throws Error `wallet-connect` without a connection; otherwise the SDK's error.
 */
export async function receiveWalletBitcoinAddress(): Promise<string> {
  const conn = connection;
  if (conn === null) {
    throw new Error('wallet-connect');
  }
  return conn.receiveBitcoinAddress();
}

/**
 * Lists the on-chain deposits the connected wallet has not finished claiming.
 *
 * @returns The deposits.
 * @throws Error `wallet-connect` without a connection; otherwise the SDK's error.
 */
export async function listWalletUnclaimedDeposits(): Promise<WalletDeposit[]> {
  const conn = connection;
  if (conn === null) {
    throw new Error('wallet-connect');
  }
  return conn.listUnclaimedDeposits();
}

/**
 * Claims one deposit of the connected wallet with a fixed fee ceiling.
 *
 * @param deposit - Transaction id and output index of the deposit.
 * @param maxFeeSats - Most the claim may cost, in sats.
 * @returns Resolves once the SDK answered.
 * @throws Error `wallet-connect` without a connection; otherwise the SDK's error.
 */
export async function claimWalletDeposit(
  deposit: { txid: string; vout: number },
  maxFeeSats: number,
): Promise<void> {
  const conn = connection;
  if (conn === null) {
    throw new Error('wallet-connect');
  }
  await conn.claimDeposit(deposit, maxFeeSats);
}

/**
 * Signs `message` with the open wallet's identity key. The signature is the
 * SDK's compact r‖s hex over one SHA-256 of the UTF-8 text.
 *
 * @param message - Text to sign. The caller supplies the text; this function signs it unchanged.
 * @param loadSdk - SDK loader forwarded to {@link ensureWalletConnected}.
 * @returns The signature hex.
 * @throws Error `wallet-connect` when the wallet could not be opened or closed
 *   meanwhile; Error `wallet-syncing` when it still syncs after the wait of
 *   {@link ensureWalletConnected}; otherwise the SDK's error. The text and the signature are not logged.
 */
export async function signWithWallet(
  message: string,
  loadSdk: WalletSdkLoader = loadWalletSdk,
): Promise<string> {
  await ensureWalletConnected(loadSdk);
  const conn = connection;
  if (conn === null) {
    throw new Error('wallet-connect');
  }
  const signed = await conn.signMessage(message);
  return signed.signature;
}

/**
 * Registers the account's username as the address of the connected wallet.
 * Never asks whether a name is free: only the account's own username is sent.
 *
 * @param username - The account's username.
 * @returns Resolves once the registration was accepted.
 * @throws Error `wallet-connect` without a connection; otherwise the SDK's error.
 */
export async function registerWalletAddress(username: string): Promise<void> {
  const conn = connection;
  if (conn === null) {
    throw new Error('wallet-connect');
  }
  await traceWallet('wallet.address.register', () => conn.registerAddress(username));
}

/**
 * Lists the connected wallet's Bitcoin payments, newest first.
 *
 * @param page - Offset and limit.
 * @returns The payments on that page.
 * @throws Error `wallet-connect` without a connection; otherwise the SDK's error.
 */
export async function listWalletPayments(page: WalletPaymentPage): Promise<WalletPayment[]> {
  const conn = connection;
  if (conn === null) {
    throw new Error('wallet-connect');
  }
  return conn.listPayments(page);
}

/**
 * Reads one payment of the connected wallet.
 *
 * @param id - SDK payment id.
 * @returns The payment.
 * @throws Error `wallet-connect` while no wallet is connected; the SDK's error for an unknown id.
 */
export async function getWalletPayment(id: string): Promise<WalletPayment> {
  const conn = connection;
  if (conn === null) {
    throw new Error('wallet-connect');
  }
  return conn.getPayment(id);
}

/**
 * Lists the connected wallet's Bitcoin payments, newest first, in the shape
 * the wallet data report sends.
 *
 * @param page - Offset and limit.
 * @returns The payments on that page.
 * @throws Error `wallet-connect` without a connection; otherwise the SDK's error.
 */
export async function listWalletReportPayments(
  page: WalletPaymentPage,
): Promise<WalletReportPayment[]> {
  const conn = connection;
  if (conn === null) {
    throw new Error('wallet-connect');
  }
  return conn.listReportPayments(page);
}

/** How long a send may take before the app stops waiting for the SDK. */
export const WALLET_SEND_TIMEOUT_MS = 30_000;

/**
 * Outcome of sending a prepared payment.
 *
 * - `paid`: the SDK reported the payment sent.
 * - `insufficient`: the wallet balance does not cover amount and fee.
 * - `failed`: the send failed, timed out, or the wallet changed since prepare.
 *   The payment may still arrive; callers do not retry on their own. After a
 *   timeout, `sentLate` resolves `true` once the SDK still reports the send
 *   (the payment went out), or `false` when it fails.
 * - `expired`: the fee quote of a payment to a base-chain address expired;
 *   nothing was sent, and only a new prepare gives a quote to send.
 *
 * Every outcome but `paid` carries `failure`: stage, reason, method, amount,
 * and fee for {@link reportPaymentFailure}. The caller reports it once it
 * knows the payment did not go out (it may prepare again instead).
 */
export type WalletSendResult =
  | { kind: 'paid' }
  | { kind: 'insufficient'; failure: PaymentFailure }
  | { kind: 'failed'; failure: PaymentFailure; sentLate?: Promise<boolean> }
  | { kind: 'expired'; failure: PaymentFailure };

/**
 * Fee choice of a prepared payment to a base-chain address: the fee of each
 * speed, and the largest fee the balance still covers on top of the amount.
 */
export interface WalletOnchainFees {
  /** Whole sats of fee for each speed. */
  fees: Record<OnchainSpeed, number>;
  /** Balance minus amount, in whole sats: a speed whose fee is higher cannot be sent. */
  spendableFeeSats: number;
}

/**
 * Outcome of preparing a payment from the in-app wallet.
 *
 * - `confirm`: amount and fee to show; `send` pays it once. A payment to a
 *   base-chain address also carries `onchain`, and `feeSats` is its medium
 *   speed; `send` then takes the chosen speed. `method` is how it moves.
 * - `insufficient`: the balance does not cover amount and fee (for a
 *   base-chain address: amount and the lowest fee); `feeSats` is that fee
 *   when the prepare succeeded and only the balance fell short.
 * - `belowMinimum`: the SDK refused the amount as below the smallest it sends
 *   to this address; `minSats` is that smallest amount.
 * - `failed`: prepare or the balance read failed, or the connection changed
 *   during prepare or that read.
 * - `unlock`: no wallet connection yet (the phrase is not in tab memory).
 *
 * Every outcome but `confirm` carries `failure` (stage `prepare`) for
 * {@link reportPaymentFailure}.
 */
export type WalletPayResult =
  | {
      kind: 'confirm';
      amountSats: number;
      feeSats: number;
      method: PayMethod;
      onchain?: WalletOnchainFees;
      send: (speed?: OnchainSpeed) => Promise<WalletSendResult>;
    }
  | { kind: 'insufficient'; feeSats?: number; failure: PaymentFailure }
  | { kind: 'belowMinimum'; minSats: number; failure: PaymentFailure }
  | { kind: 'failed'; failure: PaymentFailure }
  | { kind: 'unlock'; failure: PaymentFailure };

/**
 * Outcome of reading a pasted text with {@link parseWalletInput}.
 *
 * - `target`: what the text pays (which may be `onchain` or `unsupported`).
 * - `unreachable`: the text names a receiver whose server did not answer
 *   this browser.
 * - `invalid`: not a payment request or address.
 * - `unlock`: no wallet connection, or it changed while the text was read.
 */
export type WalletParseResult =
  | { kind: 'target'; target: WalletTarget }
  | { kind: 'unreachable' }
  | { kind: 'invalid' }
  | { kind: 'unlock' };

/**
 * Text of an SDK rejection, read only to classify it and never reported: the
 * message of an `Error`, or a thrown string. Anything else, and a rejection
 * whose `message` cannot be read (a throwing getter), is the empty text, which
 * classifies as `sdk_error`. Nothing is converted with `String()`, so a
 * throwing `toString` cannot escape either.
 *
 * @param err - Rejection from the SDK.
 * @returns The text, or `''`.
 */
function errorText(err: unknown): string {
  if (typeof err === 'string') {
    return err;
  }
  try {
    return err instanceof Error && typeof err.message === 'string' ? err.message : '';
  } catch {
    return '';
  }
}

/**
 * True when an SDK error says the balance is too low.
 *
 * @param err - Rejection from the SDK.
 * @returns Whether the error names insufficient funds.
 */
function isInsufficientFunds(err: unknown): boolean {
  return /insufficient/i.test(errorText(err));
}

/**
 * Smallest amount an SDK error names, when it refuses an amount as below the
 * minimum for a base-chain address (`… below the minimum of 294 sats …`).
 *
 * @param err - Rejection from the SDK.
 * @returns Whole sats, or `null` when the error is not that refusal.
 */
function minimumOf(err: unknown): number | null {
  const match = /below the minimum of (\d+) sats/i.exec(errorText(err));
  return match === null ? null : Number(match[1]);
}

/**
 * True when an SDK error says a fee quote expired.
 *
 * @param err - Rejection from the SDK.
 * @returns Whether the error names an expired quote.
 */
function isQuoteExpired(err: unknown): boolean {
  return /quote[^.]*expired|expired[^.]*quote/i.test(errorText(err));
}

/**
 * Reason code of an SDK rejection, from the shape of its message. Never
 * returns the text itself. A refused minimum is read by `payFromWallet`
 * itself, since it carries the minimum. The balance moves of a social
 * recovery and of a previous wallet report their failed sends with it too.
 *
 * @param err - Rejection from the SDK.
 * @returns The reason.
 */
export function sdkFailureReason(err: unknown): PayReason {
  const text = errorText(err);
  if (isInsufficientFunds(err)) {
    return 'insufficient';
  }
  if (/expired/i.test(text)) {
    return 'expired';
  }
  if (/no route|route not found|unable to (?:find|route)|failed to (?:find|route)/i.test(text)) {
    return 'no_route';
  }
  if (/timeout|timed out/i.test(text)) {
    return 'timeout';
  }
  if (/^(?:network|connection|connect) error|failed to fetch|networkerror/i.test(text)) {
    return 'network';
  }
  if (/^lnurl error/i.test(text)) {
    return 'lnurl_error';
  }
  return 'sdk_error';
}

/**
 * How a payment request moves, read from the request before the SDK prepares
 * it: an LNURL receiver, a Spark invoice or address, a Lightning request
 * (also a BIP21 URI that offers one), or a base-chain address.
 *
 * @param request - Payment to prepare.
 * @returns The method, or `unknown`.
 */
function methodOf(request: WalletPayRequest): PayMethod {
  if (request.type === 'lnurl') {
    return 'lnurl';
  }
  const text = request.input.trim().toLowerCase();
  const bare = text.replace(/^(?:lightning|bitcoin):/, '');
  if (bare.startsWith('spark')) {
    return 'spark';
  }
  if (bare.startsWith('ln')) {
    return 'lightning';
  }
  if (text.startsWith('bitcoin:')) {
    return /[?&]lightning=/.test(text) ? 'lightning' : 'onchain';
  }
  return /^(?:bc1|tb1|bcrt1|[13mn2])[0-9a-z]{20,}$/.test(bare) ? 'onchain' : 'unknown';
}

/**
 * How long before its expiry a fee quote counts as expired, so a send never
 * reaches the SDK with a quote that runs out on the way.
 */
export const WALLET_QUOTE_MARGIN_MS = 15_000;

/**
 * Resolves with `null` after `ms`, or with the promise's value when it settles first.
 *
 * @param promise - Work to wait for.
 * @param ms - Time limit in milliseconds.
 * @returns The value, or `null` on timeout. Rejects when `promise` rejects first.
 */
async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      resolve(null);
    }, ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * How a payment travels, for its trace spans, from its {@link methodOf}
 * method: an LNURL receiver is paid over Lightning, and a request the method
 * does not know is a short Spark address (`sp1…`) or else counts as base chain.
 *
 * @param request - Payment to prepare.
 * @param method - Its method.
 * @returns `spark`, `lightning`, or `onchain`.
 */
function payRoute(
  request: WalletPayRequest,
  method: PayMethod,
): NonNullable<WalletSpanAttributes['route']> {
  if (request.type === 'lnurl') {
    return 'lightning';
  }
  if (method === 'spark' || method === 'lightning' || method === 'onchain') {
    return method;
  }
  return /^sp(?:rt|t)?1/i.test(request.input.trim()) ? 'spark' : 'onchain';
}

/**
 * Prepares a payment from the in-app wallet and returns its amount and fee for
 * confirmation, checked against a balance read after the wallet has synced.
 * That read also updates the store while it is the latest read; when a newer
 * read already wrote the store, the check uses that newer balance, so the
 * check matches the balance shown. While a newer read is still pending, the
 * check uses this read. When the wallet was still opening and `synced` came during this read, only
 * the balance read after that event decides, and without it the payment is refused (`failed`).
 * While the kept balance or the `syncing` state is shown and that sync failed,
 * the payment is refused (`failed`), and so it is when a wallet that is not ready and shows no kept
 * balance has not synced within {@link WALLET_CONNECT_TIMEOUT_MS}. The returned `send` pays it once and then refreshes
 * the balance while its connection is still the current one. For a
 * base-chain address the balance must cover the amount and the lowest fee,
 * and `send` takes a speed: it refuses a speed the balance does not cover
 * (`insufficient`) and a quote within {@link WALLET_QUOTE_MARGIN_MS} of its
 * expiry (`expired`) without calling the SDK. Never rejects.
 *
 * @param request - Request text to pay, or a receiver that takes an amount.
 * @returns Confirmation with `send`, or why the payment cannot be made.
 */
export async function payFromWallet(request: WalletPayRequest): Promise<WalletPayResult> {
  if (visualPin() === 'repay-e2e-payment' && request.type === 'input') {
    const amount = /(\d+)$/.exec(request.input)?.[1];
    if (amount !== undefined) {
      const amountSats = Number(amount);
      return {
        kind: 'confirm',
        amountSats,
        feeSats: 0,
        method: 'spark',
        send: async () => {
          await fetch('/e2e/wallet-send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ input: request.input, amountSats }),
          });
          return { kind: 'paid' };
        },
      };
    }
  }
  const requestMethod = methodOf(request);
  const requestSats = request.amountSats ?? null;
  const prepareFailure = (
    reason: PayReason,
    error?: unknown,
    feeSats: number | null = null,
  ): PaymentFailure => ({
    stage: 'prepare',
    reason,
    method: requestMethod,
    amountSats: requestSats,
    feeSats,
    ...(error === undefined ? {} : { error }),
  });
  const conn = connection;
  if (conn === null) {
    return { kind: 'unlock', failure: prepareFailure('unlock') };
  }
  const route = payRoute(request, requestMethod);
  let prepared;
  try {
    prepared = await traceWallet('wallet.prepare', () => conn.prepare(request), { route });
  } catch (err: unknown) {
    if (connection !== conn) {
      return { kind: 'failed', failure: prepareFailure('disconnected', err) };
    }
    const minSats = minimumOf(err);
    if (minSats !== null) {
      return { kind: 'belowMinimum', minSats, failure: prepareFailure('below_minimum', err) };
    }
    const reason = sdkFailureReason(err);
    return reason === 'insufficient'
      ? { kind: 'insufficient', failure: prepareFailure('insufficient', err) }
      : { kind: 'failed', failure: prepareFailure(reason, err) };
  }
  const { amountSats, feeSats } = prepared;
  const quote = prepared.onchain;
  const method: PayMethod = quote === undefined ? requestMethod : 'onchain';
  const lowestFeeSats = quote === undefined ? feeSats : Math.min(...Object.values(quote.fees));
  const failureOf = (
    stage: PayStage,
    reason: PayReason,
    chosenFeeSats: number,
    error?: unknown,
  ): PaymentFailure => ({
    stage,
    reason,
    method,
    amountSats,
    feeSats: chosenFeeSats,
    ...(quote === undefined ? {} : { onchainFees: quote.fees }),
    ...(error === undefined ? {} : { error }),
  });
  let spendableFeeSats = 0;
  if (connection !== conn) {
    return { kind: 'failed', failure: failureOf('prepare', 'disconnected', feeSats) };
  }
  try {
    balanceReadCounter += 1;
    const read = balanceReadCounter;
    const { status, keptBalanceSats } = useWalletStore.getState();
    const beganUnsynced = status !== 'ready' && syncedRun !== runCounter;
    const syncedMeanwhile = (): boolean =>
      beganUnsynced && connection === conn && syncedRun === runCounter;
    // Tracked until the balance is written, so an announcement that waits for it sees that balance.
    const reading = trackRead(
      conn.getInfo({ ensureSynced: true }).then(async (answer) => {
        // The answer may be from before that `synced`: the read the event started decides.
        if (syncedMeanwhile()) {
          await withTimeout(syncedRefresh, WALLET_CONNECT_TIMEOUT_MS);
        }
        if (connection === conn && read === balanceReadCounter && !awaitsSync(runCounter)) {
          writtenReadCounter = read;
          markReady(answer.balanceSats, answer.identityPubkey);
        }
        return answer;
      }),
    );
    // The first sync may go on for minutes; a payment does not wait that long to go out unasked.
    const info =
      status === 'ready' || keptBalanceSats !== null
        ? await reading
        : await withTimeout(reading, WALLET_CONNECT_TIMEOUT_MS);
    if (connection !== conn) {
      return { kind: 'failed', failure: failureOf('prepare', 'disconnected', feeSats) };
    }
    if (
      info === null ||
      awaitsSync(runCounter) ||
      (syncedMeanwhile() && writtenReadCounter < read)
    ) {
      // No synced answer in time, or the sync behind it failed: nothing is decided on that balance.
      return { kind: 'failed', failure: failureOf('prepare', 'balance_read', feeSats) };
    }
    let balanceSats = info.balanceSats;
    if (writtenReadCounter > read) {
      /* v8 ignore next -- a newer read of this connection wrote a balance */
      balanceSats = useWalletStore.getState().balanceSats ?? info.balanceSats;
    }
    if (balanceSats < amountSats + lowestFeeSats) {
      return {
        kind: 'insufficient',
        feeSats: lowestFeeSats,
        failure: failureOf('prepare', 'insufficient', lowestFeeSats),
      };
    }
    spendableFeeSats = balanceSats - amountSats;
  } catch (err: unknown) {
    const reason = connection === conn ? 'balance_read' : 'disconnected';
    return { kind: 'failed', failure: failureOf('prepare', reason, feeSats, err) };
  }
  // The prepared method settles a guess from the text, such as a BIP21 URI paid over Lightning.
  const sendRoute = quote !== undefined ? 'onchain' : route === 'onchain' ? 'lightning' : route;
  let sent = false;
  const send = async (speed: OnchainSpeed = 'medium'): Promise<WalletSendResult> => {
    const chosenFeeSats = quote === undefined ? feeSats : quote.fees[speed];
    if (sent) {
      return { kind: 'failed', failure: failureOf('confirm', 'already_sent', chosenFeeSats) };
    }
    if (connection !== conn) {
      return { kind: 'failed', failure: failureOf('confirm', 'disconnected', chosenFeeSats) };
    }
    if (quote !== undefined) {
      if (chosenFeeSats > spendableFeeSats) {
        return {
          kind: 'insufficient',
          failure: failureOf('confirm', 'insufficient', chosenFeeSats),
        };
      }
      if (Date.now() >= quote.expiresAtMs - WALLET_QUOTE_MARGIN_MS) {
        return { kind: 'expired', failure: failureOf('confirm', 'expired', chosenFeeSats) };
      }
    }
    sent = true;
    const session = useAuthStore.getState().session;
    let result: WalletSendResult;
    const recordSent = (): void => {
      logInteraction(
        'payment_sent',
        { amountSats, feeSats: chosenFeeSats, onchain: quote !== undefined },
        session,
      );
    };
    try {
      const sending = traceWallet('wallet.send', () => prepared.send(speed), {
        route: sendRoute,
      });
      const done = await withTimeout(
        sending.then(() => true),
        WALLET_SEND_TIMEOUT_MS,
      );
      if (done === null) {
        // The app stopped waiting, but the SDK may still send it.
        const sentLate = sending.then(
          () => {
            recordSent();
            return true;
          },
          () => false,
        );
        result = {
          kind: 'failed',
          failure: failureOf('send', 'timeout', chosenFeeSats),
          sentLate,
        };
      } else {
        recordSent();
        result = { kind: 'paid' };
      }
    } catch (err: unknown) {
      if (quote !== undefined && isQuoteExpired(err)) {
        result = { kind: 'expired', failure: failureOf('send', 'expired', chosenFeeSats, err) };
      } else {
        const reason = sdkFailureReason(err);
        const failure = failureOf('send', reason, chosenFeeSats, err);
        result =
          reason === 'insufficient'
            ? { kind: 'insufficient', failure }
            : { kind: 'failed', failure };
      }
    }
    if (connection === conn) {
      void refreshWallet();
    }
    return result;
  };
  return quote === undefined
    ? { kind: 'confirm', amountSats, feeSats, method, send }
    : {
        kind: 'confirm',
        amountSats,
        feeSats,
        method,
        onchain: { fees: quote.fees, spendableFeeSats },
        send,
      };
}

/**
 * True when a text names a receiver by address or LNURL, so a parse failure
 * means its server was not reachable from this browser.
 *
 * @param text - Trimmed input.
 * @returns Whether the text looks like `name@domain` or an LNURL.
 */
function isReceiverServerName(text: string): boolean {
  const bare = text.replace(/^lightning:/i, '');
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(bare) || /^lnurl/i.test(bare);
}

/**
 * Reads a pasted payment request or address with the SDK's `parse`. Never rejects.
 *
 * @param text - Text as pasted.
 * @returns What the text pays, or why it cannot be read.
 */
export async function parseWalletInput(text: string): Promise<WalletParseResult> {
  const trimmed = text.trim();
  if (trimmed === '') {
    return { kind: 'invalid' };
  }
  const conn = connection;
  if (conn === null) {
    return { kind: 'unlock' };
  }
  let target: WalletTarget;
  try {
    target = await conn.parse(trimmed);
  } catch {
    if (connection !== conn) {
      return { kind: 'unlock' };
    }
    return isReceiverServerName(trimmed) ? { kind: 'unreachable' } : { kind: 'invalid' };
  }
  if (connection !== conn) {
    return { kind: 'unlock' };
  }
  return { kind: 'target', target };
}

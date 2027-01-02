import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSessionPhrase, peekSessionPhrase, rememberSessionPhrase } from '@/lib/tab-phrase';
import {
  announceReceivedForE2e,
  appHost,
  connectWallet,
  disconnectWallet,
  ensureWalletConnected,
  listenForWalletPhrase,
  getWalletPayment,
  listWalletPayments,
  listWalletReportPayments,
  onIncomingPayment,
  onPaymentReceived,
  parseWalletInput,
  payFromWallet,
  receiveWalletInvoice,
  receiveWalletSparkAddress,
  receiveWalletBitcoinAddress,
  listWalletUnclaimedDeposits,
  claimWalletDeposit,
  onWalletDeposits,
  refreshWallet,
  signWithWallet,
  registerWalletAddress,
  WALLET_RETRY_BASE_MS,
  WALLET_RETRY_CAP_MS,
  WALLET_RETRY_DISCONNECT_WAIT_MS,
  WALLET_RETRY_JITTER,
  WALLET_SEND_TIMEOUT_MS,
  type WalletSdkLoader,
  WALLET_QUOTE_MARGIN_MS,
  WALLET_CONNECT_TIMEOUT_MS,
  WALLET_OPENED_REPORT_WAIT_MS,
  WALLET_RESYNC_WAIT_MS,
  WALLET_SYNC_STALL_MS,
} from '@/lib/wallet/wallet-service';
import {
  type WalletConnection,
  type WalletPayment,
  type WalletPreparedPayment,
  type WalletSdk,
  type WalletTarget,
} from '@/lib/wallet/wallet-sdk';
import type { Account } from '@/lib/api-types';
import { captureMessage } from '@sentry/nextjs';
import { logInteraction } from '@/lib/interaction-log';
import { traceWallet } from '@/lib/sentry';
import { useAuthStore } from '@/stores/auth-store';
import { KEY_MATERIAL, expectNoKeyMaterial } from '@/__tests__/lib/wallet/key-material';

vi.mock('@/lib/interaction-log', () => ({ logInteraction: vi.fn() }));
vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn() }));
vi.mock('@/lib/sentry', () => ({
  traceWallet: vi.fn((_name: string, work: () => Promise<unknown>) => work()),
}));
import { useWalletStore } from '@/stores/wallet-store';

const MNEMONIC =
  'abandon ability able about above absent absorb abstract absurd abuse access accident';
const API_KEY = 'test-breez-api-key';
const IDENTITY = `02${'a'.repeat(64)}`;
const SPARK_ADDRESS = 'spark1qexampleaddress';
const INVOICE = 'lnbc1pexampleinvoice';
const MINTED = {
  invoice: INVOICE,
  createdAtMs: 1_800_000_000_000,
  expiresAtMs: 1_800_003_600_000,
};
const SIGNATURE = 'cd'.repeat(32);

/** The fake wallet's static Bitcoin deposit address. */
const BITCOIN_ADDRESS = 'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr';

/** One open deposit of the fake wallet. */
const DEPOSIT = {
  txid: 'ab'.repeat(32),
  vout: 0,
  amountSats: 50_000,
  done: false,
  maxClaimFeeSats: null,
};

const sdkImport = vi.hoisted(() =>
  vi.fn(async () => {
    throw new Error('real SDK must not load');
  }),
);

vi.mock('@breeztech/breez-sdk-spark/web', () => ({
  default: () => sdkImport(),
}));

const ORIGINAL_BREEZ = process.env.NEXT_PUBLIC_BREEZ_API_KEY;

/**
 * A wallet SDK around a fake `connect`; the offline signer is not used here.
 *
 * @param connect - The fake connect.
 * @returns The SDK.
 */
function sdkOf(connect: unknown): WalletSdk {
  return {
    connect: connect as WalletSdk['connect'],
    identityPubkey: vi.fn(),
    signAddressLookup: vi.fn(),
  };
}

/** Settings methods required by a hand-written successful wallet connection. */
function settingsMethods(): Pick<WalletConnection, 'getUserSettings' | 'updateUserSettings'> {
  return {
    getUserSettings: vi.fn(async () => ({
      sparkPrivateModeEnabled: true,
      sparkMasterIdentityPublicKey: null,
    })),
    updateUserSettings: vi.fn(async () => undefined),
  };
}

function createFakeSdk(overrides?: {
  connect?: WalletSdk['connect'];
  getInfo?: WalletConnection['getInfo'];
  getUserSettings?: WalletConnection['getUserSettings'];
  updateUserSettings?: WalletConnection['updateUserSettings'];
  addEventListener?: WalletConnection['addEventListener'];
  disconnect?: WalletConnection['disconnect'];
}): {
  loadSdk: WalletSdkLoader;
  connection: {
    getInfo: ReturnType<typeof vi.fn>;
    syncWallet: ReturnType<typeof vi.fn>;
    getUserSettings: ReturnType<typeof vi.fn>;
    updateUserSettings: ReturnType<typeof vi.fn>;
    addEventListener: ReturnType<typeof vi.fn>;
    registerAddress: ReturnType<typeof vi.fn>;
    listPayments: ReturnType<typeof vi.fn>;
    getPayment: ReturnType<typeof vi.fn>;
    listReportPayments: ReturnType<typeof vi.fn>;
    receiveSparkAddress: ReturnType<typeof vi.fn>;
    receiveLightningInvoice: ReturnType<typeof vi.fn>;
    receiveBitcoinAddress: ReturnType<typeof vi.fn>;
    listUnclaimedDeposits: ReturnType<typeof vi.fn>;
    claimDeposit: ReturnType<typeof vi.fn>;
    signMessage: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  };
  connect: ReturnType<typeof vi.fn>;
  listeners: Array<(event: { type: string }) => void>;
} {
  const listeners: Array<(event: { type: string }) => void> = [];
  const connection = {
    getInfo: vi.fn(
      overrides?.getInfo ??
        (async () => ({
          balanceSats: 21_000,
          identityPubkey: IDENTITY,
        })),
    ),
    // A sync that hangs, unless a test says how it ends.
    syncWallet: vi.fn(() => new Promise<void>(() => undefined)),
    getUserSettings: vi.fn(
      overrides?.getUserSettings ??
        (async () => ({
          sparkPrivateModeEnabled: true,
          sparkMasterIdentityPublicKey: null,
        })),
    ),
    updateUserSettings: vi.fn(overrides?.updateUserSettings ?? (async () => undefined)),
    addEventListener: vi.fn(
      overrides?.addEventListener ??
        (async (onEvent: (event: { type: string }) => void) => {
          listeners.push(onEvent);
          return 'listener-1';
        }),
    ),
    registerAddress: vi.fn(async () => undefined),
    listPayments: vi.fn(async () => []),
    getPayment: vi.fn(),
    listReportPayments: vi.fn(async () => []),
    receiveSparkAddress: vi.fn(async () => SPARK_ADDRESS),
    receiveLightningInvoice: vi.fn(async () => MINTED),
    receiveBitcoinAddress: vi.fn(async () => BITCOIN_ADDRESS),
    listUnclaimedDeposits: vi.fn(async () => [DEPOSIT]),
    claimDeposit: vi.fn(async () => undefined),
    signMessage: vi.fn(async () => ({ pubkey: IDENTITY, signature: SIGNATURE })),
    disconnect: vi.fn(overrides?.disconnect ?? (async () => undefined)),
  };
  const connect = vi.fn(
    overrides?.connect ?? (async () => connection as unknown as WalletConnection),
  );
  const loadSdk: WalletSdkLoader = vi.fn(async () => sdkOf(connect));
  return { loadSdk, connection, connect, listeners };
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_BREEZ_API_KEY = API_KEY;
  clearSessionPhrase();
  window.localStorage.removeItem('21gifts.wallet-kept');
  useWalletStore.getState().reset();
  useAuthStore.setState({ session: null, account: null, wrongAccount: false });
  sdkImport.mockClear();
  vi.mocked(captureMessage).mockClear();
  vi.mocked(logInteraction).mockClear();
});

/** Cause fields a wallet-open report carries besides the reason. */
interface WalletOpenCause {
  stage: 'sdk_load' | 'connect' | 'first_sync' | 'deadline';
  errorName: string | null;
  errorCode: string | null;
  causeKind: string | null;
  elapsedMs: number;
  connectMs: number | null;
  online: boolean;
  visibility: DocumentVisibilityState;
  hidden: boolean;
}

/**
 * Asserts that exactly one wallet-open failure was reported, with `reason`
 * and, when given, these cause fields in both the error report and the
 * member event.
 *
 * @param reason - Expected reason.
 * @param cause - Expected cause fields; the rest are not checked.
 */
function expectWalletOpenReport(
  reason: 'timeout' | 'error',
  cause: Partial<WalletOpenCause> = {},
): void {
  // The tags repeat the cause fields that are given, `none` for a missing value.
  const tag = (value: string | null | undefined): string | undefined =>
    value === undefined ? undefined : (value ?? 'none');
  const tags = Object.fromEntries(
    Object.entries({
      wallet_open_reason: reason,
      wallet_open_stage: cause.stage,
      wallet_open_error: tag(cause.errorName),
      wallet_open_error_code: tag(cause.errorCode),
      wallet_open_cause: tag(cause.causeKind),
      wallet_open_online: cause.online,
      wallet_open_visibility: cause.visibility,
    }).filter(([, value]) => value !== undefined),
  );
  expect(captureMessage).toHaveBeenCalledTimes(1);
  expect(captureMessage).toHaveBeenCalledWith('Wallet did not open', {
    level: 'error',
    fingerprint: ['wallet-open-failed', reason],
    tags: expect.objectContaining(tags) as Record<string, unknown>,
    extra: expect.objectContaining(cause) as Record<string, unknown>,
  });
  expect(logInteraction).toHaveBeenCalledWith(
    'wallet_open_failed',
    expect.objectContaining({ reason, ...cause }),
  );
}

afterEach(async () => {
  vi.useRealTimers();
  await disconnectWallet();
  clearSessionPhrase();
  if (ORIGINAL_BREEZ === undefined) {
    delete process.env.NEXT_PUBLIC_BREEZ_API_KEY;
  } else {
    process.env.NEXT_PUBLIC_BREEZ_API_KEY = ORIGINAL_BREEZ;
  }
  useWalletStore.getState().reset();
});

describe('connectWallet', () => {
  it('moves to connecting then ready with balance and identity', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection } = createFakeSdk();
    const statuses: string[] = [];
    const unsub = useWalletStore.subscribe((state) => {
      statuses.push(state.status);
    });
    await expect(connectWallet(loadSdk)).resolves.toBeUndefined();
    unsub();
    expect(statuses).toContain('connecting');
    expect(useWalletStore.getState()).toMatchObject({
      status: 'ready',
      balanceSats: 21_000,
      identityPubkey: IDENTITY,
    });
    expect(connection.getInfo).toHaveBeenCalledWith({ ensureSynced: true });
  });

  it('enables private mode and grants a valid viewer once without delaying ready', async () => {
    const viewerPublicKey = `03${'b'.repeat(64)}`;
    useAuthStore.setState({
      session: 'sess',
      account: { walletViewerPublicKey: viewerPublicKey } as Account,
    });
    rememberSessionPhrase(MNEMONIC);
    let releaseSettings!: () => void;
    const settings = new Promise<{
      sparkPrivateModeEnabled: boolean;
      sparkMasterIdentityPublicKey: string | null;
    }>((resolve) => {
      releaseSettings = () => {
        resolve({ sparkPrivateModeEnabled: false, sparkMasterIdentityPublicKey: IDENTITY });
      };
    });
    const { loadSdk, connection } = createFakeSdk({ getUserSettings: () => settings });

    await connectWallet(loadSdk);
    expect(useWalletStore.getState().status).toBe('ready');
    expect(connection.updateUserSettings).not.toHaveBeenCalled();

    releaseSettings();
    await vi.waitFor(() => {
      expect(connection.updateUserSettings.mock.calls).toEqual([
        [{ sparkPrivateModeEnabled: true }],
        [
          {
            sparkMasterIdentityPublicKey: { type: 'set', publicKey: viewerPublicKey },
          },
        ],
      ]);
    });
    expect(connection.getUserSettings).toHaveBeenCalledTimes(1);
  });

  it("grants the current viewer when login's /me refresh changes A to B and back to A", async () => {
    useAuthStore.setState({ session: 'sess', account: {} as Account });
    rememberSessionPhrase(MNEMONIC);
    let sdkViewerPublicKey = IDENTITY;
    const updateUserSettings = vi.fn<WalletConnection['updateUserSettings']>(async (update) => {
      if (update.sparkMasterIdentityPublicKey !== undefined) {
        sdkViewerPublicKey = update.sparkMasterIdentityPublicKey.publicKey;
      }
    });
    const { loadSdk, connection } = createFakeSdk({
      getUserSettings: async () => ({
        sparkPrivateModeEnabled: true,
        sparkMasterIdentityPublicKey: sdkViewerPublicKey,
      }),
      updateUserSettings,
    });
    await connectWallet(loadSdk);
    await vi.waitFor(() => {
      expect(connection.getUserSettings).toHaveBeenCalledTimes(1);
    });

    const viewerPublicKey = `03${'b'.repeat(64)}`;
    useAuthStore.getState().setAccount({ walletViewerPublicKey: viewerPublicKey } as Account);
    await vi.waitFor(() => {
      expect(connection.updateUserSettings).toHaveBeenCalledWith({
        sparkMasterIdentityPublicKey: { type: 'set', publicKey: viewerPublicKey },
      });
    });

    useAuthStore.getState().setAccount({ walletViewerPublicKey: viewerPublicKey } as Account);
    await Promise.resolve();
    expect(connection.getUserSettings).toHaveBeenCalledTimes(2);
    expect(connection.updateUserSettings).toHaveBeenCalledTimes(1);

    const nextViewerPublicKey = `02${'c'.repeat(64)}`;
    useAuthStore.getState().setAccount({
      walletViewerPublicKey: nextViewerPublicKey,
    } as Account);
    await vi.waitFor(() => {
      expect(connection.updateUserSettings).toHaveBeenCalledTimes(2);
    });
    useAuthStore.getState().setAccount({ walletViewerPublicKey: viewerPublicKey } as Account);
    await vi.waitFor(() => {
      expect(connection.updateUserSettings).toHaveBeenCalledTimes(3);
    });
    expect(connection.getUserSettings).toHaveBeenCalledTimes(4);
    expect(connection.updateUserSettings.mock.calls).toEqual([
      [
        {
          sparkMasterIdentityPublicKey: { type: 'set', publicKey: viewerPublicKey },
        },
      ],
      [
        {
          sparkMasterIdentityPublicKey: { type: 'set', publicKey: nextViewerPublicKey },
        },
      ],
      [
        {
          sparkMasterIdentityPublicKey: { type: 'set', publicKey: viewerPublicKey },
        },
      ],
    ]);
  });

  it('serializes A to B while the A viewer update is still running', async () => {
    const viewerA = `03${'b'.repeat(64)}`;
    const viewerB = `02${'c'.repeat(64)}`;
    useAuthStore.setState({
      session: 'sess',
      account: { walletViewerPublicKey: viewerA } as Account,
    });
    rememberSessionPhrase(MNEMONIC);
    let sdkViewerPublicKey = IDENTITY;
    let releaseViewerA!: () => void;
    const viewerAUpdate = new Promise<void>((resolve) => {
      releaseViewerA = resolve;
    });
    const updateUserSettings = vi.fn<WalletConnection['updateUserSettings']>(async (update) => {
      const viewer = update.sparkMasterIdentityPublicKey;
      if (viewer === undefined) {
        return;
      }
      if (viewer.publicKey === viewerA) {
        await viewerAUpdate;
      }
      sdkViewerPublicKey = viewer.publicKey;
    });
    const { loadSdk, connection } = createFakeSdk({
      getUserSettings: async () => ({
        sparkPrivateModeEnabled: true,
        sparkMasterIdentityPublicKey: sdkViewerPublicKey,
      }),
      updateUserSettings,
    });

    await connectWallet(loadSdk);
    await vi.waitFor(() => {
      expect(connection.updateUserSettings).toHaveBeenCalledWith({
        sparkMasterIdentityPublicKey: { type: 'set', publicKey: viewerA },
      });
    });
    useAuthStore.getState().setAccount({ walletViewerPublicKey: viewerB } as Account);
    await Promise.resolve();

    expect(connection.getUserSettings).toHaveBeenCalledTimes(1);
    expect(connection.updateUserSettings).toHaveBeenCalledTimes(1);

    releaseViewerA();
    await vi.waitFor(() => {
      expect(connection.updateUserSettings).toHaveBeenLastCalledWith({
        sparkMasterIdentityPublicKey: { type: 'set', publicKey: viewerB },
      });
    });
    expect(connection.getUserSettings).toHaveBeenCalledTimes(2);
    expect(sdkViewerPublicKey).toBe(viewerB);
  });

  it('stops after a stale private-mode update rejects', async () => {
    const viewerPublicKey = `03${'b'.repeat(64)}`;
    useAuthStore.setState({
      session: 'sess',
      account: { walletViewerPublicKey: viewerPublicKey } as Account,
    });
    rememberSessionPhrase(MNEMONIC);
    let rejectPrivateMode!: (error: Error) => void;
    const privateModeUpdate = new Promise<void>((_resolve, reject) => {
      rejectPrivateMode = reject;
    });
    const stale = createFakeSdk({
      getUserSettings: async () => ({
        sparkPrivateModeEnabled: false,
        sparkMasterIdentityPublicKey: IDENTITY,
      }),
      updateUserSettings: () => privateModeUpdate,
    });
    await connectWallet(stale.loadSdk);
    await vi.waitFor(() => {
      expect(stale.connection.updateUserSettings).toHaveBeenCalledWith({
        sparkPrivateModeEnabled: true,
      });
    });

    const current = createFakeSdk({
      getUserSettings: async () => ({
        sparkPrivateModeEnabled: true,
        sparkMasterIdentityPublicKey: viewerPublicKey,
      }),
    });
    await connectWallet(current.loadSdk);
    rejectPrivateMode(new Error('stale private-mode update failed'));

    await vi.waitFor(() => {
      expect(current.connection.getUserSettings).toHaveBeenCalledTimes(1);
    });
    expect(stale.connection.updateUserSettings).toHaveBeenCalledTimes(1);
    expect(current.connection.updateUserSettings).not.toHaveBeenCalled();
    expect(captureMessage).not.toHaveBeenCalled();
  });

  it('stops after a stale viewer update rejects and skips its queued settings run', async () => {
    const viewerA = `03${'b'.repeat(64)}`;
    const viewerB = `02${'c'.repeat(64)}`;
    useAuthStore.setState({
      session: 'sess',
      account: { walletViewerPublicKey: viewerA } as Account,
    });
    rememberSessionPhrase(MNEMONIC);
    let rejectViewer!: (error: Error) => void;
    const viewerUpdate = new Promise<void>((_resolve, reject) => {
      rejectViewer = reject;
    });
    const stale = createFakeSdk({
      getUserSettings: async () => ({
        sparkPrivateModeEnabled: true,
        sparkMasterIdentityPublicKey: IDENTITY,
      }),
      updateUserSettings: () => viewerUpdate,
    });
    await connectWallet(stale.loadSdk);
    await vi.waitFor(() => {
      expect(stale.connection.updateUserSettings).toHaveBeenCalledTimes(1);
    });
    useAuthStore.getState().setAccount({ walletViewerPublicKey: viewerB } as Account);

    const current = createFakeSdk({
      getUserSettings: async () => ({
        sparkPrivateModeEnabled: true,
        sparkMasterIdentityPublicKey: viewerB,
      }),
    });
    await connectWallet(current.loadSdk);
    rejectViewer(new Error('stale viewer update failed'));

    await vi.waitFor(() => {
      expect(current.connection.getUserSettings).toHaveBeenCalledTimes(1);
    });
    expect(stale.connection.getUserSettings).toHaveBeenCalledTimes(1);
    expect(stale.connection.updateUserSettings).toHaveBeenCalledTimes(1);
    expect(current.connection.updateUserSettings).not.toHaveBeenCalled();
    expect(captureMessage).not.toHaveBeenCalled();
  });

  it('does not let a pending stale settings read block the replacement viewer', async () => {
    vi.useFakeTimers();
    const viewerA = `03${'b'.repeat(64)}`;
    const viewerB = `02${'c'.repeat(64)}`;
    useAuthStore.setState({
      session: 'sess',
      account: { walletViewerPublicKey: viewerA } as Account,
    });
    rememberSessionPhrase(MNEMONIC);
    const staleSettings = new Promise<{
      sparkPrivateModeEnabled: boolean;
      sparkMasterIdentityPublicKey: string | null;
    }>(() => undefined);
    const stale = createFakeSdk({ getUserSettings: () => staleSettings });
    await connectWallet(stale.loadSdk);
    await vi.advanceTimersByTimeAsync(0);
    expect(stale.connection.getUserSettings).toHaveBeenCalledTimes(1);

    let currentSdkViewer = IDENTITY;
    const current = createFakeSdk({
      getUserSettings: async () => ({
        sparkPrivateModeEnabled: true,
        sparkMasterIdentityPublicKey: currentSdkViewer,
      }),
      updateUserSettings: async (update) => {
        if (update.sparkMasterIdentityPublicKey !== undefined) {
          currentSdkViewer = update.sparkMasterIdentityPublicKey.publicKey;
        }
      },
    });
    await connectWallet(current.loadSdk);
    useAuthStore.getState().setAccount({ walletViewerPublicKey: viewerB } as Account);
    await Promise.resolve();

    expect(stale.connection.updateUserSettings).not.toHaveBeenCalled();
    expect(current.connection.getUserSettings).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(WALLET_RETRY_DISCONNECT_WAIT_MS);

    expect(current.connection.updateUserSettings.mock.calls).toEqual([
      [
        {
          sparkMasterIdentityPublicKey: { type: 'set', publicKey: viewerB },
        },
      ],
    ]);
    expect(current.connection.getUserSettings).toHaveBeenCalledTimes(2);
    expect(stale.connection.getUserSettings).toHaveBeenCalledTimes(1);
    expect(stale.connection.updateUserSettings).not.toHaveBeenCalled();
    expect(currentSdkViewer).toBe(viewerB);
    expect(captureMessage).not.toHaveBeenCalled();
  });

  it('reapplies the current viewer after an abandoned stale viewer write succeeds', async () => {
    vi.useFakeTimers();
    const viewerA = `03${'b'.repeat(64)}`;
    const viewerB = `02${'c'.repeat(64)}`;
    useAuthStore.setState({
      session: 'sess',
      account: { walletViewerPublicKey: viewerA } as Account,
    });
    rememberSessionPhrase(MNEMONIC);
    let sdkViewerPublicKey = IDENTITY;
    let releaseViewerA!: () => void;
    const viewerAUpdate = new Promise<void>((resolve) => {
      releaseViewerA = resolve;
    });
    const stale = createFakeSdk({
      getUserSettings: async () => ({
        sparkPrivateModeEnabled: true,
        sparkMasterIdentityPublicKey: sdkViewerPublicKey,
      }),
      updateUserSettings: async (update) => {
        const viewer = update.sparkMasterIdentityPublicKey;
        if (viewer !== undefined) {
          await viewerAUpdate;
          sdkViewerPublicKey = viewer.publicKey;
        }
      },
    });
    await connectWallet(stale.loadSdk);
    await vi.advanceTimersByTimeAsync(0);
    expect(stale.connection.updateUserSettings).toHaveBeenCalledWith({
      sparkMasterIdentityPublicKey: { type: 'set', publicKey: viewerA },
    });

    useAuthStore.getState().setAccount({ walletViewerPublicKey: viewerB } as Account);
    const current = createFakeSdk({
      getUserSettings: async () => ({
        sparkPrivateModeEnabled: true,
        sparkMasterIdentityPublicKey: sdkViewerPublicKey,
      }),
      updateUserSettings: async (update) => {
        if (update.sparkMasterIdentityPublicKey !== undefined) {
          sdkViewerPublicKey = update.sparkMasterIdentityPublicKey.publicKey;
        }
      },
    });
    await connectWallet(current.loadSdk);
    await vi.advanceTimersByTimeAsync(WALLET_RETRY_DISCONNECT_WAIT_MS);
    expect(current.connection.updateUserSettings).toHaveBeenLastCalledWith({
      sparkMasterIdentityPublicKey: { type: 'set', publicKey: viewerB },
    });
    expect(sdkViewerPublicKey).toBe(viewerB);

    releaseViewerA();
    await vi.advanceTimersByTimeAsync(0);

    expect(current.connection.updateUserSettings.mock.calls).toEqual([
      [
        {
          sparkMasterIdentityPublicKey: { type: 'set', publicKey: viewerB },
        },
      ],
      [
        {
          sparkMasterIdentityPublicKey: { type: 'set', publicKey: viewerB },
        },
      ],
    ]);
    expect(sdkViewerPublicKey).toBe(viewerB);
    expect(captureMessage).not.toHaveBeenCalled();
  });

  it('does not report a failed read from the repair after an abandoned stale viewer write succeeds', async () => {
    vi.useFakeTimers();
    const viewerA = `03${'b'.repeat(64)}`;
    const viewerB = `02${'c'.repeat(64)}`;
    useAuthStore.setState({
      session: 'sess',
      account: { walletViewerPublicKey: viewerA } as Account,
    });
    rememberSessionPhrase(MNEMONIC);
    let releaseViewerA!: () => void;
    const viewerAUpdate = new Promise<void>((resolve) => {
      releaseViewerA = resolve;
    });
    const stale = createFakeSdk({
      getUserSettings: async () => ({
        sparkPrivateModeEnabled: true,
        sparkMasterIdentityPublicKey: IDENTITY,
      }),
      updateUserSettings: () => viewerAUpdate,
    });
    await connectWallet(stale.loadSdk);
    await vi.advanceTimersByTimeAsync(0);
    expect(stale.connection.updateUserSettings).toHaveBeenCalledWith({
      sparkMasterIdentityPublicKey: { type: 'set', publicKey: viewerA },
    });

    useAuthStore.getState().setAccount({ walletViewerPublicKey: viewerB } as Account);
    let currentSettingsReads = 0;
    const current = createFakeSdk({
      getUserSettings: async () => {
        currentSettingsReads += 1;
        if (currentSettingsReads === 2) {
          throw new Error('silent repair read failed');
        }
        return {
          sparkPrivateModeEnabled: true,
          sparkMasterIdentityPublicKey: viewerB,
        };
      },
    });
    await connectWallet(current.loadSdk);
    await vi.advanceTimersByTimeAsync(WALLET_RETRY_DISCONNECT_WAIT_MS);

    releaseViewerA();
    await vi.advanceTimersByTimeAsync(0);

    expect(current.connection.getUserSettings).toHaveBeenCalledTimes(2);
    expect(captureMessage).not.toHaveBeenCalled();
  });

  it('swallows a rejection after a stale settings call is abandoned', async () => {
    vi.useFakeTimers();
    useAuthStore.setState({ session: 'sess', account: {} as Account });
    rememberSessionPhrase(MNEMONIC);
    let rejectStaleSettings!: (error: Error) => void;
    const staleSettings = new Promise<{
      sparkPrivateModeEnabled: boolean;
      sparkMasterIdentityPublicKey: string | null;
    }>((_resolve, reject) => {
      rejectStaleSettings = reject;
    });
    const stale = createFakeSdk({ getUserSettings: () => staleSettings });
    await connectWallet(stale.loadSdk);
    await vi.advanceTimersByTimeAsync(0);

    const current = createFakeSdk();
    await connectWallet(current.loadSdk);
    await vi.advanceTimersByTimeAsync(WALLET_RETRY_DISCONNECT_WAIT_MS);
    rejectStaleSettings(new Error('late stale settings failure'));
    await Promise.resolve();

    expect(current.connection.getUserSettings).toHaveBeenCalledTimes(1);
    expect(captureMessage).not.toHaveBeenCalled();
  });

  it.each([null, undefined, '', '02ABCDEF', `02${'a'.repeat(63)}`, `02${'g'.repeat(64)}`])(
    'never changes or unsets the viewer for invalid /me value %s',
    async (walletViewerPublicKey) => {
      useAuthStore.setState({
        session: 'sess',
        account: { walletViewerPublicKey } as Account,
      });
      rememberSessionPhrase(MNEMONIC);
      const { loadSdk, connection } = createFakeSdk({
        getUserSettings: async () => ({
          sparkPrivateModeEnabled: true,
          sparkMasterIdentityPublicKey: IDENTITY,
        }),
      });
      await connectWallet(loadSdk);
      await vi.waitFor(() => {
        expect(connection.getUserSettings).toHaveBeenCalledTimes(1);
      });
      expect(connection.updateUserSettings).not.toHaveBeenCalled();
    },
  );

  it('leaves already-safe settings unchanged', async () => {
    const viewerPublicKey = `03${'b'.repeat(64)}`;
    useAuthStore.setState({
      session: 'sess',
      account: { walletViewerPublicKey: viewerPublicKey } as Account,
    });
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection } = createFakeSdk({
      getUserSettings: async () => ({
        sparkPrivateModeEnabled: true,
        sparkMasterIdentityPublicKey: viewerPublicKey,
      }),
    });
    await connectWallet(loadSdk);
    await vi.waitFor(() => {
      expect(connection.getUserSettings).toHaveBeenCalledTimes(1);
    });
    expect(connection.updateUserSettings).not.toHaveBeenCalled();
  });

  it('reports a settings read failure without key material', async () => {
    const viewerPublicKey = KEY_MATERIAL[2]![1];
    useAuthStore.setState({
      session: 'sess',
      account: { walletViewerPublicKey: viewerPublicKey } as Account,
    });
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk } = createFakeSdk({
      getUserSettings: async () => {
        throw new Error(`Network error: ${viewerPublicKey} ${KEY_MATERIAL[4]![1]}`);
      },
    });
    await connectWallet(loadSdk);
    await vi.waitFor(() => {
      expect(captureMessage).toHaveBeenCalledWith('Wallet settings not updated', {
        level: 'error',
        fingerprint: ['wallet-settings-failed', 'read'],
        tags: {
          wallet_settings_stage: 'read',
          wallet_settings_error: 'Error',
          wallet_settings_error_code: 'network',
          wallet_settings_cause: 'sdk_network',
        },
        extra: {
          stage: 'read',
          errorName: 'Error',
          errorCode: 'network',
          causeKind: 'sdk_network',
        },
      });
    });
    expectNoKeyMaterial(JSON.stringify(vi.mocked(captureMessage).mock.calls));
  });

  it('still attempts the viewer after private-mode failure and reports only safe fields', async () => {
    const viewerPublicKey = `03${'b'.repeat(64)}`;
    useAuthStore.setState({
      session: 'sess',
      account: { walletViewerPublicKey: viewerPublicKey } as Account,
    });
    rememberSessionPhrase(MNEMONIC);
    const update = vi
      .fn<WalletConnection['updateUserSettings']>()
      .mockRejectedValueOnce(new Error(KEY_MATERIAL[4]![1]))
      .mockResolvedValueOnce(undefined);
    const { loadSdk, connection } = createFakeSdk({
      getUserSettings: async () => ({
        sparkPrivateModeEnabled: false,
        sparkMasterIdentityPublicKey: IDENTITY,
      }),
      updateUserSettings: update,
    });
    await connectWallet(loadSdk);
    await vi.waitFor(() => {
      expect(connection.updateUserSettings).toHaveBeenCalledTimes(2);
    });
    expect(connection.updateUserSettings).toHaveBeenLastCalledWith({
      sparkMasterIdentityPublicKey: { type: 'set', publicKey: viewerPublicKey },
    });
    expect(captureMessage).toHaveBeenCalledWith(
      'Wallet settings not updated',
      expect.objectContaining({
        fingerprint: ['wallet-settings-failed', 'private_mode'],
      }),
    );
    expectNoKeyMaterial(JSON.stringify(vi.mocked(captureMessage).mock.calls));
  });

  it('reports a recorded private-mode failure when the following viewer call is abandoned', async () => {
    vi.useFakeTimers();
    const viewerPublicKey = `03${'b'.repeat(64)}`;
    useAuthStore.setState({
      session: 'sess',
      account: { walletViewerPublicKey: viewerPublicKey } as Account,
    });
    rememberSessionPhrase(MNEMONIC);
    const viewerUpdate = new Promise<void>(() => undefined);
    const stale = createFakeSdk({
      getUserSettings: async () => ({
        sparkPrivateModeEnabled: false,
        sparkMasterIdentityPublicKey: IDENTITY,
      }),
      updateUserSettings: async (update) => {
        if (update.sparkPrivateModeEnabled) {
          throw new Error('private mode failed');
        }
        return viewerUpdate;
      },
    });
    await connectWallet(stale.loadSdk);
    await vi.advanceTimersByTimeAsync(0);
    expect(stale.connection.updateUserSettings).toHaveBeenCalledTimes(2);

    const current = createFakeSdk({
      getUserSettings: async () => ({
        sparkPrivateModeEnabled: true,
        sparkMasterIdentityPublicKey: viewerPublicKey,
      }),
    });
    await connectWallet(current.loadSdk);
    await vi.advanceTimersByTimeAsync(WALLET_RETRY_DISCONNECT_WAIT_MS);

    expect(captureMessage).toHaveBeenCalledTimes(1);
    expect(captureMessage).toHaveBeenCalledWith(
      'Wallet settings not updated',
      expect.objectContaining({ fingerprint: ['wallet-settings-failed', 'private_mode'] }),
    );
    expect(current.connection.getUserSettings).toHaveBeenCalledTimes(1);
    expect(current.connection.updateUserSettings).not.toHaveBeenCalled();
  });

  it('reports a viewer update failure for retry on the next connection', async () => {
    const viewerPublicKey = `03${'b'.repeat(64)}`;
    useAuthStore.setState({
      session: 'sess',
      account: { walletViewerPublicKey: viewerPublicKey } as Account,
    });
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk } = createFakeSdk({
      getUserSettings: async () => ({
        sparkPrivateModeEnabled: true,
        sparkMasterIdentityPublicKey: IDENTITY,
      }),
      updateUserSettings: async () => {
        throw new Error(KEY_MATERIAL[4]![1]);
      },
    });
    await connectWallet(loadSdk);
    await vi.waitFor(() => {
      expect(captureMessage).toHaveBeenCalledWith(
        'Wallet settings not updated',
        expect.objectContaining({ fingerprint: ['wallet-settings-failed', 'viewer'] }),
      );
    });
    expectNoKeyMaterial(JSON.stringify(vi.mocked(captureMessage).mock.calls));
  });

  it('reports only the first stage when both safe settings updates fail', async () => {
    const viewerPublicKey = `03${'b'.repeat(64)}`;
    useAuthStore.setState({
      session: 'sess',
      account: { walletViewerPublicKey: viewerPublicKey } as Account,
    });
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection } = createFakeSdk({
      getUserSettings: async () => ({
        sparkPrivateModeEnabled: false,
        sparkMasterIdentityPublicKey: IDENTITY,
      }),
      updateUserSettings: async () => {
        throw new Error('settings failed');
      },
    });
    await connectWallet(loadSdk);
    await vi.waitFor(() => {
      expect(connection.updateUserSettings).toHaveBeenCalledTimes(2);
    });
    expect(captureMessage).toHaveBeenCalledTimes(1);
    expect(captureMessage).toHaveBeenCalledWith(
      'Wallet settings not updated',
      expect.objectContaining({ fingerprint: ['wallet-settings-failed', 'private_mode'] }),
    );
  });

  it('stays connecting until the synchronized first read resolves', async () => {
    rememberSessionPhrase(MNEMONIC);
    let resolveInfo!: (info: { balanceSats: number; identityPubkey: string }) => void;
    const { loadSdk, connection } = createFakeSdk({
      getInfo: () =>
        new Promise<{ balanceSats: number; identityPubkey: string }>((resolve) => {
          resolveInfo = resolve;
        }),
    });
    const pending = connectWallet(loadSdk);
    await vi.waitFor(() => {
      expect(connection.getInfo).toHaveBeenCalledWith({ ensureSynced: true });
    });
    expect(useWalletStore.getState().status).toBe('connecting');
    resolveInfo({ balanceSats: 21_000, identityPubkey: IDENTITY });
    await expect(pending).resolves.toBeUndefined();
    expect(useWalletStore.getState().status).toBe('ready');
  });

  describe('connect attempt timeout', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('keeps a slow download connecting, with no deadline while it runs', async () => {
      rememberSessionPhrase(MNEMONIC);
      const loadSdk: WalletSdkLoader = vi.fn(() => new Promise<WalletSdk>(() => undefined));
      void connectWallet(loadSdk);
      await vi.advanceTimersByTimeAsync(0);
      expect(loadSdk).toHaveBeenCalledTimes(1);
      expect(useWalletStore.getState()).toMatchObject({ status: 'connecting', downloading: true });
      expect(vi.getTimerCount()).toBe(0);
      await vi.advanceTimersByTimeAsync(10 * WALLET_CONNECT_TIMEOUT_MS);
      expect(useWalletStore.getState()).toMatchObject({ status: 'connecting', downloading: true });
      expect(captureMessage).not.toHaveBeenCalled();
      expect(loadSdk).toHaveBeenCalledTimes(1);
    });

    it('starts the deadline once the download has finished', async () => {
      rememberSessionPhrase(MNEMONIC);
      let finishDownload!: (sdk: WalletSdk) => void;
      const loadSdk: WalletSdkLoader = vi.fn(
        () =>
          new Promise<WalletSdk>((resolve) => {
            finishDownload = resolve;
          }),
      );
      const connect = vi.fn(() => new Promise<WalletConnection>(() => undefined));
      const pending = connectWallet(loadSdk);
      await vi.advanceTimersByTimeAsync(5 * WALLET_CONNECT_TIMEOUT_MS);
      expect(connect).not.toHaveBeenCalled();
      finishDownload({ connect } as unknown as WalletSdk);
      await vi.advanceTimersByTimeAsync(0);
      expect(connect).toHaveBeenCalledTimes(1);
      expect(useWalletStore.getState()).toMatchObject({ status: 'connecting', downloading: false });
      await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS - 1);
      expect(useWalletStore.getState().status).toBe('connecting');
      await vi.advanceTimersByTimeAsync(1);
      await expect(pending).resolves.toBeUndefined();
      expect(useWalletStore.getState().status).toBe('error');
      expectWalletOpenReport('timeout');
    });

    it('sets error when connect never settles', async () => {
      rememberSessionPhrase(MNEMONIC);
      const { loadSdk } = createFakeSdk({
        connect: () => new Promise<WalletConnection>(() => undefined),
      });
      const pending = connectWallet(loadSdk);
      await vi.advanceTimersByTimeAsync(0);
      expect(useWalletStore.getState()).toMatchObject({ status: 'connecting', downloading: false });
      expect(captureMessage).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
      await expect(pending).resolves.toBeUndefined();
      expect(useWalletStore.getState().status).toBe('error');
      expectWalletOpenReport('timeout');
    });

    it('shows no download once a loader has loaded the wallet code', async () => {
      rememberSessionPhrase(MNEMONIC);
      const { loadSdk } = createFakeSdk();
      await connectWallet(loadSdk);
      expect(useWalletStore.getState().status).toBe('ready');
      const downloading: boolean[] = [];
      const unsub = useWalletStore.subscribe((state) => {
        downloading.push(state.downloading);
      });
      await connectWallet(loadSdk);
      unsub();
      expect(downloading).not.toContain(true);
      expect(useWalletStore.getState().status).toBe('ready');
    });

    it('reports a failed download as an error and downloads again on the next attempt', async () => {
      rememberSessionPhrase(MNEMONIC);
      const sdk = createFakeSdk();
      const loadSdk: WalletSdkLoader = vi
        .fn<WalletSdkLoader>()
        .mockRejectedValueOnce(new Error('download failed'))
        .mockImplementation(sdk.loadSdk);
      await connectWallet(loadSdk);
      expect(useWalletStore.getState()).toMatchObject({
        status: 'error',
        downloading: false,
        retrying: true,
      });
      expectWalletOpenReport('error');
      await connectWallet(loadSdk);
      expect(loadSdk).toHaveBeenCalledTimes(2);
      expect(useWalletStore.getState().status).toBe('ready');
    });

    it('lets a superseded download finish without touching the newer attempt', async () => {
      rememberSessionPhrase(MNEMONIC);
      let finishDownload!: (sdk: WalletSdk) => void;
      const slow: WalletSdkLoader = vi.fn(
        () =>
          new Promise<WalletSdk>((resolve) => {
            finishDownload = resolve;
          }),
      );
      const fast = createFakeSdk();
      void connectWallet(slow);
      await vi.advanceTimersByTimeAsync(0);
      await connectWallet(fast.loadSdk);
      expect(useWalletStore.getState().status).toBe('ready');
      const stale = createFakeSdk();
      finishDownload({ connect: stale.connect } as unknown as WalletSdk);
      await vi.advanceTimersByTimeAsync(0);
      expect(stale.connect).not.toHaveBeenCalled();
      expect(useWalletStore.getState().status).toBe('ready');
    });

    it('ignores a superseded download that fails', async () => {
      rememberSessionPhrase(MNEMONIC);
      let failDownload!: (error: Error) => void;
      const slow: WalletSdkLoader = vi.fn(
        () =>
          new Promise<WalletSdk>((_resolve, reject) => {
            failDownload = reject;
          }),
      );
      const fast = createFakeSdk();
      void connectWallet(slow);
      await vi.advanceTimersByTimeAsync(0);
      await connectWallet(fast.loadSdk);
      failDownload(new Error('download failed'));
      await vi.advanceTimersByTimeAsync(0);
      expect(useWalletStore.getState().status).toBe('ready');
      expect(captureMessage).not.toHaveBeenCalled();
    });

    it('starts the deadline without waiting for the previous disconnect', async () => {
      rememberSessionPhrase(MNEMONIC);
      const first = createFakeSdk({
        disconnect: () => new Promise<never>(() => undefined),
      });
      await connectWallet(first.loadSdk);
      expect(useWalletStore.getState().status).toBe('ready');
      const second = createFakeSdk({
        connect: () => new Promise<WalletConnection>(() => undefined),
      });
      const pending = connectWallet(second.loadSdk);
      await vi.advanceTimersByTimeAsync(0);
      expect(second.connect).toHaveBeenCalled();
      expect(first.connection.disconnect).toHaveBeenCalledTimes(1);
      expect(useWalletStore.getState().status).toBe('connecting');
      await vi.advanceTimersByTimeAsync(30_000);
      await expect(pending).resolves.toBeUndefined();
      expect(useWalletStore.getState().status).toBe('error');
    });

    it('connects a healthy replacement without waiting for the previous disconnect', async () => {
      rememberSessionPhrase(MNEMONIC);
      const first = createFakeSdk({
        disconnect: () => new Promise<never>(() => undefined),
      });
      await connectWallet(first.loadSdk);
      const second = createFakeSdk({
        getInfo: async () => ({ balanceSats: 99_000, identityPubkey: IDENTITY }),
      });
      const pending = connectWallet(second.loadSdk);
      await vi.advanceTimersByTimeAsync(0);
      await expect(pending).resolves.toBeUndefined();
      expect(first.connection.disconnect).toHaveBeenCalledTimes(1);
      expect(useWalletStore.getState()).toMatchObject({
        status: 'ready',
        balanceSats: 99_000,
      });
    });

    it('sets error and disconnects a connection that resolves after the deadline', async () => {
      rememberSessionPhrase(MNEMONIC);
      let resolveConnect!: (connection: WalletConnection) => void;
      const { loadSdk, connection, connect } = createFakeSdk({
        connect: () =>
          new Promise<WalletConnection>((resolve) => {
            resolveConnect = resolve;
          }),
      });
      const pending = connectWallet(loadSdk);
      await vi.advanceTimersByTimeAsync(0);
      expect(connect).toHaveBeenCalled();
      expect(useWalletStore.getState().status).toBe('connecting');
      await vi.advanceTimersByTimeAsync(30_000);
      await expect(pending).resolves.toBeUndefined();
      expect(useWalletStore.getState().status).toBe('error');
      resolveConnect(connection as unknown as WalletConnection);
      await vi.advanceTimersByTimeAsync(0);
      expect(connection.disconnect).toHaveBeenCalled();
      expect(useWalletStore.getState().status).toBe('error');
    });

    it('keeps a connected wallet syncing at the deadline and fails it at the stall limit', async () => {
      rememberSessionPhrase(MNEMONIC);
      const { loadSdk, connection } = createFakeSdk({
        getInfo: () => new Promise<never>(() => undefined),
      });
      const pending = connectWallet(loadSdk);
      await vi.advanceTimersByTimeAsync(0);
      expect(connection.getInfo).toHaveBeenCalledWith({ ensureSynced: true });
      expect(useWalletStore.getState()).toMatchObject({ status: 'connecting', syncing: false });
      await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
      await expect(pending).resolves.toBeUndefined();
      expect(useWalletStore.getState()).toMatchObject({ status: 'connecting', syncing: true });
      expect(connection.disconnect).not.toHaveBeenCalled();
      expect(captureMessage).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(WALLET_SYNC_STALL_MS - WALLET_CONNECT_TIMEOUT_MS);
      expect(useWalletStore.getState()).toMatchObject({ status: 'error', syncing: false });
      expect(connection.disconnect).toHaveBeenCalled();
      expectWalletOpenReport('timeout', { stage: 'first_sync' });
    });

    it('keeps the stall limit after a stale first read leaves the wallet connecting', async () => {
      rememberSessionPhrase(MNEMONIC);
      let resolveFirst!: (info: { balanceSats: number; identityPubkey: string }) => void;
      const { loadSdk, connection, listeners } = createFakeSdk();
      connection.getInfo
        .mockImplementationOnce(
          () =>
            new Promise<{ balanceSats: number; identityPubkey: string }>((resolve) => {
              resolveFirst = resolve;
            }),
        )
        .mockImplementationOnce(() => new Promise<never>(() => undefined));
      const pending = connectWallet(loadSdk);
      await vi.advanceTimersByTimeAsync(0);
      expect(connection.getInfo).toHaveBeenCalledWith({ ensureSynced: true });
      listeners[0]?.({ type: 'synced' });
      await vi.advanceTimersByTimeAsync(0);
      expect(connection.getInfo.mock.calls).toEqual([[{ ensureSynced: true }], []]);
      resolveFirst({ balanceSats: 21_000, identityPubkey: IDENTITY });
      await vi.advanceTimersByTimeAsync(0);
      expect(useWalletStore.getState().status).toBe('connecting');
      await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
      await expect(pending).resolves.toBeUndefined();
      expect(useWalletStore.getState()).toMatchObject({ status: 'connecting', syncing: true });
      await vi.advanceTimersByTimeAsync(WALLET_SYNC_STALL_MS - WALLET_CONNECT_TIMEOUT_MS);
      expect(useWalletStore.getState().status).toBe('error');
      expect(connection.disconnect).toHaveBeenCalled();
    });

    it('resolves at the deadline and fails at the stall limit while disconnect remains pending', async () => {
      rememberSessionPhrase(MNEMONIC);
      const { loadSdk, connection } = createFakeSdk({
        getInfo: () => new Promise<never>(() => undefined),
        disconnect: () => new Promise<never>(() => undefined),
      });
      const pending = connectWallet(loadSdk);
      await vi.advanceTimersByTimeAsync(0);
      expect(connection.getInfo).toHaveBeenCalledWith({ ensureSynced: true });
      expect(useWalletStore.getState()).toMatchObject({ status: 'connecting', syncing: false });
      await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
      await expect(pending).resolves.toBeUndefined();
      expect(useWalletStore.getState()).toMatchObject({ status: 'connecting', syncing: true });
      expect(connection.disconnect).not.toHaveBeenCalled();
      expect(captureMessage).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(WALLET_SYNC_STALL_MS - WALLET_CONNECT_TIMEOUT_MS);
      expect(useWalletStore.getState()).toMatchObject({ status: 'error', syncing: false });
      expect(connection.disconnect).toHaveBeenCalled();
      expectWalletOpenReport('timeout', { stage: 'first_sync' });
    });

    it('stays ready after the attempt finishes before the deadline', async () => {
      rememberSessionPhrase(MNEMONIC);
      const { loadSdk, connection } = createFakeSdk();
      const pending = connectWallet(loadSdk);
      await vi.advanceTimersByTimeAsync(0);
      await expect(pending).resolves.toBeUndefined();
      expect(useWalletStore.getState().status).toBe('ready');
      await vi.advanceTimersByTimeAsync(30_001);
      expect(useWalletStore.getState().status).toBe('ready');
      expect(connection.disconnect).not.toHaveBeenCalled();
    });

    it('leaves a wallet made ready by a synced refresh unchanged at the deadline', async () => {
      rememberSessionPhrase(MNEMONIC);
      const { loadSdk, connection, listeners } = createFakeSdk();
      connection.getInfo
        .mockImplementationOnce(() => new Promise<never>(() => undefined))
        .mockResolvedValueOnce({ balanceSats: 42_000, identityPubkey: IDENTITY });
      const pending = connectWallet(loadSdk);
      await vi.advanceTimersByTimeAsync(0);
      expect(connection.getInfo).toHaveBeenCalledWith({ ensureSynced: true });
      listeners[0]?.({ type: 'synced' });
      await vi.advanceTimersByTimeAsync(0);
      expect(useWalletStore.getState()).toMatchObject({
        status: 'ready',
        balanceSats: 42_000,
      });
      await vi.advanceTimersByTimeAsync(30_000);
      await expect(pending).resolves.toBeUndefined();
      expect(useWalletStore.getState()).toMatchObject({
        status: 'ready',
        balanceSats: 42_000,
      });
      expect(connection.disconnect).not.toHaveBeenCalled();
    });
  });

  it('lets a synced refresh win while the synchronized first read is pending', async () => {
    rememberSessionPhrase(MNEMONIC);
    let resolveFirst!: (info: { balanceSats: number; identityPubkey: string }) => void;
    const { loadSdk, connection, listeners } = createFakeSdk();
    connection.getInfo
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValueOnce({ balanceSats: 42_000, identityPubkey: IDENTITY });
    const pending = connectWallet(loadSdk);
    await vi.waitFor(() => {
      expect(connection.getInfo).toHaveBeenCalledWith({ ensureSynced: true });
    });
    expect(useWalletStore.getState().status).toBe('connecting');
    listeners[0]?.({ type: 'synced' });
    await vi.waitFor(() => {
      expect(useWalletStore.getState()).toMatchObject({
        status: 'ready',
        balanceSats: 42_000,
      });
    });
    resolveFirst({ balanceSats: 21_000, identityPubkey: IDENTITY });
    await expect(pending).resolves.toBeUndefined();
    expect(useWalletStore.getState().balanceSats).toBe(42_000);
    expect(connection.getInfo.mock.calls).toEqual([[{ ensureSynced: true }], []]);
  });

  it('reports a synced refresh that fails while the first synchronized read is pending, once', async () => {
    rememberSessionPhrase(MNEMONIC);
    let rejectFirst!: (error: Error) => void;
    const { loadSdk, connection, listeners } = createFakeSdk();
    connection.getInfo
      .mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            rejectFirst = reject;
          }),
      )
      .mockRejectedValueOnce(new Error('Network error: connection reset'));
    const pending = connectWallet(loadSdk);
    await vi.waitFor(() => {
      expect(connection.getInfo).toHaveBeenCalledWith({ ensureSynced: true });
    });
    listeners[0]?.({ type: 'synced' });
    await vi.waitFor(() => {
      expect(useWalletStore.getState().status).toBe('error');
    });
    rejectFirst(new Error('Storage error: database closed'));
    await expect(pending).resolves.toBeUndefined();
    expectWalletOpenReport('error', {
      stage: 'first_sync',
      errorName: 'Error',
      errorCode: 'network',
      causeKind: 'sdk_network',
    });
    expect(
      vi.mocked(logInteraction).mock.calls.filter(([event]) => event === 'wallet_open_failed'),
    ).toHaveLength(1);
  });

  it('reports a synced refresh that fails after the overtaken first read already settled', async () => {
    vi.useFakeTimers();
    rememberSessionPhrase(MNEMONIC);
    let resolveFirst!: (info: { balanceSats: number; identityPubkey: string }) => void;
    let rejectRefresh!: (error: Error) => void;
    const { loadSdk, connection, listeners } = createFakeSdk();
    connection.getInfo
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            rejectRefresh = reject;
          }),
      );
    const pending = connectWallet(loadSdk);
    await vi.waitFor(() => {
      expect(connection.getInfo).toHaveBeenCalledWith({ ensureSynced: true });
    });
    // The time is counted from the start of the open, not of the refresh,
    // which starts only after this pause.
    await vi.advanceTimersByTimeAsync(1_500);
    listeners[0]?.({ type: 'synced' });
    await vi.waitFor(() => {
      expect(connection.getInfo).toHaveBeenCalledTimes(2);
    });
    resolveFirst({ balanceSats: 21_000, identityPubkey: IDENTITY });
    // The open lists the known payments right after its own first read has
    // settled, so the refresh below fails strictly after that read.
    await vi.waitFor(() => {
      expect(connection.listPayments).toHaveBeenCalled();
    });
    expect(useWalletStore.getState().status).toBe('connecting');
    expect(captureMessage).not.toHaveBeenCalled();
    rejectRefresh(new Error('Network error: connection reset'));
    await vi.waitFor(() => {
      expect(useWalletStore.getState().status).toBe('error');
    });
    expectWalletOpenReport('error', {
      stage: 'first_sync',
      errorCode: 'network',
      causeKind: 'sdk_network',
    });
    const { extra } = vi.mocked(captureMessage).mock.calls[0]?.[1] as unknown as {
      extra: WalletOpenCause;
    };
    // At least the pause before the refresh started; at most that pause plus
    // the few polling steps after it, far below any other clock (the 30 s
    // deadline) and above any count from the refresh's own start.
    expect(extra.elapsedMs).toBeGreaterThanOrEqual(1_500);
    expect(extra.elapsedMs).toBeLessThan(2_500);
    // The open itself waits for its deadline, which reports nothing more.
    await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
    await expect(pending).resolves.toBeUndefined();
    expect(captureMessage).toHaveBeenCalledTimes(1);
  });

  it('reports a synced refresh that fails while the event listener is still being added as first_sync', async () => {
    rememberSessionPhrase(MNEMONIC);
    let finishListener!: () => void;
    const sdk = createFakeSdk({
      addEventListener: async (onEvent: (event: { type: string }) => void) => {
        sdk.listeners.push(onEvent);
        await new Promise<void>((resolve) => {
          finishListener = resolve;
        });
        return 'listener-1';
      },
    });
    sdk.connection.getInfo.mockRejectedValueOnce(new Error('Network error: connection reset'));
    const pending = connectWallet(sdk.loadSdk);
    await vi.waitFor(() => {
      expect(sdk.listeners).toHaveLength(1);
    });
    sdk.listeners[0]?.({ type: 'synced' });
    // The open's own first read starts only after the listener is added, so
    // this one read is the refresh the synced event started.
    await vi.waitFor(() => {
      expect(useWalletStore.getState().status).toBe('error');
    });
    expect(sdk.connection.getInfo).toHaveBeenCalledTimes(1);
    finishListener();
    await expect(pending).resolves.toBeUndefined();
    expectWalletOpenReport('error', {
      stage: 'first_sync',
      errorCode: 'network',
      causeKind: 'sdk_network',
    });
  });

  it('does not report a synced refresh that fails after the wallet opened', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection, listeners } = createFakeSdk();
    await connectWallet(loadSdk);
    expect(useWalletStore.getState().status).toBe('ready');
    connection.getInfo.mockRejectedValueOnce(new Error('Network error: connection reset'));
    listeners[0]?.({ type: 'synced' });
    await vi.waitFor(() => {
      expect(useWalletStore.getState().status).toBe('error');
    });
    expect(captureMessage).not.toHaveBeenCalled();
    expect(logInteraction).not.toHaveBeenCalledWith('wallet_open_failed', expect.anything());
  });

  it('refreshes balance on synced and ignores other events', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection, listeners } = createFakeSdk();
    connection.getInfo
      .mockResolvedValueOnce({ balanceSats: 21_000, identityPubkey: IDENTITY })
      .mockResolvedValueOnce({ balanceSats: 42_000, identityPubkey: IDENTITY });
    await connectWallet(loadSdk);
    expect(listeners).toHaveLength(1);
    listeners[0]?.({ type: 'paymentSucceeded' });
    await Promise.resolve();
    expect(connection.getInfo).toHaveBeenCalledTimes(1);
    listeners[0]?.({ type: 'synced' });
    await vi.waitFor(() => {
      expect(useWalletStore.getState().balanceSats).toBe(42_000);
    });
    expect(connection.getInfo).toHaveBeenCalledTimes(2);
    expect(connection.getInfo.mock.calls).toEqual([[{ ensureSynced: true }], []]);
  });

  it('ignores synced events from a replaced connection', async () => {
    rememberSessionPhrase(MNEMONIC);
    const first = createFakeSdk();
    const second = createFakeSdk();
    second.connection.getInfo
      .mockResolvedValueOnce({ balanceSats: 42_000, identityPubkey: IDENTITY })
      .mockResolvedValueOnce({ balanceSats: 84_000, identityPubkey: IDENTITY });
    await connectWallet(first.loadSdk);
    await connectWallet(second.loadSdk);
    expect(useWalletStore.getState().balanceSats).toBe(42_000);
    const stateBeforeStaleEvent = useWalletStore.getState();
    first.listeners[0]?.({ type: 'synced' });
    await Promise.resolve();
    expect(second.connection.getInfo).toHaveBeenCalledTimes(1);
    expect(useWalletStore.getState()).toBe(stateBeforeStaleEvent);
    second.listeners[0]?.({ type: 'synced' });
    await vi.waitFor(() => {
      expect(useWalletStore.getState().balanceSats).toBe(84_000);
    });
    expect(second.connection.getInfo).toHaveBeenCalledTimes(2);
  });

  it('passes the app host as the address domain', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connect } = createFakeSdk();
    await connectWallet(loadSdk);
    expect(connect).toHaveBeenCalledWith(MNEMONIC, API_KEY, window.location.host);
  });

  it('advances syncCount after connect and after each synced event', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, listeners } = createFakeSdk();
    const before = useWalletStore.getState().syncCount;
    await connectWallet(loadSdk);
    expect(useWalletStore.getState().syncCount).toBe(before + 1);
    listeners[0]?.({ type: 'synced' });
    await vi.waitFor(() => {
      expect(useWalletStore.getState().syncCount).toBe(before + 2);
    });
  });

  it('refreshWallet without a connection does nothing', async () => {
    await expect(refreshWallet()).resolves.toBeUndefined();
    expect(useWalletStore.getState().status).toBe('locked');
  });

  it('refreshWallet reads plainly by default and after a sync when asked', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection } = createFakeSdk();
    await connectWallet(loadSdk);
    connection.getInfo.mockClear();
    connection.getInfo.mockResolvedValueOnce({ balanceSats: 40, identityPubkey: IDENTITY });
    await refreshWallet();
    expect(connection.getInfo).toHaveBeenLastCalledWith();
    expect(useWalletStore.getState().balanceSats).toBe(40);
    connection.getInfo.mockResolvedValueOnce({ balanceSats: 45, identityPubkey: IDENTITY });
    await refreshWallet({ ensureSynced: true });
    expect(connection.getInfo).toHaveBeenLastCalledWith({ ensureSynced: true });
    expect(useWalletStore.getState().balanceSats).toBe(45);
  });

  it('refreshWallet with ignoreFailure keeps the wallet ready after a failed read, and the next read writes', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection } = createFakeSdk();
    await connectWallet(loadSdk);
    const before = useWalletStore.getState().balanceSats;
    connection.getInfo.mockRejectedValueOnce(new Error('sync failed'));
    await expect(
      refreshWallet({ ensureSynced: true, ignoreFailure: true }),
    ).resolves.toBeUndefined();
    expect(useWalletStore.getState().status).toBe('ready');
    expect(useWalletStore.getState().balanceSats).toBe(before);
    expect(connection.disconnect).not.toHaveBeenCalled();
    connection.getInfo.mockResolvedValueOnce({ balanceSats: 99, identityPubkey: IDENTITY });
    await refreshWallet({ ensureSynced: true, ignoreFailure: true });
    expect(useWalletStore.getState().balanceSats).toBe(99);
  });

  it('refresh rejection sets error and disconnects', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection } = createFakeSdk();
    await connectWallet(loadSdk);
    connection.getInfo.mockRejectedValueOnce(new Error('refresh failed'));
    await expect(refreshWallet()).resolves.toBeUndefined();
    expect(useWalletStore.getState().status).toBe('error');
    expect(connection.disconnect).toHaveBeenCalled();
  });

  it("a logout during a failed refresh's disconnect keeps the store locked", async () => {
    rememberSessionPhrase(MNEMONIC);
    let releaseDisconnect!: () => void;
    const hangingDisconnect = new Promise<void>((resolve) => {
      releaseDisconnect = resolve;
    });
    const { loadSdk, connection } = createFakeSdk({
      disconnect: () => hangingDisconnect,
    });
    await connectWallet(loadSdk);
    connection.getInfo.mockRejectedValueOnce(new Error('refresh failed'));
    const refresh = refreshWallet();
    await vi.waitFor(() => expect(connection.disconnect).toHaveBeenCalled());
    await expect(disconnectWallet()).resolves.toBeUndefined();
    expect(useWalletStore.getState().status).toBe('locked');
    releaseDisconnect();
    await expect(refresh).resolves.toBeUndefined();
    expect(useWalletStore.getState().status).toBe('locked');
  });

  it("a reconnect during a failed refresh's disconnect stays ready", async () => {
    rememberSessionPhrase(MNEMONIC);
    let releaseDisconnect!: () => void;
    const hangingDisconnect = new Promise<void>((resolve) => {
      releaseDisconnect = resolve;
    });
    const { loadSdk, connection } = createFakeSdk({
      disconnect: () => hangingDisconnect,
    });
    await connectWallet(loadSdk);
    connection.getInfo.mockRejectedValueOnce(new Error('refresh failed'));
    const refresh = refreshWallet();
    await vi.waitFor(() => expect(connection.disconnect).toHaveBeenCalled());
    const second = createFakeSdk({
      getInfo: async () => ({ balanceSats: 99_000, identityPubkey: IDENTITY }),
    });
    await connectWallet(second.loadSdk);
    expect(useWalletStore.getState()).toMatchObject({
      status: 'ready',
      balanceSats: 99_000,
    });
    releaseDisconnect();
    await expect(refresh).resolves.toBeUndefined();
    expect(useWalletStore.getState().status).toBe('ready');
    expect(useWalletStore.getState().balanceSats).toBe(99_000);
    expect(second.connection.disconnect).not.toHaveBeenCalled();
  });

  it('connect loader rejection sets error', async () => {
    rememberSessionPhrase(MNEMONIC);
    const loadSdk = vi.fn(async () => {
      throw new Error('load failed');
    });
    await expect(connectWallet(loadSdk)).resolves.toBeUndefined();
    expect(useWalletStore.getState().status).toBe('error');
    expectWalletOpenReport('error');
  });

  it('does not report a failed attempt that a newer one replaced', async () => {
    rememberSessionPhrase(MNEMONIC);
    let reject: (err: Error) => void = () => undefined;
    const stale = connectWallet(
      () =>
        new Promise<WalletSdk>((_, fail) => {
          reject = fail;
        }),
    );
    await vi.waitFor(() => {
      expect(useWalletStore.getState().status).toBe('connecting');
    });
    await connectWallet(createFakeSdk().loadSdk);
    reject(new Error('load failed'));
    await stale;
    expect(useWalletStore.getState().status).toBe('ready');
    expect(captureMessage).not.toHaveBeenCalled();
    expect(logInteraction).not.toHaveBeenCalledWith('wallet_open_failed', expect.anything());
  });

  it('connect rejection sets error', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connect } = createFakeSdk({
      connect: async () => {
        throw new Error('connect failed');
      },
    });
    connect.mockRejectedValue(new Error('connect failed'));
    await expect(connectWallet(loadSdk)).resolves.toBeUndefined();
    expect(useWalletStore.getState().status).toBe('error');
  });

  it('getInfo rejection during connect sets error', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk } = createFakeSdk({
      getInfo: async () => {
        throw new Error('info failed');
      },
    });
    await expect(connectWallet(loadSdk)).resolves.toBeUndefined();
    expect(useWalletStore.getState().status).toBe('error');
  });

  it('addEventListener rejection sets error', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk } = createFakeSdk({
      addEventListener: async () => {
        throw new Error('listener failed');
      },
    });
    await expect(connectWallet(loadSdk)).resolves.toBeUndefined();
    expect(useWalletStore.getState().status).toBe('error');
  });

  it('disconnectWallet resets to locked and calls disconnect', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection } = createFakeSdk();
    await connectWallet(loadSdk);
    await expect(disconnectWallet()).resolves.toBeUndefined();
    expect(useWalletStore.getState().status).toBe('locked');
    expect(connection.disconnect).toHaveBeenCalled();
  });

  it('disconnectWallet still resolves when disconnect rejects', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection } = createFakeSdk({
      disconnect: async () => {
        throw new Error('disconnect failed');
      },
    });
    await connectWallet(loadSdk);
    connection.disconnect.mockRejectedValue(new Error('disconnect failed'));
    await expect(disconnectWallet()).resolves.toBeUndefined();
    expect(useWalletStore.getState().status).toBe('locked');
  });

  it('a second connect while the first is pending wins', async () => {
    rememberSessionPhrase(MNEMONIC);
    let releaseFirst!: (connection: WalletConnection) => void;
    const firstConnection = {
      ...settingsMethods(),
      getInfo: vi.fn(async () => ({ balanceSats: 1, identityPubkey: IDENTITY })),
      addEventListener: vi.fn(async () => 'l1'),
      disconnect: vi.fn(async () => undefined),
    };
    const secondConnection = {
      ...settingsMethods(),
      getInfo: vi.fn(async () => ({ balanceSats: 2, identityPubkey: IDENTITY })),
      addEventListener: vi.fn(async () => 'l2'),
      disconnect: vi.fn(async () => undefined),
    };
    const connect = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<WalletConnection>((resolve) => {
            releaseFirst = resolve;
          }),
      )
      .mockResolvedValueOnce(secondConnection as unknown as WalletConnection);
    const loadSdk: WalletSdkLoader = async () => sdkOf(connect);
    const first = connectWallet(loadSdk);
    await vi.waitFor(() => expect(connect).toHaveBeenCalledTimes(1));
    const second = connectWallet(loadSdk);
    await vi.waitFor(() => expect(connect).toHaveBeenCalledTimes(2));
    releaseFirst(firstConnection as unknown as WalletConnection);
    await expect(first).resolves.toBeUndefined();
    await expect(second).resolves.toBeUndefined();
    expect(firstConnection.disconnect).toHaveBeenCalled();
    expect(useWalletStore.getState().balanceSats).toBe(2);
  });

  it('disconnectWallet while connect is pending leaves the store locked', async () => {
    rememberSessionPhrase(MNEMONIC);
    let releaseConnect!: (connection: WalletConnection) => void;
    const lateConnection = {
      ...settingsMethods(),
      getInfo: vi.fn(async () => ({ balanceSats: 99, identityPubkey: IDENTITY })),
      addEventListener: vi.fn(async () => 'l'),
      disconnect: vi.fn(async () => undefined),
    };
    const connect = vi.fn(
      () =>
        new Promise<WalletConnection>((resolve) => {
          releaseConnect = resolve;
        }),
    );
    const loadSdk: WalletSdkLoader = async () => sdkOf(connect);
    const pending = connectWallet(loadSdk);
    await vi.waitFor(() => expect(connect).toHaveBeenCalledTimes(1));
    await disconnectWallet();
    expect(useWalletStore.getState().status).toBe('locked');
    releaseConnect(lateConnection as unknown as WalletConnection);
    await expect(pending).resolves.toBeUndefined();
    expect(lateConnection.disconnect).toHaveBeenCalled();
    expect(useWalletStore.getState().status).toBe('locked');
    expect(useWalletStore.getState().balanceSats).toBeNull();
  });

  it('a stale run rejection leaves the store untouched', async () => {
    rememberSessionPhrase(MNEMONIC);
    let rejectFirst!: (err: Error) => void;
    const connect = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<WalletConnection>((_resolve, reject) => {
            rejectFirst = reject;
          }),
      )
      .mockResolvedValueOnce({
        ...settingsMethods(),
        getInfo: vi.fn(async () => ({ balanceSats: 7, identityPubkey: IDENTITY })),
        addEventListener: vi.fn(async () => 'l'),
        disconnect: vi.fn(async () => undefined),
      } as unknown as WalletConnection);
    const loadSdk: WalletSdkLoader = async () => sdkOf(connect);
    const first = connectWallet(loadSdk);
    await vi.waitFor(() => expect(connect).toHaveBeenCalledTimes(1));
    const second = connectWallet(loadSdk);
    await expect(second).resolves.toBeUndefined();
    expect(useWalletStore.getState().balanceSats).toBe(7);
    rejectFirst(new Error('stale'));
    await expect(first).resolves.toBeUndefined();
    expect(useWalletStore.getState().status).toBe('ready');
    expect(useWalletStore.getState().balanceSats).toBe(7);
  });

  it('an older failed read does not override a newer successful one', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection } = createFakeSdk();
    await connectWallet(loadSdk);
    connection.disconnect.mockClear();
    let resolveSecond!: (info: { balanceSats: number; identityPubkey: string }) => void;
    let rejectFirst!: (err: Error) => void;
    connection.getInfo
      .mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            rejectFirst = reject;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve;
          }),
      );
    const first = refreshWallet();
    const second = refreshWallet();
    resolveSecond({ balanceSats: 99_000, identityPubkey: IDENTITY });
    await expect(second).resolves.toBeUndefined();
    expect(useWalletStore.getState()).toMatchObject({
      status: 'ready',
      balanceSats: 99_000,
    });
    rejectFirst(new Error('first failed'));
    await expect(first).resolves.toBeUndefined();
    expect(useWalletStore.getState()).toMatchObject({
      status: 'ready',
      balanceSats: 99_000,
    });
    expect(connection.disconnect).not.toHaveBeenCalled();
  });

  it('a getInfo rejection after disconnect during refresh leaves the store locked', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection } = createFakeSdk();
    await connectWallet(loadSdk);
    let rejectInfo!: (err: Error) => void;
    connection.getInfo.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectInfo = reject;
        }),
    );
    const refresh = refreshWallet();
    await expect(disconnectWallet()).resolves.toBeUndefined();
    expect(useWalletStore.getState().status).toBe('locked');
    rejectInfo(new Error('stale refresh'));
    await expect(refresh).resolves.toBeUndefined();
    expect(useWalletStore.getState().status).toBe('locked');
  });

  it('overlapping refresh keeps the later balance when both succeed out of order', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection } = createFakeSdk();
    await connectWallet(loadSdk);
    let resolveFirst!: (info: { balanceSats: number; identityPubkey: string }) => void;
    let resolveSecond!: (info: { balanceSats: number; identityPubkey: string }) => void;
    connection.getInfo
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve;
          }),
      );
    const first = refreshWallet();
    const second = refreshWallet();
    resolveSecond({ balanceSats: 2, identityPubkey: IDENTITY });
    await expect(second).resolves.toBeUndefined();
    expect(useWalletStore.getState().balanceSats).toBe(2);
    resolveFirst({ balanceSats: 1, identityPubkey: IDENTITY });
    await expect(first).resolves.toBeUndefined();
    expect(useWalletStore.getState().balanceSats).toBe(2);
  });

  it('does nothing when the key is set but there is no phrase', async () => {
    const { loadSdk } = createFakeSdk();
    expect(peekSessionPhrase()).toBeNull();
    await expect(connectWallet(loadSdk)).resolves.toBeUndefined();
    expect(loadSdk).not.toHaveBeenCalled();
    expect(useWalletStore.getState().status).toBe('locked');
  });

  it('returns early when superseded after loadSdk', async () => {
    rememberSessionPhrase(MNEMONIC);
    let releaseLoad!: (sdk: WalletSdk) => void;
    const connect = vi.fn(async () => {
      throw new Error('should not connect');
    });
    const loadSdk: WalletSdkLoader = vi.fn(
      () =>
        new Promise<WalletSdk>((resolve) => {
          releaseLoad = resolve;
        }),
    );
    const pending = connectWallet(loadSdk);
    await vi.waitFor(() => expect(loadSdk).toHaveBeenCalled());
    await disconnectWallet();
    releaseLoad(sdkOf(connect));
    await expect(pending).resolves.toBeUndefined();
    expect(connect).not.toHaveBeenCalled();
    expect(useWalletStore.getState().status).toBe('locked');
  });

  it('disconnects a superseded connection even when disconnect rejects', async () => {
    rememberSessionPhrase(MNEMONIC);
    let releaseConnect!: (connection: WalletConnection) => void;
    const lateConnection = {
      ...settingsMethods(),
      getInfo: vi.fn(async () => ({ balanceSats: 1, identityPubkey: IDENTITY })),
      addEventListener: vi.fn(async () => 'l'),
      disconnect: vi.fn(async () => {
        throw new Error('late disconnect');
      }),
    };
    const connect = vi.fn(
      () =>
        new Promise<WalletConnection>((resolve) => {
          releaseConnect = resolve;
        }),
    );
    const loadSdk: WalletSdkLoader = async () => sdkOf(connect);
    const pending = connectWallet(loadSdk);
    await vi.waitFor(() => expect(connect).toHaveBeenCalled());
    await disconnectWallet();
    releaseConnect(lateConnection as unknown as WalletConnection);
    await expect(pending).resolves.toBeUndefined();
    expect(lateConnection.disconnect).toHaveBeenCalled();
    expect(useWalletStore.getState().status).toBe('locked');
  });

  it('returns early when superseded after addEventListener', async () => {
    rememberSessionPhrase(MNEMONIC);
    let releaseListener!: () => void;
    const connection = {
      ...settingsMethods(),
      getInfo: vi.fn(async () => ({ balanceSats: 5, identityPubkey: IDENTITY })),
      addEventListener: vi.fn(
        () =>
          new Promise<string>((resolve) => {
            releaseListener = () => {
              resolve('l');
            };
          }),
      ),
      disconnect: vi.fn(async () => undefined),
    };
    const loadSdk: WalletSdkLoader = async () =>
      sdkOf(vi.fn(async () => connection as unknown as WalletConnection));
    const pending = connectWallet(loadSdk);
    await vi.waitFor(() => expect(connection.addEventListener).toHaveBeenCalled());
    await disconnectWallet();
    releaseListener();
    await expect(pending).resolves.toBeUndefined();
    expect(connection.getInfo).not.toHaveBeenCalled();
    expect(useWalletStore.getState().status).toBe('locked');
  });
});

describe('kept balance while the wallet still syncs', () => {
  const KEPT_KEY = '21gifts.wallet-kept';

  /** Records that a wallet finished a sync in this browser before. */
  function keep(identityPubkey: string, zero = false): void {
    window.localStorage.setItem(KEPT_KEY, JSON.stringify({ identityPubkey, zero }));
  }

  /** A received, completed payment created at `timestamp`. */
  function receivedPayment(id: string, timestamp: number): WalletPayment {
    return {
      id,
      direction: 'received',
      amountSats: 1,
      feesSats: 0,
      timestamp,
      status: 'completed',
      method: 'spark',
      senderComment: null,
      info: {},
    } as unknown as WalletPayment;
  }

  /** A wallet that kept `keptSats` and whose first sync ends when the test says so. */
  function syncingSdk(keptSats: number): ReturnType<typeof createFakeSdk> & {
    finishSync: (sats: number) => void;
    endSyncUnsynced: () => void;
    failSync: (error: unknown) => void;
  } {
    let balanceSats = keptSats;
    let answer!: () => void;
    let fail!: (error: unknown) => void;
    const synced = new Promise<{ balanceSats: number; identityPubkey: string }>(
      (resolve, reject) => {
        answer = () => {
          resolve({ balanceSats, identityPubkey: IDENTITY });
        };
        fail = reject;
      },
    );
    const fake = createFakeSdk({
      getInfo: (options) =>
        options?.ensureSynced === true
          ? synced
          : Promise.resolve({ balanceSats, identityPubkey: IDENTITY }),
    });
    return {
      ...fake,
      // Like the SDK: the event first, then the answer of the waiting read.
      finishSync: (sats) => {
        balanceSats = sats;
        for (const listener of fake.listeners) {
          listener({ type: 'synced' });
        }
        answer();
      },
      // A sync that failed inside the SDK: the waiting read answers with the kept balance, no event.
      endSyncUnsynced: answer,
      failSync: fail,
    };
  }

  beforeEach(() => {
    vi.useFakeTimers();
    rememberSessionPhrase(MNEMONIC);
  });

  it('shows the kept balance at once as connecting, then the synced one as ready', async () => {
    keep(IDENTITY);
    const { loadSdk, finishSync } = syncingSdk(21_000);
    const pending = connectWallet(loadSdk);
    await vi.advanceTimersByTimeAsync(0);
    expect(useWalletStore.getState()).toMatchObject({
      status: 'connecting',
      keptBalanceSats: 21_000,
      balanceSats: null,
      identityPubkey: null,
    });
    finishSync(25_000);
    await pending;
    expect(useWalletStore.getState()).toMatchObject({
      status: 'ready',
      balanceSats: 25_000,
      keptBalanceSats: null,
    });
  });

  it('shows a kept balance of 0 only when the last sync ended at 0', async () => {
    keep(IDENTITY, true);
    void connectWallet(syncingSdk(0).loadSdk);
    await vi.advanceTimersByTimeAsync(0);
    expect(useWalletStore.getState().keptBalanceSats).toBe(0);
    keep(IDENTITY, false);
    void connectWallet(syncingSdk(0).loadSdk);
    await vi.advanceTimersByTimeAsync(0);
    expect(useWalletStore.getState()).toMatchObject({
      status: 'connecting',
      keptBalanceSats: null,
    });
  });

  it.each([
    ['no record', null],
    ['the record of another wallet', JSON.stringify({ identityPubkey: '03ff', zero: true })],
    ['a record that is not JSON', '{'],
    ['a record without an identity', JSON.stringify({ zero: true })],
    ['a record without the zero mark', JSON.stringify({ identityPubkey: IDENTITY })],
  ])('keeps the connecting state with %s', async (_case, record) => {
    if (record !== null) {
      window.localStorage.setItem(KEPT_KEY, record);
    }
    void connectWallet(syncingSdk(21_000).loadSdk);
    await vi.advanceTimersByTimeAsync(0);
    expect(useWalletStore.getState()).toMatchObject({
      status: 'connecting',
      keptBalanceSats: null,
      syncing: false,
    });
    await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
    expect(useWalletStore.getState()).toMatchObject({ status: 'connecting', syncing: true });
  });

  it('records a wallet only from a read after a synced event, without its amount, also past a sign-out', async () => {
    const { loadSdk, listeners } = createFakeSdk();
    await connectWallet(loadSdk);
    expect(window.localStorage.getItem(KEPT_KEY)).toBeNull();
    const syncedAtMs = Date.now();
    listeners[0]?.({ type: 'synced' });
    await vi.advanceTimersByTimeAsync(0);
    const record = JSON.stringify({ identityPubkey: IDENTITY, zero: false, syncedAtMs });
    expect(window.localStorage.getItem(KEPT_KEY)).toBe(record);
    // A read without a new sync keeps the time of the last one.
    await vi.advanceTimersByTimeAsync(5_000);
    await refreshWallet();
    expect(window.localStorage.getItem(KEPT_KEY)).toBe(record);
    await disconnectWallet();
    expect(window.localStorage.getItem(KEPT_KEY)).toBe(record);
  });

  it('records a balance of 0 as 0', async () => {
    const { loadSdk, listeners } = createFakeSdk({
      getInfo: async () => ({ balanceSats: 0, identityPubkey: IDENTITY }),
    });
    await connectWallet(loadSdk);
    listeners[0]?.({ type: 'synced' });
    await vi.advanceTimersByTimeAsync(0);
    expect(JSON.parse(window.localStorage.getItem(KEPT_KEY) ?? '')).toEqual({
      identityPubkey: IDENTITY,
      zero: true,
      syncedAtMs: Date.now(),
    });
  });

  it('opens as before when storage cannot be read or written', async () => {
    const get = vi.spyOn(window.localStorage, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const set = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    try {
      const { loadSdk, listeners } = createFakeSdk();
      await connectWallet(loadSdk);
      listeners[0]?.({ type: 'synced' });
      await vi.advanceTimersByTimeAsync(0);
      expect(useWalletStore.getState().status).toBe('ready');
    } finally {
      get.mockRestore();
      set.mockRestore();
    }
  });

  it('keeps the kept balance past the deadline, without an error or a report', async () => {
    keep(IDENTITY);
    const { loadSdk, finishSync, connection } = syncingSdk(21_000);
    const pending = connectWallet(loadSdk);
    await vi.advanceTimersByTimeAsync(3 * WALLET_CONNECT_TIMEOUT_MS);
    await pending;
    expect(useWalletStore.getState()).toMatchObject({
      status: 'connecting',
      keptBalanceSats: 21_000,
    });
    expect(connection.disconnect).not.toHaveBeenCalled();
    expect(captureMessage).not.toHaveBeenCalled();
    finishSync(25_000);
    await vi.advanceTimersByTimeAsync(0);
    expect(useWalletStore.getState()).toMatchObject({ status: 'ready', balanceSats: 25_000 });
  });

  it('still ends in an error when the sync fails while the kept balance shows', async () => {
    keep(IDENTITY);
    const { loadSdk, failSync } = syncingSdk(21_000);
    const pending = connectWallet(loadSdk);
    await vi.advanceTimersByTimeAsync(0);
    failSync(new Error('sync failed'));
    await pending;
    expect(useWalletStore.getState()).toMatchObject({ status: 'error', keptBalanceSats: null });
    expectWalletOpenReport('error', { stage: 'first_sync' });
  });

  it('keeps the mark when a failed sync answers with the kept balance, until a sync succeeds', async () => {
    keep(IDENTITY);
    const { loadSdk, connection, listeners, endSyncUnsynced, finishSync } = syncingSdk(21_000);
    Object.assign(connection, {
      prepare: vi.fn(async () => ({ amountSats: 1_000, feeSats: 0, send: vi.fn() })),
    });
    const old = receivedPayment('old', 1);
    connection.listPayments.mockResolvedValue([old]);
    const heard = vi.fn();
    const off = onIncomingPayment(heard);
    void connectWallet(loadSdk);
    await vi.advanceTimersByTimeAsync(2 * WALLET_CONNECT_TIMEOUT_MS);
    endSyncUnsynced();
    await vi.advanceTimersByTimeAsync(0);
    expect(useWalletStore.getState()).toMatchObject({
      status: 'connecting',
      keptBalanceSats: 21_000,
      balanceSats: null,
    });
    expect(connection.listPayments).not.toHaveBeenCalled();
    await expect(payFromWallet({ type: 'input', input: 'spark1x' })).resolves.toMatchObject({
      kind: 'failed',
      failure: { stage: 'prepare', reason: 'balance_read' },
    });
    expect(useWalletStore.getState().status).toBe('connecting');
    (listeners[0] as (event: unknown) => void)({ type: 'paymentSucceeded', payment: old });
    finishSync(25_000);
    await vi.advanceTimersByTimeAsync(0);
    expect(useWalletStore.getState()).toMatchObject({ status: 'ready', balanceSats: 25_000 });
    listeners[0]?.({ type: 'synced' });
    await vi.advanceTimersByTimeAsync(0);
    expect(connection.listPayments).toHaveBeenCalledTimes(1);
    expect(heard).not.toHaveBeenCalled();
    off();
  });

  it('fails and reconnects when no sync succeeds after the read answered without one', async () => {
    keep(IDENTITY);
    const { loadSdk, connect, connection, endSyncUnsynced } = syncingSdk(21_000);
    connection.syncWallet.mockResolvedValueOnce(undefined);
    void connectWallet(loadSdk);
    await vi.advanceTimersByTimeAsync(0);
    endSyncUnsynced();
    await vi.advanceTimersByTimeAsync(WALLET_RESYNC_WAIT_MS - 1);
    expect(useWalletStore.getState()).toMatchObject({
      status: 'connecting',
      keptBalanceSats: 21_000,
    });
    expect(captureMessage).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(useWalletStore.getState()).toMatchObject({
      status: 'error',
      keptBalanceSats: null,
      retrying: true,
    });
    expect(connection.disconnect).toHaveBeenCalledTimes(1);
    expectWalletOpenReport('timeout', { stage: 'first_sync' });
    await vi.advanceTimersByTimeAsync(WALLET_RETRY_BASE_MS);
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['resolves', async () => undefined],
    ['rejects', async () => Promise.reject(new Error('unreachable'))],
  ])(
    'keeps the kept balance and the connection when the started sync %s without a synced event that comes later',
    async (_case, end) => {
      keep(IDENTITY);
      const { loadSdk, connect, connection, endSyncUnsynced, finishSync } = syncingSdk(21_000);
      connection.syncWallet.mockImplementationOnce(end);
      const seen: unknown[] = [];
      void connectWallet(loadSdk);
      await vi.advanceTimersByTimeAsync(0);
      const unsubscribe = useWalletStore.subscribe((state) => {
        seen.push([state.status, state.balanceSats ?? state.keptBalanceSats]);
      });
      endSyncUnsynced();
      await vi.advanceTimersByTimeAsync(WALLET_RESYNC_WAIT_MS - 1);
      expect(connection.syncWallet).toHaveBeenCalledTimes(1);
      expect(useWalletStore.getState()).toMatchObject({
        status: 'connecting',
        keptBalanceSats: 21_000,
      });
      finishSync(25_000);
      await vi.advanceTimersByTimeAsync(0);
      unsubscribe();
      expect(seen).toEqual([['ready', 25_000]]);
      await vi.advanceTimersByTimeAsync(WALLET_SYNC_STALL_MS);
      expect(useWalletStore.getState()).toMatchObject({ status: 'ready', balanceSats: 25_000 });
      expect(connect).toHaveBeenCalledTimes(1);
      expect(connection.disconnect).not.toHaveBeenCalled();
      expect(captureMessage).not.toHaveBeenCalled();
    },
  );

  it('fails and reconnects when the first sync never answers, also in an automatic retry', async () => {
    keep(IDENTITY);
    const { loadSdk, connect } = syncingSdk(21_000);
    void connectWallet(loadSdk);
    await vi.advanceTimersByTimeAsync(WALLET_SYNC_STALL_MS - 1);
    expect(useWalletStore.getState()).toMatchObject({
      status: 'connecting',
      keptBalanceSats: 21_000,
    });
    await vi.advanceTimersByTimeAsync(1);
    expect(useWalletStore.getState()).toMatchObject({
      status: 'error',
      keptBalanceSats: null,
      retrying: true,
    });
    expectWalletOpenReport('timeout', { stage: 'first_sync' });
    await vi.advanceTimersByTimeAsync(WALLET_RETRY_BASE_MS);
    expect(connect).toHaveBeenCalledTimes(2);
    expect(useWalletStore.getState().keptBalanceSats).toBe(21_000);
    await vi.advanceTimersByTimeAsync(WALLET_SYNC_STALL_MS);
    expect(useWalletStore.getState()).toMatchObject({ status: 'error', retrying: true });
    expect(captureMessage).toHaveBeenCalledTimes(1);
  });

  it('does nothing at that limit once the member signed out', async () => {
    keep(IDENTITY);
    const { loadSdk, connection, endSyncUnsynced } = syncingSdk(21_000);
    connection.syncWallet.mockResolvedValueOnce(undefined);
    void connectWallet(loadSdk);
    await vi.advanceTimersByTimeAsync(0);
    endSyncUnsynced();
    await vi.advanceTimersByTimeAsync(0);
    await disconnectWallet();
    await vi.advanceTimersByTimeAsync(WALLET_RESYNC_WAIT_MS);
    expect(useWalletStore.getState().status).toBe('locked');
    expect(captureMessage).not.toHaveBeenCalled();
  });

  it('announces no old transfer that no longer fits in the full list of known payments', async () => {
    keep(IDENTITY);
    const { loadSdk, connection, listeners, finishSync } = syncingSdk(21_000);
    connection.listPayments.mockResolvedValue(
      Array.from({ length: 100 }, (_, i) => receivedPayment(`listed-${i}`, 1_000 + i)),
    );
    const heard = vi.fn();
    const off = onIncomingPayment(heard);
    const send = (payment: WalletPayment): void => {
      (listeners[0] as (event: unknown) => void)({ type: 'paymentSucceeded', payment });
    };
    void connectWallet(loadSdk);
    await vi.advanceTimersByTimeAsync(0);
    send(receivedPayment('held', 900));
    finishSync(21_001);
    await vi.advanceTimersByTimeAsync(0);
    send(receivedPayment('late', 901));
    await vi.advanceTimersByTimeAsync(0);
    expect(heard).not.toHaveBeenCalled();
    const fresh = receivedPayment('fresh', 2_000);
    send(fresh);
    await vi.advanceTimersByTimeAsync(0);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(heard).toHaveBeenCalledWith(fresh);
    off();
  });

  it('ignores a kept read that fails', async () => {
    keep(IDENTITY);
    const { loadSdk } = createFakeSdk({
      getInfo: async (options) => {
        if (options?.ensureSynced !== true) {
          throw new Error('storage');
        }
        return { balanceSats: 25_000, identityPubkey: IDENTITY };
      },
    });
    await connectWallet(loadSdk);
    expect(useWalletStore.getState()).toMatchObject({ status: 'ready', balanceSats: 25_000 });
    expect(captureMessage).not.toHaveBeenCalled();
  });

  it('drops a kept read that answers after the synced one or after a sign-out', async () => {
    keep(IDENTITY);
    let answer!: () => void;
    const late = (): Promise<{ balanceSats: number; identityPubkey: string }> =>
      new Promise((resolve) => {
        answer = () => {
          resolve({ balanceSats: 21_000, identityPubkey: IDENTITY });
        };
      });
    const { loadSdk } = createFakeSdk({
      getInfo: (options) =>
        options?.ensureSynced === true
          ? Promise.resolve({ balanceSats: 25_000, identityPubkey: IDENTITY })
          : late(),
    });
    await connectWallet(loadSdk);
    answer();
    await vi.advanceTimersByTimeAsync(0);
    expect(useWalletStore.getState()).toMatchObject({ status: 'ready', balanceSats: 25_000 });
    await connectWallet(loadSdk);
    await disconnectWallet();
    answer();
    await vi.advanceTimersByTimeAsync(0);
    expect(useWalletStore.getState()).toMatchObject({ status: 'locked', keptBalanceSats: null });
  });

  it('shows the kept balance during an automatic retry, which then has no deadline either', async () => {
    keep(IDENTITY);
    const { loadSdk, connect, connection, finishSync } = syncingSdk(21_000);
    connect.mockRejectedValueOnce(new Error('unreachable'));
    await connectWallet(loadSdk);
    expect(useWalletStore.getState()).toMatchObject({ status: 'error', retrying: true });
    await vi.advanceTimersByTimeAsync(WALLET_RETRY_BASE_MS);
    expect(useWalletStore.getState()).toMatchObject({
      status: 'connecting',
      keptBalanceSats: 21_000,
      retrying: false,
    });
    await vi.advanceTimersByTimeAsync(2 * WALLET_CONNECT_TIMEOUT_MS);
    expect(connect).toHaveBeenCalledTimes(2);
    expect(connection.disconnect).not.toHaveBeenCalled();
    finishSync(25_000);
    await vi.advanceTimersByTimeAsync(0);
    expect(useWalletStore.getState()).toMatchObject({ status: 'ready', balanceSats: 25_000 });
  });

  it('refuses a payment that the kept balance would cover and the synced one does not', async () => {
    keep(IDENTITY);
    const { loadSdk, connection, finishSync } = syncingSdk(21_000);
    Object.assign(connection, {
      prepare: vi.fn(async () => ({ amountSats: 1_000, feeSats: 0, send: vi.fn() })),
    });
    void connectWallet(loadSdk);
    await vi.advanceTimersByTimeAsync(0);
    expect(useWalletStore.getState().keptBalanceSats).toBe(21_000);
    let outcome: string | null = null;
    void payFromWallet({ type: 'input', input: 'spark1x' }).then((result) => {
      outcome = result.kind;
    });
    await vi.advanceTimersByTimeAsync(2 * WALLET_CONNECT_TIMEOUT_MS);
    expect(outcome).toBeNull();
    finishSync(10);
    await vi.advanceTimersByTimeAsync(0);
    expect(outcome).toBe('insufficient');
  });

  it('announces no pending transfer that was claimed before the first sync', async () => {
    keep(IDENTITY);
    const { loadSdk, connection, listeners, finishSync } = syncingSdk(21_000);
    const claimed = receivedPayment('old', 1);
    connection.listPayments.mockResolvedValue([claimed]);
    const heard = vi.fn();
    const off = onIncomingPayment(heard);
    void connectWallet(loadSdk);
    await vi.advanceTimersByTimeAsync(0);
    (listeners[0] as (event: unknown) => void)({ type: 'paymentSucceeded', payment: claimed });
    finishSync(21_001);
    await vi.advanceTimersByTimeAsync(0);
    expect(useWalletStore.getState()).toMatchObject({ status: 'ready', balanceSats: 21_001 });
    expect(heard).not.toHaveBeenCalled();
    off();
  });

  it('ensureWalletConnected waits for the sync, and gives up after its own limit', async () => {
    keep(IDENTITY);
    const first = syncingSdk(21_000);
    void connectWallet(first.loadSdk);
    await vi.advanceTimersByTimeAsync(0);
    const identity = ensureWalletConnected(first.loadSdk);
    first.finishSync(25_000);
    await expect(identity).resolves.toBe(IDENTITY);
    await disconnectWallet();
    rememberSessionPhrase(MNEMONIC);
    void connectWallet(syncingSdk(21_000).loadSdk);
    await vi.advanceTimersByTimeAsync(0);
    const refused = expect(ensureWalletConnected(first.loadSdk)).rejects.toThrow('wallet-syncing');
    await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
    await refused;
    expect(useWalletStore.getState()).toMatchObject({
      status: 'connecting',
      keptBalanceSats: 21_000,
    });
  });

  it('ensureWalletConnected opens a locked wallet and gives up after 30 s while the kept balance shows', async () => {
    keep(IDENTITY);
    const { loadSdk } = syncingSdk(21_000);
    const refused = expect(ensureWalletConnected(loadSdk)).rejects.toThrow('wallet-syncing');
    await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
    await refused;
    expect(useWalletStore.getState().keptBalanceSats).toBe(21_000);
  });

  it('ensureWalletConnected keeps its limit when a newer open replaces the one it waits for', async () => {
    keep(IDENTITY);
    const first = syncingSdk(21_000);
    void connectWallet(first.loadSdk);
    await vi.advanceTimersByTimeAsync(0);
    const refused = expect(ensureWalletConnected(first.loadSdk)).rejects.toThrow('wallet-syncing');
    await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS - 1_000);
    const second = syncingSdk(21_000);
    void connectWallet(second.loadSdk);
    await vi.advanceTimersByTimeAsync(1_000);
    await refused;
    const again = ensureWalletConnected(second.loadSdk);
    second.finishSync(25_000);
    await expect(again).resolves.toBe(IDENTITY);
    expect(second.connect).toHaveBeenCalledTimes(1);
  });

  describe('without a kept balance', () => {
    /** What the store holds while a connected wallet syncs past the deadline. */
    const SYNCING = {
      status: 'connecting',
      syncing: true,
      balanceSats: null,
      keptBalanceSats: null,
      identityPubkey: null,
      retrying: false,
    };

    it('becomes ready when it connected at 5 s and synced at 60 s, without an open-failure report', async () => {
      const { loadSdk, connect, connection, finishSync } = syncingSdk(21_000);
      connect.mockImplementationOnce(async () => {
        await new Promise((resolve) => setTimeout(resolve, 5_000));
        return connection as unknown as WalletConnection;
      });
      const seen: unknown[] = [];
      const unsubscribe = useWalletStore.subscribe((state) => {
        seen.push([state.status, state.balanceSats, state.keptBalanceSats]);
      });
      const pending = connectWallet(loadSdk);
      await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS - 1);
      expect(useWalletStore.getState()).toMatchObject({ status: 'connecting', syncing: false });
      await vi.advanceTimersByTimeAsync(1);
      await pending;
      expect(useWalletStore.getState()).toMatchObject(SYNCING);
      await vi.advanceTimersByTimeAsync(30_000);
      expect(useWalletStore.getState()).toMatchObject(SYNCING);
      finishSync(25_000);
      await vi.advanceTimersByTimeAsync(0);
      unsubscribe();
      expect(useWalletStore.getState()).toMatchObject({
        status: 'ready',
        balanceSats: 25_000,
        syncing: false,
      });
      for (const step of seen) {
        expect([
          ['connecting', null, null],
          ['ready', 25_000, null],
        ]).toContainEqual(step);
      }
      const opened = vi
        .mocked(logInteraction)
        .mock.calls.filter(([name]) => name === 'wallet_opened')
        .map(([, props]) => props);
      expect(opened).toEqual([
        expect.objectContaining({ elapsedMs: 60_000, connectMs: 5_000, syncMs: 55_000 }),
      ]);
      await vi.advanceTimersByTimeAsync(2 * WALLET_SYNC_STALL_MS);
      expect(useWalletStore.getState().status).toBe('ready');
      expect(connect).toHaveBeenCalledTimes(1);
      expect(connection.disconnect).not.toHaveBeenCalled();
      expect(captureMessage).not.toHaveBeenCalled();
      expect(logInteraction).not.toHaveBeenCalledWith('wallet_open_failed', expect.anything());
    });

    it('fails at the stall limit with one report, and a retry that syncs slowly shows syncing again', async () => {
      const { loadSdk, connect, connection, finishSync } = syncingSdk(21_000);
      void connectWallet(loadSdk);
      await vi.advanceTimersByTimeAsync(WALLET_SYNC_STALL_MS - 1);
      expect(useWalletStore.getState()).toMatchObject(SYNCING);
      expect(captureMessage).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(useWalletStore.getState()).toMatchObject({
        status: 'error',
        syncing: false,
        retrying: true,
      });
      expect(connection.disconnect).toHaveBeenCalledTimes(1);
      expectWalletOpenReport('timeout', { stage: 'first_sync' });
      await vi.advanceTimersByTimeAsync(WALLET_RETRY_BASE_MS);
      expect(connect).toHaveBeenCalledTimes(2);
      expect(useWalletStore.getState()).toMatchObject({ status: 'error', retrying: true });
      await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
      expect(useWalletStore.getState()).toMatchObject(SYNCING);
      await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
      finishSync(25_000);
      await vi.advanceTimersByTimeAsync(0);
      expect(useWalletStore.getState()).toMatchObject({ status: 'ready', balanceSats: 25_000 });
      expect(connect).toHaveBeenCalledTimes(2);
      expect(captureMessage).toHaveBeenCalledTimes(1);
    });

    it('does not take an unsynced answer as the balance and pays nothing on it', async () => {
      const { loadSdk, connection, endSyncUnsynced } = syncingSdk(21_000);
      const prepare = vi.fn(async () => ({ amountSats: 1_000, feeSats: 0, send: vi.fn() }));
      Object.assign(connection, { prepare });
      void connectWallet(loadSdk);
      await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
      endSyncUnsynced();
      await vi.advanceTimersByTimeAsync(0);
      expect(useWalletStore.getState()).toMatchObject(SYNCING);
      expect(connection.listPayments).not.toHaveBeenCalled();
      await expect(payFromWallet({ type: 'input', input: 'spark1x' })).resolves.toMatchObject({
        kind: 'failed',
        failure: { stage: 'prepare', reason: 'balance_read' },
      });
      expect(useWalletStore.getState()).toMatchObject(SYNCING);
    });

    it.each([
      ['resolves', async () => undefined],
      ['rejects', async () => Promise.reject(new Error('after the sync'))],
    ])(
      'syncs at once after an unsynced answer and is ready at its synced event, also when the call then %s',
      async (_case, end) => {
        const { loadSdk, connect, connection, endSyncUnsynced, finishSync } = syncingSdk(21_000);
        connection.syncWallet.mockImplementationOnce(() => {
          finishSync(25_000);
          return end();
        });
        void connectWallet(loadSdk);
        await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
        expect(connection.syncWallet).not.toHaveBeenCalled();
        endSyncUnsynced();
        await vi.advanceTimersByTimeAsync(0);
        expect(connection.syncWallet).toHaveBeenCalledTimes(1);
        expect(useWalletStore.getState()).toMatchObject({ status: 'ready', balanceSats: 25_000 });
        expect(connect).toHaveBeenCalledTimes(1);
        expect(captureMessage).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['resolves without a synced event', 'timeout', async (): Promise<void> => undefined],
      ['rejects', 'error', async (): Promise<void> => Promise.reject(new Error('unreachable'))],
    ] as const)(
      'fails at once and reconnects when the sync after an unsynced answer %s',
      async (_case, reason, end) => {
        const { loadSdk, connect, connection, endSyncUnsynced } = syncingSdk(21_000);
        connection.syncWallet.mockImplementationOnce(end);
        void connectWallet(loadSdk);
        await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
        endSyncUnsynced();
        await vi.advanceTimersByTimeAsync(0);
        expect(useWalletStore.getState()).toMatchObject({ status: 'error', retrying: true });
        expect(connection.disconnect).toHaveBeenCalledTimes(1);
        expectWalletOpenReport(reason, { stage: 'first_sync' });
        await vi.advanceTimersByTimeAsync(WALLET_RETRY_BASE_MS);
        expect(connect).toHaveBeenCalledTimes(2);
      },
    );

    it('waits for a newer read before the deadline when the started sync ended without synced', async () => {
      const { loadSdk, connect, connection, endSyncUnsynced } = syncingSdk(21_000);
      connection.syncWallet.mockResolvedValueOnce(undefined);
      void connectWallet(loadSdk);
      await vi.advanceTimersByTimeAsync(0);
      let answer!: () => void;
      connection.getInfo.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            answer = () => {
              resolve({ balanceSats: 25_000, identityPubkey: IDENTITY });
            };
          }),
      );
      void refreshWallet();
      endSyncUnsynced();
      await vi.advanceTimersByTimeAsync(0);
      expect(connection.syncWallet).toHaveBeenCalledTimes(1);
      expect(useWalletStore.getState().status).toBe('connecting');
      answer();
      await vi.advanceTimersByTimeAsync(0);
      expect(useWalletStore.getState()).toMatchObject({ status: 'ready', balanceSats: 25_000 });
      expect(connect).toHaveBeenCalledTimes(1);
      expect(captureMessage).not.toHaveBeenCalled();
    });

    it('tells the till a missed payment when a newer read makes the wallet ready while the started sync runs', async () => {
      const { loadSdk, connection, endSyncUnsynced, finishSync } = syncingSdk(21_000);
      const missed = receivedPayment('missed', 1);
      connection.listPayments.mockResolvedValue([missed]);
      const told = vi.fn();
      const unsubscribe = onPaymentReceived(told);
      void connectWallet(loadSdk);
      await vi.advanceTimersByTimeAsync(0);
      let answer!: () => void;
      connection.getInfo.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            answer = () => {
              resolve({ balanceSats: 25_000, identityPubkey: IDENTITY });
            };
          }),
      );
      void refreshWallet();
      endSyncUnsynced();
      await vi.advanceTimersByTimeAsync(0);
      expect(connection.syncWallet).toHaveBeenCalledTimes(1);
      expect(told).not.toHaveBeenCalled();
      answer();
      await vi.advanceTimersByTimeAsync(0);
      expect(useWalletStore.getState()).toMatchObject({ status: 'ready', balanceSats: 25_000 });
      expect(told).toHaveBeenCalledWith(missed, expect.any(Number));
      finishSync(25_000);
      await vi.advanceTimersByTimeAsync(0);
      expect(connection.listPayments).toHaveBeenCalledTimes(1);
      expect(told).toHaveBeenCalledTimes(1);
      unsubscribe();
    });

    it('fails at the deadline when the started sync ended without synced and a newer read hangs', async () => {
      const { loadSdk, connection, endSyncUnsynced } = syncingSdk(21_000);
      connection.syncWallet.mockResolvedValueOnce(undefined);
      void connectWallet(loadSdk);
      await vi.advanceTimersByTimeAsync(0);
      connection.getInfo.mockImplementationOnce(() => new Promise<never>(() => undefined));
      void refreshWallet();
      endSyncUnsynced();
      await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS - 1);
      expect(useWalletStore.getState().status).toBe('connecting');
      await vi.advanceTimersByTimeAsync(1);
      expect(useWalletStore.getState()).toMatchObject({ status: 'error', retrying: true });
      expectWalletOpenReport('timeout', { stage: 'first_sync' });
    });

    it('starts a sync also when a newer read, still open past the deadline, overtook the first one', async () => {
      const { loadSdk, connect, connection, endSyncUnsynced, finishSync } = syncingSdk(21_000);
      void connectWallet(loadSdk);
      await vi.advanceTimersByTimeAsync(0);
      connection.getInfo.mockImplementationOnce(() => new Promise<never>(() => undefined));
      void refreshWallet({ ensureSynced: true });
      endSyncUnsynced();
      await vi.advanceTimersByTimeAsync(0);
      expect(connection.syncWallet).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
      expect(useWalletStore.getState()).toMatchObject(SYNCING);
      finishSync(25_000);
      await vi.advanceTimersByTimeAsync(0);
      expect(useWalletStore.getState()).toMatchObject({ status: 'ready', balanceSats: 25_000 });
      expect(connect).toHaveBeenCalledTimes(1);
    });

    it('starts no sync on the dropped connection of a replaced open', async () => {
      const first = syncingSdk(21_000);
      void connectWallet(first.loadSdk);
      await vi.advanceTimersByTimeAsync(0);
      const second = syncingSdk(21_000);
      void connectWallet(second.loadSdk);
      await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
      expect(useWalletStore.getState()).toMatchObject(SYNCING);
      first.endSyncUnsynced();
      await vi.advanceTimersByTimeAsync(0);
      expect(first.connection.syncWallet).not.toHaveBeenCalled();
      expect(first.connection.listPayments).not.toHaveBeenCalled();
    });

    it('lets the sync after an unsynced answer run past 90 s, up to the stall limit', async () => {
      const { loadSdk, connect, endSyncUnsynced, finishSync } = syncingSdk(21_000);
      void connectWallet(loadSdk);
      await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
      endSyncUnsynced();
      await vi.advanceTimersByTimeAsync(WALLET_SYNC_STALL_MS - WALLET_CONNECT_TIMEOUT_MS - 1);
      expect(useWalletStore.getState()).toMatchObject(SYNCING);
      finishSync(25_000);
      await vi.advanceTimersByTimeAsync(0);
      expect(useWalletStore.getState()).toMatchObject({ status: 'ready', balanceSats: 25_000 });
      expect(connect).toHaveBeenCalledTimes(1);
      expect(captureMessage).not.toHaveBeenCalled();
    });

    it('fails when the balance read after a synced event never answers', async () => {
      const { loadSdk, connection, listeners, endSyncUnsynced } = syncingSdk(21_000);
      void connectWallet(loadSdk);
      await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
      endSyncUnsynced();
      await vi.advanceTimersByTimeAsync(60_000);
      connection.getInfo.mockImplementationOnce(() => new Promise<never>(() => undefined));
      listeners[0]?.({ type: 'synced' });
      await vi.advanceTimersByTimeAsync(WALLET_RESYNC_WAIT_MS - 1);
      expect(useWalletStore.getState()).toMatchObject(SYNCING);
      await vi.advanceTimersByTimeAsync(1);
      expect(useWalletStore.getState()).toMatchObject({ status: 'error', retrying: true });
      expectWalletOpenReport('timeout', { stage: 'first_sync' });
    });

    it('ends at the stall limit also when the first read answered unsynced shortly before it', async () => {
      const { loadSdk, endSyncUnsynced } = syncingSdk(21_000);
      void connectWallet(loadSdk);
      await vi.advanceTimersByTimeAsync(WALLET_SYNC_STALL_MS - 1_000);
      // A device clock that is set back does not move the limit.
      vi.setSystemTime(Date.now() - 60_000);
      endSyncUnsynced();
      await vi.advanceTimersByTimeAsync(999);
      expect(useWalletStore.getState()).toMatchObject(SYNCING);
      await vi.advanceTimersByTimeAsync(1);
      expect(useWalletStore.getState()).toMatchObject({ status: 'error', retrying: true });
      expectWalletOpenReport('timeout', { stage: 'first_sync' });
    });

    it('announces a new payment when synced made the wallet ready and the first read never answers', async () => {
      const { loadSdk, connection, listeners } = syncingSdk(21_000);
      const heard = vi.fn();
      const off = onIncomingPayment(heard);
      void connectWallet(loadSdk);
      await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
      listeners[0]?.({ type: 'synced' });
      await vi.advanceTimersByTimeAsync(0);
      expect(useWalletStore.getState().status).toBe('ready');
      const fresh = receivedPayment('fresh', 2_000);
      (listeners[0] as (event: unknown) => void)({ type: 'paymentSucceeded', payment: fresh });
      await vi.advanceTimersByTimeAsync(0);
      expect(heard).toHaveBeenCalledTimes(1);
      expect(heard).toHaveBeenCalledWith(fresh);
      expect(connection.listPayments).toHaveBeenCalledTimes(1);
      off();
    });

    it.each([
      ['confirms once the read after synced covers it', 25_000, { kind: 'confirm' }],
      [
        'is refused when that read does not answer in time',
        null,
        { kind: 'failed', failure: { stage: 'prepare', reason: 'balance_read' } },
      ],
    ] as const)(
      'a payment whose own read began before synced %s',
      async (_name, syncedSats, expected) => {
        const { loadSdk, connection, listeners } = syncingSdk(21_000);
        Object.assign(connection, {
          prepare: vi.fn(async () => ({ amountSats: 1_000, feeSats: 0, send: vi.fn() })),
        });
        void connectWallet(loadSdk);
        await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
        const answers: ((balanceSats: number) => void)[] = [];
        const read = (): Promise<{ balanceSats: number; identityPubkey: string }> =>
          new Promise((resolve) => {
            answers.push((balanceSats) => {
              resolve({ balanceSats, identityPubkey: IDENTITY });
            });
          });
        connection.getInfo.mockImplementationOnce(read).mockImplementationOnce(read);
        let outcome: unknown = null;
        void payFromWallet({ type: 'input', input: 'spark1x' }).then((result) => {
          outcome = result;
        });
        await vi.advanceTimersByTimeAsync(0);
        listeners[0]?.({ type: 'synced' });
        answers[0]?.(10);
        await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS - 1);
        expect(outcome).toBeNull();
        if (syncedSats !== null) {
          answers[1]?.(syncedSats);
        }
        await vi.advanceTimersByTimeAsync(syncedSats === null ? 1 : 0);
        expect(outcome).toMatchObject(expected);
      },
    );

    it('ends in an error when the sync fails while syncing shows', async () => {
      const { loadSdk, failSync } = syncingSdk(21_000);
      void connectWallet(loadSdk);
      await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
      failSync(new Error('sync failed'));
      await vi.advanceTimersByTimeAsync(0);
      expect(useWalletStore.getState()).toMatchObject({ status: 'error', syncing: false });
      expectWalletOpenReport('error', { stage: 'first_sync' });
    });

    it('drops the syncing wallet on sign-out and opens a new sign-in on its own', async () => {
      const first = syncingSdk(21_000);
      void connectWallet(first.loadSdk);
      await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
      expect(useWalletStore.getState()).toMatchObject(SYNCING);
      await disconnectWallet();
      expect(useWalletStore.getState()).toMatchObject({ status: 'locked', syncing: false });
      expect(first.connection.disconnect).toHaveBeenCalledTimes(1);
      rememberSessionPhrase(MNEMONIC);
      const second = syncingSdk(7);
      void connectWallet(second.loadSdk);
      await vi.advanceTimersByTimeAsync(0);
      first.finishSync(25_000);
      await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS - 1);
      expect(useWalletStore.getState()).toMatchObject({ status: 'connecting', syncing: false });
      await vi.advanceTimersByTimeAsync(1);
      expect(useWalletStore.getState()).toMatchObject(SYNCING);
      second.finishSync(7);
      await vi.advanceTimersByTimeAsync(0);
      expect(useWalletStore.getState()).toMatchObject({ status: 'ready', balanceSats: 7 });
      await vi.advanceTimersByTimeAsync(WALLET_SYNC_STALL_MS);
      expect(useWalletStore.getState().status).toBe('ready');
      expect(captureMessage).not.toHaveBeenCalled();
    });

    it('lets a waiting caller give up at 30 s while the wallet goes on and becomes ready', async () => {
      const { loadSdk, connect, finishSync } = syncingSdk(21_000);
      const refused = expect(ensureWalletConnected(loadSdk)).rejects.toThrow('wallet-syncing');
      await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
      await refused;
      expect(useWalletStore.getState()).toMatchObject(SYNCING);
      const again = expect(ensureWalletConnected(loadSdk)).rejects.toThrow('wallet-syncing');
      await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
      await again;
      const joined = ensureWalletConnected(loadSdk);
      finishSync(25_000);
      await expect(joined).resolves.toBe(IDENTITY);
      expect(connect).toHaveBeenCalledTimes(1);
      expect(captureMessage).not.toHaveBeenCalled();
    });

    it('does not count the download in the wait of a caller', async () => {
      const { connect } = createFakeSdk({
        connect: () => new Promise<WalletConnection>(() => undefined),
      });
      const loadSdk: WalletSdkLoader = async () => {
        await new Promise((resolve) => setTimeout(resolve, 2 * WALLET_CONNECT_TIMEOUT_MS));
        return sdkOf(connect);
      };
      let refused: unknown = null;
      void ensureWalletConnected(loadSdk).catch((error: unknown) => {
        refused = error;
      });
      await vi.advanceTimersByTimeAsync(3 * WALLET_CONNECT_TIMEOUT_MS - 1);
      expect(refused).toBeNull();
      await vi.advanceTimersByTimeAsync(1);
      expect(refused).toEqual(new Error('wallet-connect'));
    });

    it('gives a payment up after 30 s of syncing, and the wallet still becomes ready', async () => {
      const { loadSdk, connection, finishSync } = syncingSdk(21_000);
      const send = vi.fn();
      Object.assign(connection, {
        prepare: vi.fn(async () => ({ amountSats: 1_000, feeSats: 0, send })),
      });
      void connectWallet(loadSdk);
      await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
      let outcome: unknown = null;
      void payFromWallet({ type: 'input', input: 'spark1x' }).then((result) => {
        outcome = result;
      });
      await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS - 1);
      expect(outcome).toBeNull();
      await vi.advanceTimersByTimeAsync(1);
      expect(outcome).toMatchObject({
        kind: 'failed',
        failure: { stage: 'prepare', reason: 'balance_read' },
      });
      expect(send).not.toHaveBeenCalled();
      expect(useWalletStore.getState()).toMatchObject(SYNCING);
      finishSync(25_000);
      await vi.advanceTimersByTimeAsync(0);
      expect(useWalletStore.getState()).toMatchObject({ status: 'ready', balanceSats: 25_000 });
    });
  });
});

describe('wallet open failure cause', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    rememberSessionPhrase(MNEMONIC);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /**
   * Everything sent about the failed open, as text: every error report and
   * every member event.
   *
   * @returns The calls of `captureMessage` and `logInteraction`, as JSON.
   */
  function sent(): string {
    return JSON.stringify([
      vi.mocked(captureMessage).mock.calls,
      vi.mocked(logInteraction).mock.calls,
    ]);
  }

  it('reports sdk_load with the name, code, and cause kind of a failed download', async () => {
    const loadSdk: WalletSdkLoader = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 750));
      throw new TypeError('Failed to fetch');
    });
    const pending = connectWallet(loadSdk);
    await vi.advanceTimersByTimeAsync(750);
    await pending;
    const cause: WalletOpenCause = {
      stage: 'sdk_load',
      errorName: 'TypeError',
      errorCode: null,
      causeKind: 'fetch_failed',
      elapsedMs: 750,
      connectMs: null,
      online: true,
      visibility: 'visible',
      hidden: false,
    };
    expect(captureMessage).toHaveBeenCalledWith('Wallet did not open', {
      level: 'error',
      fingerprint: ['wallet-open-failed', 'error'],
      tags: {
        wallet_open_reason: 'error',
        wallet_open_stage: 'sdk_load',
        wallet_open_error: 'TypeError',
        wallet_open_error_code: 'none',
        wallet_open_cause: 'fetch_failed',
        wallet_open_online: true,
        wallet_open_visibility: 'visible',
      },
      extra: cause,
    });
    expect(logInteraction).toHaveBeenCalledWith('wallet_open_failed', {
      reason: 'error',
      ...cause,
    });
  });

  it('reports a WebAssembly failure while loading readable', async () => {
    class RuntimeError extends Error {}
    Object.defineProperty(RuntimeError.prototype, 'name', { value: 'RuntimeError' });
    await connectWallet(
      vi.fn(async () => {
        throw new RuntimeError('WebAssembly.instantiate(): out of memory');
      }),
    );
    expectWalletOpenReport('error', {
      stage: 'sdk_load',
      errorName: 'RuntimeError',
      errorCode: null,
      causeKind: 'wasm_out_of_memory',
    });
  });

  it('reports connect with the SDK error kind as the code', async () => {
    const sdk = createFakeSdk();
    sdk.connect.mockRejectedValueOnce(new Error('Network error: request timed out'));
    await connectWallet(sdk.loadSdk);
    expectWalletOpenReport('error', {
      stage: 'connect',
      errorName: 'Error',
      errorCode: 'network',
      causeKind: 'sdk_network',
      elapsedMs: 0,
    });
  });

  it('reports connect when the event listener cannot be added', async () => {
    const { loadSdk } = createFakeSdk({
      addEventListener: async () => {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      },
    });
    await connectWallet(loadSdk);
    expectWalletOpenReport('error', {
      stage: 'connect',
      errorName: 'QuotaExceededError',
      errorCode: '22',
      causeKind: 'storage_quota',
    });
  });

  it('reports first_sync when the first synchronized read fails, with the time it took', async () => {
    const { loadSdk } = createFakeSdk({
      getInfo: async () => {
        await new Promise((resolve) => setTimeout(resolve, 1_234));
        throw new Error('Storage error: database closed');
      },
    });
    const pending = connectWallet(loadSdk);
    await vi.advanceTimersByTimeAsync(1_234);
    await pending;
    expectWalletOpenReport('error', {
      stage: 'first_sync',
      errorName: 'Error',
      errorCode: 'storage',
      causeKind: 'sdk_storage',
      elapsedMs: 1_234,
    });
  });

  it('reports deadline without error fields, with whether the browser was online and visible', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const { loadSdk } = createFakeSdk({
      connect: () => new Promise<WalletConnection>(() => undefined),
    });
    const pending = connectWallet(loadSdk);
    await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
    await pending;
    expect(captureMessage).toHaveBeenCalledWith('Wallet did not open', {
      level: 'error',
      fingerprint: ['wallet-open-failed', 'timeout'],
      tags: {
        wallet_open_reason: 'timeout',
        wallet_open_stage: 'deadline',
        wallet_open_error: 'none',
        wallet_open_error_code: 'none',
        wallet_open_cause: 'none',
        wallet_open_online: false,
        wallet_open_visibility: 'hidden',
      },
      extra: {
        stage: 'deadline',
        errorName: null,
        errorCode: null,
        causeKind: null,
        elapsedMs: WALLET_CONNECT_TIMEOUT_MS,
        connectMs: null,
        online: false,
        visibility: 'hidden',
        hidden: true,
      },
    });
    expectWalletOpenReport('timeout', {
      stage: 'deadline',
      elapsedMs: WALLET_CONNECT_TIMEOUT_MS,
      connectMs: null,
      hidden: true,
    });
  });

  it('reports a connected wallet at the stall limit with the time connecting took, and that the page was hidden meanwhile', async () => {
    const sdk = createFakeSdk({ getInfo: () => new Promise<never>(() => undefined) });
    sdk.connect.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      return sdk.connection;
    });
    const pending = connectWallet(sdk.loadSdk);
    await vi.advanceTimersByTimeAsync(2_000);
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS - 2_000);
    await pending;
    // Connected by the deadline: the wallet goes on syncing until the stall limit, counted from connect.
    expect(captureMessage).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000 + WALLET_SYNC_STALL_MS - WALLET_CONNECT_TIMEOUT_MS);
    expectWalletOpenReport('timeout', {
      stage: 'first_sync',
      elapsedMs: 1_000 + WALLET_SYNC_STALL_MS,
      connectMs: 1_000,
      visibility: 'visible',
      hidden: true,
    });
  });

  it.each(['sdk_load', 'connect', 'first_sync', 'synced refresh', 'deadline'] as const)(
    'sends no key material and no error text from a %s error that carries it (deadline: one that arrives after it)',
    async (stage) => {
      // The test API key has no key shape; it rides on the error's config only.
      const message = `Generic error: ${KEY_MATERIAL.map(([, secret]) => secret).join(' ')} ${MNEMONIC}`;
      const error = Object.assign(new Error(message), {
        mnemonic: MNEMONIC,
        config: { apiKey: API_KEY },
        prf: new Uint8Array(32),
        cause: new Error(message),
      });
      let rejectFirst!: (reason: unknown) => void;
      let rejectConnect!: (reason: unknown) => void;
      const sdk = createFakeSdk(
        stage === 'first_sync'
          ? {
              getInfo: async () => {
                throw error;
              },
            }
          : stage === 'deadline'
            ? {
                connect: () =>
                  new Promise<WalletConnection>((_resolve, reject) => {
                    rejectConnect = reject;
                  }),
              }
            : {},
      );
      if (stage === 'connect') {
        sdk.connect.mockRejectedValueOnce(error);
      }
      if (stage === 'synced refresh') {
        sdk.connection.getInfo
          .mockImplementationOnce(
            () =>
              new Promise((_resolve, reject) => {
                rejectFirst = reject;
              }),
          )
          .mockRejectedValueOnce(error);
      }
      const loadSdk: WalletSdkLoader =
        stage === 'sdk_load'
          ? vi.fn(async () => {
              throw error;
            })
          : sdk.loadSdk;
      const pending = connectWallet(loadSdk);
      if (stage === 'synced refresh') {
        await vi.waitFor(() => {
          expect(sdk.connection.getInfo).toHaveBeenCalledTimes(1);
        });
        sdk.listeners[0]?.({ type: 'synced' });
        await vi.waitFor(() => {
          expect(useWalletStore.getState().status).toBe('error');
        });
        // The report came from the refresh: it is out before the open's own
        // read settles, and that read then fails with a harmless error.
        expect(captureMessage).toHaveBeenCalledTimes(1);
        rejectFirst(new Error('Storage error: database closed'));
      }
      if (stage === 'deadline') {
        // Nothing is thrown by the deadline itself; the error arrives after it
        // and must add nothing to the timeout report.
        await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
        expect(captureMessage).toHaveBeenCalledTimes(1);
        rejectConnect(error);
      }
      await pending;
      if (stage === 'deadline') {
        // expectWalletOpenReport also checks it is still the only report.
        expectWalletOpenReport('timeout', { stage, errorName: null, causeKind: null });
      } else {
        expectWalletOpenReport('error', {
          stage: stage === 'synced refresh' ? 'first_sync' : stage,
          errorName: 'Error',
          errorCode: 'generic',
          causeKind: 'unknown',
        });
      }
      // Exactly these fields go out, in both reports, and nothing else.
      const fields = [
        'causeKind',
        'connectMs',
        'elapsedMs',
        'errorCode',
        'errorName',
        'hidden',
        'online',
        'stage',
        'visibility',
      ];
      const [message_, report] = vi.mocked(captureMessage).mock.calls[0] as unknown as [
        string,
        { tags: Record<string, unknown>; extra: Record<string, unknown> },
      ];
      expect(message_).toBe('Wallet did not open');
      expect(Object.keys(report).sort()).toEqual(['extra', 'fingerprint', 'level', 'tags']);
      expect(Object.keys(report.extra).sort()).toEqual(fields);
      expect(Object.keys(report.tags).sort()).toEqual([
        'wallet_open_cause',
        'wallet_open_error',
        'wallet_open_error_code',
        'wallet_open_online',
        'wallet_open_reason',
        'wallet_open_stage',
        'wallet_open_visibility',
      ]);
      const events = vi
        .mocked(logInteraction)
        .mock.calls.filter(([name]) => name === 'wallet_open_failed');
      expect(events).toHaveLength(1);
      expect(events[0]).toHaveLength(2);
      expect(Object.keys(events[0]?.[1] ?? {}).sort()).toEqual(['reason', ...fields].sort());
      const text = sent();
      expectNoKeyMaterial(text);
      expect(text).not.toContain(MNEMONIC.split(' ').slice(0, 3).join(' '));
      expect(text).not.toContain('Generic error');
      expect(text).not.toContain(API_KEY);
      expect(text).not.toContain('breez-api-key');
      expect(text).not.toContain('apiKey');
      expect(text).not.toContain('"config"');
      expect(text).not.toContain('"prf"');
      expect(text).not.toContain('"cause"');
      expect(text).not.toContain('stack');
      expect(text).not.toContain('errorMessage');
    },
  );

  it('reports a rejection without a value as unknown, not as a deadline', async () => {
    const sdk = createFakeSdk();
    sdk.connect.mockImplementationOnce(() => Promise.reject(undefined));
    await connectWallet(sdk.loadSdk);
    expectWalletOpenReport('error', {
      stage: 'connect',
      errorName: 'unknown',
      errorCode: null,
      causeKind: 'unknown',
    });
  });

  it('reports only the first failure until the wallet was ready again', async () => {
    const sdk = createFakeSdk();
    sdk.connect.mockRejectedValueOnce(new Error('Network error: down'));
    sdk.connect.mockRejectedValueOnce(new Error('Storage error: other'));
    await connectWallet(sdk.loadSdk);
    await connectWallet(sdk.loadSdk);
    expectWalletOpenReport('error', { stage: 'connect', errorCode: 'network' });
    expect(logInteraction).toHaveBeenCalledTimes(1);
    expect(useWalletStore.getState().status).toBe('error');
  });
});

describe('wallet opened event', () => {
  const KEPT_KEY = '21gifts.wallet-kept';

  /** The props of every `wallet_opened` event sent so far. */
  function opened(): unknown[] {
    return vi
      .mocked(logInteraction)
      .mock.calls.filter(([name]) => name === 'wallet_opened')
      .map(([, props]) => props);
  }

  function wait(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /** Records a finished sync `agoMs` before now, or without its time like an old record. */
  function keep(agoMs: number | null, identityPubkey = IDENTITY): void {
    window.localStorage.setItem(
      KEPT_KEY,
      JSON.stringify({
        identityPubkey,
        zero: false,
        ...(agoMs === null ? {} : { syncedAtMs: Date.now() - agoMs }),
      }),
    );
  }

  /** A listed payment created `agoMs` before now. */
  function payment(id: string, agoMs: number, fields: Partial<WalletPayment> = {}): WalletPayment {
    return {
      id,
      direction: 'received',
      amountSats: 1_234,
      feesSats: 0,
      timestamp: Date.now() - agoMs,
      status: 'completed',
      method: 'spark',
      senderComment: null,
      info: {},
      ...fields,
    } as WalletPayment;
  }

  /** A wallet whose steps take 100, 200, and 300 ms, and whose kept balance never answers. */
  function timedSdk(): ReturnType<typeof createFakeSdk> {
    const sdk = createFakeSdk({
      getInfo: async (options) => {
        if (options?.ensureSynced !== true) {
          return new Promise<never>(() => undefined);
        }
        await wait(300);
        return { balanceSats: 21_000, identityPubkey: IDENTITY };
      },
    });
    sdk.connect.mockImplementation(async () => {
      await wait(200);
      return sdk.connection;
    });
    const loadSdk: WalletSdkLoader = vi.fn(async () => {
      await wait(100);
      return sdkOf(sdk.connect);
    });
    return { ...sdk, loadSdk };
  }

  /** The payment list of `sdk` answers only when the returned function is called. */
  function holdList(sdk: ReturnType<typeof createFakeSdk>): (list: WalletPayment[]) => void {
    let answer!: (list: WalletPayment[]) => void;
    sdk.connection.listPayments.mockReturnValue(
      new Promise<WalletPayment[]>((resolve) => {
        answer = resolve;
      }),
    );
    return (list) => {
      answer(list);
    };
  }

  function setVisibility(state: 'visible' | 'hidden'): void {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    document.dispatchEvent(new Event('visibilitychange'));
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0);
    rememberSessionPhrase(MNEMONIC);
  });

  afterEach(async () => {
    await disconnectWallet();
    vi.mocked(Math.random).mockRestore();
    Reflect.deleteProperty(document, 'visibilityState');
    vi.useRealTimers();
  });

  it('splits an open that works at the first attempt into its steps', async () => {
    void connectWallet(timedSdk().loadSdk);
    await vi.advanceTimersByTimeAsync(599);
    expect(opened()).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(useWalletStore.getState().status).toBe('ready');
    expect(opened()).toEqual([
      {
        elapsedMs: 600,
        attempts: 1,
        loadMs: 100,
        connectMs: 200,
        syncMs: 300,
        keptMs: null,
        receivedCount: null,
        receivedCapped: false,
        sinceLastSyncMs: null,
        hidden: false,
        online: true,
      },
    ]);
  });

  it('counts the attempts and the time of an open that needed automatic retries', async () => {
    const sdk = timedSdk();
    sdk.connect.mockRejectedValueOnce(new Error('unreachable'));
    sdk.connect.mockRejectedValueOnce(new Error('unreachable'));
    void connectWallet(sdk.loadSdk);
    // 100 ms, a pause of 2 s, 100 ms, a pause of 4 s, then the 600 ms of the attempt that works.
    await vi.advanceTimersByTimeAsync(6_800);
    expect(opened()).toEqual([
      expect.objectContaining({
        elapsedMs: 6_800,
        attempts: 3,
        loadMs: 100,
        connectMs: 200,
        syncMs: 300,
      }),
    ]);
  });

  it('starts over when Try again replaces the open', async () => {
    const sdk = timedSdk();
    sdk.connect.mockRejectedValueOnce(new Error('unreachable'));
    void connectWallet(sdk.loadSdk);
    await vi.advanceTimersByTimeAsync(1_000);
    void connectWallet(sdk.loadSdk);
    await vi.advanceTimersByTimeAsync(600);
    expect(opened()).toEqual([expect.objectContaining({ elapsedMs: 600, attempts: 1 })]);
  });

  it.each([
    ['with the time of the last sync', 60_000, 60_000, 1],
    ['from an old record without that time', null, null, null],
  ])(
    'says when the kept balance showed, %s',
    async (_case, agoMs, sinceLastSyncMs, receivedCount) => {
      keep(agoMs);
      const sdk = createFakeSdk({
        getInfo: async (options) => {
          await wait(options?.ensureSynced === true ? 500 : 40);
          return { balanceSats: 21_000, identityPubkey: IDENTITY };
        },
      });
      sdk.connection.listPayments.mockResolvedValue([payment('new', 1_000)]);
      void connectWallet(sdk.loadSdk);
      await vi.advanceTimersByTimeAsync(40);
      expect(useWalletStore.getState().keptBalanceSats).toBe(21_000);
      await vi.advanceTimersByTimeAsync(260);
      sdk.listeners[0]?.({ type: 'synced' });
      await vi.advanceTimersByTimeAsync(200);
      expect(opened()).toEqual([
        expect.objectContaining({ keptMs: 40, syncMs: 340, sinceLastSyncMs, receivedCount }),
      ]);
    },
  );

  it('knows no last sync when the record is of another wallet', async () => {
    keep(60_000, `03${'b'.repeat(64)}`);
    const sdk = timedSdk();
    sdk.connection.listPayments.mockResolvedValue([payment('new', 1_000)]);
    void connectWallet(sdk.loadSdk);
    await vi.advanceTimersByTimeAsync(600);
    expect(opened()).toEqual([
      expect.objectContaining({ sinceLastSyncMs: null, receivedCount: null }),
    ]);
  });

  it.each([
    ['none', (): WalletPayment[] => [payment('old', 60_001), payment('at-sync', 60_000)], 0, false],
    [
      'only received, completed, newer ones',
      (): WalletPayment[] => [
        payment('new-1', 1_000),
        payment('sent', 2_000, { direction: 'sent' }),
        payment('pending', 3_000, { status: 'pending' }),
        payment('new-2', 59_999),
        payment('old', 70_000),
      ],
      2,
      false,
    ],
    [
      'a full list as a lower bound',
      (): WalletPayment[] => Array.from({ length: 100 }, (_, i) => payment(`p-${i}`, 1_000 + i)),
      100,
      true,
    ],
  ])('counts the payments since the last sync: %s', async (_case, list, count, capped) => {
    keep(60_000);
    const sdk = timedSdk();
    sdk.connection.listPayments.mockResolvedValue(list());
    void connectWallet(sdk.loadSdk);
    await vi.advanceTimersByTimeAsync(600);
    expect(opened()).toEqual([
      expect.objectContaining({
        receivedCount: count,
        receivedCapped: capped,
        sinceLastSyncMs: 60_000,
      }),
    ]);
    expect(sdk.connection.listPayments).toHaveBeenCalledTimes(1);
    // Durations, counts, and flags only.
    for (const value of Object.values(opened()[0] as Record<string, unknown>)) {
      expect(value === null || typeof value === 'number' || typeof value === 'boolean').toBe(true);
    }
  });

  it('is sent without a count when the payment list cannot be read', async () => {
    keep(60_000);
    const sdk = timedSdk();
    sdk.connection.listPayments.mockRejectedValue(new Error('list failed'));
    void connectWallet(sdk.loadSdk);
    await vi.advanceTimersByTimeAsync(600);
    expect(opened()).toEqual([
      expect.objectContaining({
        receivedCount: null,
        receivedCapped: false,
        sinceLastSyncMs: 60_000,
      }),
    ]);
  });

  it('waits for the payment list without delaying ready or stretching the times', async () => {
    keep(60_000);
    const sdk = timedSdk();
    const answer = holdList(sdk);
    void connectWallet(sdk.loadSdk);
    await vi.advanceTimersByTimeAsync(600);
    expect(useWalletStore.getState().status).toBe('ready');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(opened()).toEqual([]);
    answer([payment('new', 10_000)]);
    await vi.advanceTimersByTimeAsync(0);
    expect(opened()).toEqual([
      expect.objectContaining({ elapsedMs: 600, syncMs: 300, receivedCount: 1 }),
    ]);
  });

  it('is sent once at ready when the payment list was in before', async () => {
    keep(60_000);
    const sdk = createFakeSdk();
    const reads: Array<() => void> = [];
    sdk.connection.getInfo.mockImplementation(
      (options?: { ensureSynced?: boolean }) =>
        // The kept read never answers; the first synced read and the refresh answer on demand.
        new Promise((resolve) => {
          if (options?.ensureSynced === true || sdk.listeners.length > 0) {
            reads.push(() => {
              resolve({ balanceSats: 21_000, identityPubkey: IDENTITY });
            });
          }
        }),
    );
    sdk.connection.listPayments.mockResolvedValue([payment('new', 1_000)]);
    void connectWallet(sdk.loadSdk);
    await vi.advanceTimersByTimeAsync(0);
    sdk.listeners[0]?.({ type: 'synced' });
    // The first read is overtaken by the refresh, so the list is read while still connecting.
    reads[0]?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(sdk.connection.listPayments).toHaveBeenCalledTimes(1);
    expect(useWalletStore.getState().status).toBe('connecting');
    expect(opened()).toEqual([]);
    reads[1]?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(useWalletStore.getState().status).toBe('ready');
    expect(opened()).toEqual([expect.objectContaining({ receivedCount: 1 })]);
  });

  it('is sent without a count when the payment list does not come in time, and not again later', async () => {
    keep(60_000);
    const sdk = timedSdk();
    const answer = holdList(sdk);
    void connectWallet(sdk.loadSdk);
    await vi.advanceTimersByTimeAsync(600 + WALLET_OPENED_REPORT_WAIT_MS - 1);
    expect(opened()).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(opened()).toEqual([
      expect.objectContaining({ elapsedMs: 600, receivedCount: null, receivedCapped: false }),
    ]);
    answer([payment('new', 1_000)]);
    await vi.advanceTimersByTimeAsync(0);
    expect(opened()).toHaveLength(1);
  });

  it('counts no list that comes after the wait, also when the timer runs late', async () => {
    keep(60_000);
    const sdk = timedSdk();
    const answer = holdList(sdk);
    void connectWallet(sdk.loadSdk);
    await vi.advanceTimersByTimeAsync(600);
    const list = Array.from({ length: 100 }, (_, i) => payment(`p-${i}`, 1_000 + i));
    // Moves the clock without running the timer, like a throttled background tab.
    vi.setSystemTime(Date.now() + WALLET_OPENED_REPORT_WAIT_MS + 1);
    answer(list);
    await vi.advanceTimersByTimeAsync(0);
    expect(opened()).toEqual([
      expect.objectContaining({ receivedCount: null, receivedCapped: false }),
    ]);
  });

  it('is recorded under the session the wallet became ready with', async () => {
    useAuthStore.setState({ session: 'sess-ready' });
    const sdk = timedSdk();
    const answer = holdList(sdk);
    void connectWallet(sdk.loadSdk);
    await vi.advanceTimersByTimeAsync(600);
    useAuthStore.setState({ session: 'sess-other' });
    answer([]);
    await vi.advanceTimersByTimeAsync(0);
    // The log drops an event whose session is no longer the current one.
    expect(logInteraction).toHaveBeenCalledWith('wallet_opened', expect.anything(), 'sess-ready');
  });

  it('is not sent when the member signs out before the payment list is in', async () => {
    const sdk = timedSdk();
    const answer = holdList(sdk);
    void connectWallet(sdk.loadSdk);
    await vi.advanceTimersByTimeAsync(600);
    await disconnectWallet();
    answer([]);
    await vi.advanceTimersByTimeAsync(2 * WALLET_OPENED_REPORT_WAIT_MS);
    expect(opened()).toEqual([]);
  });

  it('is sent only for the newer open when that starts before the payment list is in', async () => {
    keep(60_000);
    const first = timedSdk();
    const answer = holdList(first);
    void connectWallet(first.loadSdk);
    await vi.advanceTimersByTimeAsync(600);
    const second = createFakeSdk();
    // Its kept read never answers, so the synced one makes it ready.
    second.connection.getInfo.mockImplementation((options?: { ensureSynced?: boolean }) =>
      options?.ensureSynced === true
        ? Promise.resolve({ balanceSats: 1, identityPubkey: IDENTITY })
        : new Promise(() => undefined),
    );
    void connectWallet(second.loadSdk);
    answer([payment('new', 1_000)]);
    await vi.advanceTimersByTimeAsync(2 * WALLET_OPENED_REPORT_WAIT_MS);
    expect(opened()).toEqual([expect.objectContaining({ elapsedMs: 0, receivedCount: 0 })]);
  });

  it('says that the page was hidden during the open, also when it is visible again', async () => {
    void connectWallet(timedSdk().loadSdk);
    await vi.advanceTimersByTimeAsync(150);
    setVisibility('hidden');
    setVisibility('visible');
    await vi.advanceTimersByTimeAsync(450);
    expect(opened()).toEqual([expect.objectContaining({ hidden: true })]);
  });

  it('says that the page was hidden when the open started hidden, and forgets it for the next open', async () => {
    setVisibility('hidden');
    void connectWallet(timedSdk().loadSdk);
    setVisibility('visible');
    await vi.advanceTimersByTimeAsync(600);
    // Hidden after the open is no part of it.
    setVisibility('hidden');
    setVisibility('visible');
    void connectWallet(timedSdk().loadSdk);
    await vi.advanceTimersByTimeAsync(600);
    expect(opened()).toEqual([
      expect.objectContaining({ hidden: true }),
      expect.objectContaining({ hidden: false }),
    ]);
  });

  it('is not sent again by a later balance refresh, but by the open after a failed one', async () => {
    const sdk = createFakeSdk();
    await connectWallet(sdk.loadSdk);
    await vi.advanceTimersByTimeAsync(0);
    expect(opened()).toHaveLength(1);
    sdk.listeners[0]?.({ type: 'synced' });
    await vi.advanceTimersByTimeAsync(10_000);
    await refreshWallet({ ensureSynced: true });
    await vi.advanceTimersByTimeAsync(WALLET_OPENED_REPORT_WAIT_MS);
    expect(opened()).toHaveLength(1);
    sdk.connection.getInfo.mockRejectedValueOnce(new Error('read failed'));
    // Of the retry: the kept balance does not show, so its first synced read makes it ready.
    await refreshWallet();
    sdk.connection.getInfo.mockRejectedValueOnce(new Error('no kept balance'));
    await vi.advanceTimersByTimeAsync(WALLET_RETRY_BASE_MS);
    expect(opened()).toHaveLength(2);
    expect(opened()[1]).toMatchObject({
      attempts: 1,
      elapsedMs: 0,
      sinceLastSyncMs: 10_000 + WALLET_OPENED_REPORT_WAIT_MS + WALLET_RETRY_BASE_MS,
    });
  });
});

describe('automatic retries after a failed open', () => {
  /** Nominal pauses of the first retries: doubling from the base, then the cap. */
  const NOMINAL_MS = [2_000, 4_000, 8_000, 16_000, 32_000, 60_000, 60_000];
  let random: ReturnType<typeof vi.spyOn>;

  /** A loader whose every connect is refused, so each attempt fails at once. */
  function refusingSdk(): ReturnType<typeof createFakeSdk> {
    return createFakeSdk({
      connect: async () => {
        throw new Error('unreachable');
      },
    });
  }

  function setOnline(online: boolean): void {
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => online });
  }

  function setVisibility(state: 'visible' | 'hidden'): void {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  }

  beforeEach(() => {
    vi.useFakeTimers();
    // No jitter unless a test asks for it: every pause is the nominal one.
    random = vi.spyOn(Math, 'random').mockReturnValue(0);
    rememberSessionPhrase(MNEMONIC);
  });

  afterEach(async () => {
    await disconnectWallet();
    random.mockRestore();
    Reflect.deleteProperty(window.navigator, 'onLine');
    Reflect.deleteProperty(document, 'visibilityState');
    vi.useRealTimers();
  });

  it('states the backoff values', () => {
    expect(WALLET_RETRY_BASE_MS).toBe(2_000);
    expect(WALLET_RETRY_CAP_MS).toBe(60_000);
    expect(WALLET_RETRY_JITTER).toBe(0.2);
  });

  it('retries with doubling pauses up to the cap and keeps the error state', async () => {
    const { loadSdk } = refusingSdk();
    await connectWallet(loadSdk);
    expect(loadSdk).toHaveBeenCalledTimes(1);
    expect(useWalletStore.getState()).toMatchObject({ status: 'error', retrying: true });
    const statuses: string[] = [];
    const unsub = useWalletStore.subscribe((state) => {
      statuses.push(state.status);
    });
    let attempts = 1;
    for (const pause of NOMINAL_MS) {
      await vi.advanceTimersByTimeAsync(pause - 1);
      expect(loadSdk).toHaveBeenCalledTimes(attempts);
      await vi.advanceTimersByTimeAsync(1);
      attempts += 1;
      expect(loadSdk).toHaveBeenCalledTimes(attempts);
      expect(useWalletStore.getState()).toMatchObject({ status: 'error', retrying: true });
    }
    unsub();
    expect(statuses.every((status) => status === 'error')).toBe(true);
    expectWalletOpenReport('error');
    expect(logInteraction).toHaveBeenCalledTimes(1);
  });

  it('shortens each pause by the jitter and never exceeds the cap', async () => {
    random.mockReturnValue(1);
    const { loadSdk } = refusingSdk();
    await connectWallet(loadSdk);
    await vi.advanceTimersByTimeAsync(1_599);
    expect(loadSdk).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(loadSdk).toHaveBeenCalledTimes(2);
    // 3 200, 6 400, 12 800, 25 600, then the capped pause of 48 000.
    await vi.advanceTimersByTimeAsync(3_200 + 6_400 + 12_800 + 25_600);
    expect(loadSdk).toHaveBeenCalledTimes(6);
    await vi.advanceTimersByTimeAsync(47_999);
    expect(loadSdk).toHaveBeenCalledTimes(6);
    await vi.advanceTimersByTimeAsync(1);
    expect(loadSdk).toHaveBeenCalledTimes(7);
  });

  it('becomes ready by itself, ends the cycle, and reports the next failed open again', async () => {
    const sdk = createFakeSdk();
    sdk.connect.mockRejectedValueOnce(new Error('unreachable'));
    sdk.connect.mockRejectedValueOnce(new Error('unreachable'));
    const removeWindow = vi.spyOn(window, 'removeEventListener');
    const removeDocument = vi.spyOn(document, 'removeEventListener');
    await connectWallet(sdk.loadSdk);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(useWalletStore.getState()).toMatchObject({ status: 'error', retrying: true });
    await vi.advanceTimersByTimeAsync(4_000);
    expect(useWalletStore.getState()).toMatchObject({
      status: 'ready',
      balanceSats: 21_000,
      retrying: false,
    });
    expect(sdk.connect).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(0);
    expect(removeWindow).toHaveBeenCalledWith('online', expect.any(Function));
    expect(removeDocument).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
    expect(captureMessage).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(sdk.connect).toHaveBeenCalledTimes(3);
    removeWindow.mockRestore();
    removeDocument.mockRestore();

    await connectWallet(refusingSdk().loadSdk);
    expect(captureMessage).toHaveBeenCalledTimes(2);
    expect(vi.mocked(logInteraction).mock.calls.map(([name]) => name)).toEqual([
      'wallet_open_failed',
      'wallet_opened',
      'wallet_open_failed',
    ]);
  });

  it('reports a timeout once and stays silent while later retries time out', async () => {
    const { loadSdk } = createFakeSdk({
      connect: () => new Promise<WalletConnection>(() => undefined),
    });
    const pending = connectWallet(loadSdk);
    await vi.advanceTimersByTimeAsync(30_000);
    await pending;
    expectWalletOpenReport('timeout');
    await vi.advanceTimersByTimeAsync(2_000);
    expect(loadSdk).toHaveBeenCalledTimes(2);
    // The retry runs into its own 30 s deadline, then waits 4 s for the next one.
    await vi.advanceTimersByTimeAsync(30_000);
    expect(useWalletStore.getState()).toMatchObject({ status: 'error', retrying: true });
    await vi.advanceTimersByTimeAsync(3_999);
    expect(loadSdk).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(loadSdk).toHaveBeenCalledTimes(3);
    expect(captureMessage).toHaveBeenCalledTimes(1);
    expect(logInteraction).toHaveBeenCalledTimes(1);
  });

  it('does not report again after Try again while the wallet was never ready', async () => {
    const { loadSdk } = refusingSdk();
    await connectWallet(loadSdk);
    await connectWallet(loadSdk);
    await connectWallet(loadSdk);
    expect(captureMessage).toHaveBeenCalledTimes(1);
    expect(logInteraction).toHaveBeenCalledTimes(1);
  });

  it('reports the first failed open of the next sign-in', async () => {
    const { loadSdk } = refusingSdk();
    await connectWallet(loadSdk);
    await disconnectWallet();
    await connectWallet(loadSdk);
    expect(captureMessage).toHaveBeenCalledTimes(2);
  });

  it('retries at once and starts the backoff again when the browser is online again', async () => {
    const { loadSdk } = refusingSdk();
    await connectWallet(loadSdk);
    await vi.advanceTimersByTimeAsync(2_000 + 4_000);
    expect(loadSdk).toHaveBeenCalledTimes(3);
    // The next retry would follow after 8 s.
    await vi.advanceTimersByTimeAsync(1_000);
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);
    expect(loadSdk).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(1_999);
    expect(loadSdk).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(1);
    expect(loadSdk).toHaveBeenCalledTimes(5);
  });

  it('waits while the browser is offline and continues on the online event', async () => {
    const { loadSdk } = refusingSdk();
    await connectWallet(loadSdk);
    setOnline(false);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(loadSdk).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(useWalletStore.getState()).toMatchObject({ status: 'error', retrying: true });
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);
    expect(loadSdk).toHaveBeenCalledTimes(1);
    setOnline(true);
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);
    expect(loadSdk).toHaveBeenCalledTimes(2);
  });

  it('waits while the tab is hidden and retries at once when it is visible again', async () => {
    const { loadSdk } = refusingSdk();
    await connectWallet(loadSdk);
    await vi.advanceTimersByTimeAsync(2_000 + 4_000);
    expect(loadSdk).toHaveBeenCalledTimes(3);
    setVisibility('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(600_000);
    expect(loadSdk).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(0);
    setVisibility('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(loadSdk).toHaveBeenCalledTimes(4);
    // The backoff started again: the next retry follows after 2 s, not 8 s.
    await vi.advanceTimersByTimeAsync(2_000);
    expect(loadSdk).toHaveBeenCalledTimes(5);
  });

  it('does not start a second attempt when a trigger arrives while a retry runs', async () => {
    let refuse!: (reason: Error) => void;
    const sdk = createFakeSdk();
    sdk.connect.mockRejectedValueOnce(new Error('unreachable'));
    sdk.connect.mockRejectedValueOnce(new Error('unreachable'));
    sdk.connect.mockImplementationOnce(
      () =>
        new Promise<WalletConnection>((_resolve, reject) => {
          refuse = reject;
        }),
    );
    sdk.connect.mockRejectedValue(new Error('unreachable'));
    await connectWallet(sdk.loadSdk);
    await vi.advanceTimersByTimeAsync(2_000 + 4_000);
    expect(sdk.connect).toHaveBeenCalledTimes(3);
    window.dispatchEvent(new Event('online'));
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(sdk.connect).toHaveBeenCalledTimes(3);
    refuse(new Error('unreachable'));
    await vi.advanceTimersByTimeAsync(0);
    // The trigger reset the backoff, so the retry after this failure follows after 2 s.
    await vi.advanceTimersByTimeAsync(1_999);
    expect(sdk.connect).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(1);
    expect(sdk.connect).toHaveBeenCalledTimes(4);
  });

  it('stops on sign-out: no timer, no listener, no further attempt', async () => {
    const { loadSdk } = refusingSdk();
    await connectWallet(loadSdk);
    expect(vi.getTimerCount()).toBe(1);
    await disconnectWallet();
    expect(vi.getTimerCount()).toBe(0);
    expect(useWalletStore.getState()).toMatchObject({ status: 'locked', retrying: false });
    window.dispatchEvent(new Event('online'));
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(600_000);
    expect(loadSdk).toHaveBeenCalledTimes(1);
  });

  it('closes the connection of a retry that was still running at sign-out', async () => {
    let open!: (connection: WalletConnection) => void;
    const sdk = createFakeSdk();
    sdk.connect.mockRejectedValueOnce(new Error('unreachable'));
    sdk.connect.mockImplementationOnce(
      () =>
        new Promise<WalletConnection>((resolve) => {
          open = resolve;
        }),
    );
    await connectWallet(sdk.loadSdk);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(sdk.connect).toHaveBeenCalledTimes(2);
    await disconnectWallet();
    open(sdk.connection as unknown as WalletConnection);
    await vi.advanceTimersByTimeAsync(0);
    expect(sdk.connection.disconnect).toHaveBeenCalledTimes(1);
    expect(sdk.connection.getInfo).not.toHaveBeenCalled();
    expect(useWalletStore.getState()).toMatchObject({ status: 'locked', retrying: false });
    // Only the deadline of that closed attempt is left; it starts nothing.
    await vi.advanceTimersByTimeAsync(600_000);
    expect(sdk.connect).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('Try again supersedes a waiting retry and starts the cycle over', async () => {
    const { loadSdk } = refusingSdk();
    await connectWallet(loadSdk);
    await vi.advanceTimersByTimeAsync(2_000 + 4_000);
    expect(loadSdk).toHaveBeenCalledTimes(3);
    const statuses: string[] = [];
    const unsub = useWalletStore.subscribe((state) => {
      statuses.push(`${state.status}:${String(state.retrying)}`);
    });
    await connectWallet(loadSdk);
    unsub();
    expect(statuses).toContain('connecting:false');
    expect(loadSdk).toHaveBeenCalledTimes(4);
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(1_999);
    expect(loadSdk).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(1);
    expect(loadSdk).toHaveBeenCalledTimes(5);
  });

  it('a newer run supersedes a running retry, whose late connection is closed', async () => {
    let open!: (connection: WalletConnection) => void;
    const stale = createFakeSdk();
    stale.connect.mockRejectedValueOnce(new Error('unreachable'));
    stale.connect.mockImplementationOnce(
      () =>
        new Promise<WalletConnection>((resolve) => {
          open = resolve;
        }),
    );
    await connectWallet(stale.loadSdk);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(stale.connect).toHaveBeenCalledTimes(2);
    const fresh = createFakeSdk({
      getInfo: async () => ({ balanceSats: 99_000, identityPubkey: IDENTITY }),
    });
    await connectWallet(fresh.loadSdk);
    expect(useWalletStore.getState()).toMatchObject({ status: 'ready', balanceSats: 99_000 });
    open(stale.connection as unknown as WalletConnection);
    await vi.advanceTimersByTimeAsync(0);
    expect(stale.connection.disconnect).toHaveBeenCalledTimes(1);
    expect(fresh.connection.disconnect).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(stale.connect).toHaveBeenCalledTimes(2);
    expect(fresh.connect).toHaveBeenCalledTimes(1);
    expect(useWalletStore.getState()).toMatchObject({ status: 'ready', balanceSats: 99_000 });
    expect(captureMessage).toHaveBeenCalledTimes(1);
  });

  it('ends the cycle when the phrase or the key is gone at the next retry', async () => {
    const { loadSdk } = refusingSdk();
    await connectWallet(loadSdk);
    clearSessionPhrase();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(loadSdk).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(useWalletStore.getState().retrying).toBe(false);

    rememberSessionPhrase(MNEMONIC);
    await connectWallet(loadSdk);
    expect(useWalletStore.getState().retrying).toBe(true);
    delete process.env.NEXT_PUBLIC_BREEZ_API_KEY;
    await vi.advanceTimersByTimeAsync(2_000);
    expect(loadSdk).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
    expect(useWalletStore.getState().retrying).toBe(false);
  });

  it('plans no retry when the phrase or the key is gone at the failure', async () => {
    for (const remove of [
      (): void => clearSessionPhrase(),
      (): void => {
        delete process.env.NEXT_PUBLIC_BREEZ_API_KEY;
      },
    ]) {
      process.env.NEXT_PUBLIC_BREEZ_API_KEY = API_KEY;
      rememberSessionPhrase(MNEMONIC);
      let refuse!: (reason: Error) => void;
      const sdk = createFakeSdk({
        connect: () =>
          new Promise<WalletConnection>((_resolve, reject) => {
            refuse = reject;
          }),
      });
      const pending = connectWallet(sdk.loadSdk);
      await vi.advanceTimersByTimeAsync(0);
      remove();
      refuse(new Error('unreachable'));
      await pending;
      expect(useWalletStore.getState()).toMatchObject({ status: 'error', retrying: false });
      expect(vi.getTimerCount()).toBe(0);
    }
  });

  it('opens the wallet again after a balance read failed', async () => {
    const sdk = createFakeSdk();
    await connectWallet(sdk.loadSdk);
    expect(useWalletStore.getState().status).toBe('ready');
    sdk.connection.getInfo.mockRejectedValueOnce(new Error('read failed'));
    await refreshWallet();
    expect(useWalletStore.getState()).toMatchObject({ status: 'error', retrying: true });
    expect(captureMessage).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(sdk.connect).toHaveBeenCalledTimes(2);
    expect(useWalletStore.getState()).toMatchObject({ status: 'ready', retrying: false });
    expect(captureMessage).not.toHaveBeenCalled();
  });

  /**
   * A wallet that connects but whose first balance read fails, and whose
   * disconnect only finishes when the test says so.
   */
  function slowClosingSdk(): ReturnType<typeof createFakeSdk> & { finishDisconnect: () => void } {
    const pending: Array<() => void> = [];
    const sdk = createFakeSdk({
      getInfo: async () => {
        throw new Error('read failed');
      },
      disconnect: () =>
        new Promise<void>((resolve) => {
          pending.push(resolve);
        }),
    });
    return {
      ...sdk,
      finishDisconnect: () => {
        for (const resolve of pending.splice(0)) {
          resolve();
        }
      },
    };
  }

  it('plans no retry and lets no trigger open a connection while the failed one is still disconnecting', async () => {
    const sdk = slowClosingSdk();
    void connectWallet(sdk.loadSdk);
    await vi.advanceTimersByTimeAsync(0);
    expect(sdk.connect).toHaveBeenCalledTimes(1);
    expect(sdk.connection.disconnect).toHaveBeenCalledTimes(1);
    expect(useWalletStore.getState()).toMatchObject({ status: 'error', retrying: true });
    // The disconnect is still running: longer than the first pause, and no retry has started.
    await vi.advanceTimersByTimeAsync(3_000);
    expect(sdk.connect).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event('online'));
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sdk.connect).toHaveBeenCalledTimes(1);
    expect(sdk.loadSdk).toHaveBeenCalledTimes(1);
    expect(useWalletStore.getState()).toMatchObject({ status: 'error', retrying: true });
    // Once it has finished, the first pause starts from there.
    sdk.finishDisconnect();
    await vi.advanceTimersByTimeAsync(1_999);
    expect(sdk.connect).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(sdk.connect).toHaveBeenCalledTimes(2);
    // The retry failed the same way: its trigger waits for its own disconnect too.
    expect(sdk.connection.disconnect).toHaveBeenCalledTimes(2);
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(4_000);
    expect(sdk.connect).toHaveBeenCalledTimes(2);
    sdk.finishDisconnect();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(sdk.connect).toHaveBeenCalledTimes(3);
  });

  it('goes on after 5 s when the disconnect never settles', async () => {
    expect(WALLET_RETRY_DISCONNECT_WAIT_MS).toBe(5_000);
    const sdk = slowClosingSdk();
    void connectWallet(sdk.loadSdk);
    await vi.advanceTimersByTimeAsync(0);
    expect(sdk.connection.disconnect).toHaveBeenCalledTimes(1);
    // Until the wait is over nothing starts, not even on a trigger.
    await vi.advanceTimersByTimeAsync(4_999);
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);
    expect(sdk.connect).toHaveBeenCalledTimes(1);
    // At 5 s the first pause of 2 s starts as if the disconnect had finished.
    await vi.advanceTimersByTimeAsync(1 + 1_999);
    expect(sdk.connect).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(sdk.connect).toHaveBeenCalledTimes(2);
    expect(useWalletStore.getState()).toMatchObject({ status: 'error', retrying: true });
    // The retry failed the same way; its disconnect hangs too. The next pause is 4 s after its 5 s wait.
    expect(sdk.connection.disconnect).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(5_000 + 3_999);
    expect(sdk.connect).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(sdk.connect).toHaveBeenCalledTimes(3);
    // It keeps going without a limit, never held back for more than the wait.
    await vi.advanceTimersByTimeAsync(5_000 + 8_000);
    expect(sdk.connect).toHaveBeenCalledTimes(4);
  });

  it('retries at once on a trigger after the wait for a hanging disconnect is over, and a late end of that disconnect changes nothing', async () => {
    const sdk = slowClosingSdk();
    void connectWallet(sdk.loadSdk);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(sdk.connect).toHaveBeenCalledTimes(1);
    // The pause is running now; the old disconnect finishing late must not plan a second retry.
    sdk.finishDisconnect();
    await vi.advanceTimersByTimeAsync(500);
    expect(sdk.connect).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);
    expect(sdk.connect).toHaveBeenCalledTimes(2);
    // Only that one retry ran: the timer of the replaced pause is gone.
    sdk.finishDisconnect();
    await vi.advanceTimersByTimeAsync(1_999);
    expect(sdk.connect).toHaveBeenCalledTimes(2);
  });

  it('retries at once on a trigger that arrives after the disconnect has finished', async () => {
    const sdk = slowClosingSdk();
    void connectWallet(sdk.loadSdk);
    await vi.advanceTimersByTimeAsync(0);
    sdk.finishDisconnect();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sdk.connect).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);
    expect(sdk.connect).toHaveBeenCalledTimes(2);
  });

  it('plans no retry when the member signs out while the failed connection is still disconnecting', async () => {
    const sdk = slowClosingSdk();
    void connectWallet(sdk.loadSdk);
    await vi.advanceTimersByTimeAsync(0);
    await disconnectWallet();
    expect(useWalletStore.getState()).toMatchObject({ status: 'locked', retrying: false });
    sdk.finishDisconnect();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(sdk.connect).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(useWalletStore.getState()).toMatchObject({ status: 'locked', retrying: false });
  });

  it('Try again does not wait for that disconnect, and the old plan is dropped', async () => {
    const sdk = slowClosingSdk();
    void connectWallet(sdk.loadSdk);
    await vi.advanceTimersByTimeAsync(0);
    const fresh = createFakeSdk({
      getInfo: async () => ({ balanceSats: 99_000, identityPubkey: IDENTITY }),
    });
    await connectWallet(fresh.loadSdk);
    expect(useWalletStore.getState()).toMatchObject({
      status: 'ready',
      balanceSats: 99_000,
      retrying: false,
    });
    sdk.finishDisconnect();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(sdk.connect).toHaveBeenCalledTimes(1);
    expect(fresh.connect).toHaveBeenCalledTimes(1);
    expect(fresh.connection.disconnect).not.toHaveBeenCalled();
    expect(useWalletStore.getState().status).toBe('ready');
  });

  it('lets ensureWalletConnected open the wallet itself while a retry is waiting', async () => {
    const sdk = createFakeSdk();
    sdk.connect.mockRejectedValueOnce(new Error('unreachable'));
    await connectWallet(sdk.loadSdk);
    expect(useWalletStore.getState()).toMatchObject({ status: 'error', retrying: true });
    await expect(ensureWalletConnected(sdk.loadSdk)).resolves.toBe(IDENTITY);
    expect(sdk.connect).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('listenForWalletPhrase', () => {
  it('connects when a phrase is remembered and disconnects when cleared', async () => {
    const { loadSdk } = createFakeSdk();
    const unsub = listenForWalletPhrase(loadSdk);
    rememberSessionPhrase(MNEMONIC);
    await vi.waitFor(() => {
      expect(useWalletStore.getState().status).toBe('ready');
    });
    clearSessionPhrase();
    await vi.waitFor(() => {
      expect(useWalletStore.getState().status).toBe('locked');
    });
    unsub();
  });

  it('disconnects on logout via clearAuth', async () => {
    const { loadSdk } = createFakeSdk();
    rememberSessionPhrase(MNEMONIC);
    const unsub = listenForWalletPhrase(loadSdk);
    await vi.waitFor(() => {
      expect(useWalletStore.getState().status).toBe('ready');
    });
    useAuthStore.getState().clearAuth();
    await vi.waitFor(() => {
      expect(useWalletStore.getState().status).toBe('locked');
    });
    unsub();
  });

  it('connects immediately when a phrase is already present', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk } = createFakeSdk();
    const unsub = listenForWalletPhrase(loadSdk);
    await vi.waitFor(() => {
      expect(useWalletStore.getState().status).toBe('ready');
    });
    unsub();
  });

  it('unsubscribe stops reacting to phrase changes', async () => {
    const { loadSdk } = createFakeSdk();
    const unsub = listenForWalletPhrase(loadSdk);
    unsub();
    rememberSessionPhrase(MNEMONIC);
    await Promise.resolve();
    expect(loadSdk).not.toHaveBeenCalled();
    expect(useWalletStore.getState().status).toBe('locked');
  });
});

describe('disabled wallet path', () => {
  it('never loads the SDK or adds a window listener when the key is unset', async () => {
    delete process.env.NEXT_PUBLIC_BREEZ_API_KEY;
    useWalletStore.getState().reset();
    const { loadSdk } = createFakeSdk();
    const addSpy = vi.spyOn(window, 'addEventListener');
    await expect(connectWallet(loadSdk)).resolves.toBeUndefined();
    const unsub = listenForWalletPhrase(loadSdk);
    rememberSessionPhrase(MNEMONIC);
    await Promise.resolve();
    expect(loadSdk).not.toHaveBeenCalled();
    expect(sdkImport).not.toHaveBeenCalled();
    expect(addSpy).not.toHaveBeenCalledWith('21gifts:wallet-phrase', expect.any(Function));
    expect(useWalletStore.getState().status).toBe('disabled');
    await expect(ensureWalletConnected(loadSdk)).rejects.toThrow('wallet-connect');
    expect(loadSdk).not.toHaveBeenCalled();
    unsub();
    addSpy.mockRestore();
  });
});

describe('ensureWalletConnected', () => {
  it('connects from the tab phrase and returns the identity key', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connect } = createFakeSdk();
    await expect(ensureWalletConnected(loadSdk)).resolves.toBe(IDENTITY);
    expect(connect).toHaveBeenCalledTimes(1);
  });

  it('reuses a ready connection without connecting again', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connect } = createFakeSdk();
    await connectWallet(loadSdk);
    await expect(ensureWalletConnected(loadSdk)).resolves.toBe(IDENTITY);
    expect(connect).toHaveBeenCalledTimes(1);
  });

  it('waits for an in-flight connection', async () => {
    rememberSessionPhrase(MNEMONIC);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { loadSdk, connect, connection } = createFakeSdk({
      connect: async () => {
        await gate;
        return connection as unknown as WalletConnection;
      },
    });
    const first = connectWallet(loadSdk);
    await vi.waitFor(() => {
      expect(useWalletStore.getState().status).toBe('connecting');
    });
    const ensured = ensureWalletConnected(loadSdk);
    release();
    await first;
    await expect(ensured).resolves.toBe(IDENTITY);
    expect(connect).toHaveBeenCalledTimes(1);
  });

  it('rejects when the connection fails', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk } = createFakeSdk({
      connect: async () => {
        throw new Error('boom');
      },
    });
    await expect(ensureWalletConnected(loadSdk)).rejects.toThrow('wallet-connect');
    expect(useWalletStore.getState().status).toBe('error');
  });

  it('rejects without a tab phrase', async () => {
    const { loadSdk } = createFakeSdk();
    await expect(ensureWalletConnected(loadSdk)).rejects.toThrow('wallet-connect');
    expect(loadSdk).not.toHaveBeenCalled();
  });

  it('rejects when the store is ready but the connection was dropped', async () => {
    useWalletStore.getState().setReady(1, IDENTITY);
    const { loadSdk } = createFakeSdk();
    await expect(ensureWalletConnected(loadSdk)).rejects.toThrow('wallet-connect');
  });
});

describe('appHost', () => {
  it('is the host the page is served from', () => {
    expect(appHost()).toBe(window.location.host);
    expect(appHost()).not.toBe('');
  });
});

describe('receiveWalletSparkAddress', () => {
  it('opens the wallet from the tab phrase on the app host and reads its Spark address', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connect, connection } = createFakeSdk();
    await expect(receiveWalletSparkAddress(loadSdk)).resolves.toBe(SPARK_ADDRESS);
    expect(connect).toHaveBeenCalledWith(MNEMONIC, API_KEY, window.location.host);
    expect(connection.receiveSparkAddress).toHaveBeenCalledTimes(1);
  });

  it('reuses the open wallet', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connect } = createFakeSdk();
    await connectWallet(loadSdk);
    await expect(receiveWalletSparkAddress()).resolves.toBe(SPARK_ADDRESS);
    expect(connect).toHaveBeenCalledTimes(1);
  });

  it('rejects when the wallet cannot be opened', async () => {
    const { loadSdk, connect } = createFakeSdk();
    await expect(receiveWalletSparkAddress(loadSdk)).rejects.toThrow('wallet-connect');
    expect(connect).not.toHaveBeenCalled();
  });

  it('rejects when the wallet closes before the address is read', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection } = createFakeSdk();
    await connectWallet(loadSdk);
    const pending = receiveWalletSparkAddress(loadSdk);
    // The wallet check has passed one tick later; the address is read on the next.
    await Promise.resolve();
    void disconnectWallet();
    await expect(pending).rejects.toThrow('wallet-connect');
    expect(connection.receiveSparkAddress).not.toHaveBeenCalled();
  });

  it('passes an SDK error on', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection } = createFakeSdk();
    connection.receiveSparkAddress.mockRejectedValueOnce(new Error('sdk failed'));
    await expect(receiveWalletSparkAddress(loadSdk)).rejects.toThrow('sdk failed');
  });
});

describe('receiveWalletInvoice', () => {
  it('opens the wallet from the tab phrase and mints an invoice with the note and no amount', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connect, connection } = createFakeSdk();
    await expect(
      receiveWalletInvoice('Transfer to your 21.gifts account', loadSdk),
    ).resolves.toEqual(MINTED);
    expect(connect).toHaveBeenCalledWith(MNEMONIC, API_KEY, window.location.host);
    expect(connection.receiveLightningInvoice).toHaveBeenCalledWith(
      'Transfer to your 21.gifts account',
    );
  });

  it('reuses the open wallet', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connect } = createFakeSdk();
    await connectWallet(loadSdk);
    await expect(receiveWalletInvoice('note')).resolves.toEqual(MINTED);
    expect(connect).toHaveBeenCalledTimes(1);
  });

  it('rejects when the wallet cannot be opened', async () => {
    const { loadSdk, connect } = createFakeSdk();
    await expect(receiveWalletInvoice('note', loadSdk)).rejects.toThrow('wallet-connect');
    expect(connect).not.toHaveBeenCalled();
  });

  it('rejects when the wallet closes before the invoice is minted', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection } = createFakeSdk();
    await connectWallet(loadSdk);
    const pending = receiveWalletInvoice('note', loadSdk);
    await Promise.resolve();
    void disconnectWallet();
    await expect(pending).rejects.toThrow('wallet-connect');
    expect(connection.receiveLightningInvoice).not.toHaveBeenCalled();
  });

  it('passes an SDK error on', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection } = createFakeSdk();
    connection.receiveLightningInvoice.mockRejectedValueOnce(new Error('sdk failed'));
    await expect(receiveWalletInvoice('note', loadSdk)).rejects.toThrow('sdk failed');
  });

  it('gives up at the deadline while the wallet code still loads, and the load carries on', async () => {
    vi.useFakeTimers();
    try {
      rememberSessionPhrase(MNEMONIC);
      const { loadSdk: fastLoad } = createFakeSdk();
      let finishLoad!: () => void;
      const loadSdk = vi.fn(
        () =>
          new Promise<WalletSdk>((resolve) => {
            finishLoad = () => {
              void fastLoad().then(resolve);
            };
          }),
      );
      const pending = receiveWalletInvoice('note', loadSdk);
      const settled = expect(pending).rejects.toThrow('wallet-timeout');
      await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
      await settled;
      expect(loadSdk).toHaveBeenCalledTimes(1);
      finishLoad();
    } finally {
      vi.useRealTimers();
    }
  });

  it('mints nothing for a call that timed out when the shared download finishes later; the retry mints once', async () => {
    vi.useFakeTimers();
    try {
      rememberSessionPhrase(MNEMONIC);
      const { loadSdk: fastLoad, connection } = createFakeSdk();
      let finishLoad!: () => void;
      const download = new Promise<WalletSdk>((resolve) => {
        finishLoad = () => {
          void fastLoad().then(resolve);
        };
      });
      const loadSdk = vi.fn(() => download);
      const timedOut = receiveWalletInvoice('note', loadSdk);
      const settled = expect(timedOut).rejects.toThrow('wallet-timeout');
      await vi.advanceTimersByTimeAsync(WALLET_CONNECT_TIMEOUT_MS);
      await settled;
      finishLoad();
      await vi.advanceTimersByTimeAsync(0);
      await expect(receiveWalletInvoice('note', loadSdk)).resolves.toEqual(MINTED);
      expect(connection.receiveLightningInvoice).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('on-chain deposits of the connected wallet', () => {
  it('rejects every call without a connection', async () => {
    await expect(receiveWalletBitcoinAddress()).rejects.toThrow('wallet-connect');
    await expect(listWalletUnclaimedDeposits()).rejects.toThrow('wallet-connect');
    await expect(claimWalletDeposit({ txid: 't', vout: 0 }, 1)).rejects.toThrow('wallet-connect');
  });

  it('reads the deposit address, lists deposits, and claims one on the connection', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection } = createFakeSdk();
    await connectWallet(loadSdk);
    await expect(receiveWalletBitcoinAddress()).resolves.toBe(BITCOIN_ADDRESS);
    await expect(listWalletUnclaimedDeposits()).resolves.toEqual([DEPOSIT]);
    await expect(claimWalletDeposit({ txid: 't', vout: 1 }, 500)).resolves.toBeUndefined();
    expect(connection.claimDeposit).toHaveBeenCalledWith({ txid: 't', vout: 1 }, 500);
  });

  it('tells deposit listeners about new and unclaimed deposits until they unsubscribe', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, listeners } = createFakeSdk();
    await connectWallet(loadSdk);
    const listener = vi.fn();
    const unsubscribe = onWalletDeposits(listener);
    listeners[0]?.({ type: 'newDeposits' });
    listeners[0]?.({ type: 'unclaimedDeposits' });
    listeners[0]?.({ type: 'claimedDeposits' });
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    listeners[0]?.({ type: 'newDeposits' });
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe('signWithWallet', () => {
  it('opens the wallet from the tab phrase and returns the signature hex', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connect, connection } = createFakeSdk();
    vi.mocked(logInteraction).mockClear();
    vi.mocked(captureMessage).mockClear();
    await expect(signWithWallet('dfx-sign-this-exact-text', loadSdk)).resolves.toBe(SIGNATURE);
    expect(connect).toHaveBeenCalledWith(MNEMONIC, API_KEY, window.location.host);
    expect(connection.signMessage).toHaveBeenCalledWith('dfx-sign-this-exact-text');
    const logged = JSON.stringify([
      ...vi.mocked(logInteraction).mock.calls,
      ...vi.mocked(captureMessage).mock.calls,
    ]);
    expect(logged).not.toContain('dfx-sign-this-exact-text');
    expect(logged).not.toContain(SIGNATURE);
  });

  it('reuses the open wallet', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connect, connection } = createFakeSdk();
    await connectWallet(loadSdk);
    await expect(signWithWallet('hello')).resolves.toBe(SIGNATURE);
    expect(connect).toHaveBeenCalledTimes(1);
    expect(connection.signMessage).toHaveBeenCalledWith('hello');
  });

  it('rejects when the wallet cannot be opened', async () => {
    const { loadSdk, connect, connection } = createFakeSdk();
    await expect(signWithWallet('hello', loadSdk)).rejects.toThrow('wallet-connect');
    expect(connect).not.toHaveBeenCalled();
    expect(connection.signMessage).not.toHaveBeenCalled();
  });

  it('rejects when the wallet closes before the text is signed', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection } = createFakeSdk();
    await connectWallet(loadSdk);
    const pending = signWithWallet('hello', loadSdk);
    // The wallet check has passed one tick later; the signature is read on the next.
    await Promise.resolve();
    void disconnectWallet();
    await expect(pending).rejects.toThrow('wallet-connect');
    expect(connection.signMessage).not.toHaveBeenCalled();
  });

  it('passes an SDK error on', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection } = createFakeSdk();
    connection.signMessage.mockRejectedValueOnce(new Error('sdk failed'));
    await expect(signWithWallet('hello', loadSdk)).rejects.toThrow('sdk failed');
  });
});

describe('registerWalletAddress', () => {
  it('rejects without a connection', async () => {
    await expect(registerWalletAddress('ada')).rejects.toThrow('wallet-connect');
  });

  it('registers the username on the connection', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection } = createFakeSdk();
    await connectWallet(loadSdk);
    await expect(registerWalletAddress('ada')).resolves.toBeUndefined();
    expect(connection.registerAddress).toHaveBeenCalledWith('ada');
  });
});

describe('listWalletPayments', () => {
  it('rejects without a connection', async () => {
    await expect(listWalletPayments({ offset: 0, limit: 20 })).rejects.toThrow('wallet-connect');
  });

  it('forwards the page to the connection', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection } = createFakeSdk();
    const row = {
      id: 'p1',
      direction: 'received',
      amountSats: 1,
      timestamp: 1,
      status: 'completed',
      senderComment: null,
    };
    await connectWallet(loadSdk);
    connection.listPayments.mockResolvedValueOnce([row]);
    await expect(listWalletPayments({ offset: 20, limit: 20 })).resolves.toEqual([row]);
    expect(connection.listPayments).toHaveBeenCalledWith({ offset: 20, limit: 20 });
  });
});

describe('getWalletPayment', () => {
  it('rejects without a connection', async () => {
    await expect(getWalletPayment('p1')).rejects.toThrow('wallet-connect');
  });

  it('reads the payment from the connection', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection } = createFakeSdk();
    const row = { id: 'p1', direction: 'sent' };
    connection.getPayment.mockResolvedValueOnce(row);
    await connectWallet(loadSdk);
    await expect(getWalletPayment('p1')).resolves.toBe(row);
    expect(connection.getPayment).toHaveBeenCalledWith('p1');
  });
});

describe('listWalletReportPayments', () => {
  it('rejects without a connection', async () => {
    await expect(listWalletReportPayments({ offset: 0, limit: 200 })).rejects.toThrow(
      'wallet-connect',
    );
  });

  it('forwards the page to the connection', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection } = createFakeSdk();
    const row = { id: 'p1', direction: 'in', amountSats: 1 };
    connection.listReportPayments.mockResolvedValueOnce([row]);
    await connectWallet(loadSdk);
    await expect(listWalletReportPayments({ offset: 200, limit: 200 })).resolves.toEqual([row]);
    expect(connection.listReportPayments).toHaveBeenCalledWith({ offset: 200, limit: 200 });
  });
});

/**
 * Connects a fake wallet whose connection also parses and prepares payments.
 */
const ONCHAIN_TARGET: WalletTarget = {
  type: 'onchain',
  address: 'bc1q',
  amountSats: null,
  recipient: 'bc1q',
};

/**
 * Wait until the next `getInfo` call reads after the wallet has synced. The
 * connect read already made a synced call, so this waits for a new one.
 *
 * @param getInfo - The connection's `getInfo` mock.
 * @returns Resolves once that call was made.
 */
async function waitForSyncedRead(getInfo: ReturnType<typeof vi.fn>): Promise<void> {
  const before = getInfo.mock.calls.length;
  await vi.waitFor(() => {
    expect(getInfo.mock.calls.length).toBeGreaterThan(before);
  });
  expect(getInfo).toHaveBeenLastCalledWith({ ensureSynced: true });
}

async function connectPaying(options: {
  balanceSats?: number;
  parse?: WalletConnection['parse'];
  prepare?: WalletConnection['prepare'];
}): Promise<{
  getInfo: ReturnType<typeof vi.fn>;
  parse: ReturnType<typeof vi.fn>;
  prepare: ReturnType<typeof vi.fn>;
}> {
  const getInfo = vi.fn(async () => ({
    balanceSats: options.balanceSats ?? 21_000,
    identityPubkey: IDENTITY,
  }));
  const parse = vi.fn(options.parse ?? (async () => ({ type: 'unsupported' as const })));
  const prepare = vi.fn(
    options.prepare ??
      (async () => ({ amountSats: 2_100, feeSats: 0, send: async () => undefined })),
  );
  const conn = {
    ...settingsMethods(),
    getInfo,
    addEventListener: vi.fn(async () => 'listener-1'),
    disconnect: vi.fn(async () => undefined),
    parse,
    prepare,
  };
  rememberSessionPhrase(MNEMONIC);
  const { loadSdk } = createFakeSdk({ connect: async () => conn as unknown as WalletConnection });
  await connectWallet(loadSdk);
  expect(useWalletStore.getState().status).toBe('ready');
  return { getInfo, parse, prepare };
}

describe('payFromWallet', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('uses the Playwright repayment sender only for numbered invoice input', async () => {
    const beforeNow = process.env.NEXT_PUBLIC_E2E_NOW;
    const beforePath = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response());
    try {
      process.env.NEXT_PUBLIC_E2E_NOW = '2026-11-11T12:00:00.000Z';
      window.history.replaceState({}, '', '/loans/repay?visual=repay-e2e-payment');

      const result = await payFromWallet({ type: 'input', input: 'e2e-invoice-2100' });
      expect(result).toMatchObject({
        kind: 'confirm',
        amountSats: 2_100,
        feeSats: 0,
        method: 'spark',
      });
      if (result.kind !== 'confirm') {
        throw new Error('expected confirm');
      }
      await expect(result.send()).resolves.toEqual({ kind: 'paid' });
      expect(fetchMock).toHaveBeenCalledWith('/e2e/wallet-send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: 'e2e-invoice-2100', amountSats: 2_100 }),
      });

      await expect(
        payFromWallet({ type: 'input', input: 'invoice-without-amount' }),
      ).resolves.toMatchObject({ kind: 'unlock' });
      await expect(
        payFromWallet({ type: 'lnurl', request: { details: {} }, amountSats: 21 }),
      ).resolves.toMatchObject({ kind: 'unlock' });
    } finally {
      fetchMock.mockRestore();
      window.history.replaceState({}, '', beforePath);
      if (beforeNow === undefined) {
        delete process.env.NEXT_PUBLIC_E2E_NOW;
      } else {
        process.env.NEXT_PUBLIC_E2E_NOW = beforeNow;
      }
    }
  });

  it('asks to unlock without a connection', async () => {
    await expect(payFromWallet({ type: 'input', input: 'spark1x' })).resolves.toEqual({
      kind: 'unlock',
      failure: {
        stage: 'prepare',
        reason: 'unlock',
        method: 'spark',
        amountSats: null,
        feeSats: null,
      },
    });
  });

  it('returns amount and fee, then pays once and refreshes the balance', async () => {
    const send = vi.fn(async () => undefined);
    const { getInfo, prepare } = await connectPaying({
      prepare: async () => ({ amountSats: 2_100, feeSats: 0, send }),
    });
    const result = await payFromWallet({ type: 'input', input: 'spark1x' });
    expect(prepare).toHaveBeenCalledWith({ type: 'input', input: 'spark1x' });
    expect(getInfo).toHaveBeenLastCalledWith({ ensureSynced: true });
    expect(result).toMatchObject({
      kind: 'confirm',
      amountSats: 2_100,
      feeSats: 0,
      method: 'spark',
    });
    if (result.kind !== 'confirm') {
      throw new Error('expected confirm');
    }
    const readsBefore = getInfo.mock.calls.length;
    vi.mocked(logInteraction).mockClear();
    useAuthStore.setState({ session: 'sess' });
    await expect(result.send()).resolves.toEqual({ kind: 'paid' });
    expect(logInteraction).toHaveBeenCalledWith(
      'payment_sent',
      { amountSats: 2_100, feeSats: 0, onchain: false },
      'sess',
    );
    await vi.waitFor(() => {
      expect(getInfo.mock.calls.length).toBeGreaterThan(readsBefore);
    });
    expect(send).toHaveBeenCalledTimes(1);
    await expect(result.send()).resolves.toEqual({
      kind: 'failed',
      failure: {
        stage: 'confirm',
        reason: 'already_sent',
        method: 'spark',
        amountSats: 2_100,
        feeSats: 0,
      },
    });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('reports insufficient balance when amount and fee exceed it', async () => {
    await connectPaying({
      balanceSats: 2_100,
      prepare: async () => ({ amountSats: 2_100, feeSats: 1, send: async () => undefined }),
    });
    await expect(payFromWallet({ type: 'input', input: 'spark1x' })).resolves.toEqual({
      kind: 'insufficient',
      feeSats: 1,
      failure: {
        stage: 'prepare',
        reason: 'insufficient',
        method: 'spark',
        amountSats: 2_100,
        feeSats: 1,
      },
    });
  });

  it('writes the synced balance read to the store', async () => {
    const { getInfo } = await connectPaying({});
    getInfo.mockResolvedValueOnce({ balanceSats: 50, identityPubkey: IDENTITY });
    await expect(payFromWallet({ type: 'input', input: 'a' })).resolves.toMatchObject({
      kind: 'insufficient',
      feeSats: 0,
      failure: { stage: 'prepare', reason: 'insufficient', method: 'unknown' },
    });
    expect(useWalletStore.getState().balanceSats).toBe(50);
  });

  it('checks an overtaken synced read against a newer written balance, not a pending one, and fails after a disconnect', async () => {
    const { getInfo } = await connectPaying({});
    let finish: (value: { balanceSats: number; identityPubkey: string }) => void = () => undefined;
    getInfo.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const overtaken = payFromWallet({ type: 'input', input: 'a' });
    await waitForSyncedRead(getInfo);
    getInfo.mockResolvedValueOnce({ balanceSats: 30_000, identityPubkey: IDENTITY });
    await refreshWallet();
    finish({ balanceSats: 50, identityPubkey: IDENTITY });
    await expect(overtaken).resolves.toMatchObject({ kind: 'confirm', amountSats: 2_100 });
    expect(useWalletStore.getState().balanceSats).toBe(30_000);

    getInfo.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = payFromWallet({ type: 'input', input: 'a' });
    await waitForSyncedRead(getInfo);
    const payFinish = finish;
    getInfo.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pendingRefresh = refreshWallet();
    payFinish({ balanceSats: 50, identityPubkey: IDENTITY });
    expect(useWalletStore.getState().balanceSats).toBe(30_000);
    await expect(pending).resolves.toMatchObject({ kind: 'insufficient', feeSats: 0 });
    finish({ balanceSats: 50, identityPubkey: IDENTITY });
    await pendingRefresh;

    getInfo.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const dropped = payFromWallet({ type: 'input', input: 'a' });
    await waitForSyncedRead(getInfo);
    await disconnectWallet();
    finish({ balanceSats: 50, identityPubkey: IDENTITY });
    await expect(dropped).resolves.toEqual({
      kind: 'failed',
      failure: {
        stage: 'prepare',
        reason: 'disconnected',
        method: 'unknown',
        amountSats: 2_100,
        feeSats: 0,
      },
    });
    expect(useWalletStore.getState().balanceSats).toBeNull();
  });

  it('fails a prepare that rejects after the connection changed, even for low funds', async () => {
    let reject: (err: Error) => void = () => undefined;
    await connectPaying({
      prepare: () =>
        new Promise((_, fail) => {
          reject = fail;
        }),
    });
    const pending = payFromWallet({ type: 'input', input: 'a' });
    await disconnectWallet();
    const error = new Error('Insufficient funds');
    reject(error);
    await expect(pending).resolves.toEqual({
      kind: 'failed',
      failure: {
        stage: 'prepare',
        reason: 'disconnected',
        method: 'unknown',
        amountSats: null,
        feeSats: null,
        error,
      },
    });
  });

  it('maps a prepare rejection to failed, or to insufficient when the SDK says so', async () => {
    let calls = 0;
    await connectPaying({
      prepare: async () => {
        calls += 1;
        if (calls === 1) {
          throw new Error('network');
        }
        if (calls === 2) {
          throw new Error('Insufficient funds');
        }
        throw 'insufficientFunds';
      },
    });
    await expect(payFromWallet({ type: 'input', input: 'a' })).resolves.toMatchObject({
      kind: 'failed',
      failure: { stage: 'prepare', reason: 'sdk_error', error: new Error('network') },
    });
    await expect(payFromWallet({ type: 'input', input: 'a' })).resolves.toMatchObject({
      kind: 'insufficient',
      failure: { stage: 'prepare', reason: 'insufficient' },
    });
    await expect(payFromWallet({ type: 'input', input: 'a', amountSats: 5 })).resolves.toEqual({
      kind: 'insufficient',
      failure: {
        stage: 'prepare',
        reason: 'insufficient',
        method: 'unknown',
        amountSats: 5,
        feeSats: null,
        error: 'insufficientFunds',
      },
    });
  });

  it('fails without reading the balance when the connection changed during prepare', async () => {
    let finish: () => void = () => undefined;
    const { getInfo } = await connectPaying({
      prepare: () =>
        new Promise((resolve) => {
          finish = () => {
            resolve({ amountSats: 1, feeSats: 0, send: async () => undefined });
          };
        }),
    });
    const reads = getInfo.mock.calls.length;
    const pending = payFromWallet({ type: 'input', input: 'a' });
    await disconnectWallet();
    finish();
    await expect(pending).resolves.toEqual({
      kind: 'failed',
      failure: {
        stage: 'prepare',
        reason: 'disconnected',
        method: 'unknown',
        amountSats: 1,
        feeSats: 0,
      },
    });
    expect(getInfo.mock.calls.length).toBe(reads);
  });

  it('fails as disconnected when the balance read rejects after the connection changed', async () => {
    const { getInfo } = await connectPaying({});
    let reject: (err: Error) => void = () => undefined;
    getInfo.mockImplementationOnce(
      () =>
        new Promise((_, fail) => {
          reject = fail;
        }),
    );
    const pending = payFromWallet({ type: 'input', input: 'a' });
    await vi.waitFor(() => {
      expect(getInfo).toHaveBeenLastCalledWith({ ensureSynced: true });
    });
    await disconnectWallet();
    reject(new Error('offline'));
    await expect(pending).resolves.toMatchObject({
      kind: 'failed',
      failure: { stage: 'prepare', reason: 'disconnected' },
    });
  });

  it('fails when the balance cannot be read before confirmation', async () => {
    const { getInfo } = await connectPaying({});
    getInfo.mockRejectedValueOnce(new Error('offline'));
    await expect(payFromWallet({ type: 'input', input: 'a' })).resolves.toEqual({
      kind: 'failed',
      failure: {
        stage: 'prepare',
        reason: 'balance_read',
        method: 'unknown',
        amountSats: 2_100,
        feeSats: 0,
        error: new Error('offline'),
      },
    });
  });

  it('does not refresh a newer connection after a send on a replaced one', async () => {
    let finishSend: () => void = () => undefined;
    await connectPaying({
      prepare: async () => ({
        amountSats: 1,
        feeSats: 0,
        send: () =>
          new Promise<void>((resolve) => {
            finishSend = resolve;
          }),
      }),
    });
    const result = await payFromWallet({ type: 'input', input: 'a' });
    if (result.kind !== 'confirm') {
      throw new Error('expected confirm');
    }
    const sending = result.send();
    const next = createFakeSdk({
      getInfo: () => new Promise(() => undefined),
    });
    void connectWallet(next.loadSdk);
    await vi.waitFor(() => {
      expect(next.connection.getInfo).toHaveBeenCalledWith({ ensureSynced: true });
    });
    finishSend();
    await expect(sending).resolves.toEqual({ kind: 'paid' });
    expect(next.connection.getInfo).toHaveBeenCalledTimes(1);
    expect(useWalletStore.getState().status).toBe('connecting');
  });

  it('maps a send rejection to failed or insufficient', async () => {
    let calls = 0;
    await connectPaying({
      prepare: async () => ({
        amountSats: 1,
        feeSats: 0,
        send: async () => {
          calls += 1;
          throw new Error(calls === 1 ? 'route not found' : 'insufficient funds');
        },
      }),
    });
    const first = await payFromWallet({ type: 'input', input: 'a' });
    const second = await payFromWallet({ type: 'input', input: 'a' });
    if (first.kind !== 'confirm' || second.kind !== 'confirm') {
      throw new Error('expected confirm');
    }
    await expect(first.send()).resolves.toMatchObject({
      kind: 'failed',
      failure: { stage: 'send', reason: 'no_route', method: 'unknown', amountSats: 1, feeSats: 0 },
    });
    await expect(second.send()).resolves.toMatchObject({
      kind: 'insufficient',
      failure: { stage: 'send', reason: 'insufficient' },
    });
  });

  it('stops waiting for a send after the time limit', async () => {
    await connectPaying({
      prepare: async () => ({
        amountSats: 1,
        feeSats: 0,
        send: () => new Promise<void>(() => undefined),
      }),
    });
    const result = await payFromWallet({ type: 'input', input: 'a' });
    if (result.kind !== 'confirm') {
      throw new Error('expected confirm');
    }
    vi.useFakeTimers();
    const pending = result.send();
    await vi.advanceTimersByTimeAsync(WALLET_SEND_TIMEOUT_MS);
    await expect(pending).resolves.toMatchObject({
      kind: 'failed',
      failure: { stage: 'send', reason: 'timeout', amountSats: 1, feeSats: 0 },
    });
  });

  it('records a send that the SDK finishes after the time limit, under the session of the send', async () => {
    let finish: (fail?: boolean) => void = () => undefined;
    await connectPaying({
      prepare: async () => ({
        amountSats: 7,
        feeSats: 1,
        send: () =>
          new Promise<void>((resolve, reject) => {
            finish = (fail) => {
              if (fail === true) {
                reject(new Error('send failed'));
              } else {
                resolve();
              }
            };
          }),
      }),
    });
    useAuthStore.setState({ session: 'sess' });
    const result = await payFromWallet({ type: 'input', input: 'a' });
    if (result.kind !== 'confirm') {
      throw new Error('expected confirm');
    }
    vi.useFakeTimers();
    const pending = result.send();
    await vi.advanceTimersByTimeAsync(WALLET_SEND_TIMEOUT_MS);
    const failed = await pending;
    if (failed.kind !== 'failed' || failed.sentLate === undefined) {
      throw new Error('expected a late send');
    }
    vi.mocked(logInteraction).mockClear();
    finish();
    await expect(failed.sentLate).resolves.toBe(true);
    expect(logInteraction).toHaveBeenCalledWith(
      'payment_sent',
      { amountSats: 7, feeSats: 1, onchain: false },
      'sess',
    );
  });

  it('reports a send that fails after the time limit as not sent late', async () => {
    let fail: () => void = () => undefined;
    await connectPaying({
      prepare: async () => ({
        amountSats: 7,
        feeSats: 1,
        send: () =>
          new Promise<void>((_resolve, reject) => {
            fail = () => {
              reject(new Error('send failed'));
            };
          }),
      }),
    });
    const result = await payFromWallet({ type: 'input', input: 'a' });
    if (result.kind !== 'confirm') {
      throw new Error('expected confirm');
    }
    vi.useFakeTimers();
    const pending = result.send();
    await vi.advanceTimersByTimeAsync(WALLET_SEND_TIMEOUT_MS);
    const failed = await pending;
    if (failed.kind !== 'failed' || failed.sentLate === undefined) {
      throw new Error('expected a late send');
    }
    vi.mocked(logInteraction).mockClear();
    fail();
    await expect(failed.sentLate).resolves.toBe(false);
    expect(logInteraction).not.toHaveBeenCalled();
  });

  it('refuses to send after the wallet was disconnected', async () => {
    const send = vi.fn(async () => undefined);
    await connectPaying({ prepare: async () => ({ amountSats: 1, feeSats: 0, send }) });
    const result = await payFromWallet({ type: 'input', input: 'a' });
    if (result.kind !== 'confirm') {
      throw new Error('expected confirm');
    }
    await disconnectWallet();
    await expect(result.send()).resolves.toEqual({
      kind: 'failed',
      failure: {
        stage: 'confirm',
        reason: 'disconnected',
        method: 'unknown',
        amountSats: 1,
        feeSats: 0,
      },
    });
    expect(send).not.toHaveBeenCalled();
  });
});

describe('payFromWallet failure details', () => {
  it.each([
    ['lnbc10u1pjexample', 'lightning'],
    ['LIGHTNING:LNTB10U1PJEXAMPLE', 'lightning'],
    ['spark1pgssexample', 'spark'],
    ['sparkrt1pgssexample', 'spark'],
    [
      'bitcoin:bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq?amount=0.001&lightning=lnbc1x',
      'lightning',
    ],
    ['bitcoin:bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq?amount=0.001', 'onchain'],
    ['bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq', 'onchain'],
    ['1BoatSLRHtKNngkdXEeobR76b53LETtpyT', 'onchain'],
    ['hello there', 'unknown'],
  ])('reads %s as %s before the SDK prepares it', async (input, method) => {
    await expect(payFromWallet({ type: 'input', input })).resolves.toMatchObject({
      kind: 'unlock',
      failure: { method },
    });
  });

  it('reads an LNURL receiver as lnurl, with the amount asked for', async () => {
    await expect(
      payFromWallet({ type: 'lnurl', request: { details: {} }, amountSats: 21 }),
    ).resolves.toMatchObject({
      kind: 'unlock',
      failure: { stage: 'prepare', reason: 'unlock', method: 'lnurl', amountSats: 21 },
    });
  });

  it.each([
    [new Error('Invoice has expired at 1700000000'), 'expired'],
    [new Error('Spark error: no route found to destination'), 'no_route'],
    [new Error('Timeout error: operation timed out'), 'timeout'],
    [new Error('Network error: connection reset'), 'network'],
    [new TypeError('Failed to fetch'), 'network'],
    [new Error('Lnurl error: callback refused'), 'lnurl_error'],
    [new Error('Generic error: something else'), 'sdk_error'],
  ])('maps the prepare rejection %s to the reason %s', async (error, reason) => {
    await connectPaying({
      prepare: async () => {
        throw error;
      },
    });
    await expect(payFromWallet({ type: 'input', input: 'lnbc10u1pjexample' })).resolves.toEqual({
      kind: 'failed',
      failure: {
        stage: 'prepare',
        reason,
        method: 'lightning',
        amountSats: null,
        feeSats: null,
        error,
      },
    });
  });

  /** Rejections that cannot be read: a throwing `message` getter, a throwing `toString`. */
  const unreadable = (): Array<[string, unknown]> => [
    [
      'an Error whose message getter throws',
      Object.defineProperty(new Error(), 'message', {
        get(): never {
          throw new Error('no message');
        },
      }),
    ],
    [
      'an object whose toString throws',
      {
        toString(): never {
          throw new Error('no text');
        },
      },
    ],
  ];

  it.each(unreadable())(
    'classifies a prepare rejecting with %s as sdk_error instead of throwing',
    async (_label, error) => {
      await connectPaying({
        prepare: async () => {
          throw error;
        },
      });
      const result = await payFromWallet({ type: 'input', input: 'lnbc10u1pjexample' });
      if (result.kind !== 'failed') {
        throw new Error('expected failed');
      }
      // Compared by identity: a deep comparison would read the throwing getter itself.
      expect(result.failure.error).toBe(error);
      expect({ ...result.failure, error: undefined }).toEqual({
        stage: 'prepare',
        reason: 'sdk_error',
        method: 'lightning',
        amountSats: null,
        feeSats: null,
        error: undefined,
      });
    },
  );

  it.each(unreadable())(
    'classifies a send rejecting with %s as sdk_error instead of throwing, also with a base-chain quote',
    async (_label, error) => {
      const fees = { fast: 3, medium: 2, slow: 1 };
      await connectPaying({
        prepare: async () => ({
          amountSats: 1,
          feeSats: 2,
          onchain: { fees, expiresAtMs: Date.now() + 600_000 },
          send: async () => {
            throw error;
          },
        }),
      });
      const result = await payFromWallet({ type: 'input', input: 'a', amountSats: 1 });
      if (result.kind !== 'confirm') {
        throw new Error('expected confirm');
      }
      const sent = await result.send();
      if (sent.kind !== 'failed') {
        throw new Error('expected failed');
      }
      expect(sent.failure.error).toBe(error);
      expect([sent.failure.stage, sent.failure.reason, sent.failure.method]).toEqual([
        'send',
        'sdk_error',
        'onchain',
      ]);
    },
  );
});

describe('payFromWallet to a base-chain address', () => {
  const FEES = { fast: 2_840, medium: 1_420, slow: 710 };
  const REQUEST = { type: 'input' as const, input: 'bc1q', amountSats: 50_000 };

  function onchainPrepared(
    send: WalletPreparedPayment['send'],
    expiresAtMs = Date.now() + 600_000,
  ): WalletConnection['prepare'] {
    return async () => ({
      amountSats: 50_000,
      feeSats: FEES.medium,
      onchain: { fees: FEES, expiresAtMs },
      send,
    });
  }

  it('returns the fee of each speed and what the balance covers, then sends with the chosen speed', async () => {
    const send = vi.fn(async () => undefined);
    await connectPaying({ balanceSats: 60_000, prepare: onchainPrepared(send) });
    const result = await payFromWallet(REQUEST);
    expect(result).toMatchObject({
      kind: 'confirm',
      amountSats: 50_000,
      feeSats: 1_420,
      onchain: { fees: FEES, spendableFeeSats: 10_000 },
    });
    if (result.kind !== 'confirm') {
      throw new Error('expected confirm');
    }
    await expect(result.send('fast')).resolves.toEqual({ kind: 'paid' });
    expect(send).toHaveBeenCalledWith('fast');
    expect(logInteraction).toHaveBeenCalledWith(
      'payment_sent',
      { amountSats: 50_000, feeSats: 2_840, onchain: true },
      null,
    );
  });

  it('sends with the medium speed when none is chosen', async () => {
    const send = vi.fn(async () => undefined);
    await connectPaying({ balanceSats: 60_000, prepare: onchainPrepared(send) });
    const result = await payFromWallet(REQUEST);
    if (result.kind !== 'confirm') {
      throw new Error('expected confirm');
    }
    await expect(result.send()).resolves.toEqual({ kind: 'paid' });
    expect(send).toHaveBeenCalledWith('medium');
  });

  it('is insufficient when the balance does not cover the amount and the lowest fee', async () => {
    await connectPaying({ balanceSats: 50_709, prepare: onchainPrepared(async () => undefined) });
    await expect(payFromWallet(REQUEST)).resolves.toEqual({
      kind: 'insufficient',
      feeSats: FEES.slow,
      failure: {
        stage: 'prepare',
        reason: 'insufficient',
        method: 'onchain',
        amountSats: 50_000,
        feeSats: FEES.slow,
        onchainFees: FEES,
      },
    });
  });

  it('refuses a speed the balance does not cover without sending, and still sends a covered one', async () => {
    const send = vi.fn(async () => undefined);
    await connectPaying({ balanceSats: 51_000, prepare: onchainPrepared(send) });
    const result = await payFromWallet(REQUEST);
    if (result.kind !== 'confirm') {
      throw new Error('expected confirm');
    }
    expect(result.onchain?.spendableFeeSats).toBe(1_000);
    await expect(result.send('fast')).resolves.toEqual({
      kind: 'insufficient',
      failure: {
        stage: 'confirm',
        reason: 'insufficient',
        method: 'onchain',
        amountSats: 50_000,
        feeSats: FEES.fast,
        onchainFees: FEES,
      },
    });
    expect(send).not.toHaveBeenCalled();
    await expect(result.send('slow')).resolves.toEqual({ kind: 'paid' });
    expect(send).toHaveBeenCalledWith('slow');
  });

  it('refuses a quote within the margin of its expiry without sending', async () => {
    const send = vi.fn(async () => undefined);
    await connectPaying({
      balanceSats: 60_000,
      prepare: onchainPrepared(send, Date.now() + WALLET_QUOTE_MARGIN_MS - 1_000),
    });
    const result = await payFromWallet(REQUEST);
    if (result.kind !== 'confirm') {
      throw new Error('expected confirm');
    }
    await expect(result.send()).resolves.toEqual({
      kind: 'expired',
      failure: {
        stage: 'confirm',
        reason: 'expired',
        method: 'onchain',
        amountSats: 50_000,
        feeSats: FEES.medium,
        onchainFees: FEES,
      },
    });
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    [new Error('Fee quote expired'), 'expired', 'expired'],
    ['quote has expired', 'expired', 'expired'],
    [
      new Error('Insufficient funds for withdrawal: amount 50000 sats, fee 1420 sats'),
      'insufficient',
      'insufficient',
    ],
    [new Error('service unavailable'), 'failed', 'sdk_error'],
    [new Error('Insufficient funds: the fee quote expired'), 'expired', 'expired'],
  ])('maps the send rejection %s to %s (%s)', async (error, kind, reason) => {
    await connectPaying({
      balanceSats: 60_000,
      prepare: onchainPrepared(async () => {
        throw error;
      }),
    });
    const result = await payFromWallet(REQUEST);
    if (result.kind !== 'confirm') {
      throw new Error('expected confirm');
    }
    await expect(result.send()).resolves.toEqual({
      kind,
      failure: {
        stage: 'send',
        reason,
        method: 'onchain',
        amountSats: 50_000,
        feeSats: FEES.medium,
        onchainFees: FEES,
        error,
      },
    });
  });

  it('does not read an expired quote into a payment without one', async () => {
    await connectPaying({
      prepare: async () => ({
        amountSats: 2_100,
        feeSats: 0,
        send: async () => {
          throw new Error('quote expired');
        },
      }),
    });
    const result = await payFromWallet({ type: 'input', input: 'spark1x' });
    if (result.kind !== 'confirm') {
      throw new Error('expected confirm');
    }
    expect(result.onchain).toBeUndefined();
    await expect(result.send()).resolves.toMatchObject({
      kind: 'failed',
      failure: { stage: 'send', reason: 'expired', method: 'spark' },
    });
  });

  it.each([
    new Error('Amount is below the minimum of 294 sats required for this address'),
    'Amount is below the minimum of 294 sats required for this address after lowest fees of 710 sats',
  ])('reads the SDK minimum from a refused amount: %s', async (error) => {
    await connectPaying({
      prepare: async () => {
        throw error;
      },
    });
    await expect(payFromWallet({ ...REQUEST, amountSats: 100 })).resolves.toEqual({
      kind: 'belowMinimum',
      minSats: 294,
      failure: {
        stage: 'prepare',
        reason: 'below_minimum',
        // `bc1q` is too short to read as an address before the SDK prepares it.
        method: 'unknown',
        amountSats: 100,
        feeSats: null,
        error,
      },
    });
  });
});

describe('parseWalletInput', () => {
  it('treats blank text as invalid', async () => {
    await expect(parseWalletInput('   ')).resolves.toEqual({ kind: 'invalid' });
  });

  it('asks to unlock without a connection', async () => {
    await expect(parseWalletInput('lnbc1')).resolves.toEqual({ kind: 'unlock' });
  });

  it('returns the parsed target for trimmed text', async () => {
    const { parse } = await connectPaying({ parse: async () => ONCHAIN_TARGET });
    await expect(parseWalletInput('  bc1q  ')).resolves.toEqual({
      kind: 'target',
      target: ONCHAIN_TARGET,
    });
    expect(parse).toHaveBeenCalledWith('bc1q');
  });

  it('reports an address or LNURL that cannot be read as unreachable, other text as invalid', async () => {
    await connectPaying({
      parse: async () => {
        throw new Error('fetch failed');
      },
    });
    await expect(parseWalletInput('bob@pay.example')).resolves.toEqual({ kind: 'unreachable' });
    await expect(parseWalletInput('lightning:LNURL1DP68GURN')).resolves.toEqual({
      kind: 'unreachable',
    });
    await expect(parseWalletInput('hello world')).resolves.toEqual({ kind: 'invalid' });
  });

  it('asks to unlock when the connection changed while the text was read', async () => {
    let settle: { resolve: (t: WalletTarget) => void; reject: (e: Error) => void } = {
      resolve: () => undefined,
      reject: () => undefined,
    };
    await connectPaying({
      parse: () =>
        new Promise((resolve, reject) => {
          settle = { resolve, reject };
        }),
    });
    const read = parseWalletInput('bc1q');
    await disconnectWallet();
    settle.resolve(ONCHAIN_TARGET);
    await expect(read).resolves.toEqual({ kind: 'unlock' });

    await connectPaying({
      parse: () =>
        new Promise((resolve, reject) => {
          settle = { resolve, reject };
        }),
    });
    const failed = parseWalletInput('bob@pay.example');
    await disconnectWallet();
    settle.reject(new Error('fetch failed'));
    await expect(failed).resolves.toEqual({ kind: 'unlock' });
  });
});

describe('onIncomingPayment', () => {
  function payment(id: string, overrides?: Partial<WalletPayment>): WalletPayment {
    return {
      id,
      direction: 'received',
      amountSats: 500,
      feesSats: 0,
      timestamp: 1,
      status: 'completed',
      method: 'lightning',
      senderComment: null,
      info: {},
      ...overrides,
    };
  }

  /** Lets the balance read behind an announcement settle. */
  async function settle(): Promise<void> {
    for (let i = 0; i < 10; i += 1) {
      await Promise.resolve();
    }
  }

  async function connected(known: WalletPayment[] = []): Promise<{
    emit: (event: { type: string; payment?: WalletPayment }) => void;
    connection: ReturnType<typeof createFakeSdk>['connection'];
  }> {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection, listeners } = createFakeSdk();
    connection.listPayments.mockResolvedValueOnce(known);
    await connectWallet(loadSdk);
    await vi.waitFor(() => expect(connection.listPayments).toHaveBeenCalled());
    // Let the known-payments read settle.
    await Promise.resolve();
    await Promise.resolve();
    return {
      emit: (event) => {
        for (const listener of listeners) {
          (listener as (event: { type: string; payment?: WalletPayment }) => void)(event);
        }
      },
      connection,
    };
  }

  it('announces a received payment that completes after connect, once, and reads the balance', async () => {
    const { emit, connection } = await connected([payment('old')]);
    expect(connection.listPayments).toHaveBeenCalledWith({ offset: 0, limit: 100 });
    const seen: string[] = [];
    const unsubscribe = onIncomingPayment((p) => {
      seen.push(p.id);
    });
    const reads = connection.getInfo.mock.calls.length;
    emit({ type: 'paymentSucceeded', payment: payment('new') });
    emit({ type: 'paymentSucceeded', payment: payment('new') });
    await vi.waitFor(() => expect(seen).toEqual(['new']));
    expect(connection.getInfo.mock.calls.length).toBe(reads + 1);
    unsubscribe();
    emit({ type: 'paymentSucceeded', payment: payment('later') });
    await settle();
    expect(seen).toEqual(['new']);
  });

  it('announces a payment to an invoice minted by receiveWalletInvoice', async () => {
    const { emit } = await connected();
    const seen: number[] = [];
    const unsubscribe = onIncomingPayment((p) => {
      seen.push(p.amountSats);
    });
    await expect(receiveWalletInvoice('note')).resolves.toEqual(MINTED);
    emit({
      type: 'paymentSucceeded',
      payment: payment('to-invoice', { amountSats: 12_000, info: { invoice: INVOICE } }),
    });
    await vi.waitFor(() => expect(seen).toEqual([12_000]));
    unsubscribe();
  });

  it('tells the listeners only once the balance was read again, and not when the wallet closed meanwhile', async () => {
    const { emit, connection } = await connected();
    const seen: Array<[string, number | null]> = [];
    const unsubscribe = onIncomingPayment((p) => {
      seen.push([p.id, useWalletStore.getState().balanceSats]);
    });
    let answer!: () => void;
    connection.getInfo.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = () => {
            resolve({ balanceSats: 21_500, identityPubkey: IDENTITY });
          };
        }),
    );
    emit({ type: 'paymentSucceeded', payment: payment('new') });
    await settle();
    expect(seen).toEqual([]);
    answer();
    await vi.waitFor(() => expect(seen).toEqual([['new', 21_500]]));
    connection.getInfo.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = () => {
            resolve({ balanceSats: 22_000, identityPubkey: IDENTITY });
          };
        }),
    );
    emit({ type: 'paymentSucceeded', payment: payment('closing') });
    await settle();
    await disconnectWallet();
    answer();
    await settle();
    expect(seen).toEqual([['new', 21_500]]);
    unsubscribe();
  });

  it('tells the listeners only once a payment that read the balance meanwhile wrote it', async () => {
    const { emit, connection } = await connected();
    Object.assign(connection, {
      prepare: vi.fn(async () => ({ amountSats: 1_000, feeSats: 0, send: vi.fn() })),
    });
    const seen: Array<number | null> = [];
    const unsubscribe = onIncomingPayment(() => {
      seen.push(useWalletStore.getState().balanceSats);
    });
    const answers: ((balanceSats: number) => void)[] = [];
    const read = (): Promise<{ balanceSats: number; identityPubkey: string }> =>
      new Promise((resolve) => {
        answers.push((balanceSats) => {
          resolve({ balanceSats, identityPubkey: IDENTITY });
        });
      });
    connection.getInfo.mockImplementationOnce(read).mockImplementationOnce(read);
    emit({ type: 'paymentSucceeded', payment: payment('new') });
    const paying = payFromWallet({ type: 'input', input: 'spark1x' });
    await settle();
    expect(answers).toHaveLength(2);
    // The announcement's own read is overtaken by the payment's, which writes the balance.
    answers[0]?.(22_000);
    await settle();
    expect(seen).toEqual([]);
    answers[1]?.(22_000);
    await expect(paying).resolves.toMatchObject({ kind: 'confirm' });
    await settle();
    expect(seen).toEqual([22_000]);
    unsubscribe();
  });

  it('tells an onPaymentReceived listener at once, before the balance read, once per payment', async () => {
    const { emit, connection } = await connected([payment('old')]);
    const now: string[] = [];
    const later: string[] = [];
    const unsubscribeNow = onPaymentReceived((p) => {
      now.push(p.id);
    });
    const unsubscribeLater = onIncomingPayment((p) => {
      later.push(p.id);
    });
    let answer!: () => void;
    connection.getInfo.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = () => {
            resolve({ balanceSats: 21_500, identityPubkey: IDENTITY });
          };
        }),
    );
    // The listed payment first, as it subscribed after the list was read.
    expect(now).toEqual(['old']);
    emit({ type: 'paymentSucceeded', payment: payment('old') });
    emit({ type: 'paymentSucceeded', payment: payment('new') });
    emit({ type: 'paymentSucceeded', payment: payment('new') });
    expect(now).toEqual(['old', 'new']);
    expect(later).toEqual([]);
    answer();
    await vi.waitFor(() => expect(later).toEqual(['new']));
    unsubscribeNow();
    unsubscribeLater();
    emit({ type: 'paymentSucceeded', payment: payment('after') });
    await settle();
    expect(now).toEqual(['old', 'new']);
  });

  it('lets only a Playwright build announce a received payment for e2e', () => {
    const seen: string[] = [];
    const unsubscribe = onPaymentReceived((p) => {
      seen.push(p.id);
    });
    const before = process.env.NEXT_PUBLIC_E2E_NOW;
    try {
      delete process.env.NEXT_PUBLIC_E2E_NOW;
      announceReceivedForE2e(payment('production'));
      expect(seen).toEqual([]);
      process.env.NEXT_PUBLIC_E2E_NOW = '2026-09-20T12:00:00.000Z';
      announceReceivedForE2e(payment('playwright'));
      expect(seen).toEqual(['playwright']);
    } finally {
      if (before === undefined) {
        delete process.env.NEXT_PUBLIC_E2E_NOW;
      } else {
        process.env.NEXT_PUBLIC_E2E_NOW = before;
      }
      unsubscribe();
    }
  });

  it('tells the listeners of two payments close together only once the newest balance is in', async () => {
    const { emit, connection } = await connected();
    const seen: Array<[string, number | null]> = [];
    const unsubscribe = onIncomingPayment((p) => {
      seen.push([p.id, useWalletStore.getState().balanceSats]);
    });
    const answers: Array<(balanceSats: number) => void> = [];
    const held = (): Promise<{ balanceSats: number; identityPubkey: string }> =>
      new Promise((resolve) => {
        answers.push((balanceSats) => {
          resolve({ balanceSats, identityPubkey: IDENTITY });
        });
      });
    connection.getInfo.mockImplementationOnce(held).mockImplementationOnce(held);
    emit({ type: 'paymentSucceeded', payment: payment('first') });
    emit({ type: 'paymentSucceeded', payment: payment('second') });
    await settle();
    const [answerFirst, answerSecond] = answers;
    if (answerFirst === undefined || answerSecond === undefined) {
      throw new Error('expected two balance reads');
    }
    // The first read answers but is stale: the second one writes.
    answerFirst(21_500);
    await settle();
    expect(seen).toEqual([]);
    answerSecond(22_000);
    await vi.waitFor(() =>
      expect(seen).toEqual([
        ['first', 22_000],
        ['second', 22_000],
      ]),
    );
    unsubscribe();
  });

  it('never announces a payment the wallet held at connect, a send, a pending one, or another event', async () => {
    const { emit } = await connected([
      payment('old'),
      payment('sent-old', { direction: 'sent' }),
      payment('pending-old', { status: 'pending' }),
    ]);
    const seen: string[] = [];
    const unsubscribe = onIncomingPayment((p) => {
      seen.push(p.id);
    });
    emit({ type: 'paymentSucceeded', payment: payment('old') });
    emit({ type: 'paymentSucceeded', payment: payment('out', { direction: 'sent' }) });
    emit({ type: 'paymentSucceeded', payment: payment('wait', { status: 'pending' }) });
    emit({ type: 'paymentPending', payment: payment('pending') });
    emit({ type: 'paymentSucceeded' });
    emit({ type: 'claimedDeposits' });
    await settle();
    expect(seen).toEqual([]);
    emit({ type: 'paymentSucceeded', payment: payment('pending-old') });
    await vi.waitFor(() => expect(seen).toEqual(['pending-old']));
    unsubscribe();
  });

  it('holds a payment that completes while the known payments are read, then announces it unless known', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection, listeners } = createFakeSdk();
    let resolveList!: (payments: WalletPayment[]) => void;
    connection.listPayments.mockImplementationOnce(
      () =>
        new Promise<WalletPayment[]>((resolve) => {
          resolveList = resolve;
        }),
    );
    await connectWallet(loadSdk);
    const seen: string[] = [];
    const unsubscribe = onIncomingPayment((p) => {
      seen.push(p.id);
    });
    const emit = (event: { type: string; payment?: WalletPayment }): void => {
      for (const listener of listeners) {
        (listener as (event: { type: string; payment?: WalletPayment }) => void)(event);
      }
    };
    emit({ type: 'paymentSucceeded', payment: payment('early') });
    emit({ type: 'paymentSucceeded', payment: payment('listed') });
    emit({ type: 'paymentSucceeded', payment: payment('early') });
    expect(seen).toEqual([]);
    resolveList([payment('listed')]);
    await vi.waitFor(() => expect(seen).toEqual(['early']));
    emit({ type: 'paymentSucceeded', payment: payment('after') });
    await vi.waitFor(() => expect(seen).toEqual(['early', 'after']));
    unsubscribe();
  });

  it('tells onPaymentReceived a payment reported while the known payments are read, even when listed', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection, listeners } = createFakeSdk();
    let resolveList!: (payments: WalletPayment[]) => void;
    connection.listPayments.mockImplementationOnce(
      () =>
        new Promise<WalletPayment[]>((resolve) => {
          resolveList = resolve;
        }),
    );
    await connectWallet(loadSdk);
    const received: string[] = [];
    const unsubscribe = onPaymentReceived((p) => {
      received.push(p.id);
    });
    const emit = (event: { type: string; payment?: WalletPayment }): void => {
      for (const listener of listeners) {
        (listener as (event: { type: string; payment?: WalletPayment }) => void)(event);
      }
    };
    // Reported live while the list is read; the list then already holds it.
    emit({ type: 'paymentSucceeded', payment: payment('listed') });
    emit({ type: 'paymentSucceeded', payment: payment('listed') });
    resolveList([payment('listed'), payment('old')]);
    await vi.waitFor(() => expect(received).toEqual(['listed']));
    unsubscribe();
  });

  it('tells onPaymentReceived a payment reported twice while the known payments are read, once', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection, listeners } = createFakeSdk();
    let resolveList!: (payments: WalletPayment[]) => void;
    connection.listPayments.mockImplementationOnce(
      () =>
        new Promise<WalletPayment[]>((resolve) => {
          resolveList = resolve;
        }),
    );
    await connectWallet(loadSdk);
    const received: string[] = [];
    const unsubscribe = onPaymentReceived((p) => {
      received.push(p.id);
    });
    for (const listener of listeners) {
      (listener as (event: { type: string; payment?: WalletPayment }) => void)({
        type: 'paymentSucceeded',
        payment: payment('new'),
      });
      (listener as (event: { type: string; payment?: WalletPayment }) => void)({
        type: 'paymentSucceeded',
        payment: payment('new'),
      });
    }
    resolveList([]);
    await vi.waitFor(() => expect(received).toEqual(['new']));
    await Promise.resolve();
    expect(received).toEqual(['new']);
    unsubscribe();
  });

  it('tells onPaymentReceived each listed payment once, oldest first, also those that completed while the wallet reconnected', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection } = createFakeSdk();
    connection.listPayments.mockResolvedValueOnce([payment('old')]);
    await connectWallet(loadSdk);
    await vi.waitFor(() => expect(connection.listPayments).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    const received: string[] = [];
    const incoming: string[] = [];
    const unsubscribe = onPaymentReceived((p) => {
      received.push(p.id);
    });
    const unsubscribeIncoming = onIncomingPayment((p) => {
      incoming.push(p.id);
    });
    // Newest first, as the wallet lists them.
    connection.listPayments.mockResolvedValueOnce([
      payment('newer'),
      payment('missed'),
      payment('sent', { direction: 'sent' }),
      payment('old'),
    ]);
    await connectWallet(loadSdk);
    await vi.waitFor(() => expect(received).toEqual(['old', 'missed', 'newer']));
    expect(incoming).toEqual([]);
    unsubscribe();
    unsubscribeIncoming();
  });

  it('tells onPaymentReceived when the list read of a listed payment started, null for a live one, and replays when each was known', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1_000);
    try {
      rememberSessionPhrase(MNEMONIC);
      const { loadSdk, connection, listeners } = createFakeSdk();
      let resolveList!: (payments: WalletPayment[]) => void;
      connection.listPayments.mockImplementationOnce(
        () =>
          new Promise<WalletPayment[]>((resolve) => {
            resolveList = resolve;
          }),
      );
      const heard: Array<[string, number | null]> = [];
      const unsubscribe = onPaymentReceived((p, listedAtMs) => {
        heard.push([p.id, listedAtMs]);
      });
      await connectWallet(loadSdk);
      await vi.waitFor(() => expect(connection.listPayments).toHaveBeenCalledTimes(1));
      // The list arrives later: its payment carries the time the read started, not when it ended.
      clock.mockReturnValue(3_000);
      resolveList([payment('old')]);
      await vi.waitFor(() => expect(heard).toEqual([['old', 1_000]]));
      clock.mockReturnValue(5_000);
      for (const listener of listeners) {
        (listener as (event: { type: string; payment?: WalletPayment }) => void)({
          type: 'paymentSucceeded',
          payment: payment('live'),
        });
      }
      await vi.waitFor(() =>
        expect(heard).toEqual([
          ['old', 1_000],
          ['live', null],
        ]),
      );
      const replayed: Array<[string, number | null]> = [];
      const unsubscribeLate = onPaymentReceived((p, listedAtMs) => {
        replayed.push([p.id, listedAtMs]);
      });
      expect(replayed).toEqual([
        ['old', 1_000],
        ['live', 5_000],
      ]);
      unsubscribe();
      unsubscribeLate();
    } finally {
      clock.mockRestore();
    }
  });

  it('starts onPaymentReceived over after a sign-out and hears only the wallet signed in now', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection } = createFakeSdk();
    const received: string[] = [];
    const unsubscribe = onPaymentReceived((p) => {
      received.push(p.id);
    });
    const opened = async (list: () => Promise<WalletPayment[]>): Promise<void> => {
      const calls = connection.listPayments.mock.calls.length;
      connection.listPayments.mockImplementationOnce(list);
      await connectWallet(loadSdk);
      await vi.waitFor(() => expect(connection.listPayments.mock.calls.length).toBe(calls + 1));
      await Promise.resolve();
      await Promise.resolve();
    };
    await opened(async () => [payment('a')]);
    // A failed list tells nothing; the next one tells only what is new to this phrase.
    await opened(async () => {
      throw new Error('list failed');
    });
    await opened(async () => [payment('b'), payment('a')]);
    expect(received).toEqual(['a', 'b']);
    // A listener that subscribes now hears them first.
    const late: string[] = [];
    const unsubscribeLate = onPaymentReceived((p) => {
      late.push(p.id);
    });
    expect(late).toEqual(['a', 'b']);
    unsubscribeLate();
    // Another wallet signed in: a new listener hears none of the first one's payments.
    rememberSessionPhrase(`${MNEMONIC} other`);
    const other: string[] = [];
    const unsubscribeOther = onPaymentReceived((p) => {
      other.push(p.id);
    });
    expect(other).toEqual([]);
    unsubscribeOther();
    // Signed out and in again: it starts over.
    await disconnectWallet();
    rememberSessionPhrase(MNEMONIC);
    await opened(async () => [payment('a')]);
    expect(received).toEqual(['a', 'b', 'a']);
    unsubscribe();
  });

  it('keeps payments a sign-in told while the previous sign-out was still closing', async () => {
    rememberSessionPhrase(MNEMONIC);
    let releaseDisconnect!: () => void;
    const hanging = {
      ...settingsMethods(),
      getInfo: vi.fn(async () => ({ balanceSats: 21_000, identityPubkey: IDENTITY })),
      addEventListener: vi.fn(async () => 'hang'),
      listPayments: vi.fn(async () => [] as WalletPayment[]),
      disconnect: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            releaseDisconnect = resolve;
          }),
      ),
    };
    const next = {
      ...settingsMethods(),
      getInfo: vi.fn(async () => ({ balanceSats: 21_000, identityPubkey: IDENTITY })),
      addEventListener: vi.fn(async () => 'next'),
      listPayments: vi.fn(async () => [payment('kept')]),
      disconnect: vi.fn(async () => undefined),
    };
    const connect = vi
      .fn()
      .mockResolvedValueOnce(hanging as unknown as WalletConnection)
      .mockResolvedValueOnce(next as unknown as WalletConnection);
    const loadSdk: WalletSdkLoader = async () => sdkOf(connect);
    await connectWallet(loadSdk);
    await vi.waitFor(() => expect(hanging.listPayments).toHaveBeenCalled());
    await Promise.resolve();

    const signingOut = disconnectWallet();
    await vi.waitFor(() => expect(hanging.disconnect).toHaveBeenCalled());

    await connectWallet(loadSdk);
    await vi.waitFor(() => expect(next.listPayments).toHaveBeenCalled());
    for (let i = 0; i < 10; i += 1) {
      await Promise.resolve();
    }

    // The sign-in has already told the payment. A listener hears it from the buffer.
    const during: string[] = [];
    const unsubscribeDuring = onPaymentReceived((heard) => {
      during.push(heard.id);
    });
    expect(during).toEqual(['kept']);
    unsubscribeDuring();

    releaseDisconnect();
    await signingOut;

    // The late sign-out must not wipe what that sign-in told.
    const late: string[] = [];
    const unsubscribe = onPaymentReceived((heard) => {
      late.push(heard.id);
    });
    expect(late).toEqual(['kept']);
    unsubscribe();
  });

  it('still tells onPaymentReceived, once each, the payments held while the known-payments read failed', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection, listeners } = createFakeSdk();
    let rejectList!: (error: Error) => void;
    connection.listPayments.mockImplementationOnce(
      () =>
        new Promise<WalletPayment[]>((_resolve, reject) => {
          rejectList = reject;
        }),
    );
    await connectWallet(loadSdk);
    const received: string[] = [];
    const unsubscribe = onPaymentReceived((p) => {
      received.push(p.id);
    });
    for (const id of ['live', 'live', 'other']) {
      for (const listener of listeners) {
        (listener as (event: { type: string; payment?: WalletPayment }) => void)({
          type: 'paymentSucceeded',
          payment: payment(id),
        });
      }
    }
    rejectList(new Error('list failed'));
    await vi.waitFor(() => expect(received).toEqual(['live', 'other']));
    unsubscribe();
  });

  it('tells onPaymentReceived a payment once, also when a failed read told it and a later reconnect lists it', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection, listeners } = createFakeSdk();
    connection.listPayments.mockResolvedValueOnce([payment('old')]);
    await connectWallet(loadSdk);
    await vi.waitFor(() => expect(connection.listPayments).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    const received: string[] = [];
    const unsubscribe = onPaymentReceived((p) => {
      received.push(p.id);
    });
    let rejectList!: (error: Error) => void;
    connection.listPayments.mockImplementationOnce(
      () =>
        new Promise<WalletPayment[]>((_resolve, reject) => {
          rejectList = reject;
        }),
    );
    await connectWallet(loadSdk);
    for (const listener of listeners) {
      (listener as (event: { type: string; payment?: WalletPayment }) => void)({
        type: 'paymentSucceeded',
        payment: payment('paid'),
      });
    }
    rejectList(new Error('list failed'));
    await vi.waitFor(() => expect(received).toEqual(['old', 'paid']));
    // The next connection lists it, and the last list that was read did not.
    connection.listPayments.mockResolvedValueOnce([payment('paid'), payment('old')]);
    await connectWallet(loadSdk);
    await vi.waitFor(() => expect(connection.listPayments).toHaveBeenCalledTimes(3));
    await Promise.resolve();
    await Promise.resolve();
    // 'old' from the first list, as the listener subscribed after it; 'paid' once.
    expect(received).toEqual(['old', 'paid']);
    unsubscribe();
  });

  it('tells onPaymentReceived at once a payment reported before the known payments are read, once across a replaced connection', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection, listeners } = createFakeSdk();
    connection.listPayments.mockImplementationOnce(
      () => new Promise<WalletPayment[]>(() => undefined),
    );
    await connectWallet(loadSdk);
    const received: string[] = [];
    const unsubscribe = onPaymentReceived((p) => {
      received.push(p.id);
    });
    for (const listener of [...listeners]) {
      (listener as (event: { type: string; payment?: WalletPayment }) => void)({
        type: 'paymentSucceeded',
        payment: payment('first-sync'),
      });
    }
    // Before the known payments are read.
    expect(received).toEqual(['first-sync']);
    connection.listPayments.mockResolvedValueOnce([payment('first-sync')]);
    await connectWallet(loadSdk);
    await vi.waitFor(() => expect(connection.listPayments).toHaveBeenCalledTimes(2));
    await Promise.resolve();
    expect(received).toEqual(['first-sync']);
    unsubscribe();
  });

  it('drops the payments held meanwhile when the known-payments read fails', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection, listeners } = createFakeSdk();
    let rejectList!: (error: Error) => void;
    connection.listPayments.mockImplementationOnce(
      () =>
        new Promise<WalletPayment[]>((_resolve, reject) => {
          rejectList = reject;
        }),
    );
    await connectWallet(loadSdk);
    const seen: string[] = [];
    const unsubscribe = onIncomingPayment((p) => {
      seen.push(p.id);
    });
    const emit = (event: { type: string; payment?: WalletPayment }): void => {
      for (const listener of listeners) {
        (listener as (event: { type: string; payment?: WalletPayment }) => void)(event);
      }
    };
    emit({ type: 'paymentSucceeded', payment: payment('old-on-sync') });
    rejectList(new Error('list failed'));
    await vi.waitFor(() => {
      emit({ type: 'paymentSucceeded', payment: payment('after') });
      expect(seen).toEqual(['after']);
    });
    unsubscribe();
  });

  it('counts none as known when the read fails', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection, listeners } = createFakeSdk();
    connection.listPayments.mockRejectedValueOnce(new Error('list failed'));
    await connectWallet(loadSdk);
    const seen: string[] = [];
    const unsubscribe = onIncomingPayment((p) => {
      seen.push(p.id);
    });
    const emit = (event: { type: string; payment?: WalletPayment }): void => {
      for (const listener of listeners) {
        (listener as (event: { type: string; payment?: WalletPayment }) => void)(event);
      }
    };
    await vi.waitFor(() => {
      emit({ type: 'paymentSucceeded', payment: payment('fresh') });
      expect(seen).toEqual(['fresh']);
    });
    unsubscribe();
  });

  it('ignores a known-payments read of a dropped connection that settles after the new one', async () => {
    rememberSessionPhrase(MNEMONIC);
    const first = createFakeSdk();
    let resolveStale!: (payments: WalletPayment[]) => void;
    first.connection.listPayments.mockImplementationOnce(
      () =>
        new Promise<WalletPayment[]>((resolve) => {
          resolveStale = resolve;
        }),
    );
    await connectWallet(first.loadSdk);
    await disconnectWallet();
    rememberSessionPhrase(MNEMONIC);
    const second = createFakeSdk();
    second.connection.listPayments.mockResolvedValueOnce([]);
    await connectWallet(second.loadSdk);
    await vi.waitFor(() => expect(second.connection.listPayments).toHaveBeenCalled());
    await Promise.resolve();
    await Promise.resolve();
    // The old read answers last and names the payment that is about to arrive on the new one.
    resolveStale([payment('fresh')]);
    await Promise.resolve();
    await Promise.resolve();
    const seen: string[] = [];
    const unsubscribe = onIncomingPayment((p) => {
      seen.push(p.id);
    });
    for (const listener of second.listeners) {
      (listener as (event: { type: string; payment?: WalletPayment }) => void)({
        type: 'paymentSucceeded',
        payment: payment('fresh'),
      });
    }
    await vi.waitFor(() => expect(seen).toEqual(['fresh']));
    unsubscribe();
  });
});

describe('wallet trace spans', () => {
  /**
   * Span names and attributes recorded since the last clear.
   *
   * @returns `[name, attributes]` per span, in start order.
   */
  function spans(): Array<[string, unknown]> {
    return vi.mocked(traceWallet).mock.calls.map(([name, , attributes]) => [name, attributes]);
  }

  beforeEach(() => {
    vi.mocked(traceWallet).mockClear();
  });

  it('times the SDK load, the connect, and the first synced read of a start', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection } = createFakeSdk();
    await connectWallet(loadSdk);
    expect(spans()).toEqual([
      ['wallet.sdk.load', undefined],
      ['wallet.connect', undefined],
      ['wallet.sync.first', undefined],
    ]);
    expect(connection.getInfo).toHaveBeenCalledWith({ ensureSynced: true });
  });

  it('times a balance read and an address registration', async () => {
    rememberSessionPhrase(MNEMONIC);
    const { loadSdk, connection } = createFakeSdk();
    await connectWallet(loadSdk);
    vi.mocked(traceWallet).mockClear();
    await refreshWallet();
    await registerWalletAddress('ada');
    expect(spans()).toEqual([
      ['wallet.balance', undefined],
      ['wallet.address.register', undefined],
    ]);
    expect(connection.registerAddress).toHaveBeenCalledWith('ada');
  });

  it.each([
    ['a Spark invoice', { type: 'input' as const, input: 'spark1qqqq' }, 'spark', 'spark'],
    ['a Spark address', { type: 'input' as const, input: 'sp1pqqqq' }, 'spark', 'spark'],
    [
      'a Lightning request',
      { type: 'input' as const, input: 'lnbc1qqqq' },
      'lightning',
      'lightning',
    ],
    [
      'a lightning: link',
      { type: 'input' as const, input: 'LIGHTNING:LNBC1QQQQ' },
      'lightning',
      'lightning',
    ],
    [
      'an LNURL receiver',
      { type: 'lnurl' as const, request: { details: {} }, amountSats: 2_100 },
      'lightning',
      'lightning',
    ],
    [
      'a URI that offers a Lightning request',
      { type: 'input' as const, input: 'bitcoin:bc1q?lightning=lnbc1' },
      'lightning',
      'lightning',
    ],
    [
      'a base-chain URI the SDK pays without a base-chain quote',
      { type: 'input' as const, input: 'bitcoin:bc1q' },
      'onchain',
      'lightning',
    ],
  ])(
    'times prepare and send of %s with its route only',
    async (_label, request, prepareRoute, sendRoute) => {
      await connectPaying({});
      vi.mocked(traceWallet).mockClear();
      const result = await payFromWallet(request);
      if (result.kind !== 'confirm') {
        throw new Error('expected confirm');
      }
      await result.send();
      expect(spans().filter(([name]) => name !== 'wallet.balance')).toEqual([
        ['wallet.prepare', { route: prepareRoute }],
        ['wallet.send', { route: sendRoute }],
      ]);
    },
  );

  it('marks a send to a base-chain address as onchain', async () => {
    const quote = { fees: { fast: 3, medium: 2, slow: 1 }, expiresAtMs: Date.now() + 600_000 };
    await connectPaying({
      prepare: async () => ({
        amountSats: 1_000,
        feeSats: 2,
        onchain: quote,
        send: async () => undefined,
      }),
    });
    vi.mocked(traceWallet).mockClear();
    const result = await payFromWallet({ type: 'input', input: 'bc1q', amountSats: 1_000 });
    if (result.kind !== 'confirm') {
      throw new Error('expected confirm');
    }
    await result.send('slow');
    expect(spans().filter(([name]) => name !== 'wallet.balance')).toEqual([
      ['wallet.prepare', { route: 'onchain' }],
      ['wallet.send', { route: 'onchain' }],
    ]);
  });
});

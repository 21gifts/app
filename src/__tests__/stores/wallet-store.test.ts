import { afterEach, describe, expect, it } from 'vitest';
import { useWalletStore } from '@/stores/wallet-store';

const ORIGINAL_BREEZ = process.env.NEXT_PUBLIC_BREEZ_API_KEY;
const IDENTITY = `02${'a'.repeat(64)}`;

afterEach(() => {
  if (ORIGINAL_BREEZ === undefined) {
    delete process.env.NEXT_PUBLIC_BREEZ_API_KEY;
  } else {
    process.env.NEXT_PUBLIC_BREEZ_API_KEY = ORIGINAL_BREEZ;
  }
  useWalletStore.getState().reset();
  useWalletStore.getState().setSetupFailedSession(null);
});

describe('useWalletStore', () => {
  it('rests as disabled when the Breez API key is unset', () => {
    delete process.env.NEXT_PUBLIC_BREEZ_API_KEY;
    useWalletStore.getState().reset();
    const state = useWalletStore.getState();
    expect(state.status).toBe('disabled');
    expect(state.balanceSats).toBeNull();
    expect(state.identityPubkey).toBeNull();
  });

  it('rests as locked when the Breez API key is set', () => {
    process.env.NEXT_PUBLIC_BREEZ_API_KEY = 'test-breez-api-key';
    useWalletStore.getState().reset();
    expect(useWalletStore.getState().status).toBe('locked');
  });

  it('setConnecting clears balance fields', () => {
    process.env.NEXT_PUBLIC_BREEZ_API_KEY = 'test-breez-api-key';
    useWalletStore.getState().reset();
    useWalletStore.getState().setReady(21_000, IDENTITY);
    useWalletStore.getState().setConnecting();
    const state = useWalletStore.getState();
    expect(state.status).toBe('connecting');
    expect(state.balanceSats).toBeNull();
    expect(state.identityPubkey).toBeNull();
  });

  it('setKept shows a kept balance as connecting; every other status change clears it', () => {
    process.env.NEXT_PUBLIC_BREEZ_API_KEY = 'test-breez-api-key';
    for (const clear of [
      (): void => useWalletStore.getState().setReady(21_000, IDENTITY),
      (): void => useWalletStore.getState().setConnecting(),
      (): void => useWalletStore.getState().setError(),
      (): void => useWalletStore.getState().reset(),
    ]) {
      useWalletStore.getState().setError();
      useWalletStore.getState().setRetrying(true);
      const syncCount = useWalletStore.getState().syncCount;
      useWalletStore.getState().setKept(0);
      expect(useWalletStore.getState()).toMatchObject({
        status: 'connecting',
        keptBalanceSats: 0,
        balanceSats: null,
        identityPubkey: null,
        retrying: false,
        downloading: false,
        syncCount,
      });
      clear();
      expect(useWalletStore.getState().keptBalanceSats).toBeNull();
    }
  });

  it('setSyncing shows a connected wallet that still syncs; every other status change clears it', () => {
    process.env.NEXT_PUBLIC_BREEZ_API_KEY = 'test-breez-api-key';
    for (const clear of [
      (): void => useWalletStore.getState().setReady(21_000, IDENTITY),
      (): void => useWalletStore.getState().setConnecting(),
      (): void => useWalletStore.getState().setKept(21_000),
      (): void => useWalletStore.getState().setError(),
      (): void => useWalletStore.getState().reset(),
    ]) {
      useWalletStore.getState().setError();
      useWalletStore.getState().setRetrying(true);
      const syncCount = useWalletStore.getState().syncCount;
      useWalletStore.getState().setSyncing();
      expect(useWalletStore.getState()).toMatchObject({
        status: 'connecting',
        syncing: true,
        keptBalanceSats: null,
        balanceSats: null,
        identityPubkey: null,
        retrying: false,
        downloading: false,
        syncCount,
      });
      clear();
      expect(useWalletStore.getState().syncing).toBe(false);
    }
  });

  it('setReady records balance and identity', () => {
    process.env.NEXT_PUBLIC_BREEZ_API_KEY = 'test-breez-api-key';
    useWalletStore.getState().reset();
    useWalletStore.getState().setReady(21_000, IDENTITY);
    const state = useWalletStore.getState();
    expect(state.status).toBe('ready');
    expect(state.balanceSats).toBe(21_000);
    expect(state.identityPubkey).toBe(IDENTITY);
  });

  it('setReady advances syncCount on every call and reset keeps it', () => {
    process.env.NEXT_PUBLIC_BREEZ_API_KEY = 'test-breez-api-key';
    useWalletStore.getState().reset();
    const before = useWalletStore.getState().syncCount;
    useWalletStore.getState().setReady(21_000, IDENTITY);
    useWalletStore.getState().setReady(21_000, IDENTITY);
    expect(useWalletStore.getState().syncCount).toBe(before + 2);
    useWalletStore.getState().reset();
    expect(useWalletStore.getState().syncCount).toBe(before + 2);
  });

  it('setError clears balance fields', () => {
    process.env.NEXT_PUBLIC_BREEZ_API_KEY = 'test-breez-api-key';
    useWalletStore.getState().reset();
    useWalletStore.getState().setReady(21_000, IDENTITY);
    useWalletStore.getState().setError();
    const state = useWalletStore.getState();
    expect(state.status).toBe('error');
    expect(state.balanceSats).toBeNull();
    expect(state.identityPubkey).toBeNull();
  });

  it('setRetrying records a retry on its way; ready, connecting, and reset clear it', () => {
    process.env.NEXT_PUBLIC_BREEZ_API_KEY = 'test-breez-api-key';
    useWalletStore.getState().reset();
    expect(useWalletStore.getState().retrying).toBe(false);
    for (const clear of [
      (): void => useWalletStore.getState().setReady(21_000, IDENTITY),
      (): void => useWalletStore.getState().setConnecting(),
      (): void => useWalletStore.getState().reset(),
    ]) {
      useWalletStore.getState().setError();
      useWalletStore.getState().setRetrying(true);
      expect(useWalletStore.getState()).toMatchObject({ status: 'error', retrying: true });
      clear();
      expect(useWalletStore.getState().retrying).toBe(false);
    }
    useWalletStore.getState().setRetrying(true);
    useWalletStore.getState().setRetrying(false);
    expect(useWalletStore.getState().retrying).toBe(false);
  });

  it('setDownloading records a running download; ready, error, and reset clear it', () => {
    process.env.NEXT_PUBLIC_BREEZ_API_KEY = 'test-breez-api-key';
    useWalletStore.getState().reset();
    expect(useWalletStore.getState().downloading).toBe(false);
    for (const clear of [
      (): void => useWalletStore.getState().setReady(21_000, IDENTITY),
      (): void => useWalletStore.getState().setError(),
      (): void => useWalletStore.getState().reset(),
    ]) {
      useWalletStore.getState().setConnecting();
      useWalletStore.getState().setDownloading(true);
      expect(useWalletStore.getState()).toMatchObject({ status: 'connecting', downloading: true });
      clear();
      expect(useWalletStore.getState().downloading).toBe(false);
    }
    useWalletStore.getState().setDownloading(true);
    useWalletStore.getState().setDownloading(false);
    expect(useWalletStore.getState().downloading).toBe(false);
  });

  it('reset returns to the resting status for the current key', () => {
    process.env.NEXT_PUBLIC_BREEZ_API_KEY = 'test-breez-api-key';
    useWalletStore.getState().setReady(21_000, IDENTITY);
    useWalletStore.getState().reset();
    expect(useWalletStore.getState().status).toBe('locked');
    delete process.env.NEXT_PUBLIC_BREEZ_API_KEY;
    useWalletStore.getState().reset();
    expect(useWalletStore.getState().status).toBe('disabled');
  });

  it('records and clears the session whose setup failed', () => {
    useWalletStore.getState().setSetupFailedSession('session-1');
    expect(useWalletStore.getState().setupFailedSession).toBe('session-1');
    useWalletStore.getState().reset();
    expect(useWalletStore.getState().setupFailedSession).toBe('session-1');
    useWalletStore.getState().setSetupFailedSession(null);
    expect(useWalletStore.getState().setupFailedSession).toBeNull();
  });
});

'use client';

import { Loader2 } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useFiatPreference } from '@/components/FiatPreferenceProvider';
import { useTranslations } from '@/components/LocaleProvider';
import { useNumberFormat } from '@/components/NumberFormatProvider';
import { WalletSetupNote } from '@/components/WalletSetupNote';
import { Button } from '@/components/ui';
import { useSpotRate } from '@/hooks/useSpotRate';
import type { WalletViewStatus } from '@/hooks/useWallet';
import { formatBitcoin, formatFiatDisplay, satsToFiatAmount } from '@/lib/stats-money';

/** Props for {@link WalletBalance}. */
export interface WalletBalanceProps {
  /** Wallet state to render. */
  status: WalletViewStatus;
  /** Current whole-sat balance, or `null` before it is available. */
  balanceSats: number | null;
  /** In `connecting`, the balance of the last sync, shown as being refreshed; `null` without one. */
  keptBalanceSats?: number | null;
  /** Called by the labeled retry control. */
  onRetry: () => void;
  /** In `error`, true when the background wallet setup gave up (inline setup note). */
  setupFailed?: boolean;
  /** In `connecting`, true while the wallet code is still being downloaded. */
  downloading?: boolean;
  /** In `connecting`, true while the connected wallet still collects its payments. */
  syncing?: boolean;
}

/**
 * Wallet balance block for connecting, ready, and error states. There is no
 * locked state: a signed-in member's wallet is open in this tab. Connecting
 * reads **Downloading wallet…** while the wallet code is still being
 * downloaded, and **Opening your wallet…** after that. A connected wallet
 * whose first sync takes long says that it is still syncing and that the money
 * is safe (`wallet.syncing`), also as a status without **Try again**. With a kept balance
 * connecting shows that figure like the ready one, with a small spinner and
 * **Updating…** (`role="status"`) under it; the line takes no space, so the
 * figure stays in place when the synced balance replaces it. The ready
 * balance is a large ₿ figure; when the default fiat has a usable rate,
 * tapping it swaps which of ₿ and fiat is the large figure. An error offers
 * **Try again**; an error because the background wallet setup gave up shows
 * the inline setup note instead.
 *
 * @param props - Wallet state and labeled control callbacks.
 * @returns The balance region, or `null` while the wallet feature is disabled.
 */
export function WalletBalance({
  status,
  balanceSats,
  keptBalanceSats = null,
  onRetry,
  setupFailed = false,
  downloading = false,
  syncing = false,
}: WalletBalanceProps): ReactElement | null {
  const { t } = useTranslations();
  const { numberFormat } = useNumberFormat();
  const { fiat } = useFiatPreference();
  const refreshing = status === 'connecting' && keptBalanceSats !== null;
  const shownSats = refreshing ? keptBalanceSats : balanceSats;
  const rateDay = useSpotRate(status === 'ready' || refreshing);
  const [fiatFirst, setFiatFirst] = useState(false);

  if (status === 'disabled') {
    return null;
  }

  let body: ReactElement | null;
  if (status === 'connecting' && !refreshing) {
    body = (
      <>
        <Loader2 aria-hidden="true" className="h-8 w-8 animate-spin text-app-subtle" />
        <p role="status" className="text-center text-sm text-app-muted">
          {t(syncing ? 'wallet.syncing' : downloading ? 'wallet.downloading' : 'wallet.connecting')}
        </p>
      </>
    );
  } else if (status !== 'error' && shownSats === null) {
    body = null;
  } else if (status !== 'error' && shownSats !== null) {
    const fiatAmount = satsToFiatAmount(shownSats, rateDay, fiat);
    const bitcoinText = formatBitcoin(shownSats, numberFormat);
    const largeClass =
      'text-center text-5xl font-semibold tracking-tight tabular-nums lining-nums text-app-fg sm:text-6xl';
    if (fiatAmount === null) {
      body = <p className={largeClass}>{bitcoinText}</p>;
    } else {
      const fiatText = formatFiatDisplay(fiatAmount, fiat, numberFormat);
      body = (
        <button
          type="button"
          onClick={() => {
            setFiatFirst((value) => !value);
          }}
          className="flex flex-col items-center gap-2 rounded-3xl px-4 py-2 transition hover:bg-app-hover"
        >
          <span className={largeClass}>{fiatFirst ? fiatText : bitcoinText}</span>
          <span className="text-center text-base tabular-nums lining-nums text-app-muted">
            {fiatFirst ? bitcoinText : fiatText}
          </span>
        </button>
      );
    }
  } else if (setupFailed) {
    body = <WalletSetupNote />;
  } else {
    body = (
      <>
        <p role="alert" className="text-center text-sm text-app-danger">
          {t('wallet.balanceError')}
        </p>
        <Button onClick={onRetry}>{t('login.retry')}</Button>
      </>
    );
  }

  // Positioned only while it holds the updating line: a positioned box changes
  // how the browser smooths the text of the cards below it.
  return (
    <section
      aria-label={t('wallet.balanceHeading')}
      className={`${refreshing ? 'relative ' : ''}flex flex-col items-center gap-3`}
    >
      <p className="text-center text-xs tracking-widest text-app-subtle uppercase">
        {t('wallet.balanceHeading')}
      </p>
      {body}
      {refreshing ? (
        <p
          role="status"
          className="absolute top-full mt-1 flex items-center gap-1.5 whitespace-nowrap text-sm text-app-muted"
        >
          <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
          {t('wallet.refreshing')}
        </p>
      ) : null}
    </section>
  );
}

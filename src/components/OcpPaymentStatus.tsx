'use client';

import { CircleAlert, CircleCheck, Loader2 } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslations } from '@/components/LocaleProvider';
import { useNumberFormat } from '@/components/NumberFormatProvider';
import { Button } from '@/components/ui';
import type { MessageKey } from '@/lib/messages';
import { formatBitcoin } from '@/lib/stats-money';
import { settleOcpPayment } from '@/lib/wallet/ocp-payment';
import { updateOcpPayment, useOcpPaymentStore, type OcpPayment } from '@/stores/ocp-payment-store';
import { useWalletStore } from '@/stores/wallet-store';

/** What the payer reads for each state of a shop payment. */
const STATE_KEYS: Record<OcpPayment['state'], MessageKey> = {
  sending: 'wallet.ocpSending',
  sent: 'wallet.ocpReporting',
  accepted: 'wallet.ocpAccepted',
  refused: 'wallet.ocpRefused',
  unconfirmed: 'wallet.ocpUnconfirmed',
  unsent: 'wallet.ocpUnsent',
};

/** States in which the payment is still being brought to an end. */
function isOpen(payment: OcpPayment): boolean {
  return payment.state === 'sending' || payment.state === 'sent';
}

/** Props for {@link OcpPaymentStatus}. */
export interface OcpPaymentStatusProps {
  /** The stored payment. */
  payment: OcpPayment;
}

/**
 * How a shop payment stands: one line for its state with an icon, a button that
 * looks again while the payment is open, and the transfer number once the shop
 * refused the payment or did not confirm it, so the payer can show it there.
 *
 * @param props - The payment.
 * @returns The state.
 */
export function OcpPaymentStatus({ payment }: OcpPaymentStatusProps): ReactElement {
  const { t } = useTranslations();
  const trouble = payment.state === 'refused' || payment.state === 'unconfirmed';
  return (
    <div className="flex w-full flex-col items-center gap-3">
      {isOpen(payment) ? (
        <Loader2 aria-hidden="true" className="h-10 w-10 animate-spin text-app-subtle" />
      ) : payment.state === 'accepted' ? (
        <CircleCheck aria-hidden="true" className="h-10 w-10 text-app-success" />
      ) : (
        <CircleAlert aria-hidden="true" className="h-10 w-10 text-app-danger" />
      )}
      <p
        role={payment.state === 'refused' ? 'alert' : 'status'}
        className="max-w-sm text-center text-sm text-app-fg"
      >
        {t(STATE_KEYS[payment.state])}
      </p>
      {trouble ? (
        <p className="max-w-full text-center text-xs break-all text-app-muted select-all">
          {t('wallet.ocpTransfer', { id: payment.transferId })}
        </p>
      ) : null}
      {isOpen(payment) ? (
        <Button
          variant="secondary"
          onClick={() => {
            void settleOcpPayment(payment.transferId);
          }}
        >
          {t('wallet.ocpCheckAgain')}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * The shop payments of the open wallet that need the payer's eye, on the
 * `/wallet` home: every one that is still being brought to an end, and every
 * one that ended without the shop's yes, until the payer closes it. It shows
 * also after the app was closed in between. Renders nothing without one.
 *
 * @returns The notices, or `null`.
 */
export function OcpPaymentNotices(): ReactElement | null {
  const { t } = useTranslations();
  const { numberFormat } = useNumberFormat();
  const wallet = useWalletStore((state) => state.identityPubkey ?? '');
  const payments = useOcpPaymentStore((state) => state.payments).filter(
    (payment) => payment.wallet === wallet && !payment.dismissed && payment.state !== 'accepted',
  );
  if (payments.length === 0) {
    return null;
  }
  return (
    <section
      aria-label={t('wallet.ocpNotices')}
      className="flex w-full max-w-md flex-col items-stretch gap-3"
    >
      {payments.map((payment) => (
        <div
          key={payment.transferId}
          className="flex flex-col items-center gap-3 rounded-xl border border-app-border bg-app-card p-4"
        >
          <p className="w-full min-w-0 truncate text-center text-sm font-semibold tabular-nums lining-nums text-app-fg">
            {payment.recipient}
            <span aria-hidden="true"> · </span>
            <span>{formatBitcoin(payment.amountSats, numberFormat)}</span>
          </p>
          <OcpPaymentStatus payment={payment} />
          {isOpen(payment) ? null : (
            <Button
              variant="secondary"
              onClick={() => {
                updateOcpPayment(payment.transferId, { dismissed: true });
              }}
            >
              {t('wallet.sendDone')}
            </Button>
          )}
        </div>
      ))}
    </section>
  );
}

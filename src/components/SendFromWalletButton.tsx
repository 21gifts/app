'use client';

import type { ReactElement } from 'react';
import { useTranslations } from '@/components/LocaleProvider';
import { ButtonLink } from '@/components/ui';
import { useActiveSession } from '@/hooks/useActiveSession';
import { SEND_LINK_PARAM } from '@/hooks/useSendLink';
import { useWallet } from '@/hooks/useWallet';
import { useAuthStore } from '@/stores/auth-store';

/** Props for {@link SendFromWalletButton}. */
export interface SendFromWalletButtonProps {
  /** Receiver's 21.gifts handle; its `<username>@<host>` address is paid. */
  username: string;
}

/**
 * **Send from your wallet** beside a 21.gifts address that can receive: a
 * full-width primary pill link that opens the existing Send flow of `/wallet`
 * with that address already read (`/wallet?send=<username>`, see
 * `useSendLink`), through the client-side router. The member then types the
 * amount in `AmountEntry`, confirms, and sees **Sent** or the alert of a
 * payment that did not go out, like every other payment to an address from the
 * in-app wallet.
 *
 * Used on the public Fond page (`FondDeposit`) and in the gifts block of a
 * member profile (`MemberProfileScreen`: `/members/:id` and `/view/:viewKey`).
 * The caller renders it only for an address that can receive.
 *
 * Shown only to a signed-in member whose wallet is open in this tab
 * (`useActiveSession`) and ready (`useWallet`), and never to the receiver
 * itself, which would pay itself (own handle, any case). A signed-out visitor,
 * a login whose wallet is still opening, and a wallet that is connecting,
 * failed, or not available get nothing here; the page keeps the address and QR.
 *
 * @param props - The receiver's handle.
 * @returns The link, or `null` when it does not apply.
 */
export function SendFromWalletButton({ username }: SendFromWalletButtonProps): ReactElement | null {
  const { t } = useTranslations();
  const session = useActiveSession();
  const ownUsername = useAuthStore((state) => state.account?.username ?? null);
  const wallet = useWallet();
  const receiver = username.trim().toLowerCase();
  if (
    session === null ||
    wallet.status !== 'ready' ||
    receiver === '' ||
    ownUsername?.trim().toLowerCase() === receiver
  ) {
    return null;
  }
  return (
    <ButtonLink
      href={`/wallet?${SEND_LINK_PARAM}=${encodeURIComponent(receiver)}`}
      size="lg"
      className="max-w-[266px] self-center"
    >
      {t('wallet.sendFromWallet')}
    </ButtonLink>
  );
}

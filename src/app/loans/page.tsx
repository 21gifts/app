import type { ReactElement } from 'react';
import { OpenLoansLoader } from '@/components/OpenLoansLoader';
import { PublicMessageChrome } from '@/components/PublicMessageChrome';

/**
 * `/loans` — public list of the loans members are still repaying.
 *
 * No login: signed out it shows the public chrome (one top-left back arrow
 * beside the wordmark, light language switcher); with a hydrated session the
 * signed-in chrome with the Menu, through {@link PublicMessageChrome}. The
 * body is {@link OpenLoansLoader}, which reads the same-origin proxy
 * `/loans/open` after hydration.
 *
 * @returns The public open-loans screen.
 */
export default function OpenLoansPage(): ReactElement {
  return (
    <PublicMessageChrome>
      <OpenLoansLoader />
    </PublicMessageChrome>
  );
}

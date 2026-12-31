'use client';

import {
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from 'react';

/**
 * Leaves the layout of the sections after the first one to the moment they come
 * near the window. A link to one of them (`/#faq`) needs their real heights at
 * once, so nothing is left out then.
 */
const LATER_SECTIONS =
  '[&:not(:has(:target))>section~section]:[content-visibility:auto] [&:not(:has(:target))>section~section]:[contain-intrinsic-size:auto_900px]';

const neverChanges = (): (() => void) => () => undefined;

/**
 * The `<main>` of the marketing home. The page is long, and laying out all of it
 * holds back the first frame, which shows only the first section. A loaded page
 * therefore starts without the layout of the later sections; after its first
 * frame everything is laid out as usual. A `#id` in the address scrolls that
 * section into view once the app has started. A client-side navigation lays out
 * the whole page at once.
 *
 * @param children - The sections of the page.
 * @returns The `<main>` element with the sections.
 */
export function HomeMain({ children }: { children: ReactNode }): ReactElement {
  const isClientNavigation = useSyncExternalStore(
    neverChanges,
    () => true,
    () => false,
  );
  const [isComplete, setIsComplete] = useState(isClientNavigation);

  useEffect(() => {
    if (isComplete) {
      return;
    }
    let frame = requestAnimationFrame(() => {
      // The scrollport is locked until the app has started, so the browser itself often stays at the top.
      document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ block: 'start' });
      // The second callback runs once the first frame is out.
      frame = requestAnimationFrame(() => setIsComplete(true));
    });
    return () => cancelAnimationFrame(frame);
  }, [isComplete]);

  return <main className={isComplete ? undefined : LATER_SECTIONS}>{children}</main>;
}

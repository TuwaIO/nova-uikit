/**
 * @file Which tabs of the app have the wallet of the SIWX session, which all of them share: each holds a lock of the browser
 * (Web Locks), named after the account. A lock is seen at once, also that of a tab in the background, and goes with its tab.
 */

import { accountKey } from './siwxAccount';

/** The locks of the browser: absent on plain http and in old browsers. */
const browserLocks = (): LockManager | undefined =>
  typeof navigator === 'undefined' ? undefined : (navigator as { locks?: LockManager }).locks;

/** The locks this tab is giving back. The browser lists them a moment longer. */
const goingBack = new Set<Promise<unknown>>();

/**
 * The name of the lock of a session.
 *
 * @param address - The `address` of the session, a CAIP-10 account ID.
 * @returns The same name for the account on every chain of its namespace.
 * @internal
 */
export const sessionLockName = (address: string): string => `tuwa:siwx-session:${accountKey(address)}`;

/** Whether the tabs of this browser can ask each other. @internal */
export const hasSessionLocks = (): boolean => browserLocks() !== undefined;

/**
 * Tells the other tabs that this one has the wallet of the session.
 *
 * @param address - The `address` of the session.
 * @returns Takes it back.
 * @internal
 */
export function holdSession(address: string): () => void {
  const locks = browserLocks();
  if (!locks) return () => undefined;
  let giveBack: (() => void) | null = null;

  const take = () => {
    if (giveBack) return;
    let isOver = false;
    let end: () => void = () => undefined;
    const lock = locks
      .request(
        sessionLockName(address),
        { mode: 'shared' },
        () =>
          new Promise<void>((resolve) => {
            if (isOver) resolve();
            else end = resolve;
          }),
      )
      // Without the lock the other tabs do what they did before there was one
      .catch(() => undefined);
    giveBack = () => {
      isOver = true;
      end();
      giveBack = null;
      goingBack.add(lock);
      void lock.finally(() => goingBack.delete(lock));
    };
  };
  // A page that holds a lock is not kept for the way back
  const onHide = () => giveBack?.();
  const onShow = (event: PageTransitionEvent) => {
    if (event.persisted) take();
  };

  take();
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', onHide);
    window.addEventListener('pageshow', onShow);
  }
  return () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('pageshow', onShow);
    }
    giveBack?.();
  };
}

/**
 * Whether another tab has the wallet of a session. A page that the browser prepares before it is opened gets the answer only
 * once it is opened.
 *
 * @param address - The `address` of the session.
 * @returns `false` also when the browser refuses to say.
 * @internal
 */
export async function isSessionHeldElsewhere(address: string): Promise<boolean> {
  try {
    await Promise.all(goingBack);
    const { held = [], pending = [] } = (await browserLocks()?.query()) ?? {};
    return [...held, ...pending].some(({ name }) => name === sessionLockName(address));
  } catch {
    return false;
  }
}

/**
 * @file The SIWX session as the browser has it now. Every tab of the app writes its record in `localStorage`, and none hears
 * of what another one writes: what a page remembers may be over, or of another account, or it may know of no session at all.
 */

import { getBrowserStorage } from '@tuwaio/orbit-core';
import { type SiwxClientSession, useSiwxSessionStore } from '@tuwaio/siwx-react';

/** Whether two pages speak of the same sign-in. @internal */
export const isSameSession = (one: SiwxClientSession | null, other: SiwxClientSession | null): boolean =>
  one?.address === other?.address && one?.issuedAt === other?.issuedAt;

/**
 * Reads the session the browser keeps for all tabs.
 *
 * @returns `null` when nobody is signed in, and `undefined` where the browser keeps nothing.
 *
 * @internal
 */
export function browserSession(): SiwxClientSession | null | undefined {
  if (!getBrowserStorage()) return undefined;
  const { name, storage } = useSiwxSessionStore.persist.getOptions();
  if (!name || !storage) return undefined;
  const record = storage.getItem(name);
  if (record && 'then' in record) return undefined;
  return record?.state.session ?? null;
}

/**
 * Has the session store of this page follow the record of the browser: signed in when another tab has done so since, with the
 * session in it when that is another one, and signed out when it is gone.
 *
 * It leaves the store alone while a sign-in of this page is under way, and where the browser keeps nothing, which says nothing
 * of the other tabs.
 *
 * @returns Whether the store has changed.
 *
 * @internal
 */
export function recallSession(): boolean {
  const { status, session } = useSiwxSessionStore.getState();
  if (status === 'building' || status === 'signing' || status === 'verifying') return false;
  const kept = browserSession();
  if (kept === undefined) return false;
  // A page that is not signed in has nothing to lose: an error of its own stays until somebody is signed in
  if (status === 'authenticated' ? isSameSession(kept, session) : !kept) return false;
  useSiwxSessionStore.setState({ status: kept ? 'authenticated' : 'idle', session: kept, error: null });
  return true;
}

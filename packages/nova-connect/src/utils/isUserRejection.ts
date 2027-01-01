import { isUserRejection as isDeclinedInWallet } from '@tuwaio/orbit-core';

/**
 * Whether a failed wallet request is the person declining it in the wallet (the connection, the sign-in message, a
 * network switch, a transaction), not a failure: an action of theirs, which the interface tells in their words and does
 * not toast as an error. The same check as `isUserRejection` of `@tuwaio/orbit-core`.
 *
 * @param error - What the request failed with: the error as the Satellite store keeps it (`connectionError`,
 *   `switchNetworkError`), the thrown error itself, or its text.
 * @returns `true` for a request declined in the wallet.
 * @internal
 */
export function isUserRejection(error: unknown): boolean {
  return isDeclinedInWallet(error);
}

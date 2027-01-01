import { SIGN_IN_INTERRUPTED } from '@tuwaio/siwx-react';

/**
 * Whether a wallet did not connect only because the person signed out, or signed in anew, while it was asked to sign: they
 * have done something else, and nothing has gone wrong.
 *
 * @param error - The error as the Satellite store keeps it (`connectionError`).
 * @returns `true` for a sign-in that was interrupted.
 * @internal
 */
export function isSignInInterrupted(error: unknown): boolean {
  return (error as { message?: unknown } | null | undefined)?.message === SIGN_IN_INTERRUPTED;
}

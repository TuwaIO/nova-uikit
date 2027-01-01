/** The name of {@link SignInNotConfirmedError}, which `normalizeError` of `@tuwaio/orbit-core` keeps. */
const NAME = 'NovaSiwxNotConfirmedError';

/**
 * Thrown at the connection gate when the site did not confirm the sign-in of a wallet that has connected: its `verifier` gave
 * no session or an error, its `getNonce` an error, or it never answered.
 *
 * @internal
 */
export class SignInNotConfirmedError extends Error {
  override readonly name = NAME;
}

/**
 * Whether a wallet did not connect only because the site did not confirm its sign-in: another wallet would not help.
 *
 * @param error - The error as the Satellite store keeps it (`connectionError`).
 * @returns `true` for a sign-in the site refused or did not answer, whatever the text of the error says.
 * @internal
 */
export function isSignInNotConfirmed(error: unknown): boolean {
  // By name: two copies of this package in an app would not share the class, and the store keeps no classes
  return (error as { raw?: { name?: unknown } } | null | undefined)?.raw?.name === NAME;
}

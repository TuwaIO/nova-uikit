import { normalizeError } from '@tuwaio/orbit-core';
import { SIGN_IN_INTERRUPTED } from '@tuwaio/siwx-react';
import { describe, expect, it } from 'vitest';

import { isSignInNotConfirmed, SignInNotConfirmedError } from './isSignInNotConfirmed';

describe('isSignInNotConfirmed', () => {
  it('knows the failure of the site by the error itself, whatever it says', () => {
    expect(isSignInNotConfirmed(normalizeError(new SignInNotConfirmedError('Backend verification failed.')))).toBe(
      true,
    );
    // A server may word its answer as a wallet does
    expect(isSignInNotConfirmed(normalizeError(new SignInNotConfirmedError('User rejected the request.')))).toBe(true);
    expect(isSignInNotConfirmed(normalizeError(new SignInNotConfirmedError('')))).toBe(true);
  });

  it('takes no other failure for one', () => {
    expect(isSignInNotConfirmed(normalizeError(new Error('Backend verification failed. No session returned.')))).toBe(
      false,
    );
    expect(isSignInNotConfirmed(normalizeError(new Error(SIGN_IN_INTERRUPTED)))).toBe(false);
    expect(isSignInNotConfirmed(normalizeError({ code: 4001, message: 'User rejected the request.' }))).toBe(false);
    expect(isSignInNotConfirmed({ message: 'Connector not found.', raw: {} })).toBe(false);
    expect(isSignInNotConfirmed({ message: 'Connector not found.' })).toBe(false);
    expect(isSignInNotConfirmed(undefined)).toBe(false);
    expect(isSignInNotConfirmed(null)).toBe(false);
  });
});

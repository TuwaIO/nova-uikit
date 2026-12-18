import { describe, expect, it } from 'vitest';

import { isUserRejection } from './isUserRejection';

describe('isUserRejection', () => {
  it('matches known rejection codes, names, phrases, and nested causes', () => {
    expect(isUserRejection({ code: 4001 })).toBe(true);
    expect(isUserRejection({ code: '4001' })).toBe(true);
    expect(isUserRejection({ code: 5000 })).toBe(true);
    expect(isUserRejection({ code: '5000' })).toBe(true);
    expect(isUserRejection({ code: 27013 })).toBe(true);
    expect(isUserRejection({ code: '27013' })).toBe(true);
    expect(isUserRejection({ code: 'ACTION_REJECTED' })).toBe(true);
    expect(isUserRejection({ name: 'UserRejectedRequestError' })).toBe(true);
    expect(isUserRejection({ originalType: 'UserRejectedRequestError' })).toBe(true);
    expect(isUserRejection(new Error('Approval Denied'))).toBe(true);
    expect(isUserRejection(new Error('Transaction was rejected'))).toBe(true);
    expect(isUserRejection(new Error('Request was rejected'))).toBe(true);
    expect(isUserRejection(new Error('User disapproved requested chains'))).toBe(true);
    expect(isUserRejection(new Error('User declined the request'))).toBe(true);
    expect(isUserRejection(new Error('User cancelled'))).toBe(true);
    expect(isUserRejection(new Error('User canceled'))).toBe(true);
    expect(isUserRejection(new Error('RPC failed\nUser rejected the request.'))).toBe(true);
    expect(isUserRejection({ message: 'generic', shortMessage: 'User rejected the request.' })).toBe(true);
    expect(isUserRejection({ message: 'outer', cause: { cause: { code: 4001 } } })).toBe(true);
    expect(isUserRejection({ message: 'outer', raw: { cause: { name: 'UserRejectedRequestError' } } })).toBe(true);
  });

  it('returns false for non-rejections, primitives, and cyclic graphs', () => {
    expect(isUserRejection(null)).toBe(false);
    expect(isUserRejection(undefined)).toBe(false);
    expect(isUserRejection('User rejected the request')).toBe(false);
    expect(isUserRejection(new Error('The wallet refused the chain'))).toBe(false);
    expect(isUserRejection({ code: -32603, message: 'Internal JSON-RPC error.' })).toBe(false);

    const cyclic: Record<string, unknown> = { message: 'timeout' };
    cyclic.cause = cyclic;
    expect(isUserRejection(cyclic)).toBe(false);
  });
});

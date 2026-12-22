import { normalizeError } from '@tuwaio/orbit-core';
import { UserRejectedRequestError } from 'viem';
import { describe, expect, it } from 'vitest';

import { isUserRejection } from './isUserRejection';

// A sign-in message declined in MetaMask showed "Connection error · Cannot connect to the wallet" in the connect window,
// and over it a toast with viem's English message. Declining is an action of the person, told in their words, not an error
describe('isUserRejection', () => {
  it('knows a request declined in the wallet, whatever carries it', () => {
    // viem, as wagmi throws it
    expect(isUserRejection(normalizeError(new UserRejectedRequestError(new Error('User rejected the request.'))))).toBe(
      true,
    );
    // An EIP-1193 provider (MetaMask): code 4001
    expect(
      isUserRejection(
        normalizeError({ code: 4001, message: 'MetaMask Message Signature: User denied message signature.' }),
      ),
    ).toBe(true);
    // ethers
    expect(isUserRejection(normalizeError({ code: 'ACTION_REJECTED', message: 'user rejected action' }))).toBe(true);
    // The sign-in of SIWX keeps only the message of the error: `new Error(message)`
    expect(
      isUserRejection(
        normalizeError(
          new Error('User rejected the request.\n\nDetails: User rejected the request.\nVersion: viem@2.57.17'),
        ),
      ),
    ).toBe(true);
    // Wallet Standard and Solana wallets (Phantom, Solflare, Backpack)
    expect(isUserRejection(normalizeError(new Error('User rejected the request.')))).toBe(true);
    expect(isUserRejection(normalizeError(new Error('Approval Denied')))).toBe(true);
    expect(isUserRejection(normalizeError(new Error('The user declined the request')))).toBe(true);
  });

  it('takes no other failure for one', () => {
    expect(isUserRejection(normalizeError(new Error('Connector not found.')))).toBe(false);
    expect(isUserRejection(normalizeError(new Error('The wallet refused the chain')))).toBe(false);
    expect(isUserRejection(normalizeError({ code: -32603, message: 'Internal JSON-RPC error.' }))).toBe(false);
    expect(isUserRejection(undefined)).toBe(false);
    expect(isUserRejection(null)).toBe(false);
    // Nodes and bundlers reject too, in words close to those of wallets
    expect(isUserRejection(normalizeError({ code: -32003, message: 'Transaction rejected' }))).toBe(false);
    expect(isUserRejection(normalizeError({ code: -32500, message: 'request rejected: the account is gone' }))).toBe(
      false,
    );
  });

  it('recognizes WalletConnect v2, Safe, Ledger, string codes, shortMessage, and nested cause chains', () => {
    expect(isUserRejection(normalizeError({ code: 5000, message: 'WC error' }))).toBe(true);
    expect(isUserRejection(normalizeError(new Error('User disapproved requested chains')))).toBe(true);
    expect(isUserRejection(normalizeError(new Error('Request was rejected')))).toBe(true);
    expect(isUserRejection(normalizeError(new Error('Transaction was rejected')))).toBe(true);
    expect(isUserRejection(normalizeError({ code: 27013, message: 'Ledger error' }))).toBe(true);
    expect(isUserRejection(normalizeError(new Error('Condition of use not satisfied (denied by the user)')))).toBe(
      true,
    );
    expect(isUserRejection(normalizeError(new Error('Transaction rejected by user')))).toBe(true);
    expect(isUserRejection(normalizeError({ code: '4001', message: 'rejected' }))).toBe(true);
    expect(
      isUserRejection(
        normalizeError(
          new Error('Outer', {
            cause: new Error('SwitchChainError', {
              cause: new UserRejectedRequestError(new Error('denied')),
            }),
          }),
        ),
      ),
    ).toBe(true);
    expect(isUserRejection({ code: 4001 })).toBe(true);
    expect(isUserRejection({ message: 'generic', shortMessage: 'User rejected the request.' })).toBe(true);

    // Cyclic cause chain must not hang
    const cyclic: Record<string, unknown> = { message: 'Network error' };
    cyclic.cause = cyclic;
    expect(isUserRejection(cyclic)).toBe(false);
  });
});

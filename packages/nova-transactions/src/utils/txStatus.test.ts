import { Transaction, TransactionStatus, TransactionTracker } from '@tuwaio/pulsar-core';
import { describe, expect, it } from 'vitest';

import { defaultLabels } from '../i18n/en';
import { ukrainianLabels } from '../i18n/ua';
import {
  confirmationsText,
  hasConfirmations,
  mightHaveLanded,
  progressOf,
  statusLabelOf,
  toneOf,
  txDescriptionSource,
  txTitleSource,
  walletPartOf,
} from './txStatus';

const tx = (fields: Record<string, unknown>) => fields as unknown as Transaction;

describe('toneOf', () => {
  it('is pending while tracked, whatever the status says', () => {
    expect(toneOf(tx({ pending: true, status: TransactionStatus.Success }))).toBe('pending');
  });

  it('tells a result by its status', () => {
    expect(toneOf(tx({ pending: false, status: TransactionStatus.Success }))).toBe('success');
    expect(toneOf(tx({ pending: false, status: TransactionStatus.Failed }))).toBe('error');
  });

  it('does not paint a replaced transaction red: its money may have moved under the new hash', () => {
    expect(toneOf(tx({ pending: false, status: TransactionStatus.Replaced }))).toBe('neutral');
  });
});

describe('progressOf', () => {
  it('counts confirmations out of those required', () => {
    expect(progressOf(tx({ confirmations: 1, requiredConfirmations: 3 }))).toBeCloseTo(1 / 3);
    expect(progressOf(tx({ confirmations: '2', requiredConfirmations: 4 }))).toBe(0.5);
  });

  it('says nothing when there is nothing to count: no fake progress by the clock', () => {
    expect(progressOf(tx({}))).toBeUndefined();
    expect(progressOf(tx({ confirmations: 1, requiredConfirmations: 1 }))).toBeUndefined();
    expect(progressOf(tx({ confirmations: 0, requiredConfirmations: 3 }))).toBeUndefined();
  });

  it('follows the commitment stages on Solana', () => {
    expect(progressOf(tx({ confirmationStatus: 'confirmed' }))).toBeCloseTo(2 / 3);
    expect(progressOf(tx({ confirmationStatus: 'finalized' }))).toBe(1);
  });
});

describe('statusLabelOf', () => {
  const { statuses } = defaultLabels;

  it('translates a result instead of showing the raw status', () => {
    expect(statusLabelOf(tx({ pending: false, status: TransactionStatus.Success }), statuses)).toBe(statuses.success);
    expect(statusLabelOf(tx({ pending: false, status: TransactionStatus.Failed }), statuses)).toBe(statuses.failed);
  });

  it('says what a replacement was', () => {
    const replaced = (replacedReason?: string) =>
      tx({ pending: false, status: TransactionStatus.Replaced, replacedReason });

    expect(statusLabelOf(replaced('repriced'), statuses)).toBe(statuses.spedUp);
    expect(statusLabelOf(replaced('cancelled'), statuses)).toBe(statuses.cancelled);
    expect(statusLabelOf(replaced(), statuses)).toBe(statuses.replaced);
  });

  it('shows the confirmed stage of Solana while it is still pending', () => {
    expect(statusLabelOf(tx({ pending: true, confirmationStatus: 'confirmed' }), statuses)).toBe(statuses.confirmed);
    expect(statusLabelOf(tx({ pending: true, confirmationStatus: 'finalized' }), statuses)).toBe(statuses.confirmed);
    expect(statusLabelOf(tx({ pending: true, confirmationStatus: 'processed' }), statuses)).toBe(statuses.pending);
  });
});

describe('mightHaveLanded', () => {
  const failed = (fields: Record<string, unknown>) =>
    tx({ status: TransactionStatus.Failed, error: 'gave up', ...fields });

  it('a revert on the standard tracker has no error: Retry stays', () => {
    expect(mightHaveLanded(tx({ status: TransactionStatus.Failed, tracker: TransactionTracker.Ethereum }))).toBe(false);
  });

  it.each([TransactionTracker.Ethereum, TransactionTracker.Safe, 'gelato' as TransactionTracker])(
    'an error of the %s tracker says nothing about the chain: no Retry, it could send a second time',
    (tracker) => {
      expect(mightHaveLanded(failed({ tracker }))).toBe(true);
    },
  );

  it('on Solana what had a commitment has landed', () => {
    expect(mightHaveLanded(failed({ tracker: TransactionTracker.Solana, confirmationStatus: 'confirmed' }))).toBe(true);
    expect(mightHaveLanded(failed({ tracker: TransactionTracker.Solana }))).toBe(false);
  });

  it.each([
    TransactionTracker.Ethereum,
    TransactionTracker.EIP5792,
    TransactionTracker.ERC4337,
    TransactionTracker.Safe,
    TransactionTracker.Solana,
  ])('takes the word of Pulsar for it on the %s tracker, with an error or without one', (tracker) => {
    expect(mightHaveLanded(failed({ tracker, mightHaveLanded: true }))).toBe(true);
    expect(mightHaveLanded(tx({ status: TransactionStatus.Failed, tracker, mightHaveLanded: true }))).toBe(true);
  });

  it('a batch or a UserOperation that surely did nothing keeps its Retry', () => {
    expect(mightHaveLanded(failed({ tracker: TransactionTracker.EIP5792 }))).toBe(false);
    expect(mightHaveLanded(failed({ tracker: TransactionTracker.ERC4337 }))).toBe(false);
    // As the store of Pulsar leaves the field once it has cleared it
    expect(mightHaveLanded(failed({ tracker: TransactionTracker.EIP5792, mightHaveLanded: undefined }))).toBe(false);
  });

  it('nothing else counts', () => {
    expect(mightHaveLanded(undefined)).toBe(false);
    expect(mightHaveLanded(tx({ status: TransactionStatus.Success, mightHaveLanded: true }))).toBe(false);
    expect(mightHaveLanded(tx({ status: TransactionStatus.Success, error: 'x' }))).toBe(false);
  });
});

describe('hasConfirmations', () => {
  it('shows a count, and the MAX of a finalized Solana transaction', () => {
    expect(hasConfirmations(3)).toBe(true);
    expect(hasConfirmations('2')).toBe(true);
    expect(hasConfirmations('MAX')).toBe(true);
    // A toast of a paid invoice had a badge "MAX": a finalized Solana transaction says what it is
    expect(confirmationsText('MAX', defaultLabels.statuses)).toBe('Finalized');
    expect(confirmationsText(3, defaultLabels.statuses)).toBe('3');
    expect(confirmationsText('12', defaultLabels.statuses)).toBe('12');
  });

  it('hides nothing to show: a 0 would be rendered next to the status', () => {
    expect(hasConfirmations(0)).toBe(false);
    expect(hasConfirmations(null)).toBe(false);
    expect(hasConfirmations(undefined)).toBe(false);
  });
});

describe('walletPartOf', () => {
  it('takes the wallet out of a connector type: a record holds evm:metamask, and the row would read Evm:metamask', () => {
    expect(walletPartOf('evm:metamask')).toBe('metamask');
    expect(walletPartOf('solana:phantom')).toBe('phantom');
  });

  it('keeps a value without an adapter, and nothing stays nothing', () => {
    expect(walletPartOf('injected')).toBe('injected');
    expect(walletPartOf(undefined)).toBeUndefined();
  });
});

describe('a transaction with no title or description', () => {
  const labels = defaultLabels.transaction;

  it('shows the default title of the labels, in the language of the app', () => {
    expect(txTitleSource({}, labels)).toBe('Transaction');
    expect(txTitleSource({ title: '' }, labels)).toBe('Transaction');
    expect(txTitleSource({ title: 'Swap' }, labels)).toBe('Swap');
    const byStatus = ['Swapping', 'Swapped', 'Failed', 'Replaced'];
    expect(txTitleSource({ title: byStatus }, labels)).toBe(byStatus);
    expect(txTitleSource({}, ukrainianLabels.transaction)).toBe('Транзакція');
    // The type in brackets says what kind of transaction it is
    expect(txTitleSource({ type: 'increment' }, ukrainianLabels.transaction)).toBe('Транзакція (increment)');
    expect(txTitleSource({ type: 'increment', title: 'Swap' }, labels)).toBe('Swap');
  });

  // In the order `statusText` reads: pending, success, failed, replaced
  it('describes its status in the toast', () => {
    expect(txDescriptionSource({}, labels)).toEqual([
      'Waiting for the network to confirm it.',
      'Confirmed by the network.',
      'It did not go through.',
      'Another transaction took its place.',
    ]);
    expect(txDescriptionSource({ description: 'Paid' }, labels)).toBe('Paid');
  });
});

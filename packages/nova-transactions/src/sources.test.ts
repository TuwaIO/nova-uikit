import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { membersOf, namesOf, unknownThemeVariables } from '../../nova-core/src/testing/sources';

const src = path.resolve(__dirname);
const labels = () => membersOf(src, /^NovaTransactionsLabels$/).filter(({ isGroup }) => !isGroup);

describe('what the types promise', { timeout: 60_000 }, () => {
  it('has no option that nothing applies', () => {
    expect(namesOf(membersOf(src, /Customization$/).filter(({ isRead }) => !isRead))).toEqual([]);
  });

  it('has no prop that nothing reads and nothing gives', () => {
    expect(
      namesOf(
        membersOf(src, /Props$/).filter(
          ({ name, isRead, isGiven, isHandedOn }) => name.split('.').length === 2 && !isRead && !isGiven && !isHandedOn,
        ),
        // `react-toastify` gives it to the content of every toast
        ['ToastTransactionProps.closeToast', 'ToastValidationErrorProps.closeToast'],
      ),
    ).toEqual([]);
  });

  it('has no label that nothing shows', () => {
    expect(
      namesOf(
        labels().filter(({ isRead }) => !isRead),
        // `TransactionKey` reads them by the name of the tracker
        ['safe', 'erc4337', 'solana'].map((tracker) => `NovaTransactionsLabels.hashLabels.${tracker}`),
      ),
    ).toEqual([]);
  });

  // An app that gives a whole section stops compiling when a key comes or goes: a new key is optional
  it('asks for the labels of version 1.0', () => {
    expect(labels().filter(({ isOptional }) => !isOptional)).toHaveLength(107);
  });
});

describe('the theme', { timeout: 60_000 }, () => {
  it('has every variable that the components read', () => {
    expect(unknownThemeVariables(src)).toEqual([]);
  });
});

import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { membersOf, namesOf, unknownThemeVariables } from '../../nova-core/src/testing/sources';

const src = path.resolve(__dirname);
const labels = () => membersOf(src, /^NovaConnectLabels$/);

describe('what the types promise', { timeout: 60_000 }, () => {
  it('has no option that nothing applies', () => {
    expect(
      namesOf(
        membersOf(src, /Customization$/).filter(({ isRead }) => !isRead),
        [
          // A copy of the type of `@tuwaio/nova-transactions`, whose `TransactionsHistory` takes it whole
          'LocalTransactionsHistoryCustomization.title',
          'LocalTransactionsHistoryCustomization.detailsCustomization',
          'LocalTransactionsHistoryCustomization.classNames',
          // The header of the dialog takes the object whole
          'ChainSelectorCustomization.dialogHeader.closeButton.props',
          'ChainSelectorCustomization.dialogHeader.closeButton.className',
          'ChainSelectorCustomization.dialogHeader.closeButton.iconClassName',
        ],
      ),
    ).toEqual([]);
  });

  it('has no prop that nothing reads and nothing gives', () => {
    expect(
      namesOf(membersOf(src, /Props$/).filter((prop) => !prop.isRead && !prop.isGiven && !prop.isHandedOn)),
    ).toEqual([]);
  });

  it('has no label that nothing shows', () => {
    // Some parts read the labels as a `Record<string, string>`
    expect(namesOf(labels().filter(({ isRead, isNamed }) => !isRead && !isNamed))).toEqual([]);
  });

  // An app with a full set of its own stops compiling when a key comes or goes: a new key is optional
  it('asks for the labels of version 1.0', () => {
    expect(labels().filter(({ isOptional }) => !isOptional)).toHaveLength(193);
  });
});

describe('the theme', { timeout: 60_000 }, () => {
  it('has every variable that the components read', () => {
    expect(unknownThemeVariables(src)).toEqual([]);
  });
});

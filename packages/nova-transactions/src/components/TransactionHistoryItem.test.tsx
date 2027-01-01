import { OrbitAdapter } from '@tuwaio/orbit-core';
import { EvmTransaction, TransactionStatus, TransactionTracker, TxAdapter } from '@tuwaio/pulsar-core';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { defaultLabels } from '../i18n/en';

vi.mock('../providers/NovaTransactionsLabelsProvider', () => ({ useLabels: () => defaultLabels }));

import { TransactionHistoryItem } from './TransactionHistoryItem';
import { TransactionKey } from './TransactionKey';

function findElements(node: ReactNode, match: (el: ReactElement) => boolean, out: ReactElement[] = []): ReactElement[] {
  if (Array.isArray(node)) {
    for (const child of node) findElements(child, match, out);
  } else if (isValidElement(node)) {
    if (match(node)) out.push(node);
    const props = node.props as Record<string, unknown>;
    if (props.children !== undefined) findElements(props.children as ReactNode, match, out);
  }
  return out;
}

const tx = {
  txKey: '0xabc',
  adapter: OrbitAdapter.EVM,
  tracker: TransactionTracker.Ethereum,
  chainId: 1,
  from: '0x1234567890123456789012345678901234567890',
  pending: false,
  status: TransactionStatus.Success,
  type: 'SWAP',
  connectorType: 'evm:metamask',
  localTimestamp: 1,
} as unknown as EvmTransaction;

const adapter = { key: OrbitAdapter.EVM } as unknown as TxAdapter<EvmTransaction>;

describe('TransactionHistoryItem accessibility', () => {
  it('renders a native button for selecting details without nesting TransactionKey inside it', () => {
    const onSelectTx = vi.fn();
    const tree = TransactionHistoryItem({ tx, adapter, onSelectTx, canViewDetails: true });
    expect(isValidElement(tree)).toBe(true);

    // Root container must not rely on a clickable div
    expect((tree.props as Record<string, unknown>).onClick).toBeUndefined();

    const buttons = findElements(tree, (el) => el.type === 'button');
    expect(buttons).toHaveLength(1);
    const [selectBtn] = buttons;
    expect((selectBtn.props as Record<string, unknown>).type).toBe('button');

    // TransactionKey (which contains copy buttons and explorer links) must not be nested inside the row button
    expect(findElements(selectBtn, (el) => el.type === TransactionKey)).toHaveLength(0);
    expect(findElements(tree, (el) => el.type === TransactionKey)).toHaveLength(1);

    (selectBtn.props as { onClick: () => void }).onClick();
    expect(onSelectTx).toHaveBeenCalledTimes(1);
  });

  it('does not render an interactive row button when details cannot be viewed', () => {
    const tree = TransactionHistoryItem({ tx, adapter, onSelectTx: vi.fn(), canViewDetails: false });
    expect(findElements(tree, (el) => el.type === 'button')).toHaveLength(0);
  });
});

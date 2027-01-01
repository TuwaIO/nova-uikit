import { OrbitAdapter } from '@tuwaio/orbit-core';
import {
  EvmTransaction,
  SolanaTransaction,
  Transaction,
  TransactionStatus,
  TransactionTracker,
  TxAdapter,
} from '@tuwaio/pulsar-core';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { defaultLabels } from '../i18n/en';

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useMemo: (fn: () => unknown) => fn(),
  useEffect: () => {},
  useState: (initial: () => unknown) => [initial(), () => {}],
}));

vi.mock('../providers/NovaTransactionsLabelsProvider', () => ({ useLabels: () => defaultLabels }));
vi.mock('../providers/NovaTransactionsErrorContext', () => ({
  useNovaTransactionsError: () => ({ showPreSubmitErrorToast: () => undefined }),
}));

import { TransactionDetails, TransactionDetailsProps } from './TransactionDetails';

/** Whether a string that contains `text` is anywhere in the element tree (children and props). */
function containsText(node: ReactNode | unknown, text: string): boolean {
  if (typeof node === 'string') return node.includes(text);
  if (Array.isArray(node)) return node.some((child) => containsText(child, text));
  if (isValidElement(node))
    return Object.values(node.props as Record<string, unknown>).some((v) => containsText(v, text));
  return false;
}

/** The props the tests read from the found elements. */
type ElementProps = { onClick?: () => void; onBack?: () => void; href?: string; label?: string };

/** The strings of the element tree (children and props) in document order. */
function textsInOrder(node: ReactNode | unknown): string[] {
  if (typeof node === 'string') return [node];
  if (Array.isArray(node)) return node.flatMap(textsInOrder);
  if (isValidElement(node)) return Object.values(node.props as Record<string, unknown>).flatMap(textsInOrder);
  return [];
}

/** How many strings equal to `text` are in the element tree (children and props). */
function countText(node: ReactNode | unknown, text: string): number {
  if (typeof node === 'string') return node === text ? 1 : 0;
  if (Array.isArray(node)) return node.reduce((sum: number, child) => sum + countText(child, text), 0);
  if (isValidElement(node))
    return Object.values(node.props as Record<string, unknown>).reduce(
      (sum: number, value) => sum + countText(value, text),
      0,
    );
  return 0;
}

/** Finds the first element (at any depth of element props) whose props match. */
function findElement(
  node: ReactNode | unknown,
  match: (props: Record<string, unknown>) => boolean,
): ReactElement<ElementProps> | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElement(child, match);
      if (found) return found;
    }
    return undefined;
  }
  if (!isValidElement(node)) return undefined;
  const props = node.props as Record<string, unknown>;
  if (match(props)) return node as ReactElement<ElementProps>;
  for (const value of Object.values(props)) {
    const found = findElement(value, match);
    if (found) return found;
  }
  return undefined;
}

const byLabel = (label: string) => (props: Record<string, unknown>) => props['aria-label'] === label;
/** The header parts (`HeaderContent`, not rendered by this shallow test) with this back button label. */
const byBackLabel = (label: string) => (props: Record<string, unknown>) => props.backLabel === label;
const byText = (text: string) => (props: Record<string, unknown>) =>
  typeof props.onClick === 'function' || typeof props.href === 'string' ? containsText(props.children, text) : false;

const evmTx = {
  txKey: '0x8f3c2d00000000000000000000000000000000000000000000000000007b10a91e',
  hash: '0x8f3c2d00000000000000000000000000000000000000000000000000007b10a91e',
  adapter: OrbitAdapter.EVM,
  tracker: TransactionTracker.Ethereum,
  chainId: 84532,
  from: '0x9c1E000000000000000000000000000000004F02',
  to: '0x5A3f00000000000000000000000000000000E1c9',
  pending: false,
  status: TransactionStatus.Success,
  type: 'transfer',
  connectorType: 'evm:metamask',
  localTimestamp: 1_791_796_438,
  finishedTimestamp: 1_791_796_446,
} as unknown as EvmTransaction;

const solanaTx = {
  txKey: '5Kd9tR2w',
  adapter: OrbitAdapter.SOLANA,
  tracker: TransactionTracker.Solana,
  chainId: 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1',
  from: '7xKXgAsU',
  pending: false,
  status: TransactionStatus.Success,
  type: 'transfer',
  connectorType: 'solana:phantom',
  localTimestamp: 1_791_796_438,
  fee: 5000,
  slot: 412_118_903,
} as unknown as SolanaTransaction;

const explorerUrl = 'https://sepolia.basescan.org/tx/0x8f3c';

function renderDetails<T extends Transaction>(
  tx: T,
  props: Partial<TransactionDetailsProps<T>> = {},
  adapterFields: Record<string, unknown> = {},
) {
  const adapter = {
    key: tx.adapter,
    getExplorerTxUrl: () => explorerUrl,
    ...adapterFields,
  } as unknown as TxAdapter<T>;
  return TransactionDetails({ tx, onBack: vi.fn(), adapter, ...props });
}

describe('TransactionDetails', () => {
  it('does not show the RPC URL of the transaction, which may contain an API key', () => {
    const element = renderDetails({ ...evmTx, rpcUrl: 'https://rpc.example/v2/secret-api-key' } as EvmTransaction);

    expect(containsText(element, evmTx.txKey)).toBe(true);
    expect(containsText(element, 'secret-api-key')).toBe(false);
  });

  it('has one header with the back button, the title and, in a modal, the close button', () => {
    const onBack = vi.fn();
    const onClose = vi.fn();
    const element = renderDetails(evmTx, { onBack, onClose });

    findElement(element, byBackLabel(defaultLabels.transactionDetails.back))?.props.onBack?.();
    findElement(element, byLabel(defaultLabels.actions.close))?.props.onClick?.();
    expect(onBack).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
    expect(containsText(element, defaultLabels.transactionDetails.title)).toBe(true);

    expect(findElement(renderDetails(evmTx), byLabel(defaultLabels.actions.close))).toBeUndefined();
    const withoutHeader = renderDetails(evmTx, { hideHeader: true });
    expect(findElement(withoutHeader, byBackLabel(defaultLabels.transactionDetails.back))).toBeUndefined();
    expect(containsText(withoutHeader, defaultLabels.transactionDetails.title)).toBe(false);
  });

  it('links a finished transaction to the explorer and offers no speed-up', () => {
    const element = renderDetails(evmTx, {}, { speedUpTxAction: vi.fn(), cancelTxAction: vi.fn() });

    expect(findElement(element, byText(defaultLabels.actions.viewOnExplorer))?.props.href).toBe(explorerUrl);
    expect(findElement(element, byText(defaultLabels.actions.speedUp))).toBeUndefined();
  });

  it('offers speed-up and cancel for a pending transaction sent with MetaMask, as the tracking modal does', async () => {
    const speedUpTxAction = vi.fn();
    const cancelTxAction = vi.fn();
    const pendingTx = {
      ...evmTx,
      pending: true,
      status: undefined,
      finishedTimestamp: undefined,
      nonce: 7,
      to: '0x0000000000000000000000000000000000000002',
      maxFeePerGas: '1000',
      maxPriorityFeePerGas: '100',
    } as EvmTransaction;
    const wallet = { connectedWalletAddress: pendingTx.from };
    const element = renderDetails(pendingTx, wallet, { speedUpTxAction, cancelTxAction });

    findElement(element, byText(defaultLabels.actions.speedUp))?.props.onClick?.();
    // One at a time: the wallet has to answer the first
    await new Promise((resolve) => setTimeout(resolve, 0));
    findElement(element, byText(defaultLabels.actions.cancel))?.props.onClick?.();
    expect(speedUpTxAction).toHaveBeenCalledWith(pendingTx);
    expect(cancelTxAction).toHaveBeenCalledWith(pendingTx);
    expect(findElement(element, byText(defaultLabels.actions.viewOnExplorer))).toBeUndefined();

    const walletConnect = renderDetails({ ...pendingTx, connectorType: 'evm:walletConnect' }, wallet, {
      speedUpTxAction,
      cancelTxAction,
    });
    expect(findElement(walletConnect, byText(defaultLabels.actions.speedUp))).toBeUndefined();

    // From another account the same transfer would go out a second time
    const anotherAccount = renderDetails(
      pendingTx,
      { connectedWalletAddress: '0xother' },
      { speedUpTxAction, cancelTxAction },
    );
    expect(findElement(anotherAccount, byText(defaultLabels.actions.speedUp))).toBeUndefined();
  });

  it('shows the TX key only when it differs from the hash (Safe)', () => {
    expect(containsText(renderDetails(evmTx), defaultLabels.transactionDetails.txKey)).toBe(false);

    const safeTx = { ...evmTx, txKey: '0xsafe', tracker: TransactionTracker.Safe } as EvmTransaction;
    const element = renderDetails(safeTx);
    expect(containsText(element, defaultLabels.transactionDetails.txKey)).toBe(true);
    expect(containsText(element, '0xsafe')).toBe(true);
  });

  // Every copy button of the details was named "Copy address": the hash, the key and the JSON of the payload too
  it('names each copy button by what it copies', () => {
    const safeTx = { ...evmTx, txKey: '0xsafe', tracker: TransactionTracker.Safe } as EvmTransaction;
    const element = renderDetails(safeTx);
    const fieldOf = (label: string) => findElement(element, (props) => props.label === label);
    const FIELDS = defaultLabels.transactionDetails;
    expect(fieldOf(FIELDS.hash)?.props).toMatchObject({ copyLabel: 'Copy hash' });
    expect(fieldOf(FIELDS.from)?.props).toMatchObject({ copyLabel: 'Copy address' });
    expect(fieldOf(FIELDS.to)?.props).toMatchObject({ copyLabel: 'Copy address' });
    expect(fieldOf(FIELDS.txKey)?.props).toMatchObject({ copyLabel: 'Copy key' });
  });

  it('shows the confirmations a transaction has, and no row without any', () => {
    const pending = { ...evmTx, pending: true, status: undefined, confirmations: 1, requiredConfirmations: 3 };
    expect(containsText(renderDetails(pending as EvmTransaction), '1 / 3')).toBe(true);

    const finished = { ...evmTx, confirmations: 'MAX' } as unknown as EvmTransaction;
    expect(containsText(renderDetails(finished), defaultLabels.transactionDetails.confirmations)).toBe(true);
    // "MAX" is the word of a Solana node for a finalized transaction, not for a person
    expect(containsText(renderDetails(finished), 'MAX')).toBe(false);
    expect(containsText(renderDetails(finished), defaultLabels.statuses.finalized)).toBe(true);

    const none = { ...evmTx, confirmations: 0 } as EvmTransaction;
    expect(containsText(renderDetails(none), defaultLabels.transactionDetails.confirmations)).toBe(false);
  });

  it('shows the fees of EVM transactions in gwei and of Solana transactions in SOL', () => {
    const evmElement = renderDetails({
      ...evmTx,
      nonce: 12,
      maxFeePerGas: '1200000000',
      maxPriorityFeePerGas: '100000000',
      value: '0',
    } as EvmTransaction);
    expect(containsText(evmElement, defaultLabels.transactionDetails.evmTitle)).toBe(true);
    expect(containsText(evmElement, '1.2 gwei')).toBe(true);
    expect(containsText(evmElement, '0.1 gwei')).toBe(true);

    const solanaElement = renderDetails(solanaTx);
    expect(containsText(solanaElement, defaultLabels.transactionDetails.solanaTitle)).toBe(true);
    expect(containsText(solanaElement, '0.000005 SOL')).toBe(true);
  });

  it('shows the title and description of the status and the error in the context card', () => {
    const failedTx = {
      ...evmTx,
      status: TransactionStatus.Failed,
      title: ['Paying order #1042', 'Paid order #1042', 'Order #1042 not paid', 'Payment replaced'],
      description: 'Starfield hoodie',
      error: { message: 'execution reverted' },
    } as unknown as EvmTransaction;
    const element = renderDetails(failedTx);

    expect(containsText(element, defaultLabels.transactionDetails.contextTitle)).toBe(true);
    expect(containsText(element, 'Order #1042 not paid')).toBe(true);
    expect(containsText(element, 'Paying order #1042')).toBe(false);
    expect(containsText(element, 'Starfield hoodie')).toBe(true);
    expect(
      findElement(element, (props) => props.label === defaultLabels.transactionDetails.errorContext),
    ).toBeDefined();
  });

  it('leaves out the cards without data', () => {
    const element = renderDetails(evmTx);

    expect(containsText(element, defaultLabels.transactionDetails.metadata)).toBe(true);
    expect(containsText(element, defaultLabels.transactionDetails.evmTitle)).toBe(false);
    expect(containsText(element, defaultLabels.transactionDetails.contextTitle)).toBe(false);
  });
  it('shows the sync status once, in the status row', () => {
    const pendingSync = renderDetails({ ...evmTx, syncStatus: 'pending-sync' } as EvmTransaction);
    expect(countText(pendingSync, defaultLabels.transactionDetails.syncStatus.pending)).toBe(1);

    const synced = renderDetails({ ...evmTx, syncStatus: 'synced' } as EvmTransaction);
    expect(countText(synced, defaultLabels.transactionDetails.syncStatus.synced)).toBe(1);
  });
  it('shows Context & Payload right after Metadata, above the execution data', () => {
    const texts = textsInOrder(
      renderDetails({ ...evmTx, nonce: 12, title: 'Pay order #1042', payload: { orderId: '1042' } } as EvmTransaction),
    );
    const metadata = texts.indexOf(defaultLabels.transactionDetails.metadata);
    const context = texts.indexOf(defaultLabels.transactionDetails.contextTitle);
    const execution = texts.indexOf(defaultLabels.transactionDetails.evmTitle);

    expect(metadata).toBeGreaterThanOrEqual(0);
    expect(context).toBeGreaterThan(metadata);
    expect(execution).toBeGreaterThan(context);
  });
});

describe('TransactionDetails of a replaced transaction', () => {
  const OLD = '0x1111111111111111111111111111111111111111111111111111111111111111';
  const NEW = '0x2222222222222222222222222222222222222222222222222222222222222222';
  const evmTx = (fields: Partial<EvmTransaction>) =>
    ({
      txKey: OLD,
      hash: OLD,
      adapter: OrbitAdapter.EVM,
      tracker: TransactionTracker.Ethereum,
      chainId: 1,
      from: '0x1234567890123456789012345678901234567890',
      pending: false,
      type: 'TRANSFER',
      connectorType: 'evm:metamask',
      localTimestamp: 1,
      ...fields,
    }) as EvmTransaction;
  const adapter = {
    key: OrbitAdapter.EVM,
    getExplorerTxUrl: (tx: EvmTransaction) => `https://scan/tx/${tx.replacedTxHash || tx.hash}`,
  } as unknown as TxAdapter<EvmTransaction>;
  const render = (tx: EvmTransaction, extra: Record<string, unknown> = {}) =>
    TransactionDetails({ tx, adapter, onBack: () => {}, ...extra });

  it('links the hash shown to that hash, and the replacing hash to its own', () => {
    const tree = render(evmTx({ status: TransactionStatus.Replaced, replacedTxHash: NEW }));

    expect(containsText(tree, `https://scan/tx/${OLD}`)).toBe(true);
    expect(containsText(tree, `https://scan/tx/${NEW}`)).toBe(true);
  });

  it('the record that goes on names the one it replaced, with a link', () => {
    const tree = render(evmTx({ txKey: NEW, hash: NEW, pending: true, replaces: OLD }));

    expect(containsText(tree, defaultLabels.transactionDetails.replaces)).toBe(true);
    expect(containsText(tree, `https://scan/tx/${OLD}`)).toBe(true);
  });

  const longPending = () => evmTx({ pending: true, localTimestamp: Math.floor(Date.now() / 1000) - 11 * 60 });

  it('offers to stop tracking a transaction pending for a long time', () => {
    const tree = render(longPending(), { onStopTracking: () => {} });

    expect(containsText(tree, defaultLabels.actions.stopTracking)).toBe(true);
    expect(containsText(tree, defaultLabels.transactionDetails.stopTrackingHint)).toBe(true);
  });

  it('does not offer it on a recent one: a slow transaction should simply be waited for', () => {
    const tree = render(evmTx({ pending: true, localTimestamp: Math.floor(Date.now() / 1000) - 60 }), {
      onStopTracking: () => {},
    });

    expect(containsText(tree, defaultLabels.actions.stopTracking)).toBe(false);
  });

  it('does not offer it on a finished one, or without the action', () => {
    expect(
      containsText(
        render(evmTx({ status: TransactionStatus.Success }), { onStopTracking: () => {} }),
        defaultLabels.actions.stopTracking,
      ),
    ).toBe(false);
    expect(containsText(render(longPending()), defaultLabels.actions.stopTracking)).toBe(false);
  });
});

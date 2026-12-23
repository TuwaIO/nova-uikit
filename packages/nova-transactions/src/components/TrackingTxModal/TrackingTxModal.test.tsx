import { OrbitAdapter } from '@tuwaio/orbit-core';
import {
  EvmTransaction,
  InitialTransaction,
  Transaction,
  TransactionStatus,
  TransactionTracker,
  TxAdapter,
} from '@tuwaio/pulsar-core';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { defaultLabels } from '../../i18n/en';

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useRef: (initial: unknown) => ({ current: initial }),
  useState: (initial: unknown) => [typeof initial === 'function' ? (initial as () => unknown)() : initial, () => {}],
}));

const { showPreSubmitErrorToast } = vi.hoisted(() => ({ showPreSubmitErrorToast: vi.fn() }));

vi.mock('../../providers/NovaTransactionsLabelsProvider', () => ({ useLabels: () => defaultLabels }));
vi.mock('../../providers/NovaTransactionsErrorContext', () => ({
  useNovaTransactionsError: () => ({ showPreSubmitErrorToast }),
}));

import { TrackingTxModal } from './TrackingTxModal';

/** Finds the first element props (at any depth of element props) that have a function `onRetry`. */
function findRetryHandler(node: ReactNode): (() => void) | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findRetryHandler(child);
      if (found) return found;
    }
    return undefined;
  }
  if (!isValidElement(node)) return undefined;
  const props = node.props as Record<string, unknown>;
  if (typeof props.onRetry === 'function') return props.onRetry as () => void;
  for (const value of Object.values(props)) {
    const found = findRetryHandler(value as ReactNode);
    if (found) return found;
  }
  return undefined;
}

/** Finds the first element (at any depth of element props) whose props match. */
function findElement(node: ReactNode, match: (props: Record<string, unknown>) => boolean): ReactElement | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElement(child, match);
      if (found) return found;
    }
    return undefined;
  }
  if (!isValidElement(node)) return undefined;
  const props = node.props as Record<string, unknown>;
  if (match(props)) return node;
  for (const value of Object.values(props)) {
    const found = findElement(value as ReactNode, match);
    if (found) return found;
  }
  return undefined;
}

const pendingTx = {
  txKey: '0xdef',
  adapter: OrbitAdapter.EVM,
  tracker: TransactionTracker.Ethereum,
  chainId: 1,
  from: '0x1234567890123456789012345678901234567890',
  pending: true,
  type: 'TRANSFER',
  connectorType: 'evm:metamask',
  localTimestamp: 1,
  isTrackedModalOpen: true,
} as unknown as EvmTransaction;

describe('TrackingTxModal', () => {
  it('applies motionProps to the content and keeps the default classes of the dialog panel', () => {
    const element = TrackingTxModal({
      adapter: { key: OrbitAdapter.EVM } as unknown as TxAdapter<Transaction>,
      transactionsPool: { '0xdef': pendingTx },
      initialTx: {
        adapter: OrbitAdapter.EVM,
        lastTxKey: '0xdef',
        withTrackedModal: true,
      } as unknown as InitialTransaction,
      executeTxAction: vi.fn(),
      onClose: vi.fn(),
      onOpenAllTransactions: vi.fn(),
      customization: {
        modalProps: { className: 'custom-panel' },
        motionProps: { initial: { opacity: 0 }, animate: { opacity: 1 } },
      },
    });

    const content = findElement(element, (props) => props.initial !== undefined);
    expect(content?.props).toMatchObject({ initial: { opacity: 0 }, animate: { opacity: 1 } });

    const panel = findElement(
      element,
      (props) => typeof props.className === 'string' && props.className.includes('custom-panel'),
    );
    expect(panel?.props).toMatchObject({ className: expect.stringContaining('novatx:w-full') });
  });

  it('retries a failed EVM transaction without an RPC URL', () => {
    const retryTxAction = vi.fn();
    const adapter = { key: OrbitAdapter.EVM, retryTxAction } as unknown as TxAdapter<EvmTransaction>;
    const actionFunction = vi.fn();
    const executeTxAction = vi.fn();
    const failedTx = {
      txKey: '0xabc',
      adapter: OrbitAdapter.EVM,
      tracker: TransactionTracker.Ethereum,
      chainId: 1,
      from: '0x1234567890123456789012345678901234567890',
      pending: false,
      isError: true,
      status: TransactionStatus.Failed,
      type: 'TRANSFER',
      connectorType: 'evm:metamask',
      localTimestamp: 1,
      isTrackedModalOpen: true,
    } as unknown as EvmTransaction;
    const initialTx = {
      adapter: OrbitAdapter.EVM,
      type: 'TRANSFER',
      desiredChainID: 1,
      actionFunction,
      lastTxKey: '0xabc',
      localTimestamp: 1,
      withTrackedModal: true,
      tracker: TransactionTracker.ERC4337,
      requiredConfirmations: 3,
      bundlerUrl: 'https://bundler.example',
      pimlicoApiKey: 'key',
    } as unknown as InitialTransaction;

    const element = TrackingTxModal({
      adapter,
      initialTx,
      executeTxAction,
      transactionsPool: { '0xabc': failedTx },
      connectedWalletAddress: failedTx.from,
      onClose: vi.fn(),
      onOpenAllTransactions: vi.fn(),
    });
    const onRetry = findRetryHandler(element);

    expect(onRetry).toBeDefined();
    expect(() => onRetry!()).not.toThrow();
    expect(retryTxAction).toHaveBeenCalledWith(
      expect.objectContaining({
        txKey: '0xabc',
        executeTxAction,
        // Without these a retried UserOperation went through the wrong tracker and lost its bundler
        tx: expect.objectContaining({
          desiredChainID: 1,
          actionFunction,
          tracker: TransactionTracker.ERC4337,
          requiredConfirmations: 3,
          bundlerUrl: 'https://bundler.example',
          pimlicoApiKey: 'key',
        }),
      }),
    );
  });

  const retryThatFails = (error: unknown) => {
    const adapter = {
      key: OrbitAdapter.EVM,
      retryTxAction: vi.fn().mockRejectedValue(error),
    } as unknown as TxAdapter<EvmTransaction>;
    const failedTx = {
      txKey: '0xabc',
      adapter: OrbitAdapter.EVM,
      tracker: TransactionTracker.Ethereum,
      chainId: 1,
      from: '0x1234567890123456789012345678901234567890',
      pending: false,
      isError: true,
      status: TransactionStatus.Failed,
      type: 'TRANSFER',
      connectorType: 'evm:metamask',
      localTimestamp: 1,
      isTrackedModalOpen: true,
    } as unknown as EvmTransaction;
    const initialTx = {
      adapter: OrbitAdapter.EVM,
      type: 'TRANSFER',
      desiredChainID: 1,
      actionFunction: vi.fn(),
      lastTxKey: '0xabc',
      localTimestamp: 1,
      withTrackedModal: true,
    } as unknown as InitialTransaction;
    return findRetryHandler(
      TrackingTxModal({
        adapter,
        initialTx,
        executeTxAction: vi.fn(),
        transactionsPool: { '0xabc': failedTx },
        connectedWalletAddress: failedTx.from,
        onClose: vi.fn(),
        onOpenAllTransactions: vi.fn(),
      }),
    )!;
  };

  // An unhandled rejection, and on Solana the person saw nothing when the wallet was no longer connected
  it('tells what stopped a Retry', async () => {
    showPreSubmitErrorToast.mockClear();
    const error = new Error('Retry failed: A wallet must be connected.');

    retryThatFails(error)();
    await vi.waitFor(() => expect(showPreSubmitErrorToast).toHaveBeenCalledWith(error));
  });

  it('says nothing when the person rejected the Retry in the wallet', async () => {
    showPreSubmitErrorToast.mockClear();

    retryThatFails(Object.assign(new Error('rejected'), { code: 4001 }))();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(showPreSubmitErrorToast).not.toHaveBeenCalled();
  });
});

describe('TrackingTxModal actions', () => {
  const WALLET = '0x1234567890123456789012345678901234567890';
  const OLD = '0xold';
  const base = {
    txKey: OLD,
    adapter: OrbitAdapter.EVM,
    tracker: TransactionTracker.Ethereum,
    chainId: 1,
    from: WALLET,
    to: '0x0000000000000000000000000000000000000002',
    type: 'SWAP',
    connectorType: 'evm:metamask',
    localTimestamp: 1,
    isTrackedModalOpen: true,
  };
  const adapter = {
    key: OrbitAdapter.EVM,
    speedUpTxAction: vi.fn(),
    cancelTxAction: vi.fn(),
    retryTxAction: vi.fn(),
    getExplorerUrl: () => undefined,
  } as unknown as TxAdapter<EvmTransaction>;
  const initialTx = {
    lastTxKey: OLD,
    withTrackedModal: true,
    actionFunction: async () => OLD,
    adapter: OrbitAdapter.EVM,
    desiredChainID: 1,
    type: 'SWAP',
    localTimestamp: 1,
    isInitializing: false,
  } as unknown as InitialTransaction;
  const render = (tx: Partial<EvmTransaction>, connectedWalletAddress = WALLET) =>
    TrackingTxModal({
      adapter,
      initialTx,
      connectedWalletAddress,
      transactionsPool: { [OLD]: { ...base, ...tx } } as never,
      executeTxAction: vi.fn(),
      onClose: vi.fn(),
      onOpenAllTransactions: vi.fn(),
    });
  const footerProps = (tree: ReactNode) =>
    (findElement(tree, (props) => 'canReplace' in props) as ReactElement<Record<string, unknown>>).props;

  it('offers no Retry when the tracker only gave up: it could send the operation a second time', () => {
    const tree = render({
      pending: false,
      status: TransactionStatus.Failed,
      isError: true,
      error: { message: 'x' } as never,
    });

    expect(findRetryHandler(tree)).toBeUndefined();
  });

  it('offers no Retry for a batch done in part: the calls that went through would run a second time', () => {
    const batch = {
      tracker: TransactionTracker.EIP5792,
      pending: false,
      status: TransactionStatus.Failed,
      isError: true,
      error: { message: 'x' },
    };

    expect(findRetryHandler(render({ ...batch, mightHaveLanded: true } as never))).toBeUndefined();
    // One the wallet never sent, or that was reverted whole
    expect(findRetryHandler(render(batch as never))).toEqual(expect.any(Function));
  });

  it('offers Retry for a revert, which surely did not go through', () => {
    const tree = render({ pending: false, status: TransactionStatus.Failed, isError: true });

    expect(findRetryHandler(tree)).toEqual(expect.any(Function));
  });

  it('offers speed-up and cancel only to the account that sent it', () => {
    const pending = { pending: true, nonce: 7, maxFeePerGas: '1000', maxPriorityFeePerGas: '100' };

    expect(footerProps(render(pending)).onSpeedUp).toBeDefined();
    expect(footerProps(render(pending)).onCancel).toBeDefined();
    expect(footerProps(render(pending, '0x9999999999999999999999999999999999999999')).onSpeedUp).toBeUndefined();
  });

  it('lets the footer close during a long wait, whichever wallet sent the transaction: it may never end', () => {
    expect(footerProps(render({ pending: true })).canReplace).toBe(true);
    expect(footerProps(render({ pending: true, confirmations: 1 })).canReplace).toBe(false);
  });

  // The wallet's node said it in English, on a page in any language
  it.each(['onSpeedUp', 'onCancel'])('tells a refusal of %s in the words of the labels', async (handler) => {
    showPreSubmitErrorToast.mockClear();
    const refusal = new Error('Failed', { cause: new Error('nonce too low: next nonce 8, tx nonce 7') });
    vi.mocked(adapter.speedUpTxAction!).mockRejectedValueOnce(refusal);
    vi.mocked(adapter.cancelTxAction!).mockRejectedValueOnce(refusal);
    const pending = { pending: true, nonce: 7, maxFeePerGas: '1000', maxPriorityFeePerGas: '100' };

    (footerProps(render(pending))[handler] as () => void)();

    await vi.waitFor(() =>
      expect(showPreSubmitErrorToast).toHaveBeenCalledWith(refusal, {
        title: defaultLabels.actions.replacementFailed,
        message: defaultLabels.actions.replacementSettled,
      }),
    );
    vi.mocked(adapter.speedUpTxAction!).mockReset();
    vi.mocked(adapter.cancelTxAction!).mockReset();
  });

  it('does not offer them before the tracker has read the nonce', () => {
    expect(footerProps(render({ pending: true })).onSpeedUp).toBeUndefined();
  });

  it('closes both activeTx and followedTx when a speed-up leaves followedTx open', () => {
    const NEW = '0xnew';
    const onClose = vi.fn();
    const oldTx = {
      ...base,
      txKey: OLD,
      pending: false,
      status: TransactionStatus.Replaced,
      replacedTxHash: NEW,
      replacedReason: 'repriced',
      isTrackedModalOpen: true,
    };
    const newTx = { ...base, txKey: NEW, pending: true, isTrackedModalOpen: false };
    const tree = TrackingTxModal({
      adapter,
      initialTx,
      connectedWalletAddress: WALLET,
      transactionsPool: { [OLD]: oldTx, [NEW]: newTx } as never,
      executeTxAction: vi.fn(),
      onClose,
      onOpenAllTransactions: vi.fn(),
    });

    const dialog = findElement(tree, (props) => typeof props.onOpenChange === 'function');
    expect(dialog?.props).toMatchObject({ open: true });

    (dialog?.props as { onOpenChange: (open: boolean) => void }).onOpenChange(false);

    expect(onClose).toHaveBeenCalledWith(NEW);
    expect(onClose).toHaveBeenCalledWith(OLD);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('calls onClose once when followedTx is already closed or matches activeTx', () => {
    const NEW = '0xnew';
    const onClose = vi.fn();
    const oldTx = {
      ...base,
      txKey: OLD,
      pending: false,
      status: TransactionStatus.Replaced,
      replacedTxHash: NEW,
      replacedReason: 'repriced',
      isTrackedModalOpen: false,
    };
    const newTx = { ...base, txKey: NEW, pending: true, isTrackedModalOpen: true };
    const tree = TrackingTxModal({
      adapter,
      initialTx,
      connectedWalletAddress: WALLET,
      transactionsPool: { [OLD]: oldTx, [NEW]: newTx } as never,
      executeTxAction: vi.fn(),
      onClose,
      onOpenAllTransactions: vi.fn(),
    });

    const dialog = findElement(tree, (props) => typeof props.onOpenChange === 'function');
    (dialog?.props as { onOpenChange: (open: boolean) => void }).onOpenChange(false);

    expect(onClose).toHaveBeenCalledWith(NEW);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('preserves withTrackedModal from initialTx when retrying a failed pooled transaction', () => {
    const retryTxAction = vi.fn();
    const retryAdapter = { ...adapter, retryTxAction } as unknown as TxAdapter<EvmTransaction>;
    const failedTx = { ...base, pending: false, status: TransactionStatus.Failed, isError: true };
    const tree = TrackingTxModal({
      adapter: retryAdapter,
      initialTx: { ...initialTx, withTrackedModal: true },
      connectedWalletAddress: WALLET,
      transactionsPool: { [OLD]: failedTx } as never,
      executeTxAction: vi.fn(),
      onClose: vi.fn(),
      onOpenAllTransactions: vi.fn(),
    });

    const onRetry = findRetryHandler(tree);
    expect(onRetry).toBeDefined();
    onRetry!();

    expect(retryTxAction).toHaveBeenCalledWith(
      expect.objectContaining({
        tx: expect.objectContaining({ withTrackedModal: true }),
      }),
    );
  });

  it('forwards onSuccess, onError, onReplaced, and beforeTxProcess callbacks on retry', async () => {
    const onSuccess = vi.fn();
    const onError = vi.fn();
    const onReplaced = vi.fn();
    const beforeTxProcess = vi.fn();
    const executeTxAction = vi.fn().mockResolvedValue(undefined);
    const retryTxAction = vi.fn(async ({ tx, executeTxAction: exec }) => {
      await exec?.({ actionFunction: tx.actionFunction, params: tx });
    });
    const retryAdapter = { ...adapter, retryTxAction } as unknown as TxAdapter<EvmTransaction>;
    const failedTx = { ...base, pending: false, status: TransactionStatus.Failed, isError: true };

    const tree = TrackingTxModal({
      adapter: retryAdapter,
      initialTx: {
        ...initialTx,
        onSuccess,
        onError,
        onReplaced,
        beforeTxProcess,
      } as unknown as InitialTransaction,
      connectedWalletAddress: WALLET,
      transactionsPool: { [OLD]: failedTx } as never,
      executeTxAction,
      onClose: vi.fn(),
      onOpenAllTransactions: vi.fn(),
    });

    const onRetry = findRetryHandler(tree);
    expect(onRetry).toBeDefined();
    onRetry!();

    await vi.waitFor(() =>
      expect(executeTxAction).toHaveBeenCalledWith(
        expect.objectContaining({
          onSuccess,
          onError,
          onReplaced,
          beforeTxProcess,
        }),
      ),
    );
  });

  it('does not attach a duplicate onClick on the DialogClose header button', () => {
    const onClose = vi.fn();
    const tree = TrackingTxModal({
      adapter,
      initialTx,
      connectedWalletAddress: WALLET,
      transactionsPool: { [OLD]: { ...base, pending: true } } as never,
      executeTxAction: vi.fn(),
      onClose,
      onOpenAllTransactions: vi.fn(),
    });

    const headerEl = findElement(tree, (props) => 'title' in props && 'classNames' in props);
    expect(headerEl).toBeDefined();
    const renderedHeader = (headerEl!.type as (props: Record<string, unknown>) => ReactNode)(
      headerEl!.props as Record<string, unknown>,
    );
    const closeBtn = findElement(renderedHeader, (props) => props['aria-label'] === defaultLabels.actions.close);
    expect(closeBtn).toBeDefined();
    expect(closeBtn!.props).toMatchObject({ type: 'button' });
    expect((closeBtn!.props as Record<string, unknown>).onClick).toBeUndefined();
  });

  it('passes a close handler to retryTxAction that closes both activeTx and an open followedTx', () => {
    const NEW = '0xnew';
    const onClose = vi.fn();
    const retryTxAction = vi.fn(({ onClose: closeFromRetry }) => {
      closeFromRetry(NEW);
    });
    const retryAdapter = { ...adapter, retryTxAction } as unknown as TxAdapter<EvmTransaction>;
    const oldTx = {
      ...base,
      txKey: OLD,
      pending: false,
      status: TransactionStatus.Replaced,
      replacedTxHash: NEW,
      replacedReason: 'repriced',
      isTrackedModalOpen: true,
    };
    const failedNewTx = {
      ...base,
      txKey: NEW,
      pending: false,
      status: TransactionStatus.Failed,
      isError: true,
      isTrackedModalOpen: true,
    };

    const tree = TrackingTxModal({
      adapter: retryAdapter,
      initialTx,
      connectedWalletAddress: WALLET,
      transactionsPool: { [OLD]: oldTx, [NEW]: failedNewTx } as never,
      executeTxAction: vi.fn(),
      onClose,
      onOpenAllTransactions: vi.fn(),
    });

    const onRetry = findRetryHandler(tree);
    expect(onRetry).toBeDefined();
    onRetry!();

    expect(onClose).toHaveBeenCalledWith(NEW);
    expect(onClose).toHaveBeenCalledWith(OLD);
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

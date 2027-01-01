import { OrbitAdapter } from '@tuwaio/orbit-core';
import {
  type EvmTransaction,
  type InitialTransaction,
  type SolanaTransaction,
  TransactionStatus,
  TransactionTracker,
  type TxAdapter,
} from '@tuwaio/pulsar-core';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { defaultLabels } from '../../i18n/en';
import { render, unmount } from '../../testing/hookHarness';

vi.mock('react', async (importOriginal) => {
  const { hooks } = await import('../../testing/hookHarness');
  return {
    ...(await importOriginal<typeof import('react')>()),
    ...hooks,
  };
});

const { showPreSubmitErrorToast } = vi.hoisted(() => ({ showPreSubmitErrorToast: vi.fn() }));

vi.mock('../../providers/NovaTransactionsLabelsProvider', () => ({ useLabels: () => defaultLabels }));
vi.mock('../../providers/NovaTransactionsErrorContext', () => ({
  useNovaTransactionsError: () => ({ showPreSubmitErrorToast }),
}));

import { TrackingTxModal, type TrackingTxModalProps } from './TrackingTxModal';

type AnyElement = ReactElement<Record<string, unknown>>;

function findElement(node: ReactNode, match: (el: AnyElement) => boolean): AnyElement | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElement(child, match);
      if (found) return found;
    }
    return undefined;
  }
  if (!isValidElement(node)) return undefined;
  const el = node as AnyElement;
  if (match(el)) return el;
  for (const value of Object.values(el.props)) {
    const found = findElement(value as ReactNode, match);
    if (found) return found;
  }
  return undefined;
}

function findRetryButton(node: ReactNode): AnyElement | undefined {
  const footer = findElement(node, (el) => 'canReplace' in el.props);
  if (!footer || typeof footer.type !== 'function') return undefined;
  const footerTree = (footer.type as (props: Record<string, unknown>) => ReactNode)(footer.props);
  const mainAction = findElement(footerTree, (el) => typeof el.props.onOpenAllTransactions === 'function');
  if (!mainAction || typeof mainAction.type !== 'function') return undefined;
  const actionTree = (mainAction.type as (props: Record<string, unknown>) => ReactNode)(mainAction.props);
  return findElement(
    actionTree,
    (el) => el.type === 'button' && el.props.children === defaultLabels.trackingModal.retry,
  );
}

const WALLET_A = '0x1234567890abcdef1234567890abcdef12345678';
const WALLET_A_UPPER = '0x1234567890ABCDEF1234567890ABCDEF12345678';
const WALLET_B = '0x9999999999999999999999999999999999999999';

function makeFailedTx(overrides: Partial<EvmTransaction> = {}): EvmTransaction {
  return {
    txKey: '0xabc',
    adapter: OrbitAdapter.EVM,
    tracker: TransactionTracker.Ethereum,
    chainId: 1,
    from: WALLET_A,
    pending: false,
    isError: true,
    status: TransactionStatus.Failed,
    type: 'TRANSFER',
    connectorType: 'evm:metamask',
    localTimestamp: 1,
    isTrackedModalOpen: true,
    ...overrides,
  };
}

function makeProps(
  overrides: Partial<TrackingTxModalProps<EvmTransaction>> = {},
): TrackingTxModalProps<EvmTransaction> {
  const failedTx = makeFailedTx();
  return {
    adapter: { key: OrbitAdapter.EVM, retryTxAction: vi.fn() } as unknown as TxAdapter<EvmTransaction>,
    transactionsPool: { [failedTx.txKey]: failedTx },
    initialTx: {
      adapter: OrbitAdapter.EVM,
      type: 'TRANSFER',
      desiredChainID: 1,
      actionFunction: vi.fn(),
      lastTxKey: failedTx.txKey,
      localTimestamp: 1,
      withTrackedModal: true,
    } as unknown as InitialTransaction,
    executeTxAction: vi.fn(),
    onClose: vi.fn(),
    onOpenAllTransactions: vi.fn(),
    connectedWalletAddress: WALLET_A,
    ...overrides,
  };
}

describe('TrackingTxModal retry safeguards', () => {
  afterEach(() => {
    unmount();
    showPreSubmitErrorToast.mockClear();
  });

  it('offers Retry only when connectedWalletAddress matches the transaction sender', () => {
    const wrongWalletTree = render(
      TrackingTxModal as never,
      makeProps({ connectedWalletAddress: WALLET_B }) as never,
    ) as ReactNode;
    expect(findElement(wrongWalletTree, (el) => typeof el.props.onRetry === 'function')).toBeUndefined();

    const disconnectedTree = render(
      TrackingTxModal as never,
      makeProps({ connectedWalletAddress: undefined }) as never,
    ) as ReactNode;
    expect(findElement(disconnectedTree, (el) => typeof el.props.onRetry === 'function')).toBeUndefined();

    const matchingCaseTree = render(
      TrackingTxModal as never,
      makeProps({ connectedWalletAddress: WALLET_A_UPPER }) as never,
    ) as ReactNode;
    expect(findElement(matchingCaseTree, (el) => typeof el.props.onRetry === 'function')).toBeDefined();

    // Solana addresses are base58 and case-sensitive.
    const solanaTx = {
      txKey: 'sig1',
      adapter: OrbitAdapter.SOLANA,
      tracker: TransactionTracker.Solana,
      chainId: 'mainnet',
      from: 'So11111111111111111111111111111111111111112',
      pending: false,
      isError: true,
      status: TransactionStatus.Failed,
      type: 'TRANSFER',
      connectorType: 'solana:phantom',
      localTimestamp: 1,
      isTrackedModalOpen: true,
    } as unknown as SolanaTransaction;
    const solanaMismatchTree = render(
      TrackingTxModal as never,
      {
        adapter: { key: OrbitAdapter.SOLANA, retryTxAction: vi.fn() } as unknown as TxAdapter<SolanaTransaction>,
        transactionsPool: { sig1: solanaTx },
        initialTx: {
          adapter: OrbitAdapter.SOLANA,
          type: 'TRANSFER',
          desiredChainID: 'mainnet',
          actionFunction: vi.fn(),
          lastTxKey: 'sig1',
          localTimestamp: 1,
          withTrackedModal: true,
        } as unknown as InitialTransaction,
        executeTxAction: vi.fn(),
        onClose: vi.fn(),
        onOpenAllTransactions: vi.fn(),
        connectedWalletAddress: 'so11111111111111111111111111111111111111112',
      } as never,
    ) as ReactNode;
    expect(findElement(solanaMismatchTree, (el) => typeof el.props.onRetry === 'function')).toBeUndefined();

    // Pre-submit failures have no activeTx sender yet, so Retry stays available.
    const preSubmitTree = render(
      TrackingTxModal as never,
      makeProps({
        transactionsPool: {},
        initialTx: {
          adapter: OrbitAdapter.EVM,
          type: 'TRANSFER',
          desiredChainID: 1,
          actionFunction: vi.fn(),
          error: { message: 'failed before send' },
          localTimestamp: 1,
          withTrackedModal: true,
        } as unknown as InitialTransaction,
      }) as never,
    ) as ReactNode;
    expect(findElement(preSubmitTree, (el) => typeof el.props.onRetry === 'function')).toBeDefined();
  });

  it('guards against concurrent double-click retries and disables the Retry button while in flight', async () => {
    let resolveRetry!: () => void;
    const retryTxAction = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveRetry = resolve;
        }),
    );
    const props = makeProps({
      adapter: { key: OrbitAdapter.EVM, retryTxAction } as unknown as TxAdapter<EvmTransaction>,
    });

    const initialTree = render(TrackingTxModal as never, props as never) as ReactNode;
    const footer = findElement(initialTree, (el) => typeof el.props.onRetry === 'function')!;
    const onRetry = footer.props.onRetry as () => void;

    // Two synchronous clicks before the first promise settles must submit only once.
    onRetry();
    onRetry();
    expect(retryTxAction).toHaveBeenCalledTimes(1);

    const inFlightTree = render(TrackingTxModal as never, props as never) as ReactNode;
    const inFlightFooter = findElement(inFlightTree, (el) => 'canReplace' in el.props)!;
    expect(inFlightFooter.props.isRetrying).toBe(true);
    expect(findRetryButton(inFlightTree)?.props.disabled).toBe(true);

    // Calling the fresh handler while still in flight must also be ignored.
    (inFlightFooter.props.onRetry as () => void)();
    expect(retryTxAction).toHaveBeenCalledTimes(1);

    resolveRetry();
    await vi.waitFor(() => {
      const settledTree = render(TrackingTxModal as never, props as never) as ReactNode;
      expect(findRetryButton(settledTree)?.props.disabled).toBe(false);
    });

    // Once settled, Retry can be triggered again.
    const settledTree = render(TrackingTxModal as never, props as never) as ReactNode;
    (findElement(settledTree, (el) => typeof el.props.onRetry === 'function')!.props.onRetry as () => void)();
    expect(retryTxAction).toHaveBeenCalledTimes(2);
  });

  it('catches synchronous throws from retryTxAction, resets in-flight state, and surfaces non-rejection errors', () => {
    const boom = new Error('sync boom');
    const rejection = Object.assign(new Error('rejected'), { code: 4001 });
    const retryTxAction = vi
      .fn()
      .mockImplementationOnce(() => {
        throw boom;
      })
      .mockImplementationOnce(() => {
        throw rejection;
      })
      .mockResolvedValueOnce(undefined);
    const props = makeProps({
      adapter: { key: OrbitAdapter.EVM, retryTxAction } as unknown as TxAdapter<EvmTransaction>,
    });

    const tree1 = render(TrackingTxModal as never, props as never) as ReactNode;
    const onRetry1 = findElement(tree1, (el) => typeof el.props.onRetry === 'function')!.props.onRetry as () => void;
    expect(() => onRetry1()).not.toThrow();
    expect(showPreSubmitErrorToast).toHaveBeenCalledTimes(1);
    expect(showPreSubmitErrorToast).toHaveBeenCalledWith(boom);

    const tree2 = render(TrackingTxModal as never, props as never) as ReactNode;
    expect(findRetryButton(tree2)?.props.disabled).toBe(false);
    const onRetry2 = findElement(tree2, (el) => typeof el.props.onRetry === 'function')!.props.onRetry as () => void;
    expect(() => onRetry2()).not.toThrow();
    // User rejections remain silent.
    expect(showPreSubmitErrorToast).toHaveBeenCalledTimes(1);

    const tree3 = render(TrackingTxModal as never, props as never) as ReactNode;
    expect(findRetryButton(tree3)?.props.disabled).toBe(false);
    (findElement(tree3, (el) => typeof el.props.onRetry === 'function')!.props.onRetry as () => void)();
    expect(retryTxAction).toHaveBeenCalledTimes(3);
  });
});

import { OrbitAdapter } from '@tuwaio/orbit-core';
import { type EvmTransaction, TransactionStatus, TransactionTracker, type TxAdapter } from '@tuwaio/pulsar-core';
import { isValidElement, type ReactElement } from 'react';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { defaultLabels } from '../i18n/en';

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useMemo: (fn: () => unknown) => fn(),
  useEffect: () => {},
  useState: (initial: unknown) => [typeof initial === 'function' ? (initial as () => unknown)() : initial, () => {}],
}));

vi.mock('../providers/NovaTransactionsLabelsProvider', () => ({ useLabels: () => defaultLabels }));
vi.mock('../providers/NovaTransactionsErrorContext', () => ({
  useNovaTransactionsError: () => ({ showPreSubmitErrorToast: () => undefined }),
}));
vi.mock('@tuwaio/nova-core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tuwaio/nova-core')>()),
  useCopyToClipboard: () => ({ isCopied: false, copy: vi.fn() }),
}));
vi.mock('../utils/replacement', { spy: true });

import { explorerUrlOfHash, explorerUrlOfReplaced } from '../utils/replacement';
import { HashLink } from './HashLink';
import { TransactionDetails } from './TransactionDetails';

type AnyElement = ReactElement<Record<string, unknown>>;

function collectElements(node: unknown): AnyElement[] {
  if (!node) return [];
  if (Array.isArray(node)) return node.flatMap(collectElements);
  if (!isValidElement(node)) return [];
  const el = node as AnyElement;
  return [el, ...Object.values(el.props).flatMap(collectElements)];
}

function makeTx(overrides: Partial<EvmTransaction> = {}): EvmTransaction {
  return {
    txKey: '0x1111111111111111111111111111111111111111111111111111111111111111',
    hash: '0x1111111111111111111111111111111111111111111111111111111111111111',
    adapter: OrbitAdapter.EVM,
    tracker: TransactionTracker.Ethereum,
    chainId: 1,
    from: '0x1234567890123456789012345678901234567890',
    pending: false,
    status: TransactionStatus.Success,
    type: 'TRANSFER',
    connectorType: 'evm:metamask',
    localTimestamp: 1,
    ...overrides,
  };
}

describe('external URL validation in nova-transactions', () => {
  it('filters unsafe schemes and encodes hash segments in explorerUrlOfHash', () => {
    const unsafeAdapter = {
      key: OrbitAdapter.EVM,
      getExplorerTxUrl: () => 'javascript:alert(1)',
    } as unknown as TxAdapter<EvmTransaction>;
    expect(explorerUrlOfHash(unsafeAdapter, makeTx())).toBeUndefined();
    expect(explorerUrlOfHash(unsafeAdapter, makeTx(), '0xabc')).toBeUndefined();

    const dataAdapter = {
      key: OrbitAdapter.EVM,
      getExplorerTxUrl: () => 'data:text/html,<script>1</script>',
    } as unknown as TxAdapter<EvmTransaction>;
    expect(explorerUrlOfHash(dataAdapter, makeTx(), '0xabc')).toBeUndefined();

    const encodingAdapter = {
      key: OrbitAdapter.EVM,
      getExplorerTxUrl: (t: EvmTransaction) => `https://scan.example/tx/${t.hash}`,
    } as unknown as TxAdapter<EvmTransaction>;
    expect(explorerUrlOfHash(encodingAdapter, makeTx(), '0xabc/../evil?x=1#y')).toBe(
      'https://scan.example/tx/0xabc%2F..%2Fevil%3Fx%3D1%23y',
    );
  });

  it('renders plain text instead of an anchor when HashLink receives an unsafe explorerUrl', () => {
    const unsafeTree = HashLink({ hash: '0x8f3c2d', explorerUrl: 'javascript:alert(1)' });
    expect(collectElements(unsafeTree).filter((el) => el.type === 'a')).toHaveLength(0);

    const safeTree = HashLink({ hash: '0x8f3c2d', explorerUrl: 'https://etherscan.io/tx/0x8f3c2d' });
    const anchors = collectElements(safeTree).filter((el) => el.type === 'a');
    expect(anchors).toHaveLength(1);
    expect(anchors[0].props.href).toBe('https://etherscan.io/tx/0x8f3c2d');
  });

  it('omits unsafe explorer URLs in TransactionDetails action link and linked hashes', () => {
    const unsafeAdapter = {
      key: OrbitAdapter.EVM,
      getExplorerTxUrl: () => 'javascript:alert(1)',
    } as unknown as TxAdapter<EvmTransaction>;
    const tx = makeTx({
      replacedTxHash: '0x2222222222222222222222222222222222222222222222222222222222222222',
      replaces: '0x3333333333333333333333333333333333333333333333333333333333333333',
    });

    const tree = TransactionDetails({ tx, adapter: unsafeAdapter, onBack: vi.fn() });
    const hrefs = collectElements(tree)
      .map((el) => el.props.href)
      .filter((value): value is string => typeof value === 'string');
    expect(hrefs).toEqual([]);
  });

  // The address of each link is checked where the link is drawn too, whatever made it
  it.each([
    ['no link to an address that is no web page', 'data:text/html,<script>1</script>', []],
    ['every link to one that is', 'https://scan.example/tx/1', Array(4).fill('https://scan.example/tx/1')],
  ])('draws %s in TransactionDetails', (_, address, expected) => {
    vi.mocked(explorerUrlOfHash).mockReturnValue(address);
    vi.mocked(explorerUrlOfReplaced).mockReturnValue(address);
    onTestFinished(() => {
      vi.mocked(explorerUrlOfHash).mockReset();
      vi.mocked(explorerUrlOfReplaced).mockReset();
    });
    const tx = makeTx({ replacedTxHash: '0x2222', replaces: '0x3333' });
    const adapter = { key: OrbitAdapter.EVM } as unknown as TxAdapter<EvmTransaction>;
    const elements = collectElements(TransactionDetails({ tx, adapter, onBack: vi.fn() }));
    // The hash of the record, the one that replaced it and the one it replaced, each a part of its own
    const hashes = elements.filter(({ type }) => typeof type === 'function' && type.name === 'LinkedHash');
    expect(hashes).toHaveLength(3);
    const drawn = [...elements, ...hashes.map(({ type, props }) => (type as (given: unknown) => AnyElement)(props))];
    expect(drawn.filter(({ type }) => type === 'a').map(({ props }) => props.href)).toEqual(expected);
  });
});

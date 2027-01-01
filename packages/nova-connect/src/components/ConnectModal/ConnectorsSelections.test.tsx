import { OrbitAdapter } from '@tuwaio/orbit-core';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { defaultLabels } from '../../i18n/en';
import { render, unmount } from '../../testing/hookHarness';

vi.mock('react', async (importOriginal) => {
  const { hooks } = await import('../../testing/hookHarness');
  return { ...(await importOriginal<typeof import('react')>()), ...hooks };
});

const { detectSafeApp } = vi.hoisted(() => ({ detectSafeApp: vi.fn(async () => true) }));

vi.mock('@tuwaio/orbit-core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tuwaio/orbit-core')>()),
  // An HTTPS iframe
  isInSecureIframe: true,
  detectSafeApp,
}));

let withImpersonatedFlag = false;

vi.mock('../../hooks', () => ({
  useNovaConnectLabels: () => defaultLabels,
  useNovaConnect: () => ({ withImpersonated: withImpersonatedFlag }),
}));

let getSafeConnectorChainId: () => Promise<number | undefined>;

// A store function, stable between renders as in Zustand
const getAdapter = () => ({ key: 'evm', getSafeConnectorChainId });

vi.mock('../../satellite', () => ({
  useSatelliteConnectStore: (selector: (state: Record<string, unknown>) => unknown) => selector({ getAdapter }),
}));

import { ConnectorsSelections, type ConnectorsSelectionsProps, showsInstalledBlock } from './ConnectorsSelections';

const connectors = [
  { name: 'Safe', adapters: [OrbitAdapter.EVM], connectors: [] },
  { name: 'Rabby Wallet', adapters: [OrbitAdapter.EVM], connectors: [] },
] as unknown as ConnectorsSelectionsProps['connectors'];

// Names of the installed wallets listed by the component
const renderInstalled = (): string[] => {
  const element = render(
    (ConnectorsSelections as unknown as { type: { render: (p: ConnectorsSelectionsProps) => unknown } }).type.render,
    {
      selectedAdapter: OrbitAdapter.EVM,
      connectors,
      onClick: vi.fn(),
      setIsConnected: vi.fn(),
      setIsOpen: vi.fn(),
      setContentType: vi.fn(),
    },
  ) as { props: { selectionsData: { connectorGroups: { installed: { name: string }[] } } } };
  return element.props.selectionsData.connectorGroups.installed.map((group) => group.name);
};

describe('showsInstalledBlock', () => {
  it('hides the empty block when a group below lists a wallet, as it would say that nothing is installed', () => {
    expect(showsInstalledBlock({ installed: [], Custom: [{}], popular: [] })).toBe(false);
  });

  // The groups hold the impersonated wallet too, which is no list, and is undefined without one: with no wallet in the browser
  // this read its length, and the whole page went down with "Cannot read properties of undefined"
  it('reads only the lists among the groups', () => {
    expect(showsInstalledBlock({ installed: [], popular: [], impersonated: undefined })).toBe(true);
    expect(showsInstalledBlock({ installed: [], popular: [], impersonated: { name: 'Impersonated' } })).toBe(true);
    expect(showsInstalledBlock({ installed: [], popular: [{}], impersonated: undefined })).toBe(false);
  });

  it('shows the block with wallets, and its empty state when no group has any', () => {
    expect(showsInstalledBlock({ installed: [{}], popular: [{}] })).toBe(true);
    expect(showsInstalledBlock({ installed: [], popular: [] })).toBe(true);
  });
});

describe('ConnectorsSelections', () => {
  afterEach(() => unmount());

  // Seen on tuwa.io in a browser with no wallet: the only connector is Safe, listed only inside Safe{Wallet}, so the list is not
  // empty and every group is. Every other test here lists a wallet, or none at all, which ends earlier
  it('renders when the only connector of the app is one it does not list', () => {
    getSafeConnectorChainId = vi.fn(async () => undefined);
    const element = render(
      (ConnectorsSelections as unknown as { type: { render: (p: ConnectorsSelectionsProps) => unknown } }).type.render,
      {
        selectedAdapter: OrbitAdapter.EVM,
        connectors: connectors.slice(0, 1),
        onClick: vi.fn(),
        setIsConnected: vi.fn(),
        setIsOpen: vi.fn(),
        setContentType: vi.fn(),
      },
    ) as { props: { selectionsData: { connectorGroups: { installed: unknown[] } } } };
    expect(element.props.selectionsData.connectorGroups.installed).toEqual([]);
  });

  it('lists the Safe connector when the EVM adapter of Satellite detects Safe{Wallet}', async () => {
    getSafeConnectorChainId = vi.fn(async () => 1);

    expect(renderInstalled()).toEqual(['Rabby Wallet']);
    await Promise.resolve();
    expect(renderInstalled()).toEqual(['Safe', 'Rabby Wallet']);
    expect(getSafeConnectorChainId).toHaveBeenCalledTimes(1);
    // The `postMessage` check of orbit-core accepts a reply from any window: not used
    expect(detectSafeApp).not.toHaveBeenCalled();
  });

  it('hides the Safe connector outside Safe{Wallet}', async () => {
    getSafeConnectorChainId = vi.fn(async () => {
      throw new Error('No provider');
    });

    renderInstalled();
    await Promise.resolve();
    await Promise.resolve();
    expect(renderInstalled()).toEqual(['Rabby Wallet']);
  });

  it('passes the impersonated connector adapters (including Solana) and read-only subtitle to the impersonate card', () => {
    withImpersonatedFlag = true;
    try {
      const solanaImpersonated = [
        { name: 'Impersonated Connector', adapters: [OrbitAdapter.EVM, OrbitAdapter.SOLANA], connectors: [] },
      ] as unknown as ConnectorsSelectionsProps['connectors'];

      const element = render(
        (ConnectorsSelections as unknown as { type: { render: (p: ConnectorsSelectionsProps) => unknown } }).type
          .render,
        {
          selectedAdapter: undefined,
          connectors: solanaImpersonated,
          onClick: vi.fn(),
          setIsConnected: vi.fn(),
          setIsOpen: vi.fn(),
          setContentType: vi.fn(),
        },
      ) as { props: { children: unknown } };

      const findCard = (node: unknown): { props: Record<string, unknown> } | undefined => {
        if (!node || typeof node !== 'object') return undefined;
        if (Array.isArray(node)) return node.map(findCard).find(Boolean);
        const el = node as { props?: Record<string, unknown> };
        if (el.props?.title === defaultLabels.impersonate && 'subtitle' in el.props) {
          return el as { props: Record<string, unknown> };
        }
        return findCard(el.props?.children);
      };

      const card = findCard(element);
      expect(card).toBeDefined();
      expect(card?.props.subtitle).toBe(defaultLabels.readOnlyMode);
      expect(card?.props.adapters).toEqual([OrbitAdapter.EVM, OrbitAdapter.SOLANA]);
    } finally {
      withImpersonatedFlag = false;
    }
  });
});

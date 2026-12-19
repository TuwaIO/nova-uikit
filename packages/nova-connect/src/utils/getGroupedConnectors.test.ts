import { OrbitAdapter } from '@tuwaio/orbit-core';
import { describe, expect, it } from 'vitest';

import { Connector } from '../satellite';
import { getGroupedConnectors, hasAvailableConnectors } from './getGroupedConnectors';

describe('getGroupedConnectors & hasAvailableConnectors', () => {
  const metamaskEvm = {
    id: 'metaMask',
    name: 'MetaMask',
    icon: 'data:image/svg+xml;base64,123',
  } as unknown as Connector;

  const phantomSolana = {
    id: 'phantom',
    name: 'Phantom',
    icon: 'phantom.svg',
  } as unknown as Connector;

  const phantomEvm = {
    id: 'phantom-evm',
    name: 'Phantom',
    icon: 'phantom.svg',
  } as unknown as Connector;

  const injected = {
    id: 'injected',
    name: 'Injected',
  } as unknown as Connector;

  it('groups multi-chain wallets supporting both EVM and Solana under the same entry', () => {
    const connectors = {
      [OrbitAdapter.EVM]: [metamaskEvm, phantomEvm],
      [OrbitAdapter.SOLANA]: [phantomSolana],
    };

    const grouped = getGroupedConnectors({ connectors });
    expect(grouped.length).toBe(2);

    const phantomGroup = grouped.find((g) => g.name === 'Phantom');
    expect(phantomGroup).toBeDefined();
    expect(phantomGroup?.adapters).toContain(OrbitAdapter.EVM);
    expect(phantomGroup?.adapters).toContain(OrbitAdapter.SOLANA);
    expect(phantomGroup?.connectors.length).toBe(2);
  });

  it('excludes injected connector by default', () => {
    const connectors = {
      [OrbitAdapter.EVM]: [injected, metamaskEvm],
    };

    const grouped = getGroupedConnectors({ connectors });
    expect(grouped.length).toBe(1);
    expect(grouped[0].name).toBe('MetaMask');
  });

  it('sorts grouped connectors alphabetically by name', () => {
    const connectors = {
      [OrbitAdapter.EVM]: [phantomEvm, metamaskEvm],
    };

    const grouped = getGroupedConnectors({ connectors });
    expect(grouped.map((g) => g.name)).toEqual(['MetaMask', 'Phantom']);
  });

  it('hasAvailableConnectors correctly returns boolean', () => {
    expect(hasAvailableConnectors({})).toBe(false);
    expect(
      hasAvailableConnectors({
        [OrbitAdapter.EVM]: [metamaskEvm],
      }),
    ).toBe(true);
  });

  it('keeps distinct wallets with identical formatConnectorName separate when rdns differs', () => {
    const official = {
      id: 'io.metamask',
      rdns: 'io.metamask',
      name: 'MetaMask',
      icon: 'data:image/svg+xml;base64,official',
    } as unknown as Connector;
    const other = {
      id: 'com.other.metamask',
      rdns: 'com.other.metamask',
      name: 'Meta Mask',
      icon: 'data:image/svg+xml;base64,other',
    } as unknown as Connector;

    const grouped = getGroupedConnectors({
      connectors: {
        [OrbitAdapter.EVM]: [official, other],
      },
    });

    expect(grouped).toHaveLength(2);
    expect(grouped.map((g) => g.icon).sort()).toEqual([
      'data:image/svg+xml;base64,official',
      'data:image/svg+xml;base64,other',
    ]);
  });

  it('keeps distinct wallets on the same adapter separate when id differs without rdns', () => {
    const first = { id: 'wallet-v1', name: 'My Wallet', icon: 'v1.svg' } as unknown as Connector;
    const second = { id: 'wallet-v2', name: 'MyWallet', icon: 'v2.svg' } as unknown as Connector;

    const grouped = getGroupedConnectors({
      connectors: {
        [OrbitAdapter.EVM]: [first, second],
      },
    });

    expect(grouped).toHaveLength(2);
    expect(grouped.map((g) => g.icon).sort()).toEqual(['v1.svg', 'v2.svg']);
  });

  it('keeps cross-adapter wallets separate when both declare different rdns', () => {
    const evmAlpha = { id: 'alpha-evm', rdns: 'io.alpha.evm', name: 'Alpha' } as unknown as Connector;
    const solAlpha = { id: 'alpha-sol', rdns: 'io.alpha.other', name: 'Alpha' } as unknown as Connector;

    const grouped = getGroupedConnectors({
      connectors: {
        [OrbitAdapter.EVM]: [evmAlpha],
        [OrbitAdapter.SOLANA]: [solAlpha],
      },
    });

    expect(grouped).toHaveLength(2);
  });

  it('still groups multi-chain connectors sharing the same rdns into one card', () => {
    const evmPhantom = { id: 'app.phantom', rdns: 'app.phantom', name: 'Phantom' } as unknown as Connector;
    const solPhantom = { id: 'phantom', rdns: 'app.phantom', name: 'Phantom' } as unknown as Connector;

    const grouped = getGroupedConnectors({
      connectors: {
        [OrbitAdapter.EVM]: [evmPhantom],
        [OrbitAdapter.SOLANA]: [solPhantom],
      },
    });

    expect(grouped).toHaveLength(1);
    expect(grouped[0].adapters).toEqual([OrbitAdapter.EVM, OrbitAdapter.SOLANA]);
  });
});

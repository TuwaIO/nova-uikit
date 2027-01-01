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

  // An app may add `injected({ target: 'metaMask' })` itself, and MetaMask announces itself too (EIP-6963, its rdns in
  // `id`). An adapter finds the connector of a connection by this name: with a row of its own, the second connector
  // showed its icon and opened the first
  it('gives the connectors of one name one row, which shows the one that a connection opens', () => {
    const added = { id: 'metaMask', name: 'MetaMask', icon: 'added' } as unknown as Connector;
    const announced = { id: 'io.metamask', name: 'MetaMask', icon: 'announced' } as unknown as Connector;
    const sameName = { id: 'com.other', rdns: 'com.other', name: 'Meta Mask', icon: 'other' } as unknown as Connector;

    const grouped = getGroupedConnectors({ connectors: { [OrbitAdapter.EVM]: [added, announced, sameName] } });

    expect(grouped).toHaveLength(1);
    expect(grouped[0]).toMatchObject({ name: 'MetaMask', icon: 'added', adapters: [OrbitAdapter.EVM] });
    expect(grouped[0].connectors).toHaveLength(3);
  });
});

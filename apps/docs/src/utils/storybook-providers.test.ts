import {
  formatConnectorName,
  getConnectorTypeFromName,
  IMPERSONATED_CONNECTOR_ID,
  OrbitAdapter,
} from '@tuwaio/orbit-core';
import { getAvailableSolanaConnectors, watchAvailableSolanaConnectors } from '@tuwaio/orbit-solana';
import { IMPERSONATED_SOLANA_WALLET_NAME } from '@tuwaio/satellite-solana';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ensureStorybookImpersonatedSolanaWallet } from './impersonatedSolana';

function stubBrowserWindow() {
  const win = {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
    location: { search: '' },
    sessionStorage: {
      getItem: vi.fn(() => null),
      setItem: vi.fn(),
      removeItem: vi.fn(),
    },
  };
  Object.assign(win, { parent: win });
  vi.stubGlobal('window', win);
}

let cleanupRegistration: (() => void) | undefined;

afterEach(() => {
  cleanupRegistration?.();
  cleanupRegistration = undefined;
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('Storybook impersonated Solana wallet registration', () => {
  it('is a no-op outside browser environments when window is undefined', () => {
    const unregister = ensureStorybookImpersonatedSolanaWallet();
    const impersonatedWallets = getAvailableSolanaConnectors().filter(
      (wallet) => wallet.name === IMPERSONATED_SOLANA_WALLET_NAME,
    );

    expect(impersonatedWallets).toHaveLength(0);
    expect(() => unregister()).not.toThrow();
  });

  it('registers the view-only Solana impersonated wallet once across repeated calls and module reloads', async () => {
    stubBrowserWindow();

    const onRegistryChange = vi.fn();
    const unwatch = watchAvailableSolanaConnectors(onRegistryChange);

    try {
      cleanupRegistration = ensureStorybookImpersonatedSolanaWallet();
      ensureStorybookImpersonatedSolanaWallet();

      // Simulate Vite HMR re-evaluating the helper module: globalThis guard prevents duplicate registration
      vi.resetModules();
      const reloaded = await import('./impersonatedSolana');
      reloaded.ensureStorybookImpersonatedSolanaWallet();

      expect(onRegistryChange).toHaveBeenCalledTimes(1);
      expect(
        getAvailableSolanaConnectors().map((wallet) => getConnectorTypeFromName(OrbitAdapter.SOLANA, wallet.name)),
      ).toContain('solana:impersonatedwallet');
    } finally {
      unwatch();
    }
  });

  it(
    'wires storybook-providers to register solana:impersonatedwallet alongside EVM impersonated',
    { timeout: 20_000 },
    async () => {
      stubBrowserWindow();

      const onRegistryChange = vi.fn();
      const unwatch = watchAvailableSolanaConnectors(onRegistryChange);

      try {
        // Importing storybook-providers registers the Solana impersonated wallet automatically in the browser
        const providers = await import('./storybook-providers');
        cleanupRegistration = ensureStorybookImpersonatedSolanaWallet();

        expect(onRegistryChange).toHaveBeenCalledTimes(1);

        const solanaConnectors = getAvailableSolanaConnectors();
        const solanaTypes = solanaConnectors.map((wallet) =>
          getConnectorTypeFromName(OrbitAdapter.SOLANA, wallet.name),
        );
        expect(solanaTypes).toContain(`solana:${IMPERSONATED_CONNECTOR_ID}`);
        expect(solanaTypes).toContain('solana:impersonatedwallet');

        // EVM impersonated connector stays registered in wagmiConfig alongside Solana
        const evmImpersonated = providers.wagmiConfig.connectors.find((connector) => connector.id === 'impersonated');
        expect(evmImpersonated).toBeDefined();
        expect(formatConnectorName(evmImpersonated!.name)).toBe(IMPERSONATED_CONNECTOR_ID);
        expect(getConnectorTypeFromName(OrbitAdapter.EVM, evmImpersonated!.name)).toBe('evm:impersonatedwallet');

        expect(providers.sharedArgs?.withImpersonated).toBe(true);
      } finally {
        unwatch();
      }
    },
  );

  it('unregisters cleanly and allows re-registration afterwards', () => {
    stubBrowserWindow();

    const unregisterFirst = ensureStorybookImpersonatedSolanaWallet();
    expect(
      getAvailableSolanaConnectors().filter((wallet) => wallet.name === IMPERSONATED_SOLANA_WALLET_NAME),
    ).toHaveLength(1);

    unregisterFirst();
    expect(
      getAvailableSolanaConnectors().filter((wallet) => wallet.name === IMPERSONATED_SOLANA_WALLET_NAME),
    ).toHaveLength(0);

    cleanupRegistration = ensureStorybookImpersonatedSolanaWallet();
    expect(
      getAvailableSolanaConnectors().filter((wallet) => wallet.name === IMPERSONATED_SOLANA_WALLET_NAME),
    ).toHaveLength(1);
  });
});

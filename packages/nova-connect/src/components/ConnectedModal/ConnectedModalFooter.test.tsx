import { setChainId } from '@tuwaio/orbit-core';
import { isValidElement, type ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { defaultLabels } from '../../i18n/en';
import { render, unmount } from '../../testing/hookHarness';

const state = vi.hoisted(() => ({
  store: {} as Record<string, unknown>,
}));

vi.mock('react', async (importOriginal) => {
  const { hooks } = await import('../../testing/hookHarness');
  return { ...(await importOriginal<typeof import('react')>()), ...hooks };
});

vi.mock('../../hooks', () => ({
  useNovaConnectLabels: () => defaultLabels,
}));

vi.mock('../../satellite', () => ({
  useSatelliteConnectStore: (selector: (s: Record<string, unknown>) => unknown) => selector(state.store),
}));

import { ConnectedModalFooter, type ConnectedModalFooterProps } from './ConnectedModalFooter';

const FooterRender = (
  ConnectedModalFooter as unknown as { render: (props: ConnectedModalFooterProps, ref?: null) => unknown }
).render;

type AnyElement = ReactElement<Record<string, unknown>>;

function collectElements(node: unknown): AnyElement[] {
  if (!node) return [];
  if (Array.isArray(node)) return node.flatMap(collectElements);
  if (!isValidElement(node)) return [];
  const el = node as AnyElement;
  return [el, ...Object.values(el.props).flatMap(collectElements)];
}

describe('ConnectedModalFooter', () => {
  beforeEach(() => {
    state.store = {
      activeConnection: {
        connectorType: 'solana:phantom',
        address: 'So11111111111111111111111111111111111111112',
        chainId: 'solana:devnet',
        isConnected: true,
      },
      connections: {
        'solana:phantom': {
          connectorType: 'solana:phantom',
          address: 'So11111111111111111111111111111111111111112',
          chainId: 'solana:devnet',
          isConnected: true,
        },
      },
      getAdapter: vi.fn(),
      disconnect: vi.fn(),
    };
  });

  afterEach(() => unmount());

  it('normalizes activeConnection.chainId through setChainId when building the explorer URL', () => {
    const getExplorerUrl = vi.fn().mockReturnValue('https://explorer.solana.com/address/So111?cluster=devnet');
    state.store.getAdapter = () => ({ getExplorerUrl });

    render(FooterRender, { setIsOpen: vi.fn() });

    expect(getExplorerUrl).toHaveBeenCalledWith(
      '/address/So11111111111111111111111111111111111111112',
      setChainId('solana:devnet'),
    );
  });

  it('awaits disconnect() before closing the modal and calling onAfterDisconnect', async () => {
    let resolveDisconnect!: () => void;
    state.store.disconnect = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveDisconnect = resolve;
        }),
    );
    const setIsOpen = vi.fn();
    const onAfterDisconnect = vi.fn();

    const tree = render(FooterRender, {
      setIsOpen,
      customization: { handlers: { onAfterDisconnect } },
    });
    const disconnectBtn = collectElements(tree).find((el) => 'connectionsCount' in el.props)!;
    const clickPromise = (disconnectBtn.props.onClick as (event: unknown) => Promise<void>)({});

    await Promise.resolve();
    expect(setIsOpen).not.toHaveBeenCalled();
    expect(onAfterDisconnect).not.toHaveBeenCalled();

    resolveDisconnect();
    await clickPromise;
    expect(setIsOpen).toHaveBeenCalledWith(false);
    expect(onAfterDisconnect).toHaveBeenCalledTimes(1);
  });

  it('does not close the modal or call onAfterDisconnect when disconnect() rejects', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      state.store.disconnect = vi.fn().mockRejectedValue(new Error('disconnect rejected'));
      const setIsOpen = vi.fn();
      const onAfterDisconnect = vi.fn();

      const tree = render(FooterRender, {
        setIsOpen,
        customization: { handlers: { onAfterDisconnect } },
      });
      const disconnectBtn = collectElements(tree).find((el) => 'connectionsCount' in el.props)!;
      await (disconnectBtn.props.onClick as (event: unknown) => Promise<void>)({});

      expect(setIsOpen).not.toHaveBeenCalled();
      expect(onAfterDisconnect).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });
});

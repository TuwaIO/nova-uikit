import { OrbitAdapter } from '@tuwaio/orbit-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { defaultLabels } from '../../i18n/en';
import type { NovaConnectLabels } from '../../i18n/types';
import { ukrainianLabels } from '../../i18n/ua';
import { render, unmount } from '../../testing/hookHarness';

const { state } = vi.hoisted(() => ({
  state: {
    labels: undefined as unknown as NovaConnectLabels,
    connect: vi.fn(),
    activeConnection: undefined as Record<string, unknown> | undefined,
  },
}));

vi.mock('react', async (importOriginal) => {
  const { hooks } = await import('../../testing/hookHarness');
  const react = await importOriginal<typeof import('react')>();
  const mocked = {
    ...hooks,
    useContext: () => ({ getState: () => ({ activeConnection: state.activeConnection }) }),
  };
  return { ...react, ...mocked, default: { ...react, ...mocked } };
});

vi.mock('../../hooks/useNovaConnectLabels', () => ({ useNovaConnectLabels: () => state.labels }));
vi.mock('../../satellite', () => ({
  SatelliteStoreContext: {},
  useSatelliteConnectStore: (selector: (store: Record<string, unknown>) => unknown) =>
    selector({ connect: state.connect }),
}));

import type { GroupedConnector } from '../../utils/getGroupedConnectors';
import { ConnectorsBlock, type ConnectorsBlockProps } from './ConnectorsBlock';

type Element = { type: unknown; props: Record<string, unknown> & { children?: unknown } };

// Every element of a rendered tree (without rendering the child components), with the elements of its props
function elements(node: unknown): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!node || typeof node !== 'object' || !('props' in node)) return [];
  const element = node as Element;
  return [element, ...elements(element.props.children), ...elements(element.props.icon)];
}

const wallet = (name: string): GroupedConnector => ({
  name,
  icon: `data:image/svg+xml,${name}`,
  adapters: [OrbitAdapter.EVM],
  connectors: [],
});

const renderBlock = (connectors: GroupedConnector[]) =>
  render((ConnectorsBlock as unknown as { type: { render: (props: ConnectorsBlockProps) => unknown } }).type.render, {
    selectedAdapter: OrbitAdapter.EVM,
    connectors,
    title: 'Installed',
    onClick: vi.fn(),
    setIsConnected: vi.fn(),
    setIsOpen: vi.fn(),
  });

describe('ConnectorsBlock', () => {
  afterEach(() => unmount());

  it.each([
    ['en', defaultLabels],
    ['uk', ukrainianLabels],
  ])('%s: names a wallet icon after the wallet, not its lower-case connector type', (_, labels) => {
    state.labels = labels;
    const tree = renderBlock([wallet('MetaMask'), wallet('Trust Wallet')]);

    const icons = elements(tree).filter((element) => typeof element.props.name === 'string' && 'icon' in element.props);
    expect(icons.map((icon) => icon.props.altText)).toEqual([
      `MetaMask ${labels.walletIcon}`,
      `Trust Wallet ${labels.walletIcon}`,
    ]);
  });

  describe('without `onConnect`', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      state.labels = defaultLabels;
      state.activeConnection = undefined;
      state.connect.mockReset().mockImplementation(async () => {
        state.activeConnection = { isConnected: true, connectorType: 'evm:metamask' };
      });
    });
    afterEach(() => vi.useRealTimers());

    const chooseWallet = (onClick: () => void = () => undefined) => {
      const setIsOpen = vi.fn();
      const setIsConnected = vi.fn();
      const tree = render(
        (ConnectorsBlock as unknown as { type: { render: (props: ConnectorsBlockProps) => unknown } }).type.render,
        {
          selectedAdapter: OrbitAdapter.EVM,
          connectors: [wallet('MetaMask')],
          title: 'Installed',
          onClick,
          setIsConnected,
          setIsOpen,
        },
      );
      const card = elements(tree).find((el) => typeof el.props.onClick === 'function');
      const click = () => void (card!.props.onClick as () => Promise<void>)();
      click();
      return { click, setIsOpen, setIsConnected };
    };

    it('closes the window also when the app shows another screen for the chosen wallet', async () => {
      const { setIsOpen, setIsConnected } = chooseWallet(() => unmount());

      await vi.advanceTimersByTimeAsync(399);
      expect(setIsConnected.mock.calls).toEqual([[true]]);
      expect(setIsOpen).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(setIsOpen.mock.calls).toEqual([[false]]);
      await vi.advanceTimersByTimeAsync(100);
      expect(setIsConnected.mock.calls).toEqual([[true], [false]]);
    });

    it('asks no other wallet while the window closes', async () => {
      const { click } = chooseWallet();
      await vi.advanceTimersByTimeAsync(300);
      click();
      await vi.advanceTimersByTimeAsync(600);

      expect(state.connect).toHaveBeenCalledTimes(1);
    });
  });
});

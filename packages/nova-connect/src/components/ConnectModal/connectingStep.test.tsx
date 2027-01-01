import { AnimatedHeight, ExternalLinkIcon } from '@tuwaio/nova-core';
import { normalizeError, OrbitAdapter } from '@tuwaio/orbit-core';
import { SIGN_IN_INTERRUPTED } from '@tuwaio/siwx-react';
import { motion } from 'framer-motion';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { germanLabels } from '../../i18n/de';
import { defaultLabels } from '../../i18n/en';
import { spanishLabels } from '../../i18n/es';
import { italianLabels } from '../../i18n/it';
import type { NovaConnectLabels } from '../../i18n/types';
import { ukrainianLabels } from '../../i18n/ua';
import { chineseLabels } from '../../i18n/zh';
import { render, unmount } from '../../testing/hookHarness';
import { SignInNotConfirmedError } from '../../utils/isSignInNotConfirmed';

vi.mock('react', async (importOriginal) => {
  const { hooks } = await import('../../testing/hookHarness');
  // `useContext` reads the Satellite store context, not used here
  return { ...(await importOriginal<typeof import('react')>()), ...hooks, useContext: () => state.context };
});

const { state } = vi.hoisted(() => ({
  state: {
    labels: undefined as unknown as NovaConnectLabels,
    modal: {} as Record<string, unknown>,
    context: null as { isWaitingForSignature?: boolean } | null,
    connectionError: undefined as unknown,
  },
}));

const play = vi.hoisted(() => vi.fn());
vi.mock('@tuwaio/nova-core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tuwaio/nova-core')>()),
  useNovaSounds: () => play,
}));

vi.mock('../../hooks', () => ({
  useNovaConnectLabels: () => state.labels,
  useNovaConnect: () => state.modal,
}));
vi.mock('../../hooks/useNovaConnectLabels', () => ({ useNovaConnectLabels: () => state.labels }));
vi.mock('../../satellite', () => ({
  SatelliteStoreContext: {},
  useSatelliteConnectStore: (selector: (store: Record<string, unknown>) => unknown) =>
    selector({ connectionError: state.connectionError, getConnectors: () => ({ evm: [] }), connect: vi.fn() }),
}));

import type { GroupedConnector } from '../../utils/getGroupedConnectors';
import { Connecting, type ConnectingProps } from './Connecting';
import { ConnectModal } from './ConnectModal';

type Element = { type: unknown; props: Record<string, unknown> & { children?: unknown } };

// Every element of a rendered tree (without rendering the child components)
function elements(node: unknown): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!node || typeof node !== 'object' || !('props' in node)) return [];
  const element = node as Element;
  return [element, ...elements(element.props.children)];
}

const text = (node: unknown): string =>
  Array.isArray(node)
    ? node.map(text).join('')
    : typeof node === 'string'
      ? node
      : node && typeof node === 'object' && 'props' in node
        ? text((node.props as { children?: unknown }).children)
        : '';

const named = (tree: unknown, name: string) =>
  elements(tree).find((element) => (element.type as { displayName?: string })?.displayName === name);

const wallet = (name: string): GroupedConnector => ({
  name,
  icon: `data:image/svg+xml,${name}`,
  adapters: [OrbitAdapter.EVM],
  connectors: [],
});

const renderConnecting = (props: Partial<ConnectingProps>) => {
  const connecting = (Connecting as unknown as { type: { render: (props: ConnectingProps) => unknown } }).type.render;
  return render(connecting, {
    activeConnector: 'metamask',
    selectedAdapter: OrbitAdapter.EVM,
    connectors: [wallet('MetaMask')],
    isConnected: false,
    ...props,
  });
};

const heading = (tree: unknown) =>
  text(elements(tree).find((element) => element.props.id === 'connecting-message')?.props.children);

describe('the connecting step', () => {
  beforeEach(() => {
    state.labels = defaultLabels;
    state.context = null;
    state.connectionError = undefined;
  });
  afterEach(() => {
    unmount();
    vi.unstubAllGlobals();
  });

  // A person who signed out while the wallet asked for the signature read "Connection error"
  it.each([
    ['en', defaultLabels],
    ['uk', ukrainianLabels],
    ['zh', chineseLabels],
  ])('%s: says that a sign-in interrupted by a sign-out is cancelled, not that it cannot connect', (_, labels) => {
    state.labels = labels;
    state.connectionError = { message: SIGN_IN_INTERRUPTED, raw: { originalType: 'Error' } };

    const tree = renderConnecting({});
    expect(heading(tree)).toBe(labels.cancelled);
    const words = elements(tree).map((element) => text(element.props.children));
    expect(words.join(' ')).not.toContain(labels.cannotConnectWallet);
    expect(words.join(' ')).not.toContain(labels.connectionError);
    expect(words.join(' ')).not.toContain(SIGN_IN_INTERRUPTED);
  });

  // The owner's pass of the Quasar stand: a sign-in declined in MetaMask read "Connection error · Cannot connect to the
  // wallet", though the wallet had connected and the person had only declined the message. Declining is their action
  it.each([
    ['en', defaultLabels],
    ['uk', ukrainianLabels],
    ['zh', chineseLabels],
  ])('%s: says that the person declined the request in the wallet, not that it cannot connect', (_, labels) => {
    state.labels = labels;
    state.connectionError = { message: 'User rejected the request.', raw: { code: 4001 } };

    const tree = renderConnecting({});
    expect(heading(tree)).toBe(labels.requestDeclined);
    const words = elements(tree).map((element) => text(element.props.children));
    expect(words).toContain(labels.requestDeclinedInWallet);
    expect(words.join(' ')).not.toContain(labels.cannotConnectWallet);
    // Screen readers hear the same
    expect(text(elements(tree).find((element) => element.props.role === 'status')?.props.children)).toContain(
      labels.requestDeclined,
    );
  });

  // The wallet had connected and signed, and the site did not let the person in: "use another connector" sent them away from
  // a wallet that works
  it.each([
    ['en', defaultLabels],
    ['uk', ukrainianLabels],
    ['zh', chineseLabels],
    ['es', spanishLabels],
    ['it', italianLabels],
    ['de', germanLabels],
  ])('%s: says that the site did not confirm the sign-in, not that the wallet cannot connect', (_, labels) => {
    state.labels = labels;
    // In the words of a wallet: the error itself tells whose it is, not its text
    state.connectionError = normalizeError(new SignInNotConfirmedError('User rejected the request.'));

    const tree = renderConnecting({});
    expect(heading(tree)).toBe(labels.signInFailed);
    const words = elements(tree).map((element) => text(element.props.children));
    expect(words).toContain(labels.signInNotConfirmed);
    expect(words.join(' ')).not.toContain(labels.cannotConnectWallet);
    expect(words.join(' ')).not.toContain(labels.connectionError);
    expect(words.join(' ')).not.toContain(labels.requestDeclined);
    // Screen readers hear the same
    expect(text(elements(tree).find((element) => element.props.role === 'status')?.props.children)).toContain(
      labels.signInFailed,
    );
  });

  // "Гаманець: MetaMask, мережа: evm, стан: error": the hidden line read the values of the code in every language
  it.each([
    ['en', defaultLabels],
    ['uk', ukrainianLabels],
    ['zh', chineseLabels],
  ])('%s: tells a screen reader the network and the state in the words of the language', (_, labels) => {
    state.labels = labels;
    const details = (tree: unknown) =>
      elements(tree)
        .filter((element) => element.type === 'p')
        .map((element) => text(element.props.children))
        .find((line) => line.includes('MetaMask'));
    expect(details(renderConnecting({}))).toBe(
      labels.connectingDetails
        .replace('{wallet}', 'MetaMask')
        .replace('{network}', 'Ethereum')
        .replace('{status}', labels.connecting),
    );
    unmount();
    state.connectionError = { message: 'User rejected the request.', raw: { code: 4001 } };
    expect(details(renderConnecting({}))).toContain(labels.requestDeclined);
    unmount();
    state.connectionError = { message: 'Connector not found.', raw: {} };
    expect(details(renderConnecting({}))).toContain(labels.connectionError);
  });

  it('still says that it cannot connect for another failure', () => {
    state.connectionError = { message: 'Connector not found.', raw: {} };

    const tree = renderConnecting({});
    expect(heading(tree)).toBe(defaultLabels.connectionError);
    expect(elements(tree).map((element) => text(element.props.children))).toContain(defaultLabels.cannotConnectWallet);
  });

  // The wallet waits at the gate of the sign-in: a window that said "connecting" gave no reason to look at the wallet
  it.each([
    ['en', defaultLabels, 'Sign the message in your wallet'],
    ['uk', ukrainianLabels, 'Підпишіть повідомлення в гаманці'],
    ['zh', chineseLabels, '请在钱包中签署消息'],
  ])('%s: says what the wallet is waiting for while it is asked to sign in', (_, labels, expected) => {
    state.labels = labels;
    state.context = { isWaitingForSignature: true };

    expect(heading(renderConnecting({}))).toBe(expected);
  });

  it('works without the provider, which is not needed for the step on its own', () => {
    state.context = null;

    expect(heading(renderConnecting({}))).toBe('Connecting to MetaMask...');
  });

  it.each([
    ['en', defaultLabels, 'Connecting to MetaMask...'],
    ['uk', ukrainianLabels, 'Підключення до MetaMask...'],
    ['zh', chineseLabels, '正在连接至 MetaMask...'],
  ])('%s: names the wallet as the header does, not by its connector type', (_, labels, expected) => {
    state.labels = labels;
    // The connector type kept by the modal (`formatConnectorName` of the wallet name)
    const tree = renderConnecting({ activeConnector: 'metamask' });

    expect(heading(tree)).toBe(expected);
    const all = elements(tree)
      .map((element) => text(element.props.children))
      .join(' ');
    expect(all).not.toMatch(/metamask/);
  });

  it.each([
    // `Base Account` is `coinbase`, `Coinbase Wallet` is `coinbasewallet`
    ['coinbase', [wallet('Coinbase Wallet'), wallet('Base Account')], 'Base Account'],
    ['safe', [wallet('SafePal'), wallet('Safe')], 'Safe'],
    ['metamask', [wallet('MetaMask Flask'), wallet('MetaMask')], 'MetaMask'],
  ])('`%s` is the wallet whose connector type is exactly it, not one that contains it', (type, connectors, name) => {
    const tree = renderConnecting({ activeConnector: type, connectors });

    expect(heading(tree)).toBe(`Connecting to ${name}...`);
    const icon = elements(tree).find((element) => typeof element.props.altText === 'string');
    expect(icon?.props.icon).toBe(`data:image/svg+xml,${name}`);
    expect(icon?.props.altText).toBe(`${name} ${defaultLabels.walletIcon}`);
  });

  it('falls back to a wallet whose connector type contains the active one', () => {
    const tree = renderConnecting({ activeConnector: 'trust', connectors: [wallet('Trust Wallet Extension')] });
    expect(heading(tree)).toBe('Connecting to Trust Wallet Extension...');
  });

  it.each([
    [OrbitAdapter.EVM, 'impersonatedwallet'],
    [OrbitAdapter.SOLANA, 'impersonatedwallet'],
    [OrbitAdapter.EVM, 'impersonated'],
    [OrbitAdapter.SOLANA, 'solana:impersonatedwallet'],
  ])(
    'strips stale connector icons for %s impersonated wallet (%s) during connecting state',
    (adapter, activeConnector) => {
      const staleConnector: GroupedConnector = {
        name: 'Impersonated Connector',
        icon: 'data:image/svg+xml;base64,OLD_EYE',
        adapters: [adapter],
        connectors: [],
      };
      const tree = renderConnecting({
        activeConnector,
        selectedAdapter: adapter,
        connectors: [staleConnector],
      });
      const iconEl = elements(tree).find((element) => typeof element.props.altText === 'string');
      expect(iconEl).toBeDefined();
      expect(iconEl?.props.icon).toBeUndefined();
      expect(iconEl?.props.name).toBe('impersonatedwallet');
    },
  );

  it('keeps invoking onStateChange, onSuccess, and onError after activeConnector is cleared and set again', () => {
    const onStateChange = vi.fn();
    const onSuccess = vi.fn();
    const onError = vi.fn();
    const customization = { handlers: { onStateChange, onSuccess, onError } };

    renderConnecting({ activeConnector: 'metamask', isConnected: false, customization });
    expect(onStateChange).toHaveBeenCalledWith('connecting', expect.objectContaining({ activeConnector: 'metamask' }));

    onStateChange.mockClear();
    // Clearing activeConnector must reset previous state without marking the mounted component unmounted
    renderConnecting({ activeConnector: undefined, isConnected: false, customization });
    expect(onStateChange).not.toHaveBeenCalled();

    // Selecting a connector again must fire state callbacks normally
    renderConnecting({ activeConnector: 'metamask', isConnected: false, customization });
    expect(onStateChange).toHaveBeenCalledWith('connecting', expect.objectContaining({ activeConnector: 'metamask' }));

    renderConnecting({ activeConnector: 'metamask', isConnected: true, customization });
    expect(onSuccess).toHaveBeenCalledTimes(1);

    state.connectionError = { message: 'Failed', raw: {} };
    renderConnecting({ activeConnector: 'metamask', isConnected: false, customization });
    expect(onError).toHaveBeenCalledTimes(1);
  });

  // The modal on the wallet list
  const openModal = () => {
    state.modal = {
      isConnectModalOpen: true,
      connectModalContentType: 'connectors',
      selectedAdapter: OrbitAdapter.EVM,
      setIsConnectModalOpen: vi.fn(),
      setConnectModalContentType: vi.fn(),
      setActiveConnector: vi.fn(),
      setImpersonatedAddress: vi.fn(),
      setIsConnected: vi.fn(),
      setSelectedAdapter: vi.fn(),
    };
    const modal = (ConnectModal as unknown as { type: (props: object) => unknown }).type;
    const tree = render(modal, {});
    return { modal, tree };
  };

  const show = (modal: (props: object) => unknown, screen: Record<string, unknown>) => {
    state.modal = { ...state.modal, ...screen };
    return render(modal, {});
  };

  it('has no layout animation around its screens: the window is never stretched for a frame after a size change', () => {
    const { tree } = openModal();

    expect(elements(tree).filter((element) => 'layout' in element.props)).toEqual([]);
    const wrapper = elements(tree).find((element) => element.type === motion.div);
    // A layout root: what the indicator of the network tabs measures against in a fixed window
    expect(wrapper?.props.layoutRoot).toBe(true);
    expect(wrapper?.props.transition).toBeUndefined();
  });

  // These two lead to another site, and said so neither by eye nor by ear
  it.each(['getWallet', 'about'])('shows that the action of the %s screen leads away, and plays it', (screen) => {
    const open = vi.fn();
    vi.stubGlobal('window', { open });
    play.mockClear();
    const { modal } = openModal();
    const tree = show(modal, { connectModalContentType: screen });
    const action = elements(tree).find((element) => 'buttonConfig' in element.props)!;

    expect(elements(action.props.children).some((element) => element.type === ExternalLinkIcon)).toBe(true);

    (action.props.onClick as () => void)();
    expect(play).toHaveBeenCalledWith('externalLink');
    expect(open).toHaveBeenCalledOnce();
  });

  it.each(['connectors', 'network', 'connecting'])(
    'takes the height of its content on the %s screen: no empty space stays in the window',
    (screen) => {
      const { modal } = openModal();
      const tree = show(modal, { connectModalContentType: screen, activeConnector: 'metamask' });

      expect(String(named(tree, 'DefaultModalContainer')?.props.className)).not.toContain('min-h-');
      expect(named(tree, 'DefaultModalContainer')?.props.style).toBeUndefined();
      expect(String(named(tree, 'DefaultMainContent')?.props.className)).not.toContain('flex-1');
    },
  );

  it('keeps its top edge in place and lets the body glide: nothing jumps when the height changes', () => {
    const { tree } = openModal();

    const dialog = elements(tree).find((element) => 'anchorTop' in element.props);
    expect(dialog?.props.anchorTop).toBe(true);
    expect(dialog?.props.animateHeight).toBe(false);

    const body = elements(tree).find((element) => element.type === AnimatedHeight);
    expect(named(body?.props.children, 'DefaultMainContent')).toBeDefined();
  });
});

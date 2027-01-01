import { OrbitAdapter } from '@tuwaio/orbit-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { defaultLabels } from '../../i18n/en';
import { render, unmount } from '../../testing/hookHarness';

const { state } = vi.hoisted(() => ({
  state: {
    modal: {} as Record<string, unknown>,
    wallets: { evm: [], solana: [] } as Record<'evm' | 'solana', { name: string; adapter: string }[]>,
    listeners: new Set<() => void>(),
    store: {} as Record<string, unknown>,
  },
}));

vi.mock('react', async (importOriginal) => {
  const { hooks } = await import('../../testing/hookHarness');
  return {
    ...(await importOriginal<typeof import('react')>()),
    ...hooks,
    useContext: () => ({ getState: () => state.store }),
  };
});

// The store of a page whose wagmi config is not hydrated yet when the modal opens: Solana wallets only
const storeState = {
  connectionError: undefined as unknown,
  connecting: false,
  connect: vi.fn(),
  resetConnectionError: vi.fn(),
  activeConnection: undefined as Record<string, unknown> | undefined,
  getConnectors: () => ({ evm: [...state.wallets.evm], solana: [...state.wallets.solana] }),
  watchConnectors: (onChange: () => void) => {
    state.listeners.add(onChange);
    return () => {
      state.listeners.delete(onChange);
    };
  },
};
state.store = storeState;

vi.mock('../../hooks', () => ({
  useNovaConnectLabels: () => defaultLabels,
  useNovaConnect: () => state.modal,
}));
vi.mock('../../hooks/useNovaConnectLabels', () => ({ useNovaConnectLabels: () => defaultLabels }));
vi.mock('../../satellite', () => ({
  SatelliteStoreContext: {},
  useSatelliteConnectStore: (selector: (store: Record<string, unknown>) => unknown) => selector(storeState),
}));

import { Connecting } from './Connecting';
import { ConnectModal } from './ConnectModal';
import { ConnectorsSelections } from './ConnectorsSelections';
import { NetworkSelections } from './NetworkSelections';
import { NetworkTabs } from './NetworkTabs';

type Element = { type: unknown; props: Record<string, unknown> & { children?: unknown } };

// Every element of a rendered tree (without rendering the child components)
function elements(node: unknown): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!node || typeof node !== 'object' || !('props' in node)) return [];
  const element = node as Element;
  return [element, ...elements(element.props.children)];
}

const modal = (ConnectModal as unknown as { type: (props: object) => unknown }).type;
const ofType = (tree: unknown, type: unknown) => elements(tree).find((element) => element.type === type);
const walletNames = (tree: unknown) =>
  (ofType(tree, ConnectorsSelections)?.props.connectors as { name: string }[] | undefined)?.map(({ name }) => name);

const setOpen = (isConnectModalOpen: boolean) => {
  state.modal = { ...state.modal, isConnectModalOpen };
};

describe('ConnectModal wallet list', () => {
  beforeEach(() => {
    state.wallets = {
      evm: [],
      solana: [{ name: 'Phantom', adapter: OrbitAdapter.SOLANA }],
    };
    state.listeners.clear();
    state.modal = {
      isConnectModalOpen: false,
      connectModalContentType: 'connectors',
      selectedAdapter: undefined,
      setIsConnectModalOpen: vi.fn(),
      setConnectModalContentType: vi.fn(),
      setActiveConnector: vi.fn(),
      setImpersonatedAddress: vi.fn(),
      setIsConnected: vi.fn(),
      setSelectedAdapter: vi.fn(),
    };
  });
  afterEach(() => unmount());

  it('shows the wallets added after it opened, and follows them only while open', () => {
    render(modal, {});
    expect(state.listeners.size).toBe(0);

    setOpen(true);
    let tree = render(modal, {});
    expect(walletNames(tree)).toEqual(['Phantom']);
    expect(state.listeners.size).toBe(1);

    // wagmi adds the installed EIP-6963 wallets once the config is hydrated, after the modal opened
    state.wallets.evm = [
      { name: 'MetaMask', adapter: OrbitAdapter.EVM },
      { name: 'Rabby', adapter: OrbitAdapter.EVM },
    ];
    state.listeners.forEach((onChange) => onChange());
    tree = render(modal, {});
    expect(walletNames(tree)).toEqual(['MetaMask', 'Phantom', 'Rabby']);
    expect(ofType(tree, NetworkTabs)?.props.networks).toEqual([OrbitAdapter.EVM, OrbitAdapter.SOLANA]);

    setOpen(false);
    render(modal, {});
    expect(state.listeners.size).toBe(0);
  });

  it('keeps the same wallet list between renders while the wallets stay the same', () => {
    setOpen(true);
    const first = ofType(render(modal, {}), ConnectorsSelections)?.props.connectors;

    // The store reports a change without new wallets (wagmi's `hydrate` always sets a new array)
    state.listeners.forEach((onChange) => onChange());
    const second = ofType(render(modal, {}), ConnectorsSelections)?.props.connectors;

    expect(second).toBe(first);
  });
});

describe('ConnectModal timers and back navigation', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    storeState.connect.mockReset();
    storeState.resetConnectionError.mockReset();
    storeState.connectionError = undefined;
    storeState.connecting = false;
    storeState.activeConnection = undefined;
    state.wallets = {
      evm: [{ name: 'MetaMask', adapter: OrbitAdapter.EVM }],
      solana: [],
    };
    state.modal = {
      isConnectModalOpen: true,
      connectModalContentType: 'connecting',
      selectedAdapter: OrbitAdapter.EVM,
      activeConnector: 'metamask',
      impersonatedAddress: '',
      justConnected: false,
      setIsConnectModalOpen: vi.fn(),
      setConnectModalContentType: vi.fn(),
      setActiveConnector: vi.fn(),
      setImpersonatedAddress: vi.fn(),
      setIsConnected: vi.fn(),
      setSelectedAdapter: vi.fn(),
    };
  });

  afterEach(() => {
    unmount();
    vi.useRealTimers();
  });

  it('calls resetConnectionError when navigating back', () => {
    const tree = render(modal, {});
    const backBtn = elements(tree).find((el) => el.props['aria-label'] === defaultLabels.backToPreviousStep);
    expect(backBtn).toBeDefined();

    (backBtn!.props.onClick as () => void)();
    expect(storeState.resetConnectionError).toHaveBeenCalledTimes(1);
  });

  it('says that the wallet is connected only once it is, not while it is asked', () => {
    const isConnectedOnScreen = () => ofType(render(modal, {}), Connecting)?.props.isConnected;

    expect(isConnectedOnScreen()).toBe(false);
    state.modal = { ...state.modal, justConnected: true };
    expect(isConnectedOnScreen()).toBe(true);
  });

  type Mock = ReturnType<typeof vi.fn>;
  const calls = (name: 'setIsConnected' | 'setIsConnectModalOpen') =>
    (state.modal[name] as Mock).mock.calls.map(([value]) => value);

  /**
   * Chooses the wallet on the screen of networks. The wallet answers with `confirm`, as in the Satellite store: the
   * wallet chosen last becomes the active one, and one left behind for another wallet does not.
   */
  let chosen = 0;
  const choose = (tree: unknown, connectorType: string) => {
    const choice = ++chosen;
    let answer!: () => void;
    storeState.connecting = true;
    storeState.connect.mockImplementationOnce(() => new Promise<void>((resolve) => (answer = resolve)));
    const { onClick } = ofType(tree, NetworkSelections)!.props;
    void (onClick as (adapter: OrbitAdapter, connectorType: string) => Promise<void>)(OrbitAdapter.EVM, connectorType);
    return {
      confirm: () => {
        if (choice === chosen) {
          storeState.connecting = false;
          storeState.activeConnection = { isConnected: true, connectorType };
        }
        answer();
      },
    };
  };

  /** The window on the screen of networks, with the calls of its opening forgotten. */
  const openOnNetworks = () => {
    state.modal = { ...state.modal, connectModalContentType: 'network' };
    const tree = render(modal, {});
    (state.modal.setIsConnected as Mock).mockClear();
    return tree;
  };
  const press = (tree: unknown, label: string) =>
    (elements(tree).find((el) => el.props['aria-label'] === label)!.props.onClick as () => void)();
  const showWindow = (isOpen: boolean) => {
    setOpen(isOpen);
    return render(modal, {});
  };

  it('closes 400 ms after the wallet has connected, and says "just connected" for 500 ms', async () => {
    const tree = openOnNetworks();
    choose(tree, 'evm:metamask').confirm();

    await vi.advanceTimersByTimeAsync(399);
    expect(calls('setIsConnectModalOpen')).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls('setIsConnectModalOpen')).toEqual([false]);

    // The provider closes the window: this is not the end of "just connected"
    showWindow(false);
    expect(calls('setIsConnected')).toEqual([true]);
    await vi.advanceTimersByTimeAsync(100);
    expect(calls('setIsConnected')).toEqual([true, false]);
  });

  // The request stays open in the wallet, whatever the person does in the window
  it('closes when the wallet is confirmed after Back', async () => {
    const tree = openOnNetworks();
    const wallet = choose(tree, 'evm:metamask');
    press(tree, defaultLabels.backToPreviousStep);
    wallet.confirm();
    await vi.advanceTimersByTimeAsync(500);

    expect(calls('setIsConnectModalOpen')).toEqual([false]);
    expect(calls('setIsConnected')).toEqual([true, false]);
  });

  it('closes when the wallet is confirmed after the window was closed and opened again', async () => {
    const tree = openOnNetworks();
    const wallet = choose(tree, 'evm:metamask');
    showWindow(false);
    showWindow(true);
    (state.modal.setIsConnected as Mock).mockClear();
    wallet.confirm();
    await vi.advanceTimersByTimeAsync(500);

    expect(calls('setIsConnectModalOpen')).toEqual([false]);
    expect(calls('setIsConnected')).toEqual([true, false]);
  });

  it('stays open for the wallet chosen after another one, which answers late', async () => {
    const tree = openOnNetworks();
    // Connected before the window opened: an active wallet alone says nothing of the ones chosen here
    storeState.activeConnection = { isConnected: true, connectorType: 'evm:coinbase' };
    const first = choose(tree, 'evm:metamask');
    press(tree, defaultLabels.backToPreviousStep);
    const second = choose(tree, 'evm:rabbywallet');
    first.confirm();
    await vi.advanceTimersByTimeAsync(600);
    expect(calls('setIsConnectModalOpen')).toEqual([]);
    expect(calls('setIsConnected')).toEqual([]);

    second.confirm();
    await vi.advanceTimersByTimeAsync(500);
    expect(calls('setIsConnectModalOpen')).toEqual([false]);
  });

  it('is not closed by the wallet of the window before it', async () => {
    const tree = openOnNetworks();
    choose(tree, 'evm:metamask').confirm();
    await vi.advanceTimersByTimeAsync(100);
    showWindow(false);
    showWindow(true);
    await vi.advanceTimersByTimeAsync(600);

    expect(calls('setIsConnectModalOpen')).toEqual([]);
  });

  it('leaves neither an open window nor "just connected" in the provider when it goes away meanwhile', async () => {
    const tree = openOnNetworks();
    choose(tree, 'evm:metamask').confirm();
    await vi.advanceTimersByTimeAsync(100);
    unmount();
    await vi.advanceTimersByTimeAsync(400);

    expect(calls('setIsConnectModalOpen')).toEqual([false]);
    expect(calls('setIsConnected')).toEqual([true, false]);
  });
});

describe('ConnectModal impersonation flow', () => {
  const VALID_SOLANA = 'So11111111111111111111111111111111111111112';
  const VALID_EVM = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';
  const originalWindow = globalThis.window;

  function createMemoryStorage() {
    const map = new Map<string, string>();
    return {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => {
        map.set(key, value);
      },
      removeItem: (key: string) => {
        map.delete(key);
      },
      clear: () => {
        map.clear();
      },
      key: (index: number) => Array.from(map.keys())[index] ?? null,
      get length() {
        return map.size;
      },
    };
  }

  beforeEach(() => {
    const localStorage = createMemoryStorage();
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      writable: true,
      value: { localStorage },
    });
    storeState.connect.mockReset();
    storeState.resetConnectionError.mockReset();
    storeState.connectionError = undefined;
    storeState.activeConnection = undefined;
    state.wallets = {
      evm: [{ name: 'Impersonated Connector', adapter: OrbitAdapter.EVM }],
      solana: [{ name: 'Impersonated Connector', adapter: OrbitAdapter.SOLANA }],
    };
    state.listeners.clear();
    state.modal = {
      isConnectModalOpen: true,
      connectModalContentType: 'impersonate',
      selectedAdapter: OrbitAdapter.SOLANA,
      activeConnector: 'impersonatedwallet',
      impersonatedAddress: VALID_SOLANA,
      justConnected: false,
      setIsConnectModalOpen: vi.fn(),
      setConnectModalContentType: vi.fn(),
      setActiveConnector: vi.fn(),
      setImpersonatedAddress: vi.fn(),
      setIsConnected: vi.fn(),
      setSelectedAdapter: vi.fn(),
    };
  });

  afterEach(() => {
    unmount();
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        writable: true,
        value: originalWindow,
      });
    }
  });

  const findActionButton = (tree: unknown) =>
    elements(tree).find((el) => 'buttonConfig' in el.props && typeof el.props.onClick === 'function');

  it('stores a valid Solana address under satellite-connect:impersonatedSolanaAddress and connects solana:impersonatedwallet', async () => {
    const tree = render(modal, { solanaRPCUrls: { devnet: 'https://api.devnet.solana.com' } });
    const button = findActionButton(tree);
    expect(button).toBeDefined();
    expect(button?.props.disabled).toBe(false);

    await (button?.props.onClick as () => Promise<void>)();

    expect(globalThis.window.localStorage.getItem('satellite-connect:impersonatedSolanaAddress')).toBe(VALID_SOLANA);
    expect(globalThis.window.localStorage.getItem('satellite-connect:impersonatedAddress')).toBeNull();
    expect(state.modal.setConnectModalContentType).toHaveBeenCalledWith('connecting');
    expect(storeState.connect).toHaveBeenCalledWith({
      connectorType: 'solana:impersonatedwallet',
      chainId: 'devnet',
    });
  });

  it('rejects EVM addresses on the Solana impersonate screen without writing storage or connecting', async () => {
    state.modal.impersonatedAddress = VALID_EVM;

    const tree = render(modal, { solanaRPCUrls: { devnet: 'https://api.devnet.solana.com' } });
    const button = findActionButton(tree);
    expect(button?.props.disabled).toBe(true);

    await (button?.props.onClick as () => Promise<void>)();

    expect(globalThis.window.localStorage.getItem('satellite-connect:impersonatedSolanaAddress')).toBeNull();
    expect(globalThis.window.localStorage.getItem('satellite-connect:impersonatedAddress')).toBeNull();
    expect(storeState.connect).not.toHaveBeenCalled();
  });

  it('keeps EVM impersonate writing satellite-connect:impersonatedAddress and connecting evm:impersonatedwallet', async () => {
    state.modal.selectedAdapter = OrbitAdapter.EVM;
    state.modal.impersonatedAddress = VALID_EVM;

    const tree = render(modal, { appChains: [{ id: 1 }] });
    const button = findActionButton(tree);
    expect(button?.props.disabled).toBe(false);

    await (button?.props.onClick as () => Promise<void>)();

    expect(globalThis.window.localStorage.getItem('satellite-connect:impersonatedAddress')).toBe(VALID_EVM);
    expect(globalThis.window.localStorage.getItem('satellite-connect:impersonatedSolanaAddress')).toBeNull();
    expect(storeState.connect).toHaveBeenCalledWith({
      connectorType: 'evm:impersonatedwallet',
      chainId: 1,
    });
  });

  it('routes multi-network Impersonated Connector through network selection and opens impersonate for the chosen network', async () => {
    state.modal.connectModalContentType = 'connectors';
    state.modal.selectedAdapter = undefined;

    const connectorsTree = render(modal, {
      appChains: [{ id: 1 }],
      solanaRPCUrls: { devnet: 'https://api.devnet.solana.com' },
    });
    const selections = ofType(connectorsTree, ConnectorsSelections);
    const onClick = selections?.props.onClick as (connector: { name: string; adapters: OrbitAdapter[] }) => void;

    onClick({ name: 'Impersonated Connector', adapters: [OrbitAdapter.EVM, OrbitAdapter.SOLANA] });
    expect(state.modal.setConnectModalContentType).toHaveBeenCalledWith('network');

    state.modal.connectModalContentType = 'network';
    state.modal.activeConnector = 'impersonatedwallet';
    const networkTree = render(modal, {
      appChains: [{ id: 1 }],
      solanaRPCUrls: { devnet: 'https://api.devnet.solana.com' },
    });
    const networkSelections = elements(networkTree).find((el) => el.props.activeConnector === 'impersonatedwallet');
    await (networkSelections?.props.onClick as (adapter: OrbitAdapter, connectorType: string) => Promise<void>)(
      OrbitAdapter.SOLANA,
      'solana:impersonatedwallet',
    );

    expect(state.modal.setSelectedAdapter).toHaveBeenCalledWith(OrbitAdapter.SOLANA);
    expect(state.modal.setConnectModalContentType).toHaveBeenCalledWith('impersonate');
    expect(storeState.connect).not.toHaveBeenCalled();
  });
});

describe('ConnectModal action guards, labels, and programmatic close', () => {
  const VALID_EVM = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';

  beforeEach(() => {
    storeState.connect.mockReset();
    storeState.resetConnectionError.mockReset();
    storeState.connectionError = undefined;
    storeState.connecting = false;
    storeState.activeConnection = undefined;
    state.wallets = { evm: [], solana: [] };
    state.listeners.clear();
    state.modal = {
      isConnectModalOpen: true,
      connectModalContentType: 'connectors',
      selectedAdapter: undefined,
      activeConnector: undefined,
      impersonatedAddress: '',
      justConnected: false,
      setIsConnectModalOpen: vi.fn(),
      setConnectModalContentType: vi.fn(),
      setActiveConnector: vi.fn(),
      setImpersonatedAddress: vi.fn(),
      setIsConnected: vi.fn(),
      setSelectedAdapter: vi.fn(),
    };
  });

  afterEach(() => {
    unmount();
    vi.unstubAllGlobals();
  });

  const findActionButton = (tree: unknown) =>
    elements(tree).find((el) => 'buttonConfig' in el.props && typeof el.props.onClick === 'function');

  it.each(['getWallet', 'about'] as const)(
    'does not call window.open on %s when no network URL is available',
    (screen) => {
      const open = vi.fn();
      vi.stubGlobal('window', { open });
      // Empty connectors and undefined selectedAdapter -> getNetworkData returns undefined
      storeState.getConnectors = () => ({}) as never;
      try {
        state.modal = { ...state.modal, connectModalContentType: screen, selectedAdapter: undefined };
        const tree = render(modal, {});
        const actionBtn = findActionButton(tree);
        expect(actionBtn).toBeDefined();

        (actionBtn!.props.onClick as () => void)();
        expect(open).not.toHaveBeenCalled();
      } finally {
        storeState.getConnectors = () => ({ evm: [...state.wallets.evm], solana: [...state.wallets.solana] });
      }
    },
  );

  it('recomputes bottom button handler when activeConnection becomes connected', async () => {
    state.modal = {
      ...state.modal,
      connectModalContentType: 'impersonate',
      selectedAdapter: OrbitAdapter.EVM,
      activeConnector: 'impersonatedwallet',
      impersonatedAddress: VALID_EVM,
    };
    const stableCustomization = { handlers: {} };
    // Keep same props and handlers object identity so useCallback must depend on activeConnection
    const props = { appChains: [{ id: 1 }], customization: stableCustomization };
    render(modal, props);

    // Wallet becomes connected while modal stays on impersonate screen
    storeState.activeConnection = { isConnected: true };
    const tree = render(modal, props);
    const button = findActionButton(tree);
    expect(button).toBeDefined();

    await (button!.props.onClick as () => Promise<void>)();
    expect(storeState.connect).not.toHaveBeenCalled();
  });

  it('disables Try again and uses labels.loading while connecting is true', async () => {
    storeState.connectionError = { message: 'Failed', raw: {} };
    storeState.connecting = true;
    state.modal = {
      ...state.modal,
      connectModalContentType: 'connecting',
      selectedAdapter: OrbitAdapter.EVM,
      activeConnector: 'metamask',
    };

    const tree = render(modal, {});
    const actionBtn = findActionButton(tree);
    expect(actionBtn).toBeDefined();
    expect(actionBtn?.props.disabled).toBe(true);
    expect(actionBtn?.props.loading).toBe(true);

    // Render DefaultActionButton directly to check localized loading text (not hardcoded 'Loading...')
    const renderedButton = (actionBtn!.type as { render: (p: Record<string, unknown>, ref: null) => Element }).render(
      actionBtn!.props,
      null,
    );
    expect(renderedButton.props.children).toBe(defaultLabels.loading);
    expect(renderedButton.props.children).not.toBe('Loading...');

    await (actionBtn!.props.onClick as () => Promise<void>)();
    expect(storeState.connect).not.toHaveBeenCalled();
  });

  it('resets connectionError when ConnectModal is closed programmatically', () => {
    storeState.connectionError = { message: 'Failed', raw: {} };
    state.modal = { ...state.modal, isConnectModalOpen: true };
    render(modal, {});
    storeState.resetConnectionError.mockClear();

    // Programmatic close: prop flips true -> false without invoking Dialog onOpenChange
    state.modal = { ...state.modal, isConnectModalOpen: false };
    render(modal, {});

    expect(storeState.resetConnectionError).toHaveBeenCalledTimes(1);
  });
});

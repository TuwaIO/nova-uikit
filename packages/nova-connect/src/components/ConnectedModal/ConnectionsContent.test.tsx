import { normalizeError } from '@tuwaio/orbit-core';
import { SIGN_IN_INTERRUPTED } from '@tuwaio/siwx-react';
import { isValidElement, type ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { germanLabels } from '../../i18n/de';
import { defaultLabels } from '../../i18n/en';
import { spanishLabels } from '../../i18n/es';
import { italianLabels } from '../../i18n/it';
import { ukrainianLabels } from '../../i18n/ua';
import { chineseLabels } from '../../i18n/zh';
import { SignInNotConfirmedError } from '../../utils/isSignInNotConfirmed';

// The recent wallets list (the only array state of the component) can be preset by a test
let recentList: unknown[] | undefined;
const stateSetters: ReturnType<typeof vi.fn>[] = [];
const effectCleanups: Array<() => void> = [];

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useState: (initial: unknown) => {
    const setter = vi.fn();
    stateSetters.push(setter);
    return [Array.isArray(initial) && recentList ? recentList : initial, setter];
  },
  useEffect: (effect: () => unknown) => {
    const cleanup = effect();
    if (typeof cleanup === 'function') effectCleanups.push(cleanup as () => void);
  },
  useCallback: (fn: unknown) => fn,
  useMemo: (fn: () => unknown) => fn(),
  useRef: (initial: unknown) => ({ current: initial }),
  useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
  useContext: () => ({ getState: () => storeState }),
}));

vi.mock('../../hooks', () => ({
  useNovaConnectLabels: () => labels,
  useNovaConnect: () => ({ setIsConnectModalOpen: vi.fn(), appChains: [{ id: 137 }] }),
  useGetWalletNameAndAvatar: () => ({ ensNameAbbreviated: undefined }),
}));

let storeState: Record<string, unknown> = {};
let labels = defaultLabels;

vi.mock('../../satellite', () => ({
  SatelliteStoreContext: {},
  useSatelliteConnectStore: (selector: (state: Record<string, unknown>) => unknown) => selector(storeState),
}));

// The hook of nova-core runs the React of its own build
vi.mock('@tuwaio/nova-core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tuwaio/nova-core')>()),
  useCopyToClipboard: () => ({ copy: vi.fn(), isCopied: false }),
}));

import { ConnectionsContent } from './ConnectionsContent';

const connection = {
  connectorType: 'evm:metamask',
  address: '0x1234567890123456789012345678901234567890',
  chainId: 1,
  isConnected: true,
};

type Element = ReactElement<Record<string, unknown> & { children?: unknown }>;

// Direct children of an element, without `false` and `null`
const childrenOf = (element: Element): Element[] =>
  ([] as unknown[]).concat(element.props.children).flat().filter(isValidElement) as Element[];

// The connected wallets, the active one first, as the screen passes them to their rows
const rowsFor = (...connections: (typeof connection)[]): Element[] => {
  storeState.connections = Object.fromEntries(connections.map((item) => [item.connectorType, item]));
  storeState.activeConnection = connections[0];
  const screen = ConnectionsContent({}) as Element;
  return childrenOf(childrenOf(screen).find((child) => 'count' in child.props)!);
};

// A row as it is drawn (a `forwardRef` component)
const drawRow = (row: Element): Element =>
  (row.type as unknown as { render: (props: object, ref: null) => Element }).render(row.props, null);

describe('ConnectionsContent', () => {
  beforeEach(() => {
    recentList = undefined;
    stateSetters.length = 0;
    while (effectCleanups.length) effectCleanups.pop()?.();
    labels = defaultLabels;
    storeState = {
      connections: {},
      activeConnection: undefined,
      switchConnection: vi.fn(),
      disconnect: vi.fn(),
      connect: vi.fn(),
      getAdapter: vi.fn(),
      connecting: false,
      getConnectors: () => ({}),
    };
  });

  it('shows the default empty state message without custom labels', () => {
    const element = ConnectionsContent({}) as ReactElement<{ children: ReactElement<{ children: string }> }>;

    expect(isValidElement(element)).toBe(true);
    expect(element.props.children.props.children).toBe('No connections found');
  });

  it('labels the container without custom labels', () => {
    storeState.connections = { [connection.connectorType]: connection };
    storeState.activeConnection = connection;

    const element = ConnectionsContent({}) as ReactElement<{ 'aria-label'?: string }>;

    expect(element.props['aria-label']).toBe('Wallet connections manager');
  });

  it('uses the custom labels', () => {
    const element = ConnectionsContent({
      customization: { labels: { emptyStateMessage: 'Nothing here' } },
    }) as ReactElement<{ children: ReactElement<{ children: string }> }>;

    expect(element.props.children.props.children).toBe('Nothing here');
  });

  // In Ukrainian the button "Відключити" stood past the window of a phone of 320 and of 360 px
  it('takes the disconnect button to the next line when the row of the active wallet has no place for it', () => {
    const row = drawRow(rowsFor(connection)[0]);
    expect(row.props.className).toContain('novacon:flex-wrap');
    const [, content, button] = childrenOf(row);
    // The wallet gives way inside its own place, and the button keeps to the end of the line
    expect(content.props.className).toContain('novacon:min-w-0');
    expect(button.props.className).toContain('novacon:ml-auto');
  });

  // The badge in the corner lay on the end of a name of twenty letters: on the line of text of its box it stood 4 px lower than
  // its place, and 5 px into the name
  it('keeps the name of the active wallet under its badge on a phone', () => {
    const row = drawRow(rowsFor(connection)[0]);
    expect(row.props.className).toContain('novacon:max-[480px]:pt-8');
    const [badge] = childrenOf(row);
    expect(badge.props.className).toContain('novacon:flex');
  });

  // Two labels put together: "Активний Конектори (1)", "Aktiv Konnektoren (1)"
  it.each([
    ['en', defaultLabels],
    ['uk', ukrainianLabels],
    ['zh', chineseLabels],
    ['de', germanLabels],
    ['es', spanishLabels],
    ['it', italianLabels],
  ])('%s: the title of the connected wallets is a label of its own', (_, of) => {
    labels = of;
    storeState.connections = { [connection.connectorType]: connection };
    storeState.activeConnection = connection;
    const section = childrenOf(ConnectionsContent({}) as Element).find((child) => 'count' in child.props)!;
    const [title] = childrenOf(drawRow(section));

    expect(title.type).toBe('h3');
    expect(([] as unknown[]).concat(title.props.children).join('')).toBe(`${of.connectors} (1)`);
  });

  // "Disconnect evm:metamask": the type of the connector, which means nothing to a person
  it('names the wallet a disconnect button disconnects', () => {
    storeState.getConnectors = () => ({ evm: [{ name: 'MetaMask' }, { name: 'Rainbow' }] });
    const rows = rowsFor(connection, { ...connection, connectorType: 'evm:rainbow' });
    const names = rows.map((row) => childrenOf(drawRow(row)).at(-1)!.props['aria-label']);
    expect(names).toEqual(['Disconnect MetaMask', 'Disconnect Rainbow']);
  });

  it('handles the keyboard shortcuts on the container, not on window', async () => {
    storeState.connections = { [connection.connectorType]: connection };
    storeState.activeConnection = connection;
    const disconnect = storeState.disconnect as ReturnType<typeof vi.fn>;

    const element = ConnectionsContent({}) as Element;
    const onKeyDown = element.props.onKeyDown as (event: object) => void;
    expect(typeof onKeyDown).toBe('function');

    const keyEvent = (key: string, modifiers: object) => ({
      key,
      ...modifiers,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    });

    // Ctrl/Cmd + D is the browser bookmark shortcut: not used
    const bookmark = keyEvent('d', { metaKey: true });
    onKeyDown(bookmark);
    expect(bookmark.preventDefault).not.toHaveBeenCalled();

    onKeyDown(keyEvent('Backspace', {}));
    await Promise.resolve();
    expect(disconnect).not.toHaveBeenCalled();

    const shortcut = keyEvent('Backspace', { ctrlKey: true });
    onKeyDown(shortcut);
    await Promise.resolve();
    expect(shortcut.preventDefault).toHaveBeenCalled();
    expect(disconnect).toHaveBeenCalledWith(connection.connectorType);
  });

  it('reconnects a recent wallet on the first chain of the app', async () => {
    recentList = [[connection.connectorType, { address: connection.address, disconnectedTimestamp: 1 }]];
    storeState.getConnectors = () => ({ evm: [{ name: 'MetaMask' }] });
    const connect = storeState.connect as ReturnType<typeof vi.fn>;

    const element = ConnectionsContent({}) as Element;
    const recentSection = childrenOf(element).find((child) => childrenOf(child).length > 0) as Element;
    const [row] = childrenOf(recentSection);

    await (row.props.onConnect as () => Promise<void>)();
    expect(connect).toHaveBeenCalledWith({ connectorType: connection.connectorType, chainId: 137 });
  });

  // `connect` does not reject: screen readers heard that it connected, and `onAfterConnect` ran for a wallet that had not
  it('tells a recent wallet that failed to connect and runs only the error handler', async () => {
    recentList = [[connection.connectorType, { address: connection.address, disconnectedTimestamp: 1 }]];
    storeState.getConnectors = () => ({ evm: [{ name: 'MetaMask' }] });
    storeState.connectionError = { message: 'Connector not found' };
    const onAfterConnect = vi.fn();
    const onConnectError = vi.fn();

    const element = ConnectionsContent({ customization: { handlers: { onAfterConnect, onConnectError } } }) as Element;
    const recentSection = childrenOf(element).find((child) => childrenOf(child).length > 0) as Element;
    const [row] = childrenOf(recentSection);
    await (row.props.onConnect as () => Promise<void>)();

    expect(onAfterConnect).not.toHaveBeenCalled();
    expect(onConnectError).toHaveBeenCalledWith(
      connection.connectorType,
      expect.objectContaining({
        message: 'Connector not found',
      }),
    );
  });

  // The line under the list said "Connection error" of a wallet that had connected and signed
  it.each([
    ['a wallet that did not connect', { message: 'Connector not found', raw: {} }, 'connectionError'],
    [
      'a sign-in the site did not confirm',
      normalizeError(new SignInNotConfirmedError('User rejected the request.')),
      'signInNotConfirmed',
    ],
  ] as const)('says under the list what happened to %s', async (_, connectionError, label) => {
    recentList = [[connection.connectorType, { address: connection.address, disconnectedTimestamp: 1 }]];
    storeState.getConnectors = () => ({ evm: [{ name: 'MetaMask' }] });
    storeState.connectionError = connectionError;
    const onConnectError = vi.fn();

    const element = ConnectionsContent({ customization: { handlers: { onConnectError } } }) as Element;
    const recentSection = childrenOf(element).find((child) => childrenOf(child).length > 0) as Element;
    await (childrenOf(recentSection)[0].props.onConnect as () => Promise<void>)();

    expect(stateSetters.flatMap((setter) => setter.mock.calls.flat())).toContain(label);
    expect(onConnectError).toHaveBeenCalledOnce();
  });

  it.each([
    ['a request declined in the wallet', { message: 'User rejected the request', raw: { code: 4001 } }],
    ['a sign-in interrupted by a sign-out', { message: SIGN_IN_INTERRUPTED, raw: {} }],
  ])('ignores %s when reconnecting a recent wallet without firing onConnectError', async (_, connectionError) => {
    recentList = [[connection.connectorType, { address: connection.address, disconnectedTimestamp: 1 }]];
    storeState.getConnectors = () => ({ evm: [{ name: 'MetaMask' }] });
    storeState.connectionError = connectionError;
    const onAfterConnect = vi.fn();
    const onConnectError = vi.fn();

    const element = ConnectionsContent({ customization: { handlers: { onAfterConnect, onConnectError } } }) as Element;
    const recentSection = childrenOf(element).find((child) => childrenOf(child).length > 0) as Element;
    const [row] = childrenOf(recentSection);
    await (row.props.onConnect as () => Promise<void>)();

    expect(onAfterConnect).not.toHaveBeenCalled();
    expect(onConnectError).not.toHaveBeenCalled();
  });

  it('sets type="button" on every button inside active and recent connector rows', () => {
    const collectButtons = (node: unknown): Element[] => {
      if (Array.isArray(node)) return node.flatMap(collectButtons);
      if (!isValidElement(node)) return [];
      const el = node as Element;
      return [...(el.type === 'button' ? [el] : []), ...collectButtons(el.props.children)];
    };

    storeState.getAdapter = () => ({ getExplorerUrl: (path: string) => `https://etherscan.io${path}` });
    const activeRow = drawRow(rowsFor(connection)[0]);
    const activeButtons = collectButtons(activeRow);
    expect(activeButtons.length).toBe(3);
    for (const btn of activeButtons) expect(btn.props.type).toBe('button');

    recentList = [[connection.connectorType, { address: connection.address, disconnectedTimestamp: 1 }]];
    storeState.connections = {};
    storeState.activeConnection = undefined;
    storeState.getConnectors = () => ({ evm: [{ name: 'MetaMask' }] });
    const element = ConnectionsContent({}) as Element;
    const recentSection = childrenOf(element).find((child) => childrenOf(child).length > 0) as Element;
    const recentRow = drawRow(childrenOf(recentSection)[0]);
    const recentButtons = collectButtons(recentRow);
    expect(recentButtons.length).toBe(2);
    for (const btn of recentButtons) expect(btn.props.type).toBe('button');
  });

  it('awaits disconnect before calling onAfterDisconnect and routes async disconnect failures to onDisconnectError', async () => {
    let resolveDisconnect!: () => void;
    storeState.disconnect = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveDisconnect = resolve;
        }),
    );
    const onAfterDisconnect = vi.fn();
    storeState.connections = { [connection.connectorType]: connection };
    storeState.activeConnection = connection;
    const element = ConnectionsContent({ customization: { handlers: { onAfterDisconnect } } }) as Element;
    const section = childrenOf(element).find((child) => 'count' in child.props)!;
    const activeRow = childrenOf(section)[0];
    const disconnectPromise = (activeRow.props.onDisconnect as (e: unknown) => Promise<void>)({
      stopPropagation: vi.fn(),
    });

    await Promise.resolve();
    expect(onAfterDisconnect).not.toHaveBeenCalled();

    resolveDisconnect();
    await disconnectPromise;
    expect(onAfterDisconnect).toHaveBeenCalledWith(connection.connectorType);

    // Async rejection must route to onDisconnectError and never call onAfterDisconnect
    onAfterDisconnect.mockClear();
    const onDisconnectError = vi.fn();
    const err = new Error('disconnect failed');
    storeState.disconnect = vi.fn().mockRejectedValue(err);
    const el2 = ConnectionsContent({
      customization: { handlers: { onAfterDisconnect, onDisconnectError } },
    }) as Element;
    const row2 = childrenOf(childrenOf(el2).find((child) => 'count' in child.props)!)[0];
    await (row2.props.onDisconnect as (e: unknown) => Promise<void>)({ stopPropagation: vi.fn() });

    expect(onAfterDisconnect).not.toHaveBeenCalled();
    expect(onDisconnectError).toHaveBeenCalledWith(connection.connectorType, err);
  });

  it('clears pending announcement timeout on re-announce and on unmount', async () => {
    vi.useFakeTimers();
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    try {
      storeState.connections = { [connection.connectorType]: connection };
      storeState.activeConnection = connection;
      storeState.switchConnection = vi.fn().mockResolvedValue(undefined);
      stateSetters.length = 0;
      effectCleanups.length = 0;

      const element = ConnectionsContent({}) as Element;
      const onKeyDown = element.props.onKeyDown as (event: object) => void;
      const section = childrenOf(element).find((child) => 'count' in child.props)!;
      const activeRow = childrenOf(section)[0];

      // Trigger two announcements back-to-back -> second must cancel the first timer
      await (activeRow.props.onDisconnect as (e: unknown) => Promise<void>)({ stopPropagation: vi.fn() });
      const clearCallsAfterFirst = clearTimeoutSpy.mock.calls.length;
      await (activeRow.props.onDisconnect as (e: unknown) => Promise<void>)({ stopPropagation: vi.fn() });
      expect(clearTimeoutSpy.mock.calls.length).toBeGreaterThan(clearCallsAfterFirst);

      // Unmount cleanup must cancel the active announcement timer so setAnnouncement('') does not run after unmount
      const setAnnouncement = stateSetters[1];
      setAnnouncement.mockClear();
      while (effectCleanups.length) effectCleanups.pop()?.();
      vi.advanceTimersByTime(5000);
      expect(setAnnouncement).not.toHaveBeenCalled();
      expect(onKeyDown).toBeTypeOf('function');
    } finally {
      clearTimeoutSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it('runs the after-handler when the recent wallet is the active one', async () => {
    recentList = [[connection.connectorType, { address: connection.address, disconnectedTimestamp: 1 }]];
    storeState.getConnectors = () => ({ evm: [{ name: 'MetaMask' }] });
    const onAfterConnect = vi.fn();
    const connect = vi.fn(async () => {
      storeState.activeConnection = connection;
    });
    storeState.connect = connect;

    const element = ConnectionsContent({ customization: { handlers: { onAfterConnect } } }) as Element;
    const recentSection = childrenOf(element).find((child) => childrenOf(child).length > 0) as Element;
    const [row] = childrenOf(recentSection);
    await (row.props.onConnect as () => Promise<void>)();

    expect(onAfterConnect).toHaveBeenCalledWith(connection.connectorType);
  });

  it('renders a non-active connected row with a native switch button and sibling disconnect button', () => {
    const onSwitch = storeState.switchConnection as ReturnType<typeof vi.fn>;
    const rows = rowsFor(connection, { ...connection, connectorType: 'evm:rainbow' });
    const inactiveRow = drawRow(rows[1]);

    // Container itself must not be a clickable div without button semantics
    expect(inactiveRow.props.onClick).toBeUndefined();

    const [switchBtn, disconnectBtn] = childrenOf(inactiveRow);
    expect(switchBtn.type).toBe('button');
    expect(switchBtn.props.type).toBe('button');
    expect(typeof switchBtn.props.onClick).toBe('function');

    expect(disconnectBtn.type).toBe('button');
    expect(disconnectBtn.props.type).toBe('button');

    (switchBtn.props.onClick as () => void)();
    expect(onSwitch).toHaveBeenCalledWith('evm:rainbow');
  });

  it('stores a recent Solana impersonated address under satellite-connect:impersonatedSolanaAddress before reconnecting', async () => {
    const SOLANA_ADDRESS = 'So11111111111111111111111111111111111111112';
    const map = new Map<string, string>();
    const originalWindow = globalThis.window;
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      writable: true,
      value: {
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        localStorage: {
          getItem: (k: string) => map.get(k) ?? null,
          setItem: (k: string, v: string) => map.set(k, v),
          removeItem: (k: string) => map.delete(k),
        },
      },
    });

    try {
      recentList = [['solana:impersonatedwallet', { address: SOLANA_ADDRESS, disconnectedTimestamp: 1 }]];
      storeState.getConnectors = () => ({ solana: [{ name: 'Impersonated Connector' }] });
      const connect = storeState.connect as ReturnType<typeof vi.fn>;

      const element = ConnectionsContent({}) as Element;
      const recentSection = childrenOf(element).find((child) => childrenOf(child).length > 0) as Element;
      const [row] = childrenOf(recentSection);

      await (row.props.onConnect as () => Promise<void>)();

      expect(map.get('satellite-connect:impersonatedSolanaAddress')).toBe(SOLANA_ADDRESS);
      expect(map.get('satellite-connect:impersonatedAddress')).toBeUndefined();
      expect(connect).toHaveBeenCalledWith({
        connectorType: 'solana:impersonatedwallet',
        chainId: 'mainnet',
      });
    } finally {
      if (originalWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        Object.defineProperty(globalThis, 'window', {
          configurable: true,
          writable: true,
          value: originalWindow,
        });
      }
    }
  });

  it('strips stale cached icon URIs and forces canonical impersonatedwallet across active, connected, and recent rows for EVM and Solana', () => {
    const staleIcon = 'data:image/svg+xml;base64,OLD_EYE';
    const activeSolana = {
      connectorType: 'solana:impersonatedwallet',
      address: 'So11111111111111111111111111111111111111112',
      chainId: 'devnet',
      isConnected: true,
      icon: staleIcon,
    };
    const connectedEvm = {
      connectorType: 'evm:impersonatedwallet',
      address: connection.address,
      chainId: 1,
      isConnected: true,
      icon: staleIcon,
    };
    storeState.connections = {
      [activeSolana.connectorType]: activeSolana,
      [connectedEvm.connectorType]: connectedEvm,
    };
    storeState.activeConnection = activeSolana;
    recentList = [
      ['solana:impersonatedwallet', { address: activeSolana.address, disconnectedTimestamp: 1, icon: staleIcon }],
      ['evm:impersonated', { address: connection.address, disconnectedTimestamp: 2, icon: staleIcon }],
    ];
    storeState.getConnectors = () => ({
      evm: [{ name: 'Impersonated Connector' }],
      solana: [{ name: 'Impersonated Connector' }],
    });

    const screen = ConnectionsContent({}) as Element;
    const sections = childrenOf(screen);
    const activeSection = sections.find((child) => 'count' in child.props)!;
    const activeRows = childrenOf(activeSection);
    expect(activeRows).toHaveLength(2);

    const recentSection = sections.find((child) => child !== activeSection && childrenOf(child).length > 0)!;
    const recentRows = childrenOf(recentSection);
    expect(recentRows).toHaveLength(2);

    const findConnectorIcon = (node: unknown): Element | undefined => {
      if (Array.isArray(node)) return node.map(findConnectorIcon).find(Boolean);
      if (!isValidElement(node)) return undefined;
      const el = node as Element;
      if ('connectorType' in el.props && 'badgeSize' in el.props) return el;
      return findConnectorIcon(el.props.children);
    };

    for (const row of [...activeRows, ...recentRows]) {
      // Row itself receives no stale icon for impersonated wallets
      expect(row.props.icon).toBeUndefined();
      const renderedRow = drawRow(row);
      const connectorIconEl = findConnectorIcon(renderedRow)!;
      expect(connectorIconEl).toBeDefined();
      const renderedConnectorIcon = (connectorIconEl.type as (props: Record<string, unknown>) => Element)(
        connectorIconEl.props,
      );
      const walletIconEl = childrenOf(renderedConnectorIcon)[0];
      expect(walletIconEl.props.icon).toBeUndefined();
      expect(walletIconEl.props.name).toBe('impersonatedwallet');
    }
  });
});

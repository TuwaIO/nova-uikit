import { isValidElement, type ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { defaultLabels } from '../i18n/en';
import { render, unmount } from '../testing/hookHarness';

const state = vi.hoisted(() => ({
  legal: {} as { termsUrl?: string; privacyUrl?: string },
  store: {} as Record<string, unknown>,
  openSpy: vi.fn(),
}));

vi.mock('react', async (importOriginal) => {
  const { hooks } = await import('../testing/hookHarness');
  return {
    ...(await importOriginal<typeof import('react')>()),
    ...hooks,
    useContext: () => ({ getState: () => state.store }),
  };
});

vi.mock('../hooks', () => ({
  useNovaConnect: () => ({
    legal: state.legal,
    setIsConnectModalOpen: vi.fn(),
    appChains: [{ id: 1 }],
  }),
  useNovaConnectLabels: () => defaultLabels,
  useGetWalletNameAndAvatar: () => ({ ensNameAbbreviated: undefined }),
}));

vi.mock('../hooks/useNovaConnectLabels', () => ({ useNovaConnectLabels: () => defaultLabels }));

vi.mock('../satellite', () => ({
  SatelliteStoreContext: {},
  useSatelliteConnectStore: (selector: (s: Record<string, unknown>) => unknown) => selector(state.store),
}));

vi.mock('@tuwaio/nova-core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tuwaio/nova-core')>()),
  useCopyToClipboard: () => ({ copy: vi.fn(), isCopied: false }),
  useNovaSounds: () => ({ play: vi.fn() }),
  useNovaIcons: () => ({}),
  isTouchDevice: () => false,
}));

import { ConnectedModalFooter } from './ConnectedModal/ConnectedModalFooter';
import { ConnectionsContent } from './ConnectedModal/ConnectionsContent';
import { ConnectCard } from './ConnectModal/ConnectCard';
import { Disclaimer } from './ConnectModal/Disclaimer';
import { LegalDisclaimer } from './ConnectModal/LegalDisclaimer';

type AnyElement = ReactElement<Record<string, unknown>>;

function renderFn<P>(component: unknown): (props: P, ref?: null) => unknown {
  const inner = (component as { type?: unknown }).type ?? component;
  return (inner as { render: (props: P, ref?: null) => unknown }).render;
}

function collectElements(node: unknown): AnyElement[] {
  if (!node) return [];
  if (Array.isArray(node)) return node.flatMap(collectElements);
  if (!isValidElement(node)) return [];
  const el = node as AnyElement;
  const nested = Object.values(el.props).flatMap(collectElements);
  return [el, ...nested];
}

function invokeElement(el: AnyElement): unknown {
  if (typeof el.type === 'function') {
    return (el.type as (props: Record<string, unknown>) => unknown)(el.props);
  }
  const maybeForwardRef = el.type as { render?: (props: Record<string, unknown>, ref: null) => unknown };
  if (typeof maybeForwardRef?.render === 'function') {
    return maybeForwardRef.render(el.props, null);
  }
  return el;
}

describe('external URL validation in nova-connect', () => {
  beforeEach(() => {
    state.legal = {};
    state.openSpy.mockReset();
    state.store = {
      connections: {},
      activeConnection: undefined,
      switchConnection: vi.fn(),
      disconnect: vi.fn(),
      connect: vi.fn(),
      getAdapter: vi.fn(),
      connecting: false,
      getConnectors: () => ({}),
    };
    vi.stubGlobal('window', {
      open: state.openSpy,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
  });

  afterEach(() => {
    unmount();
    vi.unstubAllGlobals();
  });

  it('drops non-http(s) legal URLs and blocks unsafe URLs in window.open callbacks', () => {
    state.legal = {
      termsUrl: 'javascript:alert(1)',
      privacyUrl: 'data:text/html,<script>1</script>',
    };
    expect(render(LegalDisclaimer, {})).toBeNull();

    state.legal = {
      termsUrl: 'https://example.com/terms',
      privacyUrl: 'vbscript:msgbox(1)',
    };
    const tree = render(LegalDisclaimer, {
      customization: {
        handlers: {
          onTermsClick: (_data, open) => {
            open('javascript:alert(2)');
            open('https://example.com/terms');
          },
        },
      },
    });
    const links = collectElements(tree).filter((el) => typeof el.props.href === 'string');
    expect(links.map((el) => el.props.href)).toEqual(['https://example.com/terms']);

    const onClick = links[0].props.onClick as (e: { preventDefault: () => void }) => void;
    onClick({ preventDefault: vi.fn() });
    expect(state.openSpy).toHaveBeenCalledTimes(1);
    expect(state.openSpy).toHaveBeenCalledWith('https://example.com/terms', '_blank', 'noopener,noreferrer');

    // Same-origin single-slash root-relative paths are allowed, while protocol-relative and backslash paths are blocked.
    state.openSpy.mockReset();
    state.legal = { termsUrl: '/terms', privacyUrl: '//evil.com' };
    const relativeTree = render(LegalDisclaimer, {
      customization: {
        handlers: {
          onTermsClick: (_data, open) => {
            open('//evil.com');
            open('/\\evil.com');
            open('/terms\x00');
            open('/terms');
          },
        },
      },
    });
    const relLinks = collectElements(relativeTree).filter((el) => typeof el.props.href === 'string');
    expect(relLinks.map((el) => el.props.href)).toEqual(['/terms']);
    (relLinks[0].props.onClick as (e: { preventDefault: () => void }) => void)({ preventDefault: vi.fn() });
    expect(state.openSpy).toHaveBeenCalledTimes(1);
    expect(state.openSpy).toHaveBeenCalledWith('/terms', '_blank', 'noopener,noreferrer');
  });

  it('omits Disclaimer link buttons for unsafe URLs (default and custom slots)', () => {
    const CustomLink = vi.fn(() => null);
    const tree = render(renderFn(Disclaimer), {
      title: 'About',
      description: 'Details',
      learnMoreAction: 'javascript:alert(1)',
      listAction: 'data:text/html,evil',
      customization: { components: { LinkButton: CustomLink } },
    });
    const linkEls = collectElements(tree).filter((el) => el.type === CustomLink || el.type === 'a');
    expect(linkEls).toHaveLength(0);

    const safeTree = render(renderFn(Disclaimer), {
      title: 'About',
      description: 'Details',
      learnMoreAction: 'https://example.com/docs',
    });
    const actions = collectElements(safeTree).filter((el) => typeof el.props.action === 'string');
    expect(actions).toHaveLength(1);
    const renderedAnchor = invokeElement(actions[0]) as AnyElement;
    expect(renderedAnchor.props.href).toBe('https://example.com/docs');

    const relativeTree = render(renderFn(Disclaimer), {
      title: 'About',
      description: 'Details',
      learnMoreAction: '/learn-more',
      listAction: '/\\evil.com',
    });
    const relActions = collectElements(relativeTree).filter((el) => typeof el.props.action === 'string');
    expect(relActions).toHaveLength(1);
    expect((invokeElement(relActions[0]) as AnyElement).props.href).toBe('/learn-more');

    const protoRelTree = render(renderFn(Disclaimer), {
      title: 'About',
      description: 'Details',
      learnMoreAction: '//evil.com',
    });
    expect(collectElements(protoRelTree).filter((el) => typeof el.props.action === 'string')).toHaveLength(0);
  });

  it('omits ConnectCard infoLink when scheme is not http(s) (including relative paths)', () => {
    const unsafeTree = render(renderFn(ConnectCard), {
      onClick: vi.fn(),
      title: 'Wallet',
      icon: null,
      infoLink: 'javascript:alert(1)',
    });
    expect(collectElements(unsafeTree).filter((el) => typeof el.props.href === 'string')).toHaveLength(0);

    const relativeTree = render(renderFn(ConnectCard), {
      onClick: vi.fn(),
      title: 'Wallet',
      icon: null,
      infoLink: '/wallet-info',
    });
    expect(collectElements(relativeTree).filter((el) => typeof el.props.href === 'string')).toHaveLength(0);

    const safeTree = render(renderFn(ConnectCard), {
      onClick: vi.fn(),
      title: 'Wallet',
      icon: null,
      infoLink: 'https://example.com/wallet',
    });
    expect(
      collectElements(safeTree)
        .map((el) => el.props.href)
        .filter(Boolean),
    ).toEqual(['https://example.com/wallet']);
  });

  it('rejects unsafe explorer URLs, sanitizes fallback, and encodes wallet address in ConnectedModalFooter', () => {
    const getExplorerUrl = vi.fn().mockReturnValue('javascript:alert(2)');
    const connection = {
      connectorType: 'evm:metamask',
      address: '0xabc/../../evil?x=1#y',
      chainId: 1,
      isConnected: true,
    };
    state.store.activeConnection = connection;
    state.store.connections = { 'evm:metamask': connection };
    state.store.getAdapter = () => ({ getExplorerUrl });

    const tree = render(renderFn(ConnectedModalFooter), {
      setIsOpen: vi.fn(),
      customization: { config: { explorerUrlFallback: 'javascript:alert(3)' } },
    });
    expect(getExplorerUrl).toHaveBeenCalledWith('/address/0xabc%2F..%2F..%2Fevil%3Fx%3D1%23y', 1);

    const explorerEl = collectElements(tree).find((el) => 'isValidUrl' in el.props);
    expect(explorerEl).toBeDefined();
    expect(explorerEl?.props.isValidUrl).toBe(false);
    expect(explorerEl?.props.href).toBe('#');

    const rendered = invokeElement(explorerEl!) as AnyElement;
    expect(rendered.type).toBe('button');
  });

  it('rejects unsafe explorer URLs and encodes wallet address in ConnectionsContent', () => {
    const getExplorerUrl = vi.fn().mockReturnValue('javascript:alert(4)');
    const connection = {
      connectorType: 'evm:metamask',
      address: '0x123?foo=bar/baz',
      chainId: 1,
      isConnected: true,
    };
    state.store.activeConnection = connection;
    state.store.connections = { 'evm:metamask': connection };
    state.store.getAdapter = () => ({ getExplorerUrl });

    const screen = render(ConnectionsContent, {});
    expect(getExplorerUrl).toHaveBeenCalledWith('/address/0x123%3Ffoo%3Dbar%2Fbaz', 1);

    const activeRow = collectElements(screen).find((el) => 'fullAddress' in el.props);
    expect(activeRow).toBeDefined();
    expect(activeRow?.props.explorerLink).toBeUndefined();

    // Direct invocation with an unsafe explorerLink must neither render the button nor open it.
    const drawnRow = invokeElement({
      ...activeRow!,
      props: { ...activeRow!.props, explorerLink: 'javascript:alert(5)' },
    });
    const explorerButtons = collectElements(drawnRow).filter(
      (el) => el.type === 'button' && el.props.title === defaultLabels.viewOnExplorer,
    );
    expect(explorerButtons).toHaveLength(0);
    expect(state.openSpy).not.toHaveBeenCalled();
  });
});

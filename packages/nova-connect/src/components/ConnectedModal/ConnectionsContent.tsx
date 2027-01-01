/**
 * @file ConnectionsContent component for managing multiple wallet connections.
 */

import {
  cn,
  CopyIcon,
  ExitIcon,
  ExternalLinkIcon,
  formatLabel,
  MorphText,
  NetworkIcon,
  NovaSetIcon,
  QuasarLoader,
  safeHttpUrl,
  TrashIcon,
  useCopyToClipboard,
  useNovaIcons,
  useNovaSounds,
} from '@tuwaio/nova-core';
import {
  ConnectorType,
  getAdapterFromConnectorType,
  getConnectorTypeFromName,
  getNetworkData,
  getWalletFromConnectorType,
  IMPERSONATED_CONNECTOR_ID,
  RecentlyConnectedConnectorData,
  recentlyConnectedConnectorsListHelpers,
  setChainId,
  shortAddress,
} from '@tuwaio/orbit-core';
import {
  ComponentType,
  forwardRef,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { useGetWalletNameAndAvatar, useNovaConnect, useNovaConnectLabels } from '../../hooks';
import { useWalletConnectors } from '../../hooks/useWalletConnectors';
import { SatelliteStoreContext, useSatelliteConnectStore } from '../../satellite';
import { getConnectChainId } from '../../utils/getConnectedChainId';
import { isImpersonatedWalletName, setImpersonatedAddressForAdapter } from '../../utils/impersonated';
import { isConnectedAfterAttempt } from '../../utils/isConnectedAfterAttempt';
import { isSignInInterrupted } from '../../utils/isSignInInterrupted';
import { isSignInNotConfirmed } from '../../utils/isSignInNotConfirmed';
import { isUserRejection } from '../../utils/isUserRejection';
import { WalletIcon } from '../WalletIcon';
import { connectorDisplayName, isImpersonatedConnector } from './connectorName';

/**
 * The pixel frame of "Connect another wallet": the dots round the edge of a square on a grid of 16, every other one. Two sets
 * that take turns on hover, so the dots seem to run round the frame, as the dashes of the classic look do.
 */
const ADD_WALLET_DOTS = (() => {
  const edge: { x: number; y: number }[] = [];
  for (let x = 1; x < 14; x++) edge.push({ x, y: 1 });
  for (let y = 1; y < 14; y++) edge.push({ x: 14, y });
  for (let x = 14; x > 1; x--) edge.push({ x, y: 14 });
  for (let y = 14; y > 1; y--) edge.push({ x: 1, y });
  return edge.filter((_, index) => index % 2 === 0);
})();

// --- Types for Customization ---

/**
 * Props for a custom container.
 */
export type ConnectionsContentContainerProps = {
  /** Classes from `classNames.container` or the defaults (with `classNames.emptyState` in the empty state) */
  className?: string;
  /** The sections and the add wallet button, or the empty state message */
  children: ReactNode;
  /** Whether there are no connections and no recent wallets */
  isEmpty?: boolean;
  /** Number of connected wallets */
  connectionsCount?: number;
  /** Number of recent wallets shown */
  recentCount?: number;
  /** `region` (not set in the empty state) */
  role?: string;
  /** `labels.containerAriaLabel` or the `walletConnectionsManager` label (not set in the empty state) */
  'aria-label'?: string;
  /** `config.testIds.container` */
  'data-testid'?: string;
  /** Keyboard shortcuts (see `config.enableKeyboardShortcuts`); pass it to the container element */
  onKeyDown?: (event: React.KeyboardEvent<HTMLDivElement>) => void;
  /** Pass it to the container element: `config.autoFocus` focuses its first interactive element */
  ref?: React.Ref<HTMLDivElement>;
};

/**
 * Props for a custom section of the connected wallets.
 */
export type ConnectionsContentActiveSectionProps = {
  /** The row of the active wallet and the rows of the other connected wallets */
  children: ReactNode;
  /** Number of connected wallets */
  count: number;
  /** Granular classNames for sub-elements */
  classNames?: {
    /** From `classNames.activeSectionTitle` */
    title?: string;
    /** From `classNames.activeSectionWrapper` */
    wrapper?: string;
  };
};

/**
 * Props for a custom section of the recent wallets.
 */
export type ConnectionsContentRecentSectionProps = {
  /** The rows of the recent wallets */
  children: ReactNode;
  /** Granular classNames for sub-elements */
  classNames?: {
    /** From `classNames.recentSectionTitle` */
    title?: string;
    /** From `classNames.recentSectionList` */
    list?: string;
  };
};

/**
 * Props for a custom row of the active wallet. The component also passes `isActive: true`.
 */
export type ConnectionsContentActiveRowProps = {
  /** Connector type of the wallet */
  connectorType: ConnectorType;
  /** The address shortened to `0x1234…abcd` */
  address: string;
  /** The full address, copied by the copy button */
  fullAddress?: string;
  /** Chain of the connection */
  chainId?: number | string;
  /**
   * Disconnects the wallet.
   *
   * @param e - The click event (propagation is stopped).
   */
  onDisconnect: (e: React.MouseEvent) => void;
  /** Explorer page of the address, `undefined` when the chain has no explorer */
  explorerLink?: string;
  /** Wallet icon of the connection */
  icon?: string;
  /** The ENS or SNS name of the address, shortened, when it has one */
  displayName?: string;
  /** Granular classNames for sub-elements */
  classNames?: {
    /** From `classNames.activeRowContainer` */
    container?: string;
    /** From `classNames.activeRowBadge` */
    badge?: string;
    /** From `classNames.activeRowContent` */
    content?: string;
    /** From `classNames.activeRowWalletName` */
    walletName?: string;
    /** From `classNames.activeRowConnectorName` */
    connectorName?: string;
    /** From `classNames.activeRowActionsContainer` */
    actionsContainer?: string;
    /** From `classNames.activeRowCopyButton` */
    copyButton?: string;
    /** From `classNames.activeRowCopyIcon` */
    copyIcon?: string;
    /** From `classNames.activeRowExplorerButton` */
    explorerButton?: string;
    /** From `classNames.activeRowExplorerIcon` */
    explorerIcon?: string;
    /** From `classNames.activeRowDisconnectButton` */
    disconnectButton?: string;
    /** From `classNames.connectorIconWrapper` */
    iconWrapper?: string;
    /** From `classNames.connectorIconBadge` */
    iconBadge?: string;
  };
};

/**
 * Props for a custom row of another connected wallet (click it to make it active). The component also passes
 * `isActive: false`.
 */
export type ConnectionsContentConnectedRowProps = {
  /** Connector type of the wallet */
  connectorType: ConnectorType;
  /** The address shortened to `0x1234…abcd` */
  address: string;
  /** Chain of the connection */
  chainId?: number | string;
  /** Makes this connection active (`switchConnection` of the Satellite store) */
  onSwitch: () => void;
  /**
   * Disconnects the wallet.
   *
   * @param e - The click event.
   */
  onDisconnect: (e: React.MouseEvent) => void;
  /** Wallet icon of the connection */
  icon?: string;
  /** Granular classNames for sub-elements */
  classNames?: {
    /** From `classNames.connectedRowContainer` */
    container?: string;
    /** From `classNames.connectedRowSwitchIndicator` */
    switchIndicator?: string;
    /** From `classNames.connectedRowSwitchIcon` */
    switchIcon?: string;
    /** From `classNames.connectedRowContent` */
    content?: string;
    /** From `classNames.connectedRowWalletName` */
    walletName?: string;
    /** From `classNames.connectedRowConnectorName` */
    connectorName?: string;
    /** From `classNames.connectedRowDisconnectButton` */
    disconnectButton?: string;
    /** From `classNames.connectedRowDisconnectIcon` */
    disconnectIcon?: string;
    /** From `classNames.connectorIconWrapper` */
    iconWrapper?: string;
    /** From `classNames.connectorIconBadge` */
    iconBadge?: string;
  };
};

/**
 * Props for a custom row of a recently connected wallet.
 */
export type ConnectionsContentRecentRowProps = {
  /** Connector type of the wallet */
  connectorType: ConnectorType;
  /** The last address of the wallet, shortened to `0x1234…abcd` */
  address: string;
  /** When the wallet was disconnected (`disconnectedTimestamp` of the recent list) */
  timestamp: number;
  /** Connects the wallet again; `undefined` when the store has no connector for it */
  onConnect?: () => void;
  /**
   * Removes the wallet from the recent list.
   *
   * @param e - The click event (propagation is stopped).
   */
  onRemove: (e: React.MouseEvent) => void;
  /** Wallet icon saved in the recent list */
  icon?: string;
  /** Whether this wallet is being connected */
  isConnecting?: boolean;
  /** Granular classNames for sub-elements */
  classNames?: {
    /** From `classNames.recentRowContainer` */
    container?: string;
    /** From `classNames.recentRowContent` */
    content?: string;
    /** From `classNames.recentRowWalletName` */
    walletName?: string;
    /** From `classNames.recentRowConnectorName` */
    connectorName?: string;
    /** From `classNames.recentRowActionsContainer` */
    actionsContainer?: string;
    /** From `classNames.recentRowConnectButton` */
    connectButton?: string;
    /** From `classNames.recentRowConnectSpinner` */
    connectSpinner?: string;
    /** From `classNames.recentRowRemoveButton` */
    removeButton?: string;
    /** From `classNames.recentRowRemoveIcon` */
    removeIcon?: string;
    /** From `classNames.connectorIconWrapper` */
    iconWrapper?: string;
    /** From `classNames.connectorIconBadge` */
    iconBadge?: string;
  };
};

/**
 * Customization options of {@link ConnectionsContent}.
 */
export type ConnectionsContentCustomization = {
  /** Custom components */
  components?: {
    /** Custom container component (forward `ref` and `onKeyDown` to the container element) */
    Container?: ComponentType<ConnectionsContentContainerProps>;
    /** Custom active connectors section */
    ActiveConnectorsSection?: ComponentType<ConnectionsContentActiveSectionProps>;
    /** Custom recently connected section */
    RecentlyConnectedSection?: ComponentType<ConnectionsContentRecentSectionProps>;
    /** Custom active connector row */
    ActiveConnectorRow?: ComponentType<ConnectionsContentActiveRowProps>;
    /** Custom connected connector row */
    ConnectedConnectorRow?: ComponentType<ConnectionsContentConnectedRowProps>;
    /** Custom recently connected row */
    RecentlyConnectedRow?: ComponentType<ConnectionsContentRecentRowProps>;
  };
  /** Custom class name generators */
  classNames?: {
    // ─────────────────────────────────────────────────────────────────────
    // Container & Sections
    // ─────────────────────────────────────────────────────────────────────
    /**
     * Returns the classes of the container, instead of the default ones and the `className` prop (not in the empty
     * state).
     *
     * @param params - The lists.
     * @param params.connectionsCount - Number of connected wallets.
     * @param params.recentCount - Number of recent wallets shown.
     * @returns The classes.
     */
    container?: (params: { connectionsCount: number; recentCount: number }) => string;
    /**
     * Returns classes added to the container in the empty state.
     *
     * @returns The classes.
     */
    emptyState?: () => string;
    /**
     * Returns classes added to the empty state message.
     *
     * @returns The classes.
     */
    emptyStateMessage?: () => string;

    // ─────────────────────────────────────────────────────────────────────
    // Active Connectors Section
    // ─────────────────────────────────────────────────────────────────────
    /**
     * Returns classes added to the title of the connected wallets section.
     *
     * @returns The classes.
     */
    activeSectionTitle?: () => string;
    /**
     * Returns classes added to the box of the connected wallets.
     *
     * @returns The classes.
     */
    activeSectionWrapper?: () => string;

    // ─────────────────────────────────────────────────────────────────────
    // Recent Section
    // ─────────────────────────────────────────────────────────────────────
    /**
     * Returns classes added to the title of the recent wallets section.
     *
     * @returns The classes.
     */
    recentSectionTitle?: () => string;
    /**
     * Returns classes added to the scrollable list of recent wallets.
     *
     * @returns The classes.
     */
    recentSectionList?: () => string;

    // ─────────────────────────────────────────────────────────────────────
    // Active Connector Row (Primary/Active connection)
    // ─────────────────────────────────────────────────────────────────────
    /**
     * Returns classes added to the row of the active wallet.
     *
     * @param params - The row.
     * @param params.connectorType - Connector type of the wallet.
     * @param params.hasExplorer - Whether the chain of the connection has a block explorer.
     * @returns The classes.
     */
    activeRowContainer?: (params: { connectorType: ConnectorType; hasExplorer: boolean }) => string;
    /**
     * Returns classes added to the "Active" badge.
     *
     * @returns The classes.
     */
    activeRowBadge?: () => string;
    /**
     * Returns classes added to the icon and texts of the active row.
     *
     * @returns The classes.
     */
    activeRowContent?: () => string;
    /**
     * Returns classes added to the name or address of the active wallet.
     *
     * @returns The classes.
     */
    activeRowWalletName?: () => string;
    /**
     * Returns classes added to the connector name of the active wallet.
     *
     * @returns The classes.
     */
    activeRowConnectorName?: () => string;
    /**
     * Returns classes added to the copy and explorer buttons container.
     *
     * @returns The classes.
     */
    activeRowActionsContainer?: () => string;
    /**
     * Returns classes added to the copy button.
     *
     * @returns The classes.
     */
    activeRowCopyButton?: () => string;
    /**
     * Returns classes added to the copy icon.
     *
     * @returns The classes.
     */
    activeRowCopyIcon?: () => string;
    /**
     * Returns classes added to the explorer button.
     *
     * @returns The classes.
     */
    activeRowExplorerButton?: () => string;
    /**
     * Returns classes added to the explorer icon.
     *
     * @returns The classes.
     */
    activeRowExplorerIcon?: () => string;
    /**
     * Returns classes added to the disconnect button of the active row.
     *
     * @returns The classes.
     */
    activeRowDisconnectButton?: () => string;

    // ─────────────────────────────────────────────────────────────────────
    // Connected Connector Row (Secondary connections)
    // ─────────────────────────────────────────────────────────────────────
    /**
     * Returns classes added to the row of another connected wallet.
     *
     * @param params - The row.
     * @param params.connectorType - Connector type of the wallet.
     * @returns The classes.
     */
    connectedRowContainer?: (params: { connectorType: ConnectorType }) => string;
    /**
     * Returns classes added to the switch indicator (shown on hover).
     *
     * @returns The classes.
     */
    connectedRowSwitchIndicator?: () => string;
    /**
     * Returns classes added to the switch icon.
     *
     * @returns The classes.
     */
    connectedRowSwitchIcon?: () => string;
    /**
     * Returns classes added to the icon and texts of the row.
     *
     * @returns The classes.
     */
    connectedRowContent?: () => string;
    /**
     * Returns classes added to the address of the wallet.
     *
     * @returns The classes.
     */
    connectedRowWalletName?: () => string;
    /**
     * Returns classes added to the connector name of the wallet.
     *
     * @returns The classes.
     */
    connectedRowConnectorName?: () => string;
    /**
     * Returns classes added to the disconnect button of the row.
     *
     * @returns The classes.
     */
    connectedRowDisconnectButton?: () => string;
    /**
     * Returns classes added to the disconnect icon of the row.
     *
     * @returns The classes.
     */
    connectedRowDisconnectIcon?: () => string;

    // ─────────────────────────────────────────────────────────────────────
    // Recently Connected Row
    // ─────────────────────────────────────────────────────────────────────
    /**
     * Returns classes added to the row of a recent wallet.
     *
     * @param params - The row.
     * @param params.connectorType - Connector type of the wallet.
     * @param params.isConnecting - Whether this wallet is being connected.
     * @returns The classes.
     */
    recentRowContainer?: (params: { connectorType: ConnectorType; isConnecting: boolean }) => string;
    /**
     * Returns classes added to the icon and texts of the row.
     *
     * @returns The classes.
     */
    recentRowContent?: () => string;
    /**
     * Returns classes added to the address of the wallet.
     *
     * @returns The classes.
     */
    recentRowWalletName?: () => string;
    /**
     * Returns classes added to the connector name of the wallet.
     *
     * @returns The classes.
     */
    recentRowConnectorName?: () => string;
    /**
     * Returns classes added to the buttons container.
     *
     * @returns The classes.
     */
    recentRowActionsContainer?: () => string;
    /**
     * Returns classes added to the connect button.
     *
     * @param params - The row.
     * @param params.isConnecting - Whether this wallet is being connected.
     * @returns The classes.
     */
    recentRowConnectButton?: (params: { isConnecting: boolean }) => string;
    /**
     * Returns classes added to the loader of the connect button.
     *
     * @returns The classes.
     */
    recentRowConnectSpinner?: () => string;
    /**
     * Returns classes added to the remove button.
     *
     * @param params - The row.
     * @param params.isConnecting - Whether this wallet is being connected.
     * @returns The classes.
     */
    recentRowRemoveButton?: (params: { isConnecting: boolean }) => string;
    /**
     * Returns classes added to the remove icon.
     *
     * @returns The classes.
     */
    recentRowRemoveIcon?: () => string;

    // ─────────────────────────────────────────────────────────────────────
    // Connector Icon
    // ─────────────────────────────────────────────────────────────────────
    /**
     * Returns classes added to the wallet icon of a row.
     *
     * @param params - The icon.
     * @param params.size - Icon size in pixels (`40` in the active row, `32` in the others).
     * @returns The classes.
     */
    connectorIconWrapper?: (params: { size: number }) => string;
    /**
     * Returns classes added to the network badge of the wallet icon.
     *
     * @param params - The badge.
     * @param params.badgeSize - Badge size in pixels (`20` in the active row, `16` in the others).
     * @returns The classes.
     */
    connectorIconBadge?: (params: { badgeSize: number }) => string;

    // ─────────────────────────────────────────────────────────────────────
    // Add Wallet Button
    // ─────────────────────────────────────────────────────────────────────
    /**
     * Returns classes added to the "Connect new wallet" button.
     *
     * @returns The classes.
     */
    addWalletButton?: () => string;
  };
  /** Custom event handlers */
  handlers?: {
    /**
     * Called before a connected wallet becomes active. Return `false` to cancel.
     *
     * @param connectorType - The wallet to switch to.
     * @returns Whether to switch.
     */
    onBeforeSwitch?: (connectorType: ConnectorType) => boolean | Promise<boolean>;
    /**
     * Called after `switchConnection` of the Satellite store resolves.
     *
     * @param connectorType - The wallet that became active.
     */
    onAfterSwitch?: (connectorType: ConnectorType) => void;
    /**
     * Called when switching throws (the error is also logged).
     *
     * @param connectorType - The wallet.
     * @param error - The error.
     */
    onSwitchError?: (connectorType: ConnectorType, error: Error) => void;
    /**
     * Called before a wallet is disconnected. Return `false` to cancel.
     *
     * @param connectorType - The wallet to disconnect.
     * @returns Whether to disconnect.
     */
    onBeforeDisconnect?: (connectorType: ConnectorType) => boolean | Promise<boolean>;
    /**
     * Called right after `disconnect` of the Satellite store is called (without waiting for it).
     *
     * @param connectorType - The disconnected wallet.
     */
    onAfterDisconnect?: (connectorType: ConnectorType) => void;
    /**
     * Called when the disconnect call throws synchronously (the error is also logged).
     *
     * @param connectorType - The wallet.
     * @param error - The error.
     */
    onDisconnectError?: (connectorType: ConnectorType, error: Error) => void;
    /**
     * Called before a recent wallet is connected again. Return `false` to cancel.
     *
     * @param connectorType - The wallet to connect.
     * @returns Whether to connect.
     */
    onBeforeConnect?: (connectorType: ConnectorType) => boolean | Promise<boolean>;
    /**
     * Called after `connect` of the Satellite store resolves (the store keeps connection errors in `connectionError`).
     *
     * @param connectorType - The wallet.
     */
    onAfterConnect?: (connectorType: ConnectorType) => void;
    /**
     * Called when connecting throws (the error is also logged).
     *
     * @param connectorType - The wallet.
     * @param error - The error.
     */
    onConnectError?: (connectorType: ConnectorType, error: Error) => void;
  };
  /** Custom text and ARIA labels */
  labels?: {
    /** Message of the empty state (default: the `noConnectionsFound` label) */
    emptyStateMessage?: string;
    /** ARIA label of the container (default: the `walletConnectionsManager` label) */
    containerAriaLabel?: string;
    /**
     * Returns the screen reader announcement after a switch (default: the `switchedToWallet` label).
     *
     * @param walletName - The wallet name.
     * @returns The announcement.
     */
    switchAnnouncement?: (walletName: string) => string;
    /**
     * Returns the screen reader announcement after a disconnect (default: the `disconnectedWallet` label).
     *
     * @param walletName - The wallet name.
     * @returns The announcement.
     */
    disconnectAnnouncement?: (walletName: string) => string;
    /**
     * Returns the screen reader announcement after a recent wallet connects (default: the `connectedWallet` label).
     *
     * @param walletName - The wallet name.
     * @returns The announcement.
     */
    connectAnnouncement?: (walletName: string) => string;
  };
  /** Configuration options */
  config?: {
    /** Whether to show the empty state; `false` renders nothing without wallets (default: `true`) */
    showEmptyState?: boolean;
    /** Whether to show the "Connect new wallet" button, which opens the connect modal (default: `true`) */
    showAddWalletButton?: boolean;
    /** Whether to show the recent wallets (default: `true`) */
    showRecentSection?: boolean;
    /**
     * Whether keyboard shortcuts work while the focus is inside the screen: Ctrl or Cmd with ArrowDown or ArrowUp
     * switches to the next or previous connection, Ctrl or Cmd with Backspace disconnects the active wallet (default:
     * `true`)
     */
    enableKeyboardShortcuts?: boolean;
    /** Keys used with Ctrl or Cmd (`KeyboardEvent.key` values) */
    keyboardShortcuts?: {
      /** Key for switching to next connection (default: `ArrowDown`) */
      nextConnection?: string;
      /** Key for switching to previous connection (default: `ArrowUp`) */
      prevConnection?: string;
      /** Key for disconnecting active wallet (default: `Backspace`) */
      disconnect?: string;
    };
    /** Maximum recent connections to show (default: `10`) */
    maxRecentConnections?: number;
    /** Whether to focus the first interactive element on mount (default: `false`) */
    autoFocus?: boolean;
    /** Custom test IDs */
    testIds?: {
      /** `data-testid` of the container */
      container?: string;
    };
  };
};

/**
 * Props for the {@link ConnectionsContent} component.
 */
export interface ConnectionsContentProps {
  /** Classes added to the default container classes (ignored when `classNames.container` is set) */
  className?: string;
  /** Customization options */
  customization?: ConnectionsContentCustomization;
}

interface ConnectorRowProps {
  connectorType: ConnectorType;
  address: string;
  fullAddress?: string;
  chainId?: number | string;
  isActive: boolean;
  onSwitch?: () => void;
  onDisconnect: (e: React.MouseEvent) => void;
  className?: string;
  explorerLink?: string;
  icon?: string;
  /** Optional display name (e.g. ENS name) to show instead of address */
  displayName?: string;
  /** Granular classNames for sub-elements - union of active and connected row classNames */
  classNames?: ConnectionsContentActiveRowProps['classNames'] & ConnectionsContentConnectedRowProps['classNames'];
}

interface RecentlyConnectedRowProps {
  connectorType: ConnectorType;
  address: string;
  timestamp: number;
  onConnect?: () => void;
  onRemove: (e: React.MouseEvent) => void;
  className?: string;
  icon?: string;
  isConnecting?: boolean;
  /** Granular classNames for sub-elements */
  classNames?: ConnectionsContentRecentRowProps['classNames'];
}

// --- Helper Functions ---

/**
 * The name of a wallet from the connectors of the store.
 *
 * @returns A function from a connector type to the name to show.
 */
const useConnectorName = () => {
  const connectors = useWalletConnectors();
  return useCallback(
    (connectorType: string) =>
      connectorDisplayName(connectorType, connectors as unknown as Record<string, unknown[]> | undefined),
    [connectors],
  );
};

/**
 * Props for the ConnectorIcon component
 */
interface ConnectorIconProps {
  connectorType: ConnectorType;
  icon?: string;
  chainId?: number | string;
  size?: number;
  badgeSize?: number;
  imageClassName?: string;
  /** Custom class for icon wrapper */
  wrapperClassName?: string;
  /** Custom class for network badge */
  badgeClassName?: string;
}

/**
 * Helper component to display wallet icon with network badge
 */
const ConnectorIcon: React.FC<ConnectorIconProps> = ({
  connectorType,
  icon,
  chainId,
  size = 32,
  badgeSize = 16,
  imageClassName,
  wrapperClassName,
  badgeClassName,
}) => {
  const adapter = getAdapterFromConnectorType(connectorType);
  const networkIcon = getNetworkData(adapter)?.chain;
  const isImpersonated = isImpersonatedWalletName(connectorType);

  return (
    <div
      className={cn('novacon:relative novacon:flex-shrink-0', wrapperClassName)}
      style={{ width: size, height: size }}
    >
      <WalletIcon
        name={isImpersonated ? IMPERSONATED_CONNECTOR_ID : (getWalletFromConnectorType(connectorType) ?? '')}
        icon={isImpersonated ? undefined : icon}
        size={size}
        className={imageClassName}
      />
      <div
        className={cn(
          'novacon:absolute novacon:-bottom-1 novacon:-right-1 novacon:flex novacon:items-center novacon:justify-center novacon:rounded-[var(--tuwa-rounded-full)] novacon:border novacon:border-[var(--tuwa-bg-secondary)] novacon:bg-[var(--tuwa-bg-primary)]',
          badgeClassName,
        )}
        style={{ width: badgeSize, height: badgeSize }}
      >
        <NetworkIcon
          chainId={setChainId(chainId ?? networkIcon?.chainId ?? 1)}
          className="novacon:h-full novacon:w-full"
        />
      </div>
    </div>
  );
};

// --- Default Components ---

const DefaultContainer = forwardRef<HTMLDivElement, ConnectionsContentContainerProps>(
  (
    {
      className,
      children,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      isEmpty,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      connectionsCount,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      recentCount,
      role,
      'aria-label': ariaLabel,
      'data-testid': testId,
      ...domProps
    },
    ref,
  ) => (
    <div ref={ref} className={className} role={role} aria-label={ariaLabel} data-testid={testId} {...domProps}>
      {children}
    </div>
  ),
);
DefaultContainer.displayName = 'DefaultContainer';

const DefaultActiveConnectorsSection = forwardRef<HTMLDivElement, ConnectionsContentActiveSectionProps>(
  ({ children, count, classNames }, ref) => {
    const labels = useNovaConnectLabels();
    return (
      <div ref={ref}>
        <h3
          className={cn(
            'novacon:mb-2 novacon:text-[11px] novacon:font-mono novacon:font-bold novacon:uppercase novacon:tracking-[0.12em] novacon:text-[var(--tuwa-text-secondary)]',
            classNames?.title,
          )}
        >
          {labels.connectors} {count > 0 && `(${count})`}
        </h3>
        <div
          className={cn(
            'novacon:overflow-hidden novacon:rounded-[var(--tuwa-rounded-corners)] novacon:border novacon:border-[var(--tuwa-border-primary)] novacon:bg-[var(--tuwa-bg-secondary)]',
            classNames?.wrapper,
          )}
        >
          {children}
        </div>
      </div>
    );
  },
);
DefaultActiveConnectorsSection.displayName = 'DefaultActiveConnectorsSection';

const DefaultRecentlyConnectedSection = forwardRef<HTMLDivElement, ConnectionsContentRecentSectionProps>(
  ({ children, classNames }, ref) => {
    const labels = useNovaConnectLabels();
    return (
      <div ref={ref}>
        <h3
          className={cn(
            'novacon:mb-2 novacon:text-[11px] novacon:font-mono novacon:font-bold novacon:uppercase novacon:tracking-[0.12em] novacon:text-[var(--tuwa-text-secondary)]',
            classNames?.title,
          )}
        >
          {labels.recent}
        </h3>
        <div
          className={cn(
            'NovaCustomScroll novacon:max-h-[240px] novacon:overflow-x-hidden novacon:overflow-y-auto novacon:flex novacon:flex-col novacon:gap-0 novacon:[&>*+*]:-mt-px',
            classNames?.list,
          )}
        >
          {children}
        </div>
      </div>
    );
  },
);
DefaultRecentlyConnectedSection.displayName = 'DefaultRecentlyConnectedSection';

const DefaultActiveConnectorRow = forwardRef<HTMLDivElement, ConnectorRowProps>(
  (
    {
      connectorType,
      address,
      fullAddress,
      chainId,
      onDisconnect,
      icon,
      className,
      explorerLink,
      displayName,
      classNames,
    },
    ref,
  ) => {
    const connectorName = useConnectorName();
    const labels = useNovaConnectLabels();
    const { copy, isCopied } = useCopyToClipboard();

    const handleCopy = (e: React.MouseEvent) => {
      e.stopPropagation();
      copy(fullAddress || address);
    };

    const safeExplorerLink = safeHttpUrl(explorerLink);

    const handleExplorer = (e: React.MouseEvent) => {
      e.stopPropagation();
      if (safeExplorerLink) {
        window.open(safeExplorerLink, '_blank', 'noopener,noreferrer');
      }
    };

    return (
      <div
        ref={ref}
        className={cn(
          // Wraps: on a phone the button of a long word ("Відключити") stood past the window. There the wallet starts under the
          // badge in the corner, which lay on the end of a name of twenty letters
          'novacon:relative novacon:flex novacon:flex-wrap novacon:items-center novacon:justify-between novacon:gap-x-3 novacon:bg-[color-mix(in_srgb,var(--tuwa-text-accent)_5%,transparent)] novacon:p-4 novacon:max-[480px]:pt-8',
          classNames?.container,
          className,
        )}
      >
        {/* Active Badge - Absolute Top Right. A flex box: on the line of text of a block it stood 4 px lower than its place */}
        <div className="novacon:absolute novacon:top-2 novacon:right-2 novacon:flex">
          <span
            className={cn(
              'novacon:rounded-[var(--tuwa-rounded-corners)] novacon:border novacon:border-[color-mix(in_srgb,var(--tuwa-success-icon)_35%,transparent)] novacon:bg-[var(--tuwa-success-bg)] novacon:px-1.5 novacon:py-0.5 novacon:font-mono novacon:text-[10px] novacon:font-bold novacon:uppercase novacon:tracking-[0.12em] novacon:leading-3 novacon:text-[var(--tuwa-success-text)]',
              classNames?.badge,
            )}
          >
            {labels.active}
          </span>
        </div>

        <div className={cn('novacon:flex novacon:min-w-0 novacon:items-center novacon:gap-3', classNames?.content)}>
          <ConnectorIcon
            connectorType={connectorType}
            icon={icon}
            chainId={chainId}
            size={40}
            badgeSize={20}
            imageClassName="novacon:rounded-[var(--tuwa-rounded-corners)]"
            wrapperClassName={classNames?.iconWrapper}
            badgeClassName={classNames?.iconBadge}
          />
          <div className="novacon:flex novacon:flex-col">
            <span
              className={cn(
                'novacon:font-medium novacon:font-mono novacon:text-[var(--tuwa-text-primary)]',
                classNames?.walletName,
              )}
            >
              {displayName || address}
            </span>
            <span
              className={cn('novacon:text-xs novacon:text-[var(--tuwa-text-secondary)]', classNames?.connectorName)}
            >
              {connectorName(connectorType)}
            </span>

            {/* Actions Row */}
            <div
              className={cn(
                'novacon:mt-1 novacon:flex novacon:items-center novacon:gap-2',
                classNames?.actionsContainer,
              )}
            >
              <button
                type="button"
                onClick={handleCopy}
                className={cn(
                  'novacon:flex novacon:cursor-pointer novacon:items-center novacon:gap-1 novacon:font-mono novacon:text-[10px] novacon:font-bold novacon:uppercase novacon:tracking-[0.12em] novacon:text-[var(--tuwa-text-secondary)] novacon:transition-colors novacon:hover:text-[var(--tuwa-text-primary)]',
                  classNames?.copyButton,
                )}
                title={labels.copyAddress}
              >
                <CopyIcon copied={isCopied} className={cn('novacon:h-3 novacon:w-3', classNames?.copyIcon)} />
                <MorphText>{isCopied ? labels.copied : labels.copy}</MorphText>
              </button>
              {safeExplorerLink && (
                <button
                  type="button"
                  onClick={handleExplorer}
                  className={cn(
                    'novacon:flex novacon:cursor-pointer novacon:items-center novacon:gap-1 novacon:font-mono novacon:text-[10px] novacon:font-bold novacon:uppercase novacon:tracking-[0.12em] novacon:text-[var(--tuwa-text-secondary)] novacon:transition-colors novacon:hover:text-[var(--tuwa-text-primary)]',
                    classNames?.explorerButton,
                  )}
                  title={labels.viewOnExplorer}
                >
                  <ExternalLinkIcon className={cn('novacon:h-3 novacon:w-3', classNames?.explorerIcon)} />
                  {labels.explorer}
                </button>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onDisconnect}
          className={cn(
            'novacon:mt-4 novacon:ml-auto novacon:cursor-pointer novacon:rounded-[var(--tuwa-rounded-corners)] novacon:border novacon:border-[var(--tuwa-border-strong)] novacon:px-3 novacon:py-1.5 novacon:font-mono novacon:text-xs novacon:font-bold novacon:uppercase novacon:tracking-[0.12em] novacon:text-[var(--tuwa-text-primary)] novacon:transition-colors novacon:hover:bg-[var(--tuwa-bg-muted)] novacon:hover:text-[var(--tuwa-error-text)]',
            classNames?.disconnectButton,
          )}
          aria-label={`${labels.disconnect} ${connectorName(connectorType)}`}
        >
          {labels.disconnect}
        </button>
      </div>
    );
  },
);
DefaultActiveConnectorRow.displayName = 'DefaultActiveConnectorRow';

const DefaultConnectedConnectorRow = forwardRef<HTMLDivElement, ConnectorRowProps>(
  ({ connectorType, address, chainId, onSwitch, onDisconnect, className, icon, classNames }, ref) => {
    const connectorName = useConnectorName();
    const labels = useNovaConnectLabels();

    return (
      <div
        ref={ref}
        className={cn(
          'novacon:group novacon:relative novacon:flex novacon:items-center novacon:justify-between novacon:border-t novacon:border-[var(--tuwa-border-primary)] novacon:p-3 novacon:transition-colors novacon:hover:bg-[var(--tuwa-bg-muted)]',
          classNames?.container,
          className,
        )}
      >
        {/* Native button for keyboard and screen-reader access, kept sibling to the disconnect button */}
        <button
          type="button"
          onClick={onSwitch}
          className={cn(
            'novacon:flex novacon:min-w-0 novacon:flex-1 novacon:cursor-pointer novacon:items-center novacon:rounded-[var(--tuwa-rounded-corners)] novacon:text-left novacon:focus:outline-none novacon:focus-visible:ring-[length:var(--tuwa-ring-width)] novacon:focus-visible:ring-[var(--tuwa-text-accent)]',
          )}
        >
          {/* Switch Indicator on Hover or Focus */}
          <div
            className={cn(
              'novacon:absolute novacon:left-2 novacon:top-1/2 novacon:-translate-y-1/2 novacon:opacity-0 novacon:transition-opacity novacon:group-hover:opacity-100 novacon:group-focus-within:opacity-100',
              classNames?.switchIndicator,
            )}
          >
            <NovaSetIcon
              outline="ArrowsRightLeftIcon"
              className={cn('novacon:h-4 novacon:w-4 novacon:text-[var(--tuwa-text-accent)]', classNames?.switchIcon)}
            />
          </div>

          <div
            className={cn(
              'novacon:flex novacon:items-center novacon:gap-3 novacon:ml-0 novacon:group-hover:ml-6 novacon:group-focus-within:ml-6 novacon:transition-all',
              classNames?.content,
            )}
          >
            <ConnectorIcon
              connectorType={connectorType}
              icon={icon}
              chainId={chainId}
              size={32}
              badgeSize={16}
              imageClassName="novacon:rounded-[var(--tuwa-rounded-corners)]"
              wrapperClassName={classNames?.iconWrapper}
              badgeClassName={classNames?.iconBadge}
            />
            <div className="novacon:flex novacon:flex-col">
              <span
                className={cn(
                  'novacon:text-sm novacon:font-medium novacon:font-mono novacon:text-[var(--tuwa-text-primary)]',
                  classNames?.walletName,
                )}
              >
                {address}
              </span>
              <span
                className={cn(
                  'novacon:text-[10px] novacon:text-[var(--tuwa-text-secondary)]',
                  classNames?.connectorName,
                )}
              >
                {connectorName(connectorType)}
              </span>
            </div>
          </div>
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDisconnect(e);
          }}
          className={cn(
            'novacon:cursor-pointer novacon:rounded-[var(--tuwa-rounded-corners)] novacon:p-1.5 novacon:text-[var(--tuwa-text-secondary)] novacon:transition-colors novacon:hover:bg-[var(--tuwa-error-icon)]/10 novacon:hover:text-[var(--tuwa-error-text)]',
            classNames?.disconnectButton,
          )}
          aria-label={`${labels.disconnect} ${connectorName(connectorType)}`}
        >
          <ExitIcon className={cn('novacon:h-5 novacon:w-5', classNames?.disconnectIcon)} />
        </button>
      </div>
    );
  },
);
DefaultConnectedConnectorRow.displayName = 'DefaultConnectedConnectorRow';

const DefaultRecentlyConnectedRow = forwardRef<HTMLDivElement, RecentlyConnectedRowProps>(
  ({ connectorType, address, onConnect, onRemove, className, icon, isConnecting = false, classNames }, ref) => {
    const connectorName = useConnectorName();
    const labels = useNovaConnectLabels();

    return (
      <div
        ref={ref}
        className={cn(
          'novacon:flex novacon:items-center novacon:justify-between novacon:rounded-[var(--tuwa-rounded-corners)] novacon:border novacon:border-[var(--tuwa-border-primary)] novacon:bg-[var(--tuwa-bg-secondary)] novacon:p-3',
          classNames?.container,
          className,
        )}
      >
        <div className={cn('novacon:flex novacon:items-center novacon:gap-3', classNames?.content)}>
          <ConnectorIcon
            connectorType={connectorType}
            icon={icon}
            size={32}
            badgeSize={16}
            imageClassName="novacon:rounded-[var(--tuwa-rounded-corners)]"
            wrapperClassName={classNames?.iconWrapper}
            badgeClassName={classNames?.iconBadge}
          />
          <div className="novacon:flex novacon:flex-col">
            <span
              className={cn(
                'novacon:text-sm novacon:font-medium novacon:font-mono novacon:text-[var(--tuwa-text-primary)]',
                classNames?.walletName,
              )}
            >
              {address}
            </span>
            <span
              className={cn('novacon:text-[10px] novacon:text-[var(--tuwa-text-secondary)]', classNames?.connectorName)}
            >
              {connectorName(connectorType)}
            </span>
          </div>
        </div>
        <div className={cn('novacon:flex novacon:items-center novacon:gap-2', classNames?.actionsContainer)}>
          {onConnect && (
            <button
              type="button"
              onClick={onConnect}
              disabled={isConnecting}
              className={cn(
                'novacon:relative novacon:cursor-pointer novacon:rounded-[var(--tuwa-rounded-corners)] novacon:border novacon:border-[var(--tuwa-border-strong)] novacon:px-3 novacon:py-1.5 novacon:font-mono novacon:text-xs novacon:font-bold novacon:uppercase novacon:tracking-[0.12em] novacon:text-[var(--tuwa-text-primary)] novacon:transition-colors novacon:hover:bg-[var(--tuwa-bg-muted)]',
                isConnecting && 'novacon:cursor-not-allowed novacon:opacity-50',
                classNames?.connectButton,
              )}
            >
              {isConnecting && (
                <QuasarLoader
                  size={12}
                  className={cn(
                    'novacon:absolute novacon:left-2 novacon:top-1/2 novacon:-translate-y-1/2',
                    classNames?.connectSpinner,
                  )}
                />
              )}
              <span className={cn(isConnecting && 'novacon:ml-4')}>{labels.connect}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onRemove}
            disabled={isConnecting}
            className={cn(
              'novacon:cursor-pointer novacon:rounded-[var(--tuwa-rounded-corners)] novacon:p-1.5 novacon:text-[var(--tuwa-text-secondary)] novacon:transition-colors novacon:hover:bg-[var(--tuwa-error-icon)]/10 novacon:hover:text-[var(--tuwa-error-text)]',
              isConnecting && 'novacon:cursor-not-allowed novacon:opacity-50',
              classNames?.removeButton,
            )}
            aria-label={formatLabel(labels.removeFromRecent, { name: connectorName(connectorType) })}
          >
            <TrashIcon className={cn('novacon:h-4 novacon:w-4', classNames?.removeIcon)} />
          </button>
        </div>
      </div>
    );
  },
);
DefaultRecentlyConnectedRow.displayName = 'DefaultRecentlyConnectedRow';

const DEFAULT_KEYBOARD_SHORTCUTS = {
  nextConnection: 'ArrowDown',
  prevConnection: 'ArrowUp',
  disconnect: 'Backspace',
};

/**
 * The "Connections" screen of the connected modal: the active wallet (with copy, explorer and disconnect), the other
 * connected wallets (click one to make it active), the recently connected wallets and a button that opens the connect
 * modal.
 *
 * The recent wallets come from the `orbit-core:recentlyConnectedConnectorsListHelpers` key in `localStorage` and, for
 * wallets that are not remembered, `sessionStorage` (through `recentlyConnectedConnectorsListHelpers` of
 * `@tuwaio/orbit-core`), without the connected ones. Removing one writes that key in both. Connecting one calls `connect` of the Satellite store with the first chain of its network in
 * `appChains` or `solanaRPCUrls` of `NovaConnectProvider` (Ethereum Mainnet or Solana Mainnet without them); for the
 * impersonated wallet it first saves the address to `satellite-connect:impersonatedAddress` (EVM) or
 * `satellite-connect:impersonatedSolanaAddress` (Solana). The explorer link opens
 * in a new tab. Without wallets it shows the empty state, or nothing when `config.showEmptyState` is `false`.
 *
 * Keyboard shortcuts (`config.enableKeyboardShortcuts`) work while the focus is inside the screen.
 *
 * Props: {@link ConnectionsContentProps}.
 */
export const ConnectionsContent: React.FC<ConnectionsContentProps> = ({ className, customization }) => {
  const labels = useNovaConnectLabels();
  const { setIsConnectModalOpen, appChains, solanaRPCUrls } = useNovaConnect();
  const connections = useSatelliteConnectStore((store) => store.connections);
  const connectorName = useConnectorName();
  const activeConnection = useSatelliteConnectStore((store) => store.activeConnection);
  const switchConnection = useSatelliteConnectStore((store) => store.switchConnection);
  const disconnect = useSatelliteConnectStore((store) => store.disconnect);
  const connect = useSatelliteConnectStore((store) => store.connect);
  const getAdapter = useSatelliteConnectStore((store) => store.getAdapter);
  const connecting = useSatelliteConnectStore((store) => store.connecting);
  const store = useContext(SatelliteStoreContext);
  // The wallets of the store, updated when wallets are added after the modal opened
  const allConnectors = useWalletConnectors() ?? {};

  // Fetch ENS/SNS name and avatar for active connection
  const { ensNameAbbreviated } = useGetWalletNameAndAvatar({
    abbreviateSymbols: 6,
    maxNameLength: 20,
  });

  // Track which recent connector is currently connecting
  const [connectingRecent, setConnectingRecent] = useState<ConnectorType | null>(null);

  // ARIA live region for announcements
  const [announcement, setAnnouncement] = useState<string>('');
  // Single tracked timer so consecutive announcements replace the prior timeout and unmount clears it cleanly.
  const announcementTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const announce = useCallback((message: string) => {
    if (announcementTimerRef.current) {
      clearTimeout(announcementTimerRef.current);
    }
    setAnnouncement(message);
    announcementTimerRef.current = setTimeout(() => {
      announcementTimerRef.current = null;
      setAnnouncement('');
    }, 3000);
  }, []);

  useEffect(
    () => () => {
      if (announcementTimerRef.current) {
        clearTimeout(announcementTimerRef.current);
        announcementTimerRef.current = null;
      }
    },
    [],
  );

  // What to say of a recent wallet that did not connect: `connect` does not reject, and while a wallet is connected no toast
  // tells it
  const [connectFailure, setConnectFailure] = useState<'connectionError' | 'signInNotConfirmed' | null>(null);

  // Extract customization options
  const {
    showEmptyState = true,
    showAddWalletButton = true,
    showRecentSection = true,
    maxRecentConnections = 10,
    enableKeyboardShortcuts = true,
    autoFocus = false,
    testIds,
  } = customization?.config ?? {};

  const emptyStateMessage = customization?.labels?.emptyStateMessage ?? labels.noConnectionsFound;
  const containerAriaLabel = customization?.labels?.containerAriaLabel ?? labels.walletConnectionsManager;

  // Ref for container element for focus management
  const containerRef = useRef<HTMLDivElement>(null);

  /**
   * Auto-focus first interactive element on mount if enabled
   */
  useEffect(() => {
    if (autoFocus && containerRef.current) {
      const firstInteractive = containerRef.current.querySelector<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (firstInteractive) {
        firstInteractive.focus();
      }
    }
  }, [autoFocus]);

  // Custom Components
  const Container = customization?.components?.Container || DefaultContainer;
  const ActiveConnectorsSection = customization?.components?.ActiveConnectorsSection || DefaultActiveConnectorsSection;
  const RecentlyConnectedSection =
    customization?.components?.RecentlyConnectedSection || DefaultRecentlyConnectedSection;
  const ActiveConnectorRow = customization?.components?.ActiveConnectorRow || DefaultActiveConnectorRow;
  const ConnectedConnectorRow = customization?.components?.ConnectedConnectorRow || DefaultConnectedConnectorRow;
  const RecentlyConnectedRow = customization?.components?.RecentlyConnectedRow || DefaultRecentlyConnectedRow;

  /**
   * Convert connections Record to array for rendering
   */
  /**
   * Convert connections Record to array for rendering
   */
  const connectionsList = useMemo(() => {
    if (!connections) return [];
    return Object.values(connections);
  }, [connections]);

  /**
   * Recently Connected List State Management
   */
  const [recentListState, setRecentListState] = useState<[ConnectorType, RecentlyConnectedConnectorData][]>([]);

  // Initialize and update recent list
  const updateRecentList = useCallback(() => {
    const allRecent = recentlyConnectedConnectorsListHelpers.getConnectorsSortedByTime();
    // Filter out currently connected wallets
    const filtered = allRecent.filter(([type]) => !connections?.[type]);
    setRecentListState(filtered.slice(0, maxRecentConnections));
  }, [connections, maxRecentConnections]);

  // Initial load and sync with connections changes and cross-tab recent wallet updates
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    updateRecentList();
    if (typeof window === 'undefined') return;
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === recentlyConnectedConnectorsListHelpers.STORAGE_KEY) {
        updateRecentList();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
    };
  }, [updateRecentList]);

  /**
   * Handle switching to a different connection with custom handlers and announcements
   */
  const handleSwitch = useCallback(
    async (connectorType: ConnectorType) => {
      try {
        // Custom before switch handler
        if (customization?.handlers?.onBeforeSwitch) {
          const shouldProceed = await customization.handlers.onBeforeSwitch(connectorType);
          if (!shouldProceed) return;
        }

        await switchConnection(connectorType);

        // Announce to screen readers
        const walletName = connectorName(connectorType);
        const announcement =
          customization?.labels?.switchAnnouncement?.(walletName) ??
          formatLabel(labels.switchedToWallet, { name: walletName });
        announce(announcement);

        // Custom after switch handler
        if (customization?.handlers?.onAfterSwitch) {
          customization.handlers.onAfterSwitch(connectorType);
        }
      } catch (error) {
        console.error('Failed to switch connection:', error);
        if (customization?.handlers?.onSwitchError) {
          customization.handlers.onSwitchError(connectorType, error as Error);
        }
      }
    },
    [switchConnection, customization, labels, connectorName, announce],
  );

  /**
   * Handle disconnecting a specific wallet with custom handlers and announcements
   */
  const handleDisconnect = useCallback(
    async (connectorType: ConnectorType | undefined, event: React.SyntheticEvent) => {
      event.stopPropagation();
      if (!connectorType) return;

      try {
        // Custom before disconnect handler
        if (customization?.handlers?.onBeforeDisconnect) {
          const shouldProceed = await customization.handlers.onBeforeDisconnect(connectorType);
          if (!shouldProceed) return;
        }

        // Await disconnect completion before announcing or invoking onAfterDisconnect so failures route to catch.
        await disconnect(connectorType);

        // Announce to screen readers
        const walletName = connectorName(connectorType);
        const announcement =
          customization?.labels?.disconnectAnnouncement?.(walletName) ??
          formatLabel(labels.disconnectedWallet, { name: walletName });
        announce(announcement);

        // Custom after disconnect handler
        if (customization?.handlers?.onAfterDisconnect) {
          customization.handlers.onAfterDisconnect(connectorType);
        }
      } catch (error) {
        console.error('Failed to disconnect:', error);
        if (customization?.handlers?.onDisconnectError) {
          customization.handlers.onDisconnectError(connectorType, error as Error);
        }
      }
    },
    [disconnect, customization, labels, connectorName, announce],
  );

  /**
   * Handle connecting a recent wallet with custom handlers and announcements
   */
  const handleConnectRecent = useCallback(
    async (address: string, connectorType: ConnectorType) => {
      setConnectingRecent(connectorType);
      try {
        // Custom before connect handler
        if (customization?.handlers?.onBeforeConnect) {
          const shouldProceed = await customization.handlers.onBeforeConnect(connectorType);
          if (!shouldProceed) {
            setConnectingRecent(null);
            return;
          }
        }

        // The first chain of the app for the network of the wallet, as in the connect modal
        const adapter = getAdapterFromConnectorType(connectorType);
        const chainId = getConnectChainId({
          selectedAdapter: adapter,
          appChains,
          solanaRPCUrls,
        });
        const walletName = connectorName(connectorType);
        if (isImpersonatedConnector(connectorType)) setImpersonatedAddressForAdapter(address.trim(), adapter);
        setConnectFailure(null);
        await connect({ connectorType, chainId });

        const state = store?.getState();
        if (state?.connectionError) {
          // User declining the wallet prompt, or signing out during it, is not an error condition; stay quiet and skip
          // onConnectError.
          const isNotConfirmed = isSignInNotConfirmed(state.connectionError);
          if (
            !isNotConfirmed &&
            (isUserRejection(state.connectionError) || isSignInInterrupted(state.connectionError))
          ) {
            return;
          }
          const failure = isNotConfirmed ? 'signInNotConfirmed' : 'connectionError';
          setConnectFailure(failure);
          announce(labels[failure]);
          customization?.handlers?.onConnectError?.(connectorType, new Error(state.connectionError.message));
          return;
        }
        // Another wallet was chosen meanwhile: this one is not the one to announce
        if (!state || !isConnectedAfterAttempt(state, connectorType)) return;

        // Announce to screen readers
        const announcement =
          customization?.labels?.connectAnnouncement?.(walletName) ??
          formatLabel(labels.connectedWallet, { name: walletName });
        announce(announcement);

        // Custom after connect handler
        if (customization?.handlers?.onAfterConnect) {
          customization.handlers.onAfterConnect(connectorType);
        }
      } catch (error) {
        if (isUserRejection(error)) return;
        console.error('Failed to reconnect:', error);
        if (customization?.handlers?.onConnectError) {
          customization.handlers.onConnectError(connectorType, error as Error);
        }
      } finally {
        setConnectingRecent(null);
      }
    },
    [connect, store, customization, labels, appChains, solanaRPCUrls, connectorName, announce],
  );

  /**
   * Handle removing a recent wallet from history
   */
  const play = useNovaSounds();
  const { look } = useNovaIcons();
  const handleRemoveRecent = useCallback(
    (connectorType: ConnectorType, event: React.MouseEvent) => {
      event.stopPropagation();
      recentlyConnectedConnectorsListHelpers.removeConnector(connectorType);
      updateRecentList(); // Manually update state to reflect changes immediately
      play('remove');
    },
    [updateRecentList, play],
  );

  /**
   * Keyboard shortcuts, on the container: they work only while the focus is inside the screen
   */
  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!enableKeyboardShortcuts || !(event.ctrlKey || event.metaKey)) return;

    const shortcuts = { ...DEFAULT_KEYBOARD_SHORTCUTS, ...customization?.config?.keyboardShortcuts };
    const currentIndex = connectionsList.findIndex((c) => c.connectorType === activeConnection?.connectorType);

    // Next connection (Ctrl/Cmd + ArrowDown by default)
    if (event.key === shortcuts.nextConnection) {
      event.preventDefault();
      if (currentIndex < connectionsList.length - 1) {
        void handleSwitch(connectionsList[currentIndex + 1].connectorType);
      }
      return;
    }

    // Previous connection (Ctrl/Cmd + ArrowUp by default)
    if (event.key === shortcuts.prevConnection) {
      event.preventDefault();
      if (currentIndex > 0) {
        void handleSwitch(connectionsList[currentIndex - 1].connectorType);
      }
      return;
    }

    // Disconnect the active wallet (Ctrl/Cmd + Backspace by default)
    if (event.key === shortcuts.disconnect && activeConnection) {
      event.preventDefault();
      void handleDisconnect(activeConnection.connectorType, event);
    }
  };

  // `undefined` when the chain of the active connection has no valid http(s) block explorer
  const activeExplorerLink = (() => {
    if (!activeConnection?.connectorType) return undefined;
    try {
      const adapter = getAdapter(getAdapterFromConnectorType(activeConnection.connectorType));
      return safeHttpUrl(
        adapter?.getExplorerUrl?.(
          `/address/${encodeURIComponent(activeConnection.address)}`,
          setChainId(activeConnection.chainId),
        ),
      );
    } catch {
      return undefined;
    }
  })();

  if (connectionsList.length === 0 && recentListState.length === 0) {
    if (!showEmptyState) return null;

    return (
      <Container
        className={cn(
          'novacon:flex novacon:flex-col novacon:items-center novacon:justify-center novacon:p-8',
          customization?.classNames?.emptyState?.(),
          className,
        )}
        isEmpty={true}
        connectionsCount={0}
        recentCount={0}
      >
        <p
          className={cn('novacon:text-[var(--tuwa-text-secondary)]', customization?.classNames?.emptyStateMessage?.())}
          role="status"
        >
          {emptyStateMessage}
        </p>
      </Container>
    );
  }

  return (
    <Container
      className={
        customization?.classNames?.container?.({
          connectionsCount: connectionsList.length,
          recentCount: recentListState.length,
        }) ?? cn('novacon:flex novacon:flex-col novacon:gap-6 novacon:p-4', className)
      }
      isEmpty={false}
      connectionsCount={connectionsList.length}
      recentCount={recentListState.length}
      role="region"
      aria-label={containerAriaLabel}
      data-testid={testIds?.container}
      onKeyDown={handleKeyDown}
      ref={containerRef}
    >
      {/* ARIA Live Region for announcements */}
      <div role="status" aria-live="polite" aria-atomic="true" className="novacon:sr-only">
        {announcement}
      </div>
      {/* Active Connectors Section */}
      {connectionsList.length > 0 && (
        <ActiveConnectorsSection
          count={connectionsList.length}
          classNames={{
            title: customization?.classNames?.activeSectionTitle?.(),
            wrapper: customization?.classNames?.activeSectionWrapper?.(),
          }}
        >
          {/* Active Connection */}
          {activeConnection?.connectorType && (
            <ActiveConnectorRow
              connectorType={activeConnection.connectorType}
              address={shortAddress(activeConnection.address ?? '')}
              fullAddress={activeConnection.address}
              displayName={ensNameAbbreviated}
              chainId={activeConnection.chainId}
              isActive={true}
              onDisconnect={(e) => handleDisconnect(activeConnection.connectorType, e)}
              explorerLink={activeExplorerLink}
              icon={isImpersonatedWalletName(activeConnection.connectorType) ? undefined : activeConnection.icon}
              classNames={{
                container: customization?.classNames?.activeRowContainer?.({
                  connectorType: activeConnection.connectorType,
                  hasExplorer: Boolean(activeExplorerLink),
                }),
                badge: customization?.classNames?.activeRowBadge?.(),
                content: customization?.classNames?.activeRowContent?.(),
                walletName: customization?.classNames?.activeRowWalletName?.(),
                connectorName: customization?.classNames?.activeRowConnectorName?.(),
                actionsContainer: customization?.classNames?.activeRowActionsContainer?.(),
                copyButton: customization?.classNames?.activeRowCopyButton?.(),
                copyIcon: customization?.classNames?.activeRowCopyIcon?.(),
                explorerButton: customization?.classNames?.activeRowExplorerButton?.(),
                explorerIcon: customization?.classNames?.activeRowExplorerIcon?.(),
                disconnectButton: customization?.classNames?.activeRowDisconnectButton?.(),
                iconWrapper: customization?.classNames?.connectorIconWrapper?.({ size: 40 }),
                iconBadge: customization?.classNames?.connectorIconBadge?.({ badgeSize: 20 }),
              }}
            />
          )}

          {/* Other Connected Wallets */}
          {connectionsList
            .filter((c) => c.connectorType !== activeConnection?.connectorType)
            .map((connection) => (
              <ConnectedConnectorRow
                key={connection.connectorType}
                connectorType={connection.connectorType}
                address={shortAddress(connection.address ?? '')}
                chainId={connection.chainId}
                isActive={false}
                onSwitch={() => handleSwitch(connection.connectorType)}
                onDisconnect={(e) => handleDisconnect(connection.connectorType, e)}
                icon={isImpersonatedWalletName(connection.connectorType) ? undefined : connection.icon}
                classNames={{
                  container: customization?.classNames?.connectedRowContainer?.({
                    connectorType: connection.connectorType,
                  }),
                  switchIndicator: customization?.classNames?.connectedRowSwitchIndicator?.(),
                  switchIcon: customization?.classNames?.connectedRowSwitchIcon?.(),
                  content: customization?.classNames?.connectedRowContent?.(),
                  walletName: customization?.classNames?.connectedRowWalletName?.(),
                  connectorName: customization?.classNames?.connectedRowConnectorName?.(),
                  disconnectButton: customization?.classNames?.connectedRowDisconnectButton?.(),
                  disconnectIcon: customization?.classNames?.connectedRowDisconnectIcon?.(),
                  iconWrapper: customization?.classNames?.connectorIconWrapper?.({ size: 32 }),
                  iconBadge: customization?.classNames?.connectorIconBadge?.({ badgeSize: 16 }),
                }}
              />
            ))}
        </ActiveConnectorsSection>
      )}

      {/* Recently Connected Section */}
      {showRecentSection && recentListState.length > 0 && (
        <RecentlyConnectedSection
          classNames={{
            title: customization?.classNames?.recentSectionTitle?.(),
            list: customization?.classNames?.recentSectionList?.(),
          }}
        >
          {recentListState.map(([connectorType, data]) => {
            // Use a more direct approach with explicit type casting
            const isAvailable = allConnectors[getAdapterFromConnectorType(connectorType)]?.some((c) => {
              // Safely check if c is a valid object with a name property
              if (c && typeof c === 'object' && 'name' in c && typeof (c as { name: unknown }).name === 'string') {
                return (
                  getConnectorTypeFromName(getAdapterFromConnectorType(connectorType), (c as { name: string }).name) ===
                  connectorType
                );
              }
              return false;
            });
            return (
              <RecentlyConnectedRow
                key={connectorType}
                connectorType={connectorType}
                address={shortAddress(data.address ?? '')}
                timestamp={data.disconnectedTimestamp}
                onConnect={isAvailable ? () => handleConnectRecent(data.address, connectorType) : undefined}
                onRemove={(e) => handleRemoveRecent(connectorType, e)}
                icon={isImpersonatedWalletName(connectorType) ? undefined : data.icon}
                isConnecting={connecting && connectingRecent === connectorType}
                classNames={{
                  container: customization?.classNames?.recentRowContainer?.({
                    connectorType,
                    isConnecting: connecting && connectingRecent === connectorType,
                  }),
                  content: customization?.classNames?.recentRowContent?.(),
                  walletName: customization?.classNames?.recentRowWalletName?.(),
                  connectorName: customization?.classNames?.recentRowConnectorName?.(),
                  actionsContainer: customization?.classNames?.recentRowActionsContainer?.(),
                  connectButton: customization?.classNames?.recentRowConnectButton?.({
                    isConnecting: connecting && connectingRecent === connectorType,
                  }),
                  connectSpinner: customization?.classNames?.recentRowConnectSpinner?.(),
                  removeButton: customization?.classNames?.recentRowRemoveButton?.({
                    isConnecting: connecting && connectingRecent === connectorType,
                  }),
                  removeIcon: customization?.classNames?.recentRowRemoveIcon?.(),
                  iconWrapper: customization?.classNames?.connectorIconWrapper?.({ size: 32 }),
                  iconBadge: customization?.classNames?.connectorIconBadge?.({ badgeSize: 16 }),
                }}
              />
            );
          })}
        </RecentlyConnectedSection>
      )}

      {connectFailure && (
        <p role="alert" className="novacon:mt-2 novacon:text-sm novacon:text-[var(--tuwa-error-text)]">
          {labels[connectFailure]}
        </p>
      )}

      {showAddWalletButton && (
        <button
          type="button"
          onClick={() => {
            play('addWallet');
            setIsConnectModalOpen(true);
          }}
          className={cn(
            'tuwa-add-wallet novacon:relative novacon:mt-2 novacon:flex novacon:w-full novacon:cursor-pointer novacon:items-center novacon:gap-3 novacon:rounded-[var(--tuwa-rounded-corners)] novacon:p-3 novacon:text-left novacon:font-mono novacon:text-sm novacon:font-medium novacon:text-[var(--tuwa-text-primary)]',
            customization?.classNames?.addWalletButton?.(),
          )}
        >
          {look === 'pixel' ? (
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              shapeRendering="crispEdges"
              className="novacon:h-8 novacon:w-8 novacon:shrink-0"
            >
              {ADD_WALLET_DOTS.map(({ x, y }, index) => (
                <rect
                  key={`${x}-${y}`}
                  className={index % 2 ? 'tuwa-add-wallet-px-dot tuwa-add-wallet-px-dot--b' : 'tuwa-add-wallet-px-dot'}
                  x={x}
                  y={y}
                  width={1}
                  height={1}
                />
              ))}
              <path className="tuwa-add-wallet-px-plus" d="M7 4h2v3h3v2h-3v3h-2v-3h-3v-2h3z" />
            </svg>
          ) : (
            <svg
              aria-hidden="true"
              viewBox="0 0 32 32"
              fill="none"
              className="novacon:h-8 novacon:w-8 novacon:shrink-0"
            >
              <rect className="tuwa-add-wallet-ring" x="1" y="1" width="30" height="30" />
              <path className="tuwa-add-wallet-plus" d="M16 10.5v11M10.5 16h11" />
            </svg>
          )}
          <span className="novacon:min-w-0 novacon:flex-1 novacon:font-mono novacon:text-xs novacon:font-bold novacon:uppercase novacon:tracking-[0.12em]">
            {labels.connectNewWallet}
          </span>
          {look === 'pixel' ? (
            <NovaSetIcon
              outline="ArrowRightIcon"
              aria-hidden="true"
              className="tuwa-add-wallet-px-arrow novacon:h-4 novacon:w-4 novacon:shrink-0"
            />
          ) : (
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              fill="none"
              className="tuwa-add-wallet-arrow novacon:h-4 novacon:w-4 novacon:shrink-0"
            >
              <path d="M3 8h10M9 4l4 4-4 4" />
            </svg>
          )}
        </button>
      )}
    </Container>
  );
};

ConnectionsContent.displayName = 'ConnectionsContent';

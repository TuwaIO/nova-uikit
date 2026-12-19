import {
  AnimatedHeight,
  CloseIcon,
  cn,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  ExternalLinkIcon,
  NovaSetIcon,
  primaryButtonClasses,
  safeHttpUrl,
  standardButtonClasses,
  useNovaSounds,
} from '@tuwaio/nova-core';
import {
  ConnectorType,
  formatConnectorName,
  getConnectorTypeFromName,
  getNetworkData,
  IMPERSONATED_CONNECTOR_ID,
  OrbitAdapter,
  TuwaErrorState,
  waitFor,
} from '@tuwaio/orbit-core';
import { motion } from 'framer-motion';
import React, {
  ComponentPropsWithoutRef,
  ComponentType,
  forwardRef,
  memo,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from 'react';

import { ConnectContentType, useNovaConnect, useNovaConnectLabels } from '../../hooks';
import { useWalletConnectors } from '../../hooks/useWalletConnectors';
import { Connector, SatelliteStoreContext, useSatelliteConnectStore } from '../../satellite';
import { InitialChains } from '../../types';
import { getConnectChainId, getFilteredConnectors } from '../../utils';
import { isValidImpersonatedAddress, setImpersonatedAddressForAdapter } from '../../utils/impersonated';
import { isConnectedAfterAttempt } from '../../utils/isConnectedAfterAttempt';
import { isImpersonatedConnector } from '../ConnectedModal/connectorName';
import { AboutWallets, AboutWalletsCustomization } from './AboutWallets';
import { Connecting, ConnectingCustomization } from './Connecting';
import { ConnectorsSelections, ConnectorsSelectionsCustomization } from './ConnectorsSelections';
import { GetWallet, GetWalletCustomization } from './GetWallet';
import { ImpersonateForm, ImpersonateFormCustomization } from './ImpersonatedForm';
import { LegalDisclaimer, LegalDisclaimerCustomization } from './LegalDisclaimer';
import { NetworkSelections, NetworkSelectionsCustomization } from './NetworkSelections';
import { NetworkTabs, NetworkTabsCustomization } from './NetworkTabs';
import { RememberWallet, RememberWalletCustomization } from './RememberWallet';

/**
 * A wallet with its connectors on each network (the connectors of the Satellite store grouped by wallet name).
 */
export interface GroupedConnector {
  /** Name of the wallet connector */
  name: string;
  /** Optional icon for the wallet */
  icon?: string;
  /** Array of supported network adapters */
  adapters: OrbitAdapter[];
  /** Array of connectors with their associated adapters */
  connectors: (Connector & {
    /** Adapter of the connector */
    adapter: OrbitAdapter;
  })[];
}

/**
 * State of the {@link ConnectModal}, passed to its custom components, class name generators and handlers.
 */
export interface ConnectModalData {
  /** Current content type being displayed */
  contentType: ConnectContentType;
  /** Selected network adapter (`undefined` shows the connectors of all networks) */
  selectedAdapter: OrbitAdapter | undefined;
  /** The selected wallet, as `formatConnectorName` of `@tuwaio/orbit-core` returns it */
  activeConnector: string | undefined;
  /** Address typed in the impersonation form */
  impersonatedAddress: string;
  /** Whether the wallet has just connected (`true` for 500 ms before the modal closes) */
  isConnected: boolean;
  /** Whether modal is open */
  isOpen: boolean;
  /** `connectionError` of the Satellite store, or `null` */
  error: Error | TuwaErrorState | null | undefined;
  /**
   * Connectors of the Satellite store by adapter (`useWalletConnectors`: updated while the modal is open when wallets are
   * added or removed; `undefined` while the modal is closed)
   */
  connectors: Record<string, Connector[]>;
  /** Filtered connectors for current adapter */
  filteredConnectors: GroupedConnector[];
  /** Current labels from i18n */
  labels: ReturnType<typeof useNovaConnectLabels>;
}

/**
 * The action button in the footer of the {@link ConnectModal}, which depends on the content type.
 */
export interface BottomButtonConfig {
  /** Button title text */
  title: string;
  /** Button click handler */
  onClick: () => void | Promise<void>;
  /** Whether button is disabled (not set by the modal) */
  disabled?: boolean;
  /** Shows `Loading...` and disables the button (not set by the modal) */
  loading?: boolean;
  /** Whether it opens another site: the button shows the icon of an external link */
  isExternal?: boolean;
}

// --- Component Props Types ---
/**
 * Props for a custom container of the modal content (`customization.components.ModalContainer`).
 */
export type ConnectModalContainerProps = {
  /** Classes from `classNames.modalContainer` */
  className?: string;
  /** The header, main content and footer */
  children: React.ReactNode;
  /** State of the modal */
  modalData: ConnectModalData;
} & React.RefAttributes<HTMLDivElement>;

/**
 * Props for a custom modal header.
 */
export type ConnectModalHeaderProps = {
  /** Classes from `classNames.header` */
  className?: string;
  /** The title and the close button */
  children: React.ReactNode;
  /** State of the modal */
  modalData: ConnectModalData;
} & React.RefAttributes<HTMLDivElement>;

/**
 * Props for a custom info button (shown on the connectors screen).
 */
export type ConnectModalInfoButtonProps = {
  /** Classes from `classNames.infoButton` */
  className?: string;
  /** Runs `handlers.onInfoClick`, or shows the "About wallets" screen */
  onClick: () => void;
  /** From `config.ariaLabels.infoButton`, or the `aboutWallets` label */
  'aria-label'?: string;
  /** State of the modal */
  modalData: ConnectModalData;
} & React.RefAttributes<HTMLButtonElement>;

/**
 * Props for a custom modal title.
 */
export type ConnectModalTitleProps = {
  /** Classes from `classNames.title` */
  className?: string;
  /** The info button (connectors screen) and the title of the current screen */
  children: React.ReactNode;
  /** State of the modal */
  modalData: ConnectModalData;
} & React.RefAttributes<HTMLDivElement>;

/**
 * Props for a custom close button.
 */
export type ConnectModalCloseButtonProps = {
  /** Classes from `classNames.closeButton` */
  className?: string;
  /** Closes the modal (through `handlers.onOpenChange` when set) */
  onClick: () => void;
  /** From `config.ariaLabels.closeButton`, or the `closeModal` label */
  'aria-label'?: string;
  /** State of the modal */
  modalData: ConnectModalData;
} & React.RefAttributes<HTMLButtonElement>;

/**
 * Props for a custom main content wrapper (a `main` element by default).
 */
export type ConnectModalMainContentProps = {
  /** Classes from `classNames.mainContent` */
  className?: string;
  /** The content of the current screen */
  children: React.ReactNode;
  /** State of the modal */
  modalData: ConnectModalData;
} & React.RefAttributes<HTMLDivElement>;

/**
 * Props for a custom footer.
 */
export type ConnectModalFooterProps = {
  /** Classes from `classNames.footer` */
  className?: string;
  /** The back button and the action button */
  children: React.ReactNode;
  /** State of the modal */
  modalData: ConnectModalData;
} & React.RefAttributes<HTMLDivElement>;

/**
 * Props for a custom back button (shown on every screen except the connectors one).
 */
export type ConnectModalBackButtonProps = {
  /** Classes from `classNames.backButton` */
  className?: string;
  /** Runs `handlers.onBack`, or goes back to the connectors screen */
  onClick: () => void;
  /** From `config.ariaLabels.backButton`, or the `backToPreviousStep` label */
  'aria-label'?: string;
  /** The `back` label */
  children: React.ReactNode;
  /** State of the modal */
  modalData: ConnectModalData;
} & React.RefAttributes<HTMLButtonElement>;

/**
 * Props for a custom action button of the footer.
 */
export type ConnectModalActionButtonProps = {
  /** Classes from `classNames.actionButton` */
  className?: string;
  /** `buttonConfig.onClick` */
  onClick: () => void | Promise<void>;
  /** ID of the action description */
  'aria-describedby'?: string;
  /** `buttonConfig.title` */
  children: React.ReactNode;
  /** `buttonConfig.disabled` */
  disabled?: boolean;
  /** `buttonConfig.loading` */
  loading?: boolean;
  /** State of the modal */
  modalData: ConnectModalData;
  /** The button */
  buttonConfig: BottomButtonConfig;
} & React.RefAttributes<HTMLButtonElement>;

/**
 * Props for a custom description of the action button (visually hidden by default).
 */
export type ConnectModalActionDescriptionProps = {
  /** `bottom-action-description` */
  id?: string;
  /** Classes from `classNames.actionDescription` */
  className?: string;
  /** What the action button does, in English */
  children: React.ReactNode;
  /** State of the modal */
  modalData: ConnectModalData;
} & React.RefAttributes<HTMLSpanElement>;

/**
 * Props for a custom empty state (shown when the store returns no connectors).
 */
export type ConnectModalEmptyProps = {
  /** Classes from `classNames.emptyConnectors` */
  className?: string;
  /** The `noConnectorsAvailable` label */
  children: React.ReactNode;
  /** State of the modal */
  modalData: ConnectModalData;
} & React.RefAttributes<HTMLDivElement>;

/**
 * Customization options of {@link ConnectModal}.
 */
export type ConnectModalCustomization = {
  /** Custom components */
  components?: {
    /** Custom modal container */
    ModalContainer?: ComponentType<ConnectModalContainerProps>;
    /** Custom modal header */
    ModalHeader?: ComponentType<ConnectModalHeaderProps>;
    /** Custom info button */
    InfoButton?: ComponentType<ConnectModalInfoButtonProps>;
    /** Custom title */
    Title?: ComponentType<ConnectModalTitleProps>;
    /** Custom close button */
    CloseButton?: ComponentType<ConnectModalCloseButtonProps>;
    /** Custom main content wrapper */
    MainContent?: ComponentType<ConnectModalMainContentProps>;
    /** Custom footer */
    Footer?: ComponentType<ConnectModalFooterProps>;
    /** Custom back button */
    BackButton?: ComponentType<ConnectModalBackButtonProps>;
    /** Custom action button */
    ActionButton?: ComponentType<ConnectModalActionButtonProps>;
    /** Custom action description */
    ActionDescription?: ComponentType<ConnectModalActionDescriptionProps>;
    /** Custom dialog (default: `Dialog` from `@tuwaio/nova-core`) */
    Dialog?: ComponentType<ComponentPropsWithoutRef<typeof Dialog>>;
    /** Custom dialog content (default: `DialogContent` from `@tuwaio/nova-core`) */
    DialogContent?: ComponentType<ComponentPropsWithoutRef<typeof DialogContent>>;
    /**
     * Custom wrapper of the screens (default: `motion.div`). It receives `layoutRoot`: the layout animations inside it
     * (the network tabs) are measured relative to it, so they do not follow the window when it moves to stay centered.
     */
    MotionDiv?: ComponentType<ComponentPropsWithoutRef<typeof motion.div>>;
    /** Custom empty state */
    EmptyState?: ComponentType<ConnectModalEmptyProps>;
  };
  /** Custom class name generators */
  classNames?: {
    /**
     * Returns classes of the modal container, added to the default ones.
     *
     * @param params - The modal.
     * @param params.modalData - State of the modal.
     * @returns The classes.
     */
    modalContainer?: (params: { modalData: ConnectModalData }) => string;
    /**
     * Returns classes of the header, added to the default ones.
     *
     * @param params - The modal.
     * @param params.modalData - State of the modal.
     * @returns The classes.
     */
    header?: (params: { modalData: ConnectModalData }) => string;
    /**
     * Returns classes of the info button, added to the default ones.
     *
     * @param params - The modal.
     * @param params.modalData - State of the modal.
     * @returns The classes.
     */
    infoButton?: (params: { modalData: ConnectModalData }) => string;
    /**
     * Returns classes of the title, added to the default ones.
     *
     * @param params - The modal.
     * @param params.modalData - State of the modal.
     * @returns The classes.
     */
    title?: (params: { modalData: ConnectModalData }) => string;
    /**
     * Returns classes of the close button, added to the default ones.
     *
     * @param params - The modal.
     * @param params.modalData - State of the modal.
     * @returns The classes.
     */
    closeButton?: (params: { modalData: ConnectModalData }) => string;
    /**
     * Returns classes of the main content, added to the default ones.
     *
     * @param params - The modal.
     * @param params.modalData - State of the modal.
     * @returns The classes.
     */
    mainContent?: (params: { modalData: ConnectModalData }) => string;
    /**
     * Returns classes of the footer, added to the default ones.
     *
     * @param params - The modal.
     * @param params.modalData - State of the modal.
     * @returns The classes.
     */
    footer?: (params: { modalData: ConnectModalData }) => string;
    /**
     * Returns classes of the back button, added to the default ones.
     *
     * @param params - The modal.
     * @param params.modalData - State of the modal.
     * @returns The classes.
     */
    backButton?: (params: { modalData: ConnectModalData }) => string;
    /**
     * Returns classes of the action button, added to the default ones.
     *
     * @param params - The modal and the button.
     * @param params.modalData - State of the modal.
     * @param params.buttonConfig - The action button.
     * @returns The classes.
     */
    actionButton?: (params: { modalData: ConnectModalData; buttonConfig: BottomButtonConfig }) => string;
    /**
     * Returns classes of the action description, added to the default ones.
     *
     * @param params - The modal.
     * @param params.modalData - State of the modal.
     * @returns The classes.
     */
    actionDescription?: (params: { modalData: ConnectModalData }) => string;
    /**
     * Returns the classes of the empty state.
     *
     * @param params - The modal.
     * @param params.modalData - State of the modal.
     * @returns The classes.
     */
    emptyConnectors?: (params: { modalData: ConnectModalData }) => string;
  };
  /** Custom event handlers */
  handlers?: {
    /**
     * Replaces the open state change of the dialog (close button, Escape, click outside). The modal stays open until
     * the handler calls `setIsConnectModalOpen(open)` from `useNovaConnect`.
     *
     * @param open - The requested state.
     * @param modalData - State of the modal.
     */
    onOpenChange?: (open: boolean, modalData: ConnectModalData) => void;
    /**
     * Wraps the back button: call `originalHandler()` to go back to the connectors screen.
     *
     * @param modalData - State of the modal.
     * @param originalHandler - Shows the connectors screen.
     */
    onBack?: (modalData: ConnectModalData, originalHandler: () => void) => void;
    /**
     * Replaces the info button, which shows the "About wallets" screen by default.
     *
     * @param modalData - State of the modal.
     */
    onInfoClick?: (modalData: ConnectModalData) => void;
    /** Replace the action button of the footer on each screen */
    onActionClick?: {
      /**
       * Replaces "I don't have a wallet" of the connectors screen, which shows the "Get a wallet" screen by default.
       *
       * @param modalData - State of the modal.
       */
      connectors?: (modalData: ConnectModalData) => void;
      /**
       * Replaces the button of the "Get a wallet" screen, which opens the wallet list of the selected (or first)
       * network in a new tab by default (`ethereum.org` or `solana.com`, from `getNetworkData` of
       * `@tuwaio/orbit-core`).
       *
       * @param modalData - State of the modal.
       */
      getWallet?: (modalData: ConnectModalData) => void;
      /**
       * Replaces "Learn more" of the "About wallets" screen, which opens the wallet guide of the selected (or first)
       * network in a new tab by default.
       *
       * @param modalData - State of the modal.
       */
      about?: (modalData: ConnectModalData) => void;
      /**
       * Replaces "Connect" of the impersonation form. By default it validates the address for the selected network,
       * saves it to `localStorage` (`satellite-connect:impersonatedAddress` for EVM or
       * `satellite-connect:impersonatedSolanaAddress` for Solana) and connects the impersonated connector.
       *
       * @param modalData - State of the modal.
       * @returns Resolves when the action finishes.
       */
      impersonate?: (modalData: ConnectModalData) => Promise<void>;
      /**
       * Replaces "Try again", shown after a connection error, which connects the selected wallet again by default.
       *
       * @param modalData - State of the modal.
       * @returns Resolves when the action finishes.
       */
      connecting?: (modalData: ConnectModalData) => Promise<void>;
    };
  };
  /** Configuration options */
  config?: {
    /** Custom ARIA labels */
    ariaLabels?: {
      /**
       * Returns the ARIA label of the info button (default: the `aboutWallets` label).
       *
       * @param modalData - State of the modal.
       * @returns The label.
       */
      infoButton?: (modalData: ConnectModalData) => string;
      /**
       * Returns the ARIA label of the close button (default: the `closeModal` label).
       *
       * @param modalData - State of the modal.
       * @returns The label.
       */
      closeButton?: (modalData: ConnectModalData) => string;
      /**
       * Returns the ARIA label of the back button (default: the `backToPreviousStep` label).
       *
       * @param modalData - State of the modal.
       * @returns The label.
       */
      backButton?: (modalData: ConnectModalData) => string;
    };
    /**
     * Animation configuration.
     *
     * @deprecated No longer applied: the screens have no layout transition, and `DialogContent` of
     * `@tuwaio/nova-core` follows the height of the content. It will be removed in the next major version.
     */
    animation?: {
      /**
       * Duration of the former layout transition between screens, in seconds.
       *
       * @deprecated No longer applied (a layout transition stretched the window for a frame after a size change).
       */
      layoutDuration?: number;
      /**
       * Set the duration of the former layout transition to `0`.
       *
       * @deprecated No longer applied.
       */
      disabled?: boolean;
    };
  };
  /** Child component customizations */
  childComponents?: {
    /** AboutWallets customization */
    aboutWallets?: AboutWalletsCustomization;
    /** Connecting customization */
    connecting?: ConnectingCustomization;
    /** ConnectorsSelections customization */
    connectorsSelections?: ConnectorsSelectionsCustomization;
    /** GetWallet customization */
    getWallet?: GetWalletCustomization;
    /** ImpersonateForm customization */
    impersonateForm?: ImpersonateFormCustomization;
    /** NetworkSelections customization */
    networkSelections?: NetworkSelectionsCustomization;
    /** NetworkTabs customization */
    networkTabs?: NetworkTabsCustomization;
    /** LegalDisclaimer customization */
    legalDisclaimer?: LegalDisclaimerCustomization;
    /** RememberWallet customization (the "Remember this wallet" checkbox under the wallet list) */
    rememberWallet?: RememberWalletCustomization;
  };
};

/**
 * Helper function to safely get connector name from array
 */
function getConnectorName(
  connectors: Connector[] | undefined,
  activeConnector: string | undefined,
): string | undefined {
  if (!connectors || !Array.isArray(connectors) || !activeConnector) {
    return undefined;
  }

  // Use a more direct approach with explicit type casting
  const connector = connectors.find((c) => {
    // Safely check if c is a valid object with a name property
    if (c && typeof c === 'object' && 'name' in c && typeof (c as any).name === 'string') {
      return formatConnectorName((c as { name: string }).name) === activeConnector;
    }
    return false;
  });

  // Safely access the name property with type checking
  if (
    connector &&
    typeof connector === 'object' &&
    'name' in connector &&
    typeof (connector as any).name === 'string'
  ) {
    return (connector as { name: string }).name;
  }

  return undefined;
}

// --- Default Sub-Components ---
const DefaultModalContainer = forwardRef<HTMLDivElement, ConnectModalContainerProps>(
  // eslint-disable-next-line
  ({ className, children, modalData, ...props }, ref) => (
    <div
      ref={ref}
      className={cn('novacon:relative novacon:flex novacon:w-full novacon:flex-col', className)}
      {...props}
    >
      {children}
    </div>
  ),
);
DefaultModalContainer.displayName = 'DefaultModalContainer';

const DefaultModalHeader = forwardRef<HTMLDivElement, ConnectModalHeaderProps>(
  // eslint-disable-next-line
  ({ className, children, modalData, ...props }, ref) => (
    <div ref={ref} {...props}>
      <DialogHeader className={className}>{children}</DialogHeader>
    </div>
  ),
);
DefaultModalHeader.displayName = 'DefaultModalHeader';

const DefaultInfoButton = forwardRef<HTMLButtonElement, ConnectModalInfoButtonProps>(
  // eslint-disable-next-line
  ({ className, onClick, modalData, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(
        'novacon:cursor-pointer novacon:text-[var(--tuwa-text-secondary)] novacon:transition novacon:duration-300 novacon:ease-in-out novacon:active:scale-75 novacon:hover:scale-110 novacon:mr-1',
        className,
      )}
      type="button"
      onClick={onClick}
      {...props}
    >
      <NovaSetIcon outline="InformationCircleIcon" width={20} height={20} aria-hidden="true" />
    </button>
  ),
);
DefaultInfoButton.displayName = 'DefaultInfoButton';

const DefaultTitle = forwardRef<HTMLDivElement, ConnectModalTitleProps>(
  // eslint-disable-next-line
  ({ className, children, modalData, ...props }, ref) => (
    <DialogTitle ref={ref} className={cn('novacon:flex novacon:items-center', className)} {...props}>
      {children}
    </DialogTitle>
  ),
);
DefaultTitle.displayName = 'DefaultTitle';

const DefaultCloseButton = forwardRef<HTMLButtonElement, ConnectModalCloseButtonProps>(
  // eslint-disable-next-line
  ({ className, onClick, modalData, ...props }, ref) => (
    // Not wrapped in `DialogClose`: it would call `onOpenChange` a second time
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      className={cn(
        'novacon:cursor-pointer novacon:rounded-[var(--tuwa-rounded-corners)] novacon:p-1 novacon:text-[var(--tuwa-text-tertiary)] novacon:transition-colors novacon:hover:bg-[var(--tuwa-bg-muted)] novacon:hover:text-[var(--tuwa-text-primary)]',
        className,
      )}
      {...props}
    >
      <CloseIcon aria-hidden="true" />
    </button>
  ),
);
DefaultCloseButton.displayName = 'DefaultCloseButton';

const DefaultMainContent = forwardRef<HTMLDivElement, ConnectModalMainContentProps>(
  // eslint-disable-next-line
  ({ className, children, modalData, ...props }, ref) => (
    <div
      ref={ref}
      className={cn('novacon:flex novacon:flex-col novacon:gap-4 novacon:p-4', className)}
      id="connect-modal-content"
      {...props}
    >
      {children}
    </div>
  ),
);
DefaultMainContent.displayName = 'DefaultMainContent';

const DefaultFooter = forwardRef<HTMLDivElement, ConnectModalFooterProps>(
  // eslint-disable-next-line
  ({ className, children, modalData, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        'novacon:flex novacon:w-full novacon:items-center novacon:justify-between novacon:border-t novacon:border-[var(--tuwa-border-primary)] novacon:p-4',
        className,
      )}
      role="group"
      {...props}
    >
      {children}
    </div>
  ),
);
DefaultFooter.displayName = 'DefaultFooter';

const DefaultBackButton = forwardRef<HTMLButtonElement, ConnectModalBackButtonProps>(
  // eslint-disable-next-line
  ({ className, onClick, children, modalData, ...props }, ref) => (
    <button ref={ref} type="button" onClick={onClick} className={cn(standardButtonClasses, className)} {...props}>
      {children}
    </button>
  ),
);
DefaultBackButton.displayName = 'DefaultBackButton';

const DefaultActionButton = forwardRef<HTMLButtonElement, ConnectModalActionButtonProps>(
  // eslint-disable-next-line
  ({ className, onClick, children, disabled, loading, buttonConfig, modalData, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      className={cn(primaryButtonClasses, className)}
      {...props}
    >
      {loading ? modalData.labels.loading : children}
    </button>
  ),
);
DefaultActionButton.displayName = 'DefaultActionButton';

const DefaultActionDescription = forwardRef<HTMLSpanElement, ConnectModalActionDescriptionProps>(
  // eslint-disable-next-line
  ({ className, children, modalData, ...props }, ref) => (
    <span ref={ref} className={cn('novacon:sr-only', className)} {...props}>
      {children}
    </span>
  ),
);
DefaultActionDescription.displayName = 'DefaultActionDescription';

const DefaultEmptyState = forwardRef<HTMLDivElement, ConnectModalEmptyProps>(
  ({ children, className, ...props }, ref) => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { modalData: _modalData, ...restProps } = props;
    return (
      <div ref={ref} className={className} {...restProps}>
        {children}
      </div>
    );
  },
);
DefaultEmptyState.displayName = 'DefaultEmptyState';

/**
 * Props for the {@link ConnectModal} component. `appChains` and `solanaRPCUrls` choose the chain a wallet connects to.
 */
export interface ConnectModalProps extends InitialChains {
  /** Customization options */
  customization?: ConnectModalCustomization;
}

/** The screens of one choice of a wallet: Back from them is back to the list as it was. */
const SCREENS_OF_A_CHOICE: readonly ConnectContentType[] = ['network', 'connecting', 'impersonate'];

/**
 * The connect modal: wallet list with network tabs, network choice for multi-network wallets, connection progress
 * with retry, "About wallets", "Get a wallet" and the impersonation form. Open it with `setIsConnectModalOpen(true)`
 * from `useNovaConnect`; `NovaConnectProvider` renders it when `appChains` or `solanaRPCUrls` is set.
 *
 * Opening the modal resets it to the wallet list. A wallet connects through `connect` of the Satellite store to the
 * first chain of `appChains` (EVM) or the first cluster of `solanaRPCUrls` (Solana), and the modal closes 400 ms after
 * that wallet has become the active one. While the wallet has not answered the modal waits, and after 20 seconds it says to
 * check the wallet. The top edge of the window stays where it opened and its height follows the content. Texts
 * come from the Nova Connect labels, except a few English accessibility texts.
 *
 * Props: {@link ConnectModalProps}.
 *
 * @example
 * ```tsx
 * import { ConnectModal } from '@tuwaio/nova-connect/components';
 * import { mainnet, polygon } from 'viem/chains';
 *
 * export const Modal = (
 *   <ConnectModal
 *     appChains={[mainnet, polygon]}
 *     solanaRPCUrls={{ devnet: 'https://api.devnet.solana.com' }}
 *     customization={{
 *       classNames: {
 *         title: ({ modalData }) => (modalData.contentType === 'about' ? 'custom-about-title' : ''),
 *       },
 *     }}
 *   />
 * );
 * ```
 */
export const ConnectModal = memo<ConnectModalProps>(({ appChains, solanaRPCUrls, customization = {} }) => {
  const {
    isConnectModalOpen,
    setIsConnectModalOpen,
    setConnectModalContentType,
    setActiveConnector,
    setImpersonatedAddress,
    setIsConnected,
    connectModalContentType,
    selectedAdapter,
    setSelectedAdapter,
    connectModalAdapter,
    isConnected,
    activeConnector,
    impersonatedAddress,
  } = useNovaConnect();

  const connectionError = useSatelliteConnectStore((store) => store.connectionError);
  const connecting = useSatelliteConnectStore((store) => store.connecting);
  const connect = useSatelliteConnectStore((store) => store.connect);
  const activeConnection = useSatelliteConnectStore((store) => store.activeConnection);

  const labels = useNovaConnectLabels();
  const play = useNovaSounds();
  const store = useContext(SatelliteStoreContext);
  const resetConnectionError = useSatelliteConnectStore((state) => state.resetConnectionError);
  // The tab of the list when a wallet was chosen
  const tabBeforeChoice = useRef<OrbitAdapter | undefined>(undefined);
  // Tracks prior open state so programmatic closes clear connectionError without clearing unrelated errors on initial mount
  const wasOpenRef = useRef(isConnectModalOpen);
  // Attempt counter and timer handles so unmount, reopen, Back, or close cancels stale connect transitions
  const connectAttemptRef = useRef(0);
  const closeTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const cancelConnectTimers = useCallback(() => {
    connectAttemptRef.current += 1;
    for (const timer of closeTimersRef.current) clearTimeout(timer);
    closeTimersRef.current = [];
  }, []);

  useEffect(() => cancelConnectTimers, [cancelConnectTimers]);

  // The wallets of the store while the modal is open, updated when wallets are added after it opened
  const connectors = useWalletConnectors({ enabled: isConnectModalOpen });

  const filteredConnectors = useMemo(
    () => getFilteredConnectors({ connectors: connectors ?? {}, selectedAdapter }),
    [connectors, selectedAdapter],
  );

  // Memoize modal data for customization context
  const modalData = useMemo<ConnectModalData>(
    () => ({
      contentType: connectModalContentType,
      selectedAdapter,
      activeConnector,
      impersonatedAddress,
      isConnected,
      isOpen: isConnectModalOpen,
      error: connectionError ?? null,
      connectors: connectors!,
      filteredConnectors,
      labels,
    }),
    [
      connectModalContentType,
      selectedAdapter,
      activeConnector,
      impersonatedAddress,
      isConnected,
      isConnectModalOpen,
      connectionError,
      connectors,
      filteredConnectors,
      labels,
    ],
  );

  // Reset modal state when opened, cancel pending close timers on transitions, and clear connectionError on programmatic close
  useEffect(() => {
    const wasOpen = wasOpenRef.current;
    wasOpenRef.current = isConnectModalOpen;
    cancelConnectTimers();
    if (isConnectModalOpen) {
      setConnectModalContentType('connectors');
      setSelectedAdapter(connectModalAdapter);
      setActiveConnector(undefined);
      setImpersonatedAddress('');
      setIsConnected(false);
    } else if (wasOpen) {
      resetConnectionError?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isConnectModalOpen]);

  // Extract customization options
  const { components = {}, classNames = {}, handlers = {}, config = {}, childComponents = {} } = customization;

  // Component selections with defaults
  const ModalContainer = components.ModalContainer || DefaultModalContainer;
  const ModalHeader = components.ModalHeader || DefaultModalHeader;
  const InfoButton = components.InfoButton || DefaultInfoButton;
  const Title = components.Title || DefaultTitle;
  const CloseButton = components.CloseButton || DefaultCloseButton;
  const MainContent = components.MainContent || DefaultMainContent;
  const Footer = components.Footer || DefaultFooter;
  const BackButton = components.BackButton || DefaultBackButton;
  const ActionButton = components.ActionButton || DefaultActionButton;
  const ActionDescription = components.ActionDescription || DefaultActionDescription;
  const CustomEmptyState = components.EmptyState || DefaultEmptyState;
  const CustomDialog = components.Dialog || Dialog;
  const CustomDialogContent = components.DialogContent || DialogContent;
  const CustomMotionDiv = components.MotionDiv || motion.div;

  /**
   * Gets the appropriate title for the current modal content
   */
  const getTitle = useCallback(() => {
    switch (connectModalContentType) {
      case 'about':
        return labels.aboutWallets;
      case 'getWallet':
        return labels.getWallet;
      case 'connecting':
        if (selectedAdapter && activeConnector && connectors) {
          const connectorName = getConnectorName(connectors[selectedAdapter], activeConnector);
          return connectorName || labels.connectingEllipsis;
        }
        return labels.connectingEllipsis;
      case 'impersonate':
        return labels.connectImpersonatedWallet;
      default:
        return labels.connectWallet;
    }
  }, [connectModalContentType, selectedAdapter, activeConnector, connectors, labels]);

  /**
   * Determines the content type to navigate back to
   */
  const goBackContentType = useCallback((): ConnectContentType => {
    switch (connectModalContentType) {
      default:
        return 'connectors';
    }
  }, [connectModalContentType]);

  /**
   * Handle modal open/close with custom handler
   */
  const handleOpenChange = useCallback(
    (open: boolean) => {
      // Told by now, and left in the store it hid what came later
      if (!open) {
        cancelConnectTimers();
        resetConnectionError();
      }
      if (handlers?.onOpenChange) {
        handlers.onOpenChange(open, modalData);
      } else {
        setIsConnectModalOpen(open);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [handlers?.onOpenChange, modalData, setIsConnectModalOpen, resetConnectionError, cancelConnectTimers],
  );

  /**
   * Handle back navigation with custom handler
   */
  const handleBack = useCallback(() => {
    const originalHandler = () => {
      // Cancel any in-flight connect attempt and clear the previous wallet's error before returning
      cancelConnectTimers();
      resetConnectionError();
      const previous = goBackContentType();
      // `selectedAdapter` is also the wallet's own chain family: Back left the list narrowed to it, with the tab of All gone
      if (previous === 'connectors' && SCREENS_OF_A_CHOICE.includes(connectModalContentType)) {
        setSelectedAdapter(tabBeforeChoice.current);
      }
      setConnectModalContentType(previous);
    };

    if (handlers?.onBack) {
      handlers.onBack(modalData, originalHandler);
    } else {
      originalHandler();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    handlers?.onBack,
    modalData,
    setConnectModalContentType,
    goBackContentType,
    connectModalContentType,
    resetConnectionError,
    cancelConnectTimers,
  ]);

  /**
   * Handle info button click
   */
  const handleInfoClick = useCallback(() => {
    cancelConnectTimers();
    if (handlers?.onInfoClick) {
      handlers.onInfoClick(modalData);
    } else {
      setConnectModalContentType('about');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handlers?.onInfoClick, modalData, setConnectModalContentType, cancelConnectTimers]);

  /**
   * Generic connection handler
   */
  const handleConnect = useCallback(
    async (connectorType: ConnectorType, adapter: OrbitAdapter) => {
      const attemptId = ++connectAttemptRef.current;
      for (const timer of closeTimersRef.current) clearTimeout(timer);
      closeTimersRef.current = [];

      await connect({
        connectorType,
        chainId: getConnectChainId({ appChains, selectedAdapter: adapter, solanaRPCUrls }),
      });

      try {
        if (connectAttemptRef.current !== attemptId) return;
        if (!store || !isConnectedAfterAttempt(store.getState(), connectorType)) return;
        await waitFor(() => store.getState().activeConnection?.isConnected);
        if (connectAttemptRef.current !== attemptId) return;
        setIsConnected(true);
        const modalCloseTimer = setTimeout(() => {
          if (connectAttemptRef.current === attemptId) setIsConnectModalOpen(false);
        }, 400);
        const isConnectedTimer = setTimeout(() => {
          if (connectAttemptRef.current === attemptId) setIsConnected(false);
        }, 500);
        closeTimersRef.current = [modalCloseTimer, isConnectedTimer];
      } catch (error) {
        console.error(error);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [connect, appChains, selectedAdapter, solanaRPCUrls],
  );

  /**
   * Handle network selection click
   */
  const handleNetworkClick = useCallback(
    async (adapter: OrbitAdapter, connectorType: ConnectorType) => {
      setSelectedAdapter(adapter);
      if (activeConnector === IMPERSONATED_CONNECTOR_ID || isImpersonatedConnector(connectorType)) {
        setImpersonatedAddress('');
        setConnectModalContentType('impersonate');
        return;
      }
      setConnectModalContentType('connecting');
      await handleConnect(connectorType, adapter);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeConnector, handleConnect],
  );

  /**
   * Handle connector selection click
   */
  const handleConnectorClick = useCallback(
    (connector: GroupedConnector) => {
      setActiveConnector(formatConnectorName(connector.name));
      tabBeforeChoice.current = selectedAdapter;
      if (connector.adapters.length === 1) {
        setSelectedAdapter(connector.adapters[0]);
        setConnectModalContentType(
          formatConnectorName(connector.name) === IMPERSONATED_CONNECTOR_ID ? 'impersonate' : 'connecting',
        );
      } else {
        setConnectModalContentType('network');
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedAdapter],
  );

  /**
   * Renders the main content based on current modal state
   */
  const renderMainContent = useCallback(() => {
    switch (connectModalContentType) {
      case 'network':
        return (
          <NetworkSelections
            activeConnector={activeConnector}
            connectors={filteredConnectors}
            onClick={handleNetworkClick}
            customization={childComponents.networkSelections}
          />
        );
      case 'connectors':
        return connectors && Object.values(connectors).some((wallets) => wallets.length > 0) ? (
          <>
            <NetworkTabs
              networks={Object.keys(connectors) as OrbitAdapter[]}
              selectedAdapter={selectedAdapter}
              onSelect={(adapter) => setSelectedAdapter(adapter)}
              customization={childComponents.networkTabs}
            />

            <ConnectorsSelections
              isOnlyOneNetwork={Object.keys(connectors).length === 1}
              connectors={filteredConnectors}
              selectedAdapter={selectedAdapter}
              onClick={handleConnectorClick}
              onConnect={handleConnect}
              setContentType={setConnectModalContentType}
              appChains={appChains}
              solanaRPCUrls={solanaRPCUrls}
              setIsConnected={setIsConnected}
              setIsOpen={setIsConnectModalOpen}
              customization={childComponents.connectorsSelections}
            />

            <RememberWallet customization={childComponents.rememberWallet} />

            <LegalDisclaimer customization={childComponents.legalDisclaimer} />
          </>
        ) : (
          <CustomEmptyState className={classNames.emptyConnectors?.({ modalData })} modalData={modalData}>
            {labels.noConnectorsAvailable}
          </CustomEmptyState>
        );
      case 'about':
        return <AboutWallets customization={childComponents.aboutWallets} />;
      case 'getWallet':
        return <GetWallet customization={childComponents.getWallet} />;
      case 'connecting':
        return (
          <Connecting
            selectedAdapter={selectedAdapter}
            connectors={filteredConnectors}
            activeConnector={activeConnector}
            isConnected={isConnected}
            customization={childComponents.connecting}
          />
        );
      case 'impersonate':
        return (
          <ImpersonateForm
            selectedAdapter={selectedAdapter}
            impersonatedAddress={impersonatedAddress}
            setImpersonatedAddress={setImpersonatedAddress}
            customization={childComponents.impersonateForm}
          />
        );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    connectModalContentType,
    activeConnector,
    filteredConnectors,
    handleNetworkClick,
    childComponents,
    connectors,
    selectedAdapter,
    handleConnectorClick,
    isConnected,
    impersonatedAddress,
  ]);

  /**
   * Gets configuration for the bottom action button
   */
  const getBottomButtonConfig = useCallback((): BottomButtonConfig | undefined => {
    switch (connectModalContentType) {
      case 'connectors':
        return {
          title: labels.iDontHaveWallet,
          onClick: () => {
            if (handlers.onActionClick?.connectors) {
              handlers.onActionClick.connectors(modalData);
            } else {
              setConnectModalContentType('getWallet');
            }
          },
        };
      case 'getWallet':
        return {
          title: labels.choseWallet,
          // A host that replaces the action decides where it leads
          isExternal: !handlers.onActionClick?.getWallet,
          onClick: () => {
            if (handlers.onActionClick?.getWallet) {
              handlers.onActionClick.getWallet(modalData);
            } else {
              // Guard against missing/unsafe URLs so window.open never opens an about:blank tab.
              const url = safeHttpUrl(
                getNetworkData(selectedAdapter ?? (Object.keys(connectors ?? {})[0] as OrbitAdapter))?.links
                  ?.choseWallet,
              );
              if (!url) return;
              play('externalLink');
              window.open(url, '_blank', 'noopener,noreferrer');
            }
          },
        };
      case 'about':
        return {
          title: labels.learnMore,
          // A host that replaces the action decides where it leads
          isExternal: !handlers.onActionClick?.about,
          onClick: () => {
            if (handlers.onActionClick?.about) {
              handlers.onActionClick.about(modalData);
            } else {
              const url = safeHttpUrl(
                getNetworkData(selectedAdapter ?? (Object.keys(connectors ?? {})[0] as OrbitAdapter))?.links?.about,
              );
              if (!url) return;
              play('externalLink');
              window.open(url, '_blank', 'noopener,noreferrer');
            }
          },
        };
      case 'impersonate': {
        const targetAdapter = selectedAdapter ?? OrbitAdapter.EVM;
        const trimmedAddress = impersonatedAddress.trim();
        const isAddressValid = isValidImpersonatedAddress(trimmedAddress, targetAdapter);
        return {
          title: labels.connect,
          // A click on an empty or mismatched address would do nothing, and say nothing
          disabled: !handlers.onActionClick?.impersonate && (!trimmedAddress || !isAddressValid || !!connectionError),
          onClick: async () => {
            if (handlers.onActionClick?.impersonate) {
              await handlers.onActionClick.impersonate(modalData);
            } else {
              if (connectionError || !trimmedAddress || !isAddressValid || !!activeConnection?.isConnected) return;
              setImpersonatedAddressForAdapter(trimmedAddress, targetAdapter);
              setConnectModalContentType('connecting');
              await handleConnect(
                getConnectorTypeFromName(targetAdapter, activeConnector || IMPERSONATED_CONNECTOR_ID) as ConnectorType,
                targetAdapter,
              );
            }
          },
        };
      }
      case 'connecting':
        return connectionError && selectedAdapter && activeConnector
          ? {
              title: labels.tryAgain,
              // Disable Try again while a connection attempt is already in flight.
              disabled: Boolean(connecting),
              loading: Boolean(connecting),
              onClick: async () => {
                if (connecting) return;
                if (handlers.onActionClick?.connecting) {
                  await handlers.onActionClick.connecting(modalData);
                } else {
                  await handleConnect(
                    getConnectorTypeFromName(selectedAdapter, activeConnector) as ConnectorType,
                    selectedAdapter,
                  );
                }
              },
            }
          : undefined;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    connectModalContentType,
    labels,
    handlers,
    modalData,
    selectedAdapter,
    connectors,
    impersonatedAddress,
    connectionError,
    connecting,
    activeConnection,
    handleConnect,
    activeConnector,
  ]);

  const bottomButtonConfig = getBottomButtonConfig();

  /**
   * Get action description text
   */
  const getActionDescription = useCallback(() => {
    switch (connectModalContentType) {
      case 'getWallet':
        return labels.opensWalletSelectionPage;
      case 'about':
        return labels.opensDocumentation;
      case 'impersonate':
        return labels.connectsImpersonatedWallet;
      case 'connecting':
        return labels.retriesConnection;
      default:
        return '';
    }
  }, [connectModalContentType, labels]);

  return (
    <CustomDialog open={isConnectModalOpen} onOpenChange={handleOpenChange}>
      {/* The top edge stays and the body glides: a centered window would move the tabs with every change of height */}
      <CustomDialogContent className={cn('novacon:w-full novacon:sm:max-w-md')} anchorTop animateHeight={false}>
        {/* No `layout`: a layout animation follows a size change from the old box, which stretches the window for a
            frame. A layout root is what the indicator of the network tabs measures against in a fixed window */}
        <CustomMotionDiv layoutRoot>
          <ModalContainer className={cn(classNames.modalContainer?.({ modalData }))} modalData={modalData}>
            <ModalHeader className={classNames.header?.({ modalData })} modalData={modalData}>
              <Title className={classNames.title?.({ modalData })} modalData={modalData}>
                {connectModalContentType === 'connectors' && (
                  <InfoButton
                    className={classNames.infoButton?.({ modalData })}
                    onClick={handleInfoClick}
                    aria-label={config.ariaLabels?.infoButton?.(modalData) || labels.aboutWallets}
                    modalData={modalData}
                  />
                )}
                {getTitle()}
              </Title>

              <CloseButton
                className={classNames.closeButton?.({ modalData })}
                onClick={() => handleOpenChange(false)}
                aria-label={config.ariaLabels?.closeButton?.(modalData) || labels.closeModal}
                modalData={modalData}
              />
            </ModalHeader>

            {/* The height glides to each screen and tab, and what is under it moves along */}
            <AnimatedHeight>
              <MainContent className={classNames.mainContent?.({ modalData })} modalData={modalData}>
                {renderMainContent()}
              </MainContent>
            </AnimatedHeight>

            <Footer className={classNames.footer?.({ modalData })} modalData={modalData}>
              <div className="novacon:flex novacon:items-center novacon:gap-4">
                {connectModalContentType !== 'connectors' && (
                  <BackButton
                    className={classNames.backButton?.({ modalData })}
                    onClick={handleBack}
                    aria-label={config.ariaLabels?.backButton?.(modalData) || labels.backToPreviousStep}
                    modalData={modalData}
                  >
                    {labels.back}
                  </BackButton>
                )}
              </div>
              {bottomButtonConfig && (
                <div className="novacon:flex novacon:items-center novacon:gap-3">
                  <ActionButton
                    className={classNames.actionButton?.({ modalData, buttonConfig: bottomButtonConfig })}
                    onClick={bottomButtonConfig.onClick}
                    disabled={bottomButtonConfig.disabled}
                    loading={bottomButtonConfig.loading}
                    aria-describedby="bottom-action-description"
                    modalData={modalData}
                    buttonConfig={bottomButtonConfig}
                  >
                    {bottomButtonConfig.title}
                    {bottomButtonConfig.isExternal && <ExternalLinkIcon className="novacon:h-4 novacon:w-4" />}
                  </ActionButton>
                  <ActionDescription
                    id="bottom-action-description"
                    className={classNames.actionDescription?.({ modalData })}
                    modalData={modalData}
                  >
                    {getActionDescription()}
                  </ActionDescription>
                </div>
              )}
            </Footer>
          </ModalContainer>
        </CustomMotionDiv>
      </CustomDialogContent>
    </CustomDialog>
  );
});

ConnectModal.displayName = 'ConnectModal';

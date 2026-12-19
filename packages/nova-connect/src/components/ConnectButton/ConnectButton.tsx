import { cn } from '@tuwaio/nova-core/utils';
import type { BaseConnector } from '@tuwaio/satellite-core';
import { motion } from 'framer-motion';
import React, { ComponentPropsWithoutRef, ComponentType, forwardRef, memo, useCallback } from 'react';

import { NovaConnectProviderProps, useNovaConnect, useNovaConnectLabels, useWalletRestoring } from '../../hooks';
import { useSatelliteConnectStore } from '../../satellite';
import { ChainSelector, ChainSelectorCustomization } from '../Chains/ChainSelector';
import { ConnectedContent, ConnectedContentCustomization } from './ConnectedContent';
import { WaitForConnectionContent, WaitForConnectionContentCustomization } from './WaitForConnectionContent';

/**
 * Connect button data for customization context
 */
export interface ConnectButtonData {
  /** Whether wallet is connected */
  isConnected: boolean;
  /**
   * Whether Satellite Connect may still be restoring the last wallet after a page load (`useWalletRestoring` of
   * `@tuwaio/nova-connect/hooks`): the button then shows a neutral, disabled state instead of the connect prompt.
   * Always set by {@link ConnectButton}.
   */
  isRestoring?: boolean;
  /** Whether balance should be shown */
  withBalance?: boolean;
  /** Whether chain selector should be shown */
  withChain?: boolean;
  /** Whether impersonated wallets are enabled */
  withImpersonated?: boolean;
  /** Current labels from i18n */
  labels: ReturnType<typeof useNovaConnectLabels>;
  /** Active wallet information */
  activeConnection: BaseConnector | undefined;
}

// --- Component Props Types ---
/**
 * Props of the outer element of {@link ConnectButton} (`customization.components.Navigation`, a `<nav>` by default).
 */
export type ConnectButtonNavigationProps = {
  /** Classes from `customization.classNames.navigation`. */
  className?: string;
  /** The container with the chain selector and the button. */
  children: React.ReactNode;
  /** Accessible label (`customization.config.ariaLabels.navigation`, or the `walletControls` label). */
  'aria-label'?: string;
  /** ARIA role. */
  role?: string;
  /** State of the button (connection, options, labels). */
  buttonData: ConnectButtonData;
} & React.RefAttributes<HTMLElement>;

/** Props of the container of the chain selector and the button (`customization.components.Container`). */
export type ConnectButtonContainerProps = {
  /** Classes from `customization.classNames.container`. */
  className?: string;
  /** The chain selector and the button. */
  children: React.ReactNode;
  /** State of the button (connection, options, labels). */
  buttonData: ConnectButtonData;
} & React.RefAttributes<HTMLDivElement>;

/** Props of the wrapper of the button (`customization.components.ButtonContainer`). */
export type ConnectButtonButtonContainerProps = {
  /** Classes from `customization.classNames.buttonContainer`. */
  className?: string;
  /** The button. */
  children: React.ReactNode;
  /** State of the button (connection, options, labels). */
  buttonData: ConnectButtonData;
} & React.RefAttributes<HTMLDivElement>;

/** Props of the button element (`customization.components.Button`). */
export type ConnectButtonButtonProps = {
  /** Classes from `customization.classNames.button`, or the default ones. */
  className?: string;
  /** The content: the connected wallet, or the connect prompt. */
  children: React.ReactNode;
  /** Opens the connect modal, or the connected modal when a wallet is connected. */
  onClick: () => void;
  /**
   * Runs `onClick` on Enter or Space.
   *
   * @param event - The keyboard event.
   */
  onKeyDown: (event: React.KeyboardEvent) => void;
  /**
   * Accessible label (`customization.config.ariaLabels.button`, or labels of the connection state). Not set by default while a
   * wallet is connected: the name of the button is then its content, with the wallet it shows.
   */
  'aria-label'?: string;
  /** Whether a wallet is connected. */
  'aria-pressed'?: boolean;
  /** Whether the last wallet may still be restored (`buttonData.isRestoring`). */
  'aria-busy'?: boolean;
  /** Whether the button is disabled: while the last wallet may still be restored. */
  disabled?: boolean;
  /** State of the button (connection, options, labels). */
  buttonData: ConnectButtonData;
} & React.RefAttributes<HTMLButtonElement>;

/**
 * Props of the content of the button while the last wallet may still be restored
 * (`customization.components.RestoringContent`).
 */
export type ConnectButtonRestoringContentProps = {
  /** What is happening, for screen readers: the `restoringWallet` label. */
  label: string;
  /** State of the button (connection, options, labels). */
  buttonData: ConnectButtonData;
};

/**
 * Customization options for ConnectButton component
 */
export type ConnectButtonCustomization = {
  /** Custom components */
  components?: {
    /** Custom navigation wrapper */
    Navigation?: ComponentType<ConnectButtonNavigationProps>;
    /** Custom container div */
    Container?: ComponentType<ConnectButtonContainerProps>;
    /** Custom button container with motion */
    ButtonContainer?: ComponentType<ConnectButtonButtonContainerProps>;
    /** Custom button element */
    Button?: ComponentType<ConnectButtonButtonProps>;
    /** Custom content of the button while the last wallet may still be restored (a placeholder by default) */
    RestoringContent?: ComponentType<ConnectButtonRestoringContentProps>;
    /** Custom motion div */
    MotionDiv?: ComponentType<ComponentPropsWithoutRef<typeof motion.div>>;
  };
  /** Custom class name generators */
  classNames?: {
    /**
     * Returns the classes of the outer element.
     *
     * @param params - The button state.
     * @param params.buttonData - State of the button.
     * @returns The classes.
     */
    navigation?: (params: { buttonData: ConnectButtonData }) => string;
    /**
     * Returns the classes of the container of the chain selector and the button.
     *
     * @param params - The button state.
     * @param params.buttonData - State of the button.
     * @returns The classes.
     */
    container?: (params: { buttonData: ConnectButtonData }) => string;
    /**
     * Returns the classes of the wrapper of the button.
     *
     * @param params - The button state.
     * @param params.buttonData - State of the button.
     * @returns The classes.
     */
    buttonContainer?: (params: { buttonData: ConnectButtonData }) => string;
    /**
     * Returns the classes of the button, instead of the default ones and `className`.
     *
     * @param params - The button state.
     * @param params.buttonData - State of the button.
     * @returns The classes.
     */
    button?: (params: { buttonData: ConnectButtonData }) => string;
  };
  /** Custom event handlers */
  handlers?: {
    /**
     * Wraps the click handler: call `originalHandler()` to open the connect or connected modal.
     *
     * @param buttonData - State of the button.
     * @param originalHandler - The default handler.
     */
    onButtonClick?: (buttonData: ConnectButtonData, originalHandler: () => void) => void;
    /**
     * Wraps the key handler: call `originalHandler(event)` to run the default behavior (Enter and Space click).
     *
     * @param event - The keyboard event.
     * @param buttonData - State of the button.
     * @param originalHandler - The default handler.
     */
    onKeyDown?: (
      event: React.KeyboardEvent,
      buttonData: ConnectButtonData,
      originalHandler: (event: React.KeyboardEvent) => void,
    ) => void;
  };
  /** Configuration options */
  config?: {
    /** Custom ARIA labels */
    ariaLabels?: {
      /**
       * Returns the accessible label of the outer element.
       *
       * @param buttonData - State of the button.
       * @returns The label.
       */
      navigation?: (buttonData: ConnectButtonData) => string;
      /**
       * Returns the accessible label of the button.
       *
       * @param buttonData - State of the button.
       * @returns The label.
       */
      button?: (buttonData: ConnectButtonData) => string;
    };
    /** Animation configuration */
    animation?: {
      /** Layout transition duration */
      layoutDuration?: number;
      /** Layout transition easing */
      layoutEase?: [number, number, number, number];
      /** Disable animations */
      disabled?: boolean;
    };
  };
  /** Child component customizations */
  childComponents?: {
    /** ChainSelector customization */
    chainSelector?: ChainSelectorCustomization;
    /** ConnectedContent customization */
    connectedContent?: ConnectedContentCustomization;
    /** WaitForConnectionContent customization */
    waitForConnectionContent?: WaitForConnectionContentCustomization;
  };
};

// --- Default Sub-Components ---
const DefaultNavigation = forwardRef<HTMLElement, ConnectButtonNavigationProps>(
  ({ className, children, buttonData, ...props }, ref) => (
    <nav ref={ref} role="navigation" aria-label={buttonData.labels.walletControls} className={className} {...props}>
      {children}
    </nav>
  ),
);
DefaultNavigation.displayName = 'DefaultNavigation';

const DefaultContainer = forwardRef<HTMLDivElement, ConnectButtonContainerProps>(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  ({ className, children, buttonData, ...props }, ref) => (
    <div
      ref={ref}
      className={cn('novacon:flex novacon:items-center novacon:gap-2 novacon:sm:gap-3', className)}
      {...props}
    >
      {children}
    </div>
  ),
);
DefaultContainer.displayName = 'DefaultContainer';

const DefaultButtonContainer = forwardRef<HTMLDivElement, ConnectButtonButtonContainerProps>(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  ({ className, children, buttonData, ...props }, ref) => (
    <div ref={ref} className={cn('novacon:relative', className)} {...props}>
      {children}
    </div>
  ),
);
DefaultButtonContainer.displayName = 'DefaultButtonContainer';

const DefaultButton = forwardRef<HTMLButtonElement, ConnectButtonButtonProps>(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  ({ className, children, onClick, onKeyDown, buttonData, disabled, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      onKeyDown={onKeyDown}
      disabled={disabled}
      className={className}
      role="button"
      tabIndex={0}
      {...props}
    >
      {children}
    </button>
  ),
);
DefaultButton.displayName = 'DefaultButton';

const RESTORING_SHAPE = cn(
  'novacon:block novacon:bg-[var(--tuwa-bg-muted)] novacon:animate-pulse novacon:motion-reduce:animate-none',
);

// The shape of a connected wallet (its avatar and its name), muted: the wallet that may come back, said by nothing the
// button would take back a moment later
const DefaultRestoringContent = ({ label }: ConnectButtonRestoringContentProps) => (
  <span className="novacon:flex novacon:items-center novacon:gap-2">
    <span
      aria-hidden="true"
      className={cn(RESTORING_SHAPE, 'novacon:h-6 novacon:w-6 novacon:rounded-[var(--tuwa-rounded-full)]')}
    />
    <span
      aria-hidden="true"
      className={cn(RESTORING_SHAPE, 'novacon:h-3 novacon:w-20 novacon:rounded-[var(--tuwa-rounded-corners)]')}
    />
    <span className="novacon:sr-only">{label}</span>
  </span>
);

/**
 * Base props for ConnectButton component
 */
export type ConnectButtonProps = Pick<NovaConnectProviderProps, 'transactionPool'> & {
  /** CSS classes to apply to the button */
  className?: string;
  /** Customization options */
  customization?: ConnectButtonCustomization;
};

/**
 * The main button of Nova Connect. Without a connected wallet it shows the connect prompt
 * ({@link WaitForConnectionContent}) and opens the connect modal; with one it shows the connected wallet
 * ({@link ConnectedContent}: avatar, name, balance with `withBalance`, the status of the latest transaction from
 * `transactionPool`) and opens the connected modal. With `withChain`, a {@link ChainSelector} is shown next to it.
 * The options (`withBalance`, `withChain`, `appChains`, `solanaRPCUrls`) come from `NovaConnectProvider`, so the button
 * must be rendered inside it.
 *
 * Props: {@link ConnectButtonProps}.
 *
 * @example
 * ```tsx
 * import { ConnectButton } from '@tuwaio/nova-connect/components';
 *
 * export const Button = (
 *   <ConnectButton
 *     customization={{
 *       classNames: {
 *         button: ({ buttonData }) => (buttonData.isConnected ? 'custom-connected' : 'custom-disconnected'),
 *       },
 *     }}
 *   />
 * );
 * ```
 */
export const ConnectButton = memo<ConnectButtonProps>(({ className, transactionPool, customization = {} }) => {
  const labels = useNovaConnectLabels();

  const activeConnection = useSatelliteConnectStore((store) => store.activeConnection);
  const {
    setIsConnectedModalOpen,
    setIsConnectModalOpen,
    withBalance,
    withChain,
    appChains,
    solanaRPCUrls,
    withImpersonated,
  } = useNovaConnect();

  const isConnected = Boolean(activeConnection?.isConnected);
  // After a reload Satellite restores the last wallet (a wait, then its silent reconnect): the connect prompt in that
  // moment is taken back by the restored wallet, a flash of the wrong state
  const isRestoring = useWalletRestoring(isConnected);

  // Button data for customization context
  const buttonData: ConnectButtonData = {
    isConnected,
    isRestoring,
    labels,
    activeConnection,
    withChain,
    withBalance,
    withImpersonated,
  };

  // Extract customization options
  const { components = {}, classNames = {}, handlers = {}, config = {}, childComponents = {} } = customization;

  // Component selections with defaults
  const Navigation = components.Navigation || DefaultNavigation;
  const Container = components.Container || DefaultContainer;
  const ButtonContainer = components.ButtonContainer || DefaultButtonContainer;
  const Button = components.Button || DefaultButton;
  const RestoringContent = components.RestoringContent || DefaultRestoringContent;
  const CustomMotionDiv = components.MotionDiv || motion.div;

  /**
   * Handle button click with custom handler support
   */
  const handleConnectButtonClick = useCallback(() => {
    const originalHandler = () => {
      if (isConnected) {
        setIsConnectedModalOpen(true);
      } else {
        setIsConnectModalOpen(true);
      }
    };

    if (handlers.onButtonClick) {
      handlers.onButtonClick(buttonData, originalHandler);
    } else {
      originalHandler();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isConnected, buttonData]);

  /**
   * Handle key down events with custom handler support
   */
  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      const originalHandler = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleConnectButtonClick();
        }
      };

      if (handlers.onKeyDown) {
        handlers.onKeyDown(event, buttonData, originalHandler);
      } else {
        originalHandler(event);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [handleConnectButtonClick, buttonData],
  );

  // Button aria-label. None over a connected wallet: the name of the button has to hold the name it shows (it is pressed by
  // voice with it), and the content says it
  const buttonAriaLabel = config.ariaLabels?.button
    ? config.ariaLabels.button(buttonData)
    : isRestoring
      ? labels.restoringWallet
      : isConnected
        ? undefined
        : `${labels.walletNotConnected}. ${labels.connectWallet}`;

  // Navigation aria-label
  const navigationAriaLabel = config.ariaLabels?.navigation
    ? config.ariaLabels.navigation(buttonData)
    : labels.walletControls;

  // Button class names
  const buttonClasses =
    classNames.button?.({ buttonData }) ||
    cn(
      // `relative`: the hidden words of its name are placed by it, or in a row that scrolls they would widen the page
      'novacon:relative novacon:cursor-pointer novacon:inline-flex novacon:items-center novacon:justify-center novacon:gap-2 novacon:px-3 novacon:min-h-[42px] novacon:py-1',
      // Paper and ink: flat, square, framed; no growing on hover
      'novacon:rounded-[var(--tuwa-rounded-corners)] novacon:border novacon:font-mono novacon:transition-colors novacon:duration-200',
      'novacon:focus:outline-none novacon:focus:ring-[length:var(--tuwa-ring-width)] novacon:focus:ring-offset-[length:var(--tuwa-ring-width)]',
      'novacon:focus:ring-offset-[var(--tuwa-border-secondary)]',
      isRestoring
        ? [
            // The frame of a connected wallet, quiet: not the filled call to connect, and not the faded look of a
            // button that cannot be used, since it only waits
            'novacon:bg-[var(--tuwa-bg-primary)]',
            'novacon:border-[var(--tuwa-border-strong)]',
            'novacon:disabled:cursor-progress',
          ]
        : 'novacon:disabled:opacity-50 novacon:disabled:cursor-not-allowed',
      isRestoring
        ? null
        : isConnected
          ? [
              // The name of the wallet or its address: never in capitals (addresses are case-sensitive)
              'novacon:text-sm novacon:font-medium',
              // A surface of its own: it sits on the page of the host, whatever its color
              'novacon:bg-[var(--tuwa-bg-primary)]',
              'novacon:text-[var(--tuwa-text-primary)]',
              'novacon:hover:bg-[var(--tuwa-standart-button-hover)]',
              'novacon:focus:ring-[var(--tuwa-text-secondary)]',
              'novacon:border-[var(--tuwa-border-strong)]',
            ]
          : [
              // Filled: the icons in it keep their color under the pointer (`tuwa-solid`)
              'tuwa-solid novacon:text-xs novacon:font-bold novacon:uppercase novacon:tracking-[0.12em]',
              'novacon:border-[var(--tuwa-button-primary-bg)] novacon:bg-[var(--tuwa-button-primary-bg)]',
              'novacon:text-[var(--tuwa-text-on-accent)]',
              'novacon:hover:border-[var(--tuwa-button-primary-bg-hover)] novacon:hover:bg-[var(--tuwa-button-primary-bg-hover)]',
              'novacon:focus:ring-[var(--tuwa-text-accent)]',
            ],
      className,
    );

  // Animation configuration
  const animationConfig = config.animation?.disabled
    ? {}
    : {
        layout: true,
        transition: {
          layout: {
            duration: config.animation?.layoutDuration ?? 0.2,
            ease: config.animation?.layoutEase ?? [0.1, 0.1, 0.2, 1],
          },
        },
      };

  return (
    <Navigation
      className={classNames.navigation?.({ buttonData })}
      aria-label={navigationAriaLabel}
      buttonData={buttonData}
    >
      <Container className={classNames.container?.({ buttonData })} buttonData={buttonData}>
        {/* Chain Selector - only show when connected and withChain is enabled */}
        {withChain && isConnected && (
          <ChainSelector
            appChains={appChains}
            solanaRPCUrls={solanaRPCUrls}
            customization={childComponents.chainSelector}
          />
        )}

        {/* Main Connect Button */}
        <CustomMotionDiv {...animationConfig}>
          <ButtonContainer className={classNames.buttonContainer?.({ buttonData })} buttonData={buttonData}>
            <Button
              onClick={handleConnectButtonClick}
              onKeyDown={handleKeyDown}
              className={buttonClasses}
              aria-label={buttonAriaLabel}
              aria-pressed={isConnected}
              aria-busy={isRestoring || undefined}
              disabled={isRestoring || undefined}
              buttonData={buttonData}
            >
              {isRestoring ? (
                <RestoringContent label={labels.restoringWallet} buttonData={buttonData} />
              ) : isConnected ? (
                <>
                  {!buttonAriaLabel && <span className="novacon:sr-only">{`${labels.walletConnected}. `}</span>}
                  <ConnectedContent
                    withBalance={withBalance}
                    transactionPool={transactionPool}
                    customization={childComponents.connectedContent}
                  />
                  {!buttonAriaLabel && <span className="novacon:sr-only">{`. ${labels.openWalletModal}`}</span>}
                </>
              ) : (
                <WaitForConnectionContent customization={childComponents.waitForConnectionContent} />
              )}
            </Button>
          </ButtonContainer>
        </CustomMotionDiv>
      </Container>
    </Navigation>
  );
});

ConnectButton.displayName = 'ConnectButton';

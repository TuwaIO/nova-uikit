/**
 * @file This file contains the `TrackingTxModal`, the main UI for displaying the detailed lifecycle of a single
 * transaction.
 */
import {
  CloseIcon,
  cn,
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
  MorphText,
  StatusEdge,
  StatusEdgeProps,
} from '@tuwaio/nova-core';
import { isUserRejection, selectAdapterByKey } from '@tuwaio/orbit-core';
import {
  BeforeTxProcess,
  EvmTransaction,
  InitialTransaction,
  InitialTransactionParams,
  TrackerCallbacks,
  Transaction,
  TransactionStatus,
  TransactionTracker,
} from '@tuwaio/pulsar-core';
import { motion, MotionProps } from 'framer-motion';
import { ComponentPropsWithoutRef, ComponentType, ReactNode, useRef, useState } from 'react';

import { useNovaTransactionsError } from '../../providers/NovaTransactionsErrorContext';
import { useLabels } from '../../providers/NovaTransactionsLabelsProvider';
import type { NovaTransactionsProviderProps } from '../../providers/NovaTransactionsProvider';
import {
  canReplaceTx,
  canSpeedUpTx,
  latestRecordOf,
  refusedReplacementWords,
  runReplacement,
} from '../../utils/replacement';
import { isTxOfWallet, mightHaveLanded, progressOf, txTitleSource } from '../../utils/txStatus';
import {
  TxErrorBlock,
  TxErrorBlockClassNames,
  TxErrorBlockProps,
  TxInfoBlock,
  TxInfoBlockCustomization,
  TxInfoBlockProps,
  TxProgressIndicator,
  TxProgressIndicatorProps,
  TxStatusVisual,
  TxStatusVisualClassNames,
  TxStatusVisualProps,
} from '../';
import { StatusAwareText } from '../StatusAwareText';

// --- Prop Types for Customization ---
/** Props of the header of {@link TrackingTxModal} (`customization.components.Header`). */
export type TrackingTxModalHeaderProps = {
  /** Closes the modal. */
  onClose: () => void;
  /** The title: the transaction title, or its type, colored by status. */
  title: ReactNode;
};
/** Props of the footer of {@link TrackingTxModal} (`customization.components.Footer`). */
export type TrackingTxModalFooterProps = {
  /** Closes the modal. */
  onClose: () => void;
  /** Opens the transaction history modal. */
  onOpenAllTransactions: () => void;
  /** Retries the failed submission; set only when retry is possible. */
  onRetry?: () => void;
  /** Speeds up the pending transaction; set only when it can be replaced. */
  onSpeedUp?: () => void;
  /** Cancels the pending transaction; set only when it can be replaced. */
  onCancel?: () => void;
  /** Whether the transaction is being submitted or is pending. */
  isProcessing?: boolean;
  /** Whether a retry submission is currently in flight. */
  isRetrying?: boolean;
  /** Whether the submission or the transaction failed. */
  isFailed?: boolean;
  /**
   * Whether this is a wait that may take long: a pending standard EVM transaction not yet in a block, on any wallet. The footer
   * can be closed then. `onSpeedUp` and `onCancel` are what decide the buttons of those actions.
   */
  canReplace?: boolean;
  /** Address of the connected wallet. */
  connectedWalletAddress?: string;
};

/**
 * Props, class names and replacement components for the parts of {@link TrackingTxModal}.
 *
 * @typeParam T - The transaction type of the Pulsar store.
 */
export type TrackingTxModalCustomization<T extends Transaction> = {
  /** Props passed to the dialog panel (`DialogContent` from `@tuwaio/nova-core`). */
  modalProps?: Partial<ComponentPropsWithoutRef<typeof DialogContent>>;
  /**
   * `framer-motion` props of the content container inside the dialog panel (for example `initial`, `animate` and
   * `transition`). The panel itself animates with `modalAnimation` of `modalProps`.
   */
  motionProps?: MotionProps;
  /** Components that replace the default parts. */
  components?: {
    /** The strip of the status color along the top. */
    StatusEdge?: ComponentType<StatusEdgeProps>;
    /** The header with the title and the close button. */
    Header?: ComponentType<TrackingTxModalHeaderProps>;
    /** The footer with the action buttons. */
    Footer?: ComponentType<TrackingTxModalFooterProps>;
    /** The large status icon. */
    StatusVisual?: ComponentType<TxStatusVisualProps>;
    /** The steps of the transaction lifecycle. */
    ProgressIndicator?: ComponentType<TxProgressIndicatorProps>;
    /** The block with the network, time and hashes of the transaction. */
    InfoBlock?: ComponentType<TxInfoBlockProps<T>>;
    /** The error message block. */
    ErrorBlock?: ComponentType<TxErrorBlockProps>;
  };
  /** Granular classNames for all sub-elements */
  classNames?: {
    /** Classes for the outer container */
    container?: string;
    /** Classes for the strip of the status color */
    statusEdge?: string;
    /** Classes for the header section */
    header?: string;
    /** Classes for the header title */
    headerTitle?: string;
    /** Classes for the close button */
    closeButton?: string;
    /** Classes for the main content area */
    main?: string;
    /** Classes for the footer section */
    footer?: string;
    /** Classes for the actions container (left side of footer) */
    footerActions?: string;
    /** Classes for the buttons container (right side of footer) */
    footerButtons?: string;
    /** Classes for the SpeedUp button */
    speedUpButton?: string;
    /** Classes for the Cancel button */
    cancelButton?: string;
    /** Classes for the Retry button */
    retryButton?: string;
    /** Classes for the All Transactions button */
    allTransactionsButton?: string;
    /** Classes for the Close button */
    closeModalButton?: string;
  };
  /** Customization for TxInfoBlock */
  infoBlockCustomization?: TxInfoBlockCustomization<T>;
  /** Customization for TxProgressIndicator */
  progressIndicatorCustomization?: {
    /** Container className */
    className?: string;
    /** Step classNames */
    stepClassNames?: TxProgressIndicatorProps['stepClassNames'];
  };
  /** Customization for TxStatusVisual */
  statusVisualCustomization?: {
    /** Container className */
    className?: string;
    /** Icon classNames with status-specific overrides */
    iconClassNames?: TxStatusVisualClassNames;
  };
  /** Customization for TxErrorBlock */
  errorBlockCustomization?: {
    /** Container className */
    className?: string;
    /** Granular classNames */
    classNames?: TxErrorBlockClassNames;
  };
};

/**
 * Props of {@link TrackingTxModal}. The Pulsar values come from `NovaTransactionsProvider`.
 *
 * @typeParam T - The transaction type of the Pulsar store.
 */
export type TrackingTxModalProps<T extends Transaction> = Pick<
  NovaTransactionsProviderProps<T>,
  'executeTxAction' | 'initialTx' | 'transactionsPool' | 'adapter' | 'connectedWalletAddress'
> &
  Partial<TrackerCallbacks<T>> & {
    /** Optional preflight callback forwarded when retrying a failed transaction. */
    beforeTxProcess?: BeforeTxProcess;
    /**
     * Closes the modal.
     *
     * @param txKey - Key of the shown transaction, when it is in the pool.
     */
    onClose: (txKey?: string) => void;
    /** Opens the transaction history modal. */
    onOpenAllTransactions: () => void;
    /** Classes of the modal content. */
    className?: string;
    /** Props, class names and replacement components for the parts of the modal. */
    customization?: TrackingTxModalCustomization<T>;
  };

/**
 * A modal that follows the latest submitted transaction step by step: it shows `initialTx` of the Pulsar store while
 * the transaction is being submitted, then the transaction of the pool that `initialTx.lastTxKey` points to, and after a
 * speed-up the record that goes on. It is open while `initialTx.withTrackedModal` is set and the transaction is not yet in the
 * pool, and then while the transaction's `isTrackedModalOpen` is `true`. It shows the status, the lifecycle steps, the network,
 * time and hashes, and the error, with the state in the strip along the top and in the large visual. It offers speed-up and
 * cancel (pending, unconfirmed EVM transactions sent with MetaMask by `connectedWalletAddress`, once the tracker has read the
 * nonce and fees, when the adapter has `speedUpTxAction` and `cancelTxAction`) and retry (after a failure, while `initialTx`
 * has its `actionFunction`, through the adapter's `retryTxAction`, and not after a tracker gave up, which says nothing about
 * the chain). `NovaTransactionsProvider` renders it.
 *
 * @typeParam T - The transaction type of the Pulsar store.
 * @param props - See {@link TrackingTxModalProps}.
 * @returns The modal, or `null` when there is no transaction to show.
 */
export function TrackingTxModal<T extends Transaction>({
  adapter,
  onClose,
  onOpenAllTransactions,
  className,
  customization,
  transactionsPool,
  executeTxAction,
  initialTx,
  connectedWalletAddress,
  onSuccess,
  onError,
  onReplaced,
  beforeTxProcess,
}: TrackingTxModalProps<T>) {
  const { showPreSubmitErrorToast } = useNovaTransactionsError();
  const { actions } = useLabels();
  // Synchronous ref blocks rapid double-clicks before React commits `isRetrying` state or the store marks initializing.
  const isRetryingRef = useRef(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const followedTx = initialTx?.lastTxKey ? transactionsPool[initialTx.lastTxKey] : undefined;
  // Another tab may have added the record of a speed-up first, and the store then does not move `lastTxKey` to it
  const activeTx = followedTx && latestRecordOf(followedTx, transactionsPool);

  const txToDisplay = activeTx ?? initialTx;
  const isOpen =
    (initialTx?.withTrackedModal && !activeTx) ||
    (activeTx?.isTrackedModalOpen ?? false) ||
    (followedTx?.isTrackedModalOpen ?? false);

  const txStatus = activeTx?.status;
  const isInitializing = initialTx?.isInitializing ?? false;
  const isPending = activeTx?.pending ?? false;

  const isProcessing = isInitializing || isPending;
  const isConfirmed =
    !!activeTx &&
    'confirmationStatus' in activeTx &&
    (activeTx.confirmationStatus === 'confirmed' || activeTx.confirmationStatus === 'finalized');
  const isSucceed = txStatus === TransactionStatus.Success;
  const isFailed = activeTx?.isError || !!initialTx?.error;
  const isReplaced = txStatus === TransactionStatus.Replaced;
  const isCancelled = isReplaced && (activeTx as unknown as EvmTransaction).replacedReason === 'cancelled';

  const foundAdapter = txToDisplay ? selectAdapterByKey({ adapterKey: txToDisplay.adapter, adapter }) : undefined;

  // A tracker that gave up says nothing about the chain, and a batch done in part has moved something: a Retry there could do
  // the operation a second time. Retry only what surely did not go through: a revert, or a refusal before sending. For a
  // recorded transaction, require the connected wallet to match the original sender so switching accounts cannot replay the
  // action from another address.
  const canRetry = !!(
    isFailed &&
    !mightHaveLanded(activeTx) &&
    txToDisplay &&
    initialTx?.actionFunction &&
    typeof foundAdapter?.retryTxAction === 'function' &&
    (!activeTx || isTxOfWallet(activeTx, connectedWalletAddress)) &&
    executeTxAction
  );
  // Whether the wait is one that may take long: the footer can be closed then, whichever wallet sent the transaction
  const canReplace = !!(
    activeTx?.pending &&
    (!activeTx.confirmations || Number(activeTx.confirmations) < 1) &&
    activeTx.tracker === TransactionTracker.Ethereum
  );

  // Close the followed record as well when a speed-up leaves `followedTx.isTrackedModalOpen` true;
  // otherwise `isOpen` remains true because it checks both `activeTx` and `followedTx`.
  const closeModal = (txKey?: string) => {
    const primaryKey = txKey ?? activeTx?.txKey;
    onClose(primaryKey);
    if (followedTx && followedTx.txKey !== primaryKey && followedTx.isTrackedModalOpen) {
      onClose(followedTx.txKey);
    }
  };
  const handleClose = () => closeModal(activeTx?.txKey);

  const handleRetry = () => {
    if (!canRetry || !foundAdapter?.retryTxAction || isRetryingRef.current) return;

    isRetryingRef.current = true;
    setIsRetrying(true);

    const retryParams: InitialTransactionParams = {
      adapter: txToDisplay.adapter,
      type: txToDisplay.type,
      desiredChainID: 'desiredChainID' in txToDisplay ? txToDisplay.desiredChainID : txToDisplay.chainId,
      actionFunction: initialTx?.actionFunction,
      title: txToDisplay.title,
      description: txToDisplay.description,
      payload: txToDisplay.payload,
      // What the submission asked for, not what the record ended up with: a forced tracker, and the fees of a bundler
      tracker: initialTx?.tracker,
      requiredConfirmations: initialTx?.requiredConfirmations,
      bundlerUrl: initialTx?.bundlerUrl,
      pimlicoApiKey: initialTx?.pimlicoApiKey,
      // Read withTrackedModal from initialTx (pooled Transaction records do not carry this field) so retry keeps modal tracking
      withTrackedModal: initialTx?.withTrackedModal ?? activeTx?.isTrackedModalOpen ?? false,
    };

    // Forward lifecycle callbacks (from props or carried on initialTx) so retrying preserves transaction handlers
    const initialCallbacks = initialTx as
      (InitialTransaction & Partial<TrackerCallbacks<T>> & { beforeTxProcess?: BeforeTxProcess }) | undefined;
    const retryCallbacks = {
      onSuccess: onSuccess ?? initialCallbacks?.onSuccess,
      onError: onError ?? initialCallbacks?.onError,
      onReplaced: onReplaced ?? initialCallbacks?.onReplaced,
      beforeTxProcess: beforeTxProcess ?? initialCallbacks?.beforeTxProcess,
    };
    const hasRetryCallbacks = Object.values(retryCallbacks).some((cb) => cb !== undefined);
    const retryExecuteTxAction: typeof executeTxAction = hasRetryCallbacks
      ? (execParams) =>
          executeTxAction({
            ...execParams,
            onSuccess: execParams.onSuccess ?? retryCallbacks.onSuccess,
            onError: execParams.onError ?? retryCallbacks.onError,
            onReplaced: execParams.onReplaced ?? retryCallbacks.onReplaced,
            beforeTxProcess: execParams.beforeTxProcess ?? retryCallbacks.beforeTxProcess,
          })
      : executeTxAction;

    // Invoke synchronously inside try/catch so wallet user-activation is preserved and sync throws cannot leave Retry locked.
    let retryResult: unknown;
    try {
      retryResult = foundAdapter.retryTxAction({
        tx: retryParams,
        txKey: activeTx?.txKey ?? '',
        onClose: closeModal,
        executeTxAction: retryExecuteTxAction,
      });
    } catch (error: unknown) {
      isRetryingRef.current = false;
      setIsRetrying(false);
      if (!isUserRejection(error)) showPreSubmitErrorToast(error);
      return;
    }

    // It rejects with what stopped the Retry: on Solana a wallet no longer connected, which nothing else told
    Promise.resolve(retryResult)
      .catch((error: unknown) => {
        if (!isUserRejection(error)) showPreSubmitErrorToast(error);
      })
      .finally(() => {
        isRetryingRef.current = false;
        setIsRetrying(false);
      });
  };

  // Only what can really be replaced: from another account the same transfer would be sent a second time
  const isWithActions = canReplaceTx(activeTx, foundAdapter, connectedWalletAddress) && activeTx;
  const reportRefusal = (error: unknown) => showPreSubmitErrorToast(error, refusedReplacementWords(error, actions));

  const handleCancel = () => {
    if (isWithActions) void runReplacement(foundAdapter!.cancelTxAction!, activeTx, reportRefusal);
  };

  const handleSpeedUp = () => {
    if (isWithActions) void runReplacement(foundAdapter!.speedUpTxAction!, activeTx, reportRefusal);
  };

  const CStatusEdge = customization?.components?.StatusEdge ?? StatusEdge;
  const tone = isSucceed ? 'success' : isFailed ? 'error' : isReplaced ? 'neutral' : 'pending';
  const CustomHeader = customization?.components?.Header;
  const CustomFooter = customization?.components?.Footer;
  const CustomStatusVisual = customization?.components?.StatusVisual;
  const CustomProgressIndicator = customization?.components?.ProgressIndicator;
  const CustomInfoBlock = customization?.components?.InfoBlock;
  const CustomErrorBlock = customization?.components?.ErrorBlock;

  if (!txToDisplay) return null;

  const classNames = customization?.classNames;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent
        {...customization?.modalProps}
        className={cn('novatx:w-full novatx:sm:max-w-md', customization?.modalProps?.className)}
      >
        <motion.div
          {...customization?.motionProps}
          className={cn('novatx:relative novatx:flex novatx:w-full novatx:flex-col', classNames?.container, className)}
        >
          {/* Above the sticky header, which is opaque: under it the strip would never show */}
          <CStatusEdge
            tone={tone}
            progress={activeTx && progressOf(activeTx)}
            className={cn('novatx:z-12', classNames?.statusEdge)}
          />
          {CustomHeader ? (
            <CustomHeader
              onClose={handleClose}
              title={<DefaultHeaderTitle tx={txToDisplay} className={classNames?.headerTitle} />}
            />
          ) : (
            <DefaultHeader
              title={<DefaultHeaderTitle tx={txToDisplay} className={classNames?.headerTitle} />}
              classNames={classNames}
            />
          )}

          <div className={cn('novatx:flex novatx:flex-col novatx:gap-4 novatx:p-4', classNames?.main)}>
            {CustomStatusVisual ? (
              <CustomStatusVisual
                isProcessing={isProcessing}
                isSucceed={isSucceed}
                isFailed={isFailed}
                isReplaced={isReplaced}
              />
            ) : (
              <TxStatusVisual
                isProcessing={isProcessing}
                isSucceed={isSucceed}
                isFailed={isFailed}
                isReplaced={isReplaced}
                className={customization?.statusVisualCustomization?.className}
                iconClassNames={customization?.statusVisualCustomization?.iconClassNames}
              />
            )}
            {CustomProgressIndicator ? (
              <CustomProgressIndicator
                isProcessing={isProcessing}
                isConfirmed={isConfirmed}
                isSucceed={isSucceed}
                isFailed={isFailed}
                isReplaced={isReplaced}
                isCancelled={isCancelled}
              />
            ) : (
              <TxProgressIndicator
                isProcessing={isProcessing}
                isConfirmed={isConfirmed}
                isSucceed={isSucceed}
                isFailed={isFailed}
                isReplaced={isReplaced}
                isCancelled={isCancelled}
                className={customization?.progressIndicatorCustomization?.className}
                stepClassNames={customization?.progressIndicatorCustomization?.stepClassNames}
              />
            )}
            {CustomInfoBlock ? (
              <CustomInfoBlock tx={txToDisplay} adapter={adapter} />
            ) : (
              <TxInfoBlock tx={txToDisplay} adapter={adapter} customization={customization?.infoBlockCustomization} />
            )}
            {CustomErrorBlock ? (
              <CustomErrorBlock error={activeTx?.error || initialTx?.error} />
            ) : (
              <TxErrorBlock
                error={activeTx?.error || initialTx?.error}
                className={customization?.errorBlockCustomization?.className}
                classNames={customization?.errorBlockCustomization?.classNames}
              />
            )}
          </div>

          {CustomFooter ? (
            <CustomFooter
              onClose={handleClose}
              onOpenAllTransactions={onOpenAllTransactions}
              isProcessing={isProcessing}
              isRetrying={isRetrying}
              isFailed={isFailed}
              canReplace={canReplace}
              onRetry={canRetry ? handleRetry : undefined}
              onSpeedUp={isWithActions && canSpeedUpTx(activeTx) ? handleSpeedUp : undefined}
              onCancel={isWithActions ? handleCancel : undefined}
              connectedWalletAddress={connectedWalletAddress}
            />
          ) : (
            <DefaultFooter
              onClose={handleClose}
              onOpenAllTransactions={onOpenAllTransactions}
              isProcessing={isProcessing}
              isRetrying={isRetrying}
              isFailed={isFailed}
              canReplace={canReplace}
              onRetry={canRetry ? handleRetry : undefined}
              onSpeedUp={isWithActions && canSpeedUpTx(activeTx) ? handleSpeedUp : undefined}
              onCancel={isWithActions ? handleCancel : undefined}
              connectedWalletAddress={connectedWalletAddress}
              classNames={classNames}
            />
          )}
        </motion.div>
      </DialogContent>
    </Dialog>
  );
}

type TrackingModalClassNames = TrackingTxModalCustomization<Transaction>['classNames'];

function DefaultHeaderTitle({ tx, className }: { tx: Transaction | InitialTransaction; className?: string }) {
  const { transaction } = useLabels();
  return (
    <StatusAwareText
      txStatus={'status' in tx ? tx.status : undefined}
      source={txTitleSource(tx, transaction)}
      variant="title"
      className={cn('novatx:text-lg', className)}
    />
  );
}

const DefaultHeader = ({
  title,
  classNames,
}: Omit<TrackingTxModalHeaderProps, 'onClose'> & { classNames?: TrackingModalClassNames }) => {
  const { actions } = useLabels();
  return (
    <DialogHeader className={classNames?.header}>
      {/* A width of its own: a title that changes must know how much room it has */}
      <DialogTitle className={cn('novatx:min-w-0 novatx:flex-1', classNames?.headerTitle)}>{title}</DialogTitle>
      {/* Let DialogClose close the Dialog via onOpenChange once; an explicit onClick here fires handleClose twice. */}
      <DialogClose asChild>
        <button
          type="button"
          aria-label={actions.close}
          className={cn(
            'novatx:cursor-pointer novatx:rounded-[var(--tuwa-rounded-corners)] novatx:p-1 novatx:text-[var(--tuwa-text-tertiary)] novatx:transition-colors novatx:hover:bg-[var(--tuwa-bg-muted)] novatx:hover:text-[var(--tuwa-text-primary)]',
            classNames?.closeButton,
          )}
        >
          <CloseIcon />
        </button>
      </DialogClose>
    </DialogHeader>
  );
};

const MainActionButton = ({
  isFailed,
  onRetry,
  isProcessing,
  isRetrying,
  canReplace,
  connectedWalletAddress,
  onOpenAllTransactions,
  classNames,
}: Pick<
  TrackingTxModalFooterProps,
  | 'isFailed'
  | 'onRetry'
  | 'isProcessing'
  | 'isRetrying'
  | 'canReplace'
  | 'connectedWalletAddress'
  | 'onOpenAllTransactions'
> & { classNames?: TrackingModalClassNames }) => {
  const { trackingModal } = useLabels();

  if (isFailed && onRetry) {
    return (
      <button
        type="button"
        onClick={onRetry}
        disabled={isRetrying}
        className={cn(
          'tuwa-solid novatx:cursor-pointer novatx:rounded-[var(--tuwa-rounded-corners)] novatx:border novatx:border-[var(--tuwa-button-primary-bg)] novatx:bg-[var(--tuwa-button-primary-bg)] novatx:px-4 novatx:py-2 novatx:min-h-[36px] novatx:text-xs novatx:font-mono novatx:font-bold novatx:uppercase novatx:tracking-[0.12em] novatx:text-[var(--tuwa-text-on-accent)] novatx:transition-colors novatx:hover:border-[var(--tuwa-button-primary-bg-hover)] novatx:hover:bg-[var(--tuwa-button-primary-bg-hover)] novatx:disabled:cursor-not-allowed novatx:disabled:opacity-50',
          classNames?.retryButton,
        )}
      >
        {trackingModal.retry}
      </button>
    );
  }
  if (!isProcessing && !canReplace && !!connectedWalletAddress) {
    return (
      <button
        type="button"
        onClick={onOpenAllTransactions}
        className={cn(
          'novatx:cursor-pointer novatx:rounded-[var(--tuwa-rounded-corners)] novatx:border novatx:border-[var(--tuwa-border-strong)] novatx:bg-transparent novatx:px-4 novatx:py-2 novatx:min-h-[36px] novatx:text-xs novatx:font-mono novatx:font-bold novatx:uppercase novatx:tracking-[0.12em] novatx:text-[var(--tuwa-text-primary)] novatx:transition-colors novatx:hover:bg-[var(--tuwa-standart-button-hover)]',
          classNames?.allTransactionsButton,
        )}
      >
        {trackingModal.allTransactions}
      </button>
    );
  }
  return null;
};

const DefaultFooter = ({
  onClose,
  onOpenAllTransactions,
  isProcessing,
  isRetrying,
  onRetry,
  onSpeedUp,
  onCancel,
  canReplace,
  isFailed,
  connectedWalletAddress,
  classNames,
}: TrackingTxModalFooterProps & { classNames?: TrackingModalClassNames }) => {
  const { trackingModal, actions } = useLabels();

  return (
    <div
      className={cn(
        'novatx:flex novatx:w-full novatx:items-center novatx:justify-between novatx:border-t novatx:border-[var(--tuwa-border-primary)] novatx:p-4',
        classNames?.footer,
      )}
    >
      <div className={cn('novatx:flex novatx:items-center novatx:gap-4', classNames?.footerActions)}>
        {canReplace && onSpeedUp && (
          <button
            type="button"
            onClick={onSpeedUp}
            className={cn(
              'novatx:cursor-pointer novatx:text-xs novatx:font-mono novatx:font-bold novatx:uppercase novatx:tracking-[0.12em] novatx:text-[var(--tuwa-text-accent)] novatx:transition-opacity novatx:hover:opacity-80',
              classNames?.speedUpButton,
            )}
          >
            {actions.speedUp}
          </button>
        )}
        {canReplace && onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className={cn(
              'novatx:cursor-pointer novatx:text-xs novatx:font-mono novatx:font-bold novatx:uppercase novatx:tracking-[0.12em] novatx:text-[var(--tuwa-text-secondary)] novatx:transition-opacity novatx:hover:opacity-80',
              classNames?.cancelButton,
            )}
          >
            {actions.cancel}
          </button>
        )}
      </div>
      <div className={cn('novatx:flex novatx:items-center novatx:gap-3', classNames?.footerButtons)}>
        <MainActionButton
          isFailed={isFailed}
          onRetry={onRetry}
          isProcessing={isProcessing}
          isRetrying={isRetrying}
          canReplace={canReplace}
          connectedWalletAddress={connectedWalletAddress}
          onOpenAllTransactions={onOpenAllTransactions}
          classNames={classNames}
        />
        <button
          type="button"
          onClick={onClose}
          disabled={isProcessing && !canReplace}
          className={cn(
            'novatx:cursor-pointer novatx:rounded-[var(--tuwa-rounded-corners)] novatx:border novatx:border-[var(--tuwa-border-strong)] novatx:bg-transparent novatx:px-4 novatx:py-2 novatx:min-h-[36px] novatx:text-xs novatx:font-mono novatx:font-bold novatx:uppercase novatx:tracking-[0.12em] novatx:text-[var(--tuwa-text-primary)] novatx:transition-colors novatx:hover:bg-[var(--tuwa-standart-button-hover)] novatx:disabled:cursor-not-allowed novatx:disabled:opacity-50',
            classNames?.closeModalButton,
          )}
        >
          <MorphText>{isProcessing && !canReplace ? trackingModal.processing : trackingModal.close}</MorphText>
        </button>
      </div>
    </div>
  );
};

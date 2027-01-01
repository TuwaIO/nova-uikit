/**
 * @file This file contains the `HashLink` component, a UI element for displaying
 * blockchain hashes with copy-to-clipboard and block explorer link functionality.
 */

import { cn, CopyIcon, ExternalLinkIcon, safeHttpUrl, useCopyToClipboard } from '@tuwaio/nova-core';
import { shortAddress } from '@tuwaio/orbit-core';

import { useLabels } from '../providers/NovaTransactionsLabelsProvider';

/** Props of {@link HashLink}. */
export type HashLinkProps = {
  /** The full hash string to display and copy (e.g., a transaction hash or wallet address). */
  hash: string;
  /** An optional label to display before the hash (e.g., "From", "Tx Hash"). */
  label?: string;
  /** An optional URL to a block explorer. If provided, the hash becomes a clickable link. */
  explorerUrl?: string;
  /** The visual style of the component. 'default' is larger, 'compact' is smaller. */
  variant?: 'default' | 'compact';
  /**
   * The name of the copy button, which says what it copies (`actions.copyHash` of the labels by default; the slot of a
   * Solana transaction, for one, passes `actions.copySlot`).
   */
  copyLabel?: string;
  /** Additional CSS classes to apply to the container element for custom styling. */
  className?: string;
  /** Granular class names for sub-elements */
  classNames?: {
    /** Classes for the label text */
    label?: string;
    /** Classes for the link element */
    link?: string;
    /** Classes for the hash text */
    hash?: string;
    /** Classes for the copy button */
    copyButton?: string;
    /** Classes for the link icon */
    linkIcon?: string;
  };
};

/**
 * A shortened hash with a copy button, linked to `explorerUrl` (opened in a new tab) when it is set.
 *
 * @param props - See {@link HashLinkProps}.
 * @returns The hash element.
 */
export function HashLink({
  label,
  hash,
  explorerUrl,
  variant = 'default',
  copyLabel,
  className,
  classNames,
}: HashLinkProps) {
  const { isCopied, copy } = useCopyToClipboard();
  const { actions, txError } = useLabels();

  const containerClasses = cn(
    'novatx:flex novatx:items-center novatx:justify-between',
    {
      'novatx:text-sm': variant === 'default',
      'novatx:text-xs': variant === 'compact',
    },
    className,
  );

  const labelClasses = cn(
    'novatx:pr-1',
    {
      'novatx:font-bold novatx:text-[var(--tuwa-text-primary)]': variant === 'default',
      'novatx:font-medium novatx:text-[var(--tuwa-text-secondary)]': variant === 'compact',
    },
    classNames?.label,
  );

  const hashContent = <span className={cn('', classNames?.hash)}>{shortAddress(hash)}</span>;
  // Only link to explicit http(s) URLs; unsafe schemes fall back to plain text.
  const safeExplorerUrl = safeHttpUrl(explorerUrl);

  return (
    <div className={containerClasses}>
      {label && <span className={labelClasses}>{label}:</span>}
      <div className="novatx:flex novatx:items-center novatx:gap-x-2">
        {safeExplorerUrl ? (
          <a
            href={safeExplorerUrl}
            target="_blank"
            data-nova-external-link=""
            rel="noopener noreferrer"
            className={cn(
              'novatx:flex novatx:items-center novatx:gap-x-1 novatx:text-[var(--tuwa-text-accent)] novatx:transition-colors novatx:hover:underline',
              classNames?.link,
            )}
            title={actions.viewOnExplorer}
          >
            {/* The visible hash starts the accessible name (WCAG 2.5.3), what the link does follows */}
            {hashContent}
            <span className="novatx:sr-only"> {actions.viewOnExplorer}</span>
            <ExternalLinkIcon className={cn('novatx:h-4 novatx:w-4', classNames?.linkIcon)} />
          </a>
        ) : (
          <span className={cn('novatx:text-[var(--tuwa-text-primary)]', classNames?.link)}>{hashContent}</span>
        )}
        <button
          type="button"
          onClick={() => copy(hash)}
          className={cn(
            'novatx:cursor-pointer novatx:text-[var(--tuwa-text-tertiary)] novatx:transition-colors novatx:hover:text-[var(--tuwa-text-secondary)]',
            classNames?.copyButton,
          )}
          title={isCopied ? txError.copied : (copyLabel ?? actions.copyHash)}
          aria-label={isCopied ? txError.copied : (copyLabel ?? actions.copyHash)}
        >
          <CopyIcon copied={isCopied} className="novatx:h-4 novatx:w-4" />
        </button>
      </div>
    </div>
  );
}

import { networks } from '@web3icons/common/metadata/networks';
import { Suspense } from 'react';

import { cn, formatIconNameForGithub, getChainName, isSolanaDev } from '../utils';
import { Web3IconLazy } from '../web3-icons';
import { FallbackIcon } from './FallbackIcon';
import { GithubFallbackIcon } from './GithubFallbackIcon';
import { iconVariantOf } from './iconVariant';
import { SvgToImg } from './SvgToImg';

/**
 * Props of {@link NetworkIcon}.
 */
export interface NetworkIconProps {
  /**
   * The network: an EVM chain ID (`1`), or a string whose part before `:` is a network id of `@web3icons/common`
   * (`'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1'`, `'solana:devnet'`, `'base'`). Solana devnet and testnet get the testnet
   * color under their genesis-hash chain IDs and their names.
   */
  chainId: number | string;
  /**
   * Icon style of `@web3icons/react`. Defaults to `'background'`. An icon without this style is drawn in a style it has, and a
   * mono icon stays an inline SVG, so that its `currentColor` follows the theme.
   */
  variant?: 'background' | 'branded' | 'mono';
  /** Classes merged with the default classes (full size of the parent, corners of `--tuwa-rounded-full`, square by default). */
  className?: string;
  /**
   * Fetch the icon of a network `@web3icons/common` does not list from `raw.githubusercontent.com`, which tells GitHub
   * the address of the visitor and the network. Off by default, and then such a network shows a `?` placeholder.
   */
  remoteFallback?: boolean;
}

/** CSS variable for testnet icon styling */
const TESTNET_FILL = 'var(--tuwa-testnet-icons)';

/**
 * The icon of a network. Networks listed in `@web3icons/common` are drawn with `@web3icons/react`, loaded on demand one
 * icon at a time (a pulsing {@link FallbackIcon} is shown meanwhile) and rendered through {@link SvgToImg}. An unknown numeric chain
 * shows a `?` placeholder; an unknown string id too, or with `remoteFallback` its icon is fetched from the web3icons
 * repository on GitHub ({@link GithubFallbackIcon}). Testnets and the Solana devnet and testnet draw the mark of their mainnet in white on a
 * `--tuwa-testnet-icons` tile (square, `--tuwa-rounded-full`). An icon without a `mono` style keeps its own drawing on that background instead.
 *
 * Side effect: with `remoteFallback`, a GitHub request (`raw.githubusercontent.com`) for icons that `@web3icons/common`
 * does not list.
 *
 * @param props - See {@link NetworkIconProps}.
 * @returns The icon element.
 */
export function NetworkIcon({ chainId, variant = 'background', className, remoteFallback = false }: NetworkIconProps) {
  const chainInfo = getChainName(chainId);
  const isStringId = typeof chainId === 'string';

  // Normalize ID for icon library
  const networkId = isStringId ? chainId.split(':')[0].toLowerCase() : chainId;

  // Determine if testnet styling should be applied
  const isTestnet = (isStringId && isSolanaDev(chainId)) || chainInfo.name.toLowerCase().includes('testnet');
  const testnetFill = isTestnet ? TESTNET_FILL : undefined;

  const componentClassName = cn(
    'novacore:w-full novacore:h-full novacore:rounded-[var(--tuwa-rounded-full)]',
    className,
  );

  // Resolve icon ID for the library
  const iconId = typeof networkId === 'string' ? networkId : chainInfo.filePath;

  // If network not found in @web3icons/common metadata, skip the icon library entirely
  // This avoids the async flash from the dynamic component for icons we know don't exist
  const icon = networks.find((network) => network.id === chainInfo.id);
  const iconPath = icon?.filePath;
  const isUnknownNetwork = chainInfo.name === 'Unknown';

  if (isUnknownNetwork || !iconPath) {
    // For numeric chainId we can't resolve the icon name, show placeholder
    // For string chainId (e.g., "base"), validate strictly before building a GitHub URL to prevent path traversal
    if (typeof chainId === 'number') {
      return <FallbackIcon content="?" className={className} />;
    }
    const fileName = formatIconNameForGithub(iconId.trim());
    if (!/^[a-z0-9-]+\.svg$/.test(fileName) || !['background', 'branded', 'mono'].includes(variant)) {
      return <FallbackIcon content="?" className={className} />;
    }
    const githubSrc = `networks/${variant}/${fileName}`;
    return (
      <GithubFallbackIcon
        githubSrc={githubSrc}
        className={componentClassName}
        firstPathFill={testnetFill}
        remoteFallback={remoteFallback}
      />
    );
  }

  // In one shape (the tile of `--tuwa-rounded-full`) and one color, whatever the mark: each network brought the shape and the color of its background,
  // a square here and an octagon there. Not an `<img>`: a mono icon draws in `currentColor`. Scaled, as some parents force the
  // size of an SVG in them
  if (isTestnet && variant !== 'mono' && icon.variants?.includes('mono')) {
    return (
      <span
        className={cn(
          componentClassName,
          'novacore:block novacore:overflow-hidden novacore:bg-[var(--tuwa-testnet-icons)] novacore:text-white',
        )}
      >
        {/* Centered: a host that sets the size of every svg in its button (`[&_svg]:h-5`) would pull the mark to a corner */}
        <span className="novacore:flex novacore:h-full novacore:w-full novacore:scale-[0.68] novacore:items-center novacore:justify-center">
          <Suspense fallback={null}>
            <Web3IconLazy
              filePath={iconPath}
              variant="mono"
              className="novacore:block novacore:h-full novacore:w-full"
            />
          </Suspense>
        </span>
      </span>
    );
  }

  const drawnVariant = iconVariantOf(icon.variants, variant);

  // A mono icon is drawn with `currentColor`, which an `<img>` cannot inherit: it stays inline and follows the theme
  if (drawnVariant === 'mono') {
    return (
      <Suspense fallback={<FallbackIcon animate className={className} />}>
        <Web3IconLazy
          filePath={iconPath}
          variant="mono"
          className={cn(componentClassName, isTestnet && 'novacore:text-[var(--tuwa-testnet-icons)]')}
        />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<FallbackIcon animate className={className} />}>
      <SvgToImg iconId={`${chainId}-${drawnVariant}`} className={componentClassName} firstPathFill={testnetFill}>
        {(ref) => <Web3IconLazy ref={ref} filePath={iconPath} variant={drawnVariant} />}
      </SvgToImg>
    </Suspense>
  );
}

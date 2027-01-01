import { ComponentProps, useEffect, useState } from 'react';

import { svgToBase64 } from '../utils/svgUtils';
import { FallbackIcon } from './FallbackIcon';
import { SvgImg } from './SvgImg';

/**
 * Base URL for fetching raw SVG icons from the web3icons GitHub repository.
 */
// One commit, not a branch: what a page draws must not change under it
const GITHUB_RAW_URL =
  'https://raw.githubusercontent.com/0xa3k5/web3icons/fab284b6877de4243700e59fd60ced2164fa4992/raw-svgs';

/**
 * In-memory cache for fetched SVG icons.
 * Key: `${githubSrc}|${firstPathFill ?? ''}` → Value: base64 encoded SVG
 * Persists until page reload.
 */
const svgCache = new Map<string, { src: string; isMono: boolean }>();

/**
 * In-flight and completed requests per icon path list: deduplicates concurrent mounts and caches permanent 404 misses
 * for this pinned commit, while evicting transient network or non-404 HTTP failures so later mounts can recover.
 */
const svgRequests = new Map<string, Promise<{ svg: string; path: string }>>();

/** Asks for the paths in order until the repository has one. Only a 404 moves on: a failure says nothing of the file. */
const requestSvg = (paths: string[]): Promise<{ svg: string; path: string }> => {
  const key = paths.join('|');
  let request = svgRequests.get(key);
  if (!request) {
    let permanentNotFound = false;
    request = (async () => {
      for (const path of paths) {
        const response = await fetch(`${GITHUB_RAW_URL}/${path}`);
        if (response.ok) return { svg: await response.text(), path };
        if (response.status !== 404) throw new Error(`Failed to load icon: ${response.status}`);
      }
      permanentNotFound = true;
      throw new Error('The repository has no such icon');
    })();
    // Evict transient network or 5xx/non-404 rejections so an offline blip or outage does not poison the icon until reload.
    request.catch(() => {
      if (!permanentNotFound && svgRequests.get(key) === request) {
        svgRequests.delete(key);
      }
    });
    svgRequests.set(key, request);
  }
  return request;
};

/**
 * Strict allowlist for icon paths inside the pinned web3icons commit.
 * Rejects empty stems, `..` traversal, leading slashes, backslashes, percent-encoding, queries, and fragments.
 */
const SAFE_GITHUB_ICON_PATH = /^(?:wallets|networks|tokens)\/(?:background|branded|mono)\/[A-Za-z0-9-]+\.svg$/;
const isSafeGithubPath = (githubSrc: string) => SAFE_GITHUB_ICON_PATH.test(githubSrc);

/**
 * Loading state for the icon fetch operation.
 */
type LoadingState = 'idle' | 'loading' | 'success' | 'error';

/**
 * Props for the GithubFallbackIcon component.
 */
export interface GithubFallbackIconProps extends Omit<ComponentProps<'img'>, 'src'> {
  /**
   * Path to the SVG file within the web3icons repository.
   * @example "networks/background/ethereum.svg"
   */
  githubSrc: string;
  /**
   * Optional fill color of the first `<path>` element, the background of a network icon, for testnets and the Solana
   * devnet and testnet: the white mark over it takes the color the background had (`applyFirstPathFill`).
   */
  firstPathFill?: string;
  /** What the fallback shows when the icon cannot be loaded. Defaults to `?`. */
  fallbackContent?: string;
  /** Paths to try in order when the repository does not have `githubSrc`, such as the other styles of an icon. */
  alternativeSrcs?: string[];
  /**
   * Fetch the icon from `raw.githubusercontent.com` (the `0xa3k5/web3icons` repository): the request tells GitHub the
   * address of the visitor and which icon the page shows. Off by default, and then the fallback (`fallbackContent`) is
   * shown at once and nothing is sent.
   */
  remoteFallback?: boolean;
}

/**
 * The icon of a network, a wallet or a token that the bundled `@web3icons/react` does not have.
 *
 * By default it is the fallback drawn here (`fallbackContent`) and nothing is sent. With `remoteFallback` the SVG is
 * fetched from the web3icons GitHub repository, once per page for each icon, with a pulsing fallback meanwhile and the
 * fallback when the repository does not have it.
 *
 * Side effect: with `remoteFallback`, a request to `raw.githubusercontent.com`.
 *
 * @param props - {@link GithubFallbackIconProps}
 * @returns The fallback, a loading indicator, or the fetched icon
 */
export function GithubFallbackIcon({
  githubSrc,
  className,
  alt,
  firstPathFill,
  fallbackContent = '?',
  alternativeSrcs,
  remoteFallback = false,
  ...props
}: GithubFallbackIconProps) {
  const cacheKey = `${githubSrc}|${firstPathFill ?? ''}`;
  const cached = svgCache.get(cacheKey);

  const [fetched, setFetched] = useState<{ src: string; isMono: boolean } | null>(null);
  const [fetchState, setFetchState] = useState<LoadingState>('idle');

  const drawn = cached ?? fetched;
  const state = cached ? 'success' : fetchState;
  const alternativesKey = alternativeSrcs?.join('|') ?? '';

  useEffect(() => {
    // Not asked for, invalid path, or loaded by another instance already
    if (!remoteFallback || svgCache.has(cacheKey) || !isSafeGithubPath(githubSrc)) return;

    let isMounted = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFetchState('loading');

    const safeAlternatives = alternativesKey ? alternativesKey.split('|').filter(isSafeGithubPath) : [];
    requestSvg([githubSrc, ...safeAlternatives]).then(
      ({ svg, path }) => {
        if (!isMounted) return;
        const icon = { src: svgToBase64(svg, firstPathFill), isMono: path.includes('/mono/') };
        // Cache the result
        svgCache.set(cacheKey, icon);
        setFetched(icon);
        setFetchState('success');
      },
      () => {
        if (isMounted) setFetchState('error');
      },
    );

    return () => {
      isMounted = false;
    };
  }, [githubSrc, alternativesKey, firstPathFill, cacheKey, remoteFallback]);

  if (!remoteFallback || !isSafeGithubPath(githubSrc)) {
    return <FallbackIcon content={fallbackContent} className={className} />;
  }

  if (state === 'loading' || state === 'idle') {
    return <FallbackIcon animate className={className} />;
  }

  if (state === 'success' && drawn?.isMono) {
    // By its shape, in the color of the text: drawn with `currentColor`, which an `<img>` cannot inherit, it was black on a
    // dark theme
    const mask = `url("${drawn.src}") center / contain no-repeat`;
    return (
      <span
        role="img"
        aria-label={alt}
        className={className}
        style={{ display: 'block', backgroundColor: 'currentColor', mask, WebkitMask: mask }}
      />
    );
  }

  if (state === 'success' && drawn) {
    return <SvgImg {...props} src={drawn.src} alt={alt} className={className} />;
  }

  return <FallbackIcon content={fallbackContent} className={className} />;
}

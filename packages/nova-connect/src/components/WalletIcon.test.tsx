import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { defaultLabels } from '../i18n/en';
import { render, unmount } from '../testing/hookHarness';

vi.mock('react', async (importOriginal) => {
  const { hooks } = await import('../testing/hookHarness');
  return { ...(await importOriginal<typeof import('react')>()), ...hooks };
});

vi.mock('../hooks/useNovaConnectLabels', () => ({
  useNovaConnectLabels: () => defaultLabels,
}));

import { WalletIcon, type WalletIconProps } from './WalletIcon';

const WalletIconRender = (WalletIcon as unknown as { render: (props: WalletIconProps, ref?: null) => ReactNode })
  .render;

function findElement(node: unknown, match: (element: ReactElement) => boolean): ReactElement | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElement(child, match);
      if (found) return found;
    }
    return undefined;
  }
  if (!isValidElement(node)) return undefined;
  if (match(node)) return node;
  for (const value of Object.values(node.props as Record<string, unknown>)) {
    const found = findElement(value, match);
    if (found) return found;
  }
  return undefined;
}

describe('WalletIcon', () => {
  afterEach(() => unmount());

  it.each([
    'https://example.com/icon.png',
    'http://localhost:3000/icon.svg',
    'data:image/png;base64,iVBORw0KGgo=',
    'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    '/icons/metamask.svg',
  ])('renders safe icon URL %s with referrerPolicy="no-referrer"', (icon) => {
    const tree = render(WalletIconRender, { name: 'MetaMask', icon });
    const img = findElement(tree, (el) => el.type === 'img');
    expect(img).toBeDefined();
    expect(img?.props).toMatchObject({ src: icon, referrerPolicy: 'no-referrer' });
  });

  it.each([
    '//evil.example/tracker.png',
    '/\\evil.example/tracker.png',
    'data:text/html,<script>alert(1)</script>',
    'data:application/javascript,alert(1)',
    'javascript:alert(1)',
    'https://',
  ])('rejects unsafe icon URL %s and renders fallback instead of <img>', (icon) => {
    const tree = render(WalletIconRender, { name: 'MetaMask', icon });
    const img = findElement(tree, (el) => el.type === 'img');
    expect(img).toBeUndefined();
  });

  it('resets hasError and isLoading when the icon prop changes', () => {
    const first = render(WalletIconRender, {
      name: 'MetaMask',
      icon: 'https://example.com/broken.png',
      showLoading: true,
    });
    const firstImg = findElement(first, (el) => el.type === 'img');
    expect(firstImg).toBeDefined();

    // Trigger image error -> falls back to FallbackIcon
    (firstImg!.props as { onError: () => void }).onError();
    const errored = render(WalletIconRender, {
      name: 'MetaMask',
      icon: 'https://example.com/broken.png',
      showLoading: true,
    });
    expect(findElement(errored, (el) => el.type === 'img')).toBeUndefined();

    // Switching to a new valid icon URL must clear hasError and start loading the new image
    render(WalletIconRender, {
      name: 'MetaMask',
      icon: 'https://example.com/working.png',
      showLoading: true,
    });
    const recovered = render(WalletIconRender, {
      name: 'MetaMask',
      icon: 'https://example.com/working.png',
      showLoading: true,
    });
    const nextImg = findElement(recovered, (el) => el.type === 'img');
    expect(nextImg).toBeDefined();
    expect((nextImg!.props as { src: string }).src).toBe('https://example.com/working.png');

    // Switching to undefined must clear isLoading so the loading overlay does not stay stuck
    render(WalletIconRender, { name: 'MetaMask', icon: undefined, showLoading: true });
    const cleared = render(WalletIconRender, { name: 'MetaMask', icon: undefined, showLoading: true });
    const overlay = findElement(cleared, (el) => 'isLoading' in (el.props as Record<string, unknown>));
    expect((overlay?.props as { isLoading: boolean }).isLoading).toBe(false);
  });

  it.each([
    'impersonatedwallet',
    'impersonated',
    'Impersonated Connector',
    'evm:impersonatedwallet',
    'solana:impersonatedwallet',
    'evm:impersonated',
    'solana:impersonated',
  ])(
    'always renders the canonical TUWA impersonated icon for %s and ignores any stale icon data URI',
    (impersonatedName) => {
      const staleIcon = 'data:image/svg+xml;base64,OLD_EYE';
      const tree = render(WalletIconRender, {
        name: impersonatedName,
        icon: staleIcon,
        showLoading: true,
      });

      expect(findElement(tree, (el) => el.type === 'img')).toBeUndefined();
      const fallback = findElement(
        tree,
        (el) => (el.props as Record<string, unknown>).walletName === 'impersonatedwallet',
      );
      expect(fallback).toBeDefined();
      const overlay = findElement(tree, (el) => 'isLoading' in (el.props as Record<string, unknown>));
      expect((overlay?.props as { isLoading: boolean }).isLoading).toBe(false);
    },
  );
});

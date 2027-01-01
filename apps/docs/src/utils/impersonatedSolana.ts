import { registerImpersonatedSolanaWallet } from '@tuwaio/satellite-solana';

const REGISTRATION_CLEANUP_KEY = '__tuwaStorybookImpersonatedSolanaCleanup__' as const;

type GlobalWithImpersonatedSolana = typeof globalThis & {
  [REGISTRATION_CLEANUP_KEY]?: () => void;
};

/**
 * Registers the view-only Solana impersonated wallet once per browser window so Storybook stories
 * can impersonate Solana addresses alongside EVM without duplicating Wallet Standard entries across
 * story remounts, Docs pages with multiple stories, or Vite HMR.
 *
 * Safe in SSR environments: registers nothing when `window` is undefined.
 *
 * @returns An idempotent unregister cleanup function (no-op outside the browser).
 */
export function ensureStorybookImpersonatedSolanaWallet(): () => void {
  if (typeof window === 'undefined') {
    return () => undefined;
  }

  // Persist the active registration handle on globalThis so module re-evaluation (Vite HMR)
  // never registers a second Wallet Standard entry with the same display name.
  const host = globalThis as GlobalWithImpersonatedSolana;
  if (!host[REGISTRATION_CLEANUP_KEY]) {
    const rawUnregister = registerImpersonatedSolanaWallet();
    host[REGISTRATION_CLEANUP_KEY] = () => {
      delete host[REGISTRATION_CLEANUP_KEY];
      rawUnregister();
    };
  }

  return host[REGISTRATION_CLEANUP_KEY];
}

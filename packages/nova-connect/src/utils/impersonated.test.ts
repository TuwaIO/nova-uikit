import { IMPERSONATED_CONNECTOR_ID, impersonatedHelpers, OrbitAdapter } from '@tuwaio/orbit-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  IMPERSONATED_SOLANA_ADDRESS_STORAGE_KEY,
  isStrictEvmAddress,
  isStrictSolanaAddress,
  isValidImpersonatedAddress,
  setImpersonatedAddressForAdapter,
} from './impersonated';

const VALID_EVM = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';
const VALID_SOLANA_SYSTEM = '11111111111111111111111111111111';
const VALID_SOLANA_WSOL = 'So11111111111111111111111111111111111111112';
const VALID_SOLANA_USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const OVERFLOW_SOLANA_44Z = 'z'.repeat(44);
const SHORT_SOLANA_31 = '1'.repeat(31);
const LONG_SOLANA_33 = '1'.repeat(33);

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    clear: () => {
      map.clear();
    },
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    get length() {
      return map.size;
    },
  };
}

describe('impersonated address validation and storage helpers', () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    const localStorage = createMemoryStorage();
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      writable: true,
      value: { localStorage },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        writable: true,
        value: originalWindow,
      });
    }
  });

  it('uses the shared Solana impersonated storage key', () => {
    expect(IMPERSONATED_SOLANA_ADDRESS_STORAGE_KEY).toBe('satellite-connect:impersonatedSolanaAddress');
    expect(IMPERSONATED_CONNECTOR_ID).toBe('impersonatedwallet');
  });

  describe('isStrictSolanaAddress', () => {
    it('accepts valid 32-byte Base58 Solana public keys', () => {
      expect(isStrictSolanaAddress(VALID_SOLANA_SYSTEM)).toBe(true);
      expect(isStrictSolanaAddress(VALID_SOLANA_WSOL)).toBe(true);
      expect(isStrictSolanaAddress(VALID_SOLANA_USDC)).toBe(true);
      expect(isStrictSolanaAddress(`  ${VALID_SOLANA_WSOL}  `)).toBe(true);
    });

    it('rejects EVM addresses, non-Base58 characters, and non-32-byte decodings', () => {
      expect(isStrictSolanaAddress(VALID_EVM)).toBe(false);
      expect(isStrictSolanaAddress('0x1111111111111111111111111111111111111111')).toBe(false);
      expect(isStrictSolanaAddress(OVERFLOW_SOLANA_44Z)).toBe(false);
      expect(isStrictSolanaAddress(SHORT_SOLANA_31)).toBe(false);
      expect(isStrictSolanaAddress(LONG_SOLANA_33)).toBe(false);
      expect(isStrictSolanaAddress('0OIl1111111111111111111111111111')).toBe(false);
      expect(isStrictSolanaAddress('')).toBe(false);
      expect(isStrictSolanaAddress('   ')).toBe(false);
    });
  });

  describe('isStrictEvmAddress', () => {
    it('accepts valid 20-byte 0x-prefixed hex addresses', () => {
      expect(isStrictEvmAddress(VALID_EVM)).toBe(true);
      expect(isStrictEvmAddress(` ${VALID_EVM.toLowerCase()} `)).toBe(true);
    });

    it('rejects Solana Base58 addresses and malformed hex strings', () => {
      expect(isStrictEvmAddress(VALID_SOLANA_WSOL)).toBe(false);
      expect(isStrictEvmAddress(VALID_SOLANA_SYSTEM)).toBe(false);
      expect(isStrictEvmAddress('0x1234')).toBe(false);
      expect(isStrictEvmAddress('f39Fd6e51aad88F6F4ce6aB8827279cffFb92266')).toBe(false);
      expect(isStrictEvmAddress('')).toBe(false);
    });
  });

  describe('isValidImpersonatedAddress', () => {
    it('strictly scopes validation to the selected adapter without cross-chain acceptance', () => {
      expect(isValidImpersonatedAddress(VALID_SOLANA_WSOL, OrbitAdapter.SOLANA)).toBe(true);
      expect(isValidImpersonatedAddress(VALID_EVM, OrbitAdapter.SOLANA)).toBe(false);

      expect(isValidImpersonatedAddress(VALID_EVM, OrbitAdapter.EVM)).toBe(true);
      expect(isValidImpersonatedAddress(VALID_SOLANA_WSOL, OrbitAdapter.EVM)).toBe(false);
    });
  });

  describe('setImpersonatedAddressForAdapter', () => {
    it('writes a valid Solana address only to satellite-connect:impersonatedSolanaAddress', () => {
      setImpersonatedAddressForAdapter(`  ${VALID_SOLANA_WSOL}  `, OrbitAdapter.SOLANA);

      expect(globalThis.window.localStorage.getItem(IMPERSONATED_SOLANA_ADDRESS_STORAGE_KEY)).toBe(VALID_SOLANA_WSOL);
      expect(globalThis.window.localStorage.getItem('satellite-connect:impersonatedAddress')).toBeNull();
    });

    it('writes a valid EVM address only to satellite-connect:impersonatedAddress', () => {
      const evmSpy = vi.spyOn(impersonatedHelpers, 'setImpersonated');

      setImpersonatedAddressForAdapter(`  ${VALID_EVM}  `, OrbitAdapter.EVM);

      expect(evmSpy).toHaveBeenCalledWith(VALID_EVM);
      expect(globalThis.window.localStorage.getItem('satellite-connect:impersonatedAddress')).toBe(VALID_EVM);
      expect(globalThis.window.localStorage.getItem(IMPERSONATED_SOLANA_ADDRESS_STORAGE_KEY)).toBeNull();
    });

    it('rejects EVM addresses for Solana and writes nothing to storage', () => {
      expect(() => setImpersonatedAddressForAdapter(VALID_EVM, OrbitAdapter.SOLANA)).toThrow(
        /Invalid Solana impersonated address/,
      );
      expect(globalThis.window.localStorage.getItem(IMPERSONATED_SOLANA_ADDRESS_STORAGE_KEY)).toBeNull();
      expect(globalThis.window.localStorage.getItem('satellite-connect:impersonatedAddress')).toBeNull();
    });

    it('rejects Solana addresses for EVM and writes nothing to storage', () => {
      expect(() => setImpersonatedAddressForAdapter(VALID_SOLANA_WSOL, OrbitAdapter.EVM)).toThrow(
        /Invalid EVM impersonated address/,
      );
      expect(globalThis.window.localStorage.getItem('satellite-connect:impersonatedAddress')).toBeNull();
      expect(globalThis.window.localStorage.getItem(IMPERSONATED_SOLANA_ADDRESS_STORAGE_KEY)).toBeNull();
    });

    it('delegates to solanaImpersonatedHelpers.setImpersonated when exported by @tuwaio/orbit-core', async () => {
      const setSolanaSpy = vi.fn();
      vi.resetModules();
      vi.doMock('@tuwaio/orbit-core', async (importOriginal) => ({
        ...(await importOriginal<typeof import('@tuwaio/orbit-core')>()),
        IMPERSONATED_SOLANA_ADDRESS_STORAGE_KEY: 'satellite-connect:impersonatedSolanaAddress',
        solanaImpersonatedHelpers: {
          setImpersonated: setSolanaSpy,
          getImpersonated: vi.fn(),
          removeImpersonated: vi.fn(),
        },
      }));

      try {
        const mod = await import('./impersonated');
        mod.setImpersonatedAddressForAdapter(` ${VALID_SOLANA_USDC} `, OrbitAdapter.SOLANA);
        expect(setSolanaSpy).toHaveBeenCalledWith(VALID_SOLANA_USDC);
      } finally {
        vi.doUnmock('@tuwaio/orbit-core');
        vi.resetModules();
      }
    });
  });
});

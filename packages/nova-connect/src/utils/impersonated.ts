import * as orbitCore from '@tuwaio/orbit-core';
import {
  formatConnectorName,
  getBrowserStorage,
  getWalletFromConnectorType,
  IMPERSONATED_CONNECTOR_ID,
  impersonatedHelpers,
  OrbitAdapter,
} from '@tuwaio/orbit-core';

const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const BASE58_CHAR_VALUES = new Map<string, number>(Array.from(BASE58_ALPHABET, (char, index) => [char, index]));
const SOLANA_PUBLIC_KEY_BYTE_LENGTH = 32;

/**
 * Local storage key used to pass a Solana address to the view-only Solana impersonated connector.
 * Kept separate from the EVM impersonated address key (`'satellite-connect:impersonatedAddress'`).
 */
export const IMPERSONATED_SOLANA_ADDRESS_STORAGE_KEY = 'satellite-connect:impersonatedSolanaAddress';

/**
 * Checks whether a wallet name, connector id, or adapter-prefixed connector type identifies an
 * impersonated wallet on any chain (EVM or Solana, including legacy `'impersonated'` identifiers).
 *
 * Used to guarantee the canonical TUWA orange pixel mask icon is always rendered instead of any
 * connector-provided or stale cached `icon` data URI.
 *
 * @param nameOrType - Wallet name, connector id, or connector type (e.g. `'solana:impersonatedwallet'`,
 *   `'evm:impersonated'`, `'Impersonated Connector'`, `'impersonatedwallet'`).
 * @returns `true` when `nameOrType` refers to an impersonated wallet.
 */
export function isImpersonatedWalletName(nameOrType: string | undefined): boolean {
  if (!nameOrType) {
    return false;
  }
  const walletPart = getWalletFromConnectorType(nameOrType) ?? nameOrType;
  const normalized = formatConnectorName(walletPart);
  return normalized === IMPERSONATED_CONNECTOR_ID || normalized === 'impersonated';
}

type OrbitCoreWithSolanaImpersonated = typeof orbitCore & {
  IMPERSONATED_SOLANA_ADDRESS_STORAGE_KEY?: string;
  solanaImpersonatedHelpers?: {
    setImpersonated?: (address: string) => void;
    getImpersonated?: () => string | null | undefined;
    removeImpersonated?: () => void;
  };
  impersonatedHelpers: typeof impersonatedHelpers & {
    setImpersonatedSolana?: (address: string) => void;
  };
};

function getBase58DecodedByteLength(value: string): number {
  let leadingZeros = 0;
  while (leadingZeros < value.length && value[leadingZeros] === '1') {
    leadingZeros += 1;
  }

  const bytes: number[] = [];
  for (let i = leadingZeros; i < value.length; i += 1) {
    const digit = BASE58_CHAR_VALUES.get(value[i]);
    if (digit === undefined) {
      return -1;
    }

    let carry = digit;
    for (let j = 0; j < bytes.length; j += 1) {
      carry += bytes[j] * 58;
      bytes[j] = carry & 0xff;
      carry >>= 8;
    }

    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }

  return leadingZeros + bytes.length;
}

/**
 * Checks whether a string is a valid EVM address (20-byte `0x`-prefixed hex).
 *
 * @param value - Address string to validate.
 * @returns `true` if `value` is a valid EVM address.
 */
export function isStrictEvmAddress(value: string): boolean {
  if (typeof value !== 'string') {
    return false;
  }
  return /^0x[a-fA-F0-9]{40}$/.test(value.trim());
}

/**
 * Checks whether a string is a valid Solana address (Base58-encoded 32-byte public key).
 *
 * @param value - Address string to validate.
 * @returns `true` if `value` decodes from Base58 to exactly 32 bytes.
 */
export function isStrictSolanaAddress(value: string): boolean {
  if (typeof value !== 'string') {
    return false;
  }
  const trimmed = value.trim();
  if (trimmed.length < 32 || trimmed.length > 44) {
    return false;
  }
  return getBase58DecodedByteLength(trimmed) === SOLANA_PUBLIC_KEY_BYTE_LENGTH;
}

/**
 * Validates an impersonated wallet address strictly against the selected network adapter.
 * Never accepts an EVM address for Solana or a Solana address for EVM.
 *
 * @param value - Address string to validate.
 * @param adapter - Target network adapter.
 * @returns `true` if `value` is valid for `adapter`.
 */
export function isValidImpersonatedAddress(value: string, adapter: OrbitAdapter): boolean {
  switch (adapter) {
    case OrbitAdapter.EVM:
      return isStrictEvmAddress(value);
    case OrbitAdapter.SOLANA:
      return isStrictSolanaAddress(value);
    default:
      return false;
  }
}

/**
 * Validates and persists an impersonated wallet address under the storage key of the target adapter.
 *
 * - EVM writes to `'satellite-connect:impersonatedAddress'` through `impersonatedHelpers` of `@tuwaio/orbit-core`.
 * - Solana writes to `'satellite-connect:impersonatedSolanaAddress'` through `solanaImpersonatedHelpers` (or
 *   `impersonatedHelpers.setImpersonatedSolana`) when exported by `@tuwaio/orbit-core`, falling back to
 *   `getBrowserStorage()` when running against an older `@tuwaio/orbit-core` release.
 *
 * @param address - Wallet address to store.
 * @param adapter - Target network adapter.
 * @throws {Error} When `address` is not valid for `adapter`.
 */
export function setImpersonatedAddressForAdapter(address: string, adapter: OrbitAdapter): void {
  const trimmed = typeof address === 'string' ? address.trim() : '';

  if (adapter === OrbitAdapter.SOLANA) {
    if (!isStrictSolanaAddress(trimmed)) {
      throw new Error('Invalid Solana impersonated address.');
    }

    const core = orbitCore as OrbitCoreWithSolanaImpersonated;
    if (typeof core.solanaImpersonatedHelpers?.setImpersonated === 'function') {
      core.solanaImpersonatedHelpers.setImpersonated(trimmed);
      return;
    }

    if (typeof core.impersonatedHelpers?.setImpersonatedSolana === 'function') {
      core.impersonatedHelpers.setImpersonatedSolana(trimmed);
      return;
    }

    const storageKey = core.IMPERSONATED_SOLANA_ADDRESS_STORAGE_KEY ?? IMPERSONATED_SOLANA_ADDRESS_STORAGE_KEY;
    getBrowserStorage()?.setItem(storageKey, trimmed);
    return;
  }

  if (adapter === OrbitAdapter.EVM) {
    if (!isStrictEvmAddress(trimmed)) {
      throw new Error('Invalid EVM impersonated address.');
    }
    impersonatedHelpers.setImpersonated(trimmed);
    return;
  }

  throw new Error(`Unsupported impersonated adapter: ${String(adapter)}`);
}

import { networks } from '@web3icons/common/metadata/networks';
import { tokens } from '@web3icons/common/metadata/tokens';
import { wallets } from '@web3icons/common/metadata/wallets';
import dynamicIconImports from '@web3icons/react/dynamicIconImports';
import { describe, expect, it } from 'vitest';

import { PAYMENT_TOKENS, POPULAR_TOKENS } from '../../scripts/web3IconTokens.mjs';
import { getWeb3IconKey, loadWeb3Icon } from '../utils/web3IconLoader';
import { web3IconImports, web3TokenIconVariants } from './web3IconImports';

// The keys of the icons that NetworkIcon, WalletIcon and TokenIcon can render: those named by the network and wallet
// metadata, and the tokens of scripts/web3IconTokens.mjs
const networkMarkedTokens = tokens.filter(
  (token) => token.filePath.startsWith('network:') && !(`Token${token.symbol.toUpperCase()}` in dynamicIconImports),
);
const networkTokenKeys = networkMarkedTokens.map((token) => `Token${token.symbol.toUpperCase()}`);
const tokenKeys = [...PAYMENT_TOKENS, ...POPULAR_TOKENS].map((symbol) => getWeb3IconKey(`token:${symbol}`));
const iconKeys = [
  ...new Set(
    [...networks, ...wallets]
      .map((item) => item.filePath)
      .filter((filePath): filePath is string => !!filePath)
      .map(getWeb3IconKey)
      .concat(tokenKeys),
  ),
];

describe('web3IconImports', () => {
  it('lists exactly the icons of @web3icons/react that the network and wallet metadata and the token list name', () => {
    // After an update of @web3icons/react, @web3icons/common or the token list, run `pnpm generate:web3-icons` in
    // packages/nova-core
    expect(Object.keys(web3IconImports).sort()).toEqual(
      [...iconKeys.filter((key) => key in dynamicIconImports), ...networkTokenKeys].sort(),
    );
  });

  // The library's own icons under these names draw something else, ARB an "AR" with a plus: the generator keeps the mark
  // of the network for them
  it.each([
    ['TokenARB', 'NetworkArbitrumOne'],
    ['TokenCORE', 'NetworkCore'],
    ['TokenTAO', 'NetworkBittensor'],
  ])('draws %s with %s', (token, network) => {
    expect(String(web3IconImports[token])).toContain(network);
  });

  // In the gallery they were `network:ton` with a letter: the library has no token file for them
  it.each(networkMarkedTokens.map((token) => [`Token${token.symbol.toUpperCase()}`, getWeb3IconKey(token.filePath)]))(
    'draws %s, which has no file of its own, with %s',
    (token, network) => {
      expect(String(web3IconImports[token])).toContain(network);
    },
  );

  // CRV has no `mono` variant: the library draws nothing for a style an icon does not have
  it('knows the bundled tokens that do not have all three styles', () => {
    expect(web3TokenIconVariants.TokenCRV).toEqual(['branded', 'background']);
    expect(web3TokenIconVariants.TokenUSDC).toBeUndefined();
    for (const variants of Object.values(web3TokenIconVariants)) {
      expect(variants.length).toBeLessThan(3);
    }
  });

  it('leaves out the other token and exchange icons', () => {
    expect(Object.keys(web3IconImports).length).toBeLessThan(Object.keys(dynamicIconImports).length / 5);
  });

  it('loads an icon component for every entry', async () => {
    const icons = await Promise.all(Object.values(web3IconImports).map((importIcon) => importIcon()));

    expect(icons.filter((icon) => !icon.default)).toEqual([]);
  });
});

describe('getWeb3IconKey', () => {
  it('builds the component name of @web3icons/react from a metadata file path', () => {
    expect(getWeb3IconKey('network:ethereum')).toBe('NetworkEthereum');
    expect(getWeb3IconKey('network:arbitrum-one')).toBe('NetworkArbitrumOne');
    expect(getWeb3IconKey('wallet:wallet-connect')).toBe('WalletWalletConnect');
    expect(getWeb3IconKey('token:SHIB')).toBe('TokenSHIB');
  });

  it('finds an icon for every network and wallet listed in @web3icons/common', () => {
    const missing = [...networks, ...wallets]
      .map((item) => item.filePath)
      .filter((filePath): filePath is string => !!filePath)
      .filter((filePath) => !(getWeb3IconKey(filePath) in web3IconImports));

    expect(missing).toEqual([]);
  });
});

describe('token icons', () => {
  it('has an icon for every token of the list, by symbol, without the token list of @web3icons/common', () => {
    expect(tokenKeys.filter((key) => !(key in web3IconImports))).toEqual([]);
  });
});

describe('loadWeb3Icon', () => {
  it('loads an icon component once and reuses it', async () => {
    const first = loadWeb3Icon('network:ethereum');

    expect(loadWeb3Icon('network:ethereum')).toBe(first);
    expect(await first).toBeTruthy();
  });

  it('loads wallet icons', async () => {
    expect(await loadWeb3Icon('wallet:metamask')).toBeTruthy();
  });

  it('resolves to null for a file path without an icon', async () => {
    expect(await loadWeb3Icon('network:not-a-network')).toBeNull();
  });

  it('loads the icons of the listed tokens and resolves to null for other tokens', async () => {
    expect(await loadWeb3Icon('token:USDC')).toBeTruthy();
    expect(await loadWeb3Icon('token:NOT-A-TOKEN')).toBeNull();
  });
});

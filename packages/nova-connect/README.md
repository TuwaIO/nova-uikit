# @tuwaio/nova-connect

[![NPM Version](https://img.shields.io/npm/v/@tuwaio/nova-connect.svg)](https://www.npmjs.com/package/@tuwaio/nova-connect)
[![License](https://img.shields.io/npm/l/@tuwaio/nova-connect.svg)](https://github.com/TuwaIO/nova-uikit/blob/main/packages/nova-connect/LICENSE)

`@tuwaio/nova-connect` is the wallet connection Layer 7 (L7) package of **Nova UI Kit**, the user interface project of TUWA Stage 4 ("User Interface"). Built on **`react`**, **`framer-motion`**, **Radix UI** and [`@tuwaio/nova-core`](https://stories.tuwa.io/?path=/docs/packages-nova-core-overview--docs), it renders the state of a [Satellite Connect](https://satellite.docs.tuwa.io) store: a connect button, a connect modal with the wallets of every configured chain, a connected-wallet modal with the balance, the connections, the chain selector and recent transactions, and error toasts. The wallet state stays in Satellite Connect; Nova Connect keeps only the UI state (open modals, the selected screen).

---

## 🏛️ Core Capabilities

- **Provider:** `NovaConnectProvider` renders the connect and connected modals and the error toasts of Satellite Connect, gives its UI state to the components through `useNovaConnect`, and merges the `labels` prop with the English defaults. The modals are rendered only when `appChains` or `solanaRPCUrls` is set; a wallet connects to the first EVM chain or the first Solana cluster of these lists.
- **Components** (`/components`): `ConnectButton` opens the connect modal, or shows the active wallet (avatar, name, balance and chain when `withBalance` and `withChain` are set) and opens the connected modal. The modal screens (wallet list grouped into installed, popular and custom groups, network selection, connecting state, "about wallets", "get a wallet", address impersonation when `withImpersonated` is set, legal disclaimer, and the "Remember this wallet" checkbox `RememberWallet`) and their parts are exported too. Most components take a `customization` prop with class name functions, handlers and replacement components for their parts. `ConnectButton`, `NovaConnectProvider` and the hooks get breaking changes only in a major version. The screens and their parts are there for windows of your own: their props and `customization`, also when you set them through `ConnectButton` or the provider, can change in a minor version.
- **Chains:** EVM and Solana wallets are listed from the Satellite adapters of the store. The modals follow the wallet list of the store (`useWalletConnectors`), so a wallet found after a modal opened (an installed EIP-6963 wallet added when wagmi hydrates its config, a Wallet Standard wallet registered later) appears in it; the wallets of an adapter that reports no changes (an older `@tuwaio/satellite-solana`, a custom adapter, a `@tuwaio/satellite-core` without `watchConnectors`) appear at the next render of the modal. The chain selector lists `appChains` for EVM wallets and the clusters of `solanaRPCUrls` for Solana wallets, and switches the network through the store. The root entry point imports no EVM or Solana package: importing `/evm` or `/solana` registers the chain helpers of that network and types `appChains` (viem chains) or `solanaRPCUrls` (cluster monikers), so an app installs only the packages of the networks it uses.
- **Transactions:** with the `transactionPool` and `pulsarAdapter` of a [Pulsar](https://pulsar.docs.tuwa.io) store, `NovaConnectProvider` shows the transaction history in the connected modal (rendered by `@tuwaio/nova-transactions`, loaded on demand). `ConnectButton` takes its own `transactionPool` prop to show the wait and the results of the transactions. The connect button stays busy while a transaction of the wallet is pending, including through a speed-up, and shows each result for a moment even while another one waits. With `removeTxFromPool` of the store the rows of that history open their details, which offer to stop tracking a transaction that never ends. The details and the badges of that history are in the labels of `NovaTransactionsLabelsProvider`, so an app in another language wraps the provider in it.
- **SIWX:** with the `siwx` prop (a verifier, and optionally `getNonce`, `destroyer` and the message fields), the provider renders `NovaSiwxWatcher`, which asks the connected wallet to sign in with [`@tuwaio/siwx-react`](https://siwx.docs.tuwa.io/packages/siwx-react) once per address and disconnects the wallet when the sign-in is rejected or fails. A rejected sign-in of another account than the session's (a second wallet connected for a payment, say) disconnects only that wallet and keeps the session, so Satellite Connect falls back to the signed-in wallet without asking it again. When the wallet is disconnected, it clears the session and calls `destroyer`; after a page load it keeps the session restored by `@tuwaio/siwx-react` until Satellite Connect has finished reconnecting (`isAutoConnectFinished`). `useNovaSiwx` signs in and out on demand. Do not also pass `siwx` to the Satellite watchers: they would disconnect the wallet on an account change instead of asking the new account to sign in.
- **SIWX when your backend cannot answer:** throw `NovaSiwxServiceError` from `getNonce` or `verifier` for a 5xx or a network error. That says nothing of the wallet or the person, so the wallet stays connected, no session ends and the sign-in is tried again every 15 seconds. `null`, or any other error, still counts as a failed sign-in and disconnects the wallet. In either case the connect window tells a person who is connecting a wallet that your site did not confirm the sign-in, and asks them to reload the page, not to try another wallet (the labels `signInFailed` and `signInNotConfirmed`).
- **SIWX session scope:** `siwx.sessionScope` says what a session belongs to. With `'chain'` (the default) it belongs to the account on the chain it was signed on, so a network or cluster switch asks the wallet to sign in again. With `'account'` it belongs to the account on every chain of its namespace (an EVM address on every EVM chain, a Solana address on every cluster): a switch of the same account keeps the session and asks nothing, while another account, another wallet or another namespace asks to sign in as before, and a rejection still disconnects. With [Nova Payments](https://payments.docs.tuwa.io/?path=/docs/packages-nova-payments-overview--docs), whose checkout and refunds switch the wallet to the network of the payment, use `'account'` if your server binds a session to the address only; keep `'chain'` if it ties permissions to the chain a session was signed on. The scope also says which rejected sign-ins keep the session: those of another address or namespace, and with `'chain'` also those of the same address on another chain. A rejected sign-in of the session's own account, or without a session, clears the session as before; with `'chain'`, the wallet of the session that rejects a new network is disconnected, and the session ends when no wallet is left. The SIWX state of the browser is UI state: the server verifies sessions with [`@tuwaio/siwx-server`](https://siwx.docs.tuwa.io/packages/siwx-server).
- **Ending the SIWX session:** by default the session is cleared, and `destroyer` called, whenever no wallet is connected after Satellite Connect has finished reconnecting. `@tuwaio/siwx-react` keeps the session in `localStorage`, shared by the tabs of the app, while a wallet that is not remembered is in the `sessionStorage` of its own tab. So a page that has had no wallet, such as a new tab, first asks the browser ([Web Locks](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API)) whether another tab has the wallet of the session. If one has, the session stays, and this page has a session without a wallet; a wallet of its account that connects here later is asked to sign in only if the session has ended in the other tab meanwhile. If no tab has the wallet, the page clears the session. It also clears it where the browser has no Web Locks (plain http other than localhost, an old browser). Set `siwx.endSessionOnlyAfterDisconnect: true` to clear the session (and call `destroyer`) only when no wallet is connected after a wallet that the page connected or restored has been disconnected; a wallet of another address than the session's that is disconnected after a rejected sign-in does not count. When your app then ends the server session itself (a sign-out, a session guard of its own), clear the session of the browser too (`signOut` of `useNovaSiwx`, or `reset` of `useSiwxSessionStore` from `@tuwaio/siwx-react`): a kept session counts as signed in for a wallet of its account connected later, which is then not asked to sign in, and `onSuccess` is not called.
- **Several tabs:** the tabs of the app share one session, and a page looks at it again before it asks a wallet to sign in and before it ends a session. A wallet whose account has signed in in another tab since connects without a signature, and a page whose person has signed in there with another account leaves that session alone, also when its own wallet disconnects or says no.
- **Labels:** English (`defaultLabels`), Ukrainian (`ukrainianLabels`), Simplified Chinese (`chineseLabels`), German (`germanLabels`), Spanish (`spanishLabels`) and Italian (`italianLabels`) labels in `/i18n`, and `labelsForLocale` picks the labels of a language (English for the others); `useNovaConnectLabels` reads them in custom components. A full set of your own, typed `NovaConnectLabels`, needs every key: new after 0.17 are `solanaAddressPlaceholder` and `solanaImpersonateReadOnlyNotice`, `choseWallet` is now `chooseWallet`, and `legalAnd` is gone.
- **Re-exports:** `/satellite` re-exports the provider, hooks and types of `@tuwaio/satellite-react`, and `/evm` and `/solana` re-export its chain watchers and add the chain connection types to `AllConnections`, so the app and Nova Connect use one copy of Satellite Connect. The context of `NovaConnectProvider` is kept on `globalThis`, as Satellite's is, so packages that resolve another copy of Nova Connect (such as Nova Payments, which opens the app's connect modal) still find the app's provider.

---

## 💾 Installation

The package has seven entry points:

| Import path                       | Provides                                                                                                                     |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `@tuwaio/nova-connect`            | `NovaConnectProvider`, `NovaSiwxWatcher`, the hooks, the chain configuration types                                           |
| `@tuwaio/nova-connect/components` | `ConnectButton`, the modals and their parts                                                                                  |
| `@tuwaio/nova-connect/hooks`      | `useNovaConnect`, `useNovaConnectLabels`, `useNovaSiwx`, `useWalletConnectors`, balance, chain and name hooks                |
| `@tuwaio/nova-connect/i18n`       | `defaultLabels` and the labels of the other languages, `labelsForLocale`, `NovaConnectLabels`                                |
| `@tuwaio/nova-connect/satellite`  | `SatelliteConnectProvider`, `useSatelliteConnectStore` and the types of `@tuwaio/satellite-react`                            |
| `@tuwaio/nova-connect/evm`        | `EVMConnectorsWatcher`, `EVMConnection`, `ConnectorEVM`, `Chain`; registers the EVM chain helpers                            |
| `@tuwaio/nova-connect/solana`     | `SolanaConnectorsWatcher`, `SolanaConnection`, `ConnectorSolana`, `SolanaClusterMoniker`; registers the Solana chain helpers |

Install the Nova packages with their peer dependencies and the Satellite Connect, SIWX and Pulsar packages. `@tuwaio/nova-transactions` is required: the connected modal renders the transaction history with it (loaded on demand).

```bash
pnpm add @tuwaio/nova-connect @tuwaio/nova-core @tuwaio/nova-transactions \
  @tuwaio/orbit-core @tuwaio/satellite-core @tuwaio/satellite-react \
  @tuwaio/siwx-react @tuwaio/siwx-core @tuwaio/pulsar-core \
  react react-dom react-toastify framer-motion @radix-ui/react-dialog @radix-ui/react-select \
  @web3icons/react @web3icons/common ethereum-blockies-base64 clsx tailwind-merge dayjs zustand immer
```

Then add the packages of the networks your app uses and import their entry points (`@tuwaio/nova-connect/evm`, `@tuwaio/nova-connect/solana`). The packages of the other network are neither imported nor bundled.

```bash
# EVM
pnpm add @tuwaio/orbit-evm @tuwaio/satellite-evm @wagmi/core viem

# Solana
pnpm add @tuwaio/orbit-solana @tuwaio/satellite-solana @solana/kit @wallet-standard/react \
  @wallet-standard/base @wallet-standard/features @wallet-standard/ui @wallet-standard/ui-registry \
  @wallet-standard/app @wallet-standard/ui-core
```

Import the stylesheets of `@tuwaio/nova-core` (theme variables) and of this package (the component styles, Tailwind CSS v4 utilities prefixed with `novacon:`), and of `@tuwaio/nova-transactions` when you show transactions:

```css
@import '@tuwaio/nova-core/dist/index.css';
@import '@tuwaio/nova-connect/dist/index.css';
@import '@tuwaio/nova-transactions/dist/index.css';
```

---

## 🚀 Usage

Render the Satellite provider, the chain watchers and `NovaConnectProvider` once, around your app, and place `ConnectButton` in your layout. This app has EVM and Solana wallets; for one network, leave out the imports, the adapter, the watcher and the chain configuration of the other.

```tsx
'use client';

import { NovaConnectProvider } from '@tuwaio/nova-connect';
import { ConnectButton } from '@tuwaio/nova-connect/components';
import { EVMConnectorsWatcher } from '@tuwaio/nova-connect/evm';
import { SatelliteConnectProvider } from '@tuwaio/nova-connect/satellite';
import { SolanaConnectorsWatcher } from '@tuwaio/nova-connect/solana';
import { satelliteEVMAdapter } from '@tuwaio/satellite-evm';
import { satelliteSolanaAdapter } from '@tuwaio/satellite-solana';
import { createConfig, http, injected } from '@wagmi/core';
import type { ReactNode } from 'react';
import { mainnet, sepolia } from 'viem/chains';

const appChains = [mainnet, sepolia] as const;
const solanaRPCUrls = { devnet: 'https://api.devnet.solana.com' };
const wagmiConfig = createConfig({
  chains: appChains,
  connectors: [injected()],
  transports: { [mainnet.id]: http(), [sepolia.id]: http() },
});
// Created once: the provider passes a new `adapter` value to its store on every change
const adapters = [satelliteEVMAdapter(wagmiConfig, appChains), satelliteSolanaAdapter({ rpcUrls: solanaRPCUrls })];

export function Providers({ children }: { children: ReactNode }) {
  return (
    <SatelliteConnectProvider adapter={adapters} autoConnect>
      <EVMConnectorsWatcher wagmiConfig={wagmiConfig} />
      <SolanaConnectorsWatcher />
      <NovaConnectProvider appChains={appChains} solanaRPCUrls={solanaRPCUrls} withBalance withChain>
        {children}
      </NovaConnectProvider>
    </SatelliteConnectProvider>
  );
}

export function Header() {
  return (
    <header>
      <ConnectButton />
    </header>
  );
}
```

No `WagmiProvider` from `wagmi` is needed: Nova Connect calls `@wagmi/core` actions, and `EVMConnectorsWatcher` hydrates a wagmi config created with `ssr: true` (for Next.js), so the installed EIP-6963 wallets (MetaMask, Rabby…) appear in the connect modal.

A full app with Nova Transactions, SIWX and a Pulsar store synced with a server is in the **[Full-Stack React guide](https://docs.tuwa.io/guides/full-stack-react)**. Every component, with its customization options, can be tried in [Storybook](https://stories.tuwa.io/?path=/docs/introduction--docs).

---

## 🎨 Icons

Every part takes the theme of `@tuwaio/nova-core`, paper and ink by default: square, drawn with lines of 1 px, without soft shadows or gradients, its buttons, chips and labels in monospace capitals (see The Look in [`@tuwaio/nova-core`](https://stories.tuwa.io/?path=/docs/packages-nova-core-overview--docs)).

The components draw the pixel icons of [`@tuwaio/nova-icons`](https://stories.tuwa.io/?path=/docs/packages-nova-icons-overview--docs), and the wallet of Connect wallet, the status marks of the button, the loaders, the About wallets picture and the star field in the same pixel look; a pixel drawing assembles from its pixels as it appears. `<NovaConnectProvider icons={heroicons} />`, with `heroicons` of `@tuwaio/nova-core/heroicons` and `@heroicons/react` installed, brings back the thin lines of Heroicons and the classic look; see Icons in [`@tuwaio/nova-core`](https://stories.tuwa.io/?path=/docs/packages-nova-core-overview--docs).

## 🔊 Sounds

Sounds are off unless you ask for them: `<NovaConnectProvider sounds />` plays a wallet connected and disconnected, an error of a connection, a change of network, a copy, a balance refreshed by hand, a recent wallet removed, a dialog opened and closed, a link to another site, Connect another wallet, the Get a wallet and About wallets screens, and the Remember this wallet checkbox. `sounds={{ copy: false, volume: 0.3 }}` leaves out a sound and sets the volume. They are synthesized in the browser with the Web Audio API, with no files and no requests, and they play only in a visible tab, after the person has used the page. A wallet restored after a page load makes no sound.

## 🗄️ Browser Storage

Nova Connect reads and writes these keys through the helpers of `@tuwaio/orbit-core` (the recent list in `localStorage` and, for wallets that are not remembered, `sessionStorage`):

| Key                                                 | Read or written by                                                                                                                                                                |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `orbit-core:recentlyConnectedConnectorsListHelpers` | Read by the connect modal and the connected modal to show recently used wallets; an entry is removed when the user removes the wallet from the recent list of the connected modal |
| `satellite-connect:impersonatedAddress`             | Written by the impersonation form before it connects the impersonated EVM wallet                                                                                                  |
| `satellite-connect:impersonatedSolanaAddress`       | Written by the impersonation form before it connects the view-only Solana wallet                                                                                                  |

Satellite Connect writes the last connection and the recent wallets (see [`@tuwaio/satellite-core`](https://satellite.docs.tuwa.io/packages/satellite-core)), and `@tuwaio/siwx-react` keeps the SIWX session. Nova Connect saves no other state. The "Remember this wallet" checkbox of the connect modal sets `rememberWallet` of the Satellite Connect store: ticked, those keys are in `localStorage` until the wallet is disconnected; unticked, in `sessionStorage` until the tab closes. It starts as the `rememberWallet` prop of `SatelliteConnectProvider` (default `true`); hide it with `customization.childComponents.rememberWallet.hidden`.

---

## 🌐 External Services

Nova Connect sends no request of its own. It shows data that the Satellite adapters of the store load: native balances (through the RPC of each chain), ENS names on Ethereum Mainnet, and the ENS name typed in the impersonation form; ENS avatars (`ensAvatar`) and SNS names and pictures of Bonfida (`snsName`, `snsAvatar`) only when the adapters are created with those options. Network and wallet icons that `@tuwaio/nova-core` does not bundle are a placeholder; they are fetched from GitHub only with its `remoteFallback`, which Nova Connect does not set. Links to block explorers and to wallet guides are opened by the browser only when clicked.

---

## 📚 API Reference

Every export, with signatures and types generated from the source, is documented at **[stories.tuwa.io → Packages → nova-connect](https://stories.tuwa.io/?path=/docs/packages-nova-connect-overview--docs)**.

## 📄 License

Licensed under the **Apache-2.0 License**. See the [LICENSE](https://github.com/TuwaIO/nova-uikit/blob/main/packages/nova-connect/LICENSE) file for details.

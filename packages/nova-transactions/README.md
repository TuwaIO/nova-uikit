# @tuwaio/nova-transactions

[![NPM Version](https://img.shields.io/npm/v/@tuwaio/nova-transactions.svg)](https://www.npmjs.com/package/@tuwaio/nova-transactions)
[![License](https://img.shields.io/npm/l/@tuwaio/nova-transactions.svg)](https://github.com/TuwaIO/nova-uikit/blob/main/packages/nova-transactions/LICENSE)

`@tuwaio/nova-transactions` is the transactions Layer 7 (L7) package of **Nova UI Kit**, the user interface project of TUWA Stage 4 ("User Interface"). Built on **`react`**, **`react-toastify`**, **`framer-motion`** and [`@tuwaio/nova-core`](https://stories.tuwa.io/?path=/docs/packages-nova-core-overview--docs), it renders the transactions of a [Pulsar](https://pulsar.docs.tuwa.io) store: progress toasts, a tracking modal and the transaction history. It keeps no transaction state of its own: the state, the trackers and the wallet actions stay in `@tuwaio/pulsar-core`.

---

## 🏛️ Core Capabilities

- **Provider:** `NovaTransactionsProvider` (`/providers`) takes the Pulsar store values (`transactionsPool`, `initialTx`, `executeTxAction`, `closeTxTrackedModal`) and the Pulsar adapters, and renders, each behind a feature flag that is on by default: a toast for every operation (a transaction still pending when the page opens gets one too), a tracking modal for the latest one, the transaction history modal, and an error toast when `executeTxAction` fails before the transaction reaches the pool.
- **Transaction actions:** the toasts and the tracking modal offer speed-up and cancel for a pending, unconfirmed EVM transaction (`ethereum` tracker) sent with MetaMask by the connected wallet, once the tracker has read its nonce and fees, when the adapter has `speedUpTxAction` and `cancelTxAction`; a refusal of either is shown in the top-center toast of `useNovaTransactionsError`, unless the person rejected it in the wallet, so it needs `features.validationErrorToast` to stay on. The tracking modal offers retry through the adapter's `retryTxAction` while the `initialTx` of the failed submission is in the store, only for what surely did not go through: a revert or a refusal before sending, not a tracker that gave up, which says nothing about the chain, nor a batch of which some calls went through (`mightHaveLanded` on the transaction, written by `@tuwaio/pulsar-core`). Explorer links come from the adapter's `getExplorerTxUrl` and `getExplorerUrl`; a link is hidden when the adapter returns no URL.
- **Confirmed transactions:** a pending transaction with `confirmationStatus: 'confirmed'` (set by the Solana tracker of `@tuwaio/pulsar-solana` 0.10 and later about a second after sending) shows the "Confirmed" status in the badges of the toasts and the history, and a completed "Confirmed" step in the tracking modal, until it is finalized and shown as a success. The label is `statuses.confirmed`.
- **A speed-up is one operation:** Pulsar ends the old record as `Replaced` and tracks a new record under the new hash. One toast carries both; the tracking modal and `TxActionButton` follow the new record and stay busy until it has a result, and open details go on with it; the history shows one row (a custom `History` can use `successorOf` for that), and the new record names the hash it replaced (`Sped up from`), with a link. The status badge tells `Sped up` and `Cancelled` from a plain `Replaced`. A cancel adds no record, so it ends on its own toast and row.
- **A transaction that never ends:** a dropped transaction stays pending until its nonce is spent, which can be never. Pass `removeTxFromPool` of the store to `NovaTransactionsProvider`, and the details of a transaction pending for over 10 minutes offer to stop tracking it; its toast closes with it. An app that shows another pool, such as the one of `createTxInMemoryStore`, must remove the record there too.
- **States that move:** a strip along the top of the toast and of the modal (`StatusEdge` of `@tuwaio/nova-core`) runs a glint in the pending color, fills up as confirmations are counted, and takes the color of the result; the card keeps its own color. The Quasar loader stands for the wait, in the pending color (`--tuwa-pending-*`), and a change of status morphs the texts (`MorphText`). Nothing fills by the clock, as nobody knows when a transaction lands. With `prefers-reduced-motion` nothing moves and the colors just change.
- **Components:** `ToastTransaction`, `TrackingTxModal` (with `TxStatusVisual`, `TxProgressIndicator`, `TxInfoBlock`, `TxErrorBlock`), `TransactionsInfoModal`, `TransactionsHistory`, `TransactionHistoryItem`, `TransactionDetails`, `TransactionKey`, `HashLink`, `TransactionStatusBadge`, `StatusAwareText` and `TxActionButton` can also be rendered on their own. Many of them take a `customization` prop with class name functions and replacement components for their parts. `NovaTransactionsProvider`, the hooks, `TxActionButton` and `HashLink` get breaking changes only in a major version. The toasts, the windows, the history and their parts, such as `TransactionStatusBadge`, are there for an interface of your own: their props and `customization`, also when you set them through the provider, can change in a minor version.
- **Labels:** `defaultLabels` (English) are merged with the `labels` prop of the provider, section by section, so a section you pass whole needs every key of it (new after 0.17: `copy` of `txError`, and `copyHash`, `copyKey`, `copyJson` and `copySlot` of `actions`; gone: `reverted` of `statuses`, `title` of `trackingModal`, and `executionData`, `payload` and `context` of `transactionDetails`); `NovaTransactionsLabelsProvider` and `useLabels` give the labels to custom components. The labels of Ukrainian (`ukrainianLabels`), Simplified Chinese (`chineseLabels`), German (`germanLabels`), Spanish (`spanishLabels`) and Italian (`italianLabels`) come with the package, and `labelsForLocale` of `/i18n` picks the labels of a language (English for the others).

---

## 💾 Installation

The package has three entry points:

| Import path                           | Provides                                                                        |
| ------------------------------------- | ------------------------------------------------------------------------------- |
| `@tuwaio/nova-transactions`           | The components, `defaultLabels` and the label types                             |
| `@tuwaio/nova-transactions/providers` | `NovaTransactionsProvider`, `NovaTransactionsLabelsProvider`, the error context |
| `@tuwaio/nova-transactions/i18n`      | The labels alone: every language, `labelsForLocale` and the label types         |

All of them need the same peer dependencies: `@tuwaio/nova-core` (^1.0.0), `@tuwaio/pulsar-core` (^1.0.0), `@tuwaio/orbit-core` (^1.0.0), `react` (>=19.2.3), `react-toastify` (11.x) and `framer-motion` (12.x from 12.20.5, or 13.x to 15.x), plus the peer dependencies of `@tuwaio/nova-core` and `dayjs` (1.x from 1.11) of `@tuwaio/pulsar-core`:

```bash
pnpm add @tuwaio/nova-transactions @tuwaio/nova-core @tuwaio/pulsar-core @tuwaio/orbit-core react react-toastify framer-motion dayjs @radix-ui/react-dialog @web3icons/react @web3icons/common clsx tailwind-merge
```

Import the stylesheets of `@tuwaio/nova-core` (theme variables) and of this package (the component styles, Tailwind CSS v4 utilities prefixed with `novatx:`):

```css
@import '@tuwaio/nova-core/dist/index.css';
@import '@tuwaio/nova-transactions/dist/index.css';
```

---

## 🚀 Usage

Render the provider once, next to your app, with the values of your Pulsar store. This example follows transactions on EVM, so it also needs `@tuwaio/pulsar-evm`, `@tuwaio/pulsar-react` and their peer dependencies:

```bash
pnpm add @tuwaio/pulsar-evm @tuwaio/pulsar-react @tuwaio/orbit-evm @wagmi/core viem zustand immer
```

```tsx
'use client';

import { NovaTransactionsProvider } from '@tuwaio/nova-transactions/providers';
import { createPulsarStore, type Transaction } from '@tuwaio/pulsar-core';
import { pulsarEvmAdapter } from '@tuwaio/pulsar-evm';
import { createBoundedUseStore, useInitializeTransactionsPool } from '@tuwaio/pulsar-react';
import { createConfig, http, injected } from '@wagmi/core';
import { mainnet } from 'viem/chains';

const appChains = [mainnet] as const;
const wagmiConfig = createConfig({ chains: appChains, connectors: [injected()], transports: { [mainnet.id]: http() } });

export const usePulsarStore = createBoundedUseStore(
  createPulsarStore<Transaction>({ name: 'pulsar-transactions', adapter: pulsarEvmAdapter(wagmiConfig, appChains) }),
);

export function TransactionsUI({ walletAddress }: { walletAddress?: string }) {
  const transactionsPool = usePulsarStore((state) => state.transactionsPool);
  const initialTx = usePulsarStore((state) => state.initialTx);
  const executeTxAction = usePulsarStore((state) => state.executeTxAction);
  const closeTxTrackedModal = usePulsarStore((state) => state.closeTxTrackedModal);
  const removeTxFromPool = usePulsarStore((state) => state.removeTxFromPool);
  const initializeTransactionsPool = usePulsarStore((state) => state.initializeTransactionsPool);
  const getAdapter = usePulsarStore((state) => state.getAdapter);

  useInitializeTransactionsPool({ initializeTransactionsPool });

  return (
    <NovaTransactionsProvider
      adapter={getAdapter()}
      transactionsPool={transactionsPool}
      initialTx={initialTx}
      executeTxAction={executeTxAction}
      closeTxTrackedModal={closeTxTrackedModal}
      removeTxFromPool={removeTxFromPool}
      connectedWalletAddress={walletAddress}
    />
  );
}
```

Start transactions with the store's `executeTxAction`. A full app with Satellite Connect, Nova Connect, SIWX and a Pulsar store synced with a server is in the **[Full-Stack React guide](https://docs.tuwa.io/guides/full-stack-react)**, and every component can be tried in the Storybook sections **Nova Transactions** of [stories.tuwa.io](https://stories.tuwa.io/).

---

## 🎨 Icons

Every part takes the theme of `@tuwaio/nova-core`, paper and ink by default: square, drawn with lines of 1 px, without soft shadows or gradients, its buttons, chips and labels in monospace capitals (see The Look in [`@tuwaio/nova-core`](https://stories.tuwa.io/?path=/docs/packages-nova-core-overview--docs)).

The components draw the pixel icons of [`@tuwaio/nova-icons`](https://stories.tuwa.io/?path=/docs/packages-nova-icons-overview--docs), and the loaders, the marks of a result and the spinner of the tracking modal in the same pixel look; a pixel drawing assembles from its pixels as it appears. `<NovaTransactionsProvider icons={heroicons} />`, with `heroicons` of `@tuwaio/nova-core/heroicons` and `@heroicons/react` installed, brings back the thin lines of Heroicons and the classic look in the toasts and modals the provider renders. Components you render yourself (`TxActionButton`, `TransactionsHistory`, `TransactionStatusBadge`) take the set of a `NovaIconsProvider` around them or around the app (`NovaConnectProvider` wraps its children in one); see Icons in [`@tuwaio/nova-core`](https://stories.tuwa.io/?path=/docs/packages-nova-core-overview--docs).

## 🔊 Sounds

Sounds are off unless you ask for them: `<NovaTransactionsProvider sounds />` plays a transaction that reaches the pool, its success, failure and replacement, an error before it reached the pool, a copy, a dialog opened and closed, and a link to the explorer. `sounds={{ copy: false, volume: 0.3 }}` leaves out a sound and sets the volume. They are synthesized in the browser with the Web Audio API, with no files and no requests, and they play only in a visible tab, after the person has used the page. A pool restored after a page load makes no sound.

## 🗄️ Browser Storage

A toast closed with the cross while its transaction is pending stays closed after a page load, until the transaction changes state: the keys of up to 50 such transactions are kept in `localStorage`, under `nova-transactions:closedToasts`.

---

## 🌐 External Services

The package sends no network requests. Explorer links are built by the Pulsar adapters and opened by the browser only when clicked; the RPC requests of the trackers are made by Pulsar.

---

## 📚 API Reference

Every export, with signatures and types generated from the source, is documented at **[stories.tuwa.io → Packages → nova-transactions](https://stories.tuwa.io/?path=/docs/packages-nova-transactions-overview--docs)**.

## 📄 License

Licensed under the **Apache-2.0 License**. See the [LICENSE](https://github.com/TuwaIO/nova-uikit/blob/main/packages/nova-transactions/LICENSE) file for details.

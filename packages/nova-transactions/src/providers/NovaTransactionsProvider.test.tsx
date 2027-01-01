import { OrbitAdapter } from '@tuwaio/orbit-core';
import { isValidElement, type ReactElement } from 'react';
import { ToastContainer } from 'react-toastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TrackingTxModal } from '../components/TrackingTxModal/TrackingTxModal';
import { defaultLabels } from '../i18n/en';
import { ukrainianLabels } from '../i18n/ua';
import { chineseLabels } from '../i18n/zh';
import { NovaTransactionsErrorContext, VALIDATION_ERROR_CONTAINER_ID } from './NovaTransactionsErrorContext';

const { toastMock } = vi.hoisted(() => ({
  toastMock: Object.assign(vi.fn(), {
    dismiss: vi.fn(),
    isActive: vi.fn<(id: string, containerId?: string) => boolean>(() => false),
    update: vi.fn(),
  }),
}));

vi.mock('react-toastify', async (importActual) => ({
  ...(await importActual<object>()),
  toast: toastMock,
}));

vi.mock('react', async () => ({
  ...(await vi.importActual<object>('react')),
  ...(await import('../testing/hookHarness')).hooks,
}));

// The hooks of nova-core come built, with the React of their own import: the one the provider calls is given here
vi.mock('@tuwaio/nova-core', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMediaQuery: () => false,
}));

const { render, unmount } = await import('../testing/hookHarness');
const { NovaTransactionsProvider } = await import('./NovaTransactionsProvider');

type Props = Parameters<typeof NovaTransactionsProvider>[0];

/** Every element (at any depth of element props) that matches. */
function findElements(node: unknown, match: (element: ReactElement) => boolean, found: ReactElement[] = []) {
  if (Array.isArray(node)) {
    for (const child of node) findElements(child, match, found);
  } else if (isValidElement(node)) {
    if (match(node)) found.push(node);
    for (const value of Object.values(node.props as Record<string, unknown>)) findElements(value, match, found);
  }
  return found;
}

/** The toast containers the provider renders, by their container ids. */
function regions(props: Partial<Props> = {}) {
  const tree = render(
    NovaTransactionsProvider as (props: Props) => unknown,
    {
      transactionsPool: {},
      closeTxTrackedModal: () => undefined,
      executeTxAction: async () => undefined,
      ...props,
    } as Props,
  );
  const containers = findElements(tree, (element) => element.type === ToastContainer).map(
    (element) =>
      element.props as {
        containerId: string;
        'aria-label'?: string;
        closeButton: (props: object) => ReactElement<{ ariaLabel?: string; title?: string }>;
      },
  );
  return {
    count: containers.length,
    /** What the cross of a toast of each container is named. */
    crosses: containers.map(({ closeButton }) => {
      const { ariaLabel, title } = closeButton({}).props;
      return [ariaLabel, title];
    }),
    transactions: containers.find((container) => container.containerId === 'nova-transactions')?.['aria-label'],
    errors: containers.find((container) => container.containerId === VALIDATION_ERROR_CONTAINER_ID)?.['aria-label'],
  };
}

afterEach(unmount);
beforeEach(() => {
  toastMock.mockClear();
  toastMock.dismiss.mockClear();
  toastMock.isActive.mockReset().mockReturnValue(false);
  toastMock.update.mockClear();
});

// The provider renders two toast containers of react-toastify, and each is a region named `Notifications Alt+T` unless
// it is given a name: two regions of a page with one name cannot be told apart by a screen reader (axe:
// `landmark-unique`, reported for `#nova-transactions` on every page of a site with the provider).
describe('the regions of the toasts', () => {
  it('have a name each, from the labels', () => {
    const found = regions();
    expect(found.count).toBe(2);
    expect(found.transactions).toBe(defaultLabels.toast.region);
    expect(found.errors).toBe(defaultLabels.validationError.region);
    expect(found.transactions).not.toBe(found.errors);
  });

  it('are named in the language of the labels, and never by one name', () => {
    for (const labels of [defaultLabels, ukrainianLabels, chineseLabels]) {
      const found = regions({ labels });
      expect(found.transactions).toBe(labels.toast.region);
      expect(found.errors).toBe(labels.validationError.region);
      expect(labels.toast.region).not.toBe(labels.validationError.region);
      // Each names the shortcut that moves the focus to its first toast, as the name of react-toastify does
      expect(labels.toast.region).toMatch(/Alt\+T$/);
      expect(labels.validationError.region).toMatch(/Alt\+T$/);
    }
  });

  it('take a label of an app in place of the default one', () => {
    const found = regions({ labels: { toast: { ...defaultLabels.toast, region: 'Payments' } } });
    expect(found.transactions).toBe('Payments');
    expect(found.errors).toBe(defaultLabels.validationError.region);
  });

  it('let the `aria-label` prop name the region of the transaction toasts', () => {
    expect(regions({ 'aria-label': 'Order updates' }).transactions).toBe('Order updates');
  });

  it('stay apart when one of the two is turned off', () => {
    const onlyErrors = regions({ features: { toasts: false } });
    expect(onlyErrors).toMatchObject({
      count: 1,
      transactions: undefined,
      errors: defaultLabels.validationError.region,
    });
    const onlyTransactions = regions({ features: { validationErrorToast: false } });
    expect(onlyTransactions).toMatchObject({
      count: 1,
      transactions: defaultLabels.toast.region,
      errors: undefined,
    });
  });
});

// The cross of every toast said "Close toast notification", whatever the language of the toast
describe('the cross of a toast', () => {
  it('is named in the language of the labels, and as the app names it', () => {
    for (const labels of [defaultLabels, ukrainianLabels, chineseLabels]) {
      const { crosses } = regions({ labels });
      expect(crosses).toContainEqual([labels.actions.close, labels.actions.close]);
    }
    const { crosses } = regions({
      labels: ukrainianLabels,
      customization: { toastCloseButton: { ariaLabel: 'Hide', title: 'Hide it' } },
    });
    expect(crosses).toContainEqual(['Hide', 'Hide it']);
  });
});

describe('wrappedExecuteTxAction pre-submit error handling', () => {
  function mountProvider(props: Partial<Props> = {}) {
    const tree = render(
      NovaTransactionsProvider as (props: Props) => unknown,
      {
        transactionsPool: {},
        closeTxTrackedModal: () => undefined,
        executeTxAction: async () => undefined,
        ...props,
      } as Props,
    );
    const modal = findElements(tree, (element) => element.type === TrackingTxModal)[0];
    return modal?.props as { executeTxAction: (...args: unknown[]) => Promise<void> };
  }

  it('shows a pre-submit toast when a retry fails before creating a new transaction key', async () => {
    const error = new Error('Validation failed on retry');
    const executeTxAction = vi.fn().mockRejectedValue(error);
    const { executeTxAction: wrapped } = mountProvider({
      initialTx: { lastTxKey: '0xold' } as Props['initialTx'],
      executeTxAction,
    });

    await expect(wrapped()).rejects.toThrow('Validation failed on retry');
    expect(toastMock).toHaveBeenCalledTimes(1);
  });

  // An app that throws one `Error` of its own every time got a single toast for the whole life of the page
  it('shows a toast each time an app throws the same error', async () => {
    vi.useFakeTimers();
    try {
      const error = new Error('Enter an amount');
      const { executeTxAction: wrapped } = mountProvider({ executeTxAction: vi.fn().mockRejectedValue(error) });

      for (const count of [1, 2, 3]) {
        await expect(wrapped()).rejects.toBe(error);
        expect(toastMock).toHaveBeenCalledTimes(count);
        vi.advanceTimersByTime(1000);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not show a pre-submit toast when a new lastTxKey was assigned before throwing', async () => {
    const error = new Error('Post-submit failure');
    let resolveStep!: () => void;
    const executeTxAction = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          resolveStep = () => reject(error);
        }),
    );
    const { executeTxAction: wrapped } = mountProvider({
      initialTx: { lastTxKey: undefined } as Props['initialTx'],
      executeTxAction,
    });

    const pending = wrapped();
    // Simulate store updating lastTxKey while executeTxAction is in flight
    mountProvider({
      initialTx: { lastTxKey: '0xnew' } as Props['initialTx'],
      executeTxAction,
    });
    resolveStep();

    await expect(pending).rejects.toThrow('Post-submit failure');
    expect(toastMock).not.toHaveBeenCalled();
  });

  it('does not crash when null or undefined is thrown pre-submit', async () => {
    const executeNull = vi.fn().mockRejectedValue(null);
    const { executeTxAction: wrappedNull } = mountProvider({
      initialTx: undefined,
      executeTxAction: executeNull,
    });
    await expect(wrappedNull()).rejects.toBeNull();
    expect(toastMock).toHaveBeenCalledTimes(1);

    toastMock.mockClear();
    const executeUndef = vi.fn().mockRejectedValue(undefined);
    const { executeTxAction: wrappedUndef } = mountProvider({
      initialTx: undefined,
      executeTxAction: executeUndef,
    });
    await expect(wrappedUndef()).rejects.toBeUndefined();
    expect(toastMock).toHaveBeenCalledTimes(1);
  });

  it('assigns unique toastIds when two pre-submit errors occur within the same millisecond', async () => {
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    try {
      const executeTxAction = vi
        .fn()
        .mockRejectedValueOnce(new Error('first failure'))
        .mockRejectedValueOnce(new Error('second failure'));
      const { executeTxAction: wrapped } = mountProvider({
        initialTx: undefined,
        executeTxAction,
      });

      await expect(wrapped()).rejects.toThrow('first failure');
      await expect(wrapped()).rejects.toThrow('second failure');

      expect(toastMock).toHaveBeenCalledTimes(2);
      const firstId = (toastMock.mock.calls[0][1] as { toastId: string }).toastId;
      const secondId = (toastMock.mock.calls[1][1] as { toastId: string }).toastId;
      expect(firstId).not.toBe(secondId);
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('shows exactly one pre-submit error toast when a TrackingTxModal retry fails inside NovaTransactionsProvider', async () => {
    const retryError = new Error('Pre-submit validation failed on retry');
    const executeTxAction = vi.fn().mockRejectedValue(retryError);
    const tree = render(
      NovaTransactionsProvider as (props: Props) => unknown,
      {
        adapter: [],
        transactionsPool: {},
        initialTx: { lastTxKey: '0xold' } as Props['initialTx'],
        closeTxTrackedModal: () => undefined,
        executeTxAction,
      } as Props,
    );

    const errorProvider = findElements(tree, (element) => element.type === NovaTransactionsErrorContext.Provider)[0];
    const errorCtx = errorProvider?.props as {
      value: { markPreSubmitErrorTold?: (error: unknown) => boolean };
    };
    const modal = findElements(tree, (element) => element.type === TrackingTxModal)[0];
    const wrapped = (modal?.props as { executeTxAction: (...args: unknown[]) => Promise<void> }).executeTxAction;

    expect(typeof errorCtx?.value?.markPreSubmitErrorTold).toBe('function');

    // Simulate TrackingTxModal retry calling wrappedExecuteTxAction and checking the shared dedupe guard on catch
    try {
      await wrapped();
    } catch (caught) {
      expect(errorCtx.value.markPreSubmitErrorTold!(caught)).toBe(true);
    }

    expect(toastMock).toHaveBeenCalledTimes(1);
  });
});

describe('cross-tab closedToasts sync and wallet-switch toast dismissal', () => {
  const WALLET_A = '0x1111111111111111111111111111111111111111';
  const WALLET_B = '0x2222222222222222222222222222222222222222';
  const txA = {
    txKey: '0xtxA',
    adapter: OrbitAdapter.EVM,
    from: WALLET_A,
    pending: true,
    type: 'TRANSFER',
    chainId: 1,
    connectorType: 'evm:metamask',
    localTimestamp: 1,
  };

  function mountWith(props: Partial<Props>) {
    render(
      NovaTransactionsProvider as (props: Props) => unknown,
      {
        transactionsPool: { '0xtxA': txA } as never,
        closeTxTrackedModal: () => undefined,
        executeTxAction: async () => undefined,
        ...props,
      } as Props,
    );
  }

  it('dismisses wallet A active toasts when switching to wallet B or disconnecting', () => {
    toastMock.isActive.mockImplementation((id: string) => id === '0xtxA');

    mountWith({ connectedWalletAddress: WALLET_A });
    toastMock.dismiss.mockClear();

    // Switch to wallet B -> wallet A's toast must be dismissed
    mountWith({ connectedWalletAddress: WALLET_B });
    expect(toastMock.dismiss).toHaveBeenCalledWith({ id: '0xtxA', containerId: 'nova-transactions' });

    // Disconnect from wallet A directly -> wallet A's toast must be dismissed
    unmount();
    toastMock.dismiss.mockClear();
    mountWith({ connectedWalletAddress: WALLET_A });
    toastMock.dismiss.mockClear();
    mountWith({ connectedWalletAddress: undefined });
    expect(toastMock.dismiss).toHaveBeenCalledWith({ id: '0xtxA', containerId: 'nova-transactions' });
  });

  it('dismisses an active pending toast when another tab updates nova-transactions:closedToasts', () => {
    const listeners = new Map<string, Set<(event: unknown) => void>>();
    const storage = new Map<string, string>();
    vi.stubGlobal('window', {
      addEventListener: (type: string, cb: (event: unknown) => void) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(cb);
      },
      removeEventListener: (type: string, cb: (event: unknown) => void) => {
        listeners.get(type)?.delete(cb);
      },
    });
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });

    try {
      toastMock.isActive.mockImplementation((id: string) => id === '0xtxA');
      mountWith({ connectedWalletAddress: WALLET_A });
      toastMock.dismiss.mockClear();

      storage.set('nova-transactions:closedToasts', JSON.stringify(['0xtxA']));
      listeners.get('storage')?.forEach((cb) => cb({ key: 'nova-transactions:closedToasts' }));

      expect(toastMock.dismiss).toHaveBeenCalledWith({ id: '0xtxA', containerId: 'nova-transactions' });
    } finally {
      unmount();
      vi.unstubAllGlobals();
    }
  });
});

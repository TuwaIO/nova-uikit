import { afterEach, describe, expect, it, vi } from 'vitest';

import { defaultLabels } from '../i18n/en';
import { render, unmount } from '../testing/hookHarness';

vi.mock('react', async (importOriginal) => {
  const { hooks } = await import('../testing/hookHarness');
  return {
    ...(await importOriginal<typeof import('react')>()),
    ...hooks,
    // For the reduced motion of framer-motion in the parts of the button
    useContext: (context: { _currentValue: unknown }) => context._currentValue,
  };
});

const { showPreSubmitErrorToast } = vi.hoisted(() => ({ showPreSubmitErrorToast: vi.fn() }));

vi.mock('../providers/NovaTransactionsLabelsProvider', () => ({ useLabels: () => defaultLabels }));
vi.mock('../providers/NovaTransactionsErrorContext', () => ({
  useNovaTransactionsError: () => ({ showPreSubmitErrorToast }),
}));

import { TxActionButton } from './TxActionButton';

type Button = { props: { type?: string; disabled?: boolean; onClick: () => Promise<void>; children: unknown } };

const press = async (action: () => Promise<void>) => {
  const props = {
    action,
    getLastTxKey: () => undefined,
    transactionsPool: {},
    walletAddress: '0xabc',
    children: 'Send',
  };
  const button = render(TxActionButton as never, props as never) as Button;
  await button.props.onClick();
  return JSON.stringify(render(TxActionButton as never, props as never));
};

describe('TxActionButton', () => {
  afterEach(() => {
    unmount();
    vi.clearAllMocks();
  });

  it('defaults button type to "button" while allowing explicit override', () => {
    const base = {
      action: async () => undefined,
      getLastTxKey: () => undefined,
      transactionsPool: {},
      walletAddress: '0xabc',
      children: 'Send',
    };
    const defaultBtn = render(TxActionButton as never, base as never) as Button;
    expect(defaultBtn.props.type).toBe('button');

    const submitBtn = render(TxActionButton as never, { ...base, type: 'submit' } as never) as Button;
    expect(submitBtn.props.type).toBe('submit');
  });

  it('prevents same-tick double-click from invoking action twice before loading state commits', async () => {
    let resolveAction!: () => void;
    const action = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveAction = resolve;
        }),
    );
    const props = {
      action,
      getLastTxKey: () => undefined,
      transactionsPool: {},
      walletAddress: '0xabc',
      children: 'Send',
    };
    const button = render(TxActionButton as never, props as never) as Button;

    const first = button.props.onClick();
    const second = button.props.onClick();
    expect(action).toHaveBeenCalledTimes(1);

    resolveAction();
    await Promise.all([first, second]);
  });

  it('ignores stale action resolution and rejection after switching wallets A -> B -> A', async () => {
    let rejectStale!: (reason: unknown) => void;
    const staleAction = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectStale = reject;
        }),
    );
    const base = {
      action: staleAction,
      getLastTxKey: () => undefined,
      transactionsPool: {},
      children: 'Send',
    };

    // Click while on wallet A
    const btnA = render(TxActionButton as never, { ...base, walletAddress: '0xAAA' } as never) as Button;
    const stalePromise = btnA.props.onClick();

    // Switch A -> B -> A before wallet A's first action settles
    render(TxActionButton as never, { ...base, walletAddress: '0xBBB' } as never);
    render(TxActionButton as never, { ...base, walletAddress: '0xAAA' } as never);

    // Stale action from before the switch rejects now; must not toast or flip button to failed
    rejectStale(new Error('stale failure'));
    await stalePromise;

    const after = JSON.stringify(render(TxActionButton as never, { ...base, walletAddress: '0xAAA' } as never));
    expect(showPreSubmitErrorToast).not.toHaveBeenCalled();
    expect(after).toContain('Send');
    expect(after).not.toContain(defaultLabels.trackedTxButton.failed);
  });

  it('ignores stale action resolution after switching wallets A -> B -> A', async () => {
    let resolveStale!: () => void;
    let lastKey: string | undefined;
    const staleAction = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveStale = () => {
            lastKey = '0xstale';
            resolve();
          };
        }),
    );
    const pool = {
      '0xstale': {
        txKey: '0xstale',
        localTimestamp: Math.floor(Date.now() / 1000) + 10,
        pending: false,
        status: 'Success',
      },
    };
    const base = {
      action: staleAction,
      getLastTxKey: () => lastKey,
      transactionsPool: pool,
      children: 'Send',
    };

    const btnA = render(TxActionButton as never, { ...base, walletAddress: '0xAAA' } as never) as Button;
    const stalePromise = btnA.props.onClick();

    render(TxActionButton as never, { ...base, walletAddress: '0xBBB' } as never);
    render(TxActionButton as never, { ...base, walletAddress: '0xAAA' } as never);

    resolveStale();
    await stalePromise;

    // A record is followed from the effects of a render: its result is on the button in the render after it
    render(TxActionButton as never, { ...base, walletAddress: '0xAAA' } as never);
    const after = JSON.stringify(render(TxActionButton as never, { ...base, walletAddress: '0xAAA' } as never));
    expect(after).toContain('Send');
    expect(after).not.toContain(defaultLabels.trackedTxButton.succeed);
  });

  it('allows a new click on wallet B while wallet A stale action is still pending', async () => {
    let resolveA!: () => void;
    const actionA = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveA = resolve;
        }),
    );
    const actionB = vi.fn().mockResolvedValue(undefined);
    const base = {
      getLastTxKey: () => undefined,
      transactionsPool: {},
      children: 'Send',
    };

    const btnA = render(
      TxActionButton as never,
      { ...base, action: actionA, walletAddress: '0xAAA' } as never,
    ) as Button;
    const pendingA = btnA.props.onClick();

    // First render on wallet B runs the wallet-reset effect; second render exposes the committed idle button
    render(TxActionButton as never, { ...base, action: actionB, walletAddress: '0xBBB' } as never);
    const btnB = render(
      TxActionButton as never,
      { ...base, action: actionB, walletAddress: '0xBBB' } as never,
    ) as Button;
    await btnB.props.onClick();
    expect(actionB).toHaveBeenCalledTimes(1);

    resolveA();
    await pendingA;
  });

  // A person who pressed reject saw a red Validation Error and a Failed button
  it('goes back to idle, with no toast, when the person rejected in the wallet', async () => {
    const shown = await press(() => Promise.reject(Object.assign(new Error('rejected'), { code: 4001 })));

    expect(showPreSubmitErrorToast).not.toHaveBeenCalled();
    expect(shown).toContain('Send');
  });

  it('still tells any other failure', async () => {
    const error = new Error('insufficient funds');

    const shown = await press(() => Promise.reject(error));

    expect(showPreSubmitErrorToast).toHaveBeenCalledWith(error);
    expect(shown).toContain(defaultLabels.trackedTxButton.failed);
  });
});

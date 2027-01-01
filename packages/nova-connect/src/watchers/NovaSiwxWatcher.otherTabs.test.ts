import { useSiwxSessionStore } from '@tuwaio/siwx-react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SatelliteStoreContext } from '../satellite';
import { provideContext, render, unmount } from '../testing/hookHarness';

/** The `localStorage` of the browser, which all its tabs share: the session store takes it as it is loaded. */
const browser = vi.hoisted(() => {
  const kept = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  };
  const window = {
    localStorage,
    location: new URL('https://app.tuwa.io/'),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  };
  vi.stubGlobal('window', window);
  return { kept, window, signIn: vi.fn() };
});

vi.mock('react', async (importOriginal) => {
  const { hooks } = await import('../testing/hookHarness');
  return { ...(await importOriginal<typeof import('react')>()), ...hooks };
});

vi.mock('@tuwaio/siwx-react', async (importOriginal) => {
  const real = await importOriginal<typeof import('@tuwaio/siwx-react')>();
  const store = real.useSiwxSessionStore;
  return {
    ...real,
    useSiwx: () => ({ signIn: browser.signIn }),
    useSiwxSessionStore: Object.assign(
      (selector: (state: ReturnType<typeof store.getState>) => unknown) => selector(store.getState()),
      store,
    ),
  };
});

const satellite = vi.hoisted(() => ({
  state: {} as { activeConnection?: object; connecting: boolean; isAutoConnectFinished: boolean },
}));
vi.mock('../satellite', () => ({
  SatelliteStoreContext: {},
  useSatelliteConnectStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({ disconnect: vi.fn(), disconnectAll: vi.fn(async () => undefined), ...satellite.state }),
}));

const { NovaSiwxWatcher } = await import('./NovaSiwxWatcher');

const FIRST = '0x1111111111111111111111111111111111111111';
const SECOND = '0x2222222222222222222222222222222222222222';

const tick = () => new Promise((resolve) => setTimeout(resolve));
/** Long enough for every answer of the browser. */
const settle = async () => {
  for (let i = 0; i < 6; i += 1) await tick();
};

/** The shared locks of an origin, as a browser keeps them for all its tabs: nothing is there or gone at once. */
class Locks {
  readonly held: { name: string; mode: string }[] = [];
  asked = 0;
  isBroken = false;

  readonly request = vi.fn(async (name: string, { mode }: { mode: string }, work: () => Promise<unknown>) => {
    if (this.isBroken) throw new DOMException('Denied', 'SecurityError');
    await tick();
    const lock = { name, mode };
    this.held.push(lock);
    try {
      return await work();
    } finally {
      await tick();
      this.held.splice(this.held.indexOf(lock), 1);
    }
  });

  readonly query = vi.fn(async () => {
    this.asked += 1;
    if (this.isBroken) throw new DOMException('Denied', 'SecurityError');
    const held = [...this.held];
    await tick();
    return { held, pending: [] };
  });

  /** The wallet of an account in another tab, until the tab is closed. */
  async inAnotherTab(address: string, chain = 1): Promise<() => void> {
    let close!: () => void;
    const name = await nameOf(address, chain);
    void this.request(name, { mode: 'shared' }, () => new Promise<void>((resolve) => (close = resolve)));
    await tick();
    return close;
  }
}

let locks: Locks;
const destroyer = vi.fn(async () => undefined);
const props = { verifier: vi.fn() as never, destroyer };

const signedInAs = (address: string, chain = 1) =>
  useSiwxSessionStore.setState({
    status: 'authenticated',
    session: {
      address: `eip155:${chain}:${address}`,
      chainId: `eip155:${chain}`,
      domain: 'app.tuwa.io',
      issuedAt: new Date().toISOString(),
    },
    error: null,
  });
const walletOf = (address: string, chainId = 1) => ({
  connectorType: 'evm:metamask',
  address,
  chainId,
  isConnected: true,
  signMessage: vi.fn(),
});
const show = (changes: Partial<typeof satellite.state> = {}, more: object = {}) => {
  Object.assign(satellite.state, changes);
  render(NovaSiwxWatcher, { ...props, ...more });
};
const isSignedIn = () => useSiwxSessionStore.getState().status === 'authenticated';

const RECORD = 'siwx-react:session';
/** Whose session the browser keeps. */
const recordOf = (): string | null => {
  const record = browser.kept.get(RECORD);
  const { state } = JSON.parse(record ?? '{}') as { state?: { session: { address: string } | null } };
  return state?.session?.address ?? null;
};
/** Another tab signs in, or signs out: it writes the record of the browser, and this page hears nothing. */
const elsewhere = (address: string | null, issuedAt = new Date().toISOString()) => {
  if (!address) return void browser.kept.delete(RECORD);
  const session = { address: `eip155:1:${address}`, chainId: 'eip155:1', domain: 'app.tuwa.io', issuedAt };
  browser.kept.set(RECORD, JSON.stringify({ state: { session }, version: 0 }));
};

type Gate = (connection: object, context: { isRestore: boolean }) => Promise<void>;
let gate: Gate;
/** A person connects a wallet in this tab. */
const connect = (address: string) => {
  void gate(walletOf(address), { isRestore: false }).catch(() => undefined);
};

/** The name of the lock of a session: what the watcher itself takes for it. */
async function nameOf(address: string, chain = 1): Promise<string> {
  const { sessionLockName } = await import('../utils/sessionLock');
  return sessionLockName(`eip155:${chain}:${address}`);
}

describe('NovaSiwxWatcher in one of several tabs', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    browser.kept.clear();
    browser.signIn.mockResolvedValue(undefined);
    locks = new Locks();
    vi.stubGlobal('window', browser.window);
    vi.stubGlobal('navigator', { locks });
    // Before a page has restored its session, the store writes nothing
    await useSiwxSessionStore.persist.rehydrate();
    satellite.state = { activeConnection: undefined, connecting: false, isAutoConnectFinished: true };
    provideContext(SatelliteStoreContext as object, {
      getState: () => ({
        ...satellite.state,
        setConnectionGate: (next: Gate) => {
          gate = next;
        },
      }),
    });
    useSiwxSessionStore.setState({ status: 'idle', session: null, error: null });
  });
  afterEach(async () => {
    unmount();
    await settle();
    vi.unstubAllGlobals();
  });

  // A wallet is not remembered by default, so a second tab has none: opening one signed the person out of the first
  it('leaves the session to the tab that has its wallet', async () => {
    await locks.inAnotherTab(FIRST);
    signedInAs(FIRST);
    show();
    await settle();

    expect(isSignedIn()).toBe(true);
    expect(destroyer).not.toHaveBeenCalled();
  });

  // The next person on a shared computer finds nobody signed in
  it('ends the session when every tab with its wallet is closed', async () => {
    const close = await locks.inAnotherTab(FIRST);
    close();
    await settle();
    signedInAs(FIRST);
    show();
    await settle();

    expect(isSignedIn()).toBe(false);
    expect(destroyer).toHaveBeenCalledOnce();
  });

  it('goes by the account, not by its network, and by no other account', async () => {
    await locks.inAnotherTab(FIRST, 8453);
    signedInAs(FIRST, 1);
    show();
    await settle();
    expect(isSignedIn()).toBe(true);

    unmount();
    signedInAs(SECOND);
    show();
    await settle();
    expect(isSignedIn()).toBe(false);
  });

  it('says that it has the wallet for as long as the wallet is connected', async () => {
    signedInAs(FIRST);
    show({ activeConnection: walletOf(FIRST) });
    await settle();
    expect(locks.held).toEqual([{ name: await nameOf(FIRST), mode: 'shared' }]);

    // A render of its own takes no second one
    show();
    await settle();
    expect(locks.held).toHaveLength(1);

    show({ activeConnection: undefined });
    await settle();
    expect(locks.held).toEqual([]);
  });

  // As it was: the wallet of this very tab went, and there is nobody to ask
  it('ends the session at once when its own wallet is disconnected', async () => {
    await locks.inAnotherTab(FIRST);
    signedInAs(FIRST);
    show({ activeConnection: walletOf(FIRST) });
    await settle();

    show({ activeConnection: undefined });
    expect(isSignedIn()).toBe(false);
    expect(destroyer).toHaveBeenCalledOnce();
    expect(locks.asked).toBe(0);
  });

  // Two tabs come back at the same time after a restart of the browser
  it('keeps the session for a tab that is still restoring its wallet, and does not count itself', async () => {
    signedInAs(FIRST);
    show({ isAutoConnectFinished: false });
    await settle();
    expect(locks.held).toHaveLength(1);

    // Nothing to restore here, and no other tab: its own lock of a moment ago keeps nothing
    show({ isAutoConnectFinished: true });
    await settle();
    expect(isSignedIn()).toBe(false);
    expect(destroyer).toHaveBeenCalledOnce();
  });

  describe('when something changes while the browser answers', () => {
    it('keeps the session of a wallet that connected', async () => {
      signedInAs(FIRST);
      show();
      show({ activeConnection: walletOf(FIRST) });
      await settle();

      expect(isSignedIn()).toBe(true);
      expect(destroyer).not.toHaveBeenCalled();
    });

    // The store of the wallets is ahead of the render
    it('keeps it also before the page has drawn that a wallet connects', async () => {
      signedInAs(FIRST);
      show();
      satellite.state.connecting = true;
      await settle();

      expect(isSignedIn()).toBe(true);
    });

    it('keeps it also before the page has drawn the wallet that is there', async () => {
      signedInAs(FIRST);
      show();
      satellite.state.activeConnection = walletOf(FIRST);
      await settle();

      expect(isSignedIn()).toBe(true);
      expect(destroyer).not.toHaveBeenCalled();
    });

    it('keeps the session of another account that signed in', async () => {
      signedInAs(FIRST);
      show();
      signedInAs(SECOND);
      await settle();

      expect(useSiwxSessionStore.getState().session?.address).toBe(`eip155:1:${SECOND}`);
      expect(destroyer).not.toHaveBeenCalled();
    });

    it('ends nothing after the watcher is gone', async () => {
      signedInAs(FIRST);
      show();
      unmount();
      await settle();

      expect(isSignedIn()).toBe(true);
    });
  });

  it('keeps the session for a tab whose lock is on its way', async () => {
    const pending = [{ name: await nameOf(FIRST), mode: 'shared' }];
    locks.query.mockResolvedValueOnce({ held: [], pending } as never);
    signedInAs(FIRST);
    show();
    await settle();

    expect(isSignedIn()).toBe(true);
  });

  // The other tab may be closed meanwhile
  it('says that it has the wallet as soon as the wallet connects', async () => {
    await locks.inAnotherTab(FIRST);
    signedInAs(FIRST);
    show({ connecting: true });
    await settle();

    expect(locks.held).toHaveLength(2);
  });

  // What this page remembers of the session may be long over: no tab hears of a sign-in or a sign-out in another
  describe('once the session changed in another tab', () => {
    let closeFirst: () => void;
    beforeEach(async () => {
      closeFirst = await locks.inAnotherTab(FIRST);
      signedInAs(FIRST);
      show();
      await settle();
      expect(isSignedIn()).toBe(true);
    });

    // The wallet passed with a session the server had closed: it looked connected, and every request was refused
    it('asks the wallet to sign in after a sign-out there', async () => {
      closeFirst();
      elsewhere(null);
      connect(FIRST);
      await settle();

      expect(browser.signIn).toHaveBeenCalledOnce();
    });

    it('asks nothing while the session is still there, or was signed anew', async () => {
      connect(FIRST);
      await settle();
      elsewhere(FIRST, '2030-01-01T00:00:00.000Z');
      connect(FIRST);
      await settle();

      expect(browser.signIn).not.toHaveBeenCalled();
      expect(useSiwxSessionStore.getState().session?.issuedAt).toBe('2030-01-01T00:00:00.000Z');
    });

    // The server answers as the second account by now
    it('asks the wallet of the first account to sign in when another one did there', async () => {
      elsewhere(SECOND);
      connect(FIRST);
      await settle();

      expect(browser.signIn).toHaveBeenCalledOnce();
      expect(recordOf()).toBe(`eip155:1:${SECOND}`);
    });

    // A person opened the connect window here, and closed it again
    it('ends no session of another account', async () => {
      closeFirst();
      await locks.inAnotherTab(SECOND);
      elsewhere(SECOND);
      show({ connecting: true });
      await settle();
      show({ connecting: false });
      await settle();

      expect(recordOf()).toBe(`eip155:1:${SECOND}`);
      expect(useSiwxSessionStore.getState().session?.address).toBe(`eip155:1:${SECOND}`);
      expect(destroyer).not.toHaveBeenCalled();
    });

    // The other tab ended it on the server too, or asks its wallet for a new signature right now
    it('ends nothing on the server that is over in the browser', async () => {
      closeFirst();
      elsewhere(null);
      show({ connecting: true });
      await settle();
      show({ connecting: false });
      await settle();

      expect(isSignedIn()).toBe(false);
      expect(destroyer).not.toHaveBeenCalled();
    });

    // An older `@tuwaio/siwx-react` takes the record away itself while a wallet is asked: that is no sign-out of the other tab
    it('gives the session back after a second wallet that says no, however often the person tries', async () => {
      const answers: ((message: string) => void)[] = [];
      browser.signIn.mockImplementation(({ onError }: { onError: (message: string) => void }) => {
        useSiwxSessionStore.getState().setSigning();
        answers.push(onError);
        return new Promise(() => undefined);
      });
      connect(SECOND);
      await settle();
      connect(SECOND);
      await settle();
      answers[1]('User rejected the request.');
      await settle();

      expect(recordOf()).toBe(`eip155:1:${FIRST}`);
      expect(isSignedIn()).toBe(true);
      expect(destroyer).not.toHaveBeenCalled();
    });

    // Signed out here, the page would let its own wallet go in the middle of connecting another one
    it('leaves the session of a page with a wallet of its own alone', async () => {
      show({ activeConnection: walletOf(FIRST) });
      await settle();
      elsewhere(null);
      connect(SECOND);
      await settle();

      expect(browser.signIn).toHaveBeenCalledOnce();
      expect(useSiwxSessionStore.getState().session?.address).toBe(`eip155:1:${FIRST}`);
    });

    // Without the storage nothing is known of the other tabs
    it('believes what it remembers where the browser keeps nothing', async () => {
      vi.stubGlobal('window', { ...browser.window, localStorage: undefined });
      elsewhere(null);
      connect(FIRST);
      await settle();

      expect(browser.signIn).not.toHaveBeenCalled();
      expect(isSignedIn()).toBe(true);
    });
  });

  // The permission of a wallet is one for the whole site: Satellite gives it back after a rejection, and the wallet tells every
  // tab that no account is connected
  describe('beside a tab that has signed in since this one was opened', () => {
    const extension = { prompts: 0, tabs: new Set<() => void>() };
    let isServerSession = false;
    /** The first tab signs in. It ends its session, on the server too, as soon as its wallet is gone. */
    const signInFirst = async (address = FIRST) => {
      const close = await locks.inAnotherTab(address);
      isServerSession = true;
      elsewhere(address);
      extension.tabs.add(() => {
        isServerSession = false;
        elsewhere(null);
        close();
      });
    };
    /** A person connects the wallet here and says no to every signature. */
    const connectAndCancel = async (address = FIRST) => {
      await gate(walletOf(address), { isRestore: false }).catch(() => extension.tabs.forEach((lose) => lose()));
      await settle();
    };

    beforeEach(() => {
      extension.prompts = 0;
      extension.tabs.clear();
      isServerSession = false;
      browser.signIn.mockImplementation(async ({ onError }: { onError: (message: string) => void }) => {
        const { setSigning, setError } = useSiwxSessionStore.getState();
        setSigning();
        extension.prompts += 1;
        await tick();
        setError('User rejected the request.');
        onError('User rejected the request.');
      });
    });

    it('connects the wallet of that session without a signature, and ends nothing there', async () => {
      show();
      await settle();
      await signInFirst();
      await connectAndCancel();

      expect(extension.prompts).toBe(0);
      expect(isServerSession).toBe(true);
      expect(useSiwxSessionStore.getState()).toMatchObject({
        status: 'authenticated',
        session: { address: `eip155:1:${FIRST}` },
        error: null,
      });
    });

    // The rejection here came first, and says nothing of what the person did there afterwards
    it('does so also after a rejection of its own', async () => {
      show();
      await connectAndCancel();
      expect(extension.prompts).toBe(1);
      expect(useSiwxSessionStore.getState().status).not.toBe('authenticated');

      await signInFirst();
      await connectAndCancel();
      expect(extension.prompts).toBe(1);
      expect(isServerSession).toBe(true);
    });

    // Signed in and out in this tab first
    it('does so also in a tab that has had a wallet before', async () => {
      signedInAs(FIRST);
      show({ activeConnection: walletOf(FIRST) });
      await settle();
      show({ activeConnection: undefined });
      await settle();
      expect(isSignedIn()).toBe(false);

      await signInFirst();
      await connectAndCancel();
      expect(extension.prompts).toBe(0);
      expect(isServerSession).toBe(true);
    });

    // The page has not drawn a moment without a wallet
    it('does so also when the next wallet follows the last at once', async () => {
      signedInAs(FIRST);
      show({ activeConnection: walletOf(FIRST) });
      await settle();
      show({ activeConnection: undefined, connecting: true });
      await signInFirst(SECOND);
      await gate(walletOf(SECOND), { isRestore: false });

      expect(extension.prompts).toBe(0);
      expect(recordOf()).toBe(`eip155:1:${SECOND}`);
    });

    it('still asks the wallet of another account', async () => {
      show();
      await signInFirst(SECOND);
      await connectAndCancel(FIRST);

      expect(extension.prompts).toBe(1);
    });

    // This page follows the session of the first tab while its own wallet is asked, and has to leave it as it was
    it.each([
      ['has had no wallet', false],
      ['has had one', true],
    ])('ends nothing there after a wallet of another account says no in a tab that %s', async (_, hadWallet) => {
      show();
      if (hadWallet) {
        signedInAs(FIRST);
        show({ activeConnection: walletOf(FIRST) });
        await settle();
        show({ activeConnection: undefined });
        await settle();
        destroyer.mockClear();
      }
      await signInFirst(SECOND);
      show({ connecting: true });
      await gate(walletOf(FIRST), { isRestore: false }).catch(() => undefined);
      show({ connecting: false });
      await settle();

      expect(extension.prompts).toBe(1);
      expect(recordOf()).toBe(`eip155:1:${SECOND}`);
      expect(destroyer).not.toHaveBeenCalled();
    });

    it('still asks when that session is over', async () => {
      show();
      await signInFirst();
      const record = JSON.parse(browser.kept.get(RECORD)!) as { state: { session: { expirationTime?: string } } };
      record.state.session.expirationTime = '2020-01-01T00:00:00.000Z';
      browser.kept.set(RECORD, JSON.stringify(record));
      await connectAndCancel();

      expect(extension.prompts).toBe(1);
    });

    // The answer of the wallet that is asked right now must not be overtaken by the session of the other tab
    it('leaves a sign-in alone that is under way here', async () => {
      const { recallSession } = await import('../utils/recallSession');
      for (const status of ['building', 'signing', 'verifying'] as const) {
        useSiwxSessionStore.setState({ status, session: null, error: null });
        elsewhere(FIRST);
        recallSession();
        expect(useSiwxSessionStore.getState().status).toBe(status);
      }
    });

    // Signed out here while the browser was asked about the other tabs, and signed in there at that very moment: the browser
    // had looked for the lock of the first tab before that tab took it
    it('ends no session that began elsewhere while this page was signed out', async () => {
      locks.query.mockImplementationOnce(async () => {
        useSiwxSessionStore.setState({ status: 'idle', session: null, error: null });
        await signInFirst();
        return { held: [], pending: [] };
      });
      signedInAs(FIRST);
      show();
      await settle();

      expect(isServerSession).toBe(true);
      expect(recordOf()).toBe(`eip155:1:${FIRST}`);
      expect(destroyer).not.toHaveBeenCalled();
    });
  });

  // The wallet stays connected here, and this page hears nothing of the other tab
  describe('with a wallet, beside a tab that has signed in as somebody else since', () => {
    const THIRD = '0x3333333333333333333333333333333333333333';
    beforeEach(async () => {
      signedInAs(FIRST);
      show({ activeConnection: walletOf(FIRST) });
      await settle();
    });
    /** The person there, whose tab holds the lock of the session. */
    const signInThere = async (address = SECOND) => {
      const close = await locks.inAnotherTab(address);
      elsewhere(address);
      return close;
    };

    it.each([
      ['by default', {}],
      ['with endSessionOnlyAfterDisconnect', { endSessionOnlyAfterDisconnect: true }],
    ])('ends nothing there when the wallet disconnects here, %s', async (_, more) => {
      show({}, more);
      await signInThere();
      show({ activeConnection: undefined }, more);
      await settle();
      show({}, more);
      await settle();

      expect(destroyer).not.toHaveBeenCalled();
      expect(recordOf()).toBe(`eip155:1:${SECOND}`);
      expect(useSiwxSessionStore.getState().session?.address).toBe(`eip155:1:${SECOND}`);
    });

    // The next person on a shared computer finds nobody signed in
    it('ends that session when its tab is closed already', async () => {
      (await signInThere())();
      await settle();
      show({ activeConnection: undefined });
      await settle();
      show();
      await settle();

      expect(destroyer).toHaveBeenCalledTimes(1);
      expect(recordOf()).toBeNull();
    });

    it('still ends its own session, which the person has signed anew in the other tab', async () => {
      await signInThere(FIRST);
      show({ activeConnection: undefined });
      await settle();

      expect(destroyer).toHaveBeenCalledTimes(1);
      expect(recordOf()).toBeNull();
    });

    // The record is away for other reasons too, and the person who disconnects must not stay signed in on the server
    it('still ends its session when the browser has none', async () => {
      elsewhere(null);
      show({ activeConnection: undefined });
      await settle();

      expect(destroyer).toHaveBeenCalledTimes(1);
      expect(isSignedIn()).toBe(false);
    });

    describe('and the wallet moves to another account', () => {
      const sayNo = () =>
        browser.signIn.mockImplementation(async ({ onError }: { onError: (message: string) => void }) => {
          const { setSigning, setError } = useSiwxSessionStore.getState();
          setSigning();
          await tick();
          setError('User rejected the request.');
          onError('User rejected the request.');
        });

      it('ends nothing there after the person says no to it', async () => {
        sayNo();
        await signInThere();
        show({ activeConnection: walletOf(THIRD) });
        await settle();
        show();
        await settle();
        expect(browser.signIn).toHaveBeenCalledTimes(1);
        // Satellite takes the wallet away that said no
        show({ activeConnection: undefined });
        await settle();
        show();
        await settle();

        expect(destroyer).not.toHaveBeenCalled();
        expect(recordOf()).toBe(`eip155:1:${SECOND}`);
      });

      // The account of the session is the same, so nothing the check waits for has changed
      it('is asked also when the person has signed in there anew as before', async () => {
        await locks.inAnotherTab(FIRST);
        elsewhere(FIRST, '2030-01-01T00:00:00.000Z');
        show({ activeConnection: walletOf(THIRD) });
        await settle();
        show();
        await settle();

        expect(browser.signIn).toHaveBeenCalledTimes(1);
      });

      it('asks nothing when the person has signed in there with that account', async () => {
        await signInThere(THIRD);
        show({ activeConnection: walletOf(THIRD) });
        await settle();
        show();
        await settle();

        expect(browser.signIn).not.toHaveBeenCalled();
        expect(recordOf()).toBe(`eip155:1:${THIRD}`);
      });
    });

    // The app asked for a signature of its own, and the browser still has the session: a second popup would ask for nothing
    it('asks nothing after a no to the app', async () => {
      const { issuedAt } = useSiwxSessionStore.getState().session!;
      useSiwxSessionStore.getState().setError('User rejected the request.');
      elsewhere(FIRST, issuedAt);
      show();
      await settle();
      show();
      await settle();

      expect(browser.signIn).not.toHaveBeenCalled();
      expect(isSignedIn()).toBe(true);
      expect(destroyer).not.toHaveBeenCalled();
    });

    // An app may read the record of the browser itself, as on the `storage` event
    it('leaves the session alone that the app takes over after its own has ended', async () => {
      show({ activeConnection: undefined });
      await settle();
      expect(destroyer).toHaveBeenCalledTimes(1);
      await signInThere();
      await useSiwxSessionStore.persist.rehydrate();
      show();
      await settle();

      expect(destroyer).toHaveBeenCalledTimes(1);
      expect(recordOf()).toBe(`eip155:1:${SECOND}`);
    });
  });

  // The wallet waits for the person, who does something else in another tab first, and says no here then
  describe('while a wallet of this tab is asked for a signature', () => {
    let isAsked = 0;
    const meanwhile = (there: () => void) =>
      browser.signIn.mockImplementation(async ({ onError }: { onError: (message: string) => void }) => {
        const { setSigning, setError } = useSiwxSessionStore.getState();
        isAsked += 1;
        setSigning();
        await tick();
        setError('User rejected the request.');
        there();
        onError('User rejected the request.');
      });
    beforeEach(() => {
      isAsked = 0;
    });
    const connecting = async (address = FIRST) => {
      show({ connecting: true });
      const passed = await gate(walletOf(address), { isRestore: false }).then(
        () => true,
        () => false,
      );
      show({ connecting: false });
      await settle();
      return passed;
    };

    it('leaves the session alone that somebody has signed in there', async () => {
      await locks.inAnotherTab(SECOND);
      meanwhile(() => elsewhere(SECOND));
      show();

      expect(await connecting()).toBe(false);
      show();
      await settle();
      expect(isAsked).toBe(1);
      expect(recordOf()).toBe(`eip155:1:${SECOND}`);
      expect(useSiwxSessionStore.getState().session?.address).toBe(`eip155:1:${SECOND}`);
      expect(destroyer).not.toHaveBeenCalled();
    });

    it('does not write its own session over that one', async () => {
      signedInAs(FIRST);
      show({ activeConnection: walletOf(FIRST) });
      await settle();
      await locks.inAnotherTab(SECOND);
      meanwhile(() => elsewhere(SECOND));
      show({ activeConnection: walletOf(FIRST, 8453) }, { sessionScope: 'chain' });
      await settle();
      show({ activeConnection: undefined }, { sessionScope: 'chain' });
      await settle();
      show();
      await settle();

      expect(isAsked).toBe(1);
      expect(recordOf()).toBe(`eip155:1:${SECOND}`);
      expect(destroyer).not.toHaveBeenCalled();
    });

    // Its no is to a signature that nobody needs any more
    it('connects the wallet when the person has signed in there with its account', async () => {
      const onError = vi.fn();
      await locks.inAnotherTab(FIRST);
      meanwhile(() => elsewhere(FIRST));
      show({}, { onError });

      expect(await connecting()).toBe(true);
      expect(recordOf()).toBe(`eip155:1:${FIRST}`);
      expect(onError).not.toHaveBeenCalled();
      expect(destroyer).not.toHaveBeenCalled();
    });

    // `@tuwaio/siwx-react` 1.0 leaves the record of the browser alone while a wallet is asked: one that goes then has ended
    describe('and the person signs out there', () => {
      const THIRD = '0x3333333333333333333333333333333333333333';
      let refuse: () => void;
      /** Changes the store of this page as siwx-react 1.0 does while a wallet is asked, also where an older one is installed. */
      const besideTheRecord = (change: () => void) => {
        const record = browser.kept.get(RECORD);
        change();
        if (record) browser.kept.set(RECORD, record);
      };
      beforeEach(() => {
        signedInAs(FIRST);
        browser.signIn.mockImplementation(({ onError }: { onError: (message: string) => void }) => {
          isAsked += 1;
          besideTheRecord(() => useSiwxSessionStore.getState().setSigning());
          refuse = () => {
            besideTheRecord(() => useSiwxSessionStore.getState().setError('User rejected the request.'));
            onError('User rejected the request.');
          };
          return new Promise(() => undefined);
        });
      });
      const moveTo = async (address: string | null) => {
        show({ activeConnection: address ? walletOf(address) : undefined });
        await settle();
        show();
        await settle();
      };

      it('does not bring the session back after a no', async () => {
        await moveTo(FIRST);
        await moveTo(THIRD);
        elsewhere(null);
        refuse();
        await settle();

        expect(isAsked).toBe(1);
        expect(recordOf()).toBeNull();
        expect(isSignedIn()).toBe(false);
      });

      it('nor in a tab that has had no wallet', async () => {
        await locks.inAnotherTab(FIRST);
        show();
        await settle();
        const passed = gate(walletOf(SECOND), { isRestore: false }).catch(() => 'refused');
        await settle();
        elsewhere(null);
        refuse();

        expect(await passed).toBe('refused');
        expect(recordOf()).toBeNull();
        expect(isSignedIn()).toBe(false);
      });

      // Its own wallet stays connected, so the page does not look before it asks the second one
      it('nor after a no to a second wallet, when they had signed out before it was asked', async () => {
        await moveTo(FIRST);
        elsewhere(null);
        const passed = gate(walletOf(SECOND), { isRestore: false }).catch(() => 'refused');
        await settle();
        refuse();

        expect(await passed).toBe('refused');
        expect(recordOf()).toBeNull();
        expect(isSignedIn()).toBe(false);
      });

      it('nor when the wallet comes back to its account', async () => {
        await moveTo(FIRST);
        await moveTo(THIRD);
        elsewhere(null);
        await moveTo(FIRST);

        expect(recordOf()).toBeNull();
        expect(isSignedIn()).toBe(false);
      });

      it('leaves the session of somebody else alone when the wallet comes back to its account', async () => {
        await moveTo(FIRST);
        await moveTo(THIRD);
        await locks.inAnotherTab(SECOND);
        elsewhere(SECOND);
        await moveTo(FIRST);

        expect(recordOf()).toBe(`eip155:1:${SECOND}`);
        expect(destroyer).not.toHaveBeenCalled();
      });

      it('leaves the session of somebody else alone when the wallet goes without an answer', async () => {
        await moveTo(FIRST);
        await moveTo(THIRD);
        await locks.inAnotherTab(SECOND);
        elsewhere(SECOND);
        await moveTo(null);

        expect(recordOf()).toBe(`eip155:1:${SECOND}`);
        expect(useSiwxSessionStore.getState()).toMatchObject({ status: 'authenticated' });
        expect(destroyer).not.toHaveBeenCalled();
      });

      // The server may have ended the session with its answer: the record is away because the signature was sent
      it('keeps the session when the site refuses another account', async () => {
        const verifier = vi.fn(async () => null);
        browser.signIn.mockImplementation(
          async (asked: { verifier: (p: object) => unknown; onError: (m: string) => void }) => {
            const { setSigning, setVerifying, setError } = useSiwxSessionStore.getState();
            besideTheRecord(() => setSigning());
            await tick();
            setVerifying();
            await asked.verifier({});
            setError('No session returned.');
            asked.onError('No session returned.');
          },
        );
        show({ activeConnection: walletOf(FIRST) }, { verifier });
        await settle();
        show({ activeConnection: walletOf(THIRD) }, { verifier });
        await settle();

        expect(verifier).toHaveBeenCalledTimes(1);
        expect(recordOf()).toBe(`eip155:1:${FIRST}`);
        expect(isSignedIn()).toBe(true);
      });
    });

    // An older one takes it away itself, which says nothing of the other tabs
    it('keeps its own session with a session store that forgets it while the wallet is asked', async () => {
      signedInAs(FIRST);
      show({ activeConnection: walletOf(FIRST) });
      await settle();
      browser.signIn.mockImplementation(async ({ onError }: { onError: (message: string) => void }) => {
        useSiwxSessionStore.getState().setSigning();
        browser.kept.clear();
        await tick();
        useSiwxSessionStore.getState().setError('User rejected the request.');
        browser.kept.clear();
        onError('User rejected the request.');
      });
      show({ activeConnection: walletOf(SECOND) });
      await settle();

      expect(recordOf()).toBe(`eip155:1:${FIRST}`);
      expect(isSignedIn()).toBe(true);
    });

    it('still ends its own session with its own wallet after a no to another account', async () => {
      const only = { endSessionOnlyAfterDisconnect: true };
      signedInAs(FIRST);
      const { issuedAt } = useSiwxSessionStore.getState().session!;
      show({ activeConnection: walletOf(FIRST) }, only);
      await settle();
      meanwhile(() => elsewhere(FIRST, issuedAt));
      show({ activeConnection: walletOf(SECOND) }, only);
      await settle();
      show({}, only);
      await settle();
      show({ activeConnection: undefined }, only);
      await settle();

      expect(isAsked).toBe(1);
      expect(destroyer).toHaveBeenCalledTimes(1);
      expect(recordOf()).toBeNull();
    });
  });

  // React runs every effect twice in its strict mode
  it('takes one lock when it is mounted twice, and leaves none behind', async () => {
    signedInAs(FIRST);
    satellite.state.activeConnection = walletOf(FIRST);
    const { holdSession } = await import('../utils/sessionLock');
    holdSession(`eip155:1:${FIRST}`)();
    const letGo = holdSession(`eip155:1:${FIRST}`);
    await settle();
    expect(locks.held).toHaveLength(1);

    letGo();
    await settle();
    expect(locks.held).toEqual([]);
  });

  // A page in the back/forward cache must hold no lock, or the browser throws it away
  it('gives the lock back while the page is put away, and takes it again when the page returns', async () => {
    const listeners = new Map<string, (event: { persisted: boolean }) => void>();
    vi.stubGlobal('window', {
      ...browser.window,
      addEventListener: (type: string, listener: () => void) => listeners.set(type, listener),
      removeEventListener: (type: string) => listeners.delete(type),
    });
    signedInAs(FIRST);
    show({ activeConnection: walletOf(FIRST) });
    await settle();

    listeners.get('pagehide')!({ persisted: true });
    await settle();
    expect(locks.held).toEqual([]);

    listeners.get('pageshow')!({ persisted: true });
    await settle();
    expect(locks.held).toHaveLength(1);

    // The first show of a page is no return
    listeners.get('pageshow')!({ persisted: false });
    await settle();
    expect(locks.held).toHaveLength(1);

    unmount();
    await settle();
    expect(locks.held).toEqual([]);
    expect(listeners.size).toBe(0);
  });

  describe('without the locks of the browser', () => {
    it('ends the session at once, as a page on plain http or in an old browser always did', () => {
      vi.stubGlobal('navigator', {});
      signedInAs(FIRST);
      show();

      expect(isSignedIn()).toBe(false);
      expect(destroyer).toHaveBeenCalledOnce();
    });

    it('ends it also when the browser refuses to answer', async () => {
      locks.isBroken = true;
      signedInAs(FIRST);
      show({ isAutoConnectFinished: false });
      await settle();
      show({ isAutoConnectFinished: true });
      await settle();

      expect(isSignedIn()).toBe(false);
      expect(destroyer).toHaveBeenCalledOnce();
    });
  });

  it('asks and takes nothing with `endSessionOnlyAfterDisconnect`', async () => {
    const only = { endSessionOnlyAfterDisconnect: true };
    signedInAs(FIRST);
    show({}, only);
    await settle();
    show({ activeConnection: walletOf(FIRST) }, only);
    await settle();

    expect(isSignedIn()).toBe(true);
    expect(locks.request).not.toHaveBeenCalled();
    expect(locks.asked).toBe(0);
  });
});

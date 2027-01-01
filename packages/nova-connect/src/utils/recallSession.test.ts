import { type SiwxStatus, useSiwxSessionStore } from '@tuwaio/siwx-react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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
  return { kept, window };
});

const { recallSession } = await import('./recallSession');

const sessionOf = (address: string, issuedAt = '2030-01-01T00:00:00.000Z') => ({
  address: `eip155:1:${address}`,
  chainId: 'eip155:1',
  domain: 'app.tuwa.io',
  issuedAt,
});
const FIRST = sessionOf('0x1111111111111111111111111111111111111111');
const SECOND = sessionOf('0x2222222222222222222222222222222222222222');

/** What another tab has written since: the store of this page writes its own record with every change. */
const otherTabHas = (session: object | null) =>
  browser.kept.set('siwx-react:session', JSON.stringify({ state: { session }, version: 0 }));
const state = () => {
  const { status, session, error } = useSiwxSessionStore.getState();
  return { status, session, error };
};

describe('the session of the browser', () => {
  beforeEach(async () => {
    browser.kept.clear();
    // Before a page has restored its session, the store writes nothing
    await useSiwxSessionStore.persist.rehydrate();
    useSiwxSessionStore.setState({ status: 'idle', session: null, error: null });
  });

  it.each<SiwxStatus>(['idle', 'error'])('is that of another tab for a page that is not signed in (%s)', (status) => {
    useSiwxSessionStore.setState({ status, error: status === 'error' ? 'The wallet said no' : null });
    otherTabHas(FIRST);

    expect(recallSession()).toBe(true);
    expect(state()).toEqual({ status: 'authenticated', session: FIRST, error: null });
  });

  it('is none for a page nobody has signed in on, and an error of its own stays', () => {
    const error = 'The wallet said no';
    useSiwxSessionStore.setState({ status: 'error', error });

    expect(recallSession()).toBe(false);
    expect(state()).toEqual({ status: 'error', session: null, error });
  });

  it('is still that of this page after a no to something else', () => {
    useSiwxSessionStore.setState({ status: 'error', session: FIRST, error: 'The wallet said no' });
    otherTabHas(FIRST);

    expect(recallSession()).toBe(true);
    expect(state()).toEqual({ status: 'authenticated', session: FIRST, error: null });
  });

  it.each([
    ['another account', SECOND],
    ['the same account, signed in again', { ...FIRST, issuedAt: '2030-01-02T00:00:00.000Z' }],
  ])('is another one after a sign-in there: %s', (_, session) => {
    useSiwxSessionStore.setState({ status: 'authenticated', session: FIRST });
    otherTabHas(session);

    expect(recallSession()).toBe(true);
    expect(state()).toEqual({ status: 'authenticated', session, error: null });
  });

  it('is over after a sign-out there', () => {
    useSiwxSessionStore.setState({ status: 'authenticated', session: FIRST });
    otherTabHas(null);

    expect(recallSession()).toBe(true);
    expect(state()).toEqual({ status: 'idle', session: null, error: null });
  });

  it('is the one this page knows, and nothing is written', () => {
    useSiwxSessionStore.setState({ status: 'authenticated', session: FIRST });
    const write = vi.spyOn(useSiwxSessionStore, 'setState');

    expect(recallSession()).toBe(false);
    expect(write).not.toHaveBeenCalled();
    write.mockRestore();
  });

  // The page takes the record away itself while it asks, and gives it back when the wallet says no
  it.each<SiwxStatus>(['building', 'signing', 'verifying'])(
    'does not overtake a sign-in of this page (%s)',
    (status) => {
      useSiwxSessionStore.setState({ status, session: FIRST });
      otherTabHas(SECOND);

      expect(recallSession()).toBe(false);
      expect(state()).toMatchObject({ status, session: FIRST });
    },
  );

  it('is what this page remembers where the browser keeps nothing', () => {
    useSiwxSessionStore.setState({ status: 'authenticated', session: FIRST });
    browser.kept.clear();
    vi.stubGlobal('window', { ...browser.window, localStorage: undefined });

    expect(recallSession()).toBe(false);
    expect(state()).toMatchObject({ status: 'authenticated', session: FIRST });
    vi.stubGlobal('window', browser.window);
  });
});

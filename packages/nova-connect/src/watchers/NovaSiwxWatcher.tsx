/**
 * @file Headless SIWX sign-in of NovaConnect: a wallet counts as connected only after it has signed in.
 */

import type { MinimalSatelliteConnection, SatelliteSiwxFieldOptions, UseSiwxSignInOptions } from '@tuwaio/siwx-react';
import {
  getSatelliteSiwxFields,
  isSessionMatchingConnection,
  SIGN_IN_INTERRUPTED,
  useSiwx,
  useSiwxSessionStore,
} from '@tuwaio/siwx-react';
import { useContext, useEffect, useEffectEvent, useRef, useState } from 'react';

import { NovaConnectProviderContext } from '../hooks/useNovaConnect';
import { SatelliteStoreContext, useSatelliteConnectStore } from '../satellite';
import { SignInNotConfirmedError } from '../utils/isSignInNotConfirmed';
import { browserSession, isSameSession, recallSession } from '../utils/recallSession';
import { hasSessionLocks, holdSession, isSessionHeldElsewhere } from '../utils/sessionLock';
import { accountKey, isSessionForAccount } from '../utils/siwxAccount';

/** How long a person who waits for a connection waits for a backend that could not answer, one try after each. */
const SERVICE_RETRIES_WHILE_CONNECTING_MS = [5_000, 15_000];

/** How long a connected wallet waits for a backend that could not answer before the signature is sent again. */
const SERVICE_RETRY_MS = 15_000;

/** A sign-in that stopped as another one started, which then has the session store to itself. */
class SupersededSignInError extends Error {}

/** A sign-in that stopped as the app started one of its own. */
class AppSignInError extends SupersededSignInError {}

/** A sign-in that stopped as the person signed out. */
class SignedOutError extends Error {}

/**
 * Thrown by `getNonce` or `verifier` when your backend could not answer (a 5xx, the network): it says nothing of the wallet
 * or the person. The call is tried again with what the wallet has signed, so the wallet is not asked again. While a wallet
 * connects, after a few tries the connection fails with a Try again, and no session ends. A wallet already connected stays
 * connected and it goes on trying, with `onError` called once however long that lasts. Anything else they throw counts as
 * a failed sign-in.
 */
export class NovaSiwxServiceError extends Error {
  constructor(message?: string) {
    super(message);
    this.name = 'NovaSiwxServiceError';
  }
}

/** Key of a wallet connection: its connector type and address. */
const walletKey = (connectorType: string, address: string) => `${connectorType} ${address}`;

/**
 * What a SIWX session belongs to: `'chain'`, the account on the chain it was signed on, or `'account'`, the account on
 * every chain of its namespace (an EVM address on every EVM chain, a Solana address on every cluster).
 */
export type NovaSiwxSessionScope = 'chain' | 'account';

/**
 * Props of {@link NovaSiwxWatcher} (the `siwx` prop of `NovaConnectProvider`): the sign-in callbacks and the SIWX
 * message fields of `getSatelliteSiwxFields` from `@tuwaio/siwx-react` (`domain`, `uri`, `statement`, and so on).
 */
export interface NovaSiwxWatcherProps extends SatelliteSiwxFieldOptions {
  /** Whether to ask connected wallets to sign in (default: `true`) */
  enabled?: boolean;
  /**
   * What the session belongs to (default: `'chain'`).
   *
   * - `'chain'`: the account on the chain it was signed on. A network or cluster switch asks the wallet to sign in
   *   again, and a rejection disconnects it.
   * - `'account'`: the account on every chain of its namespace. A network or cluster switch of the same account keeps
   *   the session and asks nothing; another account, another wallet or another namespace asks to sign in as with
   *   `'chain'`, and a rejection still disconnects. Use it when your server binds a session to the address only (as
   *   with Nova Payments, whose checkout switches the wallet to the network of the payment); keep `'chain'` when your
   *   server ties permissions to the chain the session was signed on.
   *
   * A wallet that rejects the sign-in does not connect. A connected wallet that moves to an account or network its session
   * does not cover is disconnected if it rejects. When the session belongs to another account (another address or namespace;
   * with `'chain'`, also the same address on another chain), the session is kept, so the wallet of the session stays or
   * Satellite Connect falls back to it without asking it again (a second wallet connected for a payment, say). For the
   * account of the session, or without a session, the session is cleared as well, and `destroyer` called.
   */
  sessionScope?: NovaSiwxSessionScope;
  /**
   * Whether only the disconnect of a wallet clears the session (default: `false`).
   *
   * - `false`: the session is cleared, and `destroyer` called, whenever no wallet is connected after Satellite Connect
   *   has finished reconnecting. A page that has had no wallet first asks the browser (Web Locks) whether another tab has
   *   the wallet of the session, and leaves the session to that tab: such a page has a session and no wallet. Where the
   *   browser has no Web Locks (plain http other than localhost, an old browser), it clears the session.
   * - `true`: the session is cleared, and `destroyer` called, only when no wallet is connected after a wallet that this
   *   page connected or restored has been disconnected. A page that has had no wallet keeps the session: a new tab
   *   whose last connection is in the `sessionStorage` of another tab (a wallet that is not remembered), or whose wallet
   *   Satellite Connect does not restore after a page load. A wallet of another address than the session's that is
   *   disconnected after a rejected sign-in does not count. Use it when the session is shared by the tabs of the app
   *   (`@tuwaio/siwx-react` keeps it in `localStorage`) and your server keeps it until a sign-out. When your app ends
   *   the server session itself (a sign-out, a session guard of its own), clear this session too (`signOut` of
   *   `useNovaSiwx`, or `reset` of `useSiwxSessionStore` from `@tuwaio/siwx-react`): a kept session counts as signed in
   *   for a wallet of its account connected later, which is then not asked to sign in, and `onSuccess` is not called.
   */
  endSessionOnlyAfterDisconnect?: boolean;
  /** Fetches the nonce of the SIWX message from your backend. Throw {@link NovaSiwxServiceError} when it cannot answer. */
  getNonce?: () => Promise<string>;
  /**
   * Verifies the signed message on your backend (required for the sign-in). Throw {@link NovaSiwxServiceError} when it cannot
   * answer: `null`, or any other error, says the signature was refused and disconnects the wallet.
   */
  verifier?: UseSiwxSignInOptions['verifier'];
  /**
   * Optional callback triggered when the wallet disconnects or when `signOut` is called.
   * Useful for hitting a `/logout` endpoint to clear the backend cookie.
   */
  destroyer?: () => Promise<void>;
  /** Optional callback triggered immediately after successful SIWX authentication */
  onSuccess?: UseSiwxSignInOptions['onSuccess'];
  /**
   * Optional callback triggered if SIWX signing or verification fails, with the message of the error. A person who signs
   * out while the wallet is asked to sign interrupts the sign-in: then it is `SIGN_IN_INTERRUPTED` of
   * `@tuwaio/siwx-react`, and there is nothing to tell them.
   */
  onError?: UseSiwxSignInOptions['onError'];
}

/**
 * Signs wallets in with SIWX. `NovaConnectProvider` renders it with its `siwx` prop, so apps do not render it themselves. It
 * renders nothing.
 *
 * - A wallet counts as connected only after it has signed in: this sets the connection gate of the Satellite store
 *   (`setConnectionGate`), so `connect` asks the wallet to sign a SIWX message (`signIn` of `useSiwx` from `@tuwaio/siwx-react`:
 *   a wallet prompt, then `getNonce` and `verifier` requests to your backend) before `activeConnection` holds it, and
 *   `connecting` stays `true` meanwhile. A rejection leaves the store as it was, with the error in `connectionError`, and
 *   calls `onError`. A wallet whose session is valid is asked nothing. Without `verifier` it logs a warning and asks nothing.
 *   When it is your site that did not confirm the sign-in, the connect window says so, and does not send the person to another
 *   wallet.
 * - After a page load nobody is asked anything: Satellite Connect restores the wallet only if the session restored by
 *   `@tuwaio/siwx-react` covers it. Otherwise the page shows Connect, and the signature comes after the click.
 * - A connected wallet that moves to another account (with the default `sessionScope` `'chain'`, also another network) is asked
 *   to sign in, and disconnected if it rejects. With `'account'`, a network switch of the same account asks nothing.
 * - When the session of the connected wallet ends, as with `signOut` of `useNovaSiwx` or `reset` of `useSiwxSessionStore`, every
 *   wallet is disconnected (`disconnectAll`): connected means signed in. None is asked to sign again.
 * - A backend that could not answer ({@link NovaSiwxServiceError}) is no failed sign-in: see there.
 * - Do not also pass the session to the `siwx` prop of `EVMConnectorsWatcher` or `SolanaConnectorsWatcher`: they would
 *   disconnect a wallet on a change of network at once, before it is asked to sign in, and with `sessionScope` `'account'`
 *   on every change of network.
 * - When no wallet is connected, it clears the SIWX session and calls `destroyer`. After a page load it waits until Satellite
 *   Connect has finished reconnecting (`isAutoConnectFinished`), so the session restored by `@tuwaio/siwx-react` is kept. A page
 *   that has had no wallet leaves the session to another tab that has its wallet. With `endSessionOnlyAfterDisconnect`, the
 *   session is cleared only once a wallet that this page connected or restored has been disconnected.
 * - The session is that of the browser, and the person may have signed in or out in another tab since this page looked. So the
 *   page looks again before it asks a wallet to sign in, which is not needed for the account that has signed in there, and
 *   before it clears a session: that of another account is of the other tab, also after a rejection here.
 *
 * @param props - See {@link NovaSiwxWatcherProps}.
 * @returns `null`.
 */
export function NovaSiwxWatcher(props: NovaSiwxWatcherProps) {
  const {
    enabled = true,
    sessionScope = 'chain',
    endSessionOnlyAfterDisconnect = false,
    getNonce,
    verifier,
    destroyer,
    domain,
    uri,
    statement,
    expirationTime,
    expirationSeconds,
    notBefore,
    requestId,
    resources,
    onSuccess,
    onError,
  } = props;
  const activeConnection = useSatelliteConnectStore((s) => s.activeConnection);
  const disconnect = useSatelliteConnectStore((s) => s.disconnect);
  const disconnectAll = useSatelliteConnectStore((s) => s.disconnectAll);
  const isConnecting = useSatelliteConnectStore((s) => s.connecting);
  // `undefined` with `@tuwaio/satellite-core` before 0.6.1, which has no such flag
  const isAutoConnectFinished = useSatelliteConnectStore((s) => s.isAutoConnectFinished);
  const satelliteStore = useContext(SatelliteStoreContext);
  const setIsWaitingForSignature = useContext(NovaConnectProviderContext)?.setIsWaitingForSignature;
  const { signIn } = useSiwx();
  const session = useSiwxSessionStore((s) => s.session);
  const status = useSiwxSessionStore((s) => s.status);
  const resetSession = useSiwxSessionStore((s) => s.reset);

  // Counts the times the connected wallet is to be looked at again with nothing else changed
  const [looks, lookAgain] = useState(0);
  const lastPromptedAddress = useRef<string | null>(null);
  // The latest sign-in, and what stops it: a wallet that never answers must not hold up the next one
  const signInRun = useRef(0);
  const stopSignIn = useRef<((reason: Error) => void) | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Wallets at the connection gate. The session of such a wallet is written before Satellite shows the wallet, and until
  // then it may look as if the active wallet had lost its session
  const walletsAtGate = useRef(0);
  const walletsGoing = useRef(false);
  // The account a sign-in is asking while it runs, and the one that last had a session, to tell a session that ended from
  // a wallet that moved
  const askedAccount = useRef<string | null>(null);
  const signedInAccount = useRef<string | null>(null);
  // Whether the browser keeps its session while that sign-in runs, as `@tuwaio/siwx-react` has it do from 1.0 on until the
  // signature is sent: one that goes meanwhile has ended in another tab
  const isRecordKept = useRef(false);
  // The wallets (connector and address) that this page has had connected or restored: without one, the session may be
  // that of another tab. A wallet not covered by the kept session and never authenticated on this page is left out when
  // disconnected after a rejected sign-in
  const pageWallets = useRef<Set<string>>(new Set());
  // Wallets that have been covered by the current session on this page
  const sessionWallets = useRef<Set<string>>(new Set());
  // That wallet while it is still the active connection: Satellite removes it only after the wallet has disconnected,
  // and the renders before (the session status given back) must not add it to `pageWallets` again
  const rejectedWallet = useRef<string | null>(null);

  // Cancels any active sign-in and clears any pending service-failure retry timer
  const stopActiveSignIn = useEffectEvent((reason: string) => {
    if (retryTimer.current !== null) {
      clearTimeout(retryTimer.current);
      retryTimer.current = null;
    }
    signInRun.current += 1;
    stopSignIn.current?.(new SupersededSignInError(reason));
    stopSignIn.current = null;
    askedAccount.current = null;
    setIsWaitingForSignature?.(false);
  });

  // Callbacks and message fields are read through Effect Events: the `siwx` prop is often a new object on every render,
  // which must not re-run the effects
  const destroySession = useEffectEvent(() => {
    resetSession();
    if (destroyer) {
      destroyer().catch((err) => {
        console.warn('[NovaSiwxWatcher] Failed to execute session destroyer:', err);
      });
    }
  });

  // Another session than the page knew is that of another tab, whatever wallets this page has had
  const leaveToOtherTab = useEffectEvent((known: typeof session) => {
    if (isSameSession(known, useSiwxSessionStore.getState().session)) return;
    pageWallets.current.clear();
    sessionWallets.current.clear();
  });

  // Has this page go by the session the browser has now, and says whether the store has changed
  const followBrowser = useEffectEvent(() => {
    const { session: known } = useSiwxSessionStore.getState();
    if (!recallSession()) return false;
    leaveToOtherTab(known);
    return true;
  });

  // The session there is after a sign-in that came to nothing: the wallet may have been asked for minutes, and the person may
  // have signed in or out in another tab meanwhile
  const sessionSince = useEffectEvent((known: typeof session) => {
    const kept = browserSession();
    return kept || (isRecordKept.current && kept === null) ? kept : known;
  });

  // Puts the store right after such a sign-in
  const giveBack = useEffectEvent((known: typeof session) => {
    const now = sessionSince(known);
    if (now) useSiwxSessionStore.setState({ status: 'authenticated', session: now, error: null });
    else resetSession();
    leaveToOtherTab(known);
  });

  // Whether the session is still there and has nobody here, asked again after the browser has answered: a wallet may have
  // connected, which the store knows before the page has drawn it, or the session changed, here or in another tab
  const isSessionLeft = useEffectEvent((address: string) => {
    const store = satelliteStore?.getState();
    if (store?.connecting || store?.activeConnection) return false;
    // Signed out here meanwhile: a session the browser has by now began in another tab
    if (useSiwxSessionStore.getState().status !== 'authenticated') return false;
    followBrowser();
    return useSiwxSessionStore.getState().session?.address === address;
  });

  // Tells the other tabs that this one has the wallet of the session, or may be about to
  const hasWallet = !!activeConnection?.isConnected || isConnecting || isAutoConnectFinished === false;
  const heldSession =
    hasWallet && !endSessionOnlyAfterDisconnect && status === 'authenticated' ? (session?.address ?? null) : null;
  useEffect(() => (heldSession ? holdSession(heldSession) : undefined), [heldSession]);

  useEffect(() => {
    const activeWallet =
      activeConnection?.isConnected && activeConnection.address
        ? walletKey(activeConnection.connectorType, activeConnection.address)
        : null;
    // Once the rejected wallet is no longer the active connection, connecting it again counts
    if (rejectedWallet.current !== activeWallet) rejectedWallet.current = null;
    if (activeWallet) {
      if (activeWallet !== rejectedWallet.current) pageWallets.current.add(activeWallet);
      return;
    }
    lastPromptedAddress.current = null;
    signedInAccount.current = null;
    // A wallet is on its way: the session it has just signed for is written before the store shows the wallet
    if (isConnecting) return;
    // Cancel any in-flight retry loop for a wallet that has disconnected (never while a connecting wallet is at the gate)
    if (walletsAtGate.current === 0) {
      stopActiveSignIn('The wallet disconnected');
    }
    // After a page load, `@tuwaio/siwx-react` restores the saved session before Satellite reconnects the wallet:
    // keep the session until auto-connect has finished
    if (isAutoConnectFinished === false) return;
    // A page that has had no wallet (a new tab, a wallet that Satellite does not restore) keeps the shared session
    if (endSessionOnlyAfterDisconnect && pageWallets.current.size === 0) return;
    // Nor does one end a session whose wallet another tab has: a wallet that is not remembered is in its own tab only
    if (session && pageWallets.current.size === 0 && hasSessionLocks()) {
      const { address } = session;
      let isStale = false;
      void isSessionHeldElsewhere(address).then((isHeld) => {
        if (isHeld || isStale || !isSessionLeft(address)) return;
        destroySession();
        sessionWallets.current.clear();
      });
      return () => {
        isStale = true;
      };
    }
    if (status === 'authenticated' || session) {
      const kept = browserSession();
      // Somebody else has signed in there since: their session is not of this wallet to end, and this effect runs for it anew
      if (session && kept && accountKey(kept.address) !== accountKey(session.address)) {
        giveBack(session);
        return;
      }
      destroySession();
    }
    // A session that this page finds later is not of these wallets
    pageWallets.current.clear();
    sessionWallets.current.clear();
  }, [
    activeConnection?.isConnected,
    activeConnection?.address,
    activeConnection?.connectorType,
    isConnecting,
    isAutoConnectFinished,
    status,
    session,
    endSessionOnlyAfterDisconnect,
  ]);

  // Reads the active connection of the latest render, after an asynchronous sign-in
  const isActiveConnection = useEffectEvent(
    (connectorType: string, address: string) =>
      activeConnection?.connectorType === connectorType && activeConnection.address === address,
  );

  const fieldsOf = useEffectEvent((connection: MinimalSatelliteConnection) =>
    getSatelliteSiwxFields(connection, {
      domain,
      uri,
      statement,
      expirationTime,
      expirationSeconds,
      notBefore,
      requestId,
      resources,
    }),
  );

  // Whether a session covers the account: the same namespace and address with 'account', and also the same chain with 'chain'
  // (a Solana session signed for `solana:devnet` before the switch to genesis-hash chain IDs still matches)
  const isSessionOf = useEffectEvent(
    (candidate: typeof session, connection: MinimalSatelliteConnection, address: string) =>
      sessionScope === 'account'
        ? isSessionForAccount(candidate, address)
        : isSessionMatchingConnection(candidate, connection),
  );

  /**
   * Asks a wallet to sign in, and stops the sign-in before it, whose wallet may never answer. Resolves when the session is
   * written, and rejects with what stopped it, after the session store has been put right.
   */
  const askToSign = useEffectEvent(
    (
      connection: MinimalSatelliteConnection,
      fields: ReturnType<typeof getSatelliteSiwxFields>,
      signMessage: UseSiwxSignInOptions['signer'],
      isConnectingWallet: boolean,
    ) => {
      if (retryTimer.current !== null) {
        clearTimeout(retryTimer.current);
        retryTimer.current = null;
      }
      signInRun.current += 1;
      const run = signInRun.current;
      const isCurrent = () => run === signInRun.current;
      stopSignIn.current?.(new SupersededSignInError('Another wallet is signing in'));
      setIsWaitingForSignature?.(isConnectingWallet);

      const { status: statusBefore, session: known } = useSiwxSessionStore.getState();
      // A page with a wallet does not look at the browser before it adds a second one: the session may have ended there already
      const sessionBefore = statusBefore === 'authenticated' && browserSession() === null ? null : known;
      // A sign-in that was stopped goes no further: a result of its own would write over the session of the one after it
      const never = () => new Promise<never>(() => undefined);
      const whileCurrent =
        <A extends unknown[], R>(call: (...args: A) => Promise<R> | R) =>
        async (...args: A): Promise<R> => {
          if (!isCurrent()) return never();
          try {
            const result = await call(...args);
            return isCurrent() ? result : never();
          } catch (error) {
            if (!isCurrent()) return never();
            throw error;
          }
        };
      // Whose fault a failure is: the wallet's, unless the site answered with an error, did not answer, or gave no session
      let failing: 'wallet' | 'service' | 'site' = 'wallet';
      let isServiceDownTold = false;
      // The same call again, so that the wallet is not asked for a new signature: a wallet that rejected one of those disconnected
      const throughServiceFailures =
        <A extends unknown[], R>(call: (...args: A) => Promise<R> | R) =>
        async (...args: A): Promise<R> => {
          for (let attempt = 0; ; attempt += 1) {
            try {
              const result = await call(...args);
              failing = 'wallet';
              return result;
            } catch (error) {
              // By name: two copies of this package in an app would not share the class
              const isServiceDown = (error as Error | null)?.name === 'NovaSiwxServiceError';
              failing = isServiceDown ? 'service' : 'site';
              if (!isServiceDown) throw error;
              const wait = isConnectingWallet ? SERVICE_RETRIES_WHILE_CONNECTING_MS[attempt] : SERVICE_RETRY_MS;
              if (wait === undefined) throw error;
              console.warn('[NovaSiwxWatcher] The SIWX backend could not answer, trying again later:', error);
              if (!isConnectingWallet && !isServiceDownTold) {
                isServiceDownTold = true;
                onError?.(error instanceof Error ? error.message : String(error));
              }
              await new Promise<void>((resolve) => {
                retryTimer.current = setTimeout(() => {
                  retryTimer.current = null;
                  resolve();
                }, wait);
              });
              // Gone, or another sign-in started: nothing is sent for a wallet that nobody is asking any more
              if (!isCurrent()) return never();
            }
          }
        };

      const verify = throughServiceFailures(verifier!);

      return new Promise<void>((resolve, reject) => {
        stopSignIn.current = reject;
        signIn({
          signer: whileCurrent(signMessage),
          verifier: whileCurrent(async (payload) => {
            isRecordKept.current = false;
            const signedIn = await verify(payload);
            // What fails from here on fails by this answer: no session, or that of another account
            failing = 'site';
            return signedIn;
          }),
          getNonce: getNonce && whileCurrent(throughServiceFailures(getNonce)),
          fields,
          onSuccess: (signedIn) => {
            resolve();
            // An error of the app says nothing of the signature, which has passed
            try {
              onSuccess?.(signedIn);
            } catch (error) {
              console.warn('[NovaSiwxWatcher] onSuccess failed:', error);
            }
          },
          // In the same tick as the error `signIn` has left in the store: a render in between took the session as ended
          onError: (message) => {
            // The app signed out or started a sign-in of its own meanwhile, and the store holds what that left: the
            // session before, written back, would undo the sign-out
            const isInterrupted = message === SIGN_IN_INTERRUPTED;
            if (isInterrupted && useSiwxSessionStore.getState().status !== 'idle') {
              // That sign-in answers for itself. A connected wallet it leaves without a session is asked again
              if (!isConnectingWallet) lastPromptedAddress.current = null;
              reject(new AppSignInError(message));
              return;
            }
            // After a sign-out there is nothing left to put right
            if (!isInterrupted) {
              const now = sessionSince(sessionBefore);
              const isCovered = !!now && isSessionOf(now, connection, fields.address);
              const isNew = !isSameSession(now, sessionBefore);
              // Without its signature this wallet has no session, unless it was the service that did not answer
              if (isCovered && !isNew && failing !== 'service') destroySession();
              else giveBack(sessionBefore);
              // The person has signed in there with the account of this wallet: no signature is needed any more
              if (isCovered && isNew) {
                resolve();
                return;
              }
            }
            console.warn('[NovaSiwxWatcher] SIWX authentication rejected or failed:', message);
            onError?.(message);
            if (isInterrupted) reject(new SignedOutError(message));
            else reject(failing === 'wallet' ? new Error(message) : new SignInNotConfirmedError(message));
          },
        }).catch(reject);
        // The sign-in has begun
        isRecordKept.current = !!browserSession();
      }).finally(() => {
        if (!isCurrent()) return;
        stopSignIn.current = null;
        setIsWaitingForSignature?.(false);
      });
    },
  );

  // What a wallet has to pass before Satellite shows it as connected
  const authorizeConnection = useEffectEvent(
    async (
      connection: {
        address: string;
        chainId: string | number;
        isConnected?: boolean;
        signMessage?: UseSiwxSignInOptions['signer'];
      },
      { isRestore }: { isRestore: boolean },
    ) => {
      if (!verifier) {
        console.warn('[NovaSiwxWatcher] Verifier not provided, skipping SIWX auto-authentication.');
        return;
      }
      const signMessage = connection.signMessage;
      const minimalConnection: MinimalSatelliteConnection = {
        address: String(connection.address),
        chainId: connection.chainId,
        signMessage: signMessage as MinimalSatelliteConnection['signMessage'],
        isConnected: connection.isConnected,
      };
      const fields = fieldsOf(minimalConnection);
      // A page without a wallet goes by the browser: the person may have signed in or out in another tab since
      if (!satelliteStore?.getState().activeConnection) followBrowser();
      const current = useSiwxSessionStore.getState();
      if (current.status === 'authenticated' && isSessionOf(current.session, minimalConnection, fields.address)) return;
      // Nobody asked for this wallet on a page load: a popup nobody expects is the last thing it should open
      if (isRestore) throw new Error('No session for this wallet');
      if (!signMessage) throw new Error('This wallet cannot sign a message.');

      walletsAtGate.current += 1;
      try {
        await askToSign(minimalConnection, fields, signMessage, true);
      } finally {
        // On the next task: Satellite shows the wallet in the microtasks after the gate, and the render before that is covered
        setTimeout(() => {
          walletsAtGate.current -= 1;
        });
      }
    },
  );

  useEffect(() => {
    const store = satelliteStore?.getState();
    if (!enabled || !store) return;
    store.setConnectionGate((connection, context) =>
      authorizeConnection(connection as Parameters<typeof authorizeConnection>[0], context),
    );
    return () => store.setConnectionGate(undefined);
  }, [enabled, satelliteStore]);

  // Nothing answers into a watcher that is disabled or gone, and nothing stays waiting for it: Satellite would stay `connecting`
  useEffect(() => {
    if (!enabled) return;
    return () => stopActiveSignIn('The sign-in was stopped');
  }, [enabled, setIsWaitingForSignature]);

  // The session ended, as with a sign-out: connected means signed in. All of the wallets: with one disconnected, the next
  // would take over and be asked to sign in right after the person has signed out
  const letWalletsGo = useEffectEvent(() => {
    signedInAccount.current = null;
    walletsGoing.current = true;
    void disconnectAll().finally(() => {
      walletsGoing.current = false;
    });
  });

  // A wallet that is already connected: it moved to an account or a network its session does not cover, or its session ended
  const checkActiveConnection = useEffectEvent(() => {
    if (!activeConnection?.isConnected || !activeConnection.address) return;

    try {
      const minimalConnection: MinimalSatelliteConnection = {
        address: String(activeConnection.address),
        chainId: activeConnection.chainId,
        signMessage: activeConnection.signMessage as MinimalSatelliteConnection['signMessage'],
        isConnected: activeConnection.isConnected,
      };
      const fields = fieldsOf(minimalConnection);
      const promptKey = sessionScope === 'account' ? accountKey(fields.address) : fields.address;

      const isCovered = isSessionOf(session, minimalConnection, fields.address);
      if (isCovered && status === 'authenticated') {
        sessionWallets.current.add(walletKey(activeConnection.connectorType, activeConnection.address));
        signedInAccount.current = promptKey;
        // A wallet that was asked before (and disconnected after a rejection) is asked again when it connects again
        lastPromptedAddress.current = null;
        return;
      }
      // The wallet came back to the account of its session during a prompt for another one, which has nothing left to ask
      if (isCovered && askedAccount.current !== null && askedAccount.current !== promptKey) {
        // Clear any pending service-failure retry timer and stop handle so the superseded attempt cannot fire later.
        stopActiveSignIn('The wallet came back to its session');
        lastPromptedAddress.current = null;
        giveBack(session);
        return;
      }

      const { connectorType, address } = activeConnection;

      if (status === 'idle' && !session && signedInAccount.current === promptKey) {
        letWalletsGo();
        return;
      }
      // They go one by one, and what the wallet library reports of those left comes back here with no session
      if (walletsGoing.current) return;

      // Another wallet passed the gate, and Satellite is about to show it
      if (walletsAtGate.current > 0) return;
      // Already being asked, or asked in this session lifecycle: no second prompt, and no loop after a rejection
      if (askedAccount.current === promptKey || lastPromptedAddress.current === promptKey) return;
      // Before the key: a verifier that comes later still asks this wallet
      if (!verifier) {
        console.warn('[NovaSiwxWatcher] Verifier not provided, skipping SIWX auto-authentication.');
        return;
      }
      // The person may have signed in there with this account, or as somebody else, whose session a rejection here must leave as
      // it is
      if (followBrowser()) {
        lookAgain((count) => count + 1);
        return;
      }
      lastPromptedAddress.current = promptKey;

      if (!activeConnection.signMessage) {
        onError?.('This wallet cannot sign a message.');
        disconnect(connectorType);
        return;
      }

      const sessionBefore = session;
      let isLeftToApp = false;
      askedAccount.current = promptKey;
      askToSign(minimalConnection, fields, activeConnection.signMessage, false)
        .catch((error: unknown) => {
          isLeftToApp = error instanceof AppSignInError;
          if (error instanceof SupersededSignInError) return;
          if (error instanceof SignedOutError) {
            letWalletsGo();
            return;
          }
          // Only while it is still the active one: the person may have switched the account or the wallet during the prompt
          if (!isActiveConnection(connectorType, address)) return;
          // A wallet not covered by the kept session (different account, or different chain under 'chain' scope)
          // that never held the session on this page must not count as a session disconnect under
          // `endSessionOnlyAfterDisconnect`
          const rejected = walletKey(connectorType, address);
          if (
            sessionBefore &&
            !isSessionOf(sessionBefore, minimalConnection, fields.address) &&
            !sessionWallets.current.has(rejected)
          ) {
            pageWallets.current.delete(rejected);
            rejectedWallet.current = rejected;
          }
          disconnect(connectorType);
        })
        .finally(() => {
          if (askedAccount.current === promptKey) askedAccount.current = null;
          // The sign-in of the app may have failed before this wallet answered, and nothing changes any more that would
          // have the wallet looked at
          if (isLeftToApp) lookAgain((count) => count + 1);
        });
    } catch (err) {
      console.warn('[NovaSiwxWatcher] Failed to build SIWX fields:', err);
    }
  });

  useEffect(() => {
    if (!enabled || !activeConnection?.isConnected || !activeConnection?.address || !activeConnection?.chainId) {
      return;
    }
    // A prompt at a time: a wallet that moved while another one connects is looked at after it
    if (isConnecting) return;
    // A sign-in that is not this one's, as with `signIn` of `useNovaSiwx`, answers for itself. This one's goes on to the
    // check: the wallet may have moved again during the prompt
    const isSigningIn = status === 'building' || status === 'signing' || status === 'verifying';
    if (isSigningIn && askedAccount.current === null) return;

    checkActiveConnection();
  }, [
    activeConnection?.isConnected,
    activeConnection?.address,
    activeConnection?.chainId,
    activeConnection?.signMessage,
    activeConnection?.connectorType,
    enabled,
    isConnecting,
    status,
    session?.address,
    Boolean(verifier),
    looks,
  ]);

  return null;
}

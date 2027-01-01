import { isValidElement, type ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { defaultLabels } from '../../i18n/en';
import { render, unmount } from '../../testing/hookHarness';

vi.mock('react', async (importOriginal) => {
  const { hooks } = await import('../../testing/hookHarness');
  return { ...(await importOriginal<typeof import('react')>()), ...hooks };
});

vi.mock('../../hooks/useNovaConnectLabels', () => ({ useNovaConnectLabels: () => defaultLabels }));

const store = {
  activeConnection: undefined as { isConnected: boolean } | undefined,
  connectionError: undefined,
  resetConnectionError: vi.fn(),
  setConnectionError: vi.fn(),
  getAdapter: (() => undefined) as () => unknown,
};

vi.mock('../../satellite', () => ({
  useSatelliteConnectStore: (selector: (state: typeof store) => unknown) => selector(store),
}));

import { OrbitAdapter } from '@tuwaio/orbit-core';

import { ImpersonateForm, type ImpersonateFormProps } from './ImpersonatedForm';

type Element = ReactElement<Record<string, unknown> & { children?: unknown }>;

/** The first element in the tree with an `onChange` prop: the input. */
const findInput = (node: unknown): Element | undefined => {
  if (!isValidElement(node)) return undefined;
  const element = node as Element;
  if (element.props.onChange) return element;
  return ([] as unknown[]).concat(element.props.children).flat().map(findInput).find(Boolean);
};

const ADDRESS = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';
const SOLANA_ADDRESS = 'So11111111111111111111111111111111111111112';
const SOLANA_OVERFLOW = 'z'.repeat(44);

/** Walks the element tree and returns all valid React elements. */
const collectElements = (node: unknown): Element[] => {
  if (!isValidElement(node)) return [];
  const element = node as Element;
  const children = ([] as unknown[]).concat(element.props.children).flat();
  return [element, ...children.flatMap(collectElements)];
};

describe('ImpersonateForm', () => {
  afterEach(() => {
    unmount();
    vi.useRealTimers();
    store.getAdapter = () => undefined;
    store.activeConnection = undefined;
    store.setConnectionError.mockClear();
    store.resetConnectionError.mockClear();
  });

  it('validates the first change of the field, or Connect stays disabled after an address set in one go', async () => {
    vi.useFakeTimers();
    const setImpersonatedAddress = vi.fn();
    const props = { impersonatedAddress: '', setImpersonatedAddress } as ImpersonateFormProps;
    const component = (ImpersonateForm as unknown as { render: (p: ImpersonateFormProps) => unknown }).render;

    const input = findInput(render(component, props));
    (input?.props.onChange as (event: unknown) => void)({ target: { value: ADDRESS } });
    await vi.advanceTimersByTimeAsync(600);

    expect(setImpersonatedAddress).toHaveBeenCalledWith(ADDRESS);
  });

  describe('Solana view-only impersonation', () => {
    const component = (ImpersonateForm as unknown as { render: (p: ImpersonateFormProps) => unknown }).render;

    it('accepts a valid 32-byte Base58 Solana address', async () => {
      vi.useFakeTimers();
      const setImpersonatedAddress = vi.fn();
      const props = {
        impersonatedAddress: '',
        setImpersonatedAddress,
        selectedAdapter: OrbitAdapter.SOLANA,
      } as ImpersonateFormProps;

      const input = findInput(render(component, props));
      (input?.props.onChange as (event: unknown) => void)({ target: { value: SOLANA_ADDRESS } });
      await vi.advanceTimersByTimeAsync(600);

      expect(setImpersonatedAddress).toHaveBeenLastCalledWith(SOLANA_ADDRESS);
      expect(store.setConnectionError).not.toHaveBeenCalled();
    });

    it('rejects EVM 0x addresses and non-32-byte Base58 strings on Solana', async () => {
      vi.useFakeTimers();
      const setImpersonatedAddress = vi.fn();
      const props = {
        impersonatedAddress: '',
        setImpersonatedAddress,
        selectedAdapter: OrbitAdapter.SOLANA,
      } as ImpersonateFormProps;

      const input = findInput(render(component, props));
      (input?.props.onChange as (event: unknown) => void)({ target: { value: ADDRESS } });
      await vi.advanceTimersByTimeAsync(600);

      expect(setImpersonatedAddress).not.toHaveBeenCalledWith(ADDRESS);
      expect(store.setConnectionError).toHaveBeenCalledWith(
        expect.objectContaining({ message: defaultLabels.impersonateAddressNotCorrect }),
      );

      store.setConnectionError.mockClear();
      (findInput(render(component, props))?.props.onChange as (event: unknown) => void)({
        target: { value: SOLANA_OVERFLOW },
      });
      await vi.advanceTimersByTimeAsync(600);

      expect(setImpersonatedAddress).not.toHaveBeenCalledWith(SOLANA_OVERFLOW);
      expect(store.setConnectionError).toHaveBeenCalledWith(
        expect.objectContaining({ message: defaultLabels.impersonateAddressNotCorrect }),
      );
    });

    it('rejects Solana Base58 addresses when impersonating on EVM', async () => {
      vi.useFakeTimers();
      const setImpersonatedAddress = vi.fn();
      const props = {
        impersonatedAddress: '',
        setImpersonatedAddress,
        selectedAdapter: OrbitAdapter.EVM,
      } as ImpersonateFormProps;

      const input = findInput(render(component, props));
      (input?.props.onChange as (event: unknown) => void)({ target: { value: SOLANA_ADDRESS } });
      await vi.advanceTimersByTimeAsync(600);

      expect(setImpersonatedAddress).not.toHaveBeenCalledWith(SOLANA_ADDRESS);
      expect(store.setConnectionError).toHaveBeenCalledWith(
        expect.objectContaining({ message: defaultLabels.impersonateAddressNotCorrect }),
      );
    });

    it('shows the view-only notice and links it via aria-describedby on Solana, with a Solana placeholder', () => {
      const tree = render(component, {
        impersonatedAddress: '',
        setImpersonatedAddress: vi.fn(),
        selectedAdapter: OrbitAdapter.SOLANA,
      });

      const all = collectElements(tree);
      const notice = all.find((el) => el.props.role === 'note');
      const input = findInput(tree);

      expect(notice).toBeDefined();
      expect(notice?.props.children).toBe(defaultLabels.solanaImpersonateReadOnlyNotice);
      expect(input?.props['aria-describedby']).toContain(String(notice?.props.id));
      expect(input?.props.placeholder).toBe(defaultLabels.solanaAddressPlaceholder);
      expect(input?.props.placeholder).not.toContain('0x');
    });

    it('does not show the Solana view-only notice on EVM', () => {
      const tree = render(component, {
        impersonatedAddress: '',
        setImpersonatedAddress: vi.fn(),
        selectedAdapter: OrbitAdapter.EVM,
      });

      const all = collectElements(tree);
      expect(all.find((el) => el.props.role === 'note')).toBeUndefined();
      expect(findInput(tree)?.props.placeholder).toBe(defaultLabels.walletAddressPlaceholder);
    });

    it('rejects .eth names on Solana, rejects .sol names on EVM, and validates resolved SNS addresses', async () => {
      vi.useFakeTimers();
      const getAddress = vi.fn(async (name: string) => (name === 'good.sol' ? SOLANA_ADDRESS : ADDRESS));
      store.getAdapter = () => ({ getAddress, getName: vi.fn() });

      const setSolana = vi.fn();
      const solanaProps = {
        impersonatedAddress: '',
        setImpersonatedAddress: setSolana,
        selectedAdapter: OrbitAdapter.SOLANA,
      } as ImpersonateFormProps;

      // .eth name rejected on Solana without calling getAddress
      (findInput(render(component, solanaProps))?.props.onChange as (event: unknown) => void)({
        target: { value: 'alice.eth' },
      });
      await vi.advanceTimersByTimeAsync(600);
      expect(getAddress).not.toHaveBeenCalled();
      expect(store.setConnectionError).toHaveBeenCalledWith(
        expect.objectContaining({ message: defaultLabels.impersonateAddressNotCorrect }),
      );

      // .sol name resolving to EVM address rejected on Solana
      store.setConnectionError.mockClear();
      (findInput(render(component, solanaProps))?.props.onChange as (event: unknown) => void)({
        target: { value: 'bad.sol' },
      });
      await vi.advanceTimersByTimeAsync(600);
      expect(setSolana).not.toHaveBeenCalledWith(ADDRESS);
      expect(store.setConnectionError).toHaveBeenCalledWith(
        expect.objectContaining({ message: defaultLabels.impersonateAddressNotCorrect }),
      );

      // .sol name resolving to valid Solana address accepted
      store.setConnectionError.mockClear();
      (findInput(render(component, solanaProps))?.props.onChange as (event: unknown) => void)({
        target: { value: 'good.sol' },
      });
      await vi.advanceTimersByTimeAsync(600);
      expect(setSolana).toHaveBeenLastCalledWith(SOLANA_ADDRESS);
      expect(store.setConnectionError).not.toHaveBeenCalled();

      // .sol name rejected on EVM
      unmount();
      getAddress.mockClear();
      store.setConnectionError.mockClear();
      const evmProps = {
        impersonatedAddress: '',
        setImpersonatedAddress: vi.fn(),
        selectedAdapter: OrbitAdapter.EVM,
      } as ImpersonateFormProps;
      (findInput(render(component, evmProps))?.props.onChange as (event: unknown) => void)({
        target: { value: 'good.sol' },
      });
      await vi.advanceTimersByTimeAsync(600);
      expect(getAddress).not.toHaveBeenCalled();
      expect(store.setConnectionError).toHaveBeenCalledWith(
        expect.objectContaining({ message: defaultLabels.impersonateAddressNotCorrect }),
      );
    });
  });

  describe('with names', () => {
    const OTHER = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8';
    const component = (ImpersonateForm as unknown as { render: (p: ImpersonateFormProps) => unknown }).render;
    const type = (props: ImpersonateFormProps, value: string) =>
      (findInput(render(component, props))?.props.onChange as (event: unknown) => void)({ target: { value } });

    afterEach(() => {
      store.getAdapter = () => undefined;
      store.activeConnection = undefined;
      store.setConnectionError.mockClear();
    });

    // `a.eth` answered after `b.eth`: the field said b.eth, and Connect impersonated the address of a.eth
    it('takes the name in the field, not the one that answered last', async () => {
      vi.useFakeTimers();
      let answerFirst: (address: string) => void = () => undefined;
      const getAddress = vi.fn((name: string) =>
        name === 'a.eth' ? new Promise<string>((resolve) => (answerFirst = resolve)) : Promise.resolve(OTHER),
      );
      store.getAdapter = () => ({ getAddress, getName: vi.fn() });
      const setImpersonatedAddress = vi.fn();
      const props = {
        impersonatedAddress: '',
        setImpersonatedAddress,
        selectedAdapter: OrbitAdapter.EVM,
      } as ImpersonateFormProps;

      type(props, 'a.eth');
      await vi.advanceTimersByTimeAsync(600);
      type(props, 'b.eth');
      await vi.advanceTimersByTimeAsync(600);
      answerFirst(ADDRESS);
      await vi.advanceTimersByTimeAsync(0);

      expect(setImpersonatedAddress).toHaveBeenLastCalledWith(OTHER);
    });

    // While the new name was looked up, Connect impersonated the address of the old one
    it('forgets the resolved address as soon as the text changes', () => {
      vi.useFakeTimers();
      const setImpersonatedAddress = vi.fn();
      const props = { impersonatedAddress: ADDRESS, setImpersonatedAddress } as ImpersonateFormProps;

      type(props, 'typo.eth');

      expect(setImpersonatedAddress).toHaveBeenLastCalledWith('');
    });

    // The name passed, and Connect then did nothing and said nothing
    it('tells that a wallet is connected for a name as well', async () => {
      vi.useFakeTimers();
      store.activeConnection = { isConnected: true };
      store.getAdapter = () => ({ getAddress: vi.fn(), getName: vi.fn() });
      const props = {
        impersonatedAddress: '',
        setImpersonatedAddress: vi.fn(),
        selectedAdapter: OrbitAdapter.EVM,
      } as ImpersonateFormProps;

      type(props, 'a.eth');
      await vi.advanceTimersByTimeAsync(600);

      expect(store.setConnectionError).toHaveBeenCalledWith(
        expect.objectContaining({ message: defaultLabels.impersonateAddressConnected }),
      );
    });

    it('clears resolvedAddress and impersonatedAddress immediately on paste before async validation completes', async () => {
      vi.useFakeTimers();
      const getAddress = vi.fn(() => new Promise<string>(() => undefined));
      store.getAdapter = () => ({ getAddress, getName: vi.fn() });
      const setImpersonatedAddress = vi.fn();
      const props = {
        impersonatedAddress: ADDRESS,
        setImpersonatedAddress,
        selectedAdapter: OrbitAdapter.EVM,
      } as ImpersonateFormProps;

      const input = findInput(render(component, props));
      const preventDefault = vi.fn();
      (input?.props.onPaste as (event: unknown) => void)({
        preventDefault,
        clipboardData: { getData: () => 'newname.eth' },
      });

      expect(preventDefault).toHaveBeenCalledTimes(1);
      expect(setImpersonatedAddress).toHaveBeenCalledWith('');
    });

    it('keeps isResolving true when an earlier superseded domain lookup finishes while a newer lookup is pending', async () => {
      vi.useFakeTimers();
      let finishFirst!: (address: string) => void;
      let finishSecond!: (address: string) => void;
      const getAddress = vi.fn((name: string) =>
        name === 'first.eth'
          ? new Promise<string>((resolve) => {
              finishFirst = resolve;
            })
          : new Promise<string>((resolve) => {
              finishSecond = resolve;
            }),
      );
      store.getAdapter = () => ({ getAddress, getName: vi.fn() });
      const props = {
        impersonatedAddress: '',
        setImpersonatedAddress: vi.fn(),
        selectedAdapter: OrbitAdapter.EVM,
      } as ImpersonateFormProps;

      // Start first.eth lookup
      type(props, 'first.eth');
      await vi.advanceTimersByTimeAsync(600);

      // Supersede with second.eth lookup
      type(props, 'second.eth');
      await vi.advanceTimersByTimeAsync(600);

      // First lookup settles while second is still pending -> isResolving must stay true
      finishFirst(ADDRESS);
      await vi.advanceTimersByTimeAsync(0);
      const whileSecondPending = collectElements(render(component, props)).find((el) => 'isResolving' in el.props);
      expect(whileSecondPending?.props.isResolving).toBe(true);

      // Second lookup settles -> isResolving clears to false
      finishSecond(OTHER);
      await vi.advanceTimersByTimeAsync(0);
      const afterSecondSettled = collectElements(render(component, props)).find((el) => 'isResolving' in el.props);
      expect(afterSecondSettled?.props.isResolving).toBe(false);
    });
  });
});

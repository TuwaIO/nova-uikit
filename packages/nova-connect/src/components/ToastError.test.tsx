import type { TuwaErrorState } from '@tuwaio/orbit-core';
import { isValidElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { defaultLabels } from '../i18n/en';

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useMemo: (fn: () => unknown) => fn(),
  useCallback: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  useState: <T,>(initial: T | (() => T)) => [typeof initial === 'function' ? (initial as () => T)() : initial, vi.fn()],
}));
vi.mock('../hooks/useNovaConnectLabels', () => ({ useNovaConnectLabels: () => defaultLabels }));
vi.mock('@tuwaio/nova-core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tuwaio/nova-core')>()),
  useCopyToClipboard: () => ({ isCopied: false, copy: vi.fn() }),
}));

import { ToastError } from './ToastError';

const renderToastError = (props: Parameters<typeof ToastError>[0]) =>
  (ToastError as unknown as { render: (p: typeof props, ref: null) => ReactNode }).render(props, null);

describe('ToastError', () => {
  it('renders without crashing when rawError.raw is undefined', () => {
    const error = { message: 'Something failed', raw: undefined } as unknown as TuwaErrorState;
    const node = renderToastError({ title: 'Error', rawError: error });
    expect(isValidElement(node)).toBe(true);
  });

  it('renders without crashing when rawError.raw contains BigInt or circular references', () => {
    const circular: Record<string, unknown> = { value: 123n };
    circular.self = circular;
    const error = { message: 'EVM failed', raw: circular } as unknown as TuwaErrorState;
    const node = renderToastError({ title: 'Error', rawError: error });
    expect(isValidElement(node)).toBe(true);
  });
});

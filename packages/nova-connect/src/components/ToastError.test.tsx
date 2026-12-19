import type { TuwaErrorState } from '@tuwaio/orbit-core';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { defaultLabels } from '../i18n/en';

const { copyMock, useIdMock } = vi.hoisted(() => ({
  copyMock: vi.fn<() => Promise<{ copied: boolean; error?: unknown }>>(),
  useIdMock: vi.fn(() => ':r-toast:'),
}));

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useId: useIdMock,
  useMemo: (fn: () => unknown) => fn(),
  useCallback: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  useState: <T,>(initial: T | (() => T)) => [typeof initial === 'function' ? (initial as () => T)() : initial, vi.fn()],
}));
vi.mock('../hooks/useNovaConnectLabels', () => ({ useNovaConnectLabels: () => defaultLabels }));
vi.mock('@tuwaio/nova-core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tuwaio/nova-core')>()),
  useCopyToClipboard: () => ({ isCopied: false, copy: copyMock }),
}));

import { ToastError } from './ToastError';

const renderToastError = (props: Parameters<typeof ToastError>[0]) =>
  (ToastError as unknown as { render: (p: typeof props, ref: null) => ReactElement }).render(props, null);

function findElement(node: unknown, match: (el: ReactElement) => boolean): ReactElement | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElement(child, match);
      if (found) return found;
    }
    return undefined;
  }
  if (!isValidElement(node)) return undefined;
  if (match(node)) return node;
  for (const value of Object.values(node.props as Record<string, unknown>)) {
    const found = findElement(value, match);
    if (found) return found;
  }
  return undefined;
}

describe('ToastError', () => {
  beforeEach(() => {
    copyMock.mockReset().mockResolvedValue({ copied: true });
    useIdMock.mockClear();
  });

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

  it('passes result.copied from copy() to onCopyComplete when clipboard fails or succeeds', async () => {
    const onCopyComplete = vi.fn();
    copyMock.mockResolvedValueOnce({ copied: false, error: new Error('clipboard denied') });

    const node = renderToastError({ title: 'Error', rawError: 'raw text', onCopyComplete });
    const button = findElement(node, (el) => el.type === 'button')!;
    const fakeEvent = { stopPropagation: vi.fn(), preventDefault: vi.fn() };
    await (button.props as { onClick: (e: unknown) => Promise<void> }).onClick(fakeEvent);

    expect(onCopyComplete).toHaveBeenCalledWith(false);

    onCopyComplete.mockClear();
    copyMock.mockResolvedValueOnce({ copied: true });
    await (button.props as { onClick: (e: unknown) => Promise<void> }).onClick(fakeEvent);
    expect(onCopyComplete).toHaveBeenCalledWith(true);
  });

  it('uses useId() for title/description IDs and omits non-standard role="text"', () => {
    const node = renderToastError({ title: 'Error', rawError: 'details' });
    expect(useIdMock).toHaveBeenCalled();
    expect(node.props).toMatchObject({
      'aria-labelledby': 'error-title-:r-toast:',
      'aria-describedby': 'error-description-:r-toast:',
    });

    const descEl = findElement(node, (el) => 'descriptionId' in (el.props as Record<string, unknown>))!;
    const renderedDesc = (descEl.type as (p: Record<string, unknown>) => ReactNode)(
      descEl.props as Record<string, unknown>,
    ) as ReactElement;
    expect(renderedDesc.type).toBe('p');
    expect((renderedDesc.props as Record<string, unknown>).role).toBeUndefined();
  });
});

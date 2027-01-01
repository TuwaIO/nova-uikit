import { describe, expect, it } from 'vitest';

import { safeJsonStringify } from './safeJsonStringify';

describe('safeJsonStringify', () => {
  it('returns empty string for undefined and non-JSON primitives', () => {
    expect(safeJsonStringify(undefined)).toBe('');
    expect(safeJsonStringify(undefined, 2)).toBe('');
    expect(safeJsonStringify(() => {})).toBe('');
  });

  it('serializes BigInt values as decimal strings', () => {
    expect(safeJsonStringify({ value: 42n, nested: [1n, 2n] })).toBe('{"value":"42","nested":["1","2"]}');
  });

  it('replaces circular references with a placeholder', () => {
    const obj: Record<string, unknown> = { name: 'root' };
    obj.self = obj;
    expect(safeJsonStringify(obj)).toBe('{"name":"root","self":"[Circular]"}');
  });

  it('writes an object out each time it is met, and as circular only inside itself', () => {
    const token: Record<string, unknown> = { symbol: 'USDC', chain: { id: 1 } };
    token.self = token;
    const written = { symbol: 'USDC', chain: { id: 1 }, self: '[Circular]' };

    expect(JSON.parse(safeJsonStringify({ from: token, to: token, both: [token, token] }))).toEqual({
      from: written,
      to: written,
      both: [written, written],
    });
  });

  it('only names a large object met again, and ends for one whose parts all lead to each other', () => {
    const abi = Array.from({ length: 60 }, (_, index) => ({ type: 'function', name: `method${index}` }));
    expect(JSON.parse(safeJsonStringify({ abi, cause: { abi } }))).toEqual({ abi, cause: { abi: '[Repeated]' } });

    const parts = Array.from({ length: 24 }, (_, index) => ({ index }) as Record<string, unknown>);
    for (const part of parts) part.others = [...parts];
    expect(safeJsonStringify(parts).length).toBeLessThan(20_000);
  });

  it('returns empty string when a getter throws', () => {
    const throwing = {
      get boom(): string {
        throw new Error('getter failed');
      },
    };
    expect(safeJsonStringify(throwing)).toBe('');
  });

  it('preserves formatting when space is provided', () => {
    expect(safeJsonStringify({ a: 1 }, 2)).toBe('{\n  "a": 1\n}');
  });
});

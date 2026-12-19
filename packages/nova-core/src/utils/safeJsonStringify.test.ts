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

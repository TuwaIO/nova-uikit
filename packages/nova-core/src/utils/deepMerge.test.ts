import { describe, expect, it } from 'vitest';

import { deepMerge } from './deepMerge';

describe('deepMerge utility', () => {
  it('merges shallow objects without mutating target', () => {
    const target = { a: 1, b: 2 };
    const source = { b: 99, c: 3 };
    const result = deepMerge(target, source);

    expect(result).toEqual({ a: 1, b: 99, c: 3 });
    expect(target).toEqual({ a: 1, b: 2 });
  });

  it('recursively merges nested objects', () => {
    const target = {
      user: {
        name: 'Alice',
        settings: { theme: 'dark', notifications: true },
      },
    };
    const source = {
      user: {
        settings: { theme: 'light' },
      },
    };

    const result = deepMerge(target, source as unknown as Partial<typeof target>);
    expect(result).toEqual({
      user: {
        name: 'Alice',
        settings: { theme: 'light', notifications: true },
      },
    });
  });

  it('overwrites primitive values with source values', () => {
    const target = { count: 10, label: 'old' };
    const source = { count: 20, label: 'new' };
    const result = deepMerge(target, source);

    expect(result).toEqual({ count: 20, label: 'new' });
  });

  it('replaces arrays rather than merging them', () => {
    const target = { items: [1, 2, 3] };
    const source = { items: [4, 5] };
    const result = deepMerge(target, source);

    expect(result).toEqual({ items: [4, 5] });
  });

  // `{ title: maybeTitle }` erased the default label, which then rendered as nothing
  it('keeps the value of the target for an explicit undefined', () => {
    expect(
      deepMerge({ title: 'Default', nested: { a: 1 } }, { title: undefined, nested: { a: undefined } } as never),
    ).toEqual({
      title: 'Default',
      nested: { a: 1 },
    });
  });

  it('ignores __proto__, constructor, and prototype keys to prevent prototype pollution', () => {
    const target = { safe: 0, nested: { ok: 1 } };
    const untrusted = JSON.parse(
      '{"__proto__":{"polluted":true},"constructor":{"prototype":{"ctorPolluted":true}},"prototype":{"protoPolluted":true},"safe":1,"nested":{"__proto__":{"nestedPolluted":true},"ok":2}}',
    );

    const result = deepMerge(target, untrusted);

    expect(result).toEqual({ safe: 1, nested: { ok: 2 } });
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
    expect(Object.getPrototypeOf(result.nested)).toBe(Object.prototype);
    expect(Object.hasOwn(result, 'constructor')).toBe(false);
    expect(Object.hasOwn(result, 'prototype')).toBe(false);
    expect('polluted' in result).toBe(false);
    expect('nestedPolluted' in result.nested).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(({} as Record<string, unknown>).ctorPolluted).toBeUndefined();
    expect(({} as Record<string, unknown>).protoPolluted).toBeUndefined();
  });
});

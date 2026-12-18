/**
 * @file Safe JSON serialization helper that tolerates `BigInt`, circular references, and throwing getters.
 */

/**
 * Serializes a value to JSON without throwing on `BigInt` values, circular references,
 * or throwing getters / `toJSON` implementations.
 *
 * `undefined` and other values for which `JSON.stringify` returns `undefined` (or throws)
 * return an empty string so callers can safely trim or render the result.
 *
 * @param value - The value to serialize.
 * @param space - Optional indentation passed to `JSON.stringify`.
 * @returns The serialized JSON string, or `''` when the value cannot be serialized or yields `undefined`.
 */
export function safeJsonStringify(value: unknown, space?: string | number): string {
  const seen = new WeakSet<object>();
  try {
    const result = JSON.stringify(
      value,
      (_key, current: unknown) => {
        if (typeof current === 'bigint') return current.toString();
        if (typeof current === 'object' && current !== null) {
          if (seen.has(current)) return '[Circular]';
          seen.add(current);
        }
        return current;
      },
      space,
    );
    return result ?? '';
  } catch {
    return '';
  }
}

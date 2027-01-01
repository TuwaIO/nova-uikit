/**
 * @file Safe JSON serialization helper that tolerates `BigInt`, circular references, and throwing getters.
 */

/** The most objects one may hold, itself included, to be written again where it is met again. */
const MAX_REPEATED_OBJECTS = 50;

/** How many objects a value holds, itself included and each as often as it is met, counted up to `limit`. */
function countObjects(value: unknown, limit: number, around: object[] = []): number {
  if (value === null || typeof value !== 'object' || around.includes(value)) return 0;
  let count = 1;
  for (const inner of Object.values(value)) {
    if (count > limit) break;
    count += countObjects(inner, limit - count, [...around, value]);
  }
  return count;
}

/**
 * Serializes a value to JSON without throwing on `BigInt` values, circular references,
 * or throwing getters / `toJSON` implementations.
 *
 * An object is `[Circular]` inside itself only. Met again elsewhere, a small one is written again, and a large one, such
 * as the ABI in an error of viem and in its cause, is `[Repeated]`.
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
  /** The objects around the current one, outermost first. */
  const around: object[] = [];
  try {
    const result = JSON.stringify(
      value,
      function (this: unknown, _key, current: unknown) {
        if (typeof current === 'bigint') return current.toString();
        if (typeof current !== 'object' || current === null) return current;
        // `this` is what holds the current one: the objects entered after it have ended
        while (around.length > 0 && around[around.length - 1] !== this) around.pop();
        if (around.includes(current)) return '[Circular]';
        if (seen.has(current) && countObjects(current, MAX_REPEATED_OBJECTS) > MAX_REPEATED_OBJECTS) {
          return '[Repeated]';
        }
        seen.add(current);
        around.push(current);
        return current;
      },
      space,
    );
    return result ?? '';
  } catch {
    return '';
  }
}

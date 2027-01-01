/**
 * @file Helper for validating URLs against an explicit HTTP(S) scheme allowlist.
 */

/** Options for {@link safeHttpUrl}. */
export interface SafeHttpUrlOptions {
  /**
   * When `true`, also accepts single-slash same-origin root-relative paths
   * (starting with `/`, not `//` or `/\`, and containing no ASCII control characters).
   */
  allowRelativePath?: boolean;
}

function hasAsciiControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/**
 * Validates that a URL string uses an explicit `http:` or `https:` scheme.
 *
 * Rejects empty, malformed, relative, protocol-relative, and non-HTTP(S) URLs
 * (such as `javascript:`, `data:`, `blob:`, `vbscript:`, and `file:`) so
 * links and `window.open` calls cannot trigger unsafe navigation. When
 * `options.allowRelativePath` is `true`, safe single-slash root-relative paths
 * (such as `/terms`) are also accepted.
 *
 * @param url - Candidate URL string to validate.
 * @param options - Optional validation settings.
 * @returns The validated URL string (canonicalized for `http:`/`https:`, trimmed for allowed relative paths), or `undefined` otherwise.
 */
export function safeHttpUrl(url: string | null | undefined, options?: SafeHttpUrlOptions): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;

  // Reject protocol-relative (`//`), backslash-prefixed (`/\`), and control-character paths so callers cannot navigate off-origin.
  if (
    options?.allowRelativePath &&
    trimmed.startsWith('/') &&
    !trimmed.startsWith('//') &&
    !trimmed.startsWith('/\\') &&
    !hasAsciiControlChar(trimmed)
  ) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    // Only allow explicit http/https schemes to block scriptable or local-resource navigation.
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : undefined;
  } catch {
    return undefined;
  }
}

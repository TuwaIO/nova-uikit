/**
 * @file Helper for validating external URLs against an explicit HTTP(S) scheme allowlist.
 */

/**
 * Validates that a URL string uses an explicit `http:` or `https:` scheme.
 *
 * Rejects empty, malformed, relative, protocol-relative, and non-HTTP(S) URLs
 * (such as `javascript:`, `data:`, `blob:`, `vbscript:`, and `file:`) so
 * external links and `window.open` calls cannot trigger unsafe navigation.
 *
 * @param url - Candidate URL string to validate.
 * @returns The canonicalized URL string when its scheme is `http:` or `https:`, or `undefined` otherwise.
 */
export function safeHttpUrl(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    // Only allow explicit http/https schemes to block scriptable or local-resource navigation.
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : undefined;
  } catch {
    return undefined;
  }
}

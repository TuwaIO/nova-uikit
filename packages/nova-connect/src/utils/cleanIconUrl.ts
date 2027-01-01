/**
 * Validates and trims a wallet icon or avatar URL. Allows only `https://`, `http://`, `data:image/`, and single-slash
 * root-relative paths (`/` without `//` or `/\`), rejecting protocol-relative URLs, non-image `data:` payloads,
 * control characters, and executable schemes.
 *
 * @internal
 */
export function toCleanIconUrl(url: string | null | undefined): string | null {
  const trimmed = url?.trim();
  // Reject control characters (CR/LF/NUL) before inspecting schemes or paths.
  // eslint-disable-next-line no-control-regex
  if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) return null;

  if (trimmed.startsWith('/')) {
    // Reject protocol-relative `//host` and backslash-prefixed `/\host` URLs.
    return trimmed.startsWith('//') || trimmed.startsWith('/\\') ? null : trimmed;
  }

  if (/^data:image\//i.test(trimmed)) {
    return trimmed;
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? trimmed : null;
    } catch {
      return null;
    }
  }

  return null;
}

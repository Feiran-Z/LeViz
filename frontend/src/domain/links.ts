const SAFE_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

/** Only absolute, non-script link protocols may be stored or rendered. */
export function isSafeLinkHref(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    return SAFE_PROTOCOLS.has(new URL(trimmed).protocol);
  } catch {
    return false;
  }
}

export function safeLinkHref(value: unknown): string | null {
  return isSafeLinkHref(value) ? value.trim() : null;
}

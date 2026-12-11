function errorName(error: unknown): string {
  if (typeof error !== 'object' || error === null || !('name' in error)) return '';
  const name = (error as { name?: unknown }).name;
  return typeof name === 'string' ? name : '';
}

function errorMessage(error: unknown): string {
  if (typeof error !== 'object' || error === null || !('message' in error)) return '';
  const message = (error as { message?: unknown }).message;
  return typeof message === 'string' ? message : '';
}

/**
 * Storage exceptions are DOMExceptions whose messages are not actionable for a
 * teacher. Map the two recoverable classes; keep everything else verbatim.
 */
export function describeStorageError(error: unknown): string {
  const name = errorName(error);
  const message = errorMessage(error);

  if (name === 'QuotaExceededError' || /quota/i.test(message)) {
    return 'This browser is out of storage. Download a backup, then delete old lessons.';
  }
  if (name === 'InvalidStateError' || name === 'AbortError') {
    return 'The local database was closed or upgraded. Reload the page.';
  }
  return message || 'Save failed.';
}

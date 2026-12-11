type Flush = () => void;

const flushes = new Set<Flush>();

/**
 * Registers an editor's synchronous flush. The returned unregister runs one
 * microtask later so a parent cleanup that runs before the child's cleanup can
 * still flush it, regardless of React's cleanup order.
 */
export function registerFlush(flush: Flush): () => void {
  flushes.add(flush);
  let registered = true;

  return () => {
    if (!registered) return;
    registered = false;
    queueMicrotask(() => {
      flushes.delete(flush);
    });
  };
}

/** Run every registered editor's flush; one failure must not block the rest. */
export function flushEditors(): void {
  for (const flush of [...flushes]) {
    try {
      flush();
    } catch {
      // A broken editor still leaves the others and the save path usable.
    }
  }
}

import type { DraftStorage } from './recoveryDraft';

/** Test-only in-memory Storage for recovery-draft tests (node has none). */
export interface MemoryStorage extends DraftStorage {
  dump(): Map<string, string>;
}

export function memoryStorage(): MemoryStorage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    key(index) {
      return [...values.keys()][index] ?? null;
    },
    getItem(key) {
      return values.get(key) ?? null;
    },
    setItem(key, value) {
      values.set(key, value);
    },
    removeItem(key) {
      values.delete(key);
    },
    dump() {
      return values;
    },
  };
}

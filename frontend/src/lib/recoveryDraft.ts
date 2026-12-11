import { serializeLesson } from '../domain/serialize';
import type { Lesson } from '../domain/types';

export interface RecoveryDraft {
  version: 1;
  lessonId: string;
  title: string;
  savedAt: string;
  /** JSON file text from `serializeLesson`; localStorage stores strings. */
  documentJson: string;
}

export type DraftStorage = Pick<
  Storage,
  'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'
>;

const KEY_PREFIX = 'leviz:recovery:v1:';
const MAX_DRAFTS = 5;

const listeners = new Set<() => void>();

/** Injected for tests; browsers use localStorage, private modes may throw. */
function defaultStorage(): DraftStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function draftKeys(storage: DraftStorage): string[] {
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key && key.startsWith(KEY_PREFIX)) keys.push(key);
  }
  return keys;
}

function parseDraft(value: string | null): RecoveryDraft | null {
  if (!value) return null;
  try {
    const raw = JSON.parse(value) as Partial<RecoveryDraft> | null;
    if (
      !raw ||
      raw.version !== 1 ||
      typeof raw.lessonId !== 'string' ||
      typeof raw.title !== 'string' ||
      typeof raw.savedAt !== 'string' ||
      typeof raw.documentJson !== 'string'
    ) {
      return null;
    }
    return {
      version: 1,
      lessonId: raw.lessonId,
      title: raw.title,
      savedAt: raw.savedAt,
      documentJson: raw.documentJson,
    };
  } catch {
    return null;
  }
}

function notify(): void {
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch {
      // A broken banner must not block the draft write.
    }
  }
}

function prune(storage: DraftStorage): void {
  const drafts = draftKeys(storage)
    .map((key) => parseDraft(storage.getItem(key)))
    .filter((draft): draft is RecoveryDraft => draft !== null)
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt));

  for (const draft of drafts.slice(MAX_DRAFTS)) {
    storage.removeItem(KEY_PREFIX + draft.lessonId);
  }
}

/** Best effort: if storage fails, the existing download-copy path remains. */
export function stashRecoveryDraft(
  lesson: Lesson | null,
  storage = defaultStorage(),
  now = new Date(),
): void {
  if (!lesson || !storage) return;
  try {
    const draft: RecoveryDraft = {
      version: 1,
      lessonId: lesson.id,
      title: lesson.title,
      savedAt: now.toISOString(),
      documentJson: serializeLesson(lesson),
    };
    storage.setItem(KEY_PREFIX + lesson.id, JSON.stringify(draft));
    prune(storage);
    notify();
  } catch {
    // Quota or private mode: no draft, but never block closing.
  }
}

export function readRecoveryDraft(
  lessonId: string,
  storage = defaultStorage(),
): RecoveryDraft | null {
  if (!storage) return null;
  try {
    return parseDraft(storage.getItem(KEY_PREFIX + lessonId));
  } catch {
    return null;
  }
}

export function listRecoveryDrafts(storage = defaultStorage()): RecoveryDraft[] {
  if (!storage) return [];
  try {
    return draftKeys(storage)
      .map((key) => parseDraft(storage.getItem(key)))
      .filter((draft): draft is RecoveryDraft => draft !== null)
      .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  } catch {
    return [];
  }
}

export function clearRecoveryDraft(lessonId: string, storage = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(KEY_PREFIX + lessonId);
    notify();
  } catch {
    // Best effort.
  }
}

/** Lets the lesson list refresh its banner after a close wrote a draft. */
export function subscribeRecoveryDrafts(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

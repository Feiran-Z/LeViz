import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLesson } from '../domain/lesson';
import { parseLesson } from '../domain/serialize';
import type { Lesson } from '../domain/types';
import { registerFlush } from '../lib/flushRegistry';
import { memoryStorage } from '../lib/memoryStorage.test-utils';
import { readRecoveryDraft, stashRecoveryDraft } from '../lib/recoveryDraft';
import { setLessonRepository } from '../repositories';
import { LessonConflictError } from '../repositories/errors';
import type { LessonRepository } from '../repositories/types';
import { closeLesson, openLesson, prepareForReload } from './lessonSession';
import { lessonWrites, useLessonStore } from './lessonStore';
import { useRosterStore } from './rosterStore';

let saveCount = 0;

const repository: LessonRepository = {
  listLessons: async () => [],
  getLesson: async () => null,
  saveLesson: async (lesson) => {
    saveCount += 1;
    return lesson;
  },
  deleteLesson: async () => {},
};

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

beforeEach(() => {
  saveCount = 0;
  setLessonRepository(repository);
  useRosterStore.getState().load([]);
  useLessonStore.getState().hydrate(createLesson('Teach close'), 'ready');
});

afterEach(async () => {
  await lessonWrites.idle();
  vi.unstubAllGlobals();
});

describe('openLesson', () => {
  it('turns a corrupt stored lesson into a load error', async () => {
    const corrupt = {
      ...createLesson('Corrupt'),
      segments: [{ id: 'broken' }],
    } as unknown as Lesson;
    setLessonRepository({ ...repository, getLesson: async () => corrupt });

    await openLesson(corrupt.id);

    expect(useLessonStore.getState().status).toBe('error');
    expect(useLessonStore.getState().saveError).toMatch(/damaged/);
  });

  it('waits for a pending save before loading the next lesson', async () => {
    const gate = deferred();
    const events: string[] = [];
    let getCalls = 0;
    setLessonRepository({
      ...repository,
      saveLesson: async (lesson) => {
        events.push('save:start');
        await gate.promise;
        events.push('save:end');
        return lesson;
      },
      getLesson: async () => {
        getCalls += 1;
        events.push('get');
        return null;
      },
    });

    useLessonStore.getState().setTitle('Edited');
    const saving = useLessonStore.getState().save();
    const opening = openLesson('next');

    await Promise.resolve();
    expect(getCalls).toBe(0);
    expect(useLessonStore.getState().status).toBe('ready');

    gate.resolve();
    await Promise.all([saving, opening]);

    expect(events).toEqual(['save:start', 'save:end', 'get']);
    expect(useLessonStore.getState().status).toBe('missing');
  });
});

describe('closeLesson', () => {
  it('can close without saving', async () => {
    await closeLesson({ save: false });

    expect(saveCount).toBe(0);
    expect(useLessonStore.getState().lesson).toBeNull();
  });

  it('never saves on close when asked not to, even with edits', async () => {
    useLessonStore.getState().setTitle('Edited');
    await closeLesson({ save: false });

    expect(saveCount).toBe(0);
    expect(useLessonStore.getState().lesson).toBeNull();
  });

  it('does not save when the lesson was opened and closed without edits', async () => {
    await closeLesson();

    expect(saveCount).toBe(0);
    expect(useLessonStore.getState().lesson).toBeNull();
  });

  it('saves when the lesson was edited', async () => {
    useLessonStore.getState().setTitle('Edited');
    await closeLesson();

    expect(saveCount).toBeGreaterThan(0);
    expect(useLessonStore.getState().lesson).toBeNull();
  });

  it('saves roster-only edits', async () => {
    useRosterStore.getState().addStudent('Ada');
    await closeLesson();

    expect(saveCount).toBeGreaterThan(0);
    expect(useLessonStore.getState().lesson).toBeNull();
  });

  it('flushes registered editors before saving on close', async () => {
    const titles: string[] = [];
    setLessonRepository({
      ...repository,
      saveLesson: async (lesson) => {
        saveCount += 1;
        titles.push(lesson.title);
        return lesson;
      },
    });
    const unregister = registerFlush(() => {
      useLessonStore.getState().setTitle('Flushed on close');
    });

    await closeLesson();
    unregister();
    await Promise.resolve();

    expect(titles).toEqual(['Flushed on close']);
    expect(useLessonStore.getState().lesson).toBeNull();
  });
});

describe('recovery drafts', () => {
  it('stashes a draft when the close-save fails', async () => {
    const storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);
    const lesson = useLessonStore.getState().lesson!;
    setLessonRepository({
      ...repository,
      saveLesson: async () => {
        throw new Error('quota');
      },
    });
    useLessonStore.getState().setTitle('Unsaved text');
    useRosterStore.getState().addStudent('Ada');

    await closeLesson();

    expect(useLessonStore.getState().lesson).toBeNull();
    const draft = readRecoveryDraft(lesson.id, storage);
    expect(draft).not.toBeNull();
    const recovered = parseLesson(draft!.documentJson);
    expect(recovered.title).toBe('Unsaved text');
    expect(recovered.roster.some((student) => student.name === 'Ada')).toBe(true);
  });

  it('stashes the closing document when a failed save races a new lesson', async () => {
    const storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);
    const lesson = useLessonStore.getState().lesson!;
    const gate = deferred();
    setLessonRepository({
      ...repository,
      saveLesson: async () => {
        await gate.promise;
        throw new Error('quota');
      },
      getLesson: async () => null,
    });
    useLessonStore.getState().setTitle('Unsaved before navigating');
    useRosterStore.getState().addStudent('Ada');

    const closing = closeLesson();
    const opening = openLesson('next');
    gate.resolve();
    await Promise.all([closing, opening]);

    const draft = readRecoveryDraft(lesson.id, storage);
    expect(draft).not.toBeNull();
    const recovered = parseLesson(draft!.documentJson);
    expect(recovered.title).toBe('Unsaved before navigating');
    expect(recovered.roster.some((student) => student.name === 'Ada')).toBe(true);
    expect(useLessonStore.getState().status).toBe('missing');
  });

  it('keeps an unrestored draft after a clean close', async () => {
    const storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);
    const lesson = useLessonStore.getState().lesson!;
    stashRecoveryDraft(lesson, storage);

    await closeLesson();

    expect(readRecoveryDraft(lesson.id, storage)).not.toBeNull();
  });

  it('exposes a draft when opening its lesson', async () => {
    const storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);
    const lesson = createLesson('Drafted');
    stashRecoveryDraft(lesson, storage);
    setLessonRepository({ ...repository, getLesson: async () => lesson });

    await openLesson(lesson.id);

    expect(useLessonStore.getState().recoveryDraft?.lessonId).toBe(lesson.id);
  });

  it('exposes a draft when the stored lesson is missing', async () => {
    const storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);
    const lesson = createLesson('Gone but drafted');
    stashRecoveryDraft(lesson, storage);
    setLessonRepository({ ...repository, getLesson: async () => null });

    await openLesson(lesson.id);

    expect(useLessonStore.getState().status).toBe('missing');
    expect(useLessonStore.getState().recoveryDraft?.lessonId).toBe(lesson.id);
  });
});

describe('prepareForReload', () => {
  it('returns ok for a clean, saved lesson without writing', async () => {
    const result = await prepareForReload();
    expect(result.ok).toBe(true);
    expect(saveCount).toBe(0);
    expect(useLessonStore.getState().status).toBe('ready');
  });

  it('flushes editors and waits for the save before allowing a reload', async () => {
    const gate = deferred();
    const events: string[] = [];
    setLessonRepository({
      ...repository,
      saveLesson: async (lesson) => {
        saveCount += 1;
        events.push('save:start');
        await gate.promise;
        events.push(`save:end:${lesson.title}`);
        return lesson;
      },
    });
    const unregister = registerFlush(() => {
      events.push('flush');
      useLessonStore.getState().setTitle('Flushed before reload');
    });

    const reload = prepareForReload();
    await Promise.resolve();
    await Promise.resolve();

    expect(events).toEqual(['flush', 'save:start']);
    expect(saveCount).toBe(1);

    gate.resolve();
    const result = await reload;
    unregister();

    expect(events).toEqual(['flush', 'save:start', 'save:end:Flushed before reload']);
    expect(result.ok).toBe(true);
    expect(useLessonStore.getState().saveState).toBe('saved');
  });

  it('blocks the reload after a save error and keeps the open lesson', async () => {
    setLessonRepository({
      ...repository,
      saveLesson: async () => {
        throw new Error('Storage is full.');
      },
    });
    useLessonStore.getState().setTitle('Unsaved edit');

    const result = await prepareForReload();

    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/could not finish saving/i);
    expect(useLessonStore.getState().lesson?.title).toBe('Unsaved edit');
    expect(useLessonStore.getState().saveState).toBe('error');
  });

  it('blocks the reload after a save conflict without discarding the lesson', async () => {
    setLessonRepository({
      ...repository,
      saveLesson: async () => {
        throw new LessonConflictError('modified', null);
      },
    });
    useLessonStore.getState().setTitle('Conflicting edit');

    const result = await prepareForReload();

    expect(result.ok).toBe(false);
    expect(useLessonStore.getState().saveState).toBe('conflict');
    expect(useLessonStore.getState().lesson?.title).toBe('Conflicting edit');
  });

  it('allows a read-only lesson reload (Teach/Print never persist)', async () => {
    useLessonStore.getState().setDiscarding(true);
    useLessonStore.getState().setTitle('Read only');

    const result = await prepareForReload();

    expect(result.ok).toBe(true);
    expect(saveCount).toBe(0);
    expect(useLessonStore.getState().lesson?.title).toBe('Read only');
  });
});

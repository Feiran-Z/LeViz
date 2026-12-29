import { describe, expect, it } from 'vitest';
import { createLesson } from '../domain/lesson';
import { SCHEMA_VERSION, parseLesson } from '../domain/serialize';
import {
  clearRecoveryDraft,
  listRecoveryDrafts,
  readRecoveryDraft,
  stashRecoveryDraft,
  subscribeRecoveryDrafts,
} from './recoveryDraft';
import { memoryStorage } from './memoryStorage.test-utils';

describe('recoveryDraft', () => {
  it('round-trips a lesson through storage', () => {
    const storage = memoryStorage();
    const lesson = createLesson('Recovery me');

    stashRecoveryDraft(lesson, storage, new Date('2026-12-12T10:00:00.000Z'));

    const draft = readRecoveryDraft(lesson.id, storage);
    expect(draft?.lessonId).toBe(lesson.id);
    expect(draft?.title).toBe('Recovery me');
    expect(draft?.savedAt).toBe('2026-12-12T10:00:00.000Z');
    const file = JSON.parse(draft!.documentJson) as { schemaVersion: number; lesson: { title: string } };
    expect(file.schemaVersion).toBe(SCHEMA_VERSION);
    expect(file.lesson.title).toBe('Recovery me');
  });

  it('keeps one draft per lesson', () => {
    const storage = memoryStorage();
    const lesson = createLesson('First');
    stashRecoveryDraft(lesson, storage, new Date('2026-12-12T10:00:00.000Z'));
    stashRecoveryDraft({ ...lesson, title: 'Second' }, storage, new Date('2026-12-12T10:01:00.000Z'));

    const drafts = listRecoveryDrafts(storage);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]?.title).toBe('Second');
  });

  it('prunes to the five newest drafts and lists newest first', () => {
    const storage = memoryStorage();
    const lessons = Array.from({ length: 6 }, (_, index) => createLesson(`Lesson ${index}`));
    lessons.forEach((lesson, index) => {
      stashRecoveryDraft(lesson, storage, new Date(Date.UTC(2026, 11, 12, 10, index)));
    });

    const drafts = listRecoveryDrafts(storage);
    expect(drafts).toHaveLength(5);
    expect(drafts.map((draft) => draft.title)).toEqual([
      'Lesson 5',
      'Lesson 4',
      'Lesson 3',
      'Lesson 2',
      'Lesson 1',
    ]);
    expect(readRecoveryDraft(lessons[0]!.id, storage)).toBeNull();
  });

  it('ignores malformed entries', () => {
    const storage = memoryStorage();
    storage.setItem('leviz:recovery:v1:broken', '{not json');

    expect(readRecoveryDraft('broken', storage)).toBeNull();
    expect(listRecoveryDrafts(storage)).toEqual([]);
  });

  it('restores the old v1 lesson document inside a legacy draft through migration', () => {
    const storage = memoryStorage();
    const lesson = createLesson('Legacy draft');
    const rawLesson = { ...lesson, schemaVersion: 1 } as Record<string, unknown>;
    delete rawLesson['unitId'];
    delete rawLesson['tags'];
    delete rawLesson['standards'];
    storage.setItem(
      `leviz:recovery:v1:${lesson.id}`,
      JSON.stringify({
        version: 1,
        lessonId: lesson.id,
        title: lesson.title,
        savedAt: '2026-12-12T10:00:00.000Z',
        documentJson: JSON.stringify({ schemaVersion: 1, lesson: rawLesson }),
      }),
    );

    const draft = readRecoveryDraft(lesson.id, storage);
    expect(draft).not.toBeNull();
    const restored = parseLesson(draft!.documentJson);
    expect(restored.unitId).toBeNull();
    expect(restored.tags).toEqual([]);
    expect(restored.standards).toEqual([]);
    expect(restored.title).toBe('Legacy draft');
  });

  it('tolerates a storage that rejects writes', () => {
    const storage = memoryStorage();
    storage.setItem = () => {
      throw new Error('quota exceeded');
    };

    expect(() => stashRecoveryDraft(createLesson('No room'), storage)).not.toThrow();
  });

  it('clears a draft and notifies subscribers', () => {
    const storage = memoryStorage();
    const lesson = createLesson('Clear me');
    let notifications = 0;
    const unsubscribe = subscribeRecoveryDrafts(() => {
      notifications += 1;
    });

    stashRecoveryDraft(lesson, storage, new Date('2026-12-12T10:00:00.000Z'));
    expect(readRecoveryDraft(lesson.id, storage)).not.toBeNull();

    clearRecoveryDraft(lesson.id, storage);
    expect(readRecoveryDraft(lesson.id, storage)).toBeNull();
    expect(notifications).toBe(2);

    unsubscribe();
  });
});

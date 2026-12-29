import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createClassRoster } from '../domain/classRoster';
import { createCanvasNode, createLesson } from '../domain/lesson';
import { serializeLesson } from '../domain/serialize';
import { generateGroups } from '../domain/grouping';
import type { Lesson } from '../domain/types';
import { getTabSourceId } from '../lib/lessonChannel';
import type { RecoveryDraft } from '../lib/recoveryDraft';
import { setLessonRepository } from '../repositories';
import { LessonConflictError } from '../repositories/errors';
import type { LessonRepository } from '../repositories/types';
import {
  hasUnsavedLessonChanges,
  lessonWrites,
  shouldPersistLesson,
  useLessonStore,
} from './lessonStore';
import { useRosterStore } from './rosterStore';

let releaseSave: (() => void) | null = null;
let savedLessonTitle: string | null = null;

function classOf(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    id: `s${index + 1}`,
    name: `Student ${index + 1}`,
    tags: [] as string[],
    notWith: [] as string[],
    togetherWith: [] as string[],
  }));
}

function assignedIds(segmentId: string): string[] {
  const segment = useLessonStore.getState().lesson?.segments.find((candidate) => candidate.id === segmentId);
  if (!segment || segment.kind !== 'layout') return [];
  return segment.canvas.nodes.flatMap((node) => node.assignedStudentIds);
}

const repository: LessonRepository = {
  listLessons: async () => [],
  getLesson: async () => null,
  saveLesson: (lesson) =>
    new Promise((resolve) => {
      savedLessonTitle = lesson.title;
      releaseSave = () => resolve(lesson);
    }),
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
  releaseSave = null;
  savedLessonTitle = null;
  setLessonRepository(repository);
  useLessonStore.getState().hydrate(createLesson('Initial'), 'ready');
});

afterEach(async () => {
  await lessonWrites.idle();
});

describe('lessonStore.save', () => {
  it('records planning metadata in undo history and marks the lesson unsaved', () => {
    useLessonStore.getState().setPlanning({
      lessonDate: '2026-12-30',
      unitId: 'unit_a',
      tags: ['  Math ', 'math', 'Geometry'],
      standards: [' CCSS 6.RP '],
    });
    let lesson = useLessonStore.getState().lesson!;
    expect(lesson.unitId).toBe('unit_a');
    expect(lesson.lessonDate).toBe('2026-12-30');
    expect(lesson.tags).toEqual(['Math', 'Geometry']);
    expect(lesson.standards).toEqual(['CCSS 6.RP']);
    expect(hasUnsavedLessonChanges()).toBe(true);

    useLessonStore.temporal.getState().undo();
    lesson = useLessonStore.getState().lesson!;
    expect(lesson.unitId).toBeNull();
    expect(lesson.lessonDate).toBeNull();
    expect(lesson.tags).toEqual([]);
    expect(lesson.standards).toEqual([]);

    useLessonStore.temporal.getState().redo();
    expect(useLessonStore.getState().lesson?.unitId).toBe('unit_a');
  });

  it('does not overwrite edits that land while the write is in flight', async () => {
    useLessonStore.getState().setTitle('First');
    const saving = useLessonStore.getState().save();

    // A second edit arrives while IndexedDB is still writing.
    useLessonStore.getState().setTitle('Second');
    releaseSave?.();
    await saving;

    expect(savedLessonTitle).toBe('First');
    expect(useLessonStore.getState().lesson?.title).toBe('Second');
  });

  it('reports a failed save and can retry', async () => {
    let fail = true;
    setLessonRepository({
      ...repository,
      saveLesson: async (lesson) => {
        if (fail) throw new Error('Storage is full.');
        savedLessonTitle = lesson.title;
        return lesson;
      },
    });
    useLessonStore.getState().setTitle('Retry me');

    await useLessonStore.getState().save();
    expect(useLessonStore.getState().saveState).toBe('error');
    expect(useLessonStore.getState().saveError).toMatch(/Storage is full/);

    fail = false;
    await useLessonStore.getState().save();
    expect(useLessonStore.getState().saveState).toBe('saved');
    expect(useLessonStore.getState().saveError).toBeNull();
    expect(savedLessonTitle).toBe('Retry me');
  });

  it('places a full mock-trial class even when group sizes do not match node capacities', () => {
    useLessonStore.getState().setClassSize(24);
    const students = classOf(24);
    useRosterStore.getState().load(students);
    const segmentId = useLessonStore.getState().addLayoutSegment('mock-trial');
    if (!segmentId) throw new Error('layout segment not created');

    // Groups of 1–2 (the old default over-split the class) against 1- and 5-seat nodes.
    const groups = generateGroups(students, { groupCount: 16, mode: 'random', seed: 3 });
    const outcome = useLessonStore.getState().applyGroups(segmentId, groups.groups);

    expect(outcome.assignedCount).toBe(24);
    expect(outcome.unplacedCount).toBe(0);
    const assigned = assignedIds(segmentId);
    expect(assigned).toHaveLength(24);
    expect(new Set(assigned).size).toBe(24);

    const segment = useLessonStore.getState().lesson?.segments.find((candidate) => candidate.id === segmentId);
    if (segment?.kind === 'layout') {
      for (const node of segment.canvas.nodes) {
        expect(node.assignedStudentIds.length, node.label).toBeLessThanOrEqual(node.capacity);
      }
    }
  });

  it('uses every discussion table when there are five groups and five tables', () => {
    useLessonStore.getState().setClassSize(20);
    const students = classOf(12);
    useRosterStore.getState().load(students);
    const segmentId = useLessonStore.getState().addLayoutSegment('group-discussion');
    if (!segmentId) throw new Error('layout segment not created');

    const groups = generateGroups(students, { groupCount: 5, mode: 'random', seed: 7 });
    const outcome = useLessonStore.getState().applyGroups(segmentId, groups.groups);

    const segment = useLessonStore.getState().lesson?.segments.find((candidate) => candidate.id === segmentId);
    if (!segment || segment.kind !== 'layout') throw new Error('layout missing');
    const tables = segment.canvas.nodes.filter((node) => node.type === 'round-table');

    expect(tables).toHaveLength(5);
    expect(outcome.assignedCount).toBe(12);
    expect(outcome.nodesUsed).toBe(5);
    expect(tables.every((table) => table.assignedStudentIds.length > 0)).toBe(true);
  });

  it('spreads Harkness groups across all chairs instead of one chair per group', () => {
    useLessonStore.getState().setClassSize(24);
    const students = classOf(24);
    useRosterStore.getState().load(students);
    const segmentId = useLessonStore.getState().addLayoutSegment('harkness');
    if (!segmentId) throw new Error('layout segment not created');

    const groups = generateGroups(students, { groupCount: 6, mode: 'constraints', seed: 5 });
    const outcome = useLessonStore.getState().applyGroups(segmentId, groups.groups);

    expect(outcome.assignedCount).toBe(24);
    expect(outcome.unplacedCount).toBe(0);
    expect(new Set(assignedIds(segmentId)).size).toBe(24);
  });

  it('reports students who do not fit when the canvas runs out of seats', () => {
    const students = classOf(4);
    useRosterStore.getState().load(students);
    const segmentId = useLessonStore.getState().addLayoutSegment('custom');
    if (!segmentId) throw new Error('layout segment not created');
    useLessonStore.getState().addNode(segmentId, createCanvasNode('chair', 40, 40));
    useLessonStore.getState().addNode(segmentId, createCanvasNode('chair', 140, 40));

    const groups = generateGroups(students, { groupCount: 2, mode: 'random', seed: 1 });
    const outcome = useLessonStore.getState().applyGroups(segmentId, groups.groups);

    expect(outcome.assignedCount).toBe(2);
    expect(outcome.unplacedCount).toBe(2);
    expect(assignedIds(segmentId)).toHaveLength(2);
  });

  it('prefills activity instructions for template layouts', () => {
    const mockTrialId = useLessonStore.getState().addLayoutSegment('mock-trial');
    const mockTrial = useLessonStore.getState().lesson?.segments.find((s) => s.id === mockTrialId);
    expect(mockTrial?.kind).toBe('layout');
    if (mockTrial?.kind === 'layout') {
      expect(mockTrial.instructions).toContain('Jury');
      expect(mockTrial.instructions).toContain('Judge');
    }

    const blankId = useLessonStore.getState().addLayoutSegment('custom');
    const blank = useLessonStore.getState().lesson?.segments.find((s) => s.id === blankId);
    if (blank?.kind === 'layout') expect(blank.instructions).toBe('');
  });

  it('fills blank instructions when applying a template but keeps teacher edits', () => {
    const segmentId = useLessonStore.getState().addLayoutSegment('custom');
    if (!segmentId) throw new Error('layout segment not created');

    useLessonStore.getState().applyTemplateToSegment(segmentId, 'harkness');
    const harkness = useLessonStore.getState().lesson?.segments.find((s) => s.id === segmentId);
    if (harkness?.kind === 'layout') expect(harkness.instructions).toContain('PREPARATION');

    useLessonStore.getState().updateSegment(segmentId, { instructions: 'My own instructions' });
    useLessonStore.getState().applyTemplateToSegment(segmentId, 'debate');
    const debate = useLessonStore.getState().lesson?.segments.find((s) => s.id === segmentId);
    expect(debate?.kind).toBe('layout');
    if (debate?.kind === 'layout') {
      expect(debate.activityType).toBe('debate');
      expect(debate.instructions).toBe('My own instructions');
    }
  });

  it('creates a text segment from a template', () => {
    const id = useLessonStore.getState().addTextSegment('exit-ticket');
    const segment = useLessonStore.getState().lesson?.segments.find((candidate) => candidate.id === id);
    expect(segment?.kind).toBe('text');
    if (segment?.kind === 'text') {
      expect(segment.title).toBe('Exit ticket');
      expect(segment.durationMin).toBe(5);
      expect(JSON.stringify(segment.content)).toContain('confidence');
    }
  });

  it('keeps numbered titles for blank text segments', () => {
    useLessonStore.getState().addTextSegment();
    const segment = useLessonStore.getState().lesson?.segments[0];
    expect(segment?.kind).toBe('text');
    if (segment?.kind === 'text') expect(segment.title).toBe('Text segment 1');
  });

  it('clamps class size to the supported range', () => {
    useLessonStore.getState().setClassSize(0);
    expect(useLessonStore.getState().lesson?.classSize).toBe(1);
    useLessonStore.getState().setClassSize(500);
    expect(useLessonStore.getState().lesson?.classSize).toBe(200);
    useLessonStore.getState().setClassSize(31);
    expect(useLessonStore.getState().lesson?.classSize).toBe(31);
  });

  it('does not resurrect a lesson closed while the write is in flight', async () => {
    useLessonStore.getState().setTitle('Edited');
    const saving = useLessonStore.getState().save();
    useLessonStore.getState().hydrate(null, 'idle');
    releaseSave?.();
    await saving;

    expect(useLessonStore.getState().lesson).toBeNull();
    expect(useLessonStore.getState().status).toBe('idle');
  });

  it('applies a class snapshot, prunes assignments, and leaves geometry alone', () => {
    const students = classOf(3);
    useRosterStore.getState().load(students);
    useLessonStore.getState().setClassSize(20);
    const segmentId = useLessonStore.getState().addLayoutSegment('group-discussion');
    if (!segmentId) throw new Error('layout segment not created');

    const before = useLessonStore.getState().lesson?.segments.find((segment) => segment.id === segmentId);
    if (!before || before.kind !== 'layout') throw new Error('layout missing');
    const table = before.canvas.nodes.find((node) => node.type === 'round-table');
    if (!table) throw new Error('table missing');
    useLessonStore.getState().updateNode(segmentId, table.id, {
      assignedStudentIds: students.map((student) => student.id),
    });
    const geometry = { x: table.x, y: table.y, width: table.width, height: table.height };

    const roster = createClassRoster('Period 3', [students[0]!, students[1]!]);
    const undoDepth = useLessonStore.temporal.getState().pastStates.length;
    useLessonStore.getState().applyClassRoster(roster, { setClassSize: true });

    const lesson = useLessonStore.getState().lesson;
    expect(lesson?.classId).toBe(roster.id);
    expect(lesson?.classSize).toBe(2);
    const after = lesson?.segments.find((segment) => segment.id === segmentId);
    if (!after || after.kind !== 'layout') throw new Error('layout missing');
    const updatedTable = after.canvas.nodes.find((node) => node.id === table.id);
    expect(updatedTable?.assignedStudentIds).toEqual([students[0]!.id, students[1]!.id]);
    expect({ x: updatedTable?.x, y: updatedTable?.y, width: updatedTable?.width, height: updatedTable?.height }).toEqual(geometry);
    expect(useLessonStore.temporal.getState().pastStates.length).toBe(undoDepth);
  });

  it('refreshes class assignments without changing class size or undo history', () => {
    const students = classOf(3);
    useRosterStore.getState().load(students);
    useLessonStore.getState().setClassSize(24);
    const segmentId = useLessonStore.getState().addLayoutSegment('group-discussion');
    if (!segmentId) throw new Error('layout segment not created');
    const roster = createClassRoster('Period 3', [students[0]!, students[1]!]);
    useLessonStore.getState().applyClassRoster(roster, { setClassSize: true });
    useLessonStore.getState().setClassSize(24);

    const undoDepth = useLessonStore.temporal.getState().pastStates.length;
    useLessonStore.getState().applyClassRoster(roster, { setClassSize: false });

    expect(useLessonStore.getState().lesson?.classSize).toBe(24);
    expect(useLessonStore.temporal.getState().pastStates.length).toBe(undoDepth);
  });

  it('clamps an oversized class roster when applying a class', () => {
    const roster = createClassRoster('Huge class', classOf(201));

    useLessonStore.getState().applyClassRoster(roster, { setClassSize: true });

    expect(useLessonStore.getState().lesson?.classSize).toBe(200);
  });

  it('links and unlinks a class without adding undo history', () => {
    const undoDepth = useLessonStore.temporal.getState().pastStates.length;
    useLessonStore.getState().linkClass('class_1');
    expect(useLessonStore.getState().lesson?.classId).toBe('class_1');
    useLessonStore.getState().unlinkClass();
    expect(useLessonStore.getState().lesson?.classId).toBeNull();
    expect(useLessonStore.temporal.getState().pastStates.length).toBe(undoDepth);
  });
});

describe('lessonStore text undo', () => {
  it('undoes and redoes separate text commits', () => {
    const id = useLessonStore.getState().addTextSegment('blank');
    if (!id) throw new Error('text segment not created');

    const contentOf = () => {
      const segment = useLessonStore.getState().lesson?.segments.find((item) => item.id === id);
      if (!segment || segment.kind !== 'text') throw new Error('missing text segment');
      return segment.content;
    };

    const first = {
      type: 'doc' as const,
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'first' }] }],
    };
    const second = {
      type: 'doc' as const,
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'second' }] }],
    };

    useLessonStore.getState().updateSegment(id, { content: first });
    useLessonStore.getState().updateSegment(id, { content: second });

    useLessonStore.temporal.getState().undo();
    expect(contentOf()).toEqual(first);
    useLessonStore.temporal.getState().redo();
    expect(contentOf()).toEqual(second);
  });
});

describe('lessonStore saved revisions', () => {
  it('tracks lesson and roster edits and clears them after a save', async () => {
    expect(hasUnsavedLessonChanges()).toBe(false);

    useLessonStore.getState().setTitle('Edited');
    expect(hasUnsavedLessonChanges()).toBe(true);

    useRosterStore.getState().addStudent('Ada');
    expect(hasUnsavedLessonChanges()).toBe(true);

    const saving = useLessonStore.getState().save();
    releaseSave?.();
    await saving;
    expect(hasUnsavedLessonChanges()).toBe(false);
  });

  it('keeps changes that land while a save is in flight', async () => {
    useLessonStore.getState().setTitle('First');
    const saving = useLessonStore.getState().save();
    useLessonStore.getState().setTitle('Second');
    releaseSave?.();
    await saving;
    expect(hasUnsavedLessonChanges()).toBe(true);
  });

  it('does not persist a clean or newly hydrated lesson', () => {
    expect(shouldPersistLesson()).toBe(false);

    useLessonStore.getState().setTitle('Edited');
    expect(shouldPersistLesson()).toBe(true);

    useRosterStore.getState().load([]);
    useLessonStore.getState().hydrate(createLesson('New lesson'), 'ready');
    expect(shouldPersistLesson()).toBe(false);
  });
});

describe('lessonStore serialized save', () => {
  it('does not call the repository when there is nothing to save', async () => {
    let calls = 0;
    setLessonRepository({
      ...repository,
      saveLesson: async (lesson) => {
        calls += 1;
        return lesson;
      },
    });

    await useLessonStore.getState().save();
    expect(calls).toBe(0);
  });

  it('serializes overlapping saves and ends with the newest title', async () => {
    const writes: string[] = [];
    const gate = deferred();
    setLessonRepository({
      ...repository,
      saveLesson: async (lesson) => {
        writes.push(lesson.title);
        if (writes.length === 1) await gate.promise;
        return lesson;
      },
    });

    useLessonStore.getState().setTitle('First');
    const first = useLessonStore.getState().save();
    useLessonStore.getState().setTitle('Second');
    const second = useLessonStore.getState().save();

    gate.resolve();
    await Promise.all([first, second]);

    expect(writes).toEqual(['First', 'Second']);
    expect(hasUnsavedLessonChanges()).toBe(false);
  });

  it('does not adopt a save that finishes after another session starts', async () => {
    const gate = deferred();
    setLessonRepository({
      ...repository,
      saveLesson: async (lesson) => {
        await gate.promise;
        return lesson;
      },
    });
    const before = useLessonStore.getState().lastSavedAt;

    useLessonStore.getState().setTitle('Edited');
    const saving = useLessonStore.getState().save();
    useLessonStore.getState().beginLoad();
    gate.resolve();
    await saving;

    expect(useLessonStore.getState().saveState).toBe('idle');
    expect(useLessonStore.getState().lastSavedAt).toBe(before);
  });

  it('blocks persistence while the session is discarding', async () => {
    let calls = 0;
    setLessonRepository({
      ...repository,
      saveLesson: async (lesson) => {
        calls += 1;
        return lesson;
      },
    });

    useLessonStore.getState().setTitle('Edited');
    useLessonStore.getState().setDiscarding(true);
    expect(shouldPersistLesson()).toBe(false);

    await useLessonStore.getState().save();
    expect(calls).toBe(0);

    useLessonStore.getState().setDiscarding(false);
    expect(shouldPersistLesson()).toBe(true);
  });
});

describe('lessonStore conflict handling', () => {
  it('enters conflict on a stale guard and stops retrying', async () => {
    const initial = useLessonStore.getState().lesson!;
    const stored = { ...initial, title: 'Other tab', updatedAt: '2026-01-02T10:00:00.000Z' };
    let calls = 0;
    setLessonRepository({
      ...repository,
      saveLesson: async () => {
        calls += 1;
        throw new LessonConflictError('modified', stored);
      },
    });

    useLessonStore.getState().setTitle('Mine');
    await useLessonStore.getState().save();

    const state = useLessonStore.getState();
    expect(state.saveState).toBe('conflict');
    expect(state.conflict).toMatchObject({ reason: 'modified', stored });
    expect(shouldPersistLesson()).toBe(false);

    await useLessonStore.getState().save();
    expect(calls).toBe(1);
  });

  it('passes the current base to the repository and advances it on success', async () => {
    const initial = useLessonStore.getState().lesson!;
    const bases: Array<string | null | undefined> = [];
    setLessonRepository({
      ...repository,
      saveLesson: async (lesson, options) => {
        bases.push(options?.expectedUpdatedAt);
        return { ...lesson, updatedAt: '2026-01-01T00:00:00.001Z' };
      },
    });

    useLessonStore.getState().setTitle('First');
    await useLessonStore.getState().save();
    useLessonStore.getState().setTitle('Second');
    await useLessonStore.getState().save();

    expect(bases).toEqual([initial.updatedAt, '2026-01-01T00:00:00.001Z']);
    expect(useLessonStore.getState().syncBaseUpdatedAt).toBe('2026-01-01T00:00:00.001Z');
  });

  it('overwrites on request, rebased on the stored timestamp', async () => {
    const initial = useLessonStore.getState().lesson!;
    const stored = { ...initial, title: 'Other tab', updatedAt: '2026-01-02T10:00:00.000Z' };
    const bases: Array<string | null | undefined> = [];
    const writes: Lesson[] = [];
    setLessonRepository({
      ...repository,
      saveLesson: async (lesson, options) => {
        bases.push(options?.expectedUpdatedAt);
        if (bases.length === 1) throw new LessonConflictError('modified', stored);
        writes.push(lesson);
        return { ...lesson, updatedAt: '2026-01-02T10:00:00.001Z' };
      },
    });

    useLessonStore.getState().setTitle('Mine');
    await useLessonStore.getState().save();
    await useLessonStore.getState().resolveConflict('overwrite');

    expect(bases).toEqual([initial.updatedAt, stored.updatedAt]);
    expect(writes[0]?.title).toBe('Mine');
    expect(Date.parse(writes[0]!.updatedAt)).toBeGreaterThan(Date.parse(stored.updatedAt));
    const state = useLessonStore.getState();
    expect(state.conflict).toBeNull();
    expect(state.saveState).toBe('saved');
    expect(state.syncBaseUpdatedAt).toBe('2026-01-02T10:00:00.001Z');
  });

  it('reloads the copy stored at click time', async () => {
    const initial = useLessonStore.getState().lesson!;
    const conflicted = { ...initial, title: 'Other tab', updatedAt: '2026-01-02T10:00:00.000Z' };
    let stored: Lesson = conflicted;
    setLessonRepository({
      ...repository,
      getLesson: async () => stored,
      saveLesson: async () => {
        throw new LessonConflictError('modified', conflicted);
      },
    });

    useLessonStore.getState().setTitle('Mine');
    await useLessonStore.getState().save();
    stored = { ...conflicted, title: 'Newer at click', updatedAt: '2026-01-03T10:00:00.000Z' };

    await useLessonStore.getState().resolveConflict('reload');

    const state = useLessonStore.getState();
    expect(state.lesson?.title).toBe('Newer at click');
    expect(state.conflict).toBeNull();
    expect(state.saveState).toBe('saved');
  });

  it('turns a deleted conflict into missing on reload', async () => {
    setLessonRepository({
      ...repository,
      getLesson: async () => null,
      saveLesson: async () => {
        throw new LessonConflictError('deleted', null);
      },
    });

    useLessonStore.getState().setTitle('Mine');
    await useLessonStore.getState().save();
    expect(useLessonStore.getState().conflict?.reason).toBe('deleted');

    await useLessonStore.getState().resolveConflict('reload');

    expect(useLessonStore.getState().status).toBe('missing');
    expect(useLessonStore.getState().lesson).toBeNull();
    expect(useLessonStore.getState().conflict).toBeNull();
  });

  it('recreates a deleted lesson under a null guard on overwrite', async () => {
    const base = useLessonStore.getState().lesson!.updatedAt;
    const bases: Array<string | null | undefined> = [];
    setLessonRepository({
      ...repository,
      saveLesson: async (lesson, options) => {
        bases.push(options?.expectedUpdatedAt);
        if (bases.length === 1) throw new LessonConflictError('deleted', null);
        return lesson;
      },
    });

    useLessonStore.getState().setTitle('Mine');
    await useLessonStore.getState().save();
    await useLessonStore.getState().resolveConflict('overwrite');

    expect(bases).toEqual([base, null]);
    expect(useLessonStore.getState().conflict).toBeNull();
    expect(useLessonStore.getState().saveState).toBe('saved');
  });
});

describe('lessonStore recovery drafts', () => {
  it('restores a draft as an explicit overwrite', async () => {
    const drafted = createLesson('Recovered');
    const draft: RecoveryDraft = {
      version: 1,
      lessonId: drafted.id,
      title: drafted.title,
      savedAt: '2026-12-12T10:00:00.000Z',
      documentJson: serializeLesson(drafted),
    };
    const bases: Array<string | null | undefined> = [];
    const writes: Lesson[] = [];
    setLessonRepository({
      ...repository,
      getLesson: async () => null,
      saveLesson: async (lesson, options) => {
        bases.push(options?.expectedUpdatedAt);
        writes.push(lesson);
        return lesson;
      },
    });

    useLessonStore.getState().setRecoveryDraft(draft);
    const restored = await useLessonStore.getState().restoreRecoveryDraft();

    expect(restored).toBe(true);
    expect(bases).toEqual([null]);
    expect(writes[0]?.title).toBe('Recovered');
    expect(useLessonStore.getState().recoveryDraft).toBeNull();
    expect(useLessonStore.getState().lesson?.id).toBe(drafted.id);
    expect(useLessonStore.getState().saveState).toBe('saved');
  });

  it('keeps the draft when its restore cannot be saved', async () => {
    const drafted = createLesson('Unsaveable');
    setLessonRepository({
      ...repository,
      getLesson: async () => null,
      saveLesson: async () => {
        throw new Error('quota');
      },
    });
    useLessonStore.getState().setRecoveryDraft({
      version: 1,
      lessonId: drafted.id,
      title: drafted.title,
      savedAt: '2026-12-12T10:00:00.000Z',
      documentJson: serializeLesson(drafted),
    });

    const restored = await useLessonStore.getState().restoreRecoveryDraft();

    expect(restored).toBe(false);
    expect(useLessonStore.getState().saveState).toBe('error');
    expect(useLessonStore.getState().recoveryDraft?.lessonId).toBe(drafted.id);
  });

  it('discards a draft', () => {
    const drafted = createLesson('Discard me');
    useLessonStore.getState().setRecoveryDraft({
      version: 1,
      lessonId: drafted.id,
      title: drafted.title,
      savedAt: '2026-12-12T10:00:00.000Z',
      documentJson: serializeLesson(drafted),
    });

    useLessonStore.getState().discardRecoveryDraft();

    expect(useLessonStore.getState().recoveryDraft).toBeNull();
  });
});

describe('lessonStore cross-tab events', () => {
  it('ignores events for other lessons and its own writes', () => {
    const lessonId = useLessonStore.getState().lesson!.id;

    useLessonStore.getState().applyLessonEvent({
      type: 'saved',
      lessonId: 'another-lesson',
      updatedAt: '2026-01-01T00:00:00.000Z',
      sourceId: 'other-tab',
    });
    expect(useLessonStore.getState().remoteUpdate).toBeNull();

    useLessonStore.getState().applyLessonEvent({
      type: 'saved',
      lessonId,
      updatedAt: '2026-01-01T00:00:00.000Z',
      sourceId: getTabSourceId(),
    });
    expect(useLessonStore.getState().remoteUpdate).toBeNull();
  });

  it('records a remote save and a remote delete for the open lesson', () => {
    const lessonId = useLessonStore.getState().lesson!.id;

    useLessonStore.getState().applyLessonEvent({
      type: 'saved',
      lessonId,
      updatedAt: '2026-01-02T10:00:00.000Z',
      sourceId: 'other-tab',
    });
    expect(useLessonStore.getState().remoteUpdate).toEqual({
      kind: 'saved',
      updatedAt: '2026-01-02T10:00:00.000Z',
    });

    useLessonStore.getState().applyLessonEvent({
      type: 'deleted',
      lessonId,
      sourceId: 'other-tab',
    });
    expect(useLessonStore.getState().remoteUpdate).toEqual({ kind: 'deleted' });
  });

  it('detects a stored copy that changed while the tab was hidden', async () => {
    const lesson = useLessonStore.getState().lesson!;
    setLessonRepository({
      ...repository,
      getLesson: async () => ({ ...lesson, updatedAt: '2026-01-02T10:00:00.000Z' }),
    });

    await useLessonStore.getState().checkRemoteUpdate(lesson.id);

    expect(useLessonStore.getState().remoteUpdate).toEqual({
      kind: 'saved',
      updatedAt: '2026-01-02T10:00:00.000Z',
    });
  });

  it('detects a deletion while hidden and ignores an unchanged record', async () => {
    const lesson = useLessonStore.getState().lesson!;
    setLessonRepository({ ...repository, getLesson: async () => lesson });

    await useLessonStore.getState().checkRemoteUpdate(lesson.id);
    expect(useLessonStore.getState().remoteUpdate).toBeNull();

    setLessonRepository({ ...repository, getLesson: async () => null });
    await useLessonStore.getState().checkRemoteUpdate(lesson.id);
    expect(useLessonStore.getState().remoteUpdate).toEqual({ kind: 'deleted' });
  });
});

describe('lessonStore storage errors', () => {
  it('maps quota failures to an actionable message', async () => {
    setLessonRepository({
      ...repository,
      saveLesson: async () => {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      },
    });

    useLessonStore.getState().setTitle('Quota');
    await useLessonStore.getState().save();

    expect(useLessonStore.getState().saveState).toBe('error');
    expect(useLessonStore.getState().saveError).toMatch(/out of storage/i);
  });
});

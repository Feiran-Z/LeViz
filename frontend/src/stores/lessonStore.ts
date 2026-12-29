import { create } from 'zustand';
import { temporal } from 'zundo';
import { pruneAssignmentsToRoster } from '../domain/classRoster';
import { clampClassSize, createLayoutSegment, createTextSegment, totalMinutes } from '../domain/lesson';
import { normalizeStandards, normalizeTags } from '../domain/planningMetadata';
import { applyTemplate, templateFor } from '../domain/templates';
import type {
  ActivityType,
  CanvasNode,
  CanvasState,
  ClassRoster,
  LayoutSegment,
  Lesson,
  NodeNote,
  Segment,
  TextSegment,
} from '../domain/types';
import { activityGuidelines } from '../domain/activityGuidelines';
import { parseLesson } from '../domain/serialize';
import { validateLessonDocument } from '../domain/validate';
import { getLessonRepository } from '../repositories';
import { LessonConflictError } from '../repositories/errors';
import { textTemplateFor, type TextTemplateId } from '../domain/textTemplates';
import {
  getTabSourceId,
  publishLessonEvent,
  type LessonEvent,
} from '../lib/lessonChannel';
import { clearRecoveryDraft, type RecoveryDraft } from '../lib/recoveryDraft';
import { createSerialQueue } from '../lib/serialQueue';
import { describeStorageError } from '../lib/storageErrors';
import { nextUpdatedAt } from '../lib/time';
import { useRosterStore } from './rosterStore';

export type LessonStatus = 'idle' | 'loading' | 'ready' | 'missing' | 'error';
export type SaveState = 'idle' | 'saving' | 'saved' | 'error' | 'conflict';

export interface LessonConflict {
  reason: 'modified' | 'deleted';
  stored: Lesson | null;
  detectedAt: string;
}

export type RemoteUpdate =
  | { kind: 'saved'; updatedAt: string }
  | { kind: 'deleted' };

export interface AssignmentOutcome {
  ok: boolean;
  warning?: boolean;
  message: string;
}

export interface ApplyGroupsOutcome {
  assignedCount: number;
  unplacedCount: number;
  nodesUsed: number;
}

type SegmentPatch = Partial<Pick<TextSegment, 'title' | 'durationMin' | 'content' | 'engagement'>> &
  Partial<Pick<LayoutSegment, 'title' | 'durationMin' | 'activityType' | 'instructions' | 'engagement'>>;

interface LessonState {
  lesson: Lesson | null;
  status: LessonStatus;
  saveState: SaveState;
  saveError: string | null;
  lastSavedAt: string | null;
  /** True while an edit is waiting for the debounced autosave to run. */
  pendingSave: boolean;
  /** Incremented by every document mutation; autosave keys off it. */
  docRevision: number;
  /** Document/roster revisions captured at the last successful save. */
  savedDocRevision: number;
  savedRosterRevision: number;
  /** Increments at every session boundary; blocks stale save adoption. */
  sessionEpoch: number;
  /** True while the open lesson is being deleted; blocks every write. */
  discarding: boolean;
  /** `updatedAt` the next guarded save expects in storage. */
  syncBaseUpdatedAt: string | null;
  conflict: LessonConflict | null;
  recoveryDraft: RecoveryDraft | null;
  remoteUpdate: RemoteUpdate | null;

  beginLoad: () => void;
  hydrate: (lesson: Lesson | null, status: LessonStatus, error?: string | null) => void;
  save: (options?: { force?: boolean }) => Promise<void>;
  markDirty: () => void;
  setPendingSave: (pending: boolean) => void;
  setDiscarding: (discarding: boolean) => void;
  resolveConflict: (choice: 'reload' | 'overwrite') => Promise<void>;
  reloadStoredLesson: () => Promise<void>;
  setRecoveryDraft: (draft: RecoveryDraft | null) => void;
  restoreRecoveryDraft: () => Promise<boolean>;
  discardRecoveryDraft: () => void;
  setRemoteUpdate: (update: RemoteUpdate | null) => void;
  applyLessonEvent: (event: LessonEvent) => void;
  checkRemoteUpdate: (lessonId: string) => Promise<void>;

  setTitle: (title: string) => void;
  setLessonDate: (date: string | null) => void;
  setPeriodMinutes: (minutes: number) => void;
  setClassSize: (size: number) => void;
  setUnitId: (unitId: string | null) => void;
  setTags: (tags: readonly string[]) => void;
  setStandards: (standards: readonly string[]) => void;
  setPlanning: (planning: {
    lessonDate?: string | null;
    unitId?: string | null;
    tags?: readonly string[];
    standards?: readonly string[];
  }) => void;

  addTextSegment: (templateId?: TextTemplateId) => string | null;
  addLayoutSegment: (activityType: ActivityType) => string | null;
  updateSegment: (segmentId: string, patch: SegmentPatch) => void;
  applyClassRoster: (classRoster: ClassRoster, options: { setClassSize: boolean }) => void;
  linkClass: (classId: string) => void;
  unlinkClass: () => void;
  removeSegment: (segmentId: string) => void;
  moveSegment: (activeId: string, overId: string) => void;

  applyTemplateToSegment: (segmentId: string, activityType: ActivityType) => void;
  addNode: (segmentId: string, node: CanvasNode) => void;
  updateNode: (segmentId: string, nodeId: string, patch: Partial<CanvasNode>) => void;
  removeNode: (segmentId: string, nodeId: string) => void;
  setNodeNote: (segmentId: string, nodeId: string, note: NodeNote | null) => void;
  assignStudent: (segmentId: string, nodeId: string, studentId: string) => AssignmentOutcome;
  unassignStudent: (segmentId: string, nodeId: string, studentId: string) => void;
  removeStudentEverywhere: (studentId: string) => void;
  clearSegmentAssignments: (segmentId: string) => void;
  applyGroups: (segmentId: string, groups: { studentIds: string[] }[]) => ApplyGroupsOutcome;
}

function mapSegments(lesson: Lesson, segmentId: string, update: (segment: Segment) => Segment): Lesson {
  return {
    ...lesson,
    segments: lesson.segments.map((segment) => (segment.id === segmentId ? update(segment) : segment)),
  };
}

function layoutOf(lesson: Lesson, segmentId: string): LayoutSegment | null {
  const segment = lesson.segments.find((candidate) => candidate.id === segmentId);
  return segment && segment.kind === 'layout' ? segment : null;
}

function withCanvas(lesson: Lesson, segmentId: string, update: (canvas: CanvasState) => CanvasState): Lesson {
  return mapSegments(lesson, segmentId, (segment) =>
    segment.kind === 'layout' ? { ...segment, canvas: update(segment.canvas) } : segment,
  );
}

function withNodes(lesson: Lesson, segmentId: string, update: (nodes: CanvasNode[]) => CanvasNode[]): Lesson {
  return withCanvas(lesson, segmentId, (canvas) => ({ ...canvas, nodes: update(canvas.nodes) }));
}

function findNode(lesson: Lesson, segmentId: string, nodeId: string): CanvasNode | null {
  return layoutOf(lesson, segmentId)?.canvas.nodes.find((node) => node.id === nodeId) ?? null;
}

function clampMinutes(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.round(value));
}

/** Serializes every editor-issued lesson write in this tab. */
export const lessonWrites = createSerialQueue();

export const useLessonStore = create<LessonState>()(
  temporal(
    (set, get) => {
      const mutate = (update: (lesson: Lesson) => Lesson) => {
        const lesson = get().lesson;
        if (!lesson) return;
        set((state) => ({ lesson: update(lesson), docRevision: state.docRevision + 1 }));
      };

      // Class-link operations are deliberate and confirmed; keeping them out of
      // undo avoids a classId that disappears while the roster stays changed.
      const mutateDetached = (update: (lesson: Lesson) => Lesson) => {
        const lesson = get().lesson;
        if (!lesson) return;
        const temporalStore = useLessonStore.temporal.getState();
        temporalStore.pause();
        set((state) => ({ lesson: update(lesson), docRevision: state.docRevision + 1 }));
        temporalStore.resume();
      };

      /**
       * The queued save job. It reads the store at execution time so a
       * coalesced rerun writes the latest snapshot, and it never adopts state
       * from a session that has since ended.
       */
      const writeLatestLesson = async (options: { force?: boolean } = {}) => {
        const state = get();
        const { lesson, status } = state;
        if (!lesson || status !== 'ready' || state.discarding) return;
        if (!options.force && !shouldPersistLesson()) return;

        const lessonId = lesson.id;
        const sessionEpoch = state.sessionEpoch;
        const docRevisionAtStart = state.docRevision;
        const rosterRevisionAtStart = useRosterStore.getState().revision;
        const base = state.syncBaseUpdatedAt;
        const document = currentLessonDocument();
        if (!document) return;
        const updated: Lesson = {
          ...document,
          updatedAt: nextUpdatedAt([document.updatedAt, base]),
        };

        set({ saveState: 'saving' });
        try {
          const saved = await getLessonRepository().saveLesson(updated, {
            expectedUpdatedAt: base,
          });
          // The record changed even if this session has since moved on.
          publishLessonEvent({ type: 'saved', lessonId, updatedAt: saved.updatedAt });
          const current = get();
          if (
            current.sessionEpoch !== sessionEpoch ||
            current.lesson?.id !== lessonId ||
            current.status !== 'ready'
          ) {
            return;
          }
          // Never write the pre-await snapshot back over edits that landed
          // while the write was in flight — only adopt the new timestamp.
          // Updating updatedAt must not create an undo entry or re-trigger autosave.
          const temporalStore = useLessonStore.temporal.getState();
          temporalStore.pause();
          set((latest) => ({
            lesson: latest.lesson ? { ...latest.lesson, updatedAt: saved.updatedAt } : latest.lesson,
            saveState: 'saved',
            lastSavedAt: saved.updatedAt,
            saveError: null,
            conflict: null,
            syncBaseUpdatedAt: saved.updatedAt,
            savedDocRevision: docRevisionAtStart,
            savedRosterRevision: rosterRevisionAtStart,
          }));
          temporalStore.resume();
        } catch (error) {
          const current = get();
          if (current.sessionEpoch !== sessionEpoch || current.lesson?.id !== lessonId) return;
          if (error instanceof LessonConflictError) {
            set({
              saveState: 'conflict',
              saveError: null,
              conflict: {
                reason: error.reason,
                stored: error.stored,
                detectedAt: new Date().toISOString(),
              },
            });
            return;
          }
          set({
            saveState: 'error',
            saveError: describeStorageError(error),
          });
        }
      };

      return {
        lesson: null,
        status: 'idle',
        saveState: 'idle',
        saveError: null,
        lastSavedAt: null,
        pendingSave: false,
        docRevision: 0,
        savedDocRevision: 0,
        savedRosterRevision: 0,
        sessionEpoch: 0,
        discarding: false,
        syncBaseUpdatedAt: null,
        conflict: null,
        recoveryDraft: null,
        remoteUpdate: null,

        beginLoad: () =>
          set((state) => ({
            status: 'loading',
            saveState: 'idle',
            saveError: null,
            pendingSave: false,
            sessionEpoch: state.sessionEpoch + 1,
            discarding: false,
            remoteUpdate: null,
          })),

        hydrate: (lesson, status, error = null) => {
          set((state) => ({
            lesson,
            status,
            saveState: lesson ? 'saved' : 'idle',
            lastSavedAt: lesson?.updatedAt ?? null,
            saveError: error,
            pendingSave: false,
            docRevision: 0,
            savedDocRevision: 0,
            savedRosterRevision: useRosterStore.getState().revision,
            sessionEpoch: state.sessionEpoch + 1,
            discarding: false,
            syncBaseUpdatedAt: lesson?.updatedAt ?? null,
            conflict: null,
            recoveryDraft: null,
            remoteUpdate: null,
          }));
          useLessonStore.temporal.getState().clear();
        },

        save: (options) => lessonWrites.request(() => writeLatestLesson(options)),

        markDirty: () =>
          set((state) => ({
            docRevision: state.docRevision + 1,
          })),

        setPendingSave: (pending) => set({ pendingSave: pending }),

        setDiscarding: (discarding) => set({ discarding }),

        resolveConflict: async (choice) => {
          const { conflict } = get();
          if (!conflict) return;
          if (choice === 'reload') {
            await get().reloadStoredLesson();
            return;
          }
          // Explicitly rebase onto the other writer's version, then force a
          // write even if the local revisions look clean.
          set({
            conflict: null,
            syncBaseUpdatedAt: conflict.stored?.updatedAt ?? null,
          });
          await get().save({ force: true });
        },

        reloadStoredLesson: async () => {
          const lesson = get().lesson;
          if (!lesson) return;
          const lessonId = lesson.id;
          const sessionEpoch = get().sessionEpoch;
          try {
            // Re-read at click time: the copy captured with the conflict may
            // already be older than what is stored now.
            const stored = await getLessonRepository().getLesson(lessonId);
            const current = get();
            if (current.sessionEpoch !== sessionEpoch || current.lesson?.id !== lessonId) return;
            if (!stored) {
              useRosterStore.getState().load([]);
              current.hydrate(null, 'missing');
              return;
            }
            const normalized = validateLessonDocument(stored);
            useRosterStore.getState().load(normalized.roster);
            current.hydrate(normalized, 'ready');
          } catch (cause) {
            const current = get();
            if (current.sessionEpoch !== sessionEpoch || current.lesson?.id !== lessonId) return;
            set({
              saveState: 'error',
              saveError: cause instanceof Error ? cause.message : 'Could not reload the lesson.',
            });
          }
        },

        setRecoveryDraft: (draft) => set({ recoveryDraft: draft }),

        restoreRecoveryDraft: async () => {
          const draft = get().recoveryDraft;
          if (!draft) return false;
          const document = parseLesson(draft.documentJson);
          const stored = await getLessonRepository().getLesson(draft.lessonId);
          useRosterStore.getState().load(document.roster);
          get().hydrate(document, 'ready');
          set({
            syncBaseUpdatedAt: stored?.updatedAt ?? null,
            // Keep the banner until the save proves the content durable;
            // hydrate cleared it while replacing the open document.
            recoveryDraft: draft,
          });
          // hydrate resets revisions to clean; restoring must still write.
          get().markDirty();
          await get().save({ force: true });
          // Only a durable restore retires the draft. A conflicting or failed
          // save keeps it so the edits are still recoverable.
          const saved = get().saveState === 'saved';
          if (saved) {
            set({ recoveryDraft: null });
            clearRecoveryDraft(draft.lessonId);
          }
          return saved;
        },

        discardRecoveryDraft: () => {
          const draft = get().recoveryDraft;
          if (!draft) return;
          clearRecoveryDraft(draft.lessonId);
          set({ recoveryDraft: null });
        },

        setRemoteUpdate: (update) => set({ remoteUpdate: update }),

        applyLessonEvent: (event) => {
          const state = get();
          if (state.status !== 'ready' || state.lesson?.id !== event.lessonId) return;
          // BroadcastChannel does not echo to the posting context, but a tab
          // must never react to its own identity.
          if (event.sourceId === getTabSourceId()) return;
          set({
            remoteUpdate:
              event.type === 'saved'
                ? { kind: 'saved', updatedAt: event.updatedAt }
                : { kind: 'deleted' },
          });
        },

        checkRemoteUpdate: async (lessonId) => {
          const state = get();
          if (state.status !== 'ready' || state.lesson?.id !== lessonId) return;
          const sessionEpoch = state.sessionEpoch;
          const base = state.syncBaseUpdatedAt;
          try {
            const stored = await getLessonRepository().getLesson(lessonId);
            const current = get();
            if (
              current.status !== 'ready' ||
              current.lesson?.id !== lessonId ||
              current.sessionEpoch !== sessionEpoch
            ) {
              return;
            }
            if (!stored) {
              set({ remoteUpdate: { kind: 'deleted' } });
              return;
            }
            if (stored.updatedAt !== base) {
              set({ remoteUpdate: { kind: 'saved', updatedAt: stored.updatedAt } });
            }
          } catch {
            // A storage failure will surface on the next save.
          }
        },

        setTitle: (title) => mutate((lesson) => ({ ...lesson, title })),
        setLessonDate: (date) => mutate((lesson) => ({ ...lesson, lessonDate: date })),
        setPeriodMinutes: (minutes) =>
          mutate((lesson) => ({ ...lesson, durationMin: clampMinutes(minutes) })),
        setClassSize: (size) =>
          mutate((lesson) => ({ ...lesson, classSize: clampClassSize(size) })),
        setUnitId: (unitId) => mutate((lesson) => ({ ...lesson, unitId })),
        setTags: (tags) => {
          const normalized = normalizeTags(tags);
          mutate((lesson) => ({ ...lesson, tags: normalized }));
        },
        setStandards: (standards) => {
          const normalized = normalizeStandards(standards);
          mutate((lesson) => ({ ...lesson, standards: normalized }));
        },
        setPlanning: (planning) => {
          const tags =
            planning.tags === undefined ? undefined : normalizeTags(planning.tags);
          const standards =
            planning.standards === undefined
              ? undefined
              : normalizeStandards(planning.standards);
          mutate((lesson) => ({
            ...lesson,
            ...(planning.lessonDate !== undefined ? { lessonDate: planning.lessonDate } : {}),
            ...(planning.unitId !== undefined ? { unitId: planning.unitId } : {}),
            ...(tags !== undefined ? { tags } : {}),
            ...(standards !== undefined ? { standards } : {}),
          }));
        },

        addTextSegment: (templateId = 'blank') => {
          const lesson = get().lesson;
          if (!lesson) return null;
          const template = textTemplateFor(templateId);
          const segment =
            !template || template.id === 'blank'
              ? createTextSegment(`Text segment ${lesson.segments.length + 1}`)
              : createTextSegment(template.title, template.content, template.durationMin);
          mutate((current) => ({ ...current, segments: [...current.segments, segment] }));
          return segment.id;
        },

        addLayoutSegment: (activityType) => {
          const lesson = get().lesson;
          if (!lesson) return null;
          const base = createLayoutSegment(activityType);
          const template = templateFor(activityType);
          const segment: LayoutSegment = {
            ...base,
            instructions: activityGuidelines(activityType),
            ...(template && activityType !== 'custom'
              ? {
                  title: template.name,
                  canvas: applyTemplate(base.canvas, template, lesson.classSize),
                }
              : {}),
          };
          mutate((current) => ({ ...current, segments: [...current.segments, segment] }));
          return segment.id;
        },

        updateSegment: (segmentId, patch) => {
          mutate((lesson) =>
            mapSegments(lesson, segmentId, (segment) => ({ ...segment, ...patch }) as Segment),
          );
        },

        applyClassRoster: (classRoster, options) => {
          const rosterIds = new Set(classRoster.students.map((student) => student.id));
          mutateDetached((lesson) => ({
            ...lesson,
            classId: classRoster.id,
            ...(options.setClassSize ? { classSize: clampClassSize(classRoster.students.length) } : {}),
            segments: pruneAssignmentsToRoster(lesson.segments, rosterIds),
          }));
        },

        linkClass: (classId) => mutateDetached((lesson) => ({ ...lesson, classId })),
        unlinkClass: () => mutateDetached((lesson) => ({ ...lesson, classId: null })),

        removeSegment: (segmentId) => {
          mutate((lesson) => ({
            ...lesson,
            segments: lesson.segments.filter((segment) => segment.id !== segmentId),
          }));
        },

        moveSegment: (activeId, overId) => {
          if (activeId === overId) return;
          mutate((lesson) => {
            const fromIndex = lesson.segments.findIndex((segment) => segment.id === activeId);
            const toIndex = lesson.segments.findIndex((segment) => segment.id === overId);
            if (fromIndex < 0 || toIndex < 0) return lesson;
            const segments = [...lesson.segments];
            const [moved] = segments.splice(fromIndex, 1);
            if (!moved) return lesson;
            segments.splice(toIndex, 0, moved);
            return { ...lesson, segments };
          });
        },

        applyTemplateToSegment: (segmentId, activityType) => {
          const template = templateFor(activityType);
          if (!template) return;
          mutate((lesson) =>
            mapSegments(lesson, segmentId, (segment) =>
              segment.kind === 'layout'
                ? {
                    ...segment,
                    activityType,
                    // Fill blank instructions with the activity's sample guidance;
                    // never overwrite a teacher's own text.
                    instructions: segment.instructions.trim()
                      ? segment.instructions
                      : activityGuidelines(activityType),
                    canvas: applyTemplate(segment.canvas, template, lesson.classSize),
                  }
                : segment,
            ),
          );
        },

        addNode: (segmentId, node) => {
          mutate((lesson) => withNodes(lesson, segmentId, (nodes) => [...nodes, node]));
        },

        updateNode: (segmentId, nodeId, patch) => {
          mutate((lesson) =>
            withNodes(lesson, segmentId, (nodes) =>
              nodes.map((node) => (node.id === nodeId ? { ...node, ...patch } : node)),
            ),
          );
        },

        removeNode: (segmentId, nodeId) => {
          mutate((lesson) => withNodes(lesson, segmentId, (nodes) => nodes.filter((node) => node.id !== nodeId)));
        },

        setNodeNote: (segmentId, nodeId, note) => {
          mutate((lesson) =>
            withNodes(lesson, segmentId, (nodes) =>
              nodes.map((node) => (node.id === nodeId ? { ...node, note } : node)),
            ),
          );
        },

        assignStudent: (segmentId, nodeId, studentId) => {
          const lesson = get().lesson;
          if (!lesson) return { ok: false, message: 'No lesson is open.' };
          const node = findNode(lesson, segmentId, nodeId);
          if (!node) return { ok: false, message: 'That node no longer exists.' };
          const students = useRosterStore.getState().students;
          const student = students.find((candidate) => candidate.id === studentId);
          if (!student) return { ok: false, message: 'That student is not on the roster.' };
          if (node.assignedStudentIds.includes(studentId)) {
            return { ok: false, message: `${student.name} is already at ${node.label}.` };
          }
          if (node.capacity === 0) {
            return { ok: false, message: `${node.label} does not hold students.` };
          }
          if (node.assignedStudentIds.length >= node.capacity) {
            return { ok: false, message: `${node.label} is full (${node.capacity}).` };
          }

          const blocked = new Set(student.notWith);
          for (const other of students) {
            if (other.notWith.includes(studentId)) blocked.add(other.id);
          }
          const conflicts = node.assignedStudentIds
            .filter((id) => blocked.has(id))
            .map((id) => students.find((candidate) => candidate.id === id)?.name ?? id);

          mutate((current) =>
            withNodes(current, segmentId, (nodes) =>
              nodes.map((candidate) => {
                const withoutStudent = candidate.assignedStudentIds.filter((id) => id !== studentId);
                return candidate.id === nodeId
                  ? { ...candidate, assignedStudentIds: [...withoutStudent, studentId] }
                  : { ...candidate, assignedStudentIds: withoutStudent };
              }),
            ),
          );

          if (conflicts.length > 0) {
            return {
              ok: true,
              warning: true,
              message: `${student.name} assigned to ${node.label}. Constraint warning: keep apart from ${conflicts.join(', ')}.`,
            };
          }
          return { ok: true, message: `${student.name} → ${node.label}` };
        },

        unassignStudent: (segmentId, nodeId, studentId) => {
          mutate((lesson) =>
            withNodes(lesson, segmentId, (nodes) =>
              nodes.map((node) =>
                node.id === nodeId
                  ? {
                      ...node,
                      assignedStudentIds: node.assignedStudentIds.filter((id) => id !== studentId),
                    }
                  : node,
              ),
            ),
          );
        },

        removeStudentEverywhere: (studentId) => {
          mutate((lesson) => ({
            ...lesson,
            segments: lesson.segments.map((segment) =>
              segment.kind === 'layout'
                ? {
                    ...segment,
                    canvas: {
                      ...segment.canvas,
                      nodes: segment.canvas.nodes.map((node) => ({
                        ...node,
                        assignedStudentIds: node.assignedStudentIds.filter((id) => id !== studentId),
                      })),
                    },
                  }
                : segment,
            ),
          }));
        },

        clearSegmentAssignments: (segmentId) => {
          mutate((lesson) =>
            withNodes(lesson, segmentId, (nodes) =>
              nodes.map((node) => ({ ...node, assignedStudentIds: [] })),
            ),
          );
        },

        applyGroups: (segmentId, groups) => {
          const lesson = get().lesson;
          if (!lesson) return { assignedCount: 0, unplacedCount: 0, nodesUsed: 0 };
          const layout = layoutOf(lesson, segmentId);
          if (!layout) return { assignedCount: 0, unplacedCount: 0, nodesUsed: 0 };

          const rosterIds = new Set(useRosterStore.getState().students.map((student) => student.id));
          // Strict, transitive reading order: top-to-bottom, then left-to-right.
          const targets = [...layout.canvas.nodes]
            .filter((node) => node.capacity > 0)
            .sort((a, b) => a.y - b.y || a.x - b.x);

          const remaining = new Map(targets.map((node) => [node.id, node.capacity]));
          const assignments = new Map(targets.map((node) => [node.id, [] as string[]]));
          const placed = new Set<string>();
          let assignedCount = 0;
          let unplacedCount = 0;

          for (const group of groups) {
            const studentIds = group.studentIds.filter(
              (id) => rosterIds.has(id) && !placed.has(id),
            );
            if (studentIds.length === 0) continue;

            // Prefer one seat area that can hold the whole group. Prefer an
            // empty area over one already holding another group (so five groups
            // use five tables instead of stacking two on the fourth), then the
            // tightest fit so a 2-person group does not waste a 5-seat table.
            let bestFit: (typeof targets)[number] | undefined;
            let bestFitIsEmpty = false;
            for (const node of targets) {
              const room = remaining.get(node.id) ?? 0;
              if (room < studentIds.length) continue;
              const isEmpty = room === node.capacity;
              if (!bestFit) {
                bestFit = node;
                bestFitIsEmpty = isEmpty;
              } else if (isEmpty && !bestFitIsEmpty) {
                bestFit = node;
                bestFitIsEmpty = true;
              } else if (isEmpty === bestFitIsEmpty && room < (remaining.get(bestFit.id) ?? 0)) {
                bestFit = node;
              }
            }

            if (bestFit) {
              const slots = assignments.get(bestFit.id);
              const room = remaining.get(bestFit.id) ?? 0;
              if (slots) {
                slots.push(...studentIds);
                remaining.set(bestFit.id, room - studentIds.length);
                for (const id of studentIds) placed.add(id);
                assignedCount += studentIds.length;
              }
              continue;
            }

            // Otherwise spread the group across the next free seats in reading
            // order — chairs and mixed-capacity layouts need this.
            let cursor = 0;
            for (const node of targets) {
              if (cursor >= studentIds.length) break;
              const room = remaining.get(node.id) ?? 0;
              if (room <= 0) continue;
              const chunk = studentIds.slice(cursor, cursor + room);
              const slots = assignments.get(node.id);
              if (!slots) continue;
              slots.push(...chunk);
              remaining.set(node.id, room - chunk.length);
              for (const id of chunk) placed.add(id);
              assignedCount += chunk.length;
              cursor += chunk.length;
            }
            unplacedCount += studentIds.length - cursor;
          }

          let nodesUsed = 0;
          for (const slots of assignments.values()) {
            if (slots.length > 0) nodesUsed += 1;
          }

          // Applying a grouping is a full arrangement of the canvas: seats that
          // did not receive a group are cleared so no student is placed twice.
          mutate((current) =>
            withNodes(current, segmentId, (nodes) =>
              nodes.map((node) => {
                if (node.capacity === 0) return node;
                return { ...node, assignedStudentIds: assignments.get(node.id) ?? [] };
              }),
            ),
          );

          return { assignedCount, unplacedCount, nodesUsed };
        },

      };
    },
    {
      limit: 100,
      partialize: (state) => ({ lesson: state.lesson }),
      equality: (past, current) => past.lesson === current.lesson,
    },
  ),
);

/** True when the open lesson or its roster changed since the last save. */
export function hasUnsavedLessonChanges(): boolean {
  const state = useLessonStore.getState();
  if (state.status !== 'ready') return false;
  return (
    state.docRevision !== state.savedDocRevision ||
    useRosterStore.getState().revision !== state.savedRosterRevision
  );
}

/** The one rule shared by autosave and close: write only when it matters. */
export function shouldPersistLesson(): boolean {
  const state = useLessonStore.getState();
  return (
    state.status === 'ready' &&
    !state.discarding &&
    state.saveState !== 'conflict' &&
    (state.saveState === 'error' || hasUnsavedLessonChanges())
  );
}

/** Compose the full document (lesson metadata/segments + roster store). */
export function currentLessonDocument(): Lesson | null {
  const lesson = useLessonStore.getState().lesson;
  if (!lesson) return null;
  return { ...lesson, roster: structuredClone(useRosterStore.getState().students) };
}

export function lessonTotalMinutes(lesson: Lesson | null): number {
  return lesson ? totalMinutes(lesson.segments) : 0;
}

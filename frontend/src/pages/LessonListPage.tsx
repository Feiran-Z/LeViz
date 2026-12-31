import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { WorkspaceDialog } from '../components/backup/WorkspaceDialog';
import { ClassesDialog } from '../components/classes/ClassesDialog';
import { LibraryCalendar } from '../components/library/LibraryCalendar';
import { LibraryFilters } from '../components/library/LibraryFilters';
import { StorageReminderBanner } from '../components/library/StorageReminderBanner';
import { LessonPlanningDialog } from '../components/library/LessonPlanningDialog';
import type { LessonPlanningValue } from '../components/library/LessonPlanningFields';
import {
  NewFromLessonDialog,
  type NewFromLessonChoice,
} from '../components/library/NewFromLessonDialog';
import { StandardsCoverage } from '../components/library/StandardsCoverage';
import { AppFooter } from '../components/layout/AppFooter';
import { PilotNotice } from '../components/pilot/PilotNotice';
import { PreviewBuildGate } from '../components/pilot/PreviewBuildGate';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Icon } from '../components/ui/Icons';
import { ReadinessIndicator } from '../components/ui/ReadinessIndicator';
import { UnitsDialog } from '../components/units/UnitsDialog';
import {
  backupSizeError,
  formatBytes,
  MAX_LESSON_FILE_BYTES,
  utf8ByteLength,
} from '../domain/backupLimits';
import { isLessonBriefJson } from '../domain/authoring/lessonBrief';
import {
  defaultLessonListFilter,
  filterLessonSummaries,
  normalizeLessonListFilter,
  optionKey,
  parseLibraryRouteState,
  planningOptions,
  serializeLibraryRouteState,
  type LessonListFilter,
} from '../domain/libraryFilter';
import { parseLesson, serializeLesson } from '../domain/serialize';
import { WORKSPACE_KIND } from '../domain/workspace';
import type { Lesson, LessonSummary, LibraryView } from '../domain/types';
import { useThemeToggle } from '../hooks/useTheme';
import { useStorageHealth } from '../hooks/useStorageHealth';
import { downloadText, readFileAsText } from '../lib/download';
import { formatMinutes, formatShortDate, formatTimestamp, slugify } from '../lib/format';
import { inInstalledAppWindow } from '../lib/pwaContext';
import {
  listRecoveryDrafts,
  subscribeRecoveryDrafts,
  type RecoveryDraft,
} from '../lib/recoveryDraft';
import { requestPersistentStorage } from '../lib/storage';
import { useClassRosterStore } from '../stores/classRosterStore';
import { useLibraryStore } from '../stores/libraryStore';
import { useUiStore } from '../stores/uiStore';
import { useUnitStore } from '../stores/unitStore';

const AI_INSTRUCTIONS_URL = `${import.meta.env.BASE_URL}ai/lesson-authoring.md`;
const EMPTY_PLANNING: LessonPlanningValue = {
  lessonDate: null,
  unitId: null,
  tags: [],
  standards: [],
};

function ThemeButton() {
  const { preference, cycle } = useThemeToggle();
  const label =
    preference === 'system'
      ? 'Theme: system'
      : preference === 'dark'
        ? 'Theme: dark'
        : 'Theme: light';
  return (
    <button type="button" className="icon-btn" onClick={cycle} title={label} aria-label={label}>
      <Icon
        name={preference === 'system' ? 'monitor' : preference === 'dark' ? 'moon' : 'sun'}
        size={17}
      />
    </button>
  );
}

export function LessonListPage() {
  const navigate = useNavigate();
  const notify = useUiStore((state) => state.notify);
  const summaries = useLibraryStore((state) => state.summaries);
  const error = useLibraryStore((state) => state.error);
  const refresh = useLibraryStore((state) => state.refresh);
  const createLesson = useLibraryStore((state) => state.create);
  const removeLesson = useLibraryStore((state) => state.remove);
  const getDocument = useLibraryStore((state) => state.getDocument);
  const importFromJson = useLibraryStore((state) => state.importFromJson);
  const importFromBrief = useLibraryStore((state) => state.importFromBrief);
  const createFromDocument = useLibraryStore((state) => state.newFromDocument);
  const patchLessonMetadata = useLibraryStore((state) => state.patchLessonMetadata);
  const classes = useClassRosterStore((state) => state.classes);
  const classesStatus = useClassRosterStore((state) => state.status);
  const refreshClasses = useClassRosterStore((state) => state.refresh);
  const units = useUnitStore((state) => state.units);
  const unitsStatus = useUnitStore((state) => state.status);
  const refreshUnits = useUnitStore((state) => state.refresh);
  const { reminder: storageReminder, snooze: snoozeStorageReminder } = useStorageHealth(
    summaries?.length ?? 0,
  );
  const [searchParams, setSearchParams] = useSearchParams();

  const knownClassIds = useMemo(
    () => new Set((classes ?? []).map((item) => item.id)),
    [classes],
  );
  const classNames = useMemo(
    () => new Map((classes ?? []).map((item) => [item.id, item.name] as const)),
    [classes],
  );
  const knownUnitIds = useMemo(
    () => new Set((units ?? []).map((item) => item.id)),
    [units],
  );
  const unitNames = useMemo(
    () => new Map((units ?? []).map((item) => [item.id, item.name] as const)),
    [units],
  );
  const routeState = parseLibraryRouteState(searchParams, knownClassIds, knownUnitIds);
  const { filter, view, month } = routeState;

  const [newFromSource, setNewFromSource] = useState<Lesson | null>(null);
  const [pendingDelete, setPendingDelete] = useState<LessonSummary | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    json: string;
    lesson: Lesson;
    existingTitle: string;
  } | null>(null);
  const [classesOpen, setClassesOpen] = useState(false);
  const [unitsOpen, setUnitsOpen] = useState(false);
  const [unitsFocusId, setUnitsFocusId] = useState<string | null>(null);
  const [backupOpen, setBackupOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copyingInstructions, setCopyingInstructions] = useState(false);
  const [instructionsHref, setInstructionsHref] = useState(AI_INSTRUCTIONS_URL);
  const [editingSummary, setEditingSummary] = useState<LessonSummary | null>(null);
  const [recoveryDrafts, setRecoveryDrafts] = useState<RecoveryDraft[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.title = 'LeViz';
    void refresh();
    void requestPersistentStorage();
  }, [refresh]);

  useEffect(() => {
    void refreshClasses();
  }, [refreshClasses]);

  useEffect(() => {
    void refreshUnits();
  }, [refreshUnits]);

  useEffect(() => {
    const refreshDrafts = () => setRecoveryDrafts(listRecoveryDrafts());
    refreshDrafts();
    return subscribeRecoveryDrafts(refreshDrafts);
  }, []);

  // In a browser tab, serving the markdown from the PWA scope lets installed-PWA
  // navigation capture move the click into the app window. A Blob URL keeps the
  // instructions in the same browser tab context. Inside the app window, use the
  // canonical markdown file so it opens in an app window.
  useEffect(() => {
    if (inInstalledAppWindow()) return;
    let cancelled = false;
    let objectUrl: string | null = null;
    void fetch(AI_INSTRUCTIONS_URL)
      .then((response) => {
        if (!response.ok) throw new Error('Could not load the AI instructions.');
        return response.text();
      })
      .then((text) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(
          new Blob([text], { type: 'text/plain;charset=utf-8' }),
        );
        setInstructionsHref(objectUrl);
      })
      .catch(() => {
        // Keep the canonical markdown URL as the fallback.
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, []);

  // Keep the URL canonical once the data it depends on has loaded: drop
  // unknown class/unit/tag/standard ids and defaults the compiler adds.
  useEffect(() => {
    if (summaries === null || classesStatus !== 'ready' || unitsStatus !== 'ready') return;
    const parsed = parseLibraryRouteState(searchParams, knownClassIds, knownUnitIds);
    const tags = new Set(planningOptions(summaries, 'tags').map(optionKey));
    const standards = new Set(planningOptions(summaries, 'standards').map(optionKey));
    const normalized = normalizeLessonListFilter(
      parsed.filter,
      knownClassIds,
      knownUnitIds,
      tags,
      standards,
    );
    const next = serializeLibraryRouteState({ ...parsed, filter: normalized });
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [
    summaries,
    classesStatus,
    unitsStatus,
    searchParams,
    setSearchParams,
    knownClassIds,
    knownUnitIds,
  ]);

  const filtered = useMemo(() => {
    if (!summaries) return [];
    return filterLessonSummaries(summaries, filter, knownClassIds, knownUnitIds);
  }, [summaries, filter, knownClassIds, knownUnitIds]);

  const hasUnclassed = (summaries ?? []).some(
    (item) => !item.classId || !knownClassIds.has(item.classId),
  );
  const hasUnunit = (summaries ?? []).some(
    (item) => !item.unitId || !knownUnitIds.has(item.unitId),
  );
  const selectedUnit =
    filter.unitId !== 'all' && filter.unitId !== 'none'
      ? units?.find((unit) => unit.id === filter.unitId)
      : undefined;
  const selectedUnitLessons = selectedUnit
    ? (summaries ?? []).filter((summary) => summary.unitId === selectedUnit.id)
    : [];
  const selectedUnitMinutes = selectedUnitLessons.reduce(
    (total, summary) => total + summary.totalMinutes,
    0,
  );

  function updateRoute(patch: {
    filter?: LessonListFilter;
    view?: LibraryView;
    month?: string;
  }) {
    setSearchParams(
      serializeLibraryRouteState({
        filter: patch.filter ?? filter,
        view: patch.view ?? view,
        month: patch.month ?? month,
      }),
      { replace: true },
    );
  }

  const setFilter = (next: LessonListFilter) => updateRoute({ filter: next });
  const setView = (next: LibraryView) => updateRoute({ view: next });
  const setMonth = (next: string) => updateRoute({ month: next });

  const handleNew = async () => {
    setBusy(true);
    try {
      const unitId =
        filter.unitId !== 'all' && filter.unitId !== 'none' ? filter.unitId : null;
      const lesson = await createLesson(unitId);
      navigate(`/lessons/${lesson.id}`);
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : 'Could not create lesson.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleNewFrom = async (summary: LessonSummary) => {
    try {
      const source = await getDocument(summary.id);
      if (!source) throw new Error('Lesson not found.');
      setNewFromSource(source);
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : 'Could not open that lesson.', 'error');
    }
  };

  const createFromSource = async (choice: NewFromLessonChoice) => {
    if (!newFromSource) return;
    const copy = await createFromDocument(newFromSource, choice);
    notify(`Created “${copy.title}”.`, 'success');
    setNewFromSource(null);
    navigate(`/lessons/${copy.id}`);
  };

  const copyInstructions = async () => {
    setCopyingInstructions(true);
    try {
      if (!navigator.clipboard) {
        throw new Error('Clipboard is unavailable. Open the Instructions for AI link instead.');
      }
      const response = await fetch(AI_INSTRUCTIONS_URL);
      if (!response.ok) {
        throw new Error(
          'Could not load the AI instructions. Open the Instructions for AI link instead.',
        );
      }
      await navigator.clipboard.writeText(await response.text());
      notify('AI instructions copied.', 'success');
    } catch (cause) {
      notify(
        cause instanceof Error
          ? cause.message
          : 'Could not copy the AI instructions. Open the Instructions for AI link instead.',
        'error',
      );
    } finally {
      setCopyingInstructions(false);
    }
  };

  const completeImport = async (json: string, kind: 'lesson' | 'brief' = 'lesson') => {
    try {
      const lesson = kind === 'brief' ? await importFromBrief(json) : await importFromJson(json);
      notify(
        kind === 'brief'
          ? 'AI lesson draft imported. Review content, roster and assignments.'
          : `Imported “${lesson.title}”.`,
        'success',
      );
      await refresh();
      navigate(`/lessons/${lesson.id}`);
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : 'Could not import that file.', 'error');
    }
  };

  const handleImport = async (file: File) => {
    try {
      if (file.size > MAX_LESSON_FILE_BYTES) {
        notify(`Lesson files are limited to ${formatBytes(MAX_LESSON_FILE_BYTES)}.`, 'error');
        return;
      }
      const json = await readFileAsText(file);
      try {
        const probe = JSON.parse(json) as { kind?: unknown } | null;
        if (probe && typeof probe === 'object' && probe.kind === WORKSPACE_KIND) {
          notify(
            'That is a workspace backup. Use Backup & restore to add all lessons, classes and units.',
            'info',
          );
          return;
        }
      } catch {
        // parseLesson below reports the malformed JSON clearly.
      }
      if (isLessonBriefJson(json)) {
        await completeImport(json, 'brief');
        return;
      }
      const lesson = parseLesson(json);
      const existing = await getDocument(lesson.id);
      if (existing) {
        setPendingImport({ json, lesson, existingTitle: existing.title });
        return;
      }
      await completeImport(json);
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : 'Could not import that file.', 'error');
    }
  };

  const handleExport = async (summary: LessonSummary) => {
    try {
      const lesson = await getDocument(summary.id);
      if (!lesson) throw new Error('Lesson not found.');
      const serialized = serializeLesson(lesson);
      const sizeError = backupSizeError('lesson', utf8ByteLength(serialized));
      if (sizeError) {
        notify(`${sizeError} Shorten its notes or split it into smaller lessons.`, 'error');
        return;
      }
      downloadText(`${slugify(summary.title)}.leviz.json`, serialized);
      notify('Lesson exported.', 'success');
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : 'Export failed.', 'error');
    }
  };

  const handleDelete = async () => {
    if (!pendingDelete) return;
    try {
      await removeLesson(pendingDelete.id);
      notify(`Deleted “${pendingDelete.title}”.`, 'info');
      setPendingDelete(null);
      await refresh();
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : 'Delete failed.', 'error');
    }
  };

  const savePlanning = async (value: LessonPlanningValue) => {
    if (!editingSummary) return 'No lesson selected.';
    try {
      await patchLessonMetadata(editingSummary.id, {
        lessonDate: value.lessonDate,
        unitId: value.unitId,
        tags: value.tags,
        standards: value.standards,
      });
      notify('Lesson details updated.', 'success');
      return null;
    } catch (cause) {
      await refresh();
      return cause instanceof Error ? cause.message : 'Could not update lesson details.';
    }
  };

  const rescheduleLesson = async (lessonId: string, date: string | null) => {
    const title = summaries?.find((item) => item.id === lessonId)?.title ?? 'Lesson';
    try {
      await patchLessonMetadata(lessonId, { lessonDate: date });
      notify(
        date
          ? `“${title}” scheduled for ${formatShortDate(date)}.`
          : `“${title}” is now unscheduled.`,
        'success',
      );
    } catch (cause) {
      await refresh();
      notify(
        cause instanceof Error ? cause.message : 'Could not reschedule that lesson.',
        'error',
      );
    }
  };

  const planningInitial: LessonPlanningValue = editingSummary
    ? {
        lessonDate: editingSummary.lessonDate,
        unitId: editingSummary.unitId,
        tags: editingSummary.tags,
        standards: editingSummary.standards,
      }
    : EMPTY_PLANNING;

  return (
    <div className="flex min-h-full flex-col bg-page">
      <header className="sticky top-0 z-10 border-b border-default bg-page/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-5">
          <Link to="/" className="flex items-center gap-2.5" aria-label="LeViz home">
            <span
              className="flex h-7 w-7 items-center justify-center rounded-md bg-accent text-inverse"
              aria-hidden="true"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
              >
                <path d="M2.5 4.5h7M2.5 8h11M2.5 11.5h5" strokeLinecap="round" />
              </svg>
            </span>
            <span className="text-[17px] font-semibold tracking-[-0.02em]">LeViz</span>
          </Link>
          <span className="hidden text-sm text-secondary sm:inline">Visual lesson planning</span>
          <div className="flex-1" />
          <ThemeButton />
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            aria-label="Classes"
            onClick={() => setClassesOpen(true)}
          >
            <Icon name="users" size={15} />
            <span className="hidden sm:inline">Classes</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            aria-label="Units"
            onClick={() => {
              setUnitsFocusId(null);
              setUnitsOpen(true);
            }}
          >
            <Icon name="layout" size={15} />
            <span className="hidden sm:inline">Units</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            aria-label="Backup and restore"
            onClick={() => setBackupOpen(true)}
          >
            <Icon name="file" size={15} />
            <span className="hidden sm:inline">Backup</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => fileInput.current?.click()}
          >
            <Icon name="upload" size={15} />
            <span className="hidden sm:inline">Import</span>
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            className="hidden"
            aria-label="Import a lesson file"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void handleImport(file);
            }}
          />
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void handleNew()}
            disabled={busy}
          >
            <Icon name="plus" size={15} />
            New lesson
          </button>
        </div>
      </header>

      <PilotNotice onBackup={() => setBackupOpen(true)} />
      <StorageReminderBanner
        reminder={storageReminder}
        onBackup={() => setBackupOpen(true)}
        onLater={snoozeStorageReminder}
      />
      <PreviewBuildGate />

      <main className="mx-auto w-full max-w-5xl flex-1 px-5 pb-20 pt-10">
        <div className="mb-6">
          <h1 className="text-xl font-semibold tracking-[-0.02em]">Your lessons</h1>
          <p className="mt-1 text-sm text-secondary">
            Plans, spatial layouts, rosters, and notes live together in one document.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-secondary">
            <a
              href={instructionsHref}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-accent hover:underline"
              title="Open a prompt to paste into your own AI tool, then import the JSON it returns."
            >
              <Icon name="text" size={12} />
              Instructions for AI
            </a>
            <button
              type="button"
              className="inline-flex items-center gap-1 font-medium hover:text-primary disabled:opacity-50"
              onClick={() => void copyInstructions()}
              disabled={copyingInstructions}
            >
              <Icon name="file" size={12} />
              {copyingInstructions ? 'Copying…' : 'Copy AI instructions'}
            </button>
          </div>
        </div>

        <LibraryFilters
          summaries={summaries ?? []}
          classes={classes}
          units={units ?? []}
          filter={filter}
          view={view}
          hasUnclassed={hasUnclassed}
          hasUnunit={hasUnunit}
          onChange={setFilter}
          onViewChange={setView}
          onClear={() => setFilter(defaultLessonListFilter())}
        />

        {selectedUnit ? (
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3 rounded-md border border-default bg-surface p-3">
            <div className="min-w-0">
              <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-secondary">
                Unit
              </p>
              <h2 className="text-base font-semibold">{selectedUnit.name}</h2>
              {selectedUnit.description ? (
                <p className="mt-1 whitespace-pre-line text-xs text-secondary">
                  {selectedUnit.description}
                </p>
              ) : null}
              <p className="mt-1 text-[11px] text-secondary">
                {selectedUnitLessons.length}{' '}
                {selectedUnitLessons.length === 1 ? 'lesson' : 'lessons'} in this unit ·{' '}
                {formatMinutes(selectedUnitMinutes)} planned
              </p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm shrink-0"
              onClick={() => {
                setUnitsFocusId(selectedUnit.id);
                setUnitsOpen(true);
              }}
            >
              <Icon name="pencil" size={13} />
              Edit unit
            </button>
          </div>
        ) : null}

        {recoveryDrafts.length > 0 ? (
          <div className="card mb-6 border-warning/30 p-3 text-[12px] text-warning" role="status">
            <p className="flex items-center gap-1.5 font-medium">
              <Icon name="warning" size={13} />
              {recoveryDrafts.length === 1
                ? 'A recovery draft is available'
                : `${recoveryDrafts.length} recovery drafts are available`}
            </p>
            <ul className="mt-1.5 flex flex-col gap-1">
              {recoveryDrafts.map((draft) => (
                <li key={draft.lessonId} className="text-secondary">
                  <Link
                    to={`/lessons/${draft.lessonId}`}
                    className="font-medium text-warning underline"
                  >
                    {draft.title || 'Untitled lesson'}
                  </Link>{' '}
                  — open it to restore or discard the draft.
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {error ? (
          <div className="card mb-6 border-danger/30 p-4 text-sm text-danger" role="alert">
            {error}
          </div>
        ) : null}

        {summaries === null ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
            {[0, 1, 2].map((index) => (
              <div key={index} className="card h-40 animate-pulse opacity-60" />
            ))}
          </div>
        ) : summaries.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-strong px-6 py-20 text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-surface text-secondary">
              <Icon name="layout" size={22} />
            </div>
            <h2 className="text-lg font-semibold">Plan your first lesson</h2>
            <p className="mt-1.5 max-w-sm text-sm text-secondary">
              Start with a Do Now, lay out the room for an activity, and finish with an exit ticket.
            </p>
            <button
              type="button"
              className="btn btn-primary mt-5"
              onClick={() => void handleNew()}
              disabled={busy}
            >
              <Icon name="plus" size={15} />
              New lesson
            </button>
          </div>
        ) : view === 'list' ? (
          filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-strong px-6 py-20 text-center">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-surface text-secondary">
                <Icon name="layout" size={22} />
              </div>
              <h2 className="text-lg font-semibold">No lessons match the current filters</h2>
              <p className="mt-1.5 max-w-sm text-sm text-secondary">
                Try a different title, class, unit or filter.
              </p>
              <button
                type="button"
                className="btn btn-secondary mt-5"
                onClick={() => setFilter(defaultLessonListFilter())}
              >
                Clear filters
              </button>
            </div>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((summary) => {
                const over = summary.totalMinutes > summary.durationMin;
                const classLabel = summary.classId ? classNames.get(summary.classId) : undefined;
                const unitLabel = summary.unitId
                  ? (unitNames.get(summary.unitId) ?? 'Unit unavailable')
                  : 'No unit';
                return (
                  <li key={summary.id}>
                    <article className="card group flex min-h-44 flex-col p-4 transition-colors hover:border-strong">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          to={`/lessons/${summary.id}`}
                          className="line-clamp-2 text-[15px] font-semibold leading-snug tracking-[-0.01em] hover:text-accent"
                        >
                          {summary.title || 'Untitled lesson'}
                        </Link>
                        <div className="flex shrink-0 items-center gap-0.5">
                          <div className="flex items-center opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                            <button
                              type="button"
                              className="icon-btn"
                              title="Edit planning details"
                              aria-label={`Edit details for “${summary.title || 'Untitled lesson'}”`}
                              onClick={() => setEditingSummary(summary)}
                            >
                              <Icon name="pencil" size={14} />
                            </button>
                            <Link
                              to={`/lessons/${summary.id}/teach`}
                              className="icon-btn"
                              aria-label={`Teach ${summary.title || 'Untitled lesson'}`}
                              title="Teach this lesson"
                            >
                              <Icon name="play" size={14} />
                            </Link>
                            <button
                              type="button"
                              className="icon-btn"
                              title="New from this lesson"
                              aria-label={`New from “${summary.title || 'Untitled lesson'}”`}
                              onClick={() => void handleNewFrom(summary)}
                            >
                              <Icon name="plus" size={14} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              title="Export lesson"
                              aria-label={`Export ${summary.title}`}
                              onClick={() => void handleExport(summary)}
                            >
                              <Icon name="download" size={14} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn hover:text-danger"
                              title="Delete lesson"
                              aria-label={`Delete ${summary.title}`}
                              onClick={() => setPendingDelete(summary)}
                            >
                              <Icon name="trash" size={14} />
                            </button>
                          </div>
                        </div>
                      </div>

                      <Link
                        to={`/lessons/${summary.id}`}
                        className="flex flex-1 flex-col justify-end"
                        tabIndex={-1}
                      >
                        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-secondary">
                          <span>{formatShortDate(summary.lessonDate)}</span>
                          {classLabel ? <span className="tag">{classLabel}</span> : null}
                          <span className="tag">{unitLabel}</span>
                          <ReadinessIndicator
                            readiness={summary.readiness}
                            size={11}
                            className="text-xs"
                          />
                        </p>
                        {summary.tags.length > 0 ? (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {summary.tags.slice(0, 3).map((tag) => (
                              <span key={tag} className="tag">
                                {tag}
                              </span>
                            ))}
                            {summary.tags.length > 3 ? (
                              <span className="text-[11px] text-secondary">
                                +{summary.tags.length - 3}
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-secondary">
                          <span className="inline-flex items-center gap-1">
                            <Icon name="text" size={13} />
                            {summary.segmentCount}{' '}
                            {summary.segmentCount === 1 ? 'segment' : 'segments'}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Icon name="users" size={13} />
                            {summary.studentCount}{' '}
                            {summary.studentCount === 1 ? 'student' : 'students'}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 tabular ${over ? 'text-warning' : ''}`}
                          >
                            <Icon name="clock" size={13} />
                            {formatMinutes(summary.totalMinutes)} /{' '}
                            {formatMinutes(summary.durationMin)}
                          </span>
                        </div>
                        <div className="mt-3 flex items-center justify-between border-t border-default pt-2.5 text-[11px] text-secondary">
                          <span>Edited {formatTimestamp(summary.updatedAt)}</span>
                          <span className="inline-flex items-center gap-1 text-[11px]">
                            <Icon name="cloud" size={12} />
                            This browser
                          </span>
                        </div>
                      </Link>
                    </article>
                  </li>
                );
              })}
            </ul>
          )
        ) : view === 'calendar' ? (
          <LibraryCalendar
            summaries={filtered}
            month={month}
            onMonthChange={setMonth}
            onReschedule={rescheduleLesson}
            onEditDetails={setEditingSummary}
          />
        ) : (
          <StandardsCoverage summaries={filtered} unitNames={unitNames} />
        )}
      </main>

      <AppFooter />

      <ClassesDialog open={classesOpen} onClose={() => setClassesOpen(false)} />
      <UnitsDialog
        open={unitsOpen}
        initialEditId={unitsFocusId}
        onClose={() => {
          setUnitsOpen(false);
          setUnitsFocusId(null);
        }}
      />
      <WorkspaceDialog open={backupOpen} onClose={() => setBackupOpen(false)} />
      <NewFromLessonDialog
        open={newFromSource !== null}
        sourceTitle={newFromSource?.title ?? ''}
        studentCount={newFromSource?.roster.length ?? 0}
        canIncludeRoster={Boolean(
          newFromSource && (newFromSource.roster.length > 0 || newFromSource.classId),
        )}
        initialTitle={newFromSource ? `${newFromSource.title} (copy)` : ''}
        onCancel={() => setNewFromSource(null)}
        onCreate={createFromSource}
      />

      <LessonPlanningDialog
        open={editingSummary !== null}
        title="Edit lesson details"
        subtitle="Date, unit, tags and standards."
        initial={planningInitial}
        onClose={() => setEditingSummary(null)}
        onSave={savePlanning}
      />

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete this lesson?"
        message={
          pendingDelete
            ? `“${pendingDelete.title}” will be removed from this browser. Export it first if you want a backup.`
            : ''
        }
        confirmLabel="Delete lesson"
        danger
        onConfirm={() => void handleDelete()}
        onCancel={() => setPendingDelete(null)}
      />

      <ConfirmDialog
        open={pendingImport !== null}
        title="Replace existing lesson?"
        message={
          pendingImport
            ? `“${pendingImport.existingTitle}” already exists in this browser. Importing “${pendingImport.lesson.title}” will replace it.`
            : ''
        }
        confirmLabel="Replace lesson"
        danger
        onConfirm={() => {
          const pending = pendingImport;
          setPendingImport(null);
          if (pending) void completeImport(pending.json);
        }}
        onCancel={() => setPendingImport(null)}
      />
    </div>
  );
}

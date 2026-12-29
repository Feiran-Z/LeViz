import { useId, useState } from 'react';
import {
  MAX_STANDARDS,
  MAX_TAGS,
  normalizeStandards,
  normalizeTags,
} from '../../domain/planningMetadata';
import type { LessonUnit } from '../../domain/types';
import { useUiStore } from '../../stores/uiStore';
import { Icon } from '../ui/Icons';
import { UnitEditor } from '../units/UnitEditor';

export interface LessonPlanningValue {
  lessonDate: string | null;
  unitId: string | null;
  tags: string[];
  standards: string[];
}

export function LessonPlanningFields({
  value,
  onChange,
  units,
  includeDate = true,
}: {
  value: LessonPlanningValue;
  onChange: (next: LessonPlanningValue) => void;
  units: LessonUnit[];
  includeDate?: boolean;
}) {
  const id = useId();
  const [tagInput, setTagInput] = useState('');
  const [standardsInput, setStandardsInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [creatingUnit, setCreatingUnit] = useState(false);
  const notify = useUiStore((state) => state.notify);

  function applyTags(rawTags: string[]) {
    const entered = rawTags.flatMap((raw) => raw.split(',')).map((raw) => raw.trim()).filter(Boolean);
    if (entered.length === 0) return;
    try {
      onChange({ ...value, tags: normalizeTags([...value.tags, ...entered]) });
      setTagInput('');
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not add that tag.');
    }
  }

  function applyStandards() {
    const entered = standardsInput
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (entered.length === 0) return;
    try {
      onChange({ ...value, standards: normalizeStandards([...value.standards, ...entered]) });
      setStandardsInput('');
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not add that standard.');
    }
  }

  const knownUnit = units.some((unit) => unit.id === value.unitId);

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {includeDate ? (
          <div>
            <label className="label" htmlFor={`${id}-date`}>
              Lesson date
            </label>
            <input
              id={`${id}-date`}
              type="date"
              className="input"
              value={value.lessonDate ?? ''}
              onChange={(event) =>
                onChange({ ...value, lessonDate: event.target.value || null })
              }
            />
          </div>
        ) : null}
        <div>
          <div className="flex items-center justify-between gap-2">
            <label className="label mb-0" htmlFor={`${id}-unit`}>
              Unit
            </label>
            <button
              type="button"
              className="text-[11px] text-secondary underline-offset-2 hover:text-primary hover:underline"
              aria-expanded={creatingUnit}
              onClick={() => setCreatingUnit((open) => !open)}
            >
              {creatingUnit ? 'Hide new unit' : 'New unit…'}
            </button>
          </div>
          <select
            id={`${id}-unit`}
            className="input"
            value={value.unitId ?? ''}
            onChange={(event) => onChange({ ...value, unitId: event.target.value || null })}
          >
            <option value="">No unit</option>
            {value.unitId && !knownUnit ? (
              <option value={value.unitId}>No unit (unavailable)</option>
            ) : null}
            {units.map((unit) => (
              <option key={unit.id} value={unit.id}>
                {unit.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {creatingUnit ? (
        <div className="rounded-md border border-default bg-page p-3">
          <p className="section-label mb-2">New unit</p>
          <UnitEditor
            autoFocus
            onSaved={(unit) => {
              onChange({ ...value, unitId: unit.id });
              setCreatingUnit(false);
              notify(`Created ${unit.name}.`, 'success');
            }}
            onCancel={() => setCreatingUnit(false)}
          />
        </div>
      ) : null}

      <div>
        <div className="mb-1 flex items-center justify-between gap-2">
          <label className="label mb-0" htmlFor={`${id}-tags`}>
            Tags
          </label>
          <span className="text-[11px] text-secondary">
            {value.tags.length} / {MAX_TAGS}
          </span>
        </div>
        <div className="flex gap-2">
          <input
            id={`${id}-tags`}
            className="input"
            value={tagInput}
            placeholder="e.g. discussion, probability"
            onChange={(event) => setTagInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ',') {
                event.preventDefault();
                applyTags([tagInput]);
              }
            }}
          />
          <button
            type="button"
            className="btn btn-secondary shrink-0"
            onClick={() => applyTags([tagInput])}
          >
            Add
          </button>
        </div>
        {value.tags.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {value.tags.map((tag) => (
              <span key={tag} className="tag gap-1 pr-1">
                {tag}
                <button
                  type="button"
                  className="rounded-full p-0.5 text-secondary hover:text-strong"
                  aria-label={`Remove tag ${tag}`}
                  onClick={() =>
                    onChange({ ...value, tags: value.tags.filter((item) => item !== tag) })
                  }
                >
                  <Icon name="x" size={10} />
                </button>
              </span>
            ))}
          </div>
        ) : null}
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between gap-2">
          <label className="label mb-0" htmlFor={`${id}-standards`}>
            Standards
          </label>
          <span className="text-[11px] text-secondary">
            {value.standards.length} / {MAX_STANDARDS}
          </span>
        </div>
        <textarea
          id={`${id}-standards`}
          className="textarea"
          rows={2}
          value={standardsInput}
          placeholder="One code or description per line"
          onChange={(event) => setStandardsInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              applyStandards();
            }
          }}
        />
        <div className="mt-2 flex justify-end">
          <button type="button" className="btn btn-secondary btn-sm" onClick={applyStandards}>
            Add standards
          </button>
        </div>
        {value.standards.length > 0 ? (
          <ul className="mt-2 space-y-1">
            {value.standards.map((standard) => (
              <li
                key={standard}
                className="flex items-start justify-between gap-2 rounded border border-default px-2 py-1.5 text-xs"
              >
                <span className="min-w-0 break-words">{standard}</span>
                <button
                  type="button"
                  className="icon-btn h-5 w-5 shrink-0"
                  aria-label={`Remove standard ${standard}`}
                  onClick={() =>
                    onChange({
                      ...value,
                      standards: value.standards.filter((item) => item !== standard),
                    })
                  }
                >
                  <Icon name="x" size={10} />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

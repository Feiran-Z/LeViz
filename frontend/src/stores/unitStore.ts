import { create } from 'zustand';
import {
  createLessonUnit,
  unitDescriptionProblem,
  unitNameProblem,
  updateLessonUnit,
} from '../domain/unit';
import type { LessonUnit } from '../domain/types';
import { getUnitRepository } from '../repositories';

export type UnitStatus = 'idle' | 'loading' | 'ready' | 'error';

interface UnitState {
  units: LessonUnit[] | null;
  status: UnitStatus;
  error: string | null;
  refresh: () => Promise<void>;
  create: (name: string, description?: string) => Promise<LessonUnit>;
  update: (
    id: string,
    changes: { name?: string; description?: string },
  ) => Promise<LessonUnit>;
  remove: (id: string) => Promise<void>;
  get: (id: string) => LessonUnit | undefined;
}

function sortByName(units: LessonUnit[]): LessonUnit[] {
  return [...units].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * L3 — the unit planning library. Units own no lessons; lessons hold a soft
 * `unitId` reference, so deleting a unit never rewrites a lesson.
 */
export const useUnitStore = create<UnitState>()((set, get) => ({
  units: null,
  status: 'idle',
  error: null,

  refresh: async () => {
    set({ status: 'loading', error: null });
    try {
      const units = await getUnitRepository().listUnits();
      set({ units: sortByName(units), status: 'ready' });
    } catch (cause) {
      set({
        units: [],
        status: 'error',
        error: cause instanceof Error ? cause.message : 'Could not load units.',
      });
    }
  },

  create: async (name, description = '') => {
    const existing = get().units ?? [];
    const nameProblem = unitNameProblem(name, existing);
    if (nameProblem) throw new Error(nameProblem);
    const descriptionProblem = unitDescriptionProblem(description);
    if (descriptionProblem) throw new Error(descriptionProblem);
    const unit = createLessonUnit(name, description);
    const saved = await getUnitRepository().saveUnit(unit);
    set((state) => ({
      units: sortByName([...(state.units ?? []), saved]),
      status: 'ready',
    }));
    return saved;
  },

  update: async (id, changes) => {
    const units = get().units ?? [];
    const existing = units.find((unit) => unit.id === id);
    if (!existing) throw new Error('That unit is no longer available.');
    const updated = updateLessonUnit(existing, changes, units);
    const saved = await getUnitRepository().saveUnit(updated);
    set((state) => ({
      units: sortByName((state.units ?? []).map((unit) => (unit.id === id ? saved : unit))),
    }));
    return saved;
  },

  remove: async (id) => {
    await getUnitRepository().deleteUnit(id);
    set((state) => ({
      units: (state.units ?? []).filter((unit) => unit.id !== id),
    }));
  },

  get: (id) => get().units?.find((unit) => unit.id === id),
}));

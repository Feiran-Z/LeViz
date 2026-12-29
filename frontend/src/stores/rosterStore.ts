import { create } from 'zustand';
import { temporal } from 'zundo';
import {
  addRosterStudent,
  addRosterStudents,
  addRosterTag,
  removeRosterStudent,
  removeRosterTag,
  renameRosterStudent,
  setRosterConstraint,
  type ConstraintKind,
} from '../domain/roster';
import type { Student } from '../domain/types';

export type { ConstraintKind } from '../domain/roster';

interface RosterState {
  students: Student[];
  /** Bumped on every roster mutation so autosave can coalesce writes. */
  revision: number;
  load: (students: Student[]) => void;
  addStudent: (name: string) => Student | null;
  addStudents: (names: string[]) => number;
  renameStudent: (id: string, name: string) => void;
  removeStudent: (id: string) => string | null;
  addTag: (id: string, tag: string) => void;
  removeTag: (id: string, tag: string) => void;
  setConstraint: (id: string, kind: ConstraintKind, otherId: string, enabled: boolean) => void;
  markDirty: () => void;
}

function withStudents(state: RosterState, students: Student[]): Partial<RosterState> {
  return { students, revision: state.revision + 1 };
}

export const useRosterStore = create<RosterState>()(
  temporal(
    (set, get) => ({
      students: [],
      revision: 0,

      load: (students) => {
        set({ students: structuredClone(students), revision: get().revision + 1 });
        useRosterStore.temporal.getState().clear();
      },

      addStudent: (name) => {
        const result = addRosterStudent(get().students, name);
        if (!result.student) return null;
        set((state) => withStudents(state, result.students));
        return result.student;
      },

      addStudents: (names) => {
        const result = addRosterStudents(get().students, names);
        if (result.added === 0) return 0;
        set((state) => withStudents(state, result.students));
        return result.added;
      },

      renameStudent: (id, name) => {
        const current = get().students;
        const next = renameRosterStudent(current, id, name);
        if (next === current) return;
        set((state) => withStudents(state, next));
      },

      removeStudent: (id) => {
        const target = get().students.find((student) => student.id === id);
        if (!target) return null;
        set((state) => withStudents(state, removeRosterStudent(state.students, id)));
        return id;
      },

      addTag: (id, tag) => {
        const current = get().students;
        const next = addRosterTag(current, id, tag);
        if (next === current) return;
        set((state) => withStudents(state, next));
      },

      removeTag: (id, tag) => {
        set((state) => withStudents(state, removeRosterTag(state.students, id, tag)));
      },

      setConstraint: (id, kind, otherId, enabled) => {
        if (id === otherId) return;
        set((state) => withStudents(state, setRosterConstraint(state.students, id, kind, otherId, enabled)));
      },

      markDirty: () => set((state) => ({ revision: state.revision + 1 })),
    }),
    {
      limit: 50,
      partialize: (state) => ({ students: state.students }),
      equality: (a, b) => a.students === b.students,
    },
  ),
);

import { createStudent } from './lesson';
import type { Student } from './types';

export type ConstraintKind = 'notWith' | 'togetherWith';

export function parseStudentNames(input: string): string[] {
  return input
    .split(/[\r\n,]+/)
    .map((name) => name.trim())
    .filter((name) => name.length > 0);
}

function cleanNames(names: string[]): string[] {
  return names.map((name) => name.trim()).filter((name) => name.length > 0);
}

export function addRosterStudent(
  students: Student[],
  name: string,
): { students: Student[]; student: Student | null } {
  const trimmed = name.trim();
  if (!trimmed) return { students, student: null };
  const student = createStudent(trimmed);
  return { students: [...students, student], student };
}

export function addRosterStudents(
  students: Student[],
  names: string[],
): { students: Student[]; added: number } {
  const unique = [...new Set(cleanNames(names))];
  if (unique.length === 0) return { students, added: 0 };
  const created = unique.map((name) => createStudent(name));
  return { students: [...students, ...created], added: created.length };
}

export function renameRosterStudent(students: Student[], id: string, name: string): Student[] {
  const trimmed = name.trim();
  if (!trimmed) return students;
  return students.map((student) => (student.id === id ? { ...student, name: trimmed } : student));
}

export function removeRosterStudent(students: Student[], id: string): Student[] {
  return students
    .filter((student) => student.id !== id)
    .map((student) => ({
      ...student,
      notWith: student.notWith.filter((otherId) => otherId !== id),
      togetherWith: student.togetherWith.filter((otherId) => otherId !== id),
    }));
}

export function addRosterTag(students: Student[], id: string, tag: string): Student[] {
  const trimmed = tag.trim();
  if (!trimmed) return students;
  return students.map((student) =>
    student.id === id && !student.tags.includes(trimmed)
      ? { ...student, tags: [...student.tags, trimmed] }
      : student,
  );
}

export function removeRosterTag(students: Student[], id: string, tag: string): Student[] {
  return students.map((student) =>
    student.id === id ? { ...student, tags: student.tags.filter((value) => value !== tag) } : student,
  );
}

export function setRosterConstraint(
  students: Student[],
  id: string,
  kind: ConstraintKind,
  otherId: string,
  enabled: boolean,
): Student[] {
  if (id === otherId) return students;
  const updateSide = (student: Student): Student => {
    if (student.id !== id && student.id !== otherId) return student;
    const peerId = student.id === id ? otherId : id;
    const current = new Set(student[kind]);
    if (enabled) current.add(peerId);
    else current.delete(peerId);
    // A pair cannot be both "together" and "apart".
    const opposite: ConstraintKind = kind === 'notWith' ? 'togetherWith' : 'notWith';
    const oppositeSet = new Set(student[opposite]);
    if (enabled) oppositeSet.delete(peerId);
    return { ...student, [kind]: [...current], [opposite]: [...oppositeSet] } as Student;
  };
  return students.map(updateSide);
}

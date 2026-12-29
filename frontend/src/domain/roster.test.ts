import { describe, expect, it } from 'vitest';
import { createStudent } from './lesson';
import {
  addRosterStudent,
  addRosterStudents,
  addRosterTag,
  parseStudentNames,
  removeRosterStudent,
  removeRosterTag,
  renameRosterStudent,
  setRosterConstraint,
} from './roster';

describe('roster helpers', () => {
  it('parses comma- and newline-separated names, trimming and dropping blanks', () => {
    expect(parseStudentNames(' Ada, Grace \nAlan\r\n,  ,  Maya ')).toEqual([
      'Ada',
      'Grace',
      'Alan',
      'Maya',
    ]);
  });

  it('adds one trimmed student and rejects blank names', () => {
    const empty: ReturnType<typeof createStudent>[] = [];
    const blank = addRosterStudent(empty, '   ');
    expect(blank.student).toBeNull();
    expect(blank.students).toBe(empty);

    const added = addRosterStudent(empty, '  Ada  ');
    expect(added.student?.name).toBe('Ada');
    expect(added.students.map((student) => student.name)).toEqual(['Ada']);
    expect(empty).toEqual([]);
  });

  it('adds many students, dropping duplicate names within the batch', () => {
    const result = addRosterStudents([], [' Ada ', 'Grace', 'Ada', '', '  ']);
    expect(result.added).toBe(2);
    expect(result.students.map((student) => student.name)).toEqual(['Ada', 'Grace']);

    const empty = addRosterStudents([], [' ', '']);
    expect(empty.added).toBe(0);
    expect(empty.students).toEqual([]);
  });

  it('renames a student with a trimmed name and leaves blank names alone', () => {
    const ada = createStudent('Ada');
    const students = [ada];

    expect(renameRosterStudent(students, ada.id, '  Ada Lovelace ')[0]?.name).toBe('Ada Lovelace');
    expect(renameRosterStudent(students, ada.id, '   ')).toBe(students);
  });

  it('removes a student and clears both sides of their constraints', () => {
    const ada = createStudent('Ada');
    const grace = createStudent('Grace');
    const alan = createStudent('Alan');
    ada.togetherWith = [grace.id];
    grace.togetherWith = [ada.id];
    ada.notWith = [alan.id];
    alan.notWith = [ada.id];

    const remaining = removeRosterStudent([ada, grace, alan], ada.id);

    expect(remaining.map((student) => student.id)).toEqual([grace.id, alan.id]);
    expect(remaining.find((student) => student.id === grace.id)?.togetherWith).toEqual([]);
    expect(remaining.find((student) => student.id === alan.id)?.notWith).toEqual([]);
  });

  it('adds unique trimmed tags and removes them', () => {
    const ada = createStudent('Ada', { tags: ['reader'] });
    const students = [ada];

    const added = addRosterTag(students, ada.id, '  reader  ');
    expect(added[0]?.tags).toEqual(['reader']);
    expect(addRosterTag(added, ada.id, '  mentor ')[0]?.tags).toEqual(['reader', 'mentor']);
    expect(removeRosterTag(added, ada.id, 'reader')[0]?.tags).toEqual([]);
  });

  it('keeps together/apart constraints symmetric and mutually exclusive', () => {
    const ada = createStudent('Ada');
    const grace = createStudent('Grace');
    const together = setRosterConstraint([ada, grace], ada.id, 'togetherWith', grace.id, true);

    expect(together.find((student) => student.id === ada.id)?.togetherWith).toEqual([grace.id]);
    expect(together.find((student) => student.id === grace.id)?.togetherWith).toEqual([ada.id]);

    const apart = setRosterConstraint(together, ada.id, 'notWith', grace.id, true);
    const adaAfter = apart.find((student) => student.id === ada.id);
    const graceAfter = apart.find((student) => student.id === grace.id);
    expect(adaAfter?.notWith).toEqual([grace.id]);
    expect(graceAfter?.notWith).toEqual([ada.id]);
    expect(adaAfter?.togetherWith).toEqual([]);
    expect(graceAfter?.togetherWith).toEqual([]);

    const removed = setRosterConstraint(apart, grace.id, 'notWith', ada.id, false);
    expect(removed.find((student) => student.id === ada.id)?.notWith).toEqual([]);
    expect(removed.find((student) => student.id === grace.id)?.notWith).toEqual([]);

    const self = setRosterConstraint(apart, ada.id, 'notWith', ada.id, false);
    expect(self).toBe(apart);
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import { createLessonUnit } from '../domain/unit';
import type { LessonUnit } from '../domain/types';
import { setUnitRepository } from '../repositories';
import type { UnitRepository } from '../repositories/types';
import { useUnitStore } from './unitStore';

let units = new Map<string, LessonUnit>();

const repository: UnitRepository = {
  listUnits: async () => [...units.values()],
  saveUnit: async (unit) => {
    const canonical = { ...unit, name: unit.name.replace(/\s+/g, ' ').trim() };
    units.set(unit.id, structuredClone(canonical));
    return canonical;
  },
  deleteUnit: async (id) => {
    units.delete(id);
  },
};

beforeEach(() => {
  units = new Map();
  setUnitRepository(repository);
  useUnitStore.setState({ units: null, status: 'idle', error: null });
});

describe('unitStore', () => {
  it('loads units sorted by name', async () => {
    const second = createLessonUnit('Writing');
    const first = createLessonUnit('Algebra');
    units.set(second.id, second);
    units.set(first.id, first);

    await useUnitStore.getState().refresh();

    expect(useUnitStore.getState().status).toBe('ready');
    expect(useUnitStore.getState().units?.map((unit) => unit.name)).toEqual([
      'Algebra',
      'Writing',
    ]);
  });

  it('creates a unit and rejects duplicate names', async () => {
    const unit = await useUnitStore.getState().create(' Algebra ', ' First unit ');
    expect(unit.name).toBe('Algebra');
    expect(unit.description).toBe('First unit');
    expect(useUnitStore.getState().get(unit.id)?.name).toBe('Algebra');

    await expect(useUnitStore.getState().create('algebra')).rejects.toThrow(
      'A unit with this name already exists.',
    );
    expect(units.size).toBe(1);
  });

  it('renames and edits a unit while keeping its id', async () => {
    const unit = await useUnitStore.getState().create('Algebra');
    const updated = await useUnitStore.getState().update(unit.id, {
      name: 'Algebra A',
      description: '  revised ',
    });
    expect(updated.id).toBe(unit.id);
    expect(updated.name).toBe('Algebra A');
    expect(updated.description).toBe('revised');
    expect(useUnitStore.getState().get(unit.id)?.description).toBe('revised');
  });

  it('rejects updates for an unknown unit or a duplicate name', async () => {
    await useUnitStore.getState().create('Algebra');
    await useUnitStore.getState().create('Geometry');
    await expect(
      useUnitStore.getState().update('missing', { name: 'Algebra 2' }),
    ).rejects.toThrow('That unit is no longer available.');
    const geometry = useUnitStore.getState().units?.find((unit) => unit.name === 'Geometry');
    await expect(
      useUnitStore.getState().update(geometry!.id, { name: 'algebra' }),
    ).rejects.toThrow('A unit with this name already exists.');
  });

  it('deletes a unit from the repository and store', async () => {
    const unit = await useUnitStore.getState().create('Algebra');
    await useUnitStore.getState().remove(unit.id);
    expect(useUnitStore.getState().get(unit.id)).toBeUndefined();
    expect(units.size).toBe(0);
  });

  it('surfaces refresh failures as an error state', async () => {
    setUnitRepository({
      ...repository,
      listUnits: async () => {
        throw new Error('Database unavailable');
      },
    });
    await useUnitStore.getState().refresh();
    expect(useUnitStore.getState()).toMatchObject({
      units: [],
      status: 'error',
      error: 'Database unavailable',
    });
  });
});

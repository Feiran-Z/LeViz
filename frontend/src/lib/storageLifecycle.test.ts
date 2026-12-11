import { describe, expect, it } from 'vitest';
import { notifyStorageLifecycle, subscribeStorageLifecycle } from './storageLifecycle';

describe('storageLifecycle', () => {
  it('notifies every subscriber and stops after unsubscribe', () => {
    const seen: string[] = [];
    const off = subscribeStorageLifecycle((issue) => seen.push(issue));

    notifyStorageLifecycle('blocked');
    notifyStorageLifecycle('terminated');
    expect(seen).toEqual(['blocked', 'terminated']);

    off();
    notifyStorageLifecycle('blocking');
    expect(seen).toEqual(['blocked', 'terminated']);
  });

  it('isolates a throwing subscriber', () => {
    const seen: string[] = [];
    const offBad = subscribeStorageLifecycle(() => {
      throw new Error('boom');
    });
    const offGood = subscribeStorageLifecycle((issue) => seen.push(issue));

    expect(() => notifyStorageLifecycle('terminated')).not.toThrow();
    expect(seen).toEqual(['terminated']);

    offBad();
    offGood();
  });
});

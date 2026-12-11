import { describe, expect, it } from 'vitest';
import { createSerialQueue } from './serialQueue';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

describe('createSerialQueue', () => {
  it('runs jobs one at a time', async () => {
    const queue = createSerialQueue();
    const events: string[] = [];
    const gate = deferred();

    const first = queue.request(async () => {
      events.push('first:start');
      await gate.promise;
      events.push('first:end');
    });
    const second = queue.request(async () => {
      events.push('second:start');
    });

    await Promise.resolve();
    expect(events).toEqual(['first:start']);

    gate.resolve();
    await Promise.all([first, second]);
    expect(events).toEqual(['first:start', 'first:end', 'second:start']);
  });

  it('coalesces requests made during a job into one rerun of the latest job', async () => {
    const queue = createSerialQueue();
    const gate = deferred();
    const runs: string[] = [];

    const first = queue.request(async () => {
      runs.push('first');
      await gate.promise;
    });
    const second = queue.request(async () => {
      runs.push('second');
    });
    const third = queue.request(async () => {
      runs.push('third');
    });

    await Promise.resolve();
    expect(runs).toEqual(['first']);

    gate.resolve();
    await Promise.all([first, second, third]);
    expect(runs).toEqual(['first', 'third']);
  });

  it('resolves every waiter after the rerun completes', async () => {
    const queue = createSerialQueue();
    const gate = deferred();
    const settled: string[] = [];

    const first = queue.request(async () => {
      await gate.promise;
    });
    const second = queue.request(async () => {}).then(() => settled.push('second'));
    const third = queue.request(async () => {}).then(() => settled.push('third'));

    gate.resolve();
    await Promise.all([first, second, third]);
    expect(settled).toEqual(['second', 'third']);
  });

  it('does not wedge when a job throws', async () => {
    const queue = createSerialQueue();

    await expect(
      queue.request(async () => {
        throw new Error('boom');
      }),
    ).resolves.toBeUndefined();

    const ran: string[] = [];
    await queue.request(async () => {
      ran.push('after');
    });
    expect(ran).toEqual(['after']);
  });

  it('idle resolves immediately when empty and waits for active work', async () => {
    const queue = createSerialQueue();
    await expect(queue.idle()).resolves.toBeUndefined();

    const gate = deferred();
    let idleSettled = false;
    const job = queue.request(async () => {
      await gate.promise;
    });
    const idle = queue.idle().then(() => {
      idleSettled = true;
    });

    await Promise.resolve();
    expect(idleSettled).toBe(false);

    gate.resolve();
    await Promise.all([job, idle]);
    expect(idleSettled).toBe(true);
  });
});

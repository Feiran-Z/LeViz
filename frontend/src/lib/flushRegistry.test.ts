import { describe, expect, it } from 'vitest';
import { flushEditors, registerFlush } from './flushRegistry';

describe('flushRegistry', () => {
  it('flushes every registered editor in registration order', async () => {
    const calls: string[] = [];
    const offA = registerFlush(() => calls.push('a'));
    const offB = registerFlush(() => calls.push('b'));

    flushEditors();
    expect(calls).toEqual(['a', 'b']);

    offA();
    offB();
    await Promise.resolve();
  });

  it('isolates a throwing flusher so later editors still flush', async () => {
    const calls: string[] = [];
    const offA = registerFlush(() => {
      throw new Error('boom');
    });
    const offB = registerFlush(() => calls.push('b'));

    expect(() => flushEditors()).not.toThrow();
    expect(calls).toEqual(['b']);

    offA();
    offB();
    await Promise.resolve();
  });

  it('keeps a callback registered until the microtask after unregister', async () => {
    let calls = 0;
    const unregister = registerFlush(() => {
      calls += 1;
    });

    unregister();
    flushEditors();
    expect(calls).toBe(1);

    await Promise.resolve();
    flushEditors();
    expect(calls).toBe(1);
  });

  it('treats a double unregister as a no-op', async () => {
    let calls = 0;
    const unregister = registerFlush(() => {
      calls += 1;
    });

    unregister();
    unregister();
    await Promise.resolve();
    flushEditors();
    expect(calls).toBe(0);
  });
});

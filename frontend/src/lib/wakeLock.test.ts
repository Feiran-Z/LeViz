import { describe, expect, it } from 'vitest';
import {
  ScreenWakeLockController,
  type WakeLockApiLike,
  type WakeLockSentinelLike,
  type WakeLockStatus,
} from './wakeLock';

class FakeSentinel implements WakeLockSentinelLike {
  released = false;
  private readonly listeners = new Set<() => void>();

  async release(): Promise<void> {
    if (this.released) return;
    this.released = true;
    for (const listener of [...this.listeners]) listener();
    this.listeners.clear();
  }

  addEventListener(_type: 'release', listener: () => void): void {
    this.listeners.add(listener);
  }

  removeEventListener(_type: 'release', listener: () => void): void {
    this.listeners.delete(listener);
  }

  /** Simulate the browser releasing the lock when the tab is backgrounded. */
  releaseFromBrowser(): void {
    this.released = true;
    for (const listener of [...this.listeners]) listener();
    this.listeners.clear();
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

function fakeApi(factory: () => FakeSentinel): { api: WakeLockApiLike; sentinels: FakeSentinel[] } {
  const sentinels: FakeSentinel[] = [];
  const api: WakeLockApiLike = {
    request: async () => {
      const sentinel = factory();
      sentinels.push(sentinel);
      return sentinel;
    },
  };
  return { api, sentinels };
}

describe('ScreenWakeLockController', () => {
  it('acquires one lock and reports active', async () => {
    const { api, sentinels } = fakeApi(() => new FakeSentinel());
    const changes: WakeLockStatus[] = [];
    const controller = new ScreenWakeLockController(api, (status) => changes.push(status));

    await controller.setActive(true);

    expect(controller.status).toBe('active');
    expect(sentinels).toHaveLength(1);
    expect(changes.at(-1)).toBe('active');
  });

  it('releases the sentinel when deactivated', async () => {
    const { api, sentinels } = fakeApi(() => new FakeSentinel());
    const controller = new ScreenWakeLockController(api, () => {});

    await controller.setActive(true);
    await controller.setActive(false);

    expect(sentinels[0]?.released).toBe(true);
    expect(controller.status).toBe('idle');
  });

  it('falls back when the API is unsupported', async () => {
    const controller = new ScreenWakeLockController(null, () => {});
    await controller.setActive(true);
    expect(controller.status).toBe('unsupported');
  });

  it('reports denial and can retry after a gesture', async () => {
    let fail = true;
    let fake = new FakeSentinel();
    const api: WakeLockApiLike = {
      request: async () => {
        if (fail) throw new Error('NotAllowedError');
        return fake;
      },
    };
    const controller = new ScreenWakeLockController(api, () => {});

    await controller.setActive(true);
    expect(controller.status).toBe('denied');

    fail = false;
    fake = new FakeSentinel();
    await controller.retry();
    expect(controller.status).toBe('active');
  });

  it('re-acquires after the browser releases a sentinel', async () => {
    const { api, sentinels } = fakeApi(() => new FakeSentinel());
    const controller = new ScreenWakeLockController(api, () => {});

    await controller.setActive(true);
    sentinels[0]?.releaseFromBrowser();
    expect(controller.status).toBe('idle');

    await controller.retry();
    expect(controller.status).toBe('active');
    expect(sentinels).toHaveLength(2);
  });

  it('releases a late-arriving sentinel if the holder was deactivated', async () => {
    const sentinel = new FakeSentinel();
    const gate = deferred<WakeLockSentinelLike>();
    const api: WakeLockApiLike = { request: () => gate.promise };
    const controller = new ScreenWakeLockController(api, () => {});

    const activating = controller.setActive(true);
    await controller.setActive(false);
    gate.resolve(sentinel);
    await activating;

    expect(sentinel.released).toBe(true);
    expect(controller.status).toBe('idle');
  });

  it('releases on dispose', async () => {
    const { api, sentinels } = fakeApi(() => new FakeSentinel());
    const controller = new ScreenWakeLockController(api, () => {});

    await controller.setActive(true);
    controller.dispose();
    await Promise.resolve();

    expect(sentinels[0]?.released).toBe(true);
  });
});
